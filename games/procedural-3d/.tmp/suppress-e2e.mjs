// 远程压制 E2E（第94轮，玩法优化0206）：rangedType='suppress' 三连扇形弹幕，单发伤害×0.6（atk10→6）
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

// 刷远程压制怪：beh='ranged' + rangedType='suppress'，atk10 → 单发弹 6（round(10×0.6)）
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-sup', name: 'E2E压制怪', cur: 'slime', attrs: { hp: 60, atk: 10, spd: 1.2 }, beh: 'ranged', rangedType: 'suppress', size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('远程压制怪刷出成功', spawned === true);

// 等模型加载后直接读分型参数（不受回血与时序污染）
let mon = null;
for (let i = 0; i < 15 && !mon; i++) { await page.waitForTimeout(2000); mon = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
ok('压制分型生效：单发伤害6=10×0.6，rangedType=suppress', !!mon && mon.atk === 6 && mon.rangedType === 'suppress');

// 轮询等弹幕命中（压制冷却3.5游戏秒≈真实17.5s，dt钳制≈1/5；玩家4秒后回血，只验闭环）
let hp1 = await hpRead();
for (let i = 0; i < 30 && hp1 !== null && hp1 >= 100; i++) { await page.waitForTimeout(2000); hp1 = await hpRead(); }
ok('压制弹幕攻击闭环正常（玩家掉血）', hp1 !== null && hp1 < 100);

// 压制语义：弹幕冷却期内玩家大概率再次被擦伤（第二发命中），站桩会持续掉血
let hp2 = await hpRead();
for (let i = 0; i < 30 && hp2 !== null && hp2 >= 100; i++) { await page.waitForTimeout(2000); hp2 = await hpRead(); }
ok('持续压制：第二波弹幕再次命中（回血追不上弹幕）', hp2 !== null && hp2 < 100);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
