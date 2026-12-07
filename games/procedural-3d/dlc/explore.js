// dlc/explore.js — 区域探索进度+探索激励（玩法优化0401/0411/0416/0421/0426/0431/0436/0441/0446/0451/0456/0461/0486/0481/0491/0496/0501/0506/0511/0516，大世界/沙盒通用）
// 世界按 200×200 米划区域，以出生点为中心 11×11=121 格为探索图；
// 玩家到访即点亮，首次发现 toast 并得金币奖励（0411，需经济包在场，缺省只提示）；
// 场上常驻随机宝箱点位（0416），走近开箱得金币，开完在别处刷新，引导四处探索；
// 探索面板带可追踪线索（0421）：最近宝箱方位距离+最近未探索区域方向；
// 动态世界事件（0426）：每隔数分钟随机触发金币狂欢（限时开箱双倍）或神秘宝箱（双倍奖励箱）；
// 迷雾探索地图（0431）：面板热图未探索格显示迷雾底色，叠加玩家位置与宝箱位置标记；
// 探索快捷传送（0436）：面板一键传送到最近宝箱旁3米（冷却60秒，走近才开箱保留探索节奏）；
// 资源采集节点（0441）：场上常驻绿色晶簇，走近采集得少量金币，比宝箱更近更密集；
// 资源刷新周期（0446）：采集后节点延迟 EX_RESPAWN_SEC 秒再刷新（与宝箱即时刷新形成节奏差）；
// 稀有资源区域（0451）：每会话随机一个稀有区格，区内刷紫色稀有晶簇，采集得 15~25 金币；
// 采集效率显示（0456）：面板展示当前采集效率倍数（金币狂欢只加成开箱，采集恒为基础值）；
// 资源合成配方（0461）：采集掉落晶石碎片（稀有3/普通1），满5个在面板一键合成能量晶石得25金币；
// 区域探索任务（0486）：点亮区域达 8/16/32/64/121 格各领 40 金币，档位进度持久防重复领奖；
// 每日悬赏（0481）：开2箱/采集5次/点亮3新区域三项日目标，达标自动发奖，跨日重置（本地时区）；
// 精英猎杀目标（0491）：每隔数分钟刷出大型红色晶核精英，限时窗口内走近连击5次击杀得60金币；
// 连续任务链（0496）：开2箱→采集4次→击杀1只精英按序推进，整环完成得100金币并自动开启下一环；
// 分支任务（0501）：每次从任务池随机出2个候选供选其一，完成后发奖并刷新下一组候选；
// 任务追踪标记（0506）：自动追踪进行中的任务目标（分支已接项优先，其次任务链当前步），热图对应格橙框闪烁+面板追踪行；
// 限时世界事件·晶簇潮（0511）：事件池新增第三种限时事件，60秒内采集金币×3并立即补满场上资源节点；
// 隐藏成就（0516）：六项不预告的成就目标（开箱/采集/精英/点亮/合成/稀有），达成即揭示并发奖，已解锁持久防重复；
// 进度存本机（localStorage，键 gw3d_explore_v1）；宝箱为会话内刷新不落盘。图外（远离出生点）不记录，防炸档。

export const EX_CELL = 200;               // 区域边长（米）
export const EX_HALF = 5;                 // 半径5格 → 11×11 探索图
export const EX_TOTAL = (EX_HALF * 2 + 1) * (EX_HALF * 2 + 1); // 121
export const EX_STORE_KEY = 'gw3d_explore_v1';
export const EX_REGION_COIN = 5;          // 0411：发现新区域奖励金币
export const EX_CHEST_N = 3;              // 0416：场上同时存在的宝箱数
export const EX_CHEST_MIN = 40, EX_CHEST_MAX = 90; // 0416：宝箱刷新点距玩家距离范围（米）
export const EX_CHEST_PICKUP = 2.5;       // 0416：开箱半径（米）
export const EX_EVENT_EVERY = 240;        // 0426：世界事件平均触发间隔（秒）
export const EX_EVENT_DUR = 45;           // 0426：金币狂欢持续时间（秒）
export const EX_EVENT_MULT = 2;           // 0426：狂欢期开箱奖励倍数
export const EX_EVENT_RUSH_DUR = 60;      // 0511：晶簇潮持续时间（秒）
export const EX_EVENT_RUSH_MULT = 3;      // 0511：晶簇潮采集金币倍数
export const EX_TP_DIST = 3;              // 0436：快捷传送落点距宝箱（米，保留走近开箱一步）
export const EX_TP_CD = 60;               // 0436：快捷传送冷却（秒）
export const EX_RES_N = 4;                // 0441：场上同时存在的资源节点数
export const EX_RES_MIN = 20, EX_RES_MAX = 60; // 0441：资源刷新点距玩家距离范围（米，比宝箱近）
export const EX_RES_PICKUP = 2;           // 0441：采集半径（米）
export const EX_RESPAWN_SEC = 90;         // 0446：资源节点采集后刷新周期（秒）
export const EX_RARE_REWARD = 15;         // 0451：稀有资源奖励下限（上限 = 下限+10）
export const EX_SHARD_COST = 5;           // 0461：合成 1 枚能量晶石消耗的晶石碎片数
export const EX_SYNTH_COIN = 25;          // 0461：合成 1 枚能量晶石的金币奖励
export const EX_TASK_STEPS = [8, 16, 32, 64, 121]; // 0486：探索任务档位（点亮区域数）
export const EX_TASK_COIN = 40;           // 0486：每档探索任务奖励金币
export const EX_TASK_KEY = 'gw3d_explore_task_v1'; // 0486：已领档数存档键（持久防重复领奖）
export const EX_DAILY_KEY = 'gw3d_daily_v1';       // 0481：每日悬赏存档键（跨日重置）
export const EX_DAILY_GOALS = [           // 0481：每日悬赏三项日目标
  { id: 'chest', label: '开2个宝箱', need: 2, coin: 15 },
  { id: 'res', label: '采集5次资源', need: 5, coin: 15 },
  { id: 'found', label: '点亮3个新区域', need: 3, coin: 20 },
];
export const EX_ELITE_EVERY = 180;        // 0491：精英目标平均刷新间隔（秒，±随机60内）
export const EX_ELITE_HP = 5;             // 0491：精英目标击打次数（每 tick 贴身1击）
export const EX_ELITE_COIN = 60;          // 0491：击杀精英目标金币奖励
export const EX_ELITE_STAY = 120;         // 0491：精英目标停留窗口（秒，超时离开）
export const EX_ELITE_PICKUP = 2.5;       // 0491：击打半径（米）
export const EX_CHAIN_STEPS = [           // 0496：连续任务链三步（按序推进，整环完成循环开启下一环）
  { id: 'chest', need: 2, label: '开2个宝箱' },
  { id: 'res', need: 4, label: '采集4次资源' },
  { id: 'elite', need: 1, label: '击杀1只精英目标' },
];
export const EX_CHAIN_COIN = 100;         // 0496：每环任务链完成奖励金币
export const EX_BRANCH_POOL = [           // 0501：分支任务池（每次随机抽2个互不重复候选供选其一）
  { type: 'chest', label: '开2个宝箱', need: 2, coin: 40 },
  { type: 'res', label: '采集4次资源', need: 4, coin: 40 },
  { type: 'found', label: '点亮3个新区域', need: 3, coin: 45 },
  { type: 'elite', label: '击杀1只精英目标', need: 1, coin: 80 },
];
export const EX_BRANCH_N = 2;             // 0501：每次提供的分支任务候选数
export const EX_ACHV_KEY = 'gw3d_explore_achv_v1'; // 0516：隐藏成就已解锁存档键（持久防重复领奖）
export const EX_ACHV = [                  // 0516：隐藏成就（不预告，达成即揭示；stat=计数维度，found 用点亮总数）
  { id: 'chest3', label: '藏宝猎人', desc: '累计开启3个宝箱', stat: 'chest', need: 3, coin: 30 },
  { id: 'res10', label: '晶簇收藏家', desc: '累计采集10次资源', stat: 'res', need: 10, coin: 30 },
  { id: 'elite2', label: '精英猎手', desc: '累计击杀2只精英目标', stat: 'elite', need: 2, coin: 50 },
  { id: 'found60', label: '地图绘制师', desc: '点亮60个区域', stat: 'found', need: 60, coin: 60 },
  { id: 'synth1', label: '炼金初成', desc: '合成1次能量晶石', stat: 'synth', need: 1, coin: 20 },
  { id: 'rare1', label: '欧皇时刻', desc: '采集1次稀有晶簇', stat: 'rare', need: 1, coin: 40 },
];

// 纯逻辑：世界坐标 → 区域序号（floor 除法，负坐标正确）
export function regionKey(x, z) {
  const gx = Math.floor(x / EX_CELL), gz = Math.floor(z / EX_CELL);
  return gx + '|' + gz;
}
// 纯逻辑：区域序号是否在探索图内（出生点区域 = 0|0）
export function inMap(gx, gz) { return Math.abs(gx) <= EX_HALF && Math.abs(gz) <= EX_HALF; }
// 纯逻辑：存档清洗——只留探索图内的合法键
export function sanitizeExplore(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const k in raw) {
    const m = /^(-?\d+)\|(-?\d+)$/.exec(k);
    if (!m) continue;
    const gx = Number(m[1]), gz = Number(m[2]);
    if (!inMap(gx, gz)) continue;
    if (raw[k] !== 1) continue;
    out[k] = 1;
  }
  return out;
}
// 纯逻辑：探索图网格（11×11 布尔，行=gz 从北到南）
export function exploreGrid(found) {
  const g = [];
  for (let gz = -EX_HALF; gz <= EX_HALF; gz++) {
    const row = [];
    for (let gx = -EX_HALF; gx <= EX_HALF; gx++) row.push(!!found[gx + '|' + gz]);
    g.push(row);
  }
  return g;
}
// 纯逻辑：0416 宝箱刷新点——距玩家 minD~maxD 米的随机方位（rng 供给随机数，便于桩环境单测）
export function chestSpotRange(px, pz, rng, minD, maxD) {
  const a = rng() * Math.PI * 2, d = minD + rng() * (maxD - minD);
  return { x: px + Math.sin(a) * d, z: pz + Math.cos(a) * d };
}
// 纯逻辑：0416 宝箱刷新点（默认 40~90 米环带）
export function chestSpot(px, pz, rng) { return chestSpotRange(px, pz, rng, EX_CHEST_MIN, EX_CHEST_MAX); }
// 纯逻辑：0416 开箱奖励 5~15 金币（rng 供给随机数）
export function chestReward(rng) { return 5 + Math.floor(rng() * 11); }
// 纯逻辑：0421 八向方位标签（北=-z，东=+x，与 three.js 前向约定一致）
export function dirLabel(dx, dz) {
  const a = Math.atan2(dx, -dz) * 180 / Math.PI; // 0=北，顺时针
  const names = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return names[Math.round(((a % 360) + 360) % 360 / 45) % 8];
}
// 纯逻辑：0421 最近宝箱线索（list 为 {x,z} 数组，返回最近一个含距离，空返回 null）
export function nearestChest(px, pz, list) {
  let best = null, bd = Infinity;
  for (const c of list || []) {
    const d = Math.hypot(c.x - px, c.z - pz);
    if (d < bd) { bd = d; best = c; }
  }
  return best ? { x: best.x, z: best.z, dist: Math.round(bd), dir: dirLabel(best.x - px, best.z - pz) } : null;
}
// 纯逻辑：0421 最近未探索区域方向（found 为已点亮区域表，全点亮返回 null）
export function unexploredDir(px, pz, found) {
  let best = null, bd = Infinity;
  for (let gz = -EX_HALF; gz <= EX_HALF; gz++) for (let gx = -EX_HALF; gx <= EX_HALF; gx++) {
    if (found[gx + '|' + gz]) continue;
    const cx = gx * EX_CELL + EX_CELL / 2, cz = gz * EX_CELL + EX_CELL / 2;
    const d = Math.hypot(cx - px, cz - pz);
    if (d < bd) { bd = d; best = { gx, gz }; }
  }
  return best ? { gx: best.gx, gz: best.gz, dir: dirLabel(best.gx * EX_CELL + EX_CELL / 2 - px, best.gz * EX_CELL + EX_CELL / 2 - pz) } : null;
}
// 纯逻辑：0426/0511 随机挑一个世界事件类型（三选一等概率：狂欢/神秘宝箱/晶簇潮；rng 供给随机数）
export function pickEvent(rng) {
  const r = rng();
  return r < 1 / 3 ? 'frenzy' : (r < 2 / 3 ? 'surge' : 'rush');
}
// 纯逻辑：0431 玩家所在区域格（与 regionKey 同口径，供热图标记定位）
export function playerCell(px, pz) {
  return { gx: Math.floor(px / EX_CELL), gz: Math.floor(pz / EX_CELL) };
}
// 纯逻辑：0436 快捷传送落点——宝箱旁 d 米、朝玩家一侧（玩家与宝箱重合时取东向偏移兜底）
export function teleportSpot(px, pz, cx, cz, d) {
  const dx = px - cx, dz = pz - cz, len = Math.hypot(dx, dz);
  if (len < 1e-6) return { x: cx + d, z: cz };
  return { x: cx + dx / len * d, z: cz + dz / len * d };
}
// 纯逻辑：0441 资源采集奖励 3~8 金币（rng 供给随机数）
export function resReward(rng) { return 3 + Math.floor(rng() * 6); }
// 纯逻辑：0451 每会话随机选一个稀有资源区格（11×11 内，排除出生格 0|0；rng 供给随机数）
export function rareZonePick(rng) {
  const n = EX_TOTAL - 1; // 120 个候选格
  let idx = Math.floor(rng() * n);
  for (let gz = -EX_HALF; gz <= EX_HALF; gz++) for (let gx = -EX_HALF; gx <= EX_HALF; gx++) {
    if (gx === 0 && gz === 0) continue;
    if (idx === 0) return { gx, gz };
    idx--;
  }
  return { gx: EX_HALF, gz: EX_HALF }; // 兜底（正常不会走到）
}
// 纯逻辑：0451 稀有资源采集奖励 15~25 金币（rng 供给随机数）
export function rareReward(rng) { return EX_RARE_REWARD + Math.floor(rng() * 11); }
// 纯逻辑：0456 资源采集效率倍数（当前无工具加成恒为 1；金币狂欢只加成开箱，不影响采集）
export function resEfficiency() { return 1; }
// 纯逻辑：0461 采集掉落的晶石碎片数（稀有晶簇 3、普通 1；碎片满 EX_SHARD_COST 可合成能量晶石）
export function shardGain(rare) { return rare ? 3 : 1; }
// 纯逻辑：0506 当前追踪目标——分支任务已接项优先，其次任务链当前步，均无返回 null（chainIdx 传 -1 表示无任务链）
export function trackTarget(branchActive, chainIdx) {
  if (branchActive) return { type: branchActive.type, label: branchActive.label, need: branchActive.need };
  const step = EX_CHAIN_STEPS[chainIdx];
  return step ? { type: step.id, label: step.label, need: step.need } : null;
}
// 纯逻辑：0506 追踪目标在热图上的高亮格集合（elite 未刷出或 found 无未探索格时为空集）
export function trackCells(type, chestList, resList, eliteObj, ue) {
  const s = new Set();
  if (type === 'chest') for (const c of chestList || []) s.add(regionKey(c.x, c.z));
  else if (type === 'res') for (const r of resList || []) s.add(regionKey(r.x, r.z));
  else if (type === 'elite' && eliteObj) s.add(regionKey(eliteObj.x, eliteObj.z));
  else if (type === 'found' && ue) s.add(ue.gx + '|' + ue.gz);
  return s;
}
// 纯逻辑：0481 本地时区日期串 YYYY-MM-DD（勿用 toISOString——UTC 会差一天）
export function todayStr(d) {
  const t = d || new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
// 纯逻辑：0481 每日悬赏存档清洗——日期不符或数据非法时重置计数与领奖标记
export function sanitizeDaily(raw, today) {
  const defs = [{ id: 'chest' }, { id: 'res' }, { id: 'found' }];
  const out = { date: today, chest: 0, res: 0, found: 0, claimed: [] };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  if (raw.date !== today) return out; // 跨日自动重置
  out.chest = Number.isInteger(raw.chest) && raw.chest > 0 ? raw.chest : 0;
  out.res = Number.isInteger(raw.res) && raw.res > 0 ? raw.res : 0;
  out.found = Number.isInteger(raw.found) && raw.found > 0 ? raw.found : 0;
  if (Array.isArray(raw.claimed)) out.claimed = raw.claimed.filter(id => defs.some(d => d.id === id));
  return out;
}

// ---------- 运行时 ----------
let C = null; // {toast, getPlayer, THREE, scene, addCoin, isWalkable, groundY}
let found = {};
let lastRegion = null;
let uiBadge = null, uiPanel = null;
const chests = []; // 0416：场上宝箱 {grp,x,z,bonus}
const resNodes = [];      // 0441：场上资源节点 {grp,x,z,rare}
const resRespawnAt = [];  // 0446：待刷新资源节点的到期 tick 时刻
let rareCell = null;   // 0451：本会话稀有资源区格 {gx,gz}（区内资源节点为紫色稀有晶簇）
let shards = 0;        // 0461：本会话晶石碎片数（满 EX_SHARD_COST 可合成能量晶石，不落盘）
let evt = null;        // 0426/0511：当前世界事件 {type:'frenzy'|'surge'|'rush', until}（until 为 tick 秒数）
let tickCount = 0;     // 0426：tick 累计秒数
let nextEventAt = EX_EVENT_EVERY; // 0426：下次事件触发时刻
let tpReadyAt = 0;     // 0436：快捷传送冷却截止（tick 秒数）
let taskClaimed = 0;   // 0486：已领取的探索任务档数（持久态缓存，initExplore 重读覆盖）
let daily = null;      // 0481：今日悬赏 {date,chest,res,found,claimed[]}（跨日重置）
let elite = null;      // 0491：当前精英目标 {grp,x,z,hp,until}（会话内刷新不落盘）
let nextEliteAt = EX_ELITE_EVERY; // 0491：下次精英目标刷新时刻（tick 秒数）
let chain = null;       // 0496：当前任务链 {idx,count,cycles}（会话态，不落盘）
let branch = null;      // 0501：分支任务 {options:[候选], active:已选任务|null}（会话态，不落盘）
let achv = null;        // 0516：隐藏成就 {unlocked:[已解锁id]}（持久态缓存，initExplore 重读）
let achvStat = null;    // 0516：隐藏成就会话计数 {chest,res,elite,synth,rare}（found 用 count() 实时值）

function count() { return Object.keys(found).length; }
function save() { try { localStorage.setItem(EX_STORE_KEY, JSON.stringify(found)); } catch (e) {} }
// 0486：读已领档数（非法/缺省按 0，封顶档位总数防炸档）
function loadTask() {
  try {
    const n = Number(JSON.parse(localStorage.getItem(EX_TASK_KEY) || '0'));
    taskClaimed = Number.isInteger(n) && n > 0 ? Math.min(n, EX_TASK_STEPS.length) : 0;
  } catch (e) { taskClaimed = 0; }
}
function saveTask() { try { localStorage.setItem(EX_TASK_KEY, JSON.stringify(taskClaimed)); } catch (e) {} }
// 0481：读今日悬赏（跨日/非法自动重置）并落盘
function loadDaily() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(EX_DAILY_KEY) || 'null'); } catch (e) { raw = null; }
  daily = sanitizeDaily(raw, todayStr());
  saveDaily();
}
function saveDaily() { try { localStorage.setItem(EX_DAILY_KEY, JSON.stringify(daily)); } catch (e) {} }
// 0486：点亮新区域后检查探索任务——达下一档即发奖并持久化已领档数
function checkTask() {
  if (taskClaimed >= EX_TASK_STEPS.length) return;
  if (count() < EX_TASK_STEPS[taskClaimed]) return;
  taskClaimed++;
  saveTask();
  if (typeof C.addCoin === 'function') C.addCoin(EX_TASK_COIN);
  if (C.toast) C.toast(`🧭 探索任务达成：点亮${EX_TASK_STEPS[taskClaimed - 1]}区域 +${EX_TASK_COIN}金币`);
}
// 0481：悬赏计数后检查——达标且未领奖的项自动发奖（经济包缺席只记领奖不崩）
function checkDaily() {
  if (!daily) return;
  for (const g of EX_DAILY_GOALS) {
    if (daily.claimed.includes(g.id)) continue;
    if ((daily[g.id] || 0) < g.need) continue;
    daily.claimed.push(g.id);
    if (typeof C.addCoin === 'function') C.addCoin(g.coin);
    if (C.toast) C.toast(`📜 悬赏完成：${g.label} +${g.coin}金币`);
  }
  saveDaily();
}
// 0496：任务链计数——仅当前步骤类型匹配才推进；步骤完成切下一步，整环完成发大奖并开启下一环
function chainProgress(type) {
  if (!chain) return;
  const step = EX_CHAIN_STEPS[chain.idx];
  if (!step || step.id !== type) return; // 非当前步骤的行为不计入（任务链按序推进）
  chain.count++;
  if (chain.count < step.need) return;
  chain.idx++; chain.count = 0;
  if (chain.idx < EX_CHAIN_STEPS.length) {
    if (C.toast) C.toast(`🔗 任务链：${step.label}完成，下一${EX_CHAIN_STEPS[chain.idx].label}`);
    return;
  }
  chain.idx = 0; chain.cycles++;
  if (typeof C.addCoin === 'function') C.addCoin(EX_CHAIN_COIN);
  if (C.toast) C.toast(`🏆 连续任务链第${chain.cycles}环完成！+${EX_CHAIN_COIN}金币`);
}
// 0501：分支任务——从任务池随机抽 EX_BRANCH_N 个互不重复候选；选定后推进，完成发奖并刷新下一组
function rollBranches() {
  const pool = [...EX_BRANCH_POOL];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  branch = { options: pool.slice(0, EX_BRANCH_N), active: null };
}
function pickBranch(i) {
  if (!branch || branch.active) return false;
  const t = branch.options[i];
  if (!t) return false;
  branch.active = { type: t.type, label: t.label, need: t.need, coin: t.coin, count: 0 };
  if (C.toast) C.toast(`🎯 已接分支任务：${t.label}（+${t.coin}金币）`);
  refreshUI();
  return true;
}
function branchProgress(type) {
  if (!branch || !branch.active || branch.active.type !== type) return;
  branch.active.count++;
  if (branch.active.count < branch.active.need) return;
  const t = branch.active;
  if (typeof C.addCoin === 'function') C.addCoin(t.coin);
  if (C.toast) C.toast(`🎯 分支任务完成：${t.label} +${t.coin}金币`);
  rollBranches(); // 完成后刷新下一组候选
}

// 0516：隐藏成就——读已解锁清单（非法清洗为合法 id 集合）并落盘
function loadAchv() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(EX_ACHV_KEY) || 'null'); } catch (e) { raw = null; }
  const valid = new Set(EX_ACHV.map(a => a.id));
  const arr = Array.isArray(raw) ? raw.filter(id => typeof id === 'string' && valid.has(id)) : [];
  achv = { unlocked: [...new Set(arr)] };
  saveAchv();
}
function saveAchv() { try { localStorage.setItem(EX_ACHV_KEY, JSON.stringify(achv.unlocked)); } catch (e) {} }
// 0516：成就维度计数后检查——达标的未解锁项即揭示发奖（隐藏成就不预告，解锁时才展示内容）
function achvProgress(type) {
  if (!achvStat || !(type in achvStat)) return;
  achvStat[type]++;
  checkAchv();
}
function checkAchv() {
  if (!achv) return;
  for (const a of EX_ACHV) {
    if (achv.unlocked.includes(a.id)) continue;
    const val = a.stat === 'found' ? count() : (achvStat[a.stat] || 0);
    if (val < a.need) continue;
    achv.unlocked.push(a.id);
    saveAchv();
    if (typeof C.addCoin === 'function') C.addCoin(a.coin);
    if (C.toast) C.toast(`🏅 隐藏成就解锁：${a.label}（${a.desc}）+${a.coin}金币`);
  }
}

// 0416：生成一个宝箱网格（金身深盖小箱；bonus 神秘宝箱用亮金身，会话内不落盘）
function chestMesh(THREE, bonus) {
  const grp = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.7), new THREE.MeshLambertMaterial({ color: bonus ? 0xffe28a : 0xd9a441 }));
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.75), new THREE.MeshLambertMaterial({ color: bonus ? 0xb8860b : 0x8a5a1d }));
  lid.position.y = 0.41;
  grp.add(body); grp.add(lid);
  return grp;
}
// 0416：在玩家四周随机可行走点放一个宝箱（最多试8次避开水面/禁区，无地形数据时直接取点；bonus=0426神秘宝箱）
// 0426：玩家贴近世界边界时 40~90 米环带可能整圈出界，先按标准环带试8次，再缩距 10~EX_CHEST_MIN 米兜底试8次
function spawnChest(bonus) {
  if (!C || !C.THREE || !C.scene || typeof C.getPlayer !== 'function') return;
  const p = C.getPlayer();
  if (!p || p.length < 2) return;
  const put = s => {
    if (C.isWalkable && !C.isWalkable(s.x, s.z)) return false;
    const grp = chestMesh(C.THREE, bonus);
    const y = (typeof C.groundY === 'function') ? C.groundY(s.x, s.z) : 0;
    grp.position.set(s.x, y + 0.3, s.z);
    C.scene.add(grp);
    chests.push({ grp, x: s.x, z: s.z, bonus: !!bonus });
    return true;
  };
  for (let i = 0; i < 8; i++) { if (put(chestSpot(p[0], p[1], Math.random))) return; }
  for (let i = 0; i < 8; i++) { if (put(chestSpotRange(p[0], p[1], Math.random, 10, EX_CHEST_MIN))) return; }
}
function ensureChests() { while (chests.length < EX_CHEST_N) { const before = chests.length; spawnChest(); if (chests.length === before) break; } }
// 0441：资源节点网格（绿色晶簇感：绿色八面体+浅绿底座，待机缓转；0451 稀有变体为紫色大晶体）
function resMesh(THREE, rare) {
  const grp = new THREE.Group();
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(rare ? 0.7 : 0.55), new THREE.MeshLambertMaterial({ color: rare ? 0xb07fe0 : 0x5fbf6e }));
  crystal.position.y = 0.75;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, 0.25, 6), new THREE.MeshLambertMaterial({ color: rare ? 0xd8c2f0 : 0x9dc79a }));
  base.position.y = 0.12;
  grp.add(crystal); grp.add(base);
  return grp;
}
// 0441：在玩家四周随机可行走点放一个资源节点（20~60米环带，比宝箱近；最多试8次+缩距兜底8次）
function spawnRes() {
  if (!C || !C.THREE || !C.scene || typeof C.getPlayer !== 'function') return;
  const p = C.getPlayer();
  if (!p || p.length < 2) return;
  const put = s => {
    if (C.isWalkable && !C.isWalkable(s.x, s.z)) return false;
    const rare = !!rareCell && regionKey(s.x, s.z) === rareCell.gx + '|' + rareCell.gz; // 0451：落在稀有区格内=稀有晶簇
    const grp = resMesh(C.THREE, rare);
    const y = (typeof C.groundY === 'function') ? C.groundY(s.x, s.z) : 0;
    grp.position.set(s.x, y, s.z);
    C.scene.add(grp);
    resNodes.push({ grp, x: s.x, z: s.z, rare });
    return true;
  };
  for (let i = 0; i < 8; i++) { if (put(chestSpotRange(p[0], p[1], Math.random, EX_RES_MIN, EX_RES_MAX))) return; }
  for (let i = 0; i < 8; i++) { if (put(chestSpotRange(p[0], p[1], Math.random, 8, EX_RES_MIN))) return; }
}
function ensureRes() { while (resNodes.length < EX_RES_N) { const before = resNodes.length; spawnRes(); if (resNodes.length === before) break; } }
// 0426/0511：触发一次世界事件（frenzy=限时开箱双倍；surge=刷一个双倍奖励神秘宝箱；rush=限时采集×3并补满资源）
function startEvent(type) {
  if (evt) return;
  if (type === 'frenzy') {
    evt = { type, until: tickCount + EX_EVENT_DUR };
    if (C && C.toast) C.toast(`🎉 世界事件：金币狂欢！${EX_EVENT_DUR}秒内开宝箱双倍`);
  } else if (type === 'rush') {
    evt = { type, until: tickCount + EX_EVENT_RUSH_DUR };
    ensureRes(); // 0511：晶簇潮开始时立即补满场上资源节点，鼓励趁潮采集
    if (C && C.toast) C.toast(`🎉 世界事件：晶簇潮！${EX_EVENT_RUSH_DUR}秒内采集金币×3，资源大量涌出`);
  } else {
    const before = chests.length;
    spawnChest(true);
    if (chests.length === before) return; // 刷箱失败不占事件窗口，下轮再抽
    evt = { type: 'surge', until: tickCount + EX_EVENT_EVERY }; // 神秘宝箱开出即止，until 仅作占位
    if (C && C.toast) C.toast('🎉 世界事件：金光一闪，神秘宝箱出现了！奖励双倍');
  }
}

// 0436：快捷传送——传到最近宝箱旁 EX_TP_DIST 米（冷却 EX_TP_CD 秒；需接线方提供 setPlayer）
function doTeleport() {
  if (!C || typeof C.setPlayer !== 'function' || tickCount < tpReadyAt) return false;
  const p = (typeof C.getPlayer === 'function') ? C.getPlayer() : null;
  if (!p || p.length < 2) return false;
  const nc = nearestChest(p[0], p[1], chests);
  if (!nc) return false;
  const s = teleportSpot(p[0], p[1], nc.x, nc.z, EX_TP_DIST);
  C.setPlayer(s.x, s.z);
  lastRegion = null; // 传送跨区域后强制下轮重新判定区域
  tpReadyAt = tickCount + EX_TP_CD;
  if (C.toast) C.toast('⚡ 已传送到最近宝箱附近，走两步开箱！');
  return true;
}

// 0461：合成能量晶石——碎片满 EX_SHARD_COST 时可合成，得 EX_SYNTH_COIN 金币（经济包缺席只提示不崩）
function doSynth() {
  if (shards < EX_SHARD_COST) return false;
  shards -= EX_SHARD_COST;
  if (typeof C.addCoin === 'function') C.addCoin(EX_SYNTH_COIN);
  if (C.toast) C.toast(`⚗️ 晶石碎片×${EX_SHARD_COST}合成能量晶石 +${EX_SYNTH_COIN}金币`);
  achvProgress('synth'); // 0516：合成成就计数
  refreshUI();
  return true;
}

// 0491：精英目标网格（大型红色晶核+暗色尖刺底座，待机缓转，与普通/稀有晶簇明显区隔）
function eliteMesh(THREE) {
  const grp = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.95), new THREE.MeshLambertMaterial({ color: 0xe05a4f }));
  core.position.y = 1.0;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.35, 6), new THREE.MeshLambertMaterial({ color: 0x5a2e2e }));
  base.position.y = 0.17;
  const spike = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.18), new THREE.MeshLambertMaterial({ color: 0x8a3a34 }));
  spike.position.y = 0.7;
  grp.add(core); grp.add(base); grp.add(spike);
  return grp;
}
// 0491：在玩家四周随机可行走点刷出精英目标（40~90米环带8次+10~40米缩距兜底8次，同宝箱避界策略）
function spawnElite() {
  if (!C || !C.THREE || !C.scene || typeof C.getPlayer !== 'function') return false;
  const p = C.getPlayer();
  if (!p || p.length < 2) return false;
  const put = s => {
    if (C.isWalkable && !C.isWalkable(s.x, s.z)) return false;
    const grp = eliteMesh(C.THREE);
    const y = (typeof C.groundY === 'function') ? C.groundY(s.x, s.z) : 0;
    grp.position.set(s.x, y, s.z);
    C.scene.add(grp);
    elite = { grp, x: s.x, z: s.z, hp: EX_ELITE_HP, until: tickCount + EX_ELITE_STAY };
    if (C.toast) C.toast('👹 精英目标出现了！限时击杀可得重奖');
    return true;
  };
  for (let i = 0; i < 8; i++) { if (put(chestSpotRange(p[0], p[1], Math.random, EX_CHEST_MIN, EX_CHEST_MAX))) return true; }
  for (let i = 0; i < 8; i++) { if (put(chestSpotRange(p[0], p[1], Math.random, 10, EX_CHEST_MIN))) return true; }
  return false;
}
function scheduleNextElite() { nextEliteAt = tickCount + EX_ELITE_EVERY + Math.floor(Math.random() * 60); }
// 0491：每秒驱动——超时离开；贴身累计击打，满 EX_ELITE_HP 击杀得 EX_ELITE_COIN 金币
function tickElite(p) {
  if (!elite) {
    if (tickCount >= nextEliteAt) { if (spawnElite()) return; scheduleNextElite(); } // 刷点失败顺延下轮再试
    return;
  }
  if (elite.grp && elite.grp.children && elite.grp.children[0] && elite.grp.children[0].rotation) elite.grp.children[0].rotation.y += 0.05; // 晶核缓转（视觉，观感待真机）
  if (tickCount >= elite.until) { // 窗口结束未击杀，精英离开
    if (C && C.scene && elite.grp) C.scene.remove(elite.grp);
    elite = null; scheduleNextElite();
    if (C && C.toast) C.toast('👹 精英目标离开了，等下次出现');
    return;
  }
  const dx = p[0] - elite.x, dz = p[1] - elite.z;
  if (dx * dx + dz * dz > EX_ELITE_PICKUP * EX_ELITE_PICKUP) return;
  elite.hp--;
  if (elite.hp > 0) { if (C.toast) C.toast(`⚔️ 击中精英目标！还差${elite.hp}击`); return; }
  if (C && C.scene && elite.grp) C.scene.remove(elite.grp);
  elite = null; scheduleNextElite();
  if (typeof C.addCoin === 'function') C.addCoin(EX_ELITE_COIN);
  if (C.toast) C.toast(`🏆 精英目标已击杀！+${EX_ELITE_COIN}金币`);
  chainProgress('elite'); branchProgress('elite'); achvProgress('elite'); // 0496/0501/0516：任务链、分支任务与成就击杀计数
}

export function initExplore(ctx) {
  C = ctx || {};
  const ls = (typeof localStorage !== 'undefined') ? localStorage : null;
  if (ls) {
    try { found = sanitizeExplore(JSON.parse(ls.getItem(EX_STORE_KEY) || '{}')); } catch (e) { found = {}; }
  }
  loadTask();  // 0486：已领档数持久缓存
  loadDaily(); // 0481：今日悬赏（跨日自动重置）
  chain = { idx: 0, count: 0, cycles: 0 }; // 0496：任务链会话态，进场从第一环第一步开始
  rollBranches(); // 0501：分支任务会话态，进场先出一组候选
  achvStat = { chest: 0, res: 0, elite: 0, synth: 0, rare: 0, found: 0 }; // 0516：成就计数会话态（found 仅作通道，判定用点亮总数）
  loadAchv(); // 0516：已解锁成就持久缓存
  buildUI();
  rareCell = rareZonePick(Math.random); // 0451：每会话随机一个稀有资源区格
  ensureChests(); // 0416：进场铺宝箱（无场景环境时静默跳过）
  ensureRes();    // 0441：进场铺资源节点
  try { // 只读调试钩子：E2E/桩环境单测/管理员观测宝箱点位、探索进度、线索与世界事件
    const G = (typeof window !== 'undefined') ? window : globalThis;
    G.__exploreChests = () => chests.map(c => ({ x: +c.x.toFixed(2), z: +c.z.toFixed(2), bonus: !!c.bonus }));
    G.__exploreFound = () => count();
    G.__exploreClue = () => { // 0421：可追踪线索快照
      const p = (typeof C.getPlayer === 'function') ? C.getPlayer() : null;
      if (!p || p.length < 2) return null;
      return { chest: nearestChest(p[0], p[1], chests), unexplored: unexploredDir(p[0], p[1], found) };
    };
    G.__exploreEvent = () => evt ? { type: evt.type, remain: Math.max(0, evt.until - tickCount) } : null;
    G.__exploreDebug = { forceEvent: t => startEvent(t === 'surge' ? 'surge' : (t === 'rush' ? 'rush' : 'frenzy')) }; // 仅调试/E2E用
    G.__exploreTeleport = doTeleport; // 0436：快捷传送（E2E/调试用，与面板按钮同路）
    G.__exploreRes = () => resNodes.map(r => ({ x: +r.x.toFixed(2), z: +r.z.toFixed(2), rare: !!r.rare })); // 0441：只读资源节点（0451 含稀有标记）
    G.__exploreRareZone = () => rareCell ? { ...rareCell } : null; // 0451：只读稀有资源区格
    G.__exploreDebug.forceRespawn = () => { for (let i = 0; i < resRespawnAt.length; i++) resRespawnAt[i] = tickCount; }; // 0446：调试/E2E用，待刷新节点立即到期
    G.__exploreDebug.forceRareZone = (gx, gz) => { if (inMap(gx, gz)) rareCell = { gx, gz }; }; // 0451：调试/E2E用，强制指定稀有区格
    G.__exploreShards = () => shards; // 0461：只读晶石碎片数
    G.__exploreDebug.forceShards = n => { shards = Math.max(0, n | 0); refreshUI(); }; // 0461：调试/E2E用，直接设置碎片数
    G.__exploreDebug.synth = doSynth; // 0461：调试/E2E用，与面板合成按钮同路
    G.__exploreTask = () => ({ lit: count(), claimed: taskClaimed, next: taskClaimed < EX_TASK_STEPS.length ? EX_TASK_STEPS[taskClaimed] : null }); // 0486：只读探索任务进度
    G.__exploreDaily = () => daily ? { ...daily, claimed: [...daily.claimed] } : null; // 0481：只读今日悬赏
    G.__exploreElite = () => elite ? { x: +elite.x.toFixed(2), z: +elite.z.toFixed(2), hp: elite.hp, remain: Math.max(0, elite.until - tickCount) } : null; // 0491：只读精英目标
    G.__exploreDebug.forceElite = () => { if (!elite) spawnElite(); return !!elite; }; // 0491：调试/E2E用，立即刷出精英目标
    G.__exploreChain = () => chain ? { idx: chain.idx, count: chain.count, cycles: chain.cycles, step: { ...EX_CHAIN_STEPS[chain.idx] } } : null; // 0496：只读任务链进度
    G.__exploreBranch = () => branch ? { options: branch.options.map(o => ({ ...o })), active: branch.active ? { ...branch.active } : null } : null; // 0501：只读分支任务
    G.__exploreTrack = () => { // 0506：只读追踪目标与热图高亮格
      const t = trackTarget(branch && branch.active, chain ? chain.idx : -1);
      if (!t) return null;
      const pp = (typeof C.getPlayer === 'function') ? C.getPlayer() : null;
      const ue = pp ? unexploredDir(pp[0], pp[1], found) : null;
      return { ...t, cells: [...trackCells(t.type, chests, resNodes, elite, ue)] };
    };
    G.__exploreDebug.pickBranch = i => pickBranch(i); // 0501：调试/E2E用，与面板分支按钮同路
    G.__exploreAchv = () => achv ? { unlocked: [...achv.unlocked], stat: { ...achvStat } } : null; // 0516：只读隐藏成就进度
    G.__exploreDebug.forceAchv = type => achvProgress(type); // 0516：调试/E2E用，直接注入成就计数
  } catch (e) {}
  return { tick, getExploreData }; // 接线方持有 API（漏返回会让主循环 tick 永远不跑）
}
// 每秒由主循环驱动：位置换区域，进新区域点亮+奖励；宝箱开箱检测；世界事件调度（0426）
export function tick() {
  if (!C || typeof C.getPlayer !== 'function') return;
  const p = C.getPlayer();
  if (!p || p.length < 2) return;
  tickCount++;
  if (evt && tickCount >= evt.until) { evt = null; nextEventAt = tickCount + EX_EVENT_EVERY; } // 0426：事件到期
  if (!evt && tickCount >= nextEventAt) { nextEventAt = tickCount + EX_EVENT_EVERY + Math.floor(Math.random() * 60); startEvent(pickEvent(Math.random)); }
  const k = regionKey(p[0], p[1]);
  if (k === lastRegion) { tickChests(p); tickRes(p); tickElite(p); refreshUI(); return; }
  lastRegion = k;
  const m = /^(-?\d+)\|(-?\d+)$/.exec(k);
  if (!m || !inMap(Number(m[1]), Number(m[2]))) { tickChests(p); tickRes(p); tickElite(p); return; } // 图外不记录
  if (found[k]) { tickChests(p); tickRes(p); tickElite(p); refreshUI(); return; }
  found[k] = 1;
  save();
  if (C.toast) C.toast(`📍 发现新区域（${count()}/${EX_TOTAL}）+${EX_REGION_COIN}金币`); // 0411：发现奖励
  if (typeof C.addCoin === 'function') C.addCoin(EX_REGION_COIN);
  if (daily) { daily.found++; checkDaily(); } // 0481：悬赏点亮计数
  branchProgress('found'); // 0501：分支任务点亮计数
  checkTask(); // 0486：探索任务档位检查
  achvProgress('found'); // 0516：点亮成就计数（用点亮总数判定）
  tickChests(p);
  tickRes(p);
  tickElite(p);
  refreshUI();
}
// 0416：走近宝箱自动开启，得随机金币后在别处刷新（0426：狂欢期双倍；神秘宝箱本身双倍）
function tickChests(p) {
  if (!chests.length) { ensureChests(); return; }
  for (let i = chests.length - 1; i >= 0; i--) {
    const c = chests[i];
    if (c.grp && c.grp.rotation) c.grp.rotation.y += 0.02; // 待机缓转（视觉，观感待真机）
    const dx = p[0] - c.x, dz = p[1] - c.z;
    if (dx * dx + dz * dz > EX_CHEST_PICKUP * EX_CHEST_PICKUP) continue;
    let coin = chestReward(Math.random);
    if (c.bonus) coin *= 2;
    if (evt && evt.type === 'frenzy') coin *= EX_EVENT_MULT;
    if (typeof C.addCoin === 'function') C.addCoin(coin);
    if (C.toast) C.toast(`🎁 开启宝箱 +${coin}金币${(c.bonus || (evt && evt.type === 'frenzy')) ? '（双倍）' : ''}`);
    if (daily) { daily.chest++; checkDaily(); } // 0481：悬赏开箱计数
    chainProgress('chest'); branchProgress('chest'); achvProgress('chest'); // 0496/0501/0516：任务链、分支任务与成就开箱计数
    if (C.scene && c.grp) C.scene.remove(c.grp);
    chests.splice(i, 1);
    if (c.bonus && evt && evt.type === 'surge') { evt = null; nextEventAt = tickCount + EX_EVENT_EVERY; } // 神秘宝箱开出即结束事件
  }
  ensureChests();
}
// 0441：走近资源节点自动采集，得少量金币；0446：采集后延迟 EX_RESPAWN_SEC 秒再刷新（不走 ensureRes 即时补位，避免绕过刷新周期）
function tickRes(p) {
  for (let i = resRespawnAt.length - 1; i >= 0; i--) { // 0446：到期节点补刷（刷点失败顺延1秒重试）
    if (tickCount >= resRespawnAt[i]) {
      resRespawnAt.splice(i, 1);
      const before = resNodes.length;
      spawnRes();
      if (resNodes.length === before) resRespawnAt.push(tickCount + 1);
    }
  }
  for (let i = resNodes.length - 1; i >= 0; i--) {
    const r = resNodes[i];
    if (r.grp && r.grp.children && r.grp.children[0] && r.grp.children[0].rotation) r.grp.children[0].rotation.y += 0.03; // 晶体缓转（视觉，观感待真机）
    const dx = p[0] - r.x, dz = p[1] - r.z;
    if (dx * dx + dz * dz > EX_RES_PICKUP * EX_RES_PICKUP) continue;
    let coin = r.rare ? rareReward(Math.random) : resReward(Math.random); // 0451：稀有晶簇 15~25，普通 3~8
    if (evt && evt.type === 'rush') coin *= EX_EVENT_RUSH_MULT; // 0511：晶簇潮采集×3（碎片掉落不加成）
    shards += shardGain(r.rare); // 0461：采集掉落晶石碎片（稀有3/普通1）
    if (typeof C.addCoin === 'function') C.addCoin(coin);
    if (C.toast) C.toast(r.rare ? `🌿 采集稀有资源 +${coin}金币${(evt && evt.type === 'rush') ? '（晶簇潮×3）' : ''}` : `🌿 采集资源 +${coin}金币${(evt && evt.type === 'rush') ? '（晶簇潮×3）' : ''}`);
    if (daily) { daily.res++; checkDaily(); } // 0481：悬赏采集计数
    chainProgress('res'); branchProgress('res'); achvProgress('res'); // 0496/0501/0516：任务链、分支任务与成就采集计数
    if (r.rare) achvProgress('rare'); // 0516：稀有采集成就计数（仅稀有晶簇）
    if (C.scene && r.grp) C.scene.remove(r.grp);
    resNodes.splice(i, 1);
    resRespawnAt.push(tickCount + EX_RESPAWN_SEC); // 0446：延迟刷新（区别于宝箱即时刷新）
  }
}
export function getExploreData() { return { ...found }; }

// ---------- UI：🧭徽标 + 热图面板 ----------
function buildUI() {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function' || document.getElementById('exploreBox')) return;
  const box = document.createElement('div');
  box.id = 'exploreBox';
  box.style.cssText = 'position:fixed;left:12px;bottom:78px;z-index:40;display:flex;flex-direction:column;gap:6px;align-items:flex-start';
  const btn = document.createElement('button');
  btn.style.cssText = 'font-size:12px;font-weight:800;padding:6px 9px;border-radius:10px;border:2px solid #e3ecdf;background:#f4faf0e8;color:#40536a;cursor:pointer';
  const panel = document.createElement('div');
  panel.style.cssText = 'display:none;flex-direction:column;gap:5px;padding:10px;border:2px solid #e3ecdf;border-radius:14px;background:#fffdf0f2;box-shadow:0 6px 14px #466b7340;font-size:12px;font-family:system-ui,sans-serif';
  btn.addEventListener('click', () => { panel.style.display = panel.style.display === 'flex' ? 'none' : 'flex'; refreshUI(); });
  panel.addEventListener('click', e => { // 0436/0461/0501：传送、合成与分支任务按钮（面板 innerHTML 每秒重建，用事件委托保监听）
    if (e.target && e.target.id === 'exTpBtn') doTeleport();
    if (e.target && e.target.id === 'exSynthBtn') doSynth();
    if (e.target && e.target.id && e.target.id.indexOf('exBranchBtn') === 0) pickBranch(Number(e.target.id.slice(11)));
  });
  box.appendChild(btn); box.appendChild(panel);
  document.body.appendChild(box);
  uiBadge = btn; uiPanel = panel;
  refreshUI();
}
function refreshUI() {
  if (!uiBadge || !uiPanel) return;
  uiBadge.textContent = `🧭 探索 ${count()}/${EX_TOTAL}`;
  if (uiPanel.style.display !== 'flex') return;
  const p = (C && typeof C.getPlayer === 'function') ? C.getPlayer() : null;
  const grid = exploreGrid(found);
  // 0431：迷雾地图——未探索格迷雾底色，叠加玩家位置与宝箱位置标记
  const pc = playerCell(p ? p[0] : 0, p ? p[1] : 0);
  const chestCells = new Set(chests.map(c => regionKey(c.x, c.z)));
  const ue = unexploredDir(p ? p[0] : 0, p ? p[1] : 0, found); // 0421：最近未探索格（0506 追踪复用）
  const track = trackTarget(branch && branch.active, chain ? chain.idx : -1); // 0506：当前追踪目标（分支已接项 > 任务链当前步）
  const trackSet = track ? trackCells(track.type, chests, resNodes, elite, ue) : new Set();
  const pulse = (tickCount % 2) === 0; // 0506：闪烁交替（每秒换色，观感待真机）
  let html = '<b style="font-size:13px">🧭 区域探索（亮=到访，雾=未到）</b><div style="display:grid;grid-template-columns:repeat(11,14px);gap:2px;margin-top:5px">';
  let ri = 0;
  for (let gz = -EX_HALF; gz <= EX_HALF; gz++) for (let gx = -EX_HALF; gx <= EX_HALF; gx++) {
    const lit = grid[ri / 11 | 0][ri % 11]; ri++;
    const isPlayer = gx === pc.gx && gz === pc.gz, isChest = chestCells.has(gx + '|' + gz);
    const isRare = !!rareCell && gx === rareCell.gx && gz === rareCell.gz; // 0451：稀有资源区格紫框标记
    const isTrack = trackSet.has(gx + '|' + gz); // 0506：追踪目标格橙框闪烁
    let bg = lit ? '#79d887' : 'repeating-linear-gradient(45deg,#dfe7f0 0 3px,#ccd7e4 3px 6px)'; // 未到访=迷雾斜纹
    let extra = isPlayer ? 'box-shadow:0 0 0 2px #4a90d9 inset;'
      : (isTrack ? `box-shadow:0 0 0 2px ${pulse ? '#e07f2f' : '#ffc08a'} inset;`
      : (isChest ? 'box-shadow:0 0 0 2px #f5b942 inset;' : (isRare ? 'box-shadow:0 0 0 2px #b07fe0 inset;' : '')));
    html += `<span style="width:14px;height:14px;border-radius:3px;background:${bg};${extra}"></span>`;
  }
  html += `</div><div style="color:#8a97a3;margin-top:2px">🔵你在的位置 · 🟨金框=宝箱 · 🟪紫框=稀有资源区 · 🟠闪烁框=追踪目标${track ? '（' + track.label + '）' : ''} · 迷雾=未到访</div>`;
  // 0421：可追踪线索（最近宝箱方位距离 + 最近未探索区域方向）
  if (p && p.length >= 2) {
    const nc = nearestChest(p[0], p[1], chests);
    if (nc) html += `<div style="margin-top:5px">🔍 最近宝箱：${nc.dir} · 约${nc.dist}米</div>`;
    const nr = nearestChest(p[0], p[1], resNodes); // 0441：最近资源节点线索（复用最近点算法）
    if (nr) html += `<div>🌿 最近资源：${nr.dir} · 约${nr.dist}米</div>`;
    if (rareCell) { // 0451：稀有资源区方位线索（指向区格中心）
      const rcx = rareCell.gx * EX_CELL + EX_CELL / 2, rcz = rareCell.gz * EX_CELL + EX_CELL / 2;
      html += `<div>💎 稀有资源区：${dirLabel(rcx - p[0], rcz - p[1])}方向</div>`;
    }
    if (elite) { // 0491：精英目标方位与血量线索
      const ed = Math.hypot(elite.x - p[0], elite.z - p[1]);
      html += `<div style="color:#c0392b">👹 精英目标：${dirLabel(elite.x - p[0], elite.z - p[1])} · 约${Math.round(ed)}米 · 还差${elite.hp}击（剩${Math.max(0, elite.until - tickCount)}秒）</div>`;
    }
    if (ue) html += `<div>🧭 未探索区域：${ue.dir}方向</div>`;
    else html += '<div>🧭 探索图已全部点亮！</div>';
    html += `<div>⛏ 采集效率：×${resEfficiency()}${(evt && evt.type === 'frenzy') ? '（金币狂欢仅开箱双倍）' : ((evt && evt.type === 'rush') ? `（晶簇潮采集×${EX_EVENT_RUSH_MULT}）` : '')}</div>`; // 0456/0511：效率行如实显示事件加成口径
    html += `<div>🧬 晶石碎片：${shards}/${EX_SHARD_COST}${shards >= EX_SHARD_COST ? '' : '（采集资源掉落）'}</div>`; // 0461：碎片进度
    if (taskClaimed < EX_TASK_STEPS.length) { // 0486：探索任务进度行
      html += `<div>🧭 探索任务：点亮 ${count()}/${EX_TASK_STEPS[taskClaimed]}（+${EX_TASK_COIN}金币）</div>`;
    } else {
      html += `<div>🧭 探索任务：已全部达成</div>`;
    }
    if (daily) { // 0481：每日悬赏紧凑进度行
      const short = { chest: '开箱', res: '采集', found: '点亮' };
      const seg = EX_DAILY_GOALS.map(g => `${short[g.id]}${Math.min(daily[g.id] || 0, g.need)}/${g.need}${daily.claimed.includes(g.id) ? '✅' : ''}`);
      html += `<div>📜 悬赏：${seg.join(' · ')}${daily.claimed.length >= EX_DAILY_GOALS.length ? '（今日已全部完成）' : ''}</div>`;
    }
    if (chain) { // 0496：连续任务链进度行（当前步带计数，已完成步打勾）
      const seg = EX_CHAIN_STEPS.map((s, i) => i < chain.idx ? `${s.label}✅` : `${s.label}${i === chain.idx ? ` ${Math.min(chain.count, s.need)}/${s.need}` : ''}`);
      html += `<div>🔗 任务链（第${chain.cycles + 1}环）：${seg.join(' → ')}（整环+${EX_CHAIN_COIN}金币）</div>`;
    }
    if (branch) { // 0501：分支任务——未选显示候选按钮，已选显示进度行
      if (branch.active) {
        html += `<div>🎯 分支任务：${branch.active.label} ${Math.min(branch.active.count, branch.active.need)}/${branch.active.need}（+${branch.active.coin}金币）</div>`;
      } else {
        html += `<div>🎯 分支任务（选其一）：</div>`;
        branch.options.forEach((o, i) => { html += `<button id="exBranchBtn${i}" style="margin-top:2px;padding:3px 8px;border-radius:8px;border:1.5px solid #f0dfb8;background:#fdf6e8;color:#8a6a1a;font-size:12px;font-weight:700;cursor:pointer">▸ ${o.label} +${o.coin}金币</button>`; });
      }
    }
    if (track) { // 0506：任务追踪标记行（分支已接项优先，其次任务链当前步）
      const wait = track.type === 'elite' && !elite ? '（等待精英出现）' : '';
      html += `<div>🎯 追踪：${track.label}${wait}（热图🟠闪烁框）</div>`;
    }
    if (achv) { // 0516：隐藏成就只报数量不报内容，达成即揭示（保持隐藏性质）
      html += `<div>🏅 隐藏成就：已解锁 ${achv.unlocked.length}/${EX_ACHV.length}${achv.unlocked.length ? '（达成即揭示）' : '（继续探索，达成即揭示）'}</div>`;
    }
    if (shards >= EX_SHARD_COST) html += `<button id="exSynthBtn" style="margin-top:3px;padding:4px 10px;border-radius:8px;border:1.5px solid #d8c2f0;background:#f5effd;color:#7a4fd0;font-size:12px;font-weight:700;cursor:pointer">🔨 合成能量晶石 +${EX_SYNTH_COIN}金币</button>`; // 0461：碎片够可合成
    // 0436：快捷传送按钮（需接线方提供 setPlayer；冷却中显示剩余秒数并禁用）
    if (typeof C.setPlayer === 'function' && nc) {
      if (tickCount < tpReadyAt) html += `<button id="exTpBtn" disabled style="margin-top:5px;padding:4px 10px;border-radius:8px;border:1.5px solid #e3ecdf;background:#eef2f6;color:#8a97a3;font-size:12px;cursor:not-allowed">⚡ 冷却中 ${Math.ceil(tpReadyAt - tickCount)}秒</button>`;
      else html += `<button id="exTpBtn" style="margin-top:5px;padding:4px 10px;border-radius:8px;border:1.5px solid #b8d8f0;background:#eaf4fd;color:#2a6db0;font-size:12px;font-weight:700;cursor:pointer">⚡ 传送到最近宝箱</button>`;
    }
  }
  if (evt && evt.type === 'frenzy') html += `<div style="color:#c47f17">🎉 金币狂欢中：剩${Math.max(0, evt.until - tickCount)}秒，开箱双倍</div>`;
  if (evt && evt.type === 'rush') html += `<div style="color:#2e8b57">🎉 晶簇潮中：剩${Math.max(0, evt.until - tickCount)}秒，采集×${EX_EVENT_RUSH_MULT}</div>`; // 0511
  html += '<span style="color:#8a97a3">走出亮区继续探索，远离出生点的区域不计入</span>';
  uiPanel.innerHTML = html;
}
export function disposeExplore() {
  if (uiBadge && uiBadge.parentNode) uiBadge.parentNode.removeChild(uiBadge);
  uiBadge = uiPanel = null;
  if (C && C.scene) for (const c of chests) C.scene.remove(c.grp); // 0416：清场带走宝箱
  chests.length = 0;
  if (C && C.scene) for (const r of resNodes) C.scene.remove(r.grp); // 0441：清场带走资源节点
  resNodes.length = 0; resRespawnAt.length = 0;
  rareCell = null; // 0451：稀有区格一并清场
  shards = 0; // 0461：碎片为会话内资源，一并清场
  evt = null; tickCount = 0; nextEventAt = EX_EVENT_EVERY; // 0426：事件状态一并清场
  tpReadyAt = 0; // 0436：传送冷却一并清场
  daily = null; // 0481：悬赏为会话态缓存，清场置空（taskClaimed 为持久态缓存，initExplore 重读覆盖）
  if (C && C.scene && elite && elite.grp) C.scene.remove(elite.grp); // 0491：精英模型一并清场
  elite = null; nextEliteAt = EX_ELITE_EVERY; // 0491：精英为会话态，重进后按正常节奏重新刷新
  chain = null; // 0496：任务链为会话态，清场置空（重进从第一环重新开始）
  branch = null; // 0501：分支任务为会话态，清场置空（重进重新出候选）
  achv = null; achvStat = null; // 0516：成就计数为会话态清场置空（已解锁为持久态缓存，initExplore 重读覆盖）
  lastRegion = null; // 区域判定为会话态，残留键会让新会话首个 tick 漏点亮
  C = null;
}
