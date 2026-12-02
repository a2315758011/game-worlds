// GW 环境氛围特效（游戏2 娱乐大厅定位）
// 接线：import('./dlc/ambience.js') → initAmbience({THREE, scene, isTouch})
//   ambience.setDance(true/false) —— 2楼歌舞厅有人时开启彩屑
// 自持 rAF，主循环无需调用 tick。粒子预算：萤火虫1次绘制 + 彩屑1次绘制，手机端自动减量。

export function initAmbience(ctx){
  const { THREE, scene } = ctx;
  const isTouch = !!ctx.isTouch;

  // ---------- 萤火虫：全岛缓慢漂浮 + 呼吸闪烁 ----------
  const COUNT = isTouch ? 36 : 60;
  const fireflyGeo = new THREE.BufferGeometry();
  const fPos = new Float32Array(COUNT*3), fSeed = new Float32Array(COUNT*2);
  for(let i=0;i<COUNT;i++){
    fPos[i*3] = (Math.random()*2-1)*40;
    fPos[i*3+1] = .8+Math.random()*3.2;
    fPos[i*3+2] = (Math.random()*2-1)*40;
    fSeed[i*2] = Math.random()*Math.PI*2;   // 相位
    fSeed[i*2+1] = .4+Math.random()*.8;     // 漂移速度
  }
  fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fPos,3));
  const fireflyMat = new THREE.PointsMaterial({ color:0xffe9a0, size:.14, transparent:true, opacity:.9, blending:THREE.AdditiveBlending, depthWrite:false });
  const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // ---------- 舞池彩屑：2楼有人时从舞池升起（坐标对应 castle.js F2=24.2, 中心(0,-2)） ----------
  const S_COUNT = isTouch ? 40 : 80;
  const sGeo = new THREE.BufferGeometry();
  const sPos = new Float32Array(S_COUNT*3), sVel = new Float32Array(S_COUNT*3), sLife = new Float32Array(S_COUNT);
  sPos.fill(9999);
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos,3));
  const sColors = new Float32Array(S_COUNT*3);
  sGeo.setAttribute('color', new THREE.BufferAttribute(sColors,3));
  const sparkleMat = new THREE.PointsMaterial({ size:.16, vertexColors:true, transparent:true, opacity:.95, blending:THREE.AdditiveBlending, depthWrite:false });
  const sparkles = new THREE.Points(sGeo, sparkleMat);
  sparkles.frustumCulled = false;
  scene.add(sparkles);
  const PALETTE=[[1,.62,.77],[.66,.72,1],[.62,1,.78],[1,.85,.5],[.8,.62,1]];
  let sCursor=0, danceOn=false, emitAcc=0;

  function emitSparkle(){
    const i=sCursor; sCursor=(sCursor+1)%S_COUNT;
    const a=Math.random()*Math.PI*2, r=Math.random()*2.6;
    sPos[i*3]=Math.cos(a)*r; sPos[i*3+1]=24.3+Math.random()*.4; sPos[i*3+2]=-2+Math.sin(a)*r;
    sVel[i*3]=(Math.random()-.5)*.5; sVel[i*3+1]=.9+Math.random()*.9; sVel[i*3+2]=(Math.random()-.5)*.5;
    sLife[i]=1.6+Math.random()*.8;
    const c=PALETTE[(Math.random()*PALETTE.length)|0];
    sColors[i*3]=c[0]; sColors[i*3+1]=c[1]; sColors[i*3+2]=c[2];
  }

  let lastT = (typeof performance!=='undefined'?performance.now():Date.now());
  function tick(now){
    const dt = Math.min((now-lastT)/1000,.1); lastT=now;
    const t = now/1000;
    const arr = fireflyGeo.attributes.position.array;
    for(let i=0;i<COUNT;i++){
      const ph=fSeed[i*2], sp=fSeed[i*2+1];
      arr[i*3]   += Math.cos(t*.5+ph)*sp*dt;
      arr[i*3+1] += Math.sin(t*.8+ph)*.35*dt;
      arr[i*3+2] += Math.sin(t*.5+ph)*sp*dt;
      const x=arr[i*3], z=arr[i*3+2];
      if(x>42)arr[i*3]=-42; if(x<-42)arr[i*3]=42;
      if(z>42)arr[i*3+2]=-42; if(z<-42)arr[i*3+2]=42;
    }
    fireflyGeo.attributes.position.needsUpdate=true;
    fireflyMat.opacity = .55+.35*Math.sin(t*1.7);
    if(danceOn){
      emitAcc+=dt*18;
      while(emitAcc>=1){ emitAcc--; emitSparkle(); }
    }
    for(let i=0;i<S_COUNT;i++){
      if(sLife[i]<=0) continue;
      sLife[i]-=dt;
      sPos[i*3]+=sVel[i*3]*dt; sPos[i*3+1]+=sVel[i*3+1]*dt; sPos[i*3+2]+=sVel[i*3+2]*dt;
      sVel[i*3+1]-=dt*.25;
      if(sLife[i]<=0) sPos[i*3+1]=9999;
    }
    sGeo.attributes.position.needsUpdate=true;
    sGeo.attributes.color.needsUpdate=true;
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  return { setDance:v=>{danceOn=!!v;} };
}
