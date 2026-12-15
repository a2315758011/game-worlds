// 万人围城 · 音频（WebAudio，CC0 音效，jsDelivr 接入 + GitHub raw 兜底）
const BASE = [
  'https://cdn.jsdelivr.net/gh/a2315758011/game-assets@main/audio/',
  'https://raw.githubusercontent.com/a2315758011/game-assets/main/audio/',
];

const FILES = {
  shoot: 'war-combat-sounds/gunshot-2.ogg',
  hit: 'kenney-impact-sounds/impactSoft_medium_000.ogg',
  kill: 'kenney-impact-sounds/impactPlate_medium_000.ogg',
  explode: 'war-combat-sounds/explosion-1.ogg',
  levelup: 'kenney-music-jingles/jingles_HIT00.ogg',
  click: 'kenney-interface-sounds/click_001.ogg',
  hurt: 'kenney-impact-sounds/impactMetal_heavy_000.ogg',
  boss: 'war-combat-sounds/railgun-1.ogg',
  death: 'kenney-music-jingles/jingles_HIT04.ogg',
};

export function createAudio() {
  let ctx = null, enabled = true, lastShoot = 0;
  const buffers = {};
  const failed = new Set();

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function load(name) {
    if (buffers[name] || failed.has(name)) return Promise.resolve(buffers[name]);
    const tryUrl = (i) => fetch(BASE[i] + FILES[name])
      .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(ab => ctx.decodeAudioData(ab))
      .then(buf => { buffers[name] = buf; return buf; })
      .catch(() => { if (i + 1 < BASE.length) return tryUrl(i + 1); failed.add(name); return null; });
    return tryUrl(0);
  }

  function preload() { ensure(); Object.keys(FILES).forEach(load); }

  function play(name, vol = 0.5, rate = 1) {
    if (!enabled) return;
    const c = ensure(); if (!c) return;
    if (name === 'shoot') { // 射击节流：最快 90ms 一声
      const now = c.currentTime;
      if (now - lastShoot < 0.09) return;
      lastShoot = now;
      vol = 0.18;
    }
    const buf = buffers[name];
    if (!buf) { load(name); return; }
    const src = c.createBufferSource();
    src.buffer = buf; src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(g); g.connect(c.destination);
    src.start();
  }

  return { preload, play, setEnabled(v) { enabled = v; }, get enabled() { return enabled; } };
}
