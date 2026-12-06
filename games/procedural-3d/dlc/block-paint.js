// dlc/block-paint.js — 方块画笔（迷你世界式刷方块，单人沙盒专用）
// 和地形画笔的区别：刷出来的是真实 3D 方块（有体积、有高度），能砌墙、盖楼、围院子。
// 数据：稀疏格子表 {'x|z': 类型*100+层数}，随沙盒地图存本机（IndexedDB），不联网。
// 渲染：单个 InstancedMesh + 每实例颜色/矩阵，两万方块一次绘制调用，手机也扛得住。
// 环世界式能力：矩形拖放（▭框出周长墙 / ▉实心铺地板）+ 撤销最近一笔。

export const BP_TYPES = [
  { id: 1, name: '木板', color: 0xb98c5a },
  { id: 2, name: '石砖', color: 0x9aa2ab },
  { id: 3, name: '红砖', color: 0xc05a4e },
  { id: 4, name: '玻璃', color: 0xa8d8e8 },
  { id: 5, name: '金块', color: 0xe8c25a },
];
export const BP_MAX = 20000;   // 方块总数上限，防炸档
export const BP_HMIN = 1, BP_HMAX = 8; // 单格层数范围（每层1米）
export const BP_UNDO_MAX = 20; // 撤销步数上限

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
// 纯逻辑：矩形覆盖的格子（mode 1=周长 2=实心；起点终点为格子坐标，任意方向）
export function rectCells(x0, z0, x1, z1, mode) {
  const out = [];
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
  const za = Math.min(z0, z1), zb = Math.max(z0, z1);
  for (let x = xa; x <= xb; x++) for (let z = za; z <= zb; z++) {
    if (mode === 1 && x !== xa && x !== xb && z !== za && z !== zb) continue;
    out.push([x, z]);
  }
  return out;
}
// 纯逻辑：环世界式拖放计数——宽×长 + 这一笔实际要放的格子数
export function rectLabelText(x0, z0, x1, z1, mode) {
  const w = Math.abs(x1 - x0) + 1, h = Math.abs(z1 - z0) + 1;
  const count = rectCells(x0, z0, x1, z1, mode).length;
  return `${w}×${h} · ${count}格`;
}

// 0361 可建造边界：四条边线顶点（LineSegments 每段2端点），框出可刷范围防越界盲刷
// 顶点按 3 分量（x,y,z）给足 8 顶点×3=24 个数——第89轮E2E实测发现旧版只给16个数（2分量），
// 按3分量解析得 count=5.33 非整数，渲染读越界产生 NaN（computeBoundingSphere 报错）
export function boundaryPoints(cell, lim) {
  const w = lim * cell;
  return [
    -w,0,-w,  w,0,-w,   // 南边（z=-w）
    -w,0,w,   w,0,w,    // 北边（z=+w）
    -w,0,-w,  -w,0,w,   // 西边（x=-w）
    w,0,-w,   w,0,w,    // 东边（x=+w）
  ];
}

// 0386 支撑模式：新放方块需四邻有方块或贴可建造边界（边界=地面边缘支撑），防悬空孤岛
export function isSupported(x, z, has, lim) {
  if (Math.abs(x) === lim || Math.abs(z) === lim) return true;
  return has(x + 1, z) || has(x - 1, z) || has(x, z + 1) || has(x, z - 1);
}

// ---------- 运行时（只在沙盒地图内初始化） ----------
let C = null; // {THREE, scene, SB_SIZE, SB_LIMIT, CELL, toast, onChange, isCellUsed, onEnable}
let LIM = 0; // 格子序号边界（SB_LIMIT 是世界单位，序号要除以 CELL）
let mesh = null, dummy = null, col = null, preview = null;
let blocks = new Map();
let brush = 1, type = 1, height = 3, on = false;
let rectMode = 0; // 0=自由刷 1=矩形框 2=矩形实心
let supportMode = false; // 0386 支撑模式（默认关，不改变现有自由刷玩法）
let rectStart = null, rectLast = null;
let lastCell = null, rebuildQueued = false;
let stroke = null;               // 当前一笔的改动记录 key->旧值(null=原本没有)
let undoStack = [];              // 已完成笔画的撤销栈
let uiBar = null, uiBtn = null;
let rectLbl = null, ptrX = 0, ptrY = 0; // 拖放计数标签与指针位置（跟随手指/鼠标）

function ensureRectLbl() {
  if (rectLbl) return;
  rectLbl = document.createElement('div');
  rectLbl.id = 'bpRectLbl';
  rectLbl.style.cssText = 'position:fixed;left:0;top:0;z-index:93000;pointer-events:none;display:none;padding:3px 9px;border:2px solid #fff;border-radius:9px;background:#fffdf0ee;color:#40536a;font-size:12px;font-weight:800;font-family:system-ui,sans-serif;box-shadow:0 4px 10px #466b7340;white-space:nowrap';
  document.body.appendChild(rectLbl);
  window.addEventListener('pointerdown', e => { ptrX = e.clientX; ptrY = e.clientY; }, true);
  window.addEventListener('pointermove', e => {
    ptrX = e.clientX; ptrY = e.clientY;
    if (rectLbl && rectLbl.style.display === 'block') placeRectLbl();
  }, true);
}
function placeRectLbl() {
  if (!rectLbl) return;
  const x = Math.min(Math.max(8, ptrX + 16), window.innerWidth - rectLbl.offsetWidth - 8);
  const y = Math.min(Math.max(8, ptrY - 36), window.innerHeight - rectLbl.offsetHeight - 8);
  rectLbl.style.left = x + 'px'; rectLbl.style.top = y + 'px';
}

function rebuild() {
  if (!mesh) return;
  let i = 0;
  for (const [k, v] of blocks) {
    const [x, z] = k.split('|').map(Number);
    const { t, h } = decodeBlock(v);
    dummy.position.set(x * C.CELL, h / 2, z * C.CELL); // 格子序号×CELL=世界坐标，与地面网格/地形颜色对齐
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
function recordKey(key) { if (stroke && !stroke.has(key)) stroke.set(key, blocks.has(key) ? blocks.get(key) : null); }
function applyCell(x, z) {
  const key = x + '|' + z;
  if (Math.abs(x) > LIM || Math.abs(z) > LIM) return false;
  if (!type) { // 擦除不受物件格子限制，否则先刷后摆的方块永远擦不掉
    if (!blocks.has(key)) return false;
    recordKey(key); blocks.delete(key); return true;
  }
  if (C.isCellUsed && C.isCellUsed(x, z)) return false; // 有物件（树/屋等）的格子不刷，避免穿模
  if (supportMode && !blocks.has(key) && !isSupported(x, z, (a, b) => blocks.has(a + '|' + b), LIM)) return false; // 支撑模式：新格需邻接已有方块或贴边，已有格改高/改色不受限
  if (!blocks.has(key) && blocks.size >= BP_MAX) return false; // 运行时守上限，超量不静默丢已有方块
  const v = encodeBlock(type, height);
  if (blocks.get(key) === v) return false;
  recordKey(key); blocks.set(key, v); return true;
}
function afterChange() { queueRebuild(); if (C.onChange) C.onChange(); }
function paintBrush(wx, wz) {
  if (!C) return;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const r = Math.max(0, Math.min(2, brush - 1));
  let changed = false;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (applyCell(cx + dx, cz + dz)) changed = true;
  }
  if (changed) afterChange();
}
function pushUndo() {
  if (stroke && stroke.size) { undoStack.push(stroke); if (undoStack.length > BP_UNDO_MAX) undoStack.shift(); }
  stroke = null;
}
function updatePreview() {
  if (!preview) return;
  if (rectMode && rectStart && rectLast) {
    const [x0, z0] = rectStart, [x1, z1] = rectLast;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    preview.position.set(cx * C.CELL, 0.12, cz * C.CELL);
    preview.scale.set(Math.abs(x1 - x0) + 1, 1, Math.abs(z1 - z0) + 1).multiplyScalar(C.CELL);
    preview.visible = true;
    // 环世界式：拖动时在指针旁实时显示宽×长与格子数
    ensureRectLbl();
    rectLbl.textContent = rectLabelText(x0, z0, x1, z1, rectMode);
    rectLbl.style.display = 'block';
    placeRectLbl();
  } else {
    preview.visible = false;
    if (rectLbl) rectLbl.style.display = 'none';
  }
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
  uiBar.querySelectorAll('[data-brm]').forEach(b => {
    const sel = Number(b.dataset.brm) === rectMode;
    b.style.background = sel ? '#79d887' : '#fff';
    b.style.color = sel ? '#fff' : '#40536a';
  });
  const sb = uiBar.querySelector('[data-bsup]');
  if (sb) { sb.style.background = supportMode ? '#79d887' : '#fff'; sb.style.color = supportMode ? '#fff' : '#40536a'; }
  const hv = uiBar.querySelector('#bpHv');
  if (hv) hv.textContent = height + '层';
}
function setEnabled(v) {
  on = !!v;
  if (uiBar) uiBar.style.display = on ? 'flex' : 'none';
  if (uiBtn) uiBtn.style.background = on ? '#d8f3e4' : '#fffdf0e8';
  if (on && C) {
    if (C.onEnable) C.onEnable('block');
    if (C.toast) C.toast('点/拖刷方块；▭框拖一圈出墙、▉实心铺地板，拖动时显示格子数；↩撤销上一笔');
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
    <button data-brm="0" title="自由刷" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">自由</button>
    <button data-brm="1" title="拖矩形出周长墙" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">▭框</button>
    <button data-brm="2" title="拖矩形铺满地板" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">▉实心</button>
    <button data-bsup="1" title="支撑模式：新方块需邻接已有方块或贴可建造边界，防悬空孤岛" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">🪨支撑</button>
    <button data-bundo="1" title="撤销最近一笔" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">↩撤销</button>
    <button data-bx="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">✕</button>`;
  uiBar.querySelectorAll('[data-bp]').forEach(b => b.onclick = () => { type = Number(b.dataset.bp); refreshSel(); });
  uiBar.querySelectorAll('[data-bb]').forEach(b => b.onclick = () => { brush = Number(b.dataset.bb); refreshSel(); });
  uiBar.querySelectorAll('[data-brm]').forEach(b => b.onclick = () => { rectMode = Number(b.dataset.brm); refreshSel(); });
  uiBar.querySelectorAll('[data-bh]').forEach(b => b.onclick = () => {
    height = Math.max(BP_HMIN, Math.min(BP_HMAX, height + Number(b.dataset.bh)));
    refreshSel();
  });
  uiBar.querySelector('[data-bsup]').onclick = () => {
    supportMode = !supportMode; refreshSel();
    if (C && C.toast) C.toast(supportMode ? '支撑模式开：新方块需邻接已有方块或贴边' : '支撑模式关：自由刷');
  };
  uiBar.querySelector('[data-bundo]').onclick = () => undo();
  uiBar.querySelector('[data-bx]').onclick = () => setEnabled(false);
  document.body.appendChild(uiBar);
  refreshSel();
}

export function initBlockPaint(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene) return;
  C = ctx;
  C.SB_LIMIT = ctx.SB_LIMIT !== undefined ? ctx.SB_LIMIT : ctx.SB_SIZE / 2 - 2;
  LIM = Math.max(1, Math.floor(C.SB_LIMIT / C.CELL)); // 世界半宽换算成格子序号边界
  const geo = new ctx.THREE.BoxGeometry(1, 1, 1);
  const mat = new ctx.THREE.MeshLambertMaterial({ color: 0xffffff });
  mesh = new ctx.THREE.InstancedMesh(geo, mat, BP_MAX);
  mesh.instanceMatrix.setUsage(ctx.THREE.DynamicDrawUsage);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  ctx.scene.add(mesh);
  // 矩形拖放预览：半透明平面
  preview = new ctx.THREE.Mesh(
    new ctx.THREE.PlaneGeometry(1, 1),
    new ctx.THREE.MeshBasicMaterial({ color: 0x79d887, transparent: true, opacity: 0.3, depthWrite: false })
  );
  preview.rotation.x = -Math.PI / 2;
  preview.renderOrder = 3;
  preview.visible = false;
  ctx.scene.add(preview);
  dummy = new ctx.THREE.Object3D();
  col = new ctx.THREE.Color();
  // 0361 可建造边界显示：进沙盒即见淡绿边框，与地面网格/方块对齐（视觉观感待真机）
  const bgeo = new ctx.THREE.BufferGeometry();
  bgeo.setAttribute('position', new ctx.THREE.Float32BufferAttribute(boundaryPoints(C.CELL, LIM), 3));
  const bline = new ctx.THREE.LineSegments(bgeo, new ctx.THREE.LineBasicMaterial({ color: 0x8fe3a3, transparent: true, opacity: 0.55, depthWrite: false }));
  bline.position.y = 0.3; bline.renderOrder = 2;
  ctx.scene.add(bline);
  buildUI();
}
export function isEnabled() { return on; }
export function setOn(v) { setEnabled(!!v); }
export function beginPaint(wx, wz) {
  if (!C) return; // 与 dragPaint/paintBrush 一致的空上下文守卫
  lastCell = null; pushUndo(); stroke = new Map();
  if (rectMode) {
    rectStart = [Math.round(wx / C.CELL), Math.round(wz / C.CELL)];
    rectLast = rectStart.slice(); updatePreview();
  } else paintBrush(wx, wz);
}
export function dragPaint(wx, wz) {
  if (!C) return;
  const k = Math.round(wx / C.CELL) + '|' + Math.round(wz / C.CELL);
  if (rectMode) {
    rectLast = [Math.round(wx / C.CELL), Math.round(wz / C.CELL)];
    updatePreview();
    return;
  }
  if (k === lastCell) return;
  lastCell = k; paintBrush(wx, wz);
}
export function endPaint() {
  if (rectMode && rectStart && rectLast) {
    pushUndo(); stroke = new Map();
    let changed = false;
    for (const [x, z] of rectCells(rectStart[0], rectStart[1], rectLast[0], rectLast[1], rectMode)) {
      if (applyCell(x, z)) changed = true;
    }
    if (changed) afterChange();
  }
  pushUndo();
  rectStart = rectLast = null; lastCell = null;
  if (preview) preview.visible = false;
  if (rectLbl) rectLbl.style.display = 'none';
}
export function undo() {
  const s = undoStack.pop();
  if (!s) { if (C && C.toast) C.toast('没有可撤销的了'); return; }
  for (const [k, v] of s) { if (v == null) blocks.delete(k); else blocks.set(k, v); }
  afterChange();
}
// 供规划蓝图「照着建」：批量写入方块（带撤销记录）。入参逐条校验——坏数据跳过不进档，
// 否则越界类型会让 rebuild() 取色时抛错，rAF 循环反复崩溃拖垮整个方块层
export function paintCells(list) {
  if (!Array.isArray(list) || !list.length) return;
  pushUndo(); stroke = new Map();
  let changed = false;
  for (const it of list) {
    if (!Array.isArray(it) || it.length < 3) continue;
    const [x, z, t, h] = it;
    if (!Number.isInteger(x) || !Number.isInteger(z) || !Number.isInteger(t) || !Number.isInteger(h)) continue;
    if (t < 1 || t > BP_TYPES.length || h < BP_HMIN || h > BP_HMAX) continue;
    const prevType = type, prevH = height;
    type = t; height = h;
    if (applyCell(x, z)) changed = true;
    type = prevType; height = prevH;
  }
  if (changed) afterChange();
  pushUndo();
}
export function getBlockData() { const o = {}; for (const [k, v] of blocks) o[k] = v; return o; }
// 统一橡皮擦：擦掉一格刷的方块，不检查开关与当前笔刷
export function eraseCell(wx, wz) {
  if (!C) return false;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const key = cx + '|' + cz;
  if (!blocks.has(key)) return false;
  undoStack.push(new Map([[key, blocks.get(key)]]));
  if (undoStack.length > BP_UNDO_MAX) undoStack.shift();
  blocks.delete(key); afterChange();
  return true;
}
export function applyBlockData(raw) {
  blocks = new Map(Object.entries(sanitizeBlocks(raw)));
  undoStack = [];
  rebuild();
}
export function blockCount() { return blocks.size; }
