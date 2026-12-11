// E2E 第149轮：密林古树——单座生成、粗干三层树冠+根部裸石、不进 pickables、重开世界不堆积、无页面错误
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (c, name) => { console.log((c ? '  ✓ ' : '  ✗ ') + name); c ? pass++ : fail++; };

// 内联：evaluate 序列化不携带闭包变量
const COUNT_FN = () => {
  const scene = window.__gw3d_scene;
  if (!scene) return null;
  let trunks = 0, crowns1 = 0, crowns2 = 0, roots = 0, rootWithKind = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const t = o.geometry.type, p = o.geometry.parameters || {};
    if (t === 'CylinderGeometry' && p.radiusTop === 0.34 && p.radiusBottom === 0.52 && p.height === 2.7) trunks++;
    if (t === 'ConeGeometry' && p.radius === 1.55 && p.height === 2.3) crowns1++;
    if (t === 'ConeGeometry' && p.radius === 1.18 && p.height === 1.95) crowns2++;
    if (t === 'DodecahedronGeometry' && p.radius === 0.32) {
      roots++;
      let anc = o.parent, hasKind = false;
      while (anc) { if (anc.userData && anc.userData.kind) { hasKind = true; break; } anc = anc.parent; }
      if (hasKind) rootWithKind++;
    }
  });
  return { trunks, crowns1, crowns2, roots, rootWithKind };
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__gw3d_ok === true, null, { timeout: 60000 });
await page.waitForFunction(COUNT_FN, null, { timeout: 60000 }).catch(() => {});

const s1 = await page.evaluate(COUNT_FN) || { trunks: 0, crowns1: 0, crowns2: 0, roots: 0, rootWithKind: -1 };
const hook1 = await page.evaluate(() => window.__ancienttrees ? window.__ancienttrees() : -1);
ok(hook1 === 1, `密林古树已生成（钩子计数 ${hook1}）`);
ok(s1.trunks === 1, `粗树干1（实际 ${s1.trunks}）`);
ok(s1.crowns1 === 1 && s1.crowns2 === 1, `三层树冠中前两层各1（实际 冠1:${s1.crowns1}/冠2:${s1.crowns2}）`);
ok(s1.roots === 4, `根部裸石4（实际 ${s1.roots}）`);
ok(s1.rootWithKind === 0, '古树未注册 pickables（祖先链无 kind 标记，纯装饰）');

// 重开世界（真实 UI 按钮）：古树不残留堆积
await page.evaluate(() => document.getElementById('bagBtn').click());
await page.waitForSelector('#rebuildBtn', { timeout: 15000 });
await page.evaluate(() => document.getElementById('rebuildBtn').click());
await page.waitForTimeout(3000);
const s2 = await page.evaluate(COUNT_FN) || { trunks: 0 };
ok(s2.trunks === 1, `重开世界后仍 树干1 无堆积（实际 ${s2.trunks}）`);

ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors[0] : ''));

await browser.close();
console.log(`\nE2E结果: ${pass}/${pass + fail} 通过`);
process.exit(fail ? 1 : 0);
