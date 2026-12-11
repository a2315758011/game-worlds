// E2E 第146轮：全岛指路牌——两座木牌生成、6块牌面文字纹理、不进 pickables、重开世界不堆积、无页面错误
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (c, name) => { console.log((c ? '  ✓ ' : '  ✗ ') + name); c ? pass++ : fail++; };

// 内联：evaluate 序列化不携带闭包变量
const COUNT_FN = () => {
  const scene = window.__gw3d_scene;
  if (!scene) return null;
  let posts = 0, planks = 0, labels = 0, labelWithKind = 0, textured = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const t = o.geometry.type, p = o.geometry.parameters || {};
    if (t === 'CylinderGeometry' && p.radiusTop === 0.05 && p.radiusBottom === 0.07) posts++;
    if (t === 'BoxGeometry' && p.width === 0.98 && p.height === 0.26) planks++;
    if (t === 'PlaneGeometry' && p.width === 0.9 && p.height === 0.225) {
      labels++;
      if (o.material && o.material.map && o.material.map.image && o.material.map.image.width === 256) textured++;
      let anc = o.parent, hasKind = false;
      while (anc) { if (anc.userData && anc.userData.kind) { hasKind = true; break; } anc = anc.parent; }
      if (hasKind) labelWithKind++;
    }
  });
  return { posts, planks, labels, labelWithKind, textured };
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__gw3d_ok === true, null, { timeout: 60000 });
await page.waitForFunction(COUNT_FN, null, { timeout: 60000 }).catch(() => {});

const s1 = await page.evaluate(COUNT_FN) || { posts: 0, planks: 0, labels: 0, labelWithKind: -1, textured: 0 };
const hook1 = await page.evaluate(() => window.__signposts ? window.__signposts() : -1);
ok(hook1 === 2, `两座指路牌已生成（钩子计数 ${hook1}）`);
ok(s1.posts === 2 && s1.planks === 6, `木杆2+牌面6（实际 杆${s1.posts}/板${s1.planks}）`);
ok(s1.labels === 6 && s1.textured === 6, `6块文字牌面均挂 256px 画布纹理（实际 ${s1.textured}/${s1.labels}）`);
ok(s1.labelWithKind === 0, '指路牌未注册 pickables（祖先链无 kind 标记，纯装饰）');

// 重开世界（真实 UI 按钮）：指路牌不残留堆积
await page.evaluate(() => document.getElementById('bagBtn').click());
await page.waitForSelector('#rebuildBtn', { timeout: 15000 });
await page.evaluate(() => document.getElementById('rebuildBtn').click());
await page.waitForTimeout(3000);
const s2 = await page.evaluate(COUNT_FN) || { posts: 0, planks: 0 };
ok(s2.posts === 2 && s2.planks === 6, `重开世界后仍 杆2+板6 无堆积（实际 杆${s2.posts}/板${s2.planks}）`);

ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors[0] : ''));

await browser.close();
console.log(`\nE2E结果: ${pass}/${pass + fail} 通过`);
process.exit(fail ? 1 : 0);
