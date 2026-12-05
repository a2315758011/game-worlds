// 可爱生物包（creatures）：兔子/小鹿/狐狸/鸡/蝴蝶，低多边形+简单AI
// 接线：import('./dlc/creatures.js') → initCreatures({THREE,scene,toast,getPlayer,isTouch,groundY})
// 返回 {tick(dt), getCreatures()}；纯逻辑（状态机/逃跑判定/跟随计时）单独导出供测试。
// 约束：不进碰撞/存档/联机；共享几何体材质；手机端数量减半；加载失败不阻塞游戏。视觉待真机验收。

// ---------- 纯逻辑：动物状态机 ----------
// 状态：wander(游走) / flee(逃跑) / follow(跟随) ；蝴蝶固定 circle(转圈)
export function creatureUpdate(c, playerDist, dt, now){
  // c: {state,speed,homeX,homeZ,tx,tz,followUntil,...}
  const FLEE_R=8, CALM_R=20, FLEE_SPD=1.5;
  if(c.kind==='butterfly')return c; // 蝴蝶不走状态机
  // 逃跑判定：8米内逃，20米外恢复
  if(c.state!=='follow'&&playerDist<FLEE_R){ c.state='flee'; }
  else if(c.state==='flee'&&playerDist>CALM_R){ c.state='wander'; }
  // 跟随到期
  if(c.state==='follow'&&now>c.followUntil){ c.state='wander'; c.followUntil=0; }
  // 跟随中且未到期：玩家20米外也保持（跟随优先于距离恢复）
  else if(c.state==='follow'&&now<=c.followUntil){ /* 保持 */ }
  // 速度：逃跑1.5倍
  c.curSpeed=c.state==='flee'?c.speed*FLEE_SPD:(c.state==='follow'?c.speed*1.2:c.speed);
  return c;
}

// ---------- 纯逻辑：逃跑方向（远离玩家） ----------
export function fleeDir(cx,cz,px,pz){
  const dx=cx-px,dz=cz-pz,len=Math.hypot(dx,dz)||1;
  return [dx/len,dz/len];
}

// ---------- 纯逻辑：跟随是否到期 ----------
export function followExpired(followUntil,now){ return now>followUntil; }

// ---------- 浏览器初始化 ----------
export function initCreatures(ctx){
  const {THREE,scene,toast}=ctx;
  const isTouch=!!ctx.isTouch;
  const getPlayer=ctx.getPlayer||(()=>[0,0]);
  const groundY=ctx.groundY||(()=>0);

  // ---- 共享几何体/材质（同种动物唯一） ----
  const G={
    box:new THREE.BoxGeometry(1,1,1),
    cone:new THREE.ConeGeometry(0.5,1,4),
    sphere:new THREE.SphereGeometry(0.5,8,6),
    plane:new THREE.PlaneGeometry(0.5,0.4),
  };
  const M={
    white:new THREE.MeshLambertMaterial({color:0xf4f4f0}),
    brown:new THREE.MeshLambertMaterial({color:0x9c6b43}),
    orange:new THREE.MeshLambertMaterial({color:0xd97b3f}),
    yellow:new THREE.MeshLambertMaterial({color:0xe8c34a}),
    red:new THREE.MeshLambertMaterial({color:0xc94f3f}),
    dark:new THREE.MeshLambertMaterial({color:0x4a3a2e}),
    wing1:new THREE.MeshLambertMaterial({color:0xe88ac2,side:THREE.DoubleSide}),
    wing2:new THREE.MeshLambertMaterial({color:0x8ab8e8,side:THREE.DoubleSide}),
    name:new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0}),
  };

  // 名字牌：canvas 纹理 sprite
  function nameTag(text){
    const c=document.createElement('canvas'); c.width=128; c.height=48;
    const x=c.getContext('2d');
    x.fillStyle='#000000a0'; x.beginPath(); x.roundRect(8,8,112,32,10); x.fill();
    x.fillStyle='#fff'; x.font='bold 22px sans-serif'; x.textAlign='center'; x.textBaseline='middle';
    x.fillText(text,64,25);
    const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
    const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true,opacity:0}));
    s.scale.set(1.6,0.6,1); s.position.y=1.5;
    return s;
  }

  // ---- 组装低多边形动物 ----
  function legs(group,color,n=4){
    const arr=[];
    for(let i=0;i<n;i++){
      const l=new THREE.Mesh(G.box,M[color]);
      l.scale.set(0.09,0.34,0.09);
      l.position.set(i%2?0.14:-0.14,0.17,i<2?0.16:-0.16);
      group.add(l); arr.push(l);
    }
    return arr;
  }
  function makeRabbit(){
    const g=new THREE.Group();
    const body=new THREE.Mesh(G.sphere,M.white); body.scale.set(0.42,0.36,0.5); body.position.y=0.34; g.add(body);
    const head=new THREE.Mesh(G.sphere,M.white); head.scale.setScalar(0.26); head.position.set(0,0.56,0.3); g.add(head);
    for(const s of [-1,1]){
      const ear=new THREE.Mesh(G.box,M.white); ear.scale.set(0.07,0.42,0.05);
      ear.position.set(0.09*s,0.86,0.26); ear.rotation.z=-0.12*s; g.add(ear);
    }
    const tail=new THREE.Mesh(G.sphere,M.white); tail.scale.setScalar(0.11); tail.position.set(0,0.38,-0.44); g.add(tail);
    g.userData.legs=legs(g,'white');
    return {group:g,tagY:1.05};
  }
  function makeDeer(){
    const g=new THREE.Group();
    const body=new THREE.Mesh(G.box,M.brown); body.scale.set(0.5,0.42,0.8); body.position.y=0.75; g.add(body);
    const neck=new THREE.Mesh(G.box,M.brown); neck.scale.set(0.16,0.42,0.16); neck.position.set(0,1.08,0.36); neck.rotation.x=0.3; g.add(neck);
    const head=new THREE.Mesh(G.box,M.brown); head.scale.set(0.22,0.22,0.34); head.position.set(0,1.3,0.5); g.add(head);
    g.userData.legs=legs(g,'brown');
    g.userData.legs.forEach(l=>{l.scale.y=0.62;l.position.y=0.31;});
    return {group:g,tagY:1.7};
  }
  function makeFox(){
    const g=new THREE.Group();
    const body=new THREE.Mesh(G.sphere,M.orange); body.scale.set(0.34,0.3,0.56); body.position.y=0.36; g.add(body);
    const head=new THREE.Mesh(G.cone,M.orange); head.scale.set(0.5,0.5,0.5); head.position.set(0,0.56,0.34); head.rotation.x=Math.PI/2; g.add(head);
    const tail=new THREE.Mesh(G.cone,M.orange); tail.scale.set(0.5,0.7,0.5); tail.position.set(0,0.42,-0.5); tail.rotation.x=-Math.PI/2.3; g.add(tail);
    const tip=new THREE.Mesh(G.sphere,M.white); tip.scale.setScalar(0.1); tip.position.set(0,0.56,-0.72); g.add(tip);
    g.userData.legs=legs(g,'orange');
    return {group:g,tagY:1.0};
  }
  function makeChicken(){
    const g=new THREE.Group();
    const body=new THREE.Mesh(G.sphere,M.white); body.scale.set(0.3,0.3,0.38); body.position.y=0.3; g.add(body);
    const head=new THREE.Mesh(G.sphere,M.white); head.scale.setScalar(0.16); head.position.set(0,0.56,0.2); g.add(head);
    const beak=new THREE.Mesh(G.cone,M.yellow); beak.scale.set(0.2,0.2,0.2); beak.position.set(0,0.55,0.34); beak.rotation.x=Math.PI/2; g.add(beak);
    const comb=new THREE.Mesh(G.box,M.red); comb.scale.set(0.05,0.12,0.1); comb.position.set(0,0.7,0.2); g.add(comb);
    g.userData.legs=legs(g,'yellow',2);
    g.userData.legs.forEach(l=>{l.scale.y=0.24;l.position.y=0.12;});
    return {group:g,tagY:0.85};
  }
  function makeButterfly(){
    const g=new THREE.Group();
    const body=new THREE.Mesh(G.sphere,M.dark); body.scale.set(0.05,0.05,0.14); g.add(body);
    const w1=new THREE.Mesh(G.plane,M.wing1); w1.position.x=0.14; w1.rotation.y=Math.PI/2; g.add(w1);
    const w2=new THREE.Mesh(G.plane,M.wing2); w2.position.x=-0.14; w2.rotation.y=-Math.PI/2; g.add(w2);
    g.userData.wings=[w1,w2];
    return {group:g,tagY:0.4};
  }

  // ---- 生成数量（手机端减半） ----
  const half=n=>isTouch?Math.ceil(n/2):n;
  const SPECIES=[
    {kind:'rabbit',make:makeRabbit,count:half(3),name:'兔子',speed:2.2},
    {kind:'deer',make:makeDeer,count:half(2),name:'小鹿',speed:2.6},
    {kind:'fox',make:makeFox,count:half(1),name:'狐狸',speed:2.8},
    {kind:'chicken',make:makeChicken,count:half(4),name:'小鸡',speed:1.4},
    {kind:'butterfly',make:makeButterfly,count:half(6),name:'蝴蝶',speed:1.0},
  ];
  const creatures=[];
  const R=42;
  for(const sp of SPECIES){
    for(let i=0;i<sp.count;i++){
      const {group,tagY}=sp.make();
      const x=(Math.random()*2-1)*R, z=(Math.random()*2-1)*R;
      group.position.set(x,groundY(x,z),z);
      const tag=nameTag(sp.name); tag.position.y=tagY; group.add(tag);
      scene.add(group);
      creatures.push({kind:sp.kind,name:sp.name,speed:sp.speed,group,tag,
        state:'wander',tx:x,tz:z,waitT:Math.random()*2,followUntil:0,heartT:0,
        cx:x,cz:z,ang:Math.random()*Math.PI*2,ph:Math.random()*10});
    }
  }

  // ---- 喂食：靠近按F，跟随10秒+❤️ ----
  const FOLLOW_SEC=10;
  let nearOne=null;
  if(typeof addEventListener==='function'){
    addEventListener('keydown',e=>{
      if(e.code!=='KeyF'||!nearOne)return;
      const c=nearOne;
      if(c.kind==='butterfly')return;
      c.state='follow'; c.followUntil=performance.now()/1000+FOLLOW_SEC; c.heartT=2.5;
      toast('🐾 '+c.name+' 跟着你走了');
    });
  }

  function tick(dt){
    const now=performance.now()/1000;
    const [px,pz]=getPlayer();
    nearOne=null;
    for(const c of creatures){
      const g=c.group;
      if(c.kind==='butterfly'){
        // 绕随机点转圈
        c.ang+=dt*c.speed*1.6;
        const bx=c.cx+Math.cos(c.ang)*1.6, bz=c.cz+Math.sin(c.ang)*1.6;
        g.position.set(bx,groundY(bx,bz)+1.1+Math.sin(now*2+c.ph)*0.25,bz);
        g.rotation.y=-c.ang;
        const w=g.userData.wings; if(w){const fl=Math.sin(now*18+c.ph)*0.7;w[0].rotation.z=fl;w[1].rotation.z=-fl;}
        continue;
      }
      const pd=Math.hypot(g.position.x-px,g.position.z-pz);
      creatureUpdate(c,pd,dt,now);
      // 目标点
      if(c.state==='flee'){
        const [dx,dz]=fleeDir(g.position.x,g.position.z,px,pz);
        c.tx=g.position.x+dx*6; c.tz=g.position.z+dz*6;
      }else if(c.state==='follow'){
        c.tx=px+(g.position.x-px)*0.06; c.tz=pz+(g.position.z-pz)*0.06;
      }else{
        c.waitT-=dt;
        if(c.waitT<=0||(Math.hypot(c.tx-g.position.x,c.tz-g.position.z)<0.4)){
          c.waitT=1.5+Math.random()*4;
          c.tx=c.homeX!==undefined?c.homeX:g.position.x; // 首帧后设 home
          c.tx=g.position.x+(Math.random()*2-1)*8;
          c.tz=g.position.z+(Math.random()*2-1)*8;
        }
      }
      // 朝目标走
      const dx=c.tx-g.position.x, dz=c.tz-g.position.z, d=Math.hypot(dx,dz);
      if(d>0.15){
        const mv=Math.min(d,c.curSpeed*dt);
        g.position.x+=dx/d*mv; g.position.z+=dz/d*mv;
        g.position.y=groundY(g.position.x,g.position.z);
        g.rotation.y=Math.atan2(dx,dz);
        // 正弦摆腿
        c.ph+=dt*c.curSpeed*3.2;
        const legs=g.userData.legs;
        if(legs)legs.forEach((l,i)=>{l.rotation.x=Math.sin(c.ph+(i%2?Math.PI:0))*0.5;});
      }else{
        const legs=g.userData.legs;
        if(legs)legs.forEach(l=>{l.rotation.x*=0.8;});
        if(c.kind==='chicken')g.position.y=groundY(g.position.x,g.position.z)+Math.abs(Math.sin(now*6+c.ph))*0.04; // 啄地点头
      }
      // 名字牌：8米内浮现，2秒淡出
      if(pd<8){c.tagT=2;}
      if(c.tagT>0){c.tagT-=dt;c.tag.material.opacity=Math.min(1,c.tagT/1.2);}
      else c.tag.material.opacity=0;
      // 喂食目标：最近8米内
      if(pd<8&&(!nearOne||pd<Math.hypot(nearOne.group.position.x-px,nearOne.group.position.z-pz)))nearOne=c;
      // ❤️
      if(c.heartT>0){
        c.heartT-=dt;
        if(!c.heart){c.heart=new THREE.Sprite(new THREE.SpriteMaterial({map:nameTag('❤️').material.map,transparent:true}));c.heart.scale.set(0.5,0.5,1);c.heart.position.y=c.tagY+0.4;g.add(c.heart);}
        c.heart.material.opacity=Math.min(1,c.heartT);
      }else if(c.heart){g.remove(c.heart);c.heart=null;}
    }
  }
  return {tick,getCreatures:()=>creatures.map(c=>({kind:c.kind,state:c.state,curSpeed:c.curSpeed}))};
}
