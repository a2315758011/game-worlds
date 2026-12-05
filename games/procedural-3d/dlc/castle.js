// 浮空粉彩城堡：三层社交场地（1F 宴会厅 / 2F 歌舞厅 / 3F 小包间）
// 楼层交通：中央螺旋楼梯 + 层间传送阵；2F 自动音乐与变色舞池，站上舞池自动跳舞
// 由 index.html 的 ensureCastle() 注入 ctx，模块内部幂等构建
export function initCastle(ctx){
  const {THREE,scene,toast,flash,getEmotes,getPlayer,setPlayer,getCF,setCF}=ctx;

  const CX=0, CZ=-2;             // 城堡中心（世界坐标）
  const F1=20, F2=24.2, F3=28.4; // 三层行走高度
  const FLOORS=[0,F1,F2,F3];
  const RISE=8.4, TURN=4*Math.PI;// 楼梯总升高 / 总转角（2 圈）
  const R_IN=2.5, R_OUT=7.6;     // 楼层环内/外半径
  const R_SPIRAL=2.45;           // 螺旋楼梯区半径
  const C_PINK=0xffc8dc, C_CREAM=0xfff1dd, C_LAV=0xe3d9f7, C_MINT=0xc9f2e2;

  const mat=(c,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.85},o||{}));
  const root=new THREE.Group(); scene.add(root);
  const spinners=[], bobbers=[], drifters=[], danceTiles=[];
  let onStair=false, fellToast=false;

  function add(geo,m,x,y,z,cast){
    const me=new THREE.Mesh(geo,m); me.position.set(x,y,z);
    if(cast)me.castShadow=true;
    root.add(me); return me;
  }

  // ---------- 三层圆盘楼层（中心留洞给螺旋楼梯） ----------
  [F1,F2,F3].forEach((fy,i)=>{
    const ring=new THREE.Mesh(new THREE.RingGeometry(R_IN,R_OUT,56),
      mat([C_CREAM,C_LAV,C_MINT][i],{side:THREE.DoubleSide}));
    ring.rotation.x=-Math.PI/2; ring.position.set(CX,fy,CZ);
    ring.receiveShadow=true; root.add(ring);
  });
  // 中央立柱
  add(new THREE.CylinderGeometry(.7,.7,F3-F1+2.4,20), mat(C_PINK), CX,(F1+F3)/2,CZ,1);
  // 螺旋走道：64 段踏步沿螺旋线从 F1 升到 F3
  for(let i=0;i<64;i++){
    const a=i/64*TURN, h=F1+a/TURN*RISE;
    const s=add(new THREE.BoxGeometry(.62,.16,1.05), mat(C_CREAM),
      CX+Math.cos(a)*1.55, h, CZ+Math.sin(a)*1.55, 1);
    s.rotation.y=-a;
  }

  // ---------- 传送阵 ----------
  function makePad(lx,lz,fy){
    const g=new THREE.Group(); g.position.set(CX+lx,fy,CZ+lz); root.add(g);
    const disc=new THREE.Mesh(new THREE.CylinderGeometry(.95,.95,.08,28),
      mat(C_LAV,{emissive:0xd9a8f0,emissiveIntensity:.9}));
    disc.position.y=.04; g.add(disc);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1.05,.05,10,36),
      mat(C_PINK,{emissive:0xff9ec4,emissiveIntensity:1}));
    ring.rotation.order='YXZ'; ring.rotation.x=Math.PI/2; ring.position.y=.14;
    g.add(ring); spinners.push({m:ring,sp:1.6});
    const gem=new THREE.Mesh(new THREE.OctahedronGeometry(.22),
      mat(0xfff6fb,{emissive:0xffc8dc,emissiveIntensity:1.2}));
    gem.position.y=.75; g.add(gem);
    bobbers.push({m:gem,y:.75,ph:Math.random()*6});
    return g;
  }
  // 地面阵 world(0,4)；各层阵均为 local 坐标（dest 为世界坐标目的地）
  makePad(0,6,groundPadY());
  makePad(-6,0,F1+.01); makePad(6,0,F2+.01); makePad(-6,2.6,F3+.01);
  const pads=[
    {wx:CX+0,  wz:CZ+6,   cf:0, dest:[0,-8],    destCF:1},
    {wx:CX-6,  wz:CZ+0,   cf:1, dest:[3.5,0.5], destCF:2},
    {wx:CX+6,  wz:CZ+0,   cf:2, dest:[-3.5,0.5],destCF:3},
    {wx:CX-6,  wz:CZ+2.6, cf:3, dest:[2.5,6.5], destCF:0},
  ];
  function groundPadY(){ try{ return groundYAt(0,4); }catch(e){ return 0; } }
  function groundYAt(x,z){ // 地面高度（与 index.html groundY 同式，避免循环依赖）
    if(Math.hypot(x,z-4.6)<4.4)return 0.03; // 出生广场压平区（与 index.html 同步）
    return 0.16*Math.sin(x*.48)*Math.cos(z*.38)+0.08*Math.sin(z*.9);
  }

  // ---------- 1F 宴会厅 ----------
  [[4.2,0],[-4.2,0]].forEach(([tx,tz])=>{
    add(new THREE.BoxGeometry(1.4,.14,3.4), mat(C_CREAM), CX+tx, F1+.42, CZ+tz, 1);
    [[-.55,-1.5],[.55,-1.5],[-.55,1.5],[.55,1.5]].forEach(([lx,lz])=>
      add(new THREE.BoxGeometry(.12,.4,.12), mat(0xd9a15e), CX+tx+lx, F1+.2, CZ+tz+lz));
    [[-.95,-1.1],[.95,-1.1],[-.95,1.1],[.95,1.1]].forEach(([cx2,cz2],k)=>{
      add(new THREE.BoxGeometry(.4,.1,.4), mat(C_PINK), CX+tx+cx2, F1+.25, CZ+tz+cz2, 1);
      add(new THREE.BoxGeometry(.4,.5,.08), mat(C_PINK), CX+tx+cx2+(cx2>0?.16:-.16), F1+.5, CZ+tz+cz2, 1);
    });
  });
  // 蛋糕（三层小圆台）
  [[.34,.1],[.24,.09],[.15,.08]].forEach(([r,h],i)=>
    add(new THREE.CylinderGeometry(r,r,h,16), mat(i===1?C_PINK:C_CREAM), CX+4.2, F1+.54+i*.09, CZ, 1));
  // 吊灯（挂在 2F 楼板下）
  add(new THREE.CylinderGeometry(.03,.03,.7,8), mat(0xb9a58a), CX, F2-.3, CZ-4);
  add(new THREE.TorusGeometry(.55,.05,8,24), mat(0xffd9a0,{emissive:0xffc27a,emissiveIntensity:.8}), CX, F2-.68, CZ-4).rotation.x=Math.PI/2;
  [[.55,0],[-.55,0],[0,.55],[0,-.55]].forEach(([lx,lz])=>
    add(new THREE.SphereGeometry(.09,10,8), mat(0xfff2cf,{emissive:0xffd27a,emissiveIntensity:1.4}), CX+lx, F2-.58, CZ-4+lz));
  const chLight=new THREE.PointLight(0xffd9a0,1.1,11); chLight.position.set(CX,F2-.7,CZ-4); root.add(chLight);

  // ---------- 2F 歌舞厅 ----------
  for(let i=0;i<5;i++)for(let j=0;j<5;j++){
    const lx=i*1.5-3, lz=j*1.5-3;
    if(Math.hypot(lx,lz)<2.5)continue; // 避开中央楼梯井
    const m=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.4,emissive:0xff0088,emissiveIntensity:.5});
    const tile=new THREE.Mesh(new THREE.BoxGeometry(1.46,.06,1.46),m);
    tile.position.set(CX+lx, F2+.04, CZ+lz); tile.receiveShadow=true;
    root.add(tile); danceTiles.push(m);
  }
  // 迪斯科球（挂 3F 楼板下）
  add(new THREE.CylinderGeometry(.03,.03,1.0,8), mat(0x9a8fa5), CX, F3-.6, CZ+3);
  const ball=add(new THREE.SphereGeometry(.5,18,14),
    mat(0xffffff,{emissive:0xffc8dc,emissiveIntensity:.55,metalness:.6,roughness:.25}), CX, F3-1.15, CZ+3, 1);
  spinners.push({m:ball,sp:.9});
  // 音箱×2
  [[4.8,-5.2],[-4.8,-5.2]].forEach(([sx,sz])=>{
    add(new THREE.BoxGeometry(.9,1.5,.7), mat(0x5a4a66), CX+sx, F2+.75, CZ+sz, 1);
    add(new THREE.CylinderGeometry(.28,.28,.06,16), mat(0x2a2233), CX+sx, F2+1.0, CZ+sz+.36).rotation.x=Math.PI/2;
  });
  const danceLight=new THREE.PointLight(0xff9ec4,1.4,16); danceLight.position.set(CX,F2+2.2,CZ); root.add(danceLight);

  // ---------- 3F 小包间（十字隔墙，中门洞 r<2.6 连通楼梯井） ----------
  const WH=2.4, wallM=mat(C_LAV);
  [[5.05,0,4.9,.18],[-5.05,0,4.9,.18],[0,5.05,.18,4.9],[0,-5.05,.18,4.9]].forEach(([wx,wz,sx,sz])=>
    add(new THREE.BoxGeometry(sx,WH,sz), wallM, CX+wx, F3+WH/2, CZ+wz, 1));
  [[4.6,4.6],[-4.6,4.6],[4.6,-4.6],[-4.6,-4.6]].forEach(([rx,rz],i)=>{
    const cm=i%2?C_PINK:C_MINT;
    add(new THREE.CylinderGeometry(.08,.08,.5,10), mat(0xd9a15e), CX+rx, F3+.25, CZ+rz);
    add(new THREE.CylinderGeometry(.55,.55,.08,18), mat(C_CREAM), CX+rx, F3+.52, CZ+rz, 1);
    [[1.3,0],[-1.3,0]].forEach(([ox,oz],k)=>{
      add(new THREE.BoxGeometry(1.0,.35,.55), mat(cm), CX+rx+ox, F3+.28, CZ+rz+oz, 1);
      add(new THREE.BoxGeometry(1.0,.55,.14), mat(cm), CX+rx+ox+Math.sign(ox)*.43, F3+.48, CZ+rz+oz, 1);
    });
    add(new THREE.CylinderGeometry(.05,.05,1.3,8), mat(0xb9a58a), CX+rx-1.6, F3+.75, CZ+rz-1.6);
    add(new THREE.SphereGeometry(.18,10,8), mat(0xfff2cf,{emissive:0xffd27a,emissiveIntensity:1.2}), CX+rx-1.6, F3+1.45, CZ+rz-1.6);
  });

  // ---------- 粉彩外观 ----------
  add(new THREE.CylinderGeometry(8.2,8.6,.7,40), mat(C_PINK), CX, F1-.85, CZ, 1); // 底部大圆盘
  for(let i=0;i<6;i++){ // 悬挂水晶
    const a=i/6*Math.PI*2;
    const c=add(new THREE.OctahedronGeometry(.3), mat(C_LAV,{emissive:0xe3d9f7,emissiveIntensity:.7}),
      CX+Math.cos(a)*6.8, F1-1.9, CZ+Math.sin(a)*6.8, 1);
    bobbers.push({m:c,y:F1-1.9,ph:a});
  }
  for(let i=0;i<4;i++){ // 白云
    const a=i/4*Math.PI*2;
    const cl=add(new THREE.SphereGeometry(1.4,14,10), mat(0xffffff,{roughness:1}),
      CX+Math.cos(a)*11, F1-3+(i%2)*1.2, CZ+Math.sin(a)*11);
    cl.scale.y=.45;
    drifters.push({m:cl,r:11,a,sp:.05+i*.015,y:cl.position.y});
  }
  for(let i=0;i<4;i++){ // 4 角小塔楼
    const a=Math.PI/4+i*Math.PI/2, tx=CX+Math.cos(a)*7.9, tz=CZ+Math.sin(a)*7.9;
    add(new THREE.CylinderGeometry(.5,.55,3.4,14), mat(C_CREAM), tx, F1+1.2, tz, 1);
    add(new THREE.ConeGeometry(.72,1.0,14), mat(C_PINK), tx, F1+3.4, tz, 1);
  }
  add(new THREE.ConeGeometry(8.4,2.6,40), mat(C_PINK), CX, F3+3.7, CZ, 1); // 顶部粉锥顶
  add(new THREE.CylinderGeometry(.04,.04,1.4,8), mat(0xc46b8f), CX, F3+5.6, CZ);
  add(new THREE.BoxGeometry(.7,.4,.04), mat(C_MINT,{emissive:0xc9f2e2,emissiveIntensity:.3}), CX+.38, F3+6.0, CZ, 1);

  // ---------- 音乐（Web Audio 合成，C 五声音阶琶音） ----------
  let ac=null, musicId=null, mstep=0;
  const BASE=523.25, MELODY=[0,4,7,9,12,9,7,4,0,4,7,12,16,12,9,7];
  function ensureAC(){
    if(!ac){ try{ ac=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){} }
    if(ac&&ac.state==='suspended')ac.resume().catch(()=>{});
    return ac;
  }
  function note(freq,dur,vol,type){
    if(!ac)return;
    const o=ac.createOscillator(),g=ac.createGain();
    o.type=type||'triangle'; o.frequency.value=freq;
    const t0=ac.currentTime;
    g.gain.setValueAtTime(vol,t0); g.gain.exponentialRampToValueAtTime(.0008,t0+dur);
    o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0+dur+.02);
  }
  function musicStart(){
    if(musicId||!ensureAC())return;
    musicId=setInterval(()=>{
      const st=MELODY[mstep%MELODY.length];
      note(BASE*Math.pow(2,st/12),.34,.05);
      if(mstep%4===0)note(BASE/4,.5,.045,'sine');
      mstep++;
    },230);
  }
  function musicStop(){ if(musicId){ clearInterval(musicId); musicId=null; } }

  // ---------- 传送阵触发 ----------
  let padT=0, padIdx=-1;
  function padTick(dt){
    const [px,pz]=getPlayer(), cf=getCF();
    let hit=-1;
    for(let i=0;i<pads.length;i++){
      const p=pads[i];
      if(cf===p.cf&&Math.hypot(px-p.wx,pz-p.wz)<.95){ hit=i; break; }
    }
    if(hit>=0&&hit===padIdx){
      padT+=dt;
      if(padT>.55){
        const p=pads[hit];
        padT=0; padIdx=-1; onStair=false;
        setPlayer(p.dest[0],p.dest[1]); setCF(p.destCF);
        if(flash)flash.style.opacity=.5;
        toast(p.destCF===0?'传送阵带你回到地面':'传送阵带你上到城堡'+p.destCF+'层');
      }
    }else{ padIdx=hit; padT=0; }
  }

  // ---------- 自动跳舞 ----------
  let danceT=0; const DANCES=['dance1','dance2','dance3'];
  function danceTick(dt){
    const [px,pz]=getPlayer();
    if(getCF()===2&&Math.hypot(px-CX,pz-CZ)<4.3){
      danceT+=dt;
      if(danceT>3.2){
        danceT=0;
        const e=getEmotes&&getEmotes();
        if(e&&e.playEmote)e.playEmote(DANCES[Math.floor(Math.random()*DANCES.length)]);
      }
    }else danceT=0;
  }

  // ---------- 对外接口 ----------
  // 玩家行走高度：返回 {y: 行走高度或 null(落回地面), cf: 楼层}
  function playerHeight(cf,x,z){
    const dx=x-CX, dz=z-CZ, r=Math.hypot(dx,dz);
    if(cf>0){
      if(r<R_SPIRAL){ // 螺旋楼梯区
        let a=Math.atan2(dz,dx); a=((a%TURN)+TURN)%TURN;
        const h=F1+a/TURN*RISE;
        const scf=Math.min(3,1+Math.floor(a/TURN*3));
        if(onStair||Math.abs(h-FLOORS[cf])<2.2){ onStair=true; return {y:h,cf:scf}; }
        return {y:FLOORS[cf],cf:cf}; // 楼梯离得远：从楼梯旁走过
      }
      if(r<=R_OUT)return {y:FLOORS[cf],cf:cf};
      onStair=false; // 走出塔外：跌落回岛上
      if(!fellToast){ fellToast=true; toast('哎呀，从城堡跌回岛上了'); }
      return {y:null,cf:0};
    }
    fellToast=false;
    return {y:null,cf:0}; // 地面
  }
  // 远程玩家静态楼层高度（无状态近似）
  function floorYStatic(cf,x,z){
    if(!cf||cf<1||cf>3)return null;
    const dx=x-CX, dz=z-CZ, r=Math.hypot(dx,dz);
    if(r>R_OUT)return null;
    if(r<R_SPIRAL){
      let a=Math.atan2(dz,dx); a=((a%TURN)+TURN)%TURN;
      return F1+a/TURN*RISE;
    }
    return FLOORS[cf];
  }
  function tick(dt,t){
    for(const s of spinners)s.m.rotation.y+=dt*s.sp;
    for(const b of bobbers)b.m.position.y=b.y+Math.sin(t*1.6+b.ph)*.15;
    for(const d of drifters){ d.a+=dt*d.sp; d.m.position.x=CX+Math.cos(d.a)*d.r; d.m.position.z=CZ+Math.sin(d.a)*d.r; }
    danceTiles.forEach((m,i)=>{
      m.emissive.setHSL((t*.13+i*.11)%1,.75,.5);
      m.emissiveIntensity=.42+.22*Math.sin(t*3+i);
    });
    padTick(dt);
    const cf=getCF();
    if(cf===2)musicStart(); else musicStop();
    danceTick(dt);
  }

  return {playerHeight,floorYStatic,tick};
}
