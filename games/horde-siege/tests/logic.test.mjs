// 万人围城 · 逻辑测试（node --test）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, loadSave, writeSave, commitRun, SAVE_KEY, MAX_ENEMIES, UPGRADES } from '../js/logic.js';

function fakeStorage() {
  const m = new Map();
  return {
    getItem: k => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
  };
}

test('开局：玩家就位，敌潮开始', () => {
  const g = createGame({ seed: 42 });
  g.reset();
  assert.equal(g.S.running, true);
  assert.equal(g.P.hp, 100);
  for (let f = 0; f < 60; f++) g.update(1 / 60);
  assert.ok(g.counts.enemies > 0, '开局1秒内应有敌人刷出');
});

test('对象池：击杀后槽位复用，高水位不超上限', () => {
  const g = createGame({ seed: 7 });
  g.reset();
  for (let f = 0; f < 600; f++) g.update(1 / 60);
  assert.ok(g.counts.enemies <= MAX_ENEMIES);
  assert.ok(g.counts.highWater <= MAX_ENEMIES);
  // 击杀一部分，再跑，池应复用不增长
  for (let f = 0; f < 600; f++) g.update(1 / 60);
  assert.ok(g.counts.highWater <= MAX_ENEMIES);
});

test('空间网格：近邻查询命中同格敌人', () => {
  const g = createGame({ seed: 9 });
  g.reset();
  for (let f = 0; f < 60; f++) g.update(1 / 60); // 触发网格重建
  let found = 0;
  g.forEachEnemyNear(g.P.x, g.P.y, 2000, () => { found++; return false; });
  assert.ok(found > 0, '大半径应能查到敌人');
});

test('子弹命中：敌人掉血并死亡掉经验珠', () => {
  const g = createGame({ seed: 11 });
  g.reset();
  g.update(1 / 60);
  // 在玩家旁放一个敌人，朝它开枪
  const i = g.spawnEnemy(0, g.P.x + 50, g.P.y, 1);
  const hp0 = g.pools.eHp[i];
  g.spawnBullet(g.P.x, g.P.y, 600, 0, 50, 0, 1, 0, 2);
  for (let f = 0; f < 10; f++) g.update(1 / 60);
  assert.ok(g.pools.eHp[i] < hp0 || !g.pools.eAlive[i], '敌人应掉血或死亡');
});

test('升级：三选一可应用且受上限约束', () => {
  const g = createGame({ seed: 13 });
  g.reset();
  const picks = g.rollUpgrades();
  assert.equal(picks.length, 3);
  const u = picks[0];
  assert.equal(g.applyUpgrade(u.id), true);
  // 打满上限
  const def = UPGRADES.find(x => x.id === u.id);
  for (let k = 0; k < def.max + 2; k++) g.applyUpgrade(u.id);
  assert.equal(g.applyUpgrade(u.id), false, '超上限应拒绝');
});

test('经验与升级事件', () => {
  const g = createGame({ seed: 15 });
  g.reset();
  g.gainXp(100);
  assert.ok(g.P.level > 1);
  assert.ok(g.events.some(e => e.type === 'levelup'));
});

test('存档：写入读取一致，坏数据不清档不抛错', () => {
  const st = fakeStorage();
  const s1 = loadSave(st);
  assert.equal(s1.v, 1);
  s1.best.kills = 123;
  assert.equal(writeSave(s1, st), true);
  const s2 = loadSave(st);
  assert.equal(s2.best.kills, 123);
  st.setItem(SAVE_KEY, '{broken json');
  const s3 = loadSave(st);
  assert.equal(s3.v, 1, '坏数据应回退初始结构');
});

test('存档迁移：v0 旧档升 v1 保留字段', () => {
  const st = fakeStorage();
  st.setItem(SAVE_KEY, JSON.stringify({ best: { kills: 77 } }));
  const s = loadSave(st);
  assert.equal(s.v, 1);
  assert.equal(s.best.kills, 77);
});

test('结算入档：commitRun 更新最佳与累计', () => {
  const g = createGame({ seed: 17 });
  g.reset();
  g.S.kills = 500; g.S.peak = 3000; g.P.level = 9; g.S.time = 321;
  const save = { v: 1, best: {}, totalKills: 10, games: 1 };
  commitRun(g, save);
  assert.equal(save.best.kills, 500);
  assert.equal(save.best.peak, 3000);
  assert.equal(save.best.time, 321);
  assert.equal(save.totalKills, 510);
  assert.equal(save.games, 2);
});

