// dlc/asset-hub.js — 素材仓库通用接入组件（样板间：游戏2，其他游戏世界照抄接入）
// 用法：import { initAssetHub } from '<本文件路径>';
//   initAssetHub({ THREE, toast, onPick, getOwnedIds })
//   屏幕右侧出现「素材库」拉手 → 首次输对秘钥开通 → 拉出抽屉，缩略图浏览中央仓库全部模型，
//   点模型交给 onPick(item)（游戏自己决定进背包还是直接摆放），已入包的显示 ✓。
// 数据源：game-assets 中央仓库（GitHub raw 主路 + jsDelivr 兜底）
//   秘钥表 hub/access.json · 编号库 packs/registry.json
// 缩略图：按需加载可见卡片，离屏渲染 112px 快照，快照存本机 Cache Storage，二次进馆零下载。
// 缩略图与模型字节走 hub/gw-cache.js 共享缓存层（素材博物馆页与各游戏同一份，看过/下过处处复用）。

const HUB_BASE = 'https://raw.githubusercontent.com/a2315758011/game-assets/main';
const HUB_FALLBACK = 'https://cdn.jsdelivr.net/gh/a2315758011/game-assets@main';
const LS_KEY = 'gw3d_hub_key';
const THUMB_STORE = 'gw3d-hub-thumbs';
const PAGE = 60; // 抽屉每次追加的卡片数，滚动到底自动补

let hubDeps = null; // { THREE, toast, onPick, getOwnedIds }
let built = false;
let regItems = null; // 中央仓库 GLB 清单（内存缓存本次会话）
let ownedIds = new Set();
let shown = 0; // 当前已渲染卡片数
let filterText = '';
let hubTab = 'all'; // all | hist | fav
let io = null; // IntersectionObserver：进屏才渲染缩略图

// ---------- 历史 / 收藏（本机 localStorage） ----------
const LS_HIST = 'gw3d_hub_hist';
const LS_FAV = 'gw3d_hub_favs';
const HIST_MAX = 60;
function lsIds(key) { try { const a = JSON.parse(localStorage.getItem(key)); return Array.isArray(a) ? a.map(String) : []; } catch (e) { return []; } }
function saveIds(key, arr) { try { localStorage.setItem(key, JSON.stringify(arr)); } catch (e) {} }
function addHistory(id) {
  const arr = lsIds(LS_HIST).filter(x => x !== id);
  arr.unshift(id);
  saveIds(LS_HIST, arr.slice(0, HIST_MAX));
}
function toggleFav(id) {
  const arr = lsIds(LS_FAV);
  const i = arr.indexOf(id);
  if (i >= 0) arr.splice(i, 1); else arr.unshift(id);
  saveIds(LS_FAV, arr);
  return i < 0;
}
function itemsByIds(ids) {
  if (!regItems) return [];
  const map = new Map(regItems.map(it => [String(it.asset_id), it]));
  return ids.map(id => map.get(id)).filter(Boolean);
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function fetchHub(path) {
  try { const r = await fetch(HUB_BASE + '/' + path); if (r.ok) return r; } catch (e) {}
  const r2 = await fetch(HUB_FALLBACK + '/' + path);
  if (!r2.ok) throw new Error('中央仓库连接失败');
  return r2;
}
function hubPath(it) { return it.pack_dir ? 'packs/' + it.pack_dir + '/' + it.file : it.file; }

async function loadRegistry() {
  if (regItems) return regItems;
  const r = await fetchHub('packs/registry.json');
  const d = await r.json();
  const items = (d && d.items || []).filter(it => /\.glb$/i.test(it.file || ''));
  if (!items.length) throw new Error('编号库为空');
  regItems = items;
  return items;
}

// ---------- 秘钥 ----------
async function loadKeys() {
  const r = await fetchHub('hub/access.json');
  const d = await r.json();
  return Array.isArray(d.keys) ? d.keys.map(String) : [];
}
function isUnlocked() { try { return !!localStorage.getItem(LS_KEY); } catch (e) { return false; } }

// ---------- 共享缓存层（hub/gw-cache.js，素材博物馆页与各游戏同一份） ----------
let gwCacheP = null;
export function loadGwCache() {
  if (gwCacheP) return gwCacheP;
  gwCacheP = fetchHub('hub/gw-cache.js')
    .then(r => r.text())
    .then(t => import(URL.createObjectURL(new Blob([t], { type: 'text/javascript' }))))
    .then(m => m.gwCache || null)
    .catch(() => null);
  return gwCacheP;
}

// ---------- 缩略图引擎（离屏渲染 + 本机快照缓存） ----------
let engine = null, loaderP = null;
function getEngine() {
  if (engine) return engine;
  const { THREE } = hubDeps;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(112, 112);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x668899, 1.15));
  const dir = new THREE.DirectionalLight(0xffffff, .9); dir.position.set(2, 3, 4); scene.add(dir);
  const camera = new THREE.PerspectiveCamera(38, 1, .01, 2000);
  engine = { renderer, scene, camera };
  return engine;
}
function getLoader() {
  if (!loaderP) loaderP = import('./tower-defense/GLTFLoader.js').then(m => new m.GLTFLoader());
  return loaderP;
}
const thumbCache = new Map(); // url -> dataURL（内存，本次会话）
async function cacheGet(url) {
  if (thumbCache.has(url)) return thumbCache.get(url);
  try {
    const cache = await loadGwCache();
    if (cache) {
      const t = await cache.getThumb(url);
      if (t) { thumbCache.set(url, t); return t; }
      return null;
    }
  } catch (e) {}
  try {
    const c = await caches.open(THUMB_STORE);
    const hit = await c.match(url);
    if (hit) { const t = await hit.text(); if (t.startsWith('data:')) { thumbCache.set(url, t); return t; } }
  } catch (e) {}
  return null;
}
async function cachePut(url, dataUrl) {
  thumbCache.set(url, dataUrl);
  try {
    const cache = await loadGwCache();
    if (cache) { await cache.putThumb(url, dataUrl); return; }
  } catch (e) {}
  try { const c = await caches.open(THUMB_STORE); await c.put(url, new Response(dataUrl)); } catch (e) {}
}
function disposeTree(root) {
  root.traverse(n => {
    if (n.geometry) n.geometry.dispose();
    const m = n.material;
    if (m) (Array.isArray(m) ? m : [m]).forEach(x => { for (const k in x) if (x[k] && x[k].isTexture) x[k].dispose(); x.dispose(); });
  });
}
async function renderThumb(it) {
  const url = HUB_BASE + '/' + hubPath(it);
  const hit = await cacheGet(url);
  if (hit) return hit;
  let buf;
  try {
    const cache = await loadGwCache();
    if (cache) buf = await cache.fetchGLB(hubPath(it), { primary: HUB_BASE, fallback: HUB_FALLBACK });
  } catch (e) {}
  if (!buf) {
    try { buf = await (await fetchHub(hubPath(it))).arrayBuffer(); }
    catch (e) { buf = await (await fetch(HUB_FALLBACK + '/' + hubPath(it))).arrayBuffer(); }
  }
  const loader = await getLoader();
  const glb = await new Promise((ok, err) => { try { loader.parse(buf, '', ok, err); } catch (e) { err(e); } });
  const e = getEngine();
  const root = glb.scene;
  const box = new hubDeps.THREE.Box3().setFromObject(root);
  if (box.isEmpty()) throw new Error('空模型');
  const size = box.getSize(new hubDeps.THREE.Vector3());
  const center = box.getCenter(new hubDeps.THREE.Vector3());
  root.position.sub(center);
  e.scene.add(root);
  const maxD = Math.max(size.x, size.y, size.z) || 1;
  const dist = maxD / (2 * Math.tan(19 * Math.PI / 180)) * 1.12;
  e.camera.position.set(dist * .72, dist * .58, dist * .72);
  e.camera.lookAt(0, 0, 0);
  e.renderer.render(e.scene, e.camera);
  let dataUrl;
  try { dataUrl = e.renderer.domElement.toDataURL('image/webp', .82); } catch (err) { dataUrl = e.renderer.domElement.toDataURL(); }
  e.scene.remove(root);
  disposeTree(root);
  await cachePut(url, dataUrl);
  return dataUrl;
}

// 缩略图任务队列：同时最多 2 个，避免一次拉爆
const thumbQueue = new Map(); // it -> img 元素
let thumbActive = 0;
function requestThumb(it, img) {
  if (img.dataset.done) return;
  img.dataset.done = '1';
  thumbQueue.set(it, img);
  pumpThumb();
}
function pumpThumb() {
  while (thumbActive < 2 && thumbQueue.size) {
    const [it, img] = thumbQueue.entries().next().value;
    thumbQueue.delete(it);
    thumbActive++;
    renderThumb(it)
      .then(u => { if (img.isConnected) img.src = u; })
      .catch(() => { if (img.isConnected) { img.dataset.done = ''; img.textContent = '🖼'; } })
      .finally(() => { thumbActive--; pumpThumb(); });
  }
}

// ---------- 抽屉 UI ----------
function ensureDrawer() {
  if (built) return;
  built = true;
  const handle = document.createElement('button');
  handle.id = 'hubHandle';
  handle.type = 'button';
  handle.innerHTML = '🏛<span>素材库</span>';
  handle.style.cssText = 'position:fixed;right:0;top:46%;z-index:79;writing-mode:vertical-rl;letter-spacing:2px;padding:12px 6px;border:2px solid #fff;border-right:none;border-radius:12px 0 0 12px;background:#79d887;color:#fff;font-size:13px;font-weight:700;cursor:pointer;box-shadow:-4px 6px 14px #466b7340';
  document.body.appendChild(handle);

  const drawer = document.createElement('div');
  drawer.id = 'hubDrawer';
  drawer.style.cssText = 'position:fixed;right:0;top:0;bottom:0;z-index:80;width:min(82vw,340px);background:#fffdf0f5;backdrop-filter:blur(12px);border-left:2px solid #fff;box-shadow:-10px 0 26px #466b7340;transform:translateX(102%);transition:transform .22s ease;display:flex;flex-direction:column';
  drawer.innerHTML = '<div id="hubHead" style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #e3ecdf">'
    + '<b style="font-size:14px;color:#40536a">🏛 素材仓库</b>'
    + '<span id="hubCount" style="font-size:11px;color:#8aa0ae"></span>'
    + '<button id="hubClose" type="button" style="margin-left:auto;padding:2px 10px;border-radius:8px;border:1px solid #cbd5dd;background:#fff;cursor:pointer;font-size:13px;color:#40536a">×</button></div>'
    + '<div id="hubBody" style="flex:1;overflow:auto;padding:10px 12px"></div>';
  document.body.appendChild(drawer);

  let openNow = false;
  const open = () => { openNow = true; drawer.style.transform = 'translateX(0)'; renderHubBody(); };
  const close = () => { openNow = false; drawer.style.transform = 'translateX(102%)'; };
  handle.onclick = e => { e.stopPropagation(); openNow ? close() : open(); };
  drawer.querySelector('#hubClose').onclick = close;
  addEventListener('pointerdown', e => { if (!drawer.contains(e.target) && e.target !== handle && !handle.contains(e.target)) close(); });

  io = new IntersectionObserver(es => es.forEach(x => {
    if (x.isIntersecting) {
      const it = x.target.__hubItem, img = x.target.querySelector('img');
      if (it && img) requestThumb(it, img);
      io.unobserve(x.target);
    }
  }), { root: drawer.querySelector('#hubBody'), rootMargin: '160px' });
}

function renderHubBody() {
  const body = document.getElementById('hubBody');
  if (!body) return;
  if (!isUnlocked()) { renderUnlock(body); return; }
  renderGrid(body);
}

function renderUnlock(body) {
  body.innerHTML = '<div style="text-align:center;padding:36px 8px">'
    + '<div style="font-size:34px">🔐</div>'
    + '<div style="font-size:13px;font-weight:700;color:#40536a;margin:8px 0 4px">输入接入秘钥</div>'
    + '<div style="font-size:11px;color:#8aa0ae;margin-bottom:12px">秘钥由仓库管理员发放，输对一次本机长期有效</div>'
    + '<input id="hubKeyIn" type="text" maxlength="6" placeholder="输入6位秘钥" style="width:82%;padding:8px 10px;border-radius:8px;border:1px solid #cbd5dd;font-size:13px;text-align:center">'
    + '<div><button id="hubKeyGo" type="button" style="margin-top:10px;padding:7px 26px;border-radius:9px;border:1px solid #68c879;background:#79d887;color:#fff;font-weight:700;cursor:pointer;font-size:13px">开通</button></div></div>';
  const go = async () => {
    const v = body.querySelector('#hubKeyIn').value.trim();
    if (!v) return;
    try {
      const keys = await loadKeys();
      if (!keys.includes(v)) throw new Error('秘钥不对');
      try { localStorage.setItem(LS_KEY, v); } catch (e) {}
      renderGrid(body);
    } catch (e) { hubDeps.toast('开通失败：' + (e && e.message)); }
  };
  body.querySelector('#hubKeyGo').onclick = go;
  body.querySelector('#hubKeyIn').onkeydown = e => { if (e.key === 'Enter') go(); };
}

function visibleItems() {
  if (hubTab === 'hist') return itemsByIds(lsIds(LS_HIST));
  if (hubTab === 'fav') return itemsByIds(lsIds(LS_FAV));
  const t = filterText.trim().toLowerCase();
  if (!t) return regItems;
  return regItems.filter(it => (it.name || '').toLowerCase().includes(t) || String(it.asset_id).includes(t) || (it.pack || '').toLowerCase().includes(t));
}

function paintTabs(body) {
  body.querySelectorAll('#hubTabs button').forEach(b => {
    const on = b.dataset.tab === hubTab;
    b.style.background = on ? '#79d887' : '#fff';
    b.style.color = on ? '#fff' : '#40536a';
    b.style.border = '1px solid ' + (on ? '#79d887' : '#cbd5dd');
    b.style.fontWeight = on ? '700' : '400';
  });
}

function renderGrid(body) {
  shown = 0;
  body.innerHTML = '<input id="hubFilter" type="text" placeholder="搜名字 / 编号 / 资源包" style="width:100%;box-sizing:border-box;padding:7px 10px;border-radius:8px;border:1px solid #cbd5dd;font-size:12px;margin-bottom:8px">'
    + '<div id="hubTabs" style="display:flex;gap:6px;margin-bottom:8px">'
    + '<button type="button" data-tab="hist" style="flex:1;padding:5px 0;border-radius:8px;font-size:12px;cursor:pointer">🕘 历史</button>'
    + '<button type="button" data-tab="fav" style="flex:1;padding:5px 0;border-radius:8px;font-size:12px;cursor:pointer">⭐ 收藏</button>'
    + '</div>'
    + '<div id="hubGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px"></div>'
    + '<div id="hubMore" style="text-align:center;padding:8px;font-size:11px;color:#8aa0ae"></div>';
  body.querySelector('#hubFilter').oninput = e => { filterText = e.target.value; renderGrid(body); setTimeout(() => { const f = body.querySelector('#hubFilter'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 0); };
  body.querySelectorAll('#hubTabs button').forEach(b => {
    b.onclick = () => { hubTab = (hubTab === b.dataset.tab) ? 'all' : b.dataset.tab; renderGrid(body); };
  });
  paintTabs(body);
  appendCards(body);
  body.querySelector('#hubGrid').onscroll = null;
  body.querySelector('#hubMore').onclick = () => appendCards(body);
  // 滚动到底自动补页
  new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) appendCards(body); }, { root: body, rootMargin: '300px' }).observe(body.querySelector('#hubMore'));
  const firstLoad = !regItems;
  appendCards(body);
  loadRegistry().then(items => {
    document.getElementById('hubCount').textContent = '共 ' + items.length + ' 件模型';
    if (hubDeps.getOwnedIds) hubDeps.getOwnedIds().then(s => { ownedIds = s || new Set(); refreshOwnedMarks(body); }).catch(() => {});
    if (firstLoad) appendCards(body); // 清单到位后补首屏（此前无数据渲染不出卡片）
  }).catch(e => { document.getElementById('hubCount').textContent = '清单加载失败'; hubDeps.toast('素材清单加载失败：' + (e && e.message)); });
}

function appendCards(body) {
  if (!regItems) return;
  const grid = body.querySelector('#hubGrid');
  if (!grid) return;
  const list = visibleItems();
  const slice = list.slice(shown, shown + PAGE);
  if (!slice.length) {
    if (!shown) {
      const tip = hubTab === 'fav' ? '还没有收藏，点卡片左上角的 ☆ 收藏模型'
        : hubTab === 'hist' ? '还没有使用记录，取用过的模型会出现在这里'
        : '没找到匹配的模型';
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#8aa0ae;font-size:12px;padding:20px 0">' + tip + '</div>';
    }
    return;
  }
  const favSet = new Set(lsIds(LS_FAV));
  slice.forEach(it => {
    const owned = ownedIds.has(String(it.asset_id));
    const fav = favSet.has(String(it.asset_id));
    const card = document.createElement('div');
    card.__hubItem = it;
    card.style.cssText = 'background:#fff;border:1px solid #e3ecdf;border-radius:10px;padding:5px;cursor:pointer;text-align:center;position:relative';
    card.innerHTML = '<div style="width:100%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;background:#f4f7e8;border-radius:7px;overflow:hidden">'
      + '<img style="max-width:100%;max-height:100%" alt="">'
      + '<span class="hubFav" style="position:absolute;top:4px;left:4px;background:#ffffffd9;border-radius:7px;font-size:13px;line-height:1;padding:2px 4px;cursor:pointer">' + (fav ? '⭐' : '☆') + '</span>'
      + (owned ? '<span class="hubOwned" style="position:absolute;top:7px;right:7px;background:#79d887;color:#fff;border-radius:7px;font-size:10px;padding:1px 5px">已入包</span>' : '')
      + '</div><div style="font-size:10px;color:#40536a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + esc(it.name) + ' #' + esc(it.asset_id) + '">' + esc(it.name) + '</div>';
    card.querySelector('.hubFav').onclick = e => {
      e.stopPropagation();
      const on = toggleFav(String(it.asset_id));
      e.target.textContent = on ? '⭐' : '☆';
      if (hubTab === 'fav') renderGrid(body);
    };
    card.onclick = () => pick(it, card);
    grid.appendChild(card);
    io.observe(card);
  });
  shown += slice.length;
  const more = body.querySelector('#hubMore');
  if (more) more.textContent = shown >= list.length ? (list.length ? '— 到底了 —' : '') : '下拉加载更多（' + list.length + ' 件）';
}

function refreshOwnedMarks(body) {
  body.querySelectorAll('#hubGrid > div').forEach(card => {
    const it = card.__hubItem;
    if (!it) return;
    const badge = card.querySelector('.hubOwned');
    if (ownedIds.has(String(it.asset_id)) && !badge) {
      const b = document.createElement('span'); b.className = 'hubOwned';
      b.style.cssText = 'position:absolute;top:7px;right:7px;background:#79d887;color:#fff;border-radius:7px;font-size:10px;padding:1px 5px';
      b.textContent = '已入包';
      card.firstChild.appendChild(b);
    }
  });
}

async function pick(it, card) {
  try {
    hubDeps.toast('「' + it.name + '」获取中…');
    await hubDeps.onPick(it);
    ownedIds.add(String(it.asset_id));
    addHistory(String(it.asset_id));
    hubDeps.toast('「' + it.name + '」已进背包');
    if (card && card.isConnected && !card.querySelector('.hubOwned')) {
      const b = document.createElement('span'); b.className = 'hubOwned';
      b.style.cssText = 'position:absolute;top:7px;right:7px;background:#79d887;color:#fff;border-radius:7px;font-size:10px;padding:1px 5px';
      b.textContent = '已入包';
      card.firstChild.appendChild(b);
    }
  } catch (e) { hubDeps.toast('获取失败：' + (e && e.message)); }
}

// ---------- 对外入口 ----------
export function initAssetHub(deps) {
  if (!deps || !deps.THREE || typeof deps.onPick !== 'function') throw new Error('asset-hub 缺少接入参数');
  hubDeps = deps;
  ensureDrawer();
  if (isUnlocked() && hubDeps.getOwnedIds) hubDeps.getOwnedIds().then(s => { ownedIds = s || new Set(); }).catch(() => {});
}
export function isHubUnlocked() { return isUnlocked(); }
