import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const main = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
assert.match(main, /点击任意位置继续/, 'mower tutorial copy tells the player to tap anywhere');
assert.match(main, /document\.addEventListener\('pointerdown',\s*continueFromMowerTutorial,\s*true\)/,
  'any screen position accepts pointer input during the mower explanation');
assert.match(main, /function continueFromMowerTutorial\(e\)[\s\S]*?game\.completeTutorial\(\)/,
  'any-position tap completes the tutorial without requiring the mower demo');
assert.doesNotMatch(main, /tutorialSpot\.addEventListener\('pointerdown',\s*activateTutorialMowerTarget\)/,
  'the mower model is no longer presented as a clickable target');
assert.match(main, /tutorialSkip\.textContent=t\.step==='meet_mower'\?'点击任意位置继续'/,
  'the visible tutorial prompt matches the actual interaction');
console.log('Tutorial mower anywhere-to-continue regression: 5/5 passed');
