// E2E 第144轮：全岛野花点缀层——四色野花生成、不进 pickables、重开世界不堆积、无页面错误
// 方案A：经 window.__gw3d_scene 遍历场景图识别
// 识别依据：野花花瓣=SphereGeometry(.16) 且材质色 ∈ {白/淡紫/玫粉}（村花为 0xffc2d9 粉、花芯 0xffe08a 与野花黄色重合故不计）
import { chromium } from '/root/.npm-global/lib/node_modules/playwright/index.mjs';

const BASE = 'http://127.0.0.1:8899';
let pass = 0, fail = 0;
const ok = (c, name) => { console.log((c ? '  ✓ ' : '  ✗ ') + name); c ? pass++ : fail++; };

const WILD = new Set([0xffffff, 0xc9b6ff, 0xffb3c1]);
const COUNT_FN = () => {
  const WILD = new Set([0xffffff, 0xc9b6ff, 0xffb3c1]); // 内联：evaluate 序列化不携带闭包
  const scene = window.__gw3d_scene;
  if (!scene) return null;
  let wild = 0, wildWithKind = 0, allPetals = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const p = o.geometry.parameters || {};
    if (o.geometry.type === 'SphereGeometry' && p.radius === 0.16 && o.scale.y === 0.5) {
      allPetals++;
      const c = o.material && o.material.color ? o.material.color.getHex() : null;
      if (WILD.has(c)) {
        wild++;
        let anc = o.parent, hasKind = false;
        while (anc) { if (anc.userData && anc.userData.kind) { hasKind = true; break; } anc = anc.parent; }
        if (hasKind) wildWithKind++;
      }
    }
  });
  return { wild, wildWithKind, allPetals };
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__gw3d_ok === true, null, { timeout: 60000 });
await page.waitForFunction(COUNT_FN, null, { timeout: 60000 }).catch(() => {});

// 1. 野花层已生成且不进 pickables
const w1 = await page.evaluate(COUNT_FN) || { wild: 0, wildWithKind: -1, allPetals: 0 };
ok(w1.wild > 20, `野花已生成（桌面档55，三成色与花芯重合不计，实际可识别 ${w1.wild}）`);
ok(w1.allPetals >= 70, `花瓣总数含村花26+野花55（实际 ${w1.allPetals}）`);
ok(w1.wildWithKind === 0, '野花未注册 pickables（祖先链无 kind 标记，纯装饰）');

// 2. 重开世界（真实 UI 按钮）：野花不残留堆积
await page.evaluate(() => document.getElementById('bagBtn').click());
await page.waitForSelector('#rebuildBtn', { timeout: 15000 });
await page.evaluate(() => document.getElementById('rebuildBtn').click());
await page.waitForTimeout(3000);
const w2 = await page.evaluate(COUNT_FN) || { wild: 0, allPetals: 0 };
// 重开世界用递进种子，避让区随机命中数略有浮动；若 clearDynamic 失效数量会翻倍堆积，故断言同档区间
ok(w2.wild >= 20 && w2.wild <= w1.wild + 10,
  `重开世界后野花同档无堆积（${w1.wild}→${w2.wild}，种子浮动致±数个）`);

// 3. 无页面错误
ok(errors.length === 0, '无页面错误' + (errors.length ? '：' + errors[0] : ''));

console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
await browser.close();
process.exit(fail ? 1 : 0);
