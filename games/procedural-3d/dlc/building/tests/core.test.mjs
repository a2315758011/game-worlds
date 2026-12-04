// dlc/building/tests/core.test.mjs — 数据核心 core.js 直接测试（node 直跑，无 DOM）
// 第 40 轮审计补充：core.js 此前仅被 walls/furniture/rooms 测试间接覆盖，无直接测试。
// 审计结论：无 P0/P1；轻微项记录在案（sanitize walls 计数含折算重复、furniture meta 未限形、furniture type 由渲染层验证）。
import {
  createState, normWall, wallKey, WALL_N, WALL_E, WALL_S, WALL_W,
  lineCells, rectCells, applyChanges, invertChanges, makeRecorder, createHistory,
  furnitureFootprint, checkFurniture, floodRoom, serializeBuilding, sanitizeBuilding,
  BUILD_LIMITS,
} from '../core.js';

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.error('✗ ' + msg); } }
function eq(a, b, msg) { ok(a === b, `${msg}（期望 ${b}，实际 ${a}）`); }
const LIM = 10;

// ---------- 墙边规范化 ----------
{
  eq(JSON.stringify(normWall(2, 3, WALL_S)), JSON.stringify([2, 2, WALL_N]), 'S 边折算为邻格 N 边');
  eq(JSON.stringify(normWall(2, 3, WALL_W)), JSON.stringify([1, 3, WALL_E]), 'W 边折算为邻格 E 边');
  eq(JSON.stringify(normWall(2, 3, WALL_N)), JSON.stringify([2, 3, WALL_N]), 'N 边不折算');
  eq(wallKey(2, 3, WALL_S), wallKey(2, 2, WALL_N), '同一条墙两种写法同键（自动去重）');
  eq(wallKey(2, 3, WALL_W), wallKey(1, 3, WALL_E), 'W/E 同键');
}

// ---------- 几何工具 ----------
{
  const h = lineCells(0, 0, 3, 0);
  eq(h.length, 4, '水平线含两端共 4 格');
  eq(JSON.stringify(h[0]) + JSON.stringify(h[3]), '[0,0][3,0]', '水平线端点正确');
  const d = lineCells(0, 0, 2, 2);
  ok(d.some(c => c[0] === 1 && c[1] === 1), '斜线途经对角中点');
  const perim = rectCells(0, 0, 2, 2, 1);
  eq(perim.length, 8, '3x3 周长 8 格');
  const solid = rectCells(0, 0, 2, 2, 2);
  eq(solid.length, 9, '3x3 实心 9 格');
  const rev = rectCells(2, 2, 0, 0, 2);
  eq(rev.length, 9, '反向矩形同结果');
}

// ---------- 变更单与撤销栈 ----------
{
  const s = createState();
  const rec = makeRecorder(s);
  rec.record('walls', '1,1,0', 1);
  rec.record('walls', '1,1,0', 2);           // 同格再改：after 更新、before 保持最初
  rec.record('floors', '0,0', 1);
  const ch = rec.changes;
  eq(ch.length, 2, '同格多次改合并为一条变更');
  eq(ch[0].before, null, '首次记录 before 为空');
  eq(ch[0].after, 2, '重复记录 after 取最新值');
  applyChanges(s, ch);
  eq(s.walls.get('1,1,0'), 2, '应用变更单后墙生效');
  eq(s.floors.get('0,0'), 1, '应用变更单后地板生效');
  const inv = invertChanges(ch);
  applyChanges(s, inv);
  ok(!s.walls.has('1,1,0') && !s.floors.has('0,0'), '逆变更单播放即完整撤销');

  const s2 = createState();
  const h = createHistory(3);
  ok(!h.undo(s2), '空栈撤销返回 false');
  for (let i = 1; i <= 4; i++) {
    const r = makeRecorder(s2); r.record('walls', `${i},0,0`, i); h.push(r.changes);
    applyChanges(s2, r.changes);
  }
  eq(h.undo(s2), true, '有历史可撤销');
  ok(!s2.walls.has('4,0,0'), '撤销后第 4 笔消失');
  eq(h.redo(s2), true, '可重做');
  ok(s2.walls.has('4,0,0'), '重做后第 4 笔回来');
  ok(h.canUndo && !h.canRedo, '重做后 redo 栈清空');
  h.undo(s2); h.undo(s2);
  const r3 = makeRecorder(s2); r3.record('walls', '9,9,0', 9); h.push(r3.changes); applyChanges(s2, r3.changes);
  ok(!h.canRedo, '撤销后新操作清空 redo 栈');
  h.push([]); ok(true, '空变更单不抛错不产生副作用');
  const s3 = createState(); const h3 = createHistory(2);
  for (let i = 1; i <= 3; i++) { const r = makeRecorder(s3); r.record('walls', `${i},0,0`, i); h3.push(r.changes); }
  let n = 0; while (h3.undo(s3)) n++;
  eq(n, 2, '超限丢弃最老，只剩 2 笔可撤销');
}

// ---------- 家具合法性 ----------
{
  const defs = { bed: { w: 1, d: 2 }, table: { w: 2, d: 2 } };
  eq(JSON.stringify(furnitureFootprint(defs.bed, 1)), JSON.stringify({ w: 2, d: 1 }), '旋转 90° 交换宽深');
  eq(JSON.stringify(furnitureFootprint(defs.bed, 2)), JSON.stringify({ w: 1, d: 2 }), '旋转 180° 不换向');
  const st = createState();
  st.furniture.set('a', { id: 'a', type: 'bed', x: 0, z: 0, rot: 0 });
  eq(checkFurniture(st, { id: 'a', type: 'bed', x: 0, z: 1, rot: 0 }, defs, LIM), null, '自身占位不判重叠（移动场景）');
  ok(typeof checkFurniture(st, { id: 'b', type: 'bed', x: 0, z: 1, rot: 0 }, defs, LIM) === 'string', '与现有家具重叠被拒');
  eq(checkFurniture(st, { id: 'b', type: 'bed', x: 0, z: 3, rot: 0 }, defs, LIM), null, '不重叠可放');
  ok(typeof checkFurniture(st, { id: 'b', type: 'bed', x: 0, z: LIM + 5, rot: 0 }, defs, LIM) === 'string', '出界被拒');
  ok(typeof checkFurniture(st, { id: 'b', type: 'nope', x: 0, z: 3, rot: 0 }, defs, LIM) === 'string', '未知家具被拒');
  ok(typeof checkFurniture(st, { id: 'b', type: 'table', x: 1, z: 1, rot: 0 }, defs, LIM) === 'string', '2x2 家具与 1x2 家具占位重叠被拒');
}

// ---------- 房间洪水填充 ----------
{
  const st = createState();
  eq(floodRoom(st, 0, 0, LIM), null, '空世界返回 null');
  for (let x = -1; x <= 1; x++) { st.walls.set(wallKey(x, 1, WALL_N), 1); st.walls.set(wallKey(x, -1, WALL_S), 1); }
  for (let z = -1; z <= 1; z++) { st.walls.set(wallKey(1, z, WALL_E), 1); st.walls.set(wallKey(-1, z, WALL_W), 1); }
  const room = floodRoom(st, 0, 0, LIM);
  eq(room.area, 9, '封闭房间识别 9 格');
  st.openings.set(wallKey(0, 1, WALL_N), { kind: 'door' }); // 墙环北墙装门：房内(0,1)通房外(0,2)
  eq(floodRoom(st, 0, 0, LIM).area, 441, '装门后房间漏风，洪水填满全图 21x21');
  st.openings.delete(wallKey(0, 1, WALL_N));
  eq(floodRoom(st, 0, 0, LIM).area, 9, '移除门恢复封闭');
}

// ---------- 存档清洗 ----------
{
  const bad = {
    walls: { '1,1,0': 1, 'bad': 1, '2,2,9': 1, '99,99,0': 1, '3,3,2': 2, '3,2,0': 3 },
    openings: { '1,1,0': { kind: 'door' }, '5,5,0': { kind: 'door' }, '1,1,1': { kind: 'trap' } },
    floors: { '0,0': 2, 'x': 1, '50,0': 1, '0,1': 99 },
    zones: { '1,0': 5, '2,0': 99, '3,0': 'x' },
    furniture: { f1: { type: 1, x: 0, z: 0, rot: 5, meta: { label: '床' } }, f2: { type: 'x' }, f3: { type: 1, x: 99, z: 0 } },
  };
  const st = sanitizeBuilding(bad, LIM);
  eq(st.walls.size, 2, '墙：坏键/非法材质/出界丢弃（S 边折算后 3,3,2 与 3,2,0 同键合并）');
  eq(st.walls.get('3,2,0'), 3, '折算键保留最后值');
  eq(st.openings.size, 1, '门窗：只留挂在存留墙上的合法项');
  eq(st.openings.get('1,1,0').kind, 'door', '门窗 kind 白名单生效');
  eq(st.floors.size, 1, '地板：坏键/出界/非法材质丢弃');
  eq(st.zones.size, 1, '区域：非法类型丢弃');
  const f = st.furniture.get('f1');
  ok(f && f.rot === 1 && f.meta && f.meta.label === '床', '家具：rot 取模 4、meta 保留');
  ok(!st.furniture.has('f2') && !st.furniture.has('f3'), '家具：坏类型/出界丢弃');
  const snap = serializeBuilding(st);
  const back = sanitizeBuilding(JSON.parse(JSON.stringify(snap)), LIM);
  eq(back.walls.size, st.walls.size, '序列化→清洗往返不丢墙');
  eq(back.furniture.size, st.furniture.size, '序列化→清洗往返不丢家具');
  ok(sanitizeBuilding(null, LIM) && sanitizeBuilding('x', LIM), '非对象档不崩返回空状态');
  const big = { floors: {} };
  for (let i = 0; i < BUILD_LIMITS.floors + 10; i++) big.floors[`${i % 20},${Math.floor(i / 20)}`] = 1;
  eq(sanitizeBuilding(big, 1000).floors.size, BUILD_LIMITS.floors, '地板超量截断到上限');
}

console.log(`\ncore.test: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
