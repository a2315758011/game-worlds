// 区域落位回归：合作模式自己区域满后溢出到队友区域 + 双路线本端区域优先
import fs from 'fs';
const src = fs.readFileSync('./main.js', 'utf8');
const pick = (name) => {
  const m = src.match(new RegExp(`^function ${name}\\([^)]*\\) \\{[\\s\\S]*?^\\}`, 'm'));
  if (!m) throw new Error('未找到函数 ' + name);
  return m[0];
};

// 地图：P1区域2格，P2区域2格，其余空
const map = { cols: 4, rows: 2, playerAreas: [[[0, 0], [1, 0]], [[2, 0], [3, 0]]], towerCells: [], path: [], walls: [] };
const zones = map.playerAreas;
const zoneSets = zones.map(z => new Set(z.map(p => p.join(','))));

function makeG(blocks, mode, myIdx = 0) {
  return {
    blocks, pending: [], gold: 0, rng: () => 0.42, // 固定随机，取池子中间偏前的格子
    mp: { on: mode === 'mp', coop: mode === 'coop', dual: mode === 'dual', myIdx, client: null },
    cmap: map,
  };
}
const ctx = `const G = argumentsG;
const cmapZones = zones, cmapZoneSets = zoneSets, cmapWalls = new Set();
const MC = () => map.cols, MR = () => map.rows;
const inAnyZone = (c, r) => cmapZoneSets.some(z => z.has(c + ',' + r));
const PENDING_MAX = 5;
const mpSend = () => {};`;

const code = `
${ctx}
${pick('myZoneHasRoom')}
${pick('canPlaceAt')}
${pick('placeCard')}
`;
const fn = new Function('argumentsG', 'zones', 'zoneSets', 'map', code + '; return { canPlaceAt, placeCard, G };');

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name); }
}
const block = (c, r) => ({ col: c, row: r, type: 'archer', star: 1 });
const card = { type: 'archer', rarity: 'common', star: 1 };

// 1. 合作：自己区域有空位 → 只能摆自己区域
let run = fn(makeG([], 'coop', 0), zones, zoneSets, map);
ok(run.canPlaceAt(0, 0) === true, '合作·自己区域有空位：自己格子可摆');
ok(run.canPlaceAt(2, 0) === false, '合作·自己区域有空位：队友格子不可摆');

// 2. 合作：自己区域满 → 溢出到队友区域
run = fn(makeG([block(0, 0), block(1, 0)], 'coop', 0), zones, zoneSets, map);
ok(run.canPlaceAt(2, 0) === true, '合作·自己区域满：队友格子可摆（溢出）');
const before = run.G.blocks.length;
run.placeCard({ ...card });
ok(run.G.blocks.length === before + 1 && !run.G.blocks.some(b => b.col === 0 && b.row === 0 && b.star === 1 && b.type === 'archer' && run.G.blocks.filter(x => x.col === 0 && x.row === 0).length > 1), '合作·自己区域满：不会叠在被占格上');
const card2 = { ...card };
const where = run.placeCard(card2);
ok(where === 'field' && run.G.blocks.some(b => b.col === 2 && b.row === 0), '合作·自己区域满：抽卡落进队友区域');

// 3. 合作：两边都满 → 进待选栏
run = fn(makeG([block(0, 0), block(1, 0), block(2, 0), block(3, 0)], 'coop', 0), zones, zoneSets, map);
ok(run.placeCard({ ...card }) === 'pending', '合作·两边都满：进待选栏');

// 4. 合作P2：自己（区域2）满 → 溢出到P1区域
run = fn(makeG([block(2, 0), block(3, 0)], 'coop', 1), zones, zoneSets, map);
ok(run.canPlaceAt(0, 0) === true, '合作P2·自己区域满：P1格子可摆');
const where2 = run.placeCard({ ...card });
ok(where2 === 'field' && run.G.blocks.some(b => (b.col === 0 && b.row === 0) || (b.col === 1 && b.row === 0)), '合作P2·自己区域满：抽卡落进P1区域');

// 5. 双路线P2：抽卡优先落自己区域（此前会优先挤进P1区域）
run = fn(makeG([], 'dual', 1), zones, zoneSets, map);
const where3 = run.placeCard({ ...card });
ok(where3 === 'field' && run.G.blocks.some(b => b.col === 2 || b.col === 3), '双路线P2：抽卡优先落P2自己区域');

// 6. 双路线P2：自己满 → 落P1区域
run = fn(makeG([block(2, 0), block(3, 0)], 'dual', 1), zones, zoneSets, map);
const where4 = run.placeCard({ ...card });
ok(where4 === 'field' && run.G.blocks.some(b => b.col === 0 || b.col === 1), '双路线P2·自己满：落P1区域');

// 7. 1V1（2026-12-12 用户反馈）：自己区域有空位 → 只能摆自己区域
run = fn(makeG([], 'mp', 0), zones, zoneSets, map);
ok(run.canPlaceAt(0, 0) === true, '1V1·自己区域有空位：自己格子可摆');
ok(run.canPlaceAt(2, 0) === false, '1V1·自己区域有空位：对手格子不可摆');

// 8. 1V1（2026-12-13 用户反馈）：自己区域满 → 不再往对手区域塞，直接进待选栏
run = fn(makeG([block(0, 0), block(1, 0)], 'mp', 0), zones, zoneSets, map);
ok(run.canPlaceAt(2, 0) === false, '1V1·自己区域满：对手格子不可摆');
ok(run.placeCard({ ...card }) === 'pending', '1V1·自己区域满：抽卡进待选栏');

// 9. 单机自定义图（2026-12-13）：保留多区域溢出，自己满后落其他区域
run = fn(makeG([block(0, 0), block(1, 0)], 'dual', 0), zones, zoneSets, map);
ok(run.canPlaceAt(2, 0) === true, '单机图·自己区域满：其他区域格子可摆');
const where5 = run.placeCard({ ...card });
ok(where5 === 'field' && run.G.blocks.some(b => b.col === 2 || b.col === 3), '单机图·自己区域满：抽卡落其他区域');

console.log(fail === 0 ? `溢出校验 PASS（${pass}项）` : `溢出校验 FAIL（${fail}项）`);
process.exit(fail === 0 ? 0 : 1);
