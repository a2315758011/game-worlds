/* 战场视觉核验：四种场地各截一张图 */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8977';
const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 620 }, ignoreHTTPSErrors: true });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

const levels = [
  { idx: 0, name: 'day' },
  { idx: 3, name: 'night' },
  { idx: 5, name: 'pool' },
  { idx: 8, name: 'roof' },
];
for (const { idx, name } of levels) {
  await page.goto(`${base}/index.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
  await page.evaluate((lv) => {
    localStorage.setItem('voxel-garden-save-v1-level', String(lv + 1));
    localStorage.removeItem('voxel-garden-save-v1-run');
    localStorage.setItem('voxel-garden-save-v1-tutorial', '1');
  }, idx);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
  await page.waitForTimeout(1200);
  await page.click('#btn-levels');
  await page.waitForTimeout(500);
  // 点第 idx+1 个关卡按钮
  await page.evaluate((lv) => {
    const btns = [...document.querySelectorAll('#level-grid .lv-btn')];
    btns[lv].click();
  }, idx);
  await page.waitForTimeout(2500);
  const bf = await page.evaluate(() => window.__vg.game.battlefield);
  const sun = await page.evaluate(() => window.__vg.game.sun);
  console.log(`level ${idx + 1}: battlefield=${bf} startSun=${sun}`);
  await page.screenshot({ path: `review/bf-${name}.png` });
}
console.log('page errors:', errors.length ? errors.slice(0, 3) : 'none');
await browser.close();
