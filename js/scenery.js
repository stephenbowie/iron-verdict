// Iron Verdict — menu artwork. Every picture is made here: posed renders of the game's own models,
// painted skies around them, and nation emblems drawn as SVG.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  // sky top, sky middle, horizon glow, sun, ground, rim light
  const LOOKS = {
    skarn: ['#07081a', '#2b2a55', '#8d7bd0', '#ffd9b0', '#4a4656', '#9fb4ff'],
    caldera: ['#0c0507', '#3d1220', '#ff6a2a', '#ffd070', '#3c302d', '#ff8a4a'],
    norvale: ['#030a18', '#123457', '#59b6e8', '#e6fbff', '#8d9aa8', '#7fd4ff'],
    meridian: ['#03101a', '#0b4152', '#3fd0c2', '#fff0c0', '#4d5a55', '#5ff0e0'],
    varkos: ['#0d0506', '#3b1012', '#d8402a', '#ffb46a', '#3b3230', '#ff5a38'],
    ashkar: ['#140905', '#52240f', '#f09a30', '#fff0c0', '#8a6a42', '#ffb040'],
    hollowmere: ['#050c08', '#153020', '#8fbf4a', '#e8ffb0', '#343a2c', '#b4f060'],
    tundrak: ['#060912', '#22324a', '#c9824a', '#ffe2b8', '#96a2ae', '#ffa860'],
  };
  const lookOf = (id) => LOOKS[id] || LOOKS.skarn;
  const factionOf = (id) => (MC.NATIONS[id] ? MC.NATIONS[id].faction : 'meadow');
  const accentOf = (id) => lookOf(id)[5];

  /* ---------- emblems ---------- */
  // Each motif is drawn on a 100x100 field inside a shared shield.
  const MOTIFS = {
    skarn: '<path d="M16 68L38 38l9 12 11-19 26 37z"/><path d="M50 14l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/><path class="cut" d="M58 31l-5 9 5-2 4 4 3-3zM38 38l-4 6 4-1 3 3 2-3z"/><path d="M22 74h56v4H22z"/>',
    caldera: '<path d="M18 74l20-32h7l5 7 5-7h7l20 32z"/><path d="M50 12c8 10 9 15 5 20a7 7 0 0 1-12-3c-1-6 4-8 7-17z"/><path d="M31 24l7 12-5 1zM69 24l-7 12 5 1z"/><path class="cut" d="M46 49l4 8 4-8 3 14-4-3-3 9-3-9-4 3z"/>',
    norvale: '<path d="M50 10l6 30 30 10-30 10-6 30-6-30-30-10 30-10z"/><path d="M50 26a24 24 0 1 1 0 48 24 24 0 0 1 0-48zm0 7a17 17 0 1 0 0 34 17 17 0 0 0 0-34z" fill-rule="evenodd"/><circle cx="50" cy="50" r="6"/>',
    meridian: '<path d="M50 30L42 46 12 30c4 16 14 24 30 26l8 8 8-8c16-2 26-10 30-26L58 46z"/><path d="M50 14l6 10-6 8-6-8z"/><path d="M18 70q8-8 16 0t16 0 16 0 16 0v7q-8 8-16 0t-16 0-16 0-16 0z"/>',
    varkos: '<path d="M26 78V34h-6V18h11v8h8v-8h22v8h8v-8h11v16h-6v44z"/><path class="cut" d="M42 78V60a8 8 0 0 1 16 0v18zM33 42h9v9h-9zM58 42h9v9h-9z"/>',
    ashkar: '<circle cx="50" cy="38" r="17"/><path d="M12 68q20-20 40-4t36-8v12q-18 18-37 5T12 78z"/><path d="M50 8v9M25 19l6 7M75 19l-6 7M14 40h10M86 40H76" class="line"/><path class="cut" d="M37 37q13-8 26 0-13 8-26 0z"/>',
    hollowmere: '<path d="M50 10c16 18 22 30 22 40a22 22 0 0 1-44 0c0-10 6-22 22-40z"/><path class="cut" d="M48 30h4v44h-4z"/><path class="cut" d="M50 52L36 40l-1 5 15 14 15-14-1-5zM50 66L40 57v6l10 9 10-9v-6z"/><path d="M12 42c10 2 14 10 12 20-8-3-13-10-12-20zM88 42c-10 2-14 10-12 20 8-3 13-10 12-20z"/>',
    tundrak: '<path d="M47 10h6v80h-6z"/><path d="M47 20C30 16 18 26 16 42c10-6 19-7 31-2zM53 20c17-4 29 6 31 22-10-6-19-7-31-2z"/><path class="line" d="M28 58l44 24M72 58L28 82"/>',
    meadow: '<path d="M50 12l34 30-8 9-26-23-26 23-8-9z"/><path d="M50 36l34 30-8 9-26-23-26 23-8-9z"/><path d="M50 62l9 11-9 13-9-13z"/>',
    ember: '<path d="M50 10l35 20v40L50 90 15 70V30zm0 11L25 35v30l25 14 25-14V35z" fill-rule="evenodd"/><path d="M34 40h8v24h-8zM46 32h8v36h-8zM58 40h8v24h-8z"/>',
  };
  function emblem(id, cls) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 100 112');
    s.setAttribute('class', 'emblem-art' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-hidden', 'true');
    // The markup is fixed text from this file.
    s.innerHTML = '<path class="shield" d="M50 2l46 18v36c0 26-20 43-46 54C24 99 4 82 4 56V20z"/><g transform="translate(14 17) scale(.72)">' + (MOTIFS[id] || MOTIFS.meadow) + '</g>';
    s.style.setProperty('--tint', MC.NATIONS && MC.NATIONS[id] ? accentOf(id) : id === 'ember' ? '#ff7a2a' : '#5fc8ff');
    return s;
  }

  // Rank insignia for a rating.
  const RANKS = [[0, 'Recruit'], [950, 'Private'], [1050, 'Sergeant'], [1150, 'Lieutenant'], [1275, 'Captain'], [1400, 'Commander'], [1550, 'Marshal']];
  function rank(rating) {
    let i = 0;
    while (i + 1 < RANKS.length && rating >= RANKS[i + 1][0]) i++;
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 100 112');
    s.setAttribute('class', 'rank-art');
    let marks = '';
    const chevrons = Math.min(3, i < 3 ? i + 1 : i - 2);
    for (let k = 0; k < chevrons; k++) marks += '<path d="M24 ' + (74 - k * 15) + 'l26-15 26 15v9L50 ' + (68 - k * 15) + ' 24 ' + (83 - k * 15) + 'z"/>';
    if (i >= 3) marks += '<path d="M50 14l5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1z"/>';
    s.innerHTML = '<path class="shield" d="M50 2l46 18v36c0 26-20 43-46 54C24 99 4 82 4 56V20z"/>' + marks;
    s.style.setProperty('--tint', ['#a8b4bd', '#c99a6a', '#d6dde2', '#ffc53d', '#ffc53d', '#7fe0ff', '#ff7a4a'][i]);
    return { node: s, name: RANKS[i][1] };
  }

  /* ---------- wordmark ---------- */
  // HENRY'S WRATH in our own blade-cut letters (no font). Each glyph is [advance width, outline] on a 100-unit cap height.
  const GLYPHS = {
    H: [64, 'M0 6L22 0V40H42V6L64 0 60 14V88L64 100 42 94V58H22V94L0 100 4 88V14Z'],
    E: [56, 'M0 6L56 0 50 24 44 17 22 18V40H38L46 33V66L38 59H22V82L44 81 52 72 56 100 0 94 4 86V14Z'],
    N: [66, 'M0 6L22 0 44 48V12L40 5 66 0 62 13V100L44 95 22 50V88L28 96 0 100 4 88V14Z'],
    R: [66, 'M0 6L46 0 62 16V44L49 55 66 100 42 92 30 61H23V88L29 96 0 100 4 88V14ZM23 18V43H37L42 38V23L37 18Z'],
    Y: [66, 'M0 0L25 6 33 31 41 6 66 0 58 15 44 56V88L48 95 33 100 22 89V56L8 15Z'],
    "'": [20, 'M3 0L20 3 7 36 5 21 0 16Z'],
    S: [56, 'M56 0L52 30 43 19 24 18 20 23V32L54 49 56 57V84L43 96 14 94 0 100 4 68 13 81 32 82 36 77V68L3 51 1 44V17L14 4 42 6Z'],
    W: [96, 'M0 0L23 6 30 62 40 20 48 6 56 20 66 62 73 6 96 0 89 15 79 100 62 93 48 44 34 93 17 100 7 15Z'],
    A: [68, 'M34 0L50 13 63 86 68 100 45 94 42 75H26L23 94 0 100 5 86 18 13ZM34 26L29 57H39Z'],
    T: [60, 'M0 4L60 0 57 34 49 20H41V84L47 92 30 100 18 91 19 84V20H11L3 34Z'],
  };
  let marks = 0;
  function row(word, gap) {
    let x = 0, out = '';
    for (const ch of word) {
      out += '<path transform="translate(' + x + ' 0)" d="' + GLYPHS[ch][1] + '"/>';
      x += GLYPHS[ch][0] + gap;
    }
    return [out, x - gap];
  }
  function wordmark(parent, cls) {
    const u = 'wm' + (++marks);
    const [top, topW] = row("HENRY'S", 34), [low, lowW] = row('WRATH', 9);
    const W = 460, a = W / topW, b = W / lowW, topH = 100 * a, lowY = topH + 13, H = lowY + 100 * b;
    const T = 'scale(' + a.toFixed(4) + ')', L = 'translate(0 ' + lowY.toFixed(1) + ') scale(' + b.toFixed(4) + ')';
    const grad = (id, stops, y2) => '<linearGradient id="' + u + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + (y2 || 100) + '">' +
      stops.map(([o, c, al]) => '<stop offset="' + o + '" stop-color="' + c + '"' + (al === undefined ? '' : ' stop-opacity="' + al + '"') + '/>').join('') + '</linearGradient>';
    // chips and pitting in the red steel, the same every time
    const R = rng(1918);
    let grit = '';
    for (let i = 0; i < 150; i++) {
      const x = R() * lowW, y = R() * 100, r = 0.4 + R() * R() * 2.6;
      grit += '<path fill="' + (R() < 0.75 ? '#1c0000' : '#ffc9a0') + '" opacity="' + (0.25 + R() * 0.45).toFixed(2) + '" d="M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'l' + (r * 2.4).toFixed(1) + ' ' + (-r * 0.5).toFixed(1) + ' ' + (-r).toFixed(1) + ' ' + (r * 1.4).toFixed(1) + 'z"/>';
    }
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '-6 -6 ' + (W + 14) + ' ' + (H + 18).toFixed(1));
    s.setAttribute('class', 'wordmark' + (cls ? ' ' + cls : ''));
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', "Henry's Wrath");
    // The markup is fixed text from this file.
    s.innerHTML = '<defs>' +
      grad('s', [[0, '#ffffff'], [0.34, '#cfd8de'], [0.52, '#56616a'], [0.56, '#eef3f6'], [1, '#6d7981']]) +
      grad('r', [[0, '#ffb37e'], [0.2, '#f4512a'], [0.5, '#a5130a'], [0.54, '#e63618'], [0.82, '#7e0b04'], [1, '#3b0201']]) +
      grad('h', [[0, '#fff1dc', 0.95], [0.45, '#ffb080', 0.25], [1, '#ff5a20', 0.75]]) +
      '<linearGradient id="' + u + 'g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<clipPath id="' + u + 'c"><g transform="' + L + '">' + low.replace(/<path /g, '<path clip-rule="evenodd" ') + '</g></clipPath>' +
      // the claw stroke: it cuts clean through the lower word
      '<mask id="' + u + 'm" maskUnits="userSpaceOnUse" x="-10" y="-10" width="' + (W + 20) + '" height="' + (H + 30).toFixed(1) + '"><rect x="-10" y="-10" width="' + (W + 20) + '" height="' + (H + 30).toFixed(1) + '" fill="#fff"/>' +
      '<path fill="#000" d="M-8 ' + (H - 24) + 'L' + (W * 0.55) + ' ' + (lowY + (H - lowY) * 0.46) + ' ' + (W + 8) + ' ' + (lowY + 10) + ' ' + (W * 0.56) + ' ' + (lowY + (H - lowY) * 0.55) + 'Z"/></mask></defs>' +
      // steel line
      '<g transform="' + T + '"><g transform="translate(3 7)" fill="#05070a">' + top + '</g>' +
      '<g fill="url(#' + u + 's)" stroke="#05070a" stroke-width="5" paint-order="stroke" fill-rule="evenodd">' + top + '</g></g>' +
      // blood-red forged line
      '<g mask="url(#' + u + 'm)"><g transform="' + L + '" fill-rule="evenodd"><g fill="#2a0100" stroke="#050000" stroke-width="7" stroke-linejoin="round" transform="translate(2.5 6)">' + low + '</g>' +
      '<g fill="url(#' + u + 'r)" stroke="#0b0101" stroke-width="5" paint-order="stroke">' + low + '</g></g>' +
      '<g clip-path="url(#' + u + 'c)"><g transform="' + L + '">' + grit + '<g fill="none" stroke="url(#' + u + 'h)" stroke-width="2.6">' + low + '</g></g></g></g>' +
      '<path class="wm-slash" fill="#ffd9a8" d="M' + (W * 0.04) + ' ' + (H - 30) + 'L' + (W * 0.555) + ' ' + (lowY + (H - lowY) * 0.5) + ' ' + (W * 0.95) + ' ' + (lowY + 17) + ' ' + (W * 0.558) + ' ' + (lowY + (H - lowY) * 0.515) + 'Z"/>' +
      '<g clip-path="url(#' + u + 'c)"><rect class="wm-sheen" x="-130" y="' + lowY + '" width="90" height="' + (H - lowY) + '" fill="url(#' + u + 'g)"/></g>';
    if (parent) parent.appendChild(s);
    return s;
  }

  /* ---------- scenes ---------- */
  const TURN = -Math.PI / 2; // models face +x; this turns them to the camera
  // Who stands where. The first item is the one the camera frames.
  function cast(nationId, mode, color) {
    const n = MC.NATIONS[nationId], em = n.faction === 'ember';
    const tank = em ? 'e_tank' : 'm_tank', heavy = em ? 'e_apoc' : 'm_prismtank', gun = em ? 'e_infantry' : 'm_infantry';
    const air = em ? 'e_zeppelin' : n.unit === 'u_petrel' ? 'm_eagle' : 'u_petrel';
    const c = color || (em ? '#e8352e' : '#2f8fff');
    const at = (id, x, y, z, turn, s, extra) => Object.assign({ id, x, y, z, yaw: TURN + turn, s, color: c, nation: nationId }, extra);
    if (mode === 'defeat') {
      const fallen = { char: 0.85 };
      return [
        at(n.champion, 0, 0, 0.2, 0.5, 1.7, { char: 0.35, roll: 0 }),
        at(tank, -2.0, -0.08, -0.6, 1.1, 1.35, Object.assign({ roll: 0.12 }, fallen)),
        at(heavy, 2.3, -0.15, -1.4, -1.4, 1.35, Object.assign({ tilt: 0.1 }, fallen)),
        at(n.unit, -3.6, 0, -3, 0.2, 1.3, fallen),
        at(em ? 'e_factory' : 'm_factory', 3.6, -0.3, -6, 0.3, 1.2, fallen),
        at(em ? 'e_radar' : 'm_radar', -4.6, -0.4, -7, 0.6, 1.2, fallen),
      ];
    }
    const list = [
      at(n.champion, 0, 0, 0.5, n.champion === 'c_korr' ? 1.0 : 0.42, 1.7),
      at(n.unit, -1.55, 0, -0.9, 0.75, 1.3),
      at(tank, 1.6, 0, -1.1, -0.8, 1.4),
      at(gun, -0.85, 0, -0.55, 0.45, 1.45), at(gun, 0.9, 0, -0.7, -0.35, 1.45),
      at(gun, -1.15, 0, -1.9, 0.3, 1.45), at(gun, 0.55, 0, -2.2, -0.2, 1.45), at(gun, 1.35, 0, -2.4, -0.3, 1.45),
      at(heavy, -2.9, 0, -2.6, 0.55, 1.35),
      at(heavy, 3.0, 0, -3.0, -0.6, 1.35),
      at(tank, -0.4, 0, -4.2, 0.2, 1.35),
      at(tank, 4.4, 0, -4.8, -0.5, 1.35),
      at(tank, -4.6, 0, -4.6, 0.5, 1.35),
      at(em ? 'e_factory' : 'm_factory', 5.2, 0, -8, -0.2, 1.3),
      at(em ? 'e_tesla' : 'm_prism', -3.6, 0, -6.5, 0.3, 1.4),
      at(em ? 'e_radar' : 'm_radar', -6, 0, -8.5, 0.4, 1.3),
    ];
    list.push(at(air, -2.2, 2.1, -3.6, 0.7, em ? 0.9 : 1.2, { roll: 0.1 }), at(air, 2.9, 2.6, -5.5, -0.7, em ? 0.8 : 1.1, { roll: -0.1 }));
    // ground clutter so the parade ground reads as a battlefield
    for (const [id, x, z, s, a] of [['boulder', -2.3, 0.9, 0.9, 1], ['boulder', 2.6, 0.5, 0.7, 4], ['crate', 1.35, 0.55, 0.8, 0.5], ['crate', 1.75, 0.2, 0.65, 2.2],
      ['junk', -1.0, 1.3, 1.1, 1], ['pebble', 0.8, 1.5, 1.6, 2], ['pebble', -0.6, 1.9, 1.4, 5], ['stakes', -3.3, -0.4, 1.1, 0.3], ['stakes', 3.6, -0.9, 1.1, -0.4], ['boulder', -5.5, -2, 1.5, 2], ['boulder', 5.8, -2.4, 1.6, 3]]) {
      list.push({ id, x, z, s, yaw: a, color: c, prop: true });
    }
    return list;
  }

  // Small seeded generator, so a picture looks the same every time it is painted.
  function rng(seed) { let a = seed >>> 0 || 1; return () => { a ^= a << 13; a >>>= 0; a ^= a >> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; }; }
  const seedOf = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h >>> 0; };
  function glow(g, x, y, r, color, a) {
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    g.globalAlpha = a; q.addColorStop(0, color); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
  }

  const cache = new Map();
  // Paints one picture at w x h device pixels. o: { mode, color, xAt, frac, footAt }
  function render(nationId, w, h, o) {
    const mode = o.mode || 'hero';
    const key = [nationId, w, h, mode, o.color || '', o.xAt, o.frac, o.footAt].join('|');
    const hit = cache.get(key);
    if (hit) return hit;
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const g = out.getContext('2d'), R = rng(seedOf(nationId + mode));
    let [top, mid, hor, sun, ground, rim] = lookOf(nationId);
    if (mode === 'defeat') { top = '#050506'; mid = '#161314'; hor = '#7a2214'; sun = '#ff5a30'; ground = '#38332f'; rim = '#d8502c'; }
    if (mode === 'victory') { mid = '#3a2a1c'; hor = '#f0a830'; sun = '#fff2c0'; rim = '#ffc860'; }
    const items = cast(nationId, mode, o.color);
    const fit = {
      frac: mode === 'defeat' ? 0.4 : o.frac || 0.5, footAt: o.footAt || 0.86, xAt: o.xAt == null ? 0.5 : o.xAt, fov: 34, lift: 0.17,
    };
    let scene = null;
    try {
      if (MC.Art && MC.Art.scene) scene = MC.Art.scene({ items, fit, fog: mid, rim, key: sun, ground }, w, h);
    } catch (e) { console.warn('scene', e); }
    const horizon = scene ? Math.max(h * 0.2, Math.min(h * 0.8, scene.project(0, 0, -16)[1])) : h * 0.55;

    // sky
    const sky = g.createLinearGradient(0, 0, 0, h);
    const hn = horizon / h;
    sky.addColorStop(0, top); sky.addColorStop(hn * 0.6, mid); sky.addColorStop(hn, hor);
    sky.addColorStop(Math.min(1, hn + 0.08), mid); sky.addColorStop(1, top);
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const sx = w * (fit.xAt + (R() < 0.5 ? -0.16 : 0.16));
    g.globalCompositeOperation = 'lighter';
    glow(g, sx, horizon, Math.max(w, h) * 0.55, hor, 0.55);
    glow(g, sx, horizon - h * 0.06, Math.min(w, h) * 0.22, sun, 0.75);
    // rays behind the champion
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI * (0.06 + 0.88 * (i + R() * 0.7) / 14), len = Math.max(w, h) * 1.1, sp = 0.014 + R() * 0.03;
      const cx = w * fit.xAt, cy = horizon + h * 0.04;
      const ray = g.createLinearGradient(cx, cy, cx + Math.cos(a) * len * 0.7, cy + Math.sin(a) * len * 0.7);
      ray.addColorStop(0, rim); ray.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.05 + R() * 0.07; g.fillStyle = ray;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a - sp) * len, cy + Math.sin(a - sp) * len); g.lineTo(cx + Math.cos(a + sp) * len, cy + Math.sin(a + sp) * len); g.fill();
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(220,235,255,' + R() * 0.55 + ')'; g.fillRect(R() * w, R() * horizon * 0.65, 1 + R(), 1 + R()); }
    g.globalCompositeOperation = 'source-over';
    // smoke banks and ridge lines
    for (let i = 0; i < 26; i++) {
      const x = R() * w, y = horizon * (0.35 + R() * 0.65), r = w * (0.05 + R() * 0.14);
      g.save(); g.translate(x, y); g.scale(1, 0.34);
      glow(g, 0, 0, r, R() < 0.6 ? top : mid, 0.6);
      g.restore();
    }
    for (const [lift, color, rough] of [[0.07, mid, 0.05], [0.028, top, 0.03]]) {
      g.fillStyle = color; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w + 30; x += w / 26) g.lineTo(x, horizon - h * lift * R() - h * rough * R() * R());
      g.lineTo(w, h); g.fill();
    }
    g.fillStyle = sky; g.globalAlpha = 0.55; g.fillRect(0, horizon, w, h - horizon); g.globalAlpha = 1;
    // distant shell bursts
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (mode === 'defeat' ? 9 : 5); i++) {
      const x = R() * w, y = horizon - R() * h * 0.05, r = Math.min(w, h) * (0.03 + R() * 0.09);
      glow(g, x, y, r * 2.4, '#ff7a20', 0.6); glow(g, x, y, r, '#ffe0a0', 0.9);
    }
    g.globalCompositeOperation = 'source-over';

    if (scene) g.drawImage(scene.canvas, 0, 0);
    else fallback(g, items, w, h, fit);

    // muzzle light, fires and embers in front
    g.globalCompositeOperation = 'lighter';
    if (scene && mode !== 'defeat') {
      for (const it of items.slice(8, 13)) {
        if (Math.abs(it.x) < 2.5 || R() < 0.3) continue;
        const [px, py] = scene.project(it.x + (R() - 0.5), 0.55, it.z + 0.6);
        glow(g, px, py, h * 0.05, '#ffb050', 0.85); glow(g, px, py, h * 0.015, '#fff4d0', 1);
      }
    }
    if (scene && mode === 'defeat') {
      for (const it of items.slice(1).filter((x) => !x.prop)) {
        const [px, py] = scene.project(it.x, 0.45, it.z + 0.3);
        for (let k = 0; k < 5; k++) glow(g, px + (R() - 0.5) * w * 0.05, py - R() * h * 0.08, h * (0.02 + R() * 0.05), k < 3 ? '#ff5a14' : '#ffc050', 0.7);
      }
    }
    for (let i = 0; i < 130; i++) {
      const x = R() * w, y = h * (0.3 + R() * 0.7), r = (0.6 + R() * 1.8) * h / 800;
      g.globalAlpha = 0.25 + R() * 0.65; g.fillStyle = R() < 0.3 ? '#ffd27a' : '#ff6a1e';
      g.fillRect(x, y, r, r * (1 + R() * 2.5));
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    const vig = g.createRadialGradient(w * fit.xAt, h * 0.55, Math.min(w, h) * 0.3, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.72)');
    g.fillStyle = vig; g.fillRect(0, 0, w, h);
    if (cache.size > 14) cache.delete(cache.keys().next().value);
    cache.set(key, out);
    return out;
  }

  // Without WebGL the same cast is stacked up from the 2D unit drawings.
  function fallback(g, items, w, h, fit) {
    const unit = Math.min(h * fit.frac * 0.62, w * 0.3);
    const flat = items.filter((it) => !it.y && !it.prop).slice(0, 9).sort((a, b) => a.z - b.z);
    for (const it of flat) {
      const depth = 1 / (1 - (it.z - 0.5) * 0.14), size = unit * depth * (it === items[0] ? 1.5 : 1);
      const x = w * fit.xAt + it.x * unit * 0.95 * depth, y = h * (fit.footAt - (1 - depth) * 0.45);
      const c = document.createElement('canvas');
      c.width = c.height = Math.max(32, Math.round(size));
      try { MC.Art.icon(it.id, c.getContext('2d'), c.width, it.color, it.nation); } catch (e) { continue; }
      g.drawImage(c, x - size / 2, y - size * 0.82, size, size);
    }
  }

  /* ---------- placing pictures in the page ---------- */
  const mounted = new Set();
  function paint(m) {
    const c = m.canvas;
    if (!c.isConnected) { if (m.seen) mounted.delete(m); return; }
    m.seen = true;
    const bw = c.clientWidth, bh = c.clientHeight;
    if (!bw || !bh) return;
    const k = Math.min(window.devicePixelRatio || 1, 1.5, 1600 / bw);
    const w = Math.max(32, Math.round(bw * k)), h = Math.max(32, Math.round(bh * k));
    const pic = render(m.nation, w, h, m.opts);
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(pic, 0, 0);
    c.classList.add('painted');
  }
  let queued = false;
  function repaint() {
    if (queued) return;
    queued = true;
    // two frames, so layout is done and a loading line can show first
    requestAnimationFrame(() => requestAnimationFrame(() => { queued = false; for (const m of mounted) paint(m); }));
  }
  window.addEventListener('resize', repaint);

  // Adds a canvas to parent that fills its CSS box with artwork. set() changes nation or options.
  function mount(parent, nation, opts, cls) {
    const canvas = document.createElement('canvas');
    canvas.className = 'scene-art' + (cls ? ' ' + cls : '');
    canvas.setAttribute('aria-hidden', 'true');
    parent.appendChild(canvas);
    const m = { canvas, nation, opts: Object.assign({}, opts), seen: false };
    for (const old of mounted) if (old.seen && !old.canvas.isConnected) mounted.delete(old);
    mounted.add(m);
    repaint();
    return {
      canvas,
      set(nationId, more) { m.nation = nationId; Object.assign(m.opts, more); repaint(); },
    };
  }

  // A framed single model for buttons and cards.
  function portrait(parent, type, size, color, cls, nation) {
    const c = document.createElement('canvas');
    if (cls) c.className = cls;
    c.setAttribute('aria-hidden', 'true');
    parent.appendChild(c);
    const draw = () => {
      const k = Math.min(2, window.devicePixelRatio || 1);
      c.width = c.height = Math.round(size * k);
      const ctx = c.getContext('2d');
      ctx.setTransform(k, 0, 0, k, 0, 0);
      try { MC.Art.icon(type, ctx, size, color, nation); } catch (e) { console.warn('icon', type, e); }
    };
    draw();
    if (MC.Art && MC.Art.ready) MC.Art.ready(draw);
    return c;
  }

  // A full-screen page: artwork of one nation on one side, a panel for controls on the other.
  function screen(nationId) {
    const root = document.createElement('div');
    root.className = 'net-lobby full';
    const page = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; parent.appendChild(e); return e; };
    const art = page('div', 'screen-art', root);
    const picture = mount(art, nationId, { frac: 0.52, footAt: 0.78 });
    const caption = page('div', 'art-caption', art);
    const box = page('div', 'dialog', root);
    let shown = null;
    function set(id) {
      if (id === shown || !MC.NATIONS[id]) return;
      shown = id;
      const n = MC.NATIONS[id], champ = MC.DEFS[n.champion];
      root.style.setProperty('--tint', accentOf(id));
      picture.set(id);
      caption.textContent = '';
      caption.appendChild(emblem(id));
      const words = page('div', '', caption);
      page('small', '', words).textContent = n.name + ' · ' + MC.FACTIONS[n.faction].name;
      page('b', '', words).textContent = champ.name;
      page('span', '', words).textContent = champ.desc.replace('Champion. ', '');
    }
    set(nationId);
    document.body.appendChild(root);
    return { root, box, set };
  }

  // Pictures painted before the model textures arrived are painted again.
  if (MC.Art && MC.Art.ready) MC.Art.ready(() => { cache.clear(); repaint(); });

  MC.Scenery = { mount, portrait, emblem, rank, render, screen, wordmark, accentOf, factionOf };
})();
