// 防御塔实体：速射塔（单体追踪弹）与冰霜塔（范围脉冲减速）
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';

function buildMesh(color) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.25, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x6b5a4a, roughness: 0.9 })
  );
  base.position.y = 0.25; base.castShadow = true; base.receiveShadow = true;
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.4, 1.6, 8),
    new THREE.MeshStandardMaterial({ color: 0x8a7460, roughness: 0.85 })
  );
  pillar.position.y = 1.2; pillar.castShadow = true;
  const head = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55),
    new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.55 })
  );
  head.position.y = 2.2; head.castShadow = true;
  g.add(base); g.add(pillar); g.add(head);
  g.userData.head = head;
  return g;
}

export class Tower {
  constructor(kind, x, z, scene) {
    const def = CONFIG.build.towers[kind];
    this.kind = kind; this.def = def;
    this.x = x; this.z = z; this.r = CONFIG.build.towerRadius;
    this.cooldown = 0;
    this.mesh = buildMesh(def.color);
    this.mesh.position.set(x, 0, z);
    scene.add(this.mesh);
  }

  update(dt, now, battle) {
    this.cooldown -= dt;
    const head = this.mesh.userData.head;
    head.rotation.y += dt * 1.5;

    if (this.kind === 'rapid') {
      if (this.cooldown <= 0) {
        const target = this._acquire(battle);
        if (target) {
          this.cooldown = this.def.interval;
          battle.spawnProjectile(this, target);
          head.scale.setScalar(1.25);
        }
      }
    } else if (this.kind === 'frost') {
      if (this.cooldown <= 0) {
        let any = false;
        for (const e of battle.enemies) {
          if (e.dead) continue;
          const d = Math.hypot(e.mesh.position.x - this.x, e.mesh.position.z - this.z);
          if (d <= this.def.range) {
            e.applySlow(this.def.slowFactor, this.def.slowDuration, now);
            e.hit(this.def.damage) && battle.onEnemyKilled(e);
            any = true;
          }
        }
        if (any) { this.cooldown = this.def.interval; battle.spawnPulse(this); head.scale.setScalar(1.3); }
      }
    }
    head.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 8));
  }

  _acquire(battle) {
    let best = null, bestD = Infinity;
    for (const e of battle.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.mesh.position.x - this.x, e.mesh.position.z - this.z);
      if (d <= this.def.range && d < bestD) { best = e; bestD = d; }
    }
    return best;
  }

  dispose(scene) { scene.remove(this.mesh); }
}
