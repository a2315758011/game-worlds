// 沙盒新功能 E2E：区域探索 / 支撑开关 / 地形方案保存（第89轮，响应用户「用自己的浏览器跑」反馈）
// 流程：?mode=sandbox → 新建地图进图 → 验证画笔UI/探索tick/支撑开关
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8899';
const results = [];
const ok = (name, cond) => { results.push([name, !!cond]); console.log((cond ? '✓ ' : '✗ ') + name); };

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000); // 选图界面就绪

// 新建 60×60 米地图进图（#sbCreate 创建并跳转）
const entered = await page.evaluate(() => {
  const mgr = document.getElementById('sbMgr');
  if (!mgr) return false;
  const size = mgr.querySelector('#sbSize');
  if (size) size.value = '60';
  const create = mgr.querySelector('#sbCreate');
  if (!create) return false;
  create.click();
  return true;
});
ok('选图界面可点创建并进入', entered);
await page.waitForTimeout(20000); // 等跳转+进图初始化（软渲染慢）

const inWorld = await page.evaluate(() => ({
  bpBar: !!document.getElementById('bpBar'),
  bpBtn: !!document.getElementById('bpBtn'),
  tpSave: !!document.querySelector('[data-tsave]'),
  tpLoad: !!document.querySelector('[data-tload]'),
  exp: document.getElementById('exploreBox')?.querySelector('button')?.textContent || null,
}));
ok('进图后方块画笔栏已初始化', inWorld.bpBar || inWorld.bpBtn);
ok('地形画笔💾保存按钮存在', inWorld.tpSave);
ok('地形画笔📂加载按钮存在', inWorld.tpLoad);
ok('🧭探索徽标在位', !!inWorld.exp && inWorld.exp.includes('探索'));

// 支撑开关：点击切换高亮
const bsup = await page.evaluate(() => {
  const b = document.querySelector('[data-bsup]');
  if (!b) return null;
  const before = b.style.background;
  b.click();
  const after = b.style.background;
  b.click();
  return { changed: before !== after };
});
ok('🪨支撑按钮存在且点击切换高亮', bsup && bsup.changed);

// 探索 tick：等主循环跑几秒后本机应写入探索存档
await page.waitForTimeout(8000);
const expStore = await page.evaluate(() => localStorage.getItem('gw3d_explore_v1'));
const expBadge = await page.evaluate(() => document.getElementById('exploreBox')?.querySelector('button')?.textContent || '');
ok('探索存档已写入本机', !!expStore && expStore.includes(':'));
ok('探索计数已增长', /\d+\/121/.test(expBadge) && !expBadge.includes('0/121'));

// 地形方案保存链路：prompt 注入名字后点💾，应写入 localStorage（tp-preset-*）
const presetSaved = await page.evaluate(() => {
  window.prompt = () => 'e2e测试';
  const b = document.querySelector('[data-tsave]');
  if (!b) return false;
  b.click();
  return Object.keys(localStorage).filter(k => k.startsWith('tp-preset-')).length > 0;
});
ok('地形方案保存链路写入本机', presetSaved);

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await page.screenshot({ path: '.tmp/sandbox-e2e.png' }).catch(() => {});
await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
