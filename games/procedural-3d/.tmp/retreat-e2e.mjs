// 低血撤退 E2E（第91轮，玩法优化0226）：技能打怪至低血→怪恐慌后撤远离，验证玩家攻击→怪掉血→行为反馈闭环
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

// 调试钩子在线：刷怪/读怪/落技能
const hooks = await page.evaluate(() => ({
  spawn: typeof window.__tdSpawnOne === 'function',
  mons: typeof window.__tdMonsters === 'function',
  skill: typeof window.__tdSkill === 'function',
}));
ok('刷怪/读怪/技能调试钩子可用', hooks.spawn && hooks.mons && hooks.skill);

// 刷一只近战怪（hp:40，技能一发30伤害后剩10 < 30%阈值12，触发撤退）
const spawned = await page.evaluate(() => {
  try {
    return window.__tdSpawnOne({ id: 'e2e-retreat', name: 'E2E撤退怪', cur: 'slime', attrs: { hp: 40, atk: 8, spd: 1.2 }, size: { bw: 1.1, bh: 1.2, bd: 1.15, s: 1, mx: 1, my: 1, mz: 1 }, anim: { map: {} }, w: 4 });
  } catch (e) { return 'ERR:' + e.message; }
});
ok('撤退怪刷出成功', spawned === true);

// 等模型异步加载完成（GLTF异步，轮询读怪）
let mon = null;
for (let i = 0; i < 15 && !mon; i++) { await page.waitForTimeout(2000); mon = await page.evaluate(() => (window.__tdMonsters ? window.__tdMonsters()[0] || null : null)); }
ok('怪物可观测（位置/血量可读）', !!mon && mon.maxhp === 40);

// 技能落在怪当前位置（dmg 30），打至低血
const after = await page.evaluate(() => {
  const m = window.__tdMonsters()[0];
  if (!m) return null;
  window.__tdSkill(0, m.x, m.z, 0); // SKILL_DMG[0]: dmg30 r2.6，落点即怪位置必中
  return window.__tdMonsters()[0];
});
ok('技能命中掉血（40→10，低于30%阈值）', after && after.hp === 10);

// 轮询观测后撤：撤退2.5游戏秒（软渲染dt钳制≈真实13s+），怪应远离技能落点
// 怪速1.92米/游戏秒×2.5s≈4.8米位移；期间怪不应再靠近落点
const d0 = Math.hypot(after.x - 0, after.z - 0); // 相对落点起算无意义，改用相对玩家：撤退方向=远离玩家
const distToPlayer = () => page.evaluate(() => {
  const m = window.__tdMonsters()[0]; if (!m) return null;
  const p = window.__gw3d_playerPos ? window.__gw3d_playerPos() : null;
  return p ? Math.hypot(m.x - p.x, m.z - p.z) : Math.hypot(m.x, m.z); // 兜底：相对原点
});
let dStart = await distToPlayer();
let maxD = dStart;
for (let i = 0; i < 20; i++) { await page.waitForTimeout(1500); const d = await distToPlayer(); if (d === null) break; if (d > maxD) maxD = d; }
ok('低血触发后撤（与玩家距离明显拉开）', maxD > dStart + 1.5);

// 撤退是一次性的：血量不再下降（撤退期间不索敌不攻击，且无第二发技能）
const hpStable = await page.evaluate(() => window.__tdMonsters()[0].hp);
ok('撤退后怪仍存活（未被误杀）', hpStable === 10);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
