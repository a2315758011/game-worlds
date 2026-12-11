// 探索激励 E2E（第98轮，玩法优化0411/0416）：进场铺宝箱、走近开箱得金币、开完别处刷新；发现新区域奖励由桩环境单测覆盖到账逻辑，本E2E验证真浏览器接线与开箱闭环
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

ok('宝箱钩子可用', await page.evaluate(() => typeof window.__exploreChests === 'function'));
const found0 = await page.evaluate(() => (window.__exploreFound ? window.__exploreFound() : -1));
ok('开局区域已点亮（发现计数 ' + found0 + '≥1）', found0 >= 1);
let chests = await page.evaluate(() => window.__exploreChests());
ok('场上常驻3个宝箱（实际 ' + chests.length + '）', chests.length === 3);

// 探针怪：atk:0/spd极低，仅用于读玩家坐标（__tdMonsters 的 px/pz）
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-probe', name: 'E2E探针', cur: 'slime', attrs: { hp: 9999, atk: 0, spd: 0.01 }, size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('探针怪刷出成功', spawned === true);
let probe = null;
for (let i = 0; i < 15 && !probe; i++) { await sleep(2000); probe = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
ok('玩家坐标钩子可用', !!probe);

// 贪心走向最近宝箱：每轮试按一个键3s看距离变化（第145轮：低帧率下1.2s位移低于探针分辨率，加长到3s），选最优方向
const playerPos = () => page.evaluate(() => { const m = window.__tdMonsters()[0]; return [m.px, m.pz]; });
const nearestDist = async () => {
  const [px, pz] = await playerPos();
  chests = await page.evaluate(() => window.__exploreChests());
  return Math.min(...chests.map(c => Math.hypot(c.x - px, c.z - pz)));
};
const keys = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];
let d0 = await nearestDist();
let bestKey = null, bestGain = 0;
for (const k of keys) {
  await page.keyboard.down(k); await sleep(3000); await page.keyboard.up(k);
  const d = await nearestDist();
  const gain = d0 - d;
  if (gain > bestGain) { bestGain = gain; bestKey = k; }
  if (d < 2.5) break;
  d0 = Math.min(d0, d);
}
ok('找到有效移动方向（' + (bestKey || '无') + '，单步推进 ' + bestGain.toFixed(2) + '米）', !!bestKey);

// 第145轮：美术7轮后无头SwiftShader帧率降至约5FPS，dt钳制0.04s使键盘长走预算不可控（90轮仅推进17米）；
// 改用调试传送钩子 __gw3d_setPlayer（与交互传送门同款语义）直接就位最近宝箱旁，验证自动开箱接线本身
let dNow = await nearestDist();
const dStart = dNow;
let opened = false, toastSeen = '';
const tp = await page.evaluate(() => {
  const m = window.__tdMonsters()[0];
  const px = m.px, pz = m.pz;
  const cs = window.__exploreChests();
  let best = null, bd = Infinity;
  for (const c of cs) { const d = Math.hypot(c.x - px, c.z - pz); if (d < bd) { bd = d; best = c; } }
  if (!best) return null;
  window.__gw3d_setPlayer(best.x + 1.0, best.z);
  return { tx: best.x + 1.0, tz: best.z, distBefore: +bd.toFixed(2) };
});
ok('传送钩子就位宝箱旁（' + (tp ? '传送前距离 ' + tp.distBefore + '米' : '失败') + '）', !!tp);
for (let i = 0; i < 20 && !opened; i++) { // 低帧率下开箱tick仍按帧跑，最多等20秒
  await sleep(1000);
  const t = await page.evaluate(() => (document.querySelector('#toast') ? document.querySelector('#toast').textContent : ''));
  if (/开启宝箱/.test(t)) { opened = true; toastSeen = t; }
}
ok('接近宝箱自动开启（dist ' + dStart.toFixed(2) + '→' + dNow.toFixed(2) + '，toast「' + toastSeen + '」）', opened);

const chestsAfter = await page.evaluate(() => window.__exploreChests());
ok('开箱后刷新，场上仍3个（实际 ' + chestsAfter.length + '）', chestsAfter.length === 3);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
