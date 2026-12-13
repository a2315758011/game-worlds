// 真机逃逸探针：真实页面里进 1V1 人机与合作人机，用页内 __escapeProbe 检查弹珠是否离开自己区域
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 420, height: 800 }, hasTouch: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e)));

async function probe(mode) {
  await page.goto(`${BASE}/games/bounce-hero/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#mpModeCard', { state: 'visible', timeout: 30000 });
  await page.waitForTimeout(800);
  if (mode === '1v1') {
    await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
    await page.click('#mpModeCard');
    await page.click('#mpQuickBtn');
  } else {
    await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
    await page.click('#coopCreateBtn');
    await page.click('#coopQuickBtn');
  }
  await page.waitForFunction(() => window.__G && window.__G.screen === 'playing', null, { timeout: 20000 });
  await page.waitForTimeout(1000);
  const info = await page.evaluate(() => ({ cmap: __G.cmap && __G.cmap.name, balls: __G.balls.length, myIdx: __G.mp.myIdx, bot: __G.mp.bot, botMate: __G.mp.botMate }));
  console.log(mode, '开局状态:', JSON.stringify(info));
  // 先抽几张卡摆上（制造方块推挤），再跑探针
  for (let i = 0; i < 5; i++) {
    await page.click('#gachaBtn').catch(() => {});
    await page.waitForTimeout(400);
    await page.evaluate(() => { const c = document.querySelector('.gachaCard'); if (c) c.click(); }).catch(() => {});
    await page.waitForTimeout(200);
  }
  const escapes = await page.evaluate(() => window.__escapeProbe(60 * 90)); // 快进90秒
  console.log(mode, escapes.length ? '逃逸样本: ' + JSON.stringify(escapes) : '无逃逸');
}

await probe('1v1');
await probe('coop');
console.log('页面报错:', errs.length ? errs.slice(0, 3) : '无');
await browser.close();
