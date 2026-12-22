// Iron Verdict — menus, HUD and input.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const CATS = ['building', 'defense', 'infantry', 'vehicle', 'air', 'naval'];
  const CAT_NAMES = { building: 'Base', defense: 'Defence', infantry: 'Troops', vehicle: 'Armour', air: 'Air', naval: 'Navy' };
  // Line icons on a 24x24 grid (stroked, see .glyph).
  const ICONS = {
    building: 'M3 21V10l6 4v-4l6 4V4h4l2 17zM7 18h2M12 18h2M17 18h1', defense: 'M12 3l8 3v5c0 5-3.500 8-8 10-4.500-2-8-5-8-10V6zM12 8v8M8 12h8',
    infantry: 'M4 14v-1a8 8 0 0 1 16 0v1M2.500 16.500h19M6 16.500V19h12v-2.500', vehicle: 'M4 14l2-3h11l3 3M9 11V8h5v3M14 9h8M5 14h14a3 3 0 0 1 0 6H5a3 3 0 0 1 0-6zM7 17h.01M12 17h.01M17 17h.01',
    air: 'M12 2.500c1 0 1.500 1.500 1.500 3V9l8 5v2l-8-2.500V18l3 2v1.500L12 20.500l-4.500 1V20l3-2v-4.500L2.500 16v-2l8-5V5.500c0-1.500.500-3 1.500-3z', naval: 'M3 14h18l-3 6H6zM7 14v-4h9v4M11 10V4M11 5h5M2 22c2-1.500 4-1.500 5 0',
    sell: 'M12 2v20M17 6H9.500a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6', repair: 'M14.500 6.500a4.500 4.500 0 0 1 6-4l-3 3 1 3 3 1 0-.500a4.500 4.500 0 0 1-6.500 3L8 19.500a2.100 2.100 0 0 1-3-3L12.500 9a4.500 4.500 0 0 1 2-2.500z',
    rally: 'M6 22V3M6 4h13l-3.500 4.500L19 13H6', menu: 'M4 6h16M4 12h16M4 18h10',
    radar: 'M12 12l7-7M21 12a9 9 0 1 1-9-9M16.500 12A4.500 4.500 0 1 1 12 7.500M12 12h.01',
    target: 'M12 5a7 7 0 1 0 .01 0zM12 2v6M12 16v6M2 12h6M16 12h6', link: 'M9 15l6-6M10 6l2-2a5 5 0 0 1 7 7l-2 2M14 18l-2 2a5 5 0 0 1-7-7l2-2',
    book: 'M12 6c-2-2-5-2-9-1v14c4-1 7-1 9 1 2-2 5-2 9-1V5c-4-1-7-1-9 1zM12 6v14',
  };
  function svg(name, parent) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'glyph');
    s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', ICONS[name]);
    s.appendChild(p);
    if (parent) parent.appendChild(s);
    return s;
  }
  let startCallback = null;

  /* ---------- helpers ---------- */
  function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function btn(cls, parent, text, onClick) {
    const b = el('button', cls, parent, text);
    b.type = 'button';
    b.addEventListener('click', (ev) => { sfx('click'); b.blur(); onClick(ev); });
    return b;
  }
  function setText(e, t) { if (e._t !== t) { e._t = t; e.textContent = t; } }
  function setClass(e, c, on) { if (e.classList.contains(c) !== !!on) e.classList.toggle(c, !!on); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function clock(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function audio(fn, ...args) {
    const A = MC.Audio;
    if (!A || typeof A[fn] !== 'function') return;
    try { A[fn](...args); } catch (e) { console.warn('audio', fn, e); }
  }
  function sfx(name, o) { audio('sfx', name, o); }
  // a soft tick as the pointer reaches any button
  let hovered = null;
  document.addEventListener('pointerover', (ev) => {
    const b = ev.pointerType === 'mouse' && ev.target.closest ? ev.target.closest('button') : null;
    if (b && b !== hovered && !b.disabled) sfx('hover');
    hovered = b;
  });
  function icon(canvas, type, size, color, nation) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    try {
      if (MC.Art && MC.Art.icon) { MC.Art.icon(type, ctx, size, color, nation); return; }
    } catch (e) { console.warn('icon', type, e); }
    ctx.fillStyle = color || '#8ab';
    ctx.beginPath(); ctx.arc(size / 2, size / 2, size * 0.32, 0, 7); ctx.fill();
  }
  const settings = { music: 0.5, sfx: 0.8, speed: 1, edge: true, muted: false, hints: true };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('mochi.settings') || '{}')); } catch (e) { /* private mode */ }
  function saveSettings() { try { localStorage.setItem('mochi.settings', JSON.stringify(settings)); } catch (e) { /* ignore */ } }
  function applyAudio() {
    if (MC.Audio) MC.Audio.muted = settings.muted;
    audio('setVolume', settings.muted ? 0 : settings.music, settings.muted ? 0 : settings.sfx);
  }
  const root = () => document.getElementById('ui');

  /* ---------- title + skirmish setup ---------- */
  const setup = {
    faction: 'meadow', nation: 'skarn', color: null, mapSize: 'medium', theme: 'meadow', credits: 10000,
    superweapons: true, crates: true, seed: '', opponents: [{ faction: 'random', difficulty: 'normal' }],
  };
  try { Object.assign(setup, JSON.parse(localStorage.getItem('mochi.setup') || '{}')); } catch (e) { /* ignore */ }

  function segmented(parent, options, get, set) {
    const wrap = el('div', 'seg', parent);
    const buttons = options.map(([value, label]) => btn('seg-btn', wrap, label, () => { set(value); refresh(); }));
    function refresh() { buttons.forEach((b, i) => setClass(b, 'on', options[i][0] === get())); }
    refresh();
    return wrap;
  }

  // Cinematic title backdrop: burning city under a night raid. Purely decorative.
  function backdrop(canvas) {
    const ctx = canvas.getContext('2d');
    const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const R = Math.random;
    const embers = Array.from({ length: 110 }, () => ({ x: R(), y: R(), r: 0.6 + R() * 1.8, v: 0.02 + R() * 0.09, p: R() * 7 }));
    const smoke = Array.from({ length: 18 }, () => ({ x: R(), y: 0.45 + R() * 0.7, r: 0.07 + R() * 0.13, v: 0.008 + R() * 0.018 }));
    const fires = [0.09, 0.27, 0.71, 0.9].map((x) => ({ x: x + R() * 0.05, p: R() * 7, s: 0.6 + R() * 0.6 }));
    let w = 0, h = 0, sky = null, far = null, near = null, puff = null;
    let jets = [], tracers = [], blasts = [], jetIn = 1.5, raf = 0, last = performance.now();

    function layer(paint) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      paint(c.getContext('2d'));
      return c;
    }
    function city(g, base, lo, hi, color, windows) {
      for (let x = -10; x < w;) {
        const bw = 18 + R() * 55, bh = h * (lo + R() * (hi - lo)), top = h * base - bh;
        g.fillStyle = color;
        g.beginPath(); g.moveTo(x, h); g.lineTo(x, top + R() * 10);
        for (let i = 1; i <= 4; i++) g.lineTo(x + bw * i / 4, top + R() * R() * bh * 0.4);
        g.lineTo(x + bw, h); g.fill();
        if (R() < 0.18) g.fillRect(x + bw * R(), top - 8 - R() * 26, 2, 40);
        if (windows) {
          for (let i = 0; i < 4; i++) {
            if (R() < 0.6) continue;
            g.fillStyle = R() < 0.5 ? 'rgba(255,140,50,.55)' : 'rgba(255,200,110,.3)';
            g.fillRect(x + 4 + R() * (bw - 8), top + bh * (0.35 + R() * 0.5), 2.5, 3.5);
          }
        }
        x += bw * (0.75 + R() * 0.5);
      }
    }
    function build() {
      sky = layer((g) => {
        const sg = g.createLinearGradient(0, 0, 0, h);
        for (const [o, c] of [[0, '#05070c'], [0.42, '#0d141f'], [0.68, '#2a2026'], [0.82, '#6b2c18'], [0.9, '#b4531c'], [1, '#2a1108']]) sg.addColorStop(o, c);
        g.fillStyle = sg; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(200,220,240,' + R() * 0.5 + ')'; g.fillRect(R() * w, R() * h * 0.5, 1, 1); }
        for (let i = 0; i < 70; i++) {
          const x = R() * w, y = h * (0.3 + R() * 0.45), r = 40 + R() * w * 0.12;
          g.save(); g.translate(x, y); g.scale(1, 0.28);
          const c = g.createRadialGradient(0, 0, 0, 0, 0, r);
          c.addColorStop(0, y > h * 0.62 ? 'rgba(130,58,30,.2)' : 'rgba(40,52,70,.22)'); c.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = c; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
        }
      });
      far = layer((g) => city(g, 0.9, 0.04, 0.17, '#1c1416', false));
      near = layer((g) => {
        city(g, 0.985, 0.03, 0.15, '#07080a', true);
        const gg = g.createLinearGradient(0, h * 0.9, 0, h);
        gg.addColorStop(0, 'rgba(5,5,7,0)'); gg.addColorStop(0.5, '#050507');
        g.fillStyle = gg; g.fillRect(0, h * 0.9, w, h * 0.1);
      });
      puff = document.createElement('canvas');
      puff.width = puff.height = 128;
      const g = puff.getContext('2d'), c = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      c.addColorStop(0, 'rgba(10,9,11,.5)'); c.addColorStop(1, 'rgba(10,9,11,0)');
      g.fillStyle = c; g.fillRect(0, 0, 128, 128);
    }
    function glow(x, y, r, color, a) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(' + color + ',' + a + ')'); g.addColorStop(1, 'rgba(' + color + ',0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    function jet(x, y, s, dir) {
      ctx.save(); ctx.translate(x, y); ctx.scale(dir * s, s);
      const trail = ctx.createLinearGradient(-160, 0, -14, 0);
      trail.addColorStop(0, 'rgba(190,205,220,0)'); trail.addColorStop(1, 'rgba(190,205,220,.3)');
      ctx.strokeStyle = trail; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-160, 0); ctx.lineTo(-14, 0); ctx.stroke();
      ctx.fillStyle = '#030406';
      ctx.beginPath();
      for (const [px, py] of [[22, 0], [6, -3], [-4, -13], [-8, -13], [-5, -3], [-13, -2], [-17, -7], [-19, -7], [-17, 0], [-19, 5], [-17, 5], [-13, 2], [-5, 3], [-8, 9], [-4, 9], [6, 3]]) ctx.lineTo(px, py);
      ctx.fill();
      glow(-17, 0, 8, '255,150,60', 0.9);
      ctx.restore();
    }
    function frame(now) {
      if (!canvas.isConnected) return;
      const dt = calm ? 0 : Math.min(0.1, (now - last) / 1000); last = now;
      const cw = canvas.clientWidth, ch = canvas.clientHeight, t = calm ? 0 : now / 1000;
      if (cw && ch && (cw !== w || ch !== h)) { w = canvas.width = cw; h = canvas.height = ch; build(); }
      if (!sky) { raf = requestAnimationFrame(frame); return; }
      ctx.drawImage(sky, 0, 0);

      // distant shellbursts light up the horizon
      if (R() < dt * 0.8) blasts.push({ x: R() * w, y: h * (0.76 + R() * 0.1), r: 0.08 + R() * 0.2, a: 1 });
      ctx.globalCompositeOperation = 'lighter';
      for (const b of blasts) {
        b.a -= dt * 1.7;
        if (b.a > 0) { glow(b.x, b.y, b.r * w, '255,120,40', b.a * 0.45); glow(b.x, b.y, b.r * w * 0.2, '255,230,180', b.a * b.a); }
      }
      blasts = blasts.filter((b) => b.a > 0);
      // searchlights
      for (let i = 0; i < 3; i++) {
        const bx = w * (0.16 + i * 0.34), by = h * 0.92, a = Math.sin(t * (0.2 + i * 0.06) + i * 2) * 0.55, len = h * 1.15;
        const beam = ctx.createLinearGradient(bx, by, bx + Math.sin(a) * len, by - Math.cos(a) * len);
        beam.addColorStop(0, 'rgba(160,200,240,.17)'); beam.addColorStop(1, 'rgba(160,200,240,0)');
        ctx.fillStyle = beam;
        ctx.beginPath(); ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.sin(a - 0.045) * len, by - Math.cos(a - 0.045) * len);
        ctx.lineTo(bx + Math.sin(a + 0.045) * len, by - Math.cos(a + 0.045) * len);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(far, 0, 0);

      // strike formations
      jetIn -= dt;
      if (jetIn <= 0) {
        jetIn = 6 + R() * 6;
        const dir = R() < 0.5 ? 1 : -1, y = h * (0.1 + R() * 0.3), s = 0.6 + R() * 0.8, v = 190 + R() * 130;
        for (let i = 0; i < 3; i++) jets.push({ x: (dir > 0 ? -40 : w + 40) - dir * (i ? 60 * s : 0), y: y + (i === 1 ? -22 : i === 2 ? 22 : 0) * s, s, dir, v });
      }
      for (const j of jets) { j.x += j.dir * j.v * dt; jet(j.x, j.y, j.s, j.dir); }
      jets = jets.filter((j) => (j.dir > 0 ? j.x < w + 220 : j.x > -220));

      // anti-air tracers
      if (R() < dt * 1.2) {
        const x = R() * w, a = (R() - 0.5) * 0.9, hue = R() < 0.7 ? '255,170,80' : '120,230,255';
        for (let i = 0; i < 6; i++) tracers.push({ x, y: h * 0.9, vx: Math.sin(a) * h * 0.55, vy: -Math.cos(a) * h * 0.55, age: -i * 0.09, hue });
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 1.6;
      for (const q of tracers) {
        q.age += dt;
        if (q.age < 0) continue;
        const x = q.x + q.vx * q.age, y = q.y + q.vy * q.age + 40 * q.age * q.age;
        ctx.strokeStyle = 'rgba(' + q.hue + ',' + Math.max(0, 1 - q.age / 1.3) + ')';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - q.vx * 0.03, y - q.vy * 0.03); ctx.stroke();
      }
      tracers = tracers.filter((q) => q.age < 1.3);
      for (const f of fires) glow(f.x * w, h * 0.93, (70 + Math.sin(t * 7 + f.p) * 8 + Math.sin(t * 13 + f.p) * 5) * f.s * (w / 1100 + 0.4), '255,100,25', 0.55);
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(near, 0, 0);

      for (const s of smoke) {
        s.y -= s.v * dt; s.x += s.v * dt * 0.7;
        if (s.y < 0.25 || s.x > 1.2) { s.y = 1.12; s.x = R() * 1.1 - 0.1; }
        const r = s.r * w;
        ctx.globalAlpha = Math.max(0, Math.min(1, (s.y - 0.25) * 2.2));
        ctx.drawImage(puff, s.x * w - r, s.y * h - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const e of embers) {
        e.y -= e.v * dt; if (e.y < -0.05) { e.y = 1.05; e.x = R(); }
        ctx.globalAlpha = Math.max(0, (0.45 + Math.sin(t * 6 + e.p) * 0.35) * Math.min(1, e.y * 1.6));
        ctx.fillStyle = e.p > 4 ? '#ffd27a' : '#ff6a1e';
        ctx.fillRect(e.x * w + Math.sin(t + e.p) * 14, e.y * h, e.r, e.r * 1.7);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }

  const Art = () => MC.Scenery;
  // A short sweep of light between screens.
  function wipe() {
    const w = el('div', 'wipe', document.body);
    setTimeout(() => w.remove(), 650);
  }

  const TIPS = [
    'Power first. No power, no defences.',
    'A refinery ships with a hauler. Guard it with your life.',
    'Champions return after falling, and grow stronger each level.',
    'Press A, then click, to attack-move. Your army will fight on the way.',
    'Ctrl + 1 to 9 saves a control group. Tap the number twice to jump to it.',
    'A radar turns on the minimap. Lose power and it goes dark.',
    'Engineers capture pumpjacks, hospitals and watchtowers.',
    'Superweapons announce themselves. Scatter when you hear the warning.',
  ];
  // Full-screen briefing shown while a battle is being built. Returns { progress, done }.
  function loading(nationId, color, foes) {
    for (const old of document.querySelectorAll('.loading')) old.remove();
    const n = MC.NATIONS[nationId] || MC.NATIONS.skarn;
    const box = el('div', 'loading', document.body);
    Art().mount(box, n.id, { color, xAt: 0.64, frac: 0.5, footAt: 0.84 });
    const text = el('div', 'loading-text', box);
    text.appendChild(Art().emblem(n.id));
    el('p', 'kicker', text, MC.FACTIONS[n.faction].name);
    el('h2', null, text, n.name);
    el('p', 'loading-lead', text, MC.DEFS[n.champion].name + ' leads your army');
    if (foes && foes.length) {
      const vs = el('div', 'loading-foes', text);
      el('span', null, vs, 'Against');
      for (const f of foes) { const e = Art().emblem(f); e.setAttribute('aria-label', MC.NATIONS[f].name); vs.appendChild(e); }
    }
    const foot = el('div', 'loading-foot', box);
    el('p', 'loading-tip', foot, 'Tip: ' + TIPS[Math.floor(Math.random() * TIPS.length)]);
    const bar = el('div', 'loading-bar', foot), fill = el('i', null, bar);
    const step = el('p', 'loading-step', foot, 'Mobilising forces');
    const progress = (p, label) => { fill.style.transform = 'scaleX(' + p + ')'; if (label) step.textContent = label; };
    progress(0.15);
    return {
      progress,
      done(after) {
        progress(1, 'Engaging');
        setTimeout(() => { box.classList.add('out'); setTimeout(() => box.remove(), 500); }, after || 0);
      },
    };
  }

  let introSeen = false;
  function intro(screen) {
    if (introSeen) return;
    introSeen = true;
    const box = el('div', 'intro', screen);
    Art().wordmark(box, 'intro-logo');
    el('p', null, box, 'Total war. No quarter.');
    const end = () => box.remove();
    box.addEventListener('pointerdown', end);
    setTimeout(end, 2300);
  }

  function showMenu(onStart) {
    if (onStart) startCallback = onStart;
    const host = root();
    host.innerHTML = '';
    document.body.classList.remove('in-game');
    const screen = el('div', 'menu title', host);
    let still = null;
    if (MC.Showcase && MC.Showcase.start(screen)) screen.classList.add('live');
    else still = backdrop(el('canvas', 'menu-bg', screen));
    const leave = () => { if (still) still(); if (MC.Showcase) MC.Showcase.stop(); };

    const rail = el('div', 'title-rail', screen);
    const brand = el('div', 'brand', rail);
    Art().wordmark(el('h1', 'brand-mark', brand));
    el('p', 'tagline', brand, 'Total war. No quarter.');
    const actions = el('nav', 'menu-actions', rail);
    const action = (cls, type, color, label, sub, fn) => {
      const b = btn('menu-item ' + cls, actions, undefined, fn);
      Art().portrait(el('span', 'menu-thumb', b), type, 66, color);
      const t = el('span', 'menu-label', b);
      el('b', null, t, label);
      el('small', null, t, sub);
      return b;
    };
    action('primary', 'e_apoc', '#e8352e', 'Skirmish', 'Command an army against the computer', () => { wake(); wipe(); buildSetup(); });
    action('', 'u_petrel', '#2f8fff', 'Play with friends', 'Send one link. Up to 8 commanders', () => { wake(); MC.Net.host(); });
    action('', 'c_vane', '#2f8fff', 'Account & public lobby', 'Ranked games, history and ratings', () => { wake(); MC.Online.open(); });
    action('', 'c_sahra', '#f5b301', 'How to play', 'The field manual', () => { wake(); showHelp(screen); });
    const nations = el('div', 'title-nations', rail);
    for (const n of Object.values(MC.NATIONS)) { const e = Art().emblem(n.id); nations.appendChild(e); }
    el('p', 'title-caption', screen, screen.classList.contains('live') ? 'Live engagement · Skarn Highlands against Varkos' : 'Eight nations. One wrath.');
    intro(screen);
    welcome();

    // first launch only: a short card offering the fast start, the basics, or neither
    function welcome() {
      let seen = true;
      try { seen = !!localStorage.getItem('mc-welcomed'); } catch (e) { /* storage blocked: stay quiet */ }
      if (seen) return;
      setTimeout(() => {
        if (!screen.isConnected || screen.querySelector('.setup, .wb-welcome')) return;
        const veil = el('div', 'wb-welcome', screen);
        const card = el('div', 'wb-card-wrap', veil);
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-label', 'Welcome');
        el('small', null, card, 'Welcome, commander');
        el('h2', null, card, 'New to the front?');
        el('p', null, card, 'Harvest ore, build an army, destroy the enemy base. The basics take one minute to read.');
        const done = (fn) => () => {
          try { localStorage.setItem('mc-welcomed', '1'); } catch (e) { /* ignore */ }
          veil.remove(); document.removeEventListener('keydown', onKey, true);
          if (fn) fn();
        };
        const onKey = (ev) => { if (ev.key === 'Escape') done()(); };
        document.addEventListener('keydown', onKey, true);
        const row = el('div', 'wb-choices', card);
        btn('big-btn', row, 'Quick skirmish', done(() => { wake(); wipe(); buildSetup(); }));
        btn('soft-btn wb-learn', row, 'Learn the basics', done(() => { wake(); showHelp(screen, null, 'basics'); }));
        btn('wb-skip', row, 'Skip', done());
      }, 2500);
    }

    function wake() { audio('init'); applyAudio(); audio('music', true); }

    function buildSetup() {
      rail.style.display = 'none';
      const panel = el('div', 'setup', screen);
      const header = el('header', 'setup-head', panel);
      el('h2', null, header, 'Operation briefing');
      el('p', null, header, 'Choose your nation, your war and your enemies');
      const body = el('div', 'setup-cols', panel);
      const stage = el('div', 'setup-art', body);
      const left = el('div', 'setup-col army', body), right = el('div', 'setup-col', body);

      el('label', null, left, 'Your army');
      const picker = el('div', 'nation-pick', left);
      if (!MC.NATIONS[setup.nation]) setup.nation = MC.defaultNation(setup.faction);
      if (!MC.PLAYER_COLORS.includes(setup.color)) setup.color = MC.PLAYER_COLORS[0];
      const hero = Art().mount(stage, setup.nation, { color: setup.color, frac: 0.5, footAt: 0.76 });
      const caption = el('div', 'art-caption', stage);
      const cardList = [];
      for (const f of Object.values(MC.FACTIONS)) {
        el('h3', 'nation-faction', picker, f.name);
        const cards = el('div', 'nations', picker);
        for (const n of Object.values(MC.NATIONS).filter((x) => x.faction === f.id)) {
          const c = btn('nation', cards, undefined, () => { setup.nation = n.id; refresh(); });
          c.style.setProperty('--tint', Art().accentOf(n.id));
          c.appendChild(Art().emblem(n.id));
          el('b', null, c, n.name);
          el('small', null, c, n.perk);
          c.title = n.blurb;
          cardList.push({ c, n });
        }
      }
      const brief = el('div', 'nation-brief', left);
      el('label', null, left, 'Your colours');
      const swatches = el('div', 'swatches', left);
      const sw = MC.PLAYER_COLORS.map((col) => {
        const b = btn('swatch', swatches, undefined, () => { setup.color = col; refresh(); });
        b.style.background = col;
        b.setAttribute('aria-label', 'colour ' + col);
        return b;
      });
      function refresh() {
        cardList.forEach(({ c, n }) => setClass(c, 'on', setup.nation === n.id));
        const n = MC.NATIONS[setup.nation], champ = MC.DEFS[n.champion], unit = MC.DEFS[n.unit];
        setup.faction = n.faction;
        panel.style.setProperty('--tint', Art().accentOf(n.id));
        hero.set(n.id, { color: setup.color });
        caption.textContent = '';
        caption.appendChild(Art().emblem(n.id));
        const words = el('div', null, caption);
        el('small', null, words, MC.FACTIONS[n.faction].name + ' champion');
        el('b', null, words, champ.name);
        el('span', null, words, champ.desc.replace('Champion. ', ''));
        brief.innerHTML = '';
        el('p', null, brief, n.blurb + ' Special unit: ' + unit.name + '. ' + unit.desc);
        for (const a of champ.abilities) el('p', 'nation-ability', brief, a.name + ': ' + a.desc);
        sw.forEach((b, i) => setClass(b, 'on', MC.PLAYER_COLORS[i] === setup.color));
      }
      refresh();

      const option = (parent, title) => { const f = el('div', 'field', parent); el('label', null, f, title); return f; };
      segmented(option(right, 'Map size'), [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], () => setup.mapSize, (v) => { setup.mapSize = v; });
      segmented(option(right, 'Theatre'), [['meadow', 'Lowlands'], ['snow', 'Frozen'], ['desert', 'Desert'], ['islands', 'Islands']], () => setup.theme, (v) => { setup.theme = v; });
      segmented(option(right, 'War funds'), [[5000, '5,000'], [10000, '10,000'], [20000, '20,000'], [50000, '50,000']], () => setup.credits, (v) => { setup.credits = v; });
      const pair = el('div', 'field-pair', right);
      segmented(option(pair, 'Superweapons'), [[true, 'On'], [false, 'Off']], () => setup.superweapons, (v) => { setup.superweapons = v; });
      segmented(option(pair, 'Supply drops'), [[true, 'On'], [false, 'Off']], () => setup.crates, (v) => { setup.crates = v; });
      const seedRow = option(right, 'Map seed');
      const seed = el('input', 'seed', seedRow);
      seed.type = 'number'; seed.min = '1'; seed.value = setup.seed; seed.placeholder = 'Random';
      seed.addEventListener('input', () => { setup.seed = seed.value; });

      el('label', null, right, 'Hostiles');
      const list = el('div', 'opps', right);
      const add = btn('soft-btn small', right, '+ Add hostile', () => {
        setup.opponents.push({ nation: 'random', difficulty: 'normal' }); renderOpps();
      });
      function select(parent, options, value, onChange) {
        const s = el('select', null, parent);
        for (const [v, label] of options) { const o = el('option', null, s, label); o.value = v; }
        s.value = value;
        s.addEventListener('change', () => onChange(s.value));
        return s;
      }
      function renderOpps() {
        list.innerHTML = '';
        setup.opponents.forEach((o, i) => {
          const row = el('div', 'opp', list);
          el('span', 'opp-name', row, 'CPU ' + (i + 1));
          if (o.nation !== 'random' && !MC.NATIONS[o.nation]) o.nation = 'random';
          select(row, [['random', 'Random'], ...Object.values(MC.NATIONS).map((n) => [n.id, n.name])], o.nation, (v) => { o.nation = v; });
          select(row, [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], o.difficulty, (v) => { o.difficulty = v; });
          const x = btn('x', row, '×', () => { setup.opponents.splice(i, 1); renderOpps(); });
          x.disabled = setup.opponents.length <= 1;
          x.setAttribute('aria-label', 'remove opponent');
        });
        add.disabled = setup.opponents.length >= 7;
      }
      renderOpps();

      const foot = el('div', 'setup-foot', panel);
      btn('soft-btn', foot, 'Back', () => { leave(); wipe(); showMenu(); });
      btn('soft-btn', foot, 'How to play', () => showHelp(screen));
      btn('big-btn', foot, 'Deploy forces', () => {
        try { localStorage.setItem('mochi.setup', JSON.stringify(setup)); } catch (e) { /* ignore */ }
        wake();
        const ids = Object.keys(MC.NATIONS);
        const cfg = {
          faction: setup.faction, nation: setup.nation, color: setup.color, mapSize: setup.mapSize, theme: setup.theme,
          credits: setup.credits, superweapons: setup.superweapons, crates: setup.crates,
          seed: parseInt(setup.seed, 10) || 0,
          opponents: setup.opponents.map((o) => {
            const nation = MC.NATIONS[o.nation] ? o.nation : ids[Math.floor(Math.random() * ids.length)];
            return { nation, faction: MC.NATIONS[nation].faction, difficulty: o.difficulty };
          }),
        };
        leave();
        const card = loading(cfg.nation, cfg.color, cfg.opponents.map((o) => o.nation));
        host.innerHTML = '';
        setTimeout(() => {
          card.progress(0.55, 'Surveying the battlefield');
          setTimeout(() => {
            try { startCallback(cfg); card.done(500); }
            catch (e) {
              console.error(e);
              card.done();
              showMenu();
              const oops = el('div', 'shade', root());
              const box = el('div', 'dialog', oops);
              el('h2', null, box, 'Deployment failed');
              el('p', 'net-status error', box, 'The battle could not be started: ' + e.message);
              btn('big-btn', box, 'Back', () => oops.remove());
            }
          }, 350);
        }, 450);
      });
    }
  }

  const HELP = [
    ['Champion', [['Train at the barracks', 'One per commander; returns after falling'], ['Q / W', 'Abilities (W unlocks at level 3; with nothing selected W pans)'], ['Portrait', 'Click to select and find your champion']]],
    ['Mouse', [['Left click / drag', 'Select one / box select (Shift adds)'], ['Double click', 'All of that type on screen'], ['Right click', 'Move, attack, harvest, enter, capture, rally'], ['Middle drag, screen edge, arrows', 'Pan (WASD too when nothing is selected)'], ['Wheel', 'Zoom'], ['Minimap', 'Left: look there. Right: send units']]],
    ['Orders', [['A then click', 'Attack-move'], ['S', 'Stop'], ['G', 'Guard'], ['X', 'Scatter'], ['D', 'Deploy / redeploy'], ['U', 'Unload'], ['Ctrl + click', 'Force fire'], ['Shift + right click', 'Queue waypoints']]],
    ['Camera & groups', [['Ctrl + 1–9', 'Save group'], ['1–9 (twice)', 'Select group (and jump)'], ['T (twice)', 'Same type on screen (whole map)'], ['H', 'Jump to base'], ['Space', 'Jump to last alert'], ['Tab', 'Next build category'], ['Esc / P', 'Cancel / pause'], ['F1 or ?', 'This help']]],
    ['Building', [['Left click icon', 'Build; click again when READY to place'], ['Shift + click icon', 'Queue five'], ['Right click icon', 'Pause, right click again to cancel'], ['Double click factory', 'Make it the primary']]],
  ];
  // 'Basics' tab: the five steps of a match, how to win, what beats what, and a few habits worth having.
  const WB_STEPS = [
    ['Power', 'M13 2L4 14h7l-1 8 9-12h-7z', 'Build a Power Plant first. Without power your radar and defences go dark.'],
    ['Ore', 'M12 3l7 6-7 12L5 9zM5 9h14M9 9l3 12M15 9l-3 12', 'Build a Refinery. Harvesters mine ore and haul it home. Ore is your money.'],
    ['Troops', ICONS.infantry, 'A Barracks trains infantry. Cheap, quick, and good at holding ground.'],
    ['Armour', ICONS.vehicle, 'A War Factory builds tanks and harvesters. Add a second harvester early.'],
    ['Attack', ICONS.target, 'Group your army, then right-click the enemy. Send them together, not one by one.'],
  ];
  const WB_COUNTERS = [
    ['Infantry', 'Machine guns and flame shred troops. Tanks barely scratch them with a cannon.', 'Best against: nothing armoured'],
    ['Armour', 'Cannons and rockets break tanks and buildings. Infantry in numbers still hurt them.', 'Best against: vehicles, buildings'],
    ['Air', 'Fast and deadly against ground forces. Anti-air guns and missiles swat them down.', 'Best against: slow armour'],
  ];
  const WB_TIPS = [
    ['Space', 'jumps to the last alert, so you can see where you are being hit.'],
    ['H', 'returns to your base.'],
    ['Shift + click', 'a build icon to queue five.'],
    ['A + click', 'sends units attack-moving, so they fight on the way.'],
    ['Ctrl + 1–9', 'saves a group; press the number to bring it back.'],
  ];
  function wbIcon(d, parent) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'glyph'); s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', d); s.appendChild(p); parent.appendChild(s);
    return s;
  }
  function wbBasics(parent) {
    const pane = el('div', 'wb-basics', parent);
    const flow = el('ol', 'wb-flow', pane);
    WB_STEPS.forEach(([name, d, text], i) => {
      const li = el('li', 'wb-step', flow);
      li.style.setProperty('--i', i);
      const ic = el('span', 'wb-ico', li);
      wbIcon(d, ic);
      el('i', 'wb-num', ic, String(i + 1));
      el('b', null, li, name);
      el('p', null, li, text);
    });
    const row = el('div', 'wb-row', pane);
    const win = el('section', 'wb-card wb-win', row);
    el('h3', null, win, 'Winning');
    el('p', null, win, 'Destroy every enemy building and unit. Lose all of yours and the battle is over.');
    const ctr = el('section', 'wb-card', row);
    el('h3', null, ctr, 'Counters');
    for (const [n, t, best] of WB_COUNTERS) {
      const r = el('div', 'wb-counter', ctr);
      el('b', null, r, n);
      el('span', null, r, t);
      r.title = best;
    }
    const tips = el('section', 'wb-card', row);
    el('h3', null, tips, 'Tips');
    const ul = el('ul', 'wb-tips', tips);
    for (const [k, v] of WB_TIPS) { const li = el('li', null, ul); el('kbd', null, li, k); li.appendChild(document.createTextNode(' ' + v)); }
    return pane;
  }
  function showHelp(parent, onClose, startTab) {
    const shade = el('div', 'shade help-shade', parent);
    const box = el('div', 'dialog help', shade);
    const banner = el('div', 'help-banner', box);
    Art().mount(banner, 'norvale', { xAt: 0.82, frac: 0.78, footAt: 0.94 });
    el('h2', null, banner, 'Field manual');
    el('p', 'help-intro', banner, 'Harvest ore, hold the power grid, build your war machine and annihilate every enemy base.');
    const tabs = el('div', 'wb-tabs', box);
    tabs.setAttribute('role', 'tablist');
    const grid = el('div', 'help-grid', box);
    for (const [head, rows] of HELP) {
      const sec = el('section', null, grid);
      el('h3', null, sec, head);
      for (const [k, v] of rows) { const r = el('div', 'help-row', sec); el('kbd', null, r, k); el('span', null, r, v); }
    }
    const basics = wbBasics(box);
    const tabBtns = {};
    const pick = (which) => {
      for (const k in tabBtns) { setClass(tabBtns[k], 'on', k === which); tabBtns[k].setAttribute('aria-selected', k === which); }
      basics.style.display = which === 'basics' ? '' : 'none';
      grid.style.display = which === 'basics' ? 'none' : '';
    };
    tabBtns.basics = btn('wb-tab', tabs, 'Basics', () => pick('basics'));
    tabBtns.controls = btn('wb-tab', tabs, 'Controls', () => pick('controls'));
    for (const k in tabBtns) tabBtns[k].setAttribute('role', 'tab');
    pick(startTab === 'controls' ? 'controls' : 'basics');
    const close = () => { shade.remove(); if (onClose) onClose(); };
    btn('big-btn', box, 'Understood', close);
    return { close, node: shade };
  }

  /* ---------- in-game ---------- */
  function create(game, renderer, playerId) {
    const canvas = document.getElementById('game');
    const me = game.players[playerId] || game.players.find((p) => p.id === playerId);
    const host = root();
    host.innerHTML = '';
    document.body.classList.add('in-game');

    const view = { playerId, selected: new Set(), hoverId: null, dragRect: null, placing: null, targeting: null, markers: [], time: 0 };
    const ui = { view, paused: false, speed: settings.speed, update, destroy };
    applyAudio();
    audio('music', true);
    // tells the sound engine which army this is, so its music and announcer start with the match
    audio('handle', { type: 'matchStart' }, game, playerId, renderer.camera);

    const listeners = [];
    function on(target, type, fn, opts) { target.addEventListener(type, fn, opts); listeners.push([target, type, fn, opts]); }

    let destroyed = false;
    let mode = null;          // 'sell' | 'repair' | 'rally' | 'amove' | null
    let tab = 'building';
    let mouse = { x: 0, y: 0, cx: -1, cy: -1, over: false, inside: false };
    let drag = null;          // left button
    const scroll = { x: 0, y: 0 };
    let engineTimer = 0;
    let glide = null, glideReady = false; // where the camera is sliding to
    let zoomGoal = null;      // wheel zoom still being eased towards
    let pan = null;           // middle button
    const keys = new Set();
    const groups = {};
    let lastGroup = { n: null, t: 0 }, lastT = 0, lastClick = { t: 0, id: null };
    let lastAlert = null, baseIndex = 0;
    let shownCredits = me.credits, tickSound = 0;
    let slowTimer = 1, mapTimer = 1;
    let endShown = false, defeatShown = false;
    let help = null, pauseShade = null;

    /* ----- DOM ----- */
    const hud = el('div', 'hud', host);
    const side = el('aside', 'sidebar', hud);
    // on a phone the panel is a drawer: closed by default, opened with the Build button
    const closeDrawer = () => hud.classList.remove('drawer-open');
    btn('drawer-btn', hud, 'Build', () => hud.classList.toggle('drawer-open'));
    const myNation = MC.NATIONS[me.nation];
    hud.dataset.faction = myNation ? myNation.faction : me.faction;   // css/armies.css skins the HUD by army
    hud.dataset.nation = me.nation || '';
    if (myNation) {
      const plate = el('div', 'side-id', side);
      plate.style.setProperty('--tint', Art().accentOf(me.nation));
      plate.appendChild(Art().emblem(me.nation));
      const words = el('div', null, plate);
      el('b', null, words, myNation.name);
      el('small', null, words, MC.FACTIONS[myNation.faction].name);
    }
    const head = el('div', 'side-head', side);
    const credits = el('div', 'credits', head);
    el('i', 'funds-mark', credits, '$');
    const creditsText = el('span', null, credits, '0');
    const menuBtn = btn('round', head, undefined, () => togglePause());
    svg('menu', menuBtn);
    menuBtn.title = 'Menu (Esc)';

    const powerBox = el('div', 'power', side);
    const powerTrack = el('div', 'power-track', powerBox);
    const powerFill = el('div', 'power-fill', powerTrack);
    const powerMark = el('div', 'power-mark', powerTrack);
    const powerText = el('div', 'power-text', powerBox);

    const mapBox = el('div', 'minimap', side);
    const mini = el('canvas', null, mapBox);
    const mapOff = el('div', 'minimap-off', mapBox);
    svg('radar', el('div', 'dish', mapOff));
    el('div', null, mapOff, 'No signal. Build a radar.');

    const tools = el('div', 'tools', side);
    const toolBtns = {};
    for (const [id, label] of [['sell', 'Sell'], ['repair', 'Repair'], ['rally', 'Rally']]) {
      const b = btn('tool', tools, undefined, () => setMode(mode === id ? null : id));
      svg(id, b); el('span', null, b, label);
      toolBtns[id] = b;
    }

    const tabs = el('div', 'tabs', side);
    const tabBtns = {};
    for (const c of CATS) {
      const b = btn('tab', tabs, undefined, () => { tab = c; refreshSidebar(); });
      svg(c, b);
      el('span', 'tab-name', b, CAT_NAMES[c]);
      el('span', 'dot', b);
      tabBtns[c] = b;
    }
    const gridWrap = el('div', 'grid-wrap', side);
    const grid = el('div', 'grid', gridWrap);
    const gridEmpty = el('div', 'grid-empty', gridWrap);
    let gridSig = '', items = [];

    const supersBar = el('div', 'supers', hud);
    const enemySupers = el('div', 'enemy-supers', hud);
    let superSig = '', superBtns = [], enemySig = '', enemyRows = [];
    const timeText = el('div', 'clock', hud);
    const toasts = el('div', 'toasts', hud);
    const modeHint = el('div', 'mode-hint', hud);
    const selPanel = el('div', 'selection', hud);
    selPanel.style.display = 'none';
    let selSig = '', selRefs = null;
    const champBox = el('div', 'champion', hud);
    champBox.style.display = 'none';
    let champRefs = null;
    const tip = el('div', 'tooltip', hud);
    tip.style.display = 'none';
    let tipFor = null;

    /* ----- field advisor (js/coach.js) ----- */
    const coach = MC.Coach ? MC.Coach.create(game, playerId) : null;
    const coachCard = el('div', 'coach', hud);
    coachCard.style.display = 'none';
    const coachRing = el('div', 'coach-ring', hud);
    coachRing.style.display = 'none';
    el('i', 'coach-ring-a', coachRing); el('i', 'coach-ring-b', coachRing);
    const coachRingLabel = el('span', 'coach-ring-label', coachRing);
    const coachArrow = el('i', 'coach-ring-arrow', coachRing);
    let coachNow = null, coachSig = '', coachTarget = null, coachBar = null, coachFocus = null, coachFirst = true, coachTimer = 0, coachBell = 0;

    /* ----- queries ----- */
    const ent = (id) => game.entities.get(id);
    const alive = (e) => e && !e.dead;
    const mine = (e) => alive(e) && e.owner === playerId;
    const selection = () => [...view.selected].map(ent).filter(alive);
    const ownUnits = () => selection().filter((e) => e.owner === playerId && e.kind === 'unit');
    const ownBuildings = () => selection().filter((e) => e.owner === playerId && e.kind === 'building');
    const canSee = (e) => e.owner === playerId || !MC.canSee || MC.canSee(game, playerId, e);
    const cmd = (c) => MC.cmd(game, playerId, c);

    function onScreen(e) {
      const s = renderer.worldToScreen(e.x, e.y);
      return s.x >= 0 && s.y >= 0 && s.x <= canvas.clientWidth && s.y <= canvas.clientHeight;
    }
    function tilePx() {
      const a = renderer.worldToScreen(0, 0), b = renderer.worldToScreen(1, 0);
      return Math.max(4, Math.abs(b.x - a.x));
    }
    // Screen-space pick first (units are drawn standing up above their feet), then the tile under the cursor.
    function pick(px, py) {
      const t = tilePx();
      let best = null, bd = Infinity;
      for (const e of game.entities.values()) {
        if (e.dead || e.hidden || e.kind !== 'unit' || !canSee(e)) continue;
        const s = renderer.worldToScreen(e.x, e.y);
        const flying = e.def.move === 'air' ? (e.altitude === undefined ? 1 : e.altitude) : 0;
        const man = e.def.cat === 'infantry'; // people stand tall: accept clicks from boots to helmet
        const lift = s.y - t * (0.2 + flying * 0.8), dx = px - s.x;
        const dy = man ? py - Math.max(s.y - t * (0.75 + flying * 0.8), Math.min(lift + t * 0.05, py)) : py - lift;
        const d = Math.hypot(dx, dy) - (flying ? 1 : 0);
        if (d < Math.max(10, t * (man ? 0.36 : (e.def.radius || 0.3) + 0.2)) && d < bd) { bd = d; best = e; }
      }
      if (best) return best;
      const w = renderer.screenToWorld(px, py);
      const e = MC.entityAt(game, w.x, w.y);
      return e && !e.dead && !e.hidden && canSee(e) ? e : null;
    }

    /* ----- messages ----- */
    const recent = new Map();
    function toast(text, kind, key, cool, onClick) {
      const now = performance.now();
      key = key || text;
      if (recent.get(key) > now) return;
      recent.set(key, now + (cool || 2500));
      const t = el('div', 'toast ' + (kind || '') + (onClick ? ' ph-tap' : ''), toasts, text);
      if (onClick) t.addEventListener('click', () => { onClick(); t.remove(); });
      while (toasts.children.length > 5) toasts.firstChild.remove();
      setTimeout(() => {
        // fold the row away so the ones below slide up instead of jumping
        t.style.height = t.offsetHeight + 'px';
        void t.offsetHeight;
        t.classList.add('out');
      }, 4200);
      setTimeout(() => t.remove(), 4800);
    }
    const nameOf = (what) => (MC.DEFS[what] && MC.DEFS[what].name) || (MC.SUPERS[what] && MC.SUPERS[what].name) || what || '';
    function alertAt(ev) { if (ev.x !== undefined && ev.y !== undefined) lastAlert = { x: ev.x, y: ev.y }; }
    /* ----- placement feedback + actionable alerts (ph-) ----- */
    function phJump(ev) { return ev.x !== undefined && ev.y !== undefined ? () => glideTo(ev.x, ev.y) : null; }
    function phReason(p) { return MC.placeReason ? MC.placeReason(game, playerId, p.type, p.tx, p.ty) : ''; }
    function phNeed() {
      for (const c in me.queues) for (const it of me.queues[c]) {
        if (it.ready || it.onHold) continue;
        const d = MC.DEFS[it.type];
        if (d) return Math.ceil(MC.costFor(me.nation, it.type) * (1 - it.progress));
      }
      return 0;
    }
    const phTip = el('div', 'ph-tip', hud);
    phTip.style.display = 'none';
    let phInput = performance.now(), phNudgeT = 0, phNudged = 0, phLast = '';
    on(window, 'pointerdown', () => { phInput = performance.now(); });
    on(window, 'keydown', () => { phInput = performance.now(); });
    function phUpdateTip() {
      const p = view.placing;
      if (!p || !mouse.over || !mouse.inside || ui.paused) { if (phTip.style.display !== 'none') phTip.style.display = 'none'; return ''; }
      const why = p.ok ? '' : phReason(p);
      setText(phTip, p.ok ? 'Clear' : why || 'Cannot build here');
      setClass(phTip, 'bad', !p.ok);
      setClass(phTip, 'good', p.ok);
      phTip.style.display = '';
      phTip.style.left = (mouse.cx + 18) + 'px';
      phTip.style.top = (mouse.cy + 20) + 'px';
      return p.ok ? '' : why;
    }
    function phNudge(now) {
      if (!settings.hints || ui.paused || game.over || me.defeated || now - phNudgeT < 10000) return;
      phNudgeT = now;
      if (now - phInput < 25000 || now - phNudged < 60000 || view.placing) return;
      for (const [role, label, cat] of [['barracks', 'Barracks', 'infantry'], ['factory', 'Factory', 'vehicle']]) {
        const b = [...game.entities.values()].find((e) => mine(e) && e.kind === 'building' && e.def.role === role && e.buildAnim >= 1);
        if (!b || (me.queues[cat] || []).length) continue;
        const cheapest = Math.min(...Object.keys(MC.DEFS).filter((id) => MC.DEFS[id].cat === cat && MC.canProduce(game, playerId, id)).map((id) => MC.costFor(me.nation, id)));
        if (!(me.credits >= cheapest)) continue;
        phNudged = now;
        toast(label + ' is idle (click)', 'warn', 'idle' + role, 60000, () => { select([b], false); glideTo(b.x, b.y); });
        return;
      }
      if (game.time > 300) {
        const idle = [...game.entities.values()].filter((e) => mine(e) && e.kind === 'unit' && e.def.weapon && e.def.cat !== 'air' && e.order && e.order.type === 'idle');
        if (idle.length >= 3) { phNudged = now; toast(idle.length + ' units idle (click)', 'warn', 'idleunits', 90000, () => { select(idle, false); glideTo(idle[0].x, idle[0].y); }); }
      }
    }
    /* ----- recap tracking (read-only observer, UI layer only) ----- */
    const rec = { firstBarracks: null, firstFactory: null, firstDefence: null, firstRadar: null, firstPower2: null, powers: 0, firstAttack: null, peakArmy: 0, armySecs: 0, idleSecs: 0, lowPowerSecs: 0, peakCredits: 0, t: 0 };
    function recapBuilt(what) {
      const d = MC.DEFS[what]; if (!d) return;
      const t = game.time;
      if (d.role === 'barracks' && rec.firstBarracks === null) rec.firstBarracks = t;
      else if (d.role === 'factory' && rec.firstFactory === null) rec.firstFactory = t;
      else if (d.role === 'radar' && rec.firstRadar === null) rec.firstRadar = t;
      else if (d.cat === 'defense' && d.role !== 'wall' && rec.firstDefence === null) rec.firstDefence = t;
      else if (d.role === 'power' && ++rec.powers === 2) rec.firstPower2 = t;
    }
    function recapTick(dt) {
      if (game.over || me.defeated || ui.paused) return;
      rec.t += dt;
      if (me.lowPower) rec.lowPowerSecs += dt;
      if (me.credits > rec.peakCredits) rec.peakCredits = me.credits;
      if (rec.firstAttack === null && me.stats && me.stats.killed > 0) rec.firstAttack = game.time;
      if (rec.t - (rec.lastScan || 0) < 1) return;
      const span = rec.t - (rec.lastScan || 0); rec.lastScan = rec.t;
      let army = 0, idle = 0;
      for (const e of game.entities.values()) {
        if (e.owner !== playerId || e.kind !== 'unit' || e.dead || !e.def.weapon) continue;
        army++;
        if (e.order && e.order.type === 'idle' && !e.moving) idle++;
      }
      if (army > rec.peakArmy) rec.peakArmy = army;
      if (army >= 3) { rec.armySecs += span; rec.idleSecs += span * idle / army; }
    }
    function recapStats(win) {
      const s = me.stats || {};
      return Object.assign({}, rec, { win, time: game.time, built: s.built, lost: s.lost, killed: s.killed, earned: s.earned, credits: me.credits });
    }
    function handleEvent(ev) {
      audio('handle', ev, game, playerId, renderer.camera);
      if (coach) coach.note(ev);
      const own = ev.player === playerId;
      const who = game.players[ev.player];
      switch (ev.type) {
        case 'ready': if (own) toast(nameOf(ev.what) + ' ready for deployment', 'good'); break;
        case 'built': case 'trained': if (own) { alertAt(ev); if (ev.type === 'built') recapBuilt(ev.what); } break;
        case 'lost': if (own) { alertAt(ev); toast('Destroyed: ' + nameOf(ev.what), 'bad', 'lost' + ev.what, 5000, phJump(ev)); } break;
        case 'underAttack': if (own) { alertAt(ev); toast('UNDER ATTACK  (Space or click)', 'bad', 'atk', 8000, phJump(ev)); marker(ev.x, ev.y, 'attack'); } break;
        case 'captured': if (own) { alertAt(ev); toast('Captured ' + nameOf(ev.what), 'good', null, null, phJump(ev)); } break;
        case 'sold': if (own) toast('Sold ' + nameOf(ev.what)); break;
        case 'promoted': if (own) toast(nameOf(ev.what) + ' promoted', 'good', 'promo', 3000); break;
        case 'lowPower': if (own) toast('Power low: build a power plant', 'bad', 'power', 9000); break;
        case 'noFunds': if (own) { const need = phNeed(); toast(need ? 'Not enough credits ($' + need + ' needed)' : 'Not enough credits', 'bad', 'funds', 5000); } break;
        case 'cannotPlace': if (own) { const why = view.placing ? phReason(view.placing) : ''; toast(why ? 'Cannot build: ' + why : 'Cannot build there', 'bad', 'place', 1500); } break;
        case 'radarOn': if (own) toast('Radar online', 'good'); break;
        case 'radarOff': if (own) toast('Radar offline', 'bad'); break;
        case 'defeated': if (who) toast(own ? 'Your command has fallen' : who.name + ' eliminated', own ? 'bad' : 'good'); break;
        case 'superDetected': if (!own) { alertAt(ev); toast('Enemy superweapon detected: ' + nameOf(ev.super), 'warn'); } break;
        case 'superReady': if (own) toast(nameOf(ev.super) + ' armed', 'good'); else if (MC.SUPERS[ev.super] && MC.SUPERS[ev.super].major) toast('Enemy ' + nameOf(ev.super) + ' is armed', 'warn'); break;
        case 'superLaunched': if (!own) { alertAt(ev); toast('INCOMING: ' + nameOf(ev.super), 'bad'); } break;
        case 'crate': if (own) { alertAt(ev); toast('Supply drop recovered', 'good'); } break;
        case 'championDown': if (own) { alertAt(ev); toast(nameOf(ev.what) + ' has fallen', 'bad'); } break;
        case 'championRevived': if (own) { alertAt(ev); toast(nameOf(ev.what) + ' returns', 'good'); } break;
        case 'championLevel': if (own) toast(nameOf(ev.what) + ' gains a level', 'good', 'clvl', 2000); break;
      }
    }

    function marker(x, y, kind) {
      if (x === undefined) return;
      view.markers.push({ x, y, kind, t: 0 });
      if (view.markers.length > 24) view.markers.shift();
    }

    /* ----- modes ----- */
    function setMode(m) {
      mode = m;
      if (m) { view.placing = null; view.targeting = null; }
      for (const k in toolBtns) setClass(toolBtns[k], 'on', mode === k);
    }
    function cancelModes() {
      if (!mode && !view.placing && !view.targeting) return false;
      setMode(null); view.placing = null; view.targeting = null;
      return true;
    }
    function startPlacing(type) {
      setMode(null); view.targeting = null;
      view.placing = { type, tx: 0, ty: 0, ok: false };
      closeDrawer();
      sfx('select');
    }
    function startSuper(id) {
      closeDrawer();
      const s = me.supers[id];
      if (!s) return;
      if (!s.ready) { sfx('deny'); toast(MC.SUPERS[id].name + ' is still charging'); return; }
      setMode(null); view.placing = null;
      view.targeting = { super: id, x: 0, y: 0, radius: MC.SUPERS[id].radius, from: null };
      sfx('select');
    }
    /* ----- champion ----- */
    const champEnt = () => { const c = me.champion; const e = c && c.entityId ? ent(c.entityId) : null; return alive(e) ? e : null; };
    function useAbility(slot) {
      const e = champEnt();
      if (!e || e.hidden) { sfx('deny'); return; }
      const a = e.def.abilities[slot];
      if (slot === 1 && e.level < 3) { sfx('deny'); toast(a.name + ' unlocks at level 3', '', 'ablock', 1500); return; }
      if (e.cds[slot] > 0) { sfx('deny'); toast(a.name + ' is recharging', '', 'abcd', 1200); return; }
      if (!a.range) { if (cmd({ type: 'ability', ids: [e.id], slot, x: e.x, y: e.y })) sfx('select'); else sfx('deny'); return; }
      setMode(null); view.placing = null;
      view.targeting = { ability: slot, name: a.name, id: e.id, x: 0, y: 0, radius: a.radius, from: null };
      sfx('select');
    }
    function focusChampion() {
      const e = champEnt();
      if (!e || e.hidden) return;
      select([e]);
      glideTo(e.x, e.y);
    }
    function refreshChampion() {
      const c = me.champion;
      if (!c) { champBox.style.display = 'none'; champRefs = null; return; }
      const def = MC.DEFS[c.type];
      if (!champRefs) {
        champBox.innerHTML = '';
        champBox.style.display = '';
        const face = btn('champ-face', champBox, undefined, focusChampion);
        icon(el('canvas', null, face), c.type, 60, me.color, me.nation);
        const level = el('b', 'champ-level', face), down = el('span', 'champ-down', face);
        const info = el('div', 'champ-info', champBox);
        el('b', 'champ-name', info, def.name);
        const hp = el('i', null, el('div', 'hp', info));
        const xp = el('i', null, el('div', 'champ-xp', info));
        const row = el('div', 'champ-abilities', info);
        const abil = def.abilities.map((a, slot) => {
          const b = btn('ability', row, undefined, () => useAbility(slot));
          el('kbd', null, b, slot ? 'W' : 'Q');
          el('span', null, b, a.name);
          const cd = el('em', null, b);
          b.title = a.desc + ' Cooldown ' + a.cd + 's.' + (slot ? ' Unlocks at level 3.' : '');
          return { b, cd };
        });
        champRefs = { face, level, down, hp, xp, abil };
      }
      const e = champEnt(), r = champRefs;
      setClass(champBox, 'dead', !e);
      setText(r.level, 'Lv ' + (e ? e.level : c.level));
      setText(r.down, e ? '' : String(Math.ceil(c.reviveIn)));
      r.hp.style.width = (e ? clamp(e.hp / e.maxHp, 0, 1) * 100 : 0) + '%';
      r.xp.style.width = (e ? clamp(e.xp, 0, 1) * 100 : 0) + '%';
      r.abil.forEach(({ b, cd }, slot) => {
        const locked = !e || (slot === 1 && e.level < 3);
        const left = e ? e.cds[slot] : 0;
        setClass(b, 'locked', locked);
        setClass(b, 'cooling', !locked && left > 0);
        setText(cd, !e ? '' : locked ? 'Lv 3' : left > 0 ? Math.ceil(left) + 's' : 'READY');
      });
      if (view.targeting && view.targeting.ability !== undefined && (!e || e.id !== view.targeting.id)) view.targeting = null;
    }
    function updateHoverModes() {
      if (!view.placing && !view.targeting) return;
      const w = renderer.screenToWorld(mouse.x, mouse.y);
      if (view.placing) {
        const p = view.placing, size = MC.DEFS[p.type].size;
        p.tx = Math.round(w.x - size[0] / 2);
        p.ty = Math.round(w.y - size[1] / 2);
        p.ok = !!MC.canPlace(game, playerId, p.type, p.tx, p.ty);
      }
      if (view.targeting) { view.targeting.x = w.x; view.targeting.y = w.y; }
    }

    /* ----- selection ----- */
    function select(list, add) {
      if (!add) view.selected.clear();
      for (const e of list) view.selected.add(e.id);
      if (list.length) sfx('select');
      refreshSelection();
    }
    function sameType(types, everywhere) {
      return [...game.entities.values()].filter((e) => mine(e) && !e.hidden && types.has(e.type) && (everywhere || onScreen(e)));
    }
    function boxSelect(r, add) {
      const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
      const t = tilePx();
      const inside = [...game.entities.values()].filter((e) => {
        if (!mine(e) || e.hidden) return false;
        const s = renderer.worldToScreen(e.x, e.y);
        const lift = e.def.move === 'air' ? t : t * 0.2;
        return s.x >= x0 && s.x <= x1 && s.y - lift >= y0 && s.y - lift <= y1;
      });
      let units = inside.filter((e) => e.kind === 'unit');
      // Harvesters stay out of an army box.
      if (units.some((e) => !e.def.harvester)) units = units.filter((e) => !e.def.harvester);
      select(units.length ? units : inside.slice(0, 1), add);
    }

    /* ----- orders ----- */
    function order(px, py, ev) {
      const w = renderer.screenToWorld(px, py);
      orderAt(w.x, w.y, pick(px, py), ev);
    }
    function orderAt(x, y, target, ev) {
      const units = ownUnits();
      const queued = !!(ev && ev.shiftKey), force = !!(ev && (ev.ctrlKey || ev.metaKey));
      if (!units.length) {
        const blds = ownBuildings();
        let any = false;
        for (const b of blds) any = cmd({ type: 'rally', targetId: b.id, x, y }) || any;
        if (any) { marker(x, y, 'rally'); sfx('move'); }
        return;
      }
      const ids = units.map((e) => e.id);
      let kind = 'move', ok = false;
      if (force) {
        kind = 'attack';
        ok = target ? cmd({ type: 'attack', ids, targetId: target.id, force: true }) : cmd({ type: 'forceFire', ids, x, y });
      } else if (target) {
        const enemy = target.owner >= 0 && MC.isEnemy(game, playerId, target.owner);
        const d = target.def, building = target.kind === 'building';
        // Mirrors the sim's enter rules, so one click can split a mixed group.
        const enters = (u) => {
          if (u.id === target.id) return false;
          const od = u.def;
          if (building) {
            if (od.engineer) return enemy ? target.owner >= 0 || !!d.capturable : (target.owner !== playerId && !!d.capturable) || (target.owner >= 0 && target.hp < target.maxHp);
            if (od.spy) return enemy;
            if (d.garrison && od.canGarrison) return !enemy;
            if (target.owner !== playerId || od.cat === 'infantry') return false;
            return (od.harvester && d.role === 'refinery') || (d.repairs && od.cat === 'vehicle') || (d.role === 'shipyard' && od.cat === 'naval');
          }
          if (od.spy) return enemy && d.cat === 'infantry';
          if (!d.transport || target.owner !== playerId || od.move === 'air') return false;
          return d.move === 'hover' ? od.cat !== 'air' && od.cat !== 'naval' : od.cat === 'infantry';
        };
        const inside = units.filter(enters).map((e) => e.id);
        const rest = units.filter((e) => !enters(e) && e.id !== target.id);
        if (inside.length) { ok = cmd({ type: 'enter', ids: inside, targetId: target.id }); kind = enemy ? 'attack' : 'enter'; }
        if (rest.length) {
          const restIds = rest.map((e) => e.id);
          if (enemy) { ok = cmd({ type: 'attack', ids: restIds, targetId: target.id }) || ok; kind = 'attack'; }
          else ok = cmd({ type: 'move', ids: restIds, x, y, queued }) || ok;
        }
      } else {
        const map = game.map, i = Math.floor(y) * map.width + Math.floor(x);
        const ore = map.ore[i] > 0 && (!me.explored || me.explored[i]);
        const harvesters = ore ? units.filter((e) => e.def.harvester).map((e) => e.id) : [];
        const rest = ids.filter((id) => !harvesters.includes(id));
        if (harvesters.length) { ok = cmd({ type: 'harvest', ids: harvesters, x, y }); kind = 'harvest'; }
        if (rest.length) ok = cmd({ type: 'move', ids: rest, x, y, queued }) || ok;
      }
      if (ok) { marker(x, y, kind); sfx('move'); } else sfx('deny');
    }
    function attackMove(x, y, queued) {
      const ids = ownUnits().map((e) => e.id);
      if (ids.length && cmd({ type: 'attackMove', ids, x, y, queued })) { marker(x, y, 'attack'); sfx('move'); } else sfx('deny');
    }
    function simple(type) {
      const list = type === 'deploy' || type === 'unload' || type === 'stop' ? selection().filter(mine) : ownUnits();
      if (!list.length) return;
      if (cmd({ type, ids: list.map((e) => e.id) })) sfx('move'); else sfx('deny');
    }

    function leftClick(px, py, ev) {
      const w = renderer.screenToWorld(px, py);
      if (view.placing) {
        updateHoverModes();
        const p = view.placing;
        if (p.ok && cmd({ type: 'place', what: p.type, x: p.tx, y: p.ty })) {
          sfx('place');
          const q = me.queues[MC.DEFS[p.type].cat];
          if (!q.some((i) => i.type === p.type && i.ready)) view.placing = null;
          refreshSidebar();
        } else { sfx('deny'); toast('Cannot build there', 'bad', 'place', 1500); }
        return;
      }
      if (view.targeting && view.targeting.ability !== undefined) {
        const t = view.targeting;
        if (cmd({ type: 'ability', ids: [t.id], slot: t.ability, x: w.x, y: w.y })) { view.targeting = null; marker(w.x, w.y, 'attack'); sfx('move'); }
        else { sfx('deny'); view.targeting = null; }
        return;
      }
      if (view.targeting) {
        const t = view.targeting;
        if (MC.SUPERS[t.super].twoPoint && !t.from) { t.from = { x: w.x, y: w.y }; marker(w.x, w.y, 'rally'); sfx('select'); return; }
        const c = t.from ? { type: 'super', super: t.super, x: t.from.x, y: t.from.y, x2: w.x, y2: w.y } : { type: 'super', super: t.super, x: w.x, y: w.y };
        if (cmd(c)) view.targeting = null; else { sfx('deny'); t.from = null; }
        return;
      }
      const hit = pick(px, py);
      if (mode === 'sell' || mode === 'repair') {
        if (hit && mine(hit) && hit.kind === 'building' && cmd({ type: mode, targetId: hit.id })) sfx(mode === 'sell' ? 'cash' : 'select');
        else sfx('deny');
        return;
      }
      if (mode === 'rally') {
        if (ownBuildings().length && !(hit && mine(hit) && hit.kind === 'building')) {
          for (const b of ownBuildings()) cmd({ type: 'rally', targetId: b.id, x: w.x, y: w.y });
          marker(w.x, w.y, 'rally'); sfx('move'); setMode(null);
        } else if (hit && mine(hit) && hit.kind === 'building') select([hit]);
        return;
      }
      if (mode === 'amove') { attackMove(w.x, w.y, ev.shiftKey); if (!ev.shiftKey) setMode(null); return; }
      if ((ev.ctrlKey || ev.metaKey) && ownUnits().length) { orderAt(w.x, w.y, hit, ev); return; }

      const now = performance.now();
      if (hit) {
        const dbl = lastClick.id === hit.id && now - lastClick.t < 350;
        lastClick = { id: hit.id, t: now };
        if (dbl && mine(hit)) {
          if (hit.kind === 'building' && (hit.def.produces || hit.def.alsoProduces)) {
            if (cmd({ type: 'primary', targetId: hit.id })) toast('Primary ' + hit.def.name + ' set', 'good');
          }
          select(sameType(new Set([hit.type])), ev.shiftKey);
        } else if (ev.shiftKey && mine(hit)) {
          if (view.selected.has(hit.id)) { view.selected.delete(hit.id); refreshSelection(); }
          else select([hit], true);
        } else select([hit]);
      } else if (!ev.shiftKey) { lastClick.id = null; select([]); }
    }

    function rightClick(px, py, ev) {
      if (cancelModes()) return;
      order(px, py, ev);
    }

    /* ----- pointer ----- */
    function local(ev) {
      const r = canvas.getBoundingClientRect();
      return { x: ev.clientX - r.left, y: ev.clientY - r.top };
    }
    function track(ev) {
      const p = local(ev);
      mouse = { x: p.x, y: p.y, cx: ev.clientX, cy: ev.clientY, over: ev.target === canvas, inside: true };
    }
    let lastTouch = 0;
    const synthetic = () => performance.now() - lastTouch < 700; // mouse events the browser fakes after touches
    on(canvas, 'mousedown', (ev) => {
      if (synthetic()) return;
      ev.preventDefault();
      track(ev);
      if (ui.paused || game.over) return;
      if (ev.button === 0) drag = { x0: mouse.x, y0: mouse.y, moved: false };
      else if (ev.button === 1) pan = { x: ev.clientX, y: ev.clientY };
      else if (ev.button === 2) rightClick(mouse.x, mouse.y, ev);
    });
    on(window, 'mousemove', (ev) => {
      if (synthetic()) return;
      track(ev);
      if (pan) { renderer.pan(pan.x - ev.clientX, pan.y - ev.clientY); pan = { x: ev.clientX, y: ev.clientY }; }
      if (drag) {
        if (!drag.moved && Math.hypot(mouse.x - drag.x0, mouse.y - drag.y0) > 6) drag.moved = true;
        if (drag.moved && !view.placing && !view.targeting && !mode) view.dragRect = { x0: drag.x0, y0: drag.y0, x1: mouse.x, y1: mouse.y };
      }
    });
    on(window, 'mouseup', (ev) => {
      if (synthetic()) return;
      if (ev.button === 1) pan = null;
      if (ev.button !== 0 || !drag) return;
      const d = drag; drag = null;
      const rect = view.dragRect; view.dragRect = null;
      if (ui.paused || game.over) return;
      const p = local(ev);
      if (rect) boxSelect(rect, ev.shiftKey);
      else if (!d.moved || view.placing || view.targeting || mode) leftClick(p.x, p.y, ev);
    });
    on(document, 'mouseleave', () => { mouse.inside = false; });
    on(window, 'contextmenu', (ev) => ev.preventDefault());
    on(canvas, 'auxclick', (ev) => ev.preventDefault());
    function zoomAt(px, py, factor) {
      const cam = renderer.camera;
      const before = renderer.screenToWorld(px, py);
      cam.zoom = clamp(cam.zoom * factor, 0.45, 2.4);
      const after = renderer.screenToWorld(px, py);
      cam.x += before.x - after.x;
      cam.y += before.y - after.y;
    }
    on(canvas, 'touchstart', closeDrawer, { passive: true });
    on(canvas, 'wheel', (ev) => {
      ev.preventDefault();
      const p = local(ev);
      const from = zoomGoal ? zoomGoal.z : renderer.camera.zoom;
      zoomGoal = { x: p.x, y: p.y, z: clamp(from * Math.exp(-clamp(ev.deltaY, -200, 200) * 0.0016), 0.45, 2.4) };
    }, { passive: false });

    /* ----- touch: tap selects/orders, drag pans, pinch zooms, long press deselects ----- */
    let touch = null;
    on(canvas, 'touchstart', (ev) => {
      ev.preventDefault(); lastTouch = performance.now();
      const a = local(ev.touches[0]);
      if (ev.touches.length === 1) touch = { x: a.x, y: a.y, sx: a.x, sy: a.y, moved: false, t: lastTouch, dist: 0 };
      else if (touch) {
        const b = local(ev.touches[1]);
        touch.dist = Math.hypot(a.x - b.x, a.y - b.y); touch.moved = true;
      }
      mouse = { x: a.x, y: a.y, cx: -1, cy: -1, over: true, inside: false };
    }, { passive: false });
    on(canvas, 'touchmove', (ev) => {
      ev.preventDefault(); lastTouch = performance.now();
      if (!touch) return;
      const a = local(ev.touches[0]);
      if (ev.touches.length > 1) {
        const b = local(ev.touches[1]);
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (touch.dist > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, dist / touch.dist);
        touch.dist = dist;
        return;
      }
      if (Math.hypot(a.x - touch.sx, a.y - touch.sy) > 10) touch.moved = true;
      if (touch.moved && !view.placing && !view.targeting) renderer.pan(touch.x - a.x, touch.y - a.y);
      touch.x = a.x; touch.y = a.y; mouse.x = a.x; mouse.y = a.y;
    }, { passive: false });
    on(canvas, 'touchend', (ev) => {
      ev.preventDefault(); lastTouch = performance.now();
      if (!touch || ev.touches.length) return;
      const t = touch; touch = null;
      if (ui.paused || game.over) return;
      if (view.placing || view.targeting) { mouse.x = t.x; mouse.y = t.y; leftClick(t.x, t.y, ev); return; }
      if (t.moved) return;
      if (performance.now() - t.t > 500) { cancelModes(); select([]); return; }
      const hit = pick(t.x, t.y);
      const units = ownUnits();
      if (!mode && units.length && !(hit && mine(hit) && !hit.def.transport && !hit.def.garrison)) order(t.x, t.y, ev);
      else leftClick(t.x, t.y, ev);
    }, { passive: false });

    /* ----- minimap ----- */
    let miniDrag = false;
    function miniWorld(ev) {
      const r = mini.getBoundingClientRect();
      return renderer.minimapToWorld(mini, clamp(ev.clientX - r.left, 0, r.width), clamp(ev.clientY - r.top, 0, r.height), game);
    }
    on(mini, 'pointerdown', (ev) => {
      ev.preventDefault();
      if (!me.radar) return;
      const w = miniWorld(ev);
      if (ev.button === 2) orderAt(w.x, w.y, null, ev);
      else if (ev.button === 0) {
        if (view.targeting) {
          const s = renderer.worldToScreen(w.x, w.y);
          leftClick(s.x, s.y, ev);
        } else if (mode === 'amove') { attackMove(w.x, w.y, ev.shiftKey); setMode(null); }
        else { miniDrag = true; glide = null; renderer.centerOn(w.x, w.y); }
      }
      mapTimer = 1;
    });
    on(window, 'pointermove', (ev) => { if (miniDrag) { const w = miniWorld(ev); renderer.centerOn(w.x, w.y); mapTimer = 1; } });
    on(window, 'pointerup', () => { miniDrag = false; });

    /* ----- keyboard ----- */
    function glideTo(x, y, now) {
      if (now) { glide = null; renderer.centerOn(x, y); } else glide = { x, y, t: 0 };
    }
    function jumpHome() {
      const blds = [...game.entities.values()].filter((e) => mine(e) && e.kind === 'building');
      let list = blds.filter((e) => e.def.role === 'hq');
      if (!list.length) list = blds;
      if (!list.length) list = [...game.entities.values()].filter(mine);
      if (!list.length) return;
      const e = list[baseIndex++ % list.length];
      glideTo(e.x, e.y, !glideReady);
      glideReady = true;
    }
    function groupKey(n, ev) {
      if (ev.ctrlKey || ev.metaKey) {
        groups[n] = selection().filter(mine).map((e) => e.id);
        if (groups[n].length) toast('Squad ' + n + ' assigned', '', 'grp' + n, 800);
        return;
      }
      const list = (groups[n] || []).map(ent).filter((e) => mine(e) && !e.hidden);
      if (!list.length) return;
      const now = performance.now();
      select(list, ev.shiftKey);
      if (lastGroup.n === n && now - lastGroup.t < 400) {
        glideTo(list.reduce((s, e) => s + e.x, 0) / list.length, list.reduce((s, e) => s + e.y, 0) / list.length);
      }
      lastGroup = { n, t: now };
    }
    function selectSameType() {
      const types = new Set(selection().filter(mine).map((e) => e.type));
      if (!types.size) return;
      const now = performance.now();
      select(sameType(types, now - lastT < 450));
      lastT = now;
    }
    on(window, 'keydown', (ev) => {
      const tag = ev.target && ev.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT') { if (ev.key !== 'Escape') return; ev.target.blur(); }
      const code = ev.code;
      if (code === 'Escape' || code === 'KeyP') {
        ev.preventDefault();
        if (ev.repeat) return;
        if (help) { help.close(); return; }
        if (ui.paused) { togglePause(false); return; }
        if (code === 'Escape') {
          if (cancelModes()) return;
          if (view.selected.size) { select([]); return; }
        }
        togglePause(true);
        return;
      }
      if (code === 'F1' || ev.key === '?') { ev.preventDefault(); if (!help) openHelp(); return; }
      if (ui.paused || game.over) return;
      const digit = /^(Digit|Numpad)([1-9])$/.exec(code);
      if (digit) { ev.preventDefault(); groupKey(Number(digit[2]), ev); return; }
      if (code.startsWith('Arrow')) { ev.preventDefault(); keys.add(code); return; }
      if (code === 'Space') { ev.preventDefault(); if (lastAlert) glideTo(lastAlert.x, lastAlert.y); else jumpHome(); return; }
      if (code === 'Tab') {
        ev.preventDefault();
        const open = CATS.filter((c) => !tabBtns[c].classList.contains('locked'));
        if (open.length) tab = open[(open.indexOf(tab) + (ev.shiftKey ? open.length - 1 : 1)) % open.length];
        refreshSidebar();
        return;
      }
      if (ev.ctrlKey || ev.metaKey) { if (code === 'KeyA' || code === 'KeyS' || code === 'KeyD') ev.preventDefault(); return; }
      if (ev.altKey) return;
      const units = ownUnits().length;
      if (!units && /^Key[WASD]$/.test(code) && !(code === 'KeyD' && ownBuildings().length)) { keys.add(code); return; }
      if (ev.repeat) return;
      if (code === 'KeyQ' || (code === 'KeyW' && champEnt())) { useAbility(code === 'KeyQ' ? 0 : 1); return; }
      switch (code) {
        case 'KeyA': if (units) setMode('amove'); break;
        case 'KeyS': simple('stop'); break;
        case 'KeyG': simple('guard'); break;
        case 'KeyX': simple('scatter'); break;
        case 'KeyD': simple('deploy'); break;
        case 'KeyU': simple('unload'); break;
        case 'KeyT': selectSameType(); break;
        case 'KeyH': jumpHome(); break;
      }
    });
    on(window, 'keyup', (ev) => keys.delete(ev.code));
    on(window, 'blur', () => { keys.clear(); pan = null; drag = null; view.dragRect = null; mouse.inside = false; });
    on(document, 'visibilitychange', () => { if (document.hidden && !game.over && !ui.paused) togglePause(true); });

    function moveCamera(dt) {
      let dx = 0, dy = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) dx -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) dx += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) dy -= 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) dy += 1;
      if (settings.edge && mouse.inside && mouse.cx >= 0 && !drag && !pan && document.hasFocus()) {
        const m = 6;
        if (mouse.cx <= m) dx -= 1; else if (mouse.cx >= window.innerWidth - m - 1) dx += 1;
        if (mouse.cy <= m) dy -= 1; else if (mouse.cy >= window.innerHeight - m - 1) dy += 1;
      }
      // ease in and out instead of starting and stopping dead
      const k = 1 - Math.exp(-dt * 14);
      scroll.x += (clamp(dx, -1, 1) * 900 - scroll.x) * k;
      scroll.y += (clamp(dy, -1, 1) * 900 - scroll.y) * k;
      if (Math.abs(scroll.x) > 2 || Math.abs(scroll.y) > 2) renderer.pan(scroll.x * dt, scroll.y * dt);
      // any steering by hand ends a glide; so does time, in case the map edge holds the camera back
      if (glide && (dx || dy || pan || zoomGoal)) glide = null;
      if (glide) {
        const cam = renderer.camera, q = 1 - Math.exp(-dt * 11);
        glide.t += dt;
        renderer.centerOn(cam.x + (glide.x - cam.x) * q, cam.y + (glide.y - cam.y) * q);
        if (glide.t > 0.6 || Math.hypot(glide.x - cam.x, glide.y - cam.y) < 0.05) glide = null;
      }
      if (zoomGoal) {
        const cam = renderer.camera;
        let next = cam.zoom * Math.pow(zoomGoal.z / cam.zoom, 1 - Math.exp(-dt * 16));
        if (Math.abs(next - zoomGoal.z) < 0.004) next = zoomGoal.z;
        zoomAt(zoomGoal.x, zoomGoal.y, next / cam.zoom);
        if (next === zoomGoal.z) zoomGoal = null;
      }
    }

    /* ----- sidebar ----- */
    function categoryTypes() {
      const avail = MC.available(game, playerId);
      for (const c of CATS) {
        const list = avail[c] || (avail[c] = []);
        for (const i of me.queues[c] || []) if (!list.includes(i.type)) list.push(i.type);
      }
      return avail;
    }
    function itemClick(type, ev) {
      if (ui.paused || game.over) return;
      const d = MC.DEFS[type], q = me.queues[d.cat];
      const entry = q.find((i) => i.type === type);
      const placed = d.kind === 'building';
      if (placed && entry && entry.ready) { startPlacing(type); return; }
      const times = ev.shiftKey && !placed ? 5 : 1;
      let ok = false;
      for (let i = 0; i < times; i++) ok = cmd({ type: 'produce', what: type }) || ok;
      if (ok) sfx('click'); else { sfx('deny'); if (placed && q.length) toast('Already building something there', '', 'busy', 1500); }
      refreshSidebar();
    }
    function itemCancel(type) {
      if (ui.paused || game.over) return;
      const q = me.queues[MC.DEFS[type].cat];
      const at = q.findIndex((i) => i.type === type);
      if (at < 0) return;
      const entry = q[at];
      const hold = at === 0 && !entry.onHold && !entry.ready;
      if (cmd({ type: hold ? 'hold' : 'cancel', what: type })) sfx('click');
      if (view.placing && view.placing.type === type && !hold) view.placing = null;
      refreshSidebar();
    }
    function buildGrid(types) {
      grid.innerHTML = '';
      items = types.map((type) => {
        const d = MC.DEFS[type];
        const b = el('button', 'item', grid);
        b.type = 'button';
        const art = el('canvas', 'item-art', b);
        icon(art, type, 64, me.color, me.nation);
        const shade = el('div', 'item-shade', b);
        const status = el('div', 'item-status', b);
        const count = el('div', 'item-count', b);
        el('div', 'item-name', b, d.name);
        el('div', 'item-cost', b, String(MC.costFor(me.nation, type)));
        b.addEventListener('click', (ev) => { b.blur(); itemClick(type, ev); });
        b.addEventListener('contextmenu', (ev) => { ev.preventDefault(); itemCancel(type); });
        b.addEventListener('mouseenter', () => showTip(type, b));
        b.addEventListener('mouseleave', hideTip);
        return { type, b, shade, status, count };
      });
    }
    function refreshSidebar() {
      const avail = categoryTypes();
      for (const c of CATS) {
        const b = tabBtns[c];
        setClass(b, 'locked', !avail[c].length);
        setClass(b, 'ready', (me.queues[c] || []).some((i) => i.ready));
        setClass(b, 'busy', (me.queues[c] || []).length > 0);
      }
      if (!avail[tab].length) tab = CATS.find((c) => avail[c].length) || 'building';
      const hintCat = coachTarget ? (coachTarget.type ? MC.DEFS[coachTarget.type].cat : coachTarget.cat) : null;
      for (const c of CATS) setClass(tabBtns[c], 'nudge', hintCat === c && tab !== c);
      for (const c of CATS) setClass(tabBtns[c], 'on', c === tab);
      const sig = tab + ':' + avail[tab].join();
      if (sig !== gridSig) { gridSig = sig; hideTip(); buildGrid(avail[tab]); }
      setText(gridEmpty, items.length ? '' : (avail[tab].length ? '' : 'Deploy your command vehicle (D) or build more to unlock.'));
      updateItems();
    }
    function updateItems() {
      const q = me.queues[tab] || [];
      for (const it of items) {
        let n = 0, entry = null, at = -1;
        for (let i = 0; i < q.length; i++) if (q[i].type === it.type) { n++; if (!entry) { entry = q[i]; at = i; } }
        const p = entry ? (entry.ready ? 1 : entry.progress || 0) : 0;
        const ang = Math.round(p * 360);
        const shadeOn = !!entry && !entry.ready;
        if (it.ang !== ang || it.shadeOn !== shadeOn) {
          it.ang = ang; it.shadeOn = shadeOn;
          it.shade.style.background = shadeOn ? `conic-gradient(transparent ${ang}deg, rgba(6,8,10,.72) ${ang}deg)` : 'none';
        }
        const status = !entry ? '' : entry.ready ? 'READY' : entry.onHold ? 'HOLD' : at === 0 ? Math.floor(p * 100) + '%' : 'QUEUED';
        setText(it.status, status);
        setText(it.count, n > 1 ? '×' + n : '');
        setClass(it.b, 'ready', entry && entry.ready);
        setClass(it.b, 'active', !!entry);
        const can = MC.canProduce(game, playerId, it.type);
        const blocked = !can || (MC.DEFS[it.type].kind === 'building' && !entry && q.length > 0);
        setClass(it.b, 'dim', blocked);
        setClass(it.b, 'nudge', !!coachTarget && coachTarget.type === it.type);
      }
    }
    function showTip(type, anchor) {
      const d = MC.DEFS[type];
      tipFor = type;
      tip.innerHTML = '';
      el('b', null, tip, d.name);
      const meta = el('div', 'tip-meta', tip);
      el('span', 'tip-cost', meta, '$' + MC.costFor(me.nation, type));
      if (d.power) el('span', d.power > 0 ? 'tip-good' : 'tip-bad', meta, (d.power > 0 ? '+' : '') + d.power + ' power');
      el('span', null, meta, Math.round(d.hp) + ' hp');
      if (d.desc) el('p', null, tip, d.desc);
      else if (d.super) el('p', null, tip, MC.SUPERS[d.super].desc);
      else if (d.weapon) {
        const w = MC.WEAPONS[d.weapon];
        el('p', null, tip, w.air && w.ground ? 'Hits ground and air.' : w.air ? 'Hits air only.' : 'Hits ground targets.');
      }
      if (MC.Counters) {
        const role = MC.Counters.roleLine(type);
        if (role) el('p', 'cnt-role', tip, role);
        const chips = MC.Counters.chipRow(type, document);
        if (chips) tip.appendChild(chips);
      }
      el('small', null, tip, d.kind === 'building' ? 'Click: build / place · Right click: hold, cancel' : 'Click: train · Shift: ×5 · Right click: hold, cancel');
      tip.style.display = 'block';
      const r = anchor.getBoundingClientRect(), s = side.getBoundingClientRect();
      tip.style.right = (window.innerWidth - s.left + 8) + 'px';
      tip.style.top = clamp(r.top, 8, window.innerHeight - tip.offsetHeight - 8) + 'px';
    }
    function hideTip() { tipFor = null; tip.style.display = 'none'; }

    /* ----- super powers ----- */
    function refreshSupers() {
      const ids = Object.keys(me.supers || {});
      const sig = ids.join();
      if (sig !== superSig) {
        superSig = sig;
        supersBar.innerHTML = '';
        superBtns = ids.map((id) => {
          const b = btn('super', supersBar, undefined, () => startSuper(id));
          icon(el('canvas', 'super-glyph', b), id, 34, me.color);
          const text = el('span', 'super-text', b);
          el('b', null, text, MC.SUPERS[id].name);
          const t = el('small', null, text);
          const bar = el('i', 'super-bar', b);
          b.title = MC.SUPERS[id].desc;
          return { id, b, t, bar };
        });
      }
      for (const s of superBtns) {
        const st = me.supers[s.id];
        if (!st) continue;
        const paused = !st.ready && me.lowPower && s.id !== 'paradrop';
        setText(s.t, st.ready ? 'READY' : clock((1 - st.charge) * MC.SUPERS[s.id].charge) + (paused ? ' · NO POWER' : ''));
        const w = Math.round(st.charge * 100) + '%';
        if (s.bar._w !== w) { s.bar._w = w; s.bar.style.width = w; }
        setClass(s.b, 'ready', st.ready);
      }
      if (view.targeting && view.targeting.ability === undefined && !(me.supers[view.targeting.super] || {}).ready) view.targeting = null;

      const rivals = [];
      for (const p of game.players) {
        if (p.id === playerId || p.defeated || p.team === me.team) continue;
        for (const id in p.supers || {}) if (MC.SUPERS[id] && MC.SUPERS[id].major) rivals.push({ p, id });
      }
      const esig = rivals.map((r) => r.p.id + r.id).join();
      if (esig !== enemySig) {
        enemySig = esig;
        enemySupers.innerHTML = '';
        enemyRows = rivals.map((r) => {
          const row = el('div', 'enemy-super', enemySupers);
          row.style.borderColor = r.p.color;
          return { r, row };
        });
      }
      for (const e of enemyRows) {
        const st = e.r.p.supers[e.r.id];
        if (!st) continue;
        setText(e.row, `${e.r.p.name} ${MC.SUPERS[e.r.id].name} ${st.ready ? 'READY' : clock((1 - st.charge) * MC.SUPERS[e.r.id].charge)}`);
      }
    }

    /* ----- selection panel ----- */
    function actionsFor(list) {
      const acts = [];
      const own = list.filter(mine);
      if (!own.length) return acts;
      const units = own.filter((e) => e.kind === 'unit');
      if (units.length) {
        acts.push(['Attack-move (A)', () => setMode('amove')], ['Stop (S)', () => simple('stop')], ['Guard (G)', () => simple('guard')], ['Scatter (X)', () => simple('scatter')]);
      }
      if (own.some((e) => e.def.deploysTo || e.def.undeploy || e.def.spy || e.def.mindControl)) acts.push(['Deploy (D)', () => simple('deploy')]);
      if (own.some((e) => e.passengers && e.passengers.length)) acts.push(['Unload (U)', () => simple('unload')]);
      if (own.length === 1 && own[0].kind === 'building') {
        const b = own[0];
        acts.push(['Repair', () => cmd({ type: 'repair', targetId: b.id })], ['Sell', () => { if (cmd({ type: 'sell', targetId: b.id })) sfx('cash'); }]);
        if (b.def.produces || b.def.alsoProduces) acts.push(['Set primary', () => { if (cmd({ type: 'primary', targetId: b.id })) toast('Primary ' + b.def.name + ' set', 'good'); }], ['Rally point', () => setMode('rally')]);
      }
      return acts;
    }
    function refreshSelection() {
      let pruned = false;
      for (const id of view.selected) {
        const e = ent(id);
        if (!alive(e) || e.hidden || !canSee(e)) { view.selected.delete(id); pruned = true; }
      }
      const list = selection();
      if (!list.length) { if (selSig !== '' || pruned) { selSig = ''; selPanel.style.display = 'none'; } return; }
      const counts = new Map();
      for (const e of list) counts.set(e.type, (counts.get(e.type) || 0) + 1);
      const acts = actionsFor(list);
      const sig = [...counts].join() + '|' + acts.map((a) => a[0]).join() + '|' + (list.length === 1 ? list[0].id + ':' + list[0].owner : '');
      if (sig !== selSig) {
        selSig = sig;
        selPanel.innerHTML = '';
        selPanel.style.display = '';
        selRefs = {};
        const top = el('div', 'sel-top', selPanel);
        if (list.length === 1) {
          const e = list[0], owner = game.players[e.owner];
          const art = el('canvas', 'sel-art', top);
          icon(art, e.type, 56, owner ? owner.color : '#c8c2d6', owner ? owner.nation : '');
          const info = el('div', 'sel-info', top);
          el('b', null, info, e.def.name);
          if (owner && e.owner !== playerId) el('small', null, info, owner.name).style.color = owner.color;
          const hp = el('div', 'hp', info);
          selRefs.fill = el('i', null, hp);
          selRefs.detail = el('small', null, info);
          const cr = MC.Counters && MC.Counters.chipRow(e.type, document);
          if (cr) info.appendChild(cr);
        } else {
          const chips = el('div', 'chips', top);
          for (const [type, n] of counts) {
            const chip = btn('chip', chips, undefined, (ev) => {
              select(selection().filter((e) => (ev.shiftKey ? e.type !== type : e.type === type)));
            });
            const art = el('canvas', 'chip-art', chip);
            icon(art, type, 40, me.color, me.nation);
            el('span', null, chip, '×' + n);
            chip.title = MC.DEFS[type].name + ' (Shift-click to drop)';
          }
        }
        const row = el('div', 'sel-actions', selPanel);
        for (const [label, fn] of acts) btn('act', row, label, fn);
      }
      if (list.length === 1 && selRefs) {
        const e = list[0];
        const f = clamp(e.hp / e.maxHp, 0, 1);
        selRefs.fill.style.width = (f * 100) + '%';
        selRefs.fill.style.background = f > 0.6 ? '#6fbf3a' : f > 0.3 ? '#f5b301' : '#e8352e';
        const bits = [Math.ceil(e.hp) + ' / ' + e.maxHp];
        if (e.champion) bits.push('Level ' + e.level);
        if (e.vet) bits.push('Rank ' + 'I'.repeat(e.vet));
        if (e.def.harvester) bits.push('Load ' + Math.round((e.cargo || 0) * 100) + '%');
        if (e.passengers && e.passengers.length) bits.push('Riders ' + e.passengers.length);
        if (e.def.ammo || e.def.needsPad) bits.push('Ammo ' + (e.ammo || 0));
        if (e.repairing) bits.push('Repairing');
        if (e.owner === playerId && me.primary && Object.values(me.primary).includes(e.id)) bits.push('Primary');
        setText(selRefs.detail, bits.join(' · '));
      }
    }

    /* ----- pause, help, end ----- */
    function openHelp() {
      const was = ui.paused;
      ui.paused = true;
      const h = showHelp(host, () => { help = null; if (!was) ui.paused = false; });
      help = h;
    }
    function slider(parent, label, min, max, step, value, fmt, onInput) {
      const row = el('div', 'slider', parent);
      el('span', null, row, label);
      const s = el('input', null, row);
      s.type = 'range'; s.min = min; s.max = max; s.step = step; s.value = value;
      const out = el('em', null, row, fmt(value));
      s.addEventListener('input', () => { const v = Number(s.value); out.textContent = fmt(v); onInput(v); });
    }
    function quit() {
      destroy();
      ui.paused = true;
      if (MC.leaveMatch) MC.leaveMatch();
      showMenu();
    }
    function togglePause(force) {
      if (game.over) return;
      const want = force === undefined ? !ui.paused : force;
      if (pauseShade) { pauseShade.remove(); pauseShade = null; }
      ui.paused = want;
      if (!want) return;
      keys.clear(); drag = null; pan = null; view.dragRect = null; hideTip();
      pauseShade = el('div', 'shade', host);
      const card = el('div', 'dialog pause', pauseShade);
      const art = el('div', 'pause-art', card);
      const nationId = MC.NATIONS[me.nation] ? me.nation : 'skarn';
      Art().mount(art, nationId, { color: me.color, frac: 0.5, footAt: 0.82 });
      const caption = el('div', 'art-caption', art);
      caption.appendChild(Art().emblem(nationId));
      const words = el('div', null, caption);
      el('small', null, words, 'Battle time ' + clock(game.time));
      el('b', null, words, MC.NATIONS[nationId].name);
      const box = el('div', 'pause-body', card);
      el('h2', null, box, 'Operations paused');
      const pct = (v) => Math.round(v * 100) + '%';
      slider(box, 'Game speed', 0.5, 3, 0.25, ui.speed, (v) => v + '×', (v) => { ui.speed = settings.speed = v; saveSettings(); });
      slider(box, 'Music', 0, 1, 0.05, settings.music, pct, (v) => { settings.music = v; saveSettings(); applyAudio(); });
      slider(box, 'Sounds', 0, 1, 0.05, settings.sfx, pct, (v) => { settings.sfx = v; saveSettings(); applyAudio(); });
      const toggles = el('div', 'toggles', box);
      const mute = btn('soft-btn small', toggles, '', () => { settings.muted = !settings.muted; saveSettings(); applyAudio(); label(); });
      const edge = btn('soft-btn small', toggles, '', () => { settings.edge = !settings.edge; saveSettings(); label(); });
      const hintsBtn = btn('soft-btn small', toggles, '', () => { settings.hints = !settings.hints; saveSettings(); label(); coachSig = ''; });
      function label() { mute.textContent = settings.muted ? 'Sound: muted' : 'Sound: on'; edge.textContent = 'Edge scroll: ' + (settings.edge ? 'on' : 'off'); hintsBtn.textContent = 'Hints: ' + (settings.hints ? 'on' : 'off'); }
      label();
      btn('big-btn', box, 'Resume battle', () => togglePause(false));
      btn('soft-btn', box, 'How to play', openHelp);
      let sure = false;
      const q = btn('soft-btn', box, 'Abandon mission', () => { if (sure) quit(); else { sure = true; q.textContent = 'Confirm retreat? Click again'; } });
    }
    function recapBlock(box, win) {
      if (!MC.Recap) return;
      const st = recapStats(win);
      const wrap = el('div', 'rc-wrap', box);
      el('h3', 'rc-head', wrap, "Commander's review");
      const list = el('div', 'rc-tips', wrap);
      for (const t of MC.Recap.pick(st)) {
        const c = el('div', 'rc-tip ' + t.tone, list);
        el('span', 'rc-mark', c, t.tone === 'good' ? '\u2713' : t.tone === 'warn' ? '!' : '\u203A');
        const b = el('div', 'rc-body', c);
        el('b', null, b, t.title);
        el('p', null, b, t.text);
      }
      const strip = el('div', 'rc-order', wrap);
      el('span', 'rc-order-h', strip, 'Build order');
      for (const [label, v] of [['Power 2', st.firstPower2], ['Barracks', st.firstBarracks], ['Radar', st.firstRadar], ['Factory', st.firstFactory], ['Defence', st.firstDefence]]) {
        const s = el('span', 'rc-step' + (v === null ? ' none' : ''), strip);
        el('small', null, s, label);
        el('b', null, s, v === null ? '\u2014' : clock(v));
      }
    }
    function showEnd(win, canWatch) {
      hideTip(); cancelModes();
      if (pauseShade) { pauseShade.remove(); pauseShade = null; ui.paused = false; }
      const shade = el('div', 'shade end ' + (win ? 'win' : 'lose'), host);
      const nationId = MC.NATIONS[me.nation] ? me.nation : 'skarn';
      Art().mount(shade, nationId, { mode: win ? 'victory' : 'defeat', color: me.color, xAt: 0.27, frac: 0.52, footAt: 0.84 });
      for (let i = 0; i < 50; i++) {
        const c = el('i', 'ember', shade);
        c.style.left = Math.random() * 100 + '%';
        c.style.animationDelay = Math.random() * 3 + 's';
        c.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
      }
      const box = el('div', 'end-panel', shade);
      box.appendChild(Art().emblem(nationId));
      el('p', 'kicker', box, MC.NATIONS[nationId].name);
      el('h2', 'end-title', box, win ? 'Victory' : 'Defeat');
      el('p', 'end-line', box, win ? 'The enemy has been annihilated.' : 'Your forces have been wiped out.');
      const s = me.stats || {};
      const tiles = el('div', 'end-tiles', box);
      for (const [label, value] of [['Battle time', clock(game.time)], ['Enemies destroyed', s.killed || 0], ['Forces lost', s.lost || 0], ['Ore earned', Math.round(s.earned || 0).toLocaleString('en-US')]]) {
        const t = el('div', 'end-tile', tiles);
        el('b', null, t, String(value));
        el('small', null, t, label);
      }
      try { recapBlock(box, win); } catch (err) { /* recap is optional */ }
      const table = el('table', 'stats', el('div', 'stats-wrap', box));
      const hr = el('tr', null, table);
      for (const h of ['Commander', 'Built', 'Lost', 'Defeated', 'Earned']) el('th', null, hr, h);
      const most = Math.max(1, ...game.players.map((p) => (p.stats && p.stats.killed) || 0));
      for (const p of game.players) {
        const tr = el('tr', null, table);
        const name = el('td', null, tr, p.name + (p.defeated ? ' (KIA)' : ''));
        name.style.color = p.color;
        const q = p.stats || {};
        [q.built, q.lost, q.killed, Math.round(q.earned || 0)].forEach((v, i) => {
          const td = el('td', null, tr, String(v || 0));
          if (i === 2) { td.className = 'bar'; td.style.setProperty('--share', ((v || 0) / most * 100) + '%'); td.style.setProperty('--tone', p.color); }
        });
      }
      const row = el('div', 'end-actions', box);
      if (canWatch) btn('soft-btn', row, 'Observe the field', () => shade.remove());
      btn('big-btn', row, 'Back to menu', () => { wipe(); quit(); });
    }

    /* ----- per frame ----- */
    /* ----- field advisor card ----- */
    function coachAct(a) {
      if (a.action === 'mcv') {
        const u = [...game.entities.values()].find((e) => mine(e) && e.def.deploysTo);
        if (u) { select([u], false); glideTo(u.x, u.y); }
      } else if (a.action === 'alert' && lastAlert) glideTo(lastAlert.x, lastAlert.y);
      else if (a.target) {
        const cat = a.target.type ? MC.DEFS[a.target.type].cat : a.target.cat;
        if (cat) { tab = cat; refreshSidebar(); }
        hud.classList.add('drawer-open');
        sfx('click');
      } else if (a.focus) glideTo(a.focus.x, a.focus.y);
    }
    function coachRender(a) {
      coachCard.innerHTML = '';
      if (!a) { coachCard.style.display = 'none'; return; }
      coachCard.style.display = '';
      coachCard.dataset.tone = a.tone || 'go';
      const badge = el('div', 'coach-badge', coachCard);
      svg(a.icon || 'target', badge);
      const main = el('div', 'coach-main', coachCard);
      const top = el('div', 'coach-top', main);
      const total = a.track ? a.track.length : 0;
      el('span', 'coach-kicker', top, a.tone === 'warn' ? 'Warning' : a.tone === 'ready' ? 'Ready' : a.tone === 'info' ? 'Advisor' : 'Next order' + (total && a.step >= 0 ? '  ·  ' + (a.step + 1) + ' / ' + total : ''));
      const x = btn('coach-x', top, '×', () => { coach.dismiss(a.id); coachSig = ''; coachNow = null; coachRender(null); });
      x.title = 'Hide this tip for now';
      el('h4', null, main, a.title);
      const body = el('p', null, main, view.placing && a.placeType ? 'Click open ground to build it. Right click cancels.' : a.body || '');
      if (a.track) {
        const row = el('div', 'coach-track', main);
        a.track.forEach((c, i) => el('span', 'cstep' + (c.done ? ' done' : i === a.step ? ' now' : ''), row, c.label));
      }
      if (a.progress !== undefined) {
        const bar = el('div', 'coach-bar', main);
        coachBar = el('i', null, bar);
        coachBar.style.width = Math.round(a.progress * 100) + '%';
      } else coachBar = null;
      const label = a.action === 'mcv' ? 'Select it' : a.action === 'alert' ? 'Jump there' : a.target ? 'Show me' : a.focus ? 'Look' : '';
      if (label) btn('coach-go', main, label, () => coachAct(a));
    }
    function coachTick(dt) {
      coachTimer += dt;
      const on = coach && settings.hints && !ui.paused && !game.over && !me.defeated;
      if (!on) {
        if (coachNow) { coachNow = null; coachSig = ''; coachTarget = null; coachFocus = null; coachCard.style.display = 'none'; coachRing.style.display = 'none'; hud.classList.remove('coach-on'); }
        return;
      }
      if (coachTimer >= 0.25) {
        coachTimer = 0;
        let a = coach.advise();
        // stay quiet for the first seconds: let the player look around first
        if (game.time < 2.5) a = null;
        const sig = a ? a.id + '|' + a.title + '|' + a.body + '|' + (view.placing ? 1 : 0) + '|' + (a.hold ? 1 : 0) : '';
        if (sig !== coachSig) {
          const changedId = (a && a.id) !== (coachNow && coachNow.id);
          coachSig = sig;
          coachNow = a;
          coachRender(a);
          hud.classList.toggle('coach-on', !!a);
          if (a && changedId) {
            coachCard.classList.remove('swap'); void coachCard.offsetWidth; coachCard.classList.add('swap');
            if (performance.now() - coachBell > 4000 && !coachFirst) { sfx(a.tone === 'warn' ? 'deny' : 'hint'); coachBell = performance.now(); }
            // the first time a build tip appears, bring its tab forward
            if (a.target) {
              const cat = a.target.type ? MC.DEFS[a.target.type].cat : a.target.cat;
              if (cat && (me.queues[tab] || []).length === 0) { tab = cat; refreshSidebar(); }
            }
            coachFirst = false;
          }
        } else if (a && coachBar && a.progress !== undefined) coachBar.style.width = Math.round(a.progress * 100) + '%';
        coachTarget = a ? a.target || null : null;
        coachFocus = a && a.focus ? a.focus : null;
        const drawerHint = !!coachTarget && !hud.classList.contains('drawer-open');
        const db = hud.querySelector('.drawer-btn');
        if (db) setClass(db, 'nudge', drawerHint);
      }
      // the pulsing ring on the map, or an arrow at the screen edge when it is out of view
      if (coachFocus) {
        const p = renderer.worldToScreen(coachFocus.x, coachFocus.y);
        const sr = side.getBoundingClientRect();
        const maxX = Math.min(canvas.clientWidth, sr.left > 0 ? sr.left : canvas.clientWidth) - 28;
        const inside = p.x > 28 && p.x < maxX && p.y > 60 && p.y < canvas.clientHeight - 28;
        const x = clamp(p.x, 28, maxX), y = clamp(p.y, 60, canvas.clientHeight - 28);
        coachRing.style.display = '';
        coachRing.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
        setClass(coachRing, 'edge', !inside);
        if (!inside) coachArrow.style.transform = 'rotate(' + Math.atan2(p.y - y, p.x - x) + 'rad)';
        setText(coachRingLabel, inside ? coachFocus.label || '' : '');
      } else if (coachRing.style.display !== 'none') coachRing.style.display = 'none';
    }

    function update(dt) {
      if (destroyed) return;
      view.time += dt;
      for (const m of view.markers) m.t += dt;
      while (view.markers.length && view.markers[0].t > 1) view.markers.shift();

      if (game.events.length) for (const ev of game.events.splice(0)) handleEvent(ev);
      if (!ui.paused && !game.over) moveCamera(dt);

      const hover = mouse.over && !ui.paused && !drag && !pan ? pick(mouse.x, mouse.y) : null;
      view.hoverId = hover ? hover.id : null;
      updateHoverModes();
      let cursor = 'default';
      if (pan) cursor = 'grabbing';
      else if (view.placing) cursor = 'cell';
      else if (view.targeting || mode === 'amove') cursor = 'crosshair';
      else if (mode) cursor = hover && mine(hover) && hover.kind === 'building' ? 'pointer' : 'not-allowed';
      else if (hover) cursor = hover.owner >= 0 && MC.isEnemy(game, playerId, hover.owner) && ownUnits().length ? 'crosshair' : 'pointer';
      if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;

      const phWhy = phUpdateTip();
      phNudge(performance.now());
      const hint = view.placing ? (phWhy ? 'Cannot build here: ' + phWhy + ' · Right click to cancel' : 'Click to place · Right click to cancel')
        : view.targeting && view.targeting.ability !== undefined ? 'Choose a target: ' + view.targeting.name
        : view.targeting ? (MC.SUPERS[view.targeting.super].twoPoint ? (view.targeting.from ? 'Select the destination' : 'Select the strike group') : 'Designate target: ' + MC.SUPERS[view.targeting.super].name)
          : mode === 'sell' ? 'Click a building to sell it' : mode === 'repair' ? 'Click a building to repair it'
            : mode === 'rally' ? 'Click to set the rally point' : mode === 'amove' ? 'Attack-move: click a destination' : '';
      setText(modeHint, hint);

      // Ticking credits
      const target = Math.floor(me.credits);
      if (shownCredits !== target) {
        const diff = target - shownCredits;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), Math.max(1, Math.abs(diff) * dt * 7, dt * 300));
        shownCredits = Math.abs(diff) <= 1 ? target : shownCredits + step;
        tickSound -= dt;
        if (diff > 20 && tickSound <= 0) { tickSound = 0.12; sfx('cash', { vol: 0.15 }); }
      }
      setText(creditsText, Math.round(shownCredits).toLocaleString('en-US'));

      updateItems();
      slowTimer += dt;
      if (slowTimer >= 0.2) {
        slowTimer = 0;
        refreshSidebar();
        refreshSupers();
        refreshSelection();
        refreshChampion();
        if (view.placing && !(me.queues[MC.DEFS[view.placing.type].cat] || []).some((i) => i.type === view.placing.type && i.ready)) view.placing = null;
        if (tipFor && !items.some((i) => i.type === tipFor)) hideTip();
        const scale = Math.max(200, me.powerMade, me.powerUsed) * 1.1;
        powerFill.style.width = (me.powerMade / scale * 100) + '%';
        powerMark.style.left = (me.powerUsed / scale * 100) + '%';
        powerMark.style.display = me.powerUsed ? '' : 'none';
        powerFill.style.display = me.powerMade ? '' : 'none';
        setClass(powerBox, 'low', me.lowPower);
        setClass(powerBox, 'tight', !me.lowPower && me.powerMade - me.powerUsed < 50);
        setText(powerText, `POWER  ${me.powerUsed} / ${me.powerMade}`);
        setClass(mapBox, 'off', !me.radar);
        setText(timeText, clock(game.time));
      }
      coachTick(dt);
      recapTick(dt);
      engineTimer += dt;
      if (engineTimer >= 0.15) {
        engineTimer = 0;
        let ground = 0, air = 0;
        if (!ui.paused && !game.over) {
          const cam = renderer.camera;
          for (const e of game.entities.values()) {
            if (!e.moving || e.kind !== 'unit' || e.hidden || e.def.cat === 'infantry') continue;
            if (Math.abs(e.x - cam.x) > 16 || Math.abs(e.y - cam.y) > 12) continue;
            if (!mine(e) && MC.isVisible && !MC.isVisible(game, playerId, e.x, e.y)) continue;
            if (e.def.cat === 'air') air++; else ground++;
          }
        }
        audio('engines', ground, air);
      }
      mapTimer += dt;
      if (mapTimer >= 0.1 && me.radar) {
        mapTimer = 0;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const mw = Math.round(mini.clientWidth * dpr), mh = Math.round(mini.clientHeight * dpr);
        if (mw && mh && (mini.width !== mw || mini.height !== mh)) { mini.width = mw; mini.height = mh; }
        renderer.drawMinimap(mini, game, view);
      }

      if (game.over && !endShown) { endShown = true; showEnd(game.winnerTeam === me.team, false); }
      else if (me.defeated && !defeatShown && !game.over) { defeatShown = true; showEnd(false, true); }
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      audio('ambience', false);
      audio('engines', 0, 0);
      for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
      canvas.style.cursor = 'default';
      view.dragRect = view.placing = view.targeting = null;
      host.innerHTML = '';
      document.body.classList.remove('in-game');
    }

    // Open on our own base.
    jumpHome();
    baseIndex = 0;
    const starter = [...game.entities.values()].find((e) => mine(e) && e.def.deploysTo);
    refreshSidebar();
    if (starter) toast('Select your command vehicle and press D to deploy', 'good', 'start', 9000);
    else toast('Build your war machine. Leave nothing standing.', 'good');

    return ui;
  }

  MC.UI = { showMenu, create, loading };
})();
