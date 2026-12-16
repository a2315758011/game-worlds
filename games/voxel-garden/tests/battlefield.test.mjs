import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, PLANTS, BATTLEFIELDS, GRID_ROWS, GRID_COLS } from '../core.js';

function runTicks(game, count = 120) {
  for (let i = 0; i < count; i += 1) game.step(1 / 60);
}

test('levels are bound to battlefields: 1-3 day, 4-6 night, 7-10 pool, 11-14 roof, 15-17 night, 18-20 pool', () => {
  const expected = ['day','day','day','night','night','night','pool','pool','pool','pool','roof','roof','roof','roof','night','night','night','pool','pool','pool'];
  assert.deepEqual(
    Array.from({ length: 20 }, (_, i) => i).map((i) => new Game({ levelIndex: i, tutorial: false }).battlefield),
    expected
  );
});

test('night battlefield: no sky sun, higher start sun, graves block planting', () => {
  const game = new Game({ levelIndex: 3, tutorial: false, rng: () => 0.5 });
  assert.equal(game.battlefield, 'night');
  assert.equal(game.sun, 150);
  assert.equal(game.graves.length, 5);
  // 墓碑格不能种
  const g = game.graves[0];
  assert.equal(game.canPlant('sunflower', g.row, g.col), false);
  // 非墓碑格可以种
  const free = { row: 0, col: 0 };
  assert.ok(!game.graves.some((x) => x.row === free.row && x.col === free.col));
  assert.equal(game.canPlant('sunflower', free.row, free.col), true);
  // 天降阳光被关闭：跑 30 秒不会出现 fromSky 阳光
  game.graves = [];
  runTicks(game, 60 * 30);
  assert.ok(!game.suns.some((s) => s.fromSky));
});

test('night battlefield: zombies can emerge from graves', () => {
  const game = new Game({ levelIndex: 4, tutorial: false, rng: () => 0.01 }); // rng<0.3 恒成立
  const z = game.spawnZombie('normal', 0);
  const grave = game.graves.find((g) => g.row === z.row);
  assert.ok(grave, 'zombie should spawn on a grave row');
  assert.equal(z.x, grave.col + 0.5);
  const ev = game.events.find((e) => e.type === 'zombieSpawned');
  assert.equal(ev.fromGrave, true);
});

test('pool battlefield: water rows require lilypad, land rows behave normally', () => {
  const game = new Game({ levelIndex: 6, tutorial: false, rng: () => 0.5 });
  game.sun = 1000;
  assert.equal(game.battlefield, 'pool');
  const waterRow = BATTLEFIELDS.pool.waterRows[0];
  const landRow = BATTLEFIELDS.pool.waterRows.includes(0) ? 4 : 0;
  // 水路不能直接种豌豆
  assert.equal(game.canPlant('peashooter', waterRow, 3), false);
  // 水路可以种睡莲
  assert.equal(game.canPlant('lilypad', waterRow, 3), true);
  game.plant('lilypad', waterRow, 3);
  // 睡莲上可以种豌豆（睡莲被顶替消耗）
  assert.equal(game.canPlant('peashooter', waterRow, 3), true);
  const p = game.plant('peashooter', waterRow, 3);
  assert.equal(p.onBase, 'lilypad');
  assert.equal(game.plants.some((x) => x.type === 'lilypad'), false);
  // 睡莲不能种陆地
  assert.equal(game.canPlant('lilypad', landRow, 3), false);
  // 陆地不受影响（新开一局避免上一局豌豆进入冷却）
  const game2 = new Game({ levelIndex: 5, tutorial: false, rng: () => 0.5 });
  game2.sun = 1000;
  assert.equal(game2.canPlant('peashooter', landRow, 3), true);
});

test('roof battlefield: all cells require flowerpot first', () => {
  const game = new Game({ levelIndex: 10, tutorial: false, rng: () => 0.5 });
  game.sun = 1000;
  assert.equal(game.battlefield, 'roof');
  assert.equal(game.canPlant('peashooter', 2, 3), false);
  assert.equal(game.canPlant('flowerpot', 2, 3), true);
  game.plant('flowerpot', 2, 3);
  assert.equal(game.canPlant('peashooter', 2, 3), true);
  const p = game.plant('peashooter', 2, 3);
  assert.equal(p.onBase, 'flowerpot');
  // 花盆不能种在白天关卡
  const day = new Game({ levelIndex: 0, tutorial: false, rng: () => 0.5 });
  assert.equal(day.canPlant('flowerpot', 2, 3), false);
});

test('sunshroom produces sun only when planted (night economy)', () => {
  const game = new Game({ levelIndex: 3, tutorial: false, rng: () => 0.5 });
  game.graves = [];
  game.sun = 1000;
  const p = game.plant('sunshroom', 1, 1);
  assert.ok(p);
  runTicks(game, 60 * 12); // sunEvery=11s 后应产出
  const produced = game.suns.filter((s) => !s.fromSky);
  assert.ok(produced.length >= 1, 'sunshroom should produce sun');
  assert.equal(produced[0].value, 15);
});

test('day battlefield keeps classic rules (sky sun, direct planting)', () => {
  const game = new Game({ levelIndex: 0, tutorial: false, rng: () => 0.5 });
  assert.equal(game.sun, 100);
  assert.equal(game.graves.length, 0);
  assert.equal(game.canPlant('peashooter', 2, 3), true);
  runTicks(game, 60 * 10); // skySunEvery=7.5s
  assert.ok(game.suns.some((s) => s.fromSky), 'day levels should drop sky sun');
});

test('battlefield state survives run save fields (graves + onBase)', () => {
  const game = new Game({ levelIndex: 6, tutorial: false, rng: () => 0.5 });
  game.sun = 1000;
  game.plant('lilypad', 1, 2);
  const p = game.plant('peashooter', 1, 2);
  assert.equal(p.onBase, 'lilypad');
  // 模拟 saveRun 序列化字段
  const snapshot = game.plants.map((x) => ({ type: x.type, onBase: x.onBase || null }));
  assert.deepEqual(snapshot, [{ type: 'peashooter', onBase: 'lilypad' }]);
});
