// dlc/building/tests/furniture.test.mjs — 家具模块纯逻辑测试（node 直跑，无 DOM）
// 覆盖：放置/重叠拒绝/越界拒绝/旋转占位/移动/复制/删除/拾取/存档清洗/撤销重做还原
import { createState, checkFurniture, furnitureFootprint, applyChanges, invertChanges, createHistory, serializeBuilding, sanitizeBuilding } from '../core.js';
import {
  FURN_DEFS, placeFurniture, moveFurniture, copyFurniture, rotateFurniture,
  deleteFurniture, pickFurnitureAt, sanitizeFurniture,
} from '../furniture.js';

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.error('  ✗ ' + msg); } }
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), msg + `（got ${JSON.stringify(a)} want ${JSON.stringify(b)}）`); }

const LIM = 30; // 测试用格子边界

// 1. 定义表完整：六种家具齐全，占位合法
ok(Object.keys(FURN_DEFS).length >= 6, 'FURN_DEFS 至少 6 种家具');
for (const t of Object.values(FURN_DEFS)) ok(t.w >= 1 && t.d >= 1 && t.h > 0 && t.name, `家具「${t.name}」定义合法`);

// 2. 旋转占位变化：桌 2×1，rot1 后变 1×2
eq(furnitureFootprint(FURN_DEFS[2], 0), { w: 2, d: 1 }, '桌 rot0 占位 2×1');
eq(furnitureFootprint(FURN_DEFS[2], 1), { w: 1, d: 2 }, '桌 rot1 占位 1×2');
eq(furnitureFootprint(FURN_DEFS[2], 3), { w: 1, d: 2 }, '桌 rot3 占位 1×2');

// 3. 放置：合法落位，state 有记录，变更单 before=null
const s1 = createState();
const r1 = placeFurniture(s1, { type: 1, x: 5, z: 5, rot: 0 }, FURN_DEFS, LIM);
ok(r1.ok, '床放置成功');
ok(s1.furniture.size === 1 && r1.change.before === null, '放置后 state 有记录且变更单 before=null');

// 4. 重叠拒绝：同格再放一张床（1×2，z 向占 5,6）
const r2 = placeFurniture(s1, { type: 1, x: 5, z: 6, rot: 0 }, FURN_DEFS, LIM);
ok(!r2.ok && r2.reason === '与家具重叠', '同格重叠被拒绝');
const r2b = placeFurniture(s1, { type: 1, x: 5, z: 7, rot: 0 }, FURN_DEFS, LIM);
ok(r2b.ok, '紧邻不重叠可放（z=7 只占 7,8）');

// 5. 越界拒绝
const r3 = placeFurniture(s1, { type: 3, x: LIM + 1, z: 0, rot: 0 }, FURN_DEFS, LIM);
ok(!r3.ok && r3.reason === '超出地图边界', '越界放置被拒绝');

// 6. 未知类型拒绝
const r4 = placeFurniture(s1, { type: 99, x: 0, z: 0, rot: 0 }, FURN_DEFS, LIM);
ok(!r4.ok && r4.reason === '未知家具', '未知类型被拒绝');

// 7. 旋转：田 2×2 旋转后占位不变仍合法；桌旋转压到别人=拒绝
const s2 = createState();
placeFurniture(s2, { type: 2, x: 0, z: 0, rot: 0 }, FURN_DEFS, LIM); // 桌占 (−1,0)(0,0)
const r5 = rotateFurniture(s2, [...(s2.furniture).keys()][0], FURN_DEFS, LIM);
ok(r5.ok && r5.item.rot === 1, '空地旋转成功');
placeFurniture(s2, { type: 3, x: 2, z: 0, rot: 0 }, FURN_DEFS, LIM); // 椅占 (2,0)
const tableId = [...(s2.furniture).keys()][0];
const r6 = rotateFurniture(s2, tableId, FURN_DEFS, LIM); // 桌 rot1→rot2 占 (−1,0)(0,0) 不变…rot2 与 rot0 同向
ok(r6.ok, '桌 rot2 与 rot0 同占位，旋转合法');
// 造一个旋转后会压椅子的场景：田 2×2 放 (3,0) 占 (2..3, −1..0)，压到椅(2,0)
const s3 = createState();
placeFurniture(s3, { type: 3, x: 2, z: 0, rot: 0 }, FURN_DEFS, LIM);
const r7 = placeFurniture(s3, { type: 6, x: 3, z: 0, rot: 0 }, FURN_DEFS, LIM);
ok(!r7.ok && r7.reason === '与家具重叠', '田 2×2 压到椅子被拒绝');

// 8. 移动：挪到空地成功；挪到别人身上拒绝
const s4 = createState();
placeFurniture(s4, { type: 3, x: 0, z: 0, rot: 0 }, FURN_DEFS, LIM); // 椅A
placeFurniture(s4, { type: 3, x: 3, z: 0, rot: 0 }, FURN_DEFS, LIM); // 椅B
const idA = [...(s4.furniture).keys()][0];
const r8 = moveFurniture(s4, idA, 1, 0, FURN_DEFS, LIM);
ok(r8.ok && r8.item.x === 1, '移动到空地成功');
const r9 = moveFurniture(s4, idA, 3, 0, FURN_DEFS, LIM);
ok(!r9.ok && r9.reason === '与家具重叠', '移动到别人身上被拒绝');
const r9b = moveFurniture(s4, 'nope', 1, 1, FURN_DEFS, LIM);
ok(!r9b.ok && r9b.reason === '家具不存在', '移动不存在的家具被拒绝');

// 9. 复制：新 id、偏移落位；复制到重叠处拒绝
const s5 = createState();
placeFurniture(s5, { type: 3, x: 0, z: 0, rot: 0 }, FURN_DEFS, LIM);
const srcId = [...(s5.furniture).keys()][0];
const r10 = copyFurniture(s5, srcId, 2, 0, FURN_DEFS, LIM);
ok(r10.ok && r10.item.id !== srcId && s5.furniture.size === 2, '复制产生新 id 且数量+1');
const r11 = copyFurniture(s5, srcId, 0, 0, FURN_DEFS, LIM);
ok(!r11.ok && r11.reason === '与家具重叠', '复制到原位（重叠）被拒绝');

// 10. 删除：移除并留变更单
const r12 = deleteFurniture(s5, srcId);
ok(r12.ok && s5.furniture.size === 1 && r12.change.before && r12.change.after === null, '删除成功且变更单完整');
const r12b = deleteFurniture(s5, srcId);
ok(!r12b.ok, '重复删除被拒绝');

// 11. 拾取：指针落在占位格内能选中
const s6 = createState();
placeFurniture(s6, { type: 1, x: 0, z: 0, rot: 0 }, FURN_DEFS, LIM); // 床占 (0,−1)(0,0)
const bedId = [...(s6.furniture).keys()][0];
eq(pickFurnitureAt(s6, 0, 0, 10, FURN_DEFS), bedId, '指针在床中心格拾取成功');
eq(pickFurnitureAt(s6, 0, -10, 10, FURN_DEFS), bedId, '指针在床尾格（z=−1）拾取成功');
eq(pickFurnitureAt(s6, 10, 0, 10, FURN_DEFS), null, '指针在空地拾取为 null');

// 12. 存档清洗：坏数据丢弃、rot 收敛、超量截断
const bad = {
  a: { type: 1, x: 0, z: 0, rot: 7 },            // rot 收敛到 3
  b: { type: 99, x: 0, z: 0 },                    // 未知类型丢弃
  c: { type: 1, x: 0.5, z: 0 },                   // 非整数坐标丢弃
  d: { type: 1, x: LIM + 5, z: 0 },               // 越界丢弃
  e: 'garbage',                                   // 坏结构丢弃
};
const cleaned = sanitizeFurniture(bad, LIM);
ok(Object.keys(cleaned).length === 1 && cleaned.a.rot === 3, '清洗只留合法项且 rot 收敛');
const flood = {};
for (let i = 0; i < 520; i++) flood['k' + i] = { type: 3, x: i % 20 - 10, z: Math.floor(i / 20) - 13, rot: 0 };
ok(Object.keys(sanitizeFurniture(flood, LIM)).length === 500, '超量截断到上限 500');

// 13. 全链路往返：place → serialize → sanitizeBuilding 还原一致
const s7 = createState();
placeFurniture(s7, { type: 2, x: 1, z: 1, rot: 1, meta: 'tag' }, FURN_DEFS, LIM);
const snap = serializeBuilding(s7);
const s8 = sanitizeBuilding(snap, LIM);
eq(s8.furniture.size, 1, '往返后家具数量一致');
const back = [...s8.furniture.values()][0];
ok(back.type === 2 && back.x === 1 && back.z === 1 && back.rot === 1 && back.meta === 'tag', '往返后字段完整');

// 14. 撤销/重做还原：放置→撤销消失→重做回来
const s9 = createState();
const r13 = placeFurniture(s9, { type: 5, x: 0, z: 0, rot: 0 }, FURN_DEFS, LIM);
const h = createHistory();
h.push([r13.change]);
ok(h.undo(s9) && s9.furniture.size === 0, '撤销后家具消失');
ok(h.redo(s9) && s9.furniture.size === 1, '重做后家具回来');
// 移动的撤销还原旧坐标
const id9 = [...(s9.furniture).keys()][0];
const r14 = moveFurniture(s9, id9, 2, 2, FURN_DEFS, LIM);
h.push([r14.change]);
h.undo(s9);
ok(s9.furniture.get(id9).x === 0 && s9.furniture.get(id9).z === 0, '撤销移动还原旧坐标');

console.log(`\n家具模块测试：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
