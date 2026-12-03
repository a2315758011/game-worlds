// ui.js — HUD：血条/饥饿/时钟/快捷栏/任务日志（清单8）
import { ITEMS, DAY_LENGTH } from './core.js';

const HOTBAR = ['axe', 'spear', 'wall', 'floor', 'campfire'];

export function initUi(ctx) {
  if (ctx._ui) return;
  ctx._ui = true;
  const { state } = ctx;

  const hud = document.getElementById('hud');
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:16px;top:56px;z-index:2;width:180px;font-size:11px;font-weight:900';
  bar.innerHTML = `<div style="height:12px;border:2px solid #fff;border-radius:8px;background:#0002;overflow:hidden"><div id="hpBar" style="height:100%;background:#e8604c;width:100%"></div></div>
    <div style="height:10px;border:2px solid #fff;border-radius:8px;background:#0002;overflow:hidden;margin-top:4px"><div id="hgBar" style="height:100%;background:#e8a53c;width:100%"></div></div>`;
  document.body.appendChild(bar);

  const hotbar = document.createElement('div');
  hotbar.id = 'hotbar';
  hotbar.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:3;display:flex;gap:6px;padding:7px;border:2px solid #fff;border-radius:16px;background:#fffdf0e8';
  document.body.appendChild(hotbar);

  const questBox = document.createElement('div');
  questBox.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2;padding:8px 12px;border:2px solid #fff;border-radius:14px;background:#fffdf0e8;font-size:11px;font-weight:800;color:#52718a;max-width:220px';
  document.body.appendChild(questBox);

  // 调试面板（prototype-fast 技能）：` 键开关，调参时看数值
  const dbg = document.createElement('div');
  dbg.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:6;padding:6px 12px;border:2px solid #fff;border-radius:12px;background:#1a2430e8;color:#9fe8a0;font:11px/1.7 monospace;display:none;white-space:pre';
  document.body.appendChild(dbg);
  let dbgOn = false, fps = 0, fpsT = 0, fpsN = 0;
  addEventListener('keydown', e => { if (e.key === '`') { dbgOn = !dbgOn; dbg.style.display = dbgOn ? 'block' : 'none'; } });
  function tickDbg(dt) {
    fpsT += dt; fpsN++;
    if (fpsT >= 0.5) { fps = Math.round(fpsN / fpsT); fpsT = 0; fpsN = 0; }
    if (!dbgOn) return;
    const p = ctx.playerPos ? ctx.playerPos() : { x: 0, y: 0, z: 0 };
    const mons = ctx._aiMonsters ? ctx._aiMonsters.length : 0;
    dbg.textContent = `FPS ${fps} · 坐标 ${p.x.toFixed(0)},${p.y.toFixed(1)},${p.z.toFixed(0)}\n`
      + `HP ${Math.round(state.hp)} 饥饿 ${Math.round(state.hunger)} · 怪 ${mons} · 击杀 ${state.flags.kills || 0}`;
  }

  function renderHotbar() {
    hotbar.innerHTML = HOTBAR.map(id => {
      const n = state.inv[id] || 0;
      return `<div class="g5slot" data-id="${id}" style="width:46px;height:46px;border-radius:12px;border:2px solid ${ctx.getBuildMode && ctx.getBuildMode() === id ? '#79d887' : '#e3ecdf'};background:#f4faf0;display:flex;align-items:center;justify-content:center;font-size:22px;position:relative;cursor:pointer;${n ? '' : 'opacity:.35'}">
        ${ITEMS[id].icon}${n ? `<div style="position:absolute;right:2px;bottom:1px;font-size:10px;font-weight:900;color:#52706e;background:#ffffffcc;padding:0 4px;border-radius:8px">${n}</div>` : ''}</div>`;
    }).join('');
    hotbar.querySelectorAll('.g5slot').forEach(el => el.onclick = () => { if (ctx.useItem) ctx.useItem(el.dataset.id); renderHotbar(); });
  }

  function tick() {
    const hh = Math.floor(state.time * 24), mm = Math.floor((state.time * 24 % 1) * 60);
    const night = state.time > 0.6 || state.time < 0.05;
    hud.textContent = `第${state.day}天 · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${night ? '🌙夜' : '☀️昼'}`;
    document.getElementById('hpBar').style.width = state.hp + '%';
    document.getElementById('hgBar').style.width = state.hunger + '%';
    const qs = state.quests.map(q => `${q.done ? '✅' : '⬜'}${q.title}`).join('<br>');
    questBox.innerHTML = `<b>任务</b><br>${qs || '去找NPC接任务'}`;
  }

  ctx.onChangeUI = () => { renderHotbar(); tick(); };
  ctx._uiTickDbg = tickDbg;
  // 包一层 onChange：模块通知 + UI 刷新
  const base = ctx.onChange;
  ctx.onChange = () => { base(); if (ctx.onChangeUI) ctx.onChangeUI(); };
  renderHotbar();
  return { tick, renderHotbar };
}

export function updateUI(dt, ctx) {
  if (ctx._uiTick === undefined) ctx._uiTick = 0;
  ctx._uiTick += dt;
  if (ctx._dbgTick === undefined) ctx._dbgTick = 0;
  ctx._dbgTick += dt;
  if (ctx._dbgTick > 0.25) { ctx._dbgTick = 0; if (ctx._uiTickDbg) ctx._uiTickDbg(dt); }
  if (ctx._uiTick > 0.5) { ctx._uiTick = 0; if (ctx.onChangeUI) ctx.onChangeUI(); }
}
