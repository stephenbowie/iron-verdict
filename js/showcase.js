// Iron Verdict — the live battle behind the title menu. It runs its own game object with the normal
// sim and renderer, so nothing it does can reach a real match.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const ROSTER = [
    { nation: 'skarn', color: '#2f8fff', dir: -1,
      units: ['c_vane', 'u_ridgeback', 'u_ridgeback', 'm_tank', 'm_tank', 'm_tank', 'm_tank', 'm_prismtank', 'm_prismtank', 'm_ifv', 'm_mortar',
        'm_infantry', 'm_infantry', 'm_infantry', 'm_infantry', 'm_infantry', 'm_infantry', 'u_petrel', 'u_petrel'],
      towers: ['m_prism', 'm_turret', 'm_turret'], base: ['m_factory', 'm_power'] },
    { nation: 'varkos', color: '#e8352e', dir: 1,
      units: ['c_korr', 'u_ram', 'e_apoc', 'e_apoc', 'e_tank', 'e_tank', 'e_tank', 'e_tank', 'e_teslatank', 'e_teslatank', 'e_v3',
        'e_infantry', 'e_infantry', 'e_infantry', 'e_infantry', 'e_flak', 'e_flak', 'e_flak', 'e_zeppelin'],
      towers: ['e_tesla', 'e_turret', 'e_turret'], base: ['e_factory', 'e_power'] },
  ];
  const MID = { x: 32, y: 33 }, FPS = 30;
  let renderer = null, game = null, view = null, host = null;
  let raf = 0, last = 0, acc = 0, orderIn = 0, age = 0, clockT = 0, cost = 0, frames = 0, quality = 1, frozen = false;

  const available = () => !!(renderer && renderer.menuMode && MC.stage);

  function free(g, tx, ty, w, h) {
    if (tx < 1 || ty < 1 || tx + w >= g.map.width - 1 || ty + h >= g.map.height - 1) return false;
    for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) {
      const i = y * g.map.width + x, t = g.map.terrain[i];
      if (g._occ[i] || g.map.ore[i] > 0 || (t !== MC.TERRAIN.GRASS && t !== MC.TERRAIN.SAND && t !== MC.TERRAIN.ROAD)) return false;
    }
    return true;
  }
  function put(pid, type, x, y) {
    const d = MC.DEFS[type];
    const at = d.move === 'air' ? { x, y } : MC.stage.nearestFree(game, 0, x, y, 7);
    return at && MC.stage.unit(game, type, pid, at.x, at.y);
  }
  function build(pid, type, x, y) {
    const [w, h] = MC.DEFS[type].size;
    for (let r = 0; r < 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const tx = (x | 0) + dx, ty = (y | 0) + dy;
      if (free(game, tx, ty, w, h)) return MC.stage.building(game, type, pid, tx, ty, true);
    }
    return null;
  }
  function send(pid, ids) {
    const s = ROSTER[pid];
    if (ids.length) MC.cmd(game, pid, { type: 'attackMove', ids, x: MID.x - s.dir * 3 + (Math.random() - 0.5) * 4, y: MID.y + (Math.random() - 0.5) * 5 });
  }

  function newBattle() {
    const map = MC.createMap({ width: 64, height: 64, players: 2, seed: 23, theme: 'meadow' });
    game = MC.createGame({
      map, options: { superweapons: false, crates: false, shroud: false },
      players: ROSTER.map((s, i) => ({ nation: s.nation, color: s.color, team: i, isAI: true, credits: 0 })),
    });
    ROSTER.forEach((s, pid) => {
      s.towers.forEach((t, i) => build(pid, t, MID.x + s.dir * (10 - (i ? 0 : 2)), MID.y + (i - 1) * 4));
      s.base.forEach((t, i) => build(pid, t, MID.x + s.dir * 13 - 1, MID.y - 5 + i * 8));
      const ids = [];
      s.units.forEach((type, i) => {
        const u = put(pid, type, MID.x + s.dir * (3.5 + (i % 4) * 1.3 + Math.random()), MID.y - 5 + (i * 7 % 11) + Math.random());
        if (u) { u.facing = u.turretFacing = s.dir > 0 ? Math.PI : 0; ids.push(u.id); }
      });
      send(pid, ids);
    });
    age = 0; orderIn = 2;
    for (let i = 0; i < 45; i++) advance();
  }

  // Keeps both lines supplied so the fight never runs out.
  function reinforce() {
    ROSTER.forEach((s, pid) => {
      const own = [];
      for (const e of game.entities.values()) if (!e.dead && e.owner === pid && e.kind === 'unit') own.push(e);
      for (let k = 0; k < 3 && own.length + k < s.units.length + 2; k++) {
        const type = s.units[(Math.random() * s.units.length) | 0];
        if (MC.DEFS[type].champion && own.some((e) => e.type === type)) continue;
        const u = put(pid, type, MID.x + s.dir * (12 + Math.random() * 2), MID.y + (Math.random() - 0.5) * 10);
        if (u) own.push(u);
      }
      send(pid, own.filter((e) => !e.moving && !(e.order && e.order.type === 'attack')).map((e) => e.id));
    });
  }

  function advance() {
    MC.step(game);
    game.events.length = 0; // nobody listens: the menu battle is silent
    age += MC.DT;
    orderIn -= MC.DT;
    if (orderIn <= 0) { orderIn = 2; reinforce(); }
    if (age > 180 || game.over) newBattle();
  }

  function aim() {
    const cam = renderer.camera, w = window.innerWidth, h = window.innerHeight;
    cam.zoom = Math.max(0.6, Math.min(1.5, w / 1366 * 1.08));
    const tile = 56 * cam.zoom;
    cam.x = MID.x - w * 0.15 / tile + Math.sin(clockT * 0.07) * 2.6;
    cam.y = MID.y + Math.cos(clockT * 0.05) * 1.6 + Math.min(1, h / 900) * 0.3;
  }

  const covered = () => document.hidden || !!document.querySelector('.setup, .net-lobby.full, .help-shade, .loading');

  function draw() {
    aim();
    MC.Smooth.apply(game, acc / MC.DT);
    try { renderer.draw(game, view); } finally { MC.Smooth.restore(); }
  }
  function frame(now) {
    if (!host) return;
    if (!host.isConnected) return stop();
    raf = requestAnimationFrame(frame);
    const gap = now - last;
    if (gap < 1000 / FPS - 3) return;
    last = now;
    if (covered() || frozen) return;
    const dt = Math.min(0.1, gap / 1000);
    const from = performance.now();
    clockT += dt;
    acc += dt * 0.8;
    for (let n = 0; acc >= MC.DT && n < 3; n++) { MC.Smooth.snap(game); advance(); acc -= MC.DT; }
    if (acc > MC.DT) acc = 0;
    draw();
    // A slow machine gets lower resolution, and failing that a still picture.
    if (++frames > 6) {
      cost += (Math.max(performance.now() - from, gap - 1000 / FPS) - cost) * 0.1;
      if (frames > 45 && cost > 30 && quality > 0) { quality = 0; renderer.menuMode(0); frames = 7; cost = 0; }
      else if (frames > 45 && cost > 60) frozen = true;
    }
  }

  // Starts the battle for the menu element given. False if this machine cannot show it.
  function start(menu) {
    stop();
    if (!available()) return false;
    try {
      host = menu;
      renderer.menuMode(quality);
      if (!game) newBattle();
      view = { selected: new Set(), markers: [], time: 0, hoverId: null, dragRect: null, placing: null, targeting: null };
      document.body.classList.add('showcase');
      frames = 0; cost = 0; frozen = false; acc = 0; last = performance.now();
      draw();
      const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      frozen = !!still;
      raf = requestAnimationFrame(frame);
      window.addEventListener('resize', resized);
      return true;
    } catch (e) {
      console.warn('title battle', e);
      stop();
      return false;
    }
  }
  function resized() { if (host && frozen) setTimeout(() => { if (host) draw(); }, 50); }

  function stop() {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resized);
    if (!host) return;
    host = null;
    document.body.classList.remove('showcase');
    renderer.menuMode(null);
  }

  MC.Showcase = { init: (r) => { renderer = r; }, start, stop, get running() { return !!host; }, get still() { return frozen; } };
})();
