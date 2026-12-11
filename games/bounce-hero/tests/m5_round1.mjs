// 第5届斗蛐蛐第1轮红队修复回归（2026-12-07）
// 覆盖：①招财猫击杀加金（killGoldBonus 纯函数）②致命一击遗物对新球生效 ③老球暴击路径不受影响
import { fireBlock, killGoldBonus, BLOCK_TYPES } from '../logic.js';

const results = [];
let fails = 0;
function ok(cond, name, extra = '') {
  if (cond) results.push(`  ✓ ${name}`);
  else { results.push(`  ✗ ${name}${extra ? `（${extra}）` : ''}`); fails++; }
}
const mk = (hp) => ({ col: 2, y: 3, hp, maxHp: 100, slowF: 1, slowT: 0, poisonDps: 0, poisonT: 0 });

console.log('== 修复一：招财猫击杀加金（killGoldBonus） ==');
ok(killGoldBonus([]) === 0, '空场无加金');
ok(killGoldBonus([{ type: 'cat', star: 1 }]) === 1, '1星招财猫每杀+1金');
ok(killGoldBonus([{ type: 'cat', star: 3 }]) === 3, '3星招财猫每杀+3金');
ok(killGoldBonus([{ type: 'cat', star: 2 }, { type: 'cat', star: 1 }]) === 3, '两只招财猫按星数叠加');
ok(killGoldBonus([{ type: 'cat', star: 2, ghost: true }]) === 0, '队友幽灵塔不计入自己加金');
ok(killGoldBonus([{ type: 'archer', star: 3 }]) === 0, '无goldSteal的球不产加金');

console.log('== 修复二：致命一击遗物对新球生效 ==');
{
  const b = { col: 2, row: 5, type: 'boulder', star: 1, cd: 0 };
  const m = mk(100);
  fireBlock(b, [m], { critChance: 1, rng: () => 0 });
  ok(m.hp === 100 - 14, '石弹手吃遗物暴击伤害翻倍', `hp=${m.hp}`);
  const b2 = { col: 2, row: 5, type: 'boulder', star: 1, cd: 0 };
  const m2 = mk(100);
  fireBlock(b2, [m2], { critChance: 0, rng: () => 0 });
  ok(m2.hp === 100 - 7, '无遗物时石弹手正常伤害', `hp=${m2.hp}`);
  const cb = { col: 2, row: 5, type: 'crossbow', star: 1, cd: 0 };
  const m3 = mk(100);
  fireBlock(cb, [m3], { critChance: 0.15, rng: () => 0 });
  ok(m3.hp === 100 - 18, '弩手自带暴击与遗物叠加（0.2+0.15判定，双倍）', `hp=${m3.hp}`);
}
console.log('== 修复二旁证：老球暴击路径不受影响 ==');
{
  const a = { col: 2, row: 5, type: 'archer', star: 1, cd: 0 };
  const m = mk(100);
  fireBlock(a, [m], { critChance: 1, rng: () => 0 });
  ok(m.hp === 100 - BLOCK_TYPES.archer.dmg * 2, '弓手（老路径）遗物暴击仍翻倍', `hp=${m.hp}`);
}

for (const r of results) console.log(r);
console.log(`\n结果：${results.length - fails} 通过，${fails} 失败`);
if (fails) process.exit(1);
