import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://127.0.0.1:8899/index.html?mode=sandbox', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
const info = await page.evaluate(() => {
  const els = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && /新建地图|60×60/.test(e.textContent) && e.textContent.length < 30);
  return els.map(e => ({ tag: e.tagName, id: e.id, cls: e.className.slice(0, 40), text: e.textContent.trim().slice(0, 20), clickable: !!e.onclick, parentTag: e.parentElement?.tagName }));
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
