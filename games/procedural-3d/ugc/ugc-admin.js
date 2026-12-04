// GW-UGC 管理控制台 + 收藏 + 完整设计提取 + 下载管理
// 依赖 ugc-core.js（解析/存储/预览/校验）；UI 风格与 dlc/tower-defense/admin.js 一致
import * as THREE from '../three.module.min.js';
import { GLTFLoader } from '../dlc/tower-defense/GLTFLoader.js';
import { parseUgcZip, UgcStore, computeSha256, makeUgcPreview, TYPES } from './ugc-core.js';
import { inspectPack, reportHtml } from './ugc-inspect.js';

const LS_CATALOG = 'gw3d_ugc_catalog';   // 房间公共目录（联机同步）
const LS_DLREC = 'gw3d_ugc_dlrec';       // 下载记录（localStorage 存 JSON，量小够用）
const PACK_BASE = 'ugc/packs/';          // 包文件静态托管目录（管理员发布后提交进仓库）

let ctx = null; // {pub,isAdmin,toast,lsGet,lsSet,myName}
let store = new UgcStore();
let sub = 'lib';
let pv = null; // 当前预览 {dispose}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtSize = n => n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : (n / 1024).toFixed(0) + 'KB';

// ---------- 收藏 / 下载记录（localStorage，结构简单量小） ----------
function favs() { return ctx.lsGet('gw3d_ugc_favs', []) || []; }
function toggleFav(id) {
  let f = favs();
  if (f.includes(id)) f = f.filter(x => x !== id); else f.push(id);
  ctx.lsSet('gw3d_ugc_favs', JSON.stringify(f));
  return f.includes(id);
}
function removeFav(id) { // 删除资源包时同步清理收藏，避免收藏页残留死条目
  if (!favs().includes(id)) return;
  ctx.lsSet('gw3d_ugc_favs', JSON.stringify(favs().filter(x => x !== id)));
}
function dlRecs() { return ctx.lsGet(LS_DLREC, []) || []; }
function addDlRec(rec) {
  const r = dlRecs(); r.unshift(rec);
  if (r.length > 200) r.length = 200;
  ctx.lsSet(LS_DLREC, r);
}

// ---------- ZIP 打包（store 模式，用于完整设计提取） ----------
function buildZip(entries) { // entries: [{name, data:Uint8Array}]
  const enc = new TextEncoder(), chunks = [], central = [];
  let off = 0;
  const tbl = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 8); t[n] = c; } return t; })();
  const crc32 = d => { let c = 0xffffffff; for (const b of d) c = tbl[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  for (const e of entries) {
    const nb = enc.encode(e.name), crc = crc32(e.data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(8, 0, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, e.data.length, true); lh.setUint32(22, e.data.length, true);
    lh.setUint16(26, nb.length, true);
    chunks.push(new Uint8Array(lh.buffer), nb, e.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, e.data.length, true); ch.setUint32(24, e.data.length, true);
    ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), nb);
    off += 30 + nb.length + e.data.length;
  }
  const cs = central.reduce((s, c) => s + c.length, 0);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true); eocd.setUint16(8, entries.length, true); eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cs, true); eocd.setUint32(16, off, true);
  return new Blob([...chunks, ...central, new Uint8Array(eocd.buffer)], { type: 'application/zip' });
}

// ---------- 完整设计提取 ----------
async function extractFullDesign(pack) {
  // 收集：manifest + 全部文件 + 依赖清单 + 授权 + 版本 + 预览；缺依赖明确报错
  const missing = [];
  const deps = pack.manifest.deps || [];
  for (const d of deps) { if (!(await store.get(d))) missing.push(d); }
  const entries = [{ name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(pack.manifest, null, 2)) }];
  for (const [name, data] of pack.files) entries.push({ name, data: data instanceof Uint8Array ? data : new Uint8Array(data) });
  entries.push({ name: 'META.json', data: new TextEncoder().encode(JSON.stringify({
    exportedAt: Date.now(), exportedBy: ctx.myName || '匿名', packId: pack.id, version: pack.version,
    sha256: pack.sha256, license: pack.manifest.license || '未声明', author: pack.manifest.author || '未知',
    missingDeps: missing,
  }, null, 2)) });
  if (missing.length) ctx.toast('警告：缺少依赖 ' + missing.join(', ') + '，导出包不完整');
  return { blob: buildZip(entries), missing };
}

// ---------- 下载 ----------
async function downloadPack(pack, via) {
  const { blob, missing } = await extractFullDesign(pack);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = (pack.name || 'ugc') + '.ugc.zip';
  document.body.appendChild(a); a.click(); a.remove();
  addDlRec({
    who: ctx.myName || '我', name: pack.name, resId: pack.id, version: pack.version,
    time: Date.now(), size: blob.size, url: url.slice(0, 64) + '…（会话内有效）',
    save: '浏览器默认下载目录', status: '成功', sha: pack.sha256 ? pack.sha256.slice(0, 12) + '…' : '未计算',
    via, missing: missing.length ? missing.join(',') : '',
  });
  ctx.toast('已开始下载（保存到浏览器默认下载目录）');
}

// ---------- 从公共目录下载安装（静态托管 + 哈希校验闭环） ----------
async function downloadAndInstall(c, el) {
  if (!c.url) { ctx.toast('该资源的包文件还没上传，请联系管理员'); return; }
  try {
    const res = await fetch(c.url);
    if (!res.ok) { ctx.toast('下载失败：HTTP ' + res.status); return; }
    const blob = await res.blob();
    const sha = await computeSha256(blob);
    if (c.sha256 && sha !== c.sha256) {
      addDlRec({ who: ctx.myName || '我', name: c.name, resId: c.id, version: c.version, time: Date.now(), size: blob.size, url: c.url, save: '未安装', status: '哈希不符', sha: sha.slice(0, 12) + '…', via: '公共目录' });
      ctx.toast('哈希校验失败，已拒绝安装（文件与发布版不一致）');
      if (el) renderLib(el);
      return;
    }
    const parsed = await parseUgcZip(blob);
    if (parsed.errors.length) { ctx.toast('解析失败：' + parsed.errors[0]); return; }
    await store.put({ manifest: parsed.manifest, files: parsed.files, sha256: sha });
    addDlRec({ who: ctx.myName || '我', name: c.name, resId: c.id, version: c.version, time: Date.now(), size: blob.size, url: c.url, save: '已安装到资源库', status: '成功', sha: sha.slice(0, 12) + '…', via: '公共目录' });
    ctx.toast('已安装：' + parsed.manifest.name);
  } catch (err) { ctx.toast('下载安装失败：' + err.message); }
  if (el) renderLib(el);
}

// ---------- 渲染 ----------
function renderUgc(body) {
  const isAdmin = ctx.isAdmin();
  const tabs = [['lib', '资源库'], ['fav', '收藏'], ['dl', '下载']];
  body.innerHTML = `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px">${
    tabs.map(t => `<button data-sub="${t[0]}" style="padding:4px 10px;border-radius:8px;border:1px solid #cbd5dd;background:${sub === t[0] ? '#7ab648' : '#fff'};font-size:12px">${t[1]}</button>`).join('')}</div>
    <div id="ugcBody"></div>`;
  body.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { sub = b.dataset.sub; renderUgc(body); });
  ({ lib: renderLib, fav: renderFav, dl: renderDl })[sub](body.querySelector('#ugcBody'));
}

async function renderLib(el) {
  const isAdmin = ctx.isAdmin();
  let h = `<div style="margin:6px 0"><label style="padding:6px 14px;border-radius:8px;background:#7ab648;color:#fff;cursor:pointer">📦 上传资源包 (.zip)<input type="file" id="ugcUp" accept=".zip" style="display:none"></label>
    <span style="font-size:11px;color:#789;margin-left:6px">GW-UGC 规范：ZIP 内含 manifest.json + 模型/动画/特效</span></div><div id="ugcList"></div>`;
  el.innerHTML = h;
  const list = el.querySelector('#ugcList');
  const packs = await store.list();
  const catalog = getCatalog();
  if (!packs.length && !catalog.length) list.innerHTML = '<div class="panelTip">还没有资源包。上传一个 GW-UGC zip，或从下方公共目录下载。</div>';
  packs.forEach(p => {
    const pubd = catalog.some(c => c.id === p.id && c.version === p.version);
    const faved = favs().includes(p.id);
    let btns = `<button data-pv="${p.id}">预览</button><button data-fav="${p.id}">${faved ? '★ 已藏' : '☆ 收藏'}</button><button data-dlx="${p.id}">下载</button>`;
    if (isAdmin) btns += `<button data-pub="${p.id}">${pubd ? '下架' : '发布'}</button><button data-rm="${p.id}">删</button>`;
    el.querySelector('#ugcList').insertAdjacentHTML('beforeend', `<div class="skinrow">
      <div class="sw" style="background:#5b7fa6;display:flex;align-items:center;justify-content:center">📦</div>
      <div class="info"><b>${esc(p.name)}</b>${pubd ? ' <span style="color:#7ab648;font-size:11px">已发布</span>' : ''}
        <div>${esc(p.type)} · ${esc(p.author || '未知')} · v${p.version} · ${esc(p.license || '授权未声明')}</div></div>
      <div>${btns}</div></div>`);
  });
  el.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => previewPack(b.dataset.pv));
  el.querySelectorAll('[data-fav]').forEach(b => b.onclick = async () => { toggleFav(b.dataset.fav); renderLib(el); });
  el.querySelectorAll('[data-dlx]').forEach(b => b.onclick = async () => { const p = await store.get(b.dataset.dlx); if (p) downloadPack(p, '手动'); });
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { if (!confirm('删除该资源包？')) return; await store.delete(b.dataset.rm); removeFav(b.dataset.rm); renderLib(el); });
  el.querySelectorAll('[data-pub]').forEach(b => b.onclick = async () => {
    const p = await store.get(b.dataset.pub); if (!p) return;
    // GW-UGC 2.0 发布闸门：体检有不兼容项的包禁止发布，不给玩家跑不起来的资源
    const gate = inspectPack(p.manifest, p.files instanceof Map ? p.files : new Map(p.files || []));
    if (gate.plan.incompatible.length) { ctx.toast('拒绝发布：' + gate.plan.incompatible[0]); showInspectReport(p, gate); return; }
    const catalog = getCatalog();
    const i = catalog.findIndex(c => c.id === p.id);
    if (i >= 0 && catalog[i].version === p.version) { catalog.splice(i, 1); ctx.toast('已下架'); }
    else {
      if (i >= 0) catalog.splice(i, 1);
      // store.get 返回的 files 是 Map，不能直接 .reduce（旧写法在此抛 TypeError 致发布失效）
      const filesArr = p.files instanceof Map ? Array.from(p.files.values()) : (p.files || []);
      const packSize = filesArr.reduce((s, d) => s + ((d && d.length) || 0), 0);
      catalog.unshift({ id: p.id, name: p.name, version: p.version, author: p.author, type: p.type, size: packSize, sha256: p.sha256, url: PACK_BASE + p.id + '-' + p.version + '.zip', at: Date.now() });
      ctx.toast('已发布到房间公共目录');
      // 发布即导出包文件：交给管理员放进 ugc/packs/ 后，其他玩家才能真正下载
      try {
        const { blob } = await extractFullDesign(p);
        const url2 = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url2; a.download = p.id + '-' + p.version + '.zip';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url2), 30000);
        ctx.toast('包文件已导出（' + a.download + '），交给管理员放入 ugc/packs/ 即可完成分发');
      } catch (e) { ctx.toast('包文件导出失败：' + e.message); }
    }
    setCatalog(catalog); renderLib(el);
  });
  el.querySelector('#ugcUp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const parsed = await parseUgcZip(f);
      if (parsed.errors.length) { ctx.toast('解析失败：' + parsed.errors[0]); return; }
      const sha = await computeSha256(f);
      // 重新导入校验：同 id 同版本已在公共目录发布过时，哈希必须一致（防篡改/传错包）
      const pubd = getCatalog().find(c => c.id === parsed.manifest.id && c.version === parsed.manifest.version && c.sha256);
      if (pubd && pubd.sha256 !== sha) { ctx.toast('已拒绝：与公共目录已发布版本的哈希不一致（可能被篡改或传错包）'); return; }
      const rec = await store.put({ manifest: parsed.manifest, files: parsed.files, sha256: sha });
      // GW-UGC 2.0：上传即体检——盘点资源、发现问题、给出修复计划（不只看上传成功）
      const insp = inspectPack(parsed.manifest, parsed.files);
      const bad = insp.plan.incompatible.length;
      ctx.toast('上传成功：' + rec.name + (bad ? '（体检发现不兼容问题，看资源库里的报告）' : ''));
      showInspectReport(rec, insp);
      renderLib(el);
    } catch (err) { ctx.toast('上传失败：' + err.message); }
  };
  // 公共目录里尚未安装的资源（其他玩家发布、本机没有的）
  const localIds = new Set(packs.map(p => p.id));
  const remote = catalog.filter(c => !localIds.has(c.id));
  if (remote.length) {
    list.insertAdjacentHTML('beforeend', '<div style="font-size:12px;color:#789;margin:10px 0 4px">公共目录（其他玩家发布）</div>');
    remote.forEach(c => {
      const dl = c.url ? `<button data-rdl="${esc(c.id)}">⬇ 下载安装</button>` : '<span style="font-size:11px;color:#b58900">包文件待管理员上传</span>';
      list.insertAdjacentHTML('beforeend', `<div class="skinrow">
        <div class="sw" style="background:#8aa8c8;display:flex;align-items:center;justify-content:center">🌐</div>
        <div class="info"><b>${esc(c.name)}</b>
          <div>${esc(c.type)} · ${esc(c.author || '未知')} · v${esc(c.version)} · ${esc(c.license || '授权未声明')} · ${fmtSize(c.size || 0)}</div></div>
        <div>${dl}</div></div>`);
    });
    list.querySelectorAll('[data-rdl]').forEach(b => b.onclick = () => {
      const c = catalog.find(x => x.id === b.dataset.rdl);
      if (c) downloadAndInstall(c, el);
    });
  }
}

// ---------- 资源体检报告弹层（GW-UGC 2.0 适配中心） ----------
function showInspectReport(pack, insp) {
  if (pv) { pv.dispose(); pv = null; }
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(10,20,30,.92);display:flex;flex-direction:column';
  ov.innerHTML = `<div style="display:flex;gap:6px;align-items:center;padding:8px 10px;color:#fff"><b>资源体检：${esc(pack.name)}</b><span style="flex:1"></span><button id="ugcInspX">知道了</button></div>
    <div style="flex:1;overflow:auto;background:#fff;margin:0 10px 10px;border-radius:10px;padding:10px">
      <div style="font-size:12px;color:#567">模型 ${insp.inventory.models.length} · 动画 ${insp.inventory.animations.length} · 图标 ${insp.inventory.icons.length} · 音频 ${insp.inventory.audio.length} · 特效 ${insp.inventory.effects.length} · 交互 ${insp.inventory.interactions.length}</div>
      ${reportHtml(insp, esc)}
    </div>`;
  document.body.appendChild(ov);
  ov.querySelector('#ugcInspX').onclick = () => ov.remove();
}

async function previewPack(id) {
  const p = await store.get(id); if (!p) return;
  const glbEntry = [...p.files.keys()].find(k => k.endsWith('.glb'));
  if (!glbEntry) { ctx.toast('包内没有 GLB 模型可预览'); return; }
  if (pv) { pv.dispose(); pv = null; }
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(10,20,30,.92);display:flex;flex-direction:column';
  ov.innerHTML = `<div style="display:flex;gap:6px;align-items:center;padding:8px 10px;color:#fff"><b>预览：${esc(p.name)}</b><span style="flex:1"></span><button id="ugcPvX">关闭</button></div><div id="ugcPvC" style="flex:1;position:relative"></div>`;
  document.body.appendChild(ov);
  ov.querySelector('#ugcPvX').onclick = () => { if (pv) { pv.dispose(); pv = null; } ov.remove(); };
  pv = makeUgcPreview({ container: ov.querySelector('#ugcPvC'), THREE, GLTFLoader }, p.files.get(glbEntry));
}

async function renderFav(el) {
  let f = favs();
  // 渲染时清理死条目：收藏里已不存在的包（如旧版本遗留）直接移除，不再静默跳过
  const dead = [];
  for (const id of f) { if (!(await store.get(id))) dead.push(id); }
  if (dead.length) {
    f = f.filter(x => !dead.includes(x));
    ctx.lsSet('gw3d_ugc_favs', JSON.stringify(f));
  }
  let h = '<div class="panelTip">收藏后可随时回来查看、提取完整设计或下载。</div>';
  if (!f.length) h += '<div class="panelTip">还没有收藏。</div>';
  el.innerHTML = h + '<div id="favList"></div>';
  const list = el.querySelector('#favList');
  for (const id of f) {
    const p = await store.get(id); if (!p) continue;
    list.insertAdjacentHTML('beforeend', `<div class="skinrow">
      <div class="sw" style="background:#f0e6c8;display:flex;align-items:center;justify-content:center">⭐</div>
      <div class="info"><b>${esc(p.name)}</b><div>${esc(p.type)} · v${p.version} · ${esc(p.author || '')}</div></div>
      <div><button data-pv="${id}">预览</button><button data-exp="${id}">获取完整设计</button><button data-dlx="${id}">下载</button><button data-unf="${id}">取消</button></div></div>`);
    list.querySelectorAll(`[data-pv="${id}"]`)[0].onclick = () => previewPack(id);
    list.querySelectorAll(`[data-exp="${id}"]`)[0].onclick = async () => {
      const { missing } = await extractFullDesign(p);
      ctx.toast(missing.length ? '导出完成，但缺少依赖：' + missing.join(', ') : '完整设计已导出并开始下载');
    };
    list.querySelectorAll(`[data-dlx="${id}"]`)[0].onclick = () => downloadPack(p, '收藏下载');
    list.querySelectorAll(`[data-unf="${id}"]`)[0].onclick = () => { toggleFav(id); renderFav(el); };
  }
}

function renderDl(el) {
  const recs = dlRecs();
  let h = '<div class="panelTip">每次下载都有记录；浏览器安全限制拿不到绝对路径时，如实显示「浏览器默认下载目录」。</div>';
  if (ctx.isAdmin()) h += '<div style="font-size:12px;margin:4px 0;color:#789">管理员视角：可看到所有下载记录。</div>';
  if (!recs.length) h += '<div class="panelTip">还没有下载记录。</div>';
  else {
    h += '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:11px"><tr style="background:#eef2f5"><th style="padding:4px">时间</th><th>资源</th><th>版本</th><th>大小</th><th>保存位置</th><th>状态</th><th>SHA-256</th></tr>';
    recs.forEach(r => {
      h += `<tr style="border-bottom:1px solid #eee"><td style="padding:4px">${new Date(r.time).toLocaleString('zh-CN')}</td><td>${esc(r.name)}<div style="color:#999">${esc(r.who)}${r.missing ? ' · 缺依赖:' + esc(r.missing) : ''}</div></td><td>v${esc(r.version)}</td><td>${fmtSize(r.size)}</td><td>${esc(r.save)}</td><td>${esc(r.status)}</td><td style="font-family:monospace">${esc(r.sha)}</td></tr>`;
    });
    h += '</table></div>';
    h += '<div style="margin:8px 0"><button id="dlExp">导出记录 JSON</button> <button id="dlClr">清空记录</button></div>';
  }
  el.innerHTML = h;
  const exp = el.querySelector('#dlExp');
  if (exp) exp.onclick = () => {
    const blob = new Blob([JSON.stringify(recs, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ugc-download-records.json'; a.click();
  };
  const clr = el.querySelector('#dlClr');
  if (clr) clr.onclick = () => { if (confirm('清空全部下载记录？')) { ctx.lsSet(LS_DLREC, '[]'); renderDl(el); } };
}

// ---------- 房间公共目录（联机同步元数据） ----------
function getCatalog() { return ctx.lsGet(LS_CATALOG, []) || []; }
function setCatalog(c) { ctx.lsSet(LS_CATALOG, c); ctx.pub({ t: 'ugc', c }); }
function onNet(d) { if (d && d.c) { ctx.lsSet(LS_CATALOG, d.c); } }

// ---------- 初始化 ----------
export function initUgcAdmin(c) {
  ctx = c;
  if (!ctx.myName) ctx.myName = '我';
}
export function renderUgcPanel(body, role) { renderUgc(body); }
export function ugcOnNet(d) { onNet(d); }
