// tests/unit.mjs — 弹球英雄逻辑层单元测试
import {
  COLS, ROWS, WAVES_TOTAL, BOSS_WAVES, MAX_STAR, GACHA_COST, PENDING_MAX, MAX_BALLS,
  RARITY_WEIGHTS, RARITY_TIERS, BLOCK_TYPES, CLASSES,
  createRng, isBossWave, waveMonsterHp, waveMonsterCount, monsterSpeed, waveSpawnList,
  killGold, waveClearBonus, sellValue, blockDamage,
  rollGacha, rollRarity, reflect, stepBall, launchBall, canMerge, mergeResult, EVOLVE_CHANCE,
  classCounts, synergyOpts, offerUpgrades, UPGRADE_POOL,
  SP_MAX, SKILLS, skillBoltDamage, bossPhase, BOSS_ENRAGE_SPEED,
  RELICS, offerRelics, LUCKY_MULT, rollLuckyCells,
  AFFIXES, AFFIX_WAVE, AFFIX_CHANCE, rollAffix,
  evolveOptions, MAP_EVENTS, EVENT_CHANCE, rollMapEvent, mergeBonus,
  COOP_BOSS_HP_MULT, COOP_BOSS_GOLD, simulateGacha, ddMult, DD_STEP, DD_RANGE,
  applySlow, applyPoison, tickMonsterEffects, fireBlock, auraOpts,
  validateMap, pathLength, stepPathMonster, pathSpawnList, playerZones, routeFor,
} from '../logic.js';

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}`); }
}
function eq(a, b, name) { ok(a === b, `${name} (got ${a}, want ${b})`); }
function near(a, b, eps, name) { ok(Math.abs(a - b) <= eps, `${name} (got ${a}, want ~${b})`); }

console.log('== 波次曲线 ==');
eq(waveMonsterHp(1), 20, '第1波怪血=20');
eq(waveMonsterHp(3), Math.round(20 * 1.35 ** 2), '第3波怪血=20×1.35²');
ok(waveMonsterHp(5) === waveMonsterHp(5) && waveMonsterHp(5) > waveMonsterHp(4) * 3, 'Boss波血量远高于普通波');
ok(isBossWave(5) && isBossWave(10) && isBossWave(15), '5/10/15为Boss波');
ok(!isBossWave(4) && !isBossWave(6), '非Boss波判断正确');
eq(waveMonsterCount(5), 1, 'Boss波单怪');
ok(waveMonsterCount(1) >= 3 && waveMonsterCount(15) <= 8, '怪数递增有上限');
ok(monsterSpeed(5) < monsterSpeed(4), 'Boss比普通怪慢');
ok(waveSpawnList(1, createRng(42)).length === waveMonsterCount(1), '波次生成数量正确');
const sq1 = waveSpawnList(7, createRng(42)), sq2 = waveSpawnList(7, createRng(42));
ok(JSON.stringify(sq1.map(m => m.col)) === JSON.stringify(sq2.map(m => m.col)), '同种子生成相同波次');

console.log('== 经济 ==');
eq(killGold(1), 2, '第1波击杀金=2');
eq(killGold(10), 7, '第10波击杀金=7');
eq(waveClearBonus(1), 10, '第1波通关奖=10');
eq(sellValue(1), Math.floor(GACHA_COST / 2), '1星卖半价');
eq(sellValue(3), Math.floor(GACHA_COST / 2) * 3, '3星卖3倍半价');
eq(blockDamage('archer', 1), 6, '弓手1星伤害=6');
eq(blockDamage('archer', 2), Math.round(6 * 1.8), '升星伤害×1.8');
eq(blockDamage('archer', 3), Math.round(6 * 1.8 ** 2), '3星伤害=6×1.8²');

console.log('== 抽卡 ==');
{
  const rng = createRng(7);
  const counts = [0, 0, 0];
  const N = 30000;
  for (let i = 0; i < N; i++) counts[rollRarity(rng)]++;
  const r0 = counts[0] / N;
  ok(r0 > 0.55 && r0 < 0.65, `普通权重约60%（实测 ${(r0 * 100).toFixed(1)}%）`);
  const r2 = counts[2] / N;
  ok(r2 > 0.05 && r2 < 0.11, `史诗权重约8%（实测 ${(r2 * 100).toFixed(1)}%）`);
  let allValid = true;
  for (let i = 0; i < 200; i++) {
    const g = rollGacha(rng);
    if (!RARITY_TIERS[g.rarity].includes(g.type)) { allValid = false; ok(false, `抽卡结果属于对应稀有度 (got rarity=${g.rarity} type=${g.type})`); break; }
  }
  if (allValid) ok(true, '抽卡结果属于对应稀有度（200次抽样）');
}
{
  const rng = createRng(99);
  const g = rollGacha(rng);
  ok(BLOCK_TYPES[g.type] !== undefined, '抽卡返回合法方块类型');
}

console.log('== 物理 ==');
{
  const b = { x: 1, y: 1, vx: 3, vy: 4 };
  reflect(b, 1, 0); // 撞左墙
  eq(b.vx, -3, '水平反弹vx翻转');
  eq(b.vy, 4, 'vy不变');
  reflect(b, 0, 1);
  eq(b.vx, -3, '垂直反弹vx不变');
  eq(b.vy, -4, 'vy翻转');
}
{
  // 速度守恒
  const b = { x: 0.5, y: 0.5, vx: 4.8, vy: -3.6 };
  const sp0 = Math.hypot(b.vx, b.vy);
  const blocks = [{ col: 2, row: 2, type: 'archer', star: 1, cd: 0 }];
  for (let i = 0; i < 200; i++) stepBall(b, 0.016, blocks);
  near(Math.hypot(b.vx, b.vy), sp0, 1e-9, '反弹后球速恒定');
  ok(b.x >= 0 && b.x <= COLS && b.y >= 0 && b.y <= ROWS, '球始终在场内');
}
{
  // 球撞方块触发事件并反弹
  const b = { x: 2.5, y: 1.0, vx: 0, vy: 6 };
  const blocks = [{ col: 2, row: 2, type: 'archer', star: 1, cd: 0 }];
  let hit = false;
  for (let i = 0; i < 100 && !hit; i++) {
    const evs = stepBall(b, 0.016, blocks);
    hit = evs.some(e => e.kind === 'blockHit');
  }
  ok(hit, '球撞方块产生blockHit事件');
  ok(b.vy < 0, '撞方块后反弹向上');
}
{
  const lb = launchBall(createRng(1));
  ok(lb.y > ROWS - 1 && Math.abs(lb.x - COLS / 2) < 0.01, '球从底部中间发射');
  ok(lb.vy < 0, '发射方向向上');
}

console.log('== 合成 ==');
ok(canMerge({ type: 'archer', star: 1 }, { type: 'archer', star: 1 }), '同型同星可合成');
ok(!canMerge({ type: 'archer', star: 1 }, { type: 'archer', star: 2 }), '不同星不可合成');
ok(!canMerge({ type: 'archer', star: 1 }, { type: 'bag', star: 1 }), '不同型不可合成');
ok(!canMerge({ type: 'thor', star: 3 }, { type: 'thor', star: 3 }), '满星不可再合成');

console.log('== 状态效果 ==');
{
  const m = { hp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  applySlow(m, 0.6, 2);
  eq(m.slowF, 0.6, '减速到60%');
  eq(m.slowT, 2, '减速持续2秒');
  tickMonsterEffects(m, 2.1);
  eq(m.slowF, 1, '减速到期恢复');
  applyPoison(m, 4, 3);
  const dot = tickMonsterEffects(m, 1);
  near(dot, 4, 1e-9, '中毒每秒4点');
  tickMonsterEffects(m, 2.1);
  eq(m.poisonT <= 0, true, '中毒到期');
}

console.log('== 方块攻击 ==');
{
  // 弓手打离塔最近的怪（2026-12-05 起：不再限本列，球撞塔有怪必出手）
  const bl = { col: 2, row: 5, type: 'archer', star: 1, cd: 0 };
  const ms = [
    { col: 2, y: 1, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 },
    { col: 2, y: 4, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 },
    { col: 3, y: 5, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 },
  ];
  const ev = fireBlock(bl, ms);
  ok(ev.length === 1 && ev[0].target.y === 5, '弓手打离塔最近的怪（邻列也算）');
  eq(ms[2].hp, 100 - blockDamage('archer', 1), '目标掉血正确');
  eq(ms[1].hp, 100, '更远的怪不受影响');
}
{
  // 隔了半张图的怪也能被打到（不再按列过滤）
  const bl = { col: 0, row: 5, type: 'archer', star: 1, cd: 0 };
  const m = { col: 2.4, y: 0, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [m]);
  ok(ev.length === 1 && ev[0].target === m, '弓手命中任意位置的怪（col=2.4）');
}
{
  // 冰法减速
  const bl = { col: 1, row: 5, type: 'ice', star: 1, cd: 0 };
  const m = { col: 1, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [m]);
  ok(ev[0].fx === 'ice' && m.slowF === 0.6, '冰法命中减速40%');
}
{
  // 毒师上毒
  const bl = { col: 0, row: 5, type: 'poison', star: 1, cd: 0 };
  const m = { col: 0, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m]);
  ok(m.poisonDps === 4 && m.poisonT === 3, '毒师附加3秒中毒');
}
{
  // 导弹：高伤害打最近的怪
  const bl = { col: 2, row: 5, type: 'missile', star: 1, cd: 0 };
  const near = { col: 3, y: 4, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const far = { col: 0, y: 0, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [far, near]);
  ok(ev[0].fx === 'missile' && ev[0].target === near, '导弹打最近的怪');
  eq(near.hp, 100 - blockDamage('missile', 1), '导弹掉血正确');
  eq(blockDamage('missile', 1), 12, '导弹1星伤害12');
}
{
  // 医疗站：回血事件，不攻击
  const bl = { col: 2, row: 5, type: 'medic', star: 2, cd: 0 };
  const m = { col: 2, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [m]);
  ok(ev.length === 1 && ev[0].kind === 'heal' && ev[0].amount === 2, '医疗站2星回复2点生命');
  eq(m.hp, 100, '医疗站不造成伤害');
}
{
  // 炮手溅射
  const bl = { col: 2, row: 5, type: 'cannon', star: 1, cd: 0 };
  const near1 = { col: 2, y: 4.2, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const near2 = { col: 3, y: 4.0, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const far = { col: 0, y: 0.5, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [near1, near2, far]);
  ok(ev.length === 2, '溅射命中范围内2个');
  eq(near1.hp, 100 - blockDamage('cannon', 1), '近处怪掉血');
  eq(far.hp, 100, '远处怪不掉血');
}
{
  // 雷神打最高血+连锁
  const bl = { col: 2, row: 0, type: 'thor', star: 1, cd: 0 };
  const top = { col: 2, y: 1, hp: 500, maxHp: 500, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const a = { col: 1, y: 2, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const b2 = { col: 3, y: 2, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const c = { col: 4, y: 5, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [top, a, b2, c]);
  eq(ev.length, 3, '雷神主目标+2连锁');
  eq(top.hp, 500 - blockDamage('thor', 1), '最高血怪挨最重的一击');
  eq(a.hp, 100 - Math.round(blockDamage('thor', 1) * 0.6), '连锁伤害60%');
  eq(c.hp, 100, '第3近的怪不受影响');
}
{
  // 钱袋产金
  const bl = { col: 2, row: 5, type: 'bag', star: 1, cd: 0 };
  const ev = fireBlock(bl, []);
  eq(ev[0].kind, 'gold', '钱袋产金币事件');
  eq(ev[0].gold, 4, '钱袋1星产4金');
}

console.log('== 常量边界 ==');
eq(COLS, 5, '场地5列');
eq(ROWS, 6, '场地6行');
eq(WAVES_TOTAL, 15, '共15波');
eq(MAX_STAR, 3, '最高3星');
eq(MAX_BALLS, 1, '单球设定：球上限1（用户2026-12-04定）');
eq(PENDING_MAX, 3, '待选栏上限3');
ok(BOSS_WAVES[BOSS_WAVES.length - 1] === WAVES_TOTAL, '最后一波是Boss波');

console.log('== 自定义地图 ==');
{
  const good = { v: 1, name: '测试图', cols: 5, rows: 6, path: [[0, 0], [2, 2], [4, 5]], towerCells: [[1, 1], [3, 3]] };
  eq(validateMap(good), null, '合法地图通过校验');
  eq(validateMap({ ...good, v: 2 }), '地图版本不支持', '版本不对被拒');
  eq(validateMap({ ...good, name: ' ' }), '地图缺少名字', '空名字被拒');
  eq(validateMap({ ...good, cols: 3 }), '列数不能少于4', '列数过小被拒');
  eq(validateMap({ ...good, cols: 11 }), null, '列数无上限');
  eq(validateMap({ ...good, rows: 13 }), null, '行数无上限');
  eq(validateMap({ ...good, path: [[0, 0]] }), '路径至少2个点', '路径过短被拒');
  eq(validateMap({ ...good, path: [[0, 0], [5, 1]] }), '路径点超出场地范围', '路径越界被拒');
  eq(validateMap({ ...good, path: [[2, 2], [2, 2]] }), '起点和终点不能是同一格', '起终点重合被拒');
  eq(validateMap({ ...good, towerCells: [[9, 9]] }), '塔区格子超出场地范围', '塔区越界被拒');
  eq(validateMap({ ...good, towerCells: 'x' }), '塔区数据格式不对', '塔区类型错被拒');
  eq(validateMap({ ...good, towerCells: undefined }), null, '塔区可省略');
  // 双路线对战（2026-12-06 用户定）：path2 校验与按玩家取路线
  eq(validateMap({ ...good, path2: [[4, 0], [4, 5]] }), null, '带玩家二路线的地图通过校验');
  eq(validateMap({ ...good, path2: [[4, 0]] }), '玩家二路线至少2个点', '玩家二路线过短被拒');
  eq(validateMap({ ...good, path2: [[4, 0], [9, 9]] }), '玩家二路线点超出场地范围', '玩家二路线越界被拒');
  eq(validateMap({ ...good, path2: [[4, 4], [4, 4]] }), '玩家二路线起点和终点不能是同一格', '玩家二路线起终点重合被拒');
  eq(routeFor(good, 0), good.path, '玩家一取主路线');
  eq(routeFor(good, 1), good.path, '没画 path2 时玩家二共用主路线');
  const dual = { ...good, path2: [[4, 0], [4, 5]] };
  eq(routeFor(dual, 1), dual.path2, '画了 path2 时玩家二走自己的路线');
  eq(routeFor(dual, 0), dual.path, '画了 path2 不影响玩家一路线');
  eq(routeFor(null, 0), null, '空地图取路线返回空');
  eq(pathLength([[0, 0], [0, 3], [4, 3]]), 7, '路径总长=分段和');
  // 路径行走：匀速分段
  const P = [[0, 0], [0, 3], [4, 3]];
  const m = { dist: 0, speed: 1, slowF: 1, col: 0, y: 0 };
  stepPathMonster(m, 1, P); // 走1格
  ok(Math.abs(m.col - 0) < 1e-9 && Math.abs(m.y - 1) < 1e-9, '走1格后位于(0,1)');
  stepPathMonster(m, 2, P); // 再走2格，共3格=第1段末
  ok(Math.abs(m.col - 0) < 1e-9 && Math.abs(m.y - 3) < 1e-9, '走满第1段后位于(0,3)');
  stepPathMonster(m, 2, P); // 再走2格，进入第2段
  ok(Math.abs(m.col - 2) < 1e-9 && Math.abs(m.y - 3) < 1e-9, '第2段中途位于(2,3)');
  const arrived = stepPathMonster(m, 10, P); // 冲过终点
  eq(arrived, true, '到达终点返回true');
  ok(Math.abs(m.col - 4) < 1e-9 && Math.abs(m.y - 3) < 1e-9, '终点坐标钳制在(4,3)');
  // 减速生效
  const s = { dist: 0, speed: 2, slowF: 0.5, col: 0, y: 0 };
  stepPathMonster(s, 1, [[0, 0], [0, 10]]);
  eq(s.dist, 1, '减速50%时1秒只走1格');
  // 出怪：错峰沿路反推
  const rng = createRng(5);
  const list = pathSpawnList(1, rng, P);
  ok(list.length === waveMonsterCount(1), '路径出怪数量与经典一致');
  ok(list.every(x => x.col === P[0][0] && x.y === P[0][1]), '出怪位置在起点');
  ok(list[0].dist < 0, '首怪从图外进场');
  ok(list[list.length - 1].dist < list[0].dist, '后续怪更晚进图（错峰）');
}

// == 玩家位置与墙（自定义地图） ==
{
  console.log('\n== 玩家位置与墙 ==');
  const map = {
    v: 1, name: '双人图', cols: 5, rows: 6,
    path: [[2, 0], [2, 5]],
    walls: [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [2, 4], [2, 5]],
    players: [[0, 5], [4, 5]],
  };
  eq(validateMap(map), null, '双玩家带墙地图通过校验');
  const zones = playerZones(map);
  eq(zones.length, 2, '玩家区域数量=2');
  ok(zones[0].length > 0 && zones[1].length > 0, '两个区域都非空');
  ok(!zones[0].some(c => c[0] === 4 && c[1] === 5) && !zones[1].some(c => c[0] === 0 && c[1] === 5), '两玩家被墙隔开');
  eq(validateMap({ ...map, walls: [] }), '玩家位置必须被墙隔开，各自独立区域', '无墙隔开被拒');
  eq(validateMap({ ...map, players: [[0, 5], [4, 3]] }), '玩家位置不能放在墙上', '玩家站墙被拒');
  eq(validateMap({ ...map, players: [[0, 5], [9, 9]] }), '玩家位置超出场地范围', '玩家越界被拒');
  // 弹珠在区域内随机出现
  const rng = createRng(7);
  for (let i = 0; i < 50; i++) {
    const b = launchBall(rng, zones[0]);
    ok(b.x >= 0 && b.x < 5 && b.y >= 0 && b.y < 6 && zones[0].some(c => c[0] === Math.floor(b.x) && c[1] === Math.floor(b.y)), `弹珠落在P1区域内（第${i + 1}次）`);
  }
  // 弹珠撞墙反弹
  const wallMap = new Set(['2,2']);
  const wb = { x: 2.5, y: 1.5, vx: 0, vy: 6 };
  const evs = stepBall(wb, 0.2, [], { cols: 5, rows: 6, walls: wallMap });
  ok(wb.vy < 0, '下落弹珠撞墙后向上反弹');
  ok(evs.some(e => e.kind === 'bounce'), '撞墙产生反弹事件');
  // 自定义尺寸边界
  const big = { x: 7.5, y: 3, vx: 6, vy: 0 };
  stepBall(big, 0.2, [], { cols: 8, rows: 10 });
  ok(big.x <= 8 && big.vx < 0, '自定义列数下边界反弹正确');
}

// == 玩家区域（新版：直接涂区域） ==
{
  console.log('\n== 玩家区域 playerAreas ==');
  const map = {
    v: 1, name: '分区图', cols: 6, rows: 6,
    path: [[2, 0], [2, 5]],
    playerAreas: [
      [[0, 3], [0, 4], [0, 5], [1, 4], [1, 5]],
      [[4, 3], [4, 4], [4, 5], [5, 4], [5, 5]],
    ],
  };
  eq(validateMap(map), null, 'playerAreas 地图通过校验');
  const zones = playerZones(map);
  eq(zones.length, 2, 'playerAreas 原样作为区域');
  ok(zones[0].some(c => c[0] === 0 && c[1] === 5), 'P1 区域含左下格');
  // 重叠 / 压墙被拒
  eq(validateMap({ ...map, playerAreas: [[[0, 5]], [[0, 5], [4, 5]]] }), '玩家区域不能重叠，每个格子只属于一个玩家', '区域重叠被拒');
  eq(validateMap({ ...map, walls: [[0, 5]], playerAreas: [[[0, 5]], [[4, 5]]] }), '玩家区域不能画在墙上', '区域压墙被拒');
  eq(validateMap({ ...map, playerAreas: [[[9, 9]]] }), '玩家区域格子超出场地范围', '区域越界被拒');
  // 球在区域内随机出现且被区域边界挡住
  const rng = createRng(11);
  const region = new Set(map.playerAreas[0].map(p => p.join(',')));
  for (let i = 0; i < 30; i++) {
    const b = launchBall(rng, zones[0]);
    ok(region.has(Math.floor(b.x) + ',' + Math.floor(b.y)), `球出生在P1区域（第${i + 1}次）`);
  }
  let escaped = false;
  for (let trial = 0; trial < 50; trial++) {
    const b = launchBall(rng, zones[0]);
    for (let t = 0; t < 3600; t++) { // 60秒
      stepBall(b, 1 / 60, [], { cols: 6, rows: 6, region });
      const k = Math.floor(b.x) + ',' + Math.floor(b.y);
      if (!region.has(k)) { escaped = true; break; }
    }
    if (escaped) break;
  }
  ok(!escaped, '60秒×50次模拟：球始终在P1区域内弹，不越界');
  // 回归（2026-12-05 真机反馈「卡在区域边边不动」）：球撞两面相邻墙的接缝时，
  // 旧逻辑逐格反弹，两次镜像互相抵消，球以原速扎进墙里被钉住
  {
    const region2 = new Set();
    for (let c = 0; c < 6; c++) for (let r = 3; r < 6; r++) region2.add(c + ',' + r);
    const bb = { x: 2.999, y: 3.1, vx: 0, vy: -6 };
    stepBall(bb, 1 / 60, [], { cols: 6, rows: 6, region: region2 });
    ok(bb.vy > 0, '撞接缝后正常反弹（速度不再被双重镜像抵消）');
    ok(bb.y > 2.9 && region2.has(Math.floor(bb.x) + ',' + Math.floor(bb.y)), '球被推回区域内');
    let moved = false; const y0 = bb.y;
    for (let t = 0; t < 3600 && !moved; t++) {
      stepBall(bb, 1 / 60, [], { cols: 6, rows: 6, region: region2 });
      if (Math.abs(bb.y - y0) > 0.5) moved = true;
    }
    ok(moved, '球不会钉在边界不动');
  }
  // 回归（2026-12-05 真机反馈「球碰到下面那条边弹不起来」）：区域贴着场地边缘时，
  // 场外格子曾被当成墙，边缘反弹被紧贴的场外假墙二次反弹抵消，球贴边起不来
  {
    const edge = new Set();
    for (let c = 0; c < 6; c++) for (let r = 3; r < 6; r++) edge.add(c + ',' + r); // 底部区域，贴到场地底边
    const bb = { x: 3, y: 5.75, vx: 0, vy: 6 };
    stepBall(bb, 1 / 60, [], { cols: 6, rows: 6, region: edge });
    ok(bb.vy < 0, '球撞场地底边正常弹起（速度不再被场外假墙抵消）');
    ok(bb.y <= 6 - 0.18 + 1e-9, '球被边缘拦在场地内');
    let rose = false;
    for (let t = 0; t < 3600 && !rose; t++) {
      stepBall(bb, 1 / 60, [], { cols: 6, rows: 6, region: edge });
      if (bb.y < 4) rose = true; // 60秒内必然离开底边往上弹
    }
    ok(rose, '球不会一直贴在底边');
    const bl2 = { x: 0.2, y: 4, vx: -6, vy: 0 };
    stepBall(bl2, 1 / 60, [], { cols: 6, rows: 6, region: edge });
    ok(bl2.vx > 0, '球撞场地左边也正常弹回');
  }
}

console.log('== 方块攻击：自定义地图小数列 ==');
{
  // 自定义地图的怪沿路径连续移动（col 为小数），塔按最近距离命中
  const bl = { col: 2, row: 5, type: 'archer', star: 1, cd: 0 };
  const m = { col: 2.4, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [m]);
  ok(ev.length === 1 && ev[0].target === m, '弓手命中路径上的怪（col=2.4）');
  const other = { col: 0.4, y: 0, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev2 = fireBlock(bl, [other, m]);
  ok(ev2[0].target === m, '多怪时打离塔最近的');
}

// == 2026-12-06 P0：职业羁绊 ==
{
  console.log('\n== 职业羁绊 ==');
  const blocks = [{ type: 'archer' }, { type: 'missile' }, { type: 'ice' }, { type: 'bag' }];
  const n = classCounts(blocks);
  eq(n.ranger, 2, '游侠计数=2');
  eq(n.mage, 1, '法师计数=1');
  eq(n.support, 1, '辅助计数=1');
  eq(n.warrior, 0, '战士计数=0');
  ok(synergyOpts({ ranger: 1, mage: 0, warrior: 0, support: 0 }).dmgMult === 1, '单游侠无加成');
  near(synergyOpts({ ranger: 2, mage: 0, warrior: 0, support: 0 }).dmgMult, 1.1, 1e-9, '游侠2伤害×1.1');
  near(synergyOpts({ ranger: 4, mage: 0, warrior: 0, support: 0 }).dmgMult, 1.25, 1e-9, '游侠4伤害×1.25');
  near(synergyOpts({ ranger: 0, mage: 2, warrior: 0, support: 0 }).effectMult, 1.5, 1e-9, '法师2效果持续×1.5');
  near(synergyOpts({ ranger: 0, mage: 4, warrior: 0, support: 0 }).effectMult, 2, 1e-9, '法师4效果持续×2');
  ok(synergyOpts({ ranger: 0, mage: 0, warrior: 2, support: 0 }).splashAdd === 0.6, '战士2溅射+0.6');
  near(synergyOpts({ ranger: 0, mage: 0, warrior: 0, support: 2 }).goldMult, 1.4, 1e-9, '辅助2金币×1.4');
  // 羁绊经 fireBlock 生效
  const bl = { col: 2, row: 5, type: 'archer', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m], { dmgMult: 1.1 });
  eq(m.hp, 100 - Math.round(6 * 1.1), '羁绊伤害经fireBlock生效（6×1.1≈7）');
  const bag = { col: 2, row: 5, type: 'bag', star: 1, cd: 0 };
  const evG = fireBlock(bag, [], { goldMult: 1.4 });
  eq(evG[0].gold, Math.round(4 * 1.4), '辅助羁绊放大钱袋产出');
  const ice = { col: 1, row: 5, type: 'ice', star: 1, cd: 0 };
  const mi = { col: 1, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(ice, [mi], { effectMult: 1.5 });
  eq(mi.slowT, 3, '法师羁绊延长减速至3秒');
  const can = { col: 2, row: 5, type: 'cannon', star: 1, cd: 0 };
  const c1 = { col: 2, y: 3.6, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const evC = fireBlock(can, [c1], { splashAdd: 0.6 });
  eq(evC.length, 1, '战士羁绊扩大溅射半径（1.3+0.6命中1.8格内）');
}

// == 2026-12-06 P0：五球阵容抽卡 ==
{
  console.log('\n== 五球阵容抽卡 ==');
  const deck = ['archer', 'bag', 'cannon', 'ice', 'poison']; // 无史诗
  const rng = createRng(21);
  let inDeck = true, noEpic = true;
  for (let i = 0; i < 500; i++) {
    const g = rollGacha(rng, deck);
    if (!deck.includes(g.type)) { inDeck = false; break; }
    if (g.rarity === 2) noEpic = false;
  }
  ok(inDeck, '500次抽卡全部落在阵容内');
  ok(noEpic, '阵容无史诗时不会抽出史诗');
  // 无阵容参数：行为与原版一致
  const g2 = rollGacha(createRng(7));
  ok(RARITY_TIERS[g2.rarity].includes(g2.type), '不传阵容时按原稀有度分层抽卡');
  // 全史诗阵容：只出史诗
  const epicDeck = ['thor', 'missile', 'archer', 'bag', 'cannon'];
  const g3 = rollGacha(createRng(5), epicDeck);
  ok(epicDeck.includes(g3.type), '阵容抽卡返回合法类型');
}

// == 2026-12-06 P0：合成随机进化 ==
{
  console.log('\n== 合成随机进化 ==');
  const rng = createRng(3);
  let evolved = 0, badStar = 0, badType = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) {
    const r = mergeResult({ type: 'archer', star: 1 }, { type: 'archer', star: 1 }, rng);
    if (r.star !== 2) badStar++;
    if (r.evolved) {
      evolved++;
      if (!RARITY_TIERS[0].includes(r.type) || r.type === 'archer') badType++; // 进化只在同稀有度内
    } else if (r.type !== 'archer') badType++;
  }
  eq(badStar, 0, '合成后星数+1');
  eq(badType, 0, '进化只在同稀有度内随机');
  const rate = evolved / N;
  ok(rate > EVOLVE_CHANCE - 0.05 && rate < EVOLVE_CHANCE + 0.05, `进化率约20%（实测 ${(rate * 100).toFixed(1)}%）`);
  const r3 = mergeResult({ type: 'thor', star: 3 }, { type: 'thor', star: 3 }, createRng(1));
  eq(r3.star, 3, '满星合成不再升星');
}

// == 2026-12-06 P0：局内升级三选一 ==
{
  console.log('\n== 局内升级三选一 ==');
  eq(UPGRADE_POOL.length, 7, '升级池共7种');
  ok(new Set(UPGRADE_POOL.map(u => u.id)).size === UPGRADE_POOL.length, '升级ID不重复');
  const rng = createRng(9);
  for (let i = 0; i < 50; i++) {
    const offer = offerUpgrades(rng);
    ok(offer.length === 3 && new Set(offer.map(u => u.id)).size === 3
      && offer.every(u => UPGRADE_POOL.includes(u)), `三选一不重复且来自升级池（第${i + 1}次）`);
    if (offer.length !== 3) break;
  }
}

// == 2026-12-06 P0：SP经济与技能 ==
{
  console.log('\n== SP经济与技能 ==');
  eq(SP_MAX, 100, 'SP上限100');
  eq(skillBoltDamage(1), 55, '雷击第1波伤害55');
  eq(skillBoltDamage(10), 100, '雷击第10波伤害100');
  ok(SKILLS.bolt.cost === 25 && SKILLS.coin.cost === 20 && SKILLS.heal.cost === 40, '三技能费用25/20/40');
}

// == 2026-12-06 P0：BOSS阶段 ==
{
  console.log('\n== BOSS阶段机制 ==');
  eq(bossPhase(100, 100), 0, '满血阶段0');
  eq(bossPhase(70, 100), 0, '70%血阶段0');
  eq(bossPhase(66, 100), 1, '66%血进入阶段1');
  eq(bossPhase(40, 100), 1, '40%血阶段1');
  eq(bossPhase(33, 100), 2, '33%血进入阶段2');
  eq(bossPhase(5, 100), 2, '残血阶段2');
  ok(BOSS_ENRAGE_SPEED > 1, '狂暴为加速');
}

// == 2026-12-06 P1：遗物系统 ==
{
  console.log('\n== 遗物系统 ==');
  ok(RELICS.length >= 8, `遗物池至少8件（实际${RELICS.length}）`);
  ok(new Set(RELICS.map(r => r.id)).size === RELICS.length, '遗物ID不重复');
  const rng = createRng(13);
  const offer = offerRelics(rng, [], 3);
  eq(offer.length, 3, '遗物三选一数量=3');
  ok(new Set(offer.map(r => r.id)).size === 3, '遗物三选一不重复');
  ok(offer.every(r => RELICS.includes(r)), '遗物三选一来自遗物池');
  const owned = RELICS.map(r => r.id).slice(0, 6);
  const offer2 = offerRelics(rng, owned, 3);
  ok(offer2.every(r => !owned.includes(r.id)), '已拥有的遗物不再出现');
  const offer3 = offerRelics(rng, RELICS.map(r => r.id), 3);
  eq(offer3.length, 0, '全部拥有时不再给遗物');
}

// == 2026-12-06 P1：动态棋盘（幸运格） ==
{
  console.log('\n== 动态棋盘幸运格 ==');
  const rng = createRng(17);
  const blocks = [{ col: 0, row: 0 }, { col: 1, row: 1 }];
  for (let i = 0; i < 50; i++) {
    const cells = rollLuckyCells(rng, blocks, 5, 6, 2);
    eq(cells.length, 2, `幸运格数量=2（第${i + 1}次）`);
    const keys = cells.map(p => p.join(','));
    ok(new Set(keys).size === 2, `幸运格不重复（第${i + 1}次）`);
    ok(cells.every(p => !(p[0] === 0 && p[1] === 0) && !(p[0] === 1 && p[1] === 1)), `幸运格不落在塔上（第${i + 1}次）`);
    ok(cells.every(p => p[0] >= 0 && p[0] < 5 && p[1] >= 0 && p[1] < 6), `幸运格在场内（第${i + 1}次）`);
  }
  ok(LUCKY_MULT > 1, '幸运格为伤害加成');
  // 满场塔时返回空
  const full = [];
  for (let c = 0; c < 5; c++) for (let r = 0; r < 6; r++) full.push({ col: c, row: r });
  eq(rollLuckyCells(rng, full, 5, 6, 2).length, 0, '满场塔时无幸运格');
}

// == 2026-12-06 P1：怪物词缀 ==
{
  console.log('\n== 怪物词缀 ==');
  ok(AFFIX_WAVE === 4, '词缀从第4波开始');
  const rng = createRng(23);
  for (let w = 1; w <= 3; w++) {
    for (let i = 0; i < 30; i++) eq(rollAffix(rng, w, false), null, `第${w}波不出词缀`);
  }
  for (let i = 0; i < 30; i++) ok(rollAffix(rng, 5, true) !== null, 'BOSS必带词缀');
  let withAffix = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) if (rollAffix(rng, 6, false)) withAffix++;
  const rate = withAffix / N;
  ok(rate > AFFIX_CHANCE - 0.04 && rate < AFFIX_CHANCE + 0.04, `普通怪词缀率约25%（实测 ${(rate * 100).toFixed(1)}%）`);
  // 词缀经 waveSpawnList 生效：坚甲加血、迅捷加速
  const rng2 = createRng(31);
  let sawArmored = false, sawSwift = false;
  for (let i = 0; i < 200 && (!sawArmored || !sawSwift); i++) {
    const list = waveSpawnList(6, rng2);
    for (const m of list) {
      if (m.affix === 'armored') { sawArmored = true; ok(m.hp === Math.round(waveMonsterHp(6) * 1.5), '坚甲怪血量×1.5'); }
      if (m.affix === 'swift') { sawSwift = true; ok(Math.abs(m.speed - monsterSpeed(6) * 1.45) < 1e-9, '迅捷怪速度×1.45'); }
      if (!m.affix) { ok(m.hp === waveMonsterHp(6), '无词缀怪血量不变'); }
    }
  }
  ok(sawArmored && sawSwift, '200波内观察到坚甲与迅捷词缀');
}

// == 2026-12-06 P1：分支进化 ==
{
  console.log('\n== 分支进化 ==');
  const rng = createRng(41);
  // 稀有度1层有4种：进化任一种都给2个分支
  for (const t of ['cannon', 'ice', 'poison', 'medic']) {
    const opts = evolveOptions(t, rng);
    eq(opts.length, 2, `${t} 进化分支=2`);
    ok(!opts.includes(t), '分支不含原类型');
    ok(opts.every(o => BLOCK_TYPES[o].rarity === BLOCK_TYPES[t].rarity), '分支与原类型同稀有度');
    ok(new Set(opts).size === 2, '两个分支不重复');
  }
  // 普通层扩容后（2026-12-07 球池30球）：进化二选一
  const opts0 = evolveOptions('archer', rng);
  eq(opts0.length, 2, '普通层进化分支=2');
  ok(!opts0.includes('archer'), '分支不含原类型');
  ok(opts0.every(o => BLOCK_TYPES[o].rarity === 0), '分支与原类型同稀有度');
}

// == 2026-12-06 P1：地图事件 ==
{
  console.log('\n== 地图事件 ==');
  ok(MAP_EVENTS.length === 4, '地图事件共4种');
  ok(new Set(MAP_EVENTS.map(e => e.id)).size === 4, '事件ID不重复');
  const rng = createRng(43);
  let fired = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) if (rollMapEvent(rng)) fired++;
  const rate = fired / N;
  ok(rate > EVENT_CHANCE - 0.03 && rate < EVENT_CHANCE + 0.03, `事件触发率约30%（实测 ${(rate * 100).toFixed(1)}%）`);
  for (let i = 0; i < 100; i++) {
    const ev = rollMapEvent(rng);
    if (ev) ok(MAP_EVENTS.includes(ev), '事件来自事件池');
  }
}

// == 2026-12-06 P1：合成事件 ==
{
  console.log('\n== 合成事件 ==');
  const rng = createRng(47);
  eq(mergeBonus(1, rng), null, '第1次合成无奖励');
  eq(mergeBonus(2, rng), null, '第2次合成无奖励');
  ok(mergeBonus(3, rng) !== null, '第3次合成有奖励');
  ok(mergeBonus(6, rng) !== null, '第6次合成有奖励');
  eq(mergeBonus(0, rng), null, '第0次无奖励（边界）');
  for (let i = 0; i < 100; i++) {
    const b = mergeBonus(3, rng);
    ok(['gold', 'sp', 'block'].includes(b.kind), '合成奖励类型合法');
  }
}

// == 2026-12-06 P1：无尽爬塔 ==
{
  console.log('\n== 无尽爬塔 ==');
  ok(!isBossWave(16) && !isBossWave(17) && !isBossWave(19), '16-19波非BOSS');
  ok(isBossWave(20) && isBossWave(25), '无尽模式每5波一个BOSS');
  ok(waveMonsterHp(16) > waveMonsterHp(14), '无尽波次血量继续增长（16波>14波，同为普通波）');
}

// == 2026-12-06 P1：动态难度 ==
{
  console.log('\n== 动态难度 ==');
  eq(ddMult(0), 1, '标准难度倍率=1');
  near(ddMult(1), 1.08, 1e-9, '难度+1档血量×1.08');
  near(ddMult(-1), 0.92, 1e-9, '难度-1档血量×0.92');
  eq(ddMult(99), 1 + DD_STEP * DD_RANGE, '难度档位钳制在上限');
  eq(ddMult(-99), 1 - DD_STEP * DD_RANGE, '难度档位钳制在下限');
  ok(waveMonsterHp(3, 1) > waveMonsterHp(3, 0), '高难度怪更硬');
  ok(waveMonsterHp(3, -1) < waveMonsterHp(3, 0), '低难度怪更软');
  eq(waveMonsterHp(3), waveMonsterHp(3, 0), '不传难度时行为不变（兼容）');
}

// == 2026-12-06 P1：多人BOSS与阵容模拟器 ==
{
  console.log('\n== 多人BOSS与阵容模拟器 ==');
  ok(COOP_BOSS_HP_MULT > 1, '合作BOSS血量加成>1');
  ok(COOP_BOSS_GOLD > 0, '合作BOSS击杀有金币奖励');
  const deck = ['archer', 'bag', 'cannon', 'ice', 'poison'];
  const dist = simulateGacha(deck, createRng(53), 500);
  const total = Object.values(dist).reduce((s, c) => s + c, 0);
  eq(total, 500, '模拟抽卡总数=500');
  ok(Object.keys(dist).every(t => deck.includes(t)), '模拟结果全部落在阵容内');
}

// == 2026-12-06 P1：遗物经 fireBlock 生效 ==
{
  console.log('\n== 遗物经fireBlock生效 ==');
  // 连锁遗物：雷神连锁+2
  const bl = { col: 2, row: 0, type: 'thor', star: 1, cd: 0 };
  const ms = [];
  for (let k = 0; k < 5; k++) ms.push({ col: k, y: 1, hp: 500, maxHp: 500, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 });
  const ev = fireBlock(bl, ms, { chainAdd: 2 });
  eq(ev.length, 5, '传导之链：雷神连锁从2变4（主目标+4连锁）');
  // 极寒遗物：减速再增强
  const ice = { col: 1, row: 5, type: 'ice', star: 1, cd: 0 };
  const m1 = { col: 1, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(ice, [m1], { frostAdd: 0.2 });
  near(m1.slowF, 0.4, 1e-9, '极寒核心：减速从40%到60%');
  // 暴击遗物：伤害翻倍事件
  const arch = { col: 2, row: 5, type: 'archer', star: 1, cd: 0 };
  let sawCrit = false, sawNormal = false;
  for (let i = 0; i < 500 && !(sawCrit && sawNormal); i++) {
    const m2 = { col: 2, y: 3, hp: 1000, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
    const e2 = fireBlock(arch, [m2], { critChance: 0.15, rng: createRng(1000 + i) });
    if (e2[0] && e2[0].crit) sawCrit = true; else if (e2[0]) sawNormal = true;
  }
  ok(sawCrit && sawNormal, '致命一击：暴击与普攻都出现');
  const m3 = { col: 2, y: 3, hp: 1000, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const e3 = fireBlock(arch, [m3], { critChance: 1, rng: () => 0 });
  ok(e3[0].crit && m3.hp === 1000 - blockDamage('archer', 1) * 2, '必暴时伤害×2');
}

// == 2026-12-07：球池扩容到30球与新行为键 ==
{
  console.log('\n== 30球池完整性 ==');
  eq(Object.keys(BLOCK_TYPES).length, 30, '球池总数=30');
  const all = RARITY_TIERS.flat();
  eq(all.length, 30, '稀有度池总数=30');
  ok(new Set(all).size === 30, '稀有度池无重复');
  ok(Object.keys(BLOCK_TYPES).every(id => all.includes(id)), '每种球都进了稀有度池');
  for (const [id, t] of Object.entries(BLOCK_TYPES)) {
    ok(RARITY_TIERS[t.rarity].includes(id), `${t.name} 在自己的稀有度池`);
  }
}
{
  console.log('\n== 新行为键：暴击（弩手/刺客） ==');
  const bl = { col: 2, row: 5, type: 'crossbow', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 1000, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const e1 = fireBlock(bl, [m], { rng: () => 0.1 });
  ok(e1[0].crit && m.hp === 1000 - 9 * 2, '弩手暴击双倍伤害');
  const m2 = { col: 2, y: 3, hp: 1000, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const e2 = fireBlock(bl, [m2], { rng: () => 0.9 });
  ok(!e2[0].crit && m2.hp === 1000 - 9, '弩手未暴击正常伤害');
}
{
  console.log('\n== 新行为键：斩杀（猎手/死神） ==');
  const bl = { col: 2, row: 5, type: 'hunter', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 100, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m]);
  eq(m.hp, 100 - 7 * 2, '猎手对低血怪（<30%）伤害翻倍');
  const m2 = { col: 2, y: 3, hp: 900, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m2]);
  eq(m2.hp, 900 - 7, '满血怪不吃斩杀');
}
{
  console.log('\n== 新行为键：BOSS倍伤（屠龙） ==');
  const bl = { col: 2, row: 5, type: 'dragonslayer', star: 1, cd: 0 };
  const boss = { col: 2, y: 3, hp: 1000, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0, boss: true };
  fireBlock(bl, [boss]);
  eq(boss.hp, 1000 - 9 * 2, '屠龙对BOSS伤害翻倍');
  const normal = { col: 2, y: 3, hp: 1000, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [normal]);
  eq(normal.hp, 1000 - 9, '普通怪不吃BOSS倍伤');
}
{
  console.log('\n== 新行为键：眩晕（巨锤） ==');
  const bl = { col: 2, row: 5, type: 'hammer', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m]);
  ok(m.stunT > 0.79 && m.stunT <= 0.81, '巨锤命中眩晕0.8秒');
  tickMonsterEffects(m, 0.9);
  ok(m.stunT <= 0, '眩晕随时间消退');
}
{
  console.log('\n== 新行为键：击退（石弹手） ==');
  const bl = { col: 2, row: 5, type: 'boulder', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0, dist: 5 };
  fireBlock(bl, [m]);
  eq(m.dist, 5 - 0.8, '石弹手击退0.8格');
}
{
  console.log('\n== 新行为键：多重射击（弹弓） ==');
  const bl = { col: 2, row: 5, type: 'slingshot', star: 1, cd: 0 };
  const a = { col: 2, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const b = { col: 2, y: 4, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const c = { col: 2, y: 5, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [a, b, c]);
  eq(ev.length, 2, '弹弓一次打2个目标');
  eq(c.hp, 100 - 5, '第1近目标掉血');
  eq(b.hp, 100 - 5, '第2近目标掉血');
  eq(a.hp, 100, '第3近目标不受影响');
}
{
  console.log('\n== 新行为键：吸血（吸血蝠） ==');
  const bl = { col: 2, row: 5, type: 'vampire', star: 2, cd: 0 };
  const m = { col: 2, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [m]);
  ok(ev.some(e => e.kind === 'heal' && e.amount === 2), '吸血蝠2星命中回2血');
}
{
  console.log('\n== 新行为键：易伤（破甲） ==');
  const bl = { col: 2, row: 5, type: 'saber', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 1000, maxHp: 1000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m]);
  ok(m.vulnT > 0 && m.vulnF === 1.25, '破甲命中上易伤');
  const bl2 = { col: 2, row: 5, type: 'archer', star: 1, cd: 0 };
  fireBlock(bl2, [m]);
  near(m.hp, 1000 - 6 - 6 * 1.25, 1e-9, '易伤目标受伤+25%');
}
{
  console.log('\n== 新行为键：成长（狂战） ==');
  const bl = { col: 2, row: 5, type: 'berserker', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 10000, maxHp: 10000, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m]);
  eq(m.hp, 10000 - 4, '狂战首次攻击正常伤害');
  fireBlock(bl, [m]);
  near(m.hp, 10000 - 4 - 4 * 1.15, 1e-9, '狂战第二次攻击+15%');
}
{
  console.log('\n== 新行为键：光环（战鼓/时魔） ==');
  near(auraOpts([{ type: 'drummer' }]).dmgMult, 1.15, 1e-9, '战鼓光环增伤15%');
  eq(auraOpts([{ type: 'drummer' }]).slowAura, 1, '战鼓不影响速度');
  near(auraOpts([{ type: 'timemage' }]).slowAura, 0.85, 1e-9, '时魔光环全场减速15%');
  eq(auraOpts([]).dmgMult, 1, '无光环时倍率=1');
  // 光环经 fireBlock 生效
  const bl = { col: 2, row: 5, type: 'archer', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m], { dmgMult: auraOpts([{ type: 'drummer' }]).dmgMult });
  eq(m.hp, 100 - Math.round(6 * 1.15), '战鼓光环经fireBlock放大伤害');
}
{
  console.log('\n== 新行为键：击杀加金（招财猫）与燃烧（火苗） ==');
  const cat = { col: 2, row: 5, type: 'cat', star: 1, cd: 0 };
  const evG = fireBlock(cat, []);
  eq(evG[0].kind, 'gold', '招财猫被撞产金');
  eq(evG[0].gold, 3, '招财猫1星产3金');
  const bl = { col: 2, row: 5, type: 'flame', star: 1, cd: 0 };
  const m = { col: 2, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(bl, [m]);
  ok(m.poisonDps === 3 && m.poisonT === 2, '火苗点燃2秒持续烧伤');
}
{
  console.log('\n== 新球：溅射与减速（轰炸手/冰龙/寒霜） ==');
  const bl = { col: 2, row: 5, type: 'bomber', star: 1, cd: 0 };
  const near1 = { col: 2, y: 4.2, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const far = { col: 0, y: 0.5, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  const ev = fireBlock(bl, [near1, far]);
  eq(ev.length, 1, '轰炸手只命中范围内的怪');
  eq(near1.hp, 100 - 7, '轰炸手伤害正确');
  const ice = { col: 1, row: 5, type: 'frost', star: 1, cd: 0 };
  const m = { col: 1, y: 3, hp: 100, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
  fireBlock(ice, [m]);
  ok(Math.abs(m.slowF - 0.35) < 1e-9, '寒霜命中减速65%');
}
{
  console.log('\n== 新球：辅助双效果（妖精/修女/商人） ==');
  const fairy = { col: 2, row: 5, type: 'fairy', star: 1, cd: 0 };
  const ev = fireBlock(fairy, []);
  ok(ev.some(e => e.kind === 'gold' && e.gold === 2), '妖精被撞产2金');
  ok(ev.some(e => e.kind === 'heal' && e.amount === 2), '妖精被撞回2血');
  const nun = { col: 2, row: 5, type: 'nun', star: 1, cd: 0 };
  const ev2 = fireBlock(nun, []);
  eq(ev2[0].amount, 2, '修女被撞回2血');
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
