// 探针：逐步开3箱，观察每步toast记录
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8898';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
await page.evaluate(() => { const el = document.querySelector('#toast'); window.__toastLog = []; if (el) new MutationObserver(() => { if (el.textContent) window.__toastLog.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 1; i <= 4; i++) {
  const unlocked = await page.evaluate(() => window.__exploreAchv().unlocked.includes('chest3'));
  if (unlocked) { console.log(`第${i}轮前已解锁`); break; }
  const c = await page.evaluate(() => { const cs = window.__exploreChests(); return cs && cs[0] ? cs[0] : null; });
  if (!c) { console.log('无宝箱'); break; }
  await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), c);
  await sleep(2500);
  const log = await page.evaluate(() => window.__toastLog.slice());
  const st = await page.evaluate(() => window.__exploreAchv());
  console.log(`第${i}轮后: unlocked=${JSON.stringify(st.unlocked)} log新增=${JSON.stringify(log)}`);
}
console.log('pageerrors:', JSON.stringify(errors));
await browser.close();
