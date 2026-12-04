// dlc/interact.js — 统一物体定义与空间交互系统（RimWorld 式数据驱动）
// 物体功能由定义表决定（唯一ID/类型/组件/交互距离/方式），禁止凭模型名或外观猜功能。
// 交互管理器统一管：距离检测（大型建筑按碰撞盒最近点，不按模型中心）、进/出范围事件、
// 最近目标优先、视线遮挡、进范围显示提示/离开隐藏、防重复触发、键鼠+触屏。
// 复用现有系统：商店=🎒面板商店页，门=建造系统门窗开洞，传送=坐标传送；不建平行系统。
// 纯逻辑（默认定义表/覆盖合并/碰撞盒最近点/空间哈希/最近目标）单独导出，Node 可直测。

// ---------- 物体定义表（内置默认；管理员可在编辑器改，覆盖存本机） ----------
export const DEFAULT_DEFS = [
  { id: 'shop',          name: '商店',   icon: '🏪', distance: 3,   mode: 'press', components: ['shop'],          los: true },
  { id: 'weapon_shop',   name: '武器铺', icon: '⚔️', distance: 3,   mode: 'press', components: ['shop'],          los: true },
  { id: 'potion_shop',   name: '药水铺', icon: '🧪', distance: 3,   mode: 'press', components: ['shop'],          los: true },
  { id: 'npc',           name: 'NPC',    icon: '🧑', distance: 2.5, mode: 'press', components: ['npc'],           los: true },
  { id: 'chest',         name: '宝箱',   icon: '🎁', distance: 1.5, mode: 'press', components: ['storage'],       los: true },
  { id: 'workbench',     name: '工作台', icon: '🛠', distance: 2,   mode: 'press', components: ['crafting'],      los: true },
  { id: 'storage',       name: '仓库',   icon: '📦', distance: 2,   mode: 'press', components: ['storage'],       los: true },
  { id: 'teleporter',    name: '传送门', icon: '🌀', distance: 3,   mode: 'proximity', components: ['teleporter'], los: false },
  { id: 'door',          name: '门',     icon: '🚪', distance: 1.5, mode: 'press', components: ['door'],          los: false },
  { id: 'resource_node', name: '采集点', icon: '⛏', distance: 2,   mode: 'hold',  components: ['resource'],      los: true },
];
export const DEF_MODES = [
  { id: 'proximity', name: '靠近自动' }, { id: 'press', name: '按键E' }, { id: 'click', name: '点击' },
  { id: 'hold', name: '长按' }, { id: 'auto', name: '自动' }, { id: 'target', name: '目标' }, { id: 'menu', name: '菜单' },
];
// 纯逻辑：定义覆盖合并（管理员改的距离/方式/组件覆盖内置默认）
export function effectiveDef(defId, override) {
  const base = DEFAULT_DEFS.find(d => d.id === defId) || DEFAULT_DEFS[0];
  if (!override) return { ...base };
  const merged = { ...base };
  for (const k in override) if (override[k] !== undefined) merged[k] = override[k]; // undefined 不砸穿默认值（旧档缺 distance 时 range 不许变 undefined）
  merged.id = base.id; merged.name = override.name || base.name;
  return merged;
}
// 纯逻辑：大型建筑交互点=碰撞盒上离玩家最近的点（不是模型中心）
export function boxNearestPoint(box, px, pz) {
  const x = Math.max(box.min.x, Math.min(px, box.max.x));
  const z = Math.max(box.min.z, Math.min(pz, box.max.z));
  return { x, z, d: Math.hypot(x - px, z - pz) };
}
// 空间哈希：4米格，避免每帧遍历全部物体
export class SpatialHash {
  constructor(cell = 4) { this.cell = cell; this.map = new Map(); }
  key(x, z) { return Math.floor(x / this.cell) + '|' + Math.floor(z / this.cell); }
  insert(item, x, z) {
    item._hashKeys = [];
    const r = Math.ceil((item.range || this.cell) / this.cell);
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const k = (cx + dx) + '|' + (cz + dz);
      if (!this.map.has(k)) this.map.set(k, new Set());
      this.map.get(k).add(item); item._hashKeys.push(k);
    }
  }
  remove(item) { for (const k of item._hashKeys || []) { const s = this.map.get(k); if (s) { s.delete(item); if (!s.size) this.map.delete(k); } } item._hashKeys = []; }
  query(px, pz) {
    const out = [];
    const cx = Math.floor(px / this.cell), cz = Math.floor(pz / this.cell);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const s = this.map.get((cx + dx) + '|' + (cz + dz));
      if (s) for (const it of s) out.push(it);
    }
    return out;
  }
}
// 纯逻辑：最近可交互目标优先（大型建筑用碰撞盒最近点；返回距离最近且在范围内的目标）
export function pickTarget(entries, px, pz) {
  let best = null, bestD = Infinity;
  for (const e of entries) {
    const d = e.box ? boxNearestPoint(e.box, px, pz).d : Math.hypot(e.x - px, e.z - pz);
    if (d <= e.range && d < bestD) { bestD = d; best = e; }
  }
  return best ? { entry: best, distance: bestD } : null;
}

// ---------- 运行时 ----------
let C = null; // {THREE, scene, camera, toast, playerPos, setPlayer, openShop, toggleDoor, occluders, mapKey, isAdmin}
const TOUCH = (typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches) || (typeof window !== 'undefined' && 'ontouchstart' in window); // 交互冲刺R5：触屏设备提示文案与长按通道
let hash = null, entries = [], tip = null, tipTxt = null, tipBar = null;
let cur = null, inRangeId = null, triggered = false, busy = false, holdT = 0, losOk = true, losT = 0;
let tipHold = false; // 交互冲刺R5：触屏按住提示条进行长按采集
let ring = null; // 交互冲刺R3：当前可交互目标脚底光圈（单例，脉冲提示）
function ensureRing() {
  if (ring || !C) return ring;
  if (!C.THREE.RingGeometry || !C.THREE.Mesh) return null; // 极简环境（桩测试）无环几何体时静默跳过
  const g = new C.THREE.RingGeometry(0.46, 0.6, 36);
  ring = new C.THREE.Mesh(g, new C.THREE.MeshBasicMaterial({ color: 0xffd77a, transparent: true, opacity: 0.7, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.renderOrder = 5;
  C.scene.add(ring);
  return ring;
}
function showRing(e, time) {
  const r = ensureRing(); if (!r) return;
  let x = e.x, z = e.z, y = null, rad = 0.6;
  if (e.box && isFinite(e.box.min.x)) { // 大型建筑：光圈贴地并按包围盒放大
    x = (e.box.min.x + e.box.max.x) / 2; z = (e.box.min.z + e.box.max.z) / 2; y = e.box.min.y;
    rad = Math.max(0.6, Math.min(2.4, Math.max(e.box.max.x - e.box.min.x, e.box.max.z - e.box.min.z) * 0.55));
  } else if (e.mesh && e.mesh.position) { y = e.mesh.position.y; }
  if (y == null || !isFinite(y)) y = 0;
  r.position.set(x, y + 0.06, z);
  const k = rad / 0.6, pulse = 1 + 0.07 * Math.sin(time * 4.5);
  r.scale.set(k * pulse, k * pulse, 1);
  r.material.opacity = 0.5 + 0.22 * Math.sin(time * 4.5);
  r.visible = true;
}
function hideRing() { if (ring) ring.visible = false; }
let overrides = {}, pickMode = false, pickCb = null;

const LS_KEY = () => 'gw3d_idefs_' + (C ? C.mapKey : 'world');
function loadOverrides() { try { overrides = JSON.parse(localStorage.getItem(LS_KEY()) || '{}'); } catch (e) { overrides = {}; } }
function saveOverrides() { try { localStorage.setItem(LS_KEY(), JSON.stringify(overrides)); } catch (e) {} }
export function getOverride(key) { return overrides[key] || null; }

// 注册：mesh=物体根对象，kind=模型种类（仅作存档键），defId=物体类型，wx/wz=落点
export function register(mesh, defId, wx, wz, opts) {
  if (!C || !mesh) return null;
  unregister(mesh);
  const key = (opts && opts.key) || (mesh.userData.kind + '|' + (+wx).toFixed(2) + '|' + (+wz).toFixed(2));
  const ovr = overrides[key];
  const def = effectiveDef(defId, ovr ? { distance: ovr.distance, mode: ovr.mode, cfg: ovr.cfg } : null);
  if (ovr && ovr.type && ovr.type !== defId) return null; // 定义被改成其他类型或清除
  const e = { mesh, key, def, x: wx, z: wz, range: def.distance, box: null, state: {} };
  try { // 大型建筑：缓存碰撞盒，交互按盒上最近点算
    e.box = new (C.THREE.Box3)().setFromObject(mesh);
    if (!isFinite(e.box.min.x)) e.box = null;
  } catch (err) { e.box = null; }
  hash.insert(e, wx, wz);
  entries.push(e);
  mesh.userData.interact = e;
  return e;
}
export function unregister(mesh) {
  const e = mesh && mesh.userData.interact;
  if (!e) return;
  hash.remove(e); entries.splice(entries.indexOf(e), 1);
  if (cur === e) hideTip();
  mesh.userData.interact = null;
}
// 物件放置/恢复后按存档定义自动注册（编辑器配置真正影响运行时）
export function onPlaced(mesh, wx, wz) {
  if (!C) return;
  const key = mesh.userData.kind + '|' + (+wx).toFixed(2) + '|' + (+wz).toFixed(2);
  const ovr = overrides[key];
  if (ovr && ovr.type) register(mesh, ovr.type, wx, wz, { key });
}
export function onRemoved(mesh) { if (mesh) unregister(mesh); }

// ---------- 提示 UI（单个常驻元素，只改内容，不重复创建销毁） ----------
function buildTip() {
  tip = document.createElement('div');
  tip.id = 'interactTip';
  tip.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:130px;z-index:60;display:none;align-items:center;gap:8px;padding:8px 14px;border:2px solid #fff;border-radius:12px;background:#fffdf0ee;color:#40536a;font-size:13px;font-weight:800;box-shadow:0 6px 14px #466b7340;font-family:system-ui,sans-serif;cursor:pointer';
  tipTxt = document.createElement('span'); tipTxt.textContent = '';
  tipBar = document.createElement('div');
  tipBar.style.cssText = 'width:60px;height:8px;background:#e3e8ee;border-radius:4px;overflow:hidden;display:none';
  const fill = document.createElement('div');
  fill.style.cssText = 'height:100%;width:0;background:#79d887'; fill.id = 'interactBarFill';
  tipBar.appendChild(fill);
  tip.appendChild(tipTxt); tip.appendChild(tipBar);
  tip.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation();
    if (!cur) return;
    if (cur.def.mode === 'hold') { tipHold = true; return; } // 交互冲刺R5：触屏长按采集
    if (cur.def.mode === 'press' || cur.def.mode === 'click' || cur.def.mode === 'menu' || cur.def.mode === 'target') tryInteract(cur);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => tip.addEventListener(ev, () => { tipHold = false; }));
  document.body.appendChild(tip);
}
function showTip(e, txt) {
  if (!tip) return;
  tipTxt.textContent = txt;
  tip.style.display = 'flex';
  tipBar.style.display = e.def.mode === 'hold' ? 'block' : 'none';
}
function hideTip() { if (tip) tip.style.display = 'none'; if (cur) { cur.state.inRange = false; } cur = null; inRangeId = null; holdT = 0; tipHold = false; hideRing(); }

// ---------- 交互触发 ----------
export function tryInteract(e) {
  if (!e || busy) return;
  triggered = true;
  for (const comp of e.def.components || []) runComponent(e, comp);
}
function runComponent(e, comp) {
  const cfg = (e.def.cfg) || {};
  if (comp === 'shop') { C.openShop(e.def.name, cfg.goods); e.state.open = true; } // 商店是既有侧面板，可随时关——不置 busy（面板关闭路径不经过 closeModal，置了就永久卡死交互）
  else if (comp === 'npc') { openDialog(e.def.icon + ' ' + e.def.name, cfg.lines || ['……']); busy = true; e.state.open = true; }
  else if (comp === 'storage') { openStorage(e, cfg); busy = true; e.state.open = true; }
  else if (comp === 'crafting') { openCrafting(e, cfg); busy = true; e.state.open = true; }
  else if (comp === 'teleporter') {
    const d = cfg.dest || [0, 5.4];
    C.setPlayer(d[0], d[1]);
    if (C.toast) C.toast('传送门把你送到了目的地');
  } else if (comp === 'door') {
    if (!C.toggleDoor(e.x, e.z) && C.toast) C.toast('附近没有墙，先砌一面墙再装门');
  } else if (comp === 'resource') {
    if (cfg.yield && cfg.yield !== 'none') { C.giveItem(cfg.yield); if (C.toast) C.toast('采集到了' + (cfg.yieldName || cfg.yield || '')); }
  }
}
function closeModal() { busy = false; const m = document.getElementById('interactModal'); if (m) m.remove(); }
function openDialog(title, lines) {
  closeModal();
  const m = document.createElement('div'); m.id = 'interactModal';
  m.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:70;min-width:240px;max-width:80vw;padding:14px;border:2px solid #fff;border-radius:14px;background:#fffdf0f2;color:#40536a;font-size:13px;box-shadow:0 10px 30px #466b7360;font-family:system-ui,sans-serif';
  m.innerHTML = `<div style="font-weight:800;margin-bottom:8px">${title}</div>` +
    lines.map(l => `<div style="margin:4px 0">${l}</div>`).join('') +
    '<button style="margin-top:8px;padding:5px 12px;border-radius:9px;border:1px solid #cbd5dd;font-weight:800;cursor:pointer">关闭</button>';
  m.querySelector('button').onclick = closeModal;
  document.body.appendChild(m);
}
function openStorage(e, cfg) {
  closeModal();
  const items = (e.state.items = e.state.items || (cfg.items || []).slice());
  const m = document.createElement('div'); m.id = 'interactModal';
  m.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:70;min-width:240px;max-width:80vw;padding:14px;border:2px solid #fff;border-radius:14px;background:#fffdf0f2;color:#40536a;font-size:13px;box-shadow:0 10px 30px #466b7360;font-family:system-ui,sans-serif';
  const render = () => {
    m.innerHTML = `<div style="font-weight:800;margin-bottom:8px">${e.def.icon} ${e.def.name}</div>` +
      (items.length ? items.map((k, i) => `<div style="margin:4px 0">${k} <button data-tk="${i}" style="padding:3px 8px;border-radius:8px;border:1px solid #cbd5dd;cursor:pointer">取出</button></div>`).join('') : '<div style="color:#8a97a8">空空如也</div>') +
      '<button style="margin-top:8px;padding:5px 12px;border-radius:9px;border:1px solid #cbd5dd;font-weight:800;cursor:pointer">关闭</button>';
    m.querySelectorAll('[data-tk]').forEach(b => b.onclick = () => {
      const k = items.splice(Number(b.dataset.tk), 1)[0];
      C.giveItem(k); render();
    });
    m.querySelector('button').onclick = closeModal;
  };
  render();
  document.body.appendChild(m);
}
function openCrafting(e, cfg) {
  closeModal();
  const recipes = cfg.recipes || [{ out: 'house', name: '小屋' }, { out: 'torch', name: '火把' }];
  const m = document.createElement('div'); m.id = 'interactModal';
  m.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:70;min-width:240px;max-width:80vw;padding:14px;border:2px solid #fff;border-radius:14px;background:#fffdf0f2;color:#40536a;font-size:13px;box-shadow:0 10px 30px #466b7360;font-family:system-ui,sans-serif';
  m.innerHTML = `<div style="font-weight:800;margin-bottom:8px">${e.def.icon} ${e.def.name}</div>` +
    recipes.map((r, i) => `<div style="margin:4px 0">${r.name || r.out} <button data-cr="${i}" style="padding:3px 8px;border-radius:8px;border:1px solid #cbd5dd;cursor:pointer">制作</button></div>`).join('') +
    '<button style="margin-top:8px;padding:5px 12px;border-radius:9px;border:1px solid #cbd5dd;font-weight:800;cursor:pointer">关闭</button>';
  m.querySelectorAll('[data-cr]').forEach(b => b.onclick = () => {
    const r = recipes[Number(b.dataset.cr)];
    C.giveItem(r.out); closeModal();
  });
  m.querySelector('button').onclick = closeModal;
  document.body.appendChild(m);
}

// ---------- 每帧巡检（10Hz，只查空间哈希近邻，不遍历全场景） ----------
export function tick() {
  if (!C || busy) return;
  const [px, pz] = C.playerPos();
  const near = hash.query(px, pz);
  const t = pickTarget(near, px, pz);
  if (!t) { if (cur) hideTip(); losOk = true; hideRing(); return; }
  const e = t.entry;
  if (cur !== e) { // 换目标：出范围事件
    if (cur) { cur.state.inRange = false; }
    cur = e; e.state.inRange = true; triggered = false; holdT = 0; losT = 0; losOk = true; // 新目标先放行（los 物标本帧立即复检；los=false 物体不被上一目标的遮挡残留误挡）
  }
  // 视线遮挡：射线从玩家胸口到交互点，被墙挡住则不可交互（每0.5s复检一次）
  losT -= 0.1;
  if (e.def.los && losT <= 0) {
    losT = 0.5;
    losOk = C.checkLos(px, pz, e.box ? boxNearestPoint(e.box, px, pz) : { x: e.x, z: e.z });
  }
  if (!losOk) { if (tip) tip.style.display = 'none'; hideRing(); return; } // 只藏提示，不清 cur（hideTip 会置空导致每 100ms 状态抖动）
  if (tipHold && e.def.mode === 'hold') { // 交互冲刺R5：触屏长按推进蓄力（tick 间隔 0.1s）
    holdT += 0.1;
    const need = (e.def.cfg && e.def.cfg.holdTime) || 1.5;
    const fill = document.getElementById('interactBarFill');
    if (fill) fill.style.width = Math.min(100, holdT / need * 100) + '%';
    if (holdT >= need) { holdT = 0; if (fill) fill.style.width = '0'; tipHold = false; tryInteract(e); }
  }
  const label = e.def.icon + ' ' + e.def.name;
  if (e.def.mode === 'proximity') {
    showTip(e, label);
    if (!triggered) { triggered = true; tryInteract(e); }
  } else if (e.def.mode === 'auto') {
    showTip(e, label);
    const now = Date.now();
    if (!e.state.lastAuto || now - e.state.lastAuto > 2000) { e.state.lastAuto = now; tryInteract(e); }
  } else if (e.def.mode === 'press') {
    showTip(e, (TOUCH ? '点击 ' : '[E] 交互 ') + label);
  } else if (e.def.mode === 'click') {
    showTip(e, '点击 ' + label);
  } else if (e.def.mode === 'hold') {
    showTip(e, '长按采集 ' + label);
  } else if (e.def.mode === 'target') {
    showTip(e, '点击选中 ' + label);
  } else if (e.def.mode === 'menu') {
    showTip(e, (TOUCH ? '点开 ' : '[E] 菜单 ') + label);
  }
  showRing(e, performance.now() / 1000); // 交互冲刺R3：目标脚底光圈脉冲
}
// 按键/长按推进（主循环调用 dt 秒）
export function keyTick(dt, eDown) {
  if (!cur || busy) return;
  const canAct = !cur.def.los || losOk; // 视线被挡时不只藏提示，触发也要挡（隔墙按E/长按采集此前可穿透）
  if (cur.def.mode === 'press' || cur.def.mode === 'menu') {
    if (eDown && !cur.state.eLatch && canAct) { cur.state.eLatch = true; tryInteract(cur); }
    if (!eDown) cur.state.eLatch = false;
  } else if (cur.def.mode === 'hold') {
    if (eDown && canAct) {
      holdT += dt;
      const need = (cur.def.cfg && cur.def.cfg.holdTime) || 1.5;
      const fill = document.getElementById('interactBarFill');
      if (fill) fill.style.width = Math.min(100, holdT / need * 100) + '%';
      if (holdT >= need) { holdT = 0; if (fill) fill.style.width = '0'; tryInteract(cur); }
    } else { holdT = 0; const fill = document.getElementById('interactBarFill'); if (fill) fill.style.width = '0'; }
  }
}
// 点击交互：点在注册物体上时触发（返回 true 表示已消费这次点击）
export function clickPick(mesh) {
  let n = mesh;
  while (n && !(n.userData && n.userData.interact)) n = n.parent;
  if (!n) return false;
  const e = n.userData.interact;
  if (e.def.mode !== 'click' && e.def.mode !== 'target') return false;
  if (busy) return true;
  tryInteract(e);
  return true;
}

// ---------- 管理员编辑器：改类型/距离/方式/组件配置，保存即生效并持久化 ----------
export function openEditor(onPick) {
  if (!C || !C.isAdmin()) { if (C && C.toast) C.toast('需要管理员权限'); return; }
  pickMode = true; pickCb = onPick;
  if (C.toast) C.toast('点击一个物体进行编辑（再按 Esc 取消）');
}
export function editorPick(mesh) { // 主点击Handler在编辑模式下回调
  if (!pickMode) return false;
  let n = mesh; while (n && !(n.userData && n.userData.dynamic)) n = n.parent;
  if (!n) { if (C.toast) C.toast('请点一个摆放出来的物体'); return true; }
  pickMode = false;
  if (pickCb) pickCb(n);
  return true;
}
export function editObject(mesh) {
  if (!C) return;
  const wx = mesh.position.x, wz = mesh.position.z;
  const key = mesh.userData.kind + '|' + (+wx).toFixed(2) + '|' + (+wz).toFixed(2);
  const ovr = overrides[key] || {};
  closeModal();
  const m = document.createElement('div'); m.id = 'interactModal';
  m.style.cssText = 'position:fixed;right:12px;top:64px;z-index:70;width:250px;padding:12px;border:2px solid #fff;border-radius:14px;background:#fffdf0f2;color:#40536a;font-size:12px;box-shadow:0 10px 30px #466b7360;font-family:system-ui,sans-serif';
  m.innerHTML = `<div style="font-weight:800;margin-bottom:6px">🧩 物体编辑：${mesh.userData.kind}</div>
    <div style="margin:4px 0">类型 <select id="ieType">${DEFAULT_DEFS.map(d => `<option value="${d.id}" ${ovr.type === d.id ? 'selected' : ''}>${d.name}</option>`).join('')}<option value="" ${!ovr.type ? 'selected' : ''}>（无定义）</option></select></div>
    <div style="margin:4px 0">距离 <input id="ieDist" type="number" step="0.5" min="0.5" value="${ovr.distance != null ? ovr.distance : (DEFAULT_DEFS.find(d => d.id === (ovr.type || 'shop')) || {}).distance || 3}" style="width:60px"> 米</div>
    <div style="margin:4px 0">方式 <select id="ieMode">${DEF_MODES.map(md => `<option value="${md.id}" ${(ovr.mode || (DEFAULT_DEFS.find(d => d.id === (ovr.type || 'shop')) || {}).mode) === md.id ? 'selected' : ''}>${md.name}</option>`).join('')}</select></div>
    <div style="margin:4px 0">NPC台词 <input id="ieLines" placeholder="你好，旅行者" value="${((ovr.cfg && ovr.cfg.lines) || []).join('/')}"></div>
    <div style="margin:4px 0">采集产物 <input id="ieYield" placeholder="tree" value="${(ovr.cfg && ovr.cfg.yield) || ''}"></div>
    <div style="margin:4px 0"><button id="ieDest" style="padding:3px 8px;border-radius:8px;border:1px solid #cbd5dd;cursor:pointer">传送目标：点此设置</button></div>
    <div style="margin-top:8px"><button id="ieSave" style="padding:4px 10px;border-radius:9px;border:1px solid #cbd5dd;font-weight:800;cursor:pointer">保存</button>
    <button id="ieDel" style="padding:4px 10px;border-radius:9px;border:1px solid #cbd5dd;cursor:pointer">删除定义</button>
    <button id="ieX" style="padding:4px 10px;border-radius:9px;border:1px solid #cbd5dd;cursor:pointer">✕</button></div>`;
  document.body.appendChild(m);
  // 换类型时，距离/方式跟着切到该类型的默认值（否则商店会被存成"靠近自动"之类）
  m.querySelector('#ieType').addEventListener('change', () => {
    const t = DEFAULT_DEFS.find(d => d.id === m.querySelector('#ieType').value);
    if (t) { m.querySelector('#ieDist').value = t.distance; m.querySelector('#ieMode').value = t.mode; }
  });
  m.querySelector('#ieDest').onclick = () => {
    m.style.display = 'none';
    C.pickGround((gx, gz) => {
      ovr.cfg = ovr.cfg || {}; ovr.cfg.dest = [gx, gz];
      m.style.display = 'block';
      m.querySelector('#ieDest').textContent = `传送目标：(${gx.toFixed(1)},${gz.toFixed(1)})`;
    });
  };
  m.querySelector('#ieSave').onclick = () => {
    const type = m.querySelector('#ieType').value;
    if (!type) { delete overrides[key]; } else {
      overrides[key] = {
        type,
        distance: Number(m.querySelector('#ieDist').value) || undefined,
        mode: m.querySelector('#ieMode').value || undefined,
        cfg: {
          lines: m.querySelector('#ieLines').value.split('/').filter(Boolean),
          yield: m.querySelector('#ieYield').value || undefined,
          dest: ovr.cfg && ovr.cfg.dest,
        },
      };
    }
    saveOverrides();
    unregister(mesh);
    if (type) register(mesh, type, wx, wz, { key });
    closeModal();
    if (C.toast) C.toast(type ? '物体定义已保存并生效' : '已清除物体定义');
  };
  m.querySelector('#ieDel').onclick = () => { delete overrides[key]; saveOverrides(); unregister(mesh); closeModal(); if (C.toast) C.toast('已清除物体定义'); };
  m.querySelector('#ieX').onclick = closeModal;
}

export function initInteract(ctx) {
  if (!ctx || !ctx.THREE || !ctx.scene) return;
  C = ctx;
  hash = new SpatialHash(4);
  loadOverrides();
  buildTip();
  addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape' && pickMode) { pickMode = false; if (pickCb) pickCb(null); }
    // 交互冲刺R4：ESC 统一关闭交互弹窗（对话/仓库/工作台/菜单/编辑器）
    else if (e.key === 'Escape' && busy && document.getElementById('interactModal')) closeModal();
    if ((e.key === 'e' || e.key === 'E') && cur && !busy) keyTick(0, true);
  });
  // 交互冲刺R4：点弹窗外空白处关闭（选点模式除外——点地面是选传送目标）
  addEventListener('pointerdown', e => {
    if (!busy || pickMode) return;
    const m = document.getElementById('interactModal');
    if (m && !m.contains(e.target)) closeModal();
  });
  addEventListener('keyup', e => { if (e.key === 'e' || e.key === 'E') keyTick(0, false); });
  setInterval(tick, 100);
}
export function isBusy() { return busy; }
