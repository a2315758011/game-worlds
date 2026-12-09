// 治疗药水 E2E（第127轮，玩法优化0646波次挑战主动回血）：
// 页面实例买/用药纯函数 → combatHeal 真实回血与上限截断 → 面板药水行渲染 → 点买实扣 → 受伤后点用真实回血 → 无页面错误。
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

// 1) 页面实例：买药扣费+1瓶；用药无药/满血 null，半血回50，上限截断回10
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const a = m.newTrialState(); a.coins = 100;
  const bought = m.buyPotion(a);
  const pAfterBuy = a.potions;
  const noPotion = m.usePotion(m.newTrialState(), 50, 100);
  const full = m.usePotion(a, 100, 100);
  const half = m.usePotion(a, 50, 100);
  const pAfterHalf = a.potions;
  const b = m.newTrialState(); b.potions = 2;
  const clip = m.usePotion(b, 90, 100);
  return { bought, coins: a.coins, pAfterBuy, noPotion, full, half, pAfterHalf, clip, p2: b.potions };
});
ok('买药扣30币+1瓶', inst.bought && inst.coins === 70 && inst.pAfterBuy === 1);
ok('无药/满血用药返回 null', inst.noPotion === null && inst.full === null);
ok('半血用药回50并消耗1瓶', inst.half && inst.half.healed === 50 && inst.pAfterHalf === 0);
ok('上限截断 90/100 只回10', inst.clip && inst.clip.healed === 10 && inst.p2 === 1);

// 2) combatHeal 真实回血：受伤60后回50到90，再回50截断到100只算10
const healSeq = await page.evaluate(async () => {
  const c = await import('./dlc/tower-defense/combat.js');
  c.damagePlayer(60);
  const afterDmg = c.combatStats().hp;
  const h1 = c.combatHeal(50);
  const afterHeal = c.combatStats().hp;
  const h2 = c.combatHeal(50);
  return { afterDmg, h1, afterHeal, h2, final: c.combatStats().hp };
});
ok('受伤60后生命为40', healSeq.afterDmg === 40);
ok('combatHeal(50) 实回50到90', healSeq.h1 === 50 && healSeq.afterHeal === 90);
ok('再回50截断到100只算10', healSeq.h2 === 10 && healSeq.final === 100);

// 3) 面板：预置 100币0药档，药水行渲染，点买实扣 100→70 持有1
const mkSave = (coins, potions) => ({ xp: 0, level: 1, coins, seenKills: 0, totalKills: 0, stageDone: 0, upg: { dmg: 0, hp: 0, cd: 0 }, perks: { dmg: 0, hp: 0, cd: 0, coin: 0, xp: 0 }, pendingChoices: 0, offer: null, onboarded: true, waveBest: 0, spec: null, mastery: 0, masteryDone: 0, weapon: 'sword', runes: [], mats: 0, potions });
await page.evaluate(() => { localStorage.removeItem('gw3d_trial_v1'); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.evaluate((s) => { localStorage.setItem('gw3d_trial_v1', JSON.stringify(s)); }, mkSave(100, 0));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const p1 = await page.evaluate(() => (document.querySelector('#trialPanel') || {}).innerHTML || '');
ok('面板药水行渲染（持有 0 瓶+定价说明）', p1.includes('治疗药水') && p1.includes('持有 0 瓶') && p1.includes('回复 50 血（💰30/瓶）'));
await page.evaluate(() => { const b = document.querySelector('#trialPanel [data-potion="buy"]'); if (b) b.click(); });
await page.waitForTimeout(800);
const afterBuy = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  return { coins: raw.coins, potions: raw.potions };
});
ok('点买实扣 100→70 持有1', afterBuy.coins === 70 && afterBuy.potions === 1);

// 4) 受伤后面板点用：真实回血 40→90，存档药水 1→0
await page.evaluate(async () => { (await import('./dlc/tower-defense/combat.js')).damagePlayer(60); });
await page.evaluate(() => { const b = document.querySelector('#trialPanel [data-potion="use"]'); if (b) b.click(); });
await page.waitForTimeout(800);
const afterUse = await page.evaluate(async () => {
  const raw = JSON.parse(localStorage.getItem('gw3d_trial_v1'));
  const c = await import('./dlc/tower-defense/combat.js');
  return { potions: raw.potions, hp: c.combatStats().hp };
});
ok('点用真实回血 40→90 且药水 1→0', afterUse.hp === 90 && afterUse.potions === 0);

// 5) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
