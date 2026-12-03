// 存档系统测试：备份转存、主档损坏回退、版本拒绝
import assert from 'node:assert';

// 先装 localStorage 桩再导入模块
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
const { saveGame, loadGame, readSave } = await import('../js/save.js');
const { createState, addItem } = await import('../js/core.js');

let n = 0;
const ok = () => { n++; };

const ctx = { state: createState(), mods: {}, toasts: [], toast(m) { this.toasts.push(m); }, onChange() {} };

// 无档
assert.deepEqual(readSave(), {}); ok();
assert.equal(loadGame(ctx), false); ok();

// 第一次存档
ctx.state.day = 2; addItem(ctx.state.inv, 'wood', 5);
assert.equal(saveGame(ctx), true); ok();
const first = JSON.parse(localStorage.getItem('g5save_v1'));
assert.equal(first.v, 1); ok();
assert.equal(first.state.inv.wood, 5); ok();

// 第二次存档：旧档转备份
ctx.state.day = 3; saveGame(ctx);
const bak = JSON.parse(localStorage.getItem('g5save_v1_bak'));
assert.equal(bak.state.day, 2); ok(); // 备份是上一份
assert.equal(JSON.parse(localStorage.getItem('g5save_v1')).state.day, 3); ok();

// 主档损坏 → 回退备份
localStorage.setItem('g5save_v1', '{oops 坏档');
const r = readSave();
assert.equal(r.data.state.day, 2); ok();
assert.equal(loadGame(ctx), true); ok();
assert.equal(ctx.state.day, 2); ok();

// 主档+备份都坏 → 无档
localStorage.setItem('g5save_v1', 'x');
localStorage.setItem('g5save_v1_bak', 'y');
assert.deepEqual(readSave(), {}); ok();

// 版本拒绝：更新版本的存档不读、不半读
localStorage.setItem('g5save_v1', JSON.stringify({ v: 99, state: { day: 9 } }));
assert.equal(readSave().error, 'newer'); ok();
assert.equal(loadGame(ctx), false); ok();
assert.equal(ctx.state.day, 2); ok(); // 状态未被污染

console.log(`save.test.mjs: ${n} 断言全部通过`);
