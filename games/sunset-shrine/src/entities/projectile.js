// 投射物与视觉特效（追踪弹 / 脉冲环 / 弹道闪光）
import * as THREE from 'three';

export class Projectile {
  constructor(from, target, def, scene) {
    this.target = target; this.def = def; this.scene = scene;
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: def.color })
    );
    this.mesh.position.set(from.x, 2.2, from.z);
    scene.add(this.mesh);
    this.dead = false;
  }

  update(dt, battle) {
    if (this.dead) return;
    const t = this.target;
    if (t.dead) { this.dead = true; this.scene.remove(this.mesh); return; }
    const p = this.mesh.position;
    const dx = t.mesh.position.x - p.x, dy = 0.9 - p.y, dz = t.mesh.position.z - p.z;
    const d = Math.hypot(dx, dy, dz);
    const step = this.def.projSpeed * dt;
    if (d <= step) {
      t.hit(this.def.damage) && battle.onEnemyKilled(t);
      this.dead = true; this.scene.remove(this.mesh);
      return;
    }
    p.x += dx / d * step; p.y += dy / d * step; p.z += dz / d * step;
  }
}

// 短命特效统一管理（弹道线 / 脉冲环 / 技能爆发环）
export class Effects {
  constructor(scene) { this.scene = scene; this.list = []; }

  tracer(from, to, color = 0xffce7a) {
    const g = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    this.scene.add(line);
    this.list.push({ mesh: line, life: 0.09, t: 0, kind: 'fade' });
  }

  ring(x, z, radius, color = 0x7ad8ff, life = 0.5) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.55, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.06, z);
    this.scene.add(ring);
    this.list.push({ mesh: ring, life, t: 0, kind: 'ring', radius });
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) { this.scene.remove(f.mesh); f.mesh.geometry.dispose(); this.list.splice(i, 1); continue; }
      f.mesh.material.opacity = 0.9 * (1 - k);
      if (f.kind === 'ring') {
        const s = 0.3 + k * f.radius / 0.5;
        f.mesh.scale.setScalar(s);
      }
    }
  }
}
