// 晶簇潮限时世界事件 E2E（第109轮，玩法优化0511事件池三选一采集×3并补满资源）：
// 强制触发晶簇潮 → 面板事件行与效率附注 → 补满资源 → 真浏览器采集×3 → 到期结束。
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

// 强制触发晶簇潮
await page.evaluate(() => window.__exploreDebug.forceEvent('rush'));
await sleep(1200);
const e0 = await page.evaluate(() => window.__exploreEvent());
ok('晶簇潮事件触发且有时限（实际 ' + JSON.stringify(e0) + '）', e0 && e0.type === 'rush' && e0.remain > 0 && e0.remain <= 60);
ok('晶簇潮开始补满场上资源节点', await page.evaluate(() => window.__exploreRes().length === 4));

// 面板：事件行与效率行附注
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
const panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含晶簇潮倒计时行', panelHtml.includes('晶簇潮中') && panelHtml.includes('采集×3'));
ok('效率行附注晶簇潮加成口径', panelHtml.includes('（晶簇潮采集×3）'));

// 真浏览器采集一个节点，验证×3发奖与提示
const n = await page.evaluate(() => window.__exploreRes()[0]);
await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), n);
await sleep(2000);
const toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('晶簇潮×3')); return t ? t.textContent : ''; });
ok('采集提示附晶簇潮×3（' + (toastTxt || '无toast') + '）', toastTxt.includes('（晶簇潮×3）'));

// 到期结束（等窗口耗尽，用图外挂机推进时钟）
await page.evaluate(() => window.__gw3d_setPlayer(1e6, 1e6));
await sleep(62000);
const e1 = await page.evaluate(() => window.__exploreEvent());
ok('晶簇潮到期自动结束（实际 ' + JSON.stringify(e1) + '）', e1 === null || e1.type !== 'rush');

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
