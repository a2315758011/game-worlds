// 自由建造系统：使用真实塔模型作为幽灵预览，并校验占地与通路
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';
import { cloneGameAsset } from '../core/asset-library.js';

const _ray = new THREE.Raycaster();
const _ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();
const TOWER_MODEL = {
  rapid: { key: 'towerRapid', scale: 3.5 },
  frost: { key: 'towerFrost', scale: 1.2 },
  fire: { key: 'towerRapid', scale: 3.2 },
  bolt: { key: 'towerFrost', scale: 1.35 },
};

export class BuildSystem {
  constructor(scene, battle, onChange) {
    this.scene = scene;
    this.battle = battle;
    this.onChange = onChange;
    this.enabled = false;
    this.kind = 'rapid';
    this.ghost = null;
    this.valid = false;
    this.ghostPos = new THREE.Vector3();
  }

  toggle(kind) {
    if (kind && kind !== this.kind) { this.kind = kind; if (this.enabled) this._makeGhost(); this.onChange(this); return; }
    this.enabled = !this.enabled;
    if (this.enabled) this._makeGhost(); else this._removeGhost();
    this.onChange(this);
  }

  setEnabled(v) {
    this.enabled = v;
    if (v) this._makeGhost(); else this._removeGhost();
    this.onChange(this);
  }

  _makeGhost() {
    this._removeGhost();
    const spec = TOWER_MODEL[this.kind];
    const { scene: model } = cloneGameAsset(spec.key);
    model.scale.multiplyScalar(spec.scale);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    model.position.y -= bounds.min.y;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      const ghostMat = (m) => {
        const clone = m.clone();
        clone.transparent = true;
        clone.opacity = 0.48;
        clone.depthWrite = false;
        return clone;
      };
      o.material = Array.isArray(o.material) ? o.material.map(ghostMat) : ghostMat(o.material);
    });

    this.ghost = new THREE.Group();
    this.ghost.add(model);
    const color = CONFIG.build.towers[this.kind].color;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.68, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.055;
    this.ghost.add(ring);
    this.ghost.userData.ring = ring;
    this.ghost.visible = false;
    this.scene.add(this.ghost);
  }

  _removeGhost() {
    if (!this.ghost) return;
    this.scene.remove(this.ghost);
    this.ghost.traverse((o) => {
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
      if (o === this.ghost.userData.ring && o.geometry) o.geometry.dispose();
    });
    this.ghost = null;
  }

  aimPoint(camera) {
    _ray.setFromCamera({ x: 0, y: 0 }, camera);
    if (!_ray.ray.intersectPlane(_ground, _hit)) return null;
    const d = _hit.distanceTo(camera.position);
    if (d > CONFIG.build.modeDist) {
      _hit.sub(camera.position).normalize().multiplyScalar(CONFIG.build.modeDist).add(camera.position);
    }
    return _hit;
  }

  update(camera) {
    if (!this.enabled || !this.ghost) return;
    const p = this.aimPoint(camera);
    if (!p) { this.ghost.visible = false; this.valid = false; return; }
    this.ghostPos.set(p.x, 0, p.z);
    this.ghost.position.copy(this.ghostPos);
    this.ghost.visible = true;
    const wasValid = this.valid;
    this.valid = this.check(this.kind, p.x, p.z);
    if (this.valid !== wasValid) this.onChange(this);
    this.ghost.userData.ring.material.color.setHex(this.valid ? 0x7aff8a : 0xff5a3a);
  }

  check(kind, x, z) {
    const B = CONFIG.build;
    if (Math.abs(x) > CONFIG.player.bounds.x - 1 || Math.abs(z) > CONFIG.player.bounds.z - 1) return false;
    if (Math.hypot(x - CONFIG.core.pos[0], z - CONFIG.core.pos[2]) < B.minCoreDist) return false;
    if (Math.hypot(x, z) < B.minOrreryDist) return false;
    for (const s of CONFIG.spawns) if (Math.hypot(x - s[0], z - s[1]) < B.minSpawnDist) return false;
    for (const t of this.battle.towers) if (Math.hypot(x - t.x, z - t.z) < t.r + B.towerRadius) return false;
    const pl = this.battle.playerPos;
    if (pl && Math.hypot(x - pl.x, z - pl.z) < B.towerRadius + 0.6) return false;
    return this.pathOk(x, z);
  }

  pathOk(newTowerX, newTowerZ) {
    const B = CONFIG.build, cell = B.pathCell;
    const nx = Math.ceil((CONFIG.player.bounds.x * 2) / cell);
    const nz = Math.ceil((CONFIG.player.bounds.z * 2) / cell);
    const idx = (cx, cz) => cz * nx + cx;
    const blocked = new Uint8Array(nx * nz);
    const enemyR = 0.9;
    const markCircle = (x, z, r) => {
      const cx0 = Math.floor((x - r) / cell + nx / 2), cx1 = Math.ceil((x + r) / cell + nx / 2);
      const cz0 = Math.floor((z - r) / cell + nz / 2), cz1 = Math.ceil((z + r) / cell + nz / 2);
      for (let cz = Math.max(0, cz0); cz <= Math.min(nz - 1, cz1); cz++)
        for (let cx = Math.max(0, cx0); cx <= Math.min(nx - 1, cx1); cx++) {
          const wx = (cx - nx / 2) * cell, wz = (cz - nz / 2) * cell;
          if (Math.hypot(wx - x, wz - z) < r) blocked[idx(cx, cz)] = 1;
        }
    };
    markCircle(0, 0, CONFIG.orrery.radius + enemyR);
    for (let z = CONFIG.door.zFar; z <= CONFIG.door.zNear; z += cell)
      for (let x = -CONFIG.door.halfWidth; x <= CONFIG.door.halfWidth; x += cell) markCircle(x, z, cell * 0.6);
    for (const t of this.battle.towers) markCircle(t.x, t.z, t.r + enemyR);
    markCircle(newTowerX, newTowerZ, CONFIG.build.towerRadius + enemyR);

    const toCell = (x, z) => [Math.round(x / cell + nx / 2), Math.round(z / cell + nz / 2)];
    const [sx, sz] = toCell(B.doorFront[0], B.doorFront[1]);
    if (blocked[idx(sx, sz)]) return false;
    const seen = new Uint8Array(nx * nz);
    const q = [[sx, sz]]; seen[idx(sx, sz)] = 1;
    while (q.length) {
      const [cx, cz] = q.shift();
      for (const [dx, dz] of [[1,0], [-1,0], [0,1], [0,-1]]) {
        const ax = cx + dx, az = cz + dz;
        if (ax < 0 || az < 0 || ax >= nx || az >= nz) continue;
        const i = idx(ax, az);
        if (seen[i] || blocked[i]) continue;
        seen[i] = 1; q.push([ax, az]);
      }
    }
    const reach = (x, z) => { const [cx, cz] = toCell(x, z); return seen[idx(cx, cz)] === 1; };
    for (const s of CONFIG.spawns) if (!reach(s[0], s[1])) return false;
    const pl = this.battle.playerPos;
    if (pl && !reach(pl.x, pl.z)) return false;
    return true;
  }

  place(camera) {
    if (!this.enabled || !this.valid) return false;
    if (!this.battle.canAfford(this.kind)) return false;
    this.battle.placeTower(this.kind, this.ghostPos.x, this.ghostPos.z);
    return true;
  }
}
