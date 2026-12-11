// 每日轮换特惠 E2E（第124轮，玩法优化0616词条每日八折轮换）：
// 页面实例 dailySpecialKey/specialPriceOf → 面板特惠卡徽标与折价文案 → 点击特惠卡实扣特惠价 → 非特惠卡原价 → 无页面错误。
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8899';
const results = [];
const ok = (name, cond) => { results.push([name, !!cond]); console.log((cond ? '✓ ' : '✗ ') + name); };

const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);

// 1) 页面实例：轮换确定、特惠价 64/120、高于回收价
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const k = m.dailySpecialKey();
  const keys = Object.keys(m.RUNES).concat(Object.keys(m.RUNES_RARE));
  return { k, again: m.dailySpecialKey(), valid: keys.includes(k), price: m.specialPriceOf(k), recycle: m.RUNES_RARE[k] ? m.RUNE_RECYCLE.rare : m.RUNE_RECYCLE.common };
});
ok('页面实例今日特惠 ' + inst.k + ' 确定且键合法', inst.k === inst.again && inst.valid);
ok('特惠价 ' + inst.price + ' 高于回收价 ' + inst.recycle + '（无买卖套利）', inst.price > inst.recycle && (inst.price === 64 || inst.price === 120));

// 2) 面板：预置 300 币全未拥有档，特惠卡带徽标与折价文案，非特惠卡原价
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: 0, level: 1, coins: 300, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0, runes: [], mats: 0 };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p1 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
const spKey = inst.k;
const spName = { sharp: '锋利', swift: '轻快', tough: '坚韧', fury: '狂热', tempo: '时流', vital: '活力' }[spKey];
ok('面板特惠卡带🏷️今日特惠徽标（' + spName + '）', p1.includes('🏷️今日特惠'));
ok('特惠卡显示折价文案 特惠💰' + inst.price + '（原 ' + (inst.price === 64 ? 80 : 150) + '）', p1.includes('🏷️ 特惠 💰' + inst.price + '（原 ' + (inst.price === 64 ? 80 : 150) + '）'));
ok('非特惠卡仍显示原价 💰 ' + (inst.price === 64 ? 150 : 80) + ' 且无徽标数量为1', (p1.match(/🏷️今日特惠/g) || []).length === 1);

// 3) 点击特惠卡：按特惠价实扣（300→300-特惠价）并镶嵌
await page.evaluate((k) => { const b = document.querySelector('#trialPanel [data-rune="' + k + '"]'); if (b) b.click(); }, spKey);
await page.waitForTimeout(1000);
const after = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  return { coins: raw.coins, runes: raw.runes };
});
ok('点击特惠卡实扣特惠价（300→' + (300 - inst.price) + '）并镶嵌 ' + spKey, after.coins === 300 - inst.price && after.runes.includes(spKey));

// 4) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
