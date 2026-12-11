// 满级后成长目标 E2E（第113轮，玩法优化0546宗师之路）：
// 页面实例宗师常量 → 预置满级档验证面板宗师行 → trialInfo 含宗师字段 → 无页面错误。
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

// 1) 页面实例宗师常量：每50杀 +100💰
const consts = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  return { step: m.MASTERY_STEP, reward: m.MASTERY_REWARD };
});
ok('页面实例 MASTERY_STEP=50 且 MASTERY_REWARD=100', consts.step === 50 && consts.reward === 100);

// 2) 预置满级档：写满级存档 → reload → 开面板验证宗师行
await page.evaluate(() => {
  localStorage.removeItem('gw3d_trial_v1');
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: m.xpNeed(20) - 1, level: 20, coins: 500, seenKills: 0, totalKills: 100, stageDone: 5, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0 };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const panel = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const el = document.querySelector('#trialPanel');
  return { txt: el ? el.innerHTML : '', info: m.trialInfo() };
});
ok('满级档面板显示「宗师之路」进度行', panel.txt.includes('宗师之路'));
ok('满级档 trialInfo level=20 且 mastery=0', panel.info.level === 20 && panel.info.mastery === 0);

// 3) trialInfo 暴露宗师字段
ok('trialInfo 含 mastery/masteryDone 字段', 'mastery' in panel.info && 'masteryDone' in panel.info);

// 4) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
