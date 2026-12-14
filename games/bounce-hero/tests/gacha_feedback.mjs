// 抽卡反馈回归：金币不足/满员时点抽卡必须有提示，且不影响正常落位
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = 'http://127.0.0.1:8791';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForSelector('#startBtn', { state: 'visible', timeout: 60000 });
await page.click('#startBtn');
await page.waitForTimeout(1200);

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n); } };
const toastText = () => page.evaluate(() => document.querySelector('#toast')?.textContent || '');

// 1. 金币不足：点抽卡出提示
await page.evaluate(() => { window.__G.gold = 0; });
await page.click('#gachaBtn');
await page.waitForTimeout(300);
let t = await toastText();
ok(t.includes('金币不够'), `金币不足有提示（"${t}"）`);

// 2. 格子满（2026-12-14 用户反馈：满了抽取无效）：点抽卡出提示且不扣钱，待选栏有空位也不许抽
await page.evaluate(() => {
  const G = window.__G;
  G.gold = 100;
  const cols = G.cmap ? G.cmap.cols : 5, rows = G.cmap ? G.cmap.rows : 6;
  G.blocks = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) G.blocks.push({ col: c, row: r, type: 'archer', star: 1, cd: 0 });
  G.pending = [];
});
await page.click('#gachaBtn');
await page.waitForTimeout(300);
t = await toastText();
let goldAfter = await page.evaluate(() => window.__G.gold);
ok(t.includes('格子满了'), `格子满有提示（"${t}"）`);
ok(goldAfter >= 100, `格子满不扣金币（${goldAfter}，含战场收入）`);
ok((await page.evaluate(() => window.__G.pending.length)) === 0, '格子满不进待选栏');

// 2b. 格子满且待选栏也满：同样拒绝
await page.evaluate(() => {
  const G = window.__G;
  G.pending = [{ type: 'archer', rarity: 'common', star: 1 }, { type: 'cannon', rarity: 'common', star: 1 }, { type: 'ice', rarity: 'common', star: 1 }, { type: 'poison', rarity: 'common', star: 1 }];
});
await page.click('#gachaBtn');
await page.waitForTimeout(300);
t = await toastText();
goldAfter = await page.evaluate(() => window.__G.gold);
ok(t.includes('格子满了'), `待选栏也满仍有提示（"${t}"）`);
ok(goldAfter >= 100, `待选栏也满不扣金币（${goldAfter}）`);

// 3. 有空位时正常抽卡不受影响
await page.evaluate(() => { window.__G.blocks.pop(); window.__G.pending.pop(); });
const before2 = await page.evaluate(() => window.__G.blocks.length + window.__G.pending.length);
await page.click('#gachaBtn');
await page.waitForTimeout(400);
const blockCount = await page.evaluate(() => window.__G.blocks.length);
const pendingCount = await page.evaluate(() => window.__G.pending.length);
ok(blockCount + pendingCount === before2 + 1, `正常抽卡落位（场上${blockCount}+待选${pendingCount}，应为${before2 + 1}）`);

ok(errs.length === 0, '零页面报错 ' + (errs.length ? errs[0].slice(0, 200) : ''));
console.log(fail === 0 ? `抽卡提示检查 PASS（${pass}项）` : `抽卡提示检查 FAIL（${fail}项）`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
