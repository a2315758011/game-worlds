/* 体素花园保卫战 - 渲染与交互（three.js 体素风）
 * 画面参照：黄昏暖光下的棋盘格草坪、白栅栏、红瓦民居、右侧马路，
 * 全部模型为程序化体素拼装，无外部素材。
 */
import * as THREE from './three.module.min.js';
import * as BufferGeometryUtils from './vendor/BufferGeometryUtils.js';
import { Game, PLANTS, ZOMBIES, GRID_ROWS, GRID_COLS, LEVELS } from './core.js?v=21';

/* ================= 调色板（对照参照画面） ================= */
const C = {
  grassLight: 0x82c93e, grassDark: 0x55a032,
  dirt: 0x8a6a45, soil: 0x7a5c3a,
  fence: 0xf7f4ea,
  wall: 0xf3e6c8, wallShade: 0xe3d2ac, roof: 0xc44536, roofDark: 0xa53527,
  door: 0x8b5a2b, glass: 0xbfe3f0, porch: 0xa8845a,
  sidewalk: 0xa8a8a2, road: 0x46464c, roadLine: 0xd9c98a,
  trunk: 0x6d4c33, leaf1: 0x3e7d3a, leaf2: 0x4e8f44,
  skin: 0x9aa66e, skinDark: 0x7d8a58, shirt: 0x5a6270, pants: 0x3e4450,
  petal: 0xffd23f, petalCore: 0xff9800, stem: 0x4caf50, stemDark: 0x3d8b40,
  peaHead: 0x6abf4b, peaHeadDark: 0x3f9142, snowHead: 0x5db9e8,
  football: 0xc62828, footballDark: 0x8e1f1f,
  nut: 0xb5854f, nutDark: 0x8d6237,
  cherry: 0xe53935, chomper: 0x8e44ad, teeth: 0xffffff,
  cone: 0xff9800, bucket: 0x9ea3a8, paper: 0xe8e4d8,
  sun: 0xffe23b, sunGlow: 0xfff59f,
  mower: 0xc62828, mowerMetal: 0x8a8f94,
  sign: 0x2e7d32, pole: 0x8a8f94,
};

const TILE = 1;
const LAWN_W = GRID_COLS * TILE;   // 9
const LAWN_D = GRID_ROWS * TILE;   // 5

/* ================= 音效（程序化合成） ================= */
class SFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  tone(freq, dur, { type = 'sine', vol = 0.2, slide = 0, delay = 0 } = {}) {
    const ctx = this.ensure(); if (!ctx || !this.enabled) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  noise(dur, { vol = 0.2, freq = 1200, q = 1, delay = 0, type = 'bandpass' } = {}) {
    const ctx = this.ensure(); if (!ctx || !this.enabled) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, (dur * ctx.sampleRate) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t0);
  }
  click() { this.tone(760, 0.06, { type: 'square', vol: 0.08 }); this.tone(1140, 0.05, { type: 'square', vol: 0.05, delay: 0.03 }); }
  plant() { this.noise(0.12, { vol: 0.25, freq: 500, type: 'lowpass' }); this.tone(160, 0.15, { vol: 0.15, slide: -60 }); }
  shovel() { this.noise(0.15, { vol: 0.2, freq: 900 }); }
  collect() { this.tone(660, 0.1, { vol: 0.14 }); this.tone(990, 0.16, { vol: 0.14, delay: 0.07 }); }
  shoot(snow) { this.tone(snow ? 520 : 420, 0.08, { type: 'square', vol: 0.07, slide: -220 }); }
  hit(snow) { this.noise(0.04, { vol: 0.12, freq: snow ? 2400 : 1600 }); }
  armor() {
    // 护甲命中：金属高频叮声 + 短噪声，与血肉命中区分
    this.tone(1900, 0.07, { type: 'square', vol: 0.09, slide: -600 });
    this.noise(0.05, { vol: 0.1, freq: 3200 });
  }
  zombieDeath() {
    // 倒地呻吟：下滑锯齿声，与平时低吼区分
    this.tone(180, 0.45, { type: 'sawtooth', vol: 0.13, slide: -120 });
    this.noise(0.2, { vol: 0.08, freq: 500, type: 'lowpass', delay: 0.1 });
  }
  crush() {
    // 巨人踩扁：低频闷响 + 碎裂噪声
    this.tone(60, 0.3, { vol: 0.3, slide: -30 });
    this.noise(0.25, { vol: 0.3, freq: 300, type: 'lowpass' });
  }
  bite() {
    // 咬合三音层：低频闷响 + 中频啃咬 + 高频咬碎，音调整体随机 ±10% 防听觉疲劳
    const p = 0.9 + Math.random() * 0.2;
    this.tone(90 * p, 0.09, { vol: 0.16, slide: -40 });
    this.noise(0.07, { vol: 0.18, freq: 300 * p, type: 'lowpass' });
    this.noise(0.05, { vol: 0.08, freq: 1800 * p, delay: 0.02 });
  }
  groan() { this.tone(130, 0.5, { type: 'sawtooth', vol: 0.1, slide: -55 }); }
  explode() { this.noise(0.6, { vol: 0.5, freq: 120, type: 'lowpass' }); this.tone(70, 0.5, { vol: 0.3, slide: -40 }); }
  mower() {
    this.tone(95, 1.4, { type: 'sawtooth', vol: 0.16 });
    this.tone(72, 1.4, { type: 'square', vol: 0.1 });
    this.noise(1.2, { vol: 0.12, freq: 400, type: 'lowpass' });
  }
  wave(big) {
    this.tone(220, 0.4, { type: 'sawtooth', vol: 0.12 });
    this.tone(277, 0.4, { type: 'sawtooth', vol: 0.1, delay: 0.12 });
    if (big) this.tone(330, 0.7, { type: 'sawtooth', vol: 0.14, delay: 0.24 });
  }
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, { vol: 0.16, delay: i * 0.14 })); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', vol: 0.16, delay: i * 0.2 })); }
}
const sfx = new SFX();

/* ================= 体素构建工具 ================= */
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + '|' + (opts.emissive || 0) + '|' + (opts.eIntensity || 0);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshLambertMaterial({
      color,
      emissive: opts.emissive || 0x000000,
      emissiveIntensity: opts.eIntensity || 0,
    }));
  }
  return matCache.get(key);
}
/* 往 group 里加一个体素方块；单位=格 */
const flashMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 }); // 受击闪白共用材质
function vox(parent, w, h, d, x, y, z, color, opts) {
  const m = new THREE.Mesh(boxGeo, mat(color, opts));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/* 静态世界合并网格（顶点色），大幅降低 draw call */
const staticGeos = [];
function staticBox(w, h, d, x, y, z, color, ry = 0) {
  const g = boxGeo.clone();
  g.scale(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  const c = new THREE.Color(color);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  staticGeos.push(g);
}

/* ================= 场景 ================= */
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
/* 全屏状态（0普通 1全屏 2强制横屏）与有效视口尺寸：强制横屏时宽高互换 */
let fsState = 0;
const effW = () => (fsState === 2 ? window.innerHeight : window.innerWidth);
const effH = () => (fsState === 2 ? window.innerWidth : window.innerHeight);
renderer.toneMappingExposure = 1.3;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
/* 黄昏天空：渐变画布 + 右侧落日光晕 */
{
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#7a6f9e');
  grad.addColorStop(0.35, '#c97f8a');
  grad.addColorStop(0.62, '#f0975e');
  grad.addColorStop(0.82, '#ffb168');
  grad.addColorStop(1, '#ffd894');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);
  // 落日光晕（画面右上角，落日在马路方向）
  const glow = g.createRadialGradient(430, 55, 8, 430, 55, 170);
  glow.addColorStop(0, 'rgba(255,236,180,0.95)');
  glow.addColorStop(0.3, 'rgba(255,190,110,0.5)');
  glow.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  scene.background = tex;
}
scene.fog = new THREE.Fog(0xf0a868, 34, 85);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
const camLookBase = new THREE.Vector3(4.5, 0.9, 2.7);
const camLook = new THREE.Vector3();
const camDir = new THREE.Vector3(0.3, 0.52, 0.95).normalize();
const camBase = new THREE.Vector3();
/* 玩家可调视角：缩放 + 偏航/俯仰微调，双指或滚轮操作；默认机位对齐参考构图 */
const view = { zoom: 1, yaw: 0.16, pitch: 0.41 };
const VIEW_LIMITS = { zoomMin: 0.55, zoomMax: 1.9, yaw: Math.PI };
function applyView() {
  view.zoom = THREE.MathUtils.clamp(view.zoom, VIEW_LIMITS.zoomMin, VIEW_LIMITS.zoomMax);
  view.yaw = THREE.MathUtils.clamp(view.yaw, -VIEW_LIMITS.yaw, VIEW_LIMITS.yaw);
  // 俯仰不设限：用户要求上下随意转
}
function fitCamera() {
  applyView();
  const aspect = effW() / effH();
  const wide = aspect > 1.2;
  camLook.copy(camLookBase);
  if (wide) camLook.x = 7.2; // 横屏：视线右移，房子只露屋角、马路进画面
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const halfW = 6.0, halfH = wide ? 3.4 : 4.4;
  const dist = Math.max(halfW / Math.tan(hFov / 2), halfH / Math.tan(vFov / 2)) * 1.02 * view.zoom;
  // 方向随玩家微调旋转：先绕世界Y偏航，再绕世界X俯仰
  const dir = camDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), view.yaw);
  dir.applyAxisAngle(new THREE.Vector3(1, 0, 0), view.pitch).normalize();
  camBase.copy(dir).multiplyScalar(dist).add(camLook);
  camera.position.copy(camBase);
  camera.lookAt(camLook);
  // 雾随镜头距离走，避免窄屏推远后整个场景被雾罩住
  scene.fog.near = dist + 6;
  scene.fog.far = dist + 58;
}
fitCamera();
function resetView() { view.zoom = 1; view.yaw = 0.16; view.pitch = 0.41; fitCamera(); }

/* 光照：落日在右侧马路上空，低角度暖光 + 向左长影子 */
const hemi = new THREE.HemisphereLight(0xffc98a, 0x3e5a3a, 0.95);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xff9a4d, 3.0);
sunLight.position.set(20, 7, 3);
sunLight.target.position.set(4.5, 0, 2.5);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -16; sunLight.shadow.camera.right = 18;
sunLight.shadow.camera.top = 14; sunLight.shadow.camera.bottom = -10;
sunLight.shadow.camera.near = 1; sunLight.shadow.camera.far = 70;
sunLight.shadow.bias = -0.0006;
scene.add(sunLight, sunLight.target);
const fill = new THREE.DirectionalLight(0x8a9bd0, 0.3);
fill.position.set(-8, 6, 10);
scene.add(fill);

/* ================= 静态世界 ================= */
function buildWorld() {
  // 草坪棋盘格
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const light = (r + c) % 2 === 0;
      staticBox(TILE, 0.12, TILE, c + 0.5, -0.06, r + 0.5, light ? C.grassLight : C.grassDark);
    }
  }
  // 草坪外围土沿
  staticBox(LAWN_W + 1.6, 0.1, 0.7, LAWN_W / 2 - 0.3, -0.09, -0.55, C.soil);
  staticBox(LAWN_W + 1.6, 0.1, 0.7, LAWN_W / 2 - 0.3, -0.09, LAWN_D + 0.55, C.soil);
  staticBox(0.7, 0.1, LAWN_D, -0.55, -0.09, LAWN_D / 2, C.soil);

  // 白色尖桩栅栏（草坪后侧与前侧）
  const picket = (x, z, ry) => {
    staticBox(0.09, 0.62, 0.05, x, 0.31, z, C.fence, ry);
    staticBox(0.13, 0.1, 0.06, x, 0.62, z, C.fence, ry); // 尖头
  };
  for (let x = -0.4; x <= LAWN_W + 0.4; x += 0.34) {
    picket(x, -0.42, 0);
    if (x > 0.2) picket(x, LAWN_D + 0.42, 0);
  }
  staticBox(LAWN_W + 1, 0.07, 0.05, LAWN_W / 2, 0.42, -0.42, C.fence);
  staticBox(LAWN_W - 1, 0.07, 0.05, LAWN_W / 2 + 0.5, 0.42, LAWN_D + 0.42, C.fence);
  staticBox(LAWN_W + 1, 0.07, 0.05, LAWN_W / 2, 0.18, -0.42, C.fence);
  staticBox(LAWN_W - 1, 0.07, 0.05, LAWN_W / 2 + 0.5, 0.18, LAWN_D + 0.42, C.fence);

  // 左侧民居：红瓦白墙（往左收，少占画面）
  const hx = -4.2, hz = 2.5;
  staticBox(4.4, 2.6, LAWN_D + 1.2, hx, 1.3, hz, C.wall);            // 墙体
  staticBox(4.5, 0.3, LAWN_D + 1.3, hx, 2.75, hz, C.wallShade);      // 檐口
  // 屋顶（错台红瓦 + 瓦楞横纹）
  for (let i = 0; i < 4; i++) {
    staticBox(4.8 - i * 0.5, 0.34, LAWN_D + 1.6 - i * 0.5, hx, 3.0 + i * 0.32, hz, i % 2 ? C.roofDark : C.roof);
  }
  for (let i = 0; i < 4; i++) {
    const w = 4.8 - i * 0.5, y = 3.0 + i * 0.32;
    for (let k = 0; k < 5; k++) {
      staticBox(w + 0.06, 0.1, 0.16, hx, y + 0.2, hz - (LAWN_D + 1.6 - i * 0.5) / 2 + 0.3 + k * ((LAWN_D + 1.6 - i * 0.5 - 0.6) / 4), k % 2 ? C.roofDark : 0xd05540);
    }
  }
  // 门（朝草坪）
  staticBox(0.12, 1.5, 0.9, hx + 2.22, 0.75, hz - 1.2, C.door);
  staticBox(0.14, 0.18, 0.95, hx + 2.22, 1.55, hz - 1.2, C.roofDark);
  // 窗户
  const win = (wy, wz) => {
    staticBox(0.1, 0.9, 0.9, hx + 2.22, wy, wz, C.glass);
    staticBox(0.13, 0.98, 0.1, hx + 2.22, wy, wz - 0.45, C.fence);
    staticBox(0.13, 0.98, 0.1, hx + 2.22, wy, wz + 0.45, C.fence);
    staticBox(0.13, 0.1, 0.98, hx + 2.22, wy + 0.48, wz, C.fence);
    staticBox(0.13, 0.1, 0.98, hx + 2.22, wy - 0.48, wz, C.fence);
  };
  win(1.5, hz - 1.2 + 2.4);
  win(1.5, hz + 1.2);
  // 门廊
  staticBox(1.2, 0.16, LAWN_D + 0.6, hx + 2.7, 0.08, hz, C.porch);
  staticBox(0.14, 2.2, 0.14, hx + 3.2, 1.1, hz - 2.2, C.porch);
  staticBox(0.14, 2.2, 0.14, hx + 3.2, 1.1, hz + 2.2, C.porch);
  staticBox(0.7, 0.12, LAWN_D + 0.8, hx + 3.2, 2.3, hz, 0x9a6b40);

  // 右侧人行道 + 柏油路（加宽，落日方向）
  staticBox(1.4, 0.1, LAWN_D + 3, LAWN_W + 0.7, -0.08, LAWN_D / 2, C.sidewalk);
  staticBox(4.4, 0.1, LAWN_D + 3, LAWN_W + 3.6, -0.1, LAWN_D / 2, C.road);
  staticBox(0.16, 0.02, LAWN_D + 3, LAWN_W + 3.0, -0.04, LAWN_D / 2, C.roadLine); // 中线
  // 路缘石
  staticBox(0.14, 0.16, LAWN_D + 3, LAWN_W + 1.45, -0.02, LAWN_D / 2, 0xcfcfc8);

  // 路牌
  staticBox(0.08, 1.6, 0.08, LAWN_W + 2.2, 0.8, -0.9, C.pole);
  staticBox(1.1, 0.5, 0.06, LAWN_W + 2.2, 1.7, -0.9, C.sign);
  staticBox(1.14, 0.12, 0.07, LAWN_W + 2.2, 1.9, -0.9, 0x1b5e20);

  // 弯头路灯（人行道边两盏）
  const lamp = (z) => {
    const lx = LAWN_W + 1.35;
    staticBox(0.1, 2.6, 0.1, lx, 1.3, z, 0x4a4e54);
    staticBox(0.7, 0.08, 0.08, lx - 0.35, 2.62, z, 0x4a4e54);
    staticBox(0.3, 0.14, 0.2, lx - 0.7, 2.55, z, 0xffe9a8);
  };
  lamp(-0.6); lamp(LAWN_D + 0.6);

  // 背景树篱（草坪上沿一排深绿灌木，右侧留缺口让落日天空透出来）
  let hx2 = -3.2;
  while (hx2 < LAWN_W + 1) {
    const w2 = 1.4 + Math.random() * 1.2, h2 = 0.8 + Math.random() * 0.5;
    staticBox(w2, h2, 1.5 + Math.random() * 0.6, hx2 + w2 / 2, h2 / 2, -1.7 + Math.random() * 0.5, Math.random() > 0.5 ? 0x3a6b35 : 0x447a3c);
    hx2 += w2 + 0.15;
  }
  // 树篱后方树冠层（只在左半边，压低推远，右侧留给落日天空）
  let hx3 = -3.5;
  while (hx3 < LAWN_W - 4) {
    const w3 = 2 + Math.random() * 1.6, h3 = 0.9 + Math.random() * 0.6;
    staticBox(w3, h3, 1.8, hx3 + w3 / 2, h3 / 2 + 0.5, -5.4 + Math.random() * 0.8, Math.random() > 0.5 ? 0x4a8544 : 0x549150);
    hx3 += w3 + 0.2;
  }

  // 背景树（树篱之间探出的高树）
  const tree = (x, z, s) => {
    staticBox(0.5 * s, 1.6 * s, 0.5 * s, x, 0.8 * s, z, C.trunk);
    staticBox(1.9 * s, 1.1 * s, 1.9 * s, x, 2.0 * s, z, C.leaf1);
    staticBox(1.3 * s, 0.9 * s, 1.3 * s, x, 2.8 * s, z, C.leaf2);
  };
  tree(1.6, -7.0, 1.3); tree(8.6, -7.6, 1.4); tree(14.6, 3.2, 1.2);

  // 前景灌木（画面底部一排矮深绿灌木，放远放矮避免挡视线）
  let fx = -4;
  while (fx < LAWN_W + 6) {
    const fw = 1.2 + Math.random() * 1.4, fh = 0.28 + Math.random() * 0.3;
    staticBox(fw, fh, 1.0, fx + fw / 2, fh / 2, LAWN_D + 2.4 + Math.random() * 0.6, Math.random() > 0.5 ? 0x2f5e2c : 0x3a6b35);
    fx += fw + 0.2;
  }

  // 远处第二排房子剪影（放远放左，不挡右侧落日）
  staticBox(3.4, 2.2, 2.4, 1.5, 1.1, -7.5, 0xd8c9a8);
  for (let i = 0; i < 3; i++) staticBox(3.6 - i * 0.4, 0.3, 2.6 - i * 0.4, 1.5, 2.35 + i * 0.28, -7.5, C.roofDark);

  // 大地面（草坪外围的草地）
  staticBox(90, 0.08, 90, LAWN_W / 2, -0.16, LAWN_D / 2, 0x557f38);
  // 草丛簇 + 小花点缀（草坪边缘和外围）
  for (let i = 0; i < 90; i++) {
    const gx = -3 + Math.random() * (LAWN_W + 8);
    const gz = Math.random() < 0.5 ? -1.4 - Math.random() * 3 : LAWN_D + 0.8 + Math.random() * 3;
    staticBox(0.14, 0.22 + Math.random() * 0.18, 0.14, gx, 0.12, gz, 0x4e7d33);
    if (Math.random() < 0.3) staticBox(0.1, 0.1, 0.1, gx + 0.15, 0.28, gz + 0.1, Math.random() < 0.5 ? 0xffd54f : 0xfff3e0);
  }
  const merged = BufferGeometryUtils.mergeGeometries(staticGeos, false);
  const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}
buildWorld();

/* 飘落树叶（氛围粒子） */
const leaves = [];
{
  const leafGeo = new THREE.BoxGeometry(0.07, 0.02, 0.1);
  const leafMat = new THREE.MeshBasicMaterial({ color: 0xc07840 });
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(leafGeo, leafMat);
    m.position.set(-2 + Math.random() * 16, 2 + Math.random() * 6, -2 + Math.random() * 10);
    m.userData = { vy: 0.25 + Math.random() * 0.3, ph: Math.random() * 6, spin: 0.5 + Math.random() };
    scene.add(m);
    leaves.push(m);
  }
}

/* 草坪高亮框（种植预览） */
const hoverTile = new THREE.Mesh(
  new THREE.BoxGeometry(1.02, 0.14, 1.02),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
);
hoverTile.position.y = 0.02;
hoverTile.visible = false;
scene.add(hoverTile);

/* 教程目标格高亮（脉冲发光，告诉玩家往哪种） */
const tutorialTile = new THREE.Mesh(
  new THREE.BoxGeometry(1.06, 0.18, 1.06),
  new THREE.MeshBasicMaterial({ color: 0xffe23b, transparent: true, opacity: 0.45 })
);
tutorialTile.position.y = 0.03;
tutorialTile.visible = false;
scene.add(tutorialTile);

/* ================= 植物模型 ================= */
function buildPlantModel(type) {
  const g = new THREE.Group();
  switch (type) {
    case 'sunflower': {
      vox(g, 0.14, 0.55, 0.14, 0, 0.28, 0, C.stemDark);
      vox(g, 0.3, 0.08, 0.12, 0.16, 0.3, 0, C.stem);
      const head = new THREE.Group(); head.position.y = 0.78; g.add(head);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        vox(head, 0.2, 0.2, 0.1, Math.cos(a) * 0.32, Math.sin(a) * 0.32, -0.02, C.petal, { emissive: 0xffd23f, eIntensity: 0.35 });
      }
      vox(head, 0.42, 0.42, 0.14, 0, 0, 0, C.petalCore, { emissive: 0xff9800, eIntensity: 0.3 });
      vox(head, 0.07, 0.09, 0.05, -0.1, 0.05, 0.08, 0x3e2723);
      vox(head, 0.07, 0.09, 0.05, 0.1, 0.05, 0.08, 0x3e2723);
      vox(head, 0.16, 0.05, 0.05, 0, -0.1, 0.08, 0x3e2723);
      g.userData.head = head;
      break;
    }
    case 'peashooter':
    case 'snowpea':
    case 'repeater': {
      const col = type === 'snowpea' ? C.snowHead : type === 'repeater' ? C.peaHeadDark : C.peaHead;
      vox(g, 0.14, 0.5, 0.14, 0, 0.25, 0, C.stemDark);
      vox(g, 0.26, 0.07, 0.12, -0.16, 0.28, 0, C.stem);
      const head = new THREE.Group(); head.position.y = 0.72; g.add(head);
      vox(head, 0.5, 0.46, 0.46, 0, 0, 0, col);
      if (type === 'repeater') {
        // 双发射手：上下两根炮管，轮廓与单管豌豆明显区分
        vox(head, 0.28, 0.16, 0.2, 0.34, 0.08, 0.12, col);
        vox(head, 0.32, 0.2, 0.24, 0.42, 0.08, 0.12, col);
        vox(head, 0.28, 0.16, 0.2, 0.34, -0.12, -0.12, col);
        vox(head, 0.32, 0.2, 0.24, 0.42, -0.12, -0.12, col);
      } else {
        vox(head, 0.3, 0.22, 0.3, 0.34, -0.02, 0, col); // 嘴管
        vox(head, 0.34, 0.26, 0.34, 0.42, -0.02, 0, col);
      }
      vox(head, 0.08, 0.1, 0.05, 0.05, 0.1, 0.24, 0x1b2a15);
      vox(head, 0.08, 0.1, 0.05, 0.05, 0.1, -0.24, 0x1b2a15);
      g.userData.head = head;
      break;
    }
    case 'wallnut': {
      vox(g, 0.66, 0.95, 0.62, 0, 0.48, 0, C.nut);
      vox(g, 0.66, 0.2, 0.62, 0, 1.0, 0, C.nutDark);
      vox(g, 0.1, 0.14, 0.05, -0.14, 0.62, 0.32, 0x3e2723);
      vox(g, 0.1, 0.14, 0.05, 0.14, 0.62, 0.32, 0x3e2723);
      vox(g, 0.26, 0.06, 0.05, 0, 0.42, 0.32, 0x3e2723);
      // 损伤表现：不画裂纹，血量越低整体越矮，慢慢沉进地里直到消失（见植物逐帧更新）
      break;
    }
    case 'cherrybomb': {
      const l = new THREE.Group(); l.position.set(-0.18, 0.55, 0); g.add(l);
      const r = new THREE.Group(); r.position.set(0.18, 0.45, 0); g.add(r);
      for (const [grp, s] of [[l, 1], [r, 0.9]]) {
        vox(grp, 0.42 * s, 0.42 * s, 0.42 * s, 0, 0, 0, C.cherry, { emissive: 0xe53935, eIntensity: 0.25 });
        vox(grp, 0.06, 0.3, 0.06, 0, 0.32 * s, 0, C.stemDark);
        vox(grp, 0.09, 0.11, 0.05, -0.09, 0.06, 0.2, 0x1b0e0e);
        vox(grp, 0.09, 0.11, 0.05, 0.09, 0.06, 0.2, 0x1b0e0e);
      }
      vox(g, 0.3, 0.06, 0.3, 0, 0.05, 0, C.stemDark);
      break;
    }
    case 'potatomine': {
      vox(g, 0.62, 0.26, 0.62, 0, 0.13, 0, C.dirt);
      vox(g, 0.4, 0.14, 0.4, 0, 0.3, 0, C.soil);
      const light = vox(g, 0.16, 0.16, 0.16, 0, 0.44, 0, 0x9e9e9e);
      g.userData.mineLight = light;
      break;
    }
    case 'chomper': {
      vox(g, 0.16, 0.4, 0.16, 0, 0.2, 0, C.stemDark);
      const head = new THREE.Group(); head.position.y = 0.62; g.add(head);
      vox(head, 0.62, 0.4, 0.55, 0.1, 0.1, 0, C.chomper);       // 上颚
      vox(head, 0.55, 0.26, 0.5, 0.08, -0.18, 0, 0x6c3d8e);     // 下颚
      for (let i = 0; i < 4; i++) {
        vox(head, 0.08, 0.14, 0.08, -0.1 + i * 0.16, 0.02, 0.24, C.teeth);
        vox(head, 0.08, 0.14, 0.08, -0.1 + i * 0.16, 0.02, -0.24, C.teeth);
      }
      vox(head, 0.08, 0.1, 0.05, 0.3, 0.2, 0.14, 0x2d1b3d);
      vox(head, 0.08, 0.1, 0.05, 0.3, 0.2, -0.14, 0x2d1b3d);
      g.userData.head = head;
      break;
    }
  }
  return g;
}

/* ================= 僵尸模型 ================= */
function buildZombieModel(type) {
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  // 四肢用轴心组挂接：腿绕胯摆、臂绕肩摆，不再绕肢体中段打转
  const pivot = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  // 腿（轴心在胯 y=0.5，腿体下垂）
  const legL = pivot(body, -0.12, 0.5, 0);
  vox(legL, 0.16, 0.5, 0.18, 0, -0.25, 0, C.pants);
  const legR = pivot(body, 0.12, 0.5, 0);
  vox(legR, 0.16, 0.5, 0.18, 0, -0.25, 0, C.pants);
  // 躯干
  vox(body, 0.46, 0.55, 0.3, 0, 0.78, 0, C.shirt);
  vox(body, 0.48, 0.12, 0.32, 0, 0.55, 0, C.pants);
  // 头
  const head = new THREE.Group(); head.position.y = 1.28; body.add(head);
  vox(head, 0.4, 0.4, 0.38, 0, 0, 0, C.skin);
  vox(head, 0.42, 0.12, 0.4, 0, 0.18, 0, C.skinDark); // 头发/头顶
  vox(head, 0.1, 0.08, 0.05, -0.1, 0.02, 0.2, 0x2a2a2a);
  vox(head, 0.1, 0.08, 0.05, 0.1, 0.02, 0.2, 0x2a2a2a);
  vox(head, 0.2, 0.05, 0.04, 0, -0.12, 0.2, 0x4a3f35);
  // 前伸双臂（轴心在肩，臂体朝行进方向 +z 前伸）
  const armL = pivot(body, -0.3, 0.95, 0.05);
  vox(armL, 0.13, 0.13, 0.5, 0, 0, 0.25, C.skin);
  armL.rotation.y = -0.12;
  const armR = pivot(body, 0.3, 0.95, 0.05);
  vox(armR, 0.13, 0.13, 0.5, 0, 0, 0.25, C.skin);
  armR.rotation.y = 0.12;

  if (type === 'cone') {
    vox(head, 0.3, 0.12, 0.3, 0, 0.32, 0, C.cone);
    vox(head, 0.2, 0.16, 0.2, 0, 0.44, 0, C.cone);
    vox(head, 0.1, 0.14, 0.1, 0, 0.56, 0, C.cone);
  } else if (type === 'bucket') {
    vox(head, 0.44, 0.4, 0.42, 0, 0.3, 0, C.bucket);
    vox(head, 0.5, 0.08, 0.48, 0, 0.12, 0, 0x7d8286);
  } else if (type === 'football') {
    // 橄榄球僵尸：红色运动头盔+面罩+胸甲肩甲，体型壮硕（整体放大见 spawnZombieView）
    vox(head, 0.46, 0.34, 0.44, 0, 0.26, 0, C.football);
    vox(head, 0.44, 0.1, 0.42, 0, 0.08, 0, C.footballDark);   // 盔沿
    vox(head, 0.4, 0.14, 0.08, 0, -0.08, 0.22, 0x616161);      // 面罩
    vox(body, 0.54, 0.42, 0.36, 0, 0.82, 0, C.football);       // 胸甲
    vox(body, 0.62, 0.12, 0.4, 0, 1.02, 0, C.footballDark);    // 肩甲
  } else if (type === 'giant') {
    // 巨人僵尸：扛一根大木桩，体型靠整体放大（1.7倍）
    vox(armR, 0.18, 0.18, 0.8, 0, 0, 0.5, 0x6d4c33);
    vox(armR, 0.28, 0.28, 0.34, 0, 0, 1.05, 0x5d4030);
    vox(body, 0.56, 0.14, 0.36, 0, 1.06, 0, 0x4a3f35);         // 破头巾带
  } else if (type === 'newspaper') {
    const paper = new THREE.Group(); paper.position.set(0, 0.85, 0.45); body.add(paper);
    vox(paper, 0.55, 0.4, 0.05, 0, 0, 0, C.paper);
    vox(paper, 0.5, 0.06, 0.06, 0, 0.1, 0.01, 0x8a8a8a);
    vox(paper, 0.5, 0.06, 0.06, 0, -0.05, 0.01, 0x9a9a9a);
    g.userData.paper = paper;
  } else if (type === 'flag') {
    vox(body, 0.06, 1.5, 0.06, 0.34, 1.0, 0.1, 0x6d4c33);
    const flag = vox(body, 0.6, 0.4, 0.05, 0.66, 1.55, 0.1, 0xc62828, { emissive: 0xc62828, eIntensity: 0.15 });
    g.userData.flag = flag;
  }
  g.userData.legL = legL; g.userData.legR = legR;
  g.userData.armL = armL; g.userData.armR = armR;
  g.userData.head = head;
  g.userData.body = body;
  return g;
}

/* ================= 阳光 / 豌豆 / 割草机 ================= */
function buildSunModel() {
  const g = new THREE.Group();
  const opts = { emissive: C.sun, eIntensity: 0.9 };
  vox(g, 0.42, 0.42, 0.18, 0, 0, 0, C.sun, opts);
  vox(g, 0.18, 0.42, 0.18, -0.3, 0, 0, C.sun, opts);
  vox(g, 0.18, 0.42, 0.18, 0.3, 0, 0, C.sun, opts);
  vox(g, 0.18, 0.18, 0.18, -0.22, 0.22, 0, C.sunGlow, opts);
  vox(g, 0.18, 0.18, 0.18, 0.22, 0.22, 0, C.sunGlow, opts);
  vox(g, 0.18, 0.18, 0.18, -0.22, -0.22, 0, C.sunGlow, opts);
  vox(g, 0.18, 0.18, 0.18, 0.22, -0.22, 0, C.sunGlow, opts);
  return g;
}
function buildPeaModel(snow) {
  const g = new THREE.Group();
  vox(g, 0.22, 0.22, 0.22, 0, 0, 0, snow ? 0x8fd4ff : 0x7ec850, { emissive: snow ? 0x5db9e8 : 0x7ec850, eIntensity: 0.4 });
  return g;
}

/* 豌豆对象池：命中/出界回收复用，不再反复建 Mesh（按冰/普通分池） */
const peaPools = { normal: [], snow: [] };
function acquirePeaModel(snow) {
  const pool = peaPools[snow ? 'snow' : 'normal'];
  const m = pool.pop() || buildPeaModel(snow);
  scene.add(m);
  return m;
}
function releasePeaModel(m, snow) {
  scene.remove(m);
  peaPools[snow ? 'snow' : 'normal'].push(m);
}
function buildMowerModel() {
  const g = new THREE.Group();
  vox(g, 0.5, 0.3, 0.5, 0, 0.3, 0, C.mower);
  vox(g, 0.2, 0.24, 0.44, -0.3, 0.42, 0, C.mowerMetal);
  vox(g, 0.1, 0.4, 0.1, 0.2, 0.6, 0, C.mowerMetal);
  vox(g, 0.16, 0.16, 0.1, 0.2, 0.78, 0, 0x3e3e42);
  for (const dz of [-0.22, 0.22]) {
    vox(g, 0.12, 0.24, 0.12, -0.18, 0.12, dz, 0x2b2b2e);
    vox(g, 0.12, 0.24, 0.12, 0.18, 0.12, dz, 0x2b2b2e);
  }
  return g;
}

/* ================= 卡片图标（用真实模型渲染快照） ================= */
function makeIcon(type) {
  const size = 72;
  const rt = new THREE.WebGLRenderTarget(size, size);
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0xdce8c8);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  cam.position.set(1.6, 1.7, 2.6);
  cam.lookAt(0, 0.55, 0);
  sc.add(new THREE.HemisphereLight(0xffffff, 0x668855, 1.4));
  const dl = new THREE.DirectionalLight(0xffe0b0, 1.6);
  dl.position.set(-2, 3, 2);
  sc.add(dl);
  const m = buildPlantModel(type);
  sc.add(m);
  renderer.setRenderTarget(rt);
  renderer.render(sc, cam);
  const buf = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  renderer.setRenderTarget(null);
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const src = ((size - 1 - y) * size + x) * 4;
      const dst = (y * size + x) * 4;
      img.data[dst] = buf[src]; img.data[dst + 1] = buf[src + 1];
      img.data[dst + 2] = buf[src + 2]; img.data[dst + 3] = buf[src + 3];
    }
  }
  ctx.putImageData(img, 0, 0);
  rt.dispose();
  return cv.toDataURL();
}

/* ================= 游戏装配 ================= */
const SAVE_KEY = 'voxel-garden-save-v1';
const LEVEL_KEY = SAVE_KEY + '-level';      // 已解锁到的关（1起）
let currentLevel = 0;                        // 当前关卡序号（0起）
let pendingNext = null;                      // 过关后待进入的下一关
function getUnlockedLevel() {
  const n = parseInt(localStorage.getItem(LEVEL_KEY) || '1', 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, LEVELS.length) : 1;
}
function setUnlockedLevel(n) {
  try { localStorage.setItem(LEVEL_KEY, String(Math.min(n, LEVELS.length))); } catch (e) { /* 存储不可用 */ }
}
const CARD_ORDER = ['sunflower', 'peashooter', 'repeater', 'snowpea', 'wallnut', 'cherrybomb', 'potatomine', 'chomper'];

let game = null;
let selectedCard = null;
let shovelMode = false;
let paused = false; // 暂停中：逻辑步进与HUD/存档计时全部停住
let dragging = false; // 手指按住拖动时，划过的阳光都收走
const entities = { plants: new Map(), zombies: new Map(), suns: new Map(), peas: [], mowers: [] };
let stats = { bestWave: 0, wins: 0, kills: 0 };

function loadStats() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && s.stats) stats = Object.assign(stats, s.stats);
  } catch (e) { /* 忽略损坏存档 */ }
}
function saveStats() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ stats })); } catch (e) { /* 存储不可用 */ }
}
loadStats();

/* ---- DOM 引用 ---- */
const $ = id => document.getElementById(id);
const sunCountEl = $('sun-count');
const cardsEl = $('cards');
const waveFillEl = $('wave-fill');
const waveLabelEl = $('wave-label');
const overlay = $('overlay');
const hintEl = $('hint');
const tutorialSpot = $('tutorial-spot');
const tutorialTip = $('tutorial-tip');
const tutorialSkip = $('tutorial-skip');
const toastEl = $('toast');

/* ---- 卡片 ---- */
const cardEls = {};
function buildCards() {
  for (const type of CARD_ORDER) {
    const def = PLANTS[type];
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `<img alt="${def.name}"><span class="cost">${def.cost}</span><div class="cd"></div><div class="lock"></div><div class="status"></div>`;
    el.querySelector('img').src = iconCache[type];
    el.addEventListener('pointerdown', e => { e.stopPropagation(); selectCard(type); });
    cardsEl.appendChild(el);
    cardEls[type] = el;
  }
}
const iconCache = {};
function buildIcons() {
  for (const type of CARD_ORDER) iconCache[type] = makeIcon(type);
}

function selectCard(type) {
  if (!game || game.state !== 'playing') return;
  if (!game.isUnlocked(type)) {
    sfx.click();
    showToast('先完成教程步骤再选它');
    return;
  }
  sfx.click();
  shovelMode = false;
  $('shovel').classList.remove('active');
  if (selectedCard === type) { selectedCard = null; updateCards(); return; }
  selectedCard = type;
  updateCards();
}
function updateCards() {
  for (const type of CARD_ORDER) {
    const el = cardEls[type];
    const def = PLANTS[type];
    const cd = game ? (game.cardCooldowns[type] || 0) : 0;
    const locked = game ? !game.isUnlocked(type) : false;
    const afford = game && game.sun >= def.cost && cd <= 0 && !locked;
    el.classList.toggle('selected', selectedCard === type);
    el.classList.toggle('disabled', !afford);
    el.classList.toggle('locked', locked);
    el.querySelector('.lock').textContent = locked ? '🔒' : '';
    const cdEl = el.querySelector('.cd');
    if (cd > 0) {
      cdEl.style.display = 'block';
      cdEl.style.height = `${(cd / def.cooldown) * 100}%`;
    } else cdEl.style.display = 'none';
    // 不可用原因明示：冷却带剩余秒数 / 阳光不足 / 未解锁，不能只灰显
    const st = el.querySelector('.status');
    let txt = '';
    if (locked) txt = '未解锁';
    else if (cd > 0) txt = `冷却 ${cd.toFixed(1)}s`;
    else if (game && game.sun < def.cost) txt = '阳光不足';
    st.textContent = txt;
  }
}

/* ---- 轻提示 toast ---- */
let toastT = null;
function showToast(text) {
  toastEl.textContent = text;
  toastEl.style.opacity = '1';
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.style.opacity = '0'; }, 3200);
}

/* ---- 新手教程 UI（第一波即教程） ---- */
function showTutorialTile(target) {
  if (!target) return;
  tutorialTile.position.set(target.col + 0.5, 0.03, target.row + 0.5);
  tutorialTile.visible = true;
}
function syncTutorial() {
  const t = game && game.tutorial;
  const active = !!(t && !t.done && game.state === 'playing');
  tutorialSpot.style.display = 'none';
  tutorialTile.visible = false;
  tutorialTip.style.display = active ? 'block' : 'none';
  tutorialSkip.style.display = active ? 'block' : 'none';
  if (!active) return;
  if (t.step === 'collect_sun') {
    tutorialTip.textContent = `先收集阳光：点击空中发光的太阳（${t.collected}/3）`;
  } else if (t.step === 'plant_sunflower') {
    spotOn(cardEls.sunflower);
    showTutorialTile(t.target);
    tutorialTip.textContent = '点击向日葵卡片，再点发光的格子种下';
  } else if (t.step === 'plant_peashooter') {
    spotOn(cardEls.peashooter);
    showTutorialTile(t.target);
    tutorialTip.textContent = '很好！点击豌豆射手卡片，种在旁边发光的格子上';
  }
}
function spotOn(el) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  tutorialSpot.style.display = 'block';
  tutorialSpot.style.left = `${r.left - 6}px`;
  tutorialSpot.style.top = `${r.top - 6}px`;
  tutorialSpot.style.width = `${r.width + 12}px`;
  tutorialSpot.style.height = `${r.height + 12}px`;
}
tutorialSkip.addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  if (game) game.skipTutorial();
});

/* ---- 实体管理 ---- */
function tilePos(row, col) {
  return new THREE.Vector3(col + 0.5, 0, row + 0.5);
}

function spawnPlantView(p) {
  const model = buildPlantModel(p.type);
  const pos = tilePos(p.row, p.col);
  model.position.copy(pos);
  model.scale.setScalar(0.122); // 种植弹入（放大到参考图比例）
  scene.add(model);
  entities.plants.set(p.id, { model, data: p, pop: 0.25, base: 1.22, homeX: model.position.x, shakeT: 0, attackT: 0 });
}
function removePlantView(id) {
  const e = entities.plants.get(id);
  if (e) { scene.remove(e.model); entities.plants.delete(id); }
}
function spawnZombieView(z) {
  const model = buildZombieModel(z.type);
  model.position.set(z.x, 0, z.row + 0.5);
  model.rotation.y = -Math.PI / 2; // 模型脸朝 +z，僵尸向 -x 行进，转向行进方向
  const scale = z.type === 'giant' ? 1.7 : z.type === 'football' ? 1.12 : 1.05;
  model.scale.setScalar(scale);
  scene.add(model);
  entities.zombies.set(z.id, { model, data: z, phase: Math.random() * Math.PI * 2, attackT: 0, flashT: 0, baseScale: scale });
}
function removeZombieView(id, died) {
  const e = entities.zombies.get(id);
  if (!e) return;
  if (died) {
    // 倒地渐隐
    e.dying = 0.6;
    dyingList.push(e);
  } else {
    scene.remove(e.model);
  }
  entities.zombies.delete(id);
}
const dyingList = [];

function spawnSunView(s) {
  const model = buildSunModel();
  model.position.set(s.x, s.fromSky ? 7.5 : s.y, s.z);
  scene.add(model);
  entities.suns.set(s.id, { model, data: s, phase: Math.random() * 6 });
}
function removeSunView(id) {
  const e = entities.suns.get(id);
  if (e) { scene.remove(e.model); entities.suns.delete(id); }
}

function initMowers() {
  for (let r = 0; r < GRID_ROWS; r++) {
    const m = buildMowerModel();
    m.position.set(-0.7, 0, r + 0.5);
    m.rotation.y = Math.PI / 2;
    scene.add(m);
    entities.mowers.push({ model: m, row: r });
  }
}

/* ---- 事件消费 ---- */
function consumeEvents() {
  for (const ev of game.events) {
    switch (ev.type) {
      case 'plant': {
        const p = game.plants.find(x => x.id === ev.id);
        if (p) spawnPlantView(p);
        sfx.plant();
        break;
      }
      case 'plantRemoved': removePlantView(ev.id); break;
      case 'zombieSpawned': {
        const z = game.zombies.find(x => x.id === ev.id);
        if (z) spawnZombieView(z);
        break;
      }
      case 'zombieDied': {
        removeZombieView(ev.id, true);
        stats.kills++;
        sfx.zombieDeath();
        break;
      }
      case 'zombieRage': {
        const e = entities.zombies.get(ev.id);
        if (e && e.model.userData.paper) e.model.userData.paper.visible = false;
        break;
      }
      case 'sunSpawned': {
        // 取还没有视图的那颗阳光，避免同帧多颗时视图错位产生"看得见点不着"的孤儿阳光
        const s = game.suns.find(x => !entities.suns.has(x.id));
        if (s) spawnSunView(s);
        // 向日葵产的阳光：本体做一个"抛"的动作（后仰再向前甩头）
        if (!ev.fromSky) {
          const col = Math.floor(ev.x), row = Math.floor(ev.z);
          const pe = [...entities.plants.values()].find(x => x.data.type === 'sunflower' && x.data.row === row && x.data.col === col);
          if (pe) pe.throwT = 0.5;
        }
        break;
      }
      case 'sunCollected': removeSunView(ev.id); sfx.collect(); break;
      case 'sunExpired': removeSunView(ev.id); break;
      case 'peaShot': {
        const pr = game.projectiles[game.projectiles.length - 1];
        if (pr) {
          const m = acquirePeaModel(pr.slow);
          m.position.set(pr.x, 0.75, pr.row + 0.5);
          entities.peas.push({ model: m, ref: pr });
        }
        sfx.shoot(ev.snow);
        break;
      }
      case 'peaHit': {
        // 音效分层：护甲僵尸金属叮声，其余血肉命中；冰豆另有高频碎冰声
        const z = game.zombies.find(x => x.id === ev.id);
        if (z && (z.type === 'cone' || z.type === 'bucket' || z.type === 'football')) sfx.armor();
        else sfx.hit(ev.snow);
        // 受击闪白：短暂换成白色材质再换回，让玩家看得出打中了
        const e = entities.zombies.get(ev.id);
        if (e) e.flashT = 0.12;
        // 伤害飘字
        if (e) spawnDmgText(e.model.position, ev.dmg, ev.snow ? '#8fd4ff' : '#d7ffb0');
        break;
      }
      case 'zombieBite': {
        // 僵尸咬一口：本体前扑一下，被啃的植物抖一抖，配咬合音
        sfx.bite();
        const e = entities.zombies.get(ev.id);
        if (e) e.attackT = 0.4;
        const z = game.zombies.find(x => x.id === ev.id);
        if (z && z.eating) {
          const pe = entities.plants.get(z.eating.id);
          if (pe) pe.shakeT = 0.3;
        }
        break;
      }
      case 'explosion': sfx.explode(); spawnBoom(ev.col + 0.5, ev.row + 0.5, ev.radius); break;
      case 'plantCrushed': {
        // 巨人踩扁植物：闷响 + 被砸的植物抖一下（随后 plantRemoved 收走视图）
        sfx.crush();
        const pe = entities.plants.get(ev.id);
        if (pe) pe.shakeT = 0.3;
        break;
      }
      case 'mowerGo': sfx.mower(); break;
      case 'waveStart': sfx.wave(ev.bigWave); showWaveBanner(ev); break;
      case 'cherryFuse': break;
      case 'tutorialStep': syncTutorial(); break;
      case 'tutorialDone': {
        localStorage.setItem(SAVE_KEY + '-tutorial', '1');
        syncTutorial();
        showToast(ev.skipped ? '教程已跳过，僵尸马上就来！' : '教程完成！僵尸马上就来，守住花园！');
        break;
      }
      case 'hint': {
        const hints = {
          needShooter: '僵尸逼近！这一行需要射手防守',
          bigWave: '大潮将至！趁喘息补种防线',
        };
        if (hints[ev.key]) showToast(hints[ev.key]);
        break;
      }
      case 'gameOver': onGameOver(ev); break;
    }
  }
  game.events.length = 0;
}

/* 伤害飘字：把世界坐标投到屏幕上，CSS 动画上飘淡出 */
function spawnDmgText(worldPos, dmg, color) {
  if (!dmg) return;
  const v = worldPos.clone();
  v.y += 1.4;
  v.project(camera);
  if (v.z > 1) return;
  const el = document.createElement('div');
  el.className = 'dmg-float';
  el.textContent = `-${Math.round(dmg)}`;
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  if (color) el.style.color = color;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 800);
}

/* 爆炸特效（简单膨胀方块环，带寿命回收） */
const booms = [];
function spawnBoom(x, z, radius) {
  const g = new THREE.Group();
  const n = radius > 0 ? 10 : 6;
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(boxGeo, mat(i % 2 ? 0xff7043 : 0xffca28, { emissive: 0xff7043, eIntensity: 0.8 }));
    const a = (i / n) * Math.PI * 2;
    m.position.set(x + Math.cos(a) * 0.3, 0.4, z + Math.sin(a) * 0.3);
    m.scale.setScalar(0.3);
    m.userData.v = new THREE.Vector3(Math.cos(a) * (1.5 + radius), 2.5 + Math.random(), Math.sin(a) * (1.5 + radius));
    m.userData.life = 1.2; // 明确寿命，到期必回收
    g.add(m);
    scene.add(m);
    booms.push(m);
  }
}

/* 波次横幅 */
let bannerT = 0;
function showWaveBanner(ev) {
  const b = $('wave-banner');
  b.textContent = ev.bigWave ? '最后一波大潮！' : `第 ${ev.index + 1} 波`;
  b.style.opacity = '1';
  bannerT = 2.2;
}

/* ---- 指针交互 ---- */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const lawnPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function pointerNDC(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  if (fsState === 2) {
    // 画布被CSS顺时针转了90°：把屏幕坐标反变换回画布坐标
    const lx = e.clientY - rect.top;
    const ly = rect.width - (e.clientX - rect.left);
    pointer.x = (lx / rect.height) * 2 - 1;
    pointer.y = -(ly / rect.width) * 2 + 1;
  } else {
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }
}

function pointerToLawn(e) {
  pointerNDC(e);
  raycaster.setFromCamera(pointer, camera);
  const pt = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(lawnPlane, pt)) return null;
  const col = Math.floor(pt.x), row = Math.floor(pt.z);
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) return null;
  return { row, col, world: pt };
}

function collectSunsNear(e, radius) {
  // 收集点击/划过位置附近的所有阳光：按落点水平距离算，radius=1.5约覆盖3×3格
  pointerNDC(e);
  raycaster.setFromCamera(pointer, camera);
  const pt = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(lawnPlane, pt)) {
    // 没打到草地（点到天上了）：取射线前方一点近似
    pt.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, 8);
  }
  const ids = [];
  for (const [id, e2] of entities.suns) {
    const p = e2.model.position;
    // 地面投影距离 + 射线最近距离（二取一）：天降阳光半空中也点得中、划得中
    const ground = Math.hypot(p.x - pt.x, p.z - pt.z);
    const onRay = raycaster.ray.distanceToPoint(p);
    if (ground < radius || onRay < radius) ids.push(id);
  }
  for (const id of ids) game.collectSun(id);
  return ids.length;
}

renderer.domElement.addEventListener('pointermove', e => {
  if (!game || game.state !== 'playing') { hoverTile.visible = false; return; }
  const hit = pointerToLawn(e);
  if (hit && (selectedCard || shovelMode)) {
    hoverTile.visible = true;
    hoverTile.position.set(hit.col + 0.5, 0.02, hit.row + 0.5);
    hoverTile.material.color.set(shovelMode ? 0xff5252 : 0xfff176);
  } else hoverTile.visible = false;
});

/* 双指捏合缩放 + 双指拖动调视角；🔒锁定后不可调 */
const activePointers = new Map();
let pinch = null;
let camLocked = localStorage.getItem('vg_cam_locked') === '1';
function startPinch() {
  const pts = [...activePointers.values()];
  const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
  pinch = { d0: d, zoom0: view.zoom, mx0: (pts[0].x + pts[1].x) / 2, my0: (pts[0].y + pts[1].y) / 2 };
}
function updatePinch() {
  const pts = [...activePointers.values()];
  const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
  const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
  // 双指张开=拉近、捏合=推远（符合常见手游习惯）
  view.zoom = pinch.zoom0 * (pinch.d0 / d);
  // 跟手拖拽：手指往哪滑，画面就往哪走（上滑画面上移、右滑画面右移）
  let dx = mx - pinch.mx0, dy = my - pinch.my0;
  if (fsState === 2) { const t = dx; dx = dy; dy = -t; } // 强制横屏时屏幕轴与画布轴互换
  view.yaw -= dx * 0.0035;
  view.pitch -= dy * 0.0035;
  pinch.mx0 = mx; pinch.my0 = my;
  fitCamera();
}
renderer.domElement.addEventListener('wheel', e => {
  e.preventDefault();
  if (camLocked) return;
  view.zoom *= e.deltaY > 0 ? 1.08 : 0.926;
  fitCamera();
}, { passive: false });

renderer.domElement.addEventListener('pointerdown', e => {
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size >= 2) { if (!camLocked) startPinch(); return; }
  if (!game || game.state !== 'playing') return;
  sfx.ensure();
  dragging = true;
  // 选中卡片时种植优先；没种上（点到草地外或格子被占）就顺手收一片阳光
  if (selectedCard) {
    const lawnHit = pointerToLawn(e);
    if (lawnHit && game.plant(selectedCard, lawnHit.row, lawnHit.col)) {
      selectedCard = null;
      updateCards();
      hoverTile.visible = false;
      return;
    }
    collectSunsNear(e, 1.5);
    return;
  }
  // 点一下，附近一小片的阳光全收走
  if (collectSunsNear(e, 1.5) > 0) return;
  const hit = pointerToLawn(e);
  if (!hit) return;
  if (shovelMode) {
    if (game.shovel(hit.row, hit.col)) sfx.shovel();
    shovelMode = false;
    $('shovel').classList.remove('active');
    hoverTile.visible = false;
    return;
  }
});

// 手指按住划过的地方，阳光也收走；双指捏合时走调视角逻辑
renderer.domElement.addEventListener('pointermove', e => {
  if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && activePointers.size >= 2) { updatePinch(); return; }
  if (dragging && game && game.state === 'playing') collectSunsNear(e, 0.9);
});
const stopDrag = e => {
  if (e && e.pointerId != null) activePointers.delete(e.pointerId);
  if (activePointers.size < 2) pinch = null;
  dragging = activePointers.size > 0;
};
renderer.domElement.addEventListener('pointerup', stopDrag);
renderer.domElement.addEventListener('pointerleave', stopDrag);
renderer.domElement.addEventListener('pointercancel', stopDrag);

$('shovel').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  shovelMode = !shovelMode;
  selectedCard = null;
  updateCards();
  $('shovel').classList.toggle('active', shovelMode);
});

/* ---- 暂停 / 继续 ---- */
function pauseGame() {
  if (!game || game.state !== 'playing') return;
  paused = true;
  saveRun(); // 暂停即存档，关页面也不丢
  $('pause-panel').style.display = 'flex';
}
function resumeGame() {
  paused = false;
  $('pause-panel').style.display = 'none';
}
$('btn-pause').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  if (paused) resumeGame(); else pauseGame();
});
$('btn-resume').addEventListener('click', () => { sfx.click(); resumeGame(); });
$('btn-pause-restart').addEventListener('click', () => {
  sfx.click();
  paused = false;
  $('pause-panel').style.display = 'none';
  localStorage.removeItem(SAVE_KEY + '-run');
  startGame(false);
});

// 相机键：点一下锁定视角（🔒），再点一下恢复自由拖动（🎥）
function syncCamBtn() {
  const btn = $('btn-cam');
  btn.textContent = camLocked ? '🔒' : '🎥';
  btn.title = camLocked ? '解锁视角拖动' : '锁定视角';
  btn.classList.toggle('active', camLocked);
}
$('btn-cam').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  camLocked = !camLocked;
  localStorage.setItem('vg_cam_locked', camLocked ? '1' : '0');
  syncCamBtn();
});
syncCamBtn();

/* 全屏三态：普通 → 全屏 → 全屏+强制横屏 → 普通
   强制横屏先试系统锁屏（安卓全屏下可用），锁不了就用CSS把画面转90°，竖屏浏览器也横着玩 */
function syncFsBtn() {
  const btn = $('btn-fs');
  btn.textContent = fsState === 0 ? '⛶' : fsState === 1 ? '⤢' : '📱';
  btn.title = fsState === 0 ? '全屏' : fsState === 1 ? '强制横屏' : '退出全屏';
}
function applyViewport() {
  camera.aspect = effW() / effH();
  camera.updateProjectionMatrix();
  renderer.setSize(effW(), effH());
  fitCamera();
}
$('btn-fs').addEventListener('click', async () => {
  sfx.ensure(); sfx.click();
  const doc = document;
  if (fsState === 0) {
    const el = doc.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) { try { await req.call(el); } catch (e) { /* 用户拒绝或受限 */ } }
    fsState = 1;
  } else if (fsState === 1) {
    let locked = false;
    try {
      if (screen.orientation && screen.orientation.lock) { await screen.orientation.lock('landscape'); locked = true; }
    } catch (e) { /* 不支持或被拒 */ }
    if (!locked) document.documentElement.classList.add('vg-force-ls');
    fsState = 2;
  } else {
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* 忽略 */ }
    document.documentElement.classList.remove('vg-force-ls');
    try { (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); } catch (e) { /* 忽略 */ }
    fsState = 0;
  }
  applyViewport();
  syncFsBtn();
});
document.addEventListener('fullscreenchange', () => {
  const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
  if (!isFs && fsState !== 0) {
    // 系统层面退出了全屏（如Esc），状态归零
    fsState = 0;
    document.documentElement.classList.remove('vg-force-ls');
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* 忽略 */ }
    applyViewport();
    syncFsBtn();
  }
});
syncFsBtn();

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') { selectedCard = null; shovelMode = false; $('shovel').classList.remove('active'); updateCards(); hoverTile.visible = false; }
});

window.addEventListener('resize', () => {
  applyViewport();
});

/* ---- HUD ---- */
function updateHUD() {
  sunCountEl.textContent = game.sun;
  const prog = game.progress();
  let waveText = `${LEVELS[currentLevel] ? LEVELS[currentLevel].name : ''} ${prog.wave}/${prog.total}`;
  if (game.state === 'playing') {
    if (game.waveSpawning) {
      waveText += ' · 进攻中';
    } else if (!(game.tutorial && !game.tutorial.done)) {
      const secs = game.preWave > 0 ? game.preWave : Math.max(0, game.waveTimer);
      waveText += ` · ${Math.max(0, Math.ceil(secs))}秒后`;
    }
  }
  waveLabelEl.textContent = waveText;
  waveFillEl.style.width = `${(prog.wave / prog.total) * 100}%`;
  updateCards();
  syncTutorial();
}

/* ---- 开始 / 结算 ---- */
function startGame(resume, levelIndex) {
  overlay.style.display = 'none';
  // 清场
  for (const e of entities.plants.values()) scene.remove(e.model);
  for (const e of entities.zombies.values()) scene.remove(e.model);
  for (const e of entities.suns.values()) scene.remove(e.model);
  for (const p of entities.peas) releasePeaModel(p.model, p.ref.slow);
  for (const m of entities.mowers) scene.remove(m.model);
  entities.plants.clear(); entities.zombies.clear(); entities.suns.clear();
  entities.peas.length = 0; entities.mowers.length = 0;
  dyingList.length = 0;

  if (resume) {
    // 续档：关卡序号以进行中存档为准
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY + '-run'));
      if (d && d.level != null) currentLevel = d.level;
    } catch (e) { /* 忽略 */ }
  } else if (levelIndex != null) {
    currentLevel = levelIndex;
  }
  game = new Game({ levelIndex: currentLevel, tutorial: !localStorage.getItem(SAVE_KEY + '-tutorial') });
  if (resume) restoreProgress();
  initMowers();
  updateHUD();
  syncTutorial();
  if (!localStorage.getItem(SAVE_KEY + '-hint')) {
    hintEl.style.opacity = '1';
    setTimeout(() => { hintEl.style.opacity = '0'; localStorage.setItem(SAVE_KEY + '-hint', '1'); }, 7000);
  }
}

function onGameOver(ev) {
  const lvName = LEVELS[currentLevel] ? LEVELS[currentLevel].name : `第${currentLevel + 1}关`;
  if (ev.win) {
    stats.wins++;
    stats.bestWave = Math.max(stats.bestWave, game.level.waves.length);
    sfx.win();
    // 解锁下一关
    const next = currentLevel + 1;
    if (next < LEVELS.length && next + 1 > getUnlockedLevel()) setUnlockedLevel(next + 1);
    pendingNext = next < LEVELS.length ? next : null;
  } else {
    stats.bestWave = Math.max(stats.bestWave, game.progress().wave);
    sfx.lose();
    pendingNext = null;
  }
  saveStats();
  localStorage.removeItem(SAVE_KEY + '-run');
  syncTutorial();
  // 战斗统计：击杀数、用时、消耗阳光（来自 core 事件，缺省回退当前局字段）
  const kills = ev.kills ?? game.kills ?? 0;
  const secs = Math.floor(ev.time ?? game.time ?? 0);
  const timeText = `${Math.floor(secs / 60)}分${secs % 60}秒`;
  const spent = ev.sunSpent ?? game.sunSpent ?? 0;
  setTimeout(() => {
    overlay.style.display = 'flex';
    $('panel-title').textContent = ev.win ? `${lvName} · 花园守住了！` : `${lvName} · 僵尸吃掉了你的脑子…`;
    const statText = `击退 ${kills} 只僵尸 · 用时 ${timeText} · 消耗阳光 ${spent}`;
    $('panel-sub').textContent = ev.win
      ? (pendingNext != null
        ? `全部 ${game.level.waves.length} 波僵尸都被击退，解锁${LEVELS[pendingNext].name}（${statText}）`
        : `全部 ${game.level.waves.length} 波僵尸都被击退，${LEVELS.length} 关全部通关！（${statText}）`)
      : `坚持到第 ${game.progress().wave} 波 · ${statText}`;
    $('btn-start').textContent = ev.win
      ? (pendingNext != null ? `进入${LEVELS[pendingNext].name}` : '再打一遍')
      : '再试一次';
  }, 1200);
}

/* ---- 进行中存档（关页面再进不丢） ---- */
function saveRun() {
  if (!game || game.state !== 'playing') return;
  const data = {
    level: currentLevel,
    sun: game.sun,
    waveIndex: game.waveIndex,
    waveTimer: game.waveTimer,
    time: game.time,
    mowers: game.mowers.map(m => ({ used: m.used })),
    cooldowns: game.cardCooldowns,
    plants: game.plants.map(p => ({ type: p.type, row: p.row, col: p.col, hp: p.hp, t: p.t, armed: p.armed, fusing: p.fusing, chewing: p.chewing, fireT: p.fireT, nextSun: p.nextSun, pendingShot: p.pendingShot || 0 })),
    zombies: game.zombies.map(z => ({ type: z.type, row: z.row, x: z.x, hp: z.hp, paperHp: z.paperHp, raging: z.raging, slowT: z.slowT, speed: z.speed })),
    waveQueue: game.waveSpawning ? { t: game.waveSpawning.t, queue: game.waveSpawning.queue } : null,
    preWave: game.preWave || 0,
    tutorial: game.tutorial ? { step: game.tutorial.step, collected: game.tutorial.collected, done: game.tutorial.done, target: game.tutorial.target } : null,
  };
  try { localStorage.setItem(SAVE_KEY + '-run', JSON.stringify(data)); } catch (e) { /* 忽略 */ }
}
function restoreProgress() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(SAVE_KEY + '-run')); } catch (e) { /* 忽略 */ }
  if (!data) return;
  localStorage.removeItem(SAVE_KEY + '-run');
  game.sun = data.sun;
  game.waveIndex = data.waveIndex;
  game.waveTimer = data.waveTimer;
  game.time = data.time;
  data.mowers.forEach((m, i) => { if (game.mowers[i]) game.mowers[i].used = m.used; });
  for (const [k, v] of Object.entries(data.cooldowns || {})) game.cardCooldowns[k] = v;
  for (const p of data.plants) {
    const def = PLANTS[p.type];
    const np = {
      id: game.plantId++, type: p.type, row: p.row, col: p.col,
      hp: p.hp, maxHp: def.hp, t: p.t, fireT: p.fireT || 0,
      armed: p.armed, fusing: p.fusing, chewing: p.chewing || 0,
      nextSun: p.nextSun, pendingShot: p.pendingShot || 0,
    };
    game.grid[p.row][p.col] = np;
    game.plants.push(np);
  }
  for (const z of data.zombies) {
    const nz = game.spawnZombie(z.type, z.row);
    Object.assign(nz, { x: z.x, hp: z.hp, paperHp: z.paperHp, raging: z.raging, slowT: z.slowT, speed: z.speed });
  }
  if (data.waveQueue) game.waveSpawning = { t: data.waveQueue.t, queue: data.waveQueue.queue };
  game.preWave = data.preWave || 0;
  if (data.tutorial && game.tutorial) Object.assign(game.tutorial, data.tutorial);
  // 同步视图
  for (const p of game.plants) spawnPlantView(p);
  for (const z of game.zombies) spawnZombieView(z);
  game.events.length = 0;
}
window.addEventListener('beforeunload', saveRun);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveRun(); });

/* ---- 开始面板 ---- */
function showStartPanel() {
  const hasRun = !!localStorage.getItem(SAVE_KEY + '-run');
  if (!hasRun) currentLevel = Math.min(getUnlockedLevel() - 1, LEVELS.length - 1); // 无进行中存档时从最新解锁关开始
  overlay.style.display = 'flex';
  $('panel-title').textContent = '体素花园保卫战';
  $('panel-sub').innerHTML = hasRun
    ? '检测到上一局的战场，可以接着打'
    : `${LEVELS[currentLevel].name}：挡住 ${game ? game.level.waves.length : LEVELS[currentLevel].waves.length} 波僵尸<br>点击卡片选择植物，再点草地种下`;
  $('btn-start').textContent = hasRun ? '继续上局' : LEVELS[currentLevel].name + ' 开打';
  $('btn-restart').style.display = hasRun ? 'inline-block' : 'none';
}
$('btn-start').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  if (pendingNext != null) { const n = pendingNext; pendingNext = null; startGame(false, n); return; }
  const hasRun = !!localStorage.getItem(SAVE_KEY + '-run');
  startGame(hasRun);
});
$('btn-restart').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  localStorage.removeItem(SAVE_KEY + '-run');
  startGame(false);
});

/* ================= 主循环 ================= */
const clock = new THREE.Clock();
let hudT = 0, saveT = 0;
/* 逻辑固定步长 1/60 + 累加器：渲染帧率波动不影响游戏速度；暂停时不步进 */
const FIXED_STEP = 1 / 60;
let accumulator = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);

  if (game) {
    if (game.state === 'playing' && !paused) {
      accumulator += dt;
      while (accumulator >= FIXED_STEP) { game.step(FIXED_STEP); accumulator -= FIXED_STEP; }
      hudT += dt;
      if (hudT > 0.25) { hudT = 0; updateHUD(); }
      saveT += dt;
      if (saveT > 5) { saveT = 0; saveRun(); }
    } else accumulator = 0;
    consumeEvents(); // 结算等事件在任何状态下都要消费
  }

  /* 植物动画 */
  for (const [id, e] of entities.plants) {
    const p = e.data;
    if (e.pop > 0) {
      e.pop -= dt;
      const s = 1 - Math.max(0, e.pop) / 0.25 * 0.9;
      e.model.scale.setScalar(Math.min(1, s) * (e.base || 1));
    }
    const sway = Math.sin(game.time * 2 + id) * 0.04;
    e.model.rotation.z = sway;
    // 被啃时左右发抖
    if (e.shakeT > 0) {
      e.shakeT -= dt;
      const k = Math.max(0, e.shakeT) / 0.3;
      e.model.position.x = e.homeX + Math.sin(game.time * 45) * 0.07 * k;
      if (e.shakeT <= 0) e.model.position.x = e.homeX;
    }
    if (p.type === 'sunflower' && e.model.userData.head) {
      e.model.userData.head.rotation.y = Math.sin(game.time * 1.2 + id) * 0.3;
      // 抛阳光动作：先后仰蓄力，再向前甩头把阳光抛出去
      if (e.throwT > 0) {
        e.throwT -= dt;
        const t = 1 - Math.max(0, e.throwT) / 0.5;
        e.model.userData.head.rotation.x = t < 0.4 ? -0.9 * (t / 0.4) : -0.9 + 1.5 * ((t - 0.4) / 0.6);
        if (e.throwT <= 0) e.model.userData.head.rotation.x = 0;
      }
    }
    if (p.type === 'wallnut') {
      // 损伤表现：血量越低整体越矮（沉入地里），快死时几乎消失
      const r = Math.max(0.05, p.hp / p.maxHp);
      e.model.scale.y = e.model.scale.x * r;
    }
    if (p.type === 'potatomine') {
      const light = e.model.userData.mineLight;
      if (light) {
        if (p.armed) { light.material = mat(0xff5252, { emissive: 0xff5252, eIntensity: 1 }); light.position.y = 0.44 + Math.sin(game.time * 6) * 0.04; }
      }
    }
    if ((p.type === 'peashooter' || p.type === 'snowpea') && e.model.userData.head) {
      // 开火后瞬间后坐：头部后缩回弹（fireT 刚清零时最明显）
      const recoil = p.fireT < 0.15 ? 1 - p.fireT / 0.15 : 0;
      e.model.userData.head.position.z = -0.16 * recoil;
      e.model.userData.head.scale.setScalar(1 + 0.18 * recoil);
    }
    if (p.type === 'chomper' && e.model.userData.head) {
      // 咀嚼：上下颚开合晃动
      const head = e.model.userData.head;
      if (p.chewing > 0) {
        head.rotation.z = Math.sin(game.time * 14) * 0.18;
        head.position.y = 0.62 + Math.abs(Math.sin(game.time * 14)) * 0.05;
      } else {
        head.rotation.z *= 0.85;
        head.position.y = 0.62;
      }
    }
  }

  /* 僵尸动画 */
  for (const [id, e] of entities.zombies) {
    const z = e.data;
    e.phase += dt * (z.eating ? 6 : 4);
    if (e.attackT > 0) e.attackT -= dt;
    const m = e.model;
    if (e.flashT > 0) {
      e.flashT -= dt;
      if (!e.flashMats) { e.flashMats = []; m.traverse(c => { if (c.isMesh) e.flashMats.push([c, c.material]); }); }
      const white = e.flashT > 0;
      for (const [mesh, orig] of e.flashMats) mesh.material = white ? flashMat : orig;
    }
    m.position.x = z.x;
    m.position.z = z.row + 0.5;
    m.position.y = Math.abs(Math.sin(e.phase)) * 0.04;
    const swing = Math.sin(e.phase) * 0.5;
    m.userData.legL.rotation.x = swing;
    m.userData.legR.rotation.x = -swing;
    if (z.eating) {
      // 啃食三段式：蓄力后仰(预备) → 猛扑咬下(夸张) → 压扁回弹(挤压拉伸+跟随)
      const chomp = Math.sin(e.phase * 2.2);
      let wind = 0, lunge = 0;
      if (e.attackT > 0) {
        const t = 1 - e.attackT / 0.4;
        if (t < 0.3) wind = t / 0.3;
        else if (t < 0.55) { wind = 1 - (t - 0.3) / 0.25; lunge = (t - 0.3) / 0.25; }
        else lunge = 1 - (t - 0.55) / 0.45;
      }
      m.position.x -= lunge * 0.3;
      m.position.x += wind * 0.08;
      m.rotation.z = 0.16 + chomp * 0.06 - wind * 0.22 + lunge * 0.18;
      const armX = -0.65 - wind * 1.1 + lunge * 1.3 + chomp * 0.25;
      m.userData.armL.rotation.x = armX;
      m.userData.armR.rotation.x = armX + chomp * 0.3;
      m.userData.armL.rotation.y = -0.3 - chomp * 0.2;
      m.userData.armR.rotation.y = 0.3 + chomp * 0.2;
      m.userData.head.rotation.x = 0.2 - wind * 0.3 + lunge * 0.4 + chomp * 0.08;
      m.userData.head.rotation.z = chomp * 0.1;
      const sq = lunge * 0.1 - wind * 0.03;
      m.scale.set(e.baseScale * (1 + sq * 0.5), e.baseScale * (1 - sq), e.baseScale * (1 + sq * 0.5));
    } else {
      m.rotation.z = Math.sin(e.phase * 0.5) * 0.05;
      m.userData.armL.rotation.x = Math.sin(e.phase * 0.7) * 0.18 - 0.08;
      m.userData.armR.rotation.x = -Math.sin(e.phase * 0.7) * 0.18 - 0.08;
      m.userData.armL.rotation.y = -0.12;
      m.userData.armR.rotation.y = 0.12;
      m.userData.head.rotation.x = 0;
      m.userData.head.rotation.z = Math.sin(e.phase * 0.3) * 0.08;
      m.scale.setScalar(e.baseScale);
    }
    if (z.slowT > 0) m.userData.body.children.forEach(c => { if (c.material === mat(C.skin)) c.material = mat(0x7fb3d9); });
  }

  /* 倒地渐隐 */
  for (let i = dyingList.length - 1; i >= 0; i--) {
    const e = dyingList[i];
    e.dying -= dt;
    e.model.rotation.x = Math.min(Math.PI / 2, e.model.rotation.x + dt * 3);
    e.model.position.y = -(1 - e.dying / 0.6) * 0.3;
    if (e.dying <= 0) { scene.remove(e.model); dyingList.splice(i, 1); }
  }

  /* 阳光动画 */
  for (const [id, e] of entities.suns) {
    const s = e.data;
    e.phase += dt * 2;
    if (s.tossed && !s.settled) {
      // 抛掷中的阳光跟随逻辑位置飞抛物线
      e.model.position.set(s.x, s.y, s.z);
    } else if (s.fromSky && e.model.position.y > 0.9) e.model.position.y -= dt * 2.2;
    e.model.position.y += Math.sin(e.phase) * 0.002;
    e.model.rotation.y += dt * 1.5;
    const blink = s.life < 3 ? (Math.sin(game.time * 10) > 0 ? 1 : 0.3) : 1;
    e.model.visible = blink > 0.5;
  }

  /* 豌豆（对象池回收） */
  for (let i = entities.peas.length - 1; i >= 0; i--) {
    const pe = entities.peas[i];
    const live = game.projectiles.includes(pe.ref);
    if (!live) { releasePeaModel(pe.model, pe.ref.slow); entities.peas.splice(i, 1); continue; }
    pe.model.position.x = pe.ref.x;
  }

  /* 割草机 */
  game && game.mowers.forEach((gm, r) => {
    const e = entities.mowers[r];
    if (!e) return;
    e.model.position.x = gm.active ? gm.x : (gm.used ? 99 : -0.7);
    if (gm.active) e.model.position.y = Math.abs(Math.sin(game.time * 30)) * 0.03;
  });

  /* 爆炸粒子 */
  for (let i = booms.length - 1; i >= 0; i--) {
    const m = booms[i];
    m.userData.v.y -= dt * 6;
    m.position.addScaledVector(m.userData.v, dt);
    m.scale.multiplyScalar(1 - dt * 1.2);
    if (m.scale.x < 0.05) { scene.remove(m); booms.splice(i, 1); }
  }

  /* 飘落树叶 */
  for (const lf of leaves) {
    lf.position.y -= lf.userData.vy * dt;
    lf.position.x += Math.sin(clock.elapsedTime * lf.userData.spin + lf.userData.ph) * dt * 0.4;
    lf.rotation.x += dt * lf.userData.spin;
    lf.rotation.y += dt * lf.userData.spin * 0.7;
    if (lf.position.y < 0.05) { lf.position.y = 5 + Math.random() * 3; lf.position.x = -2 + Math.random() * 16; lf.position.z = -2 + Math.random() * 10; }
  }

  /* 波次横幅淡出 */
  if (bannerT > 0) {
    bannerT -= dt;
    if (bannerT <= 0) $('wave-banner').style.opacity = '0';
  }

  /* 教程目标格脉冲发光 */
  if (tutorialTile.visible) {
    tutorialTile.material.opacity = 0.35 + Math.sin(clock.elapsedTime * 5) * 0.18;
  }

  /* 相机轻微呼吸感 */
  const t = clock.elapsedTime;
  camera.position.x = camBase.x + Math.sin(t * 0.3) * 0.3;
  camera.position.y = camBase.y + Math.sin(t * 0.23) * 0.18;
  camera.lookAt(camLook);

  renderer.render(scene, camera);
}

/* ---- 启动 ---- */
buildIcons();
buildCards();
game = new Game({ tutorial: false });   // 先建一局用于面板展示波数
initMowers();
showStartPanel();
updateHUD();
animate();

/* 加载完成：进度条走满后淡出，避免玩家以为卡死去刷新 */
(function () {
  const boot = document.getElementById('boot');
  if (!boot) return;
  const fill = document.getElementById('boot-fill');
  if (fill) { fill.style.animation = 'none'; fill.style.width = '100%'; }
  setTimeout(() => {
    boot.style.transition = 'opacity .4s';
    boot.style.opacity = '0';
    setTimeout(() => boot.remove(), 450);
  }, 250);
})();

/* 调试句柄（E2E 用） */
window.__vg = {
  get game() { return game; },
  get entities() { return entities; },
  get camera() { return camera; },
  view, fitCamera,
  startGame,
  selectCard,
  saveRun,
  consumeEvents,
  pause: () => pauseGame(),
  resume: () => resumeGame(),
  stats: () => stats,
};
