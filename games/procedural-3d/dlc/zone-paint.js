// dlc/zone-paint.js — 区域画笔（环世界式区域划分，单人沙盒专用）
// 在地图上划定命名区域：家区/仓库/农田/随你起名，半透明色块覆盖显示，可改名/删除/显隐。
// 数据：区域表 {id: 名字} + 格子归属 {'x|z': 区域id}，随沙盒地图存本机（IndexedDB），不联网。
// 渲染：每格一像素的画布贴图叠加在地形之上，半透明不挡地形颜色。

export const ZONE_COLORS = ['#e07a6a', '#6ab0e0', '#8fd06a', '#e0c46a', '#b06ae0', '#6ae0c4', '#e08fb0', '#9aa2ab', '#7ce06a', '#e0a06a'];
export const ZONE_MAX = 16;      // 区域数量上限
export const ZCELL_MAX = 45000;  // 区域格子总数上限，防炸档
export const ZONE_NAME_MAX = 8;  // 区域名最长字数
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// 纯逻辑：区域表清洗——只留数字 id 和非空短名字
export function sanitizeZones(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {}; let n = 0;
  for (const k in raw) {
    if (n >= ZONE_MAX) break;
    if (!/^\d+$/.test(k) || Number(k) < 1) continue;
    const name = String(raw[k]).trim().slice(0, ZONE_NAME_MAX);
    if (!name) continue;
    out[k] = name; n++;
  }
  return out;
}
// 纯逻辑：格子归属清洗——只留合法键和存在的区域 id
export function sanitizeZoneCells(raw, zoneIds) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const ok = zoneIds instanceof Set ? zoneIds
    : new Set((Array.isArray(zoneIds) ? zoneIds : Object.keys(zoneIds || {})).map(String));
  const out = {}; let n = 0;
  for (const k in raw) {
    if (n >= ZCELL_MAX) break;
    if (!/^-?\d+\|-?\d+$/.test(k)) continue;
    const v = Number(raw[k]);
    if (!Number.isInteger(v) || v < 1 || !ok.has(String(v))) continue;
    out[k] = v; n++;
  }
  return out;
}

// ---------- 运行时（只在沙盒地图内初始化） ----------
let C = null; // {THREE, scene, SB_SIZE, SB_LIMIT, CELL, toast, onChange, onEnable}
let LIM = 0; // 格子序号边界（SB_LIMIT 是世界单位，序号要除以 CELL）
let overlay = null, tex = null, c2d = null, N = 0;
let zones = new Map();   // id(数字) -> 名字
let cells = new Map();   // 'x|z' -> id
let brush = 1, curZone = 0, on = false, showZones = true; // curZone 0=擦除
let idSeq = 0; // 区域 id 发号器：只增不减——删除区域后新建不复用 id，防撤销把旧区域的格子恢复成新区域的颜色
let lastCell = null;
let stroke = null, undoStack = []; // 撤销：当前一笔改动 + 已完成笔画栈
let uiBar = null, uiBtn = null;

function zoneColor(id) { return ZONE_COLORS[(id - 1) % ZONE_COLORS.length]; }
function drawCell(cx, cz, id) {
  const px = cx + N / 2, pz = cz + N / 2;
  if (px < 0 || px >= N || pz < 0 || pz >= N) return;
  if (!id) { c2d.clearRect(px, pz, 1, 1); return; }
  c2d.globalAlpha = 0.42;
  c2d.fillStyle = zoneColor(id);
  c2d.fillRect(px, pz, 1, 1);
  c2d.globalAlpha = 1;
}
function redrawAll() {
  c2d.clearRect(0, 0, N, N);
  for (const [k, id] of cells) { const [cx, cz] = k.split('|').map(Number); drawCell(cx, cz, id); }
  if (tex) tex.needsUpdate = true;
}
function recordKey(key) { if (stroke && !stroke.has(key)) stroke.set(key, cells.has(key) ? cells.get(key) : null); }
function paintBrush(wx, wz) {
  if (!C) return;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const r = Math.max(0, Math.min(2, brush - 1));
  let changed = false;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const x = cx + dx, z = cz + dz, key = x + '|' + z;
    if (Math.abs(x) > LIM || Math.abs(z) > LIM) continue;
    if (!curZone) { if (cells.has(key)) { recordKey(key); cells.delete(key); drawCell(x, z, 0); changed = true; } }
    else if (cells.get(key) !== curZone) {
      if (!cells.has(key) && cells.size >= ZCELL_MAX) continue;
      recordKey(key); cells.set(key, curZone); drawCell(x, z, curZone); changed = true;
    }
  }
  if (changed) { if (tex) tex.needsUpdate = true; if (C.onChange) C.onChange(); }
}
function pushUndo() {
  if (stroke && stroke.size) { undoStack.push(stroke); if (undoStack.length > 20) undoStack.shift(); }
  stroke = null;
}
export function undoZone() {
  const s = undoStack.pop();
  if (!s) { if (C && C.toast) C.toast('没有可撤销的了'); return; }
  for (const [k, v] of s) {
    const [x, z] = k.split('|').map(Number);
    if (v != null && !zones.has(v)) { // 区域已删除：撤销时不恢复孤儿格子
      if (cells.has(k)) { cells.delete(k); drawCell(x, z, 0); }
      continue;
    }
    if (v == null) cells.delete(k); else cells.set(k, v);
    drawCell(x, z, v || 0);
  }
  if (tex) tex.needsUpdate = true;
  if (C.onChange) C.onChange();
}
function updateOverlayVisible() { if (overlay) overlay.visible = on && showZones; }
function renderChips() {
  if (!uiBar) return;
  const chipBox = uiBar.querySelector('#zpChips');
  if (!chipBox) return;
  const chips = [...zones.entries()].map(([id, name]) =>
    `<button data-zc="${id}" title="${esc(name)}" style="display:flex;align-items:center;gap:3px;padding:4px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer;background:${curZone === Number(id) ? '#dff3d8' : '#fff'};color:#40536a"><span style="width:10px;height:10px;border-radius:3px;background:${zoneColor(Number(id))};display:inline-block"></span>${esc(name)}</button>`).join('');
  chipBox.innerHTML = chips + `<button data-znew="1" style="padding:4px 8px;border-radius:9px;border:1px dashed #9bb8a8;font-size:11px;font-weight:800;cursor:pointer;background:#f4faf0;color:#2b7cb9">＋新建区域</button>
    ${curZone > 0 ? `<button data-zren="1" style="padding:4px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer;background:#fff">✏改名</button><button data-zdel="1" style="padding:4px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer;background:#fff">🗑删除</button>` : ''}`;
  chipBox.querySelectorAll('[data-zc]').forEach(b => b.onclick = () => {
    const id = Number(b.dataset.zc);
    curZone = (curZone === id ? 0 : id);
    renderChips();
  });
  chipBox.querySelector('[data-znew]').onclick = () => {
    if (zones.size >= ZONE_MAX) { if (C && C.toast) C.toast('区域最多 ' + ZONE_MAX + ' 个，先删一个'); return; }
    const name = (prompt('给区域起个名字（如：家、仓库、农田）') || '').trim().slice(0, ZONE_NAME_MAX);
    if (!name) return;
    idSeq++; const id = idSeq; // 不回收旧 id：撤销栈仍按 id 引用格子，复用会让恢复张冠李戴
    zones.set(id, name); curZone = id;
    renderChips();
    if (C && C.toast) C.toast('「' + name + '」建好了，现在在地上拖动把它划出来');
  };
  const ren = chipBox.querySelector('[data-zren]');
  if (ren) ren.onclick = () => {
    const name = (prompt('改区域名字', zones.get(curZone)) || '').trim().slice(0, ZONE_NAME_MAX);
    if (!name) return;
    zones.set(curZone, name); renderChips(); if (C && C.onChange) C.onChange();
  };
  const del = chipBox.querySelector('[data-zdel]');
  if (del) del.onclick = () => {
    const name = zones.get(curZone);
    if (!confirm('删除区域「' + name + '」？划进它的格子会一起清掉')) return;
    pushUndo(); stroke = new Map();
    zones.delete(curZone);
    for (const [k, id] of cells) if (id === curZone) { recordKey(k); cells.delete(k); const [cx, cz] = k.split('|').map(Number); drawCell(cx, cz, 0); }
    curZone = 0; renderChips(); if (tex) tex.needsUpdate = true; if (C && C.onChange) C.onChange();
    pushUndo();
  };
}
function refreshSel() {
  if (!uiBar) return;
  uiBar.querySelectorAll('[data-zb]').forEach(b => {
    const sel = Number(b.dataset.zb) === brush;
    b.style.background = sel ? '#79d887' : '#fff';
    b.style.color = sel ? '#fff' : '#40536a';
  });
  const eye = uiBar.querySelector('[data-zeye]');
  if (eye) eye.style.background = showZones ? '#fff' : '#d8e4ec';
}
function setEnabled(v) {
  on = !!v;
  if (uiBar) uiBar.style.display = on ? 'flex' : 'none';
  if (uiBtn) uiBtn.style.background = on ? '#e8ddf8' : '#fffdf0e8';
  updateOverlayVisible();
  if (on && C) {
    if (C.onEnable) C.onEnable('zone');
    if (C.toast) C.toast('先「＋新建区域」起个名，再在地上拖动划范围；🧽擦除、👁显隐');
  }
}
function buildUI() {
  uiBtn = document.createElement('button');
  uiBtn.id = 'zpBtn';
  uiBtn.textContent = '🏷 区域';
  uiBtn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:52px;margin-left:152px;z-index:41;padding:6px 12px;border:2px solid #fff;border-radius:12px;background:#fffdf0e8;color:#40536a;font-size:12px;font-weight:800;box-shadow:0 4px 0 #75b8c2;cursor:pointer;font-family:system-ui,sans-serif';
  uiBtn.onclick = () => setEnabled(!on);
  document.body.appendChild(uiBtn);

  uiBar = document.createElement('div');
  uiBar.id = 'zpBar';
  uiBar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:78px;z-index:45;display:none;flex-direction:column;gap:5px;align-items:center;padding:7px 10px;border:2px solid #fff;border-radius:14px;background:#fffdf0ee;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif;max-width:94vw';
  uiBar.innerHTML = `<div id="zpChips" style="display:flex;gap:5px;flex-wrap:wrap;justify-content:center;max-width:88vw"></div>
    <div style="display:flex;gap:6px;align-items:center">
    <button data-zb="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">小刷</button>
    <button data-zb="2" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">中刷</button>
    <button data-zb="3" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">大刷</button>
    <button data-zundo="1" title="撤销最近一笔" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">↩撤销</button>
    <button data-zw="0" title="擦除（把格子移出区域）" style="width:34px;height:30px;border-radius:9px;border:1px solid #cbd5dd;font-size:14px;cursor:pointer;background:#fff">🧽</button>
    <button data-zeye="1" title="显示/隐藏区域颜色" style="width:34px;height:30px;border-radius:9px;border:1px solid #cbd5dd;font-size:14px;cursor:pointer;background:#fff">👁</button>
    <button data-zx="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">✕</button></div>`;
  uiBar.querySelectorAll('[data-zb]').forEach(b => b.onclick = () => { brush = Number(b.dataset.zb); refreshSel(); });
  uiBar.querySelector('[data-zundo]').onclick = () => undoZone();
  uiBar.querySelector('[data-zw]').onclick = () => { curZone = 0; renderChips(); };
  uiBar.querySelector('[data-zeye]').onclick = () => { showZones = !showZones; updateOverlayVisible(); refreshSel(); };
  uiBar.querySelector('[data-zx]').onclick = () => setEnabled(false);
  document.body.appendChild(uiBar);
  renderChips(); refreshSel();
}

export function initZonePaint(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene) return;
  C = ctx;
  C.SB_LIMIT = ctx.SB_LIMIT !== undefined ? ctx.SB_LIMIT : ctx.SB_SIZE / 2 - 2;
  LIM = Math.max(1, Math.floor(C.SB_LIMIT / C.CELL)); // 世界半宽换算成格子序号边界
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
  overlay.position.set(-ctx.CELL / 2, 0.05, -ctx.CELL / 2); // 叠在地形层之上
  overlay.renderOrder = 2;
  overlay.visible = false;
  ctx.scene.add(overlay);
  buildUI();
}
export function isEnabled() { return on; }
export function setOn(v) { setEnabled(!!v); }
export function beginPaint(wx, wz) { if (!C) return; pushUndo(); stroke = new Map(); lastCell = null; paintBrush(wx, wz); }
export function dragPaint(wx, wz) {
  if (!C) return;
  const k = Math.round(wx / C.CELL) + '|' + Math.round(wz / C.CELL);
  if (k === lastCell) return;
  lastCell = k; paintBrush(wx, wz);
}
export function endPaint() { pushUndo(); lastCell = null; }
// 统一橡皮擦：把格子移出所在区域，不检查开关与当前笔刷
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
export function getZoneData() {
  const zs = {}; for (const [id, name] of zones) zs[id] = name;
  const cs = {}; for (const [k, id] of cells) cs[k] = id;
  return { zones: zs, zoneCells: cs };
}
export function applyZoneData(raw) {
  raw = raw || {};
  zones = new Map(Object.entries(sanitizeZones(raw.zones)).map(([k, v]) => [Number(k), v]));
  cells = new Map(Object.entries(sanitizeZoneCells(raw.zoneCells, new Set(zones.keys()))));
  idSeq = 0; for (const id of zones.keys()) if (id > idSeq) idSeq = id; // 发号器续接现存最大 id（读档时撤销栈已清空，回收无害）
  if (curZone && !zones.has(curZone)) curZone = 0;
  undoStack = [];
  redrawAll(); updateOverlayVisible(); renderChips();
}
export function zoneCount() { return zones.size; }
