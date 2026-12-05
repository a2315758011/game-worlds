// 收集与经济包（economy）：金币 / 采集 / 种植 / 商店 / 图鉴
// 接线：import('./dlc/economy.js') → initEconomy({THREE,scene,toast,getPlayer,isTouch})
//   返回 {tick(dt), addCoin(n), getCoins(), getDex(), getBag()}
// 纯逻辑（价格/刷新计时/图鉴判定/存取）单独 export 供回归测试。
// 约束：不碰战斗/存档/联机链路；localStorage 前缀 qf-eco-；视觉待真机验收。
// 注意：本模块不修改 index.html，由集成者接线；按钮组竖排左侧 top:190px 以下。

// ---------- 纯逻辑：物品与价格 ----------
export const ITEMS = {
  coin:   { name:'金币',   buy:0,  sell:0, icon:'🪙' },
  berry:  { name:'浆果',   buy:5,  sell:2, icon:'🫐' },
  mushroom:{ name:'蘑菇',  buy:8,  sell:3, icon:'🍄' },
  flower: { name:'装饰花', buy:15, sell:0, icon:'🌸' },
};
export const DEX_ORDER = ['coin','berry','mushroom','flower'];
export const COIN_RESPAWN = 600;   // 金币拾取后10分钟刷新（秒）
export const BUSH_RESPAWN = 120;   // 浆果/蘑菇丛采集后2分钟刷新（秒）
export const GROW_TIME = 30;       // 种植长成30秒（秒）
export const BERRY_PER_BUSH = 3;   // 长成后结3颗浆果

export function priceOf(id, mode){
  const it = ITEMS[id];
  if(!it) return 0;
  return mode==='buy' ? it.buy : it.sell;
}
// 交易：返回 {ok, coins, msg}；coins 为调用方当前余额，函数不改余额只算账
export function trade(id, mode, coins){
  const p = priceOf(id, mode);
  if(mode==='buy'){
    if(p<=0) return {ok:false, coins, msg:'这个不能买'};
    if(coins<p) return {ok:false, coins, msg:'金币不够'};
    return {ok:true, coins:coins-p, msg:`买到 ${ITEMS[id].name}，花 ${p} 币`};
  }
  if(p<=0) return {ok:false, coins, msg:'这个不能卖'};
  return {ok:true, coins:coins+p, msg:`卖出 ${ITEMS[id].name}，得 ${p} 币`};
}

// ---------- 纯逻辑：图鉴判定 ----------
export function dexCheck(recorded){
  const have = DEX_ORDER.filter(id=>recorded[id]);
  return { count: have.length, done: have.length===DEX_ORDER.length };
}

// ---------- 纯逻辑：刷新计时 ----------
export function respawnTick(timers, id, dt, limit){
  if(!(id in timers)) return false;
  timers[id] -= dt;
  if(timers[id]<=0){ delete timers[id]; return limit>0; }
  return false;
}

// ---------- 纯逻辑：localStorage 存取（前缀 qf-eco-） ----------
const PFX='qf-eco-';
export function ecoSave(store, data){
  try{ store.setItem(PFX+'state', JSON.stringify(data)); return true; }catch(e){ return false; }
}
export function ecoLoad(store){
  try{
    const s = store.getItem(PFX+'state');
    if(!s) return null;
    const d = JSON.parse(s);
    if(typeof d!=='object'||d===null) return null;
    return { coins: Math.max(0, d.coins|0), bag: d.bag||{}, dex: d.dex||{} };
  }catch(e){ return null; }
}

// ---------- 浏览器初始化 ----------
export function initEconomy(ctx){
  const {THREE, scene, toast} = ctx;
  const isTouch = !!ctx.isTouch;
  const getPlayer = ctx.getPlayer || (()=>[0,0]);
  const MAP_R = ctx.mapRadius || 55; // 120米图半径约55-60

  // ---- 状态 ----
  let coins = 0;
  const bag = { berry:0, mushroom:0, flower:0 };
  const dex = {};
  const timers = {}; // 刷新计时器
  const planted = []; // {mesh, t, bushIdx}

  // ---- 存取 ----
  const store = (typeof localStorage!=='undefined') ? localStorage : {getItem:()=>null,setItem:()=>{}};
  const loaded = ecoLoad(store);
  if(loaded){ coins=loaded.coins; Object.assign(bag, loaded.bag); Object.assign(dex, loaded.dex); }
  function save(){ ecoSave(store, {coins, bag, dex}); }

  // ---- 金币：随机散布，旋转金片，走近自动拾取 ----
  const coinGeo = new THREE.CylinderGeometry(.32,.32,.07,18);
  const coinMat = new THREE.MeshStandardMaterial({color:0xffd44d, metalness:.7, roughness:.3, emissive:0x8a6a10});
  const coinGroup = new THREE.Group(); scene.add(coinGroup);
  const COIN_N = isTouch?28:40;
  const coinList = [];
  for(let i=0;i<COIN_N;i++){
    const m = new THREE.Mesh(coinGeo, coinMat);
    m.rotation.x = Math.PI/2;
    m.position.set((Math.random()*2-1)*MAP_R, .55, (Math.random()*2-1)*MAP_R);
    m.userData.spin = Math.random()*Math.PI*2;
    coinGroup.add(m); coinList.push(m);
  }
  function pickupCoins(){
    const [px,pz] = getPlayer();
    for(const c of coinList){
      if(c.visible && Math.hypot(c.position.x-px, c.position.z-pz) < 1.6){
        c.visible=false; coins++; recordDex('coin');
        toast('🪙 +1 金币'); save();
      }
    }
  }

  // ---- 采集：浆果丛（球+柱）与蘑菇（半球+柱） ----
  const berryMat = new THREE.MeshStandardMaterial({color:0x3f7d3a});
  const berryMat2 = new THREE.MeshStandardMaterial({color:0x7a4fd0});
  const stemMat = new THREE.MeshStandardMaterial({color:0x6b4a2e});
  const bushGroup = new THREE.Group(); scene.add(bushGroup);
  const bushes = []; // {group, kind:'berry'|'mushroom', alive, idx}
  const BUSH_N = isTouch?14:22;
  function makeBush(kind, x, z){
    const g = new THREE.Group();
    if(kind==='berry'){
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(.07,.09,.7,7), stemMat);
      stem.position.y=.35; g.add(stem);
      for(let i=0;i<3;i++){
        const b = new THREE.Mesh(new THREE.SphereGeometry(.14,8,7), kind==='berry'?berryMat:berryMat2);
        b.position.set((Math.random()-.5)*.4, .55+Math.random()*.3, (Math.random()-.5)*.4);
        g.add(b);
      }
    }else{
      const cap = new THREE.Mesh(new THREE.SphereGeometry(.3,10,7,0,Math.PI*2,0,Math.PI/2), new THREE.MeshStandardMaterial({color:0xc4544a}));
      cap.position.y=.42; g.add(cap);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(.1,.12,.4,7), new THREE.MeshStandardMaterial({color:0xe8ddc8}));
      stem.position.y=.2; g.add(stem);
    }
    g.position.set(x, 0, z);
    bushGroup.add(g);
    return g;
  }
  for(let i=0;i<BUSH_N;i++){
    const kind = i%2===0?'berry':'mushroom';
    const g = makeBush(kind, (Math.random()*2-1)*MAP_R, (Math.random()*2-1)*MAP_R);
    bushes.push({group:g, kind, alive:true, idx:i});
  }
  let nearBush = null;
  function scanBush(){
    const [px,pz] = getPlayer();
    nearBush = null;
    for(const b of bushes){
      if(!b.alive) continue;
      if(Math.hypot(b.group.position.x-px, b.group.position.z-pz) < 1.8){ nearBush = b; break; }
    }
  }
  function harvest(){
    if(!nearBush) return;
    const b = nearBush;
    b.alive=false; b.group.visible=false;
    timers['bush'+b.idx] = BUSH_RESPAWN;
    const id = b.kind;
    bag[id] = (bag[id]||0)+1;
    recordDex(id);
    toast(`${ITEMS[id].icon} 采到 ${ITEMS[id].name}（${bag[id]}）`);
    save();
    if(ctx.onGather)ctx.onGather(); // 任务包：采集计数
  }

  // ---- 种植：浆果种下 → 30秒长成 → 结3颗可再采 ----
  function plantBerry(){
    if((bag.berry||0) < 1){ toast('没有浆果可种，去采集或商店买'); return; }
    const [px,pz] = getPlayer();
    bag.berry--; save();
    const g = makeBush('berry', px, pz);
    g.scale.setScalar(0.05);
    bushes.push({group:g, kind:'berry', alive:false, idx:-1, growing:GROW_TIME, planted:true});
    toast('🌱 种下了浆果，30秒长成');
  }

  // ---- 商店面板 ----
  let shopBox=null, dexBox=null;
  if(typeof document!=='undefined'){
    const mkPanel=(id, title)=>{
      const p=document.createElement('div'); p.id=id;
      p.style.cssText='position:fixed;left:12px;top:190px;z-index:4;display:none;flex-direction:column;gap:6px;padding:12px;border:2px solid #e3ecdf;border-radius:14px;background:#fffdf0f2;box-shadow:0 6px 14px #466b7340;min-width:190px';
      document.body.appendChild(p); return p;
    };
    shopBox = mkPanel('ecoShop','商店');
    dexBox = mkPanel('ecoDex','图鉴');
    const btnStyle='font-size:12px;font-weight:800;padding:6px 9px;border-radius:10px;border:2px solid #e3ecdf;background:#f4faf0e8;color:#40536a;cursor:pointer';
    const box=document.createElement('div');
    box.id='ecoBtns';
    box.style.cssText='position:fixed;left:12px;top:190px;z-index:3;display:flex;flex-direction:column;gap:6px';
    const mkBtn=(txt,fn)=>{const b=document.createElement('button');b.textContent=txt;b.style.cssText=btnStyle;b.addEventListener('click',fn);box.appendChild(b);return b;};
    mkBtn('🏪商店',()=>{ shopBox.style.display = shopBox.style.display==='flex'?'none':'flex'; dexBox.style.display='none'; renderShop(); });
    mkBtn('📖图鉴',()=>{ dexBox.style.display = dexBox.style.display==='flex'?'none':'flex'; shopBox.style.display='none'; renderDex(); });
    mkBtn('🌱种浆果',plantBerry);
    document.body.appendChild(box);
    // 商店内容
    function renderShop(){
      shopBox.innerHTML = `<b style="font-size:13px">🏪 商店（金币 ${coins}）</b>`;
      for(const id of ['berry','mushroom','flower']){
        const row=document.createElement('div');
        row.style.cssText='display:flex;gap:5px;align-items:center;font-size:12px';
        row.innerHTML=`<span>${ITEMS[id].icon}${ITEMS[id].name}</span>`;
        const bb=document.createElement('button'); bb.textContent=`买${ITEMS[id].buy}币`; bb.style.cssText=btnStyle;
        bb.addEventListener('click',()=>{
          const r=trade(id,'buy',coins);
          if(!r.ok){ toast(r.msg); return; }
          coins=r.coins;
          if(id==='flower'){ bag.flower=(bag.flower||0)+1; recordDex(id); const [px,pz]=getPlayer(); plantFlower(px,pz); }
          else { bag[id]=(bag[id]||0)+1; recordDex(id); }
          toast(r.msg); save(); renderShop();
        });
        row.appendChild(bb);
        if(ITEMS[id].sell>0){
          const sb=document.createElement('button'); sb.textContent=`卖${ITEMS[id].sell}币`; sb.style.cssText=btnStyle;
          sb.addEventListener('click',()=>{
            if((bag[id]||0)<1){ toast('没有可卖的'+ITEMS[id].name); return; }
            const r=trade(id,'sell',coins);
            if(!r.ok){ toast(r.msg); return; }
            coins=r.coins; bag[id]--; toast(r.msg); save(); renderShop();
          });
          row.appendChild(sb);
        }
        shopBox.appendChild(row);
      }
      const close=document.createElement('button'); close.textContent='关闭'; close.style.cssText=btnStyle;
      close.addEventListener('click',()=>{shopBox.style.display='none';});
      shopBox.appendChild(close);
    }
    function renderDex(){
      const d=dexCheck(dex);
      dexBox.innerHTML = `<b style="font-size:13px">📖 图鉴（${d.count}/${DEX_ORDER.length}）</b>`;
      for(const id of DEX_ORDER){
        const row=document.createElement('div');
        row.style.cssText='font-size:12px;color:'+(dex[id]?'#3f9d5c':'#a5b0a8');
        row.textContent = (dex[id]?'✓ ':'？ ')+ITEMS[id].icon+' '+ITEMS[id].name;
        dexBox.appendChild(row);
      }
      if(d.done){ const t=document.createElement('div'); t.style.cssText='font-size:13px;font-weight:800;color:#c4841d'; t.textContent='🏆 图鉴完成！'; dexBox.appendChild(t); }
      const close=document.createElement('button'); close.textContent='关闭'; close.style.cssText=btnStyle;
      close.addEventListener('click',()=>{dexBox.style.display='none';});
      dexBox.appendChild(close);
    }
  }
  function recordDex(id){ dex[id]=true; }
  function plantFlower(x,z){
    if(!THREE) return;
    const g=new THREE.Group();
    const stem=new THREE.Mesh(new THREE.CylinderGeometry(.04,.05,.4,6), stemMat); stem.position.y=.2; g.add(stem);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.14,8,7), new THREE.MeshStandardMaterial({color:0xf2a0c0})); head.position.y=.46; g.add(head);
    g.position.set(x,0,z); bushGroup.add(g);
  }

  // ---- 主循环 ----
  function tick(dt){
    // 金币旋转+拾取+刷新
    for(const c of coinList){
      if(c.visible){ c.rotation.z += dt*2.2; }
      else if(timers['coin'+c.uuid]!==undefined){
        timers['coin'+c.uuid]-=dt;
        if(timers['coin'+c.uuid]<=0){ delete timers['coin'+c.uuid]; c.visible=true; }
      }
    }
    pickupCoins();
    // 丛刷新
    for(const b of bushes){
      if(!b.alive && !b.planted && b.idx>=0 && timers['bush'+b.idx]!==undefined){
        timers['bush'+b.idx]-=dt;
        if(timers['bush'+b.idx]<=0){ delete timers['bush'+b.idx]; b.alive=true; b.group.visible=true; }
      }
      if(b.growing!==undefined){
        b.growing-=dt;
        const p=Math.min(1, 1-b.growing/GROW_TIME);
        b.group.scale.setScalar(0.05+0.95*p);
        if(b.growing<=0){
          delete b.growing; b.alive=true;
          b.group.scale.setScalar(1);
          toast('🌱 浆果长成了，可以采摘');
        }
      }
    }
    scanBush();
  }

  // 键盘B种植
  if(typeof window!=='undefined'){
    addEventListener('keydown',e=>{
      if(e.target&&e.target.tagName==='INPUT')return;
      if(e.code==='KeyB')plantBerry();
    });
  }

  return {
    tick,
    addCoin:n=>{coins+=n;save();},
    getCoins:()=>coins,
    getBag:()=>bag,
    getDex:()=>dex,
    harvest, plantBerry,
  };
}
