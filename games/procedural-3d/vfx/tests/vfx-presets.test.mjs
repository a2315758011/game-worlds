/**
 * vfx-presets.test.mjs — 特效预设完整性测试（R1）
 * 运行：node --test vfx/tests/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVfxRuntime } from '../vfx-runtime.mjs';
import { VFX_PRESETS, getPresetNames } from '../vfx-presets.mjs';

const THREE = await import('../../three.module.min.js');

const REQUIRED = ['skill-cast', 'hit-impact', 'monster-spawn', 'monster-death', 'player-hurt', 'heal'];

test('预设清单：至少 6 种，且包含 R1 要求的全部场景', () => {
  const names = getPresetNames();
  assert.ok(names.length >= 6, `应有 ≥6 种预设，实际 ${names.length}`);
  for (const r of REQUIRED) assert.ok(names.includes(r), `缺少预设 ${r}`);
});

test('每个预设结构完整：emitters 非空、字段类型与范围合法', () => {
  for (const [name, p] of Object.entries(VFX_PRESETS)) {
    assert.ok(Array.isArray(p.emitters) && p.emitters.length > 0, `${name} emitters 应非空`);
    assert.equal(typeof p.label, 'string', `${name} 应有 label`);
    for (const em of p.emitters) {
      assert.ok(em.count > 0, `${name} count 应 > 0`);
      assert.ok(Array.isArray(em.speed) && em.speed[0] <= em.speed[1], `${name} speed 范围非法`);
      assert.ok(Array.isArray(em.size) && em.size[0] > 0, `${name} size 非法`);
      assert.ok(Array.isArray(em.life) && em.life[0] > 0, `${name} life 非法`);
      assert.ok(Array.isArray(em.colors) && em.colors.length > 0, `${name} colors 非空`);
      for (const c of em.colors) assert.match(c, /^#[0-9a-fA-F]{6}$/, `${name} 颜色格式 ${c}`);
      assert.ok(['sphere', 'hemisphere', 'fountain', 'ring'].includes(em.shape), `${name} shape ${em.shape} 非法`);
    }
    if (p.ring) {
      assert.ok(p.ring.life > 0 && p.ring.to > p.ring.from, `${name} ring 参数非法`);
      assert.match(p.ring.color, /^#[0-9a-fA-F]{6}$/);
    }
    if (p.flash) {
      assert.ok(p.flash.life > 0 && p.flash.size > 0, `${name} flash 参数非法`);
      assert.match(p.flash.color, /^#[0-9a-fA-F]{6}$/);
    }
  }
});

test('每个预设都能实际触发并产生粒子（high 档）', async () => {
  const rt = await createVfxRuntime({ THREE, presets: VFX_PRESETS, maxParticles: 4000 });
  for (const name of getPresetNames()) {
    rt.clear();
    const h = rt.spawn(name, { position: [0, 0, 0], seed: 99 });
    assert.ok(h, `${name} 应 spawn 成功`);
    const s = rt.getStats();
    assert.ok(s.activeParticles > 0, `${name} 应产生粒子`);
  }
  rt.dispose();
});

test('强度参数：intensity 缩放粒子数量', async () => {
  const rt = await createVfxRuntime({ THREE, presets: VFX_PRESETS, maxParticles: 4000 });
  rt.spawn('level-up', { position: [0, 0, 0], seed: 1, intensity: 1 });
  const full = rt.getStats().activeParticles;
  rt.clear();
  rt.spawn('level-up', { position: [0, 0, 0], seed: 1, intensity: 0.5 });
  const half = rt.getStats().activeParticles;
  assert.ok(half > 0 && half < full, `intensity=0.5 粒子数 ${half} 应介于 0 与 ${full} 之间`);
  rt.dispose();
});
