// Accounts, public lobby, match history and ranking, backed by Supabase (see supabase/schema.sql).
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
  const cfg = MC.CONFIG || {};
  const configured = !!(cfg.supabaseUrl && cfg.supabaseKey);
  let db = null, loading = null, user = null, profile = null;
  let panel = null, view = 'lobby', poll = null, recovering = false;
  let room = null, roomTimer = null;   // the public room I am hosting
  let match = null;                    // the ranked match I am playing

  function load() {
    if (!configured) return Promise.reject(new Error('Accounts are not set up yet.'));
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = LIB;
      s.onload = resolve;
      s.onerror = () => { s.remove(); loading = null; reject(new Error('Could not reach the account service.')); };
      document.head.appendChild(s);
    }).then(async () => {
      db = globalThis.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
      db.auth.onAuthStateChange((event, session) => {
        user = session ? session.user : null;
        if (!user) profile = null;
        if (event === 'PASSWORD_RECOVERY') { recovering = true; setTimeout(open, 0); }
      });
      const { data } = await db.auth.getSession();
      user = data.session ? data.session.user : null;
      await loadProfile();
    });
    return loading;
  }

  async function loadProfile() {
    if (!user) { profile = null; return; }
    const { data } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle();
    profile = data;
  }

  /* ---------- small DOM helpers (all text goes through textContent) ---------- */
  function node(tag, parent, text, cls) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  const button = (parent, text, onClick, cls) => {
    const b = node('button', parent, text, cls || 'soft-btn small');
    b.type = 'button';
    b.onclick = onClick;
    return b;
  };
  function field(parent, label, type, autocomplete) {
    const row = node('label', parent, undefined, 'net-row');
    node('span', row, label);
    const i = node('input', row);
    i.type = type;
    i.autocomplete = autocomplete;
    return i;
  }

  function closePanel() {
    clearInterval(poll);
    if (panel) panel.remove();
    panel = null;
  }

  // Full-screen page. say(text, kind): kind is 'error', 'ok' or 'busy'.
  function frame(title, nation, kicker) {
    closePanel();
    const page = MC.Scenery.screen(nation || 'skarn');
    panel = page.root;
    const box = page.box;
    box.classList.add('online-box');
    if (kicker) node('p', box, kicker, 'kicker');
    node('h2', box, title);
    const body = node('div', box, undefined, 'net-body');
    const status = node('p', box, '', 'net-status');
    status.setAttribute('role', 'status');
    button(box, 'Back to menu', closePanel, 'soft-btn');
    return { body, box, say: (t, kind) => { status.textContent = t; status.className = 'net-status' + (kind ? ' ' + kind : ''); } };
  }

  // The service's own wording, made plain.
  const PLAIN = [
    [/invalid login credentials/i, 'Wrong email or password.'],
    [/email not confirmed/i, 'Your email is not verified yet. Click the link we sent you, or resend it below.'],
    [/already registered|already exists|duplicate key/i, 'That email or commander name is already taken.'],
    [/database error saving new user/i, 'That commander name is already taken. Try another.'],
    [/rate limit|for security purposes|too many/i, 'Too many attempts. Wait a minute, then try again.'],
    [/failed to fetch|networkerror|load failed/i, 'No connection to the account service. Check your internet.'],
  ];
  const friendly = (m) => { const hit = PLAIN.find(([re]) => re.test(m)); return hit ? hit[1] : m; };

  async function open() {
    const ui = frame('Online command', 'skarn', 'Secure channel');
    if (!configured) { ui.say('Accounts are not set up yet. Add the Supabase details in js/config.js.', 'error'); return; }
    ui.say('Connecting…', 'busy');
    try { await load(); await loadProfile(); } catch (e) {
      ui.say(friendly(e.message), 'error');
      button(ui.body, 'Try again', open, 'big-btn');
      return;
    }
    if (!panel) return;
    if (recovering) newPassword();
    else if (user) home();
    else signIn();
  }

  /* ---------- account ---------- */
  function form(ui, submitText, onSubmit) {
    const f = node('form', ui.body, undefined, 'net-body');
    const submit = () => node('button', f, submitText, 'big-btn');
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const b = f.querySelector('.big-btn');
      b.disabled = true;
      b.classList.add('busy');
      ui.say('Working…', 'busy');
      try { await onSubmit(); } catch (e) { ui.say(friendly(e.message), 'error'); }
      b.disabled = false;
      b.classList.remove('busy');
    };
    return { f, submit };
  }
  const check = ({ error }) => { if (error) throw new Error(error.message); };
  // Email links can't open a file on disk, so local runs fall back to the Site URL set in Supabase.
  const here = () => (location.protocol === 'file:' ? undefined : location.origin + location.pathname);

  // Advice only; the rules are the 8 character minimum and whatever the service enforces.
  function strength(parent, input) {
    const meter = node('div', parent, undefined, 'strength');
    const bar = node('div', meter, undefined, 'strength-bar');
    for (let i = 0; i < 4; i++) node('i', bar);
    const text = node('span', meter, 'Use 8 or more characters');
    input.addEventListener('input', () => {
      const v = input.value;
      const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(v)).length;
      const score = !v ? 0 : v.length < 8 ? 1 : Math.min(4, 1 + (kinds > 1) + (kinds > 2 || v.length >= 16) + (v.length >= 12));
      meter.dataset.score = score;
      text.textContent = !v ? 'Use 8 or more characters' : v.length < 8 ? (8 - v.length) + ' more characters needed'
        : ['', 'Weak: add length or mix it up', 'Fair', 'Good', 'Strong'][score];
    });
  }

  async function resetLink(address) {
    const { error } = await db.auth.resetPasswordForEmail(address, { redirectTo: here() });
    if (error) throw new Error(error.message);
  }
  async function verifyLink(address) {
    const { error } = await db.auth.resend({ type: 'signup', email: address, options: { emailRedirectTo: here() } });
    if (error) throw new Error(error.message);
  }

  // kind: 'verify' (new account) or 'reset' (forgotten password).
  function checkEmail(address, kind) {
    const reset = kind === 'reset';
    const ui = frame('Check your email', 'caldera', reset ? 'Password reset' : 'One step left');
    const mail = node('div', ui.body, undefined, 'mail-mark');
    mail.innerHTML = '<svg viewBox="0 0 64 48" aria-hidden="true"><path d="M3 5h58v38H3zM3 6l29 23L61 6M3 43l21-20M61 43L40 23"/></svg>';
    node('p', ui.body, reset ? 'We sent a password reset link to' : 'We sent a verification link to', 'mail-text');
    node('p', ui.body, address, 'mail-address');
    node('p', ui.body, reset ? 'Open it to choose a new password.' : 'Click the link to verify your account, then sign in.', 'mail-text');
    node('p', ui.body, 'Nothing there? Look in your spam folder.', 'net-nation');
    const again = button(ui.body, 'Send it again', async () => {
      again.disabled = true;
      ui.say('Sending…', 'busy');
      try { await (reset ? resetLink : verifyLink)(address); ui.say('Sent. It can take a minute to arrive.', 'ok'); }
      catch (e) { ui.say(friendly(e.message), 'error'); }
      again.disabled = false;
    });
    button(ui.body, 'Back to sign in', signIn, 'big-btn');
  }

  function signIn() {
    const ui = frame('Sign in', 'skarn', 'Welcome back, commander');
    let email, pass;
    const { f, submit } = form(ui, 'Sign in', async () => {
      check(await db.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }));
      const s = await db.auth.getSession();
      user = s.data.session.user;
      await loadProfile();
      home();
    });
    email = field(f, 'Email', 'email', 'email');
    pass = field(f, 'Password', 'password', 'current-password');
    email.required = pass.required = true;
    submit();
    const links = node('div', ui.body, undefined, 'net-links');
    const send = async (fn, kind) => {
      const address = email.value.trim();
      if (!address) { email.focus(); return ui.say('Type your email first.', 'error'); }
      ui.say('Sending…', 'busy');
      try { await fn(address); checkEmail(address, kind); } catch (e) { ui.say(friendly(e.message), 'error'); }
    };
    button(links, 'Forgot password', () => send(resetLink, 'reset'), 'text-btn');
    button(links, 'Resend verification email', () => send(verifyLink, 'verify'), 'text-btn');
    node('p', ui.body, 'New here?', 'net-or');
    button(ui.body, 'Create an account', signUp, 'soft-btn');
  }

  function signUp() {
    const ui = frame('Create account', 'varkos', 'Enlist');
    let name, email, pass;
    const { f, submit } = form(ui, 'Create account', async () => {
      if (!/^[A-Za-z0-9_]{3,20}$/.test(name.value)) throw new Error('Name: 3 to 20 letters, numbers or _.');
      const address = email.value.trim();
      const res = await db.auth.signUp({ email: address, password: pass.value, options: { data: { username: name.value }, emailRedirectTo: here() } });
      check(res);
      if (res.data.session) { user = res.data.session.user; await loadProfile(); home(); }
      else checkEmail(address, 'verify');
    });
    name = field(f, 'Commander name', 'text', 'username');
    email = field(f, 'Email', 'email', 'email');
    pass = field(f, 'Password (8+)', 'password', 'new-password');
    name.required = email.required = pass.required = true;
    name.maxLength = 20;
    pass.minLength = 8;
    strength(f, pass);
    node('p', f, 'Your email is used only to sign you in. Other players see your commander name.', 'net-nation');
    submit();
    button(ui.body, 'I already have an account', signIn, 'text-btn');
  }

  function newPassword() {
    const ui = frame('New password', 'norvale', 'Password reset');
    let pass;
    const { f, submit } = form(ui, 'Save password', async () => {
      check(await db.auth.updateUser({ password: pass.value }));
      recovering = false;
      await loadProfile();
      home();
    });
    pass = field(f, 'New password (8+)', 'password', 'new-password');
    pass.required = true;
    pass.minLength = 8;
    strength(f, pass);
    submit();
  }

  /* ---------- lobby, history, ranking ---------- */
  const LABELS = { ffa: 'Free for all', teams: 'Two teams', coop: 'Co-op', meadow: 'Lowlands', snow: 'Frozen', desert: 'Desert', islands: 'Islands' };
  const label = (id) => LABELS[id] || id;
  async function home() {
    const ui = frame(profile ? profile.username : 'Online command', 'tundrak', 'Signed in');
    if (profile) {
      const card = node('div', ui.body, undefined, 'rank-card');
      const badge = MC.Scenery.rank(profile.rating);
      card.appendChild(badge.node);
      const words = node('div', card);
      node('small', words, 'Rank');
      node('b', words, badge.name);
      for (const [label, value] of [['Rating', profile.rating], ['Wins', profile.wins], ['Losses', profile.losses]]) {
        const t = node('div', card, undefined, 'rank-stat');
        node('b', t, String(value));
        node('small', t, label);
      }
    }
    const tabs = node('div', ui.body, undefined, 'online-tabs');
    for (const [id, label] of [['lobby', 'Public lobby'], ['history', 'My games'], ['ranking', 'Ranking']]) {
      button(tabs, label, () => { view = id; home(); }, view === id ? 'soft-btn small on' : 'soft-btn small');
    }
    const list = node('div', ui.body, undefined, 'online-list');
    node('p', list, 'Loading…', 'net-status busy');
    button(ui.body, 'Sign out', async () => { await unpublish(); await db.auth.signOut(); user = profile = null; signIn(); });
    db.rpc('settle_pending').then(() => {});

    if (view === 'lobby') {
      button(ui.body, 'Host a public game', () => { closePanel(); MC.Net.host({ visibility: 'public' }); }, 'big-btn');
      const refresh = async () => {
        const { data, error } = await db.rpc('open_rooms');
        if (!list.isConnected) return;
        list.textContent = '';
        if (error) return ui.say(friendly(error.message), 'error');
        if (!data.length) node('p', list, 'No open games right now. Host one!', 'net-nation');
        for (const r of data) {
          const row = node('div', list, undefined, 'online-row');
          node('span', row, r.username + ' (' + r.rating + ') · ' + label(r.mode) + ' · ' + label(r.theme) + ' · ' + r.players + '/8');
          button(row, 'Join', () => { closePanel(); MC.Net.join(r.peer_id); }).disabled = r.players >= 8;
        }
      };
      refresh();
      poll = setInterval(refresh, 5000);
    } else if (view === 'history') {
      const { data, error } = await db.from('match_players')
        .select('result, rating_before, rating_after, nation, matches(mode, theme, status, created_at)')
        .eq('user_id', user.id).limit(200);
      if (error) return ui.say(friendly(error.message), 'error');
      list.textContent = '';
      data.sort((a, b) => b.matches.created_at.localeCompare(a.matches.created_at));
      if (!data.length) node('p', list, 'No games yet. Ranked games are online matches between signed-in players.', 'net-nation');
      for (const g of data.slice(0, 50)) {
        const row = node('div', list, undefined, 'online-row');
        const outcome = g.result ? (g.result === 'win' ? 'WIN' : 'LOSS') : g.matches.status === 'open' ? 'Pending' : 'Not rated';
        const change = g.rating_after === null ? '' : (g.rating_after >= g.rating_before ? ' +' : ' ') + (g.rating_after - g.rating_before);
        node('span', row, new Date(g.matches.created_at).toLocaleString() + ' · ' + label(g.matches.mode) + ' · ' + (MC.NATIONS[g.nation] ? MC.NATIONS[g.nation].name : ''));
        node('b', row, outcome + change);
      }
    } else {
      const { data, error } = await db.from('profiles').select('username, rating, wins, losses')
        .order('rating', { ascending: false }).limit(50);
      if (error) return ui.say(friendly(error.message), 'error');
      list.textContent = '';
      data.forEach((p, i) => {
        const row = node('div', list, undefined, 'online-row');
        node('span', row, (i + 1) + '. ' + p.username);
        node('b', row, p.rating + ' · ' + p.wins + 'W ' + p.losses + 'L');
      });
    }
  }

  /* ---------- hooks used by net.js ---------- */
  function publish(info) {
    if (!user || !db) return;
    room = info;
    const push = () => room && db.from('rooms').upsert(Object.assign({ host: user.id }, room)).then(() => {});
    push();
    clearInterval(roomTimer);
    roomTimer = setInterval(push, 10000);
  }
  function unpublish() {
    clearInterval(roomTimer);
    if (!room || !user || !db) { room = null; return Promise.resolve(); }
    room = null;
    return db.from('rooms').delete().eq('host', user.id).then(() => {});
  }

  function matchStarted(c, localId) {
    if (!user || !db || !c.matchId) return;
    const p = c.players[localId];
    match = { id: c.matchId, team: p.team, game: null, beat: 0 };
    db.rpc('join_match', { p_match: c.matchId, p_team: p.team, p_nation: p.nation, p_mode: c.mode, p_theme: c.theme }).then(() => {});
  }

  function report(winner, forfeit) {
    const m = match;
    match = null;
    if (m) db.rpc('report_match', { p_match: m.id, p_winner: winner, p_forfeit: forfeit }).then(loadProfile);
  }

  // Everyone still here is on my side, so the host who left has lost.
  function hostLeft(game, localId) {
    if (!match) return;
    const others = game.players.filter((p) => p.id !== 0 && !p.isAI);
    if (others.every((p) => p.team === match.team)) report(match.team, false);
    else match = null;
  }

  // Watches the running match for its end, or for the player walking out.
  setInterval(() => {
    if (!match) return;
    const s = MC.session;
    if (!match.game) { if (s && s.net) match.game = s.game; return; }
    if (match.game.over) return report(match.game.winnerTeam, false);
    if (!s || s.game !== match.game) return report(null, true);
    if (++match.beat % 20 === 0) db.rpc('match_beat', { p_match: match.id }).then(() => {});
  }, 1000);

  if (configured) load().catch(() => {});

  MC.Online = {
    open, publish, unpublish, matchStarted, hostLeft,
    get configured() { return configured; },
    get name() { return profile ? profile.username : null; },
  };
})();
