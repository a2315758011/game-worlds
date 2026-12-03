// 就近语音：像和平精英一样走近才听得见，走远声音变小
// 开麦方式：自动开麦 / 按住说话 可切换；管理员可监听所有人、禁言捣乱者
// 语音只走 P2P 线路（WebRTC 实时音频），中转线路传不了实时声音
export function initVoice(ctx){
  const {getP2P,remotes,myId,isAdmin,toast,getPlayerPos,getRemotePos,pub,remoteRoles}=ctx;

  let mode=0;            // 0=关 1=自动开麦 2=按住说话
  let pttDown=false;
  let localStream=null, micOn=false;
  const peers=new Map(); // trysteroPid -> {playerId, audioEl}
  const pidMap=new Map();// trysteroPid -> 玩家id
  const playerPids=new Map(); // 玩家id -> trysteroPid
  const mutedSet=new Set();   // 被禁言的玩家id
  let monitor=false;     // 管理员监听（全房间）
  let listenTarget=null; // 定向监听：管理员把耳朵放到该玩家身上（听TA+TA周围）
  const HEAR_DIST=11;    // 听得见的距离（超出静音）

  const MODE_TXT=['语音:关','语音:自动','语音:按住'];
  function track(){ return localStream&&localStream.getAudioTracks()[0]; }
  function amMuted(){ return mutedSet.has(myId); }
  function shouldSend(){
    if(mode===0||amMuted())return false;
    if(mode===1)return !!getP2P(); // 自动开麦只在 P2P 线路
    return pttDown;                // 按住说话：P2P 或中转都行
  }
  function syncSend(){
    const t=track();
    const want=shouldSend();
    if(t&&getP2P()){ if(t.enabled!==want)t.enabled=want; }
    const wantMqtt=want&&!getP2P();
    if(wantMqtt&&!mqttTalk)startMqttTalk();
    if(!wantMqtt&&mqttTalk)stopMqttTalk();
  }
  function ensureMic(){
    if(micOn)return Promise.resolve(true);
    return navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
      .then(s=>{
        localStream=s; micOn=true;
        const p=getP2P();
        if(p&&mode>0){ try{ p.addStream(s); }catch(e){} }
        return true;
      })
      .catch(()=>{ toast('拿不到麦克风权限，语音开不了'); mode=0; if(ctx.onModeChange)ctx.onModeChange(); return false; });
  }
  function stopMic(){
    if(localStream){
      const p=getP2P();
      if(p){ try{ p.removeStream(localStream); }catch(e){} }
      localStream.getTracks().forEach(t=>t.stop());
      localStream=null; micOn=false;
    }
  }
  function netChanged(){ // 线路切换后重新挂流
    const p=getP2P();
    if(p&&micOn&&mode>0){ try{ p.addStream(localStream); }catch(e){} }
    if(!p){ peers.forEach(e=>{ try{e.audioEl.pause();}catch(x){} }); }
    syncSend();
  }

  // ---------- 中转语音（按住说话，对讲机音质，任何能联机的网络都可用） ----------
  let mqttTalk=false, capCtx=null, capSrc=null, capProc=null, capBuf=[], seq=0;
  function startMqttTalk(){
    if(mqttTalk)return; mqttTalk=true;
    ensureMic().then(ok=>{
      if(!ok||!mqttTalk)return;
      try{
        capCtx=new (window.AudioContext||window.webkitAudioContext)();
        capSrc=capCtx.createMediaStreamSource(localStream);
        capProc=capCtx.createScriptProcessor(4096,1,1);
        const ratio=Math.max(1,Math.round(capCtx.sampleRate/8000));
        const sendRate=Math.round(capCtx.sampleRate/ratio);
        capProc.onaudioprocess=ev=>{
          if(!mqttTalk)return;
          const inp=ev.inputBuffer.getChannelData(0);
          for(let i=0;i<inp.length;i+=ratio){
            let s=0,c=0;
            for(let j=0;j<ratio&&i+j<inp.length;j++){ s+=inp[i+j]; c++; }
            capBuf.push(s/c);
          }
          while(capBuf.length>=1600){
            const chunk=capBuf.splice(0,1600);
            const i16=new Int16Array(1600);
            for(let i=0;i<1600;i++){ const v=Math.max(-1,Math.min(1,chunk[i])); i16[i]=v<0?v*32768:v*32767; }
            const bytes=new Uint8Array(i16.buffer);
            let bin='';
            for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));
            pub({t:'vau',id:myId,s:seq++,d:btoa(bin),r:sendRate});
          }
        };
        capSrc.connect(capProc); capProc.connect(capCtx.destination);
      }catch(e){ mqttTalk=false; toast('中转语音启动失败'); }
    });
  }
  function stopMqttTalk(){
    if(!mqttTalk)return; mqttTalk=false; capBuf.length=0;
    try{ if(capProc)capProc.disconnect(); }catch(e){}
    try{ if(capSrc)capSrc.disconnect(); }catch(e){}
    try{ if(capCtx)capCtx.close(); }catch(e){}
    capProc=capSrc=capCtx=null;
  }
  // 播放收到的中转语音
  let pbActx=null;
  const mqttPeers=new Map(); // 玩家id -> {gain, playHead}
  function pbCtx(){
    if(!pbActx)pbActx=new (window.AudioContext||window.webkitAudioContext)();
    if(pbActx.state==='suspended')pbActx.resume().catch(()=>{});
    return pbActx;
  }
  function onMqttAudio(d){
    if(!d||d.id===myId||!d.d)return;
    let e=mqttPeers.get(d.id);
    if(!e){
      const c=pbCtx();
      const g=c.createGain(); g.gain.value=0; g.connect(c.destination);
      e={gain:g,playHead:0}; mqttPeers.set(d.id,e);
    }
    try{
      const c=pbCtx();
      const bin=atob(d.d), n=bin.length>>1, rate=d.r||8000;
      const buf=c.createBuffer(1,n,rate);
      const ch=buf.getChannelData(0);
      for(let i=0;i<n;i++)ch[i]=((bin.charCodeAt(2*i)&0xff)|((bin.charCodeAt(2*i+1)&0xff)<<8))/32768;
      const src=c.createBufferSource(); src.buffer=buf; src.connect(e.gain);
      const now=c.currentTime;
      if(e.playHead<now)e.playHead=now;
      const at=Math.max(now+.06,e.playHead);
      src.start(at); e.playHead=at+n/rate;
    }catch(err){}
  }

  // ---------- 接收远端声音 ----------
  function onPeerStream(stream,pid){
    const audioEl=document.createElement('audio');
    audioEl.autoplay=true; audioEl.volume=0;
    audioEl.srcObject=stream;
    audioEl.style.display='none';
    document.body.appendChild(audioEl);
    audioEl.play().catch(()=>{});
    const playerId=pidMap.get(pid)||('pid:'+pid);
    peers.set(pid,{playerId,audioEl});
    if(playerId&&!playerPids.has(playerId))playerPids.set(playerId,pid);
  }
  function peerLeft(pid){
    const e=peers.get(pid);
    if(e){ try{e.audioEl.pause();e.audioEl.srcObject=null;}catch(x){} e.audioEl.remove(); peers.delete(pid); }
    const pl=pidMap.get(pid);
    if(pl&&mqttPeers.has(pl)){ try{mqttPeers.get(pl).gain.disconnect();}catch(x){} mqttPeers.delete(pl); }
    if(pl)playerPids.delete(pl);
    pidMap.delete(pid);
  }
  function removePlayer(pl){
    if(pl===listenTarget)listenTarget=null; // 监听目标离线，定向监听自动失效
    const pid=playerPids.get(pl);
    if(pid)peerLeft(pid);
    if(mqttPeers.has(pl)){ try{mqttPeers.get(pl).gain.disconnect();}catch(x){} mqttPeers.delete(pl); }
  }
  function mapPeer(pid,playerId){
    if(!pid||!playerId)return;
    const old=pidMap.get(pid);
    if(old&&old!==playerId)playerPids.delete(old);
    for(const [k,v] of playerPids) if(v===pid&&k!==playerId)playerPids.delete(k);
    pidMap.set(pid,playerId);
    const e=peers.get(pid);
    if(e)e.playerId=playerId;
    if(!playerPids.has(playerId))playerPids.set(playerId,pid);
  }

  // ---------- 就近音量 ----------
  function proxVol(playerId,mon,mx,mz){
    if(mon)return 1;
    if(listenTarget&&isAdmin()){ // 定向监听：目标本人全音量，其他人按离目标的距离衰减
      if(playerId===listenTarget)return 1;
      const lpos=getRemotePos(listenTarget);
      if(lpos){
        const pos=playerId&&getRemotePos(playerId);
        if(pos){ const d=Math.hypot(pos[0]-lpos[0],pos[1]-lpos[1]); return d<HEAR_DIST?Math.pow(1-d/HEAR_DIST,1.4):0; }
        return 0;
      }
    }
    const pos=playerId&&getRemotePos(playerId);
    if(!pos)return 0;
    const d=Math.hypot(pos[0]-mx,pos[1]-mz);
    return d<HEAR_DIST?Math.pow(1-d/HEAR_DIST,1.4):0;
  }
  function tick(){
    const [mx,mz]=getPlayerPos();
    const mon=monitor&&isAdmin();
    peers.forEach(e=>{
      let v=proxVol(e.playerId,mon,mx,mz);
      if(mutedSet.has(e.playerId))v=0; // 被禁言：收音端直接静音，不依赖对方自觉闭麦
      if(e.audioEl.volume!==v)e.audioEl.volume=v;
    });
    if(pbActx)mqttPeers.forEach((e,pid)=>{
      let v=proxVol(pid,mon,mx,mz);
      if(mutedSet.has(pid))v=0; // 中转线路同样收音端静音
      e.gain.gain.setTargetAtTime(v,pbActx.currentTime,.08);
    });
  }

  // ---------- 禁言 ----------
  function onMuteMsg(d){
    // 主脚本已验签（超管签名或已登记管理员签名），这里只解析与执行
    let target,muted;
    try{ const j=JSON.parse(d.p); target=j.target; muted=!!j.muted; }catch(e){ return; }
    if(!target)return;
    const sender=d.id;
    const ok=sender===myId||remoteRoles[sender]==='admin'||remoteRoles[sender]==='super';
    if(!ok)return;
    if(muted)mutedSet.add(target); else mutedSet.delete(target);
    if(target===myId){
      syncSend();
      toast(muted?'你已被管理员禁言':'你已被解除禁言');
    }
    if(ctx.onMuteListChange)ctx.onMuteListChange();
  }
  async function publishMute(target,muted){ // 签名禁言消息统一走这里（禁言开关与名单重发共用）
    const p=JSON.stringify({target,muted});
    const msg={t:'vmute',id:myId,p};
    try{ if(ctx.signPayload)msg.auth=await ctx.signPayload(p); }catch(e){}
    pub(msg);
  }
  async function muteToggle(target){
    if(!isAdmin()){ toast('只有管理员能禁言'); return; }
    const muted=!mutedSet.has(target);
    await publishMute(target,muted);
    if(muted)mutedSet.add(target); else mutedSet.delete(target);
    if(ctx.onMuteListChange)ctx.onMuteListChange();
  }
  async function rebroadcastMutes(){ // 新玩家（或重进者）进房时，管理员把现有禁言名单重发一遍：新人同步名单，被禁言者本人也会收到通知
    if(!isAdmin()||!mutedSet.size)return;
    for(const target of mutedSet)await publishMute(target,true);
  }
  function setMonitor(v){
    if(!isAdmin()){ toast('只有管理员能开监听'); return false; }
    monitor=!!v; return monitor;
  }
  function setListen(target){ // 定向监听：再点一次取消；目标离线自动失效
    if(!isAdmin()){ toast('只有管理员能开监听'); return false; }
    listenTarget=(target&&target!==listenTarget)?target:null;
    return !!listenTarget;
  }

  // ---------- 开关 ----------
  function cycleMode(){
    if(mode===0){
      mode=1;
      ensureMic().then(ok=>{
        if(ok)toast(getP2P()?'语音已开：自动开麦，走近的人能听到':'自动开麦要走P2P线路；当前线路用按住说话就行');
      });
    }else if(mode===1){
      mode=2; toast('语音已切到按住说话（中转线路也能用）');
    }else{
      mode=0; stopMic(); stopMqttTalk(); toast('语音已关');
    }
    syncSend();
    return mode;
  }
  function setPtt(on){
    if(mode!==2)return;
    pttDown=!!on; syncSend();
  }
  function selfMuted(){ return amMuted(); }

  return {cycleMode,setPtt,tick,onPeerStream,peerLeft,removePlayer,mapPeer,
          onMuteMsg,muteToggle,rebroadcastMutes,setMonitor,setListen,netChanged,selfMuted,onMqttAudio,
          get mode(){return mode;},get modeTxt(){return MODE_TXT[mode];},
          get monitor(){return monitor;},get listenTarget(){return listenTarget;},get mutedSet(){return mutedSet;},
          get talking(){return shouldSend();}};
}
