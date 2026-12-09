// 连续任务链 E2E（第106轮，玩法优化0496三步按序推进整环大奖）：
// 开2箱→采集4次→击杀精英 全链路真浏览器走通，整环发100金币；面板任务链行可见。
// 非当前步骤不计入与清场置空由桩环境覆盖（套件85）。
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

ok('任务链钩子可用', await page.evaluate(() => typeof window.__exploreChain === 'function'));
const c0 = await page.evaluate(() => window.__exploreChain());
ok('进场从第一环第一步开始（实际 ' + JSON.stringify(c0) + '）', c0 && c0.idx === 0 && c0.count === 0 && c0.cycles === 0);

// 第一步：开2箱
for (let i = 0; i < 2; i++) {
  const cs = await page.evaluate(() => window.__exploreChests());
  await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), cs[0]);
  await sleep(1500);
}
const c1 = await page.evaluate(() => window.__exploreChain());
ok('开2箱完成第一步（实际 idx=' + c1.idx + '）', c1.idx === 1);

// 第二步：采集4次（不足则 forceRespawn 补刷）
for (let i = 0; i < 8; i++) {
  const cNow = await page.evaluate(() => window.__exploreChain());
  if (cNow.idx >= 2) break;
  await page.evaluate(() => { const ns = window.__exploreRes(); if (!ns.length) window.__exploreDebug.forceRespawn(); });
  await sleep(1200);
  const n = await page.evaluate(() => window.__exploreRes()[0]);
  if (!n) continue;
  await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), n);
  await sleep(1800);
}
const c2 = await page.evaluate(() => window.__exploreChain());
ok('采集4次完成第二步（实际 idx=' + c2.idx + '）', c2.idx === 2);

// 面板任务链行
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
const panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含任务链行（0496）', panelHtml.includes('🔗 任务链') && panelHtml.includes('击杀1只精英目标'));

// 第三步：击杀精英 → 整环完成
ok('forceElite 刷出精英', await page.evaluate(() => window.__exploreDebug.forceElite() === true));
for (let i = 0; i < 5; i++) {
  const e = await page.evaluate(() => window.__exploreElite());
  if (!e) break;
  await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), e);
  await sleep(1300);
}
const c3 = await page.evaluate(() => window.__exploreChain());
ok('击杀精英整环完成并开启下一环（实际 ' + JSON.stringify(c3) + '）', c3.cycles === 1 && c3.idx === 0);
const toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('连续任务链')); return t ? t.textContent : ''; });
ok('整环完成提示出现（' + (toastTxt || '无toast') + '）', /🏆 连续任务链第1环完成！\+100金币/.test(toastTxt));

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
