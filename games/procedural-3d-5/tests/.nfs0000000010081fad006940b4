// 生成质量测试（procedural-gen 技能）：确定性、出生点安全、分布与边界
import assert from 'node:assert';
import { fakeCtx } from './stub.mjs';
import { heightAt, initWorld, getNodes, WORLD_SIZE, RES_TYPES } from '../js/world.js';

let n = 0;
const ok = () => { n++; };

// 确定性：纯函数同输入同输出（扫 400 个采样点，两遍一致）
let same = true;
for (let i = 0; i < 400; i++) {
  const x = (i * 7.3) % 100 - 50, z = (i * 11.7) % 100 - 50;
  if (heightAt(x, z) !== heightAt(x, z)) same = false;
}
assert.ok(same); ok();

// 高度有界：地形起伏在 ±8 内，不会出现天墙
let bounded = true;
for (let x = -100; x <= 100; x += 10) for (let z = -100; z <= 100; z += 10) {
  if (Math.abs(heightAt(x, z)) > 8) bounded = false;
}
assert.ok(bounded); ok();

// 出生点安全：半径5内不能有资源节点（出生不被树卡住）
const ctx = fakeCtx();
ctx.state = { inv: {}, hp: 100, hunger: 100, equip: {}, time: 0.25, quests: [], flags: {} };
initWorld(ctx);
const nodes = getNodes();
const unsafe = nodes.filter(nd => Math.hypot(nd.mesh.position.x, nd.mesh.position.z) < 5);
assert.equal(unsafe.length, 0); ok();

// 数量与类型：与 COUNTS 一致
const byType = {};
for (const nd of nodes) byType[nd.type] = (byType[nd.type] || 0) + 1;
assert.equal(byType.tree, 30); ok();
assert.equal(byType.rock, 20); ok();
assert.equal(byType.grass, 20); ok();
assert.equal(byType.berry, 12); ok();

// 边界：所有节点都在世界范围内，且类型合法
let inBounds = true;
for (const nd of nodes) {
  if (Math.abs(nd.mesh.position.x) > WORLD_SIZE / 2 - 2 || Math.abs(nd.mesh.position.z) > WORLD_SIZE / 2 - 2) inBounds = false;
  if (!RES_TYPES[nd.type]) inBounds = false;
}
assert.ok(inBounds); ok();

console.log(`gen-sweep.test.mjs: ${n} 断言全部通过`);
