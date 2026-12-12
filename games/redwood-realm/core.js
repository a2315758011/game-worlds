// 红杉秘境 - 纯逻辑模块（无 DOM / 无 three 依赖，node 可测）

// 可复现随机数
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 地形 ----
export const LAKE = { x: 42, z: -28, r: 20 };
export const WATER_LEVEL = -1.6;
export const WORLD_SIZE = 220; // 半径 110

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function terrainHeight(x, z) {
  let h = 0;
  h += 2.2 * Math.sin(x * 0.045) * Math.cos(z * 0.038);
  h += 1.4 * Math.sin(x * 0.11 + 1.7) * Math.sin(z * 0.09 + 0.6);
  h += 0.5 * Math.sin((x + z) * 0.21);
  h += 0.25 * Math.sin(x * 0.53 + z * 0.47);
  // 林间湖泊洼地
  const d = Math.hypot(x - LAKE.x, z - LAKE.z);
  h -= 4.2 * smoothstep(LAKE.r, LAKE.r * 0.3, d);
  return h;
}

export function isInLake(x, z, margin = 0) {
  return Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + margin;
}

// 蜿蜒土路：|x - pathX(z)| < halfWidth 即在路上
export function pathX(z) { return 8 * Math.sin(z * 0.045) - 10; }
export function isOnPath(x, z, halfWidth = 2.2) {
  return Math.abs(x - pathX(z)) < halfWidth;
}

// ---- 移动映射（关键：A 左 D 右，不许反）----
// yaw=0 时相机朝 -z；forward = (-sin yaw, 0, -cos yaw)；right = forward × up = (cos yaw, 0, -sin yaw)
export function moveAxes(yaw) {
  return {
    forward: { x: -Math.sin(yaw), z: -Math.cos(yaw) },
    right: { x: Math.cos(yaw), z: -Math.sin(yaw) },
  };
}
// input: { f, b, l, r } 取值 0/1；返回归一化位移方向
export function computeMove(input, yaw) {
  const { forward, right } = moveAxes(yaw);
  let x = 0, z = 0;
  if (input.f) { x += forward.x; z += forward.z; }
  if (input.b) { x -= forward.x; z -= forward.z; }
  if (input.r) { x += right.x; z += right.z; }   // D → 右
  if (input.l) { x -= right.x; z -= right.z; }   // A → 左
  const len = Math.hypot(x, z);
  return len > 0 ? { x: x / len, z: z / len, moving: true } : { x: 0, z: 0, moving: false };
}

// ---- 世界布置 ----
export const ORB_COUNT = 12;

export function scatterPositions(rng, count, opts = {}) {
  const pts = [];
  const minGap = opts.minGap ?? 4;
  let guard = 0;
  while (pts.length < count && guard++ < count * 60) {
    const x = (rng() * 2 - 1) * 100;
    const z = (rng() * 2 - 1) * 100;
    if (isInLake(x, z, 3)) continue;
    if (opts.avoidPath && isOnPath(x, z, 2.6)) continue;
    if (opts.minGap && pts.some(p => Math.hypot(p.x - x, p.z - z) < minGap)) continue;
    pts.push({ x, z, y: terrainHeight(x, z) });
  }
  return pts;
}

// 光萤点位：沿土路和湖边散布，保证找得到
export function orbSpots(rng) {
  const spots = [];
  let guard = 0;
  while (spots.length < ORB_COUNT && guard++ < 600) {
    let x, z;
    if (rng() < 0.5) { x = pathX(z = (rng() * 2 - 1) * 95) + (rng() * 2 - 1) * 4; }
    else { const a = rng() * Math.PI * 2, rr = LAKE.r + 4 + rng() * 14; x = LAKE.x + Math.cos(a) * rr; z = LAKE.z + Math.sin(a) * rr; }
    if (isInLake(x, z, 1)) continue;
    if (Math.hypot(x, z) > 100) continue;
    if (spots.some(p => Math.hypot(p.x - x, p.z - z) < 18)) continue;
    spots.push({ x, z, y: terrainHeight(x, z) + 1.2 });
  }
  return spots;
}
