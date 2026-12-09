// 近战分型 E2E（第93轮，玩法优化0201）：重击型怪前摇0.8s、单击伤害×1.8（atk8→14）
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

const hpRead = () => page.evaluate(() => { const el = document.getElementById('cbHp'); return el ? parseFloat(el.style.width) : null; });
ok('战斗HUD血条可读', (await hpRead()) !== null);

// 刷重击型怪：atk8 → 单击应掉 14 血（round(8×1.8)）
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-heavy', name: 'E2E重击怪', cur: 'slime', attrs: { hp: 60, atk: 8, spd: 1.2 }, meleeType: 'heavy', size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('重击型怪刷出成功', spawned === true);

// 等模型加载后直接读分型参数（atk/前摇时长不受回血与时序污染）
let mon = null;
for (let i = 0; i < 15 && !mon; i++) { await page.waitForTimeout(2000); mon = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
ok('分型生效：攻击力14=8×1.8，前摇0.8s', !!mon && mon.atk === 14 && mon.windupDur === 0.8);

// 轮询等首击（走近+重击前摇0.8s，dt钳制时间流速≈1/5，给足真实时间）；玩家4秒后开始回血，只验闭环不断言具体数值
let hp1 = await hpRead();
for (let i = 0; i < 30 && hp1 !== null && hp1 >= 100; i++) { await page.waitForTimeout(2000); hp1 = await hpRead(); }
ok('重击型怪攻击闭环正常（玩家掉血）', hp1 !== null && hp1 < 100);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
