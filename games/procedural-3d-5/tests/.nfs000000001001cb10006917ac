// 玩家模块测试：移动、边界、跳跃、攻击采集、工具加成、存档
import assert from 'node:assert';
import { fakeTHREE } from './stub.mjs';
import { createState, addItem } from '../js/core.js';
import { initWorld, getNodes, WORLD_SIZE } from '../js/world.js';
import { initPlayer, updatePlayer, getPlayerPos, getPlayerData, applyPlayerData, setYaw, onAttack, doAttack } from '../js/player.js';

// stub.mjs 的 Scene/Group/Mesh 是箭头函数不能 new，这里包一层可构造版本（缺陷已上报总装人）
function makeCtx(state) {
  const T = fakeTHREE();
  class Node3 { constructor() { this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.rotation = { x: 0, y: 0, z: 0 }; this.children = []; this.visible = true; this.material = {}; this.geometry = {}; } add(o) { this.children.push(o); } remove(o) { this.children = this.children.filter(c => c !== o); } }
  for (const k of ['Scene', 'Group', 'Mesh', 'Object3D']) T[k] = class extends Node3 {};
  const camera = new T.PerspectiveCamera();
  camera.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  return { THREE: T, scene: new T.Scene(), camera,
    renderer: { render() {}, domElement: { addEventListener() {} } },
    state, toast(m) { this.toasts.push(m); }, toasts: [], onChange() { this.changed++; }, changed: 0 };
}

let n = 0;
const t = name => { n++; console.log(`  ✓ ${name}`); };

const ctx = makeCtx(createState());
initWorld(ctx);
initPlayer(ctx);
updatePlayer(0.016);

// 初始化
assert.ok(ctx.scene.children.length > 0); t('玩家网格已加入场景');
const p0 = { ...getPlayerPos() };

// 移动：模拟按键（Node 无 window，直接改内部状态不可行——用导出的 applyPlayerData 驱动 + 输入桩）
// 输入层在浏览器绑定；逻辑层通过 yaw+update 验证位移
setYaw(0);
applyPlayerData({ x: 0, z: 0, y: 0 });
// 无输入不动
updatePlayer(0.1);
assert.deepEqual(getPlayerPos(), { x: 0, y: 0, z: 0 }); t('无输入不移动');

// 边界钳制
applyPlayerData({ x: 500, z: -500 });
updatePlayer(0.016);
const pb = getPlayerPos();
assert.ok(Math.abs(pb.x) <= WORLD_SIZE / 2 - 2 && Math.abs(pb.z) <= WORLD_SIZE / 2 - 2); t('位置钳制在地图边界内');

// 跳跃与落地（重力）
applyPlayerData({ x: 0, z: 0, y: 0 });
for (let i = 0; i < 120; i++) updatePlayer(0.016);
assert.ok(getPlayerPos().y >= 0); t('重力落地不穿地');

// 攻击采集：把玩家放到石头旁（耐久4，够多次攻击）
const rock = getNodes().find(x => x.type === 'rock');
applyPlayerData({ x: rock.x + 1, z: rock.z, y: 0 });
const inv = ctx.state.inv;
const rem0 = rock.remaining;
// 徒手攻击（无 axe），用 onAttack 钩子验证攻击链路
let hookDmg = 0;
onAttack((dmg) => { hookDmg = dmg; });
doAttack();
updatePlayer(0.016);
assert.equal(hookDmg, 1); t('徒手攻击伤害1');
assert.equal(rock.remaining, rem0 - 1); t('攻击命中扣减资源次数');
assert.equal(inv.stone, 1); t('采集掉落进背包');
assert.ok(ctx.toasts.some(m => m.includes('石头'))); t('采集有toast提示');

// 攻击冷却：冷却期内再攻击无效
doAttack();
updatePlayer(0.016);
assert.equal(rock.remaining, rem0 - 1); t('冷却中攻击被忽略');
updatePlayer(0.5); // 跑完冷却

// 工具加成
addItem(inv, 'axe', 1);
const rem1 = rock.remaining;
doAttack();
updatePlayer(0.016);
assert.equal(rock.remaining, rem1 - 2); t('有石斧伤害翻倍为2');

// 存档往返
applyPlayerData({ x: 12.5, z: -8.25, yaw: 1.5 });
const pd = getPlayerData();
const ctx3 = makeCtx(createState());
initWorld(ctx3);
initPlayer(ctx3);
applyPlayerData(pd);
assert.equal(getPlayerPos().x, 12.5); t('读档恢复玩家位置');
assert.equal(getPlayerPos().z, -8.25); t('读档恢复z坐标');

// 重复init不崩溃
initPlayer(ctx3);
initPlayer(ctx3);
t('重复init不崩溃');

console.log(`player.test: ${n} 断言全部通过`);
