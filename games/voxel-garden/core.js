/* 植物大战僵尸3d像素版 - 纯逻辑核心（不依赖 DOM / three，node 可测）
 * 坐标约定：col 0..8 从左到右（col 0 靠房子），row 0..4 从上到下。
 * 僵尸 x 用浮点列坐标，从 9+ 向 0 移动；x < -0.6 触发割草机。
 */
'use strict';

const GRID_ROWS = 5;
const GRID_COLS = 9;
const LAWN_Z = 0; // 逻辑层不关心世界坐标，仅视图用

const PLANTS = {
  sunflower:  { name: '向日葵',   cost: 50,  hp: 300,  cooldown: 6,  sunEvery: 9,  firstSun: 4 },
  peashooter: { name: '豌豆射手', cost: 100, hp: 300,  cooldown: 6,  damage: 22,  fireEvery: 1.5 },
  snowpea:    { name: '寒冰豌豆', cost: 175, hp: 300,  cooldown: 8,  damage: 22,  fireEvery: 1.5, slow: true },
  wallnut:    { name: '坚果墙',   cost: 50,  hp: 4000, cooldown: 18 },
  cherrybomb: { name: '樱桃炸弹', cost: 150, hp: 9999, cooldown: 22, explodeDamage: 1800, fuse: 1.1, radius: 1 },
  potatomine: { name: '土豆雷',   cost: 25,  hp: 300,  cooldown: 18, armTime: 12, explodeDamage: 1800 },
  chomper:    { name: '大嘴花',   cost: 150, hp: 300,  cooldown: 18, chewTime: 7, range: 1.2 },
  /* 战场专属植物：阳光菇（夜晚经济）、睡莲（泳池水路基底）、花盆（屋顶基底） */
  fireflower: { name: '烈焰花', cost: 175, hp: 300, cooldown: 9, damage: 38, fireEvery: 1.8, burn: true },
  cactus: { name: '仙人掌', cost: 125, hp: 360, cooldown: 8, damage: 30, fireEvery: 1.25, pierce: true },
  melonpult: { name: '西瓜投手', cost: 225, hp: 300, cooldown: 10, damage: 75, fireEvery: 2.8, splash: true },
  gloomshroom: { name: '忧郁菇', cost: 200, hp: 300, cooldown: 10, damage: 18, fireEvery: 0.8, multiLane: true },
  garlic: { name: '大蒜', cost: 75, hp: 1200, cooldown: 14, redirect: true },
  tallnut: { name: '高坚果', cost: 125, hp: 7200, cooldown: 24 },
  squash: { name: '窝瓜', cost: 125, hp: 9999, cooldown: 18, explodeDamage: 1250, fuse: 0.25, radius: 0 },
  jalapeno: { name: '火爆辣椒', cost: 175, hp: 9999, cooldown: 26, explodeDamage: 850, fuse: 0.5, radius: 5 },
  marigold: { name: '金盏花', cost: 75, hp: 300, cooldown: 8, coinEvery: 60, firstCoin: 30, coinValue: 1 },
  starfruit: { name: '杨桃', cost: 175, hp: 300, cooldown: 9, damage: 26, fireEvery: 1.4, multiLane: true },
  sunshroom:  { name: '阳光菇',   cost: 25,  hp: 300,  cooldown: 7.5, sunEvery: 11, firstSun: 5, sunValue: 15 },
  lilypad:    { name: '睡莲',     cost: 25,  hp: 300,  cooldown: 7.5, base: 'water' },
  flowerpot:  { name: '花盆',     cost: 25,  hp: 300,  cooldown: 7.5, base: 'pot' },
};

/* 战场配置：不同关卡段对应不同场地与专属规则
 * day：经典白天草坪，天上掉阳光
 * night：夜晚草坪，天上不掉阳光（靠阳光菇/向日葵），墓碑占格且会钻出僵尸
 * pool：泳池，waterRows 为水路（必须先种睡莲才能种植物），水路僵尸游泳
 * roof：屋顶，所有格子必须先放花盆才能种植物 */
const BATTLEFIELDS = {
  day:   { name: '白天草坪', skySun: true,  tip: '白天草坪：经典战场，天上会掉阳光' },
  night: { name: '夜晚草坪', skySun: false, graves: 5, startSun: 150, graveSpawnChance: 0.3,
           tip: '夜晚草坪：天上不掉阳光！靠阳光菇和向日葵攒经济，小心墓碑里钻出僵尸' },
  pool:  { name: '泳池', waterRows: [1, 2], skySun: true,
           tip: '泳池：中间两行是水路，必须先种睡莲才能在水里种植物，水里的僵尸会游泳' },
  roof:  { name: '屋顶', pots: true, skySun: true,
           tip: '屋顶：所有格子都要先放花盆才能种植物' },
};
/* 关卡→战场分配：1-3白天、4-6夜晚、7-10泳池、11-14屋顶、15-17夜晚、18-20泳池 */
const battlefieldForIndex = (i) => (i < 3 ? 'day' : i < 6 ? 'night' : i < 10 ? 'pool' : i < 14 ? 'roof' : i < 17 ? 'night' : i < 19 ? 'pool' : 'day');

const ZOMBIES = {
  normal:    { name: '普通僵尸',   hp: 200,  speed: 0.20 },
  cone:      { name: '路障僵尸',   hp: 560,  speed: 0.20 },
  bucket:    { name: '铁桶僵尸',   hp: 1300, speed: 0.18 },
  newspaper: { name: '读报僵尸',   hp: 380,  speed: 0.22, rageSpeed: 0.60, paperHp: 150 },
  flag:      { name: '旗帜僵尸',   hp: 200,  speed: 0.32 },
  football:  { name: '橄榄球僵尸', hp: 1100, speed: 0.38 },
  giant:     { name: '巨人僵尸',   hp: 6000, speed: 0.16, crush: true },
  miner: { name: '矿工僵尸', hp: 720, speed: 0.24 }, diver: { name: '潜水僵尸', hp: 900, speed: 0.23 }, dancer: { name: '舞王僵尸', hp: 1100, speed: 0.27 }, imp: { name: '小鬼僵尸', hp: 260, speed: 0.48 }, doctor: { name: '医生僵尸', hp: 850, speed: 0.19 }, shield: { name: '盾牌僵尸', hp: 1800, speed: 0.13 }, runner: { name: '疾跑僵尸', hp: 480, speed: 0.52 }, bomber: { name: '爆破僵尸', hp: 650, speed: 0.25 }, wizard: { name: '巫师僵尸', hp: 780, speed: 0.17 }, frost: { name: '寒霜僵尸', hp: 1250, speed: 0.15 },
  stone_colossus: { name: '磐石巨像', hp: 10500, speed: 0.105, boss: true, crush: true, armorMul: 0.72, scale: 1.42 },
  inferno_lord: { name: '熔岩领主', hp: 9200, speed: 0.145, boss: true, crush: true, burnResist: 0.35, scale: 1.34 },
  frost_king: { name: '极寒之王', hp: 11800, speed: 0.09, boss: true, crush: true, armorMul: 0.82, slowResist: 0.65, freezeResist: 0.75, scale: 1.4 },
  plague_shaman: { name: '疫病萨满', hp: 8600, speed: 0.13, boss: true, regen: 12, scale: 1.28 },
  storm_captain: { name: '风暴统领', hp: 9800, speed: 0.17, boss: true, dashEvery: 7, dashSpeed: 2.2, slowResist: 0.35, scale: 1.32 },
  iron_behemoth: { name: '钢铁巨兽', hp: 16000, speed: 0.075, boss: true, crush: true, armorMul: 0.55, scale: 1.48 },
  phantom_knight: { name: '幽影骑士', hp: 10500, speed: 0.16, boss: true, dashEvery: 5, dashSpeed: 2.8, armorMul: 0.88, scale: 1.36 },
  toxic_overlord: { name: '剧毒暴君', hp: 13200, speed: 0.11, boss: true, crush: true, regen: 7, scale: 1.43 },
  warlord: { name: '战争督军', hp: 14500, speed: 0.145, boss: true, crush: true, dashEvery: 9, dashSpeed: 2.4, scale: 1.46 },
  garden_destroyer: { name: '花园终结者', hp: 26000, speed: 0.095, boss: true, crush: true, armorMul: 0.62, regen: 12, scale: 1.55 },
};

/* 关卡配置表：每关是独立的一局，有自己的出怪表；新僵尸按关解锁（1普通/2路障/3普+路/4铁桶/5读报/6全兵种+旗帜大潮/7橄榄球/10巨人Boss）。
 * 节奏与难度曲线（2026-12-15 重做）：firstDelay 开局准备、waveBreak 波间喘息随关卡递减（25/15 → 12/10）；
 * 末波大潮出怪密度逐关加大；总威胁值逐关上升，第10关首次巨人Boss，第15关Boss强化，第20关多巨人最终决战。 */
const LEVEL_BASE = { skySunEvery: 7.5 };

/* 植物图鉴文案（图鉴面板用，逻辑层只存文案不存数值） */
const PLANT_DESC = {
  sunflower: '每隔几秒产出25阳光，经济核心，先种它攒阳光',
  peashooter: '朝同行僵尸发射豌豆，最基础的输出手',
  snowpea: '冰豌豆命中后冻慢僵尸，拖慢进攻节奏',
  wallnut: '高耐久肉盾挡住僵尸去路，血量越低越矮',
  cherrybomb: '种下后点燃引信即爆炸，炸伤一片区域的僵尸（一次性）',
  potatomine: '埋伏12秒后激活，僵尸踩到即炸（一次性）',
  chomper: '近身一口吞掉僵尸，咀嚼几秒后才能再吞（巨人除外）',
  sunshroom: '夜晚专属经济，产15阳光的小蘑菇（夜晚战场才可见）',
  lilypad: '泳池水路的基座，先种它才能在水上种植物（泳池战场才可见）',
  flowerpot: '屋顶的基座，先放它才能在屋顶种植物（屋顶战场才可见）',
  fireflower: '喷射灼热火球覆盖整行前方，命中后持续灼烧3秒', cactus: '高速发射尖刺覆盖整行前方，可穿透目标', melonpult: '抛射重型西瓜覆盖整行前方，命中点周围1格范围伤害', gloomshroom: '释放环形孢子，同时压制本行及上下相邻行', garlic: '坚硬蒜瓣吸引攻击，强化防线', tallnut: '超高耐久防线，长时间阻挡僵尸', squash: '锁定近处敌人后猛砸，砸中点造成高额伤害', jalapeno: '引燃整条路线，整行范围伤害', marigold: '缓慢产出金币，购买商店道具的长期投资', starfruit: '向多方向发射星形弹，覆盖本行及上下相邻行',
};

/* 植物解锁：按冒险进度（第X关起可用，1=开局可用；战场专属植物随战场关卡开放） */
const PLANT_UNLOCK_LEVEL = {
  sunflower: 1, peashooter: 1, wallnut: 2, potatomine: 3, fireflower: 4,
  snowpea: 5, cherrybomb: 6, chomper: 7, sunshroom: 4, lilypad: 6, flowerpot: 9,
  cactus: 6, melonpult: 8, gloomshroom: 10, garlic: 5, tallnut: 9, squash: 7, jalapeno: 11, marigold: 18, starfruit: 12,
};

/* 击杀熟练度：仅作为图鉴使用记录，不直接增加战斗属性。
 * 战斗数值统一由花园永久等级决定，避免两套成长叠加造成前期膨胀。 */
const PLANT_GROWTH = {
  thresholds: [10, 30],
  description: '击杀熟练度只记录植物使用情况，不提供战斗属性加成',
};
function growthLevelOf(xp) {
  let lv = 1;
  for (const t of PLANT_GROWTH.thresholds) if ((xp || 0) >= t) lv++;
  return lv;
}

/* ================= 难度系统（2026-12-17 成长体系） =================
 * 每关三档难度：通关普通解锁该关困难，通关困难解锁噩梦。
 * 困难=血量+40%、移速+15%、啃咬伤害+15%、出怪密度+12%、波间喘息-3秒；噩梦=血量+80%、移速+25%、啃咬伤害+35%、出怪密度+25%、天降阳光间隔+2秒。 */
const DIFFICULTIES = {
  normal:    { name: '普通', hpMul: 1,   speedMul: 1,    biteMul: 1,    waveBreakDelta: 0,  densityMul: 1,    skySunDelta: 0, points: 1 },
  hard:      { name: '困难', hpMul: 1.4, speedMul: 1.15, biteMul: 1.15, waveBreakDelta: -3, densityMul: 1.12, skySunDelta: 0, points: 2 },
  nightmare: { name: '噩梦', hpMul: 1.8, speedMul: 1.25, biteMul: 1.35, waveBreakDelta: -1, densityMul: 1.25, skySunDelta: 2, points: 3 },
};

/* ================= 属性点结算（2026-12-17 成长体系） =================
 * 第1-3关新手教程不发点（前三关通关计入里程碑）；第4-19关每关每难度首通发点（普通1/困难2/噩梦3），
 * 重复普通关发1/1/2点，最终Boss重复挑战发2/3/4点；失败不发点。
 * 里程碑：全部普通通关+5 / 全部困难通关+10 / 全部噩梦通关+15（一次性）。 */
const TUTORIAL_LEVELS = 3;
const POINT_MILESTONES = { normal: 5, hard: 10, nightmare: 15 };
/* 重复通关也有长期成长收益，避免把全部资源刷取锁死在最终Boss关。 */
const REPEAT_CLEAR_POINTS = { normal: 1, hard: 1, nightmare: 2 };
const FINAL_BOSS_REPEAT_POINTS = { normal: 2, hard: 3, nightmare: 4 };
const REWARDED_GROWTH_MULTIPLIER = 2;
/* rewardMultiplier 仅供未来接入广告 SDK 的已验证奖励回调使用；普通通关始终按 1 倍结算。 */
function pointsForWin(levelIndex, difficulty, clearedBefore, rewardMultiplier = 1) {
  if (levelIndex < TUTORIAL_LEVELS) return 0;
  const diffKey = DIFFICULTIES[difficulty] ? difficulty : 'normal';
  const base = DIFFICULTIES[diffKey].points;
  let points = base;
  if (clearedBefore) {
    points = levelIndex === LEVELS.length - 1
      ? FINAL_BOSS_REPEAT_POINTS[diffKey]
      : REPEAT_CLEAR_POINTS[diffKey];
  }
  const multiplier = Math.max(1, Math.min(REWARDED_GROWTH_MULTIPLIER, Math.floor(Number(rewardMultiplier) || 1)));
  return points * multiplier;
}

/* ================= 植物加点升级（Lv1-Lv30，2026-12-17 成长体系） =================
 * 每株植物单线等级制，每升1级消耗1点；Lv3/Lv10/Lv20/Lv30 为里程碑，里程碑之间线性插值。
 * 数值由永久等级独立控制；击杀熟练度只记录图鉴，不与战斗属性叠加。 */
const UPGRADE_MAX = 30;
/* 锚点线性插值：anchors = [[等级,数值],...]，等级外沿用端点值 */
function interpAt(level, anchors) {
  if (level <= anchors[0][0]) return anchors[0][1];
  for (let i = 0; i < anchors.length - 1; i++) {
    const [l0, v0] = anchors[i], [l1, v1] = anchors[i + 1];
    if (level <= l1) return v0 + (v1 - v0) * (level - l0) / (l1 - l0);
  }
  return anchors[anchors.length - 1][1];
}
/* 各植物加点成长数值：返回该等级下的有效参数（未列出的项不变化） */
function upgradeStats(type, level) {
  const lv = Math.max(1, Math.min(UPGRADE_MAX, level | 0));
  const u = {};
  const dmgScale = 1 + (lv - 1) * 0.01; // 射手通用：每级+1%，满级+29%
  switch (type) {
    case 'sunflower':
      u.sunEvery = interpAt(lv, [[1, 9], [3, 8.5], [30, 7.2]]);        // Lv30最多缩短20%产阳光间隔
      u.sunValue = interpAt(lv, [[1, 25], [10, 30]]);                // Lv10产量+10
      u.doubleSunProb = interpAt(lv, [[1, 0], [20, 20], [30, 25]]);            // 双倍阳光概率最高25%
      break;
    case 'peashooter':
      u.damageMul = dmgScale;
      u.doubleProb = interpAt(lv, [[1, 0], [3, 10], [10, 40], [20, 55], [30, 60]]);     // 满级双发概率60%
      u.secondDmgPct = interpAt(lv, [[1, 0], [3, 20], [10, 45], [20, 55], [30, 60]]); // 第二发按主射百分比
      u.tripleProb = interpAt(lv, [[1, 0], [20, 8], [29, 15], [30, 18]]); // 满级三连发概率18%
      u.quad = false;                                             // 暂不开放四连发，留作后续版本设计空间
      break;
    case 'snowpea': {
      u.damageMul = dmgScale;
      u.slowBonus = lv >= 3 ? 5 : 0;                                // Lv3起减速系数小幅提升
      u.freezeProb = interpAt(lv, [[1, 0], [10, 8], [20, 12], [30, 15]]);     // 冰冻概率最高15%
      u.rapidFire = lv >= 30;                                        // 满级射速额外提升15%
      break;
    }
    case 'wallnut':
      u.hpMul = lv >= 30 ? 1.5 : 1;                                    // 满级耐久+50%
      u.regenPct = interpAt(lv, [[1, 0], [3, 2], [10, 5]]);         // 每30秒回复最大耐久百分比
      u.glueSlow = lv >= 20 ? 15 : 0;                                // Lv20黏胶：啃坚果时伤害降低15%
      u.reflect = lv >= 30 ? 8 : 0;                                 // Lv30每次啃咬反伤8点
      break;
    case 'cherrybomb':
      u.radius = interpAt(lv, [[1, 1], [3, 1.1], [20, 1.35]]);      // Lv3+0.25，Lv20再+0.5
      u.keepSeedProb = lv >= 10 ? 25 : 0;                            // 留种概率25%
      u.chainProb = lv >= 30 ? 10 : 0;                               // 连环爆炸概率10%
      break;
    case 'potatomine':
      u.armTime = interpAt(lv, [[1, 12], [3, 11], [20, 8]]);          // Lv3-3秒，Lv20再-3秒
      u.leaveMineProb = interpAt(lv, [[1, 0], [10, 15], [30, 40]]); // 留雷概率最高40%
      break;
    case 'chomper':
      u.chewTime = interpAt(lv, [[1, 7], [3, 6.5], [30, 4.5]]);        // 满级咀嚼时间缩短但不减半
      u.sunBack = lv >= 10 ? 10 : 0;                                 // Lv10每吞一只回10阳光
      u.eatFootball = lv >= 20;                                      // Lv20可吞橄榄球僵尸
      u.eatGiant = lv >= 30;                                         // Lv30可吞巨人
      break;
    case 'fireflower':
    case 'cactus':
    case 'melonpult':
    case 'gloomshroom':
    case 'starfruit':
      u.damageMul = dmgScale; // 攻击型植物统一每级+1%伤害
      break;
    case 'garlic':
    case 'tallnut':
      u.hpMul = interpAt(lv, [[1, 1], [3, 1.1], [20, 1.25], [30, 1.4]]);
      break;
    case 'squash':
    case 'jalapeno':
      u.explodeMul = dmgScale;
      break;
    case 'marigold':
      /* 金盏花改产金币（2026-12-17）：加点向金币成长，Lv30质变间隔减半 */
      u.coinEvery = interpAt(lv, [[1, 60], [10, 54], [20, 48], [30, 30]]);
      u.coinDoubleProb = interpAt(lv, [[1, 0], [10, 10], [20, 20]]);
      break;
    case 'sunshroom':
      u.sunValue = interpAt(lv, [[1, 15], [3, 18]]);                 // Lv3产量+5
      u.sunEvery = interpAt(lv, [[1, 11], [10, 10]]);                // Lv10-1秒
      u.nightMul = lv >= 20 ? 1.35 : 1;                                 // Lv20夜晚战场产量+35%
      u.adjacentBonus = 0;                           // 相邻增益留待后续版本
      break;
    case 'lilypad':
    case 'flowerpot':
      u.hpMul = interpAt(lv, [[1, 1], [3, 1.1], [20, 1.2], [30, 1.3]]);        // 基座耐久最高+30%
      u.cooldown = interpAt(lv, [[1, 7.5], [10, 7], [30, 6.5]]);                // 冷却最多缩短1秒
      if (type === 'lilypad') u.sharedHp = false;                 // 基座共享耐久留待后续版本
      else u.cdHalf = false;                                      // 冷却减半留待后续版本
      break;
  }
  return u;
}

/* 僵尸图鉴文案（图鉴面板用） */
const ZOMBIE_DESC = {
  normal: '最普通的僵尸，慢吞吞地直冲你的脑子',
  cone: '头顶路障当头盔，比普通僵尸耐打得多',
  bucket: '戴着铁桶当头盔，防护极高，需要大量火力才能击穿',
  newspaper: '拿报纸挡伤害，报纸被打烂后会狂暴加速冲过来',
  flag: '举旗带队冲锋的大潮先锋，跑得比普通僵尸快',
  football: '穿橄榄球装备的冲锋手，又快又硬，别让它贴近',
  giant: '扛着木桩的巨人Boss，一锤踩扁植物不啃食，大嘴花吞不下',
  stone_colossus: '磐石巨像：重甲减伤，踩碎挡路植物，移动缓慢但极难击破',
  inferno_lord: '熔岩领主：灼热核心，拥有高耐久并抵抗部分持续灼烧',
  frost_king: '极寒之王：极厚冰甲，缓慢推进，正面火力难以击穿',
  plague_shaman: '疫病萨满：持续恢复生命，必须集中火力快速压制',
  storm_captain: '风暴统领：周期性爆发冲刺，快速突破防线',
  iron_behemoth: '钢铁巨兽：超重装甲，受到的伤害大幅降低',
  phantom_knight: '幽影骑士：频繁高速突进，并具有额外护甲',
  toxic_overlord: '剧毒暴君：高耐久并持续恢复，能够踩碎植物',
  warlord: '战争督军：重击植物并周期冲锋，兼具耐久与压迫性',
  garden_destroyer: '花园终结者：最终首领，极高耐久、重甲与生命恢复',
  miner: '携带矿镐的突击者，移动较快', diver: '水路专精僵尸，耐久较高', dancer: '舞步轻快的精英僵尸', imp: '体型小、速度极快但脆弱', doctor: '身穿医疗服的高耐久僵尸', shield: '举着重型盾牌，正面防护极强', runner: '高速冲锋单位，必须尽早处理', bomber: '携带爆炸物的危险单位', wizard: '身披长袍的慢速精英', frost: '寒霜装甲单位，移动缓慢且难以击破',
};

const LEVELS = [
  { name: '第1关', ...LEVEL_BASE, firstDelay: 25, waveBreak: 15, waves: [
    { zombies: [{ type: 'normal', delay: 0 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'normal', delay: 10 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'normal', delay: 8 }, { type: 'normal', delay: 16 }] },
    { bigWave: true, zombies: [
      { type: 'normal', delay: 0 }, { type: 'normal', delay: 2 }, { type: 'normal', delay: 4 }, { type: 'normal', delay: 6 },
    ] },
  ] },
  { name: '第2关', ...LEVEL_BASE, firstDelay: 22, waveBreak: 15, waves: [
    { zombies: [{ type: 'normal', delay: 0 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'cone', delay: 10 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'cone', delay: 8 }, { type: 'normal', delay: 16 }] },
    { bigWave: true, zombies: [
      { type: 'cone', delay: 0 }, { type: 'normal', delay: 2 }, { type: 'normal', delay: 4 }, { type: 'cone', delay: 6 },
    ] },
  ] },
  { name: '第3关', ...LEVEL_BASE, firstDelay: 20, waveBreak: 14, waves: [
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'cone', delay: 8 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'cone', delay: 8 }, { type: 'normal', delay: 14 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'normal', delay: 6 }, { type: 'cone', delay: 12 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'normal', delay: 6 }, { type: 'cone', delay: 12 }, { type: 'normal', delay: 18 }] },
    { bigWave: true, zombies: [
      { type: 'normal', delay: 0 }, { type: 'cone', delay: 1.5 }, { type: 'cone', delay: 3 },
      { type: 'normal', delay: 5 }, { type: 'cone', delay: 7 },
    ] },
  ] },
  { name: '第4关', ...LEVEL_BASE, firstDelay: 20, waveBreak: 14, waves: [
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'cone', delay: 8 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'cone', delay: 6 }, { type: 'bucket', delay: 12 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'bucket', delay: 8 }, { type: 'normal', delay: 14 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'cone', delay: 6 }, { type: 'bucket', delay: 12 }, { type: 'normal', delay: 18 }] },
    { bigWave: true, zombies: [
      { type: 'cone', delay: 0 }, { type: 'bucket', delay: 2 }, { type: 'normal', delay: 3.5 },
      { type: 'cone', delay: 6 }, { type: 'bucket', delay: 8 },
    ] },
  ] },
  { name: '第5关', ...LEVEL_BASE, firstDelay: 18, waveBreak: 13, waves: [
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'cone', delay: 8 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'bucket', delay: 8 }, { type: 'normal', delay: 14 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'newspaper', delay: 6 }, { type: 'cone', delay: 12 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'cone', delay: 6 }, { type: 'newspaper', delay: 12 }, { type: 'normal', delay: 18 }] },
    { bigWave: true, zombies: [
      { type: 'bucket', delay: 0 }, { type: 'newspaper', delay: 2 }, { type: 'cone', delay: 3.5 },
      { type: 'normal', delay: 6 }, { type: 'newspaper', delay: 8 }, { type: 'bucket', delay: 10 },
    ] },
  ] },
  { name: '第6关', ...LEVEL_BASE, firstDelay: 18, waveBreak: 13, waves: [
    { zombies: [{ type: 'newspaper', delay: 0 }, { type: 'cone', delay: 9 }, { type: 'bucket', delay: 14 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'cone', delay: 12 }, { type: 'newspaper', delay: 16 }, { type: 'normal', delay: 20 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'newspaper', delay: 6 }, { type: 'cone', delay: 10 }, { type: 'bucket', delay: 15 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'newspaper', delay: 6 }, { type: 'cone', delay: 10 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'newspaper', delay: 10 }, { type: 'normal', delay: 14 }, { type: 'cone', delay: 18 }] },
    { bigWave: true, zombies: [
      { type: 'flag', delay: 0 },
      { type: 'cone', delay: 1 }, { type: 'normal', delay: 1.5 }, { type: 'bucket', delay: 3 },
      { type: 'normal', delay: 5 }, { type: 'cone', delay: 6 }, { type: 'newspaper', delay: 8 },
      { type: 'cone', delay: 12 }, { type: 'normal', delay: 13 },
      { type: 'bucket', delay: 16 }, { type: 'normal', delay: 17 }, { type: 'cone', delay: 19 },
    ] },
  ] },
  { name: '第7关', ...LEVEL_BASE, firstDelay: 16, waveBreak: 12, waves: [
    { zombies: [{ type: 'football', delay: 0 }, { type: 'cone', delay: 6 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'normal', delay: 10 }] },
    { zombies: [{ type: 'bucket', delay: 6 }, { type: 'newspaper', delay: 12 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'football', delay: 5 }, { type: 'cone', delay: 10 }, { type: 'normal', delay: 15 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'newspaper', delay: 5 }, { type: 'bucket', delay: 10 }, { type: 'cone', delay: 14 }, { type: 'football', delay: 21 }] },
    { bigWave: true, zombies: [
      { type: 'football', delay: 0 }, { type: 'bucket', delay: 1.5 }, { type: 'football', delay: 3 },
      { type: 'cone', delay: 4.5 }, { type: 'newspaper', delay: 6 }, { type: 'bucket', delay: 7.5 },
      { type: 'normal', delay: 10.5 }, { type: 'cone', delay: 12 },
      { type: 'bucket', delay: 14 }, { type: 'football', delay: 15.5 },
    ] },
  ] },
  { name: '第8关', ...LEVEL_BASE, firstDelay: 16, waveBreak: 12, waves: [
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'football', delay: 6 }, { type: 'cone', delay: 12 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'newspaper', delay: 5 }, { type: 'bucket', delay: 10 }, { type: 'cone', delay: 14 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'football', delay: 5 }, { type: 'bucket', delay: 10 }, { type: 'football', delay: 15 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 5 }, { type: 'newspaper', delay: 10 }, { type: 'cone', delay: 14 }, { type: 'football', delay: 18 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'football', delay: 4 }, { type: 'cone', delay: 8 }, { type: 'newspaper', delay: 12 }, { type: 'bucket', delay: 16 }] },
    { bigWave: true, zombies: [
      { type: 'football', delay: 0 }, { type: 'bucket', delay: 1.5 }, { type: 'football', delay: 3 },
      { type: 'cone', delay: 4.5 }, { type: 'newspaper', delay: 6 }, { type: 'bucket', delay: 7.5 },
      { type: 'football', delay: 9 }, { type: 'cone', delay: 10.5 }, { type: 'normal', delay: 12 }, { type: 'football', delay: 13.5 },
    ] },
  ] },
  { name: '第9关', ...LEVEL_BASE, firstDelay: 14, waveBreak: 11, waves: [
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 6 }, { type: 'cone', delay: 12 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'football', delay: 5 }, { type: 'newspaper', delay: 10 }, { type: 'football', delay: 14 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'football', delay: 5 }, { type: 'bucket', delay: 10 }, { type: 'cone', delay: 14 }] },
    { zombies: [{ type: 'newspaper', delay: 0 }, { type: 'bucket', delay: 5 }, { type: 'football', delay: 9 }, { type: 'bucket', delay: 13 }, { type: 'cone', delay: 17 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'cone', delay: 4 }, { type: 'bucket', delay: 8 }, { type: 'football', delay: 12 }, { type: 'newspaper', delay: 16 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'football', delay: 4 }, { type: 'newspaper', delay: 8 }, { type: 'cone', delay: 12 }, { type: 'football', delay: 16 }, { type: 'bucket', delay: 20 }] },
    { bigWave: true, zombies: [
      { type: 'bucket', delay: 0 }, { type: 'football', delay: 1.5 }, { type: 'football', delay: 3 },
      { type: 'cone', delay: 4.5 }, { type: 'bucket', delay: 6 }, { type: 'newspaper', delay: 7.5 },
      { type: 'football', delay: 9 }, { type: 'bucket', delay: 10.5 }, { type: 'cone', delay: 12 },
      { type: 'football', delay: 13 }, { type: 'normal', delay: 14 },
    ] },
  ] },
  { name: '第10关', ...LEVEL_BASE, firstDelay: 12, waveBreak: 10, startSun: 250, waves: [
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 5 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'football', delay: 4 }, { type: 'newspaper', delay: 8 }, { type: 'cone', delay: 12 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'football', delay: 4 }, { type: 'bucket', delay: 9 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'newspaper', delay: 4 }, { type: 'football', delay: 8 }, { type: 'bucket', delay: 12 }, { type: 'cone', delay: 16 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 3 }, { type: 'football', delay: 7 }, { type: 'newspaper', delay: 11 }, { type: 'bucket', delay: 15 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 4 }, { type: 'cone', delay: 8 }, { type: 'newspaper', delay: 16 }, { type: 'bucket', delay: 20 }] },
    { bigWave: true, zombies: [
      { type: 'giant', delay: 0 },
      { type: 'football', delay: 1.5 }, { type: 'bucket', delay: 3 }, { type: 'football', delay: 4.5 },
      { type: 'cone', delay: 6 }, { type: 'newspaper', delay: 7.5 }, { type: 'bucket', delay: 9 },
      { type: 'football', delay: 10.5 }, { type: 'normal', delay: 12 }, { type: 'cone', delay: 13 },
      { type: 'football', delay: 14 }, { type: 'bucket', delay: 15 },
    ] },
  ] },
];
// 第11-20关：进阶战役。逐步增加波数、敌群规模与重甲/巨人压力。
function buildAdvancedLevels() {
  const result = [];
  const bossTypes = ['stone_colossus', 'inferno_lord', 'frost_king', 'plague_shaman', 'storm_captain', 'iron_behemoth', 'phantom_knight', 'toxic_overlord', 'warlord', 'garden_destroyer'];
  const pools = [
    ['normal', 'cone', 'bucket', 'newspaper', 'football', 'imp', 'runner'],
    ['normal', 'cone', 'bucket', 'newspaper', 'flag', 'football', 'miner', 'diver'],
    ['cone', 'bucket', 'newspaper', 'flag', 'football', 'dancer', 'doctor'],
    ['cone', 'bucket', 'newspaper', 'flag', 'football', 'giant', 'shield', 'bomber'],
    ['bucket', 'newspaper', 'flag', 'football', 'giant', 'wizard', 'frost'],
  ];
  for (let n = 11; n <= 20; n++) {
    const tier = n - 8; // 第11关从高阶混编起步，避免第10关Boss后难度断崖回落
    const pool = pools[Math.min(4, Math.floor((n - 11) / 2))];
    const waveCount = n === 20 ? 5 : Math.min(10, 5 + Math.ceil(tier / 2));
    const waves = [];
    for (let w = 0; w < waveCount; w++) {
      const isFinal = w === waveCount - 1;
      const count = n === 20
        ? (isFinal ? 14 : 7 + Math.floor(w / 2))
        : 4 + tier + (isFinal ? 3 + Math.ceil(tier / 2) : Math.floor(w / 2));
      const zombies = [];
      for (let j = 0; j < count; j++) {
        let type = pool[(j * 3 + w + tier) % pool.length];
        if (isFinal && j === 0) type = bossTypes[n - 11];
        else if (isFinal && n === 20 && j === Math.floor(count * 0.6)) type = 'giant';
        else if (tier >= 4 && j % 7 === 0) type = 'football';
        else if (tier >= 3 && j % 5 === 0) type = 'bucket';
        else if (tier >= 2 && j % 6 === 0) type = 'flag';
        zombies.push({ type, delay: Number((j * Math.max(0.65, 1.25 - (tier - 3) * 0.07)).toFixed(2)) });
      }
      waves.push(Object.assign(isFinal ? { bigWave: true } : {}, { zombies }));
    }
    result.push({
      name: '第' + n + '关',
      ...LEVEL_BASE,
      firstDelay: n === 20 ? 20.5 : Math.max(7, 12 - (tier - 3) * 0.45),
      waveBreak: n === 20 ? 9 : Math.max(5, 10 - (tier - 3) * 0.35),
      startSun: n === 20 ? 700 : n >= 15 ? 220 : 170 + tier * 8,
      waves,
    });
  }
  return result;
}
LEVELS.push(...buildAdvancedLevels());
const LEVEL = LEVELS[0]; // 兼容旧引用（测试等）
/* 战场绑定：统一在表后补字段，避免逐关改动出怪配置 */
LEVELS.forEach((lv, i) => { lv.battlefield = lv.battlefield || battlefieldForIndex(i); });

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Game {
  constructor(opts = {}) {
    this.rng = opts.rng || mulberry32((Math.random() * 1e9) | 0);
    this.levelIndex = opts.levelIndex || 0;
    this.level = opts.level || LEVELS[this.levelIndex];
    this.events = [];          // 视图层消费的事件队列
    /* 商店强化入口（视图层按存档传入）：extraSun 开局额外阳光 / sunBonus 每颗阳光加值 / dmgBonus 射手伤害加值 */
    this.sunBonus = opts.sunBonus || 0;
    this.dmgBonus = opts.dmgBonus || 0;
    this.sun = 100 + (opts.extraSun || 0);
    this.grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(null));
    this.plants = [];
    this.zombies = [];
    this.projectiles = [];
    this.projectileId = 1;
    this.suns = [];            // {id,x,y,z,vy,value,life,fromSky}
    /* 解锁卡牌掉落（2026-12-17）：最后一只僵尸死后抛出本关新植物卡，拾取即解锁 */
    this.cardDrops = [];       // {id,type,x,y,z,vx,vy,settled,life,delay}
    this.cardDropId = 1;
    this.dropWait = 0;         // >0：等待拾取解锁卡（倒计时秒），期间延迟结算
    this.lastDeathPos = null;  // 最后一只僵尸的死亡位置（抛卡起点）
    this.skipDrops = false;    // 残局恢复时跳过掉落直接结算（解锁走结算兜底）
    this.mowers = Array.from({ length: GRID_ROWS }, () => ({ used: false, active: false, x: -0.7 }));
    this.cardCooldowns = {};   // type -> 剩余秒
    this.waveIndex = -1;       // 当前波（-1 表示还没开始）
    this.finalWaveStarted = false; // 最后一波已全部进场（清完场上僵尸才判胜）
    this.waveTimer = this.level.firstDelay;
    this.waveSpawning = null;  // {queue:[{type,delay}], t}
    this.preWave = 0;          // 开波前停顿倒计时（秒）
    this.betweenWaves = false;
    /* 成长体系（2026-12-17）：难度档位与植物加点等级 {type: Lv}（需在波次参数前初始化） */
    this.difficulty = DIFFICULTIES[opts.difficulty] ? opts.difficulty : 'normal';
    this.diff = DIFFICULTIES[this.difficulty];
    this.upgrades = opts.upgrades || null; // 加点档 {type: 等级}，与存档共享引用
    this.pendingBooms = [];               // 连环樱桃的二段爆炸队列 {row,col,radius,dmg,t,src}
    /* 难度修正：波间喘息（困难-3秒）与天降阳光间隔（噩梦+2秒） */
    this.waveBreak = Math.max(4, this.level.waveBreak + (this.diff.waveBreakDelta || 0));
    this.skySunEvery = this.level.skySunEvery + (this.diff.skySunDelta || 0);
    this.state = 'playing';    // playing | won | lost
    this.time = 0;
    this.sunTimer = 3;
    this.sunId = 1;
    this.zombieId = 1;
    this.plantId = 1;
    this.bestWave = opts.bestWave || 0;
    this.kills = 0;              // 本局击杀数（战斗统计）
    this.sunSpent = 0;           // 本局消耗阳光（战斗统计）
    /* 战场系统：场地类型、夜晚墓碑格、起始阳光（Boss关可在关卡表覆盖 startSun） */
    this.battlefield = this.level.battlefield || 'day';
    const bf = BATTLEFIELDS[this.battlefield];
    this.sun = (this.level.startSun ?? bf.startSun ?? 100) + (opts.extraSun || 0);
    this.graves = [];            // 夜晚墓碑格 [{row,col}]，占格且会钻出僵尸
    if (this.battlefield === 'night' && bf.graves > 0) {
      const cells = [];
      for (let r = 0; r < GRID_ROWS; r++) for (let c = 0; c < GRID_COLS; c++) cells.push({ r, c });
      for (let i = 0; i < bf.graves; i++) {
        const idx = Math.floor(this.rng() * cells.length);
        const { r, c } = cells.splice(idx, 1)[0];
        this.graves.push({ row: r, col: c });
      }
    }
    this.unlockAll = !!opts.unlockAll;   // 测试/调试用：跳过教程锁卡
    this.unlockedLevel = opts.unlockedLevel ?? 99; // 冒险进度解锁（未传=全解锁，兼容旧测试）
    this.growth = opts.growth || null;   // 植物成长经验 {type: 累计击杀}，与存档共享引用
    /* 新手教程状态机（第一波即教程）：collect_sun ×3 → plant_sunflower → plant_peashooter → meet_mower（点「知道了」结课）→ done */
    this.tutorial = opts.tutorial ? { step: 'collect_sun', collected: 0, done: false, target: null } : null;
    this.hintedShooter = false;
    this.hintedBigWave = false;
    this.emit('start', {});
  }

  emit(type, data) { this.events.push(Object.assign({}, data, { type })); }

  /* ---------- 教程锁卡（仅教程期间，教程外按关卡进度解锁） ---------- */
  isUnlocked(type) {
    if (this.unlockAll) return true;
    if ((PLANT_UNLOCK_LEVEL[type] || 1) > this.unlockedLevel) return false;
    if (this.tutorial && !this.tutorial.done) {
      if (type === 'sunflower') return true;
      if (type === 'peashooter') return this.tutorial.step === 'plant_peashooter' || this.tutorial.step === 'meet_mower';
      return false;
    }
    return true;
  }

  /* ---------- 植物能力成长：按成长等级换算有效数值 ---------- */
  growthLevel(type) { return this.growth ? growthLevelOf(this.growth[type] || 0) : 1; }
  /* 加点等级（成长体系）：默认 Lv1 */
  upgradeLevel(type) { return this.upgrades ? Math.max(1, Math.min(UPGRADE_MAX, this.upgrades[type] || 1)) : 1; }
  plantDef(type) {
    const def = PLANTS[type];
    /* 击杀熟练度只用于图鉴，不参与战斗属性；避免与永久等级双重叠加。 */
    let d = def;
    const upLv = this.upgradeLevel(type);
    if (upLv > 1) {
      const u = upgradeStats(type, upLv);
      d = Object.assign({}, d);
      if (u.damageMul && d.damage != null) d.damage = d.damage * u.damageMul;
      if (u.damageBonusPct && d.damage != null) d.damage = d.damage * (1 + u.damageBonusPct / 100);
      if (u.hpMul && d.hp != null) d.hp = Math.round(d.hp * u.hpMul);
      if (u.explodeMul && d.explodeDamage != null) d.explodeDamage = Math.round(d.explodeDamage * u.explodeMul);
      if (u.sunValue && d.sunValue != null) d.sunValue = u.sunValue;
      if (u.sunEvery) d.sunEvery = u.sunEvery;
      if (u.sunValue) d.sunValue = u.sunValue;
      if (u.coinEvery) d.coinEvery = u.coinEvery;
      if (u.coinDoubleProb != null) d.coinDoubleProb = u.coinDoubleProb;
      if (u.cooldown && u.sunEvery == null) d.cooldown = u.cdHalf ? u.cooldown / 2 : u.cooldown;
      if (u.radius) d.radius = u.radius;
      if (u.armTime) d.armTime = u.armTime;
      if (u.chewTime) d.chewTime = u.chewTime;
      if (u.rapidFire && d.fireEvery) d.fireEvery = d.fireEvery * 0.85;
    }
    return d;
  }
  /* 击杀归因：给对应植物记成长经验，跨阈值时发升级事件 */
  addGrowth(type, n = 1) {
    if (!this.growth || !PLANTS[type]) return;
    const before = this.growthLevel(type);
    this.growth[type] = (this.growth[type] || 0) + n;
    const after = this.growthLevel(type);
    // 注意：emit 会用事件名覆盖 data.type，这里用 plantType 携带植物类型
    if (after > before) this.emit('growthLevelUp', { plantType: type, level: after });
  }

  /* ---------- 种植 / 铲除 ---------- */
  /* 战场种植规则：
   * - 夜晚墓碑格不能种任何植物
   * - 泳池水路：空水格只能种睡莲；普通植物必须种在已有睡莲的格子上（睡莲被占用消耗）
   * - 屋顶：空格只能放花盆；普通植物必须放在已有花盆上（花盆被占用消耗）
   * - 睡莲不能种陆地、花盆不能种非屋顶关卡 */
  canPlant(type, row, col) {
    const def = PLANTS[type];
    if (!def || this.state !== 'playing') return false;
    if (!this.isUnlocked(type)) return false;
    if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) return false;
    if (this.sun < def.cost) return false;
    if ((this.cardCooldowns[type] || 0) > 0) return false;
    if (this.graves.some(g => g.row === row && g.col === col)) return false;
    const bf = BATTLEFIELDS[this.battlefield];
    const isWater = !!(bf.waterRows && bf.waterRows.includes(row));
    const base = def.base;
    if (isWater) {
      const cur = this.grid[row][col];
      if (base === 'water') return !cur;                 // 睡莲只种空水格
      return !!(cur && cur.type === 'lilypad');          // 其他植物必须踩睡莲
    }
    if (base === 'water') return false;                  // 睡莲不能种陆地
    if (this.battlefield === 'roof') {
      const cur = this.grid[row][col];
      if (base === 'pot') return !cur;                   // 花盆只放空格
      return !!(cur && cur.type === 'flowerpot');        // 其他植物必须放花盆上
    }
    if (base === 'pot') return false;                    // 花盆不能种非屋顶
    return !this.grid[row][col];
  }

  plant(type, row, col) {
    if (this.tutorial && !this.tutorial.done) {
      const t=this.tutorial;
      const expected=t.step==='plant_sunflower'?'sunflower':t.step==='plant_peashooter'?'peashooter':null;
      if (expected && (type!==expected || !t.target || row!==t.target.row || col!==t.target.col)) {
        this.emit('tutorialHint',{message:type!==expected?(expected==='sunflower'?'这一步先种向日葵，其他植物稍后再学。':'这一步先选择豌豆射手。'):'试着种在发光的格子里，跟着目标位置操作。'});
        return null;
      }
    }
    if (!this.canPlant(type, row, col)) return null;
    const def = this.plantDef(type);
    /* 底座占用：睡莲/花盆被新植物顶替消耗，新植物记录 onBase 供视图画底座 */
    let onBase = null;
    const cur = this.grid[row][col];
    if (cur && (cur.type === 'lilypad' || cur.type === 'flowerpot')) {
      this.plants.splice(this.plants.indexOf(cur), 1);
      onBase = cur.type;
    }
    this.grid[row][col] = null;
    this.sun -= def.cost;
    this.sunSpent += def.cost;
    this.cardCooldowns[type] = def.cooldown;
    const p = {
      id: this.plantId++, type, row, col, hp: def.hp, maxHp: def.hp,
      t: 0, fireT: 0, armed: type !== 'potatomine', fusing: false, chewing: 0, onBase,
    };
    this.grid[row][col] = p;
    this.plants.push(p);
    this.emit('plant', { id: p.id, type, row, col, onBase });
    if (this.tutorial && !this.tutorial.done) {
      if (this.tutorial.step === 'plant_sunflower' && type === 'sunflower') {
        this.tutorial.step = 'plant_peashooter';
        this.tutorial.target = { row: 2, col: 4 };
        this.emit('tutorialStep', { step: this.tutorial.step, target: this.tutorial.target });
      } else if (this.tutorial.step === 'plant_peashooter' && type === 'peashooter') {
        // 4号窗：种完豌豆不直接结课，先引导玩家看一次割草机清场
        this.tutorial.step = 'meet_mower';
        this.tutorial.target = null;
        this.emit('tutorialStep', { step: this.tutorial.step, target: null });
      }
    }
    return p;
  }

  removePlant(row, col) {
    const p = this.grid[row] && this.grid[row][col];
    if (!p || this.state !== 'playing') return false;
    this.grid[row][col] = null;
    this.plants.splice(this.plants.indexOf(p), 1);
    this.emit('plantRemoved', { id: p.id, row, col });
    return true;
  }

  shovel(row, col) { return this.removePlant(row, col); }

  /* ---------- 阳光 ---------- */
  collectSun(id) {
    if (this.state !== 'playing') return 0;
    const s = this.suns.find(x => x.id === id);
    if (!s) return 0;
    this.sun += s.value;
    this.suns.splice(this.suns.indexOf(s), 1);
    this.emit('sunCollected', { id, value: s.value });
    if (this.tutorial && !this.tutorial.done && this.tutorial.step === 'collect_sun') {
      this.tutorial.collected++;
      this.emit('tutorialProgress', { step:this.tutorial.step, collected:this.tutorial.collected, required:3 });
      if (this.tutorial.collected >= 3) {
        this.tutorial.step = 'plant_sunflower';
        this.tutorial.target = { row: 2, col: 3 };
        this.emit('tutorialStep', { step: this.tutorial.step, target: this.tutorial.target });
      }
    }
    return s.value;
  }

  spawnSun(x, y, z, fromSky, toss, value) {
    // 四战场阳光菇传显式 value；未传时用基础值+商店向日葵强化加值
    const v = value != null ? value : 25 + this.sunBonus;
    const s = { id: this.sunId++, x, y, z, value: v, life: 15, fromSky, fallTo: fromSky ? 0.4 : y };
    if (toss) {
      // 向日葵抛掷：向右前方抛物线飞出，落在本格或右隔一格内
      s.tossed = true;
      s.settled = false;
      s.vx = 0.25 + this.rng() * 0.65;
      s.vy = 2.2;
    }
    this.suns.push(s);
    this.emit('sunSpawned', { x, y, z, fromSky });
  }

  /* ---------- 解锁卡牌掉落：本关新植物卡，最后一只僵尸死后抛出 ---------- */
  pendingUnlockTypes() {
    if (this.levelIndex < 3) return []; // 教程关1-3不掉卡（向日葵/豌豆等维持原解锁方式）
    const next = this.levelIndex + 2;   // 通关本关后 unlockedLevel 将升到 关卡序号+2
    return Object.keys(PLANT_UNLOCK_LEVEL)
      .filter(t => PLANT_UNLOCK_LEVEL[t] === next && PLANT_UNLOCK_LEVEL[t] > this.unlockedLevel);
  }

  collectCardDrop(id) {
    const d = this.cardDrops.find(x => x.id === id);
    if (!d) return null;
    this.cardDrops.splice(this.cardDrops.indexOf(d), 1);
    this.emit('cardCollected', { id, plant: d.type }); // 事件 type 字段被事件名占用，植物品种用 plant 传
    return d.type;
  }

  /* ---------- 僵尸 ---------- */
  spawnZombie(type, row) {
    const def = ZOMBIES[type];
    const dif = this.diff || DIFFICULTIES.normal;
    const z = {
      id: this.zombieId++, type, row,
      x: GRID_COLS + 3.6 + this.rng() * 0.8, // 出生点在草坪外3格多的马路方向
      hp: Math.round(def.hp * dif.hpMul), maxHp: Math.round(def.hp * dif.hpMul),
      speed: def.speed * dif.speedMul, raging: false, eating: null, slowT: 0, freezeT: 0,
      paperHp: Math.round((def.paperHp || 0) * dif.hpMul),
      armorMul: def.armorMul || 1, burnResist: def.burnResist || 0, slowResist: def.slowResist || 0, freezeResist: def.freezeResist || 0,
      regen: def.regen || 0, dashEvery: def.dashEvery || 0,
      dashSpeed: def.dashSpeed || 1, dashTimer: def.dashEvery || 0, dashT: 0,
    };
    /* 夜晚战场：概率从墓碑里钻出（原地出现，带钻出动画） */
    let fromGrave = false;
    const bf = BATTLEFIELDS[this.battlefield];
    if (this.battlefield === 'night' && this.graves.length && this.rng() < (bf.graveSpawnChance || 0)) {
      const g = this.graves[Math.floor(this.rng() * this.graves.length)];
      z.row = g.row; z.x = g.col + 0.5;
      fromGrave = true;
    }
    this.zombies.push(z);
    this.emit('zombieSpawned', { id: z.id, type, row: z.row, fromGrave });
    return z;
  }

  hurtZombie(z, dmg, slow, src) {
    if (z.hp <= 0) return;
    dmg *= (z.armorMul || 1) * (src === 'fireflower' ? 1 - (z.burnResist || 0) : 1);
    if (z.paperHp > 0) {
      z.paperHp -= dmg;
      if (z.paperHp <= 0) { z.raging = true; z.speed = ZOMBIES[z.type].rageSpeed * (this.diff.speedMul || 1); this.emit('zombieRage', { id: z.id }); }
    } else {
      z.hp -= dmg;
    }
    if (slow) z.slowT = Math.max(z.slowT, 3.5 * (1 - (z.slowResist || 0)));
    if (z.hp <= 0) {
      this.zombies.splice(this.zombies.indexOf(z), 1);
      this.kills++;
      this.lastDeathPos = { x: z.x, row: z.row }; // 解锁卡从最后一只僵尸的尸体位置抛出
      if (src) this.addGrowth(src, 1); // 击杀归因：喂给对应植物的成长经验
      this.emit('zombieDied', { id: z.id, type: z.type, row: z.row });
    }
  }

  explodeAt(row, col, radius, dmg, src) {
    this.emit('explosion', { row, col, radius });
    const cx = col + 0.5;
    for (const z of [...this.zombies]) {
      if (Math.abs(z.row - row) <= radius && z.x >= cx - radius - 0.6 && z.x <= cx + radius + 0.7) {
        this.hurtZombie(z, dmg, false, src);
      }
    }
  }

  /* ---------- 主循环 ---------- */
  step(dt) {
    if (this.state !== 'playing') return;
    dt = Math.min(dt, 0.1);
    this.time += dt;

    // 卡片冷却
    for (const k of Object.keys(this.cardCooldowns)) {
      if (this.cardCooldowns[k] > 0) this.cardCooldowns[k] = Math.max(0, this.cardCooldowns[k] - dt);
    }

    // 天降阳光（夜晚战场没有天降阳光，只能靠植物生产；噩梦间隔+2秒）
    if (BATTLEFIELDS[this.battlefield].skySun !== false) {
      this.sunTimer -= dt;
      if (this.sunTimer <= 0) {
        this.sunTimer = this.skySunEvery * (0.8 + this.rng() * 0.4);
        const col = Math.floor(this.rng() * GRID_COLS);
        const row = Math.floor(this.rng() * GRID_ROWS);
        this.spawnSun(col + 0.5, 7.5, row + 0.5, true);
      }
    }

    // 阳光存活
    for (const s of [...this.suns]) {
      s.life -= dt;
      if (s.tossed && !s.settled) {
        // 抛物线飞行：重力下坠，落到草面就停
        s.vy -= 6 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.y <= 0.35 && s.vy < 0) { s.y = 0.35; s.settled = true; s.vx = 0; s.vy = 0; }
      }
      if (s.life <= 0) { this.suns.splice(this.suns.indexOf(s), 1); this.emit('sunExpired', { id: s.id }); }
    }

    // 解锁卡牌掉落：与阳光同款抛物线物理，落定后等待拾取
    for (const d of [...this.cardDrops]) {
      if (!d.emitted) {
        /* 依次抛出：多卡间隔0.8秒，到点才发事件让视图生成卡牌 */
        d.delay -= dt;
        if (d.delay <= 0) { d.emitted = true; this.emit('cardDrop', { id: d.id, type: d.type, x: d.x, z: d.z }); }
        continue;
      }
      if (!d.settled) {
        d.vy -= 6 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        if (d.y <= 0.35 && d.vy < 0) { d.y = 0.35; d.settled = true; d.vx = 0; d.vy = 0; }
      }
    }

    // 波次调度（新手教程未完成时暂停开波，教程即第一波前的准备）
    if (!(this.tutorial && !this.tutorial.done)) {
      if (this.waveSpawning) {
        const w = this.waveSpawning;
        w.t += dt;
        for (const item of [...w.queue]) {
          if (w.t >= item.delay) {
            w.queue.splice(w.queue.indexOf(item), 1);
            // 教程后的第一波：僵尸固定从教程种植行出现，让豌豆射手学以致用
            const row = (this.tutorial && this.waveIndex === 0) ? 2 : Math.floor(this.rng() * GRID_ROWS);
            this.spawnZombie(item.type, row);
          }
        }
        if (w.queue.length === 0) this.waveSpawning = null;
      } else {
        this.waveTimer -= dt;
        const laneCleared = this.zombies.length === 0;
        // 每波开波前强制停3秒，给玩家喘息
        const due = this.waveTimer <= 0 || (laneCleared && this.waveIndex >= 0);
        if (due && this.preWave <= 0) this.preWave = 3;
        if (this.preWave > 0) {
          this.preWave -= dt;
          if (this.preWave <= 0) { this.preWave = 0; this.startWave(); }
        }
      }
      // 最后一波已进场且场上僵尸清零：这才算守住了
      if (this.finalWaveStarted && !this.waveSpawning && this.zombies.length === 0) {
        if (this.dropWait > 0) {
          /* 掉落卡等待拾取：全收或超时（约10秒）才结算；超时的卡自动视为已拾取，绝不出现赢了不解锁 */
          this.dropWait -= dt;
          if (this.cardDrops.length === 0 || this.dropWait <= 0) {
            for (const d of [...this.cardDrops]) this.emit('cardCollected', { id: d.id, plant: d.type, auto: true });
            this.cardDrops.length = 0;
            this.dropWait = 0;
            this.win();
          }
        } else {
          const dropTypes = this.skipDrops ? [] : this.pendingUnlockTypes();
          if (dropTypes.length > 0) {
            /* 本关有新植物：从最后一只僵尸的位置依次抛出解锁卡（间隔0.8秒），拾取后才结算 */
            const pos = this.lastDeathPos || { x: GRID_COLS / 2, row: GRID_ROWS / 2 - 0.5 };
            dropTypes.forEach((t, i) => {
              this.cardDrops.push({
                id: this.cardDropId++, type: t,
                x: pos.x, y: 1.2, z: pos.row + 0.5,
                vx: 0.3 + this.rng() * 0.5, vy: 2.4, settled: false, life: 10, delay: i * 0.8,
              });
            });
            this.dropWait = 10;
          } else {
            this.win();
          }
        }
      }
    }

    // 情境提示：第一波僵尸逼近而场上没有射手
    if (!this.hintedShooter && this.waveIndex === 0
        && this.zombies.some(z => z.x < 6)
        && !this.plants.some(p => p.type === 'peashooter' || p.type === 'snowpea')) {
      this.hintedShooter = true;
      this.emit('hint', { key: 'needShooter' });
    }

    this.stepPlants(dt);
    this.stepProjectiles(dt);
    this.stepZombies(dt);
    this.stepMowers(dt);

    // 加点成长：连环樱桃的二段爆炸队列
    for (const b of [...this.pendingBooms]) {
      b.t -= dt;
      if (b.t <= 0) {
        this.pendingBooms.splice(this.pendingBooms.indexOf(b), 1);
        this.explodeAt(b.row, b.col, b.radius, b.dmg, b.src);
      }
    }
  }

  stepPlants(dt) {
    for (const p of [...this.plants]) {
      const def = this.plantDef(p.type); // 含成长加成的有效数值
      p.t += dt;
      if (p.hp <= 0) {
        this.grid[p.row][p.col] = null;
        this.plants.splice(this.plants.indexOf(p), 1);
        this.emit('plantRemoved', { id: p.id, row: p.row, col: p.col, eaten: true });
        continue;
      }
      if (p.type === 'sunflower' || p.type === 'sunshroom') {
        p.fireT += dt;
        const every = p.fireT < def.firstSun ? def.firstSun : def.sunEvery;
        if (p.fireT >= def.sunEvery && p.t >= def.firstSun - 0.01) {
          if (p.fireT >= (p.nextSun || def.firstSun)) {
            p.nextSun = def.sunEvery;
            /* 加点成长：向日葵双倍阳光概率最高25%；阳光菇夜晚产量+35%，相邻增益暂未开放 */
            const up = this.upgradeLevel(p.type);
            let value = def.sunValue || (p.type === 'marigold' ? 15 : 25);
            if (p.type === 'sunshroom') {
              if (up >= 20 && this.battlefield === 'night') value *= 2;
              if (up >= 30) {
                let adj = 0;
                for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
                  if (!dr && !dc) continue;
                  const n = this.grid[p.row + dr] && this.grid[p.row + dr][p.col + dc];
                  if (n && n.type === 'sunshroom') adj++;
                }
                value = Math.round(value * (1 + 0.2 * adj));
              }
            }
            this.spawnSun(p.col + 0.5, 1.2, p.row + 0.5, false, true, value);
            if (p.type === 'sunflower' && up >= 20 && this.rng() < 0.5) {
              this.spawnSun(p.col + 0.5, 1.2, p.row + 0.5, false, true, value); // 双倍阳光：多产一颗
            }
            p.fireT = 0;
          }
        }
      } else if (p.type === 'marigold') {
        /* 金盏花改产金币（2026-12-17）：不进阳光体系，首枚约30秒、之后约60秒一枚，
         * 金币直接进战绩余额；加点可缩短间隔/概率双产，场上弹金币动画由视图层处理 */
        p.fireT += dt;
        if (p.fireT >= (p.nextCoin || def.firstCoin)) {
          p.nextCoin = def.coinEvery;
          p.fireT = 0;
          const coins = this.rng() < (def.coinDoubleProb || 0) / 100 ? 2 : 1;
          this.emit('coinDrop', { id: this.sunId++, row: p.row, col: p.col, coins });
        }
      } else if (['peashooter','snowpea','fireflower','cactus','melonpult','gloomshroom','starfruit'].includes(p.type)) {
        const laneRadius = (p.type === 'gloomshroom' || p.type === 'starfruit') ? 1 : 0;
        const target = this.zombies.some(z => Math.abs(z.row - p.row) <= laneRadius && z.x > p.col - 0.2 && z.x < GRID_COLS + 1.5);
        if (target) {
          p.fireT += dt;
          if (p.fireT >= def.fireEvery) {
            p.fireT = 0;
            /* 加点成长：豌豆/双发的连发数与各发伤害按加点等级换算 */
            const shots = this.shotsOf(p.type, def);
            this.firePea(p, def);
            for (let i = 1; i < shots.length; i++) {
              p.pendingShot = 0.15 * i; // 后续各发间隔0.15秒补上
              p.pendingDmg = shots[i];
              break; // pendingShot 一次只排一发，剩余发在 pendingShots 队列里
            }
            if (shots.length > 2) p.pendingShots = shots.slice(2);
          }
        } else p.fireT = Math.min(p.fireT, def.fireEvery - 0.05);
        if (p.pendingShot > 0) {
          p.pendingShot -= dt;
          if (p.pendingShot <= 0) {
            p.pendingShot = 0;
            this.firePea(p, def, p.pendingDmg);
            const rest = p.pendingShots;
            if (rest && rest.length) {
              p.pendingShots = rest.slice(1);
              p.pendingShot = 0.15;
              p.pendingDmg = rest[0];
            } else p.pendingShots = null;
          }
        }
      } else if (p.type === 'cherrybomb' || p.type === 'squash' || p.type === 'jalapeno') {
        if (!p.fusing) { p.fusing = true; this.emit('cherryFuse', { id: p.id, row: p.row, col: p.col }); }
        p.fireT += dt;
        if (p.fireT >= def.fuse) {
          const up = this.upgradeLevel(p.type);
          const keepSeed = p.type === 'cherrybomb' && up >= 10 && this.rng() * 100 < 50; // 樱桃炸弹Lv10：50%概率不消耗
          this.explodeAt(p.row, p.col, def.radius, def.explodeDamage, p.type);
          if (keepSeed) {
            p.fusing = false; p.fireT = 0; p.armed = true; // 留种：留在原地可再炸一次
            this.emit('plant', { id: p.id, type: p.type, row: p.row, col: p.col, onBase: p.onBase || null });
          } else {
            this.grid[p.row][p.col] = null;
            this.plants.splice(this.plants.indexOf(p), 1);
            this.emit('plantRemoved', { id: p.id, row: p.row, col: p.col, exploded: true });
            if (p.type === 'cherrybomb' && up >= 30 && this.rng() * 100 < 30) {
              this.pendingBooms.push({ row: p.row, col: p.col, radius: def.radius, dmg: def.explodeDamage, t: 0.5, src: p.type }); // 连环樱桃
            }
          }
        }
      } else if (p.type === 'potatomine') {
        if (!p.armed) {
          if (p.t >= def.armTime) { p.armed = true; this.emit('mineArmed', { id: p.id }); }
        } else {
          const touch = this.zombies.find(z => z.row === p.row && Math.abs(z.x - (p.col + 0.5)) < 0.7);
          if (touch) {
            const up = this.upgradeLevel('potatomine');
            this.explodeAt(p.row, p.col, 0, def.explodeDamage, 'potatomine');
            this.grid[p.row][p.col] = null;
            this.plants.splice(this.plants.indexOf(p), 1);
            this.emit('plantRemoved', { id: p.id, row: p.row, col: p.col, exploded: true });
            /* 加点成长：Lv10+概率炸后留雷（Lv30必留），新雷即刻待命 */
            if (this.rng() * 100 < (up >= 30 ? 100 : up >= 10 ? 30 : 0)) {
              const np = { id: this.plantId++, type: 'potatomine', row: p.row, col: p.col, hp: def.hp, maxHp: def.hp, t: 0, fireT: 0, armed: true, fusing: false, chewing: 0, onBase: p.onBase || null };
              this.grid[p.row][p.col] = np;
              this.plants.push(np);
              this.emit('plant', { id: np.id, type: np.type, row: np.row, col: np.col, onBase: np.onBase });
            }
          }
        }
      } else if (p.type === 'chomper') {
        if (p.chewing > 0) {
          p.chewing -= dt;
        } else {
          /* 加点成长：Lv20可吞橄榄球、Lv30可吞巨人（基础版都吞不下） */
          const up = upgradeStats('chomper', this.upgradeLevel('chomper'));
          const prey = this.zombies.find(z => {
            if (z.row !== p.row || z.x <= p.col + 0.2 || z.x >= p.col + 1 + def.range) return false;
            if (ZOMBIES[z.type].boss || (z.type === 'giant' && !up.eatGiant)) return false;
            if (z.type === 'football' && !up.eatFootball) return false;
            return true;
          });
          if (prey) {
            this.zombies.splice(this.zombies.indexOf(prey), 1);
            this.kills++;
            this.addGrowth('chomper', 1); // 吞噬也算大嘴花的击杀
            if (up.sunBack) this.sun += up.sunBack; // Lv10：每吞一只回25阳光
            this.emit('zombieDied', { id: prey.id, type: prey.type, row: prey.row, eaten: true });
            p.chewing = def.chewTime;
            this.emit('chomp', { id: p.id });
          }
        }
      } else if (p.type === 'wallnut' || p.type === 'tallnut' || p.type === 'garlic') {
        /* 加点成长：Lv3+每30秒回复最大耐久百分比 */
        const up = upgradeStats(p.type, this.upgradeLevel(p.type));
        if (up.regenPct) {
          p.regenT = (p.regenT || 0) + dt;
          if (p.regenT >= 30) {
            p.regenT = 0;
            if (p.hp < p.maxHp) {
              p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * up.regenPct / 100));
              this.emit('wallnutHeal', { id: p.id });
            }
          }
        }
      }
    }
  }

  /* 连发数与各发伤害：豌豆/双发射手按加点等级换算（发序0为主射） */
  shotsOf(type, def) {
    const up = this.upgradeLevel(type);
    const main = def.damage + this.dmgBonus;
    if (type === 'peashooter') {
      const u = upgradeStats('peashooter', up);
      if (u.quad) return [main, main, main, main]; // 预留未来特殊形态；当前基础成长不开放四连发
      const shots = [main];
      if (this.rng() * 100 < u.doubleProb) shots.push(main * u.secondDmgPct / 100);
      if (shots.length === 2 && this.rng() * 100 < u.tripleProb) shots.push(main);
      return shots;
    }
    return [main]; // 寒冰豌豆单发
  }

  firePea(p, def, dmgOverride) {
    const rows = def.multiLane ? [p.row - 1, p.row, p.row + 1].filter(row => row >= 0 && row < GRID_ROWS) : [p.row];
    for (const row of rows) {
      const projectile = { id: this.projectileId++, row, col: p.col, x: p.col + 0.55, dmg: dmgOverride != null ? dmgOverride : def.damage + this.dmgBonus, slow: !!def.snow || !!def.slow, src: p.type, burn: !!def.burn, pierce: !!def.pierce, splash: !!def.splash };
      /* 加点成长：寒冰豌豆Lv10+按概率冰冻定身1秒（发射时掷骰，命中即生效） */
      if (p.type === 'snowpea') {
        const u = upgradeStats('snowpea', this.upgradeLevel('snowpea'));
        projectile.freeze = u.freezeProb > 0 && this.rng() * 100 < u.freezeProb;
      }
      this.projectiles.push(projectile);
      // 事件携带本次发射的不可变快照；视图层不能在稍后消费时再猜测数组中的“最后一发”。
      this.emit('peaShot', { projectile: { ...projectile }, row, col: p.col, snow: projectile.slow });
    }
  }

  stepProjectiles(dt) {
    for (const pr of [...this.projectiles]) {
      pr.x += 6 * dt;
      if (pr.x > GRID_COLS + 2) { this.projectiles.splice(this.projectiles.indexOf(pr), 1); continue; }
      const hit = this.zombies.find(z => z.row === pr.row && Math.abs(z.x - pr.x) < 0.42 && z.hp > 0);
      if (hit) {
        if (pr.freeze) hit.freezeT = 1 * (1 - (hit.freezeResist || 0)); // 首领可抵抗部分冰冻时长
        if (pr.burn) {
          /* 烈焰花：命中不一次性结算直伤，改为持续灼烧——3秒内每0.5秒扣一小口，总量≈原单发伤害 */
          hit.burnT = Math.max(hit.burnT || 0, 3);
          hit.burnDmg = pr.dmg / 6;
        } else {
          this.hurtZombie(hit, pr.dmg, pr.slow, pr.src);
        }
        if (pr.splash) this.explodeAt(hit.row, Math.max(0, Math.min(GRID_COLS - 1, Math.floor(hit.x))), 1, Math.round(pr.dmg * 0.45), pr.src);
        if (pr.pierce) { pr.dmg *= 0.65; pr.x += 0.45; } else this.projectiles.splice(this.projectiles.indexOf(pr), 1);
        this.emit('peaHit', { row: pr.row, x: pr.x, snow: pr.slow, id: hit.id, dmg: pr.dmg });
      }
    }
  }

  stepZombies(dt) {
    /* 坚果强化只在僵尸啃食坚果墙时生效，不再全局削弱所有僵尸的啃咬伤害。 */
    /* 加点成长：寒冰豌豆Lv3+减速更强（0.45→0.40） */
    const snowUp = this.upgradeLevel('snowpea');
    const slowF = snowUp >= 3 ? 0.45 - upgradeStats('snowpea', snowUp).slowBonus / 100 : 0.45;
    for (const z of [...this.zombies]) {
      if (z.slowT > 0) z.slowT -= dt;
      if (z.freezeT > 0) { z.freezeT -= dt; z.eating = null; continue; } // 冰冻定身：不动不啃
      if (z.burnT > 0) { z.burnT -= dt; if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) this.hurtZombie(z, z.burnDmg || 8, false, 'fireflower'); }
      if (z.regen > 0) z.hp = Math.min(z.maxHp, z.hp + z.regen * dt);
      if (z.dashEvery > 0) {
        z.dashTimer -= dt;
        if (z.dashTimer <= 0 && z.dashT <= 0) { z.dashT = 1.25; z.dashTimer = z.dashEvery; }
        if (z.dashT > 0) z.dashT = Math.max(0, z.dashT - dt);
      }
      const spd = z.speed * (z.slowT > 0 ? slowF : 1) * (z.dashT > 0 ? z.dashSpeed : 1);
      // 前方有植物则啃食
      const col = Math.floor(z.x - 0.25);
      const target = (col >= 0 && col < GRID_COLS) ? this.grid[z.row][col] : null;
      if (target && z.x - col < 0.75) {
        if (ZOMBIES[z.type].crush) {
          // 巨人僵尸踩扁植物：直接砸毁继续前进，不吃不啃
          target.hp = 0;
          this.emit('plantCrushed', { id: target.id, row: z.row, col });
        } else {
          z.eating = target;
          const targetUp = target.type === 'wallnut' ? upgradeStats('wallnut', this.upgradeLevel('wallnut')) : null;
          const biteDmg = 100 * (1 - (targetUp?.glueSlow || 0) / 100) * (this.diff.biteMul || 1);
          target.hp -= biteDmg * dt;
          if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) {
            this.emit('zombieBite', { id: z.id });
            if (target.type === 'wallnut' && targetUp?.reflect) this.hurtZombie(z, targetUp.reflect, false, 'wallnut');
          }
        }
      } else {
        z.eating = null;
        z.x -= spd * dt;
      }
      if (z.x < -0.55) {
        const mower = this.mowers[z.row];
        if (!mower.used) {
          mower.used = true; mower.active = true;
          this.emit('mowerGo', { row: z.row });
          if (this.tutorial && !this.tutorial.done && this.tutorial.step === 'mower_demo' && z.id === this.tutorial.demoZombieId) {
            this.tutorial.step = 'mower_complete';
            this.emit('tutorialStep', { step:this.tutorial.step, target:null });
          }
        } else {
          this.lose(z);
          return;
        }
      }
    }
  }

  stepMowers(dt) {
    this.mowers.forEach((m, row) => {
      if (!m.active) return;
      const kill = () => {
        for (const z of [...this.zombies]) {
          if (z.row === row && Math.abs(z.x - m.x) < 0.8) {
            this.zombies.splice(this.zombies.indexOf(z), 1);
            this.kills++;
            this.lastDeathPos = { x: z.x, row }; // 割草机击杀同样记录位置（解锁卡抛点）
            this.emit('zombieDied', { id: z.id, type: z.type, row, mowed: true });
          }
        }
      };
      kill();          // 先判定再前进，避免当步冲过触发点
      m.x += 9 * dt;
      kill();
      if (m.x > GRID_COLS + 2) m.active = false;
    });
  }

  win() { this.state = 'won'; this.emit('gameOver', { win: true, kills: this.kills, time: this.time, sunSpent: this.sunSpent }); }

  startWave() {
    if (this.finalWaveStarted) return; // 最后一波已进场，不再空转加波
    this.waveIndex++;
    if (this.waveIndex >= this.level.waves.length) {
      // 最后一波已全部进场：等场上僵尸清零再判胜，不再立刻赢（用户试玩反馈）
      this.finalWaveStarted = true;
      return;
    }
    const wave = this.level.waves[this.waveIndex];
    /* 噩梦出怪密度+20%：出怪延时按密度压缩（同批僵尸更早进场） */
    const density = this.diff.densityMul || 1;
    this.waveSpawning = { queue: wave.zombies.map(z => ({ ...z, delay: z.delay / density })), t: 0 };
    this.waveTimer = this.waveBreak;
    const boss = wave.zombies.find(item => ZOMBIES[item.type]?.boss);
    this.emit('waveStart', { index: this.waveIndex, bigWave: !!wave.bigWave, total: this.level.waves.length, bossType: boss?.type || null, bossName: boss ? ZOMBIES[boss.type].name : null });
    if (wave.bigWave && !this.hintedBigWave) {
      this.hintedBigWave = true;
      this.emit('hint', { key: 'bigWave' });
    }
  }
  lose(z) {
    this.state = 'lost';
    this.emit('gameOver', { win: false, row: z ? z.row : -1, kills: this.kills, time: this.time, sunSpent: this.sunSpent });
  }

  /* ---------- 新手教程 ---------- */
  startTutorialMowerDemo() {
    if (!this.tutorial || this.tutorial.done || this.tutorial.step !== 'meet_mower') return false;
    this.tutorial.step = 'mower_demo';
    this.tutorial.demoRow = 2;
    this.emit('tutorialStep', { step:this.tutorial.step, target:null });
    // 在射手射程之外、割草机前方生成一只演示僵尸，让玩家亲眼看到割草机自动触发。
    const z = this.spawnZombie('normal', this.tutorial.demoRow);
    z.x = 0.38;
    z.speed = Math.min(z.speed, 0.48);
    this.tutorial.demoZombieId = z.id;
    return true;
  }
  finishTutorial(skipped) {
    if (!this.tutorial || this.tutorial.done) return;
    this.tutorial.done = true;
    this.waveTimer = Math.min(this.waveTimer, 8); // 教程结束别让玩家干等
    this.emit('tutorialDone', { skipped });
  }
  skipTutorial() { this.finishTutorial(true); }
  /* 4号窗：meet_mower 步骤由玩家点「知道了」正常结课 */
  completeTutorial() { this.finishTutorial(false); }

  progress() {
    return { wave: Math.min(this.waveIndex + 1, this.level.waves.length), total: this.level.waves.length };
  }
}

export { Game, PLANTS, ZOMBIES, LEVEL, LEVELS, BATTLEFIELDS, GRID_ROWS, GRID_COLS, mulberry32, PLANT_UNLOCK_LEVEL, PLANT_GROWTH, PLANT_DESC, ZOMBIE_DESC, growthLevelOf, DIFFICULTIES, pointsForWin, POINT_MILESTONES, REPEAT_CLEAR_POINTS, FINAL_BOSS_REPEAT_POINTS, REWARDED_GROWTH_MULTIPLIER, upgradeStats, UPGRADE_MAX };
