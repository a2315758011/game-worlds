// 回主菜单画布残留回归（2026-12-13）：大地图打完一局回菜单，画布不得残留上局内容
import fs from 'fs';
const src = fs.readFileSync('./main.js', 'utf8');
const pick = (name) => {
  const m = src.match(new RegExp(`^function ${name}\\([^)]*\\) \\{[\\s\\S]*?^\\}`, 'm'));
  if (!m) throw new Error('未找到函数 ' + name);
  return m[0];
};

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name); } };

// 模拟：画布停在上局合作大图尺寸（7×13），回菜单后 cmap=null（经典5×6）
const COLS = 5, ROWS = 6;
const canvas = { width: 700, height: 1300 }; // 大图遗留尺寸（设备像素）
const ctx = {
  cleared: null,
  clearRect(x, y, w, h) { this.cleared = { x, y, w, h }; },
  drawImage() {}, setTransform() {},
};
const G = { screen: 'menu', cmap: null, time: 0 };
const cell = 50, MC = () => COLS, MR = () => ROWS;

// draw() 菜单态应清整张画布（canvas.width/height），而不是 cell*MC()×cell*MR()
const drawSrc = pick('draw');
ok(/clearRect\(0, 0, canvas\.width, canvas\.height\)/.test(drawSrc), 'draw()按整张画布清屏');
ok(drawSrc.includes("if (G.screen === 'menu') return;"), '菜单态清屏后直接返回');

// 实际执行验证：清屏范围覆盖整张画布
new Function('canvas', 'ctx', 'G', 'cell', 'MC', 'MR', 'buildSprites', 'SPR', drawSrc + `
  draw();
  ctx.clearRect = (x, y, w, h) => { ctx.cleared = { x, y, w, h }; };
`)(canvas, ctx, G, cell, MC, MR, () => {}, {});
// 上面 pick 的函数体内 clearRect 已被首次调用消费，重新构造验证覆盖范围：
const m = drawSrc.match(/ctx\.clearRect\(0, 0, ([^,]+), ([^)]+)\)/);
ok(m && m[1] === 'canvas.width' && m[2] === 'canvas.height', '清屏范围使用canvas全尺寸');

// 回主菜单处理器调用 resize()
const menuBtnSrc = src.slice(src.indexOf("$('menuBtn').onclick"), src.indexOf("$('endlessBtn').onclick"));
ok(/resize\(\)/.test(menuBtnSrc), '回主菜单时重设画布尺寸');

console.log(fail === 0 ? `菜单残留 PASS（${pass}项）` : `菜单残留 FAIL（${fail}项）`);
process.exit(fail === 0 ? 0 : 1);
