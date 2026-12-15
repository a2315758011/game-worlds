// 万人围城 · 程序化精灵图集 + 地面离屏纹理
// 启动时一次性绘制进 512×512 图集（64px 格），主循环零绘制调用。

export const ATLAS_SIZE = 512, CELL_PX = 64;

// 画一个小人形（俯视）：身体圆 + 头 + 双肩，带描边
function drawHumanoid(g, cx, cy, bodyColor, outline, scale = 1, gun = false, gunColor = '#cfd8ff') {
  g.save(); g.translate(cx, cy); g.scale(scale, scale);
  g.lineWidth = 2.5; g.strokeStyle = outline;
  if (gun) {
    g.save(); g.rotate(Math.PI / 4);
    g.fillStyle = gunColor; g.strokeStyle = outline;
    g.beginPath(); g.roundRect(2, -14, 20, 6, 2); g.fill(); g.stroke();
    g.restore();
  }
  // 双肩
  g.fillStyle = bodyColor;
  g.beginPath(); g.arc(-9, 4, 6, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.arc(9, 4, 6, 0, 7); g.fill(); g.stroke();
  // 身体
  g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill(); g.stroke();
  // 头
  g.fillStyle = shade(bodyColor, 1.25);
  g.beginPath(); g.arc(0, -3, 6.5, 0, 7); g.fill(); g.stroke();
  g.restore();
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * k) | 0;
  const gg = Math.min(255, ((n >> 8) & 255) * k) | 0;
  const b = Math.min(255, (n & 255) * k) | 0;
  return `rgb(${r},${gg},${b})`;
}

function glow(g, cx, cy, r, color, inner) {
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  gr.addColorStop(0, inner); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
}

export function makeAtlas() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = ATLAS_SIZE;
  const g = cv.getContext('2d');
  const cells = {};
  const put = (name, col, row, fn) => {
    const cx = col * CELL_PX + CELL_PX / 2, cy = row * CELL_PX + CELL_PX / 2;
    fn(cx, cy);
    cells[name] = [col * CELL_PX / ATLAS_SIZE, row * CELL_PX / ATLAS_SIZE,
                   (col + 1) * CELL_PX / ATLAS_SIZE, (row + 1) * CELL_PX / ATLAS_SIZE];
  };

  // 玩家：青色士兵带枪
  put('player', 0, 0, (cx, cy) => drawHumanoid(g, cx, cy, '#37d3c8', '#0a2a28', 1.15, true));
  // 敌人4种
  put('grunt', 1, 0, (cx, cy) => drawHumanoid(g, cx, cy, '#b8483f', '#2a0a08', 1.0));
  put('runner', 2, 0, (cx, cy) => drawHumanoid(g, cx, cy, '#e08a2e', '#2a1806', 0.85));
  put('tank', 3, 0, (cx, cy) => drawHumanoid(g, cx, cy, '#7a4fb3', '#160a26', 1.5));
  put('spitter', 4, 0, (cx, cy) => {
    drawHumanoid(g, cx, cy, '#4f9e3e', '#0a2206', 1.0);
    g.fillStyle = '#c8ffb0'; g.beginPath(); g.arc(cx, cy - 6, 3, 0, 7); g.fill();
  });
  // Boss：大号红紫
  put('boss', 5, 0, (cx, cy) => {
    glow(g, cx, cy, 30, '#ff3b5c', '#ff3b5c55');
    drawHumanoid(g, cx, cy, '#d13a56', '#28060e', 1.9);
    g.strokeStyle = '#ffd23b'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, 26, 0, 7); g.stroke();
  });
  // 子弹
  put('bullet_p', 6, 0, (cx, cy) => {
    glow(g, cx, cy, 14, '#ffe66b', '#fff9d0');
    g.fillStyle = '#fff3b0'; g.beginPath(); g.ellipse(cx, cy, 9, 4, 0, 0, 7); g.fill();
  });
  put('bullet_e', 7, 0, (cx, cy) => {
    glow(g, cx, cy, 12, '#ff6b6b', '#ffb0b0');
    g.fillStyle = '#ffb0b0'; g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.fill();
  });
  // 经验珠（青钻）、回血（红心）、炸弹
  put('gem', 0, 1, (cx, cy) => {
    g.fillStyle = '#4be0d2'; g.strokeStyle = '#0a4a44'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy - 9); g.lineTo(cx + 7, cy); g.lineTo(cx, cy + 9); g.lineTo(cx - 7, cy);
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#c8fff8'; g.beginPath(); g.moveTo(cx, cy - 5); g.lineTo(cx + 3, cy - 1); g.lineTo(cx, cy + 2); g.lineTo(cx - 3, cy - 1); g.closePath(); g.fill();
  });
  put('heart', 1, 1, (cx, cy) => {
    g.fillStyle = '#ff5d7a'; g.strokeStyle = '#4a0a18'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx, cy + 8);
    g.bezierCurveTo(cx - 12, cy - 2, cx - 6, cy - 12, cx, cy - 4);
    g.bezierCurveTo(cx + 6, cy - 12, cx + 12, cy - 2, cx, cy + 8);
    g.closePath(); g.fill(); g.stroke();
  });
  put('bomb', 2, 1, (cx, cy) => {
    g.fillStyle = '#2e3440'; g.strokeStyle = '#0a0c10'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy + 2, 10, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = '#ffb347'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx + 3, cy - 7); g.quadraticCurveTo(cx + 9, cy - 12, cx + 6, cy - 16); g.stroke();
    glow(g, cx + 6, cy - 16, 6, '#ffb347', '#fff0c0');
  });
  // 环形刃
  put('blade', 3, 1, (cx, cy) => {
    g.translate(cx, cy); g.rotate(Math.PI / 4);
    g.fillStyle = '#cfd8ff'; g.strokeStyle = '#2a3350'; g.lineWidth = 2;
    for (let k = 0; k < 4; k++) {
      g.rotate(Math.PI / 2);
      g.beginPath(); g.moveTo(0, -4); g.quadraticCurveTo(14, -8, 18, 0); g.quadraticCurveTo(14, 8, 0, 4); g.closePath();
      g.fill(); g.stroke();
    }
    g.fillStyle = '#5a6a9a'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); g.stroke();
  });
  // 粒子（软圆）
  put('particle', 4, 1, (cx, cy) => {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 14);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 14, 0, 7); g.fill();
  });
  // 暗斑（贴地阴影，预烘焙，避免实时阴影）
  put('shadow', 5, 1, (cx, cy) => {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 24);
    gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 24, 0, 7); g.fill();
  });

  return { canvas: cv, cells };
}

// 地面：256 可平铺暗色石板地
export function makeGroundTile() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#141a22'; g.fillRect(0, 0, S, S);
  // 石板格
  const tileN = 4, ts = S / tileN;
  for (let y = 0; y < tileN; y++) for (let x = 0; x < tileN; x++) {
    const v = 0.92 + ((x * 7 + y * 13) % 5) * 0.03;
    g.fillStyle = shade('#1b2330', v);
    g.fillRect(x * ts + 1, y * ts + 1, ts - 2, ts - 2);
  }
  // 噪点与裂缝
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(255,255,255,${0.015 + Math.random() * 0.02})`;
    g.fillRect(Math.random() * S, Math.random() * S, 2, 2);
  }
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    let x = Math.random() * S, y = Math.random() * S;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 40; y += (Math.random() - 0.5) * 40; g.lineTo(x, y); }
    g.stroke();
  }
  return cv;
}
