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
    float code = an.x, walk = po.x, aim = min(po.y, 1.0), rec = po.z, bk = po.w;
    float rl = clamp(po.y - 1.0, 0.0, 1.0), rls = sin(rl * 3.14159); // magazine change
    float idle = (1.0 - walk) * (1.0 - max(aim, 0.0)) * (1.0 - rl), crouch = (1.0 - walk) * max(aim, 0.0);
    if (code > 16.5) {
      float side = code < 17.5 ? 0.0 : 3.14159, f = p.x > 0.0 ? 1.0 : -1.0;
      vec2 hip = vec2(0.17 * f, 0.29), knee = vec2(0.165 * f, 0.155);
      figRot(p, knee, -max(0.0, cos(ph + side)) * 0.9 * walk * f * an.z);
      figRot(p, hip, sin(ph + side) * 0.55 * walk * an.y);
      return p;
    }
    if (code < 12.5) {
      float side = code < 11.5 ? 0.0 : 3.14159;
      // long predatory stride, planted braced stance when firing
      float swing = sin(ph + side) * 0.42 * walk + (1.0 - walk) * aim * (code < 11.5 ? 0.26 : -0.22);
      float bend = -max(0.0, cos(ph + side)) * 1.05 * walk - crouch * 0.24 - bk * 1.15;
      figRot(p, vec2(0.0, 0.285), bend * an.z);
      figRot(p, vec2(0.0, 0.52), (swing + bk * 0.6) * an.y);
      p.y += abs(cos(ph)) * 0.011 * walk * (1.0 - an.z) - bk * 0.075 * (1.0 - an.z) - crouch * 0.034 * (1.0 - an.z);
      p.z += (code < 11.5 ? 1.0 : -1.0) * crouch * 0.03 * (1.0 - an.z);
      return p;
    }
    if (code < 13.5) {
      float low = 1.0 - aim;
      figRot(p, vec2(0.02, 0.77), (-0.58 * low + 0.1 * rec + 0.42 * rls) * an.y);
      p.x -= (0.035 * rec + 0.03 * rls) * an.y;
      p.y -= 0.025 * low * an.y;
      p.y += 0.05 * rls * an.y;
    } else if (code > 14.5) {
      figRot(p, vec2(0.0, 0.78), (sin(ph + (code < 15.5 ? 3.14159 : 0.0)) * 0.42 * walk + bk * 0.9) * an.y);
    }
    float w = code < 14.5 && code > 13.5 ? an.y : 1.0;
    // hunched forward when stalking, braced forward when shooting, head-down on a reload
    figRot(p, vec2(0.0, 0.55), (-0.17 * walk - 0.12 * aim - 0.1 * crouch + 0.06 * rec - 0.25 * bk - 0.12 * rls) * w);
    // torso counter-twist in the stride, slow look-around and weight shift when idle
    float yaw = (sin(ph) * 0.08 * walk + (sin(t * 0.43) * 0.15 + sin(t * 1.13) * 0.05) * idle) * w;
    float cy = cos(yaw), sy = sin(yaw); p.xz = vec2(cy * p.x - sy * p.z, sy * p.x + cy * p.z);
    p.z += (sin(ph) * 0.014 * walk + sin(t * 0.37) * 0.012 * idle) * w;
    p.y += abs(cos(ph)) * 0.011 * walk - bk * 0.075 - crouch * 0.034 * w + sin(t * 1.8) * 0.0035 * w;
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
      skarn: { suit: '#4a545e', camo: 11, gear: '#262b32', helm: '#394350', head: 'visor', glow: '#5ac8ff', scarf: '#2c3640', rope: true },
      caldera: { suit: '#2e2624', camo: 13, gear: '#171312', helm: '#1c1817', head: 'visor', glow: '#ff6a10', scarf: '#4a1c10', heat: true },
      norvale: { suit: '#4a4e4a', camo: 12, gear: '#1c211f', helm: '#8a8466', head: 'visor', glow: '#6cffb4', headset: true, hazard: true },
      meridian: { suit: '#253a4c', camo: 12, gear: '#141e28', helm: '#1d4a52', head: 'visor', glow: '#40f0e0', scarf: '#c8ccc4', vest: true },
      varkos: { suit: '#58534a', camo: 15, gear: '#2e211d', helm: '#34322f', head: 'ember_varkos', band: '#7c1a14' },
      ashkar: { suit: '#a98a5c', camo: 12, gear: '#5a4328', helm: '#bfa26a', head: 'ember_ashkar' },
      hollowmere: { suit: '#3f4a22', camo: 11, gear: '#262414', helm: '#2a2e18', head: 'ember_hollowmere' },
      tundrak: { suit: '#3a4046', camo: 11, gear: '#22262a', helm: '#2e3238', head: 'ember_tundrak' },
    };

    // ---------------------------------------------------------------- roster
    const CR = {
      m_infantry: { gun: 'rifle' },
      m_engineer: { gun: 'torch', head: 'hard', gear: '#2a2c2e', vest: '#a8660e', pack: 'tool', eng: true },
      m_dog: { quad: true, fur: '#1e1a18', saddle: '#0c0a0a', gear: '#2c2c28', tan: '#3c2a1c', spiked: true },
      m_rocketeer: { gun: 'rotary', head: 'full', pack: 'jet', s: 1.04, bulk: 1.12, rock: true },
      m_sniper: { gun: 'sniper', head: 'ghillie', pack: 'none', ghillie: true },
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
      u_blight: { gun: 'sprayer', head: 'ember_hollowmere', suit: '#5a622e', camo: 11, gear: '#2c2c1a', helm: '#3c4220', pack: 'tanks', coat: true, bulk: 1.15, s: 1.06 },
      c_vane: { gun: 'pistol', head: 'peak', suit: '#2a3548', camo: 15, gear: '#12161e', coat: true, pack: 'none', cape: '#6e1e2a', medals: true, epaulettes: true, hair: '#8a8478' },
      c_roe: { gun: 'sprayer', head: 'weld', suit: '#3a2018', camo: 15, gear: '#161214', pack: 'tanks', armour: true, bulk: 1.18, apron: true },
      c_quinn: { gun: 'arc', head: 'bare', suit: '#2c353c', camo: 15, gear: '#171d22', coat: true, pack: 'cells', headset: true, goggles: '#30d8ff', hair: '#6a2c18', bulk: 0.94 },
      c_marr: { gun: 'carbine', head: 'full', suit: '#1e3038', camo: 12, gear: '#141c20', helm: '#2a3c44', visor: '#ffc050', pack: 'jet', wings: true, scarf: '#a82018' },
      c_korr: { gun: 'hammer', head: 'heavy', suit: '#2c2a28', camo: 15, gear: '#1a1918', helm: '#3a3836', visor: '#ff2a18', armour: true, bulk: 1.45, s: 1.1, pack: 'armourpack' },
      c_sahra: { gun: 'sniper', head: 'veil', suit: '#8a6a40', camo: 12, gear: '#3a2616', helm: '#4a2c1c', pack: 'none', cape: '#7a5030', bulk: 0.92 },
      c_nettle: { gun: 'launcher2', head: 'hood', suit: '#454a2a', camo: 11, gear: '#2a2a18', helm: '#2c3820', mask: true, pack: 'tanks', cape: '#26301c' },
      c_hakon: { gun: 'axe', head: 'bare', suit: '#3c4856', camo: 15, gear: '#24201c', armour: true, pack: 'none', mantle: true, beard: true, hair: '#b88a48', cape: '#26384e', bulk: 1.35, s: 1.12 },
    };

    // ---------------------------------------------------------------- mesh helpers
    function tools(S, lo) {
      const G = S.G;
      const v = new THREE.Vector3();
      // smooth tube through rings [x, y, z, ra, rb, w1, w2]; ra = front/back (or up), rb = side
      function loft(code, rings, m, seg) {
        let mr = 0;
        const n = lo > 1 ? 4 : lo ? Math.max(5, (seg || 10) >> 1) : (mr = Math.max(...rings.map((r) => Math.max(r[3], r[4]))), mr < 0.03 ? 6 : mr < 0.07 ? 7 : Math.min(seg || 10, 8));
        if (!lo && rings.length > 8) rings = rings.filter((r, i) => i === 0 || i === rings.length - 1 || i % 3 !== 1);
        if (lo && rings.length > 4) rings = rings.filter((r, i) => i === 0 || i === rings.length - 1 || (lo > 1 ? i % 3 === 0 : !(i & 1)));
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
        const len = Math.hypot(rings[rings.length - 1][0] - rings[0][0], rings[rings.length - 1][1] - rings[0][1], rings[rings.length - 1][2] - rings[0][2]);
        if (!lo && rings.length === 2 && len < 0.03) return; // thin bands (hems, stripes, straps): the end caps are never seen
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
      // perf: facet counts scale with the part's size (a 1 cm stud does not need 100 triangles)
      const blob = (code, x, y, z, rx, ry, rz, m, w1, w2, o) => { const rm = Math.max(rx, ry, rz), sm = rm < 0.016, md = rm < 0.034; if (rm < 0.007 || lo && rm < (lo > 1 ? 0.05 : 0.026)) return S; return S.ball(x, y, z, rx, m, Object.assign({ seg: lo ? (md ? 4 : 6) : sm ? 4 : md ? 5 : 7, rows: lo ? (md ? 3 : 4) : sm ? 2 : md ? 3 : 4, sy: ry / rx, sz: rz / rx, anim: A(code, w1, w2) }, o)); };
      const box = (code, x, y, z, sx, sy, sz, m, o, w1, w2) => { const mn = Math.min(sx, sy, sz); if (lo && Math.max(sx, sy, sz) < (lo > 1 ? 0.11 : 0.05)) return S; return S.box(x, y - sy / 2, z, sx, sy, sz, m, Object.assign({ anim: A(code, w1, w2), b: lo || mn < 0.07 ? 0 : Math.min(0.012, mn * 0.3) }, o)); };
      const rod = (code, a, b, r, m, o) => lo && r < (lo > 1 ? 0.02 : 0.011) ? S : S.rod(a, b, r, m, Object.assign({ anim: A(code), seg: lo ? 4 : r < 0.011 ? 4 : r < 0.02 ? 5 : 6 }, o));
      return { loft, blob, box, rod, A, lo };
    }

    // two-segment arm from shoulder to hand
    function arm(T, code, sh, el, hand, bulk, sleeve, cuff, glove) {
      const k = Math.sqrt(bulk), r = (p, q, t, ra) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, ra * k, ra * k];
      T.loft(code, [r(sh, el, 0, 0.04), r(sh, el, 0.35, 0.041), r(sh, el, 0.75, 0.034), r(sh, el, 1, 0.034), r(el, hand, 0.3, 0.035), r(el, hand, 0.7, 0.028), r(el, hand, 0.92, 0.023)], sleeve, 9);
      T.blob(code, el[0], el[1], el[2], 0.035 * k, 0.035 * k, 0.035 * k, sleeve);
      const w = r(el, hand, 0.86, 0);
      T.rod(code, [w[0], w[1], w[2]], r(el, hand, 0.95, 0).slice(0, 3), 0.029 * k, cuff, {});
      T.blob(code, hand[0], hand[1], hand[2], 0.033, 0.028, 0.027, glove);
      if (!T.lo) {   // hard-knuckle gauntlet: knuckle plate, thumb and finger ridge so hands read when zoomed in
        const hs = Math.sign(sh[2]) || 1;
        T.box(code, hand[0] + 0.014, hand[1] + 0.012, hand[2], 0.016, 0.01, 0.04, glove, { b: 0 });
        T.rod(code, [hand[0] - 0.005, hand[1] - 0.005, hand[2] - hs * 0.025], [hand[0] + 0.024, hand[1] + 0.006, hand[2] - hs * 0.018], 0.0085, glove, { seg: 4 });
        T.box(code, hand[0] + 0.02, hand[1] - 0.004, hand[2], 0.012, 0.004, 0.04, cuff, { b: 0 });
      }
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
      if (!T.lo) {   // boots: steel toe cap, raised heel block, laced shaft and shin strap
        T.box(code, -0.03, 0.026, z(0.03), 0.04, 0.03, 0.07, SOLE, { b: 0 }, 1, 1);
        T.box(code, 0.036, 0.1, z(0.1), 0.012, 0.09, 0.02, GUN, { b: 0 }, 1, 1);
        T.box(code, 0.0, 0.17, z(0.17), 0.09, 0.012, 0.09, GUN, { b: 0 }, 1, 1);
      }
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
      const closed = kind === 'full' || kind === 'heavy' || kind === 'visor' || kind === 'weld' || kind === 'skull';
      if (kind !== 'full' && kind !== 'heavy' && kind !== 'visor') {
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
          // hard face: scowling brow ridge, stubbled jaw, cheek scar on some soldiers
          const brow = C('#2c211b', 5, 0.8);
          for (const s of [-1, 1]) T.box(c, hx + 0.05, hy + 0.017, s * 0.021, 0.01, 0.007, 0.03, brow, { rx: s * 0.32, b: 0 });
          T.box(c, hx + 0.03, hy - 0.047, 0, 0.03, 0.016, 0.056, brow, { b: 0 });
          if ((d.variant || 0) % 3 === 1) T.box(c, hx + 0.047, hy - 0.006, 0.03, 0.004, 0.034, 0.004, C('#8a4a44', 5, 0.5), { rx: 0.6 });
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
      } else if (kind === 'visor') {
        const gl = C(U.glow || '#ff3018', 8, 0.2, 0, 1.6), dk = C('#0a0d10', 8, 0.25, 0.3), jaw = C(shade(d.helm || U.helm, 0.45), 15, 0.6);
        T.blob(c, 0.002, 0.935, 0, 0.072, 0.074, 0.066, h);
        T.box(c, 0.048, 0.966, 0, 0.05, 0.016, 0.116, hd, { rz: -0.38 });            // scowling brow plate
        T.box(c, 0.064, 0.935, 0, 0.014, 0.034, 0.104, dk);                          // blackout visor
        T.box(c, 0.072, 0.9355, 0, 0.004, 0.009, 0.088, gl);                         // glowing eye slit
        T.box(c, 0.052, 0.886, 0, 0.05, 0.046, 0.074, jaw);                           // jaw plate
        for (const k of [-1, 0, 1]) T.box(c, 0.079, 0.886, k * 0.018, 0.004, 0.034, 0.005, GUN);
        for (const s of [-1, 1]) T.blob(c, 0.0, 0.915, s * 0.066, 0.02, 0.03, 0.014, hd);
        for (const s of [-1, 1]) T.box(c, -0.01, 0.95, s * 0.07, 0.034, 0.016, 0.01, TEAM);
        if (U.nation === 'skarn') {
          T.blob(c, 0.03, 0.893, 0, 0.04, 0.032, 0.058, C(U.scarf, 15, 0.95));
          T.rod(c, [-0.03, 0.98, 0.05], [-0.07, 1.08, 0.058], 0.003, GUN);
          T.box(c, -0.07, 1.07, 0.074, 0.006, 0.024, 0.034, C('#ff7a20', 15, 0.8), { rz: 0.2 });
          for (const s of [-1, 1]) T.box(c, 0.0, 0.998, s * 0.052, 0.08, 0.012, 0.014, hd, { rx: s * 0.5 });
        } else if (U.nation === 'caldera') {
          T.box(c, 0, 1.004, 0, 0.13, 0.018, 0.022, hd);
          T.loft(c, [[-0.05, 0.9, 0, 0.02, 0.07], [-0.07, 0.84, 0, 0.02, 0.095]], hd, 9);
          for (const s of [-1, 1]) { T.blob(c, 0.045, 0.896, s * 0.054, 0.01, 0.013, 0.006, gl); T.rod(c, [0.0, 0.985, s * 0.04], [-0.05, 1.03, s * 0.05], 0.008, gl); }
        } else if (U.nation === 'norvale') {
          T.loft(c, [[0.002, 0.958, 0, 0.074, 0.07], [0.002, 0.974, 0, 0.074, 0.07]], C('#d8b010', 15, 0.5), 13);
          for (const s of [-1, 1]) { T.rod(c, [0.058, 0.884, s * 0.03], [0.084, 0.872, s * 0.05], 0.014, GUN); T.box(c, 0.01, 0.95, s * 0.068, 0.03, 0.014, 0.012, gl); }
        } else if (U.nation === 'meridian') {
          T.blob(c, 0.046, 0.93, 0, 0.03, 0.036, 0.06, C('#06161a', 8, 0.08, 0.2, 0.25));
          T.rod(c, [0.07, 0.886, 0.02], [0.05, 0.815, 0.075], 0.007, GUN);
          T.rod(c, [-0.02, 0.99, -0.04], [-0.07, 1.07, -0.05], 0.003, GUN);
          T.box(c, 0.0, 0.998, 0, 0.1, 0.012, 0.024, TEAM);
        }
      } else if (kind === 'hard') {
        const hh = C(shade(U.helm, 0.9), 15, 0.45), gl = C(U.glow || '#ffb020', 8, 0.2, 0, 1.5);
        dome(0.946, 0.072, 0.068, 0.078, hh);
        T.loft(c, [[0.008, 0.944, 0, 0.092, 0.082], [0.004, 0.954, 0, 0.072, 0.068]], hh, 13);
        stripe(0.962, 0.0735, 0.0695);
        T.box(c, 0.07, 0.97, 0, 0.008, 0.03, 0.09, C('#0a0d10', 8, 0.25));
        T.box(c, 0.0745, 0.97, 0, 0.003, 0.008, 0.074, gl);
        T.box(c, 0.046, 0.888, 0, 0.044, 0.04, 0.072, C(shade(U.helm, 0.4), 15, 0.6));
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
        const m = C(d.helm || (kind === 'ghillie' && U.nation ? shade(U.suit, 0.85) : kind === 'ghillie' ? '#4c5428' : '#59402c'), 11, 0.97);
        if (kind === 'ghillie') { T.blob(c, 0.052, 0.925, 0, 0.012, 0.014, 0.05, C('#0a0d10', 8, 0.2)); T.blob(c, 0.062, 0.925, 0.0, 0.004, 0.007, 0.036, C(U.glow || '#ff3018', 8, 0.2, 0, 1.6)); }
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
        if (!short && !d.champ) {
          const n = d.nation, lens = C(n === 'caldera' ? '#ff5a10' : n === 'norvale' ? '#6cffb4' : '#ff3018', 8, 0.2, 0, 1.4);
          R([0.46, y + 0.01, gz], [0.58, y + 0.01, gz], 0.017, GUN);                                  // suppressor
          B(0.2, y + 0.062, gz, 0.07, 0.03, 0.03, GUN); B(0.235, y + 0.062, gz, 0.008, 0.026, 0.026, lens);  // optic
          B(0.4, y - 0.026, gz + 0.026, 0.05, 0.022, 0.02, GUN);                                       // light/laser pod
          if (n === 'skarn') { R([0.2, y + 0.066, gz], [0.33, y + 0.066, gz], 0.016, GUN); R([0.08, y + 0.04, gz], [0.01, y + 0.04, gz], 0.01, GUN); }
          else if (n === 'caldera') { R([0.33, y + 0.012, gz], [0.46, y + 0.012, gz], 0.026, GUN); for (const x of [0.36, 0.4, 0.44]) B(x, y + 0.012, gz + 0.025, 0.012, 0.014, 0.004, lens); }
          else if (n === 'norvale') B(0.3, y + 0.0, gz + 0.03, 0.09, 0.04, 0.022, C('#cfd4c6', 4, 0.5));
          else if (n === 'meridian') B(0.15, y + 0.025, gz, 0.2, 0.012, 0.044, TEAM);
        }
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
        const glow = C(d.arcGlow || '#50e0ff', 8, 0.3, 0, 1.6), cu = C('#b06c38', 4, 0.4);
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

    // ---------------------------------------------------------------- ember nations: savage national kit
    // Layered on top of the shared soldier (headgear for 'ember_<nation>' head kinds, then coats, plates,
    // hoses, trophies). x = { lo, bulk, b, suit, gearHex, v, suitMat, armour }
    function emberHead(T, nation, x) {
      const c = 14, lo = x.lo, GL = (hex, e) => C(hex, 8, 0.2, 0, e || 1.5);
      const iron = C('#34322f', 4, 0.42), ironD = C('#1c1b1a', 4, 0.5);
      if (nation === 'varkos') {
        const ox = C('#6a1812', 15, 0.7);
        T.loft(c, [[0, 0.934, 0, 0.078, 0.074], [0, 0.962, 0, 0.073, 0.069], [0, 0.992, 0, 0.05, 0.047], [0, 1.006, 0, 0.012, 0.012]], iron, 12);
        T.loft(c, [[0.012, 0.944, 0, 0.112, 0.098], [0.004, 0.958, 0, 0.076, 0.072]], ironD, 13);
        T.loft(c, [[0, 0.968, 0, 0.0765, 0.0725], [0, 0.98, 0, 0.0755, 0.0715]], ox, 13);
        T.rod(c, [0, 0.998, 0], [0, 1.05, 0], 0.01, ironD, { r2: 0.002 });
        T.box(c, 0.07, 0.93, 0, 0.016, 0.05, 0.104, ironD);                  // visor slab
        T.box(c, 0.079, 0.936, 0, 0.004, 0.011, 0.082, GL('#ff2a14', 1.8));  // glowing slit
        T.box(c, 0.072, 0.968, 0, 0.012, 0.012, 0.11, iron, { rx: 0 });      // heavy brow
        T.box(c, 0.058, 0.884, 0, 0.02, 0.054, 0.07, ironD);                 // jaw grille
        if (!lo) for (const z of [-0.022, 0, 0.022]) T.box(c, 0.07, 0.884, z, 0.007, 0.046, 0.006, iron);
        for (const s of [-1, 1]) { T.box(c, 0.008, 0.9, s * 0.064, 0.072, 0.075, 0.012, iron); T.box(c, 0.005, 0.862, s * 0.058, 0.05, 0.03, 0.012, ironD); }
        T.box(c, -0.058, 0.9, 0, 0.012, 0.09, 0.1, ironD);                   // neck guard
        T.loft(c, [[0.004, 0.858, 0, 0.056, 0.06], [0.004, 0.828, 0, 0.074, 0.104]], iron, 11);
      } else if (nation === 'ashkar') {
        const cl = C('#8a7048', 15, 0.97), clD = C('#4e3a22', 15, 0.97), dk = C('#201912', 15, 0.9);
        T.loft(c, [[0, 0.935, 0, 0.076, 0.072], [0, 0.966, 0, 0.084, 0.08], [0, 0.995, 0, 0.071, 0.067], [0, 1.014, 0, 0.034, 0.032]], cl, 12);
        T.loft(c, [[0.004, 0.951, 0, 0.086, 0.082], [0.004, 0.958, 0, 0.086, 0.082]], clD, 12);
        T.loft(c, [[0.014, 0.86, 0, 0.055, 0.052], [0.02, 0.89, 0, 0.056, 0.053], [0.02, 0.916, 0, 0.054, 0.051]], clD, 11);   // face wrap
        T.loft(c, [[0.004, 0.936, 0, 0.068, 0.064], [0.004, 0.947, 0, 0.068, 0.064]], dk, 12);                                // goggle strap
        T.box(c, 0.066, 0.94, 0, 0.012, 0.036, 0.1, dk);
        if (!lo) for (const s of [-1, 1]) T.blob(c, 0.073, 0.94, s * 0.025, 0.012, 0.016, 0.019, GL('#ff8a1a', 1.7));
        else T.box(c, 0.074, 0.94, 0, 0.006, 0.026, 0.07, GL('#ff8a1a', 1.7));
        T.loft(c, [[-0.04, 0.935, 0.02, 0.028, 0.05], [-0.1, 0.89, 0.034, 0.02, 0.046], [-0.135, 0.8, 0.04, 0.012, 0.036], [-0.14, 0.73, 0.04, 0.006, 0.026]], cl, 9);
        T.rod(c, [-0.02, 0.99, 0.02], [-0.09, 1.04, 0.03], 0.006, dk, { r2: 0.002 });                                       // knotted end
      } else if (nation === 'hollowmere') {
        const rub = C('#2a2e18', 5, 0.55), rubD = C('#161809', 5, 0.6), met = C('#4a4e44', 4, 0.5);
        T.blob(c, -0.008, 0.935, 0, 0.074, 0.082, 0.07, rub);
        T.loft(c, [[-0.03, 0.9, 0, 0.06, 0.085], [-0.03, 0.862, 0, 0.082, 0.115], [-0.02, 0.83, 0, 0.092, 0.13]], rub, 10);
        T.box(c, 0.052, 0.958, 0, 0.03, 0.014, 0.092, rubD, { rz: -0.22 });  // heavy scowling brow
        for (const s of [-1, 1]) T.box(c, 0.062, 0.936, s * 0.026, 0.008, 0.014, 0.032, GL('#c8ff28', 1.7), { rx: s * 0.45 });
        T.blob(c, 0.056, 0.892, 0, 0.034, 0.04, 0.046, rubD);
        T.box(c, 0.089, 0.892, 0, 0.006, 0.032, 0.032, met);
        for (const s of [-1, 1]) { T.rod(c, [0.05, 0.89, s * 0.04], [0.078, 0.872, s * 0.066], 0.02, met); T.rod(c, [0.078, 0.872, s * 0.066], [0.088, 0.868, s * 0.072], 0.023, C('#6a7a26', 15, 0.6)); }
        if (!lo) {
          T.rod(c, [0.06, 0.868, 0.0], [0.07, 0.83, 0.07], 0.01, rubD); T.rod(c, [0.07, 0.83, 0.07], [0.0, 0.838, 0.112], 0.01, rubD); T.rod(c, [0.0, 0.838, 0.112], [-0.1, 0.8, 0.07], 0.01, rubD);
          for (let i = 0; i < 7; i++) {
            const h1 = E.hash(i + x.v * 9, 21), h2 = E.hash(i, 22), a = (i / 7) * 6.283;
            T.rod(c, [-0.02 + Math.cos(a) * 0.04, 0.99, Math.sin(a) * 0.045], [-0.04 + Math.cos(a) * 0.09 * (0.5 + h1), 1.0 + h2 * 0.05, Math.sin(a) * 0.1 * (0.5 + h1)], 0.004, C(i & 1 ? '#8a8848' : '#4a5020', 3, 1), { r2: 0.001 });
          }
          T.blob(c, -0.03, 0.99, 0.02, 0.03, 0.012, 0.03, C('#4a5a1e', 3, 1), 1, 0, { seg: 5, rows: 3 });
        }
      } else if (nation === 'tundrak') {
        const fur = C('#6a6f76', 3, 1), furD = C('#3a3d42', 3, 1), frost = C('#aab4bc', 3, 1);
        T.loft(c, [[0, 0.934, 0, 0.082, 0.078], [0, 0.966, 0, 0.088, 0.084], [0, 0.995, 0, 0.072, 0.068], [0, 1.014, 0, 0.032, 0.03]], fur, 12);
        T.loft(c, [[0.01, 0.96, 0, 0.092, 0.088], [0.01, 0.945, 0, 0.09, 0.086]], furD, 12);
        for (const s of [-1, 1]) T.loft(c, [[0, 0.95, s * 0.078, 0.042, 0.016], [0, 0.91, s * 0.083, 0.04, 0.02], [-0.006, 0.872, s * 0.077, 0.032, 0.015]], fur, 9);
        T.box(c, 0.064, 0.9, 0, 0.014, 0.068, 0.092, iron);                   // iron half mask
        T.box(c, 0.073, 0.906, 0, 0.012, 0.04, 0.022, iron);
        if (!lo) for (const z of [-0.026, -0.01, 0.01, 0.026]) T.box(c, 0.073, 0.882, z, 0.006, 0.014, 0.004, ironD);
        T.box(c, 0.067, 0.945, 0, 0.008, 0.016, 0.1, ironD);                  // brow ridge
        T.box(c, 0.072, 0.935, 0, 0.004, 0.009, 0.084, GL('#7fe8ff', 1.8));   // icy eye slit
        if (!lo) for (const s of [-1, 1]) { T.blob(c, 0.062, 0.953, s * 0.034, 0.014, 0.005, 0.018, frost, 1, 0, { seg: 5, rows: 3 }); T.blob(c, 0.0, 1.012, s * 0.02, 0.022, 0.007, 0.02, frost, 1, 0, { seg: 5, rows: 3 }); }
        T.loft(c, [[0.0, 0.866, 0, 0.066, 0.08], [0.0, 0.83, 0, 0.095, 0.13]], fur, 11);
        for (const s of [-1, 1]) T.box(c, 0.0, 1.0, s * 0.026, 0.17, 0.008, 0.012, ironD);   // iron crown ribs
        T.box(c, 0.0, 1.0, 0, 0.012, 0.01, 0.17, ironD);
        T.rod(c, [0.0, 1.012, 0], [0.0, 1.05, 0], 0.008, ironD, { r2: 0.0015 });
      }
    }

    function emberKit(T, nation, x) {
      const lo = x.lo, bulk = x.bulk, b = x.b, c = 14, hv = x.armour, px = -0.128 * b;
      const ring = (xx, y, rx, rz, w) => [xx, y, 0, rx * b, rz * bulk, w];
      const iron = C('#34322f', 4, 0.42), ironD = C('#1c1b1a', 4, 0.5), GL = (hex, e) => C(hex, 8, 0.2, 0, e || 1.5);
      const hash = (i, k) => E.hash(i + x.v * 13, k);
      if (nation === 'varkos') {
        const ox = C('#6a1812', 15, 0.7), oxD = C('#3c0e0a', 15, 0.75), steel = C('#555250', 4, 0.35);
        if (!hv) {
          T.loft(c, [ring(-0.012, 0.2, 0.118, 0.152, 0), ring(-0.006, 0.34, 0.099, 0.13, 0), ring(0.0, 0.5, 0.088, 0.116, 0.2), ring(0.004, 0.6, 0.084, 0.108, 0.5)], x.suitMat, 13);   // greatcoat skirt
          T.loft(c, [ring(-0.012, 0.2, 0.121, 0.155, 0), ring(-0.012, 0.215, 0.12, 0.154, 0)], oxD, 13);                                                                         // hem band
          if (!lo) for (let i = 0; i < 4; i++) for (const z of [-0.022, 0.022]) T.blob(c, 0.1 - i * 0.002, 0.28 + i * 0.07, z * bulk, 0.007, 0.007, 0.007, BRASS);
          T.rod(c, [0.118, 0.81, -0.075], [0.126, 0.56, 0.085], 0.011, ox);                                    // oxblood cross-strap
          T.box(c, 0.127, 0.6, 0.07, 0.012, 0.03, 0.036, BRASS);
          T.box(c, 0.124, 0.74, 0, 0.016, 0.105, 0.145 * bulk, iron);                                          // riveted cuirass slab
          T.box(c, 0.131, 0.79, 0, 0.006, 0.016, 0.15 * bulk, ironD);
          for (const z of [-0.05, 0, 0.05]) T.box(c, 0.133, 0.803, z * bulk, 0.008, 0.016, 0.026, ox);          // crenellation emblem
          if (!lo) for (const [yy, zz] of [[0.7, -0.06], [0.7, 0.06], [0.775, -0.06], [0.775, 0.06]]) T.blob(c, 0.133, yy, zz * bulk, 0.007, 0.007, 0.007, steel);
          T.loft(c, [ring(-0.01, 0.5, 0.09, 0.118, 0), ring(-0.008, 0.38, 0.1, 0.13, 0)], oxD, 12);
        }
        for (const s of [-1, 1]) {
          const big = s < 0, k = big ? 1 : 0.7;
          T.loft(c, [[-0.004, 0.862, s * 0.088 * bulk, 0.05 * b, 0.02, 1], [-0.004, 0.846, s * 0.15 * bulk, 0.066 * b * k, 0.026, 1], [-0.004, 0.79, s * 0.18 * bulk, 0.054 * b * k, 0.02, 1]], big ? iron : steel, 10);
          if (big) for (let i = 0; i < 3; i++) T.rod(c, [-0.004 + (i - 1) * 0.034, 0.855 - Math.abs(i - 1) * 0.004, s * 0.132 * bulk], [-0.004 + (i - 1) * 0.04, 0.905 - Math.abs(i - 1) * 0.012, s * 0.138 * bulk], 0.009, ironD, { r2: 0.0015 });
        }
        if (x.v === 0 && !hv && !lo) {   // standard bearer
          T.rod(c, [px - 0.02, 0.62, 0.03], [px - 0.04, 1.2, 0.03], 0.008, ironD);
          T.box(c, px - 0.04, 1.12, 0.09, 0.006, 0.12, 0.12, ox);
          T.box(c, px - 0.04, 1.075, 0.09, 0.008, 0.016, 0.12, BRASS);
          T.blob(c, px - 0.04, 1.215, 0.03, 0.016, 0.02, 0.016, BRASS);
        }
      } else if (nation === 'ashkar') {
        const cl = C('#bfa26a', 15, 0.96), clR = C('#7a3a22', 15, 0.96), clD = C('#7a5a34', 15, 0.96), rust = C('#7a4a2a', 4, 0.7), rustD = C('#3a2a1c', 4, 0.8), bone = C('#cfc6ae', 15, 0.8);
        if (!hv) {
          T.loft(c, [ring(0.004, 0.54, 0.088, 0.112, 0), ring(0.006, 0.6, 0.088, 0.112, 0.15)], clR, 12);       // wound sash
          for (const [z, h, rz] of [[-0.06, 0.2, 0.08], [0.02, 0.26, -0.05], [0.07, 0.17, 0.1]]) T.box(c, 0.088 * b, 0.55 - h / 2, z * bulk, 0.01, h, 0.045, i0(z) ? cl : clR, { rz });
          for (const s of [-1, 1]) {                                                                                // crossed ammo belts
            T.rod(c, [0.122, 0.8, -s * 0.075], [0.126, 0.6, s * 0.08], 0.013, C('#3a2a18', 15, 0.8));
            if (!lo) for (let i = 0; i < 7; i++) { const t = (i + 0.5) / 7; T.rod(c, [0.131, 0.8 - 0.2 * t, -s * 0.075 + 0.155 * s * t], [0.131, 0.822 - 0.2 * t, -s * 0.075 + 0.155 * s * t], 0.0075, BRASS); }
          }
          T.box(c, 0.128, 0.735, 0.012, 0.012, 0.09, 0.115 * bulk, rust, { rz: 0.04 });                              // bolted scrap chest plate
          if (!lo) for (const [yy, zz] of [[0.7, -0.045], [0.7, 0.07], [0.775, -0.045], [0.775, 0.07]]) T.blob(c, 0.136, yy, zz * bulk, 0.006, 0.006, 0.006, rustD);
        }
        T.box(c, -0.004, 0.862, -0.142 * bulk, 0.1, 0.012, 0.08, rust, { rx: -0.35 });                               // scrap shoulder plate
        T.box(c, -0.004, 0.872, -0.158 * bulk, 0.06, 0.01, 0.05, rustD, { rx: -0.45 });
        if (!lo) for (let i = 0; i < 3; i++) T.rod(c, [-0.03 + i * 0.03, 0.87, -0.15 * bulk], [-0.035 + i * 0.035, 0.915 + (i & 1) * 0.02, -0.165 * bulk], 0.007, rustD, { r2: 0.0015 });
        if (!hv) {
          T.blob(c, 0.075, 0.5, -0.1 * bulk, 0.02, 0.024, 0.016, bone);                                              // trophy skull
          if (!lo) for (const s of [-1, 1]) T.blob(c, 0.092, 0.504, -0.1 * bulk + s * 0.008, 0.004, 0.005, 0.005, ironD);
          T.box(c, px - 0.045, 0.6, 0.075 * bulk, 0.05, 0.1, 0.07, C('#6a5a2a', 15, 0.6));                            // lashed jerry can
          T.box(c, px - 0.045, 0.655, 0.075 * bulk, 0.02, 0.016, 0.03, rustD);
          T.rod(c, [px - 0.01, 0.6, -0.04], [px - 0.01, 0.6, 0.14], 0.007, clD);
          T.rod(c, [-0.01, 0.54, 0.1 * bulk], [0.0, 0.46, 0.116 * bulk], 0.02, C('#4a4a2e', 15, 0.7));                // canteen
        }
      } else if (nation === 'hollowmere') {
        const rub = C('#4a4a22', 5, 0.55), rubD = C('#232612', 5, 0.6), tank = C('#5c6430', 15, 0.55), metal = C('#4a4e44', 4, 0.5), rustP = C('#6a3a1c', 4, 0.8), moss = C('#4a5a1e', 3, 1);
        if (!hv) {
          T.loft(c, [ring(0, 0.4, 0.102, 0.124, 0), ring(0.002, 0.58, 0.1, 0.126, 0.4), ring(0.006, 0.72, 0.114, 0.15, 1), ring(0.0, 0.8, 0.098, 0.16, 1)], rub, 12);   // stained rubber smock
          T.loft(c, [ring(0, 0.4, 0.103, 0.125, 0), ring(0, 0.43, 0.103, 0.125, 0)], C('#8a8a22', 15, 0.6), 12);                                             // hazard hem
          T.rod(c, [0.128, 0.8, -0.08], [0.132, 0.6, 0.07], 0.012, rubD);
          if (!lo) for (let i = 0; i < 5; i++) { const t = (i + 0.5) / 5, yy = 0.8 - 0.2 * t, zz = -0.08 + 0.15 * t; T.rod(c, [0.14, yy - 0.014, zz], [0.14, yy + 0.014, zz], 0.009, GL('#9aff20', 1.3)); }
        }
        for (const s of [-1, 1]) {   // chemical tanks, piped
          T.rod(c, [px - 0.07, 0.58, s * 0.07], [px - 0.07, 0.86, s * 0.07], 0.046, tank, { seg: 10 });
          T.blob(c, px - 0.07, 0.86, s * 0.07, 0.046, 0.03, 0.046, tank); T.blob(c, px - 0.07, 0.58, s * 0.07, 0.046, 0.022, 0.046, tank);
          T.rod(c, [px - 0.07, 0.74, s * 0.07], [px - 0.07, 0.77, s * 0.07], 0.05, C('#b8b030', 15, 0.6), { seg: 10 });
          T.rod(c, [px - 0.07, 0.885, s * 0.07], [px - 0.07, 0.93, s * 0.07], 0.012, metal);
        }
        T.rod(c, [px - 0.07, 0.9, -0.07], [px - 0.07, 0.9, 0.07], 0.01, rustP);
        if (!lo) {
          T.blob(c, 0.0, 0.862, -0.14 * bulk, 0.045, 0.022, 0.04, moss, 1, 0, { seg: 6, rows: 4 });
          T.blob(c, px - 0.07, 0.93, 0.05, 0.03, 0.012, 0.028, moss, 1, 0, { seg: 5, rows: 3 });
          for (let i = 0; i < 9; i++) {
            const h1 = hash(i, 31), h2 = hash(i, 32), s = i & 1 ? 1 : -1;
            T.rod(c, [-0.01 - h1 * 0.04, 0.85, s * (0.1 + h2 * 0.05) * bulk], [-0.03 - h1 * 0.06, 0.68 + h2 * 0.1, s * (0.135 + h2 * 0.04) * bulk], 0.0045, C(i % 3 ? '#8a8848' : '#4a5020', 3, 1), { r2: 0.001 });
          }
        }
      } else if (nation === 'tundrak') {
        const white = C('#8a9096', 3, 1), fur = C('#6e7378', 3, 1), furD = C('#44474c', 3, 1), frost = C('#aab4bc', 3, 1), dk = C('#2a2c30', 4, 0.5);
        if (!hv) {
          T.loft(c, [ring(-0.012, 0.22, 0.118, 0.15, 0), ring(-0.006, 0.34, 0.1, 0.13, 0), ring(0.0, 0.5, 0.088, 0.116, 0.2), ring(0.004, 0.6, 0.084, 0.108, 0.5)], x.suitMat, 13);   // parka skirt
          T.loft(c, [ring(-0.012, 0.22, 0.121, 0.153, 0), ring(-0.012, 0.25, 0.12, 0.152, 0)], furD, 12);                                                                            // fur hem
          T.loft(c, [ring(0.01, 0.62, 0.096, 0.112, 0.5), ring(0.014, 0.7, 0.108, 0.122, 0.9), ring(0.012, 0.77, 0.106, 0.124, 1)], x.suitMat, 12);   // padded insulation
          if (!lo) for (const y of [0.655, 0.7, 0.745]) T.box(c, 0.124, y, 0, 0.004, 0.005, 0.2 * bulk, dk);
          T.box(c, 0.13, 0.74, 0, 0.014, 0.11, 0.13 * bulk, dk);                                                     // iron chest plate
          T.box(c, 0.138, 0.8, 0, 0.004, 0.008, 0.134 * bulk, frost);
          if (!lo) for (const s of [-1, 1]) { T.rod(c, [0.132, 0.79, s * 0.05], [0.07, 0.86, s * 0.1], 0.0045, C('#5a5e64', 4, 0.4)); T.blob(c, 0.1, 0.826, s * 0.075, 0.008, 0.008, 0.008, C('#5a5e64', 4, 0.4)); }
        }
        for (const s of [-1, 1]) T.blob(c, -0.002, 0.84, s * 0.13 * bulk, 0.04, 0.012, 0.03, frost, 1, 0, { seg: 5, rows: 3 });
        if (!lo) for (let i = 0; i < 7; i++) { const a = 1.0 + (i / 6) * 2.0; T.blob(c, -Math.cos(a) * 0.09, 0.82 + (i & 1) * 0.02, -Math.sin(a) * 0.16 * bulk, 0.034, 0.026, 0.03, i & 1 ? fur : furD); }  // fur mantle on one shoulder
        if (!hv) {
          T.rod(c, [px - 0.04, 0.84, -0.09], [px - 0.04, 0.84, 0.09], 0.03, white);                                    // frosted bedroll
          T.blob(c, px - 0.04, 0.862, 0, 0.034, 0.008, 0.07, frost, 1, 0, { seg: 5, rows: 3 });
          if (!lo) { T.rod(c, [px - 0.065, 0.55, 0.1], [px - 0.05, 0.86, 0.11], 0.008, C('#4a3a2a', 6, 0.7)); T.box(c, px - 0.05, 0.87, 0.11, 0.04, 0.016, 0.01, C('#aab4be', 4, 0.3), { rz: 0.4 }); }   // ice axe
        }
      }
    }
    const i0 = (z) => z < 0;

    // ---------------------------------------------------------------- champion signature kit (CHAMPIONS role)
    // Extra, per-hero gear layered on the shared soldier body. Torso/head parts use anim code 14.
    function champion(T, key, d, bulk, b, lo) {
      const glow = (hex, k) => C(hex, 8, 0.3, 0, k == null ? 1.5 : k);
      const iron = C('#1c1b1c', 4, 0.5), steel = C('#8a9098', 4, 0.32), dark = C('#0e0d0e', 4, 0.55);
      const blade = C('#c4ccd2', 4, 0.22), bone = C('#cfc6ac', 15, 0.8), cloth = (h) => C(h, 15, 0.95);
      const spike = (x, y, z, dx, dy, dz, r, m) => T.rod(14, [x, y, z], [x + dx, y + dy, z + dz], r, m, { r2: 0.002, seg: 5 });
      const sk = (x, y, z, s) => { // tiny skull trophy facing +x
        T.blob(14, x, y, z, 0.016 * s, 0.017 * s, 0.015 * s, bone, 1, 0, { seg: 5, rows: 3 });
        T.box(14, x + 0.012 * s, y - 0.014 * s, z, 0.008 * s, 0.01 * s, 0.014 * s, bone);
        for (const q of [-1, 1]) T.blob(14, x + 0.013 * s, y + 0.002 * s, z + q * 0.006 * s, 0.004 * s, 0.004 * s, 0.004 * s, dark, 1, 0, { seg: 4, rows: 3 });
      };
      if (key === 'c_vane') {
        // Marshal of the hill clans: high stand collar, bladed pauldrons, cross bandolier, monocle optic, swept clan pennant.
        T.loft(14, [[-0.01, 0.82, 0, 0.07, 0.085], [-0.005, 0.87, 0, 0.066, 0.078], [0, 0.9, 0, 0.056, 0.066]], C('#1b2230', 15, 0.8), 11);
        for (const s of [-1, 1]) {
          T.box(14, -0.004, 0.858, s * 0.172 * bulk, 0.09, 0.012, 0.07, iron, { rx: s * 0.35 });
          spike(0, 0.865, s * 0.21 * bulk, 0, 0.1, s * 0.07, 0.014, steel);
          spike(-0.04, 0.86, s * 0.2 * bulk, 0, 0.07, s * 0.05, 0.01, steel);
        }
        T.rod(14, [0.1, 0.845, 0.1], [0.12, 0.62, -0.1], 0.016, C('#3a2a1c', 15, 0.7));
        for (let i = 0; i < 6; i++) { const t = i / 5; T.rod(14, [0.112 + 0.012 * t, 0.8 - 0.14 * t, 0.07 - 0.14 * t - 0.01], [0.112 + 0.012 * t, 0.77 - 0.14 * t, 0.07 - 0.14 * t - 0.01], 0.011, BRASS); }
        if (!lo) {
          T.rod(14, [0.056, 0.935, 0.02], [0.06, 0.935, 0.02], 0.02, glow('#ff3a1a', 1.7));
          T.rod(14, [0.06, 0.935, 0.02], [0.02, 0.88, 0.075], 0.003, GUN);
          // facial scar and cold grey eyes
          T.box(14, 0.056, 0.92, -0.02, 0.004, 0.036, 0.004, C('#8a4a44', 5, 0.5), { rx: 0.5 });
          // pennant pole and tattered swallow-tail flag
          T.rod(14, [-0.17, 0.5, 0.06], [-0.2, 1.22, 0.06], 0.007, C('#2a2420', 4, 0.5));
          T.box(14, -0.21, 1.17, 0.06, 0.006, 0.07, 0.17, cloth('#2a3a56'), { ry: 0.0 });
          T.box(14, -0.211, 1.12, 0.06, 0.006, 0.05, 0.05, cloth('#c8c8cc'), { rx: 0.4 });
          spike(-0.2, 1.22, 0.06, 0, 0.05, 0, 0.012, steel);
        }
      } else if (key === 'c_roe') {
        // Foundry Warden: basalt plate, molten vents, heat shield, horned spike pauldrons, exhaust stacks.
        const bas = C('#161416', 4, 0.5), hot = glow('#ff6a10', 1.9);
        for (const s of [-1, 1]) {
          T.box(14, 0, 0.865, s * 0.185 * bulk, 0.13, 0.03, 0.1, bas, { rx: s * 0.3 });
          spike(0.01, 0.88, s * 0.2 * bulk, 0.02, 0.13, s * 0.06, 0.02, bas);
          spike(-0.04, 0.88, s * 0.2 * bulk, -0.02, 0.12, s * 0.05, 0.016, bas);
          T.box(14, 0.012, 0.862, s * 0.19 * bulk, 0.1, 0.006, 0.012, hot, { rx: s * 0.3 });
        }
        T.box(14, 0.116 * b, 0.745, 0, 0.012, 0.09, 0.15, bas);
        for (const z of [-0.05, -0.017, 0.017, 0.05]) T.box(14, 0.124 * b, 0.745, z, 0.005, 0.07, 0.008, hot);
        T.box(14, 0.12 * b, 0.64, 0, 0.012, 0.02, 0.12, hot);
        T.box(14, 0.1 * b, 0.6, 0, 0.026, 0.06, 0.14, bas); // heat-shield codpiece / belly guard
        if (!lo) {
          for (const s of [-1, 1]) { T.box(14, 0.07, 0.945, s * 0.06, 0.04, 0.05, 0.008, bas, { ry: s * 0.7, rz: -0.3 }); }
          T.box(14, 0.07, 0.99, 0, 0.12, 0.014, 0.016, bas); // helm crest
          const px = -0.15 * b;
          for (const s of [-1, 1]) { T.rod(14, [px, 0.7, s * 0.11], [px - 0.02, 1.02, s * 0.12], 0.022, iron, { seg: 8 }); T.blob(14, px - 0.02, 1.02, s * 0.12, 0.026, 0.012, 0.026, hot); }
          for (let i = 0; i < 5; i++) T.box(14, 0.14 * b, 0.36 + (i & 1) * 0.005, (i - 2) * 0.028, 0.008, 0.2 - (i & 1) * 0.02, 0.02, iron);
        }
      } else if (key === 'c_quinn') {
        // Shield-Doctor: black rebreather mask, emitter halo, bladed collar, hazard chevrons, cable coils.
        T.blob(14, 0.044, 0.896, 0, 0.034, 0.034, 0.046, C('#15191d', 5, 0.5));
        for (const s of [-1, 1]) T.rod(14, [0.05, 0.89, s * 0.03], [0.07, 0.86, s * 0.06], 0.012, C('#2a3036', 5, 0.5));
        T.box(14, 0.07, 0.896, 0, 0.006, 0.016, 0.03, glow('#30d8ff', 1.4));
        if (!lo) {
          T.loft(14, [[-0.07, 1.02, 0, 0.1, 0.105], [-0.075, 1.04, 0, 0.1, 0.105]], glow('#30d8ff', 0.8), 18);
          for (let i = 0; i < 4; i++) T.box(14, -0.075, 0.97 + (i & 1) * 0.0, -0.15 + i * 0.1, 0.012, 0.012, 0.04, C('#ffcc10', 15, 0.5));
          for (const s of [-1, 1]) { spike(-0.04, 0.84, s * 0.1 * bulk, -0.02, 0.17, s * 0.1, 0.016, steel); T.blob(14, -0.06, 1.015, s * 0.19, 0.018, 0.018, 0.018, glow('#30d8ff', 1.8)); }
        }
        for (let i = 0; i < 4; i++) T.box(14, 0.11 * b, 0.74 - i * 0.012, -0.075 + i * 0.05, 0.008, 0.03, 0.026, C(i & 1 ? '#151515' : '#e8b818', 15, 0.5), { rz: 0.5 });
        T.box(14, 0.105 * b, 0.68, 0.1, 0.03, 0.05, 0.05, C('#3a4248', 15, 0.5)); T.box(14, 0.12 * b, 0.68, 0.1, 0.004, 0.012, 0.03, glow('#30d8ff', 1.4));
      } else if (key === 'c_marr') {
        // Wing Captain: crest fin helm, swept bladed wings with nav lights, long streaming scarf, harness.
        const ph = C('#1a2630', 4, 0.4);
        T.box(14, 0.0, 0.998, 0, 0.14, 0.04, 0.012, ph, { rz: 0.1 });
        T.box(14, 0.06, 0.912, 0, 0.01, 0.018, 0.075, glow('#ffc050', 1.3));
        T.rod(14, [0.04, 0.89, 0.05], [0.1, 0.85, 0.01], 0.006, GUN); T.blob(14, 0.1, 0.85, 0.01, 0.014, 0.014, 0.014, GUN);
        for (const s of [-1, 1]) {
          T.rod(14, [0.04, 0.8, s * 0.07], [-0.1, 0.62, s * 0.1], 0.011, C('#c8c4b8', 15, 0.6));
          T.box(14, 0.109 * b, 0.77, s * 0.05, 0.01, 0.1, 0.03, C('#c8c4b8', 15, 0.6), { rx: s * 0.15 });
        }
        T.rod(14, [0.01, 0.84, 0.0], [-0.22, 0.7, 0.05], 0.018, cloth('#a82018'), { r2: 0.003 });
        T.rod(14, [0.01, 0.84, 0.0], [-0.26, 0.78, -0.07], 0.016, cloth('#a82018'), { r2: 0.002 });
        if (!lo) for (const s of [-1, 1]) {
          T.rod(14, [-0.07, 0.82, s * 0.1], [-0.2, 0.9, s * 0.5], 0.012, ph, { r2: 0.004 });
          T.box(14, -0.1, 0.84, s * 0.26, 0.07, 0.01, 0.2, ph, { ry: s * 0.35 });
          T.box(14, -0.15, 0.87, s * 0.42, 0.045, 0.008, 0.14, ph, { ry: s * 0.35 });
          T.blob(14, -0.2, 0.9, s * 0.5, 0.014, 0.014, 0.014, glow(s > 0 ? '#20ff60' : '#ff2020', 2));
        }
      } else if (key === 'c_korr') {
        // Warden of the fortress: horned kettle helm, studded greatcoat skirt, spiked pauldrons, banner standard, chain.
        const ox = C('#5a1812', 15, 0.8);
        for (const s of [-1, 1]) {
          T.rod(14, [0.0, 0.96, s * 0.075], [-0.03, 1.07, s * 0.17], 0.017, bone, { r2: 0.004, seg: 6 });
          T.rod(14, [-0.03, 1.07, s * 0.17], [0.02, 1.15, s * 0.2], 0.012, bone, { r2: 0.002, seg: 5 });
          for (let i = 0; i < 3; i++) spike(-0.004 - i * 0.004, 0.86 + i * 0.006, s * (0.14 + i * 0.03) * bulk, 0, 0.09, s * 0.04, 0.015, iron);
        }
        T.loft(14, [[-0.01, 0.33, 0, 0.1, 0.15 * bulk, 0], [-0.006, 0.44, 0, 0.098, 0.14 * bulk, 0], [0, 0.56, 0, 0.09, 0.125 * bulk, 0]], C('#241f1c', 15, 0.9), 13);
        for (let i = 0; i < 9; i++) T.blob(14, 0.09 * Math.cos((i / 8 - 0.5) * 2.4), 0.34, 0.155 * bulk * Math.sin((i / 8 - 0.5) * 2.4), 0.012, 0.012, 0.012, BRASS, 1, 0, { seg: 5, rows: 3 });
        T.rod(14, [0.1, 0.84, -0.12 * bulk], [0.12, 0.7, 0.0], 0.007, steel); T.rod(14, [0.12, 0.7, 0.0], [0.1, 0.84, 0.12 * bulk], 0.007, steel);
        sk(0.125 * b, 0.69, 0, 1.1);
        T.box(14, 0.108 * b, 0.77, 0, 0.01, 0.07, 0.07, ox); // chest crest plate
        if (!lo) {
          T.rod(14, [-0.2, 0.45, -0.09], [-0.22, 1.28, -0.09], 0.01, iron);
          T.box(14, -0.215, 1.15, -0.09, 0.008, 0.22, 0.14, ox, {});
          T.box(14, -0.22, 1.2, -0.09, 0.006, 0.1, 0.06, dark);
          T.box(14, -0.222, 1.24, -0.09, 0.006, 0.03, 0.03, glow('#ff2a18', 1.2));
          spike(-0.22, 1.28, -0.09, 0, 0.07, 0, 0.016, steel);
        }
      } else if (key === 'c_sahra') {
        // The Veiled: face wrapped to glowing eye slit, crossed bandoliers, twin curved blades, trophy charms, rag cloak strips.
        const sand = '#7a5a34';
        if (!lo) for (const s of [-1, 1]) T.blob(14, 0.052, 0.935, s * 0.022, 0.01, 0.005, 0.014, glow('#ff4a18', 1.8), 1, 0, { seg: 5, rows: 3 });
        for (const s of [-1, 1]) { T.rod(14, [0.02, 0.83, s * 0.1], [0.04, 0.58, -s * 0.11], 0.015, C('#2a1c12', 15, 0.8)); }
        if (!lo) for (let i = 0; i < 7; i++) { const t = i / 6; T.rod(14, [0.06 + 0.002, 0.8 - 0.2 * t, 0.085 - 0.17 * t], [0.06, 0.78 - 0.2 * t, 0.085 - 0.17 * t], 0.012, BRASS); }
        for (const s of [-1, 1]) {
          const z = s * 0.15;
          T.rod(14, [-0.04, 0.55, z], [-0.05, 0.4, z * 1.1], 0.013, C('#2a1c12', 15, 0.8));
          T.rod(14, [-0.05, 0.4, z * 1.1], [-0.02, 0.26, z * 1.35], 0.016, blade, { r2: 0.004 });
          T.box(14, -0.04, 0.53, z, 0.016, 0.014, 0.04, BRASS);
        }
        T.rod(14, [-0.14, 0.9, 0.06], [-0.2, 0.46, 0.04], 0.012, C('#26201a', 15, 0.8)); // long rifle sling tail
        if (!lo) {
          for (let i = 0; i < 5; i++) T.rod(14, [-0.1, 0.8, (i - 2) * 0.055], [-0.19 - (i & 1) * 0.03, 0.4 - (i % 3) * 0.04, (i - 2) * 0.07], 0.012, cloth(i & 1 ? sand : '#5a4026'), { r2: 0.002 });
          T.rod(14, [0.1, 0.56, 0.12], [0.105, 0.5, 0.12], 0.003, BRASS); sk(0.105, 0.47, 0.12, 0.7);
          T.rod(14, [0.1, 0.56, -0.1], [0.108, 0.5, -0.1], 0.003, BRASS); T.blob(14, 0.108, 0.48, -0.1, 0.012, 0.016, 0.01, C('#e8d8a0', 15, 0.5), 1, 0, { seg: 5, rows: 3 });
        }
      } else if (key === 'c_nettle') {
        // Mother Nettle: big respirator with glowing lenses, hoses to the vats, hanging specimen jars, bone talismans, reeds.
        T.blob(14, 0.05, 0.9, 0, 0.044, 0.044, 0.05, C('#1c2214', 5, 0.6));
        for (const s of [-1, 1]) { T.blob(14, 0.075, 0.926, s * 0.026, 0.014, 0.019, 0.019, glow('#9cff20', 1.9)); T.rod(14, [0.06, 0.88, s * 0.03], [0.05, 0.76, s * 0.09], 0.012, C('#3a3a22', 5, 0.6)); }
        T.rod(14, [0.09, 0.9, 0], [0.12, 0.85, 0], 0.016, C('#2a2e1e', 5, 0.5), { r2: 0.022 });
        if (!lo) {
          for (let i = 0; i < 4; i++) {
            const z = -0.09 + i * 0.06;
            T.rod(14, [0.1 * b, 0.57, z], [0.11 * b, 0.5, z], 0.003, C('#6a5a3a', 15, 0.8));
            T.blob(14, 0.11 * b, 0.47, z, 0.015, 0.024, 0.015, glow(['#9cff20', '#e0d020', '#9cff20', '#c8ff60'][i], 1.1), 1, 0, { seg: 6, rows: 4 });
          }
          for (let i = 0; i < 9; i++) { const z = -0.2 + i * 0.05; T.rod(14, [-0.04, 0.84, z * 0.8], [-0.07 - (i & 1) * 0.03, 0.97 + (i % 3) * 0.04, z], 0.006, cloth(i & 1 ? '#6a6a30' : '#4a5a28'), { r2: 0.001 }); }
          T.rod(14, [0.09, 0.84, 0.12], [0.105, 0.68, 0.12], 0.004, BRASS); sk(0.11, 0.65, 0.12, 0.8);
          T.rod(14, [0.0, 0.84, 0], [-0.04, 0.6, 0.12], 0.012, C('#3a3a22', 5, 0.6));
        }
        for (const s of [-1, 1]) T.blob(14, -0.004, 0.84, s * 0.15 * bulk, 0.06, 0.03, 0.05, C('#3a4a24', 3, 1)); // mossy shoulder growth
      } else if (key === 'c_hakon') {
        // Jarl: iron horned helm over the beard, chain across the chest, skull belt trophies, rune glow, studded vambraces.
        const ih = C('#30302e', 4, 0.5), ice = glow('#7ad8ff', 1.5);
        T.loft(14, [[0, 0.95, 0, 0.065, 0.063], [0, 0.99, 0, 0.066, 0.064], [0, 1.03, 0, 0.044, 0.042], [0, 1.045, 0, 0.012, 0.012]], ih, 12);
        T.box(14, 0.062, 0.93, 0, 0.01, 0.05, 0.016, ih); // nasal guard
        for (const s of [-1, 1]) {
          T.rod(14, [0, 0.975, s * 0.066], [-0.01, 1.02, s * 0.14], 0.016, bone, { r2: 0.008, seg: 6 });
          T.rod(14, [-0.01, 1.02, s * 0.14], [0.03, 1.12, s * 0.2], 0.011, bone, { r2: 0.002, seg: 6 });
          T.box(14, 0.0, 0.915, s * 0.066, 0.035, 0.05, 0.008, ih);
        }
        if (!lo) {
          for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.4; T.blob(14, 0.1 * b + 0.01 * Math.cos(a), 0.78 - 0.05 * Math.abs(Math.sin(a)) * 0 + Math.sin(a * 3) * 0.015 - Math.abs(a) * 0.05, a * 0.09, 0.011, 0.011, 0.011, steel, 1, 0, { seg: 6, rows: 3 }); }
          for (const s of [-1, 1]) { sk(0.09, 0.55, s * 0.1 * bulk, 0.9); }
          T.box(14, 0.116 * b, 0.71, 0, 0.008, 0.06, 0.06, ice);
        }
        T.rod(14, [0.0, 0.86, 0.14 * bulk], [0.11, 0.7, -0.1 * bulk], 0.008, steel); T.rod(14, [0.0, 0.86, -0.14 * bulk], [0.11, 0.68, 0.1 * bulk], 0.008, steel);
      } else if (key === 'm_hero') {
        // Major Voss: black tactical half-mask, cyan optic, dagger on chest, scarred.
        T.box(14, 0.056, 0.892, 0, 0.012, 0.05, 0.075, C('#101418', 5, 0.5));
        T.rod(14, [0.062, 0.93, -0.03], [0.062, 0.93, 0.03], 0.007, glow('#5ff2ff', 2.2));
        T.rod(14, [0.1 * b, 0.77, -0.08], [0.1 * b, 0.69, -0.065], 0.008, blade, { r2: 0.002 });
      } else if (key === 'e_hero') {
        // Colonel Draga: skull-badged peaked cap, red eyes, black greatcoat with brass, scar, death's head on the chest.
        T.box(14, 0.07, 0.985, 0, 0.012, 0.03, 0.03, bone);
        if (!lo) for (const s of [-1, 1]) T.blob(14, 0.058, 0.925, s * 0.019, 0.006, 0.004, 0.008, glow('#ff2a18', 2));
        sk(0.122 * b, 0.77, 0.04, 1.1);
        for (const s of [-1, 1]) spike(-0.004, 0.85, s * 0.145 * bulk, 0, 0.06, s * 0.04, 0.01, BRASS);
        T.box(14, 0.056, 0.915, -0.018, 0.004, 0.04, 0.004, C('#8a4a44', 5, 0.5), { rx: 0.4 });
      }
    }

    // ---------------------------------------------------------------- special infantry, per nation (SPECIAL role)
    // Palette overrides so shock troopers, engineers, spies and blight-sprayers do not share one colour scheme.
    const SPEC = {
      e_shock: {
        varkos: { suit: '#2e2a28', gear: '#4a1612', helm: '#34322f', visor: '#ff2a14', arcGlow: '#ff3a18' },
        ashkar: { suit: '#6a4a2a', gear: '#8a5a2c', helm: '#7a5a34', visor: '#ff8a1a', arcGlow: '#ffa028' },
        hollowmere: { suit: '#2a3016', gear: '#3c4a1a', helm: '#2a3016', visor: '#a8ff28', arcGlow: '#9cff20' },
        tundrak: { suit: '#7a828a', gear: '#bcc4cc', helm: '#d6dbe0', visor: '#7fe8ff', arcGlow: '#8ae8ff' },
      },
      e_engineer: {
        varkos: { suit: '#4a2a22', gear: '#2a1a16', helm: '#34322f' },
        ashkar: { suit: '#a98a5c', gear: '#4a3220', helm: '#7a5a34' },
        hollowmere: { suit: '#3a4220', gear: '#2a2a16', helm: '#2a2e18' },
        tundrak: { suit: '#8a929a', gear: '#3a3e44', helm: '#d6dbe0' },
      },
      m_spy: {
        skarn: { suit: '#2e363e', gear: '#1a1e24' }, caldera: { suit: '#201a18', gear: '#120e0e' },
        norvale: { suit: '#5a6458', gear: '#2a3228' }, meridian: { suit: '#18283a', gear: '#0c141c' },
      },
    };
    const GLOW = { varkos: '#ff2a14', ashkar: '#ff8a1a', hollowmere: '#9cff20', tundrak: '#7fe8ff', skarn: '#5ac8ff', caldera: '#ff6a10', norvale: '#6cffb4', meridian: '#40f0e0' };
    function special(T, key, nation, x) {
      const lo = x.lo, bulk = x.bulk, b = x.b, c = 14, px = -0.128 * b;
      const GL = (e) => C(GLOW[nation] || '#ff3018', 8, 0.2, 0, e || 1.6);
      const iron = C('#34322f', 4, 0.42), ironD = C('#1c1b1a', 4, 0.5), bone = C('#cfc6ae', 15, 0.8), rubD = C('#161809', 5, 0.6);
      const spike = (x0, y, z, dx, dy, dz, r, m) => T.rod(c, [x0, y, z], [x0 + dx, y + dy, z + dz], r, m, { r2: 0.002, seg: 5 });
      const skull = (x0, y, z, s) => {
        T.blob(c, x0, y, z, 0.016 * s, 0.017 * s, 0.015 * s, bone, 1, 0, { seg: 5, rows: 3 });
        T.box(c, x0 + 0.011 * s, y - 0.014 * s, z, 0.008 * s, 0.01 * s, 0.014 * s, bone);
        for (const q of [-1, 1]) T.blob(c, x0 + 0.013 * s, y + 0.002 * s, z + q * 0.006 * s, 0.004 * s, 0.004 * s, 0.004 * s, ironD, 1, 0, { seg: 4, rows: 3 });
      };
      if (key === 'e_shock') {
        for (const s of [-1, 1]) T.rod(c, [px - 0.03, 0.84, s * 0.05], [0.0, 0.872, s * 0.135 * bulk], 0.007, GL(1.3));
        T.box(c, 0.136 * b, 0.72, 0, 0.006, 0.03, 0.05, GL(1.8));
        if (nation === 'varkos') {
          const ox = C('#6a1812', 15, 0.7);
          for (const s of [-1, 1]) { T.rod(c, [0.0, 0.968, s * 0.075], [-0.025, 1.0, s * 0.15], 0.016, iron, { r2: 0.006, seg: 6 }); T.rod(c, [-0.025, 1.0, s * 0.15], [0.035, 1.085, s * 0.19], 0.012, iron, { r2: 0.002, seg: 5 }); spike(0, 0.88, s * 0.19 * bulk, 0, 0.1, s * 0.05, 0.014, iron); }
          T.box(c, 0.11 * b, 0.45, 0, 0.012, 0.2, 0.1, ox); T.box(c, 0.116 * b, 0.55, 0, 0.012, 0.014, 0.1, BRASS); skull(0.142 * b, 0.64, 0, 1.0);
        } else if (nation === 'ashkar') {
          const cl = C('#bfa26a', 15, 0.96), clD = C('#7a3a22', 15, 0.96), rust = C('#7a4a2a', 4, 0.7);
          T.loft(c, [[0.02, 0.862, 0, 0.056, 0.054], [0.026, 0.89, 0, 0.056, 0.053], [0.02, 0.912, 0, 0.054, 0.05]], cl, 10);
          T.loft(c, [[-0.04, 0.92, 0.03, 0.026, 0.05], [-0.12, 0.86, 0.04, 0.018, 0.04], [-0.17, 0.74, 0.045, 0.01, 0.03], [-0.18, 0.64, 0.045, 0.005, 0.02]], clD, 8);
          T.box(c, 0.138 * b, 0.77, 0.04, 0.012, 0.09, 0.09, rust, { rz: 0.06 }); T.box(c, 0.014, 0.968, 0.04, 0.05, 0.01, 0.05, rust, { rz: 0.15 });
          if (!lo) { T.rod(c, [0.12, 0.86, -0.07], [0.13, 0.6, 0.08], 0.012, C('#3a2a18', 15, 0.8)); for (const [yy, zz] of [[0.74, 0.02], [0.8, 0.06]]) T.blob(c, 0.145 * b, yy, zz, 0.006, 0.006, 0.006, ironD); }
        } else if (nation === 'hollowmere') {
          const tk = C('#5c6430', 15, 0.55), moss = C('#4a5a1e', 3, 1);
          T.rod(c, [px - 0.08, 0.6, 0], [px - 0.08, 0.9, 0], 0.04, tk, { seg: 9 }); T.rod(c, [px - 0.08, 0.76, 0], [px - 0.08, 0.79, 0], 0.044, GL(1.2), { seg: 9 });
          T.rod(c, [0.058, 0.895, 0.03], [0.07, 0.86, 0.07], 0.016, iron); T.rod(c, [0.07, 0.86, 0.07], [-0.02, 0.845, 0.1], 0.008, rubD); T.rod(c, [-0.02, 0.845, 0.1], [px - 0.08, 0.86, 0.04], 0.008, rubD);
          if (!lo) { T.blob(c, 0.0, 0.862, -0.16 * bulk, 0.05, 0.022, 0.04, moss, 1, 0, { seg: 6, rows: 4 }); T.blob(c, 0.0, 1.0, -0.02, 0.05, 0.012, 0.05, moss, 1, 0, { seg: 5, rows: 3 }); }
          for (const s of [-1, 1]) T.blob(c, 0.06, 0.915, s * 0.03, 0.016, 0.022, 0.018, GL(1.4));
        } else if (nation === 'tundrak') {
          const fur = C('#d9dde1', 3, 1), furD = C('#8d9298', 3, 1);
          T.loft(c, [[0.0, 0.822, 0, 0.082, 0.112], [0.0, 0.852, 0, 0.088, 0.122], [0.004, 0.876, 0, 0.066, 0.086]], fur, 12);
          for (const s of [-1, 1]) { T.blob(c, 0.0, 0.93, s * 0.075, 0.034, 0.05, 0.02, furD); spike(0.06, 0.88, s * 0.04, 0.03, -0.02, s * 0.01, 0.01, iron); }
          T.box(c, 0.068, 0.96, 0, 0.012, 0.012, 0.1, ironD);
          if (!lo) for (const s of [-1, 1]) T.blob(c, 0.0, 0.86, s * 0.17 * bulk, 0.032, 0.012, 0.03, C('#f2f7fb', 3, 1), 1, 0, { seg: 5, rows: 3 });
        }
      } else if (key === 'e_engineer') {
        const steel = C('#6a7078', 4, 0.4);
        T.rod(c, [px - 0.02, 0.7, 0.085], [0.14, 0.46, 0.115], 0.006, ironD);                                  // tool lanyard
        if (nation === 'varkos') {
          const ox = C('#6a1812', 15, 0.7);
          for (const s of [-1, 1]) spike(0, 0.865, s * 0.17 * bulk, 0, 0.09, s * 0.05, 0.014, iron);
          T.rod(c, [px - 0.01, 0.9, -0.08], [px - 0.1, 0.58, 0.08], 0.014, iron); T.box(c, px - 0.1, 0.57, 0.08, 0.05, 0.07, 0.07, iron);   // forge hammer
          T.rod(c, [0.118, 0.8, -0.08], [0.124, 0.58, 0.08], 0.01, ox);
          for (const s of [-1, 1]) T.box(c, 0.07, 0.99, s * 0.02, 0.03, 0.05, 0.008, ironD, { rz: -0.4 });
        } else if (nation === 'ashkar') {
          const cl = C('#bfa26a', 15, 0.96), rust = C('#7a4a2a', 4, 0.7);
          T.loft(c, [[0.0, 0.935, 0, 0.074, 0.07], [0.0, 0.962, 0, 0.082, 0.078]], cl, 11);
          if (!lo) for (const s of [-1, 1]) T.blob(c, 0.078, 0.972, s * 0.026, 0.016, 0.016, 0.014, C('#ff8a1a', 8, 0.2, 0, 1.1));   // lifted goggle lenses
          for (let i = 0; i < 4; i++) T.rod(c, [-0.02, 0.88, 0.11 + i * 0.012], [-0.02 - i * 0.016, 0.88 + 0.02 * i, 0.15 + i * 0.015], 0.006, ironD);
          T.rod(c, [0.07, 0.56, 0.14], [0.07, 0.4, 0.145], 0.012, steel); T.box(c, 0.07, 0.38, 0.145, 0.024, 0.05, 0.02, steel); T.box(c, -0.03, 0.46, -0.112, 0.05, 0.07, 0.03, rust);
        } else if (nation === 'hollowmere') {
          const tk = C('#5c6430', 15, 0.55);
          T.rod(c, [px - 0.01, 0.6, -0.09], [px - 0.01, 0.86, -0.09], 0.04, tk, { seg: 9 }); T.rod(c, [px - 0.01, 0.73, -0.09], [px - 0.01, 0.755, -0.09], 0.044, GL(1.1), { seg: 9 });
          T.rod(c, [px - 0.01, 0.86, -0.09], [0.0, 0.86, -0.02], 0.007, rubD); T.rod(c, [0.0, 0.86, -0.02], [0.06, 0.88, 0.03], 0.007, rubD);
          for (const s of [-1, 1]) T.blob(c, 0.058, 0.9, s * 0.03, 0.014, 0.018, 0.016, GL(1.3));
        } else if (nation === 'tundrak') {
          const fur = C('#d9dde1', 3, 1), furD = C('#8d9298', 3, 1);
          T.loft(c, [[0, 0.935, 0, 0.076, 0.072], [0, 0.968, 0, 0.082, 0.078], [0, 0.99, 0, 0.064, 0.06]], fur, 11);
          for (const s of [-1, 1]) T.loft(c, [[0, 0.95, s * 0.078, 0.04, 0.016], [0, 0.9, s * 0.084, 0.04, 0.02]], furD, 8);
          T.box(c, 0.07, 0.986, 0, 0.012, 0.014, 0.1, ironD);
        }
      } else if (key === 'e_flak') {
        // belt-fed: brass-linked ammo belt from the drum across the chest, plus a flak apron
        if (!lo) for (let i = 0; i < 8; i++) { const t = i / 7; T.blob(c, px + 0.14 * t, 0.715 - 0.03 * Math.sin(t * 3.1), 0.07 + 0.045 * t, 0.012, 0.014, 0.011, BRASS, 1, 0, { seg: 5, rows: 3 }); }
        T.box(c, 0.1 * b, 0.43, 0, 0.012, 0.12, 0.13 * bulk, nation === 'tundrak' ? C('#5a5e64', 4, 0.4) : iron);
        for (const s of [-1, 1]) spike(0, 0.865, s * 0.185 * bulk, 0, 0.05, s * 0.03, 0.012, iron);
      } else if (key === 'e_bomber') {
        const dyn = C('#8a2418', 15, 0.6), fuse = GL(1.8);
        for (let i = 0; i < 3; i++) { T.rod(c, [0.1 * b, 0.6, -0.09 + i * 0.05], [0.12 * b, 0.7, -0.09 + i * 0.05], 0.013, dyn, { seg: 6 }); }
        T.rod(c, [0.126 * b, 0.6, -0.1], [0.126 * b, 0.7, 0.07], 0.004, ironD); T.blob(c, 0.135 * b, 0.69, -0.02, 0.012, 0.012, 0.012, fuse);
        T.box(c, -0.02, 0.52, 0.12 * bulk, 0.07, 0.09, 0.06, C('#4a3a1c', 15, 0.7)); T.box(c, 0.016, 0.52, 0.12 * bulk, 0.006, 0.03, 0.03, fuse);   // satchel charge
        for (const s of [-1, 1]) spike(0, 0.865, s * 0.17 * bulk, 0, 0.06, s * 0.04, 0.011, ironD);
      } else if (key === 'u_blight') {
        const tk = C('#7a8a28', 15, 0.5);
        for (const s of [-1, 1]) { T.rod(c, [px - 0.015, 0.9, s * 0.06], [0.04, 0.9, s * 0.1], 0.008, rubD); T.rod(c, [0.04, 0.9, s * 0.1], [0.16, 0.78, s * 0.07], 0.008, rubD); }
        if (!lo) for (let i = 0; i < 3; i++) T.blob(c, 0.125 * b, 0.62 + i * 0.05, -0.07 + i * 0.07, 0.014, 0.02, 0.014, GL(1.0 + 0.2 * i), 1, 0, { seg: 6, rows: 4 });   // reagent vials on the chest
        T.rod(c, [px - 0.015, 0.7, 0.114], [px - 0.015, 0.74, 0.114], 0.016, tk, { seg: 8 });
        T.box(c, 0.118 * b, 0.82, 0, 0.012, 0.03, 0.12, C('#b8b030', 15, 0.5)); // hazard band
      } else if (key === 'm_spy') {
        const blk = C('#0e1114', 5, 0.5);
        T.box(c, 0.056, 0.885, 0, 0.014, 0.05, 0.078, blk);                       // black half mask
        T.blob(c, 0.064, 0.93, 0.024, 0.01, 0.014, 0.014, GL(2.2)); T.box(c, 0.068, 0.93, -0.01, 0.004, 0.006, 0.04, GL(1.0));  // cyclops lens + slit
        T.loft(c, [[-0.01, 0.82, 0, 0.074, 0.098], [-0.008, 0.865, 0, 0.07, 0.092], [0.0, 0.9, 0, 0.056, 0.074]], C('#14181c', 15, 0.8), 11);   // raised collar
        T.rod(c, [-0.06, 0.52, 0.0], [-0.05, 0.78, -0.07], 0.01, C('#4a4e52', 4, 0.3)); T.box(c, -0.06, 0.8, -0.075, 0.03, 0.01, 0.03, ironD);                // blade across the back
        T.box(c, 0.05, 0.4, 0.132 * bulk, 0.04, 0.12, 0.04, ironD);              // thigh holster
        for (const s of [-1, 1]) spike(0.0, 0.845, s * 0.15 * bulk, 0, 0.03, s * 0.025, 0.008, ironD);
      } else if (key === 'm_engineer') {
        const heat = C('#2a2220', 15, 0.8);
        if (nation === 'skarn') { T.rod(c, [0.04, 0.85, 0.105 * bulk], [0.045, 0.58, -0.105 * bulk], 0.016, C('#c8602a', 15, 0.9)); T.box(c, -0.14, 0.66, 0.11, 0.03, 0.05, 0.03, C('#8a8e94', 4, 0.3)); }
        else if (nation === 'caldera') { T.box(c, 0.1 * b, 0.45, 0, 0.012, 0.22, 0.12 * bulk, heat); T.box(c, 0.108 * b, 0.55, 0, 0.004, 0.014, 0.1, GL(1.8)); }
        else if (nation === 'norvale') { T.rod(c, [px - 0.01, 0.62, -0.1], [px - 0.01, 0.62, 0.1], 0.052, C('#d8dccf', 4, 0.5), { seg: 12 }); T.rod(c, [px - 0.016, 0.62, -0.1], [px - 0.016, 0.62, 0.1], 0.036, C('#d8b010', 15, 0.5), { seg: 12 }); }
        else if (nation === 'meridian') { T.rod(c, [px, 0.8, 0.05], [px - 0.03, 1.1, 0.05], 0.003, GUN); T.blob(c, px - 0.03, 1.1, 0.05, 0.014, 0.014, 0.014, GL(1.6)); T.box(c, 0.118 * b, 0.7, 0, 0.012, 0.14, 0.16, C('#e07a18', 15, 0.7)); }
      }
    }

    // ---------------------------------------------------------------- the soldier
    function soldier(api, d, key) {
      { const sp = SPEC[key] && SPEC[key][d.nation]; if (sp) d = Object.assign({}, d, sp); }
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
        helm: d.helm || (own && nat ? undefined : d.helm), visor: d.visor || (d.rock && U.glow) || d.visor, mask: d.mask || (line && U.mask), goggles: d.goggles || (line ? U.goggles : null),
        headset: d.headset || (line && U.headset), nvg: line && U.nvg,
      });
      const Uh = { helm: U.helm || shade(suitHex, 0.8), band: U.band, scarf: d.scarf || U.scarf || shade(suitHex, 1.2), head: D.head, suit: suitHex, nation: d.nation, glow: U.glow, rope: U.rope, heat: U.heat, hazard: U.hazard, vest: U.vest };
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
      if (nat && !d.civil && !d.armour) {
        const pl = C(shade(gearHex, 1.5), 4, 0.5), glw = C(U.glow || '#ff6a10', 8, 0.2, 0, 1.5);
        if (U.rope) {
          T.rod(14, [0.04, 0.85, 0.105 * bulk], [0.045, 0.6, -0.105 * bulk], 0.014, C('#c8602a', 15, 0.9));
          T.rod(14, [0.03, 0.85, 0.11 * bulk], [0.036, 0.62, -0.1 * bulk], 0.011, C('#8a8e94', 15, 0.9));
          for (const s of [-1, 1]) T.box(14, -0.004, 0.846, s * 0.152 * bulk, 0.075, 0.016, 0.052, pl, { rx: s * 0.3 });
          T.box(14, 0.0, 0.84, -0.152 * bulk, 0.04, 0.02, 0.03, C('#ff7a20', 15, 0.8));
        } else if (U.heat) {
          T.box(14, 0.126 * b, 0.73, 0, 0.014, 0.1, 0.13, pl);
          if (!lo) for (const k of [-1, 0, 1]) T.box(14, 0.135 * b, 0.73 + k * 0.026, 0, 0.004, 0.008, 0.1, glw);
          T.box(14, -0.004, 0.852, 0.155 * bulk, 0.1, 0.02, 0.07, pl, { rx: 0.3 });
          T.box(14, -0.004, 0.862, 0.158 * bulk, 0.07, 0.014, 0.05, pl, { rx: 0.3 });
          T.box(14, 0.0, 0.838, -0.15 * bulk, 0.05, 0.02, 0.04, glw);
        } else if (U.hazard) {
          for (const s of [-1, 1]) { T.box(14, -0.004, 0.846, s * 0.152 * bulk, 0.075, 0.016, 0.054, C('#d8dccf', 4, 0.5), { rx: s * 0.3 }); T.box(14, -0.004, 0.856, s * 0.152 * bulk, 0.05, 0.008, 0.03, C('#d8b010', 15, 0.5), { rx: s * 0.3 }); }
          T.box(14, 0.12 * b, 0.77, 0, 0.012, 0.03, 0.16, C('#d8b010', 15, 0.5));
          if (!lo) for (const z of [-0.06, -0.02, 0.02, 0.06]) T.box(14, 0.125 * b, 0.77, z, 0.004, 0.032, 0.012, C('#14161a', 15, 0.6), { rz: 0.5 });
          T.rod(14, [0.0, 0.57, 0.12 * bulk], [0.0, 0.57, 0.12 * bulk + 0.001], 0.036, C('#2a2c2e', 15, 0.6), { r2: 0.036 });
        } else if (U.vest) {
          T.loft(14, [ring(0.01, 0.8, 0.095, 0.12, 1), ring(0.012, 0.842, 0.08, 0.1, 1), ring(0.008, 0.862, 0.056, 0.068, 1)], C('#6e4c18', 15, 0.8), 12);
          T.box(14, 0.118 * b, 0.72, 0, 0.012, 0.09, 0.15, C('#6e4c18', 15, 0.8));
          T.box(14, 0.125 * b, 0.72, 0, 0.004, 0.08, 0.02, C('#e0e4d8', 8, 0.3, 0, 0.4));
          T.rod(14, [-0.13 * b, 0.82, 0.04], [-0.14 * b, 1.08, 0.05], 0.003, GUN);
        }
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
        const a = C(nat ? shade(suitHex, 0.9) : '#66682e', 3, 1), c2 = C(nat ? shade(suitHex, 1.35) : '#847a44', 3, 1);
        for (let i = 0; i < 46; i++) {
          const h1 = E.hash(i, 1), h2 = E.hash(i, 2), h3 = E.hash(i, 3);
          T.blob(14, -0.06 - h1 * 0.08, 0.5 + h2 * 0.36, (h3 - 0.5) * 0.32, 0.028, 0.014, 0.018, i & 1 ? a : c2, h2, 0, { rz: h3 * 3, ry: h1 * 6, seg: 5, rows: 3 });
        }
      }

      head(T, D, Uh, skin, hair, suit, gear, lo);
      if (d.champ || key === 'm_hero' || key === 'e_hero') champion(T, key, d, bulk, b, lo);
      else if (nat) special(T, key, d.nation, { lo, bulk, b });
      if (nat && !d.champ && ['varkos', 'ashkar', 'hollowmere', 'tundrak'].includes(d.nation)) {
        if (D.head === 'ember_' + d.nation) emberHead(T, d.nation, { lo, v });
        emberKit(T, d.nation, { lo, bulk, b, v, armour: d.armour, suitMat: suit });
      }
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

    // ---------------------------------------------------------------- war dogs: a different breed and harness per nation
    const DOGS = {
      skarn: { fur: '#59626c', saddle: '#2c343c', tan: '#7a8590', gear: '#262b32', eye: '#5ac8ff', L: 1.07, W: 0.9, M: 1.22, ears: 1.25 },
      caldera: { fur: '#1a1618', saddle: '#0c0a0a', tan: '#2a2426', gear: '#171312', eye: '#ff6a10', L: 1.0, W: 1.14, M: 0.9, ears: 0.8 },
      norvale: { fur: '#8c897a', saddle: '#454c3c', tan: '#b4ae9a', gear: '#50604e', eye: '#6cffb4', L: 1.02, W: 1.02, M: 1.0, ears: 1.1 },
      meridian: { fur: '#1c2c3c', saddle: '#0c1822', tan: '#2e4656', gear: '#141e28', eye: '#40f0e0', L: 1.12, W: 0.86, M: 1.12, ears: 1.2 },
      varkos: { fur: '#3a1e18', saddle: '#1a0c0a', tan: '#5a2c22', gear: '#2e211d', eye: '#ff2a14', L: 0.98, W: 1.24, M: 0.78, ears: 0.55 },
      ashkar: { fur: '#b08a54', saddle: '#7a5a34', tan: '#d4b880', gear: '#5a4328', eye: '#ff8a1a', L: 1.08, W: 0.84, M: 1.15, ears: 1.5 },
      hollowmere: { fur: '#4a5230', saddle: '#262c16', tan: '#6a6c3a', gear: '#262414', eye: '#a8ff28', L: 1.03, W: 0.95, M: 1.0, ears: 0.5 },
      tundrak: { fur: '#aeb4ba', saddle: '#6a7076', tan: '#d8dde1', gear: '#4e545c', eye: '#7fe8ff', L: 1.06, W: 1.2, M: 1.0, ears: 0.9 },
    };
    function dog(api, d) {
      const lo = d.lo, T = tools(api.body, lo), P = DOGS[d.nation] || {}, nation = DOGS[d.nation] ? d.nation : null;
      const L = P.L || 1, W = P.W || 1, M = P.M || 1, ES = P.ears || 1;
      const X = (x) => x * L, XM = (x) => (0.3 + (x - 0.3) * M) * L;
      const fur = C(P.fur || d.fur, 3, 1), saddle = C(P.saddle || d.saddle, 3, 1), tan = C(P.tan || d.tan || d.fur, 3, 1), gear = C(P.gear || d.gear, 15, 0.8);
      const nose = C('#0e0c0c', 5, 0.5), eye = C(P.eye || '#ff2a14', 8, 0.2, 0, 1.9), GLc = (e) => C(P.eye || '#ff2a14', 8, 0.2, 0, e || 1.6);
      const iron = C('#34322f', 4, 0.42), ironD = C('#17161a', 4, 0.5), fang = C('#e6e0cc', 15, 0.5), bone = C('#cfc6ae', 15, 0.8);
      const spike = (x, y, z, dx, dy, dz, r, m) => T.rod(14, [x, y, z], [x + dx, y + dy, z + dz], r, m, { r2: 0.002, seg: 5 });
      for (const f of [-1, 1]) for (const s of [-1, 1]) {
        const code = f * s > 0 ? 17 : 18, x = 0.17 * f, z = s * 0.062 * (0.8 + 0.2 * W);
        const hind = f < 0;
        T.loft(code, [[x, 0.33, z * 0.9, hind ? 0.062 : 0.048, 0.032, 0.1, 0], [x + (hind ? 0.02 : 0), 0.24, z, hind ? 0.048 : 0.033, 0.028, 0.9, 0],
          [x - (hind ? 0.035 : 0.005), 0.155, z, 0.024, 0.022, 1, 0.4], [x - (hind ? 0.02 : 0), 0.08, z, 0.02, 0.02, 1, 1], [x, 0.03, z, 0.023, 0.024, 1, 1]], tan, 9);
        T.blob(code, x + 0.018, 0.02, z, 0.038, 0.022, 0.028, tan, 1, 1);
        if (!lo) for (const q of [-1, 0, 1]) T.rod(code, [x + 0.05, 0.012, z + q * 0.012], [x + 0.068, 0.014, z + q * 0.017], 0.004, nose, { r2: 0.0015, seg: 4 });   // claws
      }
      const br = (x, y, ra, rb) => [X(x), y, 0, ra, rb * W, 0];
      T.loft(14, [br(-0.235, 0.33, 0.04, 0.04), br(-0.19, 0.325, 0.082, 0.072), br(-0.08, 0.315, 0.07, 0.064), br(0.04, 0.308, 0.088, 0.077), br(0.13, 0.318, 0.102, 0.08), br(0.2, 0.345, 0.072, 0.064)], fur, 13);
      T.loft(14, [br(-0.215, 0.36, 0.042, 0.055), br(-0.13, 0.362, 0.042, 0.072), br(0.0, 0.352, 0.042, 0.068), br(0.12, 0.372, 0.048, 0.072), br(0.19, 0.39, 0.034, 0.05)], saddle, 13);
      // neck, head, muzzle
      T.loft(14, [br(0.15, 0.34, 0.085, 0.066), br(0.225, 0.42, 0.062, 0.05), br(0.27, 0.485, 0.05, 0.047)], fur, 11);
      T.blob(14, X(0.29), 0.503, 0, 0.065, 0.056, 0.055 * (0.9 + 0.1 * W), fur, 0);
      T.loft(14, [[XM(0.32), 0.492, 0, 0.038, 0.036 * W, 0], [XM(0.375), 0.482, 0, 0.026, 0.026 * W, 0], [XM(0.425), 0.48, 0, 0.022, 0.022 * W, 0]], saddle, 9);
      T.loft(14, [[XM(0.3), 0.462, 0, 0.022, 0.03 * W, 0], [XM(0.36), 0.452, 0, 0.013, 0.021 * W, 0], [XM(0.405), 0.45, 0, 0.01, 0.015 * W, 0]], tan, 8);
      T.blob(14, XM(0.434), 0.488, 0, 0.018, 0.016, 0.021, nose, 0);
      T.box(14, X(0.3), 0.527, 0, 0.03, 0.014, 0.1 * (0.8 + 0.2 * W), saddle, { rz: -0.3 });   // heavy scowling brow
      // ears
      for (const s of [-1, 1]) {
        T.loft(14, [[X(0.275), 0.535, s * 0.034, 0.022 * ES, 0.029, 0], [X(0.268), 0.535 + 0.037 * ES, s * 0.043, 0.013 * ES, 0.02, 0], [X(0.262), 0.535 + 0.07 * ES, s * 0.049, 0.003, 0.005, 0]], saddle, 7);
        T.blob(14, X(0.338), 0.522, s * 0.032, 0.008, 0.008, 0.008, C('#3a1c08', 5, 0.3), 0);
      }
      for (const s of [-1, 1]) T.blob(14, X(0.335), 0.513, s * 0.03, 0.012, 0.008, 0.013, eye, 0);
      // fangs
      if (!lo) for (const s of [-1, 1]) spike(XM(0.41), 0.466, s * 0.012, 0.004, -0.026, s * 0.002, 0.005, fang);
      // tail
      if (nation === 'varkos' || nation === 'hollowmere') T.loft(14, [br(-0.22, 0.345, 0.03, 0.03), br(-0.28, 0.33, 0.026, 0.026), br(-0.31, 0.31, 0.01, 0.01)], saddle, 8);
      else T.loft(14, [br(-0.22, 0.345, 0.03, 0.03), br(-0.3, 0.3, 0.032, 0.032), br(-0.375, 0.24, 0.026, 0.026), br(-0.43, 0.215, 0.008, 0.008)], saddle, 9);
      // working vest, collar and team patches
      T.loft(14, [br(-0.04, 0.318, 0.092, 0.086), br(0.04, 0.318, 0.102, 0.093), br(0.13, 0.33, 0.112, 0.095)], gear, 13);
      T.box(14, X(0.045), 0.428, 0, 0.11, 0.028, 0.08 * W, gear, {}, 0);
      T.box(14, X(0.045), 0.446, 0, 0.075, 0.012, 0.055 * W, TEAM, {}, 0);
      for (const s of [-1, 1]) { T.box(14, X(0.045), 0.34, s * 0.098 * W, 0.1, 0.07, 0.028, gear, {}, 0); T.box(14, X(0.045), 0.35, s * 0.114 * W, 0.066, 0.042, 0.008, TEAM, {}, 0); }
      T.loft(14, [[X(0.19), 0.385, 0, 0.078, 0.064 * W], [X(0.212), 0.41, 0, 0.07, 0.058 * W]], nation === 'norvale' ? C('#d8b010', 15, 0.5) : TEAM, 12);
      // spiked collar: a ring of studs around the neck
      const collarM = nation === 'ashkar' ? bone : nation === 'varkos' || nation === 'tundrak' || nation === 'caldera' ? iron : GUNL;
      const nspike = lo ? 4 : 7;
      for (let i = 0; i < nspike; i++) {
        const a = (i / nspike) * 6.283 + 0.4, cy = 0.405 + Math.cos(a) * 0.068, cz = Math.sin(a) * 0.062 * W;
        spike(X(0.2) - Math.cos(a) * 0.006, cy, cz, 0.004, Math.cos(a) * (d.spiked || nation ? 0.034 : 0.02), Math.sin(a) * 0.034 * W, 0.0095, collarM);
      }
      if (lo) return void (api.muzzle = [XM(0.45), 0.48]);
      // ---- national breed and harness
      const back = (i, n, h, m) => T.box(14, X(0.14 - i * (0.34 / (n - 1))), 0.392 + h / 2, 0, 0.075, h, 0.085 * W, m, { rz: 0.0 });
      if (nation === 'skarn') {
        T.rod(14, [X(0.0), 0.41, 0.0], [X(-0.02), 0.62, 0.0], 0.0035, ironD);
        T.box(14, X(-0.04), 0.6, 0.0, 0.006, 0.035, 0.09, C('#ff7a20', 15, 0.8), { rz: 0.15 });
        T.rod(14, [X(0.0), 0.345, 0.085 * W], [X(0.0), 0.345, -0.085 * W], 0.034, C('#c8602a', 15, 0.9), { seg: 9 });        // climbing rope coil over the barrel
        T.rod(14, [X(0.0), 0.345, 0.085 * W], [X(0.0), 0.345, -0.085 * W], 0.025, C('#8a8e94', 15, 0.9), { seg: 9 });
        T.box(14, X(0.3), 0.512, 0, 0.012, 0.01, 0.07, GLc(1.0));
        for (let i = 0; i < 3; i++) back(i, 3, 0.012, C('#3a4450', 4, 0.5));
      } else if (nation === 'caldera') {
        for (let i = 0; i < 4; i++) back(i, 4, 0.028, C('#161416', 4, 0.5));
        for (const s of [-1, 1]) { T.rod(14, [X(-0.12), 0.33, s * 0.074 * W], [X(0.12), 0.335, s * 0.086 * W], 0.007, GLc(1.9)); spike(X(0.26), 0.545, s * 0.045, -0.03, 0.04, s * 0.01, 0.012, C('#161416', 4, 0.5)); }
        T.box(14, X(0.28), 0.56, 0, 0.1, 0.016, 0.02, C('#161416', 4, 0.5));
        for (let i = 0; i < 3; i++) T.blob(14, X(0.16 - i * 0.14), 0.41, 0, 0.018, 0.01, 0.018, GLc(1.8), 1, 0, { seg: 5, rows: 3 });
      } else if (nation === 'norvale') {
        const hz = C('#d8b010', 15, 0.5), blk = C('#14161a', 15, 0.6);
        for (let i = 0; i < 6; i++) T.box(14, X(0.2) + 0.0, 0.414 + 0.0, (i - 2.5) * 0.02, 0.022, 0.03, 0.01, i & 1 ? blk : hz);
        T.box(14, X(0.3), 0.526, 0, 0.034, 0.018, 0.11, C('#101a14', 8, 0.2, 0.2, 0.2)); T.box(14, X(0.318), 0.526, 0, 0.004, 0.008, 0.1, GLc(1.7));   // sensor visor
        for (const s of [-1, 1]) { T.box(14, X(-0.1), 0.34, s * 0.112 * W, 0.08, 0.07, 0.03, C('#cfd4c6', 4, 0.5)); T.box(14, X(-0.1), 0.34, s * 0.129 * W, 0.04, 0.012, 0.004, hz); }
        T.rod(14, [X(-0.18), 0.4, 0.04], [X(-0.2), 0.58, 0.04], 0.003, ironD);
      } else if (nation === 'meridian') {
        for (let i = 0; i < 4; i++) T.box(14, X(0.14 - i * 0.1), 0.404 + i * 0.0, 0, 0.07 - i * 0.01, 0.03 - i * 0.004, 0.006, C('#1c4a52', 4, 0.4), { rz: -0.35 });   // dorsal fins
        T.box(14, X(0.3), 0.524, 0, 0.034, 0.016, 0.1, C('#06161a', 8, 0.1, 0.2, 0.25)); T.box(14, X(0.318), 0.524, 0, 0.004, 0.008, 0.095, GLc(1.8));
        T.rod(14, [X(-0.22), 0.36, 0.0], [X(-0.34), 0.56, 0.0], 0.0035, ironD); T.blob(14, X(-0.34), 0.565, 0, 0.01, 0.01, 0.01, GLc(1.6));
        T.box(14, X(0.0), 0.396, 0, 0.1, 0.012, 0.024 * W, TEAM);
        for (const s of [-1, 1]) T.box(14, X(-0.04), 0.35, s * 0.1 * W, 0.07, 0.03, 0.006, C('#e0e4d8', 15, 0.5));
      } else if (nation === 'varkos') {
        const ox = C('#6a1812', 15, 0.7);
        for (const s of [-1, 1]) { T.box(14, X(0.02), 0.34, s * 0.112 * W, 0.2, 0.1, 0.014, iron); T.box(14, X(0.02), 0.395, s * 0.112 * W, 0.2, 0.012, 0.016, ox); for (const x2 of [-0.05, 0.02, 0.09]) T.blob(14, X(x2), 0.34, s * 0.122 * W, 0.006, 0.006, 0.006, BRASS, 1, 0, { seg: 4, rows: 3 }); }
        T.box(14, X(0.12), 0.405, 0, 0.1, 0.014, 0.1 * W, iron); T.box(14, X(0.18), 0.43, 0, 0.04, 0.012, 0.09 * W, ox);
        for (const z of [-0.026, 0, 0.026]) T.rod(14, [XM(0.31), 0.456, z * W], [XM(0.445), 0.462, z * W * 0.8], 0.005, iron);   // muzzle cage
        T.rod(14, [XM(0.445), 0.47, -0.03 * W], [XM(0.445), 0.47, 0.03 * W], 0.005, iron); T.rod(14, [XM(0.38), 0.452, -0.03 * W], [XM(0.38), 0.452, 0.03 * W], 0.005, iron);
        T.box(14, X(0.3), 0.545, 0, 0.1, 0.01, 0.07, iron);                                                                       // forehead plate
        for (let i = 0; i < 3; i++) spike(X(0.04 - i * 0.12), 0.405, 0, 0, 0.06, 0, 0.014, iron);
      } else if (nation === 'ashkar') {
        const cl = C('#7a3a22', 15, 0.96), clS = C('#bfa26a', 15, 0.96), rust = C('#7a4a2a', 4, 0.7);
        T.loft(14, [[X(0.17), 0.37, 0, 0.098, 0.074 * W], [X(0.2), 0.4, 0, 0.082, 0.066 * W]], cl, 11);
        T.box(14, X(0.04), 0.398, 0.02, 0.1, 0.014, 0.07, rust, { rz: 0.05 }); for (const z of [-0.012, 0.05]) T.blob(14, X(0.01), 0.41, z, 0.006, 0.006, 0.006, ironD, 1, 0, { seg: 4, rows: 3 });
        for (let i = 0; i < 3; i++) T.rod(14, [X(0.19), 0.32 - i * 0.012, (i - 1) * 0.04 * W], [X(0.19) + 0.004, 0.26 - i * 0.02, (i - 1) * 0.045 * W], 0.004, i & 1 ? clS : cl, { r2: 0.0015, seg: 4 });
        spike(X(0.19), 0.31, 0.085 * W, 0, -0.045, 0.004, 0.0035, bone); T.blob(14, X(0.19), 0.255, 0.087 * W, 0.012, 0.016, 0.01, bone, 1, 0, { seg: 5, rows: 3 });
        T.box(14, X(0.3), 0.52, 0.037 * W, 0.04, 0.004, 0.003, C('#8a2a20', 5, 0.5), { rz: 0.5 });                                     // old scar
        for (let i = 0; i < 3; i++) T.rod(14, [X(-0.3), 0.3, 0.0], [X(-0.34 - i * 0.02), 0.27 - i * 0.03, (i - 1) * 0.03], 0.004, clS, { r2: 0.0015, seg: 4 });
      } else if (nation === 'hollowmere') {
        const rub = C('#2a2e18', 5, 0.55), tk = C('#5c6430', 15, 0.55), moss = C('#4a5a1e', 3, 1);
        T.blob(14, XM(0.36), 0.474, 0, 0.044, 0.038, 0.04 * (0.8 + 0.2 * W), rub);                                                  // respirator muzzle
        for (const s of [-1, 1]) { T.rod(14, [XM(0.39), 0.458, s * 0.03], [XM(0.41), 0.43, s * 0.042], 0.016, iron); T.blob(14, XM(0.38), 0.5, s * 0.026, 0.01, 0.01, 0.012, GLc(1.6)); }
        T.rod(14, [XM(0.33), 0.48, 0.0], [X(0.2), 0.45, 0.07], 0.007, rub); T.rod(14, [X(0.2), 0.45, 0.07], [X(0.0), 0.43, 0.06], 0.007, rub);
        T.rod(14, [X(-0.06), 0.4, 0.0], [X(-0.06), 0.52, 0.0], 0.034, tk, { seg: 9 }); T.rod(14, [X(-0.06), 0.45, 0.0], [X(-0.06), 0.47, 0.0], 0.037, GLc(1.0), { seg: 9 });   // reagent drum
        for (let i = 0; i < 5; i++) spike(X(0.16 - i * 0.09), 0.39, 0, 0.0, 0.04 + (i & 1) * 0.015, 0.0, 0.007, rub);
        T.blob(14, X(-0.12), 0.4, 0.04, 0.034, 0.014, 0.03, moss, 1, 0, { seg: 5, rows: 3 });
      } else if (nation === 'tundrak') {
        const furW = C('#d8dde1', 3, 1), furG = C('#7c8288', 3, 1), frost = C('#f2f7fb', 3, 1);
        for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; T.blob(14, X(0.2) - 0.02, 0.4 + Math.cos(a) * 0.075, Math.sin(a) * 0.07 * W, 0.034, 0.028, 0.03, i & 1 ? furW : furG, 1, 0, { seg: 5, rows: 3 }); }
        T.box(14, XM(0.33), 0.478, 0, 0.034, 0.05, 0.075 * (0.8 + 0.2 * W), iron);                                                    // iron half-muzzle
        for (const z of [-0.02, 0, 0.02]) T.box(14, XM(0.352), 0.472, z, 0.004, 0.04, 0.004, ironD);
        for (let i = 0; i < 3; i++) back(i, 3, 0.02, iron);
        T.blob(14, X(0.0), 0.405, 0, 0.07, 0.014, 0.06 * W, frost, 1, 0, { seg: 6, rows: 3 });
        T.rod(14, [X(0.08), 0.35, 0.1 * W], [X(0.08), 0.28, 0.0], 0.005, iron); T.rod(14, [X(0.08), 0.28, 0.0], [X(0.08), 0.35, -0.1 * W], 0.005, iron);   // chain
      }
      api.muzzle = [XM(0.45), 0.48];
    }

    return { CR, soldier, dog };
  }

  MC.Figures = { GLSL, create };
})();
