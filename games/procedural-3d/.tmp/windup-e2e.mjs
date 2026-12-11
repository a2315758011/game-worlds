// 近战攻击前摇 E2E（第90轮，玩法优化0231）：刷史莱姆验证攻击闭环仍工作+无页面错误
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

// 确认战斗模块钩子在线（admin 初始化后挂载）
const hasSpawn = await page.evaluate(() => typeof window.__tdSpawnOne === 'function');
ok('怪物生成钩子可用', hasSpawn);

// 玩家 HP 观测入口（战斗HUD血条宽度）
const hpRead = () => page.evaluate(() => {
  const el = document.getElementById('cbHp');
  return el ? parseFloat(el.style.width) : null; // 百分比
});
const hp0 = await hpRead();
ok('战斗HUD血条可读', hp0 !== null);

// 刷一只史莱姆（含 cur 完整配置），它会追击玩家
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-slime', name: 'E2E史莱姆', cur: 'slime', attrs: { hp: 60, atk: 8, spd: 1.2 }, size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('史莱姆刷出成功', spawned === true);

// 轮询等待首次受击（走近+前摇0.45s，软渲染dt钳制时间流速约1/5，给足真实时间）
let hp1 = await hpRead();
for (let i = 0; i < 25 && hp1 !== null && hp1 >= 100; i++) { await page.waitForTimeout(2000); hp1 = await hpRead(); }
ok('玩家受到攻击（前摇后结算正常，闭环未破坏）', hp1 !== null && hp1 < 100);

// 轮询等待第二次掉血（攻击CD1.5s+前摇0.45s，游戏时间约2s≈真实10s+）
let hp2 = hp1;
for (let i = 0; i < 22 && hp2 !== null && hp2 >= hp1; i++) { await page.waitForTimeout(2000); hp2 = await hpRead(); }
ok('攻击持续生效（前摇周期性结算）', hp2 !== null && hp2 < hp1);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
