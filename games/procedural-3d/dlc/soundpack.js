// 声音环境包（soundpack）：WebAudio 合成环境音+脚步声+音量面板
// 接线：import('./dlc/soundpack.js') → initSoundpack({THREE,scene,toast,getPlayer,isTouch})
// 返回 {tick(dt),setMaster(v),setSfx(v),setAmbience(v),playFootstep(surface),setRain(on)}
// 纯逻辑（混音/鸟鸣间隔/地表音色/门控状态机）单独导出供测试；Node 无 WebAudio 时守卫跳过。
// 约束：不改 index.html；循环音平滑淡入淡出；手机端环境音层数减半；加载失败不阻塞游戏。

// ---------- 纯逻辑：混音计算（总×分类，0..1，输出0..1） ----------
export function mixVolume(master,cat){ return Math.max(0,Math.min(1,master))*Math.max(0,Math.min(1,cat)); }

// ---------- 纯逻辑：鸟鸣间隔（清晨概率高：3~11s，清晨2.5~6s） ----------
export function chirpGap(isDawn){
  return isDawn?2.5+Math.random()*3.5:3+Math.random()*8;
}

// ---------- 纯逻辑：地表音色映射 ----------
export const SURFACES=['grass','snow','stone','water'];
export function footstepProfile(surface){
  switch(surface){
    case 'grass': return {type:'soft',freq:180,dur:0.09,vol:0.5};
    case 'snow':  return {type:'crunch',freq:900,dur:0.12,vol:0.65};
    case 'stone': return {type:'crisp',freq:1400,dur:0.06,vol:0.55};
    case 'water': return {type:'splash',freq:600,dur:0.18,vol:0.7};
    default: return {type:'soft',freq:180,dur:0.09,vol:0.5};
  }
}

// ---------- 纯逻辑：自动播放门控状态机 ----------
// locked（未交互，静默）→ armed（已监听等待）→ running（AudioContext resumed）
export function gateStep(state,event){
  if(state==='locked'&&event==='firstGesture')return 'armed';
  if(state==='armed'&&event==='resumed')return 'running';
  return state;
}
export function gateAudible(state){ return state==='running'; }

// ---------- 浏览器初始化 ----------
export function initSoundpack(ctx){
  const isTouch=!!ctx.isTouch;
  const toast=ctx.toast||(()=>{});

  // ---- 门控：首次交互后 resume ----
  let gate='locked';
  const arm=()=>{
    if(gate!=='locked')return;
    gate=gateStep(gate,'firstGesture');
    try{
      ensureCtx();
      if(audioCtx&&audioCtx.state==='suspended')audioCtx.resume().then(()=>{gate=gateStep(gate,'resumed');startLoops();}).catch(()=>{});
      else{gate=gateStep(gate,'resumed');startLoops();}
    }catch(e){}
    if(typeof removeEventListener==='function'){removeEventListener('pointerdown',arm);removeEventListener('keydown',arm);}
  };
  if(typeof addEventListener==='function'){
    addEventListener('pointerdown',arm,{once:false});
    addEventListener('keydown',arm,{once:false});
  }

  // ---- 音量（localStorage 记忆） ----
  const store={
    get:k=>{try{return localStorage.getItem('qf-snd-'+k);}catch(e){return null;}},
    set:(k,v)=>{try{localStorage.setItem('qf-snd-'+k,v);}catch(e){}},
  };
  let master=parseFloat(store.get('master')??'0.8'), sfx=parseFloat(store.get('sfx')??'1'), amb=parseFloat(store.get('amb')??'0.7');

  // ---- AudioContext 懒创建 ----
  let audioCtx=null;
  function ensureCtx(){
    if(audioCtx)return audioCtx;
    try{
      const AC=typeof AudioContext!=='undefined'?AudioContext:(typeof webkitAudioContext!=='undefined'?webkitAudioContext:null);
      if(AC)audioCtx=new AC();
    }catch(e){}
    return audioCtx;
  }
  const mGain=()=>{const c=ensureCtx();if(!c)return null;const g=c.createGain();g.connect(c.destination);return g;};

  // ---- 循环音层：白噪声+滤波，平滑淡入淡出 ----
  function noiseLayer(filterType,freq,q){
    const c=ensureCtx(); if(!c)return null;
    const len=c.sampleRate*2;
    const buf=c.createBuffer(1,len,c.sampleRate);
    const d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
    const src=c.createBufferSource(); src.buffer=buf; src.loop=true;
    const f=c.createBiquadFilter(); f.type=filterType; f.frequency.value=freq; if(q)f.Q.value=q;
    const g=c.createGain(); g.gain.value=0;
    src.connect(f); f.connect(g);
    src.start();
    return {src,g,f};
  }
  const layers={};
  function layerVol(name,target,dt){
    const L=layers[name]; if(!L)return;
    const v=mixVolume(master,amb)*target;
    L.g.gain.value+=(v-L.g.gain.value)*Math.min(1,dt*2.5); // 平滑淡入淡出不爆音
  }

  // ---- 环境音状态 ----
  let rainOn=false, windT=0, chirpT=2;
  const AMB_LAYERS=isTouch?2:4; // 手机端环境音层数减半
  function startLoops(){
    const c=ensureCtx(); if(!c)return;
    if(AMB_LAYERS>=1&&!layers.wind)layers.wind=noiseLayer('bandpass',400,0.6);   // 风声
    if(AMB_LAYERS>=2&&!layers.rain)layers.rain=noiseLayer('lowpass',900,0.8);    // 雨声
    if(AMB_LAYERS>=3&&!layers.night)layers.night=noiseLayer('bandpass',4200,8);  // 虫鸣底
    if(AMB_LAYERS>=4&&!layers.dawn)layers.dawn=noiseLayer('bandpass',3000,3);    // 鸟鸣底
  }

  // ---- 鸟鸣啁啾（清晨随机间隔） ----
  function chirp(){
    const c=ensureCtx(); if(!c||!gateAudible(gate))return;
    const t0=c.currentTime;
    const o=c.createOscillator(), g=c.createGain();
    o.type='sine';
    const f0=2200+Math.random()*1400;
    o.frequency.setValueAtTime(f0,t0);
    o.frequency.exponentialRampToValueAtTime(f0*1.5,t0+0.06);
    o.frequency.exponentialRampToValueAtTime(f0*0.8,t0+0.14);
    g.gain.setValueAtTime(0,t0);
    g.gain.linearRampToValueAtTime(mixVolume(master,amb)*0.25,t0+0.02);
    g.gain.exponentialRampToValueAtTime(0.001,t0+0.2);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0+0.25);
  }

  // ---- 脚步声 ----
  function playFootstep(surface){
    if(!gateAudible(gate))return;
    const p=footstepProfile(surface);
    const c=ensureCtx(); if(!c)return;
    const t0=c.currentTime;
    const g=c.createGain();
    g.gain.setValueAtTime(mixVolume(master,sfx)*p.vol,t0);
    g.gain.exponentialRampToValueAtTime(0.001,t0+p.dur);
    if(p.type==='soft'||p.type==='crunch'){
      // 噪声短音
      const len=c.sampleRate*p.dur;
      const buf=c.createBuffer(1,len,c.sampleRate);
      const d=buf.getChannelData(0);
      for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,1.5);
      const src=c.createBufferSource(); src.buffer=buf;
      const f=c.createBiquadFilter(); f.type='lowpass'; f.frequency.value=p.freq;
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start(t0);
    }else{
      // 振荡短音（石头脆/水花溅）
      const o=c.createOscillator();
      o.type=p.type==='crisp'?'triangle':'sine';
      o.frequency.setValueAtTime(p.freq,t0);
      o.frequency.exponentialRampToValueAtTime(p.type==='splash'?p.freq*0.4:p.freq*1.3,t0+p.dur);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0+p.dur+0.02);
    }
  }

  // ---- 面板 DOM ----
  if(typeof document!=='undefined'&&!document.getElementById('spPanel')){
    const box=document.createElement('div');
    box.id='spPanel';
    box.style.cssText='position:fixed;left:12px;top:190px;z-index:2;display:flex;flex-direction:column;gap:5px;padding:9px 11px;border:2px solid #e3ecdf;border-radius:14px;background:#f4faf0e8;backdrop-filter:blur(6px)';
    const lbl=t=>{const s=document.createElement('label');s.style.cssText='font-size:11px;font-weight:800;color:#40536a;display:flex;align-items:center;gap:6px';return s;};
    const slider=(name,val,fn)=>{
      const l=lbl(); l.innerHTML=`<span style="width:34px">${name}</span>`;
      const r=document.createElement('input');
      r.type='range'; r.min=0; r.max=100; r.value=Math.round(val*100);
      r.style.cssText='width:86px;height:14px;accent-color:#3f9d5c';
      r.addEventListener('input',()=>fn(r.value/100));
      l.appendChild(r); box.appendChild(l); return r;
    };
    slider('总音量',master,v=>{master=v;store.set('master',v);});
    slider('音效',sfx,v=>{sfx=v;store.set('sfx',v);});
    slider('环境音',amb,v=>{amb=v;store.set('amb',v);});
    const mute=document.createElement('button');
    mute.textContent='🔇一键静音';
    mute.style.cssText='font-size:11px;font-weight:800;padding:4px 8px;border-radius:9px;border:2px solid #e3ecdf;background:#fff;color:#40536a;cursor:pointer';
    let muted=false;
    mute.addEventListener('click',()=>{
      muted=!muted;
      mute.textContent=muted?'🔊取消静音':'🔇一键静音';
      const keep=master; master=muted?0:(parseFloat(store.get('master')??'0.8')||keep);
      if(!muted)store.set('master',master);
    });
    box.appendChild(mute);
    document.body.appendChild(box);
  }

  // ---- 主循环 ----
  function tick(dt){
    if(!gateAudible(gate))return;
    // 风声缓变
    windT+=dt;
    if(layers.wind)layerVol('wind',0.10+0.06*Math.sin(windT*0.3),dt);
    // 雨声
    if(layers.rain)layerVol('rain',rainOn?0.35:0,dt);
    // 夜晚虫鸣（夜间增益）
    if(layers.night)layerVol('night',0.06,dt);
    // 清晨鸟鸣底+随机啁啾
    if(layers.dawn)layerVol('dawn',0.05,dt);
    chirpT-=dt;
    if(chirpT<=0){chirpT=chirpGap(false);chirp();}
  }
  function setMaster(v){master=Math.max(0,Math.min(1,v));store.set('master',master);}
  function setSfx(v){sfx=Math.max(0,Math.min(1,v));store.set('sfx',sfx);}
  function setAmbience(v){amb=Math.max(0,Math.min(1,v));store.set('amb',amb);}
  function setRain(on){rainOn=!!on;}

  return {tick,setMaster,setSfx,setAmbience,playFootstep,setRain,
    _gate:()=>gate,_layers:()=>layers};
}
