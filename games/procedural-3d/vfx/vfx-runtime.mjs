/**
 * vfx-runtime.mjs — 游戏2 独立特效运行时（R1）
 *
 * 设计要点：
 * - 视觉层完全解耦：只接收世界坐标与效果参数，不读不改任何玩法/网络状态。
 * - 粒子池/环形冲击波池/闪光池均有硬上限，溢出丢弃并计数，绝不无界增长。
 * - 结构化数组（SoA）+ 活跃表 + 空闲表，回收复用，每帧零对象分配。
 * - update(dt) 驱动，帧率无关；无 RAF、无定时器、无监听器。
 * - 传 seed 可复现：同 seed 同参数 → 粒子初始状态逐位一致。
 * - dispose 释放 Geometry/Material/Texture；重复 dispose 安全。
 *
 * 依赖：three r180（默认懒加载 ../three.module.min.js，可注入替代实现）。
 * 许可：MIT。本轮全部程序化生成，未使用任何外部素材。
 */

export const QUALITY_PRESETS = {
  low:    { particleScale: 0.45, maxParticles: 400,  maxRings: 4,  maxFlashes: 2 },
  medium: { particleScale: 0.75, maxParticles: 900,  maxRings: 8,  maxFlashes: 4 },
  high:   { particleScale: 1.0,  maxParticles: 1800, maxRings: 16, maxFlashes: 8 },
};

const MAX_DT = 0.1; // 单帧最大步长（秒），切后台回来不爆炸

/** 可复现随机数（mulberry32） */
export class Rng {
  constructor(seed = 1) { this.s = (seed >>> 0) || 0x9e3779b9; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  pick(arr) { return arr[(this.next() * arr.length) | 0] ?? arr[0]; }
}

function hexToRgb(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  if (!Number.isFinite(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const VERT = `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (uScale / max(0.1, -mv.z));
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = `
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c);
  float a = smoothstep(0.5, 0.12, d) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * a, a);
}`;

export class VfxRuntime {
  /**
   * 一般用 createVfxRuntime() 工厂；THREE 需为已解析的模块对象。
   * @param {object} o { scene, THREE, quality, maxParticles, maxEffects, seed, presets }
   */
  constructor(o) {
    const { scene, THREE, quality, maxParticles, maxEffects, seed, presets } = o;
    if (!QUALITY_PRESETS[quality]) throw new Error('VFX_INVALID_QUALITY:' + quality);
    this._T = THREE;
    this._scene = scene || null;
    this._presets = presets || {};
    this._quality = quality;
    this._hardCap = Math.max(1, maxParticles ?? QUALITY_PRESETS[quality].maxParticles);
    this._maxEffects = Math.max(1, maxEffects);
    this._disposed = false;
    this._seedCounter = (seed >>> 0) || 1;
    this._nextEffectId = 1;
    this._droppedParticles = 0;
    this._droppedEffects = 0;

    const N = this._hardCap;
    this._px = new Float32Array(N); this._py = new Float32Array(N); this._pz = new Float32Array(N);
    this._vx = new Float32Array(N); this._vy = new Float32Array(N); this._vz = new Float32Array(N);
    this._life = new Float32Array(N); this._maxLife = new Float32Array(N);
    this._size0 = new Float32Array(N); this._shrink = new Float32Array(N);
    this._grav = new Float32Array(N); this._drag = new Float32Array(N);
    this._cr = new Float32Array(N); this._cg = new Float32Array(N); this._cb = new Float32Array(N);
    this._effectOf = new Int32Array(N);
    this._active = new Int32Array(N); this._activeCount = 0;
    this._free = [];
    for (let i = N - 1; i >= 0; i--) this._free.push(i);

    // 粒子渲染：单个 Points + 自定义着色器（加法混合，软圆点）
    const g = new THREE.BufferGeometry();
    this._aPos = new THREE.BufferAttribute(new Float32Array(N * 3), 3);
    this._aCol = new THREE.BufferAttribute(new Float32Array(N * 3), 3);
    this._aSize = new THREE.BufferAttribute(new Float32Array(N), 1);
    this._aAlpha = new THREE.BufferAttribute(new Float32Array(N), 1);
    g.setAttribute('position', this._aPos);
    g.setAttribute('aColor', this._aCol);
    g.setAttribute('aSize', this._aSize);
    g.setAttribute('aAlpha', this._aAlpha);
    g.setDrawRange(0, 0);
    this._geom = g;
    this._mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uScale: { value: 320 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this._points = new THREE.Points(g, this._mat);
    this._points.frustumCulled = false;
    if (this._scene) this._scene.add(this._points);

    // 环形冲击波池（共享几何体，独立材质）
    this._ringGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    this._rings = [];
    this._ringsActive = 0;

    // 闪光精灵池（需要 DOM canvas 生成贴图，Node 环境自动禁用）
    this._flashTex = null;
    this._flashes = [];
    this._flashesActive = 0;
    this._flashCap = (typeof document !== 'undefined') ? QUALITY_PRESETS[quality].maxFlashes : 0;

    this._effects = new Map(); // id -> {id,name,live,attachments}
  }

  _q() { return QUALITY_PRESETS[this._quality]; }
  _cap() { return Math.min(this._q().maxParticles, this._hardCap); }

  /**
   * 触发一个预设效果。
   * @param {string} name 预设名（presets 中的键）
   * @param {object} opts { position:[x,y,z], scale, intensity, duration, seed }
   * @returns {{id:number,name:string,alive:function}|null} 池满返回 null
   */
  spawn(name, opts = {}) {
    if (this._disposed) throw new Error('VFX_RUNTIME_DISPOSED');
    const preset = this._presets[name];
    if (!preset) throw new Error('VFX_UNKNOWN_PRESET:' + name);
    const p = opts.position ?? [0, 0, 0];
    if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw new Error('VFX_INVALID_POSITION');
    if (this._effects.size >= this._maxEffects) { this._droppedEffects++; return null; }

    const scale = Number.isFinite(opts.scale) && opts.scale > 0 ? opts.scale : 1;
    const intensity = Number.isFinite(opts.intensity) && opts.intensity > 0 ? opts.intensity : 1;
    const seed = (opts.seed ?? (this._seedCounter++)) >>> 0;
    const rng = new Rng(seed ^ 0x5f3759df);
    const q = this._q();

    const eff = { id: this._nextEffectId++, name, live: 0, attachments: 0 };
    this._effects.set(eff.id, eff);

    const emitters = preset.emitters || [];
    for (let e = 0; e < emitters.length; e++) {
      const em = emitters[e];
      const count = Math.max(0, Math.round((em.count || 0) * q.particleScale * intensity));
      for (let k = 0; k < count; k++) {
        if (this._activeCount >= this._cap() || this._free.length === 0) { this._droppedParticles++; continue; }
        const idx = this._free.pop();
        this._initParticle(idx, em, p, scale, rng, eff.id);
        this._active[this._activeCount++] = idx;
        eff.live++;
      }
    }

    if (preset.ring && this._ringsActive < q.maxRings) this._spawnRing(preset.ring, p, scale, eff.id);
    if (preset.flash && this._flashCap > 0 && this._flashesActive < this._flashCap) this._spawnFlash(preset.flash, p, scale, eff.id);
    return { id: eff.id, name, alive: () => !this._disposed && this._effects.has(eff.id) };
  }

  _initParticle(idx, em, origin, scale, rng, effectId) {
    const shape = em.shape || 'sphere';
    let dx = 0, dy = 0, dz = 0;
    if (shape === 'sphere' || shape === 'hemisphere') {
      const z = shape === 'hemisphere' ? rng.next() : rng.next() * 2 - 1;
      const t = rng.next() * Math.PI * 2;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      dx = r * Math.cos(t); dy = z; dz = r * Math.sin(t);
    } else if (shape === 'fountain') {
      dx = (rng.next() - 0.5) * 0.7; dy = 1; dz = (rng.next() - 0.5) * 0.7;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    } else if (shape === 'ring') {
      const a = rng.next() * Math.PI * 2;
      dx = Math.cos(a); dy = 0; dz = Math.sin(a);
    }
    const spd = rng.range(em.speed?.[0] ?? 2, em.speed?.[1] ?? 4) * scale;
    const rad = (em.radius || 0) * scale;
    this._px[idx] = origin[0] + dx * rad;
    this._py[idx] = origin[1] + dy * rad;
    this._pz[idx] = origin[2] + dz * rad;
    this._vx[idx] = dx * spd; this._vy[idx] = dy * spd; this._vz[idx] = dz * spd;
    this._life[idx] = this._maxLife[idx] = rng.range(em.life?.[0] ?? 0.3, em.life?.[1] ?? 0.6);
    this._size0[idx] = rng.range(em.size?.[0] ?? 0.1, em.size?.[1] ?? 0.25) * scale;
    this._shrink[idx] = em.shrink ?? 0.2;
    this._grav[idx] = em.gravity ?? -5;
    this._drag[idx] = em.drag ?? 2;
    const c = hexToRgb(rng.pick(em.colors || ['#ffffff']));
    this._cr[idx] = c[0]; this._cg[idx] = c[1]; this._cb[idx] = c[2];
    this._effectOf[idx] = effectId;
  }

  _spawnRing(cfg, origin, scale, effectId) {
    let ring = this._rings.find(r => !r.active);
    if (!ring) {
      const mat = new this._T.MeshBasicMaterial({
        color: 0xffffff, transparent: true, depthWrite: false,
        blending: this._T.AdditiveBlending, side: this._T.DoubleSide,
      });
      const mesh = new this._T.Mesh(this._ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      ring = { mesh, active: false, t: 0, life: 0, from: 0, to: 0, op: 1, effectId: 0 };
      this._rings.push(ring);
      if (this._scene) this._scene.add(mesh);
    }
    ring.active = true; ring.t = 0;
    ring.life = cfg.life ?? 0.4;
    ring.from = (cfg.from ?? 0.2) * scale;
    ring.to = (cfg.to ?? 2) * scale;
    ring.op = cfg.opacity ?? 0.9;
    ring.effectId = effectId;
    ring.mesh.material.color.set(cfg.color ?? '#ffffff');
    ring.mesh.position.set(origin[0], origin[1] + 0.05, origin[2]);
    ring.mesh.scale.setScalar(ring.from);
    ring.mesh.visible = true;
    this._ringsActive++;
    const eff = this._effects.get(effectId);
    if (eff) eff.attachments++;
  }

  _ensureFlashTex() {
    if (this._flashTex || typeof document === 'undefined') return this._flashTex;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    this._flashTex = new this._T.CanvasTexture(cv);
    return this._flashTex;
  }

  _spawnFlash(cfg, origin, scale, effectId) {
    const tex = this._ensureFlashTex();
    if (!tex) return;
    let fl = this._flashes.find(f => !f.active);
    if (!fl) {
      const mat = new this._T.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false, blending: this._T.AdditiveBlending,
      });
      const sp = new this._T.Sprite(mat);
      fl = { sp, active: false, t: 0, life: 0, size: 1, effectId: 0 };
      this._flashes.push(fl);
      if (this._scene) this._scene.add(sp);
    }
    fl.active = true; fl.t = 0;
    fl.life = cfg.life ?? 0.12;
    fl.size = (cfg.size ?? 1) * scale;
    fl.effectId = effectId;
    fl.sp.material.color.set(cfg.color ?? '#ffffff');
    fl.sp.position.set(origin[0], origin[1] + 0.3, origin[2]);
    fl.sp.scale.setScalar(fl.size);
    fl.sp.visible = true;
    this._flashesActive++;
    const eff = this._effects.get(effectId);
    if (eff) eff.attachments++;
  }

  /** 帧率无关更新；非有限或负的 dt 按 0 处理。 */
  update(dt) {
    if (this._disposed) throw new Error('VFX_RUNTIME_DISPOSED');
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, MAX_DT);

    // 粒子积分与回收
    for (let i = 0; i < this._activeCount;) {
      const idx = this._active[i];
      this._vy[idx] += this._grav[idx] * dt;
      const f = 1 / (1 + this._drag[idx] * dt);
      this._vx[idx] *= f; this._vy[idx] *= f; this._vz[idx] *= f;
      this._px[idx] += this._vx[idx] * dt;
      this._py[idx] += this._vy[idx] * dt;
      this._pz[idx] += this._vz[idx] * dt;
      this._life[idx] -= dt;
      if (this._life[idx] <= 0) {
        this._active[i] = this._active[--this._activeCount];
        this._free.push(idx);
        const eff = this._effects.get(this._effectOf[idx]);
        if (eff && --eff.live <= 0 && eff.attachments <= 0) this._effects.delete(eff.id);
        continue;
      }
      i++;
    }

    // 压缩写入属性缓冲（活跃区连续，drawRange 裁剪）
    const pos = this._aPos.array, col = this._aCol.array;
    const sz = this._aSize.array, al = this._aAlpha.array;
    for (let i = 0; i < this._activeCount; i++) {
      const idx = this._active[i];
      const k = this._life[idx] / this._maxLife[idx];       // 1 → 0
      const s = this._size0[idx] * (this._shrink[idx] + (1 - this._shrink[idx]) * k);
      pos[i * 3] = this._px[idx]; pos[i * 3 + 1] = this._py[idx]; pos[i * 3 + 2] = this._pz[idx];
      col[i * 3] = this._cr[idx]; col[i * 3 + 1] = this._cg[idx]; col[i * 3 + 2] = this._cb[idx];
      sz[i] = s; al[i] = Math.min(1, k * 1.2); // 线性淡出（略提亮），保证清晰有力度
    }
    this._geom.setDrawRange(0, this._activeCount);
    this._aPos.needsUpdate = true; this._aCol.needsUpdate = true;
    this._aSize.needsUpdate = true; this._aAlpha.needsUpdate = true;

    // 环形冲击波
    for (const r of this._rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) {
        r.active = false; r.mesh.visible = false; this._ringsActive--;
        const eff = this._effects.get(r.effectId);
        if (eff && --eff.attachments <= 0 && eff.live <= 0) this._effects.delete(eff.id);
      } else {
        const e = 1 - (1 - k) * (1 - k); // easeOut
        r.mesh.scale.setScalar(r.from + (r.to - r.from) * e);
        r.mesh.material.opacity = r.op * (1 - k);
      }
    }

    // 闪光
    for (const fl of this._flashes) {
      if (!fl.active) continue;
      fl.t += dt;
      const k = fl.t / fl.life;
      if (k >= 1) {
        fl.active = false; fl.sp.visible = false; this._flashesActive--;
        const eff = this._effects.get(fl.effectId);
        if (eff && --eff.attachments <= 0 && eff.live <= 0) this._effects.delete(eff.id);
      } else {
        fl.sp.material.opacity = 1 - k;
        fl.sp.scale.setScalar(fl.size * (1 + k * 0.6));
      }
    }
  }

  /**
   * 按渲染视口校准粒子点尺寸：heightPx 为绘图缓冲高度（设备像素），
   * fovRad 为相机垂直视场角（弧度）。不调用时使用保守默认值。
   */
  setProjection(heightPx, fovRad) {
    if (this._disposed) throw new Error('VFX_RUNTIME_DISPOSED');
    const h = Number(heightPx), f = Number(fovRad);
    if (!Number.isFinite(h) || !Number.isFinite(f) || h <= 0 || f <= 0) return;
    this._mat.uniforms.uScale.value = h / (2 * Math.tan(f / 2));
  }

  /** 切换质量档位；新档位粒子上限变小时，回收最旧的粒子。 */
  setQuality(q) {
    if (this._disposed) throw new Error('VFX_RUNTIME_DISPOSED');
    if (!QUALITY_PRESETS[q]) throw new Error('VFX_INVALID_QUALITY:' + q);
    this._quality = q;
    this._flashCap = (typeof document !== 'undefined') ? QUALITY_PRESETS[q].maxFlashes : 0;
    while (this._activeCount > this._cap()) this._killAt(0);
  }

  _killAt(i) {
    const idx = this._active[i];
    this._active[i] = this._active[--this._activeCount];
    this._free.push(idx);
    const eff = this._effects.get(this._effectOf[idx]);
    if (eff && --eff.live <= 0 && eff.attachments <= 0) this._effects.delete(eff.id);
  }

  /** 立即结束所有效果（保留资源，可继续 spawn）。 */
  clear() {
    while (this._activeCount > 0) this._killAt(0);
    for (const r of this._rings) { if (r.active) { r.active = false; r.mesh.visible = false; } }
    this._ringsActive = 0;
    for (const fl of this._flashes) { if (fl.active) { fl.active = false; fl.sp.visible = false; } }
    this._flashesActive = 0;
    this._effects.clear();
  }

  /** 运行统计。 */
  getStats() {
    return {
      quality: this._quality,
      activeParticles: this._activeCount,
      activeEffects: this._effects.size,
      cap: this._cap(),
      hardCap: this._hardCap,
      ringsActive: this._ringsActive,
      flashesActive: this._flashesActive,
      droppedParticles: this._droppedParticles,
      droppedEffects: this._droppedEffects,
      disposed: this._disposed,
    };
  }

  /** 调试/测试用：按活跃表顺序导出粒子状态快照（同 seed 可复现）。 */
  snapshotParticles() {
    const out = [];
    for (let i = 0; i < this._activeCount; i++) {
      const idx = this._active[i];
      out.push([
        +this._px[idx].toFixed(6), +this._py[idx].toFixed(6), +this._pz[idx].toFixed(6),
        +this._vx[idx].toFixed(6), +this._vy[idx].toFixed(6), +this._vz[idx].toFixed(6),
        +this._life[idx].toFixed(6), +this._size0[idx].toFixed(6),
      ]);
    }
    return out;
  }

  /** 释放全部 GPU 资源；重复调用安全。 */
  dispose() {
    if (this._disposed) return;
    this.clear();
    this._disposed = true;
    if (this._scene) {
      this._scene.remove(this._points);
      for (const r of this._rings) this._scene.remove(r.mesh);
      for (const fl of this._flashes) this._scene.remove(fl.sp);
    }
    this._geom.dispose();
    this._mat.dispose();
    this._ringGeo.dispose();
    for (const r of this._rings) r.mesh.material.dispose();
    for (const fl of this._flashes) fl.sp.material.dispose();
    if (this._flashTex) this._flashTex.dispose();
    this._rings.length = 0;
    this._flashes.length = 0;
    this._activeCount = 0;
    this._free.length = 0;
  }
}

/**
 * 工厂：默认懒加载仓库内 three r180（../three.module.min.js），也可注入实现。
 * @returns {Promise<VfxRuntime>}
 */
export async function createVfxRuntime({
  scene = null,
  THREE = null,
  quality = 'high',
  maxParticles = null,
  maxEffects = 48,
  seed = 1,
  presets = {},
} = {}) {
  const three = THREE || await import('../three.module.min.js');
  return new VfxRuntime({ scene, THREE: three, quality, maxParticles, maxEffects, seed, presets });
}
