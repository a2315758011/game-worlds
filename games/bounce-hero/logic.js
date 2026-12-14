// logic.js — 弹球英雄纯逻辑层（无 DOM，可被 node 导入测试）
// 场地坐标：格子单位，col∈[0,COLS)，row∈[0,ROWS)，y 向下增长

export const COLS = 5, ROWS = 6;
export const START_LIFE = 100; // 2026-12-14 用户定：默认100血
export const START_GOLD = 25;
export const START_BALLS = 1, MAX_BALLS = 1; // 用户 2026-12-04 定：只能一个球；MAX_BALLS 留作将来看广告加球的口子
export const GACHA_COST = 25, PENDING_MAX = 3;
export const MAX_STAR = 3, STAR_MULT = 1.8;
export const BLOCK_COOLDOWN = 0.5;
export const WAVES_TOTAL = 15;
export const BOSS_WAVES = [5, 10, 15];
export const MONSTER_BASE_HP = 20, MONSTER_HP_GROWTH = 1.35;
export const MONSTER_BASE_SPEED = 0.32; // 格/秒
export const BOSS_HP_MULT = 8, BOSS_SPEED = 0.16;
export const BALL_SPEED = 6; // 格/秒
export const BALL_R = 0.18;
export const KILL_GOLD_BASE = 2;

// ---------- 方块定义（配置化，新增类型只改这里） ----------
// 2026-12-05 用户反馈「球撞塔大概率不攻击」：塔由「只打本列」改为「打最近的怪」，
// 球撞到塔只要有怪在场就必定出手；另新增导弹、医疗站两种塔充实种类
export const BLOCK_TYPES = {
  archer: { id: 'archer', name: '弓手', icon: '🏹', rarity: 0, dmg: 6, cls: 'ranger', color: '#4ade80', desc: '射击最近的怪物' },
  cannon: { id: 'cannon', name: '炮手', icon: '💣', rarity: 0, dmg: 5, splashR: 1.3, cls: 'warrior', color: '#fb923c', desc: '轰击最近的怪并范围溅射' },
  ice:    { id: 'ice',    name: '冰法', icon: '❄️', rarity: 0, dmg: 3, slowF: 0.6, slowDur: 2, cls: 'mage', color: '#38bdf8', desc: '命中最近的怪减速40%持续2秒' },
  poison: { id: 'poison', name: '毒师', icon: '☠️', rarity: 0, dmg: 2, dotDps: 4, dotDur: 3, cls: 'mage', color: '#a3e635', desc: '命中最近的怪附加3秒持续中毒' },
  thor:   { id: 'thor',   name: '雷神', icon: '⚡', rarity: 2, dmg: 9, chain: 2, cls: 'mage', color: '#c084fc', desc: '雷击血量最高的怪并连锁2个' },
  missile:{ id: 'missile', name: '导弹', icon: '🚀', rarity: 2, dmg: 12, cls: 'ranger', color: '#f87171', desc: '追踪全场最近的怪，高伤害' },
  // ---- 2026-12-07 球池扩容（用户定：借鉴球球英雄玩法框架，名字美术原创）----
  boulder:{ id: 'boulder', name: '石弹手', icon: '🪨', rarity: 0, dmg: 7, kbDist: 0.8, cls: 'warrior', color: '#a8a29e', desc: '命中击退怪物0.8格' },
  crossbow:{ id: 'crossbow', name: '弩手', icon: '🎯', rarity: 0, dmg: 9, crit: 0.2, critMult: 2, cls: 'ranger', color: '#f472b6', desc: '20%概率暴击（双倍伤害）' },
  flame:  { id: 'flame',   name: '火苗', icon: '🔥', rarity: 0, dmg: 3, dotDps: 3, dotDur: 2, cls: 'mage', color: '#f97316', desc: '命中点燃：2秒持续烧伤' },
  drummer:{ id: 'drummer', name: '战鼓', icon: '🥁', rarity: 0, auraDmg: 1.15, cls: 'support', color: '#d97706', desc: '在场时全体伤害+15%（光环）' },
  slingshot:{ id: 'slingshot', name: '弹弓', icon: '🪃', rarity: 0, dmg: 5, shots: 2, cls: 'ranger', color: '#84cc16', desc: '同时射击最近的2个怪' },
  frost:  { id: 'frost',   name: '寒霜', icon: '🧊', rarity: 1, dmg: 4, slowF: 0.35, slowDur: 2.5, cls: 'mage', color: '#7dd3fc', desc: '命中减速65%持续2.5秒' },
  hunter: { id: 'hunter',  name: '猎手', icon: '🏹', rarity: 1, dmg: 7, execThresh: 0.3, execMult: 2, cls: 'ranger', color: '#65a30d', desc: '血量低于30%的怪受伤翻倍' },
  hammer: { id: 'hammer',  name: '巨锤', icon: '🔨', rarity: 1, dmg: 8, stunDur: 0.8, cls: 'warrior', color: '#d6d3d1', desc: '命中眩晕怪物0.8秒' },
  saber:  { id: 'saber',   name: '破甲', icon: '🗡️', rarity: 1, dmg: 6, vulnF: 1.25, vulnDur: 3, cls: 'ranger', color: '#e2e8f0', desc: '命中易伤：3秒内受伤+25%' },
  mortar: { id: 'mortar',  name: '臼炮', icon: '🧨', rarity: 1, dmg: 6, splashR: 1.8, cls: 'mage', color: '#f59e0b', desc: '轰击最近的怪并大范围溅射' },
  reaper: { id: 'reaper',  name: '死神', icon: '⚰️', rarity: 2, dmg: 10, execThresh: 0.5, execMult: 2.5, cls: 'ranger', color: '#94a3b8', desc: '血量低于50%的怪受伤×2.5' },
  dragonslayer:{ id: 'dragonslayer', name: '屠龙', icon: '🐲', rarity: 2, dmg: 9, bossMult: 2, cls: 'warrior', color: '#dc2626', desc: '对BOSS伤害翻倍' },
  icedragon:{ id: 'icedragon', name: '冰龙', icon: '🐉', rarity: 2, dmg: 6, slowF: 0.3, splashR: 1.5, cls: 'mage', color: '#22d3ee', desc: '溅射寒息：命中减速70%' },
  bomber: { id: 'bomber',  name: '轰炸手', icon: '💥', rarity: 2, dmg: 7, splashR: 2.2, cls: 'mage', color: '#f43f5e', desc: '超大范围溅射轰炸' },
  berserker:{ id: 'berserker', name: '狂战', icon: '🪓', rarity: 2, dmg: 4, rageAdd: 0.15, cls: 'warrior', color: '#ea580c', desc: '每次攻击自身伤害永久+15%' },
  timemage:{ id: 'timemage', name: '时魔', icon: '⏳', rarity: 2, slowAura: 0.85, cls: 'mage', color: '#818cf8', desc: '在场时全场怪物减速15%（光环）' },
  assassin:{ id: 'assassin', name: '刺客', icon: '🥷', rarity: 2, dmg: 8, crit: 0.35, critMult: 2.5, cls: 'ranger', color: '#525252', desc: '35%概率暴击（2.5倍伤害）' },
};

// ---------- 人机塔型策略：按真实敌军属性评估克制与阵容互补（纯函数） ----------
// 人机塔型策略：使用真实塔机制、敌军属性和现有阵容进行效用评分（纯函数）。
// 只读取 BLOCK_TYPES 中实际存在的字段；不把“高威胁”误当作“高伤害”或虚构克制。
export function chooseBotTowerType(candidates, enemies, blocks = [], enemyTypes = {}) {
  const valid = [...new Set((candidates || []).filter(type => BLOCK_TYPES[type]))];
  if (!valid.length) return null;
  const alive = (enemies || []).filter(m => m && (m.hp == null || m.hp > 0));
  const groups = new Map();
  for (const m of alive) {
    const key = m.etype || 'grunt';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const classCountsNow = { ranger: 0, mage: 0, warrior: 0, support: 0 };
  const typeCounts = {};
  let existingDamage = 0;
  for (const b of blocks || []) {
    const def = BLOCK_TYPES[b.type];
    if (!def) continue;
    typeCounts[b.type] = (typeCounts[b.type] || 0) + 1;
    if (classCountsNow[def.cls] !== undefined) classCountsNow[def.cls]++;
    existingDamage += Math.max(0, Number(def.dmg) || 0);
  }
  let best = valid[0], bestScore = -Infinity;
  for (const type of valid) {
    const t = BLOCK_TYPES[type];
    let score = 0;
    for (const [etype, members] of groups) {
      const e = enemyTypes[etype] || enemyTypes.grunt || {};
      const threat = Math.max(1, Number(e.threat) || 1);
      for (const m of members) {
        let hit = Math.max(0, Number(t.dmg) || 0);
        if (t.crit) hit *= 1 + t.crit * ((t.critMult || 2) - 1);
        if (t.bossMult && m.boss) hit *= t.bossMult;
        if (t.execThresh && m.maxHp > 0 && m.hp / m.maxHp < t.execThresh) hit *= t.execMult || 1;
        if (e.weakTo && e.weakTo.includes(type)) hit *= 1.5;
        if (hit > 0 && e.armor) hit = Math.max(1, hit - e.armor);
        score += hit * threat * 0.22;
        if (t.dotDps) score += t.dotDps * Math.min(3, t.dotDur || 2) * threat * 0.12;
        if (t.slowF && !e.flying) {
          score += Math.max(0, (e.speedMult || 1) - 0.8) * (1 - t.slowF) * threat * 2.2;
        }
        if (t.stunDur) score += t.stunDur * threat * 1.5;
        if (t.kbDist) score += t.kbDist * threat * 1.1;
        if (t.vulnF) score += existingDamage * (t.vulnF - 1) * 0.16;
      }
    }
    if (t.splashR && alive.length > 1) {
      // 只按真实坐标附近的聚集程度奖励溅射，不再把整波数量都当作同屏目标；混合兵种也纳入同一爆炸范围。
      let bestClusterValue = 0;
      for (const center of alive) {
        let clusterValue = 0;
        for (const other of alive) {
          if (Math.hypot((other.col ?? 0) - (center.col ?? 0), (other.y ?? 0) - (center.y ?? 0)) <= t.splashR) {
            const otherType = enemyTypes[other.etype] || enemyTypes.grunt || {};
            clusterValue += Math.max(0.25, otherType.splashResist ?? 1) * Math.max(1, otherType.threat || 1);
          }
        }
        bestClusterValue = Math.max(bestClusterValue, clusterValue);
      }
      score += Math.max(0, bestClusterValue - 1) * Math.max(1, Number(t.dmg) || 1) * 0.18;
    }
    // 多目标射击与连锁塔的价值来自其实际多目标能力，而非假设对空/破盾等未定义机制。
    if (t.shots) score += Math.min(t.shots - 1, Math.max(0, alive.length - 1)) * (t.dmg || 0) * 0.35;
    if (t.chain) score += Math.min(t.chain, Math.max(0, alive.length - 1)) * (t.dmg || 0) * 0.22;
    if (t.auraDmg) score += existingDamage * (t.auraDmg - 1) * 0.72;
    if (t.slowAura) {
      for (const [etype, members] of groups) {
        const e = enemyTypes[etype] || {};
        if (!e.flying) score += members.length * Math.max(0, (e.speedMult || 1) - 0.9) * (1 - t.slowAura) * Math.max(1, e.threat || 1) * 2.4;
      }
    }
    if (t.rageAdd) score += (t.dmg || 0) * t.rageAdd * 3.2;
    const sameClass = classCountsNow[t.cls] || 0;
    if (sameClass === 1 || sameClass === 3) score += 1.8;
    score -= (typeCounts[type] || 0) * 1.35;
    if (score > bestScore) { bestScore = score; best = type; }
  }
  return best;
}


// 人机合成决策：只合并同类型、同星级且未达星级上限的塔。
// 优先处理高星重复塔；避免为了合成拆掉关键职业羁绊或重复光环。
export function chooseBotMergePair(blocks = []) {
  const classCount = { ranger: 0, mage: 0, warrior: 0, support: 0 };
  const typeCount = {};
  for (const b of blocks) {
    const def = BLOCK_TYPES[b.type];
    if (!def) continue;
    typeCount[b.type] = (typeCount[b.type] || 0) + 1;
    if (classCount[def.cls] !== undefined) classCount[def.cls]++;
  }
  let best = null, bestScore = -Infinity;
  for (let i = 0; i < blocks.length; i++) {
    const a = blocks[i], def = BLOCK_TYPES[a.type];
    if (!def || !Number.isFinite(a.star) || a.star >= MAX_STAR) continue;
    for (let j = i + 1; j < blocks.length; j++) {
      const b = blocks[j];
      if (a.type !== b.type || a.star !== b.star) continue;
      const count = typeCount[a.type] || 0;
      const classN = classCount[def.cls] || 0;
      const breaksSynergy = classN === 2 || classN === 4;
      const auraPenalty = def.auraDmg || def.slowAura ? 60 : 0;
      const score = a.star * 100 + count * 10 + (def.rarity || 0) * 4
        + (def.dmg || 0) * 0.2 - (breaksSynergy ? 25 : 0) - auraPenalty;
      if (score > bestScore) { bestScore = score; best = [i, j]; }
    }
  }
  return best;
}


// ---------- 职业羁绊（2026-12-06 P0）：同职业在场越多加成越强，2/4两档 ----------
export const CLASSES = {
  ranger:  { name: '游侠', color: '#4ade80' },
  mage:    { name: '法师', color: '#38bdf8' },
  warrior: { name: '战士', color: '#fb923c' },
  support: { name: '辅助', color: '#facc15' },
};
export function classCounts(blocks) {
  const n = { ranger: 0, mage: 0, warrior: 0, support: 0 };
  for (const b of blocks) {
    const t = BLOCK_TYPES[b.type];
    if (t && n[t.cls] !== undefined) n[t.cls]++;
  }
  return n;
}
// 羁绊加成（纯函数，渲染层每次出手前算一次）：
// 游侠2/4：全体伤害×1.1/×1.25；法师2/4：状态效果持续×1.5/×2；
// 战士2/4：溅射半径+0.6/+1.2；辅助2/4：金币与治疗×1.4/×1.8
export function synergyOpts(counts) {
  const o = { dmgMult: 1, effectMult: 1, splashAdd: 0 };
  if (counts.ranger >= 4) o.dmgMult *= 1.25; else if (counts.ranger >= 2) o.dmgMult *= 1.1;
  if (counts.mage >= 4) o.effectMult *= 2; else if (counts.mage >= 2) o.effectMult *= 1.5;
  if (counts.warrior >= 4) o.splashAdd += 1.2; else if (counts.warrior >= 2) o.splashAdd += 0.6;
  return o;
}

// ---------- 稀有度与抽卡 ----------
export const RARITY_WEIGHTS = [0.60, 0.32, 0.08];
// 2026-12-14 用户定：卡牌按白/蓝/紫分档，合作模式通关掉对应颜色碎片解锁图鉴
export const RARITY_NAMES = ['白卡', '蓝卡', '紫卡'];
export const RARITY_COLORS = ['#e2e8f0', '#38bdf8', '#c084fc'];
export const RARITY_TIERS = [
  ['archer', 'cannon', 'ice', 'poison', 'boulder', 'crossbow', 'flame', 'drummer', 'slingshot'],
  ['frost', 'hunter', 'hammer', 'saber', 'mortar'],
  ['thor', 'missile', 'reaper', 'dragonslayer', 'icedragon', 'bomber', 'berserker', 'timemage', 'assassin'],
];

// ---------- 卡牌碎片（2026-12-14 用户定）：合作模式通关掉碎片，解锁卡牌图鉴 ----------
// 掉落档位：20关起掉白碎片，40关起掉蓝碎片，60关起掉紫碎片
export const FRAG_UNLOCK_COST = 10;
export const FRAG_TIERS = ['white', 'blue', 'purple'];
export const FRAG_NAMES = { white: '白', blue: '蓝', purple: '紫' };
export function fragTierForWave(w) { return w >= 60 ? 'purple' : w >= 40 ? 'blue' : w >= 20 ? 'white' : null; }
export function fragTierOfCard(type) {
  const i = RARITY_TIERS.findIndex(t => t.includes(type));
  return i < 0 ? null : FRAG_TIERS[i];
}

// ---------- 在场光环（2026-12-07 球池扩容）：战鼓增伤、时魔全场减速 ----------
export function auraOpts(blocks) {
  const o = { dmgMult: 1, slowAura: 1 };
  for (const b of blocks) {
    const t = BLOCK_TYPES[b.type];
    if (!t) continue;
    if (t.auraDmg) o.dmgMult *= t.auraDmg;
    if (t.slowAura) o.slowAura *= t.slowAura;
  }
  return o;
}

// ---------- 可播种随机数（mulberry32，联机同种子同波次） ----------
export function createRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 波次曲线 ----------
// 无尽爬塔（2026-12-06 P1）：15波之后每5波一个BOSS
export function isBossWave(w) { return BOSS_WAVES.includes(w) || (w > WAVES_TOTAL && w % 5 === 0); }
// 动态难度（2026-12-06 P1）：按近期胜负微调怪物血量，dd∈[-3,3]，每档±8%
export const DD_STEP = 0.08, DD_RANGE = 3;
export function ddMult(dd) { return 1 + DD_STEP * Math.max(-DD_RANGE, Math.min(DD_RANGE, dd || 0)); }
export function waveMonsterHp(w, dd = 0) {
  const hp = Math.round(MONSTER_BASE_HP * Math.pow(MONSTER_HP_GROWTH, w - 1) * ddMult(dd));
  return isBossWave(w) ? hp * BOSS_HP_MULT : hp;
}
export function waveMonsterCount(w) {
  return isBossWave(w) ? 1 : Math.min(3 + Math.floor((w - 1) * 0.7), 8);
}
export function monsterSpeed(w) {
  return isBossWave(w) ? BOSS_SPEED : MONSTER_BASE_SPEED * (1 + (w - 1) * 0.03);
}
// 怪物词缀（2026-12-06 P1）：第4波起概率出现，BOSS必带一条
export const AFFIXES = {
  swift:    { name: '迅捷', icon: '💨', speedMult: 1.45, color: '#38bdf8' },
  armored:  { name: '坚甲', icon: '🛡️', hpMult: 1.5, color: '#94a3b8' },
  splitter: { name: '分裂', icon: '🪄', color: '#a3e635' },
};
export const AFFIX_WAVE = 4, AFFIX_CHANCE = 0.25;
export function rollAffix(rng, wave, boss) {
  if (wave < AFFIX_WAVE) return null;
  if (boss || rng() < AFFIX_CHANCE) return ['swift', 'armored', 'splitter'][Math.floor(rng() * 3)];
  return null;
}
export function waveSpawnList(w, rng, dd = 0) {
  const hp = waveMonsterHp(w, dd), sp = monsterSpeed(w);
  const list = [];
  if (isBossWave(w)) {
    const affix = rollAffix(rng, w, true);
    list.push({ col: Math.floor(rng() * COLS), y: -0.6, hp, maxHp: hp, speed: sp, boss: true, delay: 0, affix });
  } else {
    const n = waveMonsterCount(w);
    for (let i = 0; i < n; i++) {
      const affix = rollAffix(rng, w, false);
      const a = affix ? AFFIXES[affix] : null;
      const mhp = Math.round(hp * (a && a.hpMult ? a.hpMult : 1));
      const msp = sp * (a && a.speedMult ? a.speedMult : 1);
      list.push({ col: Math.floor(rng() * COLS), y: -0.6 - i * 0.4, hp: mhp, maxHp: mhp, speed: msp, boss: false, delay: i * 0.9, affix });
    }
  }
  return list;
}

// ---------- 经济 ----------
export function killGold(w) { return KILL_GOLD_BASE + Math.floor(w / 2); }
export function waveClearBonus(w) { return 8 + 2 * w; }
export function sellValue(star) { return Math.floor(GACHA_COST / 2) * star; }
export function blockDamage(type, star) {
  const b = BLOCK_TYPES[type];
  return Math.round(b.dmg * Math.pow(STAR_MULT, star - 1));
}

// ---------- 抽卡 ----------
export function rollRarity(rng) {
  let r = rng(), acc = 0;
  for (let i = 0; i < RARITY_WEIGHTS.length; i++) {
    acc += RARITY_WEIGHTS[i];
    if (r < acc) return i;
  }
  return RARITY_WEIGHTS.length - 1;
}
export function rollGacha(rng, deck) {
  // 五球阵容（2026-12-06 P0）：传入 deck（类型数组）时只抽阵容内的球球，
  // 某稀有度在阵容里没货就按原权重在有余货的稀有度里分摊
  const tiers = RARITY_TIERS.map(t => (deck && deck.length ? t.filter(x => deck.includes(x)) : t));
  const avail = tiers.map((t, i) => (t.length ? i : -1)).filter(i => i >= 0);
  let rar = avail[avail.length - 1];
  if (avail.length < RARITY_TIERS.length) {
    const wsum = avail.reduce((s, i) => s + RARITY_WEIGHTS[i], 0);
    let r = rng() * wsum;
    for (const i of avail) { r -= RARITY_WEIGHTS[i]; if (r < 0) { rar = i; break; } }
  } else {
    rar = rollRarity(rng);
  }
  const tier = tiers[rar];
  return { type: tier[Math.floor(rng() * tier.length)], rarity: rar };
}

// ---------- 物理 ----------
export function reflect(b, nx, ny) {
  const d = b.vx * nx + b.vy * ny;
  b.vx -= 2 * d * nx;
  b.vy -= 2 * d * ny;
}

// 单球步进：墙壁反弹 + 方块碰撞（返回事件数组）
// opts 可选：{cols, rows, walls}——cols/rows 为场地尺寸（默认经典5×6），walls 为墙格集合（'c,r' 字符串或 [c,r] 数组）
export function stepBall(b, dt, blocks, opts = {}) {
  const cols = opts.cols || COLS, rows = opts.rows || ROWS;
  const walls = opts.walls instanceof Set ? opts.walls
    : new Set((opts.walls || []).map(p => Array.isArray(p) ? p.join(',') : p));
  const ev = [];
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const R = BALL_R;
  // 玩家区域边界：传入 region（允许活动的格子集合）时，区域外的格子一律当墙反弹。
  // 场地范围外的格子不算墙——外圈边界由上面的场地边缘反弹负责，
  // 否则球在场地边缘被弹起后，紧贴的场外假墙立刻再反弹一次，一正一反抵消，球贴边起不来
  // （2026-12-05 真机反馈「球碰到下面那条边弹不起来」）
  const region = opts.region instanceof Set ? opts.region : null;
  const inField = (c, r) => c >= 0 && c < cols && r >= 0 && r < rows;
  const isWall = (c, r) => inField(c, r) && (walls.has(c + ',' + r) || (region !== null && !region.has(c + ',' + r)));
  // 撞墙角度随机偏移（2026-12-13 用户要求）：每次弹到墙上，角度随机偏移 ±jitterDeg 度以内。
  // 传入 opts.rng 才生效（测试与探针不传保持确定性）；偏移后保证仍留少量远离墙面的法向速度，不贴墙来回抖
  const jrng = opts.rng || null;
  const jitterRad = opts.jitterDeg ? opts.jitterDeg * Math.PI / 180 : 0;
  const jitter = (nx, ny) => {
    if (!jrng || !jitterRad) return;
    const tx = -ny, ty = nx;
    const dot = b.vx * nx + b.vy * ny;   // 反弹后法向分量（>0，指向离墙方向）
    const tang = b.vx * tx + b.vy * ty;  // 切向分量
    const r = Math.hypot(dot, tang) || 1;
    let a = (jrng() * 2 - 1) * jitterRad;
    const amax = Math.acos(Math.min(1, Math.max(-1, 0.05 * r / r)));
    const phi = Math.atan2(tang, dot);
    const lo = -amax - phi, hi = amax - phi;
    if (a < lo) a = lo; else if (a > hi) a = hi;
    const nd = r * Math.cos(phi + a), nt = r * Math.sin(phi + a);
    b.vx = nd * nx + nt * tx;
    b.vy = nd * ny + nt * ty;
  };
  if (b.x < R) { b.x = R; if (b.vx < 0) { b.vx = -b.vx; jitter(1, 0); ev.push({ kind: 'bounce' }); } }
  if (b.x > cols - R) { b.x = cols - R; if (b.vx > 0) { b.vx = -b.vx; jitter(-1, 0); ev.push({ kind: 'bounce' }); } }
  if (b.y < R) { b.y = R; if (b.vy < 0) { b.vy = -b.vy; jitter(0, 1); ev.push({ kind: 'bounce' }); } }
  if (b.y > rows - R) { b.y = rows - R; if (b.vy > 0) { b.vy = -b.vy; jitter(0, -1); ev.push({ kind: 'bounce' }); } }
  // 墙格 / 区域边界：与方块同样反弹，但不触发攻击。
  // 每帧只处理穿透最深的一个墙格：相邻墙格共享一条边时，逐格反弹会让两次镜像互相抵消，
  // 球以原速扎进墙里被钉在边界上不动（2026-12-05 真机反馈「卡在区域边边」）
  if (walls.size || region) {
    const bc = Math.floor(b.x), br = Math.floor(b.y);
    let hit = null;
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
      if (!isWall(bc + dc, br + dr)) continue;
      const wc = bc + dc, wr = br + dr;
      const cx = Math.max(wc, Math.min(b.x, wc + 1));
      const cy = Math.max(wr, Math.min(b.y, wr + 1));
      const dx = b.x - cx, dy = b.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= R * R && (!hit || d2 < hit.d2)) hit = { cx, cy, dx, dy, d2 };
    }
    if (hit) {
      let nx, ny;
      if (hit.dx === 0 && hit.dy === 0) { ny = b.vy > 0 ? -1 : 1; nx = 0; }
      else { const l = Math.hypot(hit.dx, hit.dy) || 1; nx = hit.dx / l; ny = hit.dy / l; }
      reflect(b, nx, ny);
      b.x = hit.cx + nx * (R + 0.02);
      b.y = hit.cy + ny * (R + 0.02);
      jitter(nx, ny);
      ev.push({ kind: 'bounce' });
    }
  }
  // 方块碰撞：同样只处理穿透最深的一个（相邻塔共享边，避免双重反弹抵消）
  let bhit = null, bbl = null;
  for (const bl of blocks) {
    const cx = Math.max(bl.col, Math.min(b.x, bl.col + 1));
    const cy = Math.max(bl.row, Math.min(b.y, bl.row + 1));
    const dx = b.x - cx, dy = b.y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= R * R && (!bhit || d2 < bhit.d2)) { bhit = { cx, cy, dx, dy, d2 }; bbl = bl; }
  }
  if (bhit) {
    let nx, ny;
    if (bhit.dx === 0 && bhit.dy === 0) { ny = b.vy > 0 ? -1 : 1; nx = 0; }
    else { const l = Math.hypot(bhit.dx, bhit.dy) || 1; nx = bhit.dx / l; ny = bhit.dy / l; }
    reflect(b, nx, ny);
    b.x = bhit.cx + nx * (R + 0.02);
    b.y = bhit.cy + ny * (R + 0.02);
    ev.push({ kind: 'blockHit', block: bbl });
  }
  return ev;
}

// 发射一球：从底部中间向上随机角度；传入 zone（格子数组）时在该区域内随机位置出现
export function launchBall(rng, zone) {
  const a = (rng() - 0.5) * 0.9; // ±约26°
  if (zone && zone.length) {
    const [c, r] = zone[Math.floor(rng() * zone.length)];
    return { x: c + 0.5, y: r + 0.5, vx: Math.sin(a) * BALL_SPEED, vy: -Math.cos(a) * BALL_SPEED };
  }
  return { x: COLS / 2, y: ROWS - 0.35, vx: Math.sin(a) * BALL_SPEED, vy: -Math.cos(a) * BALL_SPEED };
}

// ---------- 玩家区域（自定义地图） ----------
// 新版：地图直接带 playerAreas（每个玩家一块涂出来的区域），原样返回
// 旧版兼容：从每个玩家位置出发，沿非墙格洪泛填充，得到各玩家独立区域
export function playerZones(map) {
  if (Array.isArray(map.playerAreas) && map.playerAreas.length) {
    return map.playerAreas.map(a => Array.isArray(a) ? a.map(p => [...p]) : []);
  }
  const walls = new Set((map.walls || []).map(p => p.join(',')));
  const key = (c, r) => c + ',' + r;
  const inB = (c, r) => c >= 0 && c < map.cols && r >= 0 && r < map.rows;
  return (map.players || []).map(([pc, pr]) => {
    const seen = new Set([key(pc, pr)]);
    const queue = [[pc, pr]];
    while (queue.length) {
      const [c, r] = queue.pop();
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr;
        if (inB(nc, nr) && !walls.has(key(nc, nr)) && !seen.has(key(nc, nr))) {
          seen.add(key(nc, nr));
          queue.push([nc, nr]);
        }
      }
    }
    return [...seen].map(k => k.split(',').map(Number));
  });
}

// ---------- 合成与方块 ----------
export function canMerge(a, b) {
  return !!a && !!b && a.type === b.type && a.star === b.star && a.star < MAX_STAR;
}

// ---------- 合成随机进化（2026-12-06 P0）：合成时20%概率随机进化成同稀有度的另一种球球 ----------
export const EVOLVE_CHANCE = 0.2;
export function mergeResult(a, b, rng) {
  const star = Math.min(MAX_STAR, a.star + 1);
  if (rng() < EVOLVE_CHANCE) {
    const tier = RARITY_TIERS[BLOCK_TYPES[a.type].rarity].filter(t => t !== a.type);
    if (tier.length) return { type: tier[Math.floor(rng() * tier.length)], star, evolved: true };
  }
  return { type: a.type, star, evolved: false };
}

// ---------- 分支进化（2026-12-06 P1）：进化时二选一同稀有度分支（不足两个分支则沿用随机结果） ----------
export function evolveOptions(type, rng) {
  const tier = RARITY_TIERS[BLOCK_TYPES[type].rarity].filter(t => t !== type);
  const out = [];
  while (out.length < 2 && tier.length) out.push(tier.splice(Math.floor(rng() * tier.length), 1)[0]);
  return out;
}

// ---------- 遗物系统（2026-12-06 P1）：BOSS波后三选一，整局被动生效 ----------
export const RELICS = [
  { id: 'crit',     name: '致命一击', icon: '💥', desc: '攻击有 15% 概率造成双倍伤害' },
  { id: 'chain',    name: '传导之链', icon: '🔗', desc: '雷神连锁 +2 个目标' },
  { id: 'feather',  name: '凤凰之羽', icon: '🪶', desc: '生命归零时原地复活一次（回复 8 点）' },
  { id: 'frost',    name: '极寒核心', icon: '🧊', desc: '减速效果再增强 20%' },
  { id: 'bomb',     name: '殉爆火药', icon: '🧨', desc: '怪物死亡时对周围造成溅射伤害' },
];
export function offerRelics(rng, owned, n = 3) {
  const pool = RELICS.filter(r => !owned.includes(r.id));
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

// ---------- 动态棋盘（2026-12-06 P1）：每波随机幸运格，塔在上面伤害×1.5 ----------
export const LUCKY_MULT = 1.5;
export function rollLuckyCells(rng, blocks, cols, rows, n = 2) {
  const occupied = new Set(blocks.map(b => b.col + ',' + b.row));
  const empty = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    if (!occupied.has(c + ',' + r)) empty.push([c, r]);
  }
  const out = [];
  while (out.length < n && empty.length) out.push(empty.splice(Math.floor(rng() * empty.length), 1)[0]);
  return out;
}

// ---------- 地图事件（2026-12-06 P1）：波间30%概率随机事件 ----------
export const EVENT_CHANCE = 0.3;
export const MAP_EVENTS = [
  { id: 'surge',    name: '怪物潮',   icon: '🌊', desc: '下一波怪物 +2，通关奖励翻倍' },
  { id: 'frenzy',   name: '狂热',     icon: '🔥', desc: '下一波全体伤害 +30%' },
  { id: 'merchant', name: '神秘商人', icon: '🧙', desc: '花 30 金币随机获得一个稀有球球' },
];
export const MERCHANT_COST = 30;
export function rollMapEvent(rng) {
  return rng() < EVENT_CHANCE ? MAP_EVENTS[Math.floor(rng() * MAP_EVENTS.length)] : null;
}

// ---------- 合成事件（2026-12-06 P1）：每第3次合成触发小奖励 ----------
export const MERGE_BONUS_EVERY = 3;
export function mergeBonus(mergeIndex, rng) {
  if (mergeIndex <= 0 || mergeIndex % MERGE_BONUS_EVERY !== 0) return null;
  const kind = ['sp', 'block'][Math.floor(rng() * 2)];
  if (kind === 'sp') return { kind, sp: 8 + Math.floor(rng() * 9) };
  return { kind };
}

// ---------- 多人BOSS（2026-12-06 P1）：合作模式BOSS血量×1.5，击杀双方各得金币 ----------
export const COOP_BOSS_HP_MULT = 1.5, COOP_BOSS_GOLD = 50;

// ---------- 阵容模拟器（2026-12-06 P1）：模拟 n 次抽卡的类型分布 ----------
export function simulateGacha(deck, rng, n = 100) {
  const dist = {};
  for (let i = 0; i < n; i++) {
    const t = rollGacha(rng, deck).type;
    dist[t] = (dist[t] || 0) + 1;
  }
  return dist;
}

// ---------- 局内升级三选一（2026-12-06 P0）：每波通关三选一，整局可叠 ----------
export const UPGRADE_POOL = [
  { id: 'dmg',   name: '磨刀霍霍', icon: '⚔️', desc: '全体方块伤害 +15%' },
  { id: 'cd',    name: '热血沸腾', icon: '🔥', desc: '方块出手冷却 -12%' },
  { id: 'speed', name: '疾风弹珠', icon: '💨', desc: '弹珠速度 +8%，撞塔更频繁' },
  { id: 'life',  name: '坚壁清野', icon: '🛡️', desc: '生命上限 +3 并回复 3 点' },
  { id: 'gacha', name: '讨价还价', icon: '🏷️', desc: '抽卡费用 -5（最低 15）' },
  { id: 'sp',    name: '灵能涌动', icon: '🔮', desc: 'SP 获取 +25%' },
];
export function offerUpgrades(rng, n = 3) {
  const pool = [...UPGRADE_POOL];
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

// ---------- SP经济系统（2026-12-06 P0）：球撞塔攒SP，放主动技 ----------
export const SP_MAX = 100, SP_PER_FIRE = 1;
export const SKILLS = {
  bolt: { id: 'bolt', name: '雷击', icon: '⚡', cost: 25, desc: '雷劈血量最高的怪' },
};
export function skillBoltDamage(wave) { return 50 + 5 * wave; }

// ---------- BOSS阶段机制（2026-12-06 P0）：血量66%/33%两道阈值，跨线狂暴 ----------
export const BOSS_ENRAGE_SPEED = 1.35;
export function bossPhase(hp, maxHp) {
  const r = hp / maxHp;
  return r > 2 / 3 ? 0 : r > 1 / 3 ? 1 : 2;
}

// ---------- 怪物状态效果 ----------
export function applySlow(m, f, dur) {
  m.slowF = Math.min(m.slowF ?? 1, f);
  m.slowT = Math.max(m.slowT || 0, dur);
}
export function applyPoison(m, dps, dur) {
  m.poisonDps = Math.max(m.poisonDps || 0, dps);
  m.poisonT = Math.max(m.poisonT || 0, dur);
}
export function tickMonsterEffects(m, dt) {
  let dot = 0;
  if (m.poisonT > 0) { m.poisonT -= dt; dot = (m.poisonDps || 0) * dt; }
  if (m.slowT > 0) { m.slowT -= dt; if (m.slowT <= 0) m.slowF = 1; }
  if (m.stunT > 0) m.stunT -= dt; // 眩晕（2026-12-07 巨锤）：停走，由移动侧判断
  if (m.vulnT > 0) { m.vulnT -= dt; if (m.vulnT <= 0) m.vulnF = 0; } // 易伤到期（2026-12-07 破甲）
  return dot;
}

// ---------- 方块攻击（纯函数：改怪物血量，返回表现事件） ----------
// 2026-12-05：由「只打本列」改为「打离塔最近的怪」——自定义地图的怪沿路径连续移动，
// 塔的列上未必有怪，按列匹配导致球撞塔大概率不出手（真机反馈）
function nearestMonster(monsters, block) {
  let best = null, bestD = Infinity;
  const bx = block.col + 0.5, by = block.row + 0.5;
  for (const m of monsters) {
    if (m.hp <= 0) continue;
    const d = Math.hypot(m.col - bx, m.y - by);
    if (d < bestD) { best = m; bestD = d; }
  }
  return best;
}

// opts：羁绊与局内升级加成 {dmgMult, effectMult, splashAdd}，全部可省略；
// 遗物加成（2026-12-06 P1）：critChance+rng（暴击）、chainAdd（雷神连锁+）、frostAdd（减速增强）
export function fireBlock(block, monsters, opts = {}) {
  const t = BLOCK_TYPES[block.type];
  const ev = [];
  const dmg = Math.round(blockDamage(block.type, block.star) * (opts.dmgMult || 1));
  // 暴击（致命一击遗物）：主目标伤害翻倍
  const critRoll = () => (opts.critChance && opts.rng && opts.rng() < opts.critChance ? 2 : 1);
  const alive = monsters.filter(m => m.hp > 0);
  if (!alive.length) return ev;

  // 易伤乘数（2026-12-07 破甲）：目标在易伤期内受伤放大，全分支通用
  const vulnM = (m) => (m.vulnT > 0 && m.vulnF ? m.vulnF : 1);

  if (block.type === 'archer' || block.type === 'ice' || block.type === 'poison' || block.type === 'missile') {
    const m = nearestMonster(alive, block);
    if (!m) return ev;
    const cm = critRoll();
    const d = opts.damageHook ? opts.damageHook(m, dmg * cm * vulnM(m), block.type, false) : dmg * cm * vulnM(m);
    m.hp -= d;
    if (opts.onHitHook) block._cdPenalty = (block._cdPenalty || 0) + opts.onHitHook(m, block.type);
    if (block.type === 'ice') applySlow(m, Math.max(0.2, t.slowF - (opts.frostAdd || 0)), t.slowDur * (opts.effectMult || 1));
    if (block.type === 'poison') applyPoison(m, t.dotDps * block.star, t.dotDur * (opts.effectMult || 1));
    ev.push({ kind: 'hit', target: m, dmg: d, crit: cm > 1, fx: block.type });
  } else if (block.type === 'cannon') {
    const m = nearestMonster(alive, block);
    if (!m) return ev;
    const splashR = t.splashR + (opts.splashAdd || 0);
    for (const o of alive) {
      const d = Math.hypot(o.col - m.col, o.y - m.y);
      if (d <= splashR) {
        const dd = opts.damageHook ? opts.damageHook(o, dmg * vulnM(o), block.type, true) : dmg * vulnM(o);
        o.hp -= dd;
        if (opts.onHitHook) block._cdPenalty = (block._cdPenalty || 0) + opts.onHitHook(o, block.type);
        ev.push({ kind: 'hit', target: o, dmg: dd, fx: 'cannon' });
      }
    }
  } else if (block.type === 'thor') {
    let top = null;
    for (const m of alive) if (!top || m.hp > top.hp) top = m;
    const cm = critRoll();
    const td = opts.damageHook ? opts.damageHook(top, dmg * cm * vulnM(top), block.type, false) : dmg * cm * vulnM(top);
    top.hp -= td;
    if (opts.onHitHook) block._cdPenalty = (block._cdPenalty || 0) + opts.onHitHook(top, block.type);
    ev.push({ kind: 'hit', target: top, dmg: td, crit: cm > 1, fx: 'thor' });
    const others = alive.filter(m => m !== top)
      .sort((a, b) => Math.hypot(a.col - top.col, a.y - top.y) - Math.hypot(b.col - top.col, b.y - top.y))
      .slice(0, t.chain + (opts.chainAdd || 0));
    const cd2 = Math.round(dmg * 0.6);
    for (const m of others) {
      const cc = opts.damageHook ? opts.damageHook(m, cd2 * vulnM(m), block.type, false) : cd2 * vulnM(m);
      m.hp -= cc;
      if (opts.onHitHook) block._cdPenalty = (block._cdPenalty || 0) + opts.onHitHook(m, block.type);
      ev.push({ kind: 'hit', target: m, dmg: cc, fx: 'thor-chain' });
    }
  } else {
    // ---- 2026-12-07 球池扩容：新球通用出手（数据驱动，按行为键组合） ----
    // 单发打最近 / shots 多发打最近n个 / splashR 以最近怪为中心溅射；
    // 状态词缀：crit暴击、exec斩杀、bossMult、stunDur眩晕、kbDist击退、
    // slowF减速、dotDps燃烧、vulnF易伤、lifesteal吸血、goldSteal击杀加金、rageAdd成长
    const distTo = (m) => Math.hypot(m.col - (block.col + 0.5), m.y - (block.row + 0.5));
    const hitOne = (m, base, isSplash) => {
      const rageM = 1 + (block._rage || 0);
      let cm = 1;
      // 暴击（2026-12-07 第5届R1修复）：自带暴击与「致命一击」遗物叠加，遗物对全部新球生效
      const critC = (t.crit || 0) + (opts.critChance || 0);
      if (critC && (opts.rng ? opts.rng() : Math.random()) < critC) cm = t.critMult || 2;
      let d = base * rageM * cm;
      if (t.bossMult && m.boss) d *= t.bossMult;
      if (t.execThresh && m.hp / m.maxHp < t.execThresh) d *= t.execMult;
      if (m.vulnT > 0 && m.vulnF) d *= m.vulnF;
      d = opts.damageHook ? opts.damageHook(m, d, block.type, isSplash) : d;
      m.hp -= d;
      if (opts.onHitHook) block._cdPenalty = (block._cdPenalty || 0) + opts.onHitHook(m, block.type);
      if (t.slowF) applySlow(m, Math.max(0.2, t.slowF - (opts.frostAdd || 0)), (t.slowDur || 2) * (opts.effectMult || 1));
      if (t.dotDps) applyPoison(m, t.dotDps * block.star, (t.dotDur || 3) * (opts.effectMult || 1));
      if (t.stunDur) m.stunT = Math.max(m.stunT || 0, t.stunDur * (opts.effectMult || 1));
      if (t.kbDist) {
        if (typeof m.dist === 'number') m.dist = Math.max(-0.6, m.dist - t.kbDist);
        else m.y = Math.max(-0.6, m.y - t.kbDist);
      }
      if (t.vulnF) { m.vulnF = Math.max(m.vulnF || 0, t.vulnF); m.vulnT = Math.max(m.vulnT || 0, (t.vulnDur || 3) * (opts.effectMult || 1)); }
      ev.push({ kind: 'hit', target: m, dmg: d, crit: cm > 1, fx: block.type });
    };
    if (t.splashR) {
      const center = nearestMonster(alive, block);
      if (!center) return ev;
      const r = t.splashR + (opts.splashAdd || 0);
      for (const o of alive) {
        if (Math.hypot(o.col - center.col, o.y - center.y) <= r) hitOne(o, dmg, true);
      }
    } else {
      const targets = t.shots
        ? alive.slice().sort((a, b) => distTo(a) - distTo(b)).slice(0, t.shots)
        : [nearestMonster(alive, block)].filter(Boolean);
      if (!targets.length) return ev;
      for (const m of targets) hitOne(m, dmg, false);
    }
    if (t.rageAdd) block._rage = (block._rage || 0) + t.rageAdd;
  }
  return ev;
}

// ---------- 自定义地图（编辑器产出，用户 2026-12-04 定的工作流） ----------
// 地图JSON：{"v":1,"name":"图名","cols":5,"rows":6,"path":[[c,r],...],"towerCells":[[c,r],...]}
// path 第1点=出怪点，最后1点=终止点（漏怪扣血），中间为途经点；towerCells 为可摆塔格子（空=全场可摆）
export function validateMap(data) {
  if (!data || typeof data !== 'object') return '地图数据不是对象';
  if (data.v !== 1) return '地图版本不支持';
  if (typeof data.name !== 'string' || !data.name.trim()) return '地图缺少名字';
  if (!Number.isInteger(data.cols) || data.cols < 4) return '列数不能少于4';
  if (!Number.isInteger(data.rows) || data.rows < 4) return '行数不能少于4';
  if (!Array.isArray(data.path) || data.path.length < 2) return '路径至少2个点';
  for (const p of data.path) {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1])
      || p[0] < 0 || p[0] >= data.cols || p[1] < 0 || p[1] >= data.rows) return '路径点超出场地范围';
  }
  const [sc, sr] = data.path[0], [ec, er] = data.path[data.path.length - 1];
  if (sc === ec && sr === er) return '起点和终点不能是同一格';
  // 双路线对战（2026-12-06 用户定）：可选 path2 为玩家二的专属路线，规则与主路线一致
  if (data.path2 !== undefined && data.path2 !== null) {
    if (!Array.isArray(data.path2) || data.path2.length < 2) return '玩家二路线至少2个点';
    for (const p of data.path2) {
      if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1])
        || p[0] < 0 || p[0] >= data.cols || p[1] < 0 || p[1] >= data.rows) return '玩家二路线点超出场地范围';
    }
    const [s2c, s2r] = data.path2[0], [e2c, e2r] = data.path2[data.path2.length - 1];
    if (s2c === e2c && s2r === e2r) return '玩家二路线起点和终点不能是同一格';
  }
  if (data.towerCells !== undefined) {
    if (!Array.isArray(data.towerCells)) return '塔区数据格式不对';
    for (const p of data.towerCells) {
      if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1])
        || p[0] < 0 || p[0] >= data.cols || p[1] < 0 || p[1] >= data.rows) return '塔区格子超出场地范围';
    }
  }
  // 玩家位置与墙（可选）：玩家不能站墙上，且各自被墙隔成独立区域
  if (data.walls !== undefined) {
    if (!Array.isArray(data.walls)) return '墙数据格式不对';
    for (const p of data.walls) {
      if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1])
        || p[0] < 0 || p[0] >= data.cols || p[1] < 0 || p[1] >= data.rows) return '墙格子超出场地范围';
    }
  }
  // 玩家区域（新版）：每个玩家一块涂出来的区域，格子不能重叠、不能压墙
  if (data.playerAreas !== undefined && data.playerAreas.length) {
    if (!Array.isArray(data.playerAreas)) return '玩家区域数据格式不对';
    const wallSet2 = new Set((data.walls || []).map(p => p.join(',')));
    const seen = new Set();
    for (const area of data.playerAreas) {
      if (!Array.isArray(area)) return '玩家区域数据格式不对';
      for (const p of area) {
        if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1])
          || p[0] < 0 || p[0] >= data.cols || p[1] < 0 || p[1] >= data.rows) return '玩家区域格子超出场地范围';
        const k = p.join(',');
        if (seen.has(k)) return '玩家区域不能重叠，每个格子只属于一个玩家';
        if (wallSet2.has(k)) return '玩家区域不能画在墙上';
        seen.add(k);
      }
    }
  }
  if (data.players !== undefined && data.players.length) {
    if (!Array.isArray(data.players)) return '玩家位置数据格式不对';
    const wallSet = new Set((data.walls || []).map(p => p.join(',')));
    for (const p of data.players) {
      if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1])
        || p[0] < 0 || p[0] >= data.cols || p[1] < 0 || p[1] >= data.rows) return '玩家位置超出场地范围';
      if (wallSet.has(p.join(','))) return '玩家位置不能放在墙上';
    }
    const zones = playerZones(data);
    for (let i = 0; i < data.players.length; i++) {
      for (let j = 0; j < data.players.length; j++) {
        if (i !== j && zones[i].some(c => c[0] === data.players[j][0] && c[1] === data.players[j][1]))
          return '玩家位置必须被墙隔开，各自独立区域';
      }
    }
  }
  // 球换位间隔（可选）：0~120 秒，0=不换位；缺省按10秒
  if (data.reposSec !== undefined) {
    if (typeof data.reposSec !== 'number' || !Number.isFinite(data.reposSec) || data.reposSec < 0 || data.reposSec > 120)
      return '球换位间隔需在 0~120 秒之间（0=不换位）';
  }
  // 初始金币（可选）：10~1000
  if (data.startGold !== undefined) {
    if (!Number.isInteger(data.startGold) || data.startGold < 10 || data.startGold > 1000)
      return '初始金币需在 10~1000 之间';
  }
  return null; // 合法
}

// 双路线对战（2026-12-06 用户定）：按玩家编号取路线——玩家一走 path，玩家二走 path2（没画则与玩家一同路）
export function routeFor(map, idx) {
  if (!map || !Array.isArray(map.path) || map.path.length < 2) return null;
  if (idx === 1 && Array.isArray(map.path2) && map.path2.length >= 2) return map.path2;
  return map.path;
}

// 路径总长（格）
export function pathLength(path) {
  let len = 0;
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return len;
}

// 路径行走推进：m.dist 前进 speed*slowF*dt，匀速分段；返回是否到达终点（漏怪）
export function stepPathMonster(m, dt, path) {
  m.dist += m.speed * (m.slowF ?? 1) * dt;
  const total = pathLength(path);
  if (m.dist >= total) {
    m.dist = total;
    const end = path[path.length - 1];
    m.col = end[0]; m.y = end[1];
    return true;
  }
  // 按距离定位：先找所在段，再算坐标
  let remain = m.dist;
  for (let i = 1; i < path.length; i++) {
    const segLen = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (remain <= segLen || i === path.length - 1) {
      const t = segLen ? remain / segLen : 0;
      m.col = path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t;
      m.y = path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t;
      return false;
    }
    remain -= segLen;
  }
  return false;
}

// 路径出怪：从起点出发，dist 负值表示还没进图（dd 为动态难度档位）
export function pathSpawnList(w, rng, path, dd = 0) {
  const list = waveSpawnList(w, rng, dd);
  for (const m of list) {
    m.col = path[0][0];
    m.y = path[0][1];
    m.dist = -m.delay * m.speed - 0.6; // 沿路反推出生位置，保持原有错峰
  }
  return list;
}
