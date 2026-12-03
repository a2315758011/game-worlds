// save.js — 存档读档（清单7）：合并各模块数据，localStorage
// 按 save-systems 技能：版本戳、旧档转备份、主档损坏回退备份、拒绝更新版本
import { sanitizeState } from './core.js';

const KEY = 'g5save_v1', BAK = KEY + '_bak';
const cap = s => s[0].toUpperCase() + s.slice(1);
const MODULES = ['world', 'player', 'ai', 'survival', 'build'];
const VERSION = 1;

// 读档：主档优先，损坏或缺失回退备份；版本更新返回 {error:'newer'}
export function readSave() {
  for (const k of [KEY, BAK]) {
    try {
      const raw = JSON.parse(localStorage.getItem(k));
      if (raw && typeof raw === 'object') {
        if (Number(raw.v) > VERSION) return { error: 'newer' };
        return { data: raw };
      }
    } catch (e) { /* 主档损坏，试下一个 */ }
  }
  return {};
}

export function saveGame(ctx) {
  const data = { v: VERSION, state: ctx.state, ts: Date.now() };
  for (const m of MODULES) {
    const mod = ctx.mods[m];
    if (mod && mod['get' + cap(m) + 'Data']) {
      try { data[m] = mod['get' + cap(m) + 'Data'](ctx); } catch (e) { console.warn(m + ' getData failed', e); }
    }
  }
  try {
    const prev = localStorage.getItem(KEY);
    if (prev) localStorage.setItem(BAK, prev); // 上一份存档转备份
    localStorage.setItem(KEY, JSON.stringify(data));
    ctx.toast('已存档');
    return true;
  } catch (e) { ctx.toast('存档失败：' + e.message); return false; }
}

export function loadGame(ctx) {
  const r = readSave();
  if (r.error === 'newer') { ctx.toast('存档版本较新，无法读取'); return false; }
  if (!r.data) { ctx.toast('没有找到存档'); return false; }
  applySaveData(ctx, r.data);
  ctx.toast('读档完成');
  return true;
}

function applySaveData(ctx, raw) {
  Object.assign(ctx.state, sanitizeState(raw.state));
  for (const m of MODULES) {
    const mod = ctx.mods[m];
    if (mod && mod['apply' + cap(m)] && raw[m]) {
      try { mod['apply' + cap(m)](ctx, raw[m]); } catch (e) { console.warn(m + ' apply failed', e); }
    }
  }
  ctx.onChange();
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
