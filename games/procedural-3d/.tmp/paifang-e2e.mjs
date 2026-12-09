// E2E 第147轮：村口牌坊——单座生成、双柱+横枋+双檐+匾额双面文字纹理、不进 pickables、重开世界不堆积、无页面错误
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (c, name) => { console.log((c ? '  ✓ ' : '  ✗ ') + name); c ? pass++ : fail++; };

// 内联：evaluate 序列化不携带闭包变量
const COUNT_FN = () => {
  const scene = window.__gw3d_scene;
  if (!scene) return null;
  let pillars = 0, bases = 0, beams = 0, eaves = 0, plaques = 0, faces = 0, textured = 0, faceWithKind = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const t = o.geometry.type, p = o.geometry.parameters || {};
    if (t === 'BoxGeometry' && p.width === 0.22 && p.height === 2.6) pillars++;
    if (t === 'BoxGeometry' && p.width === 0.42 && p.height === 0.18) bases++;
    if (t === 'BoxGeometry' && p.width === 2.9 && p.height === 0.26) beams++;
    if (t === 'BoxGeometry' && (p.width === 3.4 || p.width === 2.3) && p.height === 0.1) eaves++;
    if (t === 'BoxGeometry' && p.width === 1.1 && p.height === 0.3) plaques++;
    if (t === 'PlaneGeometry' && p.width === 0.98 && p.height === 0.24) {
      faces++;
      if (o.material && o.material.map && o.material.map.image && o.material.map.image.width === 256) textured++;
      let anc = o.parent, hasKind = false;
      while (anc) { if (anc.userData && anc.userData.kind) { hasKind = true; break; } anc = anc.parent; }
      if (hasKind) faceWithKind++;
    }
  });
  return { pillars, bases, beams, eaves, plaques, faces, textured, faceWithKind };
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__gw3d_ok === true, null, { timeout: 60000 });
await page.waitForFunction(COUNT_FN, null, { timeout: 60000 }).catch(() => {});

const s1 = await page.evaluate(COUNT_FN) || { pillars: 0, bases: 0, beams: 0, eaves: 0, plaques: 0, faces: 0, textured: 0, faceWithKind: -1 };
const hook1 = await page.evaluate(() => window.__paifangs ? window.__paifangs() : -1);
ok(hook1 === 1, `村口牌坊已生成（钩子计数 ${hook1}）`);
ok(s1.pillars === 2 && s1.bases === 2, `双柱+双柱础（实际 柱${s1.pillars}/础${s1.bases}）`);
ok(s1.beams === 1 && s1.eaves === 2 && s1.plaques === 1, `横枋1+双层挑檐2+匾额底1（实际 梁${s1.beams}/檐${s1.eaves}/匾${s1.plaques}）`);
ok(s1.faces === 2 && s1.textured === 2, `匾额双面文字均挂 256px 画布纹理（实际 ${s1.textured}/${s1.faces}）`);
ok(s1.faceWithKind === 0, '牌坊未注册 pickables（祖先链无 kind 标记，纯装饰）');

// 重开世界（真实 UI 按钮）：牌坊不残留堆积
await page.evaluate(() => document.getElementById('bagBtn').click());
await page.waitForSelector('#rebuildBtn', { timeout: 15000 });
await page.evaluate(() => document.getElementById('rebuildBtn').click());
await page.waitForTimeout(3000);
const s2 = await page.evaluate(COUNT_FN) || { pillars: 0, faces: 0 };
ok(s2.pillars === 2 && s2.faces === 2, `重开世界后仍 柱2+字面2 无堆积（实际 柱${s2.pillars}/字面${s2.faces}）`);

ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors[0] : ''));

await browser.close();
console.log(`\nE2E结果: ${pass}/${pass + fail} 通过`);
process.exit(fail ? 1 : 0);
