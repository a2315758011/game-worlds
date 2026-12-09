// 装备稀有度层级 E2E（第118轮，玩法优化0576紫色稀有词条）：
// 页面实例 RUNES_RARE/buyRune 生效 → 老档面板渲染稀有行三卡（紫色含稀有标签）→ 点时流购买生效（扣150）→ 老档稀有键清洗保留+reload 持久 → 无页面错误。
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

// 1) 页面实例：RUNES_RARE 三种、单价150、buyRune 扣费生效、重复/非法拒绝、伤害1.15
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const s = m.newTrialState(); s.coins = 300;
  const bad = m.buyRune(s, 'gem');
  const okBuy = m.buyRune(s, 'fury');
  const dup = m.buyRune(s, 'fury');
  return { n: Object.keys(m.RUNES_RARE || {}).length, cost: m.RUNE_RARE_COST, bad, okBuy, dup, coins: s.coins, has: m.hasRune(s, 'fury'), dmg: m.dmgMult(s) };
});
ok('页面实例 RUNES_RARE 三种且 buyRune 生效（非法拒绝、买狂热扣150、重复拒绝、伤害1.15）',
  inst && inst.n === 3 && inst.cost === 150 && inst.bad === false && inst.okBuy === true && inst.dup === false && inst.coins === 150 && inst.has === true && Math.abs(inst.dmg - 1.15) < 1e-9);

// 2) 预置老档（runes 含 fury+非法键重复、coins 500）→ 清洗后面板渲染六卡（普通3+稀有3）、稀有卡带稀有标签、狂热已镶嵌
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: 0, level: 1, coins: 500, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0, runes: ['fury', 'gem', 'fury'] };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const panel1 = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const el = document.querySelector('#trialPanel');
  return { panel: el ? el.innerHTML : '', runes: m.trialDebug().runes };
});
ok('老档清洗保留狂热剔除非法键（去重后 [fury]）', JSON.stringify(panel1.runes) === '["fury"]');
ok('面板渲染六卡（普通3+稀有3）且稀有行带「稀有」标签',
  (panel1.panel.match(/data-rune="/g) || []).length === 6 && panel1.panel.includes('稀有词条') && (panel1.panel.match(/>稀有</g) || []).length === 3);
ok('狂热卡显示已镶嵌且余额仍 500',
  panel1.panel.includes('已镶嵌') && panel1.panel.includes('💰 500'));

// 3) 点时流卡：稀有购买生效，余额 500→350
await page.evaluate(() => { const b = document.querySelector('[data-rune="tempo"]'); if (b) b.click(); });
await page.waitForTimeout(1000);
const after = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  return { runes: m.trialDebug().runes, coins: m.trialInfo().coins, panel: (document.querySelector('#trialPanel') || {}).innerHTML || '' };
});
ok('点时流卡购买生效（runes=[fury,tempo]、余额 500→350、已镶嵌两处）',
  JSON.stringify(after.runes) === '["fury","tempo"]' && after.coins === 350 && (after.panel.match(/已镶嵌/g) || []).length === 2);

// 4) reload 后稀有词条持久保留
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
const r2 = await page.evaluate(async () => (await import('./dlc/trial.js')).trialDebug().runes);
ok('reload 后稀有词条仍为 [fury,tempo]（持久保留）', JSON.stringify(r2) === '["fury","tempo"]');

// 5) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
