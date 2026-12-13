// main.js — 方块公国：渲染/输入/音效/存档（逻辑全在 logic.js）
import * as L from './logic.js';
import { COLS, ROWS, TARGET, MAX_TURNS, TERRAIN, RES, BUILDINGS, CARDS, RESEARCH, FACTIONS, SHAPES, SHAPE_KEYS, MARKET, UNITS, SIEGE, REGIONS, ROUTES, EVENTS, SHOP, BOSS, META_PERKS, LONG_QUESTS, ACHIEVEMENTS, UNLOCKS } from './data.js';

// ---------- 报错上报钩子（稳定观察用） ----------
window.__DD_ERRORS = window.__DD_ERRORS || [];
function reportErr(msg) {
  window.__DD_ERRORS.push({ t: Date.now(), msg: String(msg).slice(0, 300) });
  if (window.__DD_ERRORS.length > 50) window.__DD_ERRORS.shift();
  try { localStorage.setItem('dd_errlog', JSON.stringify(window.__DD_ERRORS.slice(-20))); } catch (e) {}
}
window.addEventListener('error', e => reportErr(e.message));
window.addEventListener('unhandledrejection', e => reportErr(e.reason));
const _ce = console.error.bind(console);
console.error = (...a) => { reportErr(a.join(' ')); _ce(...a); };

// ---------- 音效（WebAudio 合成，零素材） ----------
let AC = null;
function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
function tone(freq, dur, type = 'square', vol = 0.12, delay = 0, slide = 0) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, c.currentTime + delay);
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, c.currentTime + delay + dur);
  g.gain.setValueAtTime(vol, c.currentTime + delay);
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + delay + dur);
  o.connect(g); g.connect(c.destination);
  o.start(c.currentTime + delay); o.stop(c.currentTime + delay + dur + 0.02);
}
const SFX = {
  click: () => tone(660, 0.06, 'square', 0.08),
  drop: () => { tone(140, 0.1, 'sawtooth', 0.14); tone(90, 0.14, 'sine', 0.12, 0.02); },
  clear: n => { for (let i = 0; i < Math.min(4, n + 1); i++) tone(520 + i * 130, 0.09, 'triangle', 0.12, i * 0.06); },
  build: () => { tone(523, 0.1, 'triangle', 0.12); tone(659, 0.1, 'triangle', 0.12, 0.07); tone(784, 0.14, 'triangle', 0.12, 0.14); },
  coin: () => { tone(1180, 0.05, 'square', 0.08); tone(1560, 0.08, 'square', 0.08, 0.05); },
  research: () => tone(300, 0.35, 'sine', 0.12, 0, 600),
  quest: () => { tone(523, 0.12, 'triangle', 0.13); tone(659, 0.12, 'triangle', 0.13, 0.1); tone(784, 0.2, 'triangle', 0.13, 0.2); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.14, i * 0.14)),
  lose: () => [400, 320, 240, 170].forEach((f, i) => tone(f, 0.25, 'sawtooth', 0.1, i * 0.16)),
  siege: win => {
    if (win) { tone(392, 0.12, 'square', 0.12); tone(523, 0.16, 'square', 0.12, 0.1); tone(659, 0.22, 'triangle', 0.12, 0.2); }
    else { tone(180, 0.2, 'sawtooth', 0.14); tone(120, 0.3, 'sawtooth', 0.14, 0.12); tone(80, 0.4, 'sine', 0.14, 0.26); }
  },
  merge: () => { tone(440, 0.08, 'triangle', 0.12); tone(660, 0.12, 'triangle', 0.12, 0.07); },
  combo: () => { tone(660, 0.08, 'triangle', 0.12); tone(880, 0.12, 'triangle', 0.12, 0.08); },
  route: () => { tone(392, 0.1, 'triangle', 0.11); tone(523, 0.14, 'triangle', 0.11, 0.08); },
  event: () => { tone(500, 0.08, 'sine', 0.1); tone(700, 0.1, 'sine', 0.1, 0.06); },
  boss: win => {
    if (win) [523, 659, 784, 880, 1046].forEach((f, i) => tone(f, 0.24, 'triangle', 0.15, i * 0.13));
    else { tone(160, 0.25, 'sawtooth', 0.15); tone(110, 0.35, 'sawtooth', 0.15, 0.14); tone(70, 0.5, 'sine', 0.15, 0.3); }
  },
  err: () => tone(150, 0.12, 'square', 0.1),
};

// ---------- 状态 ----------
let S = null;          // 游戏状态
let buildSel = -1;     // 手牌选中索引（建造/拆除模式）
let autoTimer = null;
const $ = id => document.getElementById(id);

// ---------- 存档 ----------
function save() { if (!S) return; try { localStorage.setItem(L.SAVE_KEY, L.serialize(S)); } catch (e) {} }
function loadSave() { try { return L.deserialize(localStorage.getItem(L.SAVE_KEY)); } catch (e) { return null; } }
function loadBest() { try { return JSON.parse(localStorage.getItem(L.BEST_KEY)) || {}; } catch (e) { return {}; } }
function saveBest(score, faction) {
  const b = loadBest();
  if (!b.score || score > b.score) { try { localStorage.setItem(L.BEST_KEY, JSON.stringify({ score, faction })); } catch (e) {} }
}
// ---------- 局外成长存档（dd_meta_v1）：只在结算/解锁变更时写 ----------
let META = null;
function loadMeta() { try { return L.parseMeta(localStorage.getItem(L.META_KEY)) || L.defaultMeta(); } catch (e) { return L.defaultMeta(); } }
function saveMeta() { try { localStorage.setItem(L.META_KEY, JSON.stringify(META)); } catch (e) {} }

// ---------- HUD ----------
function renderHUD() {
  const row = $('res-row');
  row.innerHTML = '';
  for (const k of Object.keys(RES)) {
    const d = document.createElement('div');
    d.className = 'chip';
    d.innerHTML = `${RES[k].icon}<span>${S.res[k]}</span><small>${RES[k].name}</small>`;
    row.appendChild(d);
  }
  const t = document.createElement('div');
  t.className = 'chip'; t.id = 'turn-chip';
  t.innerHTML = `⏳<span>${Math.min(S.turn, MAX_TURNS)}/${MAX_TURNS}回合</span>`;
  row.appendChild(t);
  const rg = document.createElement('div');
  rg.className = 'chip'; rg.id = 'region-chip';
  rg.innerHTML = `🗺️<span>第${S.region}/${REGIONS.segments}段</span>`;
  row.appendChild(rg);
  $('pros-fill').style.width = Math.min(100, S.pros / TARGET * 100) + '%';
  $('pros-num').textContent = `${S.pros}/${TARGET}`;
  $('castle-num').textContent = `🏰${S.castleHp}/${SIEGE.castle_hp}`;
  $('castle-num').style.color = S.castleHp <= SIEGE.castle_hp * 0.35 ? '#e05548' : '';
}

// ---------- 棋盘渲染 ----------
const cv = $('board'), ctx = cv.getContext('2d');
let CELL = 36;
function fitCanvas() {
  const wrap = $('board-wrap');
  const w = wrap.clientWidth - 8, h = wrap.clientHeight - 8;
  const nc = Math.max(24, Math.floor(Math.min(w / COLS, h / ROWS)));
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (nc === CELL && cv.width === Math.round(COLS * nc * dpr)) return; // 尺寸未变不重绘
  CELL = nc;
  cv.width = COLS * CELL * dpr; cv.height = ROWS * CELL * dpr;
  cv.style.width = COLS * CELL + 'px'; cv.style.height = ROWS * CELL + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', () => { fitCanvas(); renderBoard(); });
// 手牌渲染/弹窗开关等布局变化不触发 window resize，用 ResizeObserver 跟随棋盘容器
if (window.ResizeObserver) new ResizeObserver(() => { fitCanvas(); if (S) renderBoard(); }).observe($('board-wrap'));

function renderBoard() {
  if (!S) return;
  ctx.clearRect(0, 0, COLS * CELL, ROWS * CELL);
  // 底色
  ctx.fillStyle = '#22303f'; ctx.fillRect(0, 0, COLS * CELL, ROWS * CELL);
  // 网格与领地
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = c * CELL, y = r * CELL, cell = S.grid[L.idx(c, r)];
    ctx.fillStyle = '#2c3c4e';
    ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
    if (cell) {
      ctx.fillStyle = TERRAIN[cell.t].color;
      ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      ctx.fillStyle = '#00000022';
      ctx.fillRect(x + 1, y + CELL - 5, CELL - 2, 4);
    }
    ctx.strokeStyle = '#ffffff10';
    ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
  }
  // 建筑
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const b of S.buildings) {
    ctx.font = `${Math.floor(CELL * 0.62)}px serif`;
    ctx.fillText(BUILDINGS[b.bid].icon, b.c * CELL + CELL / 2, b.r * CELL + CELL / 2);
  }
  if (S.phase === 'play' && S.piece) {
    const drop = L.ghostRow(S);
    // 幽灵预览
    for (const [c, r] of S.piece.cells) {
      ctx.fillStyle = TERRAIN[S.piece.t].color + '44';
      ctx.fillRect(c * CELL + 2, (r + drop) * CELL + 2, CELL - 4, CELL - 4);
    }
    // 下落块
    for (const [c, r] of S.piece.cells) {
      if (r < 0) continue;
      const x = c * CELL, y = r * CELL;
      ctx.fillStyle = TERRAIN[S.piece.t].color;
      ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      ctx.fillStyle = '#ffffff33';
      ctx.fillRect(x + 1, y + 1, CELL - 2, 4);
      ctx.strokeStyle = '#ffffff66'; ctx.strokeRect(x + 1.5, y + 1.5, CELL - 3, CELL - 3);
    }
  }
  // 建造模式高亮空格
  if (buildSel >= 0) {
    const card = CARDS[S.hand[buildSel]];
    const isDemolish = card && card.type === 'action' && S.hand[buildSel] === 'c_demolish';
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cell = S.grid[L.idx(c, r)];
      const hasB = S.buildings.some(b => b.c === c && b.r === r);
      const ok = isDemolish ? (cell && !hasB) : (!cell && !hasB);
      if (ok) { ctx.fillStyle = isDemolish ? '#e0554855' : '#f6e27a33'; ctx.fillRect(c * CELL + 2, r * CELL + 2, CELL - 4, CELL - 4); }
    }
  }
}

// ---------- 手牌 ----------
function renderHand() {
  const el = $('hand');
  el.innerHTML = '';
  if (!S) return;
  S.hand.forEach((cid, i) => {
    const card = CARDS[cid];
    const lvl = S.upgrades[cid] || 0;
    const d = document.createElement('div');
    d.className = 'card' + (card.rarity > 1 ? ' r' + card.rarity : '') + (buildSel === i ? ' sel' : '');
    if (card.type === 'building') {
      const b = BUILDINGS[card.bid], cost = L.costOf(S, card.bid);
      const afford = L.canAfford(S, cost);
      if (!afford) d.classList.add('dis');
      d.innerHTML = `<span class="ic">${b.icon}</span><span>${b.name}${lvl ? '<em class="up">' + '★'.repeat(lvl) + '</em>' : ''}</span><span class="cost">${costStr(cost)}</span>`;
    } else {
      d.innerHTML = `<span class="ic">${card.icon}</span><span>${card.name}${lvl ? '<em class="up">' + '★'.repeat(lvl) + '</em>' : ''}</span><span class="cost">行动</span>`;
    }
    d.onclick = () => onHandTap(i);
    el.appendChild(d);
  });
}
function costStr(cost) { return Object.entries(cost).map(([k, v]) => `${RES[k].icon}${v}`).join(' '); }

function onHandTap(i) {
  if (!S || S.phase !== 'play') return;
  SFX.click();
  const cid = S.hand[i], card = CARDS[cid];
  if (buildSel === i) { buildSel = -1; renderHand(); renderBoard(); return; }
  if (card.type === 'action' && cid !== 'c_demolish') {
    if (L.playCard(S, i)) { buildSel = -1; afterAction(); }
    else toast('现在用不了这张牌');
    return;
  }
  buildSel = i;
  renderHand(); renderBoard();
  toast(cid === 'c_demolish' ? '点一块领地拆除' : '点一块空地建造');
}

// 画布点选（建造/拆除目标）
cv.addEventListener('pointerdown', e => {
  if (!S || buildSel < 0 || S.phase !== 'play') return;
  const rect = cv.getBoundingClientRect();
  const c = Math.floor((e.clientX - rect.left) / CELL), r = Math.floor((e.clientY - rect.top) / CELL);
  const ok = L.playCard(S, buildSel, { c, r });
  if (ok) { buildSel = -1; afterAction(); }
  else SFX.err();
});

function afterAction() {
  playEvents();
  save(); renderHUD(); renderHand(); renderBoard();
  checkEnd();
}

// ---------- 事件音效 ----------
function playEvents() {
  for (const ev of S.events) {
    if (ev.e === 'land') SFX.drop();
    else if (ev.e === 'clear') SFX.clear(ev.n);
    else if (ev.e === 'build') SFX.build();
    else if (ev.e === 'research') SFX.research();
    else if (ev.e === 'quest') SFX.quest();
    else if (ev.e === 'combo') SFX.combo();
    else if (ev.e === 'market') SFX.coin();
    else if (ev.e === 'merge') SFX.merge();
    else if (ev.e === 'siege') {
      SFX.siege(ev.win);
      toast(ev.win ? `⚔️ 击退第${ev.wave}波敌军！+${SIEGE.win_pros}繁荣` : `🏰 城堡受损 -${ev.dmg}（敌军${ev.ePow} vs 我军${ev.pPow}）`);
    }
    else if (ev.e === 'routes') SFX.route();
    else if (ev.e === 'event') SFX.event();
    else if (ev.e === 'event_done') { if (ev.text) toast(ev.text); }
    else if (ev.e === 'ambush') {
      SFX.siege(ev.win);
      toast(ev.win ? `🗡️ 伏击战告捷！我军${ev.pPow} vs 敌军${ev.ePow}` : `🗡️ 伏击战失利 -${ev.dmg}（敌军${ev.ePow} vs 我军${ev.pPow}）`);
    }
    else if (ev.e === 'boss') {
      SFX.boss(ev.win);
      toast(ev.win ? `👹 击败${BOSS.name}！通关！` : `👹 ${BOSS.name}击破城墙 -${ev.dmg}（敌军${ev.ePow} vs 我军${ev.pPow}）`);
    }
  }
  S.events = [];
}

// ---------- 回合推进 ----------
function doStep() {
  if (!S || S.phase !== 'play' || S.offers || $('modal-root').classList.contains('show')) return;
  if (S.routeChoice) { showRoutes(); return; }
  if (S.pendingEvent) { showEvent(); return; }
  L.stepDown(S);
  playEvents();
  save(); renderHUD(); renderBoard(); renderHand();
  if (S.offers) showOffers();
  if (S.routeChoice) { showRoutes(); return; }
  if (S.pendingEvent) { showEvent(); return; }
  checkEnd();
}

function playerDrop() {
  if (!S || S.phase !== 'play' || $('modal-root').classList.contains('show')) return;
  if (S.routeChoice) { showRoutes(); return; }
  if (S.pendingEvent) { showEvent(); return; }
  L.hardDrop(S);
  playEvents();
  save(); renderHUD(); renderBoard(); renderHand();
  if (S.offers) showOffers();
  if (S.routeChoice) { showRoutes(); return; }
  if (S.pendingEvent) { showEvent(); return; }
  checkEnd();
}

function checkEnd() { if (S && S.phase === 'over') showSettlement(); }

// ---------- 输入 ----------
$('btn-left').onclick = () => { SFX.click(); if (L.movePiece(S, -1)) renderBoard(); };
$('btn-right').onclick = () => { SFX.click(); if (L.movePiece(S, 1)) renderBoard(); };
$('btn-rot').onclick = () => { SFX.click(); if (L.rotatePiece(S)) renderBoard(); };
$('btn-drop').onclick = () => { SFX.click(); playerDrop(); };
addEventListener('keydown', e => {
  if (!S || S.phase !== 'play' || $('modal-root').classList.contains('show')) return;
  if (e.key === 'ArrowLeft') { if (L.movePiece(S, -1)) renderBoard(); }
  else if (e.key === 'ArrowRight') { if (L.movePiece(S, 1)) renderBoard(); }
  else if (e.key === 'ArrowUp' || e.key === 'x' || e.key === 'z') { if (L.rotatePiece(S)) renderBoard(); }
  else if (e.key === ' ') { e.preventDefault(); playerDrop(); }
});
// 画布左右滑动移动、上滑旋转、下滑速降（不与建造模式冲突）
let touchStart = null;
cv.addEventListener('pointerdown', e => { if (buildSel < 0) touchStart = [e.clientX, e.clientY]; });
cv.addEventListener('pointerup', e => {
  if (!touchStart || buildSel >= 0 || !S || S.phase !== 'play') { touchStart = null; return; }
  const dx = e.clientX - touchStart[0], dy = e.clientY - touchStart[1];
  touchStart = null;
  if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) { const dir = dx > 0 ? 1 : -1; if (L.movePiece(S, dir)) renderBoard(); }
  else if (dy > 40) playerDrop();
  else if (dy < -40) { if (L.rotatePiece(S)) renderBoard(); }
});

// ---------- 弹窗 ----------
function showModal(html) { const m = $('modal-root'); m.innerHTML = `<div class="modal">${html}</div>`; m.classList.add('show'); }
function closeModal() { $('modal-root').classList.remove('show'); $('modal-root').innerHTML = ''; }

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.style.display = 'block';
  clearTimeout(t._h);
  t._h = setTimeout(() => t.style.display = 'none', 1600);
}

function showFactionSelect() {
  let html = `<h2>🏛️ 选择你的公国</h2><p style="text-align:center;opacity:.75;font-size:12px">3段冒险：繁荣达 ${TARGET} 提前获胜；走完全程并击败要塞领主即通关</p>`;
  for (const [id, f] of Object.entries(FACTIONS)) {
    html += `<div class="faction-card" data-f="${id}"><span class="fic">${f.icon}</span><div><div class="fname" style="color:${f.color}">${f.name}</div><div class="ftag">${f.tagline}</div></div></div>`;
  }
  showModal(html);
  document.querySelectorAll('.faction-card').forEach(el => el.onclick = () => {
    SFX.build();
    startGame(el.dataset.f);
  });
}

function startGame(faction) {
  S = L.applyMeta(L.newState(faction), META);
  buildSel = -1;
  metaSettled = false;
  save();
  closeModal();
  renderHUD(); renderHand(); renderBoard();
  startAuto();
  if (!localStorage.getItem('dd_tut_done')) showTutorial();
}

function showTutorial() {
  const steps = [
    { ic: '🧱', t: '落块造领地', d: '左右移动方块，按「⬇ 放置」落进领地。凑满一整行会消除，变成粮食、木材、金币、石料。' },
    { ic: '🏡', t: '盖建筑赚繁荣', d: `每 3 回合抽 3 张牌挑 1 张。建筑牌点一下，再点空地就能盖。建筑每回合产出，繁荣满 ${TARGET} 就赢。` },
    { ic: '🔬', t: '研究定打法', d: '资源投入研究解锁加成，任务给奖励。三个公国开局、专属建筑和任务各不相同。' },
  ];
  let i = 0;
  const show = () => {
    const s = steps[i];
    showModal(`<div class="tut-img">${s.ic}</div><h2>${s.t}</h2><p>${s.d}</p><div class="btn-row"><button class="mbtn" id="tut-next">${i < steps.length - 1 ? '下一步' : '开治！'}</button></div><p style="text-align:center;font-size:11px;opacity:.6">${i + 1}/${steps.length}</p>`);
    $('tut-next').onclick = () => {
      SFX.click();
      i++;
      if (i < steps.length) show();
      else { try { localStorage.setItem('dd_tut_done', '1'); } catch (e) {} closeModal(); }
    };
  };
  show();
}

function showOffers() {
  if (!S.offers) return;
  let html = '<h2>🃏 挑一张牌</h2>';
  S.offers.forEach((cid, i) => {
    const card = CARDS[cid];
    const lvl = S.upgrades[cid] || 0;
    const stars = lvl ? `<em class="up">${'★'.repeat(lvl)}</em>` : '';
    if (card.type === 'building') {
      const b = BUILDINGS[card.bid];
      html += `<div class="offer-card" data-i="${i}"><span class="oic">${b.icon}</span><div><div class="oname">${b.name}${card.rarity > 1 ? ' ★'.repeat(card.rarity - 1) : ''}${stars}</div><div class="odesc">${b.desc}</div><div class="odesc">费用 ${costStr(L.costOf(S, card.bid))}</div></div></div>`;
    } else {
      html += `<div class="offer-card" data-i="${i}"><span class="oic">${card.icon}</span><div><div class="oname">${card.name}${stars}</div><div class="odesc">${card.desc}</div></div></div>`;
    }
  });
  html += '<div class="btn-row"><button class="mbtn ghost" id="offer-skip">跳过</button></div>';
  showModal(html);
  document.querySelectorAll('.offer-card').forEach(el => el.onclick = () => {
    SFX.coin();
    L.pickOffer(S, +el.dataset.i);
    closeModal(); save(); renderHand();
  });
  $('offer-skip').onclick = () => { SFX.click(); L.skipOffers(S); closeModal(); save(); };
}

// ---------- 市场 ----------
function showMarket() {
  const rate = S.research.includes('trade_routes') ? MARKET.sell_gain_trade : MARKET.sell_gain;
  const tradable = ['food', 'wood', 'stone'];
  let html = `<h2>🏪 市场</h2><p style="text-align:center;font-size:12px;opacity:.75">金币 ${S.res.gold} · 卖出汇率 5资源→${rate}金币${S.research.includes('trade_routes') ? '（商路加成）' : ''}</p>`;
  html += '<h3>💱 资源兑换</h3><div class="mkt-grid">';
  for (const k of tradable) {
    html += `<div class="mkt-row"><span>${RES[k].icon}${RES[k].name} ×${S.res[k]}</span><span><button class="mbtn ghost mkt-s" data-k="${k}" ${S.res[k] >= MARKET.sell_n ? '' : 'disabled'}>卖5→${rate}🪙</button><button class="mbtn ghost mkt-b" data-k="${k}" ${S.res.gold >= MARKET.buy_cost ? '' : 'disabled'}>买5 🪙${MARKET.buy_cost}</button></span></div>`;
  }
  html += '</div>';
  html += `<h3>🃏 卡牌交易</h3><div class="btn-row"><button class="mbtn" id="mkt-buycard" ${S.res.gold >= MARKET.card_price ? '' : 'disabled'}>买一张随机牌 🪙${MARKET.card_price}</button></div>`;
  html += '<h3>✂️ 精简牌组（卖牌）</h3><div class="mkt-list">';
  if (!S.deck.length) html += '<p style="font-size:12px;opacity:.6">牌库空了（都在手里/弃牌堆）</p>';
  S.deck.forEach((cid, i) => {
    const card = CARDS[cid];
    const nm = card.type === 'building' ? BUILDINGS[card.bid].name : card.name;
    const ic = card.type === 'building' ? BUILDINGS[card.bid].icon : card.icon;
    html += `<div class="mkt-row"><span>${ic}${nm}${S.upgrades[cid] ? '<em class="up">' + '★'.repeat(S.upgrades[cid]) + '</em>' : ''}</span><button class="mbtn ghost mkt-sell" data-i="${i}">卖 🪙${MARKET.sell_card}</button></div>`;
  });
  html += '</div>';
  html += `<h3>⭐ 升级卡牌（每级产出/效果+1，上限${MARKET.upgrade_max}级）</h3><div class="mkt-list">`;
  const upgradable = [...new Set([...S.deck, ...S.hand])];
  if (!upgradable.length) html += '<p style="font-size:12px;opacity:.6">没有可升级的牌</p>';
  upgradable.forEach(cid => {
    const card = CARDS[cid];
    const nm = card.type === 'building' ? BUILDINGS[card.bid].name : card.name;
    const ic = card.type === 'building' ? BUILDINGS[card.bid].icon : card.icon;
    const cur = S.upgrades[cid] || 0;
    const maxed = cur >= MARKET.upgrade_max;
    html += `<div class="mkt-row"><span>${ic}${nm}${cur ? '<em class="up">' + '★'.repeat(cur) + '</em>' : ''}</span><button class="mbtn ghost mkt-up" data-c="${cid}" ${maxed || S.res.gold < MARKET.upgrade_cost ? 'disabled' : ''}>${maxed ? '已满级' : `升级 🪙${MARKET.upgrade_cost}`}</button></div>`;
  });
  html += '</div><div class="btn-row"><button class="mbtn ghost" id="mkt-close">关闭</button></div>';
  showModal(html);
  document.querySelectorAll('.mkt-s').forEach(el => el.onclick = () => {
    if (L.tradeSell(S, el.dataset.k)) { save(); renderHUD(); showMarket(); } else SFX.err();
  });
  document.querySelectorAll('.mkt-b').forEach(el => el.onclick = () => {
    if (L.tradeBuy(S, el.dataset.k)) { save(); renderHUD(); showMarket(); } else SFX.err();
  });
  $('mkt-buycard').onclick = () => {
    if (L.marketBuyCard(S)) { save(); renderHUD(); renderHand(); showMarket(); } else SFX.err();
  };
  document.querySelectorAll('.mkt-sell').forEach(el => el.onclick = () => {
    if (L.marketSellCard(S, +el.dataset.i)) { save(); renderHUD(); showMarket(); } else SFX.err();
  });
  document.querySelectorAll('.mkt-up').forEach(el => el.onclick = () => {
    if (L.marketUpgradeCard(S, el.dataset.c)) { save(); renderHUD(); renderHand(); showMarket(); } else SFX.err();
  });
  $('mkt-close').onclick = () => { SFX.click(); closeModal(); };
}

// ---------- 军队 ----------
function nextSiegeTurn() { return S.turn + (SIEGE.interval - (S.turn % SIEGE.interval)); }
function showArmy() {
  let html = `<h2>⚔️ 军队</h2><p style="text-align:center;font-size:12px;opacity:.75">🏰 城堡耐久 ${S.castleHp}/${SIEGE.castle_hp} · 下一波敌军第 ${Math.min(nextSiegeTurn(), MAX_TURNS)} 回合</p>`;
  if (!S.army.length) html += '<p style="text-align:center;font-size:12px;opacity:.6">暂无军队——建造兵营/射箭场/马厩招募士兵，敌军每4回合来攻</p>';
  for (const g of S.army) {
    const u = UNITS[g.t];
    html += `<div class="army-row"><span class="aic">${u.icon}</span><div><div class="oname">${u.name} Lv.${g.lvl} ×${g.n}</div><div class="odesc">攻击${u.atk} · ${u.desc}</div></div>${g.n >= 2 && g.lvl < SIEGE.max_lvl ? `<button class="mbtn ghost army-m" data-t="${g.t}" data-l="${g.lvl}">合并</button>` : ''}</div>`;
  }
  html += '<div class="btn-row"><button class="mbtn ghost" id="army-close">关闭</button></div>';
  showModal(html);
  document.querySelectorAll('.army-m').forEach(el => el.onclick = () => {
    if (L.mergeUnits(S, el.dataset.t, +el.dataset.l)) { save(); renderHUD(); showArmy(); } else SFX.err();
  });
  $('army-close').onclick = () => { SFX.click(); closeModal(); };
}

// ---------- 冒险地图：分支路线 / 事件 / 商店 ----------
function showRoutes() {
  if (!S.routeChoice) return;
  let html = `<h2>🗺️ 第${S.region}段路程结束</h2><p style="text-align:center;font-size:12px;opacity:.75">选择下一段要走的路</p>`;
  S.routeChoice.forEach((rid, i) => {
    const r = ROUTES[rid];
    html += `<div class="offer-card route-card" data-i="${i}"><span class="oic">${r.icon}</span><div><div class="oname">${r.name}</div><div class="odesc">${r.desc}</div></div></div>`;
  });
  showModal(html);
  document.querySelectorAll('.route-card').forEach(el => el.onclick = () => {
    SFX.route();
    const rid = S.routeChoice[+el.dataset.i];
    if (!L.chooseRoute(S, +el.dataset.i)) { SFX.err(); return; }
    save(); renderHUD(); renderHand(); renderBoard();
    closeModal();
    if (S.pendingEvent) showEvent();
    else if (ROUTES[rid] && ROUTES[rid].encounter === 'shop') showShop();
    else { playEvents(); checkEnd(); }
  });
}
function showEvent() {
  if (!S.pendingEvent) return;
  const evt = EVENTS.find(e => e.id === S.pendingEvent.id);
  if (!evt) { S.pendingEvent = null; return; }
  let html = `<h2>${evt.icon} ${evt.name}</h2><p style="text-align:center;font-size:13px;line-height:1.6">${evt.desc}</p>`;
  evt.options.forEach((opt, i) => {
    const afford = !opt.cost || L.canAfford(S, opt.cost);
    html += `<div class="offer-card event-opt" data-i="${i}" style="${afford ? '' : 'opacity:.45'}"><span class="oic">${i === 0 ? '🅰️' : '🅱️'}</span><div><div class="oname" style="font-size:13px">${opt.label}</div></div></div>`;
  });
  showModal(html);
  document.querySelectorAll('.event-opt').forEach(el => el.onclick = () => {
    if (!L.resolveEvent(S, +el.dataset.i)) { SFX.err(); return; }
    SFX.event();
    save(); renderHUD(); renderHand(); renderBoard();
    closeModal();
    playEvents();
    checkEnd();
  });
}
function showShop() {
  const canRepair = S.castleHp < SIEGE.castle_hp;
  let html = `<h2>🏪 随行商店</h2><p style="text-align:center;font-size:12px;opacity:.75">金币 ${S.res.gold} · 商队价格比市场优惠</p>`;
  html += `<div class="mkt-row"><span>🃏 随机卡牌</span><button class="mbtn ghost shop-b" data-act="card" ${S.res.gold >= SHOP.card_price ? '' : 'disabled'}>🪙${SHOP.card_price}</button></div>`;
  html += `<div class="mkt-row"><span>⚔️ 招募2名士兵</span><button class="mbtn ghost shop-b" data-act="unit" ${S.res.gold >= SHOP.unit_cost ? '' : 'disabled'}>🪙${SHOP.unit_cost}</button></div>`;
  html += `<div class="mkt-row"><span>🏰 修复城堡+${SHOP.repair_n}</span><button class="mbtn ghost shop-b" data-act="repair" ${canRepair && S.res.gold >= SHOP.repair_cost ? '' : 'disabled'}>🪙${SHOP.repair_cost}</button></div>`;
  for (const k of ['food', 'wood', 'stone']) {
    html += `<div class="mkt-row"><span>${RES[k].icon}${RES[k].name} ×${S.res[k]}</span><button class="mbtn ghost shop-b" data-act="res" data-k="${k}" ${S.res.gold >= SHOP.res_cost ? '' : 'disabled'}>🪙${SHOP.res_cost}</button></div>`;
  }
  html += '<div class="btn-row"><button class="mbtn ghost" id="shop-close">启程</button></div>';
  showModal(html);
  document.querySelectorAll('.shop-b').forEach(el => el.onclick = () => {
    const act = el.dataset.act;
    let ok = false;
    if (act === 'card') ok = L.shopBuyCard(S);
    else if (act === 'unit') ok = L.shopRecruit(S);
    else if (act === 'repair') ok = L.shopRepair(S);
    else if (act === 'res') ok = L.shopBuyRes(S, el.dataset.k);
    if (ok) { SFX.coin(); save(); renderHUD(); renderHand(); showShop(); } else SFX.err();
  });
  $('shop-close').onclick = () => { SFX.click(); closeModal(); playEvents(); checkEnd(); };
}

function showResearch() {
  let html = '<h2>🔬 研究</h2>';
  for (const [id, r] of Object.entries(RESEARCH)) {
    const done = S.research.includes(id);
    const ok = L.canResearch(S, id);
    const locked = !r.req.every(q => S.research.includes(q));
    html += `<div class="rnode ${done ? 'done' : ''} ${locked ? 'locked' : ''}"><span class="ric">${r.icon}</span><div><div class="oname">${r.name}</div><div class="odesc">${r.desc}</div><div class="odesc">${done ? '✓ 已研究' : '费用 ' + costStr(r.cost)}</div></div>${done ? '' : `<button class="mbtn rbtn" data-r="${id}" ${ok ? '' : 'disabled'}>研究</button>`}</div>`;
  }
  html += '<div class="btn-row"><button class="mbtn ghost" id="r-close">关闭</button></div>';
  showModal(html);
  document.querySelectorAll('[data-r]').forEach(el => el.onclick = () => {
    if (L.research(S, el.dataset.r)) { save(); renderHUD(); showResearch(); }
    else SFX.err();
  });
  $('r-close').onclick = () => { SFX.click(); closeModal(); };
}

function showQuests() {
  const f = FACTIONS[S.faction];
  let html = `<h2>${f.icon} ${f.name} · 任务线</h2>`;
  f.quests.forEach((q, i) => {
    const done = i < S.questIdx, now = i === S.questIdx;
    html += `<div class="qstep ${done ? 'done' : ''} ${now ? 'now' : ''}"><span class="qic">${done ? '✅' : now ? '🎯' : '🔒'}</span><div><div class="oname">${q.name}</div><div class="odesc">${q.desc}</div><div class="odesc">奖励：${q.reward && q.reward.card ? '稀有牌+' : ''}${Object.entries(q.reward || {}).filter(([k]) => k !== 'card').map(([k, v]) => `${RES[k].icon}${v}`).join(' ')} +繁荣${q.rwPros}</div></div></div>`;
  });
  html += '<div class="btn-row"><button class="mbtn ghost" id="q-close">关闭</button></div>';
  showModal(html);
  $('q-close').onclick = () => { SFX.click(); closeModal(); };
}

function rating(pros, win, bossWin) {
  if (bossWin) return { t: '传奇通关', ic: '👑' };
  if (!win) return { t: '领地待兴', ic: '🌧️' };
  if (pros >= 160) return { t: '大公之治', ic: '🏰' };
  return { t: '繁荣公国', ic: '🎉' };
}

// ---------- 议事厅（阶段5局外成长面板） ----------
function showMeta() {
  const st = META.stats;
  const wr = st.runs ? Math.round(st.wins / st.runs * 100) : 0;
  let html = `<h2>🎖️ 议事厅</h2><p style="text-align:center;font-size:12px;opacity:.75">勋章 ${META.currency} · 已完成 ${st.runs} 局 · 胜率 ${wr}% · 最佳 ${st.bestScore} 分</p>`;
  // 永久加成
  html += '<h3>⭐ 永久加成（开局生效，重开带进去）</h3><div class="mkt-list">';
  for (const [id, p] of Object.entries(META_PERKS)) {
    const lvl = META.perks[id] || 0;
    const maxed = lvl >= p.max;
    const cost = maxed ? 0 : p.cost[lvl];
    html += `<div class="mkt-row"><span>${p.icon} ${p.name}<small style="opacity:.6"> ${p.desc}</small>${lvl ? '<em class="up">' + '★'.repeat(lvl) + '</em>' : ''}</span><button class="mbtn ghost perk-buy" data-p="${id}" ${maxed || META.currency < cost ? 'disabled' : ''}>${maxed ? '已满级' : `购买 🎖️${cost}`}</button></div>`;
  }
  html += '</div>';
  // 跨局卡牌解锁
  html += '<h3>🃏 跨局卡牌解锁</h3><div class="mkt-list">';
  for (const [uid, u] of Object.entries(UNLOCKS)) {
    const b = BUILDINGS[uid];
    const got = META.unlocked.includes(uid);
    const ready = L.unlockReady(META, uid);
    html += `<div class="mkt-row unlock-row"><span>${b.icon} ${b.name}<small style="opacity:.6"> ${u.faction === S.faction ? '本阵营' : FACTIONS[u.faction].name}专属</small>${got ? '<em class="up">✓ 已入开局牌库</em>' : ''}</span><span style="font-size:11px;opacity:.75">${got ? '已解锁' : ready ? '本局结算解锁' : u.condText}</span></div>`;
  }
  html += '</div>';
  // 长期任务
  html += '<h3>📜 长期任务（跨局累计）</h3><div class="mkt-list">';
  for (const q of LONG_QUESTS) {
    const cur = Math.min(st[q.stat] || 0, q.target);
    const done = META.longDone.includes(q.id);
    html += `<div class="mkt-row lq-row"><span>${done ? '✅' : '🎯'} ${q.name}<small style="opacity:.6"> ${q.desc}</small></span><span style="font-size:11px;opacity:.75">${done ? `已完成 +${q.medals}🎖️` : `${cur}/${q.target} · +${q.medals}🎖️`}</span></div>`;
  }
  html += '</div>';
  // 成就
  html += '<h3>🏅 成就</h3><div class="mkt-list">';
  for (const a of ACHIEVEMENTS) {
    const done = META.achievements.includes(a.id);
    html += `<div class="mkt-row ach-row"><span>${done ? '🏅' : '▫️'} ${a.name}<small style="opacity:.6"> ${a.desc}</small></span><span style="font-size:11px;opacity:.75">+${a.medals}🎖️</span></div>`;
  }
  html += '</div><div class="btn-row"><button class="mbtn ghost" id="meta-close">关闭</button></div>';
  showModal(html);
  document.querySelectorAll('.perk-buy').forEach(el => el.onclick = () => {
    if (L.buyPerk(META, el.dataset.p)) { SFX.coin(); saveMeta(); showMeta(); } else SFX.err();
  });
  $('meta-close').onclick = () => { SFX.click(); closeModal(); };
}

let metaSettled = false; // 结算入册只跑一次（checkEnd 可能多次触发）
function showSettlement() {
  if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
  const bossWin = S.result === 'boss_win';
  const win = S.result === 'win' || bossWin;
  saveBest(S.score, S.faction);
  // 阶段5：结算入册跨局成长（统计/勋章/成就/长期任务/卡牌解锁），只在结算时写 meta
  let rep = null;
  if (!metaSettled) { rep = L.settleRun(S, META); saveMeta(); metaSettled = true; }
  const best = loadBest();
  const r = rating(S.pros, win, bossWin);
  const f = FACTIONS[S.faction];
  let title = bossWin ? '👑 击败要塞领主，通关！' : win ? '🏆 繁荣达成！' : S.result === 'full' ? '⛰️ 领地满了' : S.result === 'siege' ? '🏰 城堡陷落' : '⏳ 回合耗尽';
  let metaHtml = '';
  if (rep) {
    metaHtml = `<p style="text-align:center;font-size:13px">🎖️ 勋章 +<b>${rep.medals}</b>（现有 ${META.currency}）</p>`;
    const names = [];
    for (const uid of rep.newUnlocks) names.push(`🃏 新卡解锁：${BUILDINGS[uid] ? BUILDINGS[uid].name : uid}（已入${f.name}开局牌库）`);
    for (const aid of rep.newAchievements) { const a = ACHIEVEMENTS.find(x => x.id === aid); if (a) names.push(`🏅 成就达成：${a.name}`); }
    for (const lid of rep.longDone) { const q = LONG_QUESTS.find(x => x.id === lid); if (q) names.push(`📜 长期任务完成：${q.name}（+${q.medals}勋章）`); }
    if (names.length) metaHtml += `<p style="text-align:center;font-size:12px;color:#f6e27a">${names.join('<br>')}</p>`;
  }
  showModal(`<h2>${title}</h2><div class="rate">${r.ic}</div><p style="text-align:center;font-size:16px;font-weight:800">${r.t}</p>
  <p style="text-align:center">得分 <b>${S.score}</b> · 繁荣 <b>${S.pros}</b> · 最佳 <b>${best.score || S.score}</b></p>
  <p style="text-align:center;font-size:12px;opacity:.7">${f.icon}${f.name} · 第${S.region}段 · 建筑${S.built}座 · 任务${S.questIdx}/${f.quests.length}</p>
  ${metaHtml}
  <div class="btn-row"><button class="mbtn" id="s-retry">再来一局</button><button class="mbtn ghost" id="s-faction">换公国</button></div>`);
  if (win) SFX.win(); else SFX.lose();
  $('s-retry').onclick = () => { SFX.click(); startGame(S.faction); };
  $('s-faction').onclick = () => { SFX.click(); S = null; localStorage.removeItem(L.SAVE_KEY); showFactionSelect(); };
}

// ---------- 底部按钮 ----------
$('btn-research').onclick = () => { SFX.click(); showResearch(); };
$('btn-quests').onclick = () => { SFX.click(); showQuests(); };
$('btn-market').onclick = () => { SFX.click(); showMarket(); };
$('btn-army').onclick = () => { SFX.click(); showArmy(); };
$('btn-meta').onclick = () => { SFX.click(); showMeta(); };

// ---------- 自动下落 ----------
function startAuto() {
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = setInterval(() => {
    if (document.hidden) return;
    doStep();
  }, 1300);
}

// ---------- 启动 ----------
function boot() {
  fitCanvas();
  META = loadMeta();
  const saved = loadSave();
  if (saved && saved.phase === 'play') {
    S = saved;
    renderHUD(); renderHand(); renderBoard(); startAuto();
    showModal(`<h2>继续上局？</h2><p style="text-align:center">${FACTIONS[S.faction].icon}${FACTIONS[S.faction].name} · 第${S.region}段 · 第 ${S.turn} 回合 · 繁荣 ${S.pros}</p><div class="btn-row"><button class="mbtn" id="c-yes">继续</button><button class="mbtn ghost" id="c-no">重新开始</button></div>`);
    $('c-yes').onclick = () => { SFX.click(); closeModal(); if (S.routeChoice) showRoutes(); else if (S.pendingEvent) showEvent(); };
    $('c-no').onclick = () => { SFX.click(); S = null; localStorage.removeItem(L.SAVE_KEY); showFactionSelect(); };
  } else {
    showFactionSelect();
  }
}
boot();

// ---------- 测试钩子（E2E 用，不影响正常游玩） ----------
window.__DD = {
  get state() { return S; },
  logic: L, data: { COLS, ROWS, TARGET, TERRAIN, BUILDINGS, CARDS, RESEARCH, FACTIONS, SHAPES, SHAPE_KEYS },
  debug: {
    start: f => { startGame(f); },
    setPiece: (t, key) => {
      if (!S || !S.piece) return;
      S.piece.t = t;
      if (key && window.__DD.data.SHAPES[key]) {
        const cells = window.__DD.data.SHAPES[key].cells.map(([c, r]) => [c, r]);
        const maxC = Math.max(...cells.map(x => x[0]));
        const x = Math.min(3, COLS - maxC);
        S.piece.cells = cells.map(([c, r]) => [c + x, r]);
      }
      renderBoard();
    },
    grant: res => { for (const k in res) S.res[k] += res[k]; renderHUD(); },
    addPros: n => { L.addPros(S, n); renderHUD(); },
    fillRow: (r, t) => { for (let c = 0; c < COLS; c++) S.grid[L.idx(c, r)] = { t }; renderBoard(); },
    errors: () => window.__DD_ERRORS,
    renderHand: () => { if (S) renderHand(); },
    stopAuto: () => { if (autoTimer) { clearInterval(autoTimer); autoTimer = null; } },
    // 阶段5测试夹具：只做跨局勋章资源准备（与 debug.grant 同口径），面板交互仍走真实点击
    grantMedals: n => { META.currency += n; saveMeta(); },
    get meta() { return META; },
  },
};
