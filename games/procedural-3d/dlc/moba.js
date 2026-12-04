// dlc/moba.js — 王者峡谷（MOBA 对战区域，沙盒模式）
// 把一块区域变成王者峡谷式对战地图：蓝红两座基地、上中下三条兵线、
// 每线一座防御塔；兵线每 25 秒刷一波（每线 2 近战 + 1 远程），
// 小兵沿路线推进、相遇就打，拆掉对方基地获胜，5 秒后自动重置。
// 小兵模型复用塔防资源库（CC0），血条/玩家受伤复用战斗模块。
// 由 index.html 在沙盒模式调用：initMoba → toggle 建造/拆除 → tick 每帧驱动 → onSkill 接玩家技能。
import * as THREE from '../three.module.min.js';
import { loadModel, applySize, makeBar, damagePlayer, skillDmgInfo, spawnDmgText } from './tower-defense/combat.js';
import { combatVfxSpawn } from '../vfx/combat-bridge.mjs';

const WAVE_INTERVAL=25, FIRST_WAVE=4;
const CREEP={
  melee: {cur:'slime',          attrs:{hp:150,atk:14,spd:1.7}, size:{bw:1.1,bh:1.2,bd:1.15,s:1,mx:1,my:1,mz:1}, range:1.3, atkCd:1.2},
  ranged:{cur:'forest-monster', attrs:{hp:110,atk:18,spd:1.7}, size:{bw:1.0,bh:1.8,bd:0.8,s:1,mx:1,my:1,mz:1},  range:5.0, atkCd:1.6},
};
const TURRET={hp:800, atk:45, range:7.5, atkCd:1.1};
const BASE_HP=2000;
const AGGRO=5, DROP=8;           // 小兵索敌/脱战距离（滞回，防边界抖动）
const SIDE_CAP=15;               // 每方场上小兵上限，防性能炸
const SIDE_COLOR={blue:0x3f7fd1, red:0xd1534f};

let C=null;                       // {scene,SB_SIZE,SB_LIMIT,toast,playerPos,groundY}
let built=false, group=null;
let waveTimer=0, waveNo=0, over=false, resetTimer=0;
const creeps=new Map();           // id -> {id,side,type,cfg,root,mixer,actions,bar,hp,maxhp,atkCd,lane,wp,tx,tz,tgt}
const turrets=[];                 // {side,lane,hp,maxhp,pos,root,bar,atkCd,tgt,proj}
const bases={};                   // side -> {hp,maxhp,pos,root,bar}
let hud=null;
let creepSeq=0;
const projectiles=[];

const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let manifest=null;
fetch('./dlc/tower-defense/manifest.json').then(r=>r.json()).then(m=>{manifest=m;}).catch(()=>{});

// ---------- 兵线 ----------
// 蓝基地在西南（-x,+z），红基地在东北（+x,-z）；中路走对角，上/下路走两条边
export function laneWaypoints(A){
  const B={x:-A*0.85,z:A*0.85}, R={x:A*0.85,z:-A*0.85};
  return {
    mid:[B,{x:0,z:0},R],
    top:[B,{x:-A*0.85,z:-A*0.85},R],
    bot:[B,{x:A*0.85,z:A*0.85},R],
  };
}
// 沿折线取 t（0-1）处的点（按弧长）
export function pointAt(pts,t){
  let total=0; const seg=[];
  for(let i=1;i<pts.length;i++){ const l=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z); seg.push(l); total+=l; }
  let d=total*t;
  for(let i=0;i<seg.length;i++){
    if(d<=seg[i]||i===seg.length-1){ const f=seg[i]>0?Math.min(1,d/seg[i]):0;
      return {x:pts[i].x+(pts[i+1].x-pts[i].x)*f, z:pts[i].z+(pts[i+1].z-pts[i].z)*f}; }
    d-=seg[i];
  }
  return {...pts[pts.length-1]};
}

// ---------- 建造 / 拆除 ----------
export function initMoba(ctx){ C=ctx; buildHud(); }
function buildHud(){
  hud=document.createElement('div');
  hud.id='mobaHud';
  hud.style.cssText='position:fixed;left:50%;transform:translateX(-50%);top:10px;z-index:30;display:none;background:rgba(255,255,255,.88);border-radius:10px;padding:5px 12px;font-size:12px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,.12);pointer-events:none;font-family:system-ui,sans-serif';
  document.body.appendChild(hud);
}
function updHud(){
  if(!hud)return;
  if(!built){ hud.style.display='none'; return; }
  hud.style.display='block';
  const bp=bases.blue?Math.max(0,Math.round(bases.blue.hp/bases.blue.maxhp*100)):100;
  const rp=bases.red?Math.max(0,Math.round(bases.red.hp/bases.red.maxhp*100)):100;
  const next=over?'已结束':Math.ceil(waveTimer)+'s';
  const s=`<span style="color:#3f7fd1">🔵 ${bp}%</span> · 第${waveNo||1}波 ${next}s · <span style="color:#d1534f">${rp}% 🔴</span>`;
  if(hud.__txt!==s){ hud.__txt=s; hud.innerHTML=s; }
}

export function isBuilt(){ return built; }
export function toggle(){
  if(built) removeArena(); else buildArena();
  return built;
}
function disposeTree(root){
  root.traverse(o=>{
    if(o.geometry)o.geometry.dispose();
    if(o.material){const mats=Array.isArray(o.material)?o.material:[o.material];
      for(const m of mats){ if(m.map)m.map.dispose(); m.dispose(); }}
  });
}
function clearGroup(){
  if(!group)return;
  disposeTree(group);
  C.scene.remove(group);
  group=null;
}
function removeArena(){
  built=false; over=false; waveNo=0;
  for(const m of creeps.values()){ C.scene.remove(m.root); disposeTree(m.root); }
  creeps.clear();
  turrets.length=0; bases.blue=null; bases.red=null;
  projectiles.length=0;
  clearGroup();
  updHud();
  if(C.toast)C.toast('王者峡谷已拆除');
}
function buildArena(){
  if(!C)return;
  const A=Math.min(20,C.SB_LIMIT-3);
  if(A<10){ if(C.toast)C.toast('地图太小了，建张 60 米以上的地图再开峡谷'); return; }
  removeArenaSilent();
  group=new THREE.Group(); C.scene.add(group);
  built=true; over=false; waveNo=0; waveTimer=FIRST_WAVE;
  const lanes=laneWaypoints(A);
  const B=lanes.mid[0], R=lanes.mid[2];
  // 兵线路面
  const pathMat=new THREE.MeshStandardMaterial({color:0xb9c2c9,roughness:.9});
  for(const lane of ['mid','top','bot']){
    const pts=lanes[lane];
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i];
      const len=Math.hypot(b.x-a.x,b.z-a.z); if(len<.1)continue;
      const m=new THREE.Mesh(new THREE.BoxGeometry(3,.06,len),pathMat);
      m.position.set((a.x+b.x)/2,.03,(a.z+b.z)/2);
      m.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);
      m.receiveShadow=true; group.add(m);
    }
  }
  // 基地水晶
  for(const side of ['blue','red']){
    const pos=side==='blue'?B:R;
    const plat=new THREE.Mesh(new THREE.CylinderGeometry(2.6,2.9,.3,8),
      new THREE.MeshStandardMaterial({color:0x8a929c,roughness:.8}));
    plat.position.set(pos.x,.15,pos.z); plat.receiveShadow=true; plat.castShadow=true; group.add(plat);
    const crystal=new THREE.Mesh(new THREE.OctahedronGeometry(1.15),
      new THREE.MeshStandardMaterial({color:SIDE_COLOR[side],emissive:SIDE_COLOR[side],emissiveIntensity:.45,roughness:.35}));
    crystal.position.set(pos.x,1.5,pos.z); crystal.castShadow=true; group.add(crystal);
    const bar=makeBar(1); bar.scale.set(2.2,.26,1); bar.position.set(pos.x,3.1,pos.z); group.add(bar);
    bases[side]={hp:BASE_HP,maxhp:BASE_HP,pos,root:crystal,bar,plat};
  }
  // 防御塔：每线每方一座（蓝塔在沿线 35% 处，红塔在 65% 处）
  for(const lane of ['mid','top','bot']){
    const pts=lanes[lane];
    for(const side of ['blue','red']){
      const t=side==='blue'?.35:.65;
      const p=pointAt(pts,t);
      const root=new THREE.Group();
      const body=new THREE.Mesh(new THREE.CylinderGeometry(.65,.85,2.2,8),
        new THREE.MeshStandardMaterial({color:0x9aa4ae,roughness:.75}));
      body.position.y=1.1; body.castShadow=true; root.add(body);
      const top=new THREE.Mesh(new THREE.SphereGeometry(.42,10,8),
        new THREE.MeshStandardMaterial({color:SIDE_COLOR[side],emissive:SIDE_COLOR[side],emissiveIntensity:.6,roughness:.3}));
      top.position.y=2.45; root.add(top);
      root.position.set(p.x,0,p.z); group.add(root);
      const bar=makeBar(1); bar.scale.set(1.6,.2,1); bar.position.set(0,3,0); root.add(bar);
      turrets.push({side,lane,hp:TURRET.hp,maxhp:TURRET.hp,pos:{x:p.x,z:p.z},root,bar,atkCd:0,tgt:null});
    }
  }
  updHud();
  if(C.toast)C.toast('王者峡谷已建造！蓝方是你，去拆红方水晶吧');
}
function removeArenaSilent(){
  if(!built)return;
  const t=C.toast; C.toast=()=>{};
  removeArena(); C.toast=t;
}

// ---------- 刷兵 ----------
function sideCreepCount(side){ let n=0; for(const m of creeps.values()) if(m.side===side)n++; return n; }
function spawnWave(){
  waveNo++;
  const A=Math.min(20,C.SB_LIMIT-3);
  const lanes=laneWaypoints(A);
  for(const side of ['blue','red']){
    if(sideCreepCount(side)>=SIDE_CAP)continue;
    for(const lane of ['mid','top','bot']){
      const pts=lanes[lane];
      const base=side==='blue'?pts[0]:pts[pts.length-1];
      const dir=side==='blue'?1:-1;   // 蓝方沿路线正向走，红方反向
      const types=sideCreepCount(side)>=SIDE_CAP-3?['melee']:['melee','melee','ranged'];
      types.forEach((type,i)=>{
        spawnCreep(side,lane,pts,dir,base,i);
      });
    }
  }
}
function tintSide(root,side){
  const c=new THREE.Color(SIDE_COLOR[side]);
  root.traverse(o=>{
    if(o.material&&o.material.color){
      if(!o.material.userData.__cloned){ o.material=o.material.clone(); o.material.userData.__cloned=true; }
      o.material.color.lerp(c,.35);
    }
  });
}
function spawnCreep(side,lane,pts,dir,base,i){
  const type=i===2?'ranged':'melee';
  const cfg=CREEP[type];
  const item=manifest&&manifest.items.find(x=>x.id===cfg.cur);
  if(!item)return;
  loadModel(item).then(gltf=>{
      if(!built)return;
      const id='mc'+(creepSeq++);
      const root=gltf.scene;
      applySize(root,cfg.size);
      const sx=base.x+(Math.random()-.5)*2.4, sz=base.z+(Math.random()-.5)*2.4;
      root.position.set(sx,C.groundY(sx,sz),sz);
      tintSide(root,side);
      C.scene.add(root);
      let mixer=null,actions={};
      if(gltf.animations.length){
        mixer=new THREE.AnimationMixer(root);
        const find=n=>gltf.animations.find(a=>a.name===n)||gltf.animations.find(a=>a.name&&a.name.toLowerCase().includes(n.toLowerCase()));
        const idle=find('Idle')||gltf.animations[0];
        if(idle){const a=mixer.clipAction(idle);a.play();actions.idle=a;}
        if(find('Walk'))actions.walk=mixer.clipAction(find('Walk'));
        if(find('Attack'))actions.atk=mixer.clipAction(find('Attack'));
      }
      const maxhp=cfg.attrs.hp;
      const bar=makeBar(1); bar.position.set(0,cfg.size.bh+.4,0); root.add(bar);
      creeps.set(id,{id,side,type,cfg,root,mixer,actions,bar,hp:maxhp,maxhp,
        atk:cfg.attrs.atk,spd:cfg.attrs.spd,range:cfg.range,atkCd:1+i*.3,
        lane,wp:dir>0?1:pts.length-2,dir,tx:sx,tz:sz,tgt:null});
  }).catch(()=>{});
}

// ---------- 索敌与伤害 ----------
// 打击反馈：伤害飘字+命中火花（与试炼模式同一套观感；任何异常不影响结算）
function hitFeedback(x,z,dmg){
  try{ if(spawnDmgText)spawnDmgText(x,z,'-'+dmg); }catch(e){}
  try{ combatVfxSpawn('hit-impact',x,1.2,z); }catch(e){}
}
// 敌方实体：小兵 / 防御塔 / 基地 /（红方眼中的）玩家
function enemiesOf(side){
  const out=[];
  for(const m of creeps.values()) if(m.side!==side) out.push({kind:'creep',ref:m,x:m.root.position.x,z:m.root.position.z});
  for(const t of turrets) if(t.side!==side&&t.hp>0) out.push({kind:'turret',ref:t,x:t.pos.x,z:t.pos.z});
  const eb=bases[side==='blue'?'red':'blue'];
  if(eb&&eb.hp>0) out.push({kind:'base',ref:eb,side:(side==='blue'?'red':'blue'),x:eb.pos.x,z:eb.pos.z});
  if(side==='red'){ const p=C.playerPos(); out.push({kind:'player',ref:null,x:p.x,z:p.z}); }
  return out;
}
function nearestEnemy(side,x,z,range){
  let best=null,bd=range*range;
  for(const e of enemiesOf(side)){
    const dx=e.x-x,dz=e.z-z,d2=dx*dx+dz*dz;
    if(d2<bd){bd=d2;best=e;}
  }
  return best;
}
function hurtCreep(m,dmg){
  m.hp-=dmg;
  hitFeedback(m.root.position.x,m.root.position.z,dmg);
  m.bar.userData.draw(Math.max(0,m.hp)/m.maxhp);
  if(m.hp<=0){
    creeps.delete(m.id);
    C.scene.remove(m.root);
    disposeTree(m.root);
  }
}
function hurtTurret(t,dmg){
  t.hp-=dmg;
  hitFeedback(t.pos.x,t.pos.z,dmg);
  t.bar.userData.draw(Math.max(0,t.hp)/t.maxhp);
  if(t.hp<=0){ t.root.visible=false; t.bar.visible=false; }
}
function hurtBase(side,dmg){
  const b=bases[side]; if(!b||over)return;
  b.hp-=dmg;
  hitFeedback(b.pos.x,b.pos.z,dmg);
  b.bar.userData.draw(Math.max(0,b.hp)/b.maxhp);
  if(b.hp<=0){
    over=true; resetTimer=5;
    const win=side==='red';
    if(C.toast)C.toast(win?'🔵 蓝方胜利！红方水晶被摧毁，5 秒后重置':'🔴 红方胜利！蓝方水晶被摧毁，5 秒后重置');
  }
}
function resetArena(){
  for(const p of projectiles){ C.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose(); }
  projectiles.length=0;
  for(const m of creeps.values()) { C.scene.remove(m.root); disposeTree(m.root); }
  creeps.clear();
  for(const t of turrets){ t.hp=t.maxhp; t.root.visible=true; t.bar.visible=true; t.bar.userData.draw(1); t.tgt=null; }
  for(const s of ['blue','red']){ if(bases[s]){ bases[s].hp=BASE_HP; bases[s].bar.userData.draw(1); } }
  over=false; waveNo=0; waveTimer=FIRST_WAVE;
  if(C.toast)C.toast('峡谷已重置，新一局开始！');
}

// ---------- 玩家技能 ----------
export function onSkill(x,z,r,dmg){
  if(!built||over)return;
  const r2=(r+0.6)*(r+0.6); // 结构判定略放宽
  for(const m of [...creeps.values()]){
    const dx=m.root.position.x-x,dz=m.root.position.z-z;
    if(dx*dx+dz*dz<=r2) hurtCreep(m,dmg);
  }
  for(const t of turrets){
    if(t.side!=='red'||t.hp<=0)continue;
    const dx=t.pos.x-x,dz=t.pos.z-z;
    if(dx*dx+dz*dz<=r2) hurtTurret(t,dmg);
  }
  const rb=bases.red;
  if(rb){ const dx=rb.pos.x-x,dz=rb.pos.z-z; if(dx*dx+dz*dz<=(r2+4)) hurtBase('red',dmg); }
}

// ---------- 主循环 ----------
export function tick(dt){
  if(!C||!built)return;
  updHud();
  if(over){
    resetTimer-=dt;
    if(resetTimer<=0)resetArena();
    return;
  }
  waveTimer-=dt;
  if(waveTimer<=0){ waveTimer=WAVE_INTERVAL; spawnWave(); }
  const now=performance.now();
  // 小兵：FSM（推进 ↔ 交战），带滞回防抖
  for(const m of creeps.values()){
    m.atkCd-=dt;
    // 索敌：先看现有目标是否还在脱战范围内，否则找最近敌人
    let tgt=m.tgt;
    if(tgt){
      if(tgt.kind==='player'){ const p=C.playerPos(); tgt.x=p.x; tgt.z=p.z; }
      else if(tgt.kind==='creep'){ tgt.x=tgt.ref.root.position.x; tgt.z=tgt.ref.root.position.z; }
      const d=Math.hypot(tgt.x-m.root.position.x,tgt.z-m.root.position.z);
      if(d>DROP||!enemyAlive(tgt)) { m.tgt=null; tgt=null; }
    }
    if(!tgt){ tgt=nearestEnemy(m.side,m.root.position.x,m.root.position.z,AGGRO); if(tgt)m.tgt=tgt; }
    if(tgt){
      const d=Math.hypot(tgt.x-m.root.position.x,tgt.z-m.root.position.z);
      const reach=m.type==='ranged'?m.range:Math.max(m.range,1.1);
      if(d>reach){
        const dx=tgt.x-m.root.position.x,dz=tgt.z-m.root.position.z,l=Math.hypot(dx,dz)||1;
        const step=Math.min(m.spd*dt,l);
        m.root.position.x+=dx/l*step; m.root.position.z+=dz/l*step;
        m.root.rotation.y=Math.atan2(dx,dz);
        if(m.actions.walk&&!m.actions.walk.isRunning()){m.actions.idle&&m.actions.idle.stop();m.actions.walk.play();}
        if(m.actions.atk&&m.actions.atk.isRunning())m.actions.atk.stop();
      }else{
        m.root.rotation.y=Math.atan2(tgt.x-m.root.position.x,tgt.z-m.root.position.z);
        if(m.actions.walk&&m.actions.walk.isRunning()){m.actions.walk.stop();m.actions.idle&&m.actions.idle.play();}
        if(m.atkCd<=0){
          m.atkCd=m.cfg.atkCd;
          if(m.actions.atk){m.actions.atk.reset();m.actions.atk.play();}
          dealCreepDamage(m,tgt);
        }
      }
    }else{
      // 推进：沿兵线走向下一航点
      const A=Math.min(20,C.SB_LIMIT-3);
      const pts=laneWaypoints(A)[m.lane];
      const wp=pts[m.wp];
      if(wp){
        const dx=wp.x-m.root.position.x,dz=wp.z-m.root.position.z,d=Math.hypot(dx,dz);
        if(d<.9){ m.wp+=m.dir; if(m.wp<0||m.wp>=pts.length)m.wp=-1; }
        else{
          const step=Math.min(m.spd*dt,d);
          m.root.position.x+=dx/d*step; m.root.position.z+=dz/d*step;
          m.root.rotation.y=Math.atan2(dx,dz);
          if(m.actions.walk&&!m.actions.walk.isRunning()){m.actions.idle&&m.actions.idle.stop();m.actions.walk.play();}
        }
      }else if(m.actions.walk&&m.actions.walk.isRunning()){m.actions.walk.stop();m.actions.idle&&m.actions.idle.play();}
    }
    if(m.mixer)m.mixer.update(dt);
  }
  // 防御塔：优先打小兵，红塔也打玩家
  for(const t of turrets){
    if(t.hp<=0)continue;
    t.atkCd-=dt;
    let tgt=null;
    if(t.tgt&&enemyAlive(t.tgt)){
      if(t.tgt.kind==='player'){ const p=C.playerPos(); t.tgt.x=p.x; t.tgt.z=p.z; }
      else if(t.tgt.kind==='creep'){ t.tgt.x=t.tgt.ref.root.position.x; t.tgt.z=t.tgt.ref.root.position.z; }
      const d=Math.hypot(t.tgt.x-t.pos.x,t.tgt.z-t.pos.z);
      if(d<=TURRET.range)tgt=t.tgt; else t.tgt=null;
    }
    if(!tgt){
      let bd=TURRET.range*TURRET.range;
      for(const m of creeps.values()){
        if(m.side===t.side)continue;
        const dx=m.root.position.x-t.pos.x,dz=m.root.position.z-t.pos.z,d2=dx*dx+dz*dz;
        if(d2<bd){bd=d2;tgt={kind:'creep',ref:m,x:m.root.position.x,z:m.root.position.z};}
      }
      if(!tgt&&t.side==='red'){
        const p=C.playerPos();
        const dx=p.x-t.pos.x,dz=p.z-t.pos.z;
        if(dx*dx+dz*dz<=TURRET.range*TURRET.range)tgt={kind:'player',ref:null,x:p.x,z:p.z};
      }
      t.tgt=tgt;
    }
    if(tgt&&t.atkCd<=0){
      t.atkCd=TURRET.atkCd;
      fireTurretBolt(t,tgt);
    }
  }
  // 塔弹道飞行
  for(let i=projectiles.length-1;i>=0;i--){
    const p=projectiles[i];
    p.t+=dt;
    const f=Math.min(1,p.t/p.dur);
    p.mesh.position.set(p.sx+(p.tx-p.sx)*f,1.2+(p.ty-1.2)*f+Math.sin(f*Math.PI)*.8,p.sz+(p.tz-p.sz)*f);
    if(f>=1){
      C.scene.remove(p.mesh);
      p.mesh.geometry.dispose(); p.mesh.material.dispose();
      projectiles.splice(i,1);
      if(p.tgt.kind==='creep'){ if(creeps.has(p.tgt.ref.id))hurtCreep(p.tgt.ref,TURRET.atk); }
      else if(p.tgt.kind==='turret')hurtTurret(p.tgt.ref,TURRET.atk);
      else if(p.tgt.kind==='base')hurtBase(p.tgt.side,TURRET.atk);
      else if(p.tgt.kind==='player')damagePlayer(TURRET.atk,'防御塔');
    }
  }
}
function enemyAlive(tgt){
  if(tgt.kind==='creep')return creeps.has(tgt.ref.id);
  if(tgt.kind==='turret')return tgt.ref.hp>0;
  if(tgt.kind==='base')return tgt.ref.hp>0&&!over;
  if(tgt.kind==='player')return true;
  return false;
}
function dealCreepDamage(m,tgt){
  if(tgt.kind==='creep'){ if(creeps.has(tgt.ref.id))hurtCreep(tgt.ref,m.atk); }
  else if(tgt.kind==='turret')hurtTurret(tgt.ref,m.atk);
  else if(tgt.kind==='base')hurtBase(tgt.side,m.atk);
  else if(tgt.kind==='player')damagePlayer(m.atk,m.side==='red'?'红方小兵':'蓝方小兵');
}
function fireTurretBolt(t,tgt){
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(.14,8,6),
    new THREE.MeshBasicMaterial({color:SIDE_COLOR[t.side]}));
  mesh.position.set(t.pos.x,1.2,t.pos.z);
  C.scene.add(mesh);
  const p=C.playerPos();
  const ty=tgt.kind==='player'?1.2:1.0;
  projectiles.push({mesh,sx:t.pos.x,sz:t.pos.z,tx:tgt.x,tz:tgt.z,ty,tgt,dur:Math.max(.25,Math.hypot(tgt.x-t.pos.x,tgt.z-t.pos.z)/12),t:0});
}

// ---------- 调试 ----------
export function mobaDebug(){
  return {built,over,waveNo,waveTimer:+waveTimer.toFixed(1),creeps:creeps.size,
    turrets:turrets.map(t=>({side:t.side,lane:t.lane,hp:Math.round(t.hp)})),
    blueBase:bases.blue?Math.round(bases.blue.hp):null, redBase:bases.red?Math.round(bases.red.hp):null};
}
