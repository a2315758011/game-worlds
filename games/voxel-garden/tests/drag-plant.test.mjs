/* 拖拽种植专项：按住卡片拖到草地松手放置 / 占用格红框拒绝 / 场外取消 / 点击流回归
 * 运行：node tests/drag-plant.test.mjs（需先在游戏目录起本地服务：python3 -m http.server 8977） */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8977';
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log(`  ✓ ${n}`); } else { fail++; console.error(`  ✗ ${n}`); } };

const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

await page.goto(`${base}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(800);
await page.click('#btn-start');
await page.waitForTimeout(300);
await page.click('#tutorial-skip');
await page.waitForTimeout(300);
await page.evaluate(() => window.__vg.startGame(false, 0));
await page.waitForTimeout(600);
await page.evaluate(() => {
  window.__vg.game.sun = 9999;
  window.__vg.game.cardCooldowns = {};
  window.__vg.pause(); // 冻结逻辑步进，测试只关心种植交互
});

/* 世界格子中心 → 屏幕坐标（fsState=0 时 pointerNDC 的逆变换；相机矩阵取渲染后现值） */
async function cellXY(row, col) {
  return page.evaluate(([r, c]) => {
    const cam = window.__vg.camera;
    cam.updateMatrixWorld();
    const x = c + 0.5, y = 0, z = r + 0.5;
    const m = cam.matrixWorldInverse.elements;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const p = cam.projectionMatrix.elements;
    const px = p[0] * cx + p[4] * cy + p[8] * cz + p[12];
    const py = p[1] * cx + p[5] * cy + p[9] * cz + p[13];
    const pw = p[3] * cx + p[7] * cy + p[11] * cz + p[15];
    const nx = px / pw, ny = py / pw;
    const rect = document.querySelector('canvas').getBoundingClientRect();
    return [rect.left + (nx + 1) / 2 * rect.width, rect.top + (1 - ny) / 2 * rect.height];
  }, [row, col]);
}

/* 在卡片元素上合成拖拽事件：按下→（可选中途检查）→移到目标→松手 */
async function dragCard(cardAlt, toXY, midCheck) {
  await page.evaluate(([alt, tx, ty]) => {
    const card = [...document.querySelectorAll('.card')].find(c => c.querySelector('img').alt === alt);
    const r = card.getBoundingClientRect();
    const sx = r.left + r.width / 2, sy = r.top + r.height / 2;
    const opts = (x, y) => ({ bubbles: true, cancelable: true, pointerId: 7, clientX: x, clientY: y, isPrimary: true, button: 0 });
    card.dispatchEvent(new PointerEvent('pointerdown', opts(sx, sy)));
    card.dispatchEvent(new PointerEvent('pointermove', opts((sx + tx) / 2, (sy + ty) / 2)));
    card.dispatchEvent(new PointerEvent('pointermove', opts(tx, ty)));
  }, [cardAlt, toXY[0], toXY[1]]);
  if (midCheck) await midCheck();
  await page.evaluate(([alt, tx, ty]) => {
    const card = [...document.querySelectorAll('.card')].find(c => c.querySelector('img').alt === alt);
    card.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7, clientX: tx, clientY: ty, isPrimary: true, button: 0 }));
  }, [cardAlt, toXY[0], toXY[1]]);
}

const hoverState = (row, col) => page.evaluate(([r, c]) => {
  const tile = window.__vg.scene.children.find(o => o.type === 'Mesh' && Math.abs(o.position.x - (c + 0.5)) < 1e-6 && Math.abs(o.position.z - (r + 0.5)) < 1e-6 && o.position.y < 0.1);
  if (!tile) return null;
  return { visible: tile.visible, color: tile.material.color.getHex() };
}, [row, col]);

/* ---- 1. 拖拽种植成功：豌豆射手拖到 (1,2)，途中绿框提示，松手落植 ---- */
{
  const to = await cellXY(1, 2);
  let mid = null;
  await dragCard('豌豆射手', to, async () => {
    mid = await hoverState(1, 2);
  });
  const st = await page.evaluate(() => {
    const g = window.__vg.game;
    return { n: g.plants.length, type: g.plants[0] && g.plants[0].type, at: g.plants[0] && [g.plants[0].row, g.plants[0].col], ghost: document.getElementById('drag-ghost') ? document.getElementById('drag-ghost').style.display : 'none', selected: document.querySelectorAll('.card.selected').length };
  });
  ok(mid && mid.visible && mid.color === 0x7ce67c, '拖到空格途中高亮绿框');
  ok(st.n === 1 && st.type === 'peashooter', '松手放置豌豆射手');
  ok(st.at && st.at[0] === 1 && st.at[1] === 2, '落在目标格 (1,2)');
  ok(st.ghost === 'none', '松手后幽灵图标隐藏');
  ok(st.selected === 0, '种植后卡片选中态清除');
}

/* ---- 2. 拖到已占用格：红框提示，松手不放置、整体取消 ---- */
{
  const before = await page.evaluate(() => window.__vg.game.plants.length);
  const to = await cellXY(1, 2);
  let mid = null;
  await dragCard('向日葵', to, async () => { mid = await hoverState(1, 2); });
  const after = await page.evaluate(() => ({ n: window.__vg.game.plants.length, selected: document.querySelectorAll('.card.selected').length }));
  ok(mid && mid.visible && mid.color === 0xff5252, '拖到占用格高亮红框');
  ok(after.n === before, '占用格松手不放置');
  ok(after.selected === 0, '无效放置后选中态清除');
}

/* ---- 3. 拖到草地外（场外坐标）：不放置、整体取消 ---- */
{
  const before = await page.evaluate(() => window.__vg.game.plants.length);
  const off = await page.evaluate(() => {
    // 世界点 (2.5, 0, -3)：草地 far 侧之外，pointerToLawn 应返回 null
    const cam = window.__vg.camera;
    cam.updateMatrixWorld();
    const x = 2.5, y = 0, z = -3;
    const m = cam.matrixWorldInverse.elements;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const p = cam.projectionMatrix.elements;
    const px = p[0] * cx + p[4] * cy + p[8] * cz + p[12];
    const py = p[1] * cx + p[5] * cy + p[9] * cz + p[13];
    const pw = p[3] * cx + p[7] * cy + p[11] * cz + p[15];
    const rect = document.querySelector('canvas').getBoundingClientRect();
    return [rect.left + (px / pw + 1) / 2 * rect.width, rect.top + (1 - py / pw) / 2 * rect.height];
  });
  await dragCard('坚果墙', off, null);
  const after = await page.evaluate(() => ({ n: window.__vg.game.plants.length, selected: document.querySelectorAll('.card.selected').length, ghost: document.getElementById('drag-ghost').style.display }));
  ok(after.n === before, '场外松手不放置');
  ok(after.selected === 0 && after.ghost === 'none', '场外取消后选中与幽灵均清除');
}

/* ---- 4. 点击流回归：真点击卡片选中 → 真点击草地种植 ---- */
{
  await page.evaluate(() => window.__vg.resume()); // 暂停面板会拦截真实点击，先恢复
  await page.waitForTimeout(200);
  const card = page.locator('.card', { has: page.locator('img[alt="向日葵"]') });
  await card.click();
  const selected = await page.evaluate(() => document.querySelectorAll('.card.selected').length);
  ok(selected === 1, '点击卡片仍可选中（两段式保留）');
  const to = await cellXY(3, 3);
  await page.mouse.click(to[0], to[1]);
  const st = await page.evaluate(() => {
    const g = window.__vg.game;
    const p = g.plants.find(p => p.row === 3 && p.col === 3);
    return { hit: !!p, type: p && p.type, selected: document.querySelectorAll('.card.selected').length };
  });
  ok(st.hit && st.type === 'sunflower', '点击草地仍可种植');
  ok(st.selected === 0, '点击种植后选中态清除');
}

ok(errors.length === 0, `页面无报错（${errors.length}条）${errors[0] ? '：' + errors[0].slice(0, 150) : ''}`);

await browser.close();
console.log(`\n拖拽种植专项：${pass} 过 / ${fail} 败`);
process.exit(fail ? 1 : 0);
