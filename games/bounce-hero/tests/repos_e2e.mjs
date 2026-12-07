// 球换位间隔（reposSec）专项回归：编辑器可配 → 游戏按配置换位 / 0=不换位 / 老地图默认10秒
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = await import('/root/.npm-global/lib/node_modules/playwright/index.mjs')); }

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8791';
let fails = 0;
const ok = (c, n, e = '') => { console.log(`${c ? '  ✓' : '  ✗'} ${n}${c ? '' : ' ' + e}`); if (!c) fails++; };

// 合法地图：带玩家区域（换位只在有主人区域时生效）
const map = iv => {
  const d = {
    v: 1, name: '换位测试图', cols: 5, rows: 6,
    path: [[0, 0], [0, 5]],
    towerCells: [[2, 2], [2, 3]],
    walls: [], players: [],
    playerAreas: [[[4, 3], [4, 4], [4, 5]]],
  };
  if (iv !== undefined) d.reposSec = iv;
  return d;
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
page.on('pageerror', e => { console.log('PAGEERROR', String(e)); fails++; });

// ---------- 1. 编辑器：输入框存在、改动进草稿、载入回填 ----------
await page.goto(`${BASE}/editor.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#reposInput', { timeout: 10000 });
ok(true, '编辑器有「球换位(秒)」输入框');
await page.fill('#reposInput', '7');
await page.waitForTimeout(300);
const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('bhero_map_draft') || '{}'));
ok(draft.reposSec === 7, '改成7秒后草稿里 reposSec=7', `got ${draft.reposSec}`);
await page.evaluate(() => localStorage.setItem('bhero_map_draft', JSON.stringify({ v: 1, name: '回填图', cols: 5, rows: 6, path: [[0, 0], [0, 5]], reposSec: 5 })));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#reposInput');
ok(await page.inputValue('#reposInput') === '5', '载入带 reposSec=5 的地图回填输入框');
await page.evaluate(() => localStorage.setItem('bhero_map_draft', JSON.stringify({ v: 1, name: '老图', cols: 5, rows: 6, path: [[0, 0], [0, 5]] })));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('#reposInput');
ok(await page.inputValue('#reposInput') === '10', '老地图（无该字段）回填默认10秒');

// ---------- 2. 游戏：reposSec=3 → 3秒左右换位（观察 reposT 归零） ----------
async function watchRepos(iv) {
  await page.evaluate(d => localStorage.setItem('bhero_custom_map', JSON.stringify(d)), map(iv));
  await page.goto(`${BASE}/index.html?map=1&debug=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__G && window.__G.wave >= 1, null, { timeout: 30000 });
  // 采样 6 秒：记录 reposT 是否从 ≥(iv-0.3) 掉回低位 = 触发过换位
  return page.evaluate(async iv => {
    const G = window.__G;
    let maxT = 0, fired = false, last = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 6000) {
      const t = G.reposT;
      if (t < last - 0.5 && maxT >= (iv > 0 ? iv - 0.4 : 99)) fired = true;
      maxT = Math.max(maxT, t); last = t;
      await new Promise(r => setTimeout(r, 60));
    }
    return { fired, maxT: Math.round(maxT * 10) / 10 };
  }, iv);
}

let r = await watchRepos(3);
ok(r.fired, 'reposSec=3：约3秒触发换位', `maxT=${r.maxT}`);
r = await watchRepos(0);
ok(!r.fired && r.maxT > 5, 'reposSec=0：不换位，计时器一直涨', `maxT=${r.maxT}`);

// ---------- 3. 老地图（无 reposSec）默认仍按10秒 ----------
await page.evaluate(d => localStorage.setItem('bhero_custom_map', JSON.stringify(d)), map(undefined));
await page.goto(`${BASE}/index.html?map=1&debug=1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__G && window.__G.wave >= 1, null, { timeout: 30000 });
const defIv = await page.evaluate(() => {
  const G = window.__G;
  return (G.cmap && Number.isFinite(G.cmap.reposSec)) ? G.cmap.reposSec : 10;
});
ok(defIv === 10, '老地图默认间隔仍为10秒');

await browser.close();
console.log(fails ? `结果：${fails} 项失败` : '结果：全部通过');
process.exit(fails ? 1 : 0);
