// 前四卡默认白卡解锁回归（2026-12-14 用户要求）
import { BLOCK_TYPES, RARITY_TIERS, fragTierOfCard } from '../logic.js';
import fs from 'fs';

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name); } };

const first4 = Object.keys(BLOCK_TYPES).slice(0, 4);
ok(JSON.stringify(first4) === JSON.stringify(['archer', 'cannon', 'ice', 'poison']), `前四卡为弓手/炮手/冰法/毒师（${first4.join(',')}）`);
ok(first4.every(id => BLOCK_TYPES[id].rarity === 0), '前四卡稀有度均为白卡');
ok(first4.every(id => fragTierOfCard(id) === 'white'), '前四卡碎片档位均为白');
ok(RARITY_TIERS[0].length === 9 && RARITY_TIERS[1].length === 5, `稀有度池同步（白${RARITY_TIERS[0].length}张/蓝${RARITY_TIERS[1].length}张）`);

const src = fs.readFileSync('./main.js', 'utf8');
ok(/const DEFAULT_UNLOCKED = \['archer', 'cannon', 'ice', 'poison', 'slingshot'\]/.test(src), '默认解锁列表含前四卡+弹弓');
ok(/DEFAULT_UNLOCKED\.includes\(id\) \|\| G\.unlocked\.includes\(id\)/.test(src), '图鉴渲染按默认解锁判定');
ok(/if \(DEFAULT_UNLOCKED\.includes\(id\)\) \{ renderDeckPicker\(\); return; \}/.test(src), '默认解锁卡不消耗碎片');

console.log(fail === 0 ? `前四卡默认解锁 PASS（${pass}项）` : `前四卡默认解锁 FAIL（${fail}项）`);
process.exit(fail === 0 ? 0 : 1);
