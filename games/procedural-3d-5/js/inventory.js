// inventory.js — 背包/装备/合成界面（清单6）
import { ITEMS, RECIPES, addItem, takeItem, hasCost, craft } from './core.js';

export function initInventory(ctx) {
  if (ctx._inv) return;
  ctx._inv = true;
  const { state } = ctx;

  const panel = document.createElement('div');
  panel.id = 'bagPanel';
  panel.style.cssText = 'position:fixed;right:16px;top:64px;z-index:5;width:300px;max-height:62vh;overflow:auto;padding:12px;border:2px solid #fff;border-radius:18px;background:#fffdf0f2;backdrop-filter:blur(12px);display:none;font-size:12px';
  document.body.appendChild(panel);

  const btn = document.createElement('button');
  btn.id = 'bagBtn';
  btn.textContent = '🎒';
  btn.style.cssText = 'position:fixed;right:16px;top:16px;z-index:5;width:38px;height:38px;border-radius:14px;border:2px solid #fff;background:#ffe184;font-size:17px';
  btn.onclick = () => { panel.style.display = panel.style.display === 'none' ? 'block' : 'none'; render(); };
  document.body.appendChild(btn);

  function render() {
    if (panel.style.display === 'none') return;
    const inv = Object.entries(state.inv).filter(([, n]) => n > 0);
    panel.innerHTML = `<b>背包</b>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0">
        ${inv.map(([id, n]) => `<div class="g5item" data-id="${id}" style="border:2px solid #e3ecdf;border-radius:12px;background:#f4faf0;padding:6px 2px;text-align:center;cursor:pointer;position:relative">
          <div style="font-size:22px">${ITEMS[id].icon}</div><div style="font-size:10px;font-weight:900;color:#52706e">${ITEMS[id].name}</div>
          <div style="position:absolute;top:2px;right:4px;font-size:10px;font-weight:900;color:#4eae67">${n}</div></div>`).join('') || '<div style="grid-column:1/5;color:#9ab">空空如也，去采集吧</div>'}
      </div>
      <b>装备</b>
      <div style="margin:6px 0">武器：${state.equip.weapon ? ITEMS[state.equip.weapon].icon + ITEMS[state.equip.weapon].name : '徒手'}　护甲：${state.equip.armor ? ITEMS[state.equip.armor].name : '无'}</div>
      <b>合成</b>
      <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px">
        ${RECIPES.map(r => `<button data-craft="${r.id}" style="text-align:left;${hasCost(state.inv, r.cost) ? '' : 'opacity:.45'}">
          ${ITEMS[r.id].icon}${ITEMS[r.id].name} ← ${Object.entries(r.cost).map(([id, n]) => `${ITEMS[id].icon}×${n}`).join(' ')}</button>`).join('')}
      </div>`;
    panel.querySelectorAll('.g5item').forEach(el => el.onclick = () => useItem(el.dataset.id));
    panel.querySelectorAll('[data-craft]').forEach(el => el.onclick = () => {
      const err = craft(state, el.dataset.craft);
      ctx.toast(err || `合成了${ITEMS[el.dataset.craft].name}`);
      ctx.onChange(); render();
    });
  }
  ctx.renderBag = render;

  // 点背包物品：食物就吃，装备就穿上/脱下，建筑材料就进建造模式
  function useItem(id) {
    const msg = useItemLogic(state, id, ctx);
    if (msg) ctx.toast(msg);
    ctx.onChange(); render();
  }
  ctx.useItem = useItem;
}

// 纯逻辑：使用物品（返回提示语；食物/装备/建材三分支）
export function useItemLogic(state, id, ctx = {}) {
  const def = ITEMS[id];
  if (!def) return null;
  const equipped = def.equip && state.equip[def.equip] === id;
  if (!equipped && !(state.inv[id] > 0) && !def.build) return null;
  if (def.food) {
    if (ctx.eat) return ctx.eat(state, id);
    if (takeItem(state.inv, id, 1)) { state.hunger = Math.min(100, state.hunger + def.food); return `吃了${def.name}`; }
    return null;
  }
  if (def.equip) {
    const slot = def.equip;
    if (state.equip[slot] === id) { state.equip[slot] = null; addItem(state.inv, id, 1); return `卸下了${def.name}`; }
    if (takeItem(state.inv, id, 1)) {
      if (state.equip[slot]) addItem(state.inv, state.equip[slot], 1);
      state.equip[slot] = id; return `装备了${def.name}`;
    }
    return null;
  }
  if (def.build && ctx.setBuildMode) { ctx.setBuildMode(id); return `建造模式：${def.name}（R旋转，Esc退出）`; }
  return null;
}
