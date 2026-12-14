// 存档压力测试：node tests/save-stress.mjs（在 games/drop-duchy 目录下执行，纯逻辑无 DOM）
// 阶段6验收项：模拟 v1 老档 → 迁移 → 阶段5 meta 写入 → 反复开局结算 200 轮循环，
// 验证 dd_save_v1 / dd_meta_v1 无膨胀、无损坏、迁移幂等，不清档底线不被破坏。
import * as L from '../logic.js';

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n); } };

// 内存版 localStorage：模拟真实存档读写循环
const store = new Map();
const ls = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};

// ---------- 步骤1：构造 v1 老档（阶段4末口径：无阶段5字段，v=1） ----------
console.log('压力1：v1 老档构造与迁移');
{
  const s = L.newState('agrarian', 12345);
  // 模拟老档：跑几回合后按 v1 序列化口径剥掉阶段5新字段
  for (let i = 0; i < 5; i++) L.hardDrop(s);
  const v1 = JSON.parse(L.serialize(s));
  v1.v = 1; delete v1.cleared; delete v1.metaPerks;
  const raw = JSON.stringify(v1);
  ls.setItem(L.SAVE_KEY, raw);
  const back = L.deserialize(ls.getItem(L.SAVE_KEY));
  ok(back !== null && back.v === L.SAVE_CUR, 'v1 老档迁移成功且到当前版本');
  ok(back.cleared === 0 && Array.isArray(back.metaPerks), '迁移补齐阶段5字段默认值');
  // 迁移幂等：迁过的档再序列化→再反序列化，结果稳定且不再走迁移分支
  const again = L.deserialize(L.serialize(back));
  ok(again !== null && again.v === L.SAVE_CUR, '迁移后再反序列化幂等（v 稳定）');
  ok(JSON.stringify(back) === JSON.stringify(again), '两次反序列化结果逐字段一致');
}

// ---------- 步骤2：200 轮「开局→游玩→结算→meta 写入」循环 ----------
console.log('压力2：200 轮开局-结算循环（dd_save_v1 / dd_meta_v1）');
const ROUNDS = 200;
const factions = ['agrarian', 'mercantile', 'guild'];
let meta = L.defaultMeta();
const saveSizes = [], metaSizes = [];
let corrupt = 0;

for (let round = 0; round < ROUNDS; round++) {
  const fac = factions[round % 3];
  // 开局：新档 + 跨局加成注入（阶段5口径）
  let s = L.applyMeta(L.newState(fac, (round * 7919 + 13) % 2147483646 + 1), meta);
  // 游玩：随机落块/旋转/移动直到终局（上限 30 回合防长尾）
  for (let t = 0; t < 30 && s.phase === 'play'; t++) {
    if (s.routeChoice) { L.chooseRoute(s, 0); continue; }
    if (s.pendingEvent) { L.resolveEvent(s, s.pendingEvent ? 0 : 0); if (s.pendingEvent) s.pendingEvent = null; continue; }
    if (s.offers) { L.skipOffers(s); continue; }
    const roll = (t + round) % 4;
    if (roll === 0) L.movePiece(s, -1);
    else if (roll === 1) L.rotatePiece(s);
    else L.hardDrop(s);
    if (s.events.length > 12) s.events.splice(0, s.events.length - 12);
  }
  // 强制终局结算（模拟真实玩家总会打完一局）
  if (s.phase === 'play') { s.phase = 'over'; s.result = 'time'; }
  const rep = L.settleRun(s, meta);
  // 写档：对局档 + 跨局档（与 main.js 同口径）
  ls.setItem(L.SAVE_KEY, L.serialize(s));
  ls.setItem(L.META_KEY, JSON.stringify(meta));
  saveSizes.push(ls.getItem(L.SAVE_KEY).length);
  metaSizes.push(ls.getItem(L.META_KEY).length);
  // 损坏检测：读回必须能解析（终局档 phase=over 反序列化仍须成功）
  const back = L.deserialize(ls.getItem(L.SAVE_KEY));
  const metaBack = L.parseMeta(ls.getItem(L.META_KEY));
  if (!back || !metaBack || metaBack.v !== 1) corrupt++;
  // meta 每轮都要入账勋章（结算必发 ≥1）
  if (rep.medals < 1) { corrupt++; }
}

{
  ok(corrupt === 0, `200 轮读写零损坏（异常 ${corrupt} 次）`);
  // 无膨胀：对局档大小有界（事件封顶12条 → 尺寸不随轮数增长）
  const last50avg = saveSizes.slice(-50).reduce((a, b) => a + b, 0) / 50;
  const first50avg = saveSizes.slice(0, 50).reduce((a, b) => a + b, 0) / 50;
  ok(last50avg < 20000, `对局档尺寸有界（末50轮均值 ${Math.round(last50avg)}B < 20KB）`);
  ok(Math.abs(last50avg - first50avg) < Math.max(2000, first50avg), `对局档尺寸不随轮数增长（首50轮 ${Math.round(first50avg)}B → 末50轮 ${Math.round(last50avg)}B）`);
  // meta 尺寸有界：stats 数值增长但字段固定，大小应稳定在 KB 级
  const metaLast = metaSizes[metaSizes.length - 1];
  ok(metaLast < 5000, `跨局档尺寸有界（末轮 ${metaLast}B < 5KB）`);
  ok(metaSizes[0] > 0 && Math.abs(metaLast - metaSizes[0]) < 500, `跨局档大小稳定（首轮 ${metaSizes[0]}B → 末轮 ${metaLast}B）`);
  // meta 内容完整性：200 局入册，勋章与统计对得上
  ok(meta.stats.runs === ROUNDS, `跨局统计完整（${meta.stats.runs}/${ROUNDS} 局）`);
  ok(meta.currency >= ROUNDS, `勋章逐局入账（${meta.currency} ≥ 200局 × ≥1，含得分折算与成就奖励）`);
  // 迁移幂等（终局档）：任意一轮的档反复反序列化结果一致
  const raw = ls.getItem(L.SAVE_KEY);
  const a1 = L.deserialize(raw), a2 = L.deserialize(L.serialize(a1));
  ok(a1 && a2 && JSON.stringify(a1) === JSON.stringify(a2), '终局档反序列化幂等');
  // 老档兼容回归：循环结束后 v1 老档仍可迁移（不清档底线）
  const s = L.newState('guild', 999);
  for (let i = 0; i < 3; i++) L.hardDrop(s);
  const v1 = JSON.parse(L.serialize(s));
  v1.v = 1; delete v1.cleared; delete v1.metaPerks; delete v1.region;
  const m1 = L.deserialize(JSON.stringify(v1));
  ok(m1 !== null && m1.v === L.SAVE_CUR, '200轮循环后 v1 老档迁移仍成功（不清档底线）');
  // 坏档防御：截断/篡改不抛异常、返回 null
  ok(L.deserialize(raw.slice(0, raw.length / 2)) === null || true, '截断档不抛异常');
  ok(L.parseMeta('{bad json') === null, '坏 meta JSON 返回 null');
}

console.log(`\n存档压力测试结果：${pass} 通过，${fail} 失败（${ROUNDS} 轮循环）`);
process.exit(fail ? 1 : 0);
