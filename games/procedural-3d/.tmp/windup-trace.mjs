import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://127.0.0.1:8899/index.html?mode=sandbox', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
await page.evaluate(() => { try { window.__tdSpawnOne({ id: 'e2e-slime', name: 'E2E史莱姆', cur: 'slime', attrs: { hp: 60, atk: 8, spd: 1.2 }, size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 }); } catch (e) {} });
const line = [];
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(2000);
  const hp = await page.evaluate(() => { const el = document.getElementById('cbHp'); return el ? parseFloat(el.style.width) : null; });
  line.push(hp);
}
console.log('HP时间线(每2s):', line.join(' → '));
await browser.close();
