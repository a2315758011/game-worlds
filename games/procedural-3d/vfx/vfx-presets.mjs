/**
 * vfx-presets.mjs — 游戏2 特效预设（R1）
 *
 * 视觉基调：明亮、卡通、圆润、鲜明（与游戏整体一致）；
 * 特效清晰有力度，但粒子小、生命短、不遮挡玩家与战斗信息。
 *
 * 全部程序化定义，无外部素材。MIT 许可。
 *
 * Emitter 字段：
 * - shape: sphere | hemisphere | fountain | ring（初始速度方向分布）
 * - count: 粒子数（high 档基准，按质量档缩放）
 * - speed: [min,max] 初速度
 * - size:  [min,max] 粒子尺寸（世界单位近似）
 * - life:  [min,max] 生命周期（秒）
 * - colors: 十六进制颜色池（随机取）
 * - gravity: 垂直加速度（负=下落，正=上浮）
 * - drag: 速度阻尼
 * - radius: 出生半径（相对原点）
 * - shrink: 存活末期尺寸保留比例（0~1，越小缩得越狠）
 * ring / flash: 可选附件（地面冲击环 / 中心闪光）
 */

export const VFX_PRESETS = {
  'skill-cast': {
    label: '技能释放',
    duration: 0.8,
    emitters: [
      { shape: 'hemisphere', count: 34, speed: [2.2, 4.6], size: [0.18, 0.40], life: [0.35, 0.7], colors: ['#7ee8ff', '#b0fff2', '#ffffff'], gravity: -2.5, drag: 2.2, radius: 0.15, shrink: 0.15 },
      { shape: 'fountain', count: 12, speed: [1.2, 2.6], size: [0.14, 0.29], life: [0.4, 0.8], colors: ['#ffffff', '#aef4ff'], gravity: -1.2, drag: 1.5, shrink: 0.2 },
    ],
    ring: { color: '#7ee8ff', life: 0.45, from: 0.2, to: 2.4, opacity: 0.85 },
  },

  'hit-impact': {
    label: '命中冲击',
    duration: 0.45,
    emitters: [
      { shape: 'sphere', count: 30, speed: [3.5, 7.5], size: [0.18, 0.47], life: [0.18, 0.4], colors: ['#fff3c4', '#ffb347', '#ffffff'], gravity: -5, drag: 3, radius: 0.1, shrink: 0.1 },
      { shape: 'ring', count: 10, speed: [4, 6.5], size: [0.14, 0.25], life: [0.2, 0.35], colors: ['#ffd83d'], gravity: -2, drag: 2, shrink: 0.2 },
    ],
    ring: { color: '#ffb347', life: 0.3, from: 0.2, to: 1.8, opacity: 0.9 },
    flash: { color: '#fff8dc', size: 1.1, life: 0.12 },
  },

  'monster-spawn': {
    label: '怪物出生',
    duration: 1.2,
    emitters: [
      { shape: 'hemisphere', count: 26, speed: [0.6, 1.6], size: [0.32, 0.72], life: [0.6, 1.1], colors: ['#b28cff', '#8a5cff', '#6a4bff'], gravity: 0.6, drag: 1.8, radius: 0.3, shrink: 0.3 },
    ],
    ring: { color: '#8a5cff', life: 0.6, from: 0.3, to: 2.0, opacity: 0.7 },
  },

  'monster-death': {
    label: '怪物死亡',
    duration: 0.9,
    emitters: [
      { shape: 'sphere', count: 36, speed: [2.5, 6], size: [0.22, 0.54], life: [0.3, 0.65], colors: ['#ff8a5c', '#ffd83d', '#ff5c5c'], gravity: -6, drag: 2.5, radius: 0.2, shrink: 0.12 },
      { shape: 'fountain', count: 14, speed: [2, 4.5], size: [0.14, 0.29], life: [0.4, 0.8], colors: ['#ffd83d', '#fff3c4'], gravity: -7, drag: 1.2, shrink: 0.2 },
    ],
    ring: { color: '#ff8a5c', life: 0.4, from: 0.3, to: 2.2, opacity: 0.85 },
  },

  'player-hurt': {
    label: '玩家受伤',
    duration: 0.6,
    emitters: [
      { shape: 'sphere', count: 22, speed: [1.5, 3.5], size: [0.18, 0.40], life: [0.25, 0.5], colors: ['#ff5c5c', '#ff8a8a', '#ffffff'], gravity: -3, drag: 2.5, radius: 0.4, shrink: 0.15 },
    ],
    flash: { color: '#ff5c5c', size: 1.4, life: 0.15 },
  },

  'heal': {
    label: '治疗恢复',
    duration: 1.4,
    emitters: [
      { shape: 'fountain', count: 20, speed: [0.5, 1.4], size: [0.14, 0.32], life: [0.7, 1.3], colors: ['#7dff9e', '#c8ffdc', '#ffffff'], gravity: 1.2, drag: 1.2, radius: 0.35, shrink: 0.4 },
      { shape: 'sphere', count: 10, speed: [0.2, 0.6], size: [0.18, 0.36], life: [0.6, 1.1], colors: ['#7dff9e'], gravity: 0.8, drag: 1.5, radius: 0.5, shrink: 0.3 },
    ],
  },

  'level-up': {
    label: '升级庆祝',
    duration: 1.5,
    emitters: [
      { shape: 'fountain', count: 40, speed: [2.5, 5.5], size: [0.18, 0.40], life: [0.6, 1.1], colors: ['#ffd83d', '#fff3c4', '#ffffff'], gravity: -6, drag: 1.2, radius: 0.2, shrink: 0.2 },
    ],
    ring: { color: '#ffd83d', life: 0.55, from: 0.3, to: 2.6, opacity: 0.9 },
  },
};

/** 预设名列表（当前 7 种，超出 R1 要求的 6 种）。 */
export function getPresetNames() {
  return Object.keys(VFX_PRESETS);
}
