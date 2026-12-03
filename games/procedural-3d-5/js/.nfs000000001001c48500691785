// survival.js — 昼夜循环与生存（清单5）
// 依赖约定：ctx.getCampfires()（build.js 提供）返回 [{x,z}]，缺省视为无篝火；
// 玩家坐标读 ctx.playerPos；重生用 ctx.setPlayerPos?.(x,z)（player.js 提供，缺省跳过）。
import { DAY_LENGTH, ITEMS, takeItem } from './core.js';

const HUNGER_PER_DAY = 40;          // 每整天饥饿下降
const STARVE_DPS = 1;               // 饥饿为0时每秒扣血
const CAMPFIRE_R = 4, CAMPFIRE_HPS = 2; // 篝火旁每秒回血
const SKY = { day: 0x9bc9d1, dusk: 0xe8a06a, night: 0x1a2340 };

export function initSurvival(ctx) {
  if (ctx._survival) return;
  ctx._survival = true;
  const { THREE, scene, state } = ctx;
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.set(30, 50, 20);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x8a9a6a, 0.6);
  scene.add(hemi);

  const lerp = (a, b, t) => a + (b - a) * t;
  const mixHex = (h1, h2, t) => {
    const c1 = [(h1 >> 16) & 255, (h1 >> 8) & 255, h1 & 255], c2 = [(h2 >> 16) & 255, (h2 >> 8) & 255, h2 & 255];
    return (Math.round(lerp(c1[0], c2[0], t)) << 16) | (Math.round(lerp(c1[1], c2[1], t)) << 8) | Math.round(lerp(c1[2], c2[2], t));
  };
  // 0=黎明 0.25=正午 0.5=黄昏 0.75=午夜
  function applySky(t) {
    let sky, intensity;
    if (t < 0.1) { sky = mixHex(SKY.night, SKY.day, t / 0.1); intensity = lerp(0.15, 1, t / 0.1); }
    else if (t < 0.4) { sky = SKY.day; intensity = 1; }
    else if (t < 0.6) { sky = mixHex(SKY.day, SKY.dusk, (t - 0.4) / 0.2); intensity = lerp(1, 0.5, (t - 0.4) / 0.2); }
    else if (t < 0.7) { sky = mixHex(SKY.dusk, SKY.night, (t - 0.6) / 0.1); intensity = lerp(0.5, 0.15, (t - 0.6) / 0.1); }
    else { sky = SKY.night; intensity = 0.15; }
    scene.background = new THREE.Color(sky);
    sun.intensity = intensity;
    const a = t * Math.PI * 2;
    sun.position.set(Math.cos(a) * 60, Math.sin(a) * 60 + 10, 20);
  }
  ctx._survivalApplySky = applySky;

  ctx._survivalTick = dt => {
    const prev = state.time;
    state.time += dt / DAY_LENGTH;
    if (state.time >= 1) { state.time -= 1; state.day += 1; ctx.toast(`第 ${state.day} 天`); }
    applySky(state.time);

    // 饥饿与生命
    state.hunger = Math.max(0, state.hunger - (HUNGER_PER_DAY / DAY_LENGTH) * dt);
    if (state.hunger <= 0) state.hp = Math.max(0, state.hp - STARVE_DPS * dt);
    // 篝火回血
    const pp = typeof ctx.playerPos === 'function' ? ctx.playerPos() : ctx.playerPos;
    if (pp && typeof ctx.getCampfires === 'function') {
      for (const f of ctx.getCampfires()) {
        if ((f.x - pp.x) ** 2 + (f.z - pp.z) ** 2 < CAMPFIRE_R * CAMPFIRE_R) state.hp = Math.min(100, state.hp + CAMPFIRE_HPS * dt);
      }
    }
    if (state.hp <= 0) die();
    if (Math.floor(prev * 4) !== Math.floor(state.time * 4)) ctx.onChange();
  };

  function die() {
    state.flags.deaths = (state.flags.deaths || 0) + 1;
    for (const id of Object.keys(state.inv)) {
      const half = Math.floor(state.inv[id] / 2);
      if (half > 0) takeItem(state.inv, id, half);
    }
    state.hp = 100; state.hunger = 50; state.time = 0.25;
    if (typeof ctx.setPlayerPos === 'function') ctx.setPlayerPos(0, 0);
    ctx.toast('你倒下了……在出生点醒来，丢了一半物资');
    ctx.juice?.('large'); // 死亡大震屏+长顿帧
    ctx.onChange();
  }
  ctx._survivalDie = die;
}

// 吃食物：成功返回 null，否则为失败原因；生肉有惩罚
export function eat(state, itemId) {
  const item = ITEMS[itemId];
  if (!item || !item.food) return '这个不能吃';
  if ((state.inv[itemId] || 0) < 1) return '没有这个食物';
  takeItem(state.inv, itemId, 1);
  state.hunger = Math.min(100, state.hunger + item.food);
  if (itemId === 'meat') state.hp = Math.max(1, state.hp - 5); // 生肉拉肚子
  return null;
}

export function updateSurvival(dt) { if (updateSurvival.ctx) updateSurvival.ctx._survivalTick(dt); }
// 总装接线：updateSurvival.ctx = ctx

export function getSurvivalData() { return {}; } // 生存数据全在 state，无需额外存档
export function applySurvivalData() {}
