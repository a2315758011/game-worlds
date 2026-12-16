import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const main = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

assert.match(main, /tutorialSpot\.addEventListener\('pointerdown',\s*activateTutorialMowerTarget\)/,
  'the highlighted mower target must accept pointer input');
assert.match(main, /function activateTutorialMowerTarget\(e\)[\s\S]*?game\.startTutorialMowerDemo\(\)/,
  'clicking the mower target must start the real mower demo');
assert.match(main, /if\(t\.step==='meet_mower'\)tutorialSpot\.classList\.add\('tutorial-clickable'\)/,
  'the mower target is clickable only during the instruction step');
assert.match(html, /#tutorial-spot\.tutorial-clickable\s*\{[^}]*pointer-events:auto[^}]*cursor:pointer/s,
  'the highlighted mower target must receive pointer events and look interactive');
assert.match(main, /点击左侧金色高亮的割草机/,
  'the tutorial copy must describe the actual clickable target');
console.log('Tutorial mower UI regression: 5/5 passed');
