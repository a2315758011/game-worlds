// 总装测试：建筑放置、背包装备合成、存档往返
import assert from 'node:assert';
import { createState, addItem, craft, sanitizeState, ITEMS } from '../js/core.js';
import { placeBuilding, removeBuilding, RECIPES_COST } from '../js/build.js';
import { useItemLogic } from '../js/inventory.js';

let n = 0;
const ok = () => { n++; };

// ---- 建筑放置 ----
{
  const s = createState();
  const buildings = [];
  addItem(s.inv, 'wood', 10); addItem(s.inv, 'stone', 5); addItem(s.inv, 'fiber', 5);
  assert.equal(placeBuilding(s, buildings, 'wall', 3.1, 1.9, 0), null); ok(); // 材料够
  assert.equal(buildings[0].x, 4); ok();            // 网格吸附
  assert.equal(buildings[0].z, 2); ok();
  assert.equal(s.inv.wood, 8); ok();                 // 扣料 wall=wood2
  assert.equal(placeBuilding(s, buildings, 'campfire', 0, 0, 0), null); ok(); // wood8≥5 stone5≥3
  assert.equal(s.inv.wood, 3); ok();                 // 8-5=3
  assert.equal(s.inv.stone, 2); ok();               // 5-3=2
  assert.equal(placeBuilding(s, buildings, 'campfire', 0, 0, 0), '材料不够'); ok(); // wood3<5
  addItem(s.inv, 'wood', 10);
  assert.equal(placeBuilding(s, buildings, 'bomb', 0, 0, 0), '不能放这个'); ok();
  // 拆除返还一半
  const before = s.inv.wood;                         // 13
  const removed = removeBuilding(s, buildings, 1);   // campfire wood5→返2
  assert.equal(removed.id, 'campfire'); ok();
  assert.equal(s.inv.wood, before + 2); ok();
  assert.equal(removeBuilding(s, buildings, 99), null); ok();
  assert.equal(Object.keys(RECIPES_COST).length, 3); ok();
}

// ---- 背包：食物/装备/建材 ----
{
  const s = createState();
  const ctx = { toasts: [], toast(m) { this.toasts.push(m); }, setBuildMode(id) { ctx.mode = id; } };
  addItem(s.inv, 'berry', 2);
  assert.equal(useItemLogic(s, 'berry', ctx), '吃了浆果'); ok();
  assert.equal(s.inv.berry, 1); ok();
  assert.ok(s.hunger <= 100 && s.hunger > 90, 'hunger capped at 100'); ok();
  // 装备武器
  addItem(s.inv, 'spear', 1);
  assert.equal(useItemLogic(s, 'spear', ctx), '装备了木矛'); ok();
  assert.equal(s.equip.weapon, 'spear'); ok();
  assert.equal(s.inv.spear, undefined); ok();        // 装备后从背包移除
  assert.equal(useItemLogic(s, 'spear', ctx), '卸下了木矛'); ok(); // 再点=卸下
  assert.equal(s.equip.weapon, null); ok();
  assert.equal(s.inv.spear, 1); ok();
  // 换装时旧装备回背包
  addItem(s.inv, 'axe', 1);
  useItemLogic(s, 'axe', ctx); ok();
  assert.equal(s.equip.weapon, 'axe'); ok();
  addItem(s.inv, 'spear', 1);
  useItemLogic(s, 'spear', ctx);
  assert.equal(s.inv.axe, 1); ok();                  // 斧头回背包
  // 建材进建造模式
  addItem(s.inv, 'wall', 1);
  assert.equal(useItemLogic(s, 'wall', ctx), '建造模式：木墙（R旋转，Esc退出）'); ok();
  assert.equal(ctx.mode, 'wall'); ok();
  assert.equal(useItemLogic(s, 'nonexist', ctx), null); ok();
}

// ---- 合成 ----
{
  const s = createState();
  addItem(s.inv, 'wood', 3); addItem(s.inv, 'stone', 2);
  assert.equal(craft(s, 'axe'), null); ok();
  assert.equal(s.inv.axe, 1); ok();
  assert.ok(craft(s, 'axe').includes('材料不够')); ok();
  assert.ok(craft(s, 'bomb').includes('没有这个配方')); ok();
}

// ---- 存档往返 ----
{
  const s = createState();
  s.day = 3; s.time = 0.7; s.hp = 55; s.hunger = 40;
  addItem(s.inv, 'wood', 7); addItem(s.inv, 'spear', 2);
  s.equip.weapon = 'spear';
  s.quests.push({ id: 'q1', title: '采10木头', done: false });
  const raw = JSON.parse(JSON.stringify(s));         // 模拟序列化
  const s2 = sanitizeState(raw);
  assert.equal(s2.day, 3); ok();
  assert.ok(Math.abs(s2.time - 0.7) < 1e-9); ok();
  assert.equal(s2.hp, 55); ok();
  assert.equal(s2.inv.wood, 7); ok();
  assert.equal(s2.equip.weapon, 'spear'); ok();
  assert.equal(s2.quests[0].title, '采10木头'); ok();
  // 脏数据清洗
  const bad = sanitizeState({ day: -5, time: 3.7, hp: 999, hunger: -9, inv: { wood: -3, bomb: 5, berry: 2.7 }, equip: { weapon: 'bomb' }, quests: [{ title: '无id' }, 'junk'] });
  assert.equal(bad.day, 1); ok();
  assert.equal(bad.hp, 100); ok();
  assert.equal(bad.hunger, 0); ok();
  assert.equal(bad.inv.berry, 2); ok();              // 取整
  assert.equal(bad.inv.wood, undefined); ok();
  assert.equal(bad.equip.weapon, null); ok();
  assert.equal(bad.quests.length, 0); ok();
  assert.ok(ITEMS.wood && ITEMS.spear); ok();
}

// 接线约定回归（真机bug教训）：每个模块必须导出 init<Cap(name)>，与 index.html 的查找一致
{
  const cap = s => s[0].toUpperCase() + s.slice(1);
  for (const name of ['world', 'player', 'ai', 'survival', 'build', 'inventory', 'ui', 'save']) {
    const m = await import(`../js/${name}.js`);
    assert.ok(m['init' + cap(name)], `${name}.js 缺少 init${cap(name)}`); ok();
  }
}

// 移动端触控回归（真机bug教训）：canvas 必须 touch-action:none，否则浏览器手势抢事件、摇杆失灵
{
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(/canvas\{[^}]*touch-action:\s*none/.test(html), 'index.html canvas 缺少 touch-action:none'); ok();
  assert.ok(/overscroll-behavior:\s*none/.test(html), 'index.html 缺少 overscroll-behavior:none（防下拉刷新抢触摸）'); ok();
  const playerSrc = readFileSync(new URL('../js/player.js', import.meta.url), 'utf8');
  assert.ok(playerSrc.includes('轻点攻击'), 'player.js 缺少触屏轻点攻击入口'); ok();
  // 模块单实例回归（真机bug教训）：被其他模块内部 import 的文件不得带版本查询，否则浏览器视为两个实例、nodes 为空、采集永远打不中
  const filesLine = html.match(/const FILES = \[(.*?)\];/s)[1];
  for (const m of playerSrc.matchAll(/from '\.\/([a-z]+)\.js'/g)) {
    const name = m[1];
    assert.ok(!new RegExp(`'\\./js/${name}\\.js\\?`).test(filesLine), `index.html 给 ${name}.js 加了版本查询，会与内部 import 形成双实例`); ok();
  }
}

console.log(`assembly.test.mjs: ${n} 断言全部通过`);
