// 手感层测试：trauma 震屏分档、命中顿帧窗口、衰减归零
import assert from 'node:assert';
import { fakeCtx } from './stub.mjs';
import { initPlayer, updatePlayer, juice, getTimeScale, getTrauma } from '../js/player.js';

let n = 0;
const ok = () => { n++; };

const ctx = fakeCtx();
ctx.state = { inv: {}, hp: 100, hunger: 100, equip: {}, time: 0.25, quests: [], flags: {} };
initPlayer(ctx);

// 分档叠加，封顶 1
juice('medium'); assert.ok(Math.abs(getTrauma() - 0.4) < 1e-9); ok();
juice('medium'); assert.ok(Math.abs(getTrauma() - 0.8) < 1e-9); ok();
juice('large'); assert.equal(getTrauma(), 1); ok(); // 0.8+0.8 封顶

// 顿帧：medium 0.05s 内时间缩放 0.05，large 0.12s 后恢复 1
assert.equal(getTimeScale(), 0.05); ok();
await new Promise(r => setTimeout(r, 150));
assert.equal(getTimeScale(), 1); ok();

// 震屏随帧衰减归零（trauma² 偏移，衰减 1.2/s）
for (let i = 0; i < 10; i++) updatePlayer(0.1);
assert.equal(getTrauma(), 0); ok();
// 衰减后相机仍在合理范围（不漂移）
assert.ok(Math.abs(ctx.camera.position.x) < 50 && Math.abs(ctx.camera.position.y) < 50); ok();

// small 档无顿帧，只有轻震
juice('small');
assert.equal(getTimeScale(), 1); ok();
assert.ok(getTrauma() > 0 && getTrauma() <= 0.2); ok();

console.log(`juice.test.mjs: ${n} 断言全部通过`);
