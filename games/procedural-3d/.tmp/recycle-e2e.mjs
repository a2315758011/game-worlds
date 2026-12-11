// 装备回收 E2E（第121轮，玩法优化0596已镶嵌词条两步确认回收）：
// 页面实例 recycleRune/RUNE_RECYCLE 生效 → 预置锋利档面板锋利卡含回收入口 → 两步确认回收成功（runes清空、coins增加）→ reload 持久 → 无页面错误。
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

// 1) 页面实例：RUNE_RECYCLE 定价与 recycleRune 不变式（未拥有返回 false，不改动档）
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const s = m.newTrialState();
  const before = JSON.stringify(s);
  const r = m.recycleRune(s, 'sharp');
  return { recycle: m.RUNE_RECYCLE, r, unchanged: JSON.stringify(s) === before };
});
ok('页面实例回收定价 40/75 且未拥有回收返回false档不变',
  inst.recycle && inst.recycle.common === 40 && inst.recycle.rare === 75 && inst.r === false && inst.unchanged);

// 2) 预置已镶嵌锋利档 → 面板锋利卡含回收入口 → 两步确认回收
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const save = { xp: 0, level: 1, coins: 100, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0, runes: ['sharp'], mats: 0 };
  localStorage.setItem('gw3d_trial_v1', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p1 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
ok('面板锋利卡为已镶嵌态且含回收入口（+40💰）',
  p1.includes('已镶嵌 · ♻️回收 +40💰') && !p1.includes('再点确认回收'));

// 第一次点：进入确认态
await page.evaluate(() => { const b = document.querySelector('[data-rune="sharp"]'); if (b) b.click(); });
await page.waitForTimeout(800);
const p2 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
ok('第一次点进入确认态（再点确认回收 +40💰，词条未移除）',
  p2.includes('再点确认回收 +40💰'));

// 第二次点：执行回收
await page.evaluate(() => { const b = document.querySelector('[data-rune="sharp"]'); if (b) b.click(); });
await page.waitForTimeout(1000);
const p3 = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  return { debug: m.trialDebug(), panel: (document.querySelector('#trialPanel') || {}).innerHTML || '' };
});
ok('第二次点回收成功（runes清空、coins 100→140、面板回到未拥有态）',
  p3.debug.runes.length === 0 && p3.debug.coins === 140 && p3.panel.includes('💰 80') && !p3.panel.includes('已镶嵌'));

// 3) reload 后回收结果持久
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
const p4 = await page.evaluate(async () => { const m = await import('./dlc/trial.js'); const d = m.trialDebug(); return { runes: d.runes, coins: d.coins }; });
ok('reload 后回收持久（runes空、coins=140）', p4.runes.length === 0 && p4.coins === 140);

// 4) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
