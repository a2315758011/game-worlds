// 逻辑测试：node tests/logic.test.mjs（在 games/drop-duchy 目录下执行）
import * as L from '../logic.js';
import { COLS, ROWS, TARGET, MAX_TURNS, BUILDINGS, CARDS, RESEARCH, FACTIONS, SHAPES, SHAPE_KEYS, ROUTES, EVENTS, SHOP, SIEGE, REGIONS } from '../data.js';

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n); } };
// 阶段4：段末路线/事件待决时自动处理，保证测试循环可继续
function autoResolve(s) {
  if (s.routeChoice) { s.routeChoice = null; if (!s.piece) L.spawnPiece(s); }
  if (s.pendingEvent) { s.pendingEvent = null; if (!s.piece) L.spawnPiece(s); }
}

// ---------- 套件1：新局与方块 ----------
console.log('套件1：新局与方块');
{
  const s = L.newState('agrarian', 42);
  ok(s.res.food === 30, '农邦开局30粮食');
  ok(s.deck.length === 11, '开局牌库11张（含1张军事牌）');
  ok(s.piece && s.piece.cells.length === 4, '首块已生成4格');
  ok(s.phase === 'play' && s.turn === 1, '开局第1回合进行中');
  ok(!L.collides(s, s.piece.cells), '首块不与网格冲突');
  const s2 = L.newState('mercantile', 7);
  ok(s2.res.gold === 40, '商邦开局40金币');
  const s3 = L.newState('guild', 7);
  ok(s3.res.wood === 25 && s3.res.stone === 15, '匠邦开局25木15石');
  // 阶段3：军队与城堡初始状态
  ok(s.army.length === 0 && s.castleHp === 20 && s.wave === 0, '开局无军队、城堡满耐久20、0波敌军');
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
    s.castleHp = 99999; // 高耐久防城堡陷落，专测发牌节奏
    let offersSeen = 0;
    while (s.phase === 'play' && s.turn <= MAX_TURNS) {
      if (s.offers) { L.skipOffers(s); offersSeen++; }
      s.grid = Array(ROWS * COLS).fill(null); // 清棋盘防堆满，专测发牌节奏
      s.buildings = [];
      L.hardDrop(s);
      autoResolve(s);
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
      autoResolve(s);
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
  ok(s.phase === 'play', '回合中繁荣达标不立即获胜（阶段4改为段末判定）');
  s.castleHp = 99999; // 防段末敌军进攻干扰
  s.turn = 8; // 第8回合段末：门槛为 early_pros=80，60 不够
  L.hardDrop(s);
  ok(s.phase === 'play' && Array.isArray(s.routeChoice), '第8回合繁荣60未达提前胜利门槛，进入选路');
  s.routeChoice = null; if (!s.piece) L.spawnPiece(s);
  L.addPros(s, REGIONS.early_pros - TARGET);
  s.turn = 8;
  L.hardDrop(s);
  ok(s.phase === 'over' && s.result === 'win', '段末繁荣达门槛获胜');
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
  // 阶段3：兵种/军事建筑/克制链完整性
  for (const [id, u] of Object.entries(L.UNITS)) {
    ok(u.name && u.icon && u.atk > 0 && L.UNITS[u.beats], `兵种 ${id} 字段完整且克制目标存在`);
  }
  for (const [id, b] of Object.entries(BUILDINGS)) {
    if (b.unit) ok(L.UNITS[b.unit], `军事建筑 ${id} 指向存在的兵种`);
  }
  // 克制链成环：剑士→弓手→骑兵→剑士
  {
    const chain = ['sword', 'bow', 'cavalry'];
    ok(chain.every(t => L.UNITS[L.UNITS[t].beats] !== undefined) &&
       L.UNITS.sword.beats === 'bow' && L.UNITS.bow.beats === 'cavalry' && L.UNITS.cavalry.beats === 'sword',
      '克制链成环：剑士克弓手、弓手克骑兵、骑兵克剑士');
  }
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

// ---------- 套件17：兵种招募（阶段3军事） ----------
console.log('套件17：兵种招募');
{
  const s = L.newState('agrarian', 61);
  s.res = { food: 200, wood: 200, gold: 200, stone: 200, pop: 0 };
  s.hand = ['c_barracks'];
  ok(L.playCard(s, 0, { c: 0, r: 9 }), '兵营建成');
  ok(s.army.length === 0, '建成当回合未招募（招募在回合结算时）');
  L.endTurn(s);
  ok(s.army.length === 1 && s.army[0].t === 'sword' && s.army[0].n === 1 && s.army[0].lvl === 1, '兵营每回合招募1剑士');
  // 两座军事建筑各招各的
  s.hand = ['c_archery'];
  ok(L.playCard(s, 0, { c: 2, r: 9 }), '射箭场建成');
  L.endTurn(s);
  ok(s.army.length === 2, '两座军事建筑各招募');
  ok(s.army.find(g => g.t === 'sword').n === 2 && s.army.find(g => g.t === 'bow').n === 1, '剑士累计2、弓手1');
  // 非军事建筑不招募
  const n0 = s.army.reduce((a, g) => a + g.n, 0);
  s.hand = ['c_farm'];
  L.playCard(s, 0, { c: 4, r: 9 });
  L.endTurn(s);
  ok(s.army.reduce((a, g) => a + g.n, 0) === n0 + 2, '下一回合只新增2名（兵营+射箭场），农舍不招兵');
}

// ---------- 套件18：克制与战斗结算（阶段3军事） ----------
console.log('套件18：克制与战斗结算');
{
  // 战力：克制1.5 / 被克0.75
  ok(L.armyPower([{ t: 'sword', lvl: 1, n: 1 }], ['bow']) === 4.5, '剑士克弓手：3×1.5=4.5');
  ok(L.armyPower([{ t: 'sword', lvl: 1, n: 1 }], ['cavalry']) === 2.25, '剑士被骑兵克：3×0.75=2.25');
  ok(L.armyPower([{ t: 'sword', lvl: 1, n: 1 }], ['sword']) === 3, '同兵种无克制：3');
  ok(L.armyPower([{ t: 'bow', lvl: 2, n: 1 }], []) === 3 * 3.2, '2级弓手倍率3.2');
  // 完整战斗：无军队时第4回合城堡受损（第4次落块结算时触发进攻）
  const s = L.newState('agrarian', 63);
  while (s.turn <= 4 && s.phase === 'play') L.hardDrop(s);
  ok(s.wave === 1, '第4回合第1波敌军到来');
  ok(s.castleHp < 20, `无军队时城堡受损（耐久${s.castleHp}）`);
  const ev = s.events.find(e => e.e === 'siege');
  ok(ev && ev.win === false && ev.dmg > 0, '战败事件记录伤害');
  // 有军队时击退敌军得奖励
  const s2 = L.newState('guild', 65);
  s2.res = { food: 200, wood: 200, gold: 200, stone: 200, pop: 0 };
  s2.hand = ['c_stable', 'c_stable'];
  L.playCard(s2, 0, { c: 0, r: 9 });
  L.playCard(s2, 0, { c: 1, r: 9 });
  while (s2.turn <= 4 && s2.phase === 'play') L.hardDrop(s2);
  const ev2 = s2.events.find(e => e.e === 'siege');
  ok(ev2 && ev2.win === true, '两座马厩（6骑兵）击退第1波');
  ok(s2.castleHp === 20, '胜利不扣城堡耐久');
  // 城堡陷落判负
  const s3 = L.newState('agrarian', 67);
  s3.castleHp = 1;
  while (s3.turn <= 4 && s3.phase === 'play') L.hardDrop(s3);
  ok(s3.phase === 'over' && s3.result === 'siege', '城堡耐久归零整局失败（result=siege）');
  // 战败折损半数军队
  const s4 = L.newState('agrarian', 69);
  s4.army = [{ t: 'sword', lvl: 1, n: 2 }];
  s4.castleHp = 100; // 高耐久防陷落，专测折损
  while (s4.turn <= 4 && s4.phase === 'play') L.hardDrop(s4);
  const ev4 = s4.events.find(e => e.e === 'siege');
  if (ev4 && !ev4.win) ok(s4.army.every(g => g.n === 1), '战败后军队折损半数（2→1）');
  else ok(s4.army.some(g => g.n >= 2), '该波我军占优未折损（克制生效）');
}

// ---------- 套件19：军队合并（阶段3军事） ----------
console.log('套件19：军队合并');
{
  const s = L.newState('agrarian', 71);
  L.addUnit(s, 'sword', 2, 1);
  const p0 = L.armyPower(s.army, []);
  ok(L.mergeUnits(s, 'sword', 1), '2名1级剑士可合并');
  ok(s.army.length === 1 && s.army[0].lvl === 2 && s.army[0].n === 1, '合并为1名2级剑士');
  ok(L.armyPower(s.army, []) > p0, '合并后战力严格提升（超线性等级）');
  ok(!L.mergeUnits(s, 'sword', 2), '只剩1名无法再合并');
  L.addUnit(s, 'sword', 2, 2);
  ok(L.mergeUnits(s, 'sword', 2), '2名2级可合并');
  ok(s.army.find(g => g.lvl === 3), '合并出3级剑士');
  ok(!L.mergeUnits(s, 'sword', 3), '3级为上限，无法再合并');
  // 异常输入
  ok(!L.mergeUnits(s, 'dragon', 1), '不存在兵种被拒');
  ok(!L.mergeUnits(s, 'bow', 0), '非法等级被拒');
}

// ---------- 套件20：进攻节奏（阶段3军事） ----------
console.log('套件20：进攻节奏');
{
  const s = L.newState('agrarian', 73);
  s.castleHp = 99999; // 高耐久防陷落，专测波次节奏
  const waveTurns = [];
  while (s.phase === 'play' && s.turn <= 24) {
    if (s.offers) L.skipOffers(s);
    s.grid = Array(ROWS * COLS).fill(null);
    const t0 = s.turn; // 进攻发生在本次落块的回合结算内
    L.hardDrop(s);
    autoResolve(s);
    const ev = s.events.find(e => e.e === 'siege');
    if (ev) waveTurns.push(t0);
    s.events = []; // 清事件防累积误判
  }
  ok(JSON.stringify(waveTurns) === JSON.stringify([4, 8, 12, 16, 20, 24]), `每4回合进攻一波（实际：${waveTurns.join(',')}）`);
  ok(s.wave === 6, '全程共6波敌军');
  // 波次规模随回合增长
  const s2 = L.newState('agrarian', 75);
  s2.castleHp = 99999;
  const sizes = [];
  while (s2.phase === 'play' && s2.turn <= 24) {
    if (s2.offers) L.skipOffers(s2);
    s2.grid = Array(ROWS * COLS).fill(null);
    L.hardDrop(s2);
    autoResolve(s2);
    const ev = s2.events.find(e => e.e === 'siege');
    if (ev) sizes.push(ev.ePow);
    s2.events = [];
  }
  ok(sizes.every((v, i) => i === 0 || v >= sizes[i - 1] * 0.9), '敌军战力总体递增（压力曲线）');
}

// ---------- 套件21：阶段3旧档兼容 ----------
console.log('套件21：阶段3旧档兼容');
{
  const s = L.newState('agrarian', 81);
  const stripped = JSON.parse(JSON.stringify(s));
  delete stripped.army; delete stripped.castleHp; delete stripped.wave;
  const restored = L.deserialize(JSON.stringify(stripped));
  ok(restored && Array.isArray(restored.army) && restored.army.length === 0, '旧档缺 army 自动补全为空军队');
  ok(restored.castleHp === 20 && restored.wave === 0, '旧档缺城堡耐久/波数自动补全');
}

// ---------- 套件22：区域推进与分支路线（阶段4冒险地图） ----------
console.log('套件22：区域推进与分支路线');
{
  const s = L.newState('agrarian', 91);
  s.castleHp = 99999;
  s.turn = 8;
  L.hardDrop(s);
  ok(Array.isArray(s.routeChoice) && s.routeChoice.length === 3, '第8回合段末弹出3条分支路线');
  ok(new Set(s.routeChoice).size === 3 && s.routeChoice.every(id => ROUTES[id]), '路线不重复且来自路线池');
  ok(s.turn === 9 && s.phase === 'play', '段末回合推进且对局未结束');
  ok(!L.chooseRoute(s, -1) && !L.chooseRoute(s, 5), '非法路线索引被拒');
  const g0 = { ...s.res };
  const route = ROUTES[s.routeChoice[0]];
  ok(L.chooseRoute(s, 0), '选择第1条路线');
  ok(s.routeChoice === null, '选后待选路线清空');
  if (route.grant) ok(Object.entries(route.grant).every(([k, v]) => s.res[k] === g0[k] + v), `路线赠送到账（${route.name}）`);
  if (route.terrainBias) ok(s.terrainBias === route.terrainBias, '地形偏向生效');
  if (route.repair) ok(s.castleHp <= SIEGE.castle_hp, '修堡不超耐久上限');
  if (route.encounter === 'event') ok(s.pendingEvent && EVENTS.some(e => e.id === s.pendingEvent.id), '岔路村进入随机事件');
  else if (route.encounter === 'ambush') ok(s.events.some(e => e.e === 'ambush'), '险峻关触发伏击战');
  else ok(s.piece, '无遭遇路线直接继续落块');
}

// ---------- 套件23：地形偏向（阶段4冒险地图） ----------
console.log('套件23：地形偏向');
{
  const count = (bias, n) => {
    const s = L.newState('agrarian', 123);
    s.terrainBias = bias;
    let hits = 0;
    for (let i = 0; i < n; i++) { s.piece = null; L.spawnPiece(s); if (s.piece && s.piece.t === bias) hits++; }
    return hits;
  };
  const biased = count('ore', 300);
  ok(biased > 300 * 0.35, `矿脉偏向显著（300块中${biased}块矿脉，期望约47%）`);
  const s2 = L.newState('agrarian', 321);
  let ore0 = 0;
  for (let i = 0; i < 300; i++) { s2.piece = null; L.spawnPiece(s2); if (s2.piece && s2.piece.t === 'ore') ore0++; }
  ok(ore0 < biased, `无偏向时矿脉占比更低（${ore0} 对 ${biased}）`);
}

// ---------- 套件24：随机事件（阶段4冒险地图） ----------
console.log('套件24：随机事件');
{
  const s = L.newState('agrarian', 101);
  s.pendingEvent = { id: 'wanderers' };
  s.res.food = 0;
  ok(!L.resolveEvent(s, 0), '付不起口粮的选择被拒');
  s.res.food = 100;
  const f0 = s.res.food, p0 = s.pros, pop0 = s.res.pop;
  ok(L.resolveEvent(s, 0), '选择分口粮');
  ok(s.res.food === f0 - 15 && s.pros === p0 + 8 && s.res.pop === pop0 + 2, '分口粮：扣15粮得8繁荣2人口');
  ok(s.pendingEvent === null, '事件决断后清除');
  ok(s.piece, '事件结束后可继续落块');
  // 拒绝选项：不付代价只拿收益
  s.pendingEvent = { id: 'wanderers' };
  const g0 = s.res.gold;
  ok(L.resolveEvent(s, 1), '选择婉拒');
  ok(s.res.gold === g0 + 5, '婉拒不付代价得5金币');
  // random 事件：随机结果之一入账
  s.pendingEvent = { id: 'ruins' };
  s.res.wood = 100;
  const st0 = s.res.stone, pr0 = s.pros;
  ok(L.resolveEvent(s, 0), '派人探索遗迹');
  ok(s.res.wood === 90, '探索扣10木材');
  ok(s.res.stone === st0 + 30 || s.pros === pr0 + 5, '随机结果之一入账');
  // 非法输入
  ok(!L.resolveEvent(s, 9), '非法选项被拒');
  ok(!L.resolveEvent(s, 0), '无待决事件时被拒');
}

// ---------- 套件25：随行商店（阶段4冒险地图） ----------
console.log('套件25：随行商店');
{
  const s = L.newState('agrarian', 103);
  s.res.gold = 100;
  const deck0 = s.deck.length + s.discard.length + s.hand.length;
  ok(L.shopBuyCard(s), '20金币买牌');
  ok(s.res.gold === 80 && s.deck.length + s.discard.length + s.hand.length === deck0 + 1, '买牌入牌库体系');
  const a0 = s.army.reduce((a, g) => a + g.n, 0);
  ok(L.shopRecruit(s), '30金币招兵');
  ok(s.army.reduce((a, g) => a + g.n, 0) === a0 + 2, '一次招2名兵');
  s.castleHp = 10;
  ok(L.shopRepair(s), '15金币修城堡');
  ok(s.castleHp === 15, '修5点耐久到账');
  s.castleHp = SIEGE.castle_hp;
  ok(!L.shopRepair(s), '满耐久时修堡被拒');
  const w0 = s.res.wood;
  ok(L.shopBuyRes(s, 'wood'), '8金币买资源');
  ok(s.res.wood === w0 + 5, '买5木材到账');
  ok(!L.shopBuyRes(s, 'gold'), '金币不可买');
  s.res.gold = 5;
  ok(!L.shopBuyCard(s) && !L.shopRecruit(s), '金币不足时被拒');
}

// ---------- 套件26：伏击战与Boss战（阶段4冒险地图） ----------
console.log('套件26：伏击战与Boss战');
{
  // 伏击：强军获胜得奖励
  const s = L.newState('guild', 107);
  s.army = [{ t: 'sword', lvl: 3, n: 6 }];
  s.routeChoice = ['peril_pass'];
  const p0 = s.pros, g0 = s.res.gold;
  ok(L.chooseRoute(s, 0), '选择险峻关');
  const amb = s.events.find(e => e.e === 'ambush');
  ok(amb && amb.win, '6名3级剑士击退伏击');
  ok(s.pros === p0 + 12 && s.res.gold === g0 + 10, '伏击胜利得12繁荣10金币');
  // 伏击：无军战败受损
  const s2 = L.newState('agrarian', 109);
  s2.routeChoice = ['peril_pass'];
  ok(L.chooseRoute(s2, 0), '无军队走险峻关');
  const amb2 = s2.events.find(e => e.e === 'ambush');
  ok(amb2 && !amb2.win && amb2.dmg > 0, '无军队伏击战败受损');
  // Boss：强军通关
  const s3 = L.newState('guild', 111);
  s3.turn = MAX_TURNS;
  s3.army = [{ t: 'sword', lvl: 3, n: 10 }, { t: 'bow', lvl: 3, n: 10 }, { t: 'cavalry', lvl: 3, n: 10 }];
  L.hardDrop(s3);
  ok(s3.phase === 'over' && s3.result === 'boss_win', '强军击败Boss通关（boss_win）');
  // Boss：弱军战败，存活按繁荣给普通结局
  const s4 = L.newState('agrarian', 113);
  s4.turn = MAX_TURNS;
  s4.castleHp = 99999;
  L.hardDrop(s4);
  ok(s4.phase === 'over' && (s4.result === 'win' || s4.result === 'time'), '弱军败于Boss，按繁荣给普通结局');
  const bossEv = s4.events.find(e => e.e === 'boss');
  ok(bossEv && bossEv.win === false && bossEv.dmg > 0, 'Boss战败记录伤害');
  // Boss：耐久被击穿则陷落判负（耐久50可撑过第24回合普通波，撑不过Boss）
  const s5 = L.newState('agrarian', 115);
  s5.turn = MAX_TURNS;
  s5.castleHp = 50;
  L.hardDrop(s5);
  ok(s5.phase === 'over' && s5.result === 'siege', 'Boss战败且城堡陷落判负');
}

// ---------- 套件27：胜利条件改版与阶段4旧档兼容 ----------
console.log('套件27：胜利条件与阶段4旧档兼容');
{
  // 第10回合繁荣达标：非段末不获胜
  const s = L.newState('agrarian', 117);
  s.castleHp = 99999;
  s.pros = TARGET;
  s.turn = 10;
  L.hardDrop(s);
  ok(s.phase === 'play' && s.turn === 11, '第10回合繁荣达标不立即获胜');
  // 第16回合段末获胜（门槛为 early_pros）
  s.pros = REGIONS.early_pros;
  s.turn = 16;
  L.hardDrop(s);
  ok(s.phase === 'over' && s.result === 'win', '第16回合段末繁荣达门槛获胜');
  // 旧档兼容：缺阶段4字段
  const s2 = L.newState('mercantile', 119);
  s2.turn = 13;
  const stripped = JSON.parse(JSON.stringify(s2));
  delete stripped.region; delete stripped.routeChoice; delete stripped.pendingEvent; delete stripped.terrainBias;
  const restored = L.deserialize(JSON.stringify(stripped));
  ok(restored && restored.region === 2, '旧档缺 region 按回合推算（第13回合→第2段）');
  ok(restored.routeChoice === null && restored.pendingEvent === null && restored.terrainBias === null, '旧档缺待决状态自动补全');
  // 存档往返：待决状态保留
  const s3 = L.newState('agrarian', 121);
  s3.routeChoice = ['supply', 'market_town', 'event_cross'];
  s3.pendingEvent = { id: 'festival' };
  const back = L.deserialize(L.serialize(s3));
  ok(back.routeChoice.length === 3 && back.pendingEvent.id === 'festival', '待决状态存档往返保留');
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
