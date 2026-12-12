// 防御塔实体：使用 Quaternius CC0 守望塔与神殿模型
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';
import { cloneGameAsset } from '../core/asset-library.js';

const MODEL = {
  rapid: { key: 'towerRapid', scale: 3.5, radius: 1.45, light: 0xffbd68 },
  frost: { key: 'towerFrost', scale: 1.2, radius: 1.55, light: 0x73dfff },
  fire: { key: 'towerRapid', scale: 3.2, radius: 1.45, light: 0xff7a3a },
  bolt: { key: 'towerFrost', scale: 1.35, radius: 1.5, light: 0xc9a6ff },
};

function recolorMaterial(source, kind) {
  const m = source.clone();
  const name = (source.name || '').toLowerCase();
  m.roughness = Math.max(m.roughness ?? 0.65, 0.62);
  m.metalness = Math.min(m.metalness ?? 0.12, 0.24);
  if (kind === 'rapid') {
    if (name.includes('stone_light') || name === 'walls') m.color.set('#dfc99f');
    else if (name.includes('stone')) m.color.set('#a58a68');
    else if (name.includes('wood')) m.color.set('#765033');
    else if (name === 'main') m.color.set('#bd7043');
    else if (name === 'green') m.color.set('#82824d');
  } else if (kind === 'fire') {
    if (name.includes('stone_light') || name === 'walls') m.color.set('#5a4638');
    else if (name.includes('stone')) m.color.set('#6e4a38');
    else if (name.includes('wood')) m.color.set('#8a3d22');
    else if (name === 'main') {
      m.color.set('#d4552a');
      m.emissive = new THREE.Color(0x5a1e08);
      m.emissiveIntensity = 0.35;
    }
    else if (name === 'green') m.color.set('#7a4a2d');
  } else if (kind === 'bolt') {
    if (name.includes('stone_light') || name === 'walls') m.color.set('#d8cfe8');
    else if (name.includes('stone')) m.color.set('#6f5f8a');
    else if (name === 'main') {
      m.color.set('#8f7ad1');
      m.emissive = new THREE.Color(0x2a1e5a);
      m.emissiveIntensity = 0.3;
    }
    else if (name === 'green') m.color.set('#5a4a7a');
  } else {
    if (name.includes('wall')) m.color.set('#e2d2b4');
    else if (name.includes('stone')) m.color.set('#8b7662');
    else if (name === 'main') {
      m.color.set('#70b9d1');
      m.emissive = new THREE.Color(0x123b55);
      m.emissiveIntensity = 0.22;
    }
  }
  return m;
}

function buildModel(kind) {
  const spec = MODEL[kind];
  const { scene: root } = cloneGameAsset(spec.key);
  root.scale.multiplyScalar(spec.scale);
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const height = bounds.max.y - bounds.min.y;
  root.position.y -= bounds.min.y;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.material = Array.isArray(o.material)
      ? o.material.map((m) => recolorMaterial(m, kind))
      : recolorMaterial(o.material, kind);
  });
  return { root, height };
}

export class Tower {
  constructor(kind, x, z, scene) {
    const def = CONFIG.build.towers[kind];
    const spec = MODEL[kind];
    this.kind = kind;
    this.def = def;
    this.x = x;
    this.z = z;
    this.r = spec.radius;
    this.cooldown = 0;

    const built = buildModel(kind);
    this.mesh = built.root;
    this.height = built.height;
    this.muzzleY = Math.max(1.8, this.height * 0.82);
    this.coreLight = new THREE.PointLight(spec.light, kind === 'frost' ? 1.25 : kind === 'fire' ? 1.1 : kind === 'bolt' ? 1.15 : 0.7, kind === 'frost' ? 8 : kind === 'fire' ? 7 : kind === 'bolt' ? 8 : 6, 2);
    this.coreLight.position.set(0, this.height * 0.82, 0);
    this.mesh.add(this.coreLight);
    this.mesh.position.set(x, 0, z);
    scene.add(this.mesh);
  }

  update(dt, now, battle) {
    this.cooldown -= dt;
    this.coreLight.intensity = (this.kind === 'frost' ? 1.25 : this.kind === 'fire' ? 1.1 : this.kind === 'bolt' ? 1.15 : 0.7) * (0.86 + Math.sin(now * 2.2) * 0.14);

    const head = this.mesh.getObjectByName('Rotating_Artifact_Head');
    if (head) head.rotation.y += dt * 1.5;

    if (this.kind === 'rapid') {
      if (this.cooldown <= 0) {
        const target = this._acquire(battle);
        if (target) {
          this.cooldown = this.def.interval;
          battle.spawnProjectile(this, target);
          if (head) head.scale.setScalar(1.18);
          this.coreLight.intensity *= 1.8;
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
        if (any) {
          this.cooldown = this.def.interval;
          battle.spawnPulse(this);
          this.coreLight.intensity *= 2.0;
          if (head) head.scale.setScalar(1.2);
        }
      }
    } else if (this.kind === 'fire') {
      if (this.cooldown <= 0) {
        let any = false;
        for (const e of battle.enemies) {
          if (e.dead) continue;
          const d = Math.hypot(e.mesh.position.x - this.x, e.mesh.position.z - this.z);
          if (d <= this.def.range) {
            e.applyBurn(this.def.burnDps, this.def.burnDuration, now);
            e.hit(this.def.damage) && battle.onEnemyKilled(e);
            any = true;
          }
        }
        if (any) {
          this.cooldown = this.def.interval;
          battle.spawnPulse(this);
          this.coreLight.intensity *= 2.2;
          if (head) head.scale.setScalar(1.2);
        }
      }
    } else if (this.kind === 'bolt') {
      if (this.cooldown <= 0) {
        const first = this._acquire(battle);
        if (first) {
          this.cooldown = this.def.interval;
          // 闪电链：命中首个目标后向附近敌人逐个弹跳，伤害按比例衰减
          const chain = [first];
          let from = first;
          let dmg = this.def.damage;
          first.hit(dmg) && battle.onEnemyKilled(first);
          for (let i = 0; i < this.def.chainCount; i++) {
            dmg = Math.max(1, Math.round(dmg * this.def.chainFalloff));
            let next = null, nd = Infinity;
            for (const e of battle.enemies) {
              if (e.dead || chain.includes(e)) continue;
              const d = Math.hypot(e.mesh.position.x - from.mesh.position.x, e.mesh.position.z - from.mesh.position.z);
              if (d <= this.def.chainRange && d < nd) { nd = d; next = e; }
            }
            if (!next) break;
            chain.push(next);
            next.hit(dmg) && battle.onEnemyKilled(next);
            from = next;
          }
          const mz = new THREE.Vector3(this.x, this.muzzleY, this.z);
          let prev = mz;
          for (const e of chain) {
            const p = new THREE.Vector3(e.mesh.position.x, e.hitY, e.mesh.position.z);
            battle.effects.tracer(prev, p, this.def.color);
            prev = p;
          }
          this.coreLight.intensity *= 2.4;
          if (head) head.scale.setScalar(1.2);
        }
      }
    }
    if (head) head.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 8));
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

  dispose(scene) {
    scene.remove(this.mesh);
    this.mesh.traverse((o) => {
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
  }
}
