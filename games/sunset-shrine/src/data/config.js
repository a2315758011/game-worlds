// 落日神殿 · 阶段1战斗壳 · 数值集中配置（改数值不改逻辑）
// 坐标约定：神殿在 -Z 方向，玩家出生在 +Z 大道上。
export const CONFIG = {
  player: {
    speed: 4.2,
    eyeHeight: 1.65,
    bounds: { x: 40, z: 38 },          // 活动边界 |x|<=40, |z|<=38
    lookSpeed: 0.0022,
    touchLookSpeed: 0.005,
    pitchClamp: 1.2,
  },

  core: {
    pos: [0, 0.6, -22.5],              // 神殿核心（大门内）
    maxHp: 100,
    radius: 2.0,
  },

  door: { zNear: -20, zFar: -25, halfWidth: 8 },   // 大门挡墙（玩家不可穿越）
  orrery: { radius: 2.2 },                          // 浑天仪基座

  hero: {
    attack: { range: 18, damage: 12, cooldown: 0.5, angleDeg: 5 },
    skill: {
      name: '日耀爆发',
      damage: 40, radius: 8, cooldown: 10,
      slowFactor: 0.5, slowDuration: 2,
      maxAimDist: 30,
    },
  },

  build: {
    modeDist: 14,            // 建造最大放置距离
    towerRadius: 1.5,        // 塔占地半径
    minCoreDist: 5,          // 距核心最近距离
    minOrreryDist: 3.2,      // 距浑天仪基座最近距离
    minSpawnDist: 4,         // 距刷怪点最近距离
    pathCell: 2,             // 通路校验网格步长（米）
    doorFront: [0, -18],     // 通路校验目标点（大门前）
    towers: {
      rapid: {
        name: '守望速射塔', cost: 40,
        range: 14, damage: 8, interval: 0.5,
        projSpeed: 26, color: 0xffce7a,
      },
      frost: {
        name: '星辉神殿塔', cost: 60,
        range: 9, damage: 4, interval: 1.5,
        slowFactor: 0.45, slowDuration: 1.5, color: 0x7ad8ff,
      },
      fire: {
        name: '烈焰图腾塔', cost: 80,
        range: 8, damage: 10, interval: 1.2,
        burnDps: 6, burnDuration: 3, color: 0xff8a4a,
      },
      bolt: {
        name: '雷暴尖塔', cost: 100,
        range: 12, damage: 14, interval: 1.1,
        chainCount: 3, chainRange: 5, chainFalloff: 0.7, color: 0xc9a6ff,
      },
    },
  },

  economy: {
    start: 120,
    waveBonus: 30,
  },

  spawns: [ [-30, 34], [0, 36], [30, 34] ],   // 固定刷怪点（南侧沙海）
  interWaveDelay: 6,                           // 波次间隔（秒）

  waves: [
    { label: '第 1 波', groups: [ { type: 'scout', count: 4, interval: 1.2 } ] },
    { label: '第 2 波', groups: [ { type: 'scout', count: 6, interval: 1.0 } ] },
    { label: '第 3 波', groups: [ { type: 'scout', count: 5, interval: 1.0 }, { type: 'brute', count: 1, interval: 1, delay: 4 } ] },
    { label: '第 4 波', groups: [ { type: 'scout', count: 6, interval: 0.9 }, { type: 'brute', count: 2, interval: 3, delay: 2 } ] },
    { label: '第 5 波', groups: [ { type: 'scout', count: 8, interval: 0.8 }, { type: 'brute', count: 3, interval: 2.5, delay: 3 } ] },
  ],

  enemies: {
    scout: { name: '沙海异兽', hp: 30, speed: 3.0, damage: 2, attackInterval: 1.0, attackRange: 6, radius: 0.55, color: 0xd88a3a, reward: 6 },
    brute: { name: '远古兽人', hp: 90, speed: 1.8, damage: 5, attackInterval: 1.2, attackRange: 6, radius: 0.9, color: 0x9a5adf, reward: 15 },
  },
};
