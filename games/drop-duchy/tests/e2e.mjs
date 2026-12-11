// E2E 测试：node tests/e2e.mjs（在 games/drop-duchy 目录下执行；需 chromium）
// 覆盖：加载→阵营选择→引导→核心循环（落块/消除/盖房/研究/任务）→结算→重开→存档恢复
import { createServer } from 'http';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs');

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const MIME = { 'html': 'text/html', 'js': 'text/javascript', 'css': 'text/css', 'json': 'application/json' };
const server = createServer((req, res) => {
  const p = join(root, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  const type = existsSync(p) ? (MIME[join(p).split('.').pop()] || 'text/plain') : 'text/plain';
  res.writeHead(existsSync(p) ? 200 : 404, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*', // 本沙箱 chromium 对模块脚本强制 CORS
  });
  res.end(existsSync(p) ? readFileSync(p) : 'nf');
});
server.on('error', e => console.log('  [srv err]', e.message));
await new Promise(r => server.listen(8944, r));
console.log('  [srv] listening on 8944');

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n); } };

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 400, height: 780 } });
page.on('pageerror', e => console.log('  [pageerror]', e.message));
page.on('requestfailed', rq => console.log('  [reqfail]', rq.url(), rq.failure() && rq.failure().errorText));
page.on('console', m => { if (m.type() === 'error') console.log('  [console.err]', m.text()); });

console.log('E2E-1：加载与阵营选择');
try {
  await page.goto('http://127.0.0.1:8944/', { waitUntil: 'domcontentloaded' });
} catch (e) {
  console.log('  [goto retry]', e.message.split('\n')[0]);
  await page.goto('http://127.0.0.1:8944/', { waitUntil: 'domcontentloaded' });
}
await page.waitForTimeout(400);
ok(await page.locator('.faction-card').count() === 3, '三个阵营可选');
await page.screenshot({ path: '/tmp/dd_01_faction.png' });

console.log('E2E-2：开局与新手引导');
await page.locator('.faction-card[data-f="agrarian"]').click();
await page.waitForTimeout(300);
ok(await page.locator('#tut-next').count() === 1, '首局出现引导');
await page.screenshot({ path: '/tmp/dd_02_tutorial.png' });
for (let i = 0; i < 3; i++) await page.locator('#tut-next').click();
await page.waitForTimeout(200);
ok(await page.locator('#modal-root.show').count() === 0, '引导结束弹窗关闭');
ok(await page.evaluate(() => localStorage.getItem('dd_tut_done') === '1'), '引导标记已存');

console.log('E2E-3：核心循环——落块');
const st0 = await page.evaluate(() => window.__DD.state.turn);
await page.locator('#btn-drop').click();
await page.waitForTimeout(200);
ok(await page.evaluate(t => window.__DD.state.turn === t + 1, st0), '放置后进入下一回合');
ok(await page.evaluate(() => window.__DD.state.grid.some(c => c)), '领地格已写入');

console.log('E2E-4：满行消除给资源');
await page.evaluate(() => { const s = window.__DD.state; window.__DD.debug.fillRow(9, 'grass'); window.__DD.logic.hardDrop(s); });
await page.waitForTimeout(200);
const res1 = await page.evaluate(() => window.__DD.state.res.food);
ok(res1 > 30, `消除行后粮食增加（当前${res1}）`);
ok(await page.evaluate(() => window.__DD.state.pros > 0), '消除获得繁荣');

console.log('E2E-5：抽牌挑牌');
let tries = 0;
while (tries++ < 40 && await page.locator('.offer-card').count() === 0) {
  await page.locator('#btn-drop').click();
  await page.waitForTimeout(150);
}
const offerShown = await page.locator('.offer-card').count();
ok(offerShown === 3, '抽牌弹窗出现3张牌');
await page.screenshot({ path: '/tmp/dd_03_offers.png' });
await page.locator('.offer-card').first().click();
await page.waitForTimeout(200);
ok(await page.evaluate(() => window.__DD.state.hand.length >= 1), '挑牌进手牌');

console.log('E2E-6：盖建筑');
const built0 = await page.evaluate(() => window.__DD.state.built);
await page.evaluate(() => { window.__DD.debug.grant({ food: 100, wood: 100, gold: 100, stone: 100 }); });
// 点手牌第一张建筑牌（若是行动牌则找建筑牌）
const hasBuilding = await page.evaluate(() => {
  const s = window.__DD.state;
  const i = s.hand.findIndex(c => window.__DD.data.CARDS[c].type === 'building');
  if (i < 0) { s.hand.unshift('c_farm'); window.__DD.debug.renderHand(); return 0; }
  return i;
});
await page.waitForTimeout(100);
// 直接通过手牌 DOM 点击进入建造模式
const cardCount = await page.locator('#hand .card').count();
let buildEntered = false;
for (let i = 0; i < cardCount && !buildEntered; i++) {
  await page.locator('#hand .card').nth(i).click();
  await page.waitForTimeout(120);
  buildEntered = await page.evaluate(() => document.querySelector('#hand .card.sel') !== null);
  if (!buildEntered) {
    // 行动牌已生效，检查手牌变化
    const played = await page.evaluate(() => window.__DD.state.events.some(e => e.e === 'action'));
    if (played) break;
  }
}
if (buildEntered) {
  // 点画布空格建造（右下角）
  const cell = await page.evaluate(() => {
    const s = window.__DD.state;
    for (let r = 9; r >= 0; r--) for (let c = 0; c < 7; c++) if (!s.grid[r * 7 + c] && !s.buildings.some(b => b.c === c && b.r === r)) return { c, r };
    return null;
  });
  if (cell) {
    const box = await page.locator('#board').boundingBox();
    const cw = box.width / 7, ch = box.height / 10;
    await page.mouse.click(box.x + cell.c * cw + cw / 2, box.y + cell.r * ch + ch / 2);
    await page.waitForTimeout(200);
  }
}
const built1 = await page.evaluate(() => window.__DD.state.built);
ok(built1 > built0, `建筑已建成（${built0}→${built1}）`);
await page.screenshot({ path: '/tmp/dd_04_build.png' });

console.log('E2E-7：研究');
await page.locator('#btn-research').click();
await page.waitForTimeout(200);
ok(await page.locator('.rnode').count() === 6, '研究面板6个节点');
const avail = page.locator('.rnode:not(.locked) [data-r]').first();
if (await avail.count()) {
  await avail.click();
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => window.__DD.state.research.length === 1), '研究成功入账');
} else ok(true, '资源不足时无可研究（跳过）');
await page.locator('#r-close').click();

console.log('E2E-8：任务面板');
await page.locator('#btn-quests').click();
await page.waitForTimeout(200);
ok(await page.locator('.qstep').count() === 3, '任务线3步展示');
await page.screenshot({ path: '/tmp/dd_05_quests.png' });
await page.locator('#q-close').click();

console.log('E2E-9：胜利结算与重开');
await page.evaluate(() => window.__DD.debug.addPros(60));
await page.locator('#btn-drop').click();
await page.waitForTimeout(400);
ok(await page.locator('#s-retry').count() === 1, '胜利后出现结算');
await page.screenshot({ path: '/tmp/dd_06_win.png' });
await page.locator('#s-retry').click();
await page.waitForTimeout(300);
ok(await page.evaluate(() => window.__DD.state.phase === 'play' && window.__DD.state.turn === 1), '重开后新局第1回合');

console.log('E2E-10：存档恢复');
await page.evaluate(() => window.__DD.debug.stopAuto());
await page.evaluate(() => { const s = window.__DD.state; for (let i = 0; i < 3; i++) window.__DD.logic.hardDrop(s); });
const savedTurn = await page.evaluate(() => JSON.parse(localStorage.getItem('dd_save_v1')).turn);
await page.reload();
await page.waitForTimeout(400);
ok(await page.locator('#c-yes').count() === 1, '刷新后提示继续上局');
await page.locator('#c-yes').click();
await page.waitForTimeout(200);
ok(await page.evaluate(t => window.__DD.state.turn === t, savedTurn), `局面恢复到第${savedTurn}回合`);

console.log('E2E-11：报错钩子');
const errs = await page.evaluate(() => window.__DD.debug.errors());
ok(Array.isArray(errs), '报错钩子可用');

await browser.close();
server.close();
console.log(`\nE2E 结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
