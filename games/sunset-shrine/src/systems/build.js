// 自由建造系统：幽灵预览、占地校验、通路阻挡校验（网格 BFS）
import * as THREE from 'three';
import { CONFIG } from '../data/config.js';

const _ray = new THREE.Raycaster();
const _ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();

export class BuildSystem {
  constructor(scene, battle, onChange) {
    this.scene = scene;
    this.battle = battle;
    this.onChange = onChange;         // 建造栏 UI 刷新
    this.enabled = false;
    this.kind = 'rapid';
    this.ghost = null;
    this.valid = false;
    this.ghostPos = new THREE.Vector3();
  }

  toggle(kind) {
    if (kind && kind !== this.kind) { this.kind = kind; this._makeGhost(); this.onChange(this); return; }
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
    const color = CONFIG.build.towers[this.kind].color;
    this.ghost = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.0, 1.25, 0.5, 8),
      new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.45 })
    );
    base.position.y = 0.25;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.3, 1.45, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
    this.ghost.add(base); this.ghost.add(ring);
    this.ghost.visible = false;
    this.scene.add(this.ghost);
  }

  _removeGhost() {
    if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; }
  }

  // 准星对地面落点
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
    if (this.valid !== wasValid) this.onChange(this);   // 有效性变化时刷新建造栏文案
    const c = this.valid ? 0x7aff8a : 0xff5a3a;
    this.ghost.traverse((o) => { if (o.material) o.material.color.setHex(c); });
  }

  // 占地校验：边界 / 核心 / 浑天仪 / 刷怪点 / 其他塔 / 玩家自身
  check(kind, x, z) {
    const B = CONFIG.build;
    if (Math.abs(x) > CONFIG.player.bounds.x - 1 || Math.abs(z) > CONFIG.player.bounds.z - 1) return false;
    if (Math.hypot(x - CONFIG.core.pos[0], z - CONFIG.core.pos[2]) < B.minCoreDist) return false;
    if (Math.hypot(x, z) < B.minOrreryDist) return false;
    for (const s of CONFIG.spawns) if (Math.hypot(x - s[0], z - s[1]) < B.minSpawnDist) return false;
    for (const t of this.battle.towers) if (Math.hypot(x - t.x, z - t.z) < B.towerRadius * 2) return false;
    const pl = this.battle.playerPos;
    if (pl && Math.hypot(x - pl.x, z - pl.z) < B.towerRadius + 0.6) return false;
    return this.pathOk(x, z);
  }

  // 通路校验：以大门前为汇点，网格 BFS；刷怪点与玩家所在格必须仍可达
  pathOk(newTowerX, newTowerZ) {
    const B = CONFIG.build, cell = B.pathCell;
    const nx = Math.ceil((CONFIG.player.bounds.x * 2) / cell);
    const nz = Math.ceil((CONFIG.player.bounds.z * 2) / cell);
    const idx = (cx, cz) => cz * nx + cx;
    const blocked = new Uint8Array(nx * nz);
    const enemyR = 0.9;   // 预留敌人通过半径
    const markCircle = (x, z, r) => {
      const cx0 = Math.floor((x - r) / cell + nx / 2), cx1 = Math.ceil((x + r) / cell + nx / 2);
      const cz0 = Math.floor((z - r) / cell + nz / 2), cz1 = Math.ceil((z + r) / cell + nz / 2);
      for (let cz = Math.max(0, cz0); cz <= Math.min(nz - 1, cz1); cz++)
        for (let cx = Math.max(0, cx0); cx <= Math.min(nx - 1, cx1); cx++) {
          const wx = (cx - nx / 2) * cell, wz = (cz - nz / 2) * cell;
          if (Math.hypot(wx - x, wz - z) < r) blocked[idx(cx, cz)] = 1;
        }
    };
    markCircle(0, 0, CONFIG.orrery.radius + enemyR);                          // 浑天仪
    for (let z = CONFIG.door.zFar; z <= CONFIG.door.zNear; z += cell)         // 大门挡墙
      for (let x = -CONFIG.door.halfWidth; x <= CONFIG.door.halfWidth; x += cell) markCircle(x, z, cell * 0.6);
    for (const t of this.battle.towers) markCircle(t.x, t.z, t.r + enemyR);
    markCircle(newTowerX, newTowerZ, CONFIG.build.towerRadius + enemyR);      // 待放塔

    const toCell = (x, z) => [Math.round(x / cell + nx / 2), Math.round(z / cell + nz / 2)];
    const [sx, sz] = toCell(B.doorFront[0], B.doorFront[1]);
    if (blocked[idx(sx, sz)]) return false;
    // BFS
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
