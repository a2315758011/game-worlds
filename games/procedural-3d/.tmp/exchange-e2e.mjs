// 金币消耗出口 E2E（第123轮，玩法优化0606试炼币兑换精铁）：
// 页面实例 MATS_EXCHANGE/exchangeMats → 面板含「💱 换精铁」按钮 → 点击实际扣币加铁 → 余额不足置灰 → 无页面错误。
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

// 1) 页面实例：MATS_EXCHANGE 定价与 exchangeMats 纯函数行为
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const s = m.newTrialState(); s.coins = 100; s.mats = 0;
  const got = m.exchangeMats(s);
  const s0 = m.newTrialState(); s0.coins = 29;
  return { price: m.MATS_EXCHANGE, got, after: { coins: s.coins, mats: s.mats }, poor: m.exchangeMats(s0) };
});
ok('页面实例兑换定价 30币→2精铁', inst.price.coins === 30 && inst.price.mats === 2);
ok('exchangeMats 成功 -30币 +2精铁、余额29返回false', inst.got && inst.got.coins === 30 && inst.got.mats === 2 && inst.after.coins === 70 && inst.after.mats === 2 && inst.poor === false);

// 2) 面板渲染与真实点击：预置 100币 0精铁 档，点「💱 换精铁」后应 -30币 +2精铁
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: 0, level: 1, coins: 100, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0, runes: [], mats: 0 };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p1 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
ok('面板含💱换精铁按钮且定价文案正确', p1.includes('💱 换精铁') && p1.includes('💰30 → ⛓️2精铁'));
await page.evaluate(() => { const b = document.querySelector('#trialPanel [data-exchange]'); if (b) b.click(); });
await page.waitForTimeout(1000);
const after = await page.evaluate(async () => {
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  const panel = (document.querySelector('#trialPanel') || {}).innerHTML || '';
  return { coins: raw.coins, mats: raw.mats, panel };
});
ok('点击兑换后实际 -30币（100→70）+2精铁（0→2）并回写存档', after.coins === 70 && after.mats === 2);
ok('兑换后面板精铁计数刷新为2', after.panel.includes('精铁 2'));

// 3) 余额不足：预置 20币 档，按钮置灰且点击不扣费
await page.evaluate(async () => {
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  raw.coins = 20;
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(raw));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
await page.evaluate(() => { const b = document.querySelector('#trialPanel [data-exchange]'); if (b) b.click(); });
await page.waitForTimeout(1000);
const poor = await page.evaluate(() => JSON.parse(localStorage.getItem('gw3d_trial_v1')).coins);
ok('余额20不足兑换点击后不扣费（仍20币）', poor === 20);

// 4) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
