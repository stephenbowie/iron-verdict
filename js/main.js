// Boot and main loop.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const canvas = document.getElementById('game');
  const renderer = MC.Renderer.create(canvas);
  let session = null;

  // Anonymous usage counter: sends only the word visit, solo or online. No ID, no IP, nothing stored about the player.
  function ping(kind) {
    const c = MC.CONFIG || {};
    if (!c.supabaseUrl || !c.supabaseKey) return;
    try {
      fetch(c.supabaseUrl + '/rest/v1/rpc/log_play', {
        method: 'POST', keepalive: true,
        headers: { apikey: c.supabaseKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_kind: kind }),
      }).catch(() => {});
    } catch (e) { /* counting must never break the game */ }
  }
  try { if (!sessionStorage.getItem('mc-visit')) { sessionStorage.setItem('mc-visit', '1'); ping('visit'); } } catch (e) { ping('visit'); }
  const sizes = { small: 64, medium: 96, large: 128 };

  function end() {
    if (!session) return;
    session.ui.destroy();
    session = MC.session = null;
  }

  // cfg.players lists every army; net is set for online matches.
  function startMatch(cfg, net) {
    end();
    if (MC.Showcase) MC.Showcase.stop();
    const size = sizes[cfg.mapSize] || 96;
    const localId = net ? net.localId : 0;
    const players = cfg.players.map((p, i) => Object.assign({}, p, {
      name: i === localId ? 'You' : p.name || 'CPU ' + i,
      credits: cfg.credits,
    }));
    const map = MC.createMap({ width: size, height: size, players: players.length, seed: cfg.seed, theme: cfg.theme });
    const game = MC.createGame({ map, players, options: { superweapons: cfg.superweapons, crates: cfg.crates, shroud: true } });
    game.net = net || null;
    if (!net) ping('solo'); else if (localId === 0) ping('online');
    const ais = game.players.filter((p) => p.isAI).map((p) => MC.AI.create(game, p.id, p.difficulty));
    const ui = MC.UI.create(game, renderer, localId);
    session = MC.session = { game, ais, ui, net, localId, acc: 0, stalled: 0 };
    // Online matches begin at once; the briefing card just fades away over the first moments.
    if (net) MC.UI.loading(players[localId].nation, players[localId].color, players.filter((p, i) => i !== localId && p.team !== players[localId].team).map((p) => p.nation)).done(900);
  }

  // Skirmish against the computer, from the menu.
  function start(cfg) {
    MC.Net.close();
    const free = MC.PLAYER_COLORS.filter((c) => c !== cfg.color);
    const players = [{ faction: cfg.faction, nation: cfg.nation, color: cfg.color, team: 0, isAI: false }]
      .concat(cfg.opponents.map((o, i) => ({ faction: o.faction, nation: o.nation, color: free[i], team: i + 1, isAI: true, difficulty: o.difficulty })));
    startMatch(Object.assign({}, cfg, { players, seed: cfg.seed || (Date.now() % 100000) }), null);
  }

  // Online: step while the friend's orders are available, up to max turns.
  function pump(max) {
    const { game, ais, ui } = session;
    let n = 0;
    while (n < max && !ui.paused && !game.over) {
      MC.Smooth.snap(game);
      if (!MC.Net.step(game, ais)) break;
      n++;
    }
    return n;
  }
  MC.pumpMatch = () => { if (session && session.net) pump(30); };
  MC.startMatch = startMatch;
  MC.leaveMatch = () => { MC.Net.close(); end(); };
  // Online: hand a departed player's army to the computer (same turn on every machine).
  MC.takeOver = (pid) => {
    if (!session || session.game.players[pid].isAI) return;
    session.game.players[pid].isAI = true;
    session.ais.push(MC.AI.create(session.game, pid, 'normal'));
  };
  // The host vanished: carry on alone against the computer.
  MC.goSolo = () => {
    if (!session || !session.net) return;
    for (const p of session.game.players) if (p.id !== session.localId) MC.takeOver(p.id);
    session.game.net = session.net = null;
  };

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (session) {
      const { game, ais, ui, net } = session;
      if (!ui.paused && !game.over) {
        // online games always run at normal speed, so both sides stay together
        session.acc += dt * MC.PACE * (net ? 1 : ui.speed);
        if (net) {
          const due = Math.floor(session.acc / MC.DT);
          const done = pump(Math.min(8, due));
          session.acc = Math.min(session.acc - done * MC.DT, MC.DT * 4);
          session.stalled = done || !due ? 0 : session.stalled + dt;
          if (!net.broken) MC.Net.status(session.stalled > 1.5 ? 'Waiting for the other players…' : '');
        } else {
          let n = 0;
          while (session.acc >= MC.DT && n++ < 8) {
            MC.Smooth.snap(game);
            MC.step(game);
            for (const ai of ais) ai.update(MC.DT);
            session.acc -= MC.DT;
          }
          if (n >= 8) session.acc = 0;
        }
      }
      ui.update(dt);
      // draw between the last two steps so motion is fluid at any frame rate
      MC.Smooth.apply(game, session.acc / MC.DT);
      try { renderer.draw(game, ui.view); } finally { MC.Smooth.restore(); }
    }
    requestAnimationFrame(frame);
  }

  function joinFromLink() {
    const m = /^#join=([\w-]+)$/.exec(location.hash);
    if (m) { MC.leaveMatch(); MC.UI.showMenu(); MC.Net.join(m[1]); }
  }
  window.addEventListener('hashchange', joinFromLink);
  window.addEventListener('resize', () => renderer.resize());
  renderer.resize();
  if (MC.Showcase) MC.Showcase.init(renderer);
  MC.UI.showMenu(start);
  joinFromLink();
  requestAnimationFrame(frame);
})();
