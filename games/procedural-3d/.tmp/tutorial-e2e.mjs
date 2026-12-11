// E2E 第131轮：0836 随时重看教程——面板📖按钮切换教程区块显隐、文案纯函数、无页面错误
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (c, name) => { console.log((c ? '  ✓ ' : '  ✗ ') + name); c ? pass++ : fail++; };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto(BASE + '/index.html?mode=sandbox');
await page.click('#sbCreate');
await page.waitForTimeout(20000); // 等待世界与战斗模块就绪（开场1.2s会自动开面板）

// 1. 页面实例导出教程纯函数且文案含关键信息
const txt = await page.evaluate(async () => {
  const t = await import('./dlc/trial.js');
  window.__trial = t;
  return t.tutorialText();
});
ok(txt.includes('怪物出生点') && txt.includes('连击') && txt.includes('1.7'), '页面实例 tutorialText 文案含关键信息');

// 2. 真实 UI：打开面板（经试炼角标），教程区块初始可见性与显隐切换
await page.waitForSelector('#trialChip', { timeout: 60000 });
await page.click('#trialChip');
await page.waitForSelector('#trialPanel', { timeout: 10000 });
const ui = await page.evaluate(() => {
  const chip = document.querySelector('#trialChip');
  const panel = document.querySelector('#trialPanel');
  if (chip) chip.click();
  const opened = panel && panel.style.display === 'flex';
  const block = () => panel && panel.innerHTML.includes('怎么玩：');
  const before = block();               // showIntro=false 时显示教程
  const btn = panel.querySelector('[data-tutorial]');
  if (btn) btn.click();                 // 切换一次
  const after1 = block();
  if (btn) btn.click();                 // 再切回来
  const after2 = block();
  return { opened, before, hasBtn: !!btn, after1, after2 };
});
ok(ui.opened, '点击试炼角标可打开面板');
ok(ui.hasBtn, '面板标题栏存在📖教程按钮');
ok(ui.before !== ui.after1, '点📖按钮教程区块显隐切换');
ok(ui.before === ui.after2, '再点📖按钮教程区块恢复原状');

// 3. 教程文案在面板内与纯函数一致（区块显示时含「怎么玩：」开头文案）
ok(ui.before ? (await page.evaluate(() => document.querySelector('#trialPanel').innerHTML.includes('连击'))) : true, '面板内教程文案来自 tutorialText');

// 4. 无页面错误
ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors.join(' | ') : ''));

await browser.close();
console.log(`\nE2E 结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
