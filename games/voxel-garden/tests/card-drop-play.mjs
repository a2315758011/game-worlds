/* 解锁卡牌掉落自玩验证：倍速打通第4关（夜晚），亲眼看卡牌抛物线掉落+点击拾取+入卡组 */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8978';
const browser = await chromium.launch({
  executablePath: '/usr/local/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

await page.goto(`${base}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
// 解锁到第4关（index 3 可打），通关它应掉落 寒冰豌豆+大蒜 两张卡
await page.evaluate(() => localStorage.setItem('voxel-garden-save-v1-level', '4'));
await page.evaluate(() => location.reload());
await page.waitForFunction(() => window.__vg && window.__vg.game, { timeout: 20000 });
await page.waitForTimeout(800);
await page.click('#btn-start');
await page.waitForTimeout(300);
await page.click('#tutorial-skip');
await page.waitForTimeout(300);
// 直接开第4关（index 3）
await page.evaluate(() => window.__vg.startGame(false, 3));
await page.waitForTimeout(500);

/* 加速 */
await page.evaluate((n) => {
  const g = window.__vg.game;
  const orig = g.step.bind(g);
  g.step = (dt) => { for (let i = 0; i < n; i++) orig(dt); };
}, 10 - 1);

/* 布阵：满阳光种向日葵+豌豆+坚果 */
await page.evaluate(() => window.__vg.pause());
await page.evaluate(() => { window.__vg.game.sun = 9999; });
const layout = [];
for (let r = 0; r < 5; r++) layout.push(['sunflower', r, 0]);
for (let r = 0; r < 5; r++) layout.push(['peashooter', r, 2]);
for (let r = 0; r < 5; r++) layout.push(['peashooter', r, 3]);
for (let r = 0; r < 5; r++) layout.push(['peashooter', r, 4]);
for (let r = 0; r < 5; r++) layout.push(['wallnut', r, 5]);
for (let r = 0; r < 5; r++) layout.push(['wallnut', r, 6]);
for (let i = 0; i < 60; i++) {
  const left = await page.evaluate((items) => {
    const g = window.__vg.game;
    g.cardCooldowns = {};
    for (let j = items.length - 1; j >= 0; j--) {
      const [t, r, c] = items[j];
      if (g.plant(t, r, c)) items.splice(j, 1);
    }
    return items.length;
  }, layout);
  if (!left) break;
  await page.waitForTimeout(800);
}
await page.evaluate(() => window.__vg.resume());
console.log('布阵完成，开始战斗（倍速x10）');

/* 盯住掉落：cardDrops 出现即截图（抛物线飞行中+落定），落定立即点击拾取 */
let picked = false, dropShot = 0;
const t0 = Date.now();
let result = null;
while (Date.now() - t0 < 300000) {
  await page.waitForTimeout(250);
  const s = await page.evaluate(() => {
    const g = window.__vg.game;
    return {
      state: g.state, wave: g.waveIndex + 1, zombies: g.zombies.length,
      drops: g.cardDrops.map(d => ({ id: d.id, type: d.type, y: +d.y.toFixed(2), settled: !!d.settled, emitted: !!d.emitted })),
      dropWait: +g.dropWait.toFixed(1),
    };
  });
  if (s.drops.length > 0 && dropShot < 2) {
    dropShot++;
    await page.screenshot({ path: `review/card-drop-${dropShot}.png` });
    console.log(`截图 card-drop-${dropShot}.png：`, JSON.stringify(s.drops), 'dropWait=', s.dropWait);
  }
  // 看到落定的卡立即拾取（模拟玩家点击，走逻辑层同一入口）
  if (s.drops.some(d => d.settled) && !picked && s.state === 'playing') {
    picked = true;
    const before = await page.evaluate(() => localStorage.getItem('voxel-garden-save-v1-level'));
    await page.evaluate(() => {
      const g = window.__vg.game;
      const d = g.cardDrops.find(x => x.settled);
      if (d) g.collectCardDrop(d.id);
    });
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({
      lv: localStorage.getItem('voxel-garden-save-v1-level'),
      toast: document.getElementById('toast').textContent,
      snowpeaDisplay: getComputedStyle(document.querySelectorAll('#cards .card')[2]).display,
      snowpeaLocked: document.querySelectorAll('#cards .card')[2].classList.contains('locked'),
      gameLv: window.__vg.game.unlockedLevel,
    }));
    console.log(`点击拾取：解锁等级(存档) ${before} → ${after.lv}，本局=${after.gameLv}`);
    console.log(`toast：${after.toast}`);
    console.log(`寒冰豌豆卡牌栏：display=${after.snowpeaDisplay} locked=${after.snowpeaLocked}`);
    await page.screenshot({ path: 'review/card-drop-picked.png' });
  }
  if (s.state !== 'playing') { result = s; break; }
  // 阳光兜底收集（模拟手速）
  await page.evaluate(() => { const g = window.__vg.game; for (const sun of [...g.suns]) g.collectSun(sun.id); });
}
console.log('终局状态：', JSON.stringify(result));
console.log('=== 报错 ===');
console.log(errors.length ? errors.slice(0, 10).join('\n') : '无');
await browser.close();
