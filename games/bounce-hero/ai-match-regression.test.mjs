import test from 'node:test';
import assert from 'node:assert/strict';
import { tickEnemies, onEnemyDeath } from './enemy.js';

test('enemy aura calculations are isolated by match side', () => {
  const commander = { id: 'p-commander', etype: 'commander', col: 0, y: 0, hp: 100, maxHp: 100, speed: 1 };
  const playerAlly = { id: 'p-ally', etype: 'grunt', col: 1, y: 0, hp: 50, maxHp: 100, speed: 1 };
  const botAlly = { id: 'b-ally', etype: 'grunt', col: 0.5, y: 0, hp: 50, maxHp: 100, speed: 1 };

  tickEnemies([commander, playerAlly], 0.016, { auraScope: 'player-side', monsters: [commander, playerAlly], spawn() {} });
  tickEnemies([botAlly], 0.016, { auraScope: 'bot-side', monsters: [botAlly], spawn() {} });

  assert.ok(playerAlly._auraSpeed > 1, 'player ally should receive its own commander aura');
  assert.equal(botAlly._auraSpeed, 1, 'AI-side ally must not inherit player commander aura');
});

test('healing aura only sees units in the supplied side group', () => {
  const healer = { id: 'p-healer', etype: 'healer', col: 0, y: 0, hp: 100, maxHp: 100, speed: 1 };
  const playerAlly = { id: 'p-injured', etype: 'grunt', col: 1, y: 0, hp: 40, maxHp: 100, speed: 1 };
  const botAlly = { id: 'b-injured', etype: 'grunt', col: 0.5, y: 0, hp: 40, maxHp: 100, speed: 1 };

  tickEnemies([healer, playerAlly], 1.1, { auraScope: 'player-side', monsters: [healer, playerAlly], spawn() {} });
  assert.ok(playerAlly.hp > 40, 'healer should heal its own side');
  assert.equal(botAlly.hp, 40, 'other side must remain untouched');
});

test('splitter death produces exactly three reinforcements', () => {
  const spawned = [];
  const splitter = { id: 'splitter-1', etype: 'splitter', col: 2, y: 1, hp: 0, maxHp: 100, speed: 1 };
  const events = onEnemyDeath(splitter, { spawn: list => spawned.push(...list), blocks: [], monsters: [], wave: 1 });
  assert.equal(spawned.length, 3);
  assert.ok(events.some(event => event.kind === 'split'));
});

test('bomber death stuns only the tower collection supplied by its owner', () => {
  const playerTower = { col: 2, row: 1, stunT: 0 };
  const botTower = { col: 2, row: 1, stunT: 0 };
  const bomber = { id: 'bot-bomber', etype: 'bomber', col: 2, y: 1, hp: 0, maxHp: 100, speed: 1 };
  onEnemyDeath(bomber, { spawn() {}, blocks: [botTower], monsters: [], wave: 1 });
  assert.ok(botTower.stunT > 0, 'owner-side tower should be stunned');
  assert.equal(playerTower.stunT, 0, 'opponent tower must not be affected');
});
