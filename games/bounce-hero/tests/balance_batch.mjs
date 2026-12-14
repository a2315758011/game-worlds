// tests/balance_batch.mjs — 单球平衡批量仿真（2026-12-14 后台 self wake）
// 用途：真实时速度并行自动对局，产出「打到第几波」分布，对照开局金币 25（现状）与 50（knowledge.md 提案）。
// 策略与 tests/playtest.mjs 一致的朴素打法：金币≥25就抽卡、三选一点第一张。不改任何游戏代码。
// 运行：python3 -m http.server 8791 后 node tests/balance_batch.mjs
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';
const PER_GROUP = Number(process.env.SIM_N || 12);
const CAP_MS = Number(process.env.SIM_CAP_MS || 8 * 60 * 1000); // 单局上限，到点算「打到第X波未结束」
const PARALLEL = Number(process.env.SIM_PARALLEL || 12);

const MAP = {
  v: 1, name: '平衡仿真图', cols: 6, rows: 6,
  path: [[2, 0], [2, 3], [2, 5]],
  playerAreas: [
    [[1, 3], [2, 3], [3, 3], [1, 4], [2, 4], [3, 4], [1, 5], [2, 5], [3, 5]],
    [[4, 4], [5, 4], [4, 5], [5, 5]],
  ],
};

async function playOne(browser, idx, startGold) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 800 }, hasTouch: true });
  const t0 = Date.now();
  try {
    await ctx.addInitScript(m => {
      localStorage.removeItem('bhero_save_v1');
      localStorage.setItem('bhero_custom_map', JSON.stringify(m));
    }, MAP);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });
    await page.goto(`${BASE}/index.html?map=1&debug=1`);
    await page.waitForFunction(() => window.__G && window.__G.wave === 1, null, { timeout: 60000 });
    if (startGold > 0) await page.evaluate(g => { window.__G.gold = g; }, startGold);
    // 弹窗自动点第一张（升级/遗物/进化）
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
    await page.click('#gachaBtn').catch(() => {});
    let over = false;
    while ((Date.now() - t0) < CAP_MS) {
      await page.waitForTimeout(2000);
      const st = await page.evaluate(() => ({ gold: window.__G.gold, screen: window.__G.screen })).catch(() => null);
      if (!st) break;
      if (st.screen !== 'playing') { over = true; break; }
      if (st.gold >= 25) await page.click('#gachaBtn', { timeout: 1000 }).catch(() => {});
    }
    const fin = await page.evaluate(() => {
      const G = window.__G;
      return { wave: G.wave, life: G.life, lifeMax: G.lifeMax, kills: G.kills, gold: G.gold, screen: G.screen, blocks: G.blocks.length };
    }).catch(() => null);
    await ctx.close();
    if (!fin) return { idx, startGold, error: 'state读不到', errors };
    return {
      idx, startGold, errors,
      wave: fin.wave, life: fin.life, kills: fin.kills, gold: fin.gold,
      blocks: fin.blocks,
      ended: over,                 // true=真结束（胜或负），false=到时上限仍在对局
      win: over && fin.life > 0,
      seconds: Math.round((Date.now() - t0) / 1000),
    };
  } catch (e) {
    await ctx.close().catch(() => {});
    return { idx, startGold, error: String(e).slice(0, 200) };
  }
}

const browser = await chromium.launch();
const groups = [
  { gold: 25, label: '现状25金币' },
  { gold: 50, label: '提案50金币' },
];
const all = {};
for (const g of groups) {
  console.log(`\n=== 组：${g.label}（开局金币${g.gold}，${PER_GROUP}局并行，单局上限${CAP_MS / 6000 / 10}分钟）===`);
  const tasks = [];
  for (let i = 0; i < PER_GROUP; i++) tasks.push((async () => { await new Promise(r => setTimeout(r, i * 2000)); return playOne(browser, i, g.gold); })());
  // 分批限流：最多 PARALLEL 个并发
  const results = [];
  for (let i = 0; i < tasks.length; i += PARALLEL) {
    results.push(...await Promise.all(tasks.slice(i, i + PARALLEL)));
  }
  all[g.gold] = results;
  for (const r of results) {
    console.log(`  #${r.idx} ${r.error ? 'ERROR ' + r.error : `wave=${r.wave} life=${r.life}/${r.lifeMax} kills=${r.kills} blocks=${r.blocks} ${r.ended ? (r.win ? 'WIN' : 'LOSE') : 'CAP超时'} ${r.seconds}s ${r.errors?.length ? 'JS报错:' + r.errors[0] : ''}`}`);
  }
  const valid = results.filter(r => !r.error);
  const waves = valid.map(r => r.wave).sort((a, b) => a - b);
  const ended = valid.filter(r => r.ended);
  const wins = valid.filter(r => r.win);
  const med = waves.length ? waves[Math.floor(waves.length / 2)] : '-';
  console.log(`  --> 有效${valid.length}局 | 波次分布[${waves.join(',')}] | 中位${med} | 结束${ended.length}局其中胜${wins.length} | 到上限${valid.length - ended.length}`);
}
await browser.close();
console.log('\nBALANCE_BATCH DONE');
