// bot.mjs — 平衡性模拟：三种流派（经济/建造/奇观）各跑 N 局
// 用法：node tests/bot.mjs [每流派局数，默认50]
// 机器人策略：落块选消行最多的位置；按流派优先级盖建筑/研究/用市场；发牌按流派偏好挑牌。
import * as L from '../logic.js';
import { BUILDINGS, CARDS, RESEARCH, FACTIONS, MARKET, COLS, ROWS, SHAPES, SHAPE_KEYS, UNITS, SIEGE } from '../data.js';

const STRATS = {
  economy: {
    label: '经济流（市集/钱庄/港口+市场交易）',
    builds: ['farm', 'sawmill', 'barracks', 'market', 'bank', 'harbor', 'tavern', 'bakery', 'foundry', 'cottage', 'granary', 'quarry', 'plaza', 'academy', 'temple', 'castle', 'windmill', 'workshop', 'chapel', 'lighthouse', 'observatory', 'statue', 'archery', 'stable'],
    research: ['minting', 'trade_routes', 'crown', 'archive', 'deep_farming', 'deep_wood', 'masonry', 'cheap_build', 'urbanization', 'engineering', 'festival', 'morph2'],
    market: true,
    military: [2, 2, 3, 1], // 每局随机抽取本局军事建筑数量上限（25%概率只建1座，防城堡压力不足）
  },
  build: {
    label: '建造流（粮仓/神殿/城堡+营造工程）',
    builds: ['farm', 'sawmill', 'stable', 'granary', 'temple', 'castle', 'workshop', 'quarry', 'cottage', 'market', 'bakery', 'foundry', 'plaza', 'academy', 'harbor', 'tavern', 'bank', 'chapel', 'lighthouse', 'observatory', 'statue', 'barracks', 'archery', 'windmill'],
    research: ['cheap_build', 'engineering', 'deep_farming', 'deep_wood', 'masonry', 'crown', 'minting', 'trade_routes', 'archive', 'urbanization', 'festival', 'morph2'],
    market: false,
    military: [2, 2, 3, 1],
  },
  wonder: {
    label: '奇观流（巨像/天文台+人口引擎）',
    builds: ['farm', 'sawmill', 'statue', 'observatory', 'academy', 'plaza', 'cottage', 'barracks', 'chapel', 'tavern', 'temple', 'castle', 'granary', 'market', 'harbor', 'bakery', 'foundry', 'lighthouse', 'quarry', 'bank', 'archery', 'stable', 'windmill', 'workshop'],
    research: ['urbanization', 'crown', 'festival', 'engineering', 'cheap_build', 'minting', 'trade_routes', 'archive', 'deep_farming', 'deep_wood', 'masonry', 'morph2'],
    market: false,
    military: [1, 1, 2, 0], // 奇观流轻军事：25%概率不设防，验证敌军压力真实可败
  },
};

function clone(s) { return JSON.parse(JSON.stringify(s)); }

// 落块：枚举旋转×横移，选消行最多、其次堆得矮的落点
function botDrop(s) {
  if (!s.piece) return;
  let best = null, bestScore = -1e9;
  const origCells = s.piece.cells;
  let cells = origCells.map(([c, r]) => [c, r]);
  for (let rot = 0; rot < 4; rot++) {
    if (rot > 0) {
      // 在副本上旋转一次（借用 rotatePiece 的数学，直接算）
      const minC = Math.min(...cells.map(x => x[0])), minR = Math.min(...cells.map(x => x[1]));
      const w = Math.max(...cells.map(x => x[0])) - minC + 1, h = Math.max(...cells.map(x => x[1])) - minR + 1;
      cells = cells.map(([c, r]) => [minC + (h - 1 - (r - minR)), minR + (c - minC)]);
    }
    for (let dx = -4; dx <= 4; dx++) {
      const moved = cells.map(([c, r]) => [c + dx, r]);
      if (moved.some(([c, r]) => c < 0 || c >= COLS)) continue;
      const t = clone(s);
      t.piece = { t: s.piece.t, key: s.piece.key, cells: moved };
      L.hardDrop(t);
      // hardDrop 内部已消行：用繁荣增量评估落点（含消行+产出折算）
      const prosGain = t.pros - s.pros;
      let maxH = 0; // 柱高：最高已填充格到地面的距离
      for (let c = 0; c < COLS; c++) { for (let r = 0; r < ROWS; r++) if (t.grid[r * COLS + c]) { maxH = Math.max(maxH, ROWS - r); break; } }
      const score = prosGain * 20 - maxH * 3;
      if (score > bestScore) { bestScore = score; best = moved; }
    }
  }
  if (best) { s.piece = { t: s.piece.t, key: s.piece.key, cells: best }; L.hardDrop(s); }
  else L.hardDrop(s);
}

// 盖建筑：按流派优先级找可负担的牌，选加成最大的空格；军事建筑受本局数量上限约束
function botBuild(s, strat, milCap) {
  let built = true;
  while (built) {
    built = false;
    const milBuilt = s.buildings.filter(b => BUILDINGS[b.bid].unit).length;
    const hand = s.hand.map((cid, i) => ({ cid, i, card: CARDS[cid] }));
    const cands = hand.filter(h => h.card.type === 'building' && L.canAfford(s, L.costOf(s, h.card.bid)))
      .filter(h => !BUILDINGS[h.card.bid].unit || milBuilt < milCap)
      .sort((a, b) => strat.builds.indexOf(a.card.bid) - strat.builds.indexOf(b.card.bid));
    if (!cands.length) break;
    const bid = cands[0].card.bid;
    let bestCell = null, bestScore = -1;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (s.grid[r * COLS + c] || s.buildings.some(b => b.c === c && b.r === r)) continue;
      let sc = 0;
      for (const [nc, nr] of [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]]) {
        const cell = nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS ? s.grid[nr * COLS + nc] : null;
        if (cell && BUILDINGS[bid].adjTerrain && BUILDINGS[bid].adjTerrain[cell.t]) sc += Object.values(BUILDINGS[bid].adjTerrain[cell.t])[0];
        const nb = s.buildings.find(b => b.c === nc && b.r === nr);
        if (nb) {
          if (BUILDINGS[bid].adjBuilding) sc += 1;
          if (BUILDINGS[bid].adjBuildingType && BUILDINGS[bid].adjBuildingType[nb.bid]) sc += 1;
          if (strat.builds.some(x => (COMBOS_PAIR[x] === bid && x === nb.bid) || (COMBOS_PAIR[bid] === nb.bid))) sc += 3;
        }
      }
      if (sc > bestScore) { bestScore = sc; bestCell = { c, r }; }
    }
    if (bestCell && L.playCard(s, cands[0].i, bestCell)) built = true;
    else break;
  }
}
const COMBOS_PAIR = (() => {
  const m = {};
  for (const { a, b } of (L.COMBOS || [])) { m[a] = b; m[b] = a; }
  return m;
})();

// 研究：按流派优先级买
function botResearch(s, strat) {
  for (const id of strat.research) if (L.canResearch(s, id)) { L.research(s, id); return; }
}

// 市场：经济流卖多余资源换金、买卡、升卡
function botMarket(s, strat, reserve) {
  if (!strat.market) return;
  for (const k of ['food', 'wood', 'stone']) {
    const floor = reserve[k] || 0;
    while (s.res[k] >= 15 + floor && s.res.gold < 60) if (!L.tradeSell(s, k)) break;
  }
  if (s.res.gold >= MARKET.card_price + 15) L.marketBuyCard(s);
  // 升级金币建筑
  for (const cid of ['c_market', 'c_bank', 'c_harbor', 'c_tavern']) {
    while ((s.upgrades[cid] || 0) < MARKET.upgrade_max && s.res.gold >= MARKET.upgrade_cost + 20) {
      if (!L.marketUpgradeCard(s, cid)) break;
    }
  }
}

// 发牌：按流派优先级挑；有军事配额时优先抓军事牌（敌军每4回合来攻，无军队必败）
function botPick(s, strat, needMil) {
  if (!s.offers) return;
  let bestI = -1, bestRank = 1e9;
  s.offers.forEach((cid, i) => {
    const card = CARDS[cid];
    let rank = card.type === 'building' ? strat.builds.indexOf(card.bid) : 50 + strat.research.length + i;
    if (needMil && card.type === 'building' && BUILDINGS[card.bid].unit) rank -= 100; // 军事牌优先
    if (rank < bestRank) { bestRank = rank; bestI = i; }
  });
  L.pickOffer(s, bestI);
}

// 行动牌：督工在落块前开（影响本回合产出）；祈福直接用
function botActions(s) {
  for (let i = s.hand.length - 1; i >= 0; i--) {
    const cid = s.hand[i];
    if (cid === 'c_rush' || cid === 'c_bless') L.playCard(s, i);
  }
}

function runGame(faction, stratName, seed) {
  const strat = STRATS[stratName];
  const s = L.newState(faction, seed);
  const milCap = strat.military[seed % strat.military.length]; // 本局军事建筑上限（由种子决定，制造策略差异）
  let guard = 0;
  while (s.phase === 'play' && guard++ < 400) {
    if (s.offers) {
      const milBuilt = s.buildings.filter(b => BUILDINGS[b.bid].unit).length;
      botPick(s, strat, milBuilt < milCap);
      continue;
    }
    botActions(s);
    botBuild(s, strat, milCap);
    botResearch(s, strat);
    const milDone = s.buildings.filter(b => BUILDINGS[b.bid].unit).length >= milCap;
    botMarket(s, strat, milDone ? {} : { wood: 25, food: 15 });
    for (const t of Object.keys(UNITS)) for (let lvl = 1; lvl < SIEGE.max_lvl; lvl++) while (L.mergeUnits(s, t, lvl)) { /* 同兵种同等级两两合并 */ }
    if (s.phase !== 'play') break;
    botDrop(s);
  }
  return s;
}

// ---------- 主程序 ----------
const N = parseInt(process.argv[2] || '50', 10);
console.log(`平衡性模拟：每流派 ${N} 局（三阵营轮换）\n`);
let allOk = true;
const summary = {};
for (const [name, strat] of Object.entries(STRATS)) {
  let wins = 0, falls = 0, prosSum = 0, turnsSum = 0;
  const factions = Object.keys(FACTIONS);
  for (let i = 0; i < N; i++) {
    const s = runGame(factions[i % factions.length], name, 1000 + i * 7919);
    if (s.result === 'win') wins++;
    if (s.result === 'siege') falls++;
    prosSum += s.pros; turnsSum += Math.min(s.turn, 24);
  }
  const wr = wins / N, fr = falls / N;
  summary[name] = { wr, fr, pros: prosSum / N };
  const inRange = wr >= 0.3 && wr <= 0.7;
  const fallOk = fr >= 0.05 && fr <= 0.5; // 城堡陷落率：真实可败但不崩盘
  if (!inRange || !fallOk) allOk = false;
  console.log(`${strat.label}`);
  console.log(`  胜率 ${(wr * 100).toFixed(0)}%（${wins}/${N}）· 城堡陷落率 ${(fr * 100).toFixed(0)}%（${falls}/${N}）· 平均繁荣 ${prosSum / N} · 平均回合 ${(turnsSum / N).toFixed(1)} ${inRange ? '✓' : '✗ 胜率出区间'} ${fallOk ? '✓ 陷落率在5%-50%' : '✗ 陷落率出区间，需调参'}\n`);
}
console.log(allOk ? '结论：三流派胜率全部落在 30%-70% 区间，城堡陷落率在 5%-50%，敌军压力真实可败。' : '结论：存在指标出区间，需要继续调数值。');
process.exit(allOk ? 0 : 1);
