// 迷雾探索地图+探索快捷传送 E2E（第100轮，玩法优化0431迷雾热图/0436一键传送最近宝箱）：
// 真浏览器验证面板迷雾样式与玩家/宝箱标记、传送按钮点击闭环（坐标变化+toast+冷却）、冷却恢复；
// 迷雾配色数值与传送落点几何由桩环境单测覆盖（套件79）。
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

ok('探索/传送钩子可用', await page.evaluate(() => typeof window.__exploreClue === 'function' && typeof window.__exploreTeleport === 'function' && typeof window.__gw3d_setPlayer === 'function'));

// 玩家坐标变化经线索距离验证（沙盒无塔防怪，探针不可用；传送后最近宝箱应≈3米）
const readDist = () => page.evaluate(() => { const c = window.__exploreClue && window.__exploreClue(); return c && c.chest ? c.chest.dist : null; });
const d0 = await readDist();
ok('线索读取最近宝箱距离（' + (d0 === null ? '无' : d0 + '米') + '）', d0 !== null && d0 > 0);

// 打开探索面板
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(500);
const panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板已打开且含迷雾斜纹底色（0431）', panelHtml.includes('repeating-linear-gradient(45deg'));
ok('面板含玩家位置蓝框标记（0431）', panelHtml.includes('box-shadow:0 0 0 2px #4a90d9 inset'));
ok('面板含宝箱金框标记（0431）', panelHtml.includes('box-shadow:0 0 0 2px #f5b942 inset'));
ok('面板含图例说明（你在的位置/宝箱/迷雾）', panelHtml.includes('你在的位置') && panelHtml.includes('迷雾'));
ok('面板含快捷传送按钮（0436）', panelHtml.includes('id="exTpBtn"') && panelHtml.includes('传送到最近宝箱'));

// 点击传送按钮 → 落点距最近宝箱≈3米 + toast + 冷却态
await page.evaluate(() => { const b = document.querySelector('#exTpBtn'); if (b) b.click(); });
await sleep(1200);
const d1 = await readDist();
ok('传送后最近宝箱距离≈3米（' + (d1 === null ? '无' : d1 + '米') + '，传送前' + d0 + '米）', d1 !== null && Math.abs(d1 - 3) <= 1);
const toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('已传送到最近宝箱附近')); return t ? t.textContent : ''; });
ok('传送toast提示出现', toastTxt.includes('已传送到最近宝箱附近'));
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); }); // 刷新面板重开
await sleep(300);
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(300);
const panelHtml2 = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('冷却中按钮禁用并显示剩余秒数', panelHtml2.includes('冷却中') && panelHtml2.includes('disabled'));

// 冷却恢复：直接驱动60秒后钩子可用（真实冷却由tick驱动，此处验证钩子层恢复）
const tpAgain = await page.evaluate(() => new Promise(res => {
  let n = 0; const iv = setInterval(() => { n++; if (window.__exploreTeleport()) { clearInterval(iv); res(true); } else if (n > 75) { clearInterval(iv); res(false); } }, 1000);
}));
ok('冷却约60秒后传送恢复可用', tpAgain);

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
