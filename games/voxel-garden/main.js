/* 植物大战僵尸3d像素版 - 渲染与交互（three.js 体素风）
 * 画面参照：黄昏暖光下的棋盘格草坪、白栅栏、红瓦民居、右侧马路，
 * 全部模型为程序化体素拼装，无外部素材。
 */
import * as THREE from './three.module.min.js';
import * as BufferGeometryUtils from './vendor/BufferGeometryUtils.js';
import { Game, PLANTS, ZOMBIES, GRID_ROWS, GRID_COLS, LEVELS, BATTLEFIELDS, PLANT_UNLOCK_LEVEL, PLANT_GROWTH, PLANT_DESC, ZOMBIE_DESC, growthLevelOf, DIFFICULTIES, pointsForWin, POINT_MILESTONES, upgradeStats, UPGRADE_MAX } from './core.js?v=35';
import { SaveStore } from './save-resource.js?v=1';

/* ================= 调色板（对照参照画面） ================= */
const C = {
  grassLight: 0x82c93e, grassDark: 0x55a032,
  dirt: 0x8a6a45, soil: 0x7a5c3a,
  fence: 0xf7f4ea,
  wall: 0xf3e6c8, wallShade: 0xe3d2ac, roof: 0xc44536, roofDark: 0xa53527,
  door: 0x8b5a2b, glass: 0xbfe3f0, porch: 0xa8845a,
  sidewalk: 0xa8a8a2, road: 0x46464c, roadLine: 0xd9c98a,
  trunk: 0x6d4c33, leaf1: 0x3e7d3a, leaf2: 0x4e8f44,
  skin: 0x9aa66e, skinDark: 0x7d8a58, shirt: 0x5a6270, pants: 0x3e4450,
  petal: 0xffd23f, petalCore: 0xff9800, stem: 0x4caf50, stemDark: 0x3d8b40,
  peaHead: 0x6abf4b, peaHeadDark: 0x3f9142, snowHead: 0x5db9e8,
  football: 0xc62828, footballDark: 0x8e1f1f,
  nut: 0xb5854f, nutDark: 0x8d6237,
  cherry: 0xe53935, chomper: 0x8e44ad, teeth: 0xffffff,
  cone: 0xff9800, bucket: 0x9ea3a8, paper: 0xe8e4d8,
  sun: 0xffe23b, sunGlow: 0xfff59f,
  mower: 0xc62828, mowerMetal: 0x8a8f94,
  sign: 0x2e7d32, pole: 0x8a8f94,
};

/* ================= 设置（4号窗：设置面板，持久化） ================= */
const SETTINGS_KEY = 'vg_settings_v1';
const settings = Object.assign({ music: 70, sfx: 80, gfx: 'medium', dev: false }, (() => {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch (e) { return {}; }
})());
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* 存储不可用 */ }
}
/* 画质档：低=固定1倍像素比，中=1.5倍封顶，高=2倍封顶 */
function applyGraphics() {
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(settings.gfx === 'low' ? 1 : settings.gfx === 'high' ? Math.min(dpr, 2) : Math.min(dpr, 1.5));
}

const TILE = 1;
const LAWN_W = GRID_COLS * TILE;   // 9
const LAWN_D = GRID_ROWS * TILE;   // 5

/* ================= 音效（程序化合成） ================= */
class SFX {
  constructor() {
    this.ctx = null;
    this.master = null;   // 主音量节点：设置面板的音效音量走这里
    this.enabled = true;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume ?? 1;
        /* 3号窗：总线加限幅，高密度战斗多音效叠加防削波 */
        const lim = this.ctx.createDynamicsCompressor();
        this.master.connect(lim);
        lim.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.master) this.master.gain.value = this.volume;
  }
  tone(freq, dur, { type = 'sine', vol = 0.2, slide = 0, delay = 0 } = {}) {
    const ctx = this.ensure(); if (!ctx || !this.enabled) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(this.master || ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  noise(dur, { vol = 0.2, freq = 1200, q = 1, delay = 0, type = 'bandpass' } = {}) {
    const ctx = this.ensure(); if (!ctx || !this.enabled) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, (dur * ctx.sampleRate) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.master || ctx.destination);
    src.start(t0);
  }
  click() { this.tone(760, 0.06, { type: 'square', vol: 0.08 }); this.tone(1140, 0.05, { type: 'square', vol: 0.05, delay: 0.03 }); }
  plant() { this.noise(0.12, { vol: 0.25, freq: 500, type: 'lowpass' }); this.tone(160, 0.15, { vol: 0.15, slide: -60 }); }
  shovel() { this.noise(0.15, { vol: 0.2, freq: 900 }); }
  collect() { this.tone(660, 0.1, { vol: 0.14 }); this.tone(990, 0.16, { vol: 0.14, delay: 0.07 }); }
  coin() { this.tone(988, 0.08, { type: 'square', vol: 0.09 }); this.tone(1319, 0.16, { vol: 0.09, delay: 0.07 }); } // 金盏花金币入账：明亮双音叮声
  shoot(snow) { this.tone(snow ? 520 : 420, 0.08, { type: 'square', vol: 0.07, slide: -220 }); }
  hit(snow) { this.noise(0.04, { vol: 0.12, freq: snow ? 2400 : 1600 }); }
  armor() {
    // 护甲命中：金属高频叮声 + 短噪声，与血肉命中区分
    this.tone(1900, 0.07, { type: 'square', vol: 0.09, slide: -600 });
    this.noise(0.05, { vol: 0.1, freq: 3200 });
  }
  zombieDeath() {
    // 倒地呻吟：下滑锯齿声，与平时低吼区分
    this.tone(180, 0.45, { type: 'sawtooth', vol: 0.13, slide: -120 });
    this.noise(0.2, { vol: 0.08, freq: 500, type: 'lowpass', delay: 0.1 });
  }
  crush() {
    // 巨人踩扁：低频闷响 + 碎裂噪声
    this.tone(60, 0.3, { vol: 0.3, slide: -30 });
    this.noise(0.25, { vol: 0.3, freq: 300, type: 'lowpass' });
  }
  bite() {
    // 咬合三音层：低频闷响 + 中频啃咬 + 高频咬碎，音调整体随机 ±10% 防听觉疲劳
    const p = 0.9 + Math.random() * 0.2;
    this.tone(90 * p, 0.09, { vol: 0.16, slide: -40 });
    this.noise(0.07, { vol: 0.18, freq: 300 * p, type: 'lowpass' });
    this.noise(0.05, { vol: 0.08, freq: 1800 * p, delay: 0.02 });
  }
  groan() { this.tone(130, 0.5, { type: 'sawtooth', vol: 0.1, slide: -55 }); }
  explode() { this.noise(0.6, { vol: 0.5, freq: 120, type: 'lowpass' }); this.tone(70, 0.5, { vol: 0.3, slide: -40 }); }
  mower() {
    this.tone(95, 1.4, { type: 'sawtooth', vol: 0.16 });
    this.tone(72, 1.4, { type: 'square', vol: 0.1 });
    this.noise(1.2, { vol: 0.12, freq: 400, type: 'lowpass' });
  }
  wave(big) {
    this.tone(220, 0.4, { type: 'sawtooth', vol: 0.12 });
    this.tone(277, 0.4, { type: 'sawtooth', vol: 0.1, delay: 0.12 });
    if (big) this.tone(330, 0.7, { type: 'sawtooth', vol: 0.14, delay: 0.24 });
  }
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, { vol: 0.16, delay: i * 0.14 })); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', vol: 0.16, delay: i * 0.2 })); }
}
const sfx = new SFX();
sfx.setVolume(settings.sfx / 100); /* 3号窗：初始即应用保存的音效音量，不等滑块触发 */

/* ================= 动态背景音乐（3号窗：WebAudio 分层配乐） =================
 * 平静层/紧张层/Boss低音层，强度随波次推进，与 SFX 共用 AudioContext。
 * 暂停只淡出本类增益，不 suspend 共享上下文（否则音效一起哑掉）。 */
class DynamicBGM {
  constructor({ audioContext = null, output = null, volume = 0.38, bpmMin = 76, bpmMax = 148, fadeTime = 1.8 } = {}) {
    this.ctx = audioContext || new (window.AudioContext || window.webkitAudioContext)();
    this.output = output || this.ctx.destination;
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.output);
    this.volume = this._clamp(volume, 0, 1);
    this.bpmMin = bpmMin; this.bpmMax = bpmMax; this.fadeTime = fadeTime;
    this.intensity = 0; this.bossMode = false;
    this.running = false; this.paused = false;
    this.bpm = bpmMin; this.step = 0; this.nextStepTime = 0;
    this.scheduler = null;
    this.layers = {};
    this.persistentNodes = [];
    this._stopTimer = null;
    this.scale = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22]; // D小调/F大调氛围音阶
    this.rootMidi = 50;
    /* 主旋律循环（32步=2小节，D小调）：进游戏就能听到完整曲子，不再是纯低鸣 */
    this.melodySeq = [
      { s: 0, n: 62, d: 3 }, { s: 4, n: 65, d: 2 }, { s: 6, n: 69, d: 2 },
      { s: 8, n: 67, d: 3 }, { s: 12, n: 65, d: 2 }, { s: 14, n: 64, d: 2 },
      { s: 16, n: 65, d: 3 }, { s: 20, n: 67, d: 2 }, { s: 22, n: 69, d: 2 },
      { s: 24, n: 67, d: 3 }, { s: 28, n: 64, d: 2 }, { s: 30, n: 62, d: 2 },
    ];
    this.bassSeq = [
      { s: 0, n: 38, d: 6 }, { s: 8, n: 45, d: 6 },
      { s: 16, n: 41, d: 6 }, { s: 24, n: 43, d: 6 },
    ];
  }
  _clamp(v, min, max) { return Math.max(0, Math.min(max, Number(v) || 0)); }
  _midiToHz(note) { return 440 * Math.pow(2, (note - 69) / 12); }
  _setGain(gain, value, time = 0.2) {
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(Math.max(0, value), now, Math.max(0.005, time / 4));
  }
  _createLayer(name) {
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.master);
    this.layers[name] = gain;
    return gain;
  }
  _createDrone(parent, frequency, type, volume, detune = 0) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.value = frequency; osc.detune.value = detune;
    gain.gain.value = volume;
    osc.connect(gain); gain.connect(parent);
    osc.start();
    this.persistentNodes.push(osc, gain);
    return osc;
  }
  _createPad(parent) {
    // 平静层：柔和 Dm 和弦垫底（音量压低，只做衬托，不再像白噪音）
    [50, 53, 57, 62].forEach((note, index) => {
      this._createDrone(parent, this._midiToHz(note), index === 0 ? 'triangle' : 'sine', index === 0 ? 0.07 : 0.035, index % 2 === 0 ? -4 : 4);
    });
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.12; lfoGain.gain.value = 0.045;
    lfo.connect(lfoGain); lfoGain.connect(parent.gain);
    lfo.start();
    this.persistentNodes.push(lfo, lfoGain);
  }
  _createBass(parent) {
    // Boss 专属低音压迫层
    this._createDrone(parent, 36.71, 'sine', 0.65);
    this._createDrone(parent, 55.00, 'triangle', 0.18);
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.45; lfoGain.gain.value = 3;
    lfo.connect(lfoGain);
    const bass = this.persistentNodes.find((node) => typeof OscillatorNode !== 'undefined' && node instanceof OscillatorNode && Math.abs(node.frequency.value - 36.71) < 0.1);
    if (bass) lfoGain.connect(bass.frequency);
    lfo.start();
    this.persistentNodes.push(lfo, lfoGain);
  }
  _initializeLayers() {
    this._createLayer('calm'); this._createLayer('tension'); this._createLayer('boss');
    this._createLayer('lead'); // 主旋律层：全程可闻，不随强度淡出
    this.layers.lead.gain.value = 0.9;
    this._createPad(this.layers.calm);
    this._createBass(this.layers.boss);
    this._createDrone(this.layers.tension, 110, 'triangle', 0.06);
    this._createDrone(this.layers.tension, 220, 'sine', 0.03);
    this._setGain(this.layers.calm, 0.9, 0.01);
  }
  async startBGM() {
    if (this.running) { if (this.paused) await this.resume(); return; }
    if (this._stopTimer) { clearTimeout(this._stopTimer); this._stopTimer = null; this._destroyNodes(); }
    if (this.ctx.state === 'suspended') { try { await this.ctx.resume(); } catch (e) { /* 自动播放策略 */ } }
    this.running = true; this.paused = false; this.step = 0;
    this._initializeLayers();
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.3);
    this.setIntensity(this.intensity, { boss: this.bossMode, immediate: true });
    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.scheduler = setInterval(() => this._schedule(), 25);
  }
  /* level: 0完全平静 ~ 1最强进攻；options.boss 启用 Boss 低音层 */
  setIntensity(level, options = {}) {
    this.intensity = this._clamp(level, 0, 1);
    if (typeof options.boss === 'boolean') this.bossMode = options.boss;
    this.bpm = this.bpmMin + (this.bpmMax - this.bpmMin) * this.intensity;
    if (!this.running || !this.layers.calm) return;
    const fade = options.immediate ? 0.02 : this.fadeTime;
    this._setGain(this.layers.calm, this.bossMode ? 0.08 : 0.9 * (1 - this.intensity * 0.82), fade);
    this._setGain(this.layers.tension, 0.85 * this.intensity, fade);
    this._setGain(this.layers.boss, this.bossMode ? 0.85 : 0, fade * 1.4);
    this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.02);
  }
  setVolume(value) {
    this.volume = this._clamp(value, 0, 1);
    if (this.running) this._setGain(this.master, this.volume, 0.15);
  }
  _schedule() {
    if (!this.running || this.paused) return;
    const now = this.ctx.currentTime;
    const beat = 60 / this.bpm;
    const stepDuration = beat / 4;
    while (this.nextStepTime < now + 0.12) {
      this._scheduleStep(this.nextStepTime, this.step);
      this.nextStepTime += stepDuration;
      this.step = (this.step + 1) % 32; // 32步=2小节主旋律循环
    }
  }
  _scheduleStep(time, step) {
    const step16 = step % 16;
    const isBoss = this.bossMode;
    const kickPattern = isBoss ? [0, 4, 6, 8, 12, 14] : [0, 8];
    if (kickPattern.includes(step16)) this._playKick(time, isBoss ? 0.55 : 0.25);
    if (step16 % 4 === 2 && this.intensity > 0.3) this._playTick(time, 1300 + this.intensity * 600, 0.025 * this.intensity);
    /* 主旋律+低音：全程播放（用户反馈：进游戏就该是音乐，不是白噪音） */
    const stepDur = (60 / this.bpm) / 4;
    for (const ev of this.melodySeq) {
      if (ev.s === step) this._playNote(time, this._midiToHz(ev.n), 0.06 + this.intensity * 0.03, 'triangle', ev.d * stepDur * 0.92, 'lead');
    }
    for (const ev of this.bassSeq) {
      if (ev.s === step) this._playNote(time, this._midiToHz(ev.n), 0.1, 'sine', ev.d * stepDur * 0.9, 'lead');
    }
    /* 高强度时叠加原有即兴高音句 */
    const melodyPattern = isBoss ? [0, 3, 6, 10, 12, 15] : [0, 4, 8, 12];
    if (melodyPattern.includes(step16) && this.intensity > 0.45) {
      const degree = this.scale[(step16 + Math.floor(this.intensity * 5) + (isBoss ? 3 : 0)) % this.scale.length];
      const octave = isBoss ? 2 : 4;
      this._playNote(time, this._midiToHz(this.rootMidi + degree + (octave - 3) * 12), isBoss ? 0.045 : 0.035, isBoss ? 'triangle' : 'sine', 0.16);
    }
  }
  _playNote(time, frequency, volume, type, duration, layer = 'tension') {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    osc.connect(gain); gain.connect(this.layers[layer] || this.layers.tension);
    osc.start(time); osc.stop(time + duration + 0.02);
  }
  _playKick(time, volume) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.13);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    osc.connect(gain); gain.connect(this.layers.tension);
    osc.start(time); osc.stop(time + 0.2);
  }
  _playTick(time, frequency, volume) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square'; osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
    osc.connect(gain); gain.connect(this.layers.tension);
    osc.start(time); osc.stop(time + 0.04);
  }
  pause() {
    if (!this.running || this.paused) return;
    this.paused = true;
    if (this.scheduler) { clearInterval(this.scheduler); this.scheduler = null; }
    this._setGain(this.master, 0, 0.12);
  }
  resume() {
    if (!this.running || !this.paused) return;
    this.paused = false;
    this._setGain(this.master, this.volume, 0.2);
    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.scheduler = setInterval(() => this._schedule(), 25);
  }
  stopBGM() {
    if (!this.running) return;
    this.running = false; this.paused = false;
    if (this.scheduler) { clearInterval(this.scheduler); this.scheduler = null; }
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0, now, 0.12);
    this._stopTimer = setTimeout(() => { this._destroyNodes(); this._stopTimer = null; }, 700);
  }
  _destroyNodes() {
    for (const node of this.persistentNodes) {
      try { node.stop?.(); } catch (_) {}
      try { node.disconnect(); } catch (_) {}
    }
    this.persistentNodes.length = 0;
    for (const layer of Object.values(this.layers)) {
      try { layer.disconnect(); } catch (_) {}
    }
    this.layers = {};
  }
  dispose() {
    this.stopBGM();
    if (this._stopTimer) { clearTimeout(this._stopTimer); this._stopTimer = null; }
    this._destroyNodes();
    try { this.master.disconnect(); } catch (_) {}
  }
}

/* ================= 音效增强（3号窗）：阳光叮声/巨人低吼/胜利/失败 ================= */
function installSFXEnhancements(SFXClass) {
  if (!SFXClass || !SFXClass.prototype) throw new Error('SFX class is required');
  const getContext = (instance) => {
    const ctx = instance.ctx || instance.audioContext || instance.context;
    if (!ctx) throw new Error('SFX needs ctx/audioContext');
    return ctx;
  };
  const getOutput = (instance, ctx) => instance.master || instance.masterGain || instance.output || ctx.destination;
  const playTone = (ctx, output, { frequency, endFrequency = frequency, type = 'sine', volume = 0.15, duration = 0.2, delay = 0 }) => {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (endFrequency !== frequency) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.012, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain); gain.connect(output);
    osc.start(start); osc.stop(start + duration + 0.02);
  };
  // 阳光收集：高频叮声 + 泛音尾音
  SFXClass.prototype.sunCollected = function () {
    const ctx = getContext(this);
    const output = getOutput(this, ctx);
    if (ctx.state === 'suspended') void ctx.resume();
    const base = 1046.5 * (0.98 + Math.random() * 0.04);
    playTone(ctx, output, { frequency: base, endFrequency: base * 1.04, type: 'sine', volume: 0.13, duration: 0.11 });
    playTone(ctx, output, { frequency: base * 2, endFrequency: base * 1.98, type: 'sine', volume: 0.055, duration: 0.30, delay: 0.025 });
    playTone(ctx, output, { frequency: base * 3, endFrequency: base * 2.5, type: 'sine', volume: 0.018, duration: 0.42, delay: 0.045 });
  };
  // 巨人 Boss 登场：低频下坠 + 粗糙低吼
  SFXClass.prototype.giantBossRoar = function () {
    const ctx = getContext(this);
    const output = getOutput(this, ctx);
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 1.15);
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(46, now);
    sub.frequency.exponentialRampToValueAtTime(27, now + 1.3);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 1.1);
    filter.Q.value = 3;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.19, now + 0.15);
    gain.gain.setValueAtTime(0.16, now + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
    osc.connect(filter); sub.connect(filter);
    filter.connect(gain); gain.connect(output);
    osc.start(now); sub.start(now);
    osc.stop(now + 1.55); sub.stop(now + 1.55);
  };
  // 胜利：D 大调短旋律
  SFXClass.prototype.victory = function () {
    const ctx = getContext(this);
    const output = getOutput(this, ctx);
    if (ctx.state === 'suspended') void ctx.resume();
    [[587.33, 0], [739.99, 0.15], [880.00, 0.30], [1174.66, 0.52]].forEach(([frequency, delay], index) => {
      playTone(ctx, output, { frequency, endFrequency: frequency * 1.005, type: 'sine', volume: index === 3 ? 0.13 : 0.09, duration: index === 3 ? 0.65 : 0.23, delay });
    });
  };
  // 失败：低音下行，缓慢消失
  SFXClass.prototype.defeat = function () {
    const ctx = getContext(this);
    const output = getOutput(this, ctx);
    if (ctx.state === 'suspended') void ctx.resume();
    playTone(ctx, output, { frequency: 220, endFrequency: 110, type: 'triangle', volume: 0.16, duration: 0.85 });
    playTone(ctx, output, { frequency: 110, endFrequency: 55, type: 'sine', volume: 0.14, duration: 1.25, delay: 0.12 });
  };
  // 食人花吞咽：短促下滑"咕嘟"（主体+低频尾音）
  SFXClass.prototype.gulp = function () {
    const ctx = getContext(this);
    const output = getOutput(this, ctx);
    if (ctx.state === 'suspended') void ctx.resume();
    playTone(ctx, output, { frequency: 340, endFrequency: 120, type: 'sine', volume: 0.18, duration: 0.16 });
    playTone(ctx, output, { frequency: 140, endFrequency: 70, type: 'sine', volume: 0.12, duration: 0.22, delay: 0.1 });
  };
}
installSFXEnhancements(SFX);

/* BGM 懒初始化：AudioContext 要等用户首次手势才由 SFX 创建 */
let bgm = null;
let bgmCalm = true; // 波间歇是否已回到平静层（避免每帧重复设置）
function ensureBGM() {
  if (!bgm) {
    sfx.ensure();
    if (!sfx.ctx) return null;
    bgm = new DynamicBGM({ audioContext: sfx.ctx, output: sfx.ctx.destination, volume: (settings.music / 100) * 0.55 }); /* 3号窗：BGM 直连输出，不挂 sfx.master，两个音量滑块互不影响 */
  }
  return bgm;
}

/* ================= 体素构建工具 ================= */
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + '|' + (opts.emissive || 0) + '|' + (opts.eIntensity || 0);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshLambertMaterial({
      color,
      emissive: opts.emissive || 0x000000,
      emissiveIntensity: opts.eIntensity || 0,
    }));
  }
  return matCache.get(key);
}
/* 往 group 里加一个体素方块；单位=格 */
const flashMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 }); // 受击闪白共用材质
function vox(parent, w, h, d, x, y, z, color, opts) {
  const m = new THREE.Mesh(boxGeo, mat(color, opts));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/* 静态世界合并网格（顶点色），大幅降低 draw call */
const staticGeos = [];
function staticBox(w, h, d, x, y, z, color, ry = 0) {
  const g = boxGeo.clone();
  g.scale(w, h, d);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  const c = new THREE.Color(color);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  staticGeos.push(g);
}

/* ================= 场景 ================= */
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
applyGraphics();
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
/* 全屏状态（0普通 1全屏 2强制横屏）与有效视口尺寸：强制横屏时宽高互换 */
let fsState = 0;
const effW = () => (fsState === 2 ? window.innerHeight : window.innerWidth);
const effH = () => (fsState === 2 ? window.innerWidth : window.innerHeight);
renderer.toneMappingExposure = 1.3;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();

/* ================= 战场氛围（天空/雾/光照，按场地切换） ================= */
/* 天空画布：day黄昏落日 / night深夜月光 / pool晴朗白天 / roof城市暮色 */
const skyCache = {};
function makeSkyTexture(kind) {
  if (skyCache[kind]) return skyCache[kind];
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  if (kind === 'night') {
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#060a20');
    grad.addColorStop(0.55, '#101a3e');
    grad.addColorStop(1, '#1c2a52');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    // 星星
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * 512, y = Math.random() * 170;
      const s = Math.random() < 0.85 ? 1 : 2;
      g.fillStyle = `rgba(255,255,240,${0.35 + Math.random() * 0.6})`;
      g.fillRect(x, y, s, s);
    }
    // 月亮（右上，带月晕）
    const halo = g.createRadialGradient(420, 52, 6, 420, 52, 90);
    halo.addColorStop(0, 'rgba(220,230,255,0.9)');
    halo.addColorStop(0.25, 'rgba(180,200,255,0.35)');
    halo.addColorStop(1, 'rgba(160,190,255,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#e8eeff';
    g.beginPath(); g.arc(420, 52, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(150,170,220,0.5)';
    g.beginPath(); g.arc(414, 46, 5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(428, 58, 3.4, 0, Math.PI * 2); g.fill();
  } else if (kind === 'pool') {
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#3f8fd4');
    grad.addColorStop(0.5, '#7cc0ec');
    grad.addColorStop(1, '#cfeaf8');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    // 白云
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [cx, cy, s] of [[110, 60, 1], [300, 40, 0.8], [430, 90, 0.7]]) {
      g.beginPath();
      g.arc(cx, cy, 22 * s, 0, Math.PI * 2); g.arc(cx + 24 * s, cy + 4 * s, 16 * s, 0, Math.PI * 2);
      g.arc(cx - 24 * s, cy + 6 * s, 15 * s, 0, Math.PI * 2); g.fill();
    }
    // 太阳光晕
    const glow = g.createRadialGradient(440, 40, 8, 440, 40, 140);
    glow.addColorStop(0, 'rgba(255,250,210,0.95)');
    glow.addColorStop(0.3, 'rgba(255,240,170,0.4)');
    glow.addColorStop(1, 'rgba(255,240,170,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 512, 256);
  } else if (kind === 'roof') {
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#3a2e5e');
    grad.addColorStop(0.45, '#8a4f7a');
    grad.addColorStop(0.72, '#e08a5e');
    grad.addColorStop(1, '#f7b878');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    const glow = g.createRadialGradient(440, 120, 8, 440, 120, 160);
    glow.addColorStop(0, 'rgba(255,214,150,0.9)');
    glow.addColorStop(0.3, 'rgba(255,170,110,0.4)');
    glow.addColorStop(1, 'rgba(255,170,110,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 512, 256);
  } else {
    // day：原黄昏落日
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#7a6f9e');
    grad.addColorStop(0.35, '#c97f8a');
    grad.addColorStop(0.62, '#f0975e');
    grad.addColorStop(0.82, '#ffb168');
    grad.addColorStop(1, '#ffd894');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    const glow = g.createRadialGradient(430, 55, 8, 430, 55, 170);
    glow.addColorStop(0, 'rgba(255,236,180,0.95)');
    glow.addColorStop(0.3, 'rgba(255,190,110,0.5)');
    glow.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 512, 256);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  skyCache[kind] = tex;
  return tex;
}

/* 光照/雾/天空按战场切换；夜战压暗、泳池提亮、屋顶暮色 */
const LIGHT_PRESETS = {
  day:   { hemiSky: 0xffc98a, hemiGround: 0x3e5a3a, hemiInt: 0.95, sunColor: 0xff9a4d, sunInt: 3.0, sunPos: [20, 7, 3], fog: 0xf0a868 },
  night: { hemiSky: 0x6a7ec8, hemiGround: 0x1a2820, hemiInt: 0.55, sunColor: 0xc8d6ff, sunInt: 1.1, sunPos: [16, 12, -4], fog: 0x0e1430 },
  pool:  { hemiSky: 0xcfe8ff, hemiGround: 0x4a7a4e, hemiInt: 1.05, sunColor: 0xfff2c8, sunInt: 2.7, sunPos: [18, 10, 2], fog: 0x9fd8f0 },
  roof:  { hemiSky: 0xffb37a, hemiGround: 0x4a4a55, hemiInt: 0.9, sunColor: 0xff8a4a, sunInt: 2.6, sunPos: [20, 6, 4], fog: 0xd88a5a },
};
function applyBattlefieldAtmosphere(bfKey) {
  const p = LIGHT_PRESETS[bfKey] || LIGHT_PRESETS.day;
  hemi.color.setHex(p.hemiSky);
  hemi.groundColor.setHex(p.hemiGround);
  hemi.intensity = p.hemiInt;
  sunLight.color.setHex(p.sunColor);
  sunLight.intensity = p.sunInt;
  sunLight.position.set(...p.sunPos);
  scene.fog.color.setHex(p.fog);
  scene.background = makeSkyTexture(bfKey);
}
scene.fog = new THREE.Fog(0xf0a868, 34, 85);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
const camLookBase = new THREE.Vector3(4.5, 0.9, 2.7);
const camLook = new THREE.Vector3();
const camDir = new THREE.Vector3(0.3, 0.52, 0.95).normalize();
const camBase = new THREE.Vector3();
/* 教程固定机位（用户指定，取自开发者模式相机XYZ）：教程期间镜头钉在这里 */
const TUTORIAL_CAM = new THREE.Vector3(6.81, 11.74, 12.76);
let tutorialCamOn = false;
/* 玩家可调视角：缩放 + 偏航/俯仰微调，双指或滚轮操作；默认机位对齐参考构图 */
const view = { zoom: 1, yaw: 0.16, pitch: 0.41 };
const VIEW_LIMITS = { zoomMin: 0.55, zoomMax: 1.9, yaw: Math.PI };
function applyView() {
  view.zoom = THREE.MathUtils.clamp(view.zoom, VIEW_LIMITS.zoomMin, VIEW_LIMITS.zoomMax);
  view.yaw = THREE.MathUtils.clamp(view.yaw, -VIEW_LIMITS.yaw, VIEW_LIMITS.yaw);
  // 俯仰不设限：用户要求上下随意转
}
function fitCamera() {
  applyView();
  const aspect = effW() / effH();
  const wide = aspect > 1.2;
  camLook.copy(camLookBase);
  if (wide) camLook.x = 7.2; // 横屏：视线右移，房子只露屋角、马路进画面
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const halfW = 6.0, halfH = wide ? 3.4 : 4.4;
  const dist = Math.max(halfW / Math.tan(hFov / 2), halfH / Math.tan(vFov / 2)) * 1.02 * view.zoom;
  // 方向随玩家微调旋转：先绕世界Y偏航，再绕世界X俯仰
  const dir = camDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), view.yaw);
  dir.applyAxisAngle(new THREE.Vector3(1, 0, 0), view.pitch).normalize();
  camBase.copy(dir).multiplyScalar(dist).add(camLook);
  camera.position.copy(camBase);
  camera.lookAt(camLook);
  // 教程期间镜头钉在用户指定的固定机位（视线仍看向草坪中心）
  if (tutorialCamOn) { camera.position.copy(TUTORIAL_CAM); camera.lookAt(camLook); }
  // 雾随镜头距离走，避免窄屏推远后整个场景被雾罩住
  scene.fog.near = dist + 6;
  scene.fog.far = dist + 58;
}
fitCamera();
function resetView() { view.zoom = 1; view.yaw = 0.16; view.pitch = 0.41; fitCamera(); }

/* 光照：落日在右侧马路上空，低角度暖光 + 向左长影子 */
const hemi = new THREE.HemisphereLight(0xffc98a, 0x3e5a3a, 0.95);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xff9a4d, 3.0);
sunLight.position.set(20, 7, 3);
sunLight.target.position.set(4.5, 0, 2.5);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -16; sunLight.shadow.camera.right = 18;
sunLight.shadow.camera.top = 14; sunLight.shadow.camera.bottom = -10;
sunLight.shadow.camera.near = 1; sunLight.shadow.camera.far = 70;
sunLight.shadow.bias = -0.0006;
scene.add(sunLight, sunLight.target);
const fill = new THREE.DirectionalLight(0x8a9bd0, 0.3);
fill.position.set(-8, 6, 10);
scene.add(fill);

/* ================= 静态世界（按战场构建，可重建） ================= */
let worldMesh = null;        // 当前静态世界合并网格
let waterOverlays = [];      // 泳池水面动画层
function clearWorld() {
  if (worldMesh) {
    scene.remove(worldMesh);
    worldMesh.geometry.dispose();
    worldMesh.material.dispose();
    worldMesh = null;
  }
  for (const m of waterOverlays) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  waterOverlays = [];
  staticGeos.length = 0;
}

function buildWorld(bfKey = 'day', graves = []) {
  clearWorld();
  const bf = BATTLEFIELDS[bfKey] || BATTLEFIELDS.day;
  const isRoof = bfKey === 'roof';
  const isPool = bfKey === 'pool';
  const isNight = bfKey === 'night';
  const waterRows = bf.waterRows || [];
  const isWater = (r) => waterRows.includes(r);

  // 战场地面：白天/夜晚=草地棋盘，泳池=陆地草格+水路深色底，屋顶=石板棋盘
  const tileColors = isRoof
    ? { light: 0x70747c, dark: 0x5c6068 }
    : isNight
      ? { light: 0x4a7a30, dark: 0x356024 }
      : { light: C.grassLight, dark: C.grassDark };
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const light = (r + c) % 2 === 0;
      if (isWater(r)) {
        // 水路：深水底色（动画水面在上方单独一层）
        staticBox(TILE, 0.12, TILE, c + 0.5, -0.06, r + 0.5, 0x1f6f9e);
      } else {
        staticBox(TILE, 0.12, TILE, c + 0.5, -0.06, r + 0.5, light ? tileColors.light : tileColors.dark);
      }
    }
  }
  // 泳池水面动画层（半透明，主循环里做波光）
  if (isPool) {
    for (const r of waterRows) {
      for (let c = 0; c < GRID_COLS; c++) {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(TILE * 0.98, 0.05, TILE * 0.98),
          new THREE.MeshLambertMaterial({ color: 0x6fd0f0, transparent: true, opacity: 0.55, depthWrite: false })
        );
        m.position.set(c + 0.5, 0.03, r + 0.5);
        scene.add(m);
        waterOverlays.push(m);
      }
    }
    // 泳池白边（水路上下沿）
    for (const r of waterRows) {
      staticBox(LAWN_W + 0.3, 0.1, 0.16, LAWN_W / 2, 0.02, r - 0.02, 0xe8ecef);
      staticBox(LAWN_W + 0.3, 0.1, 0.16, LAWN_W / 2, 0.02, r + 1.02, 0xe8ecef);
    }
    // 泳池扶梯（右侧水路尽头）
    for (const r of waterRows) {
      staticBox(0.08, 0.7, 0.08, LAWN_W + 0.15, 0.3, r + 0.3, 0xdfe6ea);
      staticBox(0.08, 0.7, 0.08, LAWN_W + 0.15, 0.3, r + 0.7, 0xdfe6ea);
      staticBox(0.08, 0.08, 0.5, LAWN_W + 0.15, 0.62, r + 0.5, 0xdfe6ea);
    }
    // 泳池漂浮圈点缀
    staticBox(0.5, 0.08, 0.5, 3.2, 0.1, waterRows[0] + 0.5, 0xff8a5e);
  }

  if (!isRoof) {
    // 草坪外围土沿（屋顶没有草坪）
    staticBox(LAWN_W + 1.6, 0.1, 0.7, LAWN_W / 2 - 0.3, -0.09, -0.55, C.soil);
    staticBox(LAWN_W + 1.6, 0.1, 0.7, LAWN_W / 2 - 0.3, -0.09, LAWN_D + 0.55, C.soil);
    staticBox(0.7, 0.1, LAWN_D, -0.55, -0.09, LAWN_D / 2, C.soil);

    // 白色尖桩栅栏（草坪后侧与前侧）
    const picket = (x, z, ry) => {
      staticBox(0.09, 0.62, 0.05, x, 0.31, z, C.fence, ry);
      staticBox(0.13, 0.1, 0.06, x, 0.62, z, C.fence, ry); // 尖头
    };
    for (let x = -0.4; x <= LAWN_W + 0.4; x += 0.34) {
      picket(x, -0.42, 0);
      if (x > 0.2) picket(x, LAWN_D + 0.42, 0);
    }
    staticBox(LAWN_W + 1, 0.07, 0.05, LAWN_W / 2, 0.42, -0.42, C.fence);
    staticBox(LAWN_W - 1, 0.07, 0.05, LAWN_W / 2 + 0.5, 0.42, LAWN_D + 0.42, C.fence);
    staticBox(LAWN_W + 1, 0.07, 0.05, LAWN_W / 2, 0.18, -0.42, C.fence);
    staticBox(LAWN_W - 1, 0.07, 0.05, LAWN_W / 2 + 0.5, 0.18, LAWN_D + 0.42, C.fence);
  }

  if (!isRoof) {
    // 左侧民居：红瓦白墙（往左收，少占画面）
    const hx = -4.2, hz = 2.5;
    staticBox(4.4, 2.6, LAWN_D + 1.2, hx, 1.3, hz, isNight ? 0x9a8f78 : C.wall);            // 墙体
    staticBox(4.5, 0.3, LAWN_D + 1.3, hx, 2.75, hz, C.wallShade);      // 檐口
    // 屋顶（错台红瓦 + 瓦楞横纹）
    for (let i = 0; i < 4; i++) {
      staticBox(4.8 - i * 0.5, 0.34, LAWN_D + 1.6 - i * 0.5, hx, 3.0 + i * 0.32, hz, i % 2 ? C.roofDark : C.roof);
    }
    for (let i = 0; i < 4; i++) {
      const w = 4.8 - i * 0.5, y = 3.0 + i * 0.32;
      for (let k = 0; k < 5; k++) {
        staticBox(w + 0.06, 0.1, 0.16, hx, y + 0.2, hz - (LAWN_D + 1.6 - i * 0.5) / 2 + 0.3 + k * ((LAWN_D + 1.6 - i * 0.5 - 0.6) / 4), k % 2 ? C.roofDark : 0xd05540);
      }
    }
    // 门（朝草坪）
    staticBox(0.12, 1.5, 0.9, hx + 2.22, 0.75, hz - 1.2, C.door);
    staticBox(0.14, 0.18, 0.95, hx + 2.22, 1.55, hz - 1.2, C.roofDark);
    // 窗户（夜晚亮灯）
    const win = (wy, wz) => {
      staticBox(0.1, 0.9, 0.9, hx + 2.22, wy, wz, isNight ? 0xffe9a8 : C.glass);
      staticBox(0.13, 0.98, 0.1, hx + 2.22, wy, wz - 0.45, C.fence);
      staticBox(0.13, 0.98, 0.1, hx + 2.22, wy, wz + 0.45, C.fence);
      staticBox(0.13, 0.1, 0.98, hx + 2.22, wy + 0.48, wz, C.fence);
      staticBox(0.13, 0.1, 0.98, hx + 2.22, wy - 0.48, wz, C.fence);
    };
    win(1.5, hz - 1.2 + 2.4);
    win(1.5, hz + 1.2);
    // 门廊
    staticBox(1.2, 0.16, LAWN_D + 0.6, hx + 2.7, 0.08, hz, C.porch);
    staticBox(0.14, 2.2, 0.14, hx + 3.2, 1.1, hz - 2.2, C.porch);
    staticBox(0.14, 2.2, 0.14, hx + 3.2, 1.1, hz + 2.2, C.porch);
    staticBox(0.7, 0.12, LAWN_D + 0.8, hx + 3.2, 2.3, hz, 0x9a6b40);

    // 右侧人行道 + 柏油路（加宽，落日方向）
    staticBox(1.4, 0.1, LAWN_D + 3, LAWN_W + 0.7, -0.08, LAWN_D / 2, C.sidewalk);
    staticBox(4.4, 0.1, LAWN_D + 3, LAWN_W + 3.6, -0.1, LAWN_D / 2, C.road);
    staticBox(0.16, 0.02, LAWN_D + 3, LAWN_W + 3.0, -0.04, LAWN_D / 2, C.roadLine); // 中线
    // 路缘石
    staticBox(0.14, 0.16, LAWN_D + 3, LAWN_W + 1.45, -0.02, LAWN_D / 2, 0xcfcfc8);

    // 路牌
    staticBox(0.08, 1.6, 0.08, LAWN_W + 2.2, 0.8, -0.9, C.pole);
    staticBox(1.1, 0.5, 0.06, LAWN_W + 2.2, 1.7, -0.9, C.sign);
    staticBox(1.14, 0.12, 0.07, LAWN_W + 2.2, 1.9, -0.9, 0x1b5e20);

    // 弯头路灯（人行道边两盏；夜晚灯头发光）
    const lamp = (z) => {
      const lx = LAWN_W + 1.35;
      staticBox(0.1, 2.6, 0.1, lx, 1.3, z, 0x4a4e54);
      staticBox(0.7, 0.08, 0.08, lx - 0.35, 2.62, z, 0x4a4e54);
      staticBox(0.3, 0.14, 0.2, lx - 0.7, 2.55, z, isNight ? 0xfff3c0 : 0xffe9a8);
    };
    lamp(-0.6); lamp(LAWN_D + 0.6);

    // 背景树篱（草坪上沿一排深绿灌木，右侧留缺口让落日天空透出来）
    let hx2 = -3.2;
    while (hx2 < LAWN_W + 1) {
      const w2 = 1.4 + Math.random() * 1.2, h2 = 0.8 + Math.random() * 0.5;
      staticBox(w2, h2, 1.5 + Math.random() * 0.6, hx2 + w2 / 2, h2 / 2, -1.7 + Math.random() * 0.5, Math.random() > 0.5 ? (isNight ? 0x24401f : 0x3a6b35) : (isNight ? 0x2c4d26 : 0x447a3c));
      hx2 += w2 + 0.15;
    }
    // 树篱后方树冠层（只在左半边，压低推远，右侧留给落日天空）
    let hx3 = -3.5;
    while (hx3 < LAWN_W - 4) {
      const w3 = 2 + Math.random() * 1.6, h3 = 0.9 + Math.random() * 0.6;
      staticBox(w3, h3, 1.8, hx3 + w3 / 2, h3 / 2 + 0.5, -5.4 + Math.random() * 0.8, Math.random() > 0.5 ? (isNight ? 0x2a4a26 : 0x4a8544) : (isNight ? 0x32582c : 0x549150));
      hx3 += w3 + 0.2;
    }

    // 背景树（树篱之间探出的高树）
    const tree = (x, z, s) => {
      staticBox(0.5 * s, 1.6 * s, 0.5 * s, x, 0.8 * s, z, C.trunk);
      staticBox(1.9 * s, 1.1 * s, 1.9 * s, x, 2.0 * s, z, isNight ? 0x2a4a26 : C.leaf1);
      staticBox(1.3 * s, 0.9 * s, 1.3 * s, x, 2.8 * s, z, isNight ? 0x32582c : C.leaf2);
    };
    tree(1.6, -7.0, 1.3); tree(8.6, -7.6, 1.4); tree(14.6, 3.2, 1.2);

    // 前景灌木（画面底部一排矮深绿灌木，放远放矮避免挡视线）
    let fx = -4;
    while (fx < LAWN_W + 6) {
      const fw = 1.2 + Math.random() * 1.4, fh = 0.28 + Math.random() * 0.3;
      staticBox(fw, fh, 1.0, fx + fw / 2, fh / 2, LAWN_D + 2.4 + Math.random() * 0.6, Math.random() > 0.5 ? (isNight ? 0x1f3d1d : 0x2f5e2c) : (isNight ? 0x24401f : 0x3a6b35));
      fx += fw + 0.2;
    }

    // 远处第二排房子剪影（放远放左，不挡右侧落日）
    staticBox(3.4, 2.2, 2.4, 1.5, 1.1, -7.5, isNight ? 0x3a3f56 : 0xd8c9a8);
    for (let i = 0; i < 3; i++) staticBox(3.6 - i * 0.4, 0.3, 2.6 - i * 0.4, 1.5, 2.35 + i * 0.28, -7.5, C.roofDark);
  }

  if (isRoof) {
    // 屋顶战场：远处城市天际线（高低楼群剪影）
    let bx = -6;
    while (bx < LAWN_W + 10) {
      const bw = 1.6 + Math.random() * 2.2, bh = 2.2 + Math.random() * 4.5;
      staticBox(bw, bh, 2.2, bx + bw / 2, bh / 2 - 2.5, -6.5 - Math.random() * 2.5, Math.random() > 0.5 ? 0x4a4258 : 0x5a5068);
      // 楼顶灯（夜晚感的小亮点）
      if (Math.random() < 0.5) staticBox(0.14, 0.14, 0.14, bx + bw / 2, bh - 2.4, -6.5 - Math.random() * 2.5, 0xffd77b);
      bx += bw + 0.4 + Math.random();
    }
    // 更近一排矮楼
    let cx2 = -5;
    while (cx2 < LAWN_W + 8) {
      const bw2 = 1.4 + Math.random() * 1.8, bh2 = 1.6 + Math.random() * 2.4;
      staticBox(bw2, bh2, 2.0, cx2 + bw2 / 2, bh2 / 2 - 2.5, -3.6 - Math.random() * 1.2, Math.random() > 0.5 ? 0x6a5a70 : 0x7a6878);
      cx2 += bw2 + 0.5 + Math.random();
    }
    // 屋顶围沿（女儿墙）
    staticBox(LAWN_W + 1.6, 0.42, 0.24, LAWN_W / 2 - 0.3, 0.15, -0.35, 0x8a8478);
    staticBox(LAWN_W + 1.6, 0.42, 0.24, LAWN_W / 2 - 0.3, 0.15, LAWN_D + 0.35, 0x8a8478);
    staticBox(0.24, 0.42, LAWN_D, -0.35, 0.15, LAWN_D / 2, 0x8a8478);
    // 烟囱 + 电视天线（屋顶装饰）
    staticBox(0.7, 1.1, 0.7, 1.6, 0.55, -1.2, 0x9a5a48);
    staticBox(0.84, 0.16, 0.84, 1.6, 1.16, -1.2, 0x7a463a);
    staticBox(0.06, 1.6, 0.06, 7.4, 0.8, -1.4, 0x555a60);
    staticBox(0.9, 0.06, 0.06, 7.4, 1.5, -1.4, 0x555a60);
    staticBox(0.7, 0.06, 0.06, 7.4, 1.2, -1.4, 0x555a60);
    // 天窗（斜面用扁盒近似）
    staticBox(1.1, 0.14, 0.9, 5.6, 0.07, LAWN_D + 0.9, 0x3e5a6e);
  }

  // 夜晚墓碑（灰色石碑，占格且会钻出僵尸）
  if (isNight) {
    for (const g of graves) {
      const gx = g.col + 0.5, gz = g.row + 0.5;
      staticBox(0.5, 0.62, 0.18, gx, 0.28, gz, 0x8a8f96);
      staticBox(0.34, 0.2, 0.2, gx, 0.66, gz, 0x8a8f96);          // 圆顶
      staticBox(0.52, 0.1, 0.22, gx, 0.05, gz, 0x6a6f76);          // 底座
      staticBox(0.2, 0.06, 0.06, gx, 0.4, gz + 0.1, 0x6a6f76);     // 碑文横线
      staticBox(0.14, 0.06, 0.06, gx, 0.28, gz + 0.1, 0x6a6f76);
    }
  }

  // 夜晚：立体月亮 + 高空星星（配合天空画布）
  if (isNight) {
    staticBox(1.6, 1.6, 0.2, 13, 14, -12, 0xf2f6ff);
    for (let i = 0; i < 26; i++) {
      staticBox(0.12, 0.12, 0.12, -6 + Math.random() * 26, 10 + Math.random() * 8, -14 - Math.random() * 6, 0xeef2ff);
    }
  }

  // 大地面（草坪外围的草地；屋顶换成楼下街道）
  staticBox(90, 0.08, 90, LAWN_W / 2, isRoof ? -3.2 : -0.16, LAWN_D / 2, isRoof ? 0x3a3d44 : (isNight ? 0x2c4a22 : 0x557f38));
  if (!isRoof) {
    // 草丛簇 + 小花点缀（草坪边缘和外围）
    for (let i = 0; i < 90; i++) {
      const gx = -3 + Math.random() * (LAWN_W + 8);
      const gz = Math.random() < 0.5 ? -1.4 - Math.random() * 3 : LAWN_D + 0.8 + Math.random() * 3;
      staticBox(0.14, 0.22 + Math.random() * 0.18, 0.14, gx, 0.12, gz, isNight ? 0x2c4a22 : 0x4e7d33);
      if (Math.random() < 0.3) staticBox(0.1, 0.1, 0.1, gx + 0.15, 0.28, gz + 0.1, Math.random() < 0.5 ? 0xffd54f : 0xfff3e0);
    }
  }

  const merged = BufferGeometryUtils.mergeGeometries(staticGeos, false);
  const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  worldMesh = mesh;
  applyBattlefieldAtmosphere(bfKey);
}
buildWorld('day');

/* 飘落树叶（氛围粒子） */
const leaves = [];
{
  const leafGeo = new THREE.BoxGeometry(0.07, 0.02, 0.1);
  const leafMat = new THREE.MeshBasicMaterial({ color: 0xc07840 });
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(leafGeo, leafMat);
    m.position.set(-2 + Math.random() * 16, 2 + Math.random() * 6, -2 + Math.random() * 10);
    m.userData = { vy: 0.25 + Math.random() * 0.3, ph: Math.random() * 6, spin: 0.5 + Math.random() };
    scene.add(m);
    leaves.push(m);
  }
}

/* 草坪高亮框（种植预览） */
const hoverTile = new THREE.Mesh(
  new THREE.BoxGeometry(1.02, 0.14, 1.02),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
);
hoverTile.position.y = 0.02;
hoverTile.visible = false;
scene.add(hoverTile);

/* 范围类植物攻击范围预览：选中卡片后悬停格子时显示真实攻击范围（橙红半透明） */
const RANGE_PREVIEW = {
  fireflower: 'laneAhead',  // 火球覆盖整行前方（弹道可达 GRID_COLS+1.5）
  jalapeno: 'laneFull',     // 引燃整行
  gloomshroom: 'lanes3',    // 本行+上下各一行
  starfruit: 'lanes3',
  melonpult: 'splash3',     // 命中点周围1格
  cherrybomb: 'splash3',
  squash: 'cell',           // 砸中点本身
  potatomine: 'cell',
};
const rangePreview = new THREE.Group();
{
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0xff3b17, transparent: true, opacity: 0.5, depthWrite: false })
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.03;
  rangePreview.add(plane);
  rangePreview.userData.plane = plane;
  rangePreview.visible = false;
  scene.add(rangePreview);
}
function updateRangePreview(hit) {
  const kind = (!shovelMode && selectedCard) ? RANGE_PREVIEW[selectedCard] : null;
  if (!kind || !hit) { rangePreview.visible = false; return; }
  const plane = rangePreview.userData.plane;
  const { row, col } = hit;
  let w = 1, d = 1, cx = col + 0.5, cz = row + 0.5;
  if (kind === 'laneAhead') {
    const startX = col + 0.5, endX = GRID_COLS + 1.5;
    w = endX - startX; cx = (startX + endX) / 2;
  } else if (kind === 'laneFull') {
    w = GRID_COLS; cx = GRID_COLS / 2;
  } else if (kind === 'lanes3') {
    const r0 = Math.max(0, row - 1), r1 = Math.min(GRID_ROWS - 1, row + 1);
    d = r1 - r0 + 1; cz = (r0 + r1) / 2 + 0.5; w = GRID_COLS; cx = GRID_COLS / 2;
  } else if (kind === 'splash3') {
    w = 3; d = 3;
  } /* cell：默认 1×1 */
  plane.scale.set(w, d, 1);
  plane.position.x = cx;
  plane.position.z = cz;
  rangePreview.visible = true;
}

/* 教程目标格不再叠加第二套 3D 高亮；由屏幕遮罩挖空，露出草坪原有格子效果。 */

/* ================= 角色模型工厂（2号窗：12角色重制版） =================
 * 植物：peashooter/sunflower/snowpea/wallnut/cherrybomb/potatomine/chomper
 * 僵尸：normal(zombie)/cone(conehead)/bucket(buckethead)/newspaper/flag(flagzombie)
 * 纯 BoxGeometry + MeshLambertMaterial；命名部件挂在 userData.parts，
 * 自带 resetPose()（对象池复用）与 dispose()（彻底销毁）。
 * 双发射手/橄榄球/巨人保留原版模型（见下方两个工厂）。 */
function buildVoxelModel(type) {
  const T = THREE;

  const aliases = {
    pea: 'peashooter', peashooter: 'peashooter',
    sunflower: 'sunflower',
    snowpea: 'snowpea', icepea: 'snowpea',
    wallnut: 'wallnut', nut: 'wallnut',
    cherry: 'cherrybomb', cherrybomb: 'cherrybomb',
    potato: 'potatomine', potatomine: 'potatomine',
    chomper: 'chomper',
    sunshroom: 'sunshroom', sunShroom: 'sunshroom',
    lilypad: 'lilypad', lily: 'lilypad',
    flowerpot: 'flowerpot', pot: 'flowerpot',
    zombie: 'zombie', normal: 'zombie', normalzombie: 'zombie',
    cone: 'conehead', conehead: 'conehead',
    bucket: 'buckethead', buckethead: 'buckethead',
    newspaper: 'newspaper',
    flag: 'flagzombie', flagzombie: 'flagzombie',
  };

  const key = String(type || '').toLowerCase().replace(/[\s_-]/g, '');
  const kind = aliases[key];
  if (!kind) throw new Error(`不支持的模型类型：${type}`);

  const root = new T.Group();
  root.name = `Voxel_${kind}`;

  const parts = Object.create(null);
  const ownedMaterials = new Set();
  const ownedGeometries = new Set();

  const C = {
    soil: 0x765033, soilTop: 0x9a7043,
    leaf: 0x438d37, leafLight: 0x83c94c, leafDark: 0x28612c, stem: 0x47863b,
    pea: 0x62b83e, peaLight: 0x9be65c, peaDark: 0x347332,
    sunPetal: 0xffc52d, sunPetalLight: 0xffe56a, sunPetalDark: 0xe98b1c, sunCenter: 0x70401f, sunFace: 0xeeb76c,
    ice: 0x61cce7, iceLight: 0xc7f5ff, iceDark: 0x2589a5,
    nut: 0x98602f, nutLight: 0xc68a4c, nutDark: 0x633b20, nutCrack: 0x38251d,
    cherry: 0xd82f43, cherryLight: 0xff7880, cherryDark: 0x8d1c2b,
    potato: 0xc89b58, potatoLight: 0xe5c27d, potatoDark: 0x81562f,
    chomper: 0x5ca847, chomperLight: 0x8dce62, chomperDark: 0x2c6b34, mouth: 0x471e25, tooth: 0xffefd1,
    skin: 0x8d9d7a, skinLight: 0xb3bf91, skinDark: 0x596b4d, eye: 0xf4e9cf, pupil: 0x261d19,
    shirt: 0x718a83, shirtLight: 0xa4b8a5, shirtDark: 0x405b55, pants: 0x485a77, pantsDark: 0x2d3d58, shoe: 0x382e29,
    cone: 0xe97828, coneLight: 0xffad50, coneDark: 0xb74d1d,
    bucket: 0x929da4, bucketLight: 0xcbd2d4, bucketDark: 0x56636b,
    paper: 0xe9e2c9, paperLine: 0x655e50,
    flag: 0xd83d36, flagLight: 0xff8060,
  };

  function material(color, options = {}) {
    const m = new T.MeshLambertMaterial({
      color,
      transparent: !!options.transparent,
      opacity: options.opacity === undefined ? 1 : options.opacity,
      depthWrite: options.depthWrite === undefined ? true : options.depthWrite,
    });
    ownedMaterials.add(m);
    return m;
  }

  function group(parent, name, x = 0, y = 0, z = 0) {
    const g = new T.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  function box(parent, name, w, h, d, x, y, z, color, options = {}) {
    const geometry = new T.BoxGeometry(w, h, d);
    ownedGeometries.add(geometry);
    const mesh = new T.Mesh(geometry, material(color, options));
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function addPart(name, object) {
    parts[name] = object;
    root.userData[name] = object;
    return object;
  }

  function basePlant() {
    box(root, 'soil_base', 0.78, 0.12, 0.68, 0, 0.06, 0, C.soil);
    box(root, 'soil_surface', 0.7, 0.045, 0.6, 0, 0.14, 0, C.soilTop);
  }

  function stem() {
    return addPart('stem', box(root, 'stem', 0.15, 0.55, 0.15, 0, 0.48, 0, C.stem));
  }

  function leaf(name, x, y, z, angle, color = C.leaf) {
    const g = group(root, name, x, y, z);
    g.rotation.z = angle;
    box(g, 'leaf_main', 0.28, 0.075, 0.19, 0, 0, 0, color);
    box(g, 'leaf_tip', 0.13, 0.045, 0.12, 0.14, 0.02, 0, C.leafLight);
    box(g, 'leaf_vein', 0.2, 0.025, 0.035, 0, 0.045, 0.015, C.leafDark);
    return g;
  }

  /* 阶梯式方块堆叠构造球形轮廓，仍然只用 BoxGeometry */
  function voxelBall(parent, name, cx, cy, cz, radius, color, layers = 5) {
    const g = group(parent, name, cx, cy, cz);
    const step = (radius * 2) / layers;
    for (let iy = 0; iy < layers; iy++) {
      const ny = -1 + (iy + 0.5) * 2 / layers;
      const widthFactor = Math.sqrt(Math.max(0, 1 - ny * ny));
      const count = Math.max(1, Math.round(layers * widthFactor));
      for (let ix = 0; ix < count; ix++) {
        const nx = count === 1 ? 0 : -1 + (ix + 0.5) * 2 / count;
        box(g, `${name}_voxel_${iy}_${ix}`, step * 1.04, step * 1.04, step * 1.04, nx * radius * widthFactor, ny * radius, 0, color);
      }
    }
    return g;
  }

  /* ------------------------------------------------------------
   * 植物 1：豌豆射手
   * ------------------------------------------------------------ */
  function peashooter() {
    basePlant();
    stem();
    leaf('leaf_L', -0.24, 0.38, 0, -0.5);
    leaf('leaf_R', 0.24, 0.38, 0, 0.5);

    const head = group(root, 'head', 0, 1.15, 0);
    voxelBall(head, 'round_head', 0, 0, 0, 0.3, C.pea, 5);
    box(head, 'muzzle_base', 0.34, 0.3, 0.25, 0, -0.02, 0.24, C.peaDark);
    box(head, 'pea_barrel', 0.23, 0.23, 0.34, 0, -0.02, 0.48, C.peaLight);
    box(head, 'barrel_inner', 0.13, 0.13, 0.025, 0, -0.02, 0.665, 0x24582b);
    box(head, 'eye_L', 0.085, 0.12, 0.045, -0.14, 0.12, 0.24, C.eye);
    box(head, 'eye_R', 0.085, 0.12, 0.045, 0.14, 0.12, 0.24, C.eye);
    box(head, 'pupil_L', 0.04, 0.07, 0.025, -0.13, 0.11, 0.275, C.pupil);
    box(head, 'pupil_R', 0.04, 0.07, 0.025, 0.15, 0.11, 0.275, C.pupil);

    const buds = group(root, 'buds', 0, 1.53, -0.12);
    box(buds, 'bud_center', 0.14, 0.19, 0.14, 0, 0, 0, C.leafLight);
    box(buds, 'bud_left', 0.11, 0.12, 0.11, -0.1, -0.06, 0, C.leaf);
    box(buds, 'bud_right', 0.11, 0.12, 0.11, 0.1, -0.06, 0, C.leaf);

    addPart('head', head);
    addPart('buds', buds);
  }

  /* ------------------------------------------------------------
   * 植物 2：向日葵
   * ------------------------------------------------------------ */
  function sunflower() {
    basePlant();
    stem();
    leaf('leaf_L', -0.27, 0.39, 0, -0.55);
    leaf('leaf_R', 0.27, 0.39, 0, 0.55);

    const petals = group(root, 'petals', 0, 1.36, 0);
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * 2 * i / 10;
      const p = box(petals, `outer_petal_${i}`, 0.18, 0.31, 0.12, Math.sin(a) * 0.36, Math.cos(a) * 0.36, 0, i % 2 ? C.sunPetal : C.sunPetalLight);
      p.rotation.z = -a;
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * 2 * i / 10 + Math.PI / 10;
      const p = box(petals, `inner_petal_${i}`, 0.14, 0.23, 0.13, Math.sin(a) * 0.25, Math.cos(a) * 0.25, 0.07, C.sunPetalDark);
      p.rotation.z = -a;
    }

    const face = group(root, 'face', 0, 1.36, 0.14);
    box(face, 'face_disk', 0.54, 0.54, 0.18, 0, 0, 0, C.sunCenter);
    box(face, 'face_front', 0.43, 0.43, 0.06, 0, 0, 0.12, C.sunFace);
    box(face, 'eye_L', 0.065, 0.09, 0.035, -0.11, 0.06, 0.17, 0x38251b);
    box(face, 'eye_R', 0.065, 0.09, 0.035, 0.11, 0.06, 0.17, 0x38251b);
    box(face, 'smile', 0.17, 0.04, 0.035, 0, -0.1, 0.18, 0x63331e);
    box(face, 'cheek_L', 0.07, 0.05, 0.025, -0.17, -0.03, 0.17, 0xe88c48);
    box(face, 'cheek_R', 0.07, 0.05, 0.025, 0.17, -0.03, 0.17, 0xe88c48);

    addPart('petals', petals);
    addPart('face', face);
  }

  /* ------------------------------------------------------------
   * 植物 3：寒冰射手
   * ------------------------------------------------------------ */
  function snowpea() {
    basePlant();
    stem();
    leaf('leaf_L', -0.25, 0.38, 0, -0.5, C.iceDark);
    leaf('leaf_R', 0.25, 0.38, 0, 0.5, C.ice);

    const crystals = group(root, 'crystals', 0, 1.61, -0.08);
    box(crystals, 'crystal_center', 0.15, 0.29, 0.15, 0, 0, 0, C.iceLight);
    box(crystals, 'crystal_left', 0.13, 0.21, 0.13, -0.16, -0.04, 0, C.ice);
    box(crystals, 'crystal_right', 0.13, 0.21, 0.13, 0.16, -0.04, 0, C.iceDark);
    box(crystals, 'crystal_tip', 0.1, 0.16, 0.1, 0, 0.22, 0, C.iceLight);

    const head = group(root, 'head', 0, 1.15, 0);
    voxelBall(head, 'ice_head', 0, 0, 0, 0.3, C.ice, 5);
    box(head, 'frost_shell', 0.43, 0.43, 0.12, 0, 0, 0.25, C.iceLight, { transparent: true, opacity: 0.48, depthWrite: false });
    box(head, 'barrel_base', 0.31, 0.28, 0.3, 0, -0.02, 0.27, C.iceDark);
    box(head, 'ice_barrel', 0.22, 0.22, 0.32, 0, -0.02, 0.5, C.iceLight);
    box(head, 'barrel_inner', 0.12, 0.12, 0.025, 0, -0.02, 0.67, 0x216b83);
    box(head, 'eye_L', 0.08, 0.11, 0.045, -0.14, 0.13, 0.23, 0xffffff);
    box(head, 'eye_R', 0.08, 0.11, 0.045, 0.14, 0.13, 0.23, 0xffffff);
    box(head, 'pupil_L', 0.04, 0.06, 0.025, -0.13, 0.12, 0.265, 0x17647d);
    box(head, 'pupil_R', 0.04, 0.06, 0.025, 0.15, 0.12, 0.265, 0x17647d);

    addPart('head', head);
    addPart('crystals', crystals);
  }

  /* ------------------------------------------------------------
   * 植物 4：坚果墙（血量三档裂纹：完好→裂纹→快碎）
   * ------------------------------------------------------------ */
  function wallnut() {
    basePlant();

    const head = group(root, 'head', 0, 0.98, 0);
    box(head, 'nut_core', 0.64, 0.91, 0.47, 0, 0, 0, C.nut);
    box(head, 'nut_top', 0.48, 0.13, 0.42, 0, 0.42, 0, C.nutLight);
    box(head, 'nut_bottom', 0.48, 0.13, 0.42, 0, -0.42, 0, C.nutDark);
    for (let i = 0; i < 6; i++) {
      const y = -0.32 + i * 0.13;
      box(head, `wood_grain_${i}`, 0.43 - Math.abs(i - 2.5) * 0.025, 0.025, 0.025, 0, y, 0.245, i % 2 ? C.nutDark : C.nutLight);
    }
    box(head, 'eye_L', 0.09, 0.12, 0.045, -0.14, 0.13, 0.25, C.eye);
    box(head, 'eye_R', 0.09, 0.12, 0.045, 0.14, 0.13, 0.25, C.eye);
    box(head, 'pupil_L', 0.04, 0.065, 0.025, -0.13, 0.12, 0.285, C.pupil);
    box(head, 'pupil_R', 0.04, 0.065, 0.025, 0.15, 0.12, 0.285, C.pupil);
    box(head, 'mouth', 0.13, 0.04, 0.03, 0, -0.1, 0.27, 0x51301e);

    const cracks = group(head, 'cracks', 0, 0, 0.27);
    const damage1 = group(cracks, 'damage_1');
    box(damage1, 'crack_a', 0.035, 0.22, 0.025, -0.13, -0.22, 0, C.nutCrack);
    box(damage1, 'crack_b', 0.13, 0.035, 0.025, -0.07, -0.12, 0, C.nutCrack);
    const damage2 = group(cracks, 'damage_2');
    box(damage2, 'crack_a', 0.035, 0.34, 0.03, 0.13, -0.15, 0, C.nutCrack);
    box(damage2, 'crack_b', 0.2, 0.035, 0.03, 0.02, -0.25, 0, C.nutCrack);
    box(damage2, 'crack_c', 0.035, 0.18, 0.03, -0.08, 0.17, 0, C.nutCrack);
    const damage3 = group(cracks, 'damage_3');
    box(damage3, 'crack_a', 0.05, 0.46, 0.035, 0, -0.05, 0, C.nutCrack);
    box(damage3, 'crack_b', 0.27, 0.045, 0.035, 0, -0.25, 0, C.nutCrack);
    box(damage3, 'crack_c', 0.18, 0.04, 0.035, -0.1, 0.18, 0, C.nutCrack);
    damage1.visible = damage2.visible = damage3.visible = false;

    addPart('head', head);
    addPart('cracks', cracks);

    root.userData.setDamageStage = (stage) => {
      const level = Math.max(0, Math.min(3, Math.floor(stage)));
      damage1.visible = level === 1;
      damage2.visible = level === 2;
      damage3.visible = level === 3;
    };
  }

  /* ------------------------------------------------------------
   * 植物 5：樱桃炸弹
   * ------------------------------------------------------------ */
  function cherrybomb() {
    basePlant();

    const stems = group(root, 'stems', 0, 1.0, 0);
    box(stems, 'stem_L', 0.09, 0.27, 0.09, -0.18, 0.3, 0, C.leafDark);
    box(stems, 'stem_R', 0.09, 0.27, 0.09, 0.18, 0.3, 0, C.leafDark);
    box(stems, 'leaf_L', 0.22, 0.09, 0.15, -0.28, 0.4, 0, C.leaf);
    box(stems, 'leaf_R', 0.22, 0.09, 0.15, 0.28, 0.4, 0, C.leafLight);

    const cherries = group(root, 'cherries', 0, 1.0, 0);
    for (const s of [-1, 1]) {
      const cherry = group(cherries, s < 0 ? 'cherry_L' : 'cherry_R', s * 0.2, 0, 0);
      voxelBall(cherry, 'round_cherry', 0, 0, 0, 0.22, C.cherry, 4);
      box(cherry, 'shine', 0.12, 0.08, 0.04, -0.08, 0.1, 0.19, C.cherryLight);
      box(cherry, 'eye_L', 0.055, 0.075, 0.03, -0.08, 0.03, 0.2, 0x261a1b);
      box(cherry, 'eye_R', 0.055, 0.075, 0.03, 0.08, 0.03, 0.2, 0x261a1b);
      box(cherry, 'mouth', 0.09, 0.035, 0.025, 0, -0.08, 0.21, 0x58151f);
    }

    addPart('cherries', cherries);
    addPart('stems', stems);
  }

  /* ------------------------------------------------------------
   * 植物 6：土豆地雷
   * ------------------------------------------------------------ */
  function potatomine() {
    basePlant();

    const body = group(root, 'body', 0, 0.52, 0);
    box(body, 'potato_core', 0.62, 0.46, 0.52, 0, 0, 0, C.potato);
    box(body, 'potato_top', 0.4, 0.12, 0.38, 0, 0.2, 0, C.potatoLight);
    box(body, 'potato_side_L', 0.1, 0.25, 0.32, -0.29, 0, 0, C.potatoDark);
    box(body, 'potato_side_R', 0.1, 0.25, 0.32, 0.29, 0, 0, C.potatoDark);
    box(body, 'eye_L', 0.07, 0.09, 0.04, -0.13, 0.07, 0.27, 0x30231b);
    box(body, 'eye_R', 0.07, 0.09, 0.04, 0.13, 0.07, 0.27, 0x30231b);
    box(body, 'mouth', 0.11, 0.04, 0.03, 0, -0.1, 0.28, 0x59341d);

    const spikes = group(root, 'spikes', 0, 0.82, 0);
    box(spikes, 'spike_center', 0.12, 0.22, 0.12, 0, 0.16, 0, C.potatoDark);
    box(spikes, 'spike_L', 0.1, 0.17, 0.1, -0.2, 0.13, 0, C.potatoLight);
    box(spikes, 'spike_R', 0.1, 0.17, 0.1, 0.2, 0.13, 0, C.potatoLight);

    addPart('body', body);
    addPart('spikes', spikes);

    root.userData.setActivated = (active) => {
      spikes.visible = !active;
      body.scale.setScalar(active ? 1.12 : 1);
    };
  }

  /* ------------------------------------------------------------
   * 植物 7：大嘴花
   * ------------------------------------------------------------ */
  function chomper() {
    basePlant();
    stem();
    leaf('leaf_L', -0.29, 0.39, 0, -0.55);
    leaf('leaf_R', 0.29, 0.39, 0, 0.55);

    const head = group(root, 'head', 0, 1.17, 0);
    box(head, 'head_back', 0.58, 0.55, 0.45, 0, 0.08, -0.1, C.chomper);
    box(head, 'head_top', 0.45, 0.18, 0.4, 0, 0.35, 0, C.chomperLight);

    const mouth = group(head, 'mouth', 0, -0.12, 0.25);
    box(mouth, 'mouth_inside', 0.45, 0.3, 0.12, 0, 0, 0, C.mouth);

    const upperJaw = group(mouth, 'upperJaw', 0, 0.12, 0);
    box(upperJaw, 'upper_jaw', 0.49, 0.16, 0.18, 0, 0.04, 0, C.chomperLight);
    for (let i = 0; i < 4; i++) {
      box(upperJaw, `upper_tooth_${i}`, 0.07, 0.12, 0.1, -0.17 + i * 0.115, -0.06, 0.06, C.tooth);
    }

    const lowerJaw = group(mouth, 'lowerJaw', 0, -0.12, 0);
    box(lowerJaw, 'lower_jaw', 0.49, 0.16, 0.18, 0, -0.04, 0, C.chomperDark);
    for (let i = 0; i < 4; i++) {
      box(lowerJaw, `lower_tooth_${i}`, 0.07, 0.12, 0.1, -0.17 + i * 0.115, 0.06, 0.06, C.tooth);
    }

    const eyes = group(head, 'eyes', 0, 0.19, 0.23);
    box(eyes, 'eye_L', 0.1, 0.13, 0.05, -0.13, 0.07, 0, C.eye);
    box(eyes, 'eye_R', 0.1, 0.13, 0.05, 0.13, 0.07, 0, C.eye);
    box(eyes, 'pupil_L', 0.045, 0.07, 0.025, -0.12, 0.07, 0.04, C.pupil);
    box(eyes, 'pupil_R', 0.045, 0.07, 0.025, 0.14, 0.07, 0.04, C.pupil);

    addPart('head', head);
    addPart('mouth', mouth);
    addPart('jaw', lowerJaw);
    addPart('upperJaw', upperJaw);
    addPart('lowerJaw', lowerJaw);
    addPart('eyes', eyes);

    root.userData.setMouthOpen = (amount) => {
      const v = Math.max(0, Math.min(1, Number(amount) || 0));
      upperJaw.rotation.x = -v * 0.45;
      lowerJaw.rotation.x = v * 0.65;
    };
  }

  /* ------------------------------------------------------------
   * 僵尸通用骨架：独立头部和肢体节点
   * ------------------------------------------------------------ */
  function zombieBase() {
    const body = group(root, 'body');
    box(body, 'torso', 0.54, 0.64, 0.32, 0, 1.03, 0, C.shirt);
    box(body, 'collar', 0.28, 0.1, 0.35, 0, 1.37, 0, C.shirtLight);
    box(body, 'shirt_tear_L', 0.12, 0.16, 0.035, -0.19, 0.81, 0.18, C.shirtDark);
    box(body, 'shirt_tear_R', 0.1, 0.12, 0.035, 0.19, 0.91, 0.18, C.shirtDark);

    const legs = group(root, 'legs');
    for (const s of [-1, 1]) {
      const leg = group(legs, s < 0 ? 'leg_L' : 'leg_R', s * 0.15, 0.55, 0);
      box(leg, 'pants', 0.2, 0.53, 0.23, 0, -0.1, 0, C.pants);
      box(leg, 'shoe', 0.24, 0.12, 0.34, 0, -0.38, 0.055, C.shoe);
    }

    const arms = group(root, 'arms');
    for (const s of [-1, 1]) {
      const arm = group(arms, s < 0 ? 'arm_L' : 'arm_R', s * 0.34, 1.22, 0.02);
      arm.rotation.z = s * -0.25;
      box(arm, 'sleeve', 0.2, 0.31, 0.24, 0, -0.12, 0, C.shirtDark);
      box(arm, 'forearm', 0.14, 0.34, 0.15, 0, -0.39, 0.1, C.skin);
      box(arm, 'palm', 0.22, 0.15, 0.12, 0, -0.58, 0.17, C.skinLight);
      for (let i = 0; i < 4; i++) {
        box(arm, `finger_${i}`, 0.045, 0.16, 0.055, -0.075 + i * 0.05, -0.7, 0.21, C.skinLight);
      }
      box(arm, 'thumb', 0.055, 0.1, 0.065, s * 0.13, -0.59, 0.22, C.skin);
    }

    const head = group(root, 'head', 0, 1.58, 0);
    box(head, 'skull', 0.57, 0.59, 0.48, 0, 0, 0, C.skin);
    box(head, 'jaw', 0.42, 0.18, 0.43, 0, -0.25, 0.035, C.skinLight);
    box(head, 'brow_L', 0.24, 0.09, 0.12, -0.14, 0.13, 0.25, C.skinDark);
    box(head, 'brow_R', 0.24, 0.09, 0.12, 0.14, 0.13, 0.25, C.skinDark);
    box(head, 'eye_L', 0.105, 0.13, 0.045, -0.13, 0.025, 0.25, C.eye);
    box(head, 'eye_R', 0.105, 0.13, 0.045, 0.13, 0.025, 0.25, C.eye);
    box(head, 'pupil_L', 0.045, 0.07, 0.025, -0.118, 0.015, 0.285, C.pupil);
    box(head, 'pupil_R', 0.045, 0.07, 0.025, 0.142, 0.015, 0.285, C.pupil);
    box(head, 'nose', 0.1, 0.14, 0.12, 0, -0.08, 0.28, C.skinDark);
    box(head, 'mouth', 0.24, 0.045, 0.035, 0, -0.23, 0.26, 0x3b2924);
    box(head, 'tooth', 0.065, 0.07, 0.04, 0.065, -0.2, 0.285, 0xf1e7cf);

    addPart('body', body);
    addPart('torso', body);
    addPart('head', head);
    addPart('arms', arms);
    addPart('legs', legs);

    return { body, head, arms, legs };
  }

  /* ------------------------------------------------------------
   * 僵尸 1-5：普通、路障、铁桶、读报、旗帜
   * ------------------------------------------------------------ */
  function zombieVariant(variant) {
    const base = zombieBase();

    if (variant === 'conehead') {
      const helmet = group(base.head, 'helmet', 0, 0.34, 0);
      box(helmet, 'cone_base', 0.58, 0.13, 0.53, 0, 0, 0, C.coneDark);
      box(helmet, 'cone_body', 0.39, 0.4, 0.39, 0, 0.22, 0, C.cone);
      box(helmet, 'cone_tip', 0.17, 0.16, 0.17, 0, 0.48, 0, C.coneLight);
      box(helmet, 'cone_band', 0.4, 0.07, 0.4, 0, 0.15, 0.005, C.coneLight);
      addPart('helmet', helmet);
      addPart('cone', helmet);
    }

    if (variant === 'buckethead') {
      const helmet = group(base.head, 'helmet', 0, 0.34, 0);
      box(helmet, 'bucket_body', 0.62, 0.43, 0.55, 0, 0.16, 0, C.bucket);
      box(helmet, 'bucket_rim', 0.69, 0.09, 0.6, 0, -0.08, 0, C.bucketDark);
      box(helmet, 'bucket_top', 0.54, 0.08, 0.48, 0, 0.39, 0, C.bucketLight);
      box(helmet, 'handle_L', 0.07, 0.2, 0.07, -0.32, 0.15, 0, C.bucketDark);
      box(helmet, 'handle_R', 0.07, 0.2, 0.07, 0.32, 0.15, 0, C.bucketDark);
      addPart('helmet', helmet);
      addPart('bucket', helmet);
    }

    if (variant === 'newspaper') {
      const paper = group(root, 'paper', 0, 1.22, 0.4);
      box(paper, 'paper_front', 0.56, 0.42, 0.045, 0, 0, 0, C.paper);
      box(paper, 'paper_back', 0.56, 0.42, 0.035, 0, 0, -0.04, 0xc6bea8);
      for (let i = 0; i < 5; i++) {
        box(paper, `print_line_${i}`, 0.4 - (i % 2) * 0.06, 0.025, 0.018, 0, 0.13 - i * 0.065, 0.035, C.paperLine);
      }
      box(paper, 'fold', 0.1, 0.1, 0.03, 0.22, 0.16, 0.045, 0xb6ad98);

      const paperArms = group(root, 'paperArms', 0, 1.03, 0.35);
      box(paperArms, 'arm_L', 0.13, 0.3, 0.14, -0.27, 0, 0, C.skin);
      box(paperArms, 'arm_R', 0.13, 0.3, 0.14, 0.27, 0, 0, C.skin);
      box(paperArms, 'hand_L', 0.17, 0.12, 0.13, -0.27, 0.14, 0.05, C.skinLight);
      box(paperArms, 'hand_R', 0.17, 0.12, 0.13, 0.27, 0.14, 0.05, C.skinLight);

      addPart('paper', paper);
      addPart('newspaper', paper);
      addPart('paperArms', paperArms);
    }

    if (variant === 'flagzombie') {
      const pole = group(root, 'flagpole', -0.48, 1.55, -0.02);
      box(pole, 'pole', 0.07, 1.45, 0.07, 0, 0, 0, 0x75502d);
      box(pole, 'pole_tip', 0.12, 0.12, 0.12, 0, 0.76, 0, 0xd4b66a);

      const flag = group(pole, 'flag', 0.2, 0.48, 0);
      box(flag, 'flag_cloth', 0.48, 0.32, 0.055, 0.2, 0, 0, C.flag);
      box(flag, 'flag_highlight', 0.34, 0.045, 0.025, 0.19, 0.09, 0.04, C.flagLight);
      box(flag, 'flag_emblem', 0.12, 0.13, 0.025, 0.2, -0.015, 0.045, 0xffd77b);

      addPart('flagpole', pole);
      addPart('flag', flag);

      root.userData.setFlagRotation = (angle) => {
        flag.rotation.z = Number(angle) || 0;
      };
    }
  }

  /* ------------------------------------------------------------
   * 战场专属植物：阳光菇 / 睡莲 / 花盆
   * ------------------------------------------------------------ */
  function sunshroom() {
    basePlant();
    // 矮胖菌柄
    box(root, 'shroom_stem', 0.2, 0.42, 0.2, 0, 0.36, 0, 0xd8cbb4);
    // 菌盖（分层圆顶，蓝紫色带荧光斑点）
    const cap = group(root, 'cap', 0, 0.72, 0);
    box(cap, 'cap_wide', 0.62, 0.2, 0.56, 0, 0, 0, 0x7f6fd4);
    box(cap, 'cap_mid', 0.44, 0.18, 0.4, 0, 0.16, 0, 0x9187e0);
    box(cap, 'cap_top', 0.24, 0.14, 0.22, 0, 0.3, 0, 0xa89df0);
    box(cap, 'spot_L', 0.1, 0.05, 0.1, -0.16, 0.12, 0.12, 0xe8e2ff);
    box(cap, 'spot_R', 0.1, 0.05, 0.1, 0.14, 0.14, -0.1, 0xe8e2ff);
    // 睡眼
    box(root, 'eye_L', 0.07, 0.09, 0.04, -0.09, 0.42, 0.11, 0x2a2440);
    box(root, 'eye_R', 0.07, 0.09, 0.04, 0.09, 0.42, 0.11, 0x2a2440);
    addPart('cap', cap);
  }

  function lilypad() {
    // 水面基底：无土盆，扁平板叶直接漂在水上
    box(root, 'pad_main', 0.86, 0.07, 0.8, 0, 0.05, 0, 0x3f9b4f);
    box(root, 'pad_top', 0.7, 0.05, 0.64, 0, 0.1, 0, 0x54b862);
    // 缺刻叶缘（睡莲叶经典V形缺口）
    box(root, 'pad_notch', 0.2, 0.09, 0.2, 0.3, 0.06, 0.24, 0x2a6f97);
    box(root, 'pad_vein_L', 0.34, 0.03, 0.06, -0.14, 0.13, 0.05, 0x2f7a3c);
    box(root, 'pad_vein_R', 0.06, 0.03, 0.34, 0.05, 0.13, -0.14, 0x2f7a3c);
    box(root, 'bud', 0.14, 0.12, 0.14, -0.22, 0.14, -0.2, 0xffc0d8);
  }

  function flowerpot() {
    // 陶土花盆：梯形轮廓用两层方块堆
    box(root, 'pot_rim', 0.72, 0.16, 0.66, 0, 0.1, 0, 0xc9704a);
    box(root, 'pot_body', 0.56, 0.34, 0.52, 0, 0.32, 0, 0xb95f3c);
    box(root, 'pot_base', 0.44, 0.1, 0.42, 0, 0.5, 0, 0xa04f30);
    box(root, 'soil_top', 0.5, 0.06, 0.46, 0, 0.55, 0, 0x6b4a2e);
    box(root, 'pot_band', 0.74, 0.06, 0.68, 0, 0.16, 0, 0xd98a5f);
  }

  switch (kind) {
    case 'peashooter': peashooter(); break;
    case 'sunflower': sunflower(); break;
    case 'snowpea': snowpea(); break;
    case 'wallnut': wallnut(); break;
    case 'cherrybomb': cherrybomb(); break;
    case 'potatomine': potatomine(); break;
    case 'chomper': chomper(); break;
    case 'sunshroom': sunshroom(); break;
    case 'lilypad': lilypad(); break;
    case 'flowerpot': flowerpot(); break;
    case 'zombie':
    case 'conehead':
    case 'buckethead':
    case 'newspaper':
    case 'flagzombie':
      zombieVariant(kind);
      break;
  }

  root.userData.parts = parts;
  root.userData.modelType = kind;
  root.userData.isVoxelModel = true;

  /* 保存初始姿态，适配对象池 */
  const initialPose = [];
  root.traverse((obj) => {
    initialPose.push({
      obj,
      position: obj.position.clone(),
      rotation: obj.rotation.clone(),
      scale: obj.scale.clone(),
      visible: obj.visible,
    });
  });

  root.userData.resetPose = () => {
    for (const item of initialPose) {
      item.obj.position.copy(item.position);
      item.obj.rotation.copy(item.rotation);
      item.obj.scale.copy(item.scale);
      item.obj.visible = item.visible;
    }
  };

  /* 本模型独占资源；不要对共享 vendor 或其他模型资源调用此方法 */
  root.userData.dispose = () => {
    for (const geometry of ownedGeometries) geometry.dispose();
    for (const mat of ownedMaterials) mat.dispose();
    ownedGeometries.clear();
    ownedMaterials.clear();
  };

  return root;
}

/* ================= 植物模型 ================= */
function buildPlantModel(type) {
  // 新增植物复用成熟体素骨架，并按品种做独立配色，保持统一比例与轮廓。
  const archetypes = {
    fireflower: 'cherrybomb', cactus: 'peashooter', melonpult: 'chomper',
    gloomshroom: 'sunshroom', garlic: 'wallnut', tallnut: 'wallnut',
    squash: 'chomper', jalapeno: 'cherrybomb', marigold: 'sunflower',
    starfruit: 'peashooter',
  };
  const archetype = archetypes[type] || type;
  const m = buildVoxelModel(archetype);
  const tints = {
    fireflower: 0xff7138, cactus: 0x56a65c, melonpult: 0x78b94a,
    gloomshroom: 0x9c72c9, garlic: 0xe7d7a5, tallnut: 0x9a7047,
    squash: 0xffa33b, jalapeno: 0xe53c2f, marigold: 0xffd65a,
    starfruit: 0xf2c84b,
  };
  if (tints[type] != null) m.traverse((o) => {
    if (o.isMesh && o.material) {
      o.material = o.material.clone();
      o.material.color.lerp(new THREE.Color(tints[type]), 0.48);
    }
  });
  if (type === 'sunflower' || type === 'marigold') m.userData.head = m.userData.parts?.face || null;
  return m;
}


/* ================= 僵尸模型 ================= */
/* 5 类常规僵尸走 2号窗重制版；橄榄球/巨人保留原版模型 */
const VOXEL_ZOMBIE_TYPES = new Set(['normal', 'cone', 'bucket', 'newspaper', 'flag']);
function buildZombieModel(type) {
  const bossTints = {
    stone_colossus: 0x827b6a, inferno_lord: 0xd94b25, frost_king: 0x72cde8,
    plague_shaman: 0x78a64b, storm_captain: 0x4b80d6, iron_behemoth: 0x68717d,
    phantom_knight: 0x7954a8, toxic_overlord: 0x54a65a, warlord: 0xb64b3d,
    garden_destroyer: 0x5d4935,
  };
  const zombieTints = { miner: 0x8b7558, diver: 0x4c91a8, dancer: 0xb54c88, imp: 0x9b795f, doctor: 0xe8e8dc, shield: 0x7b8794, runner: 0xc17d3b, bomber: 0x9d5145, wizard: 0x7555a8, frost: 0x78c9d8 };
  const zombieArchetypes = { miner: 'cone', diver: 'bucket', dancer: 'flag', imp: 'normal', doctor: 'newspaper', shield: 'bucket', runner: 'normal', bomber: 'football', wizard: 'flag', frost: 'bucket' };
  if (bossTints[type] != null) {
    const g = buildZombieModel('giant');
    g.traverse((o) => { if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.color.lerp(new THREE.Color(bossTints[type]), 0.58); } });
    // 每个首领都有独立的头冠/肩甲轮廓，避免只换色的换皮感。
    const accents = {
      stone_colossus: 0xc5b99b, inferno_lord: 0xffa33c, frost_king: 0xc9f5ff,
      plague_shaman: 0xb8d66b, storm_captain: 0x9bc8ff, iron_behemoth: 0xc3cbd3,
      phantom_knight: 0xd2a8ff, toxic_overlord: 0xb6e36b, warlord: 0xf0b46a,
      garden_destroyer: 0xe5c77a,
    };
    const head = g.userData.head, body = g.userData.body;
    if (head) {
      vox(head, 0.16, 0.42, 0.16, -0.24, 0.28, 0, accents[type]);
      vox(head, 0.16, 0.42, 0.16, 0.24, 0.28, 0, accents[type]);
      vox(head, 0.44, 0.12, 0.12, 0, 0.36, 0.22, accents[type]);
    }
    if (body) {
      vox(body, 0.68, 0.13, 0.42, 0, 1.15, 0, accents[type]);
      if (type === 'iron_behemoth' || type === 'garden_destroyer') {
        vox(body, 0.76, 0.28, 0.46, 0, 0.86, 0, 0x454b52);
      }
    }
    return g;
  }
  if (zombieTints[type] != null) {
    const g = buildZombieModel(zombieArchetypes[type]);
    g.traverse((o) => { if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.color.lerp(new THREE.Color(zombieTints[type]), 0.42); } });
    if (type === 'imp') g.scale.setScalar(0.72);
    if (type === 'shield' || type === 'frost') g.scale.set(1.08, 1.12, 1.08);
    return g;
  }
  if (VOXEL_ZOMBIE_TYPES.has(type)) {
    const m = buildVoxelModel(type);
    /* 把重制版命名部件映射到动画循环使用的字段 */
    const P = m.userData.parts;
    const find = (grp, name) => (grp ? grp.children.find((c) => c.name === name) : null);
    m.userData.legL = find(P.legs, 'leg_L');
    m.userData.legR = find(P.legs, 'leg_R');
    m.userData.armL = find(P.arms, 'arm_L');
    m.userData.armR = find(P.arms, 'arm_R');
    m.userData.head = P.head || null;
    m.userData.body = P.body || null;
    m.userData.paper = P.paper || null;
    return m;
  }
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  // 四肢用轴心组挂接：腿绕胯摆、臂绕肩摆，不再绕肢体中段打转
  const pivot = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  // 腿（轴心在胯 y=0.5，腿体下垂）
  const legL = pivot(body, -0.12, 0.5, 0);
  vox(legL, 0.16, 0.5, 0.18, 0, -0.25, 0, C.pants);
  const legR = pivot(body, 0.12, 0.5, 0);
  vox(legR, 0.16, 0.5, 0.18, 0, -0.25, 0, C.pants);
  // 躯干
  vox(body, 0.46, 0.55, 0.3, 0, 0.78, 0, C.shirt);
  vox(body, 0.48, 0.12, 0.32, 0, 0.55, 0, C.pants);
  // 头
  const head = new THREE.Group(); head.position.y = 1.28; body.add(head);
  vox(head, 0.4, 0.4, 0.38, 0, 0, 0, C.skin);
  vox(head, 0.42, 0.12, 0.4, 0, 0.18, 0, C.skinDark); // 头发/头顶
  vox(head, 0.1, 0.08, 0.05, -0.1, 0.02, 0.2, 0x2a2a2a);
  vox(head, 0.1, 0.08, 0.05, 0.1, 0.02, 0.2, 0x2a2a2a);
  vox(head, 0.2, 0.05, 0.04, 0, -0.12, 0.2, 0x4a3f35);
  // 前伸双臂（轴心在肩，臂体朝行进方向 +z 前伸）
  const armL = pivot(body, -0.3, 0.95, 0.05);
  vox(armL, 0.13, 0.13, 0.5, 0, 0, 0.25, C.skin);
  armL.rotation.y = -0.12;
  const armR = pivot(body, 0.3, 0.95, 0.05);
  vox(armR, 0.13, 0.13, 0.5, 0, 0, 0.25, C.skin);
  armR.rotation.y = 0.12;

  if (type === 'football') {
    // 橄榄球僵尸：红色运动头盔+面罩+胸甲肩甲，体型壮硕（整体放大见 spawnZombieView）
    vox(head, 0.46, 0.34, 0.44, 0, 0.26, 0, C.football);
    vox(head, 0.44, 0.1, 0.42, 0, 0.08, 0, C.footballDark);   // 盔沿
    vox(head, 0.4, 0.14, 0.08, 0, -0.08, 0.22, 0x616161);      // 面罩
    vox(body, 0.54, 0.42, 0.36, 0, 0.82, 0, C.football);       // 胸甲
    vox(body, 0.62, 0.12, 0.4, 0, 1.02, 0, C.footballDark);    // 肩甲
  } else if (type === 'giant') {
    // 巨人僵尸：扛一根大木桩，体型靠整体放大（1.35倍）
    vox(armR, 0.18, 0.18, 0.8, 0, 0, 0.5, 0x6d4c33);
    vox(armR, 0.28, 0.28, 0.34, 0, 0, 1.05, 0x5d4030);
    vox(body, 0.56, 0.14, 0.36, 0, 1.06, 0, 0x4a3f35);         // 破头巾带
  }
  g.userData.legL = legL; g.userData.legR = legR;
  g.userData.armL = armL; g.userData.armR = armR;
  g.userData.head = head;
  g.userData.body = body;
  return g;
}

/* ================= 模型对象池（2号窗 resetPose 复用，避免反复重建几何体） ================= */
const modelPools = { plants: new Map(), zombies: new Map() };
function acquireVoxelModel(kind, type) {
  const pool = modelPools[kind];
  if (!pool.has(type)) pool.set(type, []);
  const arr = pool.get(type);
  const m = arr.pop();
  if (m) {
    m.userData.resetPose();
    scene.add(m);
    return m;
  }
  return kind === 'plants' ? buildPlantModel(type) : buildZombieModel(type);
}
function releaseVoxelModel(kind, type, model) {
  scene.remove(model);
  if (!model.userData || !model.userData.isVoxelModel) return; // 原版模型走共享几何体，无需池化
  const pool = modelPools[kind];
  if (!pool.has(type)) pool.set(type, []);
  model.userData.resetPose();
  pool.get(type).push(model);
}

/* ================= 阳光 / 豌豆 / 割草机 ================= */
function buildSunModel() {
  const g = new THREE.Group();
  const opts = { emissive: C.sun, eIntensity: 0.9 };
  vox(g, 0.42, 0.42, 0.18, 0, 0, 0, C.sun, opts);
  vox(g, 0.18, 0.42, 0.18, -0.3, 0, 0, C.sun, opts);
  vox(g, 0.18, 0.42, 0.18, 0.3, 0, 0, C.sun, opts);
  vox(g, 0.18, 0.18, 0.18, -0.22, 0.22, 0, C.sunGlow, opts);
  vox(g, 0.18, 0.18, 0.18, 0.22, 0.22, 0, C.sunGlow, opts);
  vox(g, 0.18, 0.18, 0.18, -0.22, -0.22, 0, C.sunGlow, opts);
  vox(g, 0.18, 0.18, 0.18, 0.22, -0.22, 0, C.sunGlow, opts);
  return g;
}
function buildPeaModel(snow) {
  const g = new THREE.Group();
  vox(g, 0.22, 0.22, 0.22, 0, 0, 0, snow ? 0x8fd4ff : 0x7ec850, { emissive: snow ? 0x5db9e8 : 0x7ec850, eIntensity: 0.4 });
  return g;
}

/* 金盏花金币视图：金色体素小硬币，弹出后约1.2秒自动入账（2026-12-17） */
function buildCoinModel() {
  const g = new THREE.Group();
  const opts = { emissive: 0xffc93c, eIntensity: 0.7 };
  vox(g, 0.36, 0.36, 0.1, 0, 0, 0, 0xffd65a, opts);
  vox(g, 0.16, 0.16, 0.12, 0, 0, 0, 0xffe58a, opts);
  return g;
}
function spawnCoinView(ev) {
  const model = buildCoinModel();
  model.position.set(ev.col + 0.5, 1.0, ev.row + 0.5);
  scene.add(model);
  entities.coins.set(ev.id, { model, data: ev, life: 1.2, phase: Math.random() * 6 });
}
function removeCoinView(id) {
  const e = entities.coins.get(id);
  if (e) { scene.remove(e.model); entities.coins.delete(id); }
}

/* 豌豆对象池：命中/出界回收复用，不再反复建 Mesh（按冰/普通分池） */
const peaPools = { normal: [], snow: [] };
function acquirePeaModel(snow) {
  const pool = peaPools[snow ? 'snow' : 'normal'];
  const m = pool.pop() || buildPeaModel(snow);
  scene.add(m);
  return m;
}
function releasePeaModel(m, snow) {
  scene.remove(m);
  peaPools[snow ? 'snow' : 'normal'].push(m);
}
function buildMowerModel() {
  const g = new THREE.Group();
  vox(g, 0.5, 0.3, 0.5, 0, 0.3, 0, C.mower);
  vox(g, 0.2, 0.24, 0.44, -0.3, 0.42, 0, C.mowerMetal);
  vox(g, 0.1, 0.4, 0.1, 0.2, 0.6, 0, C.mowerMetal);
  vox(g, 0.16, 0.16, 0.1, 0.2, 0.78, 0, 0x3e3e42);
  for (const dz of [-0.22, 0.22]) {
    vox(g, 0.12, 0.24, 0.12, -0.18, 0.12, dz, 0x2b2b2e);
    vox(g, 0.12, 0.24, 0.12, 0.18, 0.12, dz, 0x2b2b2e);
  }
  return g;
}

/* ================= 卡片图标（用真实模型渲染快照；植物/僵尸通用） ================= */
function makeIcon(type, kind = 'plants') {
  const size = 72;
  const rt = new THREE.WebGLRenderTarget(size, size);
  const sc = new THREE.Scene();
  sc.background = new THREE.Color(0xdce8c8);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  const isZombie = kind === 'zombies';
  cam.position.set(1.7, 1.9, 2.7);
  cam.lookAt(0, isZombie ? 0.9 : 0.8, 0);
  sc.add(new THREE.HemisphereLight(0xffffff, 0x668855, 1.4));
  const dl = new THREE.DirectionalLight(0xffe0b0, 1.6);
  dl.position.set(-2, 3, 2);
  sc.add(dl);
  const m = isZombie ? buildZombieModel(type) : buildPlantModel(type);
  sc.add(m);
  // 自适应取景：按模型包围盒缩放镜头距离，模型再高再胖都完整入框（用户反馈快照裁切）
  m.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m);
  const center = box.getCenter(new THREE.Vector3());
  const bs = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(bs.x, bs.y, bs.z) || 1;
  const dir = new THREE.Vector3(1.7, 1.9, 2.7).normalize();
  const dist = (maxDim / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.22;
  cam.position.copy(center).addScaledVector(dir, dist);
  cam.lookAt(center);
  renderer.setRenderTarget(rt);
  renderer.render(sc, cam);
  const buf = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  renderer.setRenderTarget(null);
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const src = ((size - 1 - y) * size + x) * 4;
      const dst = (y * size + x) * 4;
      img.data[dst] = buf[src]; img.data[dst + 1] = buf[src + 1];
      img.data[dst + 2] = buf[src + 2]; img.data[dst + 3] = buf[src + 3];
    }
  }
  ctx.putImageData(img, 0, 0);
  rt.dispose();
  return cv.toDataURL();
}

/* ================= 游戏装配 ================= */
const SAVE_KEY = 'voxel-garden-save-v1';
const LEVEL_KEY = SAVE_KEY + '-level';      // 已解锁到的关（1起）
let currentLevel = 0;                        // 当前关卡序号（0起）
let pendingNext = null;                      // 过关后待进入的下一关
let beatAdventure = false;                   // 刚打通第20关：结算按钮改为回冒险地图
function getUnlockedLevel() {
  const n = parseInt(localStorage.getItem(LEVEL_KEY) || '1', 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, LEVELS.length) : 1;
}
function setUnlockedLevel(n) {
  try { localStorage.setItem(LEVEL_KEY, String(Math.min(n, LEVELS.length))); } catch (e) { /* 存储不可用 */ }
}
const CARD_ORDER = ['sunflower','peashooter','snowpea','fireflower','cactus','melonpult','gloomshroom','starfruit','wallnut','tallnut','garlic','cherrybomb','squash','jalapeno','potatomine','chomper','marigold','sunshroom','lilypad','flowerpot'];
/* 关卡显示名：附战场标识（如「第4关·夜晚」） */
function levelDisplayName(i) {
  const lv = LEVELS[i];
  if (!lv) return `第${i + 1}关`;
  const bf = BATTLEFIELDS[lv.battlefield || 'day'];
  return `${lv.name}·${bf ? bf.name : ''}`;
}
/* 战场专属卡片只在对应场地出现：阳光菇→夜晚、睡莲→泳池、花盆→屋顶 */
function cardVisibleOnBattlefield(type, bf) {
  if (type === 'sunshroom') return bf === 'night';
  if (type === 'lilypad') return bf === 'pool';
  if (type === 'flowerpot') return bf === 'roof';
  return true;
}

let game = null;
let selectedCard = null;
let shovelMode = false;
let paused = false; // 暂停中：逻辑步进与HUD/存档计时全部停住
let inMenu = true;  // 停在开始/选关等菜单时冻结逻辑，防止残局在后台继续跑
let dragging = false; // 手指按住拖动时，划过的阳光都收走
let dragPlant = null; // 拖拽种植：{type,startX,startY,active,pointerId}，与上面的划动收阳光互不干扰
const entities = { plants: new Map(), zombies: new Map(), suns: new Map(), cardDrops: new Map(), coins: new Map(), peas: [], mowers: [], flames: [] };
/* 图鉴成长档默认值：按植物/僵尸表生成，老档缺字段自动补默认值 */
const GROWTH_DEFAULTS = Object.fromEntries(Object.keys(PLANTS).map(t => [t, 0]));
const SEEN_DEFAULTS = Object.fromEntries(Object.keys(ZOMBIES).map(t => [t, 0]));
/* 加点等级默认值：全部 Lv1 起（每升1级消耗1属性点） */
const PLANT_LEVEL_DEFAULTS = Object.fromEntries(CARD_ORDER.map(t => [t, 1]));

let stats = {
  bestWave: 0, wins: 0, kills: 0,
  coins: 0,            // 当前持有金币
  totalCoins: 0,       // 累计获得金币（成就用）
  totalSun: 0,         // 累计收集阳光颗数
  totalPlants: 0,      // 累计种下植物株数
  achievements: [],    // 已达成成就 id 列表
  shop: { sunPack: 0, coinCard: 0, sunflowerUp: 0, shooterUp: 0 }, // 商店：消耗品数量与永久强化等级
  growth: { ...GROWTH_DEFAULTS },    // 图鉴成长档：植物成长经验
  zombiesSeen: { ...SEEN_DEFAULTS }, // 图鉴遭遇记录
  /* 成长体系（2026-12-17）：属性点与加点档 */
  pointsEarned: 0,                   // 累计获得属性点
  plantLevels: { ...PLANT_LEVEL_DEFAULTS }, // 各植物加点等级（Lv1起）
  levelClears: {},                   // 通关记录 {`${levelIndex}:${difficulty}`: true}
  milestones: { normal: false, hard: false, nightmare: false }, // 里程碑是否已发
};

/* ---- 金币经济：击杀奖励 / 通关奖励 / 成就奖励 / 商店 ---- */
const COIN_REWARD = {
  normal: 2, cone: 3, bucket: 5, newspaper: 4, flag: 3, football: 6, giant: 30,
};
const victoryCoins = (levelIndex) => 30 + levelIndex * 10;

const ACHIEVEMENTS = [
  { id: 'first_win',  name: '初战告捷',   desc: '通关任意一关',        reward: 30,  check: s => s.wins >= 1 },
  { id: 'win5',       name: '连战连捷',   desc: '累计通关 5 次',       reward: 60,  check: s => s.wins >= 5 },
  { id: 'win15',      name: '王牌园丁',   desc: '累计通关 15 次',      reward: 120, check: s => s.wins >= 15 },
  { id: 'adventure',  name: '冒险大师',   desc: '解锁第 10 关',        reward: 150, check: () => getUnlockedLevel() >= 10 },
  { id: 'kill100',    name: '僵尸猎人',   desc: '累计击退 100 只僵尸', reward: 40,  check: s => s.kills >= 100 },
  { id: 'kill500',    name: '僵尸终结者', desc: '累计击退 500 只僵尸', reward: 120, check: s => s.kills >= 500 },
  { id: 'sun200',     name: '阳光大亨',   desc: '累计收集 200 颗阳光', reward: 60,  check: s => s.totalSun >= 200 },
  { id: 'plant150',   name: '种植达人',   desc: '累计种下 150 株植物', reward: 60,  check: s => s.totalPlants >= 150 },
  { id: 'rich1000',   name: '富甲一方',   desc: '累计获得 1000 金币',  reward: 80,  check: s => s.totalCoins >= 1000 },
];

const SHOP_ITEMS = [
  {
    id: 'sunPack', name: '阳光启动包', icon: '☀️', consumable: true, prices: null, price: 80,
    desc: '下局开局额外 +75 阳光（购买后自动在下局生效一次）',
  },
  {
    id: 'coinCard', name: '金币翻倍卡', icon: '🪙', consumable: true, prices: null, price: 120,
    desc: '下一次通关的金币奖励翻倍（购买后自动在下局生效一次）',
  },
  {
    id: 'sunflowerUp', name: '向日葵强化', icon: '🌻', consumable: false, prices: [150, 300, 500], maxLevel: 3,
    desc: '向日葵每颗阳光产出 +2（永久，最多 3 级）',
  },
  {
    id: 'shooterUp', name: '射手强化', icon: '🔫', consumable: false, prices: [200, 400, 650], maxLevel: 3,
    desc: '豌豆/寒冰射手伤害 +1（永久，最多 3 级）',
  },
];
function shopItemPrice(item) {
  if (item.consumable) return item.price;
  const lv = stats.shop[item.id] || 0;
  return item.prices[Math.min(lv, item.prices.length - 1)];
}

/* 5号窗：存档v2双槽互备+写入校验，v1老档自动迁移（见 save-resource.js） */
const saveStore = new SaveStore({
  statsDefaults: {
    bestWave: 0, wins: 0, kills: 0,
    coins: 0, totalCoins: 0, totalSun: 0, totalPlants: 0,
    achievements: [],
    shop: { sunPack: 0, coinCard: 0, sunflowerUp: 0, shooterUp: 0 },
    growth: GROWTH_DEFAULTS, zombiesSeen: SEEN_DEFAULTS,
    pointsEarned: 0, plantLevels: PLANT_LEVEL_DEFAULTS,
    levelClears: null, milestones: { normal: false, hard: false, nightmare: false }, // levelClears 动态键，置 null 原样保留
  },
  runDefaults: {
    level: 0, difficulty: 'normal', sun: 0, waveIndex: -1, waveTimer: 0, time: 0,
    mowers: [], cooldowns: null, plants: [], zombies: [],
    waveQueue: null, preWave: 0, tutorial: null,
  },
});

function loadStats() {
  const s = saveStore.loadStats();
  if (s) stats = Object.assign(stats, s);
  if (!stats.shop || typeof stats.shop !== 'object') stats.shop = { sunPack: 0, coinCard: 0, sunflowerUp: 0, shooterUp: 0 };
  if (!Array.isArray(stats.achievements)) stats.achievements = [];
  // 老档可能缺图鉴字段，补齐默认值防 undefined
  stats.growth = Object.assign({ ...GROWTH_DEFAULTS }, stats.growth || {});
  stats.zombiesSeen = Object.assign({ ...SEEN_DEFAULTS }, stats.zombiesSeen || {});
  // 成长体系字段兜底：老档缺属性点/加点档/通关记录时补默认值
  if (!Number.isFinite(stats.pointsEarned)) stats.pointsEarned = 0;
  stats.plantLevels = Object.assign({ ...PLANT_LEVEL_DEFAULTS }, stats.plantLevels || {});
  for (const t of CARD_ORDER) if (!Number.isFinite(stats.plantLevels[t])) stats.plantLevels[t] = 1;
  if (!stats.levelClears || typeof stats.levelClears !== 'object') stats.levelClears = {};
  if (!stats.milestones || typeof stats.milestones !== 'object') stats.milestones = {};
  stats.milestones = { normal: !!stats.milestones.normal, hard: !!stats.milestones.hard, nightmare: !!stats.milestones.nightmare };
}
function saveStats() { saveStore.saveStats(stats); }
let statsDirty = false; // 脏标记：图鉴/成长/金币/成就/商店有更新才落盘，避免无谓写入干扰 v1 老档迁移
loadStats();

/* ---- 成长体系：属性点与加点（2026-12-17） ---- */
/* 可用点数 = 累计获得 − 已消耗（每株每级1点，Lv1不消耗） */
function availablePoints() {
  const spent = CARD_ORDER.reduce((sum, t) => sum + Math.max(0, (stats.plantLevels[t] || 1) - 1), 0);
  return Math.max(0, (stats.pointsEarned || 0) - spent);
}
/* 各植物下一里程碑提示（花园养成面板用） */
const UPGRADE_MILESTONE_DESC = {
  sunflower:    { 3: '产阳光更快', 10: '每颗阳光+5', 20: '双倍概率20%', 30: '阳光间隔7.2秒' },
  peashooter:   { 3: '双发概率10%', 10: '双发概率40%', 20: '强化连射', 30: '齐射强化' },
  snowpea:      { 3: '减速更强', 10: '冰冻概率8%', 20: '冰冻概率12%', 30: '冰冻概率15%' },
  wallnut:      { 3: '每30秒回血2%', 10: '回血5%', 20: '啃食减速15%', 30: '耐久+50%与反伤' },
  cherrybomb:   { 3: '爆炸范围+', 10: '25%留种', 20: '范围再+', 30: '10%连环爆炸' },
  potatomine:   { 3: '布雷更快', 10: '15%留雷', 20: '布雷再快', 30: '40%留雷' },
  chomper:      { 3: '咀嚼更快', 10: '吞敌回10阳光', 20: '可吞橄榄球', 30: '可吞普通巨人' },
  sunshroom:    { 3: '产量+3', 10: '产阳光更快', 20: '夜晚产量+35%', 30: '菌菇强化' },
  fireflower:   { 3: '火焰直击伤害+', 10: '伤害再+', 20: '高阶火力', 30: '烈焰核心' },
  cactus:       { 3: '尖刺伤害+', 10: '穿透伤害+', 20: '高阶穿刺', 30: '荆棘风暴' },
  melonpult:    { 3: '西瓜伤害+', 10: '溅射伤害+', 20: '重型投射', 30: '巨型西瓜' },
  gloomshroom:  { 3: '孢子伤害+', 10: '伤害再+', 20: '高阶孢子', 30: '幽影风暴' },
  garlic:       { 3: '耐久+10%', 10: '耐久再+', 20: '强化蒜墙', 30: '耐久+40%' },
  tallnut:      { 3: '耐久+10%', 10: '耐久再+', 20: '强化壁垒', 30: '耐久+40%' },
  squash:       { 3: '重击伤害+', 10: '爆破伤害+', 20: '高阶重击', 30: '粉碎打击' },
  jalapeno:     { 3: '爆破伤害+', 10: '伤害再+', 20: '烈焰强化', 30: '烈焰地带' },
  marigold:     { 3: '产出间隔缩短', 10: '10%概率产2金币', 20: '双产概率提升', 30: '产出间隔减半' },
  starfruit:    { 3: '星弹伤害+', 10: '伤害再+', 20: '高阶星弹', 30: '星雨' },
  lilypad:      { 3: '耐久+10%', 10: '冷却略快', 20: '耐久再+', 30: '耐久+30%' },
  flowerpot:    { 3: '耐久+10%', 10: '冷却略快', 20: '耐久再+', 30: '耐久+30%' },
};
function nextUpgradeMilestone(lv) {
  for (const m of [3, 10, 20, 30]) if (lv < m) return m;
  return null;
}

/* ---- 金币入账与成就检查 ---- */
function earnCoins(n, reason) {
  stats.coins += n;
  stats.totalCoins += n;
  statsDirty = true;
  if (reason) showToast(`💰 +${n} 金币（${reason}）`);
}
function checkAchievements() {
  let changed = false;
  for (const a of ACHIEVEMENTS) {
    if (stats.achievements.includes(a.id)) continue;
    let hit = false;
    try { hit = !!a.check(stats); } catch (e) { /* 成就条件异常不阻断游戏 */ }
    if (hit) {
      stats.achievements.push(a.id);
      stats.coins += a.reward;
      stats.totalCoins += a.reward;
      changed = true;
      showToast(`🏆 成就达成：${a.name}（+${a.reward} 金币）`);
    }
  }
  if (changed) { statsDirty = true; saveStats(); }
}
function saveStatsIfDirty() { if (statsDirty) { statsDirty = false; saveStats(); } }

/* ---- DOM 引用 ---- */
const $ = id => document.getElementById(id);
const sunCountEl = $('sun-count');
const cardsEl = $('cards');
const waveFillEl = $('wave-fill');
const waveLabelEl = $('wave-label');
const overlay = $('overlay');
const hintEl = $('hint');
const tutorialSpot = $('tutorial-spot');
const tutorialCardSpot = $('tutorial-card-spot');
const tutorialTip = $('tutorial-tip');
const tutorialSkip = $('tutorial-skip');
const toastEl = $('toast');

/* ---- 卡片 ---- */
const cardEls = {};
function buildCards() {
  for (const type of CARD_ORDER) {
    const def = PLANTS[type];
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `<img alt="${def.name}"><span class="cost">${def.cost}</span><div class="cd"></div><div class="lock"></div><div class="status"></div>`;
    el.querySelector('img').src = iconCache[type];
    el.addEventListener('pointerdown', e => {
      e.stopPropagation();
      selectCard(type);
      // 拖拽种植：按住可用的卡片拖到草地，松手放置（条件与点击种植一致）
      if (dragStartable(type)) {
        dragPlant = { type, startX: e.clientX, startY: e.clientY, active: false, pointerId: e.pointerId };
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });
    el.addEventListener('pointermove', e => {
      if (!dragPlant || dragPlant.type !== type || dragPlant.pointerId !== e.pointerId) return;
      if (!dragPlant.active) {
        if (Math.hypot(e.clientX - dragPlant.startX, e.clientY - dragPlant.startY) < 10) return;
        dragPlant.active = true;
        showDragGhost(type);
      }
      moveDragGhost(e.clientX, e.clientY);
      const hit = pointerToLawn(e);
      if (hit) {
        hoverTile.visible = true;
        hoverTile.position.set(hit.col + 0.5, 0.02, hit.row + 0.5);
        hoverTile.material.color.set(game.canPlant(type, hit.row, hit.col) ? 0x7ce67c : 0xff5252);
      } else hoverTile.visible = false;
    });
    el.addEventListener('pointerup', e => {
      if (!dragPlant || dragPlant.type !== type || dragPlant.pointerId !== e.pointerId) return;
      const d = dragPlant; dragPlant = null;
      hideDragGhost();
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      if (!d.active) return; // 未超出阈值：按普通点击处理，selectCard 已在按下时走过
      const hit = pointerToLawn(e);
      const planted = hit && game && game.state === 'playing' && game.plant(type, hit.row, hit.col);
      if (planted) {
        selectedCard = null;
      } else if (hit && game && game.state === 'playing') {
        // 无效区松手：不放置，整体取消；教程期间由状态机给精确提示
        if (!(game.tutorial && !game.tutorial.done)) showPlacementFeedback(type, hit.row, hit.col);
        selectedCard = null;
      }
      updateCards();
      hoverTile.visible = false;
      updateRangePreview(null);
    });
    el.addEventListener('pointercancel', e => {
      if (!dragPlant || dragPlant.type !== type || dragPlant.pointerId !== e.pointerId) return;
      dragPlant = null;
      hideDragGhost();
      selectedCard = null;
      updateCards();
      hoverTile.visible = false;
      updateRangePreview(null);
    });
    cardsEl.appendChild(el);
    cardEls[type] = el;
  }
}
/* 拖拽种植的可用条件：对局中、已解锁、阳光够、不在冷却、卡片在当前场地可见 */
function dragStartable(type) {
  if (!game || game.state !== 'playing') return false;
  if (!game.isUnlocked(type)) return false;
  const def = PLANTS[type];
  if (!def || game.sun < def.cost || (game.cardCooldowns[type] || 0) > 0) return false;
  return cardVisibleOnBattlefield(type, game.battlefield);
}
/* 跟手幽灵图标：拖动时浮在手指上方，不挡任何点击 */
let dragGhost = null;
function showDragGhost(type) {
  if (!dragGhost) {
    dragGhost = document.createElement('div');
    dragGhost.id = 'drag-ghost';
    dragGhost.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;pointer-events:none;opacity:.65;transform:translate(-50%,-70%);display:none;';
    const img = document.createElement('img');
    img.alt = '';
    img.style.cssText = 'width:52px;height:52px;display:block;';
    dragGhost.appendChild(img);
    document.body.appendChild(dragGhost);
  }
  dragGhost.querySelector('img').src = iconCache[type];
  dragGhost.style.display = 'block';
}
function moveDragGhost(x, y) { if (dragGhost) { dragGhost.style.left = x + 'px'; dragGhost.style.top = y + 'px'; } }
function hideDragGhost() { if (dragGhost) dragGhost.style.display = 'none'; }
const iconCache = {};
function buildIcons() {
  for (const type of CARD_ORDER) iconCache[type] = makeIcon(type);
}

function selectCard(type) {
  if (!game || game.state !== 'playing') return;
  if (!game.isUnlocked(type)) {
    sfx.click();
    showToast((PLANT_UNLOCK_LEVEL[type] || 1) > getUnlockedLevel()
      ? `通关到第${PLANT_UNLOCK_LEVEL[type]}关解锁${PLANTS[type].name}`
      : '先完成教程步骤再选它');
    return;
  }
  sfx.click();
  shovelMode = false;
  $('shovel').classList.remove('active');
  if (selectedCard === type) { selectedCard = null; updateCards(); return; }
  selectedCard = type;
  updateCards();
}
function updateCards() {
  const bf = game ? game.battlefield : 'day';
  for (const type of CARD_ORDER) {
    const el = cardEls[type];
    const def = PLANTS[type];
    // 战场专属卡片：不在对应场地直接隐藏，避免误点
    const cd = game ? (game.cardCooldowns[type] || 0) : 0;
    const locked = game ? !game.isUnlocked(type) : false;
    // 未解锁植物不在局内出现：只保留图鉴里的预告，局内卡片栏只显示能用的
    el.style.display = (cardVisibleOnBattlefield(type, bf) && !locked) ? '' : 'none';
    if (!cardVisibleOnBattlefield(type, bf) || locked) continue;
    const afford = game && game.sun >= def.cost && cd <= 0;
    el.classList.toggle('selected', selectedCard === type);
    el.classList.toggle('disabled', !afford);
    el.classList.toggle('locked', locked);
    el.querySelector('.lock').textContent = locked ? '🔒' : '';
    const cdEl = el.querySelector('.cd');
    if (cd > 0) {
      cdEl.style.display = 'block';
      cdEl.style.height = `${(cd / def.cooldown) * 100}%`;
    } else cdEl.style.display = 'none';
    // 不可用原因明示：未到解锁关 / 冷却带剩余秒数 / 阳光不足，不能只灰显
    const st = el.querySelector('.status');
    let txt = '';
    if (locked) txt = `第${PLANT_UNLOCK_LEVEL[type] || 1}关解锁`;
    else if (cd > 0) txt = `冷却 ${cd.toFixed(1)}s`;
    else if (game && game.sun < def.cost) txt = '阳光不足';
    st.textContent = txt;
  }
}

/* ---- 轻提示 toast ---- */
let toastT = null;
function showToast(text) {
  toastEl.textContent = text;
  toastEl.style.opacity = '1';
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.style.opacity = '0'; }, 3200);
}

/* ---- 新手教程 UI：目标高亮、步骤进度与即时反馈 ---- */
const TUTORIAL_STEPS=['collect_sun','plant_sunflower','plant_peashooter','meet_mower'];
const TUTORIAL_COPY={
 collect_sun:{title:'收集阳光',detail:'阳光是种植植物的资源。点击草坪上方发光的太阳，累计收集 3 颗。',action:'点击发光的太阳',index:0},
 plant_sunflower:{title:'种下向日葵',detail:'向日葵会持续生产阳光。先选择上方保持明亮的向日葵卡片，再点击草坪上露出的目标格。',action:'先选向日葵卡片，再点目标格',index:1},
 plant_peashooter:{title:'建立攻击防线',detail:'豌豆射手会自动攻击来袭的僵尸。选择上方保持明亮的豌豆射手卡片，再种在草坪露出的目标格里。',action:'先选豌豆射手卡片，再点目标格',index:2},
 meet_mower:{title:'认识草坪守卫',detail:'割草机是每行最后一道保险。僵尸突破到草坪最左侧时，它会自动冲出并清除该行僵尸。点击屏幕任意位置继续。',action:'点击任意位置继续',index:3},
 mower_demo:{title:'观察自动防守',detail:'看！演示僵尸正在接近左侧边界。割草机即将自动启动并清除这一行的僵尸。',action:'观察割草机冲出并清场',index:3},
 mower_complete:{title:'防线教学完成',detail:'你已经亲眼看到割草机自动冲出并清除了僵尸。记住：每行割草机只能救场一次，之后仍要靠植物守住阵线。',action:'点击「开始实战」进入正式战斗',index:4}
};
function spotWorldTarget(target){
 if(!target)return;
 const pts=[new THREE.Vector3(target.col,.08,target.row),new THREE.Vector3(target.col+1,.08,target.row),new THREE.Vector3(target.col,.08,target.row+1),new THREE.Vector3(target.col+1,.08,target.row+1)].map(v=>v.project(camera));
 const w=renderer.domElement.clientWidth,h=renderer.domElement.clientHeight,rect=renderer.domElement.getBoundingClientRect();
 const xs=pts.map(p=>(p.x*.5+.5)*w),ys=pts.map(p=>(-.5*p.y+.5)*h);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 tutorialSpot.style.display='block';tutorialSpot.style.left=`${rect.left+minX}px`;tutorialSpot.style.top=`${rect.top+minY}px`;
 tutorialSpot.style.width=`${Math.max(1,maxX-minX)}px`;tutorialSpot.style.height=`${Math.max(1,maxY-minY)}px`;
}
function renderTutorialPanel(copy,t){
 const stepCount=TUTORIAL_STEPS.length;
 const renderKey=`${t.step}:${t.collected??''}`;
 if(tutorialTip.dataset.renderKey===renderKey)return;
 tutorialTip.dataset.renderKey=renderKey;
 const bars=TUTORIAL_STEPS.map((_,i)=>`<i class="${i<=copy.index?'done':''}></i>`).join('');
 const count=t.step==='collect_sun'?`<div class="tutorial-action">已收集：${t.collected||0}/3 颗阳光</div>`:'';
 tutorialTip.innerHTML=`<div class="tutorial-kicker"><span>新手教学 · STEP ${copy.index+1}/${stepCount}</span><span>跟随高亮完成</span></div><div class="tutorial-progress">${bars}</div><strong>${copy.title}</strong><div class="tutorial-detail">${copy.detail}</div><div class="tutorial-action">目标：${copy.action}</div>${count}`;
}
function syncTutorial(){
 const t=game&&game.tutorial,active=!!(t&&!t.done&&game.state==='playing');
 tutorialCamOn=active; // 教程进行中镜头钉在固定机位，结束/退出立即还原
 tutorialSpot.style.display='none';tutorialCardSpot.style.display='none';
 tutorialTip.style.display=active?'block':'none';tutorialSkip.style.display=active?'block':'none';
 if(!active)return;
 const copy=TUTORIAL_COPY[t.step]||TUTORIAL_COPY.collect_sun;renderTutorialPanel(copy,t);
 if(t.step==='plant_sunflower'||t.step==='plant_peashooter'){
  const focusCard=cardEls[t.step==='plant_sunflower'?'sunflower':'peashooter'];
  spotOn(focusCard);spotWorldTarget(t.target);
 }else if(t.step==='collect_sun'){
  const firstSun=entities.suns.values().next().value;
  if(firstSun){const p=firstSun.model.position.clone().project(camera),rect=renderer.domElement.getBoundingClientRect();
   tutorialSpot.style.display='block';tutorialSpot.style.left=`${rect.left+(p.x*.5+.5)*rect.width-27}px`;tutorialSpot.style.top=`${rect.top+(-p.y*.5+.5)*rect.height-27}px`;tutorialSpot.style.width='54px';tutorialSpot.style.height='54px';}
 }
 tutorialSkip.textContent=t.step==='meet_mower'?'点击任意位置继续':'跳过教程 ✕';
}
function spotOn(el){
 if(!el)return;const r=el.getBoundingClientRect();tutorialCardSpot.style.display='block';
 tutorialCardSpot.style.left=`${r.left-7}px`;tutorialCardSpot.style.top=`${r.top-7}px`;
 tutorialCardSpot.style.width=`${r.width+14}px`;tutorialCardSpot.style.height=`${r.height+14}px`;
}
// 割草机说明步骤：不要求点模型或观看演示，屏幕任意位置点击即可继续。
function continueMowerTutorial(e){
  if(!game||!game.tutorial||game.tutorial.done||game.tutorial.step!=='meet_mower')return;
  e.preventDefault();e.stopImmediatePropagation();sfx.click();game.completeTutorial();
}
document.addEventListener('pointerdown',continueMowerTutorial,true);
document.addEventListener('keydown',e=>{
  if((e.key==='Enter'||e.key===' ')&&game?.tutorial&&!game.tutorial.done&&game.tutorial.step==='meet_mower'){
    e.preventDefault();sfx.click();game.completeTutorial();
  }
},true);
tutorialSkip.addEventListener('pointerdown',e=>{
  e.stopPropagation();sfx.click();if(!game)return;
  if(game.tutorial&&!game.tutorial.done&&game.tutorial.step==='meet_mower')game.completeTutorial();
  else game.skipTutorial();
});

/* ---- 实体管理 ---- */
function tilePos(row, col) {
  return new THREE.Vector3(col + 0.5, 0, row + 0.5);
}

function spawnPlantView(p) {
  const model = acquireVoxelModel('plants', p.type);
  const pos = tilePos(p.row, p.col);
  model.position.copy(pos);
  model.rotation.y = Math.PI / 2;
  model.scale.setScalar(0.075); // 种植弹入（重制版模型约1.7格高，0.75倍后与原比例一致）
  entities.plants.set(p.id, { model, data: p, pop: 0.25, base: 0.75, homeX: model.position.x, shakeT: 0, attackT: 0 });
  scene.add(model);
  // 底座（睡莲/花盆）：种在基底上的植物底下补一个底座模型
  if (p.onBase) {
    const baseModel = acquireVoxelModel('plants', p.onBase);
    baseModel.position.copy(pos);
    baseModel.rotation.y = 0;
    baseModel.scale.setScalar(0.75);
    scene.add(baseModel);
    entities.plants.get(p.id).baseModel = baseModel;
  }
}
function removePlantView(id) {
  const e = entities.plants.get(id);
  if (e) {
    releaseVoxelModel('plants', e.data.type, e.model);
    if (e.baseModel) releaseVoxelModel('plants', e.data.onBase || 'lilypad', e.baseModel);
    entities.plants.delete(id);
  }
}
function spawnZombieView(z, fromGrave) {
  const model = acquireVoxelModel('zombies', z.type);
  model.position.set(z.x, 0, z.row + 0.5);
  model.rotation.y = -Math.PI / 2; // 模型脸朝 +z，僵尸向 -x 行进，转向行进方向
  /* 重制版僵尸约1.9格高（原版1.5），按比例缩小保持世界尺寸 */
  const scale = ZOMBIES[z.type]?.boss ? (ZOMBIES[z.type].scale || 1.35) : z.type === 'giant' ? 1.35 : z.type === 'football' ? 0.9 : 0.85;
  model.scale.setScalar(fromGrave ? 0.01 : scale);
  entities.zombies.set(z.id, { model, data: z, phase: Math.random() * Math.PI * 2, attackT: 0, flashT: 0, baseScale: scale, riseT: fromGrave ? 0.7 : 0 });
  scene.add(model);
  if (fromGrave) sfx.groan(); // 墓碑钻出配一声低吼
}
function removeZombieView(id, died) {
  const e = entities.zombies.get(id);
  if (!e) return;
  detachBurnFx(e);
  if (died) {
    // 倒地渐隐
    e.dying = 0.6;
    dyingList.push(e);
  } else {
    releaseVoxelModel('zombies', e.data.type, e.model);
  }
  entities.zombies.delete(id);
}
const dyingList = [];

function spawnSunView(s) {
  const model = buildSunModel();
  model.position.set(s.x, s.fromSky ? 7.5 : s.y, s.z);
  scene.add(model);
  entities.suns.set(s.id, { model, data: s, phase: Math.random() * 6 });
}
function removeSunView(id) {
  const e = entities.suns.get(id);
  if (e) { scene.remove(e.model); entities.suns.delete(id); }
}

/* ---- 解锁卡牌掉落视图：仿种子包卡片，抛物线落下后浮动等待点击 ---- */
function buildCardDropModel(type) {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 160;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  const drawCard = (icon) => {
    ctx.clearRect(0, 0, 128, 160);
    ctx.fillStyle = '#f6edcd';
    ctx.strokeStyle = '#7a5c2e'; ctx.lineWidth = 7;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(6, 6, 116, 148, 14); else ctx.rect(6, 6, 116, 148);
    ctx.fill(); ctx.stroke();
    if (icon) ctx.drawImage(icon, 18, 34, 92, 92);
    ctx.fillStyle = '#b03a2e';
    ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('NEW!', 64, 28);
    ctx.fillStyle = '#5c4322';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(PLANTS[type]?.name || type, 64, 148);
    tex.needsUpdate = true;
  };
  drawCard(null);
  const img = new Image();
  img.onload = () => drawCard(img);
  img.src = iconCache[type] || makeIcon(type);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(0.9, 1.125, 1);
  return sp;
}
function spawnCardDropView(d) {
  const model = buildCardDropModel(d.type);
  model.position.set(d.x, 1.2, d.z);
  scene.add(model);
  entities.cardDrops.set(d.id, { model, data: d, phase: Math.random() * 6 });
}
function removeCardDropView(id) {
  const e = entities.cardDrops.get(id);
  if (e) {
    scene.remove(e.model);
    e.model.material.map.dispose();
    e.model.material.dispose();
    entities.cardDrops.delete(id);
  }
}
/* 拾取解锁卡：立即解锁 + 提示 + 卡牌栏实时出现新卡 */
function unlockFromDrop(type, auto) {
  const lv = PLANT_UNLOCK_LEVEL[type] || 1;
  if (lv > getUnlockedLevel()) setUnlockedLevel(lv);
  if (game && lv > game.unlockedLevel) game.unlockedLevel = lv; // 同步本局：卡牌栏立刻出现新卡
  sfx.sunCollected();
  showToast(auto ? `${PLANTS[type].name} 已自动加入卡组` : `🎉 解锁新植物：${PLANTS[type].name}，已加入卡组`);
  updateCards();
}

function initMowers() {
  for (let r = 0; r < GRID_ROWS; r++) {
    const m = buildMowerModel();
    m.position.set(-0.7, 0, r + 0.5);
    m.rotation.y = Math.PI / 2;
    scene.add(m);
    entities.mowers.push({ model: m, row: r });
  }
}

/* ---- 事件消费 ---- */
function consumeEvents() {
  for (const ev of game.events) {
    switch (ev.type) {
      case 'plant': {
        const p = game.plants.find(x => x.id === ev.id);
        if (p) spawnPlantView(p);
        stats.totalPlants++;
        sfx.plant();
        break;
      }
      case 'plantRemoved': removePlantView(ev.id); break;
      case 'zombieSpawned': {
        const z = game.zombies.find(x => x.id === ev.id);
        if (z) spawnZombieView(z, ev.fromGrave);
        // 图鉴：首次遭遇的僵尸类型记入档案（ev.type 被事件名覆盖，从实体上取真实类型）
        if (z && !stats.zombiesSeen[z.type]) { stats.zombiesSeen[z.type] = 1; statsDirty = true; }
        break;
      }
      case 'zombieDied': {
        // 事件 type 字段被事件名占用（见 GAME.md 铁律），僵尸品种要从视图实体上取
        const ve = entities.zombies.get(ev.id);
        const ztype = ve && ve.data ? ve.data.type : null;
        removeZombieView(ev.id, true);
        stats.kills++;
        earnCoins(COIN_REWARD[ztype] || (ZOMBIES[ztype]?.boss ? 50 : 1)); // 首领击杀奖励独立提高
        checkAchievements();
        sfx.zombieDeath();
        break;
      }
      case 'zombieRage': {
        const e = entities.zombies.get(ev.id);
        if (e && e.model.userData.paper) e.model.userData.paper.visible = false;
        break;
      }
      case 'sunSpawned': {
        // 取还没有视图的那颗阳光，避免同帧多颗时视图错位产生"看得见点不着"的孤儿阳光
        const s = game.suns.find(x => !entities.suns.has(x.id));
        if (s) spawnSunView(s);
        // 向日葵产的阳光：本体做一个"抛"的动作（后仰再向前甩头）
        if (!ev.fromSky) {
          const col = Math.floor(ev.x), row = Math.floor(ev.z);
          const pe = [...entities.plants.values()].find(x => x.data.type === 'sunflower' && x.data.row === row && x.data.col === col);
          if (pe) pe.throwT = 0.5;
        }
        break;
      }
      case 'sunCollected': removeSunView(ev.id); stats.totalSun++; sfx.sunCollected(); break; // 3号窗：叮声+泛音尾音
      case 'sunExpired': removeSunView(ev.id); break;
      case 'coinDrop': spawnCoinView(ev); break; // 金盏花产金币：弹金币动画，约1.2秒后自动入账
      case 'cardDrop': {
        const d = game.cardDrops.find(x => x.id === ev.id);
        if (d) spawnCardDropView(d);
        break;
      }
      case 'cardCollected': {
        removeCardDropView(ev.id);
        unlockFromDrop(ev.plant, ev.auto);
        break;
      }
      case 'peaShot': {
        const pr = ev.projectile;
        if (pr) {
          const m = acquirePeaModel(pr.slow);
          m.position.set(pr.x, 0.75, pr.row + 0.5);
          entities.peas.push({ model: m, ref: pr });
        }
        if (pr && pr.src === 'fireflower') spawnFlameJet(ev.col, ev.row); // 喷火特效：长度与真实攻击距离一致
        sfx.shoot(ev.snow);
        break;
      }
      case 'peaHit': {
        // 音效分层：护甲僵尸金属叮声，其余血肉命中；冰豆另有高频碎冰声
        const z = game.zombies.find(x => x.id === ev.id);
        if (z && (z.type === 'cone' || z.type === 'bucket' || z.type === 'football')) sfx.armor();
        else sfx.hit(ev.snow);
        // 受击闪白：短暂换成白色材质再换回，让玩家看得出打中了
        const e = entities.zombies.get(ev.id);
        if (e) e.flashT = 0.12;
        // 伤害飘字
        if (e) spawnDmgText(e.model.position, ev.dmg, ev.snow ? '#8fd4ff' : '#d7ffb0');
        break;
      }
      case 'zombieBite': {
        // 僵尸咬一口：本体前扑一下，被啃的植物抖一抖，配咬合音
        sfx.bite();
        const e = entities.zombies.get(ev.id);
        if (e) e.attackT = 0.4;
        const z = game.zombies.find(x => x.id === ev.id);
        if (z && z.eating) {
          const pe = entities.plants.get(z.eating.id);
          if (pe) pe.shakeT = 0.3;
        }
        break;
      }
      case 'explosion': sfx.explode(); spawnBoom(ev.col + 0.5, ev.row + 0.5, ev.radius); break;
      case 'plantCrushed': {
        // 巨人踩扁植物：闷响 + 被砸的植物抖一下（随后 plantRemoved 收走视图）
        sfx.crush();
        const pe = entities.plants.get(ev.id);
        if (pe) pe.shakeT = 0.3;
        break;
      }
      case 'mowerGo': sfx.mower(); break;
      case 'chomp': sfx.gulp(); break; // 食人花吞下僵尸：短促下滑吞咽声（此前该事件无处理，静默失效）
      case 'waveStart': {
        sfx.wave(ev.bigWave); showWaveBanner(ev);
        // 3号窗：配乐强度随波次推进，大潮/Boss波切低音压迫层并配巨人低吼
        const b = ensureBGM();
        if (b) {
          const prog = Math.max(0, Math.min(1, ev.index / Math.max(1, (ev.total || 1) - 1)));
          b.setIntensity(Math.min(1, 0.38 + prog * 0.62), { boss: !!ev.bigWave });
          bgmCalm = false;
        }
        if (ev.bigWave) sfx.giantBossRoar();
        break;
      }
      case 'cherryFuse': break;
      case 'tutorialStep': syncTutorial(); break;
      case 'tutorialProgress': syncTutorial(); break;
      case 'tutorialHint': showToast(ev.message || '跟随金色高亮完成当前步骤。'); break;
      case 'tutorialDone': {
        localStorage.setItem(SAVE_KEY + '-tutorial', '1');
        syncTutorial();
        showToast(ev.skipped ? '教程已跳过，僵尸马上就来！' : '教程完成！僵尸马上就来，守住花园！');
        break;
      }
      case 'hint': {
        const hints = {
          needShooter: '僵尸逼近！这一行需要射手防守',
          bigWave: '大潮将至！趁喘息补种防线',
        };
        if (hints[ev.key]) showToast(hints[ev.key]);
        break;
      }
      case 'growthLevelUp': {
        // 击杀熟练度只更新图鉴记录，不改变本局战斗属性，顺手落盘
        sfx.win();
        showToast(`📖 ${PLANTS[ev.plantType].name}熟练度达到 Lv${ev.level}，已记录到图鉴`);
        statsDirty = true;
        break;
      }
      case 'gameOver': onGameOver(ev); break;
    }
  }
  game.events.length = 0;
}

/* 伤害飘字：把世界坐标投到屏幕上，CSS 动画上飘淡出 */
function spawnDmgText(worldPos, dmg, color, label) {
  if (!dmg && !label) return;
  const v = worldPos.clone();
  v.y += 1.4;
  v.project(camera);
  if (v.z > 1) return;
  const el = document.createElement('div');
  el.className = 'dmg-float';
  el.textContent = label || `-${Math.round(dmg)}`;
  el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  if (color) el.style.color = color;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 800);
}

/* 爆炸特效（简单膨胀方块环，带寿命回收） */
const booms = [];
function spawnBoom(x, z, radius) {
  const g = new THREE.Group();
  const n = radius > 0 ? 10 : 6;
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(boxGeo, mat(i % 2 ? 0xff7043 : 0xffca28, { emissive: 0xff7043, eIntensity: 0.8 }));
    const a = (i / n) * Math.PI * 2;
    m.position.set(x + Math.cos(a) * 0.3, 0.4, z + Math.sin(a) * 0.3);
    m.scale.setScalar(0.3);
    m.userData.v = new THREE.Vector3(Math.cos(a) * (1.5 + radius), 2.5 + Math.random(), Math.sin(a) * (1.5 + radius));
    m.userData.life = 1.2; // 明确寿命，到期必回收
    g.add(m);
    scene.add(m);
    booms.push(m);
  }
}

/* 烈焰花喷火特效：Kenney Particle Pack（CC0）贴图粒子火焰，长度=真实攻击距离（火球可达整行前方），宽度≈车道宽 */
const flameTextures = {}; // 共享贴图缓存：只加载一次，不随单次特效销毁
let flameTexLoader = null;
function getFlameTexture(name) {
  if (!flameTextures[name]) {
    if (!flameTexLoader) flameTexLoader = new THREE.TextureLoader();
    const t = flameTexLoader.load(`vendor/particles/${name}.png`);
    t.colorSpace = THREE.SRGBColorSpace;
    flameTextures[name] = t;
  }
  return flameTextures[name];
}
/* 燃烧表现：灼烧中僵尸身上的火焰精灵（Kenney 贴图，与喷火特效同源），移除时清理材质但不 dispose 共享贴图 */
function detachBurnFx(e) {
  if (e.burnFxGroup) {
    e.burnFxGroup.parent?.remove(e.burnFxGroup);
    e.burnFx.forEach(f => f.s.material.dispose());
    e.burnFx = null; e.burnFxGroup = null;
  }
}
function spawnFlameJet(col, row) {
  const startX = col + 0.55;
  const len = Math.max(1.2, GRID_COLS + 1.5 - startX); // 与弹道一致：可达整行前方
  const group = new THREE.Group();
  group.position.set(startX, 0.75, row + 0.5);
  const sprites = [];
  const N = 24; // 沿程火舌粒子，总量可控（单次特效≈32 个精灵）
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1); // 0=花头 1=最大射程：沿程缩小变淡，模拟火焰锥形
    const isCore = i % 3 === 2; // 加法混合密实火团做炽热内核，火舌贴图做外焰
    const mat = new THREE.SpriteMaterial({
      map: getFlameTexture(isCore ? 'fire_01' : `flame_0${1 + (i % 4)}`),
      // 颜色乘数>1：普通混合下输出更饱和的火焰橙，避免白色贴图显灰
      color: isCore
        ? new THREE.Color(1.6, 0.75, 0.12)
        : new THREE.Color(1.8, 1.1, 0.25).lerp(new THREE.Color(1.6, 0.35, 0.05), Math.min(1, t * 1.2)),
      transparent: true,
      opacity: isCore ? 0.65 - t * 0.25 : 1.0 - t * 0.25, // 内核低透明度叠加成光柱；外焰普通混合保证亮草坪上可见
      blending: isCore ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      rotation: Math.random() * Math.PI * 2,
    });
    const sp = new THREE.Sprite(mat);
    const s = (isCore ? 1.5 : 2.1 - t * 1.1) * (0.85 + Math.random() * 0.3);
    sp.position.set(t * len + (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.5);
    sp.scale.set(s, s, 1);
    sp.userData = { baseX: sp.position.x, baseY: sp.position.y, baseS: s, baseO: mat.opacity, phase: Math.random() * Math.PI * 2, t };
    group.add(sp);
    sprites.push(sp);
  }
  // 花头光斑：增强喷出感
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getFlameTexture('light_01'), color: 0xffb74d, transparent: true, opacity: 1.0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.scale.set(2.2, 2.2, 1);
  group.add(glow);
  // 花头爆团：喷出瞬间的火团
  const burst = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getFlameTexture('fire_01'), color: 0xffb74d, transparent: true, opacity: 1.0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  burst.scale.set(1.6, 1.6, 1);
  group.add(burst);
  scene.add(group);
  entities.flames.push({ group, sprites, glow, burst, len, life: 0.55, max: 0.55 });
}

/* 波次横幅 */
let bannerT = 0;
function showWaveBanner(ev) {
  const b = $('wave-banner');
  b.textContent = ev.bossName ? `首领来袭 · ${ev.bossName}` : ev.bigWave ? '最后一波大潮！' : `第 ${ev.index + 1} 波`;
  b.style.opacity = '1';
  bannerT = 2.2;
}

/* ---- 指针交互 ---- */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const lawnPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function pointerNDC(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  if (fsState === 2) {
    // 画布被CSS顺时针转了90°：把屏幕坐标反变换回画布坐标
    const lx = e.clientY - rect.top;
    const ly = rect.width - (e.clientX - rect.left);
    pointer.x = (lx / rect.height) * 2 - 1;
    pointer.y = -(ly / rect.width) * 2 + 1;
  } else {
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }
}

function pointerToLawn(e) {
  pointerNDC(e);
  raycaster.setFromCamera(pointer, camera);
  const pt = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(lawnPlane, pt)) return null;
  const col = Math.floor(pt.x), row = Math.floor(pt.z);
  if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) return null;
  return { row, col, world: pt };
}

function collectSunsNear(e, radius) {
  // 收集点击/划过位置附近的所有阳光：按落点水平距离算，radius=1.5约覆盖3×3格
  pointerNDC(e);
  raycaster.setFromCamera(pointer, camera);
  const pt = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(lawnPlane, pt)) {
    // 没打到草地（点到天上了）：取射线前方一点近似
    pt.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, 8);
  }
  const ids = [];
  for (const [id, e2] of entities.suns) {
    const p = e2.model.position;
    // 地面投影距离 + 射线最近距离（二取一）：天降阳光半空中也点得中、划得中
    const ground = Math.hypot(p.x - pt.x, p.z - pt.z);
    const onRay = raycaster.ray.distanceToPoint(p);
    if (ground < radius || onRay < radius) ids.push(id);
  }
  for (const id of ids) game.collectSun(id);
  return ids.length;
}

/* 拾取点击位置附近的掉落解锁卡：按射线最近距离判定（卡片浮在半空） */
function collectCardsNear(e, radius) {
  if (entities.cardDrops.size === 0) return 0;
  pointerNDC(e);
  raycaster.setFromCamera(pointer, camera);
  const ids = [];
  for (const [id, e2] of entities.cardDrops) {
    if (raycaster.ray.distanceToPoint(e2.model.position) < radius) ids.push(id);
  }
  for (const id of ids) game.collectCardDrop(id);
  return ids.length;
}

renderer.domElement.addEventListener('pointermove', e => {
  if (!game || game.state !== 'playing') { hoverTile.visible = false; updateRangePreview(null); return; }
  const hit = pointerToLawn(e);
  if (hit && (selectedCard || shovelMode)) {
    hoverTile.visible = true;
    hoverTile.position.set(hit.col + 0.5, 0.02, hit.row + 0.5);
    hoverTile.material.color.set(shovelMode ? 0xff5252 : 0xfff176);
  } else hoverTile.visible = false;
  updateRangePreview(hit); // 范围类植物：悬停显示真实攻击范围
});

/* 双指捏合缩放 + 双指拖动调视角；🔒锁定后不可调 */
const activePointers = new Map();
let pinch = null;
let midDrag = null; // 电脑版：按住鼠标中键拖动旋转视角
let camLocked = localStorage.getItem('vg_cam_locked') === '1';
/* 教程期间视角冻结在标准机位：防止误触拖走视角跟不上教学（用户要求锁定在参考机位） */
function camFrozen() { return camLocked || !!(game && game.tutorial && !game.tutorial.done); }
function startPinch() {
  const pts = [...activePointers.values()];
  const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
  pinch = { d0: d, zoom0: view.zoom, mx0: (pts[0].x + pts[1].x) / 2, my0: (pts[0].y + pts[1].y) / 2 };
}
function updatePinch() {
  const pts = [...activePointers.values()];
  const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
  const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
  // 双指张开=拉近、捏合=推远（符合常见手游习惯）
  view.zoom = pinch.zoom0 * (pinch.d0 / d);
  // 跟手拖拽：手指往哪滑，画面就往哪走（上滑画面上移、右滑画面右移）
  let dx = mx - pinch.mx0, dy = my - pinch.my0;
  if (fsState === 2) { const t = dx; dx = dy; dy = -t; } // 强制横屏时屏幕轴与画布轴互换
  view.yaw -= dx * 0.0035;
  view.pitch -= dy * 0.0035;
  pinch.mx0 = mx; pinch.my0 = my;
  fitCamera();
}
renderer.domElement.addEventListener('wheel', e => {
  e.preventDefault();
  if (camFrozen()) return;
  view.zoom *= e.deltaY > 0 ? 1.08 : 0.926;
  fitCamera();
}, { passive: false });

// 拦掉浏览器中键默认行为（自动滚动等），避免干扰按住中键拖动旋转
renderer.domElement.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
renderer.domElement.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });

renderer.domElement.addEventListener('pointerdown', e => {
  if (e.button === 1) { // 电脑版：按住鼠标中键（滚轮键）拖动 = 旋转视角
    e.preventDefault();
    midDrag = { x: e.clientX, y: e.clientY };
    return;
  }
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (dragPlant && dragPlant.active) return; // 拖拽种植进行中：其他手指不触发种植/收阳光
  if (activePointers.size >= 2) { if (!camFrozen()) startPinch(); return; }
  if (!game || game.state !== 'playing') return;
  sfx.ensure();
  dragging = true;
  // 掉落的解锁卡优先拾取（点击即收，与阳光同款手感）
  if (collectCardsNear(e, 1.3) > 0) return;
  // 选中卡片时种植优先；没种上（点到草地外或格子被占）就顺手收一片阳光
  if (selectedCard) {
    const lawnHit = pointerToLawn(e);
    if (lawnHit) {
      // 用户拍板：点一下直接种，不要两段式确认（4号窗确认栏已撤）
      if (game.plant(selectedCard, lawnHit.row, lawnHit.col)) {
        selectedCard = null;
        updateCards();
        hoverTile.visible = false;
        updateRangePreview(null);
        return;
      }
      // 教程期间由状态机给出精确错误原因，避免叠加「格子被占」等误导性通用提示。
      if (!(game.tutorial && !game.tutorial.done)) showPlacementFeedback(selectedCard, lawnHit.row, lawnHit.col);
      collectSunsNear(e, 1.5);
      return;
    }
    collectSunsNear(e, 1.5);
    return;
  }
  // 点一下，附近一小片的阳光全收走
  if (collectSunsNear(e, 1.5) > 0) return;
  const hit = pointerToLawn(e);
  if (!hit) return;
  if (shovelMode) {
    if (game.shovel(hit.row, hit.col)) sfx.shovel();
    shovelMode = false;
    $('shovel').classList.remove('active');
    hoverTile.visible = false;
    return;
  }
});

// 手指按住划过的地方，阳光也收走；双指捏合时走调视角逻辑
renderer.domElement.addEventListener('pointermove', e => {
  if (midDrag) { // 电脑版中键拖拽旋转：跟手方向与双指拖拽一致
    if (!camFrozen()) {
      let dx = e.clientX - midDrag.x, dy = e.clientY - midDrag.y;
      if (fsState === 2) { const t = dx; dx = dy; dy = -t; } // 强制横屏时屏幕轴与画布轴互换
      view.yaw -= dx * 0.0035;
      view.pitch -= dy * 0.0035;
      fitCamera();
    }
    midDrag = { x: e.clientX, y: e.clientY };
    return;
  }
  if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && activePointers.size >= 2) { updatePinch(); return; }
  if (dragging && game && game.state === 'playing') collectSunsNear(e, 0.9);
});
const stopDrag = e => {
  midDrag = null;
  if (e && e.pointerId != null) activePointers.delete(e.pointerId);
  if (activePointers.size < 2) pinch = null;
  dragging = activePointers.size > 0;
};
renderer.domElement.addEventListener('pointerup', stopDrag);
renderer.domElement.addEventListener('pointerleave', stopDrag);
renderer.domElement.addEventListener('pointercancel', stopDrag);

$('shovel').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  shovelMode = !shovelMode;
  selectedCard = null;
  updateCards();
  $('shovel').classList.toggle('active', shovelMode);
});

/* ---- 暂停 / 继续 ---- */
function pauseGame() {
  if (!game || game.state !== 'playing') return;
  paused = true;
  saveRun(); // 暂停即存档，关页面也不丢
  if (bgm) bgm.pause(); // 3号窗：配乐淡出（不挂起共享上下文，音效仍可用）
  $('pause-panel').style.display = 'flex';
}
function resumeGame() {
  paused = false;
  if (bgm) bgm.resume();
  $('pause-panel').style.display = 'none';
}
$('btn-pause').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  if (paused) resumeGame(); else pauseGame();
});
$('btn-resume').addEventListener('click', () => { sfx.click(); resumeGame(); });
$('btn-pause-restart').addEventListener('click', () => {
  sfx.click();
  paused = false;
  $('pause-panel').style.display = 'none';
  saveStore.clearRun();
  startGame(false);
});
// 回主菜单：保留残局，回开始面板可「继续上局」
$('btn-pause-menu').addEventListener('click', () => {
  sfx.click();
  paused = false;
  inMenu = true;
  saveRun();
  if (bgm) bgm.stopBGM();
  $('pause-panel').style.display = 'none';
  showStartPanel();
});

// 相机键：点一下锁定视角（🔒），再点一下恢复自由拖动（🎥）
function syncCamBtn() {
  const btn = $('btn-cam');
  btn.textContent = camLocked ? '🔒' : '🎥';
  btn.title = camLocked ? '解锁视角拖动' : '锁定视角';
  btn.classList.toggle('active', camLocked);
}
$('btn-cam').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  camLocked = !camLocked;
  localStorage.setItem('vg_cam_locked', camLocked ? '1' : '0');
  syncCamBtn();
});
syncCamBtn();

/* 全屏三态：普通 → 全屏 → 全屏+强制横屏 → 普通
   强制横屏先试系统锁屏（安卓全屏下可用），锁不了就用CSS把画面转90°，竖屏浏览器也横着玩 */
function syncFsBtn() {
  const btn = $('btn-fs');
  btn.textContent = fsState === 0 ? '⛶' : fsState === 1 ? '⤢' : '📱';
  btn.title = fsState === 0 ? '全屏' : fsState === 1 ? '强制横屏' : '退出全屏';
}
function applyViewport() {
  camera.aspect = effW() / effH();
  camera.updateProjectionMatrix();
  renderer.setSize(effW(), effH());
  fitCamera();
}
$('btn-fs').addEventListener('click', async () => {
  sfx.ensure(); sfx.click();
  const doc = document;
  if (fsState === 0) {
    const el = doc.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) { try { await req.call(el); } catch (e) { /* 用户拒绝或受限 */ } }
    fsState = 1;
  } else if (fsState === 1) {
    let locked = false;
    try {
      if (screen.orientation && screen.orientation.lock) { await screen.orientation.lock('landscape'); locked = true; }
    } catch (e) { /* 不支持或被拒 */ }
    if (!locked) document.documentElement.classList.add('vg-force-ls');
    fsState = 2;
  } else {
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* 忽略 */ }
    document.documentElement.classList.remove('vg-force-ls');
    try { (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc); } catch (e) { /* 忽略 */ }
    fsState = 0;
  }
  applyViewport();
  syncFsBtn();
});
document.addEventListener('fullscreenchange', () => {
  const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
  if (!isFs && fsState !== 0) {
    // 系统层面退出了全屏（如Esc），状态归零
    fsState = 0;
    document.documentElement.classList.remove('vg-force-ls');
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* 忽略 */ }
    applyViewport();
    syncFsBtn();
  }
});
syncFsBtn();

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') { selectedCard = null; shovelMode = false; $('shovel').classList.remove('active'); updateCards(); hoverTile.visible = false; updateRangePreview(null); }
  // P 键快捷暂停/继续（电脑端顺手）
  if ((e.key === 'p' || e.key === 'P') && game && game.state === 'playing') { paused ? resumeGame() : pauseGame(); }
});

window.addEventListener('resize', () => {
  applyViewport();
});

/* ---- HUD ---- */
function updateHUD() {
  sunCountEl.textContent = game.sun;
  const prog = game.progress();
  let waveText = `${levelDisplayName(currentLevel)} ${prog.wave}/${prog.total}`;
  if (game.state === 'playing') {
    if (game.waveSpawning) {
      waveText += ' · 进攻中';
    } else if (!(game.tutorial && !game.tutorial.done)) {
      const secs = game.preWave > 0 ? game.preWave : Math.max(0, game.waveTimer);
      waveText += ` · ${Math.max(0, Math.ceil(secs))}秒后`;
    }
  }
  waveLabelEl.textContent = waveText;
  waveFillEl.style.width = `${(prog.wave / prog.total) * 100}%`;
  /* 3号窗：进攻波结束回落到平静层（需场上僵尸清空，仅生成队列空不算） */
  if (!bgmCalm && game.state === 'playing' && !game.waveSpawning && game.zombies.length === 0) {
    const b = ensureBGM();
    if (b) b.setIntensity(0.08, { boss: false });
    bgmCalm = true;
  }
  updateCards();
  syncTutorial();
}

/* ---- 开始 / 结算 ---- */
function startGame(resume, levelIndex) {
  overlay.style.display = 'none';
  inMenu = false; // 离开菜单，逻辑恢复步进
  /* 3号窗：进入战斗即开动态BGM（用户手势上下文内，符合自动播放策略）；天幕音乐播放中则让位 */
  const b = ensureBGM();
  if (b && !tianmuMusicActive()) b.startBGM().catch(() => { /* 音频被浏览器拦截时静默降级 */ });
  // 开场过渡：准备迎战横幅，给玩家1.6秒布防缓冲提示
  const bb = $('wave-banner');
  bb.textContent = '准备迎战！';
  bb.style.opacity = '1';
  bannerT = 1.6;
  // 清场
  for (const e of entities.plants.values()) releaseVoxelModel('plants', e.data.type, e.model);
  for (const e of entities.zombies.values()) { detachBurnFx(e); releaseVoxelModel('zombies', e.data.type, e.model); }
  for (const e of entities.suns.values()) scene.remove(e.model);
  for (const p of entities.peas) releasePeaModel(p.model, p.ref.slow);
  for (const m of entities.mowers) scene.remove(m.model);
  entities.plants.clear(); entities.zombies.clear(); entities.suns.clear();
  for (const e of entities.cardDrops.values()) { scene.remove(e.model); e.model.material.map.dispose(); e.model.material.dispose(); }
  entities.cardDrops.clear();
  for (const e of entities.coins.values()) scene.remove(e.model);
  entities.coins.clear();
  entities.peas.length = 0; entities.mowers.length = 0;
  dyingList.length = 0;

  if (resume) {
    // 续档：关卡序号与难度档以进行中存档为准
    const d = saveStore.loadRun();
    if (d && d.level != null) currentLevel = d.level;
    if (d && d.difficulty && DIFFICULTIES[d.difficulty]) currentDifficulty = d.difficulty;
  } else if (levelIndex != null) {
    currentLevel = levelIndex;
  }
  // 商店：新开局时消耗品自动生效一次（用掉即减）；续档不重复生效
  let extraSun = 0, coinMult = 1;
  const usedItems = [];
  if (!resume) {
    if (stats.shop.sunPack > 0) { stats.shop.sunPack--; extraSun += 75; usedItems.push('阳光启动包 +75阳光'); }
    if (stats.shop.coinCard > 0) { stats.shop.coinCard--; coinMult = 2; usedItems.push('金币翻倍卡（本次胜利金币×2）'); }
    if (usedItems.length) { statsDirty = false; saveStats(); }
  }
  game = new Game({
    levelIndex: currentLevel,
    tutorial: !localStorage.getItem(SAVE_KEY + '-tutorial'),
    unlockedLevel: getUnlockedLevel(),
    growth: stats.growth,
    extraSun,
    sunBonus: (stats.shop.sunflowerUp || 0) * 2,
    dmgBonus: (stats.shop.shooterUp || 0) * 1,
    difficulty: currentDifficulty, // 新局用选关难度，续档沿用残局难度
    upgrades: stats.plantLevels, // 加点档：与存档共享引用
  });
  game.coinMult = coinMult;
  if (game.tutorial) resetView(); // 教程开局回到标准机位并全程冻结（参考机位见开发者模式相机XYZ）
  if (usedItems.length) showToast(`已使用：${usedItems.join('、')}`);
  // 战场系统：按本关场地重建世界（地形/天空/光照/墓碑）
  buildWorld(game.battlefield, game.graves);
  if (resume) restoreProgress();
  initMowers();
  updateHUD();
  syncTutorial();
  // 进场提示：本关战场的专属规则（可感知场地差异）
  showToast(BATTLEFIELDS[game.battlefield].tip);
  if (!localStorage.getItem(SAVE_KEY + '-hint')) {
    hintEl.style.opacity = '1';
    setTimeout(() => { hintEl.style.opacity = '0'; localStorage.setItem(SAVE_KEY + '-hint', '1'); }, 7000);
  }
}

function onGameOver(ev) {
  const lvName = levelDisplayName(currentLevel);
  let rewardText = '';
  if (ev.win) {
    stats.wins++;
    stats.bestWave = Math.max(stats.bestWave, game.level.waves.length);
    // 通关金币奖励：基础 30+关卡×10，金币翻倍卡生效时×2
    const base = victoryCoins(currentLevel);
    const mult = game.coinMult || 1;
    const gained = base * mult;
    earnCoins(gained);
    rewardText = mult > 1 ? `｜通关奖励 +${gained} 金币（翻倍卡×2）` : `｜通关奖励 +${gained} 金币`;
    /* 成长体系：首通1/2/3点；普通关重复1/1/2点；最终Boss重复2/3/4点；广告奖励参数预留2倍 */
    const diffKey = game.difficulty || 'normal';
    const clearKey = `${currentLevel}:${diffKey}`;
    const clearedBefore = !!stats.levelClears[clearKey];
    const pts = pointsForWin(currentLevel, diffKey, clearedBefore, 1); // 1=不看广告；未来已验证奖励回调可传2倍
    if (pts > 0) {
      stats.pointsEarned += pts;
      stats.levelClears[clearKey] = true;
      rewardText += `｜🌱 +${pts} 属性点`;
    } else if (currentLevel >= 3) {
      stats.levelClears[clearKey] = true; // 重复通关也记入通关记录（解锁更高难度用）
      rewardText += '｜🌱 重复通关，本局不发点';
    }
    // 里程碑：全部普通/困难/噩梦通关一次性奖励
    const allCleared = (diff) => LEVELS.every((_, i) => stats.levelClears[`${i}:${diff}`]);
    for (const d of ['normal', 'hard', 'nightmare']) {
      if (!stats.milestones[d] && allCleared(d)) {
        stats.milestones[d] = true;
        stats.pointsEarned += POINT_MILESTONES[d];
        showToast(`🌱 里程碑达成：${DIFFICULTIES[d].name}难度全通关 +${POINT_MILESTONES[d]} 属性点`);
      }
    }
    if (bgm) bgm.stopBGM(); // 3号窗：结算先淡出配乐
    sfx.victory();
    // 解锁下一关
    const next = currentLevel + 1;
    if (next < LEVELS.length && next + 1 > getUnlockedLevel()) setUnlockedLevel(next + 1);
    pendingNext = next < LEVELS.length ? next : null;
  } else {
    stats.bestWave = Math.max(stats.bestWave, game.progress().wave);
    if (bgm) bgm.stopBGM();
    sfx.defeat();
    pendingNext = null;
  }
  checkAchievements();
  statsDirty = false;
  saveStats();
  saveStore.clearRun();
  syncTutorial();
  // 战斗统计：击杀数、用时、消耗阳光（来自 core 事件，缺省回退当前局字段）
  const kills = ev.kills ?? game.kills ?? 0;
  const secs = Math.floor(ev.time ?? game.time ?? 0);
  const timeText = `${Math.floor(secs / 60)}分${secs % 60}秒`;
  const spent = ev.sunSpent ?? game.sunSpent ?? 0;
  const statText = `击退 ${kills} 只僵尸 · 用时 ${timeText} · 消耗阳光 ${spent}${rewardText}｜持有 ${stats.coins} 金币`;
  setTimeout(() => {
    overlay.style.display = 'flex';
    if (ev.win && currentLevel === LEVELS.length - 1) {
      beatAdventure = true; // 冒险模式通关结局
      $('panel-title').textContent = '🎉 冒险模式通关！';
      $('panel-sub').textContent = `恭喜！${LEVELS.length} 关全部守住，花园安全了（${statText}）`;
      $('btn-start').textContent = '回到冒险地图';
      return;
    }
    $('panel-title').textContent = ev.win ? `${lvName} · 花园守住了！` : `${lvName} · 僵尸吃掉了你的脑子…`;
    $('panel-sub').textContent = ev.win
      ? (pendingNext != null
        ? `全部 ${game.level.waves.length} 波僵尸都被击退，解锁${levelDisplayName(pendingNext)}（${statText}）`
        : `全部 ${game.level.waves.length} 波僵尸都被击退，${LEVELS.length} 关全部通关！（${statText}）`)
      : `坚持到第 ${game.progress().wave} 波 · ${statText}`;
    $('btn-start').textContent = ev.win
      ? (pendingNext != null ? `进入${levelDisplayName(pendingNext)}` : '再打一遍')
      : '再试一次';
  }, 1200);
}

/* ---- 进行中存档（关页面再进不丢） ---- */
function saveRun() {
  if (!game || game.state !== 'playing') return;
  const data = {
    level: currentLevel,
    difficulty: game.difficulty || 'normal', // 残局难度档（续档沿用）
    sun: game.sun,
    waveIndex: game.waveIndex,
    waveTimer: game.waveTimer,
    time: game.time,
    mowers: game.mowers.map(m => ({ used: m.used })),
    cooldowns: game.cardCooldowns,
    plants: game.plants.map(p => ({ type: p.type, row: p.row, col: p.col, hp: p.hp, t: p.t, armed: p.armed, fusing: p.fusing, chewing: p.chewing, fireT: p.fireT, nextSun: p.nextSun, pendingShot: p.pendingShot || 0, regenT: p.regenT || 0, onBase: p.onBase || null })),
    zombies: game.zombies.map(z => ({ type: z.type, row: z.row, x: z.x, hp: z.hp, paperHp: z.paperHp, raging: z.raging, slowT: z.slowT, freezeT: z.freezeT || 0, speed: z.speed })),
    graves: game.graves || [],
    waveQueue: game.waveSpawning ? { t: game.waveSpawning.t, queue: game.waveSpawning.queue } : null,
    preWave: game.preWave || 0,
    tutorial: game.tutorial ? { step: game.tutorial.step, collected: game.tutorial.collected, done: game.tutorial.done, target: game.tutorial.target } : null,
  };
  saveStore.saveRun(data);
}
function restoreProgress() {
  const data = saveStore.loadRun();
  if (!data) return;
  saveStore.clearRun();
  game.sun = data.sun;
  game.waveIndex = data.waveIndex;
  game.waveTimer = data.waveTimer;
  game.time = data.time;
  data.mowers.forEach((m, i) => { if (game.mowers[i]) game.mowers[i].used = m.used; });
  for (const [k, v] of Object.entries(data.cooldowns || {})) game.cardCooldowns[k] = v;
  for (const p of data.plants) {
    const def = game.plantDef(p.type); // 含成长加成的耐久上限
    const np = {
      id: game.plantId++, type: p.type, row: p.row, col: p.col,
      hp: p.hp, maxHp: def.hp, t: p.t, fireT: p.fireT || 0,
      armed: p.armed, fusing: p.fusing, chewing: p.chewing || 0,
      nextSun: p.nextSun, pendingShot: p.pendingShot || 0, regenT: p.regenT || 0, onBase: p.onBase || null,
    };
    game.grid[p.row][p.col] = np;
    game.plants.push(np);
  }
  if (data.graves && data.graves.length) game.graves = data.graves.map(g => ({ row: g.row, col: g.col }));
  for (const z of data.zombies) {
    const nz = game.spawnZombie(z.type, z.row);
    Object.assign(nz, { x: z.x, hp: z.hp, paperHp: z.paperHp, raging: z.raging, slowT: z.slowT, freezeT: z.freezeT || 0, speed: z.speed });
    nz.row = z.row; // 夜晚墓碑钻出会改行，恢复时以存档为准
  }
  if (data.waveQueue) game.waveSpawning = { t: data.waveQueue.t, queue: data.waveQueue.queue };
  game.preWave = data.preWave || 0;
  // 掉落中的解锁卡不持久化：恢复时若已在等拾取（最终波已过、场上无僵尸），直接结算（解锁走结算兜底）
  if (data.waveIndex >= game.level.waves.length && game.zombies.length === 0) game.skipDrops = true;
  if (data.tutorial && game.tutorial) Object.assign(game.tutorial, data.tutorial);
  // 同步视图
  for (const p of game.plants) spawnPlantView(p);
  for (const z of game.zombies) spawnZombieView(z);
  game.events.length = 0;
}
window.addEventListener('beforeunload', () => { saveRun(); saveStatsIfDirty(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { saveRun(); saveStatsIfDirty(); } });

/* ---- 开始面板 ---- */
function showStartPanel() {
  inMenu = true; // 停在菜单：残局逻辑冻结，继续上局时再恢复
  const hasRun = !!saveStore.loadRun();
  if (!hasRun) currentLevel = Math.min(getUnlockedLevel() - 1, LEVELS.length - 1); // 无进行中存档时从最新解锁关开始
  overlay.style.display = 'flex';
  $('panel-title').textContent = '植物大战僵尸3d像素版';
  $('panel-sub').innerHTML = hasRun
    ? '检测到上一局的战场，可以接着打'
    : `${levelDisplayName(currentLevel)}：挡住 ${game ? game.level.waves.length : LEVELS[currentLevel].waves.length} 波僵尸<br>点击卡片选择植物，再点草地种下`;
  $('btn-start').textContent = hasRun ? '继续上局' : levelDisplayName(currentLevel) + ' 开打';
  $('btn-restart').style.display = hasRun ? 'inline-block' : 'none';
  $('panel-coins').textContent = `💰 ${stats.coins} 金币 · 🌱 ${availablePoints()} 点 · 🏆 ${stats.achievements.length}/${ACHIEVEMENTS.length} 成就`;
}
$('btn-start').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  if (beatAdventure && pendingNext == null) { beatAdventure = false; showLevelPanel(); return; } // 通关结局：回冒险地图
  if (pendingNext != null) { const n = pendingNext; pendingNext = null; startGame(false, n); return; }
  const hasRun = !!saveStore.loadRun();
  startGame(hasRun);
});
$('btn-restart').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  saveStore.clearRun();
  startGame(false);
});

/* ---- 冒险模式地图：20关蛇形路线，逐关解锁 ---- */
/* ---- 程序化动态冒险地图：手绘地貌、石板路线与环境动画 ---- */
function installAdventureMapArt() {
  const host = $('adventure-map');
  if (!host || host.dataset.artReady) return;
  host.dataset.artReady = '1';
  const canvas = document.createElement('canvas');
  canvas.className = 'adventure-world-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.insertBefore(canvas, host.firstChild);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  const W=1000,H=1500, terrain=document.createElement('canvas');
  terrain.width=W; terrain.height=H;
  const g=terrain.getContext('2d');
  let width=0,height=0,dpr=1,raf=0,last=0;
  const rand=(seed)=>{let n=seed>>>0;return()=>((n=(n*1664525+1013904223)>>>0)/4294967296);};
  const rnd=rand(20261217), path=MAP_NODES.map(([x,y])=>[x*10,y*15]);
  function line(c,pts){c.beginPath();c.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];c.quadraticCurveTo(a[0],a[1],(a[0]+b[0])/2,(a[1]+b[1])/2);}c.lineTo(pts[pts.length-1][0],pts[pts.length-1][1]);}
  function tree(x,y,s){g.save();g.translate(x,y);g.scale(s,s);g.fillStyle='rgba(4,18,13,.3)';g.beginPath();g.ellipse(4,13,24,12,0,0,Math.PI*2);g.fill();g.fillStyle='#594b35';g.fillRect(-3,-2,7,18);[[-10,-7,17,'#244a37'],[8,-12,18,'#315d3d'],[-1,-20,17,'#3b7047'],[13,1,12,'#426f45']].forEach(([x,y,r,c])=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();});g.fillStyle='rgba(174,197,119,.25)';g.beginPath();g.arc(-7,-23,7,0,Math.PI*2);g.fill();g.restore();}
  function flower(x,y,s,h){g.save();g.translate(x,y);g.scale(s,s);g.strokeStyle='#557e43';g.lineWidth=2;g.beginPath();g.moveTo(0,0);g.lineTo(0,9);g.stroke();for(let i=0;i<5;i++){const a=i*Math.PI*2/5;g.fillStyle='hsl('+h+',65%,68%)';g.beginPath();g.arc(Math.cos(a)*5,Math.sin(a)*5,3.2,0,Math.PI*2);g.fill();}g.fillStyle='#f4d477';g.beginPath();g.arc(0,0,3,0,Math.PI*2);g.fill();g.restore();}
  function build(){
    const bg=g.createLinearGradient(0,0,W,H);bg.addColorStop(0,'#294c3b');bg.addColorStop(.48,'#1d4939');bg.addColorStop(1,'#17392f');g.fillStyle=bg;g.fillRect(0,0,W,H);
    for(let i=0;i<30;i++){const x=rnd()*W,y=rnd()*H,rx=80+rnd()*150,ry=70+rnd()*125,gr=g.createRadialGradient(x,y,4,x,y,Math.max(rx,ry));gr.addColorStop(0,i%2?'rgba(137,157,91,.16)':'rgba(202,170,103,.12)');gr.addColorStop(1,'rgba(20,48,35,0)');g.fillStyle=gr;g.beginPath();g.ellipse(x,y,rx,ry,rnd(),0,Math.PI*2);g.fill();}
    for(let j=0;j<14;j++){const y=50+j*108;g.beginPath();g.moveTo(-80,y);g.bezierCurveTo(240,y-85,610,y+95,1080,y-35);g.strokeStyle='rgba(190,190,132,.08)';g.lineWidth=2;g.stroke();}
    // 左上池塘
    g.save();g.translate(165,260);g.rotate(-.24);g.fillStyle='rgba(9,26,22,.4)';g.beginPath();g.ellipse(0,0,105,72,0,0,Math.PI*2);g.fill();const water=g.createRadialGradient(-28,-24,8,0,0,112);water.addColorStop(0,'#5c9b83');water.addColorStop(.7,'#326f65');water.addColorStop(1,'#214b43');g.fillStyle=water;g.beginPath();g.ellipse(0,-7,99,65,0,0,Math.PI*2);g.fill();g.strokeStyle='rgba(193,211,153,.4)';g.lineWidth=3;g.stroke();g.restore();
    // 右侧古代花园遗迹
    for(let i=0;i<5;i++){const x=820+(i%2)*42,y=440+Math.floor(i/2)*42;g.fillStyle='rgba(9,24,18,.4)';g.fillRect(x+5,y+7,25,30);g.fillStyle='#a18d65';g.fillRect(x,y,24,28);g.fillStyle='rgba(238,218,165,.3)';g.fillRect(x+3,y+3,5,20);}
    g.strokeStyle='rgba(218,196,142,.28)';g.lineWidth=7;g.beginPath();g.arc(855,495,78,Math.PI*1.05,Math.PI*1.85);g.stroke();
    for(let i=0;i<78;i++){const x=rnd()*W,y=rnd()*H;if(Math.min(...path.map(p=>Math.hypot((p[0]-x)*.72,p[1]-y)))<67)continue;tree(x,y,.5+rnd()*.65);}
    // 20关蜿蜒石板路
    line(g,path);g.lineCap='round';g.lineJoin='round';g.strokeStyle='rgba(5,20,15,.5)';g.lineWidth=94;g.stroke();
    line(g,path);g.strokeStyle='#756b4c';g.lineWidth=80;g.stroke();
    line(g,path);g.strokeStyle='#b19a69';g.lineWidth=68;g.stroke();
    line(g,path);g.strokeStyle='#d0b77d';g.lineWidth=56;g.stroke();
    for(let i=0;i<260;i++){const seg=rnd()*(path.length-1),t=rnd(),a=path[Math.floor(seg)],b=path[Math.min(path.length-1,Math.floor(seg)+1)],x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,side=rnd()>.5?1:-1;g.fillStyle=rnd()>.5?'rgba(73,72,49,.5)':'rgba(255,239,191,.35)';g.beginPath();g.ellipse(x+side*(35+rnd()*14),y+(rnd()-.5)*12,3+rnd()*5,2+rnd()*3,rnd(),0,Math.PI*2);g.fill();}
    for(let i=0;i<path.length-1;i++){const a=path[i],b=path[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.floor(len/24);for(let k=0;k<steps;k++){const t=(k+.35)/steps,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;g.save();g.translate(x,y);g.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]));g.fillStyle=k%2?'rgba(94,83,58,.18)':'rgba(255,239,191,.2)';g.fillRect(-5,-22,10,44);g.restore();}}
    for(let i=0;i<160;i++){const x=rnd()*W,y=rnd()*H;if(Math.min(...path.map(p=>Math.hypot((p[0]-x)*.72,p[1]-y)))<55)continue;flower(x,y,.45+rnd()*.7,[42,335,22][i%3]);}
    for(let i=0;i<22;i++){const x=30+rnd()*940,y=40+rnd()*1420;g.fillStyle='#d8b6a0';g.beginPath();g.ellipse(x,y,5,7,0,Math.PI,Math.PI*2);g.fill();g.fillStyle='#c9a58a';g.fillRect(x-5,y,10,5);}
    const vign=g.createRadialGradient(500,720,300,500,720,900);vign.addColorStop(0,'rgba(4,16,12,0)');vign.addColorStop(1,'rgba(4,16,12,.42)');g.fillStyle=vign;g.fillRect(0,0,W,H);
    [['SUNLIT GROVE',105,115],['ANCIENT RUINS',790,365],['MISTY POND',145,350],['THE OLD GARDEN',500,1390]].forEach(([t,x,y])=>{g.font='700 13px Georgia,serif';g.fillStyle='rgba(241,222,174,.48)';g.fillText(t,x,y);});
  }
  build();
  const motes=Array.from({length:52},()=>({x:rnd()*W,y:rnd()*H,r:1+rnd()*2,phase:rnd()*6.28,speed:.35+rnd()*.8}));
  const leaves=Array.from({length:14},()=>({x:rnd()*W,y:rnd()*H,rot:rnd()*6.28,speed:.25+rnd()*.45,size:3+rnd()*4}));
  const ripples=Array.from({length:5},(_,i)=>i/5*6.28);
  function resize(){const r=host.getBoundingClientRect();width=Math.max(1,r.width);height=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
  const ro=new ResizeObserver(resize);ro.observe(host);resize();
  function frame(ts){if(!width||!height){raf=requestAnimationFrame(frame);return;}const t=ts/1000,dt=Math.min(.04,(ts-last)/1000||.016);last=ts;ctx.setTransform(dpr*width/W,0,0,dpr*height/H,0,0);ctx.drawImage(terrain,0,0);
    for(const phase of ripples){const p=(t*.16+phase)%(Math.PI*2),r=12+p/(Math.PI*2)*58;ctx.strokeStyle='rgba(202,232,191,'+(.13*(1-p/(Math.PI*2)))+')';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(165,253,r,r*.56,-.24,0,Math.PI*2);ctx.stroke();}
    for(const m of motes){m.x+=Math.sin(t*m.speed+m.phase)*.18;m.y-=dt*(3+m.speed*5);if(m.y<-8)m.y=H+8;const glow=.35+.65*(.5+.5*Math.sin(t*2.2+m.phase));ctx.fillStyle='rgba(255,226,133,'+(.24*glow)+')';ctx.beginPath();ctx.arc(m.x,m.y,m.r*4,0,Math.PI*2);ctx.fill();ctx.fillStyle='rgba(255,244,184,'+(.82*glow)+')';ctx.beginPath();ctx.arc(m.x,m.y,m.r,0,Math.PI*2);ctx.fill();}
    for(const l of leaves){l.y+=dt*(8+l.speed*10);l.x+=Math.sin(t+l.rot)*dt*12;l.rot+=dt*l.speed;if(l.y>H+12){l.y=-12;l.x=rnd()*W;}ctx.save();ctx.translate(l.x,l.y);ctx.rotate(l.rot);ctx.fillStyle='rgba(190,190,111,.68)';ctx.beginPath();ctx.ellipse(0,0,l.size,l.size*.48,.35,0,Math.PI*2);ctx.fill();ctx.restore();}
    const progress=(t*.035)%1,seg=progress*(path.length-1),idx=Math.floor(seg),f=seg-idx,a=path[idx],b=path[Math.min(idx+1,path.length-1)],x=a[0]+(b[0]-a[0])*f,y=a[1]+(b[1]-a[1])*f,halo=ctx.createRadialGradient(x,y,1,x,y,46);halo.addColorStop(0,'rgba(255,232,157,.24)');halo.addColorStop(1,'rgba(255,232,157,0)');ctx.fillStyle=halo;ctx.beginPath();ctx.arc(x,y,46,0,Math.PI*2);ctx.fill();
    raf=requestAnimationFrame(frame);
  }
  const panel=host.closest('#level-panel');
  const panelObserver=new MutationObserver(()=>{const shown=host.getClientRects().length>0;if(document.hidden||!shown){if(raf){cancelAnimationFrame(raf);raf=0;}}else if(!raf)raf=requestAnimationFrame(frame);});
  if(panel)panelObserver.observe(panel,{attributes:true,attributeFilter:['style','class']});
  const visibility=()=>{if(document.hidden||!host.getClientRects().length){if(raf){cancelAnimationFrame(raf);raf=0;}}else if(!raf)raf=requestAnimationFrame(frame);};
  document.addEventListener('visibilitychange',visibility);
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){ctx.setTransform(dpr*width/W,0,0,dpr*height/H,0,0);ctx.drawImage(terrain,0,0);}else if(host.getClientRects().length)raf=requestAnimationFrame(frame);
}

const MAP_NODES = Array.from({ length: 20 }, (_, i) => {
  const row = Math.floor(i / 4);
  const col = i % 4;
  return [12 + (row % 2 ? 3 - col : col) * 25.3, 10 + row * 20];
});
installAdventureMapArt();
/* 每种僵尸首次出现的关（0起），用于关卡引入的新僵尸预告 */
const ZOMBIE_FIRST = {};
LEVELS.forEach((lv, i) => lv.waves.forEach(w => w.zombies.forEach(z => {
  if (!(z.type in ZOMBIE_FIRST)) ZOMBIE_FIRST[z.type] = i;
})));
function newZombiesOf(i) {
  return Object.keys(ZOMBIE_FIRST).filter(t => ZOMBIE_FIRST[t] === i && t !== 'normal').map(t => ZOMBIES[t].name);
}
let introLevel = 0;
function showLevelPanel() {
  overlay.style.display = 'none';
  const unlocked = getUnlockedLevel();
  const nodesLayer = $('map-nodes');
  nodesLayer.innerHTML = '';
  LEVELS.forEach((lv, i) => {
    const [x, y] = MAP_NODES[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'map-node';
    btn.style.left = x + '%';
    btn.style.top = y + '%';
    const number = document.createElement('span');
    number.className = 'node-index';
    const caption = document.createElement('span');
    caption.className = 'node-caption';
    caption.textContent = lv.name;
    btn.append(number, caption);
    if (i + 1 > unlocked) {
      btn.classList.add('locked');
      number.textContent = '·';
      btn.title = lv.name + '（尚未开放）';
      btn.setAttribute('aria-label', lv.name + '，尚未开放');
    } else if (i + 1 === unlocked) {
      btn.classList.add('current'); // 最新解锁关高亮
      number.textContent = String(i + 1).padStart(2, '0');
      btn.title = lv.name + '（当前可挑战）';
      btn.setAttribute('aria-label', lv.name + '，当前可挑战');
    } else {
      btn.classList.add('done'); // 已通关
      number.textContent = '✓';
      btn.title = lv.name + '（已通关）';
      btn.setAttribute('aria-label', lv.name + '，已通关');
    }
    btn.addEventListener('click', () => {
      sfx.ensure(); sfx.click();
      if (i + 1 > unlocked) { showToast(`先通关${LEVELS[i - 1] ? LEVELS[i - 1].name : '上一关'}才能解锁`); return; }
      saveStore.clearRun();       // 选关开新局，丢弃进行中残局
      pendingNext = null;
      showLevelIntro(i);
    });
    nodesLayer.appendChild(btn);
  });
  const pts = MAP_NODES.map(p => p.join(',')).join(' ');
  $('map-path-dim').setAttribute('points', pts);
  $('map-path-lit').setAttribute('points', MAP_NODES.slice(0, unlocked).map(p => p.join(',')).join(' '));
  const cleared = Math.max(0, unlocked - 1);
  $('adventure-sub').textContent = unlocked >= LEVELS.length
    ? `全部 ${LEVELS.length} 关已通关，随时重打任意一关`
    : `已完成 ${cleared} / ${LEVELS.length} 关 · 当前开放第 ${unlocked} 关`;
  const progressText = $('atlas-progress-text');
  const progressFill = $('atlas-progress-fill');
  if (progressText) progressText.textContent = `${cleared} / ${LEVELS.length}`;
  if (progressFill) progressFill.style.width = `${(cleared / LEVELS.length) * 100}%`;
  $('level-panel').style.display = 'flex';
}
$('btn-levels').addEventListener('click', () => { sfx.ensure(); sfx.click(); showLevelPanel(); });
$('btn-levels-back').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  $('level-panel').style.display = 'none';
  showStartPanel();
});

/* ---- 关卡引入：进关前预告关名与新僵尸 + 三档难度选择 ---- */
let currentDifficulty = 'normal'; // 本局难度档（选关时确定，续档沿用存档难度）
function showLevelIntro(i) {
  $('level-panel').style.display = 'none';
  const lv = LEVELS[i];
  const news = newZombiesOf(i);
  $('intro-title').textContent = lv.name;
  $('intro-sub').innerHTML = news.length
    ? `新僵尸登场：${news.join('、')}！<br>本关共 ${lv.waves.length} 波，守住花园`
    : `本关共 ${lv.waves.length} 波僵尸，守住花园`;
  introLevel = i;
  /* 难度选择：通关本关普通解锁困难，通关困难解锁噩梦（仅前三关教程锁定难度） */
  const diffBox = $('intro-diff');
  diffBox.innerHTML = '';
  currentDifficulty = 'normal';
  for (const key of ['normal', 'hard', 'nightmare']) {
    const d = DIFFICULTIES[key];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'diff-btn';
    btn.dataset.diff = key;
    const locked = key !== 'normal' && !stats.levelClears[`${i}:${key === 'hard' ? 'normal' : 'hard'}`];
    btn.textContent = `${d.name}${locked ? ' 🔒' : ` +${key === 'normal' ? 1 : key === 'hard' ? 2 : 3}点`}`;
    btn.title = key === 'hard' ? '僵尸血量+40%、移速+15%、啃咬伤害+15%、出怪密度+12%、波间喘息缩短3秒'
      : key === 'nightmare' ? '僵尸血量+80%、移速+25%、啃咬伤害+35%、出怪密度+25%、天降阳光间隔+2秒'
      : '标准敌人属性与出怪节奏，适合熟悉关卡';
    if (locked) {
      btn.disabled = true;
      btn.title = key === 'hard' ? '通关本关普通难度解锁' : '通关本关困难难度解锁';
    }
    btn.addEventListener('click', () => {
      sfx.ensure(); sfx.click();
      currentDifficulty = key;
      diffBox.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', b === btn));
    });
    if (key === 'normal') btn.classList.add('active');
    diffBox.appendChild(btn);
  }
  diffBox.style.display = 'flex'; // 全部20关均可选择普通/困难/噩梦，按本关通关记录逐档解锁
  $('intro-panel').style.display = 'flex';
}
$('btn-intro-start').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  $('intro-panel').style.display = 'none';
  startGame(false, introLevel);
});
$('btn-intro-back').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  $('intro-panel').style.display = 'none';
  showLevelPanel();
});

/* ---- 商店：金币买消耗品与永久强化 ---- */
function showShopPanel() {
  overlay.style.display = 'none';
  $('shop-coin-count').textContent = String(stats.coins);
  const list = $('shop-list');
  list.innerHTML = '';
  for (const item of SHOP_ITEMS) {
    const lv = stats.shop[item.id] || 0;
    const maxed = !item.consumable && lv >= item.maxLevel;
    const price = shopItemPrice(item);
    const row = document.createElement('div');
    row.className = 'shop-item';
    const owned = item.consumable ? `持有 ${lv}` : `等级 ${lv}/${item.maxLevel}`;
    row.innerHTML = `
      <div class="shop-icon">${item.icon}</div>
      <div class="shop-info">
        <div class="shop-name">${item.name} <span class="shop-owned">${owned}</span></div>
        <div class="shop-desc">${item.desc}</div>
      </div>
      <button type="button" class="shop-buy" ${maxed || stats.coins < price ? 'disabled' : ''}>
        ${maxed ? '已满级' : `💰${price}`}
      </button>`;
    row.querySelector('.shop-buy').addEventListener('click', () => {
      sfx.ensure(); sfx.click();
      if (maxed) return;
      if (stats.coins < price) { showToast('金币不够，去关卡里赚一些吧'); return; }
      stats.coins -= price;
      if (item.consumable) stats.shop[item.id] = (stats.shop[item.id] || 0) + 1;
      else stats.shop[item.id] = lv + 1;
      statsDirty = false;
      saveStats();
      showToast(item.consumable ? `已购买${item.name}，下局开局自动生效` : `${item.name}升到 ${lv + 1} 级！`);
      showShopPanel(); // 刷新余额与按钮状态
    });
    list.appendChild(row);
  }
  $('shop-panel').style.display = 'flex';
}
$('btn-shop-back').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  $('shop-panel').style.display = 'none';
  showStartPanel();
});

/* ---- 成就面板 ---- */
function showAchPanel() {
  overlay.style.display = 'none';
  $('ach-coin-count').textContent = String(stats.coins);
  $('ach-progress').textContent = `已达成 ${stats.achievements.length}/${ACHIEVEMENTS.length}`;
  const list = $('ach-list');
  list.innerHTML = '';
  for (const a of ACHIEVEMENTS) {
    const done = stats.achievements.includes(a.id);
    const row = document.createElement('div');
    row.className = `ach-item${done ? ' done' : ''}`;
    row.innerHTML = `
      <div class="ach-badge">${done ? '🏆' : '🔒'}</div>
      <div class="ach-info">
        <div class="ach-name">${a.name}</div>
        <div class="ach-desc">${a.desc}</div>
      </div>
      <div class="ach-reward">${done ? '已达成' : `💰+${a.reward}`}</div>`;
    list.appendChild(row);
  }
  $('ach-panel').style.display = 'flex';
}
$('btn-ach-back').addEventListener('click', () => {
  sfx.ensure(); sfx.click();
  $('ach-panel').style.display = 'none';
  showStartPanel();
});

/* ---- 图鉴面板：植物图鉴（解锁+成长）与僵尸图鉴（遭遇记录） ---- */
const ZOMBIE_ORDER = Object.keys(ZOMBIES);
function zombieFirstLevel(type) {
  for (let i = 0; i < LEVELS.length; i++) {
    if (LEVELS[i].waves.some(w => w.zombies.some(z => z.type === type))) return i + 1;
  }
  return null;
}
const zombieIcons = {};
function showCodex(tab) {
  overlay.style.display = 'none';
  $('level-panel').style.display = 'none';
  const list = $('codex-list');
  list.innerHTML = '';
  $('tab-plants').classList.toggle('active', tab === 'plants');
  $('tab-zombies').classList.toggle('active', tab === 'zombies');
  if (tab === 'plants') {
    for (const type of CARD_ORDER) {
      const def = PLANTS[type];
      const unlocked = (PLANT_UNLOCK_LEVEL[type] || 1) <= getUnlockedLevel();
      const xp = stats.growth[type] || 0;
      const lv = growthLevelOf(xp);
      const nextT = PLANT_GROWTH.thresholds[lv - 1];
      const item = document.createElement('div');
      item.className = 'codex-item' + (unlocked ? '' : ' codex-locked');
      item.innerHTML = `
        <img alt="${def.name}" src="${iconCache[type]}">
        <div class="codex-info">
          <div class="codex-name">${def.name}<span class="codex-lv">Lv${lv}</span>${unlocked ? '' : `<span class="codex-tag">🔒第${PLANT_UNLOCK_LEVEL[type]}关解锁</span>`}</div>
          <div class="codex-desc">${PLANT_DESC[type]}</div>
          <div class="codex-meta">阳光${def.cost} · ${unlocked
            ? (nextT ? `击杀熟练度 ${xp}/${nextT} · 只记录使用情况，不提升战斗属性` : `熟练度已满 · 仅作图鉴记录`)
            : '通关解锁后开始成长'}</div>
        </div>`;
      list.appendChild(item);
    }
  } else {
    for (const type of ZOMBIE_ORDER) {
      const def = ZOMBIES[type];
      const seen = !!stats.zombiesSeen[type];
      const firstLv = zombieFirstLevel(type);
      if (!zombieIcons[type]) zombieIcons[type] = makeIcon(type, 'zombies');
      const item = document.createElement('div');
      item.className = 'codex-item' + (seen ? '' : ' codex-locked');
      item.innerHTML = `
        <img alt="${def.name}" src="${zombieIcons[type]}">
        <div class="codex-info">
          <div class="codex-name">${seen ? def.name : '？？？'}<span class="codex-tag">第${firstLv}关登场</span></div>
          <div class="codex-desc">${seen ? ZOMBIE_DESC[type] : '还没有遭遇过这种僵尸'}</div>
          <div class="codex-meta">${seen
            ? `耐久${def.hp}${def.paperHp ? ' + 报纸' + def.paperHp : ''}${def.crush ? ' · 会踩扁植物' : ''}${def.rageSpeed ? ' · 报纸打烂会狂暴' : ''}${def.speed >= 0.3 ? ' · 速度较快' : ''}`
            : '遭遇后揭晓详情'}</div>
        </div>`;
      list.appendChild(item);
    }
  }
  $('codex-panel').style.display = 'flex';
}
$('btn-codex').addEventListener('click', () => { sfx.ensure(); sfx.click(); showCodex('plants'); });
$('tab-plants').addEventListener('click', () => { sfx.click(); showCodex('plants'); });
$('tab-zombies').addEventListener('click', () => { sfx.click(); showCodex('zombies'); });
$('btn-codex-back').addEventListener('click', () => {
  sfx.click();
  $('codex-panel').style.display = 'none';
  showStartPanel();
});

/* ---- 花园养成面板：属性点给植物加点升级（Lv1-Lv30，每级1点） ---- */
function showGarden() {
  overlay.style.display = 'none';
  const avail = availablePoints();
  $('garden-points').textContent = `🌱 可用属性点 ${avail}（累计获得 ${stats.pointsEarned || 0}）`;
  const list = $('garden-list');
  list.innerHTML = '';
  for (const type of CARD_ORDER) {
    const def = PLANTS[type];
    const lv = Math.min(UPGRADE_MAX, stats.plantLevels[type] || 1);
    const maxed = lv >= UPGRADE_MAX;
    const nextM = nextUpgradeMilestone(lv);
    const milestoneText = maxed ? '已达终极形态' : nextM ? `Lv${nextM}：${UPGRADE_MILESTONE_DESC[type][nextM]}` : '';
    const item = document.createElement('div');
    item.className = 'garden-item';
    item.innerHTML = `
      <img alt="${def.name}" src="${iconCache[type] || ''}">
      <div class="garden-info">
        <div class="garden-name">${def.name}<span class="garden-lv">Lv${lv}</span></div>
        <div class="garden-desc">${milestoneText}</div>
      </div>
      <button type="button" class="garden-up" ${maxed || avail <= 0 ? 'disabled' : ''}>
        ${maxed ? '已满级' : '升级'}
      </button>`;
    item.querySelector('.garden-up').addEventListener('click', () => {
      sfx.ensure(); sfx.click();
      if (availablePoints() <= 0) { showToast('属性点不够，去通关赚一点吧'); return; }
      if (lv >= UPGRADE_MAX) return;
      stats.plantLevels[type] = lv + 1;
      statsDirty = false;
      saveStats();
      showToast(`${def.name} 升到 Lv${lv + 1}！`);
      showGarden(); // 刷新点数与按钮状态
    });
    list.appendChild(item);
  }
  $('garden-panel').style.display = 'flex';
}
$('btn-garden').addEventListener('click', () => { sfx.ensure(); sfx.click(); showGarden(); });
$('btn-garden-back').addEventListener('click', () => {
  sfx.click();
  $('garden-panel').style.display = 'none';
  showStartPanel();
});

/* ================= 主循环 ================= */
const clock = new THREE.Clock();
let hudT = 0, saveT = 0, devT = 0;
/* 逻辑固定步长 1/60 + 累加器：渲染帧率波动不影响游戏速度；暂停时不步进 */
const FIXED_STEP = 1 / 60;
let accumulator = 0;
/* 隐藏倍速：URL 加 ?speed=N（2~20）后逻辑整体加速，用于快速实测；不带参数完全无感 */
const _urlSpeed = parseFloat(new URLSearchParams(location.search).get('speed'));
const SPEED_MULT = (_urlSpeed >= 2 && _urlSpeed <= 20) ? _urlSpeed : 1;
if (SPEED_MULT > 1) {
  try {
    const b = document.createElement('div');
    b.textContent = '倍速 x' + SPEED_MULT;
    b.style.cssText = 'position:fixed;top:6px;right:8px;z-index:9999;background:rgba(0,0,0,.55);color:#ffd54a;font:12px/1.6 sans-serif;padding:2px 8px;border-radius:6px;pointer-events:none;';
    document.body.appendChild(b);
  } catch (e) {}
  console.log('[voxel-garden] speed multiplier =', SPEED_MULT);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);

  devT += dt;
  if (devT > 0.25) { devT = 0; updateDevOverlay(); } // 开发者模式浮层：任何状态（含暂停/菜单）都实时刷新

  if (game) {
    if (game.state === 'playing' && !paused && !inMenu) {
      accumulator += dt * SPEED_MULT;
      while (accumulator >= FIXED_STEP) { game.step(FIXED_STEP); accumulator -= FIXED_STEP; }
      hudT += dt;
      if (hudT > 0.25) { hudT = 0; updateHUD(); }
      saveT += dt;
      if (saveT > 5) { saveT = 0; saveRun(); if (statsDirty) { saveStats(); statsDirty = false; } }
    } else accumulator = 0;
    consumeEvents(); // 结算等事件在任何状态下都要消费
  }

  /* 植物动画 */
  for (const [id, e] of entities.plants) {
    const p = e.data;
    if (e.pop > 0) {
      e.pop -= dt;
      const s = 1 - Math.max(0, e.pop) / 0.25 * 0.9;
      e.model.scale.setScalar(Math.min(1, s) * (e.base || 1));
    }
    const sway = Math.sin(game.time * 2 + id) * 0.04;
    e.model.rotation.z = sway;
    // 被啃时左右发抖
    if (e.shakeT > 0) {
      e.shakeT -= dt;
      const k = Math.max(0, e.shakeT) / 0.3;
      e.model.position.x = e.homeX + Math.sin(game.time * 45) * 0.07 * k;
      if (e.shakeT <= 0) e.model.position.x = e.homeX;
    }
    if (p.type === 'sunflower' && e.model.userData.head) {
      e.model.userData.head.rotation.y = Math.sin(game.time * 1.2 + id) * 0.3;
      // 抛阳光动作：先后仰蓄力，再向前甩头把阳光抛出去
      if (e.throwT > 0) {
        e.throwT -= dt;
        const t = 1 - Math.max(0, e.throwT) / 0.5;
        e.model.userData.head.rotation.x = t < 0.4 ? -0.9 * (t / 0.4) : -0.9 + 1.5 * ((t - 0.4) / 0.6);
        if (e.throwT <= 0) e.model.userData.head.rotation.x = 0;
      }
    }
    if (p.type === 'wallnut') {
      // 损伤表现：血量越低整体越矮、慢慢沉进地里（用户指定要变矮，不用裂纹），下限0.05防归零穿模
      const r = Math.max(0.05, p.hp / p.maxHp);
      e.model.scale.y = (e.base || 1) * r;
    }
    if (p.type === 'potatomine' && e.model.userData.setActivated) {
      // 引信激活：收起尖刺、身体鼓起（一次性状态切换）
      if (p.armed && !e.activated) { e.model.userData.setActivated(true); e.activated = true; }
    }
    if ((p.type === 'peashooter' || p.type === 'snowpea') && e.model.userData.head) {
      // 开火后瞬间后坐：头部后缩回弹（fireT 刚清零时最明显）
      const recoil = p.fireT < 0.15 ? 1 - p.fireT / 0.15 : 0;
      e.model.userData.head.position.z = -0.16 * recoil;
      e.model.userData.head.scale.setScalar(1 + 0.18 * recoil);
    }
    if (p.type === 'chomper' && e.model.userData.head) {
      // 咀嚼：上下颚开合晃动（head 建模原点在 y=1.17，直接写回基准值）
      const head = e.model.userData.head;
      if (p.chewing > 0) {
        head.rotation.z = Math.sin(game.time * 14) * 0.18;
        head.position.y = 1.17 + Math.abs(Math.sin(game.time * 14)) * 0.05;
        if (e.model.userData.setMouthOpen) e.model.userData.setMouthOpen(0.5 + Math.sin(game.time * 14) * 0.5);
      } else {
        head.rotation.z *= 0.85;
        head.position.y = 1.17;
        if (e.model.userData.setMouthOpen) e.model.userData.setMouthOpen(0);
      }
    }
  }

  /* 僵尸动画 */
  for (const [id, e] of entities.zombies) {
    const z = e.data;
    e.phase += dt * (z.eating ? 6 : 4);
    if (e.attackT > 0) e.attackT -= dt;
    const m = e.model;
    if (e.flashT > 0) {
      e.flashT -= dt;
      if (!e.flashMats) { e.flashMats = []; m.traverse(c => { if (c.isMesh) e.flashMats.push([c, c.material]); }); }
      const white = e.flashT > 0;
      for (const [mesh, orig] of e.flashMats) mesh.material = white ? flashMat : orig;
    }
    m.position.x = z.x;
    m.position.z = z.row + 0.5;
    m.position.y = Math.abs(Math.sin(e.phase)) * 0.04;
    // 墓碑钻出：从地里升起（缩放+下沉渐出）
    if (e.riseT > 0) {
      e.riseT -= dt;
      const k = Math.max(0, e.riseT) / 0.7;
      m.scale.setScalar(Math.max(0.01, e.baseScale * (1 - k)));
      m.position.y = -(1 - k) * 0.5;
      if (e.riseT <= 0) m.scale.setScalar(e.baseScale);
    }
    // 泳池水路：僵尸半身泡在水里
    if (game.battlefield === 'pool') {
      const wr = (BATTLEFIELDS.pool.waterRows || []);
      if (wr.includes(z.row)) m.position.y = -0.3 + Math.abs(Math.sin(e.phase)) * 0.03;
    }
    const swing = Math.sin(e.phase) * 0.5;
    m.userData.legL.rotation.x = swing;
    m.userData.legR.rotation.x = -swing;
    if (z.eating) {
      // 啃食三段式：蓄力后仰(预备) → 猛扑咬下(夸张) → 压扁回弹(挤压拉伸+跟随)
      const chomp = Math.sin(e.phase * 2.2);
      let wind = 0, lunge = 0;
      if (e.attackT > 0) {
        const t = 1 - e.attackT / 0.4;
        if (t < 0.3) wind = t / 0.3;
        else if (t < 0.55) { wind = 1 - (t - 0.3) / 0.25; lunge = (t - 0.3) / 0.25; }
        else lunge = 1 - (t - 0.55) / 0.45;
      }
      m.position.x -= lunge * 0.3;
      m.position.x += wind * 0.08;
      m.rotation.z = 0.16 + chomp * 0.06 - wind * 0.22 + lunge * 0.18;
      const armX = -0.65 - wind * 1.1 + lunge * 1.3 + chomp * 0.25;
      m.userData.armL.rotation.x = armX;
      m.userData.armR.rotation.x = armX + chomp * 0.3;
      m.userData.armL.rotation.y = -0.3 - chomp * 0.2;
      m.userData.armR.rotation.y = 0.3 + chomp * 0.2;
      m.userData.head.rotation.x = 0.2 - wind * 0.3 + lunge * 0.4 + chomp * 0.08;
      m.userData.head.rotation.z = chomp * 0.1;
      const sq = lunge * 0.1 - wind * 0.03;
      m.scale.set(e.baseScale * (1 + sq * 0.5), e.baseScale * (1 - sq), e.baseScale * (1 + sq * 0.5));
    } else {
      m.rotation.z = Math.sin(e.phase * 0.5) * 0.05;
      m.userData.armL.rotation.x = Math.sin(e.phase * 0.7) * 0.18 - 0.08;
      m.userData.armR.rotation.x = -Math.sin(e.phase * 0.7) * 0.18 - 0.08;
      m.userData.armL.rotation.y = -0.12;
      m.userData.armR.rotation.y = 0.12;
      m.userData.head.rotation.x = 0;
      m.userData.head.rotation.z = Math.sin(e.phase * 0.3) * 0.08;
      m.scale.setScalar(e.baseScale);
    }
    if (z.slowT > 0) m.userData.body.children.forEach(c => { if (c.material === mat(C.skin)) c.material = mat(0x7fb3d9); });
    // 燃烧表现：灼烧中的僵尸身上冒火，随灼烧剩余时间渐隐
    if (z.burnT > 0) {
      if (!e.burnFx) {
        const g = new THREE.Group();
        /* 颜色乘数>1（与喷火特效同款HDR配色）+ depthTest:false：火焰包裹僵尸身体，避免被自身体素/前景围栏深度遮挡而只剩碎片 */
        e.burnFx = [
          { s: new THREE.Sprite(new THREE.SpriteMaterial({ map: getFlameTexture('flame_02'), color: new THREE.Color(2.0, 0.62, 0.1), transparent: true, opacity: 0.9, depthWrite: false, depthTest: false })), size: 1.8, y: 1.0, x: -0.12, z: -0.28 },
          { s: new THREE.Sprite(new THREE.SpriteMaterial({ map: getFlameTexture('flame_03'), color: new THREE.Color(2.0, 0.55, 0.08), transparent: true, opacity: 0.85, depthWrite: false, depthTest: false })), size: 1.5, y: 1.25, x: 0.1, z: -0.26 },
          { s: new THREE.Sprite(new THREE.SpriteMaterial({ map: getFlameTexture('flame_04'), color: new THREE.Color(2.0, 0.7, 0.12), transparent: true, opacity: 0.85, depthWrite: false, depthTest: false })), size: 1.3, y: 1.45, x: 0.15, z: -0.24 },
          { s: new THREE.Sprite(new THREE.SpriteMaterial({ map: getFlameTexture('fire_01'), color: new THREE.Color(2.2, 1.2, 0.3), transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })), size: 1.25, y: 0.9, x: 0, z: -0.3 },
          { s: new THREE.Sprite(new THREE.SpriteMaterial({ map: getFlameTexture('fire_01'), color: new THREE.Color(2.2, 1.5, 0.5), transparent: true, opacity: 0.8, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })), size: 0.9, y: 1.3, x: -0.05, z: -0.32 }
        ];
        e.burnFx.forEach((f, i) => { f.s.scale.setScalar(f.size); f.s.position.set(f.x, f.y, f.z + i * 0.04); g.add(f.s); });
        e.burnFxGroup = g;
        m.add(g);
      }
      const fade = Math.min(1, z.burnT / 0.5);
      e.burnFx.forEach((f, i) => {
        f.s.material.opacity = (0.55 + 0.25 * Math.sin(e.phase * 3 + i * 2.1)) * fade;
        f.s.material.rotation += dt * (1.5 + i * 0.7);
        f.s.position.y = f.y + Math.sin(e.phase * 2 + i * 1.7) * 0.06;
      });
      e.burnFxGroup.visible = true;
    } else if (e.burnFx) {
      e.burnFxGroup.visible = false;
    }
    if (m.userData.setFlagRotation) m.userData.setFlagRotation(Math.sin(e.phase * 0.8) * 0.25);
  }

  /* 倒地渐隐 */
  for (let i = dyingList.length - 1; i >= 0; i--) {
    const e = dyingList[i];
    e.dying -= dt;
    e.model.rotation.x = Math.min(Math.PI / 2, e.model.rotation.x + dt * 3);
    e.model.position.y = -(1 - e.dying / 0.6) * 0.3;
    if (e.dying <= 0) { releaseVoxelModel('zombies', e.data.type, e.model); dyingList.splice(i, 1); }
  }

  /* 阳光动画 */
  for (const [id, e] of entities.suns) {
    const s = e.data;
    e.phase += dt * 2;
    if (s.tossed && !s.settled) {
      // 抛掷中的阳光跟随逻辑位置飞抛物线
      e.model.position.set(s.x, s.y, s.z);
    } else if (s.fromSky && e.model.position.y > 0.9) e.model.position.y -= dt * 2.2;
    e.model.position.y += Math.sin(e.phase) * 0.002;
    e.model.rotation.y += dt * 1.5;
    const blink = s.life < 3 ? (Math.sin(game.time * 10) > 0 ? 1 : 0.3) : 1;
    e.model.visible = blink > 0.5;
  }

  /* 解锁卡牌动画：跟随逻辑位置飞抛物线，落定后上下浮动 */
  for (const [, e] of entities.cardDrops) {
    const d = e.data;
    e.phase += dt * 2;
    if (!d.settled) e.model.position.set(d.x, d.y, d.z);
    else e.model.position.y = 0.6 + Math.sin(e.phase) * 0.08;
  }

  /* 金盏花金币动画：原地旋转上浮，约1.2秒后自动入账（叮声+飘字+进余额） */
  for (const [id, e] of [...entities.coins]) {
    e.phase += dt * 3;
    e.life -= dt;
    e.model.rotation.y += dt * 4;
    e.model.position.y += dt * 0.5;
    if (e.life <= 0) {
      earnCoins(e.data.coins);
      sfx.coin();
      spawnDmgText(e.model.position, 0, '#ffd65a', `+${e.data.coins}💰`);
      removeCoinView(id);
    }
  }

  /* 豌豆（对象池回收） */
  for (let i = entities.peas.length - 1; i >= 0; i--) {
    const pe = entities.peas[i];
    const live = game.projectiles.find(p => p.id === pe.ref.id); // peaShot 事件里是快照副本，位置须按 id 回查逻辑层实时坐标
    if (!live) { releasePeaModel(pe.model, pe.ref.slow); entities.peas.splice(i, 1); continue; }
    pe.model.position.x = live.x;
  }

  /* 割草机 */
  game && game.mowers.forEach((gm, r) => {
    const e = entities.mowers[r];
    if (!e) return;
    e.model.position.x = gm.active ? gm.x : (gm.used ? 99 : -0.7);
    if (gm.active) e.model.position.y = Math.abs(Math.sin(game.time * 30)) * 0.03;
  });

  /* 爆炸粒子 */
  for (let i = booms.length - 1; i >= 0; i--) {
    const m = booms[i];
    m.userData.v.y -= dt * 6;
    m.position.addScaledVector(m.userData.v, dt);
    m.scale.multiplyScalar(1 - dt * 1.2);
    if (m.scale.x < 0.05) { scene.remove(m); booms.splice(i, 1); }
  }

  /* 烈焰花喷火：贴图粒子火焰闪烁渐隐（随机抖动+上飘，像真实火舌） */
  for (let i = entities.flames.length - 1; i >= 0; i--) {
    const f = entities.flames[i];
    f.life -= dt;
    const k = Math.max(0, f.life / f.max);
    const now = clock.elapsedTime;
    for (const sp of f.sprites) {
      const u = sp.userData, m = sp.material;
      m.opacity = u.baseO * k * (0.8 + 0.2 * Math.sin(now * 38 + u.phase));
      m.rotation += dt * (u.phase > Math.PI ? 1.2 : -1.2);
      sp.position.y = u.baseY + (1 - k) * 0.45 + Math.sin(now * 26 + u.phase) * 0.05; // 上飘+抖动
      sp.position.x = u.baseX + Math.sin(now * 31 + u.phase) * 0.06;
      const fs = u.baseS * (0.85 + 0.15 * Math.sin(now * 44 + u.phase * 2));
      sp.scale.set(fs, fs, 1);
    }
    f.glow.material.opacity = 1.0 * k;
    const gs = 2.2 * (0.8 + 0.2 * Math.sin(now * 30)) * (0.6 + 0.4 * k);
    f.glow.scale.set(gs, gs, 1);
    f.burst.material.opacity = 1.0 * k;
    const bs = 1.6 * (1 + (1 - k) * 0.8);
    f.burst.scale.set(bs, bs, 1); // 爆团随时间扩散
    if (f.life <= 0) {
      scene.remove(f.group);
      f.sprites.forEach(sp => sp.material.dispose()); // 贴图共享不销毁，材质逐个回收
      f.glow.material.dispose(); f.burst.material.dispose();
      entities.flames.splice(i, 1);
    }
  }

  /* 飘落树叶 */
  for (const lf of leaves) {
    lf.position.y -= lf.userData.vy * dt;
    lf.position.x += Math.sin(clock.elapsedTime * lf.userData.spin + lf.userData.ph) * dt * 0.4;
    lf.rotation.x += dt * lf.userData.spin;
    lf.rotation.y += dt * lf.userData.spin * 0.7;
    if (lf.position.y < 0.05) { lf.position.y = 5 + Math.random() * 3; lf.position.x = -2 + Math.random() * 16; lf.position.z = -2 + Math.random() * 10; }
  }

  /* 泳池水面波光：透明度与高度轻微起伏 */
  if (waterOverlays.length) {
    const wt = clock.elapsedTime;
    for (let i = 0; i < waterOverlays.length; i++) {
      const m = waterOverlays[i];
      m.material.opacity = 0.48 + Math.sin(wt * 1.7 + i * 0.7) * 0.1;
      m.position.y = 0.03 + Math.sin(wt * 1.3 + i) * 0.012;
    }
  }

  /* 波次横幅淡出 */
  if (bannerT > 0) {
    bannerT -= dt;
    if (bannerT <= 0) $('wave-banner').style.opacity = '0';
  }


  /* 相机轻微呼吸感（教程固定机位时不晃） */
  const t = clock.elapsedTime;
  tutorialCamOn = !!(game && game.tutorial && !game.tutorial.done && game.state === 'playing' && !inMenu);
  if (tutorialCamOn) {
    camera.position.copy(TUTORIAL_CAM);
  } else {
    camera.position.x = camBase.x + Math.sin(t * 0.3) * 0.3;
    camera.position.y = camBase.y + Math.sin(t * 0.23) * 0.18;
  }
  camera.lookAt(camLook);

  renderer.render(scene, camera);
}

/* ---- 启动 ---- */
buildIcons();
buildCards();
game = new Game({ tutorial: false, unlockedLevel: getUnlockedLevel(), growth: stats.growth });   // 先建一局用于面板展示波数
initMowers();
showStartPanel();
updateHUD();
animate();

/* 加载完成：进度条走满后淡出，避免玩家以为卡死去刷新 */
(function () {
  const boot = document.getElementById('boot');
  if (!boot) return;
  const fill = document.getElementById('boot-fill');
  if (fill) { fill.style.animation = 'none'; fill.style.width = '100%'; }
  setTimeout(() => {
    boot.style.transition = 'opacity .4s';
    boot.style.opacity = '0';
    setTimeout(() => boot.remove(), 450);
  }, 250);
})();

/* ==================== 4号窗：设置面板 ==================== */
const settingsPanel = $('settings-panel');
const musicInput = $('music-volume'), musicOut = $('music-volume-value');
const sfxInput = $('sfx-volume'), sfxOut = $('sfx-volume-value');
const gfxSelect = $('graphics-quality');
const devCheckbox = $('dev-mode'), devOverlay = $('dev-overlay');

function openSettings() {
  musicInput.value = settings.music; musicOut.textContent = `${settings.music}%`;
  sfxInput.value = settings.sfx; sfxOut.textContent = `${settings.sfx}%`;
  gfxSelect.value = settings.gfx;
  devCheckbox.checked = !!settings.dev;
  settingsPanel.classList.add('open');
}
function closeSettings() { settingsPanel.classList.remove('open'); }

$('btn-settings').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  openSettings();
});
$('btn-settings-close').addEventListener('pointerdown', e => { e.stopPropagation(); sfx.click(); closeSettings(); });
settingsPanel.addEventListener('pointerdown', e => { if (e.target === settingsPanel) closeSettings(); }); // 点面板外关闭

musicInput.addEventListener('input', () => {
  musicOut.textContent = `${musicInput.value}%`;
  settings.music = Number(musicInput.value);
  saveSettings();
  if (bgm) bgm.setVolume((settings.music / 100) * 0.55); // 实时生效，不用等保存
  if (typeof tianmu !== 'undefined') tianmu.audio.volume = settings.music / 100; // 天幕音乐音量跟随游戏音乐音量
});
sfxInput.addEventListener('input', () => {
  sfxOut.textContent = `${sfxInput.value}%`;
  settings.sfx = Number(sfxInput.value);
  saveSettings();
  sfx.setVolume(settings.sfx / 100);
});
gfxSelect.addEventListener('change', () => {
  settings.gfx = gfxSelect.value;
  saveSettings();
  applyGraphics();
});
/* 开发者模式：开关即时生效并持久化（vg_settings_v1） */
devCheckbox.addEventListener('change', () => {
  settings.dev = devCheckbox.checked;
  saveSettings();
  applyDevMode();
});
function applyDevMode() { devOverlay.classList.toggle('on', !!settings.dev); }
applyDevMode();

/* 开发者模式浮层：只读实时状态（关卡/波次/僵尸血量/阳光/属性点/植物等级/相机XYZ），不挡画布操作 */
function updateDevOverlay() {
  if (!settings.dev) return;
  const lines = [];
  if (game) {
    const waves = (game.waves && game.waves.length) || (LEVELS[game.levelIndex] && LEVELS[game.levelIndex].waves.length) || 0;
    lines.push(`关卡 ${game.levelIndex + 1} · ${game.battlefield}`);
    lines.push(`波次 ${game.waveIndex < 0 ? '未开始' : `${Math.min(game.waveIndex + 1, waves)}/${waves}`}`);
    lines.push(`阳光 ${Math.floor(game.sun)}`);
    const zs = game.zombies || [];
    lines.push(`僵尸 ${zs.length} 只`);
    for (const z of zs.slice(0, 8)) lines.push(`  ${z.type} hp ${Math.ceil(z.hp)}/${z.maxHp}`);
    if (zs.length > 8) lines.push(`  …共${zs.length}只`);
    lines.push(`属性点 ${availablePoints()}`);
    const ps = game.plants || [];
    if (ps.length) {
      const lv = stats.plantLevels || {};
      const counts = {};
      for (const p of ps) counts[p.type] = (counts[p.type] || 0) + 1;
      lines.push(`场上植物 ${ps.length}`);
      for (const t of Object.keys(counts)) lines.push(`  ${t} x${counts[t]} Lv${lv[t] || 1}`);
    }
  } else {
    lines.push('（未开局）');
  }
  const c = camera.position;
  lines.push(`相机 X ${c.x.toFixed(2)} Y ${c.y.toFixed(2)} Z ${c.z.toFixed(2)}`);
  devOverlay.textContent = lines.join('\n');
}
$('btn-settings-save').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  saveSettings();
  closeSettings();
});

/* ---- 存档重置（两步确认，防误触）：清空金币/成就/商店/关卡进度/进行中存档，保留音量画质设置 ---- */
const resetBtn = $('btn-reset-save');
let resetArmed = false, resetT = null;
resetBtn.addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  if (!resetArmed) {
    resetArmed = true;
    resetBtn.textContent = '再点一次确认重置';
    resetBtn.classList.add('armed');
    clearTimeout(resetT);
    resetT = setTimeout(() => {
      resetArmed = false;
      resetBtn.textContent = '重置全部存档';
      resetBtn.classList.remove('armed');
    }, 4000);
    return;
  }
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    for (const k of keys) if (k && k.startsWith('voxel-garden-save')) localStorage.removeItem(k);
  } catch (err) { /* 存储不可用时直接重载 */ }
  location.reload();
});

/* ==================== 天幕影音：本地音乐 + 整屏天幕视频 + LRC歌词 ====================
 * 素材全部为运行时用户本地上传（blob URL），不进仓库、不持久化。
 * 播放用户音乐时游戏配乐自动让位（暂停），停止后恢复；视频铺满整个天空（内翻球面），有音乐时按音乐进度对齐。
 * 真机反馈修正：面板不再放音量/透明度/脉动等调节控件（触屏拖视角会误触滑块）——
 * 音量跟随游戏设置里的音乐音量，天幕亮度用固定默认值。 */
settings.tianmuOpacity = settings.tianmuOpacity ?? 50;

const tianmu = {
  tracks: [],          // { name, url }
  idx: -1,
  audio: new Audio(),
  video: null, videoURL: null,
  dome: null, videoTex: null,
  lrc: [], lrcIdx: -1,
  styleIdx: 0,         // 歌词动效+字体预设（不持久化）
  modeIdx: 0,          // 显示模式：前方悬浮/天幕飘字/屏幕字幕（不持久化）
  posIdx: 0,           // 位置预设：近远×低高（不持久化）
  domEntry: null,      // 屏幕字幕模式的当前句
  kStart: 0, kEnd: 0,  // 卡拉OK当前句起止
  get lyricText() {
    const e = lyricSprites.find(s => !s.dying);
    if (e) return e.text;
    return tianmu.domEntry ? tianmu.domEntry.text : '';
  },
  get lyricChars() {
    const e = lyricSprites.find(s => !s.dying);
    if (e) return e.style.karaoke ? e.charW.length : 0;
    return tianmu.domEntry && tianmu.domEntry.isKaraoke ? tianmu.domEntry.chars : 0;
  },
  get lyricLit() {
    const e = lyricSprites.find(s => !s.dying);
    if (e) return e.kLit;
    return tianmu.domEntry ? tianmu.domEntry.kLit : 0;
  },
  get lyricSpriteInScene() { const e = lyricSprites.find(s => !s.dying); return !!e && scene.children.includes(e.sprite); },
  get lyricVisible() { const el = document.getElementById('tianmu-lyric'); return !!el && el.classList.contains('show'); },
  ducked: false,       // 用户音乐播放期间游戏配乐已让位
  videoWasPlaying: false,
  hint: '',            // 播放被拦截等需要用户行动的提示
};
tianmu.audio.volume = (settings.music ?? 100) / 100;
tianmu.audio.preload = 'auto';

/* 用户音乐是否正在播放（战斗配乐启动前用来让位） */
function tianmuMusicActive() { return tianmu.tracks.length > 0 && !tianmu.audio.paused; }

function tianmuDuck(on) {
  if (on && !tianmu.ducked) {
    tianmu.ducked = true;
    if (bgm && bgm.running && !bgm.paused) bgm.pause();
  } else if (!on && tianmu.ducked) {
    tianmu.ducked = false;
    if (bgm && bgm.running && bgm.paused && !paused && game.state === 'playing') bgm.resume();
    else if (bgm && !bgm.running && game.state === 'playing' && !paused) bgm.startBGM().catch(() => {});
  }
}

function tianmuPlay(i) {
  if (!tianmu.tracks.length) return;
  tianmu.idx = ((i % tianmu.tracks.length) + tianmu.tracks.length) % tianmu.tracks.length;
  const t = tianmu.tracks[tianmu.idx];
  tianmu.lrcIdx = -1;
  tianmu.audio.src = t.url;
  tianmu.audio.play().then(() => {
    tianmuDuck(true);
    tianmuSpawnLyric(t.name.replace(/\.[^.]+$/, ''), true); // 开播先亮出歌名（标题样式）
  }).catch(() => {
    // 自动播放被拦截（真机常见）：明确告诉用户下一步，不再静默
    tianmu.hint = '已选好，点 ▶ 开始播放';
    updateTianmuUI();
  });
  updateTianmuUI();
}

/* ---- 3D 悬浮歌词：世界坐标文字精灵，生成在玩家面前几米处，走过留在身后 ---- */
/* 动效+字体预设与显示模式均为数据驱动：加新模板直接往数组里加一项即可 */
const TIANMU_STYLES = [
  { anim: 'anim-float',   font: '',           label: '上浮·默认',   karaoke: false },
  { anim: 'anim-bounce',  font: 'font-round', label: '弹跳·圆润',   karaoke: false },
  { anim: 'anim-karaoke', font: 'font-pixel', label: '卡拉OK·像素', karaoke: true },
  { anim: 'anim-slide',   font: 'font-round', label: '横移·圆润',   karaoke: false },
];
/* 显示模式：front=世界3D面前悬浮；sky=远处高空贴天幕；screen=DOM字幕条兜底（最省性能） */
const TIANMU_MODES = [
  { id: 'front',  label: '前方悬浮' },
  { id: 'sky',    label: '天幕飘字' },
  { id: 'screen', label: '屏幕字幕' },
];
/* 位置预设：front/sky 调距离远近与高度；screen 低=底部字幕 高=顶部字幕 */
const TIANMU_POS = [
  { label: '近·低', dist: 4, dy: 0.3 },
  { label: '近·高', dist: 4, dy: 2.2 },
  { label: '远·低', dist: 9, dy: 0.3 },
  { label: '远·高', dist: 9, dy: 2.2 },
];
const TIANMU_LYRIC_FADE = 1.6; // 被替换后原地淡出时长
const lyricSprites = [];       // 存活歌词精灵（含淡出中的旧句）
function tianmuParseLrc(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^((?:\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\])+)(.*)$/);
    if (!m) continue;
    const times = [...m[1].matchAll(/\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    const content = m[2].trim();
    for (const t of times) {
      const sec = (+t[1]) * 60 + (+t[2]) + (t[3] ? +(`0.${t[3]}`) : 0);
      out.push({ t: sec, text: content });
    }
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}
function tianmuLyricStyle() { return TIANMU_STYLES[tianmu.styleIdx % TIANMU_STYLES.length]; }
function tianmuFontFamily(st) {
  if (st.font === 'font-pixel') return 'ui-monospace, "Cascadia Mono", "Courier New", monospace';
  if (st.font === 'font-round') return '"Yuanti SC", "YouYuan", "PingFang SC", "Microsoft YaHei", sans-serif';
  return 'sans-serif';
}
/* 画布重绘：底层暗字 + 卡拉OK按已点亮宽度裁剪亮字 */
function tianmuDrawLyric(e, litCount) {
  const { canvas, ctx } = e;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.font = `${e.fontWeight} ${e.fontPx}px ${e.family}`;
  const cy = canvas.height / 2;
  ctx.fillStyle = e.isTitle ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.95)';
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 14;
  ctx.fillText(e.text, e.pad, cy);
  if (litCount > 0) {
    ctx.shadowColor = 'rgba(255,226,59,0.75)'; ctx.shadowBlur = 20;
    ctx.fillStyle = '#ffe23b';
    const litW = e.charW.slice(0, litCount).reduce((a, b) => a + b, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(e.pad, 0, litW, canvas.height); ctx.clip();
    ctx.fillText(e.text, e.pad, cy); ctx.restore();
  }
  e.tex.needsUpdate = true;
}
/* 生成一句歌词：按当前显示模式（前方悬浮/天幕飘字/屏幕字幕）+ 位置预设 */
function tianmuSpawnLyric(text, isTitle) {
  if (!text) return null;
  const st = tianmuLyricStyle();
  const mode = TIANMU_MODES[tianmu.modeIdx % TIANMU_MODES.length];
  tianmuRetireLyrics(); // 旧句退场
  if (mode.id === 'screen') return tianmuSpawnLyricDom(text, isTitle, st);
  return tianmuSpawnLyricSprite(text, isTitle, st, mode);
}
/* 屏幕字幕模式：DOM 字幕条（低=底部 高=顶部），CSS 动效，最省性能 */
function tianmuSpawnLyricDom(text, isTitle, st) {
  const el = document.getElementById('tianmu-lyric');
  if (!el) return null;
  el.className = '';
  const pos = TIANMU_POS[tianmu.posIdx % TIANMU_POS.length];
  tianmu.domEntry = { text, isTitle, isKaraoke: st.karaoke && !isTitle, chars: 0, kLit: 0 };
  if (st.font) el.classList.add(st.font);
  el.classList.toggle('as-top', pos.dy >= 1.5);
  if (isTitle) {
    el.classList.add('as-title');
    el.textContent = text;
  } else {
    el.classList.add(st.anim);
    if (st.karaoke) {
      el.textContent = '';
      const frag = document.createDocumentFragment();
      for (const ch of text) {
        const s = document.createElement('span');
        s.className = 'k-char'; s.textContent = ch;
        frag.appendChild(s);
      }
      el.appendChild(frag);
      tianmu.domEntry.chars = [...text].length;
    } else el.textContent = text;
  }
  void el.offsetWidth; // 强制重排以重启动画
  el.classList.add('show');
  return tianmu.domEntry;
}
/* 世界3D模式：CanvasTexture 文字精灵，固定在世界坐标不跟人走 */
function tianmuSpawnLyricSprite(text, isTitle, st, mode) {
  const family = tianmuFontFamily(st);
  const fontWeight = st.font === 'font-pixel' ? 700 : 900;
  let fontPx = isTitle ? 60 : 92;
  const meas = document.createElement('canvas').getContext('2d');
  meas.font = `${fontWeight} ${fontPx}px ${family}`;
  let textW = meas.measureText(text).width;
  if (textW > 960) { fontPx = Math.floor(fontPx * 960 / textW); meas.font = `${fontWeight} ${fontPx}px ${family}`; textW = meas.measureText(text).width; }
  const pad = 40;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(textW) + pad * 2; canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const charW = [...text].map(ch => { meas.font = `${fontWeight} ${fontPx}px ${family}`; return meas.measureText(ch).width; });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  sprite.renderOrder = 30;
  // 位置：沿视线方向取水平距离处，再抬到视线上方一点；天幕模式推远抬高、字放大
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const horizRaw = Math.hypot(dir.x, dir.z);
  const flat = horizRaw > 0.2 ? new THREE.Vector3(dir.x / horizRaw, 0, dir.z / horizRaw) : new THREE.Vector3(0, 0, -1);
  const pos = TIANMU_POS[tianmu.posIdx % TIANMU_POS.length];
  let d;
  if (mode.id === 'sky') {
    d = pos.dist * 4 + 16;
    const p = camera.position.clone().addScaledVector(flat, d);
    p.y = Math.max(p.y + pos.dy + 5, 6); // 高空贴着天幕
    sprite.position.copy(p);
  } else {
    d = pos.dist / Math.max(horizRaw, 0.25);
    const p = camera.position.clone().addScaledVector(dir, d);
    p.y = Math.max(p.y + pos.dy, 1.2); // 视线上方一点，别埋进地里
    sprite.position.copy(p);
  }
  // 字高按观察距离与视口宽度收敛：近了别糊满脸，长句横向也不出屏
  const vFov = ((camera.fov || 55) * Math.PI) / 180;
  const visW = 2 * d * Math.tan(vFov / 2) * (camera.aspect || 0.5625);
  const aspect = canvas.width / canvas.height;
  const hBase = Math.max(0.3, Math.min(d * 0.14, (visW * 0.9) / aspect));
  sprite.scale.set(hBase * aspect, hBase, 1);
  scene.add(sprite);
  const entry = {
    sprite, tex, canvas, ctx, text, isTitle, style: st, mode: mode.id,
    born: performance.now() / 1000, charW, textW, fontPx, family, fontWeight, pad,
    kLit: 0, dying: false,
    baseX: sprite.scale.x, baseYs: sprite.scale.y,
    px: sprite.position.x, py: sprite.position.y, pz: sprite.position.z,
    rx: flat.z, rz: -flat.x, // 横移方向（水平面内垂直于视线）
  };
  tianmuDrawLyric(entry, 0); // 所有样式都要首绘，否则纹理空白精灵不可见（卡拉OK后续逐字重绘）
  lyricSprites.push(entry);
  return entry;
}
function tianmuRetireLyrics() {
  for (const s of lyricSprites) s.dying = true;
  const el = document.getElementById('tianmu-lyric');
  if (el) { el.className = ''; el.textContent = ''; }
  tianmu.domEntry = null;
}
/* 每帧：按预设推进动效（上浮/弹跳/横移/淡出），卡拉OK由 tianmuLyricTick 重绘 */
function tianmuLyricFrame() {
  const now = performance.now() / 1000;
  for (let i = lyricSprites.length - 1; i >= 0; i--) {
    const e = lyricSprites[i];
    const age = now - e.born;
    if (e.dying) {
      const k = 1 - age / TIANMU_LYRIC_FADE;
      if (k <= 0) { scene.remove(e.sprite); e.tex.dispose(); e.sprite.material.dispose(); lyricSprites.splice(i, 1); }
      else e.sprite.material.opacity = k;
      continue;
    }
    const st = e.style;
    let op = 1, yOff = 0, xOff = 0, sc = 1;
    if (st.anim === 'anim-float') {
      op = age < 0.4 ? age / 0.4 : age < 3.2 ? 1 : Math.max(0, 1 - (age - 3.2));
      yOff = age < 0.4 ? -0.22 * (1 - age / 0.4) : (age - 0.4) * 0.1;
      sc = age < 0.4 ? 0.96 + 0.04 * (age / 0.4) : 1.02;
    } else if (st.anim === 'anim-bounce') {
      if (age < 0.58) { sc = 0.3 + 0.88 * (age / 0.58); op = age / 0.58; }
      else if (age < 1.0) sc = 1.18 - 0.24 * ((age - 0.58) / 0.42);
      else if (age < 1.37) sc = 0.94 + 0.06 * ((age - 1.0) / 0.37);
      op = age < 0.58 ? age / 0.58 : age < 2.88 ? 1 : Math.max(0, 1 - (age - 2.88) / 0.72);
      if (age > 2.88) yOff = -0.3 * ((age - 2.88) / 0.72);
    } else if (st.anim === 'anim-slide') {
      const p = Math.min(age / 4.2, 1);
      xOff = p < 0.12 ? 1.5 * (1 - p / 0.12) : p < 0.78 ? -0.75 * ((p - 0.12) / 0.66) : -0.75 - 0.75 * ((p - 0.78) / 0.22);
      op = p < 0.12 ? p / 0.12 : p < 0.78 ? 1 : Math.max(0, 1 - (p - 0.78) / 0.22);
    } else { // 卡拉OK：原地常驻直到下一句
      op = Math.min(age / 0.3, 1);
    }
    e.sprite.material.opacity = op;
    e.sprite.scale.set(e.baseX * sc, e.baseYs * sc, 1);
    e.sprite.position.set(e.px + e.rx * xOff, e.py + yOff, e.pz + e.rz * xOff);
  }
}
function tianmuLyricTick(cur) {
  const lrc = tianmu.lrc;
  if (!lrc.length) return;
  if (tianmu.lrcIdx >= lrc.length || cur < (lrc[tianmu.lrcIdx] ? lrc[tianmu.lrcIdx].t : -1)) tianmu.lrcIdx = -1; // 进度回退（切歌/拖动）
  let idx = -1, i = Math.max(tianmu.lrcIdx, 0);
  while (i < lrc.length && lrc[i].t <= cur) { idx = i; i++; }
  if (idx !== tianmu.lrcIdx) {
    tianmu.lrcIdx = idx;
    if (idx >= 0) tianmuSpawnLyric(lrc[idx].text, false);
    else tianmuRetireLyrics();
    if (idx >= 0) {
      tianmu.kStart = lrc[idx].t;
      tianmu.kEnd = lrc[idx + 1] ? lrc[idx + 1].t : lrc[idx].t + 6; // 末句按6秒唱完
    }
  }
  // 卡拉OK逐字点亮：按当前句内进度比例点亮（支持回退熄灭）
  if (idx >= 0) {
    const span = Math.max(tianmu.kEnd - tianmu.kStart, 0.001);
    const mode = TIANMU_MODES[tianmu.modeIdx % TIANMU_MODES.length];
    if (mode.id === 'screen') {
      const de = tianmu.domEntry;
      if (de && de.isKaraoke && de.chars) {
        const lit = Math.max(0, Math.min(de.chars, Math.ceil(((cur - tianmu.kStart) / span) * de.chars)));
        if (lit !== de.kLit) {
          de.kLit = lit;
          const el = document.getElementById('tianmu-lyric');
          el.querySelectorAll('.k-char').forEach((s, j) => s.classList.toggle('on', j < lit));
        }
      }
    } else {
      const e = lyricSprites.find(s => !s.dying && s.style.karaoke);
      if (e && e.charW.length) {
        const lit = Math.max(0, Math.min(e.charW.length, Math.ceil(((cur - tianmu.kStart) / span) * e.charW.length)));
        if (lit !== e.kLit) { e.kLit = lit; tianmuDrawLyric(e, lit); }
      }
    }
  }
}

/* ---- 整屏天幕视频：内翻球面 + 视频纹理，铺满整个天空 ---- */
function tianmuClearVideo() {
  if (tianmu.dome) { scene.remove(tianmu.dome); tianmu.dome.geometry.dispose(); tianmu.dome = null; }
  if (tianmu.videoTex) { tianmu.videoTex.dispose(); tianmu.videoTex = null; }
  if (tianmu.video) { try { tianmu.video.pause(); } catch (e) {} tianmu.video.remove(); tianmu.video = null; }
  if (tianmu.videoURL) { URL.revokeObjectURL(tianmu.videoURL); tianmu.videoURL = null; }
  const vs = document.getElementById('tianmu-video-status');
  if (vs) vs.textContent = '';
}
function tianmuVideoStatus(text) {
  const vs = document.getElementById('tianmu-video-status');
  if (vs) vs.textContent = text;
}
function tianmuSetVideo(file) {
  tianmuClearVideo();
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('webkit-playsinline', ''); // 旧版 iOS 内核
  v.loop = true;
  v.preload = 'auto';
  // 关键：部分手机内核（X5/WebView/iOS）不解码未挂进页面的视频，必须入 DOM（缩到页面外一角，不可见）
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1;';
  document.body.appendChild(v);
  v.src = URL.createObjectURL(file);
  tianmu.videoURL = v.src;
  tianmuVideoStatus('视频解码中…');
  v.addEventListener('loadedmetadata', () => {
    if (tianmu.video !== v) return; // 期间被替换
    try {
      tianmu.videoTex = new THREE.VideoTexture(v);
      tianmu.videoTex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({
        map: tianmu.videoTex, side: THREE.BackSide, transparent: true,
        opacity: settings.tianmuOpacity / 100, fog: false, depthWrite: false,
      });
      tianmu.dome = new THREE.Mesh(new THREE.SphereGeometry(88, 32, 16), mat);
      tianmu.dome.renderOrder = -1;
      scene.add(tianmu.dome);
      tianmuVideoStatus('天幕已展开 ✓');
      v.play().catch(() => { tianmuVideoStatus('天幕已就绪，点一下屏幕开始播放'); });
    } catch (e) { tianmuVideoStatus('⚠ 天幕创建失败，请换一个视频试试'); }
  });
  v.addEventListener('playing', () => { if (tianmu.video === v) tianmuVideoStatus('天幕播放中…'); });
  v.addEventListener('error', () => {
    if (tianmu.video !== v) return;
    tianmuVideoStatus('⚠ 这个视频的编码放不了：请用 H.264 编码的 MP4（剪映导出别选 H.265/高画质）');
  });
  tianmu.video = v;
}

/* ---- 每帧：音画对齐 / 歌词 ---- */
function tianmuTick() {
  requestAnimationFrame(tianmuTick);
  const a = tianmu.audio, v = tianmu.video;
  if (v && tianmu.dome) {
    const hasMusic = !a.paused && a.duration > 0 && v.duration > 0;
    if (hasMusic) {
      v.loop = false; // 跟着音乐走，音乐循环时视频按取模回卷
      const target = a.currentTime % v.duration;
      if (v.paused || v.ended || Math.abs(v.currentTime - target) > 0.35) {
        v.currentTime = target;
        v.play().catch(() => {});
      }
    } else {
      v.loop = true; // 没放音乐时自由循环
      if (v.paused && !document.hidden) v.play().catch(() => {});
    }
  }
  if (tianmu.lrc.length && !a.paused) tianmuLyricTick(a.currentTime);
  tianmuLyricFrame();
}
tianmuTick();

/* ---- 页面隐藏时暂停视频，回来继续（音乐照常） ---- */
document.addEventListener('visibilitychange', () => {
  const v = tianmu.video;
  if (!v || !tianmu.dome) return;
  if (document.hidden) { tianmu.videoWasPlaying = !v.paused; if (!v.paused) v.pause(); }
  else if (tianmu.videoWasPlaying) { tianmu.videoWasPlaying = false; v.play().catch(() => {}); }
});

/* ---- 真机兜底：部分内核要求手势才能放视频，任意点按都补一次播放尝试 ---- */
document.addEventListener('pointerdown', () => {
  const v = tianmu.video;
  if (v && tianmu.dome && v.paused && v.readyState >= 2 && !document.hidden) v.play().catch(() => {});
}, true);

/* ---- 面板 UI ---- */
const tianmuPanel = $('tianmu-panel');
function openTianmu() {
  closeSettings();
  tianmuPanel.style.display = 'flex';
}
function closeTianmu() { tianmuPanel.style.display = 'none'; }
function updateTianmuUI() {
  const now = $('tianmu-now');
  now.textContent = tianmu.hint || (tianmu.idx >= 0 ? `▶ ${tianmu.tracks[tianmu.idx].name}` : (tianmu.tracks.length ? '已就绪' : '未播放'));
  $('tianmu-toggle').textContent = tianmu.audio.paused ? '▶' : '⏸';
}
$('btn-tianmu-open').addEventListener('pointerdown', e => { e.stopPropagation(); sfx.click(); openTianmu(); });
$('btn-tianmu-back').addEventListener('click', () => { sfx.click(); closeTianmu(); });

$('tianmu-audio-files').addEventListener('change', e => {
  const files = [...e.target.files];
  if (!files.length) return;
  for (const t of tianmu.tracks) URL.revokeObjectURL(t.url);
  tianmu.tracks = files.map(f => ({ name: f.name, url: URL.createObjectURL(f) }));
  tianmu.lrc = []; tianmu.lrcIdx = -1;
  tianmuRetireLyrics();
  tianmuPlay(0);
});
$('tianmu-video-file').addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) tianmuSetVideo(f);
});
$('tianmu-lrc-file').addEventListener('change', e => {
  const f = e.target.files[0];
  if (!f) return;
  f.text().then(txt => { tianmu.lrc = tianmuParseLrc(txt); tianmu.lrcIdx = -1; tianmuRetireLyrics(); }).catch(() => {});
});

/* 内置示例：一键加载自带音乐+歌词，不选文件也能立刻看歌词效果 */
let tianmuDemoLoading = false;
async function tianmuLoadDemo() {
  if (tianmuDemoLoading) return;
  tianmuDemoLoading = true;
  try {
    for (const t of tianmu.tracks) URL.revokeObjectURL(t.url);
    tianmu.tracks = [{ name: '天幕示例曲', url: 'vendor/demo-song.mp3' }];
    const res = await fetch('vendor/demo-song.lrc');
    if (!res.ok) throw new Error(res.status);
    tianmu.lrc = tianmuParseLrc(await res.text());
    tianmu.lrcIdx = -1;
    tianmuRetireLyrics();
    tianmuPlay(0);
  } catch (err) {
    tianmu.hint = '示例加载失败，请用本地文件';
    updateTianmuUI();
  } finally {
    tianmuDemoLoading = false;
  }
}
$('tianmu-demo').addEventListener('pointerdown', e => { e.stopPropagation(); sfx.click(); tianmuLoadDemo(); });

/* 歌词三个极小入口：样式（动效+字体）/ 模式（显示方式）/ 位置（距离高度预设），点按循环切换，正在显示的句子立即重渲染 */
function tianmuRerenderLyric() {
  if (tianmu.lrcIdx >= 0 && tianmu.lrc.length) { tianmuSpawnLyric(tianmu.lrc[tianmu.lrcIdx].text, false); return; }
  const sp = lyricSprites.find(s => !s.dying && s.isTitle);
  if (tianmu.domEntry && tianmu.domEntry.isTitle) tianmuSpawnLyric(tianmu.domEntry.text, true);
  else if (sp) tianmuSpawnLyric(sp.text, true);
}
$('tianmu-lyric-style').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  tianmu.styleIdx = (tianmu.styleIdx + 1) % TIANMU_STYLES.length;
  $('tianmu-lyric-style').textContent = `🎨 ${TIANMU_STYLES[tianmu.styleIdx].label}`;
  tianmuRerenderLyric();
});
$('tianmu-lyric-mode').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  tianmu.modeIdx = (tianmu.modeIdx + 1) % TIANMU_MODES.length;
  $('tianmu-lyric-mode').textContent = `🧭 ${TIANMU_MODES[tianmu.modeIdx].label}`;
  tianmuRerenderLyric();
});
$('tianmu-lyric-pos').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  tianmu.posIdx = (tianmu.posIdx + 1) % TIANMU_POS.length;
  $('tianmu-lyric-pos').textContent = `📍 ${TIANMU_POS[tianmu.posIdx].label}`;
  tianmuRerenderLyric();
});

$('tianmu-prev').addEventListener('pointerdown', e => { e.stopPropagation(); sfx.click(); if (tianmu.tracks.length) tianmuPlay(tianmu.idx - 1); });
$('tianmu-next').addEventListener('pointerdown', e => { e.stopPropagation(); sfx.click(); if (tianmu.tracks.length) tianmuPlay(tianmu.idx + 1); });
$('tianmu-toggle').addEventListener('pointerdown', e => {
  e.stopPropagation();
  sfx.click();
  if (!tianmu.tracks.length) return;
  if (tianmu.audio.paused) {
    if (!tianmu.audio.src) tianmuPlay(0);
    else tianmu.audio.play().catch(() => {});
  } else {
    tianmu.audio.pause();
  }
  updateTianmuUI();
});

tianmu.audio.addEventListener('play', () => { tianmu.hint = ''; tianmuDuck(true); updateTianmuUI(); });
tianmu.audio.addEventListener('pause', () => { if (!tianmu.audio.ended) tianmuDuck(false); updateTianmuUI(); });
tianmu.audio.addEventListener('ended', () => { if (tianmu.tracks.length) tianmuPlay(tianmu.idx + 1); });

/* ==================== 4号窗：种植失败反馈 ==================== */
const placementFeedback = $('placement-feedback');
let feedbackT = null;
function showPlacementFeedback(type, row, col) {
  const def = PLANTS[type];
  let text;
  if (game.sun < def.cost) text = '阳光不足';
  else if (game.grid[row] && game.grid[row][col]) text = '这格已经有植物了';
  else text = '这里种不了';
  placementFeedback.textContent = text;
  placementFeedback.hidden = false;
  clearTimeout(feedbackT);
  feedbackT = setTimeout(() => { placementFeedback.hidden = true; }, 1400);
}

/* 4号窗：页面隐藏时停掉配乐，避免后台放歌 */
window.addEventListener('pagehide', () => { if (bgm) bgm.dispose(); });

/* 调试句柄（E2E 用） */
window.__vg = {
  get game() { return game; },
  get entities() { return entities; },
  get camera() { return camera; },
  get scene() { return scene; },
  view, fitCamera,
  startGame,
  selectCard,
  saveRun,
  consumeEvents,
  pause: () => pauseGame(),
  resume: () => resumeGame(),
  stats: () => stats,
  saveStore,
  showShopPanel,
  showAchPanel,
  earnCoins,
  checkAchievements,
  showCodex,
  tianmu,
};
