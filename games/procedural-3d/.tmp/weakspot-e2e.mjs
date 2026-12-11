// 弱点部位 E2E（第97轮，玩法优化0236）：weak:'back' 怪配置接线与受伤结算闭环；沙盒无法控制玩家绕后，背后×2判定由桩环境单测覆盖（同0221取舍），本E2E验证真浏览器接线、正面攻击不误翻倍、掉血闭环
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

// 刷弱点怪：近战 + weak:'back'，atk:0 防玩家被殴致死冻结游戏（第96轮教训）
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-weak', name: 'E2E弱点怪', cur: 'slime', attrs: { hp: 100, atk: 0, spd: 1.2 }, weak: 'back', size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('弱点怪刷出成功', spawned === true);

let mon = null;
for (let i = 0; i < 15 && !mon; i++) { await page.waitForTimeout(2000); mon = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
ok('配置接线生效（weakSpot=back回传）', !!mon && mon.weakSpot === 'back');
if (!mon) { console.log('E2E结果: ' + results.filter(r => r[1]).length + '/' + results.length + ' 通过'); process.exit(1); }

// 等怪进入追击/攻击循环（面向玩家）：此时玩家攻击=正面，伤害不应翻倍
await page.waitForTimeout(6000);
const before = await page.evaluate(() => window.__tdMonsters()[0]);
// 玩家正面放技能1（伤害30，无加成）：怪面向玩家时不该触发弱点×2
await page.evaluate(() => window.__tdSkill(0, window.__tdMonsters()[0].px, window.__tdMonsters()[0].pz, 0));
await page.waitForTimeout(1500);
const after = await page.evaluate(() => window.__tdMonsters()[0]);
const dropped = before.hp - after.hp;
ok('玩家攻击掉血闭环正常（hp ' + before.hp + '→' + after.hp + '）', dropped > 0);
ok('正面攻击未误翻倍（掉血 ' + dropped + '，期望30）', dropped === 30);

// 再补一刀确认结算稳定（第二刀仍30，非60/15）
await page.evaluate(() => window.__tdSkill(0, window.__tdMonsters()[0].px, window.__tdMonsters()[0].pz, 0));
await page.waitForTimeout(1500);
const after2 = await page.evaluate(() => window.__tdMonsters()[0]);
const dropped2 = after.hp - after2.hp;
ok('二次攻击结算稳定（掉血 ' + dropped2 + '，期望30）', dropped2 === 30);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
