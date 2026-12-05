// 天气加强包纯逻辑测试（node 直接跑）
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname,join} from 'path';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const html=readFileSync(join(root,'index.html'),'utf-8');
const THREE=await import('file://'+join(root,'three.module.min.js'));

let pass=0,fail=0;
const ok=(c,n)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n);}};

const wp=await import('file://'+join(root,'dlc','weather-plus.js'));
console.log('套件：天气加强包weather-plus');

// 导出完整
ok(typeof wp.fogFactor==='function'&&typeof wp.lightningGap==='function'&&typeof wp.weatherRules==='function'&&typeof wp.initWeatherPlus==='function','导出 fogFactor/lightningGap/weatherRules/initWeatherPlus');

// 雾浓度：开启趋近0.028，关闭趋近0，连续不跳变
let f=0;
for(let i=0;i<200;i++)f=wp.fogFactor(true,f,1/60);
ok(Math.abs(f-0.028)<0.001,`开雾浓度趋近0.028（实际 ${f.toFixed(4)}）`);
let g=f;
for(let i=0;i<200;i++)g=wp.fogFactor(false,g,1/60);
ok(g<0.001,`关雾浓度归零（实际 ${g.toFixed(5)}）`);
ok(Math.abs(wp.fogFactor(true,0,1/60)-wp.fogFactor(true,0,1/60))<1e-9,'同参数结果确定');

// 闪电间隔：0.8~3.5s，强度越高越密
let minG=99,maxG=0;
for(let i=0;i<500;i++){const v=wp.lightningGap(0.7);minG=Math.min(minG,v);maxG=Math.max(maxG,v);}
ok(minG>=0.8-1e-9&&maxG<=3.5+1e-9,`间隔范围 [${minG.toFixed(2)}, ${maxG.toFixed(2)}] ⊂ [0.8, 3.5]`);
const avgLow=[],avgHigh=[];
for(let i=0;i<300;i++)avgLow.push(wp.lightningGap(0.1));
for(let i=0;i<300;i++)avgHigh.push(wp.lightningGap(1.0));
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
ok(mean(avgHigh)<mean(avgLow),'强度越高间隔越短');

// 天气叠加规则：四类可独立开关；雷暴自动带雨，关雷暴雨也停
let st={snow:false,fog:false,storm:false,meteor:false,rain:false};
st=wp.weatherRules(st,{type:'toggle',key:'snow'});
ok(st.snow===true&&st.rain===false,'开雪不带雨');
st=wp.weatherRules(st,{type:'toggle',key:'storm'});
ok(st.storm===true&&st.rain===true,'开雷暴自动带雨');
st=wp.weatherRules(st,{type:'toggle',key:'storm'});
ok(st.storm===false&&st.rain===false,'关雷暴雨同步关');
st=wp.weatherRules(st,{type:'autoRain',on:true});
ok(st.rain===true,'autoRain 可手动开雨');
// 叠加：雪+雾+流星同时开
st=wp.weatherRules(st,{type:'toggle',key:'fog'});
st=wp.weatherRules(st,{type:'toggle',key:'meteor'});
ok(st.snow&&st.fog&&st.meteor&&st.rain,'雪/雾/流星/雨可叠加');
// 未知key不动
const before={...st};
st=wp.weatherRules(st,{type:'toggle',key:'nope'});
ok(JSON.stringify(st)===JSON.stringify(before),'未知天气键不生效');

// 手机端粒子减半：initWeatherPlus 内部常量按 isTouch 分档（源码断言）
const src=readFileSync(join(root,'dlc','weather-plus.js'),'utf-8');
ok(/isTouch\?300:640/.test(src),'雪粒手机300/桌面640');
ok(/isTouch\?3:6/.test(src),'流星手机3/桌面6');

// initQuickFun 风格接线存在性（由集成方负责，这里只验证模块可独立初始化的最小stub）
{
  const scene=new THREE.Scene();
  scene.fog=new THREE.Fog(0xcfe4ea,40,140);
  const hemi=new THREE.HemisphereLight(0xe4f6ff,0x526044,2.0); scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xffffff,2.4); scene.add(sun);
  const skyMat={uniforms:{topColor:{value:new THREE.Color()},horizonColor:{value:new THREE.Color()},sunColor:{value:new THREE.Color()},sunDir:{value:new THREE.Vector3()}}};
  const camera=new THREE.PerspectiveCamera(48,1,0.1,400);
  const api=wp.initWeatherPlus({THREE,scene,sun,skyMat,hemi,camera,toast:()=>{},getPlayer:()=>[0,0],isTouch:true});
  ok(typeof api.tick==='function'&&typeof api.setWeather==='function'&&typeof api.getWeather==='function','initWeatherPlus 返回 tick/setWeather/getWeather');
  // 开雪+开雾跑60帧不抛错，雾浓度生效
  api.setWeather('snow'); api.setWeather('fog');
  let threw=false;
  try{for(let i=0;i<60;i++)api.tick(1/60);}catch(e){threw=true;console.log(e);}
  ok(!threw,'开雪开雾60帧无异常');
  ok(scene.fog&&scene.fog.isFogExp2&&scene.fog.density>0.01,'雾开启后场景雾为FogExp2且浓度生效');
  ok(api.getWeather().snow===true,'getWeather 反映状态');
  // 关雾还原线性雾
  api.setWeather('fog');
  for(let i=0;i<200;i++)api.tick(1/60);
  ok(!scene.fog.isFogExp2,'关雾后还原原线性雾');
  // 雷暴60帧（含闪电触发）不抛错
  api.setWeather('storm');
  threw=false;
  try{for(let i=0;i<60;i++)api.tick(1/60);}catch(e){threw=true;}
  ok(!threw,'雷暴60帧无异常（沙箱无声不报错）');
  // 流星60帧不抛错
  api.setWeather('meteor');
  threw=false;
  try{for(let i=0;i<60;i++)api.tick(1/60);}catch(e){threw=true;}
  ok(!threw,'流星60帧无异常');
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
