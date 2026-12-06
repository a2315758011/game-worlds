import { FILTERS, cycleFilter, filterSave, filterLoad } from '../dlc/filters.js';

let pass=0, fail=0;
function ok(cond, name){ if(cond){pass++; console.log('  ✓ '+name);} else {fail++; console.log('  ✗ '+name);} }

console.log('套件：滤镜定义');
ok(Array.isArray(FILTERS) && FILTERS.length>=6, '至少6种滤镜');
ok(new Set(FILTERS.map(f=>f.id)).size===FILTERS.length, 'id唯一');
ok(FILTERS.every(f=>typeof f.id==='string'&&f.id), 'id非空');
ok(FILTERS.every(f=>typeof f.name==='string'&&f.name), 'name非空');
ok(FILTERS.every(f=>f.id==='none'?(f.css===''):(typeof f.css==='string'&&f.css)), 'css合法（原色为空，其余非空）');
ok(FILTERS[0].id==='none', '第一个是原色');

console.log('套件：循环切换');
ok(cycleFilter('none')==='warm', '原色→暖阳');
ok(cycleFilter('warm')==='cold', '暖阳→冷冽');
ok(cycleFilter('night')==='none', '夜视→原色（循环）');
ok(cycleFilter('unknown-id')==='none', '未知id回到第一个');
ok(cycleFilter('none', [{id:'a'},{id:'b'}])==='a', '自定义表可用');

console.log('套件：存取恢复');
const mem = { data:{}, getItem(k){return this.data[k]??null}, setItem(k,v){this.data[k]=String(v)} };
ok(filterSave(mem,'retro')===true, '保存成功');
ok(filterLoad(mem)==='retro', '读取恢复');
ok(filterSave(mem,'cold')===true && filterLoad(mem)==='cold', '覆盖保存');
const broken = { getItem(){throw new Error('x')}, setItem(){throw new Error('x')} };
ok(filterSave(broken,'a')===false, '存储异常不抛出');
ok(filterLoad(broken)===null, '读取异常返回null');

console.log(`结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
