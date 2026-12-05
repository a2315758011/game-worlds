// 每日任务与成就包（quests）：每日随机3任务 / 累计成就 / 跨天重置
// 接线：import('./dlc/quests.js') → initQuests({toast})
//   返回 { tick, onEvent(type,n), getToday, getAchievements }
// 纯逻辑（任务池/进度/完成判定/跨天/成就）单独 export 供测试，不依赖 THREE/DOM。
// 存储：localStorage 前缀 qf-quest-；不碰战斗/存档/联机链路。

// ---------- 纯逻辑：任务池与成就定义 ----------
export const QUEST_POOL = [
  { id:'chop10',  type:'chop',   n:10,  label:'砍树 x10' },
  { id:'place20', type:'place',  n:20,  label:'放置方块 x20' },
  { id:'walk100', type:'walk',   n:100, label:'行走 100 米' },
  { id:'jump20',  type:'jump',   n:20,  label:'跳跃 x20' },
  { id:'shot1',   type:'shot',   n:1,   label:'截图 x1' },
  { id:'gather5', type:'gather', n:5,   label:'采集 x5' },
];
export const ACHIEVEMENTS = [
  { id:'chop100',  type:'chop',   n:100,   label:'累计砍树 100 棵' },
  { id:'walk10km', type:'walk',   n:10000, label:'累计行走 10 公里' },
  { id:'jump500',  type:'jump',   n:500,   label:'累计跳跃 500 次' },
  { id:'place500', type:'place',  n:500,   label:'累计放置方块 500 个' },
  { id:'shot50',   type:'shot',   n:50,    label:'累计截图 50 张' },
  { id:'gather200',type:'gather', n:200,   label:'累计采集 200 次' },
  { id:'chop1000', type:'chop',   n:1000,  label:'累计砍树 1000 棵' },
  { id:'walk100km',type:'walk',   n:100000,label:'累计行走 100 公里' },
];

// ---------- 纯逻辑：随机分配3个每日任务（种子可复现） ----------
export function rollDaily(seed, pool){
  const p = pool || QUEST_POOL;
  const s = (seed>>>0) || 1;
  const picked = [];
  const used = new Set();
  let x = s;
  while(picked.length < 3 && used.size < p.length){
    x = (x*1103515245 + 12345) & 0x7fffffff;
    const i = x % p.length;
    if(!used.has(i)){ used.add(i); picked.push(p[i]); }
  }
  return picked.map(q=>({ id:q.id, type:q.type, n:q.n, label:q.label, prog:0, done:false }));
}

// ---------- 纯逻辑：进度累计与完成判定 ----------
export function applyProgress(quests, type, n){
  const doneNow = [];
  for(const q of quests){
    if(q.done || q.type!==type) continue;
    q.prog = Math.min(q.n, q.prog + n);
    if(q.prog >= q.n){ q.done = true; doneNow.push(q); }
  }
  return doneNow;
}

// ---------- 纯逻辑：成就判定（累计计数） ----------
export function checkAchievements(totals, unlocked){
  const got = [];
  for(const a of ACHIEVEMENTS){
    if(unlocked[a.id]) continue;
    if((totals[a.type]||0) >= a.n){ got.push(a); }
  }
  return got;
}

// ---------- 纯逻辑：本地日期（YYYY-MM-DD） ----------
export function localDate(d){
  const t = d || new Date();
  const p = x=>String(x).padStart(2,'0');
  return `${t.getFullYear()}-${p(t.getMonth()+1)}-${p(t.getDate())}`;
}

// ---------- 纯逻辑：跨天判定 ----------
export function isSameDay(a, b){
  return a === b;
}

// ---------- 存取（前缀 qf-quest-） ----------
const PFX='qf-quest-';
export function questSave(store, data){
  try{ store.setItem(PFX+'state', JSON.stringify(data)); return true; }catch(e){ return false; }
}
export function questLoad(store){
  try{
    const s = store.getItem(PFX+'state');
    if(!s) return null;
    const d = JSON.parse(s);
    if(typeof d!=='object'||d===null) return null;
    return {
      day: typeof d.day==='string'?d.day:'',
      totals: d.totals||{},
      unlocked: d.unlocked||{},
      quests: Array.isArray(d.quests)?d.quests:[]
    };
  }catch(e){ return null; }
}

// ---------- 浏览器初始化 ----------
export function initQuests(ctx){
  const toast = ctx.toast || (()=>{});
  const store = (typeof localStorage!=='undefined') ? localStorage : {getItem:()=>null,setItem:()=>{}};

  let totals = { chop:0, place:0, walk:0, jump:0, shot:0, gather:0 };
  let unlocked = {};
  let day = localDate();
  let quests = rollDaily(hash(day));

  // 恢复存档
  const loaded = questLoad(store);
  if(loaded){
    if(loaded.day === day){
      Object.assign(totals, loaded.totals||{});
      unlocked = loaded.unlocked||{};
      if(loaded.quests.length===3) quests = loaded.quests;
    }else{
      // 跨天：累计保留，每日任务重置
      Object.assign(totals, loaded.totals||{});
      unlocked = loaded.unlocked||{};
      quests = rollDaily(hash(day));
    }
  }
  function save(){ questSave(store, { day, totals, unlocked, quests }); }
  function hash(s){ let h=0; for(let i=0;i<s.length;i++){ h=(h*31+s.charCodeAt(i))|0; } return Math.abs(h); }

  function onEvent(type, n){
    const amt = Math.max(0, n|0);
    if(!(type in totals)) return [];
    totals[type] += amt;
    // 每日任务
    const doneNow = applyProgress(quests, type, amt);
    for(const q of doneNow) toast(`📋 任务完成：${q.label}`);
    // 成就
    const got = checkAchievements(totals, unlocked);
    for(const a of got){ unlocked[a.id]=true; toast(`🏆 成就达成：${a.label}`); }
    save();
    return doneNow;
  }

  function tick(){
    // 跨天检测（每秒由主循环驱动）
    const today = localDate();
    if(!isSameDay(today, day)){
      day = today;
      quests = rollDaily(hash(day));
      toast('🌅 新的一天，每日任务已刷新');
      save();
    }
  }

  function getToday(){ return quests.map(q=>({id:q.id,label:q.label,prog:q.prog,n:q.n,done:q.done})); }
  function getAchievements(){
    return ACHIEVEMENTS.map(a=>({id:a.id,label:a.label,done:!!unlocked[a.id],prog:Math.min(a.n,totals[a.type]||0),n:a.n}));
  }

  // ---- UI：左上角「📋任务」面板 ----
  if(typeof document!=='undefined' && !document.getElementById('questBox')){
    const box=document.createElement('div');
    box.id='questBox';
    box.style.cssText='position:fixed;left:12px;top:190px;z-index:3;display:flex;flex-direction:column;gap:6px';
    const btn=document.createElement('button');
    btn.textContent='📋任务';
    btn.style.cssText='font-size:12px;font-weight:800;padding:6px 9px;border-radius:10px;border:2px solid #e3ecdf;background:#f4faf0e8;color:#40536a;cursor:pointer;align-self:flex-start';
    const panel=document.createElement('div');
    panel.style.cssText='display:none;flex-direction:column;gap:5px;padding:10px;border:2px solid #e3ecdf;border-radius:14px;background:#fffdf0f2;box-shadow:0 6px 14px #466b7340;min-width:200px;font-size:12px';
    btn.addEventListener('click',()=>{ panel.style.display = panel.style.display==='flex'?'none':'flex'; render(); });
    box.appendChild(btn); box.appendChild(panel);
    document.body.appendChild(box);
    function render(){
      panel.innerHTML='<b style="font-size:13px">📋 今日任务</b>';
      for(const q of getToday()){
        const row=document.createElement('div');
        row.style.cssText='display:flex;justify-content:space-between;gap:8px;color:'+(q.done?'#3f9d5c':'#40536a');
        row.innerHTML=`<span>${q.done?'✓ ':'· '}${q.label}</span><b>${q.prog}/${q.n}</b>`;
        panel.appendChild(row);
      }
      const ach=document.createElement('div');
      ach.style.cssText='margin-top:6px;border-top:1px solid #e3ecdf;padding-top:6px';
      const doneAch=getAchievements().filter(a=>a.done).length;
      ach.innerHTML=`<b style="font-size:13px">🏆 成就（${doneAch}/${ACHIEVEMENTS.length}）</b>`;
      panel.appendChild(ach);
      for(const a of getAchievements()){
        const row=document.createElement('div');
        row.style.cssText='display:flex;justify-content:space-between;gap:8px;color:'+(a.done?'#c4841d':'#8a97a3');
        row.innerHTML=`<span>${a.done?'🏆 ':'· '}${a.label}</span><b>${a.prog}/${a.n}</b>`;
        panel.appendChild(row);
      }
    }
    // 面板打开期间每秒刷新
    setInterval(()=>{ if(panel.style.display==='flex')render(); }, 1000);
  }

  return { tick, onEvent, getToday, getAchievements };
}
