// 属性变化预览 E2E（第114轮，玩法优化0551当前→下一级数值预览）：
// 页面实例 upgradePreview 生效 → 面板强化区渲染预览行 → 满级线无预览 → 无页面错误。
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

// 1) 页面实例 upgradePreview：新档伤害预览 100%→110%
const pv = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const p = m.upgradePreview(m.newTrialState(), 'dmg');
  return typeof m.upgradePreview === 'function' ? p : null;
});
ok('页面实例 upgradePreview 生效（伤害 100%→110%）', pv && pv.cur === '100%' && pv.next === '110%');

// 2) 预置带币新档：开面板验证强化区渲染预览行
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: 0, level: 1, coins: 500, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0 };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const panel = await page.evaluate(() => {
  const el = document.querySelector('#trialPanel');
  return el ? el.innerHTML : '';
});
ok('面板强化区显示「伤害 100% → 110%」预览行', panel.includes('伤害 100% → <b'));
ok('三条强化线均有「当前 → 下一级」预览', (panel.match(/→ <b/g) || []).length === 3);

// 3) 满级线无预览行（伤害线满级后只剩两条预览）
await page.evaluate(() => { const close = document.querySelector('#trialClose'); if (close) close.click(); });
await page.evaluate(async () => {
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  raw.upg.dmg = 5;
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(raw));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const panel2 = await page.evaluate(() => {
  const el = document.querySelector('#trialPanel');
  return el ? el.innerHTML : '';
});
ok('伤害线满级后预览行消失（剩两条）', (panel2.match(/→ <b/g) || []).length === 2 && panel2.includes('已满级'));

// 4) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
