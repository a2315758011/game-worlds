// 武器类型差异 E2E（第116轮，玩法优化0561三把武器伤害/冷却取舍随时切换）：
// 页面实例 WEAPONS/chooseWeapon 生效 → 面板三卡渲染 → 点重锤切换生效且预览含武器加成 → reload 持久 → 无页面错误。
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

// 1) 页面实例：WEAPONS 三把、chooseWeapon 生效、新档默认长剑
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const s = m.newTrialState();
  return { n: Object.keys(m.WEAPONS || {}).length, def: s.weapon, pick: m.chooseWeapon(s, 'hammer'), now: s.weapon, bad: m.chooseWeapon(s, 'axe') };
});
ok('页面实例 WEAPONS 三把且 chooseWeapon 生效（默认长剑、切重锤成功、非法键拒绝）',
  inst && inst.n === 3 && inst.def === 'sword' && inst.pick === true && inst.now === 'hammer' && inst.bad === false);

// 2) 预置老档（无 weapon 字段）→ 面板武器区渲染三卡且长剑「使用中」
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
const panel1 = await page.evaluate(() => {
  const el = document.querySelector('#trialPanel');
  return el ? el.innerHTML : '';
});
ok('老档进面板武器区渲染三卡且长标「使用中」',
  (panel1.match(/data-weapon="/g) || []).length === 3 && panel1.includes('长剑') && panel1.includes('使用中'));

// 3) 点重锤卡：切换生效，伤害预览变为 125% → 138%（1.25 / 1.1×1.25）
await page.evaluate(() => { const b = document.querySelector('[data-weapon="hammer"]'); if (b) b.click(); });
await page.waitForTimeout(1000);
const after = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const el = document.querySelector('#trialPanel');
  return { w: m.trialDebug().weapon, panel: el ? el.innerHTML : '' };
});
ok('点重锤卡切换生效且面板预览显示 125% → 138%',
  after.w === 'hammer' && after.panel.includes('125%') && after.panel.includes('138%') && (after.panel.match(/使用中/g) || []).length === 1);

// 4) reload 后武器持久保留
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
const w2 = await page.evaluate(async () => (await import('./dlc/trial.js')).trialDebug().weapon);
ok('reload 后武器仍为重锤（持久保留）', w2 === 'hammer');

// 5) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
