/* 解锁卡牌掉落专项自检：触发条件 / 重复不掉 / 教程关不掉 / 多株依次 / 拾取解锁 / 超时兜底
 * 运行：node --test tests/card-drop.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, LEVELS, PLANT_UNLOCK_LEVEL } from '../core.js';

/* 把一局推到「最后一只僵尸刚死」的状态：直接清场+标记最终波已进场 */
function makeEndgame(levelIndex, unlockedLevel, opts = {}) {
  const g = new Game({ levelIndex, unlockedLevel, tutorial: false, ...opts });
  g.zombies.length = 0;
  g.finalWaveStarted = true;
  g.waveSpawning = null;
  g.lastDeathPos = { x: 5.5, row: 2 };
  return g;
}

test('触发条件：通关有新植物的关，最后一只僵尸死后抛出解锁卡', () => {
  // 第4关（index 3）通关解锁第5级植物：寒冰豌豆+大蒜
  const g = makeEndgame(3, 4);
  g.step(0.016);
  assert.equal(g.cardDrops.length, 2, '应抛出2张解锁卡');
  assert.deepEqual(g.cardDrops.map(d => d.type).sort(), ['garlic', 'snowpea']);
  assert.ok(g.dropWait > 0, '进入等待拾取状态');
  assert.equal(g.state, 'playing', '拾取期间延迟结算');
  // 抛物线物理：卡牌会下落
  const d = g.cardDrops[0];
  const y0 = d.y;
  for (let i = 0; i < 60; i++) g.step(0.016);
  assert.ok(g.cardDrops[0].settled || g.cardDrops[0].y < y0 + 1, '卡牌按抛物线下落');
});

test('触发条件：本关无新植物（或已全部解锁）直接结算不掉卡', () => {
  // 第4关但植物已全解锁（unlockedLevel 覆盖）→ 不掉
  const g1 = makeEndgame(3, 99);
  g1.step(0.016);
  assert.equal(g1.cardDrops.length, 0);
  assert.equal(g1.state, 'won', '直接结算');
  // 第13关（index 12）之后无更高等级植物 → 不掉
  const g2 = makeEndgame(12, 13);
  g2.step(0.016);
  assert.equal(g2.cardDrops.length, 0);
  assert.equal(g2.state, 'won');
});

test('教程关1-3不掉卡：维持原解锁方式', () => {
  for (const i of [0, 1, 2]) {
    const g = makeEndgame(i, i + 1);
    g.step(0.016);
    assert.equal(g.cardDrops.length, 0, `第${i + 1}关不应掉卡`);
    assert.equal(g.state, 'won');
  }
});

test('重复通关不掉卡：植物已解锁时直接结算', () => {
  // 第5关（index 4）通关解锁第6级植物（樱桃/仙人掌），但玩家已解锁到第7级
  const g = makeEndgame(4, 7);
  g.step(0.016);
  assert.equal(g.cardDrops.length, 0);
  assert.equal(g.state, 'won');
});

test('多株依次抛卡：间隔约0.8秒', () => {
  const g = makeEndgame(3, 4);
  g.step(0.016); // 第一帧：胜利判定生成掉落卡
  g.step(0.016); // 第二帧：首卡到点发出 cardDrop 事件
  const delays = g.cardDrops.map(d => d.delay).sort((a, b) => a - b);
  assert.ok(Math.abs(delays[1] - delays[0] - 0.8) < 0.01, '两卡间隔0.8秒');
  const dropEvents = g.events.filter(e => e.type === 'cardDrop');
  assert.equal(dropEvents.length, 1, '首卡立即抛出');
  for (let i = 0; i < 60; i++) g.step(0.016); // 推进约1秒
  const allDrops = g.events.filter(e => e.type === 'cardDrop');
  assert.equal(allDrops.length, 2, '第二卡在延迟后抛出');
});

test('拾取解锁：点击卡牌立即解锁并发出事件，收齐后立即结算', () => {
  const g = makeEndgame(3, 4);
  g.step(0.016);
  g.step(0.016);
  const first = g.cardDrops[0];
  const type = g.collectCardDrop(first.id);
  assert.ok(PLANT_UNLOCK_LEVEL[type] === 5, '拾取的是第5级植物');
  const ev = g.events.find(e => e.type === 'cardCollected');
  assert.ok(ev, '发出 cardCollected 事件');
  assert.equal(ev.plant, type);
  assert.ok(!ev.auto, '手动拾取非兜底');
  assert.equal(g.cardDrops.length, 1, '还剩一张');
  g.collectCardDrop(g.cardDrops[0].id);
  g.step(0.016);
  assert.equal(g.state, 'won', '全部拾取后立即结算');
});

test('超时兜底：约10秒未拾取自动视为已拾取并结算，绝不软锁', () => {
  const g = makeEndgame(3, 4);
  g.step(0.016);
  // 快进11秒
  for (let i = 0; i < 700; i++) g.step(0.016);
  assert.equal(g.state, 'won', '超时后结算');
  assert.equal(g.cardDrops.length, 0);
  const autoEv = g.events.filter(e => e.type === 'cardCollected' && e.auto);
  assert.equal(autoEv.length, 2, '未拾取的卡自动解锁');
});

test('拾取一张后超时：已拾取的不重复发事件，剩余的自动解锁', () => {
  const g = makeEndgame(3, 4);
  g.step(0.016);
  g.collectCardDrop(g.cardDrops[0].id);
  const manualEv = g.events.filter(e => e.type === 'cardCollected' && !e.auto).length;
  assert.equal(manualEv, 1);
  for (let i = 0; i < 700; i++) g.step(0.016);
  const autoEv = g.events.filter(e => e.type === 'cardCollected' && e.auto);
  assert.equal(autoEv.length, 1, '只兜底剩余一张');
  assert.equal(g.state, 'won');
});

test('残局恢复：skipDrops 时直接结算不掉卡', () => {
  const g = makeEndgame(3, 4);
  g.skipDrops = true;
  g.step(0.016);
  assert.equal(g.cardDrops.length, 0);
  assert.equal(g.state, 'won');
});

test('掉落卡不挡结算面板：dropWait 期间游戏状态保持 playing 可交互', () => {
  const g = makeEndgame(3, 4);
  g.step(0.016);
  assert.equal(g.state, 'playing');
  assert.ok(g.dropWait > 0 && g.dropWait <= 10);
});
