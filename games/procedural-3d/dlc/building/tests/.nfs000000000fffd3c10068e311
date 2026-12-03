// dlc/building/tests/walls.test.mjs — 模块A（墙体+地板）纯逻辑测试
// 直跑：node tests/walls.test.mjs（在 dlc/building 目录下）。渲染类不在沙箱验证，标"待真机验收"。

import {
  pickEdge, pathEdges, wallPieces, edgeGeom, placeEdge, toggleOpening, eraseEdge, fillFloors,
  WALL_T, DOOR_H, WIN_BOT, WIN_TOP,
} from '../walls.js';
import {
  createState, applyChanges, createHistory, wallKey, serializeBuilding, sanitizeBuilding, floodRoom,
  WALL_N, WALL_E, WALL_S, WALL_W, BUILD_LIMITS,
} from '../core.js';

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.error('  ✗ ' + name); }
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name + `（${JSON.stringify(a)} vs ${JSON.stringify(b)}）`); }

console.log('— pickEdge 指针选边 —');
// cell=2：格子(1,1)中心在世界(2,2)
eq(pickEdge(2.4, 2, 2), [1, 1, WALL_E], '指针偏 +x → E 边');
eq(pickEdge(2, 2.4, 2), [1, 1, WALL_N], '指针偏 +z → N 边（core 约定 N 朝 +z）');
eq(pickEdge(2, 1.6, 2), [1, 1, WALL_S], '指针偏 -z → S 边');
eq(pickEdge(1.6, 2, 2), [1, 1, WALL_W], '指针偏 -x → W 边');
// S 边归一化后应等于邻格的 N 边（同一堵墙一个键）
eq(wallKey(...pickEdge(2, 1.6, 2)), wallKey(1, 0, WALL_N), 'S 边归一化 = 下邻格 N 边');

console.log('— pathEdges 拖动路径 → 墙边 —');
const straight = pathEdges(0, 0, 3, 0);
eq(straight.length, 3, '直线 3 格 = 3 条边');
eq(straight.map(([x, z, s]) => wallKey(x, z, s)), ['0,0,1', '1,0,1', '2,0,1'], '直线边键依次正确');
eq(pathEdges(0, 0, 0, 0).length, 0, '单击不成边');
// 斜线 (0,0)→(2,2)：Bresenham 对角跳，必须拆成 4 条正交边且首尾连通
const diag = pathEdges(0, 0, 2, 2);
eq(diag.length, 4, '斜线 2 格拆成 4 条正交边（绕角补齐）');
{
  // 用边建图，验证 (0,0) 能沿墙连通到 (2,2)
  const adj = new Map();
  const link = (a, b) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push(b);
  };
  for (const [x, z, s] of diag) {
    if (s === WALL_N) { link(`${x},${z}`, `${x},${z + 1}`); link(`${x},${z + 1}`, `${x},${z}`); }
    else if (s === WALL_S) { link(`${x},${z}`, `${x},${z - 1}`); link(`${x},${z - 1}`, `${x},${z}`); }
    else if (s === WALL_E) { link(`${x},${z}`, `${x + 1},${z}`); link(`${x + 1},${z}`, `${x},${z}`); }
    else { link(`${x},${z}`, `${x - 1},${z}`); link(`${x - 1},${z}`, `${x},${z}`); }
  }
  const seen = new Set(['0,0']); const q = ['0,0'];
  while (q.length) {
    const c = q.shift();
    for (const n of (adj.get(c) || [])) if (!seen.has(n)) { seen.add(n); q.push(n); }
  }
  ok(seen.has('2,2'), '斜线墙从起点沿边连通到终点（拐角自动接）');
}

console.log('— placeEdge 放墙 —');
{
  const st = createState();
  const ch1 = placeEdge(st, 1, 0, WALL_S, 2, 10); // S 边归一化 = (1,-1) 的 N 边
  eq(ch1.length, 1, '放墙产生 1 条变更');
  applyChanges(st, ch1);
  ok(st.walls.has(wallKey(1, -1, WALL_N)), 'S 边归一化落键正确');
  eq(placeEdge(st, 1, -1, WALL_N, 2, 10).length, 0, '同一堵墙重复放同材质 = 无操作');
  eq(placeEdge(st, 15, 0, WALL_E, 1, 10).length, 0, '越界（邻格出界）拒绝');
  eq(placeEdge(st, 0, 0, WALL_E, 1, 0).length, 0, 'lim=0 时拒绝');
}

console.log('— toggleOpening 门窗 —');
{
  const st = createState();
  const key = wallKey(0, 0, WALL_E);
  eq(toggleOpening(st, key, 'door').length, 0, '没墙不能装门');
  st.walls.set(key, 1);
  let ch = toggleOpening(st, key, 'door');
  applyChanges(st, ch);
  eq(st.openings.get(key) && st.openings.get(key).kind, 'door', '装门成功');
  ch = toggleOpening(st, key, 'door');
  applyChanges(st, ch);
  ok(!st.openings.has(key), '再点一下拆门恢复整墙');
  ch = toggleOpening(st, key, 'window');
  applyChanges(st, ch);
  eq(st.openings.get(key) && st.openings.get(key).kind, 'window', '门直接换成窗');
}

console.log('— eraseEdge 擦除（先门窗后墙）—');
{
  const st = createState();
  const key = wallKey(0, 0, WALL_E);
  st.walls.set(key, 1);
  st.openings.set(key, { kind: 'door' });
  let ch = eraseEdge(st, key);
  eq(ch.length, 2, '一次擦净门窗+墙（2 条变更）');
  applyChanges(st, ch);
  ok(!st.walls.has(key) && !st.openings.has(key), '墙和门窗都没了');
  eq(eraseEdge(st, key).length, 0, '再擦 = 无操作');
}

console.log('— fillFloors 区域填充 —');
{
  const st = createState();
  st.floors.set('0,0', 1); st.floors.set('1,0', 1); st.floors.set('2,0', 2);
  const ch = fillFloors(st, 0, 0, 3, 10);
  eq(ch.length, 2, '只填充连通的同值区域（2 格）');
  applyChanges(st, ch);
  eq([st.floors.get('0,0'), st.floors.get('1,0'), st.floors.get('2,0')], [3, 3, 2], '异色区域不被波及');
  eq(fillFloors(st, 0, 0, 3, 10).length, 0, '同色填充 = 无操作');
  const empty = createState();
  eq(fillFloors(empty, 0, 0, 1, 1).length, 9, '空地填充受 lim 约束（3×3=9 格）');
  eq(fillFloors(empty, 50, 0, 1, 10).length, 0, '起点越界 = 空变更');
}

console.log('— wallPieces 门窗开洞切块 —');
{
  const full = wallPieces(null, 2);
  eq(full.length, 1, '整墙 1 块');
  eq([full[0].y0, full[0].y1], [0, 2.6], '整墙高度 = WALL_H');
  const door = wallPieces({ kind: 'door' }, 2);
  eq(door.length, 3, '门 = 两侧 + 门楣 3 块');
  const sideSum = door[0].w + door[1].w + door[2].w;
  ok(Math.abs(sideSum - 2) < 1e-9, '门三块宽度之和 = 边长');
  eq([door[2].y0, door[2].y1], [DOOR_H, 2.6], '门楣从门洞顶到墙顶');
  const win = wallPieces({ kind: 'window' }, 2);
  eq(win.length, 4, '窗 = 窗台 + 两侧 + 窗楣 4 块');
  eq([win[0].y0, win[0].y1], [0, WIN_BOT], '窗台高度正确');
}

console.log('— edgeGeom 边几何 —');
{
  const n = edgeGeom(0, 0, WALL_N, 2);
  eq([n.px, n.pz, n.axis], [-1, 1, 'x'], 'N 边在 +z 侧、沿 x 走');
  const e = edgeGeom(0, 0, WALL_E, 2);
  eq([e.px, e.pz, e.axis], [1, -1, 'z'], 'E 边在 +x 侧、沿 z 走');
}

console.log('— 存档往返 + 坏档清洗 —');
{
  const st = createState();
  for (const [x, z, s] of pathEdges(0, 0, 2, 0)) applyChanges(st, placeEdge(st, x, z, s, 2, 10));
  const dk = wallKey(1, 0, WALL_N);
  st.walls.set(dk, 1);
  applyChanges(st, toggleOpening(st, dk, 'door'));
  st.floors.set('0,0', 3); st.floors.set('1,0', 1);
  const raw = serializeBuilding(st);
  const back = sanitizeBuilding(raw, 10);
  ok(back.walls.size === st.walls.size && [...back.walls.entries()].every(([k, v]) => st.walls.get(k) === v), '墙往返一致');
  ok(back.openings.size === st.openings.size && JSON.stringify(back.openings.get(dk)) === JSON.stringify(st.openings.get(dk)), '门窗往返一致');
  ok(back.floors.size === st.floors.size && [...back.floors.entries()].every(([k, v]) => st.floors.get(k) === v), '地板往返一致');

  const bad = sanitizeBuilding({
    walls: { '0,0,0': 1, '1,0,0': 2, '0,0,9': 2, '99,0,0': 1, 'x,0,0': 1 },
    openings: { '0,0,0': { kind: 'door' }, '1,0,0': { kind: 'gate' }, '5,0,0': { kind: 'door' } },
    floors: { '0,0': 1, '1,0': 99, '2,0,0': 1 },
  }, 10);
  eq(bad.walls.size, 2, '坏材质/越界/坏键的墙全部拒收，好墙保留');
  eq(bad.openings.size, 1, '无墙挂靠/坏种类的门窗拒收，好门窗保留');
  eq(bad.floors.size, 1, '坏材质/坏键的地板拒收');
}

console.log('— 撤销/重做（共享 history）—');
{
  const st = createState();
  const h = createHistory(10);
  const ch = placeEdge(st, 0, 0, WALL_E, 1, 10);
  applyChanges(st, ch); h.push(ch);
  ok(st.walls.size === 1 && h.canUndo, '放墙入栈');
  h.undo(st);
  eq(st.walls.size, 0, '撤销后墙消失');
  h.redo(st);
  eq(st.walls.size, 1, '重做后墙回来');
  // 门窗+墙一起撤销（eraseEdge 两条变更一个变更单）
  st.openings.set(wallKey(0, 0, WALL_E), { kind: 'door' });
  const ch2 = eraseEdge(st, wallKey(0, 0, WALL_E));
  applyChanges(st, ch2); h.push(ch2);
  eq(st.walls.size, 0, '擦除墙+门');
  h.undo(st);
  ok(st.walls.has(wallKey(0, 0, WALL_E)) && st.openings.has(wallKey(0, 0, WALL_E)), '撤销后墙和门都回来');
}

console.log('— 房间识别联动（墙+门窗语义）—');
{
  const st = createState();
  // 围一个 3×3 房间（格子 (0,0)~(2,2)），12 面墙
  for (let x = 0; x < 3; x++) { applyChanges(st, placeEdge(st, x, 2, WALL_N, 1, 10)); applyChanges(st, placeEdge(st, x, 0, WALL_S, 1, 10)); }
  for (let z = 0; z < 3; z++) { applyChanges(st, placeEdge(st, 2, z, WALL_E, 1, 10)); applyChanges(st, placeEdge(st, 0, z, WALL_W, 1, 10)); }
  const inside = floodRoom(st, 1, 1, 10);
  eq(inside.area, 9, '封闭房间洪水填充 = 9 格');
  const dk = wallKey(1, 2, WALL_N);
  applyChanges(st, toggleOpening(st, dk, 'door'));
  const leaked = floodRoom(st, 1, 1, 10);
  ok(leaked.area > 9, '装了门房间就漏了（面积变大）——门窗语义与房间识别一致');
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
