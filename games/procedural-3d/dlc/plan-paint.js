// dlc/plan-paint.js — 规划蓝图（环世界式：先画半透明虚影规划，一键照着建）
// 数据：稀疏格子表 {'x|z': 类型*100+层数}，与方块画笔同格式，随沙盒地图存本机。
// 渲染：半透明 InstancedMesh 虚影，不投影不挡视线；「照着建」把规划批量变成真方块。

import { BP_TYPES, BP_MAX, BP_HMIN, BP_HMAX, BP_UNDO_MAX, sanitizeBlocks, encodeBlock, decodeBlock, rectCells } from './block-paint.js';

let C = null;
let LIM = 0; // 格子序号边界（SB_LIMIT 是世界单位，序号要除以 CELL）
let mesh = null, dummy = null, col = null, preview = null;
let plans = new Map();
let brush = 1, type = 1, height = 3, on = false;
let rectMode = 0, rectStart = null, rectLast = null;
let lastCell = null, rebuildQueued = false;
let stroke = null, undoStack = [];
let uiBar = null, uiBtn = null;

function rebuild() {
  if (!mesh) return;
  let i = 0;
  for (const [k, v] of plans) {
    const [x, z] = k.split('|').map(Number);
    const { t, h } = decodeBlock(v);
    dummy.position.set(x * C.CELL, h / 2, z * C.CELL); // 格子序号×CELL=世界坐标，与地面网格对齐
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
function recordKey(key) { if (stroke && !stroke.has(key)) stroke.set(key, plans.has(key) ? plans.get(key) : null); }
function applyCell(x, z) {
  const key = x + '|' + z;
  if (Math.abs(x) > LIM || Math.abs(z) > LIM) return false;
  if (!type) { if (!plans.has(key)) return false; recordKey(key); plans.delete(key); return true; }
  if (!plans.has(key) && plans.size >= BP_MAX) return false;
  const v = encodeBlock(type, height);
  if (plans.get(key) === v) return false;
  recordKey(key); plans.set(key, v); return true;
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
    preview.position.set((x0 + x1) / 2 * C.CELL, 0.12, (z0 + z1) / 2 * C.CELL);
    preview.scale.set(Math.abs(x1 - x0) + 1, 1, Math.abs(z1 - z0) + 1).multiplyScalar(C.CELL);
    preview.visible = true;
  } else preview.visible = false;
}
function refreshSel() {
  if (!uiBar) return;
  uiBar.querySelectorAll('[data-pp]').forEach(b => {
    const sel = Number(b.dataset.pp) === type;
    b.style.boxShadow = sel ? '0 0 0 3px #79d887' : '0 0 0 2px #cbd5dd';
  });
  uiBar.querySelectorAll('[data-pb]').forEach(b => {
    const sel = Number(b.dataset.pb) === brush;
    b.style.background = sel ? '#79d887' : '#fff';
    b.style.color = sel ? '#fff' : '#40536a';
  });
  uiBar.querySelectorAll('[data-prm]').forEach(b => {
    const sel = Number(b.dataset.prm) === rectMode;
    b.style.background = sel ? '#79d887' : '#fff';
    b.style.color = sel ? '#fff' : '#40536a';
  });
  const hv = uiBar.querySelector('#ppHv');
  if (hv) hv.textContent = height + '层';
}
function setEnabled(v) {
  on = !!v;
  if (uiBar) uiBar.style.display = on ? 'flex' : 'none';
  if (uiBtn) uiBtn.style.background = on ? '#dceaf8' : '#fffdf0e8';
  if (on && C) {
    if (C.onEnable) C.onEnable('plan');
    if (C.toast) C.toast('先画半透明规划（拖矩形出墙/铺地），点「照着建」一次成型');
  }
}
function buildUI() {
  uiBtn = document.createElement('button');
  uiBtn.id = 'ppBtn';
  uiBtn.textContent = '📐 规划';
  uiBtn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:52px;margin-left:228px;z-index:41;padding:6px 12px;border:2px solid #fff;border-radius:12px;background:#fffdf0e8;color:#40536a;font-size:12px;font-weight:800;box-shadow:0 4px 0 #75b8c2;cursor:pointer;font-family:system-ui,sans-serif';
  uiBtn.onclick = () => setEnabled(!on);
  document.body.appendChild(uiBtn);

  uiBar = document.createElement('div');
  uiBar.id = 'ppBar';
  uiBar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:78px;z-index:45;display:none;gap:6px;align-items:center;padding:7px 10px;border:2px solid #fff;border-radius:14px;background:#fffdf0ee;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif';
  const sw = BP_TYPES.map(t => `<button data-pp="${t.id}" title="规划${t.name}" style="width:34px;height:34px;border-radius:8px;border:3px solid #fff;box-shadow:0 0 0 2px #cbd5dd;background:#${t.color.toString(16).padStart(6, '0')};cursor:pointer;padding:0"></button>`).join('');
  uiBar.innerHTML = `${sw}<button data-pp="0" title="擦掉规划" style="width:34px;height:34px;border-radius:8px;border:3px solid #fff;box-shadow:0 0 0 2px #cbd5dd;background:#f4faf0;font-size:15px;cursor:pointer;padding:0">🧽</button>
    <span style="width:1px;height:26px;background:#cbd5dd"></span>
    <button data-ph="-1" style="width:28px;height:30px;border-radius:8px;border:1px solid #cbd5dd;font-size:14px;font-weight:800;cursor:pointer">−</button>
    <b id="ppHv" style="font-size:11px;min-width:30px;text-align:center">3层</b>
    <button data-ph="1" style="width:28px;height:30px;border-radius:8px;border:1px solid #cbd5dd;font-size:14px;font-weight:800;cursor:pointer">＋</button>
    <span style="width:1px;height:26px;background:#cbd5dd"></span>
    <button data-prm="0" title="自由画" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">自由</button>
    <button data-prm="1" title="拖矩形规划周长墙" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">▭框</button>
    <button data-prm="2" title="拖矩形规划满铺" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">▉实心</button>
    <button data-pundo="1" title="撤销最近一笔" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">↩撤销</button>
    <button data-pbuild="1" style="padding:5px 8px;border-radius:9px;border:1px solid #68c879;background:#79d887;color:#fff;font-size:11px;font-weight:800;cursor:pointer">🔨照着建</button>
    <button data-pclear="1" title="清空全部规划" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">清空</button>
    <button data-px="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">✕</button>`;
  uiBar.querySelectorAll('[data-pp]').forEach(b => b.onclick = () => { type = Number(b.dataset.pp); refreshSel(); });
  uiBar.querySelectorAll('[data-pb]').forEach(b => b.onclick = () => { brush = Number(b.dataset.pb); refreshSel(); });
  uiBar.querySelectorAll('[data-prm]').forEach(b => b.onclick = () => { rectMode = Number(b.dataset.prm); refreshSel(); });
  uiBar.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => {
    height = Math.max(BP_HMIN, Math.min(BP_HMAX, height + Number(b.dataset.ph)));
    refreshSel();
  });
  uiBar.querySelector('[data-pundo]').onclick = () => undo();
  uiBar.querySelector('[data-pbuild]').onclick = () => buildFromPlan();
  uiBar.querySelector('[data-pclear]').onclick = () => {
    if (!plans.size) return;
    pushUndo(); stroke = new Map();
    for (const k of plans.keys()) recordKey(k);
    plans.clear();
    afterChange(); pushUndo();
    if (C && C.toast) C.toast('规划已清空（↩ 可撤销）');
  };
  uiBar.querySelector('[data-px]').onclick = () => setEnabled(false);
  document.body.appendChild(uiBar);
  refreshSel();
}
function buildFromPlan() {
  if (!plans.size) { if (C && C.toast) C.toast('还没有规划，先画点虚影出来'); return; }
  if (!C || !C.buildBlocks) { if (C && C.toast) C.toast('建造通道没接好，刷新重试'); return; }
  const list = [];
  for (const [k, v] of plans) {
    const [x, z] = k.split('|').map(Number);
    const { t, h } = decodeBlock(v);
    list.push([x, z, t, h]);
  }
  C.buildBlocks(list);
  pushUndo(); stroke = new Map();
  for (const k of plans.keys()) recordKey(k);
  plans.clear();
  afterChange(); pushUndo();
  if (C && C.toast) C.toast('照着建完了：' + list.length + ' 格规划已落成（被物件占住的格子跳过）');
}
export function initPlanPaint(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene) return;
  C = ctx;
  C.SB_LIMIT = ctx.SB_LIMIT !== undefined ? ctx.SB_LIMIT : ctx.SB_SIZE / 2 - 2;
  LIM = Math.max(1, Math.floor(C.SB_LIMIT / C.CELL)); // 世界半宽换算成格子序号边界
  const geo = new ctx.THREE.BoxGeometry(1, 1, 1);
  const mat = new ctx.THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false });
  mesh = new ctx.THREE.InstancedMesh(geo, mat, BP_MAX);
  mesh.instanceMatrix.setUsage(ctx.THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.count = 0;
  ctx.scene.add(mesh);
  preview = new ctx.THREE.Mesh(
    new ctx.THREE.PlaneGeometry(1, 1),
    new ctx.THREE.MeshBasicMaterial({ color: 0x6ab0e0, transparent: true, opacity: 0.3, depthWrite: false })
  );
  preview.rotation.x = -Math.PI / 2;
  preview.renderOrder = 3;
  preview.visible = false;
  ctx.scene.add(preview);
  dummy = new ctx.THREE.Object3D();
  col = new ctx.THREE.Color();
  buildUI();
}
export function isEnabled() { return on; }
export function setOn(v) { setEnabled(!!v); }
export function beginPaint(wx, wz) {
  if (!C) return; // 与 dragPaint/paintBrush 一致；矩形分支直接触达 C.CELL，无内部守卫兜底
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
}
export function undo() {
  const s = undoStack.pop();
  if (!s) { if (C && C.toast) C.toast('没有可撤销的了'); return; }
  for (const [k, v] of s) { if (v == null) plans.delete(k); else plans.set(k, v); }
  afterChange();
}
export function getPlanData() { const o = {}; for (const [k, v] of plans) o[k] = v; return o; }
// 统一橡皮擦：擦掉一格规划蓝图，不检查开关与当前笔刷
export function eraseCell(wx, wz) {
  if (!C) return false;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const key = cx + '|' + cz;
  if (!plans.has(key)) return false;
  undoStack.push(new Map([[key, plans.get(key)]]));
  if (undoStack.length > BP_UNDO_MAX) undoStack.shift();
  plans.delete(key); afterChange();
  return true;
}
export function applyPlanData(raw) {
  plans = new Map(Object.entries(sanitizeBlocks(raw)));
  undoStack = [];
  rebuild();
}
export function planCount() { return plans.size; }
