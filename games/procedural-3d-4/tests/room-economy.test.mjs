import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resetRoomEconomy } from '../room-economy.mjs';

const main = await readFile(new URL('../main.js', import.meta.url), 'utf8');

test('new round resets gold and draw counts for every connected player', () => {
  const state = resetRoomEconomy(['host','peer-a','peer-b'], 145);
  assert.deepEqual(state.golds, { host:145, 'peer-a':145, 'peer-b':145 });
  assert.deepEqual(state.draws, { host:0, 'peer-a':0, 'peer-b':0 });
});

test('room reset deduplicates ids and ignores invalid identities', () => {
  const state = resetRoomEconomy(['host','host','',null,7,'peer'], 80);
  assert.deepEqual(state.golds, { host:80, peer:80 });
  assert.deepEqual(state.draws, { host:0, peer:0 });
});

test('invalid starting gold is normalized safely', () => {
  const state = resetRoomEconomy(['host'], Number.NaN);
  assert.deepEqual(state.golds, { host:0 });
});

test('runtime only rebuilds room economy on the host', () => {
  assert.ok(main.includes('if (net.isHost){\n      const economy = resetRoomEconomy([net.id, ...Object.keys(net.peers)], state.gold);'));
});

test('host reconnect broadcasts a full state to already-known peers', () => {
  assert.ok(main.includes('for (const pid of Object.keys(net.peers)) netSendFull(pid);'));
});
