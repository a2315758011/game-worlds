// 每日任务与成就包测试：node tests/quests.test.mjs
import {readFileSync} from 'fs';
import {fileURLToPath} from 'url';
import {dirname,join} from 'path';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const q=await import('file://'+join(root,'dlc','quests.js'));

let pass=0,fail=0;
const ok=(c,n)=>{if(c){pass++;console.log('  ✓',n);}else{fail++;console.log('  ✗',n);}};

// ---------- 随机分配 ----------
console.log('套件1：任务随机分配');
{
  const a=q.rollDaily(12345), b=q.rollDaily(12345), c=q.rollDaily(999);
  ok(a.length===3,'每天3个任务');
  ok(a[0].id===b[0].id&&a[1].id===b[1].id&&a[2].id===b[2].id,'同种子分配一致');
  ok(a.every(x=>x.prog===0&&!x.done),'初始进度为0未完成');
  const ids=new Set(a.map(x=>x.id));
  ok(ids.size===3,'3个任务不重复');
  ok(a.every(x=>q.QUEST_POOL.some(p=>p.id===x.id)),'任务来自任务池');
  ok(a.some(x=>x.id!==c[0].id)||a.some(x=>x.id!==c[1].id),'不同种子大概率不同');
  // 极端种子不崩
  ok(q.rollDaily(0).length===3,'种子0安全');
  ok(q.rollDaily(1).length===3,'种子1安全');
}

// ---------- 进度累计与完成 ----------
console.log('套件2：进度与完成判定');
{
  const qs=[{id:'jump20',type:'jump',n:20,label:'跳跃 x20',prog:0,done:false},
            {id:'walk100',type:'walk',n:100,label:'行走 100 米',prog:0,done:false}];
  let done=q.applyProgress(qs,'jump',5);
  ok(done.length===0&&qs[0].prog===5,'跳跃+5未完成');
  done=q.applyProgress(qs,'jump',15);
  ok(done.length===1&&qs[0].done===true&&qs[0].prog===20,'跳跃满20完成');
  done=q.applyProgress(qs,'jump',10);
  ok(done.length===0&&qs[0].prog===20,'已完成任务不再累计');
  q.applyProgress(qs,'walk',60);
  done=q.applyProgress(qs,'walk',40);
  ok(done.length===1&&qs[1].prog===100,'行走满100完成');
  done=q.applyProgress(qs,'chop',10);
  ok(done.length===0,'无关类型不影响');
  // 超额上报钳制
  const q2=[{id:'shot1',type:'shot',n:1,label:'截图 x1',prog:0,done:false}];
  q.applyProgress(q2,'shot',99);
  ok(q2[0].prog===1&&q2[0].done===true,'超额上报进度钳制到n');
}

// ---------- 成就 ----------
console.log('套件3：成就达成');
{
  const totals={chop:100,walk:9999,jump:0};
  const got=q.checkAchievements(totals,{});
  ok(got.length===1&&got[0].id==='chop100','砍树100达成');
  ok(got.every(a=>a.id!=='walk10km'),'行走未满不达成');
  const got2=q.checkAchievements({chop:100,walk:10000,jump:500,place:500,shot:50,gather:200},{chop100:true});
  ok(got2.every(a=>a.id!=='chop100'),'已解锁成就不重复');
  ok(got2.some(a=>a.id==='walk10km'),'行走满10km达成');
  const all=q.checkAchievements({chop:1000,walk:100000,jump:500,place:500,shot:50,gather:200},{});
  ok(all.length===8,'全满8个成就全达成');
}

// ---------- 跨天 ----------
console.log('套件4：跨天重置');
{
  ok(q.localDate(new Date(2026,11,6))==='2026-12-06','日期格式YYYY-MM-DD');
  ok(q.localDate(new Date(2026,0,3))==='2026-01-03','个位月日补零');
  ok(q.isSameDay('2026-12-06','2026-12-06')===true,'同日判定');
  ok(q.isSameDay('2026-12-06','2026-12-07')===false,'跨日判定');
}

// ---------- 存取 ----------
console.log('套件5：存取（stub localStorage）');
{
  const mem={};
  const store={getItem:k=>mem[k]??null,setItem:(k,v)=>{mem[k]=String(v);}};
  ok(q.questSave(store,{day:'2026-12-06',totals:{chop:5},unlocked:{chop100:true},quests:[{id:'x'}]})===true,'保存成功');
  const d=q.questLoad(store);
  ok(d&&d.day==='2026-12-06'&&d.totals.chop===5&&d.unlocked.chop100===true,'读回一致');
  ok(q.questLoad({getItem:()=>null})===null,'空存档返回null');
  mem['qf-quest-state']='{broken';
  ok(q.questLoad(store)===null,'损坏存档安全返回null');
  mem['qf-quest-state']='{"day":123,"totals":null,"quests":"x"}';
  const bad=q.questLoad(store);
  ok(bad&&bad.day===''&&Array.isArray(bad.quests)&&bad.quests.length===0,'异常字段类型兜底');
}

// ---------- 常量 ----------
console.log('套件6：定义完整性');
ok(q.QUEST_POOL.length===6,'任务池6种');
ok(q.ACHIEVEMENTS.length>=5&&q.ACHIEVEMENTS.length<=8,'成就5-8个');
ok(q.ACHIEVEMENTS.every(a=>q.QUEST_POOL.some(p=>p.type===a.type)),'成就类型与埋点类型对齐');

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
