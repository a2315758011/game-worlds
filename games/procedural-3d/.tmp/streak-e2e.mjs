// E2E 第134轮：0901 连续通关奖励——纯函数、面板连击规则说明、来源说明同源、无页面错误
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
await page.waitForTimeout(20000);

// 1. 页面实例纯函数：递增与封顶
const v = await page.evaluate(async () => {
  const t = await import('./dlc/trial.js');
  window.__trial = t;
  return [t.waveStreakBonus(1), t.waveStreakBonus(2), t.waveStreakBonus(7), t.waveStreakBonus(99)];
});
ok(JSON.stringify(v) === '[0,5,30,30]', '页面实例 waveStreakBonus 递增且封顶30');

// 2. 真实 UI：面板波次区含连击规则，金币来源含同源说明
await page.waitForSelector('#trialChip', { timeout: 60000 });
await page.click('#trialChip');
await page.waitForSelector('#trialPanel', { timeout: 10000 });
const ui = await page.evaluate(() => {
  const chip = document.querySelector('#trialChip');
  const panel = document.querySelector('#trialPanel');
  if (chip) chip.click();
  const txt = panel ? panel.innerText : '';
  return { opened: panel && panel.style.display === 'flex', waveRule: txt.includes('连续通关每波再+5'), srcRule: txt.includes('连续通关每波+5封顶+30'), waveBlock: txt.includes('波次挑战') };
});
ok(ui.opened, '试炼面板已打开');
ok(ui.waveBlock && ui.waveRule, '波次挑战区含连续通关规则说明');
ok(ui.srcRule, '试炼币来源含同源连击说明');

ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors[0] : ''));
await browser.close();
console.log(`\nE2E 结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
