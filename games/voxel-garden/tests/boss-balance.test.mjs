import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, LEVELS, PLANTS, mulberry32 } from '../core.js';

test('满级无广告参考策略的最终Boss胜率不超过60%', () => {
  const upgrades = Object.fromEntries(Object.keys(PLANTS).map(type => [type, 30]));
  const attackers = ['peashooter', 'cactus', 'fireflower', 'starfruit', 'melonpult'];
  function play(seed) {
    const delay = LEVELS[19].firstDelay;
    const game = new Game({ levelIndex: 19, difficulty: 'normal', upgrades, unlockAll: true, unlockedLevel: 20, tutorial: false, rng: mulberry32(seed) });
    let time = 0, planAt = 0, sunflowerIndex = 0;
    let wallnutIndex = 0, wallnutReady = 0, tallnutIndex = 0, tallnutReady = 0;
    const attackIndex = Array(attackers.length).fill(0);
    const attackReady = Array(attackers.length).fill(delay);
    const plant = (type, row, col) => !!game.plant(type, row, col);
    while (game.state === 'playing' && time < 900) {
      for (const sun of [...game.suns]) game.collectSun(sun.id);
      if (time >= planAt) {
        planAt = time + 0.1;
        if (sunflowerIndex < 5 && time >= sunflowerIndex * 6) {
          const row = sunflowerIndex;
          if (!game.grid[row][0] && plant('sunflower', row, 0)) sunflowerIndex++;
        }
        if (time >= delay) {
          for (let i = 0; i < attackers.length; i++) {
            if (time < attackReady[i]) continue;
            const slot = attackIndex[i], row = (i + slot) % 5, col = 1 + i;
            if (col <= 5 && !game.grid[row][col] && plant(attackers[i], row, col)) {
              attackIndex[i]++;
              attackReady[i] = time + PLANTS[attackers[i]].cooldown;
            }
          }
          if (time >= wallnutReady && wallnutIndex < 5) {
            const row = wallnutIndex;
            if (!game.grid[row][7] && plant('wallnut', row, 7)) { wallnutIndex++; wallnutReady = time + 18; }
          }
          if (time >= tallnutReady && tallnutIndex < 5) {
            const row = tallnutIndex;
            if (!game.grid[row][8] && plant('tallnut', row, 8)) { tallnutIndex++; tallnutReady = time + 24; }
          }
        }
      }
      game.step(0.1);
      time += 0.1;
    }
    return game.state === 'won';
  }
  const wins = Array.from({ length: 100 }, (_, i) => play(8000 + i)).filter(Boolean).length;
  const winRate = wins / 100;
  console.log(`无广告满级参考布阵胜率：${wins}/100 = ${(winRate * 100).toFixed(0)}%`);
  assert.ok(winRate >= 0.45 && winRate <= 0.60, `reference win rate ${wins}/100 = ${winRate}`);
});
