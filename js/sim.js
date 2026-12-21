// Mochi Command — game simulation. No DOM.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const T = MC.TERRAIN;
  const TAU = Math.PI * 2;
  const CATS = ['building', 'defense', 'infantry', 'vehicle', 'air', 'naval'];
  const ADJ = 3, ADJ_WATER = 10;
  const PATH_BUDGET = 24000;
  const HARVEST_RATE = 110;
  const BUILD_SECONDS_PER_CREDIT = 0.02;
  // Picnic Buggy: weapon by passenger type (null = repair rig).
  const IFV_WEAPON = {
    m_infantry: 'turretGun', e_infantry: 'turretGun', m_engineer: null, e_engineer: null, m_dog: 'bite', e_dog: 'bite',
    u_blight: 'flakGun', c_vane: 'sniper', c_roe: 'rocketTube', c_quinn: 'prismRay', c_marr: 'flakCannon',
    c_korr: 'mortar', c_sahra: 'sniper', c_nettle: 'flakCannon', c_hakon: 'teslaArc',
    m_sniper: 'sniper', m_rocketeer: 'rocketTube', m_spy: 'popgun', m_hero: 'pistol', e_hero: 'pistol',
    e_flak: 'flakCannon', e_shock: 'teslaArc', e_bomber: 'mortar', e_mind: 'prismRay',
  };

  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
  function turnTo(a, b, max) { const d = angDiff(a, b); return Math.abs(d) <= max ? b : a + Math.sign(d) * max; }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ───────────────────────── basic queries ─────────────────────────
  function get(g, id) { const e = g.entities.get(id); return e && !e.dead ? e : null; }
  MC.isEnemy = function (g, a, b) {
    if (a < 0 || b < 0 || a === b) return false;
    return g.players[a].team !== g.players[b].team;
  };
  const allied = (g, a, b) => a >= 0 && b >= 0 && g.players[a].team === g.players[b].team;
  const isAir = (e) => e.kind === 'unit' && e.def.move === 'air' && e.altitude > 0.35;
  const isInf = (e) => e.kind === 'unit' && e.def.cat === 'infantry';
  const domainOf = (def) => (def.move === 'air' ? -1 : def.move === 'water' ? 2 : def.move === 'hover' || def.move === 'amphib' ? 1 : 0);
  const inBounds = (g, tx, ty) => tx >= 0 && ty >= 0 && tx < g.map.width && ty < g.map.height;
  const terrainAt = (g, x, y) => g.map.terrain[clamp(y | 0, 0, g.map.height - 1) * g.map.width + clamp(x | 0, 0, g.map.width - 1)];

  function passable(g, d, tx, ty) {
    if (tx < 0 || ty < 0 || tx >= g.map.width || ty >= g.map.height) return false;
    if (d < 0) return true;
    const i = ty * g.map.width + tx;
    if (g._occ[i]) return false;
    const t = g.map.terrain[i];
    if (d === 2) return t === T.WATER || t === T.BRIDGE;
    if (t === T.ROCK || t === T.TREE) return false;
    return d === 1 || t !== T.WATER;
  }

  // Distance from a point to an entity's body.
  function distTo(x, y, t) {
    if (t.kind === 'building') {
      const w = t.def.size[0], h = t.def.size[1];
      const dx = Math.max(t.tx - x, 0, x - (t.tx + w)), dy = Math.max(t.ty - y, 0, y - (t.ty + h));
      return Math.hypot(dx, dy);
    }
    return Math.max(0, Math.hypot(t.x - x, t.y - y) - t.def.radius * 0.6);
  }

  function emit(g, ev) {
    g.events.push(ev);
    if (g.events.length > 600) g.events.splice(0, g.events.length - 400);
  }
  function fx(g, kind, x, y, o) {
    const f = Object.assign({ kind, x, y, x2: x, y2: y, size: 1, t: 0, dur: 0.4, color: '#ffffff', text: '' }, o);
    g.effects.push(f);
    if (g.effects.length > 700) g.effects.splice(0, g.effects.length - 600);
    return f;
  }

  // ───────────────────────── spatial index ─────────────────────────
  const CELL = 4;
  function rebuildIndex(g) {
    const cw = g._cw;
    for (const c of g._cells) c.length = 0;
    g._units.length = 0;
    g._blds.length = 0;
    for (const e of g.entities.values()) {
      if (e.dead) continue;
      if (e.kind === 'building') { g._blds.push(e); continue; }
      g._units.push(e);
      if (e.hidden) continue;
      g._cells[((e.y / CELL) | 0) * cw + ((e.x / CELL) | 0)].push(e);
    }
  }
  // Calls fn for every visible unit and building within r of (x,y).
  function forNear(g, x, y, r, fn) {
    const cw = g._cw, ch = g._ch, pad = r + 1;
    const x0 = Math.max(0, ((x - pad) / CELL) | 0), x1 = Math.min(cw - 1, ((x + pad) / CELL) | 0);
    const y0 = Math.max(0, ((y - pad) / CELL) | 0), y1 = Math.min(ch - 1, ((y + pad) / CELL) | 0);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const cell = g._cells[cy * cw + cx];
        for (let i = 0; i < cell.length; i++) {
          const e = cell[i];
          if (!e.dead && !e.hidden && distTo(x, y, e) <= r) fn(e);
        }
      }
    }
    for (let i = 0; i < g._blds.length; i++) {
      const b = g._blds[i];
      if (!b.dead && Math.abs(b.x - x) <= r + 2 && Math.abs(b.y - y) <= r + 2 && distTo(x, y, b) <= r) fn(b);
    }
  }

  MC.entityAt = function (g, x, y) {
    let best = null, bd = 1e9;
    for (const e of g.entities.values()) {
      if (e.dead || e.hidden || e.kind !== 'unit') continue;
      const d = dist(x, y, e.x, e.y - (isAir(e) ? 0.0 : 0));
      if (d < Math.max(0.45, e.def.radius + 0.15) && d < bd) { bd = d; best = e; }
    }
    if (best) return best;
    for (const e of g.entities.values()) {
      if (e.dead || e.kind !== 'building') continue;
      if (x >= e.tx && x < e.tx + e.def.size[0] && y >= e.ty && y < e.ty + e.def.size[1]) return e;
    }
    return null;
  };

  MC.isVisible = function (g, pid, x, y) {
    const p = g.players[pid];
    if (!p) return true;
    if (!inBounds(g, x | 0, y | 0)) return false;
    return p.visible[(y | 0) * g.map.width + (x | 0)] === 1;
  };
  MC.canSee = function (g, pid, e) {
    if (!e || e.dead || e.hidden) return false;
    if (e.owner === pid || allied(g, pid, e.owner)) return true;
    if (e.def.submerged && e.cloaked && !(e._det & (1 << pid))) return false;
    if (e.kind === 'building') {
      const p = g.players[pid];
      if (!p) return true;
      for (let y = e.ty; y < e.ty + e.def.size[1]; y++)
        for (let x = e.tx; x < e.tx + e.def.size[0]; x++)
          if (p.visible[y * g.map.width + x]) return true;
      return false;
    }
    return MC.isVisible(g, pid, e.x, e.y);
  };
  // Can this entity be picked as an automatic target by `by`?
  function targetable(g, by, t) {
    if (!MC.isEnemy(g, by.owner, t.owner) || t.dead || t.hidden) return false;
    if (t.cloaked && !(t._det & (1 << by.owner))) return false;
    if (t.disguise && t.disguise.owner !== undefined && !by.def.detector) return false;
    return MC.canSee(g, by.owner, t);
  }

  // ───────────────────────── entities ─────────────────────────
  function makeEntity(g, type, owner) {
    const def = MC.DEFS[type];
    const e = {
      id: g._nextId++, type, def, kind: def.kind, owner, x: 0, y: 0, tx: 0, ty: 0, hp: def.hp, maxHp: def.hp,
      facing: Math.PI / 2, turretFacing: Math.PI / 2, order: { type: 'idle', x: 0, y: 0, targetId: 0 }, queue: [],
      moving: false, firingT: 99, buildAnim: 1, cargo: 0, passengers: [], vet: 0, kills: 0, rank: 0, deployed: false,
      altitude: def.move === 'air' ? 1 : 0, ammo: def.ammo || 0, invulnT: 0, rallyX: null, rallyY: null, repairing: false,
      selling: 0, disguise: null, mindControlledBy: 0, controlling: [], hidden: false, cloaked: false, dead: false,
      _cd: 0, _xp: 0, _scan: g.rng() * 0.4, _auto: 0, _path: null, _pi: 0, _goal: null, _pending: false, _det: 0,
      _load: 0, _container: 0, _attacker: 0, _stuckT: 0, _lx: 0, _ly: 0, _fails: 0,
      _slow: 0, _stun: 0, _hurtT: 99, _aDmg: 0, _aArm: 0, _aSpd: 0, _aRate: 0, _aShield: 0, _bDmg: 0, _bArm: 0, _bSpd: 0, _bT: 0, _veil: 0,
    };
    if (def.champion) Object.assign(e, { champion: true, level: 1, xp: 0, cds: [0, 0], auraRadius: def.auraRadius, _xpTotal: 0 });
    fitHp(g, e, true);
    g.entities.set(e.id, e);
    return e;
  }
  // ───── nation perks ─────
  function perk(g, owner) { return (owner >= 0 && MC.PERKS[g.players[owner].nation]) || {}; }
  // Recompute max hp for the owner's perks and champion level; keeps the damage fraction.
  function fitHp(g, e, full) {
    const d = e.def, k = perk(g, e.owner);
    let max = d.hp;
    if (d.kind === 'building') max *= k.buildingHp || 1;
    else if (d.cat === 'vehicle') max *= k.vehicleHp || 1;
    if (e.champion) max *= 1 + 0.18 * (e.level - 1);
    max = Math.round(max);
    e.hp = full ? max : e.hp * (max / e.maxHp);
    e.maxHp = max;
  }
  function spawnUnit(g, type, owner, x, y) {
    const e = makeEntity(g, type, owner);
    e.x = x; e.y = y; e.tx = x | 0; e.ty = y | 0; e._lx = x; e._ly = y;
    g._units.push(e);
    g._cells[((e.y / CELL) | 0) * g._cw + ((e.x / CELL) | 0)].push(e);
    return e;
  }
  function occupy(g, b, id) {
    for (let y = b.ty; y < b.ty + b.def.size[1]; y++)
      for (let x = b.tx; x < b.tx + b.def.size[0]; x++) g._occ[y * g.map.width + x] = id;
    g._occVer++;
  }
  function placeBuilding(g, e, tx, ty) {
    e.tx = tx; e.ty = ty; e.x = tx + e.def.size[0] / 2; e.y = ty + e.def.size[1] / 2;
    occupy(g, e, e.id);
  }
  function spawnBuilding(g, type, owner, tx, ty, instant) {
    const e = makeEntity(g, type, owner);
    placeBuilding(g, e, tx, ty);
    e.buildAnim = instant ? 1 : 0;
    g._blds.push(e);
    g._rev++;
    return e;
  }

  function nearestFree(g, d, x, y, maxR, accept) {
    const bx = x | 0, by = y | 0;
    for (let r = 0; r <= maxR; r++) {
      let best = null, bd = 1e9;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : Math.max(1, 2 * r)) {
          const tx = bx + dx, ty = by + dy;
          if (!passable(g, d, tx, ty) || (accept && !accept(tx, ty))) continue;
          const dd = dist(x, y, tx + 0.5, ty + 0.5);
          if (dd < bd) { bd = dd; best = { x: tx + 0.5, y: ty + 0.5 }; }
        }
      }
      if (best) return best;
    }
    return null;
  }
  // A free spot around a building for a unit of domain d, preferring the front.
  function exitSpot(g, b, d) {
    const [w, h] = b.def.size;
    for (let r = 1; r <= 3; r++) {
      const c = [];
      for (let x = b.tx - r; x < b.tx + w + r; x++) c.push([x, b.ty + h - 1 + r]);
      c.sort((p, q) => Math.abs(p[0] + 0.5 - b.x) - Math.abs(q[0] + 0.5 - b.x));
      for (let y = b.ty + h - 2 + r; y >= b.ty - r; y--) c.push([b.tx - r, y], [b.tx + w - 1 + r, y]);
      for (let x = b.tx - r; x < b.tx + w + r; x++) c.push([x, b.ty - r]);
      // "Front" faces the middle of the map, so mirrored bases get mirrored exits.
      const flip = b.y > g.map.height / 2;
      for (let [x, y] of c) {
        if (flip) { x = 2 * b.tx + w - 1 - x; y = 2 * b.ty + h - 1 - y; }
        if (passable(g, d, x, y)) return { x: x + 0.5, y: y + 0.5 };
      }
    }
    return nearestFree(g, d, b.x, b.y, 12);
  }

  // ───────────────────────── player tech / structures ─────────────────────────
  function tech(g, p) {
    if (p._tech && p._tech.rev === g._rev) return p._tech;
    const t = { rev: g._rev, roles: new Set(), producers: {}, count: {}, list: [] };
    for (const e of g.entities.values()) {
      if (e.dead || e.owner !== p.id) continue;
      if (e.kind !== 'building') continue;
      t.list.push(e);
      t.count[e.type] = (t.count[e.type] || 0) + 1;
      if (e.buildAnim < 1 || e.selling > 0) continue;
      if (e.def.role) {
        t.roles.add(e.def.role);
        if (e.def.role === 'hq') for (const c of ['building', 'defense']) (t.producers[c + e.def.faction] ||= []).push(e.id);
      }
      t.roles.add(e.type);
      for (const c of [e.def.produces, e.def.alsoProduces]) if (c) (t.producers[c + e.def.faction] ||= []).push(e.id);
    }
    p._tech = t;
    return t;
  }

  MC.canProduce = function (g, pid, type) {
    const p = g.players[pid], def = MC.DEFS[type];
    if (!p || !def || !def.buildable || p.defeated) return false;
    if (def.super && !g.options.superweapons) return false;
    if (def.nation && def.nation !== p.nation) return false;
    if (def.champion && p.champion) return false;
    const t = tech(g, p);
    if (!t.producers[def.cat + def.faction]) return false;
    for (const r of def.req) if (!t.roles.has(r)) return false;
    return true;
  };
  MC.available = function (g, pid) {
    const out = { building: [], defense: [], infantry: [], vehicle: [], air: [], naval: [] };
    for (const id in MC.DEFS) if (MC.canProduce(g, pid, id)) out[MC.DEFS[id].cat].push(id);
    return out;
  };

  function countOwned(g, pid, type) {
    let n = 0;
    for (const e of g.entities.values()) {
      if (e.dead || e.owner !== pid) continue;
      if (e.type === type) n++;
    }
    for (const q of g.players[pid].queues[MC.DEFS[type].cat]) if (q.type === type) n++;
    return n;
  }
  function padInfo(g, pid) {
    let total = 0, used = 0;
    for (const e of g.entities.values()) {
      if (e.dead || e.owner !== pid) continue;
      if (e.kind === 'building') { if (e.def.padCount && e.buildAnim >= 1) total += e.def.padCount; }
      else if (e.def.needsPad) used++;
    }
    return { total, used };
  }

  // ───────────────────────── placement ─────────────────────────
  function canPlaceAt(g, pid, type, tx, ty, noAdj, ignoreId) {
    const def = MC.DEFS[type];
    if (!def || def.kind !== 'building') return false;
    const [w, h] = def.size, m = g.map, p = g.players[pid];
    if (tx < 0 || ty < 0 || tx + w > m.width || ty + h > m.height) return false;
    for (let y = ty; y < ty + h; y++) {
      for (let x = tx; x < tx + w; x++) {
        const i = y * m.width + x, t = m.terrain[i];
        if (g._occ[i]) return false;
        if (def.water) { if (t !== T.WATER) return false; }
        else if (t !== T.GRASS && t !== T.SAND && t !== T.ROAD) return false;
        if (m.ore[i] > 0) return false;
        if (p && g.options.shroud && !noAdj && !def.water && !p.explored[i]) return false;
      }
    }
    for (const u of g._units) {
      if (u.dead || u.hidden || u.id === ignoreId || isAir(u)) continue;
      if (u.x > tx - 0.1 && u.x < tx + w + 0.1 && u.y > ty - 0.1 && u.y < ty + h + 0.1 && (u.owner !== pid || def.water)) return false;
    }
    if (noAdj) return true;
    const gap = def.water ? ADJ_WATER : ADJ;
    for (const b of g._blds) {
      if (b.dead || b.owner !== pid || b.def.faction === 'neutral') continue;
      if (b.def.role === 'wall' && def.role !== 'wall') continue;
      const dx = Math.max(b.tx - (tx + w), tx - (b.tx + b.def.size[0]));
      const dy = Math.max(b.ty - (ty + h), ty - (b.ty + b.def.size[1]));
      if (dx <= gap && dy <= gap) return true;
    }
    return false;
  }
  MC.canPlace = function (g, pid, type, tx, ty) { return canPlaceAt(g, pid, type, tx | 0, ty | 0, false, 0); };

  function evictUnits(g, b) {
    for (const u of g._units) {
      if (u.dead || u.hidden || isAir(u) || domainOf(u.def) < 0) continue;
      if (u.x < b.tx || u.x >= b.tx + b.def.size[0] || u.y < b.ty || u.y >= b.ty + b.def.size[1]) continue;
      const s = exitSpot(g, b, domainOf(u.def));
      if (s) { u._goal = s; u._path = [s]; u._pi = 0; u._pending = false; if (u.order.type === 'idle') setOrder(u, 'move', s.x, s.y); }
    }
  }

  // ───────────────────────── orders ─────────────────────────
  function clearPath(e) { e._path = null; e._goal = null; e._pi = 0; e._pending = false; e.moving = false; e._fails = 0; e._stuckT = 0; }
  function setOrder(e, type, x, y, targetId) {
    e.order = { type, x: x === undefined ? e.x : x, y: y === undefined ? e.y : y, targetId: targetId || 0 };
    e._auto = 0; e._grp = 0; e._phase = null; e._wait = 0;
    clearPath(e);
  }
  function nextOrder(g, e) {
    const q = e.queue.shift();
    if (q) setOrder(e, q.type, q.x, q.y, q.targetId);
    else setOrder(e, 'idle');
  }
  function release(g, ctl) {
    for (const id of ctl.controlling) {
      const t = get(g, id);
      if (!t || t.mindControlledBy !== ctl.id) continue;
      t.mindControlledBy = 0;
      t.owner = t._origOwner;
      t.queue.length = 0;
      setOrder(t, 'idle');
      g._rev++;
    }
    ctl.controlling.length = 0;
  }

  // Assign spread-out destinations to a group.
  function groupMove(g, units, x, y, type, queued) {
    const serial = ++g._serial;
    const sorted = units.slice().sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y));
    const taken = [];
    let idx = 0, ring = 0, step = 0;
    const apply = (e, px, py) => {
      if (queued && e.order.type !== 'idle') e.queue.push({ type, x: px, y: py, targetId: 0 });
      else { if (!queued) e.queue.length = 0; setOrder(e, type, px, py); e._grp = serial; e._phase = null; }
    };
    while (idx < sorted.length && ring < 40) {
      const count = ring === 0 ? 1 : ring * 6;
      const a = (step / count) * TAU + ring * 0.3;
      const px = clamp(x + Math.cos(a) * ring * 0.56, 0.3, g.map.width - 0.3);
      const py = clamp(y + Math.sin(a) * ring * 0.56, 0.3, g.map.height - 0.3);
      const e = sorted[idx];
      const r = e.def.radius + 0.03, d = domainOf(e.def);
      // If the click itself is blocked, the first unit still takes it; pathing finds the closest tile.
      const ok = (ring === 0 || passable(g, d, px | 0, py | 0)) && !taken.some((t) => dist(t.x, t.y, px, py) < t.r + r);
      if (ok) { taken.push({ x: px, y: py, r }); apply(e, px, py); idx++; }
      if (++step >= count) { step = 0; ring++; }
    }
    for (; idx < sorted.length; idx++) apply(sorted[idx], x, y);
  }

  function capacityUsed(g, t) {
    let n = 0;
    for (const id of t.passengers) { const u = get(g, id); if (u) n += u.def.cat === 'infantry' ? 1 : 3; }
    return n;
  }
  function canBoard(g, u, t) {
    if (u === t || u.kind !== 'unit') return false;
    if (t.kind === 'building') {
      if (!t.def.garrison || !u.def.canGarrison || t.buildAnim < 1) return false;
      if (t.owner !== -1 && !allied(g, u.owner, t.owner)) return false;
      return t.passengers.length < t.def.garrison;
    }
    if (!t.def.transport || t.owner !== u.owner) return false;
    const water = t.def.move === 'hover';
    if (!water && (u.def.cat !== 'infantry' || u.def.move === 'air')) return false;
    if (water && (u.def.cat === 'air' || u.def.cat === 'naval' || u.def.move === 'air')) return false;
    return capacityUsed(g, t) + (u.def.cat === 'infantry' ? 1 : 3) <= t.def.transport;
  }

  // Decide what "go into / use that thing" means for one unit.
  function enterKind(g, u, t) {
    const d = u.def;
    if (u.kind !== 'unit' || !t || t.dead) return null;
    if (d.engineer && t.kind === 'building') {
      if (MC.isEnemy(g, u.owner, t.owner)) return t.def.faction !== 'neutral' || t.def.capturable ? 'capture' : null;
      if (t.def.capturable && t.owner !== u.owner) return 'capture';
      if (t.owner >= 0 && t.hp < t.maxHp) return 'fix';
    }
    if (d.spy) {
      if (t.kind === 'building' && MC.isEnemy(g, u.owner, t.owner)) return 'infiltrate';
      if (t.kind === 'unit' && isInf(t) && !t.champion && MC.isEnemy(g, u.owner, t.owner)) return 'disguise';
    }
    if (d.id === 'e_shock' && t.type === 'e_tesla' && t.kind === 'building' && allied(g, u.owner, t.owner)) return 'charge';
    if (canBoard(g, u, t)) return 'board';
    if (t.kind === 'building' && t.owner === u.owner && d.cat !== 'infantry') {
      if (d.harvester && t.def.role === 'refinery') return 'return';
      if (t.def.repairs && (d.cat === 'vehicle')) return 'service';
      if (t.def.role === 'shipyard' && d.cat === 'naval') return 'service';
    }
    return null;
  }
  function orderEnter(g, u, t, kind) {
    u.queue.length = 0;
    if (kind === 'disguise') { u.disguise = { type: t.type, owner: t.owner }; return; }
    if (kind === 'return') { setOrder(u, 'return', t.x, t.y, t.id); return; }
    setOrder(u, kind === 'charge' ? 'charge' : 'enter', t.x, t.y, t.id);
  }
  function orderAttack(g, u, t, force) {
    if (u === t) return false;
    const d = u.def;
    if (d.engineer || d.spy) {
      const k = enterKind(g, u, t);
      if (k) { orderEnter(g, u, t, k); return true; }
      return false;
    }
    if (!force && !MC.isEnemy(g, u.owner, t.owner)) return false;
    const useful = (d.c4 && (t.kind === 'building' || (d.swims && t.def.cat === 'naval'))) ||
      (d.mindControl && canCharm(g, u, t)) || (d.parasite && t.kind === 'unit' && t.def.cat === 'vehicle' && !t.def.parasite) ||
      (!d.parasite && weaponKeys(g, u).some((k) => canHit(g, MC.WEAPONS[k], u, t)));
    if (!useful) return false;
    u.queue.length = 0;
    setOrder(u, 'attack', t.x, t.y, t.id);
    u._force = !!force;
    return true;
  }

  // ───────────────────────── commands ─────────────────────────
  MC.cmd = function (g, pid, c) {
    const p = g.players[pid];
    if (!p || !c || g.over || p.defeated) return false;
    // Online: hold the local player's order so both computers apply it on the same turn.
    if (g.net && !g.net.applying && pid === g.net.localId) { g.net.queue(c); return true; }
    const mine = (id) => { const e = get(g, id); return e && e.owner === pid ? e : null; };
    const ids = (c.ids || []).map(mine).filter((e) => e && !e.hidden);
    const units = ids.filter((e) => e.kind === 'unit' && !e._attached);
    const x = clamp(+c.x || 0, 0.05, g.map.width - 0.05), y = clamp(+c.y || 0, 0.05, g.map.height - 0.05);
    const unqueue = (e) => { e.queue.length = 0; };

    switch (c.type) {
      case 'move': case 'attackMove': {
        for (const b of ids) if (b.kind === 'building' && (b.def.produces || b.def.alsoProduces)) { b.rallyX = x; b.rallyY = y; }
        if (!units.length) return ids.length > 0;
        groupMove(g, units, x, y, c.type, c.queued);
        return true;
      }
      case 'attack': {
        const t = get(g, c.targetId);
        if (!t || t.hidden) return false;
        let ok = false;
        for (const e of ids) {
          if (e.kind === 'building') {
            if (e.def.weapon && (c.force || MC.isEnemy(g, pid, t.owner))) { e.order = { type: 'attack', x: t.x, y: t.y, targetId: t.id }; ok = true; }
          } else if (orderAttack(g, e, t, c.force)) ok = true;
        }
        return ok;
      }
      case 'forceFire': {
        let ok = false;
        for (const e of ids) {
          if (!weaponKeys(g, e).some((k) => MC.WEAPONS[k].ground)) continue;
          if (e.kind === 'unit') { unqueue(e); setOrder(e, 'forceFire', x, y); } else e.order = { type: 'forceFire', x, y, targetId: 0 };
          ok = true;
        }
        return ok;
      }
      case 'stop': {
        for (const e of ids) {
          unqueue(e);
          if (e.kind === 'unit') { setOrder(e, 'idle'); e._attacker = 0; e._idleHarvest = 1e9; }
          else e.order = { type: 'idle', x: e.x, y: e.y, targetId: 0 };
        }
        return ids.length > 0;
      }
      case 'guard': {
        for (const e of units) { unqueue(e); setOrder(e, 'guard', e.x, e.y); }
        return units.length > 0;
      }
      case 'scatter': {
        for (const e of units) {
          const a = g.rng() * TAU, r = 1.2 + g.rng() * 1.6;
          unqueue(e);
          setOrder(e, 'move', clamp(e.x + Math.cos(a) * r, 0.3, g.map.width - 0.3), clamp(e.y + Math.sin(a) * r, 0.3, g.map.height - 0.3));
        }
        return units.length > 0;
      }
      case 'deploy': {
        let ok = false;
        for (const e of ids) if (deploy(g, p, e)) ok = true;
        return ok;
      }
      case 'harvest': {
        const rest = [];
        for (const e of units) {
          if (!e.def.harvester) { rest.push(e); continue; }
          unqueue(e);
          setOrder(e, 'harvest', x, y);
        }
        if (rest.length) groupMove(g, rest, x, y, 'move', false);
        return units.length > 0;
      }
      case 'enter': {
        const t = get(g, c.targetId);
        if (!t || t.hidden) return false;
        let ok = false;
        for (const e of units) {
          const k = enterKind(g, e, t);
          if (k) { orderEnter(g, e, t, k); ok = true; }
        }
        return ok;
      }
      case 'unload': {
        let ok = false;
        for (const e of ids) {
          if (!e.passengers.length) continue;
          if (e.kind === 'building') unloadAll(g, e);
          else { unqueue(e); setOrder(e, 'unload'); }
          ok = true;
        }
        return ok;
      }
      case 'produce': return produce(g, p, c.what);
      case 'hold': case 'cancel': {
        const def = MC.DEFS[c.what];
        if (!def) return false;
        const q = p.queues[def.cat];
        if (!q) return false;
        if (c.type === 'hold') {
          const it = q.find((i) => i.type === c.what);
          if (!it || it.ready) return false;
          it.onHold = true;
          return true;
        }
        for (let i = q.length - 1; i >= 0; i--) {
          if (q[i].type !== c.what) continue;
          p.credits += q[i].paid;
          q.splice(i, 1);
          return true;
        }
        return false;
      }
      case 'place': {
        const def = MC.DEFS[c.what];
        if (!def || def.kind !== 'building') return false;
        const q = p.queues[def.cat];
        const it = q[0];
        if (!it || it.type !== c.what || !it.ready) return false;
        const tx = c.x | 0, ty = c.y | 0;
        if (!canPlaceAt(g, pid, c.what, tx, ty, false, 0)) { emit(g, { type: 'cannotPlace', player: pid }); return false; }
        q.shift();
        const b = spawnBuilding(g, c.what, pid, tx, ty, def.role === 'wall');
        evictUnits(g, b);
        p.stats.built++;
        if (def.role === 'wall') onBuilt(g, b);
        return true;
      }
      case 'sell': {
        const b = mine(c.targetId);
        if (!b || b.kind !== 'building' || b.selling > 0 || b.buildAnim < 1 || b.def.faction === 'neutral') return false;
        b.selling = 0.001;
        b.repairing = false;
        g._rev++;
        return true;
      }
      case 'repair': {
        const b = mine(c.targetId);
        if (!b || b.kind !== 'building' || b.selling > 0) return false;
        b.repairing = !b.repairing && b.hp < b.maxHp;
        return true;
      }
      case 'primary': {
        const b = mine(c.targetId);
        if (!b || b.kind !== 'building' || !(b.def.produces || b.def.alsoProduces)) return false;
        for (const cat of [b.def.produces, b.def.alsoProduces]) if (cat) p.primary[cat] = b.id;
        return true;
      }
      case 'rally': {
        const b = mine(c.targetId);
        if (!b || b.kind !== 'building') return false;
        b.rallyX = x; b.rallyY = y;
        return true;
      }
      case 'super': return launchSuper(g, p, c);
      case 'ability': {
        let ok = false;
        for (const e of ids) if (e.champion && orderAbility(g, e, c.slot === 1 ? 1 : 0, x, y)) ok = true;
        return ok;
      }
    }
    return false;
  };

  function deploy(g, p, e) {
    const d = e.def;
    if (e.kind === 'building') {
      if (d.undeploy && e.buildAnim >= 1 && !e.selling) {
        occupy(g, e, 0);
        transform(g, e, d.undeploy);
        g._rev++;
        return true;
      }
      if (e.passengers.length) { unloadAll(g, e); return true; }
      return false;
    }
    if (d.deploysTo) {
      const b = MC.DEFS[d.deploysTo], tx = (e.x | 0) - (b.size[0] >> 1), ty = (e.y | 0) - (b.size[1] >> 1);
      if (!canPlaceAt(g, e.owner, d.deploysTo, tx, ty, true, e.id)) { emit(g, { type: 'cannotPlace', player: e.owner }); return false; }
      transform(g, e, d.deploysTo);
      placeBuilding(g, e, tx, ty);
      e.buildAnim = 0;
      g._rev++;
      evictUnits(g, e);
      return true;
    }
    if (d.spy) {
      if (e.disguise) { e.disguise = null; return true; }
      const foe = g.players.find((o) => MC.isEnemy(g, p.id, o.id) && !o.defeated);
      if (!foe) return false;
      e.disguise = { type: foe.faction === 'ember' ? 'e_infantry' : 'm_infantry', owner: foe.id };
      return true;
    }
    if (e.passengers.length) { e.queue.length = 0; setOrder(e, 'unload'); return true; }
    if (d.harvester) { e.queue.length = 0; setOrder(e, 'return'); return true; }
    if (d.needsPad) { setOrder(e, 'idle'); return true; }
    if (e.controlling.length) { release(g, e); return true; }
    return false;
  }
  // Change an entity's type in place (keeps its id, so selections survive).
  function transform(g, e, type) {
    const def = MC.DEFS[type];
    e.type = type; e.def = def; e.kind = def.kind;
    fitHp(g, e, false);
    e.queue.length = 0; e.repairing = false; e.selling = 0; e.buildAnim = 1;
    e.rallyX = e.rallyY = null;
    setOrder(e, 'idle');
    e.tx = e.x | 0; e.ty = e.y | 0;
    const list = def.kind === 'unit' ? g._units : g._blds, other = def.kind === 'unit' ? g._blds : g._units;
    const i = other.indexOf(e);
    if (i >= 0) other.splice(i, 1);
    if (!list.includes(e)) list.push(e);
  }

  // ───────────────────────── production ─────────────────────────
  function produce(g, p, type) {
    const def = MC.DEFS[type];
    if (!def) return false;
    const q = p.queues[def.cat];
    if (!q) return false;
    if (q[0] && q[0].type === type && q[0].onHold) { q[0].onHold = false; return true; }
    const held = q.find((i) => i.type === type && i.onHold);
    if (held) { held.onHold = false; return true; }
    if (!MC.canProduce(g, p.id, type)) return false;
    if ((def.cat === 'building' || def.cat === 'defense') && q.length) return false;
    if (q.length >= 30) return false;
    if (def.limit && countOwned(g, p.id, type) >= def.limit) return false;
    if (def.needsPad) {
      const pads = padInfo(g, p.id);
      if (pads.used + p.queues.air.filter((i) => MC.DEFS[i.type].needsPad).length >= pads.total) return false;
    }
    q.push({ type, progress: 0, paid: 0, ready: false, onHold: false });
    return true;
  }

  function producerFor(g, p, def) {
    const list = tech(g, p).producers[def.cat + def.faction];
    if (!list) return null;
    const prim = get(g, p.primary[def.cat]);
    if (prim && list.includes(prim.id)) return prim;
    return get(g, list[0]);
  }

  function updateProduction(g, p, dt) {
    for (const cat of CATS) {
      const q = p.queues[cat];
      const it = q[0];
      if (!it || it.onHold) continue;
      const def = MC.DEFS[it.type];
      if (!MC.canProduce(g, p.id, it.type)) {
        // Lost the prerequisite: wait, unless the producer is completely gone.
        if (!tech(g, p).producers[def.cat + def.faction]) { p.credits += it.paid; q.shift(); }
        continue;
      }
      if (!it.ready) {
        const n = tech(g, p).producers[def.cat + def.faction].length;
        const speed = Math.min(2, 1 + 0.25 * (n - 1)) * (p.lowPower ? 0.5 : 1);
        const time = Math.max(3, def.cost * BUILD_SECONDS_PER_CREDIT) / (def.cat === 'vehicle' ? perk(g, p.id).vehicleBuild || 1 : 1);
        let dp = Math.min(1 - it.progress, (dt * speed) / time);
        const cost = MC.costFor(p.nation, it.type);
        const need = cost * dp;
        if (need > p.credits) {
          dp *= need > 0 ? Math.max(0, p.credits) / need : 0;
          if (g.time - (p._noFundsT || -99) > 8) { p._noFundsT = g.time; emit(g, { type: 'noFunds', player: p.id }); }
        }
        const pay = cost * dp;
        p.credits -= pay; it.paid += pay; it.progress += dp;
        if (it.progress >= 1 - 1e-6) {
          it.progress = 1; it.ready = true;
          if (def.kind === 'building') emit(g, { type: 'ready', player: p.id, category: cat, what: it.type });
        }
      }
      if (it.ready && def.kind === 'unit') {
        const b = producerFor(g, p, def);
        if (b && spawnProduced(g, p, b, it.type)) {
          q.shift();
          if (def.cat === 'infantry' && !def.limit) {
            const vat = tech(g, p).list.find((e) => e.def.cloner && e.buildAnim >= 1);
            if (vat) spawnProduced(g, p, vat, it.type);
          }
        }
      }
    }
  }

  function findPad(g, owner) {
    const used = new Set();
    for (const u of g._units) if (!u.dead && u.owner === owner && u._pad) used.add(u._pad.bid + ':' + u._pad.slot);
    for (const b of g._blds) {
      if (b.dead || b.owner !== owner || !b.def.padCount || b.buildAnim < 1) continue;
      for (let s = 0; s < b.def.padCount; s++) if (!used.has(b.id + ':' + s)) return { bid: b.id, slot: s };
    }
    return null;
  }
  const padPos = (b, slot) => ({ x: b.x + (slot % 2 ? 0.48 : -0.48), y: b.y + (slot < 2 ? -0.48 : 0.48) });

  function spawnProduced(g, p, b, type) {
    const def = MC.DEFS[type];
    let e;
    if (def.needsPad) {
      const pad = findPad(g, p.id);
      if (!pad) return false;
      const pp = padPos(g.entities.get(pad.bid), pad.slot);
      e = spawnUnit(g, type, p.id, pp.x, pp.y);
      e._pad = pad; e.altitude = 0;
    } else {
      const spot = def.move === 'air' ? { x: b.x, y: b.ty + b.def.size[1] + 0.5 } : exitSpot(g, b, domainOf(def));
      if (!spot) return false;
      e = spawnUnit(g, type, p.id, clamp(spot.x, 0.3, g.map.width - 0.3), clamp(spot.y, 0.3, g.map.height - 0.3));
      if (def.champion) p.champion = { type, level: 1, reviveIn: 0, entityId: e.id, _xp: 0 };
      else if (p._vet[def.cat]) promote(g, e, 1, true);
      if (!def.harvester) {
        if (b.rallyX != null) setOrder(e, 'move', b.rallyX + (g.rng() - 0.5), b.rallyY + (g.rng() - 0.5));
        else {
          const away = domainOf(def) < 0 ? { x: e.x, y: e.y + 1.5 } : nearestFree(g, domainOf(def), e.x + (g.rng() - 0.5) * 3, e.y + 1 + g.rng(), 4);
          if (away) setOrder(e, 'move', away.x, away.y);
        }
      }
    }
    p.stats.built++;
    emit(g, { type: 'trained', player: p.id, what: type, x: e.x, y: e.y });
    return true;
  }

  function onBuilt(g, b) {
    const p = g.players[b.owner];
    g._rev++;
    if (!p) return;
    emit(g, { type: 'built', player: b.owner, what: b.type, x: b.x, y: b.y });
    if (b.def.freeUnit) {
      const s = exitSpot(g, b, 0);
      if (s) spawnUnit(g, b.def.freeUnit, b.owner, s.x, s.y);
    }
    if (b.def.super) emit(g, { type: 'superDetected', player: b.owner, super: b.def.super, x: b.x, y: b.y });
    for (const cat of [b.def.produces, b.def.alsoProduces]) if (cat && !get(g, p.primary[cat])) p.primary[cat] = b.id;
  }

  // ───────────────────────── pathfinding ─────────────────────────
  function components(g, d) {
    let c = g._comp[d];
    if (c && c.ver === g._occVer) return c.id;
    const w = g.map.width, h = g.map.height, n = w * h;
    if (!c) c = g._comp[d] = { ver: -1, id: new Int32Array(n), stack: new Int32Array(n) };
    c.ver = g._occVer;
    const id = c.id, stack = c.stack, ok = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ok[y * w + x] = passable(g, d, x, y) ? 1 : 0;
    id.fill(0);
    let label = 0;
    for (let s = 0; s < n; s++) {
      if (!ok[s] || id[s]) continue;
      id[s] = ++label;
      let sp = 0;
      stack[sp++] = s;
      while (sp) {
        const i = stack[--sp], x = i % w;
        if (x > 0 && ok[i - 1] && !id[i - 1]) { id[i - 1] = label; stack[sp++] = i - 1; }
        if (x < w - 1 && ok[i + 1] && !id[i + 1]) { id[i + 1] = label; stack[sp++] = i + 1; }
        if (i >= w && ok[i - w] && !id[i - w]) { id[i - w] = label; stack[sp++] = i - w; }
        if (i < n - w && ok[i + w] && !id[i + w]) { id[i + w] = label; stack[sp++] = i + w; }
      }
    }
    return id;
  }

  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  function astar(g, d, start, goal) {
    const S = g._astar, w = g.map.width, h = g.map.height;
    const { G, from, seen, closed, hi, hf } = S;
    const stamp = ++S.stamp;
    const gx = goal % w, gy = (goal / w) | 0;
    const heur = (x, y) => { const dx = Math.abs(x - gx), dy = Math.abs(y - gy); return (dx + dy - 0.586 * Math.min(dx, dy)) * 1.001; };
    let size = 0;
    const push = (i, f) => {
      if (size >= hi.length) return;
      let k = size++;
      while (k > 0) {
        const par = (k - 1) >> 1;
        if (hf[par] <= f) break;
        hi[k] = hi[par]; hf[k] = hf[par]; k = par;
      }
      hi[k] = i; hf[k] = f;
    };
    const pop = () => {
      const top = hi[0], li = hi[--size], lf = hf[size];
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= size) break;
        if (c + 1 < size && hf[c + 1] < hf[c]) c++;
        if (hf[c] >= lf) break;
        hi[k] = hi[c]; hf[k] = hf[c]; k = c;
      }
      hi[k] = li; hf[k] = lf;
      return top;
    };
    G[start] = 0; from[start] = -1; seen[start] = stamp;
    push(start, heur(start % w, (start / w) | 0));
    let best = start, bestH = 1e9, expanded = 0;
    while (size && expanded < 9000) {
      const i = pop();
      if (closed[i] === stamp) continue;
      closed[i] = stamp;
      expanded++;
      const x = i % w, y = (i / w) | 0;
      const hh = heur(x, y);
      if (hh < bestH) { bestH = hh; best = i; }
      if (i === goal) break;
      for (let k = 0; k < 8; k++) {
        const nx = x + DIRS[k][0], ny = y + DIRS[k][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (closed[j] === stamp || !passable(g, d, nx, ny)) continue;
        if (k >= 4 && (!passable(g, d, nx, y) || !passable(g, d, x, ny))) continue;
        const ng = G[i] + DIRS[k][2];
        if (seen[j] !== stamp || ng < G[j]) {
          seen[j] = stamp; G[j] = ng; from[j] = i;
          push(j, ng + heur(nx, ny));
        }
      }
    }
    const path = [];
    for (let i = best; i >= 0; i = from[i]) path.push(i);
    path.reverse();
    return { path, expanded };
  }

  function lineClear(g, d, ax, ay, bx, by, pad) {
    const len = dist(ax, ay, bx, by);
    if (len < 0.01) return true;
    const ox = (-(by - ay) / len) * pad, oy = ((bx - ax) / len) * pad;
    const n = Math.ceil(len / 0.3);
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (!passable(g, d, (x + ox) | 0, (y + oy) | 0) || !passable(g, d, (x - ox) | 0, (y - oy) | 0)) return false;
    }
    return true;
  }

  function computePath(g, e) {
    const d = domainOf(e.def), w = g.map.width;
    const goal = e._goal, pad = Math.min(0.32, e.def.radius * 0.7);
    // Reuse a squad-mate's route.
    const key = e._grp ? e._grp * 4 + d : 0;
    const shared = key && g._pathCache.get(key);
    if (shared && dist(e.x, e.y, shared.sx, shared.sy) < 4 && dist(goal.x, goal.y, shared.gx, shared.gy) < 5) {
      const pts = shared.pts;
      if (lineClear(g, d, e.x, e.y, pts[0].x, pts[0].y, pad)) {
        const path = pts.slice(0, -1);
        const prev = path.length ? path[path.length - 1] : e;
        if (lineClear(g, d, prev.x, prev.y, goal.x, goal.y, pad)) {
          path.push({ x: goal.x, y: goal.y });
          e._path = path; e._pi = 0;
          return 20;
        }
      }
    }
    let sx = e.x | 0, sy = e.y | 0;
    let prefix = null;
    if (!passable(g, d, sx, sy)) {
      const s = nearestFree(g, d, e.x, e.y, 6);
      if (!s) { e._path = [{ x: goal.x, y: goal.y }]; e._pi = 0; return 50; }
      prefix = s; sx = s.x | 0; sy = s.y | 0;
    }
    const comp = components(g, d);
    const my = comp[sy * w + sx];
    let gx = clamp(goal.x | 0, 0, w - 1), gy = clamp(goal.y | 0, 0, g.map.height - 1);
    let exact = true;
    if (comp[gy * w + gx] !== my) {
      const s = nearestFree(g, d, goal.x, goal.y, 40, (tx, ty) => comp[ty * w + tx] === my);
      if (!s) { e._path = []; e._pi = 0; return 200; }
      gx = s.x | 0; gy = s.y | 0; exact = false;
    }
    const res = astar(g, d, sy * w + sx, gy * w + gx);
    const tiles = res.path;
    const raw = tiles.map((i) => ({ x: (i % w) + 0.5, y: ((i / w) | 0) + 0.5 }));
    const complete = tiles[tiles.length - 1] === gy * w + gx;
    if (complete && exact) raw[raw.length - 1] = { x: goal.x, y: goal.y };
    // String-pull.
    const out = [];
    let ax = prefix ? prefix.x : e.x, ay = prefix ? prefix.y : e.y;
    if (prefix) out.push(prefix);
    let i = 0;
    while (i < raw.length - 1) {
      let j = i + 1;
      while (j + 1 < raw.length && j - i < 24 && lineClear(g, d, ax, ay, raw[j + 1].x, raw[j + 1].y, pad)) j++;
      out.push(raw[j]);
      ax = raw[j].x; ay = raw[j].y; i = j;
    }
    if (!out.length && raw.length) out.push(raw[raw.length - 1]);
    e._path = out; e._pi = 0;
    if (key && out.length > 1) g._pathCache.set(key, { sx: e.x, sy: e.y, gx: goal.x, gy: goal.y, pts: out.slice() });
    return res.expanded + 100;
  }

  function processPaths(g) {
    let budget = PATH_BUDGET;
    const q = g._pathQ;
    let n = 0;
    while (n < q.length && budget > 0) {
      const e = get(g, q[n++]);
      if (!e || !e._pending || !e._goal || e.kind !== 'unit') continue;
      e._pending = false;
      budget -= computePath(g, e);
    }
    q.splice(0, n);
    if (g._pathCache.size > 200) g._pathCache.clear();
  }

  function requestPath(g, e) {
    if (e._pending) return;
    e._pending = true;
    g._pathQ.push(e.id);
  }

  // ───────────────────────── movement ─────────────────────────
  function moveTo(g, e, x, y, tolerance) {
    x = clamp(x, 0.2, g.map.width - 0.2); y = clamp(y, 0.2, g.map.height - 0.2);
    const d = domainOf(e.def);
    if (e._goal && dist(e._goal.x, e._goal.y, x, y) <= (tolerance || 0.3) && (e._path || e._pending)) return;
    e._goal = { x, y };
    if (d < 0 || (passable(g, d, x | 0, y | 0) && dist(e.x, e.y, x, y) < 14 && lineClear(g, d, e.x, e.y, x, y, Math.min(0.32, e.def.radius * 0.7)))) {
      e._path = [{ x, y }]; e._pi = 0; e._pending = false;
    } else requestPath(g, e);
  }

  function speedOf(g, e) { return e.def.speed * (e.vet > 0 ? 1.1 : 1) * (e._slow > 0 ? 0.6 : 1) * (1 + e._aSpd + e._bSpd); }

  // Advance along the path. Returns true when there is nothing left to walk.
  function follow(g, e, dt) {
    if (!e._goal) { e.moving = false; return true; }
    if (!e._path) { if (!e._pending) requestPath(g, e); e.moving = false; return false; }
    if (e._pi >= e._path.length) { clearPath(e); return true; }
    const d = domainOf(e.def);
    const wp = e._path[e._pi];
    const last = e._pi === e._path.length - 1;
    const dx = wp.x - e.x, dy = wp.y - e.y, len = Math.hypot(dx, dy);
    let step = speedOf(g, e) * dt;
    if (len <= (last ? step + 0.04 : 0.3)) {
      if (last) {
        if (passable(g, d, wp.x | 0, wp.y | 0)) { e.x = wp.x; e.y = wp.y; }
        clearPath(e);
        return true;
      }
      e._pi++;
      return false;
    }
    const want = Math.atan2(dy, dx);
    if (e.def.cat === 'infantry') e.facing = want;
    else {
      e.facing = turnTo(e.facing, want, (e.def.cat === 'naval' ? 4 : 8) * dt);
      const off = Math.abs(angDiff(e.facing, want));
      if (off > 1.3 && d >= 0) step *= 0.2;
      else if (off > 0.5) step *= 0.7;
    }
    step = Math.min(step, len);
    const nx = e.x + (dx / len) * step, ny = e.y + (dy / len) * step;
    if (d >= 0 && ((nx | 0) !== (e.x | 0) || (ny | 0) !== (e.y | 0)) && !passable(g, d, nx | 0, ny | 0) && passable(g, d, e.x | 0, e.y | 0)) {
      e._path = null; requestPath(g, e);
      e.moving = false;
      return false;
    }
    e.x = nx; e.y = ny; e.moving = true;
    if (e.def.crusher || e.def.harvester) crush(g, e);
    // Stuck detection.
    e._stuckT += dt;
    if (e._stuckT >= 1.2) {
      const moved = dist(e.x, e.y, e._lx, e._ly);
      e._stuckT = 0; e._lx = e.x; e._ly = e.y;
      if (moved < e.def.speed * 0.25) {
        const left = dist(e.x, e.y, e._goal.x, e._goal.y);
        if (left < 1.8 || ++e._fails > 4) { clearPath(e); return true; }
        e._path = null; e._grp = 0; requestPath(g, e);
      }
    }
    return false;
  }

  function crush(g, e) {
    const cx = (e.x / CELL) | 0, cy = (e.y / CELL) | 0;
    for (let y = Math.max(0, cy - 1); y <= Math.min(g._ch - 1, cy + 1); y++) {
      for (let x = Math.max(0, cx - 1); x <= Math.min(g._cw - 1, cx + 1); x++) {
        const cell = g._cells[y * g._cw + x];
        for (let i = 0; i < cell.length; i++) {
          const u = cell[i];
          if (u.dead || u.hidden || !isInf(u) || u.def.uncrushable || u.invulnT > 0 || isAir(u) || !MC.isEnemy(g, e.owner, u.owner)) continue;
          if (dist(e.x, e.y, u.x, u.y) < e.def.radius + 0.08) kill(g, u, e.owner, e);
        }
      }
    }
  }

  function separate(g) {
    const w = g.map.width, head = g._head, next = g._next;
    head.fill(-1);
    const list = [];
    for (const u of g._units) {
      if (u.dead || u.hidden || u._attached || (u.def.needsPad && u.altitude < 0.9) || u._drop > 0) continue;
      const i = list.length, c = (u.y | 0) * w + (u.x | 0);
      list.push(u);
      next[i] = head[c];
      head[c] = i;
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const air = isAir(a), tx = a.x | 0, ty = a.y | 0;
      for (let y = Math.max(0, ty - 1); y <= Math.min(g.map.height - 1, ty + 1); y++) {
        for (let x = Math.max(0, tx - 1); x <= Math.min(w - 1, tx + 1); x++) {
          for (let j = head[y * w + x]; j >= 0; j = next[j]) {
            if (j <= i) continue;
            const b = list[j];
            if (air !== isAir(b)) continue;
            let dx = b.x - a.x, dy = b.y - a.y;
            const min = a.def.radius + b.def.radius;
            const d2 = dx * dx + dy * dy;
            if (d2 >= min * min) continue;
            // Crushers roll over enemy infantry instead of shoving it.
            if (MC.isEnemy(g, a.owner, b.owner) && ((a.def.crusher && isInf(b) && !b.def.uncrushable) || (b.def.crusher && isInf(a) && !a.def.uncrushable))) continue;
            let d = Math.sqrt(d2);
            if (d < 0.001) { const ang = (a.id * 2.399) % TAU; dx = Math.cos(ang); dy = Math.sin(ang); d = 1; }
            const push = Math.min((min - (d2 < 1e-6 ? 0 : d)) * 0.5, 0.09);
            let wa = 0.5;
            if (a.moving && !b.moving) wa = 0.25; else if (b.moving && !a.moving) wa = 0.75;
            const nx = dx / d, ny = dy / d;
            const side = a.moving && b.moving ? 0.35 : 0;
            shove(g, a, (-nx - ny * side) * push * 2 * wa, (-ny + nx * side) * push * 2 * wa);
            shove(g, b, (nx + ny * side) * push * 2 * (1 - wa), (ny - nx * side) * push * 2 * (1 - wa));
          }
        }
      }
    }
  }
  function shove(g, e, dx, dy) {
    const d = domainOf(e.def);
    const nx = clamp(e.x + dx, 0.1, g.map.width - 0.1), ny = clamp(e.y + dy, 0.1, g.map.height - 0.1);
    if (passable(g, d, nx | 0, ny | 0)) { e.x = nx; e.y = ny; }
    else if (passable(g, d, nx | 0, e.y | 0)) e.x = nx;
    else if (passable(g, d, e.x | 0, ny | 0)) e.y = ny;
  }

  // ───────────────────────── combat ─────────────────────────
  function weaponKeys(g, e) {
    const d = e.def;
    if (d.adapts && e.passengers.length) {
      const u = get(g, e.passengers[0]);
      if (u) return IFV_WEAPON[u.type] ? [IFV_WEAPON[u.type]] : [];
    }
    if (d.weapon2) return [d.weapon, d.weapon2];
    return d.weapon ? [d.weapon] : [];
  }
  function canHit(g, w, e, t) {
    if (isAir(t)) return !!w.air;
    if (!w.ground) return false;
    if (w.navalOnly && !(t.def.water || (t.kind === 'unit' && terrainAt(g, t.x, t.y) === T.WATER))) return false;
    if (w.type === 'bite') return isInf(t) && (t.def.armor === 'none' || !!t.champion);
    return true;
  }
  function rangeOf(e, w) {
    return w.range + (e.vet > 1 ? 1 : 0) + (e.kind === 'building' ? e.def.size[0] / 2 - 0.5 : 0) + (e._charge && e.def.chargeable ? 1 : 0);
  }
  function pickWeapon(g, e, t) {
    let best = null, bs = -1;
    for (const k of weaponKeys(g, e)) {
      const w = MC.WEAPONS[k];
      if (!canHit(g, w, e, t)) continue;
      const mult = MC.ARMOR_MULT[w.type][t.def.armor];
      if (mult <= 0) continue;
      let s = (w.damage * mult) / w.reload;
      if (distTo(e.x, e.y, t) <= rangeOf(e, w)) s += 1e4;
      if (w.navalOnly) s *= 2;
      if (s > bs) { bs = s; best = k; }
    }
    return best;
  }
  function maxRange(g, e) {
    let r = 0;
    for (const k of weaponKeys(g, e)) r = Math.max(r, rangeOf(e, MC.WEAPONS[k]));
    return r;
  }

  function acquire(g, e, radius) {
    let best = null, bs = 1e9;
    const keys = weaponKeys(g, e);
    const mind = e.def.mindControl, para = e.def.parasite;
    if (!keys.length && !mind) return null;
    forNear(g, e.x, e.y, radius, (t) => {
      if (!targetable(g, e, t) || t.def.role === 'wall' || t._attached) return;
      if (mind) { if (!canCharm(g, e, t)) return; }
      else if (para) { if (t.kind !== 'unit' || t.def.cat !== 'vehicle' || t.def.parasite || t._parasite) return; }
      else if (!keys.some((k) => { const w = MC.WEAPONS[k]; return canHit(g, w, e, t) && MC.ARMOR_MULT[w.type][t.def.armor] > 0; })) return;
      let s = distTo(e.x, e.y, t);
      const armed = t.def.weapon || t.def.mindControl || t.def.c4 || t.def.engineer || (t.passengers.length > 0);
      if (!armed) s += t.kind === 'building' ? 12 : 5;
      if (s < bs) { bs = s; best = t; }
    });
    return best;
  }
  // Periodic target scan with memory.
  function autoTarget(g, e, radius, dt) {
    let t = get(g, e._auto);
    if (t && (!targetable(g, e, t) || distTo(e.x, e.y, t) > radius + 1.5 || (!e.def.mindControl && !e.def.parasite && !pickWeapon(g, e, t)))) t = null;
    e._scan -= dt;
    if (e._scan <= 0) {
      e._scan = 0.35 + g.rng() * 0.15;
      if (!t || t.kind === 'building') t = acquire(g, e, radius) || t;
    }
    e._auto = t ? t.id : 0;
    return t;
  }

  const vetDmg = (e) => (1 + 0.2 * e.vet) * (1 + e._aDmg + e._bDmg) * (e.champion ? 1 + 0.15 * (e.level - 1) : 1);
  const reloadOf = (e, w) => (w.reload * (e.vet > 1 ? 0.75 : 1)) / (1 + e._aRate);

  // Aim at (x,y); returns true once lined up.
  function aim(g, e, x, y, dt) {
    const a = Math.atan2(y - e.y, x - e.x);
    if (e.def.turret) {
      e.turretFacing = turnTo(e.turretFacing, a, 7 * dt);
      return Math.abs(angDiff(e.turretFacing, a)) < 0.25;
    }
    if (e.kind === 'building') { e.turretFacing = turnTo(e.turretFacing, a, 9 * dt); return Math.abs(angDiff(e.turretFacing, a)) < 0.35; }
    if (e.def.cat === 'infantry' || e.def.cat === 'air') { e.facing = e.turretFacing = a; return true; }
    e.facing = e.turretFacing = turnTo(e.facing, a, 5 * dt);
    return Math.abs(angDiff(e.facing, a)) < 0.3;
  }

  // Launch one shot from e (at entity t, or at a ground point).
  function fire(g, e, key, t, px, py, dmgMul, sx, sy) {
    const w = MC.WEAPONS[key];
    const x = sx === undefined ? e.x : sx, y = sy === undefined ? e.y : sy;
    const tx = t ? t.x : px, ty = t ? t.y : py;
    const dmg = w.damage * vetDmg(e) * (dmgMul || 1);
    e.firingT = 0;
    emit(g, { type: 'shot', weapon: key, x, y, owner: e.owner });
    const a = Math.atan2(ty - y, tx - x), m = e.kind === 'building' ? 0.5 : e.def.radius + 0.15;
    const color = e.owner >= 0 ? g.players[e.owner].color : '#ffffff';
    if (w.type !== 'bite') fx(g, 'muzzle', x + Math.cos(a) * m, y + Math.sin(a) * m, { dur: 0.1, size: w.damage > 80 ? 0.7 : 0.35 });
    if (!w.speed) {
      if (w.proj === 'zap') fx(g, 'zap', x, y, { x2: tx, y2: ty, dur: 0.22, color: '#9fe8ff', size: e.kind === 'building' ? 1.5 : 0.8 });
      else if (w.proj === 'beam') fx(g, 'beam', x, y, { x2: tx, y2: ty, dur: 0.25, color: '#ffd6ff', size: e.kind === 'building' ? 1.4 : 1 });
      else if (w.proj === 'tracer') fx(g, 'beam', x, y, { x2: tx, y2: ty, dur: 0.12, color: '#fff6c2', size: 0.25 });
      else fx(g, 'hit', tx, ty, { dur: 0.2, color });
      impact(g, w, dmg, tx, ty, t, e.owner, e, !t);
      return;
    }
    const d = dist(x, y, tx, ty);
    const homing = !!t && !['arc', 'missile', 'bomb'].includes(w.proj);
    g.projectiles.push({
      x, y, sx: x, sy: y, tx, ty, kind: w.proj, t: 0, z: 0, owner: e.owner,
      _w: w, _dmg: dmg, _tid: homing ? t.id : 0, _hit: t ? t.id : 0, _src: e.id, _force: !t,
      _dur: Math.max(0.05, d / w.speed), _arc: w.proj === 'arc' ? 2.5 : w.proj === 'missile' ? 2 : w.proj === 'shell' ? 0.3 : 0,
    });
  }

  function impact(g, w, dmg, x, y, target, owner, src, forced) {
    if (!w.splash) { if (target && !target.dead) damage(g, target, dmg, w.type, owner, src); return; }
    const harmsFriends = forced || w.proj === 'arc' || w.proj === 'missile' || w.proj === 'bomb';
    const airHit = target && isAir(target);
    const victims = [];
    forNear(g, x, y, w.splash, (e) => {
      if (e === src || (isAir(e) !== !!airHit)) return;
      if (e !== target && !harmsFriends && !MC.isEnemy(g, owner, e.owner)) return;
      victims.push(e);
    });
    if (target && !target.dead && !victims.includes(target) && distTo(x, y, target) <= w.splash + 0.3) victims.push(target);
    for (const v of victims) {
      const f = v === target ? 1 : 1 - 0.55 * Math.min(1, distTo(x, y, v) / w.splash);
      damage(g, v, dmg * f, w.type, owner, src);
      if (w.slow && !v.dead && v.kind === 'unit' && !(v.invulnT > 0)) v._slow = Math.max(v._slow, w.slow);
    }
  }

  function updateProjectiles(g, dt) {
    const list = g.projectiles;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      const t = p._tid ? get(g, p._tid) : null;
      if (t && !t.hidden) { p.tx = t.x; p.ty = t.y; }
      p.t = Math.min(1, p.t + dt / p._dur);
      p.x = p.sx + (p.tx - p.sx) * p.t;
      p.y = p.sy + (p.ty - p.sy) * p.t;
      p.z = Math.sin(p.t * Math.PI) * p._arc;
      if (p.t < 1) continue;
      list.splice(i, 1);
      const w = p._w, hit = get(g, p._hit);
      const tgt = hit && !hit.hidden && distTo(p.tx, p.ty, hit) < 0.8 ? hit : null;
      if (w.splash >= 0.7) {
        fx(g, 'explosion', p.tx, p.ty, { size: w.splash, dur: 0.5 });
        emit(g, { type: 'explosion', size: w.splash, x: p.tx, y: p.ty });
      } else if (terrainAt(g, p.tx, p.ty) === T.WATER && !tgt) fx(g, 'splash', p.tx, p.ty, { dur: 0.5, size: 0.6 });
      else fx(g, 'hit', p.tx, p.ty, { dur: 0.22, size: w.damage > 60 ? 0.8 : 0.4 });
      impact(g, w, p._dmg, p.tx, p.ty, tgt, p.owner, g.entities.get(p._src), p._force);
    }
  }

  function damage(g, t, amount, type, srcOwner, src) {
    if (t.dead || t.hidden || t.invulnT > 0 || t._drop > 0) return;
    const mult = type ? MC.ARMOR_MULT[type][t.def.armor] : 1;
    let d = (amount * mult) / (1 + 0.2 * t.vet);
    d *= 1 - Math.max(t._aArm, t._bArm, t._aShield);
    if (d <= 0) return;
    if (MC.isEnemy(g, srcOwner, t.owner)) grantXp(g, srcOwner, src, Math.min(d, t.hp), t);
    t._hurtT = 0;
    t.hp -= d;
    if (t.owner >= 0 && MC.isEnemy(g, srcOwner, t.owner)) {
      const p = g.players[t.owner];
      if (src && !src.dead && src.owner === srcOwner) t._attacker = src.id;
      if ((t.kind === 'building' || t.def.harvester || t.def.deploysTo) && g.time - p._attackT > 10) {
        p._attackT = g.time;
        emit(g, { type: 'underAttack', player: t.owner, what: t.type, x: t.x, y: t.y });
      }
    }
    if (t.hp <= 0) kill(g, t, srcOwner, src);
    else if (t.def.faction === 'neutral' && t.def.garrison && t.passengers.length && t.hp < t.maxHp * 0.25) unloadAll(g, t);
  }

  function promote(g, e, level, quiet) {
    if (level <= e.vet) return;
    e.vet = e.rank = Math.min(2, level);
    if (!quiet) emit(g, { type: 'promoted', player: e.owner, what: e.type, x: e.x, y: e.y });
  }

  // Remove an entity from play. `silent` = sold / consumed.
  function kill(g, e, byOwner, src, silent) {
    if (e.dead) return;
    e.dead = true;
    e.hp = 0;
    const p = e.owner >= 0 ? g.players[e.owner] : null;
    if (e.champion && p && p.champion && p.champion.entityId === e.id) {
      p.champion.entityId = 0;
      p.champion.reviveIn = Math.min(70, 20 + 10 * e.level);
      p.champion._xp = e._xpTotal;
      emit(g, { type: 'championDown', player: e.owner, what: e.type, x: e.x, y: e.y });
    }
    if (!silent) {
      if (p) {
        p.stats.lost++;
        emit(g, { type: 'lost', player: e.owner, what: e.type, x: e.x, y: e.y });
      }
      if (MC.isEnemy(g, byOwner, e.owner)) {
        g.players[byOwner].stats.killed++;
        if (src && !src.dead && src.owner === byOwner) {
          src.kills++;
          grantKillXp(g, byOwner, src, e);
          src._xp += e.def.cost || 300;
          const own = src.def.cost || 1000;
          if (!src.champion) { if (src._xp >= own * 6) promote(g, src, 2); else if (src._xp >= own * 3) promote(g, src, 1); }
        }
      }
      const color = p ? p.color : '#d9c9a8';
      if (e.kind === 'building') {
        const size = Math.max(e.def.size[0], e.def.size[1]);
        fx(g, 'explosion', e.x, e.y, { size, dur: 0.8 });
        fx(g, 'debris', e.x, e.y, { size, dur: 1.2, color });
        fx(g, 'smoke', e.x, e.y, { size, dur: 2 });
        emit(g, { type: 'explosion', size, x: e.x, y: e.y });
      } else if (isInf(e)) fx(g, 'corpse', e.x, e.y, { dur: 3, color, text: e.type, size: 0.5 });
      else {
        fx(g, 'explosion', e.x, e.y, { size: e.def.radius * 2, dur: 0.6 });
        fx(g, 'debris', e.x, e.y, { size: e.def.radius * 2, dur: 0.9, color });
        emit(g, { type: 'explosion', size: e.def.radius * 2, x: e.x, y: e.y });
      }
    }
    if (e.kind === 'building') {
      occupy(g, e, 0);
      g._rev++;
    }
    // Passengers go down with the ride (sold buildings let them out first).
    for (const id of e.passengers) { const u = get(g, id); if (u) { u.hidden = false; kill(g, u, byOwner, null, silent); } }
    e.passengers.length = 0;
    if (e.controlling.length) release(g, e);
    if (e.mindControlledBy) {
      const c = get(g, e.mindControlledBy);
      if (c) c.controlling = c.controlling.filter((id) => id !== e.id);
    }
    if (e._parasite) { const bug = get(g, e._parasite); if (bug) detach(g, bug, e); }
    if (e._attached) { const v = get(g, e._attached); if (v) v._parasite = 0; }
    if (e.def.deathBlast && !silent) {
      fx(g, 'nuke', e.x, e.y, { size: e.def.deathBlast, dur: 1.6 });
      emit(g, { type: 'explosion', size: e.def.deathBlast, x: e.x, y: e.y });
      areaDamage(g, e.x, e.y, e.def.deathBlast, 600, byOwner, null);
    }
    g._dead.push(e.id);
  }
  function areaDamage(g, x, y, r, amount, owner, type) {
    const v = [];
    forNear(g, x, y, r, (e) => v.push(e));
    for (const e of v) damage(g, e, amount * (1 - 0.6 * Math.min(1, distTo(x, y, e) / r)), type, owner, null);
  }

  // ───────────────────────── garrison / transport ─────────────────────────
  function board(g, u, t) {
    if (u.controlling.length) release(g, u);
    u.hidden = true; u._container = t.id; u.x = t.x; u.y = t.y; u.queue.length = 0;
    setOrder(u, 'idle');
    t.passengers.push(u.id);
    if (t.def.faction === 'neutral' && t.owner === -1) { t.owner = u.owner; g._rev++; }
  }
  function disembark(g, u, spot) {
    u.hidden = false; u._container = 0; u.x = spot.x; u.y = spot.y; u._lx = u.x; u._ly = u.y;
    setOrder(u, 'idle');
  }
  // Put every passenger back on the map. Returns false if nobody could get out.
  function unloadAll(g, t) {
    let out = 0;
    const keep = [];
    for (const id of t.passengers) {
      const u = get(g, id);
      if (!u) continue;
      const d = domainOf(u.def);
      let spot = null;
      if (t.kind === 'building') spot = exitSpot(g, t, d);
      else {
        spot = nearestFree(g, d, t.x + Math.cos(out * 2.4) * 0.8, t.y + Math.sin(out * 2.4) * 0.8, 2,
          (tx, ty) => dist(tx + 0.5, ty + 0.5, t.x, t.y) < 2.6 && (d !== 1 || g.map.terrain[ty * g.map.width + tx] !== T.WATER));
      }
      if (spot) { disembark(g, u, spot); out++; } else keep.push(id);
    }
    t.passengers = keep;
    if (t.def.faction === 'neutral' && t.def.garrison && !keep.length) { t.owner = -1; g._rev++; }
    return out > 0;
  }

  // ───────────────────────── special unit actions ─────────────────────────
  function canCharm(g, e, t) {
    return t.kind === 'unit' && !t.champion && t.def.cat !== 'air' && !isAir(t) && !t.def.mindControl && !t.def.detector && !t.def.harvester &&
      t.def.cat !== 'naval' && !t.mindControlledBy && !t.def.parasite && MC.isEnemy(g, e.owner, t.owner);
  }
  function charm(g, e, t) {
    release(g, e);
    t._origOwner = t.owner;
    t.owner = e.owner;
    t.mindControlledBy = e.id;
    t.queue.length = 0;
    t._attacker = 0;
    setOrder(t, 'idle');
    e.controlling = [t.id];
    e.firingT = 0;
    fx(g, 'ring', t.x, t.y, { dur: 0.8, color: '#d58bff', size: 1 });
    fx(g, 'beam', e.x, e.y, { x2: t.x, y2: t.y, dur: 0.5, color: '#d58bff' });
    g._rev++;
  }

  function attach(g, bug, v) {
    bug.hidden = true; bug._attached = v.id; v._parasite = bug.id;
    setOrder(bug, 'idle');
    fx(g, 'spark', v.x, v.y, { dur: 0.4 });
  }
  function detach(g, bug, v) {
    bug.hidden = false; bug._attached = 0;
    v._parasite = 0;
    const s = nearestFree(g, 0, v.x, v.y, 3);
    if (s) { bug.x = s.x; bug.y = s.y; }
  }

  function steal(g, spy, b) {
    const me = g.players[spy.owner], foe = g.players[b.owner];
    const role = b.def.role;
    let text = 'Intel!';
    if (role === 'power') { foe._blackout = 30; text = 'Blackout!'; }
    else if (role === 'radar') {
      for (let i = 0; i < foe.explored.length; i++) { if (foe.explored[i]) me.explored[i] = 1; foe.explored[i] = 0; }
      text = 'Maps swiped!';
    } else if (role === 'refinery') {
      const amt = Math.floor(foe.credits * 0.5);
      foe.credits -= amt; me.credits += amt; me.stats.earned += amt;
      text = '+' + amt;
    } else if (role === 'barracks') { me._vet.infantry = true; text = 'Veteran troops!'; }
    else if (role === 'factory') { me._vet.vehicle = true; text = 'Veteran vehicles!'; }
    else if (role === 'shipyard') { me._vet.naval = true; text = 'Veteran boats!'; }
    else if (b.def.super) {
      const s = foe.supers[b.def.super];
      if (s) { s.charge = 0; s.ready = false; }
      text = 'Super reset!';
    } else if (role === 'hq') {
      for (const c of CATS) { for (const it of foe.queues[c]) { it.progress = 0; it.ready = false; foe.credits += it.paid; it.paid = 0; } }
      text = 'Plans scrambled!';
    } else if (role === 'tech') {
      for (const id in foe.supers) { foe.supers[id].charge = 0; foe.supers[id].ready = false; }
      text = 'Research spoiled!';
    } else {
      for (let i = 0; i < foe.explored.length; i++) if (foe.explored[i]) me.explored[i] = 1;
    }
    fx(g, 'text', b.x, b.y, { text, dur: 2.2, color: me.color });
    emit(g, { type: 'underAttack', player: b.owner, what: b.type, x: b.x, y: b.y });
  }

  function capture(g, eng, b) {
    const old = b.owner;
    b.owner = eng.owner;
    b.repairing = false;
    b.order = { type: 'idle', x: b.x, y: b.y, targetId: 0 };
    b.rallyX = b.rallyY = null;
    if (b.passengers.length) unloadAll(g, b);
    b.owner = eng.owner;
    fitHp(g, b, false);
    g._rev++;
    fx(g, 'ring', b.x, b.y, { dur: 0.9, color: g.players[eng.owner].color, size: b.def.size[0] });
    emit(g, { type: 'captured', player: eng.owner, what: b.type, x: b.x, y: b.y });
    if (old >= 0) emit(g, { type: 'lost', player: old, what: b.type, x: b.x, y: b.y });
    const p = g.players[eng.owner];
    for (const cat of [b.def.produces, b.def.alsoProduces]) if (cat && !get(g, p.primary[cat])) p.primary[cat] = b.id;
  }

  // ───────────────────────── champions ─────────────────────────
  function championOf(g, owner) {
    const c = owner >= 0 && g.players[owner].champion;
    return c && c.entityId ? get(g, c.entityId) : null;
  }
  function xpBar(e) {
    const need = MC.CHAMPION_XP;
    e.xp = e.level >= 5 ? 1 : (e._xpTotal - need[e.level - 1]) / (need[e.level] - need[e.level - 1]);
  }
  function addXp(g, e, amount) {
    if (e.level >= 5) { e.xp = 1; return; }
    e._xpTotal += amount;
    while (e.level < 5 && e._xpTotal >= MC.CHAMPION_XP[e.level]) {
      e.level++;
      const was = e.maxHp;
      fitHp(g, e, false);
      e.hp = Math.min(e.maxHp, e.hp + (e.maxHp - was) * 0.5);
      fx(g, 'ring', e.x, e.y, { dur: 1, size: 1.5, color: '#ffd166' });
      emit(g, { type: 'championLevel', player: e.owner, what: e.type, x: e.x, y: e.y });
    }
    xpBar(e);
    const c = g.players[e.owner].champion;
    if (c) { c.level = e.level; c._xp = e._xpTotal; }
  }
  // Experience from damage: all of it for the champion's own hits, a share for allies fighting beside it.
  function grantXp(g, owner, src, amount, t) {
    const c = championOf(g, owner);
    if (!c || c.hidden) return;
    if (src === c) addXp(g, c, amount * (t.kind === 'building' ? 0.4 : 1));
    else if (src && dist(src.x, src.y, c.x, c.y) <= 8) addXp(g, c, amount * (t.kind === 'building' ? 0.08 : 0.2));
  }
  function grantKillXp(g, owner, src, t) {
    const c = championOf(g, owner);
    if (c && !c.hidden && (src === c || dist(src.x, src.y, c.x, c.y) <= 8)) addXp(g, c, (t.def.cost || 300) * (src === c ? 0.2 : 0.08));
  }

  function updateRevive(g, p, t, dt) {
    const c = p.champion;
    if (!c || c.entityId) return;
    c.reviveIn = Math.max(0.05, c.reviveIn - dt);
    if (c.reviveIn > 0.05) return;
    const up = (role) => t.list.find((b) => !b.dead && b.def.role === role && b.buildAnim >= 1);
    const base = up('barracks') || up('hq');
    const s = base && exitSpot(g, base, 0);
    if (!s) return;
    const e = spawnUnit(g, c.type, p.id, s.x, s.y);
    e.level = c.level; e._xpTotal = c._xp;
    fitHp(g, e, true);
    xpBar(e);
    c.entityId = e.id; c.reviveIn = 0;
    fx(g, 'warp', e.x, e.y, { dur: 1, color: p.color });
    emit(g, { type: 'championRevived', player: p.id, what: c.type, x: e.x, y: e.y });
  }

  // Champion auras and shield carriers. The best value wins; the same kind never stacks.
  function updateAuras(g) {
    for (const e of g.entities.values()) e._aDmg = e._aArm = e._aSpd = e._aRate = e._aShield = 0;
    for (const s of g._units) {
      if (s.dead || s.hidden) continue;
      const d = s.def;
      if (d.shieldRadius) forNear(g, s.x, s.y, d.shieldRadius, (e) => { if (allied(g, s.owner, e.owner)) e._aShield = 0.3; });
      if (!d.aura) continue;
      const a = d.aura;
      forNear(g, s.x, s.y, d.auraRadius, (e) => {
        if (!allied(g, s.owner, e.owner)) return;
        e._aDmg = Math.max(e._aDmg, a.dmg || 0); e._aArm = Math.max(e._aArm, a.armor || 0);
        e._aSpd = Math.max(e._aSpd, a.speed || 0); e._aRate = Math.max(e._aRate, a.rate || 0);
        if (a.regen && e !== s && e.kind === 'unit' && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * a.regen * 0.2);
      });
    }
  }

  function enemiesIn(g, owner, x, y, r) {
    const out = [];
    forNear(g, x, y, r, (e) => { if (MC.isEnemy(g, owner, e.owner)) out.push(e); });
    return out;
  }
  function strike(g, a) {
    const src = get(g, a.src);
    fx(g, 'explosion', a.x, a.y, { dur: 0.6, size: a.r * 0.8 });
    emit(g, { type: 'explosion', size: a.r * 0.8, x: a.x, y: a.y });
    for (const e of enemiesIn(g, a.owner, a.x, a.y, a.r)) {
      damage(g, e, a.damage * (e.kind === 'building' ? 0.4 : 1), null, a.owner, src);
      if (a.stun && !e.dead && e.kind === 'unit' && !(e.invulnT > 0)) { e._stun = Math.max(e._stun, e.champion ? a.stun * 0.5 : a.stun); e.moving = false; }
    }
  }

  // Slot 1 unlocks at level 3. Out-of-range casts walk into range first.
  function orderAbility(g, e, slot, x, y) {
    const a = e.def.abilities[slot];
    if (!a || e.cds[slot] > 0 || (slot === 1 && e.level < 3) || e._stun > 0) return false;
    if (!a.range) { castAbility(g, e, slot, e.x, e.y); return true; }
    e.queue.length = 0;
    setOrder(e, 'cast', x, y);
    e.order.targetId = slot;
    return true;
  }
  function castAbility(g, e, slot, x, y) {
    const a = e.def.abilities[slot];
    if (e.cds[slot] > 0) return;
    e.cds[slot] = a.cd;
    e.firingT = 0;
    const scale = 1 + 0.15 * (e.level - 1);
    if (x !== e.x || y !== e.y) e.facing = e.turretFacing = Math.atan2(y - e.y, x - e.x);
    const dur = a.kind === 'zone' ? a.dur : Math.min(2, a.dur || (a.delay || 0) + 0.8);
    fx(g, 'ability', a.kind === 'zone' ? x : e.x, a.kind === 'zone' ? y : e.y, { ability: a.id, champion: e.type, x2: x, y2: y, size: a.radius, dur });
    if (a.range) fx(g, 'ring', x, y, { dur: Math.max(0.5, a.delay || 0.5), size: a.radius, color: g.players[e.owner].color });
    emit(g, { type: 'ability', player: e.owner, what: a.id, x, y });
    if (a.kind === 'strike') {
      g._active.push({ type: 'strike', x, y, r: a.radius, damage: a.damage * scale, stun: a.stun || 0, delay: a.delay || 0, t: 0, owner: e.owner, src: e.id });
    } else if (a.kind === 'zone') {
      g._active.push({ type: 'zone', x, y, r: a.radius, dps: a.dps * scale, slow: !!a.slow, dur: a.dur, next: 0, t: 0, owner: e.owner, src: e.id });
    } else if (a.kind === 'buff') {
      forNear(g, x, y, a.radius, (t) => {
        if (!allied(g, e.owner, t.owner) || (t.kind === 'building' && !a.buildings)) return;
        t._bT = a.dur; t._bDmg = a.dmg || 0; t._bArm = a.armor || 0; t._bSpd = a.speed || 0;
        if (a.cloak && t.kind === 'unit') t._veil = a.dur;
        fx(g, 'heal', t.x, t.y, { dur: 0.6, color: '#ffd166' });
      });
    } else if (a.kind === 'heal') {
      forNear(g, x, y, a.radius, (t) => {
        if (!allied(g, e.owner, t.owner) || t.kind !== 'unit') return;
        t.hp = Math.min(t.maxHp, t.hp + t.maxHp * Math.min(0.8, a.frac * scale));
        fx(g, 'heal', t.x, t.y, { dur: 0.8, color: '#8dffb0' });
      });
    } else if (a.kind === 'dash') {
      const s = nearestFree(g, 0, x, y, 3);
      if (!s) return;
      fx(g, 'warp', e.x, e.y, { dur: 0.5, color: '#ffb24a' });
      e.x = s.x; e.y = s.y; e._lx = s.x; e._ly = s.y;
      strike(g, { x: e.x, y: e.y, r: a.radius, damage: a.damage * scale, owner: e.owner, src: e.id });
    }
  }

  // ───────────────────────── harvesting ─────────────────────────
  function findOre(g, e, x, y) {
    const m = g.map, w = m.width, comp = components(g, domainOf(e.def));
    const my = passable(g, domainOf(e.def), e.x | 0, e.y | 0) ? comp[(e.y | 0) * w + (e.x | 0)] : 0;
    let best = -1, bs = 1e9;
    const bx = x | 0, by = y | 0;
    for (let r = 0; r < Math.max(w, m.height); r++) {
      if (best >= 0 && r > bs + 2) break;
      for (let ty = by - r; ty <= by + r; ty++) {
        if (ty < 0 || ty >= m.height) continue;
        const edge = Math.abs(ty - by) === r;
        for (let tx = bx - r; tx <= bx + r; tx += edge ? 1 : Math.max(1, 2 * r)) {
          if (tx < 0 || tx >= w) continue;
          const i = ty * w + tx;
          if (m.ore[i] < 5 || g._occ[i] || (my && comp[i] !== my)) continue;
          let s = dist(tx + 0.5, ty + 0.5, x, y) - (m.gems[i] ? 3 : 0) + dist(tx + 0.5, ty + 0.5, e.x, e.y) * 0.15;
          const claim = g._claims.get(i);
          if (claim && claim !== e.id && get(g, claim) && get(g, claim)._ore === i) s += 2.5;
          if (s < bs) { bs = s; best = i; }
        }
      }
    }
    return best;
  }
  function nearestRefinery(g, e) {
    let best = null, bd = 1e9;
    for (const b of tech(g, g.players[e.owner]).list) {
      if (b.dead || b.def.role !== 'refinery' || b.buildAnim < 1) continue;
      let d = dist(e.x, e.y, b.x, b.y);
      for (const u of g._units) if (u !== e && !u.dead && u.owner === e.owner && u.def.harvester && u.order.type === 'return' && u.order.targetId === b.id) d += 4;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  function setCargo(e) { e.cargo = clamp(e._load / e.def.capacity, 0, 1); }

  function harvestTick(g, e, dt) {
    const m = g.map, w = m.width, o = e.order;
    if (e._load >= e.def.capacity - 0.5) { setOrder(e, 'return'); return; }
    if (e._ore === undefined || e._ore < 0 || m.ore[e._ore] < 1 || g._occ[e._ore]) {
      e._wait -= dt;
      if (e._wait > 0) return;
      const i = findOre(g, e, o.x, o.y);
      if (i < 0) {
        e._ore = -1;
        if (e._load > 0) setOrder(e, 'return'); else e._wait = 3;
        return;
      }
      e._ore = i; g._claims.set(i, e.id);
      clearPath(e);
    }
    const ox = (e._ore % w) + 0.5, oy = ((e._ore / w) | 0) + 0.5;
    if (dist(e.x, e.y, ox, oy) > 0.65) {
      moveTo(g, e, ox, oy);
      if (follow(g, e, dt) && dist(e.x, e.y, ox, oy) > 1.4) { e._ore = -1; e._wait = 0.6; o.x = e.x; o.y = e.y; }
      return;
    }
    clearPath(e);
    const take = Math.min(HARVEST_RATE * dt, m.ore[e._ore], e.def.capacity - e._load);
    m.ore[e._ore] -= take;
    e._load += take;
    setCargo(e);
    o.x = ox; o.y = oy;
    e._digT = (e._digT || 0) + dt;
    if (e._digT > 0.5) { e._digT = 0; fx(g, 'spark', ox, oy, { dur: 0.3, size: 0.4, color: m.gems[e._ore] ? '#7de8ff' : '#ffd166' }); }
    if (m.ore[e._ore] < 1) { m.ore[e._ore] = 0; e._ore = -1; }
  }

  function returnTick(g, e, dt) {
    let b = get(g, e.order.targetId);
    if (!b || b.owner !== e.owner || b.def.role !== 'refinery') {
      b = nearestRefinery(g, e);
      if (!b) { follow(g, e, dt); return; }
      e.order.targetId = b.id;
    }
    if (distTo(e.x, e.y, b) <= 1.35) {
      clearPath(e);
      const p = g.players[e.owner];
      const amt = Math.min(e._load, (e.def.capacity / 1.5) * dt);
      if (amt > 0) {
        const bonus = tech(g, p).list.reduce((s, x) => (x.def.oreBonus && x.buildAnim >= 1 ? x.def.oreBonus : s), 0);
        e._load -= amt;
        const gain = amt * (1 + bonus + (perk(g, p.id).income || 0));
        p.credits += gain;
        p.stats.earned += gain;
        setCargo(e);
      }
      if (e._load <= 0.5) {
        e._load = 0; setCargo(e);
        const i = e._ore;
        setOrder(e, 'harvest', e._lastOreX === undefined ? e.x : e._lastOreX, e._lastOreY === undefined ? e.y : e._lastOreY);
        e._ore = i;
      }
      return;
    }
    if (e.def.blinkHome && e._load >= e.def.capacity * 0.95) {
      e._wait += dt;
      if (e._wait > 1.2) {
        const s = exitSpot(g, b, 0);
        if (s) {
          fx(g, 'warp', e.x, e.y, { dur: 0.6, color: '#8ff3ff' });
          e.x = s.x; e.y = s.y; e._lx = s.x; e._ly = s.y;
          fx(g, 'warp', s.x, s.y, { dur: 0.6, color: '#8ff3ff' });
          clearPath(e);
          e._wait = 0;
        }
      }
      return;
    }
    if (!e._goal) { const s = exitSpot(g, b, 0); if (s) moveTo(g, e, s.x, s.y); }
    follow(g, e, dt);
  }

  // ───────────────────────── unit update ─────────────────────────
  // Get into range of t and shoot. Returns false if this unit cannot harm t.
  function engage(g, e, t, chase, dt) {
    if (e.def.mindControl) {
      if (e.controlling[0] === t.id) return false;
      if (!canCharm(g, e, t)) return false;
      if (distTo(e.x, e.y, t) <= e.def.range) {
        clearPath(e);
        e.facing = Math.atan2(t.y - e.y, t.x - e.x);
        if (e._cd <= 0) { charm(g, e, t); e._cd = 3; }
      } else if (chase) { moveTo(g, e, t.x, t.y, 1); follow(g, e, dt); }
      return true;
    }
    if (e.def.parasite) {
      if (t.kind !== 'unit' || t.def.cat !== 'vehicle' || t.def.parasite || (t._parasite && t._parasite !== e.id)) return false;
      if (dist(e.x, e.y, t.x, t.y) <= t.def.radius + 0.7) attach(g, e, t);
      else if (chase) { moveTo(g, e, t.x, t.y, 0.8); follow(g, e, dt); }
      return true;
    }
    const key = pickWeapon(g, e, t);
    if (!key) return false;
    const w = MC.WEAPONS[key];
    const d = distTo(e.x, e.y, t), range = rangeOf(e, w);
    if (w.minRange && d < w.minRange) {
      if (chase) {
        const a = Math.atan2(e.y - t.y, e.x - t.x);
        moveTo(g, e, t.x + Math.cos(a) * (w.minRange + 1.5), t.y + Math.sin(a) * (w.minRange + 1.5), 1.5);
        follow(g, e, dt);
      }
      return true;
    }
    if (d <= range) {
      clearPath(e);
      if (aim(g, e, t.x, t.y, dt) && e._cd <= 0) {
        e._cd = w.reload * (e.vet > 1 ? 0.75 : 1);
        fire(g, e, key, t);
      }
    } else if (chase) {
      let gx = t.x, gy = t.y;
      if (t.kind === 'building') { gx = clamp(e.x, t.tx - 0.5, t.tx + t.def.size[0] + 0.5); gy = clamp(e.y, t.ty - 0.5, t.ty + t.def.size[1] + 0.5); }
      moveTo(g, e, gx, gy, 1.2);
      follow(g, e, dt);
    }
    return true;
  }

  // Opportunity fire for turreted units that are busy driving.
  function driveBy(g, e, dt) {
    const t = autoTarget(g, e, maxRange(g, e), dt);
    if (!t) { e.turretFacing = turnTo(e.turretFacing, e.facing, 4 * dt); return; }
    const key = pickWeapon(g, e, t);
    if (!key) return;
    const w = MC.WEAPONS[key], d = distTo(e.x, e.y, t);
    if (d > rangeOf(e, w) || (w.minRange && d < w.minRange)) return;
    if (aim(g, e, t.x, t.y, dt) && e._cd <= 0) { e._cd = w.reload * (e.vet > 1 ? 0.75 : 1); fire(g, e, key, t); }
  }

  function repairAura(g, e, dt) {
    e._scan -= dt;
    if (e._scan > 0) return;
    e._scan = 0.5;
    let best = null, bf = 1;
    forNear(g, e.x, e.y, 2.5, (t) => {
      if (t !== e && t.kind === 'unit' && !isInf(t) && allied(g, e.owner, t.owner) && t.hp / t.maxHp < bf) { bf = t.hp / t.maxHp; best = t; }
    });
    if (best) { best.hp = Math.min(best.maxHp, best.hp + 20); fx(g, 'heal', best.x, best.y, { dur: 0.5, color: '#8dffb0' }); }
  }

  function enterTick(g, e, dt) {
    const t = get(g, e.order.targetId);
    const kind = t && !t.hidden ? enterKind(g, e, t) : null;
    if (!kind) { nextOrder(g, e); return; }
    const reach = distTo(e.x, e.y, t);
    const hover = t.kind === 'unit' && t.def.move === 'hover';
    if (reach <= (t.kind === 'building' ? (kind === 'service' ? 1.4 : 0.9) : hover ? 1.6 : 0.6)) {
      clearPath(e);
      if (kind === 'board') board(g, e, t);
      else if (kind === 'capture') { capture(g, e, t); kill(g, e, -1, null, true); }
      else if (kind === 'fix') { t.hp = t.maxHp; fx(g, 'heal', t.x, t.y, { dur: 1, size: 2, color: '#8dffb0' }); kill(g, e, -1, null, true); }
      else if (kind === 'infiltrate') { steal(g, e, t); kill(g, e, -1, null, true); }
      else if (kind === 'service') {
        if (e._parasite) { const bug = get(g, e._parasite); if (bug) kill(g, bug, e.owner, null); e._parasite = 0; }
        const p = g.players[e.owner];
        const heal = Math.min(e.maxHp - e.hp, e.maxHp * 0.08 * dt);
        const cost = (heal / e.maxHp) * e.def.cost * 0.25;
        if (heal > 0 && p.credits >= cost) {
          e.hp += heal; p.credits -= cost;
          e._digT = (e._digT || 0) + dt;
          if (e._digT > 0.4) { e._digT = 0; fx(g, 'heal', e.x, e.y, { dur: 0.4, color: '#8dffb0' }); }
        }
        if (e.hp >= e.maxHp) nextOrder(g, e);
      } else if (kind === 'return') setOrder(e, 'return', t.x, t.y, t.id);
      else nextOrder(g, e);
      return;
    }
    if (t.kind === 'building') {
      if (!e._goal) { const s = nearestFree(g, domainOf(e.def), clamp(e.x, t.tx - 0.5, t.tx + t.def.size[0] + 0.5), clamp(e.y, t.ty - 0.5, t.ty + t.def.size[1] + 0.5), 5); if (s) moveTo(g, e, s.x, s.y); }
    } else moveTo(g, e, t.x, t.y, 0.8);
    if (follow(g, e, dt) && ++e._wait > 90) nextOrder(g, e);
  }

  function attackTick(g, e, dt) {
    const t = get(g, e.order.targetId);
    if (!t || t.hidden || (!e._force && !MC.isEnemy(g, e.owner, t.owner))) { nextOrder(g, e); return; }
    const seen = t.kind === 'building' || (MC.canSee(g, e.owner, t) && !(t.cloaked && !(t._det & (1 << e.owner))));
    if (!seen) {
      // Head to where it was last seen, then give up.
      moveTo(g, e, e.order.x, e.order.y);
      if (follow(g, e, dt)) nextOrder(g, e);
      return;
    }
    e.order.x = t.x; e.order.y = t.y;
    if (e.def.c4 && (t.kind === 'building' || (e.def.swims && t.def.cat === 'naval'))) {
      if (distTo(e.x, e.y, t) <= 0.9) {
        if (!t._c4) {
          t._c4 = 4; t._c4Owner = e.owner; t._c4Src = e.id;
          fx(g, 'text', t.x, t.y, { text: 'tick tick...', dur: 2, color: '#ff6b6b' });
        }
        nextOrder(g, e);
        return;
      }
      if (!e._goal) { const s = nearestFree(g, domainOf(e.def), clamp(e.x, t.x - t.x % 1 - 1, t.x + 2), t.y + (t.kind === 'building' ? t.def.size[1] / 2 + 0.5 : 0), 5); moveTo(g, e, s ? s.x : t.x, s ? s.y : t.y); }
      if (t.kind === 'unit') moveTo(g, e, t.x, t.y, 0.8);
      follow(g, e, dt);
      return;
    }
    if (!engage(g, e, t, true, dt)) nextOrder(g, e);
  }

  function unitOrders(g, e, dt) {
    const o = e.order;
    const armed = !!(e.def.weapon || e.def.mindControl || e.def.parasite || (e.def.adapts && e.passengers.length));
    switch (o.type) {
      case 'idle': {
        e.moving = false;
        if (e.def.harvester) {
          e._idleHarvest = (e._idleHarvest === undefined ? 0.5 : e._idleHarvest) - dt;
          if (e._idleHarvest <= 0) { e._idleHarvest = undefined; setOrder(e, e._load >= e.def.capacity * 0.95 ? 'return' : 'harvest'); return; }
          if (e.def.turret) driveBy(g, e, dt);
          return;
        }
        if (e.type === 'e_shock' && autoCharge(g, e, dt)) return;
        if (!armed) return;
        const range = e.def.mindControl ? (e.controlling.length ? 0 : e.def.range) : e.def.parasite ? e.def.sight : maxRange(g, e);
        let t = range ? autoTarget(g, e, range, dt) : null;
        if (t && engage(g, e, t, !!(e.def.parasite || e.def.detector), dt)) return;
        // Retaliate.
        t = get(g, e._attacker);
        if (t && targetable(g, e, t) && distTo(e.x, e.y, t) < e.def.sight + 3 && pickWeapon(g, e, t)) {
          if (e.def.turret && distTo(e.x, e.y, t) <= maxRange(g, e)) engage(g, e, t, false, dt);
          else { setOrder(e, 'guard', e.x, e.y); e._auto = t.id; e._temp = true; }
          return;
        }
        e._attacker = 0;
        if (e.def.turret) e.turretFacing = turnTo(e.turretFacing, e.facing, 3 * dt);
        return;
      }
      case 'guard': {
        const r = Math.max(e.def.sight, maxRange(g, e));
        const t = armed ? autoTarget(g, e, r, dt) : null;
        if (t && dist(e.x, e.y, o.x, o.y) < 9 && engage(g, e, t, true, dt)) return;
        if (dist(e.x, e.y, o.x, o.y) > 0.6) {
          moveTo(g, e, o.x, o.y);
          if (follow(g, e, dt)) { o.x = e.x; o.y = e.y; }
        } else { e.moving = false; if (e._temp) { e._temp = false; setOrder(e, 'idle'); } }
        return;
      }
      case 'move': {
        if (!e._goal) moveTo(g, e, o.x, o.y);
        if (e.def.turret) driveBy(g, e, dt);
        if (follow(g, e, dt)) {
          if (e.def.harvester) { e._idleHarvest = g.map.ore[(e.y | 0) * g.map.width + (e.x | 0)] > 0 ? 0.3 : 6; e._ore = -1; }
          nextOrder(g, e);
        }
        return;
      }
      case 'attackMove': {
        const t = armed ? autoTarget(g, e, Math.max(maxRange(g, e), e.def.sight - 1), dt) : null;
        if (t && engage(g, e, t, true, dt)) return;
        if (!e._goal) moveTo(g, e, o.x, o.y);
        if (follow(g, e, dt)) nextOrder(g, e);
        return;
      }
      case 'attack': attackTick(g, e, dt); return;
      case 'cast': {
        const slot = o.targetId, a = e.def.abilities[slot];
        if (dist(e.x, e.y, o.x, o.y) <= a.range) { clearPath(e); castAbility(g, e, slot, o.x, o.y); nextOrder(g, e); return; }
        moveTo(g, e, o.x, o.y);
        if (follow(g, e, dt)) nextOrder(g, e);
        return;
      }
      case 'forceFire': {
        const keys = weaponKeys(g, e).filter((k) => MC.WEAPONS[k].ground);
        if (!keys.length) { nextOrder(g, e); return; }
        const w = MC.WEAPONS[keys[0]], d = dist(e.x, e.y, o.x, o.y);
        if (d > rangeOf(e, w)) { moveTo(g, e, o.x, o.y); follow(g, e, dt); return; }
        clearPath(e);
        if (aim(g, e, o.x, o.y, dt) && e._cd <= 0 && !(w.minRange && d < w.minRange)) { e._cd = w.reload; fire(g, e, keys[0], null, o.x, o.y); }
        return;
      }
      case 'harvest': {
        if (e.def.turret) driveBy(g, e, dt);
        harvestTick(g, e, dt);
        if (e._ore >= 0) { e._lastOreX = (e._ore % g.map.width) + 0.5; e._lastOreY = ((e._ore / g.map.width) | 0) + 0.5; }
        return;
      }
      case 'return': if (e.def.turret) driveBy(g, e, dt); returnTick(g, e, dt); return;
      case 'enter': enterTick(g, e, dt); return;
      case 'charge': {
        const b = get(g, o.targetId);
        if (!b || b.type !== 'e_tesla' || !allied(g, e.owner, b.owner)) { nextOrder(g, e); return; }
        if (distTo(e.x, e.y, b) > 1.1) {
          if (!e._goal) { const s = nearestFree(g, 0, clamp(e.x, b.tx - 0.5, b.tx + 1.5), clamp(e.y, b.ty - 0.5, b.ty + 1.5), 4); if (s) moveTo(g, e, s.x, s.y); }
          follow(g, e, dt);
        } else { clearPath(e); doCharge(g, e, b, dt); }
        return;
      }
      case 'unload': {
        if (!e.passengers.length) { nextOrder(g, e); return; }
        if (!e._goal && unloadAll(g, e)) { if (!e.passengers.length) nextOrder(g, e); return; }
        if (!e._goal) {
          if (e.def.move !== 'hover') { if ((e._wait += dt) > 3) nextOrder(g, e); return; }
          // Look for a shore.
          const m = g.map, w = m.width;
          const s = nearestFree(g, 0, e.x, e.y, 30, (tx, ty) =>
            (tx > 0 && m.terrain[ty * w + tx - 1] === T.WATER) || (tx < w - 1 && m.terrain[ty * w + tx + 1] === T.WATER) ||
            (ty > 0 && m.terrain[(ty - 1) * w + tx] === T.WATER) || (ty < m.height - 1 && m.terrain[(ty + 1) * w + tx] === T.WATER));
          if (!s || ++e._fails > 3) { nextOrder(g, e); return; }
          const f = e._fails;
          moveTo(g, e, s.x, s.y);
          e._fails = f;
          return;
        }
        const f = e._fails;
        const done = follow(g, e, dt);
        if (done) e._fails = f;
        return;
      }
    }
    nextOrder(g, e);
  }

  function doCharge(g, e, b, dt) {
    b._chargers = (b._chargers || 0) + 1;
    e.facing = Math.atan2(b.y - e.y, b.x - e.x);
    e._digT = (e._digT || 0) + dt;
    if (e._digT > 0.7) { e._digT = 0; e.firingT = 0; fx(g, 'zap', e.x, e.y, { x2: b.x, y2: b.y, dur: 0.2, color: '#9fe8ff', size: 0.5 }); }
  }
  function autoCharge(g, e, dt) {
    for (const b of g._blds) {
      if (b.dead || b.type !== 'e_tesla' || !allied(g, e.owner, b.owner) || distTo(e.x, e.y, b) > 1.1) continue;
      if (autoTarget(g, e, maxRange(g, e), dt)) return false;
      doCharge(g, e, b, dt);
      return true;
    }
    return false;
  }

  // ───── Jets (pad-based aircraft) ─────
  function jetTick(g, e, dt) {
    let pad = e._pad && get(g, e._pad.bid);
    if (!pad || pad.owner !== e.owner) {
      e._pad = null;
      const np = findPad(g, e.owner);
      if (np) { e._pad = np; pad = g.entities.get(np.bid); }
    }
    const o = e.order;
    const home = pad ? padPos(pad, e._pad.slot) : null;
    const onPad = home && e.altitude < 0.02 && dist(e.x, e.y, home.x, home.y) < 0.1;
    if (onPad) {
      if (e.ammo < e.def.ammo && (e._rearm = (e._rearm || 0) + dt) >= 2.2) { e.ammo++; e._rearm = 0; }
      if (e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + 8 * dt);
    }
    let goal = null, target = null;
    if (o.type === 'attack') {
      const t = get(g, o.targetId);
      if (!t || t.hidden || (!e._force && !MC.isEnemy(g, e.owner, t.owner))) nextOrder(g, e);
      else if (e.ammo > 0 && (!onPad || e.ammo >= e.def.ammo)) target = t;
    } else if (o.type === 'attackMove' || o.type === 'guard') {
      if (e.ammo <= 0) setOrder(e, 'idle');
      else {
        target = autoTarget(g, e, 8, dt);
        if (!target) {
          goal = o;
          if (dist(e.x, e.y, o.x, o.y) < 0.6 && (e._wait += dt) > 2) { goal = null; setOrder(e, 'idle'); }
        }
      }
    } else if (o.type === 'forceFire') {
      if (e.ammo <= 0) setOrder(e, 'idle');
      else goal = o;
    } else if (o.type === 'move') {
      goal = o;
      if (dist(e.x, e.y, o.x, o.y) < 0.4) { goal = null; nextOrder(g, e); }
    } else if (o.type !== 'idle') setOrder(e, 'idle');

    const speed = speedOf(g, e) * dt;
    const flyTo = (x, y, stopAt) => {
      const d = dist(e.x, e.y, x, y);
      if (d <= stopAt) return true;
      const a = Math.atan2(y - e.y, x - e.x);
      e.facing = turnTo(e.facing, a, 10 * dt);
      const s = Math.min(speed * Math.max(0.3, e.altitude), d);
      e.x += Math.cos(a) * s; e.y += Math.sin(a) * s;
      e.moving = true;
      return d - s <= stopAt;
    };
    e.moving = false;
    if (target) {
      e.altitude = Math.min(1, e.altitude + dt * 1.6);
      const key = pickWeapon(g, e, target);
      if (!key) { nextOrder(g, e); return; }
      const w = MC.WEAPONS[key];
      if (flyTo(target.x, target.y, w.range * 0.85 + (target.kind === 'building' ? 1 : 0)) && e._cd <= 0 && e.ammo > 0) {
        aim(g, e, target.x, target.y, dt);
        e._cd = w.reload; e.ammo--;
        fire(g, e, key, target);
      }
    } else if (goal) {
      e.altitude = Math.min(1, e.altitude + dt * 1.6);
      if (o.type === 'forceFire') {
        const w = MC.WEAPONS[e.def.weapon];
        if (flyTo(o.x, o.y, w.range * 0.85) && e._cd <= 0) { e._cd = w.reload; e.ammo--; fire(g, e, e.def.weapon, null, o.x, o.y); }
      } else flyTo(goal.x, goal.y, 0.2);
    } else if (home) {
      if (onPad) return;
      if (flyTo(home.x, home.y, 0.08)) { e.x = home.x; e.y = home.y; e.altitude = Math.max(0, e.altitude - dt * 1.4); e.moving = false; }
      else e.altitude = Math.min(1, e.altitude + dt * 1.6);
    } else {
      // Nowhere to land.
      e.hp -= e.maxHp * 0.1 * dt;
      e.facing += dt * 2;
      if (e.hp <= 0) { kill(g, e, -1, null); areaDamage(g, e.x, e.y, 1.2, 100, -1, 'blast'); }
    }
  }

  function updateUnit(g, e, dt) {
    if (e.hidden) {
      if (e._attached) {
        const v = get(g, e._attached);
        if (!v) { detach(g, e, g.entities.get(e._attached) || e); return; }
        e.x = v.x; e.y = v.y;
        v._slow = 0.2;
        e._digT = (e._digT || 0) + dt;
        if (e._digT > 0.5) { e._digT = 0; fx(g, 'spark', v.x, v.y, { dur: 0.25, size: 0.5 }); damage(g, v, 11, null, e.owner, e); }
      } else {
        const c = get(g, e._container);
        if (c) { e.x = c.x; e.y = c.y; }
      }
      return;
    }
    if (e._drop > 0) {
      e._drop -= dt;
      e.altitude = clamp(e._drop / 2.5, 0, 1);
      if (e._drop <= 0) e.altitude = 0;
      return;
    }
    if (e.def.selfHeal && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.015 * dt);
    else if (e.vet > 1 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.01 * dt);
    if (e._slow > 0) e._slow -= dt;
    const regen = perk(g, e.owner).regen;
    if (regen && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * regen * dt);
    if (e._stun > 0 && !e.def.needsPad) { e.moving = false; e.tx = e.x | 0; e.ty = e.y | 0; return; }
    if (e.def.needsPad) jetTick(g, e, dt);
    else {
      unitOrders(g, e, dt);
      if (e.dead) return;
      if (e.def.adapts && e.passengers.length && !weaponKeys(g, e).length) repairAura(g, e, dt);
    }
    e.tx = e.x | 0; e.ty = e.y | 0;
  }

  // ───────────────────────── building update ─────────────────────────
  function updateBuilding(g, b, dt) {
    const p = b.owner >= 0 ? g.players[b.owner] : null;
    if (b.buildAnim < 1) {
      b.buildAnim = Math.min(1, b.buildAnim + dt / 1.0);
      if (b.buildAnim >= 1) onBuilt(g, b);
      return;
    }
    if (b.selling > 0) {
      b.selling = Math.min(1, b.selling + dt);
      if (b.selling >= 1) {
        const refund = Math.round(b.def.cost * 0.5 * (0.5 + 0.5 * (b.hp / b.maxHp)));
        p.credits += refund;
        if (b.passengers.length) unloadAll(g, b);
        occupy(g, b, 0);
        if (b.def.cost >= 500 && b.def.role !== 'wall') {
          const s = exitSpot(g, b, 0);
          const type = p.faction === 'ember' ? 'e_infantry' : 'm_infantry';
          if (s) spawnUnit(g, type, p.id, s.x, s.y);
        }
        emit(g, { type: 'sold', player: p.id, what: b.type, x: b.x, y: b.y });
        fx(g, 'text', b.x, b.y, { text: '+' + refund, dur: 1.5, color: '#ffd166' });
        kill(g, b, -1, null, true);
      }
      return;
    }
    if (b.repairing && p) {
      const heal = Math.min(b.maxHp - b.hp, b.maxHp * 0.05 * dt);
      const cost = (heal / b.maxHp) * (b.def.cost || 800) * 0.3;
      if (p.credits >= cost) { b.hp += heal; p.credits -= cost; }
      if (b.hp >= b.maxHp - 0.01) { b.hp = b.maxHp; b.repairing = false; }
    }
    if (p && b.def.income) {
      p.credits += b.def.income * dt;
      p.stats.earned += b.def.income * dt;
      b._digT = (b._digT || 0) + dt;
      if (b._digT > 3) { b._digT = 0; fx(g, 'text', b.x, b.y - 0.5, { text: '+' + b.def.income * 3, dur: 1.2, color: '#ffd166' }); }
    }
    if (b.def.chargeable) {
      b._charge = Math.min(2, b._chargers || 0);
      b._chargers = 0;
    }
    // Weapons.
    if (b.def.garrison && b.passengers.length && !b.def.manned) garrisonFire(g, b, dt);
    if (!b.def.weapon) return;
    if (b.def.needsPower && p && p.lowPower && !b._charge) { b._auto = 0; return; }
    const key = b.def.weapon, w = MC.WEAPONS[key];
    let range = rangeOf(b, w);
    const manned = b.def.manned && b.passengers.length;
    if (manned) range += 1;
    let t = null;
    if (b.order.type === 'attack') {
      t = get(g, b.order.targetId);
      if (!t || t.hidden) { b.order.type = 'idle'; t = null; }
      else if (distTo(b.x, b.y, t) > range || !canHit(g, w, b, t)) t = null;
    }
    if (b.order.type === 'forceFire') {
      if (dist(b.x, b.y, b.order.x, b.order.y) <= range && aim(g, b, b.order.x, b.order.y, dt) && b._cd <= 0) {
        b._cd = w.reload;
        fire(g, b, key, null, b.order.x, b.order.y);
      }
      return;
    }
    if (!t && b.owner >= 0) t = autoTarget(g, b, range, dt);
    if (!t || distTo(b.x, b.y, t) > range) return;
    if (!aim(g, b, t.x, t.y, dt) || b._cd > 0) return;
    let mul = 1;
    b._cd = w.reload * (manned ? 0.55 : 1);
    if (b.def.chain) {
      let helpers = 0;
      for (const o of g._blds) {
        if (helpers >= 3) break;
        if (o === b || o.dead || o.type !== b.type || o.owner !== b.owner || o.buildAnim < 1 || o._cd > 0 || dist(o.x, o.y, b.x, b.y) > 4.5) continue;
        helpers++;
        o._cd = w.reload;
        o.firingT = 0;
        fx(g, 'beam', o.x, o.y, { x2: b.x, y2: b.y, dur: 0.25, color: '#ffd6ff', size: 0.7 });
      }
      mul = 1 + 0.4 * helpers;
    }
    if (b._charge) mul *= 1 + 0.5 * b._charge;
    fire(g, b, key, t, 0, 0, mul);
  }

  function garrisonFire(g, b, dt) {
    for (const id of b.passengers) {
      const u = get(g, id);
      if (!u || !u.def.weapon) continue;
      u._cd -= dt;
      if (u._cd > 0) continue;
      const key = u.def.weapon, w = MC.WEAPONS[key], range = w.range + 2;
      let best = null, bd = 1e9;
      forNear(g, b.x, b.y, range, (t) => {
        if (!targetable(g, u, t) || !canHit(g, w, u, t) || t.def.role === 'wall') return;
        const d = distTo(b.x, b.y, t) + (t.def.weapon ? 0 : 6);
        if (d < bd) { bd = d; best = t; }
      });
      if (!best) { u._cd = 0.3; continue; }
      u._cd = w.reload * (0.7 + g.rng() * 0.15);
      b.firingT = 0;
      b.turretFacing = Math.atan2(best.y - b.y, best.x - b.x);
      fire(g, u, key, best, 0, 0, 1.2, b.x + (g.rng() - 0.5), b.y + (g.rng() - 0.5));
    }
  }

  // ───────────────────────── power, radar, super powers ─────────────────────────
  function updatePlayer(g, p, dt) {
    const t = tech(g, p);
    let made = 0, used = 0, radar = false;
    for (const b of t.list) {
      if (b.dead || b.buildAnim < 1) continue;
      if (b.def.power > 0) made += b.def.power * clamp(b.hp / b.maxHp, 0, 1);
      else used -= b.def.power;
      if (b.def.radar) radar = true;
    }
    p.powerMade = Math.round(made);
    p.powerUsed = used;
    if (p._blackout > 0) p._blackout -= dt;
    const low = used > p.powerMade || p._blackout > 0;
    if (low && !p.lowPower) emit(g, { type: 'lowPower', player: p.id });
    p.lowPower = low;
    radar = radar && !low;
    if (radar !== p.radar) emit(g, { type: radar ? 'radarOn' : 'radarOff', player: p.id });
    p.radar = radar;

    updateRevive(g, p, t, dt);

    const have = {};
    for (const b of t.list) {
      const s = b.def.super;
      if (!b.dead && s && b.buildAnim >= 1 && !b.selling && (g.options.superweapons || s === 'paradrop') && !have[s]) have[s] = b;
    }
    for (const id in p.supers) if (!have[id]) delete p.supers[id];
    for (const id in have) {
      const b = have[id];
      const s = p.supers[id] || (p.supers[id] = { type: id, charge: 0, ready: false, buildingId: b.id });
      s.buildingId = b.id;
      if (s.ready || (p.lowPower && id !== 'paradrop')) continue;
      s.charge = Math.min(1, s.charge + dt / MC.SUPERS[id].charge);
      if (s.charge >= 1) {
        s.ready = true;
        emit(g, { type: 'superReady', player: p.id, super: id, x: b.x, y: b.y });
      }
    }
  }

  function launchSuper(g, p, c) {
    const id = c.super, s = p.supers[id], info = MC.SUPERS[id];
    if (!s || !s.ready || !info) return false;
    const x = +c.x, y = +c.y;
    if (!(x >= 0 && y >= 0 && x < g.map.width && y < g.map.height)) return false;
    const color = p.color;
    if (id === 'blink') {
      const x2 = +c.x2, y2 = +c.y2;
      if (!(x2 >= 0 && y2 >= 0 && x2 < g.map.width && y2 < g.map.height)) return false;
      const picked = [];
      forNear(g, x, y, info.radius, (e) => {
        if (e.kind === 'unit' && e.owner === p.id && e.def.cat !== 'air' && !isAir(e) && e.def.move !== 'air') picked.push(e);
      });
      if (!picked.length) return false;
      for (const e of picked) {
        if (e.champion) continue;
        if (isInf(e)) { kill(g, e, -1, null); continue; }
        const d = domainOf(e.def);
        const spot = nearestFree(g, d, x2 + (e.x - x), y2 + (e.y - y), 6);
        fx(g, 'warp', e.x, e.y, { dur: 0.8, color: '#8ff3ff' });
        if (!spot) continue;
        e.x = spot.x; e.y = spot.y; e._lx = e.x; e._ly = e.y; e.queue.length = 0;
        setOrder(e, 'idle');
        fx(g, 'warp', e.x, e.y, { dur: 0.8, color: '#8ff3ff' });
      }
      fx(g, 'ring', x2, y2, { dur: 0.8, size: info.radius, color: '#8ff3ff' });
    } else if (id === 'shield') {
      forNear(g, x, y, info.radius, (e) => {
        if (allied(g, p.id, e.owner) && (e.kind === 'building' || !isInf(e))) e.invulnT = info.duration;
      });
      fx(g, 'shield', x, y, { dur: 1.5, size: info.radius, color: '#ffb02e' });
    } else if (id === 'storm') {
      g._active.push({ type: 'storm', x, y, owner: p.id, t: 0, next: 1 });
      fx(g, 'storm', x, y, { dur: info.duration + 1, size: info.radius, color: '#7a6cff' });
    } else if (id === 'comet') {
      g._active.push({ type: 'comet', x, y, owner: p.id, t: 0 });
      fx(g, 'ring', x, y, { dur: info.delay, size: info.radius, color: '#ff5d3a' });
      fx(g, 'text', x, y, { dur: info.delay, text: 'Incoming!', color: '#ff5d3a' });
    } else if (id === 'paradrop') {
      const type = p.faction === 'ember' ? 'e_infantry' : 'm_infantry';
      for (let i = 0; i < info.count; i++) {
        const a = (i / info.count) * TAU;
        const spot = nearestFree(g, 0, x + Math.cos(a) * 1.2, y + Math.sin(a) * 1.2, 6);
        if (!spot) continue;
        const u = spawnUnit(g, type, p.id, spot.x, spot.y);
        u._drop = 2.5 + i * 0.1; u.altitude = 1;
      }
      fx(g, 'ring', x, y, { dur: 1.5, size: info.radius, color });
    }
    s.ready = false;
    s.charge = 0;
    emit(g, { type: 'superLaunched', player: p.id, super: id, x, y });
    return true;
  }

  function updateActive(g, dt) {
    for (let i = g._active.length - 1; i >= 0; i--) {
      const a = g._active[i];
      a.t += dt;
      if (a.type === 'strike') {
        if (a.t >= a.delay) { g._active.splice(i, 1); strike(g, a); }
      } else if (a.type === 'zone') {
        if ((a.next -= dt) <= 0) {
          a.next += 0.5;
          const src = get(g, a.src);
          for (const e of enemiesIn(g, a.owner, a.x, a.y, a.r)) {
            damage(g, e, a.dps * 0.5 * (e.kind === 'building' ? 0.4 : 1), null, a.owner, src);
            if (a.slow && !e.dead && e.kind === 'unit') e._slow = Math.max(e._slow, 0.8);
          }
        }
        if (a.t >= a.dur) g._active.splice(i, 1);
      } else if (a.type === 'storm') {
        const info = MC.SUPERS.storm;
        a.next -= dt;
        if (a.next <= 0) {
          a.next = 0.35;
          const ang = g.rng() * TAU, r = Math.sqrt(g.rng()) * info.radius;
          const x = a.x + Math.cos(ang) * r, y = a.y + Math.sin(ang) * r;
          fx(g, 'zap', x, y - 6, { x2: x, y2: y, dur: 0.3, size: 3, color: '#cbd5ff' });
          fx(g, 'explosion', x, y, { dur: 0.4, size: 1.2, color: '#cbd5ff' });
          emit(g, { type: 'explosion', size: 1.5, x, y });
          areaDamage(g, x, y, 1.6, info.damage, a.owner, null);
        }
        if (a.t >= info.duration) g._active.splice(i, 1);
      } else if (a.t >= MC.SUPERS.comet.delay) {
        const info = MC.SUPERS.comet;
        fx(g, 'nuke', a.x, a.y, { dur: 2.2, size: info.radius });
        fx(g, 'smoke', a.x, a.y, { dur: 4, size: info.radius });
        emit(g, { type: 'explosion', size: info.radius, x: a.x, y: a.y });
        areaDamage(g, a.x, a.y, info.radius, info.damage, a.owner, null);
        const m = g.map;
        for (let y = Math.max(0, (a.y - 3) | 0); y <= Math.min(m.height - 1, (a.y + 3) | 0); y++)
          for (let x = Math.max(0, (a.x - 3) | 0); x <= Math.min(m.width - 1, (a.x + 3) | 0); x++)
            if (dist(x + 0.5, y + 0.5, a.x, a.y) <= 3) m.ore[y * m.width + x] = 0;
        g._active.splice(i, 1);
      }
    }
  }

  // ───────────────────────── vision ─────────────────────────
  function spans(g, r) {
    let s = g._spans[r];
    if (s) return s;
    s = g._spans[r] = [];
    for (let dy = -r; dy <= r; dy++) s.push([dy, Math.floor(Math.sqrt((r + 0.5) * (r + 0.5) - dy * dy))]);
    return s;
  }
  function stamp(g, arr, x, y, r, v) {
    const w = g.map.width, h = g.map.height, cx = x | 0, cy = y | 0;
    for (const [dy, hw] of spans(g, r)) {
      const ty = cy + dy;
      if (ty < 0 || ty >= h) continue;
      const a = Math.max(0, cx - hw), b = Math.min(w - 1, cx + hw);
      if (b >= a) arr.fill(v, ty * w + a, ty * w + b + 1);
    }
  }
  function updateVision(g) {
    if (!g.options.shroud) return;
    for (const p of g.players) p.visible.fill(0);
    const teams = new Map();
    for (const p of g.players) { if (!teams.has(p.team)) teams.set(p.team, []); teams.get(p.team).push(p); }
    for (const [team, members] of teams) {
      const vis = members[0].visible;
      const look = (e) => {
        if (e.dead || e.owner < 0 || g.players[e.owner].team !== team) return;
        const far = perk(g, e.owner).sight || 1;
        if (e.kind === 'building') stamp(g, vis, e.x, e.y, Math.round(e.def.sight * far + e.def.size[0] / 2), 1);
        else if (!e.hidden) stamp(g, vis, e.x, e.y, Math.round(e.def.sight * far + (e.vet > 1 ? 1 : 0)), 1);
      };
      g._units.forEach(look);
      g._blds.forEach(look);
      for (let i = 1; i < members.length; i++) members[i].visible.set(vis);
      for (const p of members) for (let i = 0; i < vis.length; i++) if (p.visible[i]) p.explored[i] = 1;
    }
    // Fog Puffers blot out enemy sight (units still see right around themselves).
    for (const c of g._blds) {
      if (c.dead || !c.def.shroudRadius || c.owner < 0 || c.buildAnim < 1 || g.players[c.owner].lowPower) continue;
      for (const p of g.players) {
        if (!MC.isEnemy(g, c.owner, p.id)) continue;
        stamp(g, p.visible, c.x, c.y, c.def.shroudRadius, 0);
        stamp(g, p.explored, c.x, c.y, c.def.shroudRadius, 0);
        for (const u of g._units) {
          if (u.dead || u.hidden || !allied(g, u.owner, p.id) || dist(u.x, u.y, c.x, c.y) > c.def.shroudRadius + 3) continue;
          stamp(g, p.visible, u.x, u.y, 2, 1);
          stamp(g, p.explored, u.x, u.y, 2, 1);
        }
      }
    }
  }

  function updateCloak(g) {
    const hiders = [];
    for (const u of g._units) {
      if (u.dead) continue;
      const d = u.def;
      if (u._veil > 0) u.cloaked = u.firingT > 1.5;
      else if (d.submerged) u.cloaked = u.firingT > 2.5;
      else if (d.hideIdle) u.cloaked = !u.moving && u.firingT > 2.5;
      else if (d.cloakIdle) {
        u.cloaked = !u.moving && u.firingT > 2.5;
        u.disguise = u.cloaked ? { type: 'tree' } : null;
      } else { u.cloaked = false; continue; }
      u._det = 0;
      if (u.cloaked && !u.hidden) hiders.push(u);
    }
    for (const u of hiders) {
      forNear(g, u.x, u.y, 9, (e) => {
        if (!MC.isEnemy(g, e.owner, u.owner)) return;
        const r = e.def.detector ? e.def.sight * 0.85 : 1.6;
        if (distTo(u.x, u.y, e) <= r) for (const p of g.players) if (allied(g, p.id, e.owner)) u._det |= 1 << p.id;
      });
    }
  }

  // ───────────────────────── economy extras ─────────────────────────
  function regrow(g) {
    const m = g.map;
    for (let k = 0; k < g._oreTiles.length; k++) {
      const i = g._oreTiles[k];
      if (g._occ[i]) continue;
      const max = g._oreMax[i];
      if (m.ore[i] < max) m.ore[i] = Math.min(max, m.ore[i] + max * (m.gems[i] ? 0.0025 : 0.006));
    }
  }

  function updateCrates(g, dt) {
    if (!g.options.crates) return;
    g._crateT -= dt;
    if (g._crateT <= 0) {
      g._crateT = 30 + g.rng() * 30;
      if (g.crates.length < 4) {
        for (let tries = 0; tries < 40; tries++) {
          const x = (g.rng() * g.map.width) | 0, y = (g.rng() * g.map.height) | 0;
          if (!passable(g, 0, x, y)) continue;
          g.crates.push({ x: x + 0.5, y: y + 0.5 });
          break;
        }
      }
    }
    for (let i = g.crates.length - 1; i >= 0; i--) {
      const c = g.crates[i];
      let who = null;
      for (const u of g._units) {
        if (!u.dead && !u.hidden && u.owner >= 0 && !isAir(u) && Math.abs(u.x - c.x) < 0.7 && Math.abs(u.y - c.y) < 0.7) { who = u; break; }
      }
      if (!who) continue;
      g.crates.splice(i, 1);
      openCrate(g, who, c);
    }
  }
  function openCrate(g, u, c) {
    const p = g.players[u.owner];
    const roll = g.rng();
    let text;
    if (roll < 0.4) { const amt = 500 + ((g.rng() * 16) | 0) * 100; p.credits += amt; p.stats.earned += amt; text = '+' + amt; }
    else if (roll < 0.55) {
      forNear(g, c.x, c.y, 4, (e) => { if (e.owner === u.owner) e.hp = e.maxHp; });
      text = 'All patched up!';
      fx(g, 'heal', c.x, c.y, { dur: 1, size: 4, color: '#8dffb0' });
    } else if (roll < 0.7) {
      forNear(g, c.x, c.y, 3, (e) => { if (e.owner === u.owner && e.kind === 'unit' && !e.champion) promote(g, e, e.vet + 1); });
      text = 'Rank up!';
    } else if (roll < 0.8) { p.explored.fill(1); text = 'Map!'; }
    else if (roll < 0.94) {
      const pool = p.faction === 'ember' ? ['e_tank', 'e_flaktrak', 'e_tank', 'e_apoc'] : ['m_tank', 'm_ifv', 'm_tank', 'm_prismtank'];
      const s = nearestFree(g, 0, c.x, c.y, 3);
      if (s) spawnUnit(g, pool[(g.rng() * pool.length) | 0], p.id, s.x, s.y);
      text = 'A new friend!';
    } else {
      fx(g, 'explosion', c.x, c.y, { size: 2, dur: 0.6 });
      emit(g, { type: 'explosion', size: 2, x: c.x, y: c.y });
      areaDamage(g, c.x, c.y, 2, 120, -1, 'blast');
      text = 'Boom!';
    }
    fx(g, 'text', c.x, c.y, { text, dur: 2, color: p.color });
    emit(g, { type: 'crate', player: p.id, x: c.x, y: c.y });
  }

  function updateClinics(g) {
    const healers = new Set();
    for (const b of g._blds) if (!b.dead && b.def.healInfantry && b.owner >= 0) healers.add(b.owner);
    if (!healers.size) return;
    for (const u of g._units) if (!u.dead && isInf(u) && healers.has(u.owner) && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + 6);
  }

  function checkVictory(g) {
    const alive = new Set();
    for (const e of g.entities.values()) {
      if (e.dead || e.owner < 0) continue;
      if (e.def.deploysTo || (e.kind === 'building' && e.def.faction !== 'neutral' && e.def.role !== 'wall')) alive.add(e.owner);
    }
    for (const p of g.players) {
      // A mind-controlled wagon still belongs to its original owner.
      if (p.defeated || alive.has(p.id)) continue;
      if (g._units.some((u) => !u.dead && u.mindControlledBy && u._origOwner === p.id && u.def.deploysTo)) continue;
      p.defeated = true;
      for (const c of CATS) p.queues[c].length = 0;
      p.supers = {};
      p.champion = null;
      for (const e of Array.from(g.entities.values())) {
        if (e.dead || e.owner !== p.id) continue;
        if (e.def.faction === 'neutral') { if (e.passengers.length) unloadAll(g, e); e.owner = -1; g._rev++; }
        else kill(g, e, -1, null);
      }
      p.champion = null;
      emit(g, { type: 'defeated', player: p.id });
    }
    const teams = new Set(g.players.filter((p) => !p.defeated).map((p) => p.team));
    if (teams.size === 0 || (teams.size === 1 && g._teamCount > 1)) {
      g.over = true;
      g.winnerTeam = teams.size ? teams.values().next().value : null;
      emit(g, { type: 'gameover', winnerTeam: g.winnerTeam });
    }
  }

  // ───────────────────────── step ─────────────────────────
  MC.step = function (g) {
    if (g.over) return;
    const dt = MC.DT;
    g.tick++;
    g.time = g.tick * dt;
    rebuildIndex(g);
    if (g.tick % 3 === 1) for (const p of g.players) if (!p.defeated) updatePlayer(g, p, dt * 3);
    for (const p of g.players) if (!p.defeated) updateProduction(g, p, dt);

    // Buildings first so pylon chargers are counted over a whole tick.
    for (let i = 0; i < g._blds.length; i++) {
      const b = g._blds[i];
      if (b.dead || b.kind !== 'building') continue;
      tickTimers(g, b, dt);
      if (!b.dead) updateBuilding(g, b, dt);
    }
    for (let i = 0; i < g._units.length; i++) {
      const u = g._units[i];
      if (u.dead || u.kind !== 'unit') continue;
      tickTimers(g, u, dt);
      if (!u.dead) updateUnit(g, u, dt);
    }
    processPaths(g);
    separate(g);
    updateProjectiles(g, dt);
    updateActive(g, dt);
    if (g.tick % 6 === 4) updateAuras(g);
    updateCrates(g, dt);
    if (g.tick % 30 === 0) { regrow(g); updateClinics(g); }
    if (g.tick % 6 === 2) updateCloak(g);
    if (g.tick % 8 === 3) updateVision(g);

    for (let i = g.effects.length - 1; i >= 0; i--) {
      const f = g.effects[i];
      f.t += dt;
      if (f.t >= f.dur) g.effects.splice(i, 1);
    }
    if (g.tick % 15 === 0) checkVictory(g);
    if (g._dead.length) {
      for (const id of g._dead) g.entities.delete(id);
      g._dead.length = 0;
    }
  };

  function tickTimers(g, e, dt) {
    e.firingT += dt;
    e._hurtT += dt;
    if (e._cd > 0) e._cd -= dt;
    if (e._stun > 0) e._stun -= dt;
    if (e._veil > 0) e._veil -= dt;
    if (e._bT > 0) { e._bT -= dt; if (e._bT <= 0) e._bDmg = e._bArm = e._bSpd = 0; }
    if (e.champion) {
      if (e.cds[0] > 0) e.cds[0] = Math.max(0, e.cds[0] - dt);
      if (e.cds[1] > 0) e.cds[1] = Math.max(0, e.cds[1] - dt);
      if (e._hurtT > 5 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.01 * dt);
    }
    if (e.invulnT > 0) e.invulnT = Math.max(0, e.invulnT - dt);
    if (e._c4 > 0) {
      e._c4 -= dt;
      if (e._c4 <= 0) {
        e._c4 = 0;
        fx(g, 'explosion', e.x, e.y, { size: 2.5, dur: 0.7 });
        emit(g, { type: 'explosion', size: 2.5, x: e.x, y: e.y });
        if (!(e.invulnT > 0)) kill(g, e, e._c4Owner, g.entities.get(e._c4Src));
      }
    }
  }

  // Lets the title screen battle stage its own armies (matches never call this).
  MC.stage = { unit: spawnUnit, building: spawnBuilding, nearestFree };

  // ───────────────────────── createGame ─────────────────────────
  MC.createGame = function (cfg) {
    const map = cfg.map;
    const n = map.width * map.height;
    const g = {
      map, time: 0, tick: 0, rng: MC.makeRng(map.seed * 31 + 5), entities: new Map(), players: [], projectiles: [], effects: [],
      events: [], crates: [], over: false, winnerTeam: null,
      options: Object.assign({ superweapons: true, crates: true, shroud: true }, cfg.options),
      _nextId: 1, _units: [], _blds: [], _dead: [], _active: [], _rev: 0, _occVer: 1, _serial: 0, _crateT: 25,
      _occ: new Int32Array(n), _comp: [null, null, null], _pathQ: [], _pathCache: new Map(), _claims: new Map(), _spans: {},
      _cw: Math.ceil(map.width / CELL), _ch: Math.ceil(map.height / CELL), _cells: [],
      _head: new Int32Array(n), _next: new Int32Array(8192),
      _astar: { G: new Float32Array(n), from: new Int32Array(n), seen: new Int32Array(n), closed: new Int32Array(n), hi: new Int32Array(n * 4), hf: new Float32Array(n * 4), stamp: 0 },
      _oreMax: Float32Array.from(map.ore), _oreTiles: [],
    };
    for (let i = 0; i < g._cw * g._ch; i++) g._cells.push([]);
    for (let i = 0; i < n; i++) if (map.ore[i] > 0) g._oreTiles.push(i);

    cfg.players.forEach((c, i) => {
      // A nation implies its faction. Without one the faction's first nation is used ('none' = no perk, for tests).
      const want = MC.NATIONS[c.nation];
      const faction = want ? want.faction : MC.FACTIONS[c.faction] ? c.faction : 'meadow';
      g.players.push({
        nation: want ? want.id : c.nation === 'none' ? 'none' : MC.defaultNation(faction), champion: null,
        id: i, name: c.name || 'Player ' + (i + 1), faction, color: c.color || MC.PLAYER_COLORS[i % 8],
        team: c.team === undefined ? i : c.team, isAI: !!c.isAI, difficulty: c.difficulty || 'normal', defeated: false,
        credits: c.credits === undefined ? 10000 : c.credits, powerMade: 0, powerUsed: 0, lowPower: false, radar: false,
        queues: { building: [], defense: [], infantry: [], vehicle: [], air: [], naval: [] }, primary: {}, supers: {},
        explored: new Uint8Array(n), visible: new Uint8Array(n), stats: { built: 0, lost: 0, killed: 0, earned: 0 },
        _attackT: -99, _blackout: 0, _vet: {}, _tech: null,
      });
    });
    g._teamCount = new Set(g.players.map((p) => p.team)).size;
    if (!g.options.shroud) for (const p of g.players) { p.explored.fill(1); p.visible.fill(1); }

    for (const nb of map.neutrals) if (MC.DEFS[nb.type]) spawnBuilding(g, nb.type, -1, nb.x, nb.y, true);

    g.players.forEach((p, i) => {
      const s = map.starts[i % map.starts.length];
      const f = p.faction === 'ember' ? 'e' : 'm';
      const hq = spawnBuilding(g, f + '_hq', p.id, clamp(s.x - 1, 0, map.width - 3), clamp(s.y - 1, 0, map.height - 3), true);
      const kinds = ['_infantry', '_infantry', '_infantry', '_dog'];
      kinds.forEach((k, j) => {
        const spot = nearestFree(g, 0, hq.x - 1.2 + j * 0.8, hq.ty + 3.6, 6);
        if (spot) spawnUnit(g, f + k, p.id, spot.x, spot.y);
      });
    });
    rebuildIndex(g);
    for (const p of g.players) updatePlayer(g, p, 0);
    updateVision(g);
    g.events.length = 0;
    return g;
  };
})();
