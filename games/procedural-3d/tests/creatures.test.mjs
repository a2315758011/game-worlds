// 可爱生物包纯逻辑测试（node 直接跑）
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname,join} from 'path';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const THREE=await import('file://'+join(root,'three.module.min.js'));

let pass=0,fail=0;
const ok=(c,n)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n);}};

const cr=await import('file://'+join(root,'dlc','creatures.js'));
console.log('套件：可爱生物包creatures');

// 导出完整
ok(typeof cr.creatureUpdate==='function'&&typeof cr.fleeDir==='function'&&typeof cr.followExpired==='function'&&typeof cr.initCreatures==='function','导出 creatureUpdate/fleeDir/followExpired/initCreatures');

// 状态机：wander→8米内flee→20米外恢复
let c={kind:'rabbit',state:'wander',speed:2,followUntil:0};
cr.creatureUpdate(c,5,1/60,0);
ok(c.state==='flee','8米内进入逃跑');
cr.creatureUpdate(c,25,1/60,0);
ok(c.state==='wander','20米外恢复游走');
// 逃跑速度1.5倍
c={kind:'deer',state:'wander',speed:2,followUntil:0};
cr.creatureUpdate(c,5,1/60,0);
ok(c.curSpeed===3,'逃跑速度=1.5倍');
// 跟随到期
c={kind:'fox',state:'follow',speed:2,followUntil:10};
cr.creatureUpdate(c,15,1/60,11);
ok(c.state==='wander'&&c.followUntil===0,'跟随到期回游走');
c={kind:'fox',state:'follow',speed:2,followUntil:10};
cr.creatureUpdate(c,15,1/60,9);
ok(c.state==='follow'&&c.followUntil===10,'未到期保持跟随');
// followExpired
ok(cr.followExpired(10,10.1)===true&&cr.followExpired(10,9.9)===false,'followExpired 边界正确');
// 蝴蝶不走状态机
c={kind:'butterfly',state:'circle',speed:1,followUntil:0};
cr.creatureUpdate(c,3,1/60,0);
ok(c.state==='circle','蝴蝶不进逃跑状态机');
// fleeDir 归一化
const [fx,fz]=cr.fleeDir(3,4,0,0);
ok(Math.abs(Math.hypot(fx,fz)-1)<1e-9&&fx>0&&fz>0,'逃跑方向远离玩家且归一化');

// 同种动物唯一geometry（源码断言：共享G缓存）
const src=readFileSync(join(root,'dlc','creatures.js'),'utf-8');
ok(/const G=\{/.test(src)&&/G\.box|G\.sphere|G\.cone/.test(src),'几何体走共享缓存G');
ok(/isTouch\?Math\.ceil\(n\/2\):n/.test(src),'手机端数量减半');
ok(/KeyF/.test(src),'F键喂食接线存在');
ok(/FOLLOW_SEC=10/.test(src),'跟随时长10秒');

// 最小stub初始化：60帧无异常、数量正确（手机端减半）
{
  const scene=new THREE.Scene();
  const created=[];
  const realCanvas=globalThis.document;
  // stub document.createElement('canvas') 供 nameTag
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillStyle:'',beginPath:()=>{},roundRect:()=>{},fill:()=>{},fillText:()=>{},})})};
  const counts={rabbit:0,deer:0,fox:0,chicken:0,butterfly:0};
  const api=cr.initCreatures({THREE,scene,toast:()=>{},getPlayer:()=>[0,0],isTouch:true,groundY:()=>0});
  let threw=false;
  try{for(let i=0;i<60;i++)api.tick(1/60);}catch(e){threw=true;console.log(e);}
  ok(!threw,'60帧tick无异常');
  const list=api.getCreatures();
  for(const c of list)counts[c.kind]++;
  ok(counts.rabbit===2&&counts.deer===1&&counts.fox===1&&counts.chicken===2&&counts.butterfly===3,
    `手机端数量减半（兔${counts.rabbit}/鹿${counts.deer}/狐${counts.fox}/鸡${counts.chicken}/蝶${counts.butterfly}）`);
  // 桌面端全量
  const scene2=new THREE.Scene();
  const api2=cr.initCreatures({THREE,scene:scene2,toast:()=>{},getPlayer:()=>[0,0],isTouch:false,groundY:()=>0});
  const l2=api2.getCreatures();
  ok(l2.length===16,`桌面端全量16只（实际 ${l2.length}）`);
  // 同种动物唯一geometry：场景内兔子身体球体几何引用一致
  const geos=new Set();
  scene2.traverse(n=>{if(n.geometry&&n.geometry.type==='SphereGeometry')geos.add(n.geometry.uuid);});
  ok(geos.size<=3,`球体几何共享（唯一数 ${geos.size} ≤3）`);
  if(realCanvas)globalThis.document=realCanvas;
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
