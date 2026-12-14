/* ============================================================
 * save-resource.js —— 存档系统 v2（5号窗性能意见落地部分）
 * v2 双槽互备 + 写入校验 + v1 老档自动迁移。
 * 说明：原稿中的 ResourceRegistry / ParticleBudget 与本游戏既有的
 * 共享几何体+材质缓存、豌豆对象池、爆炸粒子寿命回收机制重复，
 * 经评估不重复接入，避免双系统重复释放资源。
 * ============================================================ */

export const SAVE_VERSION = 2;

export const SAVE_KEYS = {
  statsLegacy: 'voxel-garden-save-v1',
  runLegacy: 'voxel-garden-save-v1-run',
  statsA: 'voxel-garden-save-v2-A',
  statsB: 'voxel-garden-save-v2-B',
  runA: 'voxel-garden-save-v2-run-A',
  runB: 'voxel-garden-save-v2-run-B',
};

function cloneData(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/* 按默认值骨架清洗数据：只保留已知字段，坏类型回退默认值 */
function normalizeAgainstSchema(value, defaults) {
  if (defaults === null) return value === null ? null : cloneData(value);
  if (Array.isArray(defaults)) return Array.isArray(value) ? cloneData(value) : cloneData(defaults);
  if (isPlainObject(defaults)) {
    const source = isPlainObject(value) ? value : {};
    const result = {};
    for (const key of Object.keys(defaults)) {
      result[key] = normalizeAgainstSchema(source[key], defaults[key]);
    }
    return result;
  }
  if (typeof defaults === 'number') return isValidNumber(value) ? value : defaults;
  if (typeof defaults === 'boolean') return typeof value === 'boolean' ? value : defaults;
  if (typeof defaults === 'string') return typeof value === 'string' ? value : defaults;
  return value === undefined ? defaults : cloneData(value);
}

/* v1 老档可能是任意 JSON；包一层迁移信封 */
export function migrateSave(old, defaults = {}) {
  const source = isPlainObject(old) ? old : {};
  return {
    version: SAVE_VERSION,
    updatedAt: isValidNumber(old?.updatedAt) ? old.updatedAt : Date.now(),
    data: normalizeAgainstSchema(source, defaults),
  };
}

export class SaveStore {
  constructor(options = {}) {
    this.storage = options.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    this.statsDefaults = options.statsDefaults ?? {};
    this.runDefaults = options.runDefaults ?? {};
    this.memory = { stats: null, run: null };
    this.keys = {
      stats: [SAVE_KEYS.statsA, SAVE_KEYS.statsB],
      run: [SAVE_KEYS.runA, SAVE_KEYS.runB],
    };
    this.legacyKeys = { stats: SAVE_KEYS.statsLegacy, run: SAVE_KEYS.runLegacy };
    this.onError = options.onError ?? ((error) => { console.warn('[SaveStore]', error); });
  }

  isStorageAvailable() {
    if (!this.storage) return false;
    try {
      const key = '__voxel_save_test__';
      this.storage.setItem(key, '1');
      this.storage.removeItem(key);
      return true;
    } catch { return false; }
  }

  validateEnvelope(raw, type) {
    if (!isPlainObject(raw)) return null;
    if (raw.version !== SAVE_VERSION) return null;
    if (!isValidNumber(raw.updatedAt)) return null;
    if (!Object.prototype.hasOwnProperty.call(raw, 'data')) return null;
    if (!isPlainObject(raw.data)) return null;
    const defaults = type === 'stats' ? this.statsDefaults : this.runDefaults;
    return { version: SAVE_VERSION, updatedAt: raw.updatedAt, data: normalizeAgainstSchema(raw.data, defaults) };
  }

  readSlot(key, type) {
    try {
      const text = this.storage?.getItem(key);
      if (!text) return null;
      return this.validateEnvelope(JSON.parse(text), type);
    } catch (error) {
      this.onError(error);
      return null;
    }
  }

  /* 双槽取最新有效的一份：单槽损坏自动回退另一槽 */
  readBestSlot(type) {
    if (!this.storage) return null;
    const slots = this.keys[type]
      .map((key, index) => ({ key, index, data: this.readSlot(key, type) }))
      .filter((item) => item.data !== null);
    if (slots.length === 0) return null;
    slots.sort((a, b) => b.data.updatedAt - a.data.updatedAt);
    return slots[0];
  }

  /* v1 老档读取：战绩档是 {stats:{...}} 包裹，需要拆包 */
  readLegacy(type) {
    if (!this.storage) return null;
    try {
      const text = this.storage.getItem(this.legacyKeys[type]);
      if (!text) return null;
      let parsed = JSON.parse(text);
      if (type === 'stats' && isPlainObject(parsed) && isPlainObject(parsed.stats)) parsed = parsed.stats;
      return migrateSave(parsed, type === 'stats' ? this.statsDefaults : this.runDefaults);
    } catch (error) {
      this.onError(error);
      return null;
    }
  }

  write(type, data) {
    const defaults = type === 'stats' ? this.statsDefaults : this.runDefaults;
    const envelope = {
      version: SAVE_VERSION,
      updatedAt: Date.now(),
      data: normalizeAgainstSchema(data, defaults),
    };
    if (!this.isStorageAvailable()) {
      this.memory[type] = envelope;
      return false;
    }
    const current = this.readBestSlot(type);
    const targetIndex = current ? 1 - current.index : 0;
    const targetKey = this.keys[type][targetIndex];
    try {
      this.storage.setItem(targetKey, JSON.stringify(envelope));
      const verification = this.readSlot(targetKey, type);
      if (!verification) throw new Error('存档写入校验失败');
      this.memory[type] = verification;
      return true;
    } catch (error) {
      this.onError(error);
      this.memory[type] = envelope;
      return false;
    }
  }

  read(type) {
    if (!this.isStorageAvailable()) {
      return this.memory[type] ? cloneData(this.memory[type].data) : null;
    }
    const current = this.readBestSlot(type);
    if (current) {
      this.memory[type] = current.data;
      return cloneData(current.data.data);
    }
    const legacy = this.readLegacy(type);
    if (legacy) {
      this.memory[type] = legacy;
      this.write(type, legacy.data); // 迁移结果落到 v2 双槽
      return cloneData(legacy.data);
    }
    return null;
  }

  saveStats(stats) { return this.write('stats', stats); }
  loadStats() { return this.read('stats') ?? cloneData(this.statsDefaults); }
  saveRun(run) { return this.write('run', run); }
  loadRun() { return this.read('run'); }

  clearRun() {
    this.memory.run = null;
    if (!this.storage) return;
    for (const key of this.keys.run) {
      try { this.storage.removeItem(key); } catch (error) { this.onError(error); }
    }
  }
}
