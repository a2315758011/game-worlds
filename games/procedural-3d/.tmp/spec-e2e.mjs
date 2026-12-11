// 职业专精路线 E2E（第112轮，玩法优化0531三选一一次性专精）：
// 页面实例专精表生效 → 面板渲染三选一 → 真浏览器点选定型 → reload 持久保留 → 无页面错误。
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

// 1) 页面实例专精表：三条齐全，chooseSpec 纯逻辑一次性
const spec = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const keys = Object.keys(m.SPECS);
  const s = {}; m.chooseSpec(s, 'hp');
  const again = m.chooseSpec(s, 'dmg');
  return { n: keys.length, hasHp: !!m.SPECS.hp, set: s.spec, again };
});
ok('页面实例专精表三条齐全且 chooseSpec 一次性', spec.n === 3 && spec.hasHp && spec.set === 'hp' && spec.again === false);

// 2) 面板渲染三选一（未选时）
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1200);
let specBtns = await page.evaluate(() => document.querySelectorAll('#trialPanel [data-spec]').length);
ok('面板渲染三张专精卡（实际 ' + specBtns + ' 张）', specBtns === 3);

// 3) 真浏览器点选专精：定型 + 面板切换为已定型 + trialInfo.spec 同步
await page.evaluate(() => { const b = document.querySelector('#trialPanel [data-spec="dmg"]'); if (b) b.click(); });
await page.waitForTimeout(1200);
const after = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  const panelTxt = document.querySelector('#trialPanel') ? document.querySelector('#trialPanel').innerHTML : '';
  return { info: m.trialInfo().spec, btns: document.querySelectorAll('#trialPanel [data-spec]').length,
    shaped: panelTxt.includes('狂战士专精') && panelTxt.includes('已定型') };
});
ok('点选后 trialInfo.spec=dmg 且面板显示已定型', after.info === 'dmg' && after.shaped);
ok('定型后专精卡消失（不可更改）', after.btns === 0);

// 4) reload 后专精持久保留（localStorage + 非法键清洗逻辑不误伤合法键）
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(12000);
const persisted = await page.evaluate(async () => { const m = await import('./dlc/trial.js'); return m.trialInfo().spec; });
ok('reload 后专精持久保留（' + persisted + '）', persisted === 'dmg');

// 5) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
