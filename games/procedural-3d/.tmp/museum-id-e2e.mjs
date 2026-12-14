// 探针：博物馆编号直达 e2e——输入编号→进背包→选中放置→GLB 真实拉取
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8899';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox', '--ignore-certificate-errors'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [], glbReqs = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('request', req => { const u = req.url(); if (/game-assets\/(main|@\w+)\/packs\/.+\.glb/i.test(u)) glbReqs.push(u.split('/game-assets/')[1]); });
await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(10000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(8000);

const openStore = async () => {
  await page.evaluate(() => {
    const panel = document.querySelector('#panel');
    if (!panel.classList.contains('open')) document.querySelector('#bagBtn').click();
  });
  await page.waitForTimeout(500);
  await page.evaluate(() => { const b = [...document.querySelectorAll('#panel .tabs button')].find(x => x.dataset.tab === 'store'); if (b) b.click(); });
  await page.waitForTimeout(2500);
};

const r = {};
await openStore();
r.museumSection = await page.evaluate(() => {
  const t = document.querySelector('#panelBody')?.textContent || '';
  return { hasSection: t.includes('博物馆编号直达'), hasInput: !!document.querySelector('#museumIdInput'), hasBtn: !!document.querySelector('[data-museumdl]') };
});
// 编号 001（战士，GLB）
await page.fill('#museumIdInput', '001');
await page.click('[data-museumdl]');
await page.waitForTimeout(15000);
r.afterAdd = await page.evaluate(() => {
  const t = document.querySelector('#panelBody')?.textContent || '';
  return { bagHasWarrior: /战士/.test(t) };
});
r.idbRecord = await page.evaluate(async () => new Promise(res => {
  const rq = indexedDB.open('gw3d_assets', 1);
  rq.onsuccess = () => {
    const g = rq.result.transaction('items', 'readonly').objectStore('items').get('m_001');
    g.onsuccess = () => res(g.result ? { name: g.result.name, kind: g.result.src.kind, path: g.result.src.path } : null);
    g.onerror = () => res('idb-error');
  };
  rq.onerror = () => res('idb-open-fail');
}));
// 选中放置：点「选中放置」再点画布中心
await page.evaluate(() => { const b = [...document.querySelectorAll('#panelBody [data-bp]')].find(x => x.dataset.bp === 'm_001'); if (b) b.click(); });
await page.waitForTimeout(800);
await page.evaluate(() => { const c = document.querySelector('canvas'); const rc = c.getBoundingClientRect(); const x = rc.width / 2, y = rc.height / 2; for (const t of ['pointerdown', 'pointerup']) c.dispatchEvent(new MouseEvent(t, { clientX: x, clientY: y, bubbles: true })); });
await page.waitForTimeout(25000); // GLB 下载+解析+挂载
r.glbFetched = glbReqs;
// 重新打开面板测贴图类编号 834 与不存在编号 99999
await openStore();
await page.fill('#museumIdInput', '834');
await page.click('[data-museumdl]');
await page.waitForTimeout(8000);
r.vfxRejected = await page.evaluate(() => {
  const t = document.querySelector('#panelBody')?.textContent || '';
  const toasts = [...document.querySelectorAll('div')].map(d => d.textContent).find(x => x && x.includes('暂不能放进游戏'));
  return { toastShown: !!toasts, notInBag: !/斩击/.test(t) };
});
await page.fill('#museumIdInput', '99999');
await page.click('[data-museumdl]');
await page.waitForTimeout(8000);
r.missRejected = await page.evaluate(() => { const ts = [...document.querySelectorAll('div')].map(d => d.textContent).find(x => x && x.includes('编号库中没有')); return !!ts; });
console.log(JSON.stringify(r, null, 1));
console.log('pageerrors:', JSON.stringify(errors));
await browser.close();
