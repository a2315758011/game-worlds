import * as THREE from 'three';
import { resolvePathPosition } from './pathing.mjs';
import { resetRoomEconomy } from './room-economy.mjs';
import { normalizeMeta } from './meta-state.mjs';

/* ================= 数据配置 ================= */

const DRAW_COST_BASE = 25;
const START_GOLD = 130;
const START_LIVES = 15;
const BUILD_TIME = 8;          // 波间准备秒数
const FIRST_BUILD_TIME = 15;

const BALL_TYPES = {
  spark:  { name:'火花球', color:0xff8c1a, dmg:14, rate:1.0,  range:7.0, desc:'稳定的单体输出，万金油' },
  spike:  { name:'尖刺球', color:0xffd400, dmg:4,  rate:4.0,  range:6.0, desc:'极快射速，专清蜂群' },
  hammer: { name:'重锤球', color:0xe63946, dmg:20, rate:0.55, range:6.5, splash:2.2, desc:'范围溅射，怪越挤越疼' },
  frost:  { name:'冰霜球', color:0x4cc9f0, dmg:7,  rate:0.9,  range:6.5, slow:0.45, slowDur:1.6, desc:'命中减速，把怪拖在路上' },
  gold:   { name:'财神球', color:0xffc300, dmg:3,  rate:1.2,  range:6.0, income:1, desc:'每次攻击额外赚金币' },
  holy:   { name:'圣光球', color:0xf8f9fa, dmg:0,  rate:0,    range:0,   aura:0.25, desc:'提升周围 8 格球的伤害' },
  vine:   { name:'毒藤球', color:0x51cf66, dmg:5,  rate:0.8,  range:6.5, poison:1, desc:'命中附加毒素，持续掉血' },
  chain:  { name:'连锁球', color:0x9775fa, dmg:10, rate:0.7,  range:7.0, chain:2, desc:'闪电连锁，跳到附近最多 2 个怪' },
  shade:  { name:'影分身球', color:0x868e96, dmg:8, rate:0.8, range:6.5, phantom:6, desc:'定期召唤影分身协同作战' },
};
const BALL_KEYS = Object.keys(BALL_TYPES);
const MAX_LEVEL = 6;

// 地图：paths 为若干条完整路径（最后一点是水晶），分叉图每波怪轮流走不同岔路
// 路径点一律收在岛面半径 16 以内（草地半径 17，路半宽 0.85），避免路线悬到水上
const MAPS = {
  s:    { name:'小岛S路', paths: [[[-15,4],[-11,4],[-11,-4],[-3,-4],[-3,4],[3,4],[3,-4],[3,-8.5]]] },
  h:    { name:'双闸H道', hpMul:0.8, paths: [
    [[-12,-10.5],[-12,2],[-8,2],[-8,13]],
    [[-4,-11],[-4,2],[-8,2],[-8,13]],
  ] },
  fork: { name:'双岔河口', hpMul:0.6, paths: [
    [[-15,4],[-11,4],[-11,-4],[-6,-4],[-6,6.5],[0,6.5],[0,-2],[3,-2],[3,-8.5]],
    [[-15,4],[-11,4],[-11,-4],[-6,-4],[-1,-4],[-1,-7],[3,-7],[3,-8.5]],
  ] },
  ring: { name:'环形跑道', hpMul:1.3, paths: [[[-15,4],[-13.8,8],[-2,9.5],[11,9],[14.5,2],[14.5,-4],[9,-9],[-3,-9],[-12,-7.5],[-14.5,-2.5],[-11,-1],[-6,-1.5],[0,-2.5],[2,-6],[3,-8.5]]] },
  maze: { name:'迷环双径', hpMul:1.0, dynamic:true, paths: [
    [[-15,4],[-11,4],[-11,-4],[-2,-4],[-2,4],[3,4],[3,-8.5]],
    [[-15,-4],[-11,-4],[-11,4],[-2,4],[-2,-4],[3,-4],[3,-8.5]],
  ] },
};

// 皮肤：色相偏移
const SKINS = {
  classic: { name:'经典', shift:0,   cost:0  },
  aurora:  { name:'极光', shift:0.52, cost:30 },
  lava:    { name:'熔岩', shift:0.93, cost:30 },
};

// 局外养成：星尘兑换，每级花费递增
const UPGRADES = {
  gold: { name:'开局资金', desc:'每级开局 +15 金', max:5, cost:lv=>12*(lv+1) },
  life: { name:'基地加固', desc:'每级生命 +2',    max:5, cost:lv=>12*(lv+1) },
  dmg:  { name:'火力强化', desc:'每级全体伤害 +6%', max:5, cost:lv=>15*(lv+1) },
};

// 棋盘 3 行 × 5 列 = 15 格
const GRID_X = [4.5, 6.8, 9.1, 11.4, 13.7];
const GRID_Z = [-4.5, -0.5, 3.5];

// 波次表：血量曲线 1.22x/波，经济同步（已用曲线检查脚本验证，压力 0.63→0.95）
const ENEMY_TYPES = {
  grunt:   { name:'小怪',   hp:1,    speed:2.0, bounty:5,  leak:1, color:0xe4572e, r:0.45 },
  runner:  { name:'疾行怪', hp:0.5,  speed:3.0, bounty:4,  leak:1, color:0xf3722c, r:0.35 },
  armored: { name:'护甲怪', hp:1,    speed:1.6, bounty:6,  leak:1, color:0x8d99ae, r:0.5, armor:0.4 },
  swarm:   { name:'蜂群怪', hp:0.35, speed:2.4, bounty:3,  leak:1, color:0xf9c74f, r:0.26 },
  elite:   { name:'精英',   hp:1,    speed:1.1, bounty:35, leak:3, color:0x9b5de5, r:0.9, armor:0.2 },
  healer:  { name:'治愈怪', hp:0.8,  speed:1.8, bounty:12, leak:1, color:0x69db7c, r:0.5, healer:true },
  titan:   { name:'巨像',   hp:2.2,  speed:0.9, bounty:30, leak:2, color:0x495057, r:1.0, armor:0.5 },
  boss:    { name:'Boss',   hp:1,    speed:1.0, bounty:100,leak:5, color:0x6a040f, r:1.3 },
};

const WAVES = [{"groups": [{type: "grunt", count: 5, hp: 30, speed: 2.0, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "grunt", count: 6, hp: 35, speed: 2.0, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "grunt", count: 9, hp: 42, speed: 2.3, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "armored", count: 8, hp: 44, speed: 1.6, gap: 0.9, bounty: 6, armor: 0.3}], cb: 25}, {"groups": [{type: "elite", count: 1, hp: 420, speed: 1.1, gap: 1, bounty: 35, armor: 0.2}], cb: 25, preview: "精英来袭！"}, {"groups": [{type: "grunt", count: 12, hp: 66, speed: 2.3, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "grunt", count: 13, hp: 78, speed: 2.0, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "armored", count: 8, hp: 82, speed: 2.0, gap: 0.7, bounty: 6, armor: 0.3}, {type: "swarm", count: 7, hp: 42, speed: 3.0, gap: 0.35, bounty: 4}], cb: 25, preview: "护甲怪 ×8 + 蜂群 ×7"}, {"groups": [{type: "grunt", count: 10, hp: 105, speed: 2.3, gap: 0.7, bounty: 5}, {type: "healer", count: 2, hp: 160, speed: 1.8, gap: 1.2, bounty: 12}], cb: 25, preview: "小怪 ×10 + 治愈怪 ×2"}, {"groups": [{type: "boss", count: 1, hp: 1300, speed: 1.0, gap: 1, bounty: 100}, {type: "titan", count: 2, hp: 900, speed: 0.9, gap: 2, bounty: 30, armor: 0.5}, {type: "grunt", count: 5, hp: 105, speed: 2.4, gap: 0.8, bounty: 5}], cb: 100, preview: "BOSS 率巨像来袭！"}];

/* ================= 三维场景 ================= */

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 40, 90);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
camera.position.set(0, 25, 16.5);
camera.lookAt(0, 0, -0.5);

scene.add(new THREE.AmbientLight(0xffffff, 0.75));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.1);
sun.position.set(-12, 22, 10);
scene.add(sun);

function onResize(){
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', onResize); onResize();

/* ---- 地形 ---- */
{
  const water = new THREE.Mesh(new THREE.CircleGeometry(90, 40), new THREE.MeshBasicMaterial({ color:0x2a6f97 }));
  water.rotation.x = -Math.PI/2; water.position.y = -0.55; scene.add(water);

  const island = new THREE.Mesh(new THREE.CylinderGeometry(17, 18.5, 1.2, 36),
    new THREE.MeshLambertMaterial({ color:0x8a5a3b }));
  island.position.y = -0.6; scene.add(island);
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 0.25, 36),
    new THREE.MeshLambertMaterial({ color:0x5aa84f }));
  grass.position.y = 0.02; scene.add(grass);
}
// 路、传送门、水晶、球位格 —— 按地图动态搭建
let mapGroup = null;      // 当前地图的场景物件
let curMapId = null;
const cells = [];

function buildMap(id){
  if (id === curMapId) return;
  // 清理旧地图物件：从场景移除并释放几何体/材质，避免切图内存泄漏
  if (mapGroup){
    for (const c of cells){ if (c.ball) removeBall(c.ball); }
    mapGroup.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material){ (Array.isArray(o.material) ? o.material : [o.material]).forEach(m=>m.dispose()); }
    });
    scene.remove(mapGroup);
    cells.length = 0;
  }
  curMapId = id;
  const map = MAPS[id];
  mapGroup = new THREE.Group(); scene.add(mapGroup);

  const mat = new THREE.MeshLambertMaterial({ color:0xb98a5a });
  for (const path of map.paths){
    for (let i=0;i<path.length-1;i++){
      const [x1,z1]=path[i], [x2,z2]=path[i+1];
      const len = Math.hypot(x2-x1, z2-z1);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, len), mat);
      seg.position.set((x1+x2)/2, 0.09, (z1+z2)/2);
      // 道路长边(Z)对准实际路径方向，斜线段不再横铺
      seg.rotation.y = Math.atan2(x2-x1, z2-z1);
      mapGroup.add(seg);
    }
  }

  // 每个不同入口放一座传送门，终点放水晶
  const seenStart = new Set();
  for (const path of map.paths){
    const [sx,sz] = path[0];
    const key = sx+','+sz;
    if (seenStart.has(key)) continue;
    seenStart.add(key);
    const portal = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.22, 12, 30),
      new THREE.MeshStandardMaterial({ color:0x7b2cbf, emissive:0x7b2cbf, emissiveIntensity:0.9 }));
    portal.position.set(sx, 1.3, sz); mapGroup.add(portal);
    window.__portal = portal;
  }

  const end = map.paths[0][map.paths[0].length-1];
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.0),
    new THREE.MeshStandardMaterial({ color:0x48cae4, emissive:0x48cae4, emissiveIntensity:0.8 }));
  crystal.position.set(end[0], 1.4, end[1]); mapGroup.add(crystal);
  window.__crystal = crystal;

  const geo = new THREE.BoxGeometry(1.7, 0.12, 1.7);
  for (const gx of GRID_X) for (const gz of GRID_Z){
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color:0x79c96b }));
    m.position.set(gx, 0.1, gz);
    m.userData.cell = { x:gx, z:gz, ball:null, mesh:m, baseColor:0x79c96b };
    mapGroup.add(m); cells.push(m.userData.cell);
  }
  // 岛屿边界描边：一眼看清场地范围
  const edge = new THREE.Mesh(new THREE.RingGeometry(16.1, 16.55, 64),
    new THREE.MeshBasicMaterial({ color:0xffe9a8, transparent:true, opacity:0.4 }));
  edge.rotation.x = -Math.PI/2; edge.position.y = 0.16;
  mapGroup.add(edge);
  // 路径长度（取最长一条）
  let L = 0;
  for (const path of map.paths){
    let l = 0;
    for (let i=0;i<path.length-1;i++){ const [x1,z1]=path[i],[x2,z2]=path[i+1]; l+=Math.hypot(x2-x1,z2-z1); }
    L = Math.max(L, l);
  }
  state.pathLen = L;
  state.pathCursor = 0;
}

// 装饰树
function tree(x,z,s=1){
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18*s,0.22*s,0.9*s), new THREE.MeshLambertMaterial({color:0x7f5539}));
  trunk.position.y = 0.45*s;
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.75*s,1.5*s,8), new THREE.MeshLambertMaterial({color:0x2d6a4f}));
  leaf.position.y = 1.5*s;
  g.add(trunk, leaf); g.position.set(x,0,z); scene.add(g);
}
[[-13,7.5],[7.5,7.8],[12.5,7],[-14,-7.5],[-6.5,7.5],[0.5,7.8]].forEach(p=>tree(p[0],p[1],0.9+Math.random()*0.5));

/* ================= 游戏状态 ================= */

const state = {
  phase:'menu',        // menu | build | wave | over | win
  gold:START_GOLD, lives:START_LIVES, wave:0,
  balls:[], enemies:[], projectiles:[], fx:[],
  buildLeft:0, spawnQueue:[], spawnTimer:0,
  speed:1, selected:null, kills:0, goldEarned:0,
  mapId:'s', pathCursor:0, pathLen:0,
  upLv:{}, resultShown:false, hasteUntil:0, activePath:null,    // 局内升级 / 结算幂等 / BOSS加速 / 动态路线
};

/* ---- 联机基础（房间合作：房主权威模拟） ---- */
const ENEMY_KEYS = Object.keys(ENEMY_TYPES);
const net = {
  room:null, isHost:false, up:false, client:null, hostId:null, syncGot:false,
  id: Math.random().toString(36).slice(2,8),
  name: localStorage.getItem('td4_name') || ('玩家'+Math.floor(Math.random()*90+10)),
  peers:{}, golds:{}, draws:{}, decks:{}, hudDirty:false,
};
const isAuthority = () => !net.room || net.isHost;
function peerName(pid){ return pid===net.id ? '你' : (net.peers[pid] || '队友'); }
function ballOwnerName(b){ return b.owner===net.id ? '你' : (net.peers[b.owner] || '队友'); }
function addGold(pid, n){
  net.golds[pid] = Math.max(0, (net.golds[pid]||0) + n);
  if (pid === net.id) state.gold = net.golds[pid];
  net.hudDirty = true;
}

/* ---- 工具 ---- */
// 统一释放：几何体/材质/贴图，接在所有 scene.remove 路径后，杜绝 GPU 资源泄漏
function disposeObj(o){
  if (o.geometry) o.geometry.dispose();
  if (o.material){
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m=>{
      if (m.map) m.map.dispose();
      m.dispose();
    });
  }
  o.traverse?.(c => {
    if (c === o) return;
    if (c.geometry) c.geometry.dispose();
    if (c.material){
      (Array.isArray(c.material) ? c.material : [c.material]).forEach(m=>{
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
}
function levelSprite(){
  const cv = document.createElement('canvas'); cv.width=128; cv.height=64;
  const tex = new THREE.CanvasTexture(cv);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:tex, depthTest:false }));
  sp.scale.set(1.6,0.8,1); sp.renderOrder = 5;
  return { sprite:sp, cv, tex };
}
function drawLevel(obj, lv){
  const ctx = obj.cv.getContext('2d');
  ctx.clearRect(0,0,128,64);
  ctx.font = 'bold 40px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.85)';
  ctx.strokeText('Lv.'+lv, 64, 32);
  ctx.fillStyle = '#ffd76a'; ctx.fillText('Lv.'+lv, 64, 32);
  obj.tex.needsUpdate = true;
}
function hpBarSprite(){
  const bg = new THREE.Sprite(new THREE.SpriteMaterial({ color:0x220000, depthTest:false }));
  const fg = new THREE.Sprite(new THREE.SpriteMaterial({ color:0x51cf66, depthTest:false }));
  bg.scale.set(1.0,0.12,1); fg.scale.set(1.0,0.12,1); bg.renderOrder=4; fg.renderOrder=5;
  return { bg, fg };
}

/* ---- 局外存档（星尘/图鉴/养成/皮肤/阵容） ---- */
const META_KEY = 'td4_meta_v1';
const DEFAULT_DECK = ['spark','spike','hammer','frost','gold'];
let meta = { dust:0, up:{gold:0,life:0,dmg:0}, seen:{}, skins:{classic:true}, skin:'classic', mapId:'s', deck:DEFAULT_DECK.slice() };
try {
  const raw = localStorage.getItem(META_KEY);
  if (raw){ const saved = JSON.parse(raw); if (saved && typeof saved==='object' && !Array.isArray(saved)) meta = { ...meta, ...saved }; }
} catch(e){}
// 统一修复损坏/旧版本存档，避免 up/seen/skins 为 null 时导致大厅面板崩溃。
meta = normalizeMeta(meta, {
  defaultDeck:DEFAULT_DECK, ballKeys:BALL_KEYS, skinKeys:Object.keys(SKINS), mapIds:Object.keys(MAPS),
  upgradeMax:Object.fromEntries(Object.entries(UPGRADES).map(([k,u])=>[k,u.max])),
});
function myDeck(){ return meta.deck; }
if (MAPS[meta.mapId]) state.mapId = meta.mapId;
buildMap(state.mapId);
function saveMeta(){ try{ localStorage.setItem(META_KEY, JSON.stringify(meta)); }catch(e){} }
function skinColor(hex){
  const c = new THREE.Color(hex);
  const shift = SKINS[meta.skin]?.shift || 0;
  if (shift) c.offsetHSL(shift, 0, 0);
  return c;
}

/* ---- 球 ---- */
// 局内升级：SP 升级全场同类型球（与局外星尘养成互不影响）
const UP_MAX = 5;
const upDmgMul = type => 1 + 0.25*(state.upLv?.[type]||0);
const upRateMul = type => 1 + 0.10*(state.upLv?.[type]||0);
const upCost = lv => 40 + 30*lv;   // lv 为当前等级(0起)，价格递增
function ballDmg(ball){
  const t = BALL_TYPES[ball.type];
  let dmg = t.dmg * Math.pow(2, ball.level-1);
  if (ball.aura) dmg *= (1 + ball.aura);
  dmg *= (1 + 0.06 * (meta.up.dmg||0));
  dmg *= upDmgMul(ball.type);
  if (ball.isPhantom) dmg *= 0.5;
  return dmg;
}
function refreshAuras(){
  for (const c of cells) if (c.ball){ c.ball.aura = 0; }
  for (const c of cells){
    const b = c.ball;
    if (!b || b.type!=='holy') continue;
    const buff = BALL_TYPES.holy.aura * b.level;
    // 周围 8 格：按棋盘行列索引判断（3 行 × 5 列），不受格距差异影响
    const ci = cells.indexOf(c);
    if (ci < 0) continue;
    const col = Math.floor(ci / GRID_Z.length), row = ci % GRID_Z.length;
    for (let dc=-1; dc<=1; dc++) for (let dr=-1; dr<=1; dr++){
      if (!dc && !dr) continue;
      const nc = col+dc, nr = row+dr;
      if (nc<0 || nc>=GRID_X.length || nr<0 || nr>=GRID_Z.length) continue;
      const c2 = cells[nc*GRID_Z.length + nr];
      if (c2.ball && c2.ball.type!=='holy') c2.ball.aura = Math.max(c2.ball.aura, buff);
    }
  }
  for (const c of cells) if (c.ball) updateBallLabel(c.ball);
}
function updateBallLabel(ball){
  drawLevel(ball.label, ball.level);
  const t = BALL_TYPES[ball.type];
  if (ball.cell) ball.label.sprite.position.set(ball.cell.x, 1.55, ball.cell.z);
  ball.mesh.scale.setScalar(0.62 + ball.level*0.09);
  // 星级外观进化：Lv3 光环、Lv5 双环
  if (ball.ring1){
    ball.ring1.visible = ball.level >= 3;
    ball.ring1.rotation.z = elapsed*1.2;
    ball.ring2.visible = ball.level >= 5;
    ball.ring2.rotation.z = -elapsed*1.6;
  }
  ball.mesh.material.emissiveIntensity = 0.45 + ball.level*0.07;
  if (state.selected === ball) showBallPanel(ball);
}
function placeBall(cell, type, level=1, owner=null){
  const t = BALL_TYPES[type];
  const col = skinColor(t.color);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 16),
    new THREE.MeshStandardMaterial({ color:col, emissive:col, emissiveIntensity:0.45, roughness:0.35 }));
  mesh.position.set(cell.x, 0.75, cell.z);
  scene.add(mesh);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.05, 8, 26),
    new THREE.MeshBasicMaterial({ color:0xffd76a, transparent:true, opacity:0.9 }));
  ring1.rotation.x = -Math.PI/2; ring1.position.set(cell.x, 0.35, cell.z); ring1.visible = false;
  scene.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.04, 8, 26),
    new THREE.MeshBasicMaterial({ color:0xfff3bf, transparent:true, opacity:0.8 }));
  ring2.rotation.x = -Math.PI/2; ring2.position.set(cell.x, 0.55, cell.z); ring2.visible = false;
  scene.add(ring2);
  const label = levelSprite(); scene.add(label.sprite);
  const ball = { type, level, cell, mesh, label, ring1, ring2, cd:0, aura:0, phantomCd:0, disabledUntil:0, owner: owner!==null ? owner : net.id };
  cell.ball = ball; state.balls.push(ball);
  updateBallLabel(ball); refreshAuras();
  return ball;
}
function removeBall(ball){
  scene.remove(ball.mesh); if (ball.label) scene.remove(ball.label.sprite);
  if (ball.ring1) scene.remove(ball.ring1);
  if (ball.ring2) scene.remove(ball.ring2);
  disposeObj(ball.mesh);
  if (ball.label) disposeObj(ball.label.sprite);
  if (ball.ring1) disposeObj(ball.ring1);
  if (ball.ring2) disposeObj(ball.ring2);
  if (ball.cell) ball.cell.ball = null;
  state.balls = state.balls.filter(b=>b!==ball);
  if (state.selected === ball){ state.selected = null; hideBallPanel(); }
  refreshAuras();
}
// 影分身：临时球，无格子，跟随本体附近作战
let phSeq = 1;
function spawnPhantom(parent){
  const t = BALL_TYPES[parent.type];
  const col = skinColor(t.color).offsetHSL(0,0,0.12);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12),
    new THREE.MeshStandardMaterial({ color:col, emissive:col, emissiveIntensity:0.7, transparent:true, opacity:0.75 }));
  mesh.position.copy(parent.mesh.position).add(new THREE.Vector3(0.9, 0, 0.9));
  scene.add(mesh);
  const ph = { type:parent.type, level:parent.level, cell:null, mesh, label:null, ring1:null, ring2:null,
               cd:0, aura:parent.aura, isPhantom:true, expireAt: elapsed + 5, disabledUntil:0, owner:parent.owner };
  if (net.room){
    ph.phKey = 'p'+(phSeq++);
    netEv({ k:'ph', key:ph.phKey, on:1, x:ph.mesh.position.x, z:ph.mesh.position.z, type:ph.type, lv:ph.level });
  }
  state.balls.push(ph);
  return ph;
}
function retypeBall(ball, type){
  if (ball.type === type) return;
  ball.type = type;
  const col = skinColor(BALL_TYPES[type].color);
  ball.mesh.material.color = col; ball.mesh.material.emissive = col;
}
// 合成：两个同类型同星级 → 消耗两球，产出一个更高星级的球；
// 结果类型从合成者的战斗阵容内随机（可能恰好还是原类型，但不固定保留）
function mergeBalls(a, b, resultType){
  if (a.isPhantom || b.isPhantom) return false;
  if (a.type!==b.type || a.level!==b.level || a.level>=MAX_LEVEL) return false;
  removeBall(a);
  if (resultType && BALL_TYPES[resultType]) retypeBall(b, resultType);
  b.level++; updateBallLabel(b);
  refreshAuras();
  mergeFx(b.cell.x, b.cell.z, BALL_TYPES[b.type].color);
  return true;
}

/* ---- 敌人 ---- */
function buildEnemyMesh(type){
  const t = ENEMY_TYPES[type];
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(t.r, 16, 12), new THREE.MeshLambertMaterial({ color:t.color }));
  // 眼睛
  const eyeG = new THREE.SphereGeometry(t.r*0.16, 8, 8);
  const eyeM = new THREE.MeshBasicMaterial({ color:0xffffff });
  const e1 = new THREE.Mesh(eyeG, eyeM), e2 = new THREE.Mesh(eyeG, eyeM);
  e1.position.set(-t.r*0.35, t.r*0.25, t.r*0.85);
  e2.position.set( t.r*0.35, t.r*0.25, t.r*0.85);
  mesh.add(e1, e2);
  if (type==='armored' || type==='elite' || type==='boss' || type==='titan'){
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(t.r*0.75, t.r*0.85, t.r*0.5, 12),
      new THREE.MeshLambertMaterial({ color: type==='boss'?0xd00000:(type==='titan'?0x212529:0x33415c) }));
    helm.position.y = t.r*0.75; mesh.add(helm);
  }
  if (type==='healer'){
    const halo = new THREE.Mesh(new THREE.TorusGeometry(t.r*0.7, t.r*0.12, 8, 20),
      new THREE.MeshStandardMaterial({ color:0xb2f2bb, emissive:0x69db7c, emissiveIntensity:0.7 }));
    halo.rotation.x = Math.PI/2; halo.position.y = t.r*1.15; mesh.add(halo);
  }
  if (type==='boss'){
    const crown = new THREE.Mesh(new THREE.ConeGeometry(t.r*0.5, t.r*0.6, 6),
      new THREE.MeshStandardMaterial({ color:0xffd700, emissive:0xffd700, emissiveIntensity:0.5 }));
    crown.position.y = t.r*1.35; mesh.add(crown);
  }
  return mesh;
}
let eidSeq = 1;
function makeEnemy(type, hp, speed, bounty, armor, startProgress=0, pathOverride=null){
  const t = ENEMY_TYPES[type];
  hp *= MAPS[state.mapId].hpMul || 1;
  const mesh = buildEnemyMesh(type);
  const bar = hpBarSprite(); scene.add(bar.bg, bar.fg);
  scene.add(mesh);
  const paths = MAPS[state.mapId].paths;
  // 动态路线图：每波只从活跃入口刷怪（startWave 决定），普通图轮询所有入口
  const path = pathOverride || ((paths.length > 1 && MAPS[state.mapId].dynamic && state.activePath != null)
    ? paths[state.activePath]
    : paths[state.pathCursor++ % paths.length]);
  const e = { eid: eidSeq++, type, hp, maxHp:hp, speed, bounty, armor:armor||0, seg:0, dist:0, progress:startProgress,
              path,
              mesh, bar, slowUntil:0, slowF:1, dead:false, summonCd:6, disruptCd:5, enraged:false, baseColor:t.color,
              healCd:3, poisonUntil:0, poisonDps:0, poisonOwner:null };
  positionOnPath(e, startProgress);
  state.enemies.push(e);
  return e;
}
function positionOnPath(e, totalDistance){
  // progress 始终表示从入口累计的全程距离；dist 仅保留当前线段内距离供调试。
  const point = resolvePathPosition(e.path, totalDistance);
  e.progress = point.progress;
  if (point.done){ leak(e); return; }
  e.seg = point.segment;
  e.dist = point.segmentDistance;
  e.mesh.position.set(point.x, ENEMY_TYPES[e.type].r+0.15, point.z);
  e.dirX = point.dirX; e.dirZ = point.dirZ;
}
// 拐角平滑转向：朝向向行进方向插值，不瞬转
function smoothTurn(e, dt){
  if (!e.dirX && !e.dirZ) return;
  const target = Math.atan2(e.dirX, e.dirZ);
  let diff = target - e.mesh.rotation.y;
  while (diff > Math.PI) diff -= Math.PI*2;
  while (diff < -Math.PI) diff += Math.PI*2;
  e.mesh.rotation.y += diff * Math.min(1, dt*10);
}

function leak(e){
  if (e.dead) return;
  e.dead = true;
  scene.remove(e.mesh); scene.remove(e.bar.bg); scene.remove(e.bar.fg);
  disposeObj(e.mesh); disposeObj(e.bar.bg); disposeObj(e.bar.fg);
  state.enemies = state.enemies.filter(x=>x!==e);
  if (!isAuthority()) return;
  state.lives -= ENEMY_TYPES[e.type].leak;
  flashDamage();
  updateHUD();
  if (state.lives <= 0) gameOver();
}
function killEnemy(e, owner){
  if (e.dead) return;
  e.dead = true;
  deathFx(e.mesh.position, ENEMY_TYPES[e.type].color);
  scene.remove(e.mesh); scene.remove(e.bar.bg); scene.remove(e.bar.fg);
  disposeObj(e.mesh); disposeObj(e.bar.bg); disposeObj(e.bar.fg);
  state.enemies = state.enemies.filter(x=>x!==e);
  if (!isAuthority()) return;
  state.kills++;
  if (net.room) addGold(owner || net.id, e.bounty);
  else { state.gold += e.bounty; state.goldEarned += e.bounty; }
  updateHUD();
}
function damageEnemy(e, dmg, owner){
  if (e.dead || !isAuthority()) return;
  e.hp -= dmg * (1 - e.armor);
  if (e.hp <= 0){ killEnemy(e, owner); return; }
  if (e.type==='boss' && !e.enraged && e.hp < e.maxHp*0.3){
    e.enraged = true; e.speed *= 1.6;
    e.mesh.material.color.set(0xff2b2b);
  }
}

/* ---- 特效 ---- */
function mergeFx(x,z,color){
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5,0.08,8,24),
    new THREE.MeshBasicMaterial({ color, transparent:true }));
  ring.rotation.x = -Math.PI/2; ring.position.set(x,0.3,z);
  scene.add(ring);
  state.fx.push({ mesh:ring, life:0.5, t:0, kind:'ring' });
}
function deathFx(pos,color){
  for (let i=0;i<5;i++){
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.1,6,6), new THREE.MeshBasicMaterial({ color }));
    p.position.copy(pos);
    scene.add(p);
    state.fx.push({ mesh:p, life:0.5, t:0, kind:'pop',
      vel:new THREE.Vector3((Math.random()-0.5)*4, 3+Math.random()*2, (Math.random()-0.5)*4) });
  }
}
function updateFx(dt){
  for (const f of [...state.fx]){
    f.t += dt;
    if (f.kind==='ring'){ const r = f.t/f.life; f.mesh.scale.setScalar(1+r*2.4); f.mesh.material.opacity = 1-r; }
    else { f.mesh.position.addScaledVector(f.vel, dt); f.vel.y -= 9*dt; f.mesh.scale.setScalar(1 - f.t/f.life); }
    if (f.t >= f.life){ scene.remove(f.mesh); disposeObj(f.mesh); state.fx = state.fx.filter(x=>x!==f); }
  }
}

/* ---- 弹道 ---- */
// 弹道几何体与材质全局共享（只读），命中只移除不释放，杜绝高频分配
const PROJ_GEO = new THREE.SphereGeometry(0.14, 8, 8);
const projMats = new Map();
function projMat(color){
  if (!projMats.has(color)) projMats.set(color, new THREE.MeshBasicMaterial({ color }));
  return projMats.get(color);
}
function fire(ball, target){
  const t = BALL_TYPES[ball.type];
  const p = new THREE.Mesh(PROJ_GEO, projMat(t.color));
  p.position.set(ball.mesh.position.x, 0.9, ball.mesh.position.z);
  scene.add(p);
  state.projectiles.push({ mesh:p, target, dmg:ballDmg(ball), type:ball.type, t, speed:18, owner:ball.owner });
}
function updateProjectiles(dt){
  for (const pr of [...state.projectiles]){
    const tp = pr.target.mesh.position;
    const dir = tp.clone().sub(pr.mesh.position);
    const step = pr.speed*dt;
    if (dir.length() <= step + 0.3 || pr.target.dead){
      if (!pr.target.dead) hit(pr);
      scene.remove(pr.mesh); state.projectiles = state.projectiles.filter(x=>x!==pr);
      continue;
    }
    pr.mesh.position.addScaledVector(dir.normalize(), step);
  }
}
function hit(pr){
  const t = pr.t;
  if (t.splash){
    for (const e of [...state.enemies]){
      if (e.mesh.position.distanceTo(pr.target.mesh.position) <= t.splash) damageEnemy(e, pr.dmg, pr.owner);
    }
  } else {
    damageEnemy(pr.target, pr.dmg, pr.owner);
    if (t.slow){ pr.target.slowUntil = elapsed + t.slowDur; pr.target.slowF = 1 - t.slow; }
  }
  if (t.poison && !pr.target.dead){
    pr.target.poisonUntil = elapsed + 3;
    pr.target.poisonDps = Math.max(pr.target.poisonDps, pr.dmg * 0.45);
    pr.target.poisonOwner = pr.owner;
  }
  if (t.chain && !pr.target.dead){
    let hits = 0;
    for (const e of [...state.enemies]){
      if (hits >= t.chain) break;
      if (e === pr.target || e.dead) continue;
      if (e.mesh.position.distanceTo(pr.target.mesh.position) <= 3.5){
        damageEnemy(e, pr.dmg * 0.6, pr.owner);
        chainFx(e.mesh.position, t.color);
        hits++;
      }
    }
  }
  if (t.income && isAuthority()){
    const g = t.income * 1;
    if (net.room) addGold(pr.owner || net.id, g);
    else { state.gold += g; state.goldEarned += g; }
  }
}
function chainFx(pos, color){
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4,0.06,8,20),
    new THREE.MeshBasicMaterial({ color, transparent:true }));
  ring.rotation.x = -Math.PI/2; ring.position.copy(pos); ring.position.y = 0.4;
  scene.add(ring);
  state.fx.push({ mesh:ring, life:0.35, t:0, kind:'ring' });
}

/* ================= 波次 ================= */

function startWave(){
  if (state.phase!=='build') return;
  state.wave++;
  if (state.wave > WAVES.length) return;
  const w = WAVES[state.wave-1];
  // 动态路线图：每波随机选一个活跃入口
  if (MAPS[state.mapId].dynamic){
    state.activePath = Math.floor(Math.random()*MAPS[state.mapId].paths.length);
    showHint(`本波怪从${state.activePath===0?'南':'北'}门入口来！`, 2500);
  }
  state.spawnQueue = [];
  for (const g of w.groups){
    for (let i=0;i<g.count;i++){
      state.spawnQueue.push({ delay: state.spawnQueue.length ? state.spawnQueue[state.spawnQueue.length-1].delay + g.gap : 0,
        type:g.type, hp:g.hp, speed:g.speed, bounty:g.bounty, armor:g.armor||0 });
    }
  }
  state.spawnTimer = 0; state.spawned = 0;
  state.phase = 'wave';
  if (net.room) netEv({ k:'phase', wave:state.wave, phase:'wave' });
  updateHUD(); updateWaveInfo('');
}
function updateSpawns(dt){
  if (state.phase!=='wave' || !isAuthority()) return;
  state.spawnTimer += dt;
  while (state.spawned < state.spawnQueue.length && state.spawnQueue[state.spawned].delay <= state.spawnTimer){
    const s = state.spawnQueue[state.spawned++];
    makeEnemy(s.type, s.hp, s.speed, s.bounty, s.armor);
  }
  if (state.spawned >= state.spawnQueue.length && state.enemies.length===0){
    // 波次结束
    const w = WAVES[state.wave-1];
    if (net.room){ for (const pid of Object.keys(net.golds)) addGold(pid, w.cb); }
    else { state.gold += w.cb; state.goldEarned += w.cb; }
    if (state.wave >= WAVES.length){ victory(); return; }
    state.phase = 'build'; state.buildLeft = BUILD_TIME;
    if (net.room) netEv({ k:'phase', wave:state.wave, phase:'build', buildLeft:BUILD_TIME });
    updateHUD();
  }
}

/* ================= 主循环 ================= */

let elapsed = 0;
const clock = new THREE.Clock();
let snapTimer = 0, hudTimer = 0;

// 球攻击循环：房主真实结算，客户端纯画面
function ballLoop(dt){
  for (const ball of [...state.balls]){
    // 影分身到期回收（未到期的影分身和普通球一样索敌开火）
    if (ball.isPhantom && elapsed >= ball.expireAt){
      if (ball.phKey) netEv({ k:'ph', key:ball.phKey, on:0 });
      scene.remove(ball.mesh);
      disposeObj(ball.mesh);
      state.balls = state.balls.filter(b=>b!==ball);
      continue;
    }
    // 禁锢恢复
    if (ball.disabledUntil && elapsed >= ball.disabledUntil){
      ball.disabledUntil = 0;
      ball.mesh.material.opacity = ball.isPhantom ? 0.75 : 1;
      ball.mesh.material.transparent = ball.isPhantom;
    }
    const t = BALL_TYPES[ball.type];
    if (ball.disabledUntil) continue;
    // 影分身球：定期召唤分身（仅本体可召唤，仅房主模拟，画面走事件）
    if (isAuthority() && t.phantom && !ball.isPhantom){
      ball.phantomCd -= dt;
      if (ball.phantomCd <= 0){ ball.phantomCd = t.phantom; spawnPhantom(ball); }
    }
    if (!t.dmg) continue;
    ball.cd -= dt;
    if (ball.cd > 0) continue;
    const range = t.range;
    let best = null;
    for (const e of state.enemies){
      if (e.mesh.position.distanceTo(ball.mesh.position) <= range){
        if (!best || e.progress > best.progress) best = e;
      }
    }
    if (best){ fire(ball, best); ball.cd = 1/(t.rate * upRateMul(ball.type)); }
  }
}

function updateEnemyBar(e){
  const ratio = Math.max(e.hp/e.maxHp, 0);
  e.bar.bg.position.copy(e.mesh.position).add(new THREE.Vector3(0, ENEMY_TYPES[e.type].r+0.55, 0));
  e.bar.fg.position.copy(e.bar.bg.position);
  e.bar.fg.scale.x = 1.0*ratio;
  e.bar.fg.position.x -= (1-ratio)*0.5;
  e.bar.fg.material.color.setHSL(0.33*ratio, 0.8, 0.5);
}

function tick(){
  requestAnimationFrame(tick);
  let dt = Math.min(clock.getDelta(), 0.1) * state.speed;
  if (state.phase==='menu' || state.phase==='over' || state.phase==='win') dt = 0;
  elapsed += dt;

  if (window.__portal){
    window.__portal.rotation.z += dt*1.5;
    window.__crystal.rotation.y += dt*1.2;
    window.__crystal.position.y = 1.4 + Math.sin(elapsed*2)*0.12;
  }

  if (isAuthority()){
    if (state.phase==='build'){
      state.buildLeft -= dt;
      updateWaveInfo(`第 ${state.wave+1} 波准备中… <b>${Math.ceil(Math.max(state.buildLeft,0))}s</b>　下一波：${nextWaveText()}`);
      if (state.buildLeft <= 0) startWave();
    }
    updateSpawns(dt);

    // 敌人移动
    for (const e of [...state.enemies]){
      const sp = e.speed * (elapsed < e.slowUntil ? e.slowF : 1) * (elapsed < (state.hasteUntil||0) ? 1.5 : 1);
      positionOnPath(e, e.progress + sp*dt);
      if (e.dead) continue;
      smoothTurn(e, dt);
      // 毒素结算
      if (elapsed < e.poisonUntil && e.poisonDps > 0){
        damageEnemy(e, e.poisonDps*dt, e.poisonOwner);
        if (e.dead) continue;
      }
      updateEnemyBar(e);
      // 治愈怪：周期性治疗周围同伴
      if (ENEMY_TYPES[e.type].healer){
        e.healCd -= dt;
        if (e.healCd <= 0){
          e.healCd = 3;
          for (const o of state.enemies){
            if (o===e || o.dead || o.hp >= o.maxHp) continue;
            if (e.mesh.position.distanceTo(o.mesh.position) <= 5) o.hp = Math.min(o.maxHp, o.hp + o.maxHp*0.06);
          }
        }
      }
      // Boss：召唤 + 技能轮盘（干扰/摧毁/恢复/路线干扰）
      if (e.type==='boss'){
        e.summonCd -= dt;
        if (e.summonCd <= 0){
          e.summonCd = 6;
          for (let i=0;i<2;i++) makeEnemy('grunt', 60, 2.0, 5, 0, Math.max(0, e.progress - 1.25), e.path);
        }
        e.disruptCd -= dt;
        if (e.disruptCd <= 0){
          e.disruptCd = 7;
          bossAct(e);
        }
      }
    }

    // 球攻击
    if (state.phase==='wave'){
      ballLoop(dt);
      updateProjectiles(dt);
    }

    // 联机广播：敌人快照 10Hz，面板状态按需
    if (net.room){
      snapTimer += dt; hudTimer += dt;
      if (snapTimer >= 0.1){ snapTimer = 0; netSendSnap(false); }
      if (hudTimer >= 0.5 || net.hudDirty){ hudTimer = 0; net.hudDirty = false; netSendSnap(true); }
    }
  } else {
    // 客户端：画面跟随 + 本地倒计时 + 装饰性弹道
    if (state.phase==='build'){
      state.buildLeft -= dt;
      updateWaveInfo(`第 ${state.wave+1} 波准备中… <b>${Math.ceil(Math.max(state.buildLeft,0))}s</b>　下一波：${nextWaveText()}`);
    }
    for (const e of state.enemies){
      if (e.eid==null) continue;
      const k = Math.min(1, dt*10);
      const dx = e.tx - e.mesh.position.x, dz = e.tz - e.mesh.position.z;
      e.mesh.position.x += dx*k;
      e.mesh.position.z += dz*k;
      e.mesh.position.y = ENEMY_TYPES[e.type].r + 0.15;
      if (Math.abs(dx)+Math.abs(dz) > 0.001){ e.dirX = dx; e.dirZ = dz; smoothTurn(e, dt); }
      updateEnemyBar(e);
    }
    if (state.phase==='wave'){
      ballLoop(dt);
      updateProjectiles(dt);
    }
  }

  updateFx(dt);
  renderer.render(scene, camera);
}
tick();

// Boss 技能轮盘：摧毁 / 恢复 / 路线干扰 / 禁锢降星转换（房主计算，事件同步画面）
function bossAct(boss, force){
  const roll = force != null ? force : Math.random();
  if (roll < 0.22){ bossSmash(boss); return; }
  if (roll < 0.44){ bossHeal(boss); return; }
  if (roll < 0.66){ bossHaste(boss); return; }
  bossDisrupt(boss);
}
// 摧毁：随机打掉一颗球
function bossSmash(boss){
  const real = state.balls.filter(b=>!b.isPhantom);
  if (!real.length) return;
  const victim = real[Math.floor(Math.random()*real.length)];
  const ci = cells.indexOf(victim.cell);
  if (ci < 0) return;
  const name = BALL_TYPES[victim.type].name;
  netEv({ k:'disrupt', ci, smash:1, text:`Boss 摧毁了${ballOwnerName(victim)}的${name}！` });
}
// 恢复：BOSS 回血（不超上限），血条走快照同步
function bossHeal(boss){
  if (boss.dead) return;
  boss.hp = Math.min(boss.maxHp, boss.hp + boss.maxHp*0.12);
  netEv({ k:'disrupt', text:'Boss 恢复了部分护盾！' });
}
// 路线干扰：全体怪加速 5 秒
function bossHaste(boss){
  state.hasteUntil = elapsed + 5;
  netEv({ k:'disrupt', text:'Boss 干扰了路线，怪群全体加速！' });
}
// 干扰：禁锢 / 降星 / 转换
function bossDisrupt(boss){
  const real = state.balls.filter(b=>!b.isPhantom);
  if (!real.length) return;
  const victim = real[Math.floor(Math.random()*real.length)];
  const ci = cells.indexOf(victim.cell);
  if (ci < 0) return;
  const name = BALL_TYPES[victim.type].name;
  const roll = Math.random();
  let m;
  if (roll < 0.34){
    m = { k:'disrupt', ci, dis:1, text:`Boss 禁锢了${ballOwnerName(victim)}的${name}！` };
  } else if (roll < 0.67){
    if (victim.level > 1){
      m = { k:'disrupt', ci, lv:victim.level-1, text:`Boss 把${ballOwnerName(victim)}的${name}降到了 Lv.${victim.level-1}！` };
    } else {
      m = { k:'disrupt', ci, dis:1, text:`Boss 禁锢了${ballOwnerName(victim)}的${name}！` };
    }
  } else {
    const others = BALL_KEYS.filter(k=>k!==victim.type);
    const nt = others[Math.floor(Math.random()*others.length)];
    m = { k:'disrupt', ci, type:nt, text:`Boss 把${ballOwnerName(victim)}的${name}变成了${BALL_TYPES[nt].name}！` };
  }
  netEv(m);
}

function nextWaveText(){
  if (state.wave >= WAVES.length) return '';
  const w = WAVES[state.wave];
  return w.preview || `小怪 ×${w.groups[0].count}`;
}

/* ================= UI ================= */

const $ = id => document.getElementById(id);
function drawCost(){ return Math.min(DRAW_COST_BASE + 5*Math.floor((state.totalDraws||0)/6), 60); }
function updateHUD(){
  const cost = drawCost();
  $('gold').textContent = state.gold;
  $('lives').textContent = state.lives;
  const dt = $('dustTop'); if (dt) dt.textContent = '✨ ' + meta.dust;
  $('waveLabel').textContent = state.phase==='win'||state.phase==='over' ? `第 ${state.wave} 波` : `第 ${Math.min(state.wave+ (state.phase==='build'?1:0), WAVES.length)} 波`;
  $('drawBtn').textContent = `抽球 ${cost} SP`;
  $('drawBtn').disabled = state.phase!=='build' && state.phase!=='wave' ? true : (state.gold < cost || !cells.some(c=>!c.ball));
  const wb = $('waveBtn');
  if (state.phase==='build'){ wb.style.display=''; wb.textContent = `开波 +5 SP (${Math.ceil(Math.max(state.buildLeft,0))}s)`; wb.disabled = false; wb.classList.add('counting'); }
  else { wb.style.display=''; wb.disabled = state.phase!=='build'; if (state.phase!=='build') wb.style.display='none'; }
}
function updateWaveInfo(html){ $('waveInfo').innerHTML = html; }
function showHint(text, ms=2200){
  const h = $('hint'); h.textContent = text; h.style.display='block';
  clearTimeout(showHint._t); showHint._t = setTimeout(()=>h.style.display='none', ms);
}
function flashDamage(){
  const f = $('flash'); f.style.transition='none'; f.style.opacity=1;
  requestAnimationFrame(()=>{ f.style.transition='opacity .6s'; f.style.opacity=0; });
}

function showBallPanel(ball, readonly){
  const t = BALL_TYPES[ball.type];
  state.selected = ball;
  $('bpName').textContent = t.name;
  $('bpName').style.color = '#'+t.color.toString(16).padStart(6,'0');
  $('bpLv').textContent = 'Lv.'+ball.level;
  let extra = '';
  if (ball.type==='holy') extra = `　当前加成：+${Math.round(ball.level*t.aura*100)}%`;
  if (ball.aura && ball.type!=='holy') extra = `　圣光加成：+${Math.round(ball.aura*100)}%`;
  $('bpDesc').textContent = `${t.desc}　伤害 ${Math.round(ballDmg(ball))}${extra}`;
  $('sellBtn').style.display = (readonly || (net.room && ball.owner!==net.id)) ? 'none' : '';
  // 局内升级：全场同类型球受益，价格递增
  const ub = $('upgradeBtn');
  const lv = state.upLv?.[ball.type]||0;
  if (readonly || lv >= UP_MAX){ ub.style.display = 'none'; }
  else {
    ub.style.display = '';
    ub.textContent = lv ? `升级 ${t.name} Lv.${lv}→${lv+1}（${upCost(lv)} SP）` : `升级 ${t.name}（${upCost(0)} SP）`;
    ub.disabled = state.gold < upCost(lv);
  }
  $('ballPanel').style.display = 'block';
  // 选中高亮
  for (const c of cells){
    c.mesh.material.color.set(c.ball===ball ? 0xffe066 : c.baseColor);
  }
}
function hideBallPanel(){
  state.selected = null;
  $('ballPanel').style.display = 'none';
  for (const c of cells) c.mesh.material.color.set(c.baseColor);
}

/* ---- 输入 ---- */
const ray = new THREE.Raycaster();
function pick(ev){
  const pt = new THREE.Vector2(
    (ev.clientX/innerWidth)*2-1, -(ev.clientY/innerHeight)*2+1);
  ray.setFromCamera(pt, camera);
  const hits = ray.intersectObjects(cells.map(c=>c.mesh));
  return hits.length ? hits[0].object.userData.cell : null;
}
addEventListener('pointerdown', ev => {
  if (state.phase!=='build' && state.phase!=='wave') return;
  if (ev.target.closest('#ballPanel') || ev.target.closest('#bottombar') || ev.target.closest('#topbar')) return;
  const cell = pick(ev);
  if (!cell){ hideBallPanel(); return; }
  if (!cell.ball){ hideBallPanel(); return; }
  const ball = cell.ball;
  if (state.selected && state.selected!==ball){
    if (net.room){
      if (state.selected.owner!==net.id || ball.owner!==net.id){ showHint('只能合成自己的球哦'); return; }
      netSend({ k:'merge', a:cells.indexOf(state.selected.cell), b:cells.indexOf(ball) });
      hideBallPanel(); return;
    }
    const nt = myDeck()[Math.floor(Math.random()*myDeck().length)];
    const ok = mergeBalls(state.selected, ball, nt);
    if (ok){ hideBallPanel(); showHint('合成！升到 Lv.'+ (ball.level) +' 💥'); updateHUD(); return; }
  }
  showBallPanel(ball, net.room && ball.owner!==net.id);
});

/* ---- 按钮 ---- */
function drawBall(cellArg){
  const cost = drawCost();
  const empty = cells.filter(c=>!c.ball);
  if (state.gold < cost) return null;
  if (!empty.length) return null;
  state.gold -= cost;
  const deck = myDeck();
  let type = deck[Math.floor(Math.random()*deck.length)];   // 只从当前阵容抽
  if (!state.totalDraws) type = deck.includes('spark') ? 'spark' : deck[0];   // 首抽保底输出
  state.totalDraws = (state.totalDraws||0) + 1;
  if (!meta.seen[type]){ meta.seen[type] = true; saveMeta(); }
  const cell = (cellArg && !cellArg.ball) ? cellArg : empty[Math.floor(Math.random()*empty.length)];
  placeBall(cell, type);
  showHint(`抽到 ${BALL_TYPES[type].name}！`);
  updateHUD();
  return type;
}
$('drawBtn').addEventListener('click', () => {
  const cost = drawCost();
  if (state.gold < cost){ showHint('SP 不够啦'); return; }
  if (!cells.some(c=>!c.ball)){ showHint('格子满了，先合成腾位置'); return; }
  if (net.room){ netSend({ k:'draw' }); return; }
  drawBall();
});
// 局内升级：SP 升级全场同类型球
$('upgradeBtn').addEventListener('click', () => {
  const b = state.selected; if (!b) return;
  if (net.room){
    if (b.owner!==net.id){ showHint('只能升级自己的球所属类型'); return; }
    netSend({ k:'upgrade', type:b.type });
    return;
  }
  const lv = state.upLv?.[b.type]||0;
  const cost = upCost(lv);
  if (lv >= UP_MAX) return;
  if (state.gold < cost){ showHint('SP 不够啦'); return; }
  state.gold -= cost;
  state.upLv[b.type] = lv+1;
  for (const c of cells) if (c.ball) updateBallLabel(c.ball);
  showHint(`${BALL_TYPES[b.type].name} 全队升级到 ${lv+1} 级！伤害+25% 攻速+10%`);
  updateHUD();
});
$('waveBtn').addEventListener('click', () => {
  if (state.phase!=='build') return;
  if (net.room){ netSend({ k:'wave' }); return; }
  state.gold += 5; state.goldEarned += 5;
  startWave();
});
$('speedBtn').addEventListener('click', () => {
  if (net.room){ netSend({ k:'speed' }); return; }
  state.speed = state.speed===1 ? 2 : 1;
  $('speedBtn').textContent = state.speed + 'x';
});
$('sellBtn').addEventListener('click', () => {
  const b = state.selected; if (!b) return;
  if (net.room){
    if (b.owner!==net.id){ showHint('只能卖自己的球'); return; }
    netSend({ k:'sell', ci:cells.indexOf(b.cell) });
    hideBallPanel();
    return;
  }
  const refund = 15 * Math.pow(2, b.level-1);
  state.gold += refund;
  removeBall(b);
  showHint(`卖出 +${refund} SP`);
  updateHUD();
});
$('closePanel').addEventListener('click', hideBallPanel);

function awardDust(){
  const earned = state.wave + (state.phase==='win' ? 15 : 0);
  meta.dust += earned; saveMeta();
  return earned;
}
function gameOver(){
  state.phase = 'over';
  if (net.room && net.isHost) netPub({ t:'ev', id:net.id, k:'over', wave:state.wave, kills:state.kills, lives:Math.max(state.lives,0) });
  showResult(false);
}
function victory(){
  state.phase = 'win';
  if (net.room && net.isHost) netPub({ t:'ev', id:net.id, k:'win', wave:state.wave, kills:state.kills, lives:state.lives });
  showResult(true);
}
function showResult(win){
  if (state.resultShown) return;   // 结算幂等：一局只结算一次
  state.resultShown = true;
  const dust = awardDust();
  $('resultTitle').textContent = win ? '🏆 守住了！' : '基地失守…';
  const killLine = net.room ? `团队击杀 ${state.kills} 只` : `击杀 ${state.kills} 只`;
  const goldLine = net.room ? '' : `<br>累计赚了 ${state.goldEarned} SP`;
  $('resultStats').innerHTML = win
    ? `10 波全部守住！${killLine}${goldLine}<br>✨ 获得 ${dust} 星尘（共 ${meta.dust}）`
    : `坚持到了第 ${state.wave} 波　${killLine}${goldLine}<br>✨ 获得 ${dust} 星尘（共 ${meta.dust}）`;
  const rb = $('retryBtn');
  if (net.room && !net.isHost){ rb.textContent = '等房主开新一局'; rb.disabled = true; }
  else { rb.textContent = '再来一局'; rb.disabled = false; }
  saveBest(win ? WAVES.length : state.wave);
  $('resultOverlay').style.display = 'flex';
  hideBallPanel();
}
function saveBest(w){
  const best = Number(localStorage.getItem('td4_best')||0);
  if (w > best) localStorage.setItem('td4_best', w);
  $('bestLabel').textContent = best ? `历史最远：第 ${best} 波` : '';
}

function resetGame(){
  for (const b of [...state.balls]) removeBall(b);
  for (const e of [...state.enemies]){
    scene.remove(e.mesh); scene.remove(e.bar.bg); scene.remove(e.bar.fg);
    disposeObj(e.mesh); disposeObj(e.bar.bg); disposeObj(e.bar.fg);
  }
  state.enemies = [];
  for (const pr of state.projectiles) scene.remove(pr.mesh);   // 先摘弹道再清数组（共享资源，无需释放）
  state.projectiles = [];
  for (const f of state.fx){ scene.remove(f.mesh); disposeObj(f.mesh); }   // 残留特效一并清
  state.fx = [];
  buildMap(state.mapId);
  state.gold = START_GOLD + 15*(meta.up.gold||0) + (MAPS[state.mapId].bonus||0);
  state.lives = START_LIVES + 2*(meta.up.life||0);
  state.wave = 0;
  state.kills = 0; state.goldEarned = 0; state.speed = 1; state.totalDraws = 0;
  state.upLv = {}; state.resultShown = false; state.hasteUntil = 0; state.activePath = null;
  $('speedBtn').textContent = '1x';
  $('retryBtn').disabled = false; $('retryBtn').textContent = '再来一局';
  state.phase = 'build'; state.buildLeft = FIRST_BUILD_TIME;
  if (net.room){
    state.buildLeft = 45;   // 等朋友进房
    // 只有房主重置权威经济；必须保留房间内所有玩家，而不是只重置房主。
    if (net.isHost){
      const economy = resetRoomEconomy([net.id, ...Object.keys(net.peers)], state.gold);
      net.golds = economy.golds;
      net.draws = economy.draws;
      net.hudDirty = true;
    }
  }
  $('resultOverlay').style.display = 'none';
  updateHUD();
}
$('startBtn').addEventListener('click', () => {
  $('startOverlay').style.display = 'none';
  resetGame();
});
$('retryBtn').addEventListener('click', () => {
  if (net.room){
    if (!net.isHost){ showHint('等房主开新一局'); return; }
    resetGame();
    netEv({ k:'reset' });
    netEv({ k:'phase', wave:0, phase:'build', buildLeft:state.buildLeft });
    // resetGame on peers clears their local board, but the reset event carries no economy snapshot.
    // Send each peer the authoritative post-reset state so their gold/draw counters cannot stay stale.
    for (const pid of Object.keys(net.peers)) netSendFull(pid);
    return;
  }
  resetGame();
});

/* ---- 地图选择 ---- */
function renderMapBtns(){
  const box = $('mapBtns'); box.innerHTML = '';
  if (net.room) return;   // 房间模式地图跟房主走
  for (const [id, m] of Object.entries(MAPS)){
    const b = document.createElement('button');
    b.className = 'mapBtn' + (state.mapId===id ? ' on' : '');
    b.textContent = m.name;
    b.addEventListener('click', () => {
      state.mapId = id; meta.mapId = id; saveMeta();
      buildMap(id);
      renderMapBtns();
    });
    box.appendChild(b);
  }
}
renderMapBtns();

/* ---- 图鉴 / 养成 / 皮肤 / 阵容 ---- */
function openPanel(id){
  for (const p of ['pediaPanel','growPanel','skinPanel','deckPanel']) $(p).style.display = 'none';
  $(id).style.display = 'flex';
}
function closePanels(){ for (const p of ['pediaPanel','growPanel','skinPanel','deckPanel']) $(p).style.display = 'none'; }
$('pediaBtn').addEventListener('click', () => { renderPedia(); openPanel('pediaPanel'); });
$('growBtn').addEventListener('click', () => { renderGrow(); openPanel('growPanel'); });
$('skinBtn').addEventListener('click', () => { renderSkins(); openPanel('skinPanel'); });
$('deckBtn').addEventListener('click', () => { renderDeck(); openPanel('deckPanel'); });
for (const id of ['pediaClose','growClose','skinClose','deckClose']) $(id).addEventListener('click', closePanels);

// 阵容编辑：9 选 5，保存到存档，抽球/合成只出阵容内的球
function renderDeck(){
  const box = $('deckList'); box.innerHTML = '';
  for (const [k,t] of Object.entries(BALL_TYPES)){
    const on = meta.deck.includes(k);
    const d = document.createElement('div');
    d.className = 'growItem' + (on ? '' : ' locked');
    d.style.opacity = on ? '1' : '.55';
    d.innerHTML = `<div><b style="color:#${t.color.toString(16).padStart(6,'0')}">${t.name}</b><br><span>${t.desc}</span></div>`;
    const btn = document.createElement('button');
    btn.textContent = on ? '上阵中' : '上阵';
    btn.addEventListener('click', () => {
      if (meta.deck.includes(k)) return;
      if (meta.deck.length >= 5){ showHint('阵容满 5 个了，先下掉一个'); return; }
      meta.deck.push(k); saveMeta();
      renderDeck();
    });
    const off = document.createElement('button');
    off.textContent = '下阵';
    off.style.background = '#c92a2a';
    off.addEventListener('click', () => {
      if (meta.deck.length <= 1){ showHint('至少留一种球'); return; }
      meta.deck = meta.deck.filter(x=>x!==k); saveMeta();
      renderDeck();
    });
    d.appendChild(btn); d.appendChild(off);
    box.appendChild(d);
  }
  $('deckCount').textContent = `已上阵 ${meta.deck.length}/5：${meta.deck.map(k=>BALL_TYPES[k].name).join('、')}`;
}

function renderPedia(){
  const box = $('pediaList'); box.innerHTML = '';
  for (const [k,t] of Object.entries(BALL_TYPES)){
    const d = document.createElement('div');
    d.className = 'pediaItem' + (meta.seen[k] ? '' : ' locked');
    d.innerHTML = `<b style="color:#${t.color.toString(16).padStart(6,'0')}">${meta.seen[k] ? t.name : '？？？'}</b><span>${meta.seen[k] ? t.desc : '抽到后解锁图鉴'}</span>`;
    box.appendChild(d);
  }
}
function renderGrow(){
  $('dustLabel').textContent = `✨ 星尘：${meta.dust}`;
  const box = $('growList'); box.innerHTML = '';
  for (const [k,u] of Object.entries(UPGRADES)){
    const lv = meta.up[k]||0, maxed = lv >= u.max, cost = u.cost(lv);
    const d = document.createElement('div');
    d.className = 'growItem';
    d.innerHTML = `<div><b>${u.name} Lv.${lv}</b><br><span>${u.desc}</span></div>`;
    const btn = document.createElement('button');
    btn.textContent = maxed ? '已满级' : `升级 ${cost}✨`;
    btn.disabled = maxed || meta.dust < cost;
    btn.addEventListener('click', () => {
      if (meta.dust < cost || maxed) return;
      meta.dust -= cost; meta.up[k] = lv+1; saveMeta();
      renderGrow();
    });
    d.appendChild(btn);
    box.appendChild(d);
  }
}
function renderSkins(){
  const box = $('skinList'); box.innerHTML = '';
  for (const [k,s] of Object.entries(SKINS)){
    const owned = !!meta.skins[k], using = meta.skin === k;
    const d = document.createElement('div');
    d.className = 'growItem';
    d.innerHTML = `<div><b>${s.name}</b></div>`;
    const btn = document.createElement('button');
    btn.textContent = using ? '使用中' : owned ? '使用' : `购买 ${s.cost}✨`;
    btn.disabled = using || (!owned && meta.dust < s.cost);
    btn.addEventListener('click', () => {
      if (using) return;
      if (!owned){
        if (meta.dust < s.cost) return;
        meta.dust -= s.cost; meta.skins[k] = true;
      }
      meta.skin = k; saveMeta();
      renderSkins();
    });
    d.appendChild(btn);
    box.appendChild(d);
  }
}

saveBest(0);
updateHUD();
updateWaveInfo('');

/* ================= 联机层（房间合作） ================= */

const BROKERS = ['wss://broker-cn.emqx.io:8084/mqtt','wss://broker.emqx.io:8084/mqtt'];
let brokerIdx = 0;

function netTopic(){ return 'td4r/' + net.room; }
function netPub(o){ try{ if (net.client && net.up) net.client.publish(netTopic(), JSON.stringify(o)); }catch(e){} }
// 房主：本地生效 + 广播给所有人
function netEv(m){
  applyEv(m);
  if (net.room && net.isHost) netPub(Object.assign({ t:'ev', id:net.id }, m));
}
// 玩家操作：房主本地执行，客户端发给房主
function netSend(m){
  if (!net.room) return;
  if (net.isHost) hostAct(net.id, m);
  else netPub(Object.assign({ t:'act', id:net.id }, m));
}

function netConnect(room, asHost, fresh=true){
  if (typeof mqtt === 'undefined'){ showHint('联机组件没加载出来，刷新页面再试'); return false; }
  net.room = room; net.isHost = asHost; net.syncGot = false;
  try{
    net.client = mqtt.connect(BROKERS[brokerIdx], {
      clientId:'td4_'+net.id+'_'+Date.now().toString(36),
      keepalive:30, reconnectPeriod:3000, connectTimeout:8000,
      will:{ topic:netTopic(), payload:JSON.stringify({ t:'leave', id:net.id }), qos:0, retain:false },
    });
  }catch(e){ return false; }
  net.client.on('connect', ()=>{
    net.up = true;
    net.client.subscribe(netTopic(), ()=>{});
    if (net.isHost){
      net.hostId = net.id;
      $('startOverlay').style.display = 'none';
      $('roomTag').textContent = '房间 ' + room;
      if (fresh){
        net.decks = { [net.id]: myDeck().slice() };
        resetGame();
        showHint('房间开好了！把房间号 '+room+' 告诉朋友');
      } else {
        showHint('连接恢复了，对局继续');
        // 主机断线期间队友可能错过事件；恢复后发送完整权威状态快照。
        for (const pid of Object.keys(net.peers)) netSendFull(pid);
      }
    } else {
      netPub({ t:'join', id:net.id, name:net.name, deck:myDeck() });
      netPub({ t:'sync', id:net.id });
      setTimeout(()=>{ if (!net.syncGot && net.room && !net.isHost) netEnd('没找到房间，检查房间号再试'); }, 5000);
    }
  });
  net.client.on('message', (t, p)=>{ let m; try{ m = JSON.parse(p.toString()); }catch(e){ return; } netReceive(m); });
  net.client.on('close', ()=>{ net.up = false; });
  return true;
}

function netEnd(msg){
  if (net.room) netPub({ t:'leave', id:net.id });
  try{ if (net.client) net.client.end(true); }catch(e){}
  net.client = null; net.up = false; net.room = null; net.isHost = false; net.hostId = null;
  net.peers = {}; net.golds = {}; net.draws = {}; net.decks = {};
  $('roomTag').textContent = '';
  $('startOverlay').style.display = 'flex';
  $('resultOverlay').style.display = 'none';
  for (const b of [...state.balls]) removeBall(b);
  for (const e of [...state.enemies]) if (e.eid != null) removeEnemyVisual(e);
  state.phase = 'menu';
  renderMapBtns();
  if (msg) showHint(msg);
}

function netSendSnap(){
  if (!net.room || !net.isHost) return;
  const e = state.enemies.map(en=>[en.eid, ENEMY_KEYS.indexOf(en.type),
    +en.mesh.position.x.toFixed(2), +en.mesh.position.z.toFixed(2),
    Math.round(en.hp), Math.round(en.maxHp), +en.progress.toFixed(2)]);
  const hud = { lives:state.lives, wave:state.wave, phase:state.phase, buildLeft:Math.max(state.buildLeft,0),
    speed:state.speed, golds:net.golds, draws:net.draws, kills:state.kills, ups:state.upLv };
  netPub({ t:'snap', id:net.id, e, hud });
}

function netSendFull(to){
  netPub({ t:'full', id:net.id, to,
    mapId:state.mapId, wave:state.wave, phase:state.phase, buildLeft:Math.max(state.buildLeft,0),
    lives:state.lives, golds:net.golds, draws:net.draws, kills:state.kills, ups:state.upLv,
    balls: state.balls.filter(b=>!b.isPhantom && b.cell).map(b=>({ ci:cells.indexOf(b.cell), pid:b.owner, type:b.type, lv:b.level })),
    enemies: state.enemies.map(en=>[en.eid, ENEMY_KEYS.indexOf(en.type),
      +en.mesh.position.x.toFixed(2), +en.mesh.position.z.toFixed(2),
      Math.round(en.hp), Math.round(en.maxHp), +en.progress.toFixed(2)]),
  });
}

// 客户端敌人画面
function makeEnemyVisual(eid, type, x, z, hp, mhp, progress){
  const t = ENEMY_TYPES[type];
  const mesh = buildEnemyMesh(type);
  const bar = hpBarSprite(); scene.add(bar.bg, bar.fg);
  scene.add(mesh);
  mesh.position.set(x, t.r+0.15, z);
  const e = { eid, type, mesh, bar, hp, maxHp:mhp, dead:false, tx:x, tz:z, progress:progress||0,
    dist:0, seg:0, path:null, speed:0, bounty:0, armor:0, slowUntil:0, slowF:1,
    poisonUntil:0, poisonDps:0, poisonOwner:null, enraged:false, baseColor:t.color, summonCd:0, disruptCd:0, healCd:0 };
  state.enemies.push(e);
  return e;
}
function removeEnemyVisual(e){
  scene.remove(e.mesh); scene.remove(e.bar.bg); scene.remove(e.bar.fg);
  disposeObj(e.mesh); disposeObj(e.bar.bg); disposeObj(e.bar.fg);
  state.enemies = state.enemies.filter(x=>x!==e);
}

// 事件生效：所有人在此统一改动棋盘/阶段（房主广播，客户端应用）
function applyEv(m){
  const k = m.k;
  if (k==='place'){
    const cell = cells[m.ci];
    if (cell && !cell.ball) placeBall(cell, m.type, m.lv||1, m.pid);
  }
  else if (k==='merge'){
    const a = cells[m.a] && cells[m.a].ball, b = cells[m.b] && cells[m.b].ball;
    if (a && b) mergeBalls(a, b, m.nt);
  }
  else if (k==='upgrade'){
    state.upLv[m.type] = m.lv;
    for (const c of cells) if (c.ball) updateBallLabel(c.ball);
    updateHUD();
  }
  else if (k==='sell'){
    const b = cells[m.ci] && cells[m.ci].ball;
    if (b) removeBall(b);
  }
  else if (k==='disrupt'){
    const b = cells[m.ci] && cells[m.ci].ball;
    if (b){
      if (m.smash){
        removeBall(b);
      } else {
        if (m.type && m.type!==b.type){
          b.type = m.type;
          const col = skinColor(BALL_TYPES[m.type].color);
          b.mesh.material.color = col; b.mesh.material.emissive = col;
        }
        if (m.lv) b.level = m.lv;
        if (m.dis){ b.disabledUntil = elapsed + 4; b.mesh.material.transparent = true; b.mesh.material.opacity = 0.3; }
        updateBallLabel(b); refreshAuras();
      }
    }
    showHint(m.text||'');
  }
  else if (k==='phase'){
    state.wave = m.wave; state.phase = m.phase;
    if (m.buildLeft != null) state.buildLeft = m.buildLeft;
    if (m.phase==='wave') updateWaveInfo('');
    updateHUD();
  }
  else if (k==='ph'){
    if (isAuthority()) return;   // 房主本地已生成
    if (m.on){
      const t = BALL_TYPES[m.type];
      const col = skinColor(t.color).offsetHSL(0,0,0.12);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12),
        new THREE.MeshStandardMaterial({ color:col, emissive:col, emissiveIntensity:0.7, transparent:true, opacity:0.75 }));
      mesh.position.set(m.x, 0.75, m.z);
      scene.add(mesh);
      state.balls.push({ type:m.type, level:m.lv, cell:null, mesh, label:null, ring1:null, ring2:null,
        cd:0, aura:0, isPhantom:true, phKey:m.key, expireAt: elapsed + 6, disabledUntil:0, owner:'remote' });
    } else {
      const ph = state.balls.find(b=>b.phKey===m.key);
      if (ph){ scene.remove(ph.mesh); disposeObj(ph.mesh); state.balls = state.balls.filter(b=>b!==ph); }
    }
  }
  else if (k==='hint'){ showHint(m.text); }
  else if (k==='over' || k==='win'){
    state.phase = (k==='win') ? 'win' : 'over';
    state.wave = m.wave; state.kills = m.kills;
    if (m.lives != null) state.lives = m.lives;
    showResult(m.k==='win');
  }
  else if (k==='reset'){ resetGame(); }
  else if (k==='join'){ net.peers[m.id] = m.name; if (m.id!==net.id) showHint((m.name||'队友')+' 加入了房间'); }
  else if (k==='leave'){ delete net.peers[m.id]; }
}

// 房主裁判：验证并执行玩家操作
function validDeck(d){
  return Array.isArray(d) && d.length===5 && d.every(k=>BALL_TYPES[k]) ? d : null;
}
function hostAct(pid, m){
  if (!net.isHost) return;
  if (m.k==='draw'){
    const cost = Math.min(DRAW_COST_BASE + 5*Math.floor((net.draws[pid]||0)/6), 60);
    if ((net.golds[pid]||0) < cost) return;
    const empty = cells.map((c,i)=>({c,i})).filter(o=>!o.c.ball);
    if (!empty.length) return;
    net.draws[pid] = (net.draws[pid]||0) + 1;
    if (pid===net.id) state.totalDraws = net.draws[pid];
    const deck = net.decks[pid] || myDeck();
    let type = deck[Math.floor(Math.random()*deck.length)];   // 只从该玩家阵容抽
    if (net.draws[pid]===1) type = deck.includes('spark') ? 'spark' : deck[0];
    if (pid===net.id && !meta.seen[type]){ meta.seen[type] = true; saveMeta(); }
    addGold(pid, -cost);
    const pick = empty[Math.floor(Math.random()*empty.length)];
    netEv({ k:'place', ci:pick.i, type, lv:1, pid });
    netEv({ k:'hint', text:`${peerName(pid)}抽到 ${BALL_TYPES[type].name}！` });
  }
  else if (m.k==='merge'){
    const a = cells[m.a] && cells[m.a].ball, b = cells[m.b] && cells[m.b].ball;
    if (!a || !b || a===b || a.owner!==pid || b.owner!==pid) return;
    if (a.isPhantom || b.isPhantom || a.type!==b.type || a.level!==b.level || a.level>=MAX_LEVEL) return;
    const deck = net.decks[pid] || myDeck();
    const nt = deck[Math.floor(Math.random()*deck.length)];   // 合成结果从该玩家阵容随机
    netEv({ k:'merge', a:m.a, b:m.b, nt });
    netEv({ k:'hint', text:`${peerName(pid)}合成！升到 Lv.${b.level+1} 💥` });
  }
  else if (m.k==='upgrade'){
    const lv = state.upLv?.[m.type]||0;
    if (!BALL_TYPES[m.type] || lv >= UP_MAX) return;
    const cost = upCost(lv);
    if ((net.golds[pid]||0) < cost) return;
    addGold(pid, -cost);
    netEv({ k:'upgrade', type:m.type, lv:lv+1 });
    netEv({ k:'hint', text:`${peerName(pid)}把${BALL_TYPES[m.type].name}全队升到 ${lv+1} 级！` });
  }
  else if (m.k==='sell'){
    const b = cells[m.ci] && cells[m.ci].ball;
    if (!b || b.owner!==pid) return;
    const refund = 15 * Math.pow(2, b.level-1);
    addGold(pid, refund);
    netEv({ k:'sell', ci:m.ci });
    netEv({ k:'hint', text:`${peerName(pid)}卖出球 +${refund} SP` });
  }
  else if (m.k==='wave'){
    if (state.phase!=='build') return;
    addGold(pid, 5);
    startWave();
  }
  else if (m.k==='speed'){
    state.speed = state.speed===1 ? 2 : 1;
    $('speedBtn').textContent = state.speed + 'x';
    net.hudDirty = true;
  }
}

function netReceive(m){
  if (!m || typeof m!=='object') return;
  if (typeof m.id !== 'string' || m.id.length===0 || m.id.length>16) return;   // 身份字段基本校验
  if (m.t==='leave'){
    if (m.id===net.id) return;
    if (m.id===net.hostId && !net.isHost){ netEnd('房主离开了，本局结束'); return; }
    applyEv({ k:'leave', id:m.id });
    return;
  }
  if (net.isHost){
    if (m.t==='join'){
      net.peers[m.id] = m.name||'玩家';
      const d = validDeck(m.deck);
      if (d) net.decks[m.id] = d.slice();
      if (net.golds[m.id]==null){
        net.golds[m.id] = START_GOLD + 15*(meta.up.gold||0);
        net.draws[m.id] = 0;
      }
      netEv({ k:'join', id:m.id, name:m.name });
      netSendFull(m.id);
      return;
    }
    // 未在房间的玩家发来的操作一律丢弃（防伪造身份）
    if (m.t==='sync'){ if (!net.peers[m.id]) return; netSendFull(m.id); return; }
    if (m.t==='act'){ if (!m.id || m.id===net.id || !net.peers[m.id]) return; hostAct(m.id, m); return; }
    return;
  }
  // 客户端：只信房主发来的事件与快照（防冒充房主）
  if (m.t==='ev' || m.t==='snap'){
    if (net.hostId && m.id!==net.hostId) return;
    if (m.t==='ev') applyEv(m); else netApplySnap(m);
    return;
  }
  if (m.t==='full'){ if (m.to===net.id && (!net.syncGot || m.id===net.hostId)) netApplyFull(m); return; }
}

function netApplySnap(m){
  if (isAuthority()) return;
  const seen = new Set();
  for (const row of m.e){
    const [eid, ti, x, z, hp, mhp, prog] = row;
    seen.add(eid);
    const type = ENEMY_KEYS[ti] || 'grunt';
    let e = state.enemies.find(v=>v.eid===eid);
    if (!e) e = makeEnemyVisual(eid, type, x, z, hp, mhp, prog);
    else { e.tx = x; e.tz = z; e.hp = hp; e.maxHp = mhp; e.progress = prog; e.type = type; }
  }
  for (const e of [...state.enemies]) if (e.eid!=null && !seen.has(e.eid)) removeEnemyVisual(e);
  const hud = m.hud;
  state.lives = hud.lives; state.wave = hud.wave; state.speed = hud.speed;
  if (hud.kills != null) state.kills = hud.kills;
  if (hud.phase && hud.phase!==state.phase) state.phase = hud.phase;
  state.buildLeft = hud.buildLeft;
  if (hud.golds && hud.golds[net.id]!=null) state.gold = hud.golds[net.id];
  if (hud.draws && hud.draws[net.id]!=null) state.totalDraws = hud.draws[net.id];
  if (hud.ups) state.upLv = hud.ups;
  updateHUD();
}

function netApplyFull(m){
  net.syncGot = true;
  net.hostId = m.id;
  state.mapId = m.mapId;
  buildMap(m.mapId);
  for (const b of [...state.balls]) removeBall(b);
  for (const e of [...state.enemies]) if (e.eid!=null) removeEnemyVisual(e);
  for (const b of m.balls){ const cell = cells[b.ci]; if (cell && !cell.ball) placeBall(cell, b.type, b.lv, b.pid); }
  for (const row of m.enemies) makeEnemyVisual(...row);
  state.wave = m.wave; state.phase = m.phase; state.buildLeft = m.buildLeft;
  state.lives = m.lives; state.kills = m.kills;
  if (m.ups) state.upLv = m.ups;
  state.gold = m.golds[net.id]||0; state.totalDraws = m.draws[net.id]||0;
  $('startOverlay').style.display = 'none';
  $('roomTag').textContent = '房间 ' + net.room;
  renderMapBtns();
  updateHUD();
  showHint('已进入房间，和房主一起守！');
}

// 开房 / 进房按钮
function readName(){
  const v = ($('nameInput').value||'').trim().slice(0,6);
  if (v){ net.name = v; try{ localStorage.setItem('td4_name', v); }catch(e){} }
  return net.name;
}
$('hostBtn').addEventListener('click', () => {
  readName();
  // 6 位房间号（去掉易混淆字符），比旧 4 位难撞得多；旧 4 位房间号作废
  const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let room = '';
  for (let i=0;i<6;i++) room += CHARS[Math.floor(Math.random()*CHARS.length)];
  netConnect(room, true);
});
$('joinBtn').addEventListener('click', () => {
  readName();
  const code = ($('roomInput').value||'').trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)){ showHint('房间号是 6 位字母数字'); return; }
  netConnect(code, false);
  showHint('连接中…');
});

// 中转断了自动换线重连（不重置对局）
setInterval(()=>{
  if (net.room && !net.up){
    brokerIdx = (brokerIdx+1) % BROKERS.length;
    const room = net.room, asHost = net.isHost;
    try{ if (net.client) net.client.end(true); }catch(e){}
    net.client = null;
    netConnect(room, asHost, false);
  }
}, 20000);

/* 调试出口（自动化测试用） */
window.__td4 = { state, startWave, placeBall, removeBall, drawBall, drawCost, buildMap, meta, cells, makeEnemy, damageEnemy, killEnemy, mergeBalls, WAVES, BALL_TYPES, MAPS, ENEMY_TYPES, pathLen:()=>state.pathLen, resetGame, updateHUD, net, netConnect, netEnd, hostAct, applyEv, netEv, netSend, netSendSnap, netSendFull, makeEnemyVisual, removeEnemyVisual, isAuthority, addGold, netReceive, myDeck, upCost, UP_MAX, validDeck, showResult, GRID_X, GRID_Z, refreshAuras, ballDmg, bossAct, ballLoop, spawnPhantom, updateSpawns, updateProjectiles, updateFx, disposeObj, mem:()=>({ geo:renderer.info.memory.geometries, tex:renderer.info.memory.textures }) };
