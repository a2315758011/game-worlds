import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://127.0.0.1:8899/index.html?mode=sandbox', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
const bad = await page.evaluate(() => {
  // 从 canvas 元素反查 three 场景：遍历 window 上的 THREE 场景不易；改走 __gw3d 钩子或全局
  const out = [];
  const scene = window.__gw3d_scene || window.__scene || null;
  if (!scene) return { err: 'no scene hook', hooks: Object.keys(window).filter(k => k.startsWith('__gw3d') || k.includes('scene')).slice(0, 10) };
  scene.traverse(o => {
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position) return;
    const bs = g.boundingSphere;
    if (bs && (Number.isNaN(bs.radius) || Number.isNaN(bs.center.x) || Number.isNaN(bs.center.y))) {
      out.push({ type: o.type, name: o.name, parent: o.parent?.type, instanced: !!o.isInstancedMesh, pos: o.position.toArray().map(n => +n.toFixed(2)) });
    }
  });
  return out;
});
console.log(JSON.stringify(bad, null, 1).slice(0, 2000));
await browser.close();
