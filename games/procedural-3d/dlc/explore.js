// dlc/explore.js — 区域探索进度（玩法优化0401，大世界/沙盒通用）
// 世界按 200×200 米划区域，以出生点为中心 11×11=121 格为探索图；
// 玩家到访即点亮，首次发现 toast；进度存本机（localStorage，键 gw3d_explore_v1）。
// 纯记录+展示，不碰战斗与经济；图外（远离出生点）不记录，防炸档。

export const EX_CELL = 200;               // 区域边长（米）
export const EX_HALF = 5;                 // 半径5格 → 11×11 探索图
export const EX_TOTAL = (EX_HALF * 2 + 1) * (EX_HALF * 2 + 1); // 121
export const EX_STORE_KEY = 'gw3d_explore_v1';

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

// ---------- 运行时 ----------
let C = null; // {toast, getPlayer}
let found = {};
let lastRegion = null;
let uiBadge = null, uiPanel = null;

function count() { return Object.keys(found).length; }
function save() { try { localStorage.setItem(EX_STORE_KEY, JSON.stringify(found)); } catch (e) {} }

export function initExplore(ctx) {
  C = ctx || {};
  const ls = (typeof localStorage !== 'undefined') ? localStorage : null;
  if (ls) {
    try { found = sanitizeExplore(JSON.parse(ls.getItem(EX_STORE_KEY) || '{}')); } catch (e) { found = {}; }
  }
  buildUI();
  return { tick, getExploreData }; // 接线方持有 API（漏返回会让主循环 tick 永远不跑）
}
// 每秒由主循环驱动：位置换区域，进新区域点亮
export function tick() {
  if (!C || typeof C.getPlayer !== 'function') return;
  const p = C.getPlayer();
  if (!p || p.length < 2) return;
  const k = regionKey(p[0], p[1]);
  if (k === lastRegion) { refreshUI(); return; }
  lastRegion = k;
  const m = /^(-?\d+)\|(-?\d+)$/.exec(k);
  if (!m || !inMap(Number(m[1]), Number(m[2]))) return; // 图外不记录
  if (found[k]) { refreshUI(); return; }
  found[k] = 1;
  save();
  if (C.toast) C.toast(`📍 发现新区域（${count()}/${EX_TOTAL}）`);
  refreshUI();
}
export function getExploreData() { return { ...found }; }

// ---------- UI：🧭徽标 + 热图面板 ----------
function buildUI() {
  if (typeof document === 'undefined' || document.getElementById('exploreBox')) return;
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
  html += `</div><span style="color:#8a97a3">走出亮区继续探索，远离出生点的区域不计入</span>`;
  uiPanel.innerHTML = html;
}
export function disposeExplore() {
  if (uiBadge && uiBadge.parentNode) uiBadge.parentNode.removeChild(uiBadge);
  uiBadge = uiPanel = null;
  C = null;
}
