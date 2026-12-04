// main.js — 弹球英雄：渲染 + 输入 + 音效 + 联机（逻辑在 logic.js）
import {
  COLS, ROWS, START_LIFE, START_GOLD, START_BALLS, MAX_BALLS, GACHA_COST, PENDING_MAX,
  MAX_STAR, BLOCK_COOLDOWN, WAVES_TOTAL, BLOCK_TYPES, RARITY_NAMES, RARITY_COLORS,
  createRng, isBossWave, waveMonsterHp, waveSpawnList, killGold, waveClearBonus, sellValue,
  rollGacha, stepBall, launchBall, canMerge, tickMonsterEffects, fireBlock,
  validateMap, stepPathMonster, pathSpawnList,
} from './logic.js';

// ---------- 常量 ----------
const SAVE_KEY = 'bhero_save_v1';

// ---------- DOM ----------
const $ = id => document.getElementById(id);
const canvas = $('field'), ctx = canvas.getContext('2d');
const hud = { life: $('hudLife'), gold: $('hudGold'), wave: $('hudWave'), balls: $('hudBalls'), opp: $('hudOpp') };
const bottomBar = $('bottomBar'), pendingBar = $('pendingBar');
const menuEl = $('menu'), resultEl = $('result'), toastEl = $('toast');

// ---------- 全局状态 ----------
const G = {
  screen: 'menu',
  life: START_LIFE, gold: START_GOLD, wave: 0,
  blocks: [], balls: [], monsters: [], parts: [], fx: [],
  pending: [], sel: null, // sel: {kind:'block'|'pending', ref}
  waveQueue: [], spawnT: 0, waveActive: false, interT: 0,
  kills: 0, dmgDealt: {}, topBlock: null,
  save: { bestWave: 0, wins: 0, kills: 0 },
  muted: localStorage.getItem('bhero_mute') === '1',
  rng: createRng(Date.now() & 0xffffffff),
  mp: { on: false, room: '', isHost: false, oppLife: null, client: null, over: false },
  time: 0,
  cmap: null, // 自定义地图（编辑器导入）：{cols,rows,path,towerCells,name}
};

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
  bounce: () => beep(220, 0.04, 'square', 0.05),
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
function updateHud() {
  hud.life.textContent = G.life;
  hud.gold.textContent = G.gold;
  hud.wave.textContent = G.wave === 0 ? '-' : `${G.wave}/${WAVES_TOTAL}`;
  hud.balls.textContent = G.balls.length;
  hud.opp.textContent = G.mp.on ? (G.mp.oppLife === null ? '?' : G.mp.oppLife) : '-';
  $('gachaBtn').disabled = G.gold < GACHA_COST || (G.blocks.length >= MC() * MR() && G.pending.length >= PENDING_MAX);
  renderPending();
}

// 当前模式的行列（自定义地图用地图的，经典模式用常量）
function MC() { return G.cmap ? G.cmap.cols : COLS; }
function MR() { return G.cmap ? G.cmap.rows : ROWS; }
// 该格是否允许摆塔：自定义地图限 towerCells（空=全场），经典模式全场
function canPlaceAt(col, row) {
  if (!G.cmap || !G.cmap.towerCells || !G.cmap.towerCells.length) return true;
  return G.cmap.towerCells.some(p => p[0] === col && p[1] === row);
}

// ---------- 待选栏 ----------
function renderPending() {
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
function doGacha() {
  if (G.gold < GACHA_COST) return;
  if (G.blocks.length >= MC() * MR() && G.pending.length >= PENDING_MAX) return;
  G.gold -= GACHA_COST;
  const r = rollGacha(G.rng);
  SFX.gacha();
  const card = { type: r.type, rarity: r.rarity, star: 1 };
  if (G.blocks.length < MC() * MR()) {
    // 有空格：自动放到随机空格（自定义地图限塔区）
    const empty = [];
    for (let c = 0; c < MC(); c++) for (let rw = 0; rw < MR(); rw++) {
      if (!G.blocks.some(b => b.col === c && b.row === rw) && canPlaceAt(c, rw)) empty.push({ col: c, row: rw });
    }
    const spot = empty[Math.floor(G.rng() * empty.length)];
    G.blocks.push({ ...spot, ...card, cd: 0 });
    showGachaFx(card, '已上场');
  } else if (G.pending.length < PENDING_MAX) {
    G.pending.push(card);
    showGachaFx(card, '待选栏');
  }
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

// ---------- 场地点击：放方块 / 合成 ----------
canvas.addEventListener('pointerdown', e => {
  if (G.screen !== 'playing') return;
  const r = canvas.getBoundingClientRect();
  const col = Math.floor((e.clientX - r.left) / cell), row = Math.floor((e.clientY - r.top) / cell);
  if (col < 0 || col >= MC() || row < 0 || row >= MR()) return;
  const hit = G.blocks.find(b => b.col === col && b.row === row);
  if (G.sel && G.sel.kind === 'pending' && !hit) {
    if (!canPlaceAt(col, row)) { toast('这里不能摆塔，只能摆在亮起的格子里', 1600); return; }
    // 放置待选方块
    const p = G.pending[G.sel.idx];
    G.blocks.push({ col, row, type: p.type, rarity: p.rarity, star: p.star, cd: 0 });
    G.pending.splice(G.sel.idx, 1);
    G.sel = null; SFX.click(); updateHud();
  } else if (hit && G.sel && G.sel.kind === 'block' && G.sel.ref !== hit && canMerge(G.sel.ref, hit)) {
    // 合成
    hit.star++;
    G.blocks.splice(G.blocks.indexOf(G.sel.ref), 1);
    G.sel = null; SFX.merge();
    burst(col + 0.5, row + 0.5, '#fbbf24', 14);
    updateHud();
  } else if (hit) {
    G.sel = (G.sel && G.sel.kind === 'block' && G.sel.ref === hit) ? null : { kind: 'block', ref: hit };
    SFX.click();
  } else {
    G.sel = null;
  }
});

// ---------- 波次 ----------
function startWave(w) {
  G.wave = w;
  G.waveQueue = G.cmap ? pathSpawnList(w, G.rng, G.cmap.path) : waveSpawnList(w, G.rng);
  G.spawnT = 0; G.waveActive = true;
  // 单球设定（用户 2026-12-04 定）：每波只重置球的位置与方向，不补球；将来广告加球接在 MAX_BALLS 上
  for (const b of G.balls) { const nb = launchBall(G.rng); b.x = nb.x; b.y = nb.y; b.vx = nb.vx; b.vy = nb.vy; }
  SFX.wave();
  toast(isBossWave(w) ? `⚠️ 第 ${w} 波 · BOSS 来了！` : `第 ${w} 波开始`, 1400);
  updateHud();
}
function endWave() {
  G.waveActive = false;
  G.gold += waveClearBonus(G.wave);
  toast(`第 ${G.wave} 波通关！+${waveClearBonus(G.wave)} 金币`, 1400);
  SFX.gold();
  if (G.wave >= WAVES_TOTAL) { finish(true); return; }
  G.interT = 1.4;
}

// ---------- 怪物 ----------
function spawnTick(dt) {
  G.spawnT += dt;
  while (G.waveQueue.length && G.waveQueue[0].delay <= G.spawnT) {
    const m = G.waveQueue.shift();
    G.monsters.push({ ...m, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0, id: Math.random().toString(36).slice(2) });
  }
}
function updateMonsters(dt) {
  for (let i = G.monsters.length - 1; i >= 0; i--) {
    const m = G.monsters[i];
    const dot = tickMonsterEffects(m, dt);
    if (dot > 0) m.hp -= dot;
    if (G.cmap) {
      // 自定义地图：沿路径行走
      if (m.dist >= 0 || m.dist + m.speed * (m.slowF ?? 1) * dt >= 0) {
        const arrived = stepPathMonster(m, dt, G.cmap.path);
        if (arrived) {
          G.monsters.splice(i, 1);
          G.life--;
          SFX.leak();
          flashRed();
          if (G.mp.on) mpSend({ t: 'life', v: G.life });
          if (G.life <= 0) { finish(false); return; }
          continue;
        }
      } else {
        m.dist += m.speed * (m.slowF ?? 1) * dt; // 还没进图，只推进距离
      }
    } else {
      m.y += m.speed * (m.slowF ?? 1) * dt;
    }
    if (m.hp <= 0) {
      G.monsters.splice(i, 1);
      G.kills++; G.save.kills++;
      G.gold += killGold(G.wave);
      burst(m.col + 0.5, Math.max(0.2, m.y), m.boss ? '#f43f5e' : '#f97316', m.boss ? 26 : 10);
      SFX.gold();
      continue;
    }
    if (!G.cmap && m.y >= ROWS + 0.3) {
      G.monsters.splice(i, 1);
      G.life--;
      SFX.leak();
      flashRed();
      if (G.mp.on) mpSend({ t: 'life', v: G.life });
      if (G.life <= 0) { finish(false); return; }
    }
  }
}

// ---------- 主循环 ----------
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  G.time += dt;
  if (G.screen !== 'playing') { draw(); return; }

  if (G.waveActive) {
    spawnTick(dt);
    updateMonsters(dt);
    if (G.screen !== 'playing') return;
    if (!G.waveQueue.length && !G.monsters.length) endWave();
  } else if (G.wave > 0 && G.wave < WAVES_TOTAL) {
    G.interT -= dt;
    if (G.interT <= 0) startWave(G.wave + 1);
  }

  // 球物理
  for (const b of G.balls) {
    const evs = stepBall(b, dt, G.blocks);
    for (const ev of evs) {
      if (ev.kind === 'bounce') { SFX.bounce(); }
      else if (ev.kind === 'blockHit') {
        const bl = ev.block;
        burst(b.x, b.y, BLOCK_TYPES[bl.type].color, 3, 0.25);
        if (bl.cd <= 0) {
          bl.cd = BLOCK_COOLDOWN;
          const fxs = fireBlock(bl, G.monsters);
          for (const f of fxs) {
            if (f.kind === 'gold') {
              G.gold += f.gold;
              SFX.gold();
              floatText(bl.col + 0.5, bl.row, `+${f.gold}💰`, '#facc15');
            } else if (f.kind === 'hit') {
              SFX.hit();
              const m = f.target;
              if (f.fx === 'thor' || f.fx === 'thor-chain') lightning(bl, m);
              else if (f.fx === 'cannon') burst(m.col + 0.5, Math.max(0.2, m.y), '#fb923c', 12, 0.5);
              else beam(bl, m, f.fx === 'ice' ? '#38bdf8' : f.fx === 'poison' ? '#a3e635' : '#4ade80');
              if (m.hp <= 0) burst(m.col + 0.5, Math.max(0.2, m.y), '#f43f5e', 8);
            }
          }
        }
      }
    }
  }
  // 方块冷却
  for (const bl of G.blocks) if (bl.cd > 0) bl.cd -= dt;

  // 粒子与特效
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

// ---------- 渲染 ----------
function draw() {
  const w = cell * MC(), h = cell * MR();
  ctx.clearRect(0, 0, w, h);
  if (G.screen === 'menu') return;

  // 背景
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0b1026'); bg.addColorStop(1, '#141b34');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

  // 网格
  ctx.strokeStyle = 'rgba(148,163,184,0.12)'; ctx.lineWidth = 1;
  for (let c = 1; c < MC(); c++) { ctx.beginPath(); ctx.moveTo(c * cell, 0); ctx.lineTo(c * cell, h); ctx.stroke(); }
  for (let r = 1; r < MR(); r++) { ctx.beginPath(); ctx.moveTo(0, r * cell); ctx.lineTo(w, r * cell); ctx.stroke(); }

  // 自定义地图：塔区高亮 + 路径线
  if (G.cmap) {
    if (G.cmap.towerCells && G.cmap.towerCells.length) {
      ctx.fillStyle = 'rgba(74,222,128,0.10)';
      ctx.strokeStyle = 'rgba(74,222,128,0.35)'; ctx.lineWidth = 1;
      for (const [c, r] of G.cmap.towerCells) {
        ctx.fillRect(c * cell + 2, r * cell + 2, cell - 4, cell - 4);
        ctx.strokeRect(c * cell + 2, r * cell + 2, cell - 4, cell - 4);
      }
    }
    const P = G.cmap.path;
    ctx.strokeStyle = 'rgba(251,191,36,0.55)'; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo((P[0][0] + 0.5) * cell, (P[0][1] + 0.5) * cell);
    for (let i = 1; i < P.length; i++) ctx.lineTo((P[i][0] + 0.5) * cell, (P[i][1] + 0.5) * cell);
    ctx.stroke(); ctx.setLineDash([]);
    // 起点（绿）与终点（红）
    ctx.font = `${cell * 0.4}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🚪', (P[0][0] + 0.5) * cell, (P[0][1] + 0.5) * cell);
    ctx.fillText('🏠', (P[P.length - 1][0] + 0.5) * cell, (P[P.length - 1][1] + 0.5) * cell);
  }

  // 底线（漏怪线）
  ctx.strokeStyle = 'rgba(244,63,94,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, h - 2); ctx.lineTo(w, h - 2); ctx.stroke();

  // 方块
  for (const bl of G.blocks) {
    const t = BLOCK_TYPES[bl.type];
    const x = bl.col * cell, y = bl.row * cell;
    const sel = G.sel && G.sel.kind === 'block' && G.sel.ref === bl;
    ctx.save();
    ctx.shadowColor = t.color; ctx.shadowBlur = sel ? 18 : 8;
    ctx.fillStyle = 'rgba(15,23,42,0.92)';
    ctx.strokeStyle = sel ? '#fff' : t.color;
    ctx.lineWidth = sel ? 3 : 2;
    roundRect(x + 3, y + 3, cell - 6, cell - 6, 6);
    ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.font = `${cell * 0.42}px serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t.icon, x + cell / 2, y + cell / 2 - cell * 0.08);
    // 星级角标
    for (let s = 0; s < bl.star; s++) {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(x + cell - 8 - s * 9, y + 9, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    // 冷却遮罩
    if (bl.cd > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      roundRect(x + 3, y + 3, cell - 6, (cell - 6) * (bl.cd / BLOCK_COOLDOWN), 6);
      ctx.fill();
    }
  }

  // 怪物
  for (const m of G.monsters) {
    const x = m.col * cell + cell / 2, y = m.y * cell;
    const r = cell * (m.boss ? 0.38 : 0.3);
    ctx.save();
    ctx.shadowColor = m.boss ? '#f43f5e' : '#f97316'; ctx.shadowBlur = m.boss ? 16 : 6;
    ctx.fillStyle = m.boss ? '#f43f5e' : '#fb7185';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // 眼睛
    ctx.fillStyle = '#0b1026';
    ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.15, r * 0.14, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r * 0.35, y - r * 0.15, r * 0.14, 0, Math.PI * 2); ctx.fill();
    // 减速标记
    if ((m.slowT || 0) > 0) {
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke();
    }
    // 血条
    const bw = cell * 0.7, ratio = Math.max(0, m.hp / m.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x - bw / 2, y - r - 8, bw, 4);
    ctx.fillStyle = ratio > 0.5 ? '#4ade80' : ratio > 0.25 ? '#facc15' : '#f43f5e';
    ctx.fillRect(x - bw / 2, y - r - 8, bw * ratio, 4);
  }

  // 球
  for (const b of G.balls) {
    ctx.save();
    ctx.shadowColor = '#fbbf24'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#fde68a';
    ctx.beginPath(); ctx.arc(b.x * cell, b.y * cell, BALL_R() * cell, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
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
      ctx.strokeStyle = f.color; ctx.lineWidth = 2.5; ctx.globalAlpha = f.t / 0.15;
      ctx.beginPath(); ctx.moveTo(f.x1 * cell, f.y1 * cell); ctx.lineTo(f.x2 * cell, f.y2 * cell); ctx.stroke();
    } else if (f.kind === 'bolt') {
      ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 3; ctx.globalAlpha = f.t / 0.2;
      ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 10;
      ctx.beginPath();
      const x1 = f.x1 * cell, y1 = f.y1 * cell, x2 = f.x2 * cell, y2 = f.y2 * cell;
      ctx.moveTo(x1, y1);
      for (let i = 1; i <= 4; i++) {
        const tt = i / 4;
        ctx.lineTo(x1 + (x2 - x1) * tt + (Math.random() - 0.5) * 10, y1 + (y2 - y1) * tt);
      }
      ctx.stroke(); ctx.shadowBlur = 0;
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
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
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
  G.life = START_LIFE; G.gold = START_GOLD; G.wave = 0;
  G.blocks = []; G.balls = []; G.monsters = []; G.parts = []; G.fx = [];
  G.pending = []; G.sel = null; G.kills = 0; G.dmgDealt = {};
  G.mp.over = false; G.mp.oppLife = null;
  // 开局按 START_BALLS 发球（2026-12-04 修复：单球改动后 balls 被清空无人补，游戏无球可玩）
  for (let i = 0; i < START_BALLS; i++) G.balls.push(launchBall(G.rng));
  // 开局送一个弓手：经典模式放底行中间；自定义地图放第一个可用塔区格
  const spot = G.cmap && G.cmap.towerCells && G.cmap.towerCells.length
    ? { col: G.cmap.towerCells[0][0], row: G.cmap.towerCells[0][1] }
    : { col: 2, row: 5 };
  G.blocks.push({ ...spot, type: 'archer', rarity: 0, star: 1, cd: 0 });
  updateHud();
}
function startGame() {
  resetGame();
  G.screen = 'playing';
  menuEl.classList.add('hide');
  resultEl.classList.add('hide');
  resize();
  toast('🎯 点击【抽卡】获得方块，球撞到方块就会发动攻击！', 3500);
  setTimeout(() => startWave(1), 1200);
}
function finish(win) {
  G.screen = 'result';
  if (G.cmap) {
    // 自定义图成绩单独存，不污染经典模式纪录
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
    mpSend(win ? { t: 'win' } : { t: 'lose' });
  }
  SFX[win ? 'win' : 'lose']();
  const best = Object.entries(G.blocks).length
    ? [...G.blocks].sort((a, b) => (G.dmgDealt[b.type] || 0) - (G.dmgDealt[a.type] || 0))[0]
    : null;
  $('resTitle').textContent = win ? '🏆 通关胜利！' : '💀 基地失守';
  $('resTitle').style.color = win ? '#fbbf24' : '#f43f5e';
  $('resSub').textContent = G.cmap ? `自定义地图「${G.cmap.name}」` : '经典 15 波';
  $('resStats').innerHTML = `
    <div>到达波次：<b>${G.wave}/${WAVES_TOTAL}</b></div>
    <div>击杀数：<b>${G.kills}</b></div>
    <div>历史最高波次：<b>${G.save.bestWave}</b> · 通关 <b>${G.save.wins}</b> 次 · 累计击杀 <b>${G.save.kills}</b></div>
    ${G.mp.on ? `<div>对手生命：<b>${G.mp.oppLife ?? '?'}</b></div>` : ''}`;
  resultEl.classList.remove('hide');
}
$('startBtn').onclick = () => { SFX.click(); G.mp.on = false; G.cmap = null; startGame(); };
// 自定义关卡：从 localStorage 读编辑器传来的地图
$('customBtn').onclick = () => {
  SFX.click();
  try {
    const raw = localStorage.getItem('bhero_custom_map');
    if (!raw) { toast('还没有地图数据，请先在地图编辑器里画一张并点「试玩」', 2600); return; }
    const data = JSON.parse(raw);
    const err = validateMap(data);
    if (err) { toast('地图数据有问题：' + err, 2600); return; }
    G.mp.on = false;
    G.cmap = data;
    startGame();
    toast(`🗺 自定义「${data.name}」：怪物沿黄线走，绿格才能摆塔`, 3200);
  } catch (e) { toast('地图数据读取失败', 2000); }
};
$('restartBtn').onclick = () => {
  SFX.click();
  if (G.mp.on) { mpLeave(); }
  startGame(); // cmap 保留：自定义图再来一局还是同一张图
};
$('menuBtn').onclick = () => {
  SFX.click();
  if (G.mp.on) mpLeave();
  G.cmap = null;
  G.screen = 'menu';
  resultEl.classList.add('hide');
  menuEl.classList.remove('hide');
};

// ---------- 联机 1V1（MQTT，同种子同波次） ----------
function mpConnect(room, onMsg) {
  return new Promise((resolve, reject) => {
    if (typeof mqtt === 'undefined') { reject(new Error('联机组件未加载')); return; }
    const client = mqtt.connect('wss://broker-cn.emqx.io:8084/mqtt', {
      clientId: 'bhero_' + Math.random().toString(36).slice(2, 10),
      keepalive: 30, reconnectPeriod: 2000,
    });
    client.on('connect', () => {
      client.subscribe('bhero/' + room, () => resolve(client));
    });
    client.on('message', (topic, payload) => {
      try { onMsg(JSON.parse(payload.toString())); } catch (e) {}
    });
    client.on('error', reject);
    setTimeout(() => reject(new Error('连接超时')), 8000);
  });
}
function mpSend(o) {
  if (G.mp.client && G.mp.on) G.mp.client.publish('bhero/' + G.mp.room, JSON.stringify(o));
}
function mpLeave() {
  mpSend({ t: 'leave' });
  try { G.mp.client && G.mp.client.end(true); } catch (e) {}
  G.mp = { on: false, room: '', isHost: false, oppLife: null, client: null, over: false };
}
$('mpCreateBtn').onclick = async () => {
  SFX.click();
  const room = Math.random().toString(36).slice(2, 6).toUpperCase();
  try {
    const client = await mpConnect(room, mpOnMsg);
    G.mp = { on: true, room, isHost: true, oppLife: null, client, over: false };
    $('mpStatus').textContent = `房间码 ${room} · 等待对手加入…`;
    mpSend({ t: 'hello', host: true });
  } catch (e) { $('mpStatus').textContent = '联机失败：' + e.message; }
};
$('mpJoinBtn').onclick = async () => {
  SFX.click();
  const room = ($('mpRoom').value || '').trim().toUpperCase();
  if (!room) { $('mpStatus').textContent = '先输入房间码'; return; }
  try {
    const client = await mpConnect(room, mpOnMsg);
    G.mp = { on: true, room, isHost: false, oppLife: null, client, over: false };
    mpSend({ t: 'join' });
    $('mpStatus').textContent = `已加入 ${room}，等待开始…`;
  } catch (e) { $('mpStatus').textContent = '联机失败：' + e.message; }
};
function mpOnMsg(msg) {
  if (msg.t === 'hello' && G.mp.isHost) {
    // 对手到了：发种子并开局
    const seed = (Date.now() & 0xffffffff) >>> 0;
    mpSend({ t: 'seed', seed });
    G.rng = createRng(seed);
    $('mpStatus').textContent = '对手已加入！';
    setTimeout(startGame, 600);
  } else if (msg.t === 'seed') {
    G.rng = createRng(msg.seed);
    setTimeout(startGame, 600);
  } else if (msg.t === 'life') {
    G.mp.oppLife = msg.v;
    if (msg.v <= 0 && !G.mp.over) { G.mp.over = true; finish(true); }
  } else if (msg.t === 'win' && !G.mp.over) {
    G.mp.over = true; finish(false);
  } else if (msg.t === 'lose' && !G.mp.over) {
    G.mp.over = true; finish(true);
  } else if (msg.t === 'leave') {
    toast('对手已离开', 2500);
    G.mp.oppLife = null;
  }
}

// ---------- 启动 ----------
loadSave();
$('muteBtn').textContent = G.muted ? '🔇' : '🔊';
$('menuBest').textContent = `最高波次 ${G.save.bestWave} · 通关 ${G.save.wins} 次 · 累计击杀 ${G.save.kills}`;
resize();
updateHud();
// 编辑器「试玩」：URL 带 ?map=1 时自动载入编辑器传来的地图
if (new URLSearchParams(location.search).get('map') === '1') {
  try {
    const raw = localStorage.getItem('bhero_custom_map');
    if (raw) {
      const data = JSON.parse(raw);
      if (!validateMap(data)) { G.cmap = data; G.mp.on = false; startGame(); toast(`🗺 试玩「${data.name}」`, 2200); }
    }
  } catch (e) { /* 数据坏了就正常进菜单 */ }
}
