// 万人围城 · 性能压测（独立进程，避免其他测试的堆垃圾干扰计时）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, MAX_ENEMIES } from '../js/logic.js';

test('性能预算：1万敌人单帧逻辑 < 8ms（沙箱参考值）', () => {
  const g = createGame({ seed: 19 });
  g.reset();
  g.S.god = true; // 压力测试免死
  // 直接铺满 1 万敌人
  let placed = 0;
  for (let k = 0; k < 12000 && placed < 10000; k++) {
    const a = (k * 0.618) % (Math.PI * 2), r = 60 + (k % 900);
    if (g.spawnEnemy(k % 4, g.P.x + Math.cos(a) * r, g.P.y + Math.sin(a) * r, 1) >= 0) placed++;
  }
  assert.ok(placed >= 9900, `应能铺下1万敌人，实际 ${placed}`);
  // 预热 + 计时 10 帧
  for (let f = 0; f < 5; f++) g.update(1 / 60);
  let worst = 0;
  for (let f = 0; f < 10; f++) {
    g.update(1 / 60);
    worst = Math.max(worst, g.S.lastLogicMs);
  }
  assert.ok(worst < 8, `单帧逻辑耗时 ${worst.toFixed(2)}ms 超预算`);
});

test('极限模式：目标数量随时间逼近万级', () => {
  const g = createGame({ seed: 23, extreme: true });
  g.reset();
  g.S.god = true;
  for (let f = 0; f < 150 * 60; f += 3) g.update(3 / 60);
  assert.ok(g.counts.enemies > 5000, `150秒后同屏应过5千，实际 ${g.counts.enemies}`);
});
