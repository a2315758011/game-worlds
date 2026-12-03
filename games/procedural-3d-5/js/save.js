// save.js — 存档读档（清单7）：合并各模块数据，localStorage
import { sanitizeState } from './core.js';

const KEY = 'g5save_v1';
const cap = s => s[0].toUpperCase() + s.slice(1);
const MODULES = ['world', 'player', 'ai', 'survival', 'build'];

export function saveGame(ctx) {
  const data = { v: 1, state: ctx.state, ts: Date.now() };
  for (const m of MODULES) {
    const mod = ctx.mods[m];
    if (mod && mod['get' + cap(m) + 'Data']) {
      try { data[m] = mod['get' + cap(m) + 'Data'](ctx); } catch (e) { console.warn(m + ' getData failed', e); }
    }
  }
  try { localStorage.setItem(KEY, JSON.stringify(data)); ctx.toast('已存档'); return true; }
  catch (e) { ctx.toast('存档失败：' + e.message); return false; }
}

export function loadGame(ctx) {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* 无档 */ }
  if (!raw) { ctx.toast('没有找到存档'); return false; }
  Object.assign(ctx.state, sanitizeState(raw.state));
  for (const m of MODULES) {
    const mod = ctx.mods[m];
    if (mod && mod['apply' + cap(m)] && raw[m]) {
      try { mod['apply' + cap(m)](ctx, raw[m]); } catch (e) { console.warn(m + ' apply failed', e); }
    }
  }
  ctx.toast('读档完成');
  ctx.onChange();
  return true;
}

export function initSave(ctx) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:64px;top:16px;z-index:5;display:flex;gap:6px';
  box.innerHTML = '<button id="saveBtn">💾存档</button><button id="loadBtn">📂读档</button>';
  document.body.appendChild(box);
  box.querySelector('#saveBtn').onclick = () => saveGame(ctx);
  box.querySelector('#loadBtn').onclick = () => loadGame(ctx);
  // 每30秒自动存档
  setInterval(() => { if (ctx.state && ctx.state.hp > 0) saveGame(ctx); }, 30000);
}
