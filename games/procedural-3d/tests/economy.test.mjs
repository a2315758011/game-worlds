// 收集与经济包测试：node tests/economy.test.mjs（在 games/procedural-3d 目录下执行）
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname,join} from 'path';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const html=readFileSync(join(root,'index.html'),'utf-8');
const THREE=await import('file://'+join(root,'three.module.min.js'));
const eco=await import('file://'+join(root,'dlc','economy.js'));

let pass=0,fail=0;
const ok=(c,n)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n);}};

// ---------- 价格与交易 ----------
console.log('套件1：价格与交易');
ok(eco.priceOf('berry','buy')===5,'浆果买价5');
ok(eco.priceOf('berry','sell')===2,'浆果卖价2');
ok(eco.priceOf('mushroom','buy')===8,'蘑菇买价8');
ok(eco.priceOf('mushroom','sell')===3,'蘑菇卖价3');
ok(eco.priceOf('flower','buy')===15,'装饰花买价15');
ok(eco.priceOf('flower','sell')===0,'装饰花不可卖');
ok(eco.priceOf('nonexist','buy')===0,'未知物品价格为0');
{
  const r=eco.trade('berry','buy',10);
  ok(r.ok===true&&r.coins===5,'10币买浆果成功剩5');
  const r2=eco.trade('berry','buy',3);
  ok(r2.ok===false&&r2.coins===3,'3币买浆果失败余额不变');
  const r3=eco.trade('berry','sell',10);
  ok(r3.ok===true&&r3.coins===12,'卖浆果得2币');
  const r4=eco.trade('flower','sell',10);
  ok(r4.ok===false,'卖装饰花被拒');
}

// ---------- 图鉴判定 ----------
console.log('套件2：图鉴判定');
{
  ok(eco.dexCheck({}).count===0&&!eco.dexCheck({}).done,'空图鉴0/4未完成');
  ok(eco.dexCheck({coin:true,berry:true}).count===2,'记录2项计数2');
  const full=eco.dexCheck({coin:true,berry:true,mushroom:true,flower:true});
  ok(full.done===true,'集齐4项图鉴完成');
  const over=eco.dexCheck({coin:true,berry:true,mushroom:true,flower:true,extra:true});
  ok(over.done===true,'多余记录不影响完成判定');
}

// ---------- 刷新计时 ----------
console.log('套件3：刷新计时');
{
  const t={a:2.5};
  ok(eco.respawnTick(t,'a',1,1)===false,'未到时间不刷新');
  ok(eco.respawnTick(t,'a',2,1)===true,'到时间触发刷新');
  ok(!('a' in t),'刷新后计时器清除');
  ok(eco.respawnTick({},'x',1,1)===false,'无计时器不刷新');
  const t2={b:5};
  ok(eco.respawnTick(t2,'b',3,0)===false,'limit=0到时不刷新');
}

// ---------- localStorage 存取 ----------
console.log('套件4：存取（stub localStorage）');
{
  const mem={};
  const store={getItem:k=>mem[k]??null,setItem:(k,v)=>{mem[k]=String(v);}};
  ok(eco.ecoSave(store,{coins:7,bag:{berry:2},dex:{coin:true}})===true,'保存成功');
  const d=eco.ecoLoad(store);
  ok(d&&d.coins===7&&d.bag.berry===2&&d.dex.coin===true,'读回一致');
  ok(eco.ecoLoad({getItem:()=>null})===null,'空存档返回null');
  mem['qf-eco-state']='{broken';
  ok(eco.ecoLoad(store)===null,'损坏存档安全返回null');
  mem['qf-eco-state']='{"coins":-5}';
  ok(eco.ecoLoad(store).coins===0,'负数金币被钳为0');
  mem['qf-eco-state']='{"coins":1.7}';
  ok(eco.ecoLoad(store).coins===1,'小数金币取整');
}

// ---------- 接线存在性（index.html 由集成者负责，这里只验证模块可导入） ----------
console.log('套件5：模块导出');
ok(typeof eco.initEconomy==='function','initEconomy 可导入');
ok(eco.COIN_RESPAWN===600&&eco.BUSH_RESPAWN===120&&eco.GROW_TIME===30,'常量：金币10分/丛2分/生长30秒');
ok(eco.BERRY_PER_BUSH===3,'长成结3颗浆果');

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
