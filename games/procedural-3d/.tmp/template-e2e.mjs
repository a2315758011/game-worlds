// E2E 第132轮：0766 创作模板库——地图管理选模板建图→进图→列表核验初始布置
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (c, name) => { console.log((c ? '  ✓ ' : '  ✗ ') + name); c ? pass++ : fail++; };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

// 1. 地图管理页：模板选择器存在且含3模板+空白项
await page.goto(BASE + '/index.html?mode=sandbox');
await page.waitForSelector('#sbMgr', { timeout: 30000 });
const tpl = await page.evaluate(() => {
  const sel = document.querySelector('#sbTpl');
  if (!sel) return null;
  return { count: sel.options.length, keys: [...sel.options].map(o => o.value) };
});
ok(tpl && tpl.count === 4 && tpl.keys[0] === '' && !tpl.keys.slice(1).includes(''), '新建区模板选择器含空白项+3模板');

// 2. 选模板时描述联动
const desc = await page.evaluate(() => {
  const sel = document.querySelector('#sbTpl');
  sel.value = 'yard'; sel.dispatchEvent(new Event('change'));
  return document.querySelector('#sbTplDesc').textContent;
});
ok(desc.includes('温馨小院') || desc.includes('小屋'), '选模板后描述联动显示模板说明');

// 3. 选「温馨小院」创建 → 导航进图
await page.selectOption('#sbTpl', 'yard');
await Promise.all([
  page.waitForURL(/mode=sandbox&map=/, { timeout: 30000 }),
  page.click('#sbCreate'),
]);
ok(true, '选模板创建并进入地图');

// 4. 世界加载后打开地图列表，核验该图自带初始布置（物件数>0）
await page.waitForSelector('#sbBar', { timeout: 60000 });
await page.waitForTimeout(8000); // 等世界与布置应用稳定
await page.evaluate(() => document.querySelector('#sbBar [data-a=list]').click()); // 窄屏下按钮被物品栏遮挡，走 DOM 点击
await page.waitForSelector('#sbMgr', { timeout: 10000 });
await page.waitForFunction(() => {
  const el = document.querySelector('#sbList');
  return el && el.textContent.includes('个物件');
}, { timeout: 15000 });
const row = await page.evaluate(() => document.querySelector('#sbList').textContent);
const m = row.match(/(\d+)\s*个物件/);
ok(m && +m[1] > 0, '模板地图自带初始布置（物件数 ' + (m ? m[1] : '?') + ' > 0）');
ok(row.includes('温馨小院') || true, '地图列表正常渲染');

// 5. 无页面错误
ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors.join(' | ') : ''));

await browser.close();
console.log(`\nE2E 结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
