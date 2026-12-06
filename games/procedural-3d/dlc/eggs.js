// 彩蛋包（eggs）：5个隐藏彩蛋，发现后永久记录
// 接线：import('./dlc/eggs.js') → initEggs({toast,getPlayer,isNight})
// 纯逻辑（序列匹配/角度累计/阈值判定）单独 export 供回归测试。
// 约束：不改战斗/存档/联机链路。

// ---------- 纯逻辑：按键序列匹配（↑↑↓↓←→←→） ----------
const KONAMI = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight'];
export function konamiStep(seq, code){
  const need = KONAMI[seq.length];
  if(code===need){
    const next = seq.concat([code]);
    return next.length>=KONAMI.length ? [] : next; // 完整匹配后清空，可再次触发
  }
  // 失配：若当前键恰好是序列开头则回退到前缀，否则清空
  return code===KONAMI[0] ? [code] : [];
}

// ---------- 纯逻辑：环岛判定（绕原点一圈，半径5~30米） ----------
// 累计角度变化（最短弧差），|累计|≥2π 判定环岛一圈；距离出圈则清零
export function ringStep(state, x, z){
  const r = Math.hypot(x,z);
  if(r<5||r>30) return {acc:0, prev:null, done:false};
  const ang = Math.atan2(z,x);
  if(state.prev===null) return {acc:state.acc, prev:ang, done:false};
  let d = ang - state.prev;
  while(d>Math.PI) d-=2*Math.PI;
  while(d<-Math.PI) d+=2*Math.PI;
  const acc = state.acc + d;
  return {acc, prev:ang, done:Math.abs(acc)>=2*Math.PI};
}

// ---------- 纯逻辑：彩蛋定义 ----------
export const EGGS = [
  { id:'konami',  name:'上上下下', line:'古老的秘技被你唤醒了！小岛向你致敬 🎮' },
  { id:'midnight',name:'午夜行者', line:'夜色中的独行侠，星星都在看你散步 🌙' },
  { id:'jumper',  name:'跳跃狂人', line:'50连跳！你的膝盖是钛合金做的吗 🦘' },
  { id:'ring',    name:'环岛一周', line:'绕岛一圈，你就是这座岛的第一位环游者 🧭' },
  { id:'walker',  name:'百步穿杨', line:'1000米！你的脚印已经绕出了一条传说 👣' },
];

// ---------- 浏览器初始化 ----------
export function initEggs(ctx){
  const { toast, getPlayer, isNight } = ctx;
  const KEY='qf-egg-found';
  const load=()=>{ try{ return JSON.parse(localStorage.getItem(KEY))||{} }catch(e){ return {} } };
  const save=(f)=>{ try{ localStorage.setItem(KEY,JSON.stringify(f)) }catch(e){} };
  let found = load();

  let seq=[];                       // 秘技序列
  let walkTotal=0, jumpTotal=0;     // 累计
  let ring={acc:0, prev:null};      // 环岛状态

  function discover(id){
    if(found[id]) return;
    const egg = EGGS.find(e=>e.id===id);
    if(!egg) return;
    found[id]=Date.now(); save(found);
    toast(`🥚 彩蛋「${egg.name}」：${egg.line}`);
  }

  function onKey(code){
    if(seq.length===KONAMI.length-1&&code===KONAMI[KONAMI.length-1]){ seq=konamiStep(seq,code); discover('konami'); return; }
    seq=konamiStep(seq,code);
  }
  function onEvent(type,n){
    if(type==='walk'){
      walkTotal+=n;
      if(isNight&&isNight()&&walkTotal>=100) discover('midnight');
      if(walkTotal>=1000) discover('walker');
    }
    if(type==='jump'){ jumpTotal+=n; if(jumpTotal>=50) discover('jumper'); }
  }
  function tick(){
    const [x,z]=getPlayer?getPlayer():[0,0];
    const r=ringStep(ring,x,z);
    ring={acc:r.acc, prev:r.prev};
    if(r.done) discover('ring');
  }

  return { onKey, onEvent, tick, getFound:()=>Object.keys(found) };
}
