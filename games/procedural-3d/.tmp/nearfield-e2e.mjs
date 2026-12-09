// E2E 第141轮：全岛近景细节层——世界生成含草簇/碎石、碎石不进 pickables、重开世界不堆积、无页面错误
// 方案A：不依赖模块作用域变量，全部经 window.__gw3d_scene 遍历场景图识别
// 识别依据：草簇=ConeGeometry(.1,.32,4)；碎石/岩石共用 DodecahedronGeometry(.55)，按 scale 区分（碎石≤0.45）
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = process.argv[2] || 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (c, name) => { console.log((c ? '  ✓ ' : '  ✗ ') + name); c ? pass++ : fail++; };

const COUNT_FN = () => {
  const scene = window.__gw3d_scene;
  if (!scene) return null;
  let tufts = 0, pebbles = 0, rocks = 0, pebWithKind = 0, rockNoKind = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry, p = g.parameters || {};
    if (g.type === 'ConeGeometry' && p.radius === 0.1 && p.height === 0.32) tufts++;
    if (g.type === 'DodecahedronGeometry' && p.radius === 0.55) {
      const s = Math.max(o.scale.x, o.scale.y, o.scale.z);
      if (s < 0.45) { pebbles++; if (o.userData && o.userData.kind) pebWithKind++; }
      else { rocks++; if (!o.userData || !o.userData.kind) rockNoKind++; }
    }
  });
  return { tufts, pebbles, rocks, pebWithKind, rockNoKind };
};

const browser = await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--no-sandbox']});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__gw3d_ok === true, null, { timeout: 60000 });
await page.waitForFunction(COUNT_FN, null, { timeout: 60000 }).catch(() => {});

// 1. 场景中有草簇与碎石，碎石不进 pickables
const w1 = await page.evaluate(COUNT_FN) || { tufts: 0, pebbles: 0, rocks: 0, pebWithKind: -1, rockNoKind: -1 };
ok(w1.tufts > 100, `草簇已生成（出生试点70+全岛层90，实际 ${w1.tufts}）`);
ok(w1.pebbles > 20, `碎石已生成（桌面档40，实际 ${w1.pebbles}）`);
ok(w1.pebWithKind === 0, '碎石未注册 pickables（无 kind 标记，纯装饰）');
ok(w1.rocks >= 30 && w1.rockNoKind === 0, `岩石统计不含碎石污染（pickable 岩石 ${w1.rocks}，全部有 kind）`);

// 2. 重开世界（真实 UI 按钮）：碎石不残留堆积
// 试炼面板可能遮挡背包按钮，用 DOM click 直接触发（与真实点击同一事件处理器）
await page.evaluate(() => document.getElementById('bagBtn').click());
await page.waitForSelector('#rebuildBtn', { timeout: 15000 });
await page.evaluate(() => document.getElementById('rebuildBtn').click());
await page.waitForTimeout(3000);
const w2 = await page.evaluate(COUNT_FN) || { tufts: 0, pebbles: 0 };
// 重开世界用递进种子，避让区随机命中数略有浮动；若 clearDynamic 失效数量会翻倍堆积，故断言同档区间
ok(w2.tufts >= 100 && w2.tufts <= w1.tufts + 10 && w2.pebbles >= 20 && w2.pebbles <= w1.pebbles + 10,
  `重开世界后数量同档无堆积（草簇 ${w1.tufts}→${w2.tufts}，碎石 ${w1.pebbles}→${w2.pebbles}，种子浮动致±数个）`);

// 3. 无页面错误
ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors[0] : ''));

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
await browser.close();
process.exit(fail ? 1 : 0);
