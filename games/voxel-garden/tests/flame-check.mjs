/* 烈焰花特效与范围专项：喷火锥形流/范围预览/图鉴文案 */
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

/* 开第4关（烈焰花第4关解锁），直接种烈焰花并放僵尸触发开火 */
await page.evaluate(() => { window.__vg.startGame(3); });
await page.waitForTimeout(2000);
const setup = await page.evaluate(() => {
  const g = window.__vg.game;
  g.sun = 2000;
  g.unlockedLevel = 99;
  if (g.tutorial) g.tutorial.done = true; // 跳过教程锁卡，直接测烈焰花
  g.graves = []; // 清掉夜晚墓碑格，保证测试格可种
  const okPlant = g.plant('fireflower', 2, 1);
  // 僵尸直接挪进射程（x<GRID_COLS+1.5 才算进入攻击范围），触发开火
  g.spawnZombie('normal', 2); g.spawnZombie('normal', 2);
  for (const z of g.zombies) z.x = 5;
  return { okPlant, zombies: g.zombies.length };
});
ok(setup.okPlant, '烈焰花种下成功');

/* 等开火（fireEvery 1.8s），抓喷火瞬间 */
let flameSeen = false;
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(150);
  flameSeen = await page.evaluate(() => window.__vg.entities.flames.length > 0);
  if (flameSeen) break;
}
ok(flameSeen, '开火时喷火特效出现');

/* 喷火长度与真实攻击距离一致 */
if (flameSeen) {
  const info = await page.evaluate(() => {
    const f = window.__vg.entities.flames[0];
    return { len: f.len, sprites: f.sprites.length, x: f.group.position.x, z: f.group.position.z };
  });
  // 第2行(col=1)种下：startX=1.55，理论长度=9+1.5-1.55=8.95
  ok(Math.abs(info.len - 8.95) < 0.1, `喷火长度≈真实攻击距离（${info.len.toFixed(2)} vs 8.95）`);
  ok(info.sprites >= 10, `贴图粒子火焰沿程铺开（${info.sprites} 个火舌精灵）`);
  ok(Math.abs(info.x - 1.55) < 0.01 && Math.abs(info.z - 2.5) < 0.01, '喷火起点在花头位置');
}

/* 截图喷火瞬间（多试几次抓到火焰存活的帧） */
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(120);
  const has = await page.evaluate(() => window.__vg.entities.flames.length > 0);
  if (has) { await page.screenshot({ path: 'review/flame-jet.png' }); break; }
}

/* 范围预览：选中烈焰花卡，扫描几个悬停点直到落在草坪上 */
await page.evaluate(() => { window.__vg.selectCard('fireflower'); });
await page.waitForTimeout(200);
const box = await page.locator('#app canvas').boundingBox();
let pv = null;
for (const [fx, fy] of [[0.45, 0.55], [0.5, 0.5], [0.5, 0.6], [0.55, 0.5], [0.4, 0.5], [0.5, 0.45]]) {
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
  await page.waitForTimeout(200);
  pv = await page.evaluate(() => {
    let found = null;
    window.__vg.scene.traverse(o => { if (o.parent && o.parent.type === 'Group' && o.type === 'Mesh' && o.material && o.material.color && o.material.color.getHex() === 0xff3b17 && o.parent.visible) found = { visible: o.parent.visible, scale: o.scale.x }; });
    return found;
  });
  if (pv) break;
}
ok(pv && pv.visible, '选中烈焰花后范围预览可见');
if (pv) {
  ok(pv.scale > 1.5, `范围预览从悬停格延伸到行尾（宽度${pv.scale}，随悬停列变化）`);
  await page.screenshot({ path: 'review/flame-range.png' });
}

/* 图鉴文案含攻击范围说明 */
const desc = await page.evaluate(async () => {
  const m = await import('./core.js?v=32');
  return m.PLANT_DESC.fireflower;
});
ok(/整行前方/.test(desc), '图鉴烈焰花说明含攻击范围');

ok(errors.length === 0, `全程零报错（${errors.length}条）${errors.length ? '：' + errors[0] : ''}`);
console.log(`\n烈焰花特效专项: ${pass} 通过, ${fail} 失败`);
await browser.close();
process.exit(fail ? 1 : 0);
