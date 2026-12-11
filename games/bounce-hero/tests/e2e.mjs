// 弹球英雄 全流程 E2E（对已上线同版代码，无头）
// 覆盖：加载→菜单→开局→抽卡自动上场→波次推进→失败结算→重开→存档恢复→编辑器画图→导出→自定义关卡试玩+塔区限制
// 弹球英雄 全流程 E2E 回归（2026-12-04 沉淀：冒烟只查报错，漏过"全场无球"致命bug，本脚本补位）
// 运行：1) 本目录起服务  python3 -m http.server 8791
//       2) node tests/e2e.mjs   （需 playwright；浏览器缓存用 PLAYWRIGHT_BROWSERS_PATH 指定）
// 覆盖：加载→菜单→开局→抽卡自动上场→波次推进→失败结算→重开→存档恢复→编辑器画图→导出→自定义关卡试玩+单球HUD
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
const ctx = await browser.newContext({ viewport: { width: 420, height: 800 }, hasTouch: true, ignoreHTTPSErrors: true });
const page = await ctx.newPage();
const consoleErrors = [];
const pageErrors = [];
page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', e => pageErrors.push(String(e)));

// ---------- 1. 加载与菜单 ----------
await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForSelector('#startBtn', { state: 'visible', timeout: 60000 });
await page.waitForTimeout(1500);
ok(await page.isVisible('#menu'), '菜单浮层可见');

// ---------- 2. 开局 ----------
await page.click('#startBtn');
await page.waitForFunction(() => document.querySelector('#menu').classList.contains('hide'), null, { timeout: 8000 });
ok(true, '点开始后菜单收起');
await page.waitForFunction(() => document.querySelector('#hudWave').textContent.includes('1/'), null, { timeout: 15000 });
ok(true, `第1波开始（HUD=${await page.textContent('#hudWave')}）`);
// 三选一强化（2026-12-06 P0）：弹窗出现就自动点第一张，不卡波次与失败结算
// 遗物/进化弹窗（2026-12-06 P1）同理自动点第一张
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

// ---------- 3. 抽卡（空场自动上场） ----------
const gold0 = Number(await page.textContent('#hudGold'));
const fxPromise = page.waitForSelector('.gachaCard', { timeout: 8000 }).then(() => true).catch(() => false);
await page.click('#gachaBtn');
const fxSeen = await fxPromise;
const gold1 = Number(await page.textContent('#hudGold'));
ok(fxSeen, '抽卡出现上场动画');
// 2026-12-05 起塔出手更勤，抽卡瞬间可能正好有击杀/金币收入，只校验扣款下限
ok(gold1 >= gold0 - 25 && (gold1 - (gold0 - 25)) % 2 === 0, `抽卡扣款正确（${gold0}→${gold1}，含战场收入）`);

// ---------- 4. 波次推进：不操作，让怪漏到家直至失败结算 ----------
// P1 后无操作局存活能力变强（凤凰之羽/吸血遗物等），用调试钩子压低生命加速进入失败结算
await page.evaluate(() => { if (window.__G) window.__G.life = 1; });
await page.waitForSelector('#result:not(.hide)', { timeout: 420000 });
const resTitle = (await page.textContent('#resTitle')).trim();
ok(/失败|胜利|基地失守|通关/.test(resTitle), `结算浮层出现（${resTitle}）`);
const saveRaw = await page.evaluate(() => localStorage.getItem('bhero_save_v1'));
ok(!!saveRaw, '结算后本地存档已写入');
let saveOk = false;
try { saveOk = typeof JSON.parse(saveRaw) === 'object'; } catch (e) {}
ok(saveOk, '存档JSON可解析');

// ---------- 5. 重开 ----------
await page.click('#restartBtn');
await page.waitForFunction(() => document.querySelector('#hudWave').textContent.includes('1/'), null, { timeout: 20000 });
ok(true, '再来一局后回到第1波');

// ---------- 6. 存档恢复（刷新回菜单显示战绩） ----------
await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForSelector('#menu:not(.hide)', { timeout: 30000 });
const menuBest = (await page.textContent('#menuBest')).trim();
ok(menuBest.length > 0, `刷新后菜单显示历史战绩（${menuBest.slice(0, 40)}…）`);

// ---------- 7. 编辑器：画路线→导出 ----------
await page.goto(`${BASE}/editor.html`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForSelector('#cv', { timeout: 30000 });
await page.waitForTimeout(800);
const eb = await page.locator('#cv').boundingBox();
const cellW = eb.width / 5, cellH = eb.height / 6;
const cx = (c) => eb.x + cellW * (c + 0.5);
const cy = (r) => eb.y + cellH * (r + 0.5);
for (const [c, r] of [[0, 0], [0, 2], [0, 5], [2, 5], [4, 5]]) {
  await page.mouse.click(cx(c), cy(r));
  await page.waitForTimeout(120);
}
await page.fill('#nameInput', 'E2E测试图');
await page.click('#exportBtn'); // 导出=复制+下载，同时 saveDraft 落地
await page.waitForTimeout(800);
let mapJson = null;
try { mapJson = JSON.parse(await page.evaluate(() => localStorage.getItem('bhero_map_draft'))); } catch (e) {}
ok(!!mapJson && mapJson.v === 1 && Array.isArray(mapJson.path) && mapJson.path.length === 5,
  `编辑器导出地图有效（path=${mapJson ? mapJson.path.length : 0}点 tower=${mapJson && mapJson.towerCells ? mapJson.towerCells.length : 0}格）`);

// ---------- 8. 自定义关卡试玩 + 塔区限制 ----------
if (mapJson) {
  await page.evaluate(j => localStorage.setItem('bhero_custom_map', JSON.stringify(j)), mapJson);
  await page.goto(`${BASE}/index.html?map=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1500); // ?map=1 自动载入地图并开局
  await page.waitForFunction(() => document.querySelector('#hudWave').textContent.includes('1/'), null, { timeout: 20000 });
  ok(true, '自定义关卡进入游戏并开出第1波');
  ok((await page.textContent('#hudBalls')).trim() === '1', `单球设定生效（HUD球数=${await page.textContent('#hudBalls')}）`);
  // 开局金只够抽1次：抽卡应自动上场（fx 提示），不报错；战场收入会让金币不为0，校验买不起第二次
  const fx2 = page.waitForSelector('.gachaCard', { timeout: 8000 }).then(() => true).catch(() => false);
  await page.click('#gachaBtn');
  ok(await fx2, '自定义图抽卡自动上场');
  const goldAfter = Number(await page.textContent('#hudGold'));
  ok(goldAfter >= 0 && goldAfter < 25, `抽卡后金币不足再抽一次（${goldAfter}）`);
  // 观察怪沿自定义路径走 8 秒，无脚本错误、血量不异常清零（HUD生命格式为"当前/上限"）
  await page.waitForTimeout(8000);
  const life = Number((await page.textContent('#hudLife')).split('/')[0]);
  ok(life > 0 && life <= 15, `自定义图波次运行正常（生命=${life}）`);
}

// ---------- 9. 快速对战：无MQTT环境7秒后降级人机（2026-12-12） ----------
{
  await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForSelector('#qmBtn', { state: 'visible', timeout: 60000 });
  await page.waitForTimeout(1200);
  // 屏蔽 mqtt 组件：mpConnect 立即拒绝，走「7秒没人→人机」降级路径，测试不依赖外网
  await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
  await page.click('#qmBtn');
  await page.waitForFunction(() => window.__G && window.__G.screen === 'playing' && window.__G.mp.bot, null, { timeout: 20000 });
  ok(true, '快速对战7秒无人匹配→自动进入人机对战');
  await page.waitForFunction(() => window.__G.wave >= 1 && window.__G.mp.oppLife !== null && window.__G.mp.oppLife < 15, null, { timeout: 20000 });
  const botLife1 = await page.evaluate(() => window.__G.mp.oppLife);
  ok(botLife1 >= 13 && botLife1 <= 14, `人机第1波同步掉血（人机生命=${botLife1}，应为13~14）`);
  const oppHud = (await page.textContent('#hudOpp')).trim();
  ok(oppHud.length > 0 && oppHud !== '-', `对手HUD芯片显示人机生命（HUD=${oppHud}）`);
}

// ---------- 10. 1V1建房无人加入→转人机对战（2026-12-12） ----------
{
  await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForSelector('#mpModeCard', { state: 'visible', timeout: 60000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
  await page.click('#mpModeCard');
  await page.click('#mpCreateBtn');
  await page.waitForFunction(() => window.__G && window.__G.screen === 'playing' && window.__G.mp.bot, null, { timeout: 20000 });
  ok(true, '1V1建房连不上/无人加入→自动转人机对战');
}

// ---------- 11. 合作建房无人加入→人机队友（2026-12-12） ----------
{
  await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForSelector('#coopCreateBtn', { state: 'visible', timeout: 60000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
  await page.click('#coopCreateBtn');   // 卡片展开操作框
  await page.click('#coopRoomBtn');     // 创建房间→连不上→3秒后人机队友
  await page.waitForFunction(() => window.__G && window.__G.screen === 'playing' && window.__G.mp.coop && window.__G.mp.botMate, null, { timeout: 20000 });
  ok(true, '合作建房连不上/无人加入→人机队友加入');
  ok((await page.textContent('#hudOpp')).trim() === '合作', '对手HUD显示合作');
  // 人机队友第1波起在自家区域建塔
  await page.waitForFunction(() => window.__G.blocks.some(b => b.bot), null, { timeout: 30000 });
  ok(true, `人机队友第1波起开始建塔（现有${await page.evaluate(() => window.__G.blocks.filter(b => b.bot).length)}座）`);
}

// ---------- 12. 1V1/合作快速匹配按钮→无人转人机（2026-12-12） ----------
{
  await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForSelector('#mpModeCard', { state: 'visible', timeout: 60000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
  await page.click('#mpModeCard');
  await page.click('#mpQuickBtn');
  await page.waitForFunction(() => window.__G && window.__G.screen === 'playing' && window.__G.mp.bot, null, { timeout: 20000 });
  ok(true, '1V1快速匹配7秒无人→人机对战');
  await page.goto(`${BASE}/index.html?debug=1`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { try { window.mqtt = undefined; } catch (e) {} });
  await page.click('#coopCreateBtn');
  await page.click('#coopQuickBtn');
  await page.waitForFunction(() => window.__G && window.__G.screen === 'playing' && window.__G.mp.coop && window.__G.mp.botMate, null, { timeout: 20000 });
  ok(true, '合作快速匹配7秒无人→人机队友');
}

// ---------- 汇总 ----------
console.log('=== E2E 结果 ===');
console.log(results.join('\n'));
console.log(`console.error: ${consoleErrors.length}`);
consoleErrors.slice(0, 5).forEach(e => console.log('  [console] ' + e.slice(0, 200)));
console.log(`pageerror: ${pageErrors.length}`);
pageErrors.slice(0, 5).forEach(e => console.log('  [pageerror] ' + e.slice(0, 200)));
console.log(fails === 0 && consoleErrors.length === 0 && pageErrors.length === 0 ? 'E2E PASS' : `E2E FAIL (${fails} failed)`);

await browser.close();
process.exit(fails === 0 ? 0 : 1);
