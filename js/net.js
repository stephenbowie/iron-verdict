// Online play for up to 8: invite link, peer-to-peer (PeerJS / WebRTC), deterministic lockstep.
// Every browser runs the same simulation; only player orders cross the wire. The host is the hub:
// guests send it their orders, and it sends everyone one combined bundle per turn.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const LIB = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const CHECK_EVERY = 90, MAX_PLAYERS = 8;
  let peer = null, lobby = null, match = null;
  let guests = [];       // host: [{conn, nation, rtt, pid, gone}] in join order
  let upstream = null;   // guest: connection to the host
  let beat = null;
  const SILENCE = 15000;

  function loadLib() {
    if (globalThis.Peer) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = LIB;
      s.onload = resolve;
      s.onerror = () => { s.remove(); reject(new Error('Could not load the connection library. Check your internet.')); };
      document.head.appendChild(s);
    });
  }

  /* ---------- lobby UI ---------- */
  function node(tag, parent, text, cls) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  let stage = null;      // artwork beside the lobby
  function openLobby(title, nation) {
    closeLobby();
    stage = MC.Scenery.screen(nation);
    lobby = stage.root;
    const box = stage.box;
    box.classList.add('lobby-box');
    node('p', box, 'Online battle', 'kicker');
    node('h2', box, title);
    const body = node('div', box, undefined, 'net-body');
    const status = node('p', box, '', 'net-status');
    status.setAttribute('role', 'status');
    node('button', box, 'Cancel', 'soft-btn').onclick = () => {
      close();
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    };
    const say = (t) => {
      status.textContent = t;
      status.className = 'net-status' + (/problem|could not|not found|closed|full|already started|without you|blocking/i.test(t) ? ' error' : /…$|^Still connecting/.test(t) ? ' busy' : '');
    };
    return { body, say };
  }
  function closeLobby() { if (lobby) lobby.remove(); lobby = stage = null; }
  function choice(parent, label, options, value) {
    const row = node('label', parent, undefined, 'net-row');
    node('span', row, label);
    const s = node('select', row);
    for (const [v, text] of options) node('option', s, text).value = v;
    s.value = value;
    return s;
  }
  const nationOptions = () => Object.values(MC.NATIONS).map((n) => [n.id, n.name + ' (' + MC.FACTIONS[n.faction].name + ')']);
  // Perk, special unit and champion of the chosen nation, kept in step with the select.
  function nationNote(parent, select) {
    const note = node('p', parent, '', 'net-nation');
    const show = () => {
      const n = MC.NATIONS[select.value];
      note.textContent = n.perk + '. ' + MC.DEFS[n.unit].name + ' and champion ' + MC.DEFS[n.champion].name + '.';
      if (stage) stage.set(select.value);
    };
    select.addEventListener('change', show);
    show();
  }

  function close() {
    match = null;
    clearInterval(beat);
    if (MC.Online) MC.Online.unpublish();
    const open = guests.map((g) => g.conn).concat(upstream || []);
    guests = [];
    upstream = null;
    for (const c of open) c.close();
    if (peer) { peer.destroy(); peer = null; }
    closeLobby();
  }

  const send = (c, m) => { if (c && c.open) c.send(m); };
  const broadcast = (m) => { for (const g of guests) if (!g.gone) send(g.conn, m); };

  // Calls onMessage for game messages and onLost once; isCurrent filters out stale connections.
  function listen(c, isCurrent, onMessage, onPong, onLost) {
    c.on('data', (m) => {
      if (!isCurrent() || !m) return;
      c.lastSeen = performance.now();
      if (m.type === 'beat') return;
      if (m.type === 'bye') { lost(); return; }
      if (m.type === 'ping') send(c, { type: 'pong', at: m.at });
      else if (m.type === 'pong') onPong(performance.now() - m.at);
      else onMessage(m);
    });
    let done = false;
    const lost = () => { if (done || !isCurrent()) return; done = true; onLost(); };
    c.on('close', lost);
    c.on('error', lost);
  }

  /* ---------- host ---------- */
  async function host(options) {
    close();
    const ui = openLobby('Play with friends', 'skarn');
    const linkRow = node('div', ui.body, undefined, 'net-link');
    const link = node('input', linkRow);
    link.readOnly = true;
    link.value = 'Creating invite link…';
    const copy = node('button', linkRow, 'Copy', 'soft-btn small');
    copy.onclick = () => {
      link.select();
      if (navigator.clipboard) navigator.clipboard.writeText(link.value).catch(() => document.execCommand('copy'));
      else document.execCommand('copy');
      copy.textContent = 'Copied';
    };
    if (location.protocol === 'file:') node('p', ui.body, 'You opened the game from a file, so this link only works on this computer. Put the game on a web host to invite friends.', 'net-warn');
    const roster = node('p', ui.body, '', 'net-status');

    // Listing a game publicly needs an account.
    const visibility = MC.Online && MC.Online.name
      ? choice(ui.body, 'Who can join', [['private', 'People with my link'], ['public', 'Public lobby']], options && options.visibility === 'public' ? 'public' : 'private')
      : null;
    const nation = choice(ui.body, 'Your nation', nationOptions(), 'skarn');
    nationNote(ui.body, nation);
    const mode = choice(ui.body, 'Mode', [['ffa', 'Free for all'], ['teams', 'Two teams'], ['coop', 'Everyone vs CPU']], 'ffa');
    const cpus = choice(ui.body, 'CPU armies', [0, 1, 2, 3, 4, 5, 6].map((n) => [n, String(n)]), 0);
    const difficulty = choice(ui.body, 'CPU skill', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], 'normal');
    const size = choice(ui.body, 'Map size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], 'medium');
    const theme = choice(ui.body, 'Theatre', [['meadow', 'Lowlands'], ['snow', 'Frozen'], ['desert', 'Desert'], ['islands', 'Islands']], 'meadow');
    const credits = choice(ui.body, 'War funds', [5000, 10000, 20000, 50000].map((n) => [n, n.toLocaleString()]), 10000);
    const supers = choice(ui.body, 'Superweapons', [['1', 'On'], ['', 'Off']], '1');
    const crates = choice(ui.body, 'Supply drops', [['1', 'On'], ['', 'Off']], '1');
    const start = node('button', ui.body, 'Start battle', 'big-btn');
    start.disabled = true;

    const ready = () => guests.filter((g) => g.nation);
    function refresh() {
      const list = ready();
      start.disabled = !list.length;
      roster.textContent = 'Players ' + (1 + list.length) + ' of ' + MAX_PLAYERS +
        list.map((g, i) => ' · ' + (g.name || 'P' + (i + 2)) + ' ' + MC.NATIONS[g.nation].name).join('');
      advertise();
    }
    function advertise() {
      if (!visibility || !peer || !peer.open) return;
      if (visibility.value === 'public') MC.Online.publish({ peer_id: peer.id, mode: mode.value, theme: theme.value, players: 1 + ready().length });
      else MC.Online.unpublish();
    }
    for (const s of [visibility, mode, theme]) if (s) s.addEventListener('change', advertise);
    refresh();

    try { await loadLib(); } catch (e) { ui.say(e.message); return; }
    if (!lobby) return;
    const id = 'iv-' + Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
    peer = new globalThis.Peer(id);
    peer.on('open', () => {
      link.value = location.href.split('#')[0] + '#join=' + id;
      ui.say('Send this one link to all your friends. Start when everyone is listed.');
      advertise();
    });
    peer.on('error', (e) => ui.say('Connection problem: ' + e.type));
    peer.on('connection', (c) => {
      const g = { conn: c, nation: null, rtt: 150, pid: -1, gone: false };
      c.on('open', () => {
        if (match || guests.length >= MAX_PLAYERS - 1) {
          send(c, { type: 'refused', why: match ? 'That match has already started.' : 'The lobby is full.' });
          setTimeout(() => c.close(), 500);
          return;
        }
        guests.push(g);
        send(c, { type: 'ping', at: performance.now() });
      });
      listen(c, () => guests.includes(g), (m) => {
        if (match) return onGuestMessage(g, m);
        if (m.type === 'join' && MC.NATIONS[m.nation]) {
          g.nation = m.nation;
          g.name = typeof m.name === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(m.name) ? m.name : null;
          send(c, { type: 'ping', at: performance.now() });
          refresh();
        }
      }, (rtt) => { g.rtt = rtt; }, () => {
        if (match) return guestLeft(g);
        guests = guests.filter((x) => x !== g);
        refresh();
      });
    });

    start.onclick = () => {
      // Anyone still choosing a nation is left out.
      for (const g of guests.filter((x) => !x.nation)) { send(g.conn, { type: 'refused', why: 'The match started without you.' }); }
      guests = ready();
      if (!guests.length) return;
      const humans = 1 + guests.length;
      const coop = mode.value === 'coop', teams = mode.value === 'teams';
      let count = Math.min(Number(cpus.value), MAX_PLAYERS - humans);
      if (coop && !count && humans < MAX_PLAYERS) count = 1;
      const ids = Object.keys(MC.NATIONS);
      const nations = [nation.value].concat(guests.map((g) => g.nation));
      for (let i = 0; i < count; i++) nations.push(ids[Math.floor(Math.random() * ids.length)]);
      const players = nations.map((n, i) => ({
        nation: n, faction: MC.NATIONS[n].faction, color: MC.PLAYER_COLORS[i],
        isAI: i >= humans, difficulty: difficulty.value,
        team: coop ? (i < humans ? 0 : 1) : teams ? i % 2 : i,
        name: i >= humans ? 'CPU ' + (i - humans + 1) : (i === 0 ? MC.Online && MC.Online.name : guests[i - 1].name) || 'Player ' + (i + 1),
      }));
      // Crowded matches need room to fit every base.
      const mapSize = players.length > 6 ? 'large' : players.length > 4 && size.value === 'small' ? 'medium' : size.value;
      // Orders travel guest -> host -> everyone, so the delay covers a full round trip.
      const worst = Math.max(...guests.map((g) => g.rtt));
      const cfg = {
        players, humans, mapSize, mode: mode.value, matchId: crypto.randomUUID(), theme: theme.value, credits: Number(credits.value),
        superweapons: !!supers.value, crates: !!crates.value, seed: 1 + Math.floor(Math.random() * 99999),
        delay: Math.max(5, Math.min(20, Math.ceil((worst + 100) / (MC.DT * 1000 / MC.PACE)))),
      };
      guests.forEach((g, i) => { g.pid = i + 1; send(g.conn, { type: 'start', cfg, you: g.pid }); });
      begin(cfg, 0);
    };
  }

  /* ---------- guest ---------- */
  async function join(id) {
    close();
    const ui = openLobby('Join your friend', 'varkos');
    const nation = choice(ui.body, 'Your nation', nationOptions(), 'varkos');
    nationNote(ui.body, nation);
    const go = node('button', ui.body, 'Join battle', 'big-btn');
    go.disabled = true;
    ui.say('Connecting…');
    try { await loadLib(); } catch (e) { ui.say(e.message); return; }
    if (!lobby) return;
    peer = new globalThis.Peer();
    peer.on('error', (e) => ui.say(e.type === 'peer-unavailable' ? 'Invite not found. Ask your friend to keep the lobby open and send a new link.' : 'Connection problem: ' + e.type));
    peer.on('open', () => {
      const c = peer.connect(id, { reliable: true, serialization: 'json' });
      upstream = c;
      let refused = '';
      c.on('open', () => { go.disabled = false; ui.say('Connected. Pick your nation and join.'); });
      listen(c, () => upstream === c, (m) => {
        if (match) return onHostMessage(m);
        if (m.type === 'start') begin(m.cfg, m.you);
        else if (m.type === 'refused') { refused = m.why; go.disabled = true; ui.say(refused); }
      }, () => {}, () => { if (match) hostLeft(); else ui.say(refused || 'The host closed the lobby.'); });
    });
    setTimeout(() => {
      if (lobby && upstream && !upstream.open) ui.say('Still connecting. A VPN or your network may be blocking a direct link. Try another network, such as a phone hotspot.');
    }, 15000);
    go.onclick = () => {
      if (MC.Audio) MC.Audio.init();
      send(upstream, { type: 'join', nation: nation.value, name: MC.Online && MC.Online.name });
      go.disabled = nation.disabled = true;
      ui.say('You are in. Waiting for the host to start…');
    };
  }

  /* ---------- lockstep ---------- */
  function begin(cfg, localId) {
    closeLobby();
    const m = {
      localId, humans: cfg.humans, delay: cfg.delay, turn: 0, applying: false, pending: [], broken: false,
      bundles: new Map(),  // turn -> {cmds: [[pid, orders]], drop: [pid]}
      inbox: new Map(),    // host: turn -> Map(pid -> orders)
      nextBundle: cfg.delay, gone: new Set(), drops: [], myHash: new Map(), theirHash: new Map(),
      queue(c) { this.pending.push(c); },
    };
    for (let t = 0; t < cfg.delay; t++) m.bundles.set(t, { cmds: [], drop: [] });
    match = m;
    startBeat();
    MC.startMatch(cfg, m);
    if (MC.Online) { MC.Online.unpublish(); MC.Online.matchStarted(cfg, localId); }
  }

  // A closed tab or lost connection is often not reported, so both ends check for silence.
  function startBeat() {
    clearInterval(beat);
    let last = performance.now();
    for (const g of guests) g.conn.lastSeen = last;
    if (upstream) upstream.lastSeen = last;
    beat = setInterval(() => {
      if (!match) { clearInterval(beat); return; }
      const now = performance.now();
      const frozen = now - last > 5000; // this tab itself stalled, so give the others a fresh start
      last = now;
      const links = match.localId === 0 ? guests.filter((g) => !g.gone).map((g) => [g.conn, () => guestLeft(g)]) : [[upstream, hostLeft]];
      for (const [c, lost] of links) {
        if (!c) continue;
        send(c, { type: 'beat' });
        if (frozen) c.lastSeen = now;
        else if (now - c.lastSeen > SILENCE) { c.close(); lost(); }
      }
    }, 2000);
  }

  // Background tabs get no animation frames, so they advance when messages arrive.
  const wake = () => { if (document.hidden && MC.pumpMatch) MC.pumpMatch(); };

  function addOrders(turn, pid, orders) {
    if (!match.inbox.has(turn)) match.inbox.set(turn, new Map());
    match.inbox.get(turn).set(pid, orders);
  }

  // Host: send out every turn for which all remaining players have reported.
  function flush() {
    const m = match;
    for (;;) {
      const got = m.inbox.get(m.nextBundle);
      if (!got || !got.has(0)) return;
      for (const g of guests) if (!g.gone && !got.has(g.pid)) return;
      const bundle = { cmds: [...got].sort((a, b) => a[0] - b[0]), drop: m.drops.splice(0) };
      m.bundles.set(m.nextBundle, bundle);
      broadcast({ type: 'bundle', turn: m.nextBundle, bundle });
      m.inbox.delete(m.nextBundle);
      m.nextBundle++;
    }
  }

  function onGuestMessage(g, msg) {
    if (msg.type !== 'turn' || g.gone || !Array.isArray(msg.cmds)) return;
    addOrders(msg.turn, g.pid, msg.cmds);
    if (msg.check) compare(msg.check[0], g.pid, msg.check[1]);
    flush();
    wake();
  }

  function onHostMessage(msg) {
    if (msg.type === 'bundle') { match.bundles.set(msg.turn, msg.bundle); wake(); }
    else if (msg.type === 'desync') desync();
  }

  function guestLeft(g) {
    if (g.gone || g.pid < 0) return;
    g.gone = true;
    match.drops.push(g.pid);
    flush();
    wake();
  }

  function hostLeft() {
    match = null;
    if (MC.Online && MC.session) MC.Online.hostLeft(MC.session.game, MC.session.localId);
    if (MC.goSolo) MC.goSolo();
    note('The host left. The computer has taken over the other armies.');
  }

  function desync() {
    match.broken = true;
    banner('The games went out of sync. Start a new match (everyone should use Chrome or Edge).');
  }

  // Host only: compare a guest's state checksum with its own for the same turn.
  function compare(turn, pid, theirs) {
    const mine = match.myHash.get(turn);
    if (mine === undefined) {
      if (!match.theirHash.has(turn)) match.theirHash.set(turn, []);
      match.theirHash.get(turn).push([pid, theirs]);
    } else if (mine !== theirs && !match.broken) {
      broadcast({ type: 'desync' });
      desync();
    }
  }

  function checksum(game) {
    let h = 0;
    const mix = (v) => { h = (Math.imul(h, 31) + (Math.round(v * 100) | 0)) | 0; };
    for (const e of game.entities.values()) { mix(e.id); mix(e.x); mix(e.y); mix(e.hp); }
    for (const p of game.players) { mix(p.credits); if (p.champion) { mix(p.champion.level); mix(p.champion.reviveIn); } }
    return h;
  }

  // Runs one turn if the orders for it have arrived.
  function step(game, ais) {
    const m = match;
    if (!m || !m.bundles.has(m.turn)) return false;
    let check = null;
    if (m.turn % CHECK_EVERY === 0) {
      check = [m.turn, checksum(game)];
      if (m.localId === 0) {
        m.myHash.set(m.turn, check[1]);
        for (const [pid, h] of m.theirHash.get(m.turn) || []) compare(m.turn, pid, h);
        m.theirHash.delete(m.turn);
        m.myHash.delete(m.turn - CHECK_EVERY * 20);
      }
    }
    const at = m.turn + m.delay;
    // Round-trip through JSON so everyone applies byte-identical orders.
    const out = JSON.parse(JSON.stringify(m.pending.splice(0)));
    if (m.localId === 0) { addOrders(at, 0, out); flush(); }
    else send(upstream, { type: 'turn', turn: at, cmds: out, check });

    const bundle = m.bundles.get(m.turn);
    for (const pid of bundle.drop) {
      m.gone.add(pid);
      if (MC.takeOver) MC.takeOver(pid);
      note('Player ' + (pid + 1) + ' left. The computer has taken over their army.');
    }
    m.applying = true;
    for (const [pid, orders] of bundle.cmds) if (!m.gone.has(pid)) for (const c of orders) MC.cmd(game, pid, c);
    MC.step(game);
    for (const ai of ais) ai.update(MC.DT);
    m.applying = false;
    m.bundles.delete(m.turn);
    m.turn++;
    return true;
  }

  function banner(text) {
    let b = document.getElementById('net-banner');
    if (!text) { if (b) b.remove(); return; }
    if (!b) { b = node('div', document.body, undefined, 'net-banner'); b.id = 'net-banner'; }
    if (b.textContent !== text) b.textContent = text;
  }

  let noteUntil = 0;
  // A short notice that the "waiting" banner must not wipe.
  function note(text) {
    banner(text);
    noteUntil = performance.now() + 5000;
    setTimeout(() => { if (performance.now() >= noteUntil) banner(''); }, 5100);
  }
  function status(text) { if (performance.now() >= noteUntil) banner(text); }

  // Closing or reloading the page says goodbye at once.
  window.addEventListener('pagehide', () => {
    broadcast({ type: 'bye' });
    send(upstream, { type: 'bye' });
  });

  MC.Net = {
    host, join, step, status, close: () => { noteUntil = 0; banner(''); close(); },
    get match() { return match; },
  };
})();
