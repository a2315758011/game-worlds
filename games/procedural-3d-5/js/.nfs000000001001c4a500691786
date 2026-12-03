// 游戏5 世界：地形、资源节点、采集与再生（模块A）
import { addItem } from './core.js';

export const WORLD_SIZE = 200;
export const RESPAWN_SEC = 60;

export const RES_TYPES = {
  tree:  { yields: 'wood',  hits: 3, name: '树' },
  rock:  { yields: 'stone', hits: 4, name: '石头' },
  grass: { yields: 'fiber', hits: 1, name: '纤维草' },
  berry: { yields: 'berry', hits: 2, name: '浆果丛' },
};
const COUNTS = { tree: 30, rock: 20, grass: 20, berry: 12 };

// 确定性伪随机（种子固定，地形与资源分布每次一致）
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 地形高度：出生点半径25内渐平
export function heightAt(x, z) {
  const flat = Math.min(1, Math.hypot(x, z) / 25);
  return (Math.sin(x * 0.07) * Math.cos(z * 0.06) * 3 + Math.sin(x * 0.021 + z * 0.017) * 5) * flat;
}

let nodes = [];
let rng = null;

function makeMesh(THREE, type, x, z) {
  const y = heightAt(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const mat = c => new THREE.MeshLambertMaterial({ color: c });
  const M = THREE.Mesh;
  if (type === 'tree') {
    const trunk = new M(new THREE.CylinderGeometry(0.25, 0.35, 2.4), mat(0x8a5a2b));
    trunk.position.y = 1.2;
    const top = new M(new THREE.ConeGeometry(1.4, 2.6), mat(0x4a9c3a));
    top.position.y = 3.4;
    g.add(trunk); g.add(top);
  } else if (type === 'rock') {
    const r = new M(new THREE.BoxGeometry(1.4, 1.1, 1.3), mat(0x8d9aa5));
    r.position.y = 0.55; r.rotation.y = 0.4;
    g.add(r);
  } else if (type === 'grass') {
    const b = new M(new THREE.BoxGeometry(0.7, 0.6, 0.7), mat(0x9fc74e));
    b.position.y = 0.3;
    g.add(b);
  } else { // berry
    const b = new M(new THREE.SphereGeometry(0.6), mat(0x6a4a8a));
    b.position.y = 0.6;
    g.add(b);
  }
  return g;
}

export function initWorld(ctx) {
  const { THREE, scene } = ctx;
  rng = mulberry32(20261203);
  nodes = [];

  // 地形：200×200 平面，顶点按 heightAt 起伏（桩环境无 attributes，自动跳过）
  const seg = 80;
  const terrain = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg),
    new THREE.MeshLambertMaterial({ color: 0x7fb069 }));
  terrain.rotation.x = -Math.PI / 2;
  if (terrain.geometry.attributes) {
    const pos = terrain.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i), wz = -pos.getY(i); // 旋转前局部坐标
      pos.setZ(i, heightAt(wx, wz));
    }
    pos.needsUpdate = true;
  }
  scene.add(terrain);

  // 资源节点：避开出生点半径6，彼此间距≥3
  const placed = [];
  for (const [type, count] of Object.entries(COUNTS)) {
    for (let i = 0; i < count; i++) {
      let x, z, ok = false;
      for (let tries = 0; tries < 40 && !ok; tries++) {
        x = (rng() - 0.5) * (WORLD_SIZE - 10);
        z = (rng() - 0.5) * (WORLD_SIZE - 10);
        ok = Math.hypot(x, z) > 6 && placed.every(p => Math.hypot(p[0] - x, p[1] - z) > 3);
      }
      placed.push([x, z]);
      const mesh = makeMesh(THREE, type, x, z);
      scene.add(mesh);
      nodes.push({ x, z, type, remaining: RES_TYPES[type].hits, active: true, respawnT: 0, mesh });
    }
  }
}

export function getNodes() { return nodes; }

// 采集：扣次数、掉落1个产物；返回产物id或null
export function harvestNode(node, inv, dmg = 1) {
  if (!node || !node.active) return null;
  node.remaining -= dmg;
  const t = RES_TYPES[node.type];
  addItem(inv, t.yields, 1);
  if (node.remaining <= 0) {
    node.active = false;
    node.respawnT = RESPAWN_SEC;
    if (node.mesh) node.mesh.visible = false;
  }
  return t.yields;
}

export function getNearestResource(pos, maxDist, type = null) {
  let best = null, bestD = maxDist;
  for (const n of nodes) {
    if (!n.active || (type && n.type !== type)) continue;
    const d = Math.hypot(n.x - pos.x, n.z - pos.z);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

export function updateWorld(dt) {
  for (const n of nodes) {
    if (n.active) continue;
    n.respawnT -= dt;
    if (n.respawnT <= 0) {
      n.active = true;
      n.remaining = RES_TYPES[n.type].hits;
      if (n.mesh) n.mesh.visible = true;
    }
  }
}

// ---- 存档通道 ----
export function getWorldData() {
  return { nodes: nodes.map(n => ({ x: n.x, z: n.z, type: n.type, remaining: n.remaining, active: n.active, respawnT: n.respawnT })) };
}

export function applyWorldData(raw) {
  if (!raw || !Array.isArray(raw.nodes)) return;
  for (let i = 0; i < nodes.length && i < raw.nodes.length; i++) {
    const s = raw.nodes[i], n = nodes[i];
    if (s.type !== n.type) continue;
    n.remaining = Number.isFinite(s.remaining) ? s.remaining : n.remaining;
    n.active = !!s.active;
    n.respawnT = Number.isFinite(s.respawnT) ? s.respawnT : 0;
    if (n.mesh) n.mesh.visible = n.active;
  }
}
