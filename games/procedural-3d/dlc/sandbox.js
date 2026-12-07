// dlc/sandbox.js — 单人沙盒模式（迷你世界式）
// 本地多地图存档（IndexedDB），不联网也能玩；地图大小 40-300 米。
// 由 index.html 在 ?mode=sandbox 时调用：
//   无 map 参数 → 显示地图管理（列表/新建/进入/删除；新建可选创作模板 0766）
//   有 map 参数 → 加载地图、接管自动保存、显示沙盒工具条
// 玩法设计路线：P1 自由搭建（本版）→ P2 机关互动 → P3 规则刷怪 → P4 P2P/局域网共享。

import {sanitizeTerrain} from './terrain-paint.js';
import {sanitizeBlocks} from './block-paint.js';
import {sanitizeZones, sanitizeZoneCells} from './zone-paint.js';
import {sanitizeBuilding, serializeBuilding} from './building/core.js';
// 规划蓝图与方块同格式，复用 sanitizeBlocks 清洗

const DB_NAME = 'gw3d_sandbox', STORE = 'maps';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    let rq;
    try { rq = indexedDB.open(DB_NAME, 1); } catch (e) { rej(e); return; }
    rq.onupgradeneeded = () => { try { rq.result.createObjectStore(STORE, { keyPath: 'id' }); } catch (e) {} };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error || new Error('indexedDB 打开失败'));
  });
  return dbp;
}
function idbAll() { return db().then(d => new Promise((res, rej) => { try { const r = d.transaction(STORE, 'readonly').objectStore(STORE).getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); } catch (e) { rej(e); } })); }
function idbGet(id) { return db().then(d => new Promise((res, rej) => { try { const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); } catch (e) { rej(e); } })); }
function idbPut(rec) { return db().then(d => new Promise((res, rej) => { try { const r = d.transaction(STORE, 'readwrite').objectStore(STORE).put(rec); r.onsuccess = () => res(true); r.onerror = () => rej(r.error); } catch (e) { rej(e); } })); }
function idbDel(id) { return db().then(d => new Promise((res, rej) => { try { const r = d.transaction(STORE, 'readwrite').objectStore(STORE).delete(id); r.onsuccess = () => res(true); r.onerror = () => rej(r.error); } catch (e) { rej(e); } })); }

export const SB_SIZES = [60, 120, 200, 300];
export function clampSize(n) { n = Math.round(Number(n) || 0); if (n < 40) n = 40; if (n > 300) n = 300; return n; }
// ---------- 创作模板库（玩法优化0766）：新地图可自带初始布置，只用内置物件零依赖 ----------
export const SB_TEMPLATES = [
  { key: 'yard', name: '🏠 温馨小院', desc: '小屋+火把+花丛路灯，适合第一次建造' },
  { key: 'grove', name: '🌲 林间空地', desc: '树木岩石环绕的空地，适合改造森林' },
  { key: 'arena', name: '⚔ 对决竞技场', desc: '四角怪物出生点+火把标记，进来就开战' },
];
// 纯函数：按模板键与地图尺寸生成初始布置（kind|x|z 字符串数组，坐标收敛在边缘内，未知键返回空=空白地图）
export function templatePlacements(key, size) {
  const bound = Math.min(size / 2 - 6, 40);
  const P = (kind, x, z) => `${kind}|${Math.round(x * 10) / 10}|${Math.round(z * 10) / 10}`;
  const inb = (x, z) => [Math.max(-bound, Math.min(bound, x)), Math.max(-bound, Math.min(bound, z))];
  const list = [];
  const push = (kind, x, z) => { const [cx, cz] = inb(x, z); list.push(P(kind, cx, cz)); };
  if (key === 'yard') {
    push('house', 0, -2); push('torch', -4, -6); push('torch', 4, -6); push('lamp', 6, 2); push('lamp', -6, 2);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; push('flower', Math.cos(a) * 8, Math.sin(a) * 8 - 2); }
  } else if (key === 'grove') {
    const r = bound * 0.6;
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; push('tree', Math.cos(a) * r, Math.sin(a) * r); }
    push('rock', 0, 0); push('rock', 3, 2); push('flower', -3, 2); push('flower', 2, -3);
  } else if (key === 'arena') {
    const r = bound * 0.7;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { push('spawn', sx * r, sz * r); push('torch', sx * r * 0.8, sz * r * 0.8); });
    push('rock', 0, -4); push('rock', 0, 4); push('lamp', 0, 0);
  }
  return list;
}
// 存档记录清洗：坏字段补全、越界值收敛，不让脏数据崩掉地图管理
export function normalizeRec(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').slice(0, 40); if (!id) return null;
  const placements = Array.isArray(raw.placements) ? raw.placements.filter(k => typeof k === 'string' && k.length < 64).slice(0, 20000) : [];
  const terrain = sanitizeTerrain(raw.terrain);
  const blocks = sanitizeBlocks(raw.blocks);
  const zones = sanitizeZones(raw.zones);
  const zoneCells = sanitizeZoneCells(raw.zoneCells, Object.keys(zones));
  const plans = sanitizeBlocks(raw.plans);
  const size = clampSize(raw.size);
  const building = serializeBuilding(sanitizeBuilding(raw.building, Math.floor((size / 2 - 2) / 2))); // 清洗后存普通对象，格子上限=世界半宽/CELL
  const biome = raw.biome === 'forest' ? 'forest' : 'plain'; // 地图主题：plain=默认草原 forest=山毛榉森林
  return { id, name: (String(raw.name || '').trim().slice(0, 16)) || '未命名', size, biome, placements, terrain, blocks, zones, zoneCells, plans, building, created: Number(raw.created) || Date.now(), ts: Number(raw.ts) || Date.now() };
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtT = ts => { try { return new Date(ts).toLocaleString('zh-CN', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
const BTN = 'padding:5px 10px;border-radius:9px;border:1px solid #cbd5dd;background:#fff;cursor:pointer;font-size:12px;color:#40536a';

// ---------- 地图管理 ----------
let mgrEl = null, mgrCtx = null;
async function renderMgrList() {
  const box = mgrEl && mgrEl.querySelector('#sbList'); if (!box) return;
  let maps = [];
  try { maps = (await idbAll()).map(normalizeRec).filter(Boolean).sort((a, b) => b.ts - a.ts); } catch (e) { box.innerHTML = '<div style="font-size:12px;color:#b05">存档读取失败：' + esc(e && e.message) + '</div>'; return; }
  if (!maps.length) { box.innerHTML = '<div style="font-size:12px;color:#8aa0ae;padding:8px 0">还没有地图，先在下面新建一张吧</div>'; return; }
  box.innerHTML = maps.map(m => `<div style="display:flex;align-items:center;gap:8px;padding:8px;background:#f4f7e8;border-radius:10px;margin-bottom:6px">
    <div style="flex:1;min-width:0"><b style="font-size:13px">${esc(m.name)}</b>${mgrCtx && mgrCtx.currentId === m.id ? ' <span style="font-size:10px;color:#2b7cb9">当前</span>' : ''}<br>
    <span style="font-size:10px;color:#8aa0ae">${m.size}米 · ${m.biome === 'forest' ? '🌲森林' : '草原'} · ${m.placements.length}个物件 · ${fmtT(m.ts)}</span></div>
    <button data-enter="${esc(m.id)}" data-size="${m.size}" data-biome="${esc(m.biome)}" type="button" style="${BTN};background:#79d887;border-color:#68c879;color:#fff">进入</button>
    <button data-del="${esc(m.id)}" type="button" style="${BTN}">删除</button></div>`).join('');
  box.querySelectorAll('[data-enter]').forEach(b => b.onclick = () => { location.href = '?mode=sandbox&map=' + encodeURIComponent(b.dataset.enter) + '&size=' + b.dataset.size + '&biome=' + (b.dataset.biome || 'plain'); });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('删除这张地图？删除后无法恢复')) return;
    try { await idbDel(b.dataset.del); } catch (e) { alert('删除失败：' + (e && e.message)); return; }
    // 删的是当前游玩中的地图：清掉运行时记录并退出到大堂，防止自动保存/pagehide兜底把已删记录写回去（复活）
    if (mgrCtx && mgrCtx.currentId === b.dataset.del) { curRec = null; if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; } location.href = '?'; return; }
    renderMgrList();
  });
}
function showManager(ctx) {
  mgrCtx = ctx || {};
  if (mgrEl) { mgrEl.style.display = 'flex'; renderMgrList(); return; }
  mgrEl = document.createElement('div');
  mgrEl.id = 'sbMgr';
  mgrEl.style.cssText = 'position:fixed;inset:0;z-index:9000;background:linear-gradient(160deg,#0d2b3e 0%,#123a52 55%,#1b5a6b 100%);display:flex;align-items:center;justify-content:center';
  mgrEl.innerHTML = `<div style="width:min(92vw,470px);max-height:88vh;overflow:auto;background:#fffdf0f5;border:2px solid #fff;border-radius:18px;padding:16px;box-shadow:0 12px 30px #466b7340;font-family:system-ui,-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;color:#40536a">
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:16px">🗺 单人沙盒 · 我的地图</b><span style="font-size:10px;color:#8aa0ae">数据只存本机，不联网也能玩</span>
    ${mgrCtx.currentId ? `<button id="sbResume" type="button" style="${BTN};margin-left:auto">继续游玩</button>` : ''}</div>
    <div id="sbList" style="margin:10px 0"></div>
    <div style="border-top:1px dashed #cbd5dd;padding-top:10px">
      <div style="font-size:12px;margin-bottom:6px">新建地图</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <input id="sbName" placeholder="地图名字（可留空）" maxlength="12" style="flex:1;min-width:110px;padding:6px 8px;border-radius:8px;border:1px solid #cbd5dd;font-size:12px">
        <select id="sbSize" style="padding:6px;border-radius:8px;border:1px solid #cbd5dd;font-size:12px">${SB_SIZES.map(s => `<option value="${s}">${s}×${s}米</option>`).join('')}</select>
        <select id="sbBiome" style="padding:6px;border-radius:8px;border:1px solid #cbd5dd;font-size:12px"><option value="plain">草原主题</option><option value="forest">🌲山毛榉森林</option></select>
        <select id="sbTpl" style="padding:6px;border-radius:8px;border:1px solid #cbd5dd;font-size:12px"><option value="">空白地图</option>${SB_TEMPLATES.map(t => `<option value="${t.key}">${t.name}</option>`).join('')}</select>
        <button id="sbCreate" type="button" style="${BTN};background:#79d887;border-color:#68c879;color:#fff">创建并进入</button>
      </div>
      <div id="sbTplDesc" style="font-size:10px;color:#8aa0ae;margin-top:6px">进图后：点底部物品栏选物件，点地面放置；点物件再点「拆除选中」移除。建造会自动保存。森林主题：右上角可切换春夏秋冬。</div>
    </div>
    <div style="margin-top:10px;text-align:center"><a href="?" style="font-size:11px;color:#2b7cb9">← 返回联机大厅</a></div>
  </div>`;
  document.body.appendChild(mgrEl);
  const resume = mgrEl.querySelector('#sbResume');
  if (resume) resume.onclick = () => { mgrEl.style.display = 'none'; };
  mgrEl.querySelector('#sbTpl').onchange = e => {
    const t = SB_TEMPLATES.find(x => x.key === e.target.value);
    mgrEl.querySelector('#sbTplDesc').textContent = t ? `${t.desc}。选模板创建的地图自带初始布置，可随意拆改` : '进图后：点底部物品栏选物件，点地面放置；点物件再点「拆除选中」移除。建造会自动保存。森林主题：右上角可切换春夏秋冬。';
  };
  mgrEl.querySelector('#sbCreate').onclick = async () => {
    const name = mgrEl.querySelector('#sbName').value.trim() || ('我的地图' + String(Date.now()).slice(-4));
    const size = clampSize(mgrEl.querySelector('#sbSize').value);
    const biome = mgrEl.querySelector('#sbBiome').value === 'forest' ? 'forest' : 'plain';
    const tpl = mgrEl.querySelector('#sbTpl').value; // 创作模板（0766）：选中即带初始布置
    const rec = normalizeRec({ id: 'sb_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, size, biome, placements: tpl ? templatePlacements(tpl, size) : [], created: Date.now(), ts: Date.now() });
    try { await idbPut(rec); } catch (e) { alert('存档创建失败：' + (e && e.message)); return; }
    location.href = '?mode=sandbox&map=' + encodeURIComponent(rec.id) + '&size=' + rec.size + '&biome=' + rec.biome;
  };
  renderMgrList();
}

// ---------- 进入地图后的运行时 ----------
let curRec = null, saveTimer = null, getPlacements = null, getTerrain = null, getBlocks = null, getZones = null, getPlans = null, getBuilding = null, toastFn = () => {};
async function saveNow(silent) {
  if (!curRec || !getPlacements) return;
  curRec.placements = getPlacements().slice(0, 20000);
  if (getTerrain) curRec.terrain = getTerrain();
  if (getBlocks) curRec.blocks = getBlocks();
  if (getZones) { const z = getZones(); curRec.zones = z.zones; curRec.zoneCells = z.zoneCells; }
  if (getPlans) curRec.plans = getPlans();
  if (getBuilding) curRec.building = getBuilding();
  curRec.ts = Date.now();
  try { await idbPut(curRec); if (!silent && toastFn) toastFn('已保存「' + curRec.name + '」'); }
  catch (e) { if (toastFn) toastFn('保存失败：' + (e && e.message)); }
}
function touchSave() { if (saveTimer) clearTimeout(saveTimer); saveTimer = setTimeout(() => saveNow(true), 2000); }
function buildToolbar(rec) {
  const bar = document.createElement('div');
  bar.id = 'sbBar';
  bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:8px;z-index:40;display:flex;gap:6px;align-items:center;padding:5px 10px;border:2px solid #fff;border-radius:14px;background:#fffdf0e8;backdrop-filter:blur(10px);font-size:12px;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif;color:#40536a;max-width:94vw';
  bar.innerHTML = `<b>🗺 ${esc(rec.name)}</b><span style="color:#8aa0ae">${rec.size}米</span>
    <button data-a="store" type="button" style="${BTN};background:#ffd46e;border-color:#e8c25a">🛒商店</button>
    <button data-a="save" type="button" style="${BTN}">💾保存</button>
    <button data-a="list" type="button" style="${BTN}">地图列表</button>
    <button data-a="lobby" type="button" style="${BTN}">🏠大厅</button>`;
  bar.querySelector('[data-a=store]').onclick = () => { if (window.__openStoreTab) window.__openStoreTab(); else if (toastFn) toastFn('资源商店加载中，稍等一下再点'); };
  bar.querySelector('[data-a=save]').onclick = () => saveNow(false);
  bar.querySelector('[data-a=list]').onclick = () => showManager({ currentId: rec.id });
  bar.querySelector('[data-a=lobby]').onclick = () => { location.href = '?'; };
  document.body.appendChild(bar);
}
export function initSandbox(opts) {
  opts = opts || {};
  toastFn = opts.toast || (() => {});
  getPlacements = opts.getPlacements || (() => []);
  getTerrain = opts.getTerrain || (() => ({}));
  getBlocks = opts.getBlocks || (() => ({}));
  getZones = opts.getZones || (() => ({ zones: {}, zoneCells: {} }));
  getPlans = opts.getPlans || (() => ({}));
  getBuilding = opts.getBuilding || null;
  // 沙盒不联网：隐藏联机专属入口，避免误导
  ['netToggle', 'voiceBtn', 'pttBtn'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
  if (!opts.mapId) { showManager({}); return; }
  idbGet(opts.mapId).then(raw => {
    curRec = normalizeRec(raw);
    if (!curRec) { if (toastFn) toastFn('地图存档不存在，回到地图列表'); showManager({}); return; }
    buildToolbar(curRec);
    window.__sbSaveNow = () => saveNow(true);
    window.__sbTouch = touchSave;
    // 关页/切后台前把 2 秒防抖窗口内未落库的改动冲刷保存（尽力而为）
    window.addEventListener('pagehide', () => { if (curRec && saveTimer) { clearTimeout(saveTimer); saveTimer = null; saveNow(true); } });
    try { if (opts.applyPlacements) opts.applyPlacements(curRec.placements); } catch (e) { console.warn('sandbox placements apply failed', e); }
    try { if (opts.applyTerrain) opts.applyTerrain(curRec.terrain); } catch (e) { console.warn('sandbox terrain apply failed', e); }
    try { if (opts.applyBlocks) opts.applyBlocks(curRec.blocks); } catch (e) { console.warn('sandbox blocks apply failed', e); }
    try { if (opts.applyZones) opts.applyZones({ zones: curRec.zones, zoneCells: curRec.zoneCells }); } catch (e) { console.warn('sandbox zones apply failed', e); }
    try { if (opts.applyPlans) opts.applyPlans(curRec.plans); } catch (e) { console.warn('sandbox plans apply failed', e); }
    try { if (opts.applyBuilding) opts.applyBuilding(curRec.building); } catch (e) { console.warn('sandbox building apply failed', e); }
    if (toastFn) toastFn('沙盒地图：' + curRec.name + '（建造自动保存）', 2600);
  }).catch(e => { if (toastFn) toastFn('存档读取失败：' + (e && e.message)); showManager({}); });
}
