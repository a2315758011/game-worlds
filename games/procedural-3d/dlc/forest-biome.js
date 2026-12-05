// dlc/forest-biome.js — 山毛榉森林生物群系（单人沙盒新地图主题）
// 观感方向致敬 akella《Nest: under the beeches》（Codevember 2026 第24天）：
// 层叠树冠 / 体积耶稣光 / 漂浮光尘 / 盘旋猛禽 / 实时季节切换（秋冬落叶飘雪）。
// 全部代码从零实现，未复制其任何源码。
// 树木：Quaternius「Stylized Nature Megakit」白桦模型（CC0 1.0 公有领域，无许可负担），
//   减面后几何数据内置于 dlc/forest-tree-data.js，贴图在 assets/forest/（见该目录 COLLECTION.md）。
// 接线：index.html 沙盒分支 ?biome=forest 时
//   import('./dlc/forest-biome.js') → initForestBiome({THREE,scene,sun,mats,skyMat,SB_SIZE,SB_MAP_ID,toast})
// 自持 rAF；季节指数趋近过渡（约2-3秒）；无 document 环境（桩测试）自动跳过 UI/rAF/贴图。
// 树木为纯景观：不进 pickables、无碰撞，不影响建造/联机/存档链路。

import { treeMeshes } from './forest-tree-data.js';

export function initForestBiome(ctx) {
  const { THREE, scene, sun, mats } = ctx;
  const skyMat = ctx.skyMat || null;
  const S = Math.min(300, Math.max(40, Math.round(Number(ctx.SB_SIZE) || 120)));
  const HALF = S / 2;
  const mapId = String(ctx.SB_MAP_ID || 'x');
  const toast = ctx.toast || (() => {});
  const hasDoc = typeof document !== 'undefined' && typeof requestAnimationFrame === 'function';

  // ---------- 可复现随机（同一张地图每次进入森林布局一致） ----------
  let _seed = 0;
  for (let i = 0; i < mapId.length; i++) _seed = (_seed * 31 + mapId.charCodeAt(i)) >>> 0;
  _seed = (_seed ^ 0x9e3779b9) >>> 0;
  const rnd = () => { _seed = (_seed * 1664525 + 1013904223) >>> 0; return _seed / 4294967296; };

  const group = new THREE.Group();
  group.name = 'forestBiome';
  scene.add(group);

  // ---------- 季节调色板 ----------
  const SEASONS = {
    spring: { fog: 0xdcefe0, skyHor: 0xe4f2e6, skyZen: 0x5f9cc9, sunC: 0xfff0c8, sunI: 2.3, grass: 0x7fae66, canopyScale: 1, dust: 0.5, snow: 0, ray: 0xfff6dd, rayI: 0.9 },
    summer: { fog: 0xcfe4ea, skyHor: 0xd8ecef, skyZen: 0x4f8ecb, sunC: 0xffe3b8, sunI: 2.45, grass: 0x739b62, canopyScale: 1, dust: 1, snow: 0, ray: 0xfff2cc, rayI: 1 },
    autumn: { fog: 0xe8d6ae, skyHor: 0xf0dcb0, skyZen: 0x6f93c0, sunC: 0xffd9a0, sunI: 2.15, grass: 0x9a9a58, canopyScale: 0.96, dust: 0.8, snow: 0, ray: 0xffdf9e, rayI: 1.1 },
    winter: { fog: 0xd7e0ea, skyHor: 0xe2e9f2, skyZen: 0x9db8d6, sunC: 0xe8f0f8, sunI: 1.55, grass: 0xdfe6ec, canopyScale: 0.05, dust: 0.15, snow: 1, ray: 0xdfe9f5, rayI: 0.55 },
  };

  // ---------- 环境当前值（指数趋近目标季节） ----------
  const env = {
    fog: new THREE.Color(SEASONS.summer.fog), skyHor: new THREE.Color(SEASONS.summer.skyHor),
    skyZen: new THREE.Color(SEASONS.summer.skyZen), sunC: new THREE.Color(SEASONS.summer.sunC),
    sunI: SEASONS.summer.sunI, grass: new THREE.Color(SEASONS.summer.grass),
    canopyScale: 1, dust: 1, snow: 0, ray: new THREE.Color(SEASONS.summer.ray), rayI: 1,
  };
  let target = 'summer';
  const origGrass = mats && mats.grass ? mats.grass.color.clone() : null;
  const origFog = scene.fog ? scene.fog.color.clone() : null;
  const origFogNear = scene.fog ? scene.fog.near : null;
  const origFogFar = scene.fog ? scene.fog.far : null;
  // Nest向：雾收近，林间空气感（薄雾弥漫）
  if (scene.fog) { scene.fog.near = S * 0.18; scene.fog.far = S * 0.8 + 30; }
  const origBg = scene.background && scene.background.isColor ? scene.background.clone() : null;
  const origSunC = sun ? sun.color.clone() : null;
  const origSunI = sun ? sun.intensity : 0;
  const origSkyHor = skyMat ? skyMat.uniforms.horizonColor.value.clone() : null;
  const origSkyZen = skyMat ? skyMat.uniforms.topColor.value.clone() : null;

  // ---------- 真实树模型（CC0 白桦，5变体实例化） ----------
  const TREES = Math.max(400, Math.min(7000, Math.round(S * S / 12)));
  const CLEAR_R = 9; // 出生点空地
  const treePos = new Float32Array(TREES * 2);   // x,z
  const treeH = new Float32Array(TREES);         // 树高（米）
  let nTree = 0;
  for (let i = 0; i < TREES * 3 && nTree < TREES; i++) {
    const x = (rnd() * 2 - 1) * (HALF - 1.5), z = (rnd() * 2 - 1) * (HALF - 1.5);
    if (Math.hypot(x, z) < CLEAR_R) continue;
    treePos[nTree * 2] = x; treePos[nTree * 2 + 1] = z;
    treeH[nTree] = 12 + rnd() * 8;
    nTree++;
  }

  // 模型高约13.3米，按目标树高换算缩放
  const MODEL_H = 13.3;
  const variants = new Map(); // variant -> {trunk, leaf}
  for (const m of treeMeshes()) {
    if (!variants.has(m.variant)) variants.set(m.variant, {});
    variants.get(m.variant)[m.leaf ? 'leaf' : 'trunk'] = m;
  }
  const N_VAR = variants.size;

  function buildGeo(m, recenter) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
    g.setIndex(new THREE.BufferAttribute(m.index, 1));
    g.computeVertexNormals();
    if (recenter) g.translate(-m.center[0], -m.center[1], -m.center[2]);
    return g;
  }

  // 贴图（浏览器异步加载；桩环境用纯色兜底）
  const texLoader = hasDoc ? new THREE.TextureLoader() : null;
  const texURL = f => new URL('../assets/forest/' + f, import.meta.url).href;
  function loadTex(file, srgb) {
    if (!texLoader) return null;
    const t = texLoader.load(texURL(file));
    if (srgb && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const barkMap = loadTex('bark.jpg', true);
  const barkNormal = loadTex('bark-normal.jpg', false);
  const leafMap = loadTex('leaves.png', true);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, map: barkMap, normalMap: barkNormal });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, map: leafMap, side: THREE.DoubleSide, alphaTest: 0.2 });

  // 每变体实例分桶
  const buckets = Array.from({ length: N_VAR }, () => []);
  for (let i = 0; i < nTree; i++) buckets[i % N_VAR].push(i);

  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  const _c = new THREE.Vector3();
  const trunkMeshes = [], leafMeshes = [];
  let leafTris = 0;
  for (let v = 0; v < N_VAR; v++) {
    const vm = variants.get(v + 1);
    if (!vm || !vm.trunk || !vm.leaf) continue;
    const list = buckets[v];
    if (!list.length) continue;
    const count = list.length;

    // 树干：枢轴在树根
    const tg = buildGeo(vm.trunk, false);
    const trunks = new THREE.InstancedMesh(tg, trunkMat, count);
    trunks.castShadow = true; trunks.frustumCulled = false;

    // 树叶：几何重定位到树冠中心，缩放绕中心收放（冬季落叶缩没）
    const lg = buildGeo(vm.leaf, true);
    const leaves = new THREE.InstancedMesh(lg, leafMat, count);
    leaves.castShadow = true; leaves.frustumCulled = false;

    for (let k = 0; k < count; k++) {
      const i = list[k];
      const h = treeH[i], s = h / MODEL_H;
      const x = treePos[i * 2], z = treePos[i * 2 + 1];
      _e.set((rnd() - 0.5) * 0.05, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.05);
      _q.setFromEuler(_e);
      // 树干
      _p.set(x, 0, z); _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      trunks.setMatrixAt(k, _m);
      const g2 = 0.82 + rnd() * 0.16;
      trunks.setColorAt(k, new THREE.Color(g2, g2, g2 * 0.97));
      // 树叶：位置=树根+旋转后的冠心偏移，缩放绕冠心
      _c.set(vm.leaf.center[0] * s, vm.leaf.center[1] * s, vm.leaf.center[2] * s).applyQuaternion(_q);
      _p.set(x + _c.x, _c.y, z + _c.z);
      _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      leaves.setMatrixAt(k, _m);
    }
    group.add(trunks); group.add(leaves);
    trunkMeshes.push(trunks); leafMeshes.push(leaves);
    leafTris += vm.leaf.indexCount / 3;
  }

  // 季节叶色（白贴图 × 实例色）
  const NL = nTree;
  const colSpring = new Float32Array(NL * 3), colSummer = new Float32Array(NL * 3), colAutumn = new Float32Array(NL * 3), colWinter = new Float32Array(NL * 3);
  const colNow = new Float32Array(NL * 3);
  const AUTUMN_P = [[0.85, 0.63, 0.2], [0.79, 0.44, 0.18], [0.71, 0.27, 0.12], [0.88, 0.7, 0.24]];
  const leafMeshesOffset = new Map(); // leafMesh -> 在调色板数组中的实例偏移
  {
    let k = 0;
    for (const leaves of leafMeshes) {
      leafMeshesOffset.set(leaves, k);
      for (let j = 0; j < leaves.count; j++, k++) {
        const jit = 0.9 + rnd() * 0.2;
        const sp = [0.62 * jit, 0.78 * jit, 0.4 * jit];       // 春·嫩绿
        const su = [0.26 * jit, 0.46 * jit, 0.22 * jit];      // 夏·浓郁深绿
        const au = AUTUMN_P[(rnd() * AUTUMN_P.length) | 0];   // 秋·金橙红
        const wi = [0.38, 0.33, 0.26];                        // 冬·残褐
        colSpring.set(sp, k * 3); colSummer.set(su, k * 3); colAutumn.set(au, k * 3); colWinter.set(wi, k * 3);
        colNow.set(su, k * 3);
      }
    }
  }
  let lastAppliedScale = 1;
  function applyCanopyScale(f) {
    for (const leaves of leafMeshes) {
      for (let j = 0; j < leaves.count; j++) {
        leaves.getMatrixAt(j, _m);
        _m.decompose(_p, _q, _s);
        _s.set(_s.x * f, _s.y * f, _s.z * f); // 缩放绕冠心收放（位置不变）
        _m.compose(_p, _q, _s);
        leaves.setMatrixAt(j, _m);
      }
      leaves.instanceMatrix.needsUpdate = true;
    }
    lastAppliedScale = f;
  }
  applyCanopyScale(1);
  // 初始叶色 = 夏季调色板
  for (const leaves of leafMeshes) {
    for (let j = 0; j < leaves.count; j++) {
      const k = leafMeshesOffset.get(leaves) + j;
      leaves.setColorAt(j, new THREE.Color(colNow[k * 3], colNow[k * 3 + 1], colNow[k * 3 + 2]));
    }
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  }

  // ---------- 体积耶稣光：林间光柱（加法混合斜面板，Nest向加粗提亮） ----------
  const rays = [];
  const N_RAY = Math.max(10, Math.min(26, Math.round(S / 10)));
  for (let i = 0; i < N_RAY; i++) {
    const w = 3 + rnd() * 3.5, h = 16 + rnd() * 12;
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff2cc, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    ray.position.set((rnd() * 2 - 1) * HALF * 0.92, h * 0.42 + 1.5, (rnd() * 2 - 1) * HALF * 0.92);
    ray.rotation.set(-0.4 + rnd() * 0.12, rnd() * Math.PI, 0.34 + rnd() * 0.14);
    ray.userData.phase = rnd() * Math.PI * 2;
    ray.userData.base = 0.08 + rnd() * 0.09;
    rays.push(ray); group.add(ray);
  }

  // ---------- 林间薄雾：贴地漂移的软雾片（体积感替代，一次绘制一层） ----------
  const mists = [];
  if (hasDoc) {
    const mistCanvas = document.createElement('canvas');
    mistCanvas.width = mistCanvas.height = 128;
    const g = mistCanvas.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.32)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    const mistTex = new THREE.CanvasTexture(mistCanvas);
    const N_MIST = Math.max(8, Math.min(20, Math.round(S / 14)));
    for (let i = 0; i < N_MIST; i++) {
      const w = 16 + rnd() * 26;
      const mat = new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: 0.05 + rnd() * 0.07, depthWrite: false, fog: false, color: 0xeef4f2 });
      const mist = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (0.6 + rnd() * 0.4)), mat);
      mist.rotation.x = -Math.PI / 2;
      mist.rotation.z = rnd() * Math.PI;
      mist.position.set((rnd() * 2 - 1) * HALF, 0.5 + rnd() * 2.2, (rnd() * 2 - 1) * HALF);
      mist.userData = { phase: rnd() * Math.PI * 2, base: mat.opacity, sp: 0.15 + rnd() * 0.3 };
      mists.push(mist); group.add(mist);
    }
  }

  // ---------- 光尘 / 飘雪：一套粒子两种性格（冬化雪） ----------
  const P_COUNT = 14000;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(P_COUNT * 3), pSeed = new Float32Array(P_COUNT * 2);
  for (let i = 0; i < P_COUNT; i++) {
    pPos[i * 3] = (rnd() * 2 - 1) * HALF; pPos[i * 3 + 1] = rnd() * 26; pPos[i * 3 + 2] = (rnd() * 2 - 1) * HALF;
    pSeed[i * 2] = rnd() * Math.PI * 2; pSeed[i * 2 + 1] = 0.5 + rnd() * 1.1;
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ color: 0xfff2cf, size: 0.13, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
  const motes = new THREE.Points(pGeo, pMat);
  motes.frustumCulled = false;
  group.add(motes);

  // ---------- 落叶（秋）：树冠飘落 ----------
  const L_COUNT = 520;
  const lGeo = new THREE.BufferGeometry();
  const lPos = new Float32Array(L_COUNT * 3), lCol = new Float32Array(L_COUNT * 3), lSeed = new Float32Array(L_COUNT * 2);
  for (let i = 0; i < L_COUNT; i++) {
    const ti = (rnd() * nTree) | 0;
    lPos[i * 3] = treePos[ti * 2] + (rnd() - 0.5) * 4; lPos[i * 3 + 1] = treeH[ti] * (0.7 + rnd() * 0.5); lPos[i * 3 + 2] = treePos[ti * 2 + 1] + (rnd() - 0.5) * 4;
    const c = AUTUMN_P[(rnd() * AUTUMN_P.length) | 0];
    lCol[i * 3] = c[0]; lCol[i * 3 + 1] = c[1]; lCol[i * 3 + 2] = c[2];
    lSeed[i * 2] = rnd() * Math.PI * 2; lSeed[i * 2 + 1] = 0.6 + rnd() * 0.9;
  }
  lGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
  lGeo.setAttribute('color', new THREE.BufferAttribute(lCol, 3));
  const lMat = new THREE.PointsMaterial({ size: 0.28, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
  const leaves = new THREE.Points(lGeo, lMat);
  leaves.frustumCulled = false;
  group.add(leaves);

  // ---------- 猛禽：盘旋滑翔的剪影 ----------
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x1e242c, side: THREE.DoubleSide, fog: true });
  const birds = [];
  for (let i = 0; i < 2; i++) {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.14, 1.1, 4), birdMat);
    body.rotation.z = -Math.PI / 2;
    b.add(body);
    const wingL = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.5), birdMat);
    wingL.position.set(0.75, 0.05, 0); wingL.rotation.y = Math.PI / 2;
    const wingR = wingL.clone(); wingR.position.x = -0.75;
    b.add(wingL); b.add(wingR);
    b.userData = { wingL, wingR, off: i * Math.PI, r: HALF * (0.42 + i * 0.14), h: 19 + i * 3.5, sp: 0.13 - i * 0.03 };
    birds.push(b); group.add(b);
  }

  // ---------- 季节切换 ----------
  const _c1 = new THREE.Color();
  function seasonArr(s) { return s === 'spring' ? colSpring : s === 'autumn' ? colAutumn : s === 'winter' ? colWinter : colSummer; }
  function setSeason(s, instant) {
    if (!SEASONS[s]) return false;
    target = s;
    try { localStorage.setItem('gw3d_forest_season_' + mapId, s); } catch (e) {}
    if (hasDoc && panel) panel.querySelectorAll('[data-s]').forEach(b => { b.style.background = b.dataset.s === s ? '#ffe9a8' : '#fff'; b.style.borderColor = b.dataset.s === s ? '#e8c25a' : '#cbd5dd'; });
    if (instant) { stepSeason(1); }
    if (hasDoc && !instant) toast('森林季节：' + ({ spring: '春', summer: '夏', autumn: '秋', winter: '冬' }[s]) + '（几秒内过渡）');
    return true;
  }
  function stepSeason(k) { // k∈(0,1]：向目标季节趋近一步
    const T = SEASONS[target];
    const lerpC = (c, t) => c.lerp(_c1.set(t), k);
    if (scene.fog) lerpC(scene.fog.color, T.fog);
    if (origBg) lerpC(scene.background, T.fog);
    if (skyMat) { lerpC(skyMat.uniforms.horizonColor.value, T.skyHor); lerpC(skyMat.uniforms.topColor.value, T.skyZen); }
    if (sun) { lerpC(sun.color, T.sunC); sun.intensity += (T.sunI - sun.intensity) * k; }
    if (mats && mats.grass) lerpC(mats.grass.color, T.grass);
    lerpC(env.ray, T.ray); env.rayI += (T.rayI - env.rayI) * k;
    env.dust += (T.dust - env.dust) * k; env.snow += (T.snow - env.snow) * k;
    env.canopyScale += (T.canopyScale - env.canopyScale) * k;
    const ta = seasonArr(target);
    for (let i = 0; i < NL * 3; i++) colNow[i] += (ta[i] - colNow[i]) * k;
    for (const leaves of leafMeshes) leaves.instanceColor.needsUpdate = true;
    pMat.opacity = 0.35 + env.dust * 0.2 + env.snow * 0.45;
    pMat.size = 0.12 + env.snow * 0.1;
    lerpC(pMat.color, env.snow > 0.5 ? 0xffffff : 0xfff2cf);
    lMat.opacity = Math.max(env.dust - 0.55, 0) * 1.6 * (target === 'autumn' ? 1 : 0.35);
    if (Math.abs(env.canopyScale - lastAppliedScale) > 0.004) applyCanopyScale(env.canopyScale);
  }

  // ---------- 每帧更新 ----------
  let elapsed = 0;
  function update(dt) {
    elapsed += dt;
    stepSeason(Math.min(1, dt * 1.8));
    // 光尘/雪：漂浮 + 冬季下落
    const fall = env.snow;
    const arr = pGeo.attributes.position.array;
    for (let i = 0; i < P_COUNT; i++) {
      const ph = pSeed[i * 2], sp = pSeed[i * 2 + 1];
      arr[i * 3] += Math.sin(elapsed * 0.5 + ph) * 0.35 * dt * (0.4 + fall);
      arr[i * 3 + 1] -= (0.15 + sp * fall * 1.15) * dt;
      arr[i * 3 + 2] += Math.cos(elapsed * 0.4 + ph) * 0.3 * dt * (0.4 + fall);
      if (arr[i * 3 + 1] < 0.1) arr[i * 3 + 1] = 24 + rnd() * 4;
      if (arr[i * 3 + 1] > 30) arr[i * 3 + 1] = 0.2;
    }
    pGeo.attributes.position.needsUpdate = true;
    // 落叶
    if (lMat.opacity > 0.02) {
      const la = lGeo.attributes.position.array;
      for (let i = 0; i < L_COUNT; i++) {
        la[i * 3] += Math.sin(elapsed * 1.7 + lSeed[i * 2]) * 0.9 * dt;
        la[i * 3 + 1] -= lSeed[i * 2 + 1] * dt;
        if (la[i * 3 + 1] < 0.15) { const ti = (rnd() * nTree) | 0; la[i * 3] = treePos[ti * 2] + (rnd() - 0.5) * 4; la[i * 3 + 1] = treeH[ti] * (0.7 + rnd() * 0.5); la[i * 3 + 2] = treePos[ti * 2 + 1] + (rnd() - 0.5) * 4; }
      }
      lGeo.attributes.position.needsUpdate = true;
    }
    // 光柱呼吸
    for (const r of rays) r.material.opacity = r.userData.base * env.rayI * (0.75 + 0.25 * Math.sin(elapsed * 0.45 + r.userData.phase));
    for (const r of rays) r.material.color.copy(env.ray);
    // 薄雾漂移
    for (const m of mists) {
      m.position.x += Math.sin(elapsed * m.userData.sp + m.userData.phase) * 0.4 * dt;
      m.position.z += Math.cos(elapsed * m.userData.sp * 0.8 + m.userData.phase) * 0.3 * dt;
      m.material.opacity = m.userData.base * (0.8 + 0.2 * Math.sin(elapsed * 0.3 + m.userData.phase)) * (0.6 + env.dust * 0.4);
      m.material.color.copy(env.fog).lerp(_c1.set(0xffffff), 0.5);
    }
    // 猛禽盘旋
    for (const b of birds) {
      const u = b.userData, a = elapsed * u.sp + u.off;
      b.position.set(Math.cos(a) * u.r, u.h + Math.sin(elapsed * 0.3 + u.off) * 1.4, Math.sin(a) * u.r);
      b.rotation.y = -a;
      const flap = Math.sin(elapsed * 4.2 + u.off) * 0.4;
      u.wingL.rotation.x = flap; u.wingR.rotation.x = -flap;
    }
  }

  // ---------- UI：季节切换面板（沙盒工具条下方） ----------
  let panel = null, rafId = 0;
  if (hasDoc) {
    panel = document.createElement('div');
    panel.id = 'forestSeasonPanel';
    panel.style.cssText = 'position:fixed;right:10px;top:60px;z-index:39;display:flex;gap:5px;padding:5px 8px;border:2px solid #fff;border-radius:12px;background:#fffdf0e8;backdrop-filter:blur(10px);font-size:12px;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif;color:#40536a';
    panel.innerHTML = [['spring', '🌸春'], ['summer', '☀️夏'], ['autumn', '🍂秋'], ['winter', '❄️冬']].map(([s, t]) => `<button data-s="${s}" type="button" style="padding:4px 9px;border-radius:9px;border:1px solid #cbd5dd;background:#fff;cursor:pointer;font-size:12px;color:#40536a">${t}</button>`).join('');
    panel.querySelectorAll('[data-s]').forEach(b => b.onclick = () => setSeason(b.dataset.s, false));
    document.body.appendChild(panel);
    let last = performance.now();
    const loop = now => { rafId = requestAnimationFrame(loop); update(Math.min(0.05, (now - last) / 1000)); last = now; };
    rafId = requestAnimationFrame(loop);
  }

  // ---------- 初始化：恢复上次季节 ----------
  let saved = 'summer';
  try { saved = localStorage.getItem('gw3d_forest_season_' + mapId) || 'summer'; } catch (e) {}
  setSeason(SEASONS[saved] ? saved : 'summer', true);

  return {
    setSeason, getSeason: () => target, update,
    dispose() {
      if (rafId) cancelAnimationFrame(rafId); if (panel) panel.remove(); scene.remove(group);
      for (const t of trunkMeshes.concat(leafMeshes)) { t.geometry.dispose(); if (t.instanceColor) t.instanceColor = null; }
      trunkMat.dispose(); leafMat.dispose();
      if (origGrass && mats && mats.grass) mats.grass.color.copy(origGrass); if (origFog && scene.fog) { scene.fog.color.copy(origFog); if (origFogNear != null) scene.fog.near = origFogNear; if (origFogFar != null) scene.fog.far = origFogFar; } if (origBg) scene.background.copy(origBg); if (sun) { sun.color.copy(origSunC); sun.intensity = origSunI; } if (skyMat) { skyMat.uniforms.horizonColor.value.copy(origSkyHor); skyMat.uniforms.topColor.value.copy(origSkyZen); }
    },
    _diag: () => ({ trees: nTree, variants: N_VAR, leafTris: Math.round(leafTris), rays: rays.length, mists: mists.length, particles: P_COUNT, canopyScale: env.canopyScale, season: target }),
  };
}
