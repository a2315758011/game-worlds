// dlc/asset-store.js — 资源商店 + 玩家背包（迷你世界式搭建的资源来源）
// 官方资源包：assets/packs/manifest.json（全部 CC0，随游戏分发）
// 玩家上传：复用 UGC 包（IndexedDB gw-ugc-store，UGC 页签上传）
// 背包：本机 IndexedDB（gw3d_assets/items），下载过的资源随时可摆
// 放置：kind='u:'+assetId，地图存档（kind|x|z 字符串）天然兼容，恢复地图时自动重载
// 由 index.html 在启动时动态引入；makePlaced 在模块就绪前不可用，netPlace 有兜底
// 模型字节走 hub/gw-cache.js 共享缓存层（素材博物馆页与各游戏同一份，看过/下过处处复用）

import { loadGwCache } from './asset-hub.js';

let ctx = null; // {THREE, world, pickables, groundY, toast, getPlayerPosition}
let modelLoadQueue = null, modelLoadQueueP = null;
let hotbarRefresh = null; // 素材仓库侧边栏进包后刷新物品栏（renderStoreTab 时注入）
function ensureModelLoadQueue() {
  if (modelLoadQueue) return Promise.resolve(modelLoadQueue);
  if (!modelLoadQueueP) {
    modelLoadQueueP = import('./model-streaming-queue.mjs').then(({ ModelStreamingQueue }) => {
      const touch = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches;
      modelLoadQueue = new ModelStreamingQueue({
        getPlayerPosition: () => {
          try { return ctx && typeof ctx.getPlayerPosition === 'function' ? ctx.getPlayerPosition() : { x: 0, z: 0 }; }
          catch (_) { return { x: 0, z: 0 }; }
        },
        concurrency: touch ? 1 : 2,
        batchDelayMs: 48,
        resortIntervalMs: 120
      });
      return modelLoadQueue;
    }).catch(e => { modelLoadQueueP = null; throw e; });
  }
  return modelLoadQueueP;
}
export function initAssetStore(c) {
  ctx = c;
  ensureModelLoadQueue().catch(e => console.warn('模型优先加载队列初始化失败', e));
  // 素材仓库通用接入（样板间）：右侧「素材库」拉手，秘钥开通后缩略图选模型进背包
  import('./asset-hub.js').then(({ initAssetHub }) => {
    initAssetHub({
      THREE: c.THREE,
      toast: c.toast || (() => {}),
      onPick: async it => {
        await bPut({ id: 'm_' + it.asset_id, name: it.name, icon: '🏛', src: { kind: 'museum', path: museumAssetPath(it) }, addedAt: Date.now() });
        if (hotbarRefresh) hotbarRefresh();
      },
      getOwnedIds: async () => new Set((await bAll().catch(() => [])).filter(o => String(o.id).startsWith('m_')).map(o => String(o.id).slice(2)))
    });
  }).catch(e => console.warn('素材仓库侧边栏初始化失败', e));
}
const T = () => ctx.THREE;

// ---------- 骨骼模型克隆与动画（2026-12-09：带皮肤的 GLB 用 SkeletonUtils 克隆防蒙皮错乱，放置后自动播放动画） ----------
let skCloneP = null;
function getSkClone() { // 惰性动态导入，保持本文件可被桩环境当普通脚本评估
  if (!skCloneP) skCloneP = import('./tower-defense/SkeletonUtils.js').then(m => m.clone);
  return skCloneP;
}
const mixers = []; // 放置模型的 AnimationMixer，主循环每帧 updateAssetMixers(dt) 驱动
export function updateAssetMixers(dt) {
  for (let i = mixers.length - 1; i >= 0; i--) {
    const m = mixers[i];
    if (!m.__gwG || !m.__gwG.parent) { m.stopAllAction(); mixers.splice(i, 1); continue; } // 物体被拆除/世界重建后回收
    m.update(dt);
  }
}

// ---------- 背包存储（IndexedDB） ----------
const DB_NAME = 'gw3d_assets', STORE = 'items';
let bdbP = null;
function bdb() {
  if (bdbP) return bdbP;
  bdbP = new Promise((res, rej) => {
    let rq;
    try { rq = indexedDB.open(DB_NAME, 1); } catch (e) { rej(e); return; }
    rq.onupgradeneeded = () => { try { rq.result.createObjectStore(STORE, { keyPath: 'id' }); } catch (e) {} };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error || new Error('indexedDB 打开失败'));
  });
  bdbP.catch(() => { bdbP = null; }); // 打开失败不缓存，下次操作自动重试
  return bdbP;
}
const bAll = () => bdb().then(d => new Promise((res, rej) => { try { const r = d.transaction(STORE, 'readonly').objectStore(STORE).getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
const bGet = id => bdb().then(d => new Promise((res, rej) => { try { const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
const bPut = rec => bdb().then(d => new Promise((res, rej) => { try { const r = d.transaction(STORE, 'readwrite').objectStore(STORE).put(rec); r.onsuccess = () => res(true); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
const bDel = id => bdb().then(d => new Promise((res, rej) => { try { const r = d.transaction(STORE, 'readwrite').objectStore(STORE).delete(id); r.onsuccess = () => res(true); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));

// ---------- GLB 加载（带缓存） ----------
let loaderP = null;
function getLoader() {
  if (!loaderP) loaderP = import('./tower-defense/GLTFLoader.js').then(m => new m.GLTFLoader());
  return loaderP;
}
const glbCache = new Map(); // assetId -> Promise<glb>
// 下载进度小浮条：显示实时速度与已下载量
let dlPill = null;
let activeModelDownloads = 0;
function dlPillShow(txt) {
  if (!dlPill) {
    dlPill = document.createElement('div');
    dlPill.style.cssText = 'position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:70;padding:7px 14px;border-radius:14px;border:2px solid #fff;background:#fffdf0f2;box-shadow:0 8px 20px #466b7340;font-size:12px;font-weight:700;color:#40536a;pointer-events:none';
    document.body.appendChild(dlPill);
  }
  dlPill.style.display = 'block';
  dlPill.textContent = txt;
}
function dlPillHide() { if (dlPill) dlPill.style.display = 'none'; }
const fmtB = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB';
async function fetchWithSpeed(path) {
  activeModelDownloads++;
  try {
    const r = await fetch(path);
    if (!r.ok) throw new Error('资源文件缺失');
    if (!r.body) return await r.arrayBuffer();
    const total = +(r.headers.get('content-length') || 0);
    const reader = r.body.getReader();
    const chunks = []; let got = 0; const t0 = performance.now();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      const sp = got / Math.max(.001, (performance.now() - t0) / 1000);
      const spd = sp >= 1048576 ? (sp / 1048576).toFixed(1) + ' MB/s' : Math.round(sp / 1024) + ' KB/s';
      dlPillShow('附近模型下载中（' + activeModelDownloads + '个）… ' + fmtB(got) + (total ? ' / ' + fmtB(total) : '') + ' · ' + spd);
    }
    return await new Blob(chunks).arrayBuffer();
  } finally {
    activeModelDownloads = Math.max(0, activeModelDownloads - 1);
    if (activeModelDownloads) dlPillShow('附近模型下载中（' + activeModelDownloads + '个）…');
    else dlPillHide();
  }
}
async function loadAssetGlb(rec) {
  if (glbCache.has(rec.id)) return glbCache.get(rec.id);
  const p = (async () => {
    let buf;
    if (rec.src && rec.src.kind === 'official') {
      const path = 'assets/packs/' + encodeURIComponent(rec.src.pack) + '/' + rec.src.file.split('/').map(encodeURIComponent).join('/');
      const cache = await loadGwCache().catch(() => null);
      if (cache) { try { const hit = await cache.getGLB('local/' + path); if (hit) buf = hit; } catch (e) {} }
      if (!buf) {
        buf = await fetchWithSpeed(path);
        if (cache) cache.putGLB('local/' + path, buf).catch(() => {});
      }
    } else if (rec.src && rec.src.kind === 'museum') {
      // 素材博物馆编号直达：从 game-assets 中央仓库取，GitHub raw 主路 + jsDelivr 兜底（与博物馆页同款双路）
      // 优先共享缓存层（与素材博物馆页/侧边栏同一份），命中零下载
      const cache = await loadGwCache().catch(() => null);
      if (cache) { try { const hit = await cache.getGLB(rec.src.path); if (hit) buf = hit; } catch (e) {} }
      if (!buf) {
        try { buf = await fetchWithSpeed(MUSEUM_BASE + '/' + rec.src.path); }
        catch (e) { buf = await fetchWithSpeed(MUSEUM_FALLBACK + '/' + rec.src.path); }
        if (cache) cache.putGLB(rec.src.path, buf).catch(() => {});
      }
    } else {
      const { UgcStore } = await import('../ugc/ugc-core.js');
      const pack = await new UgcStore().get(rec.src.packId);
      const f = pack && pack.files && pack.files.get(rec.src.file);
      if (!f) throw new Error('上传包里找不到该模型');
      if (f instanceof Blob) buf = await f.arrayBuffer();
      else if (f instanceof ArrayBuffer) buf = f;
      else buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength);
    }
    const loader = await getLoader();
    return await new Promise((ok, err) => { try { loader.parse(buf, '', ok, err); } catch (e) { err(e); } });
  })();
  glbCache.set(rec.id, p);
  p.catch(() => glbCache.delete(rec.id));
  return p;
}

// 尺寸归一：最长边收到目标尺寸（默认 1.7，约一格），底部贴地
function fitModel(root, target) {
  const box = new (T().Box3)().setFromObject(root);
  if (box.isEmpty()) return;
  const size = box.getSize(new (T().Vector3)());
  const maxD = Math.max(size.x, size.y, size.z) || 1;
  root.scale.multiplyScalar((target || 1.7) / maxD);
  box.setFromObject(root);
  root.position.y -= (box.min.y || 0);
}

// ---------- 放置（netPlace/placeAt 调用，同步返回占位组，模型异步挂载） ----------
let phGeo = null, phMat = null; // 占位块共享几何体/材质（标记 shared，不随放置/拆除反复建删）
async function loadPlacedModel(job) {
  const g = job.group;
  if (!g.parent) return null;
  const rec = await bGet(job.id);
  if (!rec || !g.parent) return null;
  const glb = await loadAssetGlb(rec);
  if (!g.parent) return null;
  // 带骨骼/动画的模型必须用 SkeletonUtils 克隆（clone(true) 会共享原骨架导致蒙皮错乱）
  let hasSk = !!(glb.animations && glb.animations.length);
  if (!hasSk) glb.scene.traverse(n => { if (n.isSkinnedMesh) hasSk = true; });
  const root = hasSk ? await getSkClone().then(fn => fn(glb.scene)) : glb.scene.clone(true);
  if (!g.parent) return null; // 加载期间对象可能已被清空/拆除
  fitModel(root, rec.src && rec.src.scale);
  root.traverse(n => { if (n.geometry) n.geometry.userData.shared = true; });
  g.add(root);
  if (glb.animations && glb.animations.length) {
    try {
      const mixer = new (T().AnimationMixer)(root);
      const clip = glb.animations.find(a => /idle|待机/i.test(a.name)) || glb.animations[0];
      mixer.clipAction(clip).play();
      mixer.__gwG = g;
      mixers.push(mixer);
    } catch (e) { console.warn('放置动画启动失败', e); }
  }
  const p = g.getObjectByName('bpPlaceholder'); if (p) p.visible = false;
  return root;
}

export function makePlaced(kind, x, z) {
  const g = new (T().Group)();
  g.position.set(x, ctx.groundY ? ctx.groundY(x, z) : 0, z);
  g.userData.kind = kind; g.userData.dynamic = true;
  // 占位块立即显示；附近真实模型优先加载，远处继续排队
  if (!phGeo) { phGeo = new (T().BoxGeometry)(.7, .7, .7); phGeo.userData.shared = true; phMat = new (T().MeshBasicMaterial)({ color: 0x9ecbff, transparent: true, opacity: .35 }); phMat.userData.shared = true; }
  const ph = new (T().Mesh)(phGeo, phMat);
  ph.name = 'bpPlaceholder'; ph.position.y = .35; g.add(ph);
  ctx.world.add(g); ctx.pickables.push(g);
  const job = { id: kind.slice(2), x, z, group: g, isValid: () => !!g.parent };
  ensureModelLoadQueue().then(queue => queue.enqueue(job, loadPlacedModel)).catch(e => {
    if (g.parent && ctx.toast) ctx.toast('资源加载失败：' + (e && e.message));
  });
  return g;
}

// ---------- 底部物品栏扩展（背包资源槽位，迷你世界式：限量插入背包格之前） ----------
export function renderHotbarExtras(hotbarEl, placeKind, onPick, maxSlots = 3) {
  if (!ctx) return;
  bAll().then(list => {
    const bagBtn = hotbarEl.querySelector('#bagSlotBtn');
    list.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0)).slice(0, maxSlots).forEach(rec => {
      const k = 'u:' + rec.id;
      const d = document.createElement('div');
      d.className = 'slot' + (placeKind === k ? ' sel' : '');
      d.innerHTML = `${esc(rec.icon) || '📦'}<span class="cnt">∞</span>`;
      d.title = rec.name + '（背包资源）';
      d.onclick = () => onPick(k, rec.name);
      bagBtn ? hotbarEl.insertBefore(d, bagBtn) : hotbarEl.appendChild(d);
    });
  }).catch(() => {});
}

// ---------- 资源页签 UI ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtSize = n => n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : (n / 1024).toFixed(0) + 'KB';
const BTN = 'padding:4px 9px;border-radius:8px;border:1px solid #cbd5dd;background:#fff;cursor:pointer;font-size:11px;color:#40536a';
const BAG_PAGE = 24; // 迷你世界式：背包翻页，每页件数
let bagPage = 0;

let manifestP = null;
function loadManifest() {
  if (!manifestP) manifestP = fetch('assets/packs/manifest.json').then(r => { if (!r.ok) throw new Error('清单加载失败'); return r.json(); }).catch(e => { manifestP = null; throw e; }); // 失败不缓存，下次打开自动重试
  return manifestP;
}

// ---------- 素材博物馆编号直达（2026-12-14）：在博物馆看中哪件，报永久编号直接进背包 ----------
// 编号库取 game-assets 中央仓库 packs/registry.json（main 分支，博物馆上新后编号即时可用），内存缓存本次会话
const MUSEUM_BASE = 'https://raw.githubusercontent.com/a2315758011/game-assets/main';
const MUSEUM_FALLBACK = 'https://cdn.jsdelivr.net/gh/a2315758011/game-assets@main';
let museumRegP = null;
function loadMuseumRegistry() {
  if (!museumRegP) museumRegP = (async () => {
    let r;
    try { r = await fetch(MUSEUM_BASE + '/packs/registry.json'); if (!r.ok) throw 0; }
    catch (e) { r = await fetch(MUSEUM_FALLBACK + '/packs/registry.json'); }
    if (!r.ok) throw new Error('编号库加载失败');
    const d = await r.json();
    if (!d || !Array.isArray(d.items) || !d.items.length) throw new Error('编号库为空');
    return d.items;
  })().catch(e => { museumRegP = null; throw e; }); // 失败不缓存，下次重试
  return museumRegP;
}
const museumNormId = s => String(s || '').trim().replace(/^#+/, '').replace(/\s+/g, '');
async function museumLookup(rawId) {
  const items = await loadMuseumRegistry();
  const nid = museumNormId(rawId);
  let hits = items.filter(it => String(it.asset_id) === nid);
  if (!hits.length && /^\d+$/.test(nid)) hits = items.filter(it => String(it.asset_id) === nid.padStart(3, '0')); // 兼容少打前导零：1 → 001
  return { nid, hits };
}
function museumAssetPath(it) { // registry 三种条目：pack_dir+相对路径 / 仓库根相对全路径 / vfx 贴图（不可放置，已在上游过滤）
  return it.pack_dir ? 'packs/' + it.pack_dir + '/' + it.file : it.file;
}

export async function renderStoreTab(body, ui) {
  if (!ctx) { body.innerHTML = '<div class="panelTip">资源模块未就绪</div>'; return; }
  if (ui && ui.refreshHotbar) hotbarRefresh = ui.refreshHotbar;
  const owned = await bAll().catch(() => []);
  const ownedIds = new Set(owned.map(o => o.id));
  let h = '';

  // 博物馆编号直达
  h += '<div style="font-size:12px;font-weight:700;margin:2px 0 6px">🏛 博物馆编号直达 <span style="font-weight:400;color:#8aa0ae">（在素材博物馆看中哪件，报编号直接进背包）</span></div>'
    + '<div style="display:flex;gap:6px;margin-bottom:8px">'
    + '<input id="museumIdInput" inputmode="numeric" placeholder="输入博物馆编号，如 001" style="flex:1;min-width:0;padding:6px 9px;border-radius:8px;border:1px solid #cbd5dd;font-size:12px">'
    + '<button data-museumdl type="button" style="' + BTN + ';border-color:#68c879;background:#79d887;color:#fff;font-weight:700">进背包</button></div>';

  // 背包
  h += '<div style="font-size:12px;font-weight:700;margin:2px 0 6px">🎒 我的背包 <span style="font-weight:400;color:#8aa0ae">（' + owned.length + ' 件，存本机）</span></div>';
  if (!owned.length) {
    h += '<div class="panelTip">背包还是空的，从下面的资源包挑几件下载吧。下载后点「选中放置」，再点地面就摆上去了。</div>';
  } else {
    const pages = Math.max(1, Math.ceil(owned.length / BAG_PAGE));
    if (bagPage >= pages) bagPage = pages - 1;
    if (bagPage < 0) bagPage = 0;
    const slice = owned.slice(bagPage * BAG_PAGE, bagPage * BAG_PAGE + BAG_PAGE);
    h += '<div class="grid">';
    slice.forEach(rec => {
      h += `<div class="item"><span class="ic">${rec.icon || '📦'}</span><div class="nm">${esc(rec.name)}</div>
        <button data-bp="${esc(rec.id)}" type="button" style="${BTN};margin-top:4px">选中放置</button>
        <button data-bprm="${esc(rec.id)}" type="button" style="${BTN};margin-top:4px">移除</button></div>`;
    });
    h += '</div>';
    if (pages > 1) {
      h += '<div style="display:flex;align-items:center;justify-content:center;gap:10px;margin:8px 0">'
        + `<button data-bpnav="-1" type="button" style="${BTN}" ${bagPage <= 0 ? 'disabled' : ''}>◀ 上一页</button>`
        + `<span style="font-size:12px;color:#52706e">第 ${bagPage + 1} / ${pages} 页 · 共 ${owned.length} 件</span>`
        + `<button data-bpnav="1" type="button" style="${BTN}" ${bagPage >= pages - 1 ? 'disabled' : ''}>下一页 ▶</button></div>`;
    }
  }

  // 官方资源包
  h += '<div style="font-size:12px;font-weight:700;margin:12px 0 6px;border-top:1px dashed #cbd5dd;padding-top:10px">🛍 官方资源包 <span style="font-weight:400;color:#8aa0ae">（开源授权，随游戏自带）</span></div>';
  try {
    const mf = await loadManifest();
    (mf.packs || []).forEach(pack => {
      const items = pack.items || [];
      const allOwned = items.every(it => ownedIds.has('u_' + pack.id + '_' + it.id));
      h += `<div style="background:#f4f7e8;border-radius:10px;padding:8px;margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><b style="font-size:12px">${pack.icon || '📦'} ${esc(pack.name)}</b>
        <span style="font-size:10px;color:#8aa0ae">${esc(pack.license || 'CC0')} · ${items.length}件</span>
        <button data-packdl="${esc(pack.id)}" type="button" style="${BTN};margin-left:auto" ${allOwned ? 'disabled' : ''}>${allOwned ? '已全入背包' : '一键下载'}</button></div>
        ${pack.desc ? `<div style="font-size:10px;color:#8aa0ae;margin:3px 0">${esc(pack.desc)}</div>` : ''}
        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px">`;
      items.forEach(it => {
        const gid = 'u_' + pack.id + '_' + it.id;
        const has = ownedIds.has(gid);
        h += `<button data-dl="${esc(pack.id)}|${esc(it.id)}" type="button" style="${BTN};${has ? 'opacity:.55' : 'border-color:#68c879;background:#79d887;color:#fff'}">${has ? '✓' : '＋'}${esc(it.name)}</button>`;
      });
      h += '</div></div>';
    });
  } catch (e) {
    h += '<div class="panelTip">资源包清单加载失败：' + esc(e && e.message) + '</div>';
  }

  // 玩家上传（UGC）
  h += '<div style="font-size:12px;font-weight:700;margin:12px 0 6px;border-top:1px dashed #cbd5dd;padding-top:10px">📤 玩家上传 <span style="font-weight:400;color:#8aa0ae">（在「UGC」页签上传 .zip 资源包后，这里可加入背包）</span></div>';
  try {
    const { UgcStore } = await import('../ugc/ugc-core.js');
    const packs = await new UgcStore().list();
    const withModels = packs.filter(p => p.manifest && Array.isArray(p.manifest.models) && p.manifest.models.length);
    if (!withModels.length) {
      h += '<div class="panelTip">还没有可用的上传模型。去「UGC」页签上传一个 .zip 资源包（内含 GLB 模型），就能加进背包拿来建图。</div>';
    } else {
      withModels.forEach(rec => {
        h += `<div style="background:#f4f7e8;border-radius:10px;padding:8px;margin-bottom:8px">
          <b style="font-size:12px">📦 ${esc(rec.name || rec.id)}</b><span style="font-size:10px;color:#8aa0ae"> · ${esc(rec.author || '玩家')} · ${esc(rec.license || '授权见包')}</span>
          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px">`;
        (rec.manifest.models || []).forEach(m => {
          const gid = 'g_' + rec.id + '_' + String(m.file).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
          const has = ownedIds.has(gid);
          h += `<button data-ugcdl="${esc(rec.id)}|${esc(m.file)}" type="button" style="${BTN};${has ? 'opacity:.55' : 'border-color:#68c879;background:#79d887;color:#fff'}">${has ? '✓' : '＋'}${esc(m.name || m.file.split('/').pop())}</button>`;
        });
        h += '</div></div>';
      });
    }
  } catch (e) {
    h += '<div class="panelTip">上传列表读取失败：' + esc(e && e.message) + '</div>';
  }

  h += '<div class="panelTip">放置：点「选中放置」或底部物品栏的资源槽 → 点地面；一格一样，拆除选中的物体即可移除。地图存档会记住你摆的资源。</div>';
  body.innerHTML = h;

  const refresh = () => renderStoreTab(body, ui);
  body.querySelectorAll('[data-museumdl]').forEach(el => el.onclick = async () => {
    const input = body.querySelector('#museumIdInput');
    const raw = input && input.value;
    if (!museumNormId(raw)) { ui.toast('请先输入博物馆编号'); return; }
    const oldTxt = el.textContent;
    el.disabled = true; el.textContent = '…';
    try {
      ui.toast('编号库加载中…');
      const { nid, hits } = await museumLookup(raw);
      if (!hits.length) throw new Error('编号库中没有 #' + nid);
      const glbHits = hits.filter(it => /\.glb$/i.test(it.file || '')); // 暂只支持 GLB 模型；贴图/音效/特效类编号提示不可放置
      if (!glbHits.length) throw new Error('#' + nid + ' 是贴图/音效/特效类素材，暂不能放进游戏');
      const it = glbHits[0]; // 极少数重号编号取第一个 GLB（与博物馆展陈顺序一致）
      const gid = 'm_' + it.asset_id;
      await bPut({ id: gid, name: it.name, icon: '🏛', src: { kind: 'museum', path: museumAssetPath(it) }, addedAt: Date.now() });
      ui.toast('「' + it.name + '」已进背包'); ui.refreshHotbar(); refresh();
    } catch (e) { ui.toast('编号直达失败：' + (e && e.message)); }
    finally { el.disabled = false; el.textContent = oldTxt; }
  });
  body.querySelectorAll('[data-bpnav]').forEach(el => el.onclick = () => {
    bagPage += Number(el.dataset.bpnav); refresh();
  });
  body.querySelectorAll('[data-bp]').forEach(el => el.onclick = () => {
    ui.setPlaceKind('u:' + el.dataset.bp);
  });
  body.querySelectorAll('[data-bprm]').forEach(el => el.onclick = async () => {
    await bDel(el.dataset.bprm).catch(() => {});
    ui.refreshHotbar(); refresh();
  });
  body.querySelectorAll('[data-dl]').forEach(el => el.onclick = async () => {
    const [packId, itemId] = el.dataset.dl.split('|');
    try {
      const mf = await loadManifest();
      const pack = (mf.packs || []).find(p => p.id === packId); if (!pack) throw new Error('找不到资源包');
      const it = (pack.items || []).find(x => x.id === itemId); if (!it) throw new Error('找不到资源项');
      await bPut({ id: 'u_' + pack.id + '_' + it.id, name: it.name, icon: it.icon || '📦', src: { kind: 'official', pack: pack.id, file: it.file, scale: it.scale, y: it.y }, addedAt: Date.now() });
      ui.toast('「' + it.name + '」已进背包'); ui.refreshHotbar(); refresh();
    } catch (e) { ui.toast('下载失败：' + (e && e.message)); }
  });
  body.querySelectorAll('[data-packdl]').forEach(el => el.onclick = async () => {
    try {
      const mf = await loadManifest();
      const pack = (mf.packs || []).find(p => p.id === el.dataset.packdl); if (!pack) throw new Error('找不到资源包');
      const ownedNow = new Set((await bAll().catch(() => [])).map(o => o.id));
      for (const it of (pack.items || [])) {
        const gid = 'u_' + pack.id + '_' + it.id;
        if (!ownedNow.has(gid)) await bPut({ id: gid, name: it.name, icon: it.icon || '📦', src: { kind: 'official', pack: pack.id, file: it.file, scale: it.scale, y: it.y }, addedAt: Date.now() });
      }
      ui.toast('「' + pack.name + '」整包已进背包'); ui.refreshHotbar(); refresh();
    } catch (e) { ui.toast('下载失败：' + (e && e.message)); }
  });
  body.querySelectorAll('[data-ugcdl]').forEach(el => el.onclick = async () => {
    const v = el.dataset.ugcdl, sep = v.indexOf('|'), packId = v.slice(0, sep), file = v.slice(sep + 1);
    try {
      const { UgcStore } = await import('../ugc/ugc-core.js');
      const rec = await new UgcStore().get(packId); if (!rec) throw new Error('找不到上传包');
      const m = (rec.manifest.models || []).find(x => x.file === file);
      const gid = 'g_' + rec.id + '_' + String(file).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
      await bPut({ id: gid, name: (m && m.name) || file.split('/').pop(), icon: '📦', src: { kind: 'ugc', packId: rec.id, file }, addedAt: Date.now() });
      ui.toast('已加入背包'); ui.refreshHotbar(); refresh();
    } catch (e) { ui.toast('加入失败：' + (e && e.message)); }
  });
}
