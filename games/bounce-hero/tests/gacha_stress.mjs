// 抽卡连点压力回归：模拟人类疯狂连点抽卡按钮，验证扣款/落位/上限/提示不穿（playwright）
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';
const results = [];
let fails = 0;
const ok = (c, n, e = '') => { if (c) results.push(`  ✓ ${n}`); else { fails++; results.push(`  ✗ ${n} ${e}`); } };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForSelector('#startBtn', { state: 'visible', timeout: 60000 });
// 弹窗自动点掉，不卡波次
await page.evaluate(() => {
  setInterval(() => {
    for (const [ovSel, cardSel] of [['#upgradeOv', '.upCard'], ['#relicOv', '.upCard'], ['#evoOv', '.upCard']]) {
      const ov = document.querySelector(ovSel);
      if (ov && !ov.classList.contains('hide')) { const c = document.querySelector(cardSel); if (c) c.click(); }
    }
  }, 300);
});
await page.click('#startBtn');
await page.waitForTimeout(1200);

// ---------- 1. 同步连点 60 次（同一帧内，金币充足）----------
const r1 = await page.evaluate(() => {
  const G = window.__G;
  G.gold = 10000; G.blocks = []; G.pending = [];
  const cost = Math.max(10, 25 - 5 * (G.buffs ? G.buffs.gacha : 0));
  const btn = document.querySelector('#gachaBtn');
  const before = { gold: G.gold, blocks: G.blocks.length, pending: G.pending.length };
  for (let i = 0; i < 60; i++) btn.click();
  const after = { gold: G.gold, blocks: G.blocks.length, pending: G.pending.length };
  // 格子唯一性
  const seen = new Set(); let dup = 0;
  for (const b of G.blocks) { const k = b.col + ',' + b.row; if (seen.has(k)) dup++; seen.add(k); }
  return { before, after, dup, cost: 25 - 5 * (G.buffs ? G.buffs.gacha : 0) };
});
const gained = (r1.after.blocks - r1.before.blocks) + (r1.after.pending - r1.before.pending);
const spent = r1.before.gold - r1.after.gold;
ok(gained > 0, `同步连点60次有落位（场上+待选=${gained}）`);
ok(spent === gained * r1.cost, `扣款与落位一致（花${spent}=${gained}×${r1.cost}）`);
ok(r1.dup === 0, `无重叠落格（重复${r1.dup}）`);

// ---------- 2. 金币耗尽后继续疯点：不扣成负数、有提示 ----------
const r2 = await page.evaluate(() => {
  const G = window.__G;
  G.gold = 10; // 不够一次
  const btn = document.querySelector('#gachaBtn');
  const before = G.gold;
  for (let i = 0; i < 30; i++) btn.click();
  return { before, after: G.gold, toast: document.querySelector('#toast')?.textContent || '' };
});
ok(r2.after === r2.before, `金币不足疯点不扣款（${r2.before}→${r2.after}）`);
ok(r2.toast.includes('金币不够'), `金币不足有提示（"${r2.toast}"）`);

// ---------- 3. 真实人类手速：连点 5 秒（跨帧，含战场收入干扰）----------
await page.evaluate(() => { window.__G.gold = 5000; });
await page.click('#gachaBtn'); // 确保按钮状态刷新
const clicker = (async () => {
  const btn = page.locator('#gachaBtn');
  for (let i = 0; i < 100; i++) { await btn.click({ delay: 0, timeout: 500 }).catch(() => {}); }
})();
await clicker;
await page.waitForTimeout(300);
const r3 = await page.evaluate(() => {
  const G = window.__G;
  const seen = new Set(); let dup = 0;
  for (const b of G.blocks) { const k = b.col + ',' + b.row; if (seen.has(k)) dup++; seen.add(k); }
  return { gold: G.gold, blocks: G.blocks.length, pending: G.pending.length, dup, toast: document.querySelector('#toast')?.textContent || '' };
});
ok(r3.dup === 0, `跨帧连点无重叠落格（重复${r3.dup}）`);
ok(r3.gold >= 0, `金币不为负（${r3.gold}）`);
ok(r3.blocks + r3.pending <= 30 + 5, `场上待选不超上限（${r3.blocks}+${r3.pending}）`);

// ---------- 4. 真满员（场上30+待选3）同步疯点：不崩、有提示、不扣钱 ----------
// 注：设计上场上满但待选栏<3时，抽卡进待选栏并正常扣款（PENDING_MAX=3）；
// 只有场上+待选全满才拒绝。同步循环内波次收入不会插入，金币可精确断言。
const r4 = await page.evaluate(() => {
  const G = window.__G;
  const cols = G.cmap ? G.cmap.cols : 5, rows = G.cmap ? G.cmap.rows : 6;
  G.blocks = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) G.blocks.push({ col: c, row: r, type: 'archer', star: 1, cd: 0 });
  G.pending = [1, 2, 3].map(() => ({ type: 'archer', rarity: 'common', star: 1 }));
  G.gold = 200;
  const btn = document.querySelector('#gachaBtn');
  for (let i = 0; i < 40; i++) btn.click();
  return { gold: G.gold, pending: G.pending.length, toast: document.querySelector('#toast')?.textContent || '' };
});
ok(r4.pending === 3, `真满员疯点不产生新待选（待选${r4.pending}）`);
ok(r4.gold === 200, `真满员疯点不扣钱（${r4.gold}）`);
ok(r4.toast.includes('都满了') || r4.toast.includes('金币不够'), `满员有提示（"${r4.toast}"）`);

ok(errs.length === 0, '零页面报错', JSON.stringify(errs.slice(0, 3)));
console.log('=== 抽卡连点压力测试 ===');
console.log(results.join('\n'));
console.log(fails ? `FAIL（${fails} 项未过）` : 'STRESS PASS');
await browser.close();
process.exit(fails ? 1 : 0);
