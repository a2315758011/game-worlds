// 区域探索任务+每日悬赏 E2E（第104轮，玩法优化0486点亮档位领奖 / 0481三项日目标自动发奖）：
// 真浏览器验证面板任务行与悬赏行、采集计数进悬赏、采集5次自动发15金币；
// 探索任务发奖路径与跨日重置由桩环境覆盖（套件83，沙盒±59.5米只能点亮约4格）。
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

ok('任务与悬赏钩子可用', await page.evaluate(() => typeof window.__exploreTask === 'function' && typeof window.__exploreDaily === 'function'));
const t0 = await page.evaluate(() => window.__exploreTask());
ok('进场任务0档已领、下一档8（实际 ' + JSON.stringify(t0) + '）', t0 && t0.claimed === 0 && t0.next === 8);
const d0 = await page.evaluate(() => window.__exploreDaily());
ok('进场悬赏无计数无领奖（实际 ' + JSON.stringify(d0) + '）', d0 && d0.chest === 0 && d0.res === 0 && d0.claimed.length === 0 && d0.found === t0.lit);

// 打开面板验证任务行与悬赏行
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
let panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含探索任务行（0486）', panelHtml.includes('探索任务：点亮') && panelHtml.includes('/8'));
ok('面板含悬赏行（0481）', /悬赏：开箱\d\/2 · 采集\d\/5 · 点亮\d\/3/.test(panelHtml));

// 采集1次资源 → 悬赏采集计数+1
const nodes = await page.evaluate(() => window.__exploreRes());
await page.evaluate(n => window.__gw3d_setPlayer(n.x, n.z), nodes[0]);
await sleep(2500);
ok('采集1次后悬赏计数res===1（实际 ' + await page.evaluate(() => window.__exploreDaily().res) + '）', await page.evaluate(() => window.__exploreDaily().res) === 1);

// 采集至5次（forceRespawn 补刷）→ 自动发15金币
for (let i = 0; i < 6; i++) {
  await page.evaluate(() => { const ns = window.__exploreRes(); if (!ns.length) { window.__exploreDebug.forceRespawn(); } });
  await sleep(1500);
  const n = await page.evaluate(() => window.__exploreRes()[0]);
  if (!n) break;
  await page.evaluate(n => window.__gw3d_setPlayer(n.x, n.z), n);
  await sleep(2000);
  if (await page.evaluate(() => window.__exploreDaily().res >= 5)) break;
}
const dRes = await page.evaluate(() => window.__exploreDaily());
ok('采集5次悬赏领奖（实际 ' + JSON.stringify(dRes) + '）', dRes.res >= 5 && dRes.claimed.includes('res'));
const toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('悬赏完成')); return t ? t.textContent : ''; });
ok('悬赏完成提示出现（' + (toastTxt || '无toast') + '）', /悬赏完成：采集5次资源 \+15金币/.test(toastTxt));
panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板悬赏行采集段显示✅', /采集5\/5✅/.test(panelHtml));

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
