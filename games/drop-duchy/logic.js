// logic.js — 方块公国纯逻辑引擎（可被测试直接 import，不碰 DOM）
import { COLS, ROWS, TARGET, MAX_TURNS, HAND_MAX, TERRAIN, TERRAIN_WEIGHTS, BUILDINGS, CARDS, RESEARCH, FACTIONS, SHAPES, SHAPE_KEYS, COMBOS, MARKET, UNITS, SIEGE, REGIONS, ROUTES, EVENTS, SHOP, BOSS, META_PERKS, LONG_QUESTS, ACHIEVEMENTS, UNLOCKS } from './data.js';

export { COLS, ROWS, TARGET, MAX_TURNS, TERRAIN, BUILDINGS, CARDS, RESEARCH, FACTIONS, COMBOS, MARKET, UNITS, SIEGE, REGIONS, ROUTES, EVENTS, SHOP, BOSS, META_PERKS, LONG_QUESTS, ACHIEVEMENTS, UNLOCKS };

export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function newState(factionId, seed = (Date.now() % 2147483647) + 1) {
  const f = FACTIONS[factionId];
  const s = {
    v: SAVE_CUR, faction: factionId, seed, rng: seed,
    turn: 1, grid: Array(ROWS * COLS).fill(null),
    res: { food: 0, wood: 0, gold: 0, stone: 0, pop: 0, ...f.start },
    pros: 0, score: 0,
    buildings: [], deck: [...f.deck], discard: [], hand: [], offers: null,
    research: [], questIdx: 0, acc: { food: 0, wood: 0, gold: 0, stone: 0, pop: 0 }, built: 0,
    cleared: 0, // 本局累计消除行数（阶段5跨局统计用）
    upgrades: {}, // 卡牌升级等级：{ cardId: 1..2 }
    metaPerks: [], // 本局生效的永久加成快照（阶段5，仅记录，加成数值已在开局应用）
    army: [],     // 军队：[{ t: 兵种, lvl: 等级, n: 数量 }]（阶段3军事）
    castleHp: SIEGE.castle_hp, // 城堡耐久，归零判负
    wave: 0,      // 已到来的敌军波数
    piece: null, rush: false, rushMul: 1, phase: 'play', result: null,
    region: 1,        // 当前区域（阶段4冒险地图，1-3）
    routeChoice: null, // 段末待选分支路线（路线id数组，选后清除）
    pendingEvent: null, // 待决事件（{id}，选后清除）
    terrainBias: null,  // 路线带来的地形偏向（下一区域生效）
    events: [], // 本回合事件，供 UI 播放动画/音效
  };
  shuffleDeck(s);
  spawnPiece(s);
  return s;
}

// ---------- RNG ----------
function rnd(s) { const r = mulberry32(s.rng); const v = r(); s.rng = (s.rng * 1664525 + 1013904223) % 2147483647; if (s.rng <= 0) s.rng += 2147483646; return v; }
function pick(s, arr) { return arr[Math.floor(rnd(s) * arr.length)]; }
function weighted(s, pairs) {
  let total = pairs.reduce((a, p) => a + p[1], 0), v = rnd(s) * total;
  for (const [k, w] of pairs) { v -= w; if (v < 0) return k; }
  return pairs[0][0];
}
function shuffleDeck(s) {
  for (let i = s.deck.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [s.deck[i], s.deck[j]] = [s.deck[j], s.deck[i]]; }
}

// ---------- 网格 ----------
export const idx = (c, r) => r * COLS + c;
export const cellAt = (s, c, r) => (c < 0 || c >= COLS || r < 0 || r >= ROWS) ? undefined : s.grid[idx(c, r)];
function neighbors(c, r) { return [[c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]]; }

// ---------- 方块 ----------
export function spawnPiece(s) {
  // 路线地形偏向：偏向地形权重+35，其余-10（下限5）
  let weights = TERRAIN_WEIGHTS;
  if (s.terrainBias) weights = TERRAIN_WEIGHTS.map(([t, w]) => [t, t === s.terrainBias ? w + 35 : Math.max(5, w - 10)]);
  const t = weighted(s, weights);
  const key = pick(s, SHAPE_KEYS);
  const cells = SHAPES[key].cells.map(([c, r]) => [c, r]);
  const maxC = Math.max(...cells.map(x => x[0]));
  const x = Math.floor(rnd(s) * (COLS - maxC));
  const piece = { t, key, cells: cells.map(([c, r]) => [c + x, r]) };
  if (collides(s, piece.cells)) { gameOver(s, 'full'); return false; }
  s.piece = piece;
  return true;
}
export function collides(s, cells) {
  return cells.some(([c, r]) => c < 0 || c >= COLS || r >= ROWS || (r >= 0 && s.grid[idx(c, r)]));
}
export function movePiece(s, dx) {
  if (!s.piece || s.phase !== 'play') return false;
  const cells = s.piece.cells.map(([c, r]) => [c + dx, r]);
  if (collides(s, cells)) return false;
  s.piece.cells = cells; return true;
}
export function rotatePiece(s) {
  if (!s.piece || s.phase !== 'play') return false;
  const cs = s.piece.cells;
  const minC = Math.min(...cs.map(x => x[0])), minR = Math.min(...cs.map(x => x[1]));
  const w = Math.max(...cs.map(x => x[0])) - minC + 1, h = Math.max(...cs.map(x => x[1])) - minR + 1;
  const rot = cs.map(([c, r]) => [minC + (h - 1 - (r - minR)), minR + (c - minC)]);
  if (collides(s, rot)) return false;
  s.piece.cells = rot; return true;
}
export function stepDown(s) {
  if (!s.piece || s.phase !== 'play') return 'none';
  const cells = s.piece.cells.map(([c, r]) => [c, r + 1]);
  if (collides(s, cells)) { landPiece(s); return 'landed'; }
  s.piece.cells = cells; return 'moved';
}
export function hardDrop(s) {
  if (!s.piece || s.phase !== 'play') return false;
  while (stepDown(s) === 'moved') { /* 落到底 */ }
  return true;
}
export function ghostRow(s) {
  if (!s.piece) return -1;
  let drop = 0;
  while (!collides(s, s.piece.cells.map(([c, r]) => [c, r + drop + 1]))) drop++;
  return drop;
}

// ---------- 落地与消除 ----------
function landPiece(s) {
  const ev = s.events;
  if (s.piece.cells.some(([, r]) => r < 0)) { gameOver(s, 'full'); return; } // 顶到天花板
  for (const [c, r] of s.piece.cells) s.grid[idx(c, r)] = { t: s.piece.t };
  s.piece = null;
  ev.push({ e: 'land' });
  clearRows(s);
  endTurn(s);
  if (s.phase === 'play' && !s.piece && !s.routeChoice && !s.pendingEvent) spawnPiece(s);
}
function clearRows(s) {
  const ev = s.events;
  let cleared = 0;
  const rows = []; // 阶段6：记录被消的行号（消行前位置），供 UI 播放消行动画
  // 自底向上扫描；每消一行，上方所有格子和建筑整体下移一行，再继续检查同一行（下移后可能又满）
  for (let r = ROWS - 1; r >= 0; r--) {
    while (r >= 0 && s.grid.slice(r * COLS, r * COLS + COLS).every(c => c)) {
      rows.push(r);
      for (let c = 0; c < COLS; c++) {
        const cell = s.grid[idx(c, r)];
        const resKey = TERRAIN[cell.t].res;
        gainRes(s, resKey, 1);
        addPros(s, s.research.includes('festival') ? 2 : 1); // 嘉年华：每格繁荣+1
        s.score += 2;
      }
      addPros(s, 5); // 整行消除额外+5繁荣
      // 上方行整体下移一行（含建筑坐标）
      // 注：建筑放在空格上（不占地形格），含建筑的行永远不满、不会被消；建筑只需坐标跟随下移
      for (let rr = r; rr > 0; rr--) {
        for (let c = 0; c < COLS; c++) s.grid[idx(c, rr)] = s.grid[idx(c, rr - 1)];
        for (const b of s.buildings) if (b.r === rr - 1) b.r = rr;
      }
      for (let c = 0; c < COLS; c++) s.grid[idx(c, 0)] = null;
      cleared++;
    }
  }
  if (cleared) {
    s.cleared = (s.cleared || 0) + cleared; // 阶段5：跨局累计消行统计
    ev.push({ e: 'clear', n: cleared, rows }); // 阶段6：rows 供消行动画定位（事件封顶12条，不膨胀存档）
  }
}

// ---------- 资源与繁荣 ----------
export function gainRes(s, key, n) { s.res[key] += n; s.acc[key] += n; }
export function addPros(s, n) {
  if (s.research.includes('crown')) n = Math.ceil(n * 1.25);
  s.pros += n; s.score += n * 10;
}
export function costOf(s, bid) {
  const base = BUILDINGS[bid].cost;
  if (!s.research.includes('cheap_build')) return { ...base };
  const out = {};
  for (const k in base) out[k] = Math.ceil(base[k] * 0.75);
  return out;
}
export function canAfford(s, cost) { return Object.entries(cost).every(([k, v]) => s.res[k] >= v); }
function pay(s, cost) { for (const k in cost) s.res[k] -= cost[k]; }

// ---------- 建筑产出 ----------
export function buildingOutput(s, b) {
  const def = BUILDINGS[b.bid], out = {};
  for (const k in def.prod) out[k] = (out[k] || 0) + def.prod[k];
  if (def.adjTerrain) for (const [c, r] of neighbors(b.c, b.r)) {
    const cell = cellAt(s, c, r);
    if (cell && def.adjTerrain[cell.t]) for (const k in def.adjTerrain[cell.t]) out[k] = (out[k] || 0) + def.adjTerrain[cell.t][k];
  }
  if (def.adjBuilding || def.adjBuildingType) for (const [c, r] of neighbors(b.c, b.r)) {
    const nb = s.buildings.find(x => x.c === c && x.r === r);
    if (!nb) continue;
    if (def.adjBuilding) for (const k in def.adjBuilding) out[k] = (out[k] || 0) + def.adjBuilding[k];
    if (def.adjBuildingType && def.adjBuildingType[nb.bid]) for (const k in def.adjBuildingType[nb.bid]) out[k] = (out[k] || 0) + def.adjBuildingType[nb.bid][k];
  }
  if (b.bid === 'farm' && s.research.includes('deep_farming')) out.food += 1;
  if (b.bid === 'sawmill' && s.research.includes('deep_wood')) out.wood += 1;
  if (b.bid === 'market' && s.research.includes('minting')) out.gold += 1;
  if (b.bid === 'quarry' && s.research.includes('masonry')) out.stone += 1;
  if (b.bid === 'cottage' && s.research.includes('urbanization')) out.pop += 1;
  const lvl = b.lvl || 0; // 卡牌升级：每级所有产出+1
  if (lvl > 0) for (const k in out) out[k] += lvl;
  const mul = s.rush ? (s.rushMul || 2) : 1;
  if (mul > 1) for (const k in out) out[k] *= mul;
  return out;
}

// 手牌上限：档案馆研究后+1
export function handMax(s) { return HAND_MAX + (s.research.includes('archive') ? 1 : 0); }

// ---------- 回合推进 ----------
function production(s) {
  const ev = s.events;
  let total = 0;
  for (const b of s.buildings) {
    const out = buildingOutput(s, b);
    for (const k in out) { gainRes(s, k, out[k]); s.score += out[k]; total += out[k]; }
    if (BUILDINGS[b.bid].unit) addUnit(s, BUILDINGS[b.bid].unit, 1); // 军事建筑每回合招募
  }
  if (total >= 8) addPros(s, Math.floor(total / 8)); // 产出折算繁荣：每8资源+1
  if (s.buildings.length) ev.push({ e: 'produce', n: s.buildings.length });
}
function questCheck(s) {
  const f = FACTIONS[s.faction];
  while (s.questIdx < f.quests.length) {
    const q = f.quests[s.questIdx];
    if (!questDone(s, q)) break;
    const ev = s.events;
    for (const k in (q.reward || {})) {
      if (k === 'card') { s.deck.push(q.reward.card); shuffleDeck(s); }
      else gainRes(s, k, q.reward[k]);
    }
    if (q.rwPros) addPros(s, q.rwPros);
    ev.push({ e: 'quest', name: q.name });
    s.questIdx++;
  }
}
function questDone(s, q) {
  switch (q.type) {
    case 'acc_food': return s.acc.food >= q.target;
    case 'acc_wood': return s.acc.wood >= q.target;
    case 'acc_gold': return s.acc.gold >= q.target;
    case 'count_b': return s.buildings.length >= q.target;
    case 'built': return s.built >= q.target;
    case 'count_food_b': return s.buildings.filter(b => { const p = BUILDINGS[b.bid].prod; return p && p.food; }).length >= q.target;
    case 'count_mil': return s.buildings.filter(b => BUILDINGS[b.bid].unit).length >= q.target; // 阶段5新任务类型
    case 'army_n': return s.army.reduce((a, g) => a + (g.n || 0), 0) >= q.target; // 阶段5新任务类型
    case 'pros': return s.pros >= q.target;
    default: return false;
  }
}
export function endTurn(s) {
  if (s.events.length > 12) s.events.splice(0, s.events.length - 12); // 事件封顶，防存档膨胀
  production(s);
  s.rush = false; s.rushMul = 1;
  questCheck(s);
  if (s.turn % SIEGE.interval === 0) { siege(s); if (s.phase !== 'play') return; } // 每4回合敌军进攻
  if (s.turn >= MAX_TURNS) { bossBattle(s); return; } // 第24回合段末：最终Boss战
  if (isRegionEnd(s.turn)) { // 段末（第8/16回合）：繁荣达标提前获胜，否则选分支路线
    if (s.pros >= REGIONS.early_pros) { gameOver(s, 'win'); return; }
    offerRoutes(s);
    s.turn++;
    return;
  }
  if (s.turn % 3 === 0) drawOffers(s); // 每完整3回合（第3/6/9…次落块结算后）发牌
  s.turn++;
}
// 区域段末：每 turnsPerSegment 回合（第8/16回合；第24回合由 Boss 战收尾）
export function isRegionEnd(turn) {
  return turn % REGIONS.turnsPerSegment === 0 && turn < MAX_TURNS;
}
function gameOver(s, result) {
  s.phase = 'over'; s.result = result; s.piece = null; s.offers = null;
  s.score += Object.values(s.res).reduce((a, b) => a + b, 0);
}

// ---------- 牌 ----------
function drawOffers(s) {
  if (!s.deck.length) { s.deck = s.discard; s.discard = []; shuffleDeck(s); }
  s.offers = s.deck.splice(0, Math.min(3, s.deck.length));
}
export function pickOffer(s, i) {
  if (!s.offers || s.phase !== 'play') return false;
  const card = s.offers[i];
  if (!card) return false;
  if (s.hand.length < handMax(s)) s.hand.push(card);
  else s.discard.push(card); // 手牌满则进弃牌堆
  s.offers.forEach((c, j) => { if (j !== i) s.discard.push(c); }); // 未选的回弃牌堆
  s.offers = null;
  return true;
}
export function skipOffers(s) { if (s.offers) { s.discard.push(...s.offers); s.offers = null; } }

export function playCard(s, handIdx, target) {
  if (s.phase !== 'play') return false;
  const cardId = s.hand[handIdx];
  const card = CARDS[cardId];
  if (!card) return false;
  const ev = s.events;
  const upg = s.upgrades[cardId] || 0;
  if (card.type === 'building') {
    const bid = card.bid;
    const cost = costOf(s, bid);
    if (!target || !canAfford(s, cost)) return false;
    const { c, r } = target;
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS || s.grid[idx(c, r)] || s.buildings.some(b => b.c === c && b.r === r)) return false;
    pay(s, cost);
    s.buildings.push({ bid, c, r, lvl: upg });
    addPros(s, BUILDINGS[bid].pros);
    if (BUILDINGS[bid].onBuild) for (const k in BUILDINGS[bid].onBuild) gainRes(s, k, BUILDINGS[bid].onBuild[k]); // 建成即得资源（拍卖行）
    if (BUILDINGS[bid].onBuildRepair) s.castleHp = Math.min(SIEGE.castle_hp, s.castleHp + BUILDINGS[bid].onBuildRepair); // 建成即修堡（工兵营）
    if (s.research.includes('engineering')) addPros(s, 2); // 工程学：每座建筑建成额外+2繁荣
    // 建筑组合：与相邻建筑成对触发额外繁荣
    for (const [nc, nr] of neighbors(c, r)) {
      const nb = s.buildings.find(x => x.c === nc && x.r === nr);
      if (!nb) continue;
      const combo = COMBOS.find(m => (m.a === bid && m.b === nb.bid) || (m.a === nb.bid && m.b === bid));
      if (combo) { addPros(s, combo.pros); ev.push({ e: 'combo', name: combo.name }); }
    }
    s.built++;
    s.hand.splice(handIdx, 1);
    s.discard.push(cardId);
    ev.push({ e: 'build', bid });
    questCheck(s);
    return true;
  }
  // 行动牌（升级后效果增强）
  if (cardId === 'c_swap') { if (!s.piece) return false; spawnPiece(s); if (upg) addPros(s, 1); }
  else if (cardId === 'c_morph') { if (!s.piece) return false; s.piece.t = 'grass'; if (upg) addPros(s, 2); }
  else if (cardId === 'c_ore') { if (!s.piece) return false; s.piece.t = 'ore'; if (upg) addPros(s, 2); }
  else if (cardId === 'c_rush') { s.rush = true; s.rushMul = upg ? 3 : 2; }
  else if (cardId === 'c_bless') { addPros(s, upg ? 8 : 5); }
  else if (cardId === 'c_demolish') {
    if (!target) return false;
    const { c, r } = target;
    const cell = cellAt(s, c, r);
    if (!cell || s.buildings.some(b => b.c === c && b.r === r)) return false;
    s.grid[idx(c, r)] = null;
    gainRes(s, TERRAIN[cell.t].res, upg ? 2 : 1);
  } else if (cardId === 'c_remodel') {
    if (!target) return false;
    const cell = cellAt(s, target.c, target.r);
    if (!cell || s.buildings.some(b => b.c === target.c && b.r === target.r)) return false;
    const others = Object.keys(TERRAIN).filter(t => t !== cell.t);
    s.grid[idx(target.c, target.r)] = { t: pick(s, others) };
  } else return false;
  s.hand.splice(handIdx, 1);
  s.discard.push(cardId);
  ev.push({ e: 'action', card: cardId });
  return true;
}

// ---------- 市场 ----------
export function tradeSell(s, key) {
  if (s.phase !== 'play' || key === 'gold' || key === 'pop') return false;
  if (s.res[key] === undefined || s.res[key] < MARKET.sell_n) return false;
  s.res[key] -= MARKET.sell_n;
  // 驿站：市场卖出汇率永久+1（阶段5商邦专属）
  const post = s.buildings.some(b => b.bid === 'tradepost') ? 1 : 0;
  const gain = s.research.includes('trade_routes') ? MARKET.sell_gain_trade : MARKET.sell_gain;
  gainRes(s, 'gold', gain + post);
  s.events.push({ e: 'market' });
  return true;
}
export function tradeBuy(s, key) {
  if (s.phase !== 'play' || key === 'gold' || key === 'pop') return false;
  if (s.res[key] === undefined || s.res.gold < MARKET.buy_cost) return false;
  s.res.gold -= MARKET.buy_cost;
  gainRes(s, key, MARKET.buy_n);
  s.events.push({ e: 'market' });
  return true;
}
export function marketBuyCard(s) {
  if (s.phase !== 'play' || s.res.gold < MARKET.card_price) return false;
  s.res.gold -= MARKET.card_price;
  const cid = pick(s, Object.keys(CARDS));
  if (s.hand.length < handMax(s)) s.hand.push(cid); else s.discard.push(cid);
  s.events.push({ e: 'market', card: cid });
  return true;
}
export function marketSellCard(s, deckIdx) {
  if (s.phase !== 'play' || !Number.isInteger(deckIdx) || deckIdx < 0 || deckIdx >= s.deck.length) return false;
  s.res.gold += MARKET.sell_card;
  s.deck.splice(deckIdx, 1);
  s.events.push({ e: 'market' });
  return true;
}
export function marketUpgradeCard(s, cardId) {
  if (s.phase !== 'play' || !CARDS[cardId]) return false;
  const cur = s.upgrades[cardId] || 0;
  if (cur >= MARKET.upgrade_max || s.res.gold < MARKET.upgrade_cost) return false;
  s.res.gold -= MARKET.upgrade_cost;
  s.upgrades[cardId] = cur + 1;
  s.events.push({ e: 'market', card: cardId });
  return true;
}

// ---------- 研究 ----------
export function canResearch(s, id) {
  const r = RESEARCH[id];
  return s.phase === 'play' && !s.research.includes(id) && r.req.every(q => s.research.includes(q)) && canAfford(s, r.cost);
}
export function research(s, id) {
  if (!canResearch(s, id)) return false;
  pay(s, RESEARCH[id].cost);
  s.research.push(id);
  if (RESEARCH[id].effect === 'add_morph') { s.deck.push('c_morph', 'c_morph'); shuffleDeck(s); }
  s.events.push({ e: 'research', id });
  return true;
}

// ---------- 军队与战斗（阶段3军事） ----------
// 单位战力倍率：等级超线性增长，保证合并严格不亏（L1×1 / L2×3.2 / L3×7）
export function unitMul(lvl) { return lvl * (1 + 0.6 * (lvl - 1)); }
// 军队总战力：Σ 数量×攻击×等级倍率×克制倍率（克敌1.5 / 被克0.75 / 平1）
export function armyPower(army, enemyTypes) {
  let p = 0;
  for (const g of army) {
    if (!g.n) continue;
    const u = UNITS[g.t];
    let mult = 1;
    if (enemyTypes && enemyTypes.length) {
      if (enemyTypes.includes(u.beats)) mult = 1.5;
      else if (enemyTypes.some(t => UNITS[t] && UNITS[t].beats === g.t)) mult = 0.75;
    }
    p += g.n * u.atk * unitMul(g.lvl) * mult;
  }
  return p;
}
export function addUnit(s, t, n = 1, lvl = 1) {
  if (!UNITS[t]) return false;
  const g = s.army.find(x => x.t === t && x.lvl === lvl);
  if (g) g.n += n; else s.army.push({ t, lvl, n });
  return true;
}
// 合并：同兵种同等级 2 名 → 1 名高一级（上限 SIEGE.max_lvl）
export function mergeUnits(s, t, lvl) {
  if (s.phase !== 'play' || !UNITS[t]) return false;
  if (lvl < 1 || lvl >= SIEGE.max_lvl) return false;
  const g = s.army.find(x => x.t === t && x.lvl === lvl);
  if (!g || g.n < 2) return false;
  g.n -= 2;
  if (!g.n) s.army.splice(s.army.indexOf(g), 1);
  addUnit(s, t, 1, lvl + 1);
  s.events.push({ e: 'merge', t, lvl: lvl + 1 });
  return true;
}
// 敌军波次：规模随回合增长（第4回合1名 → 第24回合4名），兵种按 RNG 随机
function makeWave(s) {
  const n = Math.min(5, 1 + Math.floor(s.turn / 8));
  const types = Object.keys(UNITS);
  const groups = {};
  for (let i = 0; i < n; i++) { const t = pick(s, types); groups[t] = (groups[t] || 0) + 1; }
  return Object.entries(groups).map(([t, n]) => ({ t, lvl: 1, n }));
}
// 敌军进攻：双方按克制结算战力；胜得奖励，败扣城堡耐久并折损半数军队；耐久归零整局失败
function siege(s) {
  const ev = s.events;
  s.wave++;
  const enemy = makeWave(s);
  const etypes = enemy.map(g => g.t);
  const ptypes = [...new Set(s.army.filter(g => g.n > 0).map(g => g.t))];
  const pPow = armyPower(s.army, etypes);
  const ePow = armyPower(enemy, ptypes);
  if (pPow >= ePow) {
    gainRes(s, 'gold', SIEGE.win_gold);
    addPros(s, SIEGE.win_pros);
    ev.push({ e: 'siege', win: true, wave: s.wave, pPow, ePow });
  } else {
    const dmg = Math.ceil(ePow - pPow);
    s.castleHp -= dmg;
    for (const g of s.army) g.n -= Math.ceil(g.n / 2); // 战败折损半数（向上取整）
    s.army = s.army.filter(g => g.n > 0);
    ev.push({ e: 'siege', win: false, dmg, wave: s.wave, pPow, ePow });
    if (s.castleHp <= 0) { gameOver(s, 'siege'); return; }
  }
}

// ---------- 冒险地图（阶段4）：分支路线 / 事件 / 商店 / 伏击 / Boss ----------
// 段末发牌：从路线池随机抽 3 条不重复路线供选择
function offerRoutes(s) {
  const pool = Object.keys(ROUTES);
  const chosen = [];
  while (chosen.length < 3 && pool.length) {
    const i = Math.floor(rnd(s) * pool.length);
    chosen.push(pool.splice(i, 1)[0]);
  }
  s.routeChoice = chosen;
  s.events.push({ e: 'routes' });
}
// 选路线：应用赠送/修堡/地形偏向，按遭遇类型进入事件/商店/伏击
export function chooseRoute(s, i) {
  if (s.phase !== 'play' || !Array.isArray(s.routeChoice) || !s.routeChoice[i]) return false;
  const route = ROUTES[s.routeChoice[i]];
  s.routeChoice = null;
  const ev = s.events;
  ev.push({ e: 'route', id: s.routeChoice });
  if (route.grant) for (const k in route.grant) gainRes(s, k, route.grant[k]);
  if (route.repair) s.castleHp = Math.min(SIEGE.castle_hp, s.castleHp + route.repair);
  if (route.terrainBias) s.terrainBias = route.terrainBias;
  if (route.encounter === 'event') {
    const evt = pick(s, EVENTS);
    s.pendingEvent = { id: evt.id };
    ev.push({ e: 'event', id: evt.id });
  } else if (route.encounter === 'ambush') {
    ambush(s, route.reward);
  }
  questCheck(s);
  if (s.phase === 'play' && !s.piece && !s.routeChoice && !s.pendingEvent) spawnPiece(s);
  return true;
}
// 事件抉择：支付费用获得收益（random 选项随机取一）；付不起的选择被拒
export function resolveEvent(s, optIdx) {
  if (s.phase !== 'play' || !s.pendingEvent) return false;
  const evt = EVENTS.find(e => e.id === s.pendingEvent.id);
  if (!evt || !evt.options[optIdx]) return false;
  const opt = evt.options[optIdx];
  if (opt.cost && !canAfford(s, opt.cost)) return false;
  s.pendingEvent = null;
  const ev = s.events;
  if (opt.cost) pay(s, opt.cost);
  let text = '';
  if (opt.random) { const out = pick(s, opt.random); text = out.text || ''; if (out.gain) for (const k in out.gain) {
    if (k === 'pros') addPros(s, out.gain[k]);
    else gainRes(s, k, out.gain[k]);
  } }
  if (opt.gain) for (const k in opt.gain) {
    if (k === 'pros') addPros(s, opt.gain[k]);
    else gainRes(s, k, opt.gain[k]);
  }
  if (opt.unit) addUnit(s, opt.unit[0], opt.unit[1]);
  ev.push({ e: 'event_done', id: evt.id, opt: optIdx, text });
  questCheck(s);
  if (s.phase === 'play' && !s.piece && !s.routeChoice && !s.pendingEvent) spawnPiece(s);
  return true;
}
// ---------- 商店（商会镇路线） ----------
export function shopBuyCard(s) {
  if (s.phase !== 'play' || s.res.gold < SHOP.card_price) return false;
  s.res.gold -= SHOP.card_price;
  const cid = pick(s, Object.keys(CARDS));
  if (s.hand.length < handMax(s)) s.hand.push(cid); else s.discard.push(cid);
  s.events.push({ e: 'shop', card: cid });
  return true;
}
export function shopRecruit(s) {
  if (s.phase !== 'play' || s.res.gold < SHOP.unit_cost) return false;
  s.res.gold -= SHOP.unit_cost;
  const types = Object.keys(UNITS);
  for (let i = 0; i < SHOP.unit_n; i++) addUnit(s, pick(s, types), 1);
  s.events.push({ e: 'shop', unit: SHOP.unit_n });
  return true;
}
export function shopRepair(s) {
  if (s.phase !== 'play' || s.res.gold < SHOP.repair_cost) return false;
  if (s.castleHp >= SIEGE.castle_hp) return false;
  s.res.gold -= SHOP.repair_cost;
  s.castleHp = Math.min(SIEGE.castle_hp, s.castleHp + SHOP.repair_n);
  s.events.push({ e: 'shop', repair: SHOP.repair_n });
  return true;
}
export function shopBuyRes(s, key) {
  if (s.phase !== 'play' || key === 'gold' || key === 'pop') return false;
  if (s.res[key] === undefined || s.res.gold < SHOP.res_cost) return false;
  s.res.gold -= SHOP.res_cost;
  gainRes(s, key, SHOP.res_n);
  s.events.push({ e: 'shop' });
  return true;
}
// 伏击战（险峻关路线）：敌军规模介于普通波与Boss之间；复用攻城结算
function ambush(s, reward) {
  const ev = s.events;
  const n = 2 + s.region; // 区域1:3名 / 区域2:4名
  const types = Object.keys(UNITS);
  const groups = {};
  for (let i = 0; i < n; i++) { const t = pick(s, types); groups[t] = (groups[t] || 0) + 1; }
  const enemy = Object.entries(groups).map(([t, n2]) => ({ t, lvl: 1, n: n2 }));
  const etypes = enemy.map(g => g.t);
  const ptypes = [...new Set(s.army.filter(g => g.n > 0).map(g => g.t))];
  const pPow = armyPower(s.army, etypes);
  const ePow = armyPower(enemy, ptypes);
  if (pPow >= ePow) {
    if (reward) { if (reward.gold) gainRes(s, 'gold', reward.gold); if (reward.pros) addPros(s, reward.pros); }
    ev.push({ e: 'ambush', win: true, pPow, ePow });
  } else {
    const dmg = Math.ceil(ePow - pPow);
    s.castleHp -= dmg;
    for (const g of s.army) g.n -= Math.ceil(g.n / 2);
    s.army = s.army.filter(g => g.n > 0);
    ev.push({ e: 'ambush', win: false, dmg, pPow, ePow });
    if (s.castleHp <= 0) gameOver(s, 'siege');
  }
}
// 最终Boss战（第24回合段末）：打赢=通关（boss_win）；败则扣城堡耐久，存活按繁荣给普通结局
function bossBattle(s) {
  const ev = s.events;
  // Boss：随机2种兵种各2/1名3级兵（精锐亲兵，军事成型的队伍可以战胜）
  const types = Object.keys(UNITS);
  const a = pick(s, types);
  let b = pick(s, types); if (b === a) b = null;
  const boss = [{ t: a, lvl: 3, n: 2 }];
  if (b) boss.push({ t: b, lvl: 3, n: 1 });
  const etypes = boss.map(g => g.t);
  const ptypes = [...new Set(s.army.filter(g => g.n > 0).map(g => g.t))];
  const pPow = armyPower(s.army, etypes);
  const ePow = armyPower(boss, ptypes);
  if (pPow >= ePow) {
    gainRes(s, 'gold', BOSS.win_gold);
    addPros(s, BOSS.win_pros);
    ev.push({ e: 'boss', win: true, pPow, ePow });
    gameOver(s, 'boss_win');
  } else {
    const dmg = Math.ceil(ePow - pPow);
    s.castleHp -= dmg;
    for (const g of s.army) g.n -= Math.ceil(g.n / 2);
    s.army = s.army.filter(g => g.n > 0);
    ev.push({ e: 'boss', win: false, dmg, pPow, ePow });
    if (s.castleHp <= 0) gameOver(s, 'siege');
    else gameOver(s, s.pros >= TARGET ? 'win' : 'time');
  }
}

// ---------- 存档 ----------
export const SAVE_KEY = 'dd_save_v1', BEST_KEY = 'dd_best_v1', META_KEY = 'dd_meta_v1';
export const SAVE_CUR = 2; // 对局存档当前版本（阶段5起，随破坏性结构变更递增）
// 版本分支迁移：MIGRATIONS[k] 把 v=k 的档迁到 k+1；每步 try/catch，失败返回 null（宁可当无档也不吞档）
export const MIGRATIONS = {
  1: s => { // 阶段1-4旧档字段补默认值（原 v===1 硬校验分支整体迁入）
    s.upgrades = s.upgrades || {};
    if (!s.res.pop) s.res.pop = 0;
    s.army = Array.isArray(s.army) ? s.army : [];
    if (typeof s.castleHp !== 'number') s.castleHp = SIEGE.castle_hp;
    if (!s.wave) s.wave = 0;
    if (!Number.isInteger(s.region)) s.region = Math.min(REGIONS.segments, 1 + Math.floor(((s.turn || 1) - 1) / REGIONS.turnsPerSegment));
    if (!Array.isArray(s.routeChoice)) s.routeChoice = null;
    if (typeof s.pendingEvent !== 'object' || s.pendingEvent === null) s.pendingEvent = null;
    if (typeof s.terrainBias !== 'string') s.terrainBias = null;
    // 阶段5新增字段（v1→v2 迁移补默认值）
    if (!Number.isInteger(s.cleared)) s.cleared = 0;
    if (!Array.isArray(s.metaPerks)) s.metaPerks = [];
    return s;
  },
  2: s => { // v2→v3 迁移占位：阶段5字段在 MIGRATIONS[1] 已补齐，后续版本变更在此追加
    return s;
  },
};
export function serialize(s) { return JSON.stringify(s); }
export function deserialize(str) {
  try {
    let s = JSON.parse(str);
    if (!s || typeof s.v !== 'number' || s.v < 1 || s.v > SAVE_CUR) return null;
    while (s.v < SAVE_CUR) {
      try { s = MIGRATIONS[s.v](s); } catch (e) { return null; }
      if (!s) return null;
      s.v++;
    }
    if (!FACTIONS[s.faction] || !Array.isArray(s.grid) || s.grid.length !== ROWS * COLS) return null;
    return s;
  } catch (e) { /* 坏档当无档 */ }
  return null;
}

// ---------- 局外成长（阶段5）：跨局存档 dd_meta_v1，只在结算/解锁变更时写 ----------
export function defaultMeta() {
  return {
    v: 1, perks: {}, currency: 0, unlocked: [], achievements: [], longDone: [],
    stats: { runs: 0, wins: 0, bossWins: 0, bestScore: 0, lines: 0, built: 0, gold: 0, quests: 0, fw: { agrarian: 0, mercantile: 0, guild: 0 } },
  };
}
// 解析跨局存档：坏档/异版本返回 null（按无档处理，绝不抛异常）
export function parseMeta(str) {
  try {
    const m = JSON.parse(str);
    if (!m || m.v !== 1) return null;
    const d = defaultMeta();
    return {
      ...d, ...m,
      perks: (m.perks && typeof m.perks === 'object' && !Array.isArray(m.perks)) ? m.perks : {},
      unlocked: Array.isArray(m.unlocked) ? m.unlocked.filter(u => UNLOCKS[u]) : [],
      achievements: Array.isArray(m.achievements) ? m.achievements : [],
      longDone: Array.isArray(m.longDone) ? m.longDone : [],
      stats: { ...d.stats, ...(m.stats && typeof m.stats === 'object' ? m.stats : {}), fw: { ...d.stats.fw, ...((m.stats && m.stats.fw) || {}) } },
    };
  } catch (e) { return null; }
}
// 开局应用跨局加成：永久加成 + 已解锁阵营卡进开局牌库
export function applyMeta(s, meta) {
  if (!meta) return s;
  s.metaPerks = Object.keys(meta.perks || {}).filter(id => (meta.perks[id] || 0) > 0 && META_PERKS[id]);
  for (const id of s.metaPerks) {
    const p = META_PERKS[id], lvl = meta.perks[id];
    if (p.per) for (const k in p.per) s.res[k] += p.per[k] * lvl;
    if (p.perPros) addPros(s, p.perPros * lvl);
  }
  for (const uid of meta.unlocked || []) {
    const u = UNLOCKS[uid];
    if (u && u.faction === s.faction && CARDS['c_' + uid]) s.deck.push('c_' + uid);
  }
  shuffleDeck(s);
  return s;
}
// 议事厅购买永久加成（解锁变更，调用方负责写回 localStorage）
export function buyPerk(meta, id) {
  const p = META_PERKS[id];
  if (!p || !meta) return false;
  const lvl = meta.perks[id] || 0;
  if (lvl >= p.max) return false;
  const cost = p.cost[lvl];
  if ((meta.currency || 0) < cost) return false;
  meta.currency -= cost;
  meta.perks[id] = lvl + 1;
  return true;
}
// 解锁条件判定（跨局累计口径，见 UNLOCKS.cond）
export function unlockReady(meta, uid) {
  const u = UNLOCKS[uid];
  if (!u) return false;
  const st = meta.stats || {};
  switch (u.cond) {
    case 'lines40': return (st.lines || 0) >= 40;
    case 'gold200': return (st.gold || 0) >= 200;
    case 'built15': return (st.built || 0) >= 15;
    case 'fw1': return ((st.fw || {})[u.faction] || 0) >= 1;
    default: return false;
  }
}
function achCheck(id, s, meta) {
  const armyN = s.army.reduce((a, g) => a + (g.n || 0), 0);
  switch (id) {
    case 'a_firstwin': return s.result === 'win' || s.result === 'boss_win';
    case 'a_boss': return s.result === 'boss_win';
    case 'a_lines10': return (s.cleared || 0) >= 10;
    case 'a_build8': return s.built >= 8;
    case 'a_pros120': return s.pros >= 120;
    case 'a_score800': return s.score >= 800;
    case 'a_army10': return armyN >= 10;
    case 'a_allflags': return Object.values(meta.stats.fw).every(v => v >= 1);
    default: return false;
  }
}
// 结算入册：更新跨局统计、发勋章、判定成就/长期任务/卡牌解锁；返回汇报供结算画面展示
export function settleRun(s, meta) {
  const rep = { medals: 0, newUnlocks: [], newAchievements: [], longDone: [] };
  const st = meta.stats;
  st.runs++;
  const win = s.result === 'win' || s.result === 'boss_win';
  if (win) { st.wins++; st.fw[s.faction] = (st.fw[s.faction] || 0) + 1; }
  if (s.result === 'boss_win') st.bossWins++;
  st.lines += s.cleared || 0;
  st.built += s.built || 0;
  st.gold += s.acc ? (s.acc.gold || 0) : 0;
  st.quests += s.questIdx || 0;
  if (s.score > st.bestScore) st.bestScore = s.score;
  // 勋章：得分折算 + 胜局奖励
  rep.medals += Math.max(1, Math.floor(s.score / 150) + (win ? 8 : 0) + (s.result === 'boss_win' ? 15 : 0));
  // 成就（一次性）
  for (const a of ACHIEVEMENTS) {
    if (meta.achievements.includes(a.id)) continue;
    if (achCheck(a.id, s, meta)) { meta.achievements.push(a.id); rep.newAchievements.push(a.id); rep.medals += a.medals; }
  }
  // 长期任务（跨局累计，一次性发放）
  for (const q of LONG_QUESTS) {
    if (meta.longDone.includes(q.id)) continue;
    if ((st[q.stat] || 0) >= q.target) { meta.longDone.push(q.id); rep.longDone.push(q.id); rep.medals += q.medals; }
  }
  // 卡牌解锁：仅结算本阵营的条件
  for (const [uid, u] of Object.entries(UNLOCKS)) {
    if (meta.unlocked.includes(uid) || u.faction !== s.faction) continue;
    if (unlockReady(meta, uid)) { meta.unlocked.push(uid); rep.newUnlocks.push(uid); }
  }
  meta.currency += rep.medals;
  return rep;
}
