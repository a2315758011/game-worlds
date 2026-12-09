// 可破坏弱点 E2E（第129轮，玩法优化0246精英弱点承伤破坏减攻）：
// 页面实例 BEH_CONSTS 破坏参数 → weakBackHit 纯函数数学（背后命中/正面不命中）→ 战斗模块状态可读 → 无页面错误。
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

// 1) 页面实例：BEH_CONSTS 弱点破坏参数与 weakBackHit 纯函数数学
const r = await page.evaluate(async () => {
  const c = await import('./dlc/tower-defense/combat.js');
  const K = c.BEH_CONSTS;
  // 怪物面向 ry=0（朝 -z），玩家在其 -z 侧=背后命中；+z 侧=正面不命中
  const back = c.weakBackHit(0, 10, 10, 10, 8);   // 玩家在怪 z-2（背后）
  const front = c.weakBackHit(0, 10, 10, 10, 12); // 玩家在怪 z+2（正面）
  return { ratio: K.WEAK_BREAK_RATIO, mul: K.WEAK_BREAK_ATK_MUL, backMult: K.WEAK_BACK_MULT, back, front };
});
ok('破坏阈值15%最大生命，破坏后攻击×0.8', r.ratio === 0.15 && r.mul === 0.8);
ok('弱点双倍伤保留（0236不受影响）', r.backMult === 2);
ok('weakBackHit 背后命中为真', r.back === true);
ok('weakBackHit 正面不命中', r.front === false);

// 2) 战斗模块在页面实例中健康（弱点破坏逻辑所在受击结算已随世界运行）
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
