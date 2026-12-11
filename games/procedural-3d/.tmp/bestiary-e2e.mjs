// E2E 第133轮：0821 敌人机制图鉴——面板常驻图鉴区块、纯函数渲染、无页面错误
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

// 1. 页面实例导出图鉴纯函数，6条且数值齐全
const es = await page.evaluate(async () => {
  const t = await import('./dlc/trial.js');
  window.__trial = t;
  return t.bestiaryEntries();
});
ok(Array.isArray(es) && es.length === 6, '页面实例 bestiaryEntries 返回6条');
ok(es.some(e => e.detail.includes('伤害×2')) && es.some(e => e.detail.includes('66%')), '图鉴含弱点双倍与Boss阶段数值');

// 2. 真实 UI：打开面板，图鉴区块常驻可见
await page.waitForSelector('#trialChip', { timeout: 60000 });
await page.click('#trialChip');
await page.waitForSelector('#trialPanel', { timeout: 10000 });
const ui = await page.evaluate(() => {
  const chip = document.querySelector('#trialChip');
  const panel = document.querySelector('#trialPanel');
  if (chip) chip.click();
  const opened = panel && panel.style.display === 'flex';
  const txt = panel ? panel.innerText : '';
  return { opened, hasTitle: txt.includes('敌人图鉴'), hasWeak: txt.includes('弱点部位'), hasBoss: txt.includes('多阶段Boss'), hasPanic: txt.includes('低血恐慌'), hasAffix: txt.includes('波次词缀') };
});
ok(ui.opened, '试炼面板已打开');
ok(ui.hasTitle, '面板含「敌人图鉴」区块标题');
ok(ui.hasWeak && ui.hasBoss, '图鉴含弱点部位与多阶段Boss条目');
ok(ui.hasPanic && ui.hasAffix, '图鉴含低血恐慌与波次词缀条目');

// 3. 教程切换不影响图鉴（图鉴常驻）
await page.evaluate(() => { document.querySelector('#trialPanel [data-tutorial]').click(); });
const persist = await page.evaluate(() => {
  const panel = document.querySelector('#trialPanel');
  const txt = panel.innerText;
  return { tutorialGone: !txt.includes('怎么玩：'), bestiaryStill: txt.includes('敌人图鉴') };
});
ok(persist.tutorialGone && persist.bestiaryStill, '教程收起后图鉴仍常驻显示');

ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors[0] : ''));
await browser.close();
console.log(`\nE2E 结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
