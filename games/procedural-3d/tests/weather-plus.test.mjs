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

// ---------- 区域氛围：淡入淡出/区域判定/沙盒关闭（美术硬门槛④区域有别） ----------
ok(Array.isArray(wp.AMBIENT_REGIONS)&&wp.AMBIENT_REGIONS.length===2,'导出 AMBIENT_REGIONS 两区域');
ok(typeof wp.ambientFade==='function'&&typeof wp.regionAt==='function','导出 ambientFade/regionAt');
ok(Math.abs(wp.ambientFade(0,12,24)-1)<1e-9&&Math.abs(wp.ambientFade(12,12,24)-1)<1e-9,'rIn 内全开');
ok(wp.ambientFade(24,12,24)===0&&wp.ambientFade(30,12,24)===0,'rOut 外全关');
ok(Math.abs(wp.ambientFade(18,12,24)-0.5)<1e-9,'中点线性 0.5');
ok(wp.ambientFade(-1,12,24)===0&&wp.ambientFade(NaN,12,24)===0&&wp.ambientFade(5,24,12)===0,'非法入参安全归零');
{
  const f=wp.AMBIENT_REGIONS.find(r=>r.id==='forest'), r=wp.AMBIENT_REGIONS.find(r=>r.id==='rock');
  ok(f&&f.cx===-24&&f.cz===-24,'密林区中心(-24,-24)与index.html散布区一致');
  ok(r&&r.cx===24&&r.cz===-24,'岩场区中心(24,-24)与index.html散布区一致');
  const inF=wp.regionAt(-24,-24);
  ok(inF&&inF.id==='forest'&&inF.fade===1,'密林中心判为forest全开');
  const inR=wp.regionAt(24,-24);
  ok(inR&&inR.id==='rock'&&inR.fade===1,'岩场中心判为rock全开');
  ok(wp.regionAt(0,4.6)===null,'出生广场不在任何氛围区');
  ok(wp.regionAt(0,0)===null,'岛中心(0,0)不在任何氛围区');
}
{
  // 玩家进密林：落叶淡入；回广场：淡出；沙盒探测：全关
  const scene=new THREE.Scene(); scene.fog=new THREE.Fog(0xcfe4ea,40,140);
  const sun=new THREE.DirectionalLight(0xffffff,2.4); scene.add(sun);
  const skyMat={uniforms:{}};
  const camera=new THREE.PerspectiveCamera(48,1,0.1,400);
  let px=0,pz=4.6;
  const api=wp.initWeatherPlus({THREE,scene,sun,skyMat,hemi:null,camera,toast:()=>{},getPlayer:()=>[px,pz],isTouch:true});
  // 沙盒探测开启时粒子不出现
  globalThis.window={__sbSaveNow:1};
  px=-24; pz=-24;
  for(let i=0;i<120;i++)api.tick(1/60);
  ok(scene.children.every(o=>!(o.isPoints&&o.visible)),'沙盒地图氛围粒子全关');
  globalThis.window=undefined;
  // 岛屿世界：密林内落叶淡入
  for(let i=0;i<180;i++)api.tick(1/60);
  const leaves=scene.children.find(o=>o.isPoints&&o.visible&&o.material.color.getHex()===0x8fae5a);
  ok(!!leaves&&leaves.material.opacity>0.3,'密林内落叶粒子淡入（opacity>0.3）');
  const lArr=leaves.geometry.attributes.position.array;
  ok(lArr.length/3===(18),'手机档落叶18粒');
  let inBox=true;
  for(let i=0;i<lArr.length;i+=3){ if(lArr[i]>-10||lArr[i+2]>-10){inBox=false;break;} }
  ok(inBox,'落叶全部落在西北密林散布区内');
  // 回广场：两套粒子都淡出
  px=0; pz=4.6;
  for(let i=0;i<240;i++)api.tick(1/60);
  ok(scene.children.every(o=>!(o.isPoints&&o.visible&&o.material.opacity>0.02&&o.material.color.getHex()!==0xcfd4d6)),'离开区域后氛围粒子淡出隐藏（炊烟为全岛常驻地标，豁免）');
  // 岩场浮尘淡入
  px=24; pz=-24;
  for(let i=0;i<180;i++)api.tick(1/60);
  const dust=scene.children.find(o=>o.isPoints&&o.visible&&o.material.color.getHex()===0xd9c9a2);
  ok(!!dust&&dust.material.opacity>0.15,'岩场内浮尘粒子淡入（opacity>0.15）');
  const dArr=dust.geometry.attributes.position.array;
  let dBox=true;
  for(let i=0;i<dArr.length;i+=3){ if(dArr[i+1]>4||dArr[i+1]<0.3){dBox=false;break;} }
  ok(dBox,'浮尘高度始终在0.3~4米近地层');
}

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

// ---------- 村庄炊烟：烟囱坐标/循环纯逻辑/接线（美术硬门槛④区域有别·美术线第2轮） ----------
ok(Array.isArray(wp.VILLAGE_CHIMNEYS)&&wp.VILLAGE_CHIMNEYS.length===3,'导出 VILLAGE_CHIMNEYS 三座房烟囱');
ok(wp.chimneyAt(0).x===-2.6&&wp.chimneyAt(0).z===-1.3&&wp.chimneyAt(1).x===0.1&&wp.chimneyAt(2).x===2.7,'烟囱坐标与index.html三座makeHouse一致');
ok(wp.chimneyAt(3).x===wp.chimneyAt(0).x&&wp.chimneyAt(7).x===wp.chimneyAt(1).x,'序号自动取模循环');
ok(wp.chimneyAt(-1)===null&&wp.chimneyAt(-99)===null&&wp.chimneyAt(99).x===wp.chimneyAt(99%wp.VILLAGE_CHIMNEYS.length).x,'负数返回null，正数越界取模循环（30粒靠循环分配烟囱）');
ok(wp.smokeLife(0,10)===0&&wp.smokeLife(10,10)===0&&wp.smokeLife(5,10)===0.5,'炊烟周期归一化：起点/整周期回零/中点半程');
ok(wp.smokeLife(3,10)<wp.smokeLife(6,10)&&wp.smokeLife(6,10)<wp.smokeLife(9,10),'周期内单调上升');
ok(wp.smokeLife(5,0)===0&&wp.smokeLife(5,-1)===0&&wp.smokeLife(NaN,10)===0,'非法周期安全归零');
ok(html.includes('makeHouse(-2.6,-1.3,1.15)')&&html.includes('makeHouse(0.1,-2.1,.9)')&&html.includes('makeHouse(2.7,-.6,.82)'),'index.html三座房坐标未漂移（炊烟对位依据）');
{
  const wsrc=readFileSync(join(root,'dlc','weather-plus.js'),'utf-8');
  ok(wsrc.includes('tickAmbient(dt){ tickLeaves(dt); tickDust(dt); tickSmoke(dt); }'),'炊烟已接入氛围tick管线');
  ok(wsrc.includes("smoke.material.opacity=inSandbox()?0:0.3"),'沙盒地图炊烟自动关闭');
  ok(wsrc.includes("color:0xcfd4d6"),'炊烟用浅灰白烟色');
}

// ---------- 高空积云：回绕纯逻辑/场景接线/漂移/沙盒关闭（美术硬门槛⑤光线有层次·美术线第3轮） ----------
ok(typeof wp.cloudWrap==='function','导出 cloudWrap 回绕纯函数');
ok(wp.cloudWrap(95,90)===-85&&wp.cloudWrap(-95,90)===85,'越界从另一侧回绕（±90）');
ok(wp.cloudWrap(0,90)===0&&wp.cloudWrap(89,90)===89&&wp.cloudWrap(90,90)===-90,'区间内不动，上边界落回 -half');
ok(Number.isNaN(wp.cloudWrap(NaN,90))&&wp.cloudWrap(5,0)===5&&wp.cloudWrap(5,-1)===5,'非法入参原样返回');

// ---------- 云影贴地：地形高度纯逻辑/同源校验/场景接线（美术线第5轮自主打磨） ----------
ok(typeof wp.cloudShadowY==='function','导出 cloudShadowY 贴地高度纯函数');
ok(Math.abs(wp.cloudShadowY(0,4.6)-0.09)<1e-9,'出生广场压平区云影高度 0.09（地面0.03+偏移0.06）');
{
  const x=10,z=20,expect=0.16*Math.sin(x*.48)*Math.cos(z*.38)+0.08*Math.sin(z*.9)+0.06;
  ok(Math.abs(wp.cloudShadowY(x,z)-expect)<1e-12,'一般地形点按 groundY 公式+0.06 贴地');
}
ok(wp.cloudShadowY(NaN,5)===0.06&&wp.cloudShadowY(5,Infinity)===0.06&&wp.cloudShadowY(undefined,undefined)===0.06,'非法入参安全回退 0.06');
{
  // 同源校验：weather-plus 复刻公式与 index.html groundY 公式逐字一致（炊烟坐标对位同款模式）
  const html2=readFileSync(join(root,'index.html'),'utf-8');
  const wsrc2=readFileSync(join(root,'dlc','weather-plus.js'),'utf-8');
  const FORMULA='0.16*Math.sin(x*.48)*Math.cos(z*.38)+0.08*Math.sin(z*.9)';
  ok(html2.includes('function groundY(x,z)')&&html2.includes(FORMULA),'index.html groundY 地形公式未漂移（云影对位依据）');
  ok(wsrc2.includes(FORMULA),'weather-plus 云影公式与 index.html groundY 同源');
  ok(wsrc2.includes('cloudShadowY(g.position.x,g.position.z)'),'云影创建即按地形贴地');
  ok(wsrc2.includes('s.position.y=cloudShadowY(s.position.x,s.position.z)'),'云影漂移时贴地高度跟随更新');
}
{
  // 场景级：积云组数量/高度/漂移/沙盒关闭
  const scene=new THREE.Scene(); scene.fog=new THREE.Fog(0xcfe4ea,40,140);
  const sun=new THREE.DirectionalLight(0xffffff,2.4); scene.add(sun);
  const skyMat={uniforms:{}};
  const camera=new THREE.PerspectiveCamera(48,1,0.1,400);
  const api=wp.initWeatherPlus({THREE,scene,sun,skyMat,hemi:null,camera,toast:()=>{},getPlayer:()=>[0,0],isTouch:true});
  const clds=scene.children.filter(o=>o.isGroup&&o.position.y>=19&&o.position.y<=23);
  ok(clds.length===4,'手机档积云4组（高度19~23米）');
  clds.forEach(g=>ok(g.children.length>=1&&g.children.every(m=>m.isMesh&&m.material.opacity===0.5),'积云由半透明白色面片拼合'));
  const shds=scene.children.filter(o=>o.isMesh&&o.material.color&&o.material.color.getHex()===0x223322);
  ok(shds.length===4&&shds.every(s=>Math.abs(s.position.y-wp.cloudShadowY(s.position.x,s.position.z))<1e-9),'云影4片按地形贴地（cloudShadowY）与云一一对应');
  ok(shds.every(s=>s.material.opacity===0.12),'云影低透明度软阴影（0.12）');
  const x0=clds[0].position.x, sx0=shds[0].position.x, sz0=shds[0].position.z;
  api.tick(1);
  const dx=clds[0].position.x-x0;
  ok(dx>0.4&&dx<1.0,`漂移速度0.5~0.9米/秒（实际 ${dx.toFixed(2)}）`);
  ok(Math.abs(shds[0].position.x-clds[0].position.x)<1e-9&&Math.abs(shds[0].position.z-sz0)<1e-9&&Math.abs(shds[0].position.x-sx0)>0.4,'云影跟随云水平位置移动');
  ok(Math.abs(shds[0].position.y-wp.cloudShadowY(shds[0].position.x,shds[0].position.z))<1e-9,'漂移后云影贴地高度随新位置更新');
  globalThis.window={__sbSaveNow:1};
  api.tick(1/60);
  ok(clds.every(g=>!g.visible)&&shds.every(s=>!s.visible),'沙盒地图积云与云影自动关闭');
  globalThis.window=undefined;
}
{
  const wsrc=readFileSync(join(root,'dlc','weather-plus.js'),'utf-8');
  ok(wsrc.includes('tickAmbient(dt);\n    tickClouds(dt);'),'积云已接入tick主循环');
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
