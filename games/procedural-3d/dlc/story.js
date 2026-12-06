// 目标与剧情包（story）：3章主线 / 连续目标 / toast播报 / 进度存档
// 接线：import('./dlc/story.js') → initStory({toast, getPlayer})
//   返回 { tick(dt), onEvent(type,n), getState, getChapters }
// 纯逻辑（章节定义/推进判定）单独 export 供测试，不依赖 THREE/DOM。
// 存储：localStorage 前缀 qf-story-；不碰战斗/存档/联机链路。

// ---------- 纯逻辑：章节与目标定义 ----------
// type 复用 quests 事件类型（chop/place/walk/jump/shot/gather），reach=到达区域（距中心半径内判定）
export const CHAPTERS = [
  {
    name:'序章 · 初到小岛',
    intro:'你在一座陌生的小岛上醒来，先四处走走看看吧。',
    goals:[
      { type:'walk',  n:50,  label:'行走 50 米', line:'先绕着出生点走一走，熟悉一下脚下这片土地。' },
      { type:'jump',  n:5,   label:'跳跃 5 次',  line:'试试空格跳一下——小岛的地形可不只是平地。' },
      { type:'gather',n:3,   label:'采集 3 次',  line:'岛上有浆果和蘑菇，走近按提示采集。' },
    ],
    outro:'序章完成！你已经不是刚上岛的萌新了。',
  },
  {
    name:'第一章 · 熟悉环境',
    intro:'小岛的秘密藏在每个角落，动手去改变它。',
    goals:[
      { type:'chop',  n:5,   label:'砍树 5 棵',  line:'选中树木拆掉它，这就是砍树——木头人也会心疼。' },
      { type:'place', n:10,  label:'放置方块 10 个', line:'把拿到的物件放到地上，开始建设你的营地。' },
      { type:'walk',  n:200, label:'累计行走 200 米', line:'走得再远一点，地图边缘也许有惊喜。' },
      { type:'shot',  n:1,   label:'截图 1 张',  line:'按 F2 拍下你的营地，纪念这一刻。' },
    ],
    outro:'第一章完成！这座岛开始有你的痕迹了。',
  },
  {
    name:'第二章 · 小岛达人',
    intro:'你已经掌握了小岛的生存法则，向达人进阶。',
    goals:[
      { type:'gather',n:10,  label:'累计采集 10 次', line:'浆果种下去还能再长，可持续采集才是达人之道。' },
      { type:'jump',  n:30,  label:'累计跳跃 30 次', line:'跳得越多，离云越近（大概）。' },
      { type:'place', n:30,  label:'累计放置 30 个', line:'营地板房初具规模，继续扩建！' },
      { type:'chop',  n:15,  label:'累计砍树 15 棵', line:'木材储备拉满，你就是小岛首席樵夫。' },
    ],
    outro:'第二章完成！「小岛达人」称号授予你——但这座岛的故事才刚刚开始。',
  },
];

// ---------- 纯逻辑：推进判定 ----------
// state: { ch, gi, prog } ；event: {type, n} ；返回 { state, doneGoals:[{label}], chapterDone:name, allDone:bool, announce?:{kind,text} }
export function storyAdvance(state, event, chapters){
  const c = chapters || CHAPTERS;
  const s = { ch: state.ch|0, gi: state.gi|0, prog: state.prog|0 };
  const out = { state:s, doneGoals:[], chapterDone:null, allDone:false, announce:null };
  if(s.ch >= c.length) { out.allDone = true; return out; }
  const chap = c[s.ch];
  const goal = chap.goals[s.gi];
  if(!goal) return out;
  if(event.type !== goal.type) return out;
  s.prog += Math.max(0, event.n|0);
  if(s.prog >= goal.n){
    out.doneGoals.push({ label:goal.label });
    s.gi += 1; s.prog = 0;
    if(s.gi >= chap.goals.length){
      out.chapterDone = chap.name;
      s.ch += 1; s.gi = 0;
      if(s.ch >= c.length){ out.allDone = true; }
      else { out.announce = { kind:'intro', text: c[s.ch].intro }; }
    } else {
      out.announce = { kind:'goal', text: chap.goals[s.gi].line };
    }
  }
  return out;
}

// ---------- 纯逻辑：reach 目标判定（距中心半径内） ----------
export function reachCheck(x, z, radius){
  return Math.hypot(x, z) <= (radius||50);
}

// ---------- 存取（前缀 qf-story-） ----------
const PFX='qf-story-';
export function storySave(store, data){
  try{ store.setItem(PFX+'state', JSON.stringify(data)); return true; }catch(e){ return false; }
}
export function storyLoad(store){
  try{
    const s = store.getItem(PFX+'state');
    if(!s) return null;
    const d = JSON.parse(s);
    if(typeof d!=='object'||d===null) return null;
    return { ch:d.ch|0, gi:d.gi|0, prog:d.prog|0 };
  }catch(e){ return null; }
}

// ---------- 浏览器初始化 ----------
export function initStory(ctx){
  const toast = ctx.toast || (()=>{});
  const store = (typeof localStorage!=='undefined') ? localStorage : {getItem:()=>null,setItem:()=>{}};

  let state = { ch:0, gi:0, prog:0 };
  const loaded = storyLoad(store);
  if(loaded) state = loaded;

  // 首次进入播报序章
  if(state.ch===0 && state.gi===0 && state.prog===0 && !store.getItem(PFX+'started')){
    try{ store.setItem(PFX+'started','1'); }catch(e){}
    toast('📖 ' + CHAPTERS[0].name + '：' + CHAPTERS[0].intro);
    if(CHAPTERS[0].goals[0]) toast('🎯 ' + CHAPTERS[0].goals[0].line);
  }

  function save(){ storySave(store, state); }

  function onEvent(type, n){
    if(state.ch >= CHAPTERS.length) return;
    const r = storyAdvance(state, {type, n}, CHAPTERS);
    state = r.state;
    for(const g of r.doneGoals) toast('📖 剧情目标完成：' + g.label);
    if(r.chapterDone) toast('🎉 章节完成：' + r.chapterDone);
    if(r.announce) toast('📖 ' + r.announce.text);
    save();
  }

  function tick(){
    // reach 类目标：每秒由主循环驱动（当前章节表暂无 reach，保留扩展）
    if(state.ch >= CHAPTERS.length) return;
    const goal = CHAPTERS[state.ch] && CHAPTERS[state.ch].goals[state.gi];
    if(goal && goal.type==='reach' && ctx.getPlayer){
      const [x,z] = ctx.getPlayer();
      if(reachCheck(x, z, goal.radius)) onEvent('reach', 1);
    }
  }

  function getState(){ return { ch:state.ch, gi:state.gi, prog:state.prog, done: state.ch>=CHAPTERS.length }; }
  function getChapters(){
    return CHAPTERS.map((c,i)=>({
      name:c.name,
      done: i<state.ch,
      current: i===state.ch,
      goals: c.goals.map((g,j)=>({
        label:g.label,
        done: i<state.ch || (i===state.ch && j<state.gi),
        prog: (i===state.ch && j===state.gi) ? Math.min(g.n, state.prog) : (i<state.ch||j<state.gi ? g.n : 0),
        n: g.n,
      })),
    }));
  }

  return { tick, onEvent, getState, getChapters };
}
