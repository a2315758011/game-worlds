import * as L from '../logic.js';
import { BUILDINGS, CARDS, FACTIONS } from '../data.js';

const STRATS = {
  economy: {
    builds: ['farm', 'sawmill', 'barracks', 'market', 'bank', 'harbor', 'tavern', 'bakery', 'foundry', 'cottage', 'granary', 'farm', 'sawmill', 'quarry', 'plaza', 'academy', 'temple', 'castle', 'windmill', 'workshop', 'chapel', 'lighthouse', 'observatory', 'statue', 'archery', 'stable'],
    research: ['minting', 'trade_routes', 'crown', 'archive', 'deep_farming', 'deep_wood', 'masonry', 'cheap_build', 'urbanization', 'engineering', 'festival', 'morph2'],
    market: true,
    military: [2, 2, 3, 1],
  },
};
function clone(s){return JSON.parse(JSON.stringify(s));}
function botDrop(s) {
  if (!s.piece) return;
  let best = null, bestScore = -1e9;
  const origCells = s.piece.cells;
  let cells = origCells.map(([c, r]) => [c, r]);
  for (let rot = 0; rot < 4; rot++) {
    if (rot > 0) {
      const minC = Math.min(...cells.map(x => x[0])), minR = Math.min(...cells.map(x => x[1]));
      const w = Math.max(...cells.map(x => x[0])) - minC + 1, h = Math.max(...cells.map(x => x[1])) - minR + 1;
      cells = cells.map(([c, r]) => [minC + (h - 1 - (r - minR)), minR + (c - minC)]);
    }
    for (let dx = -4; dx <= 4; dx++) {
      const moved = cells.map(([c, r]) => [c + dx, r]);
      if (moved.some(([c, r]) => c < 0 || c >= L.COLS)) continue;
      const t = clone(s);
      t.piece = { t: s.piece.t, key: s.piece.key, cells: moved };
      L.hardDrop(t);
      const prosGain = t.pros - s.pros;
      let maxH = 0;
      for (let c = 0; c < L.COLS; c++) { for (let r = 0; r < L.ROWS; r++) if (t.grid[r * L.COLS + c]) { maxH = Math.max(maxH, L.ROWS - r); break; } }
      const score = prosGain * 20 - maxH * 3;
      if (score > bestScore) { bestScore = score; best = moved; }
    }
  }
  if (best) { s.piece = { t: s.piece.t, key: s.piece.key, cells: best }; L.hardDrop(s); }
  else L.hardDrop(s);
}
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
    for (let r = 0; r < L.ROWS; r++) for (let c = 0; c < L.COLS; c++) {
      if (s.grid[r * L.COLS + c] || s.buildings.some(b => b.c === c && b.r === r)) continue;
      let sc = 0;
      for (const [nc, nr] of [[c-1,r],[c+1,r],[c,r-1],[c,r+1]]) {
        const cell = nc>=0&&nc<L.COLS&&nr>=0&&nr<L.ROWS ? s.grid[nr*L.COLS+nc] : null;
        if (cell && BUILDINGS[bid].adjTerrain && BUILDINGS[bid].adjTerrain[cell.t]) sc += Object.values(BUILDINGS[bid].adjTerrain[cell.t])[0];
        const nb = s.buildings.find(b => b.c === nc && b.r === nr);
        if (nb) sc += 1;
      }
      if (sc > bestScore) { bestScore = sc; bestCell = { c, r }; }
    }
    if (bestCell && L.playCard(s, cands[0].i, bestCell)) built = true;
    else break;
  }
}
function botPick(s, strat, needMil) {
  if (!s.offers) return;
  let bestI = -1, bestRank = 1e9;
  s.offers.forEach((cid, i) => {
    const card = CARDS[cid];
    let rank = card.type === 'building' ? strat.builds.indexOf(card.bid) : 50 + strat.research.length + i;
    if (needMil && card.type === 'building' && BUILDINGS[card.bid].unit) rank -= 100;
    if (rank < bestRank) { bestRank = rank; bestI = i; }
  });
  L.pickOffer(s, bestI);
}
function botResearch(s, strat) {
  for (const id of strat.research) if (L.canResearch(s, id)) { L.research(s, id); return; }
}
function botMarket(s, strat, reserve) {
  if (!strat.market) return;
  for (const k of ['food', 'wood', 'stone']) {
    const floor = reserve[k] || 0;
    while (s.res[k] >= 15 + floor && s.res.gold < 60) if (!L.tradeSell(s, k)) break;
  }
  if (s.res.gold >= L.MARKET.card_price + 15) L.marketBuyCard(s);
  for (const cid of ['c_market', 'c_bank', 'c_harbor', 'c_tavern']) {
    while ((s.upgrades[cid] || 0) < L.MARKET.upgrade_max && s.res.gold >= L.MARKET.upgrade_cost + 20) {
      if (!L.marketUpgradeCard(s, cid)) break;
    }
  }
}
function botActions(s) {
  for (let i = s.hand.length - 1; i >= 0; i--) {
    const cid = s.hand[i];
    if (cid === 'c_rush' || cid === 'c_bless') L.playCard(s, i);
  }
}
function runGame(faction, strat, seed, verbose) {
  const s = L.newState(faction, seed);
  const milCap = strat.military[seed % strat.military.length];
  let guard = 0, firstMil = -1;
  while (s.phase === 'play' && guard++ < 400) {
    if (s.offers) {
      const milBuilt = s.buildings.filter(b => BUILDINGS[b.bid].unit).length;
      botPick(s, strat, milBuilt < milCap);
      continue;
    }
    botActions(s);
    botBuild(s, strat, milCap);
    const milNow = s.buildings.filter(b => BUILDINGS[b.bid].unit).length;
    if (firstMil < 0 && milNow > 0) firstMil = s.turn;
    if (verbose) console.log(`  t${s.turn} wood=${s.res.wood} food=${s.res.food} gold=${s.res.gold} hand=[${s.hand.join(',')}] mil=${milNow} army=${JSON.stringify(s.army)} hp=${s.castleHp}`);
    botResearch(s, strat);
    const milBuilt2 = s.buildings.filter(b => BUILDINGS[b.bid].unit).length;
    const milDone = milBuilt2 >= milCap;
    botMarket(s, strat, milDone ? {} : { wood: 25, food: 15 });
    for (const t of Object.keys(L.UNITS||{})) for (let lvl = 1; lvl < 3; lvl++) while (L.mergeUnits(s, t, lvl)) {}
    if (s.phase !== 'play') break;
    botDrop(s);
  }
  return { s, firstMil };
}

const strat = STRATS.economy;
let falls = 0; const milTurns = {}; let noMil = 0;
for (let i = 0; i < 100; i++) {
  const faction = Object.keys(FACTIONS)[i % 3];
  const { s, firstMil } = runGame(faction, strat, 1000 + i * 7919, i < 3);
  if (s.result === 'siege') falls++;
  if (firstMil < 0) { noMil++; milTurns['none'] = (milTurns['none']||0)+1; }
  else milTurns[firstMil] = (milTurns[firstMil]||0)+1;
}
console.log('经济流陷落:', falls, '/100');
console.log('首座军事建筑回合分布:', JSON.stringify(milTurns), '从未建成:', noMil);
