// 双路线对战冒烟（2026-12-06 用户定）：两页真实连 MQTT，验证建房→加入→同图开局→各走各的路线
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';
const results = [];
let fails = 0;
function ok(cond, name, extra = '') {
  if (cond) results.push(`  ✓ ${name}`);
  else { fails++; results.push(`  ✗ ${name} ${extra}`); }
}

const browser = await chromium.launch();
const mk = async () => {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 800 }, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForSelector('#startBtn', { state: 'visible', timeout: 60000 });
  await page.waitForTimeout(800);
  // 三选一强化/遗物/进化弹窗自动点第一张，不卡波次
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
  return { ctx, page, errs };
};

const A = await mk(); // 房主（玩家一）
const B = await mk(); // 对手（玩家二）

// 1. 房主开双路线对战房间，取房间码
await A.page.click('#dualCreateBtn');
await A.page.waitForTimeout(6000);
const status = await A.page.textContent('#mpStatus');
const m = status.match(/双路线对战 ([A-Z0-9]{4})/);
ok(!!m, '房主开出双路线对战房间并显示房间码', status.trim());

// 2. 对手输码加入
await B.page.fill('#mpRoom', m[1]);
await B.page.click('#mpJoinBtn');
await B.page.waitForTimeout(6000);

const aState = await A.page.evaluate(() => ({ dual: __G.mp.dual, screen: __G.screen, map: __G.cmap && __G.cmap.name, idx: __G.mp.myIdx, hasP2: !!(__G.cmap && Array.isArray(__G.cmap.path2) && __G.cmap.path2.length >= 2) }));
const bState = await B.page.evaluate(() => ({ dual: __G.mp.dual, screen: __G.screen, map: __G.cmap && __G.cmap.name, idx: __G.mp.myIdx, hasP2: !!(__G.cmap && Array.isArray(__G.cmap.path2) && __G.cmap.path2.length >= 2) }));
ok(aState.dual && aState.screen === 'playing', '房主进入双路线对局', JSON.stringify(aState));
ok(bState.dual && bState.screen === 'playing', '对手进入双路线对局', JSON.stringify(bState));
ok(aState.map === '双路线竞技场' && bState.map === '双路线竞技场', '两端加载同一张双路线地图', `${aState.map}/${bState.map}`);
ok(aState.idx === 0 && bState.idx === 1, '房主玩家一对手玩家二', `${aState.idx}/${bState.idx}`);
ok(aState.hasP2 && bState.hasP2, '地图带玩家二专属路线', `${aState.hasP2}/${bState.hasP2}`);

// 3. 等第一波开打：房主的怪走 P1 路（左侧），对手的怪走 P2 路（右侧）
await A.page.waitForTimeout(14000);
const aM = await A.page.evaluate(() => ({ wave: __G.wave, cols: __G.monsters.map(x => x.col), life: __G.life }));
const bM = await B.page.evaluate(() => ({ wave: __G.wave, cols: __G.monsters.map(x => x.col), life: __G.life }));
ok(aM.wave === 1 && bM.wave === 1, '两端同进第1波', `${aM.wave}/${bM.wave}`);
ok(aM.cols.length > 0 && bM.cols.length > 0, '两端都看得到怪物', `${aM.cols.length}/${bM.cols.length}`);
ok(aM.cols.every(c => c < 2.5), '房主的怪走玩家一路线（左侧）', JSON.stringify(aM.cols.map(c => +c.toFixed(2))));
ok(bM.cols.every(c => c > 1.5), '对手的怪走玩家二路线（右侧）', JSON.stringify(bM.cols.map(c => +c.toFixed(2))));

ok(A.errs.length === 0 && B.errs.length === 0, '两端零页面报错', JSON.stringify([A.errs, B.errs]));

console.log('=== 双路线对战冒烟结果 ===');
console.log(results.join('\n'));
console.log(`pageerror: 房主${A.errs.length} 对手${B.errs.length}`);
console.log(fails ? `FAIL（${fails} 项未过）` : 'DUAL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
