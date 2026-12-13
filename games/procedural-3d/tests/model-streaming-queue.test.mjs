import test from 'node:test';
import assert from 'node:assert/strict';
import { ModelStreamingQueue } from '../dlc/model-streaming-queue.mjs';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, timeout = 1000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (fn()) return;
    await wait(5);
  }
  throw new Error('timed out waiting for condition');
}

test('loads nearest models first, independent of map restore order', async () => {
  const started = [];
  const queue = new ModelStreamingQueue({ concurrency: 1, batchDelayMs: 8 });
  await Promise.all([
    queue.enqueue({ id: 'far', x: 40, z: 0 }, item => started.push(item.id)),
    queue.enqueue({ id: 'middle', x: 12, z: 0 }, item => started.push(item.id)),
    queue.enqueue({ id: 'near', x: 2, z: 0 }, item => started.push(item.id))
  ]);
  assert.deepEqual(started, ['near', 'middle', 'far']);
  queue.dispose();
});

test('re-sorts queued models after the player moves', async () => {
  let player = { x: 0, z: 0 };
  let releaseActive;
  const started = [];
  const queue = new ModelStreamingQueue({
    getPlayerPosition: () => player, concurrency: 1, batchDelayMs: 0, resortIntervalMs: 16
  });
  const active = queue.enqueue({ id: 'active', x: 0, z: 0 }, () =>
    new Promise(resolve => { releaseActive = resolve; })
  );
  await until(() => typeof releaseActive === 'function');
  const far = queue.enqueue({ id: 'far', x: 100, z: 0 }, item => started.push(item.id));
  const near = queue.enqueue({ id: 'near', x: 10, z: 0 }, item => started.push(item.id));
  player = { x: 99, z: 0 };
  await wait(35);
  releaseActive('done');
  await Promise.all([active, far, near]);
  assert.deepEqual(started, ['far', 'near']);
  queue.dispose();
});

test('skips placements removed before their load starts', async () => {
  let called = false;
  const queue = new ModelStreamingQueue({ concurrency: 1, batchDelayMs: 0 });
  const result = await queue.enqueue({ x: 1, z: 1, isValid: () => false }, () => { called = true; });
  assert.equal(result, null);
  assert.equal(called, false);
  queue.dispose();
});

test('a failed model does not block the remaining queue', async () => {
  const queue = new ModelStreamingQueue({ concurrency: 1, batchDelayMs: 0 });
  const failed = queue.enqueue({ x: 1, z: 0 }, () => { throw new Error('bad glb'); });
  const passed = queue.enqueue({ x: 2, z: 0 }, () => 'loaded');
  const [a, b] = await Promise.allSettled([failed, passed]);
  assert.equal(a.status, 'rejected');
  assert.equal(b.status, 'fulfilled');
  assert.equal(b.value, 'loaded');
  queue.dispose();
});

test('never exceeds configured parallel load count', async () => {
  let active = 0, peak = 0;
  const queue = new ModelStreamingQueue({ concurrency: 2, batchDelayMs: 0 });
  const jobs = Array.from({ length: 7 }, (_, i) => queue.enqueue({ x: i, z: 0 }, async () => {
    active++; peak = Math.max(peak, active);
    await wait(12);
    active--;
  }));
  await Promise.all(jobs);
  assert.equal(peak, 2);
  queue.dispose();
});
