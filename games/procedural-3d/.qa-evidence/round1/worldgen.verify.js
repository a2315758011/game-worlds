'use strict';
// 独立稳健核验脚本（总监版）：从 index.html 抽取 worldgen 代码，在 mock THREE 下真实执行。
// 不依赖被取消的 worldgen.test.js；mock 用普通对象，避免 vm.defineProperty 陷阱。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const SRC = path.join(ROOT, 'index.html');
const BACKUP = path.join(__dirname, 'index.html.pre-edit.bak');
const results = [];
function ok(name, detail) { results.push({ name, status: 'PASS', detail }); console.log(`PASS ${name}${detail ? ' :: ' + detail : ''}`); }
function bad(name, detail) { results.push({ name, status: 'FAIL', detail }); console.error(`FAIL ${name} :: ${detail}`); }
function check(cond, name, detail) { cond ? ok(name, detail) : bad(name, detail); if (!cond) process.exitCode = 1; }

function makeStub() {
  return class Stub {
    constructor(...args) {
      this.args = args;
      // Mesh(geometry, material): expose them so assertions can inspect.
      if (args.length && args[0] && typeof args[0] === 'object') this.geometry = args[0];
      if (args.length > 1 && args[1] && typeof args[1] === 'object') this.material = args[1];
      this.userData = {};
      this.children = [];
      this.position = { set: (x, y, z) => { this._pos = [x, y, z]; }, x: 0, y: 0, z: 0 };
      this.scale = { set: (...v) => { this._scale = v; }, setScalar: v => { this._scalar = v; } };
      this.rotation = { set: (...v) => { this._rot = v; }, x: 0, y: 0, z: 0 };
    }
    add(c) { this.children.push(c); }
    remove(c) { this.children = this.children.filter(x => x !== c); }
    traverse(fn) { fn(this); this.children.forEach(c => c.traverse && c.traverse(fn)); }
    updateMatrix() {}
  };
}

function buildCtx() {
  const S = makeStub();
  const geoNames = ['BoxGeometry', 'PlaneGeometry', 'TubeGeometry', 'CylinderGeometry', 'ConeGeometry',
    'SphereGeometry', 'TorusGeometry', 'DodecahedronGeometry', 'IcosahedronGeometry', 'OctahedronGeometry'];
  const THREE = { Group: S, Mesh: S, Vector3: S, CatmullRomCurve3: S, HemisphereLight: S,
    DirectionalLight: S, GridHelper: S, MeshStandardMaterial: S, MeshBasicMaterial: S };
  geoNames.forEach(n => { THREE[n] = S; });
  const ctx = {
    THREE,
    sharedGeo: (key, make) => { const g = make(); g.userData.shared = true; g.userData.key = key; return g; },
    sharedMat: (key, make) => { const m = make(); m.userData.shared = true; m.userData.key = key; return m; },
    mats: {},
    world: new S(), pickables: [],
    clearDynamic() {}, clearPlaced() {}, updateStats() {}, toast() {}, ensureCastle() {},
    makeIsland() {}, makeHouse() {}, CELL: 2, dirtCells: new Set(),
    cellKey: (x, z) => `${x},${z}`, snapV: v => v, DIRT_TOP: 0.055, groundY: () => 0,
    grassGroup: null,
  };
  for (const name of ['grass', 'side', 'trunk', 'leaf1', 'leaf2', 'rock', 'roof', 'wall', 'path']) {
    const m = new S(); m.userData.shared = true; m.userData.key = `mats.${name}`; ctx.mats[name] = m;
  }
  return ctx;
}

function main() {
  const src = fs.readFileSync(SRC, 'utf8');
  const backup = fs.readFileSync(BACKUP, 'utf8');
  const start = src.indexOf('const sharedGeoCache=');
  const end = src.indexOf('function updateStats()', start);
  check(start >= 0 && end > start, 'snippet-extract', `bytes=${end - start}`);
  const snippet = 'let seed=1, nextWorldSeed=1337;\nfunction rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}\n'
    + 'let baseBuilt=false;\n'
    + src.slice(start, end)
    + '\n;globalThis.__export={makeTree,makeRock,makeGrass,buildWorld,clearGrass,'
    + 'TREE_VARIANTS,ROCK_VARIANTS,GRASS_CLUMPS,GRASS_DENSITY,GRASS_RADIUS,TREE_CROWN_SPECS,'
    + 'getGrassGroup:()=>grassGroup};';
  const ctx = vm.createContext(buildCtx());
  vm.runInContext(snippet, ctx, { filename: 'index.html:worldgen' });
  const X = ctx.__export;
  ctx.makeTree = X.makeTree; ctx.makeRock = X.makeRock; ctx.makeGrass = X.makeGrass;
  ctx.buildWorld = X.buildWorld; ctx.clearGrass = X.clearGrass;
  ctx.GRASS_CLUMPS = X.GRASS_CLUMPS; ctx.GRASS_DENSITY = X.GRASS_DENSITY; ctx.GRASS_RADIUS = X.GRASS_RADIUS;
  ok('exports', `TREE_VARIANTS=${X.TREE_VARIANTS} ROCK_VARIANTS=${X.ROCK_VARIANTS.length} GRASS_DENSITY=${X.GRASS_DENSITY}`);

  // 1) 树形态 >=4 —— 产品 sharedGeo 不写 userData.key，按 geometry 对象身份(构造参数 args)区分 variant
  const treeShapes = new Map(); // signature -> count
  let treeMatOk = true;
  for (let i = 0; i < 500; i++) {
    const t = ctx.makeTree(i, 0, 1);
    const crowns = t.children.filter(c => c && c.geometry && c.geometry.args && c.geometry.args.length >= 2);
    const sig = crowns.map(c => c.geometry.args.join(',')).join('|');
    treeShapes.set(sig, (treeShapes.get(sig) || 0) + 1);
    for (const mesh of t.children) {
      if (!mesh || !mesh.geometry) continue;
      if (mesh.geometry.userData.shared !== true) treeMatOk = false;
      if (!mesh.material || mesh.material.userData.shared !== true) treeMatOk = false;
    }
  }
  check(treeShapes.size >= 4, 'tree-variants>=4', `count=${treeShapes.size}: ${[...treeShapes.keys()].join(' ; ')}`);
  check(treeMatOk, 'tree-geo-mat-shared', 'all 500 trees use shared geo/mat');

  // 2) 岩石形态 >=3 —— 按 geometry 构造参数区分
  const rockShapes = new Map();
  let rockMatOk = true;
  for (let i = 0; i < 500; i++) {
    const r = ctx.makeRock(i, 0, 1);
    const sig = JSON.stringify(r.geometry.args);
    rockShapes.set(sig, (rockShapes.get(sig) || 0) + 1);
    if (r.geometry.userData.shared !== true || !r.material || r.material.userData.shared !== true) rockMatOk = false;
  }
  check(rockShapes.size >= 3, 'rock-variants>=3', `count=${rockShapes.size}: ${[...rockShapes.keys()].join(', ')}`);
  check(rockMatOk, 'rock-geo-mat-shared', 'all 500 rocks use shared geo/mat');

  // 3) 草丛可控 + 留空区
  const g = ctx.makeGrass(10, 10, 1);
  check(g.children.length === ctx.GRASS_CLUMPS, 'grass-clumps', `${g.children.length}==${ctx.GRASS_CLUMPS}`);
  check(ctx.GRASS_DENSITY === 60, 'grass-density<=80', `GRASS_DENSITY=${ctx.GRASS_DENSITY}`);
  ctx.buildWorld();
  const gg = X.getGrassGroup();
  check(gg && gg.children.length <= ctx.GRASS_DENSITY, 'grass-density-controlled', `generated=${gg && gg.children.length}`);
  const posOf = c => (c && c._pos) ? c._pos : null;
  const positioned = gg.children.map(posOf).filter(p => p !== null);
  const forbidden = positioned.filter(p => (Math.abs(p[0]) < 4 && p[2] > -4 && p[2] < 2) || Math.hypot(p[0], p[2] - 4) < ctx.GRASS_RADIUS + 2.8);
  check(positioned.length === gg.children.length, 'grass-positions-readable', `${positioned.length}/${gg.children.length}`);
  check(forbidden.length === 0, 'grass-exclusion-zones', `forbidden=${forbidden.length} of ${positioned.length}`);
  const first = gg;
  ctx.buildWorld();
  check(X.getGrassGroup() !== first && ctx.world.children.indexOf(first) === -1, 'grass-rebuild-no-leak', 'old group detached');

  // 4) 签名/key/存档不变量
  const sigs = ['makeTree', 'makeRock', 'makeHouse', 'makeTorch', 'makeFlower', 'makeLamp', 'makeDirt', 'makeSpawnBlock'];
  const sigOk = sigs.every(n => new RegExp(`function ${n}\\(x,z,scale=1\\)`).test(src));
  check(sigOk, 'makeXxx-signatures-unchanged', `${sigs.length} signatures`);
  const markers = ['function register(mesh, kind){', 'const pickables = [];', 'const placedKeys=new Set();'];
  check(markers.every(m => src.includes(m) && backup.includes(m)), 'register-pickables-placedKeys-present', 'markers in src+backup');
  // register 函数体：从声明取到其自身闭合的 '}'（不能用下一个函数名，当前代码在两者间插了 TREE_VARIANTS）
  const grabFn = text => {
    const s = text.indexOf('function register(mesh, kind){');
    if (s < 0) return null;
    let depth = 0, i = text.indexOf('{', s);
    for (; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}' && --depth === 0) return text.slice(s, i + 1);
    }
    return null;
  };
  const normalizeLines = value => value && value.replace(/\r\n/g, '\n');
  check(normalizeLines(grabFn(src)) === normalizeLines(grabFn(backup)), 'register-body-unchanged', 'src==backup (line endings normalized)');
  const grab = (text, a, b) => { const s = text.indexOf(a), e = text.indexOf(b, s); return s >= 0 && e > s ? text.slice(s, e) : null; };
  check(normalizeLines(grab(src, 'function persistMapNow()', 'function adoptMap')) === normalizeLines(grab(backup, 'function persistMapNow()', 'function adoptMap')), 'map-save-body-unchanged', 'src==backup (line endings normalized)');
  const keysOf = t => JSON.stringify([...t.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\((['"])([^'"]+)\1/g)].map(m => m[2]));
  check(keysOf(src).includes('gw3d_map') && keysOf(src).includes('gw3d_maprev') && keysOf(backup).includes('gw3d_map') && keysOf(backup).includes('gw3d_maprev'), 'map-storage-keys-preserved', 'gw3d_map + gw3d_maprev');

  console.log(`\nSUMMARY PASS=${results.filter(r => r.status === 'PASS').length} FAIL=${results.filter(r => r.status === 'FAIL').length}`);
}

try { main(); } catch (e) { console.error('HARNESS ERROR: ' + e.stack); process.exit(1); }
