// dlc/building/tests/rooms.test.mjs — 房间识别/区域/蓝图 纯逻辑测试（node 直跑，无 DOM）
import {
  createState, wallKey, WALL_N, WALL_E, WALL_S, WALL_W, serializeBuilding, sanitizeBuilding,
} from '../core.js';
import { detectRooms, paintZones, clearZones, packBlueprint, loadBlueprint } from '../rooms.js';

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.error('✗ ' + msg); } }
function eq(a, b, msg) { ok(a === b, `${msg}（期望 ${b}，实际 ${a}）`); }

const LIM = 10;
// 围出 x,z ∈ [-1,1] 的封闭房间（9 格）
function enclose(state, { door = false } = {}) {
  for (let x = -1; x <= 1; x++) {
    state.walls.set(wallKey(x, 1, WALL_N), 1);   // 北墙
    state.walls.set(wallKey(x, -1, WALL_S), 1);  // 南墙
  }
  for (let z = -1; z <= 1; z++) {
    state.walls.set(wallKey(1, z, WALL_E), 1);   // 东墙
    state.walls.set(wallKey(-1, z, WALL_W), 1);  // 西墙
  }
  if (door) state.openings.set(wallKey(0, 1, WALL_N), { kind: 'door' });
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) state.floors.set(`${x},${z}`, 1);
}

// 1. 封闭房间识别：9 格
{
  const s = createState(); enclose(s);
  const rooms = detectRooms(s, LIM);
  eq(rooms.length, 1, '封闭房间识别为1间');
  eq(rooms[0].area, 9, '房间面积9格');
}
// 2. 带门封闭房间：门不漏，仍是1间
{
  const s = createState(); enclose(s, { door: true });
  const rooms = detectRooms(s, LIM);
  eq(rooms.length, 1, '带门房间仍是1间');
  eq(rooms[0].area, 9, '带门房间面积不变');
}
// 3. 缺一面墙：洪水漏到边界，不算房间
{
  const s = createState(); enclose(s);
  s.walls.delete(wallKey(0, 1, WALL_N));
  eq(detectRooms(s, LIM).length, 0, '缺墙不围合不算房间');
}
// 4. 无墙大地板：触边不算房间
{
  const s = createState();
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) s.floors.set(`${x},${z}`, 1);
  eq(detectRooms(s, LIM).length, 0, '无墙开放地板不算房间');
}
// 5. 两间独立房间
{
  const s = createState(); enclose(s);
  for (let x = 3; x <= 4; x++) for (let z = 3; z <= 4; z++) s.floors.set(`${x},${z}`, 1);
  s.walls.set(wallKey(3, 4, WALL_N), 1); s.walls.set(wallKey(4, 4, WALL_N), 1);
  s.walls.set(wallKey(4, 3, WALL_E), 1); s.walls.set(wallKey(4, 4, WALL_E), 1);
  s.walls.set(wallKey(3, 3, WALL_S), 1); s.walls.set(wallKey(4, 3, WALL_S), 1);
  s.walls.set(wallKey(3, 3, WALL_W), 1); s.walls.set(wallKey(3, 4, WALL_W), 1);
  const rooms = detectRooms(s, LIM);
  eq(rooms.length, 2, '两间独立房间');
  ok(rooms[0].color !== rooms[1].color, '两间房间颜色不同');
}
// 6. 区域刷写与清除
{
  const s = createState();
  const ch1 = paintZones(s, [[0, 0], [1, 0], [2, 0]], 2, LIM);
  eq(ch1.length, 3, '刷3格区域产生3条变更');
  eq(s.zones.get('1,0'), 2, '区域值写入');
  const ch2 = paintZones(s, [[1, 0]], 2, LIM);
  eq(ch2.length, 0, '重复刷同色无变更');
  const ch3 = clearZones(s, [[0, 0], [1, 0], [2, 0]], LIM);
  eq(ch3.length, 3, '清除3格产生3条变更');
  eq(s.zones.size, 0, '清除后区域为空');
}
// 7. 区域越界拒绝
{
  const s = createState();
  const ch = paintZones(s, [[LIM + 1, 0]], 1, LIM);
  eq(ch.length, 0, '越界区域被拒绝');
}
// 8. 蓝图打包→加载往返
{
  const s = createState(); enclose(s, { door: true });
  s.furniture.set('f1', { id: 'f1', type: 1, x: 0, z: 0, rot: 0, meta: null });
  const bp = packBlueprint(s, '测试蓝图');
  eq(bp.name, '测试蓝图', '蓝图带名字');
  const s2 = createState();
  const r = loadBlueprint(s2, bp, 'replace', LIM, () => 'fx');
  ok(r.ok, '蓝图加载成功');
  ok(r.changes.length > 0, '蓝图加载产生变更');
  eq(detectRooms(s2, LIM).length, 1, '蓝图加载后房间可识别');
  eq(s2.furniture.size, 1, '蓝图家具已加载');
}
// 9. 冲突拒绝模式
{
  const s = createState(); enclose(s);
  const bp = packBlueprint(s, 'A');
  const s2 = createState();
  s2.walls.set(wallKey(0, 1, WALL_N), 2); // 同位置不同材质 = 冲突
  const r = loadBlueprint(s2, bp, 'reject', LIM, () => 'fx');
  ok(!r.ok, '冲突时 reject 模式拒绝加载');
  ok(r.conflicts.length > 0, '冲突清单非空');
}
// 10. 冲突替换模式
{
  const s = createState(); enclose(s);
  const bp = packBlueprint(s, 'B');
  const s2 = createState();
  s2.walls.set(wallKey(0, 1, WALL_N), 2);
  const r = loadBlueprint(s2, bp, 'replace', LIM, () => 'fx');
  ok(r.ok, '冲突时 replace 模式继续加载');
  const wallCh = r.changes.find(c => c.coll === 'walls' && c.key === wallKey(0, 1, WALL_N));
  ok(wallCh && wallCh.after === 1, '冲突墙被替换为蓝图值');
}
// 11. 存储桩往返（save/load/list/del）
{
  const mem = new Map();
  const store = {
    setItem: (k, v) => mem.set(k, v), getItem: k => mem.get(k) ?? null,
    removeItem: k => mem.delete(k), key: i => [...mem.keys()][i] ?? null, get length() { return mem.size; },
  };
  const bp = packBlueprint(createState(), '桩测试');
  const injected = { save: (n, b) => store.setItem('building_bp_' + n, JSON.stringify(b)), load: n => { const s = store.getItem('building_bp_' + n); return s ? JSON.parse(s) : null; }, del: n => store.removeItem('building_bp_' + n), list: () => [...mem.keys()].filter(k => k.startsWith('building_bp_')).map(k => k.slice('building_bp_'.length)) };
  ok(injected.save('桩测试', bp), '蓝图保存');
  ok(injected.load('桩测试').name === '桩测试', '蓝图读取');
  ok(injected.list().includes('桩测试'), '蓝图列表');
  injected.del('桩测试');
  eq(injected.list().length, 0, '蓝图删除');
}
// 12. 区域存档清洗往返
{
  const s = createState();
  paintZones(s, [[0, 0], [1, 1]], 3, LIM);
  const raw = serializeBuilding(s);
  const clean = sanitizeBuilding(raw, LIM);
  eq(clean.zones.get('0,0'), 3, '区域存档往返保留');
  const bad = sanitizeBuilding({ zones: { '9,9': 99, 'bad': 1, '0,0': 3 } }, LIM);
  eq(bad.zones.size, 1, '非法区域被清洗');
}

console.log(`\nrooms.test: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
