// Iron Verdict — synthesized combat audio, martial music and announcer. WebAudio only, no assets.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const MAX_VOICES = 28;
  let ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;
  let verb = null, crunch = null, grit = null;
  let duck = null, bed = null, motor = null;
  let musicVol = 0.45, sfxVol = 0.7, muted = false;
  let voices = 0;
  const lastPlayed = {}, lastSaid = {};
  let lastSpeech = 0, voice = null, cam = null;
  // who the local player is, learned from the game handed to handle()
  let curGame = null, side = null, nationId = null;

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
      comp.knee.value = 14;
      comp.attack.value = 0.006;
      comp.release.value = 0.22;
      comp.connect(ctx.destination);
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(comp);
      musicBus = ctx.createGain();
      musicBus.gain.value = musicVol * 0.5;
      // music passes through a second gain so the announcer can lower it
      duck = ctx.createGain();
      musicBus.connect(duck);
      duck.connect(master);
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
    hint: [900, 0.5, (o) => { tone(o, { f: 660, dur: 0.22, vol: 0.07, attack: 0.01 }); tone(o, { f: 990, dur: 0.34, vol: 0.06, delay: 0.1, attack: 0.01 }); }],
    step: [600, 0.7, (o) => [523, 659, 784].forEach((f, i) => tone(o, { f, dur: 0.3, vol: 0.07, delay: i * 0.08, attack: 0.01 })) ],
    hover: [45, 0.06, (o) => tone(o, { f: 1900, f2: 2500, dur: 0.035, vol: 0.035 })],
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

  // ---------- faction voices ----------
  // Inharmonic struck-metal partials (Dominion).
  function clank(o, f, vol, delay, dur) {
    [1, 1.47, 2.09, 2.83].forEach((m, i) => tone(o, { f: f * m, dur: (dur || 0.2) * (1 - i * 0.15), vol: vol * (1 - i * 0.18), delay, type: 'square', lp: 4200, attack: 0.002 }));
    noise(o, { f: f * 4, ft: 'bandpass', q: 7, dur: 0.035, vol: vol * 2, delay });
  }
  // A pure data chirp (Vanguard).
  function blip(o, f, f2, vol, delay, dur, type) {
    tone(o, { f, f2, dur: dur || 0.07, vol, delay, type: type || 'sine', attack: 0.003 });
    tone(o, { f: f * 2, f2: f2 && f2 * 2, dur: (dur || 0.07) * 0.7, vol: vol * 0.3, delay, attack: 0.003 });
  }
  // Coil-gun round: a tight click, a falling pulse and a little air.
  function pulse(o, j, weight, delay) {
    tone(o, { f: (2300 - weight * 1100) * j, f2: (240 - weight * 120) * j, dur: 0.07 + weight * 0.16, vol: 0.15 + weight * 0.08, delay, type: 'square', lp: 5000 });
    tone(o, { f: (520 - weight * 250) * j, f2: 60, dur: 0.06 + weight * 0.2, vol: 0.2 + weight * 0.2, delay });
    noise(o, { f: 6000 - weight * 2500, ft: 'highpass', dur: 0.025 + weight * 0.04, vol: 0.2, delay });
  }
  // Powder round with a slamming breech.
  function slug(o, j, weight, delay) {
    gun(o, j * 0.72, weight, delay);
    noise(o, { f: 520 * j, f2: 70, dur: 0.1 + weight * 0.25, vol: 0.25 + weight * 0.15, delay });
    clank(o, (430 - weight * 180) * j, 0.035 + weight * 0.02, delay + 0.035 + weight * 0.05, 0.09 + weight * 0.14);
  }
  // Diesel firing strokes.
  function diesel(o, j, n, delay, vol) {
    for (let i = 0; i < n; i++) {
      const d = delay + i * (0.052 - i * 0.003);
      tone(o, { f: (62 + i * 4) * j, f2: 38, dur: 0.06, vol, delay: d, type: 'sawtooth', lp: 520 });
      noise(o, { f: 380 * j, f2: 120, dur: 0.045, vol: vol * 0.7, delay: d });
    }
  }
  const FX = {
    meadow: {
      click: [30, 0.08, (o) => blip(o, 1760, 2200, 0.11, 0, 0.035)],
      select: [60, 0.25, (o, j) => { blip(o, 880 * j, 0, 0.11, 0, 0.05); blip(o, 1320 * j, 0, 0.11, 0.06, 0.08); tone(o, { f: 180 * j, f2: 320 * j, dur: 0.18, vol: 0.07, attack: 0.05, type: 'triangle' }); }],
      move: [80, 0.45, (o, j) => { tone(o, { f: 240 * j, f2: 760 * j, dur: 0.36, vol: 0.08, attack: 0.1, type: 'triangle' }); noise(o, { f: 1200, f2: 4200, ft: 'bandpass', q: 3, dur: 0.32, vol: 0.09, attack: 0.1 }); blip(o, 1047 * j, 0, 0.09, 0.05, 0.05); blip(o, 1568 * j, 0, 0.09, 0.12, 0.07); }],
      deny: [150, 0.3, (o) => { blip(o, 370, 0, 0.16, 0, 0.09, 'square'); blip(o, 277, 0, 0.16, 0.12, 0.13, 'square'); }],
      place: [100, 0.7, (o) => { tone(o, { f: 160, f2: 45, dur: 0.25, vol: 0.4 }); tone(o, { f: 300, f2: 1500, dur: 0.3, vol: 0.07, attack: 0.1 }); [1047, 1568, 2093].forEach((f, i) => blip(o, f, 0, 0.06, 0.2 + i * 0.05, 0.3)); }],
      ready: [300, 0.7, (o) => [659, 988, 1319].forEach((f, i) => blip(o, f, 0, 0.13, i * 0.09, i === 2 ? 0.35 : 0.12))],
      cash: [90, 0.2, (o) => { blip(o, 2093, 0, 0.08, 0, 0.04); blip(o, 2637, 0, 0.08, 0.045, 0.09); }],
      alert: [2500, 1.4, (o) => { for (let i = 0; i < 6; i++) blip(o, i % 2 ? 880 : 1175, 0, 0.12, i * 0.18, 0.11, 'triangle'); }],
      siren: [5000, 4, (o) => { for (let i = 0; i < 4; i++) { tone(o, { f: 520, f2: 1240, dur: 0.6, vol: 0.13, attack: 0.05, delay: i * 0.85, type: 'triangle' }); tone(o, { f: 524, f2: 1250, dur: 0.6, vol: 0.05, attack: 0.05, delay: i * 0.85, type: 'square', lp: 2600 }); } }],
      levelup: [300, 0.9, (o) => [659, 784, 988, 1319, 1568].forEach((f, i) => blip(o, f, 0, 0.1, i * 0.07, 0.25))],
      ability: [200, 1, (o, j) => { noise(o, { f: 800, f2: 7000, ft: 'bandpass', q: 4, dur: 0.45, vol: 0.22, attack: 0.12 }); [523, 784, 1175].forEach((f, i) => tone(o, { f: f * j, f2: f * j * 1.5, dur: 0.55, vol: 0.07, delay: i * 0.06, type: 'triangle', vib: 18 })); }],
      shot_bullet: [55, 0.15, (o, j) => pulse(o, j, 0.1, 0)],
      shot_mg: [70, 0.3, (o, j) => [0, 0.05, 0.1].forEach((d) => pulse(o, j * (0.96 + Math.random() * 0.08), 0.08, d))],
      shot_tracer: [200, 0.7, (o, j) => { pulse(o, j, 0.7, 0); tone(o, { f: 4200 * j, f2: 600, dur: 0.4, vol: 0.09, delay: 0.02 }); }],
      shot_flak: [80, 0.25, (o, j) => pulse(o, j * 1.1, 0.4, 0)],
      shot_shell: [90, 0.5, (o, j) => { pulse(o, j, 0.85, 0); tone(o, { f: 140 * j, f2: 34, dur: 0.3, vol: 0.4 }); noise(o, { f: 4800, f2: 500, ft: 'bandpass', q: 2, dur: 0.22, vol: 0.14 }); }],
      shot_heavy: [110, 0.8, (o, j) => { pulse(o, j * 0.85, 1, 0); tone(o, { f: 1500 * j, f2: 80, dur: 0.3, vol: 0.14, type: 'sawtooth', lp: 3800 }); tone(o, { f: 90 * j, f2: 26, dur: 0.55, vol: 0.5 }); noise(o, { f: 2200, f2: 90, dur: 0.45, vol: 0.3 }); }],
      shot_rocket: [100, 0.5, (o, j) => { noise(o, { f: 1400, f2: 6500 * j, ft: 'bandpass', q: 2.5, dur: 0.36, vol: 0.24, attack: 0.04 }); tone(o, { f: 500 * j, f2: 1500, dur: 0.3, vol: 0.06, attack: 0.05 }); blip(o, 1800, 900, 0.07, 0, 0.05); }],
      shot_missile: [160, 1.1, (o, j) => { blip(o, 1400, 1400, 0.08, 0, 0.05); blip(o, 1900, 1900, 0.08, 0.08, 0.05); noise(o, { f: 600, f2: 5200 * j, ft: 'bandpass', q: 1.6, dur: 0.85, vol: 0.34, attack: 0.15, delay: 0.1 }); tone(o, { f: 220, f2: 880, dur: 0.75, vol: 0.09, delay: 0.1, type: 'triangle' }); }],
    },
    ember: {
      click: [30, 0.1, (o) => { clank(o, 320, 0.05, 0, 0.06); tone(o, { f: 130, f2: 60, dur: 0.05, vol: 0.22, type: 'square', lp: 700 }); }],
      select: [60, 0.3, (o, j) => { clank(o, 240 * j, 0.055, 0, 0.14); diesel(o, j, 3, 0.05, 0.16); }],
      move: [80, 0.55, (o, j) => { diesel(o, j, 7, 0, 0.2); tone(o, { f: 55 * j, f2: 105 * j, dur: 0.4, vol: 0.14, attack: 0.12, type: 'sawtooth', lp: 420 }); clank(o, 190 * j, 0.035, 0.3, 0.12); }],
      deny: [150, 0.35, (o) => { clank(o, 140, 0.08, 0, 0.14); clank(o, 118, 0.09, 0.13, 0.2); }],
      place: [100, 0.8, (o) => { tone(o, { f: 85, f2: 28, dur: 0.5, vol: 0.65 }); noise(o, { f: 900, f2: 80, dur: 0.4, vol: 0.34 }); clank(o, 262, 0.06, 0.03, 0.45); clank(o, 196, 0.05, 0.22, 0.4); noise(o, { f: 3500, ft: 'highpass', dur: 0.3, vol: 0.09, delay: 0.3, attack: 0.05 }); }],
      ready: [300, 0.8, (o) => { clank(o, 392, 0.06, 0, 0.3); clank(o, 523, 0.06, 0.16, 0.45); [98, 147].forEach((f) => tone(o, { f, dur: 0.4, vol: 0.14, delay: 0.16, attack: 0.04, type: 'sawtooth', lp: 900 })); }],
      cash: [90, 0.25, (o) => { clank(o, 880, 0.035, 0, 0.07); clank(o, 1175, 0.03, 0.05, 0.12); }],
      alert: [2500, 1.6, (o) => { [0, 0.55, 1.1].forEach((d) => { [185, 196].forEach((f) => tone(o, { f, dur: 0.36, vol: 0.17, delay: d, attack: 0.02, type: 'sawtooth', lp: 1300 })); clank(o, 300, 0.035, d, 0.15); }); }],
      siren: [5000, 4, (o) => { siren(o, 3, 1.3, 0.11); [0, 1.3, 2.6].forEach((d) => { tone(o, { f: 98, dur: 1, vol: 0.18, delay: d, attack: 0.1, type: 'sawtooth', lp: 600 }); clank(o, 160, 0.05, d, 0.4); }); }],
      levelup: [300, 1, (o) => [196, 262, 294, 392].forEach((f, i) => { clank(o, f, 0.045, i * 0.12, 0.3); tone(o, { f: f / 2, dur: 0.22, vol: 0.14, delay: i * 0.12, type: 'sawtooth', lp: 1000 }); })],
      ability: [200, 1, (o, j) => { noise(o, { f: 120, f2: 1100 * j, ft: 'bandpass', q: 1.5, dur: 0.5, vol: 0.35, attack: 0.15 }); [73, 110, 147].forEach((f) => tone(o, { f: f * j, dur: 0.65, vol: 0.13, attack: 0.08, type: 'sawtooth', lp: 1100 })); clank(o, 220, 0.05, 0.4, 0.4); }],
      shot_bullet: [55, 0.2, (o, j) => slug(o, j, 0.15, 0)],
      shot_mg: [70, 0.4, (o, j) => [0, 0.085, 0.17].forEach((d) => slug(o, j * (0.93 + Math.random() * 0.14), 0.2, d))],
      shot_tracer: [200, 0.7, (o, j) => { slug(o, j, 0.9, 0); noise(o, { f: 2200, f2: 180, ft: 'bandpass', dur: 0.5, vol: 0.22, delay: 0.04 }); }],
      shot_flak: [80, 0.35, (o, j) => { slug(o, j, 0.6, 0); noise(o, { f: 1700 * j, ft: 'bandpass', q: 3, dur: 0.08, vol: 0.2, delay: 0.1 }); }],
      shot_shell: [90, 0.6, (o, j) => { slug(o, j, 1, 0); tone(o, { f: 75 * j, f2: 26, dur: 0.42, vol: 0.55 }); }],
      shot_heavy: [110, 0.9, (o, j) => { blast(o, j * 1.05, 0, 0.65); clank(o, 170 * j, 0.05, 0.14, 0.35); }],
      shot_rocket: [100, 0.6, (o, j) => { noise(o, { f: 250, f2: 1300 * j, ft: 'bandpass', q: 1, dur: 0.5, vol: 0.36, attack: 0.02 }); noise(o, { f: 450, f2: 90, dur: 0.35, vol: 0.28 }); clank(o, 260 * j, 0.03, 0, 0.08); }],
      shot_missile: [160, 1.2, (o, j) => { clank(o, 150, 0.06, 0, 0.2); noise(o, { f: 120, f2: 1100 * j, ft: 'bandpass', q: 0.9, dur: 1, vol: 0.45, attack: 0.15, delay: 0.08 }); tone(o, { f: 42, f2: 95, dur: 0.85, vol: 0.36, delay: 0.08, type: 'sawtooth', lp: 400 }); }],
    },
  };

  // opts: {x (world tile), y, pan, vol, faction}
  function sfx(name, opts) {
    if (!ctx || muted) return;
    opts = opts || {};
    const fac = opts.faction || side;
    const set = FX[fac] || {};
    let def = set[name] || SFX[name];
    if (!def && name && name.indexOf('shot_') === 0) def = set.shot_bullet || SFX.shot_bullet;
    if (!def) return;
    // each faction's version of a sound throttles on its own
    const key = set[name] ? fac + ':' + name : name;
    let vol = opts.vol != null ? opts.vol : 1;
    let pan = opts.pan || 0;
    if (opts.x != null && cam && opts.pan == null) pan = (opts.x - cam.x) / 16;
    if (vol < 0.03) return;
    const t = nowMs();
    if (t - (lastPlayed[key] || 0) < def[0]) return;
    // UI and warning sounds are never dropped for polyphony.
    const world = name.indexOf('shot_') === 0 || name.indexOf('die_') === 0;
    if (world && voices >= MAX_VOICES) return;
    if (name.indexOf('boom') === 0 && name !== 'boom_huge' && voices >= MAX_VOICES + 8) return;
    lastPlayed[key] = t;
    // a busy battle turns each new report down a little instead of piling up
    if (world) vol *= (0.88 + Math.random() * 0.24) / (1 + voices / 26);
    const out = ctx.createGain();
    out.gain.value = vol;
    let tail = out;
    // far away sounds lose their top end
    const near = opts.near != null ? opts.near : 1;
    let air = null;
    if (near < 0.85) {
      air = ctx.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = 700 + 9000 * near * near;
    }
    if (ctx.createStereoPanner) {
      tail = ctx.createStereoPanner();
      tail.pan.value = clamp(pan, -0.8, 0.8);
      out.connect(tail);
    }
    if (air) { tail.connect(air); air.connect(sfxBus); } else tail.connect(sfxBus);
    voices++;
    setTimeout(() => { voices--; out.disconnect(); if (tail !== out) tail.disconnect(); if (air) air.disconnect(); }, (def[1] + 0.2) * 1000);
    def[2](out, 0.93 + Math.random() * 0.14);
  }

  // ---------- nation flavour ----------
  // sting: semitones above root, one per beat (null rests)
  const FLAVOUR = {
    skarn: { pitch: 0.95, rate: 1, root: 57, type: 'triangle', beat: 0.14, sting: [0, 7, 12, null, 10, 7, 12],
      hello: 'The high ground is ours.', build: 'Works raised. Choose the ground.', infantry: 'Clansman mustered.', vehicle: 'Walker on its feet.', air: 'Wings over the crags.', naval: 'Hull in the loch.', attack: 'They are climbing to our walls.', win: 'The hills stand. Victory.', lose: 'The high ground is lost.' },
    caldera: { pitch: 0.8, rate: 1.04, root: 50, type: 'sawtooth', beat: 0.11, sting: [0, 3, 7, 12, 15, null, 19],
      hello: 'Fires lit, Republic.', build: 'Cast and cooled. Ready to set.', infantry: 'Citizen under arms.', vehicle: 'Fresh from the crucible.', air: 'Aircraft fuelled and burning.', naval: 'Steam up. Vessel away.', attack: 'The foundry is under fire.', win: 'The Republic burns bright. Victory.', lose: 'Our fires have gone out.' },
    norvale: { pitch: 1.1, rate: 1.06, root: 62, type: 'sine', beat: 0.12, sting: [0, 4, 7, 11, null, 7, 14],
      hello: 'Union systems green.', build: 'Fabrication complete. Awaiting placement.', infantry: 'Specialist certified.', vehicle: 'Unit off the line.', air: 'Airframe certified.', naval: 'Keel wet. Vessel commissioned.', attack: 'Perimeter breach detected.', win: 'All objectives met. Victory.', lose: 'Critical failure. The Union falls.' },
    meridian: { pitch: 1.2, rate: 1.1, root: 65, type: 'square', beat: 0.1, sting: [0, 2, 4, 9, 7, null, 12, 16],
      hello: 'Fair winds, Admiral.', build: 'Deck plan ready. Set it down.', infantry: 'Marine aboard.', vehicle: 'Cargo rolling ashore.', air: 'Flight cleared for launch.', naval: 'New sail on the water.', attack: 'Raiders off our shores.', win: 'The isles are secure. Victory.', lose: 'We are going under.' },
    varkos: { pitch: 0.45, rate: 0.86, root: 43, type: 'sawtooth', beat: 0.2, sting: [0, 0, 7, null, 6, 0],
      hello: 'The fortress stands ready.', build: 'Stonework finished. Set the wall.', infantry: 'Conscript reports.', vehicle: 'Iron leaves the gate.', air: 'Airship unchained.', naval: 'Warship bolted and launched.', attack: 'The walls are assaulted.', win: 'None pass Varkos. Victory.', lose: 'The fortress is breached.' },
    ashkar: { pitch: 0.75, rate: 1.08, root: 52, type: 'triangle', beat: 0.11, sting: [0, 1, 4, 5, 7, 5, 4, null, 12],
      hello: 'The dunes are watching.', build: 'Camp goods ready. Pitch them.', infantry: 'A blade joins the caravan.', vehicle: 'Raider saddled.', air: 'The sky hunter rises.', naval: 'Dhow on the tide.', attack: 'Strangers strike our camp.', win: 'The sands take them. Victory.', lose: 'The caravan is broken.' },
    hollowmere: { pitch: 0.9, rate: 0.82, root: 48, type: 'sine', beat: 0.22, sting: [0, 6, 3, null, 8, 2],
      hello: 'The marsh wakes.', build: 'It has grown. Plant it.', infantry: 'Another child of the mire.', vehicle: 'The beast crawls out.', air: 'It drifts above the reeds.', naval: 'Something stirs in the water.', attack: 'They trample our roots.', win: 'The mire swallows all. Victory.', lose: 'The marsh falls silent.' },
    tundrak: { pitch: 0.55, rate: 0.93, root: 45, type: 'square', beat: 0.17, sting: [0, null, 7, 5, 7, 12],
      hello: 'Winter marches with us.', build: 'Hewn and hauled. Raise it.', infantry: 'Shield bearer sworn.', vehicle: 'Sled of iron, ready.', air: 'The storm bird flies.', naval: 'Longship breaks the ice.', attack: 'Foes at the longhouse.', win: 'The frost claims them. Victory.', lose: 'Our hearths are cold.' },
  };
  const FACTION_VOICE = { meadow: { pitch: 1, rate: 1.08 }, ember: { pitch: 0.55, rate: 0.9 } };
  // A nation's line, or the plain one.
  const line = (key, plain) => (FLAVOUR[nationId] && FLAVOUR[nationId][key]) || plain;

  function sting() {
    const n = FLAVOUR[nationId];
    if (!n || !ctx || muted) return;
    n.sting.forEach((k, i) => {
      if (k == null) return;
      const f = 440 * Math.pow(2, (n.root + k - 69) / 12), at = ctx.currentTime + 0.05 + i * n.beat;
      const last = i === n.sting.length - 1, dur = last ? n.beat * 4 : n.beat * 1.6;
      tone(sfxBus, { at, f, dur, vol: 0.11, type: n.type, lp: 2600, attack: 0.02, vib: last ? 5 : 0 });
      tone(sfxBus, { at, f: f / 2, dur, vol: 0.07, type: 'triangle', attack: 0.03 });
      if (side === 'ember') noise(sfxBus, { at, f: 300, f2: 60, dur: 0.18, vol: 0.2 });
      else tone(sfxBus, { at, f: f * 2, dur: dur * 0.6, vol: 0.025 });
    });
  }

  // Learn who the local player is; a new game gets its nation's greeting.
  function identify(game, playerId) {
    if (!game || game === curGame) return;
    curGame = game;
    const list = game.players || [];
    const p = (list[playerId] && list[playerId].id === playerId ? list[playerId] : list.find((q) => q && q.id === playerId)) || list[playerId];
    const n = p && MC.NATIONS && MC.NATIONS[p.nation];
    const next = (p && (p.faction || (n && n.faction))) || null;
    nationId = n ? p.nation : null;
    if (next !== side) {
      side = next;
      if (timer) fadeMusic(0.35, 2);
      trackIdx = 0;
      step = 0;
      song = null;
    }
    if (n && !(game.time > 20)) {
      sting();
      say(line('hello'));
    }
  }
  function factionOf(game, pid) {
    const p = game && game.players && game.players[pid];
    if (!p) return null;
    return p.faction || (MC.NATIONS && MC.NATIONS[p.nation] && MC.NATIONS[p.nation].faction) || null;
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
    const v = FLAVOUR[nationId] || FACTION_VOICE[side] || { pitch: 0.6, rate: 0.96 };
    u.pitch = v.pitch;
    u.rate = v.rate;
    u.volume = clamp(sfxVol, 0, 1);
    u.onstart = () => duckMusic(0.4);
    u.onend = u.onerror = () => duckMusic(1);
    synth.speak(u);
  }

  let duckTimer = null;
  function duckMusic(level) {
    if (!duck) return;
    duck.gain.setTargetAtTime(level, ctx.currentTime, level < 1 ? 0.08 : 0.4);
    clearTimeout(duckTimer);
    // some browsers drop the end event; never leave the music held down
    if (level < 1) duckTimer = setTimeout(() => duckMusic(1), 7000);
  }

  // ---------- battlefield air: low wind, with a far-off gun now and then ----------
  function ambience(on) {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (!on) {
      if (!bed) return;
      const b = bed;
      bed = null;
      clearTimeout(b.timer);
      b.gain.gain.setTargetAtTime(0.0001, t, 0.3);
      b.src.stop(t + 2);
      b.lfo.stop(t + 2);
      setTimeout(() => b.gain.disconnect(), 2500);
      return;
    }
    if (bed) return;
    const src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), gain = ctx.createGain();
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    src.buffer = noiseBuf;
    src.loop = true;
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    lp.Q.value = 0.9;
    lfo.frequency.value = 0.07;
    depth.gain.value = 170;
    lfo.connect(depth);
    depth.connect(lp.frequency);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 3);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(sfxBus);
    src.start();
    lfo.start();
    const b = bed = { src, lfo, gain, timer: 0 };
    const rumble = () => {
      b.timer = setTimeout(rumble, 5000 + Math.random() * 9000);
      if (muted || ctx.state !== 'running') return;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) noise(gain, { f: 190, f2: 45, dur: 0.9 + Math.random() * 0.8, vol: 2.2 - i * 0.5, attack: 0.06, delay: i * (0.22 + Math.random() * 0.2) });
    };
    b.timer = setTimeout(rumble, 6000);
  }

  // ---------- engines: one looped voice each for ground and air, faded by how much is moving ----------
  function engine(type, freq, cutoff, wobble) {
    const osc = ctx.createOscillator(), lfo = ctx.createOscillator(), depth = ctx.createGain();
    const lp = ctx.createBiquadFilter(), gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    lfo.frequency.value = wobble;
    depth.gain.value = freq * 0.12;
    lfo.connect(depth);
    depth.connect(osc.frequency);
    lp.type = 'lowpass';
    lp.frequency.value = cutoff;
    gain.gain.value = 0;
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(sfxBus);
    osc.start();
    lfo.start();
    return gain.gain;
  }
  // ground and air: how many machines are moving in earshot
  function engines(ground, air) {
    if (!ctx) return;
    if (!motor) {
      if (!ground && !air) return;
      motor = { ground: engine('sawtooth', 46, 190, 11), air: engine('triangle', 92, 420, 23) };
    }
    const t = ctx.currentTime;
    const level = (n, max) => (n ? max * Math.min(1, 0.35 + n * 0.13) : 0);
    motor.ground.setTargetAtTime(level(ground, 0.11), t, ground ? 0.25 : 0.4);
    motor.air.setTargetAtTime(level(air, 0.075), t, air ? 0.3 : 0.5);
  }

  // ---------- game events ----------
  function spatial(e, camera) {
    if (!camera || e.x == null) return { vol: 0.7, pan: 0 };
    const zoom = camera.zoom || 1;
    const reach = 26 / clamp(zoom > 8 ? zoom / 40 : zoom, 0.5, 2); // zoom may be a factor or px per tile
    const d = Math.hypot(e.x - camera.x, e.y - camera.y);
    const vol = clamp(1 - (d - reach * 0.35) / reach, 0, 1);
    return { vol, near: vol, pan: clamp((e.x - camera.x) / (reach * 0.7), -0.8, 0.8) };
  }
  function inSight(game, pid, e) {
    if (!MC.isVisible || !game || e.x == null || (game.options && game.options.shroud === false)) return true;
    return MC.isVisible(game, pid, e.x, e.y);
  }

  function handle(event, game, playerId, camera) {
    const e = event;
    if (!e) return;
    cam = camera || cam;
    identify(game, playerId);
    if (e.type === 'matchStart') ambience(true);
    const mine = e.player === playerId || (e.player && e.player.id === playerId);
    switch (e.type) {
      case 'shot': {
        if (!inSight(game, playerId, e)) return;
        const w = typeof e.weapon === 'string' ? (MC.WEAPONS && MC.WEAPONS[e.weapon]) : e.weapon;
        const where = spatial(e, cam);
        where.faction = factionOf(game, e.owner);
        sfx(SHOT_BY_WEAPON[e.weapon] || 'shot_' + ((w && w.sfx) || e.weapon), where);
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
        if (e.category === 'building' || e.category === 'defense') say(line('build', 'Construction complete. Deploy it.'));
        break;
      case 'built':
        if (mine) sfx('place', spatial(e, cam));
        break;
      case 'trained': {
        if (!mine) return;
        sfx('ready', { vol: 0.5 });
        const d = MC.DEFS[e.what];
        const kind = d && d.cat;
        const plain = { infantry: 'Soldier ready.', air: 'Aircraft armed.', naval: 'Warship launched.' };
        say(line(plain[kind] ? kind : 'vehicle', plain[kind] || 'Armour ready.'));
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
        say(d && d.harvester ? 'Hauler under fire.' : d && d.kind === 'unit' ? 'Our forces are engaged.' : line('attack', 'Our base is under attack.'));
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
        say(won ? line('win', 'Victory. The enemy is broken.') : line('lose', 'Mission failed. We have been overrun.'));
        if (won) sting();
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
    { name: 'Clear Signal', bpm: 122, root: 45, scale: 'minor', prog: [0, 5, 2, 6, 0, 5, 3, 4], seed: 131, style: 'tech' },
    { name: 'Orbital Vector', bpm: 132, root: 43, scale: 'harmonic', prog: [0, 0, 3, 5, 0, 0, 5, 4], seed: 173, style: 'tech' },
    { name: 'Hammer Shift', bpm: 92, root: 35, scale: 'phrygian', prog: [0, 0, 0, 1, 0, 0, 3, 1], seed: 211, style: 'iron' },
    { name: 'Molten Column', bpm: 104, root: 37, scale: 'minor', prog: [0, 0, 5, 4, 0, 0, 1, 0], seed: 257, style: 'iron' },
  ];
  // menus play the marches; in a match each faction has its own set
  const byName = (...names) => names.map((n) => TRACKS.find((t) => t.name === n));
  const PLAYLISTS = {
    menu: byName('Forced March', 'Night Offensive', 'Foundry of War', 'Scorched Line'),
    meadow: byName('Clear Signal', 'Orbital Vector', 'Night Offensive'),
    ember: byName('Hammer Shift', 'Foundry of War', 'Molten Column'),
  };
  const playlist = () => PLAYLISTS[side] || PLAYLISTS.menu;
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

  // Vanguard: sequenced synths, tight electronic kit, glassy lead.
  function playTech(tr, t, i) {
    const six = 15 / tr.bpm;
    const bar = Math.floor(i / 16), s16 = i % 16;
    const part = Math.floor(bar / 8);
    const chord = tr.prog[bar % 8];
    if (s16 % 4 === 0) tone(musicBus, { at: t, f: 150, f2: 45, dur: 0.13, vol: 0.5 });
    if (s16 === 4 || s16 === 12 || (bar % 8 === 7 && s16 >= 12)) noise(musicBus, { at: t, f: 3200, ft: 'bandpass', q: 1.2, dur: 0.08, vol: 0.16 });
    if (s16 % 4 === 2 || (part >= 2 && s16 % 2)) noise(musicBus, { at: t, f: 9000, ft: 'highpass', dur: 0.022, vol: s16 % 4 === 2 ? 0.09 : 0.035 });
    if (s16 % 2 === 0) tone(musicBus, { at: t, f: degree(tr, chord, s16 % 4 ? 1 : 0), dur: six * 1.6, vol: 0.2, type: 'square', lp: 750 });
    if (part >= 1) tone(musicBus, { at: t, f: degree(tr, chord + [0, 2, 4, 7][(s16 + bar) % 4], 2), dur: six * 0.9, vol: 0.045, type: 'triangle' });
    if (s16 === 0) [0, 2, 4].forEach((k) => tone(musicBus, { at: t, f: degree(tr, chord + k, 1), dur: six * 16, vol: 0.035, attack: 0.5, type: 'sawtooth', lp: 1200 }));
    const n = part >= 2 && s16 % 4 === 0 ? song.lead[((bar % 8) * 4) + s16 / 4] : null;
    if (n != null) {
      tone(musicBus, { at: t, f: degree(tr, n, 2), dur: six * 5, vol: 0.09, attack: 0.01, vib: 5.5 });
      if (part === 3) tone(musicBus, { at: t + six * 3, f: degree(tr, n, 3), dur: six * 2, vol: 0.035 });
    }
  }

  // Dominion: slow stomping drums, struck iron, steam and a grinding low choir of brass.
  function playIron(tr, t, i) {
    const six = 15 / tr.bpm;
    const bar = Math.floor(i / 16), s16 = i % 16;
    const part = Math.floor(bar / 8);
    const chord = tr.prog[bar % 8];
    const fill = bar % 8 === 7 && s16 >= 8;
    if (s16 === 0 || s16 === 3 || s16 === 8 || (part === 3 && s16 === 11)) tone(musicBus, { at: t, f: 90, f2: 28, dur: 0.34, vol: 0.62 });
    if (s16 === 4 || s16 === 12 || fill) {
      noise(musicBus, { at: t, f: 700, f2: 150, dur: 0.22, vol: fill ? 0.08 + (s16 - 8) * 0.022 : 0.28 });
      [1, 1.47, 2.09].forEach((m) => tone(musicBus, { at: t, f: 290 * m, dur: 0.26, vol: fill ? 0.02 : 0.04, type: 'square', lp: 3200 }));
    }
    if (part >= 1 && s16 % 4 === 2) noise(musicBus, { at: t, f: 5000, ft: 'highpass', dur: 0.09, vol: 0.05, attack: 0.04 });
    const b = song.bass[s16];
    if (b != null) tone(grit, { at: t, f: degree(tr, chord + b, -1), dur: six * 1.4, vol: 0.6, type: 'sawtooth', lp: 700 });
    if (s16 === 0) {
      tone(musicBus, { at: t, f: degree(tr, chord, -1), dur: six * 16, vol: 0.22, attack: 0.2, type: 'triangle' });
      if (part >= 1) [0, 4].forEach((k) => brass(t, degree(tr, chord + k, 0), six * 7, 0.07));
    }
    const n = part >= 2 && s16 % 8 === 0 ? song.lead[((bar % 8) * 4) + s16 / 4] : null;
    if (n != null) {
      brass(t, degree(tr, n, 1), six * 8, 0.085);
      if (part === 3) brass(t, degree(tr, n, 0), six * 8, 0.07);
    }
  }

  function playStep(tr, t, i) {
    if (tr.style === 'tech') return playTech(tr, t, i);
    if (tr.style === 'iron') return playIron(tr, t, i);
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
      const list = playlist();
      const tr = list[trackIdx % list.length];
      if (!song) song = compose(tr);
      playStep(tr, nextTime, step);
      nextTime += 15 / tr.bpm;
      if (++step >= 16 * 32) {
        step = 0;
        trackIdx = (trackIdx + 1) % playlist().length;
        song = null;
        nextTime += 1;
      }
    }
  }

  // Fade the music out and back up; either part may be zero seconds.
  function fadeMusic(down, up) {
    const g = musicBus.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(down ? g.value : 0, t);
    if (down) g.linearRampToValueAtTime(0, t + down);
    g.linearRampToValueAtTime(musicVol * 0.5, t + down + up);
    if (down) nextTime = Math.max(nextTime, t + down);
  }

  function startMusic() {
    if (timer || !ctx) return;
    nextTime = ctx.currentTime + 0.1;
    fadeMusic(0, 1.6);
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
      trackIdx = (trackIdx + 1) % playlist().length;
    }
  }

  function setVolume(m, s) {
    if (m != null) musicVol = clamp(m, 0, 1);
    if (s != null) sfxVol = clamp(s, 0, 1);
    if (ctx) {
      musicBus.gain.cancelScheduledValues(ctx.currentTime);
      musicBus.gain.setTargetAtTime(musicVol * 0.5, ctx.currentTime, 0.05);
      sfxBus.gain.setTargetAtTime(sfxVol, ctx.currentTime, 0.05);
    }
  }

  MC.Audio = {
    init, sfx, handle, say, music, setVolume, ambience, engines,
    get muted() { return muted; },
    set muted(v) {
      muted = !!v;
      if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.03);
      if (muted && globalThis.speechSynthesis) speechSynthesis.cancel();
    },
    tracks: TRACKS.map((t) => t.name),
  };
})();
