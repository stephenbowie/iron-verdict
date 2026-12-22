// The field advisor. Reads the match (never changes it) and works out the single most useful thing to tell the
// player right now: what to build next, what is going wrong, and why it matters.
// ui.js draws the advice as a card, lights up the matching button and points at the place on the map.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  // The opening build order, shown as a row of chips on the card.
  const ORDER = [
    { id: 'power', label: 'Power' },
    { id: 'refinery', label: 'Ore' },
    { id: 'barracks', label: 'Troops' },
    { id: 'factory', label: 'Armour' },
    { id: 'defence', label: 'Defence' },
    { id: 'radar', label: 'Radar' },
    { id: 'army', label: 'Army' },
  ];

  // What each building is for, in plain words. "while" is shown while it is under construction.
  const BUILD = {
    power: {
      title: 'Build a power plant',
      why: 'Your whole base runs on power. Without it, building slows to a crawl and radar and defences switch off.',
      wait: 'Watch the POWER bar on the right. The mark must stay left of the end: use less than you make.',
    },
    refinery: {
      title: 'Build a refinery',
      why: 'It turns ore into credits and comes with a free harvester. Credits pay for everything else.',
      wait: 'Harvesters drive to the glowing ore fields by themselves and haul it back. Keep them alive.',
    },
    barracks: {
      title: 'Build barracks',
      why: 'Barracks train soldiers: cheap, fast and your first line of defence. They also unlock defences and the factory.',
      wait: 'Soldiers are weak alone and strong in numbers. Tanks beat them, so keep some anti-armour around.',
    },
    factory: {
      title: 'Build a war factory',
      why: 'The factory builds tanks and other vehicles. Armour is the backbone of every attack.',
      wait: 'Build a second harvester here too: more ore trucks means more money.',
    },
    defence: {
      title: 'Raise a defence',
      why: 'A tower or two guards the base while your army is away. Put it where the enemy will arrive, not in the middle of your base.',
      wait: 'Defences need power to fire. Keep the power bar healthy.',
    },
    radar: {
      title: 'Build a radar',
      why: 'The radar switches on the minimap, so you can see the whole battlefield. It also opens up better technology.',
      wait: 'With radar, click the minimap to jump the camera anywhere.',
    },
  };

  const BASE_ROLES = ['hq', 'power', 'refinery', 'barracks', 'factory', 'radar', 'depot', 'tech', 'shipyard'];

  function create(game, playerId) {
    const me = game.players[playerId] || game.players.find((p) => p.id === playerId);
    const nation = MC.NATIONS && MC.NATIONS[me.nation];
    const faction = (nation && nation.faction) || me.faction;
    const snooze = new Map();       // advice id -> real time (ms) until which it stays quiet
    const seen = new Set();         // advice ids shown at least once (the card rings a bell only the first time)
    let lastAttack = -1e9, lastEnemySeen = null, oreSpot, oreFor = -1;
    let cache = null, cacheAt = -1;

    const typeFor = (role) => {
      for (const id in MC.DEFS) { const d = MC.DEFS[id]; if (d.role === role && d.faction === faction) return id; }
      return null;
    };
    const mineAlive = (e) => !e.dead && !e.hidden && e.owner === playerId;

    // One pass over the entities per call; everything below reads from this summary.
    function scan() {
      const s = {
        roles: {}, building: {}, units: 0, army: 0, idle: 0, harvesters: 0, defences: 0, aa: 0, mcv: null, hq: null,
        foes: 0, foeBuilding: null, foeAir: null, champion: false, idleSpots: [],
      };
      for (const e of game.entities.values()) {
        if (e.dead || e.hidden) continue;
        if (e.owner === playerId) {
          if (e.kind === 'building') {
            const r = e.def.role;
            if (e.buildAnim === undefined || e.buildAnim >= 1) { if (r) s.roles[r] = (s.roles[r] || 0) + 1; }
            else if (r) s.building[r] = e;
            if (r === 'hq') s.hq = e;
            if (e.def.cat === 'defense' && r !== 'wall') {
              s.defences++;
              const w = e.def.weapon && MC.WEAPONS[e.def.weapon];
              if (w && w.air) s.aa++;
            }
          } else {
            s.units++;
            if (e.def.deploysTo) s.mcv = e;
            else if (e.def.harvester) s.harvesters++;
            else if (e.def.weapon || e.def.weapon2) {
              if (e.def.champion) s.champion = true;
              s.army++;
              if (e.order && e.order.type === 'idle' && !e.moving) { s.idle++; if (s.idleSpots.length < 6) s.idleSpots.push(e); }
              const w = MC.WEAPONS[e.def.weapon];
              if (w && w.air && e.def.cat !== 'air') s.aa++;
            }
          }
        } else if (e.owner >= 0 && MC.isEnemy(game, playerId, e.owner) && MC.canSee(game, playerId, e)) {
          s.foes++;
          if (e.kind === 'building' && !s.foeBuilding) s.foeBuilding = e;
          if (e.kind === 'unit' && e.def.move === 'air' && !s.foeAir) s.foeAir = e;
        }
      }
      return s;
    }

    // Where the ore is, nearest to our base: the place a refinery belongs.
    function oreNear(hq) {
      if (!hq || !game._oreTiles || !game._oreTiles.length) return null;
      if (oreFor === hq.id && oreSpot !== undefined) return oreSpot;
      const w = game.map.width;
      let best = -1, bd = Infinity;
      for (const i of game._oreTiles) {
        const x = i % w, y = (i / w) | 0, d = Math.hypot(x - hq.x, y - hq.y);
        if (d < bd) { bd = d; best = i; }
      }
      oreFor = hq.id;
      if (best < 0) return (oreSpot = null);
      const bx = best % w, by = (best / w) | 0;
      let sx = 0, sy = 0, n = 0;
      for (const i of game._oreTiles) {
        const x = i % w, y = (i / w) | 0;
        if (Math.hypot(x - bx, y - by) <= 5) { sx += x; sy += y; n++; }
      }
      return (oreSpot = { x: sx / n + 0.5, y: sy / n + 0.5 });
    }

    const queued = (cat, type) => (me.queues[cat] || []).find((i) => i.type === type);

    // A "build this" piece of advice, whatever stage that building is at: not started, under way or ready to place.
    function buildAdvice(key, role, extra, going) {
      const type = typeof role === 'string' ? typeFor(role) : role;
      if (!type || !MC.DEFS[type]) return null;
      if (going) {
        return { id: 'c-' + key, tone: 'info', icon: 'building', title: 'Constructing ' + MC.DEFS[type].name, body: (BUILD[key] || {}).wait || '', progress: Math.max(0.02, Math.min(1, going.buildAnim || 0)) };
      }
      const d = MC.DEFS[type], info = BUILD[key] || {};
      const q = queued(d.cat, type);
      const cost = MC.costFor(me.nation, type);
      const a = Object.assign({ id: 'b-' + key, tone: 'go', icon: 'building', title: info.title || 'Build ' + d.name, target: { type } }, extra);
      if (q && q.ready) {
        a.id = 'p-' + key; a.title = 'Place your ' + d.name; a.icon = 'target'; a.tone = 'ready';
        a.body = 'It is ready. Click the glowing ' + d.name + ' icon, then click open ground near your base. Green means the spot is clear.';
        a.action = null; a.placeType = type;
      } else if (q) {
        a.id = 'w-' + key; a.tone = 'info';
        a.title = d.name + ' under construction';
        a.body = info.wait || d.desc || '';
        a.progress = q.onHold ? 0 : q.progress || 0;
        a.hold = !!q.onHold;
        if (q.onHold) a.body = 'Construction is on hold. Click the icon to resume.';
        a.target = null;
      } else if (me.credits < cost) {
        a.tone = 'info';
        a.title = info.title || a.title;
        a.body = 'You need $' + cost.toLocaleString('en-US') + ' and have $' + Math.floor(me.credits).toLocaleString('en-US') + '. Harvesters bring it in as they work.';
        a.target = { type };
      } else {
        a.body = info.why || d.desc || '';
        a.cost = cost;
      }
      return a;
    }

    function pickUnit(cat, cheapest) {
      const list = (MC.available(game, playerId)[cat] || []).filter((t) => {
        const d = MC.DEFS[t];
        return d.kind === 'unit' && !d.champion && !d.harvester && !d.deploysTo && (d.weapon || d.weapon2);
      });
      list.sort((a, b) => MC.costFor(me.nation, a) - MC.costFor(me.nation, b));
      return list.length ? (cheapest ? list[0] : list[Math.min(list.length - 1, 1)]) : null;
    }

    function pickDefence() {
      const list = (MC.available(game, playerId).defense || []).filter((t) => { const d = MC.DEFS[t]; return d.role !== 'wall' && d.weapon; });
      list.sort((a, b) => MC.costFor(me.nation, a) - MC.costFor(me.nation, b));
      return list[0] || null;
    }

    function note(ev) {
      if (!ev) return;
      if (ev.type === 'underAttack' && ev.player === playerId) lastAttack = game.time;
    }
    function dismiss(id) { snooze.set(id, Date.now() + 120000); }
    const quiet = (id) => (snooze.get(id) || 0) > Date.now();

    function track(s) {
      const has = (r) => !!s.roles[r];
      const done = {
        power: has('power'), refinery: has('refinery'), barracks: has('barracks'), factory: has('factory'),
        defence: s.defences > 0, radar: has('radar') || !!me.radar, army: s.army >= 8,
      };
      return { done, row: ORDER.map((o) => ({ id: o.id, label: o.label, done: done[o.id] })) };
    }

    // The one thing to say right now, or null when everything is in hand.
    function compute(opts) {
      const s = scan();
      const t = track(s);
      const has = (r) => !!s.roles[r];
      const finish = (a) => {
        if (!a) return null;
        a.track = t.row;
        a.step = t.row.findIndex((c) => !c.done);
        return a;
      };
      const credits = me.credits;

      // Emergencies first.
      if (game.time - lastAttack < 9 && has('hq')) {
        return finish({ id: 'attacked', tone: 'warn', icon: 'target', title: 'Your base is under attack',
          body: 'Press Space to jump to the fight. Pull your army back, or build a defence near the damage.', action: 'alert' });
      }
      if (!has('hq')) {
        if (s.mcv) return finish({ id: 'deploy', tone: 'go', icon: 'building', title: 'Deploy your command vehicle',
          body: 'Click the vehicle, then press D. It unfolds into your headquarters, and everything else is built from there.',
          action: 'mcv', focus: { x: s.mcv.x, y: s.mcv.y, label: 'Command vehicle' }, placeType: null });
        return null;
      }
      // The map shows ore and enemies by now.
      if (me.lowPower && has('power')) {
        const a = buildAdvice('power', 'power', { id: 'power-low', tone: 'warn', title: 'Power is low' });
        if (a && a.tone !== 'info') { a.body = 'Building has slowed and radar and defences may be off. Build another power plant to turn the bar green again.'; }
        return finish(a);
      }
      if (!has('power')) return finish(buildAdvice('power', 'power', undefined, s.building.power));
      if (!has('refinery')) {
        const a = buildAdvice('refinery', 'refinery', undefined, s.building.refinery);
        if (a && a.tone !== 'info') { const spot = oreNear(s.hq); if (spot) { a.focus = { x: spot.x, y: spot.y, label: 'Ore field' }; if (a.id === 'b-refinery') a.body += ' Build it close to the ore.'; } }
        return finish(a);
      }
      if (!has('barracks')) return finish(buildAdvice('barracks', 'barracks', undefined, s.building.barracks));
      const troops = pickUnit('infantry', true);
      const inQ = (me.queues.infantry || []).length;
      if (s.army < 3 && inQ === 0 && troops && !quiet('train')) {
        const cost = MC.costFor(me.nation, troops);
        return finish({ id: 'train', tone: credits >= cost ? 'go' : 'info', icon: 'infantry', title: 'Train some soldiers',
          body: credits >= cost
            ? 'Open the TROOPS tab and click ' + MC.DEFS[troops].name + '. Hold Shift while clicking to queue five at once.'
            : 'Soldiers cost $' + cost + '. Your harvester is working on it.', target: { type: troops }, cost });
      }
      if (!has('factory')) return finish(buildAdvice('factory', 'factory', undefined, s.building.factory));
      if (s.harvesters < 2 && has('factory') && !quiet('harvest')) {
        const ht = (MC.available(game, playerId).vehicle || []).find((id) => MC.DEFS[id].harvester);
        if (ht && !queued('vehicle', ht)) return finish({ id: 'harvest', tone: 'go', icon: 'vehicle', title: 'Add a second harvester',
          body: 'Two harvesters roughly double your income. Open the ARMOUR tab and build one more. It finds the ore on its own.', target: { type: ht }, cost: MC.costFor(me.nation, ht) });
      }
      const pd = pickDefence();
      if (s.defences === 0 && pd && !quiet('b-defence')) {
        const a = buildAdvice('defence', pd);
        if (a && a.tone !== 'info') a.tone = 'go';
        return finish(a);
      }
      if (!has('radar') && !me.radar) return finish(buildAdvice('radar', 'radar', undefined, s.building.radar));

      // The base is standing: now the war.
      if (s.foeAir && !s.aa && !quiet('aa')) {
        return finish({ id: 'aa', tone: 'warn', icon: 'air', title: 'Enemy aircraft spotted',
          body: 'Ground guns cannot hit planes. Build anti-air from the DEFENCE tab, or train units that fire upward.',
          focus: { x: s.foeAir.x, y: s.foeAir.y, label: 'Aircraft' } });
      }
      for (const id in (me.supers || {})) {
        const st = me.supers[id];
        if (st && st.ready && !quiet('super-' + id)) return finish({ id: 'super-' + id, tone: 'ready', icon: 'target', title: MC.SUPERS[id].name + ' is ready',
          body: 'Click its button at the top left, then click a target. Aim at their base or their army.', action: null });
      }
      if (credits > 2500 && !quiet('spend')) {
        const idleProd = ['infantry', 'vehicle'].filter((c) => !(me.queues[c] || []).length && (MC.available(game, playerId)[c] || []).length);
        if (idleProd.length) return finish({ id: 'spend', tone: 'info', icon: 'vehicle', title: 'Money is piling up',
          body: 'You have $' + Math.floor(credits).toLocaleString('en-US') + ' unspent. Queue more ' + (idleProd[0] === 'infantry' ? 'troops' : 'vehicles') + ', or build a second production building.',
          target: { cat: idleProd[0] } });
      }
      if (s.army < 8 && !quiet('army')) {
        const tank = pickUnit('vehicle', false);
        if (tank) return finish({ id: 'army', tone: 'go', icon: 'vehicle', title: 'Build an army',
          body: 'You have ' + s.army + ' fighting unit' + (s.army === 1 ? '' : 's') + '. Aim for eight or more before you attack. Mix troops and armour.', target: { type: tank }, cost: MC.costFor(me.nation, tank) });
      }
      if (s.army >= 8 && !quiet('attack')) {
        if (s.foeBuilding) return finish({ id: 'attack', tone: 'go', icon: 'target', title: 'Attack!',
          body: 'Drag a box around your army, then right-click an enemy building. Press A first to attack-move so they fight on the way.',
          action: 'foe', focus: { x: s.foeBuilding.x, y: s.foeBuilding.y, label: 'Enemy' } });
        return finish({ id: 'scout', tone: 'go', icon: 'radar', title: 'Find the enemy',
          body: 'You are strong enough to strike. Enemy bases sit in the other corners of the map. Send your army, or one fast unit to scout.', action: null });
      }
      if (s.idle >= 5 && s.army >= 8 && !quiet('idle')) {
        return finish({ id: 'idle', tone: 'info', icon: 'infantry', title: s.idle + ' units are standing idle',
          body: 'Press T twice to select every unit of a type, then right-click to send them. Idle armies win nothing.', action: null });
      }
      if (has('barracks') && !s.champion && !me.champion && !quiet('champ')) {
        const ch = (MC.available(game, playerId).infantry || []).find((id) => MC.DEFS[id].champion);
        if (ch) return finish({ id: 'champ', tone: 'info', icon: 'infantry', title: 'Train your champion',
          body: 'Each nation has one champion with special abilities (Q and W). Fall in battle and it returns after a short wait.', target: { type: ch }, cost: MC.costFor(me.nation, ch) });
      }
      return null;
    }

    // Cheap to call every frame: recomputes about three times a second.
    function advise(opts) {
      const now = performance.now();
      if (!cache || now - cacheAt > 330) {
        cacheAt = now;
        let a = null;
        try { a = compute(opts || {}); } catch (e) { a = null; }
        if (a && quiet(a.id)) a = null;
        cache = a;
        if (a) { a.fresh = !seen.has(a.id); seen.add(a.id); }
      }
      return cache;
    }

    return { advise, note, dismiss, order: ORDER };
  }

  MC.Coach = { create, BUILD };
})();
