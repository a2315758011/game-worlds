import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => {
  window.__nanStacks = [];
  const orig = console.error;
  console.error = function (...a) {
    const s = a.join(' ');
    if (s.includes('NaN')) window.__nanStacks.push(new Error('trace').stack);
    orig.apply(console, a);
  };
});
await page.goto('http://127.0.0.1:8899/index.html?mode=sandbox', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
const stacks = await page.evaluate(() => window.__nanStacks);
console.log('捕获堆栈数: ' + stacks.length);
console.log((stacks[0] || '无').split('\n').slice(0, 15).join('\n'));
await browser.close();
