// 资源采集节点+资源刷新周期 E2E（第101轮，玩法优化0441绿色晶簇走近采集/0446采集后延迟刷新）：
// 真浏览器验证节点铺点、面板资源线索行、走近采集闭环、延迟刷新（forceRespawn调试钩子触发）；
// 奖励数值边界与刷新周期数值由桩环境单测覆盖（套件80）。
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

ok('资源钩子可用', await page.evaluate(() => typeof window.__exploreRes === 'function' && !!window.__exploreDebug && typeof window.__exploreDebug.forceRespawn === 'function'));
const nodes = await page.evaluate(() => window.__exploreRes());
ok('进场铺4个资源节点（实际' + nodes.length + '个）', nodes.length === 4);

// 打开面板验证资源线索行
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(500);
const panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含最近资源线索行（0441）', panelHtml.includes('最近资源') && panelHtml.includes('约'));

// 传送到最近资源节点旁1米（采集半径2米内），探索tick每秒跑一次
await page.evaluate(nodes => {
  const n = nodes[0], a = Math.random() * Math.PI * 2;
  window.__gw3d_setPlayer(n.x + Math.sin(a) * 1, n.z + Math.cos(a) * 1);
}, nodes);
await sleep(2500);
const toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('采集资源')); return t ? t.textContent : ''; });
ok('走近资源节点自动采集并提示（' + (toastTxt || '无toast') + '）', /采集资源 \+\d+金币/.test(toastTxt));
const after = await page.evaluate(() => window.__exploreRes().length);
ok('采集后场上剩3个节点（未即时补位，实际' + after + '个）', after === 3);

// 0446：forceRespawn 立即到期 → 下一次tick补刷回4个
await page.evaluate(() => window.__exploreDebug.forceRespawn());
await sleep(2500);
const respawned = await page.evaluate(() => window.__exploreRes().length);
ok('刷新周期到期后节点补回4个（实际' + respawned + '个）', respawned === 4);

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
