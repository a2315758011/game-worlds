// 人机1V1对手可见化回归（2026-12-14 用户反馈：对面没人操作）
// 覆盖：人机开局→对面每波上塔→对面出怪走path2→人机塔开火→对面漏怪不扣玩家血→重开不丢人机
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';
const results = [];
let fails = 0;
function ok(cond, name, extra = '') {
  if (cond) results.push(`  ✓ ${name}`);
  else { fails++; results.push(`  ✗ ${name} ${extra}`); }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 420, height: 800 }, hasTouch: true });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e)));

await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForSelector('#startBtn', { state: 'visible', timeout: 60000 });
await page.waitForTimeout(800);
// 三选一/遗物/进化弹窗自动点第一张，不卡波次
await page.evaluate(() => {
  setInterval(() => {
    for (const [ovSel, cardSel] of [['#upgradeOv', '.upCard'], ['#relicOv', '.upCard'], ['#evoOv', '.upCard']]) {
      const ov = document.querySelector(ovSel);
      if (ov && !ov.classList.contains('hide')) {
        const c = document.querySelector(cardSel);
        if (c) c.click();
      }
    }
  }, 400);
});

// 1. 直接开人机对战
await page.evaluate(() => { window.__G.screen = 'menu'; window.startBotMatch ? startBotMatch() : null; });
// startBotMatch 可能不在 window 上，退路：点快速匹配按钮等7秒转人机
await page.waitForTimeout(1200);
let st = await page.evaluate(() => ({ on: window.__G.mp.on, bot: window.__G.mp.bot, screen: window.__G.screen, life: window.__G.mp.oppLife }));
if (!st.bot) {
  // 新版主菜单将快速匹配收在「竞技对战」展开框内；先展开，再禁用 MQTT 使无人匹配路径确定性降级为 AI。
  await page.click('#mpModeCard');
  await page.waitForSelector('#mpQuickBtn', { state: 'visible', timeout: 5000 });
  await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
  await page.click('#mpQuickBtn');
  await page.waitForFunction(() => window.__G.mp.bot, null, { timeout: 20000 });
}
await page.waitForFunction(() => window.__G.screen === 'playing', null, { timeout: 15000 });
st = await page.evaluate(() => ({ bot: window.__G.mp.bot, life: window.__G.mp.oppLife, cmap: window.__G.cmap && window.__G.cmap.name }));
ok(st.bot && st.life === 15, '人机对战开局，对手生命15', JSON.stringify(st));

// 2. 第1波：对面有怪走path2、开始上塔
await page.waitForFunction(() => window.__G.wave >= 1 && window.__G.monsters.some(m => m.botSide), null, { timeout: 30000 });
ok(true, '第1波对面出了怪（botSide）');
await page.waitForFunction(() => window.__G.blocks.some(b => b.bot), null, { timeout: 30000 });
ok(true, '对面上了塔（bot塔）');
const pos = await page.evaluate(() => {
  const m = window.__G.monsters.find(m => m.botSide);
  return m ? { col: m.col, y: m.y } : null;
});
ok(pos && pos.y > 5, '对面怪走的是下半场路线（path2入口）', JSON.stringify(pos));

// 3. 对面塔会开火：等几秒看对面怪掉血或被击杀
await page.waitForTimeout(6000);
const fired = await page.evaluate(() => {
  const bots = window.__G.monsters.filter(m => m.botSide);
  const hurt = bots.some(m => m.hp < m.maxHp);
  return { total: bots.length, hurt, botKills: window.__G.mp.botKills || 0 };
});
ok(fired.hurt || fired.botKills > 0 || fired.total < 4, '对面塔在开火（怪掉血/被杀）', JSON.stringify(fired));

// 3b. 双方自爆死亡词缀只能眩晕所属阵营的塔。
const playerDeathProbe = await page.evaluate(() => {
  const G = window.__G;
  const botTower = G.blocks.find(b => b.bot);
  if (!botTower) return null;
  botTower.stunT = 0;
  botTower._qaTag = 'qa-bot-tower';
  G.blocks.push({ col: botTower.col, row: botTower.row, type: 'archer', star: 1, cd: 0, bot: false, stunT: 0, _qaTag: 'qa-player-probe' });
  G.monsters.push({
    id: 'qa-player-bomber-death', etype: 'bomber', col: botTower.col, y: botTower.row,
    dist: 0, speed: 1, hp: 0, maxHp: 100, slowF: 1, slowT: 0,
    poisonDps: 0, poisonT: 0, affixes: [], boss: false, stunT: 100,
  });
  return true;
});
ok(playerDeathProbe === true, '准备玩家侧自爆隔离探针');
await page.waitForFunction(() => !window.__G.monsters.some(m => m.id === 'qa-player-bomber-death'), null, { timeout: 5000 });
const playerDeathResult = await page.evaluate(() => {
  const G = window.__G;
  const bot = G.blocks.find(b => b._qaTag === 'qa-bot-tower');
  const probe = G.blocks.find(b => b._qaTag === 'qa-player-probe');
  const result = { botStun: bot?.stunT || 0, playerProbeStun: probe?.stunT || 0 };
  if (bot) { bot.stunT = 0; delete bot._qaTag; }
  G.blocks = G.blocks.filter(b => b._qaTag !== 'qa-player-probe');
  return result;
});
ok(playerDeathResult.botStun === 0 && playerDeathResult.playerProbeStun > 0, '玩家自爆只眩晕玩家塔，不影响 AI 塔', JSON.stringify(playerDeathResult));

const botDeathProbe = await page.evaluate(() => {
  const G = window.__G;
  const playerTower = G.blocks.find(b => !b.bot);
  if (!playerTower) return null;
  playerTower.stunT = 0;
  playerTower._qaTag = 'qa-player-tower';
  G.blocks.push({ col: playerTower.col, row: playerTower.row, type: 'archer', star: 1, cd: 0, bot: true, stunT: 0, _qaTag: 'qa-bot-probe' });
  G.monsters.push({
    id: 'qa-bot-bomber-death', etype: 'bomber', botSide: true, col: playerTower.col, y: playerTower.row,
    dist: 0, speed: 1, hp: 0, maxHp: 100, slowF: 1, slowT: 0,
    poisonDps: 0, poisonT: 0, affixes: [], boss: false, stunT: 100,
  });
  return true;
});
ok(botDeathProbe === true, '准备 AI 侧自爆隔离探针');
await page.waitForFunction(() => !window.__G.monsters.some(m => m.id === 'qa-bot-bomber-death'), null, { timeout: 5000 });
const botDeathResult = await page.evaluate(() => {
  const G = window.__G;
  const player = G.blocks.find(b => b._qaTag === 'qa-player-tower');
  const probe = G.blocks.find(b => b._qaTag === 'qa-bot-probe');
  const result = { playerStun: player?.stunT || 0, botProbeStun: probe?.stunT || 0 };
  if (player) { player.stunT = 0; delete player._qaTag; }
  G.blocks = G.blocks.filter(b => b._qaTag !== 'qa-bot-probe');
  return result;
});
ok(botDeathResult.playerStun === 0 && botDeathResult.botProbeStun > 0, 'AI 自爆只眩晕 AI 塔，不影响玩家塔', JSON.stringify(botDeathResult));

// 3c. 时魔塔的减速光环只能作用于自己的路线。
const auraProbe = await page.evaluate(() => {
  const G = window.__G;
  window.__qaAuraBackup = { blocks: G.blocks, monsters: G.monsters, waveQueue: G.waveQueue, screen: G.screen, over: G.mp.over, oppLife: G.mp.oppLife };
  G.screen = 'playing'; G.mp.over = false; G.mp.oppLife = 1000; G.waveQueue = [];
  G.chillT = 0; G.fogT = 0;
  const make = (id, botSide) => ({ id, etype: 'grunt', botSide, col: 1, y: 1, dist: 1, speed: 1, hp: 10000, maxHp: 10000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0, affixes: [], stunT: 0, boss: false, stealthed: false });
  const player = make('qa-player-aura', false), bot = make('qa-bot-aura', true);
  G.blocks = [{ col: 0, row: 0, type: 'timemage', star: 1, cd: 0, bot: true }];
  G.monsters = [player, bot];
  return true;
});
ok(auraProbe === true, '准备双方时魔光环隔离探针');
await page.waitForTimeout(500);
const auraResult = await page.evaluate(() => {
  const G = window.__G;
  const p = G.monsters.find(m => m.id === 'qa-player-aura');
  const b = G.monsters.find(m => m.id === 'qa-bot-aura');
  const result = { playerDelta: p ? p.dist - 1 : 0, botDelta: b ? b.dist - 1 : 0 };
  const old = window.__qaAuraBackup;
  if (old) {
    G.blocks = old.blocks; G.monsters = old.monsters; G.waveQueue = old.waveQueue;
    G.screen = old.screen; G.mp.over = old.over; G.mp.oppLife = old.oppLife;
    delete window.__qaAuraBackup;
  }
  return result;
});
ok(auraResult.playerDelta > auraResult.botDelta * 1.1, 'AI 时魔只减速 AI 怪，不减速玩家怪', JSON.stringify(auraResult));

// 3d. 同一波战场事件同时作用于两条路线，AI 增援必须从 AI 路线入口出现。
const eventProbe = await page.evaluate(() => {
  const G = window.__G;
  window.__qaEventBackup = {
    monsters: G.monsters, waveQueue: G.waveQueue, waveEvents: G.waveEvents,
    spawnT: G.spawnT, screen: G.screen, over: G.mp.over, oppLife: G.mp.oppLife, codex: G.codex,
  };
  G.screen = 'playing'; G.mp.over = false; G.mp.oppLife = 1000;
  G.waveQueue = []; G.spawnT = 0;
  const make = (id, botSide) => ({ id, etype: 'grunt', botSide, col: 1, y: 1, dist: 1, speed: 1, hp: 10000, maxHp: 10000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0, affixes: [], stunT: 0, boss: false, stealthed: false });
  const player = make('qa-player-event', false), bot = make('qa-bot-event', true);
  bot.dist = -1.4; bot.delay = 0.8; // 尚未入场，供 haste 事件验证
  G.monsters = [player, bot];
  G.waveEvents = [{ at: 0, id: 'rage' }, { at: 0, id: 'haste' }, { at: 0, id: 'reinforce' }];
  return true;
});
ok(eventProbe === true, '准备双方战场事件隔离探针');
await page.waitForTimeout(150);
const eventResult = await page.evaluate(() => {
  const G = window.__G;
  const player = G.monsters.find(m => m.id === 'qa-player-event');
  const bot = G.monsters.find(m => m.id === 'qa-bot-event');
  const botAdds = G.monsters.filter(m => m.botSide && m.id !== 'qa-bot-event');
  const playerAdds = G.monsters.filter(m => !m.botSide && m.id !== 'qa-player-event');
  const result = {
    playerRage: player?._evRage || 0,
    botRage: bot?._evRage || 0,
    botDist: bot?.dist ?? -999,
    botAdds: botAdds.length,
    playerAdds: playerAdds.length,
    playerEntryValid: playerAdds.length === 3 && playerAdds.every(m => m.y >= 0),
    botEntryValid: botAdds.length === 3 && botAdds.every(m => m.y >= 0),
  };
  const old = window.__qaEventBackup;
  if (old) {
    G.monsters = old.monsters; G.waveQueue = old.waveQueue; G.waveEvents = old.waveEvents;
    G.spawnT = old.spawnT; G.screen = old.screen; G.mp.over = old.over; G.mp.oppLife = old.oppLife; G.codex = old.codex;
    delete window.__qaEventBackup;
  }
  return result;
});
ok(eventResult.playerRage > 0 && eventResult.botRage > 0, '同一波狂暴事件同时影响玩家与 AI 怪', JSON.stringify(eventResult));
ok(eventResult.botDist > -1.2, '急行事件同步压缩 AI 路线待入场怪物距离', JSON.stringify(eventResult));
ok(eventResult.botAdds === 3 && eventResult.playerAdds === 3 && eventResult.botEntryValid && eventResult.playerEntryValid, '增援事件双方各生成3只，分别从自己的路线入口出现', JSON.stringify(eventResult));

// 4. 强制一只 AI 怪抵达终点：只扣 AI 基地生命，不得扣玩家生命.
const leakBefore = await page.evaluate(() => {
  const G = window.__G;
  // 将测试生命值设为充足且恢复运行态，避免前面自然漏怪/对局结束造成竞态。
  G.screen = 'playing';
  G.mp.over = false;
  G.mp.oppLife = 100;
  G.mp.oppWave = G.wave;
  document.querySelector('#result')?.classList.add('hide');
  // 清掉玩家侧测试怪，避免同一帧发生玩家漏怪干扰断言。
  G.monsters = G.monsters.filter(m => m.botSide);
  const before = { oppLife: G.mp.oppLife, playerLife: G.life };
  G.monsters.push({
    id: 'qa-forced-bot-leak', etype: 'grunt', botSide: true,
    col: 0, y: 6, dist: 99999, speed: 1,
    hp: 7, maxHp: 7, slowF: 1, slowT: 0,
    poisonDps: 0, poisonT: 0, affixes: [], boss: false, stealthed: false,
  });
  return before;
});
await page.waitForFunction(
  before => !window.__G.monsters.some(m => m.id === 'qa-forced-bot-leak')
    && window.__G.mp.oppLife === before.oppLife - 7,
  leakBefore,
  { timeout: 5000 }
);
const leakAfter = await page.evaluate(() => ({ oppLife: window.__G.mp.oppLife, playerLife: window.__G.life }));
ok(leakAfter.oppLife === leakBefore.oppLife - 7, `AI 漏怪按剩余7点生命扣 AI 基地（${leakBefore.oppLife}→${leakAfter.oppLife}）`);
ok(leakAfter.playerLife === leakBefore.playerLife, `AI 漏怪不扣玩家基地（${leakBefore.playerLife}）`);

// 4b. 经典纵向场地的漏怪分支也必须隔离阵营（无自定义路线时 y 到底线）。
const classicBefore = await page.evaluate(() => {
  const G = window.__G;
  window.__qaOriginalCmap = G.cmap;
  G.cmap = null;
  G.monsters = [];
  const before = { oppLife: G.mp.oppLife, playerLife: G.life };
  G.monsters.push({
    id: 'qa-classic-bot-leak', etype: 'grunt', botSide: true,
    col: 0, y: 6.29, dist: 0, speed: 10,
    hp: 5, maxHp: 5, slowF: 1, slowT: 0,
    poisonDps: 0, poisonT: 0, affixes: [], boss: false, stealthed: false,
  });
  return before;
});
await page.waitForFunction(
  before => !window.__G.monsters.some(m => m.id === 'qa-classic-bot-leak')
    && window.__G.mp.oppLife === before.oppLife - 5,
  classicBefore,
  { timeout: 5000 }
);
const classicAfter = await page.evaluate(() => {
  const G = window.__G;
  const result = { oppLife: G.mp.oppLife, playerLife: G.life };
  G.cmap = window.__qaOriginalCmap;
  delete window.__qaOriginalCmap;
  return result;
});
ok(classicAfter.oppLife === classicBefore.oppLife - 5, `经典路线 AI 漏怪扣 AI 基地（${classicBefore.oppLife}→${classicAfter.oppLife}）`);
ok(classicAfter.playerLife === classicBefore.playerLife, `经典路线 AI 漏怪不扣玩家基地（${classicBefore.playerLife}）`);

// 5. 重开不丢人机
await page.evaluate(() => { document.querySelector('#result')?.classList.remove('hide'); });
await page.click('#restartBtn');
await page.waitForTimeout(2500);
const st2 = await page.evaluate(() => ({ bot: window.__G.mp.bot, life: window.__G.mp.oppLife, screen: window.__G.screen }));
ok(st2.bot && st2.life > 0 && st2.life <= 15 && st2.screen === 'playing', '重开后对手还在且正常运转（生命已随第1波扣减）', JSON.stringify(st2));

// 6. 强制推进1–15波，验证每波双方使用相同编队，5/10/15波双方同时生成BOSS，surge同步。
const waveOne = await page.evaluate(() => ({
  wave: window.__G.wave,
  botWave: window.__G.mp.oppWave,
  botCount: window.__G.monsters.filter(m => m.botSide && m.hp > 0).length,
}));
ok(waveOne.wave === 1 && waveOne.botWave === 1 && waveOne.botCount > 0, '重开后第1波双方同步生成', JSON.stringify(waveOne));
for (let targetWave = 2; targetWave <= 15; targetWave++) {
  await page.evaluate(() => {
    const G = window.__G;
    G.screen = 'playing'; G.mp.over = false; G.mp.oppLife = 1000; G.life = 1000;
    G.waveQueue = []; G.waveEvents = []; G.monsters = []; G.waveActive = true;
  });
  await page.waitForFunction(() => !window.__G.waveActive, null, { timeout: 3000 });
  await page.evaluate(target => {
    const G = window.__G;
    G.upgradeOffer = null; G.relicOffer = null; G.evoChoice = null;
    G.interT = 0; G.surgeNext = target === 7;
    document.querySelector('#upgradeOv')?.classList.add('hide');
    document.querySelector('#relicOv')?.classList.add('hide');
  }, targetWave);
  await page.waitForFunction(target => window.__G.wave === target && window.__G.waveActive, targetWave, { timeout: 3000 });
  const waveState = await page.evaluate(() => {
    const G = window.__G;
    const playerUnits = [...G.waveQueue, ...G.monsters.filter(m => !m.botSide)];
    const botUnits = G.monsters.filter(m => m.botSide);
    const shape = m => [m.etype, m.hp, m.maxHp, m.speed, !!m.boss, m.bossType || '', m.delay || 0, (m.affixes || []).join(',')].join('|');
    const a = playerUnits.map(shape).sort(), b = botUnits.map(shape).sort();
    return {
      wave: G.wave, botWave: G.mp.oppWave, playerCount: a.length, botCount: b.length,
      sameComposition: JSON.stringify(a) === JSON.stringify(b),
      playerBoss: playerUnits.some(m => m.boss), botBoss: botUnits.some(m => m.boss),
      surge: G.surgeActive,
    };
  });
  ok(waveState.wave === targetWave && waveState.botWave === targetWave && waveState.playerCount > 0 && waveState.botCount > 0,
    `第${targetWave}波双方均正常生成`, JSON.stringify(waveState));
  ok(waveState.sameComposition, `第${targetWave}波双方兵种/生命/词缀/出生间隔一致`, JSON.stringify(waveState));
  if (targetWave % 5 === 0) {
    ok(waveState.playerBoss && waveState.botBoss, `第${targetWave}波双方同时生成BOSS`, JSON.stringify(waveState));
  }
  if (targetWave === 7) ok(waveState.surge && waveState.playerCount === waveState.botCount, '第7波 surge 双方同步', JSON.stringify(waveState));
}

ok(pageErrors.length === 0, '零页面报错', pageErrors.join(' | '));

console.log(results.join('\n'));
console.log(fails ? `人机对战回归 FAIL（${fails}项）` : '人机对战回归 PASS');
process.exit(fails ? 1 : 0);
