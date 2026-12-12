// 战斗管理：波次调度、核心血量、英雄普攻与技能、胜负判定
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';
import { Enemy } from '../entities/enemy.js';
import { Tower } from '../entities/tower.js';
import { Projectile, Effects } from '../entities/projectile.js';

const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _ray = new THREE.Raycaster();
const _ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();

export class Battle {
  constructor(scene, camera, onChange) {
    this.scene = scene;
    this.camera = camera;
    this.onChange = onChange;          // HUD 刷新回调
    this.effects = new Effects(scene);
    this.corePos = new THREE.Vector3(...CONFIG.core.pos);
    this.mode = 'explore';            // explore | battle | victory | defeat
    this.reset();
  }

  reset() {
    for (const e of this.enemies || []) e.dispose(this.scene);
    for (const t of this.towers || []) t.dispose(this.scene);
    for (const p of this.projectiles || []) { p.dead = true; this.scene.remove(p.mesh); }
    this.enemies = []; this.towers = []; this.projectiles = [];
    this.coreHp = CONFIG.core.maxHp;
    this.resources = CONFIG.economy.start;
    this.waveIndex = -1;               // 未开始
    this.spawnQueue = [];              // [{type, at}] 相对波次开始时间
    this.waveTimer = 0;
    this.waveActive = false;
    this.pendingNext = 0;
    this.skillCd = 0;
    this.attackCd = 0;
    this.time = 0;
    this.kills = 0;
    this.timeScale = 1;              // 调试/测试用时间倍率
    this.emit();
  }

  emit() { this.onChange && this.onChange(this); }

  obstacles() {
    // 玩家碰撞用：浑天仪基座 + 全部塔
    const list = [{ x: 0, z: 0, r: CONFIG.orrery.radius }];
    for (const t of this.towers) list.push({ x: t.x, z: t.z, r: t.r });
    return list;
  }

  // ---- 模式切换 ----
  start() {
    if (this.mode === 'battle') return;
    this.reset();
    this.mode = 'battle';
    this.pendingNext = 0.5;
    this.emit();
  }

  restart() { this.reset(); this.mode = 'battle'; this.pendingNext = 0.5; this.emit(); }

  // ---- 波次 ----
  startWave(i) {
    this.waveIndex = i;
    const wave = CONFIG.waves[i];
    this.spawnQueue = [];
    for (const g of wave.groups) {
      for (let n = 0; n < g.count; n++) {
        this.spawnQueue.push({ type: g.type, at: (g.delay || 0) + n * g.interval });
      }
    }
    this.spawnQueue.sort((a, b) => a.at - b.at);
    this.waveTimer = 0;
    this.waveActive = true;
    this.emit();
  }

  _updateWave(dt) {
    if (this.pendingNext > 0) {
      this.pendingNext -= dt;
      if (this.pendingNext <= 0) {
        if (this.waveIndex + 1 >= CONFIG.waves.length) { this._win(); return; }
        this.startWave(this.waveIndex + 1);
      }
      return;
    }
    if (!this.waveActive) return;
    this.waveTimer += dt;
    while (this.spawnQueue.length && this.spawnQueue[0].at <= this.waveTimer) {
      const s = this.spawnQueue.shift();
      const sp = CONFIG.spawns[Math.floor(Math.random() * CONFIG.spawns.length)];
      this.enemies.push(new Enemy(s.type, sp[0] + (Math.random() - 0.5) * 4, sp[1] + (Math.random() - 0.5) * 3, this.scene));
      this.emit();
    }
    if (!this.spawnQueue.length && !this.enemies.some((e) => !e.dead)) {
      // 本波清空
      this.waveActive = false;
      this.resources += CONFIG.economy.waveBonus;
      this.pendingNext = CONFIG.interWaveDelay;
      this.emit();
    }
  }

  _win() { this.mode = 'victory'; this.emit(); }
  _lose() { this.mode = 'defeat'; this.emit(); }

  damageCore(dmg, fromPos) {
    if (this.mode !== 'battle') return;
    this.coreHp = Math.max(0, this.coreHp - dmg);
    if (fromPos) this.effects.ring(fromPos.x, fromPos.z, 1.5, 0xff5a3a, 0.3);
    if (this.coreHp <= 0) this._lose();
    this.emit();
  }

  onEnemyKilled(e) {
    this.kills++;
    this.resources += e.def.reward;
    this.emit();
  }

  // ---- 英雄自动普攻：准星指向射程内敌人自动开火 ----
  _heroAttack(dt) {
    this.attackCd -= dt;
    if (this.attackCd > 0) return;
    const A = CONFIG.hero.attack;
    const dir = this.camera.getWorldDirection(_to);
    let best = null, bestScore = Infinity;
    for (const e of this.enemies) {
      if (e.dead) continue;
      _from.set(e.mesh.position.x, 1.0, e.mesh.position.z).sub(this.camera.position);
      const dist = _from.length();
      if (dist > A.range) continue;
      const angle = _from.normalize().angleTo(dir);
      if (angle > THREE.MathUtils.degToRad(A.angleDeg) * (1 + 6 / dist)) continue;  // 近处放宽角度
      if (angle < bestScore) { bestScore = angle; best = e; }
    }
    if (!best) return;
    this.attackCd = A.cooldown;
    _from.set(best.mesh.position.x, 1.0, best.mesh.position.z);
    _to.set(this.camera.position.x - 0.25, this.camera.position.y - 0.25, this.camera.position.z);
    this.effects.tracer(_to, _from, 0xffce7a);
    best.hit(A.damage) && this.onEnemyKilled(best);
  }

  // ---- 手动技能：日耀爆发（准星落点范围伤害 + 减速） ----
  castSkill() {
    if (this.mode !== 'battle' || this.skillCd > 0) return false;
    const S = CONFIG.hero.skill;
    _ray.setFromCamera({ x: 0, y: 0 }, this.camera);
    if (!_ray.ray.intersectPlane(_ground, _hit)) return false;
    const d = _hit.distanceTo(this.camera.position);
    if (d > S.maxAimDist) _hit.sub(this.camera.position).normalize().multiplyScalar(S.maxAimDist).add(this.camera.position);
    this.skillCd = S.cooldown;
    this.effects.ring(_hit.x, _hit.z, S.radius, 0xffd76a, 0.6);
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dist = Math.hypot(e.mesh.position.x - _hit.x, e.mesh.position.z - _hit.z);
      if (dist <= S.radius) {
        e.applySlow(S.slowFactor, S.slowDuration, this.time);
        e.hit(S.damage) && this.onEnemyKilled(e);
      }
    }
    this.emit();
    return true;
  }

  // ---- 塔与投射物 ----
  spawnProjectile(tower, target) { this.projectiles.push(new Projectile(tower, target, tower.def, this.scene)); }
  spawnPulse(tower) { this.effects.ring(tower.x, tower.z, tower.def.range, tower.def.color || 0x7ad8ff, 0.45); }
  placeTower(kind, x, z) {
    const t = new Tower(kind, x, z, this.scene);
    this.towers.push(t);
    this.resources -= CONFIG.build.towers[kind].cost;
    this.emit();
    return t;
  }
  canAfford(kind) { return this.resources >= CONFIG.build.towers[kind].cost; }

  update(dt) {
    dt *= this.timeScale;
    this.time += dt;
    this.effects.update(dt);
    if (this.mode !== 'battle') return;
    this.skillCd = Math.max(0, this.skillCd - dt);
    this._updateWave(dt);
    this._heroAttack(dt);
    for (const e of this.enemies) e.update(dt, this.time, this);
    for (const t of this.towers) t.update(dt, this.time, this);
    for (const p of this.projectiles) p.update(dt, this);
    // 清理
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].dead && this.enemies[i].deathTimer <= 0) { this.enemies[i].dispose(this.scene); this.enemies.splice(i, 1); }
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].dead) this.projectiles.splice(i, 1);
    }
  }

  // 供 QA / 调试读取
  state() {
    return {
      mode: this.mode,
      coreHp: this.coreHp,
      wave: this.waveIndex + 1,
      waveTotal: CONFIG.waves.length,
      waveLabel: this.waveIndex >= 0 ? CONFIG.waves[this.waveIndex].label : null,
      enemies: this.enemies.length,
      resources: this.resources,
      towers: this.towers.length,
      kills: this.kills,
      skillCd: Math.round(this.skillCd * 10) / 10,
    };
  }
}
