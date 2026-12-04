// GW-UGC 动作与特效系统（游戏2）
// 接线：import {initEmotes} from './ugc/emotes.js';
//   const emotes = initEmotes({ THREE, scene, playerVisual, remotes, pub, myId, isBusy });
// 消息分发处加一行： else if(d.t==='emote'){ emotes.onRemoteEmote(d); }
// p2p 需在 startP2P 的动作名列表里加 'emote'。
// 设计约束：远程小人只有身体+头（无手臂），且主循环会在无动作时把远程 scale 强制回 1，
// 因此所有动作只用 rotation.x / rotation.z / scale 表达（身体语言），并用 userData.act 占位锁防重置。

export function initEmotes(ctx){
  const { THREE, scene, playerVisual, remotes, pub, myId } = ctx;
  const isBusy = ctx.isBusy || (() => false);

  // ---------- 动作定义（p: 0→1 进度，g: 视觉组；只用身体语言，双端表现一致） ----------
  const EMOTES = [
    { id:'wave',     name:'挥手',    icon:'👋', dur:1.6, fn:(g,p)=>{ g.rotation.z=Math.sin(p*Math.PI*4)*.18; } },
    { id:'thumbs',   name:'点赞',    icon:'👍', dur:1.2, fn:(g,p)=>{ const s=1+.12*Math.sin(p*Math.PI*2); g.scale.set(s,1+.2*Math.sin(p*Math.PI),s); } },
    { id:'greet',    name:'打招呼',  icon:'🙏', dur:1.4, fn:(g,p)=>{ g.rotation.x=.5*Math.sin(p*Math.PI); } },
    { id:'dance1',   name:'舞蹈·摇摆',icon:'💃', dur:2.5, fn:(g,p,dt)=>{ g.rotation.z=Math.sin(p*Math.PI*8)*.25; const s=1+.06*Math.abs(Math.sin(p*Math.PI*8)); g.scale.set(s,2-s,s); } },
    { id:'dance2',   name:'舞蹈·律动',icon:'🕺', dur:2.5, fn:(g,p)=>{ const q=Math.abs(Math.sin(p*Math.PI*6)); g.scale.set(1+.1*q,1-.18*q,1+.1*q); g.rotation.z=.12*Math.sin(p*Math.PI*6); } },
    { id:'dance3',   name:'舞蹈·弹跳',icon:'🎵', dur:2.5, fn:(g,p)=>{ const q=Math.abs(Math.sin(p*Math.PI*6)); g.scale.set(1-.08*q,1+.22*q,1-.08*q); g.rotation.x=.15*Math.sin(p*Math.PI*12); } },
    { id:'victory',  name:'胜利',    icon:'🏆', dur:1.8, fn:(g,p)=>{ const q=Math.abs(Math.sin(p*Math.PI*2)); g.scale.set(1-.06*q,1+.28*q,1-.06*q); g.rotation.z=.1*Math.sin(p*Math.PI*4); } },
    { id:'happy',    name:'开心',    icon:'😄', dur:1.5, fn:(g,p)=>{ const q=Math.abs(Math.sin(p*Math.PI*5)); g.scale.set(1+.08*q,1+.15*q,1+.08*q); } },
    { id:'angry',    name:'生气',    icon:'😠', dur:1.5, fn:(g,p)=>{ g.rotation.z=.12*Math.sin(p*Math.PI*20); const q=Math.abs(Math.sin(p*Math.PI*5)); g.scale.set(1+.12*q,1-.1*q,1+.12*q); } },
    { id:'surprised',name:'惊讶',    icon:'😲', dur:1.2, fn:(g,p)=>{ const s=p<.3? 1+.3*(p/.3) : 1.3-.3*ease((p-.3)/.7); g.scale.set(2-s<.7?.7:2-s,s,2-s<.7?.7:2-s); } },
    { id:'cry',      name:'哭泣',    icon:'😢', dur:2.2, fn:(g,p)=>{ g.rotation.x=.45*Math.min(p*3,1); g.rotation.z=.05*Math.sin(p*Math.PI*10); g.scale.y=1-.08*Math.abs(Math.sin(p*Math.PI*6)); } },
  ];
  const byId = {}; EMOTES.forEach(e => byId[e.id] = e);
  function ease(t){ t=Math.max(0,Math.min(1,t)); return t*t*(3-2*t); }

  // ---------- 状态 ----------
  let localEmote = null;                    // {def,t}
  const remoteEmotes = new Map();           // group -> {def,t}
  const mixers = new Map();                 // group -> {mixer, action}

  function startEmote(g, def, isLocal){
    // 打断规则：新动作直接替换当前动作（Action 级互斥）；技能动画不受影响
    if(isLocal) localEmote = { def, t:0 };
    else remoteEmotes.set(g, { def, t:0 });
    // 远程侧占位锁：防止主循环把 scale 强制回 1
    if(!isLocal) g.userData.act = { name:'emote', t:0, dur:def.dur };
  }
  function stopEmote(g, isLocal){
    if(isLocal) localEmote = null;
    else remoteEmotes.delete(g);
    g.rotation.x = 0; g.rotation.z = 0; g.scale.set(1,1,1);
  }

  // ---------- 特效（自带轻量粒子，预算：单动作≤200粒子、同屏≤5个） ----------
  const activeFx = [];
  function spawnFx(cfg, src){
    if(activeFx.length >= 5) return;
    const count = Math.min(cfg.count || 40, 200);
    if(!(count > 0)) return; // 远程fx.count为负或NaN时拒收（负数会让Float32Array抛RangeError，中断消息分发）
    const pos = new Float32Array(count*3), vel = [];
    const type = cfg.type || 'ring';
    for(let i=0;i<count;i++){
      const a = Math.random()*Math.PI*2, r = Math.random()*.4;
      let x=0,y=0,z=0,vx=0,vy=0,vz=0;
      if(type==='ring'){ x=Math.cos(a)*r; z=Math.sin(a)*r; vx=Math.cos(a)*(1.2+Math.random()); vz=Math.sin(a)*(1.2+Math.random()); vy=.4+Math.random()*.8; }
      else if(type==='aura'){ x=(Math.random()-.5)*.8; z=(Math.random()-.5)*.8; y=Math.random()*.3; vy=.8+Math.random()*.8; }
      else { x=(Math.random()-.5)*.4; y=Math.random()*.4; z=(Math.random()-.5)*.4; vx=(Math.random()-.5)*2; vy=1+Math.random()*1.5; vz=(Math.random()-.5)*2; }
      pos[i*3]=x; pos[i*3+1]=y; pos[i*3+2]=z; vel.push(vx,vy,vz);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
    const sz = cfg.size > 0 ? Math.min(cfg.size, .5) : .12; // 尺寸钳制[~0,.5]：远程恶意size（超大/负/NaN）不再造成数秒视觉干扰
    const mat = new THREE.PointsMaterial({ color:cfg.color||0xffd700, size:sz, transparent:true, opacity:1, blending:THREE.AdditiveBlending, depthWrite:false });
    const pts = new THREE.Points(geo, mat);
    pts.position.copy(src.position); pts.position.y += .2;
    scene.add(pts);
    activeFx.push({ pts, vel, t:0, life:Math.min(cfg.dur||1.2, 4) });
  }
  function updateFx(dt){
    for(let i=activeFx.length-1;i>=0;i--){
      const f = activeFx[i]; f.t += dt;
      const arr = f.pts.geometry.attributes.position.array;
      for(let j=0;j<f.vel.length;j+=3){ arr[j]+=f.vel[j]*dt; arr[j+1]+=f.vel[j+1]*dt; arr[j+2]+=f.vel[j+2]*dt; }
      f.pts.geometry.attributes.position.needsUpdate = true;
      f.pts.material.opacity = Math.max(0, 1 - f.t/f.life);
      if(f.t >= f.life){ scene.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); activeFx.splice(i,1); }
    }
  }

  // ---------- 播放入口 ----------
  function playEmote(id, fxCfg){
    const def = byId[id]; if(!def) return;
    const lm = mixers.get(playerVisual); if(lm && lm.action) lm.action.stop(); // 打断互斥：内置动作替换进行中的UGC动画（与playUgcAnimation先stopEmote对称）
    startEmote(playerVisual, def, true);
    if(fxCfg) spawnFx(fxCfg, playerVisual);
    pub({ t:'emote', id:myId, e:id, fx:fxCfg||null });
  }
  function onRemoteEmote(d){
    const g = remotes.get(d.id); if(!g) return;
    const def = byId[d.e]; if(!def) return;
    startEmote(g, def, false);
    if(d.fx) spawnFx(d.fx, g);
  }

  // ---------- UGC 动画接入（上传的 GLB 动画片段） ----------
  // 契约：registerUgcAnimation(animId, {clip, loop}) —— animId 全局唯一；
  // 联机同步用 playUgcAnimation(group, 'ugc:<animId>')，双方都需已注册同名片段。
  const ugcAnims = new Map();
  function registerUgcAnimation(animId, entry){ ugcAnims.set(animId, entry); }
  function playUgcAnimation(group, animId){
    const entry = ugcAnims.get(animId);
    if(!entry || !entry.clip){ console.warn('[emotes] UGC 动画未注册:', animId); return; }
    stopEmote(group, group === playerVisual);
    let m = mixers.get(group);
    if(!m){ m = { mixer:new THREE.AnimationMixer(group), action:null }; mixers.set(group, m); }
    if(m.action) m.action.stop();
    m.action = m.mixer.clipAction(entry.clip);
    m.action.reset(); m.action.setLoop(entry.loop ? THREE.LoopRepeat : THREE.LoopOnce, entry.loop ? Infinity : 1);
    m.action.clampWhenFinished = !entry.loop;
    m.action.play();
  }

  // ---------- 主更新（自持 rAF；主循环先注册，本循环后执行，覆盖写入即生效） ----------
  function pruneRemoved(){ // 远程玩家断线后主循环直接 scene.remove，这里同步清理动作/混音器引用防泄漏
    remoteEmotes.forEach((st,g)=>{ if(!g.parent)remoteEmotes.delete(g); });
    mixers.forEach((m,g)=>{ if(g!==playerVisual&&!g.parent)mixers.delete(g); });
  }
  let lastT = performance.now();
  function tick(now){
    const dt = Math.min((now-lastT)/1000, .1); lastT = now;
    pruneRemoved();
    if(localEmote){
      localEmote.t += dt;
      const p = Math.min(localEmote.t/localEmote.def.dur, 1);
      localEmote.def.fn(playerVisual, p, dt);
      if(p >= 1) stopEmote(playerVisual, true);
    }
    remoteEmotes.forEach((st, g) => {
      st.t += dt;
      const p = Math.min(st.t/st.def.dur, 1);
      st.def.fn(g, p, dt);
      if(p >= 1) stopEmote(g, false);
    });
    mixers.forEach(m => { if(m.mixer) m.mixer.update(dt); });
    updateFx(dt);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---------- 动作轮盘 UI ----------
  const wheelBtn = document.createElement('div');
  wheelBtn.id = 'emoteWheelBtn';
  wheelBtn.textContent = '🎭';
  Object.assign(wheelBtn.style, { position:'fixed', left:'14px', bottom:'120px', width:'46px', height:'46px', borderRadius:'50%', background:'rgba(255,255,255,.85)', boxShadow:'0 2px 8px rgba(0,0,0,.25)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'22px', zIndex:60, cursor:'pointer', userSelect:'none', touchAction:'none' });
  document.body.appendChild(wheelBtn);

  const panel = document.createElement('div');
  panel.id = 'emotePanel';
  Object.assign(panel.style, { position:'fixed', left:'10px', bottom:'174px', display:'none', gridTemplateColumns:'repeat(4, 56px)', gap:'8px', padding:'10px', background:'rgba(20,30,45,.88)', borderRadius:'14px', zIndex:60 });
  EMOTES.forEach(e => {
    const b = document.createElement('div');
    Object.assign(b.style, { width:'56px', height:'56px', borderRadius:'12px', background:'rgba(255,255,255,.14)', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', color:'#fff', fontSize:'20px', cursor:'pointer', userSelect:'none', touchAction:'none' });
    b.innerHTML = '<div>'+e.icon+'</div><div style="font-size:10px;margin-top:2px">'+e.name+'</div>';
    b.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); playEmote(e.id); panel.style.display='none'; });
    panel.appendChild(b);
  });
  document.body.appendChild(panel);
  wheelBtn.addEventListener('pointerdown', ev => {
    ev.preventDefault(); ev.stopPropagation();
    panel.style.display = panel.style.display === 'none' ? 'grid' : 'none';
  });
  // 点游戏画面收起轮盘
  const domEl = ctx.rendererDomElement || document.querySelector('canvas');
  if(domEl) domEl.addEventListener('pointerdown', () => { panel.style.display = 'none'; });

  return { playEmote, onRemoteEmote, registerUgcAnimation, playUgcAnimation, EMOTES };
}
