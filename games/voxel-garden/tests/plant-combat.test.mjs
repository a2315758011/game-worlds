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
});


test('crushing attack events identify the zombie so the view can animate the stomp', () => {
  const game = new Game({ tutorial: false, rng: () => 0.5 });
  game.plant('wallnut', 2, 1);
  const giant = game.spawnZombie('giant', 2);
  giant.x = 1.5;

  game.step(1 / 60);

  const crush = game.events.find((event) => event.type === 'plantCrushed');
  assert.ok(crush);
  assert.equal(crush.zombieId, giant.id);
  assert.equal(crush.zombieType, 'giant');
});
