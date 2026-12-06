// dlc/hud-layout.js — 统一 HUD 布局系统
// 设计原则：游戏里任何一个 UI 元素都是可管理、可配置、可调整的独立对象。
// 新增按钮只要 HUDLayout.register(id, el, {name}) 一下，就自动拥有：
// 位置/大小/透明度/显隐/锁定/图层 的自由调整，并持久化、随布局方案切换。
// 存储：localStorage gw3d_hud_v1；5 套方案独立保存；支持导入导出 JSON。

const STORE_KEY = 'gw3d_hud_v1';
const SCHEMES = [1, 2, 3, 4, 5];

function loadStore() {
  try { const v = JSON.parse(localStorage.getItem(STORE_KEY)); if (v && v.schemes) return v; } catch (e) {}
  return { scheme: 1, schemes: {} };
}

const state = loadStore();
const registry = new Map(); // id -> {el, name, base:{transform, opacity, zIndex, visibility}, editing:false}
let editing = false;
let overlay = null, toolbar = null, propBox = null;
let selectedId = null;
let undoStack = [], redoStack = [];
let saveTimer = null;

function getSchemeData(sid) {
  const key = sid || state.scheme;
  // 危险键守卫：导入的布局 JSON 若含 __proto__/constructor 等键，方括号访问会命中原型链，
  // 后续 cs[id]=s 会把属性写到 Object.prototype 上（原型污染）。一律拒绝并返回隔离对象。
  if (key === '__proto__' || key === 'constructor' || key === 'prototype') return {};
  if (!state.schemes[key]) state.schemes[key] = {};
  return state.schemes[key];
}
function getElemState(id) {
  return getSchemeData()[id] || null;
}
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }, 150);
}
function snapshot() { return JSON.stringify(state.schemes); }
function pushUndo() { undoStack.push(snapshot()); if (undoStack.length > 50) undoStack.shift(); redoStack = []; }
function undo() { if (!undoStack.length) return false; redoStack.push(snapshot()); state.schemes = JSON.parse(undoStack.pop()); persist(); applyAll(); refreshProp(); return true; }
function redo() { if (!redoStack.length) return false; undoStack.push(snapshot()); state.schemes = JSON.parse(redoStack.pop()); persist(); applyAll(); refreshProp(); return true; }

function applyOne(id) {
  const rec = registry.get(id); if (!rec) return;
  const s = getElemState(id) || {};
  const dx = s.dx || 0, dy = s.dy || 0, scale = s.scale || 1;
  // 用独立 translate/scale 属性承载偏移与缩放，不碰元素原 transform
  // （否则会覆盖样式表里的 translateX(-50%) 居中，物品栏会整体右移出屏）
  rec.el.style.translate = `${dx}px ${dy}px`;
  rec.el.style.scale = (scale && scale !== 1) ? String(scale) : '';
  // 无自定义值时恢复注册时记录的基础内联值（通常为空=交还 CSS 控制），
  // 否则编辑模式强设的 zIndex 91000 在退出后永久残留、opacity 被强制 1 盖掉样式表原值
  rec.el.style.opacity = (s.opacity == null ? rec.base.opacity : s.opacity);
  rec.el.style.visibility = s.hidden ? 'hidden' : rec.base.visibility;
  if (s.z != null) rec.el.style.zIndex = s.z;
  else rec.el.style.zIndex = rec.base.zIndex;
  rec.el.classList.toggle('hud-locked', !!s.locked);
}
function applyAll() { registry.forEach((_, id) => applyOne(id)); }

// ---------- 注册 ----------
// opts: {name, layer}  layer: 数字越大越靠前（写 zIndex）
function register(id, el, opts) {
  if (!el || registry.has(id)) return false;
  opts = opts || {};
  const cs = getComputedStyle(el);
  const base = {
    transform: el.style.transform || (cs.transform && cs.transform !== 'none' ? '' : ''),
    opacity: el.style.opacity || '',
    zIndex: el.style.zIndex || '',
    visibility: el.style.visibility || 'visible',
  };
  // 保留原 transform（如 translateX(-50%) 居中）：读计算值太啰嗦，直接读内联；没有就空
  registry.set(id, { el, name: opts.name || id, base });
  if (opts.layer != null) { const s = getElemState(id) || {}; s.z = s.z == null ? opts.layer : s.z; getSchemeData()[id] = s; persist(); }
  if (editing) attachEditorHandlers(id);
  applyOne(id);
  return true;
}
function unregister(id) { const rec = registry.get(id); if (rec) { detachEditorHandlers(id); registry.delete(id); } }

// ---------- 编辑模式 ----------
function ensureOverlay() {
  if (overlay) return;
  overlay = document.createElement('div');
  overlay.id = 'hudEditOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:89999;background:rgba(20,40,60,.12);pointer-events:auto;';
  overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) selectElem(null); });
  document.body.appendChild(overlay);

  toolbar = document.createElement('div');
  toolbar.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:92000;background:#fffdf0;border:2px solid #fff;border-radius:14px;padding:8px 10px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;box-shadow:0 8px 20px #0003;font-family:system-ui;max-width:96vw;';
  toolbar.innerHTML = `
    <b style="font-size:12px">布局编辑</b>
    <select id="hudSchemeSel" style="font-size:12px;padding:3px">${SCHEMES.map(n => `<option value="${n}">方案${n}</option>`).join('')}</select>
    <button data-hud="snap" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">吸附:开</button>
    <button data-hud="undo" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">↩撤销</button>
    <button data-hud="redo" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">↪重做</button>
    <button data-hud="alignL" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">靠左</button>
    <button data-hud="alignC" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">居中</button>
    <button data-hud="alignR" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">靠右</button>
    <button data-hud="resetAll" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #e3b1a0;background:#ffefe8">全部重置</button>
    <button data-hud="export" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">导出</button>
    <button data-hud="import" type="button" style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">导入</button>
    <button data-hud="done" type="button" style="font-size:12px;padding:4px 10px;border-radius:8px;border:0;background:#79d887;color:#fff;font-weight:800">✓ 完成</button>
    <input type="file" id="hudImportFile" accept=".json" style="display:none">`;
  document.body.appendChild(toolbar);

  propBox = document.createElement('div');
  propBox.id = 'hudPropBox';
  propBox.style.cssText = 'position:fixed;right:10px;top:64px;z-index:92000;width:210px;background:#fffdf0;border:2px solid #fff;border-radius:14px;padding:10px;box-shadow:0 8px 20px #0003;font-family:system-ui;font-size:12px;display:none;';
  document.body.appendChild(propBox);

  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hud]'); if (!btn) return;
    const act = btn.dataset.hud;
    if (act === 'done') exitEditor();
    else if (act === 'undo') undo();
    else if (act === 'redo') redo();
    else if (act === 'snap') { state.snap = !state.snap; btn.textContent = '吸附:' + (state.snap ? '开' : '关'); }
    else if (act === 'resetAll') { if (confirm('恢复当前方案全部默认布局？')) { pushUndo(); delete state.schemes[state.scheme]; persist(); applyAll(); selectElem(null); } }
    else if (act === 'export') exportLayout();
    else if (act === 'import') toolbar.querySelector('#hudImportFile').click();
    else if (act.startsWith('align')) alignSelected(act);
  });
  toolbar.querySelector('#hudSchemeSel').addEventListener('change', (e) => {
    pushUndo(); state.scheme = +e.target.value; persist(); applyAll(); selectElem(null);
  });
  toolbar.querySelector('#hudImportFile').addEventListener('change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => { try { const d = JSON.parse(r.result); if (d && d.schemes) { pushUndo(); state.scheme = d.scheme || state.scheme; state.schemes = d.schemes; persist(); applyAll(); toolbar.querySelector('#hudSchemeSel').value = state.scheme; toastLocal('布局已导入'); } else toastLocal('文件格式不对'); } catch (err) { toastLocal('导入失败：' + err.message); } };
    r.readAsText(f);
  });
}
function toastLocal(msg) {
  let t = document.getElementById('hudEditToast');
  if (!t) { t = document.createElement('div'); t.id = 'hudEditToast'; t.style.cssText = 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);z-index:93000;background:#fff2b8;border:2px solid #fff;border-radius:12px;padding:8px 14px;font-size:13px;font-weight:800;color:#80672d;font-family:system-ui'; document.body.appendChild(t); }
  t.textContent = msg; t.style.display = 'block';
  clearTimeout(t._h); t._h = setTimeout(() => { t.style.display = 'none'; }, 1800);
}
function exportLayout() {
  const blob = new Blob([JSON.stringify({ v: 1, scheme: state.scheme, schemes: state.schemes }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'hud-layout-方案' + state.scheme + '.json';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
function alignSelected(mode) {
  if (!selectedId) { toastLocal('先点选一个元素'); return; }
  const rec = registry.get(selectedId); if (!rec) return;
  pushUndo();
  const s = getElemState(selectedId) || {}; const cs = getSchemeData();
  const r = rec.el.getBoundingClientRect();
  const vw = innerWidth;
  const curLeft = r.left - (s.dx || 0);
  if (mode === 'alignL') s.dx = 16 - curLeft;
  else if (mode === 'alignR') s.dx = (vw - 16 - r.width) - curLeft;
  else { const baseLeft = vw / 2 - r.width / 2; s.dx = baseLeft - curLeft + (rec.base.transform.indexOf('translateX(-50%)') >= 0 ? 0 : 0); }
  cs[selectedId] = s; persist(); applyOne(selectedId); refreshProp();
}

function attachEditorHandlers(id) {
  const rec = registry.get(id); if (!rec || rec._bound) return;
  rec._bound = true;
  rec.el.addEventListener('pointerdown', rec._onDown = (e) => {
    if (!editing || getElemState(id)?.locked) return;
    e.preventDefault(); e.stopPropagation();
    selectElem(id);
    // 认住这根手指：只响应同一个 pointerId，第二根手指不干扰；pointercancel 也要收尾，
    // 否则被浏览器掐断的旧拖动监听残留，和新拖动叠加导致元素乱跳
    const pid = e.pointerId;
    const startX = e.clientX, startY = e.clientY;
    const s0 = getElemState(id) || {};
    const dx0 = s0.dx || 0, dy0 = s0.dy || 0;
    let moved = false;
    const move = (ev) => {
      if (ev.pointerId !== pid) return;
      moved = true;
      let ndx = dx0 + (ev.clientX - startX), ndy = dy0 + (ev.clientY - startY);
      if (state.snap) { ndx = Math.round(ndx / 8) * 8; ndy = Math.round(ndy / 8) * 8; }
      const cs = getSchemeData();
      const s = cs[id] || {}; s.dx = ndx; s.dy = ndy; cs[id] = s;
      applyOne(id);
    };
    const up = (ev) => {
      if (ev && ev.pointerId !== undefined && ev.pointerId !== pid) return;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (moved) { pushUndo(); persist(); refreshProp(); }
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    try { rec.el.setPointerCapture(pid); } catch (err) {}
  }, true);
  rec.el.addEventListener('pointerdown', rec._onSelect = (e) => { if (editing) { e.stopPropagation(); e.preventDefault(); selectElem(id); } }, false);
}
function detachEditorHandlers(id) {
  const rec = registry.get(id); if (!rec) return;
  if (rec._onDown) rec.el.removeEventListener('pointerdown', rec._onDown, true);
  if (rec._onSelect) rec.el.removeEventListener('pointerdown', rec._onSelect, false);
  rec._bound = false;
}

function selectElem(id) {
  selectedId = id;
  registry.forEach((rec, rid) => { rec.el.style.outline = (editing && rid === id) ? '2px dashed #ff8c42' : (editing ? '1px dashed rgba(255,140,66,.35)' : ''); });
  refreshProp();
}
function refreshProp() {
  if (!editing) { if (propBox) propBox.style.display = 'none'; return; }
  if (!selectedId) { propBox.style.display = 'block'; propBox.innerHTML = '<b>布局编辑模式</b><br><span style="color:#7a8a96">点选任意高亮元素调整；拖动直接移动。空点取消选择。</span>'; return; }
  const rec = registry.get(selectedId); const s = getElemState(selectedId) || {};
  propBox.style.display = 'block';
  propBox.innerHTML = `
    <b>${rec.name}</b> <span style="color:#8aa0ae">(${selectedId})</span>
    <div style="display:grid;grid-template-columns:34px 1fr;gap:4px;margin-top:6px;align-items:center">
      <span>X</span><input data-p="dx" type="number" value="${Math.round(s.dx || 0)}" style="width:100%">
      <span>Y</span><input data-p="dy" type="number" value="${Math.round(s.dy || 0)}" style="width:100%">
      <span>大小</span><input data-p="scale" type="range" min="0.4" max="2" step="0.05" value="${s.scale || 1}">
      <span>透明</span><input data-p="opacity" type="range" min="0.1" max="1" step="0.05" value="${s.opacity == null ? 1 : s.opacity}">
      <span>图层</span><span><button data-p="zup" type="button" style="padding:2px 8px">↑</button> <button data-p="zdn" type="button" style="padding:2px 8px">↓</button> <span id="hudZVal">${s.z != null ? s.z : '默认'}</span></span>
      <span>锁定</span><input data-p="locked" type="checkbox" ${s.locked ? 'checked' : ''}>
      <span>隐藏</span><input data-p="hidden" type="checkbox" ${s.hidden ? 'checked' : ''}>
    </div>
    <button data-p="resetElem" type="button" style="margin-top:8px;width:100%;padding:5px;border-radius:8px;border:1px solid #cbd5dd;background:#fff">恢复该元素默认</button>`;
  propBox.oninput = (e) => {
    const p = e.target.dataset.p; if (!p) return;
    const cs = getSchemeData(); const v = cs[selectedId] || {};
    if (p === 'dx' || p === 'dy') v[p] = +e.target.value || 0;
    else if (p === 'scale' || p === 'opacity') v[p] = +e.target.value;
    else if (p === 'locked' || p === 'hidden') v[p] = e.target.checked;
    cs[selectedId] = v; persist(); applyOne(selectedId);
  };
  propBox.onclick = (e) => {
    const p = e.target.dataset && e.target.dataset.p; if (!p) return;
    const cs = getSchemeData(); const v = cs[selectedId] || {};
    if (p === 'zup') v.z = (v.z || 3) + 1;
    else if (p === 'zdn') v.z = Math.max(0, (v.z || 3) - 1);
    else if (p === 'resetElem') { pushUndo(); delete cs[selectedId]; persist(); applyOne(selectedId); refreshProp(); return; }
    else return;
    pushUndo(); cs[selectedId] = v; persist(); applyOne(selectedId); refreshProp();
  };
}

function enterEditor() {
  if (editing) return;
  editing = true;
  ensureOverlay();
  registry.forEach((_, id) => attachEditorHandlers(id));
  // 编辑保护：盖住游戏画面，注册元素浮到最上层可拖；touch-action 防止浏览器把拖动当滚动掐断
  registry.forEach((rec) => { rec.el.style.zIndex = 91000; rec.el.style.pointerEvents = 'auto'; rec.el.style.touchAction = 'none'; });
  overlay.style.touchAction = 'none';
  toolbar.style.display = 'flex';
  toolbar.querySelector('#hudSchemeSel').value = state.scheme;
  selectElem(null);
  undoStack = []; redoStack = [];
}
function exitEditor() {
  editing = false;
  selectElem(null);
  if (toolbar) toolbar.style.display = 'none';
  if (propBox) propBox.style.display = 'none';
  if (overlay) { overlay.remove(); overlay = null; }
  registry.forEach((rec, id) => { applyOne(id); rec.el.style.pointerEvents = ''; });
  persist();
}

// ---------- 对外 API ----------
export const HUDLayout = {
  register,
  unregister,
  get editing() { return editing; },
  get scheme() { return state.scheme; },
  setScheme(n) { if (!SCHEMES.includes(n)) return false; state.scheme = n; persist(); applyAll(); return true; },
  enterEditor, exitEditor, applyAll,
  list() { const out = []; registry.forEach((rec, id) => out.push({ id, name: rec.name })); return out; },
  resetAll() { pushUndo(); state.schemes = {}; persist(); applyAll(); },
  // 供设置中心把摇杆大小并入布局系统统一合成，避免直接改 transform 抹掉布局偏移
  setScale(id, v) { const rec = registry.get(id); if (!rec) return false; const s = getElemState(id) || {}; s.scale = v; getSchemeData()[id] = s; persist(); applyOne(id); return true; },
};
window.HUDLayout = HUDLayout;
