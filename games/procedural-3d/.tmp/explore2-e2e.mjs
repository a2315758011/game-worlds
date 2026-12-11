// 探索线索+世界事件 E2E（第99轮，玩法优化0421可追踪线索/0426动态世界事件）：
// 真浏览器验证线索钩子、普通开箱闭环、金币狂欢激活与到期、神秘宝箱刷出+双倍开启+事件收尾；
// 方位标签与双倍结算数值由桩环境单测覆盖（套件38）。
// 走位方案经3轮实测收敛不可靠（31~46米震荡），改用 __gw3d_setPlayer 传送钩子（与 interact 传送门同款语义）确定性验证。
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const base = process.argv[2] || 'http://127.0.0.1:8899';
const results = [];
const ok = (name, cond) => { results.push([name, !!cond]); console.log((cond ? '✓ ' : '✗ ') + name); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);

ok('线索/事件/调试/传送钩子可用', await page.evaluate(() => typeof window.__exploreClue === 'function' && typeof window.__exploreEvent === 'function' && !!window.__exploreDebug && typeof window.__gw3d_setPlayer === 'function'));
const clue0 = await page.evaluate(() => window.__exploreClue());
ok('线索快照含最近宝箱（' + (clue0 && clue0.chest ? clue0.chest.dir + '·' + clue0.chest.dist + '米' : '无') + '）', !!(clue0 && clue0.chest && clue0.chest.dir && clue0.chest.dist > 0));
ok('线索快照含未探索区域方向（' + (clue0 && clue0.unexplored ? clue0.unexplored.dir : '无') + '）', !!(clue0 && clue0.unexplored && clue0.unexplored.dir));

const readToast = () => page.evaluate(() => (document.querySelector('#toast') ? document.querySelector('#toast').textContent : ''));
// 传送到宝箱旁2米内（开箱半径2.5米），探索tick每秒跑一次，2.5秒内必开
const teleportNear = async (t, d) => page.evaluate(([x, z, dd]) => { const a = Math.random() * Math.PI * 2; window.__gw3d_setPlayer(x + Math.sin(a) * dd, z + Math.cos(a) * dd); }, [t.x, t.z, d]);

// —— 普通开箱闭环（回归第98轮路径，无事件加成） ——
let chests = await page.evaluate(() => window.__exploreChests());
await teleportNear(chests[0], 2.0);
await sleep(2500);
const t0 = await readToast();
ok('走近宝箱自动开启（toast「' + t0 + '」）', /开启宝箱 \+\d+金币（?!（双倍））/.test(t0) || (/开启宝箱 \+\d+金币/.test(t0) && !t0.includes('双倍')));
const clue1 = await page.evaluate(() => window.__exploreClue());
ok('传送后线索距离实时更新（最近宝箱 ' + (clue1 && clue1.chest ? clue1.chest.dist : '?') + '米）', !!clue1 && clue1.chest && clue1.chest.dist < 95);

// —— 0426 金币狂欢：激活与到期（双倍结算数值由套件38桩单测覆盖） ——
await page.evaluate(() => window.__exploreDebug.forceEvent('frenzy'));
const evt1 = await page.evaluate(() => window.__exploreEvent());
ok('金币狂欢事件激活（type=' + (evt1 && evt1.type) + '，remain=' + (evt1 && evt1.remain) + '）', !!evt1 && evt1.type === 'frenzy' && evt1.remain > 0 && evt1.remain <= 45);
let expired = false;
for (let i = 0; i < 30; i++) { await sleep(2000); if (await page.evaluate(() => window.__exploreEvent() === null)) { expired = true; break; } }
ok('狂欢45秒后自动到期', expired);

// —— 0426 神秘宝箱：刷出第4个bonus箱，传送双倍开启并收尾 ——
await page.evaluate(() => window.__exploreDebug.forceEvent('surge'));
const chests2 = await page.evaluate(() => window.__exploreChests());
const bonus = chests2.find(c => c.bonus);
ok('神秘宝箱刷出（场上 ' + chests2.length + ' 箱，bonus=' + !!bonus + '）', chests2.length === 4 && !!bonus);
if (bonus) {
  await teleportNear(bonus, 2.0);
  await sleep(2500);
  const t2 = await readToast();
  ok('神秘宝箱双倍开启（toast「' + t2 + '」）', /开启宝箱 \+\d+金币（双倍）/.test(t2));
  ok('神秘宝箱开出即结束事件', await page.evaluate(() => window.__exploreEvent() === null));
}

const fatal = errors.filter(e => !/favicon|Failed to load resource|404|Multiple instances/.test(e));
ok('无未捕获页面错误', fatal.length === 0);
if (fatal.length) console.log('错误明细:\n' + fatal.slice(0, 5).join('\n'));

await browser.close();
const fail = results.filter(r => !r[1]).length;
console.log(`\nE2E结果: ${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
