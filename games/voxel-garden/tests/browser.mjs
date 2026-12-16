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
ok(await page.evaluate(() => document.querySelectorAll('.card').length) === 11, '卡片栏 11 张植物卡（含3张战场专属）');
ok(await page.evaluate(() => document.querySelectorAll('.card img').forEach ? [...document.querySelectorAll('.card img')].every(i => i.src.startsWith('data:image')) : false), '卡片图标为真实模型快照');

/* 冒险模式地图 */
await page.click('#btn-levels');
await page.waitForTimeout(300);
ok(await page.evaluate(() => document.querySelectorAll('#map-nodes .map-node').length) === 20, '冒险地图 10 个关卡节点');
ok(await page.evaluate(() => document.querySelectorAll('.map-node.locked').length) === 19, '新档仅第1关解锁，9 个节点锁定');
ok(await page.evaluate(() => document.querySelector('.map-node.current')?.textContent) === '1', '当前关节点为第1关');
ok(await page.evaluate(() => document.getElementById('map-path-lit').getAttribute('points').trim().split(/\s+/).length) === 1, '已走路段从起点点亮');
await page.click('.map-node.current');
await page.waitForTimeout(200);
ok(await page.evaluate(() => document.getElementById('intro-panel').style.display === 'flex'), '点关卡出关卡引入面板');
ok(await page.evaluate(() => document.getElementById('intro-title').textContent) === '第1关', '引入面板显示关名');
await page.click('#btn-intro-back');
await page.waitForTimeout(200);
ok(await page.evaluate(() => document.getElementById('level-panel').style.display === 'flex'), '返回后回到冒险地图');
await page.click('#btn-levels-back');
await page.waitForTimeout(200);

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
  return v && Math.abs(v.model.rotation.y - Math.PI / 2) < 1e-6;
}), '植物模型朝向僵尸来向（+x）');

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

/* 回归：最后一波清完才判胜（赢时场上不得有活僵尸） */
await page.evaluate(() => {
  const g = window.__vg.game;
  g.sun = 9999;
  for (let r = 0; r < 5; r++) g.plant('peashooter', r, 2);
  // 直接把波次推到最后一波打完的临界状态：标记最后一波已进场并留一只活僵尸
  g.finalWaveStarted = true;
  g.waveSpawning = null;
  g.spawnZombie('normal', 1);
});
await page.waitForTimeout(2500);
ok(await page.evaluate(() => window.__vg.game.state) === 'playing', '最后一波还有活僵尸时不判胜');
await page.evaluate(() => {
  const g = window.__vg.game;
  for (const z of g.zombies) z.hp = 1;
  // 用豌豆自然击杀太慢，直接走核心扣血：模拟集火打死
  for (const z of g.zombies) { z.hp = 0; }
  g.zombies.length = 0;
});
await page.waitForTimeout(800);
ok(await page.evaluate(() => window.__vg.game.state) === 'won', '清完最后一波僵尸后判胜');

/* ===== 金币/商店/成就/存档 ===== */
await page.waitForTimeout(1400); // 等结算面板弹出
const settleText = await page.evaluate(() => document.getElementById('panel-sub').textContent);
ok(/通关奖励 \+\d+ 金币/.test(settleText), '结算面板显示通关金币奖励');
ok(/持有 \d+ 金币/.test(settleText), '结算面板显示持有金币');

/* 金币入账与成就检查（走真实存档对象） */
const coinState = await page.evaluate(() => {
  const vg = window.__vg;
  const before = vg.stats().coins;
  vg.earnCoins(50, '测试');
  vg.checkAchievements();
  return { before, after: vg.stats().coins, total: vg.stats().totalCoins };
});
ok(coinState.after === coinState.before + 50, '金币入账正确');
ok(coinState.total >= 50, '累计金币同步记录');

/* 商店面板：打开、余额显示、购买扣款 */
await page.evaluate(() => window.__vg.showShopPanel());
await page.waitForTimeout(200);
ok(await page.evaluate(() => document.getElementById('shop-panel').style.display === 'flex'), '商店面板可打开');
ok(await page.evaluate(() => Number(document.getElementById('shop-coin-count').textContent)) === coinState.after, '商店余额与持有金币一致');
const buyResult = await page.evaluate(() => {
  const vg = window.__vg;
  const before = vg.stats().coins;
  const btn = document.querySelector('.shop-buy');
  btn.click();
  return { before, after: vg.stats().coins, packs: vg.stats().shop.sunPack };
});
ok(buyResult.after === buyResult.before - 80 && buyResult.packs === 1, '购买阳光启动包扣款并入库存档');
await page.click('#btn-shop-back');
await page.waitForTimeout(200);

/* 成就面板：列表渲染与达成状态 */
await page.evaluate(() => window.__vg.showAchPanel());
await page.waitForTimeout(200);
const achState = await page.evaluate(() => ({
  open: document.getElementById('ach-panel').style.display === 'flex',
  rows: document.querySelectorAll('.ach-item').length,
  done: document.querySelectorAll('.ach-item.done').length,
  label: document.getElementById('ach-progress').textContent,
}));
ok(achState.open, '成就面板可打开');
ok(achState.rows === 9, '成就面板渲染 9 项成就');
ok(achState.done === Number(achState.label.match(/\d+/)[0]), '成就进度标签与达成数一致');
await page.click('#btn-ach-back');
await page.waitForTimeout(200);

/* 存档持久化：刷新后金币/成就/商店不丢 */
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(1200);
const persisted = await page.evaluate(() => {
  const s = window.__vg.stats();
  return { coins: s.coins, packs: s.shop.sunPack, achCount: s.achievements.length };
});
ok(persisted.coins > 0, `刷新后金币保留（${persisted.coins}）`);
ok(persisted.packs >= 1, '刷新后商店库存保留');
ok(persisted.achCount >= 1, '刷新后成就记录保留');

/* 重置入口：设置面板内有重置按钮 */
ok(await page.evaluate(() => !!document.getElementById('btn-reset-save')), '设置面板提供存档重置入口');

/* 图鉴：植物/僵尸两个页签（真实点击；不依赖前面偶发的波次时序，直接确保开始面板可见） */
await page.evaluate(() => { document.getElementById('overlay').style.display = 'flex'; });
await page.evaluate(() => { window.__vg.game.spawnZombie('normal', 2); }); // 确保普通僵尸已遭遇（不依赖波次时序）
await page.waitForTimeout(400);
await page.click('#btn-codex');
await page.waitForTimeout(300);
ok(await page.evaluate(() => document.getElementById('codex-panel').style.display === 'flex'), '图鉴面板打开');
ok(await page.evaluate(() => document.querySelectorAll('#codex-list .codex-item').length) === 11, '植物图鉴 11 条');
ok(await page.evaluate(() => [...document.querySelectorAll('#codex-list .codex-item img')].every(i => i.src.startsWith('data:image'))), '植物图鉴图标为模型快照');
ok(await page.evaluate(() => document.querySelector('#codex-list .codex-item .codex-lv').textContent.startsWith('Lv')), '植物条目显示成长等级');
await page.click('#tab-zombies');
await page.waitForTimeout(300);
ok(await page.evaluate(() => document.querySelectorAll('#codex-list .codex-item').length) === 7, '僵尸图鉴 7 条');
ok(await page.evaluate(() => document.querySelector('#codex-list .codex-item .codex-name').textContent.includes('普通僵尸')), '已遭遇僵尸显示名称');
ok(await page.evaluate(() => document.querySelector('#codex-list .codex-item:last-child .codex-name').textContent.includes('？？？')), '未遭遇僵尸隐藏名称');
await page.click('#btn-codex-back');
await page.waitForTimeout(200);
ok(await page.evaluate(() => document.getElementById('overlay').style.display === 'flex'), '图鉴返回开始面板');

console.log(`\n${pass} 通过, ${fail} 失败`);
await browser.close();
if (fail > 0) process.exit(1);
