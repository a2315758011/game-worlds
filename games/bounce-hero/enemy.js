// enemy.js — 敌军战术生态系统（BALL-HERO-OVERNIGHT-002）
// 纯逻辑层：兵种 / 词缀 / 战术组合 / 波次导演 / 战场事件 / BOSS军团 / 图鉴数据
// 不碰 DOM；main.js 负责表现与接线。同一随机种子可复现相同波次。
import { createRng, COLS, isBossWave, waveMonsterHp, monsterSpeed, ddMult, WAVES_TOTAL } from './logic.js';

// ---------- G1：敌人职业体系（12兵种 + 基础怪） ----------
// hpMult/speedMult 相对同波次基础怪；armor=每次受击固定减伤（最少造成1点）；
// weakTo=受这些塔攻击伤害×1.5；splashResist=溅射伤害×该系数；leakDmg=漏过扣生命
export const ENEMY_TYPES = {
  grunt: {
    id: 'grunt', name: '兽人步兵', icon: '👹', color: '#f97316',
    hpMult: 1, speedMult: 1, threat: 1,
    desc: '普通兽人，成群结队地压上来。',
    tip: '任意塔都能对付，注意数量。',
  },
  speeder: {
    id: 'speeder', name: '高速突袭者', icon: '🐺', color: '#38bdf8',
    hpMult: 0.7, speedMult: 1.9, threat: 2,
    desc: '皮薄但跑得飞快，专门钻防线的空档。',
    weakTip: '冰法减速后集火', answers: ['slow'],
    tip: '减速（冰法）是它的克星，否则容易漏怪。',
  },
  tank: {
    id: 'tank', name: '重甲坦克', icon: '🦏', color: '#94a3b8',
    hpMult: 2.6, speedMult: 0.65, armor: 3, threat: 3,
    desc: '厚甲每次受击固定减免 3 点伤害，慢慢往前拱。',
    weakTip: '雷神/导弹高单发伤害', answers: ['pierce'],
    tip: '低伤害塔打不动它，需要雷神、导弹这类高单发伤害。',
  },
  flyer: {
    id: 'flyer', name: '飞行单位', icon: '🦇', color: '#c084fc',
    hpMult: 0.9, speedMult: 1.25, flying: true, splashResist: 0.5, threat: 2,
    desc: '免疫减速，溅射伤害减半；但弓手/导弹对它伤害×1.5。',
    weakTo: ['archer', 'missile'],
    tip: '冰法冻不住它，炮手溅射也打折；用弓手、导弹打。',
  },
  splitter: {
    id: 'splitter', name: '分裂单位', icon: '🧫', color: '#a3e635',
    hpMult: 1.1, deathSplit: 3, splitFrac: 0.35, threat: 2,
    desc: '死亡时裂成 3 只 35% 血的小怪，专门消耗范围输出。',
    weakTip: '溅射一次清干净', answers: ['splash'],
    tip: '别让它死在防线中间，用溅射（炮手/雷神）连本体带小怪一起收。',
  },
  bomber: {
    id: 'bomber', name: '自爆单位', icon: '💣', color: '#f43f5e',
    hpMult: 0.8, speedMult: 1.15, deathStun: { r: 1.6, dur: 3 }, leakDmg: 2, threat: 3,
    desc: '死亡时自爆，震瘫周围塔 3 秒；漏过扣 2 点生命。',
    tip: '优先在远离塔群的位置击杀，或用高爆发秒掉。',
  },
  healer: {
    id: 'healer', name: '治疗单位', icon: '💚', color: '#34d399',
    hpMult: 1.2, speedMult: 0.9, healAura: { r: 2.2, pct: 0.045, every: 2 }, threat: 3,
    desc: '每 2 秒治疗周围友军 4.5% 最大生命，保护前排。',
    weakTip: '优先击杀', answers: ['burst'],
    tip: '必须优先集火，否则前排永远打不死。',
  },
  shielder: {
    id: 'shielder', name: '护盾单位', icon: '🔵', color: '#60a5fa',
    hpMult: 1.3, speedMult: 0.85, shieldAura: { r: 2.2, frac: 0.15, every: 4 }, threat: 3,
    desc: '每 4 秒给周围友军套上 15% 最大生命的护盾，保护 BOSS 与前排。',
    tip: '护盾可被持续输出磨掉；毒师的持续伤害无视护盾快速削血。',
  },
  stealth: {
    id: 'stealth', name: '隐身单位', icon: '👤', color: '#a78bfa',
    hpMult: 0.95, speedMult: 1.15, stealth: { dur: 2, every: 5 }, leakDmg: 2, threat: 3,
    desc: '周期性隐身（隐身时塔无法选中它），漏过扣 2 点生命。',
    tip: '隐身有固定节奏，趁它现身时爆发收掉。',
  },
  summoner: {
    id: 'summoner', name: '召唤单位', icon: '🌀', color: '#818cf8',
    hpMult: 1.4, speedMult: 0.8, summon: { every: 6 }, threat: 3,
    desc: '每 6 秒召唤一只小怪，源源不断。',
    tip: '越早击杀越好，拖得越久怪越多。',
  },
  thorn: {
    id: 'thorn', name: '反伤单位', icon: '🌵', color: '#fb7185',
    hpMult: 1.5, speedMult: 0.8, thornCd: 0.35, threat: 2,
    desc: '每次被塔击中，反震该塔使其冷却 +0.35 秒。',
    tip: '别用高频低伤塔硬磨它，用高单发伤害一次打疼。',
  },
  jammer: {
    id: 'jammer', name: '干扰单位', icon: '📡', color: '#fbbf24',
    hpMult: 1.2, speedMult: 0.9, jamAura: { r: 2, dmg: 0.7 }, threat: 3,
    desc: '光环：周围 2 格内的塔伤害降低 30%。',
    tip: '把塔摆在它光环外，或优先打掉它。',
  },
  commander: {
    id: 'commander', name: '精英指挥官', icon: '👑', color: '#f59e0b',
    hpMult: 3.2, speedMult: 0.75, elite: true, threat: 4,
    cmdAura: { r: 3, speed: 1.25, regen: 0.01 }, deathEnrage: { dur: 5, mult: 1.35 },
    desc: '光环：周围友军加速 25% 并缓慢回血；死亡时全军狂暴 5 秒。',
    tip: '击杀时机很重要——别在怪堆里杀它，否则全军狂暴直扑基地。',
  },
};
export const ENEMY_LIST = Object.keys(ENEMY_TYPES);
// 基础兵种池（波次导演从中取材；commander 只作精英出现）
export const BASIC_TYPES = ['grunt', 'speeder', 'tank', 'flyer', 'splitter', 'bomber', 'healer', 'shielder', 'stealth', 'summoner', 'thorn', 'jammer'];

// ---------- G3：精英词缀（12种，支持组合但有互斥与数量上限） ----------
export const ELITE_AFFIXES = {
  rage:   { name: '狂暴', icon: '😡', desc: '生命低于 50% 时速度 +50%' },
  regen:  { name: '再生', icon: '🌿', desc: '每秒回复 2.5% 最大生命' },
  thorns: { name: '反伤', icon: '🌵', desc: '被塔击中时反震该塔冷却 +0.35 秒' },
  split:  { name: '分裂', icon: '🪄', desc: '死亡时裂成 2 只 30% 血小怪' },
  shield: { name: '护盾', icon: '🛡️', desc: '登场自带 25% 最大生命的护盾' },
  haste:  { name: '极速', icon: '💨', desc: '速度 ×1.5' },
  vampire:{ name: '吸血', icon: '🩸', desc: '被击中时 30% 伤害转为治疗周围友军' },
  stealth:{ name: '隐身', icon: '👻', desc: '每 6 秒隐身 2 秒，隐身时无法被塔选中' },
  revive: { name: '复活', icon: '⚰️', desc: '死亡时以 50% 生命原地复活一次' },
  summon: { name: '召唤', icon: '🌀', desc: '每 7 秒召唤一只小怪' },
  frost:  { name: '冰冻', icon: '🧊', desc: '击中它的塔冷却 +0.5 秒' },
  zeal:   { name: '狂热', icon: '🔥', desc: '附近友军死亡时自身速度 +30%（最多叠 3 层）' },
};
export const AFFIX_LIST = Object.keys(ELITE_AFFIXES);
// 互斥对：同为提速/同为续航的词缀不叠加，避免无解组合
export const AFFIX_EXCLUSIVE = [['haste', 'rage'], ['regen', 'vampire']];
export const AFFIX_MAX = 2;      // 普通精英最多 2 条
export const BOSS_AFFIX_MAX = 1; // BOSS 最多 1 条

export function affixesCompatible(list) {
  if (list.length > AFFIX_MAX) return false;
  for (const [a, b] of AFFIX_EXCLUSIVE) {
    if (list.includes(a) && list.includes(b)) return false;
  }
  return new Set(list).size === list.length;
}
// 掷词缀：n 条且保证合法（互斥对不同时出现）
export function rollAffixes(rng, n, boss = false) {
  const cap = boss ? Math.min(n, BOSS_AFFIX_MAX) : Math.min(n, AFFIX_MAX);
  const out = [];
  let guard = 0;
  while (out.length < cap && guard++ < 30) {
    const a = AFFIX_LIST[Math.floor(rng() * AFFIX_LIST.length)];
    if (!affixesCompatible(out.concat(a))) continue;
    out.push(a);
  }
  return out;
}

// ---------- G2：敌军战术组合（8种，兵种间有真实协同） ----------
// members: [兵种, 数量]；协同来自兵种行为本身（治疗护盾光环、指挥官加速、干扰压塔伤）
export const COMBOS = {
  escort: {
    id: 'escort', name: '坦克护航', icon: '🦏', threat: 2, minWave: 4,
    members: [['tank', 2], ['speeder', 2], ['grunt', 2]],
    desc: '重甲顶在前面吸收伤害，高速怪趁乱绕后。',
    answers: ['pierce', 'splash'],
  },
  medevac: {
    id: 'medevac', name: '医疗前线', icon: '💚', threat: 3, minWave: 5,
    members: [['healer', 2], ['tank', 2], ['grunt', 3]],
    desc: '治疗单位紧贴前排，让坦克血线永远打不穿。',
    answers: ['burst', 'pierce'],
  },
  flanking: {
    id: 'flanking', name: '高速迂回', icon: '🐺', threat: 3, minWave: 5,
    members: [['speeder', 4], ['stealth', 2]],
    desc: '全高速配置，隐身怪混在里面偷过防线。',
    answers: ['slow', 'splash'],
  },
  airraid: {
    id: 'airraid', name: '空地协同', icon: '🦇', threat: 3, minWave: 6,
    members: [['flyer', 3], ['bomber', 2], ['grunt', 2]],
    desc: '飞行怪免疫减速打头阵，自爆怪跟进震瘫塔。',
    answers: ['single', 'pierce'],
  },
  nightfall: {
    id: 'nightfall', name: '暗影突袭', icon: '👤', threat: 3, minWave: 7,
    members: [['stealth', 3], ['speeder', 3], ['bomber', 1]],
    desc: '隐身与高速交替现身，专挑防线空档突进。',
    answers: ['splash', 'slow'],
  },
  swarm: {
    id: 'swarm', name: '分裂虫群', icon: '🧫', threat: 3, minWave: 6,
    members: [['splitter', 3], ['speeder', 3]],
    desc: '越打越多，用数量耗干你的范围输出。',
    answers: ['splash', 'dot'],
  },
  aegis: {
    id: 'aegis', name: '圣盾护主', icon: '🔵', threat: 4, minWave: 8,
    members: [['shielder', 2], ['tank', 2], ['healer', 1]],
    desc: '护盾与治疗双保险，把铁桶阵推到你脸上。',
    answers: ['dot', 'pierce'],
  },
  warcry: {
    id: 'warcry', name: '军团冲锋', icon: '👑', threat: 4, minWave: 9,
    members: [['commander', 1], ['grunt', 3], ['speeder', 2], ['tank', 1]],
    desc: '指挥官光环强化整支军团，全军加速推进。',
    answers: ['aoe', 'burst'],
  },
};
export const COMBO_LIST = Object.keys(COMBOS);
// 塔的克制标签：用于公平性校验（阵容必须有手段应对所选组合）
export const TRAIT_TAGS = {
  archer: ['single'], cannon: ['splash', 'aoe'], ice: ['slow'], poison: ['dot'],
  medic: [], bag: [], thor: ['pierce', 'burst', 'aoe'], missile: ['pierce', 'single', 'burst'],
};
export function deckTraits(deck) {
  const s = new Set();
  for (const t of deck || []) for (const tag of TRAIT_TAGS[t] || []) s.add(tag);
  return s;
}
// 公平性：优先从「阵容有手段应对」的组合里挑；实在没有就退回基础怪潮，绝不给出无解克制
export function pickCombo(plan, rng, traits) {
  const pool = plan.combos.filter(id => {
    const c = COMBOS[id];
    return c.answers.some(a => traits.has(a));
  });
  if (!pool.length) return null; // 退回基础怪潮
  return pool[Math.floor(rng() * pool.length)];
}

// ---------- G4：智能波次导演（30组波次配置 + 动态生成 + 种子复现） ----------
// rhythm: normal/rush/heavy/elite/air/swarm/stealth/boss；special: 开场战场事件
export const WAVE_PLANS = [
  { rhythm: 'normal', combos: [], hpMult: 1, cntMult: 1 },                            // 1 热身
  { rhythm: 'normal', combos: [], hpMult: 1, cntMult: 1 },                            // 2
  { rhythm: 'rush',   combos: [], hpMult: 0.9, cntMult: 1.3 },                        // 3
  { rhythm: 'normal', combos: ['escort'], hpMult: 1, cntMult: 1 },                    // 4 首见战术
  { rhythm: 'boss',   combos: ['medevac'], hpMult: 1, cntMult: 1, boss: true },       // 5 BOSS
  { rhythm: 'swarm',  combos: ['swarm'], hpMult: 1, cntMult: 1.2 },                   // 6
  { rhythm: 'air',    combos: ['airraid'], hpMult: 1, cntMult: 1, special: 'fog' },   // 7 挑战：空袭+迷雾
  { rhythm: 'normal', combos: ['flanking', 'escort'], hpMult: 1.05, cntMult: 1 },     // 8
  { rhythm: 'heavy',  combos: ['aegis'], hpMult: 1.05, cntMult: 0.9 },                // 9
  { rhythm: 'boss',   combos: ['aegis'], hpMult: 1, cntMult: 1, boss: true },         // 10 BOSS
  { rhythm: 'rush',   combos: ['flanking'], hpMult: 1.1, cntMult: 1.3 },              // 11
  { rhythm: 'normal', combos: ['warcry'], hpMult: 1.1, cntMult: 1 },                  // 12 首见指挥官
  { rhythm: 'stealth', combos: ['nightfall'], hpMult: 1.1, cntMult: 1, special: 'raid' }, // 13 挑战：暗夜+精英
  { rhythm: 'normal', combos: ['medevac', 'warcry'], hpMult: 1.15, cntMult: 1 },      // 14
  { rhythm: 'boss',   combos: ['warcry'], hpMult: 1, cntMult: 1, boss: true },        // 15 BOSS
  { rhythm: 'swarm',  combos: ['swarm', 'flanking'], hpMult: 1.2, cntMult: 1.3 },     // 16
  { rhythm: 'air',    combos: ['airraid'], hpMult: 1.2, cntMult: 1.1 },               // 17
  { rhythm: 'heavy',  combos: ['aegis', 'escort'], hpMult: 1.2, cntMult: 1 },         // 18
  { rhythm: 'rush',   combos: ['flanking', 'nightfall'], hpMult: 1.25, cntMult: 1.3, special: 'chill' }, // 19
  { rhythm: 'boss',   combos: ['aegis'], hpMult: 1, cntMult: 1, boss: true },         // 20 BOSS
  { rhythm: 'normal', combos: ['warcry', 'medevac'], hpMult: 1.3, cntMult: 1.1 },     // 21
  { rhythm: 'swarm',  combos: ['swarm'], hpMult: 1.3, cntMult: 1.4, special: 'reinforce' }, // 22
  { rhythm: 'stealth', combos: ['nightfall'], hpMult: 1.3, cntMult: 1.1 },            // 23
  { rhythm: 'heavy',  combos: ['aegis', 'warcry'], hpMult: 1.35, cntMult: 1 },        // 24
  { rhythm: 'boss',   combos: ['warcry'], hpMult: 1, cntMult: 1, boss: true },        // 25 BOSS
  { rhythm: 'rush',   combos: ['flanking'], hpMult: 1.4, cntMult: 1.4 },              // 26
  { rhythm: 'air',    combos: ['airraid'], hpMult: 1.4, cntMult: 1.2, special: 'fog' }, // 27
  { rhythm: 'normal', combos: ['warcry', 'aegis', 'medevac'], hpMult: 1.45, cntMult: 1.1 }, // 28
  { rhythm: 'swarm',  combos: ['swarm', 'nightfall'], hpMult: 1.5, cntMult: 1.3, special: 'raid' }, // 29
  { rhythm: 'boss',   combos: ['warcry'], hpMult: 1, cntMult: 1, boss: true },        // 30 终极BOSS
];
export function wavePlan(w) {
  if (w <= WAVE_PLANS.length) return WAVE_PLANS[w - 1];
  // 无尽模式 30 波后循环，强度继续爬
  const p = WAVE_PLANS[(w - 1) % WAVE_PLANS.length];
  const over = Math.floor((w - 1) / WAVE_PLANS.length);
  return { ...p, hpMult: p.hpMult * Math.pow(1.25, over) };
}

// 波次导演：同一 seed+wave 永远生成同一波（种子复现）
// opts: {dd, path(bool), traits(Set), surge(int 额外怪数)}
export function buildWave(w, seed, opts = {}) {
  const rng = createRng((seed ^ (w * 0x9E3779B9)) >>> 0);
  const plan = wavePlan(w);
  const dd = opts.dd || 0;
  const hp = Math.round(waveMonsterHp(w, dd) * plan.hpMult);
  const sp = monsterSpeed(w);
  const boss = isBossWave(w) || plan.rhythm === 'boss';
  const traits = opts.traits || new Set();
  const list = [];
  const events = [];
  let threat = 0;
  let pickedCombo = null;

  const mk = (etype, i, eliteAffixes) => {
    const t = ENEMY_TYPES[etype];
    const mhp = Math.max(1, Math.round(hp * (t.hpMult || 1)));
    const m = {
      etype, col: Math.floor(rng() * COLS), y: -0.6, hp: mhp, maxHp: mhp,
      speed: sp * (t.speedMult || 1), boss: !!t.elite && false, delay: i * 0.9,
      affixes: eliteAffixes || [],
    };
    for (const a of m.affixes) {
      if (a === 'haste') m.speed *= 1.5;
      if (a === 'shield') m.shield = Math.round(mhp * 0.25);
    }
    threat += t.threat || 1;
    return m;
  };

  if (boss) {
    // BOSS波：BOSS + 组合护卫
    const comboId = pickCombo({ combos: plan.combos }, rng, traits);
    pickedCombo = comboId;
    const bossTypes = ['queen', 'warlord', 'shadowlord'];
    const bossType = bossTypes[(w - 1) / 5 % 3 | 0] || bossTypes[0];
    const bhp = Math.max(1, Math.round(hp * 8));
    const baffix = rollAffixes(rng, 1, true);
    const bm = {
      etype: 'grunt', col: Math.floor(rng() * COLS), y: -0.6, hp: bhp, maxHp: bhp,
      speed: sp, boss: true, bossType, delay: 0, affixes: baffix,
    };
    if (baffix.includes('shield')) { bm.shield = Math.round(bhp * 0.25); bm._shieldAffix = true; }
    list.push(bm);
    threat += 6;
    if (comboId) {
      const c = COMBOS[comboId];
      let idx = 1;
      for (const [etype, n] of c.members) {
        for (let k = 0; k < n; k++) { list.push(mk(etype, idx)); idx++; }
      }
      if (comboId === 'aegis') events.push({ at: 2, id: 'shield' }); // 圣盾护主：开场给BOSS上盾
    }
  } else if (plan.combos.length) {
    const comboId = pickCombo(plan, rng, traits);
    pickedCombo = comboId;
    if (comboId) {
      const c = COMBOS[comboId];
      let idx = 0;
      for (const [etype, n] of c.members) {
        for (let k = 0; k < n; k++) {
          const elite = w >= 6 && rng() < 0.12 + w * 0.004;
          list.push(mk(etype, idx, elite ? rollAffixes(rng, rng() < 0.3 ? 2 : 1) : []));
          idx++;
        }
      }
      threat += c.threat;
    } else {
      // 阵容没有应对手段：退回基础怪潮（公平性保证）
      const n = Math.round((3 + Math.floor((w - 1) * 0.7)) * plan.cntMult);
      for (let i = 0; i < n; i++) list.push(mk('grunt', i));
      threat += n;
    }
  } else {
    const n = Math.round((3 + Math.floor((w - 1) * 0.7)) * plan.cntMult);
    for (let i = 0; i < n; i++) {
      const etype = plan.rhythm === 'rush' ? (rng() < 0.6 ? 'speeder' : 'grunt')
        : plan.rhythm === 'air' ? (rng() < 0.5 ? 'flyer' : 'grunt')
        : plan.rhythm === 'swarm' ? (rng() < 0.5 ? 'splitter' : 'grunt')
        : plan.rhythm === 'stealth' ? (rng() < 0.4 ? 'stealth' : 'grunt')
        : plan.rhythm === 'heavy' ? (rng() < 0.4 ? 'tank' : 'grunt')
        : 'grunt';
      list.push(mk(etype, i));
    }
    threat += Math.ceil(list.length * 0.6);
  }
  if (opts.surge) for (let k = 0; k < opts.surge; k++) {
    const base = list[list.length - 1];
    const extra = { ...base, delay: base.delay + 1.2 + k * 0.9, affixes: [] };
    if (extra.shield) extra.shield = Math.round(extra.maxHp * 0.25);
    list.push(extra);
  }
  // 战场事件：计划内 special + 概率随机事件（第3波起）
  if (plan.special) events.push({ at: 1.5, id: plan.special });
  if (w >= 3 && rng() < 0.35) {
    const pool = ['rage', 'shield', 'haste', 'split', 'regen', 'reinforce', 'fog', 'chill', 'raid'];
    events.push({ at: 3 + rng() * 6, id: pool[Math.floor(rng() * pool.length)] });
  }
  // 路径图：换算成沿路出生位置（保留 delay 供 spawnTick 错峰出怪，与 pathSpawnList 同口径）
  if (opts.path) {
    for (const m of list) m.dist = -m.delay * m.speed - 0.6;
  }
  return { list, events, threat: Math.min(9, Math.max(1, Math.round(threat / 2))), plan, comboId: pickedCombo };
}

// 下一波预览（图鉴/威胁提示）：不产生副作用
export function previewWave(w, seed, opts = {}) {
  const { list, threat, plan } = buildWave(w, seed, opts);
  const byType = {};
  const affixes = new Set();
  let bossType = null;
  for (const m of list) {
    byType[m.etype] = (byType[m.etype] || 0) + 1;
    for (const a of m.affixes) affixes.add(a);
    if (m.bossType) bossType = m.bossType;
  }
  return { byType, affixes: [...affixes], threat, bossType, rhythm: plan.rhythm, events: (opts._events || null), boss: isBossWave(w) };
}

// ---------- G5：战场事件（10种，全部真实改变战斗） ----------
export const BATTLE_EVENTS = {
  rage:      { name: '怪物狂暴', icon: '😡', desc: '全体怪物速度 +40%，持续 5 秒' },
  shield:    { name: '怪物护盾', icon: '🔵', desc: '全体怪物获得 20% 最大生命的护盾' },
  haste:     { name: '怪物加速', icon: '💨', desc: '后续援军加速进场（出怪间隔压缩）' },
  split:     { name: '怪物分裂', icon: '🪄', desc: '一只在场怪物立刻裂成两只' },
  regen:     { name: '怪物回血', icon: '💚', desc: '全体怪物每秒回 4% 血，持续 3 秒' },
  reinforce: { name: '怪物增援', icon: '🚩', desc: '一队增援怪立刻进场' },
  fog:       { name: '战场迷雾', icon: '🌫️', desc: '塔的攻击 25% 概率落空，持续 6 秒' },
  chill:     { name: '战场减速', icon: '🧊', desc: '弹珠速度 -30%，持续 5 秒，撞塔频率骤降' },
  raid:      { name: '精英突袭', icon: '👑', desc: '一只双词缀精英怪立刻突进' },
  doubleboss:{ name: '双重BOSS', icon: '☠️', desc: '第二只 BOSS 降临（BOSS波限定）' },
};
export const EVENT_LIST = Object.keys(BATTLE_EVENTS);

// ---------- G6：BOSS军团（3种BOSS，各3阶段，技能预警+反制窗口） ----------
// 阶段阈值沿用 66%/33%；telegraph=预警秒数；counterDmg=预警期内被打掉该比例血量则技能被打断
export const BOSSES = {
  queen: {
    id: 'queen', name: '蜂后', icon: '🐝', color: '#f59e0b',
    desc: '不断召唤蜂群，阶段越深召得越凶。',
    phases: [
      { summonEvery: 5, count: 1 },
      { summonEvery: 4, count: 2, auraSpeed: 1.15 },
      { summonEvery: 3, count: 3, enrage: 1.4 },
    ],
    telegraph: 1.2, counterDmgFrac: 0.06,
    counterTip: '预警期打掉它 6% 最大生命可打断召唤',
  },
  warlord: {
    id: 'warlord', name: '战争之王', icon: '🐗', color: '#ef4444',
    desc: '强化麾下小怪，并不停给自己上盾。',
    phases: [
      { buffMinion: 1.3, shieldEvery: 0 },
      { buffMinion: 1.3, shieldEvery: 6 },
      { buffMinion: 1.5, shieldEvery: 5, auraSpeed: 1.2, enrage: 1.3 },
    ],
    telegraph: 1.0, counterDmgFrac: 0.05,
    counterTip: '预警期清掉它召的小怪可打断护盾',
  },
  shadowlord: {
    id: 'shadowlord', name: '暗影领主', icon: '🦿', color: '#7c3aed',
    desc: '隐身、分身、狂暴，三阶段越来越难缠。',
    phases: [
      { stealthEvery: 6, stealthDur: 2 },
      { stealthEvery: 5, stealthDur: 2.5, clone: true },
      { stealthEvery: 4, stealthDur: 3, clone: true, enrage: 1.5 },
    ],
    telegraph: 1.0, counterDmgFrac: 0.05,
    counterTip: '预警期用溅射伤害可打断隐身（溅射会照亮影子）',
  },
};
export const BOSS_LIST = Object.keys(BOSSES);
export function bossForWave(w) {
  return BOSS_LIST[Math.floor((w - 1) / 5) % BOSS_LIST.length];
}

// ---------- G7：图鉴与战斗情报（数据 + 统计键） ----------
export const CODEX_KEY = 'bhero_codex_v1';
export function loadCodex() {
  try { const c = JSON.parse(localStorage.getItem(CODEX_KEY)); if (c && typeof c === 'object') return { kills: {}, leaked: {}, met: {}, ...c }; } catch (e) {}
  return { kills: {}, leaked: {}, met: {} };
}
export function saveCodex(c) { try { localStorage.setItem(CODEX_KEY, JSON.stringify(c)); } catch (e) {} }
export function threatStars(n) { return '★'.repeat(Math.max(1, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - Math.max(1, Math.min(5, n)))); }

// ---------- 敌人行为推进（每帧由 main 调用；ctx 提供表现钩子） ----------
// ctx: { rng, wave, spawn(list), toast, fx: {heal,shield,summon,stealth,stun,telegraph}, stunTower(col,row,dur), cmap }
// 返回表现事件数组。光环定期重算进 m._aura，供伤害结算读取。
// 性能修复④（2026-12-08）：光环距离计算O(n²)，后期召唤/分裂怪+指挥官同屏几十只是「越到后面越卡」次因；
// 改为怪物集合变化或每0.2秒重算一次，期间新怪用默认值，视觉与结算误差不可感知
const _auraStateByScope = new Map();
export function tickEnemies(monsters, dt, ctx) {
  const ev = [];
  const alive = monsters.filter(m => m.hp > 0);
  // 1V1 人机双方独立缓存光环状态，避免同一帧交替更新时复用另一侧的缓存。
  const scope = ctx.auraScope || 'default';
  let auraState = _auraStateByScope.get(scope);
  if (!auraState) { auraState = { elapsed: 0, aliveKey: null }; _auraStateByScope.set(scope, auraState); }
  auraState.elapsed += dt;
  let aliveKey = '';
  for (const m of alive) aliveKey += (m.id || 0) + ',';
  const recomputeAura = auraState.aliveKey === null || aliveKey !== auraState.aliveKey || auraState.elapsed >= 0.2;
  if (recomputeAura) { auraState.elapsed = 0; auraState.aliveKey = aliveKey; }
  // 光环预计算（两段式：先全部初始化，再统一施加，避免顺序依赖）
  for (const m of alive) {
    if (recomputeAura || m._auraSpeed === undefined) { m._auraSpeed = 1; m._auraRegen = 0; m._jam = 1; m._jamActive = false; }
  }
  if (recomputeAura) {
  for (const m of alive) {
    const t = ENEMY_TYPES[m.etype];
    if (t && t.cmdAura) {
      for (const o of alive) {
        if (o === m) continue;
        if (Math.hypot(o.col - m.col, o.y - m.y) <= t.cmdAura.r) {
          o._auraSpeed *= t.cmdAura.speed;
          o._auraRegen += t.cmdAura.regen;
        }
      }
    }
    if (t && t.jamAura) {
      // 干扰光环：周围塔伤害降低（作用于塔，按塔位置查询；这里同步压低附近友军受到的塔伤）
      m._jamActive = true;
      for (const o of alive) {
        if (o === m) continue;
        if (Math.hypot(o.col - m.col, o.y - m.y) <= t.jamAura.r) o._jam *= t.jamAura.dmg;
      }
    }
  }
  }
  for (let i = monsters.length - 1; i >= 0; i--) {
    const m = monsters[i];
    if (m.hp <= 0) continue;
    const t = ENEMY_TYPES[m.etype] || ENEMY_TYPES.grunt;
    // 再生/指挥官回血
    const regen = (m.affixes?.includes('regen') ? 0.025 : 0) + (m._auraRegen || 0);
    if (regen > 0 && m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * regen * dt);
    // 事件回血
    if (m._regenT > 0) { m._regenT -= dt; m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.04 * dt); }
    // 治疗光环
    if (t.healAura) {
      m._healT = (m._healT ?? t.healAura.every * 0.5) - dt;
      if (m._healT <= 0) {
        m._healT = t.healAura.every;
        for (const o of alive) {
          if (Math.hypot(o.col - m.col, o.y - m.y) <= t.healAura.r && o.hp < o.maxHp) {
            const amt = Math.round(o.maxHp * t.healAura.pct);
            o.hp = Math.min(o.maxHp, o.hp + amt);
            ev.push({ kind: 'heal', m: o, amt });
          }
        }
      }
    }
    // 护盾光环
    if (t.shieldAura) {
      m._shieldT = (m._shieldT ?? t.shieldAura.every * 0.5) - dt;
      if (m._shieldT <= 0) {
        m._shieldT = t.shieldAura.every;
        for (const o of alive) {
          if (Math.hypot(o.col - m.col, o.y - m.y) <= t.shieldAura.r) {
            o.shield = Math.max(o.shield || 0, Math.round(o.maxHp * t.shieldAura.frac));
            ev.push({ kind: 'shield', m: o });
          }
        }
      }
    }
    // 召唤（兵种/词缀）
    const sumEvery = t.summon ? t.summon.every : (m.affixes?.includes('summon') ? 7 : 0);
    if (sumEvery) {
      m._sumT = (m._sumT ?? sumEvery * 0.6) - dt;
      if (m._sumT <= 0) {
        m._sumT = sumEvery;
        const mhp = Math.max(1, Math.round(m.maxHp * 0.25));
        const minion = {
          etype: 'grunt', col: m.col, y: Math.max(0.2, m.y - 0.3), dist: m.dist, botSide: !!m.botSide,
          hp: mhp, maxHp: mhp, speed: m.speed, boss: false, delay: 0,
          slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0,
        };
        ctx.spawn([minion]);
        ev.push({ kind: 'summon', from: m });
      }
    }
    // 隐身（兵种/词缀）
    const st = t.stealth || (m.affixes?.includes('stealth') ? { dur: 2, every: 6 } : null);
    if (st) {
      m._stT = (m._stT ?? st.every * 0.5) - dt;
      if (m._stT <= 0 && !m.stealthed) { m.stealthed = true; m._stDur = st.dur + dt; ev.push({ kind: 'stealth', m }); } // +dt 补偿本帧消耗
      if (m.stealthed) { m._stDur -= dt; if (m._stDur <= 0) { m.stealthed = false; m._stT = st.every; ev.push({ kind: 'unstealth', m }); } }
    }
    // 狂暴词缀：半血提速
    if (m.affixes?.includes('rage') && !m._rageOn && m.hp < m.maxHp * 0.5) {
      m._rageOn = true; m._rageMult = 1.5; ev.push({ kind: 'rage', m });
    }
    // 狂热词缀：友军死亡加速（由 onEnemyDeath 写 _zealStacks）
    // BOSS 行为
    if (m.boss && m.bossType) tickBoss(m, dt, ctx, ev);
    // 速度合成：基础×光环×狂暴×事件
    m._effSpeed = m.speed * (m._auraSpeed || 1) * (m._rageMult || 1) * (1 + 0.3 * Math.min(3, m._zealStacks || 0)) * (m._evRage ? 1.4 : 1);
  }
  return ev;
}

// BOSS 行为：阶段切换 + 技能预警 + 反制窗口
export function tickBoss(m, dt, ctx, ev) {
  const B = BOSSES[m.bossType];
  if (!B) return;
  const ph = m.hp > m.maxHp * 2 / 3 ? 0 : m.hp > m.maxHp / 3 ? 1 : 2;
  if (ph !== (m.bphase || 0)) {
    m.bphase = ph;
    ev.push({ kind: 'bossPhase', m, ph });
    if (B.phases[ph].enrage) m._bossEnrage = B.phases[ph].enrage;
  }
  const P = B.phases[m.bphase || 0];
  // 预警/反制窗口
  if (m._tele > 0) {
    m._tele -= dt;
    // 反制：预警期内被打掉 counterDmgFrac → 打断
    const lost = m._teleHp0 - m.hp;
    if (lost >= m.maxHp * B.counterDmgFrac) {
      m._tele = 0; m._cd = Math.max(2, m._cd || 2); m._stunned = 1.5;
      ev.push({ kind: 'bossCounter', m });
      return;
    }
    if (m._tele <= 0) {
      // 预警结束，放技能
      if (m.bossType === 'queen') {
        const n = P.count || 1;
        const minions = [];
        for (let k = 0; k < n; k++) {
          const mhp = Math.max(1, Math.round(m.maxHp * 0.08 * (P.enrage ? 1.2 : 1)));
          minions.push({ etype: 'grunt', col: m.col, y: Math.max(0.2, m.y - 0.3 - k * 0.3), dist: m.dist, botSide: !!m.botSide, hp: mhp, maxHp: mhp, speed: m.speed, boss: false, delay: 0, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 });
        }
        ctx.spawn(minions);
        ev.push({ kind: 'bossSummon', m, n });
      } else if (m.bossType === 'warlord') {
        m.shield = Math.max(m.shield || 0, Math.round(m.maxHp * 0.15));
        ev.push({ kind: 'bossShield', m });
      } else if (m.bossType === 'shadowlord') {
        m.stealthed = true; m._stDur = P.stealthDur || 2;
        if (P.clone) {
          const mhp = Math.round(m.maxHp * 0.4);
          ctx.spawn([{ etype: 'grunt', col: m.col, y: Math.max(0.2, m.y - 0.4), dist: m.dist, botSide: !!m.botSide, hp: mhp, maxHp: mhp, speed: m.speed, boss: false, clone: true, delay: 0, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 }]);
        }
        ev.push({ kind: 'bossStealth', m });
      }
      m._teleHp0 = m.hp;
    }
    return;
  }
  // 技能冷却
  m._cd = (m._cd ?? 2.5) - dt;
  if (m._cd <= 0) {
    const every = m.bossType === 'queen' ? P.summonEvery
      : m.bossType === 'warlord' ? (P.shieldEvery || 0)
      : P.stealthEvery;
    if (every) { m._tele = B.telegraph; m._teleHp0 = m.hp; m._cd = every + B.telegraph; ev.push({ kind: 'bossTelegraph', m }); }
    else m._cd = 3;
  }
  // 指挥光环（BOSS版）
  if (P.auraSpeed) {
    for (const o of ctx.monsters) {
      if (o !== m && o.hp > 0 && Math.hypot(o.col - m.col, o.y - m.y) <= 3) o._auraSpeed = (o._auraSpeed || 1) * P.auraSpeed;
    }
  }
}

// ---------- 伤害结算钩子（供 logic.fireBlock 的 damageHook / onHitHook 使用） ----------
// 返回实际伤害；处理护盾/护甲/弱点/溅射抗性/干扰光环
export function enemyDamage(m, dmg, blockType, isSplash) {
  const t = ENEMY_TYPES[m.etype] || ENEMY_TYPES.grunt;
  let d = dmg;
  if (isSplash) d *= (t.splashResist ?? 1);
  if (t.weakTo && t.weakTo.includes(blockType)) d *= 1.5;
  if (t.armor) d = Math.max(1, d - t.armor);
  d *= (m._jam || 1);
  // 护盾先吃伤害
  if (m.shield > 0) {
    const absorbed = Math.min(m.shield, d);
    m.shield -= absorbed;
    d -= absorbed;
  }
  return Math.max(0, Math.round(d));
}
// 塔被反震：返回冷却惩罚（反伤兵种/词缀/冰冻词缀）
export function enemyOnHit(m, blockType) {
  const t = ENEMY_TYPES[m.etype] || ENEMY_TYPES.grunt;
  let cd = 0;
  if (t.thornCd) cd += t.thornCd;
  if (m.affixes?.includes('thorns')) cd += 0.35;
  if (m.affixes?.includes('frost')) cd += 0.5;
  // 吸血词缀：30% 伤害转为治疗周围友军（在 damageHook 外处理，这里只标记）
  return cd;
}

// ---------- 死亡结算（由 main 在怪物死亡时调用；返回表现事件） ----------
// ctx: { spawn, stunTower, wave, monsters }
export function onEnemyDeath(m, ctx) {
  const ev = [];
  const t = ENEMY_TYPES[m.etype] || ENEMY_TYPES.grunt;
  // 复活词缀
  if (m.affixes?.includes('revive') && !m._revived) {
    m._revived = true;
    m.hp = Math.round(m.maxHp * 0.5);
    ev.push({ kind: 'revive', m });
    return ev;
  }
  // 分裂（兵种3只35% / 词缀2只30%）
  const isSplit = t.deathSplit || m.affixes?.includes('split');
  if (isSplit && !m._noSplit) {
    const n = t.deathSplit || 2;
    const frac = t.deathSplit ? t.splitFrac : 0.3;
    const shp = Math.max(1, Math.round(m.maxHp * frac));
    const kids = [];
    for (let k = 0; k < n; k++) {
      kids.push({
        etype: 'grunt', col: m.col + (k - (n - 1) / 2) * 0.3, y: Math.max(0.2, m.y - 0.2), dist: m.dist, botSide: !!m.botSide,
        hp: shp, maxHp: shp, speed: m.speed, boss: false, delay: 0, _noSplit: true,
        slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0,
      });
    }
    ctx.spawn(kids);
    ev.push({ kind: 'split', m, n });
  }
  // 自爆：震瘫周围塔
  if (t.deathStun) {
    for (const b of ctx.blocks || []) {
      if (Math.hypot(b.col - m.col, b.row - m.y) <= t.deathStun.r) {
        b.stunT = Math.max(b.stunT || 0, t.deathStun.dur);
        ev.push({ kind: 'stun', block: b, dur: t.deathStun.dur });
      }
    }
  }
  // 指挥官死亡：全军狂暴
  if (t.deathEnrage) {
    for (const o of ctx.monsters) {
      if (o.hp > 0) { o._evRage = t.deathEnrage.dur; }
    }
    ev.push({ kind: 'enrage', m });
  }
  // 狂热词缀：友军死亡给周围怪叠加速
  for (const o of ctx.monsters) {
    if (o !== m && o.hp > 0 && o.affixes?.includes('zeal') && Math.hypot(o.col - m.col, o.y - m.y) <= 2.5) {
      o._zealStacks = Math.min(3, (o._zealStacks || 0) + 1);
      ev.push({ kind: 'zeal', m: o });
    }
  }
  return ev;
}

// ---------- 战场事件应用（main 调度；返回表现事件） ----------
export function applyBattleEvent(id, ctx) {
  const ev = [{ kind: 'event', id }];
  const ms = ctx.monsters.filter(m => m.hp > 0);
  switch (id) {
    case 'rage': for (const m of ms) m._evRage = 5; break;
    case 'shield': for (const m of ms) { m.shield = Math.max(m.shield || 0, Math.round(m.maxHp * 0.2)); ev.push({ kind: 'shield', m }); } break;
    case 'haste': if (ctx.queue) for (const q of ctx.queue) q.delay = Math.max(0, (q.delay ?? 0) * 0.6); break;
    case 'split': {
      const m = ms.filter(x => !x.boss)[0];
      if (m) {
        const shp = Math.max(1, Math.round(m.maxHp * 0.5));
        ctx.spawn([
          { etype: m.etype, col: m.col - 0.3, y: Math.max(0.2, m.y - 0.2), dist: m.dist, hp: shp, maxHp: shp, speed: m.speed, boss: false, delay: 0, _noSplit: true, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 },
          { etype: m.etype, col: m.col + 0.3, y: Math.max(0.2, m.y - 0.2), dist: m.dist, hp: shp, maxHp: shp, speed: m.speed, boss: false, delay: 0, _noSplit: true, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 },
        ]);
      }
      break;
    }
    case 'regen': for (const m of ms) m._regenT = 3; break;
    case 'reinforce': {
      const w = ctx.wave || 1;
      const hp = Math.round(waveMonsterHp(w, ctx.dd || 0));
      const sp = monsterSpeed(w);
      const adds = [];
      for (let k = 0; k < 3; k++) {
        adds.push({ etype: 'grunt', col: Math.floor(ctx.rng() * COLS), y: -0.6 - k * 0.4, dist: ctx.cmap ? -0.6 - k * 0.5 : undefined, hp, maxHp: hp, speed: sp, boss: false, delay: k * 0.5, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 });
      }
      ctx.spawn(adds);
      break;
    }
    case 'fog': ctx.fogT = 6; break;
    case 'chill': ctx.chillT = 5; break;
    case 'raid': {
      const w = ctx.wave || 5;
      const hp = Math.round(waveMonsterHp(w, ctx.dd || 0) * 2.5);
      const affixes = rollAffixes(ctx.rng, 2);
      const m = { etype: 'commander', col: Math.floor(ctx.rng() * COLS), y: -0.6, dist: ctx.cmap ? -0.6 : undefined, hp, maxHp: hp, speed: monsterSpeed(w) * 0.75, boss: false, elite: true, affixes, delay: 0, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 };
      if (affixes.includes('shield')) m.shield = Math.round(hp * 0.25);
      if (affixes.includes('haste')) m.speed *= 1.5;
      ctx.spawn([m]);
      break;
    }
    case 'doubleboss': {
      const w = ctx.wave || 5;
      const hp = Math.round(waveMonsterHp(w, ctx.dd || 0) * 8 * 0.6);
      const bt = bossForWave(w);
      ctx.spawn([{ etype: 'grunt', col: Math.floor(ctx.rng() * COLS), y: -0.6, dist: ctx.cmap ? -0.6 : undefined, hp, maxHp: hp, speed: monsterSpeed(w), boss: true, bossType: bt, delay: 0, affixes: [], slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 }]);
      break;
    }
  }
  return ev;
}
