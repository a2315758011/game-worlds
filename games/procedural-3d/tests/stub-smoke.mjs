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
  const s=src.indexOf('let tx=null,tz=null,best=1e9,tgt=null;'),e=src.indexOf('const dist=',s);
  ok(s>=0&&e>s,'索敌代码块可提取');
  const code=src.slice(s,e);
  const run=(mx,mz,remotes,px,pz)=>new Function('C','m',`${code}
    return {tgt,best,tx,tz};`)(
      {playerPos:()=>({x:px,z:pz}),remotes:new Map(remotes)},
      {root:{position:{x:mx,z:mz}}});
  let r=run(5,5,[['pB',{position:{x:4,z:5}}]],7,5);
  ok(r.tgt==='pB','更近的远程玩家被选为攻击目标（修复前恒为 me）');
  r=run(5,5,[['pB',{position:{x:4,z:5}}]],4.5,5);
  ok(r.tgt==='me','更近的本地玩家优先');
  r=run(5,5,[],7,5);
  ok(r.tgt==='me','无远程玩家时目标为本地');
  r=run(5,5,[['pA',{position:{x:9,z:5}}],['pB',{position:{x:4,z:5}}]],7,5);
  ok(r.tgt==='pB'&&r.tx===4,'多远程玩家取最近者');
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
