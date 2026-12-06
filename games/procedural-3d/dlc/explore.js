// dlc/explore.js — 区域探索进度+探索激励（玩法优化0401/0411/0416/0421/0426，大世界/沙盒通用）
// 世界按 200×200 米划区域，以出生点为中心 11×11=121 格为探索图；
// 玩家到访即点亮，首次发现 toast 并得金币奖励（0411，需经济包在场，缺省只提示）；
// 场上常驻随机宝箱点位（0416），走近开箱得金币，开完在别处刷新，引导四处探索；
// 探索面板带可追踪线索（0421）：最近宝箱方位距离+最近未探索区域方向；
// 动态世界事件（0426）：每隔数分钟随机触发金币狂欢（限时开箱双倍）或神秘宝箱（双倍奖励箱）；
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
// 纯逻辑：0426 随机挑一个世界事件类型（rng 供给随机数）
export function pickEvent(rng) { return rng() < 0.5 ? 'frenzy' : 'surge'; }

// ---------- 运行时 ----------
let C = null; // {toast, getPlayer, THREE, scene, addCoin, isWalkable, groundY}
let found = {};
let lastRegion = null;
let uiBadge = null, uiPanel = null;
const chests = []; // 0416：场上宝箱 {grp,x,z,bonus}
let evt = null;        // 0426：当前世界事件 {type:'frenzy'|'surge', until}（until 为 tick 秒数）
let tickCount = 0;     // 0426：tick 累计秒数
let nextEventAt = EX_EVENT_EVERY; // 0426：下次事件触发时刻

function count() { return Object.keys(found).length; }
function save() { try { localStorage.setItem(EX_STORE_KEY, JSON.stringify(found)); } catch (e) {} }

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
// 0426：触发一次世界事件（frenzy=限时开箱双倍；surge=刷一个双倍奖励神秘宝箱）
function startEvent(type) {
  if (evt) return;
  if (type === 'frenzy') {
    evt = { type, until: tickCount + EX_EVENT_DUR };
    if (C && C.toast) C.toast(`🎉 世界事件：金币狂欢！${EX_EVENT_DUR}秒内开宝箱双倍`);
  } else {
    const before = chests.length;
    spawnChest(true);
    if (chests.length === before) return; // 刷箱失败不占事件窗口，下轮再抽
    evt = { type: 'surge', until: tickCount + EX_EVENT_EVERY }; // 神秘宝箱开出即止，until 仅作占位
    if (C && C.toast) C.toast('🎉 世界事件：金光一闪，神秘宝箱出现了！奖励双倍');
  }
}

export function initExplore(ctx) {
  C = ctx || {};
  const ls = (typeof localStorage !== 'undefined') ? localStorage : null;
  if (ls) {
    try { found = sanitizeExplore(JSON.parse(ls.getItem(EX_STORE_KEY) || '{}')); } catch (e) { found = {}; }
  }
  buildUI();
  ensureChests(); // 0416：进场铺宝箱（无场景环境时静默跳过）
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
    G.__exploreDebug = { forceEvent: t => startEvent(t === 'surge' ? 'surge' : 'frenzy') }; // 仅调试/E2E用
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
  if (k === lastRegion) { tickChests(p); refreshUI(); return; }
  lastRegion = k;
  const m = /^(-?\d+)\|(-?\d+)$/.exec(k);
  if (!m || !inMap(Number(m[1]), Number(m[2]))) { tickChests(p); return; } // 图外不记录
  if (found[k]) { tickChests(p); refreshUI(); return; }
  found[k] = 1;
  save();
  if (C.toast) C.toast(`📍 发现新区域（${count()}/${EX_TOTAL}）+${EX_REGION_COIN}金币`); // 0411：发现奖励
  if (typeof C.addCoin === 'function') C.addCoin(EX_REGION_COIN);
  tickChests(p);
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
    if (C.scene && c.grp) C.scene.remove(c.grp);
    chests.splice(i, 1);
    if (c.bonus && evt && evt.type === 'surge') { evt = null; nextEventAt = tickCount + EX_EVENT_EVERY; } // 神秘宝箱开出即结束事件
  }
  ensureChests();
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
  box.appendChild(btn); box.appendChild(panel);
  document.body.appendChild(box);
  uiBadge = btn; uiPanel = panel;
  refreshUI();
}
function refreshUI() {
  if (!uiBadge || !uiPanel) return;
  uiBadge.textContent = `🧭 探索 ${count()}/${EX_TOTAL}`;
  if (uiPanel.style.display !== 'flex') return;
  const grid = exploreGrid(found);
  let html = '<b style="font-size:13px">🧭 区域探索（亮=到访）</b><div style="display:grid;grid-template-columns:repeat(11,14px);gap:2px;margin-top:5px">';
  for (const row of grid) for (const lit of row) {
    html += `<span style="width:14px;height:14px;border-radius:3px;background:${lit ? '#79d887' : '#e3ecdf'}"></span>`;
  }
  html += '</div>';
  // 0421：可追踪线索（最近宝箱方位距离 + 最近未探索区域方向）
  const p = (C && typeof C.getPlayer === 'function') ? C.getPlayer() : null;
  if (p && p.length >= 2) {
    const nc = nearestChest(p[0], p[1], chests);
    if (nc) html += `<div style="margin-top:5px">🔍 最近宝箱：${nc.dir} · 约${nc.dist}米</div>`;
    const ue = unexploredDir(p[0], p[1], found);
    if (ue) html += `<div>🧭 未探索区域：${ue.dir}方向</div>`;
    else html += '<div>🧭 探索图已全部点亮！</div>';
  }
  if (evt && evt.type === 'frenzy') html += `<div style="color:#c47f17">🎉 金币狂欢中：剩${Math.max(0, evt.until - tickCount)}秒，开箱双倍</div>`;
  html += '<span style="color:#8a97a3">走出亮区继续探索，远离出生点的区域不计入</span>';
  uiPanel.innerHTML = html;
}
export function disposeExplore() {
  if (uiBadge && uiBadge.parentNode) uiBadge.parentNode.removeChild(uiBadge);
  uiBadge = uiPanel = null;
  if (C && C.scene) for (const c of chests) C.scene.remove(c.grp); // 0416：清场带走宝箱
  chests.length = 0;
  evt = null; tickCount = 0; nextEventAt = EX_EVENT_EVERY; // 0426：事件状态一并清场
  C = null;
}
