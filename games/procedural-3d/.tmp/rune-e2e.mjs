// 装备词条组合 E2E（第117轮，玩法优化0566买断词条+组合共鸣）：
// 页面实例 RUNES/buyRune 生效 → 面板词条区渲染 → 买词条生效且预览联动 → reload 持久 → 无页面错误。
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

// 1) 页面实例：RUNES 三种、RUNE_COST=80、buyRune 扣费生效、重复/非法拒绝
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const s = m.newTrialState(); s.coins = 200;
  const bad = m.buyRune(s, 'gem');
  const okBuy = m.buyRune(s, 'sharp');
  const dup = m.buyRune(s, 'sharp');
  return { n: Object.keys(m.RUNES || {}).length, cost: m.RUNE_COST, bad, okBuy, dup, coins: s.coins, has: m.hasRune(s, 'sharp'), dmg: m.dmgMult(s) };
});
ok('页面实例 RUNES 三种且 buyRune 生效（非法拒绝、买锋利扣80、重复拒绝、伤害1.08）',
  inst && inst.n === 3 && inst.cost === 80 && inst.bad === false && inst.okBuy === true && inst.dup === false && inst.coins === 120 && inst.has === true && Math.abs(inst.dmg - 1.08) < 1e-9);

// 2) 预置老档（无 runes 字段、coins 500）→ 面板词条区渲染三卡且无已镶嵌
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
ok('老档进面板词条区渲染六卡（普通3+稀有3）且无已镶嵌',
  (panel1.match(/data-rune="/g) || []).length === 6 && panel1.includes('装备词条') && !panel1.includes('已镶嵌')); // 2026-12-09维护：稀有词条(0576)上线后词条卡3→6

// 3) 点锋利卡：购买生效，伤害预览 108% → 119%，余额 500→420
await page.evaluate(() => { const b = document.querySelector('[data-rune="sharp"]'); if (b) b.click(); });
await page.waitForTimeout(1000);
const after = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const el = document.querySelector('#trialPanel');
  const info = m.trialInfo();
  return { runes: m.trialDebug().runes, coins: info.coins, panel: el ? el.innerHTML : '' };
});
ok('点锋利卡购买生效且预览显示 108% → 119%（余额 500→420）',
  JSON.stringify(after.runes) === '["sharp"]' && after.coins === 420 && after.panel.includes('108%') && after.panel.includes('119%') && (after.panel.match(/已镶嵌/g) || []).length === 1);

// 4) reload 后词条持久保留
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
const r2 = await page.evaluate(async () => (await import('./dlc/trial.js')).trialDebug().runes);
ok('reload 后词条仍为锋利（持久保留）', JSON.stringify(r2) === '["sharp"]');

// 5) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
