// dlc/building/walls.js — 建造系统·墙体与地板（环世界式：拖动连画、拐角自动接、门窗开洞）
// 数据住在 core.js 的共享 state（walls/openings/floors 三个 Map），本模块只管"怎么改"和"怎么画"。
// 改动一律走变更单（changes 数组）+ 共享 history（撤销/重做由总装统一调度）。
// 渲染：墙段/地板各一个 InstancedMesh；门窗=墙上少摆几块（开洞），不做布尔运算。
// 纯逻辑函数（pickEdge/pathEdges/wallPieces/placeEdge/toggleOpening/eraseEdge/fillFloors）单独导出，Node 可直测。
//
// 总装接线约定（与 block-paint 同名同套路）：
//   pointerdown → beginPaint(wx,wz)；按住移动 → dragPaint(wx,wz)；
//   未按下移动 → movePaint(wx,wz)（悬停预览）；pointerup → endPaint()。
//   工具切换 → setTool('wall'|'floor'|'door'|'window'|'erase')；撤销 → undo()。

import {
  WALL_N, WALL_E, WALL_S, WALL_W, WALL_MATS, FLOOR_MATS, WALL_H, DOOR_W, BUILD_LIMITS,
  wallKey, inBounds, lineCells, rectCells,
  applyChanges, serializeBuilding, sanitizeBuilding,
} from './core.js';

// ---------- 纯逻辑常量 ----------
export const WALL_T = 0.2;                 // 墙厚（米）
export const DOOR_H = 2.0;                 // 门洞高
export const WIN_BOT = 0.9, WIN_TOP = 2.0; // 窗台/窗顶

// 指针位置 → 所在格子的最近墙边 [x,z,s]（未规范化，placeEdge/wallKey 会归一）
// 方向约定跟 core.js 代码一致：N 边朝 +z、E 朝 +x、S 朝 -z、W 朝 -x
export function pickEdge(wx, wz, cell) {
  const cx = Math.round(wx / cell), cz = Math.round(wz / cell);
  const dx = wx - cx * cell, dz = wz - cz * cell;
  let s;
  if (Math.abs(dx) > Math.abs(dz)) s = dx > 0 ? WALL_E : WALL_W;
  else s = dz > 0 ? WALL_N : WALL_S;
  return [cx, cz, s];
}

// 拖动路径 → 墙边列表。相邻格两两连边；斜步（Bresenham 对角跳）拆成两段正交边绕角接过去，墙不断。
export function pathEdges(x0, z0, x1, z1) {
  const cells = lineCells(x0, z0, x1, z1);
  const out = [];
  for (let i = 0; i + 1 < cells.length; i++) {
    const [ax, az] = cells[i], [bx, bz] = cells[i + 1];
    const dx = bx - ax, dz = bz - az;
    if (dx && dz) { // 斜步：绕角补齐
      if (dx > 0 && dz > 0) out.push([ax, az, WALL_E], [bx, az, WALL_N]);
      else if (dx > 0) out.push([ax, az, WALL_E], [bx, bz, WALL_N]);
      else if (dz > 0) out.push([ax, az, WALL_N], [ax, bz, WALL_W]);
      else out.push([ax, az, WALL_S], [ax, bz, WALL_W]);
    } else if (dx) out.push([ax, az, dx > 0 ? WALL_E : WALL_W]);
    else out.push([ax, az, dz > 0 ? WALL_N : WALL_S]);
  }
  return out;
}

// 一条墙边的渲染切块（含门窗开洞）：[{o,w,y0,y1}]，o/w 沿墙轴（米），y 为高度区间
export function wallPieces(opening, cell) {
  if (!opening) return [{ o: 0, w: cell, y0: 0, y1: WALL_H }];
  const side = (cell - DOOR_W) / 2;
  if (opening.kind === 'door') return [
    { o: 0, w: side, y0: 0, y1: WALL_H },
    { o: cell - side, w: side, y0: 0, y1: WALL_H },
    { o: side, w: DOOR_W, y0: DOOR_H, y1: WALL_H },
  ];
  return [ // window：窗台 + 两侧 + 窗顶整条（窗顶到墙顶必须全宽，否则窗口两角缺墙皮）
    { o: 0, w: cell, y0: 0, y1: WIN_BOT },
    { o: 0, w: side, y0: WIN_BOT, y1: WIN_TOP },
    { o: cell - side, w: side, y0: WIN_BOT, y1: WIN_TOP },
    { o: 0, w: cell, y0: WIN_TOP, y1: WALL_H },
  ];
}

// 墙边几何：起点世界坐标 + 走向（'x'|'z'）。规范化后的边才准。
export function edgeGeom(x, z, s, cell) {
  if (s === WALL_N) return { px: (x - 0.5) * cell, pz: (z + 0.5) * cell, axis: 'x' };
  if (s === WALL_E) return { px: (x + 0.5) * cell, pz: (z - 0.5) * cell, axis: 'z' };
  if (s === WALL_S) return { px: (x - 0.5) * cell, pz: (z - 0.5) * cell, axis: 'x' };
  return { px: (x - 0.5) * cell, pz: (z - 0.5) * cell, axis: 'z' }; // W
}

// 放/换一条墙（材质 mat）。边两侧格子都要在界内；同材质重复放=无操作。返回变更单。
export function placeEdge(state, x, z, s, mat, lim) {
  const key = wallKey(x, z, s);
  const [nx, nz, ns] = key.split(',').map(Number);
  const cells = ns === WALL_N ? [[nx, nz], [nx, nz + 1]] : [[nx, nz], [nx + 1, nz]];
  for (const [cx, cz] of cells) if (!inBounds(cx, cz, lim)) return [];
  if (state.walls.get(key) === mat) return [];
  return [{ coll: 'walls', key, before: state.walls.get(key) ?? null, after: mat }];
}

// 门窗开关：无门→装；同种→拆掉恢复整墙；异种→替换。返回变更单（墙不存在则空）。
export function toggleOpening(state, key, kind) {
  if (!state.walls.has(key)) return [];
  const cur = state.openings.get(key);
  if (cur && cur.kind === kind) return [{ coll: 'openings', key, before: cur, after: null }];
  return [{ coll: 'openings', key, before: cur ?? null, after: { kind } }];
}

// 擦墙边：先拆门窗（恢复整墙），再拆墙。返回变更单。
export function eraseEdge(state, key) {
  const out = [];
  const op = state.openings.get(key);
  if (op) out.push({ coll: 'openings', key, before: op, after: null });
  const w = state.walls.get(key);
  if (w) out.push({ coll: 'walls', key, before: w, after: null });
  return out;
}

// 区域填充：从起点把连通的同值地板（含空地）整体换成 mat。返回变更单，不改状态。
export function fillFloors(state, sx, sz, mat, lim) {
  if (!inBounds(sx, sz, lim)) return [];
  const startVal = state.floors.get(`${sx},${sz}`) ?? 0;
  if (startVal === mat) return [];
  const seen = new Set([`${sx},${sz}`]); const stack = [[sx, sz]]; const out = [];
  // 空地填充会让 floors 增长，配额须扣掉现有量（与 paintFloorCell 单格守卫同口径）；换材质不增长，用全量上限
  const cap = startVal ? BUILD_LIMITS.floors : Math.max(0, BUILD_LIMITS.floors - state.floors.size);
  while (stack.length && out.length < cap) {
    const [x, z] = stack.pop();
    out.push({ coll: 'floors', key: `${x},${z}`, before: startVal || null, after: mat });
    for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
      const nk = `${nx},${nz}`;
      if (seen.has(nk) || !inBounds(nx, nz, lim)) continue;
      if ((state.floors.get(nk) ?? 0) !== startVal) continue;
      seen.add(nk); stack.push([nx, nz]);
    }
  }
  return out;
}

// ---------- 运行时 ----------
let C = null; // {THREE, scene, SB_SIZE, SB_LIMIT, CELL, toast, onChange, onEnable, history, state}
let LIM = 0;
let wallMesh = null, floorMesh = null, dummy = null, col = null;
let edgePreview = null, rectPreview = null;
let on = false, tool = 'wall', floorMode = 1; // floorMode 0=自由 1=矩形 2=填充
let wallMat = 1, floorMat = 1;
let painting = false, startCell = null, lastCell = null;
let strokeCh = [];      // 当前一笔累积的变更单
let rebuildQueued = false;

function queueRebuild() {
  if (rebuildQueued || !C) return;
  rebuildQueued = true;
  requestAnimationFrame(() => { rebuildQueued = false; rebuild(); });
}

function rebuild() {
  if (!wallMesh || !C) return;
  let i = 0;
  const cap = BUILD_LIMITS.walls * 4; // 门窗最多切 4 块
  for (const [key, mat] of C.state.walls) {
    const [x, z, s] = key.split(',').map(Number);
    const g = edgeGeom(x, z, s, C.CELL);
    const pieces = wallPieces(C.state.openings.get(key), C.CELL);
    const hex = WALL_MATS[mat - 1].color;
    for (const p of pieces) {
      if (i >= cap) break;
      if (g.axis === 'x') {
        dummy.position.set(g.px + p.o + p.w / 2, (p.y0 + p.y1) / 2, g.pz);
        dummy.scale.set(p.w, p.y1 - p.y0, WALL_T);
      } else {
        dummy.position.set(g.px, (p.y0 + p.y1) / 2, g.pz + p.o + p.w / 2);
        dummy.scale.set(WALL_T, p.y1 - p.y0, p.w);
      }
      dummy.updateMatrix();
      wallMesh.setMatrixAt(i, dummy.matrix);
      wallMesh.setColorAt(i, col.setHex(hex));
      i++;
    }
  }
  wallMesh.count = i;
  wallMesh.instanceMatrix.needsUpdate = true;
  if (wallMesh.instanceColor) wallMesh.instanceColor.needsUpdate = true;

  let j = 0;
  for (const [key, mat] of C.state.floors) {
    const [x, z] = key.split(',').map(Number);
    dummy.position.set(x * C.CELL, 0.03, z * C.CELL);
    dummy.scale.set(C.CELL, 0.06, C.CELL);
    dummy.updateMatrix();
    floorMesh.setMatrixAt(j, dummy.matrix);
    floorMesh.setColorAt(j, col.setHex(FLOOR_MATS[mat - 1].color));
    j++;
  }
  floorMesh.count = j;
  floorMesh.instanceMatrix.needsUpdate = true;
  if (floorMesh.instanceColor) floorMesh.instanceColor.needsUpdate = true;
}

function pushCh(ch) { // 应用并记入当前一笔
  if (!ch || !ch.length) return;
  applyChanges(C.state, ch);
  strokeCh.push(...ch);
}
function commit() {
  if (strokeCh.length) { C.history.push(strokeCh); if (C.onChange) C.onChange(); }
  strokeCh = []; painting = false; startCell = lastCell = null;
  if (rectPreview) rectPreview.visible = false;
}

function paintFloorCell(x, z) {
  const k = `${x},${z}`;
  if (!inBounds(x, z, LIM)) return;
  if (C.state.floors.get(k) === floorMat) return;
  if (!C.state.floors.has(k) && C.state.floors.size >= BUILD_LIMITS.floors) return;
  pushCh([{ coll: 'floors', key: k, before: C.state.floors.get(k) ?? null, after: floorMat }]);
}

function updateRectPreview() {
  if (!rectPreview) return;
  if (painting && tool === 'floor' && floorMode === 1 && startCell && lastCell) {
    const [x0, z0] = startCell, [x1, z1] = lastCell;
    rectPreview.position.set((x0 + x1) / 2 * C.CELL, 0.12, (z0 + z1) / 2 * C.CELL);
    rectPreview.scale.set(Math.abs(x1 - x0) + 1, Math.abs(z1 - z0) + 1, 1).multiplyScalar(C.CELL); // 平面本地y=世界z
    rectPreview.visible = true;
  } else rectPreview.visible = false;
}

function updateEdgePreview(wx, wz) {
  if (!edgePreview) return;
  const [cx, cz, s] = pickEdge(wx, wz, C.CELL);
  const key = wallKey(cx, cz, s);
  const [x, z, ns] = key.split(',').map(Number);
  const g = edgeGeom(x, z, ns, C.CELL);
  let legal = false;
  if (tool === 'wall') legal = placeEdge(C.state, cx, cz, s, wallMat, LIM).length > 0;
  else if (tool === 'door' || tool === 'window') legal = C.state.walls.has(key);
  else if (tool === 'erase') legal = C.state.openings.has(key) || C.state.walls.has(key) || C.state.floors.has(`${cx},${cz}`);
  edgePreview.material.color.setHex(legal ? 0x79d887 : 0xef476f);
  if (g.axis === 'x') {
    edgePreview.position.set(g.px + C.CELL / 2, WALL_H / 2, g.pz);
    edgePreview.scale.set(C.CELL, WALL_H, WALL_T);
  } else {
    edgePreview.position.set(g.px, WALL_H / 2, g.pz + C.CELL / 2);
    edgePreview.scale.set(WALL_T, WALL_H, C.CELL);
  }
  edgePreview.visible = on && tool !== 'floor';
}

// ---------- 指针交互（总装按头注释接线） ----------
export function beginPaint(wx, wz) {
  if (!on || !C || painting) return;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  if (tool === 'wall') {
    painting = true;
    pushCh(placeEdge(C.state, cx, cz, pickEdge(wx, wz, C.CELL)[2], wallMat, LIM)); // 单击=一段墙
    lastCell = [cx, cz];
    queueRebuild();
  } else if (tool === 'floor') {
    if (floorMode === 2) { // 填充一笔完成
      const ch = fillFloors(C.state, cx, cz, floorMat, LIM);
      if (ch.length) {
        applyChanges(C.state, ch); C.history.push(ch); rebuild();
        if (C.onChange) C.onChange();
        if (C.toast) C.toast(`填充了 ${ch.length} 格地板`);
      } else if (C.toast) C.toast('这块已经是这个地板了');
      return;
    }
    painting = true;
    if (floorMode === 0) paintFloorCell(cx, cz);
    startCell = [cx, cz]; lastCell = startCell;
    updateRectPreview();
  } else if (tool === 'door' || tool === 'window') {
    const key = wallKey(cx, cz, pickEdge(wx, wz, C.CELL)[2]);
    const ch = toggleOpening(C.state, key, tool);
    if (ch.length) { applyChanges(C.state, ch); C.history.push(ch); rebuild(); if (C.onChange) C.onChange(); }
    else if (C.toast) C.toast(C.state.walls.has(key) ? '已经是这样了' : '先砌墙，再装门窗');
  } else if (tool === 'erase') {
    const key = wallKey(cx, cz, pickEdge(wx, wz, C.CELL)[2]);
    let ch = eraseEdge(C.state, key);
    if (!ch.length) { // 没墙边就擦地板
      const fk = `${cx},${cz}`;
      if (C.state.floors.has(fk)) ch = [{ coll: 'floors', key: fk, before: C.state.floors.get(fk), after: null }];
    }
    if (ch.length) { applyChanges(C.state, ch); C.history.push(ch); rebuild(); if (C.onChange) C.onChange(); }
  }
}

export function dragPaint(wx, wz) {
  if (!on || !C) return;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  if (tool === 'wall' && painting) {
    if (lastCell && (cx !== lastCell[0] || cz !== lastCell[1])) {
      for (const [x, z, s] of pathEdges(lastCell[0], lastCell[1], cx, cz)) {
        pushCh(placeEdge(C.state, x, z, s, wallMat, LIM));
      }
      lastCell = [cx, cz];
      queueRebuild();
    }
  } else if (tool === 'floor' && painting && floorMode === 1) {
    lastCell = [cx, cz]; updateRectPreview();
  } else if (tool === 'floor' && painting && floorMode === 0) {
    paintFloorCell(cx, cz); queueRebuild();
  }
}

export function endPaint() {
  if (!C) return;
  if (tool === 'floor' && painting && floorMode === 1 && startCell && lastCell) {
    for (const [x, z] of rectCells(startCell[0], startCell[1], lastCell[0], lastCell[1], 2)) paintFloorCell(x, z);
  }
  commit();
  queueRebuild();
}

export function movePaint(wx, wz) { // 未按下时的悬停预览
  if (!C) return;
  if (tool === 'floor') { if (!painting && rectPreview) rectPreview.visible = false; return; }
  updateEdgePreview(wx, wz);
}

// ---------- 开关与工具 ----------
function setEnabled(v) {
  on = !!v;
  if (edgePreview) edgePreview.visible = false;
  if (rectPreview) rectPreview.visible = false;
  if (on && C) {
    if (C.onEnable) C.onEnable('walls');
    if (C.toast) C.toast('建造：选工具，拖/点即可；↩撤销在工具栏');
  }
}
export function setOn(v) { setEnabled(!!v); }
export function isEnabled() { return on; }
export function setTool(mode) {
  if (!['wall', 'floor', 'door', 'window', 'erase'].includes(mode)) return;
  tool = mode; painting = false; strokeCh = [];
  if (rectPreview) rectPreview.visible = false;
  if (C && C.toast) {
    const hints = {
      wall: '拖动连画墙，拐角自动接；单击放一段',
      floor: '拖矩形铺地板；模式可切自由笔刷/区域填充',
      door: '点墙装门，再点一下拆掉恢复整墙',
      window: '点墙装窗，再点一下拆掉恢复整墙',
      erase: '点一下擦掉门窗/墙/地板',
    };
    C.toast(hints[mode]);
  }
}
export function setWallMat(id) { if (WALL_MATS.some(m => m.id === id)) wallMat = id; }
export function setFloorMat(id) { if (FLOOR_MATS.some(m => m.id === id)) floorMat = id; }
export function setFloorMode(m) { if ([0, 1, 2].includes(m)) floorMode = m; }

export function undo() {
  if (!C || !C.history) return;
  if (C.history.undo(C.state)) { queueRebuild(); if (C.onChange) C.onChange(); }
  else if (C.toast) C.toast('没有可撤销的了');
}

// 统一橡皮擦：擦掉一格的墙/门窗（四条边）与地板，不检查开关与当前工具
export function eraseCell(wx, wz) {
  if (!C || !C.state) return false;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const ch = [];
  for (const s of [WALL_N, WALL_E, WALL_S, WALL_W]) {
    const key = wallKey(cx, cz, s);
    const op = C.state.openings.get(key);
    if (op) ch.push({ coll: 'openings', key, before: op, after: null });
    const w = C.state.walls.get(key);
    if (w) ch.push({ coll: 'walls', key, before: w, after: null });
  }
  const fk = `${cx},${cz}`;
  if (C.state.floors.has(fk)) ch.push({ coll: 'floors', key: fk, before: C.state.floors.get(fk), after: null });
  if (!ch.length) return false;
  applyChanges(C.state, ch);
  C.history.push(ch);
  rebuild();
  if (C.onChange) C.onChange();
  return true;
}

// 统一交互·门组件：切换格点四边中最近墙边的门洞（开/关），无墙返回 false
export function toggleDoorAt(wx, wz) {
  if (!C || !C.state) return false;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  for (const s of [WALL_N, WALL_E, WALL_S, WALL_W]) {
    const key = wallKey(cx, cz, s);
    if (!C.state.walls.has(key)) continue;
    const cur = C.state.openings.get(key);
    const ch = cur
      ? [{ coll: 'openings', key, before: cur, after: null }]
      : [{ coll: 'openings', key, before: null, after: { kind: 'door' } }];
    applyChanges(C.state, ch);
    C.history.push(ch);
    rebuild();
    if (C.onChange) C.onChange();
    return true;
  }
  return false;
}
// 统一交互·视线遮挡：墙体网格作为遮挡物（InstancedMesh 支持射线检测）
export function getOccluders() { return wallMesh ? [wallMesh] : []; }

// ---------- 存档（只管 walls/openings/floors 三样，zones/furniture 归别的模块） ----------
export function getBuildingData() {
  if (!C) return { v: 1, walls: {}, openings: {}, floors: {} };
  return {
    v: 1,
    walls: Object.fromEntries(C.state.walls),
    openings: Object.fromEntries(C.state.openings),
    floors: Object.fromEntries(C.state.floors),
  };
}
export function applyBuildingData(raw) {
  if (!C) return;
  const clean = sanitizeBuilding(raw, LIM);
  C.state.walls = clean.walls;
  C.state.openings = clean.openings;
  C.state.floors = clean.floors;
  C.history.clear(); // 读档=新起点，跨档撤销没有意义（与 block-paint 同语义）
  rebuild();
  if (C.onChange) C.onChange();
}

// ---------- 初始化 / 释放 ----------
export function initWalls(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene || !ctx.history || !ctx.state) return;
  C = ctx;
  C.SB_LIMIT = ctx.SB_LIMIT !== undefined ? ctx.SB_LIMIT : ctx.SB_SIZE / 2 - 2;
  LIM = Math.max(1, Math.floor(C.SB_LIMIT / C.CELL));
  const T = ctx.THREE;
  const geo = new T.BoxGeometry(1, 1, 1);
  wallMesh = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ color: 0xffffff }), BUILD_LIMITS.walls * 4);
  wallMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  wallMesh.castShadow = true; wallMesh.receiveShadow = true;
  wallMesh.frustumCulled = false; wallMesh.count = 0;
  ctx.scene.add(wallMesh);
  floorMesh = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ color: 0xffffff }), BUILD_LIMITS.floors);
  floorMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  floorMesh.receiveShadow = true;
  floorMesh.frustumCulled = false; floorMesh.count = 0;
  ctx.scene.add(floorMesh);
  edgePreview = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x79d887, transparent: true, opacity: 0.4, depthWrite: false }));
  edgePreview.renderOrder = 3; edgePreview.visible = false;
  ctx.scene.add(edgePreview);
  rectPreview = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0x79d887, transparent: true, opacity: 0.3, depthWrite: false }));
  rectPreview.rotation.x = -Math.PI / 2;
  rectPreview.renderOrder = 3; rectPreview.visible = false;
  ctx.scene.add(rectPreview);
  dummy = new T.Object3D();
  col = new T.Color();
}

export function dispose() {
  const scene = C && C.scene;
  for (const m of [wallMesh, floorMesh, edgePreview, rectPreview]) {
    if (m && scene) scene.remove(m);
  }
  wallMesh = floorMesh = edgePreview = rectPreview = null;
  C = null;
}
