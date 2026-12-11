// 逻辑测试：node tests/logic.test.mjs（在 games/drop-duchy 目录下执行）
import * as L from '../logic.js';
import { COLS, ROWS, TARGET, MAX_TURNS, BUILDINGS, CARDS, RESEARCH, FACTIONS, SHAPES } from '../data.js';

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n); } };

// ---------- 套件1：新局与方块 ----------
console.log('套件1：新局与方块');
{
  const s = L.newState('agrarian', 42);
  ok(s.res.food === 30, '农邦开局30粮食');
  ok(s.deck.length === 10, '开局牌库10张');
  ok(s.piece && s.piece.cells.length === 4, '首块已生成4格');
  ok(s.phase === 'play' && s.turn === 1, '开局第1回合进行中');
  ok(!L.collides(s, s.piece.cells), '首块不与网格冲突');
  const s2 = L.newState('mercantile', 7);
  ok(s2.res.gold === 40, '商邦开局40金币');
  const s3 = L.newState('guild', 7);
  ok(s3.res.wood === 25 && s3.res.stone === 15, '匠邦开局25木15石');
}

// ---------- 套件2：移动/旋转/落地 ----------
console.log('套件2：移动旋转落地');
{
  const s = L.newState('agrarian', 99);
  const p = s.piece;
  // 把方块推到最左
  while (L.movePiece(s, -1));
  ok(s.piece.cells.every(([c]) => c >= 0), '左移不出界');
  while (L.movePiece(s, 1));
  ok(s.piece.cells.every(([c]) => c < COLS), '右移不出界');
  s.piece.cells = p.cells.map(([c, r]) => [c, r]);
  L.rotatePiece(s);
  ok(true, '旋转不抛错');
  L.hardDrop(s);
  ok(s.piece === null || s.piece, '落地不抛错');
  ok(s.turn === 2, '落地后进入第2回合');
  ok(s.grid.some(c => c), '落地写入领地格');
}

// ---------- 套件3：满行消除 ----------
console.log('套件3：满行消除');
{
  const s = L.newState('agrarian', 5);
  // 手动填满第9行（草原）
  for (let c = 0; c < COLS; c++) s.grid[L.idx(c, 9)] = { t: 'grass' };
  const food0 = s.res.food, pros0 = s.pros;
  // 落一块到第9行上方触发消除：直接调用内部逻辑——用 hardDrop 一块 I 到顶行不行，改为直接验证 clearRows 行为
  // 用公开路径：把方块设为第9行缺的那格上方不现实，这里直接测消除收益函数
  s.piece = { t: 'grass', key: 'I', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] };
  L.hardDrop(s); // 落在顶上，不消除，但推进回合
  // 再填满一行并让下一块触发
  for (let c = 0; c < COLS; c++) s.grid[L.idx(c, 8)] = { t: 'ore' };
  // 生成一块 O 落到第8行：直接操纵
  s.piece = { t: 'ore', key: 'O', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] };
  L.hardDrop(s);
  ok(s.res.stone >= 2, '消除矿脉行得石料');
  ok(s.pros > pros0, '消除得繁荣');
  // 消除后该行不应仍是满行（O 块上半截会随下落补进来，但不会立刻又满）
  const rowFull = s.grid.slice(8 * COLS, 8 * COLS + COLS).every(c => c);
  ok(!rowFull, '消除行已清空');
}

// ---------- 套件4：建筑与产出 ----------
console.log('套件4：建筑与产出');
{
  const s = L.newState('agrarian', 11);
  s.res = { food: 100, wood: 100, gold: 100, stone: 100 };
  // 农舍邻水加成
  s.grid[L.idx(0, 9)] = { t: 'water' };
  ok(L.playCard(s, 0, { c: 1, r: 9 }) === false, '手牌不含建筑牌时不能直接盖'); // 农邦手牌初始为空
  s.hand = ['c_farm'];
  ok(L.playCard(s, 0, { c: 1, r: 9 }) === true, '盖农舍成功');
  ok(s.buildings.length === 1 && s.built === 1, '建筑已登记');
  const out = L.buildingOutput(s, s.buildings[0]);
  ok(out.food === 3, '邻水农舍产出3粮(2+1)');
  const food0 = s.res.food;
  L.endTurn(s);
  ok(s.res.food === food0 + 3, '回合产出到账');
  // 市集邻建筑加成
  s.hand = ['c_market'];
  ok(L.playCard(s, 0, { c: 2, r: 9 }) === true, '盖市集成功');
  const mkt = s.buildings[1];
  const mOut = L.buildingOutput(s, mkt);
  ok(mOut.gold === 3, '邻建筑市集产出3金(2+1)');
}

// ---------- 套件5：研究 ----------
console.log('套件5：研究');
{
  const s = L.newState('guild', 13);
  s.res = { food: 100, wood: 100, gold: 100, stone: 100 };
  ok(L.research(s, 'cheap_build') === false, '未满足前置不能研究营造法式');
  ok(L.research(s, 'deep_farming') === true, '研究深耕成功');
  s.hand = ['c_farm'];
  ok(L.playCard(s, 0, { c: 3, r: 9 }) === true, '盖农舍成功');
  const out = L.buildingOutput(s, s.buildings[0]);
  ok(out.food === 3, '深耕后农舍+1粮');
  ok(L.research(s, 'cheap_build') === true, '满足前置后可研究营造法式');
  const cost = L.costOf(s, 'castle');
  ok(cost.wood === 38, '营造法式后城堡木材费 50→38');
}

// ---------- 套件6：牌与抽牌 ----------
console.log('套件6：牌与抽牌');
{
  const s = L.newState('mercantile', 21);
  ok(s.offers === null, '开局无抽牌');
  // 推进到第3回合触发抽牌
  while (s.turn < 3 && s.phase === 'play') L.hardDrop(s);
  ok(s.offers && s.offers.length === 3, '第3回合抽3张');
  const deckLen = s.deck.length, discLen = s.discard.length;
  L.pickOffer(s, 0);
  ok(s.offers === null && s.hand.length === 1, '挑牌进手牌');
  ok(s.deck.length === deckLen && s.discard.length === discLen + 2, '未选的2张回弃牌堆');
  // 抽空重洗
  s.deck = []; s.discard = ['c_farm', 'c_market', 'c_swap'];
  s.offers = null;
  while (s.turn % 3 !== 0 || true) break;
  // 直接调用内部：模拟下一轮抽牌
  s.turn = 5; // 5%3=2，下一回合6触发
  while (s.turn < 6 && s.phase === 'play') L.hardDrop(s);
  ok(s.offers && s.offers.length === 3, '牌库抽空后从弃牌堆重洗');
}

// ---------- 套件7：任务线 ----------
console.log('套件7：任务线');
{
  const s = L.newState('agrarian', 33);
  ok(s.questIdx === 0, '任务从第1步开始');
  s.acc.food = 40;
  // 触发任务结算：推进一回合
  L.hardDrop(s);
  ok(s.questIdx === 1, '累计40粮完成第1步');
  ok(s.res.wood >= 20, '任务奖励木材到账');
  // 第2步：2座产粮建筑
  s.res = { food: 200, wood: 200, gold: 200, stone: 200 };
  s.grid = Array(ROWS * COLS).fill(null); // 清空棋盘，确保目标格为空地
  s.hand = ['c_farm', 'c_granary'];
  ok(L.playCard(s, 0, { c: 2, r: 9 }) === true, '盖农舍');
  ok(L.playCard(s, 0, { c: 4, r: 9 }) === true, '盖粮仓'); // hand[0] 现在是 granary
  ok(s.questIdx >= 2, '两座产粮建筑完成第2步');
}

// ---------- 套件8：胜负与结算 ----------
console.log('套件8：胜负与结算');
{
  const s = L.newState('guild', 55);
  L.addPros(s, TARGET);
  L.hardDrop(s);
  ok(s.phase === 'over' && s.result === 'win', '繁荣达标获胜');
  ok(s.score > 0, '结算有得分');
  // 存档序列化
  const str = L.serialize(s);
  const back = L.deserialize(str);
  ok(back && back.faction === 'guild' && back.pros === s.pros, '存档往返一致');
  ok(L.deserialize('garbage') === null, '坏档返回空');
  // 堆满判负
  const s2 = L.newState('guild', 77);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS - 1; c++) s2.grid[L.idx(c, r)] = { t: 'grass' };
  // 生成的新块几乎必然放不下：强制多次
  let overflow = false;
  for (let i = 0; i < 30 && !overflow; i++) {
    if (s2.phase !== 'play') { overflow = true; break; }
    if (!s2.piece) { overflow = true; break; }
    L.hardDrop(s2);
  }
  ok(s2.phase === 'over' && s2.result === 'full', '堆满判负');
}

// ---------- 套件9：配置完整性 ----------
console.log('套件9：配置完整性');
{
  for (const [id, b] of Object.entries(BUILDINGS)) {
    ok(b.name && b.icon && b.cost && b.pros != null, `建筑 ${id} 字段完整`);
    if (b.faction) ok(FACTIONS[b.faction].unique === id, `专属建筑 ${id} 归属正确`);
  }
  for (const [id, c] of Object.entries(CARDS)) {
    if (c.type === 'building') ok(BUILDINGS[c.bid], `卡 ${id} 指向存在的建筑`);
    else ok(c.name && c.icon && c.desc, `行动牌 ${id} 字段完整`);
  }
  for (const [fid, f] of Object.entries(FACTIONS)) {
    ok(f.deck.every(c => CARDS[c]), `阵营 ${fid} 牌库引用有效`);
    ok(f.quests.length === 3, `阵营 ${fid} 任务线3步`);
    ok(f.quests.every(q => q.name && q.desc && q.target), `阵营 ${fid} 任务字段完整`);
  }
  for (const [id, r] of Object.entries(RESEARCH)) ok(r.req.every(q => RESEARCH[q]), `研究 ${id} 前置有效`);
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
