// 词条购买前后属性展示 E2E（第125轮，玩法优化0631未拥有词条卡实战预览）：
// 页面实例 runePreview 纯函数 → 面板未拥有卡预览行数量与文案 → 共鸣联动预览 → 已拥有卡无预览 → 点击特惠购买后预览数递减 → 无页面错误。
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

// 1) 页面实例：runePreview 纯函数——新档锋利仅伤害 100%→108%，已拥有返回 null
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const p = m.runePreview({ runes: [] }, 'sharp');
  return { p, owned: m.runePreview({ runes: ['sharp'] }, 'sharp') };
});
ok('页面实例 runePreview 新档锋利 伤害 100%→108%', inst.p.length === 1 && inst.p[0].label === '伤害' && inst.p[0].cur === '100%' && inst.p[0].next === '108%');
ok('已拥有词条预览返回 null', inst.owned === null);

// 2) 面板：全未拥有档，6 张词条卡全带「实战 →」预览行
const mkSave = (runes, coins) => ({ xp: 0, level: 1, coins, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0, runes, mats: 0 });
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate((s) => { localStorage.setItem('gw3d_trial_v1', JSON.stringify(s)); }, mkSave([], 300));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p1 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
const pvCount = (p1.match(/实战 [伤冷生][^<]*→/g) || []).length;
ok('全未拥有档 6 张词条卡全带实战预览行（实得 ' + pvCount + '）', pvCount === 6);
ok('锋利卡显示 伤害 100%→108%', p1.includes('实战 伤害 100%→108%'));

// 3) 预置锋利档：轻快卡显示共鸣联动冷却 100%→87%，锋利卡无预览（已镶嵌）
await page.evaluate((s) => { localStorage.setItem('gw3d_trial_v1', JSON.stringify(s)); }, mkSave(['sharp'], 300));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p2 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
ok('锋利档轻快卡显示共鸣联动 冷却 100%→87%', p2.includes('实战 冷却 100%→87%'));
const pv2 = (p2.match(/实战 [伤冷生][^<]*→/g) || []).length;
ok('已拥有锋利后预览行降为 5（实得 ' + pv2 + '）', pv2 === 5);

// 4) 点击今日特惠卡（fury 120）：实扣 300→180 并镶嵌，预览行再降为 4
const spKey = await page.evaluate(async () => (await import('./dlc/trial.js')).dailySpecialKey());
await page.evaluate((k) => { const b = document.querySelector('#trialPanel [data-rune="' + k + '"]'); if (b) b.click(); }, spKey);
await page.waitForTimeout(1000);
const after = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  return { coins: raw.coins, runes: raw.runes };
});
ok('点击特惠卡实扣 300→180 并镶嵌 ' + spKey, after.coins === 180 && after.runes.includes(spKey) && after.runes.includes('sharp'));
const p3 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
const pv3 = (p3.match(/实战 [伤冷生][^<]*→/g) || []).length;
ok('购买后预览行降为 4（实得 ' + pv3 + '）', pv3 === 4);

// 5) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
