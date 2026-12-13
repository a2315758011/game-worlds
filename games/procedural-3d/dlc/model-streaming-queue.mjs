// Prioritize pending GLB loads by distance from the local player.
// The queue re-sorts while work is in flight so movement changes the next picks.
export class ModelStreamingQueue {
  constructor(options = {}) {
    this.getPlayerPosition = typeof options.getPlayerPosition === 'function'
      ? options.getPlayerPosition : () => ({ x: 0, z: 0 });
    this.concurrency = Math.max(1, Math.floor(Number(options.concurrency) || 1));
    this.batchDelayMs = Math.max(0, Number(options.batchDelayMs) || 0);
    this.resortIntervalMs = Math.max(16, Number(options.resortIntervalMs) || 120);
    this.pending = [];
    this.active = 0;
    this.sequence = 0;
    this.timer = null;
    this.disposed = false;
  }

  enqueue(item, load) {
    if (typeof load !== 'function') return Promise.reject(new TypeError('load must be a function'));
    if (this.disposed) return Promise.reject(new Error('model queue is disposed'));
    return new Promise((resolve, reject) => {
      this.pending.push({ item, load, resolve, reject, sequence: this.sequence++ });
      this.schedule(this.batchDelayMs);
    });
  }

  readPlayerPosition() {
    try {
      const p = this.getPlayerPosition() || {};
      const x = Number(p.x), z = Number(p.z);
      return { x: Number.isFinite(x) ? x : 0, z: Number.isFinite(z) ? z : 0 };
    } catch (_) {
      return { x: 0, z: 0 };
    }
  }

  distanceSq(entry, player) {
    const x = Number(entry.item && entry.item.x);
    const z = Number(entry.item && entry.item.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return Infinity;
    const dx = x - player.x, dz = z - player.z;
    return dx * dx + dz * dz;
  }

  schedule(delay) {
    if (this.disposed) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.pump();
    }, delay);
  }

  pump() {
    if (this.disposed) return;
    const player = this.readPlayerPosition();
    this.pending.sort((a, b) =>
      this.distanceSq(a, player) - this.distanceSq(b, player) || a.sequence - b.sequence
    );

    while (this.active < this.concurrency && this.pending.length) {
      const entry = this.pending.shift();
      try {
        if (entry.item && typeof entry.item.isValid === 'function' && !entry.item.isValid()) {
          entry.resolve(null);
          continue;
        }
      } catch (_) {
        entry.resolve(null);
        continue;
      }

      this.active++;
      Promise.resolve()
        .then(() => entry.load(entry.item))
        .then(entry.resolve, entry.reject)
        .finally(() => {
          this.active = Math.max(0, this.active - 1);
          if (this.pending.length) this.schedule(0);
        });
    }

    // Keep re-evaluating distance while requests are active; a moving player
    // changes which queued model should be fetched next.
    if (this.pending.length) this.schedule(this.resortIntervalMs);
  }

  getStats() {
    return { pending: this.pending.length, active: this.active, concurrency: this.concurrency };
  }

  dispose() {
    this.disposed = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    for (const entry of this.pending.splice(0)) entry.resolve(null);
  }
}
