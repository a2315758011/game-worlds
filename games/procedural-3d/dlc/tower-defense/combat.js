// 怪物战斗系统（迷你世界式）：管理员放置「怪物出生点」方块，怪物持续刷出，
// 追击最近的玩家并攻击；玩家技能造成伤害，击杀计分。怪物由放置者的客户端模拟，
// 其他人通过网络消息看到怪物（与远程玩家同一套思路）。
import * as THREE from '../../three.module.min.js';
import { GLTFLoader } from './GLTFLoader.js';
// 美术冲刺-特效UI第1轮：接入程序化战斗特效桥（命中/击杀/刷怪/受伤四事件；桥内全 try/catch，特效异常不影响战斗）
import { combatVfxInit, combatVfxSpawn, combatVfxTick } from '../../vfx/combat-bridge.mjs';

const LS_PUB='gw3d_td_pub';
const MANIFEST_URL='./dlc/tower-defense/manifest.json';
const CACHE_NAME='gw3d-td-v2';
const SPAWN_INTERVAL=6, ALIVE_CAP=6, MONSTER_HIT_CD=1.5;
let PLAYER_MAXHP=100; // 试炼「体魄强化」可通过 setMaxHp 提升（100-200 封顶）
// 仇恨与脱战：怪物只对仇恨范围内的玩家起意；追出拴绳距离就放弃、走回出生点
const AGGRO=7, LEASH=12;
// 玩法冲刺R1行为原型：远程怪保持距离吐弹（可走位躲），冲锋怪有前摇（0.7s站定蓄力，方向锁定后可躲）
export const BEH_CONSTS={
  RANGED_STOP:5.2, RANGED_FLEE:3.2, RANGED_CAST_CD:2.5,
  PROJ_SPEED:6, PROJ_LIFE:3, PROJ_HIT_R:0.55, PROJ_CAP:24,
  CHARGE_WINDUP:0.7, CHARGE_DUR:0.45, CHARGE_SPEED:9, CHARGE_CD:4, CHARGE_HIT_R:1.0, CHARGE_MIN:2.2, CHARGE_MAX:8,
  MELEE_WINDUP:0.45, MELEE_WINDUP_BREAK:2.2, // 玩法优化0231：近战攻击前摇0.45s，抬手期间走出2.2米攻击落空
  MELEE_HEAVY_MULT:1.8, MELEE_HEAVY_WINDUP:0.8, MELEE_LIGHT_MULT:0.7, MELEE_LIGHT_WINDUP:0.25, // 玩法优化0201：近战分型——重击长前摇高伤，轻击短前摇低伤
  RETREAT_HP:0.3, RETREAT_DUR:2.5, // 玩法优化0226：普通怪血量低于30%恐慌后撤2.5s拉开距离（一次性，精英不适用）
  RANGED_SUPPRESS_BOLTS:3, RANGED_SUPPRESS_SPREAD:0.35, RANGED_SUPPRESS_DMG:0.6, RANGED_SUPPRESS_CD:1.4, // 玩法优化0206：远程压制型——三连扇形弹幕，单发低伤冷却加长，站桩会连吃
  FLANK_ARC:0.6, FLANK_NEAR:4, // 玩法优化0216：侧翼包抄——追击时带横向分量绕行（弧度0.6），接近到4米内转直取
  TERRAIN_LOOK:1.2, // 玩法优化0221：地形识别——前方探测距离（米），遇阻提前侧移绕行
  WEAK_BACK_DOT:-0.34, WEAK_BACK_MULT:2, // 玩法优化0236：弱点部位——背后攻击伤害×2（背后=攻击来向与怪物面向夹角超110°，cos110°≈-0.34）
  WEAK_BREAK_RATIO:0.15, WEAK_BREAK_ATK_MUL:0.8, // 玩法优化0246：可破坏弱点——精英弱点承伤达最大生命15%即破坏，攻击永久×0.8，破坏后不再吃双倍
};

// 玩法优化0221：地形识别转向（纯函数，便于桩环境单测）——前方look米处不可走则侧移：两侧均可走时取探测点离目标更近的一侧，两侧全堵保持原向交给滑动回退
export const terrainSteer=(ux,uz,ox,oz,tx,tz,look,walk)=>{
  if(walk(ox+ux*look,oz+uz*look))return[ux,uz];
  const px=-uz,pz=ux;
  const a=walk(ox+px*look,oz+pz*look),b=walk(ox-px*look,oz-pz*look);
  if(a&&b){ const da=(ox+px*look-tx)*(ox+px*look-tx)+(oz+pz*look-tz)*(oz+pz*look-tz), db=(ox-px*look-tx)*(ox-px*look-tx)+(oz-pz*look-tz)*(oz-pz*look-tz); return da<=db?[px,pz]:[-px,-pz]; }
  if(a)return[px,pz];
  if(b)return[-px,-pz];
  return[ux,uz];
};

// 玩法优化0236：弱点部位判定（纯函数，便于桩环境单测）——玩家从怪物背后攻击时弱点生效：从怪到玩家方向与怪物面向的夹角超110°（点积<-0.34×距离）
export const weakBackHit=(ry,mx,mz,px,pz)=>((px-mx)*Math.sin(ry)+(pz-mz)*Math.cos(ry))<BEH_CONSTS.WEAK_BACK_DOT*Math.hypot(px-mx,pz-mz);

let C=null; // {scene,player,playerPos,remotes,myId,pub,isAdmin,toast,isWalkable,groundY,flash}
let manifest=null, published=null;
const spawnBlocks=new Map();   // key -> {x,z,owner,timer,hinted}
const myMonsters=new Map();    // id -> monster（我模拟的）
const remoteMonsters=new Map();// id -> {root,mixer,actions,hp,maxhp,tx,tz,ry,atkT}
let projectiles=[];
let playerHp=PLAYER_MAXHP, playerHurtT=0, kills=0;
let lastKillT=0, comboN=0; // 玩法冲刺R3：5秒内连续击杀累积连击
let hud=null, hpFill=null, killLbl=null;
let lastPub=0;

const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function initCombat(ctx){
  C=ctx;
  buildHud();
  combatVfxInit(C.scene); // 美术冲刺：战斗特效运行时（幂等，失败静默）
  try{ window.__tdSpawnOne=combatSpawnOne; }catch(e){}
  try{ // 只读调试钩子：E2E/管理员观测本地怪位置与血量、手动落技能（0226撤退实测用）
    window.__tdMonsters=()=>[...myMonsters.values()].map(m=>({id:m.id,x:+m.root.position.x.toFixed(2),z:+m.root.position.z.toFixed(2),hp:Math.round(m.hp),maxhp:m.maxhp,shield:Math.round(m.shield||0),atk:Math.round(m.atk),windupDur:m.windupDur,rangedType:m.rangedType||'',flankSide:m.flankSide||0,terrainAware:!!m.terrainAware,weakSpot:m.weakSpot||'',weakBroken:!!m.weakBroken,px:+C.playerPos().x.toFixed(2),pz:+C.playerPos().z.toFixed(2)}));
    window.__tdSkill=combatSkill;
  }catch(e){}
  try{ const v=JSON.parse(localStorage.getItem(LS_PUB)); if(v&&v.monsters) published=v; }catch(e){}
  fetch(MANIFEST_URL).then(r=>r.json()).then(m=>{ manifest=m; }).catch(()=>{});
  // 世界里已有的出生点方块（刷新/重进后恢复）
  setTimeout(()=>{ for(const o of (C.placedObjs||[])) if(o.userData&&o.userData.kind==='怪物出生点') registerBlock(o.position.x,o.position.z,C.myId); },800);
}
function onCfg(c){ if(c&&c.monsters) published=c; }
export function combatCfg(c){ onCfg(c); }

function buildHud(){
  hud=document.createElement('div');
  // 美术冲刺-特效UI第1轮：统一质感语言——半透明深色玻璃+细描边+微光晕
  hud.style.cssText='position:fixed;left:12px;top:64px;z-index:30;background:rgba(15,22,34,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:7px 11px;font-size:12px;color:#e8eef6;box-shadow:0 4px 18px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.08);pointer-events:auto;cursor:pointer;min-width:150px';
  hud.innerHTML='<div style="display:flex;align-items:center;gap:6px"><span>❤️</span><div style="flex:1;height:10px;background:rgba(255,255,255,.12);border-radius:6px;overflow:hidden;box-shadow:inset 0 1px 2px rgba(0,0,0,.4)"><div id="cbHp" style="height:100%;width:100%;background:linear-gradient(90deg,#6fb648,#a4d06a);border-radius:6px;box-shadow:0 0 6px rgba(140,220,110,.55)"></div></div></div><div id="cbKill" style="margin-top:3px;color:#a8c4e2">击杀 0</div>';
  document.body.appendChild(hud);
  hpFill=hud.querySelector('#cbHp'); killLbl=hud.querySelector('#cbKill');
  hud.title='点开看角色资料';
  hud.onclick=()=>{ if(C&&C.openProfile)C.openProfile(); };
  // 联机小绿点收进血条气泡框：static 跟随 HUD，点击不再触发角色面板
  try{
    const dot=document.getElementById('netDot');
    if(dot&&!dot.dataset.inHud){
      dot.dataset.inHud='1'; dot.classList.add('in-hud');
      dot.addEventListener('click',e=>e.stopPropagation());
      hud.querySelector('div').appendChild(dot);
    }
  }catch(e){}
}

// ---------- 出生点方块 ----------
function registerBlock(x,z,owner){
  const key='s'+x.toFixed(1)+','+z.toFixed(1);
  if(!spawnBlocks.has(key)) spawnBlocks.set(key,{x,z,owner,timer:1.5,hinted:false});
  else spawnBlocks.get(key).owner=owner;
}
function unregisterBlock(x,z){
  const key='s'+x.toFixed(1)+','+z.toFixed(1);
  spawnBlocks.delete(key);
}
export function combatOnPlace(kind,x,z,owner){
  if(kind!=='spawn'&&kind!=='怪物出生点')return;
  registerBlock(x,z,owner||C.myId);
}
export function combatOnRemove(kind,x,z){
  if(kind!=='spawn'&&kind!=='怪物出生点')return;
  unregisterBlock(x,z);
}
export function combatScan(objs,owner){
  for(const o of objs) if(o.userData&&o.userData.kind==='怪物出生点') registerBlock(o.position.x,o.position.z,owner||C.myId);
}

// ---------- 模型加载（与资源库同一份缓存） ----------
export async function loadModel(item){
  const url='./'+String(item.file||'').replace(/^\.\//,'');
  let buf=null;
  try{ const c=await caches.open(CACHE_NAME); const r=await c.match(url); if(r)buf=await r.arrayBuffer(); }catch(e){}
  if(!buf){ const r2=await fetch(url); if(!r2.ok)throw new Error('fetch '+r2.status); buf=await r2.arrayBuffer(); }
  const gltf=await new GLTFLoader().parseAsync(buf,'');
  return gltf;
}
// 蒙皮感知测量：SkinnedMesh 用骨骼变换后的顶点包围盒（three 的 SkinnedMesh.computeBoundingBox
// 会走 applyBoneTransform），普通 mesh 用几何包围盒，各自变换到世界系。
// 按「顶点最多的网格为主基准」合并；尺寸离群的废几何（如坏模型里横跨几十单位的爆炸头发）
// 不仅从量尺剔除，还从渲染里移除——只量不删的话，它会跟着正常比例放大成糊屏巨物。
function robustBox(root){
  root.updateMatrixWorld(true);
  const parts=[];
  root.traverse(o=>{
    if(!o.isMesh)return;
    try{
      let box;
      if(o.isSkinnedMesh){
        o.computeBoundingBox();
        box=o.boundingBox.clone().applyMatrix4(o.matrixWorld);
      }else{
        if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
        box=o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      }
      if(box&&!box.isEmpty())parts.push({o,box,n:o.geometry.attributes.position?o.geometry.attributes.position.count:0});
    }catch(e){}
  });
  if(!parts.length)return new THREE.Box3().setFromObject(root);
  parts.sort((a,b)=>b.n-a.n);
  const mb=parts[0].box;
  const md=Math.max(mb.max.x-mb.min.x, mb.max.y-mb.min.y, mb.max.z-mb.min.z);
  const out=mb.clone();
  for(let i=1;i<parts.length;i++){
    const b=parts[i].box;
    const m=Math.max(b.max.x-b.min.x, b.max.y-b.min.y, b.max.z-b.min.z);
    if(m<=md*3+1e-6)out.union(b);
    else parts[i].o.removeFromParent();
  }
  return out;
}
export function applySize(root,size){
  if(!size)return;
  // 自动归一化：先量模型原始尺寸，再缩放到目标大小（基础×整体×轴倍率，单位米）。
  // 不同来源的 GLB 原始尺度相差几百倍，直接当缩放系数用会巨大或巨小。
  root.scale.set(1,1,1);
  root.updateMatrixWorld(true);
  const raw=robustBox(root);
  const rw=Math.max(1e-6,raw.max.x-raw.min.x), rh=Math.max(1e-6,raw.max.y-raw.min.y), rd=Math.max(1e-6,raw.max.z-raw.min.z);
  root.scale.set(size.bw*size.s*size.mx/rw, size.bh*size.s*size.my/rh, size.bd*size.s*size.mz/rd);
  root.updateMatrixWorld(true);
  const box=robustBox(root);
  root.position.y-=box.min.y;
}
export function makeBar(maxhp){
  const cv=document.createElement('canvas'); cv.width=128; cv.height=16;
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv),depthTest:false}));
  sp.scale.set(1.3,.16,1);
  const draw=h=>{ const g=cv.getContext('2d'); g.clearRect(0,0,128,16);
    g.fillStyle='rgba(0,0,0,.5)'; g.beginPath(); g.roundRect(0,0,128,16,8); g.fill();
    g.fillStyle=h>.5?'#7ab648':h>.25?'#e8a13c':'#d9534f'; g.beginPath(); g.roundRect(2,2,124*Math.max(0,h),12,6); g.fill();
    sp.material.map.needsUpdate=true; };
  draw(1); sp.userData.draw=draw; return sp;
}
function dmgText(x,z,text,color,strong){ // 玩法优化0166：strong=大伤害分档，飘字放大且偏红醒目
  const cv=document.createElement('canvas'); cv.width=256; cv.height=96;
  const g=cv.getContext('2d'); g.font='bold 56px sans-serif'; g.textAlign='center';
  g.strokeStyle='rgba(0,0,0,.7)'; g.lineWidth=8; g.strokeText(text,128,60);
  g.fillStyle=color||'#ffd83d'; g.fillText(text,128,60);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv),depthTest:false,transparent:true}));
  const sc=strong?2.4:1.6; sp.scale.set(sc,sc*.375,1); sp.position.set(x+(Math.random()-.5)*.6,1.6,z+(Math.random()-.5)*.6);
  C.scene.add(sp);
  let t=0; projectiles.push({tick(dt){ t+=dt; sp.position.y=1.6+t*(strong?2.0:1.6); sp.material.opacity=1-t/.9;
    if(t>.9){ C.scene.remove(sp); sp.material.map.dispose(); return false; } return true; }});
}
// 玩法优化0166：大伤害白色闪光，0.15s 快闪淡出（独立材质避免共享污染）
function hitFlash(x,y,z){
  const cv=document.createElement('canvas'); cv.width=128; cv.height=128;
  const g=cv.getContext('2d'); const gr=g.createRadialGradient(64,64,4,64,64,62);
  gr.addColorStop(0,'rgba(255,255,255,.95)'); gr.addColorStop(.5,'rgba(255,255,255,.45)'); gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gr; g.fillRect(0,0,128,128);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv),depthTest:false,transparent:true,blending:THREE.AdditiveBlending}));
  sp.scale.set(1.6,1.6,1); sp.position.set(x,y,z); C.scene.add(sp);
  let t=0; projectiles.push({tick(dt){ t+=dt; sp.material.opacity=1-t/.15;
    if(t>.15){ C.scene.remove(sp); sp.material.map.dispose(); return false; } return true; }});
}
// 玩法优化0171：受伤来源方向指示——玩家脚下地面红色箭头指向伤害来源，0.9s 淡出
function hurtDirArrow(fx,fz){
  if(!C||!C.playerPos)return;
  const P=C.playerPos(); const dx=fx-P.x, dz=fz-P.z;
  if((dx*dx+dz*dz)<.04)return; // 来源即脚下时不指示
  const cv=document.createElement('canvas'); cv.width=128; cv.height=128;
  const g=cv.getContext('2d'); g.translate(64,64); g.fillStyle='rgba(232,60,44,.9)';
  g.strokeStyle='rgba(0,0,0,.55)'; g.lineWidth=5;
  g.beginPath(); g.moveTo(0,52); g.lineTo(-34,-8); g.lineTo(-13,-8); g.lineTo(-13,-48); g.lineTo(13,-48); g.lineTo(13,-8); g.lineTo(34,-8); g.closePath();
  g.stroke(); g.fill(); // 箭头朝画布下方（贴图 -v = 世界 +Z），rotation.y=atan2(dx,dz) 即指向来源
  const tex=new THREE.CanvasTexture(cv);
  const geo=new THREE.PlaneGeometry(1.1,1.1); geo.rotateX(-Math.PI/2);
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false}));
  mesh.position.set(P.x,C.groundY(P.x,P.z)+.07,P.z);
  mesh.rotation.y=Math.atan2(dx,dz);
  C.scene.add(mesh);
  let t=0; projectiles.push({tick(dt){ t+=dt; mesh.material.opacity=1-t/.9;
    if(t>.9){ C.scene.remove(mesh); mesh.material.map.dispose(); mesh.material.dispose(); return false; } return true; }});
}
// 供王者峡谷等模块复用伤害飘字（走战斗模块同一套画布与每帧推进）
export function spawnDmgText(x,z,text,color){ dmgText(x,z,text,color); }

// ---------- 刷怪 ----------
// 内置默认怪物：没发布过配置也能直接刷（模型来自塔防资源库，全部 CC0）。
// 管理后台发布过的配置始终优先；w 为出现权重，越小越稀有。
const DEFAULT_MONSTERS=[
  {id:'d-slime', name:'史莱姆', cur:'slime',          attrs:{hp:60, atk:8,  spd:1.2}, size:{bw:1.1,bh:1.2,bd:1.15,s:1,mx:1,my:1,mz:1}, anim:{map:{}}, w:4},
  {id:'d-rat',   name:'巨鼠',   cur:'giant-rat',      attrs:{hp:90, atk:12, spd:2.0}, size:{bw:0.9,bh:1.0,bd:1.5,s:1,mx:1,my:1,mz:1}, anim:{map:{}}, w:3, beh:'charge'},
  {id:'d-forest',name:'森林怪', cur:'forest-monster', attrs:{hp:160,atk:18, spd:1.4}, size:{bw:1.0,bh:1.8,bd:0.8,s:1,mx:1,my:1,mz:1}, anim:{map:{}}, w:2, beh:'ranged'},
  {id:'d-wolf',  name:'狼人',   cur:'werewolf',       attrs:{hp:240,atk:26, spd:1.8}, size:{bw:1.3,bh:2.0,bd:0.7,s:1,mx:1,my:1,mz:1}, anim:{map:{}}, w:1},
];
function allMonsters(){
  return (published&&published.monsters&&published.monsters.length)?published.monsters:DEFAULT_MONSTERS;
}
function findMonCfg(mid){
  const pub=(published&&published.monsters)||[];
  return pub.find(m=>m.id===mid)||DEFAULT_MONSTERS.find(m=>m.id===mid);
}
function pickMonster(){
  const list=allMonsters().filter(m=>m.cur);
  if(!list.length)return null;
  const pool=[];
  for(const m of list){ const w=Math.max(1,m.w|0||1); for(let i=0;i<w;i++)pool.push(m); }
  return pool[Math.floor(Math.random()*pool.length)];
}
function spawnFromBlock(b,forceMon){
  const mon=forceMon||pickMonster();
  if(!mon){ if(!b.hinted){ C.toast('怪物资源还没加载好，稍等几秒再试'); b.hinted=true; } return; }
  const item=manifest&&manifest.items.find(i=>i.id===mon.cur);
  if(!item)return;
  loadModel(item).then(gltf=>{
    const id='m'+C.myId+Math.random().toString(36).slice(2,6);
    const root=gltf.scene;
    applySize(root,mon.size);
    const sx=b.x+(Math.random()-.5)*1.6, sz=b.z+(Math.random()-.5)*1.6;
    root.position.set(sx,C.groundY(sx,sz),sz);
    C.scene.add(root);
    combatVfxSpawn('monster-spawn',sx,root.position.y+.4,sz); // 美术冲刺：刷怪紫雾登场
    let mixer=null, actions={};
    if(gltf.animations.length){
      mixer=new THREE.AnimationMixer(root);
      const find=n=>gltf.animations.find(a=>a.name===n)||gltf.animations.find(a=>a.name&&n&&a.name.toLowerCase().includes(n.toLowerCase()));
      const idle=find(mon.anim&&mon.anim.map.Idle)||gltf.animations[0];
      const walk=find(mon.anim&&mon.anim.map.Walk);
      const atk=find(mon.anim&&mon.anim.map.Attack);
      if(idle){const a=mixer.clipAction(idle);a.play();actions.idle=a;}
      if(walk)actions.walk=mixer.clipAction(walk);
      if(atk)actions.atk=mixer.clipAction(atk);
    }
    // 试炼阶段难度：生命/攻击按阶段倍率放大（1-1.7 封顶，由 trial.js 提供，无试炼模块时为 1）
    const diff=(C.trialDiff&&C.trialDiff())||1;
    const maxhp=Math.round(((mon.attrs&&mon.attrs.hp)||100)*diff);
    // 玩法优化0201：近战分型——heavy重击（抬手0.8s伤害×1.8）、light轻击（抬手0.25s伤害×0.7），默认普通
    const meleeType=mon.meleeType||'';
    const baseAtk=Math.round(((mon.attrs&&mon.attrs.atk)||10)*diff);
    const meleeAtk=meleeType==='heavy'?Math.round(baseAtk*BEH_CONSTS.MELEE_HEAVY_MULT):(meleeType==='light'?Math.round(baseAtk*BEH_CONSTS.MELEE_LIGHT_MULT):baseAtk);
    const meleeWindup=meleeType==='heavy'?BEH_CONSTS.MELEE_HEAVY_WINDUP:(meleeType==='light'?BEH_CONSTS.MELEE_LIGHT_WINDUP:BEH_CONSTS.MELEE_WINDUP);
    const rangedType=mon.rangedType||''; // 0206：远程分型——suppress压制（三连扇形弹幕），仅远程行为生效
    const flankSide=mon.flank?(Math.random()<.5?-1:1):0; // 0216：侧翼包抄（±1随机翼侧，0=直线追击）
    const atkFinal=(mon.beh==='ranged'&&rangedType==='suppress')?Math.round(baseAtk*BEH_CONSTS.RANGED_SUPPRESS_DMG):meleeAtk;
    const bar=makeBar(1); bar.position.set(0,(mon.size?mon.size.bh*mon.size.s*mon.size.my:2)+.5,0); root.add(bar);
    const myMon={id,cfg:mon,root,mixer,actions,bar,hp:maxhp,maxhp,
      atk:atkFinal, spd:((mon.attrs&&mon.attrs.spd)||1.5)*1.6,
      atkCd:1,blockKey:'s'+b.x.toFixed(1)+','+b.z.toFixed(1),tx:sx,tz:sz,ry:0,pubT:0,hitFx:0,
      state:'idle',stateT:0,dashCd:0,castCd:0,dashDx:0,dashDz:0,dashHit:false,boss:!!mon.boss,phase:0,phaseWinT:0,baseSpd:((mon.attrs&&mon.attrs.spd)||1.5)*1.6,baseAtk:atkFinal,windupT:0,retreatT:0,retreated:false,retreatDx:0,retreatDz:0,
      shield:Math.round(maxhp*((mon.shield)||0)),shieldMax:Math.round(maxhp*((mon.shield)||0)), // 0211：护盾怪配置shield=比例（如0.5=50%血量护盾）
      windupDur:meleeWindup, // 0201：近战分型前摇时长
      rangedType, flankSide, terrainAware:!!mon.terrainAware, weakSpot:mon.weak||'', weakDmg:0, weakBroken:false, weakAtkMul:1}; // 0206：远程分型（suppress=压制弹幕）；0216：侧翼包抄翼侧（±1，0=直线）；0221：地形识别；0236：弱点部位（weak='back'背后受击双倍伤）；0246：可破坏弱点
    myMonsters.set(id,myMon);
  }).catch(()=>{ if(!b.hinted){ C.toast('怪物模型加载失败'); b.hinted=true; } });
}

// ---------- 精英Boss（玩法冲刺R2：阶段完成的高潮时刻） ----------
// 精英=随机怪物放大：生命×5、攻击×1.5、体型×1.6
// 批次5 Boss挑战0241：多阶段Boss战——血量66%/33%两档转换（0251转换窗口0.8s停顿），末档=原狂暴终值（速度×1.5/攻击×1.3）
export function makeBossPhases(){
  return [
    {at:1,   spdMul:1,   atkMul:1,   label:''},
    {at:0.66,spdMul:1.25,atkMul:1.15,label:'进入第2阶段，攻势变强了！'},
    {at:0.33,spdMul:1.5, atkMul:1.3, label:'狂暴了！'}
  ];
}
const BOSS_PHASES=makeBossPhases();
export function makeBossCfg(mon){
  const a=mon.attrs||{};
  return {...mon, name:'精英·'+(mon.name||'怪物'), boss:true,
    attrs:{...a, hp:Math.round((a.hp||100)*5), atk:Math.round((a.atk||10)*1.5)},
    size:{...(mon.size||{}), s:(mon.size&&mon.size.s||1)*1.6}};
}
export function combatSpawnBoss(){
  if(!C)return false;
  const mon=pickMonster(); if(!mon)return false;
  return combatSpawnOne(makeBossCfg(mon));
}

// ---------- 玩家受伤 ----------
export function setMaxHp(n){ // 试炼体魄强化+坚韧天赋：提升上限并立即回复差额（300 封顶）
  const nm=Math.max(100,Math.min(300,Math.round(n)));
  if(nm>PLAYER_MAXHP&&playerHp>0)playerHp=Math.min(playerHp+(nm-PLAYER_MAXHP),nm);
  PLAYER_MAXHP=nm;
}
export function damagePlayer(dmg,fromName,fx,fz){ // 玩法优化0171：可选 fx,fz=伤害来源坐标，用于方向指示
  if(playerHp<=0)return;
  playerHp=Math.max(0,playerHp-dmg); playerHurtT=0;
  if(fx!=null&&fz!=null)hurtDirArrow(fx,fz);
  combatVfxSpawn('player-hurt',C.playerPos().x,C.groundY(C.playerPos().x,C.playerPos().z)+1.1,C.playerPos().z); // 美术冲刺：受伤红光
  if(C.juice)try{ C.juice('hurt'); }catch(e){} // 美术冲刺：受击轻震
  if(C.flash){ C.flash.style.background='#e04b3c'; C.flash.style.opacity=.35;
    setTimeout(()=>{C.flash.style.opacity=0;},120); }
  if(playerHp<=0){
    playerHp=-1;
    C.toast('你被'+(fromName||'怪物')+'击倒了，3 秒后复活');
    setTimeout(()=>{ playerHp=PLAYER_MAXHP; C.respawn(); C.toast('已复活，回出生点啦'); },3000);
  }
}

// ---------- 怪物弹道（远程怪吐弹，走位可躲） ----------
const mProj=[];
let projGeo=null, projMat=null, warnGeo=null;
function fireProj(x,z,tx,tz,dmg,name){
  if(mProj.length>=BEH_CONSTS.PROJ_CAP)return;
  const dx=tx-x, dz=tz-z, l=Math.hypot(dx,dz)||1;
  if(!projGeo)projGeo=new THREE.SphereGeometry(.16,8,8);
  if(!projMat)projMat=new THREE.MeshBasicMaterial({color:0x9fe06a});
  const mesh=new THREE.Mesh(projGeo,projMat);
  mesh.position.set(x,C.groundY(x,z)+1.0,z);
  C.scene.add(mesh);
  mProj.push({mesh,x,z,vx:dx/l*BEH_CONSTS.PROJ_SPEED,vz:dz/l*BEH_CONSTS.PROJ_SPEED,dmg,name,life:BEH_CONSTS.PROJ_LIFE});
  // 玩法优化0181：危险攻击预警——落点红圈脉冲 0.4s，纯视觉不改弹速
  const gy=C.groundY(tx,tz);
  if(!warnGeo){ warnGeo=new THREE.RingGeometry(.34,.46,28); warnGeo.rotateX(-Math.PI/2); }
  const ring=new THREE.Mesh(warnGeo,new THREE.MeshBasicMaterial({color:0xe83c2c,transparent:true,opacity:.85,depthWrite:false}));
  ring.position.set(tx,gy+.05,tz);
  C.scene.add(ring);
  let rt=0; projectiles.push({tick(dt){ rt+=dt; const k=1+rt/.4*1.6; ring.scale.set(k,1,k); ring.material.opacity=.85*(1-rt/.4);
    if(rt>.4){ C.scene.remove(ring); ring.material.dispose(); return false; } return true; }});
}
export function tickProjs(dt){
  const R2=BEH_CONSTS.PROJ_HIT_R*BEH_CONSTS.PROJ_HIT_R;
  for(let i=mProj.length-1;i>=0;i--){
    const p=mProj[i];
    p.x+=p.vx*dt; p.z+=p.vz*dt; p.life-=dt;
    p.mesh.position.x=p.x; p.mesh.position.z=p.z; p.mesh.position.y=C.groundY(p.x,p.z)+1.0;
    let dead=p.life<=0;
    if(!dead){
      const P=C.playerPos(); const dx=P.x-p.x, dz=P.z-p.z;
      if(dx*dx+dz*dz<R2){ dead=true; damagePlayer(p.dmg,p.name,p.x,p.z);
        combatVfxSpawn('hit-impact',p.x,C.groundY(p.x,p.z)+1.0,p.z); }
      if(!dead) C.remotes.forEach((g,pid)=>{ if(dead)return;
        const dx2=g.position.x-p.x, dz2=g.position.z-p.z;
        if(dx2*dx2+dz2*dz2<R2){ dead=true; C.pub({t:'thit',to:pid,dmg:p.dmg,fromName:p.name});
          combatVfxSpawn('hit-impact',p.x,C.groundY(p.x,p.z)+1.0,p.z); } });
    }
    if(dead){ C.scene.remove(p.mesh); mProj.splice(i,1); }
  }
}
// 冲锋命中判定：撞到本地或远程玩家各结算一次（伤害=普攻1.4倍）
function dashHitPlayers(m){
  const R2=BEH_CONSTS.CHARGE_HIT_R*BEH_CONSTS.CHARGE_HIT_R;
  const P=C.playerPos(); const dx=P.x-m.root.position.x, dz=P.z-m.root.position.z;
  if(dx*dx+dz*dz<R2){ damagePlayer(Math.round(m.atk*1.4),m.cfg.name,m.root.position.x,m.root.position.z); return true; }
  let hit=false;
  C.remotes.forEach((g,pid)=>{ if(hit)return;
    const dx2=g.position.x-m.root.position.x, dz2=g.position.z-m.root.position.z;
    if(dx2*dx2+dz2*dz2<R2){ hit=true; C.pub({t:'thit',to:pid,dmg:Math.round(m.atk*1.4),fromName:m.cfg.name}); } });
  return hit;
}

// ---------- 技能伤害（玩家放技能时调用） ----------
export const SKILL_DMG=[{d:30,r:2.6,f:1.2},{d:18,r:3.4,f:0},{d:25,r:2.4,f:1.0},{d:45,r:3.8,f:.8},{d:60,r:4.4,f:1.5},{d:0,r:0,f:0}];
let dmgMult=1; // 试炼「技能强化」商店+「凶猛」天赋乘算（×2.5 封顶），只作用于出生点怪物，不影响峡谷 skillDmgInfo
export function setDamageMult(m){ dmgMult=Math.max(1,Math.min(2.5,Math.round(m*100)/100)); }
// 技能伤害参数（供王者峡谷等模块复用同一套数值）
export function skillDmgInfo(i,buffed){
  const s=SKILL_DMG[i]; if(!s||!s.d)return null;
  return {dmg:Math.round(s.d*(buffed?1.5:1)), r:s.r};
}
// 目标锁定：优先锁技能触及范围内最近的怪物（自家+远程镜像都算）；没有目标就打角色正前方
function findTarget(px,pz,reach){
  let best=null,bd=reach*reach;
  const consider=pos=>{ const dx=pos.x-px,dz=pos.z-pz,d2=dx*dx+dz*dz; if(d2<=bd){bd=d2;best=pos;} };
  for(const m of myMonsters.values()) if(m.root) consider({x:m.root.position.x,z:m.root.position.z});
  for(const m of remoteMonsters.values()) if(m.root) consider({x:m.root.position.x,z:m.root.position.z});
  return best;
}
export function combatSkill(i,px,pz,ry,buffed){
  const s=SKILL_DMG[i]; if(!s||!s.d)return null;
  const dmg=Math.round(s.d*(buffed?1.5:1)*dmgMult);
  const reach=s.f+s.r;
  const tgt=findTarget(px,pz,reach);
  let x,z,locked=false;
  if(tgt){ x=tgt.x; z=tgt.z; locked=true; }
  else{ x=px+Math.sin(ry)*s.f; z=pz+Math.cos(ry)*s.f; }
  C.pub({t:'tdmg',x:+x.toFixed(1),z:+z.toFixed(1),r:s.r,dmg,from:C.myId});
  applyAreaDamage(x,z,s.r,dmg,true);
  return {x:+x.toFixed(2),z:+z.toFixed(2),locked};
}
function applyAreaDamage(x,z,r,dmg,local){
  let hit=0;
  for(const m of myMonsters.values()){
    const dx=m.root.position.x-x, dz=m.root.position.z-z;
    if(dx*dx+dz*dz<=r*r){
      // 玩法优化0211：护盾怪伤害先扣盾，破盾前不掉血——先破盾再输出
      let dmg2=dmg;
      if(m.shield>0){
        const absorbed=Math.min(m.shield,dmg2);
        m.shield-=absorbed; dmg2-=absorbed;
        dmgText(m.root.position.x,m.root.position.z,'格挡!','#6ab7ff');
        if(m.shield<=0)dmgText(m.root.position.x,m.root.position.z,'盾破!','#ffd83d');
      }
      if(dmg2>0){
        if(m.weakSpot==='back'&&!m.weakBroken&&weakBackHit(m.ry,m.root.position.x,m.root.position.z,C.playerPos().x,C.playerPos().z)){
          dmg2*=BEH_CONSTS.WEAK_BACK_MULT; dmgText(m.root.position.x,m.root.position.z,'弱点!','#ffd83d'); // 玩法优化0236：弱点部位——从背后攻击伤害×2
          if(m.boss){ // 玩法优化0246：可破坏弱点——精英弱点承伤达最大生命15%即破坏，攻击永久×0.8
            m.weakDmg+=dmg2;
            if(m.weakDmg>=m.maxhp*BEH_CONSTS.WEAK_BREAK_RATIO){
              m.weakBroken=true; m.weakAtkMul=BEH_CONSTS.WEAK_BREAK_ATK_MUL; m.atk=Math.round(m.atk*BEH_CONSTS.WEAK_BREAK_ATK_MUL);
              dmgText(m.root.position.x,m.root.position.z,'弱点破坏!','#ff9d3d');
              C.toast('⚠️ '+(m.cfg.name||'精英')+' 的弱点被破坏了！攻击下降');
            }
          }
        }
        m.hp-=dmg2; hit++;
        m.bar.userData.draw(m.hp/m.maxhp);
        const strongHit=dmg2>=m.maxhp*.25; // 玩法优化0166：单次伤害≥25%最大生命算大伤害，反馈升档
        dmgText(m.root.position.x,m.root.position.z,'-'+dmg2,strongHit?'#ff6b4a':null,strongHit);
        if(strongHit)hitFlash(m.root.position.x,m.root.position.y+1,m.root.position.z);
        combatVfxSpawn('hit-impact',m.root.position.x,m.root.position.y+1,m.root.position.z); // 美术冲刺：命中火花
        if(C.juice)try{ C.juice('hit'); }catch(e){} // 美术冲刺：命中微震
        if(m.hp<=0) killMonster(m,local);
      }
    }
  }
  return hit;
}
function killMonster(m,byLocal){
  myMonsters.delete(m.id);
  combatVfxSpawn('monster-death',m.root.position.x,m.root.position.y+.8,m.root.position.z); // 美术冲刺：击杀爆裂
  if(C.juice)try{ C.juice('kill'); }catch(e){} // 美术冲刺：击杀顿帧+重震
  C.scene.remove(m.root);
  C.pub({t:'tkill',id:m.id});
  if(byLocal){ kills++; killLbl.textContent='击杀 '+kills; dmgText(m.root.position.x,m.root.position.z,'击杀!','#7ab648');
    // 玩法冲刺R3：连击——5秒内连续击杀累积，2连起飘字，连击数传给试炼算加成
    const now=performance.now();
    comboN=(now-lastKillT<5000)?comboN+1:1; lastKillT=now;
    if(comboN>=2)dmgText(m.root.position.x,m.root.position.z,'连击 x'+comboN+'!','#ffd83d');
    if(C.onKill)C.onKill(m.maxhp,comboN); // 试炼系统：只有计入 combatStats() 的本地击杀才通知发奖
  }
}

// 统一橡皮擦：清掉指针附近我模拟的怪物（不记击杀分），返回是否有清除
export function combatClearNear(px,pz,r){
  let cleared=false; const R2=r*r;
  for(const [id,m] of myMonsters){
    const dx=m.root.position.x-px,dz=m.root.position.z-pz;
    if(dx*dx+dz*dz<=R2){ myMonsters.delete(id); C.scene.remove(m.root); C.pub({t:'tkill',id}); cleared=true; }
  }
  return cleared;
}

// ---------- 网络消息 ----------
export function combatNet(d){
  if(d.t==='tmon'&&d.id!==C.myId){
    for(const s of d.list||[]) updateRemoteMonster(s);
  }else if(d.t==='tdmg'&&d.from!==C.myId){
    applyAreaDamage(d.x,d.z,d.r,d.dmg,false);
  }else if(d.t==='tkill'){
    const r=remoteMonsters.get(d.id);
    if(r){ C.scene.remove(r.root); remoteMonsters.delete(d.id); }
  }else if(d.t==='thit'&&d.to===C.myId){
    damagePlayer(d.dmg,d.fromName);
  }else if(d.t==='tdleave'&&d.pid){
    for(const [id,m] of remoteMonsters) if(m.owner===d.pid){ C.scene.remove(m.root); remoteMonsters.delete(id); }
  }
}
function updateRemoteMonster(s){
  let r=remoteMonsters.get(s.id);
  if(!r){
    if(!s.mid)return;
    const mon=findMonCfg(s.mid);
    const item=manifest&&manifest.items.find(i=>i.id===(mon&&mon.cur));
    if(!item)return;
    loadModel(item).then(gltf=>{
      const root=gltf.scene; applySize(root,mon.size);
      root.position.set(s.x,C.groundY(s.x,s.z),s.z);
      C.scene.add(root);
      let mixer=null,actions={};
      if(gltf.animations.length){ mixer=new THREE.AnimationMixer(root);
        const find=n=>gltf.animations.find(a=>a.name===n)||gltf.animations.find(a=>a.name&&n&&a.name.toLowerCase().includes(n.toLowerCase()));
        const idle=find(mon.anim&&mon.anim.map.Idle)||gltf.animations[0];
        if(idle){const a=mixer.clipAction(idle);a.play();actions.idle=a;}
        if(find(mon.anim&&mon.anim.map.Walk))actions.walk=mixer.clipAction(find(mon.anim&&mon.anim.map.Walk));
        if(find(mon.anim&&mon.anim.map.Attack))actions.atk=mixer.clipAction(find(mon.anim&&mon.anim.map.Attack));
      }
      const maxhp=s.hp||100;
      const bar=makeBar(1); bar.position.set(0,(mon.size?mon.size.bh*mon.size.s*mon.size.my:2)+.5,0); root.add(bar);
      remoteMonsters.set(s.id,{root,mixer,actions,bar,hp:s.hp,maxhp,tx:s.x,tz:s.z,ry:s.ry||0,owner:s.o,mid:s.mid});
    }).catch(()=>{});
    return;
  }
  r.tx=s.x; r.tz=s.z; r.ry=s.ry||0;
  if(s.hp!=null&&s.hp!==r.hp){ r.hp=s.hp; r.bar.userData.draw(Math.max(0,r.hp)/r.maxhp); }
}

// ---------- 主循环 ----------
export function combatTick(dt,t){
  if(!C)return;
  // 刷怪
  for(const b of spawnBlocks.values()){
    if(b.owner!==C.myId)continue;
    b.timer-=dt;
    if(b.timer<=0){
      b.timer=SPAWN_INTERVAL;
      let n=0; for(const m of myMonsters.values()) if(m.blockKey==='s'+b.x.toFixed(1)+','+b.z.toFixed(1))n++;
      if(n<ALIVE_CAP) spawnFromBlock(b);
    }
  }
  // 我的怪物：追击+攻击+广播
  const now=performance.now();
  if(now-lastPub>200){
    lastPub=now;
    if(myMonsters.size){
      const list=[];
      for(const m of myMonsters.values()) list.push({id:m.id,mid:m.cfg.id,x:+m.root.position.x.toFixed(2),z:+m.root.position.z.toFixed(2),ry:+m.ry.toFixed(2),hp:Math.round(m.hp),o:C.myId});
      C.pub({t:'tmon',id:C.myId,list});
    }
  }
  for(const m of myMonsters.values()){
    const beh=m.cfg.beh||'melee';
    // 批次5 Boss挑战0241：多阶段转换——血量跨过66%/33%阈值切阶段（属性按阶段倍率重算+0.8s转换窗口0251）
    if(m.boss&&m.hp>0){
      let np=m.phase;
      while(np<BOSS_PHASES.length-1&&m.hp<=m.maxhp*BOSS_PHASES[np+1].at)np++;
      if(np!==m.phase){
        m.phase=np; m.phaseWinT=0.8;
        m.spd=m.baseSpd*BOSS_PHASES[np].spdMul; m.atk=Math.round(m.baseAtk*BOSS_PHASES[np].atkMul*(m.weakAtkMul||1)); // 0246：阶段重算保留弱点破坏减攻
        C.toast('⚠️ '+(m.cfg.name||'精英')+' '+BOSS_PHASES[np].label);
      }
    }
    // 玩法优化0226：普通怪低血恐慌——一次性后撤2.5s拉开距离，期间不索敌不攻击（精英不适用，精英走多阶段转换）
    if(!m.boss&&!m.retreated&&m.hp>0&&m.hp<m.maxhp*BEH_CONSTS.RETREAT_HP){
      m.retreated=true; m.retreatT=BEH_CONSTS.RETREAT_DUR;
      const pdx=C.playerPos().x-m.root.position.x, pdz=C.playerPos().z-m.root.position.z, pl=Math.hypot(pdx,pdz)||1;
      m.retreatDx=-pdx/pl; m.retreatDz=-pdz/pl; // 锁定远离触发时玩家位置的方向
      if(m.actions.atk&&m.actions.atk.isRunning())m.actions.atk.stop();
    }
    if(m.retreatT>0){
      m.retreatT-=dt;
      const step=m.spd*dt;
      let nx=m.root.position.x+m.retreatDx*step, nz=m.root.position.z+m.retreatDz*step;
      if(!C.isWalkable(nx,nz)){ if(C.isWalkable(nx,m.root.position.z))nz=m.root.position.z;
        else if(C.isWalkable(m.root.position.x,nz))nx=m.root.position.x;
        else{nx=m.root.position.x;nz=m.root.position.z;} }
      m.ry=Math.atan2(-m.retreatDx,-m.retreatDz); // 面向追兵倒退走
      m.root.position.set(nx,C.groundY(nx,nz),nz);
      m.root.rotation.y=m.ry;
      if(m.actions.walk&&!m.actions.walk.isRunning()){m.actions.idle&&m.actions.idle.stop();m.actions.walk.play();}
      if(m.mixer)m.mixer.update(dt);
      continue;
    }
    // 批次5 Boss挑战0251：阶段转换窗口——0.8s停顿不索敌不攻击，给玩家喘息与走位机会
    if(m.phaseWinT>0){
      m.phaseWinT-=dt;
      if(m.actions.walk&&m.actions.walk.isRunning()){m.actions.walk.stop();m.actions.idle&&m.actions.idle.play();}
      if(m.mixer)m.mixer.update(dt);
      continue;
    }
    // 冲锋状态机优先于索敌：蓄力与冲刺期间不重新索敌（方向已锁定，走位可躲）
    if(beh==='charge'&&m.state!=='idle'){
      if(m.state==='windup'){
        m.stateT-=dt;
        m.ry=Math.atan2(m.dashDx,m.dashDz); m.root.rotation.y=m.ry;
        if(m.actions.walk&&m.actions.walk.isRunning()){m.actions.walk.stop();m.actions.idle&&m.actions.idle.play();}
        if(m.stateT<=0){ m.state='dash'; m.stateT=BEH_CONSTS.CHARGE_DUR; }
      }else if(m.state==='dash'){
        m.stateT-=dt;
        const step=BEH_CONSTS.CHARGE_SPEED*dt;
        const nx=m.root.position.x+m.dashDx*step, nz=m.root.position.z+m.dashDz*step;
        if(!C.isWalkable(nx,nz)){ m.state='idle'; m.dashCd=BEH_CONSTS.CHARGE_CD; }
        else{
          m.root.position.set(nx,C.groundY(nx,nz),nz);
          if(!m.dashHit&&dashHitPlayers(m))m.dashHit=true;
          if(m.stateT<=0){ m.state='idle'; m.dashCd=BEH_CONSTS.CHARGE_CD; }
        }
      }
      if(m.mixer)m.mixer.update(dt);
      continue;
    }
    // 目标：仇恨范围内的最近玩家（自己+远程）；超出仇恨范围视而不见
    let tx=null,tz=null,best=1e9,tgt=null;
    const aggro2=AGGRO*AGGRO;
    { const dx=C.playerPos().x-m.root.position.x, dz=C.playerPos().z-m.root.position.z, d2=dx*dx+dz*dz;
      if(d2<aggro2&&d2<best){best=d2;tx=C.playerPos().x;tz=C.playerPos().z;tgt='me';} }
    C.remotes.forEach((g,pid)=>{ const dx=g.position.x-m.root.position.x, dz=g.position.z-m.root.position.z, d2=dx*dx+dz*dz;
      if(d2<aggro2&&d2<best){best=d2;tx=g.position.x;tz=g.position.z;tgt=pid;} });
    // 拴绳：追出出生点太远就脱战，走回家（防止拉着怪满图跑）
    const homeD=Math.hypot(m.tx-m.root.position.x,m.tz-m.root.position.z);
    if(tgt&&homeD>LEASH){ tgt=null; tx=null; tz=null; }
    if(tgt==null&&homeD>1.2){ tx=m.tx; tz=m.tz; tgt='home'; } // 没目标且离开出生点，走回去
    m.atkCd-=dt;
    if(m.dashCd>0)m.dashCd-=dt;
    if(tx!=null&&tgt==='home'){
      const dx=tx-m.root.position.x, dz=tz-m.root.position.z, l=Math.hypot(dx,dz)||1;
      const step=Math.min(m.spd*dt,l);
      let nx=m.root.position.x+dx/l*step, nz=m.root.position.z+dz/l*step;
      if(!C.isWalkable(nx,nz)){ if(C.isWalkable(nx,m.root.position.z))nz=m.root.position.z;
        else if(C.isWalkable(m.root.position.x,nz))nx=m.root.position.x;
        else{nx=m.root.position.x;nz=m.root.position.z;} }
      m.ry=Math.atan2(dx,dz);
      m.root.position.set(nx,C.groundY(nx,nz),nz);
      m.root.rotation.y=m.ry;
      if(m.actions.walk&&!m.actions.walk.isRunning()){m.actions.idle&&m.actions.idle.stop();m.actions.walk.play();}
      if(m.actions.atk&&m.actions.atk.isRunning())m.actions.atk.stop();
    }else if(tx!=null){
      const dist=Math.sqrt(best);
      if(beh==='charge'&&m.dashCd<=0&&dist>=BEH_CONSTS.CHARGE_MIN&&dist<=BEH_CONSTS.CHARGE_MAX){
        // 蓄力冲锋：站定0.7s，方向此刻锁定——期间横向走位即可躲开
        const dx=tx-m.root.position.x, dz=tz-m.root.position.z, l=Math.hypot(dx,dz)||1;
        m.dashDx=dx/l; m.dashDz=dz/l;
        m.state='windup'; m.stateT=BEH_CONSTS.CHARGE_WINDUP;
        m.ry=Math.atan2(dx,dz); m.root.rotation.y=m.ry;
        if(m.actions.walk&&m.actions.walk.isRunning()){m.actions.walk.stop();m.actions.idle&&m.actions.idle.play();}
      }else if(beh==='ranged'&&dist<BEH_CONSTS.RANGED_FLEE){
        // 远程怪被贴近：后撤拉开距离（面向目标倒退走）
        const dx=m.root.position.x-tx, dz=m.root.position.z-tz, l=Math.hypot(dx,dz)||1;
        const step=Math.min(m.spd*dt,BEH_CONSTS.RANGED_FLEE-dist);
        let nx=m.root.position.x+dx/l*step, nz=m.root.position.z+dz/l*step;
        if(!C.isWalkable(nx,nz)){ if(C.isWalkable(nx,m.root.position.z))nz=m.root.position.z;
          else if(C.isWalkable(m.root.position.x,nz))nx=m.root.position.x;
          else{nx=m.root.position.x;nz=m.root.position.z;} }
        m.ry=Math.atan2(tx-m.root.position.x,tz-m.root.position.z);
        m.root.position.set(nx,C.groundY(nx,nz),nz);
        m.root.rotation.y=m.ry;
        if(m.actions.walk&&!m.actions.walk.isRunning()){m.actions.idle&&m.actions.idle.stop();m.actions.walk.play();}
      }else if(m.windupT>0){
        // 玩法优化0231：近战前摇中——站定抬手，倒计时结束按当时距离结算，走位可躲
        m.windupT-=dt;
        if(m.windupT<=0){
          const dx2=tx-m.root.position.x, dz2=tz-m.root.position.z, d2now=dx2*dx2+dz2*dz2;
          if(d2now<=BEH_CONSTS.MELEE_WINDUP_BREAK*BEH_CONSTS.MELEE_WINDUP_BREAK){
            if(tgt==='me')damagePlayer(m.atk,m.cfg.name,m.root.position.x,m.root.position.z);
            else C.pub({t:'thit',to:tgt,dmg:m.atk,fromName:m.cfg.name});
          }else if(tgt==='me'){
            dmgText(C.playerPos().x,C.playerPos().z,'闪避!','#7ab648'); // 抬手期间拉开距离，攻击落空
          }
        }
      }else if(dist>(beh==='ranged'?BEH_CONSTS.RANGED_STOP:1.4)){
        // 追击：朝目标走（0216：包抄型带横向分量绕行，接近到FLANK_NEAR内转直取）
        const dx=tx-m.root.position.x, dz=tz-m.root.position.z, l=Math.hypot(dx,dz)||1;
        let ux=dx/l, uz=dz/l;
        if(m.flankSide&&dist>BEH_CONSTS.FLANK_NEAR){ const fx=ux+(-uz)*m.flankSide*BEH_CONSTS.FLANK_ARC, fz=uz+ux*m.flankSide*BEH_CONSTS.FLANK_ARC; const fl=Math.hypot(fx,fz)||1; ux=fx/fl; uz=fz/fl; }
        if(m.terrainAware){ const ts=terrainSteer(ux,uz,m.root.position.x,m.root.position.z,tx,tz,BEH_CONSTS.TERRAIN_LOOK,C.isWalkable); ux=ts[0]; uz=ts[1]; } // 0221：地形识别——遇阻提前侧移绕行
        const step=Math.min(m.spd*dt,l);
        let nx=m.root.position.x+ux*step, nz=m.root.position.z+uz*step;
        if(!C.isWalkable(nx,nz)){ if(C.isWalkable(nx,m.root.position.z))nz=m.root.position.z;
          else if(C.isWalkable(m.root.position.x,nz))nx=m.root.position.x;
          else{nx=m.root.position.x;nz=m.root.position.z;} }
        m.ry=Math.atan2(dx,dz);
        m.root.position.set(nx,C.groundY(nx,nz),nz);
        m.root.rotation.y=m.ry;
        if(m.actions.walk&&!m.actions.walk.isRunning()){m.actions.idle&&m.actions.idle.stop();m.actions.walk.play();}
        if(m.actions.atk&&m.actions.atk.isRunning())m.actions.atk.stop();
      }else if(beh==='ranged'){
        // 远程施法：站定吐弹，弹道飞向目标当前位置——横向走位即可躲
        m.ry=Math.atan2(tx-m.root.position.x,tz-m.root.position.z);
        m.root.rotation.y=m.ry;
        if(m.actions.walk&&m.actions.walk.isRunning()){m.actions.walk.stop();m.actions.idle&&m.actions.idle.play();}
        m.castCd-=dt;
        if(m.castCd<=0){
          const sup=m.rangedType==='suppress'; // 0206：压制型吐三连扇形弹幕，单发低伤冷却加长
          m.castCd=BEH_CONSTS.RANGED_CAST_CD*(sup?BEH_CONSTS.RANGED_SUPPRESS_CD:1);
          if(m.actions.atk){m.actions.atk.reset();m.actions.atk.play();}
          if(sup){
            const sdx=tx-m.root.position.x, sdz=tz-m.root.position.z, sl=Math.hypot(sdx,sdz)||1;
            const a0=Math.atan2(sdx,sdz), R=sl;
            for(let i=0;i<BEH_CONSTS.RANGED_SUPPRESS_BOLTS;i++){
              const a=a0+(i-(BEH_CONSTS.RANGED_SUPPRESS_BOLTS-1)/2)*BEH_CONSTS.RANGED_SUPPRESS_SPREAD;
              fireProj(m.root.position.x,m.root.position.z,m.root.position.x+Math.sin(a)*R,m.root.position.z+Math.cos(a)*R,m.atk,m.cfg.name);
            }
          }else fireProj(m.root.position.x,m.root.position.z,tx,tz,m.atk,m.cfg.name);
        }
      }else{
        // 进入攻击距离：停下动手
        m.ry=Math.atan2(tx-m.root.position.x,tz-m.root.position.z);
        m.root.rotation.y=m.ry;
        if(m.actions.walk&&m.actions.walk.isRunning()){m.actions.walk.stop();m.actions.idle&&m.actions.idle.play();}
        if(m.atkCd<=0){
          m.atkCd=MONSTER_HIT_CD;
          m.windupT=m.windupDur||BEH_CONSTS.MELEE_WINDUP; // 0231/0201：先抬手再结算，时长按近战分型（重击0.8s/普通0.45s/轻击0.25s）
          if(m.actions.atk){m.actions.atk.reset();m.actions.atk.play();}
        }
      }
    }
    if(m.mixer)m.mixer.update(dt);
  }
  // 远程怪物：插值
  for(const r of remoteMonsters.values()){
    const dx=r.tx-r.root.position.x, dz=r.tz-r.root.position.z, l=Math.hypot(dx,dz);
    if(l>.02){ const step=Math.min(l,dt*4);
      r.root.position.x+=dx/l*step; r.root.position.z+=dz/l*step;
      r.root.rotation.y=r.ry;
      if(r.actions.walk&&!r.actions.walk.isRunning()){r.actions.idle&&r.actions.idle.stop();r.actions.walk.play();}
    }else if(r.actions.walk&&r.actions.walk.isRunning()){r.actions.walk.stop();r.actions.idle&&r.actions.idle.play();}
    if(r.mixer)r.mixer.update(dt);
  }
  // 飘字/投射物
  projectiles=projectiles.filter(p=>p.tick(dt));
  tickProjs(dt); // 玩法冲刺R1：远程怪弹道推进
  combatVfxTick(dt); // 美术冲刺：战斗特效每帧推进
  // 玩家回血与血条
  if(playerHp>0&&playerHp<PLAYER_MAXHP){ playerHurtT+=dt; if(playerHurtT>4)playerHp=Math.min(PLAYER_MAXHP,playerHp+3*dt); }
  hpFill.style.width=(Math.max(0,playerHp)/PLAYER_MAXHP*100)+'%';
}
// 供测试与调试
export function combatDebug(){
  return {spawnBlocks:[...spawnBlocks.values()],myMonsters:myMonsters.size,remoteMonsters:remoteMonsters.size,
    published:!!published,manifest:!!manifest,playerHp};
}
export function combatStats(){ // 角色资料面板用：当前生命/上限/击杀数
  return {hp:Math.max(0,Math.round(playerHp)),maxhp:PLAYER_MAXHP,kills};
}
export function combatHeal(n){ // 玩法优化0646：治疗药水回血入口——只回血不改其他状态，返回实际回复量；死亡/无效值为 0
  if(!(n>0)||playerHp<=0)return 0;
  const before=playerHp;
  playerHp=Math.min(PLAYER_MAXHP,playerHp+n);
  return Math.round(playerHp-before);
}
export function combatTestSpawn(x,z){ // 测试钩子：直接注册一个出生点并立即刷一只
  registerBlock(x,z,C.myId);
  const b=spawnBlocks.get('s'+x.toFixed(1)+','+z.toFixed(1));
  if(b){b.timer=0;b.hinted=true;}
}
export function combatSpawnOne(mon){ // 管理测试：按实战流程刷一只指定怪物（追人、可打、有血条）
  if(!C||!mon||!mon.cur)return false;
  const p=C.playerPos();
  const bx=p.x+2.5, bz=p.z;
  const key='s'+bx.toFixed(1)+','+bz.toFixed(1);
  const b={x:bx,z:bz,owner:C.myId,timer:0,hinted:true};
  spawnBlocks.set(key,b);
  spawnFromBlock(b,mon);
  setTimeout(()=>{ if(spawnBlocks.get(key)===b) spawnBlocks.delete(key); },200);
  return true;
}
