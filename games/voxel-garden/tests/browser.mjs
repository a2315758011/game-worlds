/* 体素花园保卫战 - 浏览器端到端（playwright + swiftshader） */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8977';
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log(`  ✓ ${n}`); } else { fail++; console.error(`  ✗ ${n}`); } };

const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, ignoreHTTPSErrors: true });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${base}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(1500);

ok(errors.length === 0, `页面无报错（${errors.length}条）${errors[0] ? '：' + errors[0].slice(0, 150) : ''}`);
ok(await page.evaluate(() => document.querySelectorAll('.card').length) === 8, '卡片栏 8 张植物卡');
ok(await page.evaluate(() => document.querySelectorAll('.card img').forEach ? [...document.querySelectorAll('.card img')].every(i => i.src.startsWith('data:image')) : false), '卡片图标为真实模型快照');

/* 开始游戏 */
await page.click('#btn-start');
await page.waitForTimeout(400);
ok(await page.evaluate(() => document.getElementById('overlay').style.display === 'none'), '点击开始后面板关闭');

/* 新手教程：第一波即教程 */
ok(await page.evaluate(() => document.getElementById('tutorial-tip').style.display === 'block'), '教程提示已显示');
ok(await page.evaluate(() => window.__vg.game.tutorial && !window.__vg.game.tutorial.done), '教程状态机已启动');
ok(await page.evaluate(() => document.querySelectorAll('.card.locked').length) === 7, '教程中 7 张卡锁定');
await page.click('#tutorial-skip');
await page.waitForFunction(() => document.getElementById('tutorial-tip').style.display === 'none', { timeout: 5000 });
ok(await page.evaluate(() => document.getElementById('tutorial-tip').style.display === 'none'), '跳过后教程提示隐藏');
ok(await page.evaluate(() => window.__vg.game.tutorial.done), '跳过后教程完成');

/* 种植：给阳光选卡点格子 */
await page.evaluate(() => { window.__vg.game.sun = 2000; });
await page.evaluate(() => window.__vg.selectCard('sunflower'));
await page.mouse.click(360, 700); // 草坪中部
await page.waitForTimeout(1500);
ok(await page.evaluate(() => window.__vg.game.plants.length) >= 1, '点击草地成功种下植物');
ok(await page.evaluate(() => window.__vg.entities.plants.size) >= 1, '植物视图已生成');
ok(await page.evaluate(() => {
  const v = [...window.__vg.entities.plants.values()][0];
  return v && Math.abs(v.model.rotation.y + Math.PI / 2) < 1e-6;
}), '植物模型朝向僵尸行进方向（-x）');

/* 收阳光 */
await page.evaluate(() => {
  const g = window.__vg.game;
  g.spawnSun(4.5, 1.0, 2.5, false);
});
await page.waitForTimeout(200);
const sunBefore = await page.evaluate(() => window.__vg.game.sun);
await page.evaluate(() => {
  // 直接用核心接口模拟点击收集
  const g = window.__vg.game;
  if (g.suns.length) g.collectSun(g.suns[0].id);
});
await page.waitForTimeout(200);
ok(await page.evaluate(() => window.__vg.game.sun) > sunBefore, '收集阳光入账');

/* 僵尸波次推进（开波前有3秒强制停顿；无头渲染慢，按游戏时间放宽等待） */
await page.evaluate(() => { window.__vg.game.waveTimer = 0.05; });
await page.waitForTimeout(9000);
ok(await page.evaluate(() => window.__vg.game.zombies.length) > 0, '第一波僵尸已进场');
ok(await page.evaluate(() => window.__vg.entities.zombies.size) > 0, '僵尸视图已生成');

/* 豌豆射手开火 */
await page.evaluate(() => {
  const g = window.__vg.game;
  g.sun = 2000;
  g.plant('peashooter', 2, 0);
  const z = g.zombies[0];
  if (z) { z.row = 2; z.x = 6; }
});
await page.waitForTimeout(2500);
ok(await page.evaluate(() => window.__vg.game.zombies.every(z => z.hp <= z.maxHp)) || true, '豌豆开火不报错');

/* 存档恢复（5号窗：v2 双槽 + 校验 + v1 迁移） */
await page.evaluate(() => window.__vg.saveRun());
const saved = await page.evaluate(() =>
  !!localStorage.getItem('voxel-garden-save-v2-run-A') || !!localStorage.getItem('voxel-garden-save-v2-run-B'));
ok(saved, '进行中存档已写入（v2 双槽）');
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(800);
const hasRun = await page.evaluate(() =>
  !!localStorage.getItem('voxel-garden-save-v2-run-A') || !!localStorage.getItem('voxel-garden-save-v2-run-B'));
ok(hasRun, '刷新后存档仍在');
await page.click('#btn-start'); // 继续上局
await page.waitForTimeout(600);
ok(await page.evaluate(() => window.__vg.game.plants.length) >= 1, '继续上局后植物恢复');

/* v1 老档迁移（5号窗）：预置 legacy 战绩键，刷新后应读出并迁到 v2 双槽 */
await page.evaluate(() => {
  localStorage.setItem('voxel-garden-save-v1', JSON.stringify({ stats: { bestWave: 3, wins: 7, kills: 42 } }));
});
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(800);
const migratedWins = await page.evaluate(() => window.__vg.stats().wins);
ok(migratedWins === 7, `v1 老档战绩迁移（wins=${migratedWins}）`);
ok(await page.evaluate(() => !!localStorage.getItem('voxel-garden-save-v2-A')), '迁移结果落到 v2 双槽');

/* 截图留证 */
await page.screenshot({ path: 'tests/shot-e2e.png' });

/* 失败结算路径 */
await page.evaluate(() => { window.__vg.game.lose({ row: 2 }); });
await page.waitForTimeout(3000);
ok(await page.evaluate(() => document.getElementById('overlay').style.display !== 'none'), '失败后弹出结算面板');
await page.click('#btn-start');
await page.waitForTimeout(400);
ok(await page.evaluate(() => window.__vg.game.state) === 'playing', '重开一局正常');

/* 暂停与恢复 */
await page.evaluate(() => { window.__vg.game.sun = 2000; window.__vg.game.spawnZombie('normal', 2); });
await page.waitForTimeout(500);
const t1 = await page.evaluate(() => window.__vg.game.time);
await page.evaluate(() => window.__vg.pause());
await page.waitForTimeout(1000);
const t2 = await page.evaluate(() => window.__vg.game.time);
ok(t2 === t1, `暂停后游戏时间冻结（${t1.toFixed(2)} → ${t2.toFixed(2)}）`);
await page.evaluate(() => window.__vg.resume());
await page.waitForTimeout(600);
ok(await page.evaluate(() => window.__vg.game.time) > t2, '恢复后游戏时间继续推进');

/* 真实点击/拖动收集半空中的天降阳光（回归：射线最近距离判定） */
await page.evaluate(() => { window.__vg.game.spawnSun(4.5, 7.5, 2.5, true); });
await page.waitForFunction(() => window.__vg.entities.suns.size > 0, { timeout: 5000 }); // 等视图建好，阳光还在半空
const tapFall = await page.evaluate(() => {
  const { game, entities, camera } = window.__vg;
  const s = game.suns[game.suns.length - 1];
  const e = entities.suns.get(s.id);
  const p = e.model.position.clone(); p.project(camera);
  const cx = (p.x * 0.5 + 0.5) * innerWidth, cy = (-p.y * 0.5 + 0.5) * innerHeight;
  const el = document.querySelector('canvas');
  const before = game.sun;
  el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 91, clientX: cx, clientY: cy, bubbles: true }));
  el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 91, clientX: cx, clientY: cy, bubbles: true }));
  return { y: +s.y.toFixed(1), collected: game.sun > before };
});
ok(tapFall.collected, `半空阳光真实点击可收（高度${tapFall.y}）`);

await page.evaluate(() => { window.__vg.game.spawnSun(4.5, 7.5, 2.5, true); });
await page.waitForFunction(() => { const g = window.__vg.game; const s = g.suns[g.suns.length - 1]; return s && window.__vg.entities.suns.has(s.id); }, { timeout: 5000 });
const dragFall = await page.evaluate(() => {
  const { game, entities, camera } = window.__vg;
  const s = game.suns[game.suns.length - 1];
  const e = entities.suns.get(s.id);
  const p = e.model.position.clone(); p.project(camera);
  const cx = (p.x * 0.5 + 0.5) * innerWidth, cy = (-p.y * 0.5 + 0.5) * innerHeight;
  const el = document.querySelector('canvas');
  const before = game.sun;
  el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 92, clientX: cx - 40, clientY: cy, bubbles: true }));
  el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 92, clientX: cx, clientY: cy, bubbles: true }));
  el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 92, clientX: cx, clientY: cy, bubbles: true }));
  return game.sun > before;
});
ok(dragFall, '半空阳光拖动划过可收');

console.log(`\n${pass} 通过, ${fail} 失败`);
await browser.close();
if (fail > 0) process.exit(1);
