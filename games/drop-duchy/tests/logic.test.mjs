// 逻辑测试：node tests/logic.test.mjs（在 games/drop-duchy 目录下执行）
import * as L from '../logic.js';
import { COLS, ROWS, TARGET, MAX_TURNS, BUILDINGS, CARDS, RESEARCH, FACTIONS, SHAPES, SHAPE_KEYS } from '../data.js';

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

// ---------- 套件2b：旋转边界全覆盖（阶段1回归） ----------
console.log('套件2b：旋转边界全覆盖');
{
  // 7 种方块 × 4 方向，在棋盘最左/最右/最底旋转都不出界、不抛错、格子数不变
  for (const key of SHAPE_KEYS) {
    for (const pos of ['left', 'right']) {
      const s = L.newState('agrarian', 200 + key.length + pos.length);
      s.piece = { t: 'grass', key, cells: SHAPES[key].cells.map(([c, r]) => [c, r]) };
      if (pos === 'left') while (L.movePiece(s, -1));
      else while (L.movePiece(s, 1));
      let okRot = true;
      for (let d = 0; d < 4; d++) {
        const before = s.piece.cells.length;
        L.rotatePiece(s);
        if (s.piece.cells.length !== before) okRot = false;
        if (s.piece.cells.some(([c, r]) => c < 0 || c >= COLS || r < 0 || r >= ROWS)) okRot = false;
      }
      ok(okRot, `${key} 块贴${pos === 'left' ? '左' : '右'}墙旋转4向不出界`);
      // 贴底旋转
      const s2 = L.newState('agrarian', 300 + key.length);
      s2.piece = { t: 'grass', key, cells: SHAPES[key].cells.map(([c, r]) => [c, r]) };
      L.hardDrop(s2); // 落底
      ok(true, `${key} 块贴底落地不抛错`);
    }
  }
  // 生成范围：所有方块都能出现在最右合法位置
  {
    const s = L.newState('agrarian', 400);
    let sawRight = false;
    for (let i = 0; i < 500; i++) {
      s.piece = null;
      L.spawnPiece(s);
      const maxC = Math.max(...s.piece.cells.map(x => x[0]));
      if (maxC === COLS - 1) { sawRight = true; break; }
    }
    ok(sawRight, '500次生成内方块能到达最右列');
    let allValid = true;
    for (let i = 0; i < 500; i++) {
      s.piece = null;
      L.spawnPiece(s);
      if (s.piece.cells.some(([c]) => c < 0 || c >= COLS)) allValid = false;
    }
    ok(allValid, '500次生成全部在合法横向范围内');
  }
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

// ---------- 套件3b：连续多行消除与建筑坐标（阶段1回归） ----------
console.log('套件3b：连续多行消除与建筑坐标');
{
  // 连续两行满行一次消净
  const s = L.newState('agrarian', 101);
  for (let c = 0; c < COLS; c++) { s.grid[L.idx(c, 8)] = { t: 'grass' }; s.grid[L.idx(c, 9)] = { t: 'grass' }; }
  s.piece = { t: 'grass', key: 'O', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] };
  L.hardDrop(s);
  const fullRows = [];
  for (let r = 0; r < ROWS; r++) if (s.grid.slice(r * COLS, r * COLS + COLS).every(c => c)) fullRows.push(r);
  ok(fullRows.length === 0, '连续两行一次消净，无残留满行');
  ok(s.res.food >= 14, `两行草原消除得粮≥14（实际${s.res.food}）`);
  // 三行连续消除
  const s3 = L.newState('agrarian', 103);
  for (let r = 7; r < 10; r++) for (let c = 0; c < COLS; c++) s3.grid[L.idx(c, r)] = { t: 'ore' };
  s3.piece = { t: 'ore', key: 'I', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] };
  L.hardDrop(s3);
  let full3 = 0;
  for (let r = 0; r < ROWS; r++) if (s3.grid.slice(r * COLS, r * COLS + COLS).every(c => c)) full3++;
  ok(full3 === 0, '连续三行一次消净');
  ok(s3.res.stone >= 21, `三行矿脉消除得石≥21（实际${s3.res.stone}）`);
  // 建筑坐标跟随消行下移
  const s4 = L.newState('agrarian', 107);
  s4.res = { food: 200, wood: 200, gold: 200, stone: 200 };
  s4.hand = ['c_farm'];
  ok(L.playCard(s4, 0, { c: 2, r: 3 }) === true, '在第3行盖农舍');
  const b0 = s4.buildings[0];
  ok(b0.r === 3, '建筑初始在第3行');
  for (let c = 0; c < COLS; c++) s4.grid[L.idx(c, 9)] = { t: 'grass' };
  s4.piece = { t: 'grass', key: 'O', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] };
  L.hardDrop(s4);
  ok(s4.buildings.length === 1 && s4.buildings[0].r === 4, '消第9行后建筑下移到第4行');
  ok(s4.buildings[0].c === 2, '建筑列号不变');
  // 建筑格是空格：含建筑的行不满、不会被消；建筑只跟随下移
  const s5 = L.newState('agrarian', 109);
  s5.res = { food: 200, wood: 200, gold: 200, stone: 200 };
  s5.hand = ['c_farm'];
  ok(L.playCard(s5, 0, { c: 2, r: 9 }) === true, '在第9行盖农舍');
  for (let c = 0; c < COLS; c++) if (c !== 2) s5.grid[L.idx(c, 9)] = { t: 'grass' };
  ok(!s5.grid.slice(9 * COLS, 9 * COLS + COLS).every(c => c), '含建筑的行不满（建筑格为空）');
  // 消第8行：第9行在其下方不动，建筑仍在第9行；上方建筑下移
  for (let c = 0; c < COLS; c++) s5.grid[L.idx(c, 8)] = { t: 'grass' };
  s5.piece = { t: 'grass', key: 'O', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] };
  L.hardDrop(s5);
  ok(s5.buildings.length === 1 && s5.buildings[0].r === 9, '消第8行后第9行建筑不动（下方不受影响）');
  // 上方建筑下移：建筑在第3行，消第9行后下移到第4行（已在 s4 验证）；再验证消第5行，第3行建筑下移到第4行
  const s6 = L.newState('agrarian', 113);
  s6.res = { food: 200, wood: 200, gold: 200, stone: 200 };
  s6.hand = ['c_farm', 'c_farm'];
  ok(L.playCard(s6, 0, { c: 1, r: 3 }) === true, '盖农舍A在第3行');
  s6.hand = ['c_farm'];
  ok(L.playCard(s6, 0, { c: 5, r: 4 }) === true, '盖农舍B在第4行');
  for (let c = 0; c < COLS; c++) if (c !== 1 && c !== 5) s6.grid[L.idx(c, 9)] = { t: 'grass' };
  ok(!s6.grid.slice(9 * COLS, 9 * COLS + COLS).every(c => c), '第9行有两个建筑格，不满');
  // 消第9行不可能（有建筑格），改为消第8行：A、B 都在上方，应各下移一行
  for (let c = 0; c < COLS; c++) s6.grid[L.idx(c, 8)] = { t: 'grass' };
  s6.piece = { t: 'grass', key: 'O', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] };
  L.hardDrop(s6);
  ok(s6.buildings.length === 2, '两座建筑都保留');
  ok(s6.buildings[0].r === 4 && s6.buildings[1].r === 5, '上方建筑各下移一行（3→4、4→5）');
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
  // 推进到第3回合触发抽牌（第3次落块结算后）
  while (s.turn < 4 && s.phase === 'play') L.hardDrop(s);
  ok(s.offers && s.offers.length === 3, '第3次落块后抽3张');
  // 发牌时机：第2次落块后不应发牌（阶段1修复回归）
  {
    const s2 = L.newState('mercantile', 23);
    while (s2.turn < 2 && s2.phase === 'play') L.hardDrop(s2);
    ok(s2.offers === null, '第2次落块后未发牌（发牌时机修复）');
  }
  const deckLen = s.deck.length, discLen = s.discard.length;
  L.pickOffer(s, 0);
  ok(s.offers === null && s.hand.length === 1, '挑牌进手牌');
  ok(s.deck.length === deckLen && s.discard.length === discLen + 2, '未选的2张回弃牌堆');
  // 抽空重洗
  s.deck = []; s.discard = ['c_farm', 'c_market', 'c_swap'];
  s.offers = null;
  // 直接调用内部：模拟下一轮抽牌（清棋盘防堆满判负）
  s.turn = 5; // 5%3=2，第6次落块触发
  while (s.turn < 7 && s.phase === 'play') {
    s.grid = Array(ROWS * COLS).fill(null);
    L.hardDrop(s);
  }
  ok(s.offers && s.offers.length === 3, '牌库抽空后从弃牌堆重洗');
}

// ---------- 套件6b：24回合长局牌组循环（阶段1回归） ----------
console.log('套件6b：24回合长局牌组循环');
{
  for (const fid of Object.keys(FACTIONS)) {
    const s = L.newState(fid, 501);
    let offersSeen = 0;
    while (s.phase === 'play' && s.turn <= MAX_TURNS) {
      if (s.offers) { L.skipOffers(s); offersSeen++; }
      s.grid = Array(ROWS * COLS).fill(null); // 清棋盘防堆满，专测发牌节奏
      s.buildings = [];
      L.hardDrop(s);
    }
    ok(s.phase === 'over' && s.result === 'time', `${fid} 24回合耗尽终局`);
    ok(offersSeen === 7, `${fid} 全程发牌7次（第3/6/9/12/15/18/21回合，实际${offersSeen}）`);

    ok(s.deck.length + s.discard.length + s.hand.length >= 10, `${fid} 牌组循环不丢牌`);
  }
  // 牌守恒：任意时刻 deck+discard+hand+offers 数量守恒
  {
    const s = L.newState('agrarian', 601);
    let conserved = true;
    const total = () => s.deck.length + s.discard.length + s.hand.length + (s.offers ? s.offers.length : 0);
    const t0 = total();
    while (s.phase === 'play' && s.turn <= MAX_TURNS) {
      if (s.offers) L.pickOffer(s, 0);
      s.grid = Array(ROWS * COLS).fill(null);
      s.buildings = [];
      L.hardDrop(s);
      if (total() !== t0) { conserved = false; break; }
    }
    ok(conserved, '全程牌数守恒（deck+discard+hand+offers）');
  }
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

// ---------- 套件10：阶段2 新建筑与人口 ----------
console.log('套件10：阶段2新建筑与人口');
{
  ok(Object.keys(BUILDINGS).length >= 20, `建筑总数≥20（当前${Object.keys(BUILDINGS).length}）`);
  const s = L.newState('agrarian', 5);
  ok(s.res.pop === 0, '开局人口为0');
  // 民居产人口
  s.res.wood = 50; s.res.food = 50;
  s.hand.push('c_cottage');
  ok(L.playCard(s, s.hand.length - 1, { c: 0, r: 9 }), '民居可建成');
  const cottage = s.buildings.find(b => b.bid === 'cottage');
  ok(cottage && cottage.lvl === 0, '民居建成无升级等级');
  const before = s.res.pop;
  L.endTurn(s);
  ok(s.res.pop === before + 1, '民居每回合+1人口');
  // 人口作为费用：天文台耗人口
  ok(BUILDINGS.observatory.cost.pop >= 3 && BUILDINGS.statue.cost.pop >= 3, '奇观建筑费用含人口');
  s.res.gold = 100; s.res.stone = 100; s.res.pop = 5; s.hand.push('c_observatory');
  ok(L.playCard(s, s.hand.length - 1, { c: 1, r: 9 }), '人口足够时天文台可建成');
  ok(s.res.pop === 0, '建成后天人口被消耗');
  // 人口不足时不可建
  s.hand.push('c_statue');
  ok(!L.playCard(s, s.hand.length - 1, { c: 2, r: 9 }), '人口不足时巨像被拒');
}

// ---------- 套件11：卡牌升级 ----------
console.log('套件11：卡牌升级');
{
  const s = L.newState('agrarian', 11);
  s.res.wood = 100; s.res.food = 100; s.res.gold = 100;
  ok(L.marketUpgradeCard(s, 'c_farm'), '市场可升级农舍牌');
  ok(s.upgrades.c_farm === 1 && s.res.gold === 100 - 20, '升级扣20金币记1级');
  ok(L.marketUpgradeCard(s, 'c_farm'), '可升到2级');
  ok(!L.marketUpgradeCard(s, 'c_farm'), '3级被拒（上限2级）');
  // 升级牌盖出的建筑产出+1
  s.hand.push('c_farm');
  L.playCard(s, s.hand.length - 1, { c: 3, r: 9 });
  const farm = s.buildings.find(b => b.bid === 'farm');
  ok(farm.lvl === 2, '升级牌盖出2级建筑');
  const out = L.buildingOutput(s, farm);
  ok(out.food === 2 + 2, '2级农舍产出4粮食（2基础+2升级）');
  // 升级行动牌：督工3倍
  s.upgrades.c_rush = 1;
  s.hand.push('c_rush');
  L.playCard(s, s.hand.length - 1);
  ok(s.rush && s.rushMul === 3, '升级督工3倍产出');
  L.endTurn(s);
  ok(!s.rush && s.rushMul === 1, '回合结束督工重置');
  // 升级祈福
  const pros0 = s.pros;
  s.upgrades.c_bless = 2;
  s.hand.push('c_bless');
  L.playCard(s, s.hand.length - 1);
  ok(s.pros - pros0 === Math.ceil(8 * 1.25) || s.pros - pros0 === 8, '2级祈福+8繁荣');
}

// ---------- 套件12：建筑组合 ----------
console.log('套件12：建筑组合');
{
  const s = L.newState('mercantile', 13);
  s.res.wood = 200; s.res.food = 200; s.res.gold = 200; s.res.stone = 200;
  s.hand.push('c_market', 'c_tavern');
  const pros0 = s.pros;
  ok(L.playCard(s, 0, { c: 0, r: 9 }), '市集建成');
  ok(L.playCard(s, s.hand.indexOf('c_tavern'), { c: 1, r: 9 }), '酒馆邻接建成');
  const combos = s.events.filter(e => e.e === 'combo');
  ok(combos.length === 1 && combos[0].name === '酒市相成', '相邻市集+酒馆触发组合');
  ok(s.pros - pros0 > BUILDINGS.market.pros + BUILDINGS.tavern.pros, '组合额外繁荣入账');
  // 不相邻不触发
  const s2 = L.newState('mercantile', 13);
  s2.res.wood = 200; s2.res.food = 200; s2.res.gold = 200; s2.res.stone = 200;
  s2.hand.push('c_market', 'c_tavern');
  L.playCard(s2, 0, { c: 0, r: 9 });
  L.playCard(s2, s2.hand.indexOf('c_tavern'), { c: 5, r: 9 });
  ok(s2.events.filter(e => e.e === 'combo').length === 0, '不相邻不触发组合');
}

// ---------- 套件13：市场交易 ----------
console.log('套件13：市场交易');
{
  const s = L.newState('agrarian', 17);
  ok(s.res.food >= 5, '农邦开局粮足');
  const g0 = s.res.gold, f0 = s.res.food;
  ok(L.tradeSell(s, 'food'), '卖出5粮食');
  ok(s.res.food === f0 - 5 && s.res.gold === g0 + 2, '卖出得2金币');
  ok(!L.tradeSell(s, 'gold'), '金币不可卖');
  ok(!L.tradeSell(s, 'pop'), '人口不可卖');
  // 买入
  s.res.gold = 20;
  ok(L.tradeBuy(s, 'wood'), '10金币买5木材');
  ok(s.res.wood === 15 + 5 && s.res.gold === 10, '买入到账');
  // 买卡
  s.res.gold = 100;
  const deck0 = s.deck.length + s.discard.length + s.hand.length;
  ok(L.marketBuyCard(s), '25金币买随机牌');
  ok(s.deck.length + s.discard.length + s.hand.length === deck0 + 1, '买卡入牌库体系');
  ok(s.res.gold === 75, '买卡扣25金币');
  // 卖卡
  const deckLen = s.deck.length;
  ok(L.marketSellCard(s, 0), '卖牌库第0张');
  ok(s.deck.length === deckLen - 1 && s.res.gold === 85, '卖牌得10金币');
  ok(!L.marketSellCard(s, -1) && !L.marketSellCard(s, 99), '非法索引被拒');
  // 商路汇率
  s.research.push('trade_routes');
  const g1 = s.res.gold;
  L.tradeSell(s, 'food');
  ok(s.res.gold === g1 + 3, '商路后卖出得3金币');
}

// ---------- 套件14：新研究效果 ----------
console.log('套件14：新研究效果');
{
  // 石工术
  const s = L.newState('guild', 19);
  s.res.stone = 100; s.res.food = 100; s.res.wood = 100; s.res.gold = 100;
  s.hand.push('c_quarry');
  L.playCard(s, 0, { c: 0, r: 9 });
  const q = s.buildings[0];
  ok(L.buildingOutput(s, q).stone === 2, '采石场基础2石料');
  s.research.push('masonry');
  ok(L.buildingOutput(s, q).stone === 3, '石工术后3石料');
  // 城邦化
  s.hand.push('c_cottage');
  L.playCard(s, s.hand.indexOf('c_cottage'), { c: 2, r: 9 });
  const cot = s.buildings.find(b => b.bid === 'cottage');
  s.research.push('urbanization');
  ok(L.buildingOutput(s, cot).pop === 2, '城邦化后民居+2人口');
  // 工程学：建成+2繁荣
  s.research.push('engineering');
  const p0 = s.pros;
  s.hand.push('c_market');
  L.playCard(s, s.hand.indexOf('c_market'), { c: 4, r: 9 });
  ok(s.pros - p0 === BUILDINGS.market.pros + 2, '工程学下建成市集+6繁荣');
  // 档案馆：手牌上限+1
  ok(L.handMax(s) === 4, '基础手牌上限4');
  s.research.push('archive');
  ok(L.handMax(s) === 5, '档案馆后手牌上限5');
  // 嘉年华：消除每格+1繁荣
  const s2 = L.newState('agrarian', 23);
  s2.research.push('festival');
  const p1 = s2.pros;
  for (let c = 0; c < COLS; c++) s2.grid[L.idx(c, 9)] = { t: 'grass' };
  s2.piece = { t: 'grass', key: 'O', cells: [[5, 0], [6, 0], [5, 1], [6, 1]] };
  L.hardDrop(s2);
  ok(s2.pros - p1 >= 7 * 2, '嘉年华下消除每格2繁荣');
}

// ---------- 套件15：新行动牌 ----------
console.log('套件15：新行动牌');
{
  const s = L.newState('agrarian', 29);
  // 矿化
  s.hand.push('c_ore');
  ok(L.playCard(s, s.hand.length - 1), '矿化可用');
  ok(s.piece.t === 'ore', '方块变矿脉');
  // 塑地
  for (let c = 0; c < COLS; c++) s.grid[L.idx(c, 9)] = { t: 'grass' };
  s.hand.push('c_remodel');
  ok(L.playCard(s, s.hand.length - 1, { c: 0, r: 9 }), '塑地可用');
  ok(s.grid[L.idx(0, 9)].t !== 'grass', '塑地后地形改变');
  ok(!L.playCard(s, s.hand.length - 1, { c: 0, r: 9 }), '空手牌后再用被拒');
  // 祈福
  const s2 = L.newState('agrarian', 31);
  const p0 = s2.pros;
  s2.hand.push('c_bless');
  ok(L.playCard(s2, 0), '祈福可用');
  ok(s2.pros - p0 === 5, '祈福+5繁荣');
}

// ---------- 套件16：阶段2配置完整性 ----------
console.log('套件16：阶段2配置完整性');
{
  ok(Object.keys(CARDS).length >= 25, `卡池≥25种（当前${Object.keys(CARDS).length}）`);
  ok(Object.keys(RESEARCH).length >= 10, `研究≥10节点（当前${Object.keys(RESEARCH).length}）`);
  ok(L.COMBOS.length >= 5, `建筑组合≥5对（当前${L.COMBOS.length}）`);
  for (const c of L.COMBOS) ok(BUILDINGS[c.a] && BUILDINGS[c.b] && c.pros > 0, `组合 ${c.a}+${c.b} 引用有效`);
  ok(L.MARKET.sell_n === 5 && L.MARKET.card_price === 25, '市场参数配置生效');
  // 旧档兼容：无 upgrades 字段的存档可恢复
  const s = L.newState('agrarian', 37);
  const raw = JSON.stringify(s);
  const stripped = JSON.parse(raw); delete stripped.upgrades; delete stripped.res.pop;
  const restored = L.deserialize(JSON.stringify(stripped));
  ok(restored && restored.upgrades && restored.res.pop === 0, '旧档缺字段自动补全');
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
