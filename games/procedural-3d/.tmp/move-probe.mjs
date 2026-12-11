import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://127.0.0.1:8899/index.html?mode=sandbox', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
await page.evaluate(() => window.__tdSpawnOne({ id: 'e2e-probe', name: 'E2E探针', cur: 'slime', attrs: { hp: 9999, atk: 0, spd: 0.01 }, size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 }));
let probe = null;
for (let i = 0; i < 15 && !probe; i++) { await sleep(2000); probe = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
const pos = () => page.evaluate(() => { const m = window.__tdMonsters()[0]; return [m.px, m.pz]; });
const p0 = await pos();
for (const k of ['KeyW','KeyS','KeyA','KeyD']) {
  await page.keyboard.down(k); await sleep(3000); await page.keyboard.up(k);
  await sleep(500);
  const p1 = await pos();
  console.log(k, 'gain=', Math.hypot(p1[0]-p0[0], p1[1]-p0[1]).toFixed(3));
}
await browser.close();
