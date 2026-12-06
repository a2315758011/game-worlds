// dlc/settings-center.js — 游戏设置中心
// 参考和平精英的设置交互：分类页签 + 每项设置真实生效 + 自定义 HUD 布局编辑器入口。
// 第一期接入（全部真实生效）：界面布局（HUD编辑器/方案/导入导出）、摇杆（大小/透明度）、
// 画面（阴影/特效减量）、灵敏度（镜头）。音效、通知等后续按游戏变量扩充。

import { HUDLayout } from './hud-layout.js';

const SET_KEY = 'gw3d_settings_v1';
function loadSet() { try { return JSON.parse(localStorage.getItem(SET_KEY)) || {}; } catch (e) { return {}; } }
function saveSet(s) { try { localStorage.setItem(SET_KEY, JSON.stringify(s)); } catch (e) {} }
let settings = Object.assign({ camSens: 1, joyScale: 1, joyOpacity: 1, shadows: true, fxLite: false, gfxTier: 'auto', moveSpeed: 1 }, loadSet());

function applyCamSens() { if (window.__gw3d_camSens) window.__gw3d_camSens.v = settings.camSens; }
// 玩法优化0036：可调移动速度——实时作用于主画面移动循环
function applyMove() { if (window.__gw3d_moveSpeed) window.__gw3d_moveSpeed.v = settings.moveSpeed; }
function applyJoy() {
  const joy = document.getElementById('joy');
  if (!joy) return;
  joy.style.opacity = settings.joyOpacity;
  // 摇杆大小并入布局系统统一合成，避免直接改 transform 抹掉布局编辑里拖出来的偏移
  if (window.HUDLayout && HUDLayout.setScale) HUDLayout.setScale('joy', settings.joyScale);
  else joy.style.transform = `scale(${settings.joyScale})`;
}
function applyShadows() {
  const r = window.__gw3d_renderer;
  if (r) { r.shadowMap.enabled = !!settings.shadows; const sc = window.__gw3d_scene; if (sc) sc.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); }); }
}
function applyFx() { if (window.__gw3d_setFxLite) window.__gw3d_setFxLite(!!settings.fxLite); }
// 画质档位：auto=按设备自动（移动端封顶中档），手动档直接应用；应用后同步阴影/特效开关保持一致
function applyGfx() {
  const apply = window.__gw3d_applyGfx;
  if (!apply) return null;
  const t = settings.gfxTier === 'auto'
    ? (window.__gw3d_detectTier ? window.__gw3d_detectTier() : 'medium')
    : settings.gfxTier;
  const tier = apply(t);
  if (tier) {
    settings.shadows = tier.shadowEnabled;               // 档位决定阴影默认开/关，用户之后仍可单独改
    if (settings.gfxTier === 'low') settings.fxLite = true; // 低档=省电优先，联动特效减量
    saveSet(settings);
    applyFx(); // 低档联动改了 fxLite 必须立即应用（原先只落盘不应用，重启才生效，与「改档实时生效」不符）
  }
  return tier;
}
function applyAll() { applyGfx(); applyCamSens(); applyJoy(); applyShadows(); applyFx(); applyMove(); }

// ---------- 注册现有 HUD 元素 ----------
const BUILTIN = [
  ['chip', '血条信息'], ['hotbar', '物品栏'], ['skills', '技能区'], ['joy', '虚拟摇杆'],
  ['bagBtn', '背包按钮'], ['helpBtn', '帮助按钮'], ['chatBtn', '聊天按钮'], ['voiceBtn', '语音按钮'],
  ['netDot', '联机状态点'], ['pttBtn', '对讲按钮'], ['mobilepad', '移动按键组'],
];
function registerBuiltins() {
  BUILTIN.forEach(([id, name]) => { const el = document.getElementById(id); if (el) HUDLayout.register(id, el, { name }); });
  // 动态创建的建造/怪物按钮
  setTimeout(() => { ['bdBtn', 'mbBtn'].forEach(id => { const el = document.getElementById(id); if (el) HUDLayout.register(id, el, { name: id === 'bdBtn' ? '建造按钮' : '怪物按钮' }); }); }, 3000);
}

// ---------- 设置面板 ----------
let panel = null;
function buildPanel() {
  if (panel) return panel;
  panel = document.createElement('div');
  panel.id = 'settingsCenter';
  panel.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:94000;width:min(92vw,560px);max-height:84vh;display:none;flex-direction:column;background:#fffdf0;border:2px solid #fff;border-radius:18px;box-shadow:0 14px 40px #0004;font-family:system-ui;color:#40536a;overflow:hidden';
  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #e8e2d0">
      <b style="font-size:15px">⚙️ 设置中心</b>
      <button data-act="close" type="button" style="border:0;background:#eee6d4;border-radius:10px;padding:5px 12px;font-weight:800;cursor:pointer">✕</button>
    </div>
    <div style="display:flex;gap:4px;padding:8px 10px 0;flex-wrap:wrap" id="setTabs"></div>
    <div id="setBody" style="padding:12px 14px;overflow-y:auto;-webkit-overflow-scrolling:touch;font-size:13px;line-height:1.8"></div>`;
  document.body.appendChild(panel);
  panel.addEventListener('click', (e) => {
    if (e.target.dataset.act === 'close') closePanel();
    const t = e.target.closest('[data-tab]'); if (t) renderTab(t.dataset.tab);
    const act = e.target.dataset.act;
    if (act === 'edit') { closePanel(); HUDLayout.enterEditor(); }
    else if (act === 'resetAll') { if (confirm('恢复全部方案的默认布局？')) { HUDLayout.resetAll(); renderTab(curTab); } }
  });
  return panel;
}
const TABS = [
  ['layout', '🎛 界面布局'], ['ctrl', '🏃 操作'], ['joy', '🕹 摇杆'], ['gfx', '🖼 画面'], ['sens', '🎯 灵敏度'], ['help', '❓ 帮助'],
];
let curTab = 'layout';
function renderTab(tab) {
  curTab = tab;
  const tabs = panel.querySelector('#setTabs');
  tabs.innerHTML = TABS.map(([id, label]) => `<button data-tab="${id}" type="button" style="border:0;border-radius:10px;padding:6px 12px;font-weight:800;cursor:pointer;font-size:12px;background:${id === tab ? '#79d887' : '#efe8d6'};color:${id === tab ? '#fff' : '#5a6b7a'}">${label}</button>`).join('');
  const body = panel.querySelector('#setBody');
  if (tab === 'layout') {
    const list = HUDLayout.list();
    body.innerHTML = `
      <p style="margin:4px 0 10px;color:#7a8a96">游戏里的按钮、摇杆、物品栏全部可以自由调整：位置、大小、透明度、显隐、锁定。改完实时生效，重启不丢。</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button data-act="edit" type="button" style="padding:9px 18px;border:0;border-radius:12px;background:#ff9d5c;color:#fff;font-weight:900;font-size:14px;cursor:pointer">进入布局编辑</button>
        <button data-act="resetAll" type="button" style="padding:9px 14px;border:1px solid #e0b7a8;border-radius:12px;background:#ffefe8;color:#a05a3a;font-weight:800;cursor:pointer">恢复全部默认</button>
      </div>
      <p style="margin:12px 0 4px;font-weight:800">已接入布局系统的元素（${list.length}）</p>
      <div style="color:#8aa0ae;font-size:12px">${list.map(x => x.name).join(' · ')}</div>
      <p style="margin:10px 0 0;color:#8aa0ae;font-size:12px">以后新增的功能按钮只要注册一次，就自动拥有全部布局能力。</p>`;
  } else if (tab === 'ctrl') {
    body.innerHTML = `
      <p style="margin:4px 0 6px;font-weight:800">移动</p>
      <label style="display:block;margin:6px 0">移动速度 <input id="setMoveSpeed" type="range" min="0.7" max="1.3" step="0.05" value="${settings.moveSpeed}"> <b id="moveSpeedVal">${settings.moveSpeed}x</b></label>
      <p style="color:#8aa0ae;font-size:12px;margin:2px 0 10px">电脑按住 Shift 疾跑（消耗耐力，松开恢复）；手机摇杆推满即全速。</p>
      <p style="margin:4px 0 6px;font-weight:800">跳跃</p>
      <p style="color:#8aa0ae;font-size:12px;margin:2px 0">空格起跳。空中提前一点点按空格，落地瞬间也会自动起跳（输入缓冲，操作更跟手）。</p>`;
    body.querySelector('#setMoveSpeed').oninput = (e) => { settings.moveSpeed = +e.target.value; body.querySelector('#moveSpeedVal').textContent = settings.moveSpeed + 'x'; saveSet(settings); applyMove(); };
  } else if (tab === 'joy') {
    body.innerHTML = `
      <label style="display:block;margin:6px 0">摇杆大小 <input id="setJoyScale" type="range" min="0.6" max="1.8" step="0.1" value="${settings.joyScale}"> <b id="joyScaleVal">${settings.joyScale}x</b></label>
      <label style="display:block;margin:6px 0">摇杆透明度 <input id="setJoyOpacity" type="range" min="0.2" max="1" step="0.1" value="${settings.joyOpacity}"> <b id="joyOpacityVal">${settings.joyOpacity}</b></label>
      <p style="color:#8aa0ae;font-size:12px">摇杆位置也可以在「界面布局」里自由拖动。</p>`;
    body.querySelector('#setJoyScale').oninput = (e) => { settings.joyScale = +e.target.value; body.querySelector('#joyScaleVal').textContent = settings.joyScale + 'x'; saveSet(settings); applyJoy(); };
    body.querySelector('#setJoyOpacity').oninput = (e) => { settings.joyOpacity = +e.target.value; body.querySelector('#joyOpacityVal').textContent = settings.joyOpacity; saveSet(settings); applyJoy(); };
  } else if (tab === 'gfx') {
    const tiers = (window.__gw3d_GFX_TIERS) || { low:{label:'低'}, medium:{label:'中'}, high:{label:'高'}, ultra:{label:'极高'} };
    const order = ['auto','low','medium','high','ultra'];
    const names = { auto:'自动', low:'低', medium:'中', high:'高', ultra:'极高' };
    const detected = window.__gw3d_detectTier ? window.__gw3d_detectTier() : 'medium';
    body.innerHTML = `
      <p style="margin:4px 0 6px;font-weight:800">画质档位</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap" id="tierBtns">
        ${order.map(k => `<button data-tier="${k}" type="button" style="border:0;border-radius:10px;padding:7px 14px;font-weight:800;cursor:pointer;font-size:13px;background:${settings.gfxTier === k ? '#79d887' : '#efe8d6'};color:${settings.gfxTier === k ? '#fff' : '#5a6b7a'}">${names[k]}${k === 'auto' ? `（当前${tiers[detected] ? tiers[detected].label : detected}）` : ''}</button>`).join('')}
      </div>
      <p style="color:#8aa0ae;font-size:12px;margin:6px 0 10px">自动=按设备性能选择（手机最高中档）。改档实时生效，重启不丢。</p>
      <label style="display:block;margin:6px 0"><input id="setShadow" type="checkbox" ${settings.shadows ? 'checked' : ''}> 阴影（关掉更流畅，低配手机建议关）</label>
      <label style="display:block;margin:6px 0"><input id="setFx" type="checkbox" ${settings.fxLite ? 'checked' : ''}> 特效减量（减少震屏和粒子，省电）</label>`;
    body.querySelector('#tierBtns').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tier]'); if (!b) return;
      settings.gfxTier = b.dataset.tier; saveSet(settings);
      applyGfx(); renderTab('gfx');
    });
    body.querySelector('#setShadow').onchange = (e) => { settings.shadows = e.target.checked; saveSet(settings); applyShadows(); };
    body.querySelector('#setFx').onchange = (e) => { settings.fxLite = e.target.checked; saveSet(settings); applyFx(); };
  } else if (tab === 'sens') {
    body.innerHTML = `
      <label style="display:block;margin:6px 0">镜头灵敏度 <input id="setSens" type="range" min="0.4" max="2" step="0.1" value="${settings.camSens}"> <b id="sensVal">${settings.camSens}x</b></label>
      <p style="color:#8aa0ae;font-size:12px">按武器/按视角的独立灵敏度等战斗数值接入后开放。</p>`;
    body.querySelector('#setSens').oninput = (e) => { settings.camSens = +e.target.value; body.querySelector('#sensVal').textContent = settings.camSens + 'x'; saveSet(settings); applyCamSens(); };
    // 玩法优化0056：镜头距离档位；0076：一键复位
    const touch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
    const dist = window.__gw3d_setCamDist ? `
      <p style="margin:10px 0 6px;font-weight:800">镜头距离</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap" id="distBtns">
        ${[['近', touch ? 4 : 14], ['中', touch ? 5.5 : 25], ['远', touch ? 7.5 : 38]].map(([n, d]) => `<button data-dist="${d}" type="button" style="border:0;border-radius:10px;padding:7px 16px;font-weight:800;cursor:pointer;font-size:13px;background:#efe8d6;color:#5a6b7a">${n}</button>`).join('')}
      </div>
      <button id="camResetBtn" type="button" style="margin-top:10px;border:1px solid #e0b7a8;border-radius:12px;padding:8px 16px;background:#ffefe8;color:#a05a3a;font-weight:800;cursor:pointer">镜头一键复位</button>` : '';
    body.insertAdjacentHTML('beforeend', dist);
    body.querySelector('#distBtns')?.addEventListener('click', (e) => { const b = e.target.closest('[data-dist]'); if (b) window.__gw3d_setCamDist(+b.dataset.dist); });
    body.querySelector('#camResetBtn')?.addEventListener('click', () => window.__gw3d_camReset && window.__gw3d_camReset());
  } else if (tab === 'help') {
    // 原「?」面板的操作与说明都收进设置：点这个页签直接打开帮助面板
    closePanel();
    const box = document.getElementById('helpBox');
    if (box) box.classList.add('open');
    return;
  }
}
function openPanel() { buildPanel(); panel.style.display = 'flex'; const hb = document.getElementById('helpBox'); if (hb) hb.classList.remove('open'); renderTab(curTab); }
function closePanel() { if (panel) panel.style.display = 'none'; }

// ---------- 入口按钮 ----------
function addEntryButton() {
  if (document.getElementById('settingsBtn')) return;
  const b = document.createElement('button');
  b.id = 'settingsBtn';
  b.textContent = '⚙️';
  b.title = '设置中心';
  b.style.cssText = 'position:fixed;right:16px;top:16px;z-index:3;width:38px;height:38px;border-radius:14px;border:2px solid #fff;background:#e8f5e0;color:#5a8a4a;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 0 #8ab87a;font-family:system-ui';
  b.addEventListener('click', openPanel);
  document.body.appendChild(b);
  HUDLayout.register('settingsBtn', b, { name: '设置按钮' });
  mergeHelpEntry();
}
// 问号按钮与设置重复，收进设置中心：隐藏「?」按钮，帮助改从设置页签进；
// 只改文字节点，不动元素，避免破坏游戏已绑好的管理工具等按钮
function mergeHelpEntry() {
  const hb = document.getElementById('helpBtn');
  if (hb) hb.style.display = 'none';
  const box = document.getElementById('helpBox');
  if (!box) return;
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(n => { if (n.nodeValue && n.nodeValue.includes('「?」')) n.nodeValue = n.nodeValue.replace(/「\?」/g, '「⚙️ 设置-帮助」'); });
}

function init() {
  registerBuiltins();
  addEntryButton();
  applyAll();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
