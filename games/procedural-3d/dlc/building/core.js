// dlc/building/core.js — 环世界式建造系统·数据核心（纯逻辑，无渲染、无 DOM）
// 设计约定（所有 building/ 子模块共同遵守，详见 INTERFACE.md）：
// - 格子坐标：整数对 [x,z]，世界坐标 = 格子序号 × CELL（与 block-paint 同一套网格）。
// - 墙：以"边"存储，每条边只存一份（规范化为 N 边或 E 边），自动去重。
// - 一切批量改动走"变更单 changes"，撤销/重做 = 变更单正反播放，天然支持多步。
// - 存档只存数据不存渲染；sanitize 兜底，坏档不崩。

// ---------- 常量 ----------
export const WALL_N = 0, WALL_E = 1, WALL_S = 2, WALL_W = 3; // 边方向：N=与(x,z+1)之间（+z侧），E=与(x+1,z)之间（+x侧）
export const WALL_MATS = [
  { id: 1, name: '木墙', color: 0xb98c5a },
  { id: 2, name: '石墙', color: 0x9aa2ab },
  { id: 3, name: '砖墙', color: 0xc05a4e },
];
export const FLOOR_MATS = [
  { id: 1, name: '木地板', color: 0xc9a06a },
  { id: 2, name: '石板', color: 0xb0b6bd },
  { id: 3, name: '草地毯', color: 0x7fb069 },
];
export const ZONE_TYPES = [
  { id: 1, name: '居住区', color: 0xffd166 },
  { id: 2, name: '仓库区', color: 0x8ecae6 },
  { id: 3, name: '农田区', color: 0x95d5b2 },
  { id: 4, name: '工作区', color: 0xcdb4db },
  { id: 5, name: '禁入区', color: 0xef476f },
];
export const WALL_H = 2.6;      // 墙高（米）
export const DOOR_W = 0.9;      // 门宽
export const BUILD_LIMITS = { walls: 8000, floors: 20000, furniture: 500, zones: 20000, history: 40 };

// ---------- 状态 ----------
// state = { walls:Map, openings:Map, floors:Map, zones:Map, furniture:Map }
// 键格式：walls/openings "x,z,s"（已规范化）；floors/zones "x,z"；furniture 键为 id 字符串
export function createState() {
  return { walls: new Map(), openings: new Map(), floors: new Map(), zones: new Map(), furniture: new Map() };
}

// ---------- 墙边规范化：S→邻格N，W→邻格E，保证每条边只存一份 ----------
export function normWall(x, z, s) {
  if (s === WALL_S) return [x, z - 1, WALL_N];
  if (s === WALL_W) return [x - 1, z, WALL_E];
  return [x, z, s];
}
export function wallKey(x, z, s) { const [a, b, c] = normWall(x, z, s); return `${a},${b},${c}`; }

// ---------- 范围 ----------
export function inBounds(x, z, lim) { return Math.abs(x) <= lim && Math.abs(z) <= lim; }

// ---------- 几何工具 ----------
// 直线（Bresenham，拖动连画用），返回格子数组
export function lineCells(x0, z0, x1, z1) {
  const out = []; let dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0);
  const sx = x0 < x1 ? 1 : -1, sz = z0 < z1 ? 1 : -1; let err = dx - dz, x = x0, z = z0;
  for (;;) {
    out.push([x, z]);
    if (x === x1 && z === z1) break;
    const e2 = 2 * err;
    if (e2 > -dz) { err -= dz; x += sx; }
    if (e2 < dx) { err += dx; z += sz; }
  }
  return out;
}
// 矩形（mode 1=周长 2=实心），与 block-paint.rectCells 同语义
export function rectCells(x0, z0, x1, z1, mode) {
  const out = [];
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
  for (let x = xa; x <= xb; x++) for (let z = za; z <= zb; z++) {
    if (mode === 1 && x !== xa && x !== xb && z !== za && z !== zb) continue;
    out.push([x, z]);
  }
  return out;
}

// ---------- 变更单（撤销/重做的原子单位，一笔 = 一条变更单） ----------
// change = { coll:'walls'|'openings'|'floors'|'zones'|'furniture', key, before(原值或null), after(新值或null) }
export function applyChanges(state, changes) {
  for (const c of changes) {
    const m = state[c.coll]; if (!m) continue;
    if (c.after === null) m.delete(c.key); else m.set(c.key, c.after);
  }
}
export function invertChanges(changes) {
  return changes.map(c => ({ coll: c.coll, key: c.key, before: c.after, after: c.before })).reverse();
}
// 记录辅助：在改动前调用，自动补 before（只记第一次）
export function makeRecorder(state) {
  const seen = new Map(); const changes = [];
  return {
    record(coll, key, after) {
      const k = coll + '|' + key;
      if (!seen.has(k)) { seen.set(k, 1); changes.push({ coll, key, before: state[coll].get(key) ?? null, after }); }
      else changes.find(c => c.coll === coll && c.key === key).after = after;
    },
    get changes() { return changes; },
  };
}
// 撤销/重做栈
export function createHistory(limit = BUILD_LIMITS.history) {
  const undoStack = [], redoStack = [];
  return {
    push(changes) { if (changes.length) { undoStack.push(changes); if (undoStack.length > limit) undoStack.shift(); redoStack.length = 0; } },
    undo(state) { const c = undoStack.pop(); if (c) { applyChanges(state, invertChanges(c)); redoStack.push(c); } return !!c; },
    redo(state) { const c = redoStack.pop(); if (c) { applyChanges(state, c); undoStack.push(c); } return !!c; },
    get canUndo() { return undoStack.length > 0; },
    get canRedo() { return redoStack.length > 0; },
    clear() { undoStack.length = 0; redoStack.length = 0; },
  };
}

// ---------- 合法性 ----------
// 家具占位：type 定义 { w, d }（格），rot 0-3（0/2 不换向，1/3 交换宽深）
export function furnitureFootprint(def, rot) {
  const swap = rot % 2 === 1;
  return { w: swap ? def.d : def.w, d: swap ? def.w : def.d };
}
// 检查家具放置：边界 + 与其他家具不重叠（返回 null=合法，否则字符串原因）
export function checkFurniture(state, f, defs, lim) {
  const def = defs[f.type]; if (!def) return '未知家具';
  const fp = furnitureFootprint(def, f.rot);
  const half = Math.floor(fp.w / 2), halfD = Math.floor(fp.d / 2);
  for (let x = f.x - half; x <= f.x + (fp.w - 1 - half); x++) {
    for (let z = f.z - halfD; z <= f.z + (fp.d - 1 - halfD); z++) {
      if (!inBounds(x, z, lim)) return '超出地图边界';
      for (const [id, other] of state.furniture) {
        if (id === f.id) continue;
        const od = defs[other.type]; if (!od) continue;
        const ofp = furnitureFootprint(od, other.rot);
        const oh = Math.floor(ofp.w / 2), ohD = Math.floor(ofp.d / 2);
        if (x >= other.x - oh && x <= other.x + (ofp.w - 1 - oh) && z >= other.z - ohD && z <= other.z + (ofp.d - 1 - ohD)) return '与家具重叠';
      }
    }
  }
  return null;
}

// ---------- 房间识别（洪水填充：墙围合的封闭区域 = 房间） ----------
// 返回 [{cells:[[x,z]...], area}] —— 从 (x,z) 出发、不跨墙能到达的格子集合
export function floodRoom(state, sx, sz, lim) {
  if (state.floors.size + state.walls.size === 0) return null;
  const seen = new Set([`${sx},${sz}`]); const queue = [[sx, sz]]; const cells = [];
  let head = 0; // 索引指针代替 shift()，大房间填充从 O(n²) 降到 O(n)
  while (head < queue.length) {
    const [x, z] = queue[head++]; cells.push([x, z]);
    if (cells.length > BUILD_LIMITS.floors) break; // 防炸
    const nbrs = [[x, z + 1, WALL_N], [x + 1, z, WALL_E], [x, z - 1, WALL_S], [x - 1, z, WALL_W]];
    for (const [nx, nz, s] of nbrs) {
      if (!inBounds(nx, nz, lim) || seen.has(`${nx},${nz}`)) continue;
      const wk = wallKey(x, z, s);
      if (state.walls.has(wk) && !state.openings.has(wk)) continue; // 有墙且无门窗=不可通行
      seen.add(`${nx},${nz}`); queue.push([nx, nz]);
    }
  }
  return { cells, area: cells.length };
}

// ---------- 存档 ----------
export function serializeBuilding(state) {
  const map2obj = m => Object.fromEntries(m);
  return { v: 1, walls: map2obj(state.walls), openings: map2obj(state.openings), floors: map2obj(state.floors), zones: map2obj(state.zones), furniture: map2obj(state.furniture) };
}
// 坏档清洗：只留合法键值，超量截断
export function sanitizeBuilding(raw, lim) {
  const out = createState();
  if (!raw || typeof raw !== 'object') return out;
  const intKey = k => { const p = k.split(',').map(Number); return p.length === 3 && p.every(Number.isInteger) ? p : null; };
  let n = 0;
  for (const k in (raw.walls || {})) {
    if (n >= BUILD_LIMITS.walls) break;
    const p = intKey(k); if (!p || p[2] < WALL_N || p[2] > WALL_W) continue;
    const mat = Number(raw.walls[k]); if (!WALL_MATS.some(m => m.id === mat)) continue;
    if (!inBounds(p[0], p[1], lim)) continue;
    out.walls.set(wallKey(p[0], p[1], p[2]), mat); n++;
  }
  for (const k in (raw.openings || {})) {
    const p = intKey(k); if (!p) continue;
    const v = raw.openings[k]; if (!v || (v.kind !== 'door' && v.kind !== 'window')) continue;
    if (!out.walls.has(wallKey(p[0], p[1], p[2]))) continue; // 门窗必须挂在存在的墙上
    out.openings.set(wallKey(p[0], p[1], p[2]), { kind: v.kind });
  }
  n = 0;
  for (const k in (raw.floors || {})) {
    if (n >= BUILD_LIMITS.floors) break;
    const p = k.split(',').map(Number);
    if (p.length !== 2 || !p.every(Number.isInteger) || !inBounds(p[0], p[1], lim)) continue;
    const mat = Number(raw.floors[k]); if (!FLOOR_MATS.some(m => m.id === mat)) continue;
    out.floors.set(`${p[0]},${p[1]}`, mat); n++;
  }
  n = 0;
  for (const k in (raw.zones || {})) {
    if (n >= BUILD_LIMITS.zones) break;
    const p = k.split(',').map(Number);
    if (p.length !== 2 || !p.every(Number.isInteger) || !inBounds(p[0], p[1], lim)) continue;
    const t = Number(raw.zones[k]); if (!ZONE_TYPES.some(z => z.id === t)) continue;
    out.zones.set(`${p[0]},${p[1]}`, t); n++;
  }
  n = 0;
  for (const k in (raw.furniture || {})) {
    if (n >= BUILD_LIMITS.furniture) break;
    const f = raw.furniture[k];
    if (!f || !Number.isInteger(f.type) || !Number.isInteger(f.x) || !Number.isInteger(f.z)) continue;
    if (!inBounds(f.x, f.z, lim)) continue;
    out.furniture.set(String(k), { id: String(k), type: f.type, x: f.x, z: f.z, rot: (f.rot & 3), meta: f.meta ?? null }); n++;
  }
  return out;
}
