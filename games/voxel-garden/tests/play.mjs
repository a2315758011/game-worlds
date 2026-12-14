/* 自动试玩一局：加速推进，定期截图+记录状态，人工复盘问题 */
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8977';
const SPEED = 8; // 逻辑加速倍数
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
await page.waitForTimeout(1500);
await page.click('#btn-start');
await page.waitForTimeout(300);
await page.click('#tutorial-skip');
await page.waitForTimeout(300);

/* 加速：逻辑每帧多跑 SPEED-1 步 */
await page.evaluate((n) => {
  const g = window.__vg.game;
  const orig = g.step.bind(g);
  g.step = (dt) => { for (let i = 0; i < n; i++) orig(dt); };
}, SPEED - 1);

/* 像玩家一样布阵：先暂停再等冷却逐个种，前两列向日葵，2-4列豌豆，第5列坚果 */
await page.evaluate(() => window.__vg.pause());
await page.evaluate(() => { window.__vg.game.sun = 9999; });
const layout = [];
for (let r = 0; r < 5; r++) layout.push(['sunflower', r, 0]);
for (let r = 0; r < 5; r++) layout.push(['peashooter', r, 2]);
for (let r = 0; r < 5; r++) layout.push(['peashooter', r, 3]);
for (let r = 0; r < 5; r++) layout.push(['wallnut', r, 5]);
for (let i = 0; i < 60; i++) { // 最多等60轮把阵型种满
  const left = await page.evaluate((items) => {
    const g = window.__vg.game;
    g.cardCooldowns = {}; // 暂停期间冷却不走，模拟冷却结束再种
    for (let j = items.length - 1; j >= 0; j--) {
      const [t, r, c] = items[j];
      if (g.plant(t, r, c)) items.splice(j, 1);
    }
    return items.length;
  }, layout);
  if (!left) break;
  await page.waitForTimeout(1000);
}
await page.evaluate(() => window.__vg.resume());

const log = [];
let shot = 0;
const t0 = Date.now();
while (Date.now() - t0 < 240000) { // 最多4分钟真实时间
  await page.waitForTimeout(3000);
  const s = await page.evaluate(() => {
    const g = window.__vg.game;
    return {
      state: g.state, level: g.level, wave: g.waveIndex + 1, waves: g.levelWaves ? g.levelWaves.length : '?',
      sun: Math.round(g.sun), plants: g.plants.length, zombies: g.zombies.length,
      kills: g.kills, mowers: g.mowers ? g.mowers.filter(m => !m.used).length : '?',
      sunsOnField: g.suns.length,
    };
  });
  log.push(s);
  shot++;
  await page.screenshot({ path: `review/play-${String(shot).padStart(2, '0')}.png` });
  if (s.state !== 'playing') { log.push({ STOP: s.state }); break; }
  /* 像玩家一样随手收阳光（点不到的用接口兜底，模拟手速） */
  await page.evaluate(() => {
    const g = window.__vg.game;
    for (const s of [...g.suns]) g.collectSun(s.id);
  });
}

console.log('=== 每次快照状态 ===');
for (const l of log) console.log(JSON.stringify(l));
console.log('=== 报错 ===');
console.log(errors.length ? errors.slice(0, 10).join('\n') : '无');
await browser.close();
