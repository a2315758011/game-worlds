import { CHAPTERS, storyAdvance, reachCheck, storySave, storyLoad } from '../dlc/story.js';

let pass=0, fail=0;
function ok(cond, name){ if(cond){pass++; console.log('  ✓ '+name);} else {fail++; console.log('  ✗ '+name);} }

console.log('套件：章节定义');
ok(CHAPTERS.length===3, '共3章');
ok(CHAPTERS.every(c=>c.name&&c.intro&&c.outro), '章节名/开场/收尾文案齐全');
ok(CHAPTERS.every(c=>Array.isArray(c.goals)&&c.goals.length>=3), '每章至少3个目标');
const validTypes = new Set(['chop','place','walk','jump','shot','gather','reach']);
ok(CHAPTERS.every(c=>c.goals.every(g=>validTypes.has(g.type)&&g.n>0&&g.label)), '目标类型/数量/文案合法');

console.log('套件：推进逻辑');
let st = { ch:0, gi:0, prog:0 };
let r = storyAdvance(st, {type:'walk', n:30});
ok(r.state.prog===30 && r.doneGoals.length===0, '事件计数累计');
r = storyAdvance(r.state, {type:'walk', n:20});
ok(r.doneGoals.length===1 && r.state.gi===1 && r.state.prog===0, '目标完成推进到下一个');
r = storyAdvance(r.state, {type:'chop', n:5});
ok(r.doneGoals.length===0 && r.state.gi===1, '类型不匹配不推进');
// 连续完成第一章剩余目标
r = storyAdvance(r.state, {type:'jump', n:5});
ok(r.doneGoals.length===1 && r.state.gi===2, '跳跃目标完成');
r = storyAdvance(r.state, {type:'gather', n:3});
ok(r.chapterDone==='序章 · 初到小岛' && r.state.ch===1 && r.state.gi===0, '章节完成切换到下一章');
ok(r.announce && r.announce.kind==='intro', '新章节播报开场文案');
// 超量事件
r = storyAdvance(r.state, {type:'chop', n:99});
ok(r.doneGoals.length===1 && r.state.prog===0, '超量完成正常推进不溢出');
// 全部完成
let s2 = { ch:2, gi:3, prog:0 };
r = storyAdvance(s2, {type:'chop', n:15});
ok(r.chapterDone==='第二章 · 小岛达人' && r.allDone===true, '最终章完成后 allDone');
r = storyAdvance(r.state, {type:'walk', n:10});
ok(r.allDone===true && r.doneGoals.length===0, '完成后事件不再推进');

console.log('套件：reach 判定');
ok(reachCheck(0,0,50)===true, '中心点在半径内');
ok(reachCheck(30,40,50)===true, '边界点在半径内');
ok(reachCheck(30,41,50)===false, '边界外判定');

console.log('套件：存取恢复');
const mem = { data:{}, getItem(k){return this.data[k]??null}, setItem(k,v){this.data[k]=String(v)} };
ok(storySave(mem,{ch:1,gi:2,prog:7})===true, '保存成功');
const ld = storyLoad(mem);
ok(ld.ch===1&&ld.gi===2&&ld.prog===7, '读取恢复');
const bad = { getItem(){return 'not json'}, setItem(){} };
ok(storyLoad(bad)===null, '损坏存档返回null不抛出');

console.log(`结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
