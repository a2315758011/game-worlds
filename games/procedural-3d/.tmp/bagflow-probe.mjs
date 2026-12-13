// 探针：沙盒/创造模式下背包与资源页签真实可达性（候选1运行时验证）
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8899';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(10000);
// 进入创造模式（若存在按钮）
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(8000);

const r = {};
r.bagBtnVisible = await page.evaluate(() => { const b = document.querySelector('#bagBtn'); if (!b) return 'missing'; const s = getComputedStyle(b); const rc = b.getBoundingClientRect(); return (s.display !== 'none' && s.visibility !== 'hidden' && rc.width > 0 && rc.height > 0) ? `visible@${Math.round(rc.right)}x${Math.round(rc.top)}` : `hidden(display=${s.display})`; });
// 点击背包按钮开面板
await page.evaluate(() => document.querySelector('#bagBtn').click());
await page.waitForTimeout(500);
r.panelOpens = await page.evaluate(() => document.querySelector('#panel').classList.contains('open'));
r.bagTabTip = await page.evaluate(() => (document.querySelector('#panelBody')?.textContent || '').slice(0, 120));
// 切到资源页签
await page.evaluate(() => { const b = [...document.querySelectorAll('#panel .tabs button')].find(x => x.dataset.tab === 'store'); if (b) b.click(); });
await page.waitForTimeout(4000);
r.storeTabText = await page.evaluate(() => (document.querySelector('#panelBody')?.textContent || '').replace(/\s+/g, ' ').slice(0, 300));
r.storeHasEmptyBagTip = await page.evaluate(() => (document.querySelector('#panelBody')?.textContent || '').includes('背包还是空的'));
r.storeHasMyBag = await page.evaluate(() => (document.querySelector('#panelBody')?.textContent || '').includes('我的背包'));
console.log(JSON.stringify(r, null, 1));
console.log('pageerrors:', JSON.stringify(errors));
await browser.close();
