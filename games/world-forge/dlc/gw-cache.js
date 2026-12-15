// hub/gw-cache.js — 素材中央仓库共享缓存层（唯一缓存：素材博物馆页与各游戏侧边栏/背包共用同一份）
// 存储位置（浏览器同源共享：同域下所有游戏、博物馆页天然是同一份，不存在各存各的）：
//   模型字节：IndexedDB「gw-hub-cache / glb」，键 = 仓库相对路径（如 packs/xxx/yyy.glb）
//   缩略图快照：Cache Storage「gw3d-hub-thumbs」，键 = 完整 URL
// 用法：
//   import { gwCache } from '<jsDelivr 或本仓库路径>/hub/gw-cache.js';
//   const buf = await gwCache.fetchGLB('packs/xxx/yyy.glb', { primary: ASSET_BASE, fallback: ASSET_FALLBACK });
//   // 命中缓存零下载；未命中走主路→兜底，取到后自动入缓存
//   await gwCache.putGLB(path, arrayBuffer);  const hit = await gwCache.getGLB(path);
//   const thumb = await gwCache.getThumb(url); await gwCache.putThumb(url, dataURL);

const DB_NAME = 'gw-hub-cache', GLB_STORE = 'glb';
export const THUMB_STORE = 'gw3d-hub-thumbs';
const MAX_ENTRY = 25 * 1024 * 1024; // 单条入缓存上限，防超大模型撑爆本机

let dbP = null;
function db() {
  if (dbP) return dbP;
  dbP = new Promise((res, rej) => {
    let rq;
    try { rq = indexedDB.open(DB_NAME, 1); } catch (e) { rej(e); return; }
    rq.onupgradeneeded = () => { try { rq.result.createObjectStore(GLB_STORE, { keyPath: 'path' }); } catch (e) {} };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error || new Error('indexedDB 打开失败'));
  });
  dbP.catch(() => { dbP = null; }); // 打开失败不缓存，下次操作自动重试
  return dbP;
}

async function getGLB(path) {
  const d = await db();
  return await new Promise((res, rej) => {
    try {
      const r = d.transaction(GLB_STORE, 'readonly').objectStore(GLB_STORE).get(path);
      r.onsuccess = () => res((r.result && r.result.buf) || null);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
}

async function putGLB(path, buf) {
  if (!buf || buf.byteLength > MAX_ENTRY) return false;
  const d = await db();
  await new Promise((res, rej) => {
    try {
      const r = d.transaction(GLB_STORE, 'readwrite').objectStore(GLB_STORE).put({ path, buf, t: Date.now() });
      r.onsuccess = () => res(true);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return true;
}

// 缓存 → 主路 → 兜底；取到后自动入缓存（入缓存失败不影响返回）
async function fetchGLB(path, opts) {
  const primary = (opts && opts.primary) || '';
  const fallback = (opts && opts.fallback) || '';
  try { const hit = await getGLB(path); if (hit) return hit; } catch (e) {}
  let buf;
  try {
    const r = await fetch(primary + '/' + path);
    if (!r.ok) throw new Error('主路 ' + r.status);
    buf = await r.arrayBuffer();
  } catch (e) {
    const r2 = await fetch(fallback + '/' + path);
    if (!r2.ok) throw new Error('资源获取失败');
    buf = await r2.arrayBuffer();
  }
  try { await putGLB(path, buf); } catch (e) {}
  return buf;
}

async function getThumb(url) {
  try {
    const c = await caches.open(THUMB_STORE);
    const hit = await c.match(url);
    if (hit) { const t = await hit.text(); if (t.startsWith('data:')) return t; }
  } catch (e) {}
  return null;
}

async function putThumb(url, dataUrl) {
  try { const c = await caches.open(THUMB_STORE); await c.put(url, new Response(dataUrl)); } catch (e) {}
}

export const gwCache = { getGLB, putGLB, fetchGLB, getThumb, putThumb, THUMB_STORE };
export default gwCache;
