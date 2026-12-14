import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeMeta } from '../meta-state.mjs';

const main = await readFile(new URL('../main.js', import.meta.url), 'utf8');

const config = {
  defaultDeck:['spark','spike','hammer','frost','gold'],
  ballKeys:['spark','spike','hammer','frost','gold','holy','vine','chain','shade'],
  skinKeys:['classic','aurora','lava'], mapIds:['s','h','fork','ring','maze'],
  upgradeMax:{gold:5,life:5,dmg:5},
};

test('corrupted nested save values are normalized without throwing',()=>{
  const m=normalizeMeta({dust:'bad',up:null,seen:null,skins:null,deck:null,mapId:'missing',skin:'missing'},config);
  assert.equal(m.dust,0); assert.deepEqual(m.up,{gold:0,life:0,dmg:0});
  assert.equal(m.seen.spark,false); assert.equal(m.skins.classic,true);
  assert.deepEqual(m.deck,config.defaultDeck); assert.equal(m.mapId,'s'); assert.equal(m.skin,'classic');
});

test('upgrade levels are integer-clamped to configured limits',()=>{
  const m=normalizeMeta({up:{gold:99,life:-4,dmg:2.8}},config);
  assert.deepEqual(m.up,{gold:5,life:0,dmg:2});
});

test('valid progression and unique deck are preserved',()=>{
  const deck=['shade','vine','holy','chain','gold'];
  const m=normalizeMeta({dust:42.9,up:{gold:2},seen:{shade:true},skins:{aurora:true},skin:'aurora',mapId:'maze',deck},config);
  assert.equal(m.dust,42); assert.equal(m.up.gold,2); assert.equal(m.seen.shade,true);
  assert.equal(m.skin,'aurora'); assert.equal(m.mapId,'maze'); assert.deepEqual(m.deck,deck);
});

test('duplicate or unknown deck entries fall back to default',()=>{
  const m=normalizeMeta({deck:['spark','spark','spark','spark','spark']},config);
  assert.deepEqual(m.deck,config.defaultDeck);
});

test('locked skin cannot remain selected',()=>{
  const m=normalizeMeta({skin:'lava',skins:{aurora:true}},config);
  assert.equal(m.skin,'classic'); assert.equal(m.skins.classic,true);
});

test('non-object save input falls back to safe defaults',()=>{
  const m=normalizeMeta(null,config);
  assert.equal(m.dust,0); assert.deepEqual(m.deck,config.defaultDeck);
});

test('runtime normalizes persisted data before use',()=>{
  assert.ok(main.includes('meta = normalizeMeta(meta, {'));
});
