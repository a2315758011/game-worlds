// dlc/eraser.js — 统一橡皮擦（单人沙盒专用）
// 一把刷子擦掉点/拖处所有玩家创建的内容：摆放物件、刷的方块、地形涂色、区域、
// 规划蓝图、建造系统的墙/门窗/地板/家具/房间区域——原始大陆（基础岛屿）不受影响。
// 各系统通过 hooks 注入 eraseCell(wx,wz)，模块本身不关心具体数据结构；
// 每个系统各自记录撤销（画笔 undo 栈 / 建造 history），橡皮擦不重复记账。

let C = null; // {THREE, scene, CELL, toast, onChange, onEnable, hooks:{placed,terrain,block,zone,plan,walls,furn,rooms}}
let brush = 1, on = false;
let lastCell = null; // 拖擦同格去重：拖动每帧触发，同格不必重复扫全部钩子
let uiBar = null, uiBtn = null;

function eraseAt(wx, wz) {
  if (!C || !C.hooks) return;
  const cx = Math.round(wx / C.CELL), cz = Math.round(wz / C.CELL);
  const r = Math.max(0, Math.min(2, brush - 1));
  let changed = false;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const x = (cx + dx) * C.CELL, z = (cz + dz) * C.CELL;
    // 顺序：先擦最上层的（怪物/建造/物件），再擦地面层（方块/地形/区域/规划）
    for (const h of ['monsters', 'walls', 'furn', 'rooms', 'placed', 'block', 'terrain', 'zone', 'plan']) {
      const f = C.hooks[h];
      if (f && f(x, z)) changed = true;
    }
  }
  if (changed && C.onChange) C.onChange();
}

function refreshSel() {
  if (!uiBar) return;
  uiBar.querySelectorAll('[data-eb]').forEach(b => {
    const sel = Number(b.dataset.eb) === brush;
    b.style.background = sel ? '#79d887' : '#fff';
    b.style.color = sel ? '#fff' : '#40536a';
  });
}

function setEnabled(v) {
  on = !!v;
  if (uiBar) uiBar.style.display = on ? 'flex' : 'none';
  if (uiBtn) uiBtn.style.background = on ? '#ffe4e4' : '#fffdf0e8';
  if (on && C) {
    if (C.onEnable) C.onEnable('eraser');
    if (C.toast) C.toast('点/拖地面，擦掉该处所有玩家建造（物件/方块/地形/区域/规划/墙地板家具）；原始大陆不受影响');
  }
}
export function setOn(v) { setEnabled(!!v); }
export function isEnabled() { return on; }
export function beginPaint(wx, wz) { lastCell = null; if (on) eraseAt(wx, wz); }
export function dragPaint(wx, wz) {
  if (!on) return;
  if (C) {
    const k = Math.round(wx / C.CELL) + '|' + Math.round(wz / C.CELL);
    if (k === lastCell) return;
    lastCell = k;
  }
  eraseAt(wx, wz);
}
export function endPaint() { lastCell = null; }

function buildUI() {
  uiBtn = document.createElement('button');
  uiBtn.id = 'ezBtn';
  uiBtn.textContent = '🧽 橡皮擦';
  uiBtn.style.cssText = 'position:fixed;right:70px;top:64px;z-index:41;padding:6px 12px;border:2px solid #fff;border-radius:12px;background:#fffdf0e8;color:#40536a;font-size:12px;font-weight:800;box-shadow:0 4px 0 #75b8c2;cursor:pointer;font-family:system-ui,sans-serif';
  uiBtn.onclick = () => setEnabled(!on);
  document.body.appendChild(uiBtn);

  uiBar = document.createElement('div');
  uiBar.id = 'ezBar';
  uiBar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:78px;z-index:45;display:none;gap:6px;align-items:center;padding:7px 10px;border:2px solid #fff;border-radius:14px;background:#fffdf0ee;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif;max-width:calc(100vw - 16px);flex-wrap:wrap;justify-content:center';
  uiBar.innerHTML = `<span style="font-size:12px;font-weight:800;color:#40536a">🧽 擦掉玩家建造</span>
    <span style="width:1px;height:26px;background:#cbd5dd"></span>
    <button data-eb="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">小刷</button>
    <button data-eb="2" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">中刷</button>
    <button data-eb="3" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">大刷</button>
    <button data-ex="1" style="padding:5px 8px;border-radius:9px;border:1px solid #cbd5dd;font-size:11px;font-weight:800;cursor:pointer">✕</button>`;
  uiBar.querySelectorAll('[data-eb]').forEach(b => b.onclick = () => { brush = Number(b.dataset.eb); refreshSel(); });
  uiBar.querySelector('[data-ex]').onclick = () => setEnabled(false);
  document.body.appendChild(uiBar);
  refreshSel();
}

export function initEraser(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene || !ctx.hooks) return;
  C = ctx;
  buildUI();
}
