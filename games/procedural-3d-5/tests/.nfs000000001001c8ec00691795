// 世界模块测试：地形确定性、资源生成、采集、再生、存档
import assert from 'node:assert';
import { fakeTHREE } from './stub.mjs';
import { createState } from '../js/core.js';
import { initWorld, updateWorld, getNodes, getNearestResource, harvestNode, heightAt, getWorldData, applyWorldData, WORLD_SIZE, RESPAWN_SEC, RES_TYPES } from '../js/world.js';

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

// 地形
assert.equal(heightAt(10, 20), heightAt(10, 20)); t('地形高度确定性');
assert.ok(Math.abs(heightAt(0, 0)) < 0.5); t('出生点附近平缓');
assert.ok(Math.abs(heightAt(150, -150)) > 0); t('远离出生点有起伏');

// 生成
const ctx = makeCtx(createState());
initWorld(ctx);
const nodes = getNodes();
assert.equal(nodes.length, 82); t('资源节点总数 30+20+20+12=82');
assert.ok(new Set(nodes.map(x => x.type)).size === 4); t('四种资源类型齐全');
assert.ok(nodes.every(x => Math.abs(x.x) < WORLD_SIZE / 2 && Math.abs(x.z) < WORLD_SIZE / 2)); t('节点都在地图范围内');
assert.ok(nodes.every(x => Math.hypot(x.x, x.z) > 6)); t('节点避开出生点');
assert.ok(nodes.every(x => x.remaining === RES_TYPES[x.type].hits)); t('节点剩余次数=类型上限');

// 最近查询
const p = { x: nodes[0].x, z: nodes[0].z };
assert.equal(getNearestResource(p, 100), nodes[0]); t('最近资源查询命中');
const far = getNearestResource({ x: 999, z: 999 }, 5);
assert.equal(far, null); t('范围外无资源返回null');

// 采集
const tree = nodes.find(x => x.type === 'tree');
const before = tree.remaining;
const inv = ctx.state.inv;
assert.equal(harvestNode(tree, inv), 'wood'); t('采集树掉落木头');
assert.equal(tree.remaining, before - 1); t('采集扣减剩余次数');
assert.equal(inv.wood, 1); t('掉落进背包');
assert.equal(harvestNode(null, inv), null); t('空节点采集返回null');

// 耗尽与再生
while (tree.active) harvestNode(tree, inv);
assert.equal(tree.active, false); t('次数耗尽节点失活');
assert.equal(tree.mesh.visible, false); t('失活节点隐藏网格');
assert.equal(harvestNode(tree, inv), null); t('失活节点不可再采');
updateWorld(1);
assert.equal(tree.active, false); t('再生时间未到不刷新');
updateWorld(RESPAWN_SEC + 1);
assert.equal(tree.active, true); t('再生时间到节点刷新');
assert.equal(tree.remaining, RES_TYPES.tree.hits); t('刷新后次数恢复');

// 存档往返
tree.active = false; tree.respawnT = 12;
const data = getWorldData();
assert.ok(data && Array.isArray(data.nodes)); t('存档数据为纯JSON结构');
const ctx2 = makeCtx(createState());
initWorld(ctx2);
applyWorldData(data);
assert.equal(getNodes().find(x => x.type === 'tree' && x.x === tree.x && x.z === tree.z).active, false); t('读档恢复节点状态');

console.log(`world.test: ${n} 断言全部通过`);
