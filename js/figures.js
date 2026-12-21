// IRON VERDICT — people and war dogs for the 3D renderer. Original procedural meshes.
// Figures are about 1 model unit tall, face +x, y up, right hand side +z. They are built in the
// firing pose; the vertex shader (GLSL below) lowers the weapon, bends knees and swings limbs.
// aAnim per vertex: x = part code, y/z = joint weights.
//   11 left leg, 12 right leg (y hip weight, z knee weight)   13 weapon and arms (y weight)
//   14 torso and head (y lean weight)   15/16 free left/right arm   17/18 dog leg pairs
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  'use strict';

  // pose = vec4(walk, aim, recoil, buckle)
  const GLSL = `
  void figRot(inout vec3 p, vec2 piv, float a) { vec2 r = p.xy - piv; float c = cos(a), s = sin(a); p.xy = piv + vec2(c * r.x - s * r.y, s * r.x + c * r.y); }
  vec3 figPose(vec3 p, vec3 an, vec4 po, float ph, float t) {
    float code = an.x, walk = po.x, aim = po.y, rec = po.z, bk = po.w;
    if (code > 16.5) {
      float side = code < 17.5 ? 0.0 : 3.14159, f = p.x > 0.0 ? 1.0 : -1.0;
      vec2 hip = vec2(0.17 * f, 0.29), knee = vec2(0.165 * f, 0.155);
      figRot(p, knee, -max(0.0, cos(ph + side)) * 0.9 * walk * f * an.z);
      figRot(p, hip, sin(ph + side) * 0.55 * walk * an.y);
      return p;
    }
    if (code < 12.5) {
      float side = code < 11.5 ? 0.0 : 3.14159;
      float swing = sin(ph + side) * 0.45 * walk + (1.0 - walk) * aim * (code < 11.5 ? 0.2 : -0.17);
      float bend = -max(0.0, cos(ph + side)) * 1.0 * walk - (1.0 - walk) * aim * 0.12 - bk * 1.15;
      figRot(p, vec2(0.0, 0.285), bend * an.z);
      figRot(p, vec2(0.0, 0.52), (swing + bk * 0.6) * an.y);
      p.y += abs(cos(ph)) * 0.02 * walk * (1.0 - an.z) - bk * 0.075 * (1.0 - an.z);
      return p;
    }
    if (code < 13.5) {
      float low = 1.0 - aim;
      figRot(p, vec2(0.02, 0.77), (-0.58 * low + 0.1 * rec) * an.y);
      p.x -= 0.035 * rec * an.y;
      p.y -= 0.025 * low * an.y;
    } else if (code > 14.5) {
      figRot(p, vec2(0.0, 0.78), (sin(ph + (code < 15.5 ? 3.14159 : 0.0)) * 0.5 * walk + bk * 0.9) * an.y);
    }
    float w = code < 14.5 && code > 13.5 ? an.y : 1.0;
    figRot(p, vec2(0.0, 0.55), (-0.1 * walk - 0.08 * aim + 0.06 * rec - 0.25 * bk) * w);
    p.y += abs(cos(ph)) * 0.02 * walk - bk * 0.075 + sin(t * 1.8) * 0.0035 * w;
    return p;
  }
  `;

  // camo: 11 blotches, 12 digital, 13 tiger stripe; 15 is plain webbing
  function create(E) {
    const { mat, M, Geo } = E;
    const MC_ = new Map();
    const C = (hex, kind, rough, team, emis) => {
      const key = hex + '|' + kind + '|' + rough + '|' + team + '|' + emis;
      let m = MC_.get(key);
      if (!m) MC_.set(key, (m = mat(hex, rough == null ? 0.88 : rough, 0.02, emis || 0, team || 0, kind == null ? 15 : kind)));
      return m;
    };
    const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
    const TEAM = mat('#ffffff', 0.62, 0.05, 0.16, 1, 15);
    const BOOT = mat('#2a2018', 0.75, 0.05, 0, 0, 15), SOLE = mat('#121010', 0.9, 0, 0, 0, 5), GLOVE = mat('#201d1a', 0.85, 0, 0, 0, 15);
    const GUN = mat('#26282a', 0.42, 0.75, 0, 0, 4), GUNL = mat('#4a4e52', 0.38, 0.8, 0, 0, 4), STOCK = mat('#5a3a22', 0.6, 0, 0, 0, 6);
    const LENS = mat('#0c1418', 0.1, 0.6, 0.1, 0, 8), BRASS = mat('#a8853a', 0.4, 0.85, 0, 0, 4), EYE = mat('#17110e', 0.6, 0, 0, 0, 5);
    const SKINS = ['#c99774', '#a97653', '#d6a987', '#83573c', '#b98563', '#5f3f2d'];
    const HAIR = ['#1c1410', '#3a2616', '#141212', '#5a3c20'];

    const UNIFORMS = {
      meadow: { suit: '#6b7048', camo: 11, gear: '#8a7a54', helm: '#5f6644', head: 'highcut' },
      ember: { suit: '#66583e', camo: 11, gear: '#4e3b2a', helm: '#4a4a34', head: 'steel' },
      skarn: { suit: '#56663a', camo: 11, gear: '#6b6440', helm: '#4c5832', head: 'highcut', scarf: '#3f5030', scrim: true },
      caldera: { suit: '#6a3a2a', camo: 13, gear: '#2b2523', helm: '#2e2826', head: 'highcut', goggles: '#ff7a18', scarf: '#8a3016' },
      norvale: { suit: '#56698c', camo: 12, gear: '#343d52', helm: '#46587e', head: 'highcut', headset: true, nvg: true },
      meridian: { suit: '#8fb0a4', camo: 12, gear: '#2c6664', helm: '#3f7a74', head: 'boonie', scarf: '#d8d8cc' },
      varkos: { suit: '#6a6454', camo: 15, gear: '#43302a', helm: '#4a4a40', head: 'steel', band: '#7c1a14', coat: true },
      ashkar: { suit: '#c0a070', camo: 12, gear: '#8a6e42', helm: '#b0925c', head: 'wrap', scarf: '#d8c090' },
      hollowmere: { suit: '#4c5a26', camo: 11, gear: '#332f1c', helm: '#39421f', head: 'steel', mask: true },
      tundrak: { suit: '#d4d9de', camo: 11, gear: '#7a8088', helm: '#e4e8ec', head: 'fur', scarf: '#8b9096' },
    };

    // ---------------------------------------------------------------- roster
    const CR = {
      m_infantry: { gun: 'rifle' },
      m_engineer: { gun: 'torch', head: 'hard', suit: '#8a6a30', camo: 15, gear: '#4c5054', vest: '#e0a018', pack: 'tool' },
      m_dog: { quad: true, fur: '#a8763c', saddle: '#1d1713', gear: '#6c6a48' },
      m_rocketeer: { gun: 'rotary', head: 'full', suit: '#55657c', camo: 12, gear: '#39414e', helm: '#7c8894', visor: '#ff8a1a', pack: 'jet', s: 1.04 },
      m_sniper: { gun: 'sniper', head: 'ghillie', suit: '#5c5e36', camo: 11, gear: '#454628', pack: 'none', ghillie: true },
      m_spy: { gun: 'pistol', head: 'fedora', suit: '#3a3a42', camo: 15, gear: '#222228', coat: true, pack: 'none', civil: true },
      m_hero: { gun: 'carbine', head: 'beret', suit: '#46545e', camo: 12, gear: '#23272b', pack: 'satchel', beard: true, bulk: 1.08, s: 1.08, headset: true },
      e_infantry: { gun: 'rifle' },
      e_engineer: { gun: 'wrench', head: 'weld', suit: '#74482c', camo: 15, gear: '#3a2a1e', pack: 'tool', apron: true },
      e_dog: { quad: true, fur: '#2e2622', saddle: '#100d0c', gear: '#4a2c22', tan: '#8a5a30', s: 1.08 },
      e_flak: { gun: 'mg', head: 'steel', pack: 'drum', bulk: 1.1, s: 1.04 },
      e_shock: { gun: 'arc', head: 'full', suit: '#5c5e62', camo: 15, gear: '#8a5a30', helm: '#9a6236', visor: '#48d8ff', pack: 'cells', bulk: 1.3, s: 1.06, armour: true },
      e_bomber: { gun: 'launcher', head: 'steel', pack: 'rockets', goggles: '#ff9020' },
      e_mind: { gun: 'psi', head: 'skull', suit: '#4a2830', camo: 15, gear: '#1e1618', coat: true, pack: 'none' },
      e_hero: { gun: 'carbine', head: 'peak', suit: '#5a3c30', camo: 15, gear: '#1c1614', coat: true, pack: 'none', medals: true, bulk: 1.1, s: 1.1 },
      u_blight: { gun: 'sprayer', head: 'steel', mask: true, suit: '#5a622e', camo: 11, gear: '#2c2c1a', helm: '#3c4220', pack: 'tanks', coat: true, bulk: 1.15, s: 1.06 },
      c_vane: { gun: 'pistol', head: 'peak', suit: '#3c4c66', camo: 15, gear: '#1e2430', coat: true, pack: 'none', cape: '#6e1e2a', medals: true, epaulettes: true, hair: '#8a8478' },
      c_roe: { gun: 'sprayer', head: 'weld', suit: '#6e3c24', camo: 15, gear: '#2a2220', pack: 'tanks', armour: true, bulk: 1.18, apron: true },
      c_quinn: { gun: 'arc', head: 'bare', suit: '#b8c0c6', camo: 15, gear: '#4a5a68', coat: true, pack: 'cells', headset: true, goggles: '#30d8ff', hair: '#6a2c18', bulk: 0.94 },
      c_marr: { gun: 'carbine', head: 'full', suit: '#6a5434', camo: 12, gear: '#3a2c1e', helm: '#8a6a3a', visor: '#ffc050', pack: 'jet', wings: true, scarf: '#a82018' },
      c_korr: { gun: 'hammer', head: 'heavy', suit: '#4c4a46', camo: 15, gear: '#2e2c2a', helm: '#55524c', visor: '#ff2a18', armour: true, bulk: 1.45, s: 1.1, pack: 'armourpack' },
      c_sahra: { gun: 'sniper', head: 'veil', suit: '#b09060', camo: 12, gear: '#6a4a2c', helm: '#7a4a30', pack: 'none', cape: '#7a5030', bulk: 0.92 },
      c_nettle: { gun: 'launcher2', head: 'hood', suit: '#454a2a', camo: 11, gear: '#2a2a18', helm: '#2c3820', mask: true, pack: 'tanks', cape: '#26301c' },
      c_hakon: { gun: 'axe', head: 'bare', suit: '#56687c', camo: 15, gear: '#3a342e', armour: true, pack: 'none', mantle: true, beard: true, hair: '#b88a48', cape: '#26384e', bulk: 1.35, s: 1.12 },
    };

    // ---------------------------------------------------------------- mesh helpers
    function tools(S, lo) {
      const G = S.G;
      const v = new THREE.Vector3();
      // smooth tube through rings [x, y, z, ra, rb, w1, w2]; ra = front/back (or up), rb = side
      function loft(code, rings, m, seg) {
        const n = lo ? Math.max(5, (seg || 10) >> 1) : seg || 10;
        if (lo && rings.length > 4) rings = rings.filter((r, i) => i === 0 || i === rings.length - 1 || !(i & 1));
        const P = rings.map((r, i) => {
          const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)];
          const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
          // frame: u is the front (or up) direction, w the side
          const ref = Math.abs(d.x) > 0.75 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
          const u = ref.addScaledVector(d, -ref.dot(d)).normalize(), w = new THREE.Vector3().crossVectors(u, d).normalize();
          const out = [];
          for (let j = 0; j < n; j++) {
            const t = (j / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
            out.push(new THREE.Vector3(r[0], r[1], r[2]).addScaledVector(u, c * r[3]).addScaledVector(w, s * r[4]));
          }
          return out;
        });
        const centre = rings.map((r) => new THREE.Vector3(r[0], r[1], r[2]));
        const an = rings.map((r) => [code, r[5] == null ? 1 : r[5], r[6] || 0]);
        const N = P.map((ring, i) => ring.map((p, j) => {
          const a = P[Math.max(0, i - 1)][j], b = P[Math.min(P.length - 1, i + 1)][j];
          const along = new THREE.Vector3().subVectors(b, a), round = new THREE.Vector3().subVectors(ring[(j + 1) % n], ring[(j + n - 1) % n]);
          const nn = new THREE.Vector3().crossVectors(round, along).normalize();
          if (nn.dot(v.subVectors(p, centre[i])) < 0) nn.negate();
          return nn;
        }));
        const tri = (a, b, c) => {
          const pa = P[a[0]][a[1]], e1 = new THREE.Vector3().subVectors(P[b[0]][b[1]], pa), e2 = new THREE.Vector3().subVectors(P[c[0]][c[1]], pa);
          const order = e1.cross(e2).dot(N[a[0]][a[1]]) < 0 ? [a, c, b] : [a, b, c];
          for (const q of order) G.vert(P[q[0]][q[1]], N[q[0]][q[1]], m, an[q[0]]);
        };
        for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j < n; j++) {
          const k = (j + 1) % n;
          tri([i, j], [i, k], [i + 1, k]); tri([i, j], [i + 1, k], [i + 1, j]);
        }
        for (const end of [0, P.length - 1]) {
          const other = end ? end - 1 : 1;
          const dir = new THREE.Vector3().subVectors(centre[end], centre[other]).normalize();
          const tip = centre[end].clone().addScaledVector(dir, Math.min(rings[end][3], rings[end][4]) * 0.45);
          for (let j = 0; j < n; j++) {
            const k = (j + 1) % n, a = P[end][j], b = P[end][k];
            const face = new THREE.Vector3().subVectors(a, tip).cross(new THREE.Vector3().subVectors(b, tip));
            const flip = face.dot(dir) < 0;
            G.vert(tip, dir, m, an[end]);
            G.vert(flip ? b : a, N[end][flip ? k : j], m, an[end]);
            G.vert(flip ? a : b, N[end][flip ? j : k], m, an[end]);
          }
        }
      }
      const A = (code, w1, w2) => [code, w1 == null ? 1 : w1, w2 || 0];
      const blob = (code, x, y, z, rx, ry, rz, m, w1, w2, o) => S.ball(x, y, z, rx, m, Object.assign({ seg: lo ? 6 : 9, rows: lo ? 4 : 6, sy: ry / rx, sz: rz / rx, anim: A(code, w1, w2) }, o));
      const box = (code, x, y, z, sx, sy, sz, m, o, w1, w2) => S.box(x, y - sy / 2, z, sx, sy, sz, m, Object.assign({ anim: A(code, w1, w2), b: lo ? 0 : Math.min(0.012, Math.min(sx, sy, sz) * 0.3) }, o));
      const rod = (code, a, b, r, m, o) => S.rod(a, b, r, m, Object.assign({ anim: A(code), seg: lo ? 4 : 7 }, o));
      return { loft, blob, box, rod, A };
    }

    // two-segment arm from shoulder to hand
    function arm(T, code, sh, el, hand, bulk, sleeve, cuff, glove) {
      const k = Math.sqrt(bulk), r = (p, q, t, ra) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, ra * k, ra * k];
      T.loft(code, [r(sh, el, 0, 0.04), r(sh, el, 0.35, 0.041), r(sh, el, 0.75, 0.034), r(sh, el, 1, 0.034), r(el, hand, 0.3, 0.035), r(el, hand, 0.7, 0.028), r(el, hand, 0.92, 0.023)], sleeve, 9);
      T.blob(code, el[0], el[1], el[2], 0.035 * k, 0.035 * k, 0.035 * k, sleeve);
      const w = r(el, hand, 0.86, 0);
      T.rod(code, [w[0], w[1], w[2]], r(el, hand, 0.95, 0).slice(0, 3), 0.029 * k, cuff, {});
      T.blob(code, hand[0], hand[1], hand[2], 0.033, 0.028, 0.027, glove);
      // shoulder patch in the player's colour
      const s = Math.sign(sh[2]), p = r(sh, el, 0.42, 0);
      T.box(code, p[0], p[1] + 0.006, p[2] + s * 0.037 * k, 0.052, 0.052, 0.012, TEAM);
    }

    function leg(T, code, s, bulk, pants, pad, armour) {
      const b = Math.sqrt(bulk), z = (y) => s * (0.066 + (0.52 - y) * 0.055) * (0.9 + bulk * 0.1);
      const ring = (x, y, ra, rb, hip, knee) => [x, y, z(y), ra * b, rb * b, hip, knee];
      T.loft(code, [ring(0, 0.565, 0.058, 0.05, 0, 0), ring(0, 0.515, 0.072, 0.064, 0.45, 0), ring(0.004, 0.455, 0.07, 0.062, 0.95, 0), ring(0.006, 0.38, 0.059, 0.054, 1, 0),
        ring(0.004, 0.31, 0.047, 0.045, 1, 0.12), ring(0.004, 0.285, 0.046, 0.044, 1, 0.5), ring(0.002, 0.26, 0.046, 0.044, 1, 0.9), ring(-0.008, 0.215, 0.054, 0.048, 1, 1), ring(-0.004, 0.15, 0.043, 0.04, 1, 1), ring(0, 0.118, 0.046, 0.044, 1, 1)], pants, 10);
      T.loft(code, [ring(0, 0.135, 0.039, 0.038, 1, 1), ring(0.002, 0.09, 0.037, 0.036, 1, 1), ring(0.012, 0.045, 0.047, 0.04, 1, 1)], BOOT, 9);
      T.loft(code, [[-0.035, 0.035, z(0.035), 0.03, 0.036, 1, 1], [0.02, 0.036, z(0.035), 0.034, 0.042, 1, 1], [0.09, 0.028, z(0.035), 0.022, 0.034, 1, 1]], BOOT, 9);
      T.box(code, 0.025, 0.008, z(0.03), 0.145, 0.018, 0.078, SOLE, {}, 1, 1);
      T.blob(code, 0.032 * b, 0.285, z(0.285), 0.02, 0.045, 0.036, pad, 1, 0.6);
      if (armour) { T.box(code, 0.062 * b, 0.415, z(0.415), 0.022, 0.11, 0.07 * b, pad, {}, 1, 0); T.box(code, 0.04 * b, 0.185, z(0.185), 0.022, 0.12, 0.062 * b, pad, {}, 1, 1); }
      // thigh pocket
      else T.box(code, 0, 0.41, z(0.41) + s * 0.056 * b, 0.066, 0.08, 0.026, pants, {}, 1, 0);
    }

    // ---------------------------------------------------------------- headgear
    // head centre is at (0.01, 0.918)
    function head(T, d, U, skin, hair, cloth, gear, lo) {
      const c = 14, hx = 0.008, hy = 0.918;
      T.loft(c, [[0, 0.825, 0, 0.04, 0.042], [0.004, 0.865, 0, 0.033, 0.034], [0.01, 0.89, 0, 0.033, 0.034]], skin, 9);
      const kind = d.head;
      const closed = kind === 'full' || kind === 'heavy' || kind === 'weld' || kind === 'skull';
      if (kind !== 'full' && kind !== 'heavy') {
        T.blob(c, hx, hy, 0, 0.053, 0.064, 0.047, skin);
        T.blob(c, hx + 0.014, hy - 0.03, 0, 0.04, 0.032, 0.037, skin);
        if (!lo) {
          T.blob(c, hx + 0.053, hy - 0.006, 0, 0.011, 0.017, 0.01, skin);
          for (const s of [-1, 1]) {
            T.blob(c, hx + 0.0485, hy + 0.008, s * 0.019, 0.004, 0.0035, 0.007, EYE);
            T.box(c, hx + 0.048, hy + 0.02, s * 0.02, 0.007, 0.0045, 0.022, C(hair, 15));
            T.blob(c, hx - 0.004, hy - 0.004, s * 0.048, 0.012, 0.018, 0.008, skin);
          }
          T.box(c, hx + 0.049, hy - 0.03, 0, 0.006, 0.007, 0.024, C('#7a4438', 5));
        }
        T.blob(c, hx - 0.012, hy + 0.012, 0, 0.052, 0.058, 0.05, C(hair, 15));
        if (d.beard) { T.blob(c, hx + 0.032, hy - 0.043, 0, 0.028, 0.03, 0.033, C(hair, 15)); T.box(c, hx + 0.05, hy - 0.022, 0, 0.012, 0.01, 0.036, C(hair, 15)); }
      }
      const h = C(d.helm || U.helm, 15, 0.7), hd = C(shade(d.helm || U.helm, 0.6), 15, 0.7);
      const dome = (y0, rx, rz, height, m, x0) => {
        x0 = x0 == null ? 0 : x0;
        T.loft(c, [[x0, y0, 0, rx, rz], [x0, y0 + height * 0.35, 0, rx * 0.98, rz * 0.98], [x0, y0 + height * 0.68, 0, rx * 0.82, rz * 0.82], [x0, y0 + height * 0.9, 0, rx * 0.52, rz * 0.52], [x0, y0 + height, 0, rx * 0.16, rz * 0.16]], m, 13);
      };
      const stripe = (y, rx, rz, x0) => T.loft(c, [[x0 || 0, y, 0, rx, rz], [x0 || 0, y + 0.012, 0, rx * 0.995, rz * 0.995]], TEAM, 13);
      if (kind === 'highcut') {
        dome(0.945, 0.069, 0.064, 0.072, h);
        T.blob(c, -0.03, 0.943, 0, 0.048, 0.034, 0.064, h);
        stripe(0.958, 0.0705, 0.0655);
        for (const s of [-1, 1]) T.box(c, 0, 0.946, s * 0.063, 0.07, 0.016, 0.01, hd);
        T.box(c, 0.067, 0.972, 0, 0.018, 0.026, 0.03, GUN);
        for (const s of [-1, 1]) T.rod(c, [0.004, 0.95, s * 0.056], [0.035, 0.87, s * 0.04], 0.004, gear);
      } else if (kind === 'steel') {
        dome(0.94, 0.074, 0.07, 0.085, h);
        T.loft(c, [[-0.008, 0.918, 0, 0.088, 0.086], [-0.002, 0.945, 0, 0.074, 0.07]], h, 13);
        stripe(0.952, 0.0755, 0.0715);
        if (U.band && !d.helm) T.loft(c, [[0, 0.976, 0, 0.069, 0.065], [0, 0.99, 0, 0.062, 0.058]], C(U.band, 15), 13);
        for (const s of [-1, 1]) T.rod(c, [0.004, 0.93, s * 0.058], [0.035, 0.87, s * 0.038], 0.0045, gear);
      } else if (kind === 'boonie') {
        T.loft(c, [[0, 0.954, 0, 0.11, 0.108], [0, 0.966, 0, 0.066, 0.063]], h, 14);
        dome(0.958, 0.064, 0.061, 0.06, h); stripe(0.968, 0.0655, 0.0625);
      } else if (kind === 'fur') {
        dome(0.94, 0.074, 0.07, 0.09, h);
        const fur = C('#4e4034', 3, 1);
        T.loft(c, [[0.002, 0.944, 0, 0.081, 0.078], [0.002, 0.982, 0, 0.078, 0.075]], fur, 12);
        for (const s of [-1, 1]) T.blob(c, -0.006, 0.915, s * 0.062, 0.035, 0.05, 0.019, fur);
        stripe(0.99, 0.069, 0.066);
      } else if (kind === 'wrap') {
        dome(0.942, 0.071, 0.067, 0.076, h);
        const sc = C(U.scarf, 15, 0.95);
        T.loft(c, [[-0.055, 0.83, 0, 0.028, 0.074], [-0.052, 0.89, 0, 0.034, 0.07], [-0.028, 0.95, 0, 0.05, 0.072]], sc, 10);
        stripe(0.958, 0.0725, 0.0685);
      } else if (kind === 'hard') {
        dome(0.946, 0.072, 0.068, 0.078, C('#e8b018', 15, 0.45));
        T.loft(c, [[0.008, 0.944, 0, 0.092, 0.082], [0.004, 0.954, 0, 0.072, 0.068]], C('#e8b018', 15, 0.45), 13);
        stripe(0.962, 0.0735, 0.0695);
        T.box(c, 0.071, 0.978, 0, 0.022, 0.024, 0.032, C('#fff0c0', 8, 0.3, 0, 1.2));
      } else if (kind === 'weld') {
        dome(0.944, 0.07, 0.066, 0.074, h);
        T.loft(c, [[0.05, 0.87, 0, 0.024, 0.042], [0.064, 0.91, 0, 0.026, 0.05], [0.058, 0.956, 0, 0.022, 0.048]], C('#3a3632', 15, 0.55), 10);
        T.box(c, 0.089, 0.925, 0, 0.008, 0.018, 0.056, C('#ff7a14', 8, 0.3, 0, 1.4));
        stripe(0.966, 0.069, 0.065);
      } else if (kind === 'full') {
        T.blob(c, 0.006, 0.93, 0, 0.07, 0.084, 0.064, h);
        T.blob(c, 0.04, 0.932, 0, 0.042, 0.027, 0.052, C(d.visor || '#48d8ff', 8, 0.2, 0, 0.55));
        T.blob(c, 0.052, 0.89, 0, 0.026, 0.026, 0.036, hd);
        stripe(0.972, 0.062, 0.057);
      } else if (kind === 'heavy') {
        T.blob(c, 0.006, 0.925, 0, 0.074, 0.078, 0.072, h);
        T.box(c, 0.072, 0.935, 0, 0.014, 0.018, 0.082, C(d.visor || '#ff3018', 8, 0.2, 0, 1.3));
        T.box(c, 0.066, 0.892, 0, 0.04, 0.05, 0.07, hd);
        T.box(c, 0, 0.996, 0, 0.11, 0.022, 0.03, TEAM);
      } else if (kind === 'beret') {
        T.loft(c, [[0, 0.962, 0, 0.058, 0.056], [-0.004, 0.982, 0.012, 0.066, 0.072], [-0.006, 0.997, 0.018, 0.042, 0.05]], TEAM, 12);
        T.box(c, 0.055, 0.978, -0.028, 0.012, 0.022, 0.02, BRASS);
      } else if (kind === 'peak') {
        T.loft(c, [[0, 0.958, 0, 0.057, 0.055], [0, 0.985, 0, 0.06, 0.058]], TEAM, 13);
        T.loft(c, [[0, 0.982, 0, 0.066, 0.064], [-0.002, 1.006, 0, 0.082, 0.08], [-0.004, 1.02, 0, 0.066, 0.064]], h === null ? gear : C(shade(d.suit, 0.8), 15), 13);
        T.blob(c, 0.064, 0.96, 0, 0.032, 0.007, 0.046, C('#101012', 15, 0.3));
        T.box(c, 0.066, 0.985, 0, 0.01, 0.024, 0.022, BRASS);
      } else if (kind === 'fedora') {
        T.loft(c, [[0, 0.958, 0, 0.098, 0.092], [0, 0.968, 0, 0.06, 0.058]], cloth, 14);
        dome(0.962, 0.058, 0.055, 0.06, cloth); stripe(0.972, 0.0595, 0.0565);
      } else if (kind === 'ghillie' || kind === 'hood' || kind === 'veil') {
        const m = C(d.helm || (kind === 'ghillie' ? '#4c5428' : '#59402c'), 15, 0.97);
        T.blob(c, -0.016, 0.944, 0, 0.068, 0.07, 0.066, m);
        T.loft(c, [[-0.05, 0.825, 0, 0.038, 0.085], [-0.046, 0.89, 0, 0.038, 0.066], [-0.03, 0.945, 0, 0.042, 0.062]], m, 10);
        if (kind === 'veil') T.blob(c, 0.04, 0.89, 0, 0.026, 0.028, 0.044, m);
        if (kind !== 'hood') stripe(0.967, 0.062, 0.062, -0.012);
      } else if (kind === 'skull') {
        T.blob(c, -0.004, 0.945, 0, 0.062, 0.05, 0.056, C('#141012', 15, 0.6));
        for (const s of [-1, 1]) T.blob(c, 0.03, 0.945, s * 0.052, 0.016, 0.016, 0.01, C('#ff2818', 8, 0.3, 0, 1.3));
      } else if (kind === 'bare') {
        T.blob(c, hx - 0.01, hy + 0.035, 0, 0.056, 0.042, 0.052, C(hair, 15));
        if (d.mantle) T.loft(c, [[-0.04, 0.945, 0, 0.035, 0.05], [-0.06, 0.87, 0, 0.026, 0.052], [-0.075, 0.81, 0, 0.018, 0.038]], C(hair, 15), 8);
      }
      if ((d.goggles || U.goggles) && !closed) {
        const lens = C(d.goggles || U.goggles, 8, 0.15, 0, 0.45), high = kind !== 'bare';
        T.blob(c, 0.062, high ? 0.958 : 0.926, 0, 0.016, 0.019, 0.047, lens);
      }
      if (d.headset || (U.headset && !d.quadruped && d.head === U.head)) {
        for (const s of [-1, 1]) T.blob(c, 0.002, 0.915, s * 0.06, 0.022, 0.03, 0.016, GUN);
        T.rod(c, [0.004, 0.9, 0.062], [0.055, 0.885, 0.028], 0.004, GUN);
      }
      if ((d.nvg || U.nvg) && kind === 'highcut') { for (const s of [-1, 1]) T.rod(c, [0.062, 0.998, s * 0.018], [0.11, 0.998, s * 0.018], 0.012, GUN); }
      if (d.mask) {
        const rub = C('#23261c', 5, 0.7);
        T.blob(c, 0.042, 0.898, 0, 0.032, 0.036, 0.042, rub);
        for (const s of [-1, 1]) { T.blob(c, 0.058, 0.926, s * 0.022, 0.011, 0.015, 0.015, C('#8cff20', 8, 0.2, 0, 0.7)); T.rod(c, [0.055, 0.89, s * 0.026], [0.082, 0.874, s * 0.048], 0.019, GUN); }
      }
    }

    // ---------------------------------------------------------------- weapons, built shouldered
    // returns { r: [elbow, hand], l: [elbow, hand], muzzle }
    function weapon(T, d, gear, lo) {
      const c = 13, gz = 0.056, y = 0.808;
      const B = (x, yy, z, sx, sy, sz, m, o) => T.box(c, x, yy, z, sx, sy, sz, m, o);
      const R = (a, b, r, m, o) => T.rod(c, a, b, r, m, o);
      const hold = (rh, lh, re, le, muzzle) => ({ r: [re || [0.02, 0.695, 0.185], rh], l: [le || [0.15, 0.69, -0.115], lh], muzzle: muzzle || [0.5, y] });
      const g = d.gun;
      if (g === 'rifle' || g === 'carbine') {
        const short = g === 'carbine' ? -0.04 : 0;
        B(0.035, y - 0.008, gz, 0.07, 0.056, 0.03, GUN);
        B(0.15, y, gz, 0.17, 0.056, 0.038, GUN);
        B(0.29 + short / 2, y + 0.004, gz, 0.12 + short, 0.044, 0.042, gear);
        R([0.33 + short, y + 0.01, gz], [0.47 + short, y + 0.01, gz], 0.01, GUN);
        R([0.45 + short, y + 0.01, gz], [0.495 + short, y + 0.01, gz], 0.017, GUN);
        B(0.195, y - 0.062, gz, 0.042, 0.085, 0.024, GUN, { rz: 0.28 });
        B(0.12, y - 0.047, gz, 0.028, 0.06, 0.026, GUN, { rz: -0.3 });
        B(0.15, y + 0.043, gz, 0.085, 0.028, 0.022, GUNL);
        B(0.38 + short, y + 0.028, gz, 0.012, 0.03, 0.01, GUN);
        if (g === 'carbine') R([0.43, y + 0.01, gz], [0.53, y + 0.01, gz], 0.019, GUN);
        return hold([0.12, y - 0.042, gz + 0.008], [0.29 + short, y - 0.026, gz - 0.008], null, null, [0.5 + short, y + 0.01]);
      }
      if (g === 'sniper') {
        B(0.04, y - 0.01, gz, 0.09, 0.062, 0.03, STOCK);
        B(0.16, y, gz, 0.18, 0.048, 0.034, STOCK);
        B(0.29, y + 0.012, gz, 0.11, 0.03, 0.03, STOCK);
        R([0.24, y + 0.022, gz], [0.62, y + 0.022, gz], 0.01, GUN);
        R([0.58, y + 0.022, gz], [0.645, y + 0.022, gz], 0.018, GUN);
        R([0.09, y + 0.065, gz], [0.26, y + 0.065, gz], 0.018, GUN);
        R([0.24, y + 0.065, gz], [0.285, y + 0.065, gz], 0.025, GUN);
        for (const x of [0.12, 0.22]) B(x, y + 0.042, gz, 0.014, 0.03, 0.012, GUNL);
        B(0.12, y - 0.045, gz, 0.028, 0.058, 0.026, STOCK, { rz: -0.35 });
        for (const s of [-1, 1]) R([0.42, y + 0.016, gz], [0.46, y - 0.05, gz + s * 0.035], 0.006, GUN);
        return hold([0.12, y - 0.042, gz + 0.008], [0.3, y - 0.018, gz - 0.01], null, null, [0.64, y + 0.022]);
      }
      if (g === 'mg' || g === 'rotary') {
        const yy = 0.73, z = 0.09;
        B(0.13, yy, z, 0.24, 0.095, 0.07, GUN);
        if (g === 'rotary') for (const a of [0, 1.26, 2.52, 3.77, 5.03]) R([0.24, yy + Math.cos(a) * 0.024, z + Math.sin(a) * 0.024], [0.5, yy + Math.cos(a) * 0.024, z + Math.sin(a) * 0.024], 0.008, GUNL);
        else for (const s of [-1, 1]) R([0.22, yy + 0.015, z + s * 0.018], [0.5, yy + 0.015, z + s * 0.018], 0.013, GUN);
        R([0.3, yy, z], [0.33, yy, z], 0.04, GUNL); R([0.47, yy, z], [0.5, yy, z], 0.037, GUNL);
        B(0.13, yy - 0.085, z, 0.085, 0.08, 0.075, C('#4c5030', 15));
        B(0.13, yy + 0.07, z, 0.11, 0.018, 0.02, GUN); B(0.18, yy + 0.055, z, 0.014, 0.03, 0.014, GUN);
        return hold([0.03, yy, z + 0.035], [0.18, yy + 0.07, z - 0.02], [-0.07, 0.68, 0.2], [0.09, 0.66, -0.12], [0.52, yy + 0.01]);
      }
      if (g === 'launcher' || g === 'launcher2') {
        if (g === 'launcher') {
          const yy = 0.875, z = 0.115, olive = C('#545c32', 15, 0.6);
          R([-0.21, yy, z], [0.33, yy, z], 0.042, olive, { seg: 11 });
          R([-0.25, yy, z], [-0.2, yy, z], 0.055, GUN, { seg: 11 }); R([0.31, yy, z], [0.35, yy, z], 0.052, GUN, { seg: 11 });
          R([0.35, yy, z], [0.4, yy, z], 0.036, C('#8a2418', 15), { r2: 0.006, seg: 10 });
          B(0.14, yy + 0.05, z - 0.025, 0.06, 0.035, 0.024, GUN);
          B(0.1, yy - 0.065, z - 0.004, 0.026, 0.06, 0.024, GUN); B(0.23, yy - 0.062, z - 0.012, 0.024, 0.055, 0.022, GUN);
          return hold([0.1, yy - 0.072, z], [0.23, yy - 0.068, z - 0.016], [-0.01, 0.73, 0.2], [0.13, 0.72, -0.07], [0.38, yy]);
        }
        B(0.07, y - 0.02, gz, 0.11, 0.055, 0.032, GUN);
        R([0.12, y - 0.01, gz], [0.34, y, gz], 0.034, C('#4c5428', 15, 0.6));
        R([0.16, y - 0.035, gz], [0.24, y - 0.033, gz], 0.055, GUN, { seg: 11 });
        R([0.33, y, gz], [0.36, y, gz], 0.04, C('#8cff20', 8, 0.3, 0, 0.7));
        return hold([0.11, y - 0.055, gz], [0.29, y - 0.045, gz - 0.01], null, null, [0.38, y]);
      }
      if (g === 'sprayer') {
        const yy = 0.72, z = 0.1;
        R([0.03, yy, z], [0.34, yy + 0.015, z], 0.024, GUN);
        R([0.34, yy + 0.015, z], [0.43, yy + 0.02, z], 0.03, GUNL, { r2: 0.046 });
        R([0.12, yy - 0.05, z], [0.25, yy - 0.045, z], 0.036, C('#8a2818', 15, 0.6));
        B(0.07, yy - 0.04, z, 0.028, 0.06, 0.026, GUN);
        R([-0.11, 0.62, 0.06], [0.04, yy - 0.015, z], 0.014, SOLE);
        T.blob(c, 0.435, yy + 0.02, z, 0.014, 0.014, 0.014, C('#ffa830', 8, 0.3, 0, 1.5));
        return hold([0.07, yy - 0.035, z + 0.005], [0.22, yy - 0.02, z - 0.03], [-0.06, 0.67, 0.19], [0.1, 0.65, -0.09], [0.45, yy + 0.02]);
      }
      if (g === 'arc') {
        const glow = C('#50e0ff', 8, 0.3, 0, 1.6), cu = C('#b06c38', 4, 0.4);
        B(0.1, y - 0.015, gz, 0.2, 0.075, 0.055, GUNL);
        for (const x of [0.23, 0.27, 0.31]) R([x, y - 0.005, gz], [x + 0.018, y - 0.005, gz], 0.038, cu);
        R([0.2, y - 0.005, gz], [0.39, y - 0.005, gz], 0.014, GUN);
        T.blob(c, 0.4, y - 0.005, gz, 0.027, 0.027, 0.027, glow);
        B(0.1, y - 0.07, gz, 0.028, 0.055, 0.026, GUN);
        return hold([0.1, y - 0.064, gz], [0.26, y - 0.04, gz - 0.02], null, null, [0.42, y]);
      }
      if (g === 'pistol') {
        const x = 0.27;
        B(x + 0.025, y + 0.022, 0.012, 0.11, 0.034, 0.028, GUN);
        B(x - 0.005, y - 0.012, 0.012, 0.032, 0.06, 0.026, GUN, { rz: -0.25 });
        return hold([x - 0.012, y - 0.012, 0.028], [x - 0.004, y - 0.022, -0.008], [0.11, 0.73, 0.14], [0.11, 0.72, -0.13], [x + 0.1, y + 0.025]);
      }
      if (g === 'torch' || g === 'wrench') {
        const yy = 0.745;
        if (g === 'torch') {
          B(0.19, yy, 0.02, 0.15, 0.05, 0.048, C('#b02a18', 15, 0.5)); R([0.26, yy, 0.02], [0.36, yy - 0.01, 0.02], 0.012, GUNL);
          B(0.14, yy - 0.045, 0.02, 0.028, 0.06, 0.026, GUN);
          T.blob(c, 0.37, yy - 0.012, 0.02, 0.018, 0.018, 0.018, C('#60e8ff', 8, 0.3, 0, 1.8));
        } else {
          R([0.06, yy - 0.02, 0.05], [0.34, yy + 0.02, 0.0], 0.018, GUNL);
          for (const s of [-1, 1]) B(0.375, yy + 0.025 + s * 0.032, -0.006, 0.07, 0.026, 0.028, GUNL, { rz: 0.14 });
          B(0.345, yy + 0.02, -0.002, 0.035, 0.085, 0.03, GUNL);
        }
        return hold([0.13, yy - 0.03, 0.04], [0.23, yy - 0.01, 0.0], [0.0, 0.68, 0.18], [0.09, 0.67, -0.12], [0.37, yy]);
      }
      if (g === 'hammer' || g === 'axe') {
        const a = [0.1, 0.6, 0.17], b = [0.27, 0.99, -0.14];
        R(a, b, 0.021, g === 'axe' ? STOCK : GUN);
        const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        const tip = at(1.02);
        if (g === 'hammer') { B(tip[0], tip[1], tip[2], 0.14, 0.12, 0.17, C('#3a3836', 4, 0.5), { rx: -0.67 }); B(tip[0], tip[1], tip[2], 0.15, 0.04, 0.18, TEAM, { rx: -0.67 }); }
        else {
          const steel = C('#b8c8d4', 4, 0.25);
          B(tip[0] + 0.02, tip[1] - 0.02, tip[2] - 0.05, 0.035, 0.17, 0.1, steel, { rx: -0.67 });
          B(tip[0] + 0.02, tip[1] - 0.055, tip[2] - 0.095, 0.018, 0.21, 0.04, steel, { rx: -0.67 });
          B(tip[0] - 0.005, tip[1] + 0.03, tip[2] + 0.04, 0.035, 0.05, 0.07, GUNL, { rx: -0.67 });
        }
        return hold(at(0.22), at(0.62), [0.03, 0.67, 0.2], [0.1, 0.71, -0.17], [0.3, 0.8]);
      }
      if (g === 'psi') return hold([0.045, 0.93, 0.066], [0.24, 0.73, -0.1], [0.08, 0.77, 0.2], [0.07, 0.7, -0.17], [0.3, 0.75]);
      return null;
    }

    // ---------------------------------------------------------------- the soldier
    function soldier(api, d, key) {
      const lo = d.lo, T = tools(api.body, lo), v = d.variant || 0;
      const nat = d.champ ? null : UNIFORMS[d.nation];
      const base = UNIFORMS[d.faction] || UNIFORMS.meadow;
      const U = nat || (d.champ ? {} : base);
      const line = d.gun === 'rifle' || d.gun === 'mg' || d.gun === 'launcher';
      const own = d.suit != null;                       // specialists keep their own colours
      const suitHex = own ? d.suit : U.suit, camo = own ? d.camo : U.camo;
      const gearHex = d.gear || U.gear;
      const bulk = d.bulk || 1;
      const D = Object.assign({}, d, {
        suit: suitHex, head: d.head && !(d.gun === 'mg' || d.gun === 'launcher') ? d.head : U.head || d.head,
        helm: d.helm || (own && nat ? undefined : d.helm), mask: d.mask || (line && U.mask), goggles: d.goggles || (line ? U.goggles : null),
        headset: d.headset || (line && U.headset), nvg: line && U.nvg,
      });
      const Uh = { helm: U.helm || shade(suitHex, 0.8), band: U.band, scarf: d.scarf || U.scarf || shade(suitHex, 1.2), head: D.head };
      const seed = [...key].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
      const skin = C(SKINS[(seed + v * 2) % SKINS.length], 5, 0.7);
      const hair = d.hair || HAIR[(seed + v) % HAIR.length];
      const suit = C(suitHex, camo, 0.92, 0, 0.09), pants = C(shade(suitHex, 0.86), camo, 0.92, 0, 0.07); // slight lift so uniforms read in shadow
      const gear = C(gearHex, 15, 0.8, 0, 0.05), gearD = C(shade(gearHex, 0.65), 15, 0.8);
      const pad = d.armour ? C(shade(gearHex, 1.25), 4, 0.45) : gearD;
      const b = Math.sqrt(bulk);

      for (const s of [-1, 1]) leg(T, s < 0 ? 11 : 12, s, bulk, pants, pad, d.armour);

      // torso: pelvis, waist, chest, shoulders
      const ring = (x, y, rx, rz, w) => [x, y, 0, rx * b, rz * bulk, w];
      T.loft(14, [ring(0, 0.495, 0.06, 0.085, 0), ring(0, 0.545, 0.074, 0.104, 0), ring(0.002, 0.605, 0.065, 0.089, 0.25), ring(0.008, 0.675, 0.078, 0.107, 0.7), ring(0.01, 0.745, 0.09, 0.13, 1),
        ring(0.002, 0.8, 0.078, 0.142, 1), ring(-0.004, 0.828, 0.055, 0.112, 1), ring(0, 0.85, 0.036, 0.05, 1)], suit, 13);
      for (const s of [-1, 1]) T.blob(14, -0.002, 0.79, s * 0.128 * bulk, 0.047 * b, 0.043 * b, 0.043 * b, suit);
      // belt and pouches
      T.loft(14, [ring(0.001, 0.562, 0.077, 0.101, 0), ring(0.002, 0.598, 0.074, 0.096, 0.15)], gearD, 13);
      T.box(14, 0.078 * b, 0.578, 0, 0.012, 0.026, 0.036, BRASS, {}, 0.1);
      for (const s of [-1, 1]) T.box(14, -0.012, 0.565, s * 0.108 * bulk, 0.06, 0.072, 0.036, gear, {}, 0);
      if (d.civil) {
        T.box(14, 0.085, 0.72, 0, 0.014, 0.15, 0.028, C('#d8d4cc', 15), {}, 1);
        T.box(14, 0.094, 0.72, 0, 0.008, 0.13, 0.016, TEAM, {}, 1);
      } else {
        // plate carrier, or heavy armour
        const plate = d.armour ? C(gearHex, 4, 0.45) : d.vest ? C(d.vest, 15, 0.7) : gear;
        T.loft(14, [ring(0.008, 0.625, 0.087, 0.098, 0.5), ring(0.014, 0.69, 0.098, 0.108, 0.85), ring(0.014, 0.75, 0.103, 0.11, 1), ring(0.004, 0.795, 0.088, 0.096, 1)], plate, 12);
        for (const s of [-1, 1]) {
          T.loft(14, [[0.07 * b, 0.775, s * 0.07 * bulk, 0.02, 0.026], [0.02, 0.842, s * 0.078 * bulk, 0.017, 0.028], [-0.065 * b, 0.79, s * 0.072 * bulk, 0.02, 0.026]], plate, 8);
        }
        if (!lo) for (const z of [-0.052, 0, 0.052]) { T.box(14, 0.112 * b, 0.652, z * bulk, 0.034, 0.078, 0.042, gear, {}, 0.7); T.box(14, 0.132 * b, 0.678, z * bulk, 0.008, 0.02, 0.044, gearD, {}, 0.7); }
        else T.box(14, 0.112 * b, 0.652, 0, 0.034, 0.078, 0.14 * bulk, gear, {}, 0.7);
        T.box(14, 0.104 * b, 0.748, 0.02, 0.02, 0.04, 0.075, gearD, {}, 1);
        T.box(14, 0.117 * b, 0.748, -0.045 * bulk, 0.012, 0.038, 0.042, TEAM, {}, 1);
      }
      if (d.armour) {
        const a = C(shade(gearHex, 1.35), 4, 0.42);
        for (const s of [-1, 1]) { T.loft(14, [[-0.004, 0.842, s * 0.095 * bulk, 0.05 * b, 0.02, 1], [-0.004, 0.828, s * 0.145 * bulk, 0.064 * b, 0.026, 1], [-0.004, 0.79, s * 0.178 * bulk, 0.052 * b, 0.02, 1]], a, 10); T.box(14, -0.004, 0.853, s * 0.152 * bulk, 0.07, 0.01, 0.036, TEAM, { rx: s * 0.32 }); }
        T.loft(14, [ring(0, 0.825, 0.072, 0.08, 1), ring(0, 0.862, 0.06, 0.066, 1)], a, 12);
      }
      if (d.epaulettes) for (const s of [-1, 1]) { T.box(14, -0.004, 0.842, s * 0.14 * bulk, 0.075, 0.016, 0.062, BRASS); T.box(14, -0.004, 0.853, s * 0.14 * bulk, 0.05, 0.01, 0.04, TEAM); }
      if (d.medals) for (let i = 0; i < 3; i++) T.box(14, 0.118 * b, 0.718 - (i & 1) * 0.012, 0.03 + i * 0.022, 0.008, 0.022, 0.016, i & 1 ? C('#a01818', 15) : BRASS);
      if (d.apron) T.loft(14, [[0.078 * b, 0.36, 0, 0.012, 0.09 * bulk, 0], [0.085 * b, 0.55, 0, 0.012, 0.085 * bulk, 0], [0.1 * b, 0.68, 0, 0.012, 0.07 * bulk, 0.7]], C('#5a3c24', 15, 0.9), 8);
      if (d.coat || (line && U.coat)) {
        const hem = d.civil || d.medals || d.epaulettes ? 0.26 : 0.32;
        T.loft(14, [ring(-0.008, hem, 0.105, 0.135, 0), ring(-0.004, 0.43, 0.09, 0.12, 0), ring(0.0, 0.565, 0.079, 0.104, 0)], suit, 13);
      }
      if (d.scarf || (line && U.scarf)) T.loft(14, [[0.008, 0.822, 0, 0.062, 0.082], [0.012, 0.855, 0, 0.05, 0.058], [0.012, 0.874, 0, 0.036, 0.04]], C(d.scarf || U.scarf, 15, 0.95), 11);
      if (d.mantle) {
        const fur = C('#8c7e68', 3, 1);
        T.loft(14, [ring(-0.01, 0.775, 0.1, 0.175, 1), ring(-0.012, 0.835, 0.09, 0.16, 1), ring(-0.008, 0.865, 0.052, 0.072, 1)], fur, 13);
        if (!lo) for (let i = 0; i < 12; i++) { const a = (i / 11 - 0.5) * 4.4; T.blob(14, -Math.cos(a) * 0.09 * b, 0.8 + (i & 1) * 0.025, Math.sin(a) * 0.165 * bulk, 0.034, 0.028, 0.034, i & 1 ? fur : C('#665a4a', 3, 1)); }
      }
      if (d.cape) {
        const m = C(d.cape, 15, 0.95);
        T.loft(14, [[-0.17 * b, 0.22, 0, 0.013, 0.15 * bulk, 0], [-0.135 * b, 0.45, 0, 0.015, 0.13 * bulk, 0], [-0.11 * b, 0.66, 0, 0.016, 0.125 * bulk, 0.6], [-0.092 * b, 0.815, 0, 0.022, 0.13 * bulk, 1]], m, 11);
        for (const s of [-1, 1]) T.blob(14, 0.04, 0.83, s * 0.092 * bulk, 0.018, 0.018, 0.018, BRASS);
      }

      // packs
      const pack = d.pack || 'ruck';
      const px = -0.128 * b - (d.cape ? 0.05 : 0);
      const tank = C('#5c6430', 15, 0.55), metal = C('#6a7078', 4, 0.4);
      if (pack === 'ruck') {
        T.loft(14, [[px, 0.615, 0, 0.038, 0.07, 0.4], [px - 0.008, 0.66, 0, 0.054, 0.09, 0.8], [px - 0.006, 0.755, 0, 0.052, 0.092, 1], [px + 0.014, 0.81, 0, 0.034, 0.074, 1]], gear, 11);
        T.box(14, px - 0.056, 0.68, 0, 0.026, 0.075, 0.11, gearD);
        T.rod(14, [px + 0.005, 0.83, -0.085], [px + 0.005, 0.83, 0.085], 0.028, C(shade(suitHex, 0.75), camo, 0.95));
        T.box(14, px - 0.014, 0.82, 0, 0.05, 0.014, 0.1, TEAM, { rz: 0.75 });
      } else if (pack === 'tool') {
        T.box(14, px, 0.71, 0, 0.09, 0.17, 0.17, C('#a02c18', 15, 0.6)); T.box(14, px - 0.047, 0.72, 0, 0.012, 0.045, 0.172, C('#e8b018', 15));
        T.rod(14, [px, 0.78, 0.06], [px - 0.02, 0.9, 0.075], 0.012, metal); T.box(14, px, 0.803, 0, 0.06, 0.012, 0.12, TEAM);
      } else if (pack === 'satchel') {
        T.box(14, px + 0.005, 0.69, 0, 0.07, 0.14, 0.16, C('#585432', 15)); T.box(14, px - 0.035, 0.735, 0, 0.014, 0.05, 0.164, gearD);
        T.box(14, px, 0.766, 0, 0.05, 0.012, 0.09, TEAM);
      } else if (pack === 'jet') {
        for (const s of [-1, 1]) {
          T.rod(14, [px - 0.01, 0.64, s * 0.062], [px - 0.01, 0.85, s * 0.062], 0.048, metal, { seg: 11 });
          T.blob(14, px - 0.01, 0.85, s * 0.062, 0.048, 0.035, 0.048, metal);
          T.rod(14, [px - 0.01, 0.64, s * 0.062], [px - 0.02, 0.575, s * 0.068], 0.028, GUN, { r2: 0.042 });
          T.blob(14, px - 0.022, 0.565, s * 0.069, 0.03, 0.04, 0.03, C('#ff8a20', 8, 0.3, 0, 1.6));
          T.box(14, px - 0.01, 0.77, s * 0.062, 0.102, 0.03, 0.1, TEAM);
        }
        T.box(14, px + 0.02, 0.73, 0, 0.05, 0.12, 0.08, GUN);
        if (d.wings) for (const s of [-1, 1]) { T.box(14, px - 0.035, 0.77, s * 0.23, 0.08, 0.016, 0.24, metal, { ry: s * 0.45, rx: -s * 0.12 }); T.box(14, px - 0.065, 0.785, s * 0.32, 0.05, 0.012, 0.07, TEAM, { ry: s * 0.45 }); }
      } else if (pack === 'tanks') {
        for (const s of [-1, 1]) {
          T.rod(14, [px - 0.015, 0.6, s * 0.06], [px - 0.015, 0.83, s * 0.06], 0.052, tank, { seg: 11 });
          T.blob(14, px - 0.015, 0.83, s * 0.06, 0.052, 0.035, 0.052, tank); T.blob(14, px - 0.015, 0.6, s * 0.06, 0.052, 0.025, 0.052, tank);
          T.rod(14, [px - 0.015, 0.75, s * 0.06], [px - 0.015, 0.778, s * 0.06], 0.056, TEAM, { seg: 11 });
          T.rod(14, [px - 0.015, 0.865, s * 0.06], [px - 0.015, 0.89, s * 0.06], 0.014, BRASS);
        }
      } else if (pack === 'drum') {
        T.rod(14, [px - 0.035, 0.715, 0], [px + 0.035, 0.715, 0], 0.095, C('#4a4e34', 15, 0.6), { seg: 13 });
        T.rod(14, [px - 0.05, 0.715, 0], [px - 0.034, 0.715, 0], 0.042, TEAM, { seg: 11 });
        T.rod(14, [px, 0.715, 0.07], [0.04, 0.67, 0.14], 0.018, BRASS);
      } else if (pack === 'rockets') {
        T.box(14, px, 0.68, 0, 0.065, 0.11, 0.15, gear);
        for (const z of [-0.05, 0, 0.05]) { T.rod(14, [px - 0.01, 0.62, z], [px - 0.04, 0.86, z], 0.022, C('#545c32', 15)); T.rod(14, [px - 0.04, 0.86, z], [px - 0.052, 0.95, z], 0.028, C('#8a2418', 15), { r2: 0.003 }); }
        T.box(14, px - 0.038, 0.72, 0, 0.012, 0.045, 0.14, TEAM);
      } else if (pack === 'cells') {
        T.box(14, px, 0.71, 0, 0.075, 0.18, 0.16, C('#40444a', 4, 0.45));
        for (const s of [-1, 1]) { T.rod(14, [px - 0.03, 0.66, s * 0.05], [px - 0.03, 0.82, s * 0.05], 0.028, C('#50e0ff', 8, 0.3, 0, 1.2)); T.rod(14, [px - 0.03, 0.82, s * 0.05], [px - 0.03, 0.845, s * 0.05], 0.032, GUN); }
        T.box(14, px - 0.02, 0.806, 0, 0.07, 0.014, 0.05, TEAM);
      } else if (pack === 'armourpack') {
        T.box(14, px - 0.012, 0.73, 0, 0.1, 0.19, 0.2, C('#44423e', 4, 0.5));
        for (const s of [-1, 1]) { T.rod(14, [px - 0.02, 0.8, s * 0.07], [px - 0.03, 0.93, s * 0.075], 0.022, GUN); }
        T.box(14, px - 0.064, 0.74, 0, 0.012, 0.09, 0.09, TEAM);
      }
      if (d.ghillie && !lo) {
        const a = C('#66682e', 3, 1), c2 = C('#847a44', 3, 1);
        for (let i = 0; i < 46; i++) {
          const h1 = E.hash(i, 1), h2 = E.hash(i, 2), h3 = E.hash(i, 3);
          T.blob(14, -0.06 - h1 * 0.08, 0.5 + h2 * 0.36, (h3 - 0.5) * 0.32, 0.028, 0.014, 0.018, i & 1 ? a : c2, h2, 0, { rz: h3 * 3, ry: h1 * 6, seg: 5, rows: 3 });
        }
      }

      head(T, D, Uh, skin, hair, suit, gear, lo);
      if (U.scrim && !lo && D.head === 'highcut') for (let i = 0; i < 9; i++) T.blob(14, -0.02 - E.hash(i, 6) * 0.04, 0.975 + E.hash(i, 7) * 0.035, (E.hash(i, 8) - 0.5) * 0.11, 0.02, 0.007, 0.008, C(i & 1 ? '#6a7436' : '#8a8048', 3, 1), 1, 0, { rz: E.hash(i, 9) * 2 - 1, ry: E.hash(i, 10) * 6, seg: 5, rows: 3 });

      // arms and weapon
      const glove = d.head === 'bare' || d.civil || d.gun === 'psi' ? skin : GLOVE;
      const sh = (s) => [-0.002, 0.79, s * 0.142 * bulk];
      const grip = weapon(T, d, gear, lo);
      const wide = (p) => [p[0], p[1], p[2] * (1 + (bulk - 1) * 0.6)];
      if (grip) for (const s of [-1, 1]) { const [el, hand] = s > 0 ? grip.r : grip.l; arm(T, 13, sh(s), wide(el), hand, bulk, suit, gearD, glove); }
      else for (const s of [-1, 1]) arm(T, s < 0 ? 15 : 16, sh(s), [-0.012, 0.66, s * 0.182 * bulk], [0.03, 0.54, s * 0.19 * bulk], bulk, suit, gearD, glove);
      api.muzzle = grip ? grip.muzzle.slice() : [0.3, 0.75];
    }

    // ---------------------------------------------------------------- military working dog
    function dog(api, d) {
      const lo = d.lo, T = tools(api.body, lo);
      const fur = C(d.fur, 3, 1), saddle = C(d.saddle, 3, 1), tan = C(d.tan || d.fur, 3, 1), gear = C(d.gear, 15, 0.8);
      const nose = C('#0e0c0c', 5, 0.5);
      for (const f of [-1, 1]) for (const s of [-1, 1]) {
        const code = f * s > 0 ? 17 : 18, x = 0.17 * f, z = s * 0.062;
        const hind = f < 0;
        T.loft(code, [[x, 0.33, z * 0.9, hind ? 0.062 : 0.048, 0.032, 0.1, 0], [x + (hind ? 0.02 : 0), 0.24, z, hind ? 0.048 : 0.033, 0.028, 0.9, 0],
          [x - (hind ? 0.035 : 0.005), 0.155, z, 0.024, 0.022, 1, 0.4], [x - (hind ? 0.02 : 0), 0.08, z, 0.02, 0.02, 1, 1], [x, 0.03, z, 0.023, 0.024, 1, 1]], tan, 9);
        T.blob(code, x + 0.018, 0.02, z, 0.038, 0.022, 0.028, tan, 1, 1);
      }
      T.loft(14, [[-0.235, 0.33, 0, 0.04, 0.04, 0], [-0.19, 0.325, 0, 0.082, 0.072, 0], [-0.08, 0.315, 0, 0.07, 0.064, 0], [0.04, 0.308, 0, 0.088, 0.077, 0], [0.13, 0.318, 0, 0.102, 0.08, 0], [0.2, 0.345, 0, 0.072, 0.064, 0]], fur, 13);
      T.loft(14, [[-0.215, 0.36, 0, 0.042, 0.055, 0], [-0.13, 0.362, 0, 0.042, 0.072, 0], [0.0, 0.352, 0, 0.042, 0.068, 0], [0.12, 0.372, 0, 0.048, 0.072, 0], [0.19, 0.39, 0, 0.034, 0.05, 0]], saddle, 13);
      // neck, head, muzzle
      T.loft(14, [[0.15, 0.34, 0, 0.085, 0.066, 0], [0.225, 0.42, 0, 0.062, 0.05, 0], [0.27, 0.485, 0, 0.05, 0.047, 0]], fur, 11);
      T.blob(14, 0.29, 0.503, 0, 0.065, 0.056, 0.055, fur, 0);
      T.loft(14, [[0.32, 0.492, 0, 0.038, 0.036, 0], [0.375, 0.482, 0, 0.026, 0.026, 0], [0.425, 0.48, 0, 0.022, 0.022, 0]], saddle, 9);
      T.loft(14, [[0.3, 0.462, 0, 0.022, 0.03, 0], [0.36, 0.452, 0, 0.013, 0.021, 0], [0.405, 0.45, 0, 0.01, 0.015, 0]], tan, 8);
      T.blob(14, 0.434, 0.488, 0, 0.018, 0.016, 0.021, nose, 0);
      for (const s of [-1, 1]) {
        T.loft(14, [[0.275, 0.535, s * 0.034, 0.022, 0.029, 0], [0.268, 0.572, s * 0.043, 0.013, 0.02, 0], [0.262, 0.605, s * 0.049, 0.003, 0.005, 0]], saddle, 7);
        T.blob(14, 0.338, 0.522, s * 0.032, 0.008, 0.008, 0.008, C('#3a1c08', 5, 0.3), 0);
      }
      T.loft(14, [[-0.22, 0.345, 0, 0.03, 0.03, 0], [-0.3, 0.3, 0, 0.032, 0.032, 0], [-0.375, 0.24, 0, 0.026, 0.026, 0], [-0.43, 0.215, 0, 0.008, 0.008, 0]], saddle, 9);
      // working vest, collar and team patches
      T.loft(14, [[-0.04, 0.318, 0, 0.092, 0.086, 0], [0.04, 0.318, 0, 0.102, 0.093, 0], [0.13, 0.33, 0, 0.112, 0.095, 0]], gear, 13);
      T.box(14, 0.045, 0.428, 0, 0.11, 0.028, 0.08, gear, {}, 0);
      T.box(14, 0.045, 0.446, 0, 0.075, 0.012, 0.055, TEAM, {}, 0);
      for (const s of [-1, 1]) { T.box(14, 0.045, 0.34, s * 0.098, 0.1, 0.07, 0.028, gear, {}, 0); T.box(14, 0.045, 0.35, s * 0.114, 0.066, 0.042, 0.008, TEAM, {}, 0); }
      T.loft(14, [[0.19, 0.385, 0, 0.078, 0.064, 0], [0.212, 0.41, 0, 0.07, 0.058, 0]], TEAM, 12);
      api.muzzle = [0.45, 0.48];
    }

    return { CR, soldier, dog };
  }

  MC.Figures = { GLSL, create };
})();
