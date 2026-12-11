// 敌人实体：低模几何体 + 状态（减速 / 攻击节奏），向神殿核心推进
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';

const _v = new THREE.Vector3();

export class Enemy {
  constructor(type, x, z, scene) {
    const def = CONFIG.enemies[type];
    this.type = type; this.def = def;
    this.hp = def.hp; this.maxHp = def.hp;
    this.radius = def.radius;
    this.slowUntil = 0; this.slowFactor = 1;
    this.attackTimer = def.attackInterval;   // 落地即可开始蓄攻击
    this.dead = false;
    this.tangentBias = (Math.random() < 0.5 ? 1 : -1);   // 绕障切向偏好

    const g = new THREE.Group();
    const body = new THREE.Mesh(
      type === 'brute'
        ? new THREE.BoxGeometry(1.1, 1.7, 1.1)
        : new THREE.ConeGeometry(0.55, 1.5, 6),
      new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.75, emissive: def.color, emissiveIntensity: 0.12 })
    );
    body.position.y = type === 'brute' ? 0.85 : 0.75;
    body.castShadow = true;
    g.add(body);
    // 眼部微光，便于远距离识别
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe08a })
    );
    eye.position.set(0, type === 'brute' ? 1.35 : 1.1, -0.45);
    g.add(eye);
    // 血条（面向相机的 sprite 式小面片，简单用双面 plane）
    const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.09), new THREE.MeshBasicMaterial({ color: 0x301010, depthWrite: false }));
    this.hpBar = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.09), new THREE.MeshBasicMaterial({ color: 0xff5a3a, depthWrite: false }));
    this.hpBar.scale.x = 1;
    hpBg.position.y = this.hpBar.position.y = type === 'brute' ? 2.1 : 1.8;
    g.add(hpBg); g.add(this.hpBar);

    g.position.set(x, 0, z);
    this.mesh = g;
    scene.add(g);
  }

  applySlow(factor, duration, now) {
    if (factor <= this.slowFactor && this.slowUntil > now) return;
    this.slowFactor = factor; this.slowUntil = now + duration;
  }

  hit(dmg) {
    if (this.dead) return false;
    this.hp -= dmg;
    if (this.hp <= 0) { this.dead = true; return true; }
    this.hpBar.scale.x = Math.max(0.02, this.hp / this.maxHp);
    return false;
  }

  update(dt, now, battle) {
    if (this.dead) return;
    const core = battle.corePos;
    const speed = this.def.speed * (now < this.slowUntil ? this.slowFactor : 1);
    const dx = core.x - this.mesh.position.x, dz = core.z - this.mesh.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= this.def.attackRange) {
      // 攻击核心
      this.attackTimer -= dt;
      if (this.attackTimer <= 0) {
        this.attackTimer = this.def.attackInterval;
        battle.damageCore(this.def.damage, this.mesh.position);
      }
      // 攻击动画：轻微前倾
      this.mesh.rotation.x = Math.sin(now * 10) * 0.12;
    } else {
      this.mesh.rotation.x = 0;
      _v.set(dx / dist, 0, dz / dist).multiplyScalar(speed * dt);
      this.mesh.position.x += _v.x;
      this.mesh.position.z += _v.z;
      // 面向移动方向
      this.mesh.rotation.y = Math.atan2(dx, dz);
      // 阻挡推离（塔 / 浑天仪 / 大门挡墙），带切向偏移防死锁
      for (const o of battle.obstacles()) {
        const ox = this.mesh.position.x - o.x, oz = this.mesh.position.z - o.z;
        const d = Math.hypot(ox, oz), min = o.r + this.radius;
        if (d < min && d > 0.001) {
          const push = (min - d);
          const nx = ox / d, nz = oz / d;
          this.mesh.position.x += nx * push + -nz * this.tangentBias * push * 0.6;
          this.mesh.position.z += nz * push + nx * this.tangentBias * push * 0.6;
        }
      }
      const D = CONFIG.door;
      if (this.mesh.position.z < D.zNear && this.mesh.position.z > D.zFar && Math.abs(this.mesh.position.x) < D.halfWidth) {
        this.mesh.position.z = D.zNear;
      }
    }

    // 同伴轻推挤散
    for (const e of battle.enemies) {
      if (e === this || e.dead) continue;
      const sx = this.mesh.position.x - e.mesh.position.x, sz = this.mesh.position.z - e.mesh.position.z;
      const d = Math.hypot(sx, sz), min = this.radius + e.radius;
      if (d < min && d > 0.001) {
        const push = (min - d) * 0.5;
        this.mesh.position.x += sx / d * push; this.mesh.position.z += sz / d * push;
      }
    }

    // 血条朝向相机
    this.hpBar.quaternion.copy(battle.camera.quaternion);
    this.hpBar.quaternion.premultiply(this.mesh.quaternion.clone().invert());
  }

  dispose(scene) { scene.remove(this.mesh); }
}
