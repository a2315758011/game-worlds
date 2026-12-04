// dlc/building/furniture.js — 家具系统（环世界式摆放：放置/旋转/移动/复制/删除）
// 数据：家具挂在建造核心 state.furniture（id → {type,x,z,rot,meta}），随沙盒存档走。
// 渲染：单个 InstancedMesh，每件家具一个彩色占位方块（白盒），正式模型后续再换（待真机验收）。
// 交互：放置跟手预览（合法绿/非法红），R 键或按钮旋转，移动=选中拖动，复制/删除点选即用。

import { checkFurniture, furnitureFootprint, inBounds, BUILD_LIMITS } from './core.js';

// ---------- 家具定义表（type id → 定义；w/d 占位格数，h 显示高度米） ----------
export const FURN_DEFS = {
  1: { id: 1, name: '床', color: 0xe8a0b4, w: 1, d: 2, h: 0.6 },
  2: { id: 2, name: '桌', color: 0xc9a06a, w: 2, d: 1, h: 0.8 },
  3: { id: 3, name: '椅', color: 0x8ecae6, w: 1, d: 1, h: 0.5 },
  4: { id: 4, name: '箱', color: 0xb98c5a, w: 1, d: 1, h: 0.7 },
  5: { id: 5, name: '灯', color: 0xffd166, w: 1, d: 1, h: 1.4 },
  6: { id: 6, name: '田', color: 0x95d5b2, w: 2, d: 2, h: 0.2 },
};

// ---------- 纯逻辑：id 生成（时间戳+序号，重启不撞） ----------
let idSeq = 0;
export function makeItemId() { return 'f' + Date.now().toString(36) + (idSeq++).toString(36); }

// ---------- 纯逻辑：放置（校验通过才落 state，返回变更单给撤销栈） ----------
export function placeFurniture(state, f, defs, lim) {
  if (!f || !Number.isInteger(f.type) || !defs[f.type]) return { ok: false, reason: '未知家具' };
  const item = { id: f.id || makeItemId(), type: f.type, x: f.x, z: f.z, rot: (f.rot || 0) & 3, meta: f.meta ?? null };
  const reason = checkFurniture(state, item, defs, lim);
  if (reason) return { ok: false, reason };
  state.furniture.set(item.id, item);
  return { ok: true, item, change: { coll: 'furniture', key: item.id, before: null, after: item } };
}
// ---------- 纯逻辑：移动（自身按 id 跳过重叠判定，原地不动算没改） ----------
export function moveFurniture(state, id, nx, nz, defs, lim) {
  const it = state.furniture.get(id); if (!it) return { ok: false, reason: '家具不存在' };
  if (it.x === nx && it.z === nz) return { ok: false, reason: '位置未变' };
  const moved = { ...it, x: nx, z: nz };
  const reason = checkFurniture(state, moved, defs, lim);
  if (reason) return { ok: false, reason };
  state.furniture.set(id, moved);
  return { ok: true, item: moved, change: { coll: 'furniture', key: id, before: it, after: moved } };
}
// ---------- 纯逻辑：复制（新 id，落到指定格，同样过合法性） ----------
export function copyFurniture(state, id, nx, nz, defs, lim) {
  const it = state.furniture.get(id); if (!it) return { ok: false, reason: '家具不存在' };
  return placeFurniture(state, { ...it, id: null, x: nx, z: nz }, defs, lim);
}
// ---------- 纯逻辑：旋转（转完占位变宽了压到别人=拒绝） ----------
export function rotateFurniture(state, id, defs, lim) {
  const it = state.furniture.get(id); if (!it) return { ok: false, reason: '家具不存在' };
  const turned = { ...it, rot: (it.rot + 1) & 3 };
  const reason = checkFurniture(state, turned, defs, lim);
  if (reason) return { ok: false, reason };
  state.furniture.set(id, turned);
  return { ok: true, item: turned, change: { coll: 'furniture', key: id, before: it, after: turned } };
}
// ---------- 纯逻辑：删除 ----------
export function deleteFurniture(state, id) {
  const it = state.furniture.get(id); if (!it) return { ok: false, reason: '家具不存在' };
  state.furniture.delete(id);
  return { ok: true, change: { coll: 'furniture', key: id, before: it, after: null } };
}
// ---------- 纯逻辑：点选拾取（返回指针所在格压到的家具 id，没有则 null） ----------
export function pickFurnitureAt(state, wx, wz, CELL, defs) {
  const cx = Math.round(wx / CELL), cz = Math.round(wz / CELL);
  for (const [id, it] of state.furniture) {
    const def = defs[it.type]; if (!def) continue;
    const fp = furnitureFootprint(def, it.rot);
    const half = Math.floor(fp.w / 2), halfD = Math.floor(fp.d / 2);
    if (cx >= it.x - half && cx <= it.x + (fp.w - 1 - half) && cz >= it.z - halfD && cz <= it.z + (fp.d - 1 - halfD)) return id;
  }
  return null;
}
// ---------- 纯逻辑：存档清洗（未知类型/坏坐标/越界丢弃，rot 收进 0-3，超量截断） ----------
export function sanitizeFurniture(raw, lim) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let n = 0;
  for (const k in raw) {
    if (n >= BUILD_LIMITS.furniture) break;
    const f = raw[k];
    if (!f || !Number.isInteger(f.type) || !FURN_DEFS[f.type]) continue;
    if (!Number.isInteger(f.x) || !Number.isInteger(f.z) || !inBounds(f.x, f.z, lim)) continue;
    out[String(k)] = { id: String(k), type: f.type, x: f.x, z: f.z, rot: (Number.isInteger(f.rot) ? f.rot : 0) & 3, meta: f.meta ?? null };
    n++;
  }
  return out;
}

// ---------- 运行时（只在沙盒地图内初始化） ----------
let C = null, LIM = 0;
let mesh = null, dummy = null, col = null, preview = null;
let state = null, history = null;
let on = false, tool = 'place';   // place=放置 move=移动 copy=复制 delete=删除
let selType = 1, selRot = 0;      // 待放置的类型与朝向
let selId = null;                 // 选中家具（移动/复制/删除）
let dragging = false;             // 移动拖动中
let hoverCell = null;
let uiBar = null, uiBtn = null;

// 家具占位的中心世界坐标（footprint 锚点：x,z 是中心格，half 向负方向展开）
function itemCenter(it) {
  const def = FURN_DEFS[it.type];
  const fp = furnitureFootprint(def, it.rot);
  const minX = it.x - Math.floor(fp.w / 2), minZ = it.z - Math.floor(fp.d / 2);
  return { cx: (minX + fp.w / 2) * C.CELL, cz: (minZ + fp.d / 2) * C.CELL, fp, def };
}
function rebuild() {
  if (!mesh || !state) return;
  let i = 0;
  for (const [, it] of state.furniture) {
    const { cx, cz, fp, def } = itemCenter(it);
    dummy.position.set(cx, def.h / 2, cz);
    dummy.scale.set(fp.w * C.CELL * 0.96, def.h, fp.d * C.CELL * 0.96);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(def.color));
    i++;
  }
  mesh.count = i;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
// 预览：放置跟手 / 移动拖动 / 复制落点，合法绿(家具本色)非法红
function updatePreview() {
  if (!preview) return;
  let f = null;
  if (tool === 'place' && hoverCell) f = { id: '__preview', type: selType, x: hoverCell[0], z: hoverCell[1], rot: selRot };
  else if (tool === 'move' && dragging && selId && hoverCell) {
    const it = state.furniture.get(selId);
    if (it) f = { ...it, x: hoverCell[0], z: hoverCell[1] };
  } else if (tool === 'copy' && selId && hoverCell) {
    const it = state.furniture.get(selId);
    if (it) f = { ...it, id: '__preview', x: hoverCell[0], z: hoverCell[1] };
  } else if (tool === 'delete' && hoverCell) {
    const hit = pickFurnitureAt(state, hoverCell[0] * C.CELL, hoverCell[1] * C.CELL, C.CELL, FURN_DEFS);
    if (hit) f = state.furniture.get(hit);
  }
  if (!f) { preview.visible = false; return; }
  const bad = checkFurniture(state, f, FURN_DEFS, LIM);
  const { cx, cz, fp, def } = itemCenter({ ...f, id: f.id || '__preview' });
  preview.position.set(cx, def.h / 2 + 0.02, cz);
  preview.scale.set(fp.w * C.CELL * 0.96, def.h, fp.d * C.CELL * 0.96);
  preview.material.color.setHex(bad ? 0xef476f : (tool === 'delete' ? 0xef476f : def.color));
  preview.visible = true;
}
function afterChange() { rebuild(); if (C.onChange) C.onChange(); }
function pushChange(change) { if (history && change) history.push([change]); }

function refreshSel() {
  if (!uiBar) return;
  uiBar.querySelectorAll('[data-fu]').forEach(b => {
    const sel = Number(b.dataset.fu) === selType;
    b.style.boxShadow = sel ? '0 0 0 3px #79d887' : '0 0 0 2px #cbd5dd';
  });
  uiBar.querySelectorAll('[data-fut]').forEach(b => {
    const sel = b.dataset.fut === tool;
    b.style.background = sel ? '#79d887' : '#fff';
    b.style.color = sel ? '#fff' : '#40536a';
  });
}
function setEnabled(v) {
  on = !!v;
  if (uiBar) uiBar.style.display = on ? 'flex' : 'none';
  if (uiBtn) uiBtn.style.background = on ? '#d8f3e4' : '#fffdf0e8';
  if (on && C) {
    if (C.onEnable) C.onEnable('furniture');
    if (C.toast) C.toast('选家具点地摆放；移动=点住拖；复制/删除=点家具；R 旋转');
  }
  if (!on) { if (preview) preview.visible = false; dragging = false; selId = null; }
}
function buildUI() {
  uiBtn = document.createElement('button');
  uiBtn.id = 'fuBtn';
  uiBtn.textContent = '🛋 家具';
  uiBtn.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:52px;margin-left:152px;z-index:41;padding:6px 12px;border:2px solid #fff;border-radius:12px;background:#fffdf0e8;color:#40536a;font-size:12px;font-weight:800;box-shadow:0 4px 0 #75b8c2;cursor:pointer;font-family:system-ui,sans-serif';
  uiBtn.onclick = () => setEnabled(!on);
  document.body.appendChild(uiBtn);

  uiBar = document.createElement('div');
  uiBar.id = 'fuBar';
  uiBar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:78px;z-index:45;display:none;gap:6px;align-items:center;padding:7px 10px;border:2px solid #fff;border-radius:14px;background:#fffdf0ee;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif';
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  const sw = Object.values(FURN_DEFS).map(t => `<button data-fu="${t.id}" title="${t.name}" style="width:34px;height:34px;border-radius:8px;border:3px solid #fff;box-shadow:0 0 0 2px #cbd5dd;background:${hex(t.color)};color:#40536a;font-size:10px;font-weight:800;cursor:pointer;padding:0">${t.name}</button>`).join('');
  uiBar.innerHTML = `${sw}<span style="width:1px;height:26px;background:#cbd5dd"></span>
    <button data-fut="place" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">放置</button>
    <button data-fut="move" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">移动</button>
    <button data-fut="copy" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">复制</button>
    <button data-fut="delete" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">删除</button>
    <button data-frot="1" title="旋转（R）" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">🔄</button>
    <button data-fx="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">✕</button>`;
  uiBar.querySelectorAll('[data-fu]').forEach(b => b.onclick = () => { selType = Number(b.dataset.fu); tool = 'place'; refreshSel(); });
  uiBar.querySelectorAll('[data-fut]').forEach(b => b.onclick = () => { tool = b.dataset.fut; selId = null; refreshSel(); });
  uiBar.querySelector('[data-frot]').onclick = () => rotateSel();
  uiBar.querySelector('[data-fx]').onclick = () => setEnabled(false);
  document.body.appendChild(uiBar);
  refreshSel();
}
// 旋转：放置模式转待放朝向，否则转选中家具
export function rotateSel() {
  if (!C || !on) return;
  if (tool === 'place') { selRot = (selRot + 1) & 3; updatePreview(); return; }
  if (selId) {
    const r = rotateFurniture(state, selId, FURN_DEFS, LIM);
    if (r.ok) { pushChange(r.change); afterChange(); }
    else if (C.toast) C.toast(r.reason);
  }
}

// ---------- 指针接口（总装接线用，与 block-paint 同套路） ----------
export function pointerHover(wx, wz) {
  if (!C || !on || !state) return;
  hoverCell = [Math.round(wx / C.CELL), Math.round(wz / C.CELL)];
  updatePreview();
}
export function beginPaint(wx, wz) {
  if (!C || !on || !state) return;
  hoverCell = [Math.round(wx / C.CELL), Math.round(wz / C.CELL)];
  if (tool === 'place') {
    const r = placeFurniture(state, { type: selType, x: hoverCell[0], z: hoverCell[1], rot: selRot }, FURN_DEFS, LIM);
    if (r.ok) { pushChange(r.change); afterChange(); }
    else if (C.toast) C.toast(r.reason);
  } else if (tool === 'move') {
    const hit = pickFurnitureAt(state, wx, wz, C.CELL, FURN_DEFS);
    if (hit) { selId = hit; dragging = true; updatePreview(); }
  } else if (tool === 'copy') {
    const hit = pickFurnitureAt(state, wx, wz, C.CELL, FURN_DEFS);
    if (hit) { selId = hit; updatePreview(); }
  } else if (tool === 'delete') {
    const hit = pickFurnitureAt(state, wx, wz, C.CELL, FURN_DEFS);
    if (hit) { const r = deleteFurniture(state, hit); if (r.ok) { pushChange(r.change); afterChange(); } }
  }
}
export function dragPaint(wx, wz) {
  if (!C || !on || !state) return;
  hoverCell = [Math.round(wx / C.CELL), Math.round(wz / C.CELL)];
  if (dragging) updatePreview();
}
export function endPaint() {
  if (!C || !on || !state) return;
  if (tool === 'move' && dragging && selId && hoverCell) {
    const r = moveFurniture(state, selId, hoverCell[0], hoverCell[1], FURN_DEFS, LIM);
    if (r.ok) { pushChange(r.change); afterChange(); }
    else if (r.reason !== '位置未变' && C.toast) C.toast(r.reason);
  } else if (tool === 'copy' && selId && hoverCell) {
    const r = copyFurniture(state, selId, hoverCell[0], hoverCell[1], FURN_DEFS, LIM);
    if (r.ok) { pushChange(r.change); afterChange(); selId = null; }
    else if (C.toast) C.toast(r.reason);
  }
  dragging = false;
  if (preview && tool !== 'place') preview.visible = false;
}

// ---------- 存档与开关 ----------
export function initFurniture(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene) return;
  C = ctx;
  C.SB_LIMIT = ctx.SB_LIMIT !== undefined ? ctx.SB_LIMIT : ctx.SB_SIZE / 2 - 2;
  LIM = Math.max(1, Math.floor(C.SB_LIMIT / C.CELL));
  state = ctx.state || null; history = ctx.history || null;
  const geo = new ctx.THREE.BoxGeometry(1, 1, 1);
  const mat = new ctx.THREE.MeshLambertMaterial({ color: 0xffffff });
  mesh = new ctx.THREE.InstancedMesh(geo, mat, BUILD_LIMITS.furniture);
  mesh.instanceMatrix.setUsage(ctx.THREE.DynamicDrawUsage);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = false; mesh.count = 0;
  ctx.scene.add(mesh);
  preview = new ctx.THREE.Mesh(
    new ctx.THREE.BoxGeometry(1, 1, 1),
    new ctx.THREE.MeshBasicMaterial({ color: 0x79d887, transparent: true, opacity: 0.45, depthWrite: false })
  );
  preview.renderOrder = 3; preview.visible = false;
  ctx.scene.add(preview);
  dummy = new ctx.THREE.Object3D(); col = new ctx.THREE.Color();
  buildUI();
  addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; if (on && (e.key === 'r' || e.key === 'R')) rotateSel(); }); // 输入框打字不触发（与 interact/总装热键同口径）
}
export function isEnabled() { return on; }
export function setOn(v) { setEnabled(!!v); }
export function setTool(mode) {
  if (!['place', 'move', 'copy', 'delete'].includes(mode)) return;
  tool = mode; selId = null; dragging = false; refreshSel();
}
export function getFurnitureData() {
  if (!state) return {};
  const o = {}; for (const [k, v] of state.furniture) o[k] = v; return o;
}
// 统一橡皮擦：删掉指针所在格压到的家具，不检查开关与当前工具
export function eraseCell(wx, wz) {
  if (!C || !state) return false;
  const hit = pickFurnitureAt(state, wx, wz, C.CELL, FURN_DEFS);
  if (!hit) return false;
  const r = deleteFurniture(state, hit);
  if (!r.ok) return false;
  pushChange(r.change); afterChange();
  return true;
}
export function applyFurnitureData(raw) {
  if (!state) return;
  state.furniture = new Map(Object.entries(sanitizeFurniture(raw, LIM)));
  if (history) history.clear(); // 读档=新起点，防跨档撤销把旧图家具还原进新图（与 walls.applyBuildingData 同口径）
  rebuild();
  if (C && C.onChange) C.onChange();
}
export function furnitureCount() { return state ? state.furniture.size : 0; }
