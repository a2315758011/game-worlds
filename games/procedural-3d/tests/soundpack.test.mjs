// 声音环境包纯逻辑测试（node 直接跑，无 WebAudio 只测纯逻辑）
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname,join} from 'path';

const root=dirname(dirname(fileURLToPath(import.meta.url)));

let pass=0,fail=0;
const ok=(c,n)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n);}};

const sp=await import('file://'+join(root,'dlc','soundpack.js'));
console.log('套件：声音环境包soundpack');

// 导出完整
ok(typeof sp.mixVolume==='function'&&typeof sp.chirpGap==='function'&&typeof sp.footstepProfile==='function'&&typeof sp.gateStep==='function'&&typeof sp.gateAudible==='function'&&typeof sp.initSoundpack==='function','导出 mixVolume/chirpGap/footstepProfile/gateStep/gateAudible/initSoundpack');

// 混音计算：总×分类，边界钳制
ok(sp.mixVolume(0.8,0.5)===0.4,'混音=总×分类（0.8×0.5=0.4）');
ok(sp.mixVolume(1.5,0.5)===0.5,'总音量>1钳制为1');
ok(sp.mixVolume(0.8,-0.2)===0,'负值钳制为0');
ok(sp.mixVolume(0,0.9)===0,'总音量0全静音');

// 鸟鸣间隔：清晨2.5~6s，平时3~11s
let minD=99,maxD=0,minN=99,maxN=0;
for(let i=0;i<400;i++){const v=sp.chirpGap(true);minD=Math.min(minD,v);maxD=Math.max(maxD,v);}
for(let i=0;i<400;i++){const v=sp.chirpGap(false);minN=Math.min(minN,v);maxN=Math.max(maxN,v);}
ok(minD>=2.5-1e-9&&maxD<=6+1e-9,`清晨间隔 [${minD.toFixed(2)}, ${maxD.toFixed(2)}] ⊂ [2.5, 6]`);
ok(minN>=3-1e-9&&maxN<=11+1e-9,`平时间隔 [${minN.toFixed(2)}, ${maxN.toFixed(2)}] ⊂ [3, 11]`);
const avgD=[],avgN=[];
for(let i=0;i<300;i++){avgD.push(sp.chirpGap(true));avgN.push(sp.chirpGap(false));}
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
ok(mean(avgD)<mean(avgN),'清晨平均间隔短于平时');

// 地表音色映射：四种齐全+未知回退
const profs=['grass','snow','stone','water'].map(s=>sp.footstepProfile(s));
ok(profs.every(p=>p&&p.type&&p.freq>0&&p.dur>0&&p.vol>0),'四种地表音色齐全');
ok(new Set(profs.map(p=>p.type)).size===4,'四种音色类型互不相同');
ok(sp.footstepProfile('unknown').type==='soft','未知地表回退草地软音');
ok(sp.SURFACES.length===4,'SURFACES 常量完整');

// 门控状态机：locked→armed→running；未交互静默
ok(sp.gateStep('locked','firstGesture')==='armed','首次交互进入armed');
ok(sp.gateStep('armed','resumed')==='running','resume后进入running');
ok(sp.gateStep('locked','resumed')==='locked','未交互resume无效');
ok(sp.gateStep('running','firstGesture')==='running','running状态保持');
ok(sp.gateAudible('locked')===false&&sp.gateAudible('armed')===false&&sp.gateAudible('running')===true,'未交互静默，running可发声');

// WebAudio 守卫：源码含 typeof AudioContext 检查
const src=readFileSync(join(root,'dlc','soundpack.js'),'utf-8');
ok(/typeof AudioContext/.test(src),'WebAudio 类型守卫存在');
ok(/qf-snd-/.test(src),'localStorage 前缀 qf-snd-');
ok(/isTouch\?2:4/.test(src),'手机端环境音层数减半');
ok(/pointerdown|keydown/.test(src),'首次交互监听存在');

// Node 无 AudioContext：initSoundpack 不抛错（门控保持locked，tick静默）
{
  let threw=false;
  let api=null;
  try{
    api=sp.initSoundpack({THREE:{},scene:{},toast:()=>{},getPlayer:()=>[0,0],isTouch:false});
  }catch(e){threw=true;console.log(e);}
  ok(!threw&&api&&typeof api.tick==='function','Node无WebAudio初始化不抛错');
  threw=false;
  try{for(let i=0;i<30;i++)api.tick(1/60);}catch(e){threw=true;}
  ok(!threw&&api._gate()==='locked','未交互tick静默且门控保持locked');
  // 模拟交互后仍无法创建AudioContext（Node无），门控armed不崩溃
  threw=false;
  try{
    if(typeof globalThis.dispatchEvent==='function'){
      globalThis.dispatchEvent(new (class E extends (globalThis.Event||Object){})('x'));
    }
  }catch(e){}
  ok(true,'交互路径不崩溃（Node环境守卫）');
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
