import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, PLANTS, PLANT_UNLOCK_LEVEL, PLANT_DESC, upgradeStats } from '../core.js';

function runTicks(game, count) {
  game.win = () => {}; // 屏蔽胜利判定：清场后波次走完会提前判胜，冻结植物步进
  for (let i = 0; i < count; i += 1) {
    game.zombies.length = 0; // 清场：防止僵尸啃掉金盏花干扰产出计时
    game.step(1 / 60);
  }
}

test('金盏花定义：75阳光成本，产金币字段替代产阳光字段', () => {
  assert.equal(PLANTS.marigold.cost, 75);
  assert.equal(PLANTS.marigold.hp, 300);
  assert.equal(PLANTS.marigold.coinEvery, 60);
  assert.equal(PLANTS.marigold.firstCoin, 30);
  assert.equal(PLANTS.marigold.coinValue, 1);
  assert.equal(PLANTS.marigold.sunEvery, undefined);
  assert.equal(PLANTS.marigold.sunValue, undefined);
  assert.match(PLANT_DESC.marigold, /金币/);
  assert.doesNotMatch(PLANT_DESC.marigold, /阳光/);
});

test('金盏花第18关解锁，卡牌在第17关（levelIndex 16）最后一只僵尸死后掉落', () => {
  assert.equal(PLANT_UNLOCK_LEVEL.marigold, 18);
  const g = new Game({ tutorial: false, levelIndex: 16, unlockedLevel: 17 });
  assert.deepEqual(g.pendingUnlockTypes(), ['marigold']);
  const g16 = new Game({ tutorial: false, levelIndex: 15, unlockedLevel: 16 });
  assert.deepEqual(g16.pendingUnlockTypes(), []);
});

test('金盏花不产阳光：长时间运行不产生任何阳光事件', () => {
  const g = new Game({ tutorial: false, levelIndex: 3, rng: () => 0.5 }); // 夜晚战场：天不掉阳光，排除天降干扰
  g.sun = 1000;
  g.plant('marigold', 1, 1);
  runTicks(g, 60 * 70); // 70秒
  const sunEvents = g.events.filter(e => e.type === 'sunSpawned');
  assert.equal(sunEvents.length, 0);
  assert.equal(g.suns.length, 0);
});

test('金盏花约30秒产首枚金币，之后约60秒一枚，事件带行/列/枚数', () => {
  const g = new Game({ tutorial: false, rng: () => 0.5 });
  g.sun = 1000;
  g.plant('marigold', 2, 3);
  runTicks(g, 60 * 29); // 29秒：还没到首枚
  assert.equal(g.events.filter(e => e.type === 'coinDrop').length, 0);
  runTicks(g, 60 * 3); // 再跑3秒：首枚已产出（30秒节点）
  const drops = g.events.filter(e => e.type === 'coinDrop');
  assert.equal(drops.length, 1);
  assert.equal(drops[0].row, 2);
  assert.equal(drops[0].col, 3);
  assert.equal(drops[0].coins, 1);
  runTicks(g, 60 * 55); // 55秒内不应再产（下一枚在60秒间隔即t=90）
  assert.equal(g.events.filter(e => e.type === 'coinDrop').length, 1);
  runTicks(g, 60 * 4); // 越过60秒间隔
  assert.equal(g.events.filter(e => e.type === 'coinDrop').length, 2);
});

test('金盏花加点成长：间隔递减、双产概率递增，Lv30间隔减半', () => {
  assert.equal(upgradeStats('marigold', 1).coinEvery, 60);
  assert.equal(upgradeStats('marigold', 1).coinDoubleProb, 0);
  assert.equal(upgradeStats('marigold', 10).coinEvery, 54);
  assert.equal(upgradeStats('marigold', 10).coinDoubleProb, 10);
  assert.equal(upgradeStats('marigold', 20).coinEvery, 48);
  assert.equal(upgradeStats('marigold', 20).coinDoubleProb, 20);
  assert.equal(upgradeStats('marigold', 30).coinEvery, 30); // 质变：60秒间隔减半
  const g = new Game({ tutorial: false, rng: () => 0.5, upgrades: { marigold: 30 } });
  const def = g.plantDef('marigold');
  assert.equal(def.coinEvery, 30);
  assert.equal(def.coinDoubleProb, 20);
});

test('加点Lv10+时按概率可产2金币（rng=0.05落在10%双产区间）', () => {
  const g = new Game({ tutorial: false, rng: () => 0.05, upgrades: { marigold: 10 } });
  g.sun = 1000;
  g.plant('marigold', 0, 0);
  runTicks(g, 60 * 31);
  const drops = g.events.filter(e => e.type === 'coinDrop');
  assert.equal(drops.length, 1);
  assert.equal(drops[0].coins, 2);
});

test('老档兼容：无加点档时金盏花按基础数值产金币', () => {
  const g = new Game({ tutorial: false, rng: () => 0.5 });
  const def = g.plantDef('marigold');
  assert.equal(def.coinEvery, 60);
  assert.equal(def.firstCoin, 30);
  assert.equal(def.coinDoubleProb, undefined); // Lv1无双产
});
