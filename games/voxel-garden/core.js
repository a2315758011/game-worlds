/* 体素花园保卫战 - 纯逻辑核心（不依赖 DOM / three，node 可测）
 * 坐标约定：col 0..8 从左到右（col 0 靠房子），row 0..4 从上到下。
 * 僵尸 x 用浮点列坐标，从 9+ 向 0 移动；x < -0.6 触发割草机。
 */
'use strict';

const GRID_ROWS = 5;
const GRID_COLS = 9;
const LAWN_Z = 0; // 逻辑层不关心世界坐标，仅视图用

const PLANTS = {
  sunflower:  { name: '向日葵',   cost: 50,  hp: 300,  cooldown: 6,  sunEvery: 9,  firstSun: 4 },
  peashooter: { name: '豌豆射手', cost: 100, hp: 300,  cooldown: 6,  damage: 22,  fireEvery: 1.5 },
  snowpea:    { name: '寒冰豌豆', cost: 175, hp: 300,  cooldown: 8,  damage: 22,  fireEvery: 1.5, slow: true },
  wallnut:    { name: '坚果墙',   cost: 50,  hp: 4000, cooldown: 18 },
  cherrybomb: { name: '樱桃炸弹', cost: 150, hp: 9999, cooldown: 22, explodeDamage: 1800, fuse: 1.1, radius: 1 },
  potatomine: { name: '土豆雷',   cost: 25,  hp: 300,  cooldown: 18, armTime: 12, explodeDamage: 1800 },
  chomper:    { name: '大嘴花',   cost: 150, hp: 300,  cooldown: 18, chewTime: 7, range: 1.2 },
};

const ZOMBIES = {
  normal:    { name: '普通僵尸',   hp: 200,  speed: 0.20 },
  cone:      { name: '路障僵尸',   hp: 560,  speed: 0.20 },
  bucket:    { name: '铁桶僵尸',   hp: 1300, speed: 0.18 },
  newspaper: { name: '读报僵尸',   hp: 380,  speed: 0.22, rageSpeed: 0.60, paperHp: 150 },
  flag:      { name: '旗帜僵尸',   hp: 200,  speed: 0.32 },
};

/* 波次配置表（驱动式，不写死在流程里）：每波是一组 {type, delay}，delay 为波内秒偏移 */
const LEVEL = {
  waves: [
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'normal', delay: 14 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'normal', delay: 6 }, { type: 'normal', delay: 12 }] },
    { zombies: [{ type: 'normal', delay: 0 }, { type: 'cone', delay: 5 }, { type: 'normal', delay: 10 }, { type: 'normal', delay: 16 }] },
    { zombies: [{ type: 'cone', delay: 0 }, { type: 'normal', delay: 4 }, { type: 'newspaper', delay: 9 }, { type: 'normal', delay: 15 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'cone', delay: 6 }, { type: 'normal', delay: 10 }, { type: 'normal', delay: 14 }, { type: 'cone', delay: 18 }] },
    { zombies: [{ type: 'newspaper', delay: 0 }, { type: 'newspaper', delay: 5 }, { type: 'cone', delay: 9 }, { type: 'bucket', delay: 14 }] },
    { zombies: [{ type: 'bucket', delay: 0 }, { type: 'bucket', delay: 7 }, { type: 'cone', delay: 12 }, { type: 'newspaper', delay: 16 }, { type: 'normal', delay: 20 }] },
    { bigWave: true, zombies: [
      { type: 'flag', delay: 0 },
      { type: 'cone', delay: 1 }, { type: 'normal', delay: 1.5 }, { type: 'bucket', delay: 3 },
      { type: 'normal', delay: 5 }, { type: 'cone', delay: 6 }, { type: 'newspaper', delay: 8 },
      { type: 'bucket', delay: 10 }, { type: 'cone', delay: 12 }, { type: 'normal', delay: 13 },
      { type: 'bucket', delay: 16 }, { type: 'normal', delay: 17 }, { type: 'cone', delay: 19 },
    ] },
  ],
  waveBreak: 12,      // 波与波之间的喘息秒数
  firstDelay: 18,     // 开局到第一波的准备时间
  skySunEvery: 8.5,   // 天降阳光间隔
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Game {
  constructor(opts = {}) {
    this.rng = opts.rng || mulberry32((Math.random() * 1e9) | 0);
    this.level = opts.level || LEVEL;
    this.events = [];          // 视图层消费的事件队列
    this.sun = 50;
    this.grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(null));
    this.plants = [];
    this.zombies = [];
    this.projectiles = [];
    this.suns = [];            // {id,x,y,z,vy,value,life,fromSky}
    this.mowers = Array.from({ length: GRID_ROWS }, () => ({ used: false, active: false, x: -0.7 }));
    this.cardCooldowns = {};   // type -> 剩余秒
    this.waveIndex = -1;       // 当前波（-1 表示还没开始）
    this.waveTimer = this.level.firstDelay;
    this.waveSpawning = null;  // {queue:[{type,delay}], t}
    this.betweenWaves = false;
    this.state = 'playing';    // playing | won | lost
    this.time = 0;
    this.sunTimer = 3;
    this.sunId = 1;
    this.zombieId = 1;
    this.plantId = 1;
    this.bestWave = opts.bestWave || 0;
    this.emit('start', {});
  }

  emit(type, data) { this.events.push(Object.assign({}, data, { type })); }

  /* ---------- 种植 / 铲除 ---------- */
  canPlant(type, row, col) {
    const def = PLANTS[type];
    if (!def || this.state !== 'playing') return false;
    if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) return false;
    if (this.grid[row][col]) return false;
    if (this.sun < def.cost) return false;
    if ((this.cardCooldowns[type] || 0) > 0) return false;
    return true;
  }

  plant(type, row, col) {
    if (!this.canPlant(type, row, col)) return null;
    const def = PLANTS[type];
    this.sun -= def.cost;
    this.cardCooldowns[type] = def.cooldown;
    const p = {
      id: this.plantId++, type, row, col, hp: def.hp, maxHp: def.hp,
      t: 0, fireT: 0, armed: type !== 'potatomine', fusing: false, chewing: 0,
    };
    this.grid[row][col] = p;
    this.plants.push(p);
    this.emit('plant', { id: p.id, type, row, col });
    return p;
  }

  removePlant(row, col) {
    const p = this.grid[row] && this.grid[row][col];
    if (!p || this.state !== 'playing') return false;
    this.grid[row][col] = null;
    this.plants.splice(this.plants.indexOf(p), 1);
    this.emit('plantRemoved', { id: p.id, row, col });
    return true;
  }

  shovel(row, col) { return this.removePlant(row, col); }

  /* ---------- 阳光 ---------- */
  collectSun(id) {
    if (this.state !== 'playing') return 0;
    const s = this.suns.find(x => x.id === id);
    if (!s) return 0;
    this.sun += s.value;
    this.suns.splice(this.suns.indexOf(s), 1);
    this.emit('sunCollected', { id, value: s.value });
    return s.value;
  }

  spawnSun(x, y, z, fromSky) {
    this.suns.push({ id: this.sunId++, x, y, z, value: 25, life: fromSky ? 12 : 9, fromSky, fallTo: fromSky ? 0.4 : y });
    this.emit('sunSpawned', { x, y, z, fromSky });
  }

  /* ---------- 僵尸 ---------- */
  spawnZombie(type, row) {
    const def = ZOMBIES[type];
    const z = {
      id: this.zombieId++, type, row,
      x: GRID_COLS + 0.6 + this.rng() * 0.8,
      hp: def.hp, maxHp: def.hp,
      speed: def.speed, raging: false, eating: null, slowT: 0,
      paperHp: def.paperHp || 0,
    };
    this.zombies.push(z);
    this.emit('zombieSpawned', { id: z.id, type, row });
    return z;
  }

  hurtZombie(z, dmg, slow) {
    if (z.hp <= 0) return;
    if (z.paperHp > 0) {
      z.paperHp -= dmg;
      if (z.paperHp <= 0) { z.raging = true; z.speed = ZOMBIES[z.type].rageSpeed; this.emit('zombieRage', { id: z.id }); }
    } else {
      z.hp -= dmg;
    }
    if (slow) z.slowT = Math.max(z.slowT, 3.5);
    if (z.hp <= 0) {
      this.zombies.splice(this.zombies.indexOf(z), 1);
      this.emit('zombieDied', { id: z.id, type: z.type, row: z.row });
    }
  }

  explodeAt(row, col, radius, dmg) {
    this.emit('explosion', { row, col, radius });
    const cx = col + 0.5;
    for (const z of [...this.zombies]) {
      if (Math.abs(z.row - row) <= radius && z.x >= cx - radius - 0.6 && z.x <= cx + radius + 0.7) {
        this.hurtZombie(z, dmg, false);
      }
    }
  }

  /* ---------- 主循环 ---------- */
  step(dt) {
    if (this.state !== 'playing') return;
    dt = Math.min(dt, 0.1);
    this.time += dt;

    // 卡片冷却
    for (const k of Object.keys(this.cardCooldowns)) {
      if (this.cardCooldowns[k] > 0) this.cardCooldowns[k] = Math.max(0, this.cardCooldowns[k] - dt);
    }

    // 天降阳光
    this.sunTimer -= dt;
    if (this.sunTimer <= 0) {
      this.sunTimer = this.level.skySunEvery * (0.8 + this.rng() * 0.4);
      const col = Math.floor(this.rng() * GRID_COLS);
      const row = Math.floor(this.rng() * GRID_ROWS);
      this.spawnSun(col + 0.5, 7.5, row + 0.5, true);
    }

    // 阳光存活
    for (const s of [...this.suns]) {
      s.life -= dt;
      if (s.life <= 0) { this.suns.splice(this.suns.indexOf(s), 1); this.emit('sunExpired', { id: s.id }); }
    }

    // 波次调度
    if (this.waveSpawning) {
      const w = this.waveSpawning;
      w.t += dt;
      for (const item of [...w.queue]) {
        if (w.t >= item.delay) {
          w.queue.splice(w.queue.indexOf(item), 1);
          this.spawnZombie(item.type, Math.floor(this.rng() * GRID_ROWS));
        }
      }
      if (w.queue.length === 0) this.waveSpawning = null;
    } else {
      this.waveTimer -= dt;
      const laneCleared = this.zombies.length === 0;
      if (this.waveTimer <= 0 || (laneCleared && this.waveIndex >= 0 && this.waveTimer < this.level.waveBreak - 3)) {
        this.waveIndex++;
        if (this.waveIndex >= this.level.waves.length) { this.win(); return; }
        const wave = this.level.waves[this.waveIndex];
        this.waveSpawning = { queue: wave.zombies.map(z => ({ ...z })), t: 0 };
        this.waveTimer = this.level.waveBreak;
        this.emit('waveStart', { index: this.waveIndex, bigWave: !!wave.bigWave, total: this.level.waves.length });
      }
    }

    this.stepPlants(dt);
    this.stepProjectiles(dt);
    this.stepZombies(dt);
    this.stepMowers(dt);
  }

  stepPlants(dt) {
    for (const p of [...this.plants]) {
      const def = PLANTS[p.type];
      p.t += dt;
      if (p.hp <= 0) {
        this.grid[p.row][p.col] = null;
        this.plants.splice(this.plants.indexOf(p), 1);
        this.emit('plantRemoved', { id: p.id, row: p.row, col: p.col, eaten: true });
        continue;
      }
      if (p.type === 'sunflower') {
        p.fireT += dt;
        const every = p.fireT < def.firstSun ? def.firstSun : def.sunEvery;
        if (p.fireT >= def.sunEvery && p.t >= def.firstSun - 0.01) {
          if (p.fireT >= (p.nextSun || def.firstSun)) {
            p.nextSun = def.sunEvery;
            this.spawnSun(p.col + 0.5, 1.2, p.row + 0.5, false);
            p.fireT = 0;
          }
        }
      } else if (p.type === 'peashooter' || p.type === 'snowpea') {
        const target = this.zombies.some(z => z.row === p.row && z.x > p.col - 0.2 && z.x < GRID_COLS + 1.5);
        if (target) {
          p.fireT += dt;
          if (p.fireT >= def.fireEvery) {
            p.fireT = 0;
            this.projectiles.push({ id: this.plantId++, row: p.row, x: p.col + 0.55, dmg: def.damage, slow: !!def.snow || !!def.slow });
            this.emit('peaShot', { row: p.row, col: p.col, snow: !!def.slow });
          }
        } else p.fireT = Math.min(p.fireT, def.fireEvery - 0.05);
      } else if (p.type === 'cherrybomb') {
        if (!p.fusing) { p.fusing = true; this.emit('cherryFuse', { id: p.id, row: p.row, col: p.col }); }
        p.fireT += dt;
        if (p.fireT >= def.fuse) {
          this.explodeAt(p.row, p.col, def.radius, def.explodeDamage);
          this.grid[p.row][p.col] = null;
          this.plants.splice(this.plants.indexOf(p), 1);
          this.emit('plantRemoved', { id: p.id, row: p.row, col: p.col, exploded: true });
        }
      } else if (p.type === 'potatomine') {
        if (!p.armed) {
          if (p.t >= def.armTime) { p.armed = true; this.emit('mineArmed', { id: p.id }); }
        } else {
          const touch = this.zombies.find(z => z.row === p.row && Math.abs(z.x - (p.col + 0.5)) < 0.7);
          if (touch) {
            this.explodeAt(p.row, p.col, 0, def.explodeDamage);
            this.grid[p.row][p.col] = null;
            this.plants.splice(this.plants.indexOf(p), 1);
            this.emit('plantRemoved', { id: p.id, row: p.row, col: p.col, exploded: true });
          }
        }
      } else if (p.type === 'chomper') {
        if (p.chewing > 0) {
          p.chewing -= dt;
        } else {
          const prey = this.zombies.find(z => z.row === p.row && z.x > p.col + 0.2 && z.x < p.col + 1 + def.range);
          if (prey) {
            this.zombies.splice(this.zombies.indexOf(prey), 1);
            this.emit('zombieDied', { id: prey.id, type: prey.type, row: prey.row, eaten: true });
            p.chewing = def.chewTime;
            this.emit('chomp', { id: p.id });
          }
        }
      }
    }
  }

  stepProjectiles(dt) {
    for (const pr of [...this.projectiles]) {
      pr.x += 6 * dt;
      if (pr.x > GRID_COLS + 2) { this.projectiles.splice(this.projectiles.indexOf(pr), 1); continue; }
      const hit = this.zombies.find(z => z.row === pr.row && Math.abs(z.x - pr.x) < 0.42 && z.hp > 0);
      if (hit) {
        this.hurtZombie(hit, pr.dmg, pr.slow);
        this.projectiles.splice(this.projectiles.indexOf(pr), 1);
        this.emit('peaHit', { row: pr.row, x: pr.x, snow: pr.slow });
      }
    }
  }

  stepZombies(dt) {
    for (const z of [...this.zombies]) {
      if (z.slowT > 0) z.slowT -= dt;
      const spd = z.speed * (z.slowT > 0 ? 0.45 : 1);
      // 前方有植物则啃食
      const col = Math.floor(z.x - 0.25);
      const target = (col >= 0 && col < GRID_COLS) ? this.grid[z.row][col] : null;
      if (target && z.x - col < 0.75) {
        z.eating = target;
        target.hp -= 100 * dt;
        if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) this.emit('zombieBite', { id: z.id });
      } else {
        z.eating = null;
        z.x -= spd * dt;
      }
      if (z.x < -0.55) {
        const mower = this.mowers[z.row];
        if (!mower.used) {
          mower.used = true; mower.active = true;
          this.emit('mowerGo', { row: z.row });
        } else {
          this.lose(z);
          return;
        }
      }
    }
  }

  stepMowers(dt) {
    this.mowers.forEach((m, row) => {
      if (!m.active) return;
      const kill = () => {
        for (const z of [...this.zombies]) {
          if (z.row === row && Math.abs(z.x - m.x) < 0.8) {
            this.zombies.splice(this.zombies.indexOf(z), 1);
            this.emit('zombieDied', { id: z.id, type: z.type, row, mowed: true });
          }
        }
      };
      kill();          // 先判定再前进，避免当步冲过触发点
      m.x += 9 * dt;
      kill();
      if (m.x > GRID_COLS + 2) m.active = false;
    });
  }

  win() { this.state = 'won'; this.emit('gameOver', { win: true }); }
  lose(z) {
    this.state = 'lost';
    this.emit('gameOver', { win: false, row: z ? z.row : -1 });
  }

  progress() {
    return { wave: Math.max(0, this.waveIndex + 1), total: this.level.waves.length };
  }
}

export { Game, PLANTS, ZOMBIES, LEVEL, GRID_ROWS, GRID_COLS, mulberry32 };
