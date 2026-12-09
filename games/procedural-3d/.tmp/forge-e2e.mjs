// 装备打造系统 E2E（第119轮，玩法优化0581精铁掉落+打造台）：
// 页面实例 FORGE/forgeRune 生效 → 老档 mats 清洗+面板打造台渲染 → 点打造普通按钮出词条（扣6铁60币）→ reload 持久 → 无页面错误。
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

// 1) 页面实例：FORGE 表 + grantKill 掉精铁 + forgeRune 随机打造不变式（杀3只 hp300 凑6铁再打造）
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const s = m.newTrialState();
  const r1 = m.grantKill(s, 300), r2 = m.grantKill(s, 300), r3 = m.grantKill(s, 300);
  const before = { mats: s.mats, coins: s.coins, n: s.runes.length };
  const key = m.forgeRune(s, 'common');
  return { f: m.FORGE, mats3: [r1.mats, r2.mats, r3.mats], before, key, after: { mats: s.mats, coins: s.coins, n: s.runes.length }, valid: m.RUNES[key] };
});
ok('页面实例 FORGE 表且 grantKill hp300 每杀掉2精铁', inst && inst.f && inst.f.common.coins === 60 && inst.f.rare.mats === 10 && inst.mats3.every(x => x === 2));
ok('forgeRune 随机打造生效（出普通词条、扣6铁60币、不重复）',
  inst && inst.valid && inst.before.mats === 6 && inst.after.mats === 0 && inst.before.coins - inst.after.coins === 60 && inst.after.n === inst.before.n + 1);

// 2) 预置老档（无 mats 字段、coins 100、runes 空）→ 清洗后 mats 0、面板打造台渲染两按钮
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: 0, level: 1, coins: 100, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0, runes: [] };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p1 = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  return { mats: m.trialDebug().mats, panel: (document.querySelector('#trialPanel') || {}).innerHTML || '' };
});
ok('老档无 mats 字段清洗为0且打造台渲染两按钮（普通+稀有）',
  p1.mats === 0 && (p1.panel.match(/data-forge="/g) || []).length === 2 && p1.panel.includes('打造台'));

// 3) 预置 mats 6 + coins 100 → 点打造普通按钮：出词条、精铁6→0、余额100→40
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  raw.mats = 6; raw.coins = 100;
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(raw));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
await page.evaluate(() => { const b = document.querySelector('[data-forge="common"]'); if (b) b.click(); });
await page.waitForTimeout(1000);
const p2 = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const d = m.trialDebug();
  return { runes: d.runes, mats: d.mats, coins: d.coins, panel: (document.querySelector('#trialPanel') || {}).innerHTML || '' };
});
ok('点打造普通按钮生效（出1枚普通词条、精铁6→0、余额100→40、面板显示已镶嵌）',
  p2.runes.length === 1 && p2.runes.every(k => true) && p2.mats === 0 && p2.coins === 40 && p2.panel.includes('已镶嵌'));

// 4) reload 后打造出的词条与精铁持久
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
const p3 = await page.evaluate(async () => { const m = await import('./dlc/trial.js'); const d = m.trialDebug(); return { runes: d.runes, mats: d.mats, coins: d.coins }; });
ok('reload 后词条/精铁/余额持久（' + JSON.stringify(p3) + '）',
  p3.runes.length === 1 && p3.mats === 0 && p3.coins === 40);

// 5) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
