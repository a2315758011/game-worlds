// Validate persisted progression data before any UI or combat code reads nested fields.
export function normalizeMeta(input, config){
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const { defaultDeck, ballKeys, skinKeys, mapIds, upgradeMax } = config;
  const upSource = source.up && typeof source.up === 'object' && !Array.isArray(source.up) ? source.up : {};
  const seenSource = source.seen && typeof source.seen === 'object' && !Array.isArray(source.seen) ? source.seen : {};
  const skinsSource = source.skins && typeof source.skins === 'object' && !Array.isArray(source.skins) ? source.skins : {};
  const up = {};
  for (const [key, max] of Object.entries(upgradeMax)){
    const value = Number.isFinite(upSource[key]) ? Math.floor(upSource[key]) : 0;
    up[key] = Math.max(0, Math.min(max, value));
  }
  const seen = Object.fromEntries(ballKeys.map(key => [key, seenSource[key] === true]));
  const skins = Object.fromEntries(skinKeys.map(key => [key, key === 'classic' || skinsSource[key] === true]));
  const deckValid = Array.isArray(source.deck)
    && source.deck.length === defaultDeck.length
    && source.deck.every(key => ballKeys.includes(key))
    && new Set(source.deck).size === defaultDeck.length;
  const dust = Number.isFinite(source.dust) ? Math.max(0, Math.floor(source.dust)) : 0;
  const skin = skins[source.skin] ? source.skin : 'classic';
  return {
    dust, up, seen, skins, skin,
    mapId: mapIds.includes(source.mapId) ? source.mapId : 's',
    deck: deckValid ? source.deck.slice() : defaultDeck.slice(),
  };
}
