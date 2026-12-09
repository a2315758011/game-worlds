// 诊断：无头环境下玩家移动速度与帧率——区分「脚本预算不足」与「移动逻辑回归」
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const BASE = 'http://127.0.0.1:8899';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(BASE + '/index.html?mode=sandbox', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => window.__gw3d_ok === true, null, { timeout: 60000 });
await page.waitForTimeout(2000);
// FPS 采样 3 秒
const fps = await page.evaluate(() => new Promise(res => {
  let n = 0; const t0 = performance.now();
  const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res(n / 3); };
  requestAnimationFrame(tick);
}));
console.log('FPS(3s均值):', fps.toFixed(1));
// 位移采样：按住W 1.5s 测位移
const pos = () => page.evaluate(() => {
  const c = window.__gw3d_scene && window.__gw3d_scene.getObjectByName && null;
  return window.playerPos ? window.playerPos() : (window.__exploreDebug ? window.__exploreDebug.playerPos?.() : null);
});
let p1 = await pos();
console.log('pos钩子:', p1);
if (!p1) {
  // 从场景里找玩家：遍历找带 kind=player 或名字
  p1 = await page.evaluate(() => {
    let found = null;
    window.__gw3d_scene.traverse(o => { if (!found && o.userData && o.userData.kind === 'player') found = [o.position.x, o.position.z]; });
    return found;
  });
  console.log('场景玩家:', p1);
}
await page.keyboard.down('KeyW'); await page.waitForTimeout(1500); await page.keyboard.up('W');
const p2 = await page.evaluate(() => {
  let found = null;
  window.__gw3d_scene.traverse(o => { if (!found && o.userData && o.userData.kind === 'player') found = [o.position.x, o.position.z]; });
  return found;
});
if (p1 && p2) console.log('1.5s位移:', Math.hypot(p2[0]-p1[0], p2[1]-p1[1]).toFixed(2), '米');
else console.log('位移采样失败（钩子不可用）');
await browser.close();
