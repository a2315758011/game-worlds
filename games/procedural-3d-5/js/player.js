// 游戏5 玩家：第三人称移动/跳跃/攻击/采集（模块A）
import { heightAt, getNearestResource, harvestNode, WORLD_SIZE } from './world.js';
import { ITEMS } from './core.js';

const SPEED = 6, JUMP_V = 8, GRAVITY = 20, ATTACK_CD = 0.4, REACH = 3.2, BOUND = WORLD_SIZE / 2 - 2;

let ctx = null, mesh = null, arm = null;
let pos = { x: 0, y: 0, z: 0 };
let yaw = 0, vy = 0, grounded = true, attackT = 0, attackReq = false;
const keys = {};
const joy = { active: false, dx: 0, dz: 0 };
let bound = false;

function bindInput() {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  addEventListener('keydown', e => {
    if (e.code === 'Space') { if (!keys.Space) tryJump(); keys.Space = true; e.preventDefault(); }
    else keys[e.code] = true;
    if (e.code === 'KeyF') attackReq = true;
  });
  addEventListener('keyup', e => { keys[e.code] = false; });

  // 触屏：左半屏虚拟摇杆移动，右半屏滑动转视角
  const dom = ctx.renderer.domElement;
  let joyId = null, lookId = null, lx = 0, ly = 0;
  let tapInfo = null; // 触屏点按检测：快速轻点 = 攻击/采集
  dom.addEventListener('pointerdown', e => {
    tapInfo = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType };
    if (e.clientX < innerWidth / 2 && joyId === null) {
      joyId = e.pointerId; joy.active = true; joy.sx = e.clientX; joy.sy = e.clientY; joy.dx = 0; joy.dz = 0;
    } else if (lookId === null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });
  dom.addEventListener('pointermove', e => {
    if (e.pointerId === joyId) {
      joy.dx = (e.clientX - joy.sx) / 50; joy.dz = (e.clientY - joy.sy) / 50;
      const l = Math.hypot(joy.dx, joy.dz); if (l > 1) { joy.dx /= l; joy.dz /= l; }
    } else if (e.pointerId === lookId) {
      yaw -= (e.clientX - lx) * 0.005; lx = e.clientX; ly = e.clientY;
    }
  });
  const up = e => {
    if (tapInfo && tapInfo.type !== 'mouse') {
      const moved = Math.hypot(e.clientX - tapInfo.x, e.clientY - tapInfo.y);
      if (moved < 12 && performance.now() - tapInfo.t < 350) { attackReq = true; if (typeof window !== 'undefined') window.__g5tap = (window.__g5tap || 0) + 1; } // 轻点攻击
    }
    tapInfo = null;
    if (e.pointerId === joyId) { joyId = null; joy.active = false; joy.dx = joy.dz = 0; }
    if (e.pointerId === lookId) lookId = null;
  };
  dom.addEventListener('pointerup', up);
  dom.addEventListener('pointercancel', up);
  dom.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') attackReq = true; });
}

function tryJump() { if (grounded) { vy = JUMP_V; grounded = false; } }

// 供 ai.js 挂钩：攻击命中时回调（参数：伤害值）
const attackHooks = [];
export function onAttack(cb) { attackHooks.push(cb); }

// ---- 手感层（game-feel 技能）：trauma 震屏 + 命中顿帧 + 落地压扁 ----
// 震屏只动相机偏移（视觉层），顿帧只缩放 dt（不改模拟），事件分档不超额。
let trauma = 0, shakeT = 0, freezeUntil = 0, squashT = 0, prevVy = 0;
const SHAKE_DECAY = 1.2, MAX_SHAKE = 0.5;
const TIER_TRAUMA = { small: 0.15, medium: 0.4, large: 0.8 };
const TIER_STOP = { medium: 0.05, large: 0.12 };

// 事件反馈入口：tier = small(落地/拾取) | medium(受击/击杀) | large(死亡/爆炸)
export function juice(tier = 'medium') {
  trauma = Math.min(1, trauma + (TIER_TRAUMA[tier] || 0.3));
  const stop = TIER_STOP[tier];
  if (stop) freezeUntil = performance.now() / 1000 + stop; // 只有一次顿帧在生效，后到的事件自然覆盖
}
export function getTimeScale() { return performance.now() / 1000 < freezeUntil ? 0.05 : 1; }
export function getTrauma() { return trauma; }

function doHit() {
  if (!ctx.state || !ctx.state.inv) return;
  const target = getNearestResource(pos, REACH);
  if (typeof window !== 'undefined') window.__g5hit = (window.__g5hit || 0) + 1;
  if (typeof window !== 'undefined') window.__g5hitInfo = target ? `${target.type}:${Math.hypot(target.x - pos.x, target.z - pos.z).toFixed(2)}` : 'none';
  const dmg = (ctx.state.inv.axe || 0) > 0 ? 2 : 1;
  if (target) {
    const got = harvestNode(target, ctx.state.inv, dmg);
    if (got) { ctx.toast(`+1 ${ITEMS[got].name}`); ctx.onChange(); }
  }
  for (const cb of attackHooks) cb(dmg, pos);
}

export function initPlayer(c) {
  ctx = c;
  const { THREE, scene } = ctx;
  if (mesh) scene.remove(mesh);
  mesh = new THREE.Group();
  const mat = col => new THREE.MeshLambertMaterial({ color: col });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.4), mat(0x4a90d9));
  body.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat(0xf2c99a));
  head.position.y = 1.7;
  arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), mat(0xf2c99a));
  arm.position.set(0.5, 1.1, 0.2);
  mesh.add(body); mesh.add(head); mesh.add(arm);
  scene.add(mesh);
  bindInput();
}

export function updatePlayer(dt) {
  if (!mesh) return;
  // 移动输入：键盘 + 摇杆
  let mx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + (joy.active ? joy.dx : 0);
  let mz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0) + (joy.active ? joy.dz : 0);
  const l = Math.hypot(mx, mz);
  if (l > 0.1) {
    mx /= Math.max(1, l); mz /= Math.max(1, l);
    pos.x += (Math.sin(yaw) * -mz + Math.cos(yaw) * mx) * SPEED * dt;
    pos.z += (Math.cos(yaw) * -mz - Math.sin(yaw) * mx) * SPEED * dt;
    mesh.rotation.y = Math.atan2(mx, -mz) + yaw;
  }
  pos.x = Math.max(-BOUND, Math.min(BOUND, pos.x));
  pos.z = Math.max(-BOUND, Math.min(BOUND, pos.z));

  // 重力与跳跃
  vy -= GRAVITY * dt;
  pos.y += vy * dt;
  const ground = heightAt(pos.x, pos.z);
  if (pos.y <= ground) {
    if (vy < -6) { squashT = 0.18; juice('small'); } // 重落地压扁+轻震
    pos.y = ground; vy = 0; grounded = true;
  }

  // 攻击（冷却中忽略请求）
  if (attackReq) {
    attackReq = false;
    if (attackT <= 0) { attackT = ATTACK_CD; doHit(); }
  }
  if (attackT > 0) {
    attackT -= dt;
    arm.rotation.x = -Math.sin((ATTACK_CD - Math.max(0, attackT)) / ATTACK_CD * Math.PI) * 1.6;
  } else arm.rotation.x = 0;

  mesh.position.set(pos.x, pos.y, pos.z);
  // 落地压扁回弹（简单弹簧，结束精确归位；桩环境无 scale 时跳过）
  if (mesh.scale) mesh.scale.y = squashT > 0 ? 0.8 : 1;
  if (squashT > 0) squashT -= dt;
  // 相机第三人称跟随
  ctx.camera.position.set(pos.x - Math.sin(yaw) * 8, pos.y + 5, pos.z - Math.cos(yaw) * 8);
  ctx.camera.lookAt(pos.x, pos.y + 1.5, pos.z);
  // trauma 震屏：只偏移相机（视觉层），trauma² 让轻击几乎不动、重击明显；用帧 dt 衰减
  if (trauma > 0) {
    trauma = Math.max(0, trauma - SHAKE_DECAY * dt);
    const s = trauma * trauma;
    shakeT += dt * 30;
    ctx.camera.position.x += MAX_SHAKE * s * Math.sin(shakeT * 1.7);
    ctx.camera.position.y += MAX_SHAKE * s * Math.sin(shakeT * 2.3);
    if (trauma === 0) shakeT = 0;
  }
}

// 测试与调试入口
export function getPlayerPos() { return pos; }
export function setYaw(a) { yaw = a; }
export function doAttack() { attackReq = true; }

export function getPlayerData() { return { x: pos.x, y: pos.y, z: pos.z, yaw }; }
export function applyPlayerData(raw) {
  if (!raw || typeof raw !== 'object') return;
  if ([raw.x, raw.z].every(Number.isFinite)) {
    pos.x = Math.max(-BOUND, Math.min(BOUND, raw.x));
    pos.z = Math.max(-BOUND, Math.min(BOUND, raw.z));
  }
  if (Number.isFinite(raw.y)) pos.y = raw.y;
  if (Number.isFinite(raw.yaw)) yaw = raw.yaw;
  if (mesh) mesh.position.set(pos.x, pos.y, pos.z);
}
