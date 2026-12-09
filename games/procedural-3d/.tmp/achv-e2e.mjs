// 隐藏成就目标 E2E（第110轮，玩法优化0516六项不预告成就达成即揭示）：
// 进场0解锁 → 面板成就行 → 真浏览器开箱计数解锁 → toast揭示 → 存档清洗重进不重复发奖。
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

// 进场：成就全未解锁，钩子可读
const a0 = await page.evaluate(() => window.__exploreAchv());
ok('进场成就全未解锁（实际 ' + JSON.stringify(a0 && a0.unlocked) + '）', a0 && Array.isArray(a0.unlocked) && a0.unlocked.length === 0);

// 面板：隐藏成就数量行（不揭示内容）
await page.evaluate(() => { const b = document.querySelector('#exploreBox button'); if (b) b.click(); });
await sleep(1500);
const panelHtml = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板含隐藏成就数量行且不泄露成就内容', panelHtml.includes('隐藏成就：已解锁 0/6') && !panelHtml.includes('藏宝猎人'));

// 真浏览器开箱：传送到宝箱旁开箱，重复至3次解锁藏宝猎人
// 2026-12-09维护：toast单槽1.1s即消失，开箱后sleep(2500)会错过显示窗口，改用页内观察器记录toast历史
await page.evaluate(() => { const el = document.querySelector('#toast'); window.__toastLog = []; if (el) new MutationObserver(() => { if (el.textContent) window.__toastLog.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true }); });
for (let i = 0; i < 6; i++) {
  const unlocked = await page.evaluate(() => window.__exploreAchv().unlocked.includes('chest3'));
  if (unlocked) break;
  const c = await page.evaluate(() => { const cs = window.__exploreChests(); return cs && cs[0] ? cs[0] : null; });
  if (!c) break;
  await page.evaluate(p => window.__gw3d_setPlayer(p.x, p.z), c);
  await sleep(2500);
}
const a1 = await page.evaluate(() => window.__exploreAchv());
ok('真浏览器开3箱解锁藏宝猎人（实际 ' + JSON.stringify(a1.unlocked) + '）', a1.unlocked.includes('chest3'));

// toast 揭示提示出现过（读观察器历史）
const allLogs = await page.evaluate(() => window.__toastLog || []);
const toastTxt = await page.evaluate(() => (window.__toastLog || []).find(t => t.includes('隐藏成就解锁')) || '');
ok('解锁时出现揭示toast（' + (toastTxt || '无toast') + '）', toastTxt.includes('隐藏成就解锁'));

// 面板数量行更新
await sleep(1500);
const panelHtml2 = await page.evaluate(() => { const p = document.querySelector('#exploreBox div'); return p ? p.innerHTML : ''; });
ok('面板成就数量行更新为1/6', panelHtml2.includes('已解锁 1/6'));

// 存档清洗：注入非法档位后整页重进（reload 重走 initExplore），只留合法项且不重复发奖
await page.evaluate(() => {
  const raw = localStorage.getItem('gw3d_explore_achv_v1');
  localStorage.setItem('gw3d_explore_achv_v1', JSON.stringify([...JSON.parse(raw), 'bogus', 123]));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
const a2 = await page.evaluate(() => window.__exploreAchv());
ok('重进清洗非法档位只留合法项（实际 ' + JSON.stringify(a2 && a2.unlocked) + '）', a2 && a2.unlocked.length === 1 && a2.unlocked[0] === 'chest3');

ok('无页面错误', errors.length === 0);
if (errors.length) console.log('页面错误：', errors.slice(0, 3));

const pass = results.filter(r => r[1]).length;
console.log(`\nE2E 结果: ${pass}/${results.length}`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
