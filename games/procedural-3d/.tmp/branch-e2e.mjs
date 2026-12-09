// 分支任务选择 E2E（第107轮，玩法优化0501候选二选一完成发奖再刷新）：
// 面板出2个候选按钮 → 点选 → 按所选类型真浏览器完成 → 发奖并刷新下一组候选。
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8899';
const results = [];
const ok = (name, cond) => { results.push([name, !!cond]); console.log((cond ? '✓ ' : '✗ ') + name); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);

ok('分支任务钩子可用', await page.evaluate(() => typeof window.__exploreBranch === 'function' && typeof window.__exploreDebug?.pickBranch === 'function'));
const b0 = await page.evaluate(() => window.__exploreBranch());
ok('进场2个互不重复候选且未选（实际 ' + JSON.stringify(b0 && b0.options.map(o => o.type)) + '）', b0 && b0.options.length === 2 && b0.options[0].type !== b0.options[1].type && b0.active === null);

// 面板候选按钮可见并点选第一个
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
let panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含分支任务候选按钮（0501）', panelHtml.includes('分支任务（选其一）') && panelHtml.includes('exBranchBtn0') && panelHtml.includes('exBranchBtn1'));
await page.evaluate(() => { const btn = document.querySelector('#exBranchBtn0'); if (btn) btn.click(); });
await sleep(1500);
const a0 = await page.evaluate(() => window.__exploreBranch().active);
ok('点选面板按钮接取任务（实际 ' + (a0 && a0.label) + '）', a0 && a0.count === 0);

// 按所选类型真浏览器完成它
const done = async () => {
  const a = await page.evaluate(() => window.__exploreBranch().active);
  if (!a) return true;
  if (a.type === 'chest') {
    const cs = await page.evaluate(() => window.__exploreChests());
    await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), cs[0]);
    await sleep(1500);
  } else if (a.type === 'res') {
    await page.evaluate(() => { const ns = window.__exploreRes(); if (!ns.length) window.__exploreDebug.forceRespawn(); });
    await sleep(1200);
    const n = await page.evaluate(() => window.__exploreRes()[0]);
    if (n) { await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), n); await sleep(1800); }
  } else if (a.type === 'found') {
    await page.evaluate(n => window.__gw3d_setPlayer((n + 2) * 200 + 100, 100), await page.evaluate(() => window.__exploreFound()));
    await sleep(1800);
  } else if (a.type === 'elite') {
    await page.evaluate(() => { if (!window.__exploreElite()) window.__exploreDebug.forceElite(); });
    await sleep(800);
    const e = await page.evaluate(() => window.__exploreElite());
    if (e) { await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), e); await sleep(1300); }
  }
  return false;
};
let guard = 0;
while (!(await done()) && guard < 40) guard++;
const b1 = await page.evaluate(() => window.__exploreBranch());
ok('任务完成后刷新下一组候选（active=null，2个新候选）', b1.active === null && b1.options.length === 2);
const toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('分支任务完成')); return t ? t.textContent : ''; });
ok('完成发奖提示出现（' + (toastTxt || '无toast') + '）', new RegExp('🎯 分支任务完成：' + a0.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(toastTxt));

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
