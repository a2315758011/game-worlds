/**
 * combat-bridge.mjs — 游戏2 VFX 战斗接入桥（R2）
 *
 * 职责边界：
 * - 只做视觉触发（spawn）与每帧推进（tick），不读不改任何玩法/网络状态。
 * - 战斗系统（dlc/tower-defense/combat.js）通过本桥触发预设，桥内全部 try/catch，
 *   特效任何异常都不允许影响战斗逻辑。
 * - Node 环境完全旁路（无 window 不初始化），不引入副作用。
 * - 功能开关：window.__VFX_ENABLED === false 时完全旁路（默认开启）。
 *
 * 依赖：vfx-runtime.mjs（懒加载 ../three.module.min.js，与主页面同一模块实例）。
 * 许可：MIT。
 */
import { createVfxRuntime } from './vfx-runtime.mjs';
import { VFX_PRESETS } from './vfx-presets.mjs';

// 与 index.html 主相机 fov 一致（PerspectiveCamera(48, ...)）；若改 fov 需同步此值。
const FOV_DEG = 48;

let runtime = null;
let initing = null;

function enabled() {
  try { return window.__VFX_ENABLED !== false; } catch (e) { return true; }
}

function syncProjection() {
  if (!runtime) return;
  try { runtime.setProjection(window.innerHeight, FOV_DEG * Math.PI / 180); } catch (e) {}
}

if (typeof window !== 'undefined') {
  window.addEventListener('resize', syncProjection);
}

/**
 * 初始化战斗特效（幂等；Node 环境或关闭开关时旁路）。
 * @param {object} scene 主页面 THREE.Scene
 * @returns {Promise<VfxRuntime|null>}
 */
export function combatVfxInit(scene) {
  if (runtime || initing || !scene || typeof window === 'undefined' || !enabled()) return Promise.resolve(runtime);
  initing = createVfxRuntime({ scene, quality: 'high', seed: 20261204, presets: VFX_PRESETS })
    .then((r) => {
      runtime = r;
      syncProjection();
      try {
        window.__vfxCombat = {
          runtime,
          spawn: combatVfxSpawn,
          stats: () => runtime.getStats(),
          setEnabled: (v) => { try { window.__VFX_ENABLED = !!v; } catch (e) {} },
        };
      } catch (e) {}
      return r;
    })
    .catch((e) => { console.warn('vfx bridge init failed', e); initing = null; return null; });
  return initing;
}

/**
 * 触发预设特效（安全包装：未知预设/池满/异常一律静默）。
 * @param {string} name 预设名
 * @param {number} x 世界坐标
 * @param {number} y 世界坐标（地面效果传地面高度）
 * @param {number} z 世界坐标
 * @param {object} [opts] { scale, intensity, duration, seed }
 */
export function combatVfxSpawn(name, x, y, z, opts) {
  if (!runtime || !enabled()) return null;
  try {
    return runtime.spawn(name, { position: [x, y, z], ...(opts || {}) });
  } catch (e) { return null; }
}

/** 每帧推进（由 combatTick 调用；dt 秒）。 */
export function combatVfxTick(dt) {
  if (!runtime) return;
  try { runtime.update(dt); } catch (e) {}
}
