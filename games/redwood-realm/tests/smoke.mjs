// 红杉秘境 - 逻辑冒烟测试（node tests/smoke.mjs）
import { computeMove, moveAxes, terrainHeight, isInLake, WATER_LEVEL, LAKE, orbSpots, mulberry32, ORB_COUNT } from '../core.js';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}`); }
}

console.log('— 方向映射（A 左 D 右，不许反）—');
// yaw=0 面朝 -z：左边是 -x，右边是 +x
for (const yaw of [0, 0.7, Math.PI / 2, 2.3, Math.PI, -1.1]) {
  const { forward, right } = moveAxes(yaw);
  // right 必须等于 forward × up（右手系验证）
  const cross = { x: forward.z * 0 - (-0) , z: 0 }; // 展开计算：forward×(0,1,0) = (fz*0? ) 见下
  // forward=(fx,0,fz), up=(0,1,0): f×u = (0*0 - fz*1, fz*0 - fx*0, fx*1 - 0*0) = (-fz, 0, fx)
  ok(Math.abs(right.x - (-forward.z)) < 1e-9 && Math.abs(right.z - forward.x) < 1e-9, `yaw=${yaw}: right = forward×up`);
  const dKey = computeMove({ r: 1 }, yaw);
  const aKey = computeMove({ l: 1 }, yaw);
  ok(Math.abs(dKey.x - right.x) < 1e-9 && Math.abs(dKey.z - right.z) < 1e-9, `yaw=${yaw}: D 沿 right 方向`);
  ok(Math.abs(aKey.x + right.x) < 1e-9 && Math.abs(aKey.z + right.z) < 1e-9, `yaw=${yaw}: A 沿 left 方向`);
  ok(Math.abs(dKey.x - (-aKey.x)) < 1e-12 && Math.abs(dKey.z - (-aKey.z)) < 1e-12, `yaw=${yaw}: A/D 严格相反`);
}
// 具体方向感：yaw=0 时 D 应 +x，A 应 -x
ok(computeMove({ r: 1 }, 0).x > 0, 'yaw=0 按 D 向 +x（右）');
ok(computeMove({ l: 1 }, 0).x < 0, 'yaw=0 按 A 向 -x（左）');
// W 沿 forward，S 相反
ok(computeMove({ f: 1 }, 0).z < 0, 'yaw=0 按 W 向 -z（前）');
ok(computeMove({ b: 1 }, 0).z > 0, 'yaw=0 按 S 向 +z（后）');
// 归一化与斜向
const diag = computeMove({ f: 1, r: 1 }, 0);
ok(Math.abs(Math.hypot(diag.x, diag.z) - 1) < 1e-9, '斜向移动归一化');
const none = computeMove({}, 1.3);
ok(!none.moving && none.x === 0 && none.z === 0, '无输入时静止');

console.log('— 地形与湖泊 —');
ok(terrainHeight(LAKE.x, LAKE.z) < WATER_LEVEL, '湖心低于水面');
ok(terrainHeight(0, 0) > WATER_LEVEL, '出生区域在水面之上');
ok(!isInLake(0, 0), '原点不在湖里');
ok(isInLake(LAKE.x, LAKE.z), '湖心判定在湖里');

console.log('— 光萤点位 —');
{
  const spots = orbSpots(mulberry32(42));
  ok(spots.length === ORB_COUNT, `能布满 ${ORB_COUNT} 枚光萤（实际 ${spots.length}）`);
  ok(spots.every(s => !isInLake(s.x, s.z, 1)), '光萤不落在水里');
  ok(spots.every(s => Math.hypot(s.x, s.z) <= 100), '光萤都在世界范围内');
  let minD = Infinity;
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
    minD = Math.min(minD, Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z));
  }
  ok(minD >= 18 - 1e-6, `光萤间距 ≥18m（实际最小 ${minD.toFixed(1)}m）`);
}

console.log('— 文件与登记 —');
for (const f of ['index.html', 'main.js', 'core.js', 'three.module.min.js', 'three.core.min.js']) {
  ok(existsSync(join(dir, '..', f)), `存在 ${f}`);
}
const html = readFileSync(join(dir, '..', 'index.html'), 'utf8');
ok(html.includes('./main.js'), 'index.html 引用 main.js');
const worlds = JSON.parse(readFileSync(join(dir, '..', '..', '..', 'worlds.json'), 'utf8'));
const entry = worlds.worlds.find(w => w.id === 'redwood-realm');
ok(!!entry, 'worlds.json 已登记 redwood-realm');
if (entry) ok(entry.url === 'games/redwood-realm/index.html', `url 指向真实路径（${entry.url}）`);
const mainSrc = readFileSync(join(dir, '..', 'main.js'), 'utf8');
ok(mainSrc.includes("KeyA: 'l'") && mainSrc.includes("KeyD: 'r'"), '键位：A→左移，D→右移');

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
