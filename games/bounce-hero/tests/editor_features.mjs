// 编辑器新功能回归：初始金币/重名确认/实时校验（playwright）
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';
const results = []; let fails = 0;
const ok = (c, n, e = '') => { if (c) results.push(`  ✓ ${n}`); else { fails++; results.push(`  ✗ ${n} ${e}`); } };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
page.on('dialog', d => d.dismiss()); // 重名确认弹窗默认取消
await page.goto(`${BASE}/editor.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(800);

// 1. 实时校验：空图应显示警告
const v0 = await page.textContent('#valid');
ok(v0.includes('还不能保存'), `空图实时提示不合法（"${v0.trim()}"）`);

// 2. 画两点路线 → 校验变绿
const box = await page.locator('#cv').boundingBox();
const cell = box.width / 5; // 默认5列
const clickCell = (c, r) => page.mouse.click(box.x + (c + 0.5) * cell, box.y + (r + 0.5) * cell);
await clickCell(0, 0);
await clickCell(0, 2);
await page.waitForTimeout(300);
const v1 = await page.textContent('#valid');
ok(v1.includes('✅'), `画完路线实时变绿（"${v1.trim()}"）`);

// 3. 初始金币：改成50 → 草稿带 startGold=50
await page.fill('#goldInput', '50');
await page.waitForTimeout(300);
const draft = JSON.parse(await page.evaluate(() => localStorage.getItem('bhero_map_draft')));
ok(draft.startGold === 50, `草稿带初始金币（startGold=${draft.startGold}）`);
ok(Array.isArray(draft.path) && draft.path.length === 2, `路线已存（${draft.path.length}点）`);

// 4. 非法金币：输入9999当场归位1000，显示与实际一致
await page.fill('#goldInput', '9999');
await page.waitForTimeout(300);
const goldShown = await page.inputValue('#goldInput');
const v2 = await page.textContent('#valid');
ok(goldShown === '1000', `超限输入当场归位（显示${goldShown}）`);
ok(v2.includes('✅'), `归位后校验为绿（"${v2.trim()}"）`);
const draft2 = JSON.parse(await page.evaluate(() => localStorage.getItem('bhero_map_draft')));
ok(draft2.startGold === 1000, `超限导出截断到1000（${draft2.startGold}）`);

// 5. 重名确认：存两次同名，第二次弹确认，取消则不覆盖
await page.fill('#goldInput', '25');
await page.evaluate(() => { localStorage.removeItem('bhero_maps_v1'); });
await page.click('#libBtn');
await page.waitForTimeout(200);
let lib = JSON.parse(await page.evaluate(() => localStorage.getItem('bhero_maps_v1')));
ok(lib.length === 1, `首次存库成功（${lib.length}张）`);
// 恢复 dialog 处理为 dismiss（已设置），再点一次应被取消
await page.click('#libBtn');
await page.waitForTimeout(200);
lib = JSON.parse(await page.evaluate(() => localStorage.getItem('bhero_maps_v1')));
ok(lib.length === 1, `重名弹确认，取消不覆盖（仍${lib.length}张）`);

ok(errs.length === 0, '零页面报错', JSON.stringify(errs.slice(0, 3)));
console.log('=== 编辑器新功能验证 ===');
console.log(results.join('\n'));
console.log(fails ? `FAIL（${fails} 项未过）` : 'EDITOR PASS');
await browser.close();
process.exit(fails ? 1 : 0);
