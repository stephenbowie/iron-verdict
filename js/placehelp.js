// Read-only placement diagnostics. Mirrors canPlaceAt in sim.js (never mutates state).
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const ADJ = 3, ADJ_WATER = 10; // keep in sync with sim.js
  MC.placeReason = function (g, pid, type, tx, ty) {
    const def = MC.DEFS && MC.DEFS[type];
    if (!def || def.kind !== 'building' || !g || !g.map) return '';
    tx |= 0; ty |= 0;
    const T = MC.TERRAIN, m = g.map, p = g.players[pid];
    const w = def.size[0], h = def.size[1];
    if (tx < 0 || ty < 0 || tx + w > m.width || ty + h > m.height) return 'Off the map';
    let fog = false, water = false, ore = false, rough = false, occ = false;
    for (let y = ty; y < ty + h; y++) {
      for (let x = tx; x < tx + w; x++) {
        const i = y * m.width + x, t = m.terrain[i];
        if (g._occ[i]) occ = true;
        if (def.water) { if (t !== T.WATER) water = true; }
        else if (t === T.WATER) water = true;
        else if (t !== T.GRASS && t !== T.SAND && t !== T.ROAD) rough = true;
        if (m.ore[i] > 0) ore = true;
        if (p && g.options.shroud && !def.water && !p.explored[i]) fog = true;
      }
    }
    if (fog) return 'Fog: explore first';
    if (water) return def.water ? 'Must be on water' : 'Cannot build on water';
    if (rough) return 'Unbuildable terrain';
    if (ore) return 'Not on ore';
    if (occ) return 'Blocked by a building';
    for (const u of g._units) {
      if (u.dead || u.hidden || (u.def && u.def.move === 'air' && u.altitude > 0.35)) continue;
      if (u.x > tx - 0.1 && u.x < tx + w + 0.1 && u.y > ty - 0.1 && u.y < ty + h + 0.1 && (u.owner !== pid || def.water)) return 'Blocked by a unit';
    }
    const gap = def.water ? ADJ_WATER : ADJ;
    for (const b of g._blds) {
      if (b.dead || b.owner !== pid || b.def.faction === 'neutral') continue;
      if (b.def.role === 'wall' && def.role !== 'wall') continue;
      const dx = Math.max(b.tx - (tx + w), tx - (b.tx + b.def.size[0]));
      const dy = Math.max(b.ty - (ty + h), ty - (b.ty + b.def.size[1]));
      if (dx <= gap && dy <= gap) return '';
    }
    return 'Too far from your base';
  };
})();
