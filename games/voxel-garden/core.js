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
  repeater:   { name: '双发射手', cost: 150, hp: 300,  cooldown: 8,  damage: 22,  fireEvery: 1.5, shots: 2 },
  snowpea:    { name: '寒冰豌豆', cost: 175, hp: 300,  cooldown: 8,  damage: 22,  fireEvery: 1.5, slow: true },
  wallnut:    { name: '坚果墙',   cost: 50,  hp: 4000, cooldown: 18 },
  cherrybomb: { name: '樱桃炸弹', cost: 150, hp: 9999, cooldown: 22, explodeDamage: 1800, fuse: 1.1, radius: 1 },
  potatomine: { name: '土豆雷',   cost: 25,  hp: 300,  cooldown: 18, armTime: 12, explodeDamage: 1800 },
  chomper:    { name: '大嘴花',   cost: 150, hp: 300,  cooldown: 18, chewTime: 7, range: 1.2 },
  /* 战场专属植物：阳光菇（夜晚经济）、睡莲（泳池水路基底）、花盆（屋顶基底） */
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
/* 关卡→战场分配：1-3白天、4-5夜晚、6-8泳池、9-10屋顶 */
const battlefieldForIndex = (i) => (i < 3 ? 'day' : i < 5 ? 'night' : i < 8 ? 'pool' : 'roof');

const ZOMBIES = {
  normal:    { name: '普通僵尸',   hp: 200,  speed: 0.20 },
  cone:      { name: '路障僵尸',   hp: 560,  speed: 0.20 },
  bucket:    { name: '铁桶僵尸',   hp: 1300, speed: 0.18 },
  newspaper: { name: '读报僵尸',   hp: 380,  speed: 0.22, rageSpeed: 0.60, paperHp: 150 },
  flag:      { name: '旗帜僵尸',   hp: 200,  speed: 0.32 },
  football:  { name: '橄榄球僵尸', hp: 1100, speed: 0.38 },
  giant:     { name: '巨人僵尸',   hp: 6000, speed: 0.16, crush: true },
};

/* 关卡配置表：每关是独立的一局，有自己的出怪表；新僵尸按关解锁（1普通/2路障/3普+路/4铁桶/5读报/6全兵种+旗帜大潮/7橄榄球/10巨人Boss）。
 * 节奏与难度曲线（2026-12-15 重做）：firstDelay 开局准备、waveBreak 波间喘息随关卡递减（25/15 → 12/10）；
 * 末波大潮出怪密度逐关加大（约0.6→0.8只/秒）；总威胁值（按僵尸血量+报纸血量合计）逐关平滑上升，第10关巨人Boss大潮为最高潮。 */
const LEVEL_BASE = { skySunEvery: 7.5 };

/* 植物图鉴文案（图鉴面板用，逻辑层只存文案不存数值） */
const PLANT_DESC = {
  sunflower: '每隔几秒产出25阳光，经济核心，先种它攒阳光',
  peashooter: '朝同行僵尸发射豌豆，最基础的输出手',
  repeater: '一次连射两颗豌豆，火力翻倍的豌豆射手',
  snowpea: '冰豌豆命中后冻慢僵尸，拖慢进攻节奏',
  wallnut: '高耐久肉盾挡住僵尸去路，血量越低越矮',
  cherrybomb: '种下后点燃引信即爆炸，炸伤一片区域的僵尸（一次性）',
  potatomine: '埋伏12秒后激活，僵尸踩到即炸（一次性）',
  chomper: '近身一口吞掉僵尸，咀嚼几秒后才能再吞（巨人除外）',
  sunshroom: '夜晚专属经济，产15阳光的小蘑菇（夜晚战场才可见）',
  lilypad: '泳池水路的基座，先种它才能在水上种植物（泳池战场才可见）',
  flowerpot: '屋顶的基座，先放它才能在屋顶种植物（屋顶战场才可见）',
};

/* 植物解锁：按冒险进度（第X关起可用，1=开局可用；战场专属植物随战场关卡开放） */
const PLANT_UNLOCK_LEVEL = {
  sunflower: 1, peashooter: 1,
  wallnut: 2, potatomine: 3, repeater: 4,
  snowpea: 5, cherrybomb: 6, chomper: 7,
  sunshroom: 4, lilypad: 6, flowerpot: 9,
};

/* 植物能力成长：击杀积累经验升级（Lv1~Lv3），升级加成见 bonus */
const PLANT_GROWTH = {
  thresholds: [10, 30], // 累计击杀达到 10 → Lv2，30 → Lv3
  bonus: {
    sunflower:  { desc: '每级产阳光间隔缩短1秒', sunEveryCut: 1 },
    peashooter: { desc: '每级伤害+15%', dmgMul: 0.15 },
    repeater:   { desc: '每级伤害+15%', dmgMul: 0.15 },
    snowpea:    { desc: '每级伤害+15%', dmgMul: 0.15 },
    wallnut:    { desc: '每级耐久+25%', hpMul: 0.25 },
    cherrybomb: { desc: '每级爆炸伤害+15%', explodeMul: 0.15 },
    potatomine: { desc: '每级爆炸伤害+15%', explodeMul: 0.15 },
    chomper:    { desc: '每级咀嚼时间缩短1秒', chewCut: 1 },
    sunshroom:  { desc: '每级产阳光间隔缩短1秒', sunEveryCut: 1 },
    lilypad:    { desc: '每级耐久+25%', hpMul: 0.25 },
    flowerpot:  { desc: '每级耐久+25%', hpMul: 0.25 },
  },
};
function growthLevelOf(xp) {
  let lv = 1;
  for (const t of PLANT_GROWTH.thresholds) if ((xp || 0) >= t) lv++;
  return lv;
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
    { zombies: [{ type: 'newspaper', delay: 0 }, { type: 'newspaper', delay: 5 }, { type: 'cone', delay: 9 }, { type: 'bucket', delay: 14 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'bucket', delay: 7 }, { type: 'cone', delay: 12 }, { type: 'newspaper', delay: 16 }, { type: 'normal', delay: 20 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'newspaper', delay: 6 }, { type: 'cone', delay: 10 }, { type: 'bucket', delay: 15 }, { type: 'normal', delay: 20 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'newspaper', delay: 6 }, { type: 'cone', delay: 10 }, { type: 'bucket', delay: 15 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'bucket', delay: 5 }, { type: 'newspaper', delay: 10 }, { type: 'normal', delay: 14 }, { type: 'cone', delay: 18 }] },
    { bigWave: true, zombies: [
      { type: 'flag', delay: 0 },
      { type: 'cone', delay: 1 }, { type: 'normal', delay: 1.5 }, { type: 'bucket', delay: 3 },
      { type: 'normal', delay: 5 }, { type: 'cone', delay: 6 }, { type: 'newspaper', delay: 8 },
      { type: 'bucket', delay: 10 }, { type: 'cone', delay: 12 }, { type: 'normal', delay: 13 },
      { type: 'bucket', delay: 16 }, { type: 'normal', delay: 17 }, { type: 'cone', delay: 19 },
    ] },
  ] },
  { name: '第7关', ...LEVEL_BASE, firstDelay: 16, waveBreak: 12, waves: [
    { zombies: [{ type: 'football', delay: 0 }, { type: 'cone', delay: 6 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'football', delay: 5 }, { type: 'normal', delay: 10 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 6 }, { type: 'newspaper', delay: 12 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'football', delay: 5 }, { type: 'cone', delay: 10 }, { type: 'normal', delay: 15 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'newspaper', delay: 5 }, { type: 'bucket', delay: 10 }, { type: 'cone', delay: 14 }, { type: 'football', delay: 18 }, { type: 'football', delay: 21 }] },
    { bigWave: true, zombies: [
      { type: 'football', delay: 0 }, { type: 'bucket', delay: 1.5 }, { type: 'football', delay: 3 },
      { type: 'cone', delay: 4.5 }, { type: 'newspaper', delay: 6 }, { type: 'bucket', delay: 7.5 },
      { type: 'football', delay: 9 }, { type: 'normal', delay: 10.5 }, { type: 'cone', delay: 12 },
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
  { name: '第10关', ...LEVEL_BASE, firstDelay: 12, waveBreak: 10, waves: [
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 5 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'football', delay: 4 }, { type: 'newspaper', delay: 8 }, { type: 'cone', delay: 12 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'football', delay: 4 }, { type: 'bucket', delay: 9 }, { type: 'football', delay: 13 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'newspaper', delay: 4 }, { type: 'football', delay: 8 }, { type: 'bucket', delay: 12 }, { type: 'cone', delay: 16 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 3 }, { type: 'football', delay: 7 }, { type: 'newspaper', delay: 11 }, { type: 'bucket', delay: 15 }] },
    { zombies: [{ type: 'football', delay: 0 }, { type: 'bucket', delay: 4 }, { type: 'cone', delay: 8 }, { type: 'football', delay: 12 }, { type: 'newspaper', delay: 16 }, { type: 'bucket', delay: 20 }] },
    { bigWave: true, zombies: [
      { type: 'giant', delay: 0 },
      { type: 'football', delay: 1.5 }, { type: 'bucket', delay: 3 }, { type: 'football', delay: 4.5 },
      { type: 'cone', delay: 6 }, { type: 'newspaper', delay: 7.5 }, { type: 'bucket', delay: 9 },
      { type: 'football', delay: 10.5 }, { type: 'normal', delay: 12 }, { type: 'cone', delay: 13 },
      { type: 'football', delay: 14 }, { type: 'bucket', delay: 15 },
    ] },
  ] },
];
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
    this.mowers = Array.from({ length: GRID_ROWS }, () => ({ used: false, active: false, x: -0.7 }));
    this.cardCooldowns = {};   // type -> 剩余秒
    this.waveIndex = -1;       // 当前波（-1 表示还没开始）
    this.finalWaveStarted = false; // 最后一波已全部进场（清完场上僵尸才判胜）
    this.waveTimer = this.level.firstDelay;
    this.waveSpawning = null;  // {queue:[{type,delay}], t}
    this.preWave = 0;          // 开波前停顿倒计时（秒）
    this.betweenWaves = false;
    this.state = 'playing';    // playing | won | lost
    this.time = 0;
    this.sunTimer = 3;
    this.sunId = 1;
    this.zombieId = 1;
    this.plantId = 1;
    this.bestWave = opts.bestWave || 0;
    this.kills = 0;              // 本局击杀数（战斗统计）
    this.sunSpent = 0;           // 本局消耗阳光（战斗统计）
    /* 战场系统：场地类型、夜晚墓碑格、起始阳光 */
    this.battlefield = this.level.battlefield || 'day';
    const bf = BATTLEFIELDS[this.battlefield];
    this.sun = (bf.startSun || 100) + (opts.extraSun || 0);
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
  plantDef(type) {
    const def = PLANTS[type];
    const lv = this.growthLevel(type);
    if (lv <= 1) return def;
    const b = PLANT_GROWTH.bonus[type];
    const d = Object.assign({}, def);
    if (b.dmgMul) d.damage = Math.round(def.damage * (1 + b.dmgMul * (lv - 1)));
    if (b.hpMul) d.hp = Math.round(def.hp * (1 + b.hpMul * (lv - 1)));
    if (b.explodeMul) d.explodeDamage = Math.round(def.explodeDamage * (1 + b.explodeMul * (lv - 1)));
    if (b.sunEveryCut) d.sunEvery = Math.max(5, def.sunEvery - b.sunEveryCut * (lv - 1));
    if (b.chewCut) d.chewTime = Math.max(3, def.chewTime - b.chewCut * (lv - 1));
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

  /* ---------- 僵尸 ---------- */
  spawnZombie(type, row) {
    const def = ZOMBIES[type];
    const z = {
      id: this.zombieId++, type, row,
      x: GRID_COLS + 3.6 + this.rng() * 0.8, // 出生点在草坪外3格多的马路方向
      hp: def.hp, maxHp: def.hp,
      speed: def.speed, raging: false, eating: null, slowT: 0,
      paperHp: def.paperHp || 0,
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
    if (z.paperHp > 0) {
      z.paperHp -= dmg;
      if (z.paperHp <= 0) { z.raging = true; z.speed = ZOMBIES[z.type].rageSpeed; this.emit('zombieRage', { id: z.id }); }
    } else {
      z.hp -= dmg;
    }
    if (slow) z.slowT = Math.max(z.slowT, 3.5);
    if (z.hp <= 0) {
      this.zombies.splice(this.zombies.indexOf(z), 1);
      this.kills++;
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

    // 天降阳光（夜晚战场没有天降阳光，只能靠植物生产）
    if (BATTLEFIELDS[this.battlefield].skySun !== false) {
      this.sunTimer -= dt;
      if (this.sunTimer <= 0) {
        this.sunTimer = this.level.skySunEvery * (0.8 + this.rng() * 0.4);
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
      if (this.finalWaveStarted && !this.waveSpawning && this.zombies.length === 0) this.win();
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
            this.spawnSun(p.col + 0.5, 1.2, p.row + 0.5, false, true, def.sunValue || 25);
            p.fireT = 0;
          }
        }
      } else if (p.type === 'peashooter' || p.type === 'snowpea' || p.type === 'repeater') {
        const target = this.zombies.some(z => z.row === p.row && z.x > p.col - 0.2 && z.x < GRID_COLS + 1.5);
        if (target) {
          p.fireT += dt;
          if (p.fireT >= def.fireEvery) {
            p.fireT = 0;
            this.firePea(p, def);
            if (def.shots === 2) p.pendingShot = 0.15; // 双发射手第二发稍后补上
          }
        } else p.fireT = Math.min(p.fireT, def.fireEvery - 0.05);
        if (p.pendingShot > 0) {
          p.pendingShot -= dt;
          if (p.pendingShot <= 0) { p.pendingShot = 0; this.firePea(p, def); }
        }
      } else if (p.type === 'cherrybomb') {
        if (!p.fusing) { p.fusing = true; this.emit('cherryFuse', { id: p.id, row: p.row, col: p.col }); }
        p.fireT += dt;
        if (p.fireT >= def.fuse) {
          this.explodeAt(p.row, p.col, def.radius, def.explodeDamage, 'cherrybomb');
          this.grid[p.row][p.col] = null;
          this.plants.splice(this.plants.indexOf(p), 1);
          this.emit('plantRemoved', { id: p.id, row: p.row, col: p.col, exploded: true });
        }
      } else if (p.type === 'potatomine') {
        if (!p.armed) {
          if (p.t >= def.armTime) { p.armed = true; this.emit('mineArmed', { id: p.id }); }
        } else {
          const touch = this.zombies.find(z => z.row === p.row && Math.abs(z.x - (p.col + 0.5)) < 0.7);
          if (touch) {
            this.explodeAt(p.row, p.col, 0, def.explodeDamage, 'potatomine');
            this.grid[p.row][p.col] = null;
            this.plants.splice(this.plants.indexOf(p), 1);
            this.emit('plantRemoved', { id: p.id, row: p.row, col: p.col, exploded: true });
          }
        }
      } else if (p.type === 'chomper') {
        if (p.chewing > 0) {
          p.chewing -= dt;
        } else {
          const prey = this.zombies.find(z => z.row === p.row && z.x > p.col + 0.2 && z.x < p.col + 1 + def.range && z.type !== 'giant');
          if (prey) {
            this.zombies.splice(this.zombies.indexOf(prey), 1);
            this.kills++;
            this.addGrowth('chomper', 1); // 吞噬也算大嘴花的击杀
            this.emit('zombieDied', { id: prey.id, type: prey.type, row: prey.row, eaten: true });
            p.chewing = def.chewTime;
            this.emit('chomp', { id: p.id });
          }
        }
      }
    }
  }

  firePea(p, def) {
    const projectile = { id: this.projectileId++, row: p.row, col: p.col, x: p.col + 0.55, dmg: def.damage + this.dmgBonus, slow: !!def.snow || !!def.slow, src: p.type };
    this.projectiles.push(projectile);
    // 事件携带本次发射的不可变快照；视图层不能在稍后消费时再猜测数组中的“最后一发”。
    this.emit('peaShot', { projectile: { ...projectile }, row: p.row, col: p.col, snow: projectile.slow });
  }

  stepProjectiles(dt) {
    for (const pr of [...this.projectiles]) {
      pr.x += 6 * dt;
      if (pr.x > GRID_COLS + 2) { this.projectiles.splice(this.projectiles.indexOf(pr), 1); continue; }
      const hit = this.zombies.find(z => z.row === pr.row && Math.abs(z.x - pr.x) < 0.42 && z.hp > 0);
      if (hit) {
        this.hurtZombie(hit, pr.dmg, pr.slow, pr.src);
        this.projectiles.splice(this.projectiles.indexOf(pr), 1);
        this.emit('peaHit', { row: pr.row, x: pr.x, snow: pr.slow, id: hit.id, dmg: pr.dmg });
      }
    }
  }

  stepZombies(dt) {
    for (const z of [...this.zombies]) {
      if (z.slowT > 0) z.slowT -= dt;
      const spd = z.speed * (z.slowT > 0 ? 0.45 : 1);
      // 前方有植物则啃食
      const col = Math.floor(z.x - 0.25);
      const target = (col >= 0 && col < GRID_COLS) ? this.grid[z.row][col] : null;
      if (target && z.x - col < 0.75) {
        if (z.type === 'giant') {
          // 巨人僵尸踩扁植物：直接砸毁继续前进，不吃不啃
          target.hp = 0;
          this.emit('plantCrushed', { id: target.id, row: z.row, col });
        } else {
          z.eating = target;
          target.hp -= 100 * dt;
          if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) this.emit('zombieBite', { id: z.id });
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
    this.waveSpawning = { queue: wave.zombies.map(z => ({ ...z })), t: 0 };
    this.waveTimer = this.level.waveBreak;
    this.emit('waveStart', { index: this.waveIndex, bigWave: !!wave.bigWave, total: this.level.waves.length });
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

export { Game, PLANTS, ZOMBIES, LEVEL, LEVELS, BATTLEFIELDS, GRID_ROWS, GRID_COLS, mulberry32, PLANT_UNLOCK_LEVEL, PLANT_GROWTH, PLANT_DESC, ZOMBIE_DESC, growthLevelOf };
