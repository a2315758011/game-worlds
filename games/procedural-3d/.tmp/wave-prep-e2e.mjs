// 环境危险预警 E2E（第126轮，玩法优化0641波次预告播报词缀效果数值）：
// 页面实例 wavePrepMsg 纯函数（四词缀效果数值/精英/无词缀）→ 真实 UI 开启波次后待战角标预告期渲染 → 无页面错误。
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

// 1) 页面实例 wavePrepMsg：词缀波预告含图标+名称+效果数值，精英与数量齐全
const inst = await page.evaluate(async () => {
  const m = await import('./dlc/trial.js');
  return {
    swift: m.wavePrepMsg(3, 7, 'swift', true),
    tough: m.wavePrepMsg(2, 5, 'tough', false),
    frenzy: m.wavePrepMsg(2, 5, 'frenzy', false),
    rich: m.wavePrepMsg(2, 5, 'rich', false),
    none: m.wavePrepMsg(1, 5, null, false),
  };
});
ok('迅捷精英波预告含 移速+35% 与精英标记', inst.swift.includes('💨迅捷·词缀（怪物移速 +35%）') && inst.swift.includes('（含精英）') && inst.swift.includes('7 只怪'));
ok('坚韧预告含 生命+40%', inst.tough.includes('🛡️坚韧·词缀（怪物生命 +40%）'));
ok('狂暴预告含 攻击+30%', inst.frenzy.includes('💢狂暴·词缀（怪物攻击 +30%）'));
ok('丰饶预告含 奖励+50%', inst.rich.includes('💰丰饶·词缀（通关奖励 +50%）'));
ok('首波无词缀明示「无词缀」', inst.none.includes('无词缀') && !inst.none.includes('词缀（'));

// 2) 真实 UI：开启波次挑战，待战角标进入预告期并持续渲染
await page.evaluate(() => { const chip = document.querySelector('#trialChip'); if (chip) chip.click(); });
await page.waitForTimeout(1500);
const started = await page.evaluate(() => {
  const btn = document.querySelector('#trialPanel [data-wave="start"]');
  if (btn) btn.click();
  return !!btn;
});
ok('面板存在波次挑战开始按钮并已点击', started);
await page.waitForTimeout(2600); // 2026-12-09维护：toast改同拍排队依次显示，「波次挑战开始」排在预告toast后约1.5s显示，须等足再读
const chipTxt = await page.evaluate(() => {
  const w = document.querySelector('#waveChip');
  return { visible: w && w.style.display !== 'none', text: w ? w.textContent : '' };
});
ok('待战角标预告期可见且含倒计时', chipTxt.visible && chipTxt.text.includes('后来袭') && chipTxt.text.includes('第 1 波'));
const toastTxt = await page.evaluate(() => (document.querySelector('#toast') || {}).textContent || '');
ok('开启波次有挑战开始提示（' + (toastTxt || '无toast') + '）', toastTxt.includes('波次挑战开始'));

// 3) 无页面错误
ok('无页面错误（pageerror/console.error 共 ' + errors.length + ' 条）', errors.length === 0);
if (errors.length) console.log(errors.slice(0, 5).join('\n'));

await browser.close();
const pass = results.filter(r => r[1]).length;
console.log(`\n结果: ${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
