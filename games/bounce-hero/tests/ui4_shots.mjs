// UI 4.0 菜单截图自查：五个页签 + 竞技展开 + 签到，390×844 竖屏
import { mkdirSync } from 'fs';
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';
mkdirSync('.snapshots/ui4', { recursive: true });
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewportSize({ width: 390, height: 844 });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#menu', { timeout: 30000 });
await page.waitForTimeout(1200);

const shot = async name => page.screenshot({ path: `.snapshots/ui4/${name}.png` });
await shot('battle');
const clickNav = async label => {
  await page.evaluate(l => {
    const b = [...document.querySelectorAll('.bh-nav button')].find(b => b.textContent.includes(l));
    b.click();
  }, label);
  await page.waitForTimeout(350);
};
await clickNav('球球'); await shot('balls');
await clickNav('商店'); await shot('shop');
// 签到一次
await page.click('#signInBtn');
await page.waitForTimeout(400);
await shot('shop_signed');
await clickNav('战绩'); await shot('stats');
await clickNav('设置'); await shot('set');
// 回对战页展开竞技房间行
await clickNav('对战');
await page.click('#mpModeCard');
await page.waitForTimeout(350);
await shot('battle_mp');
// 球球页点一颗球切换阵容
await clickNav('球球');
await page.evaluate(() => { [...document.querySelectorAll('#deckChips .deckChip')][5]?.click(); });
await page.waitForTimeout(350);
await shot('balls_toggle');
console.log('pageerror:', errors.length, errors.slice(0, 3));
await browser.close();
