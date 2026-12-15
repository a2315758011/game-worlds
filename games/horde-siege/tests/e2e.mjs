// E2E 测试：node tests/e2e.mjs（在 games/horde-siege 目录下执行；需 chromium）
// 桌面 1280×720 + 手机 390×844 双视口；核心流程走真实点击/触控；
// 升级触发与万人压测走 __HS 调试钩子（真实玩家无法等待数分钟，已注明）。
import { createServer } from 'http';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs');

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const MIME = { 'html': 'text/html', 'js': 'text/javascript', 'css': 'text/css', 'json': 'application/json' };
const server = createServer((req, res) => {
  const p = join(root, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  const type = existsSync(p) ? (MIME[p.split('.').pop()] || 'text/plain') : 'text/plain';
  res.writeHead(existsSync(p) ? 200 : 404, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*',
  });
  res.end(existsSync(p) ? readFileSync(p) : 'nf');
});
await new Promise(r => server.listen(8945, r));

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n); } };

const browser = await chromium.launch({ args: ['--no-sandbox'] });

async function openGame(vp) {
  const page = await browser.newPage({ viewport: vp });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    // 网络资源加载失败（沙箱对外网证书受限）不算游戏错误，音频加载已有兜底
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  await page.goto('http://127.0.0.1:8945/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  return { page, errors };
}

// ---------- 桌面流程 ----------
{
  console.log('桌面 1280×720');
  const { page, errors } = await openGame({ width: 1280, height: 720 });
  ok(await page.locator('#screen-start').isVisible(), '主菜单可见');
  ok(await page.locator('#btn-start').isEnabled(), '开始按钮可用');

  await page.click('#btn-start');
  await page.waitForTimeout(1500);
  ok(await page.locator('#hud').isVisible(), '进局后 HUD 显示');
  const alive1 = await page.evaluate(() => window.__HS.game.counts.enemies);
  ok(alive1 > 0, `敌潮开始刷出（同屏 ${alive1}）`);

  // WASD 移动
  const x0 = await page.evaluate(() => window.__HS.game.P.x);
  await page.keyboard.down('d');
  await page.waitForTimeout(800);
  await page.keyboard.up('d');
  const x1 = await page.evaluate(() => window.__HS.game.P.x);
  ok(x1 > x0 + 20, `键盘移动生效（x ${x0.toFixed(0)}→${x1.toFixed(0)}）`);

  // 击杀增长（站桩让子弹打中追上来的敌人）
  const k0 = await page.evaluate(() => window.__HS.game.S.kills);
  await page.waitForTimeout(4000);
  const k1 = await page.evaluate(() => window.__HS.game.S.kills);
  ok(k1 > k0, `自动开火有击杀（${k0}→${k1}）`);

  // 升级三选一（调试钩子触发，选择走真实点击）
  await page.evaluate(() => window.__HS.game.gainXp(60));
  await page.waitForTimeout(400);
  ok(await page.locator('#screen-levelup').isVisible(), '升级弹窗出现');
  await page.click('#levelup-cards .card');
  await page.waitForTimeout(300);
  ok(!(await page.locator('#screen-levelup').isVisible()), '选择后弹窗关闭并继续');

  // 万人压测（调试钩子）
  const stress = await page.evaluate(() => window.__HS.stress(10000));
  await page.waitForTimeout(1000);
  const stat = await page.evaluate(() => {
    const g = window.__HS.game, r = window.__HS.renderer;
    return { alive: g.counts.enemies, logic: g.S.lastLogicMs, inst: r.instanceCount, kind: r.kind };
  });
  ok(stress >= 9000, `压测铺怪 ${stress}`);
  ok(stat.alive >= 9900, `同屏敌人 ${stat.alive}`);
  ok(stat.logic < 8, `单帧逻辑 ${stat.logic.toFixed(2)}ms < 8ms`);
  ok(stat.inst > 2000, `实例化渲染 ${stat.inst} 个实例（${stat.kind}）`);

  // 关掉压测期间自然弹出的升级窗（真实游戏行为），再测暂停
  for (let i = 0; i < 6; i++) {
    if (!(await page.locator('#screen-levelup').isVisible())) break;
    await page.click('#levelup-cards .card');
    await page.waitForTimeout(250);
  }
  // 暂停/继续（真实点击）
  await page.click('#btn-pause');
  ok(await page.locator('#screen-pause').isVisible(), '暂停弹窗出现');
  await page.click('#btn-resume');
  await page.waitForTimeout(200);

  // 站桩等死（真实游戏过程，极限模式围杀约10-20秒）
  await page.evaluate(() => { window.__HS.game.S.god = false; });
  await page.waitForSelector('#screen-death', { timeout: 45000 });
  ok(true, '被围杀后结算画面出现');
  const deathText = await page.locator('#death-stats').textContent();
  ok(/击杀/.test(deathText), '结算含击杀统计');

  // 重开 + 存档恢复
  await page.click('#btn-restart');
  await page.waitForTimeout(800);
  ok(await page.locator('#hud').isVisible(), '再来一局生效');
  await page.evaluate(() => { window.__HS.game.S.over = true; window.__HS.game.S.running = false; });
  // 触发一次入档：模拟正常死亡入档
  await page.evaluate(() => {
    const w = window.__HS, s = w.save;
    s.best.kills = Math.max(s.best.kills || 0, w.game.S.kills);
    w.save = s;
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  const best = await page.locator('#best-line').textContent();
  ok(/最佳/.test(best) && !/还没有记录/.test(best), `重开后最佳记录保留（${best.trim()}）`);
  ok(errors.length === 0, `零运行错误${errors.length ? '：' + errors[0] : ''}`);
  await page.close();
}

// ---------- 手机流程 ----------
{
  console.log('手机 390×844');
  const { page, errors } = await openGame({ width: 390, height: 844 });
  await page.click('#btn-start');
  await page.waitForTimeout(1200);
  ok(await page.locator('#hud').isVisible(), '手机进局');

  // 触控摇杆：按住画布拖动（CDP 真实触摸）
  const y0 = await page.evaluate(() => window.__HS.game.P.y);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 600 }] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100, y: 600 - i * 10 }] });
    await page.waitForTimeout(40);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
  const y1 = await page.evaluate(() => window.__HS.game.P.y);
  ok(y1 < y0 - 15, `触控摇杆移动生效（y ${y0.toFixed(0)}→${y1.toFixed(0)}）`);

  // 手机压测：1万敌人逻辑耗时
  await page.evaluate(() => window.__HS.stress(10000));
  await page.waitForTimeout(800);
  const stat = await page.evaluate(() => {
    const g = window.__HS.game, r = window.__HS.renderer;
    return { alive: g.counts.enemies, logic: g.S.lastLogicMs, inst: r.instanceCount };
  });
  ok(stat.alive >= 9900, `手机同屏敌人 ${stat.alive}`);
  ok(stat.logic < 8, `手机单帧逻辑 ${stat.logic.toFixed(2)}ms < 8ms`);
  ok(stat.inst > 1500, `手机实例渲染 ${stat.inst}`);
  ok(errors.length === 0, `零运行错误${errors.length ? '：' + errors[0] : ''}`);
  await page.close();
}

await browser.close();
server.close();
console.log(`\nE2E 结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);
