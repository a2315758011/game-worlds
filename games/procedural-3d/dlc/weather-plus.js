// 天气加强包（weather-plus）：下雪 / 起雾 / 雷暴 / 流星雨 / 区域氛围（密林落叶·岩场浮尘·村庄炊烟）/ 高空积云与云影（远景层次，云影贴地随地形起伏）
// 接线：import('./dlc/weather-plus.js') → initWeatherPlus({THREE,scene,sun,skyMat,hemi,camera,toast,getPlayer,isTouch,onRain})
// 返回 {tick(dt), setWeather(name), getWeather()}；纯逻辑（fogFactor/lightningGap/weatherRules）单独导出供测试。
// 约束：不改 index.html、不改其他模块；雨的渲染统一由 quick-fun 承担（onRain 钩子通知开关）；粒子手机端减半；加载失败不阻塞游戏。视觉待真机验收。

// ---------- 纯逻辑：雾浓度（0..1 → FogExp2 density） ----------
export function fogFactor(on, t, dt){
  const target=on?0.028:0.0;
  const k=Math.min(1,dt*2.2);
  return t+(target-t)*k;
}

// ---------- 纯逻辑：闪电间隔（0.8~3.5s 随机，雷暴强度越高越密） ----------
export function lightningGap(intensity){
  const g=Math.max(0.1,Math.min(1,intensity));
  return 0.8+Math.random()*2.7*(1-g*0.6);
}

// ---------- 纯逻辑：云影贴地高度（复刻 index.html groundY 地形公式 + 0.06 贴地偏移） ----------
// index.html groundY 为模块内函数无法直接引用，此处按公式复刻；测试断言两处公式同源。
// 已知差异：dirtCells 挖土修正依赖 index.html 运行时状态无法复刻，仅影响 |x|>45 或 |z|>45 的边缘挖土区，偏差可接受。
export function cloudShadowY(x,z){
  if(!Number.isFinite(x)||!Number.isFinite(z))return 0.06;
  if(Math.hypot(x,z-4.6)<4.4)return 0.09; // 出生广场压平区（0.03 地面 + 0.06 偏移，与 index.html 同步）
  return 0.16*Math.sin(x*.48)*Math.cos(z*.38)+0.08*Math.sin(z*.9)+0.06;
}

// ---------- 纯逻辑：天气叠加规则（雪/雾/雷暴/流星可叠加；雷暴自动带雨） ----------
export function weatherRules(state, action){
  // state: {snow,fog,storm,meteor,rain}; action: {type:'toggle',key} | {type:'autoRain',on}
  const s={...state};
  if(action.type==='toggle'&&action.key in s){
    s[action.key]=!s[action.key];
    if(action.key==='storm') s.rain=s.storm; // 雷暴联动雨
  }
  if(action.type==='autoRain'){ s.rain=action.on; }
  return s;
}

// ---------- 纯逻辑：区域氛围（美术硬门槛④区域有别——密林落叶/岩场浮尘，常驻低频粒子） ----------
// 区域坐标与 index.html buildWorld 散布区一致：西北密林(-24,-24)、东南岩石露头(24,-24)
export const AMBIENT_REGIONS=[
  {id:'forest', cx:-24, cz:-24, rIn:12, rOut:24},
  {id:'rock',   cx:24,  cz:-24, rIn:8,  rOut:18},
];
// 玩家距区域中心 dist→淡入淡出系数：rIn 内全开，rOut 外全关，中间线性
export function ambientFade(dist, rIn, rOut){
  if(!(dist>=0)||!(rOut>rIn)) return 0;
  return Math.max(0, Math.min(1, (rOut-dist)/(rOut-rIn)));
}
// 玩家所在区域：返回 {id, fade} 或 null（不在任何氛围区）
export function regionAt(x, z){
  for(const r of AMBIENT_REGIONS){
    const d=Math.hypot(x-r.cx, z-r.cz);
    if(d<=r.rOut) return {id:r.id, fade:ambientFade(d, r.rIn, r.rOut)};
  }
  return null;
}

// ---------- 纯逻辑：村庄炊烟（美术硬门槛④区域有别——出生村庄的地标氛围，三座房烟囱常驻轻烟） ----------
// 烟囱平面坐标与 index.html makeHouse 三座房一致（makeHouse(-2.6,-1.3,1.15)/(0.1,-2.1,.9)/(2.7,-.6,.82)）
export const VILLAGE_CHIMNEYS=[{x:-2.6,z:-1.3},{x:0.1,z:-2.1},{x:2.7,z:-0.6}];
// 按序号取烟囱（自动取模循环），越界负数返回 null
export function chimneyAt(i){
  if(!(i>=0)||!VILLAGE_CHIMNEYS.length) return null;
  return VILLAGE_CHIMNEYS[i%VILLAGE_CHIMNEYS.length];
}
// 炊烟归一化周期位置 0..1（0=烟囱口，1=飘散顶），非法周期返回 0
export function smokeLife(t, span){
  if(!(span>0)||Number.isNaN(t)) return 0;
  return ((t%span)+span)%span/span;
}

// ---------- 纯逻辑：高空积云（美术硬门槛⑤光线有层次——天空远景层，扁平积云缓慢漂移） ----------
// 云带横向回绕：x 超出 ±half 后从另一侧进来，落在 [-half, half)；非法入参原样返回
export function cloudWrap(x, half){
  if(!(half>0)||Number.isNaN(x)) return x;
  return ((x+half)%(2*half)+2*half)%(2*half)-half;
}

// ---------- 浏览器初始化 ----------
export function initWeatherPlus(ctx){
  const {THREE,scene,sun,skyMat,hemi,camera,toast}=ctx;
  const isTouch=!!ctx.isTouch;
  const getPlayer=ctx.getPlayer||(()=>[0,0]);
  const onRain=ctx.onRain||(()=>{}); // 雨的渲染统一委托 quick-fun（本模块不自带雨粒子）

  // ---- 状态 ----
  let state={snow:false,fog:false,storm:false,meteor:false,rain:false};
  const baseFogD=scene.fog?null:0; // index.html 用线性 Fog；雾开启时换 FogExp2，关闭时还原
  let origFog=null, fogD=0;
  let stormT=0, nextBolt=2, boltFlash=0, boltLight=null;
  let meteorT=0, nextMeteor=1.5;

  // ---- 下雪：跟随玩家的雪粒，缓落+横向摆动 ----
  const SN=isTouch?300:640, S_BOX=24, S_TOP=20;
  const sGeo=new THREE.BufferGeometry();
  const sPos=new Float32Array(SN*3), sPh=new Float32Array(SN), sSpd=new Float32Array(SN);
  for(let i=0;i<SN;i++){
    sPos[i*3]=(Math.random()*2-1)*S_BOX; sPos[i*3+1]=Math.random()*S_TOP; sPos[i*3+2]=(Math.random()*2-1)*S_BOX;
    sPh[i]=Math.random()*Math.PI*2; sSpd[i]=1.2+Math.random()*1.4;
  }
  sGeo.setAttribute('position',new THREE.BufferAttribute(sPos,3));
  const snow=new THREE.Points(sGeo,new THREE.PointsMaterial({color:0xffffff,size:.16,transparent:true,opacity:0,depthWrite:false}));
  snow.frustumCulled=false; snow.visible=false; scene.add(snow);
  let snowFade=0;
  function tickSnow(dt){
    snowFade+=((state.snow?1:0)-snowFade)*Math.min(1,dt*2.5);
    snow.material.opacity=snowFade*0.92;
    snow.visible=snowFade>0.02;
    if(!snow.visible)return;
    const [px,pz]=getPlayer();
    const arr=sGeo.attributes.position.array;
    for(let i=0;i<SN;i++){
      sPh[i]+=dt*2;
      arr[i*3+1]-=sSpd[i]*dt;
      arr[i*3]+=Math.sin(sPh[i])*dt*0.6;
      if(arr[i*3+1]<0){arr[i*3+1]=S_TOP;arr[i*3]=px+(Math.random()*2-1)*S_BOX;arr[i*3+2]=pz+(Math.random()*2-1)*S_BOX;}
      if(Math.abs(arr[i*3]-px)>S_BOX)arr[i*3]=px+(Math.random()*2-1)*S_BOX;
      if(Math.abs(arr[i*3+2]-pz)>S_BOX)arr[i*3+2]=pz+(Math.random()*2-1)*S_BOX;
    }
    sGeo.attributes.position.needsUpdate=true;
  }

  // ---- 起雾：FogExp2 动态换入换出 + 贴地漂移雾层 ----
  const GN=isTouch?10:16;
  const groundFog=[];
  for(let i=0;i<GN;i++){
    const m=new THREE.Mesh(
      new THREE.PlaneGeometry(60,60),
      new THREE.MeshBasicMaterial({color:0xdfe8ee,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide})
    );
    m.rotation.x=-Math.PI/2;
    m.position.set((Math.random()*2-1)*40,0.35+Math.random()*0.8,(Math.random()*2-1)*40);
    m.userData.spd=0.3+Math.random()*0.5;
    m.userData.ph=Math.random()*Math.PI*2;
    m.visible=false; scene.add(m); groundFog.push(m);
  }
  let fogOnNow=false;
  function tickFog(dt){
    fogD=fogFactor(state.fog,fogD,dt);
    fogOnNow=fogD>0.001;
    if(fogOnNow){
      if(!(scene.fog&&scene.fog.isFogExp2)){
        origFog=scene.fog;
        scene.fog=new THREE.FogExp2(0xcfe4ea,fogD);
      }else scene.fog.density=fogD;
    }else if(origFog&&scene.fog&&scene.fog.isFogExp2){
      scene.fog=origFog; origFog=null;
    }
    const op=Math.min(0.28,fogD*10);
    for(const m of groundFog){
      m.visible=op>0.01;
      m.material.opacity=op;
      m.userData.ph+=dt*m.userData.spd;
      m.position.x+=Math.cos(m.userData.ph)*dt*0.8;
      m.position.z+=Math.sin(m.userData.ph*0.7)*dt*0.8;
    }
  }

  // ---- 雷暴：随机闪电（hemi 脉冲）+ 延迟雷声（WebAudio 合成） ----
  const bolt=new THREE.AmbientLight(0xffffff,0); scene.add(bolt);
  let audioCtx=null;
  function thunder(delay){
    try{
      if(!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)();
      const t0=audioCtx.currentTime+delay;
      const buf=audioCtx.createBuffer(1,audioCtx.sampleRate*1.6,audioCtx.sampleRate);
      const d=buf.getChannelData(0);
      for(let i=0;i<d.length;i++){
        const env=Math.pow(1-i/d.length,2.2);
        d[i]=(Math.random()*2-1)*env*(0.55+0.45*Math.sin(i/900));
      }
      const src=audioCtx.createBufferSource(); src.buffer=buf;
      const lp=audioCtx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=220;
      const g=audioCtx.createGain(); g.gain.value=0.5;
      src.connect(lp); lp.connect(g); g.connect(audioCtx.destination);
      src.start(t0);
    }catch(e){/* 沙箱无声不报错 */}
  }
  function tickStorm(dt){
    if(!state.storm){bolt.intensity*=Math.max(0,1-dt*6);return;}
    stormT+=dt;
    if(stormT>=nextBolt){
      stormT=0; nextBolt=lightningGap(0.7);
      boltFlash=0.28; // 闪光持续
      thunder(0.4+Math.random()*1.6); // 延迟雷声
    }
    if(boltFlash>0){
      boltFlash-=dt;
      bolt.intensity=boltFlash>0?2.6*(boltFlash/0.28):0;
      if(hemi)hemi.intensity=Math.min(4.2,2.0+bolt.intensity*0.8); // 全屏泛光
    }else if(hemi)hemi.intensity=Math.max(0.35,Math.min(2.0,hemi.intensity-dt*3));
  }

  // ---- 流星雨：夜空随机划过，短生命拖尾粒子 ----
  const MN=isTouch?3:6;
  const meteors=[];
  for(let i=0;i<MN;i++){
    const n=14;
    const g=new THREE.BufferGeometry();
    const p=new Float32Array(n*3);
    g.setAttribute('position',new THREE.BufferAttribute(p,3));
    const m=new THREE.Points(g,new THREE.PointsMaterial({color:0xfff4d8,size:.5,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));
    m.frustumCulled=false; m.visible=false; scene.add(m);
    meteors.push({mesh:m,life:0,vel:new THREE.Vector3(),head:0});
  }
  function spawnMeteor(){
    const me=meteors.find(m=>m.life<=0); if(!me)return;
    const [px,pz]=getPlayer();
    const sx=px+(Math.random()*2-1)*70, sz=pz+(Math.random()*2-1)*70;
    const sy=55+Math.random()*25;
    me.life=1.1+Math.random()*0.8;
    me.vel.set(-14-Math.random()*10,-9-Math.random()*5,-6+Math.random()*12);
    const arr=me.mesh.geometry.attributes.position.array;
    for(let i=0;i<arr.length;i+=3){arr[i]=sx;arr[i+1]=sy;arr[i+2]=sz;}
    me.mesh.geometry.attributes.position.needsUpdate=true;
    me.mesh.visible=true;
  }
  function tickMeteor(dt){
    if(state.meteor){
      meteorT+=dt;
      if(meteorT>=nextMeteor){meteorT=0;nextMeteor=1.2+Math.random()*2.5;spawnMeteor();}
    }
    for(const me of meteors){
      if(me.life<=0){me.mesh.visible=false;continue;}
      me.life-=dt;
      me.mesh.material.opacity=Math.min(0.95,me.life);
      const arr=me.mesh.geometry.attributes.position.array;
      const n=arr.length/3;
      // 头部前进，其余点依次跟随形成拖尾
      for(let i=0;i<n;i++){
        const k=i/n;
        arr[i*3]+=me.vel.x*dt*(1-k*0.85);
        arr[i*3+1]+=me.vel.y*dt*(1-k*0.85);
        arr[i*3+2]+=me.vel.z*dt*(1-k*0.85);
      }
      me.mesh.geometry.attributes.position.needsUpdate=true;
      if(me.life<=0)me.mesh.visible=false;
    }
  }

  // ---- 区域氛围粒子：密林落叶 + 岩场浮尘（常驻，按玩家距离淡入淡出；沙盒地图自动关闭） ----
  // 沙盒探测：index.html 沙盒模式会挂 window.__sbSaveNow/__sbTouch，联机岛屿世界没有——沙盒地图没有密林/岩场坐标，粒子全关
  const inSandbox=()=>typeof window!=='undefined'&&!!(window.__sbSaveNow||window.__sbTouch);
  const LN=isTouch?18:36, L_TOP=7.5;
  const lGeo=new THREE.BufferGeometry();
  const lPos=new Float32Array(LN*3), lPh=new Float32Array(LN), lSpd=new Float32Array(LN);
  for(let i=0;i<LN;i++){
    lPos[i*3]=-10-Math.random()*28; lPos[i*3+1]=Math.random()*L_TOP; lPos[i*3+2]=-10-Math.random()*28;
    lPh[i]=Math.random()*Math.PI*2; lSpd[i]=0.45+Math.random()*0.5;
  }
  lGeo.setAttribute('position',new THREE.BufferAttribute(lPos,3));
  const leaves=new THREE.Points(lGeo,new THREE.PointsMaterial({color:0x8fae5a,size:.22,transparent:true,opacity:0,depthWrite:false}));
  leaves.frustumCulled=false; leaves.visible=false; scene.add(leaves);
  let leafFade=0;
  function tickLeaves(dt){
    const reg=inSandbox()?null:regionAt(getPlayer()[0],getPlayer()[1]);
    leafFade+=((reg&&reg.id==='forest'?reg.fade:0)-leafFade)*Math.min(1,dt*1.6);
    leaves.material.opacity=leafFade*0.62;
    leaves.visible=leafFade>0.02;
    if(!leaves.visible)return;
    const arr=lGeo.attributes.position.array;
    for(let i=0;i<LN;i++){
      lPh[i]+=dt*1.6;
      arr[i*3+1]-=lSpd[i]*dt;
      arr[i*3]+=Math.sin(lPh[i])*dt*0.5;
      if(arr[i*3+1]<0.35){ // 落到近地面即回树冠层，避免穿地
        arr[i*3+1]=L_TOP;
        arr[i*3]=-10-Math.random()*28; arr[i*3+2]=-10-Math.random()*28;
      }
      if(arr[i*3]>-10||arr[i*3]<-38)arr[i*3]=-10-Math.random()*28; // 摆动漂出林区就回笼，落叶不出林
      if(arr[i*3+2]>-10||arr[i*3+2]<-38)arr[i*3+2]=-10-Math.random()*28;
    }
    lGeo.attributes.position.needsUpdate=true;
  }
  const DN=isTouch?12:24, D_TOP=4;
  const dGeo=new THREE.BufferGeometry();
  const dPos=new Float32Array(DN*3), dPh=new Float32Array(DN), dSpd=new Float32Array(DN);
  for(let i=0;i<DN;i++){
    dPos[i*3]=24+(Math.random()*2-1)*11; dPos[i*3+1]=0.4+Math.random()*(D_TOP-0.4); dPos[i*3+2]=-24+(Math.random()*2-1)*11;
    dPh[i]=Math.random()*Math.PI*2; dSpd[i]=0.1+Math.random()*0.15;
  }
  dGeo.setAttribute('position',new THREE.BufferAttribute(dPos,3));
  const dust=new THREE.Points(dGeo,new THREE.PointsMaterial({color:0xd9c9a2,size:.09,transparent:true,opacity:0,depthWrite:false}));
  dust.frustumCulled=false; dust.visible=false; scene.add(dust);
  let dustFade=0;
  function tickDust(dt){
    const reg=inSandbox()?null:regionAt(getPlayer()[0],getPlayer()[1]);
    dustFade+=((reg&&reg.id==='rock'?reg.fade:0)-dustFade)*Math.min(1,dt*1.6);
    dust.material.opacity=dustFade*0.38;
    dust.visible=dustFade>0.02;
    if(!dust.visible)return;
    const arr=dGeo.attributes.position.array;
    for(let i=0;i<DN;i++){
      dPh[i]+=dt*0.9;
      arr[i*3+1]+=dSpd[i]*dt;
      arr[i*3]+=Math.sin(dPh[i])*dt*0.3;
      arr[i*3+2]+=Math.cos(dPh[i]*0.7)*dt*0.3;
      if(arr[i*3+1]>D_TOP){ // 飘过顶后回地面附近，模拟持续扬尘
        arr[i*3+1]=0.4;
        arr[i*3]=24+(Math.random()*2-1)*11; arr[i*3+2]=-24+(Math.random()*2-1)*11;
      }
      if(Math.abs(arr[i*3]-24)>11)arr[i*3]=24+(Math.random()*2-1)*11; // 漂出岩场就回笼
      if(Math.abs(arr[i*3+2]+24)>11)arr[i*3+2]=-24+(Math.random()*2-1)*11;
    }
    dGeo.attributes.position.needsUpdate=true;
  }
  function tickAmbient(dt){ tickLeaves(dt); tickDust(dt); tickSmoke(dt); }

  // ---- 村庄炊烟：三座房烟囱常驻轻烟（出生村地标氛围，全岛可见；沙盒地图无村庄自动关闭） ----
  const SMK_N=isTouch?15:30, SMOKE_BOT=2.2, SMOKE_TOP=6.5;
  const smkGeo=new THREE.BufferGeometry();
  const smkPos=new Float32Array(SMK_N*3), smkPh=new Float32Array(SMK_N), smkSpd=new Float32Array(SMK_N);
  for(let i=0;i<SMK_N;i++){
    const ch=chimneyAt(i);
    smkPos[i*3]=ch.x; smkPos[i*3+1]=SMOKE_BOT+Math.random()*(SMOKE_TOP-SMOKE_BOT); smkPos[i*3+2]=ch.z;
    smkPh[i]=Math.random()*Math.PI*2; smkSpd[i]=0.35+Math.random()*0.3;
  }
  smkGeo.setAttribute('position',new THREE.BufferAttribute(smkPos,3));
  const smoke=new THREE.Points(smkGeo,new THREE.PointsMaterial({color:0xcfd4d6,size:.3,transparent:true,opacity:0,depthWrite:false}));
  smoke.frustumCulled=false; smoke.visible=false; scene.add(smoke);
  function tickSmoke(dt){
    smoke.material.opacity=inSandbox()?0:0.3; // 地标氛围常驻，不按距离淡入淡出
    smoke.visible=smoke.material.opacity>0.02;
    if(!smoke.visible)return;
    const arr=smkGeo.attributes.position.array;
    for(let i=0;i<SMK_N;i++){
      const ch=chimneyAt(i);
      smkPh[i]+=dt*1.1;
      arr[i*3+1]+=smkSpd[i]*dt;
      const h=arr[i*3+1]-SMOKE_BOT; // 越高摆幅越大，模拟烟柱飘散
      arr[i*3]=ch.x+Math.sin(smkPh[i])*0.35*h/(SMOKE_TOP-SMOKE_BOT);
      arr[i*3+2]=ch.z+Math.cos(smkPh[i]*0.8)*0.3*h/(SMOKE_TOP-SMOKE_BOT);
      if(arr[i*3+1]>SMOKE_TOP)arr[i*3+1]=SMOKE_BOT; // 飘散到顶回烟囱口，循环往复
    }
    smkGeo.attributes.position.needsUpdate=true;
  }

  // ---- 高空积云：远景层次（扁平积云缓慢漂移，全岛可见；沙盒地图自动关闭） ----
  const CLD_N=isTouch?4:7, CLOUD_Y=19, CLOUD_RANGE=90;
  const clouds=[];
  for(let i=0;i<CLD_N;i++){
    const g=new THREE.Group();
    const n=1+Math.floor(Math.random()*3); // 每朵云1~3片扁平面片拼合
    for(let k=0;k<n;k++){
      const m=new THREE.Mesh(
        new THREE.PlaneGeometry(8+Math.random()*10,5+Math.random()*6),
        new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.5,depthWrite:false,side:THREE.DoubleSide})
      );
      m.rotation.x=-Math.PI/2;
      m.position.set((Math.random()-0.5)*8,0,(Math.random()-0.5)*6);
      g.add(m);
    }
    g.position.set((Math.random()*2-1)*CLOUD_RANGE,CLOUD_Y+Math.random()*4,(Math.random()*2-1)*CLOUD_RANGE);
    g.userData.spd=0.5+Math.random()*0.4; // 缓慢东移，远慢于玩法节奏
    scene.add(g); clouds.push(g);
  }
  // 云影：贴地软阴影跟随云的水平位置，地面光线随云移动产生层次
  const cloudShadows=[];
  for(const g of clouds){
    const s=new THREE.Mesh(
      new THREE.PlaneGeometry(16,10),
      new THREE.MeshBasicMaterial({color:0x223322,transparent:true,opacity:0.12,depthWrite:false,side:THREE.DoubleSide})
    );
    s.rotation.x=-Math.PI/2;
    s.position.set(g.position.x,cloudShadowY(g.position.x,g.position.z),g.position.z);
    scene.add(s); cloudShadows.push(s);
  }
  function tickClouds(dt){
    const off=inSandbox();
    for(let i=0;i<clouds.length;i++){
      const g=clouds[i], s=cloudShadows[i];
      g.visible=!off; s.visible=!off;
      if(off)continue;
      g.position.x=cloudWrap(g.position.x+g.userData.spd*dt,CLOUD_RANGE);
      s.position.x=g.position.x; s.position.z=g.position.z;
      s.position.y=cloudShadowY(s.position.x,s.position.z); // 贴地跟随地形起伏，避免坡地穿插/悬空
    }
  }

  // ---- 按钮 ----
  if(typeof document!=='undefined'&&!document.getElementById('wpBtns')){
    const box=document.createElement('div');
    box.id='wpBtns';
    box.style.cssText='position:fixed;left:12px;top:190px;z-index:2;display:flex;flex-direction:column;gap:6px';
    const mk=(txt,fn)=>{const b=document.createElement('button');b.textContent=txt;b.style.cssText='font-size:12px;font-weight:800;padding:6px 9px;border-radius:10px;border:2px solid #e3ecdf;background:#f4faf0e8;color:#40536a;cursor:pointer';b.addEventListener('click',fn);box.appendChild(b);return b;};
    const bSnow=mk('❄️雪:关',()=>{state=weatherRules(state,{type:'toggle',key:'snow'});bSnow.textContent='❄️雪:'+(state.snow?'开':'关');});
    const bFog=mk('🌫雾:关',()=>{state=weatherRules(state,{type:'toggle',key:'fog'});bFog.textContent='🌫雾:'+(state.fog?'开':'关');});
    const bStorm=mk('⛈雷暴:关',()=>{state=weatherRules(state,{type:'toggle',key:'storm'});bStorm.textContent='⛈雷暴:'+(state.storm?'开':'关');onRain(state.rain);if(state.storm)toast('雷暴开启：自动带雨，小心闪电');});
    const bMeteor=mk('☄️流星:关',()=>{state=weatherRules(state,{type:'toggle',key:'meteor'});bMeteor.textContent='☄️流星:'+(state.meteor?'开':'关');});
    document.body.appendChild(box);
  }

  function tick(dt){
    tickSnow(dt);
    tickFog(dt);
    tickStorm(dt);
    tickMeteor(dt);
    tickAmbient(dt);
    tickClouds(dt);
  }
  function setWeather(name){
    const map={snow:'snow',fog:'fog',storm:'storm',meteor:'meteor'};
    if(map[name]){
      state=weatherRules(state,{type:'toggle',key:map[name]});
      if(map[name]==='storm')onRain(state.rain); // 雷暴联动雨同步给 quick-fun
      return true;
    }
    return false;
  }
  return {tick,setWeather,getWeather:()=>({...state}),fogD:()=>fogD};
}
