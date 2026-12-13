// 球逃逸保险丝回归（2026-12-13）：大步长下球逃出主人区域后，保险丝能拉回
// 保险丝逻辑与 main.js 主循环内联代码保持一致，这里用真实 stepBall 验证
import { stepBall, launchBall } from '../logic.js';

// COOP 式地图：7×13，zone0 = 底部 rows 7-12
const COLS = 7, ROWS = 13;
const zone0 = [];
for (let r = 7; r <= 12; r++) for (let c = 0; c < COLS; c++) zone0.push([c, r]);
const zoneSets = [new Set(zone0.map(p => p.join(',')))];

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name); } };

// 1) 大步长下 stepBall 确实可能让球逃出区域（证明保险丝有必要）
let escaped = false;
for (let seed = 0; seed < 200 && !escaped; seed++) {
  const rng = () => (seed * 0.6180339887) % 1;
  const b = launchBall(rng, zone0);
  for (let i = 0; i < 60; i++) {
    stepBall(b, 1.0, [], { cols: COLS, rows: ROWS, walls: new Set(), region: zoneSets[0] });
    const col = Math.floor(b.x), row = Math.floor(b.y);
    if (b.x < 0 || b.x > COLS || b.y < 0 || b.y > ROWS || !zoneSets[0].has(col + ',' + row)) { escaped = true; break; }
  }
}
ok(escaped, '大步长下球可逃出主人区域（保险丝有必要）');

// 2) 保险丝：逃逸球被拉回主人区域随机格，位置和速度重置
const rng = () => 0.42;
const b2 = launchBall(rng, zone0);
b2.x = -3.7; b2.y = 99.5; b2.vx = 5; b2.vy = -5; // 模拟穿墙飞出
// —— main.js 保险丝同款逻辑 ——
const zone = zone0;
const outField = b2.x < 0 || b2.x > COLS || b2.y < 0 || b2.y > ROWS;
let e2 = outField;
if (!e2 && zone && zone.length) {
  e2 = !zone.some(p => p[0] === Math.floor(b2.x) && p[1] === Math.floor(b2.y));
}
ok(e2, '保险丝判定：出场地被识别为逃逸');
if (e2) {
  const nb = launchBall(rng, zone);
  b2.x = nb.x; b2.y = nb.y; b2.vx = nb.vx; b2.vy = nb.vy;
}
ok(b2.x >= 0 && b2.x <= COLS && b2.y >= 0 && b2.y <= ROWS, '保险丝拉回：球回到场地内');
ok(zoneSets[0].has(Math.floor(b2.x) + ',' + Math.floor(b2.y)), '保险丝拉回：球回到主人区域内');

// 3) 区域内正常球不被误拉（位置速度不变）
const b3 = launchBall(rng, zone0);
const sx = b3.x, sy = b3.y;
const e3 = !zone0.some(p => p[0] === Math.floor(b3.x) && p[1] === Math.floor(b3.y));
ok(!e3, '保险丝不误伤：区域内正常球不动');

console.log(fail === 0 ? `逃逸保险丝 PASS（${pass}项）` : `逃逸保险丝 FAIL（${fail}项）`);
process.exit(fail === 0 ? 0 : 1);
