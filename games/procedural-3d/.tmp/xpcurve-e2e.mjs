// 经验升级曲线 E2E（第111轮，玩法优化0521二次曲线前快后缓）：
// 页面实例新曲线生效 → 单调+级差递增 → trialInfo 首级 next=52 → 无页面错误。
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

// 1) 页面实例加载新曲线模块，取值正确
const curve = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  return { n1: m.xpNeed(1), n2: m.xpNeed(2), n20: m.xpNeed(20) };
});
console.log('  曲线取值:', JSON.stringify(curve));
ok('页面实例新曲线生效 xpNeed(1)=52 xpNeed(2)=78 xpNeed(20)=1230', curve.n1 === 52 && curve.n2 === 78 && curve.n20 === 1230);

// 2) 单调递增 + 级差递增（1..20）
const mono = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  let vals = [];
  for (let l = 1; l <= 20; l++) vals.push(m.xpNeed(l));
  let mono = true, gaps = true;
  for (let i = 1; i < vals.length; i++) { if (vals[i] <= vals[i - 1]) mono = false; if (i > 1 && vals[i] - vals[i - 1] <= vals[i - 1] - vals[i - 2]) gaps = false; }
  return { mono, gaps, vals };
});
console.log('  曲线序列:', mono.vals.join(','));
ok('曲线1..20单调递增', mono.mono);
ok('级差逐级递增（前快后缓）', mono.gaps);

// 3) trialInfo 首级状态：level=1 且 next=52
const info = await page.evaluate(async () => { const m = await import('./dlc/trial.js'); return m.trialInfo(); });
console.log('  trialInfo:', JSON.stringify(info));
ok('trialInfo level=1 且 next=52', info && info.level === 1 && info.next === 52);

// 4) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
