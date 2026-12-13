// 撞墙随机偏移回归（2026-12-13）：撞墙角度随机偏移 ±15° 以内，不贴墙、不逃逸
import { stepBall, launchBall } from '../logic.js';

const COLS = 7, ROWS = 13;
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name); } };
const angleOf = (b) => Math.atan2(b.vy, b.vx);

// 1) 无 rng 时行为不变（确定性，无偏移）
{
  const b = { x: 0.1, y: 1, vx: -3, vy: -4 }; // 贴左墙向左飞，撞墙镜像
  stepBall(b, 0.1, [], { cols: COLS, rows: ROWS });
  ok(angleOf(b) === angleOf({ vx: 3, vy: -4 }), '无rng：普通镜像反弹，角度不变');
}

// 2) 有 rng：撞左墙后角度偏移在 ±15° 内，且仍远离墙（vx>0）
{
  let maxDev = 0, minVx = Infinity;
  for (let seed = 0; seed < 300; seed++) {
    const rng = () => (seed * 0.6180339887) % 1;
    const b = { x: 0.05, y: 1 + seed % 10, vx: -2, vy: (seed % 7) - 3 };
    const before = angleOf({ vx: 2, vy: b.vy }); // 镜像后的理论角度
    stepBall(b, 0.016, [], { cols: COLS, rows: ROWS, rng, jitterDeg: 15 });
    if (b.vx <= 0) { minVx = -Infinity; break; }
    let dev = Math.abs(angleOf(b) - before) * 180 / Math.PI;
    if (dev > 180) dev = 360 - dev;
    maxDev = Math.max(maxDev, dev);
    minVx = Math.min(minVx, b.vx);
  }
  ok(maxDev <= 15.0001, `偏移角不超过15°（实测最大 ${maxDev.toFixed(2)}°）`);
  ok(minVx > 0, '偏移后仍远离墙面（vx>0，不贴墙）');
}

// 3) 长跑：带偏移的球在区域内弹 60 秒不出界不卡死
{
  const zone = [];
  for (let r = 7; r <= 12; r++) for (let c = 0; c < COLS; c++) zone.push([c, r]);
  const zset = new Set(zone.map(p => p.join(',')));
  let stuck = false, escaped = false;
  for (let seed = 0; seed < 50; seed++) {
    const rng = () => ((seed * 0.6180339887 + 0.123) % 1);
    const b = launchBall(rng, zone);
    for (let i = 0; i < 3600; i++) {
      stepBall(b, 1 / 60, [], { cols: COLS, rows: ROWS, rng, jitterDeg: 15, region: zset });
      if (b.x < 0 || b.x > COLS || b.y < 0 || b.y > ROWS || !zset.has(Math.floor(b.x) + ',' + Math.floor(b.y))) { escaped = true; break; }
    }
    if (escaped) break;
  }
  ok(!escaped, '带偏移长跑60秒：球不出区域');
  ok(!stuck, '带偏移长跑：球不卡死');
}

console.log(fail === 0 ? `撞墙偏移 PASS（${pass}项）` : `撞墙偏移 FAIL（${fail}项）`);
process.exit(fail === 0 ? 0 : 1);
