// 塔防资源管理后台 —— 超级管理员专用；普通玩家仅见已发布图鉴
// 数据分层：draft(草稿，管理员编辑) / published(已发布，全房间生效) / versions(发布历史)
import * as THREE from '../../three.module.min.js';
import { GLTFLoader } from './GLTFLoader.js';
import { MeshoptDecoder } from './meshopt_decoder.module.js';

const LS_DRAFT='gw3d_td_draft', LS_PUB='gw3d_td_pub';
const CACHE_NAME='gw3d-td-v1';
const MANIFEST_URL='./dlc/tower-defense/manifest.json';
const ANIM_SLOTS=['Idle','Walk','Run','Attack','Hurt','Death','Skill','Spawn'];
const SIZE_PRESETS=[['迷你',.5],['小型',.75],['标准',1],['大型',1.5],['巨型',2.5]];

let ctx=null; // {scene,pub,isAdmin,toast,lsGet,lsSet}
let manifest=null, draft=null, published=null;
let sub='shop', curMon=null, shopFilter={cat:'',st:''}, dlState={};

const DEFAULT_LEVELS=()=>[
  {id:'l1',name:'普通小怪',color:'#8bc34a',icon:'🐛',order:1},
  {id:'l2',name:'强化怪',color:'#03a9f4',icon:'🛡️',order:2},
  {id:'l3',name:'精英怪',color:'#9c27b0',icon:'⚔️',order:3},
  {id:'l4',name:'稀有怪',color:'#ff9800',icon:'✨',order:4},
  {id:'l5',name:'小Boss',color:'#f44336',icon:'👹',order:5},
  {id:'l6',name:'最终Boss',color:'#673ab7',icon:'💀',order:6},
];
const DEFAULT_CATS=['地面','飞行','近战','远程','机械','亡灵'];
const newMonster=(id,name)=>({id,name,levelId:'l1',cats:['地面'],
  attrs:{hp:100,atk:10,spd:1.5,aspd:1,rng:1.2,def:0,res:0,rwd:5,exp:5,beh:'近战',skills:[],fly:false,summon:false},
  models:[],cur:null,
  size:{bw:1,bh:1.6,bd:1,s:1,mx:1,my:1,mz:1},
  col:{auto:true,w:1,h:1.6,d:1,ox:0,oy:0,oz:0,barY:2},
  anim:{map:{},spd:1}});
const clone=o=>JSON.parse(JSON.stringify(o));
const uid=()=>'m'+Date.now().toString(36)+Math.floor(Math.random()*1e4).toString(36);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// 已发布配置的结构校验：网络接收（onNet）与 window.__tdPub 覆盖路径共用，残缺结构会让图鉴/发布页渲染崩溃
const validPub=c=>!!c&&typeof c==='object'&&Array.isArray(c.monsters)&&Array.isArray(c.levels)&&Array.isArray(c.cats);

function loadState(){
  draft=ctx.lsGet(LS_DRAFT,null);
  if(!draft||typeof draft!=='object')draft={};
  if(!Array.isArray(draft.levels))draft.levels=DEFAULT_LEVELS();
  if(!Array.isArray(draft.cats))draft.cats=[...DEFAULT_CATS];
  if(!Array.isArray(draft.monsters))draft.monsters=[];
  if(!Array.isArray(draft.versions))draft.versions=[];
  saveDraft();
  published=ctx.lsGet(LS_PUB,null);
  if(published&&(!Array.isArray(published.monsters)||!Array.isArray(published.levels)))published=null;
  if(window.__tdPub&&validPub(window.__tdPub)){ published=window.__tdPub; ctx.lsSet(LS_PUB,published); }
}
function saveDraft(){ ctx.lsSet(LS_DRAFT,draft); }
function savePub(){ if(published)ctx.lsSet(LS_PUB,published); }

// ---------- 资源下载（Cache API + 进度 + 校验） ----------
async function getCached(item){
  try{ const c=await caches.open(CACHE_NAME); const r=await c.match('./'+item.file.replace(/^\.\//,'')); return r||null; }catch(e){ return null; }
}
async function downloadItem(item,onPct){
  const url='./'+item.file.replace(/^\.\//,'');
  const res=await fetch(url);
  if(!res.ok)throw new Error('HTTP '+res.status);
  const total=item.size||+(res.headers.get('content-length')||0);
  let blob;
  if(res.body&&res.body.getReader){
    const reader=res.body.getReader(); const chunks=[]; let got=0;
    for(;;){ const {done,value}=await reader.read(); if(done)break;
      chunks.push(value); got+=value.length; if(onPct)onPct(total?got/total:0,got,total); }
    blob=new Blob(chunks);
  }else{ blob=await res.blob(); if(onPct)onPct(1,blob.size,blob.size); }
  if(item.size>0&&blob.size!==item.size)throw new Error(`大小校验失败(${blob.size}≠${item.size})`);
  const c=await caches.open(CACHE_NAME);
  await c.put(url,new Response(blob,{headers:{'Content-Type':'model/gltf-binary'}}));
  dlState[item.id]='ok';
}
async function deleteItem(item){
  const c=await caches.open(CACHE_NAME);
  await c.delete('./'+item.file.replace(/^\.\//,''));
  dlState[item.id]=null;
}
async function loadGLB(item){
  let buf;
  const hit=await getCached(item);
  if(hit)buf=await hit.arrayBuffer();
  else{ const res=await fetch('./'+item.file.replace(/^\.\//,'')); if(!res.ok)throw new Error('HTTP '+res.status); buf=await res.arrayBuffer(); }
  return await new Promise((ok,err)=>{ try{ const loader=new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); loader.parse(buf,'',g=>ok(g),err); }catch(e){ err(e); } });
}

// ---------- 缩略图：预览时自动截图存档，列表直接显示真实外观 ----------
const LS_THUMBS='gw3d_td_thumbs';
let thumbs={};
try{ thumbs=JSON.parse(localStorage.getItem(LS_THUMBS))||{}; }catch(e){ thumbs={}; }
function saveThumb(id,dataURL){
  if(!id||!dataURL)return;
  thumbs[id]=dataURL;
  const ks=Object.keys(thumbs);
  if(ks.length>60) ks.slice(0,ks.length-60).forEach(k=>delete thumbs[k]);
  try{ localStorage.setItem(LS_THUMBS,JSON.stringify(thumbs)); }catch(e){}
}
function swatchHtml(id){
  const th=thumbs[id];
  return th?`<div class="sw" style="background:#dde9f2;background-image:url(${th});background-size:cover;background-position:center"></div>`
           :'<div class="sw" style="background:#5b7fa6"></div>';
}

// ---------- 3D 预览器（独立小渲染器，关闭即释放） ----------
let pv=null; // {renderer,scene,cam,mixers:[],roots:[],raf,drag}
function closePreview(){
  if(!pv)return;
  cancelAnimationFrame(pv.raf);
  pv.roots.forEach(r=>pv.scene.remove(r));
  pv.renderer.dispose(); pv.renderer.forceContextLoss&&pv.renderer.forceContextLoss();
  if(pv.el&&pv.el.parentNode)pv.el.parentNode.removeChild(pv.el);
  pv=null;
}
function openPreview(items,onClose){ // items: [{item,glb}] 1~3个
  closePreview();
  const el=document.createElement('div');
  el.style.cssText='position:fixed;inset:0;z-index:9999;background:rgba(10,20,30,.92);display:flex;flex-direction:column';
  el.innerHTML=`<div style="display:flex;gap:6px;align-items:center;padding:8px 10px;color:#fff;flex-wrap:wrap">
    <b style="font-size:14px">3D 预览</b><span style="font-size:12px;opacity:.7">拖动旋转 · 滚轮/双指缩放</span>
    <span style="flex:1"></span><button id="pvClose" style="padding:6px 14px">关闭</button></div>
    <div id="pvClips" style="display:flex;gap:6px;padding:0 10px 6px;flex-wrap:wrap"></div>
    <div id="pvCanvas" style="flex:1;position:relative"></div>`;
  document.body.appendChild(el);
  el.querySelector('#pvClose').onclick=()=>{ closePreview(); onClose&&onClose(); };
  const holder=el.querySelector('#pvCanvas');
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.setSize(holder.clientWidth,holder.clientHeight);
  holder.appendChild(renderer.domElement);
  const scene=new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff,0x445566,2.2));
  const sun=new THREE.DirectionalLight(0xffffff,2.0); sun.position.set(3,6,4); scene.add(sun);
  const grid=new THREE.GridHelper(10,10,0x88aacc,0x446688); scene.add(grid);
  const cam=new THREE.PerspectiveCamera(45,holder.clientWidth/holder.clientHeight,.01,100);
  let radius=4,theta=.6,phi=1.0;
  const look=new THREE.Vector3(0,.8,0);
  const updCam=()=>{ cam.position.set(look.x+radius*Math.sin(phi)*Math.cos(theta),look.y+radius*Math.cos(phi),look.z+radius*Math.sin(phi)*Math.sin(theta)); cam.lookAt(look); };
  updCam();
  // 交互
  let px=0,py=0,pinch=0;
  renderer.domElement.addEventListener('pointerdown',e=>{ px=e.clientX;py=e.clientY; renderer.domElement.setPointerCapture(e.pointerId); });
  renderer.domElement.addEventListener('pointermove',e=>{
    if(e.buttons||e.pressure>0){ theta+=(e.clientX-px)*.01; phi=Math.max(.15,Math.min(1.5,phi+(e.clientY-py)*.01)); px=e.clientX;py=e.clientY; updCam(); }
  });
  renderer.domElement.addEventListener('wheel',e=>{ e.preventDefault(); radius=Math.max(.5,Math.min(30,radius+e.deltaY*.01)); updCam(); },{passive:false});
  renderer.domElement.addEventListener('touchmove',e=>{
    if(e.touches.length===2){ const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
      if(pinch)radius=Math.max(.5,Math.min(30,radius*(pinch/d))); pinch=d; updCam(); }
  },{passive:true});
  renderer.domElement.addEventListener('touchend',()=>{pinch=0;});
  const mixers=[];
  const roots=[];
  const n=items.length;
  items.forEach((it,i)=>{
    const root=it.glb.scene;
    // 自动包围盒 → 归一化摆放（预览用，不影响游戏配置）
    const box=new THREE.Box3().setFromObject(root);
    const h=Math.max(box.max.y-box.min.y,.01), ctr=box.getCenter(new THREE.Vector3());
    root.position.sub(ctr); root.position.x+=(i-(n-1)/2)*Math.max(h*1.2,1.2);
    root.position.y+=h/2;
    if(n>1){ const lbl=makeTag(it.item.name); lbl.position.set(root.position.x,h*1.15,0); scene.add(lbl); }
    scene.add(root); roots.push(root);
    if(it.glb.animations&&it.glb.animations.length){ const mx=new THREE.AnimationMixer(root); mixers.push({mx,root,clips:it.glb.animations}); }
  });
  // 动画按钮（取第一个有动画的模型）
  const withAnim=mixers[0];
  const clipBar=el.querySelector('#pvClips');
  if(withAnim){
    items[0].glb.animations.forEach((clip,ci)=>{
      const b=document.createElement('button'); b.textContent=clip.name||('片段'+ci);
      b.onclick=()=>{ clipBar.querySelectorAll('button').forEach(x=>x.style.background='');
        b.style.background='#7ab648';
        mixers.forEach(m=>{ m.mx.stopAllAction();
          const c2=m.clips[ci]||m.clips.find(x=>x.name===clip.name);
          if(c2){ const a=m.mx.clipAction(c2); a.reset(); a.play(); } }); };
      clipBar.appendChild(b);
    });
  }else clipBar.innerHTML='<span style="color:#9ab;font-size:12px;padding:4px 10px">该模型无动画片段</span>';
  const clock=new THREE.Clock();
  const loop=()=>{ pv&&(pv.raf=requestAnimationFrame(loop)); const dt=clock.getDelta(); mixers.forEach(m=>m.mx.update(dt)); renderer.render(scene,cam); };
  pv={el,renderer,scene,cam,mixers,roots,raf:0};
  loop();
  // 预览打开约1秒后截图，作为商城列表缩略图（真实外观，替代纯色块）
  setTimeout(()=>{
    if(!pv||pv.renderer!==renderer)return;
    try{
      renderer.render(scene,cam);
      const src=renderer.domElement;
      const c=document.createElement('canvas'); c.width=c.height=112;
      const g=c.getContext('2d');
      const s=Math.min(src.width,src.height);
      g.drawImage(src,(src.width-s)/2,(src.height-s)/2,s,s,0,0,112,112);
      items.forEach(it=>{ if(it&&it.item&&it.item.id) saveThumb(it.item.id,c.toDataURL('image/jpeg',.72)); });
    }catch(e){}
  },1000);
}
function makeTag(text){
  const cv=document.createElement('canvas'); cv.width=256; cv.height=64;
  const c=cv.getContext('2d'); c.fillStyle='rgba(0,0,0,.55)'; c.fillRect(0,0,256,64);
  c.fillStyle='#fff'; c.font='28px sans-serif'; c.textAlign='center'; c.fillText(text,128,42);
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv),depthTest:false}));
  sp.scale.set(1.6,.4,1); return sp;
}

// ---------- 测试场景（在游戏世界里试放怪物走格子） ----------
let testers=[];
function disposeTree(root){ // 测试怪为独立加载的 GLB，移除时遍历释放几何体/材质/贴图
  root.traverse(o=>{
    if(o.geometry)o.geometry.dispose();
    const mats=Array.isArray(o.material)?o.material:(o.material?[o.material]:[]);
    mats.forEach(m=>{
      Object.values(m).forEach(v=>{ if(v&&v.isTexture)v.dispose(); });
      m.dispose();
    });
  });
}
function tick(dt){
  testers=testers.filter(t=>{
    t.t+=dt;
    if(t.t>1.0){ t.t=0; t.step++; t.root.position.x+=2; }
    if(t.mixer)t.mixer.update(dt);
    if(t.step>6){ ctx.scene.remove(t.root); disposeTree(t.root); return false; }
    return true;
  });
}
function testMonster(mon){
  const item=manifest&&manifest.items.find(i=>i.id===mon.cur);
  if(!item){ ctx.toast('该怪物还没设置当前模型'); return; }
  // 优先走真实战斗流程：会追击玩家、能被技能打、有血条
  let ok=false;
  try{ ok=!!(window.__tdSpawnOne&&window.__tdSpawnOne(mon)); }catch(e){ ok=false; }
  if(ok){ ctx.toast('测试怪已按实战流程放入：它会追人，用技能打它试试'); return; }
  spawnMonster(mon,item,playerSpawnSpot());
}
function playerSpawnSpot(){ // 玩家旁边开走
  return {x:0,z:0};
}
function spawnMonster(mon,item,spot){
  loadGLB(item).then(glb=>{
    const root=glb.scene;
    applySize(root,mon.size);
    root.position.set(spot.x,0,spot.z);
    ctx.scene.add(root);
    let mixer=null;
    const idleName=mon.anim.map.Idle;
    if(idleName&&glb.animations.length){ mixer=new THREE.AnimationMixer(root);
      const clip=glb.animations.find(a=>a.name===idleName)||glb.animations[0];
      const act=mixer.clipAction(clip); act.play(); }
    // 碰撞框可视化
    const cw=mon.col.auto?mon.size.bw*mon.size.s*mon.size.mx:mon.col.w;
    const ch=mon.col.auto?mon.size.bh*mon.size.s*mon.size.my:mon.col.h;
    const cd=mon.col.auto?mon.size.bd*mon.size.s*mon.size.mz:mon.col.d;
    const helper=new THREE.Box3Helper(new THREE.Box3(
      new THREE.Vector3(-cw/2,0,-cd/2),new THREE.Vector3(cw/2,ch,cd/2)),0xff5533);
    root.add(helper);
    const tag=makeTag(mon.name+' · 测试'); tag.position.set(0,ch+.5,0); root.add(tag);
    testers.push({root,mixer,t:0,step:0});
    ctx.toast('测试怪已放入世界，沿格子直走后自动消失');
  }).catch(()=>ctx.toast('模型加载失败'));
}
function applySize(root,size){
  // 自动归一化：先量模型原始尺寸，再缩放到目标大小（与 combat.js 同一套逻辑）
  root.scale.set(1,1,1);
  root.updateMatrixWorld(true);
  const raw=new THREE.Box3().setFromObject(root);
  const rw=Math.max(1e-6,raw.max.x-raw.min.x), rh=Math.max(1e-6,raw.max.y-raw.min.y), rd=Math.max(1e-6,raw.max.z-raw.min.z);
  root.scale.set(size.bw*size.s*size.mx/rw, size.bh*size.s*size.my/rh, size.bd*size.s*size.mz/rd);
  // 地面锚点：按包围盒贴地，防穿地/悬空
  root.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(root);
  root.position.y-=box.min.y;
}

// ---------- 发布与同步 ----------
function publish(){
  const snap={levels:clone(draft.levels),cats:[...draft.cats],monsters:clone(draft.monsters)};
  draft.versions.push({ts:Date.now(),data:snap});
  if(draft.versions.length>20)draft.versions=draft.versions.slice(-20);
  published={at:Date.now(),...snap};
  saveDraft(); savePub();
  ctx.pub({t:'tdcfg',c:published});
  ctx.toast('已发布，全房间生效');
}
function rollback(idx){
  const v=draft.versions[idx]; if(!v)return;
  draft.levels=clone(v.data.levels); draft.cats=[...v.data.cats]; draft.monsters=clone(v.data.monsters);
  saveDraft(); ctx.toast('已回滚到 '+new Date(v.ts).toLocaleString('zh-CN')+'（需重新发布才生效）');
}
function onNet(c){ if(validPub(c)){ published=c; savePub(); } }
function addCat(name){ // 新增分类：去空白、查重
  const c=String(name==null?'':name).trim();
  if(!c||draft.cats.includes(c))return false;
  draft.cats.push(c); saveDraft(); return true;
}
function removeCat(i){ // 删除分类：同步清理所有怪物身上的悬空引用
  const c=draft.cats[i];
  if(c==null)return false;
  draft.cats.splice(i,1);
  draft.monsters.forEach(m=>{ if(Array.isArray(m.cats))m.cats=m.cats.filter(x=>x!==c); });
  saveDraft(); return true;
}

// ---------- UI 渲染 ----------
function levelOf(id){ return draft.levels.find(l=>l.id===id); }
function renderTD(body){
  if(!ctx.isAdmin()){
    renderDex(body,true); return;
  }
  const tabs=[['shop','资源商城'],['levels','等级'],['mon','怪物'],['size','体型'],['pub','发布']];
  body.innerHTML=`<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px">${
    tabs.map(t=>`<button data-sub="${t[0]}" style="padding:4px 10px;border-radius:8px;border:1px solid #cbd5dd;background:${sub===t[0]?'#7ab648':'#fff'};font-size:12px">${t[1]}</button>`).join('')}</div>
    <div id="tdBody"></div>`;
  body.querySelectorAll('[data-sub]').forEach(b=>b.onclick=()=>{ sub=b.dataset.sub; renderTD(body); });
  const el=body.querySelector('#tdBody');
  ({shop:renderShop,levels:renderLevels,mon:renderMonsters,size:renderSize,pub:renderPub})[sub](el);
}
function itemState(it){
  if(dlState[it.id]==='dl')return '下载中';
  return dlState[it.id]==='ok'||it._cached?'已下载':'未下载';
}
function renderShop(el){
  (async()=>{
    if(!manifest){ try{ manifest=await (await fetch(MANIFEST_URL)).json(); }catch(e){ el.innerHTML='<div class="panelTip">资源清单加载失败</div>'; return; } }
    // 标记已下载
    for(const it of manifest.items){ const hit=await getCached(it); it._cached=!!hit; }
    const cats=[...new Set(manifest.items.map(i=>i.category))];
    let h='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">';
    h+=`<select id="fCat" style="padding:4px"><option value="">全部分类</option>${cats.map(c=>`<option ${shopFilter.cat===c?'selected':''}>${esc(c)}</option>`).join('')}</select>`;
    h+=`<select id="fSt" style="padding:4px"><option value="">全部状态</option><option ${shopFilter.st==='未下载'?'selected':''}>未下载</option><option ${shopFilter.st==='已下载'?'selected':''}>已下载</option></select></div>`;
    const list=manifest.items.filter(i=>(!shopFilter.cat||i.category===shopFilter.cat)&&(!shopFilter.st||itemState(i)===shopFilter.st));
    if(!list.length)h+='<div class="panelTip">暂无符合条件的资源（等待资源收录）</div>';
    list.forEach(it=>{
      const st=itemState(it);
      h+=`<div class="skinrow">${swatchHtml(it.id)}
        <div class="info"><b>${esc(it.name)}</b><div>${esc(it.category)} · ${esc(it.license||'?')} · ${it.size?(it.size/1024).toFixed(0)+'KB':'大小未知'} · ${st}</div>
        ${it.animations&&it.animations.length?`<div style="font-size:11px;color:#789">动画: ${esc(it.animations.join('/'))}</div>`:''}</div>
        <div><button data-pv="${it.id}">预览</button>${st==='已下载'?'<button data-del2="'+it.id+'">删除</button>':`<button data-dl2="${it.id}">下载</button>`}</div></div>`;
    });
    el.innerHTML=h;
    el.querySelector('#fCat').onchange=e=>{shopFilter.cat=e.target.value;renderShop(el);};
    el.querySelector('#fSt').onchange=e=>{shopFilter.st=e.target.value;renderShop(el);};
    el.querySelectorAll('[data-pv]').forEach(b=>b.onclick=async()=>{
      const it=manifest.items.find(i=>i.id===b.dataset.pv);
      b.disabled=true; b.textContent='加载中…';
      try{ const glb=await loadGLB(it); openPreview([{item:it,glb}],()=>renderTD(document.getElementById('tdBody').parentNode)); }
      catch(e){ ctx.toast('预览失败：'+e.message); b.disabled=false; b.textContent='预览'; }
    });
    el.querySelectorAll('[data-dl2]').forEach(b=>b.onclick=async()=>{
      const it=manifest.items.find(i=>i.id===b.dataset.dl2);
      if(it.size===0){ ctx.toast('该资源文件尚未收录，无法下载'); return; }
      dlState[it.id]='dl'; b.disabled=true; b.textContent='下载中…';
      try{
        await downloadItem(it,(p,g,t)=>{ b.textContent=t?`${Math.round(p*100)}% (${(g/1024).toFixed(0)}KB/${(t/1024).toFixed(0)}KB)`:`${(g/1024).toFixed(0)}KB`; });
        ctx.toast('下载完成'); renderShop(el);
      }catch(e){ dlState[it.id]=null; ctx.toast('下载失败：'+e.message+'（可重试）'); renderShop(el); }
    });
    el.querySelectorAll('[data-del2]').forEach(b=>b.onclick=async()=>{
      const it=manifest.items.find(i=>i.id===b.dataset.del2);
      await deleteItem(it); it._cached=false; ctx.toast('已删除'); renderShop(el);
    });
  })();
}
function renderLevels(el){
  let h='<div class="panelTip">等级与分类分离：一个怪物可同时属于某等级和多个分类。</div>';
  h+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px"><b style="font-size:13px">等级</b><button id="lvAdd">+ 新增等级</button></div>';
  [...draft.levels].sort((a,b)=>a.order-b.order).forEach(l=>{
    h+=`<div class="skinrow" data-lv="${l.id}">
      <input type="color" value="${esc(l.color)}" data-lvc="${l.id}" style="width:32px;height:32px;border:none;border-radius:8px">
      <div class="info"><input value="${esc(l.name)}" data-lvn="${l.id}" style="width:110px;padding:3px 6px"><div>排序 ${l.order}</div></div>
      <div><input value="${esc(l.icon)}" data-lvi="${l.id}" style="width:36px;text-align:center;padding:3px">
      <button data-lvu="${l.id}">↑</button><button data-lvd="${l.id}">↓</button>${l.id.startsWith('l')&&draft.levels.find(x=>x.id===l.id)&&l.custom!==false?'':''}<button data-lvx="${l.id}">删</button></div></div>`;
  });
  h+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 6px"><b style="font-size:13px">分类</b><button id="catAdd">+ 新增分类</button></div>';
  draft.cats.forEach((c,i)=>{
    h+=`<div class="skinrow"><div class="info"><b>${esc(c)}</b></div><div><button data-catu="${i}">↑</button><button data-catd="${i}">↓</button><button data-catx="${i}">删</button></div></div>`;
  });
  el.innerHTML=h;
  const upd=()=>{ saveDraft(); renderLevels(el); };
  el.querySelector('#lvAdd').onclick=()=>{ const id=uid(); draft.levels.push({id,name:'新等级',color:'#888888',icon:'❓',order:draft.levels.length+1}); upd(); };
  el.querySelector('#catAdd').onclick=()=>{ const c=prompt('新分类名称'); if(!c||!c.trim())return; if(addCat(c))upd(); else ctx.toast('分类已存在'); };
  el.querySelectorAll('[data-lvn]').forEach(inp=>inp.onchange=()=>{ levelOf(inp.dataset.lvn).name=inp.value; saveDraft(); });
  el.querySelectorAll('[data-lvc]').forEach(inp=>inp.oninput=()=>{ levelOf(inp.dataset.lvc).color=inp.value; saveDraft(); });
  el.querySelectorAll('[data-lvi]').forEach(inp=>inp.onchange=()=>{ levelOf(inp.dataset.lvi).icon=inp.value; saveDraft(); });
  const move=(arr,i,d)=>{ const j=i+d; if(j<0||j>=arr.length)return; [arr[i],arr[j]]=[arr[j],arr[i]]; if(arr===draft.levels)draft.levels.forEach((l,k)=>l.order=k+1); upd(); };
  el.querySelectorAll('[data-lvu]').forEach(b=>b.onclick=()=>move(draft.levels,draft.levels.findIndex(l=>l.id===b.dataset.lvu),-1));
  el.querySelectorAll('[data-lvd]').forEach(b=>b.onclick=()=>move(draft.levels,draft.levels.findIndex(l=>l.id===b.dataset.lvd),1));
  el.querySelectorAll('[data-lvx]').forEach(b=>b.onclick=()=>{ if(draft.monsters.some(m=>m.levelId===b.dataset.lvx)){ ctx.toast('有怪物正在使用该等级，先改掉再删'); return; } draft.levels=draft.levels.filter(l=>l.id!==b.dataset.lvx); upd(); });
  el.querySelectorAll('[data-catu]').forEach(b=>b.onclick=()=>move(draft.cats,+b.dataset.catu,-1));
  el.querySelectorAll('[data-catd]').forEach(b=>b.onclick=()=>move(draft.cats,+b.dataset.catd,1));
  el.querySelectorAll('[data-catx]').forEach(b=>b.onclick=()=>{ removeCat(+b.dataset.catx); upd(); });
}
function pruneAnimMap(mon){ // 换模型后清理新模型里不存在的动画映射（模型无动画清单时不动）
  const it=manifest&&manifest.items.find(i=>i.id===mon.cur);
  const clips=(it&&it.animations)||[];
  if(!clips.length)return;
  ANIM_SLOTS.forEach(slot=>{
    const v=mon.anim.map[slot];
    if(v&&!clips.includes(v))delete mon.anim.map[slot];
  });
}
function renderMonsters(el){
  let h='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">';
  h+=`<select id="monSel" style="padding:4px;max-width:150px"><option value="">选择怪物…</option>${
    draft.monsters.map(m=>`<option value="${m.id}" ${curMon===m.id?'selected':''}>${esc(m.name)}</option>`).join('')}</select>
    <button id="monNew">+ 新建怪物</button><button id="monDel">删除</button></div><div id="monEdit"></div>`;
  el.innerHTML=h;
  el.querySelector('#monSel').onchange=e=>{ curMon=e.target.value||null; renderMonsters(el); };
  el.querySelector('#monNew').onclick=()=>{ const m=newMonster(uid(),'新怪物'); draft.monsters.push(m); curMon=m.id; saveDraft(); renderMonsters(el); };
  el.querySelector('#monDel').onclick=()=>{ if(!curMon)return; draft.monsters=draft.monsters.filter(m=>m.id!==curMon); curMon=null; saveDraft(); renderMonsters(el); };
  const mon=draft.monsters.find(m=>m.id===curMon);
  const ed=el.querySelector('#monEdit');
  if(!mon){ ed.innerHTML='<div class="panelTip">选择或新建一个怪物开始配置。换模型不会改变属性；属性、模型、体型互相独立。</div>'; return; }
  const a=mon.attrs;
  const num=(k,label,val)=>`<label style="font-size:12px">${label}<input type="number" step="any" data-at="${k}" value="${val}" style="width:70px;padding:3px 5px"></label>`;
  let s=`<div class="panelTip" style="margin-bottom:6px"><b>${esc(mon.name)}</b> 配置</div>`;
  s+=`<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px">
    <label style="font-size:12px">名称<input data-mn value="${esc(mon.name)}" style="width:90px;padding:3px 5px"></label>
    <label style="font-size:12px">等级<select data-ml style="padding:3px">${draft.levels.map(l=>`<option value="${l.id}" ${mon.levelId===l.id?'selected':''}>${esc(l.icon)}${esc(l.name)}</option>`).join('')}</select></label></div>`;
  s+='<div style="font-size:12px;margin:4px 0">分类（可多选）</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">';
  draft.cats.forEach(c=>{ s+=`<label style="font-size:12px"><input type="checkbox" data-cat="${esc(c)}" ${mon.cats.includes(c)?'checked':''}> ${esc(c)}</label>`; });
  s+='</div>';
  s+='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px">';
  s+=num('hp','生命',a.hp)+num('atk','攻击',a.atk)+num('spd','移速',a.spd)+num('aspd','攻速',a.aspd)+num('rng','射程',a.rng);
  s+=num('def','防御',a.def)+num('res','抗性',a.res)+num('rwd','奖励',a.rwd)+num('exp','经验',a.exp);
  s+=`<label style="font-size:12px">行为<input data-at="beh" value="${esc(a.beh)}" style="width:60px;padding:3px 5px"></label>`;
  s+='</div>';
  s+=`<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:6px;font-size:12px">
    <label><input type="checkbox" data-at="fly" ${a.fly?'checked':''}> 飞行</label>
    <label><input type="checkbox" data-at="summon" ${a.summon?'checked':''}> 可召唤</label>
    <label>技能(逗号分隔)<input data-at="skills" value="${esc(a.skills.join(','))}" style="width:150px;padding:3px 5px"></label></div>`;
  // 模型
  s+='<div style="font-size:12px;margin:6px 0 4px"><b>候选模型</b>（从商城下载后在这里选用）</div>';
  const dl=manifest?manifest.items.filter(i=>i._cached||dlState[i.id]==='ok'):[];
  if(!dl.length)s+='<div class="panelTip">还没有已下载的模型资源，先去资源商城下载。</div>';
  mon.models.forEach(mid=>{
    const it=manifest&&manifest.items.find(i=>i.id===mid);
    s+=`<div class="skinrow ${mon.cur===mid?'on':''}">${swatchHtml(mid)}
      <div class="info"><b>${esc(it?it.name:mid)}</b><div>${mon.cur===mid?'当前使用':'候选'}</div></div>
      <div><button data-pvm="${mid}">预览</button>${mon.cur===mid?'':`<button data-setm="${mid}">设为当前</button>`}<button data-rmm="${mid}">移除</button></div></div>`;
  });
  if(dl.length){ s+='<div style="margin:4px 0"><select id="addModel" style="padding:4px;max-width:180px"><option value="">+ 添加已下载模型…</option>'+
    dl.filter(i=>!mon.models.includes(i.id)).map(i=>`<option value="${i.id}">${esc(i.name)}</option>`).join('')+'</select></div>'; }
  // 动画映射
  s+='<div style="font-size:12px;margin:8px 0 4px"><b>动画映射</b>（把模型片段映射到统一动作，缺失会明确显示）</div>';
  const curItem=manifest&&manifest.items.find(i=>i.id===mon.cur);
  const clips=(curItem&&curItem.animations)||[];
  ANIM_SLOTS.forEach(slot=>{
    const mapped=mon.anim.map[slot];
    s+=`<div style="display:flex;gap:6px;align-items:center;margin:2px 0;font-size:12px"><span style="width:52px">${slot}</span>
      <select data-am="${slot}" style="padding:2px;flex:1"><option value="">缺失</option>${
        (clips.length?clips:[mapped||'']).filter(Boolean).map(c=>`<option ${mapped===c?'selected':''}>${esc(c)}</option>`).join('')
      }</select>${mapped?'':'<span style="color:#c66">缺失</span>'}</div>`;
  });
  s+=`<label style="font-size:12px">播放速度<input type="number" step="0.1" data-aspd value="${mon.anim.spd}" style="width:60px;padding:3px 5px"></label>`;
  s+='<div style="margin:8px 0"><button id="monTest" class="primary">▶ 放进世界测试</button></div>';
  ed.innerHTML=s;
  // 事件
  ed.querySelector('[data-mn]').onchange=e=>{ mon.name=e.target.value||mon.name; saveDraft(); renderMonsters(el); };
  ed.querySelector('[data-ml]').onchange=e=>{ mon.levelId=e.target.value; saveDraft(); };
  ed.querySelectorAll('[data-cat]').forEach(cb=>cb.onchange=()=>{ if(cb.checked)mon.cats.push(cb.dataset.cat); else mon.cats=mon.cats.filter(c=>c!==cb.dataset.cat); saveDraft(); });
  ed.querySelectorAll('[data-at]').forEach(inp=>inp.onchange=()=>{
    const k=inp.dataset.at;
    if(k==='skills')a.skills=inp.value.split(/[,，]/).map(x=>x.trim()).filter(Boolean);
    else if(inp.type==='checkbox')a[k]=inp.checked;
    else if(inp.type==='number')a[k]=+inp.value||0;
    else a[k]=inp.value;
    saveDraft();
  });
  const addSel=ed.querySelector('#addModel');
  if(addSel)addSel.onchange=()=>{ if(addSel.value){ mon.models.push(addSel.value); if(!mon.cur)mon.cur=addSel.value; saveDraft(); renderMonsters(el); } };
  ed.querySelectorAll('[data-setm]').forEach(b=>b.onclick=()=>{ mon.cur=b.dataset.setm; pruneAnimMap(mon); saveDraft(); renderMonsters(el); });
  ed.querySelectorAll('[data-rmm]').forEach(b=>b.onclick=()=>{ mon.models=mon.models.filter(m=>m!==b.dataset.rmm); if(mon.cur===b.dataset.rmm){ mon.cur=mon.models[0]||null; pruneAnimMap(mon); } saveDraft(); renderMonsters(el); });
  ed.querySelectorAll('[data-pvm]').forEach(b=>b.onclick=async()=>{
    const it=manifest.items.find(i=>i.id===b.dataset.pvm);
    try{ const glb=await loadGLB(it); openPreview([{item:it,glb}]); }catch(e){ ctx.toast('预览失败'); }
  });
  ed.querySelectorAll('[data-am]').forEach(sel=>sel.onchange=()=>{ if(sel.value)mon.anim.map[sel.dataset.am]=sel.value; else delete mon.anim.map[sel.dataset.am]; saveDraft(); renderMonsters(el); });
  ed.querySelector('[data-aspd]').onchange=e=>{ mon.anim.spd=+e.target.value||1; saveDraft(); };
  ed.querySelector('#monTest').onclick=()=>testMonster(mon);
}
function renderSize(el){
  let h=`<select id="szSel" style="padding:4px;max-width:170px;margin-bottom:6px"><option value="">选择怪物…</option>${
    draft.monsters.map(m=>`<option value="${m.id}" ${curMon===m.id?'selected':''}>${esc(m.name)}</option>`).join('')}</select><div id="szEdit"></div>`;
  el.innerHTML=h;
  el.querySelector('#szSel').onchange=e=>{ curMon=e.target.value||null; renderSize(el); };
  const mon=draft.monsters.find(m=>m.id===curMon);
  const ed=el.querySelector('#szEdit');
  if(!mon)return;
  const z=mon.size,c=mon.col;
  const fin=(b,s,m)=>+(b*s*m).toFixed(2);
  const inp=(k,label,val,st)=>`<label style="font-size:12px;flex:1;min-width:88px">${label}<input type="number" step="0.01" data-${st}="${k}" value="${val}" style="width:100%;padding:3px 5px"></label>`;
  let s=`<div class="panelTip"><b>${esc(mon.name)}</b> 体型与碰撞（最终尺寸 = 基础 × 整体 × 轴倍率，单位米；模型原始大小会自动归一化，填多少米就是多少米）</div>`;
  s+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">'+SIZE_PRESETS.map(p=>`<button data-preset="${p[1]}">${p[0]}</button>`).join('')+'</div>';
  s+='<div style="font-size:12px;margin:4px 0"><b>基础尺寸（米）</b></div><div style="display:flex;gap:6px;flex-wrap:wrap">';
  s+=inp('bw','宽',z.bw,'z')+inp('bh','高',z.bh,'z')+inp('bd','深',z.bd,'z')+'</div>';
  s+='<div style="font-size:12px;margin:6px 0 2px"><b>整体倍率</b></div><div style="display:flex;gap:6px;flex-wrap:wrap">'+inp('s','倍率',z.s,'z')+'</div>';
  s+='<div style="font-size:12px;margin:6px 0 2px"><b>XYZ 轴独立倍率</b></div><div style="display:flex;gap:6px;flex-wrap:wrap">'+inp('mx','X宽',z.mx,'z')+inp('my','Y高',z.my,'z')+inp('mz','Z深',z.mz,'z')+'</div>';
  s+=`<div style="font-size:12px;margin:8px 0;padding:6px 8px;background:#eef6e8;border-radius:8px">
    最终：宽 <b>${fin(z.bw,z.s,z.mx)}</b> × 高 <b>${fin(z.bh,z.s,z.my)}</b> × 深 <b>${fin(z.bd,z.s,z.mz)}</b> 米</div>`;
  s+='<div style="margin:4px 0"><button id="szAuto">查看模型原始尺寸</button> <button id="szReset">恢复默认</button> <button id="szCopy">复制到…</button></div>';
  // 碰撞体
  s+='<div style="font-size:12px;margin:10px 0 4px"><b>碰撞体</b></div>';
  s+=`<label style="font-size:12px"><input type="checkbox" data-col="auto" ${c.auto?'checked':''}> 自动跟随模型尺寸</label>`;
  s+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0">';
  s+=inp('w','碰撞宽',c.w,'c')+inp('h','碰撞高',c.h,'c')+inp('d','碰撞深',c.d,'c')+'</div>';
  s+='<div style="display:flex;gap:6px;flex-wrap:wrap">'+inp('ox','中心X偏移',c.ox,'c')+inp('oy','中心Y偏移',c.oy,'c')+inp('oz','中心Z偏移',c.oz,'c')+inp('barY','血条高度',c.barY,'c')+'</div>';
  s+='<div style="margin:8px 0"><button id="szTest" class="primary">▶ 测试（含碰撞框）</button></div>';
  ed.innerHTML=s;
  el.querySelector('#szSel').value=curMon;
  ed.querySelectorAll('[data-z]').forEach(inp=>inp.onchange=()=>{ z[inp.dataset.z]=+inp.value||0; saveDraft(); renderSize(el); });
  ed.querySelectorAll('[data-c]').forEach(inp=>inp.onchange=()=>{ c[inp.dataset.c]=+inp.value||0; saveDraft(); });
  ed.querySelector('[data-col="auto"]').onchange=e=>{ c.auto=e.target.checked; saveDraft(); };
  ed.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{ z.s=+b.dataset.preset; saveDraft(); renderSize(el); });
  ed.querySelector('#szAuto').onclick=async()=>{
    const it=manifest&&manifest.items.find(i=>i.id===mon.cur);
    if(!it){ ctx.toast('先给怪物设置当前模型'); return; }
    try{ const glb=await loadGLB(it); const box=new THREE.Box3().setFromObject(glb.scene);
      ctx.toast(`模型原始尺寸：${(box.max.x-box.min.x).toFixed(2)}×${(box.max.y-box.min.y).toFixed(2)}×${(box.max.z-box.min.z).toFixed(2)} 米（仅供查看，系统会自动归一化，直接填想要的大小即可）`);
    }catch(e){ ctx.toast('模型加载失败'); }
  };
  ed.querySelector('#szReset').onclick=()=>{ Object.assign(z,{bw:1,bh:1.6,bd:1,s:1,mx:1,my:1,mz:1}); Object.assign(c,{auto:true,w:1,h:1.6,d:1,ox:0,oy:0,oz:0,barY:2}); saveDraft(); renderSize(el); };
  ed.querySelector('#szCopy').onclick=()=>{
    const others=draft.monsters.filter(m=>m.id!==mon.id);
    if(!others.length){ ctx.toast('没有其他怪物'); return; }
    const name=prompt('复制体型到哪个怪物？\n'+others.map((m,i)=>`${i+1}. ${m.name}`).join('\n'));
    const idx=parseInt(name);
    if(idx>=1&&idx<=others.length){ others[idx-1].size=clone(z); others[idx-1].col=clone(c); saveDraft(); ctx.toast('已复制'); }
  };
  ed.querySelector('#szTest').onclick=()=>testMonster(mon);
}
function renderPub(el){
  let h='<div class="panelTip">发布后配置才对普通玩家生效；发布记录最多保留 20 份，可随时回滚。</div>';
  h+='<div style="margin:6px 0"><button id="pubGo" class="primary">🚀 发布当前配置</button></div>';
  if(published)h+=`<div class="panelTip">当前生效版本：${new Date(published.at).toLocaleString('zh-CN')}（${published.monsters.length} 只怪物）</div>`;
  h+='<div style="font-size:12px;margin:8px 0 4px"><b>发布历史</b></div>';
  if(!draft.versions.length)h+='<div class="panelTip">还没有发布记录</div>';
  [...draft.versions].reverse().forEach((v,ri)=>{
    const i=draft.versions.length-1-ri;
    h+=`<div class="skinrow"><div class="info"><b>${new Date(v.ts).toLocaleString('zh-CN')}</b><div>${v.data.monsters.length} 只怪物 · ${v.data.levels.length} 个等级</div></div>
      <div>${published&&published.at===v.ts?'<span style="color:#7ab648;font-size:12px">生效中</span>':''}<button data-rb="${i}">回滚</button></div></div>`;
  });
  el.innerHTML=h;
  el.querySelector('#pubGo').onclick=()=>{ if(confirm('发布当前配置？全房间玩家将看到新内容。')){ publish(); renderPub(el); } };
  el.querySelectorAll('[data-rb]').forEach(b=>b.onclick=()=>{ rollback(+b.dataset.rb); renderPub(el); });
}
// 普通玩家图鉴（只读已发布内容）
function renderDex(body,adminWaiting){
  const p=published||window.__tdPub;
  let h='<div class="panelTip">怪物图鉴'+(p?`（${new Date(p.at).toLocaleString('zh-CN')} 版）`:'（暂无已发布内容）')+'</div>';
  if(p){
    p.levels.slice().sort((a,b)=>a.order-b.order).forEach(l=>{
      const mons=p.monsters.filter(m=>m.levelId===l.id);
      if(!mons.length)return;
      h+=`<div style="margin:8px 0 4px;font-size:13px"><span style="display:inline-block;padding:1px 8px;border-radius:8px;background:${esc(l.color)};color:#fff">${esc(l.icon)} ${esc(l.name)}</span></div>`;
      mons.forEach(m=>{
        h+=`<div class="skinrow"><div class="sw" style="background:${esc(l.color)}"></div>
          <div class="info"><b>${esc(m.name)}</b><div>${(m.cats||[]).map(esc).join(' · ')}${m.attrs?` · 生命${m.attrs.hp} 攻击${m.attrs.atk}`:''}</div></div></div>`;
      });
    });
  }
  if(adminWaiting)h+='<div class="panelTip">管理功能仅限管理员。</div>';
  body.innerHTML=h;
}

// ---------- 初始化 ----------
export function initTD(c){
  ctx=c; loadState();
  window.__tdTick=tick; window.__tdOnNet=onNet;
  fetch(MANIFEST_URL).then(r=>r.json()).then(m=>{ manifest=m; }).catch(()=>{});
}
export function renderTDPanel(body,role){ renderTD(body); }
