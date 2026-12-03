// build.js — 建筑放置：预览/旋转/放置/拆除，消耗物品（清单3）
import { ITEMS, takeItem } from './core.js';

const BUILDABLES = ['wall', 'floor', 'campfire']; // 可放置物品
const GRID = 2; // 2米网格
const snap = v => Math.round(v / GRID) * GRID;
export const RECIPES_COST = { wall: { wood: 2 }, floor: { wood: 1, fiber: 1 }, campfire: { wood: 5, stone: 3 } };

// 纯逻辑：放置（返回 null=成功，否则失败原因）；mesh 可为 null（测试注入）
export function placeBuilding(state, buildings, id, x, z, rotY, mesh = null) {
  const cost = RECIPES_COST[id];
  if (!cost) return '不能放这个';
  if (!Object.entries(cost).every(([iid, n]) => (state.inv[iid] || 0) >= n)) return '材料不够';
  for (const [iid, n] of Object.entries(cost)) takeItem(state.inv, iid, n);
  buildings.push({ id, x: snap(x), z: snap(z), rotY, mesh });
  return null;
}
// 纯逻辑：拆除（返还一半材料，返回被拆对象或 null）
export function removeBuilding(state, buildings, idx) {
  const b = buildings[idx];
  if (!b) return null;
  for (const [id, n] of Object.entries(RECIPES_COST[b.id] || {})) if (n >= 1) state.inv[id] = (state.inv[id] || 0) + Math.floor(n / 2);
  buildings.splice(idx, 1);
  return b;
}

export function initBuild(ctx) {
  if (ctx._build) return;
  ctx._build = true;
  const { THREE, scene, camera, state } = ctx;
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let mode = null;        // 当前要放的物品id
  let removing = false;
  let rotY = 0;
  let ghost = null;
  const placed = [];      // {id, x, z, rotY, mesh}
  ctx.buildings = placed;
  ctx.getCampfires = () => placed.filter(b => b.id === 'campfire').map(b => ({ x: b.x, z: b.z }));

  const ghostGeo = {
    wall: () => new THREE.BoxGeometry(GRID, 2.5, 0.3),
    floor: () => new THREE.BoxGeometry(GRID, 0.2, GRID),
    campfire: () => new THREE.CylinderGeometry(0.6, 0.8, 0.5, 8),
  };

  function setMode(id) {
    mode = id; removing = false;
    if (ghost) { scene.remove(ghost); ghost = null; }
    if (id && ghostGeo[id]) {
      ghost = new THREE.Mesh(ghostGeo[id](), new THREE.MeshBasicMaterial({ color: 0x79d887, transparent: true, opacity: 0.5 }));
      ghost.visible = false; scene.add(ghost);
    }
  }
  ctx.setBuildMode = setMode;
  ctx.getBuildMode = () => mode;

  function pointerPos(e) {
    const t = e.touches ? e.touches[0] : e;
    return { x: (t.clientX / innerWidth) * 2 - 1, y: -(t.clientY / innerHeight) * 2 + 1 };
  }
  function pickBuilding(p) {
    raycaster.setFromCamera(p, camera);
    const hits = raycaster.intersectObjects(placed.map(b => b.mesh));
    return hits.length ? placed.find(b => b.mesh === hits[0].object || b.mesh.children.includes(hits[0].object)) : null;
  }

  function onMove(e) {
    if (!ghost || !mode) return;
    raycaster.setFromCamera(pointerPos(e), camera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      ghost.position.set(snap(hit.x), ghostGeo[mode]() ? (mode === 'wall' ? 1.25 : 0.1) : 0, snap(hit.z));
      ghost.rotation.y = rotY;
      ghost.visible = true;
    }
  }
  function onKey(e) {
    if (e.key === 'r' || e.key === 'R') rotY += Math.PI / 2;
    if (e.key === 'Escape') setMode(null);
  }
  function onTap(e) {
    if (!ctx.state) return;
    const p = pointerPos(e);
    if (removing) {
      const b = pickBuilding(p);
      if (b) {
        const idx = placed.indexOf(b);
        removeBuilding(state, placed, idx);
        scene.remove(b.mesh);
        ctx.toast(`拆除了${ITEMS[b.id].name}，返还一半材料`);
        ctx.onChange();
      }
      return;
    }
    if (!mode || !ghost || !ghost.visible) return;
    const err = placeBuilding(state, placed, mode, ghost.position.x, ghost.position.z, rotY);
    if (err) { ctx.toast(err); return; }
    const mesh = new THREE.Mesh(ghostGeo[mode](), new THREE.MeshLambertMaterial({ color: mode === 'campfire' ? 0xd97b4a : 0xb98d5e }));
    mesh.position.copy(ghost.position); mesh.rotation.y = rotY;
    const entry = placed[placed.length - 1];
    entry.mesh = mesh;
    scene.add(mesh);
    ctx.toast(`放下了${ITEMS[mode].name}`);
    ctx.onChange();
    if ((state.inv[mode] || 0) <= 0) setMode(null);
  }

  window.addEventListener('pointermove', onMove);
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', e => { if (e.target === ctx.renderer.domElement) onTap(e); });
}

// 存档通道
export function getBuildData(ctx) {
  return { placed: (ctx.buildings || []).map(b => ({ id: b.id, x: b.x, z: b.z, rotY: b.rotY })) };
}
export function applyBuildData(ctx, raw) {
  if (!ctx._build || !raw || !Array.isArray(raw.placed)) return;
  const { THREE, scene } = ctx;
  const geo = { wall: () => new THREE.BoxGeometry(GRID, 2.5, 0.3), floor: () => new THREE.BoxGeometry(GRID, 0.2, GRID), campfire: () => new THREE.CylinderGeometry(0.6, 0.8, 0.5, 8) };
  for (const b of raw.placed) {
    if (!geo[b.id] || !Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
    const mesh = new THREE.Mesh(geo[b.id](), new THREE.MeshLambertMaterial({ color: b.id === 'campfire' ? 0xd97b4a : 0xb98d5e }));
    mesh.position.set(b.x, b.id === 'wall' ? 1.25 : 0.1, b.z);
    mesh.rotation.y = Number.isFinite(b.rotY) ? b.rotY : 0;
    scene.add(mesh);
    ctx.buildings.push({ id: b.id, x: b.x, z: b.z, rotY: mesh.rotation.y, mesh });
  }
}
