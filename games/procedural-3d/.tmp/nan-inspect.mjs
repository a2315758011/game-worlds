import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://127.0.0.1:8899/index.html?mode=sandbox', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
const info = await page.evaluate(() => {
  const scene = window.__gw3d_scene || window.__scene;
  if (!scene) return { err: 'no hook' };
  let out = null;
  scene.traverse(o => {
    if (out || o.type !== 'LineSegments') return;
    const g = o.geometry;
    const p = g.attributes.position;
    const arr = Array.from(p.array).slice(0, 16);
    out = {
      y: o.position.y,
      count: p.count,
      arr: arr.map(n => +n.toFixed(3)),
      hasNaN: Array.from(p.array).some(n => Number.isNaN(n)),
      bsRadius: g.boundingSphere ? g.boundingSphere.radius : 'unset',
    };
  });
  return out;
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
