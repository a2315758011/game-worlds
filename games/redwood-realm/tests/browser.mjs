// 红杉秘境 - 浏览器端到端冒烟（playwright + swiftshader）
// 用法: node tests/browser.mjs [baseURL]
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8977';
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log(`  ✓ ${n}`); } else { fail++; console.error(`  ✗ ${n}`); } };

const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, ignoreHTTPSErrors: true });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${base}/index.html?autostart`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__rw && window.__rw.state, { timeout: 15000 });
await page.waitForTimeout(2500);

ok(errors.length === 0, `页面无报错（${errors.length}条）${errors[0] ? '：' + errors[0].slice(0, 120) : ''}`);
ok(await page.evaluate(() => document.getElementById('overlay').style.display === 'none'), 'autostart 跳过开始界面');

// 场景统计：光萤 12 枚
ok(await page.evaluate(() => window.__rw.orbs.length) === 12, '场景内 12 枚光萤');

// A/D 方向实测：yaw=0 时按 A 应向 -x，按 D 应向 +x
await page.evaluate(() => { const p = window.__rw.player; p.x = 0; p.z = 0; p.yaw = 0; });
await page.keyboard.down('KeyA');
await page.waitForTimeout(600);
await page.keyboard.up('KeyA');
const xAfterA = await page.evaluate(() => window.__rw.player.x);
ok(xAfterA < -0.05, `按 A 向左（x=${xAfterA.toFixed(2)} < 0）`);

await page.evaluate(() => { const p = window.__rw.player; p.x = 0; p.z = 0; });
await page.keyboard.down('KeyD');
await page.waitForTimeout(600);
await page.keyboard.up('KeyD');
const xAfterD = await page.evaluate(() => window.__rw.player.x);
ok(xAfterD > 0.05, `按 D 向右（x=${xAfterD.toFixed(2)} > 0）`);

// W 前进：yaw=0 时 z 应减小
await page.evaluate(() => { const p = window.__rw.player; p.x = 0; p.z = 0; });
await page.keyboard.down('KeyW');
await page.waitForTimeout(600);
await page.keyboard.up('KeyW');
const zAfterW = await page.evaluate(() => window.__rw.player.z);
ok(zAfterW < -0.05, `按 W 向前（z=${zAfterW.toFixed(2)} < 0）`);

// 收集一枚光萤：把玩家传送到光萤旁
const collected = await page.evaluate(() => {
  const rw = window.__rw;
  const o = rw.orbs.find(o => !o.userData.collected);
  rw.player.x = o.position.x; rw.player.z = o.position.z;
  return new Promise(res => setTimeout(() => res(rw.state.got), 400));
});
ok(collected === 1, '走近光萤可收集（计数 1）');

await page.screenshot({ path: '/tmp/rw-e2e.png' });
await browser.close();
console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
