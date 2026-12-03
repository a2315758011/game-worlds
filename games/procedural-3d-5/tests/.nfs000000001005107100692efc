// AI 迟滞测试：反应延迟、进追/放弃双阈值防抖
import assert from 'node:assert';
import { fakeCtx } from './stub.mjs';
import { initAI } from '../js/ai.js';

let n = 0;
const ok = () => { n++; };

const ctx = fakeCtx();
ctx.state = { inv: {}, hp: 100, hunger: 100, equip: {}, time: 0.7, quests: [], flags: {} }; // 夜晚
ctx.playerPos = () => ({ x: 0, y: 0, z: 0 });
initAI(ctx);

// 先刷出一只怪
ctx._aiTick(0.1);
assert.ok(ctx._aiMonsters.length >= 1); ok();
const m = ctx._aiMonsters[0];

// 距离29（<CHASE_R=30）：首次发现要延迟0.3秒才追
m.mesh.position.x = 29; m.mesh.position.z = 0; m.chasing = false; m.alert = undefined;
ctx._aiTick(0.1);
assert.ok(!m.chasing); ok(); // 0.1s < 0.3s，还在反应
ctx._aiTick(0.1); ctx._aiTick(0.1); ctx._aiTick(0.1);
assert.ok(m.chasing); ok(); // 累计0.4s，开始追

// 距离35（CHASE_R与GIVEUP_R之间）：追击中不放弃（迟滞），脱追后也不进追（防抖）
m.mesh.position.x = 35;
ctx._aiTick(0.1);
assert.ok(m.chasing); ok(); // 35 < GIVEUP_R=42，继续追
m.chasing = false; m.alert = undefined;
for (let i = 0; i < 10; i++) ctx._aiTick(0.1);
assert.ok(!m.chasing); ok(); // 35 > CHASE_R=30，不进追

// 距离45（>GIVEUP_R）：放弃追击
m.chasing = true; m.alert = undefined;
m.mesh.position.x = 45;
ctx._aiTick(0.1);
assert.ok(!m.chasing); ok();

// 白天不追
ctx.state.time = 0.25;
m.chasing = false; m.alert = undefined;
m.mesh.position.x = 10;
for (let i = 0; i < 6; i++) ctx._aiTick(0.1);
assert.ok(!m.chasing); ok();

console.log(`ai-hysteresis.test.mjs: ${n} 断言全部通过`);
