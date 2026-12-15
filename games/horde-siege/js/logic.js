// 万人围城 · 核心逻辑（SoA 对象池 + 空间网格 + 固定步长）
// 纯逻辑模块：浏览器与 node 测试共用，不依赖 DOM。

export const ENEMY_GRUNT = 0, ENEMY_RUNNER = 1, ENEMY_TANK = 2, ENEMY_SPITTER = 3, ENEMY_BOSS = 4;

export const MAX_ENEMIES = 16000;
export const MAX_BULLETS = 9000;
export const MAX_GEMS = 4000;
export const MAX_PARTICLES = 3000;
export const CELL = 80;
export const ARENA = 3600; // 世界边长，居中原点

const TAU = Math.PI * 2;

function rand(s) { // xorshift，可复现
  s |= 0; s = s + 0x6D2B79F5 | 0;
  let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}

export const ENEMY_DEF = [
  { r: 12, hp: 12, speed: 55, dmg: 8, xp: 1, color: 0 },   // grunt
  { r: 9,  hp: 7,  speed: 115, dmg: 6, xp: 1, color: 1 },  // runner
  { r: 20, hp: 70, speed: 34, dmg: 16, xp: 3, color: 2 },  // tank
  { r: 13, hp: 20, speed: 46, dmg: 7, xp: 2, color: 3 },   // spitter
  { r: 34, hp: 900, speed: 42, dmg: 30, xp: 60, color: 4 } // boss
];

export const UPGRADES = [
  { id: 'firerate', name: '射速提升', desc: '开火间隔 -18%', max: 8 },
  { id: 'damage', name: '伤害提升', desc: '子弹伤害 +25%', max: 8 },
  { id: 'multishot', name: '多重射击', desc: '同时多射出 1 发', max: 4 },
  { id: 'pierce', name: '穿透弹', desc: '子弹可多穿透 1 名敌人', max: 3 },
  { id: 'speed', name: '疾步', desc: '移动速度 +10%', max: 5 },
  { id: 'maxhp', name: '强健体魄', desc: '生命上限 +25 并回满 25', max: 6 },
  { id: 'magnet', name: '吸附磁场', desc: '拾取半径 +35%', max: 4 },
  { id: 'bulletspeed', name: '高速弹', desc: '子弹速度 +15%', max: 4 },
  { id: 'blades', name: '环形刃', desc: '身边环绕 1 把旋转刀刃', max: 4 },
  { id: 'boom', name: '爆炸弹头', desc: '命中产生小范围爆炸', max: 2 },
  { id: 'regen', name: '战地急救', desc: '每秒回复 1.5 生命', max: 4 },
  { id: 'xpboost', name: '经验直觉', desc: '经验获取 +20%', max: 3 },
];

export function createGame(opts = {}) {
  const seed = (opts.seed | 0) || 12345;
  let rs = seed;
  const rng = () => rand(rs = (rs * 1664525 + 1013904223) | 0);

  // ---- 敌人池（SoA）----
  const eAlive = new Uint8Array(MAX_ENEMIES);
  const eX = new Float32Array(MAX_ENEMIES), eY = new Float32Array(MAX_ENEMIES);
  const eVx = new Float32Array(MAX_ENEMIES), eVy = new Float32Array(MAX_ENEMIES);
  const eHp = new Float32Array(MAX_ENEMIES), eMaxHp = new Float32Array(MAX_ENEMIES);
  const eType = new Uint8Array(MAX_ENEMIES), eFlash = new Float32Array(MAX_ENEMIES);
  const eScale = new Float32Array(MAX_ENEMIES); // 血量成长系数
  let eCount = 0, eCursor = 0, eHighWater = 0;

  // ---- 子弹池 ----
  const bAlive = new Uint8Array(MAX_BULLETS);
  const bX = new Float32Array(MAX_BULLETS), bY = new Float32Array(MAX_BULLETS);
  const bVx = new Float32Array(MAX_BULLETS), bVy = new Float32Array(MAX_BULLETS);
  const bDmg = new Float32Array(MAX_BULLETS), bLife = new Float32Array(MAX_BULLETS);
  const bPierce = new Uint8Array(MAX_BULLETS), bFriendly = new Uint8Array(MAX_BULLETS);
  const bBoom = new Uint8Array(MAX_BULLETS);
  let bCount = 0, bCursor = 0;

  // ---- 经验珠/拾取池（kind: 0=经验 1=回血 2=炸弹）----
  const gAlive = new Uint8Array(MAX_GEMS);
  const gX = new Float32Array(MAX_GEMS), gY = new Float32Array(MAX_GEMS);
  const gVx = new Float32Array(MAX_GEMS), gVy = new Float32Array(MAX_GEMS);
  const gVal = new Float32Array(MAX_GEMS), gKind = new Uint8Array(MAX_GEMS);
  let gCount = 0, gCursor = 0;

  // ---- 粒子池 ----
  const pAlive = new Uint8Array(MAX_PARTICLES);
  const pX = new Float32Array(MAX_PARTICLES), pY = new Float32Array(MAX_PARTICLES);
  const pVx = new Float32Array(MAX_PARTICLES), pVy = new Float32Array(MAX_PARTICLES);
  const pLife = new Float32Array(MAX_PARTICLES), pMax = new Float32Array(MAX_PARTICLES);
  const pSize = new Float32Array(MAX_PARTICLES), pColor = new Uint8Array(MAX_PARTICLES);
  let pCursor = 0;

  // ---- 空间网格（计数排序扁平数组）----
  const gw = Math.ceil(ARENA * 2 / CELL) + 2;
  const cellCount = gw * gw;
  const cellStart = new Int32Array(cellCount + 1);
  const cellItems = new Int32Array(MAX_ENEMIES);

  const P = { // 玩家
    x: 0, y: 0, r: 14, hp: 100, maxhp: 100, speed: 175,
    level: 1, xp: 0, xpNext: 8,
    fireCd: 0, dmg: 9, firerate: 1, multishot: 1, pierce: 0,
    bulletSpeed: 540, pickupR: 60, blades: 0, bladeAng: 0,
    boom: 0, regen: 0, xpMul: 1, invuln: 0,
    moveX: 0, moveY: 0,        // 移动输入
    dirX: 0, dirY: -1,         // 朝向（自动瞄准）
  };

  const S = { // 局内状态
    running: false, over: false, time: 0, kills: 0, peak: 0,
    bossTimer: 180, bossActive: -1, spawnAcc: 0,
    extreme: opts.extreme !== false, god: false,
    updateMs: 0, lastLogicMs: 0,
  };

  const events = []; // UI/音频事件队列
  const emit = (type, x = 0, y = 0, v = 0) => { if (events.length < 256) events.push({ type, x, y, v }); };

  const taken = {}; // 升级计数
  function applyUpgrade(id) {
    const u = UPGRADES.find(u => u.id === id);
    if (!u) return false;
    if ((taken[id] | 0) >= u.max) return false;
    taken[id] = (taken[id] | 0) + 1;
    switch (id) {
      case 'firerate': P.firerate *= 1.22; break;
      case 'damage': P.dmg *= 1.25; break;
      case 'multishot': P.multishot += 1; break;
      case 'pierce': P.pierce += 1; break;
      case 'speed': P.speed *= 1.10; break;
      case 'maxhp': P.maxhp += 25; P.hp = Math.min(P.maxhp, P.hp + 25); break;
      case 'magnet': P.pickupR *= 1.35; break;
      case 'bulletspeed': P.bulletSpeed *= 1.15; break;
      case 'blades': P.blades += 1; break;
      case 'boom': P.boom += 1; break;
      case 'regen': P.regen += 1.5; break;
      case 'xpboost': P.xpMul *= 1.2; break;
    }
    return true;
  }
  function rollUpgrades() { // 三选一：未满级项随机取3
    const pool = UPGRADES.filter(u => (taken[u.id] | 0) < u.max);
    const picks = [];
    while (picks.length < 3 && pool.length) {
      const i = (rng() * pool.length) | 0;
      picks.push(pool[i]); pool.splice(i, 1);
    }
    return picks;
  }

  function spawnEnemy(type, x, y, scale) {
    let idx = -1;
    for (let k = 0; k < MAX_ENEMIES; k++) { // 游标环形找空位
      const i = eCursor; eCursor = (eCursor + 1) % MAX_ENEMIES;
      if (!eAlive[i]) { idx = i; break; }
    }
    if (idx < 0) return -1;
    const d = ENEMY_DEF[type];
    eAlive[idx] = 1; eX[idx] = x; eY[idx] = y; eVx[idx] = 0; eVy[idx] = 0;
    eType[idx] = type; eFlash[idx] = 0; eScale[idx] = scale;
    eMaxHp[idx] = d.hp * scale; eHp[idx] = eMaxHp[idx];
    eCount++; if (eCount > eHighWater) eHighWater = eCount;
    return idx;
  }

  function spawnBullet(x, y, vx, vy, dmg, pierce, friendly, boom, life) {
    for (let k = 0; k < MAX_BULLETS; k++) {
      const i = bCursor; bCursor = (bCursor + 1) % MAX_BULLETS;
      if (!bAlive[i]) {
        bAlive[i] = 1; bX[i] = x; bY[i] = y; bVx[i] = vx; bVy[i] = vy;
        bDmg[i] = dmg; bLife[i] = life; bPierce[i] = pierce; bFriendly[i] = friendly; bBoom[i] = boom;
        bCount++; return i;
      }
    }
    return -1;
  }

  function spawnGem(x, y, val, kind) {
    for (let k = 0; k < MAX_GEMS; k++) {
      const i = gCursor; gCursor = (gCursor + 1) % MAX_GEMS;
      if (!gAlive[i]) {
        gAlive[i] = 1; gX[i] = x; gY[i] = y; gVx[i] = 0; gVy[i] = 0;
        gVal[i] = val; gKind[i] = kind; gCount++; return i;
      }
    }
    return -1; // 满了就丢弃（极端情况下不卡帧）
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    for (let k = 0; k < MAX_PARTICLES; k++) {
      const i = pCursor; pCursor = (pCursor + 1) % MAX_PARTICLES;
      if (!pAlive[i]) {
        pAlive[i] = 1; pX[i] = x; pY[i] = y; pVx[i] = vx; pVy[i] = vy;
        pLife[i] = life; pMax[i] = life; pSize[i] = size; pColor[i] = color; return i;
      }
    }
    return -1;
  }

  function burst(x, y, n, color, spd) {
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU, v = spd * (0.4 + rng() * 0.8);
      spawnParticle(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.3 + rng() * 0.3, 3 + rng() * 4, color);
    }
  }

  // ---- 网格重建：O(n) 计数排序 ----
  const cellCursor = new Int32Array(cellCount);
  function rebuildGrid() {
    cellStart.fill(0);
    const n = MAX_ENEMIES;
    for (let i = 0; i < n; i++) {
      if (!eAlive[i]) continue;
      const cx = ((eX[i] + ARENA) / CELL) | 0, cy = ((eY[i] + ARENA) / CELL) | 0;
      cellStart[cy * gw + cx + 1]++;
    }
    for (let c = 0; c < cellCount; c++) cellStart[c + 1] += cellStart[c];
    cellCursor.set(cellStart.subarray(0, cellCount));
    for (let i = 0; i < n; i++) {
      if (!eAlive[i]) continue;
      const cx = ((eX[i] + ARENA) / CELL) | 0, cy = ((eY[i] + ARENA) / CELL) | 0;
      cellItems[cellCursor[cy * gw + cx]++] = i;
    }
  }

  // 遍历某圆域内敌人
  function forEachEnemyNear(x, y, r, fn) {
    const x0 = (((x - r) + ARENA) / CELL) | 0, x1 = (((x + r) + ARENA) / CELL) | 0;
    const y0 = (((y - r) + ARENA) / CELL) | 0, y1 = (((y + r) + ARENA) / CELL) | 0;
    for (let cy = y0; cy <= y1; cy++) {
      if (cy < 0 || cy >= gw) continue;
      for (let cx = x0; cx <= x1; cx++) {
        if (cx < 0 || cx >= gw) continue;
        const s = cellStart[cy * gw + cx], e = cellStart[cy * gw + cx + 1];
        for (let k = s; k < e; k++) {
          const i = cellItems[k];
          if (!eAlive[i]) continue;
          if (fn(i)) return;
        }
      }
    }
  }

  function damageEnemy(i, dmg, fromX, fromY) {
    eHp[i] -= dmg; eFlash[i] = 1;
    if (eHp[i] <= 0) killEnemy(i, fromX, fromY);
  }

  function killEnemy(i, fromX, fromY) {
    const type = eType[i], x = eX[i], y = eY[i];
    eAlive[i] = 0; eCount--; S.kills++;
    const d = ENEMY_DEF[type];
    if (type === ENEMY_BOSS) {
      S.bossActive = -1;
      emit('bossdie', x, y);
      burst(x, y, 40, 5, 260);
      spawnGem(x, y, d.xp, 0);
    } else {
      burst(x, y, type === ENEMY_TANK ? 8 : 4, d.color, 120);
      spawnGem(x, y, d.xp, 0);
      if (rng() < 0.008) spawnGem(x, y, 30, 1);       // 回血
      else if (rng() < 0.004) spawnGem(x, y, 0, 2);   // 炸弹
    }
    emit('kill', x, y, type);
  }

  function explode(x, y, radius, dmg) {
    emit('explode', x, y);
    burst(x, y, 10, 6, 200);
    forEachEnemyNear(x, y, radius, i => { damageEnemy(i, dmg, x, y); });
  }

  // ---- 主更新（固定步长 dt）----
  function update(dt) {
    if (!S.running || S.over) return;
    const t0 = (typeof performance !== 'undefined') ? performance.now() : Date.now();
    S.time += dt;

    // 玩家移动（输入方向）+ 朝向跟随瞄准
    P.x += P.moveX * P.speed * dt; P.y += P.moveY * P.speed * dt;
    const lim = ARENA - 20;
    P.x = Math.max(-lim, Math.min(lim, P.x)); P.y = Math.max(-lim, Math.min(lim, P.y));
    if (P.invuln > 0) P.invuln -= dt;
    if (P.regen > 0) P.hp = Math.min(P.maxhp, P.hp + P.regen * dt);

    rebuildGrid();

    // 自动开火：朝最近敌人
    P.fireCd -= dt;
    if (P.fireCd <= 0) {
      let best = -1, bd = 1e9;
      forEachEnemyNear(P.x, P.y, 620, i => {
        const dx = eX[i] - P.x, dy = eY[i] - P.y, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; best = i; }
      });
      if (best >= 0) {
        const ang = Math.atan2(eY[best] - P.y, eX[best] - P.x);
        P.dirX = Math.cos(ang); P.dirY = Math.sin(ang);
        const n = P.multishot, spread = 0.14;
        for (let k = 0; k < n; k++) {
          const a = ang + (k - (n - 1) / 2) * spread;
          spawnBullet(P.x + Math.cos(a) * 16, P.y + Math.sin(a) * 16,
            Math.cos(a) * P.bulletSpeed, Math.sin(a) * P.bulletSpeed,
            P.dmg, P.pierce, 1, P.boom, 1.6);
        }
        P.fireCd = 0.45 / P.firerate;
        emit('shoot', P.x, P.y);
      }
    }

    // 环形刃
    if (P.blades > 0) {
      P.bladeAng += dt * 3.2;
      const br = 52;
      for (let k = 0; k < P.blades; k++) {
        const a = P.bladeAng + k * TAU / P.blades;
        const bx = P.x + Math.cos(a) * br, by = P.y + Math.sin(a) * br;
        forEachEnemyNear(bx, by, 26, i => {
          const dx = eX[i] - bx, dy = eY[i] - by, rr = ENEMY_DEF[eType[i]].r + 10;
          if (dx * dx + dy * dy < rr * rr) { damageEnemy(i, 14 * dt * 3, bx, by); return true; }
        });
      }
    }

    // 子弹
    for (let i = 0; i < MAX_BULLETS; i++) {
      if (!bAlive[i]) continue;
      bLife[i] -= dt;
      if (bLife[i] <= 0) { bAlive[i] = 0; bCount--; continue; }
      bX[i] += bVx[i] * dt; bY[i] += bVy[i] * dt;
      if (bX[i] < -ARENA || bX[i] > ARENA || bY[i] < -ARENA || bY[i] > ARENA) { bAlive[i] = 0; bCount--; continue; }
      if (bFriendly[i]) {
        const hitR = 14;
        let done = false;
        forEachEnemyNear(bX[i], bY[i], hitR + 24, j => {
          const dx = eX[j] - bX[i], dy = eY[j] - bY[i];
          const rr = ENEMY_DEF[eType[j]].r * (0.8 + 0.2 * eScale[j]) + hitR;
          if (dx * dx + dy * dy < rr * rr) {
            damageEnemy(j, bDmg[i], bX[i], bY[i]);
            if (bBoom[i]) explode(bX[i], bY[i], 60 + bBoom[i] * 25, bDmg[i] * 0.5);
            if (bPierce[i] > 0) { bPierce[i]--; } else { bAlive[i] = 0; bCount--; done = true; }
            return true;
          }
        });
      } else { // 敌方子弹
        const dx = P.x - bX[i], dy = P.y - bY[i];
        if (dx * dx + dy * dy < (P.r + 6) * (P.r + 6)) {
          hurtPlayer(10); bAlive[i] = 0; bCount--;
        }
      }
    }

    // 敌人：追踪 + 分离（隔帧错峰）；远敌走廉价寻路，近敌才做完整 AI
    const frame = (S.time * 60) | 0;
    const ACTIVE_R2 = 1300 * 1300;
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (!eAlive[i]) continue;
      if (eFlash[i] > 0) eFlash[i] -= dt * 5;
      const type = eType[i], d = ENEMY_DEF[type];
      let dx = P.x - eX[i], dy = P.y - eY[i];
      const dist2 = dx * dx + dy * dy;
      const dist = Math.sqrt(dist2) || 1;
      dx /= dist; dy /= dist;
      const near = dist2 < ACTIVE_R2;
      let sp = d.speed;
      if (type === ENEMY_SPITTER && dist < 260) sp = 0; // 保持距离射击
      let mx = dx * sp, my = dy * sp;
      // 分离：近敌每 3 帧轮一次，每格最多扫 12 个条目（防极端密集退化）
      if (near && i % 3 === frame % 3) {
        const cx = ((eX[i] + ARENA) / CELL) | 0, cy = ((eY[i] + ARENA) / CELL) | 0;
        if (cx >= 0 && cy >= 0 && cx < gw && cy < gw) {
          const s = cellStart[cy * gw + cx], e = cellStart[cy * gw + cx + 1];
          const scanEnd = Math.min(e, s + 12);
          let checked = 0;
          for (let k = s; k < scanEnd; k++) {
            const j = cellItems[k];
            if (j === i || !eAlive[j]) continue;
            const ddx = eX[i] - eX[j], ddy = eY[i] - eY[j];
            const dd2 = ddx * ddx + ddy * ddy;
            const minD = d.r + ENEMY_DEF[eType[j]].r;
            if (dd2 < minD * minD && dd2 > 0.01) {
              const dd = Math.sqrt(dd2);
              mx += (ddx / dd) * 40; my += (ddy / dd) * 40;
              if (++checked >= 4) break;
            }
          }
        }
      }
      eVx[i] = mx; eVy[i] = my;
      eX[i] += eVx[i] * dt; eY[i] += eVy[i] * dt;
      if (!near) continue; // 远敌不做接触/射击
      // 接触伤害
      if (dist < d.r + P.r) {
        if (P.invuln <= 0) { hurtPlayer(d.dmg); P.invuln = 0.5; }
      }
      if (type === ENEMY_SPITTER && dist < 300) {
        if (rng() < dt * 0.5) {
          const a = Math.atan2(dy, dx);
          spawnBullet(eX[i], eY[i], Math.cos(a) * 240, Math.sin(a) * 240, 0, 0, 0, 0, 3);
        }
      }
    }

    // 经验珠
    const pr = P.pickupR;
    for (let i = 0; i < MAX_GEMS; i++) {
      if (!gAlive[i]) continue;
      const dx = P.x - gX[i], dy = P.y - gY[i];
      const d2 = dx * dx + dy * dy;
      if (d2 < pr * pr) {
        const d = Math.sqrt(d2) || 1;
        const pull = gKind[i] === 0 ? 320 : 260;
        gVx[i] = dx / d * pull; gVy[i] = dy / d * pull;
        gX[i] += gVx[i] * dt; gY[i] += gVy[i] * dt;
        if (d2 < 30 * 30) { // 拾取
          gAlive[i] = 0; gCount--;
          if (gKind[i] === 0) gainXp(gVal[i]);
          else if (gKind[i] === 1) { P.hp = Math.min(P.maxhp, P.hp + 30); emit('heal'); }
          else { emit('bomb', P.x, P.y); explode(P.x, P.y, 420, 400 + S.time); }
        }
      }
    }

    // 粒子
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!pAlive[i]) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) { pAlive[i] = 0; continue; }
      pX[i] += pVx[i] * dt; pY[i] += pVy[i] * dt;
      pVx[i] *= 0.92; pVy[i] *= 0.92;
    }

    // 刷怪：目标数量随时间平方涨，逼近池上限
    const t = S.time;
    const target = S.extreme
      ? Math.min(MAX_ENEMIES - 200, 40 + t * t * 0.95)
      : Math.min(4000, 40 + t * t * 0.28);
    const deficit = target - eCount;
    if (deficit > 0) {
      S.spawnAcc += Math.min(800, Math.max(6, deficit * 1.2)) * dt;
      while (S.spawnAcc >= 1) {
        S.spawnAcc -= 1;
        const a = rng() * TAU;
        const R = 560 + rng() * 160; // 视野外圈
        const x = P.x + Math.cos(a) * R, y = P.y + Math.sin(a) * R;
        if (Math.abs(x) > ARENA - 30 || Math.abs(y) > ARENA - 30) continue;
        const roll = rng();
        const hpScale = 1 + t / 45;
        let type = ENEMY_GRUNT;
        if (roll < 0.12) type = ENEMY_RUNNER;
        else if (roll < 0.20) type = ENEMY_TANK;
        else if (roll < 0.26) type = ENEMY_SPITTER;
        spawnEnemy(type, x, y, hpScale);
      }
    }

    // Boss
    S.bossTimer -= dt;
    if (S.bossTimer <= 0 && S.bossActive < 0) {
      const a = rng() * TAU;
      const i = spawnEnemy(ENEMY_BOSS, P.x + Math.cos(a) * 620, P.y + Math.sin(a) * 620, 1 + t / 240);
      if (i >= 0) { S.bossActive = i; emit('boss', eX[i], eY[i]); }
      S.bossTimer = 180;
    }
    if (S.bossActive >= 0 && !eAlive[S.bossActive]) S.bossActive = -1;

    if (eCount > S.peak) S.peak = eCount;

    const t1 = (typeof performance !== 'undefined') ? performance.now() : Date.now();
    S.lastLogicMs = t1 - t0;
  }

  function hurtPlayer(dmg) {
    if (S.god) return;
    P.hp -= dmg;
    emit('hurt', P.x, P.y, dmg);
    if (P.hp <= 0) { P.hp = 0; S.over = true; S.running = false; emit('death'); }
  }

  function gainXp(v) {
    P.xp += v * P.xpMul;
    while (P.xp >= P.xpNext) {
      P.xp -= P.xpNext; P.level++;
      P.xpNext = 8 + (P.level - 1) * 6;
      emit('levelup', P.x, P.y, P.level);
    }
  }

  function reset() {
    eAlive.fill(0); bAlive.fill(0); gAlive.fill(0); pAlive.fill(0);
    eCount = 0; bCount = 0; gCount = 0; eCursor = 0; bCursor = 0; gCursor = 0; pCursor = 0; eHighWater = 0;
    P.x = 0; P.y = 0; P.hp = 100; P.maxhp = 100; P.level = 1; P.xp = 0; P.xpNext = 8;
    P.fireCd = 0; P.dmg = 9; P.firerate = 1; P.multishot = 1; P.pierce = 0;
    P.bulletSpeed = 540; P.pickupR = 60; P.blades = 0; P.boom = 0; P.regen = 0; P.xpMul = 1;
    P.invuln = 0; P.moveX = 0; P.moveY = 0; P.dirX = 0; P.dirY = -1;
    for (const k in taken) delete taken[k];
    S.running = true; S.over = false; S.time = 0; S.kills = 0; S.peak = 0;
    S.bossTimer = 180; S.bossActive = -1; S.spawnAcc = 0;
    events.length = 0;
  }

  return {
    P, S, events, taken, UPGRADES, ENEMY_DEF,
    pools: { eAlive, eX, eY, eVx, eVy, eHp, eMaxHp, eType, eFlash, eScale, bAlive, bX, bY, bVx, bVy, bFriendly, gAlive, gX, gY, gVal, gKind, pAlive, pX, pY, pLife, pMax, pSize, pColor },
    counts: { get enemies() { return eCount; }, get bullets() { return bCount; }, get gems() { return gCount; }, get highWater() { return eHighWater; } },
    grid: { gw, cellStart, cellItems, CELL },
    reset, update, applyUpgrade, rollUpgrades,
    spawnEnemy, spawnBullet, spawnGem, spawnParticle, explode, damageEnemy,
    forEachEnemyNear, hurtPlayer, gainXp,
  };
}

// ---- 存档（版本迁移，不清档底线）----
export const SAVE_KEY = 'horde_siege_save';
export const MIGRATIONS = {
  // v0 → v1：初始结构（深合并 best/settings，旧字段保留）
  0: (s) => {
    const d = { v: 1, best: { time: 0, kills: 0, level: 0, peak: 0 }, totalKills: 0, games: 0, settings: { sfx: true, extreme: true } };
    if (s && typeof s === 'object') {
      if (s.best && typeof s.best === 'object') d.best = { ...d.best, ...s.best };
      if (s.settings && typeof s.settings === 'object') d.settings = { ...d.settings, ...s.settings };
      if (typeof s.totalKills === 'number') d.totalKills = s.totalKills;
      if (typeof s.games === 'number') d.games = s.games;
    }
    return d;
  },
};

export function loadSave(storage) {
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st) return MIGRATIONS[0]({});
  let raw = null;
  try { raw = st.getItem(SAVE_KEY); } catch (e) { return MIGRATIONS[0]({}); }
  if (!raw) return MIGRATIONS[0]({});
  try {
    let s = JSON.parse(raw);
    let v = typeof s.v === 'number' ? s.v : 0; // 无版本号按 v0 处理
    let guard = 0;
    while (MIGRATIONS[v] && guard++ < 10) { s = MIGRATIONS[v](s); v = typeof s.v === 'number' ? s.v : v + 1; }
    return s;
  } catch (e) { return MIGRATIONS[0]({}); } // 坏数据兜底，不清其他键
}

export function writeSave(data, storage) {
  const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!st) return false;
  try { st.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
}

export function commitRun(game, save) {
  const { S, P } = game;
  save.totalKills = (save.totalKills || 0) + S.kills;
  save.games = (save.games || 0) + 1;
  const b = save.best || (save.best = {});
  if (S.time > (b.time || 0)) b.time = Math.floor(S.time);
  if (S.kills > (b.kills || 0)) b.kills = S.kills;
  if (P.level > (b.level || 0)) b.level = P.level;
  if (S.peak > (b.peak || 0)) b.peak = S.peak;
  return save;
}
