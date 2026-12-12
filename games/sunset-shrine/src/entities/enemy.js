// 敌人实体：Quaternius CC0 骨骼怪物，独立骨骼克隆与动作混合
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';
import { cloneGameAsset } from '../core/asset-library.js';

const _v = new THREE.Vector3();
const VARIANTS = {
  scout: [
    { key: 'enemySpider', scale: 0.82, radius: 0.95, clips: { idle: ['idle'], move: ['walk'], attack: ['attack'], hit: ['hit'], death: ['death'] } },
    { key: 'enemySlime', scale: 0.85, radius: 0.7, clips: { idle: ['idle'], move: ['running', 'run'], attack: ['attack'], hit: ['hit'], death: ['death'] } },
  ],
  brute: [
    { key: 'enemyOrc', scale: 1, clips: { idle: ['idle'], move: ['run', 'walk'], attack: ['punch', 'weapon', 'attack'], hit: ['hitreact', 'hit'], death: ['death'] } },
  ],
};

function findClip(clips, terms) {
  return clips.find((clip) => terms.some((term) => clip.name.toLowerCase().includes(term))) || null;
}

function cloneMaterials(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (m.roughness !== undefined) m.roughness = Math.max(m.roughness, 0.58);
    }
  });
}

export class Enemy {
  constructor(type, x, z, scene) {
    const def = CONFIG.enemies[type];
    this.type = type;
    this.def = def;
    this.hp = def.hp;
    this.maxHp = def.hp;
    this.radius = def.radius;
    this.slowUntil = 0;
    this.slowFactor = 1;
    this.burnUntil = 0;
    this.burnDps = 0;
    this.burnAcc = 0;
    this.attackTimer = def.attackInterval;
    this.dead = false;
    this.deathTimer = 0;
    this.tangentBias = Math.random() < 0.5 ? 1 : -1;

    const choices = VARIANTS[type] || VARIANTS.scout;
    const variant = choices[Math.floor(Math.random() * choices.length)];
    this.radius = variant.radius || def.radius;
    const asset = cloneGameAsset(variant.key);
    const model = asset.scene;
    model.scale.multiplyScalar(variant.scale);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    this.height = bounds.max.y - bounds.min.y;
    this.hitY = Math.max(0.75, this.height * 0.55);
    model.position.y -= bounds.min.y;
    cloneMaterials(model);

    this.mesh = new THREE.Group();
    this.mesh.name = 'Enemy_' + variant.key;
    this.model = model;
    this.mesh.add(model);

    this.clips = {};
    for (const [state, terms] of Object.entries(variant.clips)) {
      this.clips[state] = findClip(asset.animations, terms);
    }
    this.mixer = new THREE.AnimationMixer(model);
    this.activeAction = null;
    this.animationState = '';
    this.mixer.addEventListener('finished', (event) => {
      if (event.action !== this.activeAction) return;
      if (this.dead) {
        this.deathTimer = 0;
      } else {
        this.activeAction = null;
        this._play('idle');
      }
    });
    this._play('idle');

    const hpY = this.height + 0.42;
    this.hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 0.105),
      new THREE.MeshBasicMaterial({ color: 0x21151c, depthWrite: false, side: THREE.DoubleSide })
    );
    this.hpBar = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 0.105),
      new THREE.MeshBasicMaterial({ color: 0xff7259, depthWrite: false, side: THREE.DoubleSide })
    );
    this.hpBg.position.y = this.hpBar.position.y = hpY;
    this.mesh.add(this.hpBg, this.hpBar);

    this.mesh.position.set(x, 0, z);
    scene.add(this.mesh);
  }

  _play(state) {
    const clip = this.clips[state] || (state !== 'idle' ? this.clips.idle : null);
    if (!clip || !this.mixer) return;
    const action = this.mixer.clipAction(clip);
    if (this.activeAction === action) return;
    const oneShot = state === 'attack' || state === 'hit' || state === 'death';
    action.reset();
    action.enabled = true;
    action.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, oneShot ? 1 : Infinity);
    action.clampWhenFinished = oneShot;
    action.fadeIn(0.12);
    if (this.activeAction) this.activeAction.fadeOut(0.12);
    action.play();
    this.activeAction = action;
    this.animationState = state;
  }

  applySlow(factor, duration, now) {
    if (factor <= this.slowFactor && this.slowUntil > now) return;
    this.slowFactor = factor;
    this.slowUntil = now + duration;
  }

  applyBurn(dps, duration, now) {
    this.burnDps = Math.max(this.burnDps, dps);
    this.burnUntil = Math.max(this.burnUntil, now + duration);
  }

  hit(dmg) {
    if (this.dead) return false;
    this.hp -= dmg;
    if (this.hp <= 0) {
      this.dead = true;
      const deathDuration = this.clips.death?.duration || 0.8;
      this.deathTimer = Math.max(0.65, deathDuration + 0.08);
      this._play('death');
      return true;
    }
    if (this.clips.hit) this._play('hit');
    this.hpBar.scale.x = Math.max(0.02, this.hp / this.maxHp);
    return false;
  }

  update(dt, now, battle) {
    this.mixer?.update(dt);
    if (this.dead) {
      this.deathTimer = Math.max(0, this.deathTimer - dt);
      return;
    }

    // 燃烧持续掉血（每秒结算一次，取整扣血）
    if (now < this.burnUntil && this.burnDps > 0) {
      this.burnAcc += this.burnDps * dt;
      if (this.burnAcc >= 1) {
        const dmg = Math.floor(this.burnAcc);
        this.burnAcc -= dmg;
        this.hit(dmg) && battle.onEnemyKilled(this);
        if (this.dead) return;
      }
    }

    const core = battle.corePos;
    const speed = this.def.speed * (now < this.slowUntil ? this.slowFactor : 1);
    const dx = core.x - this.mesh.position.x;
    const dz = core.z - this.mesh.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.001) this.mesh.rotation.y = Math.atan2(dx, dz);

    if (dist <= this.def.attackRange) {
      if (this.animationState === 'move') this._play('idle');
      this.attackTimer -= dt;
      if (this.attackTimer <= 0) {
        this.attackTimer = this.def.attackInterval;
        battle.damageCore(this.def.damage, this.mesh.position);
        this._play('attack');
      }
    } else {
      this._play('move');
      _v.set(dx / dist, 0, dz / dist).multiplyScalar(speed * dt);
      this.mesh.position.x += _v.x;
      this.mesh.position.z += _v.z;

      for (const o of battle.obstacles()) {
        const ox = this.mesh.position.x - o.x;
        const oz = this.mesh.position.z - o.z;
        const d = Math.hypot(ox, oz);
        const min = o.r + this.radius;
        if (d < min && d > 0.001) {
          const push = min - d;
          const nx = ox / d, nz = oz / d;
          this.mesh.position.x += nx * push - nz * this.tangentBias * push * 0.6;
          this.mesh.position.z += nz * push + nx * this.tangentBias * push * 0.6;
        }
      }
      const D = CONFIG.door;
      if (this.mesh.position.z < D.zNear && this.mesh.position.z > D.zFar && Math.abs(this.mesh.position.x) < D.halfWidth) {
        this.mesh.position.z = D.zNear;
      }
    }

    for (const e of battle.enemies) {
      if (e === this || e.dead) continue;
      const sx = this.mesh.position.x - e.mesh.position.x;
      const sz = this.mesh.position.z - e.mesh.position.z;
      const d = Math.hypot(sx, sz);
      const min = this.radius + e.radius;
      if (d < min && d > 0.001) {
        const push = (min - d) * 0.5;
        this.mesh.position.x += sx / d * push;
        this.mesh.position.z += sz / d * push;
      }
    }

    const billboard = battle.camera.quaternion.clone().premultiply(this.mesh.quaternion.clone().invert());
    this.hpBg.quaternion.copy(billboard);
    this.hpBar.quaternion.copy(billboard);
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    });
    this.hpBg.geometry.dispose();
    this.hpBg.material.dispose();
    this.hpBar.geometry.dispose();
    this.hpBar.material.dispose();
  }
}
