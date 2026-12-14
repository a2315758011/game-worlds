import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../core.js';

function runTicks(game, count = 110) {
  for (let i = 0; i < count; i += 1) game.step(1 / 60);
}

test('same-lane peashooter reaches its fire cadence and emits a projectile', () => {
  const game = new Game({ tutorial: false, rng: () => 0.5 });
  game.plant('peashooter', 2, 3);
  const zombie = game.spawnZombie('normal', 2);
  zombie.x = 7;

  runTicks(game);

  const shots = game.events.filter((event) => event.type === 'peaShot');
  assert.equal(shots.length, 1);
  assert.equal(shots[0].projectile.row, 2);
  assert.equal(shots[0].projectile.col, 3);
  assert.equal(shots[0].projectile.id, 1);
});

test('multiple same-lane shooters emit distinct projectile snapshots', () => {
  const game = new Game({ tutorial: false, rng: () => 0.5 });
  game.sun = 1000;
  game.plant('peashooter', 2, 2);
  game.plant('snowpea', 2, 4);
  const zombie = game.spawnZombie('normal', 2);
  zombie.x = 8;

  runTicks(game);

  const shots = game.events.filter((event) => event.type === 'peaShot');
  assert.equal(shots.length, 2);
  assert.deepEqual(shots.map((event) => event.projectile.id), [1, 2]);
  assert.ok(shots.every((event) => event.projectile.row === 2));
  assert.ok(shots.every((event) => Number.isInteger(event.projectile.id)));
});
test('chomper visibly winds up before killing its target', () => {
  const game = new Game({ tutorial: false, rng: () => 0.5 });
  game.sun = 500;
  const plant = game.plant('chomper', 2, 3);
  const zombie = game.spawnZombie('normal', 2);
  zombie.x = 4.4;

  runTicks(game, 10);
  assert.ok(game.zombies.includes(zombie), 'target must remain alive during the windup');
  assert.ok(plant.chompWindup > 0, 'windup state must be active before the bite');
  assert.equal(plant.chewing, 0);

  runTicks(game, 40);
  assert.ok(!game.zombies.includes(zombie), 'target is eaten only after the windup completes');
  assert.ok(plant.chewing > 0, 'successful bite must enter the chewing cooldown');
  const eaten = game.events.find((event) => event.type === 'zombieDied' && event.id === zombie.id);
  assert.equal(eaten?.eaten, true);
  assert.equal(eaten?.plantId, plant.id);
});

test('chomper cancels its windup if the locked target disappears', () => {
  const game = new Game({ tutorial: false, rng: () => 0.5 });
  game.sun = 500;
  const plant = game.plant('chomper', 2, 3);
  const zombie = game.spawnZombie('normal', 2);
  zombie.x = 4.4;

  runTicks(game, 4);
  assert.ok(plant.chompWindup > 0);
  game.zombies.splice(game.zombies.indexOf(zombie), 1);
  runTicks(game, 2);

  assert.equal(plant.chompWindup, 0);
  assert.equal(plant.chompTargetId, null);
  assert.equal(plant.chewing, 0);
});

test('projectile hit event carries the stable projectile ID for the view layer', () => {
  const game = new Game({ tutorial: false, rng: () => 0.5 });
  game.plant('peashooter', 2, 3);
  const zombie = game.spawnZombie('normal', 2);
  zombie.x = 4.15;

  runTicks(game, 100);
  const hit = game.events.find((event) => event.type === 'peaHit');
  assert.ok(hit, 'projectile should reach the target');
  assert.equal(hit.projectileId, 1);
  assert.equal(hit.id, zombie.id);
  assert.ok(Number.isFinite(hit.x));
});
