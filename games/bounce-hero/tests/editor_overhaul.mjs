// 地图编辑器核心交互回归：全图撤销/重做、笔画擦除、清空恢复、试玩前保存
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';
const results = []; let fails = 0;
const ok = (condition, name, detail = '') => {
  if (condition) results.push('  ✓ ' + name);
  else { fails++; results.push('  ✗ ' + name + ' ' + detail); }
};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 900 }, hasTouch: true });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('dialog', d => d.accept());
await page.goto(BASE + '/editor.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate(() => { localStorage.removeItem('bhero_map_draft'); localStorage.removeItem('bhero_custom_map'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#cv');
await page.waitForTimeout(250);

const box = await page.locator('#cv').boundingBox();
const cw = box.width / 5, ch = box.height / 6;
const clickCell = (c, r) => page.mouse.click(box.x + (c + .5) * cw, box.y + (r + .5) * ch);
const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem('bhero_map_draft') || 'null'));

// 路线编辑纳入统一历史
await clickCell(0, 0);
await clickCell(0, 1);
await page.waitForTimeout(100);
ok((await draft()).path.length === 2, '路线绘制自动保存两点');
await clickCell(0, 1);
ok((await draft()).path.length === 2, '点中已有路线点不会误删/截断路线');
await page.click('#undoBtn');
ok((await draft()).path.length === 1, '撤销作用于路线而非仅撤销路线末点');
await page.click('#redoBtn');
ok((await draft()).path.length === 2, '重做恢复路线编辑');

// 墙壁笔刷：同一笔画/点击可切换绘制与擦除
await page.click('#toolWall');
await clickCell(4, 0);
await page.waitForTimeout(80);
ok((await draft()).walls.length === 1, '墙壁绘制自动保存');
await clickCell(4, 0);
await page.waitForTimeout(80);
ok((await draft()).walls.length === 0, '再次点击墙格可擦除');
await page.click('#undoBtn');
ok((await draft()).walls.length === 1, '墙壁擦除可撤销');

// 玩家区域涂画与擦除
await page.click('#toolPlayer');
await page.click('#playerPicker button[data-p="0"]');
await clickCell(2, 2);
await page.waitForTimeout(80);
let d = await draft();
ok(!!d.playerAreas && d.playerAreas[0].length === 1, '玩家区域绘制自动保存');
await clickCell(2, 2);
await page.waitForTimeout(80);
d = await draft();
ok(!d.playerAreas || !d.playerAreas[0] || d.playerAreas[0].length === 0, '玩家区域重复点击可擦除');

// 清空必须确认，且整张地图可恢复
await page.click('#clearBtn');
await page.waitForTimeout(80);
d = await draft();
ok(d.path.length === 0 && d.walls.length === 0, '确认清空后地图已清空');
await page.click('#undoBtn');
d = await draft();
ok(d.path.length === 2 && d.walls.length === 1, '撤销清空恢复全部地图图层');

// 试玩前保存：跳转前必须写入试玩数据
await page.click('#playBtn');
await page.waitForURL('**/index.html?map=1', { timeout: 10000 });
d = await page.evaluate(() => JSON.parse(localStorage.getItem('bhero_custom_map') || 'null'));
ok(!!d && d.path.length === 2, '试玩跳转前保存完整地图数据');
ok(errors.length === 0, '页面无运行时异常', JSON.stringify(errors.slice(0, 3)));

console.log('=== 地图编辑器核心交互回归 ===');
console.log(results.join('\n'));
console.log(fails ? 'FAIL (' + fails + ')' : 'EDITOR OVERHAUL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
