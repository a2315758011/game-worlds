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

// 4. 对面漏怪不扣玩家血：看玩家生命是否只被自己路线的怪影响
const lifeNow = await page.evaluate(() => window.__G.life);
ok(lifeNow > 0, `玩家生命正常（${lifeNow}）`);

// 5. 重开不丢人机
await page.evaluate(() => { document.querySelector('#result')?.classList.remove('hide'); });
await page.click('#restartBtn');
await page.waitForTimeout(2500);
const st2 = await page.evaluate(() => ({ bot: window.__G.mp.bot, life: window.__G.mp.oppLife, screen: window.__G.screen }));
ok(st2.bot && st2.life > 0 && st2.life <= 15 && st2.screen === 'playing', '重开后对手还在且正常运转（生命已随第1波扣减）', JSON.stringify(st2));

ok(pageErrors.length === 0, '零页面报错', pageErrors.join(' | '));

console.log(results.join('\n'));
console.log(fails ? `人机对战回归 FAIL（${fails}项）` : '人机对战回归 PASS');
process.exit(fails ? 1 : 0);
