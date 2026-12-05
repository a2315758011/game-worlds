// dlc/terrain-paint.js — 地形画笔（环世界式格子刷子，单人沙盒专用）
// 在沙盒地面铺一层可刷的地形：泥路/石板/沙地/雪地/水面，橡皮擦恢复草地。
// 数据：稀疏格子表 {'x|z': 类型号}，随沙盒地图存本机（IndexedDB），不联网。
// 渲染：每格一像素的画布贴图 + NearestFilter，格子边缘清晰、性能开销极小。

export const TP_TYPES = [
  { id: 1, name: '泥路', color: '#c2a06e', alpha: 1 },
  { id: 2, name: '石板', color: '#a3abb3', alpha: 1 },
  { id: 3, name: '沙地', color: '#e9dca8', alpha: 1 },
  { id: 4, name: '雪地', color: '#f3f7fa', alpha: 1 },
  { id: 5, name: '水面', color: '#7fc9dd', alpha: 0.82 },
];
export const TP_MAX = 45000; // 300米图满打 150*150=22500 格，留余量防炸档

// 纯逻辑：刷子覆盖的格子偏移（1=单格 2=3x3 3=5x5，越界收敛）
export function brushOffsets(size) {
  const r = Math.max(0, Math.min(2, Math.round(Number(size) || 1) - 1));
  const out = [];
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) out.push([dx, dz]);
  return out;
}
// 纯逻辑：存档清洗——只留合法键值，超量截断，坏数据不崩档
export function sanitizeTerrain(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {}; let n = 0;
  for (const k in raw) {
    if (n >= TP_MAX) break;
    if (!/^-?\d+\|-?\d+$/.test(k)) continue;
    const v = Number(raw[k]);
    if (!Number.isInteger(v) || v < 1 || v > TP_TYPES.length) continue;
    out[k] = v; n++;
  }
  return out;
}

// ---------- 运行时（只在沙盒地图内初始化） ----------
let C = null; // {THREE, scene, SB_SIZE, CELL, toast, onChange}
let overlay = null, tex = null, c2d = null, N = 0;
let cells = new Map();
let brush = 1, type = 1, on = false;
let lastCell = null;
let stroke = null, undoStack = []; // 撤销：当前一笔改动 + 已完成笔画栈
let uiBar = null, uiBtn = null;

function hexShade(hex, d) {
  const n = parseInt(hex.slice(1), 16);
  const ch = s => Math.max(0, Math.min(255, ((n >> s) & 255) + d));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
function cellHash(cx, cz) { return ((cx * 73856093) ^ (cz * 19349663)) >>> 0; }
function drawCell(cx, cz, t) {
  const px = cx + N / 2, pz = cz + N / 2;
  if (px < 0 || px >= N || pz < 0 || pz >= N) return;
  if (!t) { c2d.clearRect(px, pz, 1, 1); return; }
  const def = TP_TYPES[t - 1];
  const d = (cellHash(cx, cz) % 9) - 4; // 每格轻微明暗差，避免大色块死板
  c2d.globalAlpha = def.alpha;
  c2d.fillStyle = hexShade(def.color, d);
  c2d.fillRect(px, pz, 1, 1);
  c2d.globalAlpha = 1;
}
function redrawAll() {
  c2d.clearRect(0, 0, N, N);
  for (const [k, t] of cells) { const [cx, cz] = k.split('|').map(Number); drawCell(cx, cz, t); }
  if (tex) tex.needsUpdate = true;
}
function recordKey(key) { if (stroke && !stroke.has(key)) stroke.set(key, cells.has(key) ? cells.get(key) : null); }
function paintBrush(wx, wz) {
  if (!C) return;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  for (const [dx, dz] of brushOffsets(brush)) {
    const x = cx + dx, z = cz + dz, key = x + '|' + z;
    // 边界守卫：贴图画布只覆盖地图内格子（像素 cx+N/2 ∈ [0,N)），界外格子存了也渲染不出，
    // 只会变成「看不见却占存档」的垃圾数据
    if (x < -N / 2 || x >= N / 2 || z < -N / 2 || z >= N / 2) continue;
    if (!type) { if (cells.has(key)) { recordKey(key); cells.delete(key); drawCell(x, z, 0); } }
    else if (cells.has(key)) { if (cells.get(key) !== type) { recordKey(key); cells.set(key, type); drawCell(x, z, type); } }
    else { if (cells.size >= TP_MAX) continue; recordKey(key); cells.set(key, type); drawCell(x, z, type); }
  }
  if (tex) tex.needsUpdate = true;
  if (C.onChange) C.onChange();
}
function pushUndo() {
  if (stroke && stroke.size) { undoStack.push(stroke); if (undoStack.length > 20) undoStack.shift(); }
  stroke = null;
}
export function undoTerrain() {
  const s = undoStack.pop();
  if (!s) { if (C && C.toast) C.toast('没有可撤销的了'); return; }
  for (const [k, v] of s) {
    const [x, z] = k.split('|').map(Number);
    if (v == null) cells.delete(k); else cells.set(k, v);
    drawCell(x, z, v || 0);
  }
  if (tex) tex.needsUpdate = true;
  if (C.onChange) C.onChange();
}
function updateOverlayVisible() { if (overlay) overlay.visible = on || cells.size > 0; }
function refreshSel() {
  if (!uiBar) return;
  uiBar.querySelectorAll('[data-tp]').forEach(b => {
    const sel = Number(b.dataset.tp) === type;
    b.style.boxShadow = sel ? '0 0 0 3px #79d887' : '0 0 0 2px #cbd5dd';
  });
  uiBar.querySelectorAll('[data-tb]').forEach(b => {
    const sel = Number(b.dataset.tb) === brush;
    b.style.background = sel ? '#79d887' : '#fff';
    b.style.color = sel ? '#fff' : '#40536a';
  });
}
function setEnabled(v) {
  on = !!v;
  if (uiBar) uiBar.style.display = on ? 'flex' : 'none';
  if (uiBtn) uiBtn.style.background = on ? '#d8f3e4' : '#fffdf0e8';
  updateOverlayVisible();
  if (on && C) {
    if (C.onEnable) C.onEnable('terrain');
    if (C.toast) C.toast('点/拖地面刷地形；选颜色和刷子大小，🧽擦回草地');
  }
}
export function setOn(v) { setEnabled(!!v); }
function buildUI() {
  uiBtn = document.createElement('button');
  uiBtn.id = 'tpBtn';
  uiBtn.textContent = '🎨 地形';
  uiBtn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:52px;z-index:41;padding:6px 12px;border:2px solid #fff;border-radius:12px;background:#fffdf0e8;color:#40536a;font-size:12px;font-weight:800;box-shadow:0 4px 0 #75b8c2;cursor:pointer;font-family:system-ui,sans-serif';
  uiBtn.onclick = () => setEnabled(!on);
  document.body.appendChild(uiBtn);

  uiBar = document.createElement('div');
  uiBar.id = 'tpBar';
  uiBar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:78px;z-index:45;display:none;gap:6px;align-items:center;padding:7px 10px;border:2px solid #fff;border-radius:14px;background:#fffdf0ee;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif';
  const sw = TP_TYPES.map(t => `<button data-tp="${t.id}" title="${t.name}" style="width:34px;height:34px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px #cbd5dd;background:${t.color};cursor:pointer;padding:0"></button>`).join('');
  uiBar.innerHTML = `${sw}<button data-tp="0" title="橡皮擦（恢复草地）" style="width:34px;height:34px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px #cbd5dd;background:#f4faf0;font-size:15px;cursor:pointer;padding:0">🧽</button>
    <span style="width:1px;height:26px;background:#cbd5dd"></span>
    <button data-tb="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">小刷</button>
    <button data-tb="2" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">中刷</button>
    <button data-tb="3" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">大刷</button>
    <button data-tundo="1" title="撤销最近一笔" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">↩撤销</button>
    <button data-tsave="1" title="把当前地形存成方案" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">💾</button>
    <button data-tload="1" title="应用已存的地形方案" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">📂</button>
    <button data-tx="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">✕</button>`;
  uiBar.querySelectorAll('[data-tp]').forEach(b => b.onclick = () => { type = Number(b.dataset.tp); refreshSel(); });
  uiBar.querySelectorAll('[data-tb]').forEach(b => b.onclick = () => { brush = Number(b.dataset.tb); refreshSel(); });
  uiBar.querySelector('[data-tundo]').onclick = () => undoTerrain();
  uiBar.querySelector('[data-tsave]').onclick = () => {
    if (!C) return;
    const name = prompt('方案名（存当前地形，最多12字）');
    if (name == null) return;
    if (savePreset(name, getTerrainData())) { if (C.toast) C.toast('地形方案「' + sanitizePresetName(name) + '」已存本机'); }
    else if (C.toast) C.toast('方案名限12字，只留汉字/字母/数字/_-');
  };
  uiBar.querySelector('[data-tload]').onclick = () => {
    if (!C) return;
    const name = prompt('应用哪个地形方案？');
    if (name == null) return;
    const d = loadPreset(name);
    if (d) { applyTerrainData(d); if (C.onChange) C.onChange(); if (C.toast) C.toast('地形方案「' + sanitizePresetName(name) + '」已应用，随地图自动保存'); }
    else if (C.toast) C.toast('没找到这个方案');
  };
  uiBar.querySelector('[data-tx]').onclick = () => setEnabled(false);
  document.body.appendChild(uiBar);
  refreshSel();
}

export function initTerrainPaint(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene) return;
  C = ctx;
  N = Math.max(2, Math.round(ctx.SB_SIZE / ctx.CELL));
  const cv = document.createElement('canvas'); cv.width = N; cv.height = N;
  c2d = cv.getContext('2d');
  tex = new ctx.THREE.CanvasTexture(cv);
  tex.magFilter = ctx.THREE.NearestFilter; tex.minFilter = ctx.THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = ctx.THREE.SRGBColorSpace;
  overlay = new ctx.THREE.Mesh(
    new ctx.THREE.PlaneGeometry(ctx.SB_SIZE, ctx.SB_SIZE),
    new ctx.THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  overlay.rotation.x = -Math.PI / 2;
  // 平面左移半格，让像素中心对齐 snapV 格心（物件落点），刷子与建造格子完全对齐
  overlay.position.set(-ctx.CELL / 2, 0.03, -ctx.CELL / 2);
  overlay.visible = false;
  ctx.scene.add(overlay);
  buildUI();
}
export function isEnabled() { return on; }
export function beginPaint(wx, wz) { if (!C) return; pushUndo(); stroke = new Map(); lastCell = null; paintBrush(wx, wz); }
export function dragPaint(wx, wz) {
  if (!C) return;
  const k = Math.round(wx / C.CELL) + '|' + Math.round(wz / C.CELL);
  if (k === lastCell) return;
  lastCell = k; paintBrush(wx, wz);
}
export function endPaint() { pushUndo(); lastCell = null; }
// 统一橡皮擦：擦掉一格地形涂色（恢复草地），不检查开关与当前笔刷
// ---------- 0396 地形方案保存：整套地形存本机，一键换风格 ----------
export function sanitizePresetName(raw) {
  const s = String(raw ?? '').trim().slice(0, 12);
  return /^[0-9A-Za-z\u4e00-\u9fa5_-]+$/.test(s) ? s : null;
}
export function presetKey(name) { return 'tp-preset-' + name; }
export function savePreset(name, data) {
  const n = sanitizePresetName(name);
  if (!n) return false;
  try { localStorage.setItem(presetKey(n), JSON.stringify(sanitizeTerrain(data))); return true; } catch (e) { return false; }
}
export function loadPreset(name) {
  const n = sanitizePresetName(name);
  if (!n) return null;
  try { const r = JSON.parse(localStorage.getItem(presetKey(n))); return r && typeof r === 'object' ? sanitizeTerrain(r) : null; } catch (e) { return null; }
}
export function deletePreset(name) {
  const n = sanitizePresetName(name);
  if (!n) return false;
  localStorage.removeItem(presetKey(n)); return true;
}
export function eraseCell(wx, wz) {
  if (!C) return false;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const key = cx + '|' + cz;
  if (!cells.has(key)) return false;
  undoStack.push(new Map([[key, cells.get(key)]]));
  if (undoStack.length > 20) undoStack.shift();
  cells.delete(key); drawCell(cx, cz, 0);
  if (tex) tex.needsUpdate = true;
  if (C.onChange) C.onChange();
  return true;
}
export function getTerrainData() { const o = {}; for (const [k, v] of cells) o[k] = v; return o; }
export function applyTerrainData(raw) {
  cells = new Map(Object.entries(sanitizeTerrain(raw)));
  undoStack = [];
  redrawAll(); updateOverlayVisible();
}
