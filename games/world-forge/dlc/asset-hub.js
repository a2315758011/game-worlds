import { resolveHubAssetPath } from './asset-path-core.mjs';

import { resolveHubAssetPath } from './asset-path-core.mjs';

const HUB_BASE = 'https://raw.githubusercontent.com/a2315758011/game-assets/main';
const HUB_FALLBACK = 'https://cdn.jsdelivr.net/gh/a2315758011/game-assets@main';
const LS_KEY = 'gw3d_hub_key';
const THUMB_STORE = 'gw3d-hub-thumbs';
const LS_HIST = 'gw3d_hub_hist';
const LS_FAV = 'gw3d_hub_favs';
const HIST_MAX = 60;
const PAGE = 60; // 每次追加的卡片数，滚动到底自动补

let hubDeps = null;
const LS_REG = 'gw3d_hub_registry'; // 清单本机缓存：秒开网格，后台刷新
let regItems = null;
let regLoaded = null;
let ownedIds = new Set();
let shown = 0;
let filterText = '';
let hubTab = 'all'; // all | hist | fav
let hubKinds = new Set(); // 已选原始 kind，空 = 全部
let hubKindGroup = ''; // 左侧导航的归并分类
let sortMode = 'id'; // id | name
let io = null;

// ---------- 历史 / 收藏（本机 localStorage，与游戏2同键同格式） ----------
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
function hubPath(it) { return resolveHubAssetPath(it); }

async function fetchRegistryItems() {
  const r = await fetchHub('packs/registry.json');
  const d = await r.json();
  const items = (d && d.items || []).filter(it => /\.glb$/i.test(it.file || ''));
  if (!items.length) throw new Error('编号库为空');
  return items;
}
function readRegCache() {
  try {
    const o = JSON.parse(localStorage.getItem(LS_REG));
    if (o && Array.isArray(o.items) && o.items.length) return o;
  } catch (e) {}
  return null;
}
function saveRegCache(items) { try { localStorage.setItem(LS_REG, JSON.stringify({ t: Date.now(), items })); } catch (e) {} }

// 清单加载：有本机缓存先秒出，后台拉最新，有变化才重渲染；拉取失败不影响使用
function loadRegistry() {
  if (regItems) return Promise.resolve(regItems);
  if (regLoaded) return regLoaded;
  const cached = readRegCache();
  if (cached) {
    regItems = cached.items;
    regLoaded = Promise.resolve(regItems);
    fetchRegistryItems().then(items => {
      const changed = JSON.stringify(items) !== JSON.stringify(cached.items);
      regItems = items;
      saveRegCache(items);
      if (changed && hubDeps && hubDeps.root && hubDeps.root.isConnected) renderGrid(hubDeps.root);
    }).catch(() => {});
    return regLoaded;
  }
  regLoaded = fetchRegistryItems().then(items => { regItems = items; saveRegCache(items); return items; });
  return regLoaded;
}

// ---------- 秘钥（与游戏2同表 hub/access.json、同本机键） ----------
async function loadKeys() {
  const r = await fetchHub('hub/access.json');
  const d = await r.json();
  return Array.isArray(d.keys) ? d.keys.map(String) : [];
}
function isUnlocked() { try { return !!localStorage.getItem(LS_KEY); } catch (e) { return false; } }

// ---------- 共享缓存层（本地 vendor 的 dlc/gw-cache.js，与素材博物馆页同一实现同一存储） ----------
// 不再从远端拉缓存层代码：raw.githubusercontent 不稳时会导致模型缓存整层失效
import { gwCache as gwCacheShared } from './gw-cache.js';
export function loadGwCache() { return Promise.resolve(gwCacheShared || null); }

// 模型字节：共享缓存 → 主路 → 兜底；取到后自动入缓存（供游戏侧放置加载复用）
export async function hubFetchGLB(it) {
  const path = hubPath(it);
  try { const cache = await loadGwCache(); if (cache) { const hit = await cache.getGLB(path); if (hit) return hit; } } catch (e) {}
  let buf;
  try {
    const r = await fetch(HUB_BASE + '/' + path);
    if (!r.ok) throw new Error('主路 ' + r.status);
    buf = await r.arrayBuffer();
  } catch (e) {
    const r2 = await fetch(HUB_FALLBACK + '/' + path);
    if (!r2.ok) throw new Error('资源获取失败');
    buf = await r2.arrayBuffer();
  }
  try { const cache = await loadGwCache(); if (cache) await cache.putGLB(path, buf); } catch (e) {}
  return buf;
}

// ---------- 缩略图引擎（离屏渲染 + 本机快照缓存，与游戏2一致） ----------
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
  if (!loaderP) loaderP = Promise.all([
    import('../vendor/GLTFLoader.js'),
    import('../vendor/DRACOLoader.js'),
    import('../vendor/meshopt_decoder.module.js')
  ]).then(([m, dracoMod, meshoptMod]) => {
    const loader = new m.GLTFLoader();
    // DRACO/Meshopt 压缩模型不配解码器会解析失败，缩略图永远进不了缓存、每次打开都重试
    const draco = new dracoMod.DRACOLoader();
    draco.setDecoderPath('./vendor/draco/'); // 相对页面（index.html）解析，不是相对本模块
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(meshoptMod.MeshoptDecoder);
    return loader;
  });
  return loaderP;
}
const thumbCache = new Map();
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
    if (Array.isArray(m)) m.forEach(x => { for (const k in x) if (x[k] && x[k].isTexture) x[k].dispose(); x.dispose(); });
    else if (m) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }
  });
}
async function renderThumb(it) {
  const url = HUB_BASE + '/' + hubPath(it);
  // Bump this key whenever thumbnail framing/rendering changes. Old snapshots
  // must not bypass the updated camera-fitting algorithm.
  const thumbCacheKey = url + '?__gw_thumb=fit-v4';
  const hit = await cacheGet(thumbCacheKey);
  if (hit) return hit;
  let buf;
  try { buf = await hubFetchGLB(it); } catch (e) { throw new Error('模型获取失败'); }
  const loader = await getLoader();
  const glb = await new Promise((ok, err) => { try { loader.parse(buf, '', ok, err); } catch (e) { err(e); } });
  const e = getEngine();
  const root = glb.scene;
  // Wrap the GLTF scene so the full transformed bounds can be centered
  // without rewriting the model's own transforms or source asset.
  const wrapper = new hubDeps.THREE.Group();
  wrapper.add(root);
  // GLTF skeleton joints can be siblings of their SkinnedMesh. Update the
  // entire subtree first so bone.matrixWorld is current before measuring.
  wrapper.updateMatrixWorld(true);
  // Precise bounds use getVertexPosition(), including skinning and morph targets.
  const box = new hubDeps.THREE.Box3().setFromObject(wrapper, true);
  if (box.isEmpty()) throw new Error('空模型');
  const sphere = box.getBoundingSphere(new hubDeps.THREE.Sphere());
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) throw new Error('模型尺寸无效');
  wrapper.position.sub(sphere.center);
  e.scene.add(wrapper);

  // Fit the full bounding sphere inside both horizontal and vertical FOV.
  const halfVerticalFov = hubDeps.THREE.MathUtils.degToRad(e.camera.fov * .5);
  const aspect = e.renderer.domElement.width / Math.max(1, e.renderer.domElement.height);
  const halfHorizontalFov = Math.atan(Math.tan(halfVerticalFov) * aspect);
  const limitingHalfFov = Math.min(halfVerticalFov, halfHorizontalFov);
  const dist = sphere.radius / Math.sin(limitingHalfFov) * 1.2;
  const viewDirection = new hubDeps.THREE.Vector3(1, .72, 1).normalize();
  e.camera.position.copy(viewDirection.multiplyScalar(dist));
  e.camera.near = Math.max(.001, dist / 1000);
  e.camera.far = Math.max(2000, dist * 10);
  e.camera.updateProjectionMatrix();
  e.camera.lookAt(0, 0, 0);
  e.renderer.render(e.scene, e.camera);
  let dataUrl;
  try { dataUrl = e.renderer.domElement.toDataURL('image/webp', .82); } catch (err) { dataUrl = e.renderer.domElement.toDataURL(); }
  e.scene.remove(wrapper);
  disposeTree(root);
  await cachePut(thumbCacheKey, dataUrl);
  return dataUrl;
}
const thumbQueue = new Map();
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
    if (!img.isConnected) continue; // 面板已重渲染，跳过失效卡片，别占并发坑位
    thumbActive++;
    renderThumb(it)
      .then(u => { if (img.isConnected) img.src = u; })
      .catch(() => { if (img.isConnected) { img.dataset.done = ''; img.textContent = '🖼'; } })
      .finally(() => { thumbActive--; pumpThumb(); });
  }
}

// ---------- 面板渲染（渲染进游戏提供的容器，迷你世界风配色） ----------
function scroller() { return (hubDeps.root && hubDeps.root.closest('#warehouse')) || hubDeps.root; }

function renderUnlock(root) {
  root.innerHTML = '<div style="text-align:center;padding:36px 8px">'
    + '<div style="font-size:34px">🔐</div>'
    + '<div style="font-size:13px;font-weight:700;color:#7a4c1e;margin:8px 0 4px">输入接入秘钥</div>'
    + '<div style="font-size:11px;color:#8a6a3c;margin-bottom:12px">秘钥由仓库管理员发放，输对一次本机长期有效</div>'
    + '<input id="hubKeyIn" type="text" maxlength="6" placeholder="输入6位秘钥" style="width:82%;padding:8px 10px;border-radius:8px;border:1.5px solid #d8a24e;font-size:13px;text-align:center;background:#fff7e6;color:#5d3a12">'
    + '<div><button id="hubKeyGo" type="button" style="margin-top:10px;padding:7px 26px;border-radius:9px;border:1px solid #c96f1e;background:#f08c2e;color:#fff;font-weight:700;cursor:pointer;font-size:13px">开通</button></div></div>';
  const go = async () => {
    const v = root.querySelector('#hubKeyIn').value.trim();
    if (!v) return;
    try {
      const keys = await loadKeys();
      if (!keys.includes(v)) throw new Error('秘钥不对');
      try { localStorage.setItem(LS_KEY, v); } catch (e) {}
      renderGrid(root);
    } catch (e) { hubDeps.toast('开通失败：' + (e && e.message)); }
  };
  root.querySelector('#hubKeyGo').onclick = go;
  root.querySelector('#hubKeyIn').onkeydown = e => { if (e.key === 'Enter') go(); };
}

function kinds() {
  if (!regItems) return [];
  const m = new Map();
  regItems.forEach(it => { const k = it.kind || '其他'; m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
}

export function classifyHubKind(kind) {
  const k = String(kind || '其他');
  if (/(方块|积木|地形|砖块|石块)/.test(k)) return '方块';
  if (/(建筑|家具|城市|村|聚落|小镇|宫殿|园林|港湾|长屋|街市|基地|神庙|风车)/.test(k)) return '建筑';
  if (/(动物|生物|怪物|宠物|昆虫|飞禽|水生|古生物|恐龙|龙类|兽人|僵尸|敌军|植物|树木|森林|沼泽)/.test(k)) return '自然';
  if (/(特效|光效|子弹|炮弹|箭矢|弹匣|投掷物|弓)/.test(k)) return '其他';
  if (/^3D|模型|角色/.test(k)) return '模型';
  return '其他';
}

function visibleItems() {
  if (hubTab === 'hist') return itemsByIds(lsIds(LS_HIST));
  if (hubTab === 'fav') return itemsByIds(lsIds(LS_FAV));
  let list = regItems || [];
  if (hubKindGroup) list = list.filter(it => classifyHubKind(it.kind || '其他') === hubKindGroup);
  else if (hubKinds.size) list = list.filter(it => hubKinds.has(it.kind || '其他'));
  const t = filterText.trim().toLowerCase();
  if (t) list = list.filter(it => (it.name || '').toLowerCase().includes(t) || String(it.asset_id).includes(t) || (it.pack || '').toLowerCase().includes(t));
  if (sortMode === 'name') list = [...list].sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'));
  return list;
}

function paintTabs(root) {
  root.querySelectorAll('#hubTabs button').forEach(b => {
    const on = b.dataset.tab === hubTab;
    b.style.background = on ? '#f4ca62' : '#fff7e6';
    b.style.color = on ? '#5d3a12' : '#7a4c1e';
    b.style.borderColor = on ? '#c98f2e' : '#d8a24e';
    b.style.fontWeight = on ? '700' : '400';
  });
}

function renderGrid(root) {
  shown = 0;
  thumbQueue.clear(); // 重渲染后旧队列全部失效，立即清空让位给可见卡片
  root.innerHTML = '<input id="hubFilter" type="text" placeholder="搜名字 / 编号 / 资源包" style="width:100%;box-sizing:border-box;padding:7px 10px;border-radius:8px;border:1.5px solid #d8a24e;font-size:12px;margin-bottom:8px;background:#fff7e6;color:#5d3a12">'
    + '<div id="hubTabs" style="display:flex;gap:6px;margin-bottom:6px">'
    + '<button type="button" data-tab="hist" style="flex:1;padding:5px 0;border-radius:8px;font-size:12px;cursor:pointer;border:1.5px solid #d8a24e">🕘 历史</button>'
    + '<button type="button" data-tab="fav" style="flex:1;padding:5px 0;border-radius:8px;font-size:12px;cursor:pointer;border:1.5px solid #d8a24e">⭐ 收藏</button>'
    + '</div>'
    + '<div id="hubKindWrap" style="position:relative;margin-bottom:8px"></div>'
    + '<div id="hubGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:7px"></div>'
    + '<div id="hubMore" style="text-align:center;padding:8px;font-size:11px;color:#8a6a3c"></div>';
  root.querySelector('#hubFilter').oninput = e => { filterText = e.target.value; renderGrid(root); setTimeout(() => { const f = root.querySelector('#hubFilter'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 0); };
  root.querySelectorAll('#hubTabs button').forEach(b => {
    b.onclick = () => { hubTab = (hubTab === b.dataset.tab) ? 'all' : b.dataset.tab; renderGrid(root); };
  });
  // 分类下拉多选：按钮显示当前选择，展开面板勾选，可叠加多个分类
  const wrap = root.querySelector('#hubKindWrap');
  const kindBtn = document.createElement('button');
  kindBtn.type = 'button'; kindBtn.id = 'hubKindBtn';
  kindBtn.style.cssText = 'width:100%;box-sizing:border-box;padding:6px 10px;border-radius:8px;border:1.5px solid #d8a24e;background:#fff7e6;color:#7a4c1e;font-size:12px;cursor:pointer;text-align:left';
  const kindPanel = document.createElement('div');
  kindPanel.id = 'hubKindPanel';
  kindPanel.style.cssText = 'display:none;position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:30;background:#fffdf5;border:1.5px solid #d8a24e;border-radius:10px;box-shadow:0 6px 16px rgba(93,58,18,.18);max-height:230px;overflow-y:auto;padding:4px';
  wrap.append(kindBtn, kindPanel);
  const kindLabel = () => hubKindGroup || (hubKinds.size ? (hubKinds.size <= 2 ? [...hubKinds].join('、') : '已选 ' + hubKinds.size + ' 类') : '全部');
  const paintKindBtn = () => { kindBtn.textContent = '🏷 分类：' + kindLabel() + ' ▾'; if (hubKinds.size || hubKindGroup) { kindBtn.style.background = '#f4ca62'; kindBtn.style.fontWeight = '700'; } else { kindBtn.style.background = '#fff7e6'; kindBtn.style.fontWeight = '400'; } };
  const paintKindPanel = () => {
    kindPanel.querySelectorAll('[data-kind]').forEach(r => {
      const on = r.dataset.kind === '__all__' ? (!hubKinds.size && !hubKindGroup) : (hubKindGroup ? classifyHubKind(r.dataset.kind) === hubKindGroup : hubKinds.has(r.dataset.kind));
      r.style.background = on ? '#f4ca62' : 'transparent';
      r.style.fontWeight = on ? '700' : '400';
      r.querySelector('.hkCheck').textContent = on ? '✓' : '';
    });
  };
  const refreshKindFilter = () => { shown = 0; const g = root.querySelector('#hubGrid'); if (g) g.innerHTML = ''; appendCards(root); };
  const toggleKind = k => {
    if (k === '__all__') { hubKinds.clear(); hubKindGroup = ''; }
    else { hubKindGroup = ''; hubKinds.has(k) ? hubKinds.delete(k) : hubKinds.add(k); }
    paintKindBtn(); buildKindPanel(); paintKindPanel(); refreshKindFilter();
  };
  const mkKindRow = (k, n) => {
    const r = document.createElement('div');
    r.dataset.kind = k;
    r.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 8px;border-radius:7px;font-size:12px;color:#7a4c1e;cursor:pointer';
    r.innerHTML = '<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(k) + '</span><span style="color:#8a6a3c;font-size:11px">' + n + '</span><span class="hkCheck" style="width:14px;text-align:center;color:#5d3a12"></span>';
    r.onclick = () => toggleKind(k);
    return r;
  };
  // 面板行排序：已选分类置顶（方便取消），其余按数量从多到少
  const buildKindPanel = () => {
    kindPanel.innerHTML = '';
    const counts = new Map(kinds().map(k => [k, (regItems || []).filter(it => (it.kind || '其他') === k).length]));
    const rows = ['__all__', ...kinds()].sort((a, b) => {
      if (a === '__all__') return -1;
      if (b === '__all__') return 1;
      const sa = (hubKindGroup ? classifyHubKind(a) === hubKindGroup : hubKinds.has(a)) ? 0 : 1, sb = (hubKindGroup ? classifyHubKind(b) === hubKindGroup : hubKinds.has(b)) ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return (counts.get(b) || 0) - (counts.get(a) || 0);
    });
    rows.forEach(k => kindPanel.appendChild(mkKindRow(k, k === '__all__' ? (regItems || []).length : (counts.get(k) || 0))));
  };
  buildKindPanel();
  kindBtn.onclick = e => { e.stopPropagation(); kindPanel.style.display = kindPanel.style.display === 'none' ? 'block' : 'none'; paintKindPanel(); };
  kindPanel.onclick = e => e.stopPropagation();
  if (root._hubKindCloser) document.removeEventListener('click', root._hubKindCloser);
  root._hubKindCloser = () => { kindPanel.style.display = 'none'; };
  document.addEventListener('click', root._hubKindCloser);
  paintKindBtn(); paintKindPanel();
  paintTabs(root);
  appendCards(root);
  const firstLoad = !regItems;
  loadRegistry().then(items => {
    if (hubDeps.getOwnedIds) hubDeps.getOwnedIds().then(s => { ownedIds = s || new Set(); refreshOwnedMarks(root); }).catch(() => {});
    if (firstLoad) { renderGrid(root); } // 清单到位后重渲染首屏
  }).catch(e => { root.querySelector('#hubMore').textContent = '清单加载失败：' + (e && e.message); hubDeps.toast('素材清单加载失败：' + (e && e.message)); });
  // 滚动到底自动补页
  const sc = scroller();
  new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) appendCards(root); }, { root: sc, rootMargin: '300px' }).observe(root.querySelector('#hubMore'));
}

function appendCards(root) {
  if (!regItems) return;
  const grid = root.querySelector('#hubGrid');
  if (!grid) return;
  const list = visibleItems();
  const slice = list.slice(shown, shown + PAGE);
  if (!slice.length) {
    if (!shown) {
      const tip = hubTab === 'fav' ? '还没有收藏，点卡片左上角的 ☆ 收藏模型'
        : hubTab === 'hist' ? '还没有使用记录，取用过的模型会出现在这里'
        : '没找到匹配的模型';
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#8a6a3c;font-size:12px;padding:20px 0">' + tip + '</div>';
    }
    return;
  }
  const favSet = new Set(lsIds(LS_FAV));
  slice.forEach(it => {
    const owned = ownedIds.has(String(it.asset_id));
    const fav = favSet.has(String(it.asset_id));
    const card = document.createElement('div');
    card.dataset.whId = String(it.asset_id);
    card.style.cssText = 'background:#fbf3df;border:2px solid #e2c98f;border-radius:10px;padding:4px;cursor:grab;touch-action:none;text-align:center;position:relative';
    card.innerHTML = '<div style="width:100%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;background:#e7f3ec;border-radius:7px;overflow:hidden">'
      + '<img style="max-width:100%;max-height:100%" alt="">'
      + '<span class="hubFav" style="position:absolute;top:3px;left:3px;background:#ffffffd9;border-radius:7px;font-size:12px;line-height:1;padding:2px 4px;cursor:pointer">' + (fav ? '⭐' : '☆') + '</span>'
      + (owned ? '<span class="hubOwned" style="position:absolute;top:5px;right:5px;background:#f08c2e;color:#fff;border-radius:7px;font-size:9px;padding:1px 4px">已入栏</span>' : '')
      + '</div><div style="font-size:9px;color:#7a4c1e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + esc(it.name) + ' #' + esc(it.asset_id) + '">' + esc(it.name) + '</div>';
    card.querySelector('.hubFav').onclick = e => {
      e.stopPropagation();
      const on = toggleFav(String(it.asset_id));
      e.target.textContent = on ? '⭐' : '☆';
      if (hubTab === 'fav') renderGrid(root);
    };
    grid.appendChild(card);
    io.observe(card);
  });
  shown += slice.length;
  const more = root.querySelector('#hubMore');
  if (more) more.textContent = shown >= list.length ? (list.length ? '— 到底了 —' : '') : '下拉加载更多（' + list.length + ' 件）';
}

function refreshOwnedMarks(root) {
  root.querySelectorAll('#hubGrid > div').forEach(card => {
    const it = regItems && regItems.find(x => String(x.asset_id) === card.dataset.whId);
    if (!it) return;
    if (ownedIds.has(String(it.asset_id)) && !card.querySelector('.hubOwned')) {
      const b = document.createElement('span');
      b.className = 'hubOwned';
      b.style.cssText = 'position:absolute;top:5px;right:5px;background:#f08c2e;color:#fff;border-radius:7px;font-size:9px;padding:1px 4px';
      b.textContent = '已入栏';
      card.firstChild.appendChild(b);
    }
  });
}

// ---------- 选用（记历史、标已入栏、交给游戏 onPick） ----------
export async function hubPick(it) {
  if (!hubDeps) return;
  try {
    hubDeps.toast('「' + it.name + '」获取中…');
    await hubDeps.onPick(it);
    ownedIds.add(String(it.asset_id));
    addHistory(String(it.asset_id));
    hubDeps.toast('「' + it.name + '」已选用');
    const root = hubDeps.root;
    if (root && root.isConnected) {
      const card = [...root.querySelectorAll('#hubGrid > div')].find(c => c.dataset.whId === String(it.asset_id));
      if (card && !card.querySelector('.hubOwned')) {
        const b = document.createElement('span');
        b.className = 'hubOwned';
        b.style.cssText = 'position:absolute;top:5px;right:5px;background:#f08c2e;color:#fff;border-radius:7px;font-size:9px;padding:1px 4px';
        b.textContent = '已入栏';
        card.firstChild.appendChild(b);
      }
    }
  } catch (e) { hubDeps.toast('获取失败：' + (e && e.message)); }
}

// ---------- 对外入口 ----------
export function initAssetHub(deps) {
  if (!deps || !deps.THREE || typeof deps.onPick !== 'function' || !deps.root) throw new Error('asset-hub 缺少接入参数');
  hubDeps = deps;
  io = new IntersectionObserver(es => es.forEach(x => {
    if (x.isIntersecting) {
      const it = regItems && regItems.find(i => String(i.asset_id) === x.target.dataset.whId);
      const img = x.target.querySelector('img');
      if (it && img) requestThumb(it, img);
      io.unobserve(x.target);
    }
  }), { root: scroller(), rootMargin: '160px' });
  if (isUnlocked() && hubDeps.getOwnedIds) hubDeps.getOwnedIds().then(s => { ownedIds = s || new Set(); }).catch(() => {});
}
export function hubRender() {
  const root = hubDeps && hubDeps.root;
  if (!root) return;
  if (!isUnlocked()) renderUnlock(root);
  else renderGrid(root);
}
export function hubSetView(view) { hubTab = ['all','hist','fav'].includes(view) ? view : 'all'; if (hubTab === 'all') { hubKinds.clear(); hubKindGroup = ''; } if (hubDeps && isUnlocked()) renderGrid(hubDeps.root); }
export function hubSetKind(kind) { const value = String(kind || ''); hubKinds.clear(); hubKindGroup = ['模型','方块','建筑','自然','其他'].includes(value) ? value : ''; if (value && value !== '全部' && !hubKindGroup) hubKinds.add(value); hubTab = 'all'; if (hubDeps && isUnlocked()) renderGrid(hubDeps.root); }
export function hubSort() {
  sortMode = sortMode === 'id' ? 'name' : 'id';
  if (hubDeps && isUnlocked()) renderGrid(hubDeps.root);
  return sortMode;
}
export function hubFind(assetId) {
  if (!regItems) return null;
  return regItems.find(it => String(it.asset_id) === String(assetId)) || null;
}
export async function hubThumb(assetId) {
  const it = hubFind(assetId);
  if (!it) return null;
  try { return await renderThumb(it); } catch (e) { return null; }
}
export function isHubUnlocked() { return isUnlocked(); }
const HUB_BASE = 'https://raw.githubusercontent.com/a2315758011/game-assets/main';
const HUB_FALLBACK = 'https://cdn.jsdelivr.net/gh/a2315758011/game-assets@main';
const LS_KEY = 'gw3d_hub_key';
const THUMB_STORE = 'gw3d-hub-thumbs';
const LS_HIST = 'gw3d_hub_hist';
const LS_FAV = 'gw3d_hub_favs';
const HIST_MAX = 60;
const PAGE = 60; // 每次追加的卡片数，滚动到底自动补

let hubDeps = null;
const LS_REG = 'gw3d_hub_registry'; // 清单本机缓存：秒开网格，后台刷新
let regItems = null;
let regLoaded = null;
let ownedIds = new Set();
let shown = 0;
let filterText = '';
let hubTab = 'all'; // all | hist | fav
let hubKinds = new Set(); // 已选原始 kind，空 = 全部
let hubKindGroup = ''; // 左侧导航的归并分类
let sortMode = 'id'; // id | name
let io = null;

// ---------- 历史 / 收藏（本机 localStorage，与游戏2同键同格式） ----------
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
function hubPath(it) { return resolveHubAssetPath(it); }

async function fetchRegistryItems() {
  const r = await fetchHub('packs/registry.json');
  const d = await r.json();
  const items = (d && d.items || []).filter(it => /\.glb$/i.test(it.file || ''));
  if (!items.length) throw new Error('编号库为空');
  return items;
}
function readRegCache() {
  try {
    const o = JSON.parse(localStorage.getItem(LS_REG));
    if (o && Array.isArray(o.items) && o.items.length) return o;
  } catch (e) {}
  return null;
}
function saveRegCache(items) { try { localStorage.setItem(LS_REG, JSON.stringify({ t: Date.now(), items })); } catch (e) {} }

// 清单加载：有本机缓存先秒出，后台拉最新，有变化才重渲染；拉取失败不影响使用
function loadRegistry() {
  if (regItems) return Promise.resolve(regItems);
  if (regLoaded) return regLoaded;
  const cached = readRegCache();
  if (cached) {
    regItems = cached.items;
    regLoaded = Promise.resolve(regItems);
    fetchRegistryItems().then(items => {
      const changed = JSON.stringify(items) !== JSON.stringify(cached.items);
      regItems = items;
      saveRegCache(items);
      if (changed && hubDeps && hubDeps.root && hubDeps.root.isConnected) renderGrid(hubDeps.root);
    }).catch(() => {});
    return regLoaded;
  }
  regLoaded = fetchRegistryItems().then(items => { regItems = items; saveRegCache(items); return items; });
  return regLoaded;
}

// ---------- 秘钥（与游戏2同表 hub/access.json、同本机键） ----------
async function loadKeys() {
  const r = await fetchHub('hub/access.json');
  const d = await r.json();
  return Array.isArray(d.keys) ? d.keys.map(String) : [];
}
function isUnlocked() { try { return !!localStorage.getItem(LS_KEY); } catch (e) { return false; } }

// ---------- 共享缓存层（本地 vendor 的 dlc/gw-cache.js，与素材博物馆页同一实现同一存储） ----------
// 不再从远端拉缓存层代码：raw.githubusercontent 不稳时会导致模型缓存整层失效
import { gwCache as gwCacheShared } from './gw-cache.js';
export function loadGwCache() { return Promise.resolve(gwCacheShared || null); }

// 模型字节：共享缓存 → 主路 → 兜底；取到后自动入缓存（供游戏侧放置加载复用）
export async function hubFetchGLB(it) {
  const path = hubPath(it);
  try { const cache = await loadGwCache(); if (cache) { const hit = await cache.getGLB(path); if (hit) return hit; } } catch (e) {}
  let buf;
  try {
    const r = await fetch(HUB_BASE + '/' + path);
    if (!r.ok) throw new Error('主路 ' + r.status);
    buf = await r.arrayBuffer();
  } catch (e) {
    const r2 = await fetch(HUB_FALLBACK + '/' + path);
    if (!r2.ok) throw new Error('资源获取失败');
    buf = await r2.arrayBuffer();
  }
  try { const cache = await loadGwCache(); if (cache) await cache.putGLB(path, buf); } catch (e) {}
  return buf;
}

// ---------- 缩略图引擎（离屏渲染 + 本机快照缓存，与游戏2一致） ----------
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
  if (!loaderP) loaderP = Promise.all([
    import('../vendor/GLTFLoader.js'),
    import('../vendor/DRACOLoader.js'),
    import('../vendor/meshopt_decoder.module.js')
  ]).then(([m, dracoMod, meshoptMod]) => {
    const loader = new m.GLTFLoader();
    // DRACO/Meshopt 压缩模型不配解码器会解析失败，缩略图永远进不了缓存、每次打开都重试
    const draco = new dracoMod.DRACOLoader();
    draco.setDecoderPath('./vendor/draco/'); // 相对页面（index.html）解析，不是相对本模块
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(meshoptMod.MeshoptDecoder);
    return loader;
  });
  return loaderP;
}
const thumbCache = new Map();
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
    if (Array.isArray(m)) m.forEach(x => { for (const k in x) if (x[k] && x[k].isTexture) x[k].dispose(); x.dispose(); });
    else if (m) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }
  });
}
async function renderThumb(it) {
  const url = HUB_BASE + '/' + hubPath(it);
  // Bump this key whenever thumbnail framing/rendering changes. Old snapshots
  // must not bypass the updated camera-fitting algorithm.
  const thumbCacheKey = url + '?__gw_thumb=fit-v4';
  const hit = await cacheGet(thumbCacheKey);
  if (hit) return hit;
  let buf;
  try { buf = await hubFetchGLB(it); } catch (e) { throw new Error('模型获取失败'); }
  const loader = await getLoader();
  const glb = await new Promise((ok, err) => { try { loader.parse(buf, '', ok, err); } catch (e) { err(e); } });
  const e = getEngine();
  const root = glb.scene;
  // Wrap the GLTF scene so the full transformed bounds can be centered
  // without rewriting the model's own transforms or source asset.
  const wrapper = new hubDeps.THREE.Group();
  wrapper.add(root);
  // GLTF skeleton joints can be siblings of their SkinnedMesh. Update the
  // entire subtree first so bone.matrixWorld is current before measuring.
  wrapper.updateMatrixWorld(true);
  // Precise bounds use getVertexPosition(), including skinning and morph targets.
  const box = new hubDeps.THREE.Box3().setFromObject(wrapper, true);
  if (box.isEmpty()) throw new Error('空模型');
  const sphere = box.getBoundingSphere(new hubDeps.THREE.Sphere());
  if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) throw new Error('模型尺寸无效');
  wrapper.position.sub(sphere.center);
  e.scene.add(wrapper);

  // Fit the full bounding sphere inside both horizontal and vertical FOV.
  const halfVerticalFov = hubDeps.THREE.MathUtils.degToRad(e.camera.fov * .5);
  const aspect = e.renderer.domElement.width / Math.max(1, e.renderer.domElement.height);
  const halfHorizontalFov = Math.atan(Math.tan(halfVerticalFov) * aspect);
  const limitingHalfFov = Math.min(halfVerticalFov, halfHorizontalFov);
  const dist = sphere.radius / Math.sin(limitingHalfFov) * 1.2;
  const viewDirection = new hubDeps.THREE.Vector3(1, .72, 1).normalize();
  e.camera.position.copy(viewDirection.multiplyScalar(dist));
  e.camera.near = Math.max(.001, dist / 1000);
  e.camera.far = Math.max(2000, dist * 10);
  e.camera.updateProjectionMatrix();
  e.camera.lookAt(0, 0, 0);
  e.renderer.render(e.scene, e.camera);
  let dataUrl;
  try { dataUrl = e.renderer.domElement.toDataURL('image/webp', .82); } catch (err) { dataUrl = e.renderer.domElement.toDataURL(); }
  e.scene.remove(wrapper);
  disposeTree(root);
  await cachePut(thumbCacheKey, dataUrl);
  return dataUrl;
}
const thumbQueue = new Map();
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
    if (!img.isConnected) continue; // 面板已重渲染，跳过失效卡片，别占并发坑位
    thumbActive++;
    renderThumb(it)
      .then(u => { if (img.isConnected) img.src = u; })
      .catch(() => { if (img.isConnected) { img.dataset.done = ''; img.textContent = '🖼'; } })
      .finally(() => { thumbActive--; pumpThumb(); });
  }
}

// ---------- 面板渲染（渲染进游戏提供的容器，迷你世界风配色） ----------
function scroller() { return (hubDeps.root && hubDeps.root.closest('#warehouse')) || hubDeps.root; }

function renderUnlock(root) {
  root.innerHTML = '<div style="text-align:center;padding:36px 8px">'
    + '<div style="font-size:34px">🔐</div>'
    + '<div style="font-size:13px;font-weight:700;color:#7a4c1e;margin:8px 0 4px">输入接入秘钥</div>'
    + '<div style="font-size:11px;color:#8a6a3c;margin-bottom:12px">秘钥由仓库管理员发放，输对一次本机长期有效</div>'
    + '<input id="hubKeyIn" type="text" maxlength="6" placeholder="输入6位秘钥" style="width:82%;padding:8px 10px;border-radius:8px;border:1.5px solid #d8a24e;font-size:13px;text-align:center;background:#fff7e6;color:#5d3a12">'
    + '<div><button id="hubKeyGo" type="button" style="margin-top:10px;padding:7px 26px;border-radius:9px;border:1px solid #c96f1e;background:#f08c2e;color:#fff;font-weight:700;cursor:pointer;font-size:13px">开通</button></div></div>';
  const go = async () => {
    const v = root.querySelector('#hubKeyIn').value.trim();
    if (!v) return;
    try {
      const keys = await loadKeys();
      if (!keys.includes(v)) throw new Error('秘钥不对');
      try { localStorage.setItem(LS_KEY, v); } catch (e) {}
      renderGrid(root);
    } catch (e) { hubDeps.toast('开通失败：' + (e && e.message)); }
  };
  root.querySelector('#hubKeyGo').onclick = go;
  root.querySelector('#hubKeyIn').onkeydown = e => { if (e.key === 'Enter') go(); };
}

function kinds() {
  if (!regItems) return [];
  const m = new Map();
  regItems.forEach(it => { const k = it.kind || '其他'; m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
}

export function classifyHubKind(kind) {
  const k = String(kind || '其他');
  if (/(方块|积木|地形|砖块|石块)/.test(k)) return '方块';
  if (/(建筑|家具|城市|村|聚落|小镇|宫殿|园林|港湾|长屋|街市|基地|神庙|风车)/.test(k)) return '建筑';
  if (/(动物|生物|怪物|宠物|昆虫|飞禽|水生|古生物|恐龙|龙类|兽人|僵尸|敌军|植物|树木|森林|沼泽)/.test(k)) return '自然';
  if (/(特效|光效|子弹|炮弹|箭矢|弹匣|投掷物|弓)/.test(k)) return '其他';
  if (/^3D|模型|角色/.test(k)) return '模型';
  return '其他';
}

function visibleItems() {
  if (hubTab === 'hist') return itemsByIds(lsIds(LS_HIST));
  if (hubTab === 'fav') return itemsByIds(lsIds(LS_FAV));
  let list = regItems || [];
  if (hubKindGroup) list = list.filter(it => classifyHubKind(it.kind || '其他') === hubKindGroup);
  else if (hubKinds.size) list = list.filter(it => hubKinds.has(it.kind || '其他'));
  const t = filterText.trim().toLowerCase();
  if (t) list = list.filter(it => (it.name || '').toLowerCase().includes(t) || String(it.asset_id).includes(t) || (it.pack || '').toLowerCase().includes(t));
  if (sortMode === 'name') list = [...list].sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'));
  return list;
}

function paintTabs(root) {
  root.querySelectorAll('#hubTabs button').forEach(b => {
    const on = b.dataset.tab === hubTab;
    b.style.background = on ? '#f4ca62' : '#fff7e6';
    b.style.color = on ? '#5d3a12' : '#7a4c1e';
    b.style.borderColor = on ? '#c98f2e' : '#d8a24e';
    b.style.fontWeight = on ? '700' : '400';
  });
}

function renderGrid(root) {
  shown = 0;
  thumbQueue.clear(); // 重渲染后旧队列全部失效，立即清空让位给可见卡片
  root.innerHTML = '<input id="hubFilter" type="text" placeholder="搜名字 / 编号 / 资源包" style="width:100%;box-sizing:border-box;padding:7px 10px;border-radius:8px;border:1.5px solid #d8a24e;font-size:12px;margin-bottom:8px;background:#fff7e6;color:#5d3a12">'
    + '<div id="hubTabs" style="display:flex;gap:6px;margin-bottom:6px">'
    + '<button type="button" data-tab="hist" style="flex:1;padding:5px 0;border-radius:8px;font-size:12px;cursor:pointer;border:1.5px solid #d8a24e">🕘 历史</button>'
    + '<button type="button" data-tab="fav" style="flex:1;padding:5px 0;border-radius:8px;font-size:12px;cursor:pointer;border:1.5px solid #d8a24e">⭐ 收藏</button>'
    + '</div>'
    + '<div id="hubKindWrap" style="position:relative;margin-bottom:8px"></div>'
    + '<div id="hubGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:7px"></div>'
    + '<div id="hubMore" style="text-align:center;padding:8px;font-size:11px;color:#8a6a3c"></div>';
  root.querySelector('#hubFilter').oninput = e => { filterText = e.target.value; renderGrid(root); setTimeout(() => { const f = root.querySelector('#hubFilter'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 0); };
  root.querySelectorAll('#hubTabs button').forEach(b => {
    b.onclick = () => { hubTab = (hubTab === b.dataset.tab) ? 'all' : b.dataset.tab; renderGrid(root); };
  });
  // 分类下拉多选：按钮显示当前选择，展开面板勾选，可叠加多个分类
  const wrap = root.querySelector('#hubKindWrap');
  const kindBtn = document.createElement('button');
  kindBtn.type = 'button'; kindBtn.id = 'hubKindBtn';
  kindBtn.style.cssText = 'width:100%;box-sizing:border-box;padding:6px 10px;border-radius:8px;border:1.5px solid #d8a24e;background:#fff7e6;color:#7a4c1e;font-size:12px;cursor:pointer;text-align:left';
  const kindPanel = document.createElement('div');
  kindPanel.id = 'hubKindPanel';
  kindPanel.style.cssText = 'display:none;position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:30;background:#fffdf5;border:1.5px solid #d8a24e;border-radius:10px;box-shadow:0 6px 16px rgba(93,58,18,.18);max-height:230px;overflow-y:auto;padding:4px';
  wrap.append(kindBtn, kindPanel);
  const kindLabel = () => hubKindGroup || (hubKinds.size ? (hubKinds.size <= 2 ? [...hubKinds].join('、') : '已选 ' + hubKinds.size + ' 类') : '全部');
  const paintKindBtn = () => { kindBtn.textContent = '🏷 分类：' + kindLabel() + ' ▾'; if (hubKinds.size || hubKindGroup) { kindBtn.style.background = '#f4ca62'; kindBtn.style.fontWeight = '700'; } else { kindBtn.style.background = '#fff7e6'; kindBtn.style.fontWeight = '400'; } };
  const paintKindPanel = () => {
    kindPanel.querySelectorAll('[data-kind]').forEach(r => {
      const on = r.dataset.kind === '__all__' ? (!hubKinds.size && !hubKindGroup) : (hubKindGroup ? classifyHubKind(r.dataset.kind) === hubKindGroup : hubKinds.has(r.dataset.kind));
      r.style.background = on ? '#f4ca62' : 'transparent';
      r.style.fontWeight = on ? '700' : '400';
      r.querySelector('.hkCheck').textContent = on ? '✓' : '';
    });
  };
  const refreshKindFilter = () => { shown = 0; const g = root.querySelector('#hubGrid'); if (g) g.innerHTML = ''; appendCards(root); };
  const toggleKind = k => {
    if (k === '__all__') { hubKinds.clear(); hubKindGroup = ''; }
    else { hubKindGroup = ''; hubKinds.has(k) ? hubKinds.delete(k) : hubKinds.add(k); }
    paintKindBtn(); buildKindPanel(); paintKindPanel(); refreshKindFilter();
  };
  const mkKindRow = (k, n) => {
    const r = document.createElement('div');
    r.dataset.kind = k;
    r.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 8px;border-radius:7px;font-size:12px;color:#7a4c1e;cursor:pointer';
    r.innerHTML = '<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(k) + '</span><span style="color:#8a6a3c;font-size:11px">' + n + '</span><span class="hkCheck" style="width:14px;text-align:center;color:#5d3a12"></span>';
    r.onclick = () => toggleKind(k);
    return r;
  };
  // 面板行排序：已选分类置顶（方便取消），其余按数量从多到少
  const buildKindPanel = () => {
    kindPanel.innerHTML = '';
    const counts = new Map(kinds().map(k => [k, (regItems || []).filter(it => (it.kind || '其他') === k).length]));
    const rows = ['__all__', ...kinds()].sort((a, b) => {
      if (a === '__all__') return -1;
      if (b === '__all__') return 1;
      const sa = (hubKindGroup ? classifyHubKind(a) === hubKindGroup : hubKinds.has(a)) ? 0 : 1, sb = (hubKindGroup ? classifyHubKind(b) === hubKindGroup : hubKinds.has(b)) ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return (counts.get(b) || 0) - (counts.get(a) || 0);
    });
    rows.forEach(k => kindPanel.appendChild(mkKindRow(k, k === '__all__' ? (regItems || []).length : (counts.get(k) || 0))));
  };
  buildKindPanel();
  kindBtn.onclick = e => { e.stopPropagation(); kindPanel.style.display = kindPanel.style.display === 'none' ? 'block' : 'none'; paintKindPanel(); };
  kindPanel.onclick = e => e.stopPropagation();
  if (root._hubKindCloser) document.removeEventListener('click', root._hubKindCloser);
  root._hubKindCloser = () => { kindPanel.style.display = 'none'; };
  document.addEventListener('click', root._hubKindCloser);
  paintKindBtn(); paintKindPanel();
  paintTabs(root);
  appendCards(root);
  const firstLoad = !regItems;
  loadRegistry().then(items => {
    if (hubDeps.getOwnedIds) hubDeps.getOwnedIds().then(s => { ownedIds = s || new Set(); refreshOwnedMarks(root); }).catch(() => {});
    if (firstLoad) { renderGrid(root); } // 清单到位后重渲染首屏
  }).catch(e => { root.querySelector('#hubMore').textContent = '清单加载失败：' + (e && e.message); hubDeps.toast('素材清单加载失败：' + (e && e.message)); });
  // 滚动到底自动补页
  const sc = scroller();
  new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) appendCards(root); }, { root: sc, rootMargin: '300px' }).observe(root.querySelector('#hubMore'));
}

function appendCards(root) {
  if (!regItems) return;
  const grid = root.querySelector('#hubGrid');
  if (!grid) return;
  const list = visibleItems();
  const slice = list.slice(shown, shown + PAGE);
  if (!slice.length) {
    if (!shown) {
      const tip = hubTab === 'fav' ? '还没有收藏，点卡片左上角的 ☆ 收藏模型'
        : hubTab === 'hist' ? '还没有使用记录，取用过的模型会出现在这里'
        : '没找到匹配的模型';
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#8a6a3c;font-size:12px;padding:20px 0">' + tip + '</div>';
    }
    return;
  }
  const favSet = new Set(lsIds(LS_FAV));
  slice.forEach(it => {
    const owned = ownedIds.has(String(it.asset_id));
    const fav = favSet.has(String(it.asset_id));
    const card = document.createElement('div');
    card.dataset.whId = String(it.asset_id);
    card.style.cssText = 'background:#fbf3df;border:2px solid #e2c98f;border-radius:10px;padding:4px;cursor:grab;touch-action:none;text-align:center;position:relative';
    card.innerHTML = '<div style="width:100%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;background:#e7f3ec;border-radius:7px;overflow:hidden">'
      + '<img style="max-width:100%;max-height:100%" alt="">'
      + '<span class="hubFav" style="position:absolute;top:3px;left:3px;background:#ffffffd9;border-radius:7px;font-size:12px;line-height:1;padding:2px 4px;cursor:pointer">' + (fav ? '⭐' : '☆') + '</span>'
      + (owned ? '<span class="hubOwned" style="position:absolute;top:5px;right:5px;background:#f08c2e;color:#fff;border-radius:7px;font-size:9px;padding:1px 4px">已入栏</span>' : '')
      + '</div><div style="font-size:9px;color:#7a4c1e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + esc(it.name) + ' #' + esc(it.asset_id) + '">' + esc(it.name) + '</div>';
    card.querySelector('.hubFav').onclick = e => {
      e.stopPropagation();
      const on = toggleFav(String(it.asset_id));
      e.target.textContent = on ? '⭐' : '☆';
      if (hubTab === 'fav') renderGrid(root);
    };
    grid.appendChild(card);
    io.observe(card);
  });
  shown += slice.length;
  const more = root.querySelector('#hubMore');
  if (more) more.textContent = shown >= list.length ? (list.length ? '— 到底了 —' : '') : '下拉加载更多（' + list.length + ' 件）';
}

function refreshOwnedMarks(root) {
  root.querySelectorAll('#hubGrid > div').forEach(card => {
    const it = regItems && regItems.find(x => String(x.asset_id) === card.dataset.whId);
    if (!it) return;
    if (ownedIds.has(String(it.asset_id)) && !card.querySelector('.hubOwned')) {
      const b = document.createElement('span');
      b.className = 'hubOwned';
      b.style.cssText = 'position:absolute;top:5px;right:5px;background:#f08c2e;color:#fff;border-radius:7px;font-size:9px;padding:1px 4px';
      b.textContent = '已入栏';
      card.firstChild.appendChild(b);
    }
  });
}

// ---------- 选用（记历史、标已入栏、交给游戏 onPick） ----------
export async function hubPick(it) {
  if (!hubDeps) return;
  try {
    hubDeps.toast('「' + it.name + '」获取中…');
    await hubDeps.onPick(it);
    ownedIds.add(String(it.asset_id));
    addHistory(String(it.asset_id));
    hubDeps.toast('「' + it.name + '」已选用');
    const root = hubDeps.root;
    if (root && root.isConnected) {
      const card = [...root.querySelectorAll('#hubGrid > div')].find(c => c.dataset.whId === String(it.asset_id));
      if (card && !card.querySelector('.hubOwned')) {
        const b = document.createElement('span');
        b.className = 'hubOwned';
        b.style.cssText = 'position:absolute;top:5px;right:5px;background:#f08c2e;color:#fff;border-radius:7px;font-size:9px;padding:1px 4px';
        b.textContent = '已入栏';
        card.firstChild.appendChild(b);
      }
    }
  } catch (e) { hubDeps.toast('获取失败：' + (e && e.message)); }
}

// ---------- 对外入口 ----------
export function initAssetHub(deps) {
  if (!deps || !deps.THREE || typeof deps.onPick !== 'function' || !deps.root) throw new Error('asset-hub 缺少接入参数');
  hubDeps = deps;
  io = new IntersectionObserver(es => es.forEach(x => {
    if (x.isIntersecting) {
      const it = regItems && regItems.find(i => String(i.asset_id) === x.target.dataset.whId);
      const img = x.target.querySelector('img');
      if (it && img) requestThumb(it, img);
      io.unobserve(x.target);
    }
  }), { root: scroller(), rootMargin: '160px' });
  if (isUnlocked() && hubDeps.getOwnedIds) hubDeps.getOwnedIds().then(s => { ownedIds = s || new Set(); }).catch(() => {});
}
export function hubRender() {
  const root = hubDeps && hubDeps.root;
  if (!root) return;
  if (!isUnlocked()) renderUnlock(root);
  else renderGrid(root);
}
export function hubSetView(view) { hubTab = ['all','hist','fav'].includes(view) ? view : 'all'; if (hubTab === 'all') { hubKinds.clear(); hubKindGroup = ''; } if (hubDeps && isUnlocked()) renderGrid(hubDeps.root); }
export function hubSetKind(kind) { const value = String(kind || ''); hubKinds.clear(); hubKindGroup = ['模型','方块','建筑','自然','其他'].includes(value) ? value : ''; if (value && value !== '全部' && !hubKindGroup) hubKinds.add(value); hubTab = 'all'; if (hubDeps && isUnlocked()) renderGrid(hubDeps.root); }
export function hubSort() {
  sortMode = sortMode === 'id' ? 'name' : 'id';
  if (hubDeps && isUnlocked()) renderGrid(hubDeps.root);
  return sortMode;
}
export function hubFind(assetId) {
  if (!regItems) return null;
  return regItems.find(it => String(it.asset_id) === String(assetId)) || null;
}
export async function hubThumb(assetId) {
  const it = hubFind(assetId);
  if (!it) return null;
  try { return await renderThumb(it); } catch (e) { return null; }
}
export function isHubUnlocked() { return isUnlocked(); }
