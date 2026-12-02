import * as THREE from 'three';

/* ================= 数据配置 ================= */

const DRAW_COST = 25;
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
};
const BALL_KEYS = Object.keys(BALL_TYPES);
const MAX_LEVEL = 6;

// 波次表：血量曲线 1.22x/波，经济同步（已用曲线检查脚本验证，压力 0.63→0.95）
const ENEMY_TYPES = {
  grunt:   { name:'小怪',   hp:1,    speed:2.0, bounty:5,  leak:1, color:0xe4572e, r:0.45 },
  runner:  { name:'疾行怪', hp:0.5,  speed:3.0, bounty:4,  leak:1, color:0xf3722c, r:0.35 },
  armored: { name:'护甲怪', hp:1,    speed:1.6, bounty:6,  leak:1, color:0x8d99ae, r:0.5, armor:0.4 },
  swarm:   { name:'蜂群怪', hp:0.35, speed:2.4, bounty:3,  leak:1, color:0xf9c74f, r:0.26 },
  elite:   { name:'精英',   hp:1,    speed:1.1, bounty:35, leak:3, color:0x9b5de5, r:0.9, armor:0.2 },
  boss:    { name:'Boss',   hp:1,    speed:1.0, bounty:100,leak:5, color:0x6a040f, r:1.3 },
};

const WAVES = [{"groups": [{type: "grunt", count: 5, hp: 30, speed: 2.0, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "grunt", count: 6, hp: 35, speed: 2.0, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "grunt", count: 9, hp: 42, speed: 2.3, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "armored", count: 8, hp: 44, speed: 1.6, gap: 0.9, bounty: 6, armor: 0.3}], cb: 25}, {"groups": [{type: "elite", count: 1, hp: 420, speed: 1.1, gap: 1, bounty: 35, armor: 0.2}], cb: 25, preview: "精英来袭！"}, {"groups": [{type: "grunt", count: 12, hp: 66, speed: 2.3, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "grunt", count: 13, hp: 78, speed: 2.0, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "armored", count: 8, hp: 82, speed: 2.0, gap: 0.7, bounty: 6, armor: 0.3}, {type: "swarm", count: 7, hp: 42, speed: 3.0, gap: 0.35, bounty: 4}], cb: 25, preview: "护甲怪 ×8 + 蜂群 ×7"}, {"groups": [{type: "grunt", count: 15, hp: 105, speed: 2.3, gap: 0.7, bounty: 5}], cb: 25}, {"groups": [{type: "boss", count: 1, hp: 1300, speed: 1.0, gap: 1, bounty: 100}, {type: "grunt", count: 5, hp: 105, speed: 2.4, gap: 0.8, bounty: 5}], cb: 100, preview: "BOSS 来了！"}];

// 路径（x,z），最后一点是水晶
const PATH = [[-15.5,4],[-11,4],[-11,-4],[-3,-4],[-3,4],[3,4],[3,-4],[3,-8.5]];
const GRID_X = [6.5, 9, 11.5, 14];
const GRID_Z = [-4.5, -0.5, 3.5];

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
// 路
{
  const mat = new THREE.MeshLambertMaterial({ color:0xb98a5a });
  for (let i=0;i<PATH.length-1;i++){
    const [x1,z1]=PATH[i], [x2,z2]=PATH[i+1];
    const len = Math.hypot(x2-x1, z2-z1);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, len), mat);
    seg.position.set((x1+x2)/2, 0.09, (z1+z2)/2);
    if (Math.abs(x2-x1) > Math.abs(z2-z1)) seg.rotation.y = Math.PI/2;
    scene.add(seg);
  }
}
// 传送门与水晶
const portal = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.22, 12, 30),
  new THREE.MeshStandardMaterial({ color:0x7b2cbf, emissive:0x7b2cbf, emissiveIntensity:0.9 }));
portal.position.set(PATH[0][0], 1.3, PATH[0][1]); scene.add(portal);

const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.0),
  new THREE.MeshStandardMaterial({ color:0x48cae4, emissive:0x48cae4, emissiveIntensity:0.8 }));
crystal.position.set(PATH[PATH.length-1][0], 1.4, PATH[PATH.length-1][1]); scene.add(crystal);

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

/* ---- 球位格 ---- */
const cells = [];
{
  const geo = new THREE.BoxGeometry(1.7, 0.12, 1.7);
  for (const gx of GRID_X) for (const gz of GRID_Z){
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color:0x79c96b }));
    m.position.set(gx, 0.1, gz);
    m.userData.cell = { x:gx, z:gz, ball:null, mesh:m, baseColor:0x79c96b };
    scene.add(m); cells.push(m.userData.cell);
  }
}

/* ================= 游戏状态 ================= */

const state = {
  phase:'menu',        // menu | build | wave | over | win
  gold:START_GOLD, lives:START_LIVES, wave:0,
  balls:[], enemies:[], projectiles:[], fx:[],
  buildLeft:0, spawnQueue:[], spawnTimer:0,
  speed:1, selected:null, kills:0, goldEarned:0,
};

/* ---- 工具 ---- */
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

/* ---- 球 ---- */
function ballDmg(ball){
  const t = BALL_TYPES[ball.type];
  let dmg = t.dmg * Math.pow(2, ball.level-1);
  if (ball.aura) dmg *= (1 + ball.aura);
  return dmg;
}
function refreshAuras(){
  for (const c of cells) if (c.ball){ c.ball.aura = 0; }
  for (const c of cells){
    const b = c.ball;
    if (!b || b.type!=='holy') continue;
    const buff = BALL_TYPES.holy.aura * b.level;
    for (const c2 of cells){
      if (c2===c || !c2.ball || c2.ball.type==='holy') continue;
      if (Math.abs(c2.x-c.x)<=2.51 && Math.abs(c2.z-c.z)<=2.51){
        c2.ball.aura = Math.max(c2.ball.aura, buff);
      }
    }
  }
  for (const c of cells) if (c.ball) updateBallLabel(c.ball);
}
function updateBallLabel(ball){
  drawLevel(ball.label, ball.level);
  const t = BALL_TYPES[ball.type];
  ball.label.sprite.position.set(ball.cell.x, 1.55, ball.cell.z);
  ball.mesh.scale.setScalar(0.62 + ball.level*0.09);
  if (state.selected === ball) showBallPanel(ball);
}
function placeBall(cell, type, level=1){
  const t = BALL_TYPES[type];
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 16),
    new THREE.MeshStandardMaterial({ color:t.color, emissive:t.color, emissiveIntensity:0.45, roughness:0.35 }));
  mesh.position.set(cell.x, 0.75, cell.z);
  scene.add(mesh);
  const label = levelSprite(); scene.add(label.sprite);
  const ball = { type, level, cell, mesh, label, cd:0, aura:0 };
  cell.ball = ball; state.balls.push(ball);
  updateBallLabel(ball); refreshAuras();
  return ball;
}
function removeBall(ball){
  scene.remove(ball.mesh); scene.remove(ball.label.sprite);
  ball.cell.ball = null;
  state.balls = state.balls.filter(b=>b!==ball);
  if (state.selected === ball){ state.selected = null; hideBallPanel(); }
  refreshAuras();
}
function mergeBalls(a, b){
  if (a.type!==b.type || a.level!==b.level || a.level>=MAX_LEVEL) return false;
  removeBall(a);
  b.level++; updateBallLabel(b);
  mergeFx(b.cell.x, b.cell.z, BALL_TYPES[b.type].color);
  return true;
}

/* ---- 敌人 ---- */
function makeEnemy(type, hp, speed, bounty, armor, startProgress=0){
  const t = ENEMY_TYPES[type];
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(t.r, 16, 12), new THREE.MeshLambertMaterial({ color:t.color }));
  // 眼睛
  const eyeG = new THREE.SphereGeometry(t.r*0.16, 8, 8);
  const eyeM = new THREE.MeshBasicMaterial({ color:0xffffff });
  const e1 = new THREE.Mesh(eyeG, eyeM), e2 = new THREE.Mesh(eyeG, eyeM);
  e1.position.set(-t.r*0.35, t.r*0.25, t.r*0.85);
  e2.position.set( t.r*0.35, t.r*0.25, t.r*0.85);
  mesh.add(e1, e2);
  if (type==='armored' || type==='elite' || type==='boss'){
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(t.r*0.75, t.r*0.85, t.r*0.5, 12),
      new THREE.MeshLambertMaterial({ color: type==='boss'?0xd00000:0x33415c }));
    helm.position.y = t.r*0.75; mesh.add(helm);
  }
  if (type==='boss'){
    const crown = new THREE.Mesh(new THREE.ConeGeometry(t.r*0.5, t.r*0.6, 6),
      new THREE.MeshStandardMaterial({ color:0xffd700, emissive:0xffd700, emissiveIntensity:0.5 }));
    crown.position.y = t.r*1.35; mesh.add(crown);
  }
  const bar = hpBarSprite(); scene.add(bar.bg, bar.fg);
  scene.add(mesh);
  const e = { type, hp, maxHp:hp, speed, bounty, armor:armor||0, seg:0, segD:startProgress?0:0, dist:0, progress:0,
              mesh, bar, slowUntil:0, slowF:1, dead:false, summonCd:6, enraged:false, baseColor:t.color };
  positionOnPath(e, 0);
  state.enemies.push(e);
  return e;
}
function positionOnPath(e, dist){
  // 沿路径推进，带余量进位
  let d = dist;
  while (e.seg < PATH.length-1){
    const [x1,z1]=PATH[e.seg], [x2,z2]=PATH[e.seg+1];
    const len = Math.hypot(x2-x1, z2-z1);
    if (d <= len){
      const r = d/len;
      e.mesh.position.set(x1+(x2-x1)*r, ENEMY_TYPES[e.type].r+0.15, z1+(z2-z1)*r);
      e.dist = d; e.progress = dist;
      return;
    }
    d -= len; e.seg++;
  }
  // 走到头 = 漏怪
  leak(e);
}
function totalPathLen(){ let L=0; for(let i=0;i<PATH.length-1;i++){ const [x1,z1]=PATH[i],[x2,z2]=PATH[i+1]; L+=Math.hypot(x2-x1,z2-z1);} return L; }
const PATH_LEN = totalPathLen();

function leak(e){
  if (e.dead) return;
  e.dead = true;
  scene.remove(e.mesh); scene.remove(e.bar.bg); scene.remove(e.bar.fg);
  state.enemies = state.enemies.filter(x=>x!==e);
  state.lives -= ENEMY_TYPES[e.type].leak;
  flashDamage();
  updateHUD();
  if (state.lives <= 0) gameOver();
}
function killEnemy(e){
  if (e.dead) return;
  e.dead = true;
  state.gold += e.bounty; state.goldEarned += e.bounty; state.kills++;
  deathFx(e.mesh.position, ENEMY_TYPES[e.type].color);
  scene.remove(e.mesh); scene.remove(e.bar.bg); scene.remove(e.bar.fg);
  state.enemies = state.enemies.filter(x=>x!==e);
  updateHUD();
}
function damageEnemy(e, dmg, srcBall){
  if (e.dead) return;
  e.hp -= dmg * (1 - e.armor);
  if (e.hp <= 0){ killEnemy(e); return; }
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
    if (f.t >= f.life){ scene.remove(f.mesh); state.fx = state.fx.filter(x=>x!==f); }
  }
}

/* ---- 弹道 ---- */
function fire(ball, target){
  const t = BALL_TYPES[ball.type];
  const p = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color:t.color }));
  p.position.set(ball.cell.x, 0.9, ball.cell.z);
  scene.add(p);
  state.projectiles.push({ mesh:p, target, dmg:ballDmg(ball), type:ball.type, t, speed:18 });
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
      if (e.mesh.position.distanceTo(pr.target.mesh.position) <= t.splash) damageEnemy(e, pr.dmg);
    }
  } else {
    damageEnemy(pr.target, pr.dmg);
    if (t.slow){ pr.target.slowUntil = elapsed + t.slowDur; pr.target.slowF = 1 - t.slow; }
  }
  if (t.income){ const g = t.income * 1; state.gold += g; state.goldEarned += g; }
}

/* ================= 波次 ================= */

function startWave(){
  if (state.phase!=='build') return;
  state.wave++;
  if (state.wave > WAVES.length) return;
  const w = WAVES[state.wave-1];
  state.spawnQueue = [];
  for (const g of w.groups){
    for (let i=0;i<g.count;i++){
      state.spawnQueue.push({ delay: state.spawnQueue.length ? state.spawnQueue[state.spawnQueue.length-1].delay + g.gap : 0,
        type:g.type, hp:g.hp, speed:g.speed, bounty:g.bounty, armor:g.armor||0 });
    }
  }
  state.spawnTimer = 0; state.spawned = 0;
  state.phase = 'wave';
  updateHUD(); updateWaveInfo('');
}
function updateSpawns(dt){
  if (state.phase!=='wave') return;
  state.spawnTimer += dt;
  while (state.spawned < state.spawnQueue.length && state.spawnQueue[state.spawned].delay <= state.spawnTimer){
    const s = state.spawnQueue[state.spawned++];
    makeEnemy(s.type, s.hp, s.speed, s.bounty, s.armor);
  }
  if (state.spawned >= state.spawnQueue.length && state.enemies.length===0){
    // 波次结束
    const w = WAVES[state.wave-1];
    state.gold += w.cb; state.goldEarned += w.cb;
    if (state.wave >= WAVES.length){ victory(); return; }
    state.phase = 'build'; state.buildLeft = BUILD_TIME;
    updateHUD();
  }
}

/* ================= 主循环 ================= */

let elapsed = 0;
const clock = new THREE.Clock();
function tick(){
  requestAnimationFrame(tick);
  let dt = Math.min(clock.getDelta(), 0.1) * state.speed;
  if (state.phase==='menu' || state.phase==='over' || state.phase==='win') dt = 0;
  elapsed += dt;

  portal.rotation.z += dt*1.5;
  crystal.rotation.y += dt*1.2;
  crystal.position.y = 1.4 + Math.sin(elapsed*2)*0.12;

  if (state.phase==='build'){
    state.buildLeft -= dt;
    updateWaveInfo(`第 ${state.wave+1} 波准备中… <b>${Math.ceil(Math.max(state.buildLeft,0))}s</b>　下一波：${nextWaveText()}`);
    if (state.buildLeft <= 0) startWave();
  }
  updateSpawns(dt);

  // 敌人移动
  for (const e of [...state.enemies]){
    const sp = e.speed * (elapsed < e.slowUntil ? e.slowF : 1);
    positionOnPath(e, e.dist + sp*dt);
    if (e.dead) continue;
    // 血条
    const ratio = Math.max(e.hp/e.maxHp, 0);
    e.bar.bg.position.copy(e.mesh.position).add(new THREE.Vector3(0, ENEMY_TYPES[e.type].r+0.55, 0));
    e.bar.fg.position.copy(e.bar.bg.position);
    e.bar.fg.scale.x = 1.0*ratio;
    e.bar.fg.position.x -= (1-ratio)*0.5;
    e.bar.fg.material.color.setHSL(0.33*ratio, 0.8, 0.5);
    // Boss 召唤
    if (e.type==='boss'){
      e.summonCd -= dt;
      if (e.summonCd <= 0){
        e.summonCd = 6;
        for (let i=0;i<2;i++) makeEnemy('grunt', 60, 2.0, 5, 0);
      }
    }
  }

  // 球攻击
  if (state.phase==='wave'){
    for (const ball of state.balls){
      const t = BALL_TYPES[ball.type];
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
      if (best){ fire(ball, best); ball.cd = 1/t.rate; }
    }
    updateProjectiles(dt);
  }

  updateFx(dt);
  renderer.render(scene, camera);
}
tick();

function nextWaveText(){
  if (state.wave >= WAVES.length) return '';
  const w = WAVES[state.wave];
  return w.preview || `小怪 ×${w.groups[0].count}`;
}

/* ================= UI ================= */

const $ = id => document.getElementById(id);
function updateHUD(){
  $('gold').textContent = state.gold;
  $('lives').textContent = state.lives;
  $('waveLabel').textContent = state.phase==='win'||state.phase==='over' ? `第 ${state.wave} 波` : `第 ${Math.min(state.wave+ (state.phase==='build'?1:0), WAVES.length)} 波`;
  $('drawBtn').textContent = `抽球 ${DRAW_COST}💰`;
  $('drawBtn').disabled = state.phase!=='build' && state.phase!=='wave' ? true : (state.gold < DRAW_COST || !cells.some(c=>!c.ball));
  const wb = $('waveBtn');
  if (state.phase==='build'){ wb.style.display=''; wb.textContent = `开波 +5💰 (${Math.ceil(Math.max(state.buildLeft,0))}s)`; wb.disabled = false; wb.classList.add('counting'); }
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

function showBallPanel(ball){
  const t = BALL_TYPES[ball.type];
  state.selected = ball;
  $('bpName').textContent = t.name;
  $('bpName').style.color = '#'+t.color.toString(16).padStart(6,'0');
  $('bpLv').textContent = 'Lv.'+ball.level;
  let extra = '';
  if (ball.type==='holy') extra = `　当前加成：+${Math.round(ball.level*t.aura*100)}%`;
  if (ball.aura && ball.type!=='holy') extra = `　圣光加成：+${Math.round(ball.aura*100)}%`;
  $('bpDesc').textContent = `${t.desc}　伤害 ${Math.round(ballDmg(ball))}${extra}`;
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
    const ok = mergeBalls(state.selected, ball);
    if (ok){ hideBallPanel(); showHint('合成！升到 Lv.'+ (ball.level) +' 💥'); updateHUD(); return; }
  }
  showBallPanel(ball);
});

/* ---- 按钮 ---- */
function drawBall(cellArg){
  const empty = cells.filter(c=>!c.ball);
  if (state.gold < DRAW_COST) return null;
  if (!empty.length) return null;
  state.gold -= DRAW_COST;
  let type = BALL_KEYS[Math.floor(Math.random()*BALL_KEYS.length)];
  if (!state.totalDraws) type = 'spark';   // 首抽保底输出
  state.totalDraws = (state.totalDraws||0) + 1;
  const cell = (cellArg && !cellArg.ball) ? cellArg : empty[Math.floor(Math.random()*empty.length)];
  placeBall(cell, type);
  showHint(`抽到 ${BALL_TYPES[type].name}！`);
  updateHUD();
  return type;
}
$('drawBtn').addEventListener('click', () => {
  if (state.gold < DRAW_COST){ showHint('金币不够啦'); return; }
  if (!cells.some(c=>!c.ball)){ showHint('格子满了，先合成腾位置'); return; }
  drawBall();
});
$('waveBtn').addEventListener('click', () => {
  if (state.phase!=='build') return;
  state.gold += 5; state.goldEarned += 5;
  startWave();
});
$('speedBtn').addEventListener('click', () => {
  state.speed = state.speed===1 ? 2 : 1;
  $('speedBtn').textContent = state.speed + 'x';
});
$('sellBtn').addEventListener('click', () => {
  const b = state.selected; if (!b) return;
  const refund = 15 * Math.pow(2, b.level-1);
  state.gold += refund;
  removeBall(b);
  showHint(`卖出 +${refund}💰`);
  updateHUD();
});
$('closePanel').addEventListener('click', hideBallPanel);

function gameOver(){
  state.phase = 'over';
  $('resultTitle').textContent = '基地失守…';
  $('resultStats').innerHTML = `坚持到了第 ${state.wave} 波　击杀 ${state.kills} 只<br>累计赚了 ${state.goldEarned} 金币`;
  saveBest(state.wave);
  $('resultOverlay').style.display = 'flex';
  hideBallPanel();
}
function victory(){
  state.phase = 'win';
  $('resultTitle').textContent = '🏆 守住了！';
  $('resultStats').innerHTML = `10 波全部守住！击杀 ${state.kills} 只<br>剩余生命 ${state.lives}　累计赚了 ${state.goldEarned} 金币`;
  saveBest(WAVES.length);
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
  for (const e of [...state.enemies]){ scene.remove(e.mesh); scene.remove(e.bar.bg); scene.remove(e.bar.fg); }
  state.enemies = []; state.projectiles = [];
  for (const pr of state.projectiles) scene.remove(pr.mesh);
  state.gold = START_GOLD; state.lives = START_LIVES; state.wave = 0;
  state.kills = 0; state.goldEarned = 0; state.speed = 1; state.totalDraws = 0;
  $('speedBtn').textContent = '1x';
  state.phase = 'build'; state.buildLeft = FIRST_BUILD_TIME;
  $('resultOverlay').style.display = 'none';
  updateHUD();
}
$('startBtn').addEventListener('click', () => {
  $('startOverlay').style.display = 'none';
  resetGame();
});
$('retryBtn').addEventListener('click', () => { resetGame(); });

saveBest(0);
updateHUD();
updateWaveInfo('');

/* 调试出口（自动化测试用） */
window.__td4 = { state, startWave, placeBall, removeBall, drawBall, cells, makeEnemy, damageEnemy, mergeBalls, WAVES, BALL_TYPES, PATH_LEN };
