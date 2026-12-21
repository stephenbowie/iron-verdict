// Two-player online play: invite link, peer-to-peer (PeerJS / WebRTC), deterministic lockstep.
// Both browsers run the same simulation; only player orders cross the wire.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const LIB = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const CHECK_EVERY = 90;
  let peer = null, conn = null, lobby = null, match = null, rtt = 100, friendNation = null;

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
  function openLobby(title) {
    closeLobby();
    lobby = node('div', document.body, undefined, 'net-lobby');
    const box = node('div', lobby, undefined, 'dialog');
    node('h2', box, title);
    const body = node('div', box, undefined, 'net-body');
    const status = node('p', box, '', 'net-status');
    node('button', box, 'Cancel', 'soft-btn').onclick = () => {
      close();
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    };
    return { body, say: (t) => { status.textContent = t; } };
  }
  function closeLobby() { if (lobby) lobby.remove(); lobby = null; }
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
    };
    select.addEventListener('change', show);
    show();
  }

  function close() {
    match = null;
    if (conn) { const c = conn; conn = null; c.close(); }
    if (peer) { peer.destroy(); peer = null; }
    closeLobby();
  }

  function listen(c, onMessage, onLost) {
    conn = c;
    c.on('data', (m) => {
      if (conn !== c || !m) return;
      if (m.type === 'ping') c.send({ type: 'pong', at: m.at });
      else if (m.type === 'pong') rtt = performance.now() - m.at;
      else onMessage(m);
    });
    const lost = () => { if (conn !== c) return; conn = null; onLost(); };
    c.on('close', lost);
    c.on('error', lost);
  }

  /* ---------- host ---------- */
  async function host() {
    close();
    const ui = openLobby('Play with a friend');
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
    if (location.protocol === 'file:') node('p', ui.body, 'You opened the game from a file, so this link only works on this computer. Put the game on a web host to invite a friend.', 'net-warn');

    const nation = choice(ui.body, 'Your nation', nationOptions(), 'skarn');
    nationNote(ui.body, nation);
    const mode = choice(ui.body, 'Mode', [['versus', 'You vs friend'], ['coop', 'Co-op vs CPU']], 'versus');
    const cpus = choice(ui.body, 'CPU armies', [0, 1, 2, 3, 4, 5, 6].map((n) => [n, String(n)]), 0);
    const difficulty = choice(ui.body, 'CPU skill', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], 'normal');
    const size = choice(ui.body, 'Map size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], 'medium');
    const theme = choice(ui.body, 'Theatre', [['meadow', 'Lowlands'], ['snow', 'Frozen'], ['desert', 'Desert'], ['islands', 'Islands']], 'meadow');
    const credits = choice(ui.body, 'War funds', [5000, 10000, 20000, 50000].map((n) => [n, n.toLocaleString()]), 10000);
    const supers = choice(ui.body, 'Superweapons', [['1', 'On'], ['', 'Off']], '1');
    const crates = choice(ui.body, 'Supply drops', [['1', 'On'], ['', 'Off']], '1');
    const start = node('button', ui.body, 'Start battle', 'big-btn');
    start.disabled = true;

    try { await loadLib(); } catch (e) { ui.say(e.message); return; }
    if (!lobby) return;
    const id = 'iv-' + Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
    peer = new globalThis.Peer(id);
    peer.on('open', () => {
      link.value = location.href.split('#')[0] + '#join=' + id;
      ui.say('Send the link to your friend, then wait here.');
    });
    peer.on('error', (e) => ui.say('Connection problem: ' + e.type));
    peer.on('connection', (c) => {
      if (conn) { c.on('open', () => c.close()); return; }
      c.on('open', () => c.send({ type: 'ping', at: performance.now() }));
      listen(c, (m) => {
        if (match) return onMatchMessage(m);
        if (m.type === 'join' && MC.NATIONS[m.nation]) {
          friendNation = m.nation;
          start.disabled = false;
          ui.say('Friend connected (' + MC.NATIONS[m.nation].name + '). Start when ready.');
          c.send({ type: 'ping', at: performance.now() });
        }
      }, () => {
        if (match) return friendLeft();
        start.disabled = true;
        ui.say('Your friend disconnected. The link still works.');
      });
    });

    start.onclick = () => {
      if (!conn) return;
      const coop = mode.value === 'coop';
      let count = Number(cpus.value);
      if (coop && !count) count = 1;
      const ids = Object.keys(MC.NATIONS);
      const colors = MC.PLAYER_COLORS;
      const army = (id) => ({ nation: id, faction: MC.NATIONS[id].faction });
      const players = [
        Object.assign(army(nation.value), { color: colors[0], team: 0, isAI: false }),
        Object.assign(army(friendNation), { color: colors[1], team: coop ? 0 : 1, isAI: false }),
      ];
      for (let i = 0; i < count; i++) {
        players.push(Object.assign(army(ids[Math.floor(Math.random() * ids.length)]), { color: colors[2 + i], team: coop ? 1 : 2 + i, isAI: true, difficulty: difficulty.value }));
      }
      const cfg = {
        players, mapSize: size.value, theme: theme.value, credits: Number(credits.value),
        superweapons: !!supers.value, crates: !!crates.value, seed: 1 + Math.floor(Math.random() * 99999),
        delay: Math.max(4, Math.min(15, Math.ceil((rtt / 2 + 70) / (MC.DT * 1000)))),
      };
      conn.send({ type: 'start', cfg });
      begin(cfg, 0);
    };
  }

  /* ---------- guest ---------- */
  async function join(id) {
    close();
    const ui = openLobby('Join your friend');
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
      c.on('open', () => { go.disabled = false; ui.say('Connected. Pick your army and join.'); });
      listen(c, (m) => {
        if (match) return onMatchMessage(m);
        if (m.type === 'start') begin(m.cfg, 1);
      }, () => { if (match) friendLeft(); else ui.say('The host closed the lobby.'); });
    });
    go.onclick = () => {
      if (MC.Audio) MC.Audio.init();
      conn.send({ type: 'join', nation: nation.value });
      go.disabled = nation.disabled = true;
      ui.say('Waiting for your friend to start…');
    };
  }

  /* ---------- lockstep ---------- */
  function begin(cfg, localId) {
    closeLobby();
    const m = {
      localId, delay: cfg.delay, turn: 0, applying: false,
      pending: [], mine: new Map(), theirs: new Map(), myHash: new Map(), theirHash: new Map(), broken: false,
      queue(c) { this.pending.push(c); },
    };
    for (let t = 0; t < cfg.delay; t++) { m.mine.set(t, []); m.theirs.set(t, []); }
    match = m;
    MC.startMatch(cfg, m);
  }

  function onMatchMessage(m) {
    if (m.type !== 'turn') return;
    match.theirs.set(m.turn, m.cmds);
    if (m.check) { match.theirHash.set(m.check[0], m.check[1]); compare(match, m.check[0]); }
    // A background tab gets no animation frames, so advance on incoming turns instead.
    if (document.hidden && MC.pumpMatch) MC.pumpMatch();
  }

  function compare(m, turn) {
    if (!m.myHash.has(turn) || !m.theirHash.has(turn)) return;
    if (m.myHash.get(turn) !== m.theirHash.get(turn) && !m.broken) {
      m.broken = true;
      banner('The two games went out of sync. Start a new match (both use the same browser).');
    }
    m.myHash.delete(turn);
    m.theirHash.delete(turn);
  }

  function checksum(game) {
    let h = 0;
    const mix = (v) => { h = (Math.imul(h, 31) + (Math.round(v * 100) | 0)) | 0; };
    for (const e of game.entities.values()) { mix(e.id); mix(e.x); mix(e.y); mix(e.hp); }
    for (const p of game.players) { mix(p.credits); if (p.champion) { mix(p.champion.level); mix(p.champion.reviveIn); } }
    return h;
  }

  // Runs one turn if both sides' orders for it have arrived.
  function step(game, ais) {
    const m = match;
    if (!m || !m.theirs.has(m.turn)) return false;
    let check = null;
    if (m.turn % CHECK_EVERY === 0) {
      check = [m.turn, checksum(game)];
      m.myHash.set(check[0], check[1]);
      compare(m, check[0]);
    }
    const at = m.turn + m.delay;
    // Round-trip through JSON so both sides apply byte-identical orders.
    const out = JSON.parse(JSON.stringify(m.pending.splice(0)));
    m.mine.set(at, out);
    if (conn) conn.send({ type: 'turn', turn: at, cmds: out, check });

    const inputs = [];
    inputs[m.localId] = m.mine.get(m.turn);
    inputs[1 - m.localId] = m.theirs.get(m.turn);
    m.applying = true;
    for (let pid = 0; pid < 2; pid++) for (const c of inputs[pid]) MC.cmd(game, pid, c);
    MC.step(game);
    for (const ai of ais) ai.update(MC.DT);
    m.applying = false;
    m.mine.delete(m.turn);
    m.theirs.delete(m.turn);
    m.turn++;
    return true;
  }

  function banner(text) {
    let b = document.getElementById('net-banner');
    if (!text) { if (b) b.remove(); return; }
    if (!b) { b = node('div', document.body, undefined, 'net-banner'); b.id = 'net-banner'; }
    if (b.textContent !== text) b.textContent = text;
  }

  function friendLeft() {
    match = null;
    if (MC.takeOver) MC.takeOver();
    banner('Your friend left. The computer has taken over their army.');
    setTimeout(() => banner(''), 6000);
  }

  MC.Net = {
    host, join, step, banner, close: () => { banner(''); close(); },
    get match() { return match; },
  };
})();
