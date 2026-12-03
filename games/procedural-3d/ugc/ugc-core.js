// GW-UGC v1 核心模块：解析、校验、存储、预览、测试包
// 依赖：浏览器 DecompressionStream、IndexedDB、crypto.subtle、three.js GLTFLoader（由调用方传入）

const SPEC = 'gw-ugc';
const SPEC_VERSION = 1;
const ALLOWED_EXT = ['.glb', '.png', '.webp', '.ogg', '.json'];
const MAX_PACK = 50 * 1024 * 1024;
const MAX_FILE = 30 * 1024 * 1024;
const MAX_MANIFEST = 64 * 1024;
const MAX_UNCOMP_TOTAL = MAX_PACK; // 全包解压后总体积预算，防压缩炸弹
const TYPES = ['model', 'animation', 'effect', 'audio', 'interaction', 'character-pack'];
const ACTIONS = ['idle', 'walk', 'run', 'attack', 'hurt', 'death', 'dance', 'victory', 'emote'];

// ---------- ZIP 读取（原生 DecompressionStream，无外部库） ----------

async function readZipEntries(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  // 定位 End of Central Directory
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP 文件');
  const dv = new DataView(buf.buffer);
  const entryCount = dv.getUint16(eocd + 10, true);
  let ptr = dv.getUint32(eocd + 16, true);
  const entries = [];
  for (let n = 0; n < entryCount; n++) {
    if (dv.getUint32(ptr, true) !== 0x02014b50) break; // central dir signature
    const method = dv.getUint16(ptr + 10, true);
    const crc = dv.getUint32(ptr + 16, true);
    const compSize = dv.getUint32(ptr + 20, true);
    const uncompSize = dv.getUint32(ptr + 24, true);
    const nameLen = dv.getUint16(ptr + 28, true);
    const extraLen = dv.getUint16(ptr + 30, true);
    const commentLen = dv.getUint16(ptr + 32, true);
    const localOff = dv.getUint32(ptr + 42, true);
    const name = new TextDecoder().decode(buf.slice(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;
    entries.push({ name, method, crc, compSize, uncompSize, localOff });
  }
  // 逐条解压（解压前按声明大小预检，防压缩炸弹）
  const files = new Map();
  let totalUncomp = 0;
  for (const e of entries) {
    if (e.name.endsWith('/')) continue; // 目录项
    if (e.uncompSize > MAX_FILE) throw new Error(`文件声明大小超限: ${e.name}`);
    totalUncomp += e.uncompSize;
    if (totalUncomp > MAX_UNCOMP_TOTAL) throw new Error('解压后总体积超过预算，疑似压缩炸弹');
    if (files.has(e.name)) throw new Error(`重复文件名: ${e.name}`);
    const off = e.localOff;
    if (off + 30 > buf.length) throw new Error(`ZIP 局部头偏移越界: ${e.name}`);
    if (dv.getUint32(off, true) !== 0x04034b50) throw new Error(`ZIP 局部头损坏: ${e.name}`);
    const nameLen = dv.getUint16(off + 26, true);
    const extraLen = dv.getUint16(off + 28, true);
    const dataStart = off + 30 + nameLen + extraLen;
    if (dataStart + e.compSize > buf.length) throw new Error(`ZIP 数据越界: ${e.name}`);
    const raw = buf.slice(dataStart, dataStart + e.compSize);
    let data;
    if (e.method === 0) {
      data = raw;
    } else if (e.method === 8) {
      const ds = new DecompressionStream('deflate-raw');
      const stream = new Blob([raw]).stream().pipeThrough(ds);
      data = new Uint8Array(await new Response(stream).arrayBuffer());
    } else {
      throw new Error(`不支持的压缩方式 ${e.method}: ${e.name}`);
    }
    if (data.length !== e.uncompSize) throw new Error(`解压大小不符: ${e.name}`);
    if (crc32(data) !== e.crc) throw new Error(`CRC32 校验失败: ${e.name}`);
    files.set(e.name, data);
  }
  return files;
}

// ---------- 路径与白名单校验 ----------

function safePath(name) {
  if (!name || name.endsWith('/')) return null;
  const norm = name.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm)) return null;
  const parts = norm.split('/');
  const stack = [];
  for (const p of parts) {
    if (p === '' || p === '.') continue;
    if (p === '..') { if (!stack.length) return null; stack.pop(); continue; }
    stack.push(p);
  }
  if (!stack.length) return null;
  return stack.join('/');
}

function extAllowed(name) {
  const lower = name.toLowerCase();
  return ALLOWED_EXT.some(ext => lower.endsWith(ext));
}

// ---------- Manifest 校验 ----------

function validateManifest(manifest) {
  const errors = [];
  const warnings = [];
  const ok = (cond, msg) => { if (!cond) errors.push(msg); };
  ok(manifest && typeof manifest === 'object', 'manifest.json 不是有效 JSON 对象');
  if (!(manifest && typeof manifest === 'object')) return { errors, warnings };
  ok(manifest.spec === SPEC, `spec 必须为 "${SPEC}"`);
  ok(manifest.specVersion === SPEC_VERSION, `specVersion 必须为 ${SPEC_VERSION}`);
  ok(TYPES.includes(manifest.type), `type 必须是 ${TYPES.join('/')}`);
  ok(typeof manifest.id === 'string' && /^[a-z0-9-]{1,48}$/.test(manifest.id), 'id 必须为 1-48 位小写字母/数字/短横线');
  ok(typeof manifest.name === 'string' && manifest.name.length >= 1 && manifest.name.length <= 64, 'name 必填且 ≤64 字符');
  ok(typeof manifest.version === 'string' && /^\d+\.\d+\.\d+$/.test(manifest.version), 'version 必须为 x.y.z');
  ok(typeof manifest.author === 'string' && manifest.author.length >= 1 && manifest.author.length <= 64, 'author 必填且 ≤64 字符');
  ok(typeof manifest.license === 'string' && manifest.license.length >= 1, 'license 必填（授权标识）');
  if (manifest.deps !== undefined) {
    ok(Array.isArray(manifest.deps) && manifest.deps.every(d => typeof d === 'string'), 'deps 必须为字符串数组');
  }
  const checkEntries = (key, needExt) => {
    if (manifest[key] === undefined) return;
    if (!Array.isArray(manifest[key])) { errors.push(`${key} 必须为数组`); return; }
    manifest[key].forEach((e, i) => {
      ok(e && typeof e.file === 'string', `${key}[${i}].file 必填`);
      if (e && typeof e.file === 'string' && !e.file.toLowerCase().endsWith(needExt)) {
        errors.push(`${key}[${i}].file 必须是 ${needExt} 文件`);
      }
      if (key === 'animations') ok(ACTIONS.includes(e && e.action), `animations[${i}].action 必须是 ${ACTIONS.join('/')}`);
    });
  };
  checkEntries('models', '.glb');
  checkEntries('animations', '.glb');
  checkEntries('effects', '.json');
  checkEntries('interactions', '.json');
  checkEntries('audio', '.ogg');
  if (manifest.preview !== undefined) {
    ok(typeof manifest.preview === 'string' && (manifest.preview.toLowerCase().endsWith('.png') || manifest.preview.toLowerCase().endsWith('.webp')), 'preview 必须是 PNG/WebP');
  }
  return { errors, warnings };
}

// ---------- 主解析入口 ----------

async function parseUgcZip(zipFileOrBlob) {
  const errors = [];
  const warnings = [];
  const blob = zipFileOrBlob instanceof Blob ? zipFileOrBlob : new Blob([zipFileOrBlob]);
  if (blob.size > MAX_PACK) errors.push(`包大小 ${blob.size} 超过上限 ${MAX_PACK}`);
  let files;
  try {
    files = await readZipEntries(blob);
  } catch (err) {
    return { manifest: null, files: new Map(), errors: [...errors, `ZIP 解析失败: ${err.message}`], warnings };
  }
  // 路径与白名单
  const safeFiles = new Map();
  for (const [name, data] of files) {
    const sp = safePath(name);
    if (!sp) { errors.push(`拒绝路径穿越或非法路径: ${name}`); continue; }
    if (!extAllowed(sp)) { errors.push(`文件类型不在白名单: ${sp}`); continue; }
    if (data.length > MAX_FILE) { errors.push(`文件超限: ${sp}`); continue; }
    if (sp !== name) warnings.push(`路径已规范化: ${name} -> ${sp}`);
    safeFiles.set(sp, data);
  }
  // manifest
  const manifestData = safeFiles.get('manifest.json');
  if (!manifestData) {
    errors.push('缺少 manifest.json');
    return { manifest: null, files: safeFiles, errors, warnings };
  }
  if (manifestData.length > MAX_MANIFEST) errors.push('manifest.json 超过 64KB');
  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(manifestData));
  } catch (err) {
    return { manifest: null, files: safeFiles, errors: [...errors, `manifest.json 解析失败: ${err.message}`], warnings };
  }
  const mv = validateManifest(manifest);
  errors.push(...mv.errors);
  warnings.push(...mv.warnings);
  // 引用文件存在性
  const refFiles = [];
  for (const key of ['models', 'animations', 'effects', 'interactions', 'audio']) {
    if (Array.isArray(manifest[key])) manifest[key].forEach(e => e && e.file && refFiles.push(e.file));
  }
  if (typeof manifest.preview === 'string') refFiles.push(manifest.preview);
  for (const f of refFiles) {
    if (!safeFiles.has(f)) errors.push(`manifest 引用的文件缺失: ${f}`);
  }
  return { manifest, files: safeFiles, errors, warnings };
}

// ---------- IndexedDB 存储 ----------

const DB_NAME = 'gw-ugc-store';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('packs')) {
        const store = db.createObjectStore('packs', { keyPath: 'id' });
        store.createIndex('type', 'manifest.type');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

class UgcStore {
  async put(pack) {
    // pack: { manifest, files: Map, sha256 }
    const db = await openDb();
    try {
      const record = {
        id: pack.manifest.id,
        version: pack.manifest.version,
        type: pack.manifest.type,
        name: pack.manifest.name,
        author: pack.manifest.author,
        license: pack.manifest.license,
        manifest: pack.manifest,
        files: Array.from(pack.files.entries()),
        sha256: pack.sha256 || null,
        installedAt: Date.now(),
      };
      await new Promise((resolve, reject) => {
        const tx = db.transaction('packs', 'readwrite');
        tx.objectStore('packs').put(record);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      return record;
    } finally { db.close(); }
  }
  async get(id) {
    const db = await openDb();
    try {
      const rec = await new Promise((resolve, reject) => {
        const req = db.transaction('packs').objectStore('packs').get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      if (rec) rec.files = new Map(rec.files);
      return rec;
    } finally { db.close(); }
  }
  async list(typeFilter) {
    const db = await openDb();
    try {
      const all = await new Promise((resolve, reject) => {
        const req = db.transaction('packs').objectStore('packs').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      return typeFilter ? all.filter(r => r.type === typeFilter) : all;
    } finally { db.close(); }
  }
  async delete(id) {
    const db = await openDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('packs', 'readwrite');
        tx.objectStore('packs').delete(id);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
}

// ---------- SHA-256 ----------

async function computeSha256(blob) {
  const buf = await blob.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---------- 3D 预览 ----------

// 遍历释放场景树的几何体/材质/贴图（预览关闭后 GPU 资源不残留）
function disposeSceneTree(root) {
  root.traverse(obj => {
    if (obj.geometry) obj.geometry.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
    mats.forEach(m => {
      for (const k in m) {
        const v = m[k];
        if (v && v.isTexture) v.dispose();
      }
      m.dispose();
    });
  });
}

// sceneSetup: { container: HTMLElement, THREE, GLTFLoader }（GLTFLoader 从 dlc/tower-defense/GLTFLoader.js 引入）
// 返回 { dispose(), playAction(name) }
function makeUgcPreview(sceneSetup, glbFile) {
  const { container, THREE, GLTFLoader } = sceneSetup;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(container.clientWidth || 300, container.clientHeight || 300);
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, (container.clientWidth || 300) / (container.clientHeight || 300), 0.1, 100);
  camera.position.set(0, 1.5, 4);
  camera.lookAt(0, 1, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2));
  const dir = new THREE.DirectionalLight(0xffffff, 1.0);
  dir.position.set(3, 5, 2);
  scene.add(dir);
  const grid = new THREE.GridHelper(10, 10, 0xcccccc, 0xeeeeee);
  scene.add(grid);
  let mixer = null;
  let actions = {};
  let disposed = false;
  let currentScene = null;
  const loader = new GLTFLoader();
  let raf = 0;
  const clock = new THREE.Clock();
  function tick() {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    if (mixer) mixer.update(clock.getDelta());
    renderer.render(scene, camera);
  }
  tick();
  const url = URL.createObjectURL(glbFile);
  loader.load(url, (gltf) => {
    if (disposed) { disposeSceneTree(gltf.scene); return; } // 预览已关闭才加载完成：直接释放不进场景
    currentScene = gltf.scene;
    // 归一化：最长边缩放到 2 米并贴地居中，巨大/极小的原始模型都能正常预览
    const pbox = new THREE.Box3().setFromObject(gltf.scene);
    if (!pbox.isEmpty()) {
      const psize = pbox.getSize(new THREE.Vector3());
      const pmax = Math.max(psize.x, psize.y, psize.z) || 1;
      gltf.scene.scale.multiplyScalar(2 / pmax);
      pbox.setFromObject(gltf.scene);
      const pc = pbox.getCenter(new THREE.Vector3());
      gltf.scene.position.x -= pc.x;
      gltf.scene.position.z -= pc.z;
      gltf.scene.position.y -= pbox.min.y;
    }
    scene.add(gltf.scene);
    if (gltf.animations && gltf.animations.length) {
      mixer = new THREE.AnimationMixer(gltf.scene);
      gltf.animations.forEach(clip => { actions[clip.name] = mixer.clipAction(clip); });
      const first = gltf.animations[0];
      if (first) { actions[first.name].play(); }
    }
  }, undefined, (err) => { console.error('[ugc-preview] 加载失败', err); });
  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      URL.revokeObjectURL(url);
      if (mixer && currentScene) mixer.uncacheRoot(currentScene);
      if (currentScene) disposeSceneTree(currentScene);
      renderer.dispose();
      renderer.forceContextLoss(); // 立即归还 WebGL 上下文（浏览器有活跃上下文数上限）
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    },
    playAction(name) {
      Object.values(actions).forEach(a => a.stop());
      if (actions[name]) actions[name].play();
      else if (Object.values(actions)[0]) Object.values(actions)[0].play();
    },
    availableActions: () => Object.keys(actions),
  };
}

// ---------- 测试包生成 ----------

// 用现有小模型（史莱姆）生成符合规范的测试人物包，返回 Blob
async function createTestPack(fetchAsset) {
  // fetchAsset: (path) => Promise<ArrayBuffer>，由调用方提供资源读取
  const slimeData = await fetchAsset('dlc/tower-defense/assets/enemies/slime.glb');
  const manifest = {
    spec: SPEC,
    specVersion: SPEC_VERSION,
    type: 'character-pack',
    id: 'test-slime-hero',
    name: '测试史莱姆勇者',
    version: '1.0.0',
    author: 'GW-UGC 测试',
    license: 'CC0',
    description: '端到端验收测试包',
    deps: [],
    preview: 'preview/thumbnail.png',
    models: [{ file: 'models/slime.glb', role: 'body' }],
    animations: [{ file: 'models/slime.glb', action: 'idle', loop: true }],
  };
  // 最小 PNG（1x1 白色像素）
  const png1x1 = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
    0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  // 生成 ZIP（store 方式，无压缩，符合规范且实现简单可靠）
  const encoder = new TextEncoder();
  const entries = [
    { name: 'manifest.json', data: encoder.encode(JSON.stringify(manifest, null, 2)) },
    { name: 'models/slime.glb', data: new Uint8Array(slimeData) },
    { name: 'preview/thumbnail.png', data: png1x1 },
  ];
  const chunks = [];
  const centralChunks = [];
  let offset = 0;
  const dosTime = 0, dosDate = 0x5c21; // 任意合法值
  for (const e of entries) {
    const nameBytes = encoder.encode(e.name);
    const crc = crc32(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0, true);
    local.setUint16(8, 0, true); // store
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, e.data);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, dosTime, true);
    central.setUint16(14, dosDate, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, e.data.length, true);
    central.setUint32(24, e.data.length, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint32(42, offset, true);
    centralChunks.push(new Uint8Array(central.buffer), nameBytes);
    offset += 30 + nameBytes.length + e.data.length;
  }
  const centralSize = centralChunks.reduce((s, c) => s + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, centralSize, true);
  eocd.setUint32(16, offset, true);
  const all = [...chunks, ...centralChunks, new Uint8Array(eocd.buffer)];
  return new Blob(all, { type: 'application/zip' });
}

// CRC32（ZIP 必需）
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();

function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export {
  SPEC, SPEC_VERSION, TYPES, ACTIONS,
  parseUgcZip, validateManifest, UgcStore,
  computeSha256, makeUgcPreview, createTestPack,
};
