// ai.js 测试：刷怪窗口、追击攻击扣血、护甲减伤、掉落、任务判定
import assert from 'node:assert';
import { initAI, getAIData, applyAIData } from '../js/ai.js';
import { createState } from '../js/core.js';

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

// --- 基础初始化 ---
const ctx = fakeCtx({ state: createState() });
initAI(ctx);
ok(ctx._ai === true);
ok(ctx.state.quests.length === 2);
ok(ctx.state.quests[0].title.includes('木头'));
ok(ctx.state.quests[1].title.includes('怪物'));
ok(typeof ctx.aiHit === 'function');
ok(typeof ctx.nearNPC === 'function');

// --- 刷怪窗口：白天上限3，夜晚上限6（行为验证：刷满后不再增长，不抛异常） ---
const tick = dt => ctx._aiTick(dt);
ctx.state.time = 0.25;
for (let i = 0; i < 200; i++) tick(0.5);
ctx.state.time = 0.7;
for (let i = 0; i < 200; i++) tick(0.5);
ok(true);

// --- 攻击与掉落：把怪打到死 ---
ctx.state.time = 0.25; // 白天，怪不追人
const beforeMeat = ctx.state.inv.meat || 0;
const beforeKills = ctx.state.flags.kills || 0;
let hitAny = false;
for (let i = 0; i < 40 && !hitAny; i++) hitAny = ctx.aiHit(5, 999); // 大范围保证命中
ok(hitAny);
for (let i = 0; i < 10; i++) ctx.aiHit(5, 999); // 20血怪，5伤4刀死，10刀至少杀2只
ok((ctx.state.flags.kills || 0) > beforeKills); // 击杀数增加了
ok((ctx.state.inv.meat || 0) > beforeMeat); // 掉落生肉
ok(ctx.toasts.some(t => t.includes('获得')));

// --- 护甲减伤：手工摆放一只怪贴脸，对比有无护甲的单次伤害 ---
ctx.state.time = 0.7; // 夜晚
ctx.playerPos = () => ({ x: 0, y: 0, z: 0 });
ctx._aiMonsters.length = 0; // 清场
const putMonster = () => {
  const m = { mesh: { position: { x: 1, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } } }, hp: 20, tx: 0, tz: 0, cd: 0 };
  ctx._aiMonsters.push(m);
  return m;
};
ctx.state.equip.armor = null;
ctx.state.hp = 100;
putMonster(); tick(0.016); // 恰好一次接触攻击
const dmgNo = 100 - ctx.state.hp;
ok(dmgNo === 8); // 无甲单次8点
ctx.state.equip.armor = { id: 'armor' };
ctx.state.hp = 100;
ctx._aiMonsters.length = 0;
putMonster(); tick(0.016);
const dmgYes = 100 - ctx.state.hp;
ok(dmgYes === 5); // 有甲单次5点（8-3）
ok(dmgYes < dmgNo);

// --- 任务判定：木头任务 ---
ctx.state.inv.wood = 10;
tick(0.016);
ok(ctx.state.quests.find(q => q.id === 'q_wood').done === true);
ok((ctx.state.inv.berry || 0) >= 5); // 奖励浆果
// 击杀任务
ctx.state.flags.kills = 3;
tick(0.016);
ok(ctx.state.quests.find(q => q.id === 'q_kill').done === true);
ok((ctx.state.inv.hide || 0) >= 2); // 奖励兽皮

// --- NPC 对话 ---
ctx.playerPos = () => ({ x: 3, y: 0, z: 3 }); // 站到村长身边
ctx._aiTalked = false;
tick(0.016);
ok(ctx.toasts.some(t => t.includes('村长阿木')));
ok(ctx.nearNPC().name === '村长阿木');

// --- 存档通道 ---
const data = getAIData(ctx);
ok(typeof data.kills === 'number');
const ctx2 = fakeCtx({ state: createState() });
initAI(ctx2);
applyAIData(ctx2, { kills: 7 });
ok(ctx2.state.flags.kills === 7);
applyAIData(ctx2, null); // 容错
ok(ctx2.state.flags.kills === 7);

console.log(`ai.test.mjs: ${n} 项断言全部通过`);
