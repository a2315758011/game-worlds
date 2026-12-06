// 快乐包第1批（quick-fun）：昼夜循环+星空 / 小地图 / F2截图 / 行走跳跃 / 下雨
// 接线：import('./dlc/quick-fun.js') → initQuickFun({THREE,scene,sun,skyMat,hemi,renderer,camera,toast,getPlayer,getYaw,isTouch})
// 纯逻辑（sunState/jumpStep）导出供回归测试；DOM与渲染仅在浏览器初始化。
// 约束：不改战斗/存档/联机链路；粒子预算手机端自动减量。

// ---------- 纯逻辑：太阳状态（phase 0..1，0=日出） ----------
const DAY_TOP=[0.31,0.557,0.796], DAY_HOR=[0.847,0.925,0.937];
const NIGHT_TOP=[0.043,0.082,0.19], NIGHT_HOR=[0.063,0.11,0.20];
const DUSK_TOP=[0.36,0.32,0.50], DUSK_HOR=[0.95,0.64,0.36];
const DAY_SUN=[1.0,0.949,0.812], DUSK_SUN=[1.0,0.62,0.36], NIGHT_SUN=[0.55,0.62,0.78];
function mix3(a,b,t){return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];}
export function sunState(phase){
  const a=phase*Math.PI*2, el=Math.sin(a);
  const day=Math.max(0,Math.min(1,el*2.2));
  const dusk=Math.max(0,1-Math.abs(el)*3.2)*(0.35+0.65*day);
  const top=mix3(mix3(NIGHT_TOP,DAY_TOP,day),DUSK_TOP,dusk*0.55);
  const hor=mix3(mix3(NIGHT_HOR,DAY_HOR,day),DUSK_HOR,dusk*0.75);
  const sunC=mix3(mix3(NIGHT_SUN,DAY_SUN,day),DUSK_SUN,dusk*0.8);
  const dir=[Math.cos(a),Math.max(el,-0.25),0.28];
  const len=Math.hypot(dir[0],dir[1],dir[2])||1;
  return {dir:[dir[0]/len,dir[1]/len,dir[2]/len],sunColor:sunC,topColor:top,horizonColor:hor,
    hemi:0.35+1.65*day, sunI:0.35+2.1*day, night:1-day};
}

// ---------- 纯逻辑：行走跳跃（空格起跳，空中不二段） ----------
export function jumpStep(jy,jv,space,dt){
  if(jy<=0&&jv<=0&&space)jv=6.8;
  jy+=jv*dt; jv-=19*dt;
  if(jy<=0){jy=0;jv=0;}
  return [jy,jv];
}

// ---------- 浏览器初始化 ----------
export function initQuickFun(ctx){
  const {THREE,scene,sun,skyMat,hemi,renderer,camera,toast}=ctx;
  const isTouch=!!ctx.isTouch;
  const getPlayer=ctx.getPlayer||(()=>[0,0]);
  const getYaw=ctx.getYaw||(()=>0);

  // ---- 昼夜循环：4分钟一天，可开关；星空随夜色浮现 ----
  const CYCLE=240;
  let dayOn=true, phase=0.18; // 从上午开始
  const starN=isTouch?420:760;
  const sGeo=new THREE.BufferGeometry();
  const sPos=new Float32Array(starN*3);
  for(let i=0;i<starN;i++){
    const th=Math.random()*Math.PI*2, ph=Math.acos(Math.random()*0.92); // 偏上半球
    const r=355;
    sPos[i*3]=r*Math.sin(ph)*Math.cos(th); sPos[i*3+1]=r*Math.cos(ph)+8; sPos[i*3+2]=r*Math.sin(ph)*Math.sin(th);
  }
  sGeo.setAttribute('position',new THREE.BufferAttribute(sPos,3));
  const stars=new THREE.Points(sGeo,new THREE.PointsMaterial({color:0xdfe8ff,size:1.6,sizeAttenuation:false,transparent:true,opacity:0,depthWrite:false}));
  stars.frustumCulled=false; scene.add(stars);
  const cT=new THREE.Color(), cH=new THREE.Color(), cS=new THREE.Color();
  function tickDay(dt){
    if(dayOn)phase=(phase+dt/CYCLE)%1;
    const st=sunState(phase);
    sun.position.set(st.dir[0]*30,st.dir[1]*30,st.dir[2]*30);
    sun.intensity=st.sunI;
    skyMat.uniforms.sunDir.value.set(st.dir[0],st.dir[1],st.dir[2]);
    cT.setRGB(st.topColor[0],st.topColor[1],st.topColor[2]);
    cH.setRGB(st.horizonColor[0],st.horizonColor[1],st.horizonColor[2]);
    cS.setRGB(st.sunColor[0],st.sunColor[1],st.sunColor[2]);
    skyMat.uniforms.topColor.value.copy(cT);
    skyMat.uniforms.horizonColor.value.copy(cH);
    skyMat.uniforms.sunColor.value.copy(cS);
    if(hemi)hemi.intensity=st.hemi;
    stars.material.opacity=Math.min(0.95,st.night*1.15-0.1);
  }

  // ---- 下雨：跟随玩家的雨柱，落地即回顶 ----
  const RN=isTouch?420:900, R_BOX=26, R_TOP=22;
  const rGeo=new THREE.BufferGeometry();
  const rPos=new Float32Array(RN*3), rSpd=new Float32Array(RN);
  for(let i=0;i<RN;i++){
    rPos[i*3]=(Math.random()*2-1)*R_BOX; rPos[i*3+1]=Math.random()*R_TOP; rPos[i*3+2]=(Math.random()*2-1)*R_BOX;
    rSpd[i]=14+Math.random()*10;
  }
  rGeo.setAttribute('position',new THREE.BufferAttribute(rPos,3));
  const rain=new THREE.Points(rGeo,new THREE.PointsMaterial({color:0x9fc8e8,size:.09,transparent:true,opacity:0,depthWrite:false}));
  rain.frustumCulled=false; rain.visible=false; scene.add(rain);
  let rainOn=false, rainFade=0;
  function tickRain(dt){
    rainFade+=((rainOn?1:0)-rainFade)*Math.min(1,dt*3);
    rain.material.opacity=rainFade*0.75;
    rain.visible=rainFade>0.02;
    if(!rain.visible)return;
    const [px,pz]=getPlayer();
    const arr=rGeo.attributes.position.array;
    for(let i=0;i<RN;i++){
      arr[i*3+1]-=rSpd[i]*dt;
      if(arr[i*3+1]<0){arr[i*3+1]=R_TOP;arr[i*3]=px+(Math.random()*2-1)*R_BOX;arr[i*3+2]=pz+(Math.random()*2-1)*R_BOX;}
    }
    // 雨柱整体跟随玩家（超出范围的雨滴重新分配）
    for(let i=0;i<RN;i++){
      if(Math.abs(arr[i*3]-px)>R_BOX)arr[i*3]=px+(Math.random()*2-1)*R_BOX;
      if(Math.abs(arr[i*3+2]-pz)>R_BOX)arr[i*3+2]=pz+(Math.random()*2-1)*R_BOX;
    }
    rGeo.attributes.position.needsUpdate=true;
  }

  // ---- 小地图：上北下南，中心玩家，白点出生点 ----
  let mmCtx=null, mmCanvas=null;
  if(typeof document!=='undefined'){
    mmCanvas=document.createElement('canvas');
    mmCanvas.id='qfMinimap'; mmCanvas.width=116; mmCanvas.height=116;
    mmCanvas.style.cssText='position:fixed;right:12px;top:64px;z-index:2;width:116px;height:116px;border-radius:50%;border:2px solid #ffffffcc;box-shadow:0 4px 12px #466b7345;background:#e8f2f0cc;backdrop-filter:blur(4px)';
    document.body.appendChild(mmCanvas);
    mmCtx=mmCanvas.getContext('2d');
  }
  const MM_R=54, MM_SCALE=54/60; // 显示半径60米
  function tickMap(){
    if(!mmCtx)return;
    const c=mmCtx, w=116, cx=w/2, cy=w/2;
    c.clearRect(0,0,w,w);
    c.save(); c.beginPath(); c.arc(cx,cy,MM_R,0,Math.PI*2); c.clip();
    c.fillStyle='#dcebe2'; c.fillRect(0,0,w,w);
    const [px,pz]=getPlayer(), yaw=getYaw();
    const rot=-yaw; // 地图随朝向旋转：前进方向恒朝上
    const toMM=(x,z)=>{const dx=(x-px)*MM_SCALE,dz=(z-pz)*MM_SCALE;
      return [cx+dx*Math.cos(rot)-dz*Math.sin(rot), cy+dz*Math.cos(rot)+dx*Math.sin(rot)];};
    // 出生点
    const [sx,sy]=toMM(0,0);
    c.fillStyle='#ffffff'; c.beginPath(); c.arc(sx,sy,3.4,0,Math.PI*2); c.fill();
    c.strokeStyle='#8aa39a'; c.stroke();
    // 玩家箭头（恒指上方）
    c.fillStyle='#3f9d5c'; c.beginPath();
    c.moveTo(cx,cy-6); c.lineTo(cx-4.4,cy+4.6); c.lineTo(cx+4.4,cy+4.6); c.closePath(); c.fill();
    c.restore();
    // 外圈与北针
    c.strokeStyle='#ffffff'; c.lineWidth=2; c.beginPath(); c.arc(cx,cy,MM_R,0,Math.PI*2); c.stroke();
    c.fillStyle='#40536a'; c.font='bold 11px sans-serif'; c.textAlign='center';
    c.save(); c.translate(cx,cy-MM_R+9); c.rotate(rot); c.fillText('N',0,0); c.restore();
  }

  // ---- 截图：F2 隐藏界面 → 渲染一帧 → 下载PNG ----
  function shot(){
    document.body.classList.add('qf-hide-ui');
    try{
      renderer.render(scene,camera);
      const url=renderer.domElement.toDataURL('image/png');
      const a=document.createElement('a');
      a.href=url; a.download='3dtest-'+Date.now()+'.png'; a.click();
      toast('📸 截图已保存');
      if(ctx.onShot)ctx.onShot(); // 任务包：截图计数
    }catch(e){ toast('截图失败：'+(e&&e.message||e)); }
    finally{ document.body.classList.remove('qf-hide-ui'); }
  }
  addEventListener('keydown',e=>{
    if(e.code==='F2'){e.preventDefault();shot();}
  });

  // ---- 控制按钮 ----
  let btns=null, bRainEl=null;
  if(typeof document!=='undefined'){
    const box=document.createElement('div');
    box.id='qfBtns';
    box.style.cssText='position:fixed;left:12px;top:136px;z-index:2;display:flex;flex-direction:column;gap:6px';
    const mk=(txt,fn)=>{const b=document.createElement('button');b.textContent=txt;b.style.cssText='font-size:12px;font-weight:800;padding:6px 9px;border-radius:10px;border:2px solid #e3ecdf;background:#f4faf0e8;color:#40536a;cursor:pointer';b.addEventListener('click',fn);box.appendChild(b);return b;};
    const bDay=mk('🌤昼夜:开',()=>{dayOn=!dayOn;bDay.textContent='🌤昼夜:'+(dayOn?'开':'关');toast(dayOn?'昼夜循环开启，4分钟一天':'时间已暂停');});
    const bRain=mk('🌧雨:关',()=>{rainOn=!rainOn;bRain.textContent='🌧雨:'+(rainOn?'开':'关');});
    bRainEl=bRain;
    const bShot=mk('📸截图(F2)',shot);
    document.body.appendChild(box);
    btns=box;
  }
  // 截图隐藏界面的样式
  if(typeof document!=='undefined'&&!document.getElementById('qfStyle')){
    const st=document.createElement('style'); st.id='qfStyle';
    st.textContent='body.qf-hide-ui #hotbar,body.qf-hide-ui #helpBtn,body.qf-hide-ui #bagBtn,body.qf-hide-ui #panel,body.qf-hide-ui #peerBox,body.qf-hide-ui #qfMinimap,body.qf-hide-ui #qfBtns,body.qf-hide-ui #qfToolBtn,body.qf-hide-ui #qfToolDrawer{display:none!important}';
    document.head.appendChild(st);
  }

  // ---- 工具箱抽屉：各功能包的固定界面统一收纳进可滚动抽屉，默认收起，避免左列叠罗汉（手机尤其） ----
  const TOOL_IDS=['qfBtns','questBox','ecoBtns','spPanel','wpBtns','storyBox','shareBtns'];
  let toolsOpen=false;
  try{ toolsOpen=localStorage.getItem('qf-tools-open')==='1'; }catch(e){}
  function applyTools(){
    const tb=document.getElementById('qfToolBtn'); if(!tb)return;
    tb.textContent=toolsOpen?'🧰 收起':'🧰 工具';
    let drawer=document.getElementById('qfToolDrawer');
    if(!drawer){
      drawer=document.createElement('div');
      drawer.id='qfToolDrawer';
      drawer.style.cssText='position:fixed;right:12px;top:232px;z-index:3;display:none;flex-direction:column;gap:8px;max-height:calc(100vh - 250px);overflow-y:auto;padding:4px';
      document.body.appendChild(drawer);
    }
    drawer.style.display=toolsOpen?'flex':'none';
    TOOL_IDS.map(id=>document.getElementById(id)).forEach(el=>{
      if(!el||el.parentElement===drawer)return;
      el.style.position='static'; el.style.left=''; el.style.right=''; el.style.top='';
      drawer.appendChild(el); // 搬进抽屉，事件监听保留
    });
    try{ localStorage.setItem('qf-tools-open',toolsOpen?'1':'0'); }catch(e){}
  }
  if(typeof document!=='undefined'&&!document.getElementById('qfToolBtn')){
    const tb=document.createElement('button');
    tb.id='qfToolBtn';
    tb.style.cssText='position:fixed;right:12px;top:192px;z-index:3;font-size:12px;font-weight:800;padding:7px 11px;border-radius:12px;border:2px solid #e3ecdf;background:#f4faf0e8;color:#40536a;cursor:pointer;box-shadow:0 4px 12px #466b7345';
    tb.addEventListener('click',()=>{toolsOpen=!toolsOpen;applyTools();});
    document.body.appendChild(tb);
    if(typeof MutationObserver!=='undefined'){
      new MutationObserver(()=>applyTools()).observe(document.body,{childList:true});
    }
    applyTools();
  }

  function tick(dt){
    tickDay(dt);
    tickRain(dt);
    tickMap();
  }
  return {tick, shot, setDay:v=>{dayOn=!!v;}, setRain:v=>{rainOn=!!v;if(bRainEl)bRainEl.textContent='🌧雨:'+(rainOn?'开':'关');}, sunState:()=>sunState(phase)};
}
