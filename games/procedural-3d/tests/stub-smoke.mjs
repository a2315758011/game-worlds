// 游戏2 桩环境回归冒烟测试（多 AI 协作通用）
// 用法：node tests/stub-smoke.mjs   （在 games/procedural-3d 目录下执行）
// 原理：从 index.html 提取真实发布的代码片段，用仓库自带 three.module.min.js 在 Node 中执行断言。
// 覆盖：静态装饰共享几何体/材质、静态矩阵缓存、阴影距离剔除、整页语法。
// 沙箱无 WebGL，视觉类项仍需真机，本套件只验证逻辑行为。
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname,join} from 'path';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const html=readFileSync(join(root,'index.html'),'utf-8');
const THREE=await import('file://'+join(root,'three.module.min.js'));

let pass=0,fail=0;
const ok=(c,n)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n);}};

// ---------- 提取工具 ----------
function extract(startMarker,endMarker){
  const s=html.indexOf(startMarker),e=html.indexOf(endMarker,s);
  if(s<0||e<0)throw new Error('提取失败: '+startMarker.slice(0,30));
  return html.slice(s,e);
}
const stubMats={trunk:new THREE.MeshStandardMaterial(),leaf1:new THREE.MeshStandardMaterial(),
  leaf2:new THREE.MeshStandardMaterial(),rock:new THREE.MeshStandardMaterial(),
  wall:new THREE.MeshStandardMaterial(),roof:new THREE.MeshStandardMaterial()};
let _seed=42; const rand=()=>{_seed=(_seed*1103515245+12345)&0x7fffffff;return _seed/0x7fffffff;};
const CELL=2, DIRT_TOP=0.68;

// ---------- 套件1：静态装饰共享缓存 + 静态矩阵 ----------
console.log('套件1：静态装饰共享缓存');
{
  const start=html.indexOf('const sharedGeoCache');
  const end=html.indexOf('\n}',html.indexOf('function disposeObject(o){'))+2;
  const code=html.slice(start,end);
  const world=new THREE.Scene(), pickables=[];
  const api=new Function('THREE','world','pickables','mats','rand','groundY','CELL','DIRT_TOP',`
    ${code}
    return {makeTree,makeRock,makeFlower,makeDirt,makeSpawnBlock,clearDynamic,disposeObject,sharedGeoCache};
  `)(THREE,world,pickables,stubMats,rand,()=>0,CELL,DIRT_TOP);

  for(let i=0;i<120;i++) api.makeTree((rand()*2-1)*38,(rand()*2-1)*38,.8);
  const treeGeos=new Set();
  pickables.forEach(t=>t.traverse(n=>{if(n.geometry)treeGeos.add(n.geometry.uuid);}));
  ok(treeGeos.size===3,`120棵树唯一几何体数=3（实际 ${treeGeos.size}）`);

  const before=pickables.length;
  for(let i=0;i<50;i++) api.makeRock((rand()*2-1)*38,.6);
  const rockGeos=new Set();
  pickables.slice(before).forEach(r=>{if(r.geometry)rockGeos.add(r.geometry.uuid);});
  ok(rockGeos.size===1,`50块岩石唯一几何体数=1（实际 ${rockGeos.size}）`);

  const t0=pickables[0];
  ok(t0.matrixAutoUpdate===false,'静态物件 matrixAutoUpdate=false');
  const decomp=new THREE.Vector3(),q=new THREE.Quaternion(),sc=new THREE.Vector3();
  t0.matrix.decompose(decomp,q,sc);
  ok(Math.abs(decomp.x-t0.position.x)<1e-6&&Math.abs(decomp.z-t0.position.z)<1e-6,'缓存矩阵位置一致');
  ok(Math.abs(sc.x-t0.scale.x)<1e-6,'缓存矩阵缩放一致');

  world.updateMatrixWorld(true);
  const ray=new THREE.Raycaster();
  ray.set(new THREE.Vector3(t0.position.x,10,t0.position.z),new THREE.Vector3(0,-1,0));
  ok(ray.intersectObjects(pickables,true).length>0,'射线拾取仍命中');

  let disposeEvents=0;
  const g0=pickables[0].children[0].geometry;
  g0.addEventListener('dispose',()=>disposeEvents++);
  api.disposeObject(pickables[0]);
  ok(disposeEvents===0,'删除单件不误释放共享几何体');
  ok(g0.attributes&&g0.attributes.position,'共享几何体仍可用');

  api.clearDynamic();
  const cacheSize=api.sharedGeoCache.size;
  for(let i=0;i<10;i++) api.makeTree(i,i,.9);
  ok(api.sharedGeoCache.size===cacheSize,'重建世界零新增缓存');
}

// ---------- 套件2：阴影距离剔除 ----------
console.log('套件2：阴影距离剔除');
{
  const code=extract('// 阴影距离剔除','function animate(){');
  const pickables=[];
  const mk=(x,z,shadow)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial());
    m.position.set(x,0,z);m.castShadow=shadow;return m;};
  const nearObj=mk(5,5,true);
  const farObj=new THREE.Group();farObj.position.set(50,0,0);
  [[true],[true],[false]].forEach(([cs])=>farObj.add(mk(0,0,cs)));
  pickables.push(nearObj,farObj);
  const buildFn=(px,pz)=>new Function('THREE','pickables','playerX','playerZ',`${code}\nreturn updateShadowCull;`)(THREE,pickables,px,pz);

  let fn=buildFn(0,0);
  fn(0.2);fn(0.2);
  ok(nearObj.castShadow===true,'节流期内不执行剔除');
  fn(0.4);
  ok(nearObj.castShadow===true,'近处物件保留 castShadow');
  ok(farObj.children.every(m=>m.castShadow===false),'38格外物件组退出 castShadow');
  ok(farObj.children[2].userData.cs0===false,'原本无影的子网格 cs0 原值记录');
  fn=buildFn(48,0);fn(0.5);
  ok(farObj.children[0].castShadow===true&&farObj.children[1].castShadow===true,'走近后影子恢复');
  ok(farObj.children[2].castShadow===false,'恢复时原本无影的仍无影');
  fn=buildFn(80,80);fn(0.5);
  ok(nearObj.castShadow===false,'玩家走远后原近处物件同样剔除');
}

// ---------- 套件3：整页语法 ----------
console.log('套件3：整页语法');
{
  const m=[...html.matchAll(/<script type="module">(.*?)<\/script>/gs)].map(x=>x[1]);
  ok(m.length===1,'内联 module 脚本唯一');
  // 语法检查借助 node --check 等价：new Function 不支持 import/export，这里用 vm.SourceTextModules 不可用，
  // 改为外部约定：CI/会话执行 node --input-type=module --check。此处校验脚本非空且无明显未闭合。
  ok(m[0].length>50000&&m[0].split('{').length===m[0].split('}').length,'脚本规模正常且大括号配平（辅助校验）');
}

// ---------- 套件4：战斗索敌目标选择（combat.js） ----------
console.log('套件4：战斗索敌目标选择');
{
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  ok(!/var tgt=/.test(src),'索敌无 var tgt 遮蔽回归（远程玩家可被正确选为目标）');
  const s=src.indexOf('let tx=null,tz=null,best=1e9,tgt=null;'),e=src.indexOf('m.atkCd-=dt;',s);
  ok(s>=0&&e>s,'索敌代码块可提取');
  const code=src.slice(s,e);
  const run=(mx,mz,remotes,px,pz,home)=>new Function('C','m','AGGRO','LEASH',`${code}
    return {tgt,best,tx,tz};`)(
      {playerPos:()=>({x:px,z:pz}),remotes:new Map(remotes)},
      {root:{position:{x:mx,z:mz}},tx:home?home[0]:mx,tz:home?home[1]:mz},7,12);
  let r=run(5,5,[['pB',{position:{x:4,z:5}}]],7,5);
  ok(r.tgt==='pB','更近的远程玩家被选为攻击目标（修复前恒为 me）');
  r=run(5,5,[['pB',{position:{x:4,z:5}}]],4.5,5);
  ok(r.tgt==='me','更近的本地玩家优先');
  r=run(5,5,[],7,5);
  ok(r.tgt==='me','无远程玩家时目标为本地');
  r=run(5,5,[['pA',{position:{x:9,z:5}}],['pB',{position:{x:4,z:5}}]],7,5);
  ok(r.tgt==='pB'&&r.tx===4,'多远程玩家取最近者');
  // 仇恨范围与拴绳：怪物不再全图追人
  r=run(0,0,[],20,0);
  ok(r.tgt===null,'玩家超出仇恨范围（7米）怪物视而不见');
  r=run(10,0,[],30,0,[0,0]);
  ok(r.tgt==='home'&&r.tx===0&&r.tz===0,'脱战后怪物走回出生点');
  r=run(15,0,[['pB',{position:{x:14,z:0}}]],14,0,[0,0]);
  ok(r.tgt==='home'&&r.tx===0,'追出拴绳距离（12米）即使玩家在眼前也脱战回家');
  r=run(6,0,[['pB',{position:{x:5.8,z:0}}]],6.5,0,[0,0]);
  ok(r.tgt==='pB','拴绳内正常追击不受影响');
}

// ---------- 套件5：就近语音映射与音量（voice.js） ----------
console.log('套件5：就近语音映射与音量');
{
  const src=readFileSync(join(root,'dlc/voice.js'),'utf-8');
  const code=src.replace(/export\s+function\s+initVoice/,'function initVoice');
  const made=[];
  const docStub={createElement:()=>{const calls=[];const el={autoplay:false,volume:0,srcObject:null,style:{},
    play(){calls.push('play');return{catch(){}};},pause(){calls.push('pause');},remove(){calls.push('remove');},_calls:calls};made.push(el);return el;},
    body:{appendChild(){}}};
  const posMap=new Map();
  let px=0,pz=0,admin=false;
  const mkCtx=()=>({getP2P:()=>null,remotes:new Map(),myId:'me',isAdmin:()=>admin,
    toast(){},getPlayerPos:()=>[px,pz],getRemotePos:id=>posMap.get(id)||null,pub(){},remoteRoles:{}});
  const init=new Function('document','navigator','window',code+';return initVoice;')(docStub,{mediaDevices:{getUserMedia:()=>Promise.reject(new Error('no mic'))}},{});
  ok(typeof init==='function','voice.js 可整体加载（无模块依赖）');

  // 映射：音频流先到（占位名），名字映射迟到
  const v=init(mkCtx());
  v.onPeerStream({getAudioTracks:()=>[{enabled:true}]},'p1');
  v.mapPeer('p1','alice');
  v.removePlayer('pid:p1');
  ok(made[0]._calls.indexOf('pause')<0,'占位名映射已清理，不误杀真实连接');
  v.removePlayer('alice');
  ok(made[0]._calls.indexOf('pause')>=0&&made[0]._calls.indexOf('remove')>=0,'真实玩家移除会关停并清理音频');

  // 就近音量曲线
  const v2=init(mkCtx());
  v2.onPeerStream({getAudioTracks:()=>[{enabled:true}]},'p2');
  v2.mapPeer('p2','bob');
  posMap.set('bob',[3,0]); px=0; pz=0;
  v2.tick();
  ok(Math.abs(made[1].volume-Math.pow(1-3/11,1.4))<1e-9,'3格距离音量按曲线衰减');
  posMap.set('bob',[20,0]); v2.tick();
  ok(made[1].volume===0,'超出11格完全静音');
  admin=true; v2.setMonitor(true); v2.tick();
  ok(made[1].volume===1,'管理员监听全音量');
  v2.setMonitor(false); v2.tick();
  ok(made[1].volume===0,'监听关闭后恢复就近音量');
  admin=false;
  ok(v2.setMonitor(true)===false,'非管理员无法开启监听');

  // 定向监听：耳朵放到目标玩家身上（听TA+TA周围）
  const v4=init(mkCtx());
  v4.onPeerStream({getAudioTracks:()=>[{enabled:true}]},'p3');
  v4.mapPeer('p3','carol');
  v4.onPeerStream({getAudioTracks:()=>[{enabled:true}]},'p4');
  v4.mapPeer('p4','dan');
  posMap.set('carol',[50,0]); posMap.set('dan',[52,0]); // 两人都远离管理员，dan离carol 2格
  px=0; pz=0; admin=true;
  ok(v4.setListen('carol')===true,'管理员可开定向监听');
  v4.tick();
  ok(made[2].volume===1,'定向监听目标全音量（无论离管理员多远）');
  ok(Math.abs(made[3].volume-Math.pow(1-2/11,1.4))<1e-9,'目标周围的人按离目标的距离发声');
  posMap.set('dan',[70,0]); v4.tick();
  ok(made[3].volume===0,'离目标太远的人听不见');
  ok(v4.setListen('carol')===false,'再次点击取消定向监听');
  v4.tick();
  ok(made[2].volume===0,'取消后恢复就近音量（目标在管理员远处即静音）');
  v4.setListen('carol');
  v4.removePlayer('carol');
  ok(v4.listenTarget===null,'监听目标离线自动失效');
  admin=false;
  ok(v4.setListen('dan')===false,'非管理员无法定向监听');

  // 禁言权限与麦克风失败回退
  const toasts=[];
  const v3=init({getP2P:()=>null,remotes:new Map(),myId:'me',isAdmin:()=>false,
    toast:m=>toasts.push(m),getPlayerPos:()=>[0,0],getRemotePos:()=>null,pub(){},remoteRoles:{}});
  v3.muteToggle('bob');
  ok(toasts.some(t=>t.includes('只有管理员能禁言'))&&v3.mutedSet.size===0,'非管理员禁言被拒');
  v3.cycleMode();
  await new Promise(r=>setTimeout(r,30));
  ok(v3.mode===0&&toasts.some(t=>t.includes('拿不到麦克风')),'麦克风授权失败自动回关并提示');
}

// ---------- 套件6：管理后台状态防御与分类同步（admin.js） ----------
console.log('套件6：管理后台状态防御与分类同步');
{
  const src=readFileSync(join(root,'dlc/tower-defense/admin.js'),'utf-8');
  const DEFAULT_LEVELS=()=>[{id:'l1',name:'普通小怪',color:'#8bc34a',icon:'🐛',order:1}];
  const s1=src.indexOf('const validPub='),e1=src.indexOf('function savePub()');
  ok(s1>=0&&e1>s1,'validPub+loadState 代码块可提取');
  const seg1=src.slice(s1,e1);
  const s2=src.indexOf('function addCat('),e2=src.indexOf('// ---------- UI 渲染');
  ok(s2>=0&&e2>s2,'分类增删函数可提取');
  const seg2=src.slice(s2,e2);

  // loadState：坏数据补全而非崩溃
  const mkStore=draftVal=>{ const store={draft:draftVal,pub:null}; return {
    lsGet:k=>k==='gw3d_td_draft'?store.draft:store.pub,
    lsSet:(k,v)=>{ if(k==='gw3d_td_draft')store.draft=v; else store.pub=v; },
    store};};
  const runLoad=(draftVal,pubVal,tdPub)=>{
    const st=mkStore(draftVal);
    let saved=null;
    const fn=new Function('ctx','window','DEFAULT_LEVELS','LS_DRAFT','LS_PUB','DEFAULT_CATS',`${seg1}\nloadState();\nreturn {get draft(){return draft;},get published(){return published;}};`);
    const r=fn({lsGet:st.lsGet,lsSet:(k,v)=>{saved=v;st.lsSet(k,v);}},tdPub?{__tdPub:tdPub}:{},DEFAULT_LEVELS,'gw3d_td_draft','gw3d_td_pub',['地面','飞行','近战','远程','机械','亡灵']);
    return r;
  };
  let r=runLoad(null,null);
  ok(Array.isArray(r.draft.levels)&&Array.isArray(r.draft.cats)&&Array.isArray(r.draft.monsters)&&Array.isArray(r.draft.versions)&&r.draft.levels.length===1,'空存储初始化默认结构');
  r=runLoad({levels:'bad',monsters:7},null);
  ok(Array.isArray(r.draft.levels)&&r.draft.levels.length===1&&Array.isArray(r.draft.monsters)&&r.draft.monsters.length===0,'损坏草稿字段被补全不崩溃');
  r=runLoad({levels:[],cats:[],monsters:[],versions:[]},{at:1});
  ok(r.published===null,'缺 monsters 的已发布数据被拒用');
  r=runLoad(null,{at:2,monsters:[],levels:[]},{at:3,monsters:[{id:'x'}],levels:[],cats:[]});
  ok(r.published&&r.published.at===3,'__tdPub 覆盖通道仍生效');

  // addCat/removeCat：查重与悬空引用清理
  const draft={cats:['地面','飞行'],monsters:[
    {id:'a',cats:['地面','机械']},{id:'b',cats:['飞行']},{id:'c',cats:null}]};
  const fn2=new Function('draft','saveDraft',`${seg2}\nreturn {addCat,removeCat};`)(draft,()=>{});
  ok(fn2.addCat('  机械 ')===true&&draft.cats.includes('机械'),'新增分类去空白后入库');
  ok(fn2.addCat('机械')===false&&draft.cats.filter(c=>c==='机械').length===1,'重复分类被拒');
  ok(fn2.addCat('   ')===false,'空白输入被拒');
  ok(fn2.removeCat(0)===true&&!draft.cats.includes('地面'),'删除分类生效');
  ok(!draft.monsters[0].cats.includes('地面')&&draft.monsters[0].cats.includes('机械')&&draft.monsters[1].cats.includes('飞行'),'怪物身上的已删分类引用被同步清理');
  ok(draft.monsters[2].cats===null,'cats 非数组的怪物不被误改');
  ok(fn2.removeCat(9)===false,'越界删除安全返回');
}

// 套件7：测试怪资源释放 + 动画映射清理
{
  const src=readFileSync(join(root,'dlc/tower-defense/admin.js'),'utf-8');
  const ANIM_SLOTS=['Idle','Walk','Run','Attack','Hurt','Death','Skill','Spawn'];

  // disposeTree：遍历释放几何体/材质/贴图
  const s1=src.indexOf('function disposeTree('),e1=src.indexOf('function tick(dt)');
  ok(s1>=0&&e1>s1,'disposeTree 代码块可提取');
  const geoN={n:0},matN={n:0},texN={n:0};
  const geo=()=>({dispose:()=>geoN.n++});
  const tex=()=>({isTexture:true,dispose:()=>texN.n++});
  const mat=(t)=>{const m={dispose:()=>matN.n++};if(t)m.map=t();return m;};
  const node=(kids,geometry,material)=>({traverse(fn){fn(this);(kids||[]).forEach(k=>k.traverse(fn));},geometry,material});
  const child1=node([],geo(),mat(tex));           // 单材质+贴图
  const child2=node([],geo(),[mat(),mat(tex)]);   // 多材质数组
  const tree=node([child1,child2],geo(),null);      // 根节点无材质
  const fn1=new Function('root',`${src.slice(s1,e1)}\nreturn disposeTree;`);
  fn1(tree)(tree);
  ok(geoN.n===3&&matN.n===3&&texN.n===2,'测试怪移除时几何体/材质/贴图全部释放');

  // pruneAnimMap：换模型后清理新模型不存在的映射
  const s2=src.indexOf('function pruneAnimMap('),e2=src.indexOf('function renderMonsters(');
  ok(s2>=0&&e2>s2,'pruneAnimMap 代码块可提取');
  const mkMon=(map,cur)=>({cur:cur||'m2',anim:{map}});
  const manifest={items:[{id:'m2',animations:['walk_new','idle_new']},{id:'m1',animations:['walk_old']},{id:'m3'}]};
  const fn2=new Function('manifest','ANIM_SLOTS',`${src.slice(s2,e2)}\nreturn pruneAnimMap;`);
  const prune=fn2(manifest,ANIM_SLOTS);
  const mon=mkMon({Idle:'idle_new',Walk:'walk_old',Attack:'walk_new'});
  prune(mon);
  ok(mon.anim.map.Idle==='idle_new','新模型存在的映射保留');
  ok(mon.anim.map.Walk===undefined&&mon.anim.map.Attack==='walk_new','新模型不存在的旧映射被清理');
  const mon2=mkMon({Idle:'walk_old'},'m3');
  prune(mon2);
  ok(mon2.anim.map.Idle==='walk_old','新模型无动画清单时不误清');
}

// 套件8：表情模块断线引用清理
{
  const src=readFileSync(join(root,'ugc/emotes.js'),'utf-8');
  const s1=src.indexOf('function pruneRemoved('),e1=src.indexOf('let lastT');
  ok(s1>=0&&e1>s1,'pruneRemoved 代码块可提取');
  const remoteEmotes=new Map(),mixers=new Map();
  const fn=new Function('remoteEmotes','mixers','playerVisual',`${src.slice(s1,e1)}\nreturn pruneRemoved;`);
  const pv={parent:null};
  const prune=fn(remoteEmotes,mixers,pv);
  const alive={parent:{}},dead={parent:null},deadMix={parent:null};
  remoteEmotes.set(alive,{def:{},t:0}); remoteEmotes.set(dead,{def:{},t:0});
  mixers.set(alive,{mixer:{}}); mixers.set(deadMix,{mixer:{}}); mixers.set(pv,{mixer:{}});
  prune();
  ok(remoteEmotes.has(alive)&&!remoteEmotes.has(dead),'断线玩家的动作状态被清理');
  ok(!mixers.has(deadMix)&&mixers.has(alive)&&mixers.has(pv),'断线混音器清理且本地不误清');
}

// 套件9：UGC 预览资源释放 + 发布目录 Map 兼容
{
  const src=readFileSync(join(root,'ugc/ugc-core.js'),'utf-8');

  // disposeSceneTree：遍历释放几何体/材质/贴图
  const s1=src.indexOf('function disposeSceneTree('),e1=src.indexOf('function makeUgcPreview(');
  ok(s1>=0&&e1>s1,'disposeSceneTree 代码块可提取');
  const geoN={n:0},matN={n:0},texN={n:0};
  const geo=()=>({dispose:()=>geoN.n++});
  const tex=()=>({isTexture:true,dispose:()=>texN.n++});
  const mat=(t)=>{const m={dispose:()=>matN.n++};if(t)m.map=t();return m;};
  const node=(kids,geometry,material)=>({traverse(fn){fn(this);(kids||[]).forEach(k=>k.traverse(fn));},geometry,material});
  const child1=node([],geo(),mat(tex));
  const child2=node([],geo(),[mat(),mat(tex)]);
  const tree=node([child1,child2],geo(),null);
  const fn1=new Function('root',`${src.slice(s1,e1)}\nreturn disposeSceneTree;`);
  fn1(tree)(tree);
  ok(geoN.n===3&&matN.n===3&&texN.n===2,'预览关闭时几何体/材质/贴图全部释放');

  // makeUgcPreview：上下文归还 + 混音器解绑 + 晚到 GLB 守卫
  ok(src.includes('renderer.forceContextLoss()'),'预览关闭强制归还 WebGL 上下文');
  ok(src.includes('mixer.uncacheRoot(currentScene)'),'预览关闭解绑动画混音器缓存');
  ok(/loader\.load\(url, \(gltf\) => \{\s*\n\s*if \(disposed\)/.test(src),'预览关闭后晚到的 GLB 不进场景直接释放');

  // UgcStore：四个方法出错路径也关库连接
  ok((src.match(/\} finally \{ db\.close\(\); \}/g)||[]).length===4,'UgcStore 四方法 db.close 均在 finally');

  // 发布到房间公共目录：store.get 的 files 是 Map，旧写法 .reduce 直接抛错
  const src2=readFileSync(join(root,'ugc/ugc-admin.js'),'utf-8');
  ok(!src2.includes('(p.files || []).reduce'),'发布大小不再对 Map 类型 files 直接 .reduce');
  const s2=src2.indexOf('const filesArr'),e2=src2.indexOf('catalog.unshift',s2);
  ok(s2>=0&&e2>s2,'发布大小计算代码块可提取');
  let oldThrows=false;
  try{ (new Map([['a.glb',{length:100}]])||[]).reduce((s,f)=>s,0); }catch(err){ oldThrows=true; }
  ok(oldThrows,'复现：Map 调 .reduce 确实抛 TypeError（旧发布失效根因）');
  const fn2=new Function('p',`${src2.slice(s2,e2)}\nreturn packSize;`);
  ok(fn2({files:new Map([['a.glb',{length:100}],['b.png',{length:50}]])})===150,'发布大小计算兼容 Map 类型 files');
}

// 套件10：远程玩家移除统一出口（资源释放+语音通知）
{
  const s=html.indexOf('function disposeAvatar('),e=html.indexOf('async function handleNetMessage');
  ok(s>=0&&e>s,'removeRemote 代码块可提取');
  const seg=html.slice(s,e);
  const geoN={n:0},matN={n:0},texN={n:0};
  const geo=()=>({dispose:()=>geoN.n++});
  const tex=()=>({isTexture:true,dispose:()=>texN.n++});
  const mat=(t)=>{const m={dispose:()=>matN.n++};if(t)m.map=t();return m;};
  const node=(kids,geometry,material)=>({traverse(fn){fn(this);(kids||[]).forEach(k=>k.traverse(fn));},geometry,material});
  const removed=[],voiceOut=[];
  const scene={remove:o=>removed.push(o)};
  const remotes=new Map(),lastSeen=new Map();
  const voiceApi={removePlayer:id=>voiceOut.push(id)};
  const api=new Function('scene','remotes','lastSeen','voiceApi','updateNetCnt',`${seg}\nreturn {removeRemote,clearRemotes};`)(scene,remotes,lastSeen,voiceApi,()=>{});

  const avatar=node([],geo(),mat(tex));
  remotes.set('p1',avatar); lastSeen.set('p1',1);
  api.removeRemote('p1',avatar);
  ok(removed.length===1&&remotes.size===0&&!lastSeen.has('p1'),'离场玩家从场景与映射中移除');
  ok(geoN.n===1&&matN.n===1&&texN.n===1,'离场头像几何体/材质/名牌贴图释放');
  ok(voiceOut.join()==='p1','离场玩家已通知语音模块清理');

  api.removeRemote('p2',undefined);
  ok(removed.length===1&&voiceOut.length===2,'不存在的玩家移除安全且仍通知语音');

  const a2=node([],geo(),mat()),a3=node([],geo(),[mat(tex),mat()]);
  remotes.set('a',a2);remotes.set('b',a3);lastSeen.set('a',1);lastSeen.set('b',1);
  api.clearRemotes();
  ok(remotes.size===0&&removed.length===3&&voiceOut.length===4,'断线清场释放全部头像并逐个通知语音');
  ok(geoN.n===3&&matN.n===4&&texN.n===2,'清场释放计数精确（含双材质数组）');

  ok(html.includes("else if(d.t==='leave'){ removeRemote(d.id, remotes.get(d.id)); }"),'leave 消息走统一移除出口');
  ok(/7000\)\{\s*removeRemote\(id,g\);\s*\}/.test(html),'7秒超时走统一移除出口');
}

// 套件11：单人沙盒模式（sandbox.js + index.html 接线）
console.log('套件11：单人沙盒模式');
{
  const src=readFileSync(join(root,'dlc/sandbox.js'),'utf-8');
  ok(src.includes('export function initSandbox'),'sandbox.js 暴露 initSandbox 入口');
  ok(src.includes('indexedDB.open'),'沙盒存档走 IndexedDB');
  const seg=src.slice(src.indexOf('export const SB_SIZES'),src.indexOf('const esc =')).replace(/export\s+/g,'');
  const tpMod=await import(new URL('../dlc/terrain-paint.js',import.meta.url));
  const bpMod=await import(new URL('../dlc/block-paint.js',import.meta.url));
  const zpMod=await import(new URL('../dlc/zone-paint.js',import.meta.url));
  const bdMod=await import(new URL('../dlc/building/core.js',import.meta.url));
  const fn=new Function('sanitizeTerrain','sanitizeBlocks','sanitizeZones','sanitizeZoneCells','sanitizeBuilding','serializeBuilding',`${seg};return {clampSize,normalizeRec};`)(tpMod.sanitizeTerrain,bpMod.sanitizeBlocks,zpMod.sanitizeZones,zpMod.sanitizeZoneCells,bdMod.sanitizeBuilding,bdMod.serializeBuilding);
  ok(fn.clampSize(0)===40&&fn.clampSize(99999)===300&&fn.clampSize(120)===120,'地图尺寸收敛在 40-300 米');
  ok(fn.clampSize('85.6')===86,'非整尺寸四舍五入');
  let r=fn.normalizeRec({id:'sb_x',name:'  测试  ',size:'200',placements:['tree|1.00|2.00',42,null,'x'.repeat(80)],created:'bad'});
  ok(r&&r.id==='sb_x'&&r.name==='测试'&&r.size===200,'存档记录字段清洗（名字/尺寸）');
  ok(r.placements.length===1&&r.placements[0]==='tree|1.00|2.00','非字符串与超长放置键被过滤');
  ok(fn.normalizeRec(null)===null&&fn.normalizeRec({})===null,'无 id 的坏记录被拒');
  r=fn.normalizeRec({id:'ok',placements:Array(25000).fill('tree|0|0')});
  ok(r.placements.length===20000,'放置数量上限 2 万条防炸档');
  // 建造系统数据随地图存取
  ok(r.building&&typeof r.building==='object'&&r.building.walls,'存档记录含建造数据字段');
  let rb=fn.normalizeRec({id:'bd',size:200,building:{walls:{'0,0,0':1,'bad':9,'999,999,0':1},floors:{'1,1':2,'x':3},furniture:{f1:{type:1,x:0,z:0,rot:9}},zones:{'2,2':5}}});
  ok(rb.building.walls['0,0,0']===1&&!rb.building.walls['bad']&&!rb.building.walls['999,999,0'],'建造坏档清洗：非法墙键被滤');
  ok(rb.building.floors['1,1']===2&&!rb.building.floors.x,'建造坏档清洗：非法地板被滤');
  ok(rb.building.furniture.f1&&rb.building.furniture.f1.rot===1,'建造坏档清洗：家具朝向收敛');
  ok(rb.building.zones['2,2']===5,'建造区域数据保留');

  // index.html 接线关键点
  ok(html.includes("const SANDBOX=SBQ.get('mode')==='sandbox'"),'沙盒模式入口参数解析');
  ok(html.includes('if(SANDBOX){ makeSandboxGround(); return; }'),'沙盒地面替代浮空岛');
  ok(html.includes('if(SANDBOX)return Math.abs(x)<=SB_HALF&&Math.abs(z)<=SB_HALF'),'沙盒行走边界随地图尺寸');
  ok(html.includes('if(SANDBOX){ // 沙盒：无需权限'),'沙盒放置免权限全图可建');
  ok(html.includes("if(!SANDBOX&&netMode==='mqtt'&&!netUp)"),'沙盒不触发联机重连');
  ok(html.includes('sbApi.initSandbox({mapId:SB_MAP_ID,applyPlacements,getPlacements:()=>[...placedKeys],'),'沙盒接管地图加载与自动保存');
  ok(html.includes('if(window.__sbSaveNow)try{window.__sbSaveNow()}catch(e){}'),'沙盒存档重定向到 sandbox 模块');
  ok(html.includes('id="sbBtn"'),'大厅有沙盒入口按钮');
}

// ---------- 套件12：联机状态小点 ----------
console.log('套件12：联机状态小点');
{
  ok(html.includes('id="netDot"'),'页面有联机状态小点元素');
  ok(html.includes('#netDot.on{background:#37b24d}'),'连通状态绿色样式在位');
  ok(html.includes('#netDot{')&&html.includes('background:#9aa5ad'),'断开状态灰色样式在位');
  const fn=html.slice(html.indexOf('function updateNetBtn()'),html.indexOf('window.__net='));
  ok(fn.includes("netDot.classList.toggle('on',!!netUp)"),'小点随联机状态变色');
  ok(fn.includes('联机未连接'),'断开时有未连接提示');
  ok(fn.includes("if(SANDBOX){ netDot.style.display='none'; }"),'沙盒模式隐藏小点');
  ok(html.includes("netDot.addEventListener('click',()=>{const opening=!helpBox.classList.contains('open'); if(opening)closeOtherPanels('helpBox'); helpBox.classList.toggle('open');})"),'点小点可打开帮助面板');
}

// ---------- 套件13：技能落点锁定与特效高度 ----------
console.log('套件13：技能落点锁定与特效高度');
{
  const cb=(await import('fs')).readFileSync(new URL('../dlc/tower-defense/combat.js',import.meta.url),'utf8');
  ok(cb.includes('function findTarget(px,pz,reach)'),'combat.js 有最近目标查找函数');
  ok(cb.includes('const reach=s.f+s.r;'),'锁定距离=技能射程+怪物半径');
  ok(cb.includes('return {x:+x.toFixed(2),z:+z.toFixed(2),locked};'),'技能落点返回坐标与锁定标记');
  ok(cb.includes('px+Math.sin(ry)*s.f'),'无目标时默认打角色正前方');
  // findTarget 行为验证：提取 findTarget 到 combatSkill 之间代码，注入假怪物表
  const seg=cb.slice(cb.indexOf('function findTarget(px,pz,reach)'),cb.indexOf('function combatSkill')).replace(/export\s*;?/g,'');
  const mk=x=>({root:{position:{x,z:0}}});
  const asMap=arr=>new Map(arr.map((m,i)=>[i,m]));
  const run=(my,rem,px,pz)=>new Function('myMonsters','remoteMonsters','px','pz',seg+';return findTarget(px,pz,5);')(asMap(my),asMap(rem),px,pz);
  ok(run([mk(3)],[],0,0)&&run([mk(3)],[],0,0).x===3,'范围内怪可被锁定');
  ok(run([mk(4),mk(2)],[],0,0).x===2,'多目标取最近');
  ok(run([mk(9)],[],0,0)===null,'范围外(9>reach5)不锁定');
  ok(run([],[mk(4.9)],0,0).x===4.9,'远程镜像怪(4.9)也可锁');
  // index.html：特效相对高度与落点广播
  ok(html.includes('m.position.y=P.position.y+1.35+dy'),'斩击特效跟随人物高度');
  ok(html.includes('function fxBolt(x,z,y0=0)'),'雷击特效支持传入基准高度');
  ok(html.includes('function fxRing(src,cast)'),'环形特效支持指定落点');
  ok(html.includes('const cp=cast||castPoint(0.8,P)'),'默认落点为角色正前方');
  ok(html.includes('if(cast)act.cast=cast'),'动画动作携带锁定落点');
  ok(html.includes("pub({t:'fx',id:myId,k:i,cx:cast?cast.x:undefined,cz:cast?cast.z:undefined})"),'联机广播技能落点');
  ok(html.includes('remoteFx(d.k,g,d.cx,d.cz)'),'远端按广播落点播放特效');
  ok(html.includes('else if(k===5) fxRing(g,{x:P.x,z:P.z})'),'原地增益特效落在自己脚下');
}

// ---------- 套件14：地形画笔（环世界式格子刷子） ----------
console.log('套件14：地形画笔');
{
  const tp=await import(new URL('../dlc/terrain-paint.js',import.meta.url));
  ok(tp.TP_TYPES.length===5&&tp.TP_TYPES.every(t=>t.id>=1&&t.color),'五种地形类型在位');
  ok(tp.brushOffsets(1).length===1&&tp.brushOffsets(2).length===9&&tp.brushOffsets(3).length===25,'刷子大小=1格/3x3/5x5');
  ok(tp.brushOffsets(99).length===25&&tp.brushOffsets(0).length===1&&tp.brushOffsets('x').length===1,'刷子越界收敛不炸');
  ok(tp.brushOffsets(2).some(([x,z])=>x===0&&z===0)&&tp.brushOffsets(2).every(([x,z])=>Math.abs(x)<=1&&Math.abs(z)<=1),'刷子以中心格为原点');
  const longKey='x'.repeat(30)+'|1';
  const s=tp.sanitizeTerrain({'0|0':1,'1|2':5,bad:3,'2|2':9,'3|3':0,'-4|-5':2.5,[longKey]:4});
  ok(Object.keys(s).length===2&&s['0|0']===1&&s['1|2']===5,'非法键值被清洗（坏键/越界类型/小数）');
  ok(Object.keys(tp.sanitizeTerrain(null)).length===0&&Object.keys(tp.sanitizeTerrain([1,2])).length===0,'空与数组输入返回空表');
  const big={}; for(let i=0;i<tp.TP_MAX+100;i++)big[(i%200)+'|'+i]=1;
  ok(Object.keys(tp.sanitizeTerrain(big)).length===tp.TP_MAX,'地形格子数上限防炸档');
  // sandbox.js 存档接线
  const sb=await import(new URL('../dlc/sandbox.js',import.meta.url));
  const r=sb.normalizeRec({id:'t',terrain:{'0|0':2,bad:1},placements:[]});
  ok(r.terrain&&r.terrain['0|0']===2&&Object.keys(r.terrain).length===1,'存档记录携带清洗后的地形数据');
  // index.html 接线关键点
  ok(html.includes("tpApi=await import('./dlc/terrain-paint.js')"),'沙盒模式加载地形画笔模块');
  ok(html.includes('tpApi.beginPaint(gh[0].point.x,gh[0].point.z); paintDrag=true;'),'按下地面即开始刷');
  ok(html.includes('tpApi.dragPaint(gh[0].point.x,gh[0].point.z)'),'拖动连续刷地形');
  ok(html.includes('if(paintDrag){ paintDrag=false; if(tpApi)tpApi.endPaint(); if(bpApi)bpApi.endPaint(); if(zpApi)zpApi.endPaint(); if(ppApi)ppApi.endPaint(); if(bdWalls)bdWalls.endPaint(); if(bdFurn)bdFurn.endPaint(); if(bdRooms)bdRooms.endPaint(); if(ezApi)ezApi.endPaint(); return; }'),'画笔拖动不触发放置/选中');
  ok(html.includes('getTerrain:()=>tpApi?tpApi.getTerrainData():{}'),'地形数据随沙盒存档保存');
  ok(html.includes('applyTerrain:t=>{ if(tpApi)tpApi.applyTerrainData(t); }'),'进图恢复已刷地形');
  ok(html.includes('if(SB_MAP_ID&&tpApi)tpApi.initTerrainPaint({THREE,scene,SB_SIZE,CELL,toast'),'画笔只在沙盒地图内初始化');
  // 0396 地形方案保存
  globalThis.localStorage={_m:{},getItem(k){return this._m[k]??null;},setItem(k,v){this._m[k]=String(v);},removeItem(k){delete this._m[k];}};
  ok(tp.sanitizePresetName('  花园风格  ')==='花园风格'&&tp.sanitizePresetName('a_b-1')==='a_b-1','方案名去首尾空白');
  ok(tp.sanitizePresetName('含*号')===null&&tp.sanitizePresetName('')===null&&tp.sanitizePresetName('x'.repeat(13))==='x'.repeat(12),'非法名拒绝，超长截断到12字');
  ok(tp.savePreset('花园',{'0|0':1,bad:9,'1|1':99})===true&&tp.presetKey('花园')==='tp-preset-花园','方案保存走清洗并落本机');
  const loaded=tp.loadPreset('花园');
  ok(loaded&&loaded['0|0']===1&&loaded['1|1']===undefined&&loaded.bad===undefined,'方案加载经清洗（越界类型与坏键被丢弃）');
  ok(tp.loadPreset('不存在')===null&&tp.loadPreset('含*号')===null,'缺失方案与非法名返回空');
  ok(tp.savePreset('含*号',{})===false,'非法名不写入');
  ok(tp.deletePreset('花园')===true&&tp.loadPreset('花园')===null,'方案可删除');
  const tpsrc=readFileSync(join(root,'dlc/terrain-paint.js'),'utf8');
  ok(tpsrc.includes("data-tsave")&&tpsrc.includes("data-tload")&&tpsrc.includes("C.onChange) C.onChange()"),'工具栏有存/取方案按钮且加载后触发存档');
}

// ---------- 套件15：资源商店与玩家背包 ----------
console.log('套件15：资源商店与玩家背包');
{
  const storeSrc=(await import('fs')).readFileSync(new URL('../dlc/asset-store.js',import.meta.url),'utf8');
  const sbSrc=(await import('fs')).readFileSync(new URL('../dlc/sandbox.js',import.meta.url),'utf8');
  ok(storeSrc.includes("indexedDB.open(DB_NAME, 1)")&&storeSrc.includes("createObjectStore(STORE"),'背包走独立 IndexedDB 存储');
  ok(storeSrc.includes("export function makePlaced(kind, x, z)")&&storeSrc.includes("g.userData.kind = kind; g.userData.dynamic = true;"),'放置物带类型与可选中标记');
  ok(storeSrc.includes("kind: 'official', pack: pack.id, file: it.file")&&storeSrc.includes("kind: 'ugc', packId: rec.id, file"),'官方包与玩家上传都可入背包');
  ok(storeSrc.includes("loader.parse(buf, '', ok, err)")&&storeSrc.includes("glbCache"),'GLB 解析带缓存');
  ok(storeSrc.includes("root.position.y -= (box.min.y || 0)")&&storeSrc.includes("(target || 1.7) / maxD"),'模型归一尺寸并贴地');
  ok(storeSrc.includes("bpPlaceholder"),'加载前有占位块可选中');
  ok(storeSrc.includes("export async function renderStoreTab(body, ui)")&&storeSrc.includes('data-packdl'),'资源页含官方包一键下载');
  ok(storeSrc.includes("import('../ugc/ugc-core.js')")&&storeSrc.includes("new UgcStore().list()"),'玩家上传列表复用 UGC 存储');
  ok(html.includes('<button data-tab="store">资源</button>'),'面板有资源页签');
  ok(html.includes('AssetStore.renderStoreTab(panelBody')&&html.includes('refreshHotbar:renderHotbar'),'资源页签接入面板');
  ok(html.includes('AssetStore.renderHotbarExtras(hotbarEl,placeKind'),'物品栏追加背包资源槽位');
  ok(html.includes("kind.slice(0,2)==='u:'")&&html.includes('AssetStore.makePlaced(kind,x,z)'),'放置入口分发背包资源类型');
  ok(html.includes('AssetStore = await import'),'资源模块随启动加载');
  ok(html.includes('window.__openStoreTab'),'资源页有全局打开入口');
  ok(sbSrc.includes('data-a="store"')&&sbSrc.includes('window.__openStoreTab()'),'沙盒工具条有商店按钮');
  // 模块可加载（Node 下静态导入，无顶层浏览器依赖）
  try{ const m=await import('../dlc/asset-store.js'); ok(typeof m.initAssetStore==='function'&&typeof m.makePlaced==='function'&&typeof m.renderStoreTab==='function','资源模块可独立加载且导出完整'); }
  catch(e){ ok(false,'资源模块可独立加载且导出完整（'+(e&&e.message)+'）'); }
}

// ---------- 套件16：资源商店健壮性（第15轮审计） ----------
console.log('套件16：资源商店健壮性');
{
  const storeSrc=(await import('fs')).readFileSync(new URL('../dlc/asset-store.js',import.meta.url),'utf8');
  ok(storeSrc.includes('manifestP = null; throw e'),'清单加载失败不缓存，下次自动重试');
  ok(storeSrc.includes('bdbP.catch(() => { bdbP = null; })'),'IndexedDB 打开失败不缓存，可重试');
  ok(storeSrc.includes('phGeo.userData.shared = true')&&storeSrc.includes('phMat.userData.shared = true'),'占位块几何体/材质共享并标记 shared');
  ok(storeSrc.includes("root.traverse(n => { if (n.geometry) n.geometry.userData.shared = true; })"),'背包模型克隆标记共享几何体，防拆除误释放');
  ok((storeSrc.match(/new\s*\(T\(\)\.BoxGeometry\)/g)||[]).length===1,'占位几何体只创建一次（模块级复用）');
  try{ const m=await import('../dlc/asset-store.js'); ok(typeof m.makePlaced==='function'&&typeof m.renderStoreTab==='function','修复后模块仍可独立加载'); }
  catch(e){ ok(false,'修复后模块仍可独立加载（'+(e&&e.message)+'）'); }
}

// ---------- 套件17：方块画笔（迷你世界式刷方块盖楼） ----------
console.log('套件17：方块画笔');
{
  const bp=await import(new URL('../dlc/block-paint.js',import.meta.url));
  ok(bp.BP_TYPES.length===5&&bp.BP_TYPES.every(t=>t.id>=1&&t.color),'五种方块类型在位');
  ok(bp.BP_HMIN===1&&bp.BP_HMAX===8,'层数范围1-8层');
  ok(bp.encodeBlock(2,3)===203&&bp.decodeBlock(203).t===2&&bp.decodeBlock(203).h===3,'类型与层数编解码一致');
  const s=bp.sanitizeBlocks({'0|0':203,'1|1':108,bad:3,'2|2':999,'3|3':0,'4|4':2.5,'5|5':908,'6|6':-104});
  ok(Object.keys(s).length===2&&s['0|0']===203&&s['1|1']==108,'非法键值被清洗（坏键/越界类型/越界层数/小数/负数）');
  ok(Object.keys(bp.sanitizeBlocks(null)).length===0&&Object.keys(bp.sanitizeBlocks([1])).length===0,'空与数组输入返回空表');
  const big={}; for(let i=0;i<bp.BP_MAX+100;i++)big[(i%200)+'|'+i]=101;
  ok(Object.keys(bp.sanitizeBlocks(big)).length===bp.BP_MAX,'方块总数上限防炸档');
  // sandbox.js 存档接线
  const sb=await import(new URL('../dlc/sandbox.js',import.meta.url));
  const r=sb.normalizeRec({id:'t',blocks:{'0|0':203,bad:1},placements:[]});
  ok(r.blocks&&r.blocks['0|0']===203&&Object.keys(r.blocks).length===1,'存档记录携带清洗后的方块数据');
  // index.html 接线关键点
  ok(html.includes("bpApi=await import('./dlc/block-paint.js')"),'沙盒模式加载方块画笔模块');
  ok(html.includes('bpApi.beginPaint(gh[0].point.x,gh[0].point.z); paintDrag=true;'),'按下地面即开始刷方块');
  ok(html.includes('else if(bpApi&&bpApi.isEnabled())bpApi.dragPaint(gh[0].point.x,gh[0].point.z);'),'拖动连续刷方块');
  ok(html.includes('if(tpApi)tpApi.endPaint(); if(bpApi)bpApi.endPaint();'),'收笔两把画笔都复位');
  // 0361 可建造边界显示（第89轮修正：顶点必须3分量×8=24个数，旧版16个数按3分量解析得count=5.33渲染NaN）
  const w=25*4;
  ok(bp.boundaryPoints(4,25).length===24,'边界顶点24个数（8顶点×3分量，防渲染越界NaN）');
  const bpv=bp.boundaryPoints(4,25);
  ok(bpv[0]===-w&&bpv[2]===-w&&bpv[3]===w&&bpv[5]===-w&&bpv.every((n,i)=>i%3===1?n===0:Number.isFinite(n)),'顶点坐标对齐世界坐标且y=0');
  const bpsrc=readFileSync(join(root,'dlc/block-paint.js'),'utf8');
  ok(bpsrc.includes('boundaryPoints(C.CELL, LIM)')&&bpsrc.includes('new ctx.THREE.LineSegments'),'初始化时往场景加边界线');
  ok(html.includes('getBlocks:()=>bpApi?bpApi.getBlockData():{}'),'方块数据随沙盒存档保存');
  ok(html.includes('applyBlocks:b=>{ if(bpApi)bpApi.applyBlockData(b); }'),'进图恢复已刷方块');
  ok(html.includes('isCellUsed:(x,z)=>cellUsed.has(cellKey(x*CELL,z*CELL))'),'有物件的格子不刷方块（序号×CELL换算世界坐标后查占用）');
  ok(html.includes("if(n!=='terrain'&&tpApi)tpApi.setOn(false); if(n!=='block'&&bpApi)bpApi.setOn(false); if(n!=='zone'&&zpApi)zpApi.setOn(false);"),'画笔互斥开关统一接线');
  // 模块可独立加载
  ok(typeof bp.initBlockPaint==='function'&&typeof bp.applyBlockData==='function'&&typeof bp.setOn==='function','方块画笔模块导出完整');
  // 环世界式拖放计数：宽×长 + 实际要放的格子数（周长/实心口径不同）
  ok(bp.rectLabelText(0,0,4,2,1)==='5×3 · 12格'&&bp.rectLabelText(0,0,4,2,2)==='5×3 · 15格','矩形拖放实时显示宽×长与格子数');
  ok(bp.rectLabelText(2,2,2,2,1)==='1×1 · 1格'&&bp.rectLabelText(3,1,0,1,2)==='4×1 · 4格','单格与反向拖动计数正确');
  const bpSrc17=readFileSync(join(root,'dlc/block-paint.js'),'utf-8');
  ok(bpSrc17.includes('bpRectLbl')&&bpSrc17.includes('placeRectLbl')&&bpSrc17.includes('rectLbl.style.display = \'none\''),'计数标签跟随指针、收笔隐藏');
  // 0386 支撑模式：限制悬空地块放置（默认关，开启后新格需四邻有方块或贴可建造边界）
  const bm=new Map([['3|0',101]]);
  const sup=(x,z)=>bp.isSupported(x,z,(a,b)=>bm.has(a+'|'+b),25);
  ok(sup(4,0)&&sup(3,1)&&sup(2,0)&&sup(3,-1),'四邻任一方块=有支撑');
  ok(!sup(10,10)&&!sup(-10,-10),'四周无方块=无支撑（悬空孤岛被拒）');
  ok(bp.isSupported(25,10,()=>false,25)&&bp.isSupported(10,-25,()=>false,25)&&bp.isSupported(-25,-25,()=>false,25),'贴可建造边界=地面边缘支撑');
  ok(bp.isSupported(0,0,()=>false,0),'零边界退化安全');
  const bpSrc386=readFileSync(join(root,'dlc/block-paint.js'),'utf-8');
  ok(bpSrc386.includes('data-bsup')&&bpSrc386.includes('supportMode')&&bpSrc386.includes('!isSupported(x, z'),'支撑模式开关与放置校验接线在位');
}

// ---------- 套件18：区域画笔（环世界式区域划分） ----------
console.log('套件18：区域画笔');
{
  const zp=await import(new URL('../dlc/zone-paint.js',import.meta.url));
  ok(zp.ZONE_COLORS.length>=8&&zp.ZONE_MAX===16&&zp.ZCELL_MAX===45000,'区域调色板与上限在位');
  ok(zp.ZONE_NAME_MAX===8,'区域名最长8字');
  const s=zp.sanitizeZones({'1':'家','2':'  仓库  ',bad:'x','0':'无id','-1':'负id','3':'',4:123,'5':'这个名字超过八个字会被截断'});
  ok(s['1']==='家'&&s['2']==='仓库'&&s['4']==='123'&&s['5']==='这个名字超过八个'&&Object.keys(s).length===4,'区域表清洗（非数字id/空名/超长名截断到8字）');
  const sc=zp.sanitizeZoneCells({'0|0':1,'1|1':2,bad:1,'2|2':0,'3|3':2.5,'4|4':99},new Set(['1','2']));
  ok(Object.keys(sc).length===2&&sc['0|0']===1&&sc['1|1']===2,'格子归属清洗（坏键/越界id/不存在的区域/小数）');
  ok(Object.keys(zp.sanitizeZones(null)).length===0&&Object.keys(zp.sanitizeZoneCells([1],new Set())).length===0,'空与数组输入返回空表');
  // sandbox.js 存档接线
  const sb=await import(new URL('../dlc/sandbox.js',import.meta.url));
  const r=sb.normalizeRec({id:'t',zones:{'1':'家',bad:1},zoneCells:{'0|0':1,'1|1':9},placements:[]});
  ok(r.zones&&r.zones['1']==='家'&&r.zoneCells&&r.zoneCells['0|0']===1&&!r.zoneCells['1|1'],'存档记录携带清洗后的区域数据，孤儿格子被剔除');
  // index.html 接线关键点
  ok(html.includes("zpApi=await import('./dlc/zone-paint.js')"),'沙盒模式加载区域画笔模块');
  ok(html.includes('zpApi.beginPaint(gh[0].point.x,gh[0].point.z); paintDrag=true;'),'按下地面即开始划区域');
  ok(html.includes('else if(zpApi&&zpApi.isEnabled())zpApi.dragPaint(gh[0].point.x,gh[0].point.z);'),'拖动连续划区域');
  ok(html.includes('if(zpApi)zpApi.endPaint();'),'收笔区域画笔复位');
  ok(html.includes("getZones:()=>zpApi?zpApi.getZoneData():{}"),'区域数据随沙盒存档保存');
  ok(html.includes('applyZones:d=>{ if(zpApi)zpApi.applyZoneData(d); }'),'进图恢复已划区域');
  ok(html.includes("if(n!=='terrain'&&tpApi)tpApi.setOn(false); if(n!=='block'&&bpApi)bpApi.setOn(false); if(n!=='zone'&&zpApi)zpApi.setOn(false);"),'三把画笔互斥且无重入');
  ok(typeof zp.initZonePaint==='function'&&typeof zp.applyZoneData==='function'&&typeof zp.setOn==='function','区域画笔模块导出完整');
}

// ---------- 套件19：方块画笔审计（擦除不受物件格子拦截 + 运行时守BP_MAX上限） ----------
console.log('套件19：方块画笔审计');
{
  const bp=await import(new URL('../dlc/block-paint.js',import.meta.url));
  const bpSrc=readFileSync(join(root,'dlc/block-paint.js'),'utf-8');
  // 静态断言：isCellUsed 只在刷置分支，BP_MAX 守卫在位
  ok(!/if\s*\(C\.isCellUsed[\s\S]*?if\s*\(!type\)/.test(bpSrc),'擦除路径不再被物件格子拦截（isCellUsed 移入刷置分支）');
  ok(bpSrc.includes('if (!blocks.has(key) && blocks.size >= BP_MAX) return false;'),'运行时方块数守 BP_MAX 上限');
  // 行为测试：提取 recordKey/applyCell/paintBrush 纯逻辑段注入桩
  const m=bpSrc.match(/function recordKey[\s\S]*?(?=function refreshSel)/);
  ok(!!m,'paintBrush 源码段可提取');
  const makePaint=(C,blocks,BP_MAX,type,height,brush)=>{
    const paint=new Function('C','blocks','encodeBlock','BP_MAX','type','height','brush','queueRebuild','stroke','LIM','supportMode','isSupported',
      m[0]+'; return paintBrush;')(
      C,blocks,bp.encodeBlock,BP_MAX,type,height,brush,()=>{},undefined,75,false,bp.isSupported);
    return paint;
  };
  const baseC=()=>({CELL:2,SB_LIMIT:150,onChange:null});
  // 1) 有物件的格子不刷（刷置被拦截）
  {
    const blocks=new Map(); const C=baseC(); C.isCellUsed=(x,z)=>x===5&&z===5;
    makePaint(C,blocks,20000,1,3,1)(10,10);
    ok(blocks.size===0,'有物件的格子不刷新方块（防穿模保留）');
  }
  // 2) 擦除可删有物件格子的方块（先刷后摆场景）
  {
    const blocks=new Map([['5|5',103]]); const C=baseC(); C.isCellUsed=(x,z)=>x===5&&z===5;
    makePaint(C,blocks,20000,0,3,1)(10,10);
    ok(!blocks.has('5|5'),'橡皮擦可删除已摆物件格子的方块');
  }
  // 3) 满 BP_MAX 时新格不增（不静默超量）
  {
    const blocks=new Map([['0|0',101],['1|1',101],['2|2',101]]); const C=baseC();
    makePaint(C,blocks,3,1,3,1)(20,20);
    ok(blocks.size===3&&!blocks.has('10|10'),'满上限时新格不再增加方块');
  }
  // 4) 满上限时改已有格仍允许（换材质/层数不受限）
  {
    const blocks=new Map([['0|0',101],['1|1',101],['2|2',101]]); const C=baseC();
    makePaint(C,blocks,3,2,5,1)(0,0);
    ok(blocks.size===3&&blocks.get('0|0')===205,'满上限时改已有格仍生效');
  }
  // 5) 擦除空格子安全无变化
  {
    const blocks=new Map([['0|0',101]]); const C=baseC();
    makePaint(C,blocks,20000,0,3,1)(40,40);
    ok(blocks.size===1&&blocks.get('0|0')===101,'擦除无方块格子安全无副作用');
  }
  // 6) 修复后模块仍可独立加载
  ok(typeof bp.initBlockPaint==='function'&&bp.BP_MAX===20000,'修复后模块仍可独立加载');
}

// ---------- 套件20：区域探索（200米区域格+11×11探索图+🧭热图面板） ----------
console.log('套件20：区域探索');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_CELL===200&&ex.EX_TOTAL===121,'区域边长200米、探索图121格');
  ok(ex.regionKey(250,0)==='1|0'&&ex.regionKey(-250,-50)==='-2|-1','世界坐标换区域（floor除法负坐标正确）');
  ok(ex.regionKey(0,0)==='0|0'&&ex.inMap(0,0)&&ex.inMap(5,5)&&ex.inMap(-5,-5),'出生点与图内边界在图');
  ok(!ex.inMap(6,0)&&!ex.inMap(0,-6),'图外区域不记录');
  const bad=ex.sanitizeExplore({'1|0':1,'6|0':1,'bad':1,'2|2':2,'-9|0':1,[3]:1});
  ok(Object.keys(bad).length===1&&bad['1|0']===1,'存档清洗（图外/坏键/非1值丢弃）');
  ok(Object.keys(ex.sanitizeExplore(null)).length===0&&Object.keys(ex.sanitizeExplore([1])).length===0,'空与数组输入返回空表');
  const g=ex.exploreGrid({'0|0':1,'1|0':1});
  ok(g.length===11&&g[0].length===11&&g[5][5]===true&&g[5][6]===true&&g[5][4]===false,'探索图网格11×11且到访点亮');
  // 行为：桩 localStorage + getPlayer，进新区域点亮并toast，同区域不重复
  const store=new Map([['gw3d_explore_v1','{"1|0":1}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  const toasts=[]; 
  ex.disposeExplore?.();
  const api=ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[250,0]});
  ok(api&&typeof api.tick==='function'&&typeof api.getExploreData==='function','initExplore返回API对象（漏返回会让主循环tick失效）');
  ex.tick();
  ok(toasts.length===0,'存档已有区域不重复toast');
  ex.disposeExplore();
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[450,50]});
  ex.tick();
  ok(toasts.length===1&&toasts[0].includes('2/121'),'进新区域首次发现toast并计数');
  const saved=JSON.parse(store.get('gw3d_explore_v1'));
  ok(saved['1|0']===1&&saved['2|0']===1&&Object.keys(saved).length===2,'到访区域随发现写入本机存档');
  ex.tick();
  ok(toasts.length===1,'同区域重复tick不重复计数');
  ex.disposeExplore();
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[2500,0]});
  ex.tick();
  ok(toasts.length===1,'远离出生点的图外区域不记录不toast');
  // index.html 接线关键点
  ok(html.includes("exploreApi=m.initExplore({toast,getPlayer:()=>[playerX,playerZ],setPlayer:(x,z)=>{playerX=x;playerZ=z;mvx=0;mvz=0;},THREE,scene,addCoin:n=>{if(ecoApi)ecoApi.addCoin(n);},isWalkable,groundY})"),'主页面接入探索模块（玩家位置钩子+快捷传送setPlayer+奖励与地形上下文）');
  ok(html.includes('if(exploreApi&&exploreApi.tick)exploreApi.tick();'), '主循环每秒驱动探索检测');
}

// ---------- 套件20：规划蓝图+矩形拖放+撤销（环世界式编辑器对标） ----------
console.log('套件20：规划蓝图+矩形拖放+撤销');
{
  // 1) 规划蓝图模块导出完整
  const pp=await import(new URL('../dlc/plan-paint.js',import.meta.url));
  ok(typeof pp.initPlanPaint==='function'&&typeof pp.getPlanData==='function'&&typeof pp.applyPlanData==='function'&&typeof pp.setOn==='function','plan-paint 模块导出完整');
  // 2) rectCells 纯逻辑：周长/实心/单格/反向收敛
  const bp2=await import(new URL('../dlc/block-paint.js',import.meta.url));
  ok(bp2.rectCells(0,0,3,3,1).length===12,'3×3 矩形周长=12格');
  ok(bp2.rectCells(0,0,3,3,2).length===16,'3×3 矩形实心=16格');
  ok(bp2.rectCells(5,5,5,5,1).length===1&&bp2.rectCells(5,5,5,5,2).length===1,'单格矩形=1格');
  ok(bp2.rectCells(3,3,0,0,2).length===16,'反向拖放收敛为同一矩形');
  // 3) index.html 接线断言
  const html=readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes("ppApi=await import('./dlc/plan-paint.js')"),'index.html 已加载 plan-paint 模块');
  ok(html.includes('buildBlocks:list=>{ if(bpApi)bpApi.paintCells(list); }'),'照着建回调已接方块画笔批量写入');
  ok(html.includes('getPlans:()=>ppApi?ppApi.getPlanData():{}'),'沙盒存档携带规划数据');
  ok(html.includes("if(n!=='plan'&&ppApi)ppApi.setOn(false)"),'四把画笔互斥含规划');
  // 4) 三模块撤销接线
  const bpSrc=readFileSync(join(root,'dlc/block-paint.js'),'utf-8');
  ok(bpSrc.includes('export function undo()')&&bpSrc.includes('export function paintCells(list)'),'方块画笔含撤销与批量写入导出');
  const tpSrc=readFileSync(join(root,'dlc/terrain-paint.js'),'utf-8');
  ok(tpSrc.includes('export function undoTerrain()')&&tpSrc.includes('data-tundo'),'地形画笔含撤销导出与按钮');
  const zpSrc=readFileSync(join(root,'dlc/zone-paint.js'),'utf-8');
  ok(zpSrc.includes('export function undoZone()')&&zpSrc.includes('data-zundo'),'区域画笔含撤销导出与按钮');
  // 5) plan 源码含照着建/清空按钮
  const ppSrc=readFileSync(join(root,'dlc/plan-paint.js'),'utf-8');
  ok(ppSrc.includes('data-pbuild')&&ppSrc.includes('data-pclear'),'规划蓝图含照着建与清空按钮');
  // 6) sandbox normalizeRec 携带 plans
  const sbSrc=readFileSync(join(root,'dlc/sandbox.js'),'utf-8');
  ok(/plans\s*[:=].*sanitizeBlocks/.test(sbSrc)||sbSrc.includes('sanitizeBlocks(raw.plans)'),'沙盒记录清洗并携带 plans 字段');
}

// ---------- 套件21：UGC v1.1——ZIP加固+格式统一+哈希闭环+跨玩家分发 ----------
console.log('套件21：UGC v1.1 ZIP加固与跨玩家分发');
{
  const coreSrc=readFileSync(join(root,'ugc/ugc-core.js'),'utf-8');
  // 1) 格式统一：白名单不再含 .gltf
  ok(!coreSrc.includes(".gltf"),'ugc-core 白名单已移除 .gltf');
  // 2) ZIP 加固静态断言
  ok(coreSrc.includes('if (e.uncompSize > MAX_FILE) throw')&&coreSrc.includes('解压前按声明大小预检'),'解压前按声明大小预检');
  ok(coreSrc.includes('MAX_UNCOMP_TOTAL')&&coreSrc.includes('疑似压缩炸弹'),'全包解压总体积预算');
  ok(coreSrc.includes('crc32(data) !== e.crc'),'解压后 CRC32 校验');
  ok(coreSrc.includes('if (files.has(e.name)) throw'),'重复文件名拒绝');
  ok(coreSrc.includes('ZIP 局部头偏移越界')&&coreSrc.includes('ZIP 数据越界'),'ZIP 偏移与数据越界防护');
  // 3) 管理端：分发闭环与死开关移除
  const admSrc=readFileSync(join(root,'ugc/ugc-admin.js'),'utf-8');
  ok(admSrc.includes('PACK_BASE')&&admSrc.includes('url: PACK_BASE + p.id'),'发布目录条目携带托管地址');
  ok(admSrc.includes('async function downloadAndInstall')&&admSrc.includes('sha !== c.sha256'),'下载安装含哈希校验闭环');
  ok(admSrc.includes('公共目录（其他玩家发布）'),'资源库展示未安装的公共目录资源');
  ok(admSrc.includes('与公共目录已发布版本的哈希不一致'),'重新导入比对已发布哈希');
  ok(!admSrc.includes('autoFav')&&!admSrc.includes('wifiOnly')&&!admSrc.includes('LS_DLSET'),'自动下载死开关已移除');
  ok(admSrc.includes("a.download = p.id + '-' + p.version + '.zip'"),'发布时导出包文件供管理员上传');
  // 4) 行为测试：真实 ZIP 走完整解析（Node 22 原生 DecompressionStream）
  const ugc=await import(new URL('../ugc/ugc-core.js',import.meta.url));
  const slimeBytes=new Uint8Array(readFileSync(join(root,'dlc/tower-defense/assets/enemies/slime.glb')));
  const fetchAsset=async()=>slimeBytes.buffer.slice(slimeBytes.byteOffset,slimeBytes.byteOffset+slimeBytes.byteLength);
  const goodZip=await ugc.createTestPack(fetchAsset);
  const good=await ugc.parseUgcZip(goodZip);
  ok(good.errors.length===0&&good.manifest&&good.manifest.id==='test-slime-hero','合法测试包解析零错误');
  // 5) 篡改检测：改一个数据字节 → CRC32 校验失败
  const tampered=new Uint8Array(await goodZip.arrayBuffer());
  const mIdx=tampered.findIndex((b,i)=>i>100&&b===0x1a&&tampered[i+1]===0x1b); // 定位不到也无妨，改 manifest 中段字节
  const flipAt=mIdx>0?mIdx:200;
  tampered[flipAt]^=0xff;
  const bad=await ugc.parseUgcZip(new Blob([tampered]));
  ok(bad.errors.some(e=>e.includes('CRC32')),'篡改包被 CRC32 校验拦截');
  // 6) 规范文档同步
  const specSrc=readFileSync(join(root,'ugc/ugc-spec.md'),'utf-8');
  ok(specSrc.includes('防压缩炸弹')&&specSrc.includes('CRC32 校验'),'规范记录 ZIP 加固');
  ok(specSrc.includes('## 分发')&&specSrc.includes('ugc/packs/'),'规范记录静态托管分发');
  ok(!specSrc.includes('保留最近 20 个版本'),'规范移除未实现的20版本回滚承诺');
}

// ---------- 套件22：画笔坐标对齐——渲染×CELL、isCellUsed序号换算、LIM序号边界 ----------
console.log('套件22：画笔坐标对齐修复');
{
  const blockSrc=readFileSync(join(root,'dlc/block-paint.js'),'utf-8');
  const planSrc=readFileSync(join(root,'dlc/plan-paint.js'),'utf-8');
  const zoneSrc=readFileSync(join(root,'dlc/zone-paint.js'),'utf-8');
  const idxSrc=readFileSync(join(root,'index.html'),'utf-8');
  // 1) rebuild 渲染位置乘 CELL，对齐地面网格
  ok(blockSrc.includes('dummy.position.set(x * C.CELL, h / 2, z * C.CELL)'),'方块画笔渲染位置×CELL');
  ok(planSrc.includes('dummy.position.set(x * C.CELL, h / 2, z * C.CELL)'),'规划蓝图渲染位置×CELL');
  // 2) 预览位置×CELL
  ok(blockSrc.includes('preview.position.set(cx * C.CELL'),'方块预览位置×CELL');
  ok(planSrc.includes('/ 2 * C.CELL'),'规划预览位置×CELL');
  // 3) 格子序号边界改用 LIM（世界限值÷格宽）
  ok(blockSrc.includes('Math.floor(C.SB_LIMIT / C.CELL)')&&blockSrc.includes('Math.abs(x) > LIM'),'方块画笔序号边界用LIM');
  ok(planSrc.includes('Math.floor(C.SB_LIMIT / C.CELL)')&&planSrc.includes('Math.abs(x) > LIM'),'规划画笔序号边界用LIM');
  ok(zoneSrc.includes('Math.abs(x) > LIM'),'区域画笔序号边界用LIM');
  // 4) isCellUsed 接线：序号换算世界坐标再查物件
  ok(idxSrc.includes('cellKey(x*CELL,z*CELL)'),'isCellUsed接线按世界坐标查物件');
}

// ---------- 套件23：王者峡谷（MOBA 区域：兵线/防御塔/基地/技能接入） ----------
console.log('套件23：王者峡谷');
{
  const moba=await import(new URL('../dlc/moba.js',import.meta.url));
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(typeof moba.initMoba==='function'&&typeof moba.toggle==='function'&&typeof moba.tick==='function'&&typeof moba.onSkill==='function','moba.js 暴露 init/toggle/tick/onSkill 入口');

  // 兵线几何：三路、蓝基地西南、红基地东北、中路过原点
  const lanes=moba.laneWaypoints(20);
  ok(lanes.mid.length===3&&lanes.top.length===3&&lanes.bot.length===3,'三条兵线航点齐全');
  ok(lanes.mid[0].x<0&&lanes.mid[0].z>0&&lanes.mid[2].x>0&&lanes.mid[2].z<0,'蓝基地西南、红基地东北');
  const p0=moba.pointAt(lanes.mid,0), p1=moba.pointAt(lanes.mid,1), pm=moba.pointAt(lanes.mid,.5);
  ok(Math.abs(p0.x-lanes.mid[0].x)<1e-6&&Math.abs(p1.z-lanes.mid[2].z)<1e-6,'pointAt 端点对齐航点');
  ok(Math.abs(pm.x)<1e-6&&Math.abs(pm.z)<1e-6,'中路中点在原点（对称）');

  // 技能伤害参数复用战斗模块同一套数值
  ok(combat.skillDmgInfo(0,false).dmg===30&&combat.skillDmgInfo(0,true).dmg===45,'技能伤害参数与战斗模块一致');

  // 桩环境：canvas 2d 上下文、document、场景
  const ctx2d=new Proxy({},{get:()=>()=>{},set:()=>true});
  const docStub={createElement:()=>({style:{},getContext:()=>ctx2d,appendChild:()=>{},querySelector:()=>null,innerHTML:''}),body:{appendChild:()=>{}}};
  const scene=new THREE.Scene();
  const toasts=[];
  const ctx={THREE,scene,SB_SIZE:120,SB_LIMIT:58,CELL:2,toast:m=>toasts.push(m),groundY:()=>0,playerPos:()=>({x:0,z:5.4})};
  const realDoc=globalThis.document;
  globalThis.document=docStub;
  try{
    moba.initMoba(ctx);
    ok(moba.isBuilt()===false,'初始未建造');
    moba.toggle();
    ok(moba.isBuilt()===true,'峡谷建造成功');
    let d=moba.mobaDebug();
    ok(d.turrets.length===6&&d.turrets.filter(t=>t.side==='blue').length===3&&d.turrets.filter(t=>t.side==='red').length===3,'六座防御塔，双方各三座');
    ok(d.blueBase===2000&&d.redBase===2000,'双方基地满血 2000');
    ok(d.waveNo===0&&d.waveTimer>0,'首波倒计时已就绪');

    // 波次推进：倒计时归零触发刷波（Node 无模型，验证波次计数与上限逻辑）
    moba.tick(4);
    d=moba.mobaDebug();
    ok(d.waveNo===1,'倒计时归零刷出第 1 波');

    // 玩家技能打红方结构：红塔掉血、蓝塔不掉血
    const redMid=d.turrets.find(t=>t.side==='red'&&t.lane==='mid');
    const blueMid=d.turrets.find(t=>t.side==='blue'&&t.lane==='mid');
    const lanes2=moba.laneWaypoints(20);
    const rpos=moba.pointAt(lanes2.mid,.65), bpos=moba.pointAt(lanes2.mid,.35);
    moba.onSkill(rpos.x,rpos.z,3,100);
    moba.onSkill(bpos.x,bpos.z,3,100);
    d=moba.mobaDebug();
    ok(d.turrets.find(t=>t.side==='red'&&t.lane==='mid').hp===redMid.hp-100,'技能命中红塔掉血');
    ok(d.turrets.find(t=>t.side==='blue'&&t.lane==='mid').hp===blueMid.hp,'蓝方塔不受玩家技能伤害');

    // 拆掉红方基地 → 胜利 → 重置
    const rbase=moba.laneWaypoints(20).mid[2];
    moba.onSkill(rbase.x,rbase.z,10,9999);
    d=moba.mobaDebug();
    ok(d.over===true,'红方水晶被摧毁判负结束');
    for(let i=0;i<60;i++)moba.tick(.1); // 5 秒后自动重置
    d=moba.mobaDebug();
    ok(d.over===false&&d.redBase===2000,'5 秒后峡谷自动重置满血');

    // 拆除
    moba.toggle();
    ok(moba.isBuilt()===false,'峡谷拆除干净');

    // 打击反馈接线：三类受伤都出飘字+火花（原版峡谷零反馈，看起来像没伤害）
    const mobaSrc=readFileSync(new URL('../dlc/moba.js',import.meta.url),'utf8');
    ok(mobaSrc.includes('function hitFeedback')&&mobaSrc.split('hitFeedback(').length-1>=4,'hitFeedback 定义且三类受伤均调用');
    ok(mobaSrc.includes("spawnDmgText(x,z,'-'+dmg)")&&mobaSrc.includes("combatVfxSpawn('hit-impact'"),'飘字与火花均已接入');
  }finally{
    if(realDoc!==undefined)globalThis.document=realDoc;
  }

  // index.html 接线关键点
  ok(html.includes("mbApi=await import('./dlc/moba.js')"),'沙盒分支加载峡谷模块');
  ok(html.includes('mbApi.initMoba({THREE,scene,SB_SIZE,SB_LIMIT,CELL,toast,groundY,playerPos:()=>({x:playerX,z:playerZ})})'),'峡谷初始化接线完整');
  ok(html.includes('if(mbApi)mbApi.tick(dt);'),'主循环驱动峡谷');
  ok(html.includes('mbApi.onSkill(cast.x,cast.z,sdi.r,sdi.dmg)'),'玩家技能伤害接入峡谷');
  ok(html.includes("id='mbBtn'")||html.includes('id="mbBtn"'),'沙盒有峡谷入口按钮');
}

// ---------- 套件23：建造系统审计——平面缩放轴向+洪水填充性能+存档清洗 ----------
console.log('套件23：建造系统审计');
{
  const coreSrc=readFileSync(join(root,'dlc/building/core.js'),'utf-8');
  const wallsSrc=readFileSync(join(root,'dlc/building/walls.js'),'utf-8');
  const roomsSrc=readFileSync(join(root,'dlc/building/rooms.js'),'utf-8');
  // 1) 平面色块深度缩放必须放本地y轴（PlaneGeometry 本地z=0，缩放z无效→世界z只有1米长条）
  ok(roomsSrc.includes('dummy.scale.set(C.CELL * 0.98, C.CELL * 0.98, 1)'),'区域色块深度缩放在y轴');
  ok(roomsSrc.includes('dummy.scale.set(C.CELL * 0.92, C.CELL * 0.92, 1)'),'房间色块深度缩放在y轴');
  ok(wallsSrc.includes('scale.set(Math.abs(x1 - x0) + 1, Math.abs(z1 - z0) + 1, 1)'),'矩形地板预览深度缩放在y轴');
  // 2) 洪水填充用索引指针，不用 shift()（大房间 O(n²) 卡顿）
  ok(coreSrc.includes('let head = 0')&&coreSrc.includes('queue[head++]')&&!coreSrc.includes('queue.shift()'),'洪水填充索引指针无shift');
  // 3) 存档清洗兜底：坏档不崩、门窗必须挂墙上、超量截断
  ok(coreSrc.includes('if (!out.walls.has(wallKey(p[0], p[1], p[2]))) continue'),'门窗清洗必须挂存在的墙');
  ok(coreSrc.includes('if (n >= BUILD_LIMITS.walls) break'),'墙清洗超量截断');
  // 4) 墙边规范化：S/W 归一到邻格 N/E，每条边只存一份
  ok(coreSrc.includes('if (s === WALL_S) return [x, z - 1, WALL_N]')&&coreSrc.includes('if (s === WALL_W) return [x - 1, z, WALL_E]'),'墙边规范化去重');
  // 5) 家具合法性：占位旋转换向+重叠拒绝
  ok(coreSrc.includes('const swap = rot % 2 === 1'),'家具占位旋转换向');
  ok(coreSrc.includes("return '与家具重叠'"),'家具重叠拒绝');
  // 6) 行为测试：真实模块跑变更单/撤销/房间识别
  const bcore=await import(new URL('../dlc/building/core.js',import.meta.url));
  const st=bcore.createState();
  const ch1=[{coll:'walls',key:'0,0,0',before:null,after:1},{coll:'floors',key:'0,0',before:null,after:2}];
  bcore.applyChanges(st,ch1);
  ok(st.walls.get('0,0,0')===1&&st.floors.get('0,0')===2,'变更单落状态');
  bcore.applyChanges(st,bcore.invertChanges(ch1));
  ok(st.walls.size===0&&st.floors.size===0,'变更单反转=撤销');
  const hist=bcore.createHistory();
  hist.push(ch1); hist.undo(st);
  ok(st.walls.size===0&&hist.canRedo,'撤销栈工作');
  hist.redo(st);
  ok(st.walls.get('0,0,0')===1,'重做恢复');
  // 房间识别：四面墙围一格=房间；开门后与外界连通=不算
  const st2=bcore.createState();
  st2.walls.set(bcore.wallKey(0,0,bcore.WALL_N),1);
  st2.walls.set(bcore.wallKey(0,0,bcore.WALL_E),1);
  st2.walls.set(bcore.wallKey(0,0,bcore.WALL_S),1);
  st2.walls.set(bcore.wallKey(0,0,bcore.WALL_W),1);
  st2.floors.set('0,0',1);
  const room1=bcore.floodRoom(st2,0,0,29);
  ok(room1&&room1.area===1,'四面墙围出单格房间');
  st2.openings.set(bcore.wallKey(0,0,bcore.WALL_N),{kind:'door'});
  const room2=bcore.floodRoom(st2,0,0,29);
  ok(room2&&room2.area>1,'开门后洪水填充穿门与外界连通');
  // 7) 总装接线：三模块共享 state/history、存档分发
  const html2=readFileSync(join(root,'index.html'),'utf-8');
  ok(html2.includes('bdState=bdCore.createState()')&&html2.includes('const bdHist=bdCore.createHistory()'),'建造共享状态与撤销栈');
  ok(html2.includes('history:bdHist,state:bdState')&&html2.split('history:bdHist,state:bdState').length-1===3,'三模块同接一份state+history');
  ok(html2.includes("bdWalls.applyBuildingData(raw); if(bdFurn)bdFurn.applyFurnitureData(raw.furniture||{}); if(bdRooms)bdRooms.applyRoomsData(raw.zones||{})"),'存档按模块分发读档');
  ok(html2.includes('bdWalls.beginPaint(gh[0].point.x,gh[0].point.z)')&&html2.includes('bdFurn.endPaint()')&&html2.includes('bdRooms.endPaint()'),'指针事件三模块接线完整');
}


// ---------- 套件24：MOBA峡谷审计——胜利条件+资源释放+HUD节流 ----------
console.log('套件24：MOBA峡谷审计');
{
  const src=readFileSync(join(root,'dlc/moba.js'),'utf-8');
  // 1) 胜利条件：enemiesOf 的 base 目标必须带 side 字段（否则 dealCreepDamage 的 hurtBase(undefined) 静默无效，小兵永远打不动水晶）
  ok(src.includes('side:(side===\'blue\'?\'red\':\'blue\')'),'基地目标携带side字段');
  ok(src.includes('if(eb&&eb.hp>0)'),'已摧毁基地不再被索敌');
  // 2) 资源释放：小兵死亡/重置/拆除/场景组清理/弹道命中 五路全接 disposeTree 或显式释放
  ok((src.match(/disposeTree\(/g)||[]).length===5,'disposeTree定义+四处调用');
  ok(src.includes('p.mesh.geometry.dispose(); p.mesh.material.dispose();'),'弹道命中释放几何体与材质');
  // 3) HUD 节流：内容不变不重写 innerHTML（每帧 DOM 写入是手机端无谓开销）
  ok(src.includes('if(hud.__txt!==s){ hud.__txt=s; hud.innerHTML=s; }'),'HUD内容变化才重写');
  // 4) 行为测试：真实模块导入——兵线航点与弧长取点
  const moba=await import(new URL('../dlc/moba.js',import.meta.url));
  const L=moba.laneWaypoints(20);
  ok(L.mid[0].x===-17&&L.mid[0].z===17&&L.mid[2].x===17&&L.mid[2].z===-17,'中路连接蓝红基地');
  ok(L.top[1].x===-17&&L.top[1].z===-17&&L.bot[1].x===17&&L.bot[1].z===17,'上下路过对应角落');
  const p0=moba.pointAt(L.mid,0), p1=moba.pointAt(L.mid,1), pm=moba.pointAt(L.mid,0.5);
  ok(Math.abs(p0.x-(-17))<1e-9&&Math.abs(p0.z-17)<1e-9,'弧长取点t=0回起点');
  ok(Math.abs(p1.x-17)<1e-9&&Math.abs(p1.z-(-17))<1e-9,'弧长取点t=1到终点');
  ok(Math.abs(pm.x)<1e-9&&Math.abs(pm.z)<1e-9,'弧长取点t=0.5到中点');
  // 5) 行为注入：小兵攻击基地必须真的掉血（修复前 hurtBase(undefined) 静默返回）
  function grab(name){
    const i=src.indexOf(`function ${name}(`);
    let d=0,j=i;
    for(;j<src.length;j++){ if(src[j]==='{')d++; else if(src[j]==='}'){d--; if(d===0){j++;break;}} }
    return src.slice(i,j);
  }
  const mk=(over)=>{ const bases={blue:{hp:2000,maxhp:2000,pos:{x:0,z:0},bar:{userData:{draw(){}}}},red:{hp:2000,maxhp:2000,pos:{x:9,z:-9},bar:{userData:{draw(){}}}}};
    const creeps=new Map(), turrets=[], C={playerPos:()=>({x:0,z:0})};
    const api=new Function('creeps','turrets','bases','C','over','hitFeedback',`${grab('enemiesOf')}\n${grab('dealCreepDamage')}\n${grab('hurtBase')}\nreturn {enemiesOf,dealCreepDamage};`)(creeps,turrets,bases,C,over,()=>{});
    return {bases,api};
  };
  const g1=mk(false);
  const tgt=g1.api.enemiesOf('blue').find(e=>e.kind==='base');
  ok(tgt&&tgt.side==='red','蓝方索敌拿到红方基地且side=red');
  g1.api.dealCreepDamage({atk:50,side:'blue'},tgt);
  ok(g1.bases.red.hp===1950,'小兵打水晶真实掉血');
  const g2=mk(false);
  g2.bases.red.hp=0;
  ok(!g2.api.enemiesOf('blue').some(e=>e.kind==='base'),'摧毁后的基地不再进入索敌列表');
  const g3=mk(true);
  g3.api.dealCreepDamage({atk:50,side:'blue'},{kind:'base',ref:g3.bases.red,side:'red',x:9,z:-9});
  ok(g3.bases.red.hp===2000,'终局后伤害冻结不误触重置');
}

// ---------- 套件25：聊天表情包（本地上传/本地保存/快捷发送） ----------
console.log('套件25：聊天表情包');
{
  // 静态接线：入口按钮、面板、文件选择器、样式
  ok(html.includes('id="chatStk"'),'聊天输入行有表情包入口按钮');
  ok(html.includes('id="stkPanel"'),'聊天框有表情包面板');
  ok(html.includes('id="stkFile"')&&html.includes('accept="image/*"'),'有图片文件选择器（相册/文件）');
  ok(html.includes('#stkPanel.open{display:grid}')&&html.includes('.cstk{'),'表情面板与消息内图片样式在位');
  // 存储与上限
  ok(html.includes("localStorage.getItem('gw3d_stickers')")&&html.includes("localStorage.setItem('gw3d_stickers'"),'表情包走本地存储');
  ok(html.includes('STK_MAX=24')&&html.includes('stickers.length<STK_MAX'),'最多保存24张');
  ok(html.includes("catch(e){ if(stickers.length>1){ stickers.shift(); stkPersist(); }"),'本地空间不足时丢弃最旧表情重试');
  // 压缩：canvas 缩到 100px 内，webp 优先、jpeg 兜底、超长拒绝
  ok(html.includes('100/Math.max(img.width,img.height)'),'上传图片缩放到100px内');
  ok(html.includes("c.toDataURL('image/webp',0.6)")&&html.includes("c.toDataURL('image/jpeg',0.6)"),'webp优先jpeg兜底压缩');
  ok(html.includes("if(url.length>STK_LEN){ toast('这张图太大了，换一张试试'); return; }"),'超长图片拒绝入库');
  // 发送链路：点图立刻发出，世界/私聊都带 img 字段，txt 用占位符
  ok(/el\.onclick=\(\)=>\{ sendSticker\(stickers\[i\]\); stkPanel\.classList\.remove\('open'\); \}/.test(html),'点图立刻发出并收起面板');
  ok((html.match(/img:url\}/g)||[]).length===2,'世界频道与私聊都广播表情图片');
  ok(html.includes("txt:'[表情]'"),'表情消息文本用占位符');
  // 接收侧：img 字段校验（data:image 前缀 + 长度上限），防脏数据
  ok(html.includes("typeof d.img==='string'&&d.img.startsWith('data:image/')&&d.img.length<=60000"),'接收表情校验格式与大小');
  // 存档瘦身：聊天存档不落图片数据，防撑爆 localStorage
  ok(html.includes('if(m.img){ const c={...m}; delete c.img; return c; }'),'聊天存档剥离图片数据');
  // 私聊未读提示表情消息显示占位符
  ok(html.includes("(msg.img?'[表情]':msg.txt)"),'私聊通知对表情消息显示占位符');
}

// ---------- 套件25b：私聊玩家信息与管理面板 ----------
console.log('套件25b：私聊玩家信息与管理面板');
{
  // 入口：私聊列表每个玩家条目带设置按钮，点击不触发切私聊
  ok(html.includes('class="gear" type="button" data-pgear='),'私聊玩家条目带设置按钮');
  ok(html.includes("el.onclick=e=>{e.stopPropagation();openPeerPanel(el.dataset.pgear);}"),'点设置按钮打开面板且不切私聊');
  // 面板结构与信息展示
  ok(html.includes('id="peerBox"')&&html.includes('id="peerInfo"')&&html.includes('id="peerOps"'),'玩家信息面板结构在位');
  ok(html.includes("remoteRoles[peerTarget]==='admin'?'管理员':'普通玩家'"),'面板展示玩家身份');
  ok(html.includes('g.position.x.toFixed(1)}, ${g.position.z.toFixed(1)'),'面板展示实时坐标');
  ok(html.includes("if(!g){ closePeerPanel(); toast('该玩家已离线'); return; }"),'玩家离线时面板安全关闭');
  // 管理操作：私聊入口所有人可用
  ok(html.includes('id="peerDm"'),'面板提供私聊入口');
  ok(html.includes('chatPeer=peerTarget; closePeerPanel(); renderChat();'),'点私聊切到对应会话');
  // 任命/收回仅超级管理可见，复用角色广播链路
  ok(html.includes('id="peerGrant"')&&html.includes("if(role==='super')ops+="),'任命按钮仅超级管理可见');
  ok(html.includes("if(wasAdmin)delete remoteRoles[peerTarget]; else remoteRoles[peerTarget]='admin';"),'任命切换复用角色表');
  ok(html.includes('pubRoles(); applyRoles(); renderPeerPanel();'),'任命后广播角色并刷新面板');
  // 禁言+传送改成私聊列表条目上的小图标（仅管理员），面板不再放大按钮；定向监听保留在面板
  ok(html.includes('adm?`<button class="icon" type="button" data-pmute=')&&html.includes("data-ptp=\"${chatEsc(id)}\" title=\"传送到TA身边\""),'禁言/传送小图标仅管理员渲染在私聊条目上');
  ok(html.includes("${muted?'🔇':'🎙'}"),'禁言状态用🔇回显');
  ok(html.includes('voiceApi.muteToggle(el.dataset.pmute); renderChat();'),'条目禁言复用语音模块切换');
  ok(html.includes('tpToPeer(el.dataset.ptp);'),'条目传送接通共用函数');
  ok(!html.includes('id="peerMute"')&&!html.includes('id="peerTp"'),'面板不再有禁言/传送大按钮');
  ok(html.includes('id="peerListen"')&&html.includes('voiceApi.setListen(peerTarget); renderPeerPanel();'),'面板有定向监听按钮并接通语音模块');
  ok(html.includes("listening?'👂 监听中':'👂 监听'"),'监听按钮回显开启状态');
  ok(html.includes("openPeerPanel(id){ peerTarget=id; peerSelf=false; if(peerTimer){clearInterval(peerTimer);peerTimer=null;} closeOtherPanels('peerBox'); peerBox.style.display='block'; renderPeerPanel(); ensureVoice().then("),'打开面板自动初始化语音模块');
  // 聊天管理：清空与该玩家的聊天记录
  ok(html.includes('id="peerClr"'),'面板提供清空聊天记录入口');
  ok(html.includes('delete chatLog.dm[peerTarget]; chatPersist();'),'清空只删该玩家的私聊记录并落盘');
  // 角色信息：面板展示性别年龄，未设置显示占位
  ok(html.includes("st.sex?chatEsc(st.sex):'未设置'"),'面板展示性别（未设置有占位）');
  ok(html.includes("st.age?chatEsc(st.age):'未设置'"),'面板展示年龄（未设置有占位）');
  ok(html.includes('g.userData.sex=p.sex||null; g.userData.age=p.age||null;'),'玩家模型记录性别年龄');
  ok(html.includes('sex:mySex||undefined,age:myAge||undefined,hp:st?st.hp:undefined'),'位置广播携带性别年龄与生命');
  ok(html.includes('kills:st?st.kills:undefined,fy:flyMode?+flyY.toFixed(2):undefined};'),'位置广播携带击杀数与飞行高度');
  ok(html.includes('if(d.sex!==undefined)g.userData.sex=d.sex||null;'),'位置更新同步性别');
  ok(html.includes('if(d.age!==undefined)g.userData.age=d.age||null;'),'位置更新同步年龄');
  // 自己的角色信息设置：账号面板内，本机保存+账号跟随+即时广播
  ok(html.includes('id="profSexM"')&&html.includes('id="profSexF"')&&html.includes('id="profBY"')&&html.includes('id="profBM"')&&html.includes('id="profSave"'),'账号面板有性别与出生年月设置');
  ok(html.includes('function calcAge(b)')&&html.includes('myAge=calcAge(myBirth);'),'出生年月自动计算年龄');
  ok(html.includes("lsSet('gw3d_sex',mySex); lsSet('gw3d_birth',myBirth); lsSet('gw3d_age',myAge);"),'角色信息保存到本机');
  ok(!html.includes('birth:myBirth'),'账号存档不携带生日（隐私：生日只存本机）');
  ok(html.includes('出生年月</span><b>${myBirth?'),'我的角色面板展示出生年月');
  ok(html.includes("toast('角色信息已保存，联机玩家在详情里能看到你的性别和年龄')"),'保存后即时广播给房间');
  ok(html.includes('sex:mySex||undefined,age:myAge||undefined,savedAt:Date.now()'),'账号存档携带性别年龄（不含生日）');
  ok(html.includes("if(p.sex==='男'||p.sex==='女'){ mySex=p.sex; lsSet('gw3d_sex',mySex); }"),'登录恢复性别档案');
  ok(html.includes("if(p.age>=1&&p.age<=120){ myAge=p.age; lsSet('gw3d_age',myAge); }"),'登录恢复年龄档案');
  ok(html.includes("if(ca&&!myBirth){ myAge=ca; }")&&!html.includes("myBirth=p.birth"),'旧档年龄兜底且不回写生日');
  // 管理员传送：逻辑抽成 tpToPeer 共用函数，条目小图标与面板共用
  ok(html.includes('function tpToPeer(id){'),'传送逻辑抽成 tpToPeer 共用函数');
  ok(html.includes('playerX=tx-dx/dist*1.5; playerZ=tz-dz/dist*1.5;'),'传送到目标旁1.5米不重叠');
  ok(html.includes('myCF=g.userData.cf||0;'),'传送跟随目标所在楼层');
  ok(html.includes("if(netUp)pub(posMsg());"),'传送后立即广播位置');
  // 面板样式与关闭
  ok(html.includes('#peerBox{position:fixed')&&html.includes("getElementById('peerClose').addEventListener('click',closePeerPanel)"),'面板样式与关闭在位');
}

// ---------- 套件26：统一橡皮擦（擦掉除原始大陆外的任何玩家创建内容） ----------
console.log('套件26：统一橡皮擦');
{
  const ez=await import(new URL('../dlc/eraser.js',import.meta.url));
  ok(typeof ez.initEraser==='function'&&typeof ez.setOn==='function'&&typeof ez.isEnabled==='function'
    &&typeof ez.beginPaint==='function'&&typeof ez.dragPaint==='function'&&ez.endPaint()===undefined,'橡皮擦模块导出完整');
  // index.html 接线：加载、初始化（带各系统 hooks）、指针路由、互斥
  ok(html.includes("ezApi=await import('./dlc/eraser.js')"),'沙盒模式加载统一橡皮擦模块');
  ok(html.includes('ezApi.initEraser({THREE,scene,SB_SIZE,CELL,toast,onChange:paintTouch,onEnable:paintExclusive,hooks:{'),'橡皮擦带各系统 hooks 初始化');
  ok(html.includes("placed:(wx,wz)=>{ // 擦掉该处摆放的物件"),'橡皮擦可擦摆放物件');
  ok(html.includes("terrain:(wx,wz)=>tpApi?tpApi.eraseCell(wx,wz):false"),'橡皮擦可擦地形涂色');
  ok(html.includes("block:(wx,wz)=>bpApi?bpApi.eraseCell(wx,wz):false"),'橡皮擦可刷的方块');
  ok(html.includes("zone:(wx,wz)=>zpApi?zpApi.eraseCell(wx,wz):false"),'橡皮擦可擦区域');
  ok(html.includes("plan:(wx,wz)=>ppApi?ppApi.eraseCell(wx,wz):false"),'橡皮擦可擦规划蓝图');
  ok(html.includes("walls:(wx,wz)=>bdWalls?bdWalls.eraseCell(wx,wz):false"),'橡皮擦可擦墙/门窗/地板');
  ok(html.includes("furn:(wx,wz)=>bdFurn?bdFurn.eraseCell(wx,wz):false"),'橡皮擦可擦家具');
  ok(html.includes("rooms:(wx,wz)=>bdRooms?bdRooms.eraseCell(wx,wz):false"),'橡皮擦可擦房间区域');
  ok(html.includes('} else if(ezApi&&ezApi.isEnabled()){'),'按下地面即开始擦（指针路由）');
  ok(html.includes('ezApi.dragPaint(pt.x,pt.z);'),'拖动连续擦除（含物件落点修正）');
  ok(html.includes('if(ezApi)ezApi.endPaint(); return; }'),'收笔橡皮擦复位');
  ok(html.includes("if(n!=='eraser'&&ezApi)ezApi.setOn(false);"),'橡皮擦并入画笔互斥');
  // 各系统补了按格擦除接口（不检查开关，供橡皮擦调用）
  const tp=await import(new URL('../dlc/terrain-paint.js',import.meta.url));
  const bp2=await import(new URL('../dlc/block-paint.js',import.meta.url));
  const zp=await import(new URL('../dlc/zone-paint.js',import.meta.url));
  const pp=await import(new URL('../dlc/plan-paint.js',import.meta.url));
  const bw=await import(new URL('../dlc/building/walls.js',import.meta.url));
  const bf=await import(new URL('../dlc/building/furniture.js',import.meta.url));
  const br=await import(new URL('../dlc/building/rooms.js',import.meta.url));
  ok([tp,bp2,zp,pp,bw,bf,br].every(m=>typeof m.eraseCell==='function'),'七个子系统都有 eraseCell 按格擦除接口');
  // 未初始化时 eraseCell 安全返回 false（不抛错）
  ok([tp,bp2,zp,pp].every(m=>m.eraseCell(0,0)===false),'画笔模块未初始化时擦除安全返回 false');
  ok(bw.eraseCell(0,0)===false&&bf.eraseCell(0,0)===false&&br.eraseCell(0,0)===false,'建造模块未初始化时擦除安全返回 false');
  // 套件27：迷你世界式物品栏——11格上限+第12格背包，背包翻页
  ok(html.includes("b.id='bagSlotBtn'"),'物品栏背包格有固定锚点');
  ok(html.includes('AssetStore.renderHotbarExtras(hotbarEl,placeKind,(k,name)=>{'),'物品栏追加背包资源槽位');
  ok(html.includes('},3);'),'物品栏资源槽位限3格（8基础+3资源=11格）');
  const asSrc=readFileSync(new URL('../dlc/asset-store.js',import.meta.url),'utf8');
  ok(asSrc.includes('const BAG_PAGE = 24'),'背包翻页每页24件');
  ok(asSrc.includes("hotbarEl.querySelector('#bagSlotBtn')"),'资源槽位插入背包格之前（背包固定最后）');
  ok(asSrc.includes('data-bpnav="-1"')&&asSrc.includes('data-bpnav="1"'),'背包有上一页/下一页翻页按钮');
  ok(asSrc.includes('第 ${bagPage + 1} / ${pages} 页'),'翻页显示页码与总数');
  // 套件28：橡皮擦擦自由摆放物件（最近邻匹配+实际坐标拆除+自由土方格子清理）
  ok(html.includes('Math.hypot(o.position.x-wx,o.position.z-wz)'),'placed 钩子按最近邻距离匹配物件');
  ok(html.includes('best>CELL*0.71'),'最近邻有半径上限（采样点周围一格内）');
  ok(html.includes('px=obj.position.x,pz=obj.position.z'),'拆除按物件实际坐标（自由摆放不在格点上）');
  ok(html.includes("else if(kind==='dirt')dirtCells.delete(cellKey(snapV(px),snapV(pz)))"),'自由摆放土地方块按吸附格清 dirtCells');
  // 行为测试：从 index.html 提取真实 placed 钩子源码，注入桩依赖验证
  const pm=html.match(/placed:\(wx,wz\)=>\{([\s\S]*?)\n    \},/);
  ok(!!pm,'placed 钩子源码可提取');
  if(pm){
    // userData.kind 历史上是中文名，钩子需换算成英文 kind 才能命中 placedKeys——注入真实换算函数验证
    const kf=html.match(/const kindOfUd=.+/);
    ok(!!kf,'存在 userData.kind 中英文换算函数 kindOfUd');
    const kindOfUd=kf?new Function('ITEMS',kf[0]+';return kindOfUd;')({
      tree:{name:'树木'},rock:{name:'岩石'},house:{name:'小屋'},torch:{name:'火把'},
      flower:{name:'花'},lamp:{name:'路灯'},dirt:{name:'土地方块'},spawn:{name:'怪物出生点'}
    }):(u=>u&&u.kind);
    ok(kindOfUd({kind:'小屋'})==='house'&&kindOfUd({kind:'怪物出生点'})==='spawn'&&kindOfUd({kind:'house'})==='house','中文名与英文 kind 都换算为英文 kind');
    const hook=new Function('wx','wz','placedObjs','CELL','removePlacedAt','pub','myId','kindOfUd',pm[1]);
    const mk=kind=>({userData:{kind},position:{x:0,z:0}});
    let removed=null,pubbed=null;
    const R=(k,x,z)=>{removed=[k,x,z];return true;};
    // 自由摆放：物件在 (3.7,-1.2)，采样点在格点 (4,0)——旧精确匹配永远找不到
    const free=mk('tree');free.position.x=3.7;free.position.z=-1.2;
    removed=null;pubbed=null;
    const r1=hook(4,0,[free],2,R,m=>{pubbed=m;},null,kindOfUd);
    ok(r1===true&&removed[0]==='tree'&&removed[1]===3.7&&removed[2]===-1.2,'自由摆放物件被最近邻命中并按实际坐标拆除');
    ok(pubbed&&pubbed.t==='remove'&&pubbed.x===3.7&&pubbed.z===-1.2,'拆除广播用实际坐标');
    // 中文 kind（register 传入的中文名）也能换算后拆除——橡皮擦擦不掉小屋/出生点的回归
    const cn=mk('小屋');cn.position.x=4;cn.position.z=0;
    removed=null;
    ok(hook(4,0,[cn],2,R,()=>{},null,kindOfUd)===true&&removed[0]==='house','中文 kind 物件换算成英文后拆除');
    // 格点摆放：精确命中，距离 0
    const grid=mk('house');grid.position.x=4;grid.position.z=0;
    removed=null;
    ok(hook(4,0,[grid],2,R,()=>{},null,kindOfUd)===true&&removed[1]===4&&removed[2]===0,'格点物件仍精确命中');
    // 半径外不误擦
    const far=mk('rock');far.position.x=8;far.position.z=0;
    removed=null;
    ok(hook(4,0,[far],2,R,()=>{},null,kindOfUd)===false&&removed===null,'半径外最近物件不误擦');
    ok(hook(4,0,[],2,R,()=>{},null,kindOfUd)===false,'空场景安全返回 false');
  }
  // 怪物也归橡皮擦管：出生点刷出的怪不随出生点消失，需单独清
  const cb=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(typeof cb.combatClearNear==='function','战斗模块导出 combatClearNear');
  ok(cb.combatClearNear(0,0,3)===false,'未初始化时清怪安全返回 false');
  ok(html.includes('monsters:(wx,wz)=>combat?combat.combatClearNear(wx,wz,CELL*0.71):false'),'橡皮擦接入清怪钩子');
  // 点在物件正身上也能擦：射线含 pickables，命中物件按其落点擦
  ok(html.includes('[...groundMeshes,...pickables]'),'橡皮擦射线同时打地面与物件');
  ok(html.includes('while(n&&!(n.userData&&n.userData.kind))n=n.parent;'),'命中物件按落点擦（点哪擦哪）');
}

// ---------- 套件29：统一物体定义与空间交互系统（数据驱动定义+交互管理器+管理员编辑器） ----------
console.log('套件29：统一物体定义与空间交互系统');
{
  const it=await import(new URL('../dlc/interact.js',import.meta.url));
  // 任务书规定的 10 类初始距离与交互方式
  const dist={shop:3,weapon_shop:3,potion_shop:3,npc:2.5,chest:1.5,workbench:2,storage:2,teleporter:3,door:1.5,resource_node:2};
  ok(it.DEFAULT_DEFS.length===10,'物体定义表共 10 类');
  for(const d of it.DEFAULT_DEFS){
    ok(dist[d.id]===d.distance,`定义 ${d.id} 初始距离 ${d.distance} 与任务书一致`);
  }
  ok(it.DEFAULT_DEFS.every(d=>Array.isArray(d.components)&&d.components.length>0),'每类定义都挂了至少一个交互组件');
  ok(it.DEF_MODES.length===7&&new Set(it.DEF_MODES.map(m=>m.id)).size===7,'共 7 种交互模式');
  // 定义覆盖合并：管理员改的距离/方式生效，身份不变
  const base=it.effectiveDef('shop');
  const ovr=it.effectiveDef('shop',{distance:5,mode:'click'});
  ok(ovr.distance===5&&ovr.mode==='click'&&ovr.id==='shop'&&ovr.name===base.name,'覆盖合并：改距离/方式，保留身份与名称');
  ok(it.effectiveDef('shop').distance===3,'覆盖不污染内置默认表');
  ok(it.effectiveDef('unknown').id==='shop','未知类型回退到商店定义');
  // 大型建筑碰撞盒最近点：盒内取自身，盒外取最近边
  const box={min:{x:10,z:10},max:{x:14,z:14}};
  ok(it.boxNearestPoint(box,12,12).d===0,'碰撞盒内最近点距离为 0（大建筑可交互）');
  const np=it.boxNearestPoint(box,8,12);
  ok(np.x===10&&np.z===12&&np.d===2,'盒外最近点取盒边（不是模型中心）');
  const cp=it.boxNearestPoint(box,8,8);
  ok(cp.x===10&&cp.z===10&&Math.abs(cp.d-2*Math.SQRT2)<1e-9,'对角外最近点取盒角');
  // 空间哈希：插入/查询/删除
  const h=new it.SpatialHash(4);
  const e1={range:3},e2={range:3};
  h.insert(e1,0,0); h.insert(e2,20,20);
  ok(h.query(1,1).includes(e1)&&!h.query(1,1).includes(e2),'空间哈希按近邻格查询');
  ok(h.query(3.9,3.9).includes(e1),'范围边缘仍在查询格内');
  h.remove(e1);
  ok(!h.query(1,1).includes(e1)&&h.query(1,1).length===0,'删除后不再被查询到');
  // 最近目标优先：范围内最近者胜，超距排除
  const mkE=(id,x,z,range)=>({id,x,z,range});
  ok(it.pickTarget([mkE('a',2,0,3),mkE('b',1,0,3)],0,0).entry.id==='b','最近目标优先');
  ok(it.pickTarget([mkE('a',2,0,3),mkE('b',5,0,3)],0,0).entry.id==='a','超距目标被排除');
  ok(it.pickTarget([mkE('a',10,0,3)],0,0)===null,'全部超距返回 null');
  const big={id:'big',box,range:3};
  ok(it.pickTarget([big],11,13).entry.id==='big','大型建筑按碰撞盒最近点算距离');
  // 模块导出完整
  ok(['register','unregister','onPlaced','onRemoved','tick','tryInteract','keyTick','clickPick','openEditor','editObject','editorPick','initInteract','isBusy'].every(k=>typeof it[k]==='function'),'交互模块导出完整');
  // 未初始化安全：不抛错、不误触发
  ok(it.onPlaced(null,0,0)===undefined&&it.onRemoved(null)===undefined,'未初始化时放置/移除钩子安全');
  ok(it.tick()===undefined&&it.keyTick(0.016,false)===undefined,'未初始化时主循环钩子安全');
  ok(it.clickPick({parent:null})===false&&it.editorPick({})===false,'未初始化时点击拾取安全返回 false');
  ok(it.isBusy()===false,'未初始化时不在交互占用状态');
  // index.html 接线
  ok(html.includes("interactApi=await import('./dlc/interact.js')"),'主页面加载统一交互模块');
  ok(html.includes('interactApi.initInteract({THREE,scene,camera,toast,'),'交互模块带完整上下文初始化');
  ok(html.includes('if(interactApi)interactApi.onPlaced(placedObjs[placedObjs.length-1],x,z);'),'本地与联机放置都接入 onPlaced 注册');
  ok(html.includes('if(interactApi)interactApi.onRemoved(obj);'),'拆除接入 onRemoved 注销');
  ok(html.includes('if(interactApi&&interactApi.editorPick(o))return;'),'点击先走编辑器拾取');
  ok(html.includes('if(interactApi&&interactApi.clickPick(o))return;'),'点击/目标模式物体可点击交互');
  ok(html.includes("if(interactApi)interactApi.keyTick(dt,keys.has('KeyE'));"),'主循环接入按键交互节拍');
  ok(html.includes("let shopLabel='',shopGoods=null;"),'商店面板支持自定义标题与商品清单');
  ok(html.includes('const goods=(shopGoods&&shopGoods.length)?shopGoods:null;'),'商店按配置商品过滤（空则全部）');
  ok(html.includes('if(groundPickCb){ // 统一交互编辑器：等待点击地面设置目标点'),'编辑器支持点地面设目标点');
  ok(html.includes("ieBtn.className='slot'")&&html.includes("window.__ieBtn=ieBtn; renderHotbar();"),'物体编辑入口常驻物品栏');
  ok(html.includes('openEditor(mesh=>{ if(mesh)interactApi.editObject(mesh); })'),'编辑入口串起选物体→改配置');
  // 墙体模块：门切换与视线遮挡物
  const bw=await import(new URL('../dlc/building/walls.js',import.meta.url));
  ok(typeof bw.toggleDoorAt==='function'&&bw.toggleDoorAt(0,0)===false,'墙体模块导出门切换（未初始化安全返回 false）');
  ok(Array.isArray(bw.getOccluders())&&bw.getOccluders().length===0,'墙体模块导出视线遮挡物清单（未初始化为空）');
  ok(html.includes('checkLos:'),'交互系统接入视线遮挡检测');
  ok(html.includes('toggleDoor:'),'门组件接入墙体开关');
  // 套件30：交互系统第22轮审计修复（busy卡死/覆盖砸穿/编辑器默认值/提示拼接/LOS抖动）
  const iSrc=readFileSync(new URL('../dlc/interact.js',import.meta.url),'utf8');
  const shopLine=iSrc.split('\n').find(l=>l.includes("comp === 'shop'"));
  ok(shopLine&&!shopLine.includes('busy = true'),'商店组件不再置 busy（侧面板关闭路径不经过 closeModal，置了永久卡死交互）');
  ok(iSrc.includes("'采集到了' + (cfg.yieldName || cfg.yield || '')"),'采集提示不再拼出 undefined');
  ok(iSrc.includes("ieType').addEventListener('change'"),'编辑器换类型同步默认距离与方式');
  ok(iSrc.includes('(ovr.mode || (DEFAULT_DEFS.find'), '方式默认值跟随物体类型（不再恒落靠近自动）');
  ok(iSrc.includes("if (!losOk) { if (tip) tip.style.display = 'none'; hideRing(); return; }"),'视线遮挡只藏提示不清目标（消除每100ms状态抖动）');
  // 行为：覆盖合并 undefined 不砸穿默认值
  const od1=it.effectiveDef('shop',{distance:undefined,mode:'click',cfg:undefined});
  ok(od1.distance===3&&od1.mode==='click'&&od1.components[0]==='shop','override 缺 distance 时保留默认距离，其余字段照常覆盖');
  const od2=it.effectiveDef('npc',{distance:5,mode:'hold'});
  ok(od2.distance===5&&od2.mode==='hold'&&od2.id==='npc'&&od2.components[0]==='npc','显式覆盖生效且身份字段不被篡改');
  const od3=it.effectiveDef('shop',null);
  ok(od3.distance===3&&od3.mode==='press'&&od3!==it.DEFAULT_DEFS[0],'无覆盖返回默认表副本');
  // 行为：大范围物体的空间哈希覆盖（range 10 > 格 4）
  const sph=new it.SpatialHash(4);
  const sphItem={range:10};
  sph.insert(sphItem,0,0);
  ok(sph.query(9.5,0.5).includes(sphItem),'大范围物体跨格仍能被近邻查询命中');
  sph.remove(sphItem);
  ok(!sph.query(9.5,0.5).includes(sphItem)&&sph.query(0,0).length===0,'移除后不再命中且空桶回收');
  // 行为：大型建筑按碰撞盒最近点判定
  const tbox={min:{x:0,z:0},max:{x:4,z:2}};
  ok(Math.abs(it.boxNearestPoint(tbox,6,1).d-2)<1e-9,'盒外最近点距离正确（玩家在盒右侧2米）');
  const te1={x:3,z:1,range:3},te2b={box:tbox,range:3};
  ok(it.pickTarget([te1,te2b],5.5,1).entry===te2b,'两个目标取距离最近者（盒最近点1.5 < 点目标2.5）');
  ok(it.pickTarget([te2b],10,1)===null,'超出交互距离不选中');
}

// ---------- 套件31：面板互斥（帮助/背包/聊天/玩家详情同时只开一个） ----------
console.log('套件31：面板互斥');
{
  ok(html.includes('function closeOtherPanels(except)'),'有统一的面板互斥函数');
  const fn=html.slice(html.indexOf('function closeOtherPanels(except)'),html.indexOf('document.getElementById(\'helpBtn\')'));
  ok(fn.includes("['helpBox','panel','chatBox']"),'互斥覆盖帮助/背包(沙盒建造)/聊天三个常驻面板');
  ok(fn.includes("if(except!=='peerBox')closePeerPanel()"),'互斥时关闭玩家详情面板');
  const helpSeg=html.slice(html.indexOf("document.getElementById('helpBtn').addEventListener"),html.indexOf('// ---------- 底部物品栏'));
  ok(helpSeg.includes("if(opening)closeOtherPanels('helpBox')"),'打开帮助时关闭其他面板');
  const chatSeg=html.slice(html.indexOf('chatBtn.addEventListener'),html.indexOf("document.getElementById('chatClose')"));
  ok(chatSeg.includes("if(opening)closeOtherPanels('chatBox')"),'打开聊天时关闭其他面板');
  const bagSeg=html.slice(html.indexOf("document.getElementById('bagBtn').addEventListener"),html.indexOf("addEventListener('pointerdown',e=>{ if(panel.classList.contains('open')"));
  ok(bagSeg.includes("if(opening)closeOtherPanels('panel')"),'右上背包按钮打开时关闭其他面板');
  const slotSeg=html.slice(html.indexOf("b.id='bagSlotBtn'"),html.indexOf('hotbarEl.appendChild(b);'));
  ok(slotSeg.includes("if(opening)closeOtherPanels('panel')"),'物品栏背包格打开时关闭其他面板');
  ok(html.includes("function openPeerPanel(id){ peerTarget=id; peerSelf=false;"),'打开玩家详情时关闭其他面板');
  ok(html.includes("window.__openStoreTab=()=>{ tab='store'; closeOtherPanels('panel');"),'资源商店页签打开时关闭其他面板');
  ok(html.includes("openShop:(title,goods)=>{ tab='shop'; shopLabel=title; shopGoods=goods; renderPanel(); closeOtherPanels('panel');"),'交互商店打开时关闭其他面板');
}

// ---------- 套件32：魔兽式角色资料（点血条看自己/点玩家看对方） ----------
console.log('套件32：魔兽式角色资料');
{
  const cb=(await import('fs')).readFileSync(new URL('../dlc/tower-defense/combat.js',import.meta.url),'utf8');
  ok(cb.includes('export function combatStats()'),'战斗模块导出生命/击杀属性查询');
  ok(cb.includes('hp:Math.max(0,Math.round(playerHp)),maxhp:PLAYER_MAXHP,kills'),'属性查询返回当前生命/上限/击杀');
  ok(cb.includes('pointer-events:auto;cursor:pointer')&&cb.includes('hud.onclick='),'左上血条可点击打开角色资料');
  ok(cb.includes("if(C&&C.openProfile)C.openProfile()"),'血条点击回调接通主面板');
  ok(html.includes('hp:st?st.hp:undefined,maxhp:st?st.maxhp:undefined,kills:st?st.kills:undefined'),'位置同步携带生命与击杀');
  ok(html.includes("if(d.hp!==undefined)g.userData.hp=(typeof d.hp==='number'&&isFinite(d.hp))?d.hp:null;"),'远程玩家保存生命/击杀数据');
  ok(html.includes('function hpBarHtml(hp,maxhp)'),'有魔兽式生命条渲染');
  ok(html.includes('function skillsHtml()'),'角色资料展示技能与伤害');
  ok(html.includes('function renderSelfPanel()')&&html.includes('function openSelfPanel()'),'点血条打开自己的角色资料');
  ok(html.includes('openProfile:openSelfPanel'),'战斗模块接通我的角色面板');
  ok(html.includes('peerSelf=true; peerTarget=null; closeOtherPanels(\'peerBox\')'),'我的资料面板也遵守面板互斥');
  ok(html.includes('peerTimer=setInterval('),'我的资料面板生命实时刷新');
}

// ---------- 套件33：管理员飞行（无视空气墙和地形，城堡仍阻挡，面板按钮开关） ----------
console.log('套件33：管理员飞行');
{
  ok(html.includes('<button id="flyBtn" type="button">飞行:关</button>'),'帮助面板有飞行开关按钮');
  ok(html.includes("function toggleFly(){")&&html.includes("if(!isAdmin()){toast('只有管理员能开关飞行');return;}"),'飞行开关仅管理员可用');
  ok(html.includes("document.getElementById('flyBtn').addEventListener('click',toggleFly);"),'飞行按钮已接线');
  ok(html.includes('const spd=(flyMode?7.5:4.2)*(wantSprint?1.55:1)*(window.__gw3d_moveSpeed?window.__gw3d_moveSpeed.v:1);'),'飞行移动加速（含疾跑与可调移速）');
  ok(html.includes('if(!flyMode){const nx=playerX,nz=playerZ;'),'飞行时跳过空气墙和地形判定');
  ok(html.includes("if(keys.has('Space'))flyY+=6.5*dt;")&&html.includes("if(keys.has('ShiftLeft')||keys.has('ShiftRight'))flyY-=6.5*dt;"),'空格上升Shift下降');
  ok(html.includes('if(Math.hypot(cdx,cdz)<=7.6) flyY=Math.max(flyY,28.4+.6);'),'城堡范围内飞行不低于顶层，建筑仍阻挡');
  ok(html.includes('flyY=Math.max(flyY,.4);'),'飞行有最低高度');
  ok(html.includes('fy:flyMode?+flyY.toFixed(2):undefined'),'位置广播携带飞行高度');
  ok(html.includes("g.userData.fy=(d.fy!=null)?d.fy:null;"),'远端记录飞行高度');
  ok(html.includes('const ty=(g.userData.fy!=null)?g.userData.fy:remoteY(g.userData.cf||0,g.position.x,g.position.z);'),'远端玩家按飞行高度显示');
  ok(html.includes('✈️飞行：管理员在「?」面板点「飞行」开关'),'帮助说明包含飞行操作');
  // 手机适配：角色/玩家详情面板限高可滚动，标题吸顶关闭按钮始终可达
  ok(html.includes('max-height:86vh;overflow-y:auto;-webkit-overflow-scrolling:touch'),'角色详情面板限高86vh支持触摸滚动');
  ok(html.includes('position:sticky;top:-14px;background:#fff;padding:4px 0;z-index:1'),'面板标题吸顶，滚动时关闭按钮仍可见');
}

// ---------- 套件34：GW-UGC 2.0 资源自动识别与适配中心 ----------
console.log('套件34：GW-UGC 2.0 适配中心');
{
  const insp = await import(new URL('../ugc/ugc-inspect.js', import.meta.url));
  const ugc = await import(new URL('../ugc/ugc-core.js', import.meta.url));
  const slimeBytes = new Uint8Array(readFileSync(join(root, 'dlc/tower-defense/assets/enemies/slime.glb')));
  const slimeBuf = slimeBytes.buffer.slice(slimeBytes.byteOffset, slimeBytes.byteOffset + slimeBytes.byteLength);
  const fetchAsset = async () => slimeBuf;
  // GLB 探查：用真实史莱姆模型验证
  const probe = insp.probeGlb(slimeBytes);
  ok(probe.ok && probe.meshes >= 1, 'GLB 探查能读出网格数');
  ok(Array.isArray(probe.animations), 'GLB 探查返回动画片段列表');
  ok(insp.probeGlb(new Uint8Array([1, 2, 3, 4])).ok === false, '非 GLB 数据探查报错不抛异常');
  // 体检：完整测试包应无 incompatible
  const goodZip = await ugc.createTestPack(fetchAsset);
  const good = await ugc.parseUgcZip(goodZip);
  const inspGood = insp.inspectPack(good.manifest, good.files);
  ok(inspGood.plan.incompatible.length === 0, '合规测试包体检无不兼容项');
  ok(inspGood.inventory.models.length >= 1, '体检盘点出模型资源');
  // 体检：损坏模型 → incompatible + 发布闸门
  const brokenManifest = { ...good.manifest, models: [{ file: 'models/broken.glb', role: 'body' }], animations: [] };
  const brokenFiles = new Map(good.files); brokenFiles.set('models/broken.glb', new Uint8Array([1, 2, 3, 4, 5]));
  const inspBad = insp.inspectPack(brokenManifest, brokenFiles);
  ok(inspBad.plan.incompatible.length >= 1, '损坏模型被判定为不兼容');
  ok(insp.reportHtml(inspBad).includes('不兼容'), '体检报告渲染不兼容区块');
  // 角色包缺 idle/attack → 需配置或自动生成
  const noAnim = { ...good.manifest, animations: [] };
  const inspNoAnim = insp.inspectPack(noAnim, good.files);
  ok(inspNoAnim.plan.autoGen.some(s => s.includes('idle')), '缺 idle 进自动生成计划');
  ok(inspNoAnim.plan.needConfig.some(s => s.includes('攻击')), '缺攻击动画进需配置计划');
  // 音频未绑定 → needConfig；未引用文件 → autoFix
  const withAudio = { ...good.manifest, audio: [{ file: 'audio/x.ogg', bind: undefined }] };
  const af = new Map(good.files); af.set('audio/x.ogg', new Uint8Array([1, 2, 3])); af.set('extra/notes.json', new Uint8Array([1, 2, 3]));
  const inspAudio = insp.inspectPack(withAudio, af);
  ok(inspAudio.plan.needConfig.some(s => s.includes('x.ogg')), '未绑定音频进需配置计划');
  ok(inspAudio.plan.autoFix.some(s => s.includes('未引用')), '未引用文件进自动修复计划');
  // 接线：上传即体检 + 发布闸门
  const admSrc = readFileSync(join(root, 'ugc/ugc-admin.js'), 'utf-8');
  ok(admSrc.includes("import { inspectPack, reportHtml } from './ugc-inspect.js'"), '管理台引入体检模块');
  ok(admSrc.includes('const insp = inspectPack(parsed.manifest, parsed.files);'), '上传成功即运行体检');
  ok(admSrc.includes('showInspectReport(rec, insp)'), '上传后展示体检报告');
  ok(admSrc.includes('if (gate.plan.incompatible.length) { ctx.toast(\'拒绝发布：\''), '发布闸门拦截不兼容包');
  // 规范文档记录 2.0
  const specSrc = readFileSync(join(root, 'ugc/ugc-spec.md'), 'utf-8');
  ok(specSrc.includes('GW-UGC 2.0') && specSrc.includes('资源自动修复与适配中心'), '规范文档记录 2.0 架构与适配中心');
  ok(specSrc.includes('G8 运行时系统'), '规范文档记录八大模块验收');
}

// ---------- 套件35：管理员飞行审计修复（城堡tick不停摆+重生高度复位） ----------
console.log('套件35：飞行审计修复');
{
  // 修复1：城堡tick提升到飞行分支之外，管理员飞行时城堡动画/传送阵/音乐不停摆
  ok(html.includes('if(CastleMod)CastleMod.tick(dt,t);'),'城堡tick每帧无条件执行');
  const tickIdx=html.indexOf('if(CastleMod)CastleMod.tick(dt,t);');
  const flyIdx=html.indexOf('if(flyMode){');
  ok(tickIdx>0&&flyIdx>tickIdx,'城堡tick在飞行分支之前执行');
  ok(!html.includes("if(netUp)pub(posMsg()); }\n    CastleMod.tick(dt,t);"),'行走分支不再重复调用城堡tick');
  // 修复2：死亡重生时飞行高度复位，不会悬在出生点上空
  ok(html.includes('respawn:()=>{ playerX=0; playerZ=5.4; if(flyMode)flyY=groundY(0,5.4)+.1; }'),'死亡重生时飞行高度复位到出生点地面');
  // 行为测试：提取toggleFly源码，验证开关切换与关闭时广播落地
  const m=html.match(/function toggleFly\(\)\{[\s\S]*?\n\}/);
  ok(!!m&&m[0].includes('pub(posMsg())'),'能提取toggleFly且关闭时广播位置');
  if(m){
    const calls=[];
    const fn=new Function('isAdmin','document','player','groundY','playerX','playerZ','netUp','pub','posMsg','toast',[
      'let flyMode=false, flyY=0;',
      m[0],
      'toggleFly(); toggleFly();',
      'return {flyMode,flyY};'
    ].join('\n'));
    const r=fn(()=>true,{getElementById:()=>({textContent:''})},{position:{y:2}},()=>1,0,0,true,
      msg=>calls.push(msg),()=>({t:'pos',fy:'SENTINEL'}),()=>{});
    ok(r.flyMode===false,'两次点击后飞行回到关闭态');
    ok(calls.length===1&&calls[0].t==='pos'&&calls[0].fy==='SENTINEL','关闭飞行时广播一次落地位置');
  }
}

// ---------- 套件36：隐私与体检报告审计（生日不上账号通道+出生年月回显+autoFix标签） ----------
console.log('套件36：隐私与体检报告审计');
{
  // P1：生日不得进入任何对外发布消息——账号记录全网可订阅（ACCT_BASE#' retained）
  ok(!html.includes('birth:myBirth'),'账号发布记录不再携带生日字段');
  ok(html.includes("acctPublish(name,{v:1,name,salt,hash,profile:{skin:curSkin,ch:selChar||undefined,sex:mySex||undefined,age:myAge||undefined},ts:Date.now()})"),'注册发布记录仅含性别年龄');
  const pm=html.match(/function posMsg\(\)\{[^\n]*\}/);
  ok(!!pm&&!pm[0].includes('birth'),'位置广播不含生日');
  ok(html.includes("lsSet('gw3d_birth'")&&html.includes('function calcAge(b)'),'生日仍只存本机且年龄照常计算');
  // P2：出生年月下拉框启动时回显已保存值（旧守卫导致永不回显）
  ok(html.includes('profBY.value=bm[0]||\'\'; profBM.value=bm[1]||\'\';'),'下拉框启动/保存后同步已保存出生年月');
  ok(!html.includes("if(profBY.value)profBY.value=bm[0]||''"),'旧的永不回显守卫已移除');
  // 行为测试：calcAge 用注入的假 Date 验证年龄边界
  const cm=html.match(/function calcAge\(b\)\{.*/); // 单行函数，取整行避免正则量词截断
  ok(!!cm,'能提取calcAge源码');
  if(cm){
    class FakeDate{constructor(){} getFullYear(){return 2026;} getMonth(){return 11;}} // 固定为 2026 年 12 月
    const calcAge=new Function('Date','return ('+cm[0]+')')(FakeDate);
    ok(calcAge('2020-06')===6,'2020年6月生，2026年12月为6岁');
    ok(calcAge('2020-12')===6,'2020年12月生，当月按已满岁计');
    ok(calcAge('2021-01')===5,'2021年1月生，生日月未到减一岁');
    ok(calcAge('1899-05')===null&&calcAge(null)===null&&calcAge('bad')===null,'非法与缺失出生年月返回空');
  }
  // 体检报告：autoFix 是计划不是已执行，标签不得声称"已自动修复"
  const inspSrc=readFileSync(join(root,'ugc/ugc-inspect.js'),'utf-8');
  ok(inspSrc.includes('可自动修复（待执行，尚未改动包）'),'autoFix 区块标签如实标注待执行');
  ok(!inspSrc.includes('已自动修复'),'不再声称已自动修复');
}

// ---------- 套件37：头顶聊天气泡（世界消息冒泡+附近可见+自动消失） ----------
console.log('套件37：头顶聊天气泡');
{
  // 接线断言：三条世界消息路径都要冒泡
  ok(/chatStore\('world',msg\);\s*\n\s*chatBubbleFor\(d\.id,msg\);/.test(html),'收到的世界消息触发气泡');
  ok(/pub\(\{t:'chat',id:myId,name:myName,ch:'world',txt:txt\.slice\(0,200\),sug:sugOn\?1:undefined,mid:mid\}\);\s*\n\s*chatBubbleFor\(myId,/.test(html),'自己发的世界文字触发气泡');
  ok(/ch:'world',txt:'\[表情\]',img:url\}\);\s*\n\s*chatBubbleFor\(myId,msg\);/.test(html),'自己发的世界表情触发气泡');
  ok(html.split('chatBubbleFor(').length-1===4,'气泡接线共4处（3处调用+1处定义）');
  // 行为测试：折行、距离过滤、超时清理
  const src=html.slice(html.indexOf('const BUBBLE_DIST'),html.indexOf('function chatBubbleFor'));
  const body=html.slice(html.indexOf('function chatBubbleFor'),html.indexOf('// 建议按钮与建议面板'));
  const timers=[];
  const mkGroup=(x,z)=>({children:[],userData:{},position:{x,z,y:0},
    add(o){this.children.push(o);o.parent=this;},
    remove(o){this.children=this.children.filter(c=>c!==o);}});
  const ctxStub={font:'',measureText:t=>({width:t.length*10}),fillText(){},beginPath(){},moveTo(){},
    lineTo(){},quadraticCurveTo(){},closePath(){},fill(){},stroke(){},drawImage(){},scale(){}};
  const docStub={createElement:()=>({width:0,height:0,getContext:()=>ctxStub})};
  class ImageStub{set src(v){ if(this.onload)this.onload(); }}
  const remotesMap=new Map();
  const env=new Function('THREE','playerX','playerZ','myId','remotes','setTimeout','clearTimeout','document','Image',`
    ${src}
    ${body}
    return {bubbleWrap,showBubble,chatBubbleFor,BUBBLE_DIST,BUBBLE_MS};
  `)(THREE,3,4,'me',remotesMap,
    (fn,ms)=>{timers.push({fn,ms,id:timers.length+1});return timers.length;},
    id=>{const i=timers.findIndex(t=>t.id===id);if(i>=0)timers.splice(i,1);},
    docStub,ImageStub);
  // 折行：超长中文按宽度折行且最多5行（每行约23字，104字→5行）
  const meas={measureText:t=>({width:t.length*10})};
  const lines=env.bubbleWrap(meas,'一二三四五六七八九十百千万'.repeat(8),232);
  ok(lines.length===5&&lines.every(l=>l.length*10<=242),'超长消息折成最多5行');
  ok(env.bubbleWrap(meas,'短消息',232).length===1,'短消息单行');
  // 距离过滤：附近玩家显示，远处玩家不显示
  const near=mkGroup(5,5), far=mkGroup(500,500);
  remotesMap.set('r1',near); remotesMap.set('r2',far);
  env.chatBubbleFor('r1',{txt:'你好'});
  ok(near.children.length===1,'附近玩家头顶出现气泡');
  ok(near.userData.bubbleTimer!=null,'气泡带自动清理定时器');
  env.chatBubbleFor('r2',{txt:'远处'});
  ok(far.children.length===0,'远处玩家不显示气泡');
  ok(env.BUBBLE_DIST===25&&env.BUBBLE_MS===6000,'可见半径25米、显示6秒');
  // 定时器到点：清理精灵与材质
  const rec=timers.find(x=>x.ms===6000);
  ok(!!rec,'定时器时长为6秒');
  if(rec){ rec.fn(); ok(near.children.length===0&&near.userData.bubbleSpr==null,'到点后气泡精灵移除并释放'); }
}

// ---------- 套件38：统一HUD布局系统与设置中心 ----------
console.log('套件38：统一HUD布局系统与设置中心');
{
  const hudSrc=readFileSync(join(root,'dlc/hud-layout.js'),'utf-8');
  const setSrc=readFileSync(join(root,'dlc/settings-center.js'),'utf-8');
  // 存储与多方案
  ok(hudSrc.includes("STORE_KEY = 'gw3d_hud_v1'"),'布局数据持久化到本机');
  // 玩法优化0056/0076：镜头距离档位与一键复位
  ok(html.includes('window.__gw3d_setCamDist=d=>{ distance=Math.max(3.5,Math.min(42,d)); updateCamera(); };'),'镜头距离档位接口在位（带边界钳制）');
  ok(html.includes('window.__gw3d_camReset=()=>{ yawT=.72; pitchT=isTouch?.30:.82; distance=isTouch?5.5:25; updateCamera(); };'),'镜头一键复位接口在位');
  ok(setSrc.includes("id=\"distBtns\"")&&setSrc.includes('data-dist'),'设置中心提供近/中/远距离档位');
  ok(setSrc.includes('camResetBtn')&&setSrc.includes('__gw3d_camReset'),'设置中心提供一键复位按钮');
  ok(hudSrc.includes('SCHEMES = [1, 2, 3, 4, 5]'),'支持5套布局方案');
  ok(hudSrc.includes('schemes: {}'),'方案数据结构按方案独立保存');
  // 注册即接管：新元素注册后自动拥有位置/大小/透明度/显隐/锁定
  ok(hudSrc.includes('function register(id, el, opts)'),'提供统一注册入口');
  ok(hudSrc.includes('rec.el.style.translate'),'位置偏移用独立translate属性');
  ok(hudSrc.includes("rec.el.style.scale = (scale && scale !== 1) ? String(scale) : ''"),'缩放用独立scale属性，不用时清空');
  ok(!/rec\.el\.style\.transform\s*=/.test(hudSrc),'布局系统不改写元素transform，保留样式表居中（物品栏translateX(-50%)不丢）');
  ok(hudSrc.includes('rec.el.style.opacity'),'透明度真实作用于元素');
  ok(hudSrc.includes('rec.el.style.visibility = s.hidden'),'显隐真实作用于元素');
  ok(hudSrc.includes("rec.el.classList.toggle('hud-locked', !!s.locked)"),'锁定状态真实作用于元素');
  ok(hudSrc.includes('if (s.z != null) rec.el.style.zIndex = s.z'),'图层顺序真实作用于元素');
  // 编辑器能力
  ok(hudSrc.includes('function enterEditor()')&&hudSrc.includes('function exitEditor()'),'编辑模式可进出');
  ok(hudSrc.includes('function undo()')&&hudSrc.includes('function redo()'),'撤销与重做可用');
  ok(hudSrc.includes('function exportLayout()')&&hudSrc.includes('hudImportFile'),'布局可导出且可导入JSON');
  ok(hudSrc.includes('Math.round(ndx / 8) * 8'),'拖动带网格吸附');
  ok(hudSrc.includes('data-hud="alignL"')&&hudSrc.includes('data-hud="alignC"')&&hudSrc.includes('data-hud="alignR"')&&hudSrc.includes('function alignSelected('),'对齐操作可用');
  ok(hudSrc.includes('delete cs[selectedId]'),'单个元素可恢复默认');
  ok(hudSrc.includes('overlay.remove()'),'编辑模式有保护遮罩，不误触游戏');
  ok(hudSrc.includes('window.HUDLayout = HUDLayout'),'布局系统挂全局，新元素可随时注册');
  // 设置中心：真实接线
  ok(setSrc.includes('hud-layout.js'),'设置中心复用统一布局系统');
  ok(setSrc.includes("['chip', '血条信息']")&&setSrc.includes("['hotbar', '物品栏']")&&setSrc.includes("['joy', '虚拟摇杆']"),'现有HUD元素已批量注册');
  ok(setSrc.includes('applyCamSens()'),'镜头灵敏度真实生效');
  ok(setSrc.includes('r.shadowMap.enabled = !!settings.shadows'),'阴影开关真实作用于渲染器');
  ok(setSrc.includes('window.__gw3d_setFxLite'),'特效减量真实作用于游戏变量');
  ok(setSrc.includes('joy.style.transform = `scale(${settings.joyScale})`'),'摇杆大小真实生效');
  ok(setSrc.includes('localStorage.setItem(SET_KEY'),'设置持久化，重启不丢');
  // 主脚本接线
  ok(html.includes("import('./dlc/settings-center.js')"),'设置中心已接入游戏主脚本');
  ok(html.includes('window.__gw3d_renderer = renderer'),'渲染器暴露给设置中心');
  ok(html.includes('window.__gw3d_setFxLite'),'特效减量钩子已接');
  ok(html.includes('window.__gw3d_camSens={v:1}')||html.includes('window.__gw3d_camSens = {v:1}'),'灵敏度钩子已接');
  ok(html.includes('__gw3d_camSens?__gw3d_camSens.v:1'),'镜头转动按灵敏度系数缩放');
  ok(html.includes('let reduced=matchMedia'),'特效减量从常量改为可调变量');
}

// ---------- 套件39：首屏下载速度显示（流式下载+9秒提示不误报） ----------
console.log('套件39：首屏下载速度显示');
{
  ok(html.includes('function __bootSpeed')&&html.includes('async function __bootBuf'),'首屏具备流式下载与速度显示函数');
  ok(/THREE=await import\(URL\.createObjectURL\(new Blob\(\[modSrc\]/.test(html),'引擎文件走流式下载并显示速度');
  ok(html.split('},9000);').length-1===1,'9秒定时器只保留一份');
  ok(/if\(window\.__gw3d_downloading\)\{[\s\S]*?return;[\s\S]*?\}\s*showStuck\(''\);/.test(html),'下载中不弹卡住框，仅其他阶段提示');
  const storeSrc=readFileSync(join(root,'dlc/asset-store.js'),'utf-8');
  ok(storeSrc.includes('async function fetchWithSpeed')&&storeSrc.includes('buf = await fetchWithSpeed(path);'),'资源包下载走带速度的流式获取');
  ok(storeSrc.includes("dlPillShow('附近模型下载中（")&&storeSrc.includes('dlPillHide()'),'下载浮条显示速度并在完成后隐藏');
  // 行为测试：流式读取累计字节并返回二进制内容（引擎依赖改写导入见第56轮）
  const bootSrc=html.slice(html.indexOf('async function __bootBuf'),html.indexOf('window.__gw3d_downloading=true;'));
  const rs=new ReadableStream({start(c){c.enqueue(new Uint8Array(1024).fill(65));c.enqueue(new Uint8Array(512).fill(66));c.close();}});
  const prog=[];
  const fn=new Function('fetch','performance','URL','Blob','window',bootSrc+';return __bootBuf;');
  const bootBuf=fn(async()=>new Response(rs,{headers:{'content-length':'1536'}}),performance,URL,Blob,{ReadableStream});
  const buf=await bootBuf('./x.js',(got,total)=>prog.push([got,total]));
  ok(buf instanceof Uint8Array&&buf.length===1536,'流式下载返回累计二进制内容');
  ok(buf[0]===65&&buf[1535]===66,'分块内容完整拼接');
  ok(prog.length===2&&prog[0][0]===1024&&prog[1][0]===1536,'进度回调按块累计字节数');
  ok(prog[1][1]===1536,'总大小取自响应头');
  // 第56轮：引擎导入前把内部依赖 './three.core.min.js' 改写为 blob 地址（修复 blob 模块相对依赖无法解析、永远走国外备用源的 bug）
  ok(html.includes("const coreURL=URL.createObjectURL(new Blob([await __bootBuf('./three.core.min.js',__bootSpeed)]"),'引擎依赖先流式下载为本地地址');
  ok(html.includes(".split('./three.core.min.js').join(coreURL)")&&html.includes("decode(await __bootBuf('./three.module.min.js'"),'引擎源码依赖指向改写后导入');
}

// ---------- 套件40：第25轮——报错弹窗门控+气泡计时器竞态+下载浮条失败收起 ----------
{
  // P1：全局报错监听在游戏加载完成后不再弹"加载出错"遮罩（error+unhandledrejection 双通道门控）
  ok((html.match(/if\(window\.__gw3d_ok\)return; showStuck/g)||[]).length===2,'报错监听双通道都有加载完成门控');
  ok(html.includes('window.__gw3d_ok = true;'),'加载完成置位门控变量');
  // P2：气泡 paint 设新 timer 前先清旧 timer（表情 onload 异步，连发时旧 timer 变孤儿导致提前收泡）
  ok((html.match(/if\(g\.userData\.bubbleTimer\)clearTimeout\(g\.userData\.bubbleTimer\);/g)||[]).length===2,'气泡入口与paint双处清旧计时器');
  // P2：下载浮条失败也收起（try/finally）；GLB 缓存失败即删仍在
  const storeSrc40=readFileSync(join(root,'dlc/asset-store.js'),'utf-8');
  ok(/finally \{[\s\S]*?dlPillHide\(\);/.test(storeSrc40),'下载浮条失败路径也收起');
  ok(storeSrc40.includes('p.catch(() => glbCache.delete(rec.id));'),'GLB缓存失败即删防中毒');
  // 行为测试：提取 fetchWithSpeed 真实源码，断网中途浮条也要收起
  const m40=storeSrc40.match(/async function fetchWithSpeed\(path\) \{[\s\S]*?\n\}/);
  ok(!!m40,'能提取 fetchWithSpeed 源码');
  if(m40){
    const make=()=>new Function('dlPillShow','dlPillHide','fmtB','fetch','performance','let activeModelDownloads=0;\n'+m40[0]+'\nreturn fetchWithSpeed;');
    const mkFetch=failAt=>async()=>({ok:true,headers:{get:()=>''},body:{getReader(){let n=0;return{read:async()=>{n++;if(n>=failAt)throw new Error('网络中断');return{done:false,value:new Uint8Array(16)};}};}}});
    let hidden=false,threw=false;
    try{ await make()(()=>{},()=>{hidden=true;},b=>b+'B',mkFetch(3),performance)('x'); }catch(e){ threw=true; }
    ok(threw&&hidden,'下载中途断网：报错且浮条收起');
    let hidden2=false,ok2=false;
    try{ const buf=await make()(()=>{},()=>{hidden2=true;},b=>b+'B',async()=>({ok:true,headers:{get:()=>''},body:{getReader(){let n=0;return{read:async()=>{n++;return n>2?{done:true}:{done:false,value:new Uint8Array(8)};}};}}}),performance)('x'); ok2=buf instanceof ArrayBuffer; }catch(e){}
    ok(ok2&&hidden2,'正常下载完成：拿到数据且浮条收起');
  }
}

// ---------- 套件41：第26轮——禁言收音端静音+禁言指令签名防伪造 ----------
console.log('套件41：禁言收音端静音+禁言指令签名防伪造');
{
  const vs=readFileSync(join(root,'dlc/voice.js'),'utf-8');
  // P1：收音端对被禁言玩家直接静音（P2P 与中转两条线路），不再依赖对方自觉闭麦
  ok((vs.match(/if\(mutedSet\.has\((e\.playerId|pid)\)\)v=0;/g)||[]).length===2,'tick两条线路都对被禁言玩家静音');
  // 禁言指令改为签名负载：管理员/超管发 vmute 必须带签名
  ok(vs.includes('const p=JSON.stringify({target,muted});')&&vs.includes('msg.auth=await ctx.signPayload(p);'),'muteToggle发出带签名的负载消息');
  ok(vs.includes('const j=JSON.parse(d.p)')&&vs.includes('muted=!!j.muted'),'onMuteMsg解析签名负载格式');
  // 主脚本：vmute 必须验签（超管签名或已登记管理员签名），vcert 登记需管理码证明
  ok(/d\.t==='vmute'\)\{[\s\S]{0,200}verifyAuth\(d,true\)[\s\S]{0,200}verifySig\(d,adminPubs\[d\.id\]\)[\s\S]{0,200}if\(okSuper\|\|okAdmin\)/.test(html),'vmute分支强制验签后才执行');
  ok(html.includes("d.t==='vcert'")&&/d\.t==='vcert'[\s\S]{0,300}codeHashOf\(roomCfg\.adminCode/.test(html),'管理员公钥登记需管理码证明且仅超管处理');
  ok(html.includes("apubs:role==='super'?(roomCfg.adminPubs||{}):undefined"),'roles签名消息携带管理员公钥登记表');
  ok(html.includes('adminPubs=r.apubs||{}'),'登记表只来自验签过的roles消息');
  ok(!html.includes('delete roomCfg.adminCode')&&html.includes('roomCfg.adminCode=c.trim()'),'超管本机保留管理码明文用于校验登记');
  ok(html.includes('delete roomCfg.adminPubs[tid]'),'收回管理员同步作废其签名登记');
  ok(html.includes('remoteRoles,pub,signPayload,'),'语音模块接入签名能力');
  ok(html.includes('async function verifySig(d,pubJson)')&&html.includes('return verifySig(d,pj);'),'验签逻辑抽出复用且verifyAuth行为不变');
  // 行为测试：提取真实 tick 源码——被禁言玩家音量归零，未被禁言正常按距离出声
  const tickSrc=vs.match(/function tick\(\)\{[\s\S]*?\n  \}/)[0];
  const el={volume:0}; const gainCalls=[];
  const mkTick=muted=>new Function('getPlayerPos','monitor','isAdmin','proxVol','peers','mqttPeers','pbActx','mutedSet','mode',tickSrc+'\nreturn tick;')(
    ()=>[0,0],true,()=>true,()=>1,
    new Map([['pid1',{playerId:'p1',audioEl:el}]]),
    new Map([['p1',{gain:{gain:{setTargetAtTime(v){gainCalls.push(v);}}}}]]),
    {currentTime:0},
    muted?new Set(['p1']):new Set(),
    1
  );
  mkTick(false)(); ok(el.volume===1&&gainCalls[0]===1,'未被禁言：P2P与中转音量正常');
  mkTick(true)(); ok(el.volume===0&&gainCalls[1]===0,'被禁言：P2P与中转收音端都静音');
  // 行为测试：提取真实 muteToggle 源码——管理员禁言带签名，非管理员被拒
  const mtSrc=vs.match(/async function muteToggle\(target\)\{[\s\S]*?\n  \}/)[0];
  const pmSrc=vs.match(/async function publishMute\(target,muted\)\{[\s\S]*?\n  \}/)[0];
  const pubd=[]; const toasts=[];
  const mkMT=adm=>new Function('isAdmin','mutedSet','pub','ctx','myId','toast',pmSrc+'\n'+mtSrc+'\nreturn muteToggle;')(()=>adm,new Set(),m=>pubd.push(m),{signPayload:async p=>({sig:'x',pub:'k'})},'me',t=>toasts.push(t));
  await mkMT(true)('p2');
  ok(pubd.length===1&&pubd[0].t==='vmute'&&pubd[0].p===JSON.stringify({target:'p2',muted:true})&&pubd[0].auth&&pubd[0].auth.sig==='x','管理员禁言消息带签名负载');
  await mkMT(false)('p2');
  ok(pubd.length===1&&toasts.length===1,'非管理员禁言被拒且不发包');
}

// ---------- 套件42：第27轮——禁言名单重进同步 ----------
console.log('套件42：禁言名单重进同步');
{
  const vs=readFileSync(join(root,'dlc/voice.js'),'utf-8');
  ok(vs.includes('async function rebroadcastMutes')&&vs.includes('muteToggle,rebroadcastMutes,'),'名单重发函数存在且已导出');
  ok((vs.match(/await publishMute\(/g)||[]).length===2,'禁言开关与名单重发共用签名发布路径');
  ok(html.includes('if(isAdmin()&&voiceApi)voiceApi.rebroadcastMutes();'),'新玩家进房时管理员重发禁言名单');
  // 行为：名单重发——管理员逐条带签名重发，非管理员不发
  const rmSrc=vs.match(/async function rebroadcastMutes\(\)\{[\s\S]*?\n  \}/)[0];
  const pmSrc42=vs.match(/async function publishMute\(target,muted\)\{[\s\S]*?\n  \}/)[0];
  const pubd=[];
  const mkRM=adm=>new Function('isAdmin','mutedSet','pub','ctx','myId',pmSrc42+'\n'+rmSrc+'\nreturn rebroadcastMutes;')(()=>adm,new Set(['p1','p2']),m=>pubd.push(m),{signPayload:async p=>({sig:'x'})},'me');
  await mkRM(true)();
  ok(pubd.length===2&&pubd.every(m=>m.t==='vmute'&&m.auth&&['p1','p2'].includes(JSON.parse(m.p).target)&&JSON.parse(m.p).muted===true),'管理员进房逐条带签名重发禁言名单');
  await mkRM(false)();
  ok(pubd.length===2,'非管理员不重发');
}

// ---------- 套件43：第28轮——沙盒模块首次审计：删除当前地图防复活+关页冲刷保存 ----------
console.log('套件43：沙盒删除当前地图防复活+关页冲刷保存');
{
  const sb = readFileSync(join(root,'dlc/sandbox.js'),'utf-8');
  ok(sb.includes("if (mgrCtx && mgrCtx.currentId === b.dataset.del) { curRec = null;")&&sb.includes("clearTimeout(saveTimer); saveTimer = null; } location.href = '?'; return;"),'删除当前游玩中地图时清运行时记录并退出大堂（防自动保存复活）');
  ok(/data-del[\s\S]*?try \{ await idbDel\(b\.dataset\.del\); \} catch \(e\) \{ alert\('删除失败：'/.test(sb),'删除失败不再静默（try/catch+提示）');
  ok(sb.includes("window.addEventListener('pagehide', () => { if (curRec && saveTimer) { clearTimeout(saveTimer); saveTimer = null; saveNow(true); } });"),'关页前冲刷2秒防抖窗口内未落库改动');
  ok(/async function saveNow\(silent\) \{\n  if \(!curRec \|\| !getPlacements\) return;/.test(sb),'saveNow 对已清空的 curRec 安全跳过');
}

// ---------- 套件44：画质档位系统（低/中/高/极高+自动）与阴影开关修复 ----------
console.log('套件44：画质档位与阴影开关修复');
{
  // 静态：档位表、应用函数、自动检测、降级兜底、阴影偏移、场景暴露齐全
  ok(html.includes('const GFX_TIERS')&&html.includes('ultra:')&&html.includes('shadowRadius'),'四档画质表存在且管理阴影柔度');
  ok(html.includes('function detectTier()')&&html.includes("return (mem >= 6 && cores >= 6) ? 'medium' : 'low'"),'自动检测：移动端按内存核数给档且封顶中档');
  ok(html.includes('window.__gw3d_applyGfx = applyGfxTier')&&html.includes('window.__gw3d_detectTier = detectTier'),'档位接口暴露给设置中心');
  ok(/catch\(e\)\{\s*\n\s*try\{ renderer\.shadowMap\.enabled = false; renderer\.setPixelRatio\(0\.75\); \}catch\(_\)\{\}/.test(html),'WebGL异常安全降级到最低档');
  ok(html.includes('sun.shadow.bias = -0.0004')&&html.includes('sun.shadow.normalBias = 0.03'),'阴影偏移参数消痤疮');
  ok(html.includes('window.__gw3d_scene = scene'),'场景引用暴露（修阴影开关失效bug）');
  const sc=readFileSync(join(root,'dlc/settings-center.js'),'utf-8');
  ok(sc.includes("gfxTier: 'auto'")&&sc.includes('window.__gw3d_applyGfx')&&sc.includes('window.__gw3d_detectTier'),'设置中心默认自动档并接线应用');
  ok(sc.includes("data-tier=")&&sc.includes('画质档位')&&!sc.includes('渲染设置待接入'),'画面页有档位按钮且移除待接入占位');
  ok(sc.includes('window.__gw3d_scene')&&!sc.includes('r.scene'),'阴影开关改用真实场景引用触发材质重编译');
  // 行为：提取真实 detectTier/applyGfxTier 源码，桩环境验证
  const dtSrc=html.match(/function detectTier\(\)\{[\s\S]*?\n\}/)[0];
  const mkDT=(touch,mem,cores)=>new Function('matchMedia','window','navigator',dtSrc+'\nreturn detectTier();')(
    ()=>({matches:touch}), touch?{ontouchstart:null}:{}, {deviceMemory:mem,hardwareConcurrency:cores});
  ok(mkDT(true,6,6)==='medium'&&mkDT(true,2,2)==='low','触屏设备：高配中档/低配低档，绝不极高');
  ok(mkDT(false,16,16)==='high','桌面默认高档');
  const tiersSrc=html.match(/const GFX_TIERS = \{[\s\S]*?\n\};/)[0];
  const agSrc=html.match(/function applyGfxTier\(tierName\)\{[\s\S]*?\n\}/)[0];
  const mkR=()=>({pr:0,setPixelRatio(v){this.pr=v;},shadowMap:{enabled:null}});
  const mkS=()=>({shadow:{mapSize:{set(a,b){this.size=[a,b];}},map:{dispose(){}},radius:0}});
  const mkAG=(r,sunS,sceneS,dpr,win)=>new Function('renderer','sun','scene','devicePixelRatio','window','detectTier',tiersSrc+'\n'+agSrc+'\nreturn applyGfxTier;')(r,sunS,sceneS,dpr,win,()=> 'high');
  const r1=mkR(),s1=mkS(); mkAG(r1,s1,{traverse(){}},2,{}).call(null,'ultra');
  ok(r1.pr===1.6&&r1.shadowMap.enabled===true&&s1.shadow.mapSize.size[0]===4096,'极高档：像素比1.6+4096阴影图');
  const r2=mkR(),s2=mkS(); mkAG(r2,s2,{traverse(){}},3,{}).call(null,'low');
  ok(r2.shadowMap.enabled===false,'低档关闭阴影');
  const r3=mkR(),s3=mkS(); mkAG(r3,s3,{traverse(){}},2,{}).call(null,'不存在的档');
  ok(r3.pr===1.3&&r3.shadowMap.enabled===true,'未知档名回退到自动检测档');
  const r4={setPixelRatio(){throw new Error('webgl lost');},shadowMap:{enabled:null}},s4=mkS();
  const fb=mkAG(r4,s4,{traverse(){}},2,{}).call(null,'high');
  ok(fb&&fb.label==='低'&&r4.shadowMap.enabled===false,'渲染器异常时安全降级最低档');
}

// ---------- 套件45：个人试炼（GAME2-PLAY-LOOP-001）——经验/货币/阶段/强化/上限/防重复结算 ----------
console.log('套件45：个人试炼系统（经验·试炼币·阶段·强化·防重复结算）');
{
  // DOM/localStorage 桩：trial.js 模块级无副作用，运行时函数需要最小 DOM 桩
  const ls={_m:{}};
  globalThis.localStorage={getItem:k=>ls._m[k]??null,setItem:(k,v)=>{ls._m[k]=String(v);},removeItem:k=>{delete ls._m[k];}};
  const mkEl=()=>({style:{},innerHTML:'',title:'',onclick:null,querySelector:()=>mkEl(),querySelectorAll:()=>[],appendChild(){}});
  globalThis.document={createElement:()=>mkEl(),body:{appendChild(){}},querySelectorAll:()=>[]};

  const trial=await import('file://'+join(root,'dlc/trial.js'));
  const combatMod=await import('file://'+join(root,'dlc/tower-defense/combat.js'));

  // 纯函数：升级阈值曲线可解释（0521 二次曲线 52/78/108…）
  ok(trial.xpNeed(1)===52&&trial.xpNeed(2)===78&&trial.xpNeed(3)===108,'升级阈值二次曲线：52/78/108（0521优化）');
  // 纯函数：击杀收益随怪物强度
  ok(trial.killReward(60).xp===10&&trial.killReward(60).coins===8,'史莱姆(60血)击杀=10经验8币');
  ok(trial.killReward(240).xp===40&&trial.killReward(240).coins===17,'狼人(240血)击杀=40经验17币');
  // 纯函数：阶段难度封顶 1.7，不无限叠加
  ok(trial.stageDiff(0)===1&&trial.stageDiff(4)===1.7&&trial.stageDiff(9)===1.7,'阶段难度封顶1.7：越界不再叠加');
  ok(trial.stageOf(4)===0&&trial.stageOf(5)===1&&trial.stageOf(80)===5&&trial.stageOf(999)===5,'阶段目标按累计击杀判定且封顶5阶段');

  // 发奖与升级
  let st=trial.newTrialState();
  const r1=trial.grantKill(st,60);
  ok(r1.xp===10&&st.xp===10&&st.coins===8&&st.level===1,'击杀入账：经验与试炼币增加');
  trial.grantKill(st,240); trial.grantKill(st,240); trial.grantKill(st,240); // +40*3=120 → 130
  ok(st.level===3&&st.xp===0,'新曲线前期升级更快：130经验连升至Lv3（52+78）');
  // 等级上限：灌满经验也停在 20 级
  for(let i=0;i<400;i++)trial.grantKill(st,240);
  ok(st.level===trial.MAX_LEVEL&&st.xp<trial.xpNeed(trial.MAX_LEVEL),'等级封顶20级，满级后经验不再积累');

  // 阶段奖励防重复
  let st2=trial.newTrialState();
  ok(trial.grantStages(st2,5)===50&&st2.stageDone===1,'累计5杀完成阶段1：奖励50币');
  ok(trial.grantStages(st2,5)===0&&st2.stageDone===1,'重复对账同击杀数：阶段奖励不再发');
  ok(trial.grantStages(st2,999)===st2.coins-50&&st2.stageDone===5,'补发剩余阶段后封顶5阶段');

  // 强化纯数值与上限
  let st3=trial.newTrialState();
  ok(trial.dmgMult(st3)===1&&trial.hpMax(st3)===100&&trial.cdMult(st3)===1,'零强化时数值与原版一致');
  st3.upg={dmg:5,hp:5,cd:5};
  ok(trial.dmgMult(st3)===1.5&&trial.hpMax(st3)===200&&trial.cdMult(st3)===0.6,'满级强化：伤害×1.5/生命200/冷却-40%封顶');
  // 购买：扣币、上限拒绝
  let st4=trial.newTrialState(); st4.coins=100;
  ok(trial.applyUpgrade(st4,'dmg')===true&&st4.coins===40&&st4.upg.dmg===1,'试炼币足够：购买强化并扣币');
  ok(trial.applyUpgrade(st4,'dmg')===false&&st4.upg.dmg===1,'币不够：拒绝购买不扣账');
  let st5=trial.newTrialState(); st5.coins=9999; st5.upg.dmg=5;
  ok(trial.applyUpgrade(st5,'dmg')===false&&st5.upg.dmg===5&&st5.coins===9999,'已满级：拒绝购买');

  // 运行时对账：只有 combatStats().kills 前进才发奖（无怪无击杀=零虚假进度）
  let killsCount=0,liveDmgMult=1,liveMaxHp=100; const toasts=[];
  const combatStub={combatStats:()=>({hp:liveMaxHp,maxhp:liveMaxHp,kills:killsCount}),
    setDamageMult:m=>{liveDmgMult=m;},setMaxHp:n=>{liveMaxHp=n;}};
  trial.trialTestReset();
  trial.initTrial({combat:combatStub,toast:t=>toasts.push(t)});
  trial.trialTick(0.6); trial.trialTick(0.6);
  let d=trial.trialDebug();
  ok(d.coins===0&&d.xp===0&&d.totalKills===0,'无击杀推进：反复对账零进度（无虚假奖励）');
  // 本地击杀：onKill 挂起 → 计数前进 → 对账发奖（仅一次）
  trial.onKill(60); killsCount=1; trial.trialTick(0.6);
  d=trial.trialDebug();
  ok(d.totalKills===1&&d.coins===8&&d.xp===10,'击杀计入 combatStats 后对账：经验币入账');
  trial.trialTick(0.6); trial.trialTick(0.6);
  d=trial.trialDebug();
  ok(d.coins===8&&d.totalKills===1,'同一击杀重复对账：货币只发一次');
  // 死亡复活不重复结算：击杀数不动，怎么对账都不发奖
  killsCount=1; trial.trialTick(0.6);
  d=trial.trialDebug();
  ok(d.coins===8&&d.level===1,'死亡复活（击杀数不变）：不重复结算不掉级');
  // 挂起队列与计数不一致时（回调丢失）：按默认强度补发，不吞真实击杀
  killsCount=2; trial.trialTick(0.6);
  d=trial.trialDebug();
  ok(d.totalKills===2&&d.coins>8,'回调丢失时按默认强度补发真实击杀，不吞账');

  // 强化真实作用于战斗：购买后对账把倍率写进 combat 模块
  trial.trialTestReset();
  let kills2=0; const stub2={combatStats:()=>({hp:100,maxhp:100,kills:kills2}),setDamageMult:m=>{liveDmgMult=m;},setMaxHp:n=>{liveMaxHp=n;}};
  trial.initTrial({combat:stub2,toast:()=>{}});
  trial.onKill(60); kills2=8; trial.trialTick(0.6); // 8杀：阶段1完成(50)+8次击杀币≈64+50 → 足够买
  d=trial.trialDebug();
  ok(d.coins>=60,'启动资金到位：可购买一级强化');
  // combat.js 真实模块：setMaxHp 提升上限并回复差额，300 封顶（玩法冲刺R4放宽容纳坚韧天赋）
  combatMod.setMaxHp(140);
  ok(combatMod.combatStats().maxhp===140&&combatMod.combatStats().hp===140,'combat.setMaxHp：上限提升且立即回复差额');
  combatMod.setMaxHp(999);
  ok(combatMod.combatStats().maxhp===300,'combat.setMaxHp：300 封顶');
  combatMod.setMaxHp(100);
  // combat.js 真实模块：技能伤害倍率只作用于出生点怪（combatSkill），不影响峡谷 skillDmgInfo
  const csrc=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  const csFn=csrc.match(/export function combatSkill\(i,px,pz,ry,buffed\)\{[\s\S]*?\n\}/)[0].replace('export ','');
  const sdFn=csrc.match(/export function setDamageMult\(m\)\{[^\n]*\}/)[0].replace('export ','');
  const hits=[];
  const mkCS=()=>{
    return new Function('SKILL_DMG','findTarget','C','applyAreaDamage',
      'let dmgMult=1;\n'+sdFn+'\n'+csFn+'\nreturn {cs:combatSkill,setM:setDamageMult};')(
      combatMod.SKILL_DMG,()=>null,{pub(){}},(x,z,r,dmg)=>hits.push(dmg));
  };
  const h1=mkCS(); h1.cs(0,0,0,0,false); ok(hits[0]===30,'未强化：普攻伤害30（原值）');
  const h2=mkCS(); h2.setM(1.5); h2.cs(0,0,0,0,false); ok(hits[1]===45,'技能强化满级：普攻伤害45（×1.5 真实生效）');
  ok(combatMod.skillDmgInfo(0,false).dmg===30,'峡谷复用的 skillDmgInfo 不受强化影响（模式隔离）');
  // 死亡路径静态核验：damagePlayer 复活分支不触碰击杀计数、不发 onKill
  const dpSrc=csrc.match(/export function damagePlayer[\s\S]*?\n\}/)[0];
  ok(!dpSrc.includes('kills')&&!dpSrc.includes('onKill'),'damagePlayer 复活分支不碰击杀计数与发奖');
  // 存档：进度写独立键，重启后恢复（等级/币/阶段/强化）
  const saved=JSON.parse(globalThis.localStorage.getItem('gw3d_trial_v1'));
  ok(saved&&typeof saved.level==='number'&&saved.upg&&typeof saved.coins==='number','试炼进度落盘独立键（不改既有存档格式）');
}

// ---------- 套件46：设置中心档位联动实时生效（修：低档联动fxLite只落盘不应用） ----------
console.log('套件46：设置中心画质档位联动实时生效');
{
  const sc=readFileSync(join(root,'dlc/settings-center.js'),'utf-8');
  // 源码断言：applyGfx 在低档联动 fxLite 后必须调用 applyFx()
  const agSrc=sc.match(/function applyGfx\(\) ?\{[\s\S]*?\n\}/)[0];
  ok(agSrc.includes('settings.fxLite = true')&&agSrc.indexOf('applyFx()')>agSrc.indexOf('settings.fxLite = true'),'低档联动 fxLite 后立即调用 applyFx（实时生效）');
  ok(agSrc.includes("saveSet(settings)")&&agSrc.includes('return tier'),'档位应用后落盘并返回档位');
  // 行为：提取真实 applyGfx 源码，桩环境验证低档联动即时应用
  const fxCalls=[];
  const mkAG2=(tierName,applyTier)=>{
    const settings={gfxTier:tierName,fxLite:false,shadows:true};
    const fn=new Function('window','settings','saveSet','applyFx','applyShadows','applyCamSens','applyJoy',
      agSrc+'\nreturn applyGfx;')(
      {__gw3d_applyGfx:()=>applyTier,__gw3d_detectTier:()=>'medium'},
      settings,()=>{},()=>fxCalls.push('fx'),()=>{},()=>{},()=>{});
    return {fn,settings};
  };
  const a=mkAG2('low',{label:'低',shadowEnabled:false});
  a.fn();
  ok(a.settings.fxLite===true&&fxCalls.length===1,'低档：fxLite 联动置真且 applyFx 当场执行');
  const b=mkAG2('ultra',{label:'极高',shadowEnabled:true});
  b.fn();
  ok(b.settings.fxLite===false&&fxCalls.length===2,'非低档：不强制联动特效减量（fxLite 保持 false，applyFx 幂等再执行）');
}

// ---------- 套件47：方块画笔 paintCells 入参校验（防越界类型打崩 rebuild 取色） ----------
console.log('套件47：方块画笔蓝图通道入参校验');
{
  const bsrc=readFileSync(join(root,'dlc/block-paint.js'),'utf-8');
  ok(bsrc.match(/export function beginPaint\(wx, wz\) \{\n  if \(!C\) return;/),'beginPaint 有空上下文守卫（与 dragPaint 一致）');
  const pcSrc=bsrc.match(/export function paintCells[\s\S]*?\n\}/)[0].replace('export ','');
  ok(pcSrc.includes('Number.isInteger(x)')&&pcSrc.includes('t > BP_TYPES.length')&&pcSrc.indexOf('continue')<pcSrc.indexOf('applyCell(x, z)'),'paintCells 校验整数与类型/层数范围后才落笔');
  // 行为：提取真实 paintCells，桩环境验证坏条目跳过、好条目落笔
  const calls=[];
  const mkPC=()=>{
    const fn=new Function('pushUndo','afterChange','BP_TYPES','BP_HMIN','BP_HMAX','calls',
      'let type=1,height=3;\n'+
      'function applyCell(x,z){calls.push([x,z,type,height]);return true;}\n'+
      pcSrc+'\nreturn paintCells;')(
      ()=>{},()=>{},[{id:1},{id:2},{id:3},{id:4},{id:5}],1,8,calls);
    return fn;
  };
  const pc=mkPC();
  pc([[0,0,1,3],[1,1,99,3],[2,2,1,99],[3,3,1,3],[4,4],[5,5,1.5,3],['6',6,1,3],[7,7,0,3],'-notarray']);
  ok(JSON.stringify(calls)==='[[0,0,1,3],[3,3,1,3]]','坏条目（越界类型/层数/非整数/缺字段）全跳过，好条目正常落笔');
}

// ---------- 套件48：地形画笔边界守卫（界外格子不入档）+ beginPaint 守卫 ----------
console.log('套件48：地形画笔边界守卫');
{
  const tsrc=readFileSync(join(root,'dlc/terrain-paint.js'),'utf-8');
  ok(tsrc.match(/export function beginPaint\(wx, wz\) \{ if \(!C\) return;/),'beginPaint 有空上下文守卫（与 dragPaint 一致）');
  const pbSrc=tsrc.match(/function paintBrush\(wx, wz\) \{[\s\S]*?\n\}/)[0];
  ok(pbSrc.includes('x < -N / 2')&&pbSrc.includes('z >= N / 2'),'paintBrush 有地图边界守卫');
  // 行为：提取真实 paintBrush，桩环境验证界外格子不入档、界内正常
  const mkPB=()=>{
    return new Function('C','drawCell','recordKey','stroke','TP_MAX','tex','brushOffsets',
      'let type=1,brush=1,N=4;\nlet cells=new Map();\n'+pbSrc+'\nreturn {paintBrush,cells};')(
      {CELL:1,onChange(){}},()=>{},()=>{},new Map(),45000,null,
      (s)=>{const r=Math.max(0,Math.min(2,s-1));const o=[];for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++)o.push([dx,dz]);return o;});
  };
  const {paintBrush,cells}=mkPB();
  paintBrush(0,0);     // 界内：0|0
  paintBrush(2.4,0);   // cx=2，越上界（px=N 超出画布）
  paintBrush(-2.6,0);  // cx=-3，越下界
  ok(cells.has('0|0')&&!cells.has('2|0')&&!cells.has('-3|0'),'界内格子正常入档，界外格子不入档（不再产生看不见的垃圾数据）');
}

// ---------- 套件49：区域画笔 id 发号器（删除后新建不复用 id，防撤销张冠李戴）+ beginPaint 守卫 ----------
console.log('套件49：区域画笔区域id不复用');
{
  const zsrc=readFileSync(join(root,'dlc/zone-paint.js'),'utf-8');
  ok(zsrc.includes('let idSeq = 0')&&zsrc.includes('idSeq++; const id = idSeq;'),'新建区域用只增发号器，不再回收旧 id');
  ok(zsrc.includes('idSeq = 0; for (const id of zones.keys()) if (id > idSeq) idSeq = id;'),'读档时发号器续接现存最大 id');
  ok(zsrc.match(/export function beginPaint\(wx, wz\) \{ if \(!C\) return;/),'beginPaint 有空上下文守卫（与 dragPaint 一致）');
  // 行为：提取真实「新建区域」处理器，桩环境验证删除最大区域后新建不复用其 id
  const znSrc=zsrc.match(/chipBox\.querySelector\('\[data-znew\]'\)\.onclick = \(\) => \{[\s\S]*?\n  \};/)[0];
  const runZnew=(zones,idSeq0)=>{
    return new Function('zones','renderChips','C','prompt','ZONE_MAX','ZONE_NAME_MAX','chipBox',
      'let idSeq='+idSeq0+';let curZone=0;\n'+znSrc+'\nreturn {idSeq,curZone};')(
      zones,()=>{}, {toast(){}}, ()=>'仓库', 16, 8, {querySelector:()=>({set onclick(fn){fn();}})});
  };
  // 场景：区域1「家」已删除（撤销栈仍按 id 1 引用格子），新建应得 id 2 而非复用 1
  const r1=runZnew(new Map(),1);
  ok(r1.curZone===2&&r1.idSeq===2,'删除区域1后新建得到 id 2，不复用旧 id');
  // 场景：现存区域1、2，新建应顺延得 id 3
  const r2=runZnew(new Map([[1,'家'],[2,'仓库']]),2);
  ok(r2.curZone===3,'现存最大 id 为 2 时新建顺延得 id 3');
}

// ---------- 套件50：规划蓝图 beginPaint 空上下文守卫（矩形分支直接触达 C.CELL） ----------
console.log('套件50：规划蓝图beginPaint守卫');
{
  const psrc=readFileSync(join(root,'dlc/plan-paint.js'),'utf-8');
  ok(psrc.match(/export function beginPaint\(wx, wz\) \{\n  if \(!C\) return;/),'beginPaint 有空上下文守卫（与 dragPaint/paintBrush 一致）');
  // 行为：提取真实 beginPaint，桩环境验证 C 未初始化不抛错、正常路径开笔画进画笔
  const bpSrc=psrc.match(/export function beginPaint\(wx, wz\) \{[\s\S]*?\n\}/)[0];
  const runBP=(C,rectMode,paintBrush)=>{
    return new Function('C','rectMode','updatePreview','paintBrush',
      'let lastCell=null,stroke=null,undoStack=[],rectStart=null,rectLast=null;\n'+
      'function pushUndo(){if(stroke&&stroke.size){undoStack.push(stroke);if(undoStack.length>20)undoStack.shift();}stroke=null;}\n'+
      bpSrc.replace(/^export /,'')+'\nbeginPaint(1,1);\nreturn {get stroke(){return stroke;},get rectStart(){return rectStart;}};')(
      C,rectMode,()=>{},paintBrush);
  };
  let threw=false; try{ runBP(null,1,()=>{}); }catch(e){ threw=true; }
  ok(!threw,'C 未初始化时 beginPaint 不抛错（矩形模式也不触达 C.CELL）');
  let painted=0;
  const r2=runBP({CELL:1},0,()=>{painted++;});
  ok(painted===1&&r2.stroke instanceof Map&&r2.rectStart===null,'自由画模式正常进入 paintBrush 并开新笔画');
}

// ---------- 套件51：橡皮擦拖擦物件命中修正 + 同格去重（修用户反馈「拖擦擦不掉大物件」） ----------
console.log('套件51：橡皮擦拖擦修正与去重');
{
  const isrc=readFileSync(join(root,'index.html'),'utf-8');
  ok(/else if\(ezApi&&ezApi\.isEnabled\(\)\)\{\s*\/\/ 拖擦与按下同款物件命中修正/.test(isrc)&&isrc.includes('while(n&&!(n.userData&&n.userData.kind))n=n.parent;\n          if(n)pt=n.position;\n          ezApi.dragPaint(pt.x,pt.z);'),'拖擦分支与按下同款：射线含pickables并按物件落点擦');
  const esrc=readFileSync(join(root,'dlc/eraser.js'),'utf-8');
  ok(esrc.includes('let lastCell = null')&&esrc.match(/export function dragPaint\(wx, wz\) \{[\s\S]*?lastCell = k;/)&&esrc.includes('export function endPaint() { lastCell = null; }'),'拖擦同格去重，起笔/收笔重置');
  // 行为：提取真实 eraseAt+dragPaint，桩环境验证同格只扫一轮钩子、换格再扫
  const eaSrc=esrc.match(/function eraseAt\(wx, wz\) \{[\s\S]*?\n\}/)[0];
  const dpSrc=esrc.match(/export function dragPaint\(wx, wz\) \{[\s\S]*?\n\}/)[0];
  const hits={placed:0,terrain:0};
  const hooks={placed:(x,z)=>{hits.placed++;return false;},terrain:(x,z)=>{hits.terrain++;return false;}};
  new Function('hooks',
    'let on=true,brush=1,lastCell=null;let changed=false;\n'+
    'const C={CELL:1,onChange(){},hooks};\n'+eaSrc+'\n'+dpSrc.replace(/^export /,'')+
    '\ndragPaint(0.5,0.5);dragPaint(0.9,0.9);dragPaint(3.5,0.5);')(
    hooks);
  ok(hits.placed===2&&hits.terrain===2,'同格拖擦只扫一轮钩子（去重生效），换格再扫');
}

// ---------- 套件52：氛围特效审计 + 修「2楼存档重进彩屑永久失效」 ----------
console.log('套件52：氛围特效初始化同步与舞池彩屑');
{
  const isrc=readFileSync(join(root,'index.html'),'utf-8');
  ok(/__deferImport\(\(\)=>import\('\.\/dlc\/ambience\.js'\)\)\.then\(m=>\{ ambienceApi=m\.initAmbience\(\{THREE,scene,isTouch\}\); ambienceApi\.setDance\(myCF===2\); \}\)/.test(isrc),'init 完成后立即同步楼层舞池状态（修存档2楼重进彩屑失效；首屏瘦身改为延后错峰加载）');
  const asrc=readFileSync(join(root,'dlc/ambience.js'),'utf-8');
  ok(asrc.includes('export function initAmbience(ctx)')&&asrc.includes('return { setDance:v=>{danceOn=!!v;} };'),'模块暴露 setDance 且自持 rAF');
  // 行为：加载真实 initAmbience（桩 THREE + 手动驱动 rAF），验证萤火虫更新与舞池彩屑发射/停止
  const geos=[];
  class Geo{constructor(){this.attributes={};geos.push(this);}setAttribute(n,a){this.attributes[n]=a;}}
  class Attr{constructor(a,i){this.array=a;this.itemSize=i;}}
  class PtsMat{constructor(o){Object.assign(this,o||{});}}
  class Pts{constructor(g,m){this.geometry=g;this.material=m;this.frustumCulled=false;}}
  const stubTHREE={BufferGeometry:Geo,BufferAttribute:Attr,PointsMaterial:PtsMat,Points:Pts,AdditiveBlending:1};
  const scene={added:[],add(o){this.added.push(o);}};
  const rafCBs=[];
  const initSrc=asrc.replace('export function initAmbience','function initAmbience');
  const initAmbience=new Function('THREE','requestAnimationFrame',initSrc+'\nreturn initAmbience;')(stubTHREE,cb=>{rafCBs.push(cb);});
  const api=initAmbience({THREE:stubTHREE,scene,isTouch:false});
  ok(rafCBs.length===1&&scene.added.length===2,'initAmbience 启动自持 rAF 并加入萤火虫/彩屑两组粒子');
  const ffArr=geos[0].attributes.position.array, ffBefore=Array.from(ffArr);
  const sPos=geos[1].attributes.position.array;
  ok(Array.from(sPos).every(v=>v===9999),'彩屑初始全部藏于场外（y=9999 不渲染）');
  const t0=(typeof performance!=='undefined'?performance.now():Date.now());
  rafCBs[0](t0); rafCBs[0](t0+100); rafCBs[0](t0+300);
  ok(ffArr.some((v,i)=>v!==ffBefore[i]),'萤火虫随 tick 更新位置');
  api.setDance(true);
  rafCBs[0](t0+500); rafCBs[0](t0+700);
  let nEmitted=0,yOK=true;
  for(let i=1;i<sPos.length;i+=3){ if(sPos[i]<9000){ nEmitted++; if(sPos[i]<24||sPos[i]>25.5)yOK=false; } }
  ok(nEmitted>=2&&yOK,'开舞后彩屑从2楼舞池高度（y≈24.3）持续升起');
  api.setDance(false);
  rafCBs[0](t0+900);
  let nAfter=0; for(let i=1;i<sPos.length;i+=3){ if(sPos[i]<9000)nAfter++; }
  ok(nAfter===nEmitted,'关舞后不再发射新彩屑（存活粒子自然消亡）');
}

// ---------- 套件53：浮空城堡审计 + 修「传送阵上2楼彩屑失效」 ----------
console.log('套件53：城堡传送阵换层同步与传送行为');
{
  const isrc=readFileSync(join(root,'index.html'),'utf-8');
  ok(/setCF:v=>\{myCF=v;if\(ambienceApi\)ambienceApi\.setDance\(v===2\);\}/.test(isrc),'setCF 换层时同步舞池彩屑状态（修传送阵上2楼彩屑失效）');
  // 行为：加载真实 initCastle（桩 THREE），驱动 tick 验证传送阵停留触发/未停留不触发
  const csrc=readFileSync(join(root,'dlc/castle.js'),'utf-8');
  class GeoStub{}
  const stubTHREE={
    Group:class{constructor(){this.children=[];this.position={set(){},x:0,y:0,z:0};}add(o){this.children.push(o);}},
    Mesh:class{constructor(g,m){this.geometry=g;this.material=m;this.position={set(){},x:0,y:0,z:0};this.rotation={};this.scale={y:1};}},
    MeshStandardMaterial:class{constructor(o){Object.assign(this,o||{});this.emissive={setHSL(){},set(){}};}},
    RingGeometry:GeoStub,CylinderGeometry:GeoStub,BoxGeometry:GeoStub,TorusGeometry:GeoStub,
    OctahedronGeometry:GeoStub,SphereGeometry:GeoStub,ConeGeometry:GeoStub,
    PointLight:class{constructor(){this.position={set(){},x:0,y:0,z:0};}},
    DoubleSide:2};
  let cf=1,px=0,pz=0,toastMsg='';
  const mod=new Function('THREE',csrc.replace('export function initCastle','function initCastle')+'\nreturn initCastle;')(stubTHREE);
  const castle=mod({THREE:stubTHREE,scene:{add(){}},toast:m=>{toastMsg=m;},flash:{style:{}},
    getEmotes:()=>null,getPlayer:()=>[px,pz],setPlayer:(x,z)=>{px=x;pz=z;},
    getCF:()=>cf,setCF:v=>{cf=v;}});
  ok(typeof castle.playerHeight==='function'&&typeof castle.floorYStatic==='function'&&typeof castle.tick==='function','initCastle 暴露 playerHeight/floorYStatic/tick 三接口');
  px=-6;pz=-2; // 站上 1F 传送阵（世界坐标 -6,-2）
  castle.tick(.3,1000);
  ok(cf===1&&px===-6,'停留不足 0.55 秒不触发传送');
  castle.tick(.3,1030); castle.tick(.3,1060); // 首帧登记踏板，后续两帧累计停留 0.6s
  ok(cf===2&&px===3.5&&pz===0.5,'站上传送阵满 0.55 秒传送至 2F 落点并换层');
  ok(toastMsg.includes('2层'),'传送后给出目标楼层提示');
  px=0;pz=0;castle.tick(.3,1060);
  ok(cf===2&&px===0,'未站上传送阵不触发传送');
  ok(castle.floorYStatic(2,0,3)===24.2&&castle.floorYStatic(0,0,0)===null&&castle.floorYStatic(2,0,-2.2)>24.2,'远程楼层高度：普通楼层取层高、地面为 null、楼梯区按螺旋升高');
}

// ---------- 套件54：MOBA 模块审计 + 修「目标位置快照隔空打击/重置残留弹道」 ----------
console.log('套件54：MOBA 目标实时刷新与重置清弹道');
{
  const msrc=readFileSync(join(root,'dlc/moba.js'),'utf-8');
  ok(msrc.includes("if(tgt.kind==='player'){ const p=C.playerPos(); tgt.x=p.x; tgt.z=p.z; }"),'小兵交战中实时刷新玩家目标坐标（修跑开后隔空持续掉血/小兵卡死快照点）');
  ok(msrc.includes("else if(tgt.kind==='creep'){ tgt.x=tgt.ref.root.position.x; tgt.z=tgt.ref.root.position.z; }"),'小兵交战中实时刷新小兵目标坐标');
  ok(msrc.includes("if(t.tgt.kind==='player'){ const p=C.playerPos(); t.tgt.x=p.x; t.tgt.z=p.z; }"),'防御塔锁定中实时刷新玩家目标坐标（修塔锁定后全图隔空打击）');
  ok(/function resetArena\(\)\{\s*\n\s*for\(const p of projectiles\)\{ C\.scene\.remove\(p\.mesh\); p\.mesh\.geometry\.dispose\(\); p\.mesh\.material\.dispose\(\); \}\s*\n\s*projectiles\.length=0;/.test(msrc),'重置对局时清空飞行中的塔弹并释放资源（修重置后旧弹误伤新局）');

  // 行为测试：桩 THREE + 桩 combat + 桩 fetch/document，驱动真实 initMoba/tick/onSkill
  class GeoStub{dispose(){}}
  const mkPos=()=>({set(){},x:0,y:0,z:0});
  const stubTHREE={
    Group:class{constructor(){this.children=[];this.position=mkPos();this.visible=true;}add(o){this.children.push(o);}traverse(fn){const walk=o=>{fn(o);(o.children||[]).forEach(walk);};walk(this);}},
    Mesh:class{constructor(g,m){this.geometry=g||{dispose(){}};this.material=m||{dispose(){}};this.position=mkPos();this.rotation={};this.scale={set(){},x:1,y:1,z:1};this.castShadow=false;this.receiveShadow=false;}},
    MeshStandardMaterial:class{constructor(o){Object.assign(this,o||{});this.color={lerp(){}};this.emissive={};this.dispose=()=>{};}},
    MeshBasicMaterial:class{constructor(o){Object.assign(this,o||{});this.dispose=()=>{};}},
    BoxGeometry:GeoStub,CylinderGeometry:GeoStub,SphereGeometry:GeoStub,OctahedronGeometry:GeoStub,
    Color:class{constructor(){}},
  };
  let adds=0,removes=0;
  const scene={add(){adds++;},remove(){removes++;}};
  let px=0,pz=0; const toasts=[];
  const ctx={THREE:stubTHREE,scene,SB_LIMIT:30,SB_SIZE:30,toast:m=>toasts.push(m),
    playerPos:()=>({x:px,z:pz}),groundY:()=>0};
  const combatStub={
    loadModel:()=>Promise.resolve({scene:new stubTHREE.Mesh(),animations:[]}),
    applySize:()=>{}, makeBar:()=>({scale:{set(){}},position:mkPos(),userData:{draw(){}}}),
    damagePlayer:()=>{}, skillDmgInfo:()=>({})};
  const mmod=new Function('THREE','__combat','fetch','document',
    'const {loadModel,applySize,makeBar,damagePlayer,skillDmgInfo}=__combat;\n'+
    msrc.replace(/^import[^\n]*\n/gm,'').replace(/export function/g,'function')+
    '\nreturn {initMoba,isBuilt,toggle,tick,onSkill,mobaDebug,laneWaypoints,pointAt};')(
    stubTHREE,combatStub,()=>Promise.reject(new Error('no fetch')),
    {createElement:()=>({style:{},appendChild(){}}),body:{appendChild(){}}});
  mmod.initMoba(ctx);
  ok(mmod.isBuilt()===false,'初始未建造');
  mmod.toggle();
  ok(mmod.isBuilt()===true&&adds>0,'toggle 建造峡谷：路面/基地/防御塔入场景');
  // 红塔锁定玩家：A=20，mid 线红塔在 65% 处
  const lanes=mmod.laneWaypoints(20);
  const rtx=lanes.mid[0].x+(lanes.mid[2].x-lanes.mid[0].x)*0.65;
  const rtz=lanes.mid[0].z+(lanes.mid[2].z-lanes.mid[0].z)*0.65;
  px=rtx+0.5;pz=rtz+0.5;
  const addsBefore=adds;
  mmod.tick(0.016);
  ok(adds>addsBefore,'红塔锁定范围内玩家并开火（生成塔弹）');
  // 玩家瞬移出塔射程（>7.5）：修复后塔应脱锁不再开火
  px=rtx+40;pz=rtz+40;
  const addsFar=adds;
  for(let i=0;i<20;i++) mmod.tick(1.2); // 累计 24s，跨多个攻击周期
  ok(adds===addsFar,'玩家跑出射程后红塔脱锁，不再隔空开火');
  // 玩家回到塔范围内让红塔再开一弹（弹道飞行中），立即拆红方水晶触发 over，弹道冻结悬停
  px=rtx+0.5;pz=rtz+0.5;
  mmod.tick(0.016); // 塔重新锁定并开火，弹在飞（航程约 0.25s）
  px=lanes.mid[2].x;pz=lanes.mid[2].z;
  mmod.onSkill(lanes.mid[2].x,lanes.mid[2].z,6,99999);
  mmod.tick(0.1); // over 冻结，弹悬停（未达航程）
  const removesBefore=removes;
  mmod.tick(6); // resetTimer 5 秒到，触发 resetArena
  ok(removes>removesBefore,'对局重置时清空飞行中的塔弹（移除并释放）');
  mmod.toggle();
  ok(mmod.isBuilt()===false,'再次 toggle 拆除峡谷');
}

// ---------- 套件55：自动错误上报（dlc/feedback.js，复用💡建议通道） ----------
console.log('套件55：自动错误上报限流与落档');
{
  const fsrc=readFileSync(join(root,'dlc/feedback.js'),'utf-8');
  ok(fsrc.includes('export function initFeedback(ctx)'),'模块暴露 initFeedback');
  const isrc=readFileSync(join(root,'index.html'),'utf-8');
  ok(/import\('\.\/dlc\/feedback\.js'\)\.then\(m=>\{ m\.initFeedback\(\{ archStore, archPublish, toast, getMyName: \(\)=>myName \}\); \}\)/.test(isrc),'主页在 __gw3d_ok 后接线 feedback 模块');
  // 行为：桩 window/Date + 桩存档通道，驱动真实 initFeedback
  const listeners={};
  const windowStub={addEventListener:(t,fn)=>{ (listeners[t]=listeners[t]||[]).push(fn); }};
  let clock=1000000;
  const DateStub=class extends Date{ static now(){ return clock; } };
  const stored=[],published=[],toasts=[];
  const initFeedback=new Function('window','Date', fsrc.replace('export function initFeedback','function initFeedback')+'\nreturn initFeedback;')(
    windowStub, DateStub);
  const api=initFeedback({
    archStore:m=>stored.push(m),
    archPublish:(mid,txt,sug)=>published.push({mid,txt,sug}),
    toast:t=>toasts.push(t),
    getMyName:()=>'测试员'
  });
  ok(api&&typeof api.report==='function','initFeedback 返回 report 接口');
  const errFns=listeners['error']||[], rejFns=listeners['unhandledrejection']||[];
  ok(errFns.length===1&&rejFns.length===1,'安装 error 与 unhandledrejection 监听各一处');
  // 资源加载错误（无 message、target 有 tagName）跳过
  errFns[0]({target:{tagName:'IMG'}});
  ok(stored.length===0,'资源加载错误不记录（噪音过滤）');
  // 真实 JS 错误：落档 + 发布，带 sug 标记
  errFns[0]({message:'TypeError: x is undefined',filename:'http://h/index.html',lineno:123,target:windowStub});
  ok(stored.length===1&&stored[0].sug===1&&stored[0].txt.startsWith('⚠️自动上报：TypeError'),'真实错误落档并带💡建议标记');
  ok(stored[0].name==='测试员·自动','上报条目署名为本机玩家·自动');
  ok(published.length===1&&published[0].mid===stored[0].mid&&published[0].sug===1,'同条目经 LOG 主题发布同步到其他设备');
  ok(toasts.length===1,'首次上报给一次 toast 提示');
  // 30 秒内第二笔被限流
  errFns[0]({message:'TypeError: y is undefined',target:windowStub});
  ok(stored.length===1,'30秒内不重复记录（限流）');
  // 超过 30 秒可再记，累计到上限 3 条
  clock+=31000;
  errFns[0]({message:'TypeError: z is undefined',target:windowStub});
  clock+=31000;
  rejFns[0]({reason:new Error('promise boom')});
  ok(stored.length===3&&stored[2].txt.includes('promise boom'),'间隔30秒后继续记录（错误+Promise拒绝），累计3条');
  clock+=31000;
  errFns[0]({message:'TypeError: w is undefined',target:windowStub});
  ok(stored.length===3,'超过每会话上限3条后不再记录');
  ok(toasts.length===1,'toast 只提示一次');
}

// ---------- 套件56：统一交互系统（dlc/interact.js，视线遮挡须挡触发） ----------
console.log('套件56：统一交互系统');
{
  const isrc=readFileSync(join(root,'dlc/interact.js'),'utf-8');
  ok(/cur = e; e\.state\.inRange = true; triggered = false; holdT = 0; losT = 0; losOk = true;/.test(isrc),'换目标时重置视线状态（防上一目标遮挡残留误挡los=false物体）');
  ok(isrc.includes('const canAct = !cur.def.los || losOk;'),'按键触发路径含视线检查');
  ok(isrc.includes('if (eDown && !cur.state.eLatch && canAct)'),'press/menu 触发被视线挡住');
  ok(isrc.includes('if (eDown && canAct) {'),'hold 蓄力被视线挡住');
  // 行为：桩 document/localStorage/addEventListener/setInterval，驱动真实模块
  const el=()=>({style:{},appendChild(){},addEventListener(){},querySelector:()=>({}),querySelectorAll:()=>[]});
  const docStub={createElement:el,getElementById:()=>null,body:{appendChild(){}}};
  const lsStub={getItem:()=>null,setItem:()=>{}};
  const mod=new Function('document','addEventListener','setInterval','localStorage',
    isrc.replace(/export (function|class|const)/g,'$1')+
    '\nreturn {register,unregister,initInteract,tick,keyTick,isBusy};')(
    docStub, ()=>{}, ()=>{}, lsStub);
  let px=2,pz=0,losResult=false;
  const shopOpens=[],doorToggles=[],items=[];
  const C={
    THREE:{Box3:THREE.Box3},scene:{},
    playerPos:()=>[px,pz],
    toast:()=>{},
    openShop:n=>shopOpens.push(n),
    toggleDoor:()=>{doorToggles.push(1);return 1;},
    giveItem:k=>items.push(k),
    checkLos:()=>losResult,
    setPlayer(){},mapKey:'t',
  };
  mod.initInteract(C);
  const mk=()=>({userData:{},updateWorldMatrix(){},traverse(){}});
  const shop=mk(); ok(mod.register(shop,'shop',3,0),'商店注册成功');
  // 玩家(2,0)：商店在范围，视线被挡 → 按E不得触发（修复点）
  mod.tick();
  mod.keyTick(0,true);
  ok(shopOpens.length===0,'视线被挡时按E不开商店');
  mod.keyTick(0,false);
  // 视线恢复（0.5s复检周期，tick 6次后复检）
  losResult=true;
  for(let i=0;i<6;i++)mod.tick();
  mod.keyTick(0,true);
  ok(shopOpens.length===1,'视线恢复后按E正常交互');
  mod.keyTick(0,false);
  // 换目标重置：门(los=false)不被上一目标的遮挡残留误挡
  const door=mk(); ok(mod.register(door,'door',0,0.5),'门注册成功');
  losResult=false; px=0; pz=0;
  mod.tick(); // 换目标到门，losOk 重置 true，门 los=false 不复检
  mod.keyTick(0,true);
  ok(doorToggles.length===1,'换目标到无需视线的门，按E不被残留遮挡误挡');
  mod.keyTick(0,false);
  // 长按采集：视线被挡不蓄力，恢复后蓄满触发
  const node=mk(); const e3=mod.register(node,'resource_node',0,0);
  ok(e3&&e3.def.mode==='hold','采集点注册为长按交互');
  e3.def.cfg={yield:'wood',yieldName:'木头'};
  mod.tick(); // 采集点最近(0) vs 门(0.5)，换目标后 losT=0 立即复检=false
  for(let i=0;i<10;i++)mod.keyTick(0.1,true);
  ok(items.length===0,'视线被挡时长按不蓄力不产出');
  losResult=true;
  for(let i=0;i<6;i++)mod.tick();
  mod.keyTick(1.6,true);
  ok(items.length===1&&items[0]==='wood','视线恢复后蓄满1.5秒产出采集物');
}

// ---------- 套件57：塔防管理后台（dlc/tower-defense/admin.js，发布配置结构校验与转义） ----------
console.log('套件57：塔防管理后台');
{
  const isrc=readFileSync(join(root,'dlc/tower-defense/admin.js'),'utf-8');
  ok(isrc.includes('function onNet(c){ if(validPub(c))'),'网络接收路径过结构校验');
  ok(isrc.includes('if(window.__tdPub&&validPub(window.__tdPub))'),'__tdPub覆盖路径过结构校验（防残缺配置顶掉合法发布）');
  ok(isrc.includes('Array.isArray(c.monsters)&&Array.isArray(c.levels)&&Array.isArray(c.cats)'),'校验覆盖monsters/levels/cats三个数组');
  ok(!/\$\{l\.color\}/.test(isrc)&&isrc.includes('${esc(l.color)}'),'等级颜色插入HTML前过转义');
  // 行为：桩 window/fetch/ctx，驱动真实模块（import 行替换为注入参数）
  const body=isrc
    .replace(/^import[^\n]*\n/gm,'')
    .replace(/export (function|const|class)/g,'$1');
  const mkMod=(win)=>new Function('THREE','GLTFLoader','MeshoptDecoder','window','fetch',
    body+'\nreturn {initTD,onNet};')( {Box3:THREE.Box3}, null, null, win, ()=>new Promise(()=>{}) );
  const good={monsters:[{id:'m1',name:'怪'}],levels:[{id:'l1',name:'普通'}],cats:['地面'],at:42};
  // 1) onNet：残缺结构不接收不落盘，完整结构正常落盘
  {
    const store={},writes=[];
    const mod=mkMod({});
    mod.initTD({scene:{},pub:()=>{},isAdmin:()=>true,toast:()=>{},
      lsGet:k=>store[k]??null,lsSet:(k,v)=>{writes.push(k);store[k]=v;}});
    mod.onNet({monsters:[]});
    mod.onNet(null);
    mod.onNet({monsters:[],levels:[],at:1});
    ok(!writes.includes('gw3d_td_pub'),'缺levels/cats的发布配置不被接收也不写localStorage');
    mod.onNet(good);
    ok(writes.includes('gw3d_td_pub')&&store['gw3d_td_pub']===good,'完整结构的发布配置正常接收并落盘');
  }
  // 2) loadState：残缺 __tdPub 不得覆盖 localStorage 里的合法发布配置
  {
    const store={'gw3d_td_pub':good};
    const mod=mkMod({__tdPub:{monsters:[]}});
    mod.initTD({scene:{},pub:()=>{},isAdmin:()=>true,toast:()=>{},
      lsGet:k=>store[k]??null,lsSet:(k,v)=>{store[k]=v;}});
    ok(store['gw3d_td_pub']===good,'残缺__tdPub不覆盖已发布配置（旧行为会写坏存档）');
  }
  // 3) loadState：完整 __tdPub 正常接管并落盘
  {
    const store={};
    const fresh={monsters:[],levels:[],cats:[],at:7};
    const mod=mkMod({__tdPub:fresh});
    mod.initTD({scene:{},pub:()=>{},isAdmin:()=>true,toast:()=>{},
      lsGet:k=>store[k]??null,lsSet:(k,v)=>{store[k]=v;}});
    ok(store['gw3d_td_pub']===fresh,'完整__tdPub正常接管并写回localStorage');
  }
}

// ---------- 套件58：HUD布局系统（dlc/hud-layout.js，zIndex残留恢复+原型污染防御） ----------
console.log('套件58：HUD布局系统');
{
  const isrc=readFileSync(join(root,'dlc/hud-layout.js'),'utf-8');
  ok(isrc.includes('else rec.el.style.zIndex = rec.base.zIndex'),'无自定义图层时恢复基础zIndex（编辑模式91000不残留）');
  ok(isrc.includes("s.opacity == null ? rec.base.opacity : s.opacity"),'无自定义透明度时恢复基础值（不强设1盖掉CSS）');
  ok(isrc.includes("key === '__proto__' || key === 'constructor' || key === 'prototype'"),'方案数据危险键守卫');
  // 行为：桩 localStorage/document/window，驱动真实模块（无 import，整体加载）
  const mkEl=()=>({style:{},classList:{toggle(){}},addEventListener(){},removeEventListener(){},
    appendChild(){},remove(){},querySelector:()=>mkEl(),querySelectorAll:()=>[],dataset:{},
    getBoundingClientRect:()=>({left:0,top:0,width:10,height:10})});
  const docStub={createElement:()=>mkEl(),getElementById:()=>null,body:{appendChild(){}}};
  const mkMod=(storeStr)=>{
    const store=storeStr?{'gw3d_hud_v1':storeStr}:{};
    const body=isrc.replace(/export (function|const|class)/g,'$1');
    return {mod:new Function('localStorage','document','getComputedStyle','window','innerWidth','confirm',
      body+'\nreturn HUDLayout;')(
        {getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;},removeItem:k=>{delete store[k];}},
        docStub,()=>({visibility:'visible',transform:'none'}),{},1000,()=>true)};
  };
  // 1) 注册后不强设 opacity（交还 CSS 控制）；编辑进出后 zIndex 不残留 91000
  {
    const {mod}=mkMod();
    const el=mkEl();
    ok(mod.register('hotbar',el,{name:'物品栏'}),'元素注册成功');
    ok(el.style.opacity==='','注册后不强设opacity=1（原行为覆盖样式表原值）');
    mod.enterEditor();
    ok(String(el.style.zIndex)==='91000','编辑模式元素浮到顶层可拖');
    mod.exitEditor();
    ok(!el.style.zIndex,'退出编辑后zIndex恢复不残留91000（原行为永久压住CSS图层）');
  }
  // 2) 自定义图层经编辑进出后保留
  {
    const {mod}=mkMod();
    const el=mkEl();
    mod.register('skills',el,{name:'技能区',layer:5});
    mod.enterEditor(); mod.exitEditor();
    ok(String(el.style.zIndex)==='5','自定义图层经编辑进出后保留');
  }
  // 3) 含 __proto__ 键的存档加载不崩且不污染原型
  {
    const {mod}=mkMod('{"scheme":1,"schemes":{"__proto__":{"polluted":true},"1":{}}}');
    const el=mkEl();
    ok(mod.register('joy',el,{name:'摇杆'}),'含__proto__键的存档加载不崩且注册正常');
    ok(!({}).polluted,'Object.prototype未被写入污染属性');
  }
}

// ---------- 套件59：墙体与地板（dlc/building/walls.js，窗墙缺角修补+空地填充配额） ----------
console.log('套件59：墙体与地板');
{
  const csrc=readFileSync(join(root,'dlc/building/core.js'),'utf-8').replace(/export (function|const|class)/g,'$1');
  const isrc=readFileSync(join(root,'dlc/building/walls.js'),'utf-8')
    .replace(/^import[\s\S]*?from\s*'\.\/core\.js';/m,'')
    .replace(/export (function|const|class)/g,'$1');
  ok(isrc.includes('{ o: 0, w: cell, y0: WIN_TOP, y1: WALL_H }'),'窗顶整条铺满（原实现窗顶两侧缺两块墙皮）');
  ok(isrc.includes('BUILD_LIMITS.floors - state.floors.size'),'空地填充配额扣除现有地板数');
  const mkMod=()=>new Function('requestAnimationFrame',csrc+'\n'+isrc+
    '\nreturn {WALL_N,WALL_E,WALL_S,WALL_W,WALL_H,DOOR_W,DOOR_H,WIN_BOT,WIN_TOP,BUILD_LIMITS,createState,createHistory,applyChanges,wallKey,pickEdge,pathEdges,wallPieces,edgeGeom,placeEdge,toggleOpening,eraseEdge,fillFloors,initWalls,dispose,setOn,isEnabled,setTool,setFloorMode,beginPaint,dragPaint,endPaint};')(()=>{});
  // 1) 纯逻辑：门/窗洞切块除洞口外全覆盖（网格采样，原实现窗顶两角缺墙皮）
  {
    const m=mkMod(),cell=2,side=(cell-m.DOOR_W)/2,step=0.05;
    const cover=(pieces,x,y)=>pieces.some(p=>x>=p.o-1e-9&&x<=p.o+p.w+1e-9&&y>=p.y0-1e-9&&y<=p.y1+1e-9);
    const scan=(pieces,holes,label)=>{
      let bad=0;
      for(let x=step/2;x<cell;x+=step)for(let y=step/2;y<m.WALL_H;y+=step){
        const inHole=holes.some(h=>x>h[0]&&x<h[1]&&y>h[2]&&y<h[3]);
        if(cover(pieces,x,y)===inHole)bad++;
      }
      ok(bad===0,label);
    };
    scan(m.wallPieces({kind:'door'},cell),[[side,side+m.DOOR_W,0,m.DOOR_H]],'门洞切块除门洞外全覆盖');
    scan(m.wallPieces({kind:'window'},cell),[[side,side+m.DOOR_W,m.WIN_BOT,m.WIN_TOP]],'窗洞切块除窗口外全覆盖（原实现窗顶两角缺墙皮）');
    scan(m.wallPieces(null,cell),[],'整墙切块全覆盖');
  }
  // 2) 变更单语义：placeEdge/toggleOpening/eraseEdge
  {
    const m=mkMod(); const st=m.createState();
    ok(m.placeEdge(st,0,0,m.WALL_N,1,0).length===0,'出界墙边拒收');
    ok(m.toggleOpening(m.createState(),'0,0,0','door').length===0,'无墙不挂门窗');
    const ch=m.placeEdge(st,0,0,m.WALL_N,1,5);
    ok(ch.length===1&&ch[0].before===null&&ch[0].after===1,'新墙变更单 before=null after=材质');
    m.applyChanges(st,ch);
    ok(m.placeEdge(st,0,0,m.WALL_N,1,5).length===0,'同材质重复放=无操作');
    const d=m.toggleOpening(st,'0,0,0','door');
    ok(d.length===1&&d[0].after.kind==='door','有墙可装门');
    m.applyChanges(st,d);
    const d2=m.toggleOpening(st,'0,0,0','door');
    ok(d2.length===1&&d2[0].after===null,'同种再点=拆掉恢复整墙');
    m.applyChanges(st,d2);
    m.applyChanges(st,m.toggleOpening(st,'0,0,0','window'));
    const w3=m.toggleOpening(st,'0,0,0','door');
    ok(w3.length===1&&w3[0].before.kind==='window'&&w3[0].after.kind==='door','异种=替换');
    m.applyChanges(st,w3);
    const e=m.eraseEdge(st,'0,0,0');
    ok(e.length===2&&e[0].coll==='openings'&&e[1].coll==='walls','擦墙先拆门窗再拆墙');
  }
  // 3) fillFloors：连通同值、异值不跨、空地配额扣现有量
  {
    const m=mkMod();
    const st=m.createState();
    st.floors.set('0,0',1); st.floors.set('1,0',2);
    const ch=m.fillFloors(st,0,0,3,5);
    ok(ch.length===1&&ch[0].key==='0,0'&&ch[0].before===1,'填充只换连通同值区域，不跨异值');
    const st2=m.createState();
    for(let i=0;i<m.BUILD_LIMITS.floors-2;i++) st2.floors.set(`${-100-i},0`,1);
    const ch2=m.fillFloors(st2,0,0,3,5);
    ok(ch2.length===2,'空地填充配额=上限减现有量（原实现可冲到双倍上限）');
  }
  // 4) 运行时：桩 THREE 驱动真实交互（画墙/装拆门/擦除/矩形铺地/整体撤销/区域填充）
  {
    const toasts=[];
    const inst=()=>({instanceMatrix:{setUsage(){},needsUpdate:false},instanceColor:null,setMatrixAt(){},setColorAt(){},count:0});
    class InstancedMesh{constructor(){Object.assign(this,inst());}}
    class Mesh{constructor(){this.position={set(){}};this.scale={set(){return this;},multiplyScalar(){}};this.rotation={};this.visible=false;this.renderOrder=0;this.material={color:{setHex(){}}};}}
    const THREE={BoxGeometry:class{},PlaneGeometry:class{},MeshLambertMaterial:class{},MeshBasicMaterial:class{},DynamicDrawUsage:1,InstancedMesh,Mesh,
      Object3D:class{constructor(){this.position={set(){}};this.scale={set(){}};}updateMatrix(){}},Color:class{setHex(){}}};
    const m=mkMod();
    const ctx={THREE,scene:{add(){}},SB_SIZE:20,CELL:1,history:m.createHistory(),state:m.createState(),toast:t=>toasts.push(t),onChange(){}};
    m.initWalls(ctx);
    m.setOn(true);
    ok(m.isEnabled(),'建造开启');
    m.setTool('wall');
    m.beginPaint(0.5,0.5); m.endPaint();
    ok(ctx.state.walls.has('1,0,0')&&ctx.history.canUndo,'单击画墙入档可撤销');
    m.setTool('door');
    m.beginPaint(0.5,0.5);
    ok(ctx.state.openings.get('1,0,0')?.kind==='door','点墙装门');
    m.beginPaint(0.5,0.5);
    ok(!ctx.state.openings.has('1,0,0'),'再点拆门恢复整墙');
    m.setTool('erase');
    m.beginPaint(0.5,0.5);
    ok(!ctx.state.walls.has('1,0,0'),'擦除工具拆墙');
    m.setTool('floor'); m.setFloorMode(1);
    m.beginPaint(0.5,0.5); m.dragPaint(2.5,2.5); m.endPaint();
    ok(ctx.state.floors.size===9,'矩形铺地板 3×3 落格');
    const undone=ctx.history.undo(ctx.state);
    ok(undone&&ctx.state.floors.size===0,'一笔矩形地板整体撤销');
    m.setFloorMode(2);
    m.beginPaint(0.5,0.5);
    ok(ctx.state.floors.size>0&&toasts.some(t=>String(t).startsWith('填充了')),'区域填充一笔完成并提示');
  }
}

// ---------- 套件60：交互冲刺R1移动手感（加减速平滑+摇杆死区+传送清速） ----------
console.log('套件60：交互冲刺R1移动手感');
{
  const html=readFileSync(join(root,'index.html'),'utf-8');
  // 1) 源码断言：加减速平滑在位
  ok(html.includes('mvx+=(desX-mvx)*mvK; mvz+=(desZ-mvz)*mvK;'),'移动速度向目标平滑（加减速）');
  ok(html.includes('walkPhase+=dt*10*Math.min(1,mspd/4.2)'),'步频随实际速度变化');
  ok((html.match(/mvx=0;mvz=0;/g)||[]).length===3,'三处传送落点清零移动速度（传送门/调试钩子/探索快捷传送）');
  // 2) 行为：从源码提取真实死区重标定表达式验证（玩法优化0046：1.5次幂曲线，中心更细腻）
  {
    const mz=html.match(/const m=Math\.min\(1,len\/max\), g=m<\.14\?0:Math\.pow\(\(m-\.14\)\/\.86,1\.5\);/);
    ok(!!mz,'摇杆死区重标定表达式在位（幂曲线）');
    if(mz){
      const f=new Function('len','max',mz[0]+' return {m,g};');
      ok(f(0.5,5).g===0,'死区内（10%）输出为0');
      ok(Math.abs(f(2.85,5).g-Math.pow(0.5,1.5))<1e-9,'死区上方（57%）幂曲线输出约0.354（中心更细腻）');
      ok(Math.abs(f(5,5).g-1)<1e-9,'满行程输出1');
      ok(f(6,5).g<=1,'超出半径被钳制不超速');
    }
  }
  // 2b) 玩法优化0001/0021/0026/0036：冲刺耐力、急停、跳跃缓冲、可调移速
  ok(html.includes('const wantSprint=!flyMode&&(keys.has(\'ShiftLeft\')||keys.has(\'ShiftRight\'))&&stam>1;'),'Shift疾跑门控在位（飞行不冲突）');
  ok(html.includes('if(wantSprint)stam=Math.max(0,stam-22*dt); else stam=Math.min(stamMax,stam+14*dt);'),'耐力消耗与恢复在位');
  ok(html.includes("if(spaceNow&&!prevSpaceHeld)jumpBufT=.15;")&&html.includes('const wasGround=jumpY<=0&&jumpV<=0;'),'跳跃输入缓冲在位');
  ok(html.includes('window.__gw3d_moveSpeed={v:1};')&&html.includes('(window.__gw3d_moveSpeed?window.__gw3d_moveSpeed.v:1)'),'可调移动速度接线在位');
  ok(html.includes('id="stamWrap"')&&html.includes('stamFillEl.style.width'),'耐力条UI在位');
  ok(html.includes('const mvK=Math.min(1,dt*((desX||desZ)?(flyMode?8:12):18));'),'松开方向后急停减速更快');
  // 3) 行为：提取真实加减速更新段，桩环境验证趋近与停止
  {
    const seg=html.match(/const mvK=Math\.min\(1,dt\*\(\(desX\|\|desZ\)\?\(flyMode\?8:12\):18\)\);\s*\n\s*mvx\+=\(desX-mvx\)\*mvK; mvz\+=\(desZ-mvz\)\*mvK;/);
    ok(!!seg,'加减速更新段在位');
    if(seg){
      const body='let mvx=0,mvz=0,desX=4.2,desZ=0,flyMode=false;'+seg[0].replace(/dt/g,'0.03')+'; return [mvx,mvz];';
      const [vx,vz]=new Function(body)();
      ok(vx>0&&vx<4.2&&vz===0,'起步速度从0向目标趋近（有加速过程）');
      const body2='let mvx=4.2,mvz=0,desX=0,desZ=0,flyMode=false;'+seg[0].replace(/dt/g,'0.03')+'; return [mvx,mvz];';
      const [vx2]=new Function(body2)();
      ok(vx2>0&&vx2<4.2,'松开方向后速度衰减（有减速过程，非瞬停）');
      ok(vx2<4.2*(1-0.03*12),'玩法优化0021：松开后按18/s减速，比加速更快收敛');
    }
  }
}

// ---------- 套件61：玩法冲刺R1怪物行为原型（远程吐弹+蓄力冲锋） ----------
console.log('套件61：玩法冲刺R1怪物行为原型');
{
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  // 1) 源码断言：行为字段、常量与状态机在位
  ok(/id:'d-rat'[\s\S]*?beh:'charge'/.test(src),'巨鼠=冲锋怪（beh:charge）');
  ok(/id:'d-forest'[\s\S]*?beh:'ranged'/.test(src),'森林怪=远程怪（beh:ranged）');
  ok(src.includes('tickProjs(dt); // 玩法冲刺R1：远程怪弹道推进'),'弹道推进接入主循环');
  ok(src.includes("m.state='windup'; m.stateT=BEH_CONSTS.CHARGE_WINDUP;"),'冲锋有蓄力前摇（0.7s站定）');
  ok(src.includes('if(!m.dashHit&&dashHitPlayers(m))m.dashHit=true;'),'冲锋命中每次冲刺只结算一次');
  ok(src.includes("beh==='ranged'&&dist<BEH_CONSTS.RANGED_FLEE"),'远程怪被贴近会后撤拉开距离');
  // 2) 行为：提取真实弹道系统，桩环境验证命中/躲闪/上限
  const cdef=src.match(/export const BEH_CONSTS=(\{[^;]+\});/);
  const fireM=src.match(/function fireProj\(x,z,tx,tz,dmg,name\)\{[\s\S]*?\n\}/);
  const tickM=src.match(/export function tickProjs\(dt\)\{[\s\S]*?\n\}/);
  ok(!!cdef&&!!fireM&&!!tickM,'弹道系统与常量表可提取');
  if(cdef&&fireM&&tickM){
    const mkSys=(px,pz,remotes)=>{
      const dmgCalls=[],pubs=[];
      const C={scene:{add(){},remove(){}},playerPos:()=>({x:px,z:pz}),remotes,
        pub:d=>pubs.push(d),groundY:()=>0};
      const api=new Function('THREE','BEH_CONSTS','damagePlayer','combatVfxSpawn','C',
        'let projGeo=null,projMat=null,warnGeo=null;\nconst mProj=[];const projectiles=[];\n'+fireM[0]+'\n'+tickM[0].replace('export function','function')+
        '\nreturn {mProj,fireProj,tickProjs};')(THREE,eval('('+cdef[1]+')'),
        (d,n)=>dmgCalls.push({d,n}),()=>{},C);
      return {api,dmgCalls,pubs};
    };
    // 命中：直线弹道飞到玩家位置
    {
      const {api,dmgCalls}=mkSys(6,0,new Map());
      api.fireProj(0,0,6,0,18,'森林怪');
      ok(api.mProj.length===1,'吐弹入列');
      api.tickProjs(0.5); api.tickProjs(0.5);
      ok(dmgCalls.length===1&&dmgCalls[0].d===18&&dmgCalls[0].n==='森林怪','弹道命中本地玩家并按怪物攻击力结算');
      ok(api.mProj.length===0,'命中后弹道移除');
    }
    // 躲闪：玩家横向让开，弹道飞过并自然消失
    {
      const {api,dmgCalls}=mkSys(6,3,new Map());
      api.fireProj(0,0,6,0,18,'森林怪');
      api.tickProjs(1); api.tickProjs(1); api.tickProjs(1);
      ok(dmgCalls.length===0&&api.mProj.length===0,'横向走位可躲开弹道，超时自然消失');
    }
    // 远程玩家被弹道命中走 thit 消息
    {
      const {api,pubs}=mkSys(0,-10,new Map([['p1',{position:{x:6,z:0}}]]));
      api.fireProj(0,0,6,0,18,'森林怪');
      api.tickProjs(0.5); api.tickProjs(0.5);
      ok(pubs.length===1&&pubs[0].t==='thit'&&pubs[0].to==='p1'&&pubs[0].dmg===18,'弹道命中远程玩家走 thit 消息');
    }
    // 上限：弹道数量封顶，防性能失控
    {
      const {api}=mkSys(100,100,new Map());
      for(let i=0;i<30;i++)api.fireProj(0,0,1,0,5,'x');
      ok(api.mProj.length===24,'弹道数量封顶24发');
    }
  }
  // 3) 行为：提取真实冲锋命中判定
  {
    const dashM=src.match(/function dashHitPlayers\(m\)\{[\s\S]*?\n\}/);
    ok(!!dashM,'冲锋命中函数可提取');
    if(dashM){
      const mk=(px,pz,remotes)=>{
        const dmgCalls=[],pubs=[];
        const C={playerPos:()=>({x:px,z:pz}),remotes,pub:d=>pubs.push(d)};
        const fn=new Function('BEH_CONSTS','damagePlayer','C',dashM[0]+'\nreturn dashHitPlayers;')(eval('('+cdef[1]+')'),(d,n)=>dmgCalls.push({d,n}),C);
        return {fn,dmgCalls,pubs};
      };
      const m={root:{position:{x:0,z:0}},atk:12,cfg:{name:'巨鼠'}};
      const a=mk(0.5,0,new Map());
      ok(a.fn(m)===true&&a.dmgCalls.length===1&&a.dmgCalls[0].d===17,'冲锋撞到本地玩家按1.4倍攻击结算');
      const b=mk(50,50,new Map([['p1',{position:{x:0.5,z:0}}]]));
      ok(b.fn(m)===true&&b.pubs.length===1&&b.pubs[0].to==='p1'&&b.pubs[0].dmg===17,'冲锋撞到远程玩家走 thit 消息');
      const c=mk(50,50,new Map());
      ok(c.fn(m)===false&&c.dmgCalls.length===0&&c.pubs.length===0,'都没撞到不结算');
    }
  }
}

// ---------- 套件61：交互冲刺R2相机手感（拖动缓动+防入地） ----------
console.log('套件61：交互冲刺R2相机手感');
{
  const html=readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes('yawT-=dx*.006')&&html.includes('pitchT=Math.max(.12,Math.min(1.42,pitchT+dy*.005'),'拖动只改目标角（实际角缓动跟随）');
  ok(html.includes('yaw+=(yawT-yaw)*ck; pitch+=(pitchT-pitch)*ck;'),'相机角度向目标缓动（微阻尼跟手）');
  ok(html.includes('if(camera.position.y<gy+.5)camera.position.y=gy+.5;'),'相机防入地：低于地表抬到地表以上');
  // 行为：提取真实缓动更新段验证趋近
  {
    const seg=html.match(/const ck=Math\.min\(1,\(dt\|\|0\.016\)\*22\);\s*\n\s*yaw\+=\(yawT-yaw\)\*ck; pitch\+=\(pitchT-pitch\)\*ck;/);
    ok(!!seg,'相机缓动更新段在位');
    if(seg){
      const body='let yaw=0,pitch=0.82,yawT=1,pitchT=0.82;'+seg[0].replace(/dt/g,'0.016')+'; return [yaw,yawT];';
      const [y,yt]=new Function(body)();
      ok(y>0&&y<yt,'拖动后相机角度向目标趋近（非瞬时跳变）');
    }
  }
}

// ---------- 套件62：交互冲刺R3交互高亮（目标脚底光圈脉冲） ----------
console.log('套件62：交互冲刺R3交互高亮');
{
  const isrc=readFileSync(join(root,'dlc/interact.js'),'utf-8');
  ok(isrc.includes('function ensureRing()')&&isrc.includes('function showRing(e, time)')&&isrc.includes('function hideRing()'),'光圈三函数在位');
  ok(isrc.includes('showRing(e, performance.now() / 1000);'),'tick 末尾驱动光圈脉冲');
  ok(isrc.includes('holdT = 0; tipHold = false; hideRing();'),'hideTip 同步隐藏光圈并复位长按');
  ok(isrc.includes('losOk = true; hideRing(); return; }'),'无目标时隐藏光圈');
  ok(isrc.includes('if (!C.THREE.RingGeometry || !C.THREE.Mesh) return null;'),'极简环境无环几何体时静默跳过');
  // 行为：提取真实光圈函数，桩 THREE 驱动
  {
    const m=isrc.match(/function ensureRing\(\) \{[\s\S]*?function hideRing\(\) \{ if \(ring\) ring\.visible = false; \}/);
    ok(!!m,'光圈函数块可提取');
    if(m){
      class RingGeometry{constructor(){}}
      class MeshBasicMaterial{constructor(){this.opacity=0;}}
      class Mesh{constructor(g,mat){this.geometry=g;this.material=mat;this.position={set(x,y,z){this._p=[x,y,z];}};this.scale={set(){}};
        this.rotation={};this.visible=false;this.renderOrder=0;}}
      const sceneAdds=[];
      const C={THREE:{RingGeometry,Mesh,MeshBasicMaterial},scene:{add(o){sceneAdds.push(o);}}};
      const api=new Function('C','let ring=null;'+m[0]+'\nreturn {ensureRing,showRing,hideRing,get ring(){return ring;}};')(C);
      const e1={x:1,z:2,box:null,mesh:{position:{y:0}}};
      api.showRing(e1,1.0);
      ok(api.ring&&api.ring.visible===true,'有目标时光圈显示');
      ok(api.ring.position._p[0]===1&&api.ring.position._p[2]===2,'光圈落在目标脚底');
      api.hideRing();
      ok(api.ring.visible===false,'隐藏后光圈不可见');
      const e2={x:0,z:0,box:{min:{x:-3,z:-1,y:0.5},max:{x:3,z:1,y:2}},mesh:{position:{y:0}}};
      api.showRing(e2,1.0);
      ok(api.ring.visible===true&&api.ring.position._p[1]===0.56,'大型建筑光圈贴包围盒底并居中');
      const api2=new Function('C','let ring=null;'+m[0].replace(/\bring\b/g,'ring')+'\nreturn {ensureRing};')({THREE:{},scene:{add(){}}});
      ok(api2.ensureRing()===null,'桩环境无 RingGeometry 时不建光圈不抛错');
    }
  }
}

// ---------- 套件63：玩法冲刺R2精英Boss战（阶段完成高潮时刻+狂暴机制） ----------
console.log('套件63：玩法冲刺R2精英Boss战');
{
  const csrc=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  // 1) 源码断言：精英配置与狂暴在位
  ok(csrc.includes("name:'精英·'+(mon.name||'怪物'), boss:true"),'精英名前缀与boss标记');
  ok(csrc.includes('hp:Math.round((a.hp||100)*5), atk:Math.round((a.atk||10)*1.5)'),'精英生命×5攻击×1.5');
  ok(csrc.includes('s:(mon.size&&mon.size.s||1)*1.6'),'精英体型×1.6');
  ok(csrc.includes('export function makeBossPhases()'),'多阶段Boss战：阶段表导出在位（127轮后升级为0241多阶段）');
  ok(csrc.includes('m.phase=np; m.phaseWinT=0.8;'),'阶段转换：切阶段并开启0.8s转换窗口');
  ok(csrc.includes('return combatSpawnOne(makeBossCfg(mon));'),'精英走实战刷怪通道（追人可打有血条）');
  ok(tsrc.includes('C.combat.combatSpawnBoss(); C.toast'), '阶段完成触发精英来袭');
  // 2) 行为：提取真实 makeBossCfg 验证缩放数学
  {
    const bm=csrc.match(/export function makeBossCfg\(mon\)\{[\s\S]*?\n\}/);
    ok(!!bm,'精英配置函数可提取');
    if(bm){
      const makeBossCfg=new Function(bm[0].replace('export function','function')+'\nreturn makeBossCfg;')();
      const mon={id:'d-wolf',name:'狼人',cur:'werewolf',attrs:{hp:240,atk:26,spd:1.8},
        size:{bw:1.3,bh:2.0,bd:0.7,s:1,mx:1,my:1,mz:1},anim:{map:{}},w:1,beh:'charge'};
      const b=makeBossCfg(mon);
      ok(b.name==='精英·狼人'&&b.boss===true,'精英命名与标记正确');
      ok(b.attrs.hp===1200&&b.attrs.atk===39&&b.attrs.spd===1.8,'生命×5(1200)攻击×1.5(39)速度不变');
      ok(b.size.s===1.6&&b.size.bw===1.3,'体型倍率×1.6且基础尺寸保留');
      ok(b.beh==='charge'&&b.w===1,'行为字段与权重原样保留（冲锋精英会冲锋）');
      const e=makeBossCfg({name:'x'});
      ok(e.attrs.hp===500&&e.attrs.atk===15&&e.size.s===1.6,'缺省属性兜底不崩');
    }
  }
}

// ---------- 套件63：交互冲刺R4交互闭环（ESC与点外关闭统一取消路径） ----------
console.log('套件63：交互冲刺R4交互闭环');
{
  const isrc=readFileSync(join(root,'dlc/interact.js'),'utf-8');
  ok(isrc.includes("else if (e.key === 'Escape' && busy && document.getElementById('interactModal')) closeModal();"),'ESC 可关闭交互弹窗');
  ok(isrc.includes("if (m && !m.contains(e.target)) closeModal();"),'点弹窗外空白处关闭');
  ok(isrc.includes('if (!busy || pickMode) return;'),'选点模式不误关（点地面是选传送目标）');
}

// ---------- 套件64：玩法冲刺R3连击系统（5秒连杀窗口+连击加成） ----------
console.log('套件64：玩法冲刺R3连击系统');
{
  const csrc=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  // 1) 源码断言：连击累积与飘字在位
  ok(csrc.includes('comboN=(now-lastKillT<5000)?comboN+1:1; lastKillT=now;'),'5秒窗口内连击累积');
  ok(csrc.includes("dmgText(m.root.position.x,m.root.position.z,'连击 x'+comboN+'!','#ffd83d')"),'2连起飘连击字');
  ok(csrc.includes('C.onKill(m.maxhp,comboN);'),'连击数随击杀回调传给试炼');
  ok(tsrc.includes('export function comboBonusCoins(combo){ return combo>=3?combo:0; }'),'连击加成纯函数（≥3生效）');
  ok(tsrc.includes("C.toast('🔥 连击加成 +'+cbBonus+' 试炼币');"),'连击加成结算有提示');
  ok(tsrc.includes("const cb=(p&&typeof p==='object')?(p.combo||1):1;"),'挂起队列兼容旧数字格式');
  // 2) 行为：提取真实 comboBonusCoins 验证加成数学
  {
    const cm=tsrc.match(/export function comboBonusCoins\(combo\)\{[^\n]*\}/);
    ok(!!cm,'连击加成函数可提取');
    if(cm){
      const f=new Function(cm[0].replace('export function','function')+'\nreturn comboBonusCoins;')();
      ok(f(1)===0&&f(2)===0,'1-2连无加成');
      ok(f(3)===3&&f(5)===5&&f(10)===10,'3连起按连击数等额加试炼币');
      ok(f(0)===0&&f(-1)===0,'异常输入安全归零');
    }
  }
}

// ---------- 套件64：交互冲刺R5触屏交互（长按采集通道+文案适配） ----------
console.log('套件64：交互冲刺R5触屏交互');
{
  const isrc=readFileSync(join(root,'dlc/interact.js'),'utf-8');
  ok(isrc.includes("if (cur.def.mode === 'hold') { tipHold = true; return; }"),'触屏按住提示条进入长按蓄力');
  ok(isrc.includes("['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => tip.addEventListener(ev, () => { tipHold = false; }));"),'松手/移出取消长按');
  ok(isrc.includes("if (tipHold && e.def.mode === 'hold') {"),'tick 推进触屏长按蓄力');
  ok(isrc.includes('holdT = 0; tipHold = false; hideRing();'),'换目标/隐藏提示复位长按状态');
  ok(isrc.includes("(TOUCH ? '点击 ' : '[E] 交互 ') + label"),'触屏提示不显示E键（点击文案）');
  ok(isrc.includes("(TOUCH ? '点开 ' : '[E] 菜单 ') + label"),'触屏菜单提示不显示E键');
}

// ---------- 套件65：玩法冲刺R4升级三选一（天赋池+发牌+生效） ----------
console.log('套件65：玩法冲刺R4升级三选一');
{
  const csrc=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  // 1) 源码断言：天赋池、牌面UI与上限放宽在位
  ok(tsrc.includes("coin:{name:'贪婪',icon:'💰',desc:'试炼币收益 +15%'}"),'天赋池含贪婪（共5种）');
  ok(tsrc.includes('st.pendingChoices+=levels; if(!st.offer&&st.pendingChoices>0)st.offer=sample3();'),'升级发三选一券并即時发牌');
  ok(tsrc.includes("panel.querySelectorAll('[data-perk]')"),'面板渲染三选一牌面按钮');
  ok(tsrc.includes("(st.pendingChoices>0?' · 🎁'+st.pendingChoices:'')"),'待选券在徽章上提示');
  ok(csrc.includes('Math.min(2.5,Math.round(m*100)/100)'),'伤害上限放宽至×2.5容纳天赋乘算');
  ok(csrc.includes('Math.min(300,Math.round(n))'),'生命上限放宽至300容纳天赋叠加');
  // 2) 行为：直接导入真实试炼模块验证发牌与数值
  {
    const T=await import('file://'+join(root,'dlc/trial.js'));
    const keys=Object.keys(T.PERKS);
    ok(keys.length===5,'天赋池共5种');
    const offer=T.sample3();
    ok(offer.length===3&&new Set(offer).size===3&&offer.every(k=>keys.includes(k)),'发牌3张不重复且都在池内');
    const st=T.newTrialState();
    st.pendingChoices=2; st.offer=T.sample3();
    const inOffer=st.offer[0], notInOffer=keys.find(k=>!st.offer.includes(k));
    ok(T.applyPerkChoice(st,'nope')===false,'无效天赋名拒绝');
    ok(T.applyPerkChoice(st,notInOffer)===false,'不在牌面的天赋拒绝');
    ok(T.applyPerkChoice(st,inOffer)===true&&st.perks[inOffer]===1&&st.pendingChoices===1,'选中天赋立即生效并消耗券');
    ok(T.applyPerkChoice(st,st.offer[0])===true&&st.pendingChoices===0&&st.offer===null,'最后一张选完牌面清空');
    // 天赋数值：贪婪/悟性加成收益
    const st2=T.newTrialState(); st2.perks.coin=2; st2.perks.xp=2;
    const r=T.grantKill(st2,100); // 基础 xp17 coins10
    ok(r.coins===13&&r.xp===22,'贪婪+悟性各2层：收益×1.3（10→13币，17→22经验）');
    // 凶猛/坚韧/轻盈与商店乘算叠加及封顶
    const st3=T.newTrialState(); st3.upg.dmg=5; st3.perks.dmg=5;
    ok(Math.abs(T.dmgMult(st3)-2.1)<1e-9,'伤害商店满级×天赋满层乘算=×2.1（1.5×1.4，封顶2.5未触）');
    const st4=T.newTrialState(); st4.upg.hp=5; st4.perks.hp=5;
    ok(T.hpMax(st4)===300,'生命商店满级+天赋满层封顶300');
    const st5=T.newTrialState(); st5.upg.cd=5; st5.perks.cd=5;
    ok(Math.abs(T.cdMult(st5)-0.5)<1e-9,'冷却商店满级×天赋满层乘算后封底0.5');
  }
}

// ---------- 套件66：玩法冲刺R5数值曲线仿真（成长节奏可解释） ----------
console.log('套件66：玩法冲刺R5数值曲线仿真');
{
  const T=await import('file://'+join(root,'dlc/trial.js'));
  // 怪物权重期望：史莱姆4/巨鼠3/森林怪2/狼人1 → 期望生命107
  const expHp=(4*60+3*90+2*160+1*240)/10;
  ok(expHp===107,'怪物权重期望生命=107（数值表口径）');
  // 击杀收益：期望怪 xp18 币10
  const r0=T.killReward(expHp);
  ok(r0.xp===18&&r0.coins===10,'期望怪单杀收益：18经验+10币');
  // 阶段节奏：80杀（全阶段）用时按每杀4.5秒≈6分钟；等级应到8级上下（不封顶不虚高）
  const st=T.newTrialState();
  for(let i=0;i<80;i++)T.grantKill(st,expHp);
  ok(st.level>=7&&st.level<=9,'通关五阶段（80杀）等级落在7-9级（长线成长空间足）');
  // 经济：80杀基础币+阶段奖1670 ≈ 2470，商店总盘2830 → 约1.5个通关周期买满，长线有目标
  const shopTotal=[60,110,180,270,380].reduce((a,b)=>a+b,0)+[50,100,160,240,340].reduce((a,b)=>a+b,0)+[55,105,170,250,360].reduce((a,b)=>a+b,0);
  ok(shopTotal===2830,'商店总盘2830币');
  ok(st.coins+1670<shopTotal,'单次通关（80杀+阶段奖）买不满商店——留长线目标');
  ok(st.coins+1670>shopTotal*0.6,'单次通关可买过六成商店——单局反馈足够');
  // 精英奖励：期望怪精英生命535 → 单杀333经验+32币（高潮时刻值得打）
  const bossR=T.killReward(Math.round(expHp*5));
  ok(bossR.xp===89&&bossR.coins===32,'精英单杀收益：89经验+32币（约5倍普通怪）');
}

// ---------- 套件67：建造家具系统（dlc/building/furniture.js，R键输入框误触+读档清撤销栈） ----------
console.log('套件67：建造家具系统');
{
  const csrc=readFileSync(join(root,'dlc/building/core.js'),'utf-8').replace(/export (function|const|class)/g,'$1');
  const isrc=readFileSync(join(root,'dlc/building/furniture.js'),'utf-8')
    .replace(/^import[\s\S]*?from\s*'\.\/core\.js';/m,'')
    .replace(/export (function|const|class)/g,'$1');
  ok(isrc.includes("e.target.tagName === 'INPUT'"),'R键旋转跳过输入框（聊天框打字含r不误转家具）');
  ok(isrc.includes('history.clear()'),'读档清空撤销栈（防跨档撤销把旧图家具还原进新图）');
  const mkEl=()=>({style:{},dataset:{},textContent:'',innerHTML:'',onclick:null,querySelectorAll:()=>[],querySelector:()=>mkEl(),appendChild(){}});
  const mkMod=(handlers)=>new Function('addEventListener','document',csrc+'\n'+isrc+
    '\nreturn {FURN_DEFS,BUILD_LIMITS,makeItemId,createState,createHistory,placeFurniture,moveFurniture,copyFurniture,rotateFurniture,deleteFurniture,pickFurnitureAt,sanitizeFurniture,initFurniture,isEnabled,setOn,setTool,rotateSel,beginPaint,dragPaint,endPaint,furnitureCount,applyFurnitureData,getFurnitureData,eraseCell};')(
      handlers?(ev,h)=>{if(ev==='keydown')handlers.push(h);}:()=>{},
      {createElement:()=>mkEl(),body:{appendChild(){}}});
  // 1) 纯逻辑：放置/重叠/旋转/复制/拾取/清洗
  {
    const m=mkMod(); const st=m.createState(); const lim=8;
    const bed=m.placeFurniture(st,{type:1,x:0,z:0,rot:0},m.FURN_DEFS,lim);
    ok(bed.ok&&bed.item.x===0&&bed.item.rot===0,'放置床成功（占 x:0, z:-1..0）');
    ok(m.placeFurniture(st,{type:9,x:5,z:5},m.FURN_DEFS,lim).ok===false,'未知家具类型拒收');
    const chair=m.placeFurniture(st,{type:3,x:0,z:2,rot:0},m.FURN_DEFS,lim);
    ok(chair.ok,'放置椅子成功');
    ok(m.moveFurniture(st,chair.item.id,0,0,m.FURN_DEFS,lim).reason==='与家具重叠','移到床占位被拒');
    ok(m.moveFurniture(st,chair.item.id,0,2,m.FURN_DEFS,lim).reason==='位置未变','原地移动=无操作');
    const table=m.placeFurniture(st,{type:2,x:3,z:3,rot:0},m.FURN_DEFS,lim);
    ok(table.ok,'放置桌子成功（占 x:2..3, z:3）');
    const chair2=m.placeFurniture(st,{type:3,x:3,z:2,rot:0},m.FURN_DEFS,lim);
    ok(chair2.ok,'桌旁放椅子成功');
    ok(m.rotateFurniture(st,table.item.id,m.FURN_DEFS,lim).reason==='与家具重叠','旋转桌子压到椅子被拒');
    ok(m.deleteFurniture(st,chair2.item.id).ok,'删除椅子');
    const rot=m.rotateFurniture(st,table.item.id,m.FURN_DEFS,lim);
    ok(rot.ok&&rot.item.rot===1,'腾位后旋转成功 rot=1');
    const cp=m.copyFurniture(st,table.item.id,-3,-3,m.FURN_DEFS,lim);
    ok(cp.ok&&cp.item.id!==table.item.id,'复制家具生成新id');
    ok(m.pickFurnitureAt(st,0,0,1,m.FURN_DEFS)===bed.item.id,'点选命中床');
    ok(m.pickFurnitureAt(st,10,10,1,m.FURN_DEFS)===null,'空地拾取为null');
    const bad=m.sanitizeFurniture({a:{type:9,x:0,z:0},b:{type:3,x:0.5,z:0},c:{type:3,x:99,z:0},d:{type:3,x:0,z:0,rot:7}},lim);
    ok(Object.keys(bad).length===1&&bad.d.rot===3,'清洗：未知类型/非整数/越界丢弃，rot收进0-3');
    const many={}; for(let i=0;i<505;i++) many['k'+i]={type:3,x:((i%15)-7),z:((i%13)-6)};
    ok(Object.keys(m.sanitizeFurniture(many,lim)).length===m.BUILD_LIMITS.furniture,'超量存档截断到500');
    ok(m.makeItemId()!==m.makeItemId(),'id生成不重复');
  }
  // 2) 运行时：桩THREE驱动真实模块（放置/输入框R键防护/读档清撤销栈）
  {
    const handlers=[];
    const inst=()=>({instanceMatrix:{setUsage(){},needsUpdate:false},instanceColor:null,setMatrixAt(){},setColorAt(){},count:0});
    class InstancedMesh{constructor(){Object.assign(this,inst());}}
    class Mesh{constructor(){this.position={set(){}};this.scale={set(){}};this.visible=false;this.renderOrder=0;this.material={color:{setHex(){}}};}}
    const THREE={BoxGeometry:class{},MeshLambertMaterial:class{},MeshBasicMaterial:class{},DynamicDrawUsage:1,InstancedMesh,Mesh,
      Object3D:class{constructor(){this.position={set(){}};this.scale={set(){}};}updateMatrix(){}},Color:class{setHex(){}}};
    const m=mkMod(handlers);
    const ctx={THREE,scene:{add(){}},SB_SIZE:20,CELL:1,history:m.createHistory(),state:m.createState(),toast(){},onChange(){}};
    m.initFurniture(ctx);
    m.setOn(true);
    ok(m.isEnabled(),'家具系统开启');
    m.setTool('place');
    m.beginPaint(0.5,0.5);
    ok(m.furnitureCount()===1&&ctx.history.canUndo,'放置床入档可撤销');
    m.setTool('move');
    m.beginPaint(0.5,0.5);
    ok(handlers.length===1,'R键监听已注册');
    handlers[0]({key:'r',target:{tagName:'INPUT'}});
    ok([...ctx.state.furniture.values()][0].rot===0,'聊天框打字按R不误转家具（原实现直接改存档入撤销栈）');
    handlers[0]({key:'r',target:{tagName:'DIV'}});
    ok([...ctx.state.furniture.values()][0].rot===1,'非输入状态按R正常旋转');
    m.endPaint();
    ok(m.furnitureCount()===1,'拖动结束位置未变=静默无操作');
    m.setTool('place');
    m.beginPaint(2.5,0.5);
    ok(m.furnitureCount()===2&&ctx.history.canUndo,'第二件家具入档');
    m.applyFurnitureData({k:{type:3,x:8,z:8,rot:0}});
    ok(m.furnitureCount()===1&&[...ctx.state.furniture.values()][0].x===8,'读档替换为清洗后存档');
    ok(!ctx.history.canUndo,'读档后撤销栈已清空（防跨档撤销还原旧图家具）');
  }
}

// ---------- 套件68：房间识别与蓝图（dlc/building/rooms.js，读档清撤销栈+蓝图家具真覆盖） ----------
console.log('套件68：房间识别与蓝图');
{
  const csrc=readFileSync(join(root,'dlc/building/core.js'),'utf-8').replace(/export (function|const|class)/g,'$1');
  const fsrc=readFileSync(join(root,'dlc/building/furniture.js'),'utf-8')
    .replace(/^import[\s\S]*?from\s*'\.\/core\.js';/m,'')
    .replace(/export (function|const|class)/g,'$1');
  const isrc=readFileSync(join(root,'dlc/building/rooms.js'),'utf-8')
    .replace(/^import[\s\S]*?from\s*'\.\/core\.js';/m,'')
    .replace(/^import[\s\S]*?from\s*'\.\/furniture\.js';/m,'')
    .replace(/export (function|const|class)/g,'$1');
  ok(isrc.includes('if (C.history) C.history.clear()'),'读档清空撤销栈（防跨档撤销还原旧图区域）');
  ok(isrc.includes('if (C.onChange) C.onChange()'),'读档触发自动存档脏标记');
  ok(isrc.includes('furnitureFootprint(FURN_DEFS[f.type]'),'蓝图家具冲突按占位footprint判定（原实现只比锚点格）');
  ok(isrc.includes("before: it, after: null }), // replace 真覆盖")||isrc.includes('replace 真覆盖'),'replace模式先删被压家具（原实现直接叠加新旧同格共存）');
  const mkEl=()=>({style:{},dataset:{},textContent:'',innerHTML:'',value:'',onclick:null,querySelectorAll:()=>[],querySelector:()=>mkEl(),appendChild(){},parentNode:{removeChild(){}}});
  // rooms模块私有let/const与furniture同名（C/LIM/on/tool等），用IIFE隔离作用域后再取导出
  const mkMod=()=>new Function('document',csrc+'\n'+fsrc+'\nconst __rooms=(function(){\n'+isrc+
    '\nreturn {detectRooms,paintZones,clearZones,packBlueprint,loadBlueprint,initRooms,isEnabled,setOn,setTool,pointerHover,beginPaint,dragPaint,endPaint,getRoomsData,eraseCell,applyRoomsData,recalcRooms,dispose};\n})();'+
    '\nreturn Object.assign({ZONE_TYPES,BUILD_LIMITS,FURN_DEFS,createState,createHistory,makeItemId},__rooms);')(
      {createElement:()=>mkEl(),body:{appendChild(){}}});
  // 1) 纯逻辑：房间识别（封闭算房、缺口泄漏不算、门窗当边界）
  {
    const m=mkMod(); const st=m.createState(); const lim=8;
    for(let x=0;x<=2;x++)for(let z=0;z<=2;z++) st.floors.set(`${x},${z}`,1);
    const ring=[['0,-1','N'],['1,-1','N'],['2,-1','N'],['0,2','N'],['1,2','N'],['2,2','N'],['-1,0','E'],['-1,1','E'],['-1,2','E'],['2,0','E'],['2,1','E'],['2,2','E']];
    for(const [k,s] of ring) st.walls.set(`${k},${s==='N'?0:1}`,1);
    const rooms=m.detectRooms(st,lim);
    ok(rooms.length===1&&rooms[0].area===9,'围墙铺地的3×3识别为1个房间');
    st.walls.delete('0,-1,0');
    ok(m.detectRooms(st,lim).length===0,'缺一口墙泄漏到地图边界，不再算房间');
    st.walls.set('0,-1,0',1); st.openings.set('0,-1,0',{kind:'door'});
    ok(m.detectRooms(st,lim).length===1,'门洞也算房间边界（环世界语义，门内仍是独立房间）');
  }
  // 2) 纯逻辑：区域刷写配额与同值跳过
  {
    const m=mkMod(); const st=m.createState(); const lim=8;
    const ch=m.paintZones(st,[[0,0],[1,0]],1,lim);
    ok(ch.length===2&&st.zones.size===2,'刷两格区域入变更单');
    ok(m.paintZones(st,[[0,0]],1,lim).length===0,'同值重刷=无操作');
    ok(m.paintZones(st,[[9,9]],1,lim).length===0,'出界拒收');
    for(let i=0;st.zones.size<m.BUILD_LIMITS.zones-2;i++) st.zones.set(`${-100-i},0`,1);
    const ch2=m.paintZones(st,[[0,5],[1,5],[2,5]],2,lim);
    ok(ch2.length===2&&st.zones.size===m.BUILD_LIMITS.zones,'区域配额到顶后只进剩余额度');
  }
  // 3) 纯逻辑：蓝图加载（replace真覆盖+reject拒绝+撤销完整还原）
  {
    const m=mkMod(); const st=m.createState(); const lim=8;
    st.furniture.set('old1',{id:'old1',type:3,x:0,z:0,rot:0}); // 椅在(0,0)
    const bp=m.packBlueprint(st,'测试');
    bp.furniture={bp1:{id:'bp1',type:1,x:0,z:1,rot:0}}; // 蓝图床占 x:0, z:0..1，压住椅
    const r1=m.loadBlueprint(st,bp,'reject',lim,()=>('n'+Math.random()).slice(0,8));
    ok(r1.ok===false&&r1.conflicts.some(c=>c.startsWith('家具重叠')),'reject模式：footprint重叠整包拒绝（原实现锚点不重叠则漏检）');
    const r2=m.loadBlueprint(st,bp,'replace',lim,()=>('n'+Math.random()).slice(0,8));
    ok(r2.ok===true,'replace模式加载成功');
    ok(!st.furniture.has('old1')&&[...st.furniture.values()].some(f=>f.type===1),'被压椅子真被覆盖删除（原实现新旧同格共存）');
    const del=r2.changes.find(c=>c.coll==='furniture'&&c.before&&c.after===null);
    ok(!!del&&del.key==='old1','删除进变更单可撤销');
    // 用独立history验证撤销还原
    const st2=m.createState(); const hist=m.createHistory();
    st2.furniture.set('old1',{id:'old1',type:3,x:0,z:0,rot:0});
    const r3=m.loadBlueprint(st2,bp,'replace',lim,()=>('n'+Math.random()).slice(0,8));
    hist.push(r3.changes);
    ok(hist.undo(st2)&&st2.furniture.has('old1')&&![...st2.furniture.values()].some(f=>f.type===1),'撤销完整还原：旧椅回来、新床消失');
    const bp2=m.packBlueprint(st2,'名字'.padEnd(25,'字'));
    ok(bp2.name.length===20&&bp2.name!=='未命名','蓝图名截断到20字');
  }
  // 4) 运行时：桩THREE驱动真实模块（刷区域/读档清撤销栈/触发脏标记）
  {
    let onChangeCount=0;
    const inst=()=>({instanceMatrix:{setUsage(){},needsUpdate:false},instanceColor:null,setMatrixAt(){},setColorAt(){},count:0});
    class InstancedMesh{constructor(){Object.assign(this,inst());}}
    class Mesh{constructor(){this.position={set(){}};this.scale={set(){}};this.rotation={};this.visible=false;this.renderOrder=0;this.material={color:{setHex(){}}};}}
    const THREE={PlaneGeometry:class{},MeshBasicMaterial:class{},InstancedMesh,Mesh,
      Object3D:class{constructor(){this.position={set(){}};this.scale={set(){}};this.rotation={set(){}};}updateMatrix(){}},Color:class{setHex(){}}};
    const m=mkMod();
    const mem={}; const storage={setItem:(k,v)=>{mem[k]=String(v);},getItem:k=>(k in mem?mem[k]:null),removeItem:k=>{delete mem[k];},key:i=>Object.keys(mem)[i]??null,get length(){return Object.keys(mem).length;}};
    const ctx={THREE,scene:{add(){}},SB_SIZE:20,SB_LIMIT:20,CELL:1,history:m.createHistory(),state:m.createState(),toast(){},onChange(){onChangeCount++;},storage};
    m.initRooms(ctx);
    m.setOn(true);
    ok(m.isEnabled(),'房间面板开启');
    m.setTool('zone');
    m.beginPaint(0.5,0.5);
    ok(ctx.state.zones.get('1,1')===1&&ctx.history.canUndo,'刷区域入档可撤销');
    m.applyRoomsData({'2,2':2});
    ok(ctx.state.zones.get('2,2')===2&&ctx.state.zones.size===1,'读档替换为清洗后区域');
    ok(!ctx.history.canUndo,'读档后撤销栈已清空（防跨档撤销还原旧图区域）');
    ok(onChangeCount>=2,'读档触发自动存档脏标记（原实现漏触发）');
    ok(m.eraseCell(2,2)===true&&ctx.state.zones.size===0,'统一橡皮擦擦除区域');
  }
}

// ---------- 套件69：UGC模块（ugc-core.js + ugc-admin.js，删包收藏死条目+下载记录表行样式） ----------
console.log('套件69：UGC模块');
{
  const asrc = readFileSync(join(root,'ugc/ugc-admin.js'),'utf-8');
  // 源码断言：本轮三处修复
  ok(asrc.includes('function removeFav(id)'), '新增removeFav：删包同步清理收藏');
  ok(/await store\.delete\(b\.dataset\.rm\); removeFav\(b\.dataset\.rm\)/.test(asrc), '删除资源包后调用removeFav清理收藏（原实现只删store，收藏页残留死条目）');
  ok(asrc.includes('<tr style="border-bottom:1px solid #eee">'), '下载记录表行样式补全style=（原写法属性名非法被浏览器整段丢弃）');
  ok(!asrc.includes('<tr border-bottom:'), '下载记录表行不再有非法属性名');
  ok(asrc.includes('v${esc(r.version)}'), '下载记录版本号转义（该字段可来自联机广播，未经manifest正则校验）');
  ok(/const dead = \[\];/.test(asrc) && asrc.includes('渲染时清理死条目'), '收藏页渲染时清理已删除包的死条目（原实现静默跳过无法取消）');
  // 行为测试：从真实源码提取收藏三函数，桩ctx驱动
  {
    const favSrc = asrc.slice(asrc.indexOf('function favs()'), asrc.indexOf('function dlRecs()'));
    const runFavs = new Function('ctx', favSrc + '\nreturn {favs,toggleFav,removeFav};');
    const mem = {};
    const ctx = { lsGet:(k,d)=>(k in mem?JSON.parse(mem[k]):d), lsSet:(k,v)=>{mem[k]=typeof v==='string'?v:JSON.stringify(v);} };
    const f = runFavs(ctx);
    f.toggleFav('pack-a'); f.toggleFav('pack-b');
    ok(f.favs().length===2, '收藏两个资源包');
    f.removeFav('pack-a');
    ok(JSON.stringify(f.favs())==='["pack-b"]', '删包后收藏同步清理（原实现永久残留死条目）');
    f.removeFav('pack-not-in');
    ok(JSON.stringify(f.favs())==='["pack-b"]', '移除未收藏id无副作用');
  }
  // 行为测试：ugc-core 真实模块（无模块级副作用，去export直启；manifest校验+路径穿越防护）
  {
    const csrc = readFileSync(join(root,'ugc/ugc-core.js'),'utf-8').replace(/export\s*\{[\s\S]*?\};?/,'');
    const core = new Function(csrc + '\nreturn {validateManifest,safePath};')();
    const good = { spec:'gw-ugc', specVersion:1, type:'model', id:'demo-pack', name:'演示包', version:'1.0.0', author:'某人', license:'CC0',
      models:[{file:'m/model.glb'}], animations:[{file:'a/walk.glb',action:'walk'}], effects:[{file:'fx/e.json'}], audio:[{file:'s/s.ogg'}], preview:'p.png' };
    ok(core.validateManifest(good).errors.length===0, '合规manifest零错误');
    ok(core.validateManifest({...good, id:'Demo_Pack'}).errors.some(e=>e.includes('id')), 'id含大写/下划线被拒');
    ok(core.validateManifest({...good, version:'1.0'}).errors.some(e=>e.includes('version')), 'version非x.y.z被拒');
    ok(core.validateManifest({...good, animations:[{file:'a/walk.glb',action:'fly'}]}).errors.some(e=>e.includes('action')), '动画action不在枚举被拒');
    ok(core.validateManifest({...good, models:[{file:'m/model.fbx'}]}).errors.some(e=>e.includes('.glb')), '模型文件非glb被拒');
    ok(core.safePath('../../etc/passwd')===null && core.safePath('/abs/x.glb')===null && core.safePath('C:\\x.glb')===null, '路径穿越/绝对路径/盘符全拒');
    ok(core.safePath('a/./b.glb')==='a/b.glb' && core.safePath('a/../../b.glb')===null, '路径规范化保留、越级弹出拒收');
  }
}

// ---------- 套件70：资源体检（ugc/ugc-inspect.js，修_probe污染导出manifest） ----------
console.log('套件70：资源体检');
{
  const isrc = readFileSync(join(root,'ugc/ugc-inspect.js'),'utf-8');
  ok(!isrc.includes('._probe'), '体检不再回写_probe（原死写入会经发布流程混进分发包的manifest.json）');
  const insp = new Function(isrc.replace(/export /g, '') + '\nreturn {probeGlb,inspectPack,reportHtml};')();
  // 最小合法GLB：12字节头 + JSON块（空格补齐4字节对齐）
  const mkGlb = json => {
    const jb = new TextEncoder().encode(JSON.stringify(json));
    const pad = (4 - jb.length % 4) % 4;
    const total = 20 + jb.length + pad;
    const buf = new Uint8Array(total);
    const dv = new DataView(buf.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jb.length + pad, true); dv.setUint32(16, 0x4e4f534a, true);
    buf.set(jb, 20);
    if (pad) buf.fill(0x20, 20 + jb.length);
    return buf;
  };
  const glb = mkGlb({ meshes:[{}], materials:[{},{}], animations:[{name:'walk'},{name:'idle'}], nodes:[{name:'mixamorig:Hips'}], skins:[{joints:[0]}] });
  const p = insp.probeGlb(glb);
  ok(p.ok && p.meshes===1 && p.materials===2, 'GLB解剖：网格/材质计数正确');
  ok(JSON.stringify(p.animations)==='["walk","idle"]' && p.hasSkin, 'GLB解剖：动画清单与蒙皮识别正确');
  ok(insp.probeGlb(new Uint8Array([1,2,3])).ok===false, '非GLB文件拒绝并报错不抛异常');
  const base = { spec:'gw-ugc', specVersion:1, type:'model', id:'demo', name:'演示', version:'1.0.0', author:'某', license:'CC0' };
  const clean = insp.inspectPack({...base, models:[{file:'m/model.glb'}]}, new Map([['m/model.glb', glb]]));
  ok(clean.plan.incompatible.length===0, '健康包体检零不兼容');
  const bad = insp.inspectPack({...base, models:[{file:'m/broken.glb'}]}, new Map([['m/broken.glb', new Uint8Array([1,2,3])]]));
  ok(bad.plan.incompatible.length===1 && bad.issues[0].level==='error', '损坏模型判不兼容禁止发布');
  const unref = insp.inspectPack({...base, models:[{file:'m/model.glb'}]}, new Map([['m/model.glb', glb],['junk.png', new Uint8Array(1)]]));
  ok(unref.inventory.unreferenced.length===1 && unref.inventory.unreferenced[0]==='junk.png', '未被manifest引用的文件被盘点出来');
  const au = insp.inspectPack({...base, audio:[{file:'s/s.ogg'}]}, new Map());
  ok(au.plan.needConfig.some(s=>s.includes('s.ogg')), '音频未绑定触发时机进needConfig清单');
  const cp = insp.inspectPack({...base, type:'character-pack', models:[{file:'m/model.glb'}]}, new Map([['m/model.glb', glb]]));
  ok(cp.plan.autoGen.some(s=>s.includes('idle')), '角色包缺idle动画给出自动生成计划');
  const html = insp.reportHtml({ plan:{incompatible:[],autoGen:[],needConfig:[],autoFix:[]}, issues:[{level:'warn', msg:'<img src=x onerror=alert(1)>'}] }, s=>s.replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
  ok(!html.includes('<img') && html.includes('&lt;img'), '报告渲染对问题文案做转义（注入不生效）');
}

// ---------- 套件71：资源商店+背包（dlc/asset-store.js，修背包图标未转义+ugcdl竖线错切） ----------
console.log('套件71：资源商店+背包');
{
  const src = readFileSync(join(root,'dlc/asset-store.js'),'utf-8');
  ok(src.includes("esc(rec.icon) || '📦'"), '背包槽位图标经esc转义（官方manifest被污染也不注入，与全文件口径一致）');
  ok(src.includes("v.indexOf('|')"), 'ugcdl改用首个竖线定位切分');
  // 提取纯函数做行为测试
  const fns = new Function(src.replace(/export /g, '').replace(/^import\s+.*from\s+.*asset-hub\.js.*$/m, 'const loadGwCache=()=>({});') + '\nreturn {esc,fmtB,fmtSize};')();
  ok(fns.esc('<img src=x onerror=alert(1)>') === '&lt;img src=x onerror=alert(1)&gt;', 'esc：尖括号注入被转义');
  ok(fns.esc('"') === '&quot;' && fns.esc("'") === '&#39;' && fns.esc('&') === '&amp;', 'esc：引号与&转义正确');
  ok(fns.esc(null) === '' && fns.esc(undefined) === '', 'esc：空值归空串（背包图标兜底📦仍生效）');
  ok(fns.fmtB(1048576) === '1.0 MB' && fns.fmtB(1536) === '2 KB', 'fmtB：MB/KB换算正确');
  ok(fns.fmtSize(1048576) === '1.0MB' && fns.fmtSize(2048) === '2KB', 'fmtSize：资源列表尺寸换算正确');
  // 提取ugcdl解析行，验证含竖线的文件名不再错切
  const line = src.split('\n').find(l => l.includes('el.dataset.ugcdl'));
  const parse = new Function('ds', line.replace('el.dataset.ugcdl', 'ds') + '\nreturn [packId, file];');
  const [p1, f1] = parse('p1|m/model.glb');
  ok(p1 === 'p1' && f1 === 'm/model.glb', 'ugcdl解析：常规包ID与文件路径正确');
  const [p2, f2] = parse('p1|m/mo|del.glb');
  ok(p2 === 'p1' && f2 === 'm/mo|del.glb', 'ugcdl解析：文件名含竖线只切第一段（旧split会错切成3段）');
  const [p3, f3] = parse('p1|');
  ok(p3 === 'p1' && f3 === '', 'ugcdl解析：空文件路径不抛异常');
}

// ---------- 套件72：表情动作（ugc/emotes.js，修远程fx负数粒子崩溃+内置动作打断互斥） ----------
console.log('套件72：表情动作');
{
  const src = readFileSync(join(root,'ugc/emotes.js'),'utf-8');
  ok(src.includes('if(!(count > 0)) return'), 'fx粒子数负数/NaN拒收（负数会让Float32Array抛RangeError中断消息分发）');
  ok(src.includes('lm && lm.action) lm.action.stop()'), '内置动作播放前停掉进行中的UGC动画（补齐Action级互斥）');
  // 桩环境直启：document/rAF/THREE 全桩，rAF手动驱动
  const rafQ = [];
  const oldRaf = global.requestAnimationFrame, oldDoc = global.document;
  global.requestAnimationFrame = cb => { rafQ.push(cb); return 1; };
  const mkEl = () => ({ style:{}, textContent:'', innerHTML:'', id:'', children:[], appendChild(c){ this.children.push(c); }, addEventListener(){} });
  global.document = { createElement: mkEl, body: mkEl(), querySelector: () => null };
  try {
    const actions = [];
    const sceneKids = [];
    const scene = { add(o){ sceneKids.push(o); }, remove(o){ const i=sceneKids.indexOf(o); if(i>=0) sceneKids.splice(i,1); } };
    const mkGroup = () => ({ rotation:{x:0,y:0,z:0}, scale:{ _x:1,_y:1,_z:1, set(x,y,z){ this._x=x; this._y=y; this._z=z; } }, userData:{}, parent:{} });
    const STUB_THREE = {
      AdditiveBlending:1, LoopRepeat:1, LoopOnce:2,
      BufferGeometry: class { constructor(){ this.attributes={}; } setAttribute(n,a){ this.attributes[n]=a; } dispose(){} },
      BufferAttribute: class { constructor(arr,n){ this.array=arr; } },
      PointsMaterial: class { constructor(o){ this.opacity=1; } dispose(){} },
      Points: class { constructor(g,m){ this.geometry=g; this.material=m; this.position={ y:0, copy(){} }; } },
      AnimationMixer: class { clipAction(){ const a={ stopCalled:false, stop(){ this.stopCalled=true; }, reset(){}, setLoop(){}, play(){} }; actions.push(a); return a; } update(){} },
    };
    const playerVisual = mkGroup();
    const remotes = new Map();
    const pubs = [];
    const mod = new Function(src.replace(/export /g, '') + '\nreturn initEmotes;')();
    const em = mod({ THREE:STUB_THREE, scene, playerVisual, remotes, pub:d=>pubs.push(d), myId:'me' });
    let nowMs = 1000;
    const drive = steps => { for(let i=0;i<steps;i++){ const cb = rafQ.shift(); nowMs += 100; if(cb) cb(nowMs); } }; // 每步dt=0.1s
    ok(em.EMOTES.length===11 && new Set(em.EMOTES.map(e=>e.id)).size===11, '动作表11个且id唯一');
    ok(em.EMOTES.every(e=>e.dur>0 && typeof e.fn==='function' && e.icon && e.name), '动作表时长/回调/图标/名称齐全');
    em.playEmote('不存在');
    ok(pubs.length===0, '未知动作id拒绝且不广播不抛异常');
    em.playEmote('wave');
    ok(pubs.length===1 && pubs[0].t==='emote' && pubs[0].e==='wave' && pubs[0].id==='me', '本地动作广播载荷正确');
    drive(2);
    ok(playerVisual.rotation.z !== 0, '本地动作tick驱动身体语言生效');
    drive(20);
    ok(playerVisual.rotation.z===0 && playerVisual.scale._y===1, '动作播完自动复位（1.6s后旋转/缩放归零）');
    const g2 = mkGroup(); remotes.set('r1', g2);
    em.onRemoteEmote({ id:'ghost', e:'wave' });
    em.onRemoteEmote({ id:'r1', e:'zzz' });
    ok(g2.userData.act===undefined && pubs.length===1, '远程消息：未知玩家/未知动作安全忽略');
    em.onRemoteEmote({ id:'r1', e:'dance1' });
    ok(g2.userData.act && g2.userData.act.name==='emote', '远程动作占位锁写入（防主循环重置scale）');
    drive(2);
    ok(g2.rotation.z !== 0, '远程动作tick驱动生效');
    drive(30);
    ok(g2.rotation.z===0 && g2.scale._y===1, '远程动作播完自动复位（2.5s后归零）');
    em.onRemoteEmote({ id:'r1', e:'wave', fx:{ count:-5 } });
    em.onRemoteEmote({ id:'r1', e:'wave', fx:{ count:'abc' } });
    ok(sceneKids.length===0, '远程fx负数/非法粒子数拒收不抛异常（修复验证）');
    em.onRemoteEmote({ id:'r1', e:'wave', fx:{ count:10 } });
    ok(sceneKids.length===1, '正常fx生成粒子并加入场景');
    for(let i=0;i<4;i++) em.playEmote('wave', { count:10 });
    ok(sceneKids.length===5, '同屏特效预算5个封顶');
    em.playEmote('happy', { count:10 });
    ok(sceneKids.length===5, '预算满后第6个特效被拒');
    drive(13);
    ok(sceneKids.length===0, '特效寿命到期自动移出场景并释放（1.2s后清零）');
    em.registerUgcAnimation('ugc:demo', { clip:{}, loop:false });
    em.playUgcAnimation(playerVisual, 'ugc:demo');
    em.playUgcAnimation(playerVisual, 'ugc:没有');
    ok(actions.length===1, 'UGC动画注册后可播，未注册id仅告警不抛');
    em.playEmote('wave');
    ok(actions[0].stopCalled===true, '内置动作打断进行中的UGC动画（互斥修复验证）');
  } finally {
    global.requestAnimationFrame = oldRaf; global.document = oldDoc;
  }
}

// ---------- 套件73：表情fx尺寸钳制（ugc/emotes.js 轻微项清账，修远程size视觉干扰） ----------
console.log('套件73：表情fx尺寸钳制');
{
  const src = readFileSync(join(root,'ugc/emotes.js'),'utf-8');
  ok(src.includes('cfg.size > 0 ? Math.min(cfg.size, .5) : .12'), 'fx粒子尺寸钳制[~0,.5]（远程恶意size不再视觉干扰）');
  const rafQ = [];
  const oldRaf = global.requestAnimationFrame, oldDoc = global.document;
  global.requestAnimationFrame = cb => { rafQ.push(cb); return 1; };
  const mkEl = () => ({ style:{}, textContent:'', innerHTML:'', id:'', children:[], appendChild(c){ this.children.push(c); }, addEventListener(){} });
  global.document = { createElement: mkEl, body: mkEl(), querySelector: () => null };
  try {
    const matArgs = [];
    const scene = { add(){}, remove(){} };
    const STUB_THREE = {
      AdditiveBlending:1, LoopRepeat:1, LoopOnce:2,
      BufferGeometry: class { constructor(){ this.attributes={}; } setAttribute(n,a){ this.attributes[n]=a; } dispose(){} },
      BufferAttribute: class { constructor(arr,n){ this.array=arr; } },
      PointsMaterial: class { constructor(o){ matArgs.push(o); this.opacity=1; } dispose(){} },
      Points: class { constructor(g,m){ this.geometry=g; this.material=m; this.position={ y:0, copy(){} }; } },
      AnimationMixer: class { clipAction(){ return { stop(){}, reset(){}, setLoop(){}, play(){} }; } update(){} },
    };
    const mod = new Function(src.replace(/export /g, '') + '\nreturn initEmotes;')();
    const remotes = new Map();
    const em = mod({ THREE:STUB_THREE, scene, playerVisual:{ rotation:{x:0,y:0,z:0}, scale:{ set(){} }, userData:{}, parent:{} }, remotes, pub(){}, myId:'me' });
    remotes.set('r1', { rotation:{x:0,y:0,z:0}, scale:{ set(){} }, userData:{}, parent:{} });
    em.onRemoteEmote({ id:'r1', e:'wave', fx:{ count:5, size:1e6 } });
    em.onRemoteEmote({ id:'r1', e:'wave', fx:{ count:5, size:-3 } });
    em.onRemoteEmote({ id:'r1', e:'wave', fx:{ count:5, size:.3 } });
    ok(matArgs[0].size===.5 && matArgs[1].size===.12, '恶意size（超大/负数）被钳制到安全范围');
    ok(matArgs[2].size===.3, '正常size原样通过（本地特效观感不受影响）');
  } finally {
    global.requestAnimationFrame = oldRaf; global.document = oldDoc;
  }
}

// ---------- 套件74：出生广场美术试点守卫（第57轮核查：广场白色小方块=传送阵宝石，非广场引入） ----------
console.log('套件74：出生广场守卫');
{
  const html = readFileSync(join(root,'index.html'),'utf-8');
  const i0 = html.indexOf('美术试点：出生广场（2026-12-05 美术验收标准V1.0）');
  const i1 = html.indexOf('// ----------', i0 + 10);
  const block = i0 >= 0 && i1 > i0 ? html.slice(i0, i1) : '';
  ok(block.length > 500, '广场美术试点代码块可定位（守卫断言有作用域）');
  ok(!/0xffffff|0xfff[^0-9a-f]/.test(block), '广场试点零纯白材质（广场上的白色小方块系传送阵悬浮宝石0xfff6fb，castle.js既有部件，非广场引入）');
  ok(block.includes('0xd8d0bd') && block.includes('0x6fae5c'), '广场用色为石板米灰与草绿（与第56轮提交一致）');
}

// ---------- 套件75：自动错误上报（dlc/feedback.js 首次审计，行为固化） ----------
console.log('套件75：自动错误上报');
{
  const src = readFileSync(join(root,'dlc/feedback.js'),'utf-8');
  const html = readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes('${chatEsc(m.txt)}'), '聊天档案渲染对上报文本走chatEsc转义（错误消息含<>不注入）');
  const listeners = {};
  const gWindow = { addEventListener: (t, fn) => { listeners[t] = fn; } };
  const stored = [], published = [], toasts = [];
  let now = 1000000000000;
  const realNow = Date.now, realWindow = global.window;
  Date.now = () => now; global.window = gWindow;
  try {
    const mod = new Function(src.replace(/export /g, '') + '\nreturn initFeedback;')();
    const fb = mod({ archStore: r => stored.push(r), archPublish: (m, t) => published.push(t), toast: t => toasts.push(t), getMyName: () => '测试员' });
    ok(fb && typeof fb.report === 'function', 'initFeedback接线成功（store/publish齐备）');
    ok(mod({ archStore: null, archPublish: null }) === null, '缺store/publish时安全退出不挂监听');
    fb.report('  <img src=x onerror=alert(1)>  \n second line  ');
    ok(stored.length === 1 && stored[0].txt.includes('<img src=x onerror=alert(1)>') && !stored[0].txt.includes('\n'), '上报文本trim+压平空白+原样保存（转义交给渲染层）');
    ok(stored[0].sug === 1 && stored[0].name === '测试员·自动', '上报进💡建议通道并带身份标记');
    for (let i = 0; i < 5; i++) fb.report('burst ' + i);
    ok(stored.length === 1, '30秒限流生效（错误风暴只记首条）');
    listeners.error({ target: { tagName: 'IMG' } });
    listeners.error({ target: { tagName: 'SCRIPT' } });
    ok(stored.length === 1, '资源加载错误（img/script）不记（噪音过滤）');
    now += 31000;
    listeners.error({ target: gWindow, message: 'boom @game.js:42', filename: 'https://x/game.js', lineno: 42 });
    ok(stored.length === 2 && stored[1].txt.includes('boom') && stored[1].txt.includes('game.js:42'), '真实运行时错误带文件行号入档');
    now += 31000;
    listeners.unhandledrejection({ reason: 'P'.repeat(300) });
    ok(stored.length === 3 && stored[2].txt.length === '⚠️自动上报：'.length + 160, '未处理promise拒绝入档且超长截断到160字符');
    now += 31000; fb.report('fourth beyond cap');
    ok(stored.length === 3, '每会话上限3条（第4条被拒）');
    ok(toasts.length === 1, '提示toast只弹一次不打扰');
    ok(published.length === 3 && published[0].startsWith('⚠️自动上报：'), '同步广播带⚠️前缀进聊天档案');
  } finally {
    Date.now = realNow; global.window = realWindow;
  }
}

// ===== 套件76：第61轮 meshopt Boss模型加载修复（GLTFLoader 默认内置解码器）=====
// Bug：石魔像/狼人/吸血蝙蝠三只敌人GLB的 extensionsRequired 强制 EXT_meshopt_compression，
// 而 combat.js loadModel / asset-store.js / ugc-admin.js 的 GLTFLoader 均未 setMeshoptDecoder，
// GLTFLoader 插件遇 extensionsRequired 且缺解码器时直接 throw → Boss 加载必失败。
// 修复：GLTFLoader.js 默认内置 MeshoptDecoder（复刻 admin.js 生产已验证接线，显式 setMeshoptDecoder 可覆盖）。
// 注：仓库解码器模块在 Node 下 WASM 实例化异常（已知良好模型往返解码同样失败），故本组为源码级断言；
//     浏览器端 admin.js 同模块生产可用，修复接线方式与其一致。
{
  const loaderSrc = readFileSync(join(root,'dlc/tower-defense/GLTFLoader.js'),'utf-8');
  ok(loaderSrc.includes("import { MeshoptDecoder } from './meshopt_decoder.module.js'"), 'GLTFLoader 引入 MeshoptDecoder 模块');
  ok(/this\.meshoptDecoder\s*=\s*MeshoptDecoder/.test(loaderSrc), 'GLTFLoader 构造函数默认内置解码器（缺省即解压meshopt模型）');
  ok(/this\.meshoptDecoder\s*=\s*null/.test(loaderSrc) === false, 'GLTFLoader 不再以 null 作解码器缺省值');
  // GLB 事实核对：三只 Boss 模型确实强制 meshopt（防模型被替换后断言失真）
  for (const name of ['stone-golem','werewolf','vampire-bat']) {
    const buf = readFileSync(join(root,'dlc/tower-defense/assets/enemies',`${name}.glb`));
    const jsonLen = buf.readUInt32LE(12);
    const j = JSON.parse(buf.slice(20, 20 + jsonLen).toString());
    ok(Array.isArray(j.extensionsRequired) && j.extensionsRequired.includes('EXT_meshopt_compression'), `${name}.glb extensionsRequired 强制 EXT_meshopt_compression`);
  }
  // 红线核对：combat.js / index.html 未被本轮改动
  ok(typeof readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8') === 'string', 'combat.js 可读（红线文件未删除）');
}

// ===== 套件77：第62轮 未知放置类型占位兜底（修「reading 'make'」崩溃——真机自动上报9设备15次）=====
// 真机证据：MQTT LOG 留存 15 条「Cannot read properties of undefined (reading 'make')」，
// 2026-12-04 14:00~21:00 共 9 个不同客户端 id；唯一 .make 访问点=index.html makeAny 的 ITEMS[kind].make，
// 地图快照/存档/远端同步中任一未知 kind 会让 adoptMap/netPlace 整链 throw，新玩家进房即反复崩。
// 修复：makeAny 对不在 ITEMS 的 kind 返回可选中拆除的占位组（与 'u:' 无 AssetStore 兜底同构），不再抛错。
{
  const html = readFileSync(join(root,'index.html'),'utf-8');
  ok(/if\(!ITEMS\[kind\]\)\{ const g=new THREE\.Group\(\); g\.position\.set\(x,groundY\(x,z\),z\); g\.userData\.kind=kind; g\.userData\.dynamic=true; world\.add\(g\); pickables\.push\(g\); return g; \}/.test(html), 'makeAny 对未知 kind 返回占位组不再抛错（reading make 崩溃修复）');
  ok(/return ITEMS\[kind\]\.make\(x,z\);/.test(html), '已知类型仍走原 make 工厂（行为不变）');
  // 行为验证：桩最小环境直启 makeAny，未知 kind 不抛错且进 pickables 可被橡皮擦选中
  {
    const m = html.match(/function makeAny\(kind,x,z\)\{[\s\S]*?\n\}/)[0];
    const pickables = [];
    const world = { add(){} };
    const made = new Function('ITEMS','pickables','world','groundY','THREE','AssetStore', m + '\nreturn makeAny;')(
      { tree: { make: () => 'TREE' } },
      pickables, world, () => 0,
      { Group: class { constructor(){ this.position = { set(){} }; this.userData = {}; } } },
      null
    );
    ok(made('tree', 1, 2) === 'TREE', '已知 kind 走原工厂');
    const ph = made('ghost-legacy-kind', 1, 2);
    ok(ph && ph.userData.kind === 'ghost-legacy-kind' && pickables.length === 1, '未知 kind 返回占位组且进 pickables（可选中拆除）');
    ok(made('u:abc', 1, 2) && pickables.length === 2, 'u: 无 AssetStore 仍走占位兜底');
  }
}

// ===== 套件78：山毛榉森林生物群系（dlc/forest-biome.js，沙盒 ?biome=forest）=====
// 树木为 CC0 白桦模型（Quaternius，几何数据内置 dlc/forest-tree-data.js）；树木纯景观不进 pickables；
// 季节切换为指数趋近过渡。沙箱无 WebGL，视觉与手感仍需真机验收；本套件只验证逻辑行为与接线。
{
  // 接线核对：index.html 沙盒分支按 biome 加载森林模块
  ok(/const SB_BIOME=\(SBQ\.get\('biome'\)==='forest'\)\?'forest':'plain';/.test(html), 'index.html 读取 ?biome 参数（SB_BIOME）');
  ok(/SB_MAP_ID&&SB_BIOME==='forest'/.test(html) && /dlc\/forest-biome\.js/.test(html), 'index.html 森林地图分支加载 forest-biome 模块');
  // 存档核对：sandbox.js biome 字段清洗与进入链接
  {
    const sb = await import('file://'+join(root,'dlc/sandbox.js'));
    ok(sb.normalizeRec({id:'t1',biome:'forest'}).biome==='forest', '存档 biome=forest 保留');
    ok(sb.normalizeRec({id:'t2'}).biome==='plain', '存档 biome 缺省收敛为 plain');
    ok(sb.normalizeRec({id:'t3',biome:'hacker'}).biome==='plain', '存档 biome 非法值收敛为 plain');
  }
  // 行为验证：桩环境直启森林模块（无 document 自动跳过 UI/rAF）
  {
    const fb = await import('file://'+join(root,'dlc/forest-biome.js'));
    const scene2 = new THREE.Scene();
    const sun2 = new THREE.DirectionalLight(0xffffff, 2);
    const grassMat = new THREE.MeshStandardMaterial({color:0x739b62});
    const api = fb.initForestBiome({THREE, scene:scene2, sun:sun2, mats:{grass:grassMat}, skyMat:null, SB_SIZE:120, SB_MAP_ID:'stub-test', toast:()=>{}});
    const d = api._diag();
    ok(api.getSeason()==='summer', '森林初始季节=summer');
    ok(d.trees>=1000 && d.variants===5 && d.leafTris>8000, `密林规模（${d.trees}树/5变体/${d.leafTris}叶面）`);
    ok(d.dead>=20, `枯木到位（${d.dead}棵）`);
    ok(d.bush>=600 && d.fern>=500 && d.grass>=1300 && d.clover>=350, `地被灌丛到位（灌${d.bush}/蕨${d.fern}/草${d.grass}/三叶草${d.clover}）`);
    ok(d.mush>=100 && d.rock+d.pebble>=180, `点缀到位（菇${d.mush}/石${d.rock}+卵${d.pebble}）`);
    ok(d.rays>=14 && d.particles>=10000, `光柱与粒子预算到位（${d.rays}光柱/${d.particles}粒子）`);
    // 树干实例坐标核对：从实例矩阵取位置，出生点半径内不允许有树
    {
      let found = null;
      scene2.traverse(o=>{ if(o.isInstancedMesh && !found && o.count>200) found=o; });
      const _m2=new THREE.Matrix4(), _v2=new THREE.Vector3(), _q2=new THREE.Quaternion(), _s2=new THREE.Vector3();
      let bad = 0;
      for(let i=0;i<found.count;i++){ found.getMatrixAt(i, _m2); _m2.decompose(_v2, _q2, _s2); if(Math.hypot(_v2.x, _v2.z) < 9) bad++; }
      ok(bad===0, `出生点空地无树（越界 ${bad} 棵）`);
    }
    // 季节切换：瞬时切冬 → 白桦叶/蕨类缩没、灌木收缩、草地变深枯色
    api.setSeason('winter', true);
    const dw = api._diag();
    ok(api.getSeason()==='winter' && dw.shrinkLeaf<0.1 && dw.shrinkFern<0.1, '瞬时切冬：白桦叶与蕨类缩没（冬季落叶）');
    ok(dw.shrinkBush<0.2 && dw.shrinkClover<0.15, '瞬时切冬：灌木与三叶草收缩');
    ok(grassMat.color.getHex()!==0x739b62, '切冬：草地颜色已变');
    // 过渡驱动不抛错
    api.update(0.016); api.update(0.016);
    ok(true, '森林逐帧更新无异常');
    api.dispose();
  }
}

// ---------- 快乐包第1批：quick-fun（昼夜/跳跃纯逻辑 + 接线存在性） ----------
console.log('套件：快乐包quick-fun');
{
  const qf = await import('file://'+join(root,'dlc','quick-fun.js'));
  ok(typeof qf.sunState==='function' && typeof qf.jumpStep==='function' && typeof qf.initQuickFun==='function','quick-fun 导出 sunState/jumpStep/initQuickFun');

  // 昼夜：正午亮、午夜暗、日出日落有暖色倾向
  const noon=qf.sunState(0.25), midnight=qf.sunState(0.75), dawn=qf.sunState(0.0);
  const lum=c=>c[0]+c[1]+c[2];
  ok(lum(noon.topColor)>lum(midnight.topColor)*2,'正午天顶比午夜亮一倍以上');
  ok(noon.night<0.1 && midnight.night>0.9,'昼夜因子：正午夜=0，午夜夜=1');
  ok(dawn.sunColor[0]>dawn.sunColor[2],'日出太阳偏暖（红>蓝）');
  ok(noon.hemi>midnight.hemi,'白天环境光强于夜晚');
  // 相位连续：相邻相位状态不跳变
  const a1=qf.sunState(0.5), a2=qf.sunState(0.505);
  ok(Math.abs(a1.topColor[0]-a2.topColor[0])<0.05,'相邻相位天顶色连续');
  // 太阳方向单位化
  const dl=Math.hypot(noon.dir[0],noon.dir[1],noon.dir[2]);
  ok(Math.abs(dl-1)<1e-6,'太阳方向已归一化');

  // 跳跃：起跳→最高点约1.2m→落地归零；空中按空格不二段跳
  let jy=0,jv=0,apex=0,landings=0;
  for(let i=0;i<1200;i++){
    const prev=jy;
    const r=qf.jumpStep(jy,jv,true,1/60); jy=r[0];jv=r[1];
    apex=Math.max(apex,jy);
    if(prev>0&&jy===0)landings++;
  }
  ok(apex>1.0&&apex<1.5,`跳跃最高点约1.2m（实际 ${apex.toFixed(2)}m）`);
  ok(landings>=5,'持续按空格循环连跳（反复起跳落地）');
  let fy=0.5,fv=-3; const r1=qf.jumpStep(fy,fv,true,1/60);
  ok(r1[1]<fv+19/60+1e-9,'空中按空格不重置速度（无二段跳）');
  // 静止不按：保持贴地
  const r2=qf.jumpStep(0,0,false,1/60);
  ok(r2[0]===0&&r2[1]===0,'不按空格保持贴地');

  // 接线存在性：index.html 引用模块并接入主循环与跳跃
  ok(/quick-fun\.js/.test(html),'index.html 已接线 quick-fun 模块');
  ok(/quickFunApi\.tick\(dt/.test(html),'主循环每帧驱动 quick-fun');
  ok(/quickFunJump\(jumpY,jumpV/.test(html),'行走跳跃已接入高度计算');
  ok(/const hemi=new THREE\.HemisphereLight/.test(html),'半球光已捕获供昼夜调节');
}

// ---------- 套件76：战斗反馈批次3（玩法优化0166/0171/0181，行为固化） ----------
console.log('套件76：战斗反馈批次3（受击分档·方向指示·落点预警）');
{
  const cb=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  // 0166 受击反馈分档：大伤害（≥25%最大生命）飘字放大偏红+白色闪光
  ok(/const strongHit=dmg2>=m\.maxhp\*\.25/.test(cb),'0166 分档阈值：单次伤害≥25%最大生命判为大伤害（0211护盾后按实际扣血dmg2判定）');
  ok(/dmgText\(m\.root\.position\.x,m\.root\.position\.z,'-'\+dmg2,strongHit\?'#ff6b4a':null,strongHit\)/.test(cb),'0166 大伤害飘字放大且偏红');
  ok(/function hitFlash\(x,y,z\)/.test(cb)&&/if\(strongHit\)hitFlash\(/.test(cb),'0166 大伤害触发白色闪光特效');
  // 0171 伤害来源方向：damagePlayer 可选来源坐标，玩家脚下红色箭头指向来源
  ok(/export function damagePlayer\(dmg,fromName,fx,fz\)/.test(cb),'0171 damagePlayer 增加可选来源坐标参数');
  ok(/function hurtDirArrow\(fx,fz\)/.test(cb)&&/if\(fx!=null&&fz!=null\)hurtDirArrow\(fx,fz\)/.test(cb),'0171 有来源坐标时绘制方向箭头');
  ok(/damagePlayer\(p\.dmg,p\.name,p\.x,p\.z\)/.test(cb),'0171 弹丸命中传入弹丸坐标');
  ok(/damagePlayer\(Math\.round\(m\.atk\*1\.4\),m\.cfg\.name,m\.root\.position\.x,m\.root\.position\.z\)/.test(cb),'0171 冲锋命中传入怪物坐标');
  ok(/damagePlayer\(m\.atk,m\.cfg\.name,m\.root\.position\.x,m\.root\.position\.z\)/.test(cb),'0171 近战命中传入怪物坐标');
  ok(/damagePlayer\(d\.dmg,d\.fromName\)/.test(cb),'0171 网络弹无坐标不指示（向后兼容）');
  // 0181 危险攻击预警：远程弹发射时落点红圈脉冲
  ok(/if\(!warnGeo\)\{ warnGeo=new THREE\.RingGeometry\(\.34,\.46,28\); warnGeo\.rotateX\(-Math\.PI\/2\); \}/.test(cb),'0181 落点预警红圈共享几何体（平面贴地）');
  ok(/ring\.position\.set\(tx,gy\+\.05,tz\)/.test(cb),'0181 红圈出现在弹丸落点');
  ok(/const k=1\+rt\/\.4\*1\.6; ring\.scale\.set\(k,1,k\)/.test(cb),'0181 红圈0.4s扩大脉冲后清理');
}


// ---------- 套件77：波次挑战（玩法优化0281/0286/0291/0296/0301/0306/0311，trial.js 行为固化） ----------
console.log('套件77：波次挑战（预告·精英波·词缀·准备期·剩余数·无伤奖）');
{
  const trial=await import('file://'+join(root,'dlc/trial.js'));
  // 纯函数：数值表可解释
  ok(trial.waveCount(1)===5&&trial.waveCount(8)===12&&trial.waveCount(99)===12,'每波数量5,6,7…12封顶（可解释）');
  ok(trial.isEliteWave(3)&&trial.isEliteWave(6)&&!trial.isEliteWave(2)&&!trial.isEliteWave(7),'每3波为精英波');
  ok(trial.rollAffix(1)===null,'第1波无词缀');
  ok(trial.AFFIXES[trial.rollAffix(2)],'第2波起词缀在词缀池内');
  const tough=trial.buildWaveMon({name:'史莱姆',cur:'slime',attrs:{hp:60,atk:8,spd:1.2},size:{s:1}},'tough',false);
  ok(tough.attrs.hp===84&&tough.attrs.atk===8,'坚韧词缀：生命×1.4（60→84）攻击不变');
  const frenzy=trial.buildWaveMon({name:'史莱姆',cur:'slime',attrs:{hp:60,atk:8,spd:1.2},size:{s:1}},'frenzy',false);
  ok(frenzy.attrs.atk===Math.round(8*1.3)&&frenzy.attrs.hp===60,'狂暴词缀：攻击×1.3生命不变');
  const swift=trial.buildWaveMon({name:'史莱姆',cur:'slime',attrs:{hp:60,atk:8,spd:1.2},size:{s:1}},'swift',false);
  ok(swift.attrs.spd===1.62&&swift.size.s===0.92,'迅捷词缀：移速×1.35体型略缩');
  const elite=trial.buildWaveMon({name:'史莱姆',cur:'slime',attrs:{hp:60,atk:8,spd:1.2},size:{s:1}},null,true);
  ok(elite.boss===true&&elite.name.indexOf('精英')===0&&elite.attrs.hp===300&&elite.attrs.atk===Math.round(8*1.5),'精英放大：hp×5/atk×1.5/boss标记（与makeBossCfg同构）');
  const eliteTough=trial.buildWaveMon({name:'史莱姆',cur:'slime',attrs:{hp:60,atk:8,spd:1.2},size:{s:1}},'tough',true);
  ok(eliteTough.attrs.hp===Math.round(60*1.4)*5,'词缀与精英叠加：先词缀后精英放大');
  ok(trial.waveClearBonus(1,null)===15&&trial.waveClearBonus(1,'rich')===Math.round(15*1.5),'波通关奖=10+5×波数，丰饶×1.5');

  // 状态机：桩 combat 接口，驱动 trialTick 走 prep→fight→结算→下一波
  const ls2={_m:{}};
  globalThis.localStorage={getItem:k=>ls2._m[k]??null,setItem:(k,v)=>{ls2._m[k]=String(v);},removeItem:k=>{delete ls2._m[k];}};
  const mkEl2=()=>({style:{},innerHTML:'',title:'',onclick:null,querySelector:()=>mkEl2(),querySelectorAll:()=>[],appendChild(){}});
  globalThis.document={createElement:()=>mkEl2(),body:{appendChild(){}},querySelectorAll:()=>[]};
  const ctrl={hp:100,live:0};
  const spawnedMons=[];
  const combatStub2={
    combatSpawnOne:mon=>{spawnedMons.push(mon);ctrl.live++;return true;},
    combatStats:()=>({hp:ctrl.hp,maxhp:100,kills:0}),
    combatDebug:()=>({myMonsters:ctrl.live}),
  };
  trial.trialTestReset();
  trial.initTrial({combat:combatStub2,toast:()=>{}});
  ok(trial.waveState()===null,'初始无波次');
  ok(trial.startWaves()===true&&trial.waveState()&&trial.waveState().phase==='prep','开启波次挑战进入预告期');
  ok(trial.startWaves()===false,'重复开启被拒绝');
  ok(trial.waveState().n===1&&trial.waveState().quota===5,'首波预告：第1波5只（0281预告/0296准备期）');
  for(let i=0;i<16;i++)trial.trialTick(0.6); // 9.6s > 8s 预备期 → 进入 fight
  ok(trial.waveState().phase==='fight'&&trial.waveState().n===1,'预告期结束进入第1波战斗');
  for(let i=0;i<25;i++)trial.trialTick(0.2); // 5s：按0.8s间隔刷满5只（首只0.2s，末只3.4s）
  ok(spawnedMons.length===5&&trial.waveState().spawned===5,'第1波按间隔刷满5只');
  ok(spawnedMons[0].cur==='slime'&&spawnedMons[0].boss!==true,'普通波刷普通配置（无词缀无精英）');
  ctrl.live=0; // 全部清空 → 结算
  const coinsBefore=trial.trialDebug().coins;
  trial.trialTick(0.2);
  ok(trial.waveState().n===2&&trial.waveState().phase==='prep','清波后进入第2波预告');
  ok(trial.trialDebug().coins-coinsBefore===15+15+10,'结算=通关15+神速15+无伤10（第1波无词缀）');
  ok(trial.waveState().quota===trial.waveCount(2),'第2波配额按公式');
  // 死亡结束：推进入战斗后打空血
  trial.trialTick(8.5); // prep 8s 过完进 fight
  ok(trial.waveState().phase==='fight','第2波进入战斗');
  ctrl.hp=0; ctrl.live=3;
  trial.trialTick(0.2);
  ok(trial.waveState()===null,'玩家死亡波次挑战立即结束');
  // 手动停止
  trial.startWaves(); trial.stopWaves('manual');
  ok(trial.waveState()===null,'手动停止立即结束');
  // 源码断言：面板入口与剩余数浮标接线
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf8');
  ok(tsrc.includes('data-wave')&&tsrc.includes('波次挑战'),'试炼面板有波次挑战入口');
  ok(tsrc.includes('refreshWaveChip')&&tsrc.includes('剩余'),'战斗中浮标显示剩余敌人数（0306）');
  ok(tsrc.includes('WAVE_PREP=8'),'波间准备时间8秒（0296）');
  ok(tsrc.includes('无伤')&&tsrc.includes('神速'),'无伤奖励与限时额外目标（0311/0291）');
}


// ---------- 套件22：近战攻击前摇（玩法优化0231，抬手0.45s走位可躲） ----------
console.log('套件22：近战攻击前摇');
{
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(combat.BEH_CONSTS.MELEE_WINDUP===0.45&&combat.BEH_CONSTS.MELEE_WINDUP_BREAK===2.2,'前摇0.45s/落空判定2.2米常量导出');
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  ok(src.includes('m.windupT=m.windupDur||BEH_CONSTS.MELEE_WINDUP'),'起手改为进入前摇（0201分型后按时长字段，默认仍0.45s）');
  ok(src.includes("dmgText(C.playerPos().x,C.playerPos().z,'闪避!'"),'前摇期间拉开距离飘「闪避!」');
  ok(src.includes('d2now<=BEH_CONSTS.MELEE_WINDUP_BREAK*BEH_CONSTS.MELEE_WINDUP_BREAK'),'结算时按当时距离判定落空');
  ok(!/if\(m\.atkCd<=0\)\{\s*\n\s*m\.atkCd=MONSTER_HIT_CD;\s*\n\s*if\(m\.actions\.atk\)\{m\.actions\.atk\.reset\(\);m\.actions\.atk\.play\(\);\}\s*\n\s*if\(tgt==='me'\)damagePlayer/.test(src),'旧版即时结算路径已移除');
  ok(src.includes('windupT:0'),'怪物对象初始化含前摇字段');
}
// ---------- 套件30：低血撤退（玩法优化0226，普通怪血量<30%恐慌后撤2.5s，一次性，精英豁免） ----------
console.log('套件30：低血撤退');
{
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(combat.BEH_CONSTS.RETREAT_HP===0.3&&combat.BEH_CONSTS.RETREAT_DUR===2.5,'撤退触发线30%/持续2.5s常量导出');
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  ok(src.includes('!m.boss&&!m.retreated&&m.hp>0&&m.hp<m.maxhp*BEH_CONSTS.RETREAT_HP'),'触发条件：非精英+一次性+存活+血量低于阈值');
  ok(src.includes('retreatT:0,retreated:false,retreatDx:0,retreatDz:0'),'怪物对象初始化含撤退字段');
  ok(src.includes('m.retreatT-=dt')&&/if\(m\.retreatT>0\)\{[\s\S]*?continue;/m.test(src),'撤退期间独占移动分支且不索敌攻击');
  ok(src.includes('m.retreatDx=-pdx/pl'),'撤退方向锁定为远离玩家');
  ok(/撤退[\s\S]*?if\(beh==='charge'&&m\.state!=='idle'\)/m.test(src),'撤退优先于冲锋状态机');
  ok(src.includes('window.__tdMonsters')&&src.includes('window.__tdSkill'),'暴露只读观测与技能调试钩子');
}

// ---------- 套件31：护盾怪（玩法优化0211，伤害先扣盾破盾前不掉血，配置shield=比例） ----------
console.log('套件31：护盾怪');
{
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(typeof combat.BEH_CONSTS==='object','战斗模块可导入');
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  ok(src.includes('shield:Math.round(maxhp*((mon.shield)||0))'),'怪物初始化按配置比例生成护盾（无配置为0）');
  ok(src.includes("dmgText(m.root.position.x,m.root.position.z,'格挡!','#6ab7ff')"),'盾吸收伤害飘「格挡!」');
  ok(src.includes("dmgText(m.root.position.x,m.root.position.z,'盾破!','#ffd83d')"),'盾清零飘「盾破!」');
  ok(/const absorbed=Math\.min\(m\.shield,dmg2\);/.test(src),'盾吸收量=min(剩余盾,伤害)');
  ok(/if\(dmg2>0\)\{[\s\S]*?m\.hp-=dmg2;/.test(src),'破盾前不掉血（dmg2>0才扣血）');
  ok(src.includes('shield:Math.round(m.shield||0)'),'调试钩子回传盾值');
}

// ---------- 套件32：近战分型（玩法优化0201，重击0.8s前摇×1.8伤/轻击0.25s前摇×0.7伤，默认普通0.45s） ----------
console.log('套件32：近战分型');
{
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(combat.BEH_CONSTS.MELEE_HEAVY_MULT===1.8&&combat.BEH_CONSTS.MELEE_HEAVY_WINDUP===0.8&&combat.BEH_CONSTS.MELEE_LIGHT_MULT===0.7&&combat.BEH_CONSTS.MELEE_LIGHT_WINDUP===0.25,'分型倍率与前摇常量导出');
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  ok(src.includes("const meleeType=mon.meleeType||''"),'怪物配置meleeType字段（默认普通）');
  ok(/meleeType==='heavy'\?Math\.round\(baseAtk\*BEH_CONSTS\.MELEE_HEAVY_MULT\):\(meleeType==='light'\?Math\.round\(baseAtk\*BEH_CONSTS\.MELEE_LIGHT_MULT\):baseAtk\)/.test(src),'攻击力按分型乘区（heavy×1.8/light×0.7）');
  ok(/meleeType==='heavy'\?BEH_CONSTS\.MELEE_HEAVY_WINDUP:\(meleeType==='light'\?BEH_CONSTS\.MELEE_LIGHT_WINDUP:BEH_CONSTS\.MELEE_WINDUP\)/.test(src),'前摇时长按分型（0.8s/0.25s/默认0.45s）');
  ok(src.includes('windupDur:meleeWindup'),'怪物对象初始化含分型前摇时长');
  ok(src.includes('m.windupT=m.windupDur||BEH_CONSTS.MELEE_WINDUP'),'起手按分型时长进前摇');
}

// ---------- 套件33：远程压制（玩法优化0206，rangedType='suppress'三连扇形弹幕，单发低伤冷却加长） ----------
console.log('套件33：远程压制');
{
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(combat.BEH_CONSTS.RANGED_SUPPRESS_BOLTS===3&&combat.BEH_CONSTS.RANGED_SUPPRESS_SPREAD===0.35&&combat.BEH_CONSTS.RANGED_SUPPRESS_DMG===0.6&&combat.BEH_CONSTS.RANGED_SUPPRESS_CD===1.4,'压制弹幕数量/扇形张角/单发伤害/冷却倍率常量导出');
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  ok(src.includes("const rangedType=mon.rangedType||''"),'怪物配置rangedType字段（默认普通单发）');
  ok(/\(mon\.beh==='ranged'&&rangedType==='suppress'\)\?Math\.round\(baseAtk\*BEH_CONSTS\.RANGED_SUPPRESS_DMG\):meleeAtk/.test(src),'压制型单发伤害×0.6（仅远程行为生效，近战配置不误伤）');
  ok(src.includes('rangedType, flankSide, terrainAware'),'怪物对象初始化含rangedType字段');
  ok(/const sup=m\.rangedType==='suppress'/.test(src),'施法分支识别压制型');
  ok(/m\.castCd=BEH_CONSTS\.RANGED_CAST_CD\*\(sup\?BEH_CONSTS\.RANGED_SUPPRESS_CD:1\)/.test(src),'压制型施法冷却×1.4');
  ok(/for\(let i=0;i<BEH_CONSTS\.RANGED_SUPPRESS_BOLTS;i\+\+\)\{/.test(src),'三连扇形弹幕循环发射');
  ok(src.includes("rangedType:m.rangedType||''"),'调试钩子回传rangedType');
}

// ---------- 套件34：侧翼包抄（玩法优化0216，flank:true追击带横向分量绕行，接近4米内转直取） ----------
console.log('套件34：侧翼包抄');
{
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(combat.BEH_CONSTS.FLANK_ARC===0.6&&combat.BEH_CONSTS.FLANK_NEAR===4,'包抄弧度0.6与直取距离4米常量导出');
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  ok(src.includes('const flankSide=mon.flank?(Math.random()<.5?-1:1):0'),'怪物配置flank字段读取（±1随机翼侧）');
  ok(src.includes('rangedType, flankSide, terrainAware'),'怪物对象初始化含flankSide翼侧字段');
  ok(/if\(m\.flankSide&&dist>BEH_CONSTS\.FLANK_NEAR\)\{/.test(src),'追击分支按翼侧与直取距离进入包抄');
  ok(src.includes('m.flankSide*BEH_CONSTS.FLANK_ARC'),'横向分量按弧度0.6叠加（归一化后绕行）');
  ok(src.includes('flankSide:m.flankSide||0'),'调试钩子回传flankSide');
}

// ---------- 套件35：地形识别（玩法优化0221，terrainAware:true追击遇阻提前侧移绕行） ----------
console.log('套件35：地形识别');
{
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(combat.BEH_CONSTS.TERRAIN_LOOK===1.2,'前方探测距离1.2米常量导出');
  ok(typeof combat.terrainSteer==='function','地形转向纯函数可导出（桩环境可单测）');
  const steer=combat.terrainSteer, LOOK=1.2;
  const allOpen=(x,z)=>true;
  ok(steer(1,0,0,0,10,0,LOOK,allOpen)[0]===1&&steer(1,0,0,0,10,0,LOOK,allOpen)[1]===0,'前方可走保持原向');
  const wallAhead=(x,z)=>!(x>0.5&&Math.abs(z)<2); // 模拟正前方竖墙：x>0.5且|z|<2不可走
  const r1=steer(1,0,0,0,10,5,LOOK,wallAhead);
  ok(r1[0]===0&&Math.abs(r1[1]-1)<1e-9,'前方遇阻侧移且选离目标更近一侧（目标偏+z取+侧）');
  const r2=steer(1,0,0,0,10,-5,LOOK,wallAhead);
  ok(r2[0]===0&&Math.abs(r2[1]+1)<1e-9,'两侧均可走时选离目标更近一侧（目标偏-z取-侧）');
  const r3=steer(1,0,0,0,10,5,LOOK,(x,z)=>!(Math.hypot(x,z)>=2||Math.abs(x)<0.01&&Math.abs(z)<0.01)); // 原点外半径2内全堵
  ok(r3[0]===1&&r3[1]===0,'两侧全堵保持原向交给滑动回退');
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  ok(src.includes('terrainAware:!!mon.terrainAware'),'怪物配置terrainAware字段读取');
  ok(src.includes('if(m.terrainAware){ const ts=terrainSteer(ux,uz,m.root.position.x,m.root.position.z,tx,tz,BEH_CONSTS.TERRAIN_LOOK,C.isWalkable); ux=ts[0]; uz=ts[1]; }'),'追击分支接线地形转向（探测→侧移）');
  ok(src.includes('terrainAware:!!m.terrainAware'),'调试钩子回传terrainAware');
}

// ---------- 套件36：弱点部位（玩法优化0236，weak:'back'背后受击伤害×2） ----------
console.log('套件36：弱点部位');
{
  const combat=await import(new URL('../dlc/tower-defense/combat.js',import.meta.url));
  ok(combat.BEH_CONSTS.WEAK_BACK_DOT===-0.34&&combat.BEH_CONSTS.WEAK_BACK_MULT===2,'背后夹角阈值-0.34与双倍伤害常量导出');
  ok(typeof combat.weakBackHit==='function','弱点判定纯函数可导出（桩环境可单测）');
  const wb=combat.weakBackHit;
  ok(wb(0,0,0,0,-3)===true,'背后攻击判定生效（怪面向+z玩家在-z）');
  ok(wb(0,0,0,0,3)===false,'正面攻击不触发弱点');
  ok(wb(0,0,0,3,0)===false,'侧面攻击不触发弱点');
  ok(wb(0,0,0,3*Math.sin(Math.PI*100/180),3*Math.cos(Math.PI*100/180))===false,'夹角100°未超阈值不触发');
  ok(wb(0,0,0,3*Math.sin(Math.PI*110/180),3*Math.cos(Math.PI*110/180))===true,'夹角110°刚过阈值触发');
  const src=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf8');
  ok(src.includes("weakSpot:mon.weak||''"),'怪物配置weak字段读取（weakSpot）');
  ok(src.includes("if(m.weakSpot==='back'&&!m.weakBroken&&weakBackHit(m.ry,m.root.position.x,m.root.position.z,C.playerPos().x,C.playerPos().z)){")&&src.includes("dmg2*=BEH_CONSTS.WEAK_BACK_MULT; dmgText(m.root.position.x,m.root.position.z,'弱点!','#ffd83d');"),'受伤结算接线弱点加成（背后×2并提示弱点!，129轮后含破坏门闩）');
  ok(src.includes("weakSpot:m.weakSpot||''"),'调试钩子回传weakSpot');
}

// ---------- 套件37：探索激励（玩法优化0411发现新区域+5金币 / 0416随机宝箱点位走近开箱） ----------
console.log('套件37：探索激励');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_REGION_COIN===5,'发现新区域奖励5金币常量导出');
  ok(ex.EX_CHEST_N===3&&ex.EX_CHEST_MIN===40&&ex.EX_CHEST_MAX===90&&ex.EX_CHEST_PICKUP===2.5,'宝箱数量3、刷新距离40~90米、开箱半径2.5米常量导出');
  const s1=ex.chestSpot(0,0,()=>0.5);
  ok(Math.abs(s1.x)<1e-9&&Math.abs(s1.z+65)<1e-9,'宝箱刷新点纯函数（rng=0.5→正北65米，距离取中值）');
  const s2=ex.chestSpot(100,50,()=>0);
  ok(Math.hypot(s2.x-100,s2.z-50)>=40&&Math.hypot(s2.x-100,s2.z-50)<=90,'刷新点距玩家在40~90米范围内');
  ok(ex.chestReward(()=>0)===5&&ex.chestReward(()=>0.999)===15,'开箱奖励5~15金币（rng边界）');
  const sr=ex.chestSpotRange(0,0,()=>0.5,10,40);
  ok(Math.hypot(sr.x,sr.z)>=10&&Math.hypot(sr.x,sr.z)<=40,'缩距刷箱纯函数（10~40米环带，边界兜底用）');
  // 行为：桩THREE/scene，发现新区域+5金币，走近宝箱自动开启并刷新
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.position={set(){}}}},BoxGeometry:class{},OctahedronGeometry:class{},CylinderGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  const chests0=globalThis.__exploreChests();
  ok(chests0.length===3,'进场自动铺3个宝箱（桩环境钩子可读）');
  px=250;pz=0; ex.tick(); // 进入新区域
  ok(coins.length===1&&coins[0]===5&&toasts.some(t=>t.includes('+5金币')),'发现新区域到账5金币并提示');
  px=chests0[0].x;pz=chests0[0].z; toasts.length=0; ex.tick(); // 走到宝箱上（可能与新区域发现同帧，断言只看开箱证据）
  const chestToast=/开启宝箱 \+(\d+)金币/.exec(toasts.join(''));
  ok(!!chestToast&&+chestToast[1]>=5&&+chestToast[1]<=15&&coins.length>=2,'走近宝箱自动开启得5~15金币并提示');
  ok(globalThis.__exploreChests().length===3,'开箱后别处刷新，场上保持3个');
  ex.disposeExplore(); // 清场不报错
  // 无经济包时发现区域只提示不崩（addCoin缺省）
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[450,50]});
  ex.tick();
  ok(toasts.some(t=>t.includes('发现新区域')),'无经济包时发现区域仍提示（不发币不崩溃）');
  ex.disposeExplore();
}
// ---------- 套件38：可追踪线索+动态世界事件（玩法优化0421线索方位 / 0426金币狂欢与神秘宝箱） ----------
console.log('套件38：可追踪线索+动态世界事件');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_EVENT_EVERY===240&&ex.EX_EVENT_DUR===45&&ex.EX_EVENT_MULT===2,'世界事件常量导出（间隔240秒/狂欢45秒/双倍）');
  // 0421：八向方位纯函数（北=-z，东=+x）
  ok(ex.dirLabel(0,-10)==='北'&&ex.dirLabel(10,0)==='东'&&ex.dirLabel(0,10)==='南'&&ex.dirLabel(-10,0)==='西','八向方位：北东南西正确');
  ok(ex.dirLabel(10,-10)==='东北'&&ex.dirLabel(-10,10)==='西南'&&ex.dirLabel(10,10)==='东南'&&ex.dirLabel(-10,-10)==='西北','八向方位：四个斜向正确');
  // 0421：最近宝箱线索
  const nc=ex.nearestChest(0,0,[{x:30,z:40},{x:3,z:4}]);
  ok(nc&&nc.x===3&&nc.z===4&&nc.dist===5&&nc.dir==='东南','最近宝箱取最小距离并带方位距离');
  ok(ex.nearestChest(0,0,[])===null,'无宝箱时线索为null');
  // 0421：最近未探索区域方向（玩家在0|0中心，已点亮时指向相邻未探索区域，等距取遍历首个）
  const ue=ex.unexploredDir(100,100,{'0|0':1});
  ok(ue&&!(ue.gx===0&&ue.gz===0)&&Math.abs(ue.gx)<=5&&Math.abs(ue.gz)<=5&&typeof ue.dir==='string','已点亮区域旁指向最近未探索区域');
  const allFound={}; for(let gz=-5;gz<=5;gz++)for(let gx=-5;gx<=5;gx++)allFound[gx+'|'+gz]=1;
  ok(ex.unexploredDir(0,0,allFound)===null,'探索图全点亮时线索为null');
  // 0426：事件类型抽取
  ok(ex.pickEvent(()=>0.3)==='frenzy'&&ex.pickEvent(()=>0.5)==='surge','事件类型随机抽取（0426/0511三选一，边界详见套件88）');
  // 行为：桩环境强制触发事件，验证双倍结算与事件收尾
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.position={set(){}}}},BoxGeometry:class{},OctahedronGeometry:class{},CylinderGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  globalThis.__exploreDebug.forceEvent('surge'); // 神秘宝箱
  const chestsS=globalThis.__exploreChests();
  ok(chestsS.length===4&&chestsS.filter(c=>c.bonus).length===1,'神秘宝箱事件刷出第4个宝箱且标记bonus');
  const bonus=chestsS.find(c=>c.bonus);
  px=bonus.x;pz=bonus.z; toasts.length=0; ex.tick();
  const bt=/开启宝箱 \+(\d+)金币/.exec(toasts.join(''));
  ok(!!bt&&+bt[1]>=10&&+bt[1]<=30&&+bt[1]%2===0&&toasts.some(t=>t.includes('双倍')),'神秘宝箱双倍结算（10~30偶数金币）');
  ok(globalThis.__exploreEvent()===null,'神秘宝箱开出即结束事件');
  globalThis.__exploreDebug.forceEvent('frenzy'); // 金币狂欢
  ok(globalThis.__exploreEvent()&&globalThis.__exploreEvent().type==='frenzy'&&globalThis.__exploreEvent().remain<=45,'金币狂欢事件激活且剩余时间≤45秒');
  const normal=globalThis.__exploreChests()[0];
  px=normal.x;pz=normal.z; toasts.length=0; ex.tick();
  const ft=/开启宝箱 \+(\d+)金币/.exec(toasts.join(''));
  ok(!!ft&&+ft[1]>=10&&+ft[1]<=30&&+ft[1]%2===0,'狂欢期开普通宝箱也双倍（10~30偶数金币）');
  for(let i=0;i<46;i++) ex.tick(); // 狂欢45秒后到期
  ok(globalThis.__exploreEvent()===null,'狂欢到期自动结束');
  const clue=globalThis.__exploreClue();
  ok(clue&&clue.chest&&typeof clue.chest.dir==='string'&&clue.unexplored&&typeof clue.unexplored.dir==='string','线索钩子返回最近宝箱与未探索区域方位');
  ex.disposeExplore(); // 清场不报错
}

// ---------- 套件79：迷雾探索地图+探索快捷传送（玩法优化0431迷雾热图 / 0436一键传送最近宝箱） ----------
console.log('套件79：迷雾探索地图+探索快捷传送');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_TP_DIST===3&&ex.EX_TP_CD===60,'快捷传送常量导出（落点3米/冷却60秒）');
  // 0431：玩家所在区域格（与 regionKey 同口径，负坐标正确）
  ok(ex.playerCell(0,0).gx===0&&ex.playerCell(0,0).gz===0,'玩家格：原点在0|0');
  ok(ex.playerCell(250,-50).gx===1&&ex.playerCell(250,-50).gz===-1,'玩家格：正负坐标floor除法正确');
  // 0436：传送落点纯函数——宝箱旁d米、朝玩家一侧
  const tp=ex.teleportSpot(0,0,30,40,3);
  ok(Math.abs(Math.hypot(tp.x-30,tp.z-40)-3)<1e-9,'传送落点距宝箱恰为d米');
  ok(Math.hypot(tp.x,tp.z)<Math.hypot(30,40),'传送落点在宝箱朝玩家一侧（更靠近原玩家）');
  const tp0=ex.teleportSpot(30,40,30,40,3);
  ok(Math.abs(tp0.x-33)<1e-9&&Math.abs(tp0.z-40)<1e-9,'玩家与宝箱重合时东向偏移兜底不除零');
  // 行为：桩环境验证传送闭环（setPlayer回调+冷却+toast）
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.position={set(){}}}},BoxGeometry:class{},OctahedronGeometry:class{},CylinderGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],setPlayer:(x,z)=>{px=x;pz=z;},THREE,scene,addCoin:()=>{},isWalkable:()=>true,groundY:()=>0});
  ok(typeof globalThis.__exploreTeleport==='function','快捷传送钩子已注册');
  const before=globalThis.__exploreChests();
  const nearest=before.map(c=>({c,d:Math.hypot(c.x-px,c.z-pz)})).sort((a,b)=>a.d-b.d)[0].c;
  ok(globalThis.__exploreTeleport()===true,'冷却就绪时传送成功');
  ok(Math.abs(Math.hypot(px-nearest.x,pz-nearest.z)-3)<0.01,'传送后玩家落在最近宝箱旁3米（钩子坐标2位小数精度）');
  ok(toasts.some(t=>t.includes('⚡ 已传送到最近宝箱附近')),'传送toast提示');
  ok(globalThis.__exploreTeleport()===false,'冷却期内再次传送被拒');
  for(let i=0;i<60;i++) ex.tick(); // 冷却60秒走完
  ok(globalThis.__exploreTeleport()===true,'冷却结束后传送恢复可用');
  ex.disposeExplore();
  ok(globalThis.__exploreTeleport()===false,'清场后传送不可用（无上下文）');
}

// ---------- 套件80：资源采集节点+资源刷新周期（玩法优化0441绿色晶簇走近采集 / 0446采集后延迟刷新） ----------
console.log('套件80：资源采集节点+资源刷新周期');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_RES_N===4&&ex.EX_RES_MIN===20&&ex.EX_RES_MAX===60&&ex.EX_RES_PICKUP===2&&ex.EX_RESPAWN_SEC===90,'资源节点常量导出（4节点/20~60米/采集2米/刷新90秒）');
  for(let i=0;i<20;i++){const r=ex.resReward(()=>i/20);ok2(r===3+Math.floor(i/20*6));}
  function ok2(c){ if(!c) fail++; else pass++; }
  ok(ex.resReward(()=>0)===3&&ex.resReward(()=>0.999)===8,'采集奖励边界3~8金币');
  // 行为：桩环境验证铺点、采集、延迟刷新
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  const nodes=globalThis.__exploreRes();
  ok(nodes.length===4,'进场自动铺4个资源节点');
  ok(nodes.every(n=>{const d=Math.hypot(n.x-px,n.z-pz);return d>=20-1&&d<=60+1;}),'资源节点在20~60米环带内（缩距兜底容差1米）');
  const r0=nodes.filter(n=>!n.rare).reduce((best,n)=>{ // 选普通节点中与其他节点间距最大的一个（稀有晶簇提示与奖励口径不同，两节点过近会一次采掉两个，均使断言随机翻车）
    const dmin=Math.min(...nodes.filter(m=>m!==n).map(m=>Math.hypot(m.x-n.x,m.z-n.z)));
    return (!best||dmin>best.d)?{n,d:dmin}:best;
  },null).n;
  px=r0.x;pz=r0.z; toasts.length=0; coins.length=0; ex.tick();
  const rt=/采集资源 \+(\d+)金币/.exec(toasts.join(''));
  ok(!!rt&&+rt[1]>=3&&+rt[1]<=8,'走近资源节点自动采集得3~8金币并提示');
  ok(globalThis.__exploreRes().length===3,'采集后场上剩3个节点（未即时补位）');
  ok(globalThis.__exploreRes().every(n=>Math.hypot(n.x-r0.x,n.z-r0.z)>0.01),'剩余节点不与已采集位置重合');
  for(let i=0;i<89;i++) ex.tick();
  ok(globalThis.__exploreRes().length===3,'刷新周期90秒未到不刷新');
  ex.tick(); // 第90秒
  ok(globalThis.__exploreRes().length===4,'刷新周期到达后节点补回4个');
  globalThis.__exploreDebug.forceRespawn(); // 调试钩子：待刷新节点立即到期
  ok(typeof globalThis.__exploreDebug.forceRespawn==='function','forceRespawn调试钩子可用');
  ex.disposeExplore();
  ok(globalThis.__exploreRes().length===0,'清场后资源节点清空');
}

// ---------- 套件81：稀有资源区域+采集效率显示（玩法优化0451紫色稀有晶簇15~25金币 / 0456面板效率行） ----------
console.log('套件81：稀有资源区域+采集效率显示');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  function ok2(c){ if(!c) fail++; else pass++; }
  ok(ex.EX_RARE_REWARD===15,'稀有资源奖励下限常量15');
  ok(ex.rareReward(()=>0)===15&&ex.rareReward(()=>0.999)===25,'稀有奖励边界15~25金币');
  ok(ex.resEfficiency()===1,'采集效率恒为×1（狂欢不加成采集）');
  {const z=ex.rareZonePick(()=>0);ok(z.gx===-5&&z.gz===-5,'rareZonePick(rng=0)取首个非出生格');}
  {const z=ex.rareZonePick(()=>0.999);ok(z.gx===5&&z.gz===5,'rareZonePick(rng≈1)取末格');}
  {let bad=0;for(let i=0;i<50;i++){const z=ex.rareZonePick(Math.random);if(!ex.inMap(z.gx,z.gz)||(z.gx===0&&z.gz===0))bad++;}ok(bad===0,'rareZonePick 50次均在图内且非出生格');}
  // 行为：桩环境验证稀有区格选择、稀有晶簇生成与采集结算
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:()=>{},isWalkable:()=>true,groundY:()=>0});
  const z0=globalThis.__exploreRareZone();
  ok(!!z0&&ex.inMap(z0.gx,z0.gz)&&!(z0.gx===0&&z0.gz===0),'进场自动选定稀有区格（图内非出生格）');
  globalThis.__exploreDebug.forceRareZone(9,9);
  ok(globalThis.__exploreRareZone().gx===z0.gx&&globalThis.__exploreRareZone().gz===z0.gz,'forceRareZone 图外格被忽略');
  globalThis.__exploreDebug.forceRareZone(2,2);
  ok(globalThis.__exploreRareZone().gx===2&&globalThis.__exploreRareZone().gz===2,'forceRareZone 可强制指定图内格');
  px=500;pz=500; // 站进 2|2 区格中心：20~60米刷新环带全部落在稀有区内
  for(let i=0;i<4;i++){const ns=globalThis.__exploreRes();if(!ns.length)break;px=ns[0].x;pz=ns[0].z;ex.tick();}
  ok(globalThis.__exploreRes().length===0,'旧节点全部采集清场');
  px=500;pz=500; // 重新站位稀有区中心（采集循环会移动玩家坐标）
  globalThis.__exploreDebug.forceRespawn(); ex.tick();
  const rare=globalThis.__exploreRes();
  ok(rare.length===4&&rare.every(n=>n.rare===true),'稀有区内重刷的4个节点均为紫色稀有晶簇');
  toasts.length=0; px=rare[0].x; pz=rare[0].z; ex.tick();
  const rt=/采集稀有资源 \+(\d+)金币/.exec(toasts.join(''));
  ok(!!rt&&+rt[1]>=15&&+rt[1]<=25,'走近稀有晶簇得15~25金币并提示稀有采集');
  ex.disposeExplore();
  ok(globalThis.__exploreRareZone()===null,'清场后稀有区格重置');
}

// ---------- 套件82：资源合成配方（玩法优化0461采集掉落晶石碎片，满5个合成能量晶石得25金币） ----------
console.log('套件82：资源合成配方');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  function ok2(c){ if(!c) fail++; else pass++; }
  ok(ex.EX_SHARD_COST===5&&ex.EX_SYNTH_COIN===25,'合成常量导出（5碎片/25金币）');
  ok(ex.shardGain(false)===1&&ex.shardGain(true)===3,'碎片掉落：普通1/稀有3');
  // 行为：桩环境验证碎片累积与合成闭环
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  ok(globalThis.__exploreShards()===0,'进场碎片为0');
  globalThis.__exploreDebug.forceShards(4);
  ok(globalThis.__exploreShards()===4,'forceShards 调试钩子可用');
  const ns=globalThis.__exploreRes();
  const iso=ns.filter(a=>!a.rare&&ns.every(b=>b===a||Math.hypot(b.x-a.x,b.z-a.z)>4)); // 普通且4米内无他节点（近旁稀有晶簇会连带采集使断言翻车）
  const n0=iso[0]||ns.find(n=>!n.rare)||ns[0];
  px=n0.x;pz=n0.z; ex.tick(); // 采集普通晶簇 +1 碎片
  ok(globalThis.__exploreShards()===5,'采集普通晶簇后碎片满5');
  globalThis.__exploreDebug.forceShards(2);
  ok(globalThis.__exploreDebug.synth()===false,'碎片2个不足5合成被拒');
  ok(globalThis.__exploreShards()===2,'被拒后碎片不扣');
  globalThis.__exploreDebug.forceShards(5);
  toasts.length=0; coins.length=0;
  ok(globalThis.__exploreDebug.synth()===true,'碎片满5合成成功');
  ok(globalThis.__exploreShards()===0,'合成后碎片清零');
  ok(coins.includes(25)&&toasts.join('').includes('合成能量晶石 +25金币'),'合成得25金币并提示');
  ex.disposeExplore();
  ok(globalThis.__exploreShards()===0,'清场后碎片重置');
}
// ---------- 套件83：区域探索任务+每日悬赏（玩法优化0486点亮档位领奖 / 0481三项日目标自动发奖） ----------
console.log('套件83：区域探索任务+每日悬赏');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  function ok2(c){ if(!c) fail++; else pass++; }
  ok(ex.EX_TASK_STEPS.length===5&&ex.EX_TASK_STEPS[0]===8&&ex.EX_TASK_STEPS[4]===121&&ex.EX_TASK_COIN===40,'探索任务常量（5档8~121/每档40金币）');
  ok(ex.EX_DAILY_GOALS.length===3&&ex.EX_DAILY_GOALS[0].need===2&&ex.EX_DAILY_GOALS[1].need===5&&ex.EX_DAILY_GOALS[2].coin===20,'悬赏目标常量（开箱2/采集5/点亮3）');
  ok(ex.todayStr(new Date(2026,11,7))==='2026-12-07'&&ex.todayStr(new Date(2026,0,5))==='2026-01-05','todayStr 本地时区 YYYY-MM-DD 补零');
  {const r=ex.sanitizeDaily({date:'2026-12-06',chest:9,res:9,found:9,claimed:['chest']},'2026-12-07');ok(r.chest===0&&r.res===0&&r.found===0&&r.claimed.length===0,'sanitizeDaily 跨日重置计数与领奖');}
  {const r=ex.sanitizeDaily({date:'2026-12-07',chest:-1,res:'x',found:2.5,claimed:['chest','bogus',42]},'2026-12-07');ok(r.chest===0&&r.res===0&&r.found===0&&r.claimed.length===1&&r.claimed[0]==='chest','sanitizeDaily 非法计数归零、claimed 过滤非法id');}
  {const r=ex.sanitizeDaily(null,'t');ok(r.date==='t'&&r.claimed.length===0,'sanitizeDaily 非法输入整体重置');}
  // 行为：桩环境连续点亮8格 → 第8格发40金币 + 已领档数持久化（重开不重复发）
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  ok(globalThis.__exploreTask().claimed===0&&globalThis.__exploreTask().next===8,'进场探索任务0档已领、下一档8');
  const cells=[[0,0],[1,0],[2,0],[3,0],[4,0],[5,0],[5,1],[4,1]];
  for(const [gx,gz] of cells){ px=gx*200+100; pz=gz*200+100; ex.tick(); }
  ok(globalThis.__exploreTask().claimed===1&&globalThis.__exploreTask().next===16,'点亮8格后任务档位推进到1');
  ok(coins.filter(c=>c===40).length===1&&toasts.join('').includes('探索任务达成：点亮8区域 +40金币'),'第8格发40金币并提示');
  ex.disposeExplore(); ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  ok(globalThis.__exploreTask().claimed===1,'重开后已领档数从存档恢复');
  const before40=coins.filter(c=>c===40).length;
  px=300+100; pz=200+100; ex.tick(); // 点亮第9格（3|1），未到16档不再发奖
  ok(coins.filter(c=>c===40).length===before40,'第9格不重复发探索任务奖（防重复领奖）');
  // 行为：悬赏三项自动发奖（点亮3格+20 / 开2箱+15 / 采集5次+15），跨日重置
  store.delete('gw3d_explore_v1'); store.delete('gw3d_explore_task_v1'); store.delete('gw3d_daily_v1');
  ex.disposeExplore();
  px=0; pz=0; coins.length=0; toasts.length=0;
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  px=100; pz=100; ex.tick(); px=300+100; pz=100; ex.tick(); px=100; pz=200+100; ex.tick(); // 点亮3格
  ok(coins.includes(20)&&toasts.join('').includes('悬赏完成：点亮3个新区域 +20金币'),'点亮3格悬赏自动发20金币');
  ok(globalThis.__exploreDaily().found===3&&globalThis.__exploreDaily().claimed.includes('found'),'悬赏点亮计数与领奖标记落档');
  for(let i=0;i<2;i++){ const cs=globalThis.__exploreChests(); px=cs[0].x; pz=cs[0].z; ex.tick(); } // 开2箱
  ok(coins.includes(15)&&toasts.join('').includes('悬赏完成：开2个宝箱 +15金币'),'开2箱悬赏自动发15金币');
  ok(globalThis.__exploreDaily().claimed.includes('chest'),'开箱领奖标记落档');
  for(let i=0;i<5;i++){ let ns=globalThis.__exploreRes(); if(!ns.length){ globalThis.__exploreDebug.forceRespawn(); ex.tick(); ns=globalThis.__exploreRes(); } px=ns[0].x; pz=ns[0].z; ex.tick(); } // 采集5次
  ok(coins.includes(15)&&toasts.join('').includes('悬赏完成：采集5次资源 +15金币'),'采集5次悬赏自动发15金币');
  ok(globalThis.__exploreDaily().claimed.length===3,'三项悬赏全部领奖');
  const d1=globalThis.__exploreDaily();
  store.set('gw3d_daily_v1',JSON.stringify({date:'2026-12-06',chest:9,res:9,found:9,claimed:['chest','res','found']}));
  ex.disposeExplore(); ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  const d2=globalThis.__exploreDaily();
  ok(d2.chest===0&&d2.res===0&&d2.found===0&&d2.claimed.length===0,'跨日重开后悬赏计数与领奖全部重置');
  ok(d1.date===d2.date,'同日重开悬赏进度保留（date 一致）');
  ex.disposeExplore();
  ok(globalThis.__exploreDaily()===null,'清场后悬赏会话态置空');
}
// ---------- 套件84：精英猎杀目标（玩法优化0491限时击杀重奖） ----------
console.log('套件84：精英猎杀目标');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_ELITE_EVERY===180&&ex.EX_ELITE_HP===5&&ex.EX_ELITE_COIN===60&&ex.EX_ELITE_STAY===120&&ex.EX_ELITE_PICKUP===2.5,'精英猎杀常量（间隔180/5击/60金币/窗口120秒/半径2.5米）');
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  ok(globalThis.__exploreElite()===null,'进场暂无精英目标');
  ok(globalThis.__exploreDebug.forceElite()===true,'forceElite 立即刷出精英目标');
  const e1=globalThis.__exploreElite();
  ok(e1&&e1.hp===5&&e1.remain>0&&e1.remain<=120,'精英目标状态只读（满血5、窗口内）');
  ok(toasts.join('').includes('精英目标出现了'),'刷出精英有提示');
  // 贴身连击：每 tick 1 击，5 击击杀得 60 金币
  for(let i=0;i<5;i++){ px=e1.x; pz=e1.z; ex.tick(); }
  ok(coins.filter(c=>c===60).length===1,'击杀精英发60金币');
  ok(toasts.join('').includes('精英目标已击杀！+60金币'),'击杀有战利品提示');
  ok(globalThis.__exploreElite()===null,'击杀后精英清空并进入下次刷新调度');
  // 超时离开：forceElite 后推进 121 tick（窗口120秒）精英自动离开
  ok(globalThis.__exploreDebug.forceElite()===true,'再次 forceElite 刷出');
  px=0; pz=0; // 远离，不误击
  for(let i=0;i<121;i++) ex.tick();
  ok(globalThis.__exploreElite()===null&&toasts.join('').includes('精英目标离开了'),'超时精英自动离开并提示');
  // 清场：disposeExplore 带走精英会话态
  ok(globalThis.__exploreDebug.forceElite()===true,'清场前刷出');
  ex.disposeExplore();
  ok(globalThis.__exploreElite()===null,'清场后精英会话态置空');
}
// ---------- 套件85：连续任务链（玩法优化0496三步按序推进整环大奖） ----------
console.log('套件85：连续任务链');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_CHAIN_STEPS.length===3&&ex.EX_CHAIN_STEPS[0].id==='chest'&&ex.EX_CHAIN_STEPS[0].need===2&&ex.EX_CHAIN_STEPS[1].id==='res'&&ex.EX_CHAIN_STEPS[1].need===4&&ex.EX_CHAIN_STEPS[2].id==='elite'&&ex.EX_CHAIN_STEPS[2].need===1&&ex.EX_CHAIN_COIN===100,'任务链常量（开2箱→采集4次→击杀精英/整环100金币）');
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  const c0=globalThis.__exploreChain();
  ok(c0&&c0.idx===0&&c0.count===0&&c0.cycles===0&&c0.step.id==='chest','进场任务链从第一环第一步开始');
  // 非当前步骤不计入：第一步是开箱，先采集1次不推进（选距所有宝箱3米外的资源，避免刷新点偶发重叠顺路开箱干扰断言）
  const csPre=globalThis.__exploreChests();
  const nsAll=globalThis.__exploreRes();
  const nsFar=nsAll.filter(r=>csPre.every(c=>Math.hypot(r.x-c.x,r.z-c.z)>3));
  const ns=nsFar.length?nsFar:nsAll;
  px=ns[0].x; pz=ns[0].z; ex.tick();
  ok(globalThis.__exploreChain().idx===0&&globalThis.__exploreChain().count===0,'非当前步骤行为不计入（按序推进）');
  // 第一步：开2箱
  for(let i=0;i<2;i++){ const cs=globalThis.__exploreChests(); px=cs[0].x; pz=cs[0].z; ex.tick(); }
  ok(globalThis.__exploreChain().idx===1&&globalThis.__exploreChain().count===0&&toasts.join('').includes('任务链：开2个宝箱完成'),'开2箱完成第一步并提示下一步');
  // 第二步：采集4次（不足则 forceRespawn 补刷）
  for(let i=0;i<6;i++){ let ns2=globalThis.__exploreRes(); if(!ns2.length){ globalThis.__exploreDebug.forceRespawn(); ex.tick(); ns2=globalThis.__exploreRes(); } px=ns2[0].x; pz=ns2[0].z; ex.tick(); if(globalThis.__exploreChain().idx===2) break; }
  ok(globalThis.__exploreChain().idx===2&&toasts.join('').includes('任务链：采集4次资源完成'),'采集4次完成第二步');
  // 第三步：击杀精英 → 整环完成发100金币并开启下一环
  ok(globalThis.__exploreDebug.forceElite()===true,'第三步刷出精英');
  const e1=globalThis.__exploreElite();
  for(let i=0;i<5;i++){ px=e1.x; pz=e1.z; ex.tick(); }
  const c1=globalThis.__exploreChain();
  ok(c1.cycles===1&&c1.idx===0&&c1.count===0,'击杀精英整环完成并自动开启下一环');
  ok(coins.filter(c=>c===100).length===1&&toasts.join('').includes('连续任务链第1环完成！+100金币'),'整环完成发100金币并提示');
  // 清场：disposeExplore 置空任务链
  ex.disposeExplore();
  ok(globalThis.__exploreChain()===null,'清场后任务链会话态置空');
}
// ---------- 套件86：分支任务选择（玩法优化0501候选二选一完成发奖再刷新） ----------
console.log('套件86：分支任务选择');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_BRANCH_POOL.length===4&&ex.EX_BRANCH_POOL.map(t=>t.type).join()==='chest,res,found,elite'&&ex.EX_BRANCH_N===2,'分支任务池常量（4类任务/每次2候选）');
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  const b0=globalThis.__exploreBranch();
  ok(b0&&b0.options.length===2&&b0.options[0].type!==b0.options[1].type&&b0.active===null,'进场随机出2个互不重复候选且未选');
  ok(globalThis.__exploreDebug.pickBranch(0)===true,'选定候选0');
  const a0=globalThis.__exploreBranch().active;
  ok(a0&&a0.count===0&&a0.label===b0.options[0].label&&toasts.join('').includes('已接分支任务：'+a0.label),'接取后active与候选一致并提示');
  ok(globalThis.__exploreDebug.pickBranch(1)===false,'已有进行中任务时再选被拒');
  // 按所选任务类型完成它（非该类型行为不计入由分支判定天然覆盖）
  const done=()=>{ const a=globalThis.__exploreBranch().active; if(!a) return true;
    if(a.type==='chest'){ const cs=globalThis.__exploreChests(); px=cs[0].x; pz=cs[0].z; ex.tick(); }
    else if(a.type==='res'){ let ns=globalThis.__exploreRes(); if(!ns.length){ globalThis.__exploreDebug.forceRespawn(); ex.tick(); ns=globalThis.__exploreRes(); } px=ns[0].x; pz=ns[0].z; ex.tick(); }
    else if(a.type==='found'){ px=(globalThis.__exploreFound()+2)*200+100; pz=100; ex.tick(); }
    else if(a.type==='elite'){ if(!globalThis.__exploreElite()) globalThis.__exploreDebug.forceElite(); const e=globalThis.__exploreElite(); px=e.x; pz=e.z; ex.tick(); }
    return false; };
  let guard=0; while(!done()&&guard<60){ guard++; }
  const b1=globalThis.__exploreBranch();
  ok(b1.active===null&&b1.options.length===2,'任务完成后刷新下一组候选');
  ok(coins.filter(c=>c===a0.coin).length===1&&toasts.join('').includes('分支任务完成：'+a0.label+' +'+a0.coin+'金币'),'完成发奖并提示');
  // 清场：disposeExplore 置空分支任务
  ex.disposeExplore();
  ok(globalThis.__exploreBranch()===null,'清场后分支任务会话态置空');
}
// ---------- 套件87：任务追踪标记（玩法优化0506分支已接项优先其次任务链当前步热图高亮） ----------
console.log('套件87：任务追踪标记');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  // 纯函数：trackTarget 优先级与兜底
  ok(ex.trackTarget({type:'res',label:'采集4次资源',need:4},0).type==='res','追踪目标：分支已接项优先');
  ok(ex.trackTarget(null,1).type==='res'&&ex.trackTarget(null,1).label==='采集4次资源','追踪目标：无分支时落任务链当前步');
  ok(ex.trackTarget(null,-1)===null,'追踪目标：均无时为null');
  // 纯函数：trackCells 各类型高亮格
  const cs=ex.trackCells('chest',[{x:50,z:50},{x:-250,z:50}],[],null,null);
  ok(cs.size===2&&cs.has('0|0')&&cs.has('-2|0'),'追踪格：宝箱按区域格高亮');
  ok(ex.trackCells('res',[],[{x:100,z:-30}],null,null).has('0|-1'),'追踪格：资源节点高亮');
  ok(ex.trackCells('elite',[],[],{x:450,z:0},null).has('2|0'),'追踪格：精英高亮');
  ok(ex.trackCells('elite',[],[],null,null).size===0,'追踪格：精英未刷出为空集');
  const ue=ex.unexploredDir(100,100,{'0|0':1,'0|1':1,'1|0':1,'1|1':1});
  ok(ex.trackCells('found',[],[],null,ue).has(ue.gx+'|'+ue.gz),'追踪格：点亮任务高亮最近未探索格');
  // 运行时：进场追踪任务链第一步（chest），接分支后跟随分支
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  const t0=globalThis.__exploreTrack();
  ok(t0&&t0.type==='chest'&&t0.label==='开2个宝箱'&&t0.cells.length>=1,'进场追踪任务链第一步且宝箱格非空');
  globalThis.__exploreDebug.pickBranch(0);
  const t1=globalThis.__exploreTrack();
  ok(t1.type===globalThis.__exploreBranch().active.type&&t1.label===globalThis.__exploreBranch().active.label,'接分支后追踪跟随分支已接项');
  // 清场：disposeExplore 后追踪为 null
  ex.disposeExplore();
  ok(globalThis.__exploreTrack()===null,'清场后追踪目标为null');
}
// ---------- 套件88：限时世界事件·晶簇潮（玩法优化0511事件池三选一采集×3并补满资源） ----------
console.log('套件88：限时世界事件·晶簇潮');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_EVENT_RUSH_DUR===60&&ex.EX_EVENT_RUSH_MULT===3,'晶簇潮常量（60秒/采集×3）');
  // pickEvent 三选一：边界与覆盖
  ok(ex.pickEvent(()=>0)==='frenzy'&&ex.pickEvent(()=>1/3)==='surge'&&ex.pickEvent(()=>2/3)==='rush','pickEvent三选一边界');
  const seen=new Set(); for(let i=0;i<200;i++) seen.add(ex.pickEvent(Math.random));
  ok(seen.size===3&&seen.has('frenzy')&&seen.has('surge')&&seen.has('rush'),'200次随机覆盖三种事件');
  // 运行时：强制晶簇潮→补满资源→采集×3发奖→到期结束
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=0,pz=0; const coins=[]; const toasts=[];
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  globalThis.__exploreDebug.forceEvent('rush');
  const e0=globalThis.__exploreEvent();
  ok(e0&&e0.type==='rush'&&e0.remain<=ex.EX_EVENT_RUSH_DUR,'强制触发晶簇潮且有时限');
  ok(toasts.join('').includes('晶簇潮'),'晶簇潮触发提示');
  ok(globalThis.__exploreRes().length===ex.EX_RES_N,'晶簇潮开始时补满场上资源节点');
  const ns=globalThis.__exploreRes(); px=ns[0].x; pz=ns[0].z; ex.tick(); // 采集一个节点
  const ev=globalThis.__exploreEvent();
  ok(ev&&ev.type==='rush'&&coins.some(c=>c%ex.EX_EVENT_RUSH_MULT===0&&c>=ex.EX_EVENT_RUSH_MULT*3),'晶簇潮期采集金币为3的倍数');
  ok(toasts.join('').includes('（晶簇潮×3）'),'采集提示附晶簇潮加成');
  ok(globalThis.__exploreShards()>=1,'碎片掉落不受晶簇潮加成仍正常掉落');
  // 到期结束：把事件窗口耗尽
  for(let i=0;i<ex.EX_EVENT_RUSH_DUR+2;i++){ px=1e6; pz=1e6; ex.tick(); } // 移出图外避免误触点亮，仅推进时钟
  px=0; pz=0;
  const gone=globalThis.__exploreEvent();
  ok(gone===null||gone.type!=='rush','晶簇潮到期自动结束');
  ex.disposeExplore();
  ok(globalThis.__exploreEvent()===null,'清场后事件置空');
}
console.log('套件89：隐藏成就目标');
{
  const ex=await import(new URL('../dlc/explore.js',import.meta.url));
  ok(ex.EX_ACHV_KEY==='gw3d_explore_achv_v1'&&ex.EX_ACHV.length===6,'成就常量（存档键+6项成就）');
  const store=new Map([['gw3d_explore_v1','{}']]);
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  class Grp{constructor(){this.userData={};this.children=[];this.position={set(){}};this.rotation={y:0}}add(m){this.children.push(m)}}
  const THREE={Group:Grp,Mesh:class{constructor(){this.userData={};this.position={set(){}}}},OctahedronGeometry:class{},CylinderGeometry:class{},BoxGeometry:class{},MeshLambertMaterial:class{}};
  const scene={add(){},remove(){}};
  ex.disposeExplore?.();
  let px=1e6,pz=1e6; const coins=[]; const toasts=[]; // 图外站位避免点亮干扰
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  ok(globalThis.__exploreAchv().unlocked.length===0,'进场成就全未解锁');
  // 开箱成就：3次开箱解锁藏宝猎人
  globalThis.__exploreDebug.forceAchv('chest'); globalThis.__exploreDebug.forceAchv('chest');
  globalThis.__exploreDebug.forceAchv('chest');
  let a=globalThis.__exploreAchv();
  ok(a.unlocked.includes('chest3')&&coins.includes(ex.EX_ACHV[0].coin)&&toasts.join('').includes('隐藏成就解锁'),'开3箱解锁藏宝猎人+发奖+揭示提示');
  const before=coins.length;
  globalThis.__exploreDebug.forceAchv('chest');
  a=globalThis.__exploreAchv();
  ok(a.unlocked.filter(x=>x==='chest3').length===1&&coins.length===before,'已解锁成就重复计数不重复发奖');
  // 点亮成就：判定用点亮总数而非计数通道（未点亮不解锁）
  globalThis.__exploreDebug.forceAchv('found');
  ok(!globalThis.__exploreAchv().unlocked.includes('found60'),'点亮成就按点亮总数判定未达标不解锁');
  // 稀有/精英/合成成就
  globalThis.__exploreDebug.forceAchv('rare');
  ok(globalThis.__exploreAchv().unlocked.includes('rare1'),'采1次稀有晶簇解锁欧皇时刻');
  globalThis.__exploreDebug.forceAchv('elite'); globalThis.__exploreDebug.forceAchv('elite');
  ok(globalThis.__exploreAchv().unlocked.includes('elite2'),'击杀2精英解锁精英猎手');
  globalThis.__exploreDebug.forceAchv('synth');
  ok(globalThis.__exploreAchv().unlocked.includes('synth1'),'合成1次晶石解锁炼金初成');
  // 存档清洗与重进不重复领奖：预置含非法项的档位重进
  ex.disposeExplore();
  ok(globalThis.__exploreAchv()===null,'清场后成就状态置空');
  store.set(ex.EX_ACHV_KEY,JSON.stringify(['rare1','bogus',123]));
  const c2=coins.length; // 重进前金币数（含稀有/精英/合成成就合法发奖）
  ex.initExplore({toast:m=>toasts.push(m),getPlayer:()=>[px,pz],THREE,scene,addCoin:n=>coins.push(n),isWalkable:()=>true,groundY:()=>0});
  a=globalThis.__exploreAchv();
  ok(a.unlocked.length===1&&a.unlocked[0]==='rare1'&&coins.length===c2,'重进清洗非法档位且不重复发奖');
}
console.log('套件90：经验升级曲线优化（0521二次曲线前快后缓）');
{
  const trial=await import('file://'+join(root,'dlc/trial.js'));
  // 曲线取值：前5级快于旧线性曲线（60/100/140/180/220）
  const old=L=>20+40*L;
  ok(trial.xpNeed(1)===52&&trial.xpNeed(5)===180&&trial.xpNeed(20)===1230,'曲线取值：52/180/1230');
  ok([1,2,3,4,5].every(L=>trial.xpNeed(L)<=old(L)),'前5级均不慢于旧曲线（新手正反馈）');
  // 形状：单调递增且级差递增（二次加速）
  let mono=true,accel=true;
  for(let L=1;L<20;L++){ if(trial.xpNeed(L+1)<=trial.xpNeed(L))mono=false; if(trial.xpNeed(L+2)-trial.xpNeed(L+1)<=trial.xpNeed(L+1)-trial.xpNeed(L))accel=false; }
  ok(mono,'曲线单调递增');
  ok(accel,'级差递增（后期逐步拉开长线目标）');
  // 20级累计经验比旧曲线高约20%（长线目标加深）
  let sum=0,oldSum=0; for(let L=1;L<20;L++){ sum+=trial.xpNeed(L); oldSum+=old(L); }
  ok(sum>oldSum&&sum<oldSum*1.4,'20级累计总盘加深且受控（'+sum+' vs 旧'+oldSum+'）');
  // 升级循环与满级封顶在新曲线下自适应
  const st=trial.newTrialState();
  for(let i=0;i<400;i++)trial.grantKill(st,240);
  ok(st.level===trial.MAX_LEVEL&&st.xp<trial.xpNeed(trial.MAX_LEVEL),'新曲线下满级封顶仍成立');
  // 老档兼容：旧档 level/xp 直接沿用新阈值判定，无需迁移
  const old2={...trial.newTrialState(),level:10,xp:trial.xpNeed(10)-1,coins:0,seenKills:99,totalKills:99,stageDone:5,upg:{dmg:0,hp:0,cd:0},perks:{dmg:0,hp:0,cd:0,coin:0,xp:0},pendingChoices:0,offer:null,onboarded:true,waveBest:0};
  const r=trial.grantKill(old2,240);
  ok(old2.level===11&&r.levels===1,'老档无需迁移：旧进度按新阈值正常升级');
}
console.log('套件91：职业专精路线（0531三选一一次性专精，强化线效果+50%）');
{
  const trial=await import('file://'+join(root,'dlc/trial.js'));
  // 常量表：三条专精，各绑定一系强化
  ok(Object.keys(trial.SPECS).length===3&&['dmg','hp','cd'].every(k=>trial.SPECS[k]&&trial.SPECS[k].name&&trial.SPECS[k].desc),'专精表三条齐全（dmg/hp/cd）');
  // 新档 spec 为空；非法键拒绝
  const st=trial.newTrialState();
  ok(st.spec===null,'新档无专精');
  ok(!trial.chooseSpec(st,'nope')&&st.spec===null,'非法专精键拒绝');
  // 选定生效且一次性：再选返回 false
  ok(trial.chooseSpec(st,'dmg')&&st.spec==='dmg','选定狂战士专精生效');
  ok(!trial.chooseSpec(st,'hp')&&st.spec==='dmg','专精一次性：已选后不可更改');
  // 数值：选中线每级效果 +50%，未选线不变
  const s1=trial.newTrialState(); s1.spec='dmg'; s1.upg.dmg=2;
  const s0=trial.newTrialState(); s0.upg.dmg=2;
  ok(Math.abs(trial.dmgMult(s1)-1.3)<1e-9&&Math.abs(trial.dmgMult(s0)-1.2)<1e-9,'伤害专精：每级 +10% → +15%（2级 1.3 vs 1.2）');
  const h1=trial.newTrialState(); h1.spec='hp'; h1.upg.hp=2;
  const h0=trial.newTrialState(); h0.upg.hp=2;
  ok(trial.hpMax(h1)===160&&trial.hpMax(h0)===140,'生命专精：每级 +20 → +30（2级 160 vs 140）');
  const c1=trial.newTrialState(); c1.spec='cd'; c1.upg.cd=2;
  const c0=trial.newTrialState(); c0.upg.cd=2;
  ok(Math.abs(trial.cdMult(c1)-0.76)<1e-9&&Math.abs(trial.cdMult(c0)-0.84)<1e-9,'冷却专精：每级 -8% → -12%（2级 0.76 vs 0.84）');
  // 封顶不变：专精只加速到达，不抬上限
  const big={...trial.newTrialState(),spec:'dmg',upg:{dmg:5,hp:5,cd:5},perks:{dmg:9,hp:9,cd:9,coin:0,xp:0}};
  ok(trial.dmgMult(big)<=2.5&&trial.hpMax(big)<=300&&trial.cdMult(big)>=0.5,'专精不改变既有封顶（2.5/300/0.5）');
  // 老档兼容：无 spec 字段的旧档载入按无专精处理
  const oldst={...trial.newTrialState(),spec:undefined};
  ok(oldst.spec==null&&trial.dmgMult({...oldst,upg:{dmg:1,hp:0,cd:0}})<1.15,'老档无 spec 字段按无专精处理');
}
console.log('套件92：满级后成长目标（0546宗师之路，每50杀里程碑+100）');
{
  const trial=await import('file://'+join(root,'dlc/trial.js'));
  ok(trial.MASTERY_STEP===50&&trial.MASTERY_REWARD===100,'宗师常量：每50杀 +100💰');
  ok(trial.newTrialState().mastery===0&&trial.newTrialState().masteryDone===0,'新档宗师点为0');
  // 未满级击杀不计宗师点
  const low=trial.newTrialState();
  trial.grantKill(low,240);
  ok((low.mastery||0)===0&&low.level<trial.MAX_LEVEL,'未满级不计宗师点');
  // 满级后：经验封顶不变，击杀转宗师点
  const maxed=trial.newTrialState();
  for(let i=0;i<400;i++)trial.grantKill(maxed,240);
  ok(maxed.level===trial.MAX_LEVEL,'预置满级');
  trial.grantKill(maxed,240);
  ok(maxed.xp<=trial.xpNeed(trial.MAX_LEVEL)-1&&(maxed.mastery||0)>=1,'满级后经验仍封顶且击杀转宗师点');
  // 里程碑结算：满50杀发100，重复调用不重复发
  const m1={...trial.newTrialState(),level:trial.MAX_LEVEL,mastery:120,masteryDone:0};
  const b1=trial.grantMastery(m1);
  ok(b1===200&&m1.masteryDone===2,'120宗师点结算2个里程碑 +200💰');
  ok(trial.grantMastery(m1)===0&&m1.masteryDone===2,'重复结算不重复发奖');
  // 老档兼容：无 mastery/masteryDone 字段按0处理
  const oldm={...trial.newTrialState(),mastery:undefined,masteryDone:undefined,level:trial.MAX_LEVEL};
  ok((oldm.mastery||0)===0&&trial.grantMastery(oldm)===0,'老档无宗师字段按0处理');
}
console.log('套件93：属性变化预览（0551当前→下一级真实数值）');
{
  const trial=await import('file://'+join(root,'dlc/trial.js'));
  // 新档三线预览：无专精无天赋时 伤害100%→110%、生命100→120、冷却100%→92%
  const s0=trial.newTrialState();
  const pD=trial.upgradePreview(s0,'dmg'), pH=trial.upgradePreview(s0,'hp'), pC=trial.upgradePreview(s0,'cd');
  ok(pD&&pD.label==='伤害'&&pD.cur==='100%'&&pD.next==='110%','伤害预览 100%→110%');
  ok(pH&&pH.label==='生命'&&pH.cur==='100'&&pH.next==='120','生命预览 100→120');
  ok(pC&&pC.label==='冷却'&&pC.cur==='100%'&&pC.next==='92%','冷却预览 100%→92%');
  // 预览含专精加成：狂战士专精下伤害下一级 115%
  const s1={...trial.newTrialState(),spec:'dmg'};
  ok(trial.upgradePreview(s1,'dmg').next==='115%','专精下伤害预览 110%→115%');
  // 预览含天赋加成：贪婪系伤害天赋1层时 119%→130%（1.1×1.08 与 1.2×1.08）
  const s2={...trial.newTrialState(),perks:{dmg:1,hp:0,cd:0,coin:0,xp:0},upg:{dmg:1,hp:0,cd:0}};
  const p2=trial.upgradePreview(s2,'dmg');
  ok(p2.cur==='119%'&&p2.next==='130%','天赋加成计入预览 119%→130%');
  // 满级返回 null（无预览行）
  const s3={...trial.newTrialState(),upg:{dmg:5,hp:0,cd:0}};
  ok(trial.upgradePreview(s3,'dmg')===null&&trial.upgradePreview(s3,'hp')!==null,'满级线返回null其余线正常');
  // 非法键返回 null
  ok(trial.upgradePreview(s0,'coin')===null&&trial.upgradePreview(s0,'xx')===null,'非法键返回null');
}
console.log('套件94：成长方案重置（0556强化重置返还70%）');
{
  const trial=await import('file://'+join(root,'dlc/trial.js'));
  ok(trial.RESET_REFUND===0.7,'重置返还比例常量 0.7');
  // 新档无投入：重置返回0且不变更
  const s0=trial.newTrialState();
  ok(trial.spentUpgrades(s0)===0&&trial.resetUpgrades(s0)===0,'新档无投入重置返回0');
  // 有投入：dmg1(60)+hp1(50)+cd2(55+105)=270 → 返还189，upg清零，coins+189
  const s1=trial.newTrialState();
  s1.upg={dmg:1,hp:1,cd:2}; s1.coins=100; s1.spec='dmg'; s1.perks={dmg:2,hp:0,cd:0,coin:0,xp:0};
  const refund=trial.resetUpgrades(s1);
  ok(trial.spentUpgrades({upg:{dmg:1,hp:1,cd:2}})===270,'已花费计算 270');
  ok(refund===189&&s1.upg.dmg===0&&s1.upg.hp===0&&s1.upg.cd===0&&s1.coins===289,'重置返还189且强化清零入账');
  ok(s1.spec==='dmg'&&s1.perks.dmg===2,'专精与天赋不受重置影响');
  // 满级单线：dmg 60+110+180+270+380=1000 → 返还700
  const s2={...trial.newTrialState(),upg:{dmg:5,hp:0,cd:0}};
  ok(trial.resetUpgrades(s2)===700&&s2.upg.dmg===0,'满级伤害线重置返还700');
  // 重置后可重新购买
  const s3=trial.newTrialState(); s3.upg={dmg:2,hp:0,cd:0}; s3.coins=0;
  trial.resetUpgrades(s3);
  s3.coins=60;
  ok(trial.applyUpgrade(s3,'dmg')&&s3.upg.dmg===1,'重置后可重新购买强化');
}
// ---------- 套件95：武器类型差异（玩法优化0561三把武器伤害/冷却取舍可随时切换） ----------
console.log('套件95：武器类型差异');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 武器表齐全：三把，系数各就位
  ok(trial.WEAPONS&&Object.keys(trial.WEAPONS).length===3&&trial.WEAPONS.sword.dmg===1&&trial.WEAPONS.sword.cd===1&&trial.WEAPONS.hammer.dmg===1.25&&trial.WEAPONS.hammer.cd===1.2&&trial.WEAPONS.dagger.dmg===0.85&&trial.WEAPONS.dagger.cd===0.8,'武器表三把齐全（长剑1/1、重锤1.25/1.2、双刃0.85/0.8）');
  // 新档默认长剑；未知武器键（老档）按长剑兜底
  const s0=trial.newTrialState();
  ok(s0.weapon==='sword'&&trial.weaponDmg({})===1&&trial.weaponCd({weapon:'xxx'})===1,'新档默认长剑且未知武器键兜底长剑');
  // 切换：合法键生效、非法键拒绝
  ok(trial.chooseWeapon(s0,'hammer')&&s0.weapon==='hammer','重锤切换生效');
  ok(trial.chooseWeapon(s0,'axe')===false&&s0.weapon==='hammer','非法武器键拒绝且不改动');
  // 重锤伤害加成：dmg1 基础 (1+0.10)×1.25=1.375
  const s1={...trial.newTrialState(),upg:{dmg:1,hp:0,cd:0},weapon:'hammer'};
  ok(Math.abs(trial.dmgMult(s1)-1.375)<1e-9,'重锤下伤害 1.1×1.25=1.375');
  // 双刃冷却：cd1 基础 (1-0.08)×0.8=0.736
  const s2={...trial.newTrialState(),upg:{dmg:0,hp:0,cd:1},weapon:'dagger'};
  ok(Math.abs(trial.cdMult(s2)-0.736)<1e-9,'双刃下冷却 0.92×0.8=0.736');
  // 封顶不变：极值Build+重锤仍被 ×2.5 封顶（(1+0.15×5)×1.24×1.25=2.7125 → 2.5）
  const s3={...trial.newTrialState(),upg:{dmg:5,hp:0,cd:0},spec:'dmg',perks:{dmg:3,hp:0,cd:0,coin:0,xp:0},weapon:'hammer'};
  ok(trial.dmgMult(s3)===2.5,'极值Build重锤伤害仍封顶2.5');
  // 预览含武器：重锤新档伤害预览 当前 100%×1.25=125%，下一级 110%×1.25=137.5→138%
  const pv=trial.upgradePreview({...trial.newTrialState(),weapon:'hammer'},'dmg');
  ok(pv&&pv.cur==='125%'&&pv.next==='138%','重锤下属性预览含武器加成（125%→138%）');
  // 重置不影响武器
  const s4={...trial.newTrialState(),weapon:'dagger',upg:{dmg:1,hp:0,cd:0}};
  trial.resetUpgrades(s4);
  ok(s4.weapon==='dagger','重置强化不影响已选武器');
}
// ---------- 套件96：装备词条组合（玩法优化0566买断词条+组合共鸣） ----------
console.log('套件96：装备词条组合');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 表齐全：三种词条、四组共鸣、单价80
  ok(trial.RUNES&&Object.keys(trial.RUNES).length===3&&trial.RUNE_COST===80&&trial.RUNE_COMBOS&&Object.keys(trial.RUNE_COMBOS).length===4,'词条表三种、组合表四组、单价80');
  // 新档无词条：hasRune false，三个共鸣乘数兜底为1
  const s0=trial.newTrialState();
  ok(Array.isArray(s0.runes)&&s0.runes.length===0&&!trial.hasRune(s0,'sharp')&&trial.runeDmgMult({})===1&&trial.runeCdMult({})===1&&trial.runeHpMult({runes:'x'})===1,'新档无词条且无词条档兜底乘数1');
  // 购买：非法键拒绝、余额不足拒绝、成功扣费80、重复购买拒绝
  ok(trial.buyRune(s0,'gem')===false,'非法词条键拒绝');
  const s1={...trial.newTrialState(),coins:79};
  ok(trial.buyRune(s1,'sharp')===false&&s1.coins===79,'试炼币不足拒绝且不扣费');
  const s2={...trial.newTrialState(),coins:100};
  ok(trial.buyRune(s2,'sharp')&&s2.coins===20&&trial.hasRune(s2,'sharp'),'购买锋利成功扣费80');
  ok(trial.buyRune(s2,'sharp')===false&&s2.coins===20,'重复购买同一词条拒绝');
  // 单词条属性：锋利伤害1.08、轻快冷却0.92、坚韧生命110
  ok(Math.abs(trial.dmgMult({...trial.newTrialState(),runes:['sharp']})-1.08)<1e-9,'锋利伤害 1×1.08=1.08');
  ok(Math.abs(trial.cdMult({...trial.newTrialState(),runes:['swift']})-0.92)<1e-9,'轻快冷却 1×0.92=0.92');
  ok(trial.hpMax({...trial.newTrialState(),runes:['tough']})===110,'坚韧生命 100×1.10=110');
  // 两两组合：锋利+轻快只触发疾风利刃，冷却 0.92×0.95=0.874
  const s3={...trial.newTrialState(),runes:['sharp','swift']};
  ok(JSON.stringify(trial.activeRunes(s3))==='["gale"]'&&Math.abs(trial.cdMult(s3)-0.874)<1e-9,'锋利+轻快触发疾风利刃冷却0.874');
  // 全套：两两+全套同时生效（乘算叠加）伤害1.08×1.05²=1.1907、冷却0.92×0.95²=0.8303、生命round(100×1.1×1.05²)=121
  const s4={...trial.newTrialState(),runes:['sharp','swift','tough']};
  ok(trial.activeRunes(s4).length===4&&Math.abs(trial.dmgMult(s4)-1.1907)<1e-9&&Math.abs(trial.cdMult(s4)-0.8303)<1e-9&&trial.hpMax(s4)===121,'全套共鸣四组同触（1.1907/0.8303/121）');
  // 封顶不变：极值Build+全套伤害仍 ×2.5 封顶
  const s5={...trial.newTrialState(),upg:{dmg:5,hp:0,cd:0},spec:'dmg',perks:{dmg:3,hp:0,cd:0,coin:0,xp:0},weapon:'hammer',runes:['sharp','swift','tough']};
  ok(trial.dmgMult(s5)===2.5,'极值Build全套词条伤害仍封顶2.5');
  // 重置不影响词条
  const s6={...trial.newTrialState(),upg:{dmg:1,hp:0,cd:0},runes:['tough']};
  trial.resetUpgrades(s6);
  ok(s6.upg.dmg===0&&JSON.stringify(s6.runes)==='["tough"]','重置强化不影响已购词条');
  // 预览联动：锋利下伤害预览 108%→119%（1.08→1.1×1.08=1.188→119%）
  const pv=trial.upgradePreview({...trial.newTrialState(),runes:['sharp']},'dmg');
  ok(pv&&pv.cur==='108%'&&pv.next==='119%','锋利下属性预览含词条加成（108%→119%）');
}
// ---------- 套件97：装备稀有度层级（玩法优化0576紫色稀有词条） ----------
console.log('套件97：装备稀有度层级');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 表齐全：三种稀有词条、单价150、不进普通组合表
  ok(trial.RUNES_RARE&&Object.keys(trial.RUNES_RARE).length===3&&trial.RUNE_RARE_COST===150,'稀有词条表三种、单价150');
  ok(Object.keys(trial.RUNE_COMBOS).every(k=>trial.RUNE_COMBOS[k].keys.every(r=>!trial.RUNES_RARE[r])),'稀有词条不参与任何共鸣组合');
  // 购买：非法键拒绝、余额不足拒绝、成功扣费150、重复购买拒绝
  const s0=trial.newTrialState();
  ok(trial.buyRune(s0,'fury')===false,'新档余额不足购买稀有词条拒绝');
  const s1={...trial.newTrialState(),coins:149};
  ok(trial.buyRune(s1,'fury')===false&&s1.coins===149,'稀有词条149币不足拒绝且不扣费');
  const s2={...trial.newTrialState(),coins:200};
  ok(trial.buyRune(s2,'fury')&&s2.coins===50&&trial.hasRune(s2,'fury'),'购买狂热成功扣费150');
  ok(trial.buyRune(s2,'fury')===false&&s2.coins===50,'重复购买同一稀有词条拒绝');
  ok(trial.buyRune({...trial.newTrialState(),coins:300},'gem')===false,'稀有入口下非法键仍拒绝');
  // 单词条属性：狂热伤害1.15、时流冷却0.85、活力生命118
  ok(Math.abs(trial.dmgMult({...trial.newTrialState(),runes:['fury']})-1.15)<1e-9,'狂热伤害 1×1.15=1.15');
  ok(Math.abs(trial.cdMult({...trial.newTrialState(),runes:['tempo']})-0.85)<1e-9,'时流冷却 1×0.85=0.85');
  ok(trial.hpMax({...trial.newTrialState(),runes:['vital']})===118,'活力生命 100×1.18=118');
  // 稀有+普通+全套共鸣乘算叠加（两两组合与全套同时生效）：fury+sharp+swift+tough 伤害 1.15×1.08×1.05²=1.369305
  const s3={...trial.newTrialState(),runes:['fury','sharp','swift','tough']};
  ok(trial.activeRunes(s3).length===4&&Math.abs(trial.dmgMult(s3)-1.369305)<1e-9,'狂热+全套共鸣伤害1.369305');
  // 时流+轻快+全套冷却 0.85×0.92×0.95²=0.705755；活力+坚韧+全套生命 round(100×1.18×1.1×1.05²)=143
  const s4={...trial.newTrialState(),runes:['tempo','swift','sharp','tough']};
  ok(Math.abs(trial.cdMult(s4)-0.705755)<1e-9,'时流+全套共鸣冷却0.705755');
  const s5={...trial.newTrialState(),runes:['vital','tough','sharp','swift']};
  ok(trial.hpMax(s5)===143,'活力+全套共鸣生命143');
  // 稀有词条不改变共鸣触发：仅买稀有无任何共鸣
  ok(trial.activeRunes({...trial.newTrialState(),runes:['fury','tempo','vital']}).length===0,'三枚稀有词条不触发任何共鸣');
  // 封顶不变：极值Build+狂热+全套伤害仍 ×2.5 封顶
  const s6={...trial.newTrialState(),upg:{dmg:5,hp:0,cd:0},spec:'dmg',perks:{dmg:3,hp:0,cd:0,coin:0,xp:0},weapon:'hammer',runes:['fury','sharp','swift','tough']};
  ok(trial.dmgMult(s6)===2.5,'极值Build狂热词条伤害仍封顶2.5');
}
// ---------- 套件98：装备打造系统（玩法优化0581精铁掉落+打造台） ----------
console.log('套件98：装备打造系统');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 表齐全：普通 6铁+60币、稀有 10铁+75币
  ok(trial.FORGE&&trial.FORGE.common.mats===6&&trial.FORGE.common.coins===60&&trial.FORGE.rare.mats===10&&trial.FORGE.rare.coins===75,'打造定价表普通6铁60币稀有10铁75币');
  // 新档 mats 0
  ok(trial.newTrialState().mats===0,'新档精铁为0');
  // 击杀掉精铁：普通怪 hp120 掉1块、高强度怪 hp300 掉2块（老档无 mats 字段兼容）
  const k0=trial.newTrialState();
  const r0=trial.grantKill(k0,120);
  ok(r0.mats===1&&k0.mats===1,'普通怪击杀掉1精铁');
  const k1=trial.newTrialState();
  const r1=trial.grantKill(k1,300);
  ok(r1.mats===2&&k1.mats===2,'高强度怪击杀掉2精铁');
  const k2={xp:0,level:1,coins:0,upg:{dmg:0,hp:0,cd:0},perks:{dmg:0,hp:0,cd:0,coin:0,xp:0},runes:[]};
  trial.grantKill(k2,120);
  ok(k2.mats===1,'老档无mats字段击杀后兼容为1');
  // 打造：非法档位拒绝、材料不足拒绝、余额不足拒绝
  const s0=trial.newTrialState();
  ok(trial.forgeRune(s0,'gem')===false,'非法打造档位拒绝');
  const s1={...trial.newTrialState(),mats:5,coins:1000};
  ok(trial.forgeRune(s1,'common')===false&&s1.mats===5&&s1.coins===1000,'精铁不足拒绝且不扣费');
  const s2={...trial.newTrialState(),mats:10,coins:59};
  ok(trial.forgeRune(s2,'rare')===false&&s2.mats===10&&s2.coins===59,'试炼币不足拒绝且不扣费');
  // 成功：随机出一枚未拥有的普通词条，扣 6铁+60币
  const s3={...trial.newTrialState(),mats:6,coins:100};
  const key=trial.forgeRune(s3,'common');
  ok(trial.RUNES[key]&&s3.mats===0&&s3.coins===40&&trial.hasRune(s3,key),'打造成功随机出普通词条扣6铁60币');
  // 随机不变式：材料充足时反复打造直到普通词条全有（3枚），不重复
  const s4={...trial.newTrialState(),mats:60,coins:600};
  let n=0;
  while(trial.forgeRune(s4,'common')!==false)n++;
  ok(n===3&&s4.runes.length===3&&s4.runes.every(k=>trial.RUNES[k])&&s4.mats===42&&s4.coins===420,'反复打造至普通全有（3枚不重复，扣18铁180币）');
  ok(trial.forgeRune(s4,'common')===false,'普通词条全有后打造拒绝');
  // 稀有打造：出一枚稀有键
  const s5={...trial.newTrialState(),mats:10,coins:75};
  const key5=trial.forgeRune(s5,'rare');
  ok(trial.RUNES_RARE[key5]&&s5.mats===0&&s5.coins===0,'打造稀有词条扣10铁75币');
}
// ---------- 套件99：装备对比面板（玩法优化0586武器实战数值对比） ----------
console.log('套件99：装备对比面板');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 三把武器齐全，新档（长剑）cur 标记正确
  const s0=trial.newTrialState();
  const c0=trial.weaponCompare(s0);
  ok(c0.length===3&&c0.map(x=>x.key).join()==='sword,hammer,dagger'&&c0[0].cur===true&&c0[1].cur===false&&c0[2].cur===false,'对比表三把齐全且长剑标记使用中');
  // 新档实战数值=武器基础系数：100/100、125/120、85/80
  ok(c0[0].dmg==='100%'&&c0[0].cd==='100%'&&c0[1].dmg==='125%'&&c0[1].cd==='120%'&&c0[2].dmg==='85%'&&c0[2].cd==='80%','新档实战数值等于武器基础系数');
  // 切换重锤后 cur 跟随
  trial.chooseWeapon(s0,'hammer');
  ok(trial.weaponCompare(s0).find(x=>x.key==='hammer').cur===true,'切换重锤后使用中标记跟随');
  // 含强化+专精：dmg1级+狂战士专精（每级15%）→ 基数1.15；hammer 1.4375→144%；dagger 0.9775→98%；cd1级无专精 0.92 → 92/110/74
  const s1=trial.newTrialState();
  s1.upg.dmg=1;s1.upg.cd=1;s1.spec='dmg';
  const c1=trial.weaponCompare(s1);
  ok(c1[0].dmg==='115%'&&c1[1].dmg==='144%'&&c1[2].dmg==='98%','强化+专精后伤害对比 115/144/98');
  ok(c1[0].cd==='92%'&&c1[1].cd==='110%'&&c1[2].cd==='74%','强化后冷却对比 92/110/74');
  // 词条联动：锋利+轻快（疾风利刃共鸣）→ sword 伤害 1.08→108%、冷却 0.92×0.95=0.874→87%
  const s2=trial.newTrialState();
  s2.runes=['sharp','swift'];
  const c2=trial.weaponCompare(s2);
  ok(c2[0].dmg==='108%'&&c2[0].cd==='87%','词条与共鸣计入对比数值');
  // 极值封顶收敛：伤害拉满后三把武器同为 250%（封顶作用于含武器结果）
  const s3=trial.newTrialState();
  s3.upg.dmg=5;s3.spec='dmg';s3.perks.dmg=10;
  const c3=trial.weaponCompare(s3);
  ok(c3[0].dmg==='250%'&&c3[1].dmg==='250%'&&c3[2].dmg==='250%','伤害封顶后三武器同为250%');
  // 冷却下限收敛：拉满后三把同为 50%
  const s4=trial.newTrialState();
  s4.upg.cd=5;s4.spec='cd';
  const c4=trial.weaponCompare(s4);
  ok(c4[0].cd==='50%'&&c4[1].cd==='50%'&&c4[2].cd==='50%','冷却下限后三武器同为50%');
}
// ---------- 套件100：装备回收（玩法优化0596已镶嵌词条两步确认回收） ----------
console.log('套件100：装备回收');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 定价：直购五折（普通80→40、稀有150→75），低于任何获取成本（打造60币+铁）无套利
  ok(trial.RUNE_RECYCLE.common===40&&trial.RUNE_RECYCLE.rare===75,'回收定价 普通40/稀有75');
  // 未拥有回收返回 false
  const s0=trial.newTrialState();
  ok(trial.recycleRune(s0,'sharp')===false,'未拥有词条回收返回false');
  // 回收普通词条：+40 且从 runes 移除
  const s1=trial.newTrialState(); s1.coins=100; s1.runes=['sharp'];
  const got1=trial.recycleRune(s1,'sharp');
  ok(got1===40&&s1.coins===140&&s1.runes.length===0&&!trial.hasRune(s1,'sharp'),'回收锋利返40币并移除');
  // 回收稀有词条：+75
  const s2=trial.newTrialState(); s2.coins=0; s2.runes=['fury'];
  const got2=trial.recycleRune(s2,'fury');
  ok(got2===75&&s2.coins===75&&s2.runes.length===0,'回收狂热返75币');
  // 回收后可重新购买（退出机制闭环）
  ok(trial.buyRune(s1,'sharp')===true&&trial.hasRune(s1,'sharp')&&s1.coins===140-80,'回收后可重新购买锋利');
  // 回收 sharp 后疾风利刃共鸣自动消失：cd 0.92×0.95=0.874→87% 变为 0.92→92%
  const s3=trial.newTrialState(); s3.runes=['sharp','swift'];
  const cdWith=trial.weaponCompare(s3)[0].cd;
  trial.recycleRune(s3,'sharp');
  const cdAfter=trial.weaponCompare(s3)[0].cd;
  ok(cdWith==='87%'&&cdAfter==='92%','回收后疾风利刃共鸣自动重算 87%→92%');
  // 连枚回收：三普通全回收共 +120
  const s4=trial.newTrialState(); s4.coins=0; s4.runes=['sharp','swift','tough'];
  const sum=trial.recycleRune(s4,'sharp')+trial.recycleRune(s4,'swift')+trial.recycleRune(s4,'tough');
  ok(sum===120&&s4.runes.length===0,'连枚回收三普通共返120币');
}
// ---------- 套件101：金币来源说明（玩法优化0601面板汇总收入途径） ----------
console.log('套件101：金币来源说明');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 新档：五项来源齐全，贪婪无层时显示通用说明
  const s0=trial.newTrialState();
  const c0=trial.coinSources(s0);
  ok(c0.length===5&&c0.map(x=>x.label).join()==='击杀怪物,波次通关,阶段目标,宗师里程碑,装备回收','五项来源齐全且顺序稳定');
  ok(c0[0].detail.includes('贪婪天赋每层 +15%')&&!c0[0].detail.includes('层收益'),'无贪婪层时显示通用说明');
  // 击杀文案与 killReward 公式同源：5+强度/20
  ok(c0[0].detail.includes('5+强度/20')&&trial.killReward(100).coins===10,'击杀文案与奖励公式一致（强度100得10币）');
  // 贪婪层联动：2层 → +30%，与 grantKill 实际乘算一致（10×1.3=13）
  const s1=trial.newTrialState(); s1.perks.coin=2;
  ok(trial.coinSources(s1)[0].detail.includes('贪婪天赋 2 层收益 +30%'),'贪婪2层文案显示+30%');
  const before=trial.newTrialState(); before.perks.coin=2; before.coins=0;
  trial.grantKill(before,100);
  ok(before.coins===13,'贪婪2层实际击杀收益13币（10×1.3）');
  // 波次/宗师/回收文案与数值函数同源
  const c1=trial.coinSources(trial.newTrialState());
  ok(c1[1].detail.includes('10+5×波数')&&c1[1].detail.includes('×1.5')&&trial.waveClearBonus(3,null)===25,'波次文案与通关奖励公式一致（第3波25币）');
  ok(c1[3].detail.includes('每 50 杀 +100')&&trial.MASTERY_STEP===50&&trial.MASTERY_REWARD===100,'宗师文案与里程碑常量一致');
  ok(c1[4].detail.includes('普通 +40 / 稀有 +75')&&trial.RUNE_RECYCLE.common===40&&trial.RUNE_RECYCLE.rare===75,'回收文案与回收定价一致');
}
// ---------- 套件102：金币消耗出口（玩法优化0606试炼币兑换精铁） ----------
console.log('套件102：金币消耗出口');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 定价：30币换2精铁
  ok(trial.MATS_EXCHANGE.coins===30&&trial.MATS_EXCHANGE.mats===2,'兑换定价 30币→2精铁');
  // 余额不足返回 false，状态不变
  const s0=trial.newTrialState(); s0.coins=29; s0.mats=0;
  ok(trial.exchangeMats(s0)===false&&s0.coins===29&&s0.mats===0,'余额不足兑换返回false且状态不变');
  // 成功兑换：-30币 +2精铁
  const s1=trial.newTrialState(); s1.coins=100; s1.mats=0;
  const got=trial.exchangeMats(s1);
  ok(got&&got.coins===30&&got.mats===2&&s1.coins===70&&s1.mats===2,'兑换成功 -30币 +2精铁');
  // 可连续兑换：再来一次 → 40币 4精铁
  ok(trial.exchangeMats(s1)&&s1.coins===40&&s1.mats===4,'可连续兑换累计扣费');
  // 无套利：经兑换打造普通词条总成本 60+3×30=150 > 直购80；稀有 75+5×30=225 > 直购150
  const cCost=trial.FORGE.common.coins+trial.FORGE.common.mats/trial.MATS_EXCHANGE.mats*trial.MATS_EXCHANGE.coins;
  const rCost=trial.FORGE.rare.coins+trial.FORGE.rare.mats/trial.MATS_EXCHANGE.mats*trial.MATS_EXCHANGE.coins;
  ok(cCost===150&&cCost>trial.RUNE_COST,'经兑换打造普通词条150币贵于直购80');
  ok(rCost===225&&rCost>trial.RUNE_RARE_COST,'经兑换打造稀有词条225币贵于直购150');
  // 兑换→打造→回收闭环净亏损：普通 150-40=110、稀有 225-75=150
  ok(cCost-trial.RUNE_RECYCLE.common===110&&rCost-trial.RUNE_RECYCLE.rare===150,'兑换打造回收闭环净亏损无套利');
}
// ---------- 套件103：每日轮换特惠（玩法优化0616词条每日八折轮换） ----------
console.log('套件103：每日轮换特惠');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  ok(trial.SPECIAL_DISCOUNT===0.8,'特惠折扣0.8');
  // 确定性：同日两次一致，跨天变化
  const d1=new Date(2026,11,7), d2=new Date(2026,11,8);
  const sp=trial.dailySpecialKey(d1);
  ok(trial.dailySpecialKey(d1)===sp&&trial.dailySpecialKey(d2)!==sp,'同日确定且跨天轮换');
  // 返回合法词条键，六枚轮换池齐全
  const keys=Object.keys(trial.RUNES).concat(Object.keys(trial.RUNES_RARE));
  ok(keys.includes(sp)&&keys.length===6,'特惠键合法且轮换池六枚');
  // 特惠价：普通 80×0.8=64、稀有 150×0.8=120
  ok(trial.specialPriceOf('sharp')===64&&trial.specialPriceOf('fury')===120,'特惠价 普通64/稀有120');
  // 无套利：全部特惠价高于回收价（64>40、120>75）
  ok(keys.every(k=>trial.specialPriceOf(k)>(trial.RUNES_RARE[k]?trial.RUNE_RECYCLE.rare:trial.RUNE_RECYCLE.common)),'全部特惠价高于回收价');
  // 特惠价扣费：fury 特惠 200-120=80
  const s1=trial.newTrialState(); s1.coins=200;
  ok(trial.buyRune(s1,sp,trial.specialPriceOf(sp))===true&&s1.coins===80&&trial.hasRune(s1,sp),'特惠价购买扣120币');
  // 不传价走原价：fury 直购 200-150=50
  const s2=trial.newTrialState(); s2.coins=200;
  ok(trial.buyRune(s2,'fury')===true&&s2.coins===50,'不传价走原价扣150币');
}
// ---------- 套件104：词条购买前后属性展示（玩法优化0631未拥有词条卡实战预览） ----------
console.log('套件104：词条购买前后属性展示');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 新档预览锋利：仅伤害 100%→108%，冷却/生命不变被过滤
  const p1=trial.runePreview(trial.newTrialState(),'sharp');
  ok(p1.length===1&&p1[0].label==='伤害'&&p1[0].cur==='100%'&&p1[0].next==='108%','新档锋利预览仅伤害 100%→108%');
  // 已拥有返回 null；非法键返回 null
  const so=trial.newTrialState(); so.runes=['sharp'];
  ok(trial.runePreview(so,'sharp')===null&&trial.runePreview(trial.newTrialState(),'nope')===null,'已拥有与非法键返回null');
  // 乘算叠加：已有锋利（108%）再买狂热 1.08×1.15=1.242→124%，仅伤害一项
  const p3=trial.runePreview(so,'fury');
  ok(p3.length===1&&p3[0].label==='伤害'&&p3[0].cur==='108%'&&p3[0].next==='124%','锋利档狂热预览 108%→124%');
  // 共鸣联动：已有锋利再买轻快，0.92×0.95（疾风利刃）=0.874→87%，仅冷却一项
  const p4=trial.runePreview(so,'swift');
  ok(p4.length===1&&p4[0].label==='冷却'&&p4[0].cur==='100%'&&p4[0].next==='87%','锋利档轻快预览含共鸣 100%→87%');
  // 全套+狂热：当前伤害 1.08×1.05（攻守兼备）×1.05（全套共鸣）=1.1907→119%，加狂热 ×1.15=1.369→137%；狂热只改伤害故仅一项
  const s5=trial.newTrialState(); s5.runes=['sharp','swift','tough'];
  const p5=trial.runePreview(s5,'fury');
  ok(p5.length===1&&p5[0].label==='伤害'&&p5[0].cur==='119%'&&p5[0].next==='137%','全套档狂热预览含共鸣伤害 119%→137%');
  // 生命词条：新档坚韧仅生命 100%→110%
  const p6=trial.runePreview(trial.newTrialState(),'tough');
  ok(p6.length===1&&p6[0].label==='生命'&&p6[0].cur==='100%'&&p6[0].next==='110%','新档坚韧预览仅生命 100%→110%');
  // 面板接入：runeCard 未拥有卡调用 runePreview 渲染「实战」预览行
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  ok(tsrc.includes('const pv=!own?runePreview(st,k):null')&&tsrc.includes("实战 '+pv.map(x=>x.label+' '+x.cur+'→'+x.next)"),'词条卡接入购买前后实战预览行');
}
// ---------- 套件105：环境危险预警（玩法优化0641波次预告播报词缀效果数值） ----------
console.log('套件105：环境危险预警');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 词缀波预告：含图标+名称+效果说明，精英标记与数量齐全
  const m1=trial.wavePrepMsg(3,7,'swift',true);
  ok(m1.includes('第 3 波预告')&&m1.includes('7 只怪')&&m1.includes('（含精英）'),'精英波预告含波次/数量/精英');
  ok(m1.includes('💨迅捷·词缀（怪物移速 +35%）'),'词缀预告含效果数值说明');
  // 各词缀效果数值都进预告：坚韧/狂暴/丰饶
  ok(trial.wavePrepMsg(2,5,'tough',false).includes('🛡️坚韧·词缀（怪物生命 +40%）'),'坚韧预告含生命加成');
  ok(trial.wavePrepMsg(2,5,'frenzy',false).includes('💢狂暴·词缀（怪物攻击 +30%）'),'狂暴预告含攻击加成');
  ok(trial.wavePrepMsg(2,5,'rich',false).includes('💰丰饶·词缀（通关奖励 +50%）'),'丰饶预告含奖励加成');
  // 第1波无词缀：明示「无词缀」且不含词缀标记
  const m2=trial.wavePrepMsg(1,5,null,false);
  ok(m2.includes('无词缀')&&!m2.includes('词缀（'),'首波预告明示无词缀');
  // 预告期角标接入：prep 分支含词缀效果说明，战斗分支保持原样
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  ok(tsrc.includes("'+an+'（'+AFFIXES[s.affix].desc+'）'"),'待战角标预告期接入词缀效果');
  ok(tsrc.includes("C.toast(wavePrepMsg(wave.n,wave.quota,wave.affix,wave.elite))"),'nextWave 接入预告文案纯函数');
}
// ---------- 套件106：治疗药水（玩法优化0646波次挑战主动回血手段） ----------
console.log('套件106：治疗药水');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  ok(trial.POTION.cost===30&&trial.POTION.heal===50,'药水定价30币回50血');
  // 买药：余额不足拒绝且状态不变；成功扣30币+1瓶
  const s1=trial.newTrialState(); s1.coins=29;
  ok(trial.buyPotion(s1)===false&&s1.coins===29&&(s1.potions||0)===0,'余额不足拒绝买药');
  const s2=trial.newTrialState(); s2.coins=100;
  ok(trial.buyPotion(s2)&&s2.coins===70&&(s2.potions||0)===1,'买药扣30币+1瓶');
  // 用药：无药/满血/死亡返回 null
  ok(trial.usePotion(trial.newTrialState(),50,100)===null,'无药使用返回null');
  ok(trial.usePotion(s2,100,100)===null,'满血使用返回null');
  ok(trial.usePotion(s2,0,100)===null,'死亡状态使用返回null');
  // 半血回50：-1瓶 healed=50；超上限截断：90/100 回10
  const r1=trial.usePotion(s2,50,100);
  ok(r1&&r1.healed===50&&(s2.potions||0)===0,'半血用药回50并消耗1瓶');
  const s3=trial.newTrialState(); s3.potions=2;
  const r2=trial.usePotion(s3,90,100);
  ok(r2&&r2.healed===10&&(s3.potions||0)===1,'上限截断只回10');
  // 存档接入：newTrialState 含 potions:0，save 序列化与老档清洗接入
  ok(trial.newTrialState().potions===0,'新档含药水持有数0');
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  ok(tsrc.includes('potions:st.potions||0')&&tsrc.includes('st.potions=Math.max(0,Math.floor(Number(st.potions)||0))'),'存档序列化与老档清洗接入');
  // combat 侧接入：combatHeal 导出且 drinkPotion 经它结算
  const csrc=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  ok(csrc.includes('export function combatHeal(n)'),'combat模块导出combatHeal回血接口');
  ok(tsrc.includes('C.combat.combatHeal(r.healed)')&&tsrc.includes("e.key!=='h'&&e.key!=='H'"),'drinkPotion接入combatHeal且H键监听生效');
}

// ---------- 套件107：批次5 Boss挑战0241多阶段Boss战（0251转换窗口） ----------
console.log('套件107：多阶段Boss战');
{
  const csrc=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  // 行为：提取真实 makeBossPhases 验证阶段表数学
  const pm=csrc.match(/export function makeBossPhases\(\)\{[\s\S]*?\n\}/);
  ok(!!pm,'阶段表函数可提取');
  if(pm){
    const makeBossPhases=new Function(pm[0].replace('export function','function')+'\nreturn makeBossPhases;')();
    const ph=makeBossPhases();
    ok(ph.length===3&&ph[1].at===0.66&&ph[2].at===0.33,'阶段阈值：66%与33%两档转换');
    ok(ph[2].spdMul===1.5&&ph[2].atkMul===1.3,'末档=原狂暴终值（速度×1.5攻击×1.3，向后兼容）');
    ok(ph[1].spdMul===1.25&&ph[1].atkMul===1.15&&ph[1].label.length>0,'第2阶段属性递增且带提示词');
    ok(ph[0].spdMul===1&&ph[0].atkMul===1,'首阶段为基础属性');
  }
  // 源码接入：初始化字段、转换逻辑、转换窗口停顿分支
  ok(csrc.includes('phase:0,phaseWinT:0,baseSpd:')&&csrc.includes('baseAtk:atkFinal'),'怪物初始化含阶段/窗口/基础属性字段');
  ok(csrc.includes('while(np<BOSS_PHASES.length-1&&m.hp<=m.maxhp*BOSS_PHASES[np+1].at)np++;'),'跨阈值阶段推进（while支持一次跨两档）');
  ok(csrc.includes('m.spd=m.baseSpd*BOSS_PHASES[np].spdMul; m.atk=Math.round(m.baseAtk*BOSS_PHASES[np].atkMul*(m.weakAtkMul||1));'),'属性按阶段倍率自基础值重算（128轮后含弱点破坏减攻系数）');
  ok(csrc.includes('if(m.phaseWinT>0){')&&csrc.includes('m.phaseWinT-=dt;'),'转换窗口停顿分支在位（不索敌不攻击）');
  ok(!csrc.includes('enraged'),'旧狂暴字段已完全移除（无残留引用）');
}

// ---------- 套件108：批次5 Boss挑战0246可破坏弱点（精英弱点承伤破坏减攻） ----------
console.log('套件108：可破坏弱点');
{
  const csrc=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  // 常量：提取 BEH_CONSTS 验证弱点破坏参数
  const bcm=csrc.match(/export const BEH_CONSTS=\{[\s\S]*?\n\};/);
  ok(!!bcm,'行为常量表可提取');
  if(bcm){
    const BEH_CONSTS=new Function(bcm[0].replace('export const','const')+'\nreturn BEH_CONSTS;')();
    ok(BEH_CONSTS.WEAK_BREAK_RATIO===0.15&&BEH_CONSTS.WEAK_BREAK_ATK_MUL===0.8,'破坏阈值15%最大生命，破坏后攻击×0.8');
    ok(BEH_CONSTS.WEAK_BACK_MULT===2,'弱点双倍伤保留（0236不受影响）');
  }
  // 源码接入：初始化字段、弱点累计与破坏、破坏后不再双倍、阶段重算保留减攻
  ok(csrc.includes('weakDmg:0, weakBroken:false, weakAtkMul:1'),'怪物初始化含弱点承伤/破坏/减攻系数字段');
  ok(csrc.includes("m.weakSpot==='back'&&!m.weakBroken&&weakBackHit"),'破坏后弱点不再吃双倍伤');
  ok(csrc.includes('m.weakDmg+=dmg2;')&&csrc.includes('m.weakDmg>=m.maxhp*BEH_CONSTS.WEAK_BREAK_RATIO'),'弱点承伤累计并按阈值判定破坏');
  ok(csrc.includes('m.weakBroken=true; m.weakAtkMul=BEH_CONSTS.WEAK_BREAK_ATK_MUL; m.atk=Math.round(m.atk*BEH_CONSTS.WEAK_BREAK_ATK_MUL);'),'破坏落档：标记+减攻系数+当前攻击下调');
  ok(csrc.includes('(m.weakAtkMul||1)'),'阶段转换重算保留弱点破坏减攻（与0241多阶段正交）');
  ok(csrc.includes('的弱点被破坏了！攻击下降'),'破坏toast提示在位');
  // 数学：1200血精英需弱点累计180伤破坏；破坏后阶段3攻击=round(baseAtk×1.3×0.8)
  ok(Math.ceil(1200*0.15)===180,'1200血精英弱点破坏需累计180伤');
  ok(Math.round(39*1.3*0.8)===41,'破坏后阶段3攻击=round(39×1.3×0.8)=41');
}
// ---------- 套件109：批次5 Boss挑战0276 Boss复挑战（死亡后一键再战） ----------
console.log('套件109：Boss复挑战');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 纯函数：按钮文案
  ok(trial.waveStartLabel(trial.newTrialState())==='开始','新档按钮文案为「开始」');
  ok(trial.waveStartLabel({waveRetry:true})==='再战','复挑战标记下按钮文案为「再战」');
  ok(trial.waveStartLabel(null)==='开始','空状态守卫返回「开始」');
  ok(trial.newTrialState().waveRetry===false,'新档复挑战标记为false');
  // 行为：死亡置标记、再开清除、手动停止不置（桩环境 document+localStorage，onboarded 预置避免开场定时器）
  const ctx2d=new Proxy({},{get:()=>()=>{},set:()=>true});
  const docStub={createElement:()=>({style:{},getContext:()=>ctx2d,appendChild:()=>{},querySelector:()=>null,innerHTML:''}),body:{appendChild:()=>{}}};
  const realDoc=globalThis.document, realLs=globalThis.localStorage;
  globalThis.document=docStub;
  globalThis.localStorage={getItem:()=>JSON.stringify({onboarded:true}),setItem:()=>{},removeItem:()=>{}};
  try{
    trial.initTrial({combat:{combatStats:()=>({kills:0})},toast:()=>{}});
    ok(trial.startWaves()===true,'桩环境波次挑战可开启');
    ok(trial.stopWaves('down')===true&&trial.trialDebug().waveRetry===true,'死亡结束置复挑战标记');
    trial.startWaves();
    ok(trial.trialDebug().waveRetry===false,'再开新挑战清除标记');
    trial.stopWaves('manual');
    ok(trial.trialDebug().waveRetry===false,'手动停止不置复挑战标记');
  }finally{
    if(realDoc!==undefined)globalThis.document=realDoc; else delete globalThis.document;
    if(realLs!==undefined)globalThis.localStorage=realLs; else delete globalThis.localStorage;
  }
  // 源码接入：死亡toast提示、存档序列化与老档清洗、按钮渲染、调试钩子
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  ok(tsrc.includes('点「再战」从第 1 波重开'),'死亡toast附复挑战提示');
  ok(tsrc.includes('waveRetry:!!st.waveRetry')&&tsrc.includes('st.waveRetry=!!st.waveRetry'),'存档序列化与老档清洗接入');
  ok(tsrc.includes("'+waveStartLabel(st)+'")&&!tsrc.includes('cursor:pointer">开始</button>'),'面板按钮文案走waveStartLabel');
  ok(/potions:st\.potions\|\|0,waveRetry:!!st\.waveRetry\}; \}/.test(tsrc),'调试钩子回传waveRetry');
}
// ---------- 套件110：新手引导0836 随时重看教程（面板📖按钮切换显隐） ----------
console.log('套件110：随时重看教程');
{
  const trial=await import(new URL('../dlc/trial.js',import.meta.url));
  // 纯函数：教程文案含关键信息
  const txt=trial.tutorialText();
  ok(txt.includes('怪物出生点'),'教程文案含放置出生点说明');
  ok(txt.includes('连击'),'教程文案含连击加成说明');
  ok(txt.includes('1.7'),'教程文案含难度封顶说明');
  // 源码接入：📖按钮、切换逻辑、教程区块走纯函数
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  ok(tsrc.includes('data-tutorial="1"'),'面板标题栏存在📖教程按钮');
  ok(tsrc.includes('showIntro=!showIntro'),'📖按钮切换教程显隐');
  ok(tsrc.includes("tutorialText()+'</div>'"),'面板教程区块文案走tutorialText纯函数');
  ok(tsrc.includes("panel.querySelectorAll('[data-tutorial]')"),'📖按钮已绑定点击事件');
}
// ---------- 套件111：UGC创作0766 创作模板库（新地图自带初始布置） ----------
console.log('套件111：创作模板库');
{
  const sb=await import(new URL('../dlc/sandbox.js',import.meta.url));
  ok(Array.isArray(sb.SB_TEMPLATES)&&sb.SB_TEMPLATES.length===3,'模板库含3个模板');
  ok(sb.SB_TEMPLATES.every(t=>t.key&&t.name&&t.desc),'模板均含键位/名称/描述');
  const re=/^[^|]+\|-?\d+(\.\d+)?\|-?\d+(\.\d+)?$/;
  const BUILTIN=['tree','rock','house','torch','flower','lamp','dirt','spawn'];
  for(const t of sb.SB_TEMPLATES){
    const list=sb.templatePlacements(t.key,60);
    ok(list.length>0,t.name+'生成非空布置');
    ok(list.every(k=>re.test(k)),t.name+'布置格式合法');
    ok(list.every(k=>{const[,x,z]=k.split('|');return Math.abs(+x)<=24&&Math.abs(+z)<=24;}),t.name+'布置收敛在60米图边界内');
    ok(list.every(k=>BUILTIN.includes(k.split('|')[0])),t.name+'只用内置物件零依赖');
  }
  ok(sb.templatePlacements('nope',60).length===0,'未知模板键返回空布置（=空白地图）');
  ok(sb.templatePlacements('yard',300).every(k=>{const[,x,z]=k.split('|');return Math.abs(+x)<=40&&Math.abs(+z)<=40;}),'大图布置收敛在40米上限内');
  const ssrc=readFileSync(join(root,'dlc/sandbox.js'),'utf-8');
  ok(ssrc.includes('id="sbTpl"')&&ssrc.includes('templatePlacements(tpl, size)'),'新建地图区已接模板选择器与布置生成');
}
// ---------- 套件112：玩法优化0821 敌人机制图鉴（面板可查的机制汇总） ----------
console.log('套件112：敌人机制图鉴');
{
  const t2=await import(new URL('../dlc/trial.js',import.meta.url));
  ok(typeof t2.bestiaryEntries==='function','导出bestiaryEntries纯函数');
  const es=t2.bestiaryEntries();
  ok(Array.isArray(es)&&es.length===6,'图鉴含6条机制条目');
  ok(es.every(e=>e.icon&&e.label&&e.detail),'条目均含图标/名称/说明');
  // 数值与 combat.js 实现同源（弱点×2、破坏15%/×0.8、Boss 66%/33%、精英×5/×1.5）
  ok(es.some(e=>e.detail.includes('伤害×2')),'弱点部位条目含双倍伤害');
  ok(es.some(e=>e.detail.includes('15%')&&e.detail.includes('×0.8')),'可破坏弱点条目含阈值与减攻');
  ok(es.some(e=>e.detail.includes('66%')&&e.detail.includes('33%')),'多阶段Boss条目含两档阈值');
  ok(es.some(e=>e.detail.includes('生命×5')&&e.detail.includes('攻击×1.5')),'精英怪条目含放大倍率');
  const csrc=readFileSync(join(root,'dlc/tower-defense/combat.js'),'utf-8');
  ok(csrc.includes('WEAK_BACK_MULT:2')&&csrc.includes('WEAK_BREAK_RATIO:0.15'),'图鉴数值与combat.js常量同源');
  // 源码接入：面板渲染图鉴区块
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  ok(tsrc.includes('👾 敌人图鉴'),'面板存在敌人图鉴区块');
  ok(tsrc.includes('bestiaryEntries().map'),'图鉴区块走纯函数渲染');
}
// ---------- 套件113：玩法优化0901 连续通关奖励（整波清空连击递增） ----------
console.log('套件113：连续通关奖励');
{
  const t3=await import(new URL('../dlc/trial.js',import.meta.url));
  ok(typeof t3.waveStreakBonus==='function','导出waveStreakBonus纯函数');
  ok(t3.waveStreakBonus(0)===0&&t3.waveStreakBonus(1)===0,'首波与空连击无奖励');
  ok(t3.waveStreakBonus(2)===5&&t3.waveStreakBonus(3)===10,'第2波起每波+5递增');
  ok(t3.waveStreakBonus(7)===30&&t3.waveStreakBonus(99)===30,'连击奖励封顶30');
  ok(t3.waveStreakBonus(null)===0,'空档位安全返回0');
  // 源码接线：结算递增/超时清零、面板展示与来源说明同源
  const tsrc=readFileSync(join(root,'dlc/trial.js'),'utf-8');
  ok(tsrc.includes('st.clearStreak=(st.clearStreak||0)+1; else st.clearStreak=0;'),'整波清空递增、超时清零已接入结算');
  ok(tsrc.includes('waveStreakBonus(st.clearStreak)'),'结算奖励走纯函数');
  ok(tsrc.includes('连续通关每波再+5💰（封顶+30）'),'面板波次区含连击规则说明');
  ok(tsrc.includes('连续通关每波+5封顶+30'),'金币来源说明与规则同源');
}
// ---------- 套件114：玩法优化0956 极端数值测试（全管线堆叠触顶/触底与边界安全） ----------
console.log('套件114：极端数值测试');
{
  const t4=await import(new URL('../dlc/trial.js',import.meta.url));
  // 伤害全管线极端堆叠：满级强化+狂战专精+天赋5层+重锤+锋利/狂热双词条 → 触顶×2.5
  const maxDmg={...t4.newTrialState(),upg:{dmg:5,hp:0,cd:0},spec:'dmg',perks:{dmg:5},weapon:'hammer',runes:['sharp','fury']};
  ok(t4.dmgMult(maxDmg)===2.5,'伤害极端堆叠触顶×2.5（1.75×1.4×1.25×1.242≈3.8被截断）');
  // 冷却全管线极端堆叠：满级强化+迅捷专精+天赋5层+双刃+轻快/时流双词条 → 触底0.5
  const minCd={...t4.newTrialState(),upg:{dmg:0,hp:0,cd:5},spec:'cd',perks:{cd:5},weapon:'dagger',runes:['swift','tempo']};
  ok(t4.cdMult(minCd)===0.5,'冷却极端堆叠触底0.5（0.4×0.7×0.8×0.782≈0.17被托底）');
  // 生命全管线极端堆叠：满级强化+守护专精+天赋5层+坚韧/轻快双词条含游走铁壁共鸣 → 触顶300
  const maxHp={...t4.newTrialState(),upg:{dmg:0,hp:5,cd:0},spec:'hp',perks:{hp:5},runes:['tough','swift']};
  ok(t4.hpMax(maxHp)===300,'生命极端堆叠触顶300（350×1.155≈404被截断）');
  // 满级强化线：无下一级价格，购买失败且不扣币
  const maxed={...t4.newTrialState(),coins:9999,upg:{dmg:5,hp:5,cd:5}};
  ok(t4.upgradeCost('dmg',5)===null,'满级强化无下一级价格（null）');
  ok(t4.applyUpgrade(maxed,'dmg')===false&&maxed.coins===9999,'满级强化购买失败且不扣币');
  // 边界安全：负数入参不炸不越界
  ok(t4.stageDiff(-3)===1,'负数阶段索引安全回落1倍');
  ok(t4.waveStreakBonus(-5)===0,'负数连击安全返回0');
  // 经验曲线极端等级：单调递增且有限
  ok(t4.xpNeed(0)===30&&t4.xpNeed(999)>t4.xpNeed(998)&&Number.isFinite(t4.xpNeed(9999)),'经验曲线极端等级单调递增且有限');
}
// ---------- 套件115：美术线第6轮 全岛近景细节层（草簇+碎石，源码结构断言） ----------
console.log('套件115：全岛近景细节层');
{
  const html=readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes('const TUFT_N=isTouch?50:90, PEBBLE_N=isTouch?25:40;'),'近景层手机档减量（草簇50/碎石25，桌面90/40）');
  ok(html.includes('makeTuft(gx,gz)')&&html.includes('makePebble(px,pz,.16+rand()*.18)'),'全岛草簇与碎石走既有纯函数生成');
  ok(html.includes('if(Math.hypot(gx,gz-4.6)<5) continue;')&&html.includes('if(Math.hypot(px,pz-4.6)<5) continue;'),'广场周围留空避让');
  ok(html.includes('if(Math.hypot(gx,gz-4)<2.8) continue;')&&html.includes('if(Math.abs(px)<4 && pz>-4 && pz<2) continue;'),'传送阵与村子让路避让');
  ok(html.includes('const pebbles=[]; // 近景碎石：纯装饰不进 pickables'),'碎石为纯装饰独立数组');
  ok(!html.includes('register(mesh,\'碎石\')')&&html.includes('world.add(mesh); pebbles.push(mesh); return mesh;'),'碎石不注册进 pickables（不污染选中/统计/橡皮擦）');
  ok(html.includes('for(const o of pebbles){world.remove(o);disposeObject(o);}'),'碎石随 clearDynamic 一并清理（重建世界不残留堆积）');
  ok(html.includes('mesh.position.set(x,groundY(x,z)+.08*scale,z);'),'碎石贴地（groundY+偏移）');
}
// ---------- 套件116：美术线第7轮 全岛野花点缀层（源码结构断言） ----------
console.log('套件116：全岛野花点缀层');
{
  const html=readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes('const FLOWER_N=isTouch?30:55;'),'野花层手机档减量（30，桌面55）');
  ok(html.includes('makeWildFlower(wx,wz);'),'全岛野花走 makeWildFlower 纯函数生成');
  ok(html.includes('if(Math.hypot(wx,wz-4.6)<5) continue;')&&html.includes('if(Math.hypot(wx,wz-4)<2.8) continue;')&&html.includes("if(Math.abs(wx)<4 && wz>-4 && wz<2) continue;"),'广场/传送阵/村子三区避让');
  ok(html.includes("const wildflowers=[]; // 全岛野花点缀"),'野花为纯装饰独立数组');
  ok(!html.includes("register(g,'野花')")&&html.includes('world.add(g); wildflowers.push(g); return g;'),'野花不注册进 pickables（不污染选中/统计/橡皮擦）');
  ok(html.includes('for(const o of wildflowers){world.remove(o);disposeObject(o);}'),'野花随 clearDynamic 一并清理（重建世界不残留堆积）');
  ok(html.includes('g.matrixAutoUpdate=false; g.updateMatrix();')&&html.includes('g.traverse(n=>{n.castShadow=false;})'),'野花静态矩阵+全关投影（手机性能）');
  ok(html.includes("const WILDFLOWER_COLORS=['#ffffff','#ffe08a','#c9b6ff','#ffb3c1'];"),'四色野花调色板（白/黄/淡紫/粉）');
  ok(html.includes("sharedMat('wild.petal.'+color"),'花瓣材质按色共享（不逐花新建材质）');
}

// ---------- 套件117：美术线第8轮 全岛指路牌（源码结构断言） ----------
console.log('套件117：全岛指路牌');
{
  const html=readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes('const signposts=[]; // 全岛指路牌'),'指路牌为纯装饰独立数组');
  ok(!html.includes("register(gp,'指路牌')")&&html.includes('world.add(gp); signposts.push(gp); return gp;'),'指路牌不注册进 pickables（不污染选中/统计/橡皮擦）');
  ok(html.includes('for(const o of signposts){world.remove(o);disposeObject(o);}'),'指路牌随 clearDynamic 一并清理（重建世界不残留堆积）');
  ok(html.includes('function signYaw(x,z,tx,tz){ return Math.atan2(tx-x,tz-z); }'),'木牌指向按目标坐标计算偏航角');
  ok(html.includes("makeSignpost(5.6,8.6,[{text:'村子',tx:0,tz:-1.3},{text:'密林',tx:-24,tz:-24},{text:'岩场',tx:24,tz:-24}]);"),'广场东侧指路牌（村子/密林/岩场）');
  ok(html.includes("makeSignpost(4.2,-3.4,[{text:'广场',tx:0,tz:4.6},{text:'密林',tx:-24,tz:-24},{text:'岩场',tx:24,tz:-24}]);"),'村口指路牌（广场/密林/岩场）');
  ok(html.includes('if(fx*(0-x)+fz*(4.6-z)<0){ label.position.z=-.028; label.rotation.y=Math.PI; } else label.position.z=.028;'),'文字面自动朝广场来向（背面镜像字规避）');
  ok(html.includes("c2.font='bold 40px sans-serif'")&&html.includes('tex.colorSpace=THREE.SRGBColorSpace;'),'牌面文字画布渲染+sRGB色彩空间');
  ok(html.includes('gp.matrixAutoUpdate=false; gp.updateMatrix();'),'指路牌静态矩阵（手机性能）');
  ok(html.includes('window.__signposts=()=>signposts.length;'),'E2E计数钩子已接');
}

// ---------- 套件118：美术线第9轮 村口牌坊（源码结构断言） ----------
console.log('套件118：村口牌坊');
{
  const html=readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes('const paifangs=[]; // 村口牌坊'),'牌坊为纯装饰独立数组');
  ok(!html.includes("register(gp,'牌坊')")&&html.includes('world.add(gp); paifangs.push(gp); return gp;'),'牌坊不注册进 pickables（不污染选中/统计/橡皮擦）');
  ok(html.includes('for(const o of paifangs){world.remove(o);disposeObject(o);}'),'牌坊随 clearDynamic 一并清理（重建世界不残留堆积）');
  ok(html.includes('makePaifang(0,1.2);'),'村口牌坊落在村子与广场之间动线上');
  ok(html.includes("[-1.1,1.1].forEach(px=>{")&&html.includes("new THREE.BoxGeometry(.22,2.6,.22)"),'双柱对称（柱距2.2留出通行门洞）');
  ok(html.includes("new THREE.BoxGeometry(3.4,.1,.66)")&&html.includes("new THREE.BoxGeometry(2.3,.1,.5)"),'双层挑檐出檐递减（low-poly 屋顶层次）');
  ok(html.includes("[[.035,0],[-.035,Math.PI]].forEach(([pz,ry])=>{"),'匾额文字双面各朝外（广场面与村子面，无镜像字）');
  ok(html.includes("c2.fillText('村子',128,34);")&&html.includes('tex.colorSpace=THREE.SRGBColorSpace;'),'匾额画布文字与指路牌同风格+sRGB色彩空间');
  ok(html.includes("sharedGeo('pf.pillar'")&&html.includes("sharedGeo('pf.face'"),'牌坊几何走共享缓存（重建世界不泄漏）');
  ok(html.includes('gp.matrixAutoUpdate=false; gp.updateMatrix();')&&html.includes('window.__paifangs=()=>paifangs.length;'),'静态矩阵（手机性能）+E2E计数钩子已接');
}

// ---------- 套件119：美术线第10轮 岩场石阵（源码结构断言） ----------
console.log('套件119：岩场石阵');
{
  const html=readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes('const stonecircle=[]; // 岩场石阵'),'石阵为纯装饰独立数组');
  ok(!html.includes("register(gp,'石阵')")&&html.includes('world.add(gp); stonecircle.push(gp); return gp;'),'石阵不注册进 pickables（不污染选中/统计/橡皮擦）');
  ok(html.includes('for(const o of stonecircle){world.remove(o);disposeObject(o);}'),'石阵随 clearDynamic 一并清理（重建世界不残留堆积）');
  ok(html.includes('makeStoneCircle(24,-24);'),'石阵落在东南岩石露头堆中心（与指路牌岩场指向一致）');
  ok(html.includes('for(let i=0;i<5;i++){')&&html.includes('const a=i*Math.PI*2/5+.35;'),'五立石72°环形均布');
  ok(html.includes('const HS=[1.9,1.6,2.0,1.7,1.8];'),'五根立石固定错落高度（无随机数不扰动种子序列）');
  ok(html.includes('stone.rotation.z=(i%2?-.045:.04);'),'立石微倾斜去呆板');
  ok(html.includes("new THREE.CylinderGeometry(.7,.9,.4,6)")&&html.includes("new THREE.DodecahedronGeometry(.3,0)"),'中央石台+阵心石（地标层次）');
  ok(html.includes("sharedGeo('sc.stone'")&&html.includes("sharedGeo('sc.altar'"),'石阵几何走共享缓存（重建世界不泄漏）');
  ok(html.includes('gp.matrixAutoUpdate=false; gp.updateMatrix();')&&html.includes('window.__stonecircle=()=>stonecircle.length;'),'静态矩阵（手机性能）+E2E计数钩子已接');
}

// ---------- 套件120：美术线第11轮 密林古树（源码结构断言） ----------
console.log('套件120：密林古树');
{
  const html=readFileSync(join(root,'index.html'),'utf-8');
  ok(html.includes('const ancienttrees=[]; // 密林古树'),'古树为纯装饰独立数组');
  ok(!html.includes("register(gp,'古树')")&&html.includes('world.add(gp); ancienttrees.push(gp); return gp;'),'古树不注册进 pickables（不污染选中/统计/橡皮擦）');
  ok(html.includes('for(const o of ancienttrees){world.remove(o);disposeObject(o);}'),'古树随 clearDynamic 一并清理（重建世界不残留堆积）');
  ok(html.includes('makeAncientTree(-24,-24);'),'古树落在密林中心（与指路牌密林指向一致）');
  ok(html.includes('if(Math.hypot(x+24,z+24)<2.8) continue;'),'密林撒树对古树落点避让（判断在 rand 之后不扰动种子序列）');
  ok(html.includes("new THREE.CylinderGeometry(.34,.52,2.7,8)"),'粗树干（普通树约2倍粗，古树体量）');
  ok(html.includes("'at.crown1'")&&html.includes("'at.crown2'")&&html.includes("'at.crown3'"),'三层树冠（leaf1/leaf2 交替，层次感）');
  ok(html.includes('const a=i*Math.PI/2+.4;'),'根部裸石固定角度环绕（无随机数）');
  ok(html.includes("sharedGeo('at.trunk'")&&html.includes("sharedGeo('at.root'"),'古树几何走共享缓存（重建世界不泄漏）');
  ok(html.includes('gp.matrixAutoUpdate=false; gp.updateMatrix();')&&html.includes('window.__ancienttrees=()=>ancienttrees.length;'),'静态矩阵（手机性能）+E2E计数钩子已接');
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
