// 真机验证：大地图打完回主菜单，画布无残留（2026-12-13 用户截图反馈）
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8792';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 420, height: 800 }, hasTouch: true });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e)));

await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#mpModeCard', { state: 'visible', timeout: 30000 });
await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
await page.click('#mpModeCard');
await page.click('#mpQuickBtn');
await page.waitForFunction(() => window.__G && window.__G.screen === 'playing', null, { timeout: 20000 });
// 摆几座塔制造画面内容
for (let i = 0; i < 4; i++) {
  await page.click('#gachaBtn').catch(() => {});
  await page.waitForTimeout(400);
  await page.evaluate(() => { const c = document.querySelector('.gachaCard'); if (c) c.click(); }).catch(() => {});
  await page.waitForTimeout(200);
}
const bigInfo = await page.evaluate(() => {
  const cv = document.querySelector('#field');
  return { w: cv.width, h: cv.height, cmap: __G.cmap && __G.cmap.name, blocks: __G.blocks.length };
});
console.log('对局中画布:', JSON.stringify(bigInfo));

// 直接走「回主菜单」处理器（与结算屏按钮同一入口）
await page.evaluate(() => { document.querySelector('#menuBtn').onclick(); });
await page.waitForTimeout(500);
const after = await page.evaluate(() => {
  const cv = document.querySelector('#field');
  const c2 = cv.getContext('2d');
  // 采样整张画布是否有非透明像素（残留内容）
  const img = c2.getImageData(0, 0, cv.width, cv.height).data;
  let nonEmpty = 0;
  for (let i = 3; i < img.length; i += 40) { if (img[i] !== 0) nonEmpty++; }
  return { w: cv.width, h: cv.height, nonEmpty, menuVisible: !document.querySelector('#menu').classList.contains('hide') };
});
console.log('回菜单后:', JSON.stringify(after));
const ok = after.nonEmpty === 0 && after.menuVisible && errs.length === 0;
console.log(ok ? '真机验证 PASS：画布无残留、菜单正常' : `真机验证 FAIL：nonEmpty=${after.nonEmpty} menu=${after.menuVisible} errs=${errs.length}`);
await browser.close();
process.exit(ok ? 0 : 1);
