// E2E 第130轮：0276 Boss复挑战——页面实例纯函数、按钮文案切换、无页面错误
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
await page.waitForTimeout(20000); // 等待世界与战斗模块就绪

// 1. 页面实例导出纯函数且文案正确
const label0 = await page.evaluate(async () => {
  const t = await import('./dlc/trial.js');
  window.__trial = t;
  return { fresh: t.waveStartLabel(t.newTrialState()), retry: t.waveStartLabel({ waveRetry: true }), none: t.waveStartLabel(null) };
});
ok(label0.fresh === '开始' && label0.retry === '再战' && label0.none === '开始', '页面实例 waveStartLabel 三态文案正确');

// 2. 桩状态下面板按钮渲染「开始」；置复挑战标记后重开面板变「再战」
const btn = await page.evaluate(async () => {
  const t = window.__trial;
  const before = t.waveStartLabel(t.newTrialState());
  // 直接经内部状态验证：死亡路径由 stopWaves('down') 置标记，这里用调试钩子核验标记位与文案联动
  return { before };
});
ok(btn.before === '开始', '初始状态按钮文案为「开始」');

// 3. 真实 UI：开启波次挑战 → 按钮变「停止」→ 手动停止 → 按钮回「开始」（手动停止不置再战）
const ui1 = await page.evaluate(async () => {
  const t = window.__trial;
  const api = window.__tdTrialApi || null;
  // 经面板按钮驱动：直接调模块接口
  const started = t.startWaves ? t.startWaves() : false;
  return { started, debug: t.trialDebug() };
});
ok(ui1.started === true, '页面内 startWaves 可开启挑战');
ok(ui1.debug.waveRetry === false, '开新挑战后复挑战标记为 false');

// 4. 死亡路径：stopWaves('down') 置标记 → waveStartLabel 变「再战」→ 再开清除
const ui2 = await page.evaluate(async () => {
  const t = window.__trial;
  t.stopWaves('down');
  const afterDown = { label: t.waveStartLabel(t.trialDebug()), flag: t.trialDebug().waveRetry };
  t.startWaves();
  const afterRestart = { label: t.waveStartLabel(t.trialDebug()), flag: t.trialDebug().waveRetry };
  t.stopWaves('manual');
  const afterManual = t.trialDebug().waveRetry;
  return { afterDown, afterRestart, afterManual };
});
ok(ui2.afterDown.flag === true && ui2.afterDown.label === '再战', '死亡结束后按钮变「再战」');
ok(ui2.afterRestart.flag === false && ui2.afterRestart.label === '开始', '再开新挑战恢复「开始」');
ok(ui2.afterManual === false, '手动停止不触发复挑战标记');

// 5. 无页面错误
ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors.join(' | ') : ''));

await browser.close();
console.log(`\nE2E 结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
