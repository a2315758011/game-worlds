// 成长方案重置 E2E（第115轮，玩法优化0556强化重置返还70%两步确认）：
// 页面实例 RESET_REFUND/spentUpgrades 生效 → 重置按钮显示返还额 → 两步确认后强化清零返币 → 无页面错误。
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

// 1) 页面实例 RESET_REFUND=0.7 且 spentUpgrades/resetUpgrades 生效
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  return { r: m.RESET_REFUND, spent: typeof m.spentUpgrades, reset: typeof m.resetUpgrades,
    zero: m.resetUpgrades(m.newTrialState()) };
});
ok('页面实例 RESET_REFUND===0.7 且 spentUpgrades/resetUpgrades 生效（新档重置返0）',
  inst && inst.r === 0.7 && inst.spent === 'function' && inst.reset === 'function' && inst.zero === 0);

// 2) 预置已投入档（dmg1+hp1=110试炼币，返还77）：重置按钮显示返还额
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: 0, level: 1, coins: 500, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 1, hp: 1, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0 };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const btn1 = await page.evaluate(() => {
  const el = document.querySelector('#trialReset');
  return el ? el.textContent : '';
});
ok('重置按钮存在且显示返还 77（60+50=110×0.7）', btn1.includes('重置强化') && btn1.includes('返还 77 💰'));

// 3) 两步确认：第一次点变确认态，再点执行重置（强化清零、返77币）
await page.evaluate(() => { const rb = document.querySelector('#trialReset'); if (rb) rb.click(); });
await page.waitForTimeout(800);
const btn2 = await page.evaluate(() => {
  const el = document.querySelector('#trialReset');
  return el ? el.textContent : '';
});
ok('第一次点击进入确认态（确认重置？再点一次）', btn2.includes('确认重置') && btn2.includes('再点一次'));
await page.evaluate(() => { const rb = document.querySelector('#trialReset'); if (rb) rb.click(); });
await page.waitForTimeout(1200);
const after = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const d = m.trialDebug();
  return { upg: d.upg, coins: d.coins };
});
ok('确认后强化全部清零且返还77币（500→577）',
  after.upg.dmg === 0 && after.upg.hp === 0 && after.upg.cd === 0 && after.coins === 577);

// 4) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
