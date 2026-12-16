// main.js — 弹球英雄：渲染 + 输入 + 音效 + 联机（逻辑在 logic.js）
import {
  COLS, ROWS, START_LIFE, START_GOLD, START_BALLS, MAX_BALLS, GACHA_COST, PENDING_MAX,
  MAX_STAR, BLOCK_COOLDOWN, WAVES_TOTAL, BLOCK_TYPES, RARITY_NAMES, RARITY_COLORS, RARITY_TIERS,
  createRng, isBossWave, waveMonsterHp, waveSpawnList, monsterSpeed, killGold, waveClearBonus, sellValue,
  rollGacha, stepBall, launchBall, canMerge, mergeResult, tickMonsterEffects, fireBlock,
  BALL_SPEED, auraOpts,
  classCounts, synergyOpts, offerUpgrades, UPGRADE_POOL,
  SP_MAX, SP_PER_FIRE, SKILLS, skillBoltDamage,
  FRAG_UNLOCK_COST, FRAG_NAMES, fragTierForWave, fragTierOfCard,
  bossPhase, BOSS_ENRAGE_SPEED,
  validateMap, stepPathMonster, pathSpawnList, playerZones, routeFor, chooseBotTowerType, chooseBotMergePair,
} from './logic.js?v=20261214a';
// P1 深度玩法层符号同样定义在 logic.js（2026-12-06 补：此前误从 enemy.js 导入导致模块加载失败）
import {
  RELICS, offerRelics, LUCKY_MULT, rollLuckyCells,
  AFFIXES, evolveOptions, MAP_EVENTS, rollMapEvent, MERCHANT_COST, mergeBonus,
  COOP_BOSS_HP_MULT, COOP_BOSS_GOLD, simulateGacha, ddMult, DD_RANGE, CLASSES,
} from './logic.js?v=20261214a';
import {
  ENEMY_TYPES, ENEMY_LIST, ELITE_AFFIXES, BATTLE_EVENTS, BOSSES, COMBOS, BOSS_LIST, EVENT_LIST, COMBO_LIST,
  buildWave, previewWave, bossForWave, tickEnemies, enemyDamage, enemyOnHit,
  onEnemyDeath, applyBattleEvent, deckTraits, loadCodex, saveCodex, threatStars,
} from './enemy.js?v=20261212a';

// ---------- 常量 ----------
const SAVE_KEY = 'bhero_save_v1';
const DECK_KEY = 'bhero_deck_v1';
const DECK_SIZE = 5;          // 五球阵容：出战球球数量（2026-12-06 P0）
const INVADE_EVERY = 8;       // 1V1：每击杀8只向对手送去一只增援怪
const GACHA_COST_MIN = 15;    // 讨价还价升级的抽卡费下限

// ---------- DOM ----------
const $ = id => document.getElementById(id);
const canvas = $('field'), ctx = canvas.getContext('2d');
const hud = { life: $('hudLife'), gold: $('hudGold'), sp: $('hudSp'), wave: $('hudWave'), balls: $('hudBalls'), opp: $('hudOpp') };
const bottomBar = $('bottomBar'), pendingBar = $('pendingBar');
const menuEl = $('menu'), resultEl = $('result'), toastEl = $('toast');

// ---------- 全局状态 ----------
const G = {
  screen: 'menu',
  life: START_LIFE, lifeMax: START_LIFE, gold: START_GOLD, wave: 0,
  blocks: [], balls: [], monsters: [], parts: [], fx: [], trails: [],
  pending: [], sel: null, // sel: {kind:'block'|'pending', ref}
  waveQueue: [], spawnT: 0, waveActive: false, interT: 0,
  kills: 0, dmgDealt: {}, topBlock: null,
  save: { bestWave: 0, wins: 0, kills: 0 },
  muted: localStorage.getItem('bhero_mute') === '1',
  rng: createRng(Date.now() & 0xffffffff),
  // 2026-12-06 P0：SP经济 / 局内升级 / 五球阵容
  sp: 0,
  buffs: { dmg: 0, cd: 0, speed: 0, life: 0, gacha: 0, sp: 0 },
  upgradeOffer: null, // 三选一进行中：[升级定义×3]
  deck: loadDeck(),
  frags: loadFrags(), unlocked: loadUnlocked(),
  invadeKills: 0,
  // 2026-12-06 P1：遗物/幸运格/分支进化/事件/无尽
  relics: [], relicOffer: null, featherUsed: false, vampCount: 0,
  luckyCells: [], evoChoice: null, mergeCount: 0,
  surgeNext: false, surgeActive: false, frenzyNext: false, endless: false,
  mp: freshMp(),
  time: 0, reposT: 0,
  cmap: null, // 自定义地图（编辑器导入）：{cols,rows,path,towerCells,name}
  // 2026-12-06 敌军战术生态（OVERNIGHT-002）
  waveSeed: 0, waveEvents: [], fogT: 0, chillT: 0,
  codex: loadCodex(),
  wavePreview: null,
};

// ---------- 五球阵容（2026-12-06 P0） ----------
function loadDeck() {
  try {
    const d = JSON.parse(localStorage.getItem(DECK_KEY));
    if (Array.isArray(d) && d.length === DECK_SIZE && d.every(t => BLOCK_TYPES[t])) return d;
  } catch (e) {}
  return ['archer', 'cannon', 'ice', 'poison', 'frost'];
}
function writeDeck() { try { localStorage.setItem(DECK_KEY, JSON.stringify(G.deck)); } catch (e) {} }

// ---------- 卡牌碎片与图鉴（2026-12-14 用户定）：合作模式通关掉碎片，解锁卡牌图片 ----------
const FRAG_KEY = 'bhero_frags_v1', UNLOCK_KEY = 'bhero_unlock_v1';
function loadFrags() {
  try {
    const f = JSON.parse(localStorage.getItem(FRAG_KEY));
    if (f && typeof f === 'object') return { white: f.white || 0, blue: f.blue || 0, purple: f.purple || 0 };
  } catch (e) {}
  return { white: 0, blue: 0, purple: 0 };
}
function writeFrags() { try { localStorage.setItem(FRAG_KEY, JSON.stringify(G.frags)); } catch (e) {} }
// 前四卡默认解锁（2026-12-14 用户要求：弓手/炮手/冰法/毒师默认白卡解锁状态，无需碎片）
const DEFAULT_UNLOCKED = ['archer', 'cannon', 'ice', 'poison', 'slingshot'];
function loadUnlocked() {
  try {
    const u = JSON.parse(localStorage.getItem(UNLOCK_KEY));
    if (Array.isArray(u)) return u.filter(t => BLOCK_TYPES[t]);
  } catch (e) {}
  return [];
}
function writeUnlocked() { try { localStorage.setItem(UNLOCK_KEY, JSON.stringify(G.unlocked)); } catch (e) {} }
// 合作模式通关掉碎片：20关起白、40关起蓝、60关起紫，每波1个
function dropCoopFragments() {
  if (!G.mp.coop) return;
  const tier = fragTierForWave(G.wave);
  if (!tier) return;
  G.frags[tier]++;
  writeFrags();
  toast(`🧩 通关掉落${FRAG_NAMES[tier]}碎片×1（现有 ${G.frags[tier]}）`, 2200);
  renderDeckPicker();
}

// ---------- 画布尺寸 ----------
let cell = 40, ox = 0, oy = 0;
function resize() {
  const wrap = $('gameWrap');
  const availW = wrap.clientWidth, availH = wrap.clientHeight;
  const MC = G.cmap ? G.cmap.cols : COLS, MR = G.cmap ? G.cmap.rows : ROWS;
  cell = Math.floor(Math.min(availW / MC, availH / MR));
  const w = cell * MC, h = cell * MR;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * dpr; canvas.height = h * dpr;
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  buildSprites();
}
window.addEventListener('resize', resize);

// ---------- 音效（WebAudio 合成） ----------
let AC = null;
function ac() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); return AC; }
function beep(freq, dur = 0.08, type = 'square', vol = 0.12, slide = 0) {
  if (G.muted) return;
  try {
    const a = ac(), o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), a.currentTime + dur);
    g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  } catch (e) { /* 音频不可用则静默 */ }
}
const SFX = {
  // 性能修复②（2026-12-08）：弹跳音效限频50ms——此前每次bounce都新建振荡器，速度buff后每秒上百个音频节点
  bounce: () => { const now = performance.now(); if (now - (SFX._lastBounce || 0) < 50) return; SFX._lastBounce = now; beep(220, 0.04, 'square', 0.05); },
  hit: () => beep(520, 0.06, 'triangle', 0.1, -200),
  gold: () => { beep(880, 0.06, 'sine', 0.1); setTimeout(() => beep(1320, 0.08, 'sine', 0.1), 60); },
  gacha: () => { [440, 554, 659, 880].forEach((f, i) => setTimeout(() => beep(f, 0.09, 'triangle', 0.1), i * 80)); },
  merge: () => { beep(523, 0.1, 'triangle', 0.12); setTimeout(() => beep(784, 0.14, 'triangle', 0.12), 90); },
  wave: () => { beep(330, 0.12, 'sawtooth', 0.08); setTimeout(() => beep(392, 0.16, 'sawtooth', 0.08), 120); },
  leak: () => beep(180, 0.25, 'sawtooth', 0.14, -120),
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.18, 'triangle', 0.14), i * 150)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'sawtooth', 0.12), i * 180)),
  click: () => beep(600, 0.04, 'square', 0.06),
};

// ---------- 存档 ----------
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && typeof s === 'object') G.save = { ...G.save, ...s }; } catch (e) {}
}
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch (e) {} }

// ---------- HUD ----------
function gachaCost() { return Math.max(GACHA_COST_MIN, GACHA_COST - 5 * G.buffs.gacha); }
// HUD脏检查（2026-12-08 性能修复①：此前每帧重写textContent+innerHTML，实测DOM变更1000+次/秒是手机越玩越卡主因；
// 改为值不变不碰DOM）
const _hudCache = new Map();
function hudText(el, v) { if (_hudCache.get(el) !== v) { _hudCache.set(el, v); el.textContent = v; } }
function hudHTML(el, v) { if (_hudCache.get(el) !== v) { _hudCache.set(el, v); el.innerHTML = v; } }
function updateHud() {
  hudText(hud.life, `${G.life}/${G.lifeMax}`);
  hudText(hud.gold, String(G.gold));
  hudText(hud.sp, String(Math.floor(G.sp)));
  hudText(hud.wave, G.wave === 0 ? '-' : `${G.wave}${G.endless ? '/♾️' : '/' + WAVES_TOTAL}`);
  hudText(hud.balls, String(G.balls.length));
  hudText(hud.opp, G.mp.coop ? '合作' : G.mp.on
    ? `${G.mp.oppLife === null ? '?' : G.mp.oppLife}${G.mp.oppWave != null ? '·W' + G.mp.oppWave : ''}`
    : '-');
  // 不再用 disabled（点了没反应没提示）：保持可点，点了弹提示说明原因，仅视觉变灰
  $('gachaBtn').classList.toggle('dim', G.gold < gachaCost() || !hasGachaSpot());
  hudHTML($('gachaBtn'), `🎲 抽卡<small>💰${gachaCost()}</small>`);
  // SP技能按钮
  for (const id of Object.keys(SKILLS)) {
    const btn = $('skill_' + id);
    const dis = G.sp < SKILLS[id].cost || G.screen !== 'playing';
    if (btn && btn.disabled !== dis) btn.disabled = dis;
  }
  renderPending();
}

// 当前模式的行列（自定义地图用地图的，经典模式用常量）
function MC() { return G.cmap ? G.cmap.cols : COLS; }
function MR() { return G.cmap ? G.cmap.rows : ROWS; }
// 自己这侧走的路线：玩家一走 path，玩家二走 path2（没画 path2 的图两条路同线）
function myRoute() {
  if (!G.cmap) return null;
  return routeFor(G.cmap, G.mp.myIdx);
}
// 自定义地图：墙格集合与玩家区域（载入地图时刷新）
let cmapWalls = new Set(), cmapZones = [], cmapZoneSets = [];
function refreshCmapZones() {
  cmapWalls = new Set(((G.cmap && G.cmap.walls) || []).map(p => p.join(',')));
  cmapZones = G.cmap ? playerZones(G.cmap).filter(z => z.length) : [];
  cmapZoneSets = cmapZones.map(z => new Set(z.map(p => p.join(','))));
}
// 自己的区域是否还有空位（合作模式溢出判定用）
function myZoneHasRoom() {
  const z = cmapZoneSets[G.mp.myIdx];
  if (!z) return false;
  for (const k of z) {
    const [c, r] = k.split(',').map(Number);
    if (!G.blocks.some(b => b.col === c && b.row === r)) return true;
  }
  return false;
}
// 该格是否允许摆塔：画了玩家区域的地图，区域内任意格都能摆（球才撞得到）；
// 其余情况限 towerCells（空=全场）
function canPlaceAt(col, row) {
  // 合作模式：优先自己的区域；自己区域满了可溢出到队友区域（2026-12-07 用户反馈）
  if (G.mp.coop) {
    const z = cmapZoneSets[G.mp.myIdx];
    if (z && z.has(col + ',' + row)) return true;
    return !myZoneHasRoom() && cmapZoneSets.some(zz => zz !== z && zz.has(col + ',' + row));
  }
  if (G.cmap && Array.isArray(G.cmap.playerAreas) && G.cmap.playerAreas.length) {
    // 画了玩家区域的图：优先自己区域。
    // 对战模式（1V1，含人机）自己区域满后不再往对手区域塞，直接进待选栏
    // （2026-12-13 用户反馈：方块会装到对手王家傲区域里）；单机自定义图保留多区域溢出
    const z = cmapZoneSets[G.mp.myIdx];
    if (!z) return cmapZoneSets.some(zz => zz.has(col + ',' + row));
    if (z.has(col + ',' + row)) return true;
    if (G.mp.on) return false;
    return !myZoneHasRoom() && cmapZoneSets.some(zz => zz !== z && zz.has(col + ',' + row));
  }
  if (!G.cmap || !G.cmap.towerCells || !G.cmap.towerCells.length) return true;
  return G.cmap.towerCells.some(p => p[0] === col && p[1] === row);
}
// 该格是否在某位玩家的区域内
function inAnyZone(col, row) { return cmapZoneSets.some(z => z.has(col + ',' + row)); }

// 场上是否还有合法空格（用于普通奖励/地图逻辑）。
function hasFieldSpot() {
  for (let c = 0; c < MC(); c++) for (let r = 0; r < MR(); r++)
    if (!G.blocks.some(b => b.col === c && b.row === r) && canPlaceAt(c, r)) return true;
  return false;
}
// 抽卡容量必须按“本玩家区域”单独计算：合作模式不能把队友区域当作自己的剩余容量。
// 无分区地图沿用全场合法空格规则。
function hasGachaSpot() {
  if (cmapZones.length) {
    const own = cmapZoneSets[G.mp.myIdx];
    if (!own || !own.size) return false;
    for (const key of own) {
      const [c, r] = key.split(',').map(Number);
      if (!G.blocks.some(b => b.col === c && b.row === r)) return true;
    }
    return false;
  }
  return hasFieldSpot();
}

// 发球（带疾风弹珠加成）：弹珠速度恒定，升级后整体提速，撞塔更频繁
function buffedLaunch(rng, zone) {
  const nb = launchBall(rng, zone);
  const sm = 1 + 0.08 * G.buffs.speed;
  nb.vx *= sm; nb.vy *= sm;
  return nb;
}

// ---------- 待选栏 ----------
// 性能修复①配套（2026-12-08）：待选栏签名不变不重建（此前每帧innerHTML清空重建）
let _pendingSig = '';
function pendingSignature() {
  return JSON.stringify([G.pending, G.sel && G.sel.kind === 'pending' ? G.sel.idx : -1]);
}
function renderPending() {
  const sig = pendingSignature();
  if (sig === _pendingSig) return;
  _pendingSig = sig;
  pendingBar.innerHTML = '';
  G.pending.forEach((p, i) => {
    const chip = document.createElement('div');
    chip.className = 'chip' + (G.sel && G.sel.kind === 'pending' && G.sel.idx === i ? ' sel' : '');
    chip.style.borderColor = RARITY_COLORS[p.rarity];
    chip.innerHTML = `<span class="icon">${BLOCK_TYPES[p.type].icon}</span><button class="sell" data-i="${i}">💰${sellValue(p.star)}</button>`;
    chip.querySelector('.icon').parentElement.onclick = (e) => {
      if (e.target.classList.contains('sell')) return;
      SFX.click();
      G.sel = (G.sel && G.sel.kind === 'pending' && G.sel.idx === i) ? null : { kind: 'pending', idx: i };
      updateHud();
    };
    pendingBar.appendChild(chip);
  });
  if (!G.pending.length) pendingBar.innerHTML = '<span class="hint">抽到的方块会出现在这里</span>';
}
pendingBar.addEventListener('click', e => {
  const b = e.target.closest('.sell');
  if (!b) return;
  const i = +b.dataset.i, p = G.pending[i];
  G.gold += sellValue(p.star);
  G.pending.splice(i, 1);
  if (G.sel && G.sel.kind === 'pending') G.sel = null;
  SFX.gold(); updateHud();
});

// ---------- 抽卡 ----------
// 落位（抽卡/事件/合成奖励共用）：普通奖励可进待选栏；真实抽卡必须落在本玩家区域且禁止待选栏兜底。
function placeCard(card, { gachaOnly = false } = {}) {
  if (G.blocks.length < MC() * MR()) {
    const ownIdx = G.mp.myIdx;
    const ownZone = cmapZones.length ? cmapZoneSets[ownIdx] : null;
    // 分区地图的抽卡只能使用自己的区域；没有自己的有效区域时直接失败。
    if (gachaOnly && cmapZones.length && (!ownZone || !ownZone.size)) return null;
    const inOwn = [], inZone = [], empty = [], mine = [];
    for (let c = 0; c < MC(); c++) for (let rw = 0; rw < MR(); rw++) {
      const key = c + ',' + rw;
      if (G.blocks.some(b => b.col === c && b.row === rw) || !canPlaceAt(c, rw)) continue;
      if (gachaOnly && ownZone && !ownZone.has(key)) continue;
      const pt = { col: c, row: rw };
      mine.push(pt);
      if (ownZone && ownZone.has(key)) inOwn.push(pt);
      else if (inAnyZone(c, rw)) inZone.push(pt);
      else empty.push(pt);
    }
    // 抽卡严格只从自己的空位中选择；普通奖励保留原有合作溢出策略。
    const pool = gachaOnly ? mine : (G.mp.coop ? mine : (inOwn.length ? inOwn : inZone.length ? inZone : empty));
    const spot = pool[Math.floor(G.rng() * pool.length)];
    if (!spot) {
      if (gachaOnly) return null;
      // 地图事件/合成奖励可以进入有上限的待选栏，但不允许无限堆积。
      if (G.pending.length < PENDING_MAX) { G.pending.push(card); return 'pending'; }
      return null;
    }
    G.blocks.push({ ...spot, ...card, cd: 0 });
    if (G.mp.coop) mpSend({ t: 'place', col: spot.col, row: spot.row, type: card.type, rarity: card.rarity, star: card.star });
    return 'field';
  }
  if (!gachaOnly && G.pending.length < PENDING_MAX) {
    G.pending.push(card);
    return 'pending';
  }
  return null;
}
function doGacha() {
  const cost = gachaCost();
  if (G.gold < cost) { toast(`金币不够，还差 ${cost - G.gold}💰`, 1600); return; }
  if (!hasGachaSpot()) { toast('你的区域已满，先合成或出售方块后再抽', 2000); return; }
  G.gold -= cost;
  const r = rollGacha(G.rng, G.deck); // 五球阵容：只抽阵容内的球球
  SFX.gacha();
  const card = { type: r.type, rarity: r.rarity, star: 1 };
  const where = placeCard(card, { gachaOnly: true });
  if (!where) {
    G.gold += cost;
    updateHud();
    toast('你的区域已没有空位，金币已退回；先合成或出售方块', 2200);
    return;
  }
  showGachaFx(card, '已上场');
  updateHud();
}
function showGachaFx(card, where) {
  const t = BLOCK_TYPES[card.type];
  const el = document.createElement('div');
  el.className = 'gachaCard';
  el.style.borderColor = RARITY_COLORS[card.rarity];
  el.innerHTML = `<div class="rar" style="color:${RARITY_COLORS[card.rarity]}">${RARITY_NAMES[card.rarity]}</div>
    <div class="icon">${t.icon}</div><div class="nm">${t.name} ★1</div><div class="wh">${where}</div>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}
$('gachaBtn').onclick = doGacha;
$('muteBtn').onclick = () => {
  G.muted = !G.muted;
  localStorage.setItem('bhero_mute', G.muted ? '1' : '0');
  $('muteBtn').textContent = G.muted ? '🔇' : '🔊';
};

// ---------- SP主动技（2026-12-06 P0）：球撞塔攒SP，三技能消耗释放 ----------
function castSkill(id) {
  const sk = SKILLS[id];
  if (G.sp < sk.cost || G.screen !== 'playing') return;
  if (id === 'bolt') {
    const alive = G.monsters.filter(m => m.hp > 0);
    if (!alive.length) { toast('场上没有怪物', 1200); return; }
    G.sp -= sk.cost;
    let top = alive[0];
    for (const m of alive) if (m.hp > top.hp) top = m;
    top.hp -= skillBoltDamage(G.wave);
    top.hitT = 0.12;
    burst(top.col + 0.5, Math.max(0.2, top.y), '#c084fc', 18, 3);
    lightning({ col: top.col, row: MR() - 1 }, top);
    // 合作模式队友端：伤害由房主对共享怪物结算
    if (G.mp.coop && !G.mp.isHost) mpSend({ t: 'skill', id: 'bolt' });
  }
  SFX.merge();
  updateHud();
}
Object.keys(SKILLS).forEach(id => { const b = $('skill_' + id); if (b) b.onclick = () => castSkill(id); });

// ---------- 五球阵容选择（2026-12-06 P0）：出战球球五选八，抽卡只出阵容内的 ----------
function ensureDeck() {
  const rest = Object.keys(BLOCK_TYPES).filter(t => !G.deck.includes(t));
  while (G.deck.length < DECK_SIZE && rest.length) G.deck.push(rest.shift());
}
function renderDeckPicker() {
  const box = $('deckChips');
  if (!box) return;
  box.innerHTML = '';
  for (const id of Object.keys(BLOCK_TYPES)) {
    const t = BLOCK_TYPES[id];
    const chip = document.createElement('button');
    const isUnlocked = DEFAULT_UNLOCKED.includes(id) || G.unlocked.includes(id);
    chip.className = 'deckChip' + (G.deck.includes(id) ? ' on' : '') + (isUnlocked ? '' : ' locked');
    chip.innerHTML = isUnlocked
      ? `<span>${t.icon}</span><i>${t.name}</i>`
      : `<span class="lockIc">🔒</span><i>${t.name}·${RARITY_NAMES[t.rarity]}</i>`;
    chip.title = isUnlocked ? '' : `合作模式通关掉${FRAG_NAMES[fragTierOfCard(id)]}碎片解锁（${G.frags[fragTierOfCard(id)]}/${FRAG_UNLOCK_COST}）`;
    chip.onclick = () => {
      if (!isUnlocked) { tryUnlockCard(id); return; }
      SFX.click();
      if (G.deck.includes(id)) G.deck = G.deck.filter(x => x !== id);
      else if (G.deck.length >= DECK_SIZE) { toast(`阵容最多 ${DECK_SIZE} 个，先取消一个`, 1500); return; }
      else G.deck.push(id);
      writeDeck();
      renderDeckPicker();
    };
    box.appendChild(chip);
  }
  $('deckCount').textContent = `${G.deck.length}/${DECK_SIZE}`;
  const fragBar = $('fragBar');
  if (fragBar) fragBar.innerHTML = `🧩 碎片：白 ${G.frags.white} · 蓝 ${G.frags.blue} · 紫 ${G.frags.purple}<small style="opacity:.7">（合作模式通关第20/40/60波起掉落，集满 ${FRAG_UNLOCK_COST} 个解锁对应颜色卡牌图片）</small>`;
}
// 解锁卡牌图片：消耗对应颜色碎片×10
function tryUnlockCard(id) {
  if (DEFAULT_UNLOCKED.includes(id)) { renderDeckPicker(); return; } // 默认解锁卡不消耗碎片
  const tier = fragTierOfCard(id);
  if (G.frags[tier] >= FRAG_UNLOCK_COST) {
    G.frags[tier] -= FRAG_UNLOCK_COST;
    G.unlocked.push(id);
    writeFrags(); writeUnlocked();
    toast(`🎉 解锁「${BLOCK_TYPES[id].name}」图片！`, 2000);
    SFX.gacha();
  } else {
    toast(`碎片不足：${FRAG_NAMES[tier]}碎片 ${G.frags[tier]}/${FRAG_UNLOCK_COST}，合作模式通关掉落`, 2200);
  }
  renderDeckPicker();
}

// ---------- 场地点击：放方块 / 合成 ----------
canvas.addEventListener('pointerdown', e => {
  if (G.screen !== 'playing') return;
  const r = canvas.getBoundingClientRect();
  const col = Math.floor((e.clientX - r.left) / cell), row = Math.floor((e.clientY - r.top) / cell);
  if (col < 0 || col >= MC() || row < 0 || row >= MR()) return;
  const hit = G.blocks.find(b => b.col === col && b.row === row);
  // 人机塔属于独立阵营：玩家不能选中、移动或拿来合成，避免误操作对方/队友阵容。
  if (hit && hit.bot) {
    G.sel = null;
    toast(G.mp.coop ? '这是人机队友的塔，不能直接操作' : '这是对方的塔，不能选择或合成', 1500);
    updateHud();
    return;
  }
  if (G.sel && G.sel.kind === 'pending' && !hit) {
    if (!canPlaceAt(col, row)) { toast('这里不能摆塔，只能摆在亮起的格子里', 1600); return; }
    // 放置待选方块
    const p = G.pending[G.sel.idx];
    G.blocks.push({ col, row, type: p.type, rarity: p.rarity, star: p.star, cd: 0 });
    if (G.mp.coop) mpSend({ t: 'place', col, row, type: p.type, rarity: p.rarity, star: p.star });
    G.pending.splice(G.sel.idx, 1);
    G.sel = null; SFX.click(); updateHud();
  } else if (hit && G.sel && G.sel.kind === 'block' && G.sel.ref !== hit && !hit.ghost && !G.sel.ref.ghost && canMerge(G.sel.ref, hit)) {
    // 合成：升1星；20%概率进化——单机/1V1二选一分支（2026-12-06 P1），合作沿用随机进化
    const res = mergeResult(G.sel.ref, hit, G.rng);
    const evolved = res.evolved;
    hit.star = res.star;
    if (evolved && !G.mp.coop) {
      const opts = evolveOptions(G.sel.ref.type, G.rng);
      if (opts.length === 2) {
        hit.type = G.sel.ref.type; // 先保持原样，选定分支后替换
        G.evoChoice = { block: hit, options: opts };
        showEvoChoice();
      } else {
        hit.type = res.type;
        burst(col + 0.5, row + 0.5, '#f472b6', 22);
        toast(`✨ 随机进化！${BLOCK_TYPES[res.type].name} ★${res.star}`, 2000);
      }
    } else {
      hit.type = res.type;
      if (evolved) { burst(col + 0.5, row + 0.5, '#f472b6', 22); toast(`✨ 随机进化！${BLOCK_TYPES[res.type].name} ★${res.star}`, 2000); }
    }
    if (G.mp.coop) mpSend({ t: 'merge', col: hit.col, row: hit.row, star: hit.star, type: hit.type, rcol: G.sel.ref.col, rrow: G.sel.ref.row });
    G.blocks.splice(G.blocks.indexOf(G.sel.ref), 1);
    G.sel = null; SFX.merge();
    if (!evolved) burst(col + 0.5, row + 0.5, '#fbbf24', 14);
    // 合成事件（2026-12-06 P1）：每第3次合成触发小奖励
    G.mergeCount++;
    const mb = mergeBonus(G.mergeCount, G.rng);
    if (mb) {
      if (mb.kind === 'sp') { G.sp = Math.min(SP_MAX, G.sp + mb.sp); floatText(col + 0.5, row, `合成奖励 +${mb.sp}🔮`, '#c084fc'); }
      else {
        const r2 = rollGacha(G.rng, G.deck);
        const card2 = { type: r2.type, rarity: r2.rarity, star: 1 };
        if (placeCard(card2)) { showGachaFx(card2, '合成奖励'); SFX.gacha(); }
      }
    }
    updateHud();
  } else if (hit) {
    G.sel = (G.sel && G.sel.kind === 'block' && G.sel.ref === hit) ? null : { kind: 'block', ref: hit };
    SFX.click();
  } else {
    G.sel = null;
  }
});

// ---------- 波次 ----------
function startWave(w, fromNet) {
  G.wave = w;
  // 合作模式的队友端不自己出怪，怪物由房主快照同步过来
  if (fromNet) {
    G.waveQueue = [];
  } else {
    // 波次导演（2026-12-06 OVERNIGHT-002）：按种子+波次确定性生成敌军组合
    const surgeN = G.surgeNext ? 2 : 0;
    G.surgeNext = false; G.surgeActive = surgeN > 0;
    const dw = buildWave(w, G.waveSeed, { dd: G.save.dd || 0, path: !!G.cmap, traits: deckTraits(G.deck), surge: surgeN });
    G.waveQueue = dw.list;
    G.waveEvents = dw.events.slice().sort((a, b) => a.at - b.at);
    // BOSS波：合作模式BOSS血量×1.5，两人合力击杀
    if (G.mp.coop && G.mp.isHost && isBossWave(w)) {
      for (const m of G.waveQueue) if (m.boss) {
        m.hp = Math.round(m.hp * COOP_BOSS_HP_MULT); m.maxHp = m.hp;
      }
    }
  }
  G.spawnT = 0; G.waveActive = true;
  G.fogT = 0; G.chillT = 0;
  hidePreview();
  // 动态棋盘（2026-12-06 P1）：每波随机幸运格，塔在上面伤害×1.5
  G.luckyCells = rollLuckyCells(G.rng, G.blocks, MC(), MR());
  // 每波重置球的位置与方向：画了玩家位置的地图，弹珠在主人区域内随机出现；经典模式从底部出口发
  for (const b of G.balls) {
    const zone = cmapZones.length && b.owner != null ? cmapZones[b.owner] : null;
    const nb = buffedLaunch(G.rng, zone);
    b.x = nb.x; b.y = nb.y; b.vx = nb.vx; b.vy = nb.vy;
  }
  SFX.wave();
  const bossW = isBossWave(w);
  toast(bossW ? `⚠️ 第 ${w} 波 · ${G.waveQueue.some(m => m.bossType) ? BOSSES[G.waveQueue.find(m => m.bossType).bossType].icon + BOSSES[G.waveQueue.find(m => m.bossType).bossType].name + ' 来了！' : 'BOSS 来了！'}` : `第 ${w} 波开始`, 1400);
  if (G.mp.coop && G.mp.isHost) mpSend({ t: 'wave', w });
  if (G.mp.bot) { botWaveTick(w); botOppWaveTick(w); }
  if (G.mp.coop && G.mp.botMate) botMateWaveTick(w);
  updateHud();
}
function endWave() {
  G.waveActive = false;
  const bonus = Math.round(waveClearBonus(G.wave) * (G.surgeActive ? 2 : 1));
  G.surgeActive = false; G.frenzyNext = false; // 狂热只持续一波
  G.gold += bonus;
  if (G.mp.coop && G.mp.isHost) mpSend({ t: 'gold', v: bonus });
  toast(`第 ${G.wave} 波通关！+${bonus} 金币`, 1400);
  SFX.gold();
  dropCoopFragments();
  if (G.wave >= WAVES_TOTAL && !G.endless) { finish(true); return; }
  // 地图事件（2026-12-06 P1）：波间30%概率随机事件
  const mev = rollMapEvent(G.rng);
  if (mev) applyMapEvent(mev);
  // BOSS波先选遗物（2026-12-06 P1），选完再进三选一升级
  if (isBossWave(G.wave)) {
    G.relicOffer = offerRelics(G.rng, G.relics);
    if (G.relicOffer.length) { showRelicOffer(); updateHud(); return; }
  }
  G.upgradeOffer = offerUpgrades(G.rng);
  showUpgradeOffer();
  saveCodex(G.codex);
  showPreview(G.wave + 1);
}

// ---------- 下一波预览（战斗情报，OVERNIGHT-002 G7） ----------
function showPreview(w) {
  if (G.mp.coop && !G.mp.isHost) return;
  const pv = previewWave(w, G.waveSeed, { dd: G.save.dd || 0, path: !!G.cmap, traits: deckTraits(G.deck) });
  G.wavePreview = pv;
  const el = $('wavePreview');
  if (!el) return;
  // 2026-12-07 r2修复⑤：按 #hud 实际底缘动态定位，窄屏 HUD 换行变高后预览条不再叠压
  const hudEl = $('hud');
  if (hudEl) el.style.top = (hudEl.getBoundingClientRect().bottom + 6) + 'px';
  const icons = Object.entries(pv.byType).map(([t, n]) => `${ENEMY_TYPES[t].icon}×${n}`).join(' ');
  const aff = pv.affixes.map(a => ELITE_AFFIXES[a].icon + ELITE_AFFIXES[a].name).join('、');
  const boss = pv.bossType ? ` ${BOSSES[pv.bossType].icon}${BOSSES[pv.bossType].name}` : '';
  el.innerHTML = `下一波：${icons}${boss}　威胁 ${threatStars(pv.threat)}${aff ? `　词缀：${aff}` : ''}`;
  el.classList.add('show');
}
function hidePreview() {
  G.wavePreview = null;
  const el = $('wavePreview');
  if (el) el.classList.remove('show');
}

// ---------- 地图事件（2026-12-06 P1） ----------
function applyMapEvent(ev) {
  toast(`📢 ${ev.icon} ${ev.name}：${ev.desc}`, 2400);
  if (ev.id === 'surge') {
    G.surgeNext = true;
  } else if (ev.id === 'frenzy') {
    G.frenzyNext = true;
  } else if (ev.id === 'merchant') {
    if (G.gold >= MERCHANT_COST) {
      G.gold -= MERCHANT_COST;
      const type = RARITY_TIERS[1][Math.floor(G.rng() * RARITY_TIERS[1].length)];
      const card = { type, rarity: 1, star: 1 };
      const where = placeCard(card);
      if (where) showGachaFx(card, where === 'field' ? '商人送货上门' : '待选栏');
      SFX.gacha();
    } else {
      toast('💰 金币不足，神秘商人走了', 1800);
    }
  }
}

// ---------- 遗物三选一（2026-12-06 P1）：BOSS波后选一件，整局被动 ----------
function showRelicOffer() {
  const box = $('relicCards');
  box.innerHTML = '';
  G.relicOffer.forEach(r => {
    const card = document.createElement('button');
    card.className = 'upCard';
    card.innerHTML = `<span class="ic">${r.icon}</span><span class="nm">${r.name}</span><span class="ds">${r.desc}</span>`;
    card.onclick = () => pickRelic(r);
    box.appendChild(card);
  });
  $('relicOv').classList.remove('hide');
}
function pickRelic(r) {
  G.relics.push(r.id);
  G.relicOffer = null;
  $('relicOv').classList.add('hide');
  SFX.gacha();
  toast(`${r.icon} 获得遗物「${r.name}」：${r.desc}`, 2200);
  G.upgradeOffer = offerUpgrades(G.rng);
  showUpgradeOffer();
  updateHud();
}

// ---------- 分支进化（2026-12-06 P1）：进化时二选一分支 ----------
function showEvoChoice() {
  const box = $('evoCards');
  box.innerHTML = '';
  G.evoChoice.options.forEach(t => {
    const info = BLOCK_TYPES[t];
    const card = document.createElement('button');
    card.className = 'upCard';
    card.innerHTML = `<span class="ic">${info.icon}</span><span class="nm">${info.name}</span><span class="ds">${info.desc}</span>`;
    card.onclick = () => pickEvo(t);
    box.appendChild(card);
  });
  $('evoOv').classList.remove('hide');
}
function pickEvo(t) {
  if (G.evoChoice) {
    G.evoChoice.block.type = t;
    burst(G.evoChoice.block.col + 0.5, G.evoChoice.block.row + 0.5, '#f472b6', 22);
    toast(`✨ 进化为 ${BLOCK_TYPES[t].name}！`, 2000);
  }
  G.evoChoice = null;
  $('evoOv').classList.add('hide');
  SFX.win();
  updateHud();
}

// ---------- 局内升级三选一 ----------
function showUpgradeOffer() {
  const box = $('upCards');
  box.innerHTML = '';
  G.upgradeOffer.forEach(u => {
    const card = document.createElement('button');
    card.className = 'upCard';
    card.innerHTML = `<span class="ic">${u.icon}</span><span class="nm">${u.name}</span><span class="ds">${u.desc}</span>`;
    card.onclick = () => pickUpgrade(u);
    box.appendChild(card);
  });
  $('upgradeOv').classList.remove('hide');
}
function pickUpgrade(u) {
  G.buffs[u.id]++;
  if (u.id === 'life') { G.lifeMax = START_LIFE + 3 * G.buffs.life; G.life = Math.min(G.lifeMax, G.life + 3); }
  G.upgradeOffer = null;
  $('upgradeOv').classList.add('hide');
  SFX.gacha();
  toast(`${u.icon} ${u.name}：${u.desc}`, 1800);
  G.interT = 1.4;
  updateHud();
}

// ---------- 怪物 ----------
function spawnTick(dt) {
  G.spawnT += dt;
  while (G.waveQueue.length && G.waveQueue[0].delay <= G.spawnT) {
    const m = G.waveQueue.shift();
    G.monsters.push({ ...m, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0, id: Math.random().toString(36).slice(2), seed: Math.random() * Math.PI * 2, hitT: 0 });
  }
  // 战场事件调度（OVERNIGHT-002 G5）：按波内时间触发
  while (G.waveEvents.length && G.waveEvents[0].at <= G.spawnT) {
    const e = G.waveEvents.shift();
    let id = e.id;
    if (id === 'doubleboss' && !isBossWave(G.wave)) id = 'raid'; // 双重BOSS只在BOSS波出现
    fireBattleEvent(id);
  }
}
function fireBattleEvent(id) {
  const info = BATTLE_EVENTS[id];
  if (!info) return;
  // 人机1V1两条路线是独立战场：事件效果分别作用于两侧，事件增援继承对应阵营。
  const sides = G.mp.bot ? [false, true] : [false];
  let announced = false;
  for (const botSide of sides) {
    const sideMonsters = G.mp.bot
      ? G.monsters.filter(m => !!m.botSide === botSide)
      : G.monsters;
    // 玩家侧通过 waveQueue 延后出怪；人机侧已预生成在路线外，用 delay/dist 模拟同样的加速效果。
    const botQueue = botSide
      ? sideMonsters.filter(m => m.hp > 0 && m.dist < 0).map(m => ({ delay: m.delay || 0, monster: m }))
      : G.waveQueue;
    const evs = applyBattleEvent(id, {
      monsters: sideMonsters, rng: G.rng, wave: G.wave, dd: G.save.dd || 0,
      queue: botQueue, cmap: !!G.cmap,
      spawn: list => spawnMonsters(list.map(m => ({ ...m, ...(G.mp.bot ? { botSide } : {}) }))),
      fogT: null, chillT: null,
    });
    if (botSide && id === 'haste') {
      for (const q of botQueue) {
        if (q.monster && q.monster.dist < 0) {
          q.monster.delay = q.delay;
          q.monster.dist = -q.delay * q.monster.speed - 0.6;
        }
      }
    }
    for (const e of evs) {
      if (e.kind === 'event') {
        G.fogT = id === 'fog' ? 6 : G.fogT;
        G.chillT = id === 'chill' ? 5 : G.chillT;
        if (!announced) {
          toast(`${info.icon} 战场事件：${info.name}——${info.desc}`, 2400);
          SFX.wave();
          announced = true;
        }
      } else if (e.kind === 'shield') burst(e.m.col + 0.5, Math.max(0.2, e.m.y), '#60a5fa', 8, 1.2);
    }
  }
}
// 统一出生入口：补默认字段（召唤/增援/事件怪都走这里）
function spawnMonsters(list) {
  for (const m of list) {
    G.monsters.push({
      slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0,
      id: Math.random().toString(36).slice(2), seed: Math.random() * Math.PI * 2, hitT: 0,
      etype: 'grunt', affixes: [], ...m,
    });
    G.codex.met[m.etype || 'grunt'] = (G.codex.met[m.etype || 'grunt'] || 0) + 1;
  }
}
function updateMonsters(dt) {
  // 在场光环（2026-12-07 球池扩容）：时魔全场减速
  const auraSlow = auraOpts(G.blocks).slowAura;
  // 敌军行为推进（OVERNIGHT-002 G1/G6）：光环、治疗、召唤、隐身、BOSS阶段
  const beh = tickEnemies(G.monsters, dt, {
    rng: G.rng, wave: G.wave, monsters: G.monsters,
    spawn: spawnMonsters,
    toast, stunTower: (b, dur) => { b.stunT = Math.max(b.stunT || 0, dur); },
    cmap: !!G.cmap,
  });
  for (const e of beh) {
    if (e.kind === 'heal') floatText(e.m.col, Math.max(0.3, e.m.y - 0.4), `+${e.amt}💚`, '#34d399');
    else if (e.kind === 'summon') burst(e.from.col + 0.5, Math.max(0.2, e.from.y), '#818cf8', 8, 1.5);
    else if (e.kind === 'stealth') floatText(e.m.col, Math.max(0.3, e.m.y - 0.5), '隐身了！', '#a78bfa');
    else if (e.kind === 'rage') floatText(e.m.col, Math.max(0.3, e.m.y - 0.5), '狂暴！', '#f43f5e');
    else if (e.kind === 'bossPhase') { toast(e.m.bossType === 'queen' ? '🐝 蜂后变强了！' : e.m.bossType === 'warlord' ? '🐗 战争之王怒了！' : '🦿 暗影领主现出真身！', 2000); burst(e.m.col + 0.5, Math.max(0.2, e.m.y), '#f43f5e', 22, 3); }
    else if (e.kind === 'bossTelegraph') floatText(e.m.col, Math.max(0.3, e.m.y - 0.6), '⚠️ 技能预警', '#fbbf24');
    else if (e.kind === 'bossCounter') { toast('🎯 反制成功！BOSS 技能被打断！', 2200); burst(e.m.col + 0.5, Math.max(0.2, e.m.y), '#4ade80', 20, 3); SFX.win(); }
    else if (e.kind === 'bossSummon') { toast('🐝 BOSS 召唤了增援！', 1600); burst(e.m.col + 0.5, Math.max(0.2, e.m.y), '#f59e0b', 14, 2); }
    else if (e.kind === 'bossShield') { toast('🔵 BOSS 获得护盾！', 1600); burst(e.m.col + 0.5, Math.max(0.2, e.m.y), '#60a5fa', 14, 2); }
    else if (e.kind === 'bossStealth') { toast('👻 BOSS 隐身了！', 1600); }
  }
  for (let i = G.monsters.length - 1; i >= 0; i--) {
    const m = G.monsters[i];
    // 旧BOSS阶段机制（2026-12-06 P0）：仅对没有新式bossType的BOSS生效，避免双份
    if (m.boss && !m.bossType && m.hp > 0) {
      const ph = bossPhase(m.hp, m.maxHp);
      if ((m.phase || 0) < ph) {
        m.phase = ph;
        m.speed *= BOSS_ENRAGE_SPEED;
        toast(ph === 1 ? '😤 BOSS狂暴！速度提升！' : '😡 BOSS暴怒！召唤了增援！', 1800);
        burst(m.col + 0.5, Math.max(0.2, m.y), '#f43f5e', 20, 3);
        if (ph === 2) {
          const mhp = Math.max(1, Math.round(m.maxHp * 0.12));
          const minions = [];
          for (let k = 0; k < 2; k++) {
            minions.push(G.cmap
              ? { col: myRoute()[0][0], y: myRoute()[0][1], dist: -0.6 - k * 0.5, hp: mhp, maxHp: mhp, speed: monsterSpeed(G.wave), boss: false, delay: 0 }
              : { col: Math.floor(G.rng() * MC()), y: -0.6 - k * 0.5, hp: mhp, maxHp: mhp, speed: monsterSpeed(G.wave), boss: false, delay: 0 });
          }
          spawnMonsters(minions);
        }
      }
    }
    const dot = tickMonsterEffects(m, dt);
    if (dot > 0) m.hp -= dot;
    // 行走：用行为层合成的有效速度（光环/狂暴/事件加成）；眩晕时停走（2026-12-07 巨锤）
    const stunned = (m.stunT || 0) > 0;
    const effRatio = m.speed ? ((m._effSpeed || m.speed) / m.speed) * auraSlow : 1;
    if (!stunned) {
    if (G.cmap) {
      // 自定义地图：沿路径行走
      if (m.dist >= 0 || m.dist + m.speed * (m.slowF ?? 1) * effRatio * dt >= 0) {
        const arrived = stepPathMonster(m, dt * effRatio, m.botSide ? routeFor(G.cmap, 1) : myRoute());
        if (arrived) {
          G.monsters.splice(i, 1);
          if (m.botSide) {
            // 人机基地与玩家基地使用同一规则：漏怪按抵达终点时的剩余生命扣基地血。
            if (m.hp > 0 && G.mp.bot && !G.mp.over) {
              G.mp.oppLife = Math.max(0, G.mp.oppLife - Math.max(1, Math.round(m.hp)));
              updateHud();
              if (G.mp.oppLife <= 0) {
                G.mp.over = true;
                toast('🤖 人机基地失守！', 1600);
                setTimeout(() => finish(true), 700);
              }
            }
            continue;
          }
          if (m.hp <= 0) continue; // 已被打死的怪不再扣血（殉爆溅射误伤）
          G.life -= Math.max(1, Math.round(m.hp)); // 2026-12-14 用户定：漏怪按剩余血量扣血
          G.codex.leaked[m.etype || 'grunt'] = (G.codex.leaked[m.etype || 'grunt'] || 0) + 1;
          SFX.leak();
          flashRed();
          if (G.mp.on && !G.mp.coop) mpSend({ t: 'life', v: G.life, w: G.wave });
          if (G.life <= 0 && !featherRevive()) { finish(false); return; }
          continue;
        }
      } else {
        m.dist += m.speed * (m.slowF ?? 1) * effRatio * dt; // 还没进图，只推进距离
      }
    } else {
      m.y += m.speed * (m.slowF ?? 1) * effRatio * dt;
    }
    } // end !stunned
    if (m.hp <= 0) {
      if (m.botSide) {
        // 人机侧同样执行死亡词缀，但只作用于人机阵营：分裂、复活、自爆和狂热不能跨路线。
        const dev = onEnemyDeath(m, {
          spawn: spawnMonsters,
          blocks: G.blocks.filter(b => b.bot),
          monsters: G.monsters.filter(o => !!o.botSide),
          wave: G.wave,
        });
        if (dev.some(e => e.kind === 'revive')) {
          for (const e of dev) if (e.kind === 'revive') {
            toast('⚰️ 对手怪物复活了！', 1600);
            burst(m.col + 0.5, Math.max(0.2, m.y), '#a78bfa', 16, 2);
          }
          continue;
        }
        for (const e of dev) {
          if (e.kind === 'split') toast('🪄 对手分裂怪散成小怪！', 1500);
          else if (e.kind === 'stun') burst(e.block.col + 0.5, e.block.row + 0.5, '#f43f5e', 14, 2.5);
          else if (e.kind === 'enrage') toast('👑 对手全军狂暴！', 1800);
        }
        G.monsters.splice(i, 1);
        burst(m.col + 0.5, Math.max(0.2, m.y), '#f43f5e', 8);
        G.mp.botKills = (G.mp.botKills || 0) + 1;
        if (G.mp.botKills % INVADE_EVERY === 0) botSendInvade();
        continue;
      }
      // 死亡结算（OVERNIGHT-002）：复活词缀可原地起跳
      const dev = onEnemyDeath(m, { spawn: spawnMonsters, blocks: G.blocks, monsters: G.monsters, wave: G.wave });
      if (dev.some(e => e.kind === 'revive')) {
        for (const e of dev) if (e.kind === 'revive') { toast('⚰️ 它复活了！', 1600); burst(m.col + 0.5, Math.max(0.2, m.y), '#a78bfa', 16, 2); }
        continue;
      }
      for (const e of dev) {
        if (e.kind === 'split') { toast('🪄 分裂怪散成一堆小怪！', 1500); }
        else if (e.kind === 'stun') { toast('💥 自爆！周围塔被震瘫！', 1600); burst(e.block.col + 0.5, e.block.row + 0.5, '#f43f5e', 14, 2.5); }
        else if (e.kind === 'enrage') { toast('👑 指挥官阵亡，全军狂暴！', 1800); }
      }
      G.monsters.splice(i, 1);
      G.kills++; G.save.kills++;
      G.codex.kills[m.etype || 'grunt'] = (G.codex.kills[m.etype || 'grunt'] || 0) + 1;
      G.gold += Math.round(killGold(G.wave));
      burst(m.col + 0.5, Math.max(0.2, m.y), m.boss ? '#f43f5e' : '#f97316', m.boss ? 26 : 10);
      SFX.gold();
      // 殉爆火药遗物（2026-12-06 P1）：死亡溅射
      if (G.relics.includes('bomb')) {
        const bd = 8 + 2 * G.wave;
        for (const o of G.monsters) {
          if (o.hp <= 0) continue;
          if (Math.hypot(o.col - m.col, o.y - m.y) <= 1.5) {
            o.hp -= bd; o.hitT = 0.12;
            burst(o.col + 0.5, Math.max(0.2, o.y), '#fb923c', 5, 1.5);
          }
        }
      }
      // 多人BOSS（2026-12-06 P1）：合作模式击杀BOSS双方各得金币
      if (m.boss && G.mp.coop && G.mp.isHost) {
        G.gold += COOP_BOSS_GOLD;
        mpSend({ t: 'gold', v: COOP_BOSS_GOLD });
        toast(`🏆 合作击杀BOSS！双方各 +${COOP_BOSS_GOLD} 金币`, 2200);
      }
      // 真正1V1（2026-12-06 P0）：每击杀8只向对手送去一只增援怪施压
      if (G.mp.on && !G.mp.coop && !G.mp.coopInd) {
        G.invadeKills++;
        if (G.invadeKills >= INVADE_EVERY) { G.invadeKills = 0; mpSend({ t: 'invade' }); }
      }
      continue;
    }
    if (!G.cmap && m.y >= ROWS + 0.3) {
      G.monsters.splice(i, 1);
      if (m.hp <= 0) continue; // 已被打死的怪不再扣血
      G.life -= Math.max(1, Math.round(m.hp)); // 2026-12-14 用户定：漏怪按剩余血量扣血
      G.codex.leaked[m.etype || 'grunt'] = (G.codex.leaked[m.etype || 'grunt'] || 0) + 1;
      SFX.leak();
      flashRed();
      if (G.mp.on && !G.mp.coop) mpSend({ t: 'life', v: G.life, w: G.wave });
      if (G.life <= 0 && !featherRevive()) { finish(false); return; }
    }
  }
}

// 凤凰之羽遗物（2026-12-06 P1）：生命归零时原地复活一次
function featherRevive() {
  if (!G.relics.includes('feather') || G.featherUsed) return false;
  G.featherUsed = true;
  G.life = 8;
  toast('🪶 凤凰之羽发动！原地复活！', 2600);
  flashRed();
  SFX.win();
  return true;
}

// ---------- 主循环 ----------
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  G.time += dt;
  if (G.screen !== 'playing') { draw(); return; }

  if (G.mp.coop && !G.mp.isHost) {
    // 合作模式队友端：怪物由房主快照驱动，本地只做行走插值与表现
    coopClientMonsters(dt);
  } else {
    if (G.waveActive) {
      spawnTick(dt);
      updateMonsters(dt);
      if (G.screen !== 'playing') return;
      if (!G.waveQueue.length && !G.monsters.some(m => !m.botSide)) endWave();
    } else if (G.wave > 0 && !G.upgradeOffer && !G.relicOffer) {
      // 三选一/遗物没选完不开下一波（2026-12-06 P0/P1）；无尽模式不设波次上限
      G.interT -= dt;
      if (G.interT <= 0) startWave(G.wave + 1);
    }
    // 合作模式房主：定期把怪物快照广播给队友（约10次/秒）
    if (G.mp.coop && G.mp.isHost) {
      G.mp.snapT += dt;
      if (G.mp.snapT >= 0.1) {
        G.mp.snapT = 0;
        mpSend({
          t: 'ms', life: G.life, wave: G.wave, wa: G.waveActive,
          m: G.monsters.map(m => [m.id, +m.dist.toFixed(3), Math.max(0, Math.round(m.hp)), m.maxHp, m.boss ? 1 : 0, +m.speed.toFixed(4), +(m.slowF ?? 1).toFixed(2), +Math.max(0, m.hitT || 0).toFixed(2),
            ENEMY_LIST.indexOf(m.etype || 'grunt'), Math.round(m.shield || 0), m.stealthed ? 1 : 0,
            m.bossType ? BOSS_LIST.indexOf(m.bossType) : -1, (m.affixes || []).join('|')]),
        });
      }
    }
  }

  // 球物理：画了玩家区域的地图，每颗球只在主人区域内弹（区域边界当墙反弹）。
  // 疾风弹珠叠高后单帧位移可能超过一格，按位移细分步长，防止一帧穿墙越区（2026-12-06）
  // 战场减速事件（OVERNIGHT-002）：弹珠速度 ×0.7
  const chillK = G.chillT > 0 ? 0.7 : 1;
  const maxMove = BALL_SPEED * (1 + 0.08 * G.buffs.speed) * dt * chillK;
  const sub = Math.max(1, Math.ceil(maxMove / 0.2));
  // 性能修复③（2026-12-08 bug修正）：chillK已在maxMove里乘过一次，sdt再乘一次实际减速0.49（51%）非设计值30%
  const sdt = dt / sub;
  for (let s = 0; s < sub; s++) {
  for (const b of G.balls) {
    const evs = stepBall(b, sdt, G.blocks, { cols: MC(), rows: MR(), walls: cmapWalls, region: b.owner != null ? (cmapZoneSets[b.owner] || null) : null, rng: G.rng, jitterDeg: 15 });
    for (const ev of evs) {
      if (ev.kind === 'bounce') { SFX.bounce(); }
      else if (ev.kind === 'blockHit') {
        const bl = ev.block;
        burst(b.x, b.y, BLOCK_TYPES[bl.type].color, 3, 0.25);
        // 队友的塔：只做碰撞表现，攻击由队友端结算后经房主同步
        if (bl.ghost) continue;
        // SP经济：球撞塔攒SP（2026-12-06 P0）
        G.sp = Math.min(SP_MAX, G.sp + SP_PER_FIRE * (1 + 0.25 * G.buffs.sp));
        // 被自爆震瘫的塔不出手（OVERNIGHT-002）
        if ((bl.stunT || 0) > 0) continue;
        // 职业羁绊 + 局内升级加成（2026-12-06 P0）
        const syn = synergyOpts(classCounts(G.blocks));
        // 在场光环（2026-12-07 球池扩容）：战鼓增伤
        syn.dmgMult *= auraOpts(G.blocks).dmgMult;
        syn.dmgMult *= 1 + 0.15 * G.buffs.dmg;
        // 幸运格（动态棋盘）与狂热事件（2026-12-06 P1）
        if (G.luckyCells.some(p => p[0] === bl.col && p[1] === bl.row)) syn.dmgMult *= LUCKY_MULT;
        if (G.frenzyNext) syn.dmgMult *= 1.3;
        // 遗物加成（2026-12-06 P1）：暴击/连锁/极寒
        if (G.relics.includes('crit')) { syn.critChance = 0.15; syn.rng = G.rng; }
        if (G.relics.includes('chain')) syn.chainAdd = 2;
        if (G.relics.includes('frost')) syn.frostAdd = 0.2;
        // 敌军战术生态（OVERNIGHT-002）：护盾/护甲/弱点/干扰光环结算 + 反震冷却
        syn.damageHook = (m, d, type, splash) => {
          // 吸血词缀：30%伤害转为治疗周围友军
          if (m.affixes?.includes('vampire') && d > 0) {
            const heal = d * 0.3;
            for (const o of G.monsters) {
              if (o !== m && o.hp > 0 && o.hp < o.maxHp && Math.hypot(o.col - m.col, o.y - m.y) <= 2) {
                o.hp = Math.min(o.maxHp, o.hp + heal);
              }
            }
          }
          return enemyDamage(m, d, type, splash);
        };
        syn.onHitHook = (m) => enemyOnHit(m, bl.type);
        // 战场迷雾：25% 概率落空（OVERNIGHT-002 G5）
        if (G.fogT > 0 && G.rng() < 0.25) {
          floatText(bl.col + 0.5, bl.row, '🌫️ 落空', '#94a3b8');
          continue;
        }
        // 隐身单位无法被选中（OVERNIGHT-002 G1）；对面路线的怪只归人机的塔管（2026-12-14）
        const targets = G.monsters.filter(m => m.hp > 0 && !m.stealthed && !m.botSide);
        // 只有真的出了手才进冷却：有怪在场必攻击（2026-12-05），没怪不空转冷却
        const fxs = fireBlock(bl, targets, syn);
        if (fxs.length) {
          bl.cd = BLOCK_COOLDOWN * (1 - 0.12 * G.buffs.cd) + (bl._cdPenalty || 0);
          bl._cdPenalty = 0;
          // 合作模式队友端：出手事件报给房主，由房主对共享怪物结算伤害
          if (G.mp.coop && !G.mp.isHost) mpSend({ t: 'fire', col: bl.col, row: bl.row, type: bl.type, star: bl.star });
          for (const f of fxs) {
            if (f.kind === 'hit') {
              SFX.hit();
              const m = f.target;
              m.hitT = 0.12;
              if (f.crit) floatText(m.col, Math.max(0.3, m.y - 0.4), '💥暴击', '#f43f5e');
              if (f.fx === 'thor' || f.fx === 'thor-chain') lightning(bl, m);
              else if (f.fx === 'cannon') burst(m.col + 0.5, Math.max(0.2, m.y), '#fb923c', 12, 0.5);
              else beam(bl, m, (BLOCK_TYPES[f.fx] && BLOCK_TYPES[f.fx].color) || '#4ade80');
              if (m.hp <= 0) burst(m.col + 0.5, Math.max(0.2, m.y), '#f43f5e', 8);
            }
          }
        }
      }
    }
  }
  }
  // 球逃逸保险丝（2026-12-13 用户反馈：球可能穿墙飞出玩家区域外）：不管哪张图、哪种模式，
  // 每帧检查每颗球——出场地或不在主人区域内，立即拉回主人区域随机格重置位置和速度
  for (const b of G.balls) {
    const outField = b.x < 0 || b.x > MC() || b.y < 0 || b.y > MR();
    const zone = cmapZones.length && b.owner != null ? cmapZones[b.owner] : null;
    let escaped = outField;
    if (!escaped && zone && zone.length) {
      const col = Math.floor(b.x), row = Math.floor(b.y);
      escaped = !zone.some(p => p[0] === col && p[1] === row);
    }
    if (escaped) {
      const nb = buffedLaunch(G.rng, zone && zone.length ? zone : null);
      b.x = nb.x; b.y = nb.y; b.vx = nb.vx; b.vy = nb.vy;
    }
  }
  // 人机也走同一套操作逻辑（2026-12-16 用户反馈：人机所有塔同时开火是另一套逻辑，像开挂）：
  // 给人机一颗真实的球，在自己区域内弹、撞塔触发开火，与玩家完全同一条物理+开火管线。
  const botActive = G.mp.bot || (G.mp.coop && G.mp.botMate && G.mp.isHost);
  if (botActive && cmapZoneSets[1] && cmapZoneSets[1].size) {
    if (!G.botBall) G.botBall = launchBall(G.rng, cmapZones[1]);
    // 球逃逸保险丝：人机的球同样不许飞出自己区域
    const bbc = Math.floor(G.botBall.x), bbr = Math.floor(G.botBall.y);
    if (!cmapZoneSets[1].has(bbc + ',' + bbr)) G.botBall = launchBall(G.rng, cmapZones[1]);
    const botBlocks = G.blocks.filter(x => x.bot);
    const botTargets = G.monsters.filter(m => m.hp > 0 && !m.stealthed && (!!m.botSide === !!G.mp.bot));
    const botMaxMove = BALL_SPEED * dt * chillK;
    const botSub = Math.max(1, Math.ceil(botMaxMove / 0.2));
    const bsdt = dt / botSub;
    for (let s = 0; s < botSub; s++) {
      const evs = stepBall(G.botBall, bsdt, botBlocks, { cols: MC(), rows: MR(), walls: cmapWalls, region: cmapZoneSets[1], rng: G.rng, jitterDeg: 15 });
      for (const ev of evs) {
        if (ev.kind !== 'blockHit') continue;
        const bl = ev.block;
        // 与玩家塔同一套限制：冷却中/被震瘫的塔不出手
        if ((bl.cd || 0) > 0 || (bl.stunT || 0) > 0) continue;
        const syn = synergyOpts(classCounts(botBlocks));
        syn.dmgMult *= auraOpts(botBlocks).dmgMult;
        syn.damageHook = (m, d, type, splash) => enemyDamage(m, d, type, splash);
        syn.onHitHook = (m) => enemyOnHit(m, bl.type);
        const fxs = fireBlock(bl, botTargets, syn);
        if (fxs.length) {
          bl.cd = BLOCK_COOLDOWN + (bl._cdPenalty || 0);
          bl._cdPenalty = 0;
          for (const f of fxs) {
            if (f.kind === 'hit') {
              const m = f.target; m.hitT = 0.12;
              if (f.fx === 'thor' || f.fx === 'thor-chain') lightning(bl, m);
              else if (f.fx === 'cannon') burst(m.col + 0.5, Math.max(0.2, m.y), '#fb923c', 12, 0.5);
              else beam(bl, m, (BLOCK_TYPES[f.fx] && BLOCK_TYPES[f.fx].color) || '#4ade80');
              if (m.hp <= 0) burst(m.col + 0.5, Math.max(0.2, m.y), '#f43f5e', 8);
            }
          }
        }
      }
    }
  }
  // 弹珠在主人区域内随机换位：间隔可由地图配置（编辑器「球换位间隔」），0=不换位；老地图默认10秒
  if (cmapZones.length) {
    const reposIv = (G.cmap && Number.isFinite(G.cmap.reposSec)) ? G.cmap.reposSec : 10;
    G.reposT += dt;
    if (reposIv > 0 && G.reposT >= reposIv) {
      G.reposT = 0;
      for (const b of G.balls) {
        const zone = b.owner != null ? cmapZones[b.owner] : null;
        if (!zone || !zone.length) continue;
        const nb = buffedLaunch(G.rng, zone);
        b.x = nb.x; b.y = nb.y; b.vx = nb.vx; b.vy = nb.vy;
      }
    }
  }
  // 方块冷却 + 震瘫衰减（OVERNIGHT-002）
  for (const bl of G.blocks) { if (bl.cd > 0) bl.cd -= dt; if ((bl.stunT || 0) > 0) bl.stunT -= dt; }
  // 迷雾/减速事件计时（OVERNIGHT-002）
  if (G.fogT > 0) G.fogT -= dt;
  if (G.chillT > 0) G.chillT -= dt;
  // 受击白闪衰减
  for (const m of G.monsters) if (m.hitT > 0) m.hitT -= dt;

  // 粒子、拖尾与特效
  for (const b of G.balls) G.trails.push({ x: b.x, y: b.y, t: 0.22 });
  for (let i = G.trails.length - 1; i >= 0; i--) {
    G.trails[i].t -= dt;
    if (G.trails[i].t <= 0) G.trails.splice(i, 1);
  }
  for (let i = G.parts.length - 1; i >= 0; i--) {
    const p = G.parts[i];
    p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 3 * dt;
    if (p.t <= 0) G.parts.splice(i, 1);
  }
  for (let i = G.fx.length - 1; i >= 0; i--) { G.fx[i].t -= dt; if (G.fx[i].t <= 0) G.fx.splice(i, 1); }

  draw();
  updateHud();
}
requestAnimationFrame(loop);

// ---------- 特效原语 ----------
function burst(x, y, color, n = 8, spd = 2.2) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (0.4 + Math.random()) * spd;
    G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.3 + Math.random() * 0.3, color, r: 0.05 + Math.random() * 0.06 });
  }
}
function beam(bl, m, color) {
  G.fx.push({ kind: 'beam', x1: bl.col + 0.5, y1: bl.row + 0.5, x2: m.col + 0.5, y2: Math.max(0.15, m.y), color, t: 0.15 });
}
function lightning(bl, m) {
  G.fx.push({ kind: 'bolt', x1: bl.col + 0.5, y1: bl.row + 0.5, x2: m.col + 0.5, y2: Math.max(0.15, m.y), t: 0.2 });
}
function floatText(x, y, text, color) {
  G.fx.push({ kind: 'text', x, y, text, color, t: 0.9 });
}
function flashRed() {
  G.fx.push({ kind: 'flash', color: 'rgba(244,63,94,0.35)', t: 0.3 });
}

// ---------- 精灵缓存（预渲染，替代每帧 shadowBlur，手机更流畅） ----------
const SPR = { cell: 0, towers: {}, monsters: {}, ball: null, glow: null, bg: null, wall: null, stripePat: null };
function buildSprites() {
  if (SPR.cell === cell && SPR.bg) return;
  SPR.cell = cell;
  SPR.towers = {}; SPR.monsters = {};
  for (const id of Object.keys(BLOCK_TYPES)) SPR.towers[id] = makeTowerSprite(id);
  SPR.monsters.normal = [0, 1, 2].map(v => makeMonsterSprite(false, v));
  SPR.monsters.boss = makeMonsterSprite(true, 0);
  // 兵种精灵（OVERNIGHT-002）：每个兵种独立外观
  SPR.monsters.types = {};
  for (const id of ENEMY_LIST) SPR.monsters.types[id] = makeEtypeSprite(id);
  SPR.ball = makeBallSprite();
  SPR.glow = makeGlowSprite();
  SPR.wall = makeWallSprite();
  const stripes = makeStripes();
  SPR.stripePat = ctx.createPattern(stripes, 'repeat');
  SPR.bg = makeBgSprite();
}
// 2x 超采样画布，drawImage 时缩回 1x，Retina 下依然锐利
function spriteCtx(px) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.ceil(px * 2)); c.height = Math.max(2, Math.ceil(px * 2));
  const g = c.getContext('2d');
  g.scale(2, 2);
  return { c, g };
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function roundRect(x, y, w, h, r) { rr(ctx, x, y, w, h, r); }

// 塔精灵：底板统一（深色圆角 + 类型色描边 + 顶缘高光），图形按类型给独立剪影
function makeTowerSprite(id) {
  const t = BLOCK_TYPES[id];
  const { c, g } = spriteCtx(cell);
  const pad = 3, w = cell - pad * 2, r = Math.max(4, cell * 0.16);
  const bgGrad = g.createLinearGradient(0, pad, 0, pad + w);
  bgGrad.addColorStop(0, '#1e293b'); bgGrad.addColorStop(1, '#0f172a');
  g.fillStyle = bgGrad;
  rr(g, pad, pad, w, w, r); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1;
  rr(g, pad + 1.5, pad + 1.5, w - 3, w - 3, Math.max(2, r - 1)); g.stroke();
  g.strokeStyle = t.color; g.lineWidth = 2;
  rr(g, pad, pad, w, w, r); g.stroke();
  // 类型图形
  g.save();
  g.translate(cell / 2, cell / 2);
  g.strokeStyle = t.color; g.fillStyle = t.color;
  g.lineWidth = Math.max(1.6, cell * 0.055); g.lineCap = 'round'; g.lineJoin = 'round';
  const s = cell * 0.26;
  if (id === 'archer') { // 弓 + 弦 + 箭
    g.beginPath(); g.arc(-s * 0.2, 0, s, -Math.PI / 2.6, Math.PI / 2.6); g.stroke();
    const ax = -s * 0.2;
    g.beginPath();
    g.moveTo(ax + Math.cos(-Math.PI / 2.6) * s, Math.sin(-Math.PI / 2.6) * s);
    g.lineTo(ax + Math.cos(Math.PI / 2.6) * s, Math.sin(Math.PI / 2.6) * s);
    g.stroke();
    g.beginPath();
    g.moveTo(-s * 0.7, 0); g.lineTo(s * 0.9, 0);
    g.moveTo(s * 0.9, 0); g.lineTo(s * 0.45, -s * 0.35);
    g.moveTo(s * 0.9, 0); g.lineTo(s * 0.45, s * 0.35);
    g.stroke();
  } else if (id === 'cannon') { // 炮座 + 炮管
    g.beginPath(); g.arc(0, s * 0.35, s * 0.75, 0, Math.PI * 2); g.fill();
    rr(g, -s * 0.28, -s * 1.0, s * 0.56, s * 1.3, s * 0.2); g.fill();
    g.fillStyle = 'rgba(15,23,42,0.7)';
    g.beginPath(); g.arc(0, -s * 1.0, s * 0.2, 0, Math.PI * 2); g.fill();
  } else if (id === 'ice') { // 六向雪花
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * s, Math.sin(a) * s); g.stroke();
      g.beginPath();
      g.moveTo(Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62);
      g.lineTo(Math.cos(a) * s * 0.62 + Math.cos(a - 0.5) * s * 0.3, Math.sin(a) * s * 0.62 + Math.sin(a - 0.5) * s * 0.3);
      g.stroke();
    }
    g.beginPath(); g.arc(0, 0, s * 0.18, 0, Math.PI * 2); g.fill();
  } else if (id === 'poison') { // 锥形毒瓶
    g.lineWidth = Math.max(1.4, cell * 0.05);
    g.beginPath();
    g.moveTo(-s * 0.26, -s * 0.95); g.lineTo(-s * 0.26, -s * 0.3);
    g.lineTo(-s * 0.8, s * 0.85); g.lineTo(s * 0.8, s * 0.85);
    g.lineTo(s * 0.26, -s * 0.3); g.lineTo(s * 0.26, -s * 0.95);
    g.stroke();
    g.beginPath();
    g.moveTo(-s * 0.55, s * 0.35); g.lineTo(s * 0.55, s * 0.35);
    g.lineTo(s * 0.8, s * 0.85); g.lineTo(-s * 0.8, s * 0.85);
    g.closePath(); g.fill();
    g.beginPath(); g.arc(0, s * 0.05, s * 0.12, 0, Math.PI * 2); g.fill();
  } else if (id === 'thor') { // 闪电
    g.beginPath();
    g.moveTo(s * 0.25, -s * 1.0); g.lineTo(-s * 0.45, s * 0.1); g.lineTo(-s * 0.02, s * 0.1);
    g.lineTo(-s * 0.3, s * 1.0); g.lineTo(s * 0.5, -s * 0.15); g.lineTo(s * 0.05, -s * 0.15);
    g.closePath(); g.fill();
  } else if (id === 'missile') { // 导弹：弹体 + 尾翼 + 尾焰
    g.beginPath();
    g.moveTo(0, -s * 1.0);
    g.quadraticCurveTo(s * 0.32, -s * 0.4, s * 0.32, s * 0.3);
    g.lineTo(-s * 0.32, s * 0.3);
    g.quadraticCurveTo(-s * 0.32, -s * 0.4, 0, -s * 1.0);
    g.closePath(); g.fill();
    g.beginPath(); // 尾翼
    g.moveTo(-s * 0.32, s * 0.1); g.lineTo(-s * 0.62, s * 0.75); g.lineTo(-s * 0.32, s * 0.5);
    g.moveTo(s * 0.32, s * 0.1); g.lineTo(s * 0.62, s * 0.75); g.lineTo(s * 0.32, s * 0.5);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(251,146,60,0.9)'; // 尾焰
    g.beginPath();
    g.moveTo(-s * 0.2, s * 0.42); g.lineTo(0, s * 1.05); g.lineTo(s * 0.2, s * 0.42);
    g.closePath(); g.fill();
  } else if (id === 'medic') { // 医疗站：圆底 + 十字
    g.beginPath(); g.arc(0, 0, s * 0.85, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    const w = s * 0.24;
    rr(g, -w / 2, -s * 0.55, w, s * 1.1, w * 0.4); g.fill();
    rr(g, -s * 0.55, -w / 2, s * 1.1, w, w * 0.4); g.fill();
  } else { // 2026-12-07 r2修复②：新塔统一徽章底板——暗色圆盘+类型色环，emoji 收敛为徽章图形，与手绘老塔同版面不再风格断层
    const R = cell * 0.30;
    g.fillStyle = 'rgba(15,23,42,0.78)';
    g.beginPath(); g.arc(0, cell * 0.02, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = t.color; g.lineWidth = Math.max(1.5, cell * 0.045);
    g.beginPath(); g.arc(0, cell * 0.02, R, 0, Math.PI * 2); g.stroke();
    g.font = `${Math.round(cell * 0.34)}px serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t.icon, 0, cell * 0.04);
  }
  g.restore();
  return c;
}

// 怪物精灵：Q版哥布林——绿皮大头、招风大耳、橙瞳獠牙、棕色皮甲；BOSS 猩红
const MONSTER_PALETTES = [
  { base: '#9ccc65', shade: '#7cb342', deep: '#558b2f', line: '#2e4d1f' }, // 经典绿
  { base: '#5eead4', shade: '#14b8a6', deep: '#0f766e', line: '#134e4a' }, // 幽潭青
  { base: '#d9f99d', shade: '#a3e635', deep: '#4d7c0f', line: '#1a2e05' }, // 嫩芽绿
];
const BOSS_PALETTE = { base: '#fda4af', shade: '#f43f5e', deep: '#be123c', line: '#4c0519' };
function makeMonsterSprite(boss, variant) {
  const size = Math.ceil(cell * (boss ? 0.9 : 0.78));
  const { c, g } = spriteCtx(size);
  const cx = size / 2, cy = size * 0.52, R = size * 0.28;
  const P = boss ? BOSS_PALETTE : MONSTER_PALETTES[variant % MONSTER_PALETTES.length];
  const lw = Math.max(2, size * 0.055); // 纸片感粗描边
  g.lineJoin = 'round'; g.lineCap = 'round';

  // 身体：棕色皮甲小身子（画在头后面）
  const bw = R * 1.05;
  g.beginPath();
  g.moveTo(cx - bw * 0.55, cy + R * 0.6);
  g.lineTo(cx + bw * 0.55, cy + R * 0.6);
  g.lineTo(cx + bw * 0.72, cy + R * 1.85);
  g.lineTo(cx - bw * 0.72, cy + R * 1.85);
  g.closePath();
  g.fillStyle = '#795548'; g.fill();
  g.strokeStyle = P.line; g.lineWidth = lw * 0.7; g.stroke();
  // 皮甲交叉绑带
  g.strokeStyle = '#deb887'; g.lineWidth = lw * 0.45;
  g.beginPath(); g.moveTo(cx - R * 0.26, cy + R * 0.8); g.lineTo(cx + R * 0.26, cy + R * 1.4); g.stroke();
  g.beginPath(); g.moveTo(cx + R * 0.26, cy + R * 0.8); g.lineTo(cx - R * 0.26, cy + R * 1.4); g.stroke();

  // 招风大耳：尖耳平涂 + 内耳分格
  for (const dir of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + dir * R * 0.72, cy - R * 0.15);
    g.lineTo(cx + dir * R * 1.8, cy - R * 0.8);
    g.lineTo(cx + dir * R * 1.5, cy + R * 0.6);
    g.closePath();
    g.fillStyle = P.base; g.fill();
    g.strokeStyle = P.line; g.lineWidth = lw * 0.7; g.stroke();
    g.beginPath();
    g.moveTo(cx + dir * R * 0.88, cy - R * 0.12);
    g.lineTo(cx + dir * R * 1.5, cy - R * 0.58);
    g.lineTo(cx + dir * R * 1.32, cy + R * 0.32);
    g.closePath();
    g.fillStyle = '#f8b195'; g.fill();
  }

  // 头：大头团子，平涂 + 硬边阴影分格
  const headPath = () => {
    g.beginPath();
    g.ellipse(cx, cy, R * 0.98, R * 0.95, 0, 0, Math.PI * 2);
  };
  headPath(); g.fillStyle = P.base; g.fill();
  g.save(); headPath(); g.clip();
  g.fillStyle = P.shade;
  g.beginPath(); g.ellipse(cx + R * 0.5, cy + R * 0.72, R * 1.1, R * 0.8, 0, 0, Math.PI * 2); g.fill();
  g.restore();
  headPath(); g.strokeStyle = P.line; g.lineWidth = lw; g.stroke();

  // 深色乱毛盖
  g.beginPath();
  g.moveTo(cx - R * 0.95, cy - R * 0.12);
  g.quadraticCurveTo(cx - R * 1.05, cy - R * 1.2, cx, cy - R * 1.18);
  g.quadraticCurveTo(cx + R * 1.05, cy - R * 1.2, cx + R * 0.95, cy - R * 0.12);
  g.quadraticCurveTo(cx + R * 0.55, cy - R * 0.6, cx + R * 0.2, cy - R * 0.38);
  g.quadraticCurveTo(cx - R * 0.3, cy - R * 0.75, cx - R * 0.62, cy - R * 0.3);
  g.closePath();
  g.fillStyle = boss ? '#7f1d1d' : '#33691e'; g.fill();
  g.strokeStyle = P.line; g.lineWidth = lw * 0.6; g.stroke();

  // Q版大眼：白底 + 橙瞳 + 双高光，短怒眉
  const ey = cy - R * 0.02;
  for (const dir of [-1, 1]) {
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(cx + dir * R * 0.36, ey, R * 0.26, R * 0.3, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = P.line; g.lineWidth = lw * 0.6; g.stroke();
    g.fillStyle = '#f59e0b';
    g.beginPath(); g.arc(cx + dir * R * 0.36, ey + R * 0.04, R * 0.15, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1c1917';
    g.beginPath(); g.arc(cx + dir * R * 0.36, ey + R * 0.05, R * 0.09, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath(); g.arc(cx + dir * R * 0.3, ey - R * 0.06, R * 0.055, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + dir * R * 0.42, ey + R * 0.12, R * 0.03, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = P.line; g.lineWidth = lw * 0.9;
  for (const dir of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + dir * R * 0.14, ey - R * 0.38);
    g.lineTo(cx + dir * R * 0.56, ey - R * 0.52);
    g.stroke();
  }

  // 鼻子 + 嘴 + 小獠牙
  g.fillStyle = P.shade;
  g.beginPath(); g.ellipse(cx, ey + R * 0.34, R * 0.09, R * 0.07, 0, 0, Math.PI * 2); g.fill();
  const my = cy + R * 0.46;
  g.strokeStyle = P.line; g.lineWidth = lw * 0.7;
  g.beginPath(); g.arc(cx, my - R * 0.08, R * 0.26, 0.3, Math.PI - 0.3); g.stroke();
  g.fillStyle = '#fff';
  for (const dir of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + dir * R * 0.16 - R * 0.05, my - R * 0.04);
    g.lineTo(cx + dir * R * 0.16, my + R * 0.12);
    g.lineTo(cx + dir * R * 0.16 + R * 0.05, my - R * 0.04);
    g.closePath(); g.fill();
  }
  return c;
}

// 兵种精灵（OVERNIGHT-002 G1）：基础怪 + 兵种色环 + 兵种图标角标
function makeEtypeSprite(etype) {
  const base = makeMonsterSprite(false, 0);
  const t = ENEMY_TYPES[etype];
  const { c, g } = spriteCtx(cell);
  g.drawImage(base, 0, 0, cell, cell);
  g.strokeStyle = t.color; g.lineWidth = Math.max(2, cell * 0.06);
  g.beginPath(); g.arc(cell / 2, cell / 2, cell * 0.44, 0, Math.PI * 2); g.stroke();
  // 2026-12-07 r2修复①：角标内移缩小留边距——emoji 字形上缘不再越出精灵画布被削平
  g.font = `${cell * 0.26}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(t.icon, cell * 0.78, cell * 0.27);
  return c;
}

// 弹珠：暖金渐变 + 高光点
function makeBallSprite() {
  const d = Math.ceil(BALL_R() * cell * 2) + 4;
  const { c, g } = spriteCtx(d);
  const cx = d / 2, r = BALL_R() * cell;
  const grad = g.createRadialGradient(cx - r * 0.35, cx - r * 0.4, r * 0.15, cx, cx, r);
  grad.addColorStop(0, '#fffbeb'); grad.addColorStop(0.55, '#fcd34d'); grad.addColorStop(1, '#d97706');
  g.fillStyle = grad;
  g.beginPath(); g.arc(cx, cx, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(120,53,15,0.8)'; g.lineWidth = 1;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.arc(cx - r * 0.35, cx - r * 0.45, r * 0.22, 0, Math.PI * 2); g.fill();
  return c;
}
// 弹珠光晕（预渲染，替代每帧 shadowBlur）
function makeGlowSprite() {
  const d = Math.ceil(BALL_R() * cell * 6);
  const { c, g } = spriteCtx(d);
  const cx = d / 2;
  const grad = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0, 'rgba(251,191,36,0.5)');
  grad.addColorStop(0.4, 'rgba(251,191,36,0.16)');
  grad.addColorStop(1, 'rgba(251,191,36,0)');
  g.fillStyle = grad; g.fillRect(0, 0, d, d);
  return c;
}
// 墙格：石砖 + 顶缘高光
function makeWallSprite() {
  const { c, g } = spriteCtx(cell);
  g.fillStyle = '#334155';
  g.fillRect(0, 0, cell, cell);
  g.strokeStyle = 'rgba(15,23,42,0.9)'; g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, cell * 0.5); g.lineTo(cell, cell * 0.5);
  g.moveTo(cell * 0.5, 0); g.lineTo(cell * 0.5, cell * 0.5);
  g.moveTo(cell * 0.25, cell * 0.5); g.lineTo(cell * 0.25, cell);
  g.moveTo(cell * 0.75, cell * 0.5); g.lineTo(cell * 0.75, cell);
  g.stroke();
  g.strokeStyle = 'rgba(226,232,240,0.35)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, 1); g.lineTo(cell, 1); g.stroke();
  return c;
}
// 漏怪警戒条：红黑斜纹
function makeStripes() {
  const h = Math.max(5, Math.round(cell * 0.14));
  const c = document.createElement('canvas');
  c.width = 24; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(244,63,94,0.5)';
  g.fillRect(0, 0, 24, h);
  g.fillStyle = 'rgba(15,23,42,0.9)';
  for (let x = -h * 2; x < 24 + h * 2; x += h * 2) {
    g.beginPath();
    g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h * 2, 0); g.lineTo(x + h, h);
    g.closePath(); g.fill();
  }
  return c;
}
// 背景：渐变 + 星点 + 暗角（预渲染一次）
function makeBgSprite() {
  const w = cell * MC(), h = cell * MR();
  const c = document.createElement('canvas');
  c.width = Math.max(2, w); c.height = Math.max(2, h);
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0d1330'); bg.addColorStop(1, '#151d3d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgba(148,163,184,0.35)';
  for (let i = 0; i < Math.round(w * h / 9000); i++) {
    g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
  }
  const vg = g.createRadialGradient(w / 2, h * 0.42, Math.min(w, h) * 0.3, w / 2, h * 0.5, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.4)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  return c;
}

// 星级角标：小五角星
function drawStar(x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#fbbf24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,53,15,0.9)'; ctx.lineWidth = 0.8; ctx.stroke();
}

// ---------- 渲染 ----------
function draw() {
  const w = cell * MC(), h = cell * MR();
  // 整画布清除（2026-12-13 用户反馈：打完一局回主菜单，画布还停在上局大地图尺寸，
  // 只按当前棋盘清屏会在右侧/顶部残留上一局的塔、怪和血条）
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (G.screen === 'menu') return;
  buildSprites();

  // 背景（预渲染：渐变 + 星点 + 暗角）
  ctx.drawImage(SPR.bg, 0, 0, w, h);

  // 棋盘格 + 网格（低对比，不抢主体）
  ctx.fillStyle = 'rgba(148,163,184,0.045)';
  for (let c = 0; c < MC(); c++) for (let r2 = 0; r2 < MR(); r2++) {
    if ((c + r2) % 2 === 0) ctx.fillRect(c * cell, r2 * cell, cell, cell);
  }
  ctx.strokeStyle = 'rgba(148,163,184,0.08)'; ctx.lineWidth = 1;
  for (let c = 1; c < MC(); c++) { ctx.beginPath(); ctx.moveTo(c * cell, 0); ctx.lineTo(c * cell, h); ctx.stroke(); }
  for (let r2 = 1; r2 < MR(); r2++) { ctx.beginPath(); ctx.moveTo(0, r2 * cell); ctx.lineTo(w, r2 * cell); ctx.stroke(); }

  // 幸运格（动态棋盘 2026-12-06 P1）：金色微光 + ✨，塔在上面伤害×1.5
  if (G.luckyCells && G.luckyCells.length) {
    const glow = 0.12 + 0.08 * Math.sin(G.time * 4);
    for (const [c, r2] of G.luckyCells) {
      ctx.fillStyle = `rgba(251,191,36,${glow.toFixed(3)})`;
      ctx.fillRect(c * cell + 2, r2 * cell + 2, cell - 4, cell - 4);
      ctx.strokeStyle = 'rgba(251,191,36,0.6)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(c * cell + 2, r2 * cell + 2, cell - 4, cell - 4);
      ctx.font = `${cell * 0.3}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('✨', (c + 0.78) * cell, (r2 + 0.22) * cell);
    }
  }

  // 自定义地图：塔区高亮 + 石砖墙 + 玩家位 + 带箭头的路径
  if (G.cmap) {
    if (G.cmap.towerCells && G.cmap.towerCells.length) {
      ctx.fillStyle = 'rgba(74,222,128,0.08)';
      ctx.strokeStyle = 'rgba(74,222,128,0.3)'; ctx.lineWidth = 1;
      for (const [c, r2] of G.cmap.towerCells) {
        ctx.fillRect(c * cell + 2, r2 * cell + 2, cell - 4, cell - 4);
        ctx.strokeRect(c * cell + 2, r2 * cell + 2, cell - 4, cell - 4);
      }
    }
    if (G.cmap.walls && G.cmap.walls.length) {
      for (const [c, r2] of G.cmap.walls) ctx.drawImage(SPR.wall, c * cell, r2 * cell, cell, cell);
    }
    if (G.cmap.playerAreas && G.cmap.playerAreas.length) {
      // 玩家区域：每人一种颜色的半透明底 + 编号，球只在自己颜色的区域里弹
      const PCOLORS = ['#38bdf8', '#f472b6', '#a78bfa', '#fb923c', '#4ade80', '#facc15', '#f43f5e', '#2dd4bf'];
      ctx.font = `bold ${cell * 0.26}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      G.cmap.playerAreas.forEach((area, i) => {
        if (!Array.isArray(area) || !area.length) return;
        const col = PCOLORS[i % PCOLORS.length];
        ctx.fillStyle = col + '30'; ctx.strokeStyle = col + '88'; ctx.lineWidth = 1.5;
        let first = null;
        for (const [c, r2] of area) {
          if (!first || r2 < first[1] || (r2 === first[1] && c < first[0])) first = [c, r2];
          ctx.fillRect(c * cell + 1, r2 * cell + 1, cell - 2, cell - 2);
          ctx.strokeRect(c * cell + 1, r2 * cell + 1, cell - 2, cell - 2);
        }
        ctx.fillStyle = col;
        ctx.fillText('P' + (i + 1), (first[0] + 0.5) * cell, (first[1] + 0.5) * cell);
      });
    } else if (G.cmap.players && G.cmap.players.length) {
      const PCOLORS = ['#38bdf8', '#f472b6', '#a78bfa', '#fb923c', '#4ade80', '#facc15', '#f43f5e', '#2dd4bf'];
      ctx.font = `bold ${cell * 0.26}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      G.cmap.players.forEach(([c, r2], i) => {
        const px = (c + 0.5) * cell, py = (r2 + 0.5) * cell;
        ctx.fillStyle = 'rgba(15,23,42,0.85)';
        ctx.beginPath(); ctx.arc(px, py, cell * 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = PCOLORS[i % PCOLORS.length]; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = PCOLORS[i % PCOLORS.length];
        ctx.fillText('P' + (i + 1), px, py);
      });
    }
    const P = myRoute();
    // 对战有两条路时：对手的路线淡蓝虚线画出来，看得见但走的是自己的路
    if (G.mp.dual || (G.mp.on && !G.mp.coop && G.cmap)) {
      const OP = routeFor(G.cmap, G.mp.myIdx === 1 ? 0 : 1);
      if (OP && OP !== P) {
        ctx.strokeStyle = 'rgba(56,189,248,0.28)'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo((OP[0][0] + 0.5) * cell, (OP[0][1] + 0.5) * cell);
        for (let i = 1; i < OP.length; i++) ctx.lineTo((OP[i][0] + 0.5) * cell, (OP[i][1] + 0.5) * cell);
        ctx.stroke(); ctx.setLineDash([]);
      }
    }
    ctx.strokeStyle = 'rgba(251,191,36,0.5)'; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo((P[0][0] + 0.5) * cell, (P[0][1] + 0.5) * cell);
    for (let i = 1; i < P.length; i++) ctx.lineTo((P[i][0] + 0.5) * cell, (P[i][1] + 0.5) * cell);
    ctx.stroke(); ctx.setLineDash([]);
    // 路径方向箭头
    ctx.fillStyle = 'rgba(251,191,36,0.85)';
    const as = Math.max(3.5, cell * 0.11);
    for (let i = 0; i < P.length - 1; i++) {
      const [x1, y1] = P[i], [x2, y2] = P[i + 1];
      const segLen = Math.max(0.001, Math.hypot(x2 - x1, y2 - y1));
      const n = Math.max(1, Math.round(segLen));
      const ang = Math.atan2(y2 - y1, x2 - x1);
      for (let k = 0.5; k < n; k += 1) {
        const t = k / segLen;
        const px = (x1 + (x2 - x1) * t + 0.5) * cell, py = (y1 + (y2 - y1) * t + 0.5) * cell;
        ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
        ctx.beginPath(); ctx.moveTo(as, 0); ctx.lineTo(-as * 0.75, -as * 0.9); ctx.lineTo(-as * 0.75, as * 0.9);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    // 起点（绿）与终点（红）
    ctx.font = `${cell * 0.4}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🚪', (P[0][0] + 0.5) * cell, (P[0][1] + 0.5) * cell);
    ctx.fillText('🏠', (P[P.length - 1][0] + 0.5) * cell, (P[P.length - 1][1] + 0.5) * cell);
  }

  // 底线：警戒斜纹
  const stripeH = Math.max(5, Math.round(cell * 0.14));
  ctx.fillStyle = SPR.stripePat;
  ctx.fillRect(0, h - stripeH, w, stripeH);

  // 方块（预渲染精灵 + 星级 + 冷却）
  for (const bl of G.blocks) {
    const x = bl.col * cell, y = bl.row * cell;
    const sel = G.sel && G.sel.kind === 'block' && G.sel.ref === bl;
    if (sel) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
      rr(ctx, x + 1.5, y + 1.5, cell - 3, cell - 3, Math.max(4, cell * 0.16));
      ctx.stroke();
    }
    ctx.drawImage(SPR.towers[bl.type], x, y, cell, cell);
    for (let s = 0; s < bl.star; s++) drawStar(x + cell - 9 - s * 9, y + 9, 3.4);
    if (bl.cd > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      rr(ctx, x + 3, y + 3, cell - 6, (cell - 6) * (bl.cd / BLOCK_COOLDOWN), 6);
      ctx.fill();
    }
    // 被自爆震瘫的塔（OVERNIGHT-002）：灰罩 + 💫
    if ((bl.stunT || 0) > 0) {
      ctx.fillStyle = 'rgba(100,116,139,0.5)';
      rr(ctx, x + 2, y + 2, cell - 4, cell - 4, 6); ctx.fill();
      ctx.font = `${cell * 0.3}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('💫', x + cell / 2, y + cell / 2);
    }
  }

  // 怪物：贴地阴影 + 呼吸挤压 + 受击白闪 + 血条（OVERNIGHT-002：兵种外观/隐身/护盾/预警）
  for (const m of G.monsters) {
    const x = m.col * cell + cell / 2, y = m.y * cell;
    const r = cell * (m.boss ? 0.38 : 0.3);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(x, y + r * 1.05, r * 0.75, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    const wob = 1 + 0.05 * Math.sin(G.time * 10 + (m.seed || 0));
    let spr;
    if (m.boss) spr = SPR.monsters.boss;
    else if (m.etype && SPR.monsters.types && SPR.monsters.types[m.etype]) spr = SPR.monsters.types[m.etype];
    else {
      const vlist = SPR.monsters.normal;
      spr = vlist[Math.floor(((m.seed || 0) / (Math.PI * 2)) * vlist.length) % vlist.length];
    }
    const dsz = cell * (m.boss ? 0.9 : 0.78);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 / wob, wob);
    if (m.stealthed) ctx.globalAlpha = 0.3; // 隐身：半透明（OVERNIGHT-002）
    ctx.drawImage(spr, -dsz / 2, -dsz / 2, dsz, dsz);
    ctx.globalAlpha = 1;
    if ((m.hitT || 0) > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.75, m.hitT / 0.12 * 0.75)})`;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if ((m.slowT || 0) > 0) {
      ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 2; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    // 护盾（OVERNIGHT-002）：蓝色弧环
    if ((m.shield || 0) > 0) {
      ctx.strokeStyle = 'rgba(96,165,250,0.85)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, r + 5.5, -0.25 * Math.PI, 1.25 * Math.PI); ctx.stroke();
    }
    // BOSS技能预警（OVERNIGHT-002 G6）：红色脉冲环 + ⚠️
    if ((m._tele || 0) > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(G.time * 12);
      ctx.strokeStyle = `rgba(244,63,94,${0.4 + 0.5 * pulse})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, r + 8 + pulse * 3, 0, Math.PI * 2); ctx.stroke();
      ctx.font = `${cell * 0.3}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⚠️', x, y - r - Math.max(cell * 0.62, 34)); /* 2026-12-07 r2修复⑦：预警上移，避开词缀/名条 */
    }
    const bw = cell * 0.7, ratio = Math.max(0, m.hp / m.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    rr(ctx, x - bw / 2, y - r - 9, bw, 4.5, 2); ctx.fill();
    ctx.fillStyle = ratio > 0.5 ? '#4ade80' : ratio > 0.25 ? '#facc15' : '#f43f5e';
    if (ratio > 0) { rr(ctx, x - bw / 2, y - r - 9, Math.max(2, bw * ratio), 4.5, 2); ctx.fill(); }
    // 词缀角标（OVERNIGHT-002 G3）：血条上方显示词缀图标（兼容旧单词缀字段）
    const affList = m.affixes && m.affixes.length ? m.affixes : (m.affix ? [m.affix] : []);
    if (affList.length) {
      ctx.font = `${cell * 0.24}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      affList.forEach((a, i) => {
        const info = ELITE_AFFIXES[a] || AFFIXES[a];
        if (info) ctx.fillText(info.icon, x + (i - (affList.length - 1) / 2) * cell * 0.26, y - r - Math.max(cell * 0.34, 19)); /* 2026-12-07 r2修复⑦：词缀微升，避开血条 */
      });
    }
    // BOSS名条（OVERNIGHT-002 G6）
    if (m.bossType && BOSSES[m.bossType]) {
      ctx.font = `bold ${cell * 0.2}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = BOSSES[m.bossType].color;
      ctx.fillText(BOSSES[m.bossType].icon + BOSSES[m.bossType].name, x, y - r - Math.max(cell * 0.86, 50)); /* 2026-12-07 r2修复⑦：名条置顶，四层文字不再叠写 */
    }
  }

  // 弹珠拖尾
  for (const p of G.trails) {
    const k = p.t / 0.22;
    ctx.globalAlpha = k * 0.3;
    ctx.fillStyle = '#fcd34d';
    ctx.beginPath(); ctx.arc(p.x * cell, p.y * cell, BALL_R() * cell * k * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 球（光晕 + 精灵）
  for (const b of G.balls) {
    const bx = b.x * cell, by = b.y * cell;
    const gs = SPR.glow.width / 2, bs = SPR.ball.width / 2;
    ctx.drawImage(SPR.glow, bx - gs / 2, by - gs / 2, gs, gs);
    ctx.drawImage(SPR.ball, bx - bs / 2, by - bs / 2, bs, bs);
  }
  // 人机的球（2026-12-16）：对面也在用自己的球撞塔开火，看得见才像真人在玩
  if (G.botBall && (G.mp.bot || (G.mp.coop && G.mp.botMate))) {
    const bx = G.botBall.x * cell, by = G.botBall.y * cell;
    const gs = SPR.glow.width / 2, bs = SPR.ball.width / 2;
    ctx.drawImage(SPR.glow, bx - gs / 2, by - gs / 2, gs, gs);
    ctx.drawImage(SPR.ball, bx - bs / 2, by - bs / 2, bs, bs);
  }

  // 粒子
  for (const p of G.parts) {
    ctx.globalAlpha = Math.min(1, p.t * 3);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x * cell, p.y * cell, p.r * cell, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 特效
  for (const f of G.fx) {
    if (f.kind === 'beam') {
      const a = f.t / 0.15;
      ctx.globalAlpha = a * 0.35; ctx.strokeStyle = f.color; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(f.x1 * cell, f.y1 * cell); ctx.lineTo(f.x2 * cell, f.y2 * cell); ctx.stroke();
      ctx.globalAlpha = a; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(f.x1 * cell, f.y1 * cell); ctx.lineTo(f.x2 * cell, f.y2 * cell); ctx.stroke();
    } else if (f.kind === 'bolt') {
      ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 3; ctx.globalAlpha = f.t / 0.2;
      ctx.beginPath();
      const x1 = f.x1 * cell, y1 = f.y1 * cell, x2 = f.x2 * cell, y2 = f.y2 * cell;
      ctx.moveTo(x1, y1);
      for (let i = 1; i <= 4; i++) {
        const tt = i / 4;
        ctx.lineTo(x1 + (x2 - x1) * tt + (Math.random() - 0.5) * 10, y1 + (y2 - y1) * tt);
      }
      ctx.stroke();
    } else if (f.kind === 'text') {
      ctx.globalAlpha = Math.min(1, f.t * 2);
      ctx.fillStyle = f.color; ctx.font = `bold ${cell * 0.28}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x * cell, (f.y - (0.9 - f.t) * 0.8) * cell);
    } else if (f.kind === 'flash') {
      ctx.globalAlpha = f.t / 0.3;
      ctx.fillStyle = f.color; ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 1;
  }
}
// BALL_R 是常量，包一层函数避免与局部变量冲突
function BALL_R() { return 0.18; }


// ---------- 提示 ----------
let toastTimer = null;
function toast(msg, dur = 1800) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), dur);
}

// ---------- 开始 / 结束 ----------
function resetGame() {
  G.life = START_LIFE; G.lifeMax = START_LIFE; G.wave = 0;
  // 自定义地图可指定初始金币（10~1000），没带则用默认
  G.gold = (G.cmap && Number.isFinite(G.cmap.startGold)) ? G.cmap.startGold : START_GOLD;
  G.blocks = []; G.balls = []; G.monsters = []; G.parts = []; G.fx = []; G.trails = [];
  G.botBall = null; // 人机的球每局重开
  G.pending = []; G.sel = null; G.kills = 0; G.dmgDealt = {};
  // 2026-12-06 P0：SP/升级/施压计数每局清零；P1：遗物/事件/合成计数同步清零
  G.sp = 0; G.invadeKills = 0; G.upgradeOffer = null;
  G.buffs = { dmg: 0, cd: 0, speed: 0, life: 0, gacha: 0, sp: 0 };
  G.relics = []; G.relicOffer = null; G.featherUsed = false; G.vampCount = 0;
  G.luckyCells = []; G.evoChoice = null; G.mergeCount = 0;
  G.surgeNext = false; G.surgeActive = false; G.frenzyNext = false; G.endless = false;
  // 敌军战术生态（OVERNIGHT-002）：波次种子、事件与图鉴逐局快照
  G.waveSeed = (Date.now() & 0xffffffff) >>> 0;
  G.waveEvents = []; G.fogT = 0; G.chillT = 0; G.wavePreview = null;
  G._codex0 = JSON.parse(JSON.stringify(G.codex));
  hidePreview();
  $('upgradeOv').classList.add('hide');
  $('relicOv').classList.add('hide');
  $('evoOv').classList.add('hide');
  G.mp.over = false; G.mp.oppLife = G.mp.bot ? BOT_LIFE : null; G.mp.oppWave = null; G.mp.mateDead = false;
  // 开局发球：自定义地图画了玩家位置时，每人一颗、只在各自区域内随机出现；经典模式按 START_BALLS
  // （2026-12-04 修复：单球改动后 balls 被清空无人补，游戏无球可玩）
  // 合作模式：只发自己那颗球，队友的球队友自己发
  if (cmapZones.length) {
    // 联机（1V1/合作）只发自己区域那颗球；单机试玩各区域各一颗
    const idxs = G.mp.on ? [G.mp.myIdx] : cmapZones.map((_, i) => i);
    G.balls = idxs.map(i => { const nb = buffedLaunch(G.rng, cmapZones[i]); nb.owner = i; return nb; });
  } else {
    for (let i = 0; i < START_BALLS; i++) G.balls.push(buffedLaunch(G.rng));
  }
  // 开局送5个白球（2026-12-14 用户定）：从阵容内的白卡层随机送5颗上場
  const whitePool = RARITY_TIERS[0].filter(t => G.deck.includes(t));
  for (let i = 0; i < 5; i++) {
    const type = whitePool.length ? whitePool[Math.floor(G.rng() * whitePool.length)] : RARITY_TIERS[0][0];
    placeCard({ type, rarity: 0, star: 1 });
  }
  G.reposT = 0;
  updateHud();
}
function startGame() {
  ensureDeck(); // 阵容不足5个时自动补齐（2026-12-06 P0）
  resetGame();
  G.screen = 'playing';
  menuEl.classList.add('hide');
  resultEl.classList.add('hide');
  resize();
  toast('🎯 点击【抽卡】获得方块，球撞到方块就会发动攻击！', 3500);
  // 合作模式队友端的第一波由房主消息驱动，不本地触发
  if (!(G.mp.coop && !G.mp.isHost)) setTimeout(() => startWave(1), 1200);
}
function finish(win) {
  G.screen = 'result';
  recordMatch(win); // 战绩统计（2026-12-09）：每局结束本地记录，菜单「📊 战绩」可查看/复制
  // 动态难度（2026-12-06 P1）：赢了升档、早期失利降档，影响后续怪物血量
  if (win) G.save.dd = Math.min(DD_RANGE, (G.save.dd || 0) + 1);
  else if (G.wave < 6) G.save.dd = Math.max(-DD_RANGE, (G.save.dd || 0) - 1);
  if (G.cmap && !G.mp.on) {
    // 单机试玩自定义图：成绩单独存，不污染经典模式纪录（1V1/人机用固定对战图，照常计入经典战绩）
    G.save.custom = G.save.custom || { wins: 0, kills: 0 };
    if (win) G.save.custom.wins++;
    G.save.custom.kills += G.kills;
  } else {
    G.save.bestWave = Math.max(G.save.bestWave, G.wave);
    if (win) G.save.wins++;
  }
  writeSave();
  if (G.mp.on && !G.mp.over) {
    G.mp.over = true;
    if (G.mp.coop) {
      // 合作：胜负由房主判定并通知队友
      if (G.mp.isHost) mpSend({ t: 'end', win });
    } else if (G.mp.coopInd) {
      // 独立棋盘合作（2026-12-06 P0）：自己通关=团队胜利；自己倒下=队友继续守
      mpSend(win ? { t: 'teamwin' } : { t: 'dead' });
    } else {
      mpSend(win ? { t: 'win' } : { t: 'lose' });
    }
  }
  SFX[win ? 'win' : 'lose']();
  const best = Object.entries(G.blocks).length
    ? [...G.blocks].sort((a, b) => (G.dmgDealt[b.type] || 0) - (G.dmgDealt[a.type] || 0))[0]
    : null;
  $('resTitle').textContent = win ? '🏆 通关胜利！' : '💀 基地失守';
  $('resTitle').style.color = win ? '#fbbf24' : '#f43f5e';
  $('resSub').textContent = G.cmap ? `自定义地图「${G.cmap.name}」` : (G.endless ? '♾️ 无尽模式' : G.mp.bot ? '⚡ 人机对战' : '经典 15 波');
  // 敌人战斗统计（OVERNIGHT-002 G7）：本局各兵种击杀/漏过
  const c0 = G._codex0 || { kills: {}, leaked: {} };
  const eTypes = new Set([...Object.keys(G.codex.kills), ...Object.keys(G.codex.leaked)]);
  const enemyLines = [...eTypes].filter(t => ENEMY_TYPES[t])
    .map(t => {
      const k = (G.codex.kills[t] || 0) - (c0.kills?.[t] || 0);
      const l = (G.codex.leaked[t] || 0) - (c0.leaked?.[t] || 0);
      if (k <= 0 && l <= 0) return '';
      return `<div>${ENEMY_TYPES[t].icon} ${ENEMY_TYPES[t].name}：击杀 <b>${k}</b>${l ? ` · 漏过 <b style="color:#f43f5e">${l}</b>` : ''}</div>`;
    }).join('');
  $('resStats').innerHTML = `
    <div>到达波次：<b>${G.wave}${G.endless ? '/♾️' : '/' + WAVES_TOTAL}</b></div>
    <div>击杀数：<b>${G.kills}</b></div>
    ${G.relics.length ? `<div>遗物：${G.relics.map(id => RELICS.find(r => r.id === id)).filter(Boolean).map(r => r.icon + r.name).join('、')}</div>` : ''}
    ${enemyLines ? `<div style="text-align:left;margin-top:6px">${enemyLines}</div>` : ''}
    <div>历史最高波次：<b>${G.save.bestWave}</b> · 通关 <b>${G.save.wins}</b> 次 · 累计击杀 <b>${G.save.kills}</b></div>
    ${G.mp.coop ? '<div>🤝 合作模式 · 与队友共守一片地图</div>'
      : G.mp.coopInd ? `<div>🛡️ 独立棋盘合作 · ${win ? '团队胜利！' : G.mp.mateDead ? '队友也已倒下' : '等待队友继续战斗…'}</div>`
      : G.mp.dual ? `<div>⚔️ 双路线对战 · 对手生命：<b>${G.mp.oppLife ?? '?'}</b></div>`
      : G.mp.on ? `<div>对手生命：<b>${G.mp.oppLife ?? '?'}</b></div>` : ''}`;
  // 无尽爬塔（2026-12-06 P1）：经典模式通关后可继续无尽
  $('endlessBtn').classList.toggle('hide', !(win && !G.cmap && !G.mp.on));
  resultEl.classList.remove('hide');
}
// 经典模式「开始游戏」已按用户 2026-12-13 要求从主菜单移除（背后的经典地图一并下线入口）；
// ?debug=1 / ?classic=1 时恢复显示，供自动化测试与内部验证走经典流程
if (/debug|classic|map=/.test(location.search)) $('startBtn').classList.remove('hide');
$('startBtn').onclick = () => { SFX.click(); G.mp.on = false; G.cmap = null; refreshCmapZones(); startGame(); };
// 自定义关卡入口已按用户 2026-12-11 要求移除；编辑器「试玩」仍走 ?map=1 进游戏
$('restartBtn').onclick = () => {
  SFX.click();
  if (G.mp.on) {
    if (G.mp.coop && !G.mp.isHost) { toast('合作模式由房主点「再来一局」', 2200); return; }
    if (G.mp.coop) {
      // 合作重开：房主发新种子，两人同步重开
      const seed = (Date.now() & 0xffffffff) >>> 0;
      mpSend({ t: 'restart', seed });
      G.rng = createRng(seed);
    } else if (G.mp.bot) {
      // 人机重开：重建人机状态，别把对手清没了（2026-12-14 用户反馈对面没人）
      G.mp = { ...freshMp(), on: true, bot: true, oppLife: BOT_LIFE, oppWave: null, myIdx: G.mp.myIdx };
    } else {
      const keepIdx = G.mp.myIdx;
      mpLeave();
      G.mp.myIdx = keepIdx; // 1V1重开保留自己的路线/区域（玩家二还是走path2）
    }
  }
  startGame(); // cmap 保留：自定义图再来一局还是同一张图
};
$('menuBtn').onclick = () => {
  SFX.click();
  if (G.mp.on) mpLeave();
  G.cmap = null;
  G.screen = 'menu';
  resize(); // 画布缩回经典尺寸，避免残留上局大地图的画布
  resultEl.classList.add('hide');
  menuEl.classList.remove('hide');
  refreshMenuStats();
};
// 无尽爬塔（2026-12-06 P1）：15波通关后继续守，波次无上限
$('endlessBtn').onclick = () => {
  SFX.click();
  G.endless = true;
  resultEl.classList.add('hide');
  G.screen = 'playing';
  G.interT = 1.4;
  toast('♾️ 无尽模式：看你能守到多少波！', 2600);
};

// ---------- 阵容模拟器（2026-12-06 P1） ----------
function refreshMenuStats() {
  const dd = G.save.dd || 0;
  $('menuBest').textContent = `最高波次 ${G.save.bestWave} · 通关 ${G.save.wins} 次 · 累计击杀 ${G.save.kills}`;
  // UI 4.0：顶部状态栏与战绩页数据卡同步
  const map = { bhTrophy: G.save.wins, bhBest: G.save.bestWave, statWins: G.save.wins, statBest: G.save.bestWave, statKills: G.save.kills };
  for (const [id, v] of Object.entries(map)) { const el = $(id); if (el) el.textContent = v; }
  $('menuBest').textContent += dd > 0 ? ' · 动态难度↑高' : dd < 0 ? ' · 动态难度↓低' : '';
}
$('simBtn').onclick = () => {
  SFX.click();
  renderSim();
  $('simOv').classList.remove('hide');
};
$('simCloseBtn').onclick = () => { SFX.click(); $('simOv').classList.add('hide'); };
$('simRollBtn').onclick = () => {
  SFX.gacha();
  renderSim(100);
};
function renderSim(rolls) {
  // 羁绊预览：按当前阵容算职业计数
  const n = classCounts(G.deck.map(t => ({ type: t })));
  const parts = [];
  for (const [cls, cnt] of Object.entries(n)) {
    if (!cnt) continue;
    const tier = cnt >= 4 ? '（4档·满）' : cnt >= 2 ? `（${cnt}档）` : '';
    parts.push(`${CLASSES[cls].name}×${cnt}${tier}`);
  }
  $('simSyn').innerHTML = `当前阵容羁绊：<b>${parts.join('　') || '无'}</b>`;
  if (!rolls) { $('simDist').innerHTML = ''; return; }
  const dist = simulateGacha(G.deck, createRng((Date.now() & 0xffffffff) >>> 0), rolls);
  const max = Math.max(...Object.values(dist));
  $('simDist').innerHTML = `<div style="margin-bottom:6px">模拟 ${rolls} 抽结果：</div>` + Object.entries(dist)
    .sort((a, b) => b[1] - a[1])
    .map(([t, c]) => {
      const info = BLOCK_TYPES[t];
      const w = Math.round(c / max * 100);
      return `<div style="display:flex;align-items:center;gap:8px;margin:3px 0;text-align:left">
        <span style="width:78px">${info.icon}${info.name}</span>
        <span style="flex:1;height:12px;background:rgba(148,163,184,0.15);border-radius:6px;overflow:hidden">
          <span style="display:block;height:100%;width:${w}%;background:${info.color}"></span></span>
        <span style="width:34px;text-align:right">${c}次</span></div>`;
    }).join('');
}

// ---------- 我的关卡库（2026-12-06 P1） ----------
const LIB_KEY = 'bhero_maps_v1';
function loadLib() {
  try { const l = JSON.parse(localStorage.getItem(LIB_KEY)); if (Array.isArray(l)) return l; } catch (e) {}
  return [];
}
function saveLib(lib) { try { localStorage.setItem(LIB_KEY, JSON.stringify(lib)); } catch (e) {} }
$('libBtn').onclick = () => { SFX.click(); renderLib(); $('libOv').classList.remove('hide'); };
$('libCloseBtn').onclick = () => { SFX.click(); $('libOv').classList.add('hide'); };
function renderLib() {
  const lib = loadLib();
  const box = $('libList');
  if (!lib.length) {
    box.innerHTML = '<p class="sub">关卡库还是空的<br>去地图编辑器画一张，点「📚 存入库」</p>';
    return;
  }
  box.innerHTML = '';
  lib.forEach((m, i) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;background:rgba(15,23,42,0.7);border:1px solid rgba(148,163,184,0.3);border-radius:10px;padding:8px 12px';
    row.innerHTML = `<span style="flex:1;text-align:left">🗺 <b>${m.name || '未命名'}</b> <small style="color:#64748b">${m.cols}×${m.rows}</small></span>`;
    const play = document.createElement('button');
    play.textContent = '▶ 试玩';
    play.style.cssText = 'background:rgba(74,222,128,0.15);border:1px solid #4ade80;border-radius:8px;color:#4ade80;font-size:13px;padding:6px 12px;cursor:pointer';
    play.onclick = () => {
      SFX.click();
      const err = validateMap(m);
      if (err) { toast('这张图数据有问题：' + err, 2400); return; }
      $('libOv').classList.add('hide');
      G.mp.on = false;
      G.cmap = m;
      refreshCmapZones();
      startGame();
      toast(`🗺 自定义「${m.name}」：怪物沿黄线走`, 2600);
    };
    const del = document.createElement('button');
    del.textContent = '🗑';
    del.style.cssText = 'background:none;border:none;font-size:16px;cursor:pointer;opacity:0.6';
    del.onclick = () => { SFX.click(); lib.splice(i, 1); saveLib(lib); renderLib(); };
    row.appendChild(play);
    row.appendChild(del);
    box.appendChild(row);
  });
}

// ---------- 敌人图鉴（OVERNIGHT-002 G7） ----------
$('codexBtn').onclick = () => { SFX.click(); renderCodex(); $('codexOv').classList.remove('hide'); };
$('codexCloseBtn').onclick = () => { SFX.click(); $('codexOv').classList.add('hide'); };

// ---------- 战绩统计（2026-12-09）：本地记录每局关键数据，平衡观察不依赖口头反馈 ----------
const STATS_KEY = 'bhero_stats_v1';
function loadStats() { try { return JSON.parse(localStorage.getItem(STATS_KEY) || '[]'); } catch (e) { return []; } }
function recordMatch(win) {
  try {
    const arr = loadStats();
    const mode = G.mp.coop ? '合作' : G.mp.coopInd ? '独立合作' : G.mp.dual ? '双路线' : G.mp.bot ? '人机' : G.mp.on ? '1V1' : G.cmap ? '自定义图' : G.endless ? '无尽' : '经典';
    arr.push({
      t: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
      mode, wave: G.wave, kills: G.kills, win: win ? 1 : 0, life: G.life,
      deck: [...G.deck].join(','), dd: G.save.dd || 0,
    });
    while (arr.length > 50) arr.shift();
    localStorage.setItem(STATS_KEY, JSON.stringify(arr));
  } catch (e) { /* 战绩记录失败不影响游戏 */ }
}
function renderStats() {
  const arr = loadStats();
  const recent = arr.slice(-10);
  const avgWave = recent.length ? (recent.reduce((a, b) => a + b.wave, 0) / recent.length).toFixed(1) : '-';
  const winRate = recent.length ? Math.round(recent.reduce((a, b) => a + b.win, 0) / recent.length * 100) : 0;
  $('statsSummary').textContent = recent.length
    ? `最近 ${recent.length} 局：平均到达 ${avgWave} 波 · 胜率 ${winRate}%（共记录 ${arr.length} 局）`
    : '还没有对局记录，打完一局就会出现在这里';
  $('statsList').innerHTML = [...recent].reverse().map(m =>
    `<div style="text-align:left;background:rgba(15,23,42,0.7);border:1px solid rgba(56,189,248,0.25);border-radius:10px;padding:6px 12px;margin:4px 0">
      ${m.win ? '<b style="color:#fbbf24">🏆</b>' : '<b style="color:#f43f5e">💀</b>'} ${m.mode} · 到达 <b>${m.wave}</b> 波 · 击杀 <b>${m.kills}</b> · 剩余生命 ${m.life}
      <small style="color:#64748b"> · ${m.t} · 难度档${m.dd >= 0 ? '+' : ''}${m.dd}</small>
    </div>`).join('');
}
$('statsBtn').onclick = () => { SFX.click(); renderStats(); $('statsOv').classList.remove('hide'); };
$('statsCloseBtn').onclick = () => { SFX.click(); $('statsOv').classList.add('hide'); };
$('statsCopyBtn').onclick = async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(loadStats()));
    toast('📋 战绩数据已复制，粘贴发给灵光就能帮你分析', 3000);
  } catch (e) { toast('复制失败：' + e.message, 3000); }
};
function renderCodex() {
  const box = $('codexList');
  const sec = (t) => `<div style="margin:10px 0 4px;font-weight:bold;color:#fbbf24">${t}</div>`;
  let html = sec('敌兵图鉴（击杀 / 漏过 / 威胁）');
  for (const id of ENEMY_LIST) {
    const t = ENEMY_TYPES[id];
    const k = G.codex.kills[id] || 0, l = G.codex.leaked[id] || 0;
    const met = k + l > 0 || (G.codex.met[id] || 0) > 0;
    html += `<div style="text-align:left;background:rgba(15,23,42,0.7);border:1px solid ${t.color}55;border-radius:10px;padding:8px 12px;margin:4px 0">
      <div><b style="color:${t.color}">${t.icon} ${t.name}</b> <small style="color:#64748b">威胁 ${threatStars(t.threat || 1)}</small>
      <small style="color:#94a3b8">　击杀 ${k} · 漏过 ${l}${met ? '' : ' · 尚未遭遇'}</small></div>
      <div style="font-size:12px;color:#cbd5e1;margin-top:2px">${t.desc}</div>
      ${t.weakTip ? `<div style="font-size:12px;color:#7dd3fc;margin-top:2px">弱点：${t.weakTip}</div>` : ''}
      <div style="font-size:12px;color:#facc15;margin-top:2px">应对：${t.tip}</div>
    </div>`;
  }
  html += sec('精英词缀（12种，最多叠2条，互斥词缀不共存）');
  for (const id of Object.keys(ELITE_AFFIXES)) {
    const a = ELITE_AFFIXES[id];
    html += `<div style="text-align:left;font-size:13px;margin:2px 0">${a.icon} <b>${a.name}</b>：<span style="color:#94a3b8">${a.desc}</span></div>`;
  }
  html += sec('BOSS军团（3种，各3阶段，技能有预警与反制窗口）');
  for (const id of BOSS_LIST) {
    const b = BOSSES[id];
    html += `<div style="text-align:left;background:rgba(15,23,42,0.7);border:1px solid ${b.color}66;border-radius:10px;padding:8px 12px;margin:4px 0">
      <div><b style="color:${b.color}">${b.icon} ${b.name}</b></div>
      <div style="font-size:12px;color:#cbd5e1;margin-top:2px">${b.desc}</div>
      <div style="font-size:12px;color:#4ade80;margin-top:2px">反制：${b.counterTip}</div>
    </div>`;
  }
  html += sec('战场事件（10种，波内随时触发）');
  for (const id of EVENT_LIST) {
    const e = BATTLE_EVENTS[id];
    html += `<div style="text-align:left;font-size:13px;margin:2px 0">${e.icon} <b>${e.name}</b>：<span style="color:#94a3b8">${e.desc}</span></div>`;
  }
  html += sec('战术组合（8种，兵种间真实协同）');
  for (const id of COMBO_LIST) {
    const c = COMBOS[id];
    const members = c.members.map(([t, n]) => `${ENEMY_TYPES[t].icon}×${n}`).join(' ');
    html += `<div style="text-align:left;font-size:13px;margin:2px 0">${c.icon} <b>${c.name}</b>：<span style="color:#94a3b8">${members}——${c.desc}</span></div>`;
  }
  box.innerHTML = html;
}

// ---------- 联机 1V1 / 合作（MQTT） ----------
// 内置合作地图（用户 2026-12-05 提供）：7×13，一条路，上下各一块玩家区域
const COOP_MAP = {"v":1,"name":"合作地图","cols":7,"rows":13,"path":[[0,0],[0,1],[0,2],[0,3],[0,4],[0,5],[0,6],[1,6],[6,6],[6,12]],"towerCells":[[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[6,1],[5,1],[4,1],[3,1],[2,1],[1,1],[1,2],[2,2],[3,2],[4,2],[5,2],[6,2],[6,3],[5,3],[4,3],[3,3],[2,3],[1,3],[1,4],[2,4],[3,4],[4,4],[5,4],[6,4],[0,12],[1,12],[2,12],[3,12],[4,12],[5,12],[5,11],[4,11],[3,11],[2,11],[1,11],[0,11],[0,10],[1,10],[2,10],[3,10],[4,10],[5,10],[5,9],[4,9],[3,9],[2,9],[1,9],[0,9],[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[1,5],[2,5],[3,5],[4,5],[5,5],[6,5],[0,7],[1,7],[2,7],[3,7],[4,7],[5,7]],"walls":[],"players":[],"playerAreas":[[[0,7],[1,7],[2,7],[3,7],[4,7],[5,8],[5,7],[4,8],[3,8],[2,8],[1,8],[0,8],[0,9],[1,9],[2,9],[3,9],[4,9],[5,9],[5,10],[4,10],[3,10],[2,10],[1,10],[0,10],[0,11],[1,11],[2,11],[3,11],[4,11],[5,11],[5,12],[4,12],[3,12],[2,12],[1,12],[0,12]],[[1,0],[2,0],[3,0],[4,0],[5,0],[6,0],[6,1],[6,2],[5,2],[5,1],[4,1],[3,1],[2,1],[1,1],[1,2],[1,3],[2,3],[3,3],[3,2],[4,2],[2,2],[4,3],[5,3],[6,3],[6,4],[5,4],[4,4],[3,4],[2,4],[1,4],[1,5],[2,5],[3,5],[4,5],[5,5],[6,5]]]};
// 1V1对战地图（用户 2026-12-12 提供）：7×12，上下各一条路、各一块玩家区域，房主开局随种子发给对手
const MP_MAP = {"v":1,"name":"我的地图","cols":7,"rows":12,"path":[[0,0],[0,1],[0,2],[0,3],[0,4],[0,5],[6,5],[6,0]],"towerCells":[],"walls":[],"players":[],"path2":[[0,11],[0,10],[0,9],[0,8],[0,6],[6,6],[6,11]],"playerAreas":[[[1,0],[2,0],[2,1],[3,1],[3,2],[3,3],[3,4],[4,4],[4,3],[5,3],[5,2],[5,1],[5,0],[5,4],[2,4],[1,4],[1,3],[1,2],[1,1],[2,3],[2,2],[4,1],[4,0],[3,0],[4,2]],[[1,7],[1,8],[1,9],[1,10],[1,11],[2,11],[3,11],[4,11],[5,11],[5,10],[5,9],[5,8],[5,7],[4,7],[3,7],[2,7],[2,8],[2,9],[2,10],[3,10],[3,9],[4,9],[4,8],[3,8],[4,10]]],"reposSec":10,"startGold":25};
// 本端标识：MQTT 订阅会收到自己发的消息，靠它过滤回声
const MY_ID = Math.random().toString(36).slice(2, 12);
// 节点列表：broker-cn 在大陆被DNS污染（2026-12-16确诊，TLS不可达），全球节点优先、国内节点兜底
const MP_BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker-cn.emqx.io:8084/mqtt'];
function mpConnect(room, onMsg) {
  return new Promise((resolve, reject) => {
    if (typeof mqtt === 'undefined') { reject(new Error('联机组件未加载')); return; }
    const tryBroker = (i) => {
      if (i >= MP_BROKERS.length) { reject(new Error('连接超时')); return; }
      const client = mqtt.connect(MP_BROKERS[i], {
        clientId: 'bhero_' + Math.random().toString(36).slice(2, 10),
        keepalive: 30, reconnectPeriod: 2000,
      });
      let settled = false;
      const moveOn = () => {
        if (settled) return;
        settled = true;
        try { client.end(true); } catch (e) {}
        tryBroker(i + 1);
      };
      const timer = setTimeout(moveOn, 4000);
      client.on('connect', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        client.subscribe('bhero/' + room, () => resolve(client));
      });
      client.on('message', (topic, payload) => {
        try { onMsg(JSON.parse(payload.toString())); } catch (e) {}
      });
      client.on('error', moveOn);
    };
    tryBroker(0);
  });
}
function mpSend(o) {
  if (G.mp.client && G.mp.on) G.mp.client.publish('bhero/' + G.mp.room, JSON.stringify({ ...o, from: MY_ID }));
}
// 联机状态统一出口：7 处复制粘贴的字面量收敛成一个构造函数，新增字段只改这里
function freshMp() {
  return { on: false, room: '', isHost: false, oppLife: null, oppWave: null, client: null, over: false, coop: false, coopInd: false, dual: false, bot: false, botMate: false, mateDead: false, myIdx: 0, coopMap: null, snapT: 0, started: false };
}
function mpLeave() {
  mpSend({ t: 'leave' });
  try { G.mp.client && G.mp.client.end(true); } catch (e) {}
  G.mp = freshMp();
}
$('mpCreateBtn').onclick = async () => {
  SFX.click();
  const room = Math.random().toString(36).slice(2, 6).toUpperCase();
  try {
    const client = await mpConnect(room, mpOnMsg);
    G.mp = { ...freshMp(), on: true, room, isHost: true, client };
    $('mpStatus').textContent = `房间码 ${room} · 等待对手加入…`;
    mpSend({ t: 'hello', host: true });
    mpHostFallback(client, false);
  } catch (e) {
    $('mpStatus').textContent = '联机失败：' + e.message;
    // 连不上服务器≈服务器上没别人，3秒后也转人机
    setTimeout(() => {
      if (G.screen === 'menu' && !G.mp.on) { $('mpStatus').textContent = '联机不可用，已转人机对战'; startBotMatch(); }
    }, 3000);
  }
};
// 建房后一直没人来：12秒后转人机（2026-12-12 用户定：1V1/合作服务器上只有一个人就打人机）
function mpHostFallback(client, isCoop) {
  const statusEl = isCoop ? $('coopStatus') : $('mpStatus');
  setTimeout(() => {
    if (G.mp.on && G.mp.isHost && !G.mp.started && G.screen === 'menu') {
      try { client.end(true); } catch (e) {}
      G.mp = freshMp();
      statusEl.textContent = isCoop ? '没等到队友，人机队友已上线' : '没等到对手，已转人机对战';
      if (isCoop) startBotCoop(); else startBotMatch();
    } else if (!G.mp.started) {
      try { client.end(true); } catch (e) {}
    }
  }, 12000);
}
// 合作卡片：展开操作框（创建房间 / 快速匹配），与竞技对战面板互斥
$('coopCreateBtn').onclick = () => {
  SFX.click();
  const coopBox = $('coopBox');
  const willOpen = !coopBox.classList.contains('open');
  coopBox.classList.toggle('open', willOpen);
  if (willOpen) $('mpBox').classList.remove('open');
};
$('coopRoomBtn').onclick = async () => {
  SFX.click();
  const map = COOP_MAP;
  const room = Math.random().toString(36).slice(2, 6).toUpperCase();
  try {
    const client = await mpConnect(room, mpOnMsg);
    G.mp = { ...freshMp(), on: true, room, isHost: true, client, coop: true, coopMap: map };
    $('coopStatus').textContent = `合作房间 ${room} ·「${map.name}」· 把房间码发给好友，点「加入」`;
    mpSend({ t: 'hello', host: true, coop: true });
    mpHostFallback(client, true);
  } catch (e) {
    $('coopStatus').textContent = '联机失败：' + e.message;
    setTimeout(() => {
      if (G.screen === 'menu' && !G.mp.on) { $('coopStatus').textContent = '联机不可用，人机队友已上线'; startBotCoop(); }
    }, 3000);
  }
};
$('coopQuickBtn').onclick = () => { SFX.click(); qmStart('coop'); };
// 双路线内置对称图：入口已撤（2026-12-12），仅作休眠 dual 分支坏图回退用
const DUAL_MAP = { v: 1, name: '双路线竞技场', cols: 5, rows: 6,
  path: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5]],
  path2: [[4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [4, 5]],
  towerCells: [1, 2, 3].flatMap(c => [0, 1, 2, 3, 4, 5].map(r => [c, r])),
  walls: [], players: [] };
$('mpJoinBtn').onclick = async () => {
  SFX.click();
  const room = ($('mpRoom').value || '').trim().toUpperCase();
  if (!room) { $('mpStatus').textContent = '先输入房间码'; return; }
  try {
    const client = await mpConnect(room, mpOnMsg);
    G.mp = { ...freshMp(), on: true, room, client };
    mpSend({ t: 'join' });
    $('mpStatus').textContent = `已加入 ${room}，等待开始…`;
  } catch (e) { $('mpStatus').textContent = '联机失败：' + e.message; }
};

// ---------- 快速对战（2026-12-12）：MQTT大厅匹配真人，7秒没人就人机 ----------
// 大厅主题：所有人往 bhero/_lobby 广播 {t:'qm'}；收到别人qm回一声自己的qm（错峰进场也能互相看见）；
// 双方都看见彼此后按 id 字典序定房主，房主建房并把房间码 {t:'qm_room'} 发回大厅，对方收码加入走既有1V1流程。
const QM_LOBBY = '_lobby';
const QM_WAIT_MS = 7000;
const BOT_LIFE = 15;
// 快速匹配（2026-12-12）：mode 'mp'=1V1对战 / 'coop'=合作共守；同模式的人互相匹配，7秒没人转人机
$('mpQuickBtn').onclick = () => { SFX.click(); qmStart('mp'); };
function qmStart(mode) {
  if (G.screen !== 'menu') return;
  toast(mode === 'coop' ? '⚡ 正在匹配队友，最多等 7 秒…' : '⚡ 正在匹配对手，最多等 7 秒…', 2600);
  let matched = false, client = null;
  // 匹配倒计时：状态栏实时显示剩余秒数（2026-12-15 用户要求补上匹配时间）
  const qmStatusEl = mode === 'coop' ? $('coopStatus') : $('mpStatus');
  let qmRemain = Math.round(QM_WAIT_MS / 1000);
  qmStatusEl.textContent = `⚡ 匹配中… 剩余 ${qmRemain} 秒`;
  const qmTick = setInterval(() => {
    if (matched) { clearInterval(qmTick); return; }
    qmRemain--;
    if (qmRemain > 0) qmStatusEl.textContent = `⚡ 匹配中… 剩余 ${qmRemain} 秒`;
  }, 1000);
  const lobbyMsg = (msg) => {
    if (msg.from === MY_ID || matched) return;
    if (msg.t === 'qm' && msg.mode === mode) {
      try { client && client.publish('bhero/' + QM_LOBBY, JSON.stringify({ t: 'qm', from: MY_ID, mode })); } catch (e) {}
      if (msg.from && MY_ID < msg.from) { matched = true; qmHost(client, msg.from, mode); }
    } else if (msg.t === 'qm_room' && msg.to === MY_ID && msg.room && msg.mode === mode) {
      matched = true; qmJoin(msg.room, mode);
    }
  };
  mpConnect(QM_LOBBY, lobbyMsg).then(c => {
    client = c;
    try { c.publish('bhero/' + QM_LOBBY, JSON.stringify({ t: 'qm', from: MY_ID, mode })); } catch (e) {}
  }).catch(() => { client = null; });
  setTimeout(() => {
    clearInterval(qmTick);
    if (matched) return;
    qmStatusEl.textContent = '没等到真人，转人机对战…';
    try { client && client.end(true); } catch (e) {}
    if (mode === 'coop') startBotCoop(); else startBotMatch();
  }, QM_WAIT_MS);
}
function qmHost(lobbyClient, peerId, mode) {
  // 字典序小者当房主：建房→大厅广播房间码→对方 join 后走既有开局流程
  const room = Math.random().toString(36).slice(2, 6).toUpperCase();
  const hostStatusEl = mode === 'coop' ? $('coopStatus') : $('mpStatus');
  hostStatusEl.textContent = `已匹配！建房 ${room}，等待对手进入…`;
  mpConnect(room, mpOnMsg).then(roomClient => {
    G.mp = mode === 'coop'
      ? { ...freshMp(), on: true, room, isHost: true, client: roomClient, coop: true, coopMap: COOP_MAP }
      : { ...freshMp(), on: true, room, isHost: true, client: roomClient };
    try { lobbyClient.publish('bhero/' + QM_LOBBY, JSON.stringify({ t: 'qm_room', room, to: peerId, mode, from: MY_ID })); } catch (e) {}
    setTimeout(() => { try { lobbyClient.end(true); } catch (e) {} }, 1500);
    // 10秒没人进来就降级人机，别让玩家干等
    setTimeout(() => {
      if (G.mp.on && G.mp.isHost && !G.mp.started && G.screen === 'menu') {
        try { roomClient.end(true); } catch (e) {}
        G.mp = freshMp();
        if (mode === 'coop') startBotCoop(); else startBotMatch();
      } else if (!G.mp.started) {
        try { roomClient.end(true); } catch (e) {}
      }
    }, 10000);
  }).catch(() => { if (mode === 'coop') startBotCoop(); else startBotMatch(); });
}
function qmJoin(room, mode) {
  mpConnect(room, mpOnMsg).then(client => {
    G.mp = { ...freshMp(), on: true, room, client };
    mpSend({ t: 'join' });
    (mode === 'coop' ? $('coopStatus') : $('mpStatus')).textContent = `已匹配！加入房间 ${room}`;
    toast(mode === 'coop' ? '⚡ 匹配到队友！' : '⚡ 匹配到对手！', 1800);
  }).catch(() => { if (mode === 'coop') startBotCoop(); else startBotMatch(); });
}
function startBotMatch() {
  if (G.screen !== 'menu') return;
  G.mp = { ...freshMp(), on: true, bot: true, oppLife: BOT_LIFE, oppWave: null };
  G.cmap = MP_MAP; refreshCmapZones();
  toast('🤖 没等到真人，人机对战开始！', 2400);
  setTimeout(startGame, 500);
}
// 人机波次只更新进度；基地生命必须由真实漏怪结算，不能再按波次随机扣血。
function botWaveTick(w) {
  G.mp.oppWave = w;
  updateHud();
}
// 人机落塔位置：优先靠近对方路线，并轻微鼓励沿路线分散，避免随机堆角落。
function chooseBotTowerSpot(free, route, botBlocks) {
  if (!free.length) return null;
  let best = free[0], bestScore = -Infinity;
  for (const p of free) {
    const x = p[0] + 0.5, y = p[1] + 0.5;
    let routeDist = Infinity;
    for (const q of route || []) routeDist = Math.min(routeDist, Math.hypot(x - (q[0] + 0.5), y - (q[1] + 0.5)));
    if (!Number.isFinite(routeDist)) routeDist = 0;
    let spacing = 0;
    if (botBlocks.length) {
      spacing = Infinity;
      for (const b of botBlocks) spacing = Math.min(spacing, Math.hypot(x - (b.col + 0.5), y - (b.row + 0.5)));
    }
    const score = -routeDist + Math.min(spacing, 2.5) * 0.08;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

function botMergeIfCapped(botBlocks, enemies) {
  const pair = chooseBotMergePair(botBlocks);
  if (!pair) return false;
  const a = botBlocks[pair[0]], b = botBlocks[pair[1]];
  const result = mergeResult(a, b, G.rng);
  let nextType = result.type;
  // 1V1进化有二选一分支：人机按当前敌军威胁自动选，不弹玩家选择框。
  if (result.evolved && !G.mp.coop) {
    const options = evolveOptions(a.type, G.rng);
    if (options.length === 2) {
      const remaining = botBlocks.filter(x => x !== a && x !== b);
      nextType = chooseBotTowerType(options, enemies, remaining, ENEMY_TYPES) || options[0];
    }
  }
  b.type = nextType;
  b.rarity = BLOCK_TYPES[nextType].rarity;
  b.star = result.star;
  b.cd = 0;
  G.blocks.splice(G.blocks.indexOf(a), 1);
  floatText(b.col + 0.5, b.row, '🤖 合成 ★' + b.star, '#fbbf24');
  return true;
}

// 人机对手可见化（2026-12-14 用户反馈：1V1对面没人操作）：对面每波上塔+出怪走自己的路
function botOppWaveTick(w) {
  const route = routeFor(G.cmap, 1);
  // 双方沿用同一份确定性敌军编队；AI据本波兵种构成选择克制塔，而非随机抽塔。
  const { list } = buildWave(w, G.waveSeed, {
    dd: G.save.dd || 0, path: true, traits: deckTraits(G.deck),
    surge: G.surgeActive ? 2 : 0,
  });
  let botBlocks = G.blocks.filter(b => b.bot);
  if (botBlocks.length >= 10 && botMergeIfCapped(botBlocks, list)) {
    botBlocks = G.blocks.filter(b => b.bot);
  }
  if (botBlocks.length < 10) {
    const zone = cmapZones[1] || [];
    const taken = new Set(G.blocks.map(b => b.col + ',' + b.row));
    const free = zone.filter(p => !taken.has(p[0] + ',' + p[1]));
    if (free.length) {
      const pool = G.deck.filter(type => BLOCK_TYPES[type]); // 人机与玩家使用同一出战卡组，避免固定塔池导致策略单一或卡组不公平。
      const type = chooseBotTowerType(pool, list, botBlocks, ENEMY_TYPES) || pool[0];
      const spot = chooseBotTowerSpot(free, route, botBlocks);
      if (spot) {
        const [col, row] = spot;
        G.blocks.push({ col, row, type, rarity: BLOCK_TYPES[type].rarity, star: Math.min(3, 1 + Math.floor(w / 5)), cd: 0, bot: true });
        floatText(col + 0.5, row, '🤖 ' + BLOCK_TYPES[type].name, '#7dd3fc');
      }
    }
  }
  // 出怪：同波怪物走对面路线，只由人机的塔结算，漏了不扣玩家血。
  if (!route || route.length < 2) return;
  list.forEach(m => {
    G.monsters.push({
      ...m, botSide: true, col: route[0][0], y: route[0][1],
      slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0,
      id: Math.random().toString(36).slice(2), seed: Math.random() * Math.PI * 2, hitT: 0,
    });
  });
}
// 人机对手施压：每击杀8只往玩家路线送一只增援怪（与真人1V1的invade同节奏）
function botSendInvade() {
  const r = myRoute();
  if (!r || r.length < 2) return;
  const hp = Math.max(1, Math.round(waveMonsterHp(G.wave, G.save.dd || 0) * 0.6));
  spawnMonsters([{ col: r[0][0], y: r[0][1], dist: -0.6, hp, maxHp: hp, speed: monsterSpeed(G.wave), boss: false, delay: 0 }]);
  toast('🤖 对手送来一只增援怪！', 1600);
}
// ---------- 人机队友合作（2026-12-12）：合作建房没人来，队友由人机顶上 ----------
function startBotCoop() {
  if (G.screen !== 'menu') return;
  G.mp = { ...freshMp(), on: true, isHost: true, coop: true, coopMap: COOP_MAP, botMate: true };
  G.cmap = COOP_MAP;
  refreshCmapZones();
  toast('🤖 没等到真人，人机队友加入！', 2400);
  setTimeout(startGame, 500);
}
// 人机队友每波上一座塔（第1波起，最多10座），根据本波敌军和现有羁绊选塔。
function botMateWaveTick(w) {
  let botBlocks = G.blocks.filter(b => b.bot);
  if (botBlocks.length >= 10) {
    if (!botMergeIfCapped(botBlocks, G.waveQueue)) return;
    botBlocks = G.blocks.filter(b => b.bot);
  }
  const zone = cmapZones[1] || [];
  if (!zone.length) return;
  const taken = new Set(G.blocks.map(b => b.col + ',' + b.row));
  const free = zone.filter(p => !taken.has(p[0] + ',' + p[1]));
  if (!free.length) return;
  const pool = G.deck.filter(type => BLOCK_TYPES[type]); // 人机与玩家使用同一出战卡组，避免固定塔池导致策略单一或卡组不公平。
  const type = chooseBotTowerType(pool, G.waveQueue, botBlocks, ENEMY_TYPES) || pool[0];
  const route = routeFor(G.cmap, 1) || [];
  const spot = chooseBotTowerSpot(free, route, botBlocks);
  if (!spot) return;
  const [col, row] = spot;
  G.blocks.push({ col, row, type, rarity: BLOCK_TYPES[type].rarity, star: Math.min(3, 1 + Math.floor(w / 5)), cd: 0, bot: true });
  floatText(col + 0.5, row, '🤖 ' + BLOCK_TYPES[type].name, '#7dd3fc');
}
// 人机开火已改为真实球撞塔触发（2026-12-16）：与玩家同一条物理+开火管线，见主循环 botActive 段。
function mpOnMsg(msg) {
  if (msg.from === MY_ID) return; // 自己发的回声，忽略
  if ((msg.t === 'hello' || msg.t === 'join') && G.mp.isHost && !G.mp.started) {
    // 对手/队友到了：发种子（合作再发地图）并开局
    G.mp.started = true;
    const seed = (Date.now() & 0xffffffff) >>> 0;
    if (G.mp.coop) {
      mpSend({ t: 'coop', map: G.mp.coopMap, seed });
      G.cmap = G.mp.coopMap; refreshCmapZones();
    } else if (G.mp.coopInd) {
      mpSend({ t: 'ind', seed });
    } else if (G.mp.dual) {
      mpSend({ t: 'dual', map: G.mp.coopMap, seed });
      G.cmap = G.mp.coopMap; refreshCmapZones();
    } else {
      // 1V1用固定对战地图（2026-12-12 用户提供）：随种子发给对手，坏图对方回退经典图
      mpSend({ t: 'seed', seed, map: MP_MAP });
      G.cmap = MP_MAP; refreshCmapZones();
    }
    G.rng = createRng(seed);
    G.waveSeed = seed;
    $('mpStatus').textContent = G.mp.coop ? '队友已加入！' : '对手已加入！';
    setTimeout(startGame, 600);
  } else if (msg.t === 'seed') {
    G.rng = createRng(msg.seed);
    G.waveSeed = msg.seed;
    // 房主带来1V1对战地图：校验通过才用（本端是玩家二，走path2/守自己区域），坏图回退经典图
    if (msg.map && !validateMap(msg.map)) { G.mp.myIdx = 1; G.cmap = msg.map; refreshCmapZones(); }
    setTimeout(startGame, 600);
  } else if (msg.t === 'ind') {
    // 独立棋盘合作：同一张经典图、同种子，各守各盘，一人通关全队胜
    G.mp.coopInd = true;
    G.rng = createRng(msg.seed);
    G.waveSeed = msg.seed;
    $('mpStatus').textContent = '已加入独立棋盘合作房间！';
    setTimeout(startGame, 600);
  } else if (msg.t === 'dual') {
    // 双路线对战（2026-12-06 用户定）：房主发图与种子，本端是玩家二，走 path2
    G.mp.dual = true; G.mp.myIdx = 1;
    // 联机地图先过本地校验，坏图回退内置对称竞技场，防止坏数据炸渲染循环
    if (validateMap(msg.map)) { toast('房主地图数据有问题，已用默认竞技场', 2200); G.cmap = DUAL_MAP; }
    else G.cmap = msg.map;
    refreshCmapZones();
    G.rng = createRng(msg.seed);
    G.waveSeed = msg.seed;
    $('mpStatus').textContent = '已加入双路线对战房间！';
    setTimeout(startGame, 600);
  } else if (msg.t === 'coop') {
    G.mp.coop = true; G.mp.myIdx = 1;
    // 联机地图先过本地校验，坏图回退内置合作地图，防止坏数据炸渲染循环
    if (validateMap(msg.map)) { toast('房主地图数据有问题，已用默认合作地图', 2200); G.cmap = COOP_MAP; }
    else G.cmap = msg.map;
    refreshCmapZones();
    G.rng = createRng(msg.seed);
    G.waveSeed = msg.seed;
    $('mpStatus').textContent = '已加入合作房间！';
    setTimeout(startGame, 600);
  } else if (msg.t === 'life' && !G.mp.coop) {
    G.mp.oppLife = msg.v;
    if (typeof msg.w === 'number') G.mp.oppWave = msg.w;
    if (msg.v <= 0 && !G.mp.over) { G.mp.over = true; finish(true); }
  } else if (msg.t === 'win' && !G.mp.coop && !G.mp.coopInd && !G.mp.over) {
    G.mp.over = true; finish(false);
  } else if (msg.t === 'lose' && !G.mp.coop && !G.mp.coopInd && !G.mp.over) {
    G.mp.over = true; finish(true);
  } else if (msg.t === 'invade' && !G.mp.coop && !G.mp.coopInd) {
    // 真正1V1（2026-12-06 P0）：对手击杀施压，本方场上落一只按当前波次强度翻倍的增援怪
    const hp = waveMonsterHp(Math.max(1, G.wave), G.save.dd || 0) * 2;
    const minion = G.cmap
      ? { col: myRoute()[0][0], y: myRoute()[0][1], dist: -0.6, hp, maxHp: hp, speed: monsterSpeed(Math.max(1, G.wave)), boss: false, delay: 0 }
      : { col: Math.floor(G.rng() * MC()), y: -0.6, hp, maxHp: hp, speed: monsterSpeed(Math.max(1, G.wave)), boss: false, delay: 0 };
    G.monsters.push({ ...minion, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0, id: Math.random().toString(36).slice(2), seed: Math.random() * Math.PI * 2, hitT: 0, invader: true });
    toast('⚠️ 对手施压！增援怪入侵！', 1800);
    SFX.leak();
  } else if (msg.t === 'teamwin' && G.mp.coopInd && !G.mp.over) {
    // 独立棋盘合作：队友通关，团队胜利
    G.mp.over = true; finish(true);
  } else if (msg.t === 'dead' && G.mp.coopInd && !G.mp.over) {
    // 独立棋盘合作：队友倒下，自己继续守
    G.mp.mateDead = true;
    toast('队友倒下了！你继续守住！', 2600);
  } else if (msg.t === 'end' && G.mp.coop && !G.mp.isHost) {
    if (!G.mp.over) { G.mp.over = true; finish(msg.win); }
  } else if (msg.t === 'wave' && G.mp.coop && !G.mp.isHost) {
    startWave(msg.w, true);
  } else if (msg.t === 'ms' && G.mp.coop && !G.mp.isHost) {
    coopApplySnapshot(msg);
  } else if (msg.t === 'gold' && G.mp.coop && !G.mp.isHost) {
    G.gold += msg.v; SFX.gold(); updateHud();
  } else if (msg.t === 'place' && G.mp.coop) {
    // 队友摆的塔：本地放一个影子塔，看得见但不由自己结算攻击
    if (!G.blocks.some(b => b.col === msg.col && b.row === msg.row))
      G.blocks.push({ col: msg.col, row: msg.row, type: msg.type, rarity: msg.rarity, star: msg.star, cd: 0, ghost: true });
  } else if (msg.t === 'merge' && G.mp.coop) {
    const g = G.blocks.find(b => b.ghost && b.col === msg.col && b.row === msg.row);
    if (g) { g.star = msg.star; if (msg.type) g.type = msg.type; }
    // 合成会消耗掉一座塔：同步删除对手屏幕上被消耗的幽灵塔，避免残留幻影挡球
    if (Number.isInteger(msg.rcol) && Number.isInteger(msg.rrow)) {
      const ri = G.blocks.findIndex(b => b.ghost && b.col === msg.rcol && b.row === msg.rrow);
      if (ri >= 0) G.blocks.splice(ri, 1);
    }
  } else if (msg.t === 'fire' && G.mp.coop && G.mp.isHost) {
    coopHostApplyFire(msg);
  } else if (msg.t === 'skill' && G.mp.coop && G.mp.isHost) {
    // 队友放的雷击：结算到共享怪物上
    const alive = G.monsters.filter(m => m.hp > 0);
    if (alive.length) {
      let top = alive[0];
      for (const m of alive) if (m.hp > top.hp) top = m;
      top.hp -= skillBoltDamage(G.wave);
      top.hitT = 0.12;
      burst(top.col + 0.5, Math.max(0.2, top.y), '#c084fc', 18, 3);
    }
  } else if (msg.t === 'restart' && G.mp.coop && !G.mp.isHost) {
    G.rng = createRng(msg.seed);
    G.waveSeed = msg.seed;
    startGame();
  } else if (msg.t === 'leave') {
    toast(G.mp.coop ? '队友已离开' : '对手已离开', 2500);
    G.mp.oppLife = null;
  }
}

// 合作·房主端：把队友的出手事件结算到共享怪物上（表现同步做，让房主看见队友的塔在打）
// targets 可选：人机对手开火时只打对面的怪，不污染玩家侧目标
function coopHostApplyFire(msg, targets, sourceBlocks = G.blocks) {
  const bl = { col: msg.col, row: msg.row, type: msg.type, star: msg.star };
  // 2026-12-07 第5届R1修复：与本地出手同一套战场规则；第三参数允许人机只读取自己的塔羁绊。
  const syn = synergyOpts(classCounts(sourceBlocks));
  syn.dmgMult *= auraOpts(sourceBlocks).dmgMult;
  syn.damageHook = (m, d, type, splash) => enemyDamage(m, d, type, splash);
  syn.onHitHook = (m) => enemyOnHit(m, bl.type);
  const fxs = fireBlock(bl, targets || G.monsters.filter(m => m.hp > 0 && !m.stealthed), syn);
  for (const f of fxs) {
    if (f.kind === 'hit') {
      const m = f.target; m.hitT = 0.12;
      if (f.fx === 'thor' || f.fx === 'thor-chain') lightning(bl, m);
      else if (f.fx === 'cannon') burst(m.col + 0.5, Math.max(0.2, m.y), '#fb923c', 12, 0.5);
      else beam(bl, m, (BLOCK_TYPES[f.fx] && BLOCK_TYPES[f.fx].color) || '#4ade80');
      if (m.hp <= 0) burst(m.col + 0.5, Math.max(0.2, m.y), '#f43f5e', 8);
    }
  }
  return fxs;
}
// 合作·队友端：本地推进怪物行走（快照之间补间），不做伤害与漏怪结算
function coopClientMonsters(dt) {
  for (const m of G.monsters) {
    tickMonsterEffects(m, dt);
    if ((m.stunT || 0) > 0) { if (m.hitT > 0) m.hitT -= dt; continue; } // 眩晕停走（表现同步）
    if (m.dist >= 0 || m.dist + m.speed * (m.slowF ?? 1) * dt >= 0) {
      stepPathMonster(m, dt, myRoute());
    } else {
      m.dist += m.speed * (m.slowF ?? 1) * dt;
    }
    if (m.hitT > 0) m.hitT -= dt;
  }
}
// 合作·队友端：应用房主怪物快照（权威），本地状态向其对齐
function coopApplySnapshot(msg) {
  if (typeof msg.life === 'number') {
    if (msg.life < G.life) { SFX.leak(); flashRed(); }
    G.life = msg.life;
  }
  if (typeof msg.wave === 'number') G.wave = msg.wave;
  if (typeof msg.wa === 'boolean') G.waveActive = msg.wa;
  const seen = new Set();
  for (const a of msg.m) {
    const [id, dist, hp, maxHp, boss, speed, slowF, hitT, etypeIdx, shield, stealthed, bossIdx, affixStr] = a;
    seen.add(id);
    let m = G.monsters.find(x => x.id === id);
    if (!m) {
      m = { id, dist, hp, maxHp, boss: !!boss, speed, slowF, slowT: 0, poisonDps: 0, poisonT: 0, seed: Math.random() * Math.PI * 2, hitT: 0,
        etype: ENEMY_LIST[etypeIdx] || 'grunt', affixes: (affixStr || '').split('|').filter(Boolean) };
      if (bossIdx >= 0) m.bossType = BOSS_LIST[bossIdx];
      G.monsters.push(m);
    }
    m.dist = dist; m.hp = hp; m.maxHp = maxHp; m.slowF = slowF;
    m.shield = shield || 0; m.stealthed = !!stealthed;
    if (hitT > (m.hitT || 0)) m.hitT = hitT;
    if (dist >= 0) stepPathMonster(m, 0, myRoute());
    else { m.col = myRoute()[0][0]; m.y = myRoute()[0][1]; }
  }
  for (let i = G.monsters.length - 1; i >= 0; i--) {
    if (!seen.has(G.monsters[i].id)) {
      const m = G.monsters[i];
      burst(m.col + 0.5, Math.max(0.2, m.y), m.boss ? '#f43f5e' : '#f97316', m.boss ? 26 : 10);
      G.monsters.splice(i, 1);
    }
  }
  updateHud();
}

// ---------- 启动 ----------
loadSave();
// 测试钩子：URL 带 ?debug=1 时暴露内部状态，供自动游玩测试读取（不影响正常游玩）
if (new URLSearchParams(location.search).has('debug')) {
  window.__G = G;
  // 逃逸探针（2026-12-13 用户反馈「球能卡bug飞出玩家区域外」）：拉满攻速快进，
  // 逐子步检查每颗弹珠是否离开主人区域或场地，返回前几条逃逸样本（空数组=无逃逸）
  // 塞满塔压力场景：把主人区域摆满塔（留 n 格），供逃逸探针复现方块推挤
  window.__fillZone = (keep = 3) => {
    const z = cmapZoneSets[G.mp.myIdx];
    if (!z) return 0;
    const cells = [...z].map(k => k.split(',').map(Number));
    const empty = new Set(cells.slice(0, keep).map(p => p.join(',')));
    let n = 0;
    for (const [c, r] of cells) if (!empty.has(c + ',' + r) && !G.blocks.some(b => b.col === c && b.row === r)) { G.blocks.push({ col: c, row: r, type: 'archer', rarity: 0, star: 1, cd: 0 }); n++; }
    return n;
  };
  window.__escapeProbe = (frames = 3600) => {
    const out = [];
    const savedSpeed = G.buffs.speed;
    G.buffs.speed = 25;
    for (let f = 0; f < frames && out.length < 5; f++) {
      const dt = 1 / 60;
      const chillK = G.chillT > 0 ? 0.7 : 1;
      const maxMove = BALL_SPEED * (1 + 0.08 * G.buffs.speed) * dt * chillK;
      const sub = Math.max(1, Math.ceil(maxMove / 0.2));
      const sdt = dt / sub;
      for (let s = 0; s < sub && out.length < 5; s++) {
        for (const b of G.balls) {
          stepBall(b, sdt, G.blocks, { cols: MC(), rows: MR(), walls: cmapWalls, region: b.owner != null ? (cmapZoneSets[b.owner] || null) : null });
          const inField = b.x >= 0 && b.x <= MC() && b.y >= 0 && b.y <= MR();
          const z = b.owner != null ? cmapZoneSets[b.owner] : null;
          const inZone = !z || z.has(Math.floor(b.x) + ',' + Math.floor(b.y));
          if (!inField || !inZone) out.push({ f, x: +b.x.toFixed(3), y: +b.y.toFixed(3), inField, inZone, owner: b.owner });
        }
      }
    }
    G.buffs.speed = savedSpeed;
    return out;
  };
}
$('muteBtn').textContent = G.muted ? '🔇' : '🔊';
refreshMenuStats();
renderDeckPicker(); // 五球阵容选择（2026-12-06 P0）
resize();
updateHud();

// ---------- 商店·每日签到（2026-12-14 UI 4.0：商店页每天领白碎片×1） ----------
const SIGN_KEY = 'bhero_signin_v1';
function signToday() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function renderSignIn() {
  const btn = $('signInBtn');
  if (!btn) return;
  const done = localStorage.getItem(SIGN_KEY) === signToday();
  btn.disabled = done;
  btn.textContent = done ? '✅ 今日已领取' : '🎁 领取今日奖励（白碎片×1）';
  const dot = $('shopDot');
  if (dot) dot.style.display = done ? 'none' : 'block';
}
$('signInBtn').onclick = () => {
  if (localStorage.getItem(SIGN_KEY) === signToday()) return;
  localStorage.setItem(SIGN_KEY, signToday());
  G.frags.white++;
  writeFrags();
  renderDeckPicker();
  renderSignIn();
  toast('🎁 签到成功：白碎片×1', 2000);
  SFX.gacha();
};
renderSignIn();
// 编辑器「试玩」：URL 带 ?map=1 时自动载入编辑器传来的地图
if (new URLSearchParams(location.search).get('map') === '1') {
  try {
    const raw = localStorage.getItem('bhero_custom_map');
    if (raw) {
      const data = JSON.parse(raw);
      if (!validateMap(data)) { G.cmap = data; G.mp.on = false; refreshCmapZones(); startGame(); toast(`🗺 试玩「${data.name}」`, 2200); }
    }
  } catch (e) { /* 数据坏了就正常进菜单 */ }
}
