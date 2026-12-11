// 金币来源说明 E2E（第122轮，玩法优化0601面板汇总收入途径）：
// 页面实例 coinSources 五项齐全 → 面板含「试炼币来源」区块与五项来源 → 贪婪层文案联动 → 无页面错误。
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

// 1) 页面实例：coinSources 五项齐全，规则文案与数值函数同源
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const c = m.coinSources(m.newTrialState());
  return { labels: c.map(x => x.label), kill: c[0].detail, wave: c[1].detail, recycle: c[4].detail, k100: m.killReward(100).coins, w3: m.waveClearBonus(3, null) };
});
ok('页面实例五项来源齐全（击杀/波次/阶段/宗师/回收）',
  inst.labels.join() === '击杀怪物,波次通关,阶段目标,宗师里程碑,装备回收');
ok('文案与数值函数同源（击杀5+强度/20→10币、第3波25币、回收40/75）',
  inst.kill.includes('5+强度/20') && inst.k100 === 10 && inst.wave.includes('10+5×波数') && inst.w3 === 25 && inst.recycle.includes('普通 +40 / 稀有 +75'));

// 2) 面板渲染：含「试炼币来源」区块与五项来源标签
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
ok('面板含试炼币来源区块且五项来源全部渲染',
  p1.includes('💰 试炼币来源') && ['击杀怪物', '波次通关', '阶段目标', '宗师里程碑', '装备回收'].every(x => p1.includes(x)));

// 3) 贪婪层联动：预置贪婪2层档，来源文案显示 +30%
await page.evaluate(async () => {
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  raw.perks.coin = 2;
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(raw));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p2 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
ok('贪婪2层档来源文案联动显示+30%', p2.includes('贪婪天赋 2 层收益 +30%'));

// 4) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
