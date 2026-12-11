// 精英猎杀目标 E2E（第105轮，玩法优化0491限时击杀重奖）：
// forceElite 刷出 → 面板精英线索行 → 贴身连击5次击杀得60金币 → 击杀后清空 → 无页面错误。
// 超时离开（120秒窗口）与刷新调度由桩环境覆盖（套件84，E2E 等不起2分钟）。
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

ok('精英钩子可用', await page.evaluate(() => typeof window.__exploreElite === 'function' && typeof window.__exploreDebug?.forceElite === 'function'));
ok('进场暂无精英', await page.evaluate(() => window.__exploreElite() === null));

// forceElite 刷出
ok('forceElite 刷出精英', await page.evaluate(() => window.__exploreDebug.forceElite() === true));
const e1 = await page.evaluate(() => window.__exploreElite());
ok('精英状态只读（满血5、窗口内，实际 ' + JSON.stringify(e1) + '）', e1 && e1.hp === 5 && e1.remain > 0 && e1.remain <= 120);

// 面板精英线索行
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
let panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含精英线索行（0491）', panelHtml.includes('👹 精英目标：') && panelHtml.includes('还差5击'));

// 传送到精英位置，连等 5 个 tick（每 tick 贴身1击）
for (let i = 0; i < 5; i++) {
  const e = await page.evaluate(() => window.__exploreElite());
  if (!e) break;
  await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), e);
  await sleep(1300);
}
const toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('精英目标已击杀')); return t ? t.textContent : ''; });
ok('击杀提示出现（' + (toastTxt || '无toast') + '）', /🏆 精英目标已击杀！\+60金币/.test(toastTxt));
ok('击杀后精英清空', await page.evaluate(() => window.__exploreElite() === null));

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
