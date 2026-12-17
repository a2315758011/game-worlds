/* 开发者模式专项：设置开关/持久化/浮层内容/不挡操作/相机XYZ */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = 'http://localhost:8978/index.html';
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name); } }

const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);

/* 1. 默认关闭：浮层不可见 */
ok(!(await page.locator('#dev-overlay').isVisible()), '默认浮层隐藏');

/* 2. 打开设置，勾选开发者模式 */
await page.locator('#btn-settings').click();
await page.waitForTimeout(300);
ok(await page.locator('#dev-mode').isVisible(), '设置面板有开发者模式开关');
await page.locator('#dev-mode').check();
await page.waitForTimeout(300);
ok(await page.locator('#dev-overlay').evaluate(el => el.classList.contains('on')), '勾选后浮层立即显示');

/* 3. 持久化：刷新后仍开启 */
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
ok(await page.locator('#dev-overlay').evaluate(el => el.classList.contains('on')), '刷新后浮层仍开启（localStorage持久化）');

/* 4. 浮层内容：开局前显示背景局状态与相机XYZ */
await page.waitForTimeout(600);
const txt = await page.locator('#dev-overlay').textContent();
ok(/相机 X\s+-?\d+\.\d+\s+Y\s+-?\d+\.\d+\s+Z\s+-?\d+\.\d+/.test(txt), '浮层显示相机XYZ');
ok(/波次 未开始/.test(txt), '开局前波次显示未开始');

/* 5. 开局后显示关卡/波次/阳光/属性点 */
await page.evaluate(() => { window.__vg.startGame(0); });
await page.waitForTimeout(2500);
const txt2 = await page.locator('#dev-overlay').textContent();
ok(/关卡 1/.test(txt2), '显示当前关卡');
ok(/波次/.test(txt2), '显示波次');
ok(/阳光 \d+/.test(txt2), '显示阳光');
ok(/属性点 \d+/.test(txt2), '显示属性点');

/* 6. 相机XYZ与真实相机一致（等开场运镜结束再比） */
const both = await page.evaluate(() => {
  const c = window.__vg.camera.position;
  return { x: c.x, y: c.y, z: c.z, text: document.querySelector('#dev-overlay').textContent };
});
const m = both.text.match(/相机 X\s+(-?[\d.]+)\s+Y\s+(-?[\d.]+)\s+Z\s+(-?[\d.]+)/);
ok(m && Math.abs(parseFloat(m[1]) - both.x) < 0.3 && Math.abs(parseFloat(m[2]) - both.y) < 0.3 && Math.abs(parseFloat(m[3]) - both.z) < 0.3, '浮层相机XYZ与真实相机一致');

/* 7. 浮层不挡操作：pointer-events:none，点击画布仍可收阳光/种卡 */
const pe = await page.locator('#dev-overlay').evaluate(el => getComputedStyle(el).pointerEvents);
ok(pe === 'none', '浮层pointer-events不挡画布');

/* 8. 关闭开关立即隐藏 */
await page.locator('#btn-settings').click();
await page.waitForTimeout(300);
await page.locator('#dev-mode').uncheck();
await page.waitForTimeout(300);
ok(!(await page.locator('#dev-overlay').isVisible()), '取消勾选浮层立即隐藏');
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('vg_settings_v1') || '{}'));
ok(saved.dev === false, '关闭状态已持久化');

/* 截图（重新开启+种植物场景） */
await page.locator('#dev-mode').check();
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await page.evaluate(() => { const g = window.__vg.game; if (g) { g.sun = 999; } });
await page.waitForTimeout(500);
await page.screenshot({ path: 'review/dev-mode-1.png' });
/* 种几株植物再截一张 */
await page.evaluate(() => {
  const g = window.__vg.game;
  if (g) { g.plant('sunflower', 2, 2); g.plant('peashooter', 2, 3); g.plant('wallnut', 2, 4); }
});
await page.waitForTimeout(800);
await page.screenshot({ path: 'review/dev-mode-2.png' });

ok(errors.length === 0, `全程零报错（${errors.length}条）${errors.length ? '：' + errors[0] : ''}`);

console.log(`\n开发者模式专项: ${pass} 通过, ${fail} 失败`);
await browser.close();
process.exit(fail ? 1 : 0);
