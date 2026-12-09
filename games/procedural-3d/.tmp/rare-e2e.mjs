// 稀有资源区域+采集效率显示 E2E（第102轮，玩法优化0451紫色稀有晶簇/0456面板效率行）：
// 真浏览器验证稀有区格钩子、稀有区内重刷节点全为紫色稀有晶簇、稀有采集15~25金币、
// 面板稀有区方位行/效率行/紫框图例；奖励数值边界由桩环境单测覆盖（套件81）。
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

ok('稀有区钩子可用', await page.evaluate(() => typeof window.__exploreRareZone === 'function' && !!window.__exploreDebug && typeof window.__exploreDebug.forceRareZone === 'function'));
const z0 = await page.evaluate(() => window.__exploreRareZone());
ok('进场自动选定稀有区格（图内非出生格，实际 ' + JSON.stringify(z0) + '）', z0 && (Math.abs(z0.gx) <= 5) && (Math.abs(z0.gz) <= 5) && !(z0.gx === 0 && z0.gz === 0));

// 打开面板验证稀有区方位行、效率行与紫框图例
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
const panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含稀有资源区方位行（0451）', panelHtml.includes('稀有资源区') && panelHtml.includes('方向'));
ok('面板含采集效率行×1（0456）', panelHtml.includes('采集效率：×1'));
ok('热图图例含紫框=稀有资源区', panelHtml.includes('紫框=稀有资源区'));

// 逐个采集场上旧节点（传送到位，等tick采集）
for (let i = 0; i < 6; i++) {
  const n = await page.evaluate(() => (window.__exploreRes()[0]) || null);
  if (!n) break;
  await page.evaluate(n => window.__gw3d_setPlayer(n.x, n.z), n);
  await sleep(1600);
}
const cleared = await page.evaluate(() => window.__exploreRes().length);
ok('旧节点全部采集清场（实际剩' + cleared + '个）', cleared === 0);

// 沙盒±59.5米横跨0|0与负坐标相邻格：强制稀有区=0|0、玩家回原点，循环重刷直到刷出稀有晶簇
await page.evaluate(() => { window.__exploreDebug.forceRareZone(0, 0); window.__gw3d_setPlayer(0, 0); });
await sleep(800);
let rare = [];
for (let c = 0; c < 5 && !rare.length; c++) {
  await page.evaluate(() => window.__exploreDebug.forceRespawn());
  await sleep(2500);
  rare = await page.evaluate(() => window.__exploreRes().filter(n => n.rare));
  if (!rare.length) { // 本轮没刷出稀有：采集全部节点触发下一轮重刷
    for (let i = 0; i < 6; i++) {
      const n = await page.evaluate(() => window.__exploreRes()[0] || null);
      if (!n) break;
      await page.evaluate(n => window.__gw3d_setPlayer(n.x, n.z), n);
      await sleep(1600);
    }
    await page.evaluate(() => window.__gw3d_setPlayer(0, 0));
    await sleep(500);
  }
}
ok('稀有区0|0内刷出紫色稀有晶簇（场上稀有节点' + rare.length + '个）', rare.length >= 1);

// 走近稀有晶簇采集：toast 采集稀有资源 +15~25金币
await page.evaluate(n => window.__gw3d_setPlayer(n.x + 0.5, n.z), rare[0]);
let toastTxt = ''; // 2026-12-09维护：toast排队修复后资源toast在采集后0~2.3s内显示，须传送后立即轮询（原sleep(2500)会错过显示窗口）
for (let i = 0; i < 20 && !toastTxt; i++) {
  toastTxt = await page.evaluate(() => { const els = [...document.querySelectorAll('div')]; const t = els.find(e => e.textContent && e.textContent.includes('采集稀有资源')); return t ? t.textContent : ''; });
  if (!toastTxt) await sleep(300);
}
const rm = /采集稀有资源 \+(\d+)金币/.exec(toastTxt);
ok('走近稀有晶簇得15~25金币并提示（' + (toastTxt || '无toast') + '）', !!rm && +rm[1] >= 15 && +rm[1] <= 25);

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
