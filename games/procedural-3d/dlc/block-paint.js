// dlc/block-paint.js — 方块画笔（迷你世界式刷方块，单人沙盒专用）
// 和地形画笔的区别：刷出来的是真实 3D 方块（有体积、有高度），能砌墙、盖楼、围院子。
// 数据：稀疏格子表 {'x|z': 类型*100+层数}，随沙盒地图存本机（IndexedDB），不联网。
// 渲染：单个 InstancedMesh + 每实例颜色/矩阵，两万方块一次绘制调用，手机也扛得住。

export const BP_TYPES = [
  { id: 1, name: '木板', color: 0xb98c5a },
  { id: 2, name: '石砖', color: 0x9aa2ab },
  { id: 3, name: '红砖', color: 0xc05a4e },
  { id: 4, name: '玻璃', color: 0xa8d8e8 },
  { id: 5, name: '金块', color: 0xe8c25a },
];
export const BP_MAX = 20000;   // 方块总数上限，防炸档
export const BP_HMIN = 1, BP_HMAX = 8; // 单格层数范围（每层1米）

// 纯逻辑：存档清洗——只留合法键值，超量截断，坏数据不崩档
export function sanitizeBlocks(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {}; let n = 0;
  for (const k in raw) {
    if (n >= BP_MAX) break;
    if (!/^-?\d+\|-?\d+$/.test(k)) continue;
    const v = Number(raw[k]);
    if (!Number.isInteger(v)) continue;
    const t = Math.floor(v / 100), h = v % 100;
    if (t < 1 || t > BP_TYPES.length || h < BP_HMIN || h > BP_HMAX) continue;
    out[k] = v; n++;
  }
  return out;
}
// 纯逻辑：编码/解码（类型*100+层数）
export function encodeBlock(t, h) { return t * 100 + h; }
export function decodeBlock(v) { return { t: Math.floor(v / 100), h: v % 100 }; }

// ---------- 运行时（只在沙盒地图内初始化） ----------
let C = null; // {THREE, scene, SB_SIZE, CELL, toast, onChange, isCellUsed, onEnable}
let mesh = null, dummy = null, col = null;
let blocks = new Map();
let brush = 1, type = 1, height = 3, on = false;
let lastCell = null, rebuildQueued = false;
let uiBar = null, uiBtn = null;

function rebuild() {
  if (!mesh) return;
  let i = 0;
  for (const [k, v] of blocks) {
    const [x, z] = k.split('|').map(Number);
    const { t, h } = decodeBlock(v);
    dummy.position.set(x, h / 2, z);
    dummy.scale.set(C.CELL * 0.96, h, C.CELL * 0.96);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(BP_TYPES[t - 1].color));
    i++;
  }
  mesh.count = i;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
function queueRebuild() {
  if (rebuildQueued || !C) return;
  rebuildQueued = true;
  requestAnimationFrame(() => { rebuildQueued = false; rebuild(); });
}
function paintBrush(wx, wz) {
  if (!C) return;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const r = Math.max(0, Math.min(2, brush - 1));
  let changed = false;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const x = cx + dx, z = cz + dz, key = x + '|' + z;
    if (Math.abs(x) > C.SB_LIMIT || Math.abs(z) > C.SB_LIMIT) continue;
    if (!type) { if (blocks.has(key)) { blocks.delete(key); changed = true; } } // 擦除不受物件格子限制，否则先刷后摆的方块永远擦不掉
    else {
      if (C.isCellUsed && C.isCellUsed(x, z)) continue; // 有物件（树/屋等）的格子不刷，避免穿模
      if (!blocks.has(key) && blocks.size >= BP_MAX) continue; // 运行时守上限，超量不静默丢已有方块
      const v = encodeBlock(type, height);
      if (blocks.get(key) !== v) { blocks.set(key, v); changed = true; }
    }
  }
  if (changed) { queueRebuild(); if (C.onChange) C.onChange(); }
}
function refreshSel() {
  if (!uiBar) return;
  uiBar.querySelectorAll('[data-bp]').forEach(b => {
    const sel = Number(b.dataset.bp) === type;
    b.style.boxShadow = sel ? '0 0 0 3px #79d887' : '0 0 0 2px #cbd5dd';
  });
  uiBar.querySelectorAll('[data-bb]').forEach(b => {
    const sel = Number(b.dataset.bb) === brush;
    b.style.background = sel ? '#79d887' : '#fff';
    b.style.color = sel ? '#fff' : '#40536a';
  });
  const hv = uiBar.querySelector('#bpHv');
  if (hv) hv.textContent = height + '层';
}
function setEnabled(v) {
  on = !!v;
  if (uiBar) uiBar.style.display = on ? 'flex' : 'none';
  if (uiBtn) uiBtn.style.background = on ? '#d8f3e4' : '#fffdf0e8';
  if (on && C) {
    if (C.onEnable) C.onEnable('block');
    if (C.toast) C.toast('点/拖地面刷方块：选材质、调层数，砌墙盖楼；🧽擦掉方块');
  }
}
function buildUI() {
  uiBtn = document.createElement('button');
  uiBtn.id = 'bpBtn';
  uiBtn.textContent = '🧱 方块';
  uiBtn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:52px;margin-left:76px;z-index:41;padding:6px 12px;border:2px solid #fff;border-radius:12px;background:#fffdf0e8;color:#40536a;font-size:12px;font-weight:800;box-shadow:0 4px 0 #75b8c2;cursor:pointer;font-family:system-ui,sans-serif';
  uiBtn.onclick = () => setEnabled(!on);
  document.body.appendChild(uiBtn);

  uiBar = document.createElement('div');
  uiBar.id = 'bpBar';
  uiBar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:78px;z-index:45;display:none;gap:6px;align-items:center;padding:7px 10px;border:2px solid #fff;border-radius:14px;background:#fffdf0ee;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif';
  const sw = BP_TYPES.map(t => `<button data-bp="${t.id}" title="${t.name}" style="width:34px;height:34px;border-radius:8px;border:3px solid #fff;box-shadow:0 0 0 2px #cbd5dd;background:#${t.color.toString(16).padStart(6, '0')};cursor:pointer;padding:0"></button>`).join('');
  uiBar.innerHTML = `${sw}<button data-bp="0" title="橡皮擦（擦掉方块）" style="width:34px;height:34px;border-radius:8px;border:3px solid #fff;box-shadow:0 0 0 2px #cbd5dd;background:#f4faf0;font-size:15px;cursor:pointer;padding:0">🧽</button>
    <span style="width:1px;height:26px;background:#cbd5dd"></span>
    <button data-bh="-1" style="width:28px;height:30px;border-radius:8px;border:1px solid #cbd5dd;font-size:14px;font-weight:800;cursor:pointer">−</button>
    <b id="bpHv" style="font-size:11px;min-width:30px;text-align:center">3层</b>
    <button data-bh="1" style="width:28px;height:30px;border-radius:8px;border:1px solid #cbd5dd;font-size:14px;font-weight:800;cursor:pointer">＋</button>
    <span style="width:1px;height:26px;background:#cbd5dd"></span>
    <button data-bb="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">小刷</button>
    <button data-bb="2" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">中刷</button>
    <button data-bb="3" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">大刷</button>
    <button data-bx="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">✕</button>`;
  uiBar.querySelectorAll('[data-bp]').forEach(b => b.onclick = () => { type = Number(b.dataset.bp); refreshSel(); });
  uiBar.querySelectorAll('[data-bb]').forEach(b => b.onclick = () => { brush = Number(b.dataset.bb); refreshSel(); });
  uiBar.querySelectorAll('[data-bh]').forEach(b => b.onclick = () => {
    height = Math.max(BP_HMIN, Math.min(BP_HMAX, height + Number(b.dataset.bh)));
    refreshSel();
  });
  uiBar.querySelector('[data-bx]').onclick = () => setEnabled(false);
  document.body.appendChild(uiBar);
  refreshSel();
}

export function initBlockPaint(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene) return;
  C = ctx;
  C.SB_LIMIT = ctx.SB_LIMIT !== undefined ? ctx.SB_LIMIT : ctx.SB_SIZE / 2 - 2;
  const geo = new ctx.THREE.BoxGeometry(1, 1, 1);
  const mat = new ctx.THREE.MeshLambertMaterial({ color: 0xffffff });
  mesh = new ctx.THREE.InstancedMesh(geo, mat, BP_MAX);
  mesh.instanceMatrix.setUsage(ctx.THREE.DynamicDrawUsage);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  ctx.scene.add(mesh);
  dummy = new ctx.THREE.Object3D();
  col = new ctx.THREE.Color();
  buildUI();
}
export function isEnabled() { return on; }
export function setOn(v) { setEnabled(!!v); }
export function beginPaint(wx, wz) { lastCell = null; paintBrush(wx, wz); }
export function dragPaint(wx, wz) {
  if (!C) return;
  const k = Math.round(wx / C.CELL) + '|' + Math.round(wz / C.CELL);
  if (k === lastCell) return;
  lastCell = k; paintBrush(wx, wz);
}
export function endPaint() { lastCell = null; }
export function getBlockData() { const o = {}; for (const [k, v] of blocks) o[k] = v; return o; }
export function applyBlockData(raw) {
  blocks = new Map(Object.entries(sanitizeBlocks(raw)));
  rebuild();
}
export function blockCount() { return blocks.size; }
