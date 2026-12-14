// Rebuild the host-authoritative per-player economy for a new room round.
export function resetRoomEconomy(playerIds, startingGold){
  const ids = [...new Set((Array.isArray(playerIds) ? playerIds : []).filter(id => typeof id === 'string' && id.length > 0))];
  const gold = Number.isFinite(startingGold) ? Math.max(0, startingGold) : 0;
  return {
    golds: Object.fromEntries(ids.map(id => [id, gold])),
    draws: Object.fromEntries(ids.map(id => [id, 0])),
  };
}
