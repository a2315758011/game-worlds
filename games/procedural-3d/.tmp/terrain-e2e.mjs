// 地形识别 E2E（第96轮，玩法优化0221）：terrainAware:true 怪追击遇阻提前侧移；沙盒可行走区为凸方形（放置方块不参与阻挡），绕行决策由桩环境单测覆盖，本E2E验证真浏览器接线与追击闭环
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

// 刷地形识别怪：默认近战 + terrainAware:true
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-terr', name: 'E2E地形怪', cur: 'slime', attrs: { hp: 60, atk: 0, spd: 1.2 }, terrainAware: true, size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('地形识别怪刷出成功', spawned === true);

let mon = null;
for (let i = 0; i < 15 && !mon; i++) { await page.waitForTimeout(2000); mon = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
ok('配置接线生效（terrainAware=true回传）', !!mon && mon.terrainAware === true);
if (!mon) { console.log('E2E结果: ' + results.filter(r => r[1]).length + '/' + results.length + ' 通过'); process.exit(1); }

// 拉开距离再验证追击：刷怪点固定在玩家旁2.5米，读钩子前怪可能已进攻击循环；自适应长按按键（软渲染游戏时间≈真实1/5）拉到dist≥5
const distOf = (m) => Math.hypot(m.x - m.px, m.z - m.pz);
const keys = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];
let dNow = distOf(await page.evaluate(() => window.__tdMonsters()[0]));
for (const k of keys) {
  if (dNow >= 5) break;
  await page.keyboard.down(k);
  let stalled = 0, prev = dNow;
  for (let i = 0; i < 12 && dNow < 5; i++) {
    await page.waitForTimeout(1000);
    dNow = distOf(await page.evaluate(() => window.__tdMonsters()[0]));
    stalled = dNow > prev + 0.05 ? 0 : stalled + 1;
    prev = dNow;
    if (stalled >= 4) break; // 撞墙或无效方向，换向
  }
  await page.keyboard.up(k);
}
ok('玩家已拉开距离（dist≥5，实际 ' + dNow.toFixed(2) + '）', dNow >= 5);

// 追击闭环：玩家站桩，怪从≥5米追近（软渲染下spd1.2≈0.4m/s真实，预留120s）
const d0 = dNow;
let stuck = 0, prev = d0;
for (let i = 0; i < 60 && dNow >= 2.2; i++) {
  await page.waitForTimeout(2000);
  const m = await page.evaluate(() => window.__tdMonsters()[0]);
  dNow = distOf(m);
  stuck = dNow < prev + 0.02 ? stuck + 1 : 0; // 长期不动计数（区分卡死与正常接近）
  prev = dNow;
}
ok('追击正常推进（dist ' + d0.toFixed(2) + '→' + dNow.toFixed(2) + '，未卡死）', dNow < d0 && stuck < 25);
ok('收敛进入攻击距离（dist<2.2，实际 ' + dNow.toFixed(2) + '）', dNow < 2.2);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
