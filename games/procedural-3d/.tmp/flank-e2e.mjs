// 侧翼包抄 E2E（第95轮，玩法优化0216）：flank:true 追击带横向分量绕行（弧度0.6），接近4米内转直取
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8899';
const results = [];
const ok = (name, cond) => { results.push([name, !!cond]); console.log((cond ? '✓ ' : '✗ ') + name); };

const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);

const hasSpawn = await page.evaluate(() => typeof window.__tdSpawnOne === 'function');
ok('刷怪钩子可用', hasSpawn);

// 刷包抄怪：beh 默认近战 + flank:true，spd 1.2（慢速便于采样轨迹）
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-flank', name: 'E2E包抄怪', cur: 'slime', attrs: { hp: 60, atk: 8, spd: 1.2 }, flank: true, size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('包抄怪刷出成功', spawned === true);

let mon = null;
for (let i = 0; i < 15 && !mon; i++) { await page.waitForTimeout(2000); mon = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
ok('翼侧已随机分配（flankSide=±1）', !!mon && (mon.flankSide === 1 || mon.flankSide === -1));
if (!mon) { console.log('E2E结果: ' + results.filter(r => r[1]).length + '/' + results.length + ' 通过'); process.exit(1); }

// 自适应拉开距离：依次试 KeyW/S/A/D，按住并轮询（软渲染游戏时间≈真实1/5，需长按），直到玩家与怪距离≥5
const dist2 = (m) => { const dx = m.x - m.px, dz = m.z - m.pz; return Math.hypot(dx, dz); };
const keys = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];
let dNow = dist2(await page.evaluate(() => window.__tdMonsters()[0]));
for (const k of keys) {
  if (dNow >= 5) break;
  await page.keyboard.down(k);
  let stalled = 0, prev = dNow;
  for (let i = 0; i < 12 && dNow < 5; i++) {
    await page.waitForTimeout(1000);
    dNow = dist2(await page.evaluate(() => window.__tdMonsters()[0]));
    stalled = dNow > prev + 0.05 ? 0 : stalled + 1;
    prev = dNow;
    if (stalled >= 4) break; // 该方向撞墙或无效，换向
  }
  await page.keyboard.up(k);
}
ok('玩家已拉开距离（dist≥5，实际 ' + dNow.toFixed(2) + '）', dNow >= 5);

// 采样怪移动轨迹：每秒取怪位置，对相邻点算移动方向与指向玩家方位角的夹角正弦
const samples = [];
for (let i = 0; i < 25; i++) {
  const m = await page.evaluate(() => { const x = window.__tdMonsters()[0]; return { x: x.x, z: x.z, px: x.px, pz: x.pz }; });
  samples.push(m);
  await page.waitForTimeout(1000);
}
let maxSin = 0, converged = 1e9;
for (let i = 1; i < samples.length; i++) {
  const a = samples[i - 1], b = samples[i];
  const mx = b.x - a.x, mz = b.z - a.z;
  const ml = Math.hypot(mx, mz);
  if (ml < 0.02) continue; // 未移动
  const tx = a.px - a.x, tz = a.pz - a.z;
  const tl = Math.hypot(tx, tz) || 1;
  const sin = Math.abs((mx / ml) * (tz / tl) - (mz / ml) * (tx / tl));
  const dNow = Math.hypot(a.x - a.px, a.z - a.pz);
  if (dNow > 4) maxSin = Math.max(maxSin, sin); // 只统计包抄区（dist>FLANK_NEAR）
  converged = Math.min(converged, Math.hypot(b.x - b.px, b.z - b.pz));
}
ok('包抄轨迹偏转（dist>4期间 max sin=' + maxSin.toFixed(3) + ' > 0.25）', maxSin > 0.25);
ok('最终收敛直取（dist<2.2，实际 ' + converged.toFixed(2) + '）', converged < 2.2);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
