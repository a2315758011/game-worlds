// dlc/forest-biome.js — 山毛榉森林生物群系（单人沙盒新地图主题）
// 观感方向致敬 akella《Nest: under the beeches》（Codevember 2026 第24天）：
// 密林 / 封闭树冠 / 体积耶稣光 / 空气感雾 / 漂浮光尘 / 盘旋猛禽 / 实时季节切换（秋冬落叶飘雪）。
// 全部代码从零实现，未复制其任何源码。
// 植被：Quaternius「Stylized Nature Megakit」（CC0 1.0 公有领域，无许可负担）——
//   白桦5变体 / 枯木 / 灌木3种 / 蕨类 / 草丛 / 三叶草 / 蘑菇 / 石头，几何数据内置 dlc/forest-tree-data.js，
//   贴图在 assets/forest/（见该目录 COLLECTION.md）。
// 接线：index.html 沙盒分支 ?biome=forest 时
//   import('./dlc/forest-biome.js') → initForestBiome({THREE,scene,sun,mats,skyMat,SB_SIZE,SB_MAP_ID,toast})
// 自持 rAF；季节指数趋近过渡（约2-3秒）；无 document 环境（桩测试）自动跳过 UI/rAF/贴图。
// 植被为纯景观：不进 pickables、无碰撞，不影响建造/联机/存档链路。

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

  // ---------- 季节调色板（Nest向：雾更浓偏蓝绿、光束更亮、地面深棕绿腐殖土） ----------
  const SEASONS = {
    spring: { fog: 0xc2d8ce, skyHor: 0xdcebe4, skyZen: 0x5f9cc9, sunC: 0xfff0c8, sunI: 2.3, grass: 0x55663d, dust: 0.5, snow: 0, ray: 0xfff6dd, rayI: 1.3, shrink: { leaf: 1, bush: 1, fern: 1, clover: 1 } },
    summer: { fog: 0xb4d0cc, skyHor: 0xd4e8e6, skyZen: 0x4f8ecb, sunC: 0xffe3b8, sunI: 2.45, grass: 0x4a5c38, dust: 1, snow: 0, ray: 0xfff2cc, rayI: 1.5, shrink: { leaf: 1, bush: 1, fern: 1, clover: 1 } },
    autumn: { fog: 0xd6c9a4, skyHor: 0xe8dcb4, skyZen: 0x6f93c0, sunC: 0xffd9a0, sunI: 2.15, grass: 0x5f5733, dust: 0.8, snow: 0, ray: 0xffdf9e, rayI: 1.4, shrink: { leaf: 1, bush: 1, fern: 1, clover: 1 } },
    winter: { fog: 0xcfd9e2, skyHor: 0xe0e8f0, skyZen: 0x9db8d6, sunC: 0xe8f0f8, sunI: 1.55, grass: 0x6b6d60, dust: 0.15, snow: 1, ray: 0xdfe9f5, rayI: 0.7, shrink: { leaf: 0.05, bush: 0.15, fern: 0.05, clover: 0.1 } },
  };

  // ---------- 环境当前值（指数趋近目标季节） ----------
  const env = {
    fog: new THREE.Color(SEASONS.summer.fog), skyHor: new THREE.Color(SEASONS.summer.skyHor),
    skyZen: new THREE.Color(SEASONS.summer.skyZen), sunC: new THREE.Color(SEASONS.summer.sunC),
    sunI: SEASONS.summer.sunI, grass: new THREE.Color(SEASONS.summer.grass),
    dust: 1, snow: 0, ray: new THREE.Color(SEASONS.summer.ray), rayI: 1.5,
    shrink: { leaf: 1, bush: 1, fern: 1, clover: 1 },
  };
  let target = 'summer';
  const origGrass = mats && mats.grass ? mats.grass.color.clone() : null;
  const origFog = scene.fog ? scene.fog.color.clone() : null;
  const origFogNear = scene.fog ? scene.fog.near : null;
  const origFogFar = scene.fog ? scene.fog.far : null;
  // Nest向：雾收近收浓，林间空气感（薄雾弥漫）
  if (scene.fog) { scene.fog.near = S * 0.12; scene.fog.far = S * 0.6 + 20; }
  const origBg = scene.background && scene.background.isColor ? scene.background.clone() : null;
  const origSunC = sun ? sun.color.clone() : null;
  const origSunI = sun ? sun.intensity : 0;
  const origSkyHor = skyMat ? skyMat.uniforms.horizonColor.value.clone() : null;
  const origSkyZen = skyMat ? skyMat.uniforms.topColor.value.clone() : null;

  // ---------- 模型记录（CC0，按组配对） ----------
  const recs = treeMeshes();
  const byGroup = new Map();
  for (const r of recs) {
    if (!byGroup.has(r.group)) byGroup.set(r.group, []);
    byGroup.get(r.group).push(r);
  }
  const birchTrunks = (byGroup.get('birch') || []).filter(r => !r.leaf);
  const birchLeafs = (byGroup.get('birch') || []).filter(r => r.leaf);
  const N_VAR = Math.min(birchTrunks.length, birchLeafs.length);

  function buildGeo(m, recenter) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
    g.setIndex(new THREE.BufferAttribute(m.index, 1));
    g.computeVertexNormals();
    if (recenter) g.translate(-m.center[0], -m.center[1], -m.center[2]);
    return g;
  }
  // 模型原始高度（米），用于按目标高度换算缩放（逐记录独立计算）
  const geoH = new Map();
  for (const r of recs) {
    let mn = Infinity, mx = -Infinity;
    const p = r.position;
    for (let i = 1; i < p.length; i += 3) { if (p[i] < mn) mn = p[i]; if (p[i] > mx) mx = p[i]; }
    geoH.set(r, Math.max(0.01, mx - mn));
  }

  // ---------- 贴图与材质（按材质键缓存；桩环境跳过贴图） ----------
  const texLoader = hasDoc ? new THREE.TextureLoader() : null;
  const texURL = f => new URL('../assets/forest/' + f, import.meta.url).href;
  function loadTex(file, srgb) {
    if (!texLoader) return null;
    const t = texLoader.load(texURL(file));
    if (srgb && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const MAT_DEF = {
    bark: { map: 'bark.jpg', normal: 'bark-normal.jpg', rough: 0.92 },
    leaf: { map: 'leaves.png', double: true, alpha: 0.2, rough: 0.85 },
    barkdead: { map: 'bark-dead.jpg', normal: 'bark-dead-normal.jpg', rough: 0.95 },
    leafbush1: { map: 'leaves-bush1.png', double: true, alpha: 0.2, rough: 0.85 },
    leafbush2: { map: 'leaves-bush2.png', double: true, alpha: 0.2, rough: 0.85 },
    leafbush3: { map: 'leaves-bush3.png', double: true, alpha: 0.2, rough: 0.85 },
    fern: { map: 'leaves-fern.png', double: true, alpha: 0.2, rough: 0.85 },
    grass: { map: 'grass.png', double: true, alpha: 0.2, rough: 0.85 },
    mush: { map: 'mushrooms.jpg', rough: 0.7 },
    rock: { map: 'rocks.jpg', rough: 0.95 },
    pebble: { map: 'pebbles.jpg', rough: 0.95 },
  };
  const matCache = new Map();
  function matFor(key) {
    if (matCache.has(key)) return matCache.get(key);
    const d = MAT_DEF[key] || {};
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: d.rough || 0.9,
      map: d.map ? loadTex(d.map, true) : null,
      normalMap: d.normal ? loadTex(d.normal, false) : null,
      side: d.double ? THREE.DoubleSide : THREE.FrontSide,
      alphaTest: d.alpha || 0,
    });
    matCache.set(key, m);
    return m;
  }

  // ---------- 散布工具 ----------
  const CLEAR_R = 9; // 出生点空地
  function scatter(n) {
    const pts = [];
    for (let i = 0; i < n * 4 && pts.length < n; i++) {
      const x = (rnd() * 2 - 1) * (HALF - 1.5), z = (rnd() * 2 - 1) * (HALF - 1.5);
      if (Math.hypot(x, z) < CLEAR_R) continue;
      pts.push([x, z]);
    }
    return pts;
  }

  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  const allInst = [];      // 全部 InstancedMesh（dispose 用）
  const tintMeshes = [];   // 可染色的实例网格 {mesh, pal, off}
  const shrinkSets = [];   // 冬季收缩的实例网格 {mesh, cat, base, applied}

  // 通用实例化：rec=模型记录, pts=散布点, hRange=[min,max]目标高度(米), opt={recenter,tint,shrink,bury}
  function buildInstanced(rec, pts, hRange, opt) {
    opt = opt || {};
    const h0 = geoH.get(rec) || 1;
    const g = buildGeo(rec, opt.recenter);
    const mesh = new THREE.InstancedMesh(g, matFor(rec.mat), pts.length);
    mesh.frustumCulled = false;
    mesh.castShadow = !!opt.shadow;
    for (let k = 0; k < pts.length; k++) {
      const h = hRange[0] + rnd() * (hRange[1] - hRange[0]);
      const s = h / h0;
      const [x, z] = pts[k];
      _e.set((rnd() - 0.5) * 0.06, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.06);
      _q.setFromEuler(_e);
      const y = opt.recenter ? rec.center[1] * s : -(opt.bury ? rnd() * 0.12 * s : 0);
      _p.set(x, y, z); _s.set(s, s, s);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(k, _m);
      if (opt.gray) { const g2 = 0.82 + rnd() * 0.16; mesh.setColorAt(k, new THREE.Color(g2, g2, g2 * 0.97)); }
    }
    if (opt.recenter || opt.gray) { if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    if (opt.shrink) {
      shrinkSets.push({ mesh, cat: opt.shrink, base: Float32Array.from(mesh.instanceMatrix.array), applied: 1 });
    }
    group.add(mesh);
    allInst.push(mesh);
    return mesh;
  }

  // ---------- 季节调色板（白贴图 × 实例色；分类别独立过渡） ----------
  const AUTUMN_P = [[0.85, 0.63, 0.2], [0.79, 0.44, 0.18], [0.71, 0.27, 0.12], [0.88, 0.7, 0.24]];
  const PAL_DEF = {
    leaf: { spring: [0.62, 0.78, 0.40], summer: [0.26, 0.46, 0.22], autumn: null, winter: [0.38, 0.33, 0.26] },
    bush: { spring: [0.52, 0.70, 0.36], summer: [0.30, 0.50, 0.26], autumn: null, winter: [0.42, 0.36, 0.28] },
    grass: { spring: [0.50, 0.66, 0.34], summer: [0.44, 0.60, 0.30], autumn: [0.72, 0.62, 0.30], winter: [0.70, 0.60, 0.42] },
  };
  function buildPal(cat, n) {
    const d = PAL_DEF[cat];
    const P = {};
    for (const k of ['spring', 'summer', 'autumn', 'winter', 'now']) P[k] = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const jit = 0.9 + rnd() * 0.2;
      const au = d.autumn || AUTUMN_P[(rnd() * AUTUMN_P.length) | 0];
      const put = (arr, c) => { arr[i * 3] = c[0] * jit; arr[i * 3 + 1] = c[1] * jit; arr[i * 3 + 2] = c[2] * jit; };
      put(P.spring, d.spring); put(P.summer, d.summer); put(P.autumn, au); put(P.winter, d.winter); put(P.now, d.summer);
    }
    return P;
  }

  // ---------- 数量预算（S=120 时的基准值，按面积缩放） ----------
  const areaK = (S * S) / (120 * 120);
  const cnt = (base, min) => Math.max(min || 1, Math.round(base * areaK));
  const N_TREE = Math.max(300, Math.min(9000, Math.round(S * S / 8)));   // 白桦密林
  const N_DEAD = cnt(25, 8);
  const N_BUSH = cnt(700, 60);
  const N_FERN = cnt(600, 50);
  const N_GRASS = cnt(1500, 120);
  const N_CLOVER = cnt(400, 30);
  const N_MUSH = cnt(120, 10);
  const N_ROCK = cnt(60, 6);
  const N_PEBBLE = cnt(150, 12);

  // ---------- 白桦密林（5变体，干/叶分离实例化，叶绕冠心收放） ----------
  const treePts = scatter(N_TREE);
  const treeH = new Float32Array(treePts.length);
  for (let i = 0; i < treePts.length; i++) treeH[i] = 12 + rnd() * 8;
  const palLeaf = buildPal('leaf', treePts.length);
  {
    const buckets = Array.from({ length: N_VAR }, () => []);
    for (let i = 0; i < treePts.length; i++) buckets[i % N_VAR].push(i);
    let off = 0;
    for (let v = 0; v < N_VAR; v++) {
      const list = buckets[v];
      if (!list.length) continue;
      const trunkRec = birchTrunks[v], leafRec = birchLeafs[v];
      const pts = list.map(i => treePts[i]);
      // 树干：枢轴在树根
      buildInstanced(trunkRec, pts, [12, 20], { gray: true, shadow: true });
      // 树叶：几何重定位到冠心，缩放绕冠心（冬季落叶缩没）
      const leaves = buildInstanced(leafRec, pts, [12, 20], { recenter: true, shrink: 'leaf', shadow: true });
      tintMeshes.push({ mesh: leaves, pal: palLeaf, off });
      off += pts.length;
    }
  }

  // ---------- 枯木 / 灌木 / 地被 / 点缀 ----------
  const palBush = buildPal('bush', N_BUSH);
  const palGrass = buildPal('grass', N_GRASS);
  const diag = { dead: N_DEAD, bush: N_BUSH, fern: N_FERN, grass: N_GRASS, clover: N_CLOVER, mush: N_MUSH, rock: N_ROCK, pebble: N_PEBBLE };
  const split = (total, n) => { const a = []; let left = total; for (let i = 0; i < n; i++) { const v = i === n - 1 ? left : Math.round(total / n); a.push(v); left -= v; } return a; };

  // 枯木（不落叶，深灰树皮）
  {
    const recs2 = byGroup.get('dead') || [];
    const ns = split(N_DEAD, recs2.length);
    recs2.forEach((r, i) => buildInstanced(r, scatter(ns[i]), [7, 13], { gray: true, shadow: true }));
  }
  // 灌木3种（叶可染色，冬季叶丛收缩）
  {
    const recs2 = ['bush1', 'bush2', 'bush3'].map(k => (byGroup.get(k) || [])[0]).filter(Boolean);
    const ns = split(N_BUSH, recs2.length);
    let off = 0;
    recs2.forEach((r, i) => {
      const mesh = buildInstanced(r, scatter(ns[i]), [1.2, 2.4], { recenter: true, shrink: 'bush', shadow: true });
      tintMeshes.push({ mesh, pal: palBush, off });
      off += ns[i];
    });
  }
  // 蕨类（自带绿色不染，冬季缩没）
  {
    const recs2 = byGroup.get('fern') || [];
    const ns = split(N_FERN, recs2.length);
    recs2.forEach((r, i) => buildInstanced(r, scatter(ns[i]), [0.5, 0.9], { recenter: true, shrink: 'fern' }));
  }
  // 草丛（可染枯黄，冬季不缩）
  {
    const recs2 = byGroup.get('grass') || [];
    const ns = split(N_GRASS, recs2.length);
    let off = 0;
    recs2.forEach((r, i) => {
      const mesh = buildInstanced(r, scatter(ns[i]), [0.4, 0.8], { recenter: false });
      tintMeshes.push({ mesh, pal: palGrass, off });
      off += ns[i];
    });
  }
  // 三叶草（自带绿色不染，冬季收缩）
  {
    const r = (byGroup.get('clover') || [])[0];
    if (r) buildInstanced(r, scatter(N_CLOVER), [0.2, 0.4], { recenter: true, shrink: 'clover' });
  }
  // 蘑菇 / 石头 / 卵石（不变色不收缩）
  {
    const recs2 = byGroup.get('mush') || [];
    const ns = split(N_MUSH, recs2.length);
    recs2.forEach((r, i) => buildInstanced(r, scatter(ns[i]), [0.25, 0.5], {}));
    const rk = byGroup.get('rock') || [];
    const nr = split(N_ROCK, rk.length);
    rk.forEach((r, i) => buildInstanced(r, scatter(nr[i]), [0.5, 1.5], { bury: true }));
    const pb = byGroup.get('pebble') || [];
    const np = split(N_PEBBLE, pb.length);
    pb.forEach((r, i) => buildInstanced(r, scatter(np[i]), [0.15, 0.4], { bury: true }));
  }

  // ---------- 收缩与染色应用 ----------
  function applyShrink() {
    for (const st of shrinkSets) {
      const f = env.shrink[st.cat];
      if (Math.abs(f - st.applied) < 0.004) continue;
      const arr = st.mesh.instanceMatrix.array, base = st.base;
      for (let i = 0; i < arr.length; i += 16) {
        for (let c = 0; c < 3; c++) { // 三个基向量列整体缩放（保持旋转）
          arr[i + c] = base[i + c] * f;
          arr[i + c + 4] = base[i + c + 4] * f;
          arr[i + c + 8] = base[i + c + 8] * f;
        }
      }
      st.mesh.instanceMatrix.needsUpdate = true;
      st.applied = f;
    }
  }
  function applyTint() {
    for (const tm of tintMeshes) {
      const { mesh, pal, off } = tm;
      for (let j = 0; j < mesh.count; j++) {
        const k = off + j;
        mesh.setColorAt(j, new THREE.Color(pal.now[k * 3], pal.now[k * 3 + 1], pal.now[k * 3 + 2]));
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  applyTint();

  // ---------- 体积耶稣光：林间光柱（加法混合斜面板，Nest向加多加亮） ----------
  const rays = [];
  const N_RAY = Math.max(14, Math.min(40, Math.round(S / 6)));
  for (let i = 0; i < N_RAY; i++) {
    const w = 3 + rnd() * 3.5, h = 16 + rnd() * 12;
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff2cc, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    ray.position.set((rnd() * 2 - 1) * HALF * 0.92, h * 0.42 + 1.5, (rnd() * 2 - 1) * HALF * 0.92);
    ray.rotation.set(-0.4 + rnd() * 0.12, rnd() * Math.PI, 0.34 + rnd() * 0.14);
    ray.userData.phase = rnd() * Math.PI * 2;
    ray.userData.base = 0.12 + rnd() * 0.12;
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
    const N_MIST = Math.max(10, Math.min(26, Math.round(S / 10)));
    for (let i = 0; i < N_MIST; i++) {
      const w = 16 + rnd() * 26;
      const mat = new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: 0.06 + rnd() * 0.08, depthWrite: false, fog: false, color: 0xe8f2ee });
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
    const ti = (rnd() * treePts.length) | 0;
    lPos[i * 3] = treePts[ti][0] + (rnd() - 0.5) * 4; lPos[i * 3 + 1] = treeH[ti] * (0.7 + rnd() * 0.5); lPos[i * 3 + 2] = treePts[ti][1] + (rnd() - 0.5) * 4;
    const c = AUTUMN_P[(rnd() * AUTUMN_P.length) | 0];
    lCol[i * 3] = c[0]; lCol[i * 3 + 1] = c[1]; lCol[i * 3 + 2] = c[2];
    lSeed[i * 2] = rnd() * Math.PI * 2; lSeed[i * 2 + 1] = 0.6 + rnd() * 0.9;
  }
  lGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
  lGeo.setAttribute('color', new THREE.BufferAttribute(lCol, 3));
  const lMat = new THREE.PointsMaterial({ size: 0.28, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
  const leafFall = new THREE.Points(lGeo, lMat);
  leafFall.frustumCulled = false;
  group.add(leafFall);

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
    // 分类别叶色过渡
    const palByCat = { leaf: palLeaf, bush: palBush, grass: palGrass };
    for (const cat of ['leaf', 'bush', 'grass']) {
      const src = palByCat[cat];
      const ta = target === 'spring' ? src.spring : target === 'autumn' ? src.autumn : target === 'winter' ? src.winter : src.summer;
      for (let i = 0; i < src.now.length; i++) src.now[i] += (ta[i] - src.now[i]) * k;
    }
    for (const tm of tintMeshes) if (tm.mesh.instanceColor) tm.mesh.instanceColor.needsUpdate = true;
    // 分类别收缩过渡
    for (const cat of ['leaf', 'bush', 'fern', 'clover']) env.shrink[cat] += (T.shrink[cat] - env.shrink[cat]) * k;
    applyShrink();
    pMat.opacity = 0.35 + env.dust * 0.2 + env.snow * 0.45;
    pMat.size = 0.12 + env.snow * 0.1;
    lerpC(pMat.color, env.snow > 0.5 ? 0xffffff : 0xfff2cf);
    lMat.opacity = Math.max(env.dust - 0.55, 0) * 1.6 * (target === 'autumn' ? 1 : 0.35);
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
        if (la[i * 3 + 1] < 0.15) { const ti = (rnd() * treePts.length) | 0; la[i * 3] = treePts[ti][0] + (rnd() - 0.5) * 4; la[i * 3 + 1] = treeH[ti] * (0.7 + rnd() * 0.5); la[i * 3 + 2] = treePts[ti][1] + (rnd() - 0.5) * 4; }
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

  let leafTris = 0;
  for (const r of birchLeafs) leafTris += r.indexCount / 3;

  return {
    setSeason, getSeason: () => target, update,
    dispose() {
      if (rafId) cancelAnimationFrame(rafId); if (panel) panel.remove(); scene.remove(group);
      for (const t of allInst) { t.geometry.dispose(); if (t.instanceColor) t.instanceColor = null; }
      for (const m of matCache.values()) m.dispose();
      matCache.clear();
      if (origGrass && mats && mats.grass) mats.grass.color.copy(origGrass); if (origFog && scene.fog) { scene.fog.color.copy(origFog); if (origFogNear != null) scene.fog.near = origFogNear; if (origFogFar != null) scene.fog.far = origFogFar; } if (origBg) scene.background.copy(origBg); if (sun) { sun.color.copy(origSunC); sun.intensity = origSunI; } if (skyMat) { skyMat.uniforms.horizonColor.value.copy(origSkyHor); skyMat.uniforms.topColor.value.copy(origSkyZen); }
    },
    _diag: () => ({
      trees: treePts.length, variants: N_VAR, leafTris: Math.round(leafTris),
      dead: diag.dead, bush: diag.bush, fern: diag.fern, grass: diag.grass,
      clover: diag.clover, mush: diag.mush, rock: diag.rock, pebble: diag.pebble,
      rays: rays.length, mists: mists.length, particles: P_COUNT,
      shrinkLeaf: env.shrink.leaf, shrinkBush: env.shrink.bush, shrinkFern: env.shrink.fern, shrinkClover: env.shrink.clover,
      season: target,
    }),
  };
}
