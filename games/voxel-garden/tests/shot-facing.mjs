/* 朝向目检截图：种豌豆+向日葵+坚果，放两只僵尸，截图人工核对 */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8977';
const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
await page.goto(`${base}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(1200);
await page.click('#btn-start');
await page.click('#tutorial-skip');
await page.waitForTimeout(400);

await page.evaluate(() => {
  const g = window.__vg.game;
  g.sun = 2000;
  // 中路一排：豌豆、向日葵、坚果（直接走核心种植接口，避免点击落点偏差）
  g.plant('peashooter', 1, 2);
  g.plant('sunflower', 2, 2);
  g.plant('wallnut', 3, 2);
});
await page.waitForTimeout(800);
// 放两只僵尸在右侧，看植物是否面向它们
await page.evaluate(() => {
  const g = window.__vg.game;
  g.spawnZombie && g.spawnZombie('normal', 1);
  g.spawnZombie && g.spawnZombie('cone', 2);
});
await page.waitForTimeout(1500);
await page.screenshot({ path: 'review/facing-check.png' });
console.log('screenshot saved');
await browser.close();
