import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', m => logs.push(m.type() + ': ' + m.text().slice(0, 120)));
await page.goto('http://127.0.0.1:8899/index.html?mode=sandbox', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(20000);
await page.screenshot({ path: '.tmp/diag.png' });
const state = await page.evaluate(() => ({
  title: document.title,
  bodyLen: document.body.innerHTML.length,
  hasBpBtn: !!document.getElementById('bpBtn'),
  hasBpBar: !!document.getElementById('bpBar'),
  hasTpUI: !!document.querySelector('[data-tsave]'),
  hasExp: !!document.getElementById('exploreBox'),
  canvas: !!document.querySelector('canvas'),
  overlays: [...document.querySelectorAll('div[id],div[class]')].slice(0, 0).length,
  visibleText: document.body.innerText.slice(0, 300).replace(/\n+/g, ' | '),
}));
console.log(JSON.stringify(state, null, 1));
console.log('--- console ---');
console.log(logs.slice(0, 15).join('\n'));
await browser.close();
