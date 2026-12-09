// 装备对比面板 E2E（第120轮，玩法优化0586武器实战数值对比）：
// 页面实例 weaponCompare 生效 → 面板三张武器卡各带实战行 → 预置 Build 后实战数值随 Build 变化 → 点重锤切换 cur 跟随 → 无页面错误。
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

// 1) 页面实例：weaponCompare 三把齐全，新档数值=武器基础系数，cur 标记长剑
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const c = m.weaponCompare(m.newTrialState());
  return c;
});
ok('页面实例 weaponCompare 三把齐全且新档数值为基础系数（100/125/85，长剑使用中）',
  inst && inst.length === 3 && inst[0].key === 'sword' && inst[0].dmg === '100%' && inst[0].cd === '100%' &&
  inst[1].dmg === '125%' && inst[1].cd === '120%' && inst[2].dmg === '85%' && inst[2].cd === '80%' &&
  inst[0].cur === true && inst[1].cur === false);

// 2) 预置含 Build 档（dmg1级+狂战士专精+cd1级）→ 面板三张武器卡各带实战行且数值随 Build 变化（115/144/98）
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: 0, level: 1, coins: 100, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 1, hp: 0, cd: 1 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: 'dmg', mastery: 0, masteryDone: 0, runes: [] };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p1 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
ok('面板三张武器卡各带实战行且含 Build 数值（115%/144%/98%）',
  (p1.match(/data-weapon=/g) || []).length === 3 && p1.includes('实战 伤害 115%') && p1.includes('实战 伤害 144%') && p1.includes('实战 伤害 98%')); // 2026-12-09维护：词条系统(0566/0576)同面板复用「实战 伤害」文案，行数统计改按武器卡data-weapon计数

// 3) 点重锤切换：存档 weapon=hammer、使用中标记恰一处、实战行仍三处
await page.evaluate(() => { const b = document.querySelector('[data-weapon="hammer"]'); if (b) b.click(); });
await page.waitForTimeout(1000);
const p2 = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  return { weapon: m.trialDebug().weapon, panel: (document.querySelector('#trialPanel') || {}).innerHTML || '' };
});
ok('点重锤切换生效（weapon=hammer、使用中标记1处、武器卡3张）',
  p2.weapon === 'hammer' && (p2.panel.match(/使用中/g) || []).length === 1 && (p2.panel.match(/data-weapon=/g) || []).length === 3);

// 4) reload 后武器选择持久
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
const p3 = await page.evaluate(async () => { const m = await import('./dlc/trial.js'); return m.trialDebug().weapon; });
ok('reload 后武器选择持久（' + p3 + '）', p3 === 'hammer');

// 5) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
