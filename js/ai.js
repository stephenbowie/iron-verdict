// Mochi Command — computer opponent. Changes the game only through MC.cmd. No DOM.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const LEVELS = {
    easy: {
      think: 2.2, refineries: 1, harvesters: 2, factories: 1, barracks: 1, turrets: 2, aa: 1, heavyDef: 0,
      firstWave: 390, waveEvery: 170, waveSize: 4, waveGrow: 2, waveMax: 14, armyCap: 18, scoutAt: 150,
      tech: false, supers: false, superDelay: 90, engineers: false, hero: false, champion: false, micro: false, queueDepth: 1,
      repairAt: 0.35, air: 2, navy: 4,
    },
    normal: {
      think: 1.1, refineries: 2, harvesters: 4, factories: 1, barracks: 1, turrets: 4, aa: 2, heavyDef: 2,
      firstWave: 250, waveEvery: 115, waveSize: 8, waveGrow: 3, waveMax: 28, armyCap: 40, scoutAt: 70,
      tech: true, supers: true, superDelay: 30, engineers: true, hero: true, champion: true, micro: false, queueDepth: 1,
      repairAt: 0.6, air: 2, navy: 8,
    },
    hard: {
      think: 0.6, refineries: 3, harvesters: 6, factories: 2, barracks: 2, turrets: 5, aa: 3, heavyDef: 4,
      firstWave: 170, waveEvery: 80, waveSize: 10, waveGrow: 5, waveMax: 45, armyCap: 70, scoutAt: 35,
      tech: true, supers: true, superDelay: 2, engineers: true, hero: true, champion: true, micro: true, queueDepth: 2,
      repairAt: 0.8, air: 3, navy: 12,
    },
  };

  // [base weight, vsInfantry, vsVehicle, vsAir, vsDefence, vsNaval]
  const MIX = {
    infantry: {
      m_infantry: [3, 1, 0, 0, 0, 0], m_dog: [0.2, 1.5, 0, 0, 0, 0], m_sniper: [0.3, 4, 0, 0, 0, 0],
      m_rocketeer: [1, 2, 0, 3, 0, 0], u_blight: [0.7, 2.5, 0, 0, 0, 0],
      e_infantry: [3, 1, 0, 0, 0, 0], e_dog: [0.2, 1.5, 0, 0, 0, 0], e_shock: [0.8, 0, 3, 0, 1, 0],
      e_flak: [0.8, 2, 0, 5, 0, 0], e_bomber: [0.5, 0, 2, 1, 3, 0], e_mind: [0.2, 0, 1.5, 0, 0, 0],
    },
    vehicle: {
      m_tank: [5, 0, 3, 0, 1, 0], m_ifv: [1, 2, 0, 3, 0, 0], m_mortar: [1, 1, 0, 0, 5, 0],
      m_mirage: [1, 0, 3, 0, 0, 0], m_prismtank: [2, 3, 1, 0, 3, 0],
      u_ridgeback: [2.5, 3, 0, 3, 0, 0], u_cinder: [2.5, 3, 1, 0, 2, 0], u_aegis: [1, 0.5, 1, 0, 1, 0],
      u_ram: [1.5, 0, 1, 0, 4, 0], u_dustraider: [2.5, 0, 2, 0, 1, 0], u_frost: [2.5, 2, 2, 0, 0, 0],
      e_tank: [5, 0, 3, 0, 1, 0], e_flaktrak: [1, 2, 0, 5, 0, 0], e_drone: [0.3, 0, 2, 0, 0, 0],
      e_v3: [1, 0, 0, 0, 5, 0], e_apoc: [2, 0, 4, 2, 2, 0], e_teslatank: [2, 3, 2, 0, 0, 0],
      e_zeppelin: [0.3, 0, 0, 0, 3, 0],
    },
    air: { u_petrel: [3, 3, 1, 2, 1, 1], m_jet: [2, 0, 1, 0, 2, 1], m_eagle: [3, 0, 1, 0, 2, 1], e_zeppelin: [1, 0, 0, 0, 3, 0] },
    naval: {
      m_destroyer: [4, 0, 0, 0, 0, 4], m_aegis: [0.3, 0, 0, 6, 0, 0], m_carrier: [2, 0, 0, 0, 4, 0],
      e_sub: [2, 0, 0, 0, 0, 6], e_scorpion: [2, 1, 0, 5, 0, 0], e_squid: [1, 0, 0, 0, 0, 3],
      e_dreadnought: [3, 0, 0, 0, 5, 0],
    },
  };

  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const isIdle = (u) => !u.moving && (!u.order || !u.order.type || u.order.type === 'idle' || u.order.type === 'stop' || u.order.type === 'guard');

  function create(game, playerId, difficulty) {
    const L = LEVELS[difficulty] || LEVELS.normal;
    const map = game.map;
    const W = map.width, H = map.height;
    const TER = MC.TERRAIN || { GRASS: 0, SAND: 1, WATER: 2, ROCK: 3, ROAD: 4, BRIDGE: 5, TREE: 6 };

    let timer = ((playerId % 8) / 8) * L.think + 0.2;
    let thinkNo = 0;
    let home = null;
    let landReach = null; // Uint8Array of land tiles walkable from home
    let island = false, hasWater = false;
    const memory = new Map(); // enemy buildings seen: id -> {x,y,owner,type}
    const seen = new Map(); // enemy units seen: id -> {type, t}
    const hpLast = new Map();
    const placeFails = {}, blocked = {};
    const waves = [];
    const readySince = {};
    let waveSize = L.waveSize, nextWave = L.firstWave;
    let scout = null, scoutIdx = 0;
    let threat = null;
    let ferry = null;
    let mcvTries = 0;

    let me, P, mine, buildings, units, counts, enemiesNow, neutrals;

    function cmd(c) {
      try { return !!MC.cmd(game, playerId, c); } catch (e) { return false; }
    }
    function enemyOf(owner) {
      if (owner == null || owner < 0 || owner === playerId) return false;
      if (MC.isEnemy) return MC.isEnemy(game, playerId, owner);
      return game.players[owner] && game.players[owner].team !== me.team;
    }
    function sees(e) { return MC.canSee ? MC.canSee(game, playerId, e) : true; }
    function known(x, y) {
      if (game.options && game.options.shroud === false) return true;
      const ex = me.explored;
      return !ex || !!ex[(y | 0) * W + (x | 0)];
    }
    function terrain(x, y) {
      if (x < 0 || y < 0 || x >= W || y >= H) return TER.ROCK;
      return map.terrain[y * W + x];
    }
    const landOk = (t) => t !== TER.WATER && t !== TER.ROCK && t !== TER.TREE;

    function flood(sx, sy) {
      const out = new Uint8Array(W * H);
      let start = null;
      for (let r = 0; r < 8 && !start; r++)
        for (let dy = -r; dy <= r && !start; dy++)
          for (let dx = -r; dx <= r; dx++)
            if (landOk(terrain((sx | 0) + dx, (sy | 0) + dy))) { start = [(sx | 0) + dx, (sy | 0) + dy]; break; }
      if (!start) return out;
      const q = [start[1] * W + start[0]];
      out[q[0]] = 1;
      while (q.length) {
        const i = q.pop(), x = i % W, y = (i / W) | 0;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || out[ny * W + nx] || !landOk(terrain(nx, ny))) continue;
          out[ny * W + nx] = 1;
          q.push(ny * W + nx);
        }
      }
      return out;
    }
    const reachable = (x, y) => {
      if (!landReach) return true;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const tx = (x | 0) + dx, ty = (y | 0) + dy;
          if (tx >= 0 && ty >= 0 && tx < W && ty < H && landReach[ty * W + tx]) return true;
        }
      return false;
    };

    // ---------- observation ----------
    function observe() {
      mine = []; buildings = []; units = []; counts = {}; enemiesNow = []; neutrals = [];
      for (const e of game.entities.values()) {
        if (e.dead) continue;
        if (e.owner === playerId) {
          mine.push(e);
          (e.kind === 'building' ? buildings : units).push(e);
          counts[e.type] = (counts[e.type] || 0) + 1;
        } else if (enemyOf(e.owner)) {
          if (!e.hidden && sees(e)) {
            enemiesNow.push(e);
            if (e.kind === 'building') memory.set(e.id, { x: e.x, y: e.y, owner: e.owner, type: e.type });
            else seen.set(e.id, { type: e.type, t: game.time });
          }
        } else if (e.owner === -1 && e.def && e.def.capturable) {
          if (known(e.x, e.y)) neutrals.push(e);
        }
      }
      for (const [id, m] of memory) {
        const e = game.entities.get(id);
        const p = game.players[m.owner];
        if (!e || e.dead || e.owner !== m.owner || (p && p.defeated)) memory.delete(id);
      }
      for (const [id, s] of seen) if (game.time - s.t > 120 || !game.entities.has(id)) seen.delete(id);

      const hq = buildings.find((b) => b.def.role === 'hq');
      if (hq) home = { x: hq.x, y: hq.y };
      else if (!home) {
        const a = buildings[0] || units.find((u) => u.def.deploysTo) || units[0];
        const s = map.starts && map.starts[playerId];
        home = a ? { x: a.x, y: a.y } : s ? { x: s.x, y: s.y } : { x: W / 2, y: H / 2 };
      }
      if (!landReach) {
        landReach = flood(home.x, home.y);
        const starts = enemyStarts();
        island = starts.length > 0 && !starts.some((s) => reachable(s.x, s.y));
        let water = 0;
        for (let i = 0; i < W * H; i++) if (map.terrain[i] === TER.WATER) water++;
        hasWater = water > W * H * 0.06;
      }
    }

    function enemyStarts() {
      const friends = [];
      for (const e of game.entities.values())
        if (!e.dead && e.kind === 'building' && e.owner >= 0 && !enemyOf(e.owner)) friends.push(e);
      return (map.starts || [])
        .filter((s) => dist(s.x, s.y, home.x, home.y) > 16 && !friends.some((f) => dist(f.x, f.y, s.x, s.y) < 14))
        .sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y));
    }

    // Where to strike: closest remembered building (production first), else an unsearched start.
    function attackTarget(from) {
      from = from || home;
      let best = null, bs = Infinity;
      for (const [id, m] of memory) {
        const d = MC.DEFS[m.type] || {};
        if (d.role === 'wall') continue;
        let s = dist(m.x, m.y, from.x, from.y);
        if (d.role === 'hq' || d.role === 'factory' || d.super) s -= 8;
        if (s < bs) { bs = s; best = { id, x: m.x, y: m.y }; }
      }
      if (best) return best;
      const starts = enemyStarts();
      const fresh = starts.filter((s) => !(me.visible && me.visible[(s.y | 0) * W + (s.x | 0)]));
      const pool = fresh.length ? fresh : starts;
      if (pool.length) return { x: pool[0].x, y: pool[0].y };
      return { x: 4 + game.rng() * (W - 8), y: 4 + game.rng() * (H - 8) };
    }

    function frontDir() {
      const t = attackTarget(home);
      const dx = t.x - home.x, dy = t.y - home.y, d = Math.hypot(dx, dy) || 1;
      return { x: dx / d, y: dy / d };
    }

    // ---------- placement ----------
    function clearOfBuildings(tx, ty, w, h, m) {
      for (const b of game.entities.values()) {
        if (b.dead || b.kind !== 'building') continue;
        const s = b.def.size;
        const bx = b.tx != null ? b.tx : Math.round(b.x - s[0] / 2), by = b.ty != null ? b.ty : Math.round(b.y - s[1] / 2);
        if (tx - m < bx + s[0] && tx + w + m > bx && ty - m < by + s[1] && ty + h + m > by) return false;
      }
      return true;
    }
    function hasOre(tx, ty, w, h) {
      for (let y = ty; y < ty + h; y++)
        for (let x = tx; x < tx + w; x++)
          if (x >= 0 && y >= 0 && x < W && y < H && map.ore[y * W + x] > 0) return true;
      return false;
    }
    function nearestOre(x, y, maxR) {
      if (!map.ore) return null;
      let best = null, bd = maxR || Infinity;
      for (let i = 0; i < map.ore.length; i++) {
        if (map.ore[i] <= 0) continue;
        const ox = (i % W) + 0.5, oy = ((i / W) | 0) + 0.5, d = dist(ox, oy, x, y);
        if (d < bd && reachable(ox, oy)) { bd = d; best = { x: ox, y: oy }; }
      }
      return best;
    }

    function findSpot(type) {
      const def = MC.DEFS[type], w = def.size[0], h = def.size[1];
      const dir = frontDir();
      let anchor = { x: home.x, y: home.y }, goal = null;
      if (def.role === 'refinery') goal = nearestOre(home.x, home.y, 40);
      else if (def.cat === 'defense' && def.role !== 'wall') {
        const side = (((counts[type] || 0) % 5) - 2) * 3.5;
        goal = { x: home.x + dir.x * 10 - dir.y * side, y: home.y + dir.y * 10 + dir.x * side };
      }
      const maxR = def.water || def.role === 'refinery' ? 26 : 20;
      for (const margin of def.water || def.cat === 'defense' ? [0] : [1, 0]) {
        let best = null, bs = Infinity, found = 0;
        for (let r = 1; r <= maxR && !(found > 30 && !goal); r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
              const tx = Math.round(anchor.x - w / 2) + dx, ty = Math.round(anchor.y - h / 2) + dy;
              if (tx < 0 || ty < 0 || tx + w > W || ty + h > H) continue;
              if (!MC.canPlace(game, playerId, type, tx, ty)) continue;
              if (margin && !clearOfBuildings(tx, ty, w, h, margin)) continue;
              if (def.role !== 'refinery' && hasOre(tx, ty, w, h)) continue;
              const cx = tx + w / 2, cy = ty + h / 2;
              let s;
              if (goal) s = dist(cx, cy, goal.x, goal.y);
              else s = dist(cx, cy, home.x, home.y) + Math.max(0, (cx - home.x) * dir.x + (cy - home.y) * dir.y) * 0.6;
              found++;
              if (s < bs) { bs = s; best = { x: tx, y: ty }; }
            }
          }
        }
        if (best) return best;
      }
      return null;
    }

    // ---------- economy and construction ----------
    function handlePlacement(cat) {
      const q = P.queues && P.queues[cat];
      const item = q && q[0];
      if (!item) return;
      if (item.onHold) { cmd({ type: 'produce', what: item.type }); return; }
      if (!(item.ready || item.progress >= 1)) { readySince[cat] = null; return; }
      // Easy players dawdle a little before placing.
      if (readySince[cat] == null) readySince[cat] = game.time;
      if (difficulty === 'easy' && game.time - readySince[cat] < 6) return;
      const spot = findSpot(item.type);
      if (spot && cmd({ type: 'place', what: item.type, x: spot.x, y: spot.y })) {
        placeFails[item.type] = 0;
        readySince[cat] = null;
        return;
      }
      placeFails[item.type] = (placeFails[item.type] || 0) + 1;
      if (placeFails[item.type] >= 4) {
        cmd({ type: 'cancel', what: item.type });
        blocked[item.type] = game.time + 90;
        placeFails[item.type] = 0;
      }
    }

    function construct(avail, pre) {
      const blds = avail.building || [], defs = avail.defense || [];
      const can = (id) => (blds.includes(id) || defs.includes(id)) && !(blocked[id] > game.time)
        && !(MC.DEFS[id].limit && (counts[id] || 0) >= MC.DEFS[id].limit);
      const has = (role) => counts[pre + role] || 0;
      const spare = (P.powerMade || 0) - (P.powerUsed || 0);
      const power = () => (can('e_reactor') && !counts.e_reactor && P.credits > 1200 ? 'e_reactor' : pre + 'power');

      if (!(P.queues.building || []).length) {
        const plan = [
          ['power', 1], ['refinery', 1], ['barracks', 1], ['factory', 1],
          ['refinery', Math.min(2, L.refineries)], ['radar', 1],
        ];
        if (island || (hasWater && difficulty !== 'easy' && game.time > 420)) plan.splice(3, 0, ['shipyard', 1]);
        plan.push(['depot', 1], ['factory', L.factories], ['barracks', L.barracks], ['refinery', L.refineries]);
        if (L.tech) plan.push(['tech', 1]);
        const list = plan.map(([role, n]) => [pre + role, n]);
        if (L.supers) {
          if (pre === 'm_') list.push(['m_super_storm', 1], ['m_extractor', 1], ['m_super_blink', 1]);
          else list.push(['e_super_comet', 1], ['e_vats', 1], ['e_super_shield', 1]);
          if (difficulty === 'hard' && pre === 'm_') list.push(['m_cloud', 1]);
        }
        let want = null;
        for (const [id, n] of list)
          if ((counts[id] || 0) < n && MC.DEFS[id] && can(id)) { want = id; break; }
        const drain = want ? Math.max(0, -MC.DEFS[want].power) : 0;
        if (has('hq') && (spare < drain || spare < 0 || (!want && spare < 60 && P.credits > 2000)) && can(pre + 'power')) want = power();
        if (want && (P.credits > MC.DEFS[want].cost * 0.3 || !has('refinery'))) cmd({ type: 'produce', what: want });
      }

      if (!(P.queues.defense || []).length && has('barracks') && has('refinery') && game.time > (difficulty === 'hard' ? 90 : 150) && P.credits > 700) {
        let airSeen = 0;
        for (const s of seen.values()) { const d = MC.DEFS[s.type]; if (d && (d.cat === 'air' || d.move === 'air')) airSeen++; }
        const aaId = pre + 'aa', heavyId = pre === 'm_' ? 'm_prism' : 'e_tesla';
        const aaWant = airSeen ? Math.min(L.aa + 2, L.aa + (airSeen >> 2)) : game.time > 400 ? L.aa : 0;
        const turretWant = Math.min(L.turrets, 1 + Math.floor(game.time / 150));
        let want = null;
        if (can(aaId) && (counts[aaId] || 0) < aaWant) want = aaId;
        else if (can(pre + 'turret') && has('turret') < turretWant) want = pre + 'turret';
        else if (can(heavyId) && (counts[heavyId] || 0) < L.heavyDef && P.credits > 2000) want = heavyId;
        if (want && spare + MC.DEFS[want].power >= 0) cmd({ type: 'produce', what: want });
      }
    }

    function enemyProfile() {
      const p = [0, 0, 0, 0, 0];
      for (const s of seen.values()) {
        const d = MC.DEFS[s.type];
        if (!d) continue;
        if (d.cat === 'air' || d.move === 'air') p[2]++;
        else if (d.cat === 'infantry') p[0]++;
        else if (d.cat === 'naval') p[4]++;
        else p[1]++;
      }
      for (const m of memory.values()) if (MC.DEFS[m.type] && MC.DEFS[m.type].cat === 'defense') p[3]++;
      const total = p.reduce((a, b) => a + b, 0) || 1;
      return p.map((v) => v / total);
    }

    function pickUnit(cat, avail, prof) {
      const table = MIX[cat];
      let total = 1;
      for (const id in table) total += counts[id] || 0;
      const opts = [];
      let sum = 0;
      for (const id of avail) {
        const row = table[id], d = MC.DEFS[id];
        if (!row || !d || (d.limit && counts[id] >= d.limit)) continue;
        let w = row[0];
        for (let i = 0; i < 5; i++) w += row[i + 1] * prof[i];
        if (difficulty === 'easy') w = 0.3 + row[0]; // easy does not counter
        opts.push([id, w]);
        sum += w;
      }
      let best = null, bs = -Infinity;
      for (const [id, w] of opts) {
        const s = (w / sum) * total - (counts[id] || 0) + game.rng() * 0.8;
        if (s > bs) { bs = s; best = id; }
      }
      return best;
    }

    function produceUnits(avail, pre, army) {
      const has = (id) => (avail.vehicle || []).includes(id) || (avail.infantry || []).includes(id)
        || (avail.naval || []).includes(id);
      const queued = (cat) => (P.queues[cat] || []).length;
      const make = (what) => cmd({ type: 'produce', what });
      const refineries = counts[pre + 'refinery'] || 0;

      const harv = pre + 'harvester';
      const harvWant = Math.min(L.harvesters, refineries * 2);
      const harvQueued = (P.queues.vehicle || []).some((i) => i.type === harv);
      if ((counts[harv] || 0) < harvWant && has(harv) && !harvQueued) make(harv);

      if (!counts[pre + 'hq'] && !counts[pre + 'mcv'] && has(pre + 'mcv') && !queued('vehicle')) make(pre + 'mcv');

      // Engineer for tech buildings.
      if (L.engineers && neutrals.length && !counts[pre + 'engineer'] && has(pre + 'engineer') && !queued('infantry')
        && P.credits > 900 && game.time > 100 && neutrals.some((n) => reachable(n.x, n.y))) make(pre + 'engineer');

      const transport = pre + 'transport';
      if (island && has(transport) && (counts[transport] || 0) < (difficulty === 'easy' ? 1 : 2) && !queued('naval')) make(transport);

      const hero = pre + 'hero';
      if (L.hero && has(hero) && !counts[hero] && P.credits > 3000 && !queued('infantry')) make(hero);

      // The nation's champion, once the economy is running.
      const champ = MC.NATIONS[me.nation] && MC.NATIONS[me.nation].champion;
      if (L.champion && champ && !me.champion && (avail.infantry || []).includes(champ) && !(P.queues.infantry || []).some((i) => i.type === champ)
        && refineries && P.credits > 1800 && game.time > 100) make(champ);

      // Keep money for construction while the base is still young.
      const building = (P.queues.building || [])[0];
      const reserve = building && !building.ready && (army > 5 || !counts[pre + 'factory']) ? 800 : 150;
      if (P.credits < reserve) return;
      const prof = enemyProfile();
      const full = army >= L.armyCap;
      for (const cat of ['vehicle', 'infantry', 'air', 'naval']) {
        const list = avail[cat] || [];
        if (!list.length || queued(cat) >= L.queueDepth) continue;
        if (cat === 'air') {
          let n = 0;
          for (const u of units) if (u.def.cat === 'air') n++;
          if (n >= L.air || P.credits < 1500) continue;
        } else if (cat === 'naval') {
          let n = 0;
          for (const u of units) if (u.def.cat === 'naval' && !u.def.transport) n++;
          if (n >= L.navy || P.credits < 1200) continue;
        } else if (full && P.credits < 6000) continue;
        // Before the factory is up, only a few foot soldiers.
        if (cat === 'infantry' && !counts[pre + 'factory'] && army >= 6) continue;
        const id = pickUnit(cat, list, prof);
        if (id) make(id);
      }
    }

    // ---------- upkeep ----------
    function upkeep() {
      for (const u of units) {
        if (!u.def.harvester || u.hidden || !isIdle(u)) continue;
        if ((u.cargo || 0) >= 0.99) continue;
        const ore = nearestOre(u.x, u.y);
        if (ore) cmd({ type: 'harvest', ids: [u.id], x: ore.x, y: ore.y });
      }
      for (const b of buildings) {
        if (!b.repairing && b.hp < b.maxHp * L.repairAt && P.credits > 250 && b.def.role !== 'wall' && !(b.buildAnim < 1))
          cmd({ type: 'repair', targetId: b.id });
      }
    }

    function handleMcv() {
      if (buildings.some((b) => b.def.role === 'hq')) { mcvTries = 0; return; }
      const mcv = units.find((u) => u.def.deploysTo && !u.hidden);
      if (!mcv || mcv.moving) return;
      if (mcvTries % 2 === 0) cmd({ type: 'deploy', ids: [mcv.id] });
      else {
        const r = 2 + mcvTries;
        const a = game.rng() * Math.PI * 2;
        cmd({ type: 'move', ids: [mcv.id], x: Math.max(3, Math.min(W - 4, mcv.x + Math.cos(a) * r)), y: Math.max(3, Math.min(H - 4, mcv.y + Math.sin(a) * r)) });
      }
      mcvTries = (mcvTries + 1) % 12;
    }

    // ---------- army ----------
    const isFighter = (u) => (u.def.weapon || u.def.mindControl) && !u.def.harvester && !u.def.deploysTo && !u.def.engineer && !u.hidden;

    function detectThreat() {
      threat = null;
      let hurt = null;
      for (const e of mine) {
        if (e.kind !== 'building' && !e.def.harvester) continue;
        const last = hpLast.get(e.id);
        if (last != null && e.hp < last - 0.5) hurt = e;
        hpLast.set(e.id, e.hp);
      }
      let n = 0, sx = 0, sy = 0;
      for (const e of enemiesNow) {
        if (e.kind !== 'unit') continue;
        if (buildings.some((b) => dist(b.x, b.y, e.x, e.y) < 13)) { n++; sx += e.x; sy += e.y; }
      }
      if (n) threat = { x: sx / n, y: sy / n, n };
      else if (hurt) threat = { x: hurt.x, y: hurt.y, n: 2 };
    }

    function staging() {
      const d = frontDir();
      for (let r = 9; r >= 0; r--) {
        const x = Math.max(2, Math.min(W - 3, home.x + d.x * r)), y = Math.max(2, Math.min(H - 3, home.y + d.y * r));
        if (landOk(terrain(x | 0, y | 0))) return { x, y };
      }
      return { x: home.x, y: home.y };
    }

    function waterNear(t) {
      const d = frontDir();
      let best = null, bs = Infinity;
      for (let r = 0; r <= 16; r += 2)
        for (let a = 0; a < 16; a++) {
          const x = t.x + Math.cos(a * Math.PI / 8) * r, y = t.y + Math.sin(a * Math.PI / 8) * r;
          if (x < 0 || y < 0 || x >= W || y >= H || terrain(x | 0, y | 0) !== TER.WATER) continue;
          const s = r + dist(x, y, t.x - d.x * 6, t.y - d.y * 6) * 0.2;
          if (s < bs) { bs = s; best = { x, y }; }
        }
      return best;
    }

    function army() {
      const busy = new Set();
      for (let i = waves.length - 1; i >= 0; i--) {
        const wv = waves[i];
        wv.ids = wv.ids.filter((id) => { const e = game.entities.get(id); return e && !e.dead && e.owner === playerId; });
        if (!wv.ids.length) { waves.splice(i, 1); continue; }
        wv.ids.forEach((id) => busy.add(id));
      }
      if (scout != null) busy.add(scout);
      if (ferry) ferry.cargo.forEach((id) => busy.add(id));

      const pool = units.filter((u) => isFighter(u) && !busy.has(u.id) && u.def.cat !== 'naval' && !u.def.needsPad);

      // Defend.
      if (threat) {
        const helpers = units.filter((u) => isFighter(u) && !u.def.needsPad && u.id !== scout
          && (!busy.has(u.id) || dist(u.x, u.y, threat.x, threat.y) < 20) && (isIdle(u) || dist(u.x, u.y, home.x, home.y) < 18));
        const ids = helpers.filter((u) => isIdle(u) || (u.order && u.order.type === 'move')).map((u) => u.id);
        if (ids.length) cmd({ type: 'attackMove', ids, x: threat.x, y: threat.y });
        // Hard recalls a wave when the base is badly outmatched.
        if (L.micro && threat.n > helpers.length + 4) {
          for (const wv of waves) cmd({ type: 'attackMove', ids: wv.ids, x: threat.x, y: threat.y });
          waves.length = 0;
        }
      }

      // Launch.
      const ground = island ? pool.filter((u) => u.def.move === 'air') : pool;
      if (!threat && ground.length && game.time >= nextWave && (ground.length >= waveSize || (game.time > nextWave + L.waveEvery && ground.length >= 3))) {
        const stage = staging();
        const wv = { ids: ground.map((u) => u.id), stage, phase: island ? 'go' : 'gather', t: game.time, target: attackTarget(stage) };
        waves.push(wv);
        cmd({ type: island ? 'attackMove' : 'move', ids: wv.ids, x: island ? wv.target.x : stage.x, y: island ? wv.target.y : stage.y });
        nextWave = game.time + L.waveEvery;
        waveSize = Math.min(L.waveMax, waveSize + L.waveGrow);
      } else if (!threat && thinkNo % 8 === 0) {
        const s = staging();
        const ids = ground.filter((u) => isIdle(u) && dist(u.x, u.y, s.x, s.y) > 7).map((u) => u.id);
        if (ids.length) cmd({ type: 'attackMove', ids, x: s.x, y: s.y });
      }

      // Steer waves.
      for (const wv of waves) {
        const us = wv.ids.map((id) => game.entities.get(id));
        let cx = 0, cy = 0;
        us.forEach((u) => { cx += u.x; cy += u.y; });
        cx /= us.length; cy /= us.length;
        wv.x = cx; wv.y = cy;
        if (wv.phase === 'gather') {
          const near = us.filter((u) => dist(u.x, u.y, wv.stage.x, wv.stage.y) < 7).length;
          if (near >= us.length * 0.8 || game.time - wv.t > 25) {
            wv.phase = 'go';
            cmd({ type: 'attackMove', ids: wv.ids, x: wv.target.x, y: wv.target.y });
          }
          continue;
        }
        const t = wv.target;
        const gone = t.id != null ? !memory.has(t.id) : us.some((u) => dist(u.x, u.y, t.x, t.y) < 5);
        if (gone) wv.target = attackTarget({ x: cx, y: cy });
        const idle = us.filter((u) => gone || isIdle(u)).map((u) => u.id);
        if (idle.length) cmd({ type: 'attackMove', ids: idle, x: wv.target.x, y: wv.target.y });
        if (L.micro) focusFire(us);
      }

      // Planes strike and return on their own; send any that are loaded and waiting.
      if (game.time >= L.firstWave * 0.8 && memory.size) {
        for (const u of units) {
          if (!u.def.needsPad || u.hidden || !(u.ammo > 0) || (u.order && u.order.type === 'attack')) continue;
          const t = attackTarget(home);
          if (t.id != null) cmd({ type: 'attack', ids: [u.id], targetId: t.id });
        }
      }

      // Navy.
      const ships = units.filter((u) => u.def.cat === 'naval' && !u.def.transport && u.def.weapon && isIdle(u));
      if (ships.length >= (difficulty === 'easy' ? 4 : 3) && game.time >= L.firstWave) {
        const prey = enemiesNow.find((e) => e.def.cat === 'naval');
        const spot = waterNear(prey || attackTarget(home));
        if (spot) cmd({ type: 'attackMove', ids: ships.map((u) => u.id), x: spot.x, y: spot.y });
      }
    }

    function focusFire(us) {
      const lead = us[0];
      let best = null, bs = Infinity;
      for (const e of enemiesNow) {
        if (e.kind !== 'unit' || !e.def.weapon || e.def.cat === 'air') continue;
        const d = dist(e.x, e.y, lead.x, lead.y);
        if (d < 7 && e.hp < bs) { bs = e.hp; best = e; }
      }
      if (!best) return;
      const ids = us.filter((u) => u.def.cat === 'vehicle' && dist(u.x, u.y, best.x, best.y) < 6).map((u) => u.id);
      if (ids.length) cmd({ type: 'attack', ids, targetId: best.id });
    }

    // Island invasion by transport: load, sail, unload, attack.
    function ferryRun() {
      if (!island) return;
      const boat = ferry && game.entities.get(ferry.boat);
      if (ferry && (!boat || boat.dead)) ferry = null;
      if (!ferry) {
        const t = units.find((u) => u.def.transport && u.def.cat === 'naval' && !u.hidden);
        if (!t || game.time < L.firstWave) return;
        if (t.passengers && t.passengers.length) { cmd({ type: 'unload', ids: [t.id] }); return; }
        const troops = units.filter((u) => isFighter(u) && u.def.cat !== 'naval' && u.def.move !== 'air' && isIdle(u)
          && reachable(u.x, u.y)).slice(0, difficulty === 'easy' ? 5 : 10);
        if (troops.length < (difficulty === 'easy' ? 3 : 6)) return;
        ferry = { boat: t.id, cargo: troops.map((u) => u.id), phase: 'load', t: game.time };
        cmd({ type: 'enter', ids: ferry.cargo, targetId: t.id });
        return;
      }
      const aboard = boat.passengers ? boat.passengers.length : 0;
      if (ferry.phase === 'load') {
        if (aboard >= ferry.cargo.length || (game.time - ferry.t > 35 && aboard > 0)) {
          const target = attackTarget(home);
          const landing = landingNear(target);
          if (!landing) { cmd({ type: 'unload', ids: [boat.id] }); ferry = null; return; }
          ferry.target = target; ferry.landing = landing; ferry.phase = 'sail'; ferry.t = game.time;
          cmd({ type: 'move', ids: [boat.id], x: landing.x, y: landing.y });
        } else if (game.time - ferry.t > 45) ferry = null;
      } else if (ferry.phase === 'sail') {
        if (dist(boat.x, boat.y, ferry.landing.x, ferry.landing.y) < 3 || isIdle(boat) || game.time - ferry.t > 120) {
          cmd({ type: 'unload', ids: [boat.id] });
          ferry.phase = 'unload'; ferry.t = game.time;
        }
      } else if (aboard === 0 || game.time - ferry.t > 20) {
        const ids = ferry.cargo.filter((id) => { const e = game.entities.get(id); return e && !e.dead && !e.hidden; });
        if (ids.length) waves.push({ ids, stage: ferry.landing, phase: 'go', t: game.time, target: ferry.target });
        if (ids.length) cmd({ type: 'attackMove', ids, x: ferry.target.x, y: ferry.target.y });
        cmd({ type: 'move', ids: [boat.id], x: home.x, y: home.y });
        ferry = null;
      } else cmd({ type: 'unload', ids: [boat.id] });
    }

    function landingNear(t) {
      const reach = flood(t.x, t.y);
      let best = null, bs = Infinity;
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          if (!reach[y * W + x]) continue;
          if (terrain(x + 1, y) !== TER.WATER && terrain(x - 1, y) !== TER.WATER && terrain(x, y + 1) !== TER.WATER && terrain(x, y - 1) !== TER.WATER) continue;
          const d = Math.abs(dist(x, y, t.x, t.y) - 10) + dist(x, y, home.x, home.y) * 0.15;
          if (d < bs) { bs = d; best = { x: x + 0.5, y: y + 0.5 }; }
        }
      return best;
    }

    function scouting() {
      let s = scout != null ? game.entities.get(scout) : null;
      if (s && (s.dead || s.owner !== playerId)) s = null;
      if (!s) {
        scout = null;
        if (game.time < L.scoutAt || (difficulty === 'easy' && memory.size)) return;
        if (memory.size && thinkNo % 40 !== 0) return;
        const u = units.find((x) => (x.type.endsWith('_dog') || x.type.endsWith('_infantry') || x.type.endsWith('_ifv') || x.type.endsWith('_flaktrak'))
          && !x.hidden && isIdle(x));
        if (!u) return;
        scout = u.id; s = u;
      }
      if (!isIdle(s)) return;
      const starts = enemyStarts().filter((p) => island ? s.def.move === 'air' : reachable(p.x, p.y));
      if (!starts.length || (memory.size && scoutIdx >= starts.length)) { scout = null; scoutIdx = 0; return; }
      const p = starts[scoutIdx++ % starts.length];
      cmd({ type: 'move', ids: [s.id], x: p.x + (game.rng() * 6 - 3), y: p.y + (game.rng() * 6 - 3) });
    }

    function engineers() {
      if (!L.engineers) return;
      const free = units.filter((u) => u.def.engineer && !u.hidden && isIdle(u));
      if (!free.length) return;
      const targets = neutrals.filter((n) => reachable(n.x, n.y))
        .sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y));
      free.forEach((u, i) => { if (targets[i]) cmd({ type: 'enter', ids: [u.id], targetId: targets[i].id }); });
    }

    // Best strike point: the remembered building with the most value around it.
    function richestSpot(radius) {
      let best = null, bs = 0;
      for (const m of memory.values()) {
        let s = 0;
        for (const o of memory.values()) if (dist(m.x, m.y, o.x, o.y) <= radius) s += (MC.DEFS[o.type] && MC.DEFS[o.type].cost) || 100;
        for (const b of buildings) if (dist(m.x, m.y, b.x, b.y) <= radius) s -= b.def.cost * 2;
        if (s > bs) { bs = s; best = m; }
      }
      return best;
    }

    const readyAt = {};
    function supers() {
      for (const key in P.supers || {}) {
        const s = P.supers[key];
        const id = (s && s.type) || key;
        const def = MC.SUPERS[id];
        if (!s || !def || !(s.ready || s.charge >= 1)) { readyAt[id] = null; continue; }
        if (readyAt[id] == null) readyAt[id] = game.time;
        if (game.time - readyAt[id] < L.superDelay) continue;
        if (id === 'storm' || id === 'comet') {
          const t = richestSpot(def.radius) || enemyStarts()[0];
          if (t) cmd({ type: 'super', super: id, x: t.x, y: t.y });
        } else if (id === 'paradrop') {
          const t = attackTarget(home);
          cmd({ type: 'super', super: id, x: t.x, y: t.y });
        } else if (id === 'shield') {
          const wv = waves.find((w) => w.phase === 'go' && enemiesNow.some((e) => dist(e.x, e.y, w.x, w.y) < 8));
          if (threat && !wv) {
            const b = buildings.find((e) => e.hp < e.maxHp * 0.7 && dist(e.x, e.y, threat.x, threat.y) < 10);
            if (b) cmd({ type: 'super', super: id, x: b.x, y: b.y });
          } else if (wv) {
            const v = wv.ids.map((i) => game.entities.get(i)).find((u) => u && u.def.cat === 'vehicle');
            if (v) cmd({ type: 'super', super: id, x: v.x, y: v.y });
          }
        } else if (id === 'blink') {
          const tanks = units.filter((u) => u.def.cat === 'vehicle' && isFighter(u) && dist(u.x, u.y, home.x, home.y) < 20);
          if (tanks.length < 3 || !memory.size) continue;
          const src = tanks.reduce((a, b) => (tanks.filter((t) => dist(t.x, t.y, b.x, b.y) < 2).length > tanks.filter((t) => dist(t.x, t.y, a.x, a.y) < 2).length ? b : a));
          const t = attackTarget(home);
          let dx = home.x - t.x, dy = home.y - t.y;
          const d = Math.hypot(dx, dy) || 1;
          let x2 = t.x, y2 = t.y;
          for (let r = 5; r < 12; r++) {
            x2 = t.x + (dx / d) * r; y2 = t.y + (dy / d) * r;
            if (landOk(terrain(x2 | 0, y2 | 0))) break;
          }
          const ids = tanks.filter((u) => dist(u.x, u.y, src.x, src.y) <= def.radius + 0.5).map((u) => u.id);
          if (cmd({ type: 'super', super: id, x: src.x, y: src.y, x2, y2 }))
            waves.push({ ids, stage: { x: x2, y: y2 }, phase: 'go', t: game.time, target: t });
        }
      }
    }

    // ---------- champion ----------
    function champion() {
      const c = me.champion;
      const e = c && c.entityId && game.entities.get(c.entityId);
      if (!e || e.dead || e.hidden) return;
      const foes = enemiesNow.filter((o) => dist(o.x, o.y, e.x, e.y) < 14);
      const friends = units.filter((u) => u !== e && !u.hidden && isFighter(u));
      // The busiest spot among candidates within reach of an area ability.
      const cluster = (list, range, radius) => {
        let best = null, bs = 0;
        for (const o of list) {
          if (dist(o.x, o.y, e.x, e.y) > range + 1) continue;
          let s = 0;
          for (const q of list) if (dist(o.x, o.y, q.x, q.y) <= radius) s += q.kind === 'building' ? 0.5 : q.champion ? 2 : 1;
          if (s > bs) { bs = s; best = o; }
        }
        return { at: best, score: bs };
      };
      const near = foes.filter((o) => dist(o.x, o.y, e.x, e.y) < 8).length;
      for (let slot = 0; slot < 2; slot++) {
        const a = e.def.abilities[slot];
        if (e.cds[slot] > 0 || (slot === 1 && e.level < 3) || e.order.type === 'cast') continue;
        let at = null;
        if (a.kind === 'strike' || a.kind === 'zone') {
          const found = cluster(a.range ? foes : foes.filter((o) => dist(o.x, o.y, e.x, e.y) <= a.radius), a.range || a.radius, a.radius);
          if (found.score >= 2) at = a.range ? found.at : e;
        } else if (a.kind === 'dash') {
          const found = cluster(foes, a.range, a.radius);
          if (found.score >= 2 && e.hp > e.maxHp * 0.6) at = found.at;
        } else if (a.kind === 'buff') {
          if (near >= 3 && friends.filter((u) => dist(u.x, u.y, e.x, e.y) <= a.radius).length >= 2) at = e;
        } else if (a.kind === 'heal') {
          const hurt = units.filter((u) => !u.hidden && u.hp < u.maxHp * 0.65);
          const found = cluster(hurt, a.range, a.radius);
          if (found.score >= 2) at = found.at;
        }
        if (at && cmd({ type: 'ability', ids: [e.id], slot, x: at.x, y: at.y })) return;
      }
      // Pull a badly hurt champion out of the fight.
      if (e.hp < e.maxHp * (L.micro ? 0.35 : 0.2) && near && dist(e.x, e.y, home.x, home.y) > 8 && e.order.type !== 'move') {
        cmd({ type: 'move', ids: [e.id], x: home.x, y: home.y });
        for (const w of waves) w.ids = w.ids.filter((id) => id !== e.id);
      }
    }

    function think() {
      me = P = game.players[playerId];
      if (!me || me.defeated || game.over) return;
      thinkNo++;
      observe();
      const pre = me.faction === 'ember' ? 'e_' : 'm_';
      const avail = MC.available(game, playerId) || {};

      handleMcv();
      handlePlacement('building');
      handlePlacement('defense');
      construct(avail, pre);
      let n = 0;
      for (const u of units) if (isFighter(u)) n++;
      produceUnits(avail, pre, n);
      upkeep();
      detectThreat();
      scouting();
      army();
      ferryRun();
      engineers();
      supers();
      champion();

      if (thinkNo % 15 === 1) {
        const s = staging();
        for (const b of buildings)
          if (b.def.role === 'barracks' || b.def.role === 'factory') cmd({ type: 'rally', targetId: b.id, x: s.x, y: s.y });
      }
    }

    return {
      difficulty,
      update(dt) {
        timer -= dt;
        if (timer > 0) return;
        timer += L.think;
        if (timer < 0) timer = L.think;
        try { think(); } catch (e) { if (typeof console !== 'undefined') console.warn('AI ' + playerId, e); }
      },
    };
  }

  MC.AI = { create, LEVELS };
})();
