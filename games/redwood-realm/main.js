// 红杉秘境 - 主程序（风格化红杉森林，致敬 Pure Nature 2: Redwood 的资源与效果清单）
import * as THREE from './three.module.min.js';
import {
  mulberry32, terrainHeight, isInLake, isOnPath, pathX, LAKE, WATER_LEVEL,
  computeMove, scatterPositions, orbSpots, ORB_COUNT,
} from './core.js';

const isTouch = matchMedia('(pointer: coarse)').matches;

// ---------- 渲染基础 ----------
const renderer = new THREE.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe4f0, 40, 240);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 600);
camera.rotation.order = 'YXZ';

// ---------- 光照 ----------
const sun = new THREE.DirectionalLight(0xfff0d8, 1.7);
sun.position.set(60, 90, 35);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbfd9ff, 0x33422a, 0.95));
scene.add(new THREE.AmbientLight(0xffffff, 0.15));

// ---------- 天空与云 ----------
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(400, 24, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSunDir: { value: sun.position.clone().normalize() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uSunDir;
      void main(){
        float h = clamp(vDir.y, -0.1, 1.0);
        vec3 zen = vec3(0.22,0.47,0.80), hor = vec3(0.83,0.90,0.94);
        vec3 col = mix(hor, zen, pow(max(h,0.0), 0.6));
        float s = pow(max(dot(vDir, uSunDir), 0.0), 220.0);
        float glow = pow(max(dot(vDir, uSunDir), 0.0), 6.0) * 0.18;
        col += vec3(1.0,0.92,0.75) * (s * 1.2 + glow);
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
);
scene.add(sky);

function cloudTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  rg.addColorStop(0, 'rgba(255,255,255,0.95)'); rg.addColorStop(0.6, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const clouds = [];
{
  const tex = cloudTexture();
  const rng = mulberry32(77);
  for (let i = 0; i < 10; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.55 + rng() * 0.3, depthWrite: false, fog: false }));
    sp.position.set((rng() * 2 - 1) * 260, 60 + rng() * 40, (rng() * 2 - 1) * 260);
    const s = 50 + rng() * 70; sp.scale.set(s, s * 0.45, 1);
    sp.userData.v = 0.6 + rng() * 0.8;
    clouds.push(sp); scene.add(sp);
  }
}

// ---------- 风动着色器注入 ----------
const uTime = { value: 0 };
function makeSway(mat, amp) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uSway = { value: amp };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uSway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 ipos = vec3(0.0);
        #endif
        float phase = uTime * 1.4 + ipos.x * 0.35 + ipos.z * 0.29;
        float amp = uSway * pow(max(transformed.y, 0.0), 1.15);
        transformed.x += sin(phase) * amp;
        transformed.z += cos(phase * 0.83) * amp * 0.6;`);
  };
}

// ---------- 程序化贴图 ----------
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const barkTex = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#6e4230'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * w, wd = 1 + Math.random() * 3;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(60,32,22,0.5)' : 'rgba(150,95,70,0.35)';
    g.fillRect(x, 0, wd, h);
  }
  for (let i = 0; i < 14; i++) { // 红杉特有的纤维状纵向条纹
    const x = Math.random() * w;
    g.fillStyle = 'rgba(40,20,14,0.6)'; g.fillRect(x, Math.random() * h * 0.3, 2 + Math.random() * 2, h * (0.4 + Math.random() * 0.6));
  }
}, [2, 4]);

const grassTex = canvasTex(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 11; i++) {
    const x0 = 3 + i * 5.6 + Math.random() * 3, tip = 3 + Math.random() * 8;
    g.strokeStyle = ['#5da345', '#6fb04f', '#4c8f38'][i % 3];
    g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(x0, h);
    g.quadraticCurveTo(x0 + (Math.random() * 8 - 4), h * 0.5, x0 + tip - 4, 3 + Math.random() * 9);
    g.stroke();
  }
});
const fernTex = canvasTex(128, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#2f6b33'; g.lineWidth = 3;
  for (let f = 0; f < 7; f++) {
    const a = -Math.PI / 2 + (f - 3) * 0.42, len = 46 + Math.random() * 16;
    const cx = 64, cy = 122, ex = cx + Math.cos(a) * len, ey = cy + Math.sin(a) * len;
    g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx + Math.cos(a) * len * 0.5, cy + Math.sin(a) * len * 0.55 - 8, ex, ey); g.stroke();
    g.lineWidth = 1.6;
    for (let s = 1; s <= 6; s++) {
      const t = s / 7, px = cx + (ex - cx) * t, py = cy + (ey - cy) * t;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px - 7 * (1 - t * 0.4), py - 3); g.stroke();
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + 7 * (1 - t * 0.4), py - 3); g.stroke();
    }
    g.lineWidth = 3;
  }
});
const flowerTex = canvasTex(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#3c7a30'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(32, 64); g.lineTo(32, 34); g.stroke();
  const cols = ['#fff6f8', '#ffd7e8', '#e6d4ff', '#fff3b8'];
  g.fillStyle = cols[Math.floor(Math.random() * cols.length)];
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    g.beginPath(); g.arc(32 + Math.cos(a) * 8, 26 + Math.sin(a) * 8, 6.5, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#ffcf4d'; g.beginPath(); g.arc(32, 26, 4.5, 0, Math.PI * 2); g.fill();
});
const glowTex = canvasTex(64, 64, (g) => {
  const rg = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  rg.addColorStop(0, 'rgba(255,244,180,1)'); rg.addColorStop(0.4, 'rgba(255,230,120,0.55)'); rg.addColorStop(1, 'rgba(255,220,100,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
});

// ---------- 几何工具：合并两个平面为交叉面片 ----------
function crossPlanes(w, h) {
  const p1 = new THREE.PlaneGeometry(w, h); p1.translate(0, h / 2, 0);
  const p2 = new THREE.PlaneGeometry(w, h); p2.translate(0, h / 2, 0); p2.rotateY(Math.PI / 2);
  const merge = (a, b) => {
    const g = new THREE.BufferGeometry();
    const pos = [], nor = [], uv = [], idx = [];
    for (const src of [a, b]) {
      const base = pos.length / 3;
      pos.push(...src.attributes.position.array);
      nor.push(...src.attributes.normal.array);
      uv.push(...src.attributes.uv.array);
      for (let i = 0; i < src.index.count; i++) idx.push(src.index.getX(i) + base);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };
  return merge(p1, p2);
}

// ---------- 地形 ----------
const rng = mulberry32(20261212);
{
  const geo = new THREE.PlaneGeometry(220, 220, 120, 120);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(), cTmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    cGrass.setHSL(0.29 + Math.sin(x * 0.07 + z * 0.05) * 0.015, 0.42, 0.30 + Math.sin(x * 0.31) * Math.cos(z * 0.27) * 0.045);
    if (isOnPath(x, z)) cGrass.set('#8a6a48').offsetHSL(0, 0, (Math.sin(x * 3.7) * Math.sin(z * 4.1)) * 0.03);
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (dl < LAKE.r + 3 && h < 0.6) cGrass.lerp(cTmp.set('#9a8a5e'), Math.min(1, (LAKE.r + 3 - dl) / 5));
    if (h < WATER_LEVEL) cGrass.lerp(cTmp.set('#4a4436'), 0.7);
    colors[i * 3] = cGrass.r; colors[i * 3 + 1] = cGrass.g; colors[i * 3 + 2] = cGrass.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
}

// ---------- 湖水 ----------
const waterMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: { uTime: uTime },
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `
    uniform float uTime; varying vec3 vW;
    void main(){
      vec2 p = vW.xz * 0.55;
      float w1 = sin(p.x * 1.4 + uTime * 1.1) * sin(p.y * 1.8 - uTime * 0.8);
      float w2 = sin((p.x + p.y) * 2.6 + uTime * 1.7);
      vec3 viewDir = normalize(vW - cameraPosition);
      float fres = pow(1.0 - max(viewDir.y, 0.0), 2.2);
      vec3 deep = vec3(0.05,0.26,0.24), sky = vec3(0.62,0.80,0.88);
      vec3 col = mix(deep, sky, fres * 0.85);
      col += vec3(1.0) * pow(max(w1 * w2, 0.0), 6.0) * 0.5;
      gl_FragColor = vec4(col, 0.88);
    }`,
});
{
  const water = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r * 0.99, 48), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(LAKE.x, WATER_LEVEL, LAKE.z);
  scene.add(water);
}

// ---------- 植被与岩石（实例化） ----------
const colliders = []; // {x,z,r}
function setInstances(mesh, items, colorJitter = 0, tint = null) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const c = new THREE.Color();
  items.forEach((it, i) => {
    e.set(0, it.rot ?? 0, 0); q.setFromEuler(e);
    m.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.sx ?? 1, it.sy ?? 1, it.sx ?? 1));
    mesh.setMatrixAt(i, m);
    if (colorJitter) {
      c.set(tint || '#ffffff');
      c.offsetHSL((rng() - 0.5) * 0.05, (rng() - 0.5) * 0.15, (rng() - 0.5) * colorJitter);
      mesh.setColorAt(i, c);
    }
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
}

// 巨型红杉
const redwoods = scatterPositions(rng, 46, { minGap: 10, avoidPath: true });
{
  const trunkGeo = new THREE.CylinderGeometry(0.5, 1.7, 1, 9, 1);
  trunkGeo.translate(0, 0.5, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ map: barkTex });
  const items = redwoods.map(t => {
    const H = 26 + rng() * 18;
    colliders.push({ x: t.x, z: t.z, r: 1.7 });
    return { x: t.x, y: t.y - 0.3, z: t.z, sy: H, sx: 0.8 + rng() * 0.5, rot: rng() * Math.PI * 2 };
  });
  setInstances(new THREE.InstancedMesh(trunkGeo, trunkMat, items.length), items);

  const foliageMat = new THREE.MeshLambertMaterial({ color: '#4a8a52', emissive: '#12240f', emissiveIntensity: 0.5 });
  makeSway(foliageMat, 0.05);
  const layers = [
    { r: 4.4, h: 7.5, f: 0.50 }, { r: 3.3, h: 6.5, f: 0.66 }, { r: 2.2, h: 6.0, f: 0.82 },
  ];
  for (const L of layers) {
    const g = new THREE.ConeGeometry(L.r, L.h, 8); g.translate(0, L.h / 2, 0);
    // 树冠层高直接取树干实例的缩放，保证与树干对齐
    const hi = redwoods.map((t, i) => items[i].sy);
    const liItems = redwoods.map((t, i) => ({
      x: t.x, y: t.y + hi[i] * L.f, z: t.z, rot: rng() * Math.PI * 2, sx: 0.85 + rng() * 0.4, sy: 0.9 + rng() * 0.3,
    }));
    setInstances(new THREE.InstancedMesh(g, foliageMat, liItems.length), liItems, 0.08, '#4a8a52');
  }
  // 树下阴影盘
  const discGeo = new THREE.CircleGeometry(1, 14); discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({ color: '#16240f', transparent: true, opacity: 0.22, depthWrite: false });
  const di = redwoods.map(t => ({ x: t.x, y: t.y + 0.03, z: t.z, sx: 3.4 + rng() * 1.6, sy: 1, rot: 0 }));
  setInstances(new THREE.InstancedMesh(discGeo, discMat, di.length), di);
}

// 松树
{
  const spots = scatterPositions(rng, 70, { minGap: 5, avoidPath: true });
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 1, 6, 1); trunkGeo.translate(0, 0.5, 0);
  const items = spots.map(t => {
    const H = 7 + rng() * 7;
    colliders.push({ x: t.x, z: t.z, r: 0.5 });
    return { x: t.x, y: t.y - 0.2, z: t.z, sy: H, sx: 1, rot: rng() * Math.PI * 2 };
  });
  setInstances(new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: '#5a3a28' }), items.length), items);
  const folMat = new THREE.MeshLambertMaterial({ color: '#4a8a63', emissive: '#0f2018', emissiveIntensity: 0.5 });
  makeSway(folMat, 0.04);
  const layers = [{ r: 1.9, h: 3.4, f: 0.42 }, { r: 1.5, h: 3.0, f: 0.62 }, { r: 1.0, h: 2.6, f: 0.82 }];
  for (const L of layers) {
    const g = new THREE.ConeGeometry(L.r, L.h, 7); g.translate(0, L.h / 2, 0);
    const li = spots.map((t, i) => ({ x: t.x, y: t.y + items[i].sy * L.f, z: t.z, rot: rng() * Math.PI * 2, sx: 0.9 + rng() * 0.3, sy: 0.9 + rng() * 0.3 }));
    setInstances(new THREE.InstancedMesh(g, folMat, li.length), li, 0.09, '#4a8a63');
  }
  const discGeo = new THREE.CircleGeometry(1, 12); discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({ color: '#16240f', transparent: true, opacity: 0.18, depthWrite: false });
  const di = spots.map(t => ({ x: t.x, y: t.y + 0.03, z: t.z, sx: 1.4 + rng() * 0.8, sy: 1, rot: 0 }));
  setInstances(new THREE.InstancedMesh(discGeo, discMat, di.length), di);
}

// 草地
{
  const mat = new THREE.MeshLambertMaterial({ map: grassTex, alphaTest: 0.45, side: THREE.DoubleSide });
  makeSway(mat, 0.16);
  const spots = scatterPositions(rng, 2600, {});
  const items = spots.map(t => ({ x: t.x, y: t.y - 0.05, z: t.z, rot: rng() * Math.PI * 2, sx: 0.6 + rng() * 0.7, sy: 0.5 + rng() * 0.7 }));
  setInstances(new THREE.InstancedMesh(crossPlanes(1.0, 0.8), mat, items.length), items, 0.14, '#6a9a4a');
}

// 蕨类
{
  const mat = new THREE.MeshLambertMaterial({ map: fernTex, alphaTest: 0.4, side: THREE.DoubleSide });
  makeSway(mat, 0.10);
  const spots = scatterPositions(rng, 170, { minGap: 1.6, avoidPath: true });
  const items = spots.map(t => ({ x: t.x, y: t.y - 0.05, z: t.z, rot: rng() * Math.PI * 2, sx: 1.2 + rng() * 1.2, sy: 1.1 + rng() * 1.0 }));
  setInstances(new THREE.InstancedMesh(crossPlanes(1.5, 1.3), mat, items.length), items, 0.10, '#3f7a3a');
}

// 花卉
{
  const mat = new THREE.MeshLambertMaterial({ map: flowerTex, alphaTest: 0.4, side: THREE.DoubleSide });
  makeSway(mat, 0.12);
  const spots = scatterPositions(rng, 150, { minGap: 1.4 });
  const items = spots.map(t => ({ x: t.x, y: t.y - 0.05, z: t.z, rot: rng() * Math.PI * 2, sx: 0.8 + rng() * 0.7, sy: 0.8 + rng() * 0.7 }));
  setInstances(new THREE.InstancedMesh(crossPlanes(0.7, 0.7), mat, items.length), items);
}

// 岩石（带苔藓顶）
{
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) * (0.8 + rng() * 0.4), p.getY(i) * (0.6 + rng() * 0.4), p.getZ(i) * (0.8 + rng() * 0.4));
  }
  geo.computeVertexNormals();
  const colors = new Float32Array(p.count * 3);
  const n = geo.attributes.normal, c = new THREE.Color(), moss = new THREE.Color('#5f7d4a'), base = new THREE.Color('#8a8a86');
  for (let i = 0; i < p.count; i++) {
    c.copy(base);
    if (n.getY(i) > 0.45) c.lerp(moss, Math.min(1, (n.getY(i) - 0.45) * 2.4));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const spots = scatterPositions(rng, 55, { minGap: 3, avoidPath: true });
  const items = spots.map(t => {
    const s = 0.5 + rng() * 1.8;
    if (s > 1.2) colliders.push({ x: t.x, z: t.z, r: s * 0.8 });
    return { x: t.x, y: t.y - s * 0.25, z: t.z, rot: rng() * Math.PI * 2, sx: s, sy: s * 0.8 };
  });
  setInstances(new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), items.length), items);
}

// 空心枯木
{
  const logGeo = new THREE.CylinderGeometry(1.0, 1.15, 6, 14, 1, true);
  const logMat = new THREE.MeshLambertMaterial({ map: barkTex, side: THREE.DoubleSide, color: '#8a6a52' });
  for (const [lx, lz, ry] of [[2, -18, 0.6], [-24, 30, -1.2]]) {
    const log = new THREE.Mesh(logGeo, logMat);
    log.rotation.set(0, ry, Math.PI / 2);
    log.position.set(lx, terrainHeight(lx, lz) + 1.0, lz);
    scene.add(log);
    colliders.push({ x: lx, z: lz, r: 1.5 });
  }
}

// ---------- 萤火虫 ----------
let fireflies;
{
  const n = 46, posArr = new Float32Array(n * 3), seeds = [];
  for (let i = 0; i < n; i++) {
    const x = (rng() * 2 - 1) * 95, z = (rng() * 2 - 1) * 95;
    posArr[i * 3] = x; posArr[i * 3 + 1] = terrainHeight(x, z) + 0.8 + rng() * 2.2; posArr[i * 3 + 2] = z;
    seeds.push(rng() * Math.PI * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  fireflies = new THREE.Points(g, new THREE.PointsMaterial({
    color: '#ffe9a0', size: 0.32, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  fireflies.userData.seeds = seeds;
  scene.add(fireflies);
}

// ---------- 收集目标：林间光萤 ----------
const orbs = [];
{
  const spots = orbSpots(rng);
  const orbGeo = new THREE.SphereGeometry(0.26, 12, 10);
  const orbMat = new THREE.MeshBasicMaterial({ color: '#fff3b0' });
  spots.forEach((s, i) => {
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(orbGeo, orbMat));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(2.4, 2.4, 1);
    grp.add(glow);
    grp.position.set(s.x, s.y, s.z);
    grp.userData = { baseY: s.y, phase: i * 0.7, collected: false, glow };
    orbs.push(grp); scene.add(grp);
  });
}

// ---------- 玩家与操控 ----------
const player = {
  x: pathX(80), z: 80, yaw: Math.PI, pitch: -0.05,
  eyeY: 1.7, speed: 6.2,
};
const keys = { f: false, b: false, l: false, r: false };
// 键位映射：W 前 / S 后 / A 左 / D 右（方向不许反）
const keyMap = {
  KeyW: 'f', ArrowUp: 'f',
  KeyS: 'b', ArrowDown: 'b',
  KeyA: 'l', ArrowLeft: 'l',   // A = 左移
  KeyD: 'r', ArrowRight: 'r',  // D = 右移
};
addEventListener('keydown', e => { const k = keyMap[e.code]; if (k) { keys[k] = true; e.preventDefault(); } });
addEventListener('keyup', e => { const k = keyMap[e.code]; if (k) keys[k] = false; });

// 鼠标：点击锁定视角，拖动也可用
renderer.domElement.addEventListener('click', () => {
  if (!isTouch && state.playing && document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock?.();
  }
});
addEventListener('mousemove', e => {
  if (document.pointerLockElement === renderer.domElement) {
    player.yaw -= e.movementX * 0.0024;
    player.pitch = Math.max(-1.25, Math.min(1.25, player.pitch - e.movementY * 0.0024));
  }
});

// 触屏：左半屏摇杆移动，右半屏滑动转视角
const joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
const look = { id: null, x: 0, y: 0 };
addEventListener('touchstart', e => {
  for (const t of e.changedTouches) {
    if (!state.playing) continue;
    if (t.clientX < innerWidth / 2 && !joy.active) {
      joy.active = true; joy.id = t.identifier; joy.ox = t.clientX; joy.oy = t.clientY; joy.dx = joy.dy = 0;
    } else if (look.id === null) {
      look.id = t.identifier; look.x = t.clientX; look.y = t.clientY;
    }
  }
}, { passive: true });
addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (joy.active && t.identifier === joy.id) {
      joy.dx = Math.max(-1, Math.min(1, (t.clientX - joy.ox) / 48));
      joy.dy = Math.max(-1, Math.min(1, (t.clientY - joy.oy) / 48));
    } else if (t.identifier === look.id) {
      player.yaw -= (t.clientX - look.x) * 0.005;
      player.pitch = Math.max(-1.25, Math.min(1.25, player.pitch - (t.clientY - look.y) * 0.005));
      look.x = t.clientX; look.y = t.clientY;
    }
  }
}, { passive: true });
addEventListener('touchend', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === joy.id) { joy.active = false; joy.id = null; joy.dx = joy.dy = 0; }
    if (t.identifier === look.id) look.id = null;
  }
}, { passive: true });

// 碰撞：把玩家推出树干/岩石
function resolveCollision(px, pz) {
  const pr = 0.45;
  for (const c of colliders) {
    const dx = px - c.x, dz = pz - c.z, d = Math.hypot(dx, dz), min = c.r + pr;
    if (d < min && d > 1e-4) { px = c.x + dx / d * min; pz = c.z + dz / d * min; }
  }
  return [px, pz];
}

// ---------- 音效（程序化） ----------
let audio = null;
function initAudio() {
  if (audio) return;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
  // 风：循环噪声 + 低通 + 缓慢起伏
  const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
  const windGain = ctx.createGain(); windGain.gain.value = 0.045;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.025;
  lfo.connect(lfoGain); lfoGain.connect(windGain.gain);
  noise.connect(lp); lp.connect(windGain); windGain.connect(master);
  noise.start(); lfo.start();
  audio = { ctx, master };
  scheduleBird();
}
function chirp(freq, t0, dur, vol) {
  const { ctx, master } = audio;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(freq, t0);
  o.frequency.exponentialRampToValueAtTime(freq * 1.4, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function scheduleBird() {
  if (!audio) return;
  const t = audio.ctx.currentTime + 2 + Math.random() * 6;
  const notes = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < notes; i++) chirp(2200 + Math.random() * 1400, t + i * 0.14, 0.09, 0.05);
  setTimeout(scheduleBird, (t - audio.ctx.currentTime + 3 + Math.random() * 7) * 1000);
}
function chime() {
  if (!audio) return;
  const t = audio.ctx.currentTime;
  chirp(880, t, 0.22, 0.14); chirp(1318, t + 0.09, 0.3, 0.12);
}

// ---------- 界面状态 ----------
const state = { playing: false, got: 0, startAt: 0 };
const elGot = document.getElementById('got');
const elOverlay = document.getElementById('overlay');
const elEnd = document.getElementById('end');
const elEndStats = document.getElementById('end-stats');

document.getElementById('btn-start').addEventListener('click', () => {
  initAudio();
  elOverlay.style.display = 'none';
  state.playing = true;
  state.startAt = performance.now();
  if (!isTouch) renderer.domElement.requestPointerLock?.();
});
document.getElementById('btn-again').addEventListener('click', () => {
  orbs.forEach(o => { o.userData.collected = false; o.visible = true; });
  state.got = 0; elGot.textContent = `🔆 0/${ORB_COUNT}`;
  elEnd.style.display = 'none';
  state.playing = true; state.startAt = performance.now();
});
document.getElementById('btn-mute').addEventListener('click', e => {
  if (!audio) return;
  const on = audio.master.gain.value > 0;
  audio.master.gain.value = on ? 0 : 1;
  e.currentTarget.textContent = on ? '🔇' : '🔊';
});
document.getElementById('btn-fs').addEventListener('click', () => {
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
});
// 测试通道：?autostart 直接进入场景（无声），供自动化冒烟用
if (new URLSearchParams(location.search).has('autostart')) {
  elOverlay.style.display = 'none';
  state.playing = true;
  state.startAt = performance.now();
}
// 调试句柄：自动化测试读取玩家位置与状态
window.__rw = { player, state, orbs };

function finish() {
  state.playing = false;
  const secs = Math.round((performance.now() - state.startAt) / 1000);
  const best = Number(localStorage.getItem('redwood-best') || 0);
  const isBest = !best || secs < best;
  if (isBest) localStorage.setItem('redwood-best', secs);
  elEndStats.textContent = `用时 ${secs} 秒${isBest ? ' · 新纪录！' : ` · 最佳 ${Math.min(best, secs)} 秒`}`;
  elEnd.style.display = 'flex';
  if (document.pointerLockElement) document.exitPointerLock();
}

// ---------- 主循环 ----------
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  uTime.value += dt;

  // 移动（A 左 D 右由 computeMove 保证）
  let mx = 0, mz = 0;
  if (state.playing) {
    if (isTouch && (joy.dx || joy.dy)) {
      // 摇杆直接按相机系换算：上推前进，右推右移
      const f = -joy.dy, r = joy.dx;
      const fwd = { x: -Math.sin(player.yaw), z: -Math.cos(player.yaw) };
      const rgt = { x: Math.cos(player.yaw), z: -Math.sin(player.yaw) };
      mx = fwd.x * f + rgt.x * r; mz = fwd.z * f + rgt.z * r;
      const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    } else {
      const mv = computeMove(keys, player.yaw);
      mx = mv.x; mz = mv.z;
    }
  }
  if (mx || mz) {
    let nx = player.x + mx * player.speed * dt;
    let nz = player.z + mz * player.speed * dt;
    [nx, nz] = resolveCollision(nx, nz);
    const lim = 106;
    player.x = Math.max(-lim, Math.min(lim, nx));
    player.z = Math.max(-lim, Math.min(lim, nz));
  }
  const groundH = terrainHeight(player.x, player.z);
  const eyeTarget = groundH < WATER_LEVEL ? WATER_LEVEL + 1.25 : groundH + 1.7;
  player.eyeY += (eyeTarget - player.eyeY) * Math.min(1, dt * 8);
  camera.position.set(player.x, player.eyeY, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  sky.position.copy(camera.position);

  // 云漂移
  for (const c of clouds) {
    c.position.x += c.userData.v * dt;
    if (c.position.x > 300) c.position.x = -300;
  }

  // 萤火虫飘动
  {
    const p = fireflies.geometry.attributes.position, seeds = fireflies.userData.seeds;
    for (let i = 0; i < seeds.length; i++) {
      p.setY(i, p.getY(i) + Math.sin(uTime.value * 1.3 + seeds[i]) * 0.0035);
      p.setX(i, p.getX(i) + Math.cos(uTime.value * 0.7 + seeds[i]) * 0.003);
    }
    p.needsUpdate = true;
  }

  // 光萤浮动与收集
  for (const o of orbs) {
    if (o.userData.collected) continue;
    o.position.y = o.userData.baseY + Math.sin(uTime.value * 1.6 + o.userData.phase) * 0.25;
    o.rotation.y += dt * 1.5;
    if (state.playing) {
      const d = Math.hypot(o.position.x - player.x, o.position.z - player.z);
      if (d < 2.2 && Math.abs(o.position.y - player.eyeY) < 4) {
        o.userData.collected = true; o.visible = false;
        state.got++; elGot.textContent = `🔆 ${state.got}/${ORB_COUNT}`;
        chime();
        if (state.got >= ORB_COUNT) finish();
      }
    }
  }

  renderer.render(scene, camera);
}
animate();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
