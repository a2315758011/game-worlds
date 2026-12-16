/* 成长体系专项自检：属性点结算 / 加点数值 / 难度修正 / 加点实战 / 老档迁移
 * 运行：node tests/growth-points.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, LEVELS, PLANTS, DIFFICULTIES, pointsForWin, POINT_MILESTONES, REPEAT_CLEAR_POINTS, FINAL_BOSS_REPEAT_POINTS, REWARDED_GROWTH_MULTIPLIER, upgradeStats, UPGRADE_MAX } from '../core.js';
import { SaveStore, SAVE_VERSION } from '../save-resource.js';

/* ---------- 内存版 localStorage（老档迁移测试用） ---------- */
function mockStorage() {
  const map = new Map();
  return {
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  };
}

test('属性点结算：第1-3关教程关不发点', () => {
  for (const i of [0, 1, 2]) {
    assert.equal(pointsForWin(i, 'normal', false), 0, `第${i + 1}关首通应为0点`);
    assert.equal(pointsForWin(i, 'hard', false), 0);
    assert.equal(pointsForWin(i, 'nightmare', false), 0);
  }
});

test('属性点结算：首通按难度发点，重复通关持续给少量成长资源', () => {
  assert.equal(pointsForWin(3, 'normal', false), 1);
  assert.equal(pointsForWin(3, 'hard', false), 2);
  assert.equal(pointsForWin(8, 'nightmare', false), 3);
  assert.deepEqual(REPEAT_CLEAR_POINTS, { normal: 1, hard: 1, nightmare: 2 });
  assert.equal(pointsForWin(3, 'normal', true), 1);
  assert.equal(pointsForWin(8, 'hard', true), 1);
  assert.equal(pointsForWin(8, 'nightmare', true), 2);
});

test('属性点结算：最终Boss首通按难度结算，重复挑战给更高奖励', () => {
  const bossIndex = LEVELS.length - 1;
  assert.equal(bossIndex, 19);
  assert.equal(pointsForWin(bossIndex, 'normal', false), 1);
  assert.deepEqual(FINAL_BOSS_REPEAT_POINTS, { normal: 2, hard: 3, nightmare: 4 });
  assert.equal(pointsForWin(bossIndex, 'normal', true), 2);
  assert.equal(pointsForWin(bossIndex, 'hard', true), 3);
  assert.equal(pointsForWin(bossIndex, 'nightmare', true), 4);
});

test('广告只提供双倍成长资源，不改变无广告基础奖励', () => {
  assert.equal(REWARDED_GROWTH_MULTIPLIER, 2);
  assert.equal(pointsForWin(3, 'normal', false), 1);
  assert.equal(pointsForWin(3, 'normal', false, 2), 2);
  assert.equal(pointsForWin(19, 'nightmare', true, 2), 8);
  assert.equal(pointsForWin(3, 'normal', false, 99), 2); // 上限锁定2倍
});

test('属性点结算：里程碑数值', () => {
  assert.deepEqual(POINT_MILESTONES, { normal: 5, hard: 10, nightmare: 15 });
});

test('难度表：三档修正系数与设计一致', () => {
  assert.deepEqual(DIFFICULTIES.normal, { name: '普通', hpMul: 1, speedMul: 1, biteMul: 1, waveBreakDelta: 0, densityMul: 1, skySunDelta: 0, points: 1 });
  assert.equal(DIFFICULTIES.hard.hpMul, 1.4);
  assert.equal(DIFFICULTIES.hard.speedMul, 1.15);
  assert.equal(DIFFICULTIES.hard.waveBreakDelta, -3);
  assert.equal(DIFFICULTIES.nightmare.hpMul, 1.8);
  assert.equal(DIFFICULTIES.nightmare.speedMul, 1.25);
  assert.equal(DIFFICULTIES.nightmare.densityMul, 1.25);
  assert.equal(DIFFICULTIES.nightmare.skySunDelta, 2);
});

test('加点数值：豌豆射手满级仍保留概率型连射，不出现稳定四连发', () => {
  assert.equal(upgradeStats('peashooter', 1).doubleProb, 0);
  const u3 = upgradeStats('peashooter', 3);
  assert.equal(u3.doubleProb, 10);
  assert.equal(u3.secondDmgPct, 20);
  const u10 = upgradeStats('peashooter', 10);
  assert.equal(u10.doubleProb, 40);
  assert.equal(u10.secondDmgPct, 45);
  const u20 = upgradeStats('peashooter', 20);
  assert.equal(u20.secondDmgPct, 55);
  assert.ok(u20.tripleProb > 0 && u20.tripleProb < 20);
  const u30 = upgradeStats('peashooter', 30);
  assert.equal(u30.doubleProb, 60);
  assert.equal(u30.tripleProb, 18);
  assert.equal(u30.quad, false);
});

test('加点数值：射手伤害每级+1%，满级+29%', () => {
  assert.ok(Math.abs(upgradeStats('peashooter', 1).damageMul - 1) < 1e-9);
  assert.ok(Math.abs(upgradeStats('peashooter', 11).damageMul - 1.10) < 1e-9);
  assert.ok(Math.abs(upgradeStats('peashooter', 30).damageMul - 1.29) < 1e-9);
});

test('加点数值：向日葵、坚果成长保持温和且有上限', () => {
  assert.ok(Math.abs(upgradeStats('sunflower', 30).sunEvery - 7.2) < 1e-9);
  assert.equal(upgradeStats('sunflower', 10).sunValue, 30);
  assert.equal(upgradeStats('sunflower', 30).doubleSunProb, 25);
  assert.equal(upgradeStats('wallnut', 3).regenPct, 2);
  assert.equal(upgradeStats('wallnut', 10).regenPct, 5);
  assert.equal(upgradeStats('wallnut', 2).regenPct, 1);
  assert.equal(upgradeStats('wallnut', 30).hpMul, 1.5);
  assert.equal(upgradeStats('wallnut', 20).glueSlow, 15);
  assert.equal(upgradeStats('wallnut', 30).reflect, 8);
});

test('加点数值：大嘴花Lv20才吞橄榄球、Lv30才吞巨人；土豆雷Lv30留雷概率40%', () => {
  assert.equal(upgradeStats('chomper', 19).eatFootball, false);
  assert.equal(upgradeStats('chomper', 20).eatFootball, true);
  assert.equal(upgradeStats('chomper', 29).eatGiant, false);
  assert.equal(upgradeStats('chomper', 30).eatGiant, true);
  assert.equal(upgradeStats('potatomine', 30).leaveMineProb, 40);
});

test('难度修正：困难僵尸血量×1.4、移速×1.15', () => {
  const base = new Game({ tutorial: false, rng: () => 0.5 });
  const hard = new Game({ tutorial: false, difficulty: 'hard', rng: () => 0.5 });
  const zb = hard.spawnZombie('normal', 2);
  const zz = base.spawnZombie('normal', 2);
  assert.equal(zb.hp, Math.round(zz.hp * 1.4));
  assert.ok(Math.abs(zb.speed - zz.speed * 1.15) < 1e-9);
});

test('难度修正：噩梦波间喘息压缩与天降阳光间隔+2秒', () => {
  const nm = new Game({ tutorial: false, difficulty: 'nightmare', rng: () => 0.5 });
  const base = new Game({ tutorial: false, rng: () => 0.5 });
  assert.equal(nm.waveBreak, Math.max(4, base.level.waveBreak + DIFFICULTIES.nightmare.waveBreakDelta));
  const hd = new Game({ tutorial: false, difficulty: 'hard', rng: () => 0.5 });
  assert.equal(hd.waveBreak, Math.max(4, base.level.waveBreak - 3));
  assert.ok(Math.abs(nm.skySunEvery - (base.skySunEvery + 2)) < 1e-9);
});

test('难度修正：噩梦出怪密度+20%（出怪延时压缩）', () => {
  const nm = new Game({ tutorial: false, difficulty: 'nightmare', rng: () => 0.5 });
  nm.startWave();
  const base = new Game({ tutorial: false, rng: () => 0.5 });
  base.startWave();
  const nmDelays = nm.waveSpawning.queue.map(q => q.delay);
  const baseDelays = base.waveSpawning.queue.map(q => q.delay);
  assert.equal(nmDelays.length, baseDelays.length);
  assert.ok(nmDelays.every((d, i) => Math.abs(d - baseDelays[i] / 1.2) < 1e-9));
});

test('加点实战：豌豆Lv30概率连射最多三发，不会稳定四连发', () => {
  const game = new Game({ tutorial: false, rng: () => 0.1, upgrades: { peashooter: 30 } });
  game.plant('peashooter', 2, 3);
  const shots = game.shotsOf('peashooter', game.plantDef('peashooter'));
  assert.equal(shots.length, 3);
  assert.ok(shots[1] < shots[0]);
  assert.ok(shots.every(d => d > 0));
});

test('加点实战：豌豆Lv1只发1发', () => {
  const game = new Game({ tutorial: false, rng: () => 0.99 });
  game.plant('peashooter', 2, 3);
  const zombie = game.spawnZombie('normal', 2);
  zombie.x = 7;
  for (let i = 0; i < 110; i++) game.step(1 / 60);
  assert.equal(game.events.filter(e => e.type === 'peaShot').length, 1);
});

test('加点实战：坚果Lv10每30秒回复最大耐久5%', () => {
  const game = new Game({ tutorial: false, rng: () => 0.5, upgrades: { wallnut: 10 } });
  game.plant('wallnut', 2, 3);
  const wall = game.grid[2][3];
  wall.hp = 10;
  const heal = Math.round(wall.maxHp * 0.05);
  for (let i = 0; i < 30 * 60 + 10; i++) game.step(1 / 60);
  assert.equal(wall.hp, 10 + heal);
  assert.ok(game.events.some(e => e.type === 'wallnutHeal'));
});

test('加点实战：坚果Lv30反伤——啃咬时造成低额反伤', () => {
  const game = new Game({ tutorial: false, rng: () => 0.5, upgrades: { wallnut: 30 } });
  game.plant('wallnut', 2, 3);
  const z = game.spawnZombie('normal', 2);
  z.x = 3.6; // 贴住坚果开啃
  const hp0 = z.hp;
  for (let i = 0; i < 60; i++) game.step(1 / 60); // 1秒≈2次啃咬判定
  assert.ok(z.hp < hp0, '反伤应让僵尸掉血');
});

test('加点实战：樱桃Lv10留种不消耗', () => {
  let calls = 0;
  const game = new Game({ tutorial: false, rng: () => 0.5, upgrades: { cherrybomb: 10 } });
  // rng()=0.5 → 0.5*100=50 < 50 不成立？留种判定 rng()*100 < 50，0.5*100=50 不小于 50 → 不留种
  // 换一个必然留种的种子：rng()=0.1 → 10 < 50 成立
  const g2 = new Game({
    tutorial: false,
    upgrades: { cherrybomb: 10 },
    rng: () => { calls++; return 0.1; },
  });
  g2.sun = 999;
  g2.plant('cherrybomb', 2, 3);
  for (let i = 0; i < 5 * 60; i++) g2.step(1 / 60);
  assert.ok(g2.grid[2][3], '留种后樱桃应留在原地');
  assert.equal(g2.grid[2][3].type, 'cherrybomb');
});

test('加点实战：大嘴花Lv1吞不下橄榄球（行为收紧），Lv20可吞', () => {
  const mk = (upgrades) => {
    const g = new Game({ tutorial: false, rng: () => 0.5, upgrades });
    g.sun = 999; // 大嘴花150阳光，起始阳光不够种
    g.plant('chomper', 2, 3);
    const z = g.spawnZombie('football', 2);
    z.x = 4.4; // 进入吞噬范围
    return { g, z };
  };
  const a = mk(null);
  for (let i = 0; i < 30; i++) a.g.step(1 / 60);
  assert.ok(a.g.zombies.includes(a.z), 'Lv1大嘴花吞不下橄榄球僵尸');
  const b = mk({ chomper: 20 });
  for (let i = 0; i < 30; i++) b.g.step(1 / 60);
  assert.ok(!b.g.zombies.includes(b.z), 'Lv20大嘴花可以吞橄榄球僵尸');
});

test('存档迁移：老档缺成长体系字段时loadStats补默认值不报错', () => {
  const storage = mockStorage();
  // 模拟 v1 老档：只有旧字段
  storage.setItem('voxel-garden-save-v1', JSON.stringify({
    stats: { wins: 3, coins: 120, growth: { peashooter: 5 } },
  }));
  const store = new SaveStore({
    storage,
    statsDefaults: {
      bestWave: 0, wins: 0, kills: 0, coins: 0, totalCoins: 0, totalSun: 0, totalPlants: 0,
      achievements: [], shop: {}, growth: {}, zombiesSeen: {},
      pointsEarned: 0, plantLevels: { peashooter: 1, wallnut: 1 }, levelClears: {},
      milestones: { normal: false, hard: false, nightmare: false },
    },
    runDefaults: {},
  });
  const s = store.loadStats();
  assert.equal(s.wins, 3);
  assert.equal(s.coins, 120);
  assert.equal(s.pointsEarned, 0);
  assert.equal(s.plantLevels.peashooter, 1);
  assert.equal(s.plantLevels.wallnut, 1);
  assert.deepEqual(s.levelClears, {});
  assert.equal(s.milestones.normal, false);
});

test('存档迁移：v2档正常读写加点档与通关记录', () => {
  const storage = mockStorage();
  const store = new SaveStore({
    storage,
    statsDefaults: {
      pointsEarned: 0, plantLevels: { peashooter: 1 }, levelClears: null, // 动态键置null原样保留
      milestones: { normal: false, hard: false, nightmare: false },
    },
    runDefaults: {},
  });
  store.saveStats({ pointsEarned: 7, plantLevels: { peashooter: 4, wallnut: 2 }, levelClears: { '3:normal': true }, milestones: { normal: false, hard: false, nightmare: false } });
  const s = store.loadStats();
  assert.equal(s.pointsEarned, 7);
  assert.equal(s.plantLevels.peashooter, 4);
  assert.equal(s.levelClears['3:normal'], true);
});

test('击杀熟练度不再叠加战斗属性', () => {
  const game = new Game({ tutorial: false, growth: { peashooter: 30 } });
  assert.equal(game.plantDef('peashooter').damage, PLANTS.peashooter.damage);
  const upgraded = new Game({ tutorial: false, growth: { peashooter: 30 }, upgrades: { peashooter: 30 } });
  assert.ok(Math.abs(upgraded.plantDef('peashooter').damage - PLANTS.peashooter.damage * 1.29) < 1e-9);
});


test('坚果墙升级只强化坚果墙，不跨植物强化蒜墙和高坚果', () => {
  const game = new Game({ tutorial: false, upgrades: { wallnut: 30, garlic: 1, tallnut: 1 } });
  game.sun = 2000;
  assert.ok(game.plant('wallnut', 0, 0));
  assert.ok(game.plant('garlic', 1, 0));
  assert.ok(game.plant('tallnut', 2, 0));
  assert.equal(game.grid[0][0].maxHp, Math.round(PLANTS.wallnut.hp * 1.5));
  assert.equal(game.grid[1][0].maxHp, PLANTS.garlic.hp);
  assert.equal(game.grid[2][0].maxHp, PLANTS.tallnut.hp);
});

test('UPGRADE_MAX为30，20株植物全满需要580点', () => {
  assert.equal(UPGRADE_MAX, 30);
  assert.equal(Object.keys(PLANTS).length * (UPGRADE_MAX - 1), 580);
});
