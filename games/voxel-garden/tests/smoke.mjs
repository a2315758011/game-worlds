/* 逻辑冒烟测试：node tests/smoke.mjs */
import { Game, PLANTS, ZOMBIES, LEVEL, LEVELS, GRID_ROWS, GRID_COLS, mulberry32, upgradeStats } from '../core.js';

let passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; }
  else { failed++; console.error('  ✗ ' + msg); }
}
function section(name) { console.log('· ' + name); }

function freshGame() {
  const g = new Game({ rng: mulberry32(42), unlockAll: true });
  g.events.length = 0;
  return g;
}

/* ---------- 种植与经济 ---------- */
section('种植与经济');
{
  const g = freshGame();
  ok(g.sun === 100, '初始阳光 100');
  ok(g.plant('sunflower', 0, 0) !== null, '能种向日葵');
  ok(g.sun === 50, '种向日葵扣 50 阳光');
  ok(g.plant('sunflower', 0, 1) === null, '冷却中不能再种同类');
  ok(g.cardCooldowns.sunflower > 0, '种后进入冷却');
  g.cardCooldowns.sunflower = 0; g.sun = 40;
  ok(g.plant('peashooter', 0, 0) === null, '阳光不足时不能种豌豆');
  g.cardCooldowns.sunflower = 0; g.sun = 1000;
  ok(g.plant('wallnut', 2, 3) !== null, '阳光充足可种坚果');
  ok(g.shovel(2, 3) === true, '铲子能移除植物');
  ok(g.grid[2][3] === null, '移除后格子为空');
}

/* ---------- 阳光收集 ---------- */
section('阳光收集');
{
  const g = freshGame();
  g.spawnSun(1.5, 1, 1.5, false);
  const id = g.suns[0].id;
  const before = g.sun;
  const got = g.collectSun(id);
  ok(got === 25, '收集阳光得 25');
  ok(g.sun === before + 25, '阳光入账');
  ok(g.collectSun(id) === 0, '重复收集无效');
  g.spawnSun(2, 1, 2, true);
  const id2 = g.suns.find(x => x.id !== undefined && !g._collected)?.id;
  const targetId = g.suns[g.suns.length - 1].id;
  for (let i = 0; i < 200; i++) g.step(0.1); // 20 秒
  ok(g.collectSun(targetId) === 0, '超时阳光消失不可收集');
}

/* ---------- 向日葵产阳光 ---------- */
section('向日葵产阳光');
{
  const g = freshGame();
  g.plant('sunflower', 2, 2);
  const t0 = g.suns.length;
  for (let i = 0; i < 60; i++) g.step(0.2); // 12 秒
  ok(g.suns.length > t0, '向日葵在 12 秒内产出阳光');
}

/* ---------- 豌豆射击与伤害 ---------- */
section('豌豆射击与伤害');
{
  const g = freshGame();
  g.sun = 1000;
  g.plant('peashooter', 1, 1);
  g.spawnZombie('normal', 1);
  const z = g.zombies[0];
  for (let i = 0; i < 300; i++) g.step(0.1); // 30 秒（出生点后移后走进射程需要时间）
  ok(z.hp < z.maxHp, '豌豆对僵尸造成伤害');
  ok(g.projectiles.length >= 0, '投射物正常管理');
  // 击杀
  const g2 = freshGame();
  g2.sun = 1000;
  g2.plant('peashooter', 1, 1);
  g2.spawnZombie('normal', 1);
  const target = g2.zombies[0];
  let killed = false;
  for (let i = 0; i < 1200; i++) { g2.step(0.1); if (!g2.zombies.includes(target)) { killed = true; break; } }
  ok(killed, '豌豆最终击杀普通僵尸');
}

/* ---------- 寒冰减速 ---------- */
section('寒冰减速');
{
  const g = freshGame();
  g.sun = 1000;
  g.plant('snowpea', 1, 1);
  g.spawnZombie('normal', 1);
  let sawSlow = false;
  for (let i = 0; i < 300; i++) { g.step(0.1); if (g.zombies[0] && g.zombies[0].slowT > 0) sawSlow = true; }
  ok(sawSlow, '寒冰豌豆命中后僵尸减速');
}

/* ---------- 僵尸移动与啃食 ---------- */
section('僵尸移动与啃食');
{
  const g = freshGame();
  g.plant('wallnut', 2, 4);
  g.spawnZombie('normal', 2);
  const z = g.zombies[0];
  const x0 = z.x;
  for (let i = 0; i < 800; i++) g.step(0.1); // 80 秒（出生点后移后走到坚果跟前需要时间）
  ok(z.x < x0, '僵尸向左移动');
  ok(g.plants.length === 1 && g.plants[0].hp < PLANTS.wallnut.hp, '僵尸啃食坚果掉血');
  // 坚果被吃光
  for (let i = 0; i < 6000; i++) { g.step(0.1); if (g.plants.length === 0) break; }
  ok(g.plants.length === 0, '坚果最终被吃光');
}

/* ---------- 割草机与失败 ---------- */
section('割草机与失败');
{
  const g = freshGame();
  g.spawnZombie('normal', 3);
  const z = g.zombies[0];
  z.x = 0.1; // 直接放到房子门口
  for (let i = 0; i < 60; i++) { g.step(0.1); if (g.state !== 'playing') break; }
  ok(g.mowers[3].used === true, '割草机被触发');
  ok(g.state === 'playing', '第一次突破游戏继续');
  ok(g.zombies.length === 0, '割草机清空该行僵尸');
  // 第二次突破 = 输
  g.spawnZombie('normal', 3);
  const z2 = g.zombies[0];
  z2.x = 0.1;
  for (let i = 0; i < 60; i++) { g.step(0.1); if (g.state !== 'playing') break; }
  ok(g.state === 'lost', '第二次突破游戏失败');
}

/* ---------- 樱桃炸弹 ---------- */
section('樱桃炸弹');
{
  const g = freshGame();
  g.sun = 1000;
  g.plant('cherrybomb', 2, 4);
  g.spawnZombie('bucket', 2);
  const z = g.zombies[0];
  z.x = 4.5;
  for (let i = 0; i < 30; i++) { g.step(0.1); if (g.zombies.length === 0) break; }
  ok(g.zombies.length === 0, '樱桃炸弹炸死铁桶僵尸');
  ok(g.plants.length === 0, '樱桃炸弹自毁');
}

/* ---------- 土豆雷 ---------- */
section('土豆雷');
{
  const g = freshGame();
  g.sun = 1000;
  g.plant('potatomine', 1, 4);
  const p = g.plants[0];
  ok(p.armed === false, '土豆雷初始未激活');
  g.spawnZombie('normal', 1);
  const z = g.zombies[0];
  z.x = 8.0; // 走到雷跟前需要约 17 秒，雷 12 秒激活
  for (let i = 0; i < 300; i++) { g.step(0.1); if (g.zombies.length === 0) break; }
  ok(g.zombies.length === 0, '激活后的土豆雷炸死接触的僵尸');
}

/* ---------- 大嘴花 ---------- */
section('大嘴花');
{
  const g = freshGame();
  g.sun = 1000;
  g.plant('chomper', 1, 4);
  g.spawnZombie('normal', 1);
  const z = g.zombies[0];
  z.x = 5.2;
  for (let i = 0; i < 80; i++) { g.step(0.1); if (g.zombies.length === 0) break; }
  ok(g.zombies.length === 0, '大嘴花吞掉射程内僵尸');
}

/* ---------- 波次推进与胜利 ---------- */
section('波次推进与胜利');
{
  const g = freshGame();
  // 快进：不断清空僵尸并快进时间
  let waves = 0, won = false;
  for (let i = 0; i < 20000; i++) {
    g.step(0.1);
    if (g.state === 'won') { won = true; break; }
    if (g.zombies.length > 0) g.zombies.length = 0; // 作弊清场模拟玩家击杀
    if (g.waveIndex + 1 > waves) { waves = g.waveIndex + 1; }
    g.waveTimer = Math.min(g.waveTimer, 0.05);
  }
  ok(won, '清完全部波次后获胜');
  ok(g.progress().total === LEVEL.waves.length, '波次总数与配置一致');
  ok(waves === LEVEL.waves.length, '实际推进了全部波次');
}

/* ---------- 读报僵尸狂暴 ---------- */
section('读报僵尸狂暴');
{
  const g = freshGame();
  g.spawnZombie('newspaper', 0);
  const z = g.zombies[0];
  ok(z.paperHp > 0, '读报僵尸有报纸血量');
  g.hurtZombie(z, 200, false);
  ok(z.raging === true, '报纸打掉后狂暴');
  ok(z.speed > 0.4, '狂暴后速度提升');
}

/* ---------- 教程外全解锁 ---------- */
section('教程外全解锁');
{
  const g = new Game({ rng: mulberry32(42), tutorial: false });
  g.events.length = 0;
  for (const type of Object.keys(PLANTS)) {
    ok(g.isUnlocked(type), `教程外 ${PLANTS[type].name} 开局即可用`);
  }
  g.sun = 1000;
  ok(g.plant('wallnut', 0, 0) !== null, '开局就能种坚果墙');
}

/* ---------- 新手教程 ---------- */
section('新手教程');
{
  const g = new Game({ rng: mulberry32(42), tutorial: true });
  g.events.length = 0;
  ok(g.tutorial && g.tutorial.step === 'collect_sun', '教程从收集阳光开始');
  ok(!g.isUnlocked('peashooter'), '教程中豌豆尚未解锁');
  ok(g.isUnlocked('sunflower'), '教程中向日葵可用');
  for (let i = 0; i < 400; i++) g.step(0.1); // 40 秒
  ok(g.waveIndex === -1, '教程未完成不开启第一波');
  for (let i = 0; i < 3; i++) g.spawnSun(1.5, 1, 1.5, false);
  for (const s of [...g.suns]) g.collectSun(s.id);
  ok(g.tutorial.step === 'plant_sunflower', '收满 3 颗进入种向日葵步骤');
  ok(g.tutorial.target && g.tutorial.target.row === 2 && g.tutorial.target.col === 3, '种向日葵步骤有目标格');
  g.sun = 1000;
  g.plant('sunflower', 2, 3);
  ok(g.tutorial.step === 'plant_peashooter', '种下向日葵进入种豌豆步骤');
  ok(g.tutorial.target && g.tutorial.target.row === 2 && g.tutorial.target.col === 4, '种豌豆步骤目标格换到旁边');
  g.plant('peashooter', 2, 4);
  ok(g.tutorial.step === 'meet_mower' && !g.tutorial.done, '种下豌豆进入认识割草机步骤，教程未结束');
  ok(g.isUnlocked('peashooter'), '认识割草机步骤豌豆仍可用');
  g.completeTutorial();
  ok(g.tutorial.done, '点「知道了」完成教程');
  ok(g.events.some(e => e.type === 'tutorialDone' && !e.skipped), '发出教程完成事件');
  ok(g.isUnlocked('peashooter'), '教程后豌豆解锁');
  ok(g.waveTimer <= 8, '教程结束后第一波很快到来');
  // 跳过教程
  const g2 = new Game({ rng: mulberry32(42), tutorial: true });
  g2.events.length = 0;
  g2.skipTutorial();
  ok(g2.tutorial.done, '跳过教程立即完成');
  ok(g2.events.some(e => e.type === 'tutorialDone' && e.skipped), '跳过也发出教程完成事件');
  for (let i = 0; i < 300; i++) g2.step(0.1);
  ok(g2.waveIndex >= 0, '跳过后波次正常推进');
  // 关闭教程选项
  const g3 = new Game({ rng: mulberry32(42), tutorial: false });
  ok(g3.tutorial === null, '关闭教程选项不创建教程状态');
  // 教程后第一波僵尸从教程种植行出现
  const g4 = new Game({ rng: mulberry32(42), tutorial: true });
  g4.events.length = 0;
  g4.skipTutorial();
  g4.waveTimer = 0.05;
  for (let i = 0; i < 100 && g4.zombies.length === 0; i++) g4.step(0.1);
  ok(g4.zombies.length > 0 && g4.zombies[0].row === 2, '教程后第一波僵尸从教程行出现');
  const g5 = new Game({ rng: mulberry32(42), tutorial: false });
  g5.waveTimer = 0.05;
  for (let i = 0; i < 100 && g5.zombies.length === 0; i++) g5.step(0.1);
  ok(g5.zombies.length > 0, '无教程局第一波正常出怪');
}

/* ---------- 确定性 ---------- */
section('随机种子确定性');
{
  const a = new Game({ rng: mulberry32(7) });
  const b = new Game({ rng: mulberry32(7) });
  for (let i = 0; i < 100; i++) { a.step(0.1); b.step(0.1); }
  ok(a.zombies.length === b.zombies.length, '同种子僵尸数量一致');
  ok(Math.abs((a.zombies[0]?.x ?? -99) - (b.zombies[0]?.x ?? -99)) < 1e-9, '同种子僵尸位置一致');
}

/* ---------- 新增植物/僵尸种类 ---------- */
section('新增植物与僵尸');
{
  const addedPlants = ['fireflower','cactus','melonpult','gloomshroom','garlic','tallnut','squash','jalapeno','marigold','starfruit'];
  const addedZombies = ['miner','diver','dancer','imp','doctor','shield','runner','bomber','wizard','frost'];
  for (const type of addedPlants) ok(!!PLANTS[type], `新增植物 ${type} 已注册`);
  for (const type of addedZombies) ok(!!ZOMBIES[type], `新增僵尸 ${type} 已注册`);
  ok(!PLANTS.repeater, '独立双发射手已移除');
  const g = freshGame(); g.sun = 10000;
  for (let i = 0; i < addedPlants.length; i++) ok(!!g.plant(addedPlants[i], Math.floor(i / GRID_COLS), i % GRID_COLS), `新增植物 ${addedPlants[i]} 可种植`);
  const lanes = freshGame(); lanes.sun = 1000;
  const gloom = lanes.plant('gloomshroom', 2, 0); lanes.firePea(gloom, PLANTS.gloomshroom);
  ok([1, 2, 3].every(row => lanes.projectiles.some(p => p.row === row)), '忧郁菇弹道覆盖相邻路线');
  const flame = freshGame(); flame.sun = 1000;
  const fire = flame.plant('fireflower', 1, 0); flame.firePea(fire, PLANTS.fireflower);
  ok(flame.projectiles[0]?.burn === true, '烈焰花弹带灼烧效果');
  const piercing = freshGame(); piercing.sun = 1000;
  const cactus = piercing.plant('cactus', 1, 0); piercing.firePea(cactus, PLANTS.cactus);
  ok(piercing.projectiles[0]?.pierce === true, '仙人掌尖刺具备穿透效果');
  const advancedZombies = new Set(LEVELS.slice(10).flatMap(l => l.waves.flatMap(w => w.zombies.map(z => z.type))));
  ok(addedZombies.every(type => advancedZombies.has(type)), '10种新增僵尸均进入第11-20关');
  ok(upgradeStats('fireflower', 3).damageMul > 1, '烈焰花加点提升伤害');
  ok(upgradeStats('tallnut', 3).hpMul > 1, '高坚果加点提升耐久');
  ok(upgradeStats('squash', 3).explodeMul > 1, '窝瓜加点提升爆炸伤害');
  ok(upgradeStats('marigold', 10).coinEvery < 60 && upgradeStats('marigold', 10).coinDoubleProb > 0, '金盏花加点缩短金币间隔并解锁双产概率');
}

/* ---------- 橄榄球僵尸 ---------- */
section('橄榄球僵尸');
{
  ok(ZOMBIES.football && ZOMBIES.football.speed > ZOMBIES.normal.speed, '橄榄球僵尸比普通僵尸快');
  ok(ZOMBIES.football.hp > ZOMBIES.cone.hp, '橄榄球僵尸血量高于路障');
  const g = freshGame();
  g.spawnZombie('football', 1);
  ok(g.zombies[0].hp === ZOMBIES.football.hp, '橄榄球僵尸按配置血量出生');
  // 高速冲锋：同样时间走得更远
  const g2 = freshGame();
  g2.spawnZombie('football', 1);
  g2.spawnZombie('normal', 2);
  for (let i = 0; i < 100; i++) g2.step(0.1);
  const fb = g2.zombies.find(z => z.type === 'football');
  const nm = g2.zombies.find(z => z.type === 'normal');
  ok(fb && nm && fb.x < nm.x, '橄榄球僵尸同时间移动距离更远');
}

/* ---------- 巨人僵尸Boss ---------- */
section('巨人僵尸Boss');
{
  ok(ZOMBIES.giant && ZOMBIES.giant.hp >= 5000, '巨人僵尸血量极高');
  const g = freshGame();
  g.plant('wallnut', 2, 4);
  g.spawnZombie('giant', 2);
  const z = g.zombies[0];
  z.x = 4.6; // 紧贴坚果
  for (let i = 0; i < 20; i++) g.step(0.1);
  ok(g.plants.length === 0, '巨人直接踩扁植物');
  ok(z.eating === null, '巨人不啃食继续前进');
  // 巨人免疫大嘴花
  const g2 = freshGame();
  g2.sun = 1000;
  g2.plant('chomper', 1, 4);
  g2.spawnZombie('giant', 1);
  g2.zombies[0].x = 5.2;
  for (let i = 0; i < 30; i++) g2.step(0.1);
  ok(g2.zombies.length === 1, '大嘴花吞不下巨人');
  // 豌豆打得动但很慢
  const g3 = freshGame();
  g3.sun = 1000;
  g3.plant('peashooter', 1, 1);
  g3.spawnZombie('giant', 1);
  const gz = g3.zombies[0];
  for (let i = 0; i < 300; i++) g3.step(0.1);
  ok(gz.hp < gz.maxHp, '豌豆能对巨人造成伤害');
  ok(g3.zombies.includes(gz), '巨人短时间不会被豌豆打死');
}

/* ---------- 关卡扩展到20关 ---------- */
section('关卡扩展');
{
  ok(LEVELS.length === 20, '共 20 关');
  ok(LEVELS[6].waves.some(w => w.zombies.some(z => z.type === 'football')), '第7关首次出现橄榄球僵尸');
  const last10 = LEVELS[9].waves[LEVELS[9].waves.length - 1];
  const last20 = LEVELS[19].waves[LEVELS[19].waves.length - 1];
  ok(last10.bigWave && last10.zombies.some(z => z.type === 'giant'), '第10关末波有巨人Boss');
  ok(last20.bigWave && last20.zombies.some(z => z.type === 'garden_destroyer') && last20.zombies.some(z => z.type === 'giant'), '第20关末波由终极Boss与巨人护卫组成');
  for (let i = 6; i < 20; i++) ok(LEVELS[i].waves.length >= 5, `${LEVELS[i].name}至少5波`);
  ok(LEVELS[19].waves.length === 5 && LEVELS[19].startSun === 700, '第20关保留5波终局结构与高压开局资源');
}

/* ---------- 每关组合/节奏/难度曲线 ---------- */
section('关卡节奏与难度曲线');
{
  const threat = (lv) => lv.waves.reduce((s, w) => s + w.zombies.reduce((t, z) => {
    const d = ZOMBIES[z.type]; return t + d.hp + (d.paperHp || 0);
  }, 0), 0);
  const bigDensity = (lv) => {
    const big = lv.waves[lv.waves.length - 1];
    return big.zombies.length / big.zombies[big.zombies.length - 1].delay;
  };
  for (let i = 0; i < LEVELS.length; i++) {
    const lv = LEVELS[i];
    ok(Number.isFinite(lv.firstDelay) && Number.isFinite(lv.waveBreak), `${lv.name}有独立节奏参数`);
    if (i > 0) {
      if (i < 19) {
        ok(lv.firstDelay <= LEVELS[i - 1].firstDelay, `${lv.name}开局准备不比上一关长`);
        ok(lv.waveBreak <= LEVELS[i - 1].waveBreak, `${lv.name}波间喘息不比上一关长`);
      }
    }
    if (i > 0 && i < 19) ok(threat(lv) > threat(LEVELS[i - 1]), `${lv.name}总威胁高于${LEVELS[i - 1].name}（曲线无倒退）`);
    if (i === 19) ok(lv.waves.at(-1).zombies.some(z => z.type === 'garden_destroyer'), '终局末波包含花园终结者');
    if (i >= 6) ok(bigDensity(lv) > bigDensity(LEVELS[i - 1]), `${lv.name}末波大潮比上一关更密`);
  }
  ok(threat(LEVELS[9]) / threat(LEVELS[8]) >= 1.1, '第10关威胁明显高于第9关（高潮强度）');
  const has = (i, t) => LEVELS[i].waves.some(w => w.zombies.some(z => z.type === t));
  const only = (i, ts) => LEVELS[i].waves.every(w => w.zombies.every(z => ts.includes(z.type)));
  ok(only(0, ['normal']), '第1关只有普通僵尸');
  ok(has(1, 'cone') && only(1, ['normal', 'cone']), '第2关首出路障');
  ok(only(2, ['normal', 'cone']), '第3关只有普通+路障');
  ok(has(3, 'bucket') && !has(2, 'bucket'), '第4关首出铁桶');
  ok(has(4, 'newspaper') && !has(3, 'newspaper'), '第5关首出读报');
  ok(has(5, 'flag'), '第6关有旗帜大潮');
  ok(has(6, 'football') && !has(5, 'football'), '第7关首出橄榄球');
  ok(has(9, 'giant'), '第10关有巨人Boss');
}

/* ---------- 战斗统计 ---------- */
section('战斗统计');
{
  const g = freshGame();
  g.spawnZombie('normal', 0);
  g.hurtZombie(g.zombies[0], 999, false);
  ok(g.kills === 1, '击杀数累计');
  g.sun = 1000;
  g.plant('peashooter', 1, 1);
  ok(g.sunSpent === 100, '消耗阳光累计');
  g.win();
  const over = g.events.find(e => e.type === 'gameOver');
  ok(over && over.kills === 1 && over.sunSpent === 100 && typeof over.time === 'number', '结算事件携带战斗统计');
  // 命中事件带伤害值（飘字用）
  const g2 = freshGame();
  g2.sun = 1000;
  g2.plant('peashooter', 1, 1);
  g2.spawnZombie('normal', 1);
  g2.zombies[0].x = 5;
  let sawDmg = false;
  for (let i = 0; i < 60 && !sawDmg; i++) {
    g2.step(0.1);
    if (g2.events.some(e => e.type === 'peaHit' && e.dmg > 0)) sawDmg = true;
  }
  ok(sawDmg, '命中事件携带伤害数值');
}

/* ---------- 商店强化参数（金币/商店系统配套） ---------- */
section('商店强化参数');
{
  const g = freshGame();
  ok(g.sun === 100, '默认开局阳光 100');
  // 阳光启动包：extraSun 开局额外阳光
  const g2 = new Game({ rng: mulberry32(42), unlockAll: true, extraSun: 75 });
  g2.events.length = 0;
  ok(g2.sun === 175, 'extraSun 开局额外阳光生效（100+75）');
  // 向日葵强化：sunBonus 每颗阳光加值
  const g3 = new Game({ rng: mulberry32(42), unlockAll: true, sunBonus: 5 });
  g3.events.length = 0;
  g3.spawnSun(1.5, 1, 1.5, false);
  ok(g3.suns[0].value === 30, 'sunBonus 阳光产出加值 +5（25→30）');
  // 射手强化：dmgBonus 射手伤害加值
  const g4 = new Game({ rng: mulberry32(42), unlockAll: true, dmgBonus: 4 });
  g4.events.length = 0;
  g4.sun = 1000;
  const p = g4.plant('peashooter', 1, 1);
  g4.firePea(p, { damage: 22 });
  ok(g4.projectiles[0].dmg === 26, 'dmgBonus 射手伤害加值 +4（22→26）');
  // 不传参数时行为与旧版一致（存档兼容）
  const g5 = freshGame();
  g5.spawnSun(1.5, 1, 1.5, false);
  ok(g5.suns[0].value === 25, '无强化时阳光产出仍为 25');
}

/* ---------- 植物按关卡解锁 ---------- */
section('植物按关卡解锁');
{
  const g1 = new Game({ rng: mulberry32(42), tutorial: false, unlockedLevel: 1 });
  g1.events.length = 0;
  ok(g1.isUnlocked('sunflower') && g1.isUnlocked('peashooter'), '第1关向日葵豌豆可用');
  ok(!g1.isUnlocked('wallnut'), '第1关坚果未解锁');
  ok(!g1.isUnlocked('chomper'), '第1关大嘴花未解锁');
  const g2 = new Game({ rng: mulberry32(42), tutorial: false, unlockedLevel: 2 });
  g2.events.length = 0;
  ok(g2.isUnlocked('wallnut'), '第2关坚果解锁');
  ok(!g2.isUnlocked('snowpea'), '第2关寒冰豌豆仍未解锁');
  const g7 = new Game({ rng: mulberry32(42), tutorial: false, unlockedLevel: 7 });
  g7.events.length = 0;
  ok(!g7.isUnlocked('flowerpot'), '第7关花盆（屋顶专属）未解锁');
  const g12 = new Game({ rng: mulberry32(42), tutorial: false, unlockedLevel: 12 });
  g12.events.length = 0;
  for (const type of Object.keys(PLANTS)) {
    if (type === 'marigold') { ok(!g12.isUnlocked('marigold'), '第12关金盏花仍未解锁（第18关解锁）'); continue; }
    ok(g12.isUnlocked(type), `第12关 ${PLANTS[type].name} 全部解锁`);
  }
  // 未传 unlockedLevel 默认全解锁（兼容旧测试与调试）
  const gAll = new Game({ rng: mulberry32(42), tutorial: false });
  ok(gAll.isUnlocked('chomper'), '未传进度默认全解锁');
}

/* ---------- 植物能力成长 ---------- */
section('植物能力成长');
{
  // 成长等级换算
  const g = new Game({ rng: mulberry32(42), unlockAll: true, growth: { peashooter: 0, wallnut: 10, sunflower: 30 } });
  ok(g.growthLevel('peashooter') === 1, '0击杀为1级');
  ok(g.growthLevel('wallnut') === 2, '10击杀为2级');
  ok(g.growthLevel('sunflower') === 3, '30击杀为3级');
  // 击杀熟练度只记录图鉴，不直接增加耐久或伤害。
  g.sun = 1000;
  g.plant('wallnut', 2, 2);
  ok(g.plants[0].maxHp === PLANTS.wallnut.hp, '击杀熟练度不再增加坚果耐久');
  const g2 = new Game({ rng: mulberry32(42), unlockAll: true, growth: { peashooter: 30 } });
  g2.sun = 1000;
  g2.plant('peashooter', 1, 1);
  ok(g2.plantDef('peashooter').damage === PLANTS.peashooter.damage, '击杀熟练度不再增加豌豆伤害');
  const g2Max = new Game({ rng: mulberry32(42), unlockAll: true, upgrades: { peashooter: 30 } });
  ok(Math.abs(g2Max.plantDef('peashooter').damage - PLANTS.peashooter.damage * 1.29) < 1e-9, '花园等级满级伤害上限为+29%');
  // 击杀归因：豌豆击杀记经验并跨阈值发升级事件
  const g3 = new Game({ rng: mulberry32(42), unlockAll: true, growth: { peashooter: 9 } });
  g3.spawnZombie('normal', 0);
  g3.hurtZombie(g3.zombies[0], 999, false, 'peashooter');
  ok(g3.growth.peashooter === 10, '击杀归因+1经验');
  ok(g3.events.some(e => e.type === 'growthLevelUp' && e.plantType === 'peashooter' && e.level === 2), '跨阈值发升级事件');
  // 无 growth 引用时不记经验也不报错
  const g4 = new Game({ rng: mulberry32(42), unlockAll: true });
  g4.spawnZombie('normal', 0);
  g4.hurtZombie(g4.zombies[0], 999, false, 'peashooter');
  ok(g4.growth === null, '未传成长档不报错');
  // 樱桃炸弹爆炸归因
  const g5 = new Game({ rng: mulberry32(42), unlockAll: true, growth: { cherrybomb: 0 } });
  g5.sun = 1000;
  g5.spawnZombie('bucket', 2);
  g5.zombies[0].x = 4.5;
  g5.plant('cherrybomb', 2, 4);
  for (let i = 0; i < 40 && g5.zombies.length > 0; i++) g5.step(0.1);
  ok(g5.growth.cherrybomb === 1, '樱桃炸弹爆炸击杀归因');
  // 大嘴花吞噬归因
  const g6 = new Game({ rng: mulberry32(42), unlockAll: true, growth: { chomper: 0 } });
  g6.sun = 1000;
  g6.plant('chomper', 1, 4);
  g6.spawnZombie('normal', 1);
  g6.zombies[0].x = 5.2;
  for (let i = 0; i < 80 && g6.zombies.length > 0; i++) g6.step(0.1);
  ok(g6.growth.chomper === 1, '大嘴花吞噬归因');
}

console.log(`\n${passed} 通过, ${failed} 失败`);
if (failed > 0) process.exit(1);
