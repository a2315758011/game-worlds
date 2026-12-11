// 资源合成配方 E2E（第103轮，玩法优化0461采集掉落晶石碎片/满5合成能量晶石得25金币）：
// 真浏览器验证碎片面板行、采集掉碎片、碎片满出现合成按钮、点击合成扣碎片得25金币；
// 数值边界与被拒路径由桩环境单测覆盖（套件82）。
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

ok('合成钩子可用', await page.evaluate(() => typeof window.__exploreShards === 'function' && !!window.__exploreDebug && typeof window.__exploreDebug.forceShards === 'function' && typeof window.__exploreDebug.synth === 'function'));
ok('进场碎片为0（实际 ' + await page.evaluate(() => window.__exploreShards()) + '）', await page.evaluate(() => window.__exploreShards()) === 0);

// 打开面板验证碎片行
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
let panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含晶石碎片行（0461）', panelHtml.includes('晶石碎片：0/5'));
ok('碎片未满无合成按钮', !panelHtml.includes('exSynthBtn'));

// 采集一个普通晶簇掉1碎片
const nodes = await page.evaluate(() => window.__exploreRes());
await page.evaluate(n => window.__gw3d_setPlayer(n.x, n.z), nodes[0]);
await sleep(2500);
ok('采集普通晶簇掉1碎片（实际 ' + await page.evaluate(() => window.__exploreShards()) + '）', await page.evaluate(() => window.__exploreShards()) === 1);

// forceShards(5) → 面板出现合成按钮 → 点击合成
await page.evaluate(() => window.__exploreDebug.forceShards(5));
await sleep(1500);
panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('碎片满5面板出现合成按钮', panelHtml.includes('exSynthBtn') && panelHtml.includes('合成能量晶石 +25金币'));
await page.evaluate(() => { const b = document.querySelector('#exSynthBtn'); if (b) b.click(); });
await sleep(800);
const toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('合成能量晶石')); return t ? t.textContent : ''; });
ok('点击合成得25金币并提示（' + (toastTxt || '无toast') + '）', /合成能量晶石 \+25金币/.test(toastTxt));
ok('合成后碎片清零（实际 ' + await page.evaluate(() => window.__exploreShards()) + '）', await page.evaluate(() => window.__exploreShards()) === 0);
panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('合成后按钮消失', !panelHtml.includes('exSynthBtn'));

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
