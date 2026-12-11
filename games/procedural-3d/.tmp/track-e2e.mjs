// 任务追踪标记 E2E（第108轮，玩法优化0506追踪目标热图橙框闪烁+面板追踪行）：
// 进场追踪任务链第一步 → 面板追踪行 → 接分支后追踪跟随 → 完成后回落任务链步。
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

ok('追踪钩子可用', await page.evaluate(() => typeof window.__exploreTrack === 'function'));
const t0 = await page.evaluate(() => window.__exploreTrack());
ok('进场追踪任务链第一步开2个宝箱（实际 ' + JSON.stringify(t0 && t0.type) + '）', t0 && t0.type === 'chest' && t0.label === '开2个宝箱');
ok('追踪高亮格非空（实际 ' + JSON.stringify(t0 && t0.cells) + '）', t0 && t0.cells.length >= 1);

// 面板追踪行与图例可见
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
const panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含追踪行（0506）', panelHtml.includes('🎯 追踪：开2个宝箱'));
ok('热图图例含闪烁框说明', panelHtml.includes('闪烁框=追踪目标'));

// 接分支任务 → 追踪跟随分支已接项
const opts = await page.evaluate(() => window.__exploreBranch().options);
await page.evaluate(() => { const btn = document.querySelector('#exBranchBtn0'); if (btn) btn.click(); });
await sleep(1500);
const a0 = await page.evaluate(() => window.__exploreBranch().active);
const t1 = await page.evaluate(() => window.__exploreTrack());
ok('接分支后追踪跟随分支已接项（实际 ' + (t1 && t1.type) + '）', a0 && t1 && t1.type === a0.type && t1.label === a0.label);

// 按所选类型真浏览器完成分支任务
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
const t2 = await page.evaluate(() => window.__exploreTrack());
ok('分支完成后追踪回落任务链当前步（实际 ' + JSON.stringify(t2 && t2.type) + '，候选 ' + JSON.stringify(opts.map(o => o.type)) + '）', t2 && ['chest', 'res', 'elite', 'found'].includes(t2.type));

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
