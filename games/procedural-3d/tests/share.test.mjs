// 分享创作包测试
import { checksum, encodePlacements, decodePlacements } from '../dlc/share.js';
let pass=0, fail=0;
const t=(name,cond)=>{ if(cond){pass++;console.log('  ✓',name)}else{fail++;console.log('  ✗',name)} };

console.log('编码解码往返');
const sample=['tree|1.00|2.00','house|-3.50|0.25','dirt|10.00|10.00'];
{
  const code=encodePlacements(sample);
  t('带前缀', code.startsWith('GW3D:'));
  const back=decodePlacements(code);
  t('往返一致', JSON.stringify(back)===JSON.stringify(sample));
}
{
  const back=decodePlacements(encodePlacements([]));
  t('空地图往返', Array.isArray(back)&&back.length===0);
}

console.log('校验和防篡改');
{
  const code=encodePlacements(sample);
  const tampered=code.slice(0,-1)+(code.endsWith('0')?'1':'0');
  t('改内容报错', decodePlacements(tampered)===null);
  t('改校验和报错', decodePlacements('GW3D:0000:'+code.slice(10))===null);
}

console.log('非法输入');
t('null输入', decodePlacements(null)===null);
t('数字输入', decodePlacements(123)===null);
t('无前缀', decodePlacements('hello world')===null);
t('坏base64', decodePlacements('GW3D:abcd:!!!not-base64!!!')===null);
t('坏json', decodePlacements('GW3D:'+checksum('[x')+':'+Buffer.from('[x').toString('base64'))===null);
t('非数组json', decodePlacements('GW3D:'+checksum('{}')+':'+Buffer.from('{}').toString('base64'))===null);
t('元素格式过滤', JSON.stringify(decodePlacements('GW3D:'+checksum('["bad","tree|1.00|2.00"]')+':'+Buffer.from('["bad","tree|1.00|2.00"]').toString('base64')))===JSON.stringify(['tree|1.00|2.00']));

console.log('校验和稳定性');
t('同输入同校验和', checksum('abc')===checksum('abc'));
t('不同输入不同校验和', checksum('abc')!==checksum('abd'));

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail?1:0);
