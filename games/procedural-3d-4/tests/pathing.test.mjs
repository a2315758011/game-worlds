import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolvePathPosition } from '../pathing.mjs';

const main = await readFile(new URL('../main.js', import.meta.url), 'utf8');
const path = [[0,0],[3,0],[3,4]];

test('resolves a point within the first segment', () => {
  const p = resolvePathPosition(path, 2);
  assert.equal(p.done, false); assert.equal(p.segment, 0);
  assert.equal(p.progress, 2); assert.equal(p.x, 2); assert.equal(p.z, 0);
});

test('keeps cumulative progress after crossing a corner', () => {
  const p = resolvePathPosition(path, 4);
  assert.equal(p.done, false); assert.equal(p.segment, 1);
  assert.equal(p.segmentDistance, 1); assert.equal(p.progress, 4);
  assert.equal(p.x, 3); assert.equal(p.z, 1);
});

test('preserves cumulative progress at exact segment boundaries', () => {
  const p = resolvePathPosition(path, 3);
  assert.equal(p.segment, 0); assert.equal(p.progress, 3);
  assert.equal(p.x, 3); assert.equal(p.z, 0);
});

test('marks distances beyond the crystal endpoint as leaked', () => {
  const p = resolvePathPosition(path, 7.01);
  assert.equal(p.done, true); assert.equal(p.progress, 7.01);
});

test('skips zero-length path segments safely', () => {
  const p = resolvePathPosition([[0,0],[0,0],[0,5]], 2);
  assert.equal(p.done, false); assert.equal(p.segment, 1);
  assert.equal(p.x, 0); assert.equal(p.z, 2);
});

test('runtime movement uses cumulative progress, not segment-local distance', () => {
  assert.ok(main.includes('positionOnPath(e, e.progress + sp*dt);'));
  assert.ok(main.includes('progress:startProgress'));
});

test('boss summons reuse the boss route and spawn just behind it', () => {
  assert.ok(main.includes("makeEnemy('grunt', 60, 2.0, 5, 0, Math.max(0, e.progress - 1.25), e.path);"));
});
