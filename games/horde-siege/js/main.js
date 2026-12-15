// 万人围城 · 主程序：rAF 固定步长主循环 + 输入 + UI
import { makeAtlas, makeGroundTile } from './atlas.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createGame, loadSave, writeSave, commitRun, SAVE_KEY, MAX_ENEMIES } from './logic.js';

const canvas = document.getElementById('game');
const ui = {
  start: document.getElementById('screen-start'),
  levelup: document.getElementById('screen-levelup'),
  pause: document.getElementById('screen-pause'),
  death: document.getElementById('screen-death'),
  hud: document.getElementById('hud'),
  bossBar: document.getElementById('bossbar'),
  toast: document.getElementById('toast'),
};

let save = loadSave();
const audio = createAudio();
const game = createGame({ extreme: save.settings?.extreme !== false });
const atlas = makeAtlas();
const ground = makeGroundTile();
const renderer = createRenderer(canvas, atlas.canvas, ground);

let W = 0, H = 0, DPR = 1, viewW = 800, viewH = 450; // view: 世界单位
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); // 像素比上限锁 2
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  applyZoom();
}
function applyZoom() {
  // 敌潮越大镜头越拉远，万人同屏看得见气势
  const hordeZoom = 1 + Math.min(0.5, game.counts.enemies / 20000);
  const zoom = Math.max(W / 1100, H / 620, 0.7) * hordeZoom;
  viewW = W / zoom; viewH = H / zoom;
}
window.addEventListener('resize', resize);
resize();

// ---- 输入 ----
const keys = {};
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Escape' && game.S.running) pauseGame();
  else if (e.code === 'Escape' && ui.pause.style.display === 'flex') resumeGame();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

const stick = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
function stickStart(e) {
  if (stick.active) return;
  stick.active = true; stick.id = e.pointerId;
  stick.ox = e.clientX; stick.oy = e.clientY; stick.dx = 0; stick.dy = 0;
  showStick(e.clientX, e.clientY);
}
function stickMove(e) {
  if (!stick.active || e.pointerId !== stick.id) return;
  const dx = e.clientX - stick.ox, dy = e.clientY - stick.oy;
  const d = Math.hypot(dx, dy) || 1, max = 48;
  const k = Math.min(1, d / max);
  stick.dx = dx / d * k; stick.dy = dy / d * k;
  moveStick(e.clientX, e.clientY);
}
function stickEnd(e) {
  if (e.pointerId !== stick.id) return;
  stick.active = false; stick.dx = 0; stick.dy = 0; hideStick();
}
canvas.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') stickStart(e); });
canvas.addEventListener('pointermove', stickMove);
canvas.addEventListener('pointerup', stickEnd);
canvas.addEventListener('pointercancel', stickEnd);
// 鼠标：按住移动
let mouseDown = false;
canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') mouseDown = true; });
window.addEventListener('pointerup', () => { mouseDown = false; });

function playerInput() {
  let dx = 0, dy = 0;
  if (keys.KeyW || keys.ArrowUp) dy -= 1;
  if (keys.KeyS || keys.ArrowDown) dy += 1;
  if (keys.KeyA || keys.ArrowLeft) dx -= 1;
  if (keys.KeyD || keys.ArrowRight) dx += 1;
  if (dx || dy) { const d = Math.hypot(dx, dy); game.P.moveX = dx / d; game.P.moveY = dy / d; }
  else if (stick.active && (stick.dx || stick.dy)) { game.P.moveX = stick.dx; game.P.moveY = stick.dy; }
  else { game.P.moveX = 0; game.P.moveY = 0; }
}


// 虚拟摇杆 UI
const stickEl = document.getElementById('stick'), stickKnob = document.getElementById('stick-knob');
function showStick(x, y) {
  stickEl.style.display = 'block';
  stickEl.style.left = (x - 56) + 'px'; stickEl.style.top = (y - 56) + 'px';
  stickKnob.style.transform = 'translate(0px,0px)';
}
function moveStick(x, y) {
  const dx = x - stick.ox, dy = y - stick.oy;
  const d = Math.hypot(dx, dy) || 1, max = 48, k = Math.min(d, max);
  stickKnob.style.transform = `translate(${dx / d * k}px, ${dy / d * k}px)`;
}
function hideStick() { stickEl.style.display = 'none'; }

// ---- 流程 ----
function startGame() {
  audio.preload(); audio.play('click');
  game.reset();
  ui.start.style.display = 'none';
  ui.death.style.display = 'none';
  ui.hud.style.display = 'block';
  showToast('移动走位，火力全自动 —— 活下去');
  setTimeout(() => { if (ui.toast) ui.toast.style.opacity = 0; }, 2600);
}

function pauseGame() {
  game.S.running = false;
  audio.play('click');
  ui.pause.style.display = 'flex';
}
function resumeGame() {
  ui.pause.style.display = 'none';
  audio.play('click');
  game.S.running = true;
}

function onLevelUp() {
  game.S.running = false;
  const picks = game.rollUpgrades();
  const box = document.getElementById('levelup-cards');
  box.innerHTML = '';
  picks.forEach(u => {
    const lv = (game.taken[u.id] | 0) + 1;
    const el = document.createElement('button');
    el.className = 'card';
    el.innerHTML = `<b>${u.name}</b><span>${u.desc}</span><i>Lv.${lv}/${u.max}</i>`;
    el.onclick = () => {
      audio.play('click');
      game.applyUpgrade(u.id);
      ui.levelup.style.display = 'none';
      game.S.running = true;
    };
    box.appendChild(el);
  });
  ui.levelup.style.display = 'flex';
}

function onDeath() {
  commitRun(game, save);
  writeSave(save);
  document.getElementById('death-stats').innerHTML =
    `<div>存活 <b>${fmtTime(game.S.time)}</b></div>
     <div>击杀 <b>${game.S.kills}</b></div>
     <div>等级 <b>${game.P.level}</b></div>
     <div>同屏峰值 <b>${game.S.peak}</b></div>`;
  ui.death.style.display = 'flex';
}

document.getElementById('btn-start').onclick = startGame;
document.getElementById('btn-restart').onclick = startGame;
document.getElementById('btn-pause').onclick = pauseGame;
document.getElementById('btn-resume').onclick = resumeGame;
document.getElementById('btn-quit').onclick = () => {
  ui.pause.style.display = 'none'; ui.hud.style.display = 'none';
  ui.start.style.display = 'flex'; refreshBest();
};
document.getElementById('btn-fullscreen').onclick = () => {
  audio.play('click');
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
};
document.getElementById('toggle-sfx-start').onchange = e => {
  save.settings = save.settings || {}; save.settings.sfx = e.target.checked;
  audio.setEnabled(e.target.checked); writeSave(save);
};
document.getElementById('toggle-extreme').onchange = e => {
  save.settings = save.settings || {}; save.settings.extreme = e.target.checked;
  game.S.extreme = e.target.checked; writeSave(save);
};

function refreshBest() {
  const b = save.best || {};
  document.getElementById('best-line').textContent =
    (b.time || b.kills) ? `最佳：存活 ${fmtTime(b.time || 0)} · 击杀 ${b.kills || 0} · 同屏峰值 ${b.peak || 0}` : '还没有记录，来一局？';
  document.getElementById('toggle-extreme').checked = save.settings?.extreme !== false;
  document.getElementById('toggle-sfx-start').checked = save.settings?.sfx !== false;
}
refreshBest();

function showToast(msg) {
  ui.toast.textContent = msg;
  ui.toast.style.opacity = 1;
}

function fmtTime(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ---- HUD（脏检查节流 250ms，避免每帧写 DOM）----
let hudLast = 0;
const hudEls = {
  hp: document.getElementById('hp-fill'), hpText: document.getElementById('hp-text'),
  xp: document.getElementById('xp-fill'), level: document.getElementById('level'),
  kills: document.getElementById('kills'), alive: document.getElementById('alive'),
  time: document.getElementById('time'), boss: document.getElementById('boss-fill'),
  bossWrap: document.getElementById('bossbar'),
};
function updateHud(now) {
  if (now - hudLast < 250) return;
  hudLast = now;
  const P = game.P, S = game.S;
  hudEls.hp.style.width = Math.max(0, P.hp / P.maxhp * 100) + '%';
  hudEls.hpText.textContent = `${Math.ceil(P.hp)}/${P.maxhp}`;
  hudEls.xp.style.width = Math.min(100, P.xp / P.xpNext * 100) + '%';
  hudEls.level.textContent = 'Lv.' + P.level;
  hudEls.kills.textContent = S.kills;
  hudEls.alive.textContent = game.counts.enemies;
  hudEls.time.textContent = fmtTime(S.time);
  const bossOn = S.bossActive >= 0;
  hudEls.bossWrap.style.display = bossOn ? 'block' : 'none';
  if (bossOn) {
    const i = S.bossActive;
    hudEls.boss.style.width = Math.max(0, game.pools.eHp[i] / game.pools.eMaxHp[i] * 100) + '%';
  }
}

// ---- 渲染填充 ----
const UV = atlas.cells;
const ENEMY_SPRITE = ['grunt', 'runner', 'tank', 'spitter', 'boss'];
const ENEMY_TINT = [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]];

function fillInstances() {
  const camX = game.P.x, camY = game.P.y;
  const halfW = viewW / 2 + 40, halfH = viewH / 2 + 40;
  renderer.begin(viewW, viewH, camX, camY);

  // 阴影层（预烘焙暗斑，不做实时阴影）
  game.forEachEnemyNear(camX, camY, Math.max(halfW, halfH) + 60, i => {
    const x = game.pools.eX[i], y = game.pools.eY[i];
    if (Math.abs(x - camX) > halfW || Math.abs(y - camY) > halfH) return;
    const t = game.pools.eType[i];
    renderer.push(x, y + 6, 26 * (t === 4 ? 2.2 : 1), 0, UV.shadow, 1, 1, 1, 1, 0);
  });

  // 经验珠
  for (let i = 0; i < game.pools.gAlive.length; i++) {
    if (!game.pools.gAlive[i]) continue;
    const x = game.pools.gX[i], y = game.pools.gY[i];
    if (Math.abs(x - camX) > halfW || Math.abs(y - camY) > halfH) continue;
    const kind = game.pools.gKind[i];
    const spr = kind === 0 ? UV.gem : kind === 1 ? UV.heart : UV.bomb;
    const bob = Math.sin(game.S.time * 5 + i) * 2;
    renderer.push(x, y + bob, kind === 0 ? 16 : 22, 0, spr, 1, 1, 1, 1, 0);
  }

  // 敌方子弹
  for (let i = 0; i < game.pools.bAlive.length; i++) {
    if (!game.pools.bAlive[i] || game.pools.bFriendly[i]) continue;
    const x = game.pools.bX[i], y = game.pools.bY[i];
    if (Math.abs(x - camX) > halfW || Math.abs(y - camY) > halfH) continue;
    renderer.push(x, y, 14, Math.atan2(game.pools.bVy[i], game.pools.bVx[i]), UV.bullet_e, 1, 1, 1, 1, 0);
  }

  // 敌人
  game.forEachEnemyNear(camX, camY, Math.max(halfW, halfH) + 60, i => {
    const x = game.pools.eX[i], y = game.pools.eY[i];
    if (Math.abs(x - camX) > halfW || Math.abs(y - camY) > halfH) return;
    const t = game.pools.eType[i];
    const size = [24, 20, 40, 26, 66][t];
    const rot = Math.atan2(game.pools.eVy[i], game.pools.eVx[i]) + Math.PI / 2;
    renderer.push(x, y, size, rot, UV[ENEMY_SPRITE[t]], 1, 1, 1, 1, Math.max(0, game.pools.eFlash[i]));
  });

  // 玩家子弹
  for (let i = 0; i < game.pools.bAlive.length; i++) {
    if (!game.pools.bAlive[i] || !game.pools.bFriendly[i]) continue;
    const x = game.pools.bX[i], y = game.pools.bY[i];
    if (Math.abs(x - camX) > halfW || Math.abs(y - camY) > halfH) continue;
    renderer.push(x, y, 20, Math.atan2(game.pools.bVy[i], game.pools.bVx[i]), UV.bullet_p, 1, 1, 1, 1, 0);
  }

  // 玩家
  const P = game.P;
  renderer.push(P.x, P.y, 30, Math.atan2(P.dirY, P.dirX) + Math.PI / 2, UV.player, 1, 1, 1, 1, P.invuln > 0 ? (Math.sin(game.S.time * 30) > 0 ? 0.6 : 0) : 0);

  // 粒子
  for (let i = 0; i < game.pools.pAlive.length; i++) {
    if (!game.pools.pAlive[i]) continue;
    const life = game.pools.pLife[i] / game.pools.pMax[i];
    const x = game.pools.pX[i], y = game.pools.pY[i];
    if (Math.abs(x - camX) > halfW || Math.abs(y - camY) > halfH) continue;
    renderer.push(x, y, 10 + life * 10, 0, UV.particle, 1, 0.8, 0.4, life, 0);
  }

  renderer.flush();
}

// ---- 事件 → 音效 ----
function handleEvents() {
  for (const ev of game.events) {
    switch (ev.type) {
      case 'shoot': audio.play('shoot'); break;
      case 'kill': audio.play('kill', 0.25); break;
      case 'levelup': audio.play('levelup', 0.6); onLevelUp(); break;
      case 'hurt': audio.play('hurt', 0.4); break;
      case 'explode': audio.play('explode', 0.5); break;
      case 'boss': audio.play('boss', 0.7); showToast('⚠ Boss 出现'); break;
      case 'bossdie': showToast('Boss 已击杀！'); break;
      case 'heal': audio.play('hit', 0.4); break;
      case 'death': audio.play('death', 0.8); onDeath(); break;
    }
  }
  game.events.length = 0;
}

// ---- 主循环：rAF + 固定步长（Delta Time，高低刷一致）----
const STEP = 1 / 60;
let acc = 0, last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.05) dt = 0.05; // 钳制，防切后台跳帧
  if (game.S.running) {
    playerInput();
    acc += dt;
    let iter = 0;
    while (acc >= STEP && iter < 3) { game.update(STEP); acc -= STEP; iter++; handleEvents(); if (!game.S.running) break; }
    if (acc > STEP * 3) acc = 0;
  }
  fillInstances();
  updateHud(now);
}
requestAnimationFrame(frame);

// ---- 调试钩子（E2E 用）----
window.__HS = {
  game, renderer, startGame, save,
  stress(n) { // 压力测试：直接铺 n 个敌人（免死、免升级弹窗，避免干扰流程）
    game.S.running = true; game.S.god = true; game.P.xpMul = 0;
    let placed = 0;
    for (let k = 0; k < n * 3 && placed < n; k++) {
      const a = Math.random() * Math.PI * 2, r = 100 + Math.random() * 900;
      const i = game.spawnEnemy(k % 5 === 4 ? 0 : (k % 4), game.P.x + Math.cos(a) * r, game.P.y + Math.sin(a) * r, 1);
      if (i >= 0) placed++;
    }
    return placed;
  },
};
