/* 游戏流程专项自检：开始横幅/暂停菜单回主菜单/菜单冻结/P键暂停 */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8978';
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log(`  ✓ ${n}`); } else { fail++; console.error(`  ✗ ${n}`); } };

const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${base}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(800);

/* 开始：横幅出现后淡出 */
await page.click('#btn-start');
await page.waitForTimeout(300);
await page.click('#tutorial-skip'); // 跳过教程，直接验证流程
await page.waitForTimeout(300);
ok(await page.evaluate(() => document.getElementById('wave-banner').textContent) === '准备迎战！', '开局显示「准备迎战」横幅');
await page.waitForFunction(() => document.getElementById('wave-banner').style.opacity === '0', { timeout: 30000 });
ok(true, '横幅按时不淡出');

/* P键暂停 */
await page.keyboard.press('p');
await page.waitForTimeout(200);
ok(await page.evaluate(() => document.getElementById('pause-panel').style.display === 'flex'), 'P键打开暂停面板');
await page.keyboard.press('p');
await page.waitForTimeout(200);
ok(await page.evaluate(() => document.getElementById('pause-panel').style.display === 'none'), 'P键继续关闭暂停面板');

/* 暂停菜单：回主菜单保留残局 */
await page.click('#btn-pause');
await page.waitForTimeout(200);
ok(await page.evaluate(() => !!document.getElementById('btn-pause-menu')), '暂停面板有回主菜单按钮');
await page.click('#btn-pause-menu');
await page.waitForTimeout(300);
ok(await page.evaluate(() => document.getElementById('overlay').style.display === 'flex'), '回主菜单后显示开始面板');
ok(await page.evaluate(() => document.getElementById('btn-start').textContent) === '继续上局', '残局保留可继续上局');
const t1 = await page.evaluate(() => window.__vg.game.time);
await page.waitForTimeout(1200);
const t2 = await page.evaluate(() => window.__vg.game.time);
ok(t1 === t2, `菜单停留时残局冻结（${t1} → ${t2}）`);

/* 继续上局恢复 */
await page.click('#btn-start');
await page.waitForTimeout(400);
const t3 = await page.evaluate(() => window.__vg.game.time);
await page.waitForFunction((t) => window.__vg.game.time > t, t3, { timeout: 30000 });
ok(true, `继续上局后逻辑恢复推进（${t3} → ${await page.evaluate(() => window.__vg.game.time)}）`);

ok(errors.length === 0, `全程无报错（${errors.length}条）${errors[0] ? '：' + errors[0].slice(0, 120) : ''}`);
console.log(`\n${pass} 通过, ${fail} 失败`);
await browser.close();
process.exit(fail ? 1 : 0);
