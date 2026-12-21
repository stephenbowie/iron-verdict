// Iron Verdict — synthesized combat audio, martial music and announcer. WebAudio only, no assets.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const MAX_VOICES = 28;
  let ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;
  let verb = null, crunch = null, grit = null;
  let musicVol = 0.45, sfxVol = 0.7, muted = false;
  let voices = 0;
  const lastPlayed = {}, lastSaid = {};
  let lastSpeech = 0, voice = null, cam = null;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const nowMs = () => Date.now();

  function init() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 8;
      comp.attack.value = 0.006;
      comp.release.value = 0.22;
      comp.connect(ctx.destination);
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(comp);
      musicBus = ctx.createGain();
      musicBus.gain.value = musicVol * 0.5;
      musicBus.connect(master);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = sfxVol;
      sfxBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // shared space for blasts: a generated decaying-noise impulse
      verb = ctx.createConvolver();
      const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.8), ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const b = ir.getChannelData(c);
        for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / b.length, 3);
      }
      verb.buffer = ir;
      const wet = ctx.createGain();
      wet.gain.value = 0.4;
      verb.connect(wet);
      wet.connect(sfxBus);
      crunch = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) crunch[i] = Math.tanh((i / 511.5 - 1) * 4);
      // music distortion bus for bass and brass
      grit = ctx.createGain();
      const shaper = ctx.createWaveShaper(), cab = ctx.createBiquadFilter(), trim = ctx.createGain();
      shaper.curve = crunch;
      cab.type = 'lowpass';
      cab.frequency.value = 2200;
      trim.gain.value = 0.3;
      grit.connect(shaper);
      shaper.connect(cab);
      cab.connect(trim);
      trim.connect(musicBus);
    }
    if (ctx.state === 'suspended') ctx.resume();
    if (wantMusic) startMusic();
  }

  // ---------- synth primitives ----------
  function envelope(g, t, attack, dur, vol) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + 0.01));
  }

  // o: {f, f2, type, dur, vol, at, attack, lp, vib}
  function tone(out, o) {
    const t = o.at != null ? o.at : ctx.currentTime + (o.delay || 0);
    const dur = o.dur || 0.12;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    envelope(g, t, o.attack || 0.005, dur, o.vol || 0.2);
    let head = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      head.connect(f);
      head = f;
    }
    head.connect(g);
    g.connect(out);
    if (o.vib) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = o.vib;
      depth.gain.value = o.f * 0.04;
      lfo.connect(depth);
      depth.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // o: {f, f2, ft (filter type), q, dur, vol, at, delay, attack}
  function noise(out, o) {
    const t = o.at != null ? o.at : ctx.currentTime + (o.delay || 0);
    const dur = o.dur || 0.15;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf;
    src.loop = true;
    f.type = o.ft || 'lowpass';
    f.frequency.setValueAtTime(o.f || 1500, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    f.Q.value = o.q || 0.8;
    envelope(g, t, o.attack || 0.003, dur, o.vol || 0.2);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 0.8);
    src.stop(t + dur + 0.05);
  }

  // ---------- building blocks ----------
  // Sub-bass drop, distorted body, sharp crack and a rumbling tail.
  function blast(o, j, size, dur) {
    const drive = ctx.createWaveShaper();
    drive.curve = crunch;
    const g = ctx.createGain();
    g.gain.value = 0.34 + size * 0.06;
    drive.connect(g);
    g.connect(o);
    const send = ctx.createGain();
    send.gain.value = 0.25 + size * 0.2;
    g.connect(send);
    send.connect(verb);
    tone(o, { f: (95 - size * 12) * j, f2: 24, dur: dur * 0.85, vol: 0.55 + size * 0.1 });
    noise(drive, { f: (2600 - size * 400) * j, f2: 60, dur, vol: 0.7 });
    noise(o, { f: 2500, ft: 'highpass', dur: 0.07, vol: 0.3 });
    tone(drive, { f: 160 * j, f2: 35, dur: dur * 0.4, vol: 0.3, type: 'triangle' });
    if (size >= 1) noise(o, { f: 420 * j, f2: 50, dur: dur * 1.2, vol: 0.34, delay: 0.09, attack: 0.08 });
    if (size >= 2) {
      for (let i = 0; i < 5; i++) noise(o, { f: (900 + Math.random() * 2400) * j, ft: 'bandpass', q: 5, dur: 0.09, vol: 0.14, delay: 0.25 + Math.random() * dur * 0.6 });
    }
  }
  function gun(o, j, weight, at) {
    noise(o, { f: (3200 - weight * 1400) * j, ft: 'bandpass', q: 0.7, dur: 0.045 + weight * 0.05, vol: 0.32, delay: at });
    noise(o, { f: 900 * j, f2: 150, dur: 0.08 + weight * 0.12, vol: 0.24, delay: at });
    tone(o, { f: (210 - weight * 80) * j, f2: 45, dur: 0.06 + weight * 0.1, vol: 0.3, type: 'triangle', delay: at });
  }
  // A human or animal cry: buzzy source through two vocal formants, pitch falling.
  function cry(o, o2) {
    const t = ctx.currentTime + (o2.delay || 0), dur = o2.dur;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(o2.f, t);
    osc.frequency.linearRampToValueAtTime(o2.f * 1.25, t + dur * 0.2);
    osc.frequency.exponentialRampToValueAtTime(o2.f * 0.55, t + dur);
    envelope(g, t, 0.02, dur, o2.vol);
    for (const [freq, q] of o2.formants) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq, t);
      bp.frequency.exponentialRampToValueAtTime(freq * 0.75, t + dur);
      bp.Q.value = q;
      osc.connect(bp);
      bp.connect(g);
    }
    g.connect(o);
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 24 + Math.random() * 16;
    depth.gain.value = o2.f * 0.07;
    lfo.connect(depth);
    depth.connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + dur);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    noise(o, { f: o2.formants[1][0], ft: 'bandpass', q: 2, dur: dur * 0.8, vol: o2.vol * 0.12, delay: o2.delay });
  }
  function siren(o, cycles, len, vol) {
    for (let i = 0; i < cycles; i++) {
      for (const m of [1, 1.19]) {
        tone(o, { f: 390 * m, f2: 760 * m, dur: len * 0.55, vol, attack: 0.08, delay: i * len, type: 'sawtooth', lp: 1700 });
        tone(o, { f: 760 * m, f2: 390 * m, dur: len * 0.55, vol, attack: 0.04, delay: i * len + len * 0.5, type: 'sawtooth', lp: 1700 });
      }
    }
  }

  // ---------- sound effects: [minimum gap ms, duration s, builder(out, pitchJitter)] ----------
  const SFX = {
    click: [30, 0.08, (o) => { noise(o, { f: 4200, ft: 'bandpass', q: 3, dur: 0.035, vol: 0.3 }); tone(o, { f: 240, f2: 120, dur: 0.05, vol: 0.18, type: 'square', lp: 1200 }); }],
    select: [60, 0.18, (o, j) => { noise(o, { f: 2800, ft: 'bandpass', q: 1, dur: 0.05, vol: 0.14 }); tone(o, { f: 440 * j, dur: 0.07, vol: 0.14, delay: 0.04, type: 'square', lp: 1600 }); }],
    move: [80, 0.2, (o, j) => { noise(o, { f: 2000 * j, ft: 'bandpass', q: 1, dur: 0.07, vol: 0.18 }); tone(o, { f: 330 * j, dur: 0.06, vol: 0.14, delay: 0.06, type: 'square', lp: 1400 }); tone(o, { f: 220 * j, dur: 0.08, vol: 0.14, delay: 0.12, type: 'square', lp: 1400 }); }],
    deny: [150, 0.3, (o) => { tone(o, { f: 110, dur: 0.24, vol: 0.3, type: 'sawtooth', lp: 800 }); tone(o, { f: 116, dur: 0.24, vol: 0.3, type: 'sawtooth', lp: 800 }); }],
    place: [100, 0.5, (o) => { tone(o, { f: 120, f2: 35, dur: 0.35, vol: 0.55 }); noise(o, { f: 1600, f2: 120, dur: 0.3, vol: 0.3 }); [523, 1187, 1864].forEach((f) => tone(o, { f, dur: 0.3, vol: 0.05, delay: 0.05, type: 'square', lp: 3000 })); }],
    ready: [300, 0.5, (o) => [220, 330].forEach((f, i) => { tone(o, { f, dur: 0.2, vol: 0.17, delay: i * 0.14, type: 'sawtooth', lp: 1500 }); tone(o, { f: f * 1.007, dur: 0.2, vol: 0.12, delay: i * 0.14, type: 'square', lp: 1100 }); })],
    alert: [2500, 1.6, (o) => siren(o, 2, 0.7, 0.09)],
    siren: [5000, 4, (o) => siren(o, 3, 1.3, 0.13)],
    cash: [90, 0.2, (o) => { noise(o, { f: 5200, ft: 'bandpass', q: 6, dur: 0.05, vol: 0.24 }); tone(o, { f: 1480, dur: 0.08, vol: 0.07, delay: 0.03, type: 'square', lp: 4000 }); }],
    boom_small: [60, 0.9, (o, j) => blast(o, j, 0, 0.45)],
    boom_med: [90, 1.6, (o, j) => blast(o, j, 1, 0.9)],
    boom_big: [140, 2.6, (o, j) => blast(o, j, 2, 1.7)],
    boom_huge: [400, 4.5, (o, j) => { blast(o, j, 3, 3.2); blast(o, j * 0.8, 2, 2.2); tone(o, { f: 48, f2: 20, dur: 3.5, vol: 0.6, delay: 0.1 }); }],

    die_man: [110, 0.8, (o, j) => {
      const k = Math.random();
      cry(o, { f: (k < 0.3 ? 210 : k < 0.7 ? 150 : 110) * j, dur: 0.25 + Math.random() * 0.4, vol: 0.5, formants: k < 0.5 ? [[750, 6], [1200, 7]] : [[520, 6], [900, 7]] });
      noise(o, { f: 700, f2: 120, dur: 0.14, vol: 0.2, delay: 0.18 });
    }],
    die_dog: [150, 0.5, (o, j) => { cry(o, { f: 620 * j, dur: 0.16, vol: 0.4, formants: [[900, 5], [2200, 6]] }); cry(o, { f: 480 * j, dur: 0.24, vol: 0.3, delay: 0.18, formants: [[800, 5], [2000, 6]] }); }],

    shot_bullet: [55, 0.15, (o, j) => gun(o, j, 0.1, 0)],
    shot_mg: [70, 0.3, (o, j) => [0, 0.065, 0.13].forEach((d) => gun(o, j * (0.95 + Math.random() * 0.1), 0.15, d))],
    shot_tracer: [200, 0.7, (o, j) => { gun(o, j, 0.9, 0); noise(o, { f: 3800, f2: 300, ft: 'bandpass', dur: 0.5, vol: 0.2, delay: 0.03 }); }],
    shot_zap: [90, 0.35, (o, j) => { tone(o, { f: 1100 * j, f2: 70, dur: 0.26, vol: 0.2, type: 'sawtooth', lp: 3500, vib: 70 }); [0, 0.05, 0.11, 0.18].forEach((d) => noise(o, { f: 3500, ft: 'highpass', dur: 0.03, vol: 0.22, delay: d })); }],
    shot_flak: [80, 0.25, (o, j) => gun(o, j, 0.55, 0)],
    shot_rocket: [100, 0.5, (o, j) => { noise(o, { f: 400, f2: 2800 * j, ft: 'bandpass', q: 1.2, dur: 0.42, vol: 0.32, attack: 0.03 }); tone(o, { f: 130 * j, f2: 45, dur: 0.18, vol: 0.3 }); }],
    shot_flame: [110, 0.5, (o, j) => { noise(o, { f: 900 * j, f2: 350, ft: 'bandpass', q: 0.8, dur: 0.42, vol: 0.3, attack: 0.05 }); noise(o, { f: 250, dur: 0.3, vol: 0.18 }); }],
    ability: [200, 1, (o, j) => { noise(o, { f: 300, f2: 3200 * j, ft: 'bandpass', q: 2, dur: 0.45, vol: 0.28, attack: 0.08 }); [220, 330, 440].forEach((f, i) => tone(o, { f: f * j, dur: 0.5, vol: 0.09, delay: i * 0.05, type: 'sawtooth', lp: 2200 })); }],
    levelup: [300, 0.9, (o) => [330, 440, 554, 660].forEach((f, i) => tone(o, { f, dur: 0.22, vol: 0.12, delay: i * 0.09, type: 'square', lp: 2400 }))],
    shot_bite: [150, 0.3, (o, j) => { cry(o, { f: 120 * j, dur: 0.18, vol: 0.35, formants: [[450, 4], [1100, 5]] }); noise(o, { f: 1800, f2: 400, ft: 'bandpass', dur: 0.08, vol: 0.2, delay: 0.1 }); }],
    shot_shell: [90, 0.5, (o, j) => { gun(o, j, 1, 0); tone(o, { f: 90 * j, f2: 30, dur: 0.35, vol: 0.45 }); noise(o, { f: 500, f2: 80, dur: 0.4, vol: 0.2, delay: 0.04 }); }],
    shot_heavy: [110, 0.8, (o, j) => blast(o, j * 1.2, 0, 0.55)],
    shot_arc: [120, 0.45, (o, j) => { tone(o, { f: 130 * j, f2: 45, dur: 0.3, vol: 0.45 }); noise(o, { f: 800, f2: 100, dur: 0.25, vol: 0.28 }); }],
    shot_missile: [160, 1.1, (o, j) => { noise(o, { f: 200, f2: 2200 * j, ft: 'bandpass', q: 1, dur: 0.9, vol: 0.4, attack: 0.12 }); noise(o, { f: 300, dur: 0.6, vol: 0.3 }); tone(o, { f: 60, f2: 140, dur: 0.7, vol: 0.25 }); }],
    shot_beam: [120, 0.45, (o, j) => { [1, 1.01, 2.52].forEach((m) => tone(o, { f: 180 * m * j, f2: 90 * m * j, dur: 0.35, vol: 0.1, attack: 0.01, type: 'sawtooth', lp: 3000, vib: 60 })); noise(o, { f: 5000, ft: 'highpass', dur: 0.3, vol: 0.07 }); }],
    shot_bomb: [200, 0.8, (o, j) => tone(o, { f: 1300 * j, f2: 220, dur: 0.7, vol: 0.14, attack: 0.05, type: 'triangle' })],
    shot_torpedo: [150, 0.6, (o, j) => { noise(o, { f: 700, f2: 120, dur: 0.55, vol: 0.34 }); tone(o, { f: 80 * j, f2: 55, dur: 0.4, vol: 0.3 }); }],
  };
  // Weapons that deserve their own voice.
  const SHOT_BY_WEAPON = {
    lightGun: 'shot_mg', chopperGun: 'shot_mg', turretGun: 'shot_mg', pistol: 'shot_bullet',
    heavyCannon: 'shot_heavy', twinCannon: 'shot_heavy', bigTurret: 'shot_heavy', deckGun: 'shot_heavy',
  };

  // opts: {x (world tile), y, pan, vol}
  function sfx(name, opts) {
    if (!ctx || muted) return;
    let def = SFX[name];
    if (!def && name && name.indexOf('shot_') === 0) def = SFX.shot_bullet;
    if (!def) return;
    opts = opts || {};
    let vol = opts.vol != null ? opts.vol : 1;
    let pan = opts.pan || 0;
    if (opts.x != null && cam && opts.pan == null) pan = (opts.x - cam.x) / 16;
    if (vol < 0.03) return;
    const t = nowMs();
    if (t - (lastPlayed[name] || 0) < def[0]) return;
    // UI and warning sounds are never dropped for polyphony.
    const world = name.indexOf('shot_') === 0 || name.indexOf('die_') === 0;
    if (world && voices >= MAX_VOICES) return;
    if (name.indexOf('boom') === 0 && name !== 'boom_huge' && voices >= MAX_VOICES + 8) return;
    lastPlayed[name] = t;
    const out = ctx.createGain();
    out.gain.value = vol;
    let tail = out;
    if (ctx.createStereoPanner) {
      tail = ctx.createStereoPanner();
      tail.pan.value = clamp(pan, -0.8, 0.8);
      out.connect(tail);
    }
    tail.connect(sfxBus);
    voices++;
    setTimeout(() => { voices--; out.disconnect(); if (tail !== out) tail.disconnect(); }, (def[1] + 0.2) * 1000);
    def[2](out, 0.93 + Math.random() * 0.14);
  }

  // ---------- announcer ----------
  function say(text) {
    const synth = globalThis.speechSynthesis;
    if (!synth || muted || sfxVol <= 0 || !text) return;
    const t = nowMs();
    if (t - (lastSaid[text] || 0) < 12000) return;
    if (t - lastSpeech < 2200 || synth.pending) return;
    lastSaid[text] = t;
    lastSpeech = t;
    const u = new SpeechSynthesisUtterance(text);
    if (!voice) {
      const list = synth.getVoices().filter((v) => /^en/i.test(v.lang) && v.localService);
      voice = list.find((v) => /david|daniel|mark|guy|george|alex|\bmale/i.test(v.name)) || list[0] || null;
    }
    if (voice) u.voice = voice;
    u.lang = 'en-US';
    u.pitch = 0.6;
    u.rate = 0.96;
    u.volume = clamp(sfxVol, 0, 1);
    synth.speak(u);
  }

  // ---------- game events ----------
  function spatial(e, camera) {
    if (!camera || e.x == null) return { vol: 0.7, pan: 0 };
    const zoom = camera.zoom || 1;
    const reach = 26 / clamp(zoom > 8 ? zoom / 40 : zoom, 0.5, 2); // zoom may be a factor or px per tile
    const d = Math.hypot(e.x - camera.x, e.y - camera.y);
    return { vol: clamp(1 - (d - reach * 0.35) / reach, 0, 1), pan: clamp((e.x - camera.x) / (reach * 0.7), -0.8, 0.8) };
  }
  function inSight(game, pid, e) {
    if (!MC.isVisible || !game || e.x == null || (game.options && game.options.shroud === false)) return true;
    return MC.isVisible(game, pid, e.x, e.y);
  }

  function handle(event, game, playerId, camera) {
    const e = event;
    if (!e) return;
    cam = camera || cam;
    const mine = e.player === playerId || (e.player && e.player.id === playerId);
    switch (e.type) {
      case 'shot': {
        if (!inSight(game, playerId, e)) return;
        const w = typeof e.weapon === 'string' ? (MC.WEAPONS && MC.WEAPONS[e.weapon]) : e.weapon;
        sfx(SHOT_BY_WEAPON[e.weapon] || 'shot_' + ((w && w.sfx) || e.weapon), spatial(e, cam));
        break;
      }
      case 'explosion': {
        if (!inSight(game, playerId, e)) return;
        const size = e.size || 1;
        const name = size >= 3.5 ? 'boom_huge' : size >= 1.9 ? 'boom_big' : size >= 0.9 ? 'boom_med' : 'boom_small';
        const where = spatial(e, cam);
        // the biggest blasts carry across the whole map
        if (name === 'boom_huge') where.vol = Math.max(where.vol, 0.5);
        sfx(name, where);
        break;
      }
      case 'ready':
        if (!mine) return;
        sfx('ready');
        if (e.category === 'building' || e.category === 'defense') say('Construction complete. Deploy it.');
        break;
      case 'built':
        if (mine) sfx('place', spatial(e, cam));
        break;
      case 'trained': {
        if (!mine) return;
        sfx('ready', { vol: 0.5 });
        const d = MC.DEFS[e.what];
        const kind = d && d.cat;
        say(kind === 'infantry' ? 'Soldier ready.' : kind === 'air' ? 'Aircraft armed.' : kind === 'naval' ? 'Warship launched.' : 'Armour ready.');
        break;
      }
      case 'lost': {
        const d = MC.DEFS[e.what];
        if (d && d.cat === 'infantry' && inSight(game, playerId, e)) sfx(/_dog$/.test(e.what) ? 'die_dog' : 'die_man', spatial(e, cam));
        if (mine) say(d && d.kind === 'building' ? 'Structure destroyed.' : 'Unit lost.');
        break;
      }
      case 'underAttack': {
        if (!mine) return;
        sfx('alert');
        const d = MC.DEFS[e.what];
        say(d && d.harvester ? 'Hauler under fire.' : d && d.kind === 'unit' ? 'Our forces are engaged.' : 'Our base is under attack.');
        break;
      }
      case 'captured':
        if (mine) { sfx('cash'); say('Structure seized.'); }
        break;
      case 'sold':
        if (mine) { sfx('cash'); say('Structure scrapped.'); }
        break;
      case 'promoted':
        if (mine) { sfx('ready', { vol: 0.6 }); say('Unit promoted.'); }
        break;
      case 'lowPower':
        if (mine) { sfx('deny'); say('Power failing.'); }
        break;
      case 'noFunds':
        if (mine) { sfx('deny'); say('Insufficient funds.'); }
        break;
      case 'cannotPlace':
        if (mine) { sfx('deny'); say('Invalid position.'); }
        break;
      case 'radarOn':
        if (mine) { sfx('select'); say('Radar online.'); }
        break;
      case 'radarOff':
        if (mine) { sfx('deny'); say('Radar offline.'); }
        break;
      case 'defeated':
        say(mine ? 'Our command has fallen.' : 'Enemy commander eliminated.');
        break;
      case 'superDetected':
        if (!mine) { sfx('siren'); say('Warning. Enemy superweapon detected.'); }
        break;
      case 'superReady':
        sfx(mine ? 'ready' : 'siren');
        say(mine ? 'Superweapon armed.' : 'Warning. Enemy superweapon armed.');
        break;
      case 'superLaunched':
        sfx('siren');
        say(mine ? 'Weapon released.' : 'Incoming strike. Brace for impact.');
        break;
      case 'crate':
        if (mine) { sfx('cash'); say('Supplies recovered.'); }
        break;
      case 'ability':
        if (inSight(game, playerId, e)) sfx('ability', spatial(e, cam));
        break;
      case 'championDown':
        if (mine) { sfx('alert'); say('Our champion has fallen.'); }
        break;
      case 'championRevived':
        if (mine) { sfx('levelup'); say('Champion returns to the field.'); }
        break;
      case 'championLevel':
        if (mine) sfx('levelup');
        break;
      case 'gameover': {
        const p = game && game.players[playerId];
        const won = p && p.team === e.winnerTeam;
        lastSpeech = 0;
        say(won ? 'Victory. The enemy is broken.' : 'Mission failed. We have been overrun.');
        if (ctx && !muted) {
          (won ? [147, 196, 220, 294] : [147, 139, 110, 73]).forEach((f, i) => [1, 1.008, 1.5].forEach((m) =>
            tone(sfxBus, { f: f * m, dur: i === 3 ? 1.8 : 0.35, vol: 0.09, delay: i * 0.28, type: 'sawtooth', lp: 1500 })));
          [0, 0.28, 0.56, 0.84].forEach((delay) => tone(sfxBus, { f: 90, f2: 32, dur: 0.5, vol: 0.45, delay }));
        }
        break;
      }
    }
  }

  // ---------- music: original martial / industrial pieces generated from seeds ----------
  const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11] };
  // chords are scale degrees, one per bar
  const TRACKS = [
    { name: 'Forced March', bpm: 112, root: 38, scale: 'minor', prog: [0, 0, 5, 6, 0, 0, 3, 4], seed: 11 },
    { name: 'Foundry of War', bpm: 128, root: 40, scale: 'phrygian', prog: [0, 0, 1, 0, 0, 3, 1, 1], seed: 47 },
    { name: 'Night Offensive', bpm: 96, root: 36, scale: 'harmonic', prog: [0, 5, 3, 4, 0, 5, 1, 4], seed: 83 },
    { name: 'Scorched Line', bpm: 138, root: 41, scale: 'minor', prog: [0, 0, 6, 5, 0, 0, 3, 6], seed: 29 },
  ];
  let wantMusic = false, timer = null, trackIdx = 0, step = 0, nextTime = 0, song = null;

  function rand(seed) {
    let s = seed;
    return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  }

  function degree(tr, d, oct) {
    const sc = SCALES[tr.scale];
    const i = ((d % 7) + 7) % 7;
    return 440 * Math.pow(2, (tr.root + sc[i] + 12 * (Math.floor(d / 7) + (oct || 0)) - 69) / 12);
  }

  // A 16th-note bass ostinato and a 4-bar brass theme.
  function compose(tr) {
    const r = rand(tr.seed * 7919);
    const bass = [];
    for (let i = 0; i < 16; i++) bass.push(i % 4 === 0 || r() < 0.55 ? [0, 0, 0, 0, 7, 1, 4][Math.floor(r() * (i % 4 ? 7 : 4))] : null);
    const lead = [];
    let prev = 4;
    for (let i = 0; i < 32; i++) { // one slot per quarter-bar over 8 bars
      if (i % 4 === 3 || (i % 2 && r() < 0.5)) { lead.push(null); continue; }
      prev = clamp(i % 8 === 0 ? [0, 2, 4, 7][Math.floor(r() * 4)] : prev + [-2, -1, -1, 1, 1, 3][Math.floor(r() * 6)], -1, 9);
      lead.push(prev);
    }
    return { bass, lead };
  }

  function brass(t, f, dur, vol) {
    for (const m of [0.994, 1.006]) tone(musicBus, { at: t, f: f * m, dur, vol, attack: 0.04, type: 'sawtooth', lp: 1500 });
  }

  function playStep(tr, t, i) {
    const six = 15 / tr.bpm;
    const bar = Math.floor(i / 16), s16 = i % 16;
    const part = Math.floor(bar / 8); // 0 drums and bass, 1 stabs, 2 theme, 3 full assault
    const chord = tr.prog[bar % 8];
    const fill = bar % 8 === 7 && s16 >= 8;

    // war drums
    if (s16 % 4 === 0 || (part === 3 && s16 === 14)) tone(musicBus, { at: t, f: 115, f2: 36, dur: 0.22, vol: 0.55 });
    if (s16 === 4 || s16 === 12 || fill || (part >= 1 && (s16 === 15 || (bar % 2 && s16 === 14)))) {
      const vol = fill ? 0.05 + (s16 - 8) * 0.022 : s16 > 12 ? 0.07 : 0.2;
      noise(musicBus, { at: t, f: 1800, ft: 'bandpass', q: 0.6, dur: 0.11, vol });
      tone(musicBus, { at: t, f: 190, f2: 120, dur: 0.07, vol: vol * 0.6, type: 'triangle' });
    }
    if (part >= 1 && s16 % 2 === 0) noise(musicBus, { at: t, f: 8000, ft: 'highpass', dur: 0.025, vol: s16 % 4 ? 0.07 : 0.03 });
    // anvil strikes
    if (part >= 1 && s16 === (bar % 2 ? 10 : 6)) [1, 1.47, 2.09].forEach((m) => tone(musicBus, { at: t, f: 620 * m, dur: 0.18, vol: 0.035, type: 'square', lp: 4000 }));
    // bass ostinato through distortion
    const b = song.bass[s16];
    if (b != null) tone(grit, { at: t, f: degree(tr, chord + b, 0), dur: six * 0.95, vol: 0.5, type: 'sawtooth', lp: 900 });
    // low drone
    if (s16 === 0) tone(musicBus, { at: t, f: degree(tr, chord, -1), dur: six * 16, vol: 0.2, attack: 0.3, type: 'triangle' });
    // brass stabs
    if (part >= 1 && (s16 === 0 || (bar % 2 === 1 && (s16 === 3 || s16 === 6)))) [0, 4, 7].forEach((k) => brass(t, degree(tr, chord + k, 1), six * (s16 === 0 ? 3 : 2), 0.035));
    // theme
    const n = part >= 2 && s16 % 4 === 0 ? song.lead[((bar % 8) * 4) + s16 / 4] : null;
    if (n != null) {
      brass(t, degree(tr, n, 2), six * 5, 0.06);
      if (part === 3) brass(t, degree(tr, n, 1), six * 5, 0.05);
    }
  }

  function schedule() {
    if (!ctx || ctx.state !== 'running') return;
    // Skip ahead after a background-tab stall.
    if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05;
    const ahead = typeof document !== 'undefined' && document.hidden ? 1.2 : 0.3;
    while (nextTime < ctx.currentTime + ahead) {
      const tr = TRACKS[trackIdx];
      if (!song) song = compose(tr);
      playStep(tr, nextTime, step);
      nextTime += 15 / tr.bpm;
      if (++step >= 16 * 32) {
        step = 0;
        trackIdx = (trackIdx + 1) % TRACKS.length;
        song = null;
        nextTime += 1;
      }
    }
  }

  function startMusic() {
    if (timer || !ctx) return;
    nextTime = ctx.currentTime + 0.1;
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.value = musicVol * 0.5;
    timer = setInterval(schedule, 80);
  }

  function music(on) {
    wantMusic = on !== false;
    if (wantMusic) startMusic();
    else if (timer) {
      clearInterval(timer);
      timer = null;
      musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      step = 0;
      song = null;
      trackIdx = (trackIdx + 1) % TRACKS.length;
    }
  }

  function setVolume(m, s) {
    if (m != null) musicVol = clamp(m, 0, 1);
    if (s != null) sfxVol = clamp(s, 0, 1);
    if (ctx) {
      musicBus.gain.value = musicVol * 0.5;
      sfxBus.gain.value = sfxVol;
    }
  }

  MC.Audio = {
    init, sfx, handle, say, music, setVolume,
    get muted() { return muted; },
    set muted(v) {
      muted = !!v;
      if (master) master.gain.value = muted ? 0 : 1;
      if (muted && globalThis.speechSynthesis) speechSynthesis.cancel();
    },
    tracks: TRACKS.map((t) => t.name),
  };
})();
