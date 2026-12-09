// E2E 第148轮：岩场石阵——单座生成、五立石环+中央石台+阵心石、不进 pickables、重开世界不堆积、无页面错误
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (c, name) => { console.log((c ? '  ✓ ' : '  ✗ ') + name); c ? pass++ : fail++; };

// 内联：evaluate 序列化不携带闭包变量
const COUNT_FN = () => {
  const scene = window.__gw3d_scene;
  if (!scene) return null;
  let stones = 0, altars = 0, cores = 0, coreWithKind = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const t = o.geometry.type, p = o.geometry.parameters || {};
    if (t === 'BoxGeometry' && p.width === 0.55 && p.depth === 0.35 && p.height === 2) stones++;
    if (t === 'CylinderGeometry' && p.radiusTop === 0.7 && p.radiusBottom === 0.9 && p.height === 0.4) altars++;
    if (t === 'DodecahedronGeometry' && p.radius === 0.3) {
      cores++;
      let anc = o.parent, hasKind = false;
      while (anc) { if (anc.userData && anc.userData.kind) { hasKind = true; break; } anc = anc.parent; }
      if (hasKind) coreWithKind++;
    }
  });
  return { stones, altars, cores, coreWithKind };
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__gw3d_ok === true, null, { timeout: 60000 });
await page.waitForFunction(COUNT_FN, null, { timeout: 60000 }).catch(() => {});

const s1 = await page.evaluate(COUNT_FN) || { stones: 0, altars: 0, cores: 0, coreWithKind: -1 };
const hook1 = await page.evaluate(() => window.__stonecircle ? window.__stonecircle() : -1);
ok(hook1 === 1, `岩场石阵已生成（钩子计数 ${hook1}）`);
ok(s1.stones === 5, `五根立石环布（实际 ${s1.stones}）`);
ok(s1.altars === 1 && s1.cores === 1, `中央石台1+阵心石1（实际 台${s1.altars}/心${s1.cores}）`);
ok(s1.coreWithKind === 0, '石阵未注册 pickables（祖先链无 kind 标记，纯装饰）');

// 重开世界（真实 UI 按钮）：石阵不残留堆积
await page.evaluate(() => document.getElementById('bagBtn').click());
await page.waitForSelector('#rebuildBtn', { timeout: 15000 });
await page.evaluate(() => document.getElementById('rebuildBtn').click());
await page.waitForTimeout(3000);
const s2 = await page.evaluate(COUNT_FN) || { stones: 0 };
ok(s2.stones === 5, `重开世界后仍 立石5 无堆积（实际 ${s2.stones}）`);

ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors[0] : ''));

await browser.close();
console.log(`\nE2E结果: ${pass}/${pass + fail} 通过`);
process.exit(fail ? 1 : 0);
