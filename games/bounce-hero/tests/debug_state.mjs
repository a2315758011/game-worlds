// 调试：观察游戏为何不出结算
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8793';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 420, height: 800 }, hasTouch: true });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') pageErrors.push('[console] ' + m.text()); });

await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForSelector('#startBtn', { state: 'visible', timeout: 60000 });
await page.waitForTimeout(1500);
await page.click('#startBtn');
await page.waitForTimeout(2000);

await page.evaluate(() => {
  setInterval(() => {
    for (const [ovSel, cardSel] of [['#upgradeOv', '.upCard'], ['#relicOv', '.upCard'], ['#evoOv', '.upCard']]) {
      const ov = document.querySelector(ovSel);
      if (ov && !ov.classList.contains('hide')) {
        const c = document.querySelector(cardSel);
        if (c) c.click();
      }
    }
  }, 400);
});

for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(15000);
  const s = await page.evaluate(() => {
    const g = window.__G;
    if (!g) return { noG: true, wave: document.querySelector('#hudWave').textContent, life: document.querySelector('#hudLife').textContent, result: !document.querySelector('#result').classList.contains('hide') };
    return {
      wave: g.wave, life: g.life, gold: g.gold, waveActive: g.waveActive, interT: g.interT,
      monsters: g.monsters.length, balls: g.balls.length, blocks: g.blocks.length,
      upgradeOffer: !!g.upgradeOffer, relicOffer: !!g.relicOffer, evoChoice: !!g.evoChoice,
      endless: !!g.endless, dd: g.dd, screen: g.screen,
      resultVisible: !document.querySelector('#result').classList.contains('hide'),
      hudWave: document.querySelector('#hudWave').textContent,
    };
  });
  console.log(`t=${(i + 1) * 15}s ${JSON.stringify(s)}`);
  if (s.resultVisible) { console.log('RESULT VISIBLE'); break; }
}
console.log('pageerror:', pageErrors.length);
pageErrors.slice(0, 5).forEach(e => console.log('  ' + e.slice(0, 300)));
await browser.close();
