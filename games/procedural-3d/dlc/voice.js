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
  let monitor=false;     // 管理员监听
  const HEAR_DIST=11;    // 听得见的距离（超出静音）

  const MODE_TXT=['语音:关','语音:自动','语音:按住'];
  function track(){ return localStream&&localStream.getAudioTracks()[0]; }
  function amMuted(){ return mutedSet.has(myId); }
  function shouldSend(){
    if(mode===0||amMuted())return false;
    if(mode===1)return true;
    return pttDown;
  }
  function syncSend(){
    const t=track(); if(!t)return;
    const want=shouldSend();
    if(t.enabled!==want)t.enabled=want;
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
    if(pl)playerPids.delete(pl);
    pidMap.delete(pid);
  }
  function removePlayer(pl){
    const pid=playerPids.get(pl);
    if(pid)peerLeft(pid);
  }
  function mapPeer(pid,playerId){
    if(!pid||!playerId)return;
    const old=pidMap.get(pid);
    if(old&&old!==playerId)playerPids.delete(old);
    pidMap.set(pid,playerId);
    const e=peers.get(pid);
    if(e)e.playerId=playerId;
    if(!playerPids.has(playerId))playerPids.set(playerId,pid);
  }

  // ---------- 就近音量 ----------
  function tick(){
    const [mx,mz]=getPlayerPos();
    const mon=monitor&&isAdmin();
    peers.forEach(e=>{
      let v=0;
      if(mon)v=1;
      else{
        const pos=e.playerId&&getRemotePos(e.playerId);
        if(pos){
          const d=Math.hypot(pos[0]-mx,pos[1]-mz);
          v=d<HEAR_DIST?Math.pow(1-d/HEAR_DIST,1.4):0;
        }
      }
      if(e.audioEl.volume!==v)e.audioEl.volume=v;
    });
  }

  // ---------- 禁言 ----------
  function onMuteMsg(d){
    if(!d||!d.target)return;
    const sender=d.id;
    const ok=sender===myId||remoteRoles[sender]==='admin'||remoteRoles[sender]==='super';
    if(!ok)return;
    if(d.muted)mutedSet.add(d.target); else mutedSet.delete(d.target);
    if(d.target===myId){
      syncSend();
      toast(d.muted?'你已被管理员禁言':'你已被解除禁言');
    }
    if(ctx.onMuteListChange)ctx.onMuteListChange();
  }
  function muteToggle(target){
    if(!isAdmin()){ toast('只有管理员能禁言'); return; }
    const muted=!mutedSet.has(target);
    pub({t:'vmute',id:myId,target,muted});
    if(muted)mutedSet.add(target); else mutedSet.delete(target);
    if(ctx.onMuteListChange)ctx.onMuteListChange();
  }
  function setMonitor(v){
    if(!isAdmin()){ toast('只有管理员能开监听'); return false; }
    monitor=!!v; return monitor;
  }

  // ---------- 开关 ----------
  function cycleMode(){
    if(mode===0){
      if(!getP2P()){ toast('语音要走 P2P 线路，先点「线路」切过去'); return mode; }
      mode=1;
      ensureMic().then(ok=>{ if(ok)toast('语音已开：自动开麦，走近的人能听到'); });
    }else if(mode===1){
      mode=2; toast('语音已切到按住说话');
    }else{
      mode=0; stopMic(); toast('语音已关');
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
          onMuteMsg,muteToggle,setMonitor,netChanged,selfMuted,
          get mode(){return mode;},get modeTxt(){return MODE_TXT[mode];},
          get monitor(){return monitor;},get mutedSet(){return mutedSet;},
          get talking(){return shouldSend();}};
}
