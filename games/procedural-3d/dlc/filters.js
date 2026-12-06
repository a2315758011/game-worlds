// 美术滤镜包（filters）：6种全屏滤镜 / 循环切换 / 偏好记忆
// 接线：import('./dlc/filters.js') → initFilters({renderer, toast})
//   返回 { setFilter(name), getFilter(), cycle() }
// 纯逻辑（滤镜定义表/循环顺序）单独 export 供测试，不依赖 THREE/DOM。
// 存储：localStorage 前缀 qf-filter-（key: qf-filter-cur）；不碰战斗/存档/联机链路。

// ---------- 纯逻辑：滤镜定义表（css 作用于 renderer.domElement.style.filter） ----------
export const FILTERS = [
  { id:'none',    name:'原色', css:'' },
  { id:'warm',    name:'暖阳', css:'sepia(.28) saturate(1.25) brightness(1.05)' },
  { id:'cold',    name:'冷冽', css:'hue-rotate(18deg) saturate(1.1) brightness(1.02) contrast(1.06)' },
  { id:'mono',    name:'黑白', css:'grayscale(1) contrast(1.12)' },
  { id:'retro',   name:'怀旧', css:'sepia(.55) contrast(.94) saturate(.85) brightness(1.03)' },
  { id:'night',   name:'夜视', css:'hue-rotate(80deg) saturate(1.6) brightness(.82) contrast(1.25)' },
];

// ---------- 纯逻辑：循环切换（返回新滤镜 id） ----------
export function cycleFilter(curId, table){
  const t = table || FILTERS;
  if(!t.length) return curId;
  const i = t.findIndex(f=>f.id===curId);
  return t[(i+1+t.length)%t.length].id; // 未知id时 i=-1，取回第0个
}

// ---------- 存取（前缀 qf-filter-） ----------
const KEY='qf-filter-cur';
export function filterSave(store, id){
  try{ store.setItem(KEY, id); return true; }catch(e){ return false; }
}
export function filterLoad(store){
  try{ return store.getItem(KEY); }catch(e){ return null; }
}

// ---------- 浏览器初始化 ----------
export function initFilters(ctx){
  const toast = ctx.toast || (()=>{});
  const store = (typeof localStorage!=='undefined') ? localStorage : {getItem:()=>null,setItem:()=>{}};
  const el = ctx.renderer && ctx.renderer.domElement;

  let cur = null;
  const saved = filterLoad(store);
  if(saved && FILTERS.some(f=>f.id===saved)) cur = saved;

  function apply(id){
    const f = FILTERS.find(x=>x.id===id);
    if(!f) return null;
    cur = f.id;
    if(el) el.style.filter = f.css;
    filterSave(store, cur);
    return f.name;
  }

  // 恢复上次滤镜（不弹提示）
  if(cur){ const f=FILTERS.find(x=>x.id===cur); if(el) el.style.filter=f.css; }

  function setFilter(name){
    const f = FILTERS.find(x=>x.id===name||x.name===name);
    if(!f) return null;
    const n = apply(f.id);
    if(n) toast('🎨 滤镜：'+n);
    return n;
  }
  function cycle(){
    const id = cycleFilter(cur, FILTERS);
    const n = apply(id);
    if(n) toast('🎨 滤镜：'+n);
    return n;
  }
  function getFilter(){ return cur; }

  return { setFilter, getFilter, cycle };
}
