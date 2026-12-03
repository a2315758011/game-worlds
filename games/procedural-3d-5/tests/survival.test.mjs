// survival.js 测试：昼夜推进跨天、饥饿扣血、吃食物、死亡处理、篝火回血
import assert from 'node:assert';
import { initSurvival, updateSurvival, eat, getSurvivalData, applySurvivalData } from '../js/survival.js';
import { createState, DAY_LENGTH } from '../js/core.js';

// stub.mjs 的 fakeCtx 有bug（箭头函数不能 new），这里用本地等价工厂，已在报告中说明
function fakeTHREE() {
  function node() {
    return {
      position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      rotation: { x: 0, y: 0, z: 0, set() {} },
      children: [], add(o) { this.children.push(o); }, remove(o) { this.children = this.children.filter(c => c !== o); },
    };
  }
  return {
    Scene: node, Group: node, Mesh: node, Object3D: node,
    BoxGeometry: class {}, SphereGeometry: class {}, CylinderGeometry: class {}, ConeGeometry: class {}, PlaneGeometry: class {},
    MeshLambertMaterial: class { constructor(p) { Object.assign(this, p); } },
    MeshBasicMaterial: class { constructor(p) { Object.assign(this, p); } },
    Color: class { constructor(h) { this.h = h; } },
    DirectionalLight: class { constructor() { this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.intensity = 1; } },
    HemisphereLight: class { constructor() { this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.intensity = 1; } },
    Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } },
  };
}
function fakeCtx(overrides = {}) {
  const THREE = fakeTHREE();
  const ctx = {
    THREE,
    scene: new THREE.Scene(),
    camera: {}, renderer: { domElement: {} },
    state: null,
    toast(msg) { ctx.toasts.push(msg); },
    onChange() { ctx.changed++; },
    toasts: [], changed: 0,
    ...overrides,
  };
  return ctx;
}

let n = 0;
const ok = c => { assert.ok(c, `断言${++n}失败`); };

// --- 初始化与天空应用 ---
const ctx = fakeCtx({ state: createState() });
initSurvival(ctx);
ok(ctx._survival === true);
ok(typeof ctx._survivalApplySky === 'function');
// 各时段天空不抛异常
for (const t of [0, 0.1, 0.25, 0.45, 0.55, 0.65, 0.75, 0.99]) {
  ctx._survivalApplySky(t);
  ok(ctx.scene.background !== undefined);
}

// --- 昼夜推进与跨天 ---
ctx.state.time = 0.99; ctx.state.day = 1;
ctx._survivalTick(DAY_LENGTH * 0.02); // 推进0.02天
ok(ctx.state.day === 2); // 跨天
ok(ctx.state.time < 0.02);
const t0 = ctx.state.time;
ctx._survivalTick(DAY_LENGTH * 0.1);
ok(Math.abs(ctx.state.time - (t0 + 0.1)) < 1e-9);

// --- 饥饿下降：每整天40点 ---
ctx.state.hunger = 100;
ctx._survivalTick(DAY_LENGTH * 0.5);
ok(Math.abs(ctx.state.hunger - 80) < 0.01); // 半天掉20

// --- 饥饿为0扣血 ---
ctx.state.hunger = 0; ctx.state.hp = 100;
ctx._survivalTick(2); // 2秒
ok(ctx.state.hp === 98); // 每秒1点

// --- 吃食物 ---
const s = createState();
s.inv.berry = 2; s.hunger = 50;
ok(eat(s, 'berry') === null);
ok(s.hunger === 65); // +15
ok(s.inv.berry === 1);
ok(eat(s, 'wood') === '这个不能吃');       // 非食物
ok(eat(s, 'berry') === null);
ok(eat(s, 'berry') === '没有这个食物');     // 吃完了
// 生肉惩罚
s.inv.meat = 1; s.hp = 50;
ok(eat(s, 'meat') === null);
ok(s.hunger === 90); // 80+10（两个浆果已+30）
ok(s.hp === 45);      // 生肉-5

// --- 篝火回血 ---
ctx.state.hp = 50; ctx.state.hunger = 100;
ctx.playerPos = () => ({ x: 0, y: 0, z: 0 });
ctx.getCampfires = () => [{ x: 1, z: 1 }]; // 4米内
ctx._survivalTick(2);
ok(ctx.state.hp > 50); // 回血了（50+4-饥饿无扣）
const hpNear = ctx.state.hp;
ctx.getCampfires = () => [{ x: 100, z: 100 }]; // 远处
ctx._survivalTick(2);
ok(ctx.state.hp === hpNear); // 不在篝火旁不回血
ctx.getCampfires = undefined; // build 未加载也不报错
ctx._survivalTick(0.016);
ok(true);

// --- 死亡处理：回出生点、扣一半背包、计数 ---
ctx.state.hp = 0;
ctx.state.inv.wood = 10; ctx.state.inv.stone = 5;
ctx.setPlayerPos = (x, z) => { ctx._respawn = [x, z]; };
ctx._survivalTick(0.016);
ok(ctx.state.flags.deaths === 1);
ok(ctx.state.hp === 100);
ok(ctx.state.hunger === 50);
ok(ctx.state.inv.wood === 5);  // 扣一半
ok(ctx.state.inv.stone === 3); // 5→扣floor(5/2)=2，剩3
ok(Array.isArray(ctx._respawn) && ctx._respawn[0] === 0 && ctx._respawn[1] === 0);
ok(ctx.toasts.some(t => t.includes('倒下了')));

// --- updateSurvival 走总装接线 ---
updateSurvival.ctx = ctx;
const tBefore = ctx.state.time;
updateSurvival(0.016);
ok(ctx.state.time > tBefore);

// --- 存档通道容错 ---
ok(typeof getSurvivalData() === 'object');
applySurvivalData(null);
ok(true);

console.log(`survival.test.mjs: ${n} 项断言全部通过`);
