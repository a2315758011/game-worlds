// 探针3：干净观察器，逐轮记录
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8898';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('PAGEERROR:', e.message));
await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
await page.evaluate(() => { const el = document.querySelector('#toast'); window.__toastLog = []; new MutationObserver(() => { if (el.textContent) window.__toastLog.push([Math.round(performance.now()), el.textContent]); }).observe(el, { childList: true, characterData: true, subtree: true }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 1; i <= 5; i++) {
  const unlocked = await page.evaluate(() => window.__exploreAchv().unlocked.includes('chest3'));
  if (unlocked) { console.log(`第${i}轮前已解锁`); break; }
  const c = await page.evaluate(() => { const cs = window.__exploreChests(); return cs && cs[0] ? cs[0] : null; });
  if (!c) break;
  await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), c);
  await sleep(3000);
  const log = await page.evaluate(() => window.__toastLog.slice());
  console.log(`第${i}轮后 log=` + JSON.stringify(log));
}
await browser.close();
