// 探针：验证sandbox下C.toast绑定与toast观察器
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';
const base = process.argv[2] || 'http://127.0.0.1:8898';
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${base}/index.html?mode=sandbox`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(8000);
await page.evaluate(() => { const c = document.querySelector('#sbCreate'); if (c) c.click(); });
await page.waitForTimeout(20000);
const r = await page.evaluate(() => {
  const el = document.querySelector('#toast');
  const log = [];
  if (el) new MutationObserver(() => { if (el.textContent) log.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true });
  const before = typeof window.toast === 'function' ? 'window.toast存在' : 'window.toast不存在';
  // 手动调一次toast
  if (typeof window.toast === 'function') window.toast('🧪 探针测试toast');
  return { toastEl: !!el, before, log0: log.slice() };
});
await page.waitForTimeout(500);
const r2 = await page.evaluate(() => ({ log: (window.__x = window.__x || [], document.querySelector('#toast') ? document.querySelector('#toast').textContent : null) }));
console.log(JSON.stringify(r), '| toast文本now:', r2.log);
// 再看explore模块的C.toast：从window.__exploreAchv存在性判断模块加载
const c = await page.evaluate(() => ({ achv: typeof window.__exploreAchv, chests: typeof window.__exploreChests }));
console.log(JSON.stringify(c));
await browser.close();
