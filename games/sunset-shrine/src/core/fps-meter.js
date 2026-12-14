// 帧率读数：滚动 FPS、近 30 秒最低帧率与卡顿计数，供真机验收 30 帧基线
// 点击读数可收起/展开，偏好存 localStorage；切后台不计入。
const LOW_WINDOW_MS = 30_000;
const STUTTER_MS = 250;      // 单帧超过 250ms 记一次明显卡顿
const IGNORE_MS = 1000;      // 超过 1s 视为切后台恢复，不计

export class FpsMeter {
  constructor() {
    this.el = null;
    this.hidden = localStorage.getItem('shrine_fps_hidden') === '1';
    this.frames = [];            // 最近 1s 窗口内的帧时间戳
    this.lows = [];              // [{t, fps}] 近 30s 每秒均值
    this.secStart = performance.now();
    this.secFrames = 0;
    this.stutters = 0;
    this.lastT = performance.now();
    this.lastRender = 0;
    this.curFps = 0;
  }

  attach(el) {
    this.el = el;
    el.addEventListener('click', () => {
      this.hidden = !this.hidden;
      localStorage.setItem('shrine_fps_hidden', this.hidden ? '1' : '0');
      this.render(true);
    });
    this.render(true);
  }

  sample(now) {
    const dt = now - this.lastT;
    this.lastT = now;
    if (document.hidden || dt >= IGNORE_MS) {
      // 切后台或恢复首帧：不计卡顿，重开秒窗
      this.secStart = now;
      this.secFrames = 0;
      this.frames.length = 0;
      return;
    }
    if (dt > STUTTER_MS) this.stutters++;

    this.frames.push(now);
    this.secFrames++;
    const cutoff = now - 1000;
    while (this.frames.length && this.frames[0] < cutoff) this.frames.shift();

    if (now - this.secStart >= 1000) {
      const fps = Math.round(this.secFrames * 1000 / (now - this.secStart));
      this.curFps = fps;
      this.lows.push({ t: now, fps });
      while (this.lows.length && this.lows[0].t < now - LOW_WINDOW_MS) this.lows.shift();
      this.secStart = now;
      this.secFrames = 0;
    }
    if (now - this.lastRender >= 500) this.render();
  }

  render(force = false) {
    if (!this.el) return;
    this.lastRender = performance.now();
    if (this.hidden) {
      this.el.textContent = '帧率';
      this.el.classList.add('folded');
      return;
    }
    this.el.classList.remove('folded');
    const low30 = this.lows.length ? Math.min(...this.lows.map((l) => l.fps)) : this.curFps;
    const grade = low30 >= 30 ? 'good' : low30 >= 22 ? 'warn' : 'bad';
    this.el.textContent = `FPS ${this.curFps || '--'} · 低 ${low30 || '--'}${this.stutters ? ` · 卡顿${this.stutters}` : ''}`;
    this.el.dataset.grade = grade;
  }

  report() {
    const low30 = this.lows.length ? Math.min(...this.lows.map((l) => l.fps)) : null;
    return { fps: this.curFps || null, low30, stutters: this.stutters };
  }
}
