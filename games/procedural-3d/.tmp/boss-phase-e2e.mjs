// 多阶段Boss战 E2E（第128轮，玩法优化0241多阶段Boss战+0251转换窗口）：
// 页面实例 import combat.js → makeBossPhases 阶段表数学 → BOSS_PHASES 顶层初始化不抛错 → 战斗模块状态可读 → 无页面错误。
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

// 1) 页面实例：makeBossPhases 阶段表数学
const ph = await page.evaluate(async () => {
  const c = await import('./dlc/tower-defense/combat.js');
  const p = c.makeBossPhases();
  return { len: p.length, at1: p[1].at, at2: p[2].at, s1: p[1].spdMul, a1: p[1].atkMul, s2: p[2].spdMul, a2: p[2].atkMul, label1: p[1].label, label2: p[2].label, base0: p[0].spdMul === 1 && p[0].atkMul === 1 };
});
ok('阶段表共3档，阈值66%/33%', ph.len === 3 && ph.at1 === 0.66 && ph.at2 === 0.33);
ok('第2阶段 速度×1.25/攻击×1.15 且带提示词', ph.s1 === 1.25 && ph.a1 === 1.15 && ph.label1.length > 0);
ok('末档=原狂暴终值 速度×1.5/攻击×1.3', ph.s2 === 1.5 && ph.a2 === 1.3);
ok('首阶段为基础属性（倍率1）', ph.base0);

// 2) 战斗模块在页面实例中健康（阶段转换逻辑所在 tick 已随世界运行）
const stats = await page.evaluate(async () => {
  const c = await import('./dlc/tower-defense/combat.js');
  const s = c.combatStats();
  return { hp: s.hp, max: s.maxhp };
});
ok('战斗模块状态可读（hp=' + stats.hp + '/' + stats.max + '）', stats.max >= 100 && stats.hp > 0);

// 3) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
