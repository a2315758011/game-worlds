// 调试探针：编号直达点击后到底发生了什么
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const base = 'http://127.0.0.1:8899';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox', '--ignore-certificate-errors'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [], reqs = [], cons = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => cons.push(m.type() + ': ' + m.text().slice(0, 120)));
page.on('request', req => { const u = req.url(); if (u.includes('game-assets') || u.includes('registry')) reqs.push(u.slice(0, 120)); });
page.on('requestfailed', req => { const u = req.url(); if (u.includes('game-assets') || u.includes('registry')) reqs.push('FAILED:' + u.slice(0, 120) + ' ' + (req.failure() || {}).errorText); });
await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(10000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(8000);
await page.evaluate(() => document.querySelector('#bagBtn').click());
await page.waitForTimeout(500);
await page.evaluate(() => { const b = [...document.querySelectorAll('#panel .tabs button')].find(x => x.dataset.tab === 'store'); if (b) b.click(); });
await page.waitForTimeout(2500);
await page.fill('#museumIdInput', '001');
await page.click('[data-museumdl]');
await page.waitForTimeout(20000);
const state = await page.evaluate(async () => {
  const toasts = [...document.querySelectorAll('body *')].filter(d => d.children.length === 0 && /编号|背包|失败/.test(d.textContent)).map(d => d.className + '=' + d.textContent.trim().slice(0, 80));
  const rec = await new Promise(res => {
    const rq = indexedDB.open('gw3d_assets', 1);
    rq.onsuccess = () => {
      const db = rq.result;
      const all = db.transaction('items', 'readonly').objectStore('items').getAll();
      all.onsuccess = () => res((all.result || []).map(x => x.id + ':' + x.name + ':' + (x.src || {}).kind));
      all.onerror = () => res('idb-error');
    };
    rq.onerror = () => res('idb-open-fail');
  });
  return { toasts, idbAll: rec, inputValue: document.querySelector('#museumIdInput')?.value, btnText: document.querySelector('[data-museumdl]')?.textContent };
});
console.log(JSON.stringify(state, null, 1));
console.log('reqs:', JSON.stringify(reqs, null, 1));
console.log('errors:', JSON.stringify(errors));
console.log('console:', JSON.stringify(cons.slice(-10), null, 1));
await browser.close();
