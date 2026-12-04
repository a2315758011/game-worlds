/**
 * vfx-runtime.test.mjs — VFX 运行时 Node 自动化测试（R1）
 * 运行：node --test vfx/tests/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVfxRuntime } from '../vfx-runtime.mjs';
import { VFX_PRESETS, getPresetNames } from '../vfx-presets.mjs';

const THREE = await import('../../three.module.min.js');

function makeRuntime(over = {}) {
  return createVfxRuntime({ THREE, presets: VFX_PRESETS, ...over });
}

test('效果触发：spawn 产生粒子与活跃效果，update 后回收', async () => {
  const rt = await makeRuntime({ maxParticles: 200 });
  const h = rt.spawn('hit-impact', { position: [0, 0, 0], seed: 7 });
  assert.ok(h, 'spawn 应返回句柄');
  let s = rt.getStats();
  assert.ok(s.activeParticles > 0, '应有活跃粒子');
  assert.equal(s.activeEffects, 1);
  // 推进足够时间，效果应结束并回收
  for (let i = 0; i < 200; i++) rt.update(1 / 60);
  s = rt.getStats();
  assert.equal(s.activeEffects, 0, '效果应结束');
  assert.equal(s.activeParticles, 0, '粒子应全部回收');
  assert.ok(!h.alive(), '句柄应报告已结束');
  rt.dispose();
});

test('池硬上限：粒子数永不突破上限，溢出被丢弃并计数', async () => {
  const rt = await makeRuntime({ maxParticles: 10, maxEffects: 8 });
  rt.spawn('monster-death', { position: [0, 0, 0], seed: 1 }); // high 档 50 粒
  const s = rt.getStats();
  assert.ok(s.activeParticles <= 10, `活跃粒子 ${s.activeParticles} 应 ≤ 硬上限 10`);
  assert.ok(s.droppedParticles > 0, '应有溢出丢弃计数');
  rt.dispose();
});

test('效果数上限：超过 maxEffects 的 spawn 返回 null', async () => {
  const rt = await makeRuntime({ maxParticles: 500, maxEffects: 1 });
  const h1 = rt.spawn('heal', { position: [0, 0, 0], seed: 1 });
  const h2 = rt.spawn('heal', { position: [1, 0, 1], seed: 2 });
  assert.ok(h1, '第一个应成功');
  assert.equal(h2, null, '第二个应被拒绝');
  assert.equal(rt.getStats().droppedEffects, 1);
  rt.dispose();
});

test('对象复用：效果结束后再次 spawn 不泄漏，池槽位复用', async () => {
  const rt = await makeRuntime({ maxParticles: 100 });
  for (let round = 0; round < 5; round++) {
    rt.spawn('hit-impact', { position: [0, 0, 0], seed: round + 1 });
    for (let i = 0; i < 120; i++) rt.update(1 / 60);
    const s = rt.getStats();
    assert.equal(s.activeParticles, 0, `第 ${round + 1} 轮结束后应清零`);
    assert.equal(s.activeEffects, 0);
  }
  rt.dispose();
});

test('重复 dispose 安全；dispose 后 spawn/update 抛错', async () => {
  const rt = await makeRuntime({ maxParticles: 50 });
  rt.spawn('heal', { position: [0, 0, 0], seed: 3 });
  rt.dispose();
  rt.dispose(); // 第二次不抛
  assert.throws(() => rt.spawn('heal', { position: [0, 0, 0] }), /VFX_RUNTIME_DISPOSED/);
  assert.throws(() => rt.update(0.016), /VFX_RUNTIME_DISPOSED/);
});

test('质量降级：low 档粒子数明显少于 high 档；非法档位抛错', async () => {
  const rt = await makeRuntime({ maxParticles: 5000 });
  rt.spawn('level-up', { position: [0, 0, 0], seed: 42 });
  const highCount = rt.getStats().activeParticles;
  rt.clear();
  rt.setQuality('low');
  rt.spawn('level-up', { position: [0, 0, 0], seed: 42 });
  const lowCount = rt.getStats().activeParticles;
  assert.ok(lowCount > 0, 'low 档仍应有粒子');
  assert.ok(lowCount < highCount, `low(${lowCount}) 应 < high(${highCount})`);
  assert.throws(() => rt.setQuality('ultra'), /VFX_INVALID_QUALITY/);
  rt.dispose();
});

test('seed 确定性：同 seed 两次 spawn 初始状态逐位一致，异 seed 不同', async () => {
  const rt = await makeRuntime({ maxParticles: 500 });
  rt.spawn('skill-cast', { position: [1, 2, 3], seed: 1234 });
  const snapA = rt.snapshotParticles();
  rt.clear();
  rt.spawn('skill-cast', { position: [1, 2, 3], seed: 1234 });
  const snapB = rt.snapshotParticles();
  rt.clear();
  rt.spawn('skill-cast', { position: [1, 2, 3], seed: 5678 });
  const snapC = rt.snapshotParticles();
  assert.equal(snapA.length, snapB.length);
  assert.deepEqual(snapA, snapB, '同 seed 快照应完全一致');
  assert.notDeepEqual(snapA, snapC, '异 seed 快照应不同');
  rt.dispose();
});

test('异常输入：未知预设、非法坐标抛错；非有限/负 dt 安全处理', async () => {
  const rt = await makeRuntime({ maxParticles: 100 });
  assert.throws(() => rt.spawn('no-such-preset', { position: [0, 0, 0] }), /VFX_UNKNOWN_PRESET/);
  assert.throws(() => rt.spawn('heal', { position: [NaN, 0, 0] }), /VFX_INVALID_POSITION/);
  assert.throws(() => rt.spawn('heal', { position: [0, 0] }), /VFX_INVALID_POSITION/);
  assert.throws(() => rt.spawn('heal', { position: 'origin' }), /VFX_INVALID_POSITION/);
  assert.doesNotThrow(() => rt.update(NaN), 'NaN dt 应按 0 处理');
  assert.doesNotThrow(() => rt.update(-1), '负 dt 应按 0 处理');
  rt.dispose();
});

test('clear：立即清空粒子、效果与附件', async () => {
  const rt = await makeRuntime({ maxParticles: 300 });
  rt.spawn('skill-cast', { position: [0, 0, 0], seed: 9 });
  rt.spawn('hit-impact', { position: [2, 0, 2], seed: 10 });
  rt.clear();
  const s = rt.getStats();
  assert.equal(s.activeParticles, 0);
  assert.equal(s.activeEffects, 0);
  assert.equal(s.ringsActive, 0);
  rt.dispose();
});

test('setQuality 降档回收：活跃粒子立即收缩到新上限内', async () => {
  const rt = await makeRuntime({ maxParticles: 2000, quality: 'high' });
  rt.spawn('level-up', { position: [0, 0, 0], seed: 5 });
  assert.ok(rt.getStats().activeParticles > 0);
  rt.setQuality('low');
  const s = rt.getStats();
  assert.ok(s.activeParticles <= s.cap, `降档后 ${s.activeParticles} 应 ≤ ${s.cap}`);
  rt.dispose();
});

test('无定时器/RAF 泄漏：仅 update 驱动，停止 update 状态不再变化', async () => {
  const rt = await makeRuntime({ maxParticles: 100 });
  rt.spawn('hit-impact', { position: [0, 0, 0], seed: 11 });
  const before = JSON.stringify(rt.getStats());
  await new Promise(r => setTimeout(r, 120)); // 不调 update，状态应冻结
  assert.equal(JSON.stringify(rt.getStats()), before, '无 update 时状态不应自行变化');
  rt.dispose();
});

test('粒子物理：重力与阻尼使粒子收敛，位置有限', async () => {
  const rt = await makeRuntime({ maxParticles: 200 });
  rt.spawn('monster-death', { position: [0, 0, 0], seed: 21 });
  for (let i = 0; i < 30; i++) rt.update(1 / 60);
  for (const p of rt.snapshotParticles()) {
    for (const v of p) assert.ok(Number.isFinite(v), '粒子状态应全部有限');
  }
  rt.dispose();
});
