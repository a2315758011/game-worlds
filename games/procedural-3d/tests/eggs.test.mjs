// 彩蛋包测试
import { konamiStep, ringStep, EGGS } from '../dlc/eggs.js';
let pass=0, fail=0;
const t=(name,cond)=>{ if(cond){pass++;console.log('  ✓',name)}else{fail++;console.log('  ✗',name)} };
const KONAMI=['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight'];

console.log('彩蛋定义');
t('至少5个', EGGS.length>=5);
t('id唯一', new Set(EGGS.map(e=>e.id)).size===EGGS.length);
t('文案非空', EGGS.every(e=>e.name&&e.line));

console.log('秘技序列');
{
  let seq=[];
  for(let i=0;i<KONAMI.length-1;i++) seq=konamiStep(seq,KONAMI[i]);
  t('前7键未触发', seq.length===KONAMI.length-1);
  seq=konamiStep(seq,KONAMI[KONAMI.length-1]);
  t('第8键完成清空', seq.length===0);
}
{
  let seq=[];
  for(let i=0;i<4;i++) seq=konamiStep(seq,KONAMI[i]);
  seq=konamiStep(seq,'KeyA'); // 失配
  t('失配清空', seq.length===0);
  seq=konamiStep(seq,'ArrowUp');
  t('失配后按首键回退前缀', seq.length===1);
}
{
  let seq=[];
  seq=konamiStep(seq,'ArrowLeft'); // 单按末键不触发
  t('单按末键不成序列', seq.length===0);
}

console.log('环岛判定');
{
  let st={acc:0,prev:null}, done=false, steps=0;
  for(let a=0;a<=360.5;a+=0.5){ // 顺时针一圈（半径10）
    const rad=a*Math.PI/180;
    const r=ringStep(st,Math.cos(rad)*10,Math.sin(rad)*10);
    st={acc:r.acc,prev:r.prev}; done=done||r.done; steps++;
  }
  t('顺时针一圈触发', done);
}
{
  let st={acc:0,prev:null}, done=false;
  for(let a=0;a<=360.5;a+=0.5){ // 逆时针一圈
    const rad=-a*Math.PI/180;
    const r=ringStep(st,Math.cos(rad)*10,Math.sin(rad)*10);
    st={acc:r.acc,prev:r.prev}; done=done||r.done;
  }
  t('逆时针一圈触发', done);
}
{
  let st={acc:0,prev:null}, done=false;
  for(let x=0;x<=40;x+=0.5){ // 直线穿行不触发（且出圈清零）
    const r=ringStep(st,x,0.01);
    st={acc:r.acc,prev:r.prev}; done=done||r.done;
  }
  t('直线不触发', !done&&st.acc===0);
}
{
  let st={acc:0,prev:null}, done=false;
  for(let a=0;a<=180;a+=0.5){ // 半圈不触发
    const rad=a*Math.PI/180;
    const r=ringStep(st,Math.cos(rad)*10,Math.sin(rad)*10);
    st={acc:r.acc,prev:r.prev}; done=done||r.done;
  }
  t('半圈不触发', !done);
}
{
  let st={acc:0,prev:null}, done=false;
  // 半圈 → 出圈（清零）→ 再半圈：累计不应连起来
  const arc=(from,to,rr)=>{ for(let a=from;a<=to;a+=0.5){ const rad=a*Math.PI/180; const r=ringStep(st,Math.cos(rad)*rr,Math.sin(rad)*rr); st={acc:r.acc,prev:r.prev}; done=done||r.done; } };
  arc(0,180,10); arc(181,540,60); arc(541,720,10);
  t('出圈清零不误触发', !done&&Math.abs(st.acc)<=Math.PI+0.1);
}

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
