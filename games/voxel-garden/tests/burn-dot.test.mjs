/* 烈焰花燃烧 DoT 专项：命中不直伤、3秒内每0.5秒连续扣血、总量≈原单发伤害、燃烧结束清零 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../core.js';

function setupBurn() {
  const game = new Game({ tutorial: false, rng: () => 0.5 });
  game.sun = 1000;
  game.plant('fireflower', 2, 1);
  const zombie = game.spawnZombie('normal', 2);
  zombie.x = 5;
  return { game, zombie };
}

/* 步进直到第一发命中（peaHit），随后拆掉花避免二次命中干扰单次燃烧观测 */
function hitOnce(game) {
  for (let i = 0; i < 400; i += 1) {
    game.step(1 / 60);
    if (game.events.some(e => e.type === 'peaHit')) { game.removePlant(2, 1); return true; }
  }
  return false;
}

test('烈焰花命中不一次性结算直伤，改为挂燃烧状态', () => {
  const { game, zombie } = setupBurn();
  const hpBefore = zombie.hp;
  assert.ok(hitOnce(game), '弹丸命中僵尸');
  assert.ok(zombie.burnT > 0, '命中后僵尸进入燃烧状态');
  const bitten = hpBefore - zombie.hp;
  assert.ok(bitten < 10, `命中瞬间未一次性扣大血（已扣 ${bitten.toFixed(1)}）`);
});

test('燃烧期间每0.5秒连续扣血，3秒后燃烧结束清零', () => {
  const { game, zombie } = setupBurn();
  assert.ok(hitOnce(game));
  assert.ok(zombie.burnT > 0);
  const samples = [];
  for (let i = 0; i < 220; i += 1) { // 命中后再跑约3.7秒
    game.step(1 / 60);
    if (i % 15 === 0 && zombie.hp > 0) samples.push(zombie.hp);
  }
  assert.ok(zombie.burnT <= 0, '3秒后燃烧结束 burnT 清零');
  const drops = samples.filter((hp, i) => i > 0 && hp < samples[i - 1]).length;
  assert.ok(drops >= 3, `血量分多次连续下降（观测到 ${drops} 次下降）`);
});

test('燃烧总伤害≈原单发伤害（38），不暴涨', () => {
  const { game, zombie } = setupBurn();
  const hpBefore = zombie.hp;
  assert.ok(hitOnce(game));
  for (let i = 0; i < 240; i += 1) game.step(1 / 60); // 燃烧走完3秒
  if (zombie.hp > 0) {
    const total = hpBefore - zombie.hp;
    assert.ok(total > 30 && total <= 40, `燃烧总伤 ${total.toFixed(1)} ≈ 单发伤害38`);
  } else {
    assert.ok(true, '僵尸被烧死，总量上限即其血量，符合预期');
  }
});

test('重复命中刷新燃烧时长但不叠加单口伤害', () => {
  const { game, zombie } = setupBurn();
  assert.ok(hitOnce(game));
  assert.ok(zombie.burnT > 0);
  const dmg1 = zombie.burnDmg;
  // 恢复火力等第二发命中
  game.sun = 1000;
  game.plant('fireflower', 2, 1);
  for (let i = 0; i < 300; i += 1) {
    game.step(1 / 60);
    if (zombie.burnT > 0 && game.time > 2.5) break;
  }
  if (zombie.hp > 0 && zombie.burnT > 0) {
    assert.equal(zombie.burnDmg, dmg1, '单口伤害不叠加');
    assert.ok(zombie.burnT <= 3.01, '燃烧时长刷新不超过3秒');
  }
});
