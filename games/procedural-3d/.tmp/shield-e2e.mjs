// 护盾怪 E2E（第92轮，玩法优化0211）：技能打盾→格挡吸收→破盾掉血→击杀闭环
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

const hooks = await page.evaluate(() => ({
  spawn: typeof window.__tdSpawnOne === 'function',
  mons: typeof window.__tdMonsters === 'function',
  skill: typeof window.__tdSkill === 'function',
}));
ok('调试钩子可用', hooks.spawn && hooks.mons && hooks.skill);

// 刷护盾怪：hp40 + shield0.5（盾20）
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-shield', name: 'E2E盾怪', cur: 'slime', attrs: { hp: 40, atk: 8, spd: 1.2 }, shield: 0.5, size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('护盾怪刷出成功', spawned === true);

// 等模型异步加载
let mon = null;
for (let i = 0; i < 15 && !mon; i++) { await page.waitForTimeout(2000); mon = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
ok('盾可观测（20=40×50%）', !!mon && mon.shield === 20 && mon.hp === 40);

// 第一发技能 dmg30：盾吸20破盾，剩余10扣血 → hp 40→30
const after1 = await page.evaluate(() => {
  const m = window.__tdMonsters()[0]; if (!m) return null;
  window.__tdSkill(0, m.x, m.z, 0);
  return window.__tdMonsters()[0];
});
ok('破盾前伤害先扣盾（盾0/血40→30，未被穿透秒杀）', after1 && after1.shield === 0 && after1.hp === 30);

// 第二发技能 dmg30：无盾直伤 → hp 30→0 击杀
await page.waitForTimeout(1000);
await page.evaluate(() => {
  const m = window.__tdMonsters()[0]; if (!m) return;
  window.__tdSkill(0, m.x, m.z, 0);
});
await page.waitForTimeout(1500);
const gone = await page.evaluate(() => window.__tdMonsters().length === 0);
ok('破盾后正常掉血并击杀（怪已移除）', gone);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
