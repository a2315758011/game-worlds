// dlc/building/rooms.js — 房间识别 + 区域规划 + 蓝图（环世界式，建造系统分模块C）
// 数据：区域住在 core.js 共享 state.zones；蓝图存本机（localStorage，键 building_bp_*）。
// 房间识别：从地板格洪水填充（core.floodRoom），不碰地图边界的封闭组件 = 房间，着色显示。
// 渲染：房间色块 + 区域色块各一个 InstancedMesh，半透明不挡视线。

import {
  ZONE_TYPES, BUILD_LIMITS, floodRoom, inBounds, applyChanges,
  serializeBuilding, sanitizeBuilding, rectCells, furnitureFootprint,
} from './core.js';
import { FURN_DEFS } from './furniture.js';

// ---------- 纯逻辑：房间识别 ----------
// 返回 [{cells:[[x,z]...], area, color}] —— 不含地图边界环的封闭组件才算房间
const ROOM_COLORS = [0xffd166, 0x8ecae6, 0x95d5b2, 0xcdb4db, 0xf4a261, 0xa8dadc, 0xffb4a2, 0x88cc88];
export function detectRooms(state, lim) {
  const seen = new Set(); const rooms = [];
  // 房间识别把门窗也当边界（环世界语义：门内仍是独立房间）；通行判断才放行门窗
  const solid = { walls: state.walls, openings: new Map(), floors: state.floors, zones: state.zones, furniture: state.furniture };
  for (const key of state.floors.keys()) {
    if (seen.has(key)) continue;
    const [sx, sz] = key.split(',').map(Number);
    const comp = floodRoom(solid, sx, sz, lim);
    if (!comp) continue;
    for (const [x, z] of comp.cells) seen.add(`${x},${z}`);
    const touchesEdge = comp.cells.some(([x, z]) => Math.abs(x) === lim || Math.abs(z) === lim);
    if (!touchesEdge && comp.area <= BUILD_LIMITS.floors) {
      rooms.push({ cells: comp.cells, area: comp.area, color: ROOM_COLORS[rooms.length % ROOM_COLORS.length] });
    }
    if (rooms.length >= 64) break; // 房间数上限，防炸
  }
  return rooms;
}

// ---------- 纯逻辑：区域刷写（直接改 state 并返回变更单，与家具模块同口径） ----------
export function paintZones(state, cells, zoneType, lim) {
  const changes = []; let n = state.zones.size;
  for (const [x, z] of cells) {
    if (!inBounds(x, z, lim)) continue;
    const key = `${x},${z}`;
    const before = state.zones.get(key) ?? null;
    if (before === zoneType) continue;
    if (zoneType !== null && n >= BUILD_LIMITS.zones) break;
    if (before === null && zoneType !== null) n++;
    changes.push({ coll: 'zones', key, before, after: zoneType });
    if (zoneType === null) state.zones.delete(key); else state.zones.set(key, zoneType);
  }
  return changes;
}
export const clearZones = (state, cells, lim) => paintZones(state, cells, null, lim);

// ---------- 纯逻辑：蓝图 ----------
// 蓝图 = walls/openings/floors/furniture 四类数据的快照（不带区域），可命名保存/加载/删除
export function packBlueprint(state, name) {
  const full = serializeBuilding(state);
  return { name: String(name || '').slice(0, 20) || '未命名', v: 1, walls: full.walls, openings: full.openings, floors: full.floors, furniture: full.furniture };
}
// 加载：mode 'reject'=有冲突整包拒绝；'replace'=覆盖冲突项。返回 {ok, changes, conflicts}
export function loadBlueprint(state, bp, mode, lim, newId) {
  if (!bp || typeof bp !== 'object') return { ok: false, conflicts: ['蓝图数据无效'] };
  const clean = sanitizeBuilding(bp, lim);
  const conflicts = [];
  for (const [k, v] of clean.walls) { const cur = state.walls.get(k) ?? null; if (cur !== null && cur !== v) conflicts.push(`墙 ${k}`); }
  for (const [k, v] of clean.floors) { const cur = state.floors.get(k) ?? null; if (cur !== null && cur !== v) conflicts.push(`地板 ${k}`); }
  // 家具冲突按占位 footprint 判定（原实现只比锚点格，桌角压住椅子检不出来）
  const hitFurn = new Map(); // 被蓝图压住的现有家具（replace 模式下先删，保证真覆盖）
  for (const [, f] of clean.furniture) {
    const fp = furnitureFootprint(FURN_DEFS[f.type] || { w: 1, d: 1 }, f.rot);
    const half = Math.floor(fp.w / 2), halfD = Math.floor(fp.d / 2);
    let hit = false;
    for (const [oid, other] of state.furniture) {
      if (hitFurn.has(oid)) continue;
      const ofp = furnitureFootprint(FURN_DEFS[other.type] || { w: 1, d: 1 }, other.rot);
      const oh = Math.floor(ofp.w / 2), ohD = Math.floor(ofp.d / 2);
      if (f.x - half <= other.x + (ofp.w - 1 - oh) && f.x + (fp.w - 1 - half) >= other.x - oh &&
          f.z - halfD <= other.z + (ofp.d - 1 - ohD) && f.z + (fp.d - 1 - halfD) >= other.z - ohD) {
        hit = true; hitFurn.set(oid, other);
      }
    }
    if (hit) conflicts.push(`家具重叠 (${f.x},${f.z})`);
  }
  if (conflicts.length && mode === 'reject') return { ok: false, conflicts };
  const changes = [];
  for (const [oid, it] of hitFurn) changes.push({ coll: 'furniture', key: oid, before: it, after: null }); // replace 真覆盖：先删被压家具（原实现直接叠加，新旧同格共存）
  for (const [k, v] of clean.walls) { const cur = state.walls.get(k) ?? null; if (cur !== v) changes.push({ coll: 'walls', key: k, before: cur, after: v }); }
  for (const [k, v] of clean.openings) { const cur = state.openings.get(k) ?? null; const after = state.walls.get(k) !== null ? v : null; if (cur !== after && (after === null || state.walls.get(k) !== null)) changes.push({ coll: 'openings', key: k, before: cur, after }); }
  for (const [k, v] of clean.floors) { const cur = state.floors.get(k) ?? null; if (cur !== v) changes.push({ coll: 'floors', key: k, before: cur, after: v }); }
  for (const [, f] of clean.furniture) {
    const item = { ...f, id: newId ? newId() : f.id };
    changes.push({ coll: 'furniture', key: item.id, before: null, after: item });
  }
  // 与家具模块同口径：直接落状态，返回变更单供撤销（删除在前添加在后，撤销逆放可完整还原）
  for (const c of changes) { if (c.after === null) state[c.coll].delete(c.key); else state[c.coll].set(c.key, c.after); }
  return { ok: true, changes, conflicts };
}
// 本机存储（可注入桩）：默认 localStorage，键前缀 building_bp_
function makeStore(inject) {
  const ls = inject || (typeof localStorage !== 'undefined' ? localStorage : null);
  const P = 'building_bp_';
  return {
    save(name, bp) { try { ls.setItem(P + name, JSON.stringify(bp)); return true; } catch (e) { return false; } },
    load(name) { try { const s = ls.getItem(P + name); return s ? JSON.parse(s) : null; } catch (e) { return null; } },
    del(name) { try { ls.removeItem(P + name); } catch (e) {} },
    list() { const out = []; try { for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith(P)) out.push(k.slice(P.length)); } } catch (e) {} return out; },
  };
}

// ---------- 运行时 ----------
let C = null; // {THREE, scene, SB_SIZE, SB_LIMIT, CELL, toast, onChange, onEnable, history, state, store}
let on = false, tool = 'zone', zoneType = 1;
let zoneMesh = null, roomMesh = null, preview = null, dummy = null, col = null;
let rectStart = null, hoverCell = null, lastPainted = null;
let uiBar = null;

function pushChange(changes) { if (C && C.history && changes && changes.length) C.history.push(changes); }
function afterChange() { rebuild(); if (C.onChange) C.onChange(); }

function rebuild() {
  if (!C) return;
  const T = C.THREE;
  // 区域色块
  let i = 0;
  for (const [key, t] of C.state.zones) {
    const [x, z] = key.split(',').map(Number);
    dummy.position.set(x * C.CELL, 0.03, z * C.CELL);
    dummy.scale.set(C.CELL * 0.98, C.CELL * 0.98, 1); // 平面本地y=世界z，深度缩放必须放y轴
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    zoneMesh.setMatrixAt(i, dummy.matrix);
    zoneMesh.setColorAt(i, col.setHex((ZONE_TYPES[t - 1] || ZONE_TYPES[0]).color));
    i++;
  }
  zoneMesh.count = i;
  zoneMesh.instanceMatrix.needsUpdate = true;
  if (zoneMesh.instanceColor) zoneMesh.instanceColor.needsUpdate = true;
  // 房间色块
  i = 0;
  if (on) {
    for (const room of detectRooms(C.state, LIM())) {
      for (const [x, z] of room.cells) {
        if (i >= BUILD_LIMITS.floors) break;
        dummy.position.set(x * C.CELL, 0.06, z * C.CELL);
        dummy.scale.set(C.CELL * 0.92, C.CELL * 0.92, 1); // 同上：深度缩放放y轴
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        roomMesh.setMatrixAt(i, dummy.matrix);
        roomMesh.setColorAt(i, col.setHex(room.color));
        i++;
      }
    }
  }
  roomMesh.count = i;
  roomMesh.instanceMatrix.needsUpdate = true;
  if (roomMesh.instanceColor) roomMesh.instanceColor.needsUpdate = true;
}
function LIM() { return C ? Math.floor(C.SB_LIMIT / C.CELL) : 0; }
function queueRebuild() { rebuild(); }

export function recalcRooms() { if (C) rebuild(); }

function updatePreview() {
  if (!C || !preview) return;
  if (!on || !hoverCell || (tool !== 'zone' && tool !== 'zonerect' && tool !== 'erase')) { preview.visible = false; return; }
  preview.visible = true;
  if (tool === 'zonerect' && rectStart) {
    const [x0, z0] = rectStart, [x1, z1] = hoverCell;
    preview.position.set(((x0 + x1) / 2) * C.CELL, 0.05, ((z0 + z1) / 2) * C.CELL);
    preview.scale.set((Math.abs(x1 - x0) + 1) * C.CELL, (Math.abs(z1 - z0) + 1) * C.CELL, 1);
  } else {
    preview.position.set(hoverCell[0] * C.CELL, 0.05, hoverCell[1] * C.CELL);
    preview.scale.set(C.CELL * 0.98, C.CELL * 0.98, 1);
  }
  preview.material.color.setHex(tool === 'erase' ? 0xef476f : (ZONE_TYPES[zoneType - 1] || ZONE_TYPES[0]).color);
}

// ---------- 界面 ----------
function refreshSel() {
  if (!uiBar) return;
  uiBar.querySelectorAll('[data-zt]').forEach(b => {
    const sel = Number(b.dataset.zt) === zoneType && tool !== 'erase';
    b.style.boxShadow = sel ? '0 0 0 3px #79d887' : '0 0 0 2px #cbd5dd';
  });
  uiBar.querySelectorAll('[data-rt]').forEach(b => {
    b.style.background = b.dataset.rt === tool ? '#79d887' : '#fff';
  });
}
function refreshBpList() {
  if (!uiBar) return;
  const sel = uiBar.querySelector('[data-bpsel]');
  if (!sel) return;
  const names = C.store.list();
  sel.innerHTML = names.length ? names.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('') : '<option value="">（暂无蓝图）</option>';
}
function buildUI() {
  uiBar = document.createElement('div');
  uiBar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:78px;z-index:45;display:none;gap:6px;align-items:center;padding:7px 10px;border:2px solid #fff;border-radius:14px;background:#fffdf0ee;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif;flex-wrap:wrap;max-width:92vw';
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  const sw = ZONE_TYPES.map(t => `<button data-zt="${t.id}" title="${t.name}" style="width:30px;height:30px;border-radius:8px;border:2px solid #fff;box-shadow:0 0 0 2px #cbd5dd;background:${hex(t.color)};color:#40536a;font-size:9px;font-weight:800;cursor:pointer;padding:0">${t.name.slice(0, 2)}</button>`).join('');
  uiBar.innerHTML = `${sw}<span style="width:1px;height:26px;background:#cbd5dd"></span>
    <button data-rt="zone" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">笔刷</button>
    <button data-rt="zonerect" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">矩形</button>
    <button data-rt="erase" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">擦除</button>
    <span style="width:1px;height:26px;background:#cbd5dd"></span>
    <input data-bpname placeholder="蓝图名" maxlength="20" style="width:72px;padding:4px 6px;border-radius:8px;border:1px solid #cbd5dd;font-size:11px">
    <button data-bpsave style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">💾存</button>
    <select data-bpsel style="max-width:110px;padding:4px;border-radius:8px;border:1px solid #cbd5dd;font-size:11px"></select>
    <button data-bpload title="叠加加载，冲突则提示" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">📥载</button>
    <button data-bpdel style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">🗑</button>
    <button data-rx="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">✕</button>`;
  uiBar.querySelectorAll('[data-zt]').forEach(b => b.onclick = () => { zoneType = Number(b.dataset.zt); tool = 'zone'; refreshSel(); });
  uiBar.querySelectorAll('[data-rt]').forEach(b => b.onclick = () => { tool = b.dataset.rt; rectStart = null; refreshSel(); });
  uiBar.querySelector('[data-bpsave]').onclick = () => {
    const name = uiBar.querySelector('[data-bpname]').value.trim() || ('蓝图' + new Date().toISOString().slice(5, 16));
    const ok = C.store.save(name, packBlueprint(C.state, name));
    if (C.toast) C.toast(ok ? `蓝图「${name}」已保存` : '蓝图保存失败');
    refreshBpList();
  };
  uiBar.querySelector('[data-bpload]').onclick = () => {
    const name = uiBar.querySelector('[data-bpsel]').value;
    if (!name) { if (C.toast) C.toast('先选一个蓝图'); return; }
    const bp = C.store.load(name);
    const r = loadBlueprint(C.state, bp, 'replace', LIM(), () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    if (!r.ok) { if (C.toast) C.toast(`蓝图与当前地图冲突 ${r.conflicts.length} 处，未加载`); return; }
    if (r.changes.length) { pushChange(r.changes); afterChange(); }
    if (C.toast) C.toast(`蓝图「${name}」已加载（${r.changes.length} 项改动）`);
  };
  uiBar.querySelector('[data-bpdel]').onclick = () => {
    const name = uiBar.querySelector('[data-bpsel]').value;
    if (!name) return;
    C.store.del(name); refreshBpList();
    if (C.toast) C.toast(`蓝图「${name}」已删除`);
  };
  uiBar.querySelector('[data-rx]').onclick = () => setEnabled(false);
  document.body.appendChild(uiBar);
  refreshSel(); refreshBpList();
}

// ---------- 开关与工具 ----------
export function isEnabled() { return on; }
export function setEnabled(v) {
  on = !!v;
  if (uiBar) uiBar.style.display = on ? 'flex' : 'none';
  if (on && C) {
    if (C.onEnable) C.onEnable('rooms');
    if (C.toast) C.toast('选区域色块刷规划；矩形=框选一片；蓝图可存可载');
  }
  if (on) queueRebuild(); else if (roomMesh) { roomMesh.count = 0; roomMesh.instanceMatrix.needsUpdate = true; }
}
export function setOn(v) { setEnabled(!!v); }
export function setTool(mode) {
  if (!['zone', 'zonerect', 'erase'].includes(mode)) return;
  tool = mode; rectStart = null; refreshSel();
}

// ---------- 指针接口（总装接线用，与 block-paint 同套路） ----------
export function pointerHover(wx, wz) {
  if (!C || !on) return;
  hoverCell = [Math.round(wx / C.CELL), Math.round(wz / C.CELL)];
  updatePreview();
}
export function beginPaint(wx, wz) {
  if (!C || !on) return;
  hoverCell = [Math.round(wx / C.CELL), Math.round(wz / C.CELL)];
  if (tool === 'zone') { lastPainted = null; paintAt(hoverCell); }
  else if (tool === 'zonerect') rectStart = hoverCell;
  else if (tool === 'erase') { lastPainted = null; eraseAt(hoverCell); }
  updatePreview();
}
export function dragPaint(wx, wz) {
  if (!C || !on) return;
  hoverCell = [Math.round(wx / C.CELL), Math.round(wz / C.CELL)];
  if (tool === 'zone') paintAt(hoverCell);
  else if (tool === 'erase') eraseAt(hoverCell);
  updatePreview();
}
export function endPaint() {
  if (!C || !on) return;
  if (tool === 'zonerect' && rectStart && hoverCell) {
    const cells = rectCells(rectStart[0], rectStart[1], hoverCell[0], hoverCell[1], 2);
    const changes = paintZones(C.state, cells, zoneType, LIM());
    if (changes.length) { pushChange(changes); afterChange(); }
  }
  rectStart = null; lastPainted = null;
  updatePreview();
}
function paintAt([x, z]) {
  const k = `${x},${z}`;
  if (lastPainted === k) return;
  lastPainted = k;
  const changes = paintZones(C.state, [[x, z]], zoneType, LIM());
  if (changes.length) { pushChange(changes); afterChange(); }
}
function eraseAt([x, z]) {
  const k = `${x},${z}`;
  if (lastPainted === k) return;
  lastPainted = k;
  const changes = clearZones(C.state, [[x, z]], LIM());
  if (changes.length) { pushChange(changes); afterChange(); }
}

// ---------- 初始化与存档 ----------
export function initRooms(ctx) {
  C = { ...ctx, store: makeStore(ctx.storage) };
  const T = C.THREE;
  zoneMesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }), BUILD_LIMITS.zones);
  zoneMesh.frustumCulled = false; zoneMesh.count = 0; zoneMesh.renderOrder = 2;
  C.scene.add(zoneMesh);
  roomMesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }), BUILD_LIMITS.floors);
  roomMesh.frustumCulled = false; roomMesh.count = 0; roomMesh.renderOrder = 1;
  C.scene.add(roomMesh);
  preview = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0x8ecae6, transparent: true, opacity: 0.4, depthWrite: false }));
  preview.rotation.x = -Math.PI / 2; preview.renderOrder = 3; preview.visible = false;
  C.scene.add(preview);
  dummy = new T.Object3D(); col = new T.Color();
  buildUI();
  // 墙/地板变动后房间可能变化：包一层 onChange，启用中自动重算
  if (typeof C.onChange === 'function') {
    const orig = C.onChange;
    C.onChange = (...a) => { const r = orig(...a); if (on) queueRebuild(); return r; };
  }
}

export function getRoomsData() {
  if (!C || !C.state) return {};
  const o = {}; for (const [k, v] of C.state.zones) o[k] = v; return o;
}
// 统一橡皮擦：擦掉一格的房间区域色块，不检查开关与当前工具
export function eraseCell(wx, wz) {
  if (!C || !C.state) return false;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const changes = clearZones(C.state, [[cx, cz]], LIM());
  if (!changes.length) return false;
  pushChange(changes); afterChange();
  return true;
}
export function applyRoomsData(raw) {
  if (!C || !C.state) return;
  const clean = sanitizeBuilding({ zones: raw }, LIM());
  C.state.zones = clean.zones;
  if (C.history) C.history.clear(); // 读档=新起点，防跨档撤销把旧图区域还原进新图（与 walls/furniture 同口径）
  rebuild();
  if (C.onChange) C.onChange(); // 触发自动存档脏标记（与 walls/furniture 同口径）
}
export function dispose() {
  const scene = C && C.scene;
  for (const m of [zoneMesh, roomMesh, preview]) { if (m && scene) scene.remove(m); }
  if (uiBar && uiBar.parentNode) uiBar.parentNode.removeChild(uiBar);
  zoneMesh = roomMesh = preview = uiBar = null;
  C = null;
}
