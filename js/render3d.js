// IRON VERDICT — 3D renderer (three.js, WebGL2). Replaces MC.Renderer when available; the
// Canvas 2D renderer in render.js stays as the fallback. Read-only towards the sim.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  'use strict';
  if (typeof THREE === 'undefined' || typeof document === 'undefined' || !MC.Renderer) return;
  try { if (!document.createElement('canvas').getContext('webgl2')) return; } catch (e) { return; }

  const R2D = MC.Renderer, ART2D = MC.Art;
  const TAU = Math.PI * 2;
  const PITCH = 55 * Math.PI / 180, SINP = Math.sin(PITCH), COSP = Math.cos(PITCH);
  const PX = 56;                       // pixels per tile at zoom 1 (close, so models read)
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  function hash(x, y, s) {
    let h = (x * 374761393 + y * 668265263 + (s || 0) * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const NT = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) NT[i] = hash(i & 255, i >> 8, 7);
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = NT[(xi & 255) | ((yi & 255) << 8)], b = NT[((xi + 1) & 255) | ((yi & 255) << 8)];
    const c = NT[(xi & 255) | (((yi + 1) & 255) << 8)], d = NT[((xi + 1) & 255) | (((yi + 1) & 255) << 8)];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.13 + 17, y * 2.13 + 5) * 0.3 + noise(x * 4.7 + 3, y * 4.7 + 29) * 0.15;
  const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ---------------------------------------------------------------- geometry builder
  // material: [color, roughness, metalness, emissive, teamMask]
  // kind: 0 painted armour, 1 concrete, 2 rock, 3 cloth, 4 bare metal, 5 rubber/skin, 6 wood, 7 brick, 8 emissive/glass
  const mat = (c, r, m, e, t, k) => ({ c: new THREE.Color(c), r: r == null ? 0.7 : r, m: m || 0, e: e || 0, t: t || 0, k: k != null ? k : e > 0.5 ? 8 : m >= 0.7 ? 4 : m >= 0.08 ? 0 : 1 });
  const M = {
    steel: mat('#a9bccd', 0.42, 0.35, 0, 0, 9), steelD: mat('#566e8a', 0.45, 0.4, 0, 0, 9), steelL: mat('#dce7f0', 0.36, 0.3, 0, 0, 9),
    iron: mat('#5a4a30', 0.7, 0.45, 0, 0, 10), ironD: mat('#302822', 0.66, 0.55, 0, 0, 10), ironL: mat('#7a6038', 0.64, 0.45, 0, 0, 10),
    rust: mat('#5e3420', 0.82, 0.35), gun: mat('#232425', 0.42, 0.8), black: mat('#0e0e0f', 0.65, 0.3, 0, 0, 5),
    metal: mat('#80858a', 0.36, 0.9), brass: mat('#94763a', 0.4, 0.85), copper: mat('#8a5434', 0.42, 0.8),
    rubber: mat('#181716', 0.95, 0, 0, 0, 5), glass: mat('#0d1d24', 0.08, 0.6, 0.15, 0, 8),
    conc: mat('#8a867f', 0.93, 0), concD: mat('#56534e', 0.95, 0), concL: mat('#9e998f', 0.92, 0),
    olive: mat('#474d30', 0.8, 0.15), tan: mat('#786844', 0.92, 0, 0, 0, 3), wood: mat('#4c3626', 0.9, 0, 0, 0, 6),
    brick: mat('#6e3f30', 0.95, 0, 0, 0, 7), white: mat('#a8a69c', 0.72, 0.1), red: mat('#6e1a12', 0.6, 0.15),
    yellow: mat('#96761c', 0.65, 0.2), skin: mat('#8e654a', 0.8, 0, 0, 0, 5), boot: mat('#1d1914', 0.85, 0.05, 0, 0, 3), helm: mat('#3d4438', 0.6, 0.3),
    team: mat('#ffffff', 0.6, 0.25, 0.02, 1, 0), teamD: mat('#a0a0a0', 0.65, 0.25, 0, 1, 0), teamG: mat('#ffffff', 0.3, 0, 0.9, 1, 8),
    cyan: mat('#3fd8ff', 0.3, 0, 1.7), roof: mat('#5a5c58', 0.72, 0.3), orange: mat('#ff7a14', 0.4, 0, 1.8), redG: mat('#e0200f', 0.4, 0, 1.9),
    green: mat('#5a9a22', 0.4, 0, 0.65, 0, 8), violet: mat('#9a4ae0', 0.4, 0, 0.9), warm: mat('#ffb85a', 0.5, 0, 1.1),
    ice: mat('#a8d8ee', 0.12, 0.3, 0.55, 0, 8), frost: mat('#8c9aa2', 0.55, 0.45),
    leaf: mat('#26361f', 0.95, 0, 0, 0, 3), leaf2: mat('#37451f', 0.95, 0, 0, 0, 3), leaf3: mat('#474b28', 0.95, 0, 0, 0, 3),
    grass1: mat('#55562e', 0.95, 0, 0, 0, 3), grass2: mat('#6e6338', 0.95, 0, 0, 0, 3),
    bark: mat('#33271d', 0.95, 0, 0, 0, 6), rock: mat('#77726a', 0.94, 0.02, 0, 0, 2), rockD: mat('#57534d', 0.96, 0.02, 0, 0, 2),
    ore: mat('#c0902e', 0.34, 0.85, 0.14), ore2: mat('#80581e', 0.45, 0.8, 0.06), gem: mat('#6e3a68', 0.14, 0.7, 0.22, 0, 8), gem2: mat('#2c626c', 0.14, 0.7, 0.22, 0, 8),
  };
  const ZERO = [0, 0, 0];
  const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  const xf = (x, y, z, rx, ry, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(1, 1, 1));

  class Geo {
    constructor() { this.pos = []; this.nor = []; this.col = []; this.aux = []; this.anim = []; this.kind = []; this.uv = []; }
    vert(p, n, m, anim) {
      this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z);
      this.col.push(m.c.r, m.c.g, m.c.b); this.aux.push(m.r, m.m, m.e, m.t);
      this.anim.push(anim[0], anim[1], anim[2]); this.kind.push(m.k);
    }
    // append a three.js geometry transformed by matrix
    add(g, matrix, m, anim) {
      const src = g.index ? g.toNonIndexed() : g;
      const p = src.attributes.position, n = src.attributes.normal;
      _nm.getNormalMatrix(matrix);
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
        _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize();
        this.vert(_v, _n, m, anim || ZERO);
      }
    }
    // flat polygon of a convex solid centred on c (winding fixed automatically)
    face(pts, c, matrix, m, anim) {
      const P = pts.map((q) => new THREE.Vector3(q[0], q[1], q[2]).applyMatrix4(matrix));
      const C = new THREE.Vector3(c[0], c[1], c[2]).applyMatrix4(matrix);
      const n = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0]));
      for (let i = 3; i < P.length && n.lengthSq() < 1e-12; i++) n.subVectors(P[2], P[0]).cross(new THREE.Vector3().subVectors(P[i], P[0]));
      n.normalize();
      const mid = new THREE.Vector3(); for (const p of P) mid.add(p); mid.divideScalar(P.length).sub(C);
      if (n.dot(mid) < 0) { P.reverse(); n.negate(); }
      for (let i = 1; i < P.length - 1; i++) for (const p of [P[0], P[i], P[i + 1]]) this.vert(p, n, m, anim || ZERO);
    }
    build() {
      const g = new THREE.BufferGeometry();
      const A = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
      g.setAttribute('position', A(this.pos, 3)); g.setAttribute('normal', A(this.nor, 3));
      if (this.uv.length) { g.setAttribute('color', A(this.col, 3)); g.setAttribute('uv', A(this.uv, 2)); }
      else { g.setAttribute('aCol', A(this.col, 3)); g.setAttribute('aAux', A(this.aux, 4)); g.setAttribute('aAnim', A(this.anim, 3)); g.setAttribute('aKind', A(this.kind, 1)); }
      g.computeBoundingBox();
      return g;
    }
    get empty() { return !this.pos.length; }
  }

  const cylCache = new Map();
  // perf: cones (one radius ~0) carry a degenerate cap and half-collapsed side triangles; drop them
  const dropDegenerate = (g) => {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, keep = [];
    for (let i = 0; i < P.count; i += 3) {
      const ax = P.getX(i + 1) - P.getX(i), ay = P.getY(i + 1) - P.getY(i), az = P.getZ(i + 1) - P.getZ(i), bx = P.getX(i + 2) - P.getX(i), by = P.getY(i + 2) - P.getY(i), bz = P.getZ(i + 2) - P.getZ(i);
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, ex = P.getX(i + 2) - P.getX(i + 1), ey = P.getY(i + 2) - P.getY(i + 1), ez = P.getZ(i + 2) - P.getZ(i + 1);
      if (cx * cx + cy * cy + cz * cz > 1e-12 && Math.min(ax * ax + ay * ay + az * az, bx * bx + by * by + bz * bz, ex * ex + ey * ey + ez * ez) > 1.6e-5) keep.push(i);
    }
    const mk = (a, n) => { const o = new Float32Array(keep.length * 3 * n); keep.forEach((i, j) => { for (let v = 0; v < 3; v++) for (let c = 0; c < n; c++) o[(j * 3 + v) * n + c] = a.array[(i + v) * n + c]; }); return new THREE.BufferAttribute(o, n); };
    if (!keep.length) return g;
    const r = new THREE.BufferGeometry(); r.setAttribute('position', mk(P, 3)); if (N) r.setAttribute('normal', mk(N, 3)); if (U) r.setAttribute('uv', mk(U, 2));
    return r;
  };
  const cylGeo = (rt, rb, h, seg, open) => {
    const k = rt + ',' + rb + ',' + h + ',' + seg + (open ? 'o' : '');
    let g = cylCache.get(k);
    if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!open).toNonIndexed(); if (rt < 0.01 || rb < 0.01) g = dropDegenerate(g); if (seg <= 8) g.computeVertexNormals(); cylCache.set(k, g); }
    return g;
  };

  // Shape helpers bound to one Geo. Model faces +x, y is up, units are tiles.
  function shapes(G) {
    const S = { G };
    // chamfered box, y = bottom
    S.box = (x, y, z, sx, sy, sz, m, o) => {
      o = o || {};
      if (S.lean && Math.max(sx, sy, sz) < 0.03) return S; // perf: sub-3cm studs on buildings are invisible at RTS range
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const b = o.b != null ? o.b : Math.min(sx, sy, sz) < (S.lean ? 0.1 : 0.08) ? 0 : Math.min(0.035, Math.min(sx, sy, sz) * 0.22); // perf: no bevel on slivers
      const T = xf(x, y + hy, z, o.rx, o.ry, o.rz), an = o.anim, C = [0, 0, 0];
      const X = (i, j, k) => [i * hx, j * (hy - b), k * (hz - b)], Y = (i, j, k) => [i * (hx - b), j * hy, k * (hz - b)], Z = (i, j, k) => [i * (hx - b), j * (hy - b), k * hz];
      for (const s of [-1, 1]) {
        G.face([X(s, -1, -1), X(s, -1, 1), X(s, 1, 1), X(s, 1, -1)], C, T, m, an);
        G.face([Y(-1, s, -1), Y(-1, s, 1), Y(1, s, 1), Y(1, s, -1)], C, T, m, an);
        G.face([Z(-1, -1, s), Z(-1, 1, s), Z(1, 1, s), Z(1, -1, s)], C, T, m, an);
      }
      if (b <= 0) return S;
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        G.face([X(i, j, -1), X(i, j, 1), Y(i, j, 1), Y(i, j, -1)], C, T, m, an);
        G.face([Y(-1, i, j), Y(1, i, j), Z(1, i, j), Z(-1, i, j)], C, T, m, an);
        G.face([X(i, -1, j), X(i, 1, j), Z(i, 1, j), Z(i, -1, j)], C, T, m, an);
        for (const k of [-1, 1]) G.face([X(i, j, k), Y(i, j, k), Z(i, j, k)], C, T, m, an);
      }
      return S;
    };
    // convex prism/frustum from an xz outline; top outline scaled by (tx,tz) and shifted dx
    S.prism = (pts, y, h, m, o) => {
      o = o || {};
      let cx = 0, cz = 0; for (const p of pts) { cx += p[0] / pts.length; cz += p[1] / pts.length; }
      const tx = o.tx == null ? 1 : o.tx, tz = o.tz == null ? tx : o.tz;
      const lo = pts.map((p) => [p[0], y, p[1]]);
      const hi = pts.map((p) => [cx + (p[0] - cx) * tx + (o.dx || 0), y + h, cz + (p[1] - cz) * tz + (o.dz || 0)]);
      const C = [cx, y + h / 2, cz], I = new THREE.Matrix4();
      G.face(lo, C, I, m, o.anim); G.face(hi, C, I, m, o.anim);
      for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; G.face([lo[i], lo[j], hi[j], hi[i]], C, I, m, o.anim); }
      return S;
    };
    // cylinder. axis 'y': y is bottom. axis 'x'/'z': (x,y,z) is the centre. r2 = radius at the far end.
    S.cyl = (x, y, z, r, h, m, o) => {
      o = o || {};
      const g = cylGeo(o.r2 == null ? r : o.r2, r, h, Math.min(o.seg || (r < 0.04 ? 6 : r < 0.09 ? 8 : r < 0.2 ? 10 : 12), r < 0.15 ? 10 : 12)); // perf: facets scale with radius
      const a = o.axis || 'y';
      G.add(g, a === 'y' ? xf(x, y + h / 2, z, o.rx, o.ry, o.rz) : a === 'x' ? xf(x, y, z, 0, 0, -Math.PI / 2) : xf(x, y, z, Math.PI / 2, 0, 0), m, o.anim);
      return S;
    };
    S.ball = (x, y, z, r, m, o) => {
      o = o || {};
      if (S.lean && r < 0.014) return S;
      const g = new THREE.SphereGeometry(r, Math.min(o.seg || (r < 0.04 ? 6 : r < 0.1 ? 9 : r < 0.2 ? 12 : 14), 20), Math.min(o.rows || (r < 0.04 ? 4 : r < 0.1 ? 6 : r < 0.2 ? 8 : 10), 12), 0, TAU, 0, o.half ? Math.PI / 2 : Math.PI);
      const mm = xf(x, y, z, o.rx, o.ry, o.rz); mm.scale(_v.set(o.sx || 1, o.sy || 1, o.sz || 1));
      G.add(g, mm, m, o.anim);
      return S;
    };
    S.ico = (x, y, z, r, m, o) => {
      o = o || {};
      const g = new THREE.IcosahedronGeometry(r, o.d || 0); g.computeVertexNormals();
      const mm = xf(x, y, z, o.rx, o.ry, o.rz); mm.scale(_v.set(o.sx || 1, o.sy || 1, o.sz || 1));
      G.add(g, mm, m, o.anim);
      return S;
    };
    S.cone = (x, y, z, r, h, m, o) => S.cyl(x, y, z, r, h, m, Object.assign({ r2: 0.001 }, o));
    // round bar between two points
    S.rod = (a, b, r, m, o) => {
      o = o || {};
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length() || 0.001;
      const mm = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len)), new THREE.Vector3(1, 1, 1));
      G.add(cylGeo(o.r2 == null ? r : o.r2, r, len, o.seg || 6, r < 0.022), mm, m, o.anim); // perf: hairline rods are open-ended
      return S;
    };
    S.torus = (x, y, z, R, r, m, o) => {
      o = o || {};
      const g = new THREE.TorusGeometry(R, r, r < 0.012 ? 3 : Math.min(o.seg || 8, 4), Math.min(o.n || 28, R < 0.1 ? 8 : 22), o.arc || TAU);
      G.add(g, xf(x, y, z, o.rx, o.ry, o.rz), m, o.anim);
      return S;
    };
    return S;
  }

  // A model is a list of parts. body/turret/spin each is one merged geometry.
  function makeModel(build) {
    const parts = [];
    const api = {
      parts,
      part(kind, pivot, extra) {
        const G = new Geo(), p = Object.assign({ kind, G, pivot: pivot || [0, 0, 0] }, extra);
        parts.push(p);
        return shapes(G);
      },
      // raw geometry with uv, drawn with the alpha-cut foliage material
      leaves() {
        let p = parts.find((q) => q.kind === 'leaf');
        if (!p) { p = { kind: 'leaf', G: new Geo(), pivot: [0, 0, 0] }; parts.push(p); }
        return p.G;
      },
      muzzle: [0.5, 0.4],
    };
    api.body = api.part('body');
    build(api);
    let h = 0.3;
    const out = [];
    for (const p of parts) {
      if (p.G.empty) continue;
      const geo = p.G.build();
      h = Math.max(h, geo.boundingBox.max.y + p.pivot[1]);
      out.push({ kind: p.kind, geo, pivot: p.pivot, speed: p.speed || 0, axis: p.axis || 'y' });
    }
    return { parts: out, h, muzzle: api.muzzle };
  }

  let FAC = ''; // faction of the model being built: 'm' Vanguard, 'e' Dominion, '' neutral or prop

  // ---------------------------------------------------------------- infantry and war dogs (figures.js)
  const FIG = MC.Figures.create({ mat, M, Geo, hash });
  const CR = FIG.CR;

  // ---------------------------------------------------------------- vehicle parts
  function track(S, z, len, h, w, x) {
    x = x || 0;
    const q = [[x - len / 2, z - w / 2], [x + len / 2, z - w / 2], [x + len / 2, z + w / 2], [x - len / 2, z + w / 2]];
    S.prism(q, 0, h * 0.5, M.rubber);
    S.prism(q, h * 0.5, h * 0.5, M.rubber, { tx: 0.86, tz: 1 });
    const n = Math.max(3, Math.round(len / (h * 1.05)));
    const out = z > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const wx = x - len / 2 + h * 0.55 + (len - h * 1.1) * i / (n - 1);
      S.cyl(wx, h * 0.45, z + out * w * 0.46, h * 0.36, w * 0.14, M.gun, { axis: 'z', seg: FAC === 'e' ? 8 : 10, anim: [4, wx, h * 0.45] });
      S.box(wx, h * 0.45 - 0.012, z + out * w * 0.54, h * 0.48, 0.024, 0.012, M.metal, { b: 0, anim: [4, wx, h * 0.45] });
    }
    const sp = FAC === 'e' ? 0.12 : 0.085;
    for (let tx = x - len / 2 + h * 0.3; tx < x + len / 2 - h * 0.3 - sp * 0.5; tx += sp) S.box(tx, h - 0.008, z, sp * 0.55, 0.022, w * 1.06, M.ironD, { b: 0, anim: [3, sp, 0] });
  }
  const tracks = (S, len, gap, h, w) => { if (FAC === 'm') return hover(S, len, gap, h, w); track(S, -gap, len, h, w); track(S, gap, len, h, w); };
  function wheels(S, xs, gap, r, w) {
    if (FAC === 'm') return repulsors(S, xs, gap, r);
    for (const x of xs) for (const s of [-1, 1]) {
      const an = [4, x, r];
      S.cyl(x, r, s * gap, r, w, M.rubber, { axis: 'z', seg: 16, anim: an });
      S.cyl(x, r, s * (gap + w * 0.5), r * 0.55, 0.025, M.metal, { axis: 'z', seg: 8, anim: an });
      S.box(x, r - 0.012, s * (gap + w * 0.55), r * 0.9, 0.024, 0.02, M.gun, { b: 0, anim: an });
      S.box(x, r * 2 + 0.01, s * gap, r * 2.2, 0.035, w * 1.2, M.ironD);
    }
  }
  function gun(S, x, y, z, len, r, m) {
    S.cyl(x + len * 0.5, y, z, r, len, m || M.gun, { axis: 'x', seg: 10 });
    S.cyl(x + len * 0.28, y, z, r * 1.4, len * 0.22, M.ironD, { axis: 'x', seg: 10 });
    S.cyl(x + len - r * 1.6, y, z, r * 1.55, r * 3.2, M.gun, { axis: 'x', seg: 8 });
    S.cyl(x + len + 0.001, y, z, r * 0.75, 0.012, M.black, { axis: 'x', seg: 8 });
  }
  const antenna = (S, x, y, z, h) => { S.rod([x, y, z], [x - h * 0.18, y + h, z], 0.006, M.black); S.ball(x - h * 0.18, y + h, z, 0.014, M.redG, { seg: 6, rows: 4 }); };
  const hatch = (S, x, y, z, r) => { S.cyl(x, y, z, r, 0.035, M.gun, { seg: 12 }); S.box(x, y + 0.03, z, r * 1.2, 0.018, 0.025, M.metal); };
  const rivets = (S, x0, x1, y, z, step) => { for (let x = x0; x <= x1 + 1e-6; x += (step || 0.09) * 1.8) S.ball(x, y, z, 0.012, M.brass, { seg: 4, rows: 2 }); };
  const lights = (S, x, y, z) => { for (const s of [-1, 1]) S.box(x, y, s * z, 0.02, 0.035, 0.06, M.warm, { b: 0 }); };
  const pipes = (S, x, y, z, h) => { for (const s of [-1, 1]) { S.cyl(x, y, s * z, 0.032, h, M.ironD, { seg: 8 }); S.cyl(x, y + h, s * z, 0.04, 0.035, M.black, { seg: 8 }); } };
  const stowage = (S, x, y, z, seed) => { for (let i = 0; i < 4; i++) S.box(x + (hash(i, seed) - 0.5) * 0.14, y, z + (i - 1.5) * 0.075, 0.07 + hash(i, seed, 2) * 0.05, 0.05 + hash(i, seed, 3) * 0.04, 0.065, i & 1 ? M.olive : M.tan); };
  const hullShape = (len, wid, x) => { x = x || 0; return [[x + len / 2, 0], [x + len * 0.24, wid / 2], [x - len * 0.42, wid * 0.46], [x - len / 2, wid * 0.24], [x - len / 2, -wid * 0.24], [x - len * 0.42, -wid * 0.46], [x + len * 0.24, -wid / 2]]; };
  function hull(S, len, wid, h, m) {
    S.prism(hullShape(len * 0.9, wid * 0.72, -len * 0.02), -0.06, h * 0.5, M.rust, { tx: 1.1, tz: 1.3 });
    S.prism(hullShape(len, wid), h * 0.5 - 0.06, h * 0.6, m, { tx: 1.02 });
    S.prism(hullShape(len * 0.9, wid * 0.84), h * 1.1 - 0.06, 0.03, M.steelD);
    for (const s of [-1, 1]) {
      S.box(-len * 0.1, h * 0.85 - 0.06, s * wid * 0.488, len * 0.56, 0.035, 0.012, M.team, { b: 0 });
      for (let x = -len * 0.38; x < len * 0.2; x += len * 0.075) S.rod([x, h * 1.1 - 0.04, s * wid * 0.41], [x, h * 1.1 + 0.07, s * wid * 0.41], 0.006, M.metal);
      S.rod([-len * 0.38, h * 1.1 + 0.07, s * wid * 0.41], [len * 0.18, h * 1.1 + 0.07, s * wid * 0.41], 0.005, M.metal);
    }
  }
  const wing = (S, pts, y, h, m) => S.prism(pts, y, h, m, { tx: 0.97 });

  // ---------------------------------------------------------------- vehicles, ships, aircraft
  const UNIT = {
    m_tank(a) {
      const S = a.body; tracks(S, 0.94, 0.26, 0.17, 0.17);
      S.prism([[-0.44, -0.24], [0.26, -0.24], [0.52, -0.12], [0.52, 0.12], [0.26, 0.24], [-0.44, 0.24]], 0.12, 0.13, M.steel, { tx: 0.9 });
      for (const s of [-1, 1]) { S.box(-0.03, 0.18, s * 0.31, 0.84, 0.055, 0.1, M.steelD); S.box(-0.06, 0.2, s * 0.366, 0.5, 0.04, 0.012, M.team, { b: 0 }); for (let i = 0; i < 4; i++) S.box(-0.3 + i * 0.18, 0.12, s * 0.362, 0.16, 0.09, 0.02, M.steelD); }
      for (let i = 0; i < 4; i++) S.box(-0.38 + i * 0.045, 0.25, 0, 0.022, 0.016, 0.3, M.black, { b: 0 });
      lights(S, 0.5, 0.19, 0.11);
      const T = a.part('turret', [-0.04, 0.25, 0]);
      T.prism([[-0.27, -0.19], [0.08, -0.2], [0.27, -0.07], [0.27, 0.07], [0.08, 0.2], [-0.27, 0.19]], 0, 0.14, M.steelL, { tx: 0.78, tz: 0.8 });
      T.box(-0.2, 0.13, 0, 0.12, 0.035, 0.28, M.team); T.box(0.27, 0.04, 0, 0.08, 0.08, 0.14, M.steelD);
      gun(T, 0.27, 0.08, 0, 0.45, 0.028); hatch(T, -0.04, 0.13, 0.08, 0.06); T.box(0.06, 0.14, -0.09, 0.08, 0.05, 0.06, M.gun); T.box(0.101, 0.155, -0.09, 0.008, 0.025, 0.035, M.cyan, { b: 0 });
      antenna(T, -0.22, 0.12, -0.13, 0.34);
      a.muzzle = [0.7, 0.33];
    },
    e_tank(a) {
      const S = a.body; tracks(S, 1.02, 0.29, 0.19, 0.2);
      S.prism([[-0.47, -0.21], [0.4, -0.21], [0.5, -0.1], [0.5, 0.1], [0.4, 0.21], [-0.47, 0.21]], 0.12, 0.16, M.iron, { tx: 0.92 });
      for (const s of [-1, 1]) { S.box(-0.01, 0.2, s * 0.35, 0.98, 0.06, 0.12, M.ironD); rivets(S, -0.42, 0.4, 0.265, s * 0.39); S.box(0.1, 0.262, s * 0.33, 0.24, 0.05, 0.09, M.rust); }
      S.box(-0.38, 0.27, 0, 0.18, 0.08, 0.32, M.rust); pipes(S, -0.46, 0.24, 0.12, 0.15); lights(S, 0.49, 0.22, 0.09); stowage(S, -0.3, 0.35, 0, 3);
      const T = a.part('turret', [0.02, 0.28, 0]);
      T.cyl(0, 0, 0, 0.27, 0.07, M.ironD, { seg: 14 }); T.ball(-0.02, 0.06, 0, 0.25, M.ironL, { half: true, sy: 0.52, seg: 14 }); T.torus(0, 0.065, 0, 0.255, 0.018, M.rust, { rx: Math.PI / 2 }); T.cyl(-0.07, 0.15, -0.08, 0.085, 0.06, M.iron, { seg: 8 });
      T.box(-0.16, 0.162, 0, 0.09, 0.02, 0.38, M.team); T.box(0.27, 0.035, 0, 0.11, 0.11, 0.22, M.ironD);
      gun(T, 0.3, 0.09, 0, 0.48, 0.046, M.ironD); hatch(T, -0.06, 0.165, -0.08, 0.08); gun(T, -0.02, 0.23, 0.11, 0.22, 0.012);
      rivets(T, -0.22, 0.12, 0.17, 0.17); rivets(T, -0.22, 0.12, 0.17, -0.17); antenna(T, -0.24, 0.15, 0.15, 0.3);
      a.muzzle = [0.82, 0.37];
    },
    e_apoc(a) {
      const S = a.body;
      for (const s of [-1, 1]) { track(S, s * 0.42, 0.52, 0.22, 0.21, 0.36); track(S, s * 0.42, 0.52, 0.22, 0.21, -0.36); S.box(0, 0.23, s * 0.42, 1.3, 0.09, 0.25, M.ironD, { b: 0.04 }); rivets(S, -0.55, 0.55, 0.325, s * 0.5); S.box(0, 0.25, s * 0.548, 0.6, 0.05, 0.012, M.team, { b: 0 }); }
      S.prism([[-0.6, -0.3], [0.45, -0.3], [0.68, -0.14], [0.68, 0.14], [0.45, 0.3], [-0.6, 0.3]], 0.16, 0.2, M.iron, { tx: 0.92 });
      S.prism([[0.4, -0.28], [0.72, -0.12], [0.72, 0.12], [0.4, 0.28]], 0.1, 0.16, M.rust, { tx: 0.85 });
      S.box(-0.52, 0.35, 0, 0.2, 0.12, 0.44, M.ironD); pipes(S, -0.63, 0.3, 0.17, 0.26); stowage(S, -0.34, 0.46, 0, 9); lights(S, 0.71, 0.21, 0.1);
      const T = a.part('turret', [-0.02, 0.36, 0]);
      T.cyl(0, 0, 0, 0.36, 0.1, M.ironD, { seg: 16 }); T.ball(-0.03, 0.09, 0, 0.34, M.ironL, { half: true, sy: 0.55, seg: 16 }); T.torus(0, 0.095, 0, 0.345, 0.024, M.rust, { rx: Math.PI / 2 });
      T.box(-0.2, 0.232, 0, 0.12, 0.022, 0.46, M.team); T.box(0.34, 0.06, 0, 0.12, 0.13, 0.36, M.ironD);
      for (const s of [-1, 1]) { gun(T, 0.36, 0.125, s * 0.105, 0.56, 0.048, M.ironD); T.box(-0.14, 0.1, s * 0.34, 0.3, 0.17, 0.14, M.ironD); for (let i = 0; i < 3; i++) T.cyl(0.015, 0.19, s * (0.3 + i * 0.038), 0.017, 0.012, M.red, { axis: 'x' }); }
      hatch(T, -0.08, 0.235, 0.1, 0.09); hatch(T, -0.08, 0.235, -0.11, 0.065); antenna(T, -0.34, 0.2, -0.2, 0.42); antenna(T, -0.34, 0.2, 0.2, 0.3);
      a.muzzle = [0.98, 0.49];
    },
    m_ifv(a) {
      const S = a.body; wheels(S, [-0.27, 0.27], 0.27, 0.13, 0.11);
      S.prism([[-0.44, -0.2], [0.2, -0.22], [0.48, -0.12], [0.48, 0.12], [0.2, 0.22], [-0.44, 0.2]], 0.13, 0.17, M.steel, { tx: 0.82 });
      S.box(0.2, 0.28, 0, 0.16, 0.05, 0.28, M.glass, { rz: -0.42 });
      for (const s of [-1, 1]) S.box(-0.06, 0.21, s * 0.213, 0.55, 0.06, 0.014, M.team, { b: 0 });
      S.box(-0.42, 0.29, 0, 0.1, 0.07, 0.3, M.steelD); lights(S, 0.47, 0.2, 0.1);
      const T = a.part('turret', [-0.1, 0.3, 0]);
      T.cyl(0, 0, 0, 0.13, 0.05, M.gun); T.box(-0.01, 0.04, 0, 0.22, 0.11, 0.24, M.steelL); T.box(-0.1, 0.145, 0, 0.04, 0.02, 0.25, M.team);
      for (const s of [-1, 1]) gun(T, 0.09, 0.095, s * 0.055, 0.28, 0.018, M.metal);
      T.box(0.02, 0.15, 0.08, 0.07, 0.05, 0.06, M.gun); T.box(0.06, 0.165, 0.08, 0.008, 0.025, 0.035, M.cyan, { b: 0 }); antenna(T, -0.1, 0.14, -0.09, 0.26);
      a.muzzle = [0.3, 0.4];
    },
    m_mortar(a) {
      const S = a.body; tracks(S, 0.9, 0.26, 0.16, 0.16);
      S.box(0, 0.12, 0, 0.86, 0.14, 0.4, M.steel);
      S.prism([[0.16, -0.19], [0.4, -0.19], [0.46, -0.1], [0.46, 0.1], [0.4, 0.19], [0.16, 0.19]], 0.26, 0.15, M.steelL, { tx: 0.75 });
      S.box(0.41, 0.31, 0, 0.03, 0.05, 0.22, M.glass); S.box(-0.2, 0.26, 0, 0.42, 0.07, 0.42, M.steelD);
      for (const s of [-1, 1]) {
        S.rod([-0.34, 0.33, s * 0.1], [0.02, 0.72, s * 0.1], 0.062, M.metal, { seg: 12 });
        S.rod([-0.2, 0.48, s * 0.1], [-0.14, 0.545, s * 0.1], 0.078, M.team, { seg: 12 });
        S.rod([0.0, 0.7, s * 0.1], [0.04, 0.743, s * 0.1], 0.075, M.gun, { seg: 12 });
        S.rod([-0.08, 0.32, s * 0.18], [-0.1, 0.55, s * 0.13], 0.02, M.gun);
        for (let i = 0; i < 3; i++) S.cyl(-0.38 + i * 0.07, 0.33, s * 0.18, 0.022, 0.09, M.brass);
      }
      lights(S, 0.45, 0.2, 0.12); antenna(S, 0.18, 0.4, -0.15, 0.3);
      a.muzzle = [0.05, 0.75];
    },
    m_mirage(a) {
      const S = a.body; tracks(S, 0.88, 0.26, 0.14, 0.16);
      S.prism([[-0.48, -0.16], [-0.25, -0.33], [0.22, -0.33], [0.55, -0.07], [0.55, 0.07], [0.22, 0.33], [-0.25, 0.33], [-0.48, 0.16]], 0.11, 0.12, M.steelD, { tx: 0.85 });
      S.prism([[-0.34, -0.2], [0.1, -0.22], [0.38, 0], [0.1, 0.22], [-0.34, 0.2]], 0.23, 0.09, M.steel, { tx: 0.72 });
      for (const s of [-1, 1]) S.box(-0.1, 0.19, s * 0.29, 0.42, 0.04, 0.02, M.team, { b: 0 });
      S.box(-0.24, 0.3, 0, 0.16, 0.06, 0.2, M.gun); S.box(-0.05, 0.32, 0, 0.2, 0.012, 0.03, M.violet, { b: 0 });
      S.box(0.28, 0.27, 0, 0.3, 0.08, 0.09, M.gun); for (let i = 0; i < 3; i++) S.torus(0.44 + i * 0.07, 0.31, 0, 0.038, 0.012, i === 2 ? M.violet : M.steelL, { ry: Math.PI / 2 });
      gun(S, 0.4, 0.31, 0, 0.26, 0.02);
      a.muzzle = [0.68, 0.31];
    },
    m_prismtank(a) {
      const S = a.body; tracks(S, 0.88, 0.26, 0.15, 0.16);
      S.prism([[-0.45, -0.24], [0.26, -0.24], [0.48, -0.1], [0.48, 0.1], [0.26, 0.24], [-0.45, 0.24]], 0.11, 0.14, M.steel, { tx: 0.88 });
      for (const s of [-1, 1]) { S.box(-0.24, 0.25, s * 0.16, 0.3, 0.08, 0.1, M.steelD); S.box(-0.24, 0.33, s * 0.16, 0.22, 0.015, 0.05, M.cyan, { b: 0 }); S.box(0, 0.18, s * 0.245, 0.5, 0.05, 0.012, M.team, { b: 0 }); }
      lights(S, 0.47, 0.19, 0.09);
      const T = a.part('turret', [-0.04, 0.25, 0]);
      T.cyl(0, 0, 0, 0.19, 0.09, M.steelL, { seg: 8 }); T.cyl(0, 0.09, 0, 0.13, 0.05, M.team, { seg: 8 });
      for (const s of [-1, 1]) T.rod([-0.04, 0.1, s * 0.13], [0.14, 0.33, s * 0.08], 0.028, M.steelD);
      T.ico(0.15, 0.34, 0, 0.11, M.cyan, { sy: 1.15 }); T.torus(0.15, 0.34, 0, 0.13, 0.018, M.steelL, { ry: Math.PI / 2 });
      a.muzzle = [0.28, 0.59];
    },
    m_harvester(a) {
      const S = a.body; tracks(S, 1.02, 0.31, 0.2, 0.18);
      S.box(-0.14, 0.14, 0, 0.68, 0.11, 0.5, M.steelD);
      for (const s of [-1, 1]) { S.box(-0.16, 0.24, s * 0.26, 0.62, 0.22, 0.045, M.steel); S.box(-0.16, 0.44, s * 0.265, 0.66, 0.04, 0.06, M.team); for (let i = 0; i < 4; i++) S.box(-0.4 + i * 0.16, 0.26, s * 0.287, 0.03, 0.18, 0.012, M.steelD, { b: 0 }); }
      for (const x of [-0.46, 0.14]) S.box(x, 0.24, 0, 0.045, 0.2, 0.5, M.steel);
      for (let i = 0; i < 12; i++) S.ico(-0.38 + hash(i, 4) * 0.46, 0.3 + hash(i, 5) * 0.08, (hash(i, 6) - 0.5) * 0.36, 0.075, i & 1 ? M.ore : M.ore2, { rx: i, ry: i * 2 });
      S.prism([[0.2, -0.22], [0.42, -0.2], [0.5, -0.1], [0.5, 0.1], [0.42, 0.2], [0.2, 0.22]], 0.2, 0.3, M.steelL, { tx: 0.75 });
      S.box(0.445, 0.36, 0, 0.03, 0.09, 0.26, M.glass, { rz: 0.28 }); S.box(0.3, 0.5, 0, 0.1, 0.035, 0.14, M.orange);
      S.cyl(0.62, 0.11, 0, 0.11, 0.66, M.gun, { axis: 'z', anim: [4, 0.62, 0.11] });
      for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const an = j * TAU / 5 + i * 0.5; S.box(0.62 + Math.cos(an) * 0.11, 0.095 + Math.sin(an) * 0.11, -0.28 + i * 0.07, 0.035, 0.035, 0.028, M.metal, { b: 0, anim: [4, 0.62, 0.11] }); }
      for (const s of [-1, 1]) S.rod([0.45, 0.22, s * 0.34], [0.62, 0.11, s * 0.34], 0.03, M.steelD);
    },
    e_harvester(a) {
      const S = a.body; wheels(S, [-0.4, -0.06, 0.4], 0.31, 0.15, 0.13);
      S.box(-0.12, 0.17, 0, 0.82, 0.1, 0.48, M.ironD);
      for (const s of [-1, 1]) { S.box(-0.17, 0.27, s * 0.27, 0.68, 0.27, 0.06, M.rust); rivets(S, -0.46, 0.12, 0.52, s * 0.305); for (let i = 0; i < 3; i++) S.box(-0.42 + i * 0.25, 0.27, s * 0.305, 0.05, 0.27, 0.015, M.ironD, { b: 0 }); }
      for (const x of [-0.51, 0.17]) S.box(x, 0.27, 0, 0.055, 0.25, 0.52, M.rust);
      for (let i = 0; i < 12; i++) S.ico(-0.4 + hash(i, 7) * 0.48, 0.36 + hash(i, 8) * 0.1, (hash(i, 9) - 0.5) * 0.36, 0.08, i & 1 ? M.ore : M.ore2, { rx: i, ry: i * 2 });
      S.box(0.38, 0.24, 0, 0.32, 0.3, 0.44, M.iron, { b: 0.06 }); S.box(0.545, 0.38, 0, 0.02, 0.09, 0.32, M.glass); S.box(0.38, 0.54, 0, 0.28, 0.035, 0.46, M.team);
      S.box(0.58, 0.14, 0, 0.07, 0.14, 0.56, M.ironD); for (let i = -3; i <= 3; i++) S.cone(0.66, 0.2, i * 0.08, 0.025, 0.1, M.metal, { rz: -Math.PI / 2 });
      pipes(S, 0.2, 0.4, 0.2, 0.3); lights(S, 0.62, 0.22, 0.19);
      const T = a.part('turret', [0.34, 0.57, 0]); T.cyl(0, 0, 0, 0.1, 0.07, M.ironD); T.box(0, 0.05, 0, 0.14, 0.08, 0.13, M.iron); gun(T, 0.06, 0.09, 0, 0.26, 0.018);
      a.muzzle = [0.34, 0.66];
    },
    m_mcv(a) {
      const S = a.body; wheels(S, [-0.52, -0.2, 0.2, 0.52], 0.37, 0.16, 0.16);
      S.box(0, 0.19, 0, 1.45, 0.17, 0.6, M.steelD);
      S.box(-0.27, 0.36, 0, 0.82, 0.3, 0.66, M.steel, { b: 0.07 }); S.box(-0.4, 0.66, 0, 0.45, 0.18, 0.52, M.steelL);
      for (let i = 0; i < 4; i++) S.box(-0.58 + i * 0.12, 0.84, 0, 0.06, 0.03, 0.46, M.steelD);
      for (const s of [-1, 1]) { S.box(-0.27, 0.48, s * 0.336, 0.7, 0.07, 0.014, M.team, { b: 0 }); S.rod([-0.1, 0.66, s * 0.27], [0.18, 0.95, s * 0.14], 0.035, M.yellow); }
      S.prism([[0.3, -0.33], [0.62, -0.31], [0.76, -0.2], [0.76, 0.2], [0.62, 0.31], [0.3, 0.33]], 0.34, 0.36, M.steelL, { tx: 0.78 });
      S.box(0.67, 0.55, 0, 0.04, 0.1, 0.42, M.glass, { rz: 0.3 }); S.box(0.48, 0.7, 0, 0.16, 0.03, 0.5, M.team);
      lights(S, 0.76, 0.4, 0.17); antenna(S, -0.1, 0.84, -0.22, 0.5);
      const D = a.part('spin', [-0.02, 0.9, 0.18], { speed: 1.6 }); D.cyl(0, -0.1, 0, 0.02, 0.1, M.gun); D.ball(0, 0.05, 0, 0.14, M.steelL, { half: true, rz: 1.9, sy: 0.4 }); D.rod([0, 0.04, 0], [0.11, 0.08, 0], 0.008, M.black);
    },
    e_mcv(a) {
      const S = a.body; tracks(S, 1.55, 0.42, 0.26, 0.27);
      S.box(0, 0.17, 0, 1.5, 0.2, 0.62, M.ironD);
      S.box(-0.3, 0.37, 0, 0.8, 0.34, 0.76, M.iron, { b: 0.06 }); S.box(-0.4, 0.71, 0, 0.5, 0.22, 0.56, M.rust);
      for (const s of [-1, 1]) { rivets(S, -0.64, 0.06, 0.66, s * 0.385); S.box(-0.3, 0.46, s * 0.39, 0.66, 0.08, 0.014, M.team, { b: 0 }); }
      pipes(S, -0.62, 0.9, 0.18, 0.32);
      S.rod([-0.15, 0.93, 0], [0.34, 1.14, 0], 0.045, M.yellow); S.rod([0.34, 1.14, 0], [0.34, 0.82, 0], 0.008, M.black);
      S.prism([[0.26, -0.37], [0.64, -0.35], [0.8, -0.2], [0.8, 0.2], [0.64, 0.35], [0.26, 0.37]], 0.37, 0.38, M.iron, { tx: 0.8 });
      S.box(0.715, 0.59, 0, 0.03, 0.07, 0.42, M.warm, { rz: 0.25, b: 0 }); S.box(0.46, 0.75, 0, 0.24, 0.035, 0.56, M.team);
      stowage(S, 0.02, 0.72, 0.1, 4); lights(S, 0.8, 0.44, 0.17);
    },
    e_flaktrak(a) {
      const S = a.body; track(S, -0.26, 0.56, 0.17, 0.15, -0.18); track(S, 0.26, 0.56, 0.17, 0.15, -0.18); wheels(S, [0.34], 0.27, 0.12, 0.11);
      S.box(-0.14, 0.13, 0, 0.62, 0.17, 0.44, M.iron, { b: 0.05 });
      S.prism([[0.14, -0.2], [0.4, -0.2], [0.5, -0.11], [0.5, 0.11], [0.4, 0.2], [0.14, 0.2]], 0.17, 0.24, M.iron, { tx: 0.76 });
      S.box(0.41, 0.3, 0, 0.03, 0.06, 0.24, M.glass, { rz: 0.3 });
      for (const s of [-1, 1]) { S.box(-0.16, 0.3, s * 0.21, 0.56, 0.09, 0.035, M.ironD); S.box(-0.16, 0.22, s * 0.224, 0.4, 0.05, 0.01, M.team, { b: 0 }); }
      lights(S, 0.49, 0.22, 0.09); pipes(S, 0.12, 0.3, 0.2, 0.18);
      const T = a.part('turret', [-0.2, 0.31, 0]);
      T.cyl(0, 0, 0, 0.13, 0.08, M.ironD); T.box(-0.04, 0.08, 0, 0.18, 0.13, 0.22, M.ironL); T.box(-0.12, 0.2, 0, 0.04, 0.025, 0.23, M.team);
      for (const s of [-1, 1]) { T.rod([0.02, 0.14, s * 0.07], [0.34, 0.33, s * 0.07], 0.024, M.gun); T.rod([0.3, 0.306, s * 0.07], [0.37, 0.348, s * 0.07], 0.038, M.ironD); }
      a.muzzle = [0.36, 0.66];
    },
    e_drone(a) {
      const S = a.body;
      for (const s of [-1, 1]) [-0.12, 0, 0.12].forEach((x, i) => {
        const an = [(i + (s > 0 ? 1 : 0)) & 1 ? 1 : 2, x * 1.4, 0.14];
        S.rod([x * 0.5, 0.16, s * 0.06], [x * 1.4, 0.26, s * 0.2], 0.022, M.black, { anim: an });
        S.rod([x * 1.4, 0.26, s * 0.2], [x * 1.8, 0, s * 0.3], 0.016, M.metal, { anim: an });
      });
      S.ball(-0.08, 0.18, 0, 0.14, M.ironD, { sy: 0.75 }); S.ball(0.09, 0.17, 0, 0.09, M.iron); S.ball(-0.1, 0.28, 0, 0.045, M.team);
      S.ball(0.18, 0.19, 0, 0.032, M.redG);
      for (const s of [-1, 1]) { S.rod([0.14, 0.14, s * 0.07], [0.3, 0.12, s * 0.1], 0.022, M.gun); S.cone(0.34, 0.1, s * 0.06, 0.02, 0.12, M.metal, { rz: -Math.PI / 2, ry: s * 0.6 }); }
    },
    e_v3(a) {
      const S = a.body; wheels(S, [-0.4, -0.08, 0.38], 0.25, 0.13, 0.12);
      S.box(-0.03, 0.16, 0, 1.04, 0.11, 0.4, M.ironD);
      S.box(0.4, 0.27, 0, 0.26, 0.25, 0.42, M.iron, { b: 0.07 }); S.box(0.535, 0.38, 0, 0.02, 0.07, 0.3, M.glass); S.box(0.36, 0.52, 0, 0.14, 0.025, 0.36, M.team);
      for (const s of [-1, 1]) { S.rod([-0.45, 0.28, s * 0.13], [0.16, 0.55, s * 0.13], 0.025, M.gun); S.rod([-0.14, 0.27, s * 0.14], [-0.1, 0.42, s * 0.13], 0.02, M.metal); }
      S.rod([-0.5, 0.39, 0], [0.18, 0.69, 0], 0.095, M.white, { seg: 12 });
      S.rod([-0.2, 0.522, 0], [-0.1, 0.567, 0], 0.099, M.team, { seg: 12 });
      S.rod([0.18, 0.69, 0], [0.31, 0.747, 0], 0.096, M.red, { r2: 0.045, seg: 12 }); S.rod([0.31, 0.747, 0], [0.42, 0.796, 0], 0.045, M.red, { r2: 0.002, seg: 12 });
      for (const s of [-1, 1]) S.box(-0.46, 0.37, s * 0.12, 0.13, 0.015, 0.1, M.ironD, { rz: 0.42 });
      S.box(-0.46, 0.45, 0, 0.13, 0.11, 0.015, M.ironD, { rz: 0.42 }); lights(S, 0.53, 0.3, 0.16);
      a.muzzle = [0.2, 0.75];
    },
    e_teslatank(a) {
      const S = a.body; tracks(S, 0.96, 0.28, 0.18, 0.18);
      S.box(0, 0.12, 0, 0.92, 0.16, 0.42, M.iron, { b: 0.06 });
      for (const s of [-1, 1]) { S.box(-0.03, 0.2, s * 0.3, 0.9, 0.06, 0.16, M.ironD); S.box(-0.05, 0.26, s * 0.3, 0.55, 0.06, 0.09, M.rust); rivets(S, -0.3, 0.18, 0.325, s * 0.3); for (let i = 0; i < 3; i++) S.torus(0.3, 0.3, s * 0.28, 0.05 - i * 0.006, 0.012, M.copper, { ry: Math.PI / 2 }); }
      S.box(0.36, 0.27, 0, 0.16, 0.07, 0.26, M.ironD); lights(S, 0.47, 0.2, 0.1); pipes(S, -0.4, 0.28, 0.14, 0.14);
      const T = a.part('turret', [-0.08, 0.28, 0]);
      T.cyl(0, 0, 0, 0.21, 0.09, M.ironD, { seg: 10 }); T.cyl(0, 0.09, 0, 0.16, 0.03, M.team, { seg: 10 });
      T.cyl(0, 0.12, 0, 0.055, 0.34, M.concL);
      for (let i = 0; i < 4; i++) T.torus(0, 0.17 + i * 0.075, 0, 0.13 - i * 0.016, 0.026, M.copper, { rx: Math.PI / 2 });
      T.ball(0, 0.53, 0, 0.1, M.metal); T.torus(0, 0.53, 0, 0.105, 0.012, M.cyan, { rx: Math.PI / 2 });
      for (const s of [-1, 1]) { T.rod([-0.05, 0.08, s * 0.16], [0.2, 0.34, s * 0.12], 0.018, M.metal); T.ball(0.2, 0.34, s * 0.12, 0.028, M.cyan); }
      a.muzzle = [0.05, 0.81];
    },
  };

  // ---------------------------------------------------------------- aircraft, warships and landing craft
  // Vanguard: low-observable faceted composites, cyan drive light, red sensor slits. Dominion: slab armour, rivets, spikes, furnace light.
  const VG = { h: mat('#667a90', 0.4, 0.42, 0, 0, 9), m: mat('#3e4d63', 0.46, 0.42, 0, 0, 9), l: mat('#1b222c', 0.5, 0.5, 0, 0, 9), anti: mat('#3d1511', 0.85, 0.2, 0, 0, 5) };
  const DM = { h: mat('#6a604e', 0.62, 0.45, 0, 0, 10), m: mat('#443d34', 0.66, 0.5, 0, 0, 10), l: mat('#201c19', 0.7, 0.55, 0, 0, 10), anti: mat('#34170f', 0.88, 0.3, 0, 0, 5) };
  const hsV = (Lh, Wh) => [[1, 0], [0.69, -0.26], [0.11, -0.5], [-0.56, -0.5], [-0.93, -0.4], [-0.98, -0.2], [-0.98, 0.2], [-0.93, 0.4], [-0.56, 0.5], [0.11, 0.5], [0.69, 0.26]].map((p) => [p[0] * Lh, p[1] * Wh * 2]);
  const hsE = (Lh, Wh) => [[1, 0], [0.86, -0.55], [0.5, -1], [-0.84, -1], [-1, -0.8], [-1, 0.8], [-0.84, 1], [0.5, 1], [0.86, 0.55]].map((p) => [p[0] * Lh, p[1] * Wh]);
  const rotPts = (pts, x, z, an) => pts.map((p) => [x + p[0] * Math.cos(an) - p[1] * Math.sin(an), z + p[0] * Math.sin(an) + p[1] * Math.cos(an)]);
  const asMissile = (S, x, y, z, len, r, tip) => { S.cyl(x, y, z, r, len, M.gun, { axis: 'x', seg: 6 }); S.cone(x + len / 2 + r * 1.2, y, z, r, r * 2.4, tip || M.red, { axis: 'x', seg: 6 }); S.cyl(x - len * 0.2, y, z, r * 1.12, len * 0.07, M.black, { axis: 'x', seg: 6 }); };
  const asNoz = (S, x, y, z, r, glow) => { S.cyl(x, y, z, r * 1.2, r * 2.4, M.gun, { axis: 'x', r2: r, seg: 8 }); S.cyl(x - r * 1.18, y, z, r * 0.8, 0.012, glow, { axis: 'x', seg: 8 }); S.cyl(x - r * 1.2 - 0.09, y, z, 0.002, 0.18, glow, { axis: 'x', r2: r * 0.72, seg: 6 }); };
  const SEG7 = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
  function digits(S, str, x, y, z, h, m) {
    const w = h * 0.55, t = h * 0.17;
    [...str].forEach((ch, i) => {
      const cx = x + i * (w + t * 2.2);
      for (const sg of SEG7[+ch]) {
        if (sg === 'a' || sg === 'd' || sg === 'g') S.box(cx, y, z + (sg === 'a' ? -h / 2 : sg === 'g' ? 0 : h / 2), w, 0.004, t, m, { b: 0 });
        else S.box(cx + (sg === 'b' || sg === 'c' ? w / 2 : -w / 2), y, z + (sg === 'b' || sg === 'f' ? -h / 4 : h / 4), t, 0.004, h / 2 + t, m, { b: 0 });
      }
    });
  }
  // phased-array face: dark panel with a fine cyan grid
  const arrayFace = (S, x, y, z, w, h, ry, P) => { S.box(x, y, z, 0.03, h, w, P.l, { ry, b: 0.004 }); S.box(x + Math.cos(ry) * 0.017, y + h * 0.1, z - Math.sin(ry) * 0.017, 0.008, h * 0.8, w * 0.8, M.cyan, { ry, b: 0 }); };
  // armoured missile cell block
  const vlsBlock = (S, x, y, z, nx, nz, P, m) => { S.box(x, y, z, nx * 0.075 + 0.04, 0.05, nz * 0.075 + 0.04, P.l); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) S.box(x + (i - (nx - 1) / 2) * 0.075, y + 0.05, z + (j - (nz - 1) / 2) * 0.075, 0.06, 0.008, 0.06, i + j & 1 ? P.m : m || M.gun, { b: 0 }); };

  Object.assign(UNIT, {
    m_jet(a) {
      const S = a.body, P = VG;
      S.prism([[0.82, 0], [0.52, -0.075], [0.1, -0.125], [-0.34, -0.14], [-0.54, -0.08], [-0.54, 0.08], [-0.34, 0.14], [0.1, 0.125], [0.52, 0.075]], 0.05, 0.075, P.m, { tx: 0.62, tz: 0.55 });
      S.prism([[0.54, 0], [0.2, -0.07], [-0.3, -0.09], [-0.5, -0.05], [-0.5, 0.05], [-0.3, 0.09], [0.2, 0.07]], 0.125, 0.04, P.h, { tx: 0.7, tz: 0.5 });
      S.prism([[0.56, 0], [0.34, -0.06], [0.08, -0.07], [0.02, 0], [0.08, 0.07], [0.34, 0.06]], 0.14, 0.04, M.glass, { tx: 0.55, tz: 0.5 });
      S.box(0.44, 0.17, 0, 0.05, 0.008, 0.07, M.redG, { b: 0 }); S.box(0.8, 0.062, 0, 0.03, 0.014, 0.05, M.redG, { b: 0 });
      S.rod([0.8, 0.075, 0], [0.97, 0.078, 0], 0.007, M.black);
      for (const s of [-1, 1]) {
        S.prism([[0.4, s * 0.05], [-0.1, s * 0.68], [-0.4, s * 0.68], [-0.52, 0], [0, 0]], 0.065, 0.028, P.m, { tx: 0.94, tz: 0.97 });
        S.rod([0.4, 0.092, s * 0.05], [-0.1, 0.092, s * 0.68], 0.012, P.l); S.rod([-0.1, 0.092, s * 0.68], [-0.4, 0.092, s * 0.68], 0.01, P.l);
        S.box(-0.28, 0.12, s * 0.13, 0.17, 0.19, 0.018, P.l, { rx: s * 0.45, b: 0.004 }); S.box(-0.3, 0.2, s * 0.175, 0.1, 0.05, 0.022, M.team, { rx: s * 0.45, b: 0 });
        S.box(0.24, 0.058, s * 0.1, 0.2, 0.05, 0.06, P.l, { ry: -s * 0.15 }); S.box(0.335, 0.062, s * 0.1, 0.01, 0.04, 0.05, M.black, { b: 0 });
        asNoz(S, -0.52, 0.095, s * 0.065, 0.05, M.cyan);
        asMissile(S, 0.0, 0.05, s * 0.3, 0.26, 0.02); asMissile(S, -0.06, 0.05, s * 0.46, 0.2, 0.017);
        S.box(-0.12, 0.06, s * 0.3, 0.04, 0.012, 0.008, P.l, { b: 0 });
        S.box(-0.34, 0.084, s * 0.62, 0.1, 0.01, 0.07, M.redG, { b: 0 });
      }
      a.muzzle = [0.62, 0.06];
    },
    m_eagle(a) {
      const S = a.body, P = VG;
      S.prism([[0.88, 0], [0.5, -0.12], [0.05, -0.22], [-0.42, -0.2], [-0.62, -0.1], [-0.62, 0.1], [-0.42, 0.2], [0.05, 0.22], [0.5, 0.12]], 0.05, 0.09, P.m, { tx: 0.62, tz: 0.5 });
      S.prism([[0.6, 0], [0.2, -0.1], [-0.4, -0.12], [-0.58, -0.06], [-0.58, 0.06], [-0.4, 0.12], [0.2, 0.1]], 0.14, 0.035, P.h, { tx: 0.72, tz: 0.55 });
      S.prism([[0.52, 0], [0.3, -0.07], [0.04, -0.08], [-0.04, 0], [0.04, 0.08], [0.3, 0.07]], 0.15, 0.05, M.glass, { tx: 0.5, tz: 0.5 });
      S.box(0.44, 0.205, 0, 0.06, 0.01, 0.1, M.redG, { b: 0 }); S.box(0.86, 0.06, 0, 0.03, 0.02, 0.09, M.redG, { b: 0 });
      gun(S, 0.72, 0.075, 0, 0.18, 0.02, M.gun);
      for (const s of [-1, 1]) {
        S.prism([[0.36, s * 0.16], [-0.06, s * 0.84], [-0.38, s * 0.82], [-0.54, s * 0.12], [-0.1, 0]], 0.065, 0.035, P.m, { tx: 0.94, tz: 0.97 });
        S.rod([0.36, 0.1, s * 0.16], [-0.06, 0.1, s * 0.84], 0.014, P.l); S.rod([-0.06, 0.1, s * 0.84], [-0.38, 0.1, s * 0.82], 0.011, P.l);
        S.cyl(-0.06, 0.2, s * 0.17, 0.07, 0.58, P.l, { axis: 'x', r2: 0.062, seg: 10 }); S.cyl(0.24, 0.2, s * 0.17, 0.05, 0.014, M.black, { axis: 'x' }); S.torus(0.235, 0.2, s * 0.17, 0.062, 0.01, P.h, { ry: Math.PI / 2, n: 12 });
        asNoz(S, -0.4, 0.2, s * 0.17, 0.058, M.cyan);
        S.box(-0.3, 0.2, s * 0.26, 0.26, 0.26, 0.02, P.m, { rx: s * 0.42, b: 0.004 }); S.box(-0.34, 0.34, s * 0.31, 0.12, 0.07, 0.024, M.team, { rx: s * 0.42, b: 0 });
        for (const z of [0.34, 0.56]) { S.rod([-0.02, 0.06, s * z], [-0.02, 0.0, s * z], 0.01, P.l); asMissile(S, 0.0, -0.01, s * z, 0.34, 0.03, M.redG); }
        S.box(-0.32, 0.098, s * 0.7, 0.1, 0.01, 0.07, M.redG, { b: 0 });
        S.box(0.3, 0.052, s * 0.2, 0.28, 0.04, 0.05, P.l, { ry: -s * 0.2 });
      }
      a.muzzle = [0.9, 0.075];
    },
    u_petrel(a) {
      const S = a.body, P = VG;
      S.prism([[0.62, 0], [0.34, -0.11], [-0.18, -0.15], [-0.4, -0.07], [-0.4, 0.07], [-0.18, 0.15], [0.34, 0.11]], 0.14, 0.15, P.m, { tx: 0.58, tz: 0.6 });
      S.prism([[0.58, 0], [0.36, -0.085], [0.06, -0.09], [0.06, 0.09], [0.36, 0.085]], 0.24, 0.06, M.glass, { tx: 0.45, tz: 0.55 });
      S.box(0.4, 0.3, 0, 0.05, 0.008, 0.08, M.redG, { b: 0 });
      S.prism([[0.14, -0.1], [-0.3, -0.12], [-0.4, 0], [-0.3, 0.12], [0.14, 0.1]], 0.29, 0.1, P.h, { tx: 0.6, tz: 0.6 });
      S.rod([-0.34, 0.31, 0], [-0.92, 0.33, 0], 0.062, P.m, { r2: 0.026, seg: 8 }); S.prism([[-0.74, -0.012], [-0.94, -0.012], [-0.94, 0.012], [-0.74, 0.012]], 0.3, 0.2, P.m, { tx: 0.7, tz: 1, dx: -0.06 }); S.prism([[-0.8, -0.04], [-0.9, -0.04], [-0.9, 0.04], [-0.8, 0.04]], 0.34, 0.012, P.l); S.box(-0.86, 0.46, 0, 0.07, 0.04, 0.02, M.team, { b: 0 });
      for (const s of [-1, 1]) {
        S.box(0.0, 0.2, s * 0.17, 0.2, 0.03, 0.28, P.l, { b: 0.006 });
        S.cyl(0.04, 0.17, s * 0.32, 0.048, 0.26, P.m, { axis: 'x', seg: 8 }); S.cyl(0.175, 0.17, s * 0.32, 0.036, 0.012, M.black, { axis: 'x' });
        for (const q of [-0.025, 0.025]) { S.cyl(0.178, 0.17 + q, s * 0.32, 0.01, 0.008, M.orange, { axis: 'x', seg: 5 }); }
        asMissile(S, 0.02, 0.11, s * 0.32, 0.22, 0.016, M.redG); S.rod([0.02, 0.19, s * 0.32], [0.02, 0.12, s * 0.32], 0.008, P.l);
        S.box(-0.28, 0.32, s * 0.07, 0.14, 0.06, 0.055, P.l); S.cyl(-0.36, 0.35, s * 0.07, 0.034, 0.1, M.gun, { axis: 'x', r2: 0.026, seg: 7 }); S.cone(-0.43, 0.35, s * 0.07, 0.024, 0.06, M.orange, { axis: 'x', rz: Math.PI, seg: 6 });
        S.rod([-0.2, 0.0, s * 0.19], [0.3, 0.0, s * 0.19], 0.014, M.gun); S.rod([0.16, 0.0, s * 0.19], [0.14, 0.15, s * 0.12], 0.012, M.gun); S.rod([-0.12, 0.0, s * 0.19], [-0.1, 0.15, s * 0.12], 0.012, M.gun);
      }
      gun(S, 0.5, 0.115, 0, 0.2, 0.017, M.gun); S.ball(0.5, 0.125, 0, 0.055, P.l, { sx: 1.2, sy: 0.8, seg: 8, rows: 6 }); S.ball(0.4, 0.155, 0, 0.04, M.redG, { seg: 6, rows: 4, sx: 1.2 });
      S.cyl(-0.04, 0.39, 0, 0.04, 0.1, M.gun);
      const R = a.part('spin', [-0.04, 0.5, 0], { speed: 17 });
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4; R.box(Math.cos(an) * 0.4, 0, -Math.sin(an) * 0.4, 0.78, 0.007, 0.05, M.black, { ry: an, b: 0 }); R.box(Math.cos(an) * 0.75, 0.002, -Math.sin(an) * 0.75, 0.08, 0.008, 0.052, M.redG, { ry: an, b: 0 }); }
      R.cyl(0, -0.025, 0, 0.055, 0.06, M.metal, { seg: 8 });
      const Q = a.part('spin', [-0.92, 0.4, 0.05], { speed: 26 }); Q.box(0, 0, 0, 0.3, 0.007, 0.028, M.black, { b: 0 }); Q.box(0, 0, 0, 0.028, 0.007, 0.3, M.black, { b: 0 });
      a.muzzle = [0.7, 0.115];
    },
    m_transport(a) {
      const S = a.body, P = VG;
      S.prism([[-0.74, -0.44], [0.5, -0.46], [0.8, -0.22], [0.8, 0.22], [0.5, 0.46], [-0.74, 0.44]], -0.02, 0.15, M.rubber, { tx: 0.96 });
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) S.cyl(-0.62 + i * 0.16, 0.0, s * 0.455, 0.045, 0.1, M.rubber, { seg: 6 });
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) S.cyl(0.58 + i * 0.045, 0.0, s * (0.4 - i * 0.14), 0.04, 0.1, M.rubber, { seg: 6 });
      S.prism([[-0.68, -0.4], [0.46, -0.4], [0.74, -0.2], [0.74, 0.2], [0.46, 0.4], [-0.68, 0.4]], 0.13, 0.1, P.m, { tx: 0.95 });
      S.box(0.0, 0.23, 0, 1.0, 0.02, 0.5, P.l);
      for (const s of [-1, 1]) {
        S.box(-0.02, 0.22, s * 0.34, 1.18, 0.16, 0.05, P.h, { rx: -s * 0.3, b: 0.01 }); S.box(-0.02, 0.3, s * 0.372, 0.8, 0.034, 0.012, M.cyan, { b: 0 });
        S.cyl(-0.56, 0.4, s * 0.22, 0.2, 0.16, P.l, { axis: 'x', r2: 0.19, seg: 18 }); S.torus(-0.64, 0.4, s * 0.22, 0.2, 0.024, P.h, { ry: Math.PI / 2, n: 18 });
        for (let i = 0; i < 5; i++) S.box(-0.655, 0.4, s * 0.22, 0.01, 0.37, 0.03, M.metal, { b: 0, rx: i * 0.628 });
        S.cyl(-0.66, 0.4, s * 0.22, 0.04, 0.03, M.cyan, { axis: 'x', seg: 8 });
        S.box(-0.2, 0.23, s * 0.18, 0.1, 0.012, 0.14, P.h, { b: 0 }); for (let i = 0; i < 3; i++) S.box(-0.2, 0.243, s * 0.18 + (i - 1) * 0.04, 0.09, 0.006, 0.014, P.l, { b: 0 });
        S.prism([[0.52, s * 0.3], [0.72, s * 0.18], [0.72, s * 0.34], [0.54, s * 0.38]], 0.2, 0.05, P.m, { tx: 0.7 });
      }
      S.prism([[-0.46, -0.24], [0.28, -0.24], [0.4, -0.13], [0.4, 0.13], [0.28, 0.24], [-0.46, 0.24]], 0.23, 0.12, P.m, { tx: 0.78, tz: 0.76 });
      S.box(0.355, 0.285, 0, 0.012, 0.03, 0.18, M.redG, { b: 0 });
      for (const s of [-1, 1]) S.box(0.1, 0.3, s * 0.2, 0.5, 0.025, 0.012, M.redG, { b: 0 });
      S.prism([[0.24, 0.12], [0.1, 0.12], [0.06, 0.2], [0.24, 0.2]], 0.35, 0.1, P.h, { tx: 0.75 }); S.box(0.215, 0.4, 0.16, 0.012, 0.025, 0.07, M.redG, { b: 0 });
      S.ball(-0.1, 0.35, -0.12, 0.07, P.h, { half: true, sy: 0.8, seg: 10, rows: 5 }); antenna(S, -0.28, 0.35, 0.16, 0.3); lights(S, 0.78, 0.14, 0.16);
      for (const z of [-0.18, 0.18]) { const F = a.part('spin', [0.54, 0.235, z * 0.7], { speed: 9 }); F.torus(0, 0, 0, 0.07, 0.01, M.gun, { rx: Math.PI / 2, seg: 5, n: 12 }); for (let i = 0; i < 3; i++) F.box(0, 0, 0, 0.13, 0.006, 0.02, M.black, { b: 0, ry: i * 1.047 }); }
    },
    e_transport(a) {
      const S = a.body, P = DM;
      S.prism(hsE(0.8, 0.43), -0.1, 0.1, M.rubber, { tx: 0.98 });
      for (let i = 0; i < 7; i++) for (const s of [-1, 1]) S.cyl(-0.7 + i * 0.24, -0.08, s * 0.42, 0.04, 0.09, M.rubber, { seg: 5 });
      S.prism(hsE(0.78, 0.4), -0.02, 0.1, P.anti, { tx: 1.02 });
      S.prism(hsE(0.78, 0.4), 0.07, 0.15, P.m, { tx: 0.98 });
      S.prism(hsE(0.74, 0.34), 0.22, 0.02, P.l);
      for (const s of [-1, 1]) {
        S.box(-0.04, 0.07, s * 0.385, 1.44, 0.2, 0.05, P.h, { b: 0.012 });
        for (let i = 0; i < 5; i++) S.box(-0.62 + i * 0.3, 0.07, s * 0.42, 0.07, 0.22, 0.035, P.l);
        rivets(S, -0.64, 0.58, 0.22, s * 0.412, 0.08); rivets(S, -0.64, 0.58, 0.12, s * 0.412, 0.08);
        S.box(0.0, 0.2, s * 0.405, 1.36, 0.035, 0.03, M.rust, { b: 0 });
        for (let i = 0; i < 4; i++) S.cone(-0.52 + i * 0.3, 0.27, s * 0.395, 0.025, 0.1, M.metal, { seg: 4 });
        for (let i = 0; i < 6; i += 2) S.torus(-0.4 + i * 0.1, 0.12 - Math.sin(i / 5 * Math.PI) * 0.03, s * 0.432, 0.035, 0.008, M.gun, { rx: i & 1 ? 0.9 : 0, seg: 4, n: 8 });
        S.cyl(0.64, 0.14, s * 0.26, 0.03, 0.24, P.l, { rx: Math.PI / 2 * 0.0, seg: 6 }); S.rod([0.66, 0.2, s * 0.3], [0.8, 0.34, s * 0.12], 0.018, M.gun);
      }
      S.box(0.8, 0.07, 0, 0.1, 0.46, 0.6, P.h, { rz: -0.3, b: 0.014 });
      for (const z of [-0.2, 0, 0.2]) { S.box(0.86, 0.1, z, 0.02, 0.38, 0.05, P.l, { rz: -0.3, b: 0 }); }
      for (let i = -3; i <= 3; i++) S.cone(0.98 - Math.abs(i) * 0.004, 0.5, i * 0.085, 0.022, 0.12, M.metal, { seg: 4, rz: -0.3 });
      rivets(S, 0.7, 0.9, 0.36, 0.26, 0.06); rivets(S, 0.7, 0.9, 0.36, -0.26, 0.06);
      S.box(0.62, 0.22, 0, 0.04, 0.06, 0.5, M.yellow, { b: 0 });
      S.box(-0.42, 0.22, 0, 0.5, 0.26, 0.46, P.m, { b: 0.025 }); S.box(-0.42, 0.48, 0, 0.56, 0.035, 0.52, P.h);
      for (const z of [-0.16, 0, 0.16]) S.box(-0.168, 0.4, z, 0.012, 0.04, 0.09, M.warm, { b: 0 });
      for (let i = 0; i < 6; i++) S.cone(-0.66 + i * 0.1, 0.515, 0.25, 0.018, 0.08, M.metal, { seg: 4 });
      for (const z of [-0.14, 0.14]) { S.cyl(-0.56, 0.5, z, 0.058, 0.3, P.l, { r2: 0.05, seg: 8 }); S.cyl(-0.56, 0.8, z, 0.07, 0.04, M.black, { seg: 8 }); S.cyl(-0.56, 0.84, z, 0.044, 0.008, M.orange, { seg: 8 }); S.torus(-0.56, 0.66, z, 0.056, 0.01, M.rust, { rx: Math.PI / 2, n: 10, seg: 4 }); }
      S.cyl(-0.18, 0.5, 0.0, 0.03, 0.06, M.gun); gun(S, -0.18, 0.58, 0, 0.2, 0.014, M.gun); S.box(-0.2, 0.52, 0, 0.1, 0.07, 0.1, P.l);
      S.rod([-0.3, 0.52, -0.2], [-0.3, 0.98, -0.2], 0.01, M.black); S.box(-0.37, 0.8, -0.2, 0.16, 0.1, 0.006, M.team, { b: 0, anim: [5, 0, 0] });
      stowage(S, 0.1, 0.22, -0.16, 3); stowage(S, 0.28, 0.22, 0.16, 8);
      for (const [x, z] of [[0.18, 0.0], [0.34, -0.1]]) { S.cyl(x, 0.22, z, 0.045, 0.1, P.h, { seg: 8 }); S.torus(x, 0.28, z, 0.045, 0.008, M.gun, { rx: Math.PI / 2, n: 8, seg: 4 }); }
    },
    m_destroyer(a) {
      const S = a.body, P = VG;
      S.prism(hsV(0.9, 0.25), -0.08, 0.12, P.anti, { tx: 0.96 });
      S.prism(hsV(0.9, 0.255), 0.04, 0.13, P.m, { tx: 0.9 });
      S.prism(hsV(0.84, 0.21), 0.17, 0.02, P.l);
      for (const s of [-1, 1]) { S.box(-0.1, 0.1, s * 0.226, 1.2, 0.012, 0.012, M.cyan, { b: 0 }); S.box(0.32, 0.08, s * 0.185, 0.2, 0.03, 0.012, M.redG, { b: 0 }); }
      S.prism([[0.1, -0.15], [-0.4, -0.17], [-0.52, 0], [-0.4, 0.17], [0.1, 0.15], [0.2, 0]], 0.19, 0.12, P.h, { tx: 0.8, tz: 0.82 });
      S.prism([[0.04, -0.1], [-0.28, -0.12], [-0.36, 0], [-0.28, 0.12], [0.04, 0.1], [0.12, 0]], 0.31, 0.09, P.m, { tx: 0.7 }); S.box(0.1, 0.35, 0, 0.012, 0.03, 0.14, M.redG, { b: 0 });
      S.prism([[-0.12, -0.05], [-0.2, -0.05], [-0.2, 0.05], [-0.12, 0.05]], 0.4, 0.2, P.l, { tx: 0.6 });
      for (const k of [0, 1, 2, 3]) arrayFace(S, -0.16 + Math.cos(k * Math.PI / 2) * 0.06, 0.45, Math.sin(k * Math.PI / 2) * 0.06, 0.1, 0.1, -k * Math.PI / 2, P);
      S.rod([-0.16, 0.6, 0], [-0.17, 0.82, 0], 0.01, M.gun); S.ball(-0.17, 0.83, 0, 0.016, M.redG, { seg: 6, rows: 4 });
      S.ball(0.0, 0.43, 0, 0.03, P.h, { sy: 0.9, seg: 8, rows: 6 }); S.cyl(-0.22, 0.39, 0.1, 0.012, 0.05, M.gun);
      vlsBlock(S, -0.64, 0.19, 0, 3, 3, P, M.gun);
      S.cyl(-0.76, 0.19, 0.0, 0.1, 0.012, P.l, { seg: 16 }); S.torus(-0.76, 0.2, 0, 0.085, 0.006, M.yellow, { rx: Math.PI / 2, n: 16, seg: 4 });
      for (const s of [-1, 1]) { S.prism([[-0.42, s * 0.12], [-0.3, s * 0.1], [-0.3, s * 0.15], [-0.42, s * 0.17]], 0.19, 0.12, P.l, { tx: 0.6 }); for (const z of [0.045, 0.1]) S.cyl(0.08, 0.2, s * (0.14 + z * 0.4), 0.014, 0.16, M.gun, { axis: 'x', seg: 5 }); S.box(-0.35, 0.3, s * 0.135, 0.07, 0.01, 0.03, M.cyan, { b: 0 }); }
      S.cyl(-0.96, 0.08, -0.07, 0.04, 0.05, M.gun, { axis: 'x' }); S.cyl(-0.96, 0.08, 0.07, 0.04, 0.05, M.gun, { axis: 'x' }); S.cyl(-0.985, 0.08, -0.07, 0.03, 0.01, M.cyan, { axis: 'x' }); S.cyl(-0.985, 0.08, 0.07, 0.03, 0.01, M.cyan, { axis: 'x' });
      S.box(0.22, 0.18, 0, 0.05, 0.012, 0.3, M.team, { b: 0 });
      const D = a.part('spin', [-0.18, 0.7, 0], { speed: 2.4 }); D.box(0, 0, 0, 0.03, 0.05, 0.24, P.h); D.box(0.016, 0.0, 0, 0.008, 0.04, 0.22, M.cyan, { b: 0 });
      const T = a.part('turret', [0.42, 0.17, 0]);
      T.prism([[-0.14, -0.1], [0.04, -0.12], [0.16, -0.05], [0.16, 0.05], [0.04, 0.12], [-0.14, 0.1]], 0, 0.1, P.h, { tx: 0.66 }); T.box(-0.02, 0.095, 0, 0.1, 0.02, 0.1, M.team, { b: 0 });
      T.box(0.15, 0.04, 0, 0.012, 0.03, 0.1, M.redG, { b: 0 });
      gun(T, 0.1, 0.06, 0, 0.34, 0.026, M.gun);
      a.muzzle = [0.86, 0.23];
    },
    m_aegis(a) {
      const S = a.body, P = VG;
      S.prism(hsV(0.9, 0.33), -0.08, 0.14, P.anti, { tx: 0.96 });
      S.prism(hsV(0.9, 0.335), 0.06, 0.15, P.m, { tx: 0.9 });
      S.prism(hsV(0.84, 0.28), 0.21, 0.02, P.l);
      for (const s of [-1, 1]) { S.box(-0.1, 0.12, s * 0.3, 1.2, 0.012, 0.012, M.cyan, { b: 0 }); S.box(0.36, 0.1, s * 0.2, 0.2, 0.03, 0.012, M.redG, { b: 0 }); }
      S.prism([[0.2, -0.22], [-0.46, -0.24], [-0.56, 0], [-0.46, 0.24], [0.2, 0.22], [0.3, 0]], 0.23, 0.16, P.h, { tx: 0.8, tz: 0.8 });
      S.prism([[0.1, -0.15], [-0.34, -0.17], [-0.44, 0], [-0.34, 0.17], [0.1, 0.15], [0.18, 0]], 0.39, 0.2, P.m, { tx: 0.78, tz: 0.8 });
      for (let k = 0; k < 4; k++) { const an = k * Math.PI / 2; arrayFace(S, -0.12 + Math.cos(an) * 0.12, 0.43, Math.sin(an) * 0.12, 0.2, 0.14, -an, P); }
      S.box(0.17, 0.5, 0, 0.012, 0.035, 0.18, M.redG, { b: 0 });
      S.prism([[0.0, -0.08], [-0.22, -0.08], [-0.22, 0.08], [0.0, 0.08]], 0.59, 0.04, P.l);
      S.rod([-0.12, 0.62, 0], [-0.12, 0.88, 0], 0.014, M.gun); S.ball(-0.12, 0.9, 0, 0.022, M.cyan, { seg: 6, rows: 4 });
      for (const [x, n] of [[0.5, 3], [-0.76, 3]]) vlsBlock(S, x, 0.23, 0, n, 4, P, M.gun);
      for (const s of [-1, 1]) {
        S.box(-0.18, 0.32, s * 0.3, 0.34, 0.16, 0.05, P.l, { rz: 0, b: 0.01 });
        for (let i = 0; i < 4; i++) { S.cyl(-0.3 + i * 0.075, 0.4, s * 0.3, 0.02, 0.1, M.gun, { rx: 0, rz: 0.0, seg: 6 }); S.cone(-0.3 + i * 0.075, 0.5, s * 0.3, 0.02, 0.05, M.redG, { seg: 6 }); }
        S.ball(0.18, 0.4, s * 0.17, 0.034, P.h, { sy: 0.9, seg: 8, rows: 6 }); S.cyl(0.18, 0.43, s * 0.17, 0.008, 0.06, M.gun);
      }
      S.box(0.0, 0.23, 0, 0.06, 0.012, 0.4, M.team, { b: 0 });
      const D = a.part('spin', [-0.12, 0.64, 0], { speed: 1.8 }); D.cyl(0, 0, 0, 0.17, 0.02, P.l, { seg: 14 }); D.ball(0, 0.02, 0, 0.15, P.h, { half: true, sy: 0.75, seg: 14, rows: 6 }); D.box(0.12, 0.05, 0, 0.012, 0.03, 0.1, M.redG, { b: 0 });
      a.muzzle = [0.4, 0.45];
    },
    m_carrier(a) {
      const S = a.body, P = VG;
      S.prism(hsV(1.15, 0.43), -0.1, 0.14, P.anti, { tx: 0.96 });
      S.prism(hsV(1.15, 0.43), 0.04, 0.17, P.m, { tx: 0.9 });
      const deck = [[1.14, -0.04], [1.02, 0.3], [0.62, 0.5], [-1.1, 0.5], [-1.18, -0.2], [-1.0, -0.46], [0.5, -0.5], [1.0, -0.3]];
      S.prism(deck, 0.21, 0.04, P.l, { tx: 0.99 });
      S.prism(deck, 0.25, 0.008, M.concD, { tx: 0.97 });
      for (const s of [-1, 1]) { S.box(-0.05, 0.12, s * 0.43, 2.0, 0.012, 0.012, M.cyan, { b: 0 }); S.box(0.6, 0.1, s * 0.3, 0.3, 0.03, 0.012, M.redG, { b: 0 }); }
      for (let x = -0.95; x < 0.9; x += 0.2) S.box(x, 0.258, -0.06, 0.1, 0.004, 0.018, M.white, { b: 0 });
      S.box(-0.2, 0.258, 0.26, 1.45, 0.004, 0.02, M.white, { b: 0, ry: 0.1 }); S.box(0.5, 0.258, 0.2, 0.7, 0.004, 0.02, M.white, { b: 0, ry: -0.2 });
      for (const z of [-0.14, 0.02]) { S.box(0.6, 0.258, z, 0.9, 0.004, 0.012, M.black, { b: 0 }); }
      for (const x of [-0.5, -0.4, -0.3]) S.box(x, 0.258, 0.2, 0.012, 0.004, 0.38, M.black, { b: 0, ry: 0.1 });
      for (const [x, z] of [[0.18, 0.36], [-0.74, -0.34]]) { S.box(x, 0.256, z, 0.34, 0.006, 0.26, P.h, { b: 0 }); S.box(x, 0.262, z, 0.38, 0.004, 0.3, M.cyan, { b: 0 }); S.box(x, 0.264, z, 0.3, 0.004, 0.22, P.l, { b: 0 }); }
      const mini = (x, z, an, ry) => { const R = (pp) => rotPts(pp, x, z, an); S.prism(R([[0.14, 0], [0.04, -0.022], [-0.1, -0.026], [-0.14, 0], [-0.1, 0.026], [0.04, 0.022]]), 0.26, 0.022, P.m, { tx: 0.6 }); S.prism(R([[0.06, -0.01], [-0.1, -0.1], [-0.13, -0.09], [-0.1, 0], [-0.13, 0.09], [-0.1, 0.1], [0.06, 0.01]].filter((_, i) => i < 4 || true).slice(0, 4)), 0.262, 0.008, P.h); S.prism(R([[0.06, 0.01], [-0.1, 0.1], [-0.13, 0.09], [-0.1, 0]]), 0.262, 0.008, P.h); };
      mini(-0.62, 0.26, -0.1); mini(-0.82, 0.12, 0.05); mini(0.38, 0.28, 0.05); mini(-0.42, 0.34, 0.2);
      S.prism([[0.1, -0.04], [-0.18, -0.04], [-0.18, 0.04], [0.1, 0.04]], 0.262, 0.01, P.l);
      S.prism([[0.18, -0.34], [-0.48, -0.36], [-0.56, -0.28], [-0.56, 0.0], [-0.4, 0.04], [0.18, 0.02]].map((p) => [p[0], p[1] - 0.04]), 0.25, 0.14, P.h, { tx: 0.86, tz: 0.8 });
      S.prism([[0.06, -0.36], [-0.34, -0.38], [-0.42, -0.3], [-0.42, -0.08], [0.06, -0.06]], 0.39, 0.15, P.m, { tx: 0.8, tz: 0.8 });
      for (let k = 0; k < 3; k++) arrayFace(S, 0.06 + 0.0, 0.45, -0.22 - k * 0.0 + (k - 1) * 0.1, 0.09, 0.1, 0, P);
      S.box(0.075, 0.5, -0.22, 0.012, 0.035, 0.22, M.redG, { b: 0 });
      S.prism([[-0.08, -0.3], [-0.28, -0.3], [-0.28, -0.14], [-0.08, -0.14]], 0.54, 0.05, P.l, { tx: 0.8 });
      S.rod([-0.18, 0.59, -0.22], [-0.2, 0.96, -0.22], 0.014, M.gun); S.rod([-0.2, 0.85, -0.3], [-0.2, 0.85, -0.14], 0.007, M.metal); S.ball(-0.2, 0.97, -0.22, 0.02, M.redG, { seg: 6, rows: 4 });
      S.box(0.0, 0.54, -0.22, 0.3, 0.02, 0.02, M.team, { b: 0 });
      for (const [x, z] of [[0.82, -0.3], [-0.9, 0.4], [0.7, 0.42], [-0.96, -0.3]]) { S.ball(x, 0.26, z, 0.035, P.h, { half: true, sy: 1, seg: 8, rows: 4 }); S.cyl(x, 0.26, z, 0.012, 0.06, M.gun); }
      for (let x = -0.95; x < 0.9; x += 0.37) for (const s of [-1, 1]) S.ball(x, 0.265, s * 0.46, 0.014, M.warm, { seg: 5, rows: 3 });
      S.box(0.9, 0.26, 0.05, 0.05, 0.012, 0.3, M.team, { b: 0 });
      const D = a.part('spin', [-0.2, 0.9, -0.22], { speed: 2 }); D.box(0, 0, 0, 0.035, 0.06, 0.3, P.h); D.box(0.02, 0, 0, 0.008, 0.045, 0.28, M.cyan, { b: 0 }); D.cyl(0, -0.09, 0, 0.01, 0.09, M.gun);
      a.muzzle = [0.3, 0.45];
    },
    e_sub(a) {
      const S = a.body, P = DM, m = mat('#3b3732', 0.6, 0.5, 0, 0, 10);
      S.ball(-0.08, 0, 0, 0.2, m, { sx: 3.7, sy: 0.82, seg: 22, rows: 12 });
      S.cone(0.74, 0.0, 0, 0.1, 0.26, P.l, { axis: 'x', seg: 8 });
      for (const [y, z] of [[0.07, 0], [-0.06, 0.08], [-0.06, -0.08], [0.0, 0.14], [0.0, -0.14]]) S.cone(0.62, y, z, 0.03, 0.15, M.metal, { axis: 'x', seg: 5 });
      for (const s of [-1, 1]) { S.box(0.55, 0.045, s * 0.12, 0.07, 0.014, 0.018, M.redG, { b: 0 }); S.box(0.2, 0.01, s * 0.2, 0.34, 0.04, 0.01, P.l, { b: 0 }); }
      S.box(-0.02, 0.125, 0, 1.2, 0.04, 0.2, P.l, { b: 0.012 });
      for (let i = 0; i < 12; i++) S.box(-0.56 + i * 0.1, 0.162, 0, 0.012, 0.012, 0.2, P.m, { b: 0 });
      for (const x of [0.5, 0.3, -0.1, -0.3, -0.52]) S.torus(x, 0, 0, 0.19 * Math.sqrt(Math.max(0.1, 1 - ((x + 0.08) / 0.74) ** 2)), 0.014, P.l, { ry: Math.PI / 2, n: 20, seg: 5 });
      S.prism([[-0.26, -0.085], [0.14, -0.085], [0.3, 0], [0.14, 0.085], [-0.26, 0.085]], 0.15, 0.26, P.h, { tx: 0.62, tz: 0.7, dx: -0.04 });
      S.prism([[-0.2, -0.1], [0.06, -0.1], [0.06, 0.1], [-0.2, 0.1]], 0.36, 0.04, P.m, { tx: 0.6 });
      S.box(0.1, 0.3, 0, 0.012, 0.035, 0.09, M.redG, { b: 0 });
      for (const s of [-1, 1]) { S.box(0.02, 0.27, s * 0.1, 0.11, 0.012, 0.09, P.l, { ry: s * 0.2 }); S.cone(-0.06, 0.4, s * 0.04, 0.012, 0.1, M.metal, { seg: 4 }); }
      S.rod([-0.06, 0.4, 0], [-0.06, 0.66, 0], 0.016, M.gun); S.box(-0.03, 0.62, 0, 0.08, 0.04, 0.04, M.gun); S.ball(0.012, 0.63, 0, 0.018, M.redG, { seg: 6, rows: 4 }); S.rod([-0.14, 0.4, 0.03], [-0.14, 0.55, 0.03], 0.008, M.metal);
      S.box(-0.04, 0.4, 0, 0.3, 0.025, 0.19, M.team, { b: 0 });
      S.prism([[-0.62, -0.02], [-0.8, -0.02], [-0.8, 0.02], [-0.62, 0.02]], -0.2, 0.4, P.l, { tx: 0.5, dx: -0.04 }); S.box(-0.74, -0.012, 0, 0.14, 0.026, 0.46, P.l, { b: 0.004 });
      S.cyl(-0.84, 0.0, 0, 0.05, 0.1, M.gun, { axis: 'x', r2: 0.04, seg: 10 }); S.torus(-0.9, 0, 0, 0.1, 0.012, M.metal, { ry: Math.PI / 2, n: 16, seg: 4 });
      for (let i = 0; i < 5; i++) S.box(-0.9, 0, 0, 0.012, 0.18, 0.026, M.metal, { b: 0, rx: i * 0.628 });
      rivets(S, 0.3, 0.66, 0.145, 0.05); rivets(S, -0.6, -0.3, 0.145, -0.05);
      a.muzzle = [0.85, 0.05];
    },
    e_scorpion(a) {
      const S = a.body, P = DM;
      const Hh = (k) => [[0.66, 0], [0.34, -0.17 * k], [0.2, -0.22 * k], [-0.5, -0.27 * k], [-0.6, -0.2 * k], [-0.6, 0.2 * k], [-0.5, 0.27 * k], [0.2, 0.22 * k], [0.34, 0.17 * k]];
      S.prism(Hh(1.02), -0.08, 0.1, P.anti, { tx: 0.98 }); S.prism(Hh(1), 0.02, 0.1, P.m, { tx: 0.96 }); S.prism(Hh(0.9), 0.12, 0.03, P.l);
      for (const s of [-1, 1]) { S.box(0.0, 0.03, s * 0.275, 1.0, 0.08, 0.02, P.h, { b: 0.006 }); rivets(S, -0.46, 0.18, 0.09, s * 0.287, 0.07); S.box(-0.1, 0.1, s * 0.282, 0.5, 0.02, 0.012, M.team, { b: 0 }); S.box(0.3, 0.07, s * 0.19, 0.12, 0.02, 0.012, M.redG, { b: 0 }); }
      S.prism([[0.2, 0], [-0.18, -0.19], [-0.5, -0.2], [-0.5, 0.2], [-0.18, 0.19]], 0.15, 0.1, P.h, { tx: 0.78, tz: 0.78, dx: -0.04 });
      S.box(-0.1, 0.23, 0, 0.12, 0.05, 0.1, P.l); S.box(0.012, 0.25, 0, 0.012, 0.025, 0.2, M.redG, { b: 0 });
      S.box(0.0, 0.17, 0, 0.012, 0.04, 0.2, M.warm, { b: 0 });
      for (const s of [-1, 1]) {
        S.rod([-0.5, 0.2, s * 0.2], [-0.5, 0.42, s * 0.2], 0.03, P.l, { r2: 0.025, seg: 6 }); S.cyl(-0.5, 0.42, s * 0.2, 0.04, 0.03, M.black, { seg: 6 }); S.cyl(-0.5, 0.45, s * 0.2, 0.026, 0.006, M.orange, { seg: 6 });
        const c0 = [0.46, 0.1, s * 0.07], c1 = [0.66, 0.11, s * 0.17], c2 = [0.84, 0.1, s * 0.15]; S.rod(c0, c1, 0.032, P.h, { r2: 0.026 }); S.rod(c1, c2, 0.026, P.h, { r2: 0.01 }); S.cone(0.88, 0.1, s * 0.12, 0.014, 0.07, M.metal, { axis: 'x', seg: 4 });
      }
      const tail = [[-0.54, 0.13, 0], [-0.7, 0.26, 0], [-0.72, 0.44, 0], [-0.58, 0.56, 0], [-0.4, 0.58, 0], [-0.26, 0.5, 0]];
      for (let i = 0; i < tail.length - 1; i++) { const r = 0.04 - i * 0.004; S.rod(tail[i], tail[i + 1], r, i & 1 ? P.h : P.l, { r2: r * 0.9 }); S.ball(tail[i + 1][0], tail[i + 1][1], tail[i + 1][2], r * 1.12, P.m, { seg: 6, rows: 4 }); }
      S.cone(-0.2, 0.46, 0, 0.026, 0.12, M.redG, { rz: Math.PI * 0.62, seg: 5 }); S.ball(-0.29, 0.5, 0, 0.022, M.redG, { seg: 6, rows: 4 });
      for (const z of [-0.12, 0.12]) { S.cyl(-0.36, 0.12, z, 0.05, 0.1, P.h, { seg: 8 }); S.torus(-0.36, 0.17, z, 0.05, 0.008, M.gun, { rx: Math.PI / 2, n: 8, seg: 4 }); }
      S.rod([-0.28, 0.25, -0.1], [-0.28, 0.75, -0.1], 0.008, M.black); S.box(-0.34, 0.56, -0.1, 0.12, 0.12, 0.006, M.team, { b: 0, anim: [5, 0, 0] });
      const T = a.part('turret', [0.14, 0.13, 0]);
      T.cyl(0, 0, 0, 0.15, 0.1, P.m, { seg: 8 }); T.cyl(0, 0.1, 0, 0.1, 0.025, M.team, { seg: 8 }); T.cyl(0, -0.01, 0, 0.17, 0.02, P.l, { seg: 8 });
      T.box(0.1, 0.035, 0, 0.012, 0.03, 0.16, M.redG, { b: 0 });
      for (const s of [-1, 1]) { T.rod([0.06, 0.08, s * 0.065], [0.38, 0.2, s * 0.065], 0.022, M.gun); T.rod([0.3, 0.16, s * 0.065], [0.4, 0.207, s * 0.065], 0.035, P.l); T.torus(0.18, 0.12, s * 0.065, 0.04, 0.005, M.metal, { ry: Math.PI / 2 - 0.4, n: 8, seg: 3 }); }
      a.muzzle = [0.52, 0.35];
    },
    e_squid(a) {
      const S = a.body, P = DM, m = mat('#3d3a34', 0.5, 0.65, 0, 0, 10);
      S.ball(-0.12, 0.07, 0, 0.27, m, { sx: 1.4, sy: 0.72, seg: 16, rows: 10 });
      for (const x of [-0.3, -0.12, 0.06]) S.torus(x, 0.07, 0, 0.24 * Math.sqrt(Math.max(0.1, 1 - ((x + 0.12) / 0.378) ** 2)), 0.016, P.l, { ry: Math.PI / 2, n: 16, seg: 4 });
      S.box(-0.16, 0.22, 0, 0.3, 0.045, 0.3, M.team, { b: 0.02 }); S.box(-0.24, 0.255, 0, 0.12, 0.02, 0.26, P.l);
      for (let i = 0; i < 5; i++) { const an = (i - 2) * 0.4; S.cone(-0.22 + Math.cos(an) * 0.0, 0.26, (i - 2) * 0.08, 0.016, 0.1, M.metal, { seg: 4 }); }
      S.ball(0.2, 0.13, 0, 0.09, P.l, { sx: 1.0, seg: 12, rows: 8 }); S.ball(0.27, 0.14, 0, 0.05, M.redG, { seg: 10, rows: 6 }); S.torus(0.27, 0.14, 0, 0.065, 0.014, P.l, { ry: Math.PI / 2, n: 12 });
      for (const s of [-1, 1]) S.cone(0.22, 0.2, s * 0.06, 0.016, 0.1, M.metal, { rx: -s * 0.5, seg: 4 });
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
        const an = [6, 0, 0], y0 = 0.1 - k * 0.012, z0 = s * (0.18 + k * 0.05), x0 = -0.05 + k * 0.1 - 0.14 * (k === 0 ? 1 : 0);
        const p1 = [x0 + 0.12, y0 + 0.04, z0 + s * (0.16 - k * 0.02)], p2 = [x0 + 0.38 - k * 0.04, y0 + 0.0, z0 + s * (0.2 - k * 0.04)], p3 = [x0 + 0.58 - k * 0.1, 0.06, z0 + s * (0.1 - k * 0.06)];
        const base = [x0, y0, z0 * 0.8];
        S.rod(base, p1, 0.058 - k * 0.006, k & 1 ? P.h : P.m, { anim: an, seg: 7, r2: 0.05 }); S.ball(p1[0], p1[1], p1[2], 0.052 - k * 0.005, P.l, { anim: an, seg: 7, rows: 5 });
        S.rod(p1, p2, 0.045 - k * 0.004, P.m, { anim: an, seg: 7, r2: 0.032 }); S.ball(p2[0], p2[1], p2[2], 0.034, P.l, { anim: an, seg: 6, rows: 4 });
        S.rod(p2, p3, 0.03, M.metal, { r2: 0.004, anim: an, seg: 6 }); S.cone(p3[0] + 0.03, p3[1], p3[2] - s * 0.012, 0.012, 0.05, M.redG, { rz: -Math.PI / 2, anim: an, seg: 4 });
      }
      S.cyl(-0.54, 0.08, 0, 0.08, 0.14, P.l, { axis: 'x', seg: 8 }); S.cyl(-0.62, 0.08, 0, 0.05, 0.016, M.orange, { axis: 'x', seg: 8 });
      a.muzzle = [0.6, 0.12];
    },
    e_dreadnought(a) {
      const S = a.body, P = DM;
      S.prism(hsE(1.17, 0.43), -0.1, 0.12, M.rubber, { tx: 0.98 });
      S.prism(hsE(1.18, 0.42), 0.0, 0.13, P.anti, { tx: 1.0 });
      S.prism(hsE(1.18, 0.42), 0.12, 0.15, P.m, { tx: 0.97 });
      S.prism(hsE(1.1, 0.36), 0.26, 0.05, P.h, { tx: 0.96 });
      S.prism(hsE(1.08, 0.31), 0.3, 0.012, P.l);
      for (const s of [-1, 1]) {
        S.box(0.0, 0.14, s * 0.425, 2.2, 0.02, 0.03, M.rust, { b: 0 }); rivets(S, -1.0, 1.0, 0.23, s * 0.405, 0.1); rivets(S, -1.0, 1.0, 0.17, s * 0.425, 0.1);
        for (let i = 0; i < 6; i++) S.box(-1.0 + i * 0.4, 0.14, s * 0.43, 0.06, 0.14, 0.03, P.l);
        for (let i = 0; i < 4; i++) S.box(-0.7 + i * 0.36, 0.2, s * 0.43, 0.06, 0.012, 0.02, M.warm, { b: 0 });
        for (let i = 0; i < 11; i++) S.box(-0.98 + i * 0.18, 0.31, s * 0.33, 0.08, 0.06, 0.045, P.l);
        for (let i = 0; i < 6; i++) S.cone(0.5 + i * 0.1, 0.15, s * (0.42 - i * 0.04), 0.03, 0.12, M.metal, { rz: -Math.PI / 2, seg: 4 });
        S.box(0.78, 0.3, s * 0.2, 0.34, 0.1, 0.07, P.h, { ry: -s * 0.4, b: 0.012 }); S.box(0.99, 0.34, s * 0.18, 0.012, 0.025, 0.04, M.redG, { b: 0 });
        S.box(-0.2, 0.31, s * 0.2, 0.36, 0.12, 0.09, P.m, { rz: 0, b: 0.014 });
        for (let i = 0; i < 3; i++) { S.cyl(-0.3 + i * 0.1, 0.43, s * 0.2, 0.026, 0.02, M.black, { seg: 6 }); S.cone(-0.3 + i * 0.1, 0.45, s * 0.2, 0.024, 0.06, M.redG, { seg: 6, rx: s * 0.0 }); }
        for (let i = 0; i < 2; i++) S.torus(0.3 + i * 0.04 * 0, 0.2, s * 0.43, 0.035, 0.008, M.gun, { rx: i & 1 ? 0.9 : 0, seg: 4, n: 8 });
      }
      S.cone(1.26, 0.12, 0, 0.1, 0.3, P.l, { axis: 'x', seg: 6 }); for (const s of [-1, 1]) { S.rod([1.0, 0.3, s * 0.12], [1.3, 0.62, s * 0.24], 0.04, M.metal, { r2: 0.006, seg: 5 }); S.cone(1.1, 0.09, s * 0.17, 0.03, 0.18, M.metal, { axis: 'x', seg: 4 }); }
      S.box(-0.16, 0.3, 0, 0.42, 0.18, 0.36, P.l, { b: 0.025 }); S.box(-0.16, 0.48, 0, 0.34, 0.16, 0.3, P.m, { b: 0.02 }); S.box(-0.16, 0.64, 0, 0.26, 0.12, 0.26, P.h, { b: 0.02 }); S.box(-0.16, 0.76, 0, 0.32, 0.03, 0.32, P.l);
      for (const z of [-0.09, 0, 0.09]) { S.box(0.017, 0.54, z, 0.012, 0.035, 0.05, M.warm, { b: 0 }); S.box(0.0, 0.7, z * 1.1, 0.012, 0.03, 0.05, M.redG, { b: 0 }); }
      for (const [x, z] of [[-0.3, -0.15], [-0.02, -0.15], [-0.3, 0.15], [-0.02, 0.15]]) S.box(x, 0.79, z, 0.07, 0.07, 0.07, P.l);
      for (const z of [-0.1, 0.1]) { S.cyl(-0.48, 0.3, z, 0.075, 0.5, P.l, { r2: 0.062, seg: 8 }); S.torus(-0.48, 0.5, z, 0.07, 0.014, M.rust, { rx: Math.PI / 2, n: 10, seg: 4 }); S.cyl(-0.48, 0.8, z, 0.085, 0.045, M.black, { seg: 8 }); S.cyl(-0.48, 0.845, z, 0.058, 0.008, M.orange, { seg: 8 }); }
      S.rod([-0.08, 0.78, 0], [-0.08, 1.12, 0], 0.012, M.black); S.box(-0.14, 0.86, 0.0, 0.14, 0.2, 0.006, M.team, { b: 0, anim: [5, 0, 0] }); S.ball(-0.08, 1.13, 0, 0.02, M.redG, { seg: 6, rows: 4 });
      S.cyl(-0.76, 0.3, 0, 0.17, 0.1, P.h, { seg: 8 }); S.cyl(-0.76, 0.4, 0, 0.12, 0.03, P.m, { seg: 8 }); for (const s of [-1, 1]) { S.rod([-0.76, 0.42, s * 0.06], [-1.18, 0.44, s * 0.06], 0.03, P.l); }
      const T = a.part('turret', [0.68, 0.3, 0]);
      T.cyl(0, 0, 0, 0.21, 0.08, P.l, { seg: 8 }); T.prism([[-0.2, -0.17], [0.06, -0.19], [0.2, -0.08], [0.2, 0.08], [0.06, 0.19], [-0.2, 0.17]], 0.07, 0.1, P.h, { tx: 0.8, tz: 0.8 });
      T.box(-0.1, 0.17, 0, 0.1, 0.02, 0.12, M.team, { b: 0 }); T.box(0.17, 0.12, 0, 0.012, 0.025, 0.16, M.redG, { b: 0 });
      for (const s of [-1, 1]) gun(T, 0.14, 0.15, s * 0.065, 0.36, 0.034, P.l);
      a.muzzle = [1.18, 0.38];
    },
    e_zeppelin(a) {
      const S = a.body, P = DM, m = mat('#4a463c', 0.62, 0.45, 0, 0, 10);
      const rib = (x) => 0.462 * Math.sqrt(Math.max(0, 1 - (x / 1.081) * (x / 1.081)));
      S.ball(0, 0.55, 0, 0.46, m, { sx: 2.35, sz: 1.05, seg: 22, rows: 14 });
      for (const x of [-0.6, -0.2, 0.0, 0.6]) S.torus(x, 0.55, 0, rib(x), 0.02, P.l, { ry: Math.PI / 2, n: 16, seg: 3 });
      S.torus(0.3, 0.55, 0, rib(0.3), 0.042, M.team, { ry: Math.PI / 2, n: 24, seg: 4 });
      S.box(0, 0.99, 0, 1.4, 0.05, 0.14, P.l); rivets(S, -0.6, 0.6, 1.02, 0, 0.08);
      S.box(0.0, 0.07, 0, 1.3, 0.05, 0.1, P.l);
      S.cone(1.14, 0.55, 0, 0.12, 0.34, P.l, { axis: 'x', seg: 6 }); for (let i = 0; i < 4; i++) S.cone(1.0, 0.55 + Math.cos(i * 1.571) * 0.1, Math.sin(i * 1.571) * 0.1, 0.02, 0.26, M.metal, { axis: 'x', seg: 4 });
      S.ball(0.82, 0.62, 0, 0.026, M.redG, { seg: 6, rows: 4 });
      for (const s of [-1, 1]) {
        S.box(-0.92, 0.53, s * 0.36, 0.34, 0.035, 0.32, P.l, { ry: s * 0.25 }); S.box(-1.0, 0.54, s * 0.5, 0.18, 0.045, 0.08, M.team);
        S.box(-0.95, 0.4, s * 0.0, 0.34, 0.035, 0.3, P.m, { ry: 0, rx: s * 1.4 });
        S.rod([-0.1, 0.4, s * 0.4], [-0.1, 0.3, s * 0.66], 0.03, P.l); S.rod([0.2, 0.38, s * 0.4], [0.2, 0.3, s * 0.66], 0.03, P.l);
        S.cyl(-0.1, 0.3, s * 0.68, 0.085, 0.34, P.m, { axis: 'x', r2: 0.07, seg: 10 }); S.cyl(0.07, 0.3, s * 0.68, 0.045, 0.02, M.black, { axis: 'x' });
        for (const q of [0, 1.05, 2.1]) S.box(-0.29, 0.3, s * 0.68, 0.012, 0.32, 0.034, M.metal, { b: 0, rx: q }); S.torus(-0.29, 0.3, s * 0.68, 0.16, 0.006, M.black, { ry: Math.PI / 2, n: 20, seg: 3 });
        S.cyl(-0.28, 0.3, s * 0.68, 0.022, 0.03, M.orange, { axis: 'x', seg: 6 });
        S.ball(0.56, 0.2, s * 0.35, 0.05, P.l, { seg: 8, rows: 6 }); S.cyl(0.62, 0.2, s * 0.35, 0.012, 0.1, M.gun, { axis: 'x' }); S.ball(0.52, 0.22, s * 0.36, 0.02, M.redG, { seg: 5, rows: 4 });
        S.rod([-0.6, 0.12, s * 0.1], [-0.6, 0.55 - 0.1, s * 0.4], 0.008, M.rubber);
      }
      S.box(-0.95, 0.88, 0, 0.34, 0.34, 0.035, M.team, { rz: 0.35 }); S.box(-0.9, 0.2, 0, 0.3, 0.3, 0.035, P.l, { rz: -0.35 }); S.box(-1.0, 0.7, 0, 0.1, 0.36, 0.02, P.l, { rz: 0.0, b: 0 });
      S.prism([[-0.44, -0.15], [0.32, -0.15], [0.5, 0], [0.32, 0.15], [-0.44, 0.15]], -0.04, 0.16, P.m, { tx: 1.0 });
      S.prism([[-0.44, -0.15], [0.32, -0.15], [0.5, 0], [0.32, 0.15], [-0.44, 0.15]], 0.12, 0.04, P.h, { tx: 1.04 });
      for (let x = -0.34; x <= 0.24; x += 0.135) for (const s of [-1, 1]) { S.box(x, 0.02, s * 0.155, 0.06, 0.04, 0.008, M.warm, { b: 0 }); }
      S.box(0.51, 0.04, 0, 0.012, 0.04, 0.12, M.redG, { b: 0 });
      for (const x of [-0.2, 0.0, 0.2]) { S.cyl(x, -0.2, 0, 0.032, 0.14, M.gun, { seg: 6 }); S.cone(x, -0.28, 0, 0.032, 0.09, M.red, { rx: Math.PI, seg: 6 }); S.rod([x, -0.04, 0], [x, -0.08, 0], 0.006, M.black); }
      S.box(-0.1, -0.075, 0, 0.7, 0.03, 0.1, P.l);
      for (let i = 0; i < 4; i += 2) S.torus(-0.4 + i * 0.26, 0.06 - Math.sin(i / 3 * Math.PI) * 0.0, 0.17, 0.035, 0.008, M.gun, { rx: i & 1 ? 0.9 : 0, seg: 4, n: 8 });
      gun(S, 0.3, 0.03, 0, 0.3, 0.025);
      a.muzzle = [0.6, 0.03];
    },
  });

  // ---------------------------------------------------------------- nation special troops and champions
  Object.assign(UNIT, {
    u_ridgeback(a) {
      const S = a.body;
      for (const s of [-1, 1]) {
        const an = [s < 0 ? 1 : 2, 0, 0.58], z = s * 0.24;
        S.rod([0, 0.6, z], [-0.19, 0.36, z], 0.06, M.steelD, { anim: an, seg: 8 }); S.rod([-0.19, 0.36, z], [0.05, 0.08, z], 0.042, M.steel, { anim: an, seg: 8 });
        S.ball(-0.19, 0.36, z, 0.065, M.gun, { anim: an }); S.box(0.08, 0, z, 0.27, 0.07, 0.15, M.ironD, { anim: an }); S.rod([-0.05, 0.55, z], [-0.14, 0.22, z], 0.016, M.metal, { anim: an });
      }
      S.box(-0.02, 0.54, 0, 0.22, 0.14, 0.4, M.gun);
      const T = a.part('turret', [0, 0.66, 0]);
      T.prism([[-0.3, -0.17], [0.16, -0.17], [0.3, -0.07], [0.3, 0.07], [0.16, 0.17], [-0.3, 0.17]], 0, 0.22, M.steel, { tx: 0.78, tz: 0.82 });
      T.box(0.25, 0.09, 0, 0.05, 0.05, 0.16, M.glass); T.box(-0.14, 0.215, 0, 0.16, 0.022, 0.26, M.team);
      for (const s of [-1, 1]) { T.box(0, 0.03, s * 0.23, 0.24, 0.12, 0.09, M.steelD); gun(T, 0.1, 0.09, s * 0.23, 0.4, 0.022); T.box(-0.08, 0.15, s * 0.23, 0.12, 0.05, 0.07, M.olive); }
      antenna(T, -0.24, 0.2, 0.1, 0.3); hatch(T, -0.05, 0.22, -0.07, 0.06);
      a.muzzle = [0.55, 0.76];
    },
    u_cinder(a) {
      const S = a.body;
      S.prism(hullShape(1.08, 0.72), 0.0, 0.12, M.rubber, { tx: 1.04 });
      S.prism(hullShape(0.98, 0.58), 0.12, 0.13, M.steel, { tx: 0.85 });
      for (const s of [-1, 1]) { S.cyl(-0.38, 0.33, s * 0.2, 0.15, 0.07, M.steelD, { axis: 'x', seg: 18 }); S.torus(-0.42, 0.33, s * 0.2, 0.15, 0.022, M.gun, { ry: Math.PI / 2 }); S.cyl(-0.08, 0.3, s * 0.2, 0.075, 0.3, M.red, { axis: 'x', seg: 12 }); S.cyl(-0.08, 0.3, s * 0.2, 0.08, 0.04, M.yellow, { axis: 'x', seg: 12 }); S.box(0.1, 0.13, s * 0.31, 0.4, 0.04, 0.012, M.team, { b: 0 }); }
      const T = a.part('turret', [0.12, 0.25, 0]);
      T.cyl(0, 0, 0, 0.14, 0.1, M.steelL, { seg: 10 }); T.box(-0.02, 0.09, 0, 0.16, 0.05, 0.18, M.team);
      for (const s of [-1, 1]) { T.rod([0.08, 0.05, s * 0.06], [0.42, 0.05, s * 0.06], 0.026, M.ironD, { seg: 8 }); T.cyl(0.44, 0.05, s * 0.06, 0.04, 0.06, M.gun, { axis: 'x' }); T.ball(0.475, 0.05, s * 0.06, 0.018, M.orange); }
      a.muzzle = [0.6, 0.31];
    },
    u_aegis(a) {
      const S = a.body; tracks(S, 1.02, 0.3, 0.19, 0.19);
      S.prism([[-0.5, -0.24], [0.34, -0.24], [0.5, -0.12], [0.5, 0.12], [0.34, 0.24], [-0.5, 0.24]], 0.14, 0.18, M.steel, { tx: 0.9 });
      S.box(0.26, 0.31, 0, 0.2, 0.13, 0.32, M.steelL, { b: 0.04 }); S.box(0.365, 0.35, 0, 0.012, 0.05, 0.24, M.glass, { b: 0 });
      S.cyl(-0.18, 0.32, 0, 0.22, 0.1, M.steelD, { seg: 18 }); S.cyl(-0.18, 0.42, 0, 0.08, 0.2, M.gun);
      for (const s of [-1, 1]) { S.box(-0.05, 0.22, s * 0.36, 0.7, 0.05, 0.012, M.team, { b: 0 }); S.rod([-0.45, 0.32, s * 0.2], [-0.2, 0.6, s * 0.06], 0.014, M.copper); }
      const D = a.part('spin', [-0.18, 0.68, 0], { speed: 1.4 });
      D.torus(0, 0, 0, 0.25, 0.03, M.steelL, { rx: Math.PI / 2 }); D.torus(0, 0.012, 0, 0.18, 0.012, M.cyan, { rx: Math.PI / 2 }); D.ball(0, 0, 0, 0.09, M.cyan, { sy: 0.7 });
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4; D.rod([0, -0.04, 0], [Math.cos(an) * 0.25, 0, Math.sin(an) * 0.25], 0.012, M.gun); D.box(Math.cos(an) * 0.26, -0.03, Math.sin(an) * 0.26, 0.06, 0.09, 0.06, M.steelD, { ry: -an }); }
      lights(S, 0.51, 0.22, 0.1); a.muzzle = [0.4, 0.5];
    },
    u_ram(a) {
      const S = a.body; tracks(S, 1.1, 0.33, 0.24, 0.22);
      S.box(-0.08, 0.17, 0, 0.82, 0.2, 0.46, M.iron, { b: 0.05 });
      S.prism([[-0.42, -0.2], [-0.02, -0.2], [-0.02, 0.2], [-0.42, 0.2]], 0.36, 0.3, M.ironD, { tx: 0.8 }); S.box(-0.03, 0.52, 0, 0.02, 0.06, 0.26, M.glass, { b: 0 });
      S.box(-0.22, 0.655, 0, 0.24, 0.025, 0.3, M.team); pipes(S, -0.46, 0.36, 0.16, 0.34);
      S.box(0.28, 0.33, 0, 0.3, 0.1, 0.36, M.rust);
      for (const s of [-1, 1]) { S.rod([0.05, 0.28, s * 0.47], [0.66, 0.2, s * 0.47], 0.04, M.gun); S.rod([0.2, 0.45, s * 0.2], [0.62, 0.3, s * 0.2], 0.022, M.metal); rivets(S, -0.4, 0.2, 0.37, s * 0.235); }
      for (let i = -2; i <= 2; i++) { const z = i * 0.22; S.box(0.72 - Math.abs(i) * 0.012, 0.02, z, 0.09, 0.4, 0.23, M.ironD, { b: 0.015, ry: -i * 0.07 }); S.cone(0.8 - Math.abs(i) * 0.02, 0.17, z, 0.04, 0.16, M.metal, { rz: -Math.PI / 2 }); S.box(0.775 - Math.abs(i) * 0.015, 0.02, z, 0.02, 0.05, 0.22, M.metal, { b: 0 }); }
      S.box(0.745, 0.33, 0, 0.012, 0.06, 0.9, M.yellow, { b: 0 });
      a.muzzle = [0.85, 0.3];
    },
    u_dustraider(a) {
      const S = a.body; wheels(S, [-0.34, 0.34], 0.3, 0.14, 0.12);
      S.prism([[-0.46, -0.17], [0.16, -0.18], [0.52, -0.08], [0.52, 0.08], [0.16, 0.18], [-0.46, 0.17]], 0.14, 0.1, M.tan, { tx: 0.88 });
      for (const s of [-1, 1]) { S.rod([0.14, 0.24, s * 0.17], [-0.02, 0.47, s * 0.14], 0.016, M.gun); S.rod([-0.02, 0.47, s * 0.14], [-0.36, 0.45, s * 0.14], 0.016, M.gun); S.rod([-0.36, 0.45, s * 0.14], [-0.44, 0.24, s * 0.17], 0.016, M.gun); S.box(-0.05, 0.2, s * 0.19, 0.4, 0.045, 0.012, M.team, { b: 0 }); S.cyl(-0.47, 0.23, s * 0.09, 0.055, 0.13, M.rust, { seg: 10 }); }
      S.rod([-0.02, 0.47, -0.14], [-0.02, 0.47, 0.14], 0.014, M.gun); S.box(-0.14, 0.24, 0.07, 0.1, 0.16, 0.1, M.olive); S.ball(-0.14, 0.44, 0.07, 0.05, M.tan);
      const T = a.part('turret', [-0.26, 0.48, 0]);
      T.cyl(0, -0.04, 0, 0.05, 0.08, M.gun); T.box(0, 0.03, 0, 0.3, 0.11, 0.26, M.ironD);
      for (const z of [-0.08, 0, 0.08]) for (const y of [0.06, 0.115]) { T.cyl(0.16, y, z, 0.022, 0.02, M.black, { axis: 'x' }); T.ball(0.17, y, z, 0.014, M.red); }
      lights(S, 0.5, 0.21, 0.07); a.muzzle = [0.1, 0.55];
    },
    u_frost(a) {
      const S = a.body; tracks(S, 1.0, 0.29, 0.19, 0.19);
      S.prism([[-0.48, -0.22], [0.3, -0.23], [0.5, -0.11], [0.5, 0.11], [0.3, 0.23], [-0.48, 0.22]], 0.13, 0.17, M.frost, { tx: 0.88 });
      for (const s of [-1, 1]) { S.cyl(-0.3, 0.37, s * 0.13, 0.095, 0.34, M.white, { axis: 'x', seg: 14 }); S.torus(-0.36, 0.37, s * 0.13, 0.097, 0.012, M.ironD, { ry: Math.PI / 2 }); S.torus(-0.23, 0.37, s * 0.13, 0.097, 0.012, M.ironD, { ry: Math.PI / 2 }); S.box(-0.02, 0.2, s * 0.355, 0.7, 0.05, 0.012, M.team, { b: 0 }); S.rod([-0.14, 0.38, s * 0.13], [0.14, 0.38, s * 0.06], 0.022, M.rubber); }
      const T = a.part('turret', [0.14, 0.3, 0]);
      T.cyl(0, 0, 0, 0.17, 0.12, M.frost, { seg: 10 }); T.box(-0.05, 0.11, 0, 0.14, 0.03, 0.2, M.team);
      T.rod([0.1, 0.07, 0], [0.46, 0.07, 0], 0.05, M.ironD, { r2: 0.04, seg: 10 }); for (let i = 0; i < 4; i++) T.torus(0.2 + i * 0.065, 0.07, 0, 0.062, 0.01, M.ice, { ry: Math.PI / 2 }); T.cyl(0.49, 0.07, 0, 0.06, 0.06, M.metal, { axis: 'x' }); T.ball(0.525, 0.07, 0, 0.032, M.ice);
      lights(S, 0.49, 0.2, 0.1); a.muzzle = [0.68, 0.37];
    },
  });

  // ---------------------------------------------------------------- Iron Dominion ground armour (savage, riveted, predatory)
  const eSpikes = (S, x0, x1, y, z, n, h, m) => { for (let i = 0; i < n; i++) S.cone(x0 + (x1 - x0) * i / Math.max(1, n - 1), y, z, 0.013, h * (0.8 + hash(i, 5) * 0.4), m || M.metal, { seg: 4 }); };
  function eSkirt(S, x0, x1, z, y, h, n, seed) {
    const st = (x1 - x0) / n, o = z > 0 ? 0.017 : -0.017;
    for (let i = 0; i < n; i++) {
      const hh = h * (i % 3 === 1 ? 0.8 : 1), cx = x0 + st * (i + 0.5);
      S.box(cx, y + h - hh, z, st * 0.9, hh, 0.026, i % 4 === 2 ? M.rust : M.ironD, { b: 0, ry: (hash(i, seed) - 0.5) * 0.05 });
    }
  }
  function eStack(S, x, y, z, h, glow) {
    h *= 0.7; S.cyl(x, y, z, 0.03, h, M.ironD, { r2: 0.024, seg: 6 }); S.cyl(x, y + h * 0.5, z, 0.036, 0.02, M.rust, { seg: 6 }); S.cyl(x, y + h, z, 0.036, 0.028, M.black, { seg: 6 });
    if (glow) S.cyl(x, y + h + 0.026, z, 0.018, 0.004, M.orange, { seg: 5 });
  }
  const eChain = (S, p, q, sag) => { const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - sag, (p[2] + q[2]) / 2]; S.rod(p, m, 0.007, M.gun, { seg: 4 }); S.rod(m, q, 0.007, M.gun, { seg: 4 }); };
  const eSlit = (S, x, y, z, sx, sy, sz, o) => S.box(x, y, z, sx, sy, sz, M.redG, Object.assign({ b: 0 }, o));
  // the hull's front outline x at lateral offset z (beak nose)
  const eBeak = (xt, xs, zt, zs, z) => { const az = Math.abs(z); return az <= zt ? xt : Math.max(xs, xt - (az - zt) / (zs - zt) * (xt - xs)); };
  Object.assign(UNIT, {
    e_tank(a) {
      const S = a.body; tracks(S, 1.02, 0.29, 0.19, 0.2);
      S.prism([[-0.48, -0.23], [0.2, -0.245], [0.62, -0.04], [0.62, 0.04], [0.2, 0.245], [-0.48, 0.23]], 0.11, 0.15, M.iron, { tx: 0.86, tz: 0.8 });
      S.prism([[0.04, -0.17], [0.52, -0.035], [0.52, 0.035], [0.04, 0.17]], 0.2, 0.08, M.ironL, { tx: 0.55, tz: 0.6, dx: -0.1 });
      for (const s of [-1, 1]) {
        eSkirt(S, -0.42, 0.34, s * 0.4, 0.1, 0.17, 7, 3 + s); eSpikes(S, -0.4, 0.32, 0.27, s * 0.4, 6, 0.07);
        S.box(-0.05, 0.19, s * 0.418, 0.3, 0.035, 0.008, M.team, { b: 0 });
        eSlit(S, 0.36, 0.262, s * 0.065, 0.025, 0.012, 0.07, { rz: 0.3 });
        eStack(S, -0.47, 0.26, s * 0.14, 0.2, true);
      }
      for (const z of [-0.14, -0.07, 0, 0.07, 0.14]) S.cone(eBeak(0.62, 0.2, 0.04, 0.245, z) - 0.01, 0.15, z, 0.022, 0.09, M.metal, { rz: -Math.PI / 2, seg: 4 });
      S.box(-0.34, 0.26, 0, 0.26, 0.07, 0.34, M.ironD); for (let i = 0; i < 4; i++) S.box(-0.43 + i * 0.06, 0.33, 0, 0.02, 0.008, 0.26, M.orange, { b: 0 });
      eChain(S, [-0.49, 0.2, -0.2], [-0.49, 0.2, 0.2], 0.05); S.cyl(-0.3, 0.36, 0.0, 0.045, 0.3, M.olive, { axis: 'z', seg: 8 });
      const T = a.part('turret', [0.02, 0.28, 0]);
      T.prism([[-0.28, -0.2], [0.06, -0.23], [0.3, -0.09], [0.3, 0.09], [0.06, 0.23], [-0.28, 0.2]], 0, 0.11, M.iron, { tx: 0.82, tz: 0.78 });
      T.prism([[-0.2, -0.15], [0.05, -0.17], [0.22, -0.07], [0.22, 0.07], [0.05, 0.17], [-0.2, 0.15]], 0.11, 0.04, M.ironL, { tx: 0.7 });
      T.box(-0.32, 0.01, 0, 0.12, 0.1, 0.3, M.ironD); T.box(-0.15, 0.148, 0, 0.05, 0.012, 0.2, M.team, { b: 0 });
      T.box(0.29, 0.03, 0, 0.1, 0.11, 0.2, M.ironD); gun(T, 0.32, 0.085, 0, 0.46, 0.044, M.ironD);
      for (const s of [-1, 1]) { eSpikes(T, -0.22, 0.14, 0.11, s * 0.17, 4, 0.06); for (let i = 0; i < 3; i++) T.cyl(0.0 - i * 0.03, 0.09, s * 0.205, 0.014, 0.05, M.black, { axis: 'z', seg: 5 }); }
      T.cyl(-0.08, 0.14, -0.08, 0.07, 0.04, M.ironD, { seg: 8 }); for (const i of [0, 1, 2]) eSlit(T, -0.03, 0.17, -0.08 + (i - 1) * 0.035, 0.012, 0.012, 0.022);
      T.box(0.24, 0.11, 0.1, 0.07, 0.05, 0.06, M.gun); eSlit(T, 0.277, 0.125, 0.1, 0.006, 0.022, 0.04);
      T.rod([0.3, 0.06, 0.04], [0.5, 0.06, 0.04], 0.01, M.gun); hatch(T, -0.16, 0.148, 0.08, 0.05); antenna(T, -0.26, 0.12, 0.15, 0.32);
      a.muzzle = [0.82, 0.37];
    },
    e_apoc(a) {
      const S = a.body;
      for (const s of [-1, 1]) {
        track(S, s * 0.42, 0.52, 0.22, 0.21, 0.36); track(S, s * 0.42, 0.52, 0.22, 0.21, -0.36); S.box(0, 0.23, s * 0.42, 1.3, 0.09, 0.25, M.ironD, { b: 0.04 });
        eSkirt(S, -0.7, 0.7, s * 0.545, 0.1, 0.22, 11, 6 + s); eSpikes(S, -0.68, 0.68, 0.32, s * 0.5, 9, 0.09); S.box(0, 0.2, s * 0.562, 0.6, 0.045, 0.008, M.team, { b: 0 });
        eSlit(S, 0.5, 0.36, s * 0.07, 0.03, 0.014, 0.09, { rz: 0.3 }); eStack(S, -0.66, 0.3, s * 0.17, 0.3, true); eStack(S, -0.5, 0.46, s * 0.3, 0.2, true);
      }
      S.prism([[-0.62, -0.31], [0.4, -0.34], [0.8, -0.06], [0.8, 0.06], [0.4, 0.34], [-0.62, 0.31]], 0.16, 0.2, M.iron, { tx: 0.86, tz: 0.8 });
      S.prism([[0.1, -0.24], [0.66, -0.05], [0.66, 0.05], [0.1, 0.24]], 0.32, 0.08, M.ironL, { tx: 0.55, tz: 0.6, dx: -0.12 });
      S.prism([[0.4, -0.28], [0.82, -0.1], [0.82, 0.1], [0.4, 0.28]], 0.1, 0.16, M.rust, { tx: 0.85 });
      for (const z of [-0.2, -0.1, 0, 0.1, 0.2]) S.cone(eBeak(0.8, 0.4, 0.06, 0.34, z) - 0.01, 0.2, z, 0.028, 0.13, M.metal, { rz: -Math.PI / 2, seg: 4 });
      S.box(-0.52, 0.35, 0, 0.2, 0.12, 0.44, M.ironD); for (let i = 0; i < 4; i++) S.box(-0.6 + i * 0.05, 0.47, 0, 0.018, 0.008, 0.36, M.orange, { b: 0 });
      stowage(S, -0.34, 0.5, 0, 9); eChain(S, [-0.64, 0.3, -0.28], [-0.64, 0.3, 0.28], 0.07);
      const T = a.part('turret', [-0.02, 0.36, 0]);
      T.prism([[-0.36, -0.26], [0.08, -0.34], [0.36, -0.16], [0.36, 0.16], [0.08, 0.34], [-0.36, 0.26]], 0, 0.17, M.iron, { tx: 0.82, tz: 0.76 });
      T.prism([[-0.26, -0.2], [0.06, -0.26], [0.26, -0.11], [0.26, 0.11], [0.06, 0.26], [-0.26, 0.2]], 0.17, 0.045, M.ironL, { tx: 0.7 });
      T.box(-0.2, 0.205, 0, 0.06, 0.022, 0.26, M.team, { b: 0 }); T.box(0.34, 0.06, 0, 0.12, 0.13, 0.36, M.ironD);
      for (const s of [-1, 1]) {
        gun(T, 0.36, 0.125, s * 0.105, 0.56, 0.048, M.ironD); T.box(-0.14, 0.1, s * 0.34, 0.3, 0.17, 0.14, M.ironD);
        for (let i = 0; i < 3; i++) T.cyl(0.015, 0.19, s * (0.3 + i * 0.038), 0.017, 0.012, M.red, { axis: 'x' });
        T.rod([-0.3, 0.16, s * 0.24], [-0.36, 0.36, s * 0.32], 0.018, M.metal, { r2: 0.004 }); T.rod([-0.1, 0.17, s * 0.28], [-0.12, 0.33, s * 0.34], 0.014, M.metal, { r2: 0.003 });
        eSlit(T, 0.37, 0.19, s * 0.2, 0.01, 0.014, 0.08);
      }
      hatch(T, -0.08, 0.215, 0.1, 0.09); T.cyl(-0.08, 0.215, -0.11, 0.07, 0.05, M.ironD, { seg: 8 }); for (const i of [0, 1, 2, 3]) eSlit(T, -0.015, 0.25, -0.11 + (i - 1.5) * 0.035, 0.01, 0.012, 0.022);
      antenna(T, -0.34, 0.2, -0.2, 0.42); antenna(T, -0.34, 0.2, 0.2, 0.3);
      a.muzzle = [0.98, 0.49];
    },
    e_harvester(a) {
      const S = a.body; wheels(S, [-0.4, -0.06, 0.4], 0.31, 0.15, 0.13);
      S.box(-0.12, 0.17, 0, 0.82, 0.1, 0.48, M.ironD);
      for (const s of [-1, 1]) {
        S.box(-0.17, 0.27, s * 0.27, 0.68, 0.27, 0.06, M.rust); S.box(-0.17, 0.52, s * 0.29, 0.7, 0.04, 0.04, M.ironD, { rx: s * 0.4, b: 0 }); eSpikes(S, -0.5, 0.15, 0.55, s * 0.3, 8, 0.1);
        for (let i = 0; i < 3; i++) S.box(-0.42 + i * 0.25, 0.27, s * 0.305, 0.05, 0.27, 0.015, M.ironD, { b: 0 });
        S.box(-0.3, 0.38, s * 0.312, 0.34, 0.035, 0.008, M.team, { b: 0 }); eStack(S, 0.18, 0.4, s * 0.2, 0.34, true);
      }
      for (const x of [-0.51, 0.17]) S.box(x, 0.27, 0, 0.055, 0.25, 0.52, M.rust);
      for (let i = 0; i < 12; i++) S.ico(-0.4 + hash(i, 7) * 0.48, 0.36 + hash(i, 8) * 0.1, (hash(i, 9) - 0.5) * 0.36, 0.08, i & 1 ? M.ore : M.ore2, { rx: i, ry: i * 2 });
      S.prism([[0.22, -0.23], [0.52, -0.2], [0.62, -0.08], [0.62, 0.08], [0.52, 0.2], [0.22, 0.23]], 0.2, 0.32, M.iron, { tx: 0.8 });
      S.box(0.585, 0.37, 0, 0.02, 0.045, 0.3, M.orange, { b: 0, rz: 0.2 }); S.box(0.37, 0.51, 0, 0.14, 0.03, 0.24, M.team, { b: 0 });
      S.box(0.58, 0.12, 0, 0.07, 0.15, 0.56, M.ironD); for (let i = -3; i <= 3; i++) S.cone(0.64, 0.17, i * 0.08, 0.03, 0.15, M.metal, { rz: -Math.PI / 2, seg: 5 });
      eChain(S, [-0.53, 0.3, -0.2], [-0.53, 0.3, 0.2], 0.06); lights(S, 0.62, 0.22, 0.19);
      const T = a.part('turret', [0.34, 0.55, 0]); T.cyl(0, 0, 0, 0.1, 0.07, M.ironD); T.box(0, 0.05, 0, 0.14, 0.08, 0.13, M.iron); T.box(0.075, 0.03, 0, 0.03, 0.1, 0.22, M.ironD); gun(T, 0.06, 0.09, 0, 0.26, 0.018);
      a.muzzle = [0.34, 0.66];
    },
    e_mcv(a) {
      const S = a.body; tracks(S, 1.55, 0.42, 0.26, 0.27);
      for (const s of [-1, 1]) { eSkirt(S, -0.72, 0.62, s * 0.575, 0.12, 0.26, 10, 11 + s); eSpikes(S, -0.7, 0.6, 0.38, s * 0.575, 9, 0.1); eSlit(S, 0.79, 0.63, s * 0.08, 0.02, 0.014, 0.1, { rz: 0.25 }); }
      S.box(0, 0.17, 0, 1.5, 0.2, 0.62, M.ironD);
      S.box(-0.3, 0.37, 0, 0.8, 0.34, 0.76, M.iron, { b: 0.04 }); S.box(-0.4, 0.71, 0, 0.5, 0.22, 0.56, M.rust);
      for (const s of [-1, 1]) {
        S.box(-0.3, 0.46, s * 0.39, 0.66, 0.08, 0.014, M.team, { b: 0 }); for (let i = 0; i < 5; i++) S.box(-0.6 + i * 0.15, 0.38, s * 0.388, 0.04, 0.3, 0.012, M.ironD, { b: 0 });
        eStack(S, -0.66, 0.93, s * 0.18, 0.36, true); eSpikes(S, -0.6, -0.2, 0.93, s * 0.28, 5, 0.09);
      }
      S.rod([-0.15, 0.93, 0], [0.34, 1.14, 0], 0.045, M.yellow); S.rod([0.34, 1.14, 0], [0.34, 0.82, 0], 0.008, M.black); S.ball(0.34, 0.82, 0, 0.03, M.ironD, { seg: 6, rows: 4 });
      S.prism([[0.26, -0.37], [0.64, -0.35], [0.88, -0.06], [0.88, 0.06], [0.64, 0.35], [0.26, 0.37]], 0.37, 0.38, M.iron, { tx: 0.8 });
      S.box(0.46, 0.75, 0, 0.12, 0.03, 0.3, M.team, { b: 0 });
      for (const z of [-0.2, -0.1, 0, 0.1, 0.2]) S.cone(eBeak(0.88, 0.64, 0.06, 0.35, z) - 0.01, 0.46, z, 0.03, 0.15, M.metal, { rz: -Math.PI / 2, seg: 4 });
      stowage(S, 0.02, 0.93, 0.1, 4); eChain(S, [-0.72, 0.3, -0.3], [-0.72, 0.3, 0.3], 0.08);
    },
    e_teslatank(a) {
      const S = a.body; tracks(S, 0.96, 0.28, 0.18, 0.18);
      S.prism([[-0.46, -0.21], [0.2, -0.22], [0.56, -0.04], [0.56, 0.04], [0.2, 0.22], [-0.46, 0.21]], 0.1, 0.15, M.iron, { tx: 0.86, tz: 0.8 });
      for (const s of [-1, 1]) {
        eSkirt(S, -0.4, 0.3, s * 0.385, 0.09, 0.17, 6, 51 + s); eSpikes(S, -0.38, 0.28, 0.26, s * 0.385, 5, 0.07); S.box(-0.05, 0.18, s * 0.402, 0.26, 0.03, 0.008, M.team, { b: 0 });
        for (let i = 0; i < 3; i++) S.torus(0.3, 0.3, s * 0.28, 0.05 - i * 0.006, 0.012, M.copper, { ry: Math.PI / 2, seg: 5, n: 12 });
        eSlit(S, 0.34, 0.245, s * 0.06, 0.025, 0.012, 0.06, { rz: 0.3 }); eStack(S, -0.42, 0.25, s * 0.14, 0.2, true);
        S.rod([0.05, 0.25, s * 0.16], [0.2, 0.34, s * 0.12], 0.014, M.metal); S.ball(0.2, 0.34, s * 0.12, 0.022, M.cyan, { seg: 6, rows: 4 });
      }
      S.box(-0.3, 0.25, 0, 0.26, 0.06, 0.34, M.ironD); for (let i = 0; i < 4; i++) S.box(-0.38 + i * 0.06, 0.31, 0, 0.02, 0.008, 0.26, M.orange, { b: 0 });
      for (const z of [-0.12, -0.04, 0.04, 0.12]) S.cone(eBeak(0.56, 0.2, 0.04, 0.22, z) - 0.01, 0.14, z, 0.02, 0.08, M.metal, { rz: -Math.PI / 2, seg: 4 });
      eChain(S, [-0.47, 0.2, -0.18], [-0.47, 0.2, 0.18], 0.05);
      const T = a.part('turret', [-0.08, 0.28, 0]);
      T.prism([[-0.2, -0.17], [0.05, -0.2], [0.22, -0.08], [0.22, 0.08], [0.05, 0.2], [-0.2, 0.17]], 0, 0.09, M.ironD, { tx: 0.8 }); T.box(-0.02, 0.09, 0, 0.1, 0.02, 0.2, M.team, { b: 0 });
      T.cyl(0, 0.09, 0, 0.05, 0.36, M.gun, { seg: 8 });
      for (let i = 0; i < 4; i++) T.torus(0, 0.17 + i * 0.075, 0, 0.12 - i * 0.016, 0.024, M.copper, { rx: Math.PI / 2, seg: 5, n: 14 });
      T.ball(0, 0.54, 0, 0.09, M.metal, { seg: 8, rows: 6 }); T.torus(0, 0.54, 0, 0.1, 0.012, M.cyan, { rx: Math.PI / 2, seg: 5, n: 14 });
      for (let i = 0; i < 4; i++) { const t = i * TAU / 4 + 0.78, c = Math.cos(t), z = Math.sin(t); T.rod([c * 0.1, 0.1, z * 0.1], [c * 0.2, 0.32, z * 0.2], 0.016, M.metal, { r2: 0.008 }); T.cone(c * 0.2, 0.32, z * 0.2, 0.014, 0.1, M.cyan, { seg: 4 }); }
      a.muzzle = [0.05, 0.81];
    },
    e_flaktrak(a) {
      const S = a.body; track(S, -0.26, 0.56, 0.17, 0.15, -0.18); track(S, 0.26, 0.56, 0.17, 0.15, -0.18); wheels(S, [0.34], 0.27, 0.12, 0.11);
      S.box(-0.14, 0.13, 0, 0.62, 0.17, 0.44, M.iron, { b: 0.04 });
      S.prism([[0.14, -0.2], [0.4, -0.2], [0.56, -0.05], [0.56, 0.05], [0.4, 0.2], [0.14, 0.2]], 0.17, 0.24, M.iron, { tx: 0.76 });
      for (const s of [-1, 1]) {
        S.box(-0.16, 0.3, s * 0.21, 0.56, 0.09, 0.035, M.ironD); S.box(-0.16, 0.22, s * 0.224, 0.4, 0.05, 0.01, M.team, { b: 0 }); eSpikes(S, -0.4, 0.06, 0.39, s * 0.21, 5, 0.07);
        S.cyl(-0.22, 0.27, s * 0.235, 0.05, 0.02, M.ironD, { axis: 'z', seg: 8 }); eSlit(S, 0.5, 0.31, s * 0.06, 0.02, 0.012, 0.07, { rz: 0.3 }); eStack(S, -0.43, 0.3, s * 0.15, 0.2, true);
      }
      for (const z of [-0.1, 0, 0.1]) S.cone(0.55, 0.2, z, 0.026, 0.1, M.metal, { rz: -Math.PI / 2, seg: 4 });
      const T = a.part('turret', [-0.2, 0.31, 0]);
      T.cyl(0, 0, 0, 0.13, 0.08, M.ironD, { seg: 8 }); T.box(-0.04, 0.08, 0, 0.18, 0.13, 0.22, M.iron); T.box(-0.12, 0.2, 0, 0.04, 0.025, 0.23, M.team, { b: 0 });
      T.box(0.07, 0.07, 0, 0.03, 0.15, 0.3, M.ironD);
      for (const s of [-1, 1]) { T.rod([0.02, 0.14, s * 0.07], [0.34, 0.33, s * 0.07], 0.024, M.gun); T.rod([0.3, 0.306, s * 0.07], [0.37, 0.348, s * 0.07], 0.038, M.ironD); T.cyl(-0.05, 0.1, s * 0.15, 0.05, 0.1, M.brass, { axis: 'x', seg: 6 }); }
      eSlit(T, 0.066, 0.18, 0, 0.012, 0.015, 0.1);
      a.muzzle = [0.36, 0.66];
    },
    e_v3(a) {
      const S = a.body; wheels(S, [-0.4, -0.08, 0.38], 0.25, 0.13, 0.12);
      S.box(-0.03, 0.16, 0, 1.04, 0.11, 0.4, M.ironD);
      S.prism([[0.28, -0.2], [0.46, -0.19], [0.58, -0.06], [0.58, 0.06], [0.46, 0.19], [0.28, 0.2]], 0.2, 0.28, M.iron, { tx: 0.8 }); S.box(0.54, 0.36, 0, 0.02, 0.045, 0.28, M.orange, { b: 0, rz: 0.2 }); S.box(0.4, 0.5, 0, 0.08, 0.025, 0.2, M.team, { b: 0 });
      eSlit(S, 0.6, 0.15, 0, 0.012, 0.02, 0.2); for (const z of [-0.14, 0.14]) S.cone(0.6, 0.12, z, 0.024, 0.11, M.metal, { rz: -Math.PI / 2, seg: 4 });
      for (const s of [-1, 1]) { S.rod([-0.45, 0.28, s * 0.13], [0.16, 0.55, s * 0.13], 0.025, M.gun); S.rod([-0.14, 0.27, s * 0.14], [-0.1, 0.42, s * 0.13], 0.02, M.metal); S.rod([-0.3, 0.26, s * 0.22], [-0.3, 0.46, s * 0.2], 0.012, M.metal); eStack(S, 0.22, 0.26, s * 0.19, 0.3, true); }
      S.rod([-0.5, 0.39, 0], [0.18, 0.69, 0], 0.095, M.ironD, { seg: 10 });
      S.rod([-0.2, 0.522, 0], [-0.1, 0.567, 0], 0.099, M.team, { seg: 10 }); S.rod([0.0, 0.6, 0], [0.04, 0.62, 0], 0.1, M.rust, { seg: 10 });
      S.rod([0.18, 0.69, 0], [0.31, 0.747, 0], 0.096, M.red, { r2: 0.045, seg: 10 }); S.rod([0.31, 0.747, 0], [0.42, 0.796, 0], 0.045, M.orange, { r2: 0.002, seg: 6 });
      for (const s of [-1, 1]) S.box(-0.46, 0.37, s * 0.12, 0.13, 0.015, 0.1, M.ironD, { rz: 0.42 });
      S.box(-0.46, 0.45, 0, 0.13, 0.11, 0.015, M.ironD, { rz: 0.42 }); lights(S, 0.53, 0.3, 0.16);
      a.muzzle = [0.2, 0.75];
    },
    u_ram(a) {
      const S = a.body; tracks(S, 1.1, 0.33, 0.24, 0.22);
      S.box(-0.08, 0.17, 0, 0.82, 0.2, 0.46, M.iron, { b: 0.04 });
      for (const s of [-1, 1]) { eSkirt(S, -0.5, 0.4, s * 0.455, 0.1, 0.23, 8, 21 + s); eSpikes(S, -0.48, 0.38, 0.33, s * 0.455, 7, 0.09); eSlit(S, -0.01, 0.52, s * 0.07, 0.02, 0.014, 0.08); eStack(S, -0.46, 0.36, s * 0.16, 0.34, true); }
      S.prism([[-0.42, -0.2], [-0.02, -0.22], [0.04, -0.1], [0.04, 0.1], [-0.02, 0.22], [-0.42, 0.2]], 0.36, 0.3, M.ironD, { tx: 0.8 }); S.box(-0.03, 0.52, 0, 0.02, 0.06, 0.26, M.orange, { b: 0 });
      S.box(-0.22, 0.655, 0, 0.12, 0.025, 0.2, M.team, { b: 0 });
      S.box(0.28, 0.33, 0, 0.3, 0.1, 0.36, M.rust);
      for (const s of [-1, 1]) { S.rod([0.05, 0.28, s * 0.5], [0.66, 0.2, s * 0.5], 0.04, M.gun); S.rod([0.2, 0.45, s * 0.2], [0.62, 0.3, s * 0.2], 0.022, M.metal); }
      for (let i = -2; i <= 2; i++) { const z = i * 0.22; S.box(0.72 - Math.abs(i) * 0.012, 0.02, z, 0.09, 0.4, 0.23, M.ironD, { b: 0.015, ry: -i * 0.07 }); S.cone(0.8 - Math.abs(i) * 0.02, 0.17, z, 0.045, 0.2, M.metal, { rz: -Math.PI / 2, seg: 5 }); S.box(0.775 - Math.abs(i) * 0.015, 0.02, z, 0.02, 0.05, 0.22, M.metal, { b: 0 }); }
      S.box(0.745, 0.33, 0, 0.012, 0.06, 0.9, M.yellow, { b: 0 }); eSpikes(S, 0.7, 0.7, 0.42, 0, 1, 0.1); for (const z of [-0.4, -0.2, 0, 0.2, 0.4]) S.cone(0.72, 0.42, z, 0.02, 0.1, M.metal, { seg: 4 });
      eChain(S, [-0.5, 0.3, -0.2], [-0.5, 0.3, 0.2], 0.06);
      a.muzzle = [0.85, 0.3];
    },
    u_dustraider(a) {
      const S = a.body; wheels(S, [-0.34, 0.34], 0.3, 0.14, 0.12);
      S.prism([[-0.46, -0.17], [0.16, -0.18], [0.56, -0.05], [0.56, 0.05], [0.16, 0.18], [-0.46, 0.17]], 0.14, 0.1, M.tan, { tx: 0.88 });
      for (const s of [-1, 1]) {
        for (const [p, q] of [[[0.14, 0.24, s * 0.17], [-0.02, 0.47, s * 0.14]], [[-0.02, 0.47, s * 0.14], [-0.36, 0.45, s * 0.14]], [[-0.36, 0.45, s * 0.14], [-0.44, 0.24, s * 0.17]]]) S.rod(p, q, 0.016, M.gun);
        S.box(-0.05, 0.2, s * 0.19, 0.4, 0.045, 0.012, M.team, { b: 0 }); S.cyl(-0.47, 0.23, s * 0.09, 0.055, 0.17, M.rust, { seg: 8 }); S.cyl(-0.47, 0.4, s * 0.09, 0.062, 0.02, M.black, { seg: 8 });
        S.cone(0.56, 0.17, s * 0.09, 0.02, 0.1, M.metal, { rz: -Math.PI / 2, seg: 4 }); S.box(0.12, 0.28, s * 0.19, 0.2, 0.13, 0.014, M.rust, { rz: 0.15 });
      }
      S.rod([-0.02, 0.47, -0.14], [-0.02, 0.47, 0.14], 0.014, M.gun); S.box(-0.14, 0.24, 0.07, 0.1, 0.16, 0.1, M.olive); S.box(-0.14, 0.24, -0.09, 0.1, 0.14, 0.08, M.olive);
      S.box(0.3, 0.24, 0, 0.18, 0.12, 0.26, M.ironD); eSlit(S, 0.395, 0.3, 0, 0.012, 0.02, 0.18); // engine blower and eye
      S.ball(0.3, 0.38, 0, 0.06, M.metal, { half: true, sy: 0.7, seg: 8 }); S.box(0.52, 0.12, 0, 0.04, 0.14, 0.34, M.ironD); for (const z of [-0.12, -0.04, 0.04, 0.12]) S.cone(0.55, 0.14, z, 0.016, 0.07, M.metal, { rz: -Math.PI / 2, seg: 4 });
      S.ball(0.53, 0.3, 0.0, 0.035, M.concL, { sy: 1.1, seg: 7, rows: 5 }); S.box(0.555, 0.25, 0, 0.012, 0.05, 0.05, M.concL, { b: 0 });
      const T = a.part('turret', [-0.26, 0.48, 0]);
      T.cyl(0, -0.04, 0, 0.05, 0.08, M.gun); T.box(0, 0.03, 0, 0.3, 0.11, 0.26, M.ironD);
      for (const z of [-0.08, 0, 0.08]) for (const y of [0.06, 0.115]) { T.cyl(0.16, y, z, 0.022, 0.02, M.black, { axis: 'x' }); T.ball(0.17, y, z, 0.014, M.orange); }
      lights(S, 0.5, 0.21, 0.07); a.muzzle = [0.1, 0.55];
    },
    u_frost(a) {
      const S = a.body; tracks(S, 1.0, 0.29, 0.19, 0.19);
      S.prism([[-0.48, -0.22], [0.3, -0.24], [0.6, -0.04], [0.6, 0.04], [0.3, 0.24], [-0.48, 0.22]], 0.13, 0.17, M.frost, { tx: 0.86, tz: 0.8 });
      for (const s of [-1, 1]) {
        eSkirt(S, -0.4, 0.32, s * 0.385, 0.1, 0.18, 6, 31 + s); S.cyl(-0.3, 0.37, s * 0.13, 0.095, 0.34, M.ironD, { axis: 'x', seg: 10 }); S.cyl(-0.3, 0.37, s * 0.13, 0.085, 0.3, M.ice, { axis: 'x', seg: 8 });
        S.torus(-0.36, 0.37, s * 0.13, 0.097, 0.012, M.ironD, { ry: Math.PI / 2 }); S.torus(-0.23, 0.37, s * 0.13, 0.097, 0.012, M.ironD, { ry: Math.PI / 2 });
        S.box(-0.02, 0.2, s * 0.4, 0.5, 0.04, 0.008, M.team, { b: 0 }); S.rod([-0.14, 0.38, s * 0.13], [0.14, 0.38, s * 0.06], 0.022, M.rubber); eSlit(S, 0.5, 0.26, s * 0.06, 0.02, 0.012, 0.06, { rz: 0.3 });
        for (let i = 0; i < 5; i++) S.cone(-0.36 + i * 0.14, 0.18, s * 0.4, 0.014, 0.07, M.ice, { rx: Math.PI, seg: 4 });
      }
      for (const z of [-0.12, -0.04, 0.04, 0.12]) S.cone(eBeak(0.6, 0.3, 0.04, 0.24, z) - 0.01, 0.16, z, 0.02, 0.09, M.ice, { rz: -Math.PI / 2, seg: 4 });
      const T = a.part('turret', [0.14, 0.3, 0]);
      T.prism([[-0.17, -0.15], [0.05, -0.17], [0.16, -0.07], [0.16, 0.07], [0.05, 0.17], [-0.17, 0.15]], 0, 0.12, M.frost, { tx: 0.85 }); T.box(-0.05, 0.11, 0, 0.14, 0.03, 0.2, M.team, { b: 0 });
      T.rod([0.1, 0.07, 0], [0.46, 0.07, 0], 0.05, M.ironD, { r2: 0.04, seg: 8 }); for (let i = 0; i < 4; i++) T.torus(0.2 + i * 0.065, 0.07, 0, 0.062, 0.01, M.ice, { ry: Math.PI / 2 }); T.cyl(0.49, 0.07, 0, 0.06, 0.06, M.metal, { axis: 'x', seg: 8 });
      for (let i = 0; i < 5; i++) { const an = i / 5 * TAU; T.cone(0.52, 0.07 + Math.sin(an) * 0.045, Math.cos(an) * 0.045, 0.012, 0.09, M.ice, { rz: -Math.PI / 2, seg: 4 }); }
      eSlit(T, 0.17, 0.08, 0.07, 0.01, 0.015, 0.04);
      lights(S, 0.49, 0.2, 0.1); a.muzzle = [0.68, 0.37];
    },
  });

  // Iron Dominion building materials and small helpers
  const EBONE = mat('#8c8068', 0.85, 0.05, 0, 0, 5), EBAN = mat('#4a110d', 0.9, 0, 0, 0, 5), ECOAL = mat('#17110d', 0.95, 0.1, 0, 0, 5);
  const eChainLinks = (S, p, q, sag, gap) => { const n = Math.max(3, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / ((gap || 0.13) * 1.8))); for (let i = 1; i < n; i++) { const k = i / n; S.box(p[0] + (q[0] - p[0]) * k, p[1] - Math.sin(k * Math.PI) * sag, p[2] + (q[2] - p[2]) * k, 0.07, 0.03, 0.03, M.gun, { b: 0, ry: i & 1 ? 0 : Math.PI / 2, rx: i & 1 ? 0 : 0.5 }); } };
  // ---------------------------------------------------------------- buildings
  // Footprint centred on the origin; size in tiles.
  function kit(S) {
    const K = {
      pad(w, d, faction) {
        if (faction === 'meadow') {
          vbPad(S, w, d); return;
          const oct = (a, b, c) => [[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]];
          const a = w / 2 - 0.02, b = d / 2 - 0.02, c = Math.min(a, b) * 0.34;
          S.prism(oct(a, b, c), 0, 0.05, M.steelL, { tx: 0.97 }); S.prism(oct(a - 0.09, b - 0.09, c - 0.04), 0.05, 0.028, M.steelD);
          for (const s of [-1, 1]) { S.box(0, 0.05, s * (b - 0.055), (a - c) * 1.7, 0.012, 0.03, M.cyan, { b: 0 }); S.box(s * (a - 0.055), 0.05, 0, 0.03, 0.012, (b - c) * 1.7, M.cyan, { b: 0 }); }
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box(sx * (a - c * 0.6), 0.06, sz * (b - c * 0.6), c * 0.9, 0.018, 0.05, M.teamD, { ry: sx * sz * Math.PI / 4, b: 0 });
          return;
        }
        if (faction === 'ember') { // scorched iron apron, spiked corner posts, razor wire on three sides, hanging chain across the front
          S.box(0, 0, 0, w - 0.02, 0.06, d - 0.02, M.ironD, { b: 0 }); S.box(0, 0.05, 0, w - 0.2, 0.03, d - 0.2, M.concD, { b: 0 });
          for (let i = 0; i < 2; i++) S.box((hash(i, w * 7, 1) - 0.5) * (w - 0.5), 0.079, (hash(i, d * 7, 2) - 0.5) * (d - 0.5), 0.16 + hash(i, 3, 3) * 0.3, 0.004, 0.12 + hash(i, 5, 5) * 0.22, i & 1 ? M.black : M.rust, { b: 0, ry: i });
          const ax = w / 2 - 0.09, az = d / 2 - 0.09;
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const x = sx * ax, z = sz * az;
            S.box(x, 0.05, z, 0.15, 0.22, 0.15, M.iron, { b: 0 }); S.cone(x, 0.25, z, 0.09, 0.3, M.metal, { seg: 4 });
            if (sz > 0) S.box(x, 0.15, z + 0.076, 0.04, 0.05, 0.012, M.orange, { b: 0 });
          }
          K.wire(-ax, -az, ax, -az, 0.07, 0.16); K.wire(-ax, -az, -ax, az, 0.07, 0.16); K.wire(ax, -az, ax, az, 0.07, 0.16);
          return;
        }
        const base = faction === 'ember' ? M.ironD : faction === 'neutral' ? M.concD : M.steelD;
        S.box(0, 0, 0, w - 0.06, 0.07, d - 0.06, M.concD, { b: 0.025 });
        S.box(0, 0.06, 0, w - 0.22, 0.025, d - 0.22, base, { b: 0.008 });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const x = sx * (w / 2 - 0.12), z = sz * (d / 2 - 0.12);
          if (faction === 'neutral') continue;
          S.box(x - sx * 0.07, 0.07, z, 0.17, 0.022, 0.045, M.teamD); S.box(x, 0.07, z - sz * 0.07, 0.045, 0.022, 0.17, M.teamD);
        }
      },
      // block with plinth, roof cap and panel ribs
      block(x, z, w, h, d, m, y) {
        y = y == null ? 0.08 : y;
        if (FAC === 'm') { // faceted composite shell with cut corners, bevelled shoulders and a light strip
          const c = Math.min(w, d) * 0.2, hx = w / 2, hz = d / 2, low = h * 0.74;
          const q = [[x - hx + c, z - hz], [x + hx - c, z - hz], [x + hx, z - hz + c], [x + hx, z + hz - c], [x + hx - c, z + hz], [x - hx + c, z + hz], [x - hx, z + hz - c], [x - hx, z - hz + c]];
          S.prism(q, y, low, m);
          S.prism(q, y + low, h - low, M.steelL, { tx: (w - (h - low) * 1.2) / w, tz: (d - (h - low) * 1.2) / d });
          S.prism(q, y + 0.055, 0.028, M.cyan, { tx: 1.012 });
          S.prism(q, y + h, 0.035, M.steelD, { tx: (w - (h - low) * 1.2 - 0.14) / w, tz: (d - (h - low) * 1.2 - 0.14) / d });
          for (const sx of [-1, 1]) S.prism([[x + sx * hx - 0.03, z - hz * 0.5], [x + sx * hx + 0.03, z - hz * 0.5], [x + sx * hx + 0.03, z + hz * 0.3], [x + sx * hx - 0.03, z + hz * 0.3]], y, h + 0.2, M.steelL, { tx: 0.5, tz: 0.18, dz: -hz * 0.3 });
          return;
        }
        if (FAC === 'e') { // fortress slab: battered footing, riveted plate walls, buttress straps, spiked cornice, soot streaks, corner keeps
          if (m === M.conc || m === M.wood) m = M.iron;
          const hx = w / 2, hz = d / 2, top = y + h;
          S.box(x, y - 0.02, z, w + 0.2, 0.1, d + 0.2, M.concD, { b: 0.02 });
          S.box(x, y + 0.06, z, w + 0.06, 0.16, d + 0.06, M.ironD, { b: 0.02 });
          S.box(x, y + 0.06, z, w, h - 0.06, d, m, { b: 0.015 });
          S.box(x, y + h * 0.6, z, w + 0.035, 0.05, d + 0.035, M.rust, { b: 0 });
          const nx = Math.max(2, Math.round(w / 0.6)), nz = Math.max(2, Math.round(d / 0.6));
          for (let i = 0; i <= nx; i++) S.box(x - hx + i * w / nx, y + 0.08, z + hz + 0.012, 0.06, h - 0.08, 0.03, M.ironD, { b: 0 });
          for (const s of [-1, 1]) for (let i = 1; i < nz; i++) S.box(x + s * (hx + 0.012), y + 0.08, z - hz + i * d / nz, 0.03, h - 0.08, 0.06, M.ironD, { b: 0 });
          for (let i = 0; i < 3; i++) S.box(x - hx + 0.15 + hash(i, 41, w * 9) * (w - 0.3), y + h * (0.3 + hash(i, 42, 3) * 0.25), z + hz + 0.006, 0.045, 0.1 + hash(i, 43, 3) * 0.18, 0.006, M.black, { b: 0 });
          S.box(x, top, z, w + 0.18, 0.08, d + 0.18, M.ironD, { b: 0.015 });
          S.box(x, top + 0.08, z, w - 0.04, 0.035, d - 0.04, M.ironD, { b: 0 });
          K.roof(x, top + 0.115, z, w - 0.06, d - 0.06);
          const ns = Math.max(2, Math.round((w + 0.18) / 0.8));
          for (let i = 0; i < ns; i++) S.cone(x - (w + 0.18) / 2 + (i + 0.5) * (w + 0.18) / ns, top + 0.08, z + hz + 0.07, 0.03, 0.13, M.metal, { seg: 4 });
          const nb = Math.max(2, Math.round(w / 0.8)), nzz = Math.max(2, Math.round(d / 0.8));
          for (let i = 0; i <= nb; i++) S.box(x - hx + 0.1 + i * (w - 0.2) / nb, top + 0.115, z - hz + 0.04, 0.15, 0.12, 0.07, M.ironD, { b: 0 });
          for (const s of [-1, 1]) for (let i = 1; i < nzz; i++) S.box(x + s * (hx - 0.04), top + 0.115, z - hz + i * d / nzz, 0.07, 0.12, 0.15, M.ironD, { b: 0 });
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const px = x + sx * hx, pz = z + sz * hz;
            S.box(px, y, pz, 0.2, h + 0.14, 0.2, M.ironD, { b: 0 }); S.box(px, y + h + 0.1, pz, 0.26, 0.05, 0.26, M.rust, { b: 0 });
            S.cone(px, y + h + 0.15, pz, 0.1, 0.32, M.iron, { seg: 4 });
          }
          for (const s of [-1, 1]) for (let i = 1; i < nz; i += 2) S.box(x + s * (hx + 0.008), y + h * 0.3, z - hz + i * d / nz, 0.012, h * 0.22, 0.05, M.orange, { b: 0 });
          return;
        }
        S.box(x, y, z, w + 0.06, 0.08, d + 0.06, M.concD);
        S.box(x, y, z, w, h, d, m, { b: 0.045 });
        S.box(x, y + h, z, w - 0.1, 0.035, d - 0.1, M.roof); for (let i = 1; i < w / 0.13; i++) S.box(x - w / 2 + i * 0.13, y + h + 0.032, z, 0.018, 0.012, d - 0.16, M.roof, { b: 0 });
        const n = Math.max(2, Math.round(w / 0.32));
        for (let i = 1; i < n; i++) S.box(x - w / 2 + i * w / n, y + 0.06, z + d / 2, 0.035, h - 0.12, 0.02, M.steelD, { b: 0 });
      },
      // lit windows along the front (+z) face
      windows(x, y, z, n, gap, m, w, h) { for (let i = 0; i < n; i++) { const wx = x + (i - (n - 1) / 2) * gap; if (FAC !== 'e') S.box(wx, y - 0.015, z, (w || 0.1) + 0.04, (h || 0.07) + 0.03, 0.025, M.black, { b: 0 }); S.box(wx, y, z + 0.012, w || 0.1, h || 0.07, 0.012, m, { b: 0 }); } },
      hazard(x, y, z, w, depth) { const n = Math.max(2, Math.round(w / (FAC === 'e' ? 0.17 : 0.11))); for (let i = 0; i < n; i++) S.box(x - w / 2 + (i + 0.5) * w / n, y, z, w / n, 0.022, depth || 0.09, i & 1 ? M.black : M.yellow, { b: 0 }); },
      door(x, z, w, h, glow) {
        S.box(x, 0.08, z, w + 0.12, h + 0.08, 0.07, M.gun); S.box(x, 0.08, z + 0.035, w, h, 0.02, M.black, { b: 0 });
        for (let y = 0.13; y < h; y += 0.085) S.box(x, y, z + 0.05, w - 0.04, 0.035, 0.012, M.ironD, { b: 0 });
        if (glow) S.box(x, 0.09, z + 0.06, w - 0.08, 0.035, 0.012, glow, { b: 0 });
        if (FAC === 'm') for (const s of [-1, 1]) { S.rod([x + s * (w / 2 + 0.14), 0.08, z + 0.07], [x + s * (w / 2 + 0.01), h + 0.2, z + 0.07], 0.045, M.steelL); S.rod([x + s * (w / 2 + 0.11), 0.1, z + 0.11], [x + s * (w / 2), h + 0.14, z + 0.11], 0.013, M.cyan); }
        if (FAC === 'e') { // blast door with a toothed jaw lintel, glowing sill and an iron skull above
          S.prism([[x - w / 2 - 0.12, z + 0.02], [x + w / 2 + 0.12, z + 0.02], [x + w / 2 + 0.12, z + 0.12], [x - w / 2 - 0.12, z + 0.12]], h + 0.06, 0.12, M.ironD, { tx: 0.9 });
          const nt = Math.max(3, Math.round(w / 0.15));
          for (let i = 0; i < nt; i++) S.cone(x - w / 2 + (i + 0.5) * w / nt, h + 0.065, z + 0.07, 0.024, 0.09, M.metal, { rx: Math.PI, seg: 4 });
          S.box(x, 0.075, z + 0.1, w + 0.02, 0.02, 0.1, M.orange, { b: 0 });
          K.plaque(x, h + 0.21, z + 0.1, 0.13);
          return;
        }
        K.hazard(x, h + 0.16, z + 0.03, w + 0.12, 0.05);
      },
      stack(x, z, r, h, m, y) {
        y = y == null ? 0.08 : y;
        if (FAC === 'e') { // furnace flue: ringed tapering shaft, flared sooty crown with a spiked rim and a glowing throat
          S.cyl(x, y, z, r * 1.3, 0.2, M.concD, { seg: 8 });
          S.cyl(x, y, z, r, h, m, { r2: r * 0.8, seg: 8 });
          S.cyl(x, y + h * 0.5, z, r * 0.88 + 0.012, 0.035, M.rust, { seg: 8 });
          S.cyl(x, y + h, z, r * 1.02, 0.09, M.gun, { r2: r * 1.2, seg: 7 }); S.cyl(x, y + h + 0.09, z, r * 0.9, 0.012, M.orange, { seg: 6 });
          for (let i = 0; i < 3; i++) { const an = i * TAU / 3; S.cone(x + Math.cos(an) * r * 1.1, y + h + 0.06, z + Math.sin(an) * r * 1.1, 0.016, 0.1, M.metal, { seg: 4 }); }
          return;
        }
        S.cyl(x, y, z, r * 1.25, 0.14, M.concD); S.cyl(x, y, z, r, h, m, { r2: r * 0.82 });
        for (const k of [0.45, 0.78]) S.torus(x, y + h * k, z, r * (1 - 0.18 * k) + 0.005, 0.018, M.gun, { rx: Math.PI / 2 });
        S.cyl(x, y + h, z, r * 0.92, 0.07, M.gun); S.cyl(x, y + h + 0.071, z, r * 0.6, 0.005, M.black);
      },
      mast(x, y, z, h) {
        for (const a of [-1, 1]) for (const b of [-1, 1]) S.rod([x + a * 0.1, y, z + b * 0.1], [x + a * 0.02, y + h, z + b * 0.02], 0.012, M.gun);
        for (let i = FAC === 'e' ? 2 : 1; i < 5; i += FAC === 'e' ? 4 : 1) { const k = i / 5, r = 0.1 - 0.08 * k; for (const a of [-1, 1]) { S.rod([x - r, y + h * k, z + a * r], [x + r, y + h * k, z + a * r], 0.007, M.metal); S.rod([x + a * r, y + h * k, z - r], [x + a * r, y + h * k, z + r], 0.007, M.metal); } }
        S.rod([x, y + h, z], [x, y + h + 0.22, z], 0.008, M.black); S.ball(x, y + h + 0.23, z, 0.028, M.redG);
      },
      flag(x, y, z, h) { S.rod([x, y, z], [x, y + h, z], 0.016, M.metal); S.ball(x, y + h, z, 0.025, M.brass, { seg: 4, rows: 3 }); S.box(x + 0.17, y + h - 0.21, z, 0.32, 0.2, 0.012, M.team, { b: 0 }); },
      bags(x, z, rx, rz, a0, a1, n) { for (let row = 0; row < 2; row++) for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i + 0.5 + row * 0.5) / n; if (row && i === n - 1) continue; S.ball(x + Math.cos(a) * rx, 0.12 + row * 0.085, z + Math.sin(a) * rz, 0.1, row ? M.tan : mat('#8a7850', 0.95, 0), { sy: 0.55, sx: 0.75, ry: -a, seg: 8, rows: 5 }); } },
      vents(x, y, z, n) { for (let i = 0; i < n; i++) { S.box(x + i * 0.17, y, z, 0.13, 0.07, 0.19, M.metal); S.box(x + i * 0.17, y + 0.07, z, 0.1, 0.012, 0.14, M.black, { b: 0 }); } },
      pipe(a, b, r, m) { const o = FAC === 'e' ? { seg: 6, rows: 4 } : { seg: 8, rows: 6 }; S.rod(a, b, r, m || M.ironD, { seg: FAC === 'e' ? 8 : 10 }); S.ball(a[0], a[1], a[2], r * 1.25, M.gun, o); S.ball(b[0], b[1], b[2], r * 1.25, M.gun, o); },
      barrels(x, z, n) { for (let i = 0; i < n; i++) { const bx = x + (i % 3) * 0.14, bz = z + ((i / 3) | 0) * 0.14; S.cyl(bx, 0.08, bz, 0.06, 0.17, i & 1 ? M.olive : M.rust, { seg: 10 }); S.torus(bx, 0.17, bz, 0.062, 0.008, M.gun, { rx: Math.PI / 2, n: 12, seg: 5 }); } },
      crates(x, z, n, seed) { for (let i = 0; i < n; i++) S.box(x + hash(i, seed) * 0.3, 0.08, z + hash(i, seed, 2) * 0.22, 0.13, 0.09 + hash(i, seed, 3) * 0.06, 0.13, i & 1 ? M.olive : M.wood, { ry: hash(i, seed, 4) }); },
      pipeRing(x, y, z, r, m) { S.torus(x, y, z, r, 0.022, m, { rx: Math.PI / 2 }); },
      helipad(x, y, z, r) { S.cyl(x, y, z, r, 0.035, M.gun, { seg: 24 }); S.torus(x, y + 0.04, z, r * 0.82, 0.016, M.yellow, { rx: Math.PI / 2 }); for (const s of [-1, 1]) S.box(x + s * r * 0.28, y + 0.036, z, 0.05, 0.008, r * 0.8, M.team, { b: 0 }); S.box(x, y + 0.036, z, r * 0.56, 0.008, 0.05, M.team, { b: 0 }); },
      teeth(x, y, z, n, w, h, d, m) { for (let i = 0; i < n; i++) { const x0 = x - n * w / 2 + i * w; S.prism([[x0, z - d / 2], [x0 + w, z - d / 2], [x0 + w, z + d / 2], [x0, z + d / 2]], y, h, m, { tx: 0.12, tz: 1, dx: -w * 0.42 }); S.box(x0 + 0.04, y + 0.03, z, 0.015, h * 0.55, d * 0.8, FAC === 'e' ? M.orange : M.cyan, { b: 0 }); } },
      // ---- Iron Dominion fortress kit
      roof(x, y, z, w, d) { // riveted plate seams over a flat roof
        const n = Math.max(2, Math.round(w / 0.5)), k = Math.max(1, Math.round(d / 0.7));
        for (let i = 1; i < n; i++) S.box(x - w / 2 + i * w / n, y, z, 0.026, 0.01, d - 0.08, M.black, { b: 0 });
        for (let i = 1; i < k; i++) S.box(x, y, z - d / 2 + i * d / k, w - 0.08, 0.01, 0.026, M.black, { b: 0 });
      },
      wire(x0, z0, x1, z1, y, h) { // razor wire zig-zagged between rusted posts
        const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(L / 0.7));
        for (let i = 0; i <= n; i++) {
          const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
          if (i % 2 === 0) S.rod([x, y, z], [x, y + h, z], 0.014, M.ironD, { seg: 4 });
          if (i < n) S.rod([x, y + h * (i & 1 ? 0.25 : 0.9), z], [x0 + (x1 - x0) * (i + 1) / n, y + h * (i & 1 ? 0.9 : 0.25), z0 + (z1 - z0) * (i + 1) / n], 0.006, M.metal, { seg: 3 });
        }
      },
      grate(x, y, z, w, d) { // furnace vent: dark frame with glowing slats
        S.box(x, y, z, w, 0.03, d, M.black, { b: 0 }); const n = Math.max(2, Math.round(d / 0.11));
        for (let i = 0; i < n; i++) S.box(x, y + 0.025, z - d / 2 + (i + 0.5) * d / n, w - 0.05, 0.012, d / n * 0.5, M.orange, { b: 0 });
      },
      flare(x, y, z, h) { S.rod([x, y, z], [x, y + h, z], 0.022, M.ironD, { seg: 5 }); S.cone(x, y + h, z, 0.05, 0.15, M.orange, { seg: 5 }); },
      plaque(x, y, z, s) { // small iron skull plate facing +z
        S.box(x, y, z, s * 1.7, s * 1.5, 0.025, M.ironD, { b: 0.006 }); S.box(x, y + s * 0.34, z + 0.018, s * 1.15, s * 0.8, 0.02, EBONE, { b: 0.005 }); S.box(x, y + s * 0.1, z + 0.018, s * 0.6, s * 0.35, 0.02, EBONE, { b: 0 });
        for (const q of [-1, 1]) { S.box(x + q * s * 0.3, y + s * 0.42, z + 0.03, s * 0.28, s * 0.2, 0.012, M.black, { b: 0 }); S.cone(x + q * s * 0.95, y + s * 0.6, z + 0.01, s * 0.1, s * 0.5, M.metal, { rz: -q * 1.15, seg: 4 }); }
      },
      emblem(x, y, z, r) { // horned bone skull on an iron plate, laid flat on a roof, jaw toward +z
        const P = (pts) => pts.map((p) => [x + p[0] * r, z + p[1] * r]);
        S.prism(P([[-1.1, -0.25], [-0.75, -1.1], [0.75, -1.1], [1.1, -0.25], [0.8, 1.05], [-0.8, 1.05]]), y, 0.03, M.ironD);
        S.prism(P([[-0.62, -0.62], [-0.34, -0.92], [0.34, -0.92], [0.62, -0.62], [0.62, 0.08], [0.38, 0.34], [-0.38, 0.34], [-0.62, 0.08]]), y + 0.03, 0.045, EBONE);
        S.prism(P([[-0.34, 0.34], [0.34, 0.34], [0.27, 0.82], [-0.27, 0.82]]), y + 0.03, 0.04, EBONE);
        for (const s of [-1, 1]) { S.prism(P([[s * 0.1, -0.12], [s * 0.52, -0.26], [s * 0.46, 0.08], [s * 0.14, 0.14]]), y + 0.075, 0.012, M.black); S.prism(P([[s * 0.2, -0.08], [s * 0.42, -0.16], [s * 0.4, 0.0], [s * 0.22, 0.04]]), y + 0.087, 0.01, M.orange); S.cone(x + s * 1.2 * r, y + 0.07, z - 0.62 * r, 0.13 * r, 0.9 * r, M.metal, { rz: -s * 1.35, seg: 4 }); }
        S.prism(P([[0, 0.12], [0.1, 0.32], [-0.1, 0.32]]), y + 0.075, 0.012, M.black);
        for (let i = -2; i <= 2; i++) S.box(x + i * 0.12 * r, y + 0.073, z + 0.6 * r, 0.03 * r, 0.01, 0.22 * r, M.black, { b: 0 });
      },
    };
    return K;
  }
  const spire = (S, x, y, z, r, h, m) => { S.cyl(x, y, z, r, h, m, { r2: r * 0.55, seg: 8 }); };

  const BUILD = {
    m_hq(a, S, K) {
      K.block(0, 0.1, 2.5, 0.55, 2.1, M.steel);
      S.prism([[-0.9, -0.85], [0.6, -0.85], [0.95, -0.2], [0.95, 0.35], [-0.9, 0.35]], 0.66, 0.5, M.steelL, { tx: 0.8 });
      S.box(-0.1, 1.16, -0.25, 0.9, 0.26, 0.7, M.steelD, { b: 0.08 }); S.box(-0.1, 1.24, 0.105, 0.78, 0.09, 0.02, M.cyan, { b: 0 });
      S.box(0, 0.64, 1.16, 2.52, 0.08, 0.04, M.team);
      K.door(-0.15, 1.15, 0.6, 0.36, M.cyan); K.windows(-0.88, 0.32, 1.16, 3, 0.16, M.cyan); K.windows(0.75, 0.32, 1.16, 3, 0.16, M.cyan);
      K.helipad(0.82, 0.67, 0.52, 0.4); S.cyl(-0.95, 0.66, 0.55, 0.16, 1.5, M.steelL, { r2: 0.015, seg: 8 }); for (let i = 0; i < 3; i++) S.torus(-0.95, 1.05 + i * 0.34, 0.55, 0.25 - i * 0.055, 0.018, M.cyan, { rx: Math.PI / 2 }); S.ball(-0.95, 2.2, 0.55, 0.06, M.cyan); S.ball(-0.1, 1.42, -0.25, 0.42, M.steelL, { half: true, sy: 0.55, seg: 24 }); K.flag(1.2, 0.08, 1.2, 1.0); K.vents(-0.45, 1.43, -0.45, 3);
      for (const x of [-1.15, 1.15]) { S.box(x, 0.08, -0.85, 0.3, 0.95, 0.4, M.steelD, { b: 0.07 }); S.box(x, 1.02, -0.85, 0.34, 0.07, 0.44, M.team); S.box(x, 0.75, -0.64, 0.14, 0.05, 0.02, M.cyan, { b: 0 }); }
      const D = a.part('spin', [0.55, 1.55, -0.4], { speed: 1.1 }); D.cyl(0, -0.4, 0, 0.035, 0.4, M.gun); D.ball(0, 0.05, 0, 0.3, M.steelL, { half: true, rz: 2.0, sy: 0.35 }); D.rod([0, 0.02, 0], [0.24, 0.16, 0], 0.012, M.black); D.ball(0.24, 0.16, 0, 0.03, M.cyan);
    },
    e_hq(a, S, K) {
      K.block(0, 0.1, 2.55, 0.65, 2.15, M.conc);
      for (const x of [-0.98, 0.98]) { S.box(x, 0.73, -0.6, 0.6, 0.75, 0.62, M.ironD, { b: 0.08 }); S.prism([[x - 0.35, -0.95], [x + 0.35, -0.95], [x + 0.35, -0.25], [x - 0.35, -0.25]], 1.48, 0.22, M.rust, { tx: 0.55 }); K.windows(x, 1.2, -0.285, 2, 0.18, M.orange, 0.07, 0.1); }
      S.box(0, 0.73, -0.35, 1.0, 0.7, 0.8, M.rust, { b: 0.1 });
      S.prism([[-0.56, -0.8], [0.56, -0.8], [0.56, 0.1], [-0.56, 0.1]], 1.43, 0.45, M.ironD, { tx: 0.08 });
      K.windows(0, 1.12, 0.06, 4, 0.2, M.orange, 0.08, 0.12);
      S.box(0, 0.74, 1.19, 2.57, 0.09, 0.04, M.team); rivets(S, -1.15, 1.15, 0.52, 1.19, 0.16);
      K.door(0, 1.18, 0.7, 0.42, M.orange);
      S.ball(0, 0.92, 0.12, 0.2, M.team, { sz: 0.25, sy: 1.1, seg: 6, rows: 4 }); S.ball(0, 0.92, 0.17, 0.09, M.black, { sz: 0.3, seg: 6, rows: 4 });
      K.stack(-1.05, 0.55, 0.19, 1.5, M.ironD, 0.5); K.stack(1.08, 0.5, 0.14, 1.15, M.rust, 0.5); K.flag(0.95, 1.7, -0.6, 0.55); K.flag(-0.95, 1.7, -0.6, 0.55);
      K.bags(-0.85, 1.2, 0.35, 0.16, 0.2, 2.95, 5); K.bags(0.85, 1.2, 0.35, 0.16, 0.2, 2.95, 5); K.crates(0.75, 0.2, 4, 5);
    },
    m_power(a, S, K) {
      for (const x of [-0.46, 0.46]) {
        S.cyl(x, 0.08, -0.12, 0.42, 0.12, M.concD, { seg: 20 }); S.cyl(x, 0.2, -0.12, 0.38, 0.55, M.steel, { r2: 0.32, seg: 20 });
        K.pipeRing(x, 0.45, -0.12, 0.37, M.cyan); K.pipeRing(x, 0.62, -0.12, 0.345, M.team);
        S.cyl(x, 0.75, -0.12, 0.34, 0.06, M.gun, { seg: 20 }); S.torus(x, 0.82, -0.12, 0.28, 0.035, M.steelL, { rx: Math.PI / 2 });
        const F = a.part('spin', [x, 0.83, -0.12], { speed: 6 }); for (let i = 0; i < 4; i++) F.box(Math.cos(i * TAU / 4) * 0.13, 0, -Math.sin(i * TAU / 4) * 0.13, 0.24, 0.015, 0.07, M.steelL, { ry: i * TAU / 4, b: 0 }); F.cyl(0, -0.02, 0, 0.05, 0.07, M.metal);
      }
      K.block(0, 0.6, 0.8, 0.28, 0.45, M.steelD); K.windows(0, 0.2, 0.83, 3, 0.18, M.cyan);
      K.pipe([-0.46, 0.86, -0.3], [0.46, 0.86, -0.3], 0.055, M.steelD); K.hazard(0, 0.085, 0.88, 1.6);
      S.ball(0, 1.3, -0.12, 0.2, M.cyan, { seg: 18 }); for (const r of [0, Math.PI / 2]) S.torus(0, 1.3, -0.12, 0.3, 0.02, M.steelL, { ry: r }); for (const s of [-1, 1]) S.rod([s * 0.28, 0.82, -0.12], [s * 0.3, 1.32, -0.12], 0.028, M.steelL);
    },
    e_power(a, S, K) {
      K.block(-0.05, 0.3, 1.5, 0.45, 0.95, M.ironD);
      K.stack(-0.55, -0.4, 0.21, 1.25, M.rust); K.stack(-0.02, -0.5, 0.21, 1.45, M.rust);
      S.cyl(0.55, 0.08, -0.3, 0.34, 0.45, M.iron); S.ball(0.55, 0.53, -0.3, 0.34, M.ironD, { half: true, sy: 0.75 }); K.pipeRing(0.55, 0.45, -0.3, 0.36, M.team);
      K.door(-0.3, 0.78, 0.45, 0.28, M.orange); K.windows(0.35, 0.27, 0.78, 3, 0.15, M.orange, 0.09, 0.09);
      K.pipe([-0.55, 0.62, -0.18], [0.55, 0.62, -0.02], 0.06, M.copper); K.barrels(0.45, 0.65, 4); K.hazard(0, 0.085, 0.9, 1.6); K.vents(-0.55, 0.56, 0.3, 4);
    },
    m_refinery(a, S, K) {
      K.block(-0.55, -0.55, 1.5, 0.65, 1.45, M.steel);
      for (const x of [-0.92, -0.35]) { S.cyl(x, 0.74, -0.75, 0.22, 0.45, M.steelD); S.ball(x, 1.19, -0.75, 0.22, M.steelL, { half: true, sy: 0.6 }); K.pipeRing(x, 1.05, -0.75, 0.23, M.team); }
      S.cyl(0.78, 0.08, -0.65, 0.55, 0.85, M.steelL, { seg: 24 }); S.ball(0.78, 0.93, -0.65, 0.55, M.steel, { half: true, sy: 0.6, seg: 24 }); K.pipeRing(0.78, 0.55, -0.65, 0.56, M.team); K.pipeRing(0.78, 0.28, -0.65, 0.56, M.gun);
      S.ball(0.78, 1.27, -0.65, 0.06, M.cyan);
      K.pipe([0.15, 0.6, -0.65], [0.35, 0.6, -0.65], 0.09); K.pipe([-0.6, 0.82, -0.2], [0.55, 0.95, -0.4], 0.05, M.steelD);
      S.box(0.35, 0.08, 0.8, 1.7, 0.035, 1.0, M.gun); K.hazard(0.35, 0.12, 0.33, 1.7); K.hazard(0.35, 0.12, 1.28, 1.7);
      for (let i = 0; i < 16; i++) S.ico(0.3 + hash(i, 61) * 1.0, 0.13 + hash(i, 62) * 0.06, 0.55 + hash(i, 63) * 0.55, 0.07 + hash(i, 64) * 0.05, i & 1 ? M.ore : M.ore2, { rx: i, ry: i * 2 });
      K.windows(-0.85, 0.4, 0.19, 3, 0.17, M.cyan); K.door(-0.18, 0.18, 0.36, 0.3, M.cyan); K.vents(-0.95, 0.77, 0, 4);
    },
    e_refinery(a, S, K) {
      K.block(-0.45, -0.45, 1.7, 0.75, 1.35, M.rust);
      K.teeth(-0.45, 0.86, -0.45, 3, 0.52, 0.34, 1.2, M.ironD);
      K.stack(-1.15, -1.0, 0.16, 1.7, M.ironD); K.stack(-0.7, -1.12, 0.12, 1.35, M.ironD);
      S.cyl(0.9, 0.08, -0.55, 0.46, 0.75, M.ironD, { seg: 20 }); S.ball(0.9, 0.83, -0.55, 0.46, M.iron, { half: true, sy: 0.5 }); K.pipeRing(0.9, 0.3, -0.55, 0.47, M.copper); K.pipeRing(0.9, 0.62, -0.55, 0.47, M.team);
      K.pipe([0.35, 0.55, -0.5], [0.55, 0.55, -0.5], 0.1, M.copper);
      K.door(-0.55, 0.23, 0.6, 0.4, M.orange); S.box(0.05, 0.86, 0.23, 0.6, 0.08, 0.04, M.team);
      S.box(0.35, 0.08, 0.82, 1.7, 0.035, 0.98, M.ironD); K.hazard(0.35, 0.12, 1.3, 1.7);
      for (let i = 0; i < 9; i++) S.ico(0.3 + hash(i, 71) * 1.0, 0.13 + hash(i, 72) * 0.06, 0.56 + hash(i, 73) * 0.55, 0.07 + hash(i, 74) * 0.05, i & 1 ? M.ore : M.ore2, { rx: i, ry: i * 2 });
      K.barrels(-1.2, 0.8, 5);
    },
    m_barracks(a, S, K) {
      K.block(0, -0.1, 1.55, 0.45, 1.15, M.steel);
      S.ball(0, 0.52, -0.1, 0.6, M.steelL, { half: true, sx: 1.25, sy: 0.72, sz: 0.9, seg: 24 });
      for (const x of [-0.36, 0.36]) S.torus(x, 0.52, -0.1, 0.49, 0.025, M.team, { ry: Math.PI / 2, arc: Math.PI, n: 24 }); S.torus(0, 0.52, -0.1, 0.545, 0.012, M.cyan, { ry: Math.PI / 2, arc: Math.PI, n: 24 });
      K.door(0, 0.48, 0.34, 0.32, M.cyan); K.windows(-0.5, 0.27, 0.49, 2, 0.18, M.cyan); K.windows(0.5, 0.27, 0.49, 2, 0.18, M.cyan);
      K.mast(0.6, 0.7, -0.45, 0.6); K.bags(-0.5, 0.68, 0.28, 0.15, 0.25, 2.9, 4); K.bags(0.5, 0.68, 0.28, 0.15, 0.25, 2.9, 4); K.flag(-0.82, 0.08, 0.7, 0.85); K.crates(-0.85, -0.85, 4, 2);
    },
    e_barracks(a, S, K) {
      K.block(0, -0.1, 1.5, 0.42, 1.1, M.wood);
      S.prism([[-0.85, -0.75], [0.85, -0.75], [0.85, 0.55], [-0.85, 0.55]], 0.5, 0.48, M.ironL, { tx: 0.95, tz: 0.04 });
      for (let x = -0.7; x <= 0.71; x += 0.28) S.cone(x, 0.94, -0.1, 0.06, 0.3, M.metal, { seg: 4 });
      for (let x = -0.7; x <= 0.71; x += 0.35) { S.rod([x, 0.5, 0.57], [x, 1.0, -0.1], 0.018, M.ironD); S.rod([x, 0.5, -0.77], [x, 1.0, -0.1], 0.018, M.ironD); }
      K.door(0, 0.46, 0.34, 0.32, M.orange); K.windows(-0.48, 0.25, 0.46, 2, 0.17, M.orange); K.windows(0.48, 0.25, 0.46, 2, 0.17, M.orange);
      S.box(0, 0.56, 0.5, 0.34, 0.24, 0.03, M.team); K.stack(0.55, -0.35, 0.08, 0.6, M.ironD, 0.55);
      K.flag(-0.8, 0.08, 0.65, 1.15); K.bags(0.5, 0.66, 0.32, 0.18, 0.2, 2.9, 5); K.bags(-0.45, 0.66, 0.28, 0.16, 0.2, 2.9, 4); K.barrels(-0.9, -0.9, 3);
    },
    m_factory(a, S, K) {
      K.block(0, -0.4, 2.65, 0.85, 1.75, M.steel);
      for (const x of [-0.62, 0.62]) { S.ball(x, 0.92, -0.4, 0.64, M.steelL, { half: true, sx: 0.92, sy: 0.8, sz: 1.3, seg: 24 }); S.torus(x, 0.92, -0.4, 0.645, 0.02, M.cyan, { arc: Math.PI, n: 24 }); S.box(x, 1.42, -0.4, 0.2, 0.05, 0.9, M.team); }
      K.door(0, 0.49, 1.2, 0.68, M.cyan);
      for (const s of [-1, 1]) { S.box(s * 1.05, 0.08, 0.55, 0.45, 0.9, 0.3, M.steelD, { b: 0.07 }); S.box(s * 1.05, 0.72, 0.71, 0.4, 0.1, 0.02, M.team, { b: 0 }); K.windows(s * 1.05, 0.4, 0.71, 2, 0.16, M.cyan); S.ball(s * 0.74, 0.86, 0.55, 0.05, M.orange); }
      S.box(0, 0.085, 0.98, 1.3, 0.02, 0.85, M.gun); K.hazard(-0.7, 0.11, 0.98, 0.1, 0.85); K.hazard(0.7, 0.11, 0.98, 0.1, 0.85);
      K.stack(1.15, -1.1, 0.14, 0.55, M.steelD, 0.9); K.mast(-1.15, 0.95, -1.05, 0.7); K.vents(0.15, 1.23, -1.05, 4); K.crates(1.0, 0.95, 5, 7);
    },
    e_factory(a, S, K) {
      K.block(0, -0.35, 2.68, 0.8, 1.75, M.ironD);
      K.teeth(0, 0.9, -0.35, 4, 0.64, 0.42, 1.65, M.iron);
      K.stack(-1.1, -1.15, 0.22, 1.9, M.rust); K.stack(-0.55, -1.2, 0.18, 1.55, M.rust);
      K.door(0, 0.54, 1.3, 0.66, M.orange);
      for (const s of [-1, 1]) { S.box(s * 1.08, 0.08, 0.58, 0.44, 0.82, 0.3, M.iron, { b: 0.07 }); S.box(s * 1.08, 0.66, 0.74, 0.4, 0.12, 0.02, M.team, { b: 0 }); rivets(S, s * 1.08 - 0.17, s * 1.08 + 0.17, 0.5, 0.74, 0.085); K.windows(s * 1.08, 0.3, 0.73, 2, 0.16, M.orange); }
      S.rod([1.15, 0.9, -0.1], [1.15, 1.85, -0.1], 0.055, M.yellow); S.rod([1.15, 1.85, -0.1], [0.4, 1.7, 0.25], 0.045, M.yellow); S.rod([0.45, 1.7, 0.23], [0.45, 1.32, 0.23], 0.008, M.black); S.box(0.45, 1.22, 0.23, 0.18, 0.1, 0.18, M.ironD);
      S.box(0, 0.085, 1.0, 1.4, 0.02, 0.8, M.ironD); K.hazard(0, 0.085, 1.36, 2.5); K.barrels(-1.3, 0.9, 6);
    },
    m_radar(a, S, K) {
      K.block(0, 0.05, 1.6, 0.4, 1.4, M.steel);
      K.helipad(-0.42, 0.52, -0.3, 0.33); K.helipad(0.42, 0.52, -0.3, 0.33); K.helipad(-0.42, 0.52, 0.42, 0.33); K.helipad(0.42, 0.52, 0.42, 0.33);
      S.box(0, 0.5, 0.08, 0.24, 0.6, 0.24, M.steelD, { b: 0.06 }); S.box(0, 1.1, 0.08, 0.36, 0.14, 0.34, M.steelL, { b: 0.05 }); S.box(0, 1.14, 0.255, 0.3, 0.06, 0.012, M.cyan, { b: 0 });
      K.windows(-0.4, 0.25, 0.76, 3, 0.16, M.cyan); K.door(0.4, 0.75, 0.26, 0.24, M.cyan); S.box(0, 0.42, 0.76, 1.62, 0.055, 0.03, M.team);
      const D = a.part('spin', [0, 1.5, 0.08], { speed: 1.6 }); D.cyl(0, -0.26, 0, 0.04, 0.26, M.gun); D.ball(0, 0.02, 0, 0.42, M.steelL, { half: true, rz: 1.85, sy: 0.32, seg: 20 }); D.torus(-0.04, 0.04, 0, 0.4, 0.016, M.team, { ry: Math.PI / 2, rz: 0.28 }); D.rod([0, 0, 0], [0.34, 0.14, 0], 0.014, M.black); D.ball(0.34, 0.14, 0, 0.045, M.cyan);
    },
    e_radar(a, S, K) {
      K.block(0, 0.1, 1.55, 0.45, 1.35, M.conc);
      S.box(-0.4, 0.53, -0.25, 0.55, 0.38, 0.5, M.ironD, { b: 0.07 }); K.mast(-0.4, 0.9, -0.25, 1.0);
      K.windows(-0.4, 0.28, 0.79, 3, 0.16, M.orange); K.door(0.4, 0.78, 0.28, 0.27, M.orange); S.box(0, 0.46, 0.79, 1.57, 0.06, 0.03, M.team);
      for (const s of [-1, 1]) S.rod([0.35 + s * 0.3, 0.53, 0.05], [0.35 + s * 0.06, 1.2, 0.05], 0.045, M.gun);
      K.barrels(0.45, -0.6, 4); K.bags(-0.5, 0.92, 0.28, 0.14, 0.3, 2.85, 4);
      const D = a.part('spin', [0.35, 1.4, 0.05], { speed: 1.1 }); D.cyl(0, -0.2, 0, 0.05, 0.2, M.gun); D.box(0, 0, 0, 0.07, 0.42, 0.95, M.ironD, { b: 0.02 }); for (let i = -4; i <= 4; i++) D.box(0.045, 0.02, i * 0.1, 0.02, 0.38, 0.022, M.tan, { b: 0 }); D.box(-0.05, 0.16, 0, 0.02, 0.09, 0.96, M.team); D.rod([0, 0.21, 0], [0.3, 0.21, 0], 0.014, M.black); D.ball(0.3, 0.21, 0, 0.035, M.redG);
    },
    m_tech(a, S, K) {
      K.block(0, 0, 2.65, 0.45, 1.65, M.steel);
      S.cyl(-0.7, 0.53, -0.1, 0.6, 0.2, M.steelD, { seg: 24 }); S.ball(-0.7, 0.72, -0.1, 0.56, M.steelL, { half: true, seg: 26, rows: 14 });
      for (let i = 0; i < 4; i++) S.torus(-0.7, 0.72, -0.1, 0.562, 0.012, M.cyan, { ry: i * Math.PI / 4, arc: Math.PI, n: 24 });
      K.pipeRing(-0.7, 0.75, -0.1, 0.57, M.team);
      S.box(0.65, 0.53, -0.2, 0.9, 0.85, 0.8, M.steelD, { b: 0.1 }); for (let i = 0; i < 3; i++) S.box(0.65, 0.68 + i * 0.21, 0.205, 0.75, 0.07, 0.02, M.cyan, { b: 0 }); S.box(0.65, 1.38, -0.2, 0.94, 0.07, 0.84, M.team);
      K.door(0.15, 0.83, 0.4, 0.3, M.cyan); K.windows(-0.85, 0.27, 0.83, 3, 0.18, M.cyan); K.windows(0.92, 0.27, 0.83, 3, 0.18, M.cyan);
      K.mast(1.0, 1.45, -0.45, 0.65); for (const z of [-0.55, 0.45]) { S.cyl(0.05, 0.53, z, 0.1, 0.55, M.glass); K.pipeRing(0.05, 1.08, z, 0.11, M.metal); S.ball(0.05, 1.12, z, 0.07, M.cyan); }
    },
    e_tech(a, S, K) {
      K.block(0, 0, 2.68, 0.55, 1.65, M.conc);
      S.box(-0.7, 0.63, -0.2, 0.95, 0.55, 0.85, M.ironD, { b: 0.09 }); S.ball(-0.7, 1.18, -0.2, 0.44, M.rust, { half: true, sy: 0.85 });
      S.cyl(-0.7, 1.5, -0.2, 0.04, 0.6, M.gun); for (let i = 0; i < 3; i++) S.torus(-0.7, 1.65 + i * 0.14, -0.2, 0.2 - i * 0.03, 0.028, M.copper, { rx: Math.PI / 2 }); S.ball(-0.7, 2.14, -0.2, 0.11, M.cyan);
      for (const x of [0.45, 1.0]) { S.cyl(x, 0.63, -0.3, 0.24, 0.65, M.olive); S.cyl(x, 1.28, -0.3, 0.2, 0.06, M.green); K.pipeRing(x, 1.3, -0.3, 0.23, M.gun); K.pipeRing(x, 0.95, -0.3, 0.25, M.team); }
      K.pipe([0.45, 0.98, -0.05], [1.0, 0.98, -0.05], 0.055, M.copper); K.pipe([-0.2, 0.85, -0.2], [0.45, 0.85, -0.3], 0.07);
      K.door(0.15, 0.83, 0.4, 0.34, M.orange); K.windows(-0.85, 0.32, 0.83, 3, 0.18, M.orange); K.windows(0.95, 0.32, 0.83, 3, 0.18, M.orange);
      S.box(0, 0.56, 0.83, 2.7, 0.07, 0.03, M.team); K.hazard(-0.85, 0.085, 0.93, 0.8); K.barrels(0.75, 0.3, 5);
    },
    m_depot(a, S, K) {
      S.box(0, 0.08, 0, 2.1, 0.05, 2.1, M.steelD); K.hazard(0, 0.13, -1.0, 2.1);
      for (const z of [-0.45, 0.45]) { S.torus(0, 0.1, z, 1.08, 0.08, M.steelL, { arc: Math.PI, seg: 8, n: 28 }); S.torus(0, 0.1, z + 0.085, 1.08, 0.02, M.cyan, { arc: Math.PI, n: 28 }); } K.hazard(0, 0.13, 1.0, 2.1);
      for (const x of [-0.45, 0.45]) S.box(x, 0.13, 0, 0.18, 0.025, 1.8, M.black); for (let z = -0.8; z <= 0.81; z += 0.2) S.box(0, 0.13, z, 0.6, 0.012, 0.035, M.metal, { b: 0 });
      S.box(0, 0.14, 0, 0.7, 0.008, 0.1, M.team, { b: 0 });
      for (const [x, z] of [[-1.15, -1.05], [1.15, -1.05], [-1.15, 1.05], [1.15, 1.05]]) { S.box(x, 0.08, z, 0.2, 0.65, 0.2, M.steel); S.box(x, 0.72, z, 0.25, 0.05, 0.25, M.team); S.ball(x, 0.82, z, 0.05, M.orange); }
      S.box(0, 0.08, -1.18, 2.1, 0.4, 0.3, M.steelD); K.windows(0, 0.28, -1.02, 5, 0.3, M.cyan);
      for (const x of [-1.15, 1.15]) S.box(x, 0.75, -0.3, 0.09, 0.45, 0.09, M.steelD);
      S.box(0, 1.16, -0.3, 2.4, 0.11, 0.14, M.steelL); S.box(0.2, 1.05, -0.3, 0.24, 0.12, 0.2, M.yellow); S.rod([0.2, 1.05, -0.3], [0.2, 0.6, -0.3], 0.012, M.black); S.box(0.2, 0.52, -0.3, 0.16, 0.08, 0.1, M.metal); K.crates(-1.3, 0.2, 5, 11);
    },
    e_depot(a, S, K) {
      S.cyl(0, 0.08, 0.05, 1.05, 0.05, M.ironD, { seg: 24 }); S.torus(0, 0.135, 0.05, 0.85, 0.022, M.yellow, { rx: Math.PI / 2 }); S.cyl(0, 0.13, 0.05, 0.3, 0.012, M.team, { seg: 8 });
      for (let i = 0; i < 12; i++) S.box(Math.cos(i * TAU / 12) * 0.6, 0.13, 0.05 + Math.sin(i * TAU / 12) * 0.6, 0.45, 0.015, 0.04, M.gun, { ry: -i * TAU / 12, b: 0 });
      K.hazard(0, 0.085, 1.33, 2.6);
      S.box(0.95, 0.08, -1.0, 0.8, 0.55, 0.6, M.rust, { b: 0.08 }); K.windows(0.95, 0.35, -0.69, 3, 0.2, M.orange); S.box(0.95, 0.63, -1.0, 0.84, 0.05, 0.64, M.team);
      S.rod([-1.1, 0.08, -0.6], [-1.1, 1.35, -0.6], 0.09, M.yellow, { seg: 8 }); S.rod([-1.1, 1.3, -0.6], [0.05, 1.5, -0.1], 0.065, M.yellow); S.rod([0.05, 1.5, -0.1], [0.05, 0.75, -0.1], 0.012, M.black); S.torus(0.05, 0.68, -0.1, 0.09, 0.028, M.metal, { arc: 4.8 });
      K.barrels(-1.3, 0.9, 6); K.crates(0.9, 0.95, 5, 13);
    },
    m_shipyard(a, S, K) {
      S.box(0, -0.3, -1.0, 2.8, 0.55, 0.9, M.conc); for (const x of [-1.15, 1.15]) S.box(x, -0.3, 0.4, 0.45, 0.5, 2.0, M.conc);
      K.hazard(0, 0.26, -0.58, 1.8); for (const x of [-1.15, 1.15]) S.box(x, 0.2, 0.4, 0.47, 0.035, 0.3, M.team);
      K.block(-0.65, -1.08, 1.1, 0.55, 0.6, M.steel, 0.25); K.windows(-0.65, 0.55, -0.77, 5, 0.18, M.cyan); S.box(-0.65, 0.82, -1.08, 0.7, 0.04, 0.4, M.team);
      for (const x of [0.35, 1.2]) S.box(x, 0.25, -0.9, 0.16, 1.1, 0.16, M.steelD); S.box(0.75, 1.3, -0.9, 1.2, 0.14, 0.2, M.steelL); S.rod([0.75, 1.3, -0.9], [0.75, 0.6, -0.9], 0.012, M.black); S.box(0.75, 0.52, -0.9, 0.2, 0.08, 0.14, M.yellow);
      for (const z of [-0.2, 0.45, 1.1]) for (const x of [-0.94, 0.94]) S.ball(x, 0.25, z, 0.045, M.orange);
      K.mast(-1.2, 0.25, -0.4, 0.55); K.crates(1.0, 0.1, 4, 17);
    },
    e_shipyard(a, S, K) {
      S.box(0, -0.3, -1.0, 2.8, 0.6, 0.92, M.concD); for (const x of [-1.13, 1.13]) S.box(x, -0.3, 0.4, 0.5, 0.55, 2.0, M.concD);
      for (let z = -0.4; z <= 1.3; z += 0.28) for (const x of [-1.13, 1.13]) S.box(x, 0.25, z, 0.52, 0.03, 0.09, M.ironD);
      K.block(-0.62, -1.05, 1.15, 0.65, 0.65, M.rust, 0.3); K.teeth(-0.62, 1.02, -1.05, 2, 0.55, 0.28, 0.6, M.ironD); K.door(-0.62, -0.72, 0.4, 0.6, M.orange);
      S.rod([0.9, 0.3, -1.0], [0.9, 1.6, -1.0], 0.085, M.yellow, { seg: 8 }); S.rod([0.9, 1.55, -1.0], [0.05, 1.45, -0.4], 0.06, M.yellow); S.rod([0.05, 1.45, -0.4], [0.05, 0.5, -0.4], 0.012, M.black); S.box(0.05, 0.4, -0.4, 0.2, 0.1, 0.16, M.ironD);
      K.stack(0.4, -1.2, 0.13, 0.9, M.ironD, 0.3); K.flag(1.15, 0.25, -0.4, 1.0); S.box(1.13, 0.26, 0.9, 0.52, 0.04, 0.2, M.team); S.box(-1.13, 0.26, 0.9, 0.52, 0.04, 0.2, M.team);
      for (const z of [-0.3, 0.55, 1.35]) for (const x of [-0.9, 0.9]) S.ball(x, 0.28, z, 0.045, M.redG);
    },
    m_turret(a, S, K) {
      S.cyl(0, 0.06, 0, 0.44, 0.17, M.conc, { r2: 0.37, seg: 10 }); S.cyl(0, 0.23, 0, 0.3, 0.09, M.steelD, { seg: 16 });
      const T = a.part('turret', [0, 0.32, 0]); T.prism([[-0.25, -0.22], [0.1, -0.24], [0.27, -0.09], [0.27, 0.09], [0.1, 0.24], [-0.25, 0.22]], 0, 0.22, M.steelL, { tx: 0.75 }); T.box(-0.14, 0.21, 0, 0.09, 0.025, 0.34, M.team); T.box(0.06, 0.22, -0.08, 0.09, 0.06, 0.08, M.gun); T.box(0.108, 0.235, -0.08, 0.008, 0.03, 0.05, M.cyan, { b: 0 });
      for (const s of [-1, 1]) gun(T, 0.22, 0.11, s * 0.085, 0.36, 0.028, M.metal);
      a.muzzle = [0.6, 0.43];
    },
    e_turret(a, S, K) {
      S.cyl(0, 0.04, 0, 0.45, 0.06, M.concD, { seg: 12 }); K.bags(0, 0, 0.37, 0.37, 0, TAU, 12); S.cyl(0, 0.08, 0, 0.17, 0.22, M.ironD, { seg: 8 });
      const T = a.part('turret', [0, 0.3, 0]); T.box(-0.02, 0, 0, 0.24, 0.14, 0.18, M.iron); T.box(0.11, -0.02, 0, 0.045, 0.3, 0.42, M.ironL); T.box(0.137, 0.2, 0, 0.012, 0.05, 0.4, M.team); gun(T, 0.14, 0.09, 0, 0.38, 0.036); T.box(-0.03, 0.02, 0.15, 0.14, 0.11, 0.1, M.olive); rivets(T, 0.14, 0.14, 0.06, 0.16);
      a.muzzle = [0.55, 0.39];
    },
    m_aa(a, S, K) {
      S.box(0, 0.06, 0, 0.82, 0.2, 0.82, M.conc, { b: 0.07 }); K.hazard(0, 0.14, 0.42, 0.7, 0.012); S.cyl(0, 0.26, 0, 0.17, 0.35, M.steel);
      const T = a.part('turret', [0, 0.6, 0]); T.box(0, -0.03, 0, 0.18, 0.16, 0.34, M.steelD);
      for (const s of [-1, 1]) { T.box(0, 0.02, s * 0.3, 0.42, 0.22, 0.24, M.steelL, { rz: 0.42, b: 0.045 }); T.box(-0.1, 0.19, s * 0.3, 0.1, 0.03, 0.25, M.team, { rz: 0.42 }); for (const q of [-0.055, 0.055]) for (const y of [0.09, 0.18]) { T.rod([0.14, y, s * 0.3 + q], [0.27, y + 0.058, s * 0.3 + q], 0.03, M.white); T.ball(0.27, y + 0.058, s * 0.3 + q, 0.03, M.red, { seg: 8, rows: 6 }); } }
      T.ball(0.1, 0.2, 0, 0.055, M.glass);
      a.muzzle = [0.28, 0.77];
    },
    e_aa(a, S, K) {
      S.box(0, 0.06, 0, 0.84, 0.17, 0.84, M.ironD, { b: 0.06 }); for (const x of [-0.33, 0.33]) for (const z of [-0.33, 0.33]) S.ball(x, 0.24, z, 0.04, M.brass); S.cyl(0, 0.23, 0, 0.26, 0.24, M.rust, { seg: 10 });
      const T = a.part('turret', [0, 0.47, 0]); T.box(-0.08, 0, 0, 0.36, 0.28, 0.42, M.iron, { b: 0.07 }); T.box(-0.18, 0.27, 0, 0.1, 0.03, 0.43, M.team);
      for (const s of [-0.13, 0, 0.13]) { const y = s ? 0.1 : 0.19; T.rod([0.05, y, s], [0.45, y + 0.25, s], 0.03, M.gun); T.rod([0.4, y + 0.219, s], [0.5, y + 0.281, s], 0.045, M.ironD); }
      T.ball(-0.1, 0.18, 0.26, 0.09, M.ironD);
      a.muzzle = [0.48, 0.88];
    },
    m_prism(a, S, K) {
      S.cyl(0, 0.06, 0, 0.43, 0.2, M.conc, { r2: 0.34, seg: 8 }); spire(S, 0, 0.26, 0, 0.23, 0.9, M.steel);
      for (let i = 0; i < 3; i++) K.pipeRing(0, 0.45 + i * 0.24, 0, 0.215 - i * 0.026, M.cyan);
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4 + 0.78, c = Math.cos(an), s = Math.sin(an); S.rod([c * 0.36, 0.2, s * 0.36], [c * 0.17, 0.85, s * 0.17], 0.035, M.steelD); S.rod([c * 0.12, 1.12, s * 0.12], [c * 0.25, 1.38, s * 0.25], 0.035, M.steelL); S.rod([c * 0.25, 1.38, s * 0.25], [c * 0.13, 1.65, s * 0.13], 0.024, M.steelL); }
      K.pipeRing(0, 1.14, 0, 0.15, M.team);
      const D = a.part('spin', [0, 1.46, 0], { speed: 1.4 }); D.ico(0, 0, 0, 0.19, M.cyan, { sy: 1.4 });
      a.muzzle = [0, 1.46];
    },
    e_tesla(a, S, K) {
      S.box(0, 0.06, 0, 0.78, 0.18, 0.78, M.ironD, { b: 0.07 }); K.hazard(0, 0.13, 0.4, 0.66, 0.012); S.cyl(0, 0.24, 0, 0.27, 0.18, M.rust, { seg: 10 }); K.pipeRing(0, 0.34, 0, 0.285, M.team);
      S.cyl(0, 0.42, 0, 0.08, 1.0, M.concL);
      for (let i = 0; i < 6; i++) S.torus(0, 0.55 + i * 0.14, 0, 0.25 - i * 0.023, 0.045, M.copper, { rx: Math.PI / 2 });
      S.ball(0, 1.6, 0, 0.19, M.metal, { seg: 18 }); K.pipeRing(0, 1.6, 0, 0.195, M.cyan);
      for (const s of [-1, 1]) { S.rod([s * 0.32, 0.2, 0.2], [s * 0.22, 1.15, 0.05], 0.03, M.gun); S.ball(s * 0.22, 1.16, 0.05, 0.05, M.cyan); }
      a.muzzle = [0, 1.6];
    },
    e_bunker(a, S, K) {
      S.prism([[-0.9, -0.65], [-0.6, -0.88], [0.6, -0.88], [0.9, -0.65], [0.9, 0.65], [0.6, 0.85], [-0.6, 0.85], [-0.9, 0.65]], 0.06, 0.45, M.conc, { tx: 0.78 });
      S.prism([[-0.6, -0.55], [0.6, -0.55], [0.6, 0.55], [-0.6, 0.55]], 0.5, 0.14, M.concL, { tx: 0.82 });
      for (const x of [-0.42, 0, 0.42]) { S.box(x, 0.25, 0.7, 0.27, 0.11, 0.1, M.black); S.box(x, 0.355, 0.73, 0.33, 0.045, 0.14, M.concD); }
      for (const z of [-0.3, 0.25]) for (const s of [-1, 1]) S.box(s * 0.775, 0.25, z, 0.1, 0.1, 0.26, M.black);
      S.box(0, 0.64, 0, 0.42, 0.05, 0.42, M.ironD); hatch(S, 0, 0.69, 0, 0.15); S.box(0, 0.515, 0.5, 0.8, 0.02, 0.1, M.team);
      K.bags(0, 0.55, 0.85, 0.42, 0.25, 2.9, 11); K.flag(-0.4, 0.62, -0.3, 0.7);
    },
    e_reactor(a, S, K) {
      K.block(0, 0.1, 2.5, 0.25, 2.3, M.conc); K.hazard(0, 0.085, 1.33, 2.6);
      for (const x of [-0.75, 0.75]) {
        S.cyl(x, 0.33, -0.55, 0.62, 0.65, M.concL, { r2: 0.42, seg: 24 }); S.cyl(x, 0.98, -0.55, 0.42, 0.65, M.concL, { r2: 0.5, seg: 24 });
        K.pipeRing(x, 1.63, -0.55, 0.49, M.concD); S.cyl(x, 1.62, -0.55, 0.43, 0.012, M.black, { seg: 24 }); K.pipeRing(x, 1.38, -0.55, 0.455, M.team);
      }
      S.box(0, 0.33, 0.45, 1.3, 0.55, 0.9, M.ironD, { b: 0.1 }); S.ball(0, 0.86, 0.45, 0.45, M.rust, { half: true, seg: 22 });
      for (let i = 0; i < 4; i++) S.torus(0, 0.86, 0.45, 0.455, 0.018, M.gun, { ry: i * Math.PI / 4, arc: Math.PI });
      S.ball(0, 1.1, 0.84, 0.11, M.green, { sz: 0.35 }); K.windows(0, 0.55, 0.91, 4, 0.26, M.green, 0.16, 0.1);
      K.pipe([-0.6, 0.65, 0.45], [-0.95, 0.5, -0.05], 0.09, M.copper); K.pipe([0.6, 0.65, 0.45], [0.95, 0.5, -0.05], 0.09, M.copper); K.barrels(-1.2, 0.8, 5); K.barrels(0.85, 0.8, 5);
    },
    e_vats(a, S, K) {
      K.block(0, 0, 1.6, 0.28, 2.6, M.ironD);
      for (const z of [-0.65, 0.62]) {
        S.cyl(0, 0.36, z, 0.6, 0.55, M.iron, { seg: 22 }); S.cyl(0, 0.9, z, 0.5, 0.03, M.green, { seg: 22 }); S.torus(0, 0.92, z, 0.56, 0.06, M.ironD, { rx: Math.PI / 2 }); K.pipeRing(0, 0.6, z, 0.62, M.team);
        S.ball(-0.15, 0.9, z + 0.1, 0.13, M.green, { sy: 0.6 }); for (let i = 0; i < 10; i++) S.ball(Math.cos(i * TAU / 10) * 0.61, 0.46, z + Math.sin(i * TAU / 10) * 0.61, 0.025, M.brass, { seg: 5, rows: 3 });
      }
      K.pipe([0.68, 0.45, -1.0], [0.68, 1.2, -0.65], 0.08); K.pipe([0.68, 1.2, -0.65], [0.68, 1.2, 0.6], 0.08); K.pipe([0.68, 1.2, 0.6], [0.3, 0.95, 0.6], 0.07, M.copper);
      K.hazard(0, 0.085, 1.45, 1.6); K.windows(0, 0.15, 1.31, 4, 0.28, M.green); K.flag(-0.7, 0.36, -1.15, 0.9);
    },
    m_extractor(a, S, K) {
      K.block(-0.3, -0.25, 1.9, 0.55, 1.9, M.steel);
      S.cyl(-0.6, 0.63, -0.5, 0.55, 0.55, M.steelD, { seg: 22 }); S.ball(-0.6, 1.18, -0.5, 0.55, M.steelL, { half: true, sy: 0.55 }); K.pipeRing(-0.6, 0.9, -0.5, 0.565, M.team);
      for (let i = 0; i < 6; i++) S.cone(0.2 + i * 0.2, 0.1, 0.95 + (i & 1) * 0.16, 0.085, 0.3 + (i % 3) * 0.1, i & 1 ? M.gem2 : M.gem, { seg: 6 });
      S.box(0.75, 0.08, 0.95, 1.35, 0.03, 0.55, M.gun); K.hazard(0.75, 0.085, 1.28, 1.35);
      S.rod([0.1, 0.63, 0.3], [0.1, 1.4, 0.3], 0.07, M.yellow, { seg: 8 }); S.rod([0.1, 1.4, 0.3], [1.0, 1.25, 0.6], 0.05, M.yellow); S.rod([1.0, 1.25, 0.6], [1.0, 0.6, 0.6], 0.012, M.black);
      K.windows(-0.75, 0.33, 0.71, 4, 0.2, M.cyan); K.mast(-1.15, 0.63, 0.45, 0.65); K.vents(0.0, 0.66, -0.9, 3);
    },
    m_cloud(a, S, K) {
      K.block(0, 0.05, 1.55, 0.42, 1.4, M.steel);
      for (const x of [-0.4, 0.4]) { S.cyl(x, 0.5, -0.15, 0.32, 0.55, M.steelD, { r2: 0.26 }); S.torus(x, 1.07, -0.15, 0.24, 0.05, M.steelL, { rx: Math.PI / 2 }); S.cyl(x, 1.04, -0.15, 0.2, 0.012, M.black); K.pipeRing(x, 0.8, -0.15, 0.3, M.team); }
      S.box(0, 0.5, 0.45, 0.6, 0.32, 0.4, M.steelL, { b: 0.07 }); S.box(0, 0.65, 0.655, 0.45, 0.07, 0.012, M.cyan, { b: 0 }); K.mast(0, 0.82, 0.4, 0.55);
      K.windows(-0.45, 0.27, 0.76, 3, 0.16, M.cyan); K.windows(0.45, 0.27, 0.76, 3, 0.16, M.cyan);
    },
    m_super_blink(a, S, K) {
      K.block(0, 0, 2.6, 0.22, 2.5, M.steel);
      S.cyl(0, 0.3, 0.05, 0.95, 0.07, M.steelD, { seg: 32 }); S.cyl(0, 0.37, 0.05, 0.72, 0.012, M.black, { seg: 32 }); K.pipeRing(0, 0.39, 0.05, 0.73, M.violet); K.pipeRing(0, 0.39, 0.05, 0.4, M.violet);
      for (const x of [-1.05, 1.05]) { S.box(x, 0.3, -0.05, 0.38, 1.15, 0.5, M.steelD, { b: 0.09 }); S.box(x, 1.25, -0.05, 0.42, 0.09, 0.54, M.team); S.ball(x, 1.55, -0.05, 0.09, M.violet); }
      S.torus(0, 1.15, -0.05, 1.03, 0.11, M.steelL, { arc: Math.PI, seg: 10, n: 40 }); S.torus(0, 1.15, 0.075, 1.03, 0.025, M.violet, { arc: Math.PI, n: 40 });
      for (let i = 0; i < 5; i++) { const an = (i + 0.5) * Math.PI / 5; S.box(Math.cos(an) * 1.03, 1.06 + Math.sin(an) * 1.03, -0.05, 0.19, 0.19, 0.3, M.steelD, { rz: an }); }
      K.hazard(0, 0.085, 1.45, 2.5); K.windows(-0.8, 0.14, 1.26, 3, 0.22, M.violet); K.windows(0.8, 0.14, 1.26, 3, 0.22, M.violet);
      const D = a.part('spin', [0, 0.9, 0.05], { speed: 1.8 }); for (let i = 0; i < 4; i++) D.ico(Math.cos(i * TAU / 4) * 0.55, 0, Math.sin(i * TAU / 4) * 0.55, 0.08, M.violet, { sy: 1.8 });
    },
    m_super_storm(a, S, K) {
      K.block(0, 0, 2.6, 0.32, 2.5, M.steel);
      S.cyl(0, 0.4, 0, 0.85, 0.3, M.steelD, { r2: 0.68, seg: 28 }); K.pipeRing(0, 0.6, 0, 0.76, M.team); S.cyl(0, 0.7, 0, 0.34, 0.8, M.steelL);
      S.cyl(0, 1.5, 0, 0.09, 0.95, M.steelD); for (let i = 0; i < 4; i++) S.torus(0, 1.65 + i * 0.22, 0, 0.42 - i * 0.075, 0.035, i & 1 ? M.steelL : M.cyan, { rx: Math.PI / 2 }); S.ball(0, 2.55, 0, 0.17, M.cyan);
      for (const [x, z] of [[-1.02, -0.95], [1.02, -0.95], [-1.02, 0.95], [1.02, 0.95]]) { S.rod([x, 0.4, z], [x, 1.45, z], 0.075, M.gun, { seg: 8 }); for (let i = 0; i < 3; i++) S.torus(x, 0.8 + i * 0.18, z, 0.14, 0.03, M.copper, { rx: Math.PI / 2 }); S.ball(x, 1.52, z, 0.09, M.cyan); S.rod([x, 0.55, z], [0, 1.0, 0], 0.028, M.black); }
      K.hazard(0, 0.085, 1.45, 2.5); K.windows(0, 0.2, 1.27, 6, 0.3, M.cyan);
    },
    e_super_shield(a, S, K) {
      K.block(0, 0, 2.6, 0.32, 2.5, M.conc);
      for (const [x, z] of [[-1.0, -0.95], [1.0, -0.95], [-1.0, 0.95], [1.0, 0.95]]) { S.box(x, 0.4, z, 0.4, 0.45, 0.4, M.rust, { b: 0.07 }); S.cone(x, 0.85, z, 0.16, 0.75, M.ironD, { seg: 6 }); S.ball(x, 1.55, z, 0.07, M.orange); K.pipeRing(x, 1.05, z, 0.14, M.team); }
      S.cyl(0, 0.4, 0, 0.8, 0.3, M.ironD, { seg: 24 }); S.ball(0, 0.7, 0, 0.7, mat('#8a5a20', 0.34, 0.85, 0.12), { half: true, sy: 1.15, seg: 26, rows: 14 });
      for (let i = 0; i < 4; i++) S.torus(0, 0.7, 0, 0.71, 0.035, M.gun, { ry: i * Math.PI / 4, arc: Math.PI, n: 26 }); K.pipeRing(0, 1.15, 0, 0.6, M.gun); S.ball(0, 1.55, 0, 0.12, M.orange);
      K.hazard(0, 0.085, 1.45, 2.5); K.door(0, 1.26, 0.45, 0.2, M.orange);
    },
    e_super_comet(a, S, K) {
      K.block(0, 0, 2.6, 0.38, 2.5, M.conc);
      S.cyl(0, 0.46, 0, 0.95, 0.08, M.ironD, { seg: 28 }); S.cyl(0, 0.54, 0, 0.74, 0.012, M.black, { seg: 28 }); S.torus(0, 0.55, 0, 0.78, 0.055, M.gun, { rx: Math.PI / 2 });
      for (const s of [-1, 1]) { S.box(s * 1.0, 0.5, -0.35, 0.09, 0.85, 1.0, M.iron, { rz: s * 0.55 }); S.box(s * 1.22, 1.22, -0.35, 0.1, 0.09, 1.02, M.team, { rz: s * 0.55 }); S.rod([s * 0.75, 0.55, 0.45], [s * 0.3, 1.25, 0.1], 0.04, M.yellow); }
      S.cyl(0, 0.55, 0, 0.27, 1.0, M.white, { seg: 18 }); S.cyl(0, 1.12, 0, 0.275, 0.17, M.team, { seg: 18 }); S.cyl(0, 1.4, 0, 0.274, 0.06, M.yellow, { seg: 18 }); S.cyl(0, 1.55, 0, 0.27, 0.55, M.red, { r2: 0.01, seg: 18 });
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4 + 0.78; S.box(Math.cos(an) * 0.34, 0.55, Math.sin(an) * 0.34, 0.2, 0.36, 0.025, M.ironD, { ry: -an }); }
      S.box(0.95, 0.46, 0.9, 0.45, 0.3, 0.4, M.rust, { b: 0.05 }); K.windows(0.95, 0.58, 1.11, 2, 0.17, M.orange); K.hazard(0, 0.085, 1.45, 2.5); K.barrels(-1.2, 0.85, 4);
    },
    n_house(a, S, K) {
      S.box(0, 0.08, -0.05, 1.4, 0.65, 1.15, M.brick);
      S.prism([[-0.75, -0.68], [0.1, -0.68], [0.1, 0.58], [-0.75, 0.58]], 0.73, 0.5, mat('#5c3a30', 0.95, 0), { tx: 0.98, tz: 0.04 });
      for (let i = 0; i < 4; i++) S.rod([0.18 + i * 0.16, 0.73, 0.52], [0.18 + i * 0.16, 1.2 - i * 0.07, -0.05], 0.025, M.wood);
      S.box(0.45, 0.73, -0.45, 0.45, 0.3 , 0.12, M.brick); S.box(0.62, 0.73, -0.2, 0.12, 0.18, 0.4, M.brick); S.box(-0.4, 1.0, -0.3, 0.16, 0.42, 0.16, mat('#6e4638', 0.95, 0));
      S.box(-0.05, 0.08, 0.53, 0.24, 0.4, 0.02, M.black, { b: 0 }); S.box(-0.05, 0.25, 0.545, 0.34, 0.05, 0.015, M.wood, { rz: 0.5, b: 0 });
      for (const x of [-0.47, 0.42]) { S.box(x, 0.3, 0.53, 0.25, 0.23, 0.02, M.black, { b: 0 }); S.box(x, 0.4, 0.545, 0.3, 0.035, 0.015, M.wood, { rz: 0.6, b: 0 }); S.box(x, 0.4, 0.546, 0.3, 0.035, 0.015, M.wood, { rz: -0.6, b: 0 }); }
      for (let i = 0; i < 18; i++) S.ico(0.2 + hash(i, 3) * 0.7, 0.1, 0.45 + hash(i, 4) * 0.45, 0.04 + hash(i, 5) * 0.08, i & 1 ? M.concD : M.brick, { rx: i, ry: i, sy: 0.6 });
    },
    n_well(a, S, K) {
      S.box(0, 0.06, 0, 1.7, 0.1, 1.5, M.concD);
      S.cyl(-0.45, 0.14, -0.3, 0.33, 0.55, M.rust); S.ball(-0.45, 0.69, -0.3, 0.33, M.ironD, { half: true, sy: 0.4 });
      for (const s of [-1, 1]) { S.rod([0.35 + s * 0.3, 0.14, 0.2], [0.35, 1.0, 0.1], 0.035, M.gun); S.rod([0.35 + s * 0.3, 0.14, 0], [0.35, 1.0, 0.1], 0.035, M.gun); }
      S.box(-0.1, 0.14, 0.4, 0.45, 0.28, 0.3, M.olive); K.pipe([0.6, 0.14, 0.1], [0.6, 0.4, 0.1], 0.06); K.pipe([0.6, 0.3, 0.1], [-0.3, 0.3, -0.3], 0.045, M.copper); K.hazard(0, 0.17, 0.66, 1.5);
      S.box(0.0, 0.42, 0.4, 0.16, 0.09, 0.12, M.team); K.barrels(0.45, -0.6, 5);
      const D = a.part('bob', [0.35, 1.02, 0.1], { speed: 2 }); D.box(0.04, -0.03, 0, 0.95, 0.09, 0.11, M.yellow); D.ball(0.54, -0.02, 0, 0.13, M.ironD, { sx: 0.8, sz: 0.6 }); D.rod([0.56, -0.02, 0], [0.56, -0.6, 0], 0.012, M.metal); D.box(-0.4, -0.12, 0, 0.18, 0.16, 0.18, M.team);
    },
    n_hospital(a, S, K) {
      K.block(0, -0.05, 1.55, 0.6, 1.3, M.white);
      S.box(0, 0.68, -0.05, 0.75, 0.04, 0.75, M.concL); S.box(0, 0.72, -0.05, 0.6, 0.02, 0.18, M.red); S.box(0, 0.722, -0.05, 0.18, 0.02, 0.6, M.red);
      K.door(0, 0.6, 0.36, 0.32, M.warm); K.windows(-0.5, 0.3, 0.61, 2, 0.19, M.warm, 0.12, 0.12); K.windows(0.5, 0.3, 0.61, 2, 0.19, M.warm, 0.12, 0.12);
      K.bags(-0.5, 0.78, 0.3, 0.14, 0.25, 2.9, 4); K.bags(0.5, 0.78, 0.3, 0.14, 0.25, 2.9, 4); S.prism([[-0.9, -0.3], [-0.6, -0.3], [-0.6, 0.3], [-0.9, 0.3]], 0.08, 0.3, M.olive, { tx: 0.1, tz: 1 }); K.flag(0.82, 0.08, -0.7, 1.0);
    },
    n_tower(a, S, K) {
      S.prism([[-0.55, -0.55], [0.55, -0.55], [0.55, 0.55], [-0.55, 0.55]], 0.06, 1.2, M.concL, { tx: 0.68 });
      for (let y = 0.35; y < 1.2; y += 0.3) S.box(0, y, 0, 1.11 - y * 0.29, 0.025, 1.11 - y * 0.29, M.concD);
      S.box(0, 1.26, 0, 1.0, 0.09, 1.0, M.concD); S.box(0, 1.35, 0, 0.82, 0.24, 0.82, M.conc); S.box(0, 1.41, 0, 0.84, 0.09, 0.84, M.black);
      S.prism([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], 1.59, 0.28, mat('#5c3a30', 0.95, 0), { tx: 0.15 });
      K.door(0, 0.53, 0.2, 0.22); K.windows(0, 0.7, 0.45, 1, 0, M.warm, 0.1, 0.16); K.flag(0.42, 1.35, 0.42, 0.75); S.box(0, 1.25, 0.505, 0.7, 0.09, 0.012, M.team, { b: 0 });
      for (let i = 0; i < 10; i++) S.ico(-0.8 + hash(i, 9) * 1.6, 0.09, 0.62 + hash(i, 10) * 0.25, 0.06, M.concD, { rx: i, sy: 0.6 });
    },
    n_airport(a, S, K) {
      S.box(0, 0.06, 0, 2.85, 0.04, 2.85, M.concD);
      S.box(0, 0.1, 0.7, 2.75, 0.012, 1.0, M.gun, { b: 0 }); for (let x = -1.15; x <= 1.16; x += 0.46) S.box(x, 0.113, 0.7, 0.24, 0.008, 0.05, M.white, { b: 0 });
      K.helipad(0.85, 0.1, -0.1, 0.38);
      S.cyl(-0.65, 0.1, -0.65, 0.58, 1.1, M.olive, { axis: 'x', seg: 22 }); S.box(-0.09, 0.08, -0.65, 0.03, 0.5, 0.9, M.black); for (const x of [-1.1, -0.65, -0.2]) S.torus(x, 0.1, -0.65, 0.585, 0.025, M.ironD, { ry: Math.PI / 2, arc: Math.PI });
      S.box(0.75, 0.08, -1.0, 0.4, 0.95, 0.4, M.conc); S.box(0.75, 1.03, -1.0, 0.58, 0.25, 0.58, M.glass); S.box(0.75, 1.28, -1.0, 0.66, 0.07, 0.66, M.concD); K.mast(0.75, 1.35, -1.0, 0.4); S.box(0.75, 0.92, -1.0, 0.6, 0.06, 0.6, M.team);
      S.rod([0.1, 0.08, -0.15], [0.1, 0.8, -0.15], 0.016, M.metal); S.cone(0.27, 0.77, -0.15, 0.07, 0.3, M.orange, { rz: -Math.PI / 2 }); K.crates(-1.2, 0.0, 6, 19);
    },
  };

  // ---------------------------------------------------------------- Iron Dominion fortress buildings (brutal industrial redesign)
  // Smokestack, plume and glow anchors used by buildingFx() are kept in place.
  const eHedge = (S, x, z, s) => { S.rod([x - s, 0.05, z - s], [x + s, 0.05 + s * 2, z + s], 0.016, M.rust, { seg: 4 }); S.rod([x - s, 0.05, z + s], [x + s, 0.05 + s * 2, z - s], 0.016, M.rust, { seg: 4 }); S.rod([x - s, 0.05 + s, z], [x + s, 0.05 + s, z], 0.016, M.ironD, { seg: 4 }); };
  const eBrazier = (S, x, y, z, h) => { S.rod([x, y, z], [x, y + h, z], 0.018, M.ironD, { seg: 4 }); S.cyl(x, y + h, z, 0.07, 0.05, M.gun, { r2: 0.045, seg: 5 }); S.cone(x, y + h + 0.05, z, 0.05, 0.06, M.orange, { seg: 5 }); };
  const eSkullStake = (S, x, z, h) => { S.rod([x, 0.06, z], [x, 0.06 + h, z], 0.014, M.ironD, { seg: 4 }); S.ball(x, 0.06 + h + 0.03, z, 0.034, EBONE, { seg: 5, rows: 3, sy: 1.1 }); S.box(x, 0.06 + h + 0.005, z + 0.025, 0.045, 0.012, 0.012, M.black, { b: 0 }); };
  const eDrums = (S, x, z, n) => { for (let i = 0; i < n; i++) { const bx = x + (i % 3) * 0.15, bz = z + ((i / 3) | 0) * 0.15; S.cyl(bx, 0.08, bz, 0.062, 0.17, i & 1 ? M.rust : M.ironD, { seg: 6 }); } };
  const eHeap = (S, x, z, r, n, seed) => { n = Math.max(2, n - 1); for (let i = 0; i < n; i++) S.ico(x + (hash(i, seed, 1) - 0.5) * r * 1.6, 0.07 + hash(i, seed, 2) * r * 0.5, z + (hash(i, seed, 3) - 0.5) * r * 1.6, r * (0.35 + hash(i, seed, 4) * 0.4), i % 3 === 0 ? M.rust : i % 3 === 1 ? M.ironD : ECOAL, { rx: i, ry: i * 2, sy: 0.7 }); };
  const eBanner = (S, x, y, z, w, h) => { S.box(x, y, z, w, h, 0.012, EBAN, { b: 0 }); S.box(x, y + h - 0.025, z + 0.004, w + 0.03, 0.03, 0.02, M.ironD, { b: 0 }); for (let i = 0; i < 2; i++) S.cone(x - w / 4 + i * w / 2, y - 0.07, z, w * 0.2, 0.09, EBAN, { rx: Math.PI, seg: 3 }); S.box(x, y + h * 0.45, z + 0.008, w * 0.3, h * 0.22, 0.006, EBONE, { b: 0 }); };
  const eCrenel = (S, x, y, z, r, n, m) => { for (let i = 0; i < n; i++) { const an = i * TAU / n; S.box(x + Math.cos(an) * r, y, z + Math.sin(an) * r, 0.09, 0.1, 0.07, m, { b: 0, ry: -an }); } };

  Object.assign(BUILD, {
    e_hq(a, S, K) { // War Citadel
      K.block(0, 0.1, 2.55, 0.65, 2.15, M.iron);
      for (const x of [-0.98, 0.98]) { // flanking keeps with crenellated crowns and braziers
        S.box(x, 0.75, -0.6, 0.62, 0.66, 0.64, M.ironD, { b: 0.03 }); S.box(x, 1.41, -0.6, 0.78, 0.07, 0.8, M.rust, { b: 0 });
        for (let i = 0; i < 3; i++) for (const s of [-1, 1]) S.box(x - 0.3 + i * 0.3, 1.48, -0.6 + s * 0.37, 0.14, 0.12, 0.06, M.ironD, { b: 0 });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.cone(x + sx * 0.3, 1.48, -0.6 + sz * 0.3, 0.045, 0.3, M.metal, { seg: 4 });
        K.windows(x, 1.0, -0.28, 2, 0.18, M.orange, 0.07, 0.1); S.box(x, 1.2, -0.275, 0.4, 0.02, 0.02, M.rust, { b: 0 });
      }
      S.box(0, 0.8, -0.3, 1.0, 0.63, 0.9, M.rust, { b: 0.08 }); S.box(0, 1.43, -0.3, 1.1, 0.06, 1.0, M.ironD, { b: 0 }); K.roof(0, 1.49, -0.3, 1.0, 0.9);
      S.box(0, 1.49, -0.55, 0.72, 0.34, 0.4, M.ironD, { b: 0.04 }); S.box(0, 1.83, -0.55, 0.82, 0.05, 0.5, M.rust, { b: 0 }); K.windows(0, 1.62, -0.345, 3, 0.2, M.orange, 0.08, 0.1);
      for (const x of [-0.3, 0, 0.3]) S.cone(x, 1.88, -0.78, 0.04, 0.22, M.metal, { seg: 4 });
      K.emblem(0, 1.49, -0.08, 0.2); K.windows(0, 1.0, 0.17, 3, 0.28, M.orange, 0.1, 0.12);
      K.grate(0.45, 0.85, 0.62, 0.5, 0.36); K.grate(-0.35, 0.85, 0.62, 0.4, 0.36);
      K.door(0, 1.18, 0.7, 0.42, M.orange);
      for (const s of [-1, 1]) eBanner(S, s * 0.66, 0.28, 1.2, 0.2, 0.4);
      K.stack(-1.05, 0.55, 0.19, 1.14, M.ironD, 0.86); K.stack(1.08, 0.5, 0.14, 0.85, M.rust, 0.86);
      K.mast(0.52, 1.49, -0.52, 0.8); K.flag(0.98, 1.48, -0.6, 0.5); K.flag(-0.98, 1.48, -0.6, 0.5);
      eHeap(S, -1.2, 1.05, 0.2, 3, 3); eDrums(S, 1.0, 1.05, 2);
    },
    e_power(a, S, K) { // Furnace Dynamo
      K.block(-0.05, 0.3, 1.5, 0.45, 0.95, M.ironD);
      K.stack(-0.55, -0.4, 0.21, 1.25, M.rust); K.stack(-0.02, -0.5, 0.21, 1.45, M.iron);
      S.cyl(0.55, 0.08, -0.3, 0.36, 0.5, M.iron, { seg: 12 }); for (const y of [0.2, 0.42]) S.cyl(0.55, y, -0.3, 0.385, 0.04, M.rust, { seg: 12 });
      S.ball(0.55, 0.58, -0.3, 0.36, M.ironD, { half: true, sy: 0.6, seg: 12, rows: 5 }); S.cyl(0.55, 0.78, -0.3, 0.14, 0.02, M.black, { seg: 8 }); S.cyl(0.55, 0.795, -0.3, 0.1, 0.02, M.orange, { seg: 8 });
      for (let i = 0; i < 8; i++) { const an = i * TAU / 8; S.cone(0.55 + Math.cos(an) * 0.4, 0.34, -0.3 + Math.sin(an) * 0.4, 0.03, 0.22, M.metal, { seg: 4, rz: -Math.cos(an) * 0.35, rx: Math.sin(an) * 0.35 }); }
      K.door(-0.3, 0.78, 0.45, 0.28, M.orange); K.windows(0.35, 0.27, 0.78, 3, 0.15, M.orange, 0.09, 0.09);
      K.pipe([-0.55, 0.78, -0.18], [0.5, 0.74, -0.04], 0.05, M.copper); K.vents(-0.55, 0.66, 0.3, 4); K.emblem(0.22, 0.65, 0.4, 0.17);
      eHeap(S, 0.7, 0.9, 0.17, 4, 7); S.ico(0.72, 0.16, 0.9, 0.05, M.orange, { sy: 0.7 }); eDrums(S, -0.85, 0.72, 2);
    },
    e_refinery(a, S, K) { // Smelting Works
      K.block(-0.45, -0.45, 1.7, 0.75, 1.35, M.rust);
      K.teeth(-0.45, 0.95, -0.45, 3, 0.52, 0.34, 1.2, M.ironD);
      K.stack(-1.15, -1.0, 0.16, 1.7, M.ironD); K.stack(-0.7, -1.12, 0.12, 1.35, M.ironD);
      S.cyl(0.9, 0.08, -0.55, 0.46, 0.62, M.ironD, { seg: 12 }); S.cyl(0.9, 0.37, -0.55, 0.485, 0.045, M.rust, { seg: 12 });
      S.cyl(0.9, 0.7, -0.55, 0.4, 0.015, M.orange, { seg: 12 }); for (let i = 0; i < 8; i++) { const an = i * TAU / 8; S.box(0.9 + Math.cos(an) * 0.45, 0.7, -0.55 + Math.sin(an) * 0.45, 0.07, 0.12, 0.17, M.gun, { b: 0, ry: -an }); }
      for (let i = 0; i < 6; i++) { const an = i * TAU / 6 + 0.3; S.rod([0.9 + Math.cos(an) * 0.47, 0.12, -0.55 + Math.sin(an) * 0.47], [0.9 + Math.cos(an) * 0.47, 0.64, -0.55 + Math.sin(an) * 0.47], 0.012, M.orange, { seg: 3 }); }
      S.rod([1.38, 0.08, -1.02], [1.38, 1.5, -1.02], 0.06, M.ironD); S.rod([1.38, 1.45, -1.02], [0.9, 1.45, -0.55], 0.05, M.ironD); S.rod([0.9, 1.45, -0.55], [0.9, 1.0, -0.55], 0.01, M.gun); S.box(0.9, 0.88, -0.55, 0.16, 0.14, 0.12, M.rust, { b: 0.02 }); S.cone(0.9, 0.78, -0.55, 0.04, 0.1, M.metal, { rx: Math.PI, seg: 4 });
      S.box(0.66, 0.3, 0.2, 0.22, 0.035, 0.85, M.gun, { rx: -0.42, b: 0 }); for (const s of [-1, 1]) S.box(0.66 + s * 0.12, 0.3, 0.2, 0.025, 0.07, 0.85, M.ironD, { rx: -0.42, b: 0 });
      K.door(-0.55, 0.23, 0.6, 0.4, M.orange); K.emblem(-0.55, 0.095, 0.58, 0.2);
      S.box(0.35, 0.08, 0.82, 1.7, 0.035, 0.98, M.ironD, { b: 0 });
      for (let i = 0; i < 9; i++) S.ico(0.3 + hash(i, 71) * 1.0, 0.13 + hash(i, 72) * 0.06, 0.56 + hash(i, 73) * 0.55, 0.07 + hash(i, 74) * 0.05, i & 1 ? M.ore : M.ore2, { rx: i, ry: i * 2 });
      eDrums(S, -1.2, 0.8, 5);
    },
    e_barracks(a, S, K) { // Draft Hall
      K.block(0, -0.1, 1.5, 0.42, 1.1, M.rust);
      S.prism([[-0.8, -0.62], [0.8, -0.62], [0.8, 0.4], [-0.8, 0.4]], 0.6, 0.38, M.ironD, { tx: 0.92, tz: 0.12 });
      for (let x = -0.7; x <= 0.71; x += 0.28) S.cone(x, 0.97, -0.11, 0.05, 0.26, M.metal, { seg: 4 });
      for (let x = -0.7; x <= 0.71; x += 0.35) { S.rod([x, 0.6, 0.4], [x, 0.98, -0.11], 0.016, M.rust, { seg: 4 }); S.rod([x, 0.6, -0.62], [x, 0.98, -0.11], 0.016, M.rust, { seg: 4 }); }
      K.door(0, 0.46, 0.34, 0.32, M.orange); K.windows(-0.5, 0.27, 0.46, 2, 0.17, M.orange, 0.08, 0.1); K.windows(0.5, 0.27, 0.46, 2, 0.17, M.orange, 0.08, 0.1);
      // iron cage with a heap of skulls
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.rod([-0.62 + sx * 0.14, 0.06, 0.74 + sz * 0.12], [-0.62 + sx * 0.14, 0.42, 0.74 + sz * 0.12], 0.014, M.ironD, { seg: 4 });
      S.box(-0.62, 0.42, 0.74, 0.32, 0.025, 0.28, M.ironD, { b: 0 }); S.box(-0.62, 0.06, 0.74, 0.32, 0.02, 0.28, M.gun, { b: 0 }); for (let i = 0; i < 4; i++) S.ball(-0.7 + (i % 2) * 0.14, 0.12 + (i >> 1) * 0.08, 0.7 + (i & 1) * 0.08, 0.05, EBONE, { seg: 6, rows: 4 });
      S.cone(-0.62, 0.445, 0.74, 0.04, 0.16, M.metal, { seg: 4 });
      K.stack(0.55, -0.35, 0.08, 0.6, M.ironD, 0.55); K.flag(-0.8, 0.08, 0.65, 1.15); K.emblem(0.5, 0.09, 0.8, 0.16);
      eDrums(S, -0.9, -0.92, 3);
    },
    e_factory(a, S, K) { // Siege Foundry
      K.block(0, -0.35, 2.68, 0.8, 1.75, M.ironD);
      K.teeth(0, 0.97, -0.35, 4, 0.64, 0.42, 1.55, M.iron);
      K.stack(-1.1, -1.15, 0.22, 1.9, M.rust); K.stack(-0.55, -1.2, 0.18, 1.55, M.rust);
      K.door(0, 0.54, 1.3, 0.66, M.orange);
      for (const s of [-1, 1]) { // press bays
        S.box(s * 1.08, 0.08, 0.58, 0.44, 0.82, 0.3, M.iron, { b: 0.05 }); S.box(s * 1.08, 0.9, 0.58, 0.52, 0.06, 0.38, M.rust, { b: 0 }); K.windows(s * 1.08, 0.3, 0.73, 2, 0.16, M.orange);
        for (let i = 0; i < 3; i++) S.cone(s * 1.08 - 0.15 + i * 0.15, 0.96, 0.58, 0.04, 0.2, M.metal, { seg: 4 });
      }
      // gantry crane over the bay door with a hanging engine block
      for (const s of [-1, 1]) S.rod([s * 0.8, 0.08, 1.05], [s * 0.8, 1.35, 1.05], 0.055, M.ironD, { seg: 6 });
      S.box(0, 1.32, 1.05, 1.75, 0.09, 0.14, M.rust, { b: 0 }); S.box(0.2, 1.22, 1.05, 0.22, 0.1, 0.2, M.gun); S.rod([0.2, 1.22, 1.05], [0.2, 0.9, 1.05], 0.01, M.gun); S.rod([0.12, 0.9, 1.05], [0.28, 0.9, 1.05], 0.02, M.metal); S.box(0.2, 0.74, 1.05, 0.18, 0.16, 0.16, M.ironD, { b: 0.02 });
      const D = a.part('spin', [1.08, 0.95, 0.58], { speed: 1.2 }); D.cyl(0, 0, 0, 0.15, 0.04, M.gun, { seg: 10 }); for (let i = 0; i < 4; i++) D.box(Math.cos(i * TAU / 4) * 0.17, 0.0, Math.sin(i * TAU / 8) * 0.17, 0.07, 0.04, 0.05, M.gun, { b: 0, ry: -i * TAU / 4 }); D.cyl(0, 0.04, 0, 0.045, 0.03, M.orange, { seg: 6 });
      S.box(0, 0.085, 1.0, 1.4, 0.02, 0.8, M.ironD, { b: 0 }); K.emblem(0, 0.105, 0.84, 0.3); eDrums(S, -1.3, 0.9, 4); eHeap(S, 1.2, 1.2, 0.2, 5, 11);
    },
    e_radar(a, S, K) { // Signal Bunker
      K.block(0, 0.1, 1.55, 0.45, 1.35, M.iron);
      S.box(-0.4, 0.66, -0.25, 0.55, 0.36, 0.5, M.ironD, { b: 0.05 }); K.mast(-0.4, 1.02, -0.25, 1.0);
      K.windows(-0.4, 0.28, 0.79, 3, 0.16, M.orange); K.door(0.4, 0.78, 0.28, 0.27, M.orange);
      for (const s of [-1, 1]) S.rod([0.35 + s * 0.3, 0.65, 0.05], [0.35 + s * 0.06, 1.2, 0.05], 0.04, M.gun, { seg: 6 });
      eDrums(S, 0.45, -0.6, 4); for (const x of [-0.55, -0.25]) eSkullStake(S, x, 0.9, 0.3); eHeap(S, 0.5, 0.95, 0.15, 3, 5);
      const D = a.part('spin', [0.35, 1.4, 0.05], { speed: 1.1 }); D.cyl(0, -0.2, 0, 0.05, 0.2, M.gun, { seg: 8 }); D.box(0, 0, 0, 0.07, 0.36, 0.95, M.ironD, { b: 0.015 });
      for (let i = -4; i <= 4; i++) D.box(0.045, 0.02, i * 0.1, 0.02, 0.3, 0.022, M.metal, { b: 0 });
      for (const s of [-1, 1]) { D.cone(0.0, 0.17, s * 0.5, 0.045, 0.34, M.metal, { rz: -0.25, rx: s * 0.9, seg: 4 }); D.cone(0.0, 0.17, s * 0.28, 0.03, 0.22, M.metal, { rz: -0.2, seg: 4 }); }
      D.rod([0, 0.21, 0], [0.3, 0.21, 0], 0.014, M.black, { seg: 4 }); D.ball(0.3, 0.21, 0, 0.035, M.redG, { seg: 6, rows: 4 });
    },
    e_tech(a, S, K) { // War Research Bureau
      K.block(0, 0, 2.68, 0.55, 1.65, M.iron);
      S.box(-0.7, 0.73, -0.2, 0.95, 0.5, 0.85, M.ironD, { b: 0.06 }); S.box(-0.7, 1.23, -0.2, 1.05, 0.06, 0.95, M.rust, { b: 0 });
      S.cyl(-0.7, 1.29, -0.2, 0.05, 0.78, M.gun, { seg: 8 }); for (let i = 0; i < 4; i += 2) S.cyl(-0.7, 1.4 + i * 0.16, -0.2, 0.2 - i * 0.04, 0.05, M.copper, { seg: 8 });
      S.ball(-0.7, 2.14, -0.2, 0.11, M.cyan, { seg: 8, rows: 6 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { S.rod([-0.7 + sx * 0.42, 1.29, -0.2 + sz * 0.36], [-0.7 + sx * 0.07, 2.0, -0.2 + sz * 0.06], 0.014, M.ironD, { seg: 4 }); S.cone(-0.7 + sx * 0.42, 1.29, -0.2 + sz * 0.36, 0.035, 0.18, M.metal, { seg: 4 }); }
      for (const x of [0.45, 1.0]) { S.cyl(x, 0.73, -0.3, 0.24, 0.6, M.olive, { seg: 8 }); S.cyl(x, 1.33, -0.3, 0.2, 0.02, M.green, { seg: 8 }); S.cyl(x, 1.0, -0.3, 0.26, 0.04, M.gun, { seg: 8 }); for (let i = 0; i < 4; i++) { const an = i * TAU / 4; S.rod([x + Math.cos(an) * 0.24, 0.8, -0.3 + Math.sin(an) * 0.24], [x + Math.cos(an) * 0.24, 1.36, -0.3 + Math.sin(an) * 0.24], 0.01, M.ironD, { seg: 3 }); } }
      K.pipe([0.45, 0.98, -0.05], [1.0, 0.98, -0.05], 0.05, M.copper); K.pipe([-0.2, 0.85, -0.2], [0.45, 0.85, -0.3], 0.06);
      K.door(0.15, 0.83, 0.4, 0.34, M.orange); K.windows(-0.85, 0.32, 0.83, 3, 0.18, M.orange); K.windows(0.95, 0.32, 0.83, 3, 0.18, M.orange);
      K.emblem(0.75, 0.725, 0.4, 0.2); eDrums(S, 1.55, 0.0, 3); for (const x of [-1.35, 1.35]) eSkullStake(S, x, 0.9, 0.34);
    },
    e_depot(a, S, K) { // Salvage Yard
      S.box(0, 0.0, 0, 2.9, 0.05, 2.9, M.ironD, { b: 0 }); S.box(0, 0.045, 0, 2.7, 0.02, 2.7, M.concD, { b: 0 });
      S.cyl(0, 0.065, 0.05, 1.05, 0.05, M.ironD, { seg: 24 }); S.cyl(0, 0.112, 0.05, 0.88, 0.01, M.orange, { seg: 24 }); S.cyl(0, 0.118, 0.05, 0.8, 0.012, M.ironD, { seg: 24 });
      for (let i = 0; i < 12; i++) S.box(Math.cos(i * TAU / 12) * 0.55, 0.13, 0.05 + Math.sin(i * TAU / 12) * 0.55, 0.5, 0.015, 0.04, M.gun, { ry: -i * TAU / 12, b: 0 });
      K.emblem(0, 0.13, 0.05, 0.3);
      K.block(0.95, -1.0, 0.9, 0.5, 0.62, M.rust); K.windows(0.95, 0.35, -0.69, 3, 0.2, M.orange); K.stack(1.2, -1.1, 0.09, 0.7, M.ironD, 0.72);
      S.rod([-1.1, 0.08, -0.6], [-1.1, 1.35, -0.6], 0.08, M.ironD, { seg: 8 }); S.rod([-1.1, 1.3, -0.6], [0.05, 1.5, -0.1], 0.06, M.rust); S.rod([0.05, 1.5, -0.1], [0.05, 0.88, -0.1], 0.012, M.gun); S.cyl(0.05, 0.78, -0.1, 0.13, 0.08, M.gun, { seg: 10 }); S.cyl(0.05, 0.74, -0.1, 0.1, 0.04, M.metal, { seg: 10 });
      S.box(-1.0, 0.07, 0.95, 0.7, 0.14, 0.4, M.ironD, { rz: 0.08, ry: 0.4, b: 0.03 }); S.ball(-0.95, 0.2, 0.95, 0.17, M.rust, { half: true, sy: 0.6, seg: 8, rows: 4 }); S.rod([-0.9, 0.22, 0.95], [-0.5, 0.3, 1.1], 0.03, M.gun);
      eHeap(S, -1.1, -0.2, 0.25, 6, 9); eHeap(S, 1.1, 0.5, 0.22, 5, 13); eDrums(S, 0.85, 1.05, 6);
      K.wire(-1.38, -1.3, -1.38, 1.3, 0.07, 0.16); K.wire(1.38, -0.55, 1.38, 1.3, 0.07, 0.16);
      for (const s of [-1, 1]) eBrazier(S, s * 0.6, 0.06, 1.3, 0.3); for (const x of [-0.3, 0.3]) eSkullStake(S, x, 1.38, 0.36);
    },
    e_shipyard(a, S, K) { // Iron Slipway
      S.box(0, -0.3, -1.0, 2.8, 0.6, 0.92, M.concD); for (const x of [-1.13, 1.13]) S.box(x, -0.3, 0.4, 0.5, 0.55, 2.0, M.concD);
      for (let z = -0.4; z <= 1.3; z += 0.28) for (const x of [-1.13, 1.13]) S.box(x, 0.25, z, 0.52, 0.03, 0.09, M.ironD);
      for (let z = -0.3; z <= 1.31; z += 0.28) for (const x of [-1.3, -0.96, 0.96, 1.3]) S.cone(x, 0.28, z, 0.025, 0.12, M.metal, { seg: 4 });
      K.block(-0.62, -1.05, 1.15, 0.65, 0.65, M.rust, 0.3); K.teeth(-0.62, 1.15, -1.05, 2, 0.55, 0.28, 0.6, M.ironD); K.door(-0.62, -0.72, 0.4, 0.6, M.orange);
      S.rod([0.9, 0.3, -1.0], [0.9, 1.6, -1.0], 0.085, M.ironD, { seg: 8 }); S.rod([0.9, 1.55, -1.0], [0.05, 1.45, -0.4], 0.06, M.rust); S.rod([0.05, 1.45, -0.4], [0.05, 0.6, -0.4], 0.012, M.black); S.box(0.05, 0.5, -0.4, 0.2, 0.1, 0.16, M.ironD); S.cone(0.05, 0.4, -0.4, 0.05, 0.12, M.metal, { rx: Math.PI, seg: 4 });
      K.stack(0.4, -1.2, 0.13, 0.9, M.ironD, 0.3); K.flag(1.15, 0.25, -0.4, 1.0); K.emblem(1.13, 0.28, 0.95, 0.2); K.emblem(-1.13, 0.28, 0.95, 0.2);
      for (const z of [-0.3, 0.55, 1.35]) for (const x of [-0.9, 0.9]) S.ball(x, 0.28, z, 0.045, M.redG, { seg: 6, rows: 4 });
    },
    e_turret(a, S, K) { // Hammer Nest
      S.cyl(0, 0.04, 0, 0.46, 0.06, M.concD, { seg: 10 }); S.cyl(0, 0.08, 0, 0.4, 0.12, M.ironD, { r2: 0.36, seg: 10 });
      for (let i = 0; i < 10; i++) { const an = i * TAU / 10; S.cone(Math.cos(an) * 0.4, 0.1, Math.sin(an) * 0.4, 0.028, 0.2, M.metal, { seg: 4, rz: -Math.cos(an) * 0.6, rx: Math.sin(an) * 0.6 }); }
      S.cyl(0, 0.2, 0, 0.2, 0.1, M.gun, { seg: 8 });
      const T = a.part('turret', [0, 0.3, 0]); T.box(-0.02, 0, 0, 0.26, 0.14, 0.2, M.iron, { b: 0.025 }); T.box(0.11, -0.03, 0, 0.05, 0.28, 0.42, M.ironD, { b: 0 }); T.box(0.14, 0.12, 0, 0.012, 0.04, 0.34, M.orange, { b: 0 });
      for (const s of [-1, 1]) { T.cone(0.1, 0.24, s * 0.18, 0.02, 0.1, M.metal, { seg: 4 }); T.box(-0.04, 0.02, s * 0.15, 0.12, 0.1, 0.07, M.olive, { b: 0 }); }
      gun(T, 0.14, 0.09, 0, 0.38, 0.036); T.cyl(0.0, 0.1, 0, 0.05, 0.05, M.black, { seg: 6 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) eSkullStake(S, sx * 0.4, sz * 0.4, 0.22);
      a.muzzle = [0.55, 0.39];
    },
    e_aa(a, S, K) { // Shredder Battery
      S.cyl(0, 0.04, 0, 0.5, 0.05, M.concD, { seg: 10 }); S.box(0, 0.06, 0, 0.84, 0.17, 0.84, M.ironD, { b: 0.06 });
      for (const x of [-0.36, 0.36]) for (const z of [-0.36, 0.36]) S.cone(x, 0.23, z, 0.045, 0.2, M.metal, { seg: 4 });
      S.cyl(0, 0.23, 0, 0.26, 0.24, M.rust, { seg: 10 });
      const T = a.part('turret', [0, 0.47, 0]); T.box(-0.08, 0, 0, 0.36, 0.28, 0.42, M.iron, { b: 0.05 }); T.box(-0.18, 0.27, 0, 0.1, 0.03, 0.43, M.ironD, { b: 0 });
      for (const s of [-0.13, 0, 0.13]) { const y = s ? 0.1 : 0.19; T.rod([0.05, y, s], [0.45, y + 0.25, s], 0.03, M.gun, { seg: 6 }); T.rod([0.4, y + 0.219, s], [0.5, y + 0.281, s], 0.045, M.ironD, { seg: 6 }); T.cone(0.5, y + 0.28, s, 0.025, 0.07, M.metal, { rz: -1.2, seg: 4 }); }
      for (const s of [-1, 1]) T.cyl(-0.14, 0.08, s * 0.27, 0.085, 0.13, M.ironD, { axis: 'z', seg: 8 });
      T.ball(0.1, 0.2, 0, 0.04, M.redG, { seg: 6, rows: 4 }); T.box(0.06, 0.28, 0, 0.012, 0.04, 0.3, M.orange, { b: 0 });
      a.muzzle = [0.48, 0.88];
    },
    e_tesla(a, S, K) { // Arc Pylon
      S.box(0, 0.06, 0, 0.78, 0.18, 0.78, M.ironD, { b: 0.07 }); S.cyl(0, 0.24, 0, 0.27, 0.18, M.rust, { seg: 10 }); S.cyl(0, 0.34, 0, 0.29, 0.03, M.gun, { seg: 10 });
      for (const x of [-0.3, 0.3]) for (const z of [-0.3, 0.3]) S.cone(x, 0.24, z, 0.04, 0.2, M.metal, { seg: 4 });
      for (const s of [-1, 1]) { S.box(s * 0.375, 0.16, 0, 0.012, 0.07, 0.3, M.orange, { b: 0 }); }
      S.cyl(0, 0.42, 0, 0.08, 1.0, M.concL, { seg: 8 });
      for (let i = 0; i < 6; i++) S.cyl(0, 0.55 + i * 0.14, 0, 0.25 - i * 0.023, 0.05, M.copper, { seg: 10 });
      S.ball(0, 1.6, 0, 0.19, M.metal, { seg: 12, rows: 8 }); S.cyl(0, 1.58, 0, 0.215, 0.03, M.ironD, { seg: 12 });
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4 + 0.78, c = Math.cos(an), s = Math.sin(an); S.rod([c * 0.32, 0.2, s * 0.32], [c * 0.2, 1.15, s * 0.2], 0.026, M.gun, { seg: 5 }); S.cone(c * 0.2, 1.15, s * 0.2, 0.04, 0.2, M.metal, { seg: 4 }); S.ball(c * 0.2, 1.37, s * 0.2, 0.03, M.cyan, { seg: 6, rows: 4 }); }
      a.muzzle = [0, 1.6];
    },
    e_bunker(a, S, K) { // Trench Bunker
      S.prism([[-0.9, -0.65], [-0.6, -0.88], [0.6, -0.88], [0.9, -0.65], [0.9, 0.65], [0.6, 0.85], [-0.6, 0.85], [-0.9, 0.65]], 0.06, 0.45, M.concD, { tx: 0.78 });
      S.prism([[-0.62, -0.57], [0.62, -0.57], [0.62, 0.57], [-0.62, 0.57]], 0.5, 0.14, M.ironD, { tx: 0.82 });
      for (const x of [-0.42, 0, 0.42]) { S.box(x, 0.25, 0.7, 0.27, 0.11, 0.1, M.black); S.box(x, 0.265, 0.745, 0.2, 0.05, 0.02, M.orange, { b: 0 }); S.box(x, 0.355, 0.73, 0.33, 0.045, 0.14, M.ironD); S.cone(x, 0.4, 0.75, 0.025, 0.1, M.metal, { seg: 4 }); }
      for (const z of [-0.3, 0.25]) for (const s of [-1, 1]) { S.box(s * 0.775, 0.25, z, 0.1, 0.1, 0.26, M.black); S.box(s * 0.82, 0.265, z, 0.02, 0.05, 0.18, M.orange, { b: 0 }); }
      for (let i = 0; i < 10; i++) { const an = i * TAU / 10; S.cone(Math.cos(an) * 0.5, 0.64, Math.sin(an) * 0.5, 0.025, 0.14, M.metal, { seg: 4 }); }
      S.box(0, 0.64, 0, 0.42, 0.05, 0.42, M.ironD); hatch(S, 0, 0.69, 0, 0.15); K.plaque(0, 0.34, 0.78, 0.09);
      K.wire(-0.95, -0.95, 0.95, -0.95, 0.06, 0.15); K.wire(-0.95, -0.95, -0.95, 0.6, 0.06, 0.15); K.wire(0.95, -0.95, 0.95, 0.6, 0.06, 0.15);
      eHedge(S, -0.5, 1.0, 0.07); eHedge(S, 0.5, 1.0, 0.07); K.flag(-0.4, 0.62, -0.3, 0.7);
    },
    e_reactor(a, S, K) { // Hellcore Reactor
      K.block(0, 0.1, 2.5, 0.25, 2.3, M.iron);
      for (const x of [-0.75, 0.75]) {
        S.cyl(x, 0.45, -0.55, 0.62, 0.6, M.ironD, { r2: 0.45, seg: 10 }); S.cyl(x, 1.05, -0.55, 0.45, 0.58, M.ironD, { r2: 0.52, seg: 10 });
        for (const y of [0.65, 1.3]) S.cyl(x, y, -0.55, 0.56 - (y - 0.6) * 0.1, 0.04, M.rust, { seg: 10 });
        for (let i = 0; i < 5; i++) { const an = i * TAU / 5; S.rod([x + Math.cos(an) * 0.6, 0.55, -0.55 + Math.sin(an) * 0.6], [x + Math.cos(an) * 0.47, 1.05, -0.55 + Math.sin(an) * 0.47], 0.014, M.orange, { seg: 3 }); S.rod([x + Math.cos(an) * 0.47, 1.05, -0.55 + Math.sin(an) * 0.47], [x + Math.cos(an) * 0.5, 1.6, -0.55 + Math.sin(an) * 0.5], 0.014, M.orange, { seg: 3 }); }
        S.cyl(x, 1.63, -0.55, 0.55, 0.06, M.gun, { seg: 10 }); S.cyl(x, 1.69, -0.55, 0.36, 0.015, M.orange, { seg: 10 });
        for (let i = 0; i < 6; i++) { const an = i * TAU / 6; S.cone(x + Math.cos(an) * 0.54, 1.67, -0.55 + Math.sin(an) * 0.54, 0.03, 0.18, M.metal, { seg: 4 }); }
      }
      S.box(0, 0.45, 0.45, 1.3, 0.5, 0.9, M.ironD, { b: 0.08 }); S.ball(0, 0.95, 0.45, 0.45, M.rust, { half: true, sy: 0.9, seg: 14, rows: 6 });
      for (let i = 0; i < 6; i++) { const th = i * Math.PI / 3; S.rod([Math.cos(th) * 0.45, 0.95, 0.45 + Math.sin(th) * 0.45], [0, 1.35, 0.45], 0.014, M.ironD, { seg: 4 }); }
      S.ball(0, 1.1, 0.84, 0.11, M.green, { sz: 0.35, seg: 8, rows: 6 }); K.windows(0, 0.55, 0.91, 4, 0.26, M.green, 0.16, 0.1);
      K.pipe([-0.6, 0.65, 0.45], [-0.95, 0.5, -0.05], 0.08, M.copper); K.pipe([0.6, 0.65, 0.45], [0.95, 0.5, -0.05], 0.08, M.copper);
      eDrums(S, -1.2, 0.8, 3); eDrums(S, 0.85, 0.8, 3); K.emblem(0, 0.09, 1.2, 0.17);
    },
    e_vats(a, S, K) { // Replication Vats
      K.block(0, 0, 1.6, 0.28, 2.6, M.ironD);
      for (const z of [-0.65, 0.62]) {
        S.cyl(0, 0.4, z, 0.5, 0.7, M.green, { seg: 16 }); S.cyl(0, 0.4, z, 0.6, 0.1, M.ironD, { seg: 16 }); S.cyl(0, 1.06, z, 0.58, 0.06, M.gun, { seg: 16 });
        for (let i = 0; i < 8; i++) { const an = i * TAU / 8; S.rod([Math.cos(an) * 0.55, 0.5, z + Math.sin(an) * 0.55], [Math.cos(an) * 0.55, 1.1, z + Math.sin(an) * 0.55], 0.02, M.ironD, { seg: 4 }); S.cone(Math.cos(an) * 0.55, 1.1, z + Math.sin(an) * 0.55, 0.03, 0.12, M.metal, { seg: 4 }); }
        for (let i = 0; i < 3; i++) S.ico(-0.18 + i * 0.18, 1.12, z + (i - 1) * 0.1, 0.1, ECOAL, { sy: 0.45, rx: i });
      }
      K.pipe([0.68, 0.45, -1.0], [0.68, 1.2, -0.65], 0.08); K.pipe([0.68, 1.2, -0.65], [0.68, 1.2, 0.6], 0.08); K.pipe([0.68, 1.2, 0.6], [0.3, 0.95, 0.6], 0.07, M.copper);
      K.windows(0, 0.15, 1.31, 4, 0.28, M.green); K.flag(-0.7, 0.36, -1.15, 0.9); for (const x of [-0.5, 0.5]) eSkullStake(S, x, 1.42, 0.3);
    },
    e_super_shield(a, S, K) { // Ironhide Projector
      K.block(0, 0, 2.6, 0.32, 2.5, M.iron);
      for (const [x, z] of [[-1.0, -0.95], [1.0, -0.95], [-1.0, 0.95], [1.0, 0.95]]) {
        S.box(x, 0.4, z, 0.4, 0.45, 0.4, M.rust, { b: 0.07 }); S.cone(x, 0.85, z, 0.16, 0.75, M.ironD, { seg: 6 }); S.ball(x, 1.55, z, 0.07, M.orange, { seg: 5, rows: 3 }); S.cyl(x, 1.0, z, 0.17, 0.04, M.gun, { seg: 5 });
        S.rod([x, 1.3, z], [x * 0.35, 1.0, z * 0.35], 0.009, M.gun, { seg: 3 });
      }
      S.cyl(0, 0.4, 0, 0.8, 0.3, M.ironD, { seg: 24 });
      const dm = mat('#5a3a1e', 0.4, 0.85, 0.1, 0, 4);
      S.ball(0, 0.7, 0, 0.7, dm, { half: true, sy: 1.15, seg: 16, rows: 8 });
      for (let i = 0; i < 6; i++) { const th = i * Math.PI / 3; let p = [Math.cos(th) * 0.72, 0.7, Math.sin(th) * 0.72]; for (let j = 1; j <= 2; j++) { const ph = j * Math.PI / 4, q = [Math.cos(th) * 0.72 * Math.cos(ph), 0.7 + 0.82 * Math.sin(ph), Math.sin(th) * 0.72 * Math.cos(ph)]; S.rod(p, q, 0.022, M.gun, { seg: 4 }); p = q; } }
      S.cyl(0, 1.12, 0, 0.62, 0.04, M.gun, { seg: 14, r2: 0.62 }); S.ball(0, 1.55, 0, 0.12, M.orange, { seg: 7, rows: 5 });
      K.door(0, 1.26, 0.45, 0.2, M.orange); K.emblem(0, 0.52, 1.0, 0.2);
    },
    e_super_comet(a, S, K) { // Skyfall Silo
      K.block(0, 0, 2.6, 0.38, 2.5, M.iron);
      S.cyl(0, 0.575, 0, 0.95, 0.07, M.ironD, { seg: 24 }); S.cyl(0, 0.645, 0, 0.74, 0.012, M.black, { seg: 24 }); S.cyl(0, 0.6, 0, 0.82, 0.05, M.gun, { seg: 24 });
      for (let i = 0; i < 16; i++) { const an = i * TAU / 16; S.cone(Math.cos(an) * 0.93, 0.64, Math.sin(an) * 0.93, 0.03, 0.14, M.metal, { seg: 4 }); }
      for (const s of [-1, 1]) { S.box(s * 1.0, 0.5, -0.35, 0.09, 0.85, 1.0, M.rust, { rz: s * 0.55 }); S.box(s * 1.22, 1.22, -0.35, 0.1, 0.09, 1.02, M.ironD, { rz: s * 0.55 }); S.rod([s * 0.75, 0.55, 0.45], [s * 0.3, 1.25, 0.1], 0.04, M.ironD, { seg: 5 }); }
      const bm = mat('#2c2d30', 0.55, 0.6, 0, 0, 4);
      S.cyl(0, 0.6, 0, 0.27, 1.0, bm, { seg: 14 }); S.cyl(0, 1.12, 0, 0.275, 0.1, M.rust, { seg: 14 }); S.cyl(0, 1.36, 0, 0.274, 0.04, M.redG, { seg: 14 }); S.cyl(0, 1.6, 0, 0.27, 0.5, M.red, { r2: 0.01, seg: 14 });
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4 + 0.78; S.box(Math.cos(an) * 0.34, 0.6, Math.sin(an) * 0.34, 0.2, 0.36, 0.025, M.ironD, { ry: -an }); }
      K.plaque(0, 0.92, 0.26, 0.09);
      S.box(0.95, 0.46, 0.9, 0.45, 0.3, 0.4, M.rust, { b: 0.05 }); K.windows(0.95, 0.58, 1.11, 2, 0.17, M.orange); eDrums(S, -1.2, 0.85, 4);
      for (const x of [-1.2, 1.2]) for (const z of [-1.1]) { S.rod([x - 0.08, 0.08, z], [x - 0.04, 1.5, z], 0.025, M.ironD, { seg: 4 }); S.rod([x + 0.08, 0.08, z], [x + 0.04, 1.5, z], 0.025, M.ironD, { seg: 4 }); for (let k = 1; k < 6; k++) S.rod([x - 0.08 + k * 0.01, 0.08 + k * 0.24, z], [x + 0.08 - k * 0.01, 0.2 + k * 0.24, z], 0.008, M.gun, { seg: 3 }); }
    },
  });

  function wallModel(a, S, iron) {
    if (iron) { const K0 = kit(S); // tall riveted slab pillar: battered footing, plated shaft, glowing slit, skull plate and a spike crown
      S.box(0, 0, 0, 0.66, 0.14, 0.66, M.concD, { b: 0.02 }); S.box(0, 0.12, 0, 0.58, 0.56, 0.58, M.ironD, { b: 0.03 }); S.box(0, 0.4, 0, 0.62, 0.05, 0.62, M.rust, { b: 0 });
      S.box(0, 0.66, 0, 0.68, 0.09, 0.68, M.iron, { b: 0.015 }); S.box(0, 0.75, 0, 0.3, 0.1, 0.3, M.ironD);
      for (const x of [-1, 1]) for (const z of [-1, 1]) { S.cone(x * 0.27, 0.75, z * 0.27, 0.055, 0.26, M.metal, { seg: 4 }); S.box(x * 0.3, 0.12, z * 0.3, 0.07, 0.54, 0.07, M.iron, { b: 0 }); }
      S.cone(0, 0.85, 0, 0.07, 0.3, M.metal, { seg: 5 }); S.ball(0, 0.9, 0, 0.045, M.orange, { seg: 6, rows: 4 });
      for (const s of [-1, 1]) { rivets(S, -0.22, 0.22, 0.58, s * 0.295, 0.11); S.box(0, 0.2, s * 0.296, 0.06, 0.2, 0.012, M.orange, { b: 0 }); S.box(0, 0.2, s * 0.3, 0.16, 0.24, 0.01, M.black, { b: 0 }); S.box(s * 0.296, 0.2, 0, 0.012, 0.2, 0.06, M.orange, { b: 0 }); }
      K0.plaque(0, 0.43, 0.3, 0.07); S.box(0.0, 0.8, 0, 0.18, 0.02, 0.3, M.team, { b: 0 });
      return;
    }
    vbWallPost(S);
  }
  function wallArm(a, S, iron) {
    if (iron) { // plated curtain segment: sloped slab with riveted seams, a spike row and razor wire strand
      S.box(0.34, 0, 0, 0.34, 0.5, 0.36, M.ironD, { b: 0 }); S.box(0.34, 0.5, 0, 0.36, 0.06, 0.44, M.iron, { b: 0 });
      for (let i = 0; i < 4; i++) S.cone(0.2 + i * 0.09, 0.56, 0, 0.032, 0.17, M.metal, { seg: 4 });
      for (const s of [-1, 1]) { S.box(0.34, 0.3, s * 0.185, 0.34, 0.04, 0.012, M.rust, { b: 0 }); S.box(0.34, 0.12, s * 0.185, 0.34, 0.025, 0.012, M.black, { b: 0 }); for (const x of [0.22, 0.34, 0.46]) S.box(x, 0.05, s * 0.185, 0.02, 0.42, 0.012, M.black, { b: 0 }); S.rod([0.2, 0.62, s * 0.2], [0.48, 0.6, s * 0.2], 0.007, M.metal, { seg: 3 }); }
      S.box(0.34, 0.2, 0.185, 0.07, 0.025, 0.01, M.orange, { b: 0 });
      return;
    }
    vbWallArm(S);
  }

  // ---------------------------------------------------------------- scenery, props, debris
  // ---------------------------------------------------------------- foliage and rock builders
  // textured branch cards (needles.png); tiers of them make conifers, shells make broadleaf crowns
  function leafCard(G, base, dir, len, wid, nrm, tint) {
    const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-6) side.set(0, 0, 1);
    side.normalize().multiplyScalar(wid / 2);
    const tip = base.clone().addScaledVector(dir, len);
    const P = [base.clone().sub(side), tip.clone().sub(side), tip.clone().add(side), base.clone().add(side)];
    const UV = [[0.06, 0.37], [0.92, 0.37], [0.92, 0.71], [0.06, 0.71]];
    for (const i of [0, 1, 2, 0, 2, 3]) { G.pos.push(P[i].x, P[i].y, P[i].z); G.nor.push(nrm.x, nrm.y, nrm.z); G.col.push(tint.r, tint.g, tint.b); G.uv.push(UV[i][0], UV[i][1]); }
  }
  function conifer(a, height, radius, tiers, seed) {
    const G = a.leaves(), tint = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1), y = 0.2 + f * (height - 0.3), r = radius * (1 - f * 0.82), n = 7 - ((f * 2.5) | 0);
      for (let i = 0; i < n; i++) {
        const an = (i + hash(t, i, seed) * 0.7) / n * TAU + t * 1.9;
        const dir = new THREE.Vector3(Math.cos(an), -0.28 - hash(i, t, seed + 1) * 0.2 + f * 0.3, Math.sin(an)).normalize();
        tint.setScalar(0.5 + f * 0.45 + hash(i, t, seed + 2) * 0.25);
        const nrm = new THREE.Vector3(Math.cos(an) * 0.7, 0.75, Math.sin(an) * 0.7).normalize();
        leafCard(G, new THREE.Vector3(0, y, 0), dir, r * (1.05 + hash(t, i, seed + 3) * 0.35), r * 0.85, nrm, tint);
      }
    }
    for (let i = 0; i < 3; i++) leafCard(G, new THREE.Vector3(0, height - 0.22, 0), new THREE.Vector3(Math.cos(i * 2.1) * 0.25, 1, Math.sin(i * 2.1) * 0.25).normalize(), 0.3, 0.2, up, tint.setScalar(1));
  }
  function crown(a, cy, radius, n, seed, warm) {
    const G = a.leaves(), tint = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const u = hash(i, seed, 1) * 2 - 1, an = hash(i, seed, 2) * TAU, s = Math.sqrt(1 - u * u), r = radius * (0.35 + hash(i, seed, 3) * 0.6);
      const out = new THREE.Vector3(Math.cos(an) * s, u * 0.75, Math.sin(an) * s);
      const p = out.clone().multiplyScalar(r); p.y += cy;
      const dir = new THREE.Vector3(hash(i, seed, 4) - 0.5, hash(i, seed, 5) - 0.6, hash(i, seed, 6) - 0.5).add(out).normalize();
      const k = 0.55 + (u + 1) * 0.3 + hash(i, seed, 7) * 0.2;
      tint.setRGB(k * (warm ? 1.5 : 1.1), k, k * 0.8);
      leafCard(G, p, dir, radius * 0.85, radius * 0.62, new THREE.Vector3(out.x, out.y + 0.7, out.z).normalize(), tint);
    }
  }
  // lumpy displaced rock
  function rock(S, x, y, z, r, sy, seed, m) {
    const g = new THREE.IcosahedronGeometry(r, r >= 0.3 ? 2 : r >= 0.12 ? 1 : 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      const nx = _v.x / r, ny = _v.y / r, nz = _v.z / r;
      const k = 0.62 + noise(nx * 2.1 + seed, ny * 2.1 + nz * 1.7) * 0.55 + noise(nz * 4.3 + seed * 3, nx * 4.3 - ny * 3) * 0.3;
      p.setXYZ(i, _v.x * k, _v.y * k * (sy || 1), _v.z * k);
    }
    g.computeVertexNormals();
    S.G.add(g, xf(x, y, z, 0, seed, 0), m || M.rock);
    g.dispose();
  }
  const trunk = (S, h, r) => { S.cyl(0, 0, 0, r, h * 0.55, M.bark, { r2: r * 0.65, seg: 7 }); S.cyl(0, h * 0.55, 0, r * 0.65, h * 0.4, M.bark, { r2: 0.01, seg: 6 }); };
  const PROP = {
    pine(a, S) { trunk(S, 1.7, 0.07); conifer(a, 1.75, 0.55, 8, 3); },
    pine2(a, S) { trunk(S, 1.35, 0.06); conifer(a, 1.4, 0.48, 7, 11); },
    oak(a, S) { S.cyl(0, 0, 0, 0.085, 0.65, M.bark, { r2: 0.05, seg: 7 }); for (const [x, y, z] of [[0.24, 0.95, 0.05], [-0.22, 0.9, -0.12], [0.02, 1.0, 0.2]]) S.rod([0, 0.45, 0], [x, y, z], 0.03, M.bark, { r2: 0.008, seg: 5 }); crown(a, 1.0, 0.46, 46, 5, false); },
    dead(a, S) { const m = mat('#2e2620', 0.95, 0, 0, 0, 6); S.cyl(0, 0, 0, 0.075, 0.95, m, { r2: 0.028, seg: 7 }); for (const [x, y, z, x2, y2, z2] of [[0, 0.45, 0, 0.32, 0.8, 0.05], [0, 0.62, 0, -0.28, 0.98, -0.1], [0, 0.8, 0, 0.08, 1.2, 0.22], [0.2, 0.67, 0.03, 0.4, 0.66, -0.16], [-0.17, 0.83, -0.06, -0.22, 1.14, 0.08], [0, 0.9, 0, -0.04, 1.3, -0.05]]) S.rod([x, y, z], [x2, y2, z2], 0.022, m, { r2: 0.004, seg: 4 }); },
    boulder(a, S) { rock(S, 0, 0.16, 0, 0.42, 0.78, 3); rock(S, 0.28, 0.07, 0.22, 0.2, 0.75, 8, M.rockD); rock(S, -0.3, 0.05, -0.14, 0.17, 0.7, 5, M.rockD); },
    crag(a, S) { rock(S, 0, 0.32, 0, 0.5, 1.15, 1, M.rockD); rock(S, 0.22, 0.14, 0.2, 0.32, 0.9, 6); rock(S, -0.24, 0.18, 0.14, 0.28, 1.1, 9); rock(S, 0.02, 0.72, -0.03, 0.24, 1.1, 4); },
    pebble(a, S) { rock(S, 0, 0.025, 0, 0.09, 0.6, 2); rock(S, 0.14, 0.012, 0.06, 0.05, 0.6, 7, M.rockD); rock(S, -0.09, 0.01, -0.09, 0.04, 0.6, 12, M.rockD); },
    tuft(a, S) { for (let i = 0; i < 16; i++) { const an = i * 2.4, r = 0.02 + (i % 5) * 0.028, x = Math.cos(an) * r, z = Math.sin(an) * r; S.cyl(x, 0, z, 0.007, 0.08 + (i % 4) * 0.03, i & 1 ? M.grass1 : M.grass2, { r2: 0.001, seg: 3, rz: -x * 5, rx: z * 5, anim: [5, 0, 0] }); } },
    bush(a, S) { crown(a, 0.13, 0.2, 14, 17, false); },
    ruin(a, S) {
      const br = M.brick, c = M.concD;
      for (let i = 0; i < 6; i++) S.box(-0.4 + i * 0.16, 0, -0.34, 0.16, 0.14 + hash(i, 91) * 0.5 * (i < 3 ? 1 : 0.5), 0.09, br, { b: 0 });
      for (let i = 0; i < 4; i++) S.box(-0.44, 0, -0.22 + i * 0.15, 0.09, 0.1 + hash(i, 92) * 0.35, 0.15, br, { b: 0 });
      S.box(-0.2, 0.3, -0.34, 0.12, 0.14, 0.1, M.black, { b: 0 });
      for (let i = 0; i < 26; i++) S.box((hash(i, 93) - 0.4) * 0.8, 0, (hash(i, 94) - 0.4) * 0.7, 0.03 + hash(i, 95) * 0.1, 0.02 + hash(i, 96) * 0.05, 0.03 + hash(i, 97) * 0.08, i % 3 ? c : br, { ry: i, rz: hash(i, 98) - 0.5 });
      S.rod([-0.36, 0.34, -0.3], [0.18, 0.04, 0.12], 0.022, M.bark); S.rod([0.1, 0.02, -0.1], [0.14, 0.3, -0.05], 0.006, M.rust, { seg: 4 });
    },
    hulk(a, S) { // burnt-out vehicle left from an earlier battle
      const m = mat('#332b26', 0.82, 0.4, 0, 0, 0), r = mat('#4a2a18', 0.9, 0.35, 0, 0, 4);
      S.prism(hullShape(0.9, 0.46), 0.04, 0.16, m, { tx: 0.92 }); S.box(-0.05, 0.19, 0.02, 0.38, 0.13, 0.32, r, { ry: 0.5, rz: 0.08 });
      S.rod([0.08, 0.27, 0.08], [0.5, 0.1, 0.3], 0.026, m); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) S.cyl(-0.3 + i * 0.2, 0.09, s * 0.27, 0.09, 0.07, M.black, { axis: 'z', seg: 9 });
    },
    stakes(a, S) { for (let i = 0; i < 3; i++) { const x = -0.3 + i * 0.3; S.rod([x - 0.09, 0, -0.08], [x + 0.09, 0.2, 0.08], 0.016, M.rust, { seg: 4 }); S.rod([x + 0.09, 0, -0.08], [x - 0.09, 0.2, 0.08], 0.016, M.rust, { seg: 4 }); } S.rod([-0.42, 0.13, 0], [0.42, 0.12, 0], 0.004, M.gun, { seg: 3 }); },
    stump(a, S) { S.cyl(0, 0, 0, 0.11, 0.13, M.bark, { r2: 0.09, seg: 8 }); S.cyl(0, 0.13, 0, 0.085, 0.008, M.wood, { seg: 8 }); S.rod([0.1, 0.05, 0.08], [0.42, 0.05, 0.2], 0.05, M.bark); },
    junk(a, S) { for (let i = 0; i < 7; i++) S.box((hash(i, 4) - 0.5) * 0.5, 0, (hash(i, 5) - 0.5) * 0.4, 0.05 + hash(i, 6) * 0.09, 0.03 + hash(i, 7) * 0.05, 0.05 + hash(i, 8) * 0.07, i < 4 ? M.concD : M.rust, { ry: i }); S.rod([-0.18, 0.02, 0.05], [0.02, 0.22, 0.09], 0.01, M.rust); },
    drum(a, S) { S.cyl(0, 0.09, 0, 0.09, 0.24, M.rust, { axis: 'x', seg: 10 }); S.torus(0.05, 0.09, 0, 0.092, 0.01, M.gun, { ry: Math.PI / 2, n: 12 }); },
    flotsam(a, S) { S.box(0, -0.2, 0, 0.3, 0.03, 0.06, M.wood, { ry: 0.5 }); S.box(0.1, -0.2, 0.12, 0.18, 0.025, 0.05, M.wood, { ry: -0.4 }); },
    bridge(a, S) { S.box(0, -0.09, 0, 1.0, 0.11, 1.02, M.concD, { b: 0 }); for (let x = -0.4; x <= 0.41; x += 0.2) S.box(x, 0.018, 0, 0.12, 0.008, 0.96, M.ironD, { b: 0 }); for (const s of [-1, 1]) S.box(s * 0.35, -0.55, 0, 0.14, 0.48, 0.14, M.concD); },
    rail(a, S) { S.box(0, 0.02, 0, 1.0, 0.04, 0.07, M.ironD); S.box(0, 0.2, 0, 1.0, 0.035, 0.035, M.iron); for (const x of [-0.42, 0, 0.42]) S.box(x, 0.02, 0, 0.045, 0.2, 0.045, M.iron); },
    ore0(a, S) { crystals(S, 4, 0.8, false); }, ore1(a, S) { crystals(S, 7, 1, false); }, ore2(a, S) { crystals(S, 11, 1.2, false); },
    gem0(a, S) { crystals(S, 3, 0.8, true); }, gem1(a, S) { crystals(S, 5, 1, true); }, gem2(a, S) { crystals(S, 8, 1.2, true); },
    crate(a, S) { S.box(0, 0, 0, 0.45, 0.32, 0.4, M.olive, { b: 0.04 }); for (const x of [-0.15, 0.15]) S.box(x, 0.001, 0, 0.055, 0.33, 0.42, M.ironD); S.box(0, 0.32, 0, 0.16, 0.015, 0.16, M.white, { ry: Math.PI / 4, b: 0 }); S.ball(0.17, 0.37, 0.14, 0.035, M.orange); },
    chunk(a, S) { S.ico(0, 0, 0, 1, mat('#2e2a26', 0.8, 0.5), { sy: 0.55, sz: 0.7 }); },
    gib(a, S) { S.box(0, -0.5, 0, 1.6, 1, 1.1, M.team, { b: 0.2 }); },
    rubble(a, S) {
      for (let i = 0; i < 46; i++) S.box((hash(i, 1) - 0.5) * 0.82, hash(i, 3) * 0.05, (hash(i, 2) - 0.5) * 0.82, 0.05 + hash(i, 4) * 0.13, 0.025 + hash(i, 5) * 0.07, 0.05 + hash(i, 6) * 0.11, [M.concD, M.conc, M.ironD, M.rust, M.black][i % 5], { ry: hash(i, 7) * 3, rx: (hash(i, 8) - 0.5) * 0.8, rz: (hash(i, 9) - 0.5) * 0.8 });
      for (let i = 0; i < 9; i++) { const x = (hash(i, 11) - 0.5) * 0.7, z = (hash(i, 12) - 0.5) * 0.7; S.rod([x, 0.02, z], [x + (hash(i, 13) - 0.5) * 0.25, 0.1 + hash(i, 14) * 0.18, z + (hash(i, 15) - 0.5) * 0.2], 0.008, M.rust, { seg: 4 }); }
      for (const [x, z, r] of [[-0.34, -0.28, 0.1], [0.3, -0.34, -0.2]]) { S.box(x, 0, z, 0.18, 0.2, 0.05, M.concD, { ry: r }); S.box(x, 0.14, z, 0.19, 0.035, 0.055, M.team, { ry: r, b: 0 }); }
    },
    warhead(a, S) { S.cyl(0, 0, 0, 0.3, 1.3, M.white, { axis: 'x', seg: 18 }); S.cyl(0.9, 0, 0, 0.3, 0.55, M.red, { axis: 'x', r2: 0.01, seg: 18 }); S.cyl(0.15, 0, 0, 0.31, 0.14, M.yellow, { axis: 'x', seg: 18 }); for (let i = 0; i < 4; i++) S.box(-0.6, -0.025 + Math.sin(i * TAU / 4) * 0.34, Math.cos(i * TAU / 4) * 0.34, 0.4, i & 1 ? 0.32 : 0.05, i & 1 ? 0.05 : 0.32, M.ironD); S.cyl(-0.7, 0, 0, 0.18, 0.1, M.orange, { axis: 'x' }); },
    chute(a, S) { S.ball(0, 0.62, 0, 0.42, mat('#5d6044', 0.9, 0), { half: true, sy: 0.75 }); S.torus(0, 0.63, 0, 0.41, 0.015, M.team, { rx: Math.PI / 2 }); for (let i = 0; i < 6; i++) S.rod([Math.cos(i) * 0.4, 0.62, Math.sin(i) * 0.4], [0, 0.05, 0], 0.005, M.tan, { seg: 3 }); },
    scaffold(a, S) { for (const x of [-0.5, -0.17, 0.17, 0.5]) for (const z of [-0.5, 0.5]) S.rod([x, 0, z], [x, 1, z], 0.012, M.yellow, { seg: 4 }); for (const y of [0.33, 0.66, 1]) for (const s of [-1, 1]) { S.rod([-0.5, y, s * 0.5], [0.5, y, s * 0.5], 0.009, M.yellow, { seg: 4 }); S.rod([s * 0.5, y, -0.5], [s * 0.5, y, 0.5], 0.009, M.yellow, { seg: 4 }); } },
  };
  function crystals(S, n, k, gem) {
    for (let i = 0; i < n; i++) {
      const x = (hash(i, n, 21) - 0.5) * 0.76, z = (hash(i, n, 22) - 0.5) * 0.7, r = (0.055 + hash(i, n, 23) * 0.06) * k;
      const m = gem ? (i % 3 ? M.gem : M.gem2) : (i % 3 ? M.ore : M.ore2);
      if (gem && i % 2) S.ico(x, r * 0.2, z, r * 0.8, M.rockD, { sy: 0.6, rx: i }); else if (gem) S.cyl(x, 0, z, r * 0.55, r * 1.9, m, { r2: 0.008, seg: 5, rz: (hash(i, n, 24) - 0.5) * 0.7, rx: (hash(i, n, 25) - 0.5) * 0.7 });
      else S.ico(x, r * 0.35, z, r * 0.95, m, { rx: i * 1.7, ry: i * 2.3, sy: 0.7 });
    }
  }

  function dress(S, K, d, id) {
    const w = d.size[0], h = d.size[1];
    if (w < 2 || h < 2) return;
    if (FAC === 'e') { emberDress(S, K, w, h); return; }
    let seed = 0; for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) | 0;
    const R = (i) => hash(i, seed & 1023, 5);
    const x0 = w / 2 - 0.14, z0 = h / 2 - 0.1;
    for (let i = 0; i < 6; i++) for (let row = 0; row < 2; row++) if (!(row && i === 5)) S.ball(-x0 + 0.05 + i * 0.11 + row * 0.055, 0.11 + row * 0.055, z0, 0.065, M.tan, { sy: 0.55, sx: 0.95, sz: 0.7, seg: 7, rows: 4 });
    K.crates(x0 - 0.45, z0 - 0.2, 4, seed & 255); K.barrels(x0 - 0.28, -z0 + 0.04, 4);
    for (const sx of [-1, 1]) { const x = sx * x0, z = -z0 + 0.05; S.rod([x, 0.07, z], [x, 0.85, z], 0.014, M.gun); S.box(x - sx * 0.04, 0.82, z + 0.02, 0.1, 0.07, 0.06, M.gun); S.box(x - sx * 0.04, 0.835, z + 0.053, 0.075, 0.042, 0.008, M.warm, { b: 0 }); }
    for (let i = 0; i < 5; i++) { const x = -x0 + R(i) * w * 0.8; S.rod([x, 0.1, h * 0.36], [x + (R(i + 9) - 0.5) * 0.5, 0.095, z0], 0.012, M.rubber, { seg: 4 }); }
    for (let i = 0; i < 18; i++) S.box((R(i + 20) - 0.5) * (w - 0.2), 0.08, (R(i + 40) < 0.5 ? -1 : 1) * (z0 - R(i + 60) * 0.1), 0.02 + R(i + 80) * 0.05, 0.015 + R(i + 90) * 0.03, 0.02 + R(i + 100) * 0.05, i & 1 ? M.concD : M.rust, { ry: i });
  }

  // Iron Dominion yard dressing: scrap heaps, hedgehog barricades, skull stakes and braziers instead of sandbags
  function emberDress(S, K, w, h) {
    const x0 = w / 2 - 0.16, z0 = h / 2 - 0.14;
    eHeap(S, x0 - 0.3, -z0 + 0.28, 0.2, 3, w * 5 + h);
    for (const sx of [-1, 1]) eHedge(S, sx * (x0 - 0.12), z0 - 0.02, 0.07);
    for (const sx of [-1, 1]) eBrazier(S, sx * (x0 - 0.02), 0.07, -z0 + 0.1, 0.3);
    for (let i = 0; i < 3; i += 2) eSkullStake(S, -x0 * 0.45 + i * x0 * 0.45, z0 + 0.02, 0.26 + (i & 1) * 0.1);
    for (let i = 0; i < 3; i++) S.box((hash(i, w, 20) - 0.5) * (w - 0.3), 0.08, (hash(i, h, 40) < 0.5 ? -1 : 1) * (z0 - hash(i, 3, 60) * 0.1), 0.02 + hash(i, 1, 80) * 0.05, 0.015 + hash(i, 2, 90) * 0.03, 0.02 + hash(i, 5, 100) * 0.05, i & 1 ? M.concD : M.rust, { ry: i, b: 0 });
  }

  // ---------------------------------------------------------------- faction styling
  // Silhouette pass over the finished model. Vanguard Pact: swept, faceted, cyan light. Iron Dominion: stacks, spikes, chains, furnace light.
  const LAMP = {};
  const lamp = (c) => LAMP[c] || (LAMP[c] = mat(c, 0.4, 0, 1.5));
  function boundsOf(G) {
    const b = { x0: 1e9, x1: -1e9, y1: 0, z0: 1e9, z1: -1e9 }, p = G.pos;
    for (let i = 0; i < p.length; i += 3) {
      b.x0 = Math.min(b.x0, p[i]); b.x1 = Math.max(b.x1, p[i]); b.y1 = Math.max(b.y1, p[i + 1]);
      b.z0 = Math.min(b.z0, p[i + 2]); b.z1 = Math.max(b.z1, p[i + 2]);
    }
    return b;
  }
  // height of the highest surface above (x, z), so fittings sit on whatever shape is there
  function topAt(G, x, z, floor) {
    const p = G.pos;
    let top = floor || 0;
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      top = Math.max(top, u * p[i + 1] + v * p[i + 4] + (1 - u - v) * p[i + 7]);
    }
    return top;
  }
  // ---------------------------------------------------------------- Vanguard Pact ground vehicles (redesign: angular composite hulls, hard sensors)
  const VX = {
    hull: mat('#46525e', 0.5, 0.35, 0, 0, 9), hullD: mat('#2c353f', 0.52, 0.4, 0, 0, 9),
    dark: mat('#14181d', 0.5, 0.6, 0, 0, 4), plate: mat('#242b34', 0.45, 0.55, 0, 0, 4), tile: mat('#303a45', 0.65, 0.3, 0, 0, 5),
    raw: mat('#6a7580', 0.38, 0.85, 0, 0, 4), soot: mat('#0b0b0c', 0.9, 0.1, 0, 0, 5), white: mat('#8e928c', 0.78, 0.1, 0, 0, 5),
    haz: mat('#cfa214', 0.6, 0.1, 0, 0, 5), orange: mat('#d8651a', 0.6, 0.1, 0, 0, 5), rope: mat('#a08a5a', 0.95, 0, 0, 0, 5),
  };
  const bk = (S, x, y, z, sx, sy, sz, m, o) => S.box(x, y, z, sx, sy, sz, m, Object.assign({ b: 0 }, o));
  // VGB-BEGIN
  // ---------------------------------------------------------------- Vanguard Pact buildings: dark armoured installations
  // composite shells with raked shoulders, blast doors, sensor masts, hazard lighting, cable trunks, scorch and weather
  const VB = {
    slab: mat('#2a2d30', 0.95, 0.03, 0, 0, 2), slabL: mat('#3d4144', 0.94, 0.03, 0, 0, 2),
    cyanD: mat('#1b8fb4', 0.4, 0, 0.85), redD: mat('#b3150a', 0.4, 0, 0.95), haz: mat('#8f7312', 0.7, 0.1, 0, 0, 5),
    ammo: mat('#2c3126', 0.7, 0.3, 0, 0, 5), drum: mat('#34393f', 0.55, 0.6, 0, 0, 4), stain: mat('#17140f', 0.97, 0, 0, 0, 5),
  };
  const vbOct = (x, z, hx, hz, c) => [[x - hx + c, z - hz], [x + hx - c, z - hz], [x + hx, z - hz + c], [x + hx, z + hz - c], [x + hx - c, z + hz], [x - hx + c, z + hz], [x - hx, z + hz - c], [x - hx, z - hz + c]];
  // armoured shell: plinth, battered lower wall, dark belt with light seam, raked shoulder, roof deck, panel seams
  function vbShell(S, x, z, w, h, d, o) {
    o = o || {};
    const y = o.y == null ? 0.08 : o.y, c = o.c == null ? Math.min(w, d) * 0.13 : o.c, hx = w / 2, hz = d / 2, lo = h * 0.58, glow = o.glow || M.cyan;
    S.prism(vbOct(x, z, hx + 0.05, hz + 0.05, c + 0.03), y - 0.02, 0.1, VX.dark);
    S.prism(vbOct(x, z, hx, hz, c), y + 0.08, lo - 0.08, o.low || VX.hullD, { tx: (w - 0.07) / w, tz: (d - 0.07) / d });
    S.prism(vbOct(x, z, hx - 0.035, hz - 0.035, c), y + lo, 0.04, VX.dark, { tx: 1.025, tz: 1.025 });
    const sh = h - lo - 0.04, k = Math.min(w, d) * 0.16;
    S.prism(vbOct(x, z, hx - 0.03, hz - 0.03, c), y + lo + 0.04, sh, o.up || VX.hull, { tx: (w - 0.06 - k) / (w - 0.06), tz: (d - 0.06 - k) / (d - 0.06) });
    S.prism(vbOct(x, z, hx - 0.03 - k / 2, hz - 0.03 - k / 2, c * 0.8), y + h, 0.03, VX.hullD, { tx: 0.97, tz: 0.97 });
    const rx = hx - 0.11 - k / 2, rz = hz - 0.11 - k / 2, ry = y + h + 0.03;
    for (let i = 1; i < 3; i++) { bk(S, x - rx + i * rx * 2 / 3, ry, z, 0.01, 0.004, rz * 1.8, VX.soot); bk(S, x, ry, z - rz + i * rz * 2 / 3, rx * 1.8, 0.004, 0.01, VX.soot); }
    for (let i = 0; i < 2; i++) S.prism(vbOct(x + (hash(i, 5, w * 9) - 0.5) * rx, z + (hash(i, 6, d * 9) - 0.5) * rz, 0.16 + hash(i, 7) * 0.14, 0.1 + hash(i, 8) * 0.1, 0.05), ry, 0.003, VB.stain);
    if (o.crown) for (const sx of [-1, 1]) for (const sz of [-1, 1]) vbBlade(S, x + sx * (hx - c * 0.45 - 0.08), ry, z + sz * (hz - c * 0.45 - 0.08), 0.34, 0.2, 0.07, Math.atan2(sz, sx), 0.1, VX.hull);
    if (o.gear) vbGear(S, x + o.gear[0], z + o.gear[1], o.gear[2], o.gear[3], ry, o.gear[4] || 5);
    // light seam under the belt, broken into runs
    const n = Math.max(2, Math.round(w / 0.55));
    for (let i = 0; i < n; i++) { const sx = x - hx + (i + 0.5) * w / n; bk(S, sx, y + lo - 0.045, z + hz - 0.045, w / n * 0.62, 0.016, 0.03, glow); }
    for (const s of [-1, 1]) bk(S, x + s * (hx - 0.045), y + lo - 0.045, z, 0.03, 0.016, d * 0.38, glow);
    // panel seams on the lower wall
    for (let i = 1; i < n; i++) bk(S, x - hx + i * w / n, y + 0.1, z + hz - 0.02, 0.012, lo - 0.18, 0.012, VX.soot);
    // weathering: soot staining up from the plinth
    for (let i = 0; i < n; i++) bk(S, x - hx + (i + 0.4) * w / n, y + 0.09, z + hz - 0.024, w / n * 0.4, 0.05 + hash(i, 7) * 0.11, 0.008, VB.stain);
    return { top: y + h + 0.03, y, lo, hx, hz, front: z + hz };
  }
  // rooftop clutter: air handlers, hatches, pipe stubs scattered in a rectangle
  function vbGear(S, x, z, w, d, y, n) {
    for (let i = 0; i < n; i++) {
      const px = x + (hash(i, 31, n) - 0.5) * w, pz = z + (hash(i, 32, n) - 0.5) * d, t = i % 3;
      if (t === 0) { S.box(px, y, pz, 0.14, 0.06, 0.1, VX.plate, { b: 0, ry: hash(i, 33) * 0.4 }); bk(S, px, y + 0.06, pz, 0.1, 0.008, 0.07, VX.soot, { ry: hash(i, 33) * 0.4 }); }
      else if (t === 1) { S.cyl(px, y, pz, 0.065, 0.03, VX.plate, { seg: 8 }); S.torus(px, y + 0.03, pz, 0.05, 0.008, VX.raw, { rx: Math.PI / 2, seg: 3, n: 8 }); bk(S, px, y + 0.03, pz, 0.09, 0.012, 0.02, VX.dark); }
      else { S.cyl(px, y, pz, 0.025, 0.1, VX.raw, { seg: 6 }); S.cyl(px, y + 0.1, pz, 0.035, 0.02, VX.dark, { seg: 6 }); }
    }
  }
  // a swept blade/fin: long axis along angle an, top raked forward
  function vbBlade(S, x, y, z, len, h, wd, an, rake, m) {
    const c = Math.cos(an), s = Math.sin(an), pts = [[-len / 2, -wd / 2], [len / 2, -wd / 2], [len / 2, wd / 2], [-len / 2, wd / 2]].map((p) => [x + p[0] * c - p[1] * s, z + p[0] * s + p[1] * c]);
    S.prism(pts, y, h, m || VX.hullD, { tx: 0.1, tz: 0.55, dx: c * rake, dz: s * rake });
  }
  function vbChev(S, x, y, z, w, dp, ht) {
    const n = Math.max(2, Math.round(w / 0.12));
    for (let i = 0; i < n; i++) bk(S, x - w / 2 + (i + 0.5) * w / n, y, z, w / n, ht || 0.035, dp || 0.03, i & 1 ? VX.soot : VB.haz);
  }
  // heavy blast door set into the +z face at z
  function vbDoor(S, x, z, w, h, glow, y0) {
    y0 = y0 == null ? 0.08 : y0;
    S.box(x, y0, z, w + 0.2, h + 0.1, 0.1, VX.plate, { b: 0 });
    bk(S, x, y0, z + 0.045, w, h, 0.04, VX.soot);
    for (let yy = y0 + 0.06; yy < y0 + h - 0.05; yy += 0.08) bk(S, x, yy, z + 0.068, w - 0.05, 0.022, 0.012, VX.dark);
    bk(S, x, y0 + 0.01, z + 0.072, w - 0.1, 0.022, 0.012, glow || M.redG); bk(S, x, y0 + h * 0.5, z + 0.074, 0.016, h * 0.8, 0.012, VX.soot);
    for (const s of [-1, 1]) { S.prism([[x + s * (w / 2 + 0.1) - 0.045, z + 0.03], [x + s * (w / 2 + 0.1) + 0.045, z + 0.03], [x + s * (w / 2 + 0.1) + 0.045, z + 0.13], [x + s * (w / 2 + 0.1) - 0.045, z + 0.13]], y0, h + 0.2, VX.hull, { tx: 0.8, tz: 0.4, dz: 0.02 }); bk(S, x + s * (w / 2 + 0.1), y0 + h * 0.55, z + 0.13, 0.02, 0.07, 0.012, M.redG); }
    vbChev(S, x, y0 + h + 0.065, z + 0.052, w + 0.2, 0.025, 0.04);
    const nf = Math.max(3, Math.round(w / 0.15)); for (let i = 0; i < nf; i++) S.cone(x - w / 2 + (i + 0.5) * w / nf, y0 + h - 0.1, z + 0.06, 0.028, 0.1 + (i & 1) * 0.04, VX.raw, { rx: Math.PI, seg: 3 });
  }
  function vbSlits(S, x, y, z, n, gap, w, m, h) { h = h || 0.04; for (let i = 0; i < n; i++) { const wx = x + (i - (n - 1) / 2) * gap; bk(S, wx, y - 0.012, z, w + 0.05, h + 0.024, 0.03, VX.soot); bk(S, wx, y, z + 0.016, w, h, 0.012, m || M.cyan); } }
  function vbVents(S, x, y, z, n, w, d, glow) {
    S.box(x, y, z, n * w + 0.04, 0.05, d, VX.dark, { b: 0.006 });
    for (let i = 0; i < n; i++) { const vx = x + (i - (n - 1) / 2) * w; S.box(vx, y + 0.05, z, w * 0.6, 0.035, d - 0.04, VX.plate, { b: 0, rz: 0.18 }); }
    if (glow) bk(S, x, y + 0.045, z, n * w * 0.9, 0.008, d - 0.05, glow);
  }
  // tapered lattice mast with yardarm, sensor pods and a red beacon
  function vbMast(S, x, y, z, h, o) {
    o = o || {};
    for (const a of [-1, 1]) for (const b of [-1, 1]) S.rod([x + a * 0.065, y, z + b * 0.065], [x + a * 0.014, y + h, z + b * 0.014], 0.009, VX.dark, { seg: 3 });
    for (const i of [1, 3]) { const k = i / 5, r = 0.065 - 0.051 * k; for (const a of [-1, 1]) { S.rod([x - r, y + h * k, z + a * r], [x + r, y + h * k, z + a * r], 0.005, VX.raw, { seg: 3 }); S.rod([x + a * r, y + h * k, z - r], [x + a * r, y + h * k, z + r], 0.005, VX.raw, { seg: 3 }); } }
    S.rod([x - 0.17, y + h * 0.74, z], [x + 0.17, y + h * 0.74, z], 0.007, VX.dark, { seg: 4 }); bk(S, x - 0.17, y + h * 0.74 - 0.02, z, 0.04, 0.05, 0.03, VX.plate); bk(S, x + 0.17, y + h * 0.74 - 0.02, z, 0.04, 0.05, 0.03, VX.plate);
    S.rod([x, y + h, z], [x + 0.01, y + h + 0.26, z], 0.006, VX.soot, { seg: 4 }); S.ball(x + 0.01, y + h + 0.27, z, 0.022, M.redG, { seg: 4, rows: 3 });
    if (o.dish) vbDish(S, x + 0.06, y + h * 0.5, z + 0.09, o.dish, 0.5);
  }
  function vbDish(S, x, y, z, r, ry, tilt) {
    const t = tilt == null ? 1.1 : tilt;
    S.ball(x, y, z, r, VX.plate, { half: true, sy: 0.3, rz: -t, ry: ry || 0, seg: 12, rows: 5 });
    S.rod([x, y, z], [x + Math.sin(t) * r * 1.0, y + Math.cos(t) * r * 1.0, z], 0.006, VX.raw, { seg: 3 }); S.ball(x + Math.sin(t) * r * 1.0, y + Math.cos(t) * r * 1.0, z, 0.016, M.cyan, { seg: 5, rows: 3 });
  }
  function vbCable(S, p, q, sag, r) {
    let prev = p;
    for (let i = 1; i <= 3; i++) { const k = i / 3, nx = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k - Math.sin(k * Math.PI) * sag, p[2] + (q[2] - p[2]) * k]; S.rod(prev, nx, r || 0.011, VX.soot, { seg: 4 }); prev = nx; }
    bk(S, p[0], p[1] - 0.02, p[2], 0.04, 0.05, 0.04, VX.plate); 
  }
  function vbPipe(S, a, b, r, m) { S.rod(a, b, r, m || VX.plate, { seg: 8 }); for (const p of [a, b]) S.cyl(p[0], p[1] - r * 0.4, p[2], r * 1.35, r * 0.8, VX.raw, { seg: 8 }); }
  function vbLamp(S, x, z, h) { S.rod([x, 0.08, z], [x, 0.08 + h, z], 0.014, VX.dark, { seg: 5 }); bk(S, x, 0.08 + h, z, 0.1, 0.045, 0.07, VX.plate); bk(S, x + 0.001, 0.08 + h + 0.008, z + 0.036, 0.075, 0.028, 0.012, M.warm); }
  function vbHelipad(S, x, y, z, r) {
    S.cyl(x, y, z, r, 0.04, VX.dark, { seg: 10 }); S.torus(x, y + 0.045, z, r * 0.88, 0.012, M.redG, { rx: Math.PI / 2, seg: 3, n: 12 });
    for (const s of [-1, 1]) bk(S, x + s * r * 0.2, y + 0.042, z, 0.035, 0.006, r * 0.7, VX.white); bk(S, x, y + 0.042, z, r * 0.42, 0.006, 0.035, VX.white);
    for (let i = 0; i < 4; i++) { const an = i * TAU / 4 + 0.78; bk(S, x + Math.cos(an) * r * 0.97, y + 0.03, z + Math.sin(an) * r * 0.97, 0.03, 0.03, 0.03, M.warm); }
  }
  // ground slab: dark ferrocrete with armoured curbs, corner anchors, expansion seams and burn scars
  function vbPad(S, w, d) {
    const a = w / 2 - 0.02, b = d / 2 - 0.02, c = Math.min(a, b) * 0.3;
    S.prism(vbOct(0, 0, a, b, c), 0, 0.05, VB.slab, { tx: 0.985, tz: 0.985 });
    S.prism(vbOct(0, 0, a - 0.07, b - 0.07, c - 0.03), 0.05, 0.016, VX.dark);
    for (const s of [-1, 1]) { bk(S, 0, 0.05, s * (b - 0.03), (a - c) * 1.96, 0.028, 0.05, VX.plate); bk(S, s * (a - 0.03), 0.05, 0, 0.05, 0.028, (b - c) * 1.96, VX.plate); }
    for (const s of [-1, 1]) { for (let i = 0; i < 2; i++) { bk(S, (i - 0.5) * (a - c) * 0.9, 0.078, s * (b - 0.03), (a - c) * 0.26, 0.006, 0.02, VB.cyanD); } }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (a - c * 0.55), z = sz * (b - c * 0.55);
      bk(S, x, 0.05, z, c * 0.9, 0.035, 0.06, VX.plate, { ry: sx * sz * Math.PI / 4 }); bk(S, x + sx * c * 0.35, 0.082, z + sz * c * 0.35, 0.025, 0.025, 0.025, M.redG);
    }
    
    for (let i = 0; i < 2; i++) S.prism(vbOct(((hash(i, 3) - 0.5) * a), (hash(i, 4) - 0.5) * b, 0.2 + hash(i, 5) * 0.15, 0.12 + hash(i, 6) * 0.1, 0.07), 0.067, 0.004, VB.stain);
  }
  // loose yard kit around a big building: ammunition, drums, floodlights, jersey blocks, cable runs, burn scars
  function vbYard(S, w, h, seed) {
    const R = (i) => hash(i, seed & 1023, 9), x0 = w / 2 - 0.2, z0 = h / 2 - 0.16;
    for (let i = 0; i < 3; i++) bk(S, x0 - 0.12 - (i % 2) * 0.17, 0.08 + (i >> 1) * 0.085, z0 - 0.08 - (i >> 1) * 0.04, 0.15, 0.08, 0.1, i & 1 ? VB.ammo : VX.plate, { ry: R(i) * 0.5 });
    for (let i = 0; i < 2; i++) { const bx = -x0 + 0.1 + i * 0.13, bz = -z0 + 0.08; S.cyl(bx, 0.07, bz, 0.055, 0.15, VB.drum, { seg: 6 }); bk(S, bx, 0.15, bz, 0.04, 0.01, 0.04, M.redG); }
    vbLamp(S, -x0, z0, 0.62); vbLamp(S, x0, -z0, 0.62);
    S.prism([[x0 - 0.12, z0 - 0.02], [x0 + 0.12, z0 - 0.02], [x0 + 0.12, z0 + 0.1], [x0 - 0.12, z0 + 0.1]], 0.07, 0.13, VB.slabL, { tx: 1, tz: 0.35, dz: -0.04 });
    vbCable(S, [-x0, 0.09, z0 - 0.3], [-x0 + 0.3, 0.09, z0 - 0.02], 0.0, 0.01);
    S.prism(vbOct((R(11) - 0.5) * w * 0.6, z0 + 0.02, 0.22, 0.12, 0.06), 0.075, 0.004, VB.stain);
  }
  // coolant/containment drum with a lit slot, ribs, cooling fan and conductor spikes
  function vbReactor(a, S, x, z, r, h, fanSpeed) {
    S.cyl(x, 0.07, z, r * 1.12, 0.1, VX.dark, { seg: 10 });
    S.cyl(x, 0.17, z, r, h, VX.hullD, { r2: r * 0.86, seg: 10 });
    for (let i = 0; i < 6; i++) { const an = i * TAU / 6 + 0.15; bk(S, x + Math.sin(an) * r * 0.95, 0.2, z + Math.cos(an) * r * 0.95, 0.03, h - 0.06, 0.04, VX.plate, { ry: an }); }
    S.torus(x, 0.17 + h * 0.45, z, r * 0.94, 0.016, VX.dark, { rx: Math.PI / 2, seg: 3, n: 10 });
    for (const k of [-0.5, 0, 0.5]) { const an = k * 0.62; bk(S, x + Math.sin(an) * r * 0.9, 0.27, z + Math.cos(an) * r * 0.9, 0.05, h * 0.6, 0.03, M.cyan, { ry: an }); }
    S.cyl(x, 0.17 + h, z, r * 0.9, 0.05, VX.dark, { seg: 10 }); S.torus(x, 0.2 + h, z, r * 0.78, 0.03, VX.raw, { rx: Math.PI / 2, seg: 3, n: 8 });
    const F = a.part('spin', [x, 0.22 + h, z], { speed: fanSpeed }); for (let i = 0; i < 4; i++) F.box(Math.cos(i * TAU / 4) * r * 0.36, 0, -Math.sin(i * TAU / 4) * r * 0.36, r * 0.62, 0.012, 0.07, VX.plate, { ry: i * TAU / 4, b: 0, rx: 0.3 }); F.cyl(0, -0.02, 0, 0.05, 0.06, VX.raw, { seg: 6 });
    for (let i = 0; i < 2; i++) { const an = i * Math.PI + 0.5, c = Math.cos(an) * r * 0.82, s = Math.sin(an) * r * 0.82; S.rod([x + c, 0.2 + h, z + s], [x + c * 0.8, 0.2 + h + 0.34, z + s * 0.8], 0.016, VX.dark, { r2: 0.006, seg: 3 }); bk(S, x + c * 0.8, 0.2 + h + 0.34, z + s * 0.8, 0.036, 0.036, 0.036, M.cyan); }
  }
  // ribbed storage silo with a raked cap, ladder and level gauge
  function vbSilo(S, x, z, r, h, y) {
    S.cyl(x, y, z, r * 1.08, 0.12, VX.dark, { seg: 16 }); S.cyl(x, y + 0.12, z, r, h, VX.hullD, { seg: 16 });
    for (const k of [0.2, 0.5, 0.8]) S.torus(x, y + 0.12 + h * k, z, r + 0.008, 0.02, VX.dark, { rx: Math.PI / 2, seg: 3, n: 10 });
    S.cyl(x, y + 0.12 + h, z, r * 1.02, 0.04, VX.plate, { seg: 16 }); S.cyl(x, y + 0.16 + h, z, r * 0.94, r * 0.3, VX.hull, { r2: r * 0.28, seg: 16 }); S.cyl(x, y + 0.16 + h + r * 0.3, z, r * 0.22, 0.04, VX.raw, { seg: 8 });
    for (const s of [-0.1, 0.1]) S.rod([x + r * 0.5 + s * 0.2, y + 0.12, z + r * 0.86], [x + r * 0.5 + s * 0.2, y + 0.12 + h, z + r * 0.86], 0.008, VX.raw, { seg: 3 });
    for (let i = 0; i < 9; i++) bk(S, x + r * 0.5, y + 0.2 + i * h / 9.5, z + r * 0.86, 0.4 * r * 0.32, 0.007, 0.012, VX.raw);
    bk(S, x - r * 0.35, y + 0.2, z + r * 0.94, 0.035, h * 0.75, 0.025, M.redG, { ry: -0.37 });
  }
  function vbStack(S, x, z, r, y, h) {
    S.cyl(x, y, z, r * 1.3, 0.1, VX.dark, { seg: 10 }); S.cyl(x, y + 0.1, z, r, h, VX.hullD, { r2: r * 0.78, seg: 10 });
    for (const k of [0.3, 0.6]) S.torus(x, y + 0.1 + h * k, z, r * (1 - 0.22 * k) + 0.006, 0.016, VX.dark, { rx: Math.PI / 2, seg: 3, n: 8 });
    S.cyl(x, y + 0.1 + h, z, r * 0.86, 0.05, VX.plate, { seg: 10 }); S.torus(x, y + 0.16 + h, z, r * 0.62, 0.014, M.redG, { rx: Math.PI / 2, seg: 3, n: 8 }); S.cyl(x, y + 0.152 + h, z, r * 0.6, 0.004, VX.soot, { seg: 10 });
    for (let i = 0; i < 4; i++) { const an = i * TAU / 4 + 0.7; S.rod([x + Math.cos(an) * r * 0.9, y + 0.1 + h * 0.2, z + Math.sin(an) * r * 0.9], [x + Math.cos(an) * r * 0.55, y + 0.1 + h * 0.97, z + Math.sin(an) * r * 0.55], 0.008, VX.raw, { seg: 3 }); }
  }
  // rotating flat phased array on a pedestal (parts 'spin')
  function vbArray(a, S, x, y, z, speed, w, h) {
    S.box(x, y - 0.3, z, 0.12, 0.3, 0.12, VX.plate, { b: 0.01 }); S.cyl(x, y - 0.03, z, 0.1, 0.05, VX.raw, { seg: 8 });
    const D = a.part('spin', [x, y, z], { speed });
    D.box(0, 0.01, 0, 0.05, h, w, VX.plate, { b: 0.006 }); D.box(0.03, 0.04, 0, 0.012, h * 0.8, w * 0.9, VX.dark, { b: 0 });
    for (let i = -3; i <= 3; i++) bk(D, 0.038, 0.04, i * w * 0.12, 0.006, h * 0.8, 0.014, VB.cyanD);
    D.box(-0.06, h * 0.55, 0, 0.1, 0.05, w * 0.7, VX.hullD, { b: 0.006 }); D.rod([0, h * 0.3, 0], [0.2, h * 0.5, 0], 0.01, VX.raw, { seg: 3 }); D.ball(0.2, h * 0.5, 0, 0.026, M.cyan, { seg: 6, rows: 4 }); bk(D, -0.04, 0.0, 0, 0.04, 0.05, w * 0.35, VX.dark);
    return D;
  }
  // point-defence twin cannon (static, scanning look)
  function vbPD(S, x, y, z, an) {
    S.cyl(x, y, z, 0.07, 0.05, VX.plate, { seg: 6 }); S.box(x, y + 0.05, z, 0.12, 0.07, 0.1, VX.hullD, { ry: an, b: 0 });
    for (const s of [-1, 1]) S.cyl(x + Math.cos(an) * 0.11 - Math.sin(an) * s * 0.03, y + 0.085, z - Math.sin(an) * 0.11 + Math.cos(an) * s * 0.03, 0.011, 0.2, M.gun, { axis: 'x', seg: 4, ry: an });
    bk(S, x, y + 0.125, z, 0.04, 0.02, 0.04, M.redG);
  }

  Object.assign(BUILD, {
    m_hq(a, S, K) {
      const B = vbShell(S, 0, 0.1, 2.45, 0.62, 2.05, { crown: true, gear: [-0.45, 0.45, 0.8, 0.5, 6] });
      // raked command tier set back, with a slanted dark glazing band
      S.prism(vbOct(-0.1, -0.3, 0.78, 0.52, 0.17), B.top, 0.42, VX.hullD, { tx: 0.78, tz: 0.7, dz: -0.05 });
      S.box(-0.1, B.top + 0.09, 0.2, 1.1, 0.17, 0.035, M.glass, { rx: -0.34, b: 0 }); bk(S, -0.1, B.top + 0.27, 0.13, 1.1, 0.014, 0.03, M.cyan); bk(S, -0.1, B.top + 0.04, 0.2, 1.1, 0.012, 0.03, M.redG);
      for (const s of [-1, 1]) vbBlade(S, -0.1 + s * 0.74, B.top + 0.03, -0.12, 0.5, 0.34, 0.07, Math.PI / 2 * 0.0 + (s > 0 ? 0.9 : -0.9) + Math.PI / 2, 0.1, VX.hull);
      S.prism(vbOct(-0.1, -0.3, 0.6, 0.4, 0.15), B.top + 0.42, 0.04, VX.plate, { tx: 0.95, tz: 0.95 });
      vbVents(S, -0.4, B.top + 0.46, -0.3, 4, 0.13, 0.26, M.orange); vbVents(S, 0.2, B.top + 0.46, -0.45, 2, 0.13, 0.2);
      vbArray(a, S, 0.58, B.top + 0.88, -0.4, 1.1, 0.74, 0.3); S.box(0.58, B.top + 0.46, -0.4, 0.2, 0.42, 0.2, VX.hull, { b: 0.01 });
      vbHelipad(S, 0.82, B.top - 0.02, 0.58, 0.4);
      vbMast(S, -0.98, B.top - 0.02, 0.55, 1.35, { dish: 0.1 });
      // corner bastions with point defence
      for (const x of [-1.12, 1.12]) {
        S.prism(vbOct(x, -0.82, 0.22, 0.28, 0.08), 0.08, 1.0, VX.hullD, { tx: 0.66, tz: 0.7 }); S.prism(vbOct(x, -0.82, 0.16, 0.2, 0.06), 1.08, 0.05, VX.plate);
        bk(S, x, 0.55, -0.545, 0.14, 0.03, 0.02, M.redG); bk(S, x, 0.38, -0.545, 0.1, 0.016, 0.02, M.cyan); vbPD(S, x, 1.13, -0.82, x > 0 ? 0.6 : 2.5);
        for (let i = 0; i < 5; i++) bk(S, x + (i - 2) * 0.07, 0.12, -0.52, 0.03, 0.5 + hash(i, 3) * 0.2, 0.012, VX.soot);
      }
      vbDoor(S, -0.15, 1.12, 0.64, 0.4, M.redG); vbSlits(S, -0.9, 0.46, 1.1, 3, 0.17, 0.1, M.cyan); vbSlits(S, 0.72, 0.46, 1.1, 3, 0.17, 0.1, M.cyan);
      S.box(0, 0.1, 1.19, 1.9, 0.03, 0.03, M.team, { b: 0 });
      vbCable(S, [-0.3, B.top, 0.1], [-0.9, B.top, 0.55], 0.0); vbCable(S, [0.2, B.top + 0.46, -0.15], [0.55, B.top + 0.46, -0.4], 0.04); vbCable(S, [1.12, 0.3, -0.5], [0.9, 0.09, 0.2], 0.05);
      vbYard(S, 3, 3, 3);
    },
    m_power(a, S, K) {
      for (const x of [-0.46, 0.46]) vbReactor(a, S, x, -0.12, 0.41, 0.58, x < 0 ? 5 : -5);
      const B = vbShell(S, 0, 0.62, 1.0, 0.3, 0.48, { y: 0.07, c: 0.07 });
      vbSlits(S, 0, 0.26, 0.865, 3, 0.2, 0.1, M.cyan); vbDoor(S, 0, 0.88, 0.2, 0.17, M.redG, 0.07);
      vbPipe(S, [-0.46, 0.82, -0.42], [0.46, 0.82, -0.42], 0.05); vbPipe(S, [-0.46, 0.5, 0.26], [0, 0.45, 0.45], 0.035);
      for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) bk(S, s * 0.86, 0.2 + i * 0.04, -0.1, 0.05, 0.02, 0.4, VX.plate); bk(S, s * 0.86, 0.1, -0.3, 0.06, 0.3, 0.02, M.redG); }
      vbChev(S, 0, 0.087, 0.97, 1.3, 0.04, 0.008); vbCable(S, [-0.46, 0.2, 0.25], [0, 0.35, 0.62], 0.02); vbMast(S, 0.7, B.top, 0.62, 0.55);
      vbYard(S, 2, 2, 5);
    },
    m_refinery(a, S, K) {
      const B = vbShell(S, -0.55, -0.55, 1.5, 0.66, 1.45, { y: 0.08, crown: true });
      vbStack(S, -0.92, -0.75, 0.13, B.top, 0.6); vbStack(S, -0.35, -0.75, 0.13, B.top, 0.6);
      vbVents(S, -0.7, B.top + 0.02, -0.12, 3, 0.14, 0.3, M.orange); vbVents(S, -0.1, B.top + 0.02, -0.25, 2, 0.14, 0.3);
      vbSilo(S, 0.78, -0.65, 0.55, 0.86, 0.08);
      S.rod([0.12, B.top + 0.2, -0.65], [0.42, 1.0, -0.65], 0.07, VX.plate, { seg: 6 }); bk(S, 0.27, B.top + 0.45, -0.65 + 0.07, 0.3, 0.012, 0.012, M.cyan, { rz: 0.5 });
      vbPipe(S, [-0.9, B.top + 0.1, -0.2], [0.2, B.top + 0.1, -0.2], 0.04, VX.hullD);
      // docking bay: grated deck, chevrons, ore stockpile
      S.prism(vbOct(0.35, 0.8, 0.86, 0.5, 0.1), 0.07, 0.03, VX.dark); for (let i = 0; i < 9; i++) bk(S, -0.4 + i * 0.19, 0.103, 0.8, 0.02, 0.006, 0.94, VX.plate);
      vbChev(S, 0.35, 0.108, 0.34, 1.7, 0.05, 0.008); vbChev(S, 0.35, 0.108, 1.27, 1.7, 0.05, 0.008);
      for (let i = 0; i < 10; i++) S.ico(0.3 + hash(i, 61) * 1.0, 0.13 + hash(i, 62) * 0.06, 0.55 + hash(i, 63) * 0.55, 0.07 + hash(i, 64) * 0.05, i & 1 ? M.ore : M.ore2, { rx: i, ry: i * 2 });
      vbSlits(S, -0.9, 0.42, 0.185, 3, 0.2, 0.12, M.cyan); vbDoor(S, -0.18, 0.18, 0.4, 0.3, M.orange);
      for (const x of [-1.28, 1.25]) vbLamp(S, x, 1.2, 0.7);
      vbMast(S, -1.2, B.top, 0.1, 0.5);
      vbCable(S, [0.3, 0.8, -0.2], [0.5, 0.2, 0.2], 0.06); vbCable(S, [-0.4, 0.2, 0.18], [-0.2, 0.09, 0.5], 0.03);
      vbYard(S, 3, 3, 9);
    },
    m_barracks(a, S, K) {
      const B = vbShell(S, 0, -0.1, 1.55, 0.46, 1.15, { y: 0.07, gear: [0.0, -0.1, 0.5, 0.2, 3] });
      S.prism(vbOct(0, -0.1, 0.62, 0.42, 0.14), B.top, 0.18, VX.hull, { tx: 0.78, tz: 0.7 }); S.prism(vbOct(0, -0.1, 0.46, 0.3, 0.1), B.top + 0.18, 0.03, VX.plate);
      for (const x of [-0.3, 0.3]) { bk(S, x, B.top + 0.21, -0.1, 0.28, 0.02, 0.28, VX.dark); for (let i = 0; i < 4; i++) bk(S, x, B.top + 0.23, -0.2 + i * 0.07, 0.24, 0.01, 0.025, VX.plate); }
      for (let i = 0; i < 5; i++) bk(S, -0.5 + i * 0.25, B.top + 0.09, 0.28, 0.025, 0.11, 0.012, i & 1 ? M.redG : VX.soot);
      for (const s of [-1, 1]) { S.prism([[s * 0.8, -0.55], [s * 0.98, -0.5], [s * 0.98, 0.3], [s * 0.8, 0.35]], 0.08, 0.55, VX.hullD, { tx: 0.45, tz: 1, dx: -s * 0.1 }); bk(S, s * 0.89, 0.3, 0.38, 0.04, 0.03, 0.03, M.redG); }
      vbDoor(S, 0, 0.5, 0.34, 0.3, M.redG, 0.07); vbSlits(S, -0.5, 0.28, 0.495, 2, 0.2, 0.12, M.cyan); vbSlits(S, 0.5, 0.28, 0.495, 2, 0.2, 0.12, M.cyan);
      vbMast(S, 0.6, B.top, -0.45, 0.62); vbPD(S, -0.55, B.top, -0.42, 0.7); vbCable(S, [0.5, B.top, -0.4], [0.2, B.top + 0.2, -0.1], 0.03);
      S.box(0, 0.07, 0.53, 1.2, 0.03, 0.03, M.team, { b: 0 }); vbYard(S, 2, 2, 13);
    },
    m_factory(a, S, K) {
      const B = vbShell(S, 0, -0.4, 2.65, 0.85, 1.75, { y: 0.07, crown: true });
      // sawtooth roof: vertical glazed face with cyan seam, raked armour on the other side
      for (let i = 0; i < 4; i++) {
        const x0 = -1.2 + i * 0.6; S.prism([[x0, -1.15], [x0 + 0.58, -1.15], [x0 + 0.58, 0.3], [x0, 0.3]], B.top, 0.24, VX.hull, { tx: 0.08, tz: 1, dx: -0.26 });
        bk(S, x0 + 0.005, B.top + 0.02, -0.42, 0.012, 0.2, 1.4, M.cyan); bk(S, x0 + 0.3, B.top + 0.11, -0.42, 0.012, 0.012, 1.4, VX.soot);
      }
      vbStack(S, 1.15, -1.1, 0.12, B.top, 0.7);
      vbMast(S, -1.15, B.top, -1.05, 0.62); vbVents(S, 0.0, B.top + 0.24, -1.0, 4, 0.16, 0.2, M.orange);
      vbDoor(S, 0, 0.48, 1.2, 0.66, M.redG, 0.07);
      // overhead gantry crane and welding arms framing the door
      for (const x of [-0.85, 0.85]) { S.box(x, 0.08, 0.72, 0.09, 0.95, 0.09, VX.hull, { b: 0.008 }); bk(S, x, 0.35, 0.775, 0.03, 0.09, 0.012, M.redG); }
      S.box(0, 1.0, 0.72, 1.85, 0.1, 0.12, VX.hull, { b: 0.01 }); S.box(0.3, 0.9, 0.72, 0.22, 0.1, 0.16, VX.plate, { b: 0.008 }); S.rod([0.3, 0.9, 0.72], [0.3, 0.55, 0.72], 0.008, VX.soot, { seg: 3 }); bk(S, 0.3, 0.5, 0.72, 0.1, 0.06, 0.1, VB.haz);
      for (const s of [-1, 1]) { const x = s * 0.7; S.cyl(x, 0.08, 0.62, 0.05, 0.1, VX.plate, { seg: 8 }); S.rod([x, 0.18, 0.62], [x - s * 0.1, 0.52, 0.68], 0.025, VX.hullD); S.rod([x - s * 0.1, 0.52, 0.68], [x - s * 0.34, 0.4, 0.82], 0.02, VX.hullD); S.ball(x - s * 0.34, 0.4, 0.82, 0.022, M.orange, { seg: 6, rows: 4 }); }
      for (const s of [-1, 1]) { S.prism(vbOct(s * 1.07, 0.58, 0.24, 0.16, 0.05), 0.07, 0.8, VX.hullD, { tx: 0.8, tz: 0.8 }); vbSlits(S, s * 1.07, 0.4, 0.745, 2, 0.15, 0.09, M.cyan); bk(S, s * 1.07, 0.7, 0.745, 0.38, 0.03, 0.01, M.team); }
      S.prism(vbOct(0, 1.0, 0.65, 0.4, 0.08), 0.07, 0.025, VX.dark); vbChev(S, -0.72, 0.1, 1.0, 0.09, 0.8, 0.006); vbChev(S, 0.72, 0.1, 1.0, 0.09, 0.8, 0.006);
      for (const x of [-1.25, 1.25]) vbLamp(S, x, 1.15, 0.7);
      vbCable(S, [0.85, 0.5, 0.72], [1.07, 0.3, 0.9], 0.05); vbYard(S, 3, 3, 17);
    },
    m_radar(a, S, K) {
      const B = vbShell(S, 0, 0.05, 1.6, 0.42, 1.4, { y: 0.07 });
      for (const [x, z] of [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.42], [0.45, 0.42]]) vbHelipad(S, x, B.top - 0.01, z, 0.3);
      S.prism(vbOct(0, 0.08, 0.17, 0.17, 0.05), B.top, 0.7, VX.hullD, { tx: 0.7, tz: 0.7 }); bk(S, 0, B.top + 0.35, 0.215, 0.07, 0.2, 0.012, M.cyan);
      vbArray(a, S, 0, 1.54, 0.08, 1.6, 0.9, 0.46);
      vbSlits(S, -0.4, 0.28, 0.76, 3, 0.17, 0.11, M.cyan); vbDoor(S, 0.4, 0.77, 0.26, 0.22, M.redG, 0.07); S.box(0, 0.07, 0.8, 1.2, 0.03, 0.03, M.team, { b: 0 });
      vbMast(S, -0.72, B.top, -0.62, 0.8, { dish: 0.1 }); vbCable(S, [-0.6, B.top, -0.5], [-0.1, B.top + 0.1, -0.1], 0.05); vbYard(S, 2, 2, 21);
    },
    m_tech(a, S, K) {
      const B = vbShell(S, 0, 0, 2.65, 0.46, 1.65, { y: 0.07, crown: true, gear: [-0.2, 0.55, 1.2, 0.3, 4] });
      // containment ziggurat (left): stacked raked tiers with lit seams and a core
      let y = B.top;
      for (let i = 0; i < 3; i++) { const r = 0.55 - i * 0.14; S.prism(vbOct(-0.7, -0.1, r, r, r * 0.4), y, 0.2, i & 1 ? VX.hull : VX.hullD, { tx: 0.84, tz: 0.84 }); bk(S, -0.7, y + 0.01, -0.1 + r * 0.92, r * 1.0, 0.016, 0.03, M.cyan); y += 0.2; }
      S.cyl(-0.7, y, -0.1, 0.12, 0.05, VX.plate, { seg: 8 }); S.ball(-0.7, y + 0.1, -0.1, 0.09, M.cyan, { seg: 8, rows: 6 });
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4 + 0.78; S.rod([-0.7 + Math.cos(an) * 0.3, B.top + 0.2, -0.1 + Math.sin(an) * 0.3], [-0.7 + Math.cos(an) * 0.1, y + 0.1, -0.1 + Math.sin(an) * 0.1], 0.014, VX.dark, { seg: 4 }); }
      // server stack (right)
      S.prism(vbOct(0.7, -0.2, 0.45, 0.4, 0.1), B.top, 0.82, VX.hullD, { tx: 0.86, tz: 0.86 }); for (let i = 0; i < 4; i++) bk(S, 0.7, B.top + 0.14 + i * 0.17, 0.2, 0.7 - i * 0.01, 0.045, 0.02, i & 1 ? M.cyan : VB.cyanD, { rx: -0.1 });
      S.box(0.7, B.top + 0.82, -0.2, 0.7, 0.06, 0.64, VX.plate, { b: 0.01 }); for (let i = 0; i < 6; i++) bk(S, 0.45 + i * 0.1, B.top + 0.88, -0.2, 0.03, 0.14, 0.5, VX.dark);
      bk(S, 0.7, B.top + 0.8, 0.13, 0.8, 0.03, 0.02, M.team);
      // specimen tubes
      for (const z of [-0.55, 0.45]) { S.cyl(0.05, B.top, z, 0.1, 0.5, M.glass, { seg: 10 }); S.cyl(0.05, B.top + 0.02, z, 0.07, 0.44, M.violet, { seg: 8 }); S.cyl(0.05, B.top + 0.5, z, 0.12, 0.05, VX.plate, { seg: 10 }); S.cyl(0.05, B.top - 0.01, z, 0.12, 0.05, VX.plate, { seg: 10 }); }
      vbDoor(S, 0.15, 0.83, 0.4, 0.3, M.redG, 0.07); vbSlits(S, -0.9, 0.3, 0.815, 3, 0.19, 0.11, M.cyan); vbSlits(S, 1.05, 0.3, 0.815, 2, 0.19, 0.11, M.cyan);
      vbMast(S, 1.1, B.top, -0.55, 0.6, { dish: 0.09 }); vbCable(S, [-0.4, B.top, -0.4], [0.3, B.top + 0.05, -0.4], 0.04); vbYard(S, 3, 2, 25);
    },
    m_depot(a, S, K) {
      S.prism(vbOct(0, 0, 1.12, 1.12, 0.22), 0.0, 0.06, VB.slab, { tx: 0.985 }); S.prism(vbOct(0, 0, 0.95, 1.0, 0.18), 0.06, 0.02, VX.dark);
      for (let i = 0; i < 12; i++) bk(S, -0.88 + i * 0.16, 0.082, 0.0, 0.02, 0.006, 1.7, VX.plate);
      vbChev(S, 0, 0.09, -1.02, 2.1, 0.06, 0.008); vbChev(S, 0, 0.09, 1.02, 2.1, 0.06, 0.008); for (const s of [-1, 1]) S.box(s * 0.8, 0.08, 0, 0.02, 0.02, 1.9, M.cyan, { b: 0 });
      for (const z of [-0.5, 0.5]) {
        for (const s of [-1, 1]) { S.prism(vbOct(s * 0.96, z, 0.1, 0.1, 0.03), 0.08, 1.0, VX.hull, { tx: 0.8, tz: 0.8 }); bk(S, s * 0.96, 0.4, z + 0.1, 0.03, 0.2, 0.012, M.redG); }
        S.box(0, 1.0, z, 2.06, 0.12, 0.16, VX.hull, { b: 0.01 }); bk(S, 0, 0.99, z, 1.9, 0.012, 0.1, M.cyan);
        for (let i = 0; i < 3; i++) { const x = -0.5 + i * 0.5; S.rod([x, 1.0, z], [x + (i - 1) * 0.12, 0.58, z + (z > 0 ? -0.1 : 0.1)], 0.022, VX.hullD); S.rod([x + (i - 1) * 0.12, 0.58, z + (z > 0 ? -0.1 : 0.1)], [x + (i - 1) * 0.2, 0.34, z + (z > 0 ? -0.14 : 0.14)], 0.016, VX.hullD); S.ball(x + (i - 1) * 0.2, 0.33, z + (z > 0 ? -0.14 : 0.14), 0.02, M.orange, { seg: 6, rows: 4 }); }
      }
      const B = vbShell(S, 0, -1.2, 2.1, 0.36, 0.3, { y: 0.07, c: 0.05 }); vbSlits(S, 0, 0.26, -1.03, 5, 0.3, 0.14, M.cyan, 0.035);
      vbMast(S, 0.9, B.top, -1.2, 0.55); S.box(0.2, 0.08, -0.15, 0.16, 0.34, 0.16, VX.plate, { b: 0.01 });
      for (const s of [-1, 1]) vbLamp(S, s * 1.18, 1.05, 0.62);
      S.cyl(-1.1, 0.07, 0.3, 0.17, 0.5, VB.drum, { axis: 'z', seg: 10 }); S.torus(-1.1, 0.24, 0.3, 0.171, 0.01, M.redG, { rx: 0, seg: 3, n: 8 });
      vbCable(S, [0.2, 0.3, -0.2], [0.5, 0.09, 0.2], 0.04); vbYard(S, 2.8, 2.8, 29);
    },
    m_shipyard(a, S, K) {
      S.box(0, -0.3, -1.0, 2.8, 0.55, 0.9, VB.slab, { b: 0.01 }); for (const x of [-1.15, 1.15]) S.box(x, -0.3, 0.4, 0.45, 0.5, 2.0, VB.slab, { b: 0.01 });
      for (const x of [-1.15, 1.15]) { S.box(x, 0.2, 0.4, 0.47, 0.03, 2.02, VX.dark, { b: 0.006 }); vbChev(S, x, 0.231, 0.78, 0.4, 0.14, 0.008); for (const z of [-0.2, 0.45, 1.1]) { S.cyl(x + (x > 0 ? 0.17 : -0.17), 0.23, z, 0.04, 0.07, VX.plate, { seg: 6 }); bk(S, x + (x > 0 ? 0.17 : -0.17), 0.31, z, 0.03, 0.02, 0.03, M.redG); } }
      vbChev(S, 0, 0.255, -0.57, 2.6, 0.05, 0.008);
      const B = vbShell(S, -0.65, -1.08, 1.1, 0.6, 0.6, { y: 0.25, c: 0.07 }); vbSlits(S, -0.65, 0.55, -0.775, 4, 0.2, 0.12, M.cyan); bk(S, -0.65, 0.4, -0.765, 0.9, 0.03, 0.01, M.team);
      vbMast(S, -1.0, B.top, -1.1, 0.6, { dish: 0.1 }); vbPD(S, -0.35, B.top, -1.05, 0.9);
      for (const x of [0.35, 1.2]) { S.prism(vbOct(x, -0.9, 0.09, 0.09, 0.025), 0.25, 1.12, VX.hull, { tx: 0.8, tz: 0.8 }); bk(S, x, 0.9, -0.805, 0.03, 0.3, 0.012, M.redG); }
      S.box(0.77, 1.35, -0.9, 1.1, 0.12, 0.2, VX.hull, { b: 0.01 }); S.box(0.55, 1.26, -0.9, 0.2, 0.1, 0.16, VX.plate, { b: 0.008 }); S.rod([0.55, 1.26, -0.9], [0.55, 0.62, -0.9], 0.008, VX.soot, { seg: 3 }); bk(S, 0.55, 0.55, -0.9, 0.12, 0.08, 0.1, VB.haz);
      for (const x of [-1.15, 1.15]) vbLamp(S, x * 0.98, 1.28, 0.6);
      vbCable(S, [0.35, 0.8, -0.8], [-0.2, 0.25, -0.7], 0.12); vbYard(S, 2.8, 1.6, 33);
    },
  });

  // ---------------------------------------------------------------- Vanguard walls: raked dark blocks with a lit seam
  function vbWallPost(S) {
    const oct = vbOct(0, 0, 0.3, 0.3, 0.12);
    S.prism(oct, 0, 0.12, VX.dark, { tx: 1.04 }); S.prism(oct, 0.12, 0.3, VX.hullD, { tx: 0.86 }); S.prism(oct, 0.42, 0.05, VX.plate, { tx: 0.88 }); S.prism(oct, 0.47, 0.12, VX.hull, { tx: 0.5 });
    for (let i = 0; i < 4; i++) { const an = i * Math.PI / 2 + Math.PI / 4; bk(S, Math.cos(an) * 0.255, 0.3, Math.sin(an) * 0.255, 0.1, 0.012, 0.03, M.cyan, { ry: -an }); }
    S.cone(0, 0.59, 0, 0.04, 0.12, VX.raw, { seg: 4 }); S.box(0, 0.5, 0, 0.12, 0.03, 0.2, M.team, { b: 0 });
  }
  function vbWallArm(S) {
    S.prism([[0.17, -0.2], [0.51, -0.2], [0.51, 0.2], [0.17, 0.2]], 0, 0.14, VX.dark, { tx: 1, tz: 1.04 }); S.prism([[0.17, -0.19], [0.51, -0.19], [0.51, 0.19], [0.17, 0.19]], 0.14, 0.2, VX.hullD, { tx: 1, tz: 0.5 });
    bk(S, 0.34, 0.2, 0.0, 0.3, 0.012, 0.012, M.cyan, { b: 0 }); bk(S, 0.34, 0.3, 0.12, 0.3, 0.008, 0.02, VX.soot); bk(S, 0.34, 0.3, -0.12, 0.3, 0.008, 0.02, VX.soot);
    for (const s of [-1, 1]) vbChev(S, 0.34, 0.1, s * 0.205, 0.3, 0.01, 0.03);
  }
  // ---------------------------------------------------------------- Vanguard defences
  Object.assign(BUILD, {
    m_turret(a, S, K) {
      S.prism(vbOct(0, 0, 0.42, 0.42, 0.14), 0.05, 0.2, VX.hullD, { tx: 0.86 }); S.prism(vbOct(0, 0, 0.36, 0.36, 0.12), 0.25, 0.04, VX.dark);
      for (let i = 0; i < 4; i++) { const an = i * Math.PI / 2 + Math.PI / 4; bk(S, Math.cos(an) * 0.34, 0.2, Math.sin(an) * 0.34, 0.12, 0.012, 0.03, M.cyan, { ry: -an }); }
      S.cyl(0, 0.29, 0, 0.27, 0.05, VX.plate, { seg: 12 });
      const T = a.part('turret', [0, 0.34, 0]);
      T.prism([[-0.24, -0.2], [0.04, -0.23], [0.24, -0.1], [0.24, 0.1], [0.04, 0.23], [-0.24, 0.2]], 0, 0.14, VX.hull, { tx: 0.72, tz: 0.7 });
      T.prism([[0.12, -0.14], [0.3, -0.09], [0.3, 0.09], [0.12, 0.14]], 0.02, 0.11, VX.plate, { tx: 0.7 });
      for (const s of [-1, 1]) { T.cyl(0.45, 0.07, s * 0.06, 0.018, 0.34, M.gun, { axis: 'x', seg: 6 }); T.cyl(0.36, 0.07, s * 0.06, 0.03, 0.12, VX.plate, { axis: 'x', seg: 6 }); T.cyl(0.62, 0.07, s * 0.06, 0.026, 0.045, VX.dark, { axis: 'x', seg: 6 }); bk(T, -0.05, 0.14, s * 0.17, 0.2, 0.025, 0.03, VX.hullD, { rx: s * 0.5 }); }
      bk(T, 0.3, 0.1, 0, 0.01, 0.025, 0.1, M.redG); bk(T, -0.1, 0.12, 0, 0.14, 0.012, 0.18, M.team);
      T.rod([-0.12, 0.14, -0.1], [-0.18, 0.4, -0.1], 0.006, VX.soot, { seg: 4 }); T.ball(-0.18, 0.41, -0.1, 0.014, M.redG, { seg: 5, rows: 3 });
      a.muzzle = [0.66, 0.41];
    },
    m_aa(a, S, K) {
      S.prism(vbOct(0, 0, 0.4, 0.4, 0.13), 0.05, 0.22, VX.hullD, { tx: 0.86 }); S.prism(vbOct(0, 0, 0.35, 0.35, 0.12), 0.27, 0.03, VX.dark); vbChev(S, 0, 0.1, 0.4, 0.5, 0.02, 0.03);
      S.cyl(0, 0.3, 0, 0.16, 0.26, VX.plate, { seg: 10 }); bk(S, 0.14, 0.4, 0.0, 0.015, 0.1, 0.012, M.cyan);
      const T = a.part('turret', [0, 0.58, 0]); T.prism([[-0.16, -0.14], [0.14, -0.14], [0.14, 0.14], [-0.16, 0.14]], -0.04, 0.17, VX.hullD, { tx: 0.75 });
      for (const s of [-1, 1]) { T.prism([[-0.14, s * 0.22 - 0.1], [0.3, s * 0.22 - 0.1], [0.3, s * 0.22 + 0.1], [-0.14, s * 0.22 + 0.1]], 0.0, 0.22, VX.hull, { tx: 0.95, tz: 0.9, rx: 0 }); for (const q of [-0.055, 0.055]) for (const y of [0.06, 0.15]) { T.cyl(0.31, y, s * 0.22 + q, 0.026, 0.14, VX.dark, { axis: 'x', seg: 6 }); T.cone(0.4, y, s * 0.22 + q, 0.026, 0.09, M.redG, { axis: 'x', seg: 6, rz: 0 }); } bk(T, -0.05, 0.22, s * 0.22, 0.14, 0.02, 0.2, M.team); }
      T.ball(0.12, 0.1, 0, 0.05, M.redG, { seg: 7, rows: 5 }); T.rod([-0.1, 0.12, 0], [-0.16, 0.36, 0], 0.006, VX.soot, { seg: 4 });
      a.muzzle = [0.4, 0.78];
    },
    m_prism(a, S, K) {
      S.prism(vbOct(0, 0, 0.42, 0.42, 0.14), 0.05, 0.2, VX.hullD, { tx: 0.8 }); S.prism(vbOct(0, 0, 0.3, 0.3, 0.1), 0.25, 0.04, VX.dark); for (let i = 0; i < 4; i++) { const an = i * Math.PI / 2 + Math.PI / 4; bk(S, Math.cos(an) * 0.32, 0.16, Math.sin(an) * 0.32, 0.1, 0.012, 0.03, M.redG, { ry: -an }); }
      S.cyl(0, 0.29, 0, 0.2, 0.7, VX.hull, { r2: 0.13, seg: 8 }); for (let i = 0; i < 3; i++) S.torus(0, 0.45 + i * 0.2, 0, 0.18 - i * 0.025, 0.014, M.cyan, { rx: Math.PI / 2, seg: 3, n: 8 });
      S.cyl(0, 0.99, 0, 0.17, 0.06, VX.plate, { seg: 8 });
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4 + 0.78, c = Math.cos(an), s = Math.sin(an); S.rod([c * 0.12, 1.02, s * 0.12], [c * 0.27, 1.36, s * 0.27], 0.032, VX.hull, { r2: 0.02 }); S.rod([c * 0.27, 1.36, s * 0.27], [c * 0.2, 1.7, s * 0.2], 0.022, VX.dark, { r2: 0.006 }); bk(S, c * 0.17, 1.12, s * 0.17, 0.012, 0.2, 0.012, M.cyan, { ry: -an }); }
      for (const s of [-1, 1]) vbCable(S, [s * 0.3, 0.12, 0.2], [s * 0.15, 0.3, 0.1], 0.0, 0.012);
      const D = a.part('spin', [0, 1.46, 0], { speed: 1.4 }); D.ico(0, 0, 0, 0.17, M.cyan, { sy: 1.5 }); D.torus(0, 0, 0, 0.23, 0.008, VX.raw, { rx: Math.PI / 2, seg: 3, n: 10 });
      a.muzzle = [0, 1.46];
    },
    m_extractor(a, S, K) {
      const B = vbShell(S, -0.3, -0.25, 1.9, 0.58, 1.9, { y: 0.08 });
      vbSilo(S, -0.6, -0.5, 0.5, 0.5, B.top - 0.12);
      // gem seam at the front, lit by flood lamps
      for (let i = 0; i < 6; i++) S.cone(0.2 + i * 0.2, 0.1, 0.95 + (i & 1) * 0.16, 0.085, 0.3 + (i % 3) * 0.1, i & 1 ? M.gem2 : M.gem, { seg: 6 });
      S.prism(vbOct(0.75, 0.95, 0.74, 0.34, 0.08), 0.07, 0.025, VX.dark); vbChev(S, 0.75, 0.095, 1.3, 1.35, 0.04, 0.008);
      // drill headframe: A-frame with sheave wheel and cable
      for (const s of [-1, 1]) S.rod([0.1 + s * 0.2, B.top, 0.3 + s * 0.12], [0.1, B.top + 0.8, 0.3], 0.03, VX.hull, { seg: 5 });
      S.torus(0.1, B.top + 0.8, 0.3, 0.1, 0.02, VX.raw, { ry: Math.PI / 2, seg: 3, n: 8 }); S.rod([0.1, B.top + 0.8, 0.3], [0.1, B.top + 0.05, 0.3], 0.01, VX.soot, { seg: 3 }); bk(S, 0.1, B.top, 0.3, 0.14, 0.04, 0.14, VB.haz); S.rod([0.1, B.top + 0.8, 0.3], [1.0, B.top + 0.55, 0.6], 0.01, VX.soot, { seg: 3 });
      vbSlits(S, -0.75, 0.33, 0.715, 4, 0.2, 0.11, M.cyan); vbMast(S, -1.15, B.top, 0.45, 0.65); vbVents(S, 0.2, B.top + 0.02, -0.9, 3, 0.14, 0.26, M.orange); vbDoor(S, 0.5, 0.7, 0.34, 0.28, M.redG);
      for (const x of [-1.25, 1.25]) vbLamp(S, x, 1.2, 0.7); vbYard(S, 3, 3, 37);
    },
    m_cloud(a, S, K) {
      const B = vbShell(S, 0, 0.05, 1.55, 0.42, 1.4, { y: 0.07 });
      for (const x of [-0.4, 0.4]) { S.cyl(x, B.top, -0.15, 0.3, 0.42, VX.hullD, { r2: 0.24, seg: 10 }); S.cyl(x, B.top + 0.42, -0.15, 0.3, 0.1, VX.plate, { r2: 0.34, seg: 10 }); S.torus(x, B.top + 0.52, -0.15, 0.34, 0.02, VX.raw, { rx: Math.PI / 2, seg: 3, n: 8 }); S.cyl(x, B.top + 0.515, -0.15, 0.3, 0.004, VX.soot, { seg: 10 }); for (let i = 0; i < 5; i++) { const an = i * TAU / 5; bk(S, x + Math.cos(an) * 0.26, B.top + 0.1, -0.15 + Math.sin(an) * 0.26, 0.03, 0.28, 0.03, VX.dark, { ry: -an }); } bk(S, x, B.top + 0.12, 0.1, 0.1, 0.04, 0.012, M.cyan); }
      S.prism(vbOct(0, 0.5, 0.3, 0.2, 0.07), B.top, 0.22, VX.hull, { tx: 0.8, tz: 0.7 }); bk(S, 0, B.top + 0.12, 0.66, 0.4, 0.04, 0.012, M.cyan);
      vbMast(S, 0, B.top + 0.2, 0.45, 0.5); vbSlits(S, -0.45, 0.27, 0.775, 3, 0.16, 0.1, M.cyan); vbSlits(S, 0.45, 0.27, 0.775, 3, 0.16, 0.1, M.cyan); S.box(0, 0.07, 0.8, 0.9, 0.03, 0.03, M.team, { b: 0 });
      vbCable(S, [-0.4, B.top, 0.2], [0.4, B.top, 0.2], 0.06); vbYard(S, 2, 2, 41);
    },
    m_super_blink(a, S, K) {
      const B = vbShell(S, 0, 0, 2.6, 0.24, 2.5, { y: 0.07, c: 0.3 });
      S.cyl(0, 0.3, 0.05, 0.95, 0.06, VX.dark, { seg: 28 }); S.cyl(0, 0.36, 0.05, 0.72, 0.012, VX.soot, { seg: 28 }); S.torus(0, 0.38, 0.05, 0.73, 0.014, M.violet, { rx: Math.PI / 2, seg: 3, n: 19 }); S.torus(0, 0.38, 0.05, 0.4, 0.012, M.violet, { rx: Math.PI / 2, seg: 3, n: 14 });
      for (let i = 0; i < 12; i++) { const an = i * TAU / 12; bk(S, Math.cos(an) * 0.84, 0.35, 0.05 + Math.sin(an) * 0.84, 0.1, 0.02, 0.05, VX.plate, { ry: -an }); }
      for (const x of [-1.05, 1.05]) { S.prism(vbOct(x, -0.05, 0.2, 0.3, 0.07), 0.07, 1.25, VX.hullD, { tx: 0.7, tz: 0.8 }); S.prism(vbOct(x, -0.05, 0.16, 0.24, 0.06), 1.32, 0.05, VX.plate); S.ball(x, 1.45, -0.05, 0.08, M.violet, { seg: 8, rows: 6 }); bk(S, x, 0.5, 0.27, 0.04, 0.6, 0.012, M.violet); bk(S, x, 0.9, 0.27, 0.3, 0.03, 0.012, M.team); }
      // the gate: a faceted ring of armoured segments with a violet inner seam
      for (let i = 0; i < 9; i++) { const an = (i + 0.5) * Math.PI / 9; S.box(Math.cos(an) * 1.03, 1.06 + Math.sin(an) * 1.03 - 0.1, -0.05, 0.26, 0.2, 0.3, i & 1 ? VX.hullD : VX.hull, { rz: an + Math.PI / 2 - Math.PI / 2, b: 0.01 }); bk(S, Math.cos(an) * 0.93, 1.06 + Math.sin(an) * 0.93, 0.115, 0.02, 0.09, 0.015, M.violet, { rz: an }); }
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) vbBlade(S, s * (1.05 + 0.0), 0.07, 0.4 - i * 0.2, 0.2, 0.3 - i * 0.07, 0.05, Math.PI / 2, 0.0, VX.hull);
      vbChev(S, 0, 0.1, 1.4, 2.4, 0.05, 0.008); vbSlits(S, -0.8, 0.14, 1.25, 3, 0.22, 0.12, M.violet, 0.04); vbSlits(S, 0.8, 0.14, 1.25, 3, 0.22, 0.12, M.violet, 0.04);
      const D = a.part('spin', [0, 0.9, 0.05], { speed: 1.8 }); for (let i = 0; i < 4; i++) D.ico(Math.cos(i * TAU / 4) * 0.55, 0, Math.sin(i * TAU / 4) * 0.55, 0.08, M.violet, { sy: 1.8 });
      vbCable(S, [-1.05, 0.5, 0.2], [-0.7, 0.4, 0.5], 0.05); vbCable(S, [1.05, 0.5, 0.2], [0.7, 0.4, 0.5], 0.05); vbYard(S, 3, 3, 45);
    },
    m_super_storm(a, S, K) {
      const B = vbShell(S, 0, 0, 2.6, 0.34, 2.5, { y: 0.07, c: 0.3 });
      S.prism(vbOct(0, 0, 0.86, 0.86, 0.28), B.top, 0.24, VX.hullD, { tx: 0.8 }); for (const k of [0, 1, 2, 3]) { const an = k * Math.PI / 2; bk(S, Math.cos(an) * 0.74, B.top + 0.12, Math.sin(an) * 0.74, 0.04, 0.03, 0.3, M.cyan, { ry: -an }); }
      S.cyl(0, B.top + 0.24, 0, 0.36, 0.2, VX.hull, { r2: 0.2, seg: 10 }); S.cyl(0, B.top + 0.44, 0, 0.12, 1.2, VX.hullD, { r2: 0.07, seg: 8 });
      for (let i = 0; i < 4; i++) S.torus(0, 1.65 + i * 0.22, 0, 0.4 - i * 0.075, 0.03, i & 1 ? VX.raw : M.cyan, { rx: Math.PI / 2, seg: 3, n: 11 });
      S.rod([0, 2.1, 0], [0, 2.4, 0], 0.014, VX.dark, { seg: 4 }); S.ball(0, 2.55, 0, 0.15, M.cyan, { seg: 10, rows: 8 }); S.cone(0, 2.38, 0, 0.05, 0.1, VX.raw, { seg: 4 });
      for (const [x, z] of [[-1.02, -0.95], [1.02, -0.95], [-1.02, 0.95], [1.02, 0.95]]) {
        S.prism(vbOct(x, z, 0.13, 0.13, 0.04), B.top, 0.2, VX.dark, { tx: 1.1 }); S.cyl(x, B.top + 0.2, z, 0.075, 1.0, VX.hullD, { r2: 0.05, seg: 6 });
        for (let i = 0; i < 4; i++) S.torus(x, 0.72 + i * 0.19, z, 0.12 - i * 0.01, 0.02, VX.plate, { rx: Math.PI / 2, seg: 3, n: 8 }); S.cone(x, 1.43, z, 0.05, 0.12, VX.raw, { seg: 4 }); S.ball(x, 1.52, z, 0.08, M.cyan, { seg: 8, rows: 6 });
        vbCable(S, [x * 0.9, B.top + 0.2, z * 0.9], [x * 0.3, B.top + 0.3, z * 0.3], 0.0, 0.016);
      }
      vbChev(S, 0, 0.1, 1.4, 2.4, 0.05, 0.008); vbSlits(S, 0, 0.2, 1.255, 6, 0.3, 0.14, M.cyan, 0.04); vbYard(S, 3, 3, 49);
    },
  });
  // ---------------------------------------------------------------- Vanguard building nation dress: each nation bolts its own hardware onto the same shells
  function vgBuildingDress(S, n, d, w, h) {
    const N = natMats(n), T = (x, z, f) => topAt(S.G, x, z, f || 0.1), hx = w / 2, hz = h / 2, k = Math.min(1.15, w / 2.6);
    const seed = (n.charCodeAt(0) * 7 + w * 13 + h) | 0;
    standard(S, n, -hx + 0.14, 0.08, hz - 0.14, 1.25); teamFlag(S, hx - 0.5, 0.08, hz - 0.12, 1.1);
    S.box(-w * 0.04, 0.07, hz - 0.08, w * 0.4, 0.04, 0.05, M.team, { b: 0.008 });
    for (const s of [-1, 1]) S.box(s * (hx - 0.07), 0.07, 0, 0.06, 0.05, h * 0.4, M.team, { b: 0.008 });
    const roof = (x, z) => T(x, z, 0.1);
    if (n === 'skarn') { // hill clans: leaning cut-slate buttresses, a long-sight spotter mast with pennants, rescue orange, rope and anchors
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const x = s * (hx - 0.1), z = -hz * 0.4 + i * hz * 0.7; S.prism([[x - 0.09, z - 0.2], [x + 0.09, z - 0.2], [x + 0.09, z + 0.2], [x - 0.09, z + 0.2]], 0.07, 0.56 + (i ^ (s > 0 ? 1 : 0)) * 0.22, SLATE, { tx: 0.25, tz: 0.55, dx: -s * 0.1 }); S.prism([[x - 0.045, z - 0.1], [x + 0.045, z - 0.1], [x + 0.045, z + 0.1], [x - 0.045, z + 0.1]], 0.07 + 0.52 + (i ^ (s > 0 ? 1 : 0)) * 0.22, 0.05, SNOW, { tx: 0.3, tz: 0.6, dx: -s * 0.1 }); }
      const mx = w * 0.3, mz = -hz * 0.3, my = roof(mx, mz);
      S.rod([mx, my, mz], [mx, my + 0.8, mz], 0.014, VX.dark, { seg: 5 }); S.cyl(mx - 0.02, my + 0.8, mz, 0.026, 0.5, VX.plate, { axis: 'x', seg: 8 }); S.cyl(mx + 0.26, my + 0.8, mz, 0.032, 0.03, M.cyan, { axis: 'x', seg: 8 }); bk(S, mx, my + 0.74, mz, 0.06, 0.1, 0.05, VX.hullD);
      for (let i = 0; i < 3; i++) { const q = my + 0.2 + i * 0.2; S.prism([[mx, mz], [mx - 0.26, mz + 0.02], [mx - 0.26, mz - 0.01]], q, 0.008, i === 1 ? RESCUE : N.mark, { tx: 1 }); }
      S.ball(-w * 0.28, roof(-w * 0.28, hz * 0.35) + 0.03, hz * 0.35, 0.04, lamp('#ff7a1a'), { seg: 6, rows: 4 }); bk(S, -w * 0.28, roof(-w * 0.28, hz * 0.35), hz * 0.35, 0.1, 0.03, 0.1, RESCUE);
      for (let i = 0; i < 4; i++) S.torus(hx * 0.5, roof(hx * 0.5, -hz * 0.55) + 0.025 + i * 0.03, -hz * 0.55, 0.075 - i * 0.004, 0.017, VX.rope, { rx: Math.PI / 2, seg: 3, n: 8 });
      for (const s of [-1, 1]) { bk(S, s * hx * 0.45, 0.07, hz - 0.1, 0.12, 0.03, 0.05, RESCUE); S.torus(s * hx * 0.45, 0.2, hz - 0.1, 0.035, 0.008, VX.raw, { seg: 3, n: 8 }); }
    } else if (n === 'caldera') { // foundry: molten vent fields, heat-shield fins, glowing slag channels, basalt spoil
      for (const [vx, vz, c] of [[-w * 0.18, -hz * 0.3, 3], [w * 0.22, -hz * 0.1, 2]]) { const y = roof(vx, vz); bk(S, vx, y, vz, c * 0.13 + 0.06, 0.04, 0.3, VX.soot); for (let i = 0; i < c; i++) bk(S, vx + (i - (c - 1) / 2) * 0.13, y + 0.04, vz, 0.07, 0.01, 0.24, M.orange); for (const s of [-1, 1]) S.prism([[vx - c * 0.065 - 0.02, vz + s * 0.14], [vx + c * 0.065 + 0.02, vz + s * 0.14], [vx + c * 0.065 + 0.02, vz + s * 0.17], [vx - c * 0.065 - 0.02, vz + s * 0.17]], y, 0.1, VX.dark, { tx: 1, tz: 1, dz: -s * 0.05 }); }
      for (let i = 0; i < 6; i++) { const x = -hx * 0.7 + i * hx * 1.4 / 5, z = hz * 0.45, y = roof(x, z); S.prism([[x - 0.07, z - 0.03], [x + 0.07, z - 0.03], [x + 0.07, z + 0.03], [x - 0.07, z + 0.03]], y, 0.2 + (i % 2) * 0.08, VX.soot, { tx: 0.1, tz: 1, dz: 0.0, dx: 0 }); bk(S, x, y + 0.02, z + 0.034, 0.012, 0.14 + (i % 2) * 0.06, 0.008, M.orange); }
      const sx = hx * 0.62, sz = -hz * 0.55, sy = roof(sx, sz); S.cyl(sx, sy, sz, 0.09, 0.55, VX.dark, { r2: 0.075, seg: 8 }); S.cyl(sx, sy + 0.55, sz, 0.1, 0.04, VX.plate, { seg: 8 }); S.cyl(sx, sy + 0.585, sz, 0.075, 0.006, M.orange, { seg: 8 }); S.ball(sx, sy + 0.62, sz, 0.045, lamp('#ff9a30'), { seg: 6, rows: 4, sy: 1.4 });
      // molten drain across the apron
      bk(S, hx * 0.3, 0.085, hz - 0.12, 0.9, 0.007, 0.04, M.orange); for (let i = 0; i < 5; i++) bk(S, hx * 0.3 - 0.4 + i * 0.2, 0.082, hz - 0.12 + (i & 1 ? 0.05 : -0.05), 0.1, 0.012, 0.045, VX.soot, { ry: 0.3 * i });
      for (let i = 0; i < 4; i++) S.ico(-hx * 0.85 + hash(i, seed) * 0.3, 0.1, -hz * 0.8 + i * 0.28, 0.08 + hash(i, 2) * 0.05, VX.soot, { sy: 0.7, rx: i, ry: i * 2 });
      for (let i = 0; i < 5; i++) bk(S, hx - 0.06, 0.12 + i * 0.01, -hz * 0.4 + i * 0.17, 0.012, 0.012 + (i % 2) * 0.03, 0.05, M.orange);
    } else if (n === 'norvale') { // northern engineers: hazard bands, bolted pale add-on modules, cable drums, tool rack, shield emitter
      vbChev(S, 0, 0.086, hz - 0.03, w * 0.82, 0.07, 0.014); vbChev(S, hx - 0.03, 0.086, -hz * 0.1, h * 0.5, 0.07, 0.014); 
      for (let i = 0; i < 3; i++) { const x = -hx * 0.5 + i * hx * 0.5, z = -hz * 0.55 + (i & 1) * 0.3, y = roof(x, z); S.box(x, y, z, 0.28, 0.14 + (i & 1) * 0.06, 0.22, M.white, { b: 0.012 }); for (const a of [-1, 1]) for (const b of [-1, 1]) S.ball(x + a * 0.11, y + 0.12 + (i & 1) * 0.06, z + b * 0.08, 0.011, VX.raw, { seg: 4, rows: 3 }); bk(S, x, y + 0.05, z + 0.112, 0.2, 0.022, 0.008, VB.haz); }
      for (let i = 0; i < 2; i++) { const x = -hx + 0.3 + i * 0.28, z = hz - 0.28; S.cyl(x, 0.07, z, 0.12, 0.05, VX.plate, { axis: 'z', seg: 10 }); S.cyl(x, 0.07, z - 0.05, 0.065, 0.1, VX.rope, { axis: 'z', seg: 8 }); S.cyl(x, 0.07, z + 0.05, 0.12, 0.02, VX.plate, { axis: 'z', seg: 10 }); }
      const rx = hx - 0.22, rz = -hz * 0.15; S.box(rx, 0.07, rz, 0.04, 0.4, 0.4, VX.plate, { b: 0.006 }); for (let i = 0; i < 5; i++) S.rod([rx - 0.03, 0.4 - (i & 1) * 0.04, rz - 0.16 + i * 0.08], [rx - 0.03, 0.18, rz - 0.16 + i * 0.08], 0.008, VX.raw, { seg: 3 });
      const ex = -hx * 0.2, ez = -hz * 0.1, ey = roof(ex, ez); S.rod([ex, ey, ez], [ex, ey + 0.4, ez], 0.02, VX.dark, { seg: 5 }); S.torus(ex, ey + 0.36, ez, 0.14, 0.014, M.cyan, { rx: Math.PI / 2, seg: 3, n: 10 }); for (let i = 0; i < 3; i++) { const an = i * TAU / 3; S.ball(ex + Math.cos(an) * 0.14, ey + 0.36, ez + Math.sin(an) * 0.14, 0.022, VX.white, { seg: 6, rows: 4 }); }
    } else { // meridian: carrier-deck markings and numerals, radomes, swept fairings, antennas and life gear
      const num = String(10 + ((seed * 7) % 80)), dx = -hx * 0.45, dz = hz * 0.35;
      digits(S, num, dx, roof(dx, dz) + 0.006, dz, 0.2, VX.white);
      for (let i = 0; i < 5; i++) bk(S, -hx * 0.5 + i * 0.16, roof(-hx * 0.2, 0.0) + 0.004, -hz * 0.1, 0.09, 0.004, 0.018, VX.white);
      bk(S, hx * 0.1, 0.086, hz - 0.1, hx * 1.1, 0.006, 0.02, VB.haz); for (let i = 0; i < 5; i++) bk(S, -hx * 0.4 + i * 0.22, 0.087, hz - 0.2, 0.1, 0.006, 0.014, VX.white);
      for (const [rx, rz, r] of [[hx * 0.35, -hz * 0.45, 0.2], [-hx * 0.3, -hz * 0.6, 0.14]]) { const y = roof(rx, rz); S.cyl(rx, y, rz, r * 0.6, 0.09, VX.plate, { seg: 8 }); S.ball(rx, y + 0.09, rz, r, M.white, { seg: 12, rows: 8 }); S.torus(rx, y + 0.09 + r * 0.2, rz, r * 0.98, 0.006, VX.raw, { rx: Math.PI / 2, seg: 3, n: 8 }); }
      for (const s of [-1, 1]) { const z = s * hz * 0.5, y = roof(hx * 0.25, z); S.prism([[hx * 0.45, z - 0.04], [hx * 0.45, z + 0.04], [-hx * 0.2, z + 0.1], [-hx * 0.2, z - 0.1]], y - 0.01, 0.07, N.mark, { tx: 0.2, tz: 0.4 }); }
      const ax = hx * 0.05, az = hz * 0.1, ay = roof(ax, az); for (let i = 0; i < 4; i++) S.rod([ax, ay, az], [ax - 0.2 + i * 0.1, ay + 0.55 + (i & 1) * 0.2, az + (i - 1.5) * 0.12], 0.005, VX.soot, { seg: 3 }); S.ball(ax, ay, az, 0.02, M.redG, { seg: 5, rows: 3 });
      S.torus(hx - 0.1, 0.21, hz * 0.1, 0.06, 0.016, M.redG, { ry: Math.PI / 2, seg: 3, n: 8 });
      for (const s of [-1, 1]) bk(S, s * hx * 0.5, 0.087, hz - 0.08, 0.2, 0.006, 0.02, N.mark);
    }
  }
  // VGB-END
  // sloped hover sponsons: a dark pod with a raked upper plate, thruster nozzle and a thin underglow
  function vgSkirt(S, len, gap, h, w) {
    for (const s of [-1, 1]) {
      const z = s * gap, o = (dz) => z + s * dz;
      const q = [[-len * 0.5, o(-w * 0.5)], [len * 0.28, o(-w * 0.5)], [len * 0.57, o(w * 0.05)], [len * 0.5, o(w * 0.7)], [-len * 0.46, o(w * 0.7)], [-len * 0.5, o(w * 0.4)]];
      S.prism(q, 0.04, h * 0.5, VX.dark, { tx: 1.02 });
      S.prism(q, 0.04 + h * 0.5, h * 0.55, VX.hullD, { tx: 0.88, tz: 0.55 });
      bk(S, -len * 0.3, 0.024, o(w * 0.12), len * 0.12, 0.016, w * 0.2, M.cyan); bk(S, len * 0.12, 0.024, o(w * 0.12), len * 0.12, 0.016, w * 0.2, M.cyan);
      S.cyl(-len * 0.52, 0.04 + h * 0.4, z + s * w * 0.1, h * 0.3, 0.07, VX.dark, { axis: 'x', seg: 8 }); S.cyl(-len * 0.555, 0.04 + h * 0.4, z + s * w * 0.1, h * 0.2, 0.012, M.cyan, { axis: 'x', seg: 8 });
      S.prism([[len * 0.48, o(w * 0.7)], [len * 0.5, o(w * 0.3)], [len * 0.66, o(w * 0.52)]], 0.04 + h * 0.3, h * 0.3, VX.plate, { tx: 0.8 });
      for (let i = 0; i < 3; i++) bk(S, -len * 0.3 + i * len * 0.14, 0.04 + h * 0.62, o(w * 0.72), len * 0.07, h * 0.2, 0.01, VX.dark);
    }
  }
  const barrelVG = (T, x0, y, z, len, r, brake) => {
    T.cyl(x0 + len / 2, y, z, r, len, M.gun, { axis: 'x', seg: 8 }); T.cyl(x0 + len * 0.22, y, z, r * 1.5, len * 0.3, VX.plate, { axis: 'x', seg: 8 });
    if (brake) { T.cyl(x0 + len - 0.03, y, z, r * 1.6, 0.07, VX.dark, { axis: 'x', seg: 8 }); for (const s of [-1, 1]) bk(T, x0 + len - 0.03, y, z + s * r * 1.5, 0.06, r * 1.4, 0.012, VX.dark); }
    bk(T, x0 + len * 0.55, y + r * 1.05, z, len * 0.5, 0.008, r * 0.5, M.cyan);
  };
  Object.assign(UNIT, {
    m_tank(a) {
      const S = a.body; vgSkirt(S, 0.98, 0.27, 0.16, 0.17);
      S.prism([[-0.47, -0.2], [0.3, -0.22], [0.6, -0.08], [0.6, 0.08], [0.3, 0.22], [-0.47, 0.2]], 0.09, 0.1, VX.dark, { tx: 0.94 });
      S.prism([[-0.46, -0.27], [0.12, -0.29], [0.58, -0.09], [0.58, 0.09], [0.12, 0.29], [-0.46, 0.27]], 0.18, 0.1, VX.hull, { tx: 0.74, tz: 0.68, dx: -0.03 });
      for (const s of [-1, 1]) {
        S.box(-0.06, 0.15, s * 0.325, 0.74, 0.1, 0.045, VX.hullD, { rx: -s * 0.3, b: 0 });
        for (let i = 0; i < 5; i++) bk(S, -0.34 + i * 0.15, 0.17, s * 0.345, 0.11, 0.075, 0.018, VX.tile, { rx: -s * 0.3 });
        bk(S, -0.05, 0.284, s * 0.19, 0.5, 0.012, 0.02, M.team);
        S.cyl(-0.46, 0.19, s * 0.1, 0.035, 0.1, VX.dark, { axis: 'x', seg: 8 }); S.cyl(-0.516, 0.19, s * 0.1, 0.022, 0.012, M.cyan, { axis: 'x', seg: 6 });
        for (let j = 0; j < 3; j++) bk(S, 0.3 + (j & 1) * 0.08, 0.215 - (j & 1) * 0.03, s * (0.06 + (j >> 1) * 0.11 + (j & 1) * 0.02), 0.07, 0.05, 0.07, VX.tile, { rz: -0.5 });
      }
      for (let i = 0; i < 4; i++) bk(S, -0.38 + i * 0.05, 0.284, 0, 0.025, 0.01, 0.3, VX.dark);
      bk(S, 0.54, 0.185, 0, 0.03, 0.02, 0.22, M.redG);
      const T = a.part('turret', [-0.04, 0.27, 0]);
      T.prism([[-0.3, -0.2], [-0.04, -0.24], [0.24, -0.15], [0.34, 0], [0.24, 0.15], [-0.04, 0.24], [-0.3, 0.2]], 0, 0.1, VX.hull, { tx: 0.66, tz: 0.58, dx: 0.03 });
      T.prism([[0.24, -0.1], [0.38, -0.07], [0.38, 0.07], [0.24, 0.1]], 0.02, 0.09, VX.plate, { tx: 0.8 });
      barrelVG(T, 0.3, 0.07, 0, 0.5, 0.022, true);
      for (const s of [-1, 1]) {
        bk(T, 0.12, 0.07, s * 0.155, 0.15, 0.07, 0.02, VX.tile, { rx: s * 0.45 });
        for (let i = 0; i < 3; i++) T.rod([-0.14 + i * 0.045, 0.06, s * 0.2], [-0.11 + i * 0.045, 0.12, s * 0.225], 0.011, VX.dark, { seg: 5 });
      }
      T.box(0.08, 0.1, 0.1, 0.12, 0.045, 0.07, VX.dark); bk(T, 0.142, 0.113, 0.1, 0.01, 0.015, 0.04, M.redG);
      T.cyl(-0.1, 0.1, -0.09, 0.05, 0.03, VX.plate, { seg: 8 }); T.cyl(-0.1, 0.13, -0.09, 0.012, 0.1, VX.dark, { seg: 6 }); T.ball(-0.1, 0.235, -0.09, 0.022, M.cyan, { seg: 6, rows: 4 });
      bk(T, -0.22, 0.1, 0, 0.1, 0.012, 0.2, M.team);
      antenna(T, -0.26, 0.09, 0.12, 0.4); antenna(T, -0.2, 0.09, -0.15, 0.26);
      a.muzzle = [0.76, 0.34];
    },
    m_ifv(a) {
      const S = a.body; vgSkirt(S, 0.96, 0.25, 0.15, 0.14);
      S.prism([[-0.46, -0.23], [0.16, -0.25], [0.5, -0.1], [0.5, 0.1], [0.16, 0.25], [-0.46, 0.23]], 0.12, 0.17, VX.hull, { tx: 0.86, tz: 0.8 });
      S.prism([[-0.42, -0.17], [0.0, -0.19], [0.14, -0.1], [0.14, 0.1], [0.0, 0.19], [-0.42, 0.17]], 0.28, 0.07, VX.hullD, { tx: 0.8, tz: 0.7 });
      S.box(0.27, 0.25, 0, 0.18, 0.03, 0.26, M.glass, { rz: -0.45, b: 0 });
      for (const s of [-1, 1]) {
        bk(S, 0.42, 0.2, s * 0.13, 0.03, 0.018, 0.07, M.redG); bk(S, -0.06, 0.205, s * 0.225, 0.55, 0.012, 0.02, M.team);
        for (let i = 0; i < 3; i++) bk(S, -0.3 + i * 0.15, 0.27, s * 0.18, 0.07, 0.012, 0.008, M.cyan);
        S.box(-0.1, 0.12, s * 0.246, 0.5, 0.09, 0.04, VX.hullD, { rx: -s * 0.25, b: 0 });
        bk(S, -0.22, 0.2, s * 0.25, 0.12, 0.06, 0.03, VX.tile, { rx: -s * 0.25 }); bk(S, -0.02, 0.2, s * 0.25, 0.12, 0.06, 0.03, VX.tile, { rx: -s * 0.25 });
      }
      bk(S, -0.47, 0.2, 0, 0.03, 0.17, 0.3, VX.plate); lights(S, 0.49, 0.2, 0.1);
      const T = a.part('turret', [-0.1, 0.33, 0]);
      T.cyl(0, 0, 0, 0.12, 0.03, VX.dark, { seg: 8 });
      T.prism([[-0.12, -0.11], [0.08, -0.12], [0.16, -0.05], [0.16, 0.05], [0.08, 0.12], [-0.12, 0.11]], 0.03, 0.09, VX.hull, { tx: 0.75, tz: 0.7 });
      for (const s of [-1, 1]) barrelVG(T, 0.1, 0.085, s * 0.045, 0.24, 0.014, true);
      T.box(0.0, 0.07, 0.16, 0.16, 0.07, 0.075, VX.dark); for (let i = 0; i < 3; i++) T.cyl(0.085, 0.085, 0.14 + i * 0.022, 0.009, 0.02, M.redG, { axis: 'x', seg: 6 });
      T.ball(-0.02, 0.135, -0.06, 0.032, VX.dark, { seg: 8, rows: 5 }); T.ball(0.0, 0.135, -0.06, 0.015, M.cyan, { seg: 6, rows: 4 });
      bk(T, -0.08, 0.125, 0, 0.05, 0.01, 0.16, M.team); antenna(T, -0.1, 0.1, 0.09, 0.28);
      a.muzzle = [0.3, 0.41];
    },
    m_mortar(a) {
      const S = a.body; vgSkirt(S, 0.94, 0.26, 0.15, 0.15);
      S.prism([[-0.44, -0.2], [0.3, -0.23], [0.5, -0.1], [0.5, 0.1], [0.3, 0.23], [-0.44, 0.2]], 0.11, 0.14, VX.hull, { tx: 0.85 });
      S.prism([[0.18, -0.17], [0.4, -0.17], [0.48, -0.08], [0.48, 0.08], [0.4, 0.17], [0.18, 0.17]], 0.25, 0.1, VX.hullD, { tx: 0.7, tz: 0.8 });
      bk(S, 0.45, 0.31, 0, 0.03, 0.02, 0.2, M.redG); bk(S, 0.3, 0.355, 0, 0.1, 0.012, 0.18, M.team);
      S.box(-0.17, 0.25, 0, 0.3, 0.07, 0.38, VX.plate);
      for (const s of [-1, 1]) {
        S.rod([-0.3, 0.33, s * 0.1], [0.02, 0.72, s * 0.1], 0.036, M.gun, { seg: 8 });
        S.rod([-0.32, 0.35, s * 0.1], [-0.14, 0.56, s * 0.1], 0.06, VX.plate, { seg: 8 });
        S.rod([-0.17, 0.51, s * 0.1], [-0.14, 0.545, s * 0.1], 0.066, M.team, { seg: 8 });
        S.rod([-0.02, 0.69, s * 0.1], [0.05, 0.755, s * 0.1], 0.052, VX.dark, { seg: 8 }); S.rod([0.04, 0.745, s * 0.1], [0.052, 0.757, s * 0.1], 0.04, M.cyan, { seg: 6 });
        S.rod([-0.08, 0.3, s * 0.2], [-0.12, 0.52, s * 0.13], 0.014, VX.raw);
        for (let i = 0; i < 3; i++) S.cyl(-0.4 + i * 0.07, 0.3, s * 0.18, 0.02, 0.09, VX.dark, { seg: 6 });
        S.box(-0.5, 0.08, s * 0.16, 0.1, 0.17, 0.035, VX.plate, { rz: 0.45, b: 0 });
      }
      S.box(0.3, 0.37, -0.12, 0.05, 0.1, 0.05, VX.dark); S.box(0.3, 0.46, -0.12, 0.1, 0.07, 0.015, VX.plate, { ry: 0.3 }); bk(S, 0.31, 0.47, -0.118, 0.01, 0.03, 0.03, M.cyan);
      lights(S, 0.49, 0.2, 0.12); antenna(S, 0.1, 0.35, 0.16, 0.3);
      a.muzzle = [0.05, 0.75];
    },
    m_mirage(a) {
      const S = a.body;
      S.prism([[-0.5, -0.14], [-0.28, -0.34], [0.2, -0.34], [0.58, -0.06], [0.58, 0.06], [0.2, 0.34], [-0.28, 0.34], [-0.5, 0.14]], 0.06, 0.07, VX.dark, { tx: 0.9 });
      bk(S, -0.04, 0.04, 0, 0.8, 0.02, 0.4, M.violet);
      S.prism([[-0.5, -0.14], [-0.28, -0.33], [0.2, -0.33], [0.58, -0.06], [0.58, 0.06], [0.2, 0.33], [-0.28, 0.33], [-0.5, 0.14]], 0.12, 0.1, VX.hull, { tx: 0.76, tz: 0.55 });
      S.prism([[-0.36, -0.11], [0.1, -0.15], [0.46, 0], [0.1, 0.15], [-0.36, 0.11]], 0.21, 0.06, VX.hullD, { tx: 0.7, tz: 0.5 });
      for (const s of [-1, 1]) {
        S.box(-0.4, 0.2, s * 0.17, 0.26, 0.18, 0.016, VX.plate, { rx: -s * 0.45, ry: s * 0.2, b: 0 });
        bk(S, -0.06, 0.145, s * 0.285, 0.46, 0.012, 0.018, M.team); bk(S, -0.2, 0.17, s * 0.29, 0.22, 0.012, 0.012, M.violet);
        bk(S, 0.5, 0.19, s * 0.04, 0.04, 0.016, 0.03, M.redG);
        S.prism([[0.1, s * 0.29], [0.36, s * 0.14], [0.36, s * 0.1], [0.1, s * 0.25]], 0.13, 0.03, VX.plate, { tx: 0.9 });
      }
      S.prism([[0.54, -0.035], [0.76, 0], [0.54, 0.035]], 0.16, 0.035, VX.plate);
      S.box(0.28, 0.265, 0, 0.3, 0.06, 0.1, VX.plate);
      S.cyl(0.56, 0.3, 0, 0.018, 0.34, M.gun, { axis: 'x', seg: 8 });
      for (let i = 0; i < 3; i++) S.cyl(0.4 + i * 0.07, 0.3, 0, 0.03, 0.022, i === 2 ? M.violet : VX.plate, { axis: 'x', seg: 8 });
      S.box(-0.24, 0.26, 0, 0.14, 0.05, 0.16, VX.dark); bk(S, -0.05, 0.27, 0, 0.2, 0.01, 0.03, M.violet);
      a.muzzle = [0.72, 0.3];
    },
    m_prismtank(a) {
      const S = a.body; vgSkirt(S, 0.92, 0.26, 0.16, 0.16);
      S.prism([[-0.46, -0.25], [0.24, -0.26], [0.5, -0.09], [0.5, 0.09], [0.24, 0.26], [-0.46, 0.25]], 0.11, 0.13, VX.hull, { tx: 0.8, tz: 0.72 });
      for (const s of [-1, 1]) {
        S.box(-0.24, 0.23, s * 0.16, 0.32, 0.09, 0.1, VX.plate); for (let i = 0; i < 4; i++) bk(S, -0.36 + i * 0.07, 0.32, s * 0.16, 0.03, 0.012, 0.08, M.cyan);
        bk(S, 0.0, 0.17, s * 0.255, 0.5, 0.012, 0.02, M.team); bk(S, 0.49, 0.2, s * 0.06, 0.03, 0.02, 0.05, M.redG);
        S.box(0.06, 0.12, s * 0.255, 0.5, 0.09, 0.04, VX.hullD, { rx: -s * 0.3, b: 0 });
      }
      lights(S, 0.5, 0.19, 0.09); S.cyl(-0.46, 0.22, 0, 0.06, 0.08, VX.dark, { axis: 'x', seg: 8 }); S.cyl(-0.5, 0.22, 0, 0.04, 0.012, M.cyan, { axis: 'x', seg: 8 });
      const T = a.part('turret', [-0.04, 0.24, 0]);
      T.cyl(0, 0, 0, 0.2, 0.07, VX.plate, { seg: 8 }); T.cyl(0, 0.07, 0, 0.15, 0.04, VX.hull, { seg: 8 }); bk(T, -0.1, 0.1, 0, 0.1, 0.012, 0.2, M.team);
      for (const s of [-1, 1]) {
        T.rod([-0.06, 0.08, s * 0.13], [0.16, 0.22, s * 0.075], 0.03, VX.plate, { seg: 6 }); T.rod([0.16, 0.22, s * 0.075], [0.34, 0.31, s * 0.03], 0.024, VX.dark, { r2: 0.004, seg: 6 });
        T.rod([-0.08, 0.1, s * 0.07], [0.12, 0.34, s * 0.05], 0.014, VX.dark, { r2: 0.003, seg: 5 });
      }
      T.ico(0.18, 0.28, 0, 0.1, M.cyan, { sx: 1.5, sy: 0.8, sz: 0.8 }); T.ico(0.17, 0.28, 0, 0.05, M.white, { sx: 1.6, sy: 0.7, sz: 0.7 });
      T.cyl(0.0, 0.1, 0, 0.045, 0.1, VX.dark, { seg: 8 }); T.box(-0.04, 0.2, 0, 0.12, 0.012, 0.14, VX.hullD);
      a.muzzle = [0.32, 0.54];
    },
    m_harvester(a) {
      const S = a.body; vgSkirt(S, 1.04, 0.31, 0.18, 0.18);
      S.box(-0.14, 0.14, 0, 0.68, 0.11, 0.5, VX.dark);
      for (const s of [-1, 1]) {
        S.box(-0.16, 0.24, s * 0.265, 0.62, 0.22, 0.045, VX.hull, { rx: -s * 0.14, b: 0 }); bk(S, -0.16, 0.45, s * 0.262, 0.66, 0.035, 0.05, VX.haz);
        for (let i = 0; i < 4; i++) bk(S, -0.4 + i * 0.16, 0.27, s * 0.295, 0.035, 0.18, 0.012, VX.dark); bk(S, -0.16, 0.2, s * 0.3, 0.5, 0.012, 0.02, M.team);
        for (let i = 0; i < 4; i++) bk(S, -0.4 + i * 0.16, 0.455, s * 0.262, 0.05, 0.036, 0.052, VX.soot);
      }
      for (const x of [-0.46, 0.14]) S.box(x, 0.24, 0, 0.045, 0.2, 0.5, VX.hullD);
      for (let i = 0; i < 12; i++) S.ico(-0.38 + hash(i, 4) * 0.46, 0.3 + hash(i, 5) * 0.08, (hash(i, 6) - 0.5) * 0.36, 0.075, i & 1 ? M.ore : M.ore2, { rx: i, ry: i * 2 });
      S.prism([[0.2, -0.22], [0.42, -0.2], [0.52, -0.08], [0.52, 0.08], [0.42, 0.2], [0.2, 0.22]], 0.2, 0.28, VX.hull, { tx: 0.7, tz: 0.78 });
      S.box(0.45, 0.35, 0, 0.03, 0.08, 0.24, M.glass, { rz: 0.28, b: 0 }); bk(S, 0.5, 0.31, 0, 0.02, 0.014, 0.2, M.redG); S.cyl(0.28, 0.48, 0.13, 0.025, 0.05, VX.dark, { seg: 6 }); S.ball(0.28, 0.54, 0.13, 0.03, M.orange, { seg: 6, rows: 4 });
      bk(S, 0.3, 0.485, 0, 0.14, 0.012, 0.2, M.team);
      S.cyl(0.62, 0.11, 0, 0.11, 0.66, VX.dark, { axis: 'z', anim: [4, 0.62, 0.11] });
      for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const an = j * TAU / 5 + i * 0.5; S.box(0.62 + Math.cos(an) * 0.115, 0.11 + Math.sin(an) * 0.115, -0.28 + i * 0.07, 0.04, 0.045, 0.026, M.metal, { b: 0, anim: [4, 0.62, 0.11], rz: an }); }
      for (const s of [-1, 1]) { S.rod([0.45, 0.22, s * 0.34], [0.62, 0.11, s * 0.34], 0.03, VX.plate); S.cyl(0.62, 0.11, s * 0.355, 0.045, 0.03, VX.plate, { axis: 'z', seg: 8 }); }
    },
    m_mcv(a) {
      const S = a.body; vgSkirt(S, 1.5, 0.4, 0.2, 0.2);
      S.box(0, 0.19, 0, 1.45, 0.17, 0.6, VX.dark);
      S.prism([[-0.68, -0.34], [0.2, -0.36], [0.22, 0.36], [-0.68, 0.34]], 0.3, 0.34, VX.hull, { tx: 0.94, tz: 0.9 });
      S.prism([[-0.62, -0.26], [-0.18, -0.26], [-0.18, 0.26], [-0.62, 0.26]], 0.6, 0.2, VX.hullD, { tx: 0.9, tz: 0.85 });
      for (let i = 0; i < 4; i++) bk(S, -0.58 + i * 0.12, 0.8, 0, 0.06, 0.03, 0.46, VX.plate);
      for (const s of [-1, 1]) {
        bk(S, -0.27, 0.47, s * 0.345, 0.7, 0.07, 0.014, M.team); S.rod([-0.1, 0.66, s * 0.27], [0.18, 0.95, s * 0.14], 0.03, VX.haz);
        for (let i = 0; i < 5; i++) bk(S, -0.56 + i * 0.14, 0.34, s * 0.352, 0.05, 0.2, 0.014, VX.plate); bk(S, -0.3, 0.7, s * 0.265, 0.3, 0.1, 0.016, VX.haz); bk(S, -0.3, 0.71, s * 0.268, 0.28, 0.02, 0.012, VX.soot, { rx: 0.3 });
      }
      S.prism([[0.3, -0.34], [0.64, -0.3], [0.8, -0.18], [0.8, 0.18], [0.64, 0.3], [0.3, 0.34]], 0.34, 0.34, VX.hull, { tx: 0.7, tz: 0.78 });
      S.box(0.69, 0.53, 0, 0.04, 0.1, 0.4, M.glass, { rz: 0.3, b: 0 }); bk(S, 0.78, 0.45, 0, 0.02, 0.018, 0.3, M.redG); bk(S, 0.48, 0.67, 0, 0.16, 0.014, 0.4, M.team);
      lights(S, 0.8, 0.4, 0.17); antenna(S, -0.1, 0.8, -0.22, 0.5); S.cyl(0.44, 0.67, 0.14, 0.03, 0.06, VX.dark, { seg: 6 }); S.ball(0.44, 0.74, 0.14, 0.034, M.orange, { seg: 6, rows: 4 });
      const D = a.part('spin', [-0.02, 0.9, 0.18], { speed: 1.6 }); D.cyl(0, -0.1, 0, 0.02, 0.1, VX.dark); D.ball(0, 0.05, 0, 0.14, VX.plate, { half: true, rz: 1.9, sy: 0.4, seg: 10, rows: 6 }); D.rod([0, 0.04, 0], [0.11, 0.08, 0], 0.008, M.cyan);
    },
  });
  Object.assign(UNIT, {
    u_ridgeback(a) {
      const S = a.body;
      for (const s of [-1, 1]) {
        const an = [s < 0 ? 1 : 2, 0, 0.58], z = s * 0.25;
        S.rod([0, 0.6, z], [-0.2, 0.37, z], 0.05, VX.plate, { anim: an, seg: 6 }); S.rod([-0.2, 0.37, z], [0.06, 0.07, z], 0.034, VX.hullD, { anim: an, seg: 6 });
        S.prism([[-0.26, z - 0.05], [-0.14, z - 0.06], [-0.14, z + 0.06], [-0.26, z + 0.05]], 0.3, 0.14, VX.plate, { tx: 0.8, anim: an });
        S.prism([[0.2, z - 0.07], [0.2, z + 0.07], [-0.03, z + 0.08], [-0.03, z - 0.08]], 0, 0.06, VX.dark, { tx: 0.7, anim: an });
        for (const t of [-1, 0, 1]) S.rod([0.2, 0.02, z + t * 0.05], [0.28, 0.0, z + t * 0.06], 0.014, VX.raw, { r2: 0.003, seg: 4, anim: an });
        S.rod([-0.05, 0.55, z], [-0.15, 0.2, z], 0.012, VX.raw, { anim: an, seg: 4 });
      }
      S.prism([[-0.2, -0.18], [0.14, -0.2], [0.2, -0.08], [0.2, 0.08], [0.14, 0.2], [-0.2, 0.18]], 0.5, 0.13, VX.hullD, { tx: 0.85 });
      const T = a.part('turret', [0, 0.65, 0]);
      T.prism([[-0.3, -0.17], [0.0, -0.21], [0.2, -0.12], [0.3, 0], [0.2, 0.12], [0.0, 0.21], [-0.3, 0.17]], 0, 0.2, VX.hull, { tx: 0.62, tz: 0.7, dx: 0.04 });
      T.box(0.26, 0.1, 0, 0.04, 0.035, 0.18, M.redG, { b: 0 }); bk(T, -0.14, 0.2, 0, 0.14, 0.012, 0.24, M.team);
      for (const s of [-1, 1]) {
        T.box(0.0, 0.04, s * 0.22, 0.26, 0.11, 0.07, VX.plate); barrelVG(T, 0.1, 0.09, s * 0.22, 0.46, 0.017, true);
        T.box(-0.1, 0.15, s * 0.22, 0.12, 0.05, 0.07, VX.tile);
      }
      T.rod([0.02, 0.2, 0.0], [0.34, 0.27, 0.0], 0.015, VX.dark, { seg: 5 }); T.cyl(0.36, 0.27, 0, 0.022, 0.03, M.cyan, { axis: 'x', seg: 6 });
      antenna(T, -0.26, 0.18, 0.1, 0.3); hatch(T, -0.05, 0.19, -0.07, 0.05);
      a.muzzle = [0.58, 0.74];
    },
    u_cinder(a) {
      const S = a.body; vgSkirt(S, 1.04, 0.27, 0.15, 0.16);
      S.prism([[-0.48, -0.2], [0.2, -0.24], [0.5, -0.09], [0.5, 0.09], [0.2, 0.24], [-0.48, 0.2]], 0.11, 0.12, VX.hull, { tx: 0.85, tz: 0.78 });
      for (const s of [-1, 1]) {
        S.cyl(-0.28, 0.25, s * 0.17, 0.085, 0.3, VX.soot, { axis: 'x', seg: 10 });
        for (let i = 0; i < 3; i++) S.cyl(-0.38 + i * 0.1, 0.25, s * 0.17, 0.09, 0.022, M.orange, { axis: 'x', seg: 10 });
        S.rod([-0.12, 0.3, s * 0.17], [0.02, 0.3, s * 0.1], 0.016, VX.dark, { seg: 5 });
        bk(S, 0.1, 0.16, s * 0.29, 0.4, 0.012, 0.02, M.team); bk(S, -0.1, 0.145, s * 0.265, 0.45, 0.014, 0.012, M.orange);
        S.box(0.02, 0.1, s * 0.275, 0.7, 0.07, 0.03, VX.hullD, { rx: -s * 0.3, b: 0 });
        S.cyl(-0.5, 0.22, s * 0.07, 0.04, 0.1, VX.dark, { axis: 'x', seg: 8 }); S.cyl(-0.555, 0.22, s * 0.07, 0.027, 0.014, M.orange, { axis: 'x', seg: 8 });
      }
      bk(S, 0.49, 0.17, 0, 0.03, 0.02, 0.22, M.orange);
      const T = a.part('turret', [0.1, 0.23, 0]);
      T.prism([[-0.16, -0.13], [0.02, -0.15], [0.14, -0.08], [0.14, 0.08], [0.02, 0.15], [-0.16, 0.13]], 0, 0.1, VX.hull, { tx: 0.72 }); bk(T, -0.04, 0.1, 0, 0.1, 0.012, 0.16, M.team);
      for (const s of [-1, 1]) {
        T.cyl(0.26, 0.05, s * 0.065, 0.028, 0.3, VX.dark, { axis: 'x', seg: 8 }); T.cyl(0.4, 0.05, s * 0.065, 0.045, 0.06, VX.plate, { axis: 'x', seg: 8 });
        for (const t of [-1, 1]) T.rod([0.42, 0.05 + t * 0.03, s * 0.065], [0.5, 0.05 + t * 0.055, s * 0.065], 0.008, VX.dark, { seg: 4 });
        T.ball(0.435, 0.05, s * 0.065, 0.026, M.orange, { seg: 6, rows: 4 });
      }
      T.box(0.1, 0.1, 0, 0.06, 0.04, 0.1, VX.dark); bk(T, 0.135, 0.115, 0, 0.012, 0.014, 0.07, M.redG);
      a.muzzle = [0.6, 0.28];
    },
    u_aegis(a) {
      const S = a.body; vgSkirt(S, 1.04, 0.3, 0.18, 0.18);
      S.prism([[-0.5, -0.24], [0.28, -0.26], [0.5, -0.1], [0.5, 0.1], [0.28, 0.26], [-0.5, 0.24]], 0.14, 0.15, VX.hull, { tx: 0.86, tz: 0.8 });
      S.prism([[0.1, -0.18], [0.32, -0.15], [0.38, 0], [0.32, 0.15], [0.1, 0.18]], 0.29, 0.1, VX.hullD, { tx: 0.7, tz: 0.75 }); bk(S, 0.36, 0.33, 0, 0.012, 0.03, 0.22, M.redG);
      S.cyl(-0.18, 0.29, 0, 0.22, 0.06, VX.plate, { seg: 8 }); S.cyl(-0.18, 0.35, 0, 0.1, 0.18, VX.dark, { seg: 8 }); for (let i = 0; i < 3; i++) S.cyl(-0.18, 0.38 + i * 0.05, 0, 0.115, 0.012, M.cyan, { seg: 8 });
      for (const s of [-1, 1]) { bk(S, -0.05, 0.255, s * 0.35, 0.7, 0.012, 0.02, M.team); S.rod([-0.45, 0.3, s * 0.2], [-0.2, 0.62, s * 0.07], 0.012, VX.raw); S.box(-0.05, 0.13, s * 0.275, 0.8, 0.09, 0.04, VX.hullD, { rx: -s * 0.3, b: 0 }); }
      const D = a.part('spin', [-0.18, 0.7, 0], { speed: 1.4 });
      D.torus(0, 0, 0, 0.25, 0.022, VX.raw, { rx: Math.PI / 2, seg: 6, n: 24 }); D.torus(0, 0.012, 0, 0.18, 0.01, M.cyan, { rx: Math.PI / 2, seg: 4, n: 20 }); D.ico(0, 0, 0, 0.08, M.cyan, { sy: 0.8 });
      for (let i = 0; i < 4; i++) { const an = i * TAU / 4; D.rod([0, -0.04, 0], [Math.cos(an) * 0.25, 0, Math.sin(an) * 0.25], 0.011, VX.dark, { seg: 4 }); D.box(Math.cos(an) * 0.26, -0.04, Math.sin(an) * 0.26, 0.06, 0.1, 0.05, VX.plate, { ry: -an, b: 0 }); }
      lights(S, 0.51, 0.2, 0.1); a.muzzle = [0.4, 0.5];
    },
  });
  // ---- nation add-ons for the Vanguard hulls above: each nation gets its own silhouette, stowage and markings
  const VG_IDS = /^(m_tank|m_ifv|m_mortar|m_mirage|m_prismtank|m_harvester|m_mcv|u_ridgeback|u_cinder|u_aegis)$/;
  function vanguardDress(a, key, d, n) {
    const S = a.body, N = natMats(n), b = boundsOf(S.G), L = b.x1 - b.x0, W = Math.min(b.z1 - b.z0, 0.9), big = key === 'm_mcv', k = big ? 1.3 : 1;
    const top = (x, z) => topAt(S.G, x, z, 0.1), xr = b.x0 + L * 0.2, ym = (x) => top(x, 0);
    const turret = a.parts.find((p) => p.kind === 'turret'), Tg = turret && shapes(turret.G);
    badge(S, n, xr + 0.12, ym(xr + 0.12), 0, big ? 0.1 : 0.065);
    if (n === 'skarn') { // hill clans: cut-stone cheek wedges, long optic, pennant, rescue-orange panels, rope
      for (const s of [-1, 1]) {
        const x = b.x0 + L * 0.58, z = s * W * 0.3;
        S.prism([[x - 0.12, z - 0.035], [x + 0.1, z - 0.02], [x + 0.14, z + 0.035], [x - 0.1, z + 0.045]], top(x, z) - 0.03, 0.065 * k, SLATE, { tx: 0.6 });
        bk(S, b.x0 + L * 0.3, top(b.x0 + L * 0.3, s * W * 0.34) - 0.01, s * W * 0.37, 0.12 * k, 0.012, 0.03, VX.orange);
      }
      const ox = b.x0 + L * 0.3, oz = -W * 0.3, oy = top(ox, oz) + 0.03;
      S.rod([ox - 0.14, oy, oz], [ox + 0.2, oy + 0.02, oz], 0.016, VX.dark, { seg: 6 }); S.cyl(ox + 0.22, oy + 0.02, oz, 0.024, 0.04, M.cyan, { axis: 'x', seg: 6 }); S.cyl(ox - 0.14, oy, oz, 0.026, 0.05, VX.plate, { axis: 'x', seg: 6 });
      const rx = b.x0 + L * 0.1; S.torus(rx, top(rx, W * 0.15) + 0.02, W * 0.15, 0.045 * k, 0.014, VX.rope, { rx: Math.PI / 2, seg: 5, n: 12 });
      standard(S, n, b.x0 + L * 0.06, top(b.x0 + L * 0.06, W * 0.34) - 0.02, W * 0.34, 0.42 * k);
    } else if (n === 'caldera') { // foundries: blackened heat shields, glowing vents, welding lamp, slag streaks
      for (let i = 0; i < 3; i++) { const x = b.x0 + L * 0.14 + i * 0.05; bk(S, x, top(x, 0) - 0.01, 0, 0.025, 0.13 + i * 0.03, W * 0.3, VX.soot, { rz: -0.25 }); }
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) { const x = b.x0 + L * (0.3 + i * 0.1); bk(S, x, top(x, s * W * 0.3) + 0.002, s * W * 0.3, 0.07, 0.01, 0.03, N.lamp); }
        bk(S, b.x0 + L * 0.5, 0.07, s * (W / 2 + 0.005), L * 0.4, 0.03, 0.01, VX.soot); bk(S, b.x0 + L * 0.5, 0.05, s * (W / 2 + 0.006), L * 0.3, 0.01, 0.01, N.lamp);
        const x = b.x1 - 0.06; bk(S, x, 0.04, s * W * 0.12, 0.02, 0.1, 0.05, VX.soot);
        bk(S, x - 0.02, top(x - 0.05, s * W * 0.22) - 0.015, s * W * 0.22, 0.07, 0.04, 0.012, VX.soot, { rz: 0.2 });
      }
      const sx = b.x0 + L * 0.08; S.cyl(sx, ym(sx) - 0.02, W * 0.18, 0.025, 0.1, VX.soot, { seg: 6 }); S.cyl(sx, ym(sx) + 0.08, W * 0.18, 0.03, 0.012, N.lamp, { seg: 6 });
      const wx = b.x1 - L * 0.3; S.ball(wx, top(wx, W * 0.2) + 0.015, W * 0.2, 0.02, lamp('#ffd070'), { seg: 6, rows: 4 });
    } else if (n === 'norvale') { // northern yards: hazard chevrons, bolted white plates, tool rack, cable drum, shield dome
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) { const x = b.x0 + L * (0.12 + i * 0.07); bk(S, x, top(x, s * W * 0.38) - 0.02, s * W * 0.4, 0.045 * k, 0.012, 0.03, i & 1 ? VX.soot : VX.haz, { ry: 0.5 }); }
        const px = b.x0 + L * 0.55; bk(S, px, top(px, s * W * 0.28) - 0.01, s * W * 0.28, 0.14 * k, 0.014, 0.09, VX.white);
        for (const q of [-1, 1]) S.ball(px + q * 0.05, top(px, s * W * 0.28) + 0.005, s * W * 0.28 + q * 0.03, 0.009, VX.raw, { seg: 4, rows: 3 });
      }
      const dx = b.x0 + L * 0.08; S.cyl(dx, ym(dx) + 0.03, 0, 0.055 * k, 0.1 * k, VX.white, { axis: 'z', seg: 10 }); for (const s of [-1, 1]) S.cyl(dx, ym(dx) + 0.03, s * 0.06 * k, 0.065 * k, 0.012, VX.dark, { axis: 'z', seg: 10 }); S.cyl(dx, ym(dx) + 0.03, 0, 0.035 * k, 0.11 * k, VX.haz, { axis: 'z', seg: 8 });
      const rx = b.x0 + L * 0.36, rz = W * 0.3; for (let i = 0; i < 3; i++) S.rod([rx - 0.1, top(rx, rz) + 0.025 + i * 0.012, rz + (i - 1) * 0.02], [rx + 0.1, top(rx, rz) + 0.025 + i * 0.012, rz + (i - 1) * 0.02], 0.008, i === 1 ? VX.haz : VX.raw, { seg: 4 });
      const ex = b.x0 + L * 0.3; S.ball(ex, ym(ex) + 0.01, 0, 0.06 * k, M.cyan, { half: true, sy: 0.7, seg: 10, rows: 5 }); S.cyl(ex, ym(ex) - 0.01, 0, 0.07 * k, 0.02, VX.white, { seg: 10 });
    } else { // meridian isles: radome, antennas, swept fairings, deck numbers
      const rd = b.x0 + L * 0.18; S.cyl(rd, ym(rd) - 0.01, 0, 0.055 * k, 0.025, VX.dark, { seg: 10 }); S.ball(rd, ym(rd) + 0.015, 0, 0.065 * k, VX.white, { half: true, seg: 10, rows: 6 });
      for (const [f, z, h] of [[0.34, 0.2, 0.34], [0.12, -0.22, 0.26], [0.28, -0.25, 0.4]]) { const x = b.x0 + L * f; S.rod([x, top(x, z * W) - 0.02, z * W], [x - h * 0.15, top(x, z * W) + h, z * W], 0.006, VX.dark); }
      const fx = b.x0 + L * 0.14; bk(S, fx, ym(fx) - 0.01, 0, 0.2 * k, 0.12 * k, 0.012, N.mark, { rz: 0.35 }); bk(S, fx + 0.01, ym(fx) + 0.06, 0, 0.1 * k, 0.05 * k, 0.013, VX.white, { rz: 0.35 });
      for (const s of [-1, 1]) {
        const x = b.x0 + L * 0.5; bk(S, x, top(x, s * W * 0.36) - 0.01, s * W * 0.37, 0.16 * k, 0.012, 0.045, VX.white);
        for (let i = 0; i < 2; i++) { const nx = b.x0 + L * (0.64 + i * 0.07); bk(S, nx, top(nx, s * W * 0.3) + 0.004, s * W * 0.3, 0.024, 0.008, 0.05, VX.white); bk(S, nx + 0.017, top(nx, s * W * 0.3) + 0.004, s * W * 0.3, 0.012, 0.008, 0.02, VX.white); }
        for (let i = 0; i < 4; i++) { const x2 = b.x0 + L * (0.78 + i * 0.045); bk(S, x2, top(x2, s * W * 0.15) - 0.02, s * W * 0.15, 0.025, 0.01, 0.05, i & 1 ? VX.haz : VX.soot, { ry: 0.4 }); }
      }
    }
    bk(S, b.x0 + L * 0.5, 0.02, 0, 0.012, 0.012, 0.012, N.lamp);
  }
  const NO_DRESS = /drone|squid|_sub$|zeppelin|_jet$|eagle|petrel|ridgeback|m_destroyer|m_aegis|m_carrier|_transport|scorpion|dreadnought|^e_(tank|apoc|harvester|mcv|flaktrak|v3|teslatank)$|^u_(ram|dustraider|frost)$/;
  function factionDress(a, id, d) {
    if (d.kind !== 'unit' || (d.cat !== 'vehicle' && d.cat !== 'naval') || NO_DRESS.test(id) || (FAC === 'm' && VG_IDS.test(id))) return;
    const S = a.body, b = boundsOf(S.G);
    const len = b.x1 - b.x0, w = b.z1 - b.z0, xr = b.x0 + len * 0.1, ship = d.cat === 'naval';
    if (FAC === 'e') {
      for (const s of [-1, 1]) {
        const z = s * w * 0.27, y = topAt(S.G, xr, z, 0.2) - 0.05, h = ship ? 0.42 : 0.34;
        S.cyl(xr, y, z, 0.06, h, M.ironD, { r2: 0.05, seg: 8 }); S.cyl(xr, y + h * 0.62, z, 0.068, 0.035, M.rust, { seg: 8 });
        S.cyl(xr, y + h, z, 0.075, 0.045, M.black, { seg: 8 }); S.cyl(xr, y + h + 0.046, z, 0.042, 0.006, M.orange, { seg: 8 });
        for (let i = 0; i < 3; i++) S.cone(b.x0 + len * (0.3 + i * 0.2), 0.2, s * (w / 2 - 0.03), 0.035, 0.12, M.metal, { rx: s * Math.PI / 2 });
        for (let i = 0; i < 7; i++) S.torus(b.x0 + len * 0.18 + i * len * 0.095, 0.15 - Math.sin(i / 6 * Math.PI) * 0.05, s * (w / 2 + 0.012), 0.033, 0.008, M.gun, { rx: i & 1 ? 0.9 : 0, seg: 4, n: 8 });
      }
      for (const z of [-0.3, -0.1, 0.1, 0.3]) S.cone(b.x1 - 0.04, 0.13, z * w, 0.035, 0.15, M.metal, { rz: -Math.PI / 2 });
    } else {
      for (const s of [-1, 1]) {
        const z = s * w * 0.34, y = topAt(S.G, xr + 0.08, z, 0.16) - 0.03;
        S.prism([[xr - 0.02, z - 0.016], [xr + 0.26, z - 0.016], [xr + 0.26, z + 0.016], [xr - 0.02, z + 0.016]], y, ship ? 0.3 : 0.24, M.steelL, { tx: 0.3, tz: 1, dx: -0.15 });
        S.box(xr - 0.06, y + (ship ? 0.3 : 0.24), z, 0.09, 0.022, 0.036, M.cyan, { b: 0 });
        S.box(b.x0 + len * 0.45, 0.1, s * (w / 2 + 0.004), len * 0.62, 0.022, 0.012, M.cyan, { b: 0 });
      }
      S.prism([[b.x1 - 0.14, -w * 0.3], [b.x1 + 0.13, -0.025], [b.x1 + 0.13, 0.025], [b.x1 - 0.14, w * 0.3]], 0.09, 0.09, M.steelL, { tx: 0.6, dx: -0.06 });
    }
  }
  // Vanguard vehicles ride on repulsors instead of tracks and wheels
  function hover(S, len, gap, h, w) {
    for (const s of [-1, 1]) {
      const z = s * gap, o = (dz) => z + s * dz;
      const q = [[-len * 0.52, o(-w * 0.5)], [len * 0.34, o(-w * 0.5)], [len * 0.6, o(0)], [len * 0.4, o(w * 0.72)], [-len * 0.42, o(w * 0.72)], [-len * 0.52, o(w * 0.4)]];
      S.prism(q, 0.05, h * 0.45, M.steelD, { tx: 1.04 });
      S.prism(q, 0.05 + h * 0.45, h * 0.4, M.steelL, { tx: 0.84, tz: 0.66 });
      S.box(-len * 0.02, 0.025, o(w * 0.42), len * 0.82, 0.026, w * 0.34, M.cyan, { b: 0 });
      S.cyl(-len * 0.54, 0.05 + h * 0.45, z, h * 0.3, 0.05, M.gun, { axis: 'x' }); S.cyl(-len * 0.575, 0.05 + h * 0.45, z, h * 0.2, 0.012, M.cyan, { axis: 'x' });
    }
  }
  function repulsors(S, xs, gap, r) {
    for (const x of xs) for (const s of [-1, 1]) {
      const z = s * (gap + 0.03);
      S.cyl(x, 0.05, z, r * 1.05, r * 0.8, M.steelL, { r2: r * 0.8, seg: 16 }); S.torus(x, 0.07, z, r * 1.02, 0.018, M.cyan, { rx: Math.PI / 2, n: 20 });
      S.cyl(x, 0.05 + r * 0.8, z, r * 0.5, 0.02, M.cyan, { seg: 12 }); S.box(x, r * 0.55, s * gap * 0.7, r * 0.7, r * 0.45, gap * 0.6, M.steelD);
    }
  }

  // ---------------------------------------------------------------- nation styling
  // paint patterns live in the shader (picked by idx); the shapes here give each nation its own outline
  const NATION_LOOK = {
    skarn: { idx: 1, lamp: '#b78cff', trim: '#56663f', field: '#e8e4d8', mark: '#3d4a2c' },
    caldera: { idx: 2, lamp: '#ff5a10', trim: '#9c2e14', field: '#1b1512', mark: '#ff8a20' },
    norvale: { idx: 3, lamp: '#4a9dff', trim: '#1d3a78', field: '#1d3a78', mark: '#e0b520' },
    meridian: { idx: 4, lamp: '#28f0d0', trim: '#0e8c86', field: '#f2f6f0', mark: '#0b7a78' },
    varkos: { idx: 5, lamp: '#ff2a18', trim: '#7c1410', field: '#7c1410', mark: '#d8c8a8' },
    ashkar: { idx: 6, lamp: '#ffb020', trim: '#c9933f', field: '#e0b465', mark: '#5a2a10' },
    hollowmere: { idx: 7, lamp: '#8cff20', trim: '#47601c', field: '#1d2b14', mark: '#a8e838' },
    tundrak: { idx: 8, lamp: '#8fe4ff', trim: '#5c6e7a', field: '#262d34', mark: '#8fe4ff' },
  };
  const NM = {};
  const natMats = (n) => NM[n] || (NM[n] = { trim: mat(NATION_LOOK[n].trim, 0.8, 0.05, 0, 0, 5), field: mat(NATION_LOOK[n].field, 0.7, 0.05, 0.08, 0, 5), mark: mat(NATION_LOOK[n].mark, 0.7, 0.05, 0.12, 0, 5), lamp: lamp(NATION_LOOK[n].lamp) });
  const FURD = mat('#6a645a', 1, 0, 0, 0, 5), IVORY = mat('#d8cfb2', 0.6, 0, 0, 0, 5), SNOW = mat('#a9b6bf', 0.9, 0, 0.02, 0, 5), FUR = mat('#c9c2b2', 1, 0, 0, 0, 5), REED = mat('#8a8a3a', 0.95, 0, 0, 0, 5), SLATE = mat('#565c68', 0.9, 0.05, 0, 0, 2);
  // flat badge lying on a deck or roof; r = radius. Every nation has its own outline and symbol.
  function badge(S, n, x, y, z, r) {
    const N = natMats(n), Y = y + 0.008;
    const poly = (pts, m, h, yy) => S.prism(pts.map((p) => [x + p[0] * r, z + p[1] * r]), yy == null ? Y + 0.012 : yy, h || 0.008, m);
    const ring = (k, rot) => Array.from({ length: k }, (_, i) => [Math.cos(i / k * TAU + rot), Math.sin(i / k * TAU + rot)]);
    const plate = { skarn: ring(3, 0), caldera: ring(10, 0), norvale: ring(4, 0), meridian: ring(16, 0), varkos: ring(4, Math.PI / 4), ashkar: ring(12, 0), hollowmere: ring(6, 0), tundrak: ring(8, Math.PI / 8) }[n];
    const k = n === 'skarn' || n === 'norvale' ? 1.3 : 1.08;
    poly(plate.map((p) => [p[0] * k, p[1] * k]), N.field, 0.012, Y);
    if (n === 'skarn') { poly([[0.55, 0], [-0.35, -0.6], [-0.35, 0.05]], N.mark); poly([[0.2, 0.15], [-0.35, -0.1], [-0.35, 0.65]], N.mark); }
    else if (n === 'caldera') { poly([[0.8, 0], [0, -0.42], [-0.6, 0], [0, 0.42]], N.mark); poly([[0.2, -0.55], [-0.2, -0.15], [-0.45, -0.55]], N.mark); poly([[0.2, 0.55], [-0.2, 0.15], [-0.45, 0.55]], N.mark); }
    else if (n === 'norvale') { poly([[1.05, 0], [0, -0.22], [-1.05, 0], [0, 0.22]], N.mark); poly([[0, -1.05], [0.22, 0], [0, 1.05], [-0.22, 0]], N.mark); }
    else if (n === 'meridian') { for (const dx of [-0.42, 0.18]) poly([[dx + 0.5, 0], [dx, -0.75], [dx - 0.05, -0.45], [dx + 0.2, 0], [dx - 0.05, 0.45], [dx, 0.75]], N.mark); }
    else if (n === 'varkos') { poly([[-0.55, -0.5], [0.15, -0.5], [0.15, 0.5], [-0.55, 0.5]], N.mark); for (const q of [-0.38, 0, 0.38]) poly([[0.15, q - 0.13], [0.55, q - 0.13], [0.55, q + 0.13], [0.15, q + 0.13]], N.mark); }
    else if (n === 'ashkar') { poly(ring(8, 0).map((p) => [p[0] * 0.42, p[1] * 0.42]), N.mark); for (let i = 0; i < 6; i++) { const t = i * TAU / 6; poly([[Math.cos(t) * 0.95, Math.sin(t) * 0.95], [Math.cos(t + 0.4) * 0.5, Math.sin(t + 0.4) * 0.5], [Math.cos(t - 0.4) * 0.5, Math.sin(t - 0.4) * 0.5]], N.mark); } }
    else if (n === 'hollowmere') { poly([[0.8, 0], [0.05, -0.48], [-0.4, -0.38], [-0.6, 0], [-0.4, 0.38], [0.05, 0.48]], N.mark); }
    else { for (let i = 0; i < 3; i++) { const t = i * TAU / 6, c = Math.cos(t), s = Math.sin(t); poly([[c * 0.95 - s * 0.12, s * 0.95 + c * 0.12], [-c * 0.95 - s * 0.12, -s * 0.95 + c * 0.12], [-c * 0.95 + s * 0.12, -s * 0.95 - c * 0.12], [c * 0.95 + s * 0.12, s * 0.95 - c * 0.12]], N.mark); } }
  }
  // the roof or deck fitting that gives a nation its outline
  function rig(S, n, x, y, z, k) {
    const N = natMats(n), X = (v) => x + v * k, Y = (v) => y + v * k, Z = (v) => z + v * k;
    const scaled = (o) => (o && o.r2 != null ? Object.assign({}, o, { r2: o.r2 * k }) : o);
    const bx = (a, b, c, sx, sy, sz, m, o) => S.box(X(a), Y(b), Z(c), sx * k, sy * k, sz * k, m, o);
    const rod = (p, q, r, m, o) => S.rod([X(p[0]), Y(p[1]), Z(p[2])], [X(q[0]), Y(q[1]), Z(q[2])], r * k, m, scaled(o));
    const cyl = (a, b, c, r, h, m, o) => S.cyl(X(a), Y(b), Z(c), r * k, h * k, m, scaled(o));
    const ball = (a, b, c, r, m, o) => S.ball(X(a), Y(b), Z(c), r * k, m, Object.assign({ seg: 10, rows: 7 }, o));
    if (n === 'skarn') { // mountain: snow-capped crags and a long-sight mast
      for (const [a, c, r, h] of [[0, 0, 0.12, 0.34], [0.13, 0.08, 0.08, 0.2], [-0.11, -0.08, 0.08, 0.23]]) { cyl(a, -0.02, c, r, h, SLATE, { r2: 0.012, seg: 4 }); cyl(a, h * 0.62 - 0.02, c, r * 0.43, h * 0.4, SNOW, { r2: 0.002, seg: 4 }); }
      rod([-0.06, 0, 0.11], [-0.06, 0.55, 0.11], 0.012, M.gun); bx(-0.04, 0.53, 0.11, 0.14, 0.07, 0.07, N.trim); ball(0.04, 0.565, 0.11, 0.026, N.lamp);
    } else if (n === 'caldera') { // volcanic: an open crucible ringed with black fins
      cyl(0, -0.02, 0, 0.14, 0.13, M.black, { r2: 0.11, seg: 10 }); cyl(0, 0.11, 0, 0.095, 0.014, N.lamp, { seg: 10 });
      for (let i = 0; i < 5; i++) { const t = i * TAU / 5, c = Math.cos(t), s = Math.sin(t); rod([c * 0.12, 0.02, s * 0.12], [c * 0.2, 0.19, s * 0.2], 0.03, N.trim, { r2: 0.02 }); rod([c * 0.2, 0.19, s * 0.2], [c * 0.1, 0.34, s * 0.1], 0.02, M.black, { r2: 0.004 }); }
      ball(0, 0.16, 0, 0.055, lamp('#ffb030'), { sy: 1.5 });
    } else if (n === 'norvale') { // northern yards: a great cog and blue beacons
      rod([0, 0, 0], [0, 0.16, 0], 0.03, M.gun);
      S.torus(X(0), Y(0.27), Z(0), 0.15 * k, 0.035 * k, M.white, { ry: 0.6, seg: 8, n: 20 });
      for (let i = 0; i < 8; i++) { const t = i * TAU / 8, c = Math.cos(t), s = Math.sin(t); bx(c * 0.157, 0.242 + s * 0.19, -c * 0.107, 0.056, 0.056, 0.056, M.white, { ry: 0.6 }); }
      ball(0, 0.27, 0, 0.055, N.lamp); for (const s of [-1, 1]) { rod([-0.14, 0, s * 0.12], [-0.14, 0.2, s * 0.12], 0.02, M.white); ball(-0.14, 0.22, s * 0.12, 0.035, N.lamp); }
    } else if (n === 'meridian') { // island navy: a tall swept sail and life rings
      rod([0.04, 0, 0], [0.04, 0.62, 0], 0.012, M.white);
      S.prism([[X(-0.26), Z(-0.008)], [X(0.03), Z(-0.008)], [X(0.03), Z(0.008)], [X(-0.26), Z(0.008)]], Y(0.12), 0.48 * k, N.mark, { tx: 0.04, tz: 1, dx: 0.13 * k });
      S.prism([[X(0.05), Z(-0.008)], [X(0.22), Z(-0.008)], [X(0.22), Z(0.008)], [X(0.05), Z(0.008)]], Y(0.1), 0.38 * k, N.field, { tx: 0.05, tz: 1, dx: -0.08 * k });
      for (const s of [-1, 1]) S.torus(X(-0.08), Y(0.05), Z(s * 0.14), 0.07 * k, 0.026 * k, M.red, { rx: Math.PI / 2, seg: 6, n: 14 });
      ball(0.04, 0.64, 0, 0.032, N.lamp);
    } else if (n === 'varkos') { // fortress: a battlemented keep
      bx(0, -0.02, 0, 0.26, 0.17, 0.26, SLATE); bx(0, 0.15, 0, 0.31, 0.05, 0.31, N.trim);
      for (const a of [-1, 1]) for (const c of [-1, 1]) bx(a * 0.115, 0.2, c * 0.115, 0.08, 0.11, 0.08, SLATE);
      bx(0.134, 0.03, 0, 0.012, 0.08, 0.05, N.lamp, { b: 0 }); rod([0, 0.2, 0], [0, 0.46, 0], 0.01, M.gun); bx(-0.08, 0.35, 0, 0.15, 0.11, 0.012, N.field, { b: 0 });
    } else if (n === 'ashkar') { // desert: a striped awning and water skins
      for (const a of [-1, 1]) for (const c of [-1, 1]) rod([a * 0.16, -0.02, c * 0.15], [a * 0.16, 0.22 + (a > 0 ? 0.05 : 0), c * 0.15], 0.01, M.wood);
      for (let i = 0; i < 5; i++) bx(-0.152 + i * 0.076, 0.215 + i * 0.012, 0, 0.078, 0.022, 0.38, i & 1 ? N.trim : N.field, { b: 0, rz: 0.15 });
      for (let i = 0; i < 5; i++) S.cone(X(-0.152 + i * 0.076), Y(0.2), Z(0.19), 0.032 * k, 0.07 * k, i & 1 ? N.trim : N.field, { rx: Math.PI, seg: 4 });
      ball(0, 0.06, 0, 0.09, N.trim, { sx: 1.3, sy: 0.7 }); ball(0.16, 0.31, 0.15, 0.028, N.lamp);
    } else if (n === 'hollowmere') { // marsh: glowing chemical flasks and reeds
      for (const [a, c, r, h] of [[0.02, 0.05, 0.085, 0.17], [-0.12, -0.09, 0.065, 0.24], [0.1, -0.11, 0.05, 0.12]]) { cyl(a, -0.02, c, r, h, N.lamp, { seg: 10 }); cyl(a, h - 0.02, c, r * 1.12, 0.035, M.ironD, { seg: 10 }); ball(a, h + 0.015, c, r * 0.6, M.ironD, { half: true }); cyl(a, h * 0.4, c, r * 1.08, 0.02, M.ironD, { seg: 10 }); }
      rod([-0.12, 0.24, -0.09], [0.02, 0.22, 0.05], 0.016, M.rubber);
      for (let i = 0; i < 7; i++) { const t = i * 2.3, c = Math.cos(t) * 0.04, s = Math.sin(t) * 0.04; rod([-0.14 + c, 0, 0.13 + s], [-0.14 + c * 3, 0.24 + (i % 3) * 0.08, 0.13 + s * 3], 0.008, REED, { r2: 0.003 }); }
    } else { // frost: great tusks and shards of ice
      for (const s of [-1, 1]) { const P = [[-0.06, 0, s * 0.11], [0.02, 0.13, s * 0.24], [0.15, 0.24, s * 0.26], [0.27, 0.38, s * 0.17]]; rod(P[0], P[1], 0.048, IVORY, { r2: 0.038 }); rod(P[1], P[2], 0.038, IVORY, { r2: 0.026 }); rod(P[2], P[3], 0.026, IVORY, { r2: 0.002 }); }
      for (const [a, c, h, t] of [[-0.05, 0, 0.34, 0], [-0.13, 0.06, 0.22, 0.45], [-0.1, -0.08, 0.2, -0.5]]) S.cone(X(a), Y(-0.02), Z(c), 0.06 * k, h * k, M.ice, { rx: t, seg: 5 });
    }
  }
  // standard with a shaped cloth: long triangle, twin tail, square, and so on
  function standard(S, n, x, y, z, h) {
    const N = natMats(n), top = y + h;
    S.rod([x, y, z], [x, top, z], 0.018, M.metal); S.ball(x, top + 0.02, z, 0.035, N.lamp, { seg: 8, rows: 6 });
    // flat cloth as a fan from the pole, one face each side
    const cloth = (pts, m, dz) => {
      for (const s of [1, -1]) S.G.face(pts.map((p) => [x + p[0], top - p[1], z + dz + s * 0.008]), [x + 0.15, top - 0.2, z + dz], new THREE.Matrix4(), m);
    };
    const shape = {
      skarn: [[0, 0.02], [0.46, 0.2], [0, 0.4]], caldera: [[0, 0.02], [0.4, 0.02], [0.28, 0.18], [0.44, 0.34], [0.2, 0.3], [0, 0.44]],
      norvale: [[0, 0.02], [0.34, 0.02], [0.34, 0.42], [0, 0.42]], meridian: [[0, 0.02], [0.5, 0.06], [0.36, 0.15], [0.5, 0.24], [0, 0.28]],
      varkos: [[0, 0.02], [0.28, 0.02], [0.28, 0.6], [0.14, 0.5], [0, 0.6]], ashkar: [[0, 0.02], [0.44, 0.1], [0.3, 0.2], [0.52, 0.36], [0, 0.3]],
      hollowmere: [[0, 0.02], [0.3, 0.02], [0.3, 0.3], [0.22, 0.48], [0.16, 0.3], [0.08, 0.44], [0, 0.34]], tundrak: [[0, 0.02], [0.38, 0.02], [0.38, 0.32], [0.19, 0.52], [0, 0.32]],
    }[n];
    cloth(shape, N.field, 0);
    const mk = n === 'norvale' || n === 'varkos' || n === 'hollowmere' ? [[0.13, 0.07], [0.22, 0.17], [0.13, 0.27], [0.04, 0.17]] : [[0.05, 0.12], [0.2, 0.12], [0.2, 0.23], [0.05, 0.23]];
    for (const dz of [0.012, -0.012]) cloth(mk, N.mark, dz);
  }
  // the owner's colours, large enough to read over any paint
  function teamFlag(S, x, y, z, h, k) { k = k || 1; S.rod([x, y, z], [x, y + h, z], 0.018, M.metal); S.ball(x, y + h, z, 0.03, M.brass); S.box(x + 0.24 * k, y + h - 0.32 * k, z, 0.46 * k, 0.3 * k, 0.014, M.team, { b: 0 }); }
  // Iron Dominion ground vehicles: each ember nation bolts its own character onto the same hull
  function emberVehDress(S, a, n, b, d, key) {
    if (FAC !== 'e' || d.cat !== 'vehicle' || key === 'e_drone') return false;
    const N = natMats(n), len = b.x1 - b.x0, w = b.z1 - b.z0, k = clamp(len / 1.1, 0.7, 1.3), T = (x, z, f) => topAt(S.G, x, z, f || 0.15);
    const xr = b.x0 + len * 0.16, xm = b.x0 + len * 0.45, xf = b.x0 + len * 0.7, hz = w * 0.5;
    if (n === 'varkos') { // fortress state: battlemented roofs, masonry slabs, banner, portcullis nose
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = b.x0 + len * (0.22 + i * 0.09); S.box(x, T(x, s * hz * 0.52) - 0.01, s * hz * 0.52, 0.045 * k, 0.055 * k, 0.045 * k, i & 1 ? SLATE : N.trim, { b: 0 }); }
      for (let i = 0; i < 4; i++) { const x = b.x0 + len * (0.3 + i * 0.1); S.box(x, T(x, 0) - 0.005, 0, 0.012, 0.012, w * 0.36, SLATE, { b: 0 }); }
      S.box(b.x1 - 0.12 * len, T(b.x1 - 0.12 * len, 0) - 0.01, 0, 0.1 * len, 0.03, w * 0.4, N.trim, { b: 0 });
      for (const z of [-0.12, -0.06, 0, 0.06, 0.12]) S.rod([b.x1 - 0.02, 0.1, z * w * 1.4], [b.x1 - 0.02, 0.22 * k, z * w * 1.4], 0.008, M.gun);
      standard(S, n, xr, T(xr, hz * 0.4) - 0.02, hz * 0.4, 0.5 * k); eChain(S, [b.x1 - 0.06, 0.2, -hz * 0.4], [b.x1 - 0.06, 0.2, hz * 0.4], 0.05);
      S.torus(b.x1 - 0.05, 0.14, 0, 0.035, 0.008, M.metal, { ry: Math.PI / 2, seg: 5, n: 10 });
    } else if (n === 'ashkar') { // desert raiders: jury-rigged plates, spare tyres, fuel, cloth, trophies
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = b.x0 + len * (0.34 + i * 0.17); S.box(x, 0.12 + (i & 1) * 0.04, s * (hz + 0.01), 0.15 * k, 0.15 * k, 0.014, i === 1 ? M.rust : i === 2 ? N.trim : M.tan, { b: 0, rx: s * (i - 1) * 0.12, ry: (i - 1) * 0.09 }); }
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const x = b.x0 + len * (0.3 + i * 0.17); S.box(x, 0.2 + (i & 1) * 0.02, s * (hz + 0.027), 0.02, 0.012, 0.02, M.brass, { b: 0 }); }
      S.torus(xr + 0.04, T(xr, 0) + 0.075 * k, 0, 0.075 * k, 0.03 * k, M.rubber, { ry: Math.PI / 2, seg: 7, n: 14 }); S.cyl(xr + 0.04, T(xr, 0) + 0.075 * k, 0, 0.03 * k, 0.03, M.metal, { axis: 'x', seg: 6 });
      for (const s of [-1, 1]) { const x = b.x0 + len * 0.06; S.box(x, 0.2, s * hz * 0.7, 0.06, 0.1, 0.045, s > 0 ? M.olive : M.rust, { b: 0 }); }
      for (let i = 0; i < 3; i++) S.rod([xm - 0.1 + i * 0.1, T(xm, 0) - 0.02, -hz * 0.5], [xm - 0.1 + i * 0.1, T(xm, 0) - 0.02, hz * 0.5], 0.007, N.field);
      S.prism([[xm - 0.14, -hz * 0.4], [xm + 0.06, -hz * 0.5], [xm + 0.1, hz * 0.45], [xm - 0.12, hz * 0.4]], T(xm, 0) - 0.015, 0.02, N.field, { tx: 0.8 });
      const tx = b.x1 - 0.1 * len; S.ball(tx, T(tx, 0) + 0.035, 0, 0.032, IVORY, { sy: 1.1, seg: 7, rows: 5 }); S.box(tx + 0.02, T(tx, 0) + 0.002, 0, 0.03, 0.016, 0.034, IVORY, { b: 0 }); eSlit(S, tx + 0.045, T(tx, 0) + 0.04, 0.012, 0.004, 0.008, 0.01); eSlit(S, tx + 0.045, T(tx, 0) + 0.04, -0.012, 0.004, 0.008, 0.01);
      standard(S, n, xr - 0.02, T(xr, -hz * 0.5) - 0.02, -hz * 0.5, 0.46 * k);
    } else if (n === 'hollowmere') { // marsh chemists: chemical tanks, hoses, rusted pipework, nets and moss
      for (const s of [-1, 1]) { const z = s * hz * 0.38, y = T(xr + 0.08, z) - 0.01; S.cyl(xr + 0.08, y + 0.06 * k, z, 0.068 * k, 0.32 * k, N.lamp, { axis: 'x', seg: 8 }); for (const t of [-0.12, -0.04, 0.04, 0.12]) S.cyl(xr + 0.08 + t * k, y + 0.06 * k, z, 0.074 * k, 0.03 * k, M.ironD, { axis: 'x', seg: 8 }); S.cyl(xr + 0.08, y + 0.108 * k, z, 0.02 * k, 0.04, N.lamp, { seg: 6 }); S.rod([xr + 0.22 * k, y + 0.06, z], [xm, T(xm, z * 0.6) + 0.01, z * 0.5], 0.012, M.rubber, { seg: 4 }); }
      S.rod([b.x0 + len * 0.1, 0.22 * k, -hz], [b.x0 + len * 0.1, 0.22 * k, hz], 0.01, M.rust); for (let i = 0; i < 3; i++) S.rod([b.x0 + len * (0.25 + i * 0.2), 0.18 * k, hz + 0.03], [b.x0 + len * (0.33 + i * 0.2), 0.18 * k, hz + 0.03], 0.016, M.rust);
      for (let i = 0; i < 7; i++) { const x = xm - 0.2 + i * 0.07, z = (hash(i, 31) - 0.5) * hz * 1.2; S.rod([x, T(x, z) + 0.02, z], [x + 0.03, T(x, z) - 0.04, z + (z > 0 ? 0.1 : -0.1)], 0.005, REED); }
      for (let i = 0; i < 5; i++) { const x = b.x0 + len * (0.25 + hash(i, 33) * 0.5), z = (hash(i, 34) - 0.5) * hz * 1.4; S.box(x, T(x, z) - 0.008, z, 0.07 + hash(i, 35) * 0.05, 0.016, 0.06, i & 1 ? M.leaf : M.leaf2, { b: 0, ry: i }); }
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) S.box(b.x0 + len * (0.35 + i * 0.2), 0.06, s * (hz + 0.018), 0.012, 0.16 * k, 0.008, N.mark, { b: 0 });
      S.cone(b.x1 - 0.02, 0.2, 0, 0.03, 0.14, N.lamp, { rz: -Math.PI / 2, seg: 5 });
    } else { // tundrak: iron of the frozen coast: snow, rime, furs, chained plates
      for (const s of [-1, 1]) { S.box(xm, T(xm, s * hz * 0.45) - 0.012, s * hz * 0.45, len * 0.4, 0.022, 0.06, SNOW, { b: 0 }); S.box(xr + 0.1, T(xr + 0.1, s * hz * 0.3) - 0.01, s * hz * 0.3, 0.1, 0.025, 0.06, FURD, { b: 0 }); for (let i = 0; i < 6; i++) S.cone(b.x0 + len * (0.2 + i * 0.13), 0.1, s * (hz + 0.005), 0.012 * k, (0.05 + hash(i, 41) * 0.06) * k, M.ice, { rx: Math.PI, seg: 4 }); }
      S.box(xr + 0.16, T(xr + 0.16, 0) - 0.015, 0, 0.16 * k, 0.03, w * 0.34, FURD, { b: 0 }); S.box(xr + 0.16, T(xr + 0.16, 0) + 0.02, 0, 0.14 * k, 0.01, w * 0.3, SNOW, { b: 0 });
      S.box(xf, T(xf, 0) - 0.01, 0, 0.14 * k, 0.03, w * 0.42, M.ironD, { b: 0 }); S.rod([xf - 0.06, T(xf, 0) + 0.02, -w * 0.2], [xf + 0.06, T(xf, 0) + 0.02, w * 0.2], 0.007, M.gun); S.rod([xf - 0.06, T(xf, 0) + 0.02, w * 0.2], [xf + 0.06, T(xf, 0) + 0.02, -w * 0.2], 0.007, M.gun);
      for (const s of [-1, 1]) { const x = b.x0 + len * 0.08; S.cyl(x, T(x, s * hz * 0.3) - 0.01, s * hz * 0.3, 0.04, 0.04, SNOW, { seg: 8 }); }
      S.cone(b.x1 - 0.03, 0.18, 0, 0.03, 0.12, M.ice, { rz: -Math.PI / 2, seg: 5 });
      standard(S, n, xr - 0.02, T(xr, hz * 0.45) - 0.02, hz * 0.45, 0.46 * k);
    }
    // the owner's colours on the side skirts
    for (const s of [-1, 1]) S.box(0.02, topAt(S.G, 0.02, s * b.z1 * 0.7, 0.1) - 0.004, s * b.z1 * 0.7, 0.16, 0.02, 0.045, M.team, { b: 0 });
    return true;
  }
  // per-nation hardware for aircraft and ships: markings, vents, tanks, spikes, hazard stripes, deck numbers
  const HULLNO = { m_jet: '31', m_eagle: '08', u_petrel: '42', m_destroyer: '63', m_aegis: '12', m_carrier: '01', m_transport: '77', e_transport: '77' };
  const RESCUE = mat('#c8561a', 0.7, 0.1, 0, 0, 5), CHEM = mat('#4a5a2a', 0.6, 0.4, 0, 0, 5);
  function airSeaDress(S, n, d, key) {
    const N = natMats(n), b = boundsOf(S.G), L = b.x1 - b.x0, W = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, air = d.cat === 'air', big = L > 1.9;
    const T = (x, z) => topAt(S.G, x, z, 0.08), zep = key === 'e_zeppelin', sub = /_sub$|squid/.test(key);
    if (sub) return;
    const zs = zep ? W * 0.0 : W * 0.3, flag = (x, z, h, m) => { const y = T(x, z); S.rod([x, y, z], [x, y + h, z], 0.007, M.black); S.box(x - 0.09, y + h * 0.55, z, 0.1, h * 0.35, 0.006, m, { b: 0, anim: [5, 0, 0] }); };
    const line = (k, x0, x1, z, fn) => { for (let i = 0; i < k; i++) { const x = x0 + (x1 - x0) * (k === 1 ? 0.5 : i / (k - 1)); fn(x, z, i); } };
    if (n === 'skarn') {
      for (const s of [-1, 1]) line(3, cx - L * 0.28, cx - L * 0.02, s * W * 0.36, (x, z) => S.box(x, T(x, z) + 0.003, z, 0.1, 0.006, 0.05, RESCUE, { b: 0 }));
      if (!zep) flag(cx - L * 0.3, 0, air ? 0.2 : 0.26, N.mark);
      if (!air) for (const s of [-1, 1]) S.torus(cx - L * 0.1, T(cx - L * 0.1, s * W * 0.3) + 0.01, s * W * 0.3, 0.035, 0.01, M.tan, { rx: Math.PI / 2, n: 10, seg: 4 });
    } else if (n === 'caldera') {
      for (const s of [-1, 1]) line(5, cx - L * 0.32, cx + L * 0.1, s * W * 0.2, (x, z) => S.box(x, T(x, z) + 0.003, z, 0.06, 0.006, 0.014, M.orange, { b: 0 }));
      line(3, cx - L * 0.35, cx - L * 0.15, 0, (x, z) => S.box(x, T(x, z) + 0.003, z, 0.1, 0.012, 0.1, M.black, { b: 0 }));
      if (!air) for (const s of [-1, 1]) line(6, b.x0 + L * 0.25, b.x1 - L * 0.25, s * (b.z1 - 0.004), (x, z, i) => S.box(x, 0.075, z, 0.05, 0.026, 0.01, M.orange, { b: 0 }));
    } else if (n === 'norvale') {
      for (const s of [-1, 1]) line(8, cx - L * 0.3, cx + L * 0.1, s * W * 0.4, (x, z, i) => S.box(x, T(x, z) + 0.003, z, 0.05, 0.006, 0.026, i & 1 ? M.black : M.yellow, { b: 0 }));
      if (!zep) { const x = cx - L * 0.3, z0 = -zs; S.cyl(x, T(x, z0), z0, 0.03, 0.05, M.white, { seg: 8 }); S.ball(x, T(x, 0) + 0.06, 0, 0.022, N.lamp, { seg: 6, rows: 4 }); }
    } else if (n === 'meridian') {
      const no = HULLNO[key] || '19', h = air ? 0.075 : big ? 0.2 : 0.11, x = cx - L * (air ? 0.2 : big ? 0.42 : 0.3);
      digits(S, no, x, T(x, -W * 0.28) + 0.004, -W * 0.28, h, M.white);
      if (!zep) { const rx = cx - L * (air ? 0.34 : 0.1); S.ball(rx, T(rx, W * 0.0) + 0.0, 0, air ? 0.028 : 0.05, M.white, { half: true, sy: 0.9, seg: 10, rows: 5 }); }
      if (!air) for (const s of [-1, 1]) S.torus(cx + L * 0.2, T(cx + L * 0.2, s * W * 0.3) + 0.012, s * W * 0.3, 0.04, 0.012, M.red, { rx: Math.PI / 2, seg: 5, n: 12 });
    } else if (n === 'varkos') {
      for (const s of [-1, 1]) line(7, cx - L * 0.3, cx + L * 0.3, s * W * (zep ? 0.0 : 0.45), (x, z) => { if (zep && s < 0) return; S.cone(x, T(x, z) - 0.01, z, 0.016, 0.07, M.metal, { seg: 4 }); });
      if (!zep) flag(cx + L * 0.08, 0, air ? 0.2 : 0.3, N.trim);
    } else if (n === 'ashkar') {
      for (const s of [-1, 1]) { const x = cx - L * 0.15; S.box(x, T(x, s * W * 0.3) + 0.004, s * W * 0.3, 0.12, 0.012, 0.07, M.tan, { b: 0, ry: s * 0.3 }); S.box(x + 0.14, T(x + 0.14, s * W * 0.28), s * W * 0.28, 0.04, 0.05, 0.03, M.red, { b: 0 }); }
      if (!air) for (const s of [-1, 1]) { const x = cx + L * 0.06; S.torus(x, T(x, s * W * 0.38) + 0.03, s * W * 0.38, 0.05, 0.02, M.rubber, { rx: Math.PI / 2, seg: 6, n: 12 }); }
      if (!zep) flag(cx - L * 0.3, 0, air ? 0.2 : 0.28, N.field);
    } else if (n === 'hollowmere') {
      const x = cx - L * 0.15;
      for (const s of [-1, 1]) { const z = s * W * 0.22, y = T(x, z); S.cyl(x, y, z, 0.04, 0.09, CHEM, { seg: 8 }); S.ball(x, y + 0.09, z, 0.04, N.lamp, { seg: 7, rows: 5, half: true }); S.rod([x, y + 0.07, z], [x + 0.14, y + 0.02, z * 0.4], 0.008, M.rubber); }
      if (!air) line(4, b.x0 + L * 0.3, b.x1 - L * 0.3, W * 0.42, (x, z) => S.rod([x, T(x, z), z], [x + 0.03, T(x, z) + 0.14, z - 0.02], 0.005, REED, { r2: 0.002 }));
    } else if (n === 'tundrak') {
      for (const s of [-1, 1]) line(5, cx - L * 0.3, cx + L * 0.2, s * W * (zep ? 0.0 : 0.36), (x, z) => { if (zep && s < 0) return; S.box(x, T(x, z) + 0.002, z, 0.09, 0.012, 0.04, SNOW, { b: 0 }); S.cone(x, T(x, z) - 0.05, z + s * 0.02, 0.014, 0.06, M.ice, { rx: Math.PI, seg: 4 }); });
    }
  }
  // Iron Dominion nation architecture on every building 2x2 and larger: each nation builds in its own idiom
  const ETENT = mat('#a98a52', 0.95, 0, 0, 0, 3), ETENT2 = mat('#8a4a2c', 0.95, 0, 0, 0, 3), ETENT3 = mat('#c2a26a', 0.95, 0, 0, 0, 3), EMOSS = mat('#3d4a1c', 1, 0, 0, 0, 5), EPLANK = mat('#4a3a26', 0.95, 0, 0, 0, 6), EPUDDLE = mat('#1b2a24', 0.12, 0.5, 0, 0, 5), ESTONE = mat('#5d5a54', 0.96, 0, 0, 0, 1), ECAP = mat('#6a1812', 0.7, 0.3, 0, 0, 5);
  function emberNation(S, n, w, d) {
    const hx = w / 2, hz = d / 2, N = natMats(n);
    if (n === 'varkos') { // fortress state: round stone bastions with crenels and iron-plated roofs, heraldic banners
      for (const [sx, sz, r, hh] of [[-1, 1, 0.21, 0.62], [1, 1, 0.21, 0.62], [-1, -1, 0.17, 0.5], [1, -1, 0.17, 0.5]]) {
        const x = sx * (hx - 0.12), z = sz * (hz - 0.12);
        S.cyl(x, 0.06, z, r, hh, ESTONE, { r2: r * 0.9, seg: 10 }); S.cyl(x, 0.06 + hh, z, r * 1.18, 0.06, M.ironD, { seg: 10 }); eCrenel(S, x, 0.12 + hh, z, r * 1.08, 8, ESTONE);
        S.cone(x, 0.18 + hh, z, r * 0.9, 0.3, ECAP, { seg: 10 }); S.box(x + sx * 0.0, 0.06 + hh * 0.6, z + sz * r * 0.92, 0.04, 0.12, 0.02, M.orange, { b: 0 });
      }
      for (const s of [-1, 1]) { S.rod([s * (hx * 0.45), 0.06, hz - 0.1], [s * (hx * 0.45), 1.0, hz - 0.1], 0.018, M.ironD, { seg: 4 }); S.rod([s * (hx * 0.45), 0.96, hz - 0.1], [s * (hx * 0.45) + 0.2, 0.96, hz - 0.1], 0.012, M.ironD, { seg: 3 }); eBanner(S, s * (hx * 0.45) + 0.1, 0.58, hz - 0.1, 0.17, 0.38); }
      for (let i = 0; i < 6; i++) S.box(-hx + 0.6 + i * (w - 1.2) / 5, 0.07, -hz + 0.1, 0.2, 0.12, 0.08, ESTONE, { b: 0 });
    } else if (n === 'ashkar') { // desert raiders: patched canvas awnings, lashed spares, scrap armour, tattered flag
      const awn = (x, z, ww, dd, rz, ry, m) => { S.box(x, 0.5, z, ww, 0.025, dd, m, { rz, ry, b: 0 }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.rod([x + sx * ww * 0.42, 0.07, z + sz * dd * 0.45], [x + sx * ww * 0.45, 0.46 + (rz > 0 ? sx * -0.08 : sx * 0.08), z + sz * dd * 0.45], 0.012, M.wood, { seg: 4 }); S.box(x + 0.05, 0.512, z - 0.08, ww * 0.35, 0.012, dd * 0.4, ETENT2, { rz, ry, b: 0 }); };
      awn(-hx + 0.28, -0.1, 0.5, d * 0.45, 0.28, 0, ETENT); awn(hx * 0.45, hz - 0.2, w * 0.3, 0.36, -0.12, 0, ETENT3);
      for (let i = 0; i < 4; i++) S.cyl(hx - 0.32, 0.08 + i * 0.07, hz * 0.2, 0.1, 0.065, M.rubber, { seg: 10 }); S.cyl(hx - 0.32, 0.08, hz * 0.2, 0.05, 0.3, M.metal, { seg: 6 });
      for (let i = 0; i < 6; i++) S.box(-hx + 0.45 + (i % 3) * 0.1, 0.08 + (i >> 1) * 0.09, hz - 0.26, 0.08, 0.09, 0.05, i & 1 ? M.redG : M.olive, { b: 0 });
      for (let i = 0; i < 7; i++) { const px = (hash(i, w, 71) - 0.5) * (w - 0.8), pz = (hash(i, d, 72) - 0.5) * (d - 0.8), y = topAt(S.G, px, pz, 0.1); S.box(px, y + 0.003, pz, 0.14 + hash(i, 1, 73) * 0.2, 0.012, 0.12 + hash(i, 2, 74) * 0.14, i % 3 === 0 ? M.tan : i % 3 === 1 ? M.rust : M.ironL, { ry: i * 1.3, b: 0 }); }
      S.rod([hx - 0.1, 0.06, -hz + 0.1], [hx - 0.1, 1.7, -hz + 0.1], 0.02, M.wood, { seg: 4 }); S.rod([hx - 0.1, 1.55, -hz + 0.1], [hx - 0.45, 1.6, -hz + 0.1], 0.012, M.wood, { seg: 3 });
      S.box(hx - 0.28, 1.4, -hz + 0.1, 0.34, 0.28, 0.01, N.field, { b: 0, anim: [5, 0, 0] }); S.cone(hx - 0.1, 1.7, -hz + 0.1, 0.03, 0.1, EBONE, { seg: 4 });
      for (let i = 0; i < 4; i++) S.ico(-hx + 0.15 + hash(i, 1, 75) * (w - 0.3), 0.04, hz - 0.12 - hash(i, 2, 76) * 0.2, 0.14, M.tan, { sy: 0.35, rx: i });
    } else if (n === 'hollowmere') { // marsh covens: stilted walkway and lab pod, chemical tanks with hoses, reeds, moss and puddles
      for (const sx of [-1, 1]) for (const z of [hz - 0.45, hz - 0.15]) S.rod([sx * (w * 0.3), 0.04, z], [sx * (w * 0.3), 0.26, z], 0.018, M.wood, { seg: 4 });
      S.box(0, 0.26, hz - 0.3, w * 0.62, 0.03, 0.34, EPLANK, { b: 0 }); for (let i = 0; i < 6; i++) S.box(-w * 0.3 + i * w * 0.12, 0.285, hz - 0.3, 0.012, 0.01, 0.34, M.black, { b: 0 });
      S.rod([-w * 0.3, 0.3, hz - 0.14], [w * 0.3, 0.3, hz - 0.14], 0.012, M.rust, { seg: 3 });
      const px = hx - 0.35, pz = -hz + 0.4;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.rod([px + sx * 0.17, 0.04, pz + sz * 0.17], [px + sx * 0.15, 0.78, pz + sz * 0.15], 0.018, EPLANK, { seg: 4 });
      S.box(px, 0.78, pz, 0.42, 0.26, 0.42, M.olive, { b: 0.03 }); S.box(px, 1.04, pz, 0.48, 0.04, 0.48, M.rust, { b: 0 }); S.box(px, 0.86, pz + 0.215, 0.24, 0.1, 0.01, M.green, { b: 0 }); S.rod([px - 0.2, 0.04, pz + 0.3], [px - 0.2, 0.78, pz + 0.18], 0.01, M.wood, { seg: 3 });
      for (let i = 0; i < 3; i++) { const tx = -hx + 0.3 + i * 0.2, tz = hz - 0.55; S.cyl(tx, 0.06, tz, 0.08, 0.34, CHEM, { seg: 8 }); S.cyl(tx, 0.4, tz, 0.07, 0.025, M.green, { seg: 8 }); S.cyl(tx, 0.08, tz, 0.09, 0.03, M.gun, { seg: 8 }); }
      S.rod([-hx + 0.3, 0.38, hz - 0.55], [-hx + 0.1, 0.45, hz - 0.1], 0.012, M.rubber, { seg: 3 }); S.rod([-hx + 0.5, 0.38, hz - 0.55], [-hx + 0.7, 0.2, hz - 0.2], 0.012, M.rubber, { seg: 3 });
      for (let k = 0; k < 4; k++) { const rx = k < 2 ? -hx + 0.1 + k * 0.1 : hx - 0.12 - (k - 2) * 0.1, rz = -hz * 0.1 + k * 0.1; for (let j = 0; j < 4; j++) S.cone(rx + (j - 1.5) * 0.025, 0.05, rz + (j & 1) * 0.03, 0.008, 0.4 + (j % 3) * 0.12, REED, { seg: 3, rz: (j - 1.5) * 0.08 }); }
      for (let i = 0; i < 5; i++) { const px2 = (hash(i, w, 81) - 0.5) * (w - 0.9), pz2 = (hash(i, d, 82) - 0.5) * (d - 0.9); S.ico(px2, topAt(S.G, px2, pz2, 0.1) + 0.005, pz2, 0.1 + hash(i, 3, 83) * 0.09, EMOSS, { sy: 0.3, rx: i }); }
      for (let i = 0; i < 3; i++) S.cyl(-hx * 0.2 + i * 0.5, 0.062, -hz + 0.35 + (i & 1) * 0.25, 0.2 + i * 0.04, 0.006, EPUDDLE, { seg: 8 });
    } else if (n === 'tundrak') { // frozen coast: snow caps, icicles, drifts, frosted rims
      for (let gx = -hx + 0.3; gx < hx - 0.2; gx += 0.34) for (let gz = -hz + 0.3; gz < hz - 0.2; gz += 0.34) {
        const px = gx + (hash(gx * 9, gz * 9, 91) - 0.5) * 0.1, pz = gz + (hash(gx * 9, gz * 9, 92) - 0.5) * 0.1, y = topAt(S.G, px, pz, 0);
        if (y > 0.4 && y < 1.7 && hash(gx * 7, gz * 7, 93) > 0.3) S.box(px, y, pz, 0.2 + hash(px * 9, pz * 9, 94) * 0.14, 0.04, 0.2 + hash(px * 9, pz * 9, 95) * 0.14, SNOW, { b: 0 });
      }
      for (let i = 0; i < 9; i++) { const x = -hx * 0.8 + i * hx * 1.6 / 8, y = topAt(S.G, x, hz * 0.88, 0.2); S.cone(x, y - 0.1, hz * 0.88, 0.018, 0.1 + hash(i, 5, 96) * 0.08, M.ice, { rx: Math.PI, seg: 4 }); }
      for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1], [0, 1]]) S.ball(sx * (hx - 0.18), 0.06, sz * (hz - 0.2), 0.22, SNOW, { half: true, sy: 0.45, seg: 8, rows: 4 });
      S.box(0, 0.062, hz - 0.03, w - 0.3, 0.012, 0.05, SNOW, { b: 0 }); for (const s of [-1, 1]) S.box(s * (hx - 0.03), 0.062, 0, 0.05, 0.012, d - 0.3, SNOW, { b: 0 });
      S.rod([-hx + 0.3, 0.55, -hz + 0.02], [hx - 0.3, 0.55, -hz + 0.02], 0.025, M.ice, { seg: 4 }); S.rod([-hx + 0.3, 0.4, -hz + 0.02], [hx - 0.3, 0.4, -hz + 0.02], 0.02, M.ice, { seg: 4 });
      for (let i = 0; i < 5; i++) S.cone(hx - 0.3 + (hash(i, 1, 97) - 0.5) * 0.4, 0.06, hz - 0.35 + (hash(i, 2, 98) - 0.5) * 0.3, 0.035, 0.18 + hash(i, 3, 99) * 0.12, M.ice, { seg: 4, rz: (i - 2) * 0.08 });
    }
  }
  function nationDress(a, key, d, n) {
    const N = natMats(n), S = a.body;
    if (key.startsWith('wallpost')) { const y = FAC === 'e' ? 0.86 : 0.6; S.box(0, y, 0, 0.14, 0.05, 0.14, N.trim); S.ball(0, y + 0.08, 0, 0.045, N.lamp, { seg: 8, rows: 6 }); return; }
    if (!d || d.champion) return;
    if (d.kind === 'unit') {
      if (d.cat === 'air' || d.cat === 'naval') airSeaDress(S, n, d, key);
      if (FAC === 'm' && VG_IDS.test(key)) { vanguardDress(a, key, d, n); return; }
      const air = d.cat === 'air', turret = a.parts.find((p) => p.kind === 'turret'), b = boundsOf(S.G);
      if (turret) {
        const tb = boundsOf(turret.G), x = tb.x0 * 0.3, r = clamp((tb.z1 - tb.z0) * 0.27, 0.085, 0.16);
        badge(shapes(turret.G), n, x, topAt(turret.G, x, 0, 0.1), 0, r);
      } else if (!air) badge(S, n, 0.02, topAt(S.G, 0.02, 0, 0.2), 0, 0.14);
      if (air) {
        const zep = key === 'e_zeppelin', x = zep ? 0.3 : -0.14, z = zep ? 0 : (b.z1 - b.z0) * 0.28;
        for (const s of zep ? [1] : [-1, 1]) badge(S, n, x, topAt(S.G, x, s * z, 0.1), s * z, zep ? 0.22 : 0.11);
        for (const s of [-1, 1]) S.ball(-0.2, zep ? 0.55 : 0.12, s * (b.z1 - 0.05), 0.035, N.lamp, { seg: 8, rows: 6 });
        return;
      }
      if (key === 'e_drone') return;
      const x = b.x0 + (b.x1 - b.x0) * 0.2, k = clamp(d.radius * 1.9, 0.75, d.cat === 'naval' ? 1.5 : 1.15);
      if (emberVehDress(S, a, n, b, d, key)) return;
      rig(S, n, x, topAt(S.G, x, 0, 0.2), 0, k);
      for (const s of [-1, 1]) S.box(0.02, topAt(S.G, 0.02, s * b.z1 * 0.7, 0.1) - 0.004, s * b.z1 * 0.7, 0.34, 0.034, 0.09, M.team, { b: 0 });
      return;
    }
    if (d.faction === 'neutral') return;
    const w = d.size[0], h = d.size[1];
    if (w < 2) { // small defences: a pennant and posts on the plinth
      standard(S, n, -0.36, 0.05, -0.34, 0.85); badge(S, n, 0.02, topAt(S.G, 0.02, 0.34, 0.06), 0.34, 0.1);
      for (const s of [-1, 1]) S.box(s * 0.36, 0.06, 0.36, 0.09, 0.14, 0.09, N.trim);
      return;
    }
    if (FAC === 'm' && !d.water) { vgBuildingDress(S, n, d, w, h); return; }
    const rx = -w * 0.22, rz = -h * 0.18;
    rig(S, n, rx, topAt(S.G, rx, rz, 0.08), rz, FAC === 'm' ? 2.1 : 1.05);
    badge(S, n, w * 0.17, topAt(S.G, w * 0.17, h * 0.08, 0.1), h * 0.08, FAC === 'e' ? 0.15 : 0.24);
    if (!d.water) {
      standard(S, n, -w / 2 + 0.14, 0.08, h / 2 - 0.14, 1.35); teamFlag(S, w / 2 - 0.55, 0.08, h / 2 - 0.1, FAC === 'e' ? 1.05 : 1.25, FAC === 'e' ? 0.62 : 1);
      S.box(-w * 0.04, 0.07, h / 2 - 0.08, w * (FAC === 'e' ? 0.3 : 0.56), FAC === 'e' ? 0.035 : 0.07, FAC === 'e' ? 0.05 : 0.13, M.team, { b: FAC === 'e' ? 0 : 0.012 });
      if (FAC !== 'e') { rig(S, n, w / 2 - 0.3, 0.09, -h / 2 + 0.32, 0.9); rig(S, n, -w / 2 + 0.28, 0.09, 0.1, 0.7); }
    } else for (const s of [-1, 1]) standard(S, n, s * 1.13 - 0.1, 0.25, 1.1, 1.1);
    if (FAC === 'e') emberNation(S, n, w, h);
    else for (const s of [-1, 1]) S.box(s * (w / 2 - 0.07), 0.07, 0, 0.11, 0.07, h * 0.55, M.team, { b: 0.012 });
  }
  // stamp the nation's paint index on every paintable vertex (read by the shader)
  function paint(parts, d, n) {
    const big = d && d.kind === 'building', idx = (NATION_LOOK[n].idx + (big ? 8 : 0)) * 16;
    for (const p of parts) {
      const G = p.G, K = G.kind;
      for (let i = 0; i < K.length; i++) if ((K[i] === 0 || K[i] === 1 || K[i] === 3 || K[i] === 9 || K[i] === 10)) K[i] += idx;
    }
  }
  // model key for a def or wall piece as owned by a nation
  function vid(id, nation) {
    if (!nation || !NATION_LOOK[nation]) return id;
    const d = MC.DEFS[id];
    if (d ? d.faction === 'neutral' : id.indexOf('wall') !== 0) return id;
    return id + '@' + nation;
  }

  const cache = new Map();
  // lazily built model for any def id or prop name; 'id@nation' is that nation's variant
  function model(key) {
    let m = cache.get(key);
    if (m) return m;
    const lo = key.endsWith('~~') ? 2 : key.endsWith('~') ? 1 : 0, k0 = lo ? key.replace(/~+$/, '') : key, hs = k0.indexOf('#'), variant = hs < 0 ? 0 : +k0.slice(hs + 1), k1 = hs < 0 ? k0 : k0.slice(0, hs);
    const at = k1.indexOf('@'), id = at < 0 ? k1 : k1.slice(0, at), nation = at < 0 ? '' : k1.slice(at + 1);
    const d = MC.DEFS[id];
    m = makeModel((a) => {
      const S = a.body;
      const f = d ? d.faction : /^wall.*:e$/.test(id) ? 'ember' : /^wall/.test(id) ? 'meadow' : '';
      FAC = f === 'meadow' ? 'm' : f === 'ember' ? 'e' : '';
      if (id === 'wallpost:e' || id === 'wallpost:m') wallModel(a, S, id.endsWith('e'));
      else if (id === 'wallarm:e' || id === 'wallarm:m') wallArm(a, S, id.endsWith('e'));
      else if (CR[id]) (CR[id].quad ? FIG.dog : FIG.soldier)(a, Object.assign({ nation, variant, lo, faction: d ? d.faction : 'meadow', champ: !!(d && d.champion) }, CR[id]), id);
      else if (UNIT[id]) UNIT[id](a);
      else if (BUILD[id]) { S.lean = true; const K = kit(S); if (!(d.water || d.size[0] === 1 || /depot|bunker/.test(id))) K.pad(d.size[0], d.size[1], d.faction); BUILD[id](a, S, K); if (!d.water && d.role !== 'wall' && FAC !== 'm') dress(S, K, d, id); }
      else if (PROP[id]) PROP[id](a, S);
      else if (d && d.kind === 'building') { const K = kit(S); K.pad(d.size[0], d.size[1], d.faction); K.block(0, 0, d.size[0] * 0.75, 0.7, d.size[1] * 0.7, M.conc); S.box(0, 0.8, 0, d.size[0] * 0.5, 0.05, 0.2, M.team); }
      else { S.box(0, 0.05, 0, 0.7, 0.3, 0.45, M.iron); S.box(0, 0.35, 0, 0.3, 0.1, 0.3, M.team); }
      if (d && !CR[id]) factionDress(a, id, d);
      if (nation && !CR[id]) { nationDress(a, id, d, nation); if (!(d && d.champion)) paint(a.parts, d, nation); }
      FAC = '';
    });
    cache.set(key, m);/*TRIDBG*/ (window.__tris || (window.__tris = {}))[key] = m.parts.reduce((t, p) => t + p.geo.attributes.position.count / 3, 0);
    return m;
  }
  MC.modelTris = (key) => model(key).parts.reduce((t, p) => t + p.geo.attributes.position.count / 3, 0); // debug: triangle count of a model key

  // ---------------------------------------------------------------- textures and materials
  // CC0 photo textures (assets/textures.js). Flat fallbacks are used until they decode, or if missing.
  const IMG = {}, texWait = [];
  let texLeft = 0;
  const onTextures = (fn) => { if (texLeft) texWait.push(fn); else fn(); };
  for (const name in MC.TEX || {}) {
    const im = new Image();
    texLeft++;
    im.onload = im.onerror = () => { if (--texLeft === 0) for (const fn of texWait.splice(0)) fn(); };
    im.src = MC.TEX[name];
    IMG[name] = im;
  }
  const texCache = {};
  function tex(name, grey) {
    let t = texCache[name];
    if (t) return t;
    const blank = mkCanvas(4, 4), g = blank.getContext('2d');
    if (name !== 'needles') { g.fillStyle = grey || '#808080'; g.fillRect(0, 0, 4, 4); }
    t = texCache[name] = new THREE.Texture(blank);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true;
    if (name === 'needles') t.colorSpace = THREE.SRGBColorSpace;
    onTextures(() => { const im = IMG[name]; if (im && im.width) { t.dispose(); t.image = im; t.needsUpdate = true; } });
    return t;
  }
  // terrain layers as one array texture, so the ground needs only two samplers
  const LAYERS = ['grass', 'dirt', 'sand', 'rock', 'asphalt', 'snow'];
  const arrays = {};
  function layerArray(suffix, srgb) {
    if (arrays[suffix]) return arrays[suffix];
    const N = 512, data = new Uint8Array(N * N * 4 * LAYERS.length);
    for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = suffix === 'n' ? 128 : 110; data[i + 2] = suffix === 'n' ? 255 : 100; data[i + 3] = 255; }
    const t = new THREE.DataArrayTexture(data, N, N, LAYERS.length);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    onTextures(() => {
      const c = mkCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true });
      LAYERS.forEach((name, i) => {
        const im = IMG[name + '_' + suffix] || (name === 'snow' ? IMG['sand_' + suffix] : null);
        if (!im || !im.width) return;
        g.drawImage(im, 0, 0, N, N);
        try { data.set(g.getImageData(0, 0, N, N).data, i * N * N * 4); } catch (e) { console.warn('texture', name, e); }
      });
      t.needsUpdate = true;
    });
    return (arrays[suffix] = t);
  }

  // tiling grime / detail noise
  let noiseCanvas = null;
  function makeNoiseCanvas() {
    if (noiseCanvas) return noiseCanvas;
    const N = 256, c = mkCanvas(N, N), g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
    const wrap = (x, y, f) => { const px = x / N * f, py = y / N * f, xi = Math.floor(px), yi = Math.floor(py), fx = px - xi, fy = py - yi; const h = (i, j) => NT[(((i % f) + f) % f) | ((((j % f) + f) % f) << 8)]; const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v); };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      d[i] = 255 * (wrap(x, y, 8) * 0.4 + wrap(x, y, 16) * 0.3 + wrap(x, y, 64) * 0.3);
      d[i + 1] = 255 * (wrap(x, y, 32) * 0.55 + hash(x, y, 3) * 0.45);
      d[i + 2] = 255 * wrap(x, y, 6); d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return (noiseCanvas = c);
  }
  const noiseTexture = () => { const t = new THREE.CanvasTexture(makeNoiseCanvas()); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  const dataTex = (data, w, h) => { const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const whiteTex = () => dataTex(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const worldUniforms = () => ({ uTime: { value: 0 }, uFog: { value: whiteTex() }, uMap: { value: new THREE.Vector2(1, 1) }, uNoise: { value: noiseTexture() } });
  const FOG_GLSL = 'uniform sampler2D uFog; uniform vec2 uMap; vec3 applyFog(vec3 c, vec2 p){ float f = texture2D(uFog, p / uMap).r; float g = dot(c, vec3(0.3,0.55,0.15)); c = mix(vec3(g) * vec3(0.75,0.85,1.0), c, smoothstep(0.35, 0.95, f)); vec2 e = min(p, uMap - p); return c * mix(0.02, 1.0, f) * (uMap.x > 2.0 ? smoothstep(-0.1, 3.0, min(e.x, e.y)) : 1.0); }\n';

  // shared material of every unit, building and prop: weathered paint, steel, concrete, cloth, rock
  function batchMaterial(u) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, envMapIntensity: 0.8 });
    const maps = { uMetal: { value: tex('metal_c', '#606264') }, uRust: { value: tex('rust_c', '#4e2412') }, uConc: { value: tex('concrete_c', '#bababa') }, uRockT: { value: tex('rock_c', '#46443e') } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u, maps);
      sh.vertexShader = 'attribute vec3 aCol; attribute vec4 aAux; attribute vec3 aAnim; attribute float aKind; attribute vec3 iTeam; attribute vec4 iState; uniform float uTime;\n' +
        'varying vec3 vCol; varying vec4 vAux; varying vec3 vTeam; varying vec4 vState; varying vec3 vObj; varying vec3 vObjN; varying vec3 vWp; varying float vKind;\n' +
        'attribute vec4 iPose;\n' + MC.Figures.GLSL +
        sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vCol = aCol; vAux = aAux; vTeam = iTeam; vState = iState; vObj = position; vObjN = normal; vKind = aKind;
        float ph = iState.w;
        if (aAnim.x > 10.5) transformed = figPose(transformed, aAnim, iPose, ph, uTime + instanceMatrix[3].x * 7.0);
        else if (aAnim.x > 0.5) {
          if (aAnim.x < 2.5) {
            float ang = sin(ph) * 0.65 * (aAnim.x < 1.5 ? 1.0 : -1.0);
            vec2 r = transformed.xy - aAnim.yz; float c = cos(ang), s = sin(ang);
            transformed.xy = aAnim.yz + vec2(c * r.x - s * r.y, s * r.x + c * r.y);
          } else if (aAnim.x < 3.5) { transformed.x += mod(ph * 0.11, aAnim.y); }
          else if (aAnim.x < 4.5) {
            float ang = -ph * 0.55; vec2 r = transformed.xy - aAnim.yz; float c = cos(ang), s = sin(ang);
            transformed.xy = aAnim.yz + vec2(c * r.x - s * r.y, s * r.x + c * r.y);
          } else if (aAnim.x < 5.5) {
            float w = sin(uTime * 1.5 + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3) * 0.045;
            transformed.x += w * transformed.y; transformed.z += w * 0.5 * transformed.y;
          } else { transformed.z *= 1.0 + 0.16 * sin(ph); }
        }
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWp = (modelMatrix * wp).xyz;`);
      sh.fragmentShader = 'varying vec3 vCol; varying vec4 vAux; varying vec3 vTeam; varying vec4 vState; varying vec3 vObj; varying vec3 vObjN; varying vec3 vWp; varying float vKind;\n' +
        'uniform sampler2D uNoise, uMetal, uRust, uConc, uRockT; uniform float uTime; float gRough = 0.0; float gMetal = 0.0;\n' + FOG_GLSL +
        'float figHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' +
        'float figNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(figHash(i), figHash(i + vec3(1,0,0)), f.x), mix(figHash(i + vec3(0,1,0)), figHash(i + vec3(1,1,0)), f.x), f.y), mix(mix(figHash(i + vec3(0,0,1)), figHash(i + vec3(1,0,1)), f.x), mix(figHash(i + vec3(0,1,1)), figHash(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
        sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float kk = floor(vKind + 0.5), nat = floor(kk / 16.0);
        if (vState.z < 0.995) { float dn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (dn > vState.z) discard; }
        vec3 an = abs(vObjN);
        bool flatTop = an.y > an.x && an.y > an.z;
        vec2 pu = flatTop ? vObj.xz : (an.x > an.z ? vObj.zy : vObj.xy);
        vec3 n1 = texture2D(uNoise, pu * 0.9 + vObj.y * 0.3).rgb;
        vec3 n2 = texture2D(uNoise, pu * 3.3 + 0.37).rgb;
        float team = vAux.w;
        vec3 tc = mix(vec3(dot(vTeam, vec3(0.3, 0.55, 0.15))), vTeam, 0.85) * 0.62;
        vec3 alb = mix(vCol, vCol * tc, team);
        float k = kk - nat * 16.0;
        float rough = vAux.x, metal = vAux.y;
        if (k > 10.5) {                                  // soldiers: fatigues and webbing
          if (k < 13.5) {
            vec3 q = vObj * (k == 12.0 ? vec3(27.0) : k == 13.0 ? vec3(11.0, 36.0, 11.0) : vec3(23.0));
            if (k == 12.0) q = floor(vObj * 74.0) / 74.0 * 27.0;
            float a = figNoise(q), b = figNoise(q * 1.7 + 11.3);
            vec3 c = alb;
            c = mix(c, alb * vec3(0.5, 0.48, 0.45), smoothstep(0.55, 0.6, a));
            c = mix(c, alb * vec3(1.55, 1.42, 1.15) + 0.012, smoothstep(0.62, 0.66, b) * (1.0 - smoothstep(0.55, 0.6, a)));
            alb = mix(c, alb, team);
          }
          alb *= 0.86 + 0.28 * n2.g;
        } else if (k < 0.5 || k == 4.0 || k >= 8.5) {    // painted armour, bare steel, composite (9) and riveted iron (10)
          float det = texture2D(uMetal, pu * 1.4).r / 0.38;
          alb *= k == 9.0 ? 0.82 + 0.18 * det : 0.35 + 0.65 * det;
          if (k == 9.0) {
            vec2 pl = abs(fract(pu * 2.2 + vec2(0.17, 0.31)) - 0.5);
            alb *= 1.0 - smoothstep(0.47, 0.495, max(pl.x, pl.y)) * 0.5;
          }
          if (k == 10.0) {
            vec2 cell = fract(pu * 3.6 + 0.13) - 0.5;
            alb *= 1.0 - smoothstep(0.44, 0.48, max(abs(cell.x), abs(cell.y))) * 0.5;
            alb = mix(alb, alb * 2.6 + vec3(0.03, 0.018, 0.008), 1.0 - smoothstep(0.06, 0.09, length(abs(cell) - vec2(0.34))));
          }
          if (k < 0.5) {
            float camo = texture2D(uNoise, pu * 0.55 + vec2(vObj.y * 0.4, 0.2)).b;
            alb *= mix(1.0, 0.58, smoothstep(0.56, 0.62, camo) * (1.0 - team));
            vec2 pl = abs(fract(pu * vec2(3.1, 4.3) + vec2(0.17, 0.31)) - 0.5);
            float line = smoothstep(0.462, 0.49, max(pl.x, pl.y));
            alb *= 1.0 - line * 0.45;
            alb += vCol * line * 0.0;
          }
          float wear = smoothstep(0.64, 0.74, n1.r * 0.6 + n2.g * 0.45);
          vec3 rust = texture2D(uRust, pu * 1.1).rgb;
          alb = mix(alb, rust * rust * 1.4, wear * (k == 9.0 ? 0.04 : k == 10.0 ? 0.9 : k < 0.5 ? 0.75 : 0.5));
          if (k == 9.0) wear *= 0.1;
          rough = mix(rough + (n2.g - 0.5) * 0.35, 0.9, wear); metal = mix(metal, 0.25, wear);
          float chip = smoothstep(0.8, 0.86, n2.r * 0.55 + n2.g * 0.45);
          if (k != 9.0) { alb = mix(alb, vec3(0.24, 0.23, 0.21), chip * 0.6); metal = mix(metal, 0.85, chip); }
        } else if (k == 1.0 || k == 7.0) {               // concrete and brick, streaked with rain grime
          float det = texture2D(uConc, pu * 0.85).r / 0.73;
          alb *= 0.15 + 0.85 * det * det;
          if (k == 7.0 && !flatTop) {
            vec2 b = pu * vec2(6.5, 13.0); b.x += step(1.0, mod(b.y, 2.0)) * 0.5;
            vec2 f = fract(b);
            alb *= (f.x < 0.07 || f.y < 0.13) ? 0.55 : 0.82 + 0.36 * fract(sin(dot(floor(b), vec2(12.9, 78.2))) * 437.5);
          }
          if (!flatTop) { float streak = texture2D(uNoise, vec2(pu.x * 2.7, pu.y * 0.16)).r; alb *= 1.0 - smoothstep(0.5, 0.75, streak) * 0.42; }
          alb *= 0.72 + 0.5 * n1.r;
          rough = 0.93; metal = 0.0;
        } else if (k == 2.0) {                           // rock
          vec3 r = texture2D(uRockT, pu * 0.9).rgb;
          alb *= 0.28 + r * r * 5.5; rough = 0.96;
        } else if (k == 3.0) {                           // uniform cloth
          alb *= mix(1.0, 0.55, smoothstep(0.54, 0.6, texture2D(uNoise, pu * 1.9 + vObj.y).b) * (1.0 - team));
          alb *= 0.75 + 0.45 * n2.g; rough = 0.95; metal = 0.0;
        } else if (k == 6.0) {                           // wood and bark
          alb *= 0.6 + 0.8 * texture2D(uNoise, vec2((vObj.x + vObj.z) * 7.0, vObj.y * 0.7)).g;
        } else alb *= 0.8 + 0.3 * n1.r;
        // national paint: each pattern differs in shape as well as colour; team panels stay clean
        // (the plinth under a building stays unpainted)
        if (nat > 0.5 && !(nat > 8.5 && vWp.y < 0.1)) {
          bool big = nat > 8.5; if (big) nat -= 8.0;
          vec3 p = vObj;
          float shade = clamp(dot(alb, vec3(0.3, 0.55, 0.15)) / max(dot(vCol, vec3(0.3, 0.55, 0.15)), 0.02), 0.45, 1.25);
          vec3 base; vec3 pat; vec3 tri = vec3(0.0); float m = 0.0, m2 = 0.0, seam = 0.0;
          float tA = texture2D(uNoise, pu * 0.7 + p.y * 0.3).b, tB = texture2D(uNoise, pu * 1.9 + 0.41).g;
          if (nat == 1.0) {        // skarn: slate mountain splinter, cold blue shards
            vec2 q = vec2(p.x + p.y * 0.7, p.z - p.y * 0.5) * 1.9 + (texture2D(uNoise, pu * 0.6).rg - 0.5) * 0.8;
            float a = step(0.5, fract(q.x * 0.62 + q.y * 0.31)), b = step(0.55, fract(q.y * 0.7 - q.x * 0.45));
            base = vec3(0.1, 0.115, 0.135); pat = vec3(0.035, 0.04, 0.05); tri = vec3(0.2, 0.235, 0.285);
            m = a * b + (1.0 - a) * (1.0 - b) * 0.6; m2 = step(0.74, fract(q.x * 0.9 - q.y * 0.55 + tB)) * (1.0 - m) ;
          } else if (nat == 2.0) { // caldera: blackened basalt, ember seams, scorched lows
            float t = texture2D(uNoise, pu * 0.75 + p.y * 0.3).b;
            base = vec3(0.03, 0.026, 0.025); pat = vec3(0.012, 0.009, 0.009); tri = vec3(0.09, 0.045, 0.03); m = smoothstep(0.47, 0.5, t); m2 = smoothstep(0.62, 0.7, tB) * 0.8;
            seam = 1.0 - smoothstep(0.0, 0.024, abs(t - 0.485));
          } else if (nat == 3.0) { // norvale: soot-black gunmetal undercoat, dirty off-white plates (about a third), chipped, hazard chevrons
            vec2 q = pu * vec2(3.4, 2.7); vec2 cell = floor(q);
            float hz = figHash(vec3(cell, 2.0));
            base = vec3(0.05, 0.057, 0.062); pat = vec3(0.21, 0.225, 0.215); tri = vec3(0.34, 0.24, 0.02);
            m = step(0.7, figHash(vec3(cell, 7.0))) * (flatTop ? 0.6 : 0.9) * (1.0 - smoothstep(0.5, 0.7, tB) * 0.95);
            m2 = smoothstep(0.6, 0.78, tA) * 0.55;
            vec2 f = fract(q);
            float chev = step(0.5, fract((pu.x + pu.y) * 5.0)) * step(f.y, 0.1) * step(0.84, hz) * (flatTop ? 0.0 : 1.0);
            if (chev > 0.5) { base = mix(vec3(0.02,0.02,0.018), vec3(0.5,0.36,0.03), step(0.5, fract((pu.x + pu.y) * 5.0 + 0.5))); m = 0.0; m2 = 0.0; }
          } else if (nat == 4.0) { // meridian: navy / teal / slate-blue sea splinter
            vec2 q = vec2(p.x + p.y * 1.2 + p.z * 0.9, p.x * 0.3 - p.z) + (texture2D(uNoise, pu * 0.5).rg - 0.5) * 0.35;
            base = vec3(0.012, 0.03, 0.06); pat = vec3(0.012, 0.11, 0.12); tri = vec3(0.16, 0.2, 0.25);
            m = step(0.5, fract(q.x * 2.7)) * step(0.35, fract(q.y * 1.6)); m2 = step(0.5, fract(q.y * 1.6 + 0.5)) * step(0.7, fract(q.x * 2.7 + 0.3));
          } else if (nat == 5.0) { // varkos: oxblood slabs over gunmetal, rivet rows
            vec2 q = vec2(flatTop ? p.x : p.x + p.z, flatTop ? p.z : p.y) * vec2(4.0, 7.0); q.x += step(1.0, mod(q.y, 2.0)) * 0.5;
            vec2 f = fract(q);
            float soft = smoothstep(0.35, 0.75, texture2D(uNoise, pu * 0.55 + p.y * 0.2).g);
            base = vec3(0.11, 0.015, 0.014); pat = vec3(0.04, 0.042, 0.048); tri = vec3(0.02, 0.012, 0.012);
            vec2 pc = fract(pu * vec2(2.4, 3.0)); float plate = step(0.5, figHash(vec3(floor(pu * vec2(2.4, 3.0)), 3.0)));
            m = big && !flatTop ? max(step(f.x, 0.07), step(f.y, 0.11)) * 0.7 : plate * 0.8 * step(0.15, soft);
            m2 = soft * 0.45;
          } else if (nat == 6.0) { // ashkar: sand, ochre, brown disruptive blotches
            base = vec3(0.5, 0.375, 0.2); pat = vec3(0.4, 0.2, 0.06); tri = vec3(0.14, 0.085, 0.045);
            m = smoothstep(0.52, 0.58, tA) * 0.95; m2 = smoothstep(0.64, 0.7, tB) * 0.9 * (1.0 - m * 0.4) + step(0.82, fract(p.z * 3.1 + p.x * 1.3 + tA)) * 0.25;
          } else if (nat == 7.0) { // hollowmere: murky olive marsh with vertical reed strokes
            float reed = texture2D(uNoise, vec2((p.x + p.z) * 5.5, p.y * 0.35 + tA * 0.2)).g;
            base = vec3(0.07, 0.085, 0.032); pat = vec3(0.19, 0.2, 0.05); tri = vec3(0.025, 0.035, 0.016);
            m = smoothstep(0.5, 0.58, texture2D(uNoise, pu * 1.2 + p.y * 0.6 + 0.3).r); m2 = smoothstep(0.62, 0.72, reed) * (flatTop ? 0.25 : 0.8);
          } else {                 // tundrak: dark chipped ironwork, ragged frost and ice crust only on top faces and in the crevices
            float t = texture2D(uNoise, pu * 1.2).g;
            base = vec3(0.03, 0.034, 0.04); pat = vec3(0.27, 0.36, 0.43); tri = vec3(0.2, 0.09, 0.045);
            float rim = smoothstep(0.5, 0.95, vObjN.y) * smoothstep(0.42, 0.7, tA * 0.6 + t * 0.4);   // broad rime crust on upward faces, soft-edged
            m = rim * 0.8 + smoothstep(0.7, 0.9, texture2D(uNoise, vec2(pu.x * 0.5, pu.y * 5.0)).g) * 0.18 * (1.0 - rim);  // plus faint icy drip streaks
            m = clamp(m, 0.0, 1.0);
            m2 = smoothstep(0.5, 0.75, tB * 0.5 + tA * 0.5) * 0.85 * (1.0 - m);   // rust-bloom bleeding through the dark iron
          }
          base = mix(base, tri, m2 * (1.0 - m));
          float cover = (big ? 0.62 : k == 1.0 ? 0.6 : 0.86) * (1.0 - team);
          if (big) m = mix(nat < 4.5 ? 0.08 : 0.2, m, nat < 4.5 ? 0.92 : 0.7);
          if (big && nat < 4.5) cover = 0.7 * (1.0 - team); // pale composite needs more paint to tell nations apart
          // roofs stay calmer than walls, so the shape of a building reads
          if (big && flatTop) m = mix(m, 0.3, 0.55);
          alb = mix(alb, mix(base, pat, m) * shade, cover);
          if (nat == 3.0 || nat == 8.0) {  // grim weathering: soot, oil streaks and grime pooled low, scuffed bare metal
            float g1 = texture2D(uNoise, pu * 2.3 + 0.7).r, g2 = texture2D(uNoise, vec2(pu.x * 5.0 + p.z, pu.y * 0.3)).g;
            float low = 1.0 - smoothstep(0.0, 0.55, vObj.y);
            alb *= 1.0 - (smoothstep(0.4, 0.8, g1) * 0.4 + smoothstep(0.5, 0.85, g2) * 0.22 + low * 0.2) * (1.0 - team);
            alb = mix(alb, vec3(0.03, 0.022, 0.016), smoothstep(0.72, 0.9, g2) * 0.35 * (1.0 - team));
            rough = mix(rough, 0.9, 0.5 * cover); metal = mix(metal, 0.35, 0.4 * cover);
          }
          alb = mix(alb, vec3(3.2, 0.7, 0.03), seam * (1.0 - team) * 0.8);
          metal *= 1.0 - cover * 0.6; rough = mix(rough, 0.68, cover * 0.6);
        }
        // weathering common to hulls and structures: rain streaks, soot, brushed steel, stencils, clearcoat
        if (k < 0.5 || k == 4.0 || k >= 8.5) {
          if (k != 8.0) {
            if (!flatTop) { float st = texture2D(uNoise, vec2((vObj.x + vObj.z) * 4.0, pu.y * 0.11)).r; alb *= 1.0 - smoothstep(0.55, 0.82, st) * 0.32 * (1.0 - team); }
            else { alb = mix(alb, alb * vec3(0.5, 0.47, 0.44), smoothstep(0.62, 0.86, n1.b) * 0.5 * (1.0 - team)); }
            alb *= 0.9 + 0.2 * texture2D(uNoise, pu * 7.0).g;
          }
          if (k == 4.0) rough += (texture2D(uNoise, vec2(pu.x * 0.4, pu.y * 16.0)).g - 0.5) * 0.34;
          if (nat > 0.5 && k < 0.5 && !flatTop && team < 0.5) {
            vec2 sc = pu * vec2(3.2, 3.0); vec2 sf = fract(sc); float sh = figHash(vec3(floor(sc), 5.0));
            float bars = step(0.18, sf.x) * step(sf.x, 0.82) * step(0.4, sf.y) * step(sf.y, 0.56) * mod(floor(sf.x * 9.0), 2.0);
            alb = mix(alb, vec3(0.5, 0.49, 0.44) * (nat == 5.0 ? vec3(0.9, 0.7, 0.35) : vec3(1.0)), bars * step(0.93, sh) * 0.55);
            rough = mix(rough, 0.42, step(0.5, 1.0 - n1.r) * 0.25);
          }
          if (nat > 0.5 && k < 0.5 && flatTop) rough = max(rough - 0.1, 0.2);
        }
        // dust and mud climbing from the ground, contact occlusion, shaded undersides
        if (k > 10.5 || k == 5.0) {
          alb *= mix(0.72 + 0.28 * smoothstep(0.0, 0.4, vWp.y), 1.0, smoothstep(0.7, 0.95, vObjN.y));
          alb *= 0.9 + 0.1 * clamp(vObjN.y + 0.5, 0.0, 1.0);
        } else if (k != 8.0) {
          float low = 1.0 - smoothstep(0.02, 0.3, vWp.y + (n1.r - 0.5) * 0.2);
          alb = mix(alb, vec3(0.09, 0.068, 0.043) * (0.6 + n2.g), low * (flatTop ? 0.25 : 0.55));
          alb *= mix(0.45 + 0.55 * smoothstep(-0.02, 0.36, vWp.y), 1.0, smoothstep(0.7, 0.95, vObjN.y) * 0.85);
          alb *= 0.88 + 0.12 * clamp(vObjN.y + 0.5, 0.0, 1.0);
        }
        float chr = vState.x;
        alb = mix(alb, vec3(0.014, 0.011, 0.009) * (0.4 + 1.6 * n2.g), chr);
        gRough = clamp(rough + chr * 0.3, 0.06, 1.0); gMetal = metal * (1.0 - chr * 0.7);
        diffuseColor.rgb = alb;`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vAux.z * (1.0 - chr);
        if (chr > 0.5) totalEmissiveRadiance += vec3(3.0, 0.6, 0.06) * smoothstep(0.66, 0.8, n2.r * n1.g * 1.7) * (0.6 + 0.4 * sin(uTime * 7.0 + vObj.x * 23.0)) * (chr - 0.5) * 1.6;
        float gl = vState.y;
        if (gl > 0.5) {
          if (gl < 1.5) totalEmissiveRadiance += vec3(1.6, 0.75, 0.12) * (0.55 + 0.45 * sin(uTime * 8.0 + vObj.y * 30.0));
          else if (gl < 2.5) totalEmissiveRadiance += vec3(2.2, 3.2, 3.8);
          else if (gl < 3.5) { totalEmissiveRadiance += vec3(0.2, 1.0, 0.15) * 0.8; }
          else if (gl < 4.5) { totalEmissiveRadiance += vec3(1.2, 0.08, 0.02); }
          else { totalEmissiveRadiance += vec3(0.1, 0.35, 0.6) * (0.7 + n2.g); }
        }`)
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWp.xz);');
    };
    return m;
  }

  // alpha-cut foliage: double sided, lit by the canopy normal, sways in the wind
  function leafMaterial(u) {
    const m = new THREE.MeshStandardMaterial({ map: tex('needles'), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.92, metalness: 0, envMapIntensity: 0.6 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'varying vec3 vWp; uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float w = sin(uTime * 1.6 + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3 + position.y * 2.0) * 0.03;
        transformed.x += w * transformed.y; transformed.z += w * 0.6 * transformed.y;
        vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = 'varying vec3 vWp;\n' + FOG_GLSL + sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n { float l = dot(diffuseColor.rgb, vec3(0.3,0.55,0.15)); diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, 0.7) * vec3(0.95, 1.0, 0.85); }')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWp.xz);');
    };
    return m;
  }

  // instanced draw list for one geometry
  class Batch {
    constructor(scene, geo, material, shadows) {
      this.scene = scene; this.base = geo; this.material = material; this.shadows = shadows !== false; this.mesh = null; this.n = 0;
      this.alloc(16);
    }
    alloc(cap) {
      const g = new THREE.BufferGeometry();
      for (const k in this.base.attributes) g.setAttribute(k, this.base.attributes[k]);
      const team = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3), state = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      team.setUsage(THREE.DynamicDrawUsage); state.setUsage(THREE.DynamicDrawUsage);
      const pose = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); pose.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iTeam', team); g.setAttribute('iState', state); g.setAttribute('iPose', pose);
      const mesh = new THREE.InstancedMesh(g, this.material, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.castShadow = this.shadows; mesh.receiveShadow = true; mesh.visible = false; mesh.count = 0;
      const old = this.mesh;
      if (old) {
        mesh.instanceMatrix.array.set(old.instanceMatrix.array);
        team.array.set(old.geometry.attributes.iTeam.array); state.array.set(old.geometry.attributes.iState.array); pose.array.set(old.geometry.attributes.iPose.array);
        this.scene.remove(old); old.dispose();
      }
      this.scene.add(mesh); this.mesh = mesh; this.cap = cap;
      this.team = team; this.state = state; this.pose = pose;
    }
    add(matrix, team, chr, glow, alpha, phase, pose) {
      if (this.n >= this.cap) this.alloc(this.cap * 2);
      const i = this.n++;
      this.mesh.instanceMatrix.array.set(matrix.elements, i * 16);
      const t = this.team.array, s = this.state.array;
      t[i * 3] = team.r; t[i * 3 + 1] = team.g; t[i * 3 + 2] = team.b;
      const q = this.pose.array;
      q[i * 4] = pose ? pose[0] : 0; q[i * 4 + 1] = pose ? pose[1] : 0; q[i * 4 + 2] = pose ? pose[2] : 0; q[i * 4 + 3] = pose ? pose[3] : 0;
      s[i * 4] = chr || 0; s[i * 4 + 1] = glow || 0; s[i * 4 + 2] = alpha == null ? 1 : alpha; s[i * 4 + 3] = phase || 0;
    }
    flush() {
      const n = this.n, m = this.mesh;
      m.count = n; m.visible = n > 0;
      if (!n) return;
      for (const [a, k] of [[m.instanceMatrix, 16], [this.team, 3], [this.state, 4], [this.pose, 4]]) {
        if (a.clearUpdateRanges) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); }
        a.needsUpdate = true;
      }
    }
  }

  // sky-lit environment so metals have something to reflect
  function makeEnv(renderer) {
    const sc = new THREE.Scene();
    sc.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 d; void main(){ float y = d.y;
        vec3 c = mix(vec3(0.16,0.13,0.1), vec3(0.72,0.7,0.66), smoothstep(-0.2, 0.1, y));
        c = mix(c, vec3(0.22,0.27,0.34), smoothstep(0.1, 0.9, y));
        c += vec3(5.0,3.6,2.2) * pow(max(dot(d, normalize(vec3(-0.6,0.75,0.45))), 0.0), 40.0);
        c += vec3(0.7,0.9,1.2) * pow(max(dot(d, normalize(vec3(0.7,0.35,-0.4))), 0.0), 8.0);
        gl_FragColor = vec4(c, 1.0); }`,
    })));
    const pm = new THREE.PMREMGenerator(renderer);
    const t = pm.fromScene(sc, 0.02).texture;
    pm.dispose();
    return t;
  }

  // ---------------------------------------------------------------- particles
  // 4x4 atlas of soft-lit smoke, turbulent flame and ground marks
  const F = { glow: 0, smoke: 1, ring: 2, streak: 3, flame: 4, splat: 5, scorch: 6, crater: 7, box: 8, team: 9, smoke2: 10, smoke3: 11, flame2: 12, flame3: 13, aura: 14, star: 15 };
  const SMOKES = [F.smoke, F.smoke2, F.smoke3], FLAMES = [F.flame, F.flame2, F.flame3];
  function makeAtlas() {
    const N = 256, c = mkCanvas(N * 4, N * 4), g = c.getContext('2d');
    const img = g.createImageData(N, N), d = img.data;
    const cell = (idx, fn) => {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, r = Math.hypot(u, v), o = fn(u, v, r, x, y), i = (y * N + x) * 4;
        const edge = 1 - smooth(0.9, 1, Math.max(Math.abs(u), Math.abs(v)));
        d[i] = d[i + 1] = d[i + 2] = clamp(o[0], 0, 1) * 255; d[i + 3] = clamp(o[1] * edge, 0, 1) * 255;
      }
      g.putImageData(img, (idx % 4) * N, Math.floor(idx / 4) * N);
    };
    // billowing puff: a cluster of noisy balls, lit from the upper left
    const puff = (seed) => {
      const balls = [];
      for (let i = 0; i < 11; i++) { const a = hash(i, seed) * TAU, q = hash(i, seed, 2) * 0.48; balls.push([Math.cos(a) * q, Math.sin(a) * q, 0.24 + hash(i, seed, 3) * 0.24]); }
      const dens = (u, v) => {
        const wu = u + (fbm(u * 4.1 + seed, v * 4.1) - 0.5) * 0.34, wv = v + (fbm(u * 4.1, v * 4.1 + seed * 7) - 0.5) * 0.34;
        let h = 0;
        for (const b of balls) { const k = 1 - ((wu - b[0]) * (wu - b[0]) + (wv - b[1]) * (wv - b[1])) / (b[2] * b[2]); if (k > 0) h = Math.max(h, Math.sqrt(k) * b[2]); }
        return h;
      };
      return (u, v) => {
        const h = dens(u, v), lit = (h - dens(u - 0.06, v - 0.08)) * 3.2;
        const n = fbm(u * 9 + seed, v * 9 + 3);
        return [0.55 + lit + (n - 0.5) * 0.55 - v * 0.14, smooth(0.0, 0.22, h) * (0.62 + n * 0.6)];
      };
    };
    const flame = (seed) => (u, v, r) => {
      const wu = u + (fbm(u * 3 + seed, v * 3) - 0.5) * 0.7, wv = v + (fbm(u * 3, v * 3 + seed) - 0.5) * 0.7;
      const turb = Math.abs(fbm(wu * 5 + seed * 3, wv * 5) - 0.5) * 2, body = smooth(0.92, 0.1, Math.hypot(wu, wv) + turb * 0.32);
      return [0.22 + Math.pow(body, 2) * (1.15 - turb * 1.5), body * smooth(1, 0.7, r)];
    };
    cell(F.glow, (u, v, r) => [1, Math.pow(Math.max(0, 1 - r), 2.2)]);
    cell(F.smoke, puff(3)); cell(F.smoke2, puff(17)); cell(F.smoke3, puff(29));
    cell(F.ring, (u, v, r) => [1, Math.exp(-Math.pow((r - 0.8) / 0.06, 2)) + Math.max(0, 0.18 - Math.abs(r - 0.68)) * 0.8]);
    cell(F.streak, (u, v) => [1, Math.pow(Math.max(0, 1 - Math.abs(v)), 2.4) * Math.pow(Math.max(0, 1 - Math.abs(u)), 0.55)]);
    cell(F.flame, flame(31)); cell(F.flame2, flame(57)); cell(F.flame3, flame(83));
    cell(F.splat, (u, v, r) => { const n = fbm(u * 4 + 2, v * 4 + 44); return [0.75 + n * 0.4, smooth(0.55, 0.4, r + (0.5 - n) * 1.5) + (noise(u * 11, v * 11) > 0.76 && r < 0.95 ? 1 : 0)]; });
    cell(F.scorch, (u, v, r) => { const n = fbm(u * 4 + 61, v * 4 + 3), an = Math.atan2(v, u), rays = noise(an * 7, 3) * 0.08; return [0.25 + n * 0.5, smooth(1.0, 0.05, r + (0.5 - n) * 0.7 - rays + 0.1) * 0.72]; });
    cell(F.crater, (u, v, r) => { const n = fbm(u * 5 + 12, v * 5 + 70), rr = r + (0.5 - n) * 0.35; const rim = Math.exp(-Math.pow((rr - 0.58) / 0.1, 2)); return [0.1 + rim * (0.75 - v * 0.6 - u * 0.3) + smooth(0.6, 1, rr) * 0.25, smooth(0.98, 0.55, rr)]; });
    cell(F.box, (u, v) => { const qx = Math.max(Math.abs(u) - 0.5, 0), qy = Math.max(Math.abs(v) - 0.5, 0); return [1, Math.pow(Math.max(0, 1 - Math.hypot(qx, qy) / 0.46), 1.6)]; });
    cell(F.team, (u, v, r) => [1, Math.exp(-Math.pow((r - 0.8) / 0.055, 2)) + 0.16 * smooth(0.8, 0.5, r)]);
    cell(F.aura, (u, v, r) => { const a = Math.atan2(v, u), dash = Math.abs(Math.sin(a * 18)) > 0.55 ? 1 : 0; return [1, Math.exp(-Math.pow((r - 0.9) / 0.016, 2)) + Math.exp(-Math.pow((r - 0.82) / 0.012, 2)) * dash * 0.8 + smooth(0.55, 0.9, r) * smooth(0.93, 0.88, r) * 0.16]; });
    cell(F.star, (u, v, r) => [1, Math.max(0, 1 - r) * 0.5 + Math.pow(Math.max(0, 1 - Math.abs(u) * 9), 2) * Math.max(0, 1 - Math.abs(v)) + Math.pow(Math.max(0, 1 - Math.abs(v) * 9), 2) * Math.max(0, 1 - Math.abs(u))]);
    const t = new THREE.CanvasTexture(c);
    t.flipY = false; t.anisotropy = 4;
    return t;
  }

  // camera-facing, velocity-stretched or ground-flat textured quads
  class Sprites {
    constructor(scene, atlas, u, cap, additive, order) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const mk = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
      this.pos = mk('iPos', 3); this.axis = mk('iAxis', 3); this.dim = mk('iDim', 4); this.col = mk('iCol', 4);
      const m = new THREE.ShaderMaterial({
        uniforms: { uAtlas: { value: atlas }, uFog: u.uFog, uMap: u.uMap, uAdd: { value: additive ? 1 : 0 } },
        transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        side: THREE.DoubleSide,
        vertexShader: `attribute vec3 iPos; attribute vec3 iAxis; attribute vec4 iDim; attribute vec4 iCol;
          uniform sampler2D uFog; uniform vec2 uMap; varying vec2 vUv; varying vec4 vCol;
          void main(){
            float frame = iDim.w; float mode = floor(frame / 16.0); frame = mod(frame, 16.0);
            bool nofog = mode >= 4.0; if (nofog) mode -= 4.0;
            float c = cos(iDim.z), s = sin(iDim.z);
            vec2 q = position.xy;
            vec4 mv;
            if (mode > 1.5) {
              vec2 p = q * iDim.xy; vec3 w = iPos + vec3(c * p.x - s * p.y, 0.0, s * p.x + c * p.y);
              mv = viewMatrix * vec4(w, 1.0);
            } else if (mode > 0.5) {
              vec3 a = (viewMatrix * vec4(iAxis, 0.0)).xyz;
              vec2 d = length(a.xy) > 1e-5 ? normalize(a.xy) : vec2(1.0, 0.0);
              mv = viewMatrix * vec4(iPos + iAxis * q.x, 1.0); mv.xy += vec2(-d.y, d.x) * q.y * iDim.y + d * q.x * iDim.y;
              mv.z += 0.2;
            } else {
              vec2 p = q * iDim.xy; mv = viewMatrix * vec4(iPos, 1.0);
              mv.xy += vec2(c * p.x - s * p.y, s * p.x + c * p.y); mv.z += min(iDim.y * 0.5, 2.5);
            }
            vec2 cell = vec2(mod(frame, 4.0), floor(frame / 4.0));
            vUv = (cell + vec2(q.x + 0.5, 0.5 - q.y)) / vec2(4.0, 4.0);
            vCol = iCol;
            if (!nofog) { float f = texture2D(uFog, iPos.xz / uMap).r; vCol.a *= smoothstep(0.3, 0.9, f) * (mode > 1.5 ? 1.0 : 1.0) + (mode > 1.5 ? f * 0.3 : 0.0); }
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `uniform sampler2D uAtlas; varying vec2 vUv; varying vec4 vCol;
          void main(){ vec4 t = texture2D(uAtlas, vUv); float a = t.a * min(vCol.a, 1.0); if (a < 0.004) discard; gl_FragColor = vec4(vCol.rgb * t.r, a); }`,
      });
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false;
      scene.add(mesh);
      this.mesh = mesh; this.geo = g; this.cap = cap; this.n = 0;
    }
    // w,h in tiles; mode 0 billboard, 1 stretched along (ax,ay,az), 2 flat on ground; +4 ignores fog
    add(x, y, z, w, h, rot, frame, r, g, b, a, mode, ax, ay, az) {
      if (this.n >= this.cap || a <= 0) return;
      const i = this.n++, p = this.pos.array, q = this.axis.array, d = this.dim.array, c = this.col.array;
      p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
      q[i * 3] = ax || 0; q[i * 3 + 1] = ay || 0; q[i * 3 + 2] = az || 0;
      d[i * 4] = w; d[i * 4 + 1] = h; d[i * 4 + 2] = rot; d[i * 4 + 3] = frame + 16 * (mode || 0);
      c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; c[i * 4 + 3] = a;
    }
    // glowing line between two points
    line(x0, y0, z0, x1, y1, z1, width, r, g, b, a, mode) {
      this.add((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, width, width, 0, F.streak, r, g, b, a, mode || 1, x1 - x0, y1 - y0, z1 - z0);
    }
    flush() {
      const n = this.n;
      this.geo.instanceCount = n; this.mesh.visible = n > 0;
      if (!n) return;
      for (const [a, k] of [[this.pos, 3], [this.axis, 3], [this.dim, 4], [this.col, 4]]) {
        if (a.clearUpdateRanges) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); }
        a.needsUpdate = true;
      }
    }
  }

  // ---------------------------------------------------------------- post processing: bloom, tone map, grade
  function makePost(gl) {
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const scene = new THREE.Scene();
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const quad = new THREE.Mesh(tri); quad.frustumCulled = false; scene.add(quad);
    const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const mk = (fs, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false }, extra));
    const down = mk(`uniform sampler2D tSrc; uniform vec2 px; uniform float thresh; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
        c += texture2D(tSrc, vUv + px * vec2(-1.0,-1.0)).rgb + texture2D(tSrc, vUv + px * vec2(1.0,-1.0)).rgb + texture2D(tSrc, vUv + px * vec2(-1.0,1.0)).rgb + texture2D(tSrc, vUv + px).rgb;
        c /= 8.0;
        if (thresh > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= max(l - thresh, 0.0) / max(l, 1e-4); c = min(c, vec3(5.0)); }
        gl_FragColor = vec4(c, 1.0); }`, { tSrc: { value: null }, px: { value: new THREE.Vector2() }, thresh: { value: 0 } });
    const up = mk(`uniform sampler2D tSrc; uniform vec2 px; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv + px * vec2(-1.0,0.0)).rgb + texture2D(tSrc, vUv + px * vec2(1.0,0.0)).rgb + texture2D(tSrc, vUv + px * vec2(0.0,-1.0)).rgb + texture2D(tSrc, vUv + px * vec2(0.0,1.0)).rgb;
        gl_FragColor = vec4(c * 0.25, 1.0); }`, { tSrc: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    const comp = mk(`uniform sampler2D tScene; uniform sampler2D tBloom; uniform float bloom; uniform float flash; uniform float time; varying vec2 vUv;
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * bloom;
        c = aces(c * 1.04);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 0.84);
        c *= mix(vec3(0.9, 0.99, 1.08), vec3(1.07, 1.0, 0.9), smoothstep(0.02, 0.55, l));
        c = pow(max(c, 0.0), vec3(1.0 / 2.2));
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.3);
        vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.72;
        c = mix(c, vec3(1.0, 0.93, 0.8), flash);
        c += (fract(sin(dot(vUv * 1000.0 + fract(time), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 55.0;
        gl_FragColor = vec4(c, 1.0); }`, { tScene: { value: null }, tBloom: { value: null }, bloom: { value: 0.75 }, flash: { value: 0 }, time: { value: 0 } });
    let main = null, mips = [];
    const rt = (w, h, o) => new THREE.WebGLRenderTarget(w, h, Object.assign({ type: THREE.HalfFloatType, depthBuffer: false }, o));
    const pass = (mat_, target) => { quad.material = mat_; gl.setRenderTarget(target); gl.render(scene, cam); };
    return {
      comp,
      resize(w, h, samples) {
        if (main) main.dispose();
        for (const m of mips) m.dispose();
        main = rt(w, h, { depthBuffer: true, samples });
        mips = [];
        for (let i = 1; i <= 4; i++) mips.push(rt(Math.max(1, w >> i), Math.max(1, h >> i)));
      },
      get target() { return main; },
      render(time, flash, levels) {
        let src = main;
        gl.autoClear = false;
        for (let i = 0; i < levels; i++) {
          down.uniforms.tSrc.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.thresh.value = i ? 0 : 1.2;
          pass(down, mips[i]); src = mips[i];
        }
        for (let i = levels - 1; i > 0; i--) {
          up.uniforms.tSrc.value = mips[i].texture; up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height);
          pass(up, mips[i - 1]);
        }
        comp.uniforms.tScene.value = main.texture; comp.uniforms.tBloom.value = mips[0].texture; comp.uniforms.flash.value = flash; comp.uniforms.time.value = time;
        comp.uniforms.bloom.value = 0.95 / Math.max(1, levels - 1);
        pass(comp, null);
        gl.autoClear = true;
      },
    };
  }

  // ---------------------------------------------------------------- icons: rendered 3D portraits
  let iconGl = null, iconScene, iconCam, iconMat, iconDead = false;
  const iconCache = new Map(), iconBatches = new Map();
  onTextures(() => iconCache.clear());
  function initIconGl(px) {
    if (iconGl) return;
    const cv = mkCanvas(px, px);
    iconGl = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    iconGl.toneMapping = THREE.ACESFilmicToneMapping; iconGl.toneMappingExposure = 1.65;
    iconScene = new THREE.Scene(); iconScene.environment = makeEnv(iconGl);
    const sun = new THREE.DirectionalLight(0xffe4c0, 3.2); sun.position.set(1, 2, 2.2); iconScene.add(sun);
    const rim = new THREE.DirectionalLight(0x78b4ff, 2.2); rim.position.set(-2, 1.2, -1.5); iconScene.add(rim);
    iconScene.add(new THREE.HemisphereLight(0xbcd4ff, 0x503c2c, 0.9));
    iconCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    iconMat = batchMaterial(worldUniforms());
    cv.addEventListener('webglcontextlost', () => { iconDead = true; });
  }
  function renderIcon(type, px, color, nation) {
    const key = type + '|' + px + '|' + color + '|' + nation;
    let out = iconCache.get(key);
    if (out) return out;
    initIconGl(px);
    iconGl.setSize(px, px, false);
    const d = MC.DEFS[type], team = new THREE.Color(color);
    const list = [];
    const put = (id, matrix) => {
      id = vid(id, nation);
      for (const p of model(id).parts) {
        const k = id + '#' + model(id).parts.indexOf(p);
        let b = iconBatches.get(k);
        if (!b) { b = new Batch(iconScene, p.geo, iconMat, false); iconBatches.set(k, b); }
        const mm = new THREE.Matrix4().makeTranslation(p.pivot[0], p.pivot[1], p.pivot[2]).premultiply(matrix);
        b.n = 0; b.add(mm, team, 0, 0, 1, 0); b.flush(); list.push(b);
      }
    };
    const I = new THREE.Matrix4();
    if (d.role === 'wall') { const e = d.faction === 'ember' ? 'e' : 'm'; put('wallpost:' + e, I); put('wallarm:' + e, I); }
    else put(type, I);
    const box = new THREE.Box3();
    for (const b of list) { const tmp = b.base.boundingBox.clone(); const m4 = new THREE.Matrix4(); b.mesh.getMatrixAt(0, m4); box.union(tmp.applyMatrix4(m4)); }
    const c = box.getCenter(new THREE.Vector3());
    const yaw = d.kind === 'building' ? 0.55 : 0.75, pitch = 0.55;
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    iconCam.position.copy(c).addScaledVector(dir, 20); iconCam.lookAt(c); iconCam.updateMatrixWorld();
    let half = 0.1;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(iconCam.matrixWorldInverse); half = Math.max(half, Math.abs(v.x), Math.abs(v.y)); }
    half *= d.kind === 'building' ? 0.98 : 0.93;
    iconCam.left = -half; iconCam.right = half; iconCam.top = half; iconCam.bottom = -half; iconCam.updateProjectionMatrix();
    iconGl.render(iconScene, iconCam);
    for (const b of list) b.mesh.visible = false;
    out = mkCanvas(px, px);
    out.getContext('2d').drawImage(iconGl.domElement, 0, 0);
    iconCache.set(key, out);
    return out;
  }
  // ---------------------------------------------------------------- menu artwork: posed dioramas
  // spec: { items: [{ id, x, y, z, yaw, s, color, char }], fit: { frac, footAt, xAt }, fog, key, rim, ground }
  // Returns a transparent canvas plus project(x, y, z) -> [px, py] so the caller can paint around it.
  let sceneMat = null, fadeTex = null;
  function renderScene(spec, w, h) {
    initIconGl(64);
    if (!sceneMat) {
      sceneMat = batchMaterial(worldUniforms());
      const c = mkCanvas(256, 256), g = c.getContext('2d'), grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
      grad.addColorStop(0, '#fff'); grad.addColorStop(0.45, '#fff'); grad.addColorStop(1, '#000');
      g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
      fadeTex = new THREE.CanvasTexture(c);
    }
    const scene = new THREE.Scene();
    scene.environment = iconScene.environment;
    scene.fog = new THREE.Fog(spec.fog || '#203040', 1, 2);
    const key = new THREE.DirectionalLight(spec.key || '#ffe4c0', 3.4); key.position.set(3, 5, 5);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 30 });
    const rim = new THREE.DirectionalLight(spec.rim || '#78b4ff', 5); rim.position.set(-4, 2.5, -4);
    const rim2 = new THREE.DirectionalLight(spec.rim || '#78b4ff', 2.4); rim2.position.set(5, 1.5, -3);
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.9); fill.position.set(-2, 1.5, 6);
    scene.add(key, rim, rim2, fill, new THREE.HemisphereLight(0xbcd4ff, 0x503c2c, 0.65));
    const list = [], boxes = [];
    for (const it of spec.items) {
      const team = new THREE.Color(it.color || '#3fa9f5'), box = new THREE.Box3();
      const at = new THREE.Matrix4().compose(new THREE.Vector3(it.x || 0, it.y || 0, it.z || 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(it.tilt || 0, it.yaw || 0, it.roll || 0, 'YXZ')), new THREE.Vector3(1, 1, 1).multiplyScalar(it.s || 1));
      for (const p of model(vid(it.id, it.nation)).parts) {
        const b = new Batch(scene, p.geo, sceneMat, true);
        const mm = new THREE.Matrix4().makeTranslation(p.pivot[0], p.pivot[1], p.pivot[2]).premultiply(at);
        b.add(mm, team, it.char || 0, 0, 1, it.phase || 0, it.pose); b.flush(); list.push(b);
        if (!p.geo.boundingBox) p.geo.computeBoundingBox();
        box.union(p.geo.boundingBox.clone().applyMatrix4(mm));
      }
      boxes.push(box);
    }
    const fit = spec.fit, hero = boxes[0], fov = fit.fov || 30, tan = Math.tan(fov * Math.PI / 360);
    const viewH = (hero.max.y - hero.min.y) / fit.frac, viewW = viewH * w / h, dist = viewH / 2 / tan;
    const centre = hero.getCenter(new THREE.Vector3());
    const look = new THREE.Vector3(centre.x + (0.5 - fit.xAt) * viewW, hero.min.y + (fit.footAt - 0.5) * viewH, centre.z);
    const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 200);
    cam.position.set(look.x, look.y + dist * (fit.lift == null ? 0.16 : fit.lift), look.z + dist);
    cam.lookAt(look); cam.updateMatrixWorld();
    scene.fog.near = dist + 1.5; scene.fog.far = dist + 16;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: spec.ground || '#3a3a3a', map: tex('rock_c', '#777777'), alphaMap: fadeTex, transparent: true, roughness: 0.92, metalness: 0.05 }));
    ground.material.map.repeat.set(14, 14);
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.005; ground.receiveShadow = true; ground.renderOrder = -1;
    scene.add(ground);
    iconGl.shadowMap.enabled = true; iconGl.shadowMap.type = THREE.PCFSoftShadowMap;
    iconGl.setSize(w, h, false);
    iconGl.toneMappingExposure = 1.45;
    iconGl.render(scene, cam);
    iconGl.toneMappingExposure = 1.65;
    iconGl.shadowMap.enabled = false;
    const out = mkCanvas(w, h);
    out.getContext('2d').drawImage(iconGl.domElement, 0, 0);
    for (const b of list) { b.mesh.geometry.dispose(); b.mesh.dispose(); }
    ground.geometry.dispose(); ground.material.dispose(); key.shadow.dispose();
    const v = new THREE.Vector3();
    return { canvas: out, project: (x, y, z) => { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; } };
  }
  const art3d = {
    scene: (spec, w, h) => (iconDead ? null : renderScene(spec, w, h)),
    ready: (fn) => onTextures(fn),
    // nation: optional, gives that nation's variant of a shared unit or building
    icon(type, ctx, size, color, nation) {
      const d = MC.DEFS && MC.DEFS[type];
      if (!d || iconDead) return ART2D.icon(type, ctx, size, color);
      try {
        const k = Math.min(2.5, globalThis.devicePixelRatio || 1);
        const img = renderIcon(type, Math.max(32, Math.round(size * k)), color || '#3fa9f5', nation || d.nation || '');
        ctx.drawImage(img, 0, 0, size, size);
      } catch (e) { console.warn('3d icon', type, e); iconDead = true; ART2D.icon(type, ctx, size, color); }
    },
  };

  // ---------------------------------------------------------------- map themes, terrain, water
  const NEUTRAL = '#a89f8c';
  const WATER_Y = -0.18;
  const TER = () => MC.TERRAIN || { GRASS: 0, SAND: 1, WATER: 2, ROCK: 3, ROAD: 4, BRIDGE: 5, TREE: 6 };
  // base: ground layer index, tint and saturation of that layer; hex colours feed water and minimap
  const themeOf = (map) => {
    const s = String((map && map.theme) || '').toLowerCase();
    if (/snow|winter|frost|ice/.test(s)) return { base: 5, tint: [0.62, 0.66, 0.72], sat: 0.6, grass: '#96a0a4', sand: '#8d8a84', water: '#243a46', deep: '#0b1620', road: '#4d4c4e', rock: '#62676e' };
    if (/desert|sand|dune|canyon/.test(s)) return { base: 2, tint: [1.0, 0.82, 0.58], sat: 0.85, grass: '#9c7f52', sand: '#a08860', water: '#274a4c', deep: '#0b2026', road: '#5e5348', rock: '#7a5842' };
    return { base: 0, tint: [0.52, 0.6, 0.46], sat: 0.76, grass: '#484c30', sand: '#75654a', water: '#213c49', deep: '#0a161f', road: '#46433e', rock: '#5a5750' };
  };
  const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  function indicator(map, test) {
    const W = map.width, H = map.height, a = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) a[i] = test(map.terrain[i]) ? 1 : 0;
    return (x, y) => { // bilinear, tile centres at +0.5
      const fx = clamp(x - 0.5, 0, W - 1.001), fy = clamp(y - 0.5, 0, H - 1.001), xi = fx | 0, yi = fy | 0, u = fx - xi, v = fy - yi, i = yi * W + xi;
      return lerp(lerp(a[i], a[i + 1], u), lerp(a[i + W], a[i + W + 1], u), v);
    };
  }
  function fields(map) {
    const K = TER();
    const water = indicator(map, (t) => t === K.WATER || t === K.BRIDGE);
    const rock = indicator(map, (t) => t === K.ROCK);
    const wf = (x, y) => water(x + (noise(x * 1.3, y * 1.3) - 0.5) * 0.5, y + (noise(x * 1.3 + 40, y * 1.3) - 0.5) * 0.5);
    const height = (x, y) => {
      const w = wf(x, y), r = rock(x, y);
      let h = (fbm(x * 0.9, y * 0.9) - 0.5) * 0.045;
      h -= smooth(0.3, 0.78, w) * 0.72;
      if (r > 0.2) h += smooth(0.36, 0.78, r) * (0.3 + noise(x * 2.1, y * 2.1) * 0.35 + noise(x * 5.3, y * 5.3) * 0.12);
      return h;
    };
    return { water, rock, wf, height };
  }

  // control maps: where each ground layer goes (splat) and the large-scale colour variation (tint)
  function paintGround(map, th, fl) {
    const W = map.width, H = map.height, K = TER(), P = Math.max(6, Math.floor(768 / Math.max(W, H)));
    const w_ = W * P, h_ = H * P, splat = new Uint8Array(w_ * h_ * 4), tint = new Uint8Array(w_ * h_ * 4);
    const sand = indicator(map, (t) => t === K.SAND), road = indicator(map, (t) => t === K.ROAD), tree = indicator(map, (t) => t === K.TREE);
    for (let py = 0; py < h_; py++) for (let px = 0; px < w_; px++) {
      const x = (px + 0.5) / P, y = (py + 0.5) / P, i = (py * w_ + px) * 4;
      const wx = x + (fbm(x * 1.6, y * 1.6) - 0.5) * 0.9, wy = y + (fbm(x * 1.6 + 33, y * 1.6 + 11) - 0.5) * 0.9;
      const rk = fl.rock(wx, wy), w = fl.wf(x, y);
      let dirt = smooth(0.56, 0.8, fbm(x * 0.42 + 9, y * 0.42 + 91)) * 0.85;
      dirt = Math.max(dirt, smooth(0.1, 0.7, tree(wx, wy)) * 0.6, smooth(0.08, 0.4, rk) * 0.9);
      const rd = road(x + (wx - x) * 0.22, y + (wy - y) * 0.22);
      dirt = Math.max(dirt, smooth(0.15, 0.42, rd));
      const sd = Math.max(smooth(0.3, 0.7, sand(wx, wy)), smooth(0.08, 0.28, w));
      splat[i] = clamp(dirt, 0, 1) * 255; splat[i + 1] = sd * 255; splat[i + 2] = smooth(0.42, 0.56, rd) * 255; splat[i + 3] = smooth(0.3, 0.62, rk) * 255;
      let shade = 0.78 + fbm(x * 0.19 + 4, y * 0.19 + 2) * 0.5;
      shade *= 1 - smooth(0.56, 0.7, fbm(x * 0.37 + 51, y * 0.37 + 7)) * 0.25;
      shade *= 1 - smooth(0.26, 0.5, w) * 0.4;
      shade *= 1 - smooth(0.2, 0.9, tree(x, y)) * 0.25;
      const dry = smooth(0.46, 0.7, fbm(x * 0.13 + 70, y * 0.13 + 30));
      tint[i] = clamp(shade * (1 + dry * 0.22), 0, 2) * 127; tint[i + 1] = clamp(shade * (1 + dry * 0.04), 0, 2) * 127; tint[i + 2] = clamp(shade * (1 - dry * 0.08), 0, 2) * 127; tint[i + 3] = 255;
    }
    return { splat: dataTex(splat, w_, h_), tint: dataTex(tint, w_, h_) };
  }

  function buildTerrain(map, th, fl, u) {
    const group = new THREE.Group(), W = map.width, H = map.height;
    const ctl = paintGround(map, th, fl);
    const mat_ = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, envMapIntensity: 0.6 });
    const tu = { uAlb: { value: layerArray('c', true) }, uNrm: { value: layerArray('n', false) }, uSplat: { value: ctl.splat }, uTint: { value: ctl.tint }, uBase: { value: th.base }, uBaseTint: { value: new THREE.Color().setRGB(...th.tint) }, uSat: { value: th.sat } };
    mat_.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u, tu);
      sh.vertexShader = 'varying vec3 vWp; varying vec3 vWn;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn = normal;');
      sh.fragmentShader = `precision highp sampler2DArray;
        varying vec3 vWp; varying vec3 vWn; uniform sampler2D uNoise, uSplat, uTint; uniform sampler2DArray uAlb, uNrm; uniform float uBase, uSat; uniform vec3 uBaseTint; vec2 gBump = vec2(0.0);
        ` + FOG_GLSL + sh.fragmentShader
        .replace('#include <map_fragment>', `
        vec2 uv = vWp.xz * 0.3, dx = dFdx(uv), dy = dFdy(uv);
        vec4 sp = texture2D(uSplat, vWp.xz / uMap);
        float nz = texture2D(uNoise, vWp.xz * 0.37).r - 0.5;
        vec3 col = textureGrad(uAlb, vec3(uv, uBase), dx, dy).rgb * uBaseTint;
        vec3 far = textureGrad(uAlb, vec3(uv * 0.23 + 0.41, uBase), dx * 0.23, dy * 0.23).rgb * uBaseTint;
        col = mix(col, far, 0.38);
        vec3 nrm = textureGrad(uNrm, vec3(uv, uBase), dx, dy).xyz * 2.0 - 1.0;
        #define LAYER(W, L, SC, TINT) { float w_ = W; if (w_ > 0.005) { vec2 q = uv * SC; vec3 c = textureGrad(uAlb, vec3(q, L), dx * SC, dy * SC).rgb; float k = smoothstep(0.18, 0.86, w_ + nz * 0.5 + (c.g - 0.12) * 0.6) * min(1.0, w_ * 4.0); col = mix(col, c * TINT, k); nrm = mix(nrm, textureGrad(uNrm, vec3(q, L), dx * SC, dy * SC).xyz * 2.0 - 1.0, k); } }
        LAYER(sp.r * 0.92, 1.0, 1.15, vec3(0.95, 1.05, 1.0))
        LAYER(sp.g, 2.0, 1.0, vec3(0.72, 0.66, 0.55))
        LAYER(sp.a, 3.0, 0.8, vec3(1.25))
        LAYER(sp.b, 4.0, 1.3, vec3(1.0))
        float cliff = max(smoothstep(0.93, 0.7, vWn.y), smoothstep(0.14, 0.45, vWp.y));
        if (cliff > 0.0) {
          vec2 q = vec2((vWp.x + vWp.z) * 0.42, vWp.y * 0.9);
          col = mix(col, texture(uAlb, vec3(q, 3.0)).rgb * (0.9 + vWp.y * 0.8) * 1.3, cliff);
        }
        col *= texture2D(uTint, vWp.xz / uMap).rgb * 2.0;
        float lum = dot(col, vec3(0.25, 0.6, 0.15));
        diffuseColor.rgb = mix(vec3(lum), col, uSat);
        gBump = nrm.xy;`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gBump.x, 0.0, -gBump.y, 0.0)).xyz * 0.95);')
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWp.xz);');
    };
    const CH = 16, RES = 4;
    for (let cy = 0; cy < H; cy += CH) for (let cx = 0; cx < W; cx += CH) {
      const w = Math.min(CH, W - cx), h = Math.min(CH, H - cy), nx = w * RES, ny = h * RES;
      const pos = new Float32Array((nx + 1) * (ny + 1) * 3), nor = new Float32Array(pos.length), idx = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const k = j * (nx + 1) + i, x = cx + i / RES, z = cy + j / RES, e = 1 / RES;
        pos[k * 3] = x; pos[k * 3 + 1] = fl.height(x, z); pos[k * 3 + 2] = z;
        _n.set(fl.height(x - e, z) - fl.height(x + e, z), 2 * e, fl.height(x, z - e) - fl.height(x, z + e)).normalize();
        nor[k * 3] = _n.x; nor[k * 3 + 1] = _n.y; nor[k * 3 + 2] = _n.z;
      }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setIndex(idx); geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat_); mesh.receiveShadow = true; mesh.castShadow = true;
      group.add(mesh);
    }
    group.userData.ctl = [ctl.splat, ctl.tint];
    // water
    const R = 4, sw = W * R, sh_ = H * R, data = new Uint8Array(sw * sh_ * 4);
    let any = false;
    for (let j = 0; j < sh_; j++) for (let i = 0; i < sw; i++) { const v = fl.wf((i + 0.5) / R, (j + 0.5) / R); data[(j * sw + i) * 4] = v * 255; if (v > 0.3) any = true; }
    if (any) {
      const shore = dataTex(data, sw, sh_);
      const wm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uShore: { value: shore }, uTime: u.uTime, uFog: u.uFog, uMap: u.uMap, uNoise: u.uNoise, uShallow: { value: new THREE.Color(th.water).multiplyScalar(1.7) }, uDeep: { value: new THREE.Color(th.deep) } },
        vertexShader: 'varying vec3 vWp; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `uniform sampler2D uShore; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uShallow; uniform vec3 uDeep; varying vec3 vWp;` + FOG_GLSL + `
          void main(){
            vec2 p = vWp.xz;
            float w = texture2D(uShore, p / uMap).r;
            if (w < 0.28) discard;
            float t = uTime;
            vec2 g = vec2(0.0);
            g += (texture2D(uNoise, p * 0.11 + vec2(t * 0.018, t * 0.011)).rg - 0.5) * 0.3;
            g += (texture2D(uNoise, p * 0.29 - vec2(t * 0.024, -t * 0.016)).rg - 0.5) * 0.14;
            // three swells crossing at angles, their crests bent by the noise
            float bend = texture2D(uNoise, p * 0.07).r * 5.0;
            g += vec2(0.92, 0.39) * cos(dot(p, vec2(0.92, 0.39)) * 1.7 + t * 1.3 + bend) * 0.13;
            g += vec2(-0.37, 0.93) * cos(dot(p, vec2(-0.37, 0.93)) * 2.9 + t * 1.8 + bend) * 0.09;
            g += vec2(0.6, -0.8) * cos(dot(p, vec2(0.6, -0.8)) * 4.7 + t * 2.4) * 0.045;
            vec3 n = normalize(vec3(-g.x * 0.75, 1.0, -g.y * 0.75));
            vec3 v = normalize(vec3(0.0, ${SINP.toFixed(4)}, ${COSP.toFixed(4)}));
            vec3 r = reflect(-v, n);
            float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 3.0);
            vec3 sky = mix(vec3(0.5, 0.52, 0.55), vec3(0.1, 0.2, 0.38), clamp(r.y * 1.2 - 0.2, 0.0, 1.0));
            float depth = smoothstep(0.42, 0.96, w);
            vec3 c = mix(uShallow, uDeep, depth);
            c = mix(c, sky, clamp(fres * 2.2, 0.0, 0.75));
            // light playing on the shallows
            float web = 1.0 - abs(texture2D(uNoise, p * 0.55 + g * 0.3 + t * 0.012).g - texture2D(uNoise, p * 0.47 - g * 0.3 - t * 0.015).r) * 3.0;
            c += uShallow * pow(clamp(web, 0.0, 1.0), 4.0) * (1.0 - depth) * 0.45;
            vec3 l = normalize(vec3(-0.6, 0.72, 0.36));
            c += vec3(1.4, 1.15, 0.85) * pow(max(dot(r, l), 0.0), 90.0);
            float fn = texture2D(uNoise, p * 0.62 + vec2(t * 0.03, 0.0)).g;
            float band = smoothstep(0.62, 0.45, w + (fn - 0.5) * 0.16 + sin(t * 1.3 + p.x + p.y) * 0.02);
            float surf = smoothstep(0.55, 0.75, fn + 0.25 * sin(w * 46.0 - t * 2.2)) * smoothstep(0.75, 0.55, w);
            c = mix(c, vec3(0.42, 0.45, 0.44), clamp(band * 0.4 + surf * 0.35, 0.0, 0.7));
            float a = smoothstep(0.28, 0.46, w) * (0.62 + 0.36 * depth);
            gl_FragColor = vec4(applyFog(c, p), a);
          }`,
      });
      const plane = new THREE.PlaneGeometry(W, H); plane.rotateX(-Math.PI / 2); plane.translate(W / 2, WATER_Y, H / 2);
      const mesh = new THREE.Mesh(plane, wm); mesh.renderOrder = 1;
      group.add(mesh);
      group.userData.shore = shore;
    }
    return group;
  }
  function disposeGroup(g) {
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    for (const t of g.userData.ctl || []) t.dispose();
    if (g.userData.shore) g.userData.shore.dispose();
  }

  // ---------------------------------------------------------------- renderer
  function create3d(canvas, glCanvas) {
    const gl = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    if (!gl.capabilities.isWebGL2) throw new Error('WebGL2 required');
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.setClearColor(0x050404, 1);
    const ctx = canvas.getContext('2d');
    const U = worldUniforms();
    const scene = new THREE.Scene();
    scene.environment = makeEnv(gl);
    const sun = new THREE.DirectionalLight(0xffdcb4, 4.0);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2.5;
    const SUN = new THREE.Vector3(-0.66, 0.56, 0.36).normalize();
    scene.add(sun, sun.target);
    scene.add(new THREE.HemisphereLight(0x93a6c4, 0x3c2e20, 0.8));
    const lamps = [];
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xff8a30, 0, 8, 2); l.position.y = -5; scene.add(l); lamps.push(l); }
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
    const bmat = batchMaterial(U), lmat = leafMaterial(U);
    const atlas = makeAtlas();
    const contactS = new Sprites(scene, atlas, U, 2200, false, 1);
    const decalS = new Sprites(scene, atlas, U, 1600, false, 2);
    const alphaS = new Sprites(scene, atlas, U, 3600, false, 3);
    const addS = new Sprites(scene, atlas, U, 4200, true, 4);
    const post = makePost(gl);
    const shieldGeo = new THREE.SphereGeometry(1, 28, 14, 0, TAU, 0, Math.PI / 2);
    const domes = [];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(shieldGeo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uA: { value: 0 }, uTime: U.uTime },
        vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform float uA; uniform float uTime; varying vec3 vN; varying vec3 vP; void main(){ float f = pow(1.0 - abs(vN.z), 2.0); float hex = step(0.9, fract(vP.y * 7.0 - uTime)) + step(0.94, fract(atan(vP.z, vP.x) * 4.0 + uTime * 0.4)); gl_FragColor = vec4(vec3(2.4, 1.2, 0.25) * (f + hex * 0.25 + 0.05), uA); }',
      }));
      m.visible = false; m.renderOrder = 5; scene.add(m); domes.push(m);
    }

    const camera = { x: 0, y: 0, zoom: 1 };
    let vw = 800, vh = 600, dpr = 1, quality = 2, shakeAmt = 0, shx = 0, shy = 0, lastNow = 0, frameNo = 0;
    let scars = [], map = null, theme = null, terrain = null, fl = null, statics = null, staticSum = 0;
    let fogTex = null, fogBuf = null, fogKey = '';
    let mini = null, miniT = -99;
    let perfT = 0, perfN = 0, goodT = 0;
    const batches = new Map(), walls = new Map();
    const lightFx = [];
    // battle state
    const MAXPARTS = 3200, MAXDECALS = 240, MAXBODIES = 140, MAXCHUNKS = 260;
    let parts = [], decals = [], bodies = [], chunks = [], queue = [], recs = new Map(), seenFx = new WeakSet(), seenDeath = new WeakSet();
    let lastGameT = 0, gdt = 0, gameRate = 1, lastAdvance = 0, vt = 0, flashAmt = 0, curGame = null, capScale = 1;
    const view_ = { x0: 0, x1: 0, z0: 0, z1: 0 };

    const r = { camera };
    const scale = () => PX * camera.zoom;

    function applyQuality() {
      const d = globalThis.devicePixelRatio || 1;
      dpr = quality === 2 ? Math.min(1.75, d) : quality === 1 ? Math.min(1.15, d) : Math.min(0.8, d);
      const w = Math.max(1, Math.round(vw * dpr)), h = Math.max(1, Math.round(vh * dpr));
      gl.setPixelRatio(1); gl.setSize(w, h, false);
      post.resize(w, h, quality === 2 ? 4 : quality === 1 ? 2 : 0);
      const sm = quality === 2 ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
      sun.castShadow = quality > 0;
      capScale = quality === 2 ? 1 : quality === 1 ? 0.65 : 0.4;
    }
    r.resize = () => {
      vw = canvas.clientWidth || globalThis.innerWidth || 800;
      vh = canvas.clientHeight || globalThis.innerHeight || 600;
      const d = Math.min(2, globalThis.devicePixelRatio || 1);
      canvas.width = Math.round(vw * d); canvas.height = Math.round(vh * d);
      applyQuality();
    };
    function clampCam() {
      camera.zoom = clamp(camera.zoom || 1, 0.35, 2.5);
      if (!map) return;
      const hw = vw / 2 / scale(), hh = vh / 2 / (scale() * SINP), m = 4;
      const lim = (v, half, size) => { const a = half - m, b = size - half + m; return a > b ? size / 2 : clamp(v, a, b); };
      camera.x = lim(camera.x, hw, map.width); camera.y = lim(camera.y, hh, map.height);
    }
    r.worldToScreen = (x, y) => ({ x: (x - camera.x) * scale() + vw / 2, y: (y - camera.y) * scale() * SINP + vh / 2 });
    r.screenToWorld = (px, py) => ({ x: (px - vw / 2) / scale() + camera.x, y: (py - vh / 2) / (scale() * SINP) + camera.y });
    r.pan = (dx, dy) => { camera.x += dx / scale(); camera.y += dy / (scale() * SINP); clampCam(); };
    r.centerOn = (x, y) => { camera.x = x; camera.y = y; clampCam(); };
    r.shake = (a) => { a = a == null ? 6 : a; shakeAmt = Math.min(26, Math.max(shakeAmt, a <= 1 ? a * 12 : a)); };

    // ------------------------------------------------ models and instances
    const colCache = new Map();
    const color = (hex) => { let c = colCache.get(hex); if (!c) { c = new THREE.Color(hex); colCache.set(hex, c); } return c; };
    function batchesFor(id) {
      let list = batches.get(id);
      if (!list) {
        const m = model(id);
        list = { m, parts: m.parts.map((p) => ({ p, b: new Batch(scene, p.geo, p.kind === 'leaf' ? lmat : bmat) })) };
        batches.set(id, list);
      }
      return list;
    }
    const _base = new THREE.Matrix4(), _part = new THREE.Matrix4(), _loc = new THREE.Matrix4(), _pos = new THREE.Vector3(), _scl = new THREE.Vector3(), _qq = new THREE.Quaternion(), _eu = new THREE.Euler();
    function compose(out, x, y, z, yaw, pitch, roll, sx, sy, sz) {
      _eu.set(roll || 0, yaw || 0, pitch || 0, 'YXZ');
      return out.compose(_pos.set(x, y, z), _qq.setFromEuler(_eu), _scl.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz));
    }
    const WHITE = new THREE.Color(1, 1, 1);
    const NO = {};
    // o: {chr, glow, alpha, phase, turret (relative yaw), time, only ('turret'|'body')}
    function put(id, matrix, team, o) {
      o = o || NO;
      for (const { p, b } of batchesFor(id).parts) {
        if (o.only && (o.only === 'turret') !== (p.kind === 'turret')) continue;
        let yaw = 0, roll = 0;
        if (p.kind === 'turret') yaw = o.turret || 0;
        else if (p.kind === 'spin') yaw = (o.time || 0) * p.speed;
        else if (p.kind === 'bob') roll = Math.sin((o.time || 0) * p.speed) * 0.2;
        if (p.kind === 'body' && !p.pivot[0] && !p.pivot[1] && !p.pivot[2]) b.add(matrix, team, o.chr, o.glow, o.alpha, o.phase, o.pose);
        else {
          compose(_loc, p.pivot[0], p.pivot[1], p.pivot[2], yaw, roll, 0);
          _part.multiplyMatrices(matrix, _loc);
          if (p.kind === 'spin' && p.speed >= 10 && o.time) {
            // fast rotors smear into a disc: three dithered copies a third of a blade gap apart
            const al = (o.alpha == null ? 1 : o.alpha) * 0.42;
            for (let k = 0; k < 3; k++) {
              compose(_loc, p.pivot[0], p.pivot[1], p.pivot[2], yaw + k * 0.5236, roll, 0);
              _part.multiplyMatrices(matrix, _loc);
              b.add(_part, team, o.chr, o.glow, al, o.phase, o.pose);
            }
          } else b.add(_part, team, o.chr, o.glow, o.alpha, o.phase, o.pose);
        }
      }
    }
    function putAt(id, x, y, z, yaw, s, team, o) { put(id, compose(_base, x, y, z, yaw, 0, 0, s == null ? 1 : s), team || WHITE, o); }

    // ------------------------------------------------ map
    function resetBattle() { parts = []; decals = []; bodies = []; chunks = []; queue = []; recs = new Map(); seenFx = new WeakSet(); seenDeath = new WeakSet(); lightFx.length = 0; flashAmt = 0; shakeAmt = 0; }
    function setMap(m) {
      map = m; theme = themeOf(m); fl = fields(m); mini = null; miniT = -99;
      resetBattle();
      if (terrain) { scene.remove(terrain); disposeGroup(terrain); }
      terrain = buildTerrain(m, theme, fl, U);
      scene.add(terrain);
      U.uMap.value.set(m.width, m.height);
      if (fogTex) fogTex.dispose();
      fogBuf = new Float32Array(m.width * m.height);
      fogTex = dataTex(new Uint8Array(m.width * m.height * 4).fill(255), m.width, m.height);
      U.uFog.value = fogTex; fogKey = '';
      buildStatics();
    }
    // trees, rocks, ground clutter, bridges: matrices are computed once, bucketed for culling
    const CELL = 8;
    const terrainSum = () => { let s = 0; const t = map.terrain; for (let i = 0; i < t.length; i++) s = (Math.imul(s, 31) + t[i]) | 0; return s; };
    function buildStatics() {
      staticSum = terrainSum();
      statics = new Map(); scars = [];
      const K = TER(), W = map.width, H = map.height;
      const add = (id, x, y, z, yaw, s, sy) => {
        const k = ((x / CELL) | 0) + ((z / CELL) | 0) * 1024;
        let list = statics.get(k);
        if (!list) statics.set(k, (list = []));
        list.push([id, new THREE.Matrix4().copy(compose(_base, x, y, z, yaw, 0, 0, s, sy == null ? s : sy, s))]);
      };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const t = map.terrain[y * W + x], h = hash(x, y, 60);
        if (t === K.TREE) {
          const id = theme.base === 2 ? (h < 0.65 ? 'dead' : 'oak') : h < 0.4 ? 'pine' : h < 0.72 ? 'pine2' : h < 0.9 ? 'oak' : 'dead';
          add(id, x + 0.5 + (hash(x, y, 62) - 0.5) * 0.36, 0, y + 0.5 + (hash(x, y, 63) - 0.5) * 0.36, hash(x, y, 64) * TAU, 0.82 + hash(x, y, 61) * 0.36);
          if (hash(x, y, 65) < 0.45) add('bush', x + 0.15 + hash(x, y, 66) * 0.7, 0, y + 0.15 + hash(x, y, 67) * 0.7, h * 9, 0.7);
        } else if (t === K.ROCK) {
          const px = x + 0.5 + (hash(x, y, 68) - 0.5) * 0.3, pz = y + 0.5 + (hash(x, y, 69) - 0.5) * 0.3;
          if (hash(x, y, 76) < 0.68) add(h < 0.22 ? 'crag' : 'boulder', px, fl.height(px, pz) - 0.18, pz, hash(x, y, 70) * TAU, 0.8 + hash(x, y, 71) * 0.45, 0.7 + hash(x, y, 72) * 0.7);
          if (hash(x, y, 73) < 0.5) add('boulder', x + hash(x, y, 74), fl.height(x, y) - 0.1, y + hash(x, y, 75), h * 20, 0.45);
        } else if (t === K.BRIDGE) {
          const solid = (a, b) => a >= 0 && b >= 0 && a < W && b < H && (map.terrain[b * W + a] === K.BRIDGE || map.terrain[b * W + a] === K.ROAD);
          const vert = (solid(x, y - 1) ? 1 : 0) + (solid(x, y + 1) ? 1 : 0) > (solid(x - 1, y) ? 1 : 0) + (solid(x + 1, y) ? 1 : 0);
          add('bridge', x + 0.5, 0, y + 0.5, vert ? Math.PI / 2 : 0, 1);
          const open = (a, b) => a >= 0 && b >= 0 && a < W && b < H && map.terrain[b * W + a] === K.WATER;
          if (vert) { for (const s of [-1, 1]) if (open(x + s, y)) add('rail', x + 0.5 + s * 0.48, 0, y + 0.5, Math.PI / 2, 1); }
          else for (const s of [-1, 1]) if (open(x, y + s)) add('rail', x + 0.5, 0, y + 0.5 + s * 0.48, 0, 1);
        }
        if (t === K.GRASS || t === K.SAND) {
          const g = hash(x, y, 140);
          if (g < 0.012) scars.push([hash(x, y, 142) < 0.5 ? F.crater : F.scorch, x + 0.5, y + 0.5, 0.7 + hash(x, y, 141) * 1.3, hash(x, y, 143) * TAU]);
          else if (g < 0.0148) add('junk', x + 0.5, 0, y + 0.5, g * 9000, 1.4);
          else if (g < 0.0162) add('ruin', x + 0.5, 0, y + 0.5, hash(x, y, 144) * TAU, 0.85);
          else if (g < 0.0172) { add('hulk', x + 0.5, 0, y + 0.5, hash(x, y, 145) * TAU, 1); scars.push([F.scorch, x + 0.5, y + 0.5, 1.4, g * 500]); }
          else if (g < 0.019) add('stakes', x + 0.5, 0, y + 0.5, hash(x, y, 146) * TAU, 1);
        }
        if ((t === K.GRASS || t === K.SAND) && hash(x, y, 80) < 0.3) add(hash(x, y, 81) < 0.7 ? 'tuft' : 'pebble', x + hash(x, y, 82), 0, y + hash(x, y, 83), hash(x, y, 84) * TAU, 0.7 + hash(x, y, 85) * 0.5);
      }
      for (const d of map.decor || []) {
        const k = String(d.kind), x = Number.isInteger(d.x) ? d.x + 0.5 : d.x, z = Number.isInteger(d.y) ? d.y + 0.5 : d.y, s = d.seed || 0;
        const id = /lily/.test(k) ? 'flotsam' : /bush|shrub/.test(k) ? 'bush' : /mush/.test(k) ? 'drum' : /rock|pebble|stone/.test(k) ? 'pebble' : /tuft|grass|reed/.test(k) ? 'tuft' : /stump|log/.test(k) ? 'stump' : 'junk';
        add(id, x, id === 'flotsam' ? 0 : 0, z, (s % 628) / 100, 0.8 + (s % 40) / 100);
      }
    }
    function drawStatics() {
      for (const [frame, x, z, size, rot] of scars) if (onScreen(x, z, size)) decalS.add(x, 0.03, z, size, size, rot, frame, frame === F.crater ? 0.2 : 0.03, frame === F.crater ? 0.16 : 0.025, frame === F.crater ? 0.11 : 0.02, 0.8, 2);
      for (let cz = Math.max(0, (view_.z0 / CELL) | 0); cz <= (view_.z1 / CELL) | 0; cz++) for (let cx = Math.max(0, (view_.x0 / CELL) | 0); cx <= (view_.x1 / CELL) | 0; cx++) {
        const list = statics.get(cx + cz * 1024);
        if (list) for (const [id, m] of list) put(id, m, WHITE);
      }
    }
    function drawOre() {
      if (!map.ore) return;
      const W = map.width, H = map.height;
      for (let y = Math.max(0, view_.z0 | 0); y < Math.min(H, view_.z1 + 1); y++) for (let x = Math.max(0, view_.x0 | 0); x < Math.min(W, view_.x1 + 1); x++) {
        const i = y * W + x, v = map.ore[i];
        if (!(v > 0)) continue;
        const gem = map.gems && map.gems[i] ? 1 : 0, fr = v / (gem ? r.maxGem : r.maxOre), lv = fr > 0.6 ? 2 : fr > 0.25 ? 1 : 0;
        const ox = x + 0.5 + (hash(x, y, 54) - 0.5) * 0.5, oz = y + 0.5 + (hash(x, y, 55) - 0.5) * 0.5;
        decalS.add(ox, 0.025, oz, 1.9, 1.9, hash(x, y, 56) * TAU, F.splat, gem ? 0.07 : 0.11, gem ? 0.02 : 0.072, gem ? 0.07 : 0.018, 0.5, 2);
        putAt((gem ? 'gem' : 'ore') + lv, ox, 0, oz, hash(x, y, 51) * TAU, 0.75 + hash(x, y, 57) * 0.55, WHITE);
        if (hash(x, y, (vt * 2) | 0) > (gem ? 0.95 : 0.98)) { const s = Math.sin((vt * 2 % 1) * Math.PI) * 0.45; addS.add(x + hash(x, y, 52), 0.3, y + hash(x, y, 53), s, s, 0.4, F.glow, 2.5, 2.2, 1.3, 1, 0); }
      }
    }

    // ------------------------------------------------ particles
    const onScreen = (x, z, m) => x > view_.x0 - m && x < view_.x1 + m && z > view_.z0 - m && z < view_.z1 + m;
    function emit(x, y, z, o, force) {
      if (!force && (parts.length >= MAXPARTS * capScale || !onScreen(x, z, 4))) return null;
      const p = Object.assign({ x, y, z, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, t: 0, life: 0.5, s0: 0.2, s1: 0.2, f: F.glow, add: true, r: 1, gg: 1, b: 1, a: 1, c2: null, rot: 0, vr: 0, stretch: 0, mode: 0, fin: 0 }, o);
      parts.push(p);
      return p;
    }
    const later = (delay, fn) => { if (queue.length < 240) queue.push({ t: delay, fn }); };
    function light(x, y, z, hex, intensity, life, dist) { if (lightFx.length < 40 && onScreen(x, z, 6)) lightFx.push({ x, y, z, hex, intensity, life, t: 0, dist }); }
    function decal(frame, x, z, size, o) {
      decals.push(Object.assign({ f: frame, x, z, w: size, h: size, rot: rnd(0, TAU), r: 1, g: 1, b: 1, a: 1, t: 0, life: 40, grow: 0 }, o));
      if (decals.length > MAXDECALS) decals.shift();
    }
    const scorch = (x, z, s, life) => decal(F.scorch, x, z, s, { r: 0.06, g: 0.04, b: 0.025, a: 0.8, life: life || 40 });
    const crater = (x, z, s, life) => decal(F.crater, x, z, s, { r: 0.3, g: 0.22, b: 0.15, a: 1, life: life || 45 });
    const blood = (x, z, s, o) => decal(F.splat, x, z, s, Object.assign({ r: 0.16, g: 0.004, b: 0.002, a: 0.92, life: 12 }, o));
    function body(b) { b.t = 0; bodies.push(b); if (bodies.length > MAXBODIES) bodies.shift(); return b; }
    const shakeAt = (x, z, a) => { if (onScreen(x, z, 3)) r.shake(a); };

    function sparks(x, y, z, n, speed, col) {
      col = col || [6, 3.2, 0.8];
      for (let i = 0; i < n * capScale + 1; i++) { const a = rnd(0, TAU), v = rnd(0.3, 1) * speed; emit(x, y, z, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.2, 1.3) * speed, g: 9, drag: 1.5, life: rnd(0.2, 0.65), s0: rnd(0.035, 0.065), s1: 0.02, f: F.streak, r: col[0], gg: col[1], b: col[2], mode: 1, stretch: 0.07 }); }
    }
    function debris(x, y, z, n, power, o) {
      o = o || {};
      for (let i = 0; i < n && chunks.length < MAXCHUNKS * capScale; i++) {
        const a = rnd(0, TAU), v = rnd(0.35, 1) * power;
        chunks.push({ x, y: y + 0.05, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.7, 1.8) * power + 1, rx: rnd(0, 6), ry: rnd(0, 6), vr: rnd(-12, 12), s: rnd(0.035, 0.11) * (o.size || 1), t: 0, life: rnd(1.4, 3), trail: o.trail && i % 2 === 0, team: o.team && i % 3 === 0 ? o.team : null });
      }
    }
    function smoke(x, y, z, o) {
      o = o || {};
      const s = o.s || rnd(0.3, 0.6), c = o.c || [0.028, 0.024, 0.022];
      emit(x, y, z, Object.assign({ vx: rnd(0.1, 0.4), vz: rnd(-0.12, 0.06), vy: rnd(0.4, 0.9), life: rnd(1.2, 2.6), f: SMOKES[(Math.random() * 3) | 0], add: false, r: c[0], gg: c[1], b: c[2], a: 0.78, s0: s * 0.7, s1: s * 2, rot: rnd(0, 6), vr: rnd(-0.5, 0.5), fin: 0.1 }, o));
    }
    function fire(x, y, z, o) {
      const s = (o && o.s) || rnd(0.2, 0.45);
      emit(x, y, z, Object.assign({ vy: rnd(0.35, 1), life: rnd(0.25, 0.6), f: FLAMES[(Math.random() * 3) | 0], add: true, r: 4.5, gg: 2.0, b: 0.45, c2: [1.1, 0.12, 0.01], a: 0.9, s0: s, s1: s * 0.45, rot: rnd(0, 6), vr: rnd(-3, 3) }, o));
    }
    const flashP = (x, y, z, s, life, col) => { col = col || [7, 4.6, 2.2]; emit(x, y, z, { life, s0: s * 0.7, s1: s * 1.25, f: F.glow, r: col[0], gg: col[1], b: col[2] }, true); };
    const ringP = (x, y, z, s0, s1, life, col, additive, a) => emit(x, y, z, { life, s0: s0 * 2.5, s1: s1 * 2.5, f: F.ring, add: additive !== false, r: col[0], gg: col[1], b: col[2], a: a == null ? 1 : a, mode: 2, ease: true }, true);
    function arc(x0, y0, z0, x1, y1, z1, width, col, alpha, sprite) {
      const n = clamp(Math.round(Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 3.5), 3, 22), amp = width * 3;
      let ax = x0, ay = y0, az = z0;
      for (let i = 1; i <= n; i++) {
        const k = i / n, j = i < n ? amp : 0;
        const bx = lerp(x0, x1, k) + rnd(-j, j), by = lerp(y0, y1, k) + rnd(-j, j), bz = lerp(z0, z1, k) + rnd(-j, j);
        if (sprite) { emit(ax + (bx - ax) / 2, ay + (by - ay) / 2, az + (bz - az) / 2, { life: sprite, s0: width, s1: width, f: F.streak, r: col[0], gg: col[1], b: col[2], mode: 1, axis: [bx - ax, by - ay, bz - az] }); }
        else { addS.line(ax, ay, az, bx, by, bz, width * 3.2, col[0] * 0.25, col[1] * 0.25, col[2] * 0.25, alpha); addS.line(ax, ay, az, bx, by, bz, width, col[0], col[1], col[2], alpha); }
        ax = bx; ay = by; az = bz;
      }
    }
    function splashFx(x, z, s) {
      ringP(x, WATER_Y + 0.03, z, 0.1, s * 1.8 + 0.25, 0.8, [0.6, 0.75, 0.8], false, 0.8);
      for (let i = 0; i < (10 + s * 12) * capScale; i++) { const a = rnd(0, TAU), v = rnd(0.2, 0.8 + s); emit(x, WATER_Y, z, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(1.5, 3.2 + s * 2), g: 9, life: rnd(0.4, 0.9), s0: rnd(0.07, 0.16), s1: 0.04, f: F.smoke, add: false, r: 0.62, gg: 0.74, b: 0.8, a: 0.9 }); }
      emit(x, 0.1, z, { vy: 1, life: 0.9, s0: s * 0.6, s1: s * 1.8 + 0.3, f: F.smoke, add: false, r: 0.7, gg: 0.8, b: 0.85, a: 0.7 });
    }
    // layered explosion: flash, light, fireball, shockwave, sparks, debris, black smoke, scorch
    function explode(x, y, z, size, o) {
      o = o || {};
      const s = size;
      const water = y < 0.3 && !o.noGround && isWater(x, z);
      if (water) splashFx(x, z, s);
      else if (y < 0.3 && !o.noGround && size >= 0.55) { if (size >= 1) crater(x, z, size * 1.5); scorch(x, z, size * rnd(2, 2.6)); }
      y = Math.max(0.05, y);
      flashP(x, y + 0.25, z, s * 1.5 + 0.45, 0.1, [5, 2.9, 1.2]);
      light(x, y + 0.6, z, 0xff8a2a, 6 + s * 14, 0.35 + s * 0.12, 3 + s * 4);
      const nf = Math.round((7 + size * 11) * capScale);
      for (let i = 0; i < nf; i++) {
        const a = rnd(0, TAU), v = rnd(0, s * 2.2 + 0.4);
        fire(x + Math.cos(a) * s * 0.16, y + rnd(0, s * 0.3 + 0.1), z + Math.sin(a) * s * 0.16, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.2, s * 1.6 + 0.8), drag: 3.5, life: rnd(0.3, 0.55 + size * 0.16), s: rnd(0.35, 0.7) * s + 0.14 });
      }
      for (let i = 0; i < 3 + size * 2; i++) fire(x + rnd(-s, s) * 0.3, y + rnd(0, s * 0.4), z + rnd(-s, s) * 0.3, { r: 8, gg: 5.5, b: 2.4, c2: [3, 0.8, 0.05], life: rnd(0.12, 0.26), s: rnd(0.3, 0.6) * s + 0.15, vy: rnd(0, 0.6) });
      if (size >= 0.7) { ringP(x, y < 0.5 ? 0.07 : y, z, s * 0.25, s * 1.35, 0.26 + size * 0.05, [0.8, 0.52, 0.28], true, 0.45); if (!water && y < 0.5) ringP(x, 0.08, z, s * 0.3, s * 1.25, 0.6 + size * 0.12, [0.2, 0.16, 0.11], false, 0.45); }
      sparks(x, y + 0.2, z, Math.round(7 + size * 10), 2.2 + s * 1.3);
      debris(x, y, z, Math.round(2 + size * 6 * capScale), 1.2 + s * 0.8, { trail: size >= 0.9, team: o.team, size: Math.min(1.6, 0.6 + size * 0.45) });
      const ns = Math.round((3 + size * 5) * capScale);
      for (let i = 0; i < ns; i++) smoke(x + rnd(-0.4, 0.4) * s, y + rnd(0.05, s * 0.5 + 0.15), z + rnd(-0.4, 0.4) * s, { life: rnd(1.2, 2 + size * 0.55), s: rnd(0.25, 0.55) * s + 0.14, t: -rnd(0.05, 0.3), vy: rnd(0.35, 0.65 + s * 0.45) });
      if (!o.quiet) shakeAt(x, z, Math.min(22, size * 4.6));
    }
    // superweapon / reactor detonation
    function megaBoom(x, z, size) {
      const R = size;
      flashAmt = Math.max(flashAmt, onScreen(x, z, R * 2) ? 1 : 0.25);
      r.shake(26);
      crater(x, z, clamp(size * 1.5, 3, 10), 90); scorch(x, z, clamp(size * 2.6, 5, 16), 90);
      explode(x, 0, z, Math.min(3.6, size * 0.7), { noGround: true });
      flashP(x, 1, z, R * 3.4, 0.5);
      light(x, 2.5, z, 0xffb060, 140, 1.8, R * 4);
      ringP(x, 0.1, z, 0.5, R * 1.7, 0.8, [1.8, 1.3, 0.8], true, 0.75);
      ringP(x, 0.12, z, 0.3, R * 1.2, 1.3, [1.6, 0.55, 0.12], true, 0.7);
      for (let i = 0; i < 8 + size; i++) later(rnd(0.08, 1), () => { const a = rnd(0, TAU), d = rnd(0.3, 1) * R; explode(x + Math.cos(a) * d, 0, z + Math.sin(a) * d, rnd(0.8, 1.7), { quiet: true }); });
      for (let i = 0; i < 56; i++) { const a = i / 56 * TAU, v = R * rnd(1.4, 1.9); smoke(x, 0.25, z, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 0.15, drag: 2, life: rnd(1.5, 2.6), s: rnd(0.5, 0.9), c: [0.16, 0.11, 0.07], a: 0.7 }); }
      // stem and cap of the mushroom cloud
      for (let i = 0; i < 30; i++) smoke(x + rnd(-0.3, 0.3), i * 0.12, z + rnd(-0.3, 0.3), { vy: rnd(0.7, 1.9), vx: rnd(-0.1, 0.2), life: rnd(2.6, 4.4), s: rnd(0.45, 0.8), a: 0.9 });
      for (let i = 0; i < 34; i++) fire(x + rnd(-0.35, 0.35), rnd(0, 2.2), z + rnd(-0.35, 0.35), { vy: rnd(1.2, 2.8), life: rnd(0.7, 1.7), s: rnd(0.5, 0.9) });
      for (let i = 0; i < 40; i++) {
        const a = rnd(0, TAU), v = rnd(0.25, 1.4);
        fire(x, rnd(1.8, 2.8), z, { vx: Math.cos(a) * v * 1.4, vz: Math.sin(a) * v * 1.4, vy: rnd(1, 2), drag: 1.2, life: rnd(1, 2.3), s: rnd(0.55, 1.05) });
        smoke(x + Math.cos(a) * 0.5, rnd(2.4, 3.4), z + Math.sin(a) * 0.5, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(0.7, 1.4), life: rnd(2.8, 4.8), s: rnd(0.6, 1), t: -rnd(0.2, 0.9) });
      }
      debris(x, 0.3, z, 50, 5.5, { trail: true, size: 1.5 });
      for (let i = 0; i < 9; i++) body({ k: 'burn', x: x + rnd(-0.8, 0.8) * R, z: z + rnd(-0.8, 0.8) * R, r: rnd(0.18, 0.35), life: rnd(6, 12) });
    }
    const terrainAt = (x, z) => map.terrain[clamp(z | 0, 0, map.height - 1) * map.width + clamp(x | 0, 0, map.width - 1)];
    const isWater = (x, z) => terrainAt(x, z) === TER().WATER;

    function updateBattle(dt) {
      for (let i = queue.length - 1; i >= 0; i--) { const q = queue[i]; if (!q) continue; q.t -= dt; if (q.t <= 0) { queue.splice(i, 1); q.fn(); } }
      let n = 0;
      const count = parts.length;
      for (let i = 0; i < count; i++) {
        const p = parts[i];
        p.t += dt;
        if (p.t >= p.life) continue;
        if (p.t > 0) {
          if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vz *= k; if (!p.g) p.vy *= k; }
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
          if (p.g) {
            p.vy -= p.g * dt;
            if (p.y <= 0.02 && p.vy < 0) {
              if (p.blood) { if (Math.random() < 0.3) blood(p.x, p.z, rnd(0.1, 0.22), { life: 11 }); continue; }
              p.y = 0.02; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5;
            }
          }
        }
        parts[n++] = p;
      }
      for (let i = count; i < parts.length; i++) parts[n++] = parts[i];
      parts.length = n;
      for (let i = chunks.length - 1; i >= 0; i--) {
        const c = chunks[i];
        c.t += dt;
        if (c.t >= c.life) { chunks.splice(i, 1); continue; }
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.vy -= 9.5 * dt; c.rx += c.vr * dt; c.ry += c.vr * 0.6 * dt;
        if (c.y <= 0.04 && c.vy < 0) {
          if (isWater(c.x, c.z)) { splashFx(c.x, c.z, 0.08); chunks.splice(i, 1); continue; }
          c.y = 0.04;
          if (c.vy < -1.4) { c.vy *= -0.32; c.vx *= 0.5; c.vz *= 0.5; c.vr *= 0.5; } else { c.vx = c.vy = c.vz = c.vr = 0; c.trail = false; }
        }
        if (c.trail && Math.random() < dt * 30) { fire(c.x, c.y, c.z, { s: c.s * 2.4, life: 0.2, vy: 0.1 }); smoke(c.x, c.y, c.z, { s: c.s * 1.8, life: 0.7, vy: 0.2, a: 0.55 }); }
      }
      for (let i = decals.length - 1; i >= 0; i--) { const d = decals[i]; d.t += dt; if (d.t >= d.life) decals.splice(i, 1); }
      for (let i = bodies.length - 1; i >= 0; i--) { const b = bodies[i]; b.t += dt; stepBody(b, dt); if (b.t >= b.life) bodies.splice(i, 1); }
      for (let i = lightFx.length - 1; i >= 0; i--) { lightFx[i].t += dt; if (lightFx[i].t >= lightFx[i].life) lightFx.splice(i, 1); }
      flashAmt = Math.max(0, flashAmt - dt * 1.5);
    }
    function pushParticles() {
      for (const p of parts) {
        if (p.t < 0) continue;
        const k = p.t / p.life, ke = p.ease ? 1 - (1 - k) * (1 - k) : k;
        const s = lerp(p.s0, p.s1, ke);
        let cr = p.r, cg = p.gg, cb = p.b;
        if (p.c2) { cr = lerp(cr, p.c2[0], k); cg = lerp(cg, p.c2[1], k); cb = lerp(cb, p.c2[2], k); }
        const a = p.a * (p.add ? 1 - k * k : 1 - k) * (p.fin ? Math.min(1, p.t / p.fin) : 1);
        const set = p.add ? addS : alphaS;
        if (p.axis) set.add(p.x, p.y, p.z, s, s, 0, p.f, cr, cg, cb, a, 1, p.axis[0], p.axis[1], p.axis[2]);
        else if (p.stretch) set.add(p.x, p.y, p.z, s, s, 0, p.f, cr, cg, cb, a, 1, p.vx * p.stretch, p.vy * p.stretch, p.vz * p.stretch);
        else set.add(p.x, p.y, p.z, s, s, p.rot, p.f, cr, cg, cb, a, p.mode);
      }
      for (const d of decals) {
        const g = d.grow ? Math.min(1, 0.25 + d.t / d.grow) : 1;
        if (!onScreen(d.x, d.z, d.w)) continue;
        decalS.add(d.x, d.wet ? WATER_Y + 0.015 : 0.028 + (d.f === F.splat ? 0.004 : 0), d.z, d.w * g, d.h * g, d.rot, d.f, d.r, d.g, d.b, d.a * Math.min(1, (d.life - d.t) / Math.min(6, d.life * 0.35)), 2);
      }
      for (const c of chunks) {
        const fade = Math.min(1, (c.life - c.t) * 3);
        compose(_base, c.x, c.y, c.z, c.ry, c.rx, 0, c.s * fade);
        put(c.team ? 'gib' : 'chunk', _base, c.team || WHITE, c.team ? NO : { chr: c.t < 0.8 ? 0.85 : 0.3 });
      }
      // dynamic lights: the strongest effects get the pooled point lights
      lightFx.sort((a, b) => b.intensity * (1 - b.t / b.life) - a.intensity * (1 - a.t / a.life));
      for (let i = 0; i < lamps.length; i++) {
        const l = lamps[i], e = lightFx[i];
        if (!e) { l.intensity = 0; continue; }
        const k = 1 - e.t / e.life;
        l.position.set(e.x, e.y, e.z); l.color.setHex(e.hex); l.intensity = e.intensity * k * k; l.distance = e.dist;
      }
    }

    // ------------------------------------------------ deaths
    function causeOf(game, rec, x, z) {
      const inf = rec.d.cat === 'infantry';
      if (inf && rec.d.move !== 'air') {
        for (const e of game.entities.values()) {
          if (e.kind === 'unit' && !e.dead && e.def.crusher && Math.abs(e.x - x) < 1 && Math.hypot(e.x - x, e.y - z) < e.def.radius + 0.25 && MC.isEnemy && MC.isEnemy(game, e.owner, rec.owner)) return { mode: 'crush', f: e.facing };
        }
      }
      let out = null;
      for (const f of game.effects || []) {
        const d = Math.hypot(f.x - x, f.y - z), d2 = Math.hypot((f.x2 != null ? f.x2 : f.x) - x, (f.y2 != null ? f.y2 : f.y) - z);
        if ((f.t || 0) >= 0.45) continue;
        if (f.kind === 'nuke' && d < (f.size || 4) + 0.6) return { mode: d < (f.size || 4) * 0.45 ? 'fire' : 'blast', sx: f.x, sy: f.y };
        if (f.kind === 'zap' && d2 < 0.6) return { mode: 'zap' };
        if (f.kind === 'explosion' && !seenDeath.has(f) && d < (f.size || 1) + 0.4) out = { mode: Math.random() < 0.22 ? 'fire' : 'blast', sx: f.x, sy: f.y };
        else if (f.kind === 'beam' && (f.size || 1) >= 0.5 && d2 < 0.7) out = out || { mode: 'fire' };
        else if (f.kind === 'hit' && (f.size || 0) >= 0.8 && d < 0.6) out = out || { mode: 'blast', sx: f.x, sy: f.y };
      }
      return out || { mode: 'shot' };
    }
    function onGone(game, rec) {
      if (rec.hidden || rec.selling) return;
      const d = rec.d;
      // only a real kill leaves a 'corpse' / 'debris' effect behind (not selling, entering, deploying)
      const inf = d.kind === 'unit' && d.cat === 'infantry';
      const want = inf ? 'corpse' : 'debris';
      let ev = null, best = 1.6;
      for (const f of game.effects || []) {
        if (f.kind !== want || seenDeath.has(f) || (inf && f.text !== rec.type)) continue;
        const dist = Math.hypot(f.x - rec.x, f.y - rec.y);
        if (dist < best) { best = dist; ev = f; }
      }
      if (!ev) return;
      seenDeath.add(ev); seenFx.add(ev);
      const cause = causeOf(game, rec, ev.x, ev.y);
      if (!inf) for (const f of game.effects) if ((f.kind === 'explosion' || f.kind === 'smoke') && Math.abs(f.x - ev.x) < 0.05 && Math.abs(f.y - ev.y) < 0.05) { seenFx.add(f); seenDeath.add(f); }
      if (!rec.vis) return;
      const x = ev.x, z = ev.y;
      if (d.kind === 'building') dieBuilding(rec, x, z);
      else if (inf) dieSoldier(rec, x, z, cause);
      else if (d.cat === 'air') dieAircraft(rec, x, z);
      else if (d.cat === 'naval') dieShip(rec, x, z);
      else dieVehicle(rec, x, z, cause);
    }
    function bloodSpray(x, y, z, n, dx, dz) {
      for (let i = 0; i < n; i++) emit(x, y, z, { vx: dx * rnd(0.2, 1.8) + rnd(-0.6, 0.6), vz: dz * rnd(0.2, 1.8) + rnd(-0.6, 0.6), vy: rnd(0.4, 2.6), g: 9, life: 1.2, s0: rnd(0.05, 0.11), s1: 0.045, f: F.splat, add: false, r: 0.28, gg: 0.006, b: 0.004, a: 1, blood: true });
    }
    function dieSoldier(rec, x, z, cause) {
      let mode = cause.mode;
      const a = cause.sx != null ? Math.atan2(z - cause.sy, x - cause.sx) + rnd(-0.4, 0.4) : rnd(0, TAU);
      const flying = rec.alt > 0.15;
      const dx = Math.cos(a), dz = Math.sin(a);
      if (mode !== 'zap' && mode !== 'crush' && isWater(x, z) && !flying) { splashFx(x, z, 0.25); bloodSpray(x, 0.2, z, 12, dx, dz); blood(x, z, 0.9, { grow: 2, life: 5, a: 0.7, wet: true }); return; }
      const base = { k: 'man', id: rec.id, nation: rec.nation, type: rec.type, team: rec.team, f: rec.f, x, z, y: 0, t: 0, life: 7, side: Math.random() < 0.5 ? -1 : 1, dx, dz, down: false, mode };
      if (mode === 'crush') {
        blood(x, z, 1.1, { life: 16 }); bloodSpray(x, 0.1, z, 24, Math.cos(cause.f || 0), Math.sin(cause.f || 0));
        debris(x, 0.1, z, 3, 1, { team: rec.team, size: 0.7 });
        body(base); return;
      }
      if (flying) mode = base.mode = mode === 'zap' ? 'zap' : 'blast';
      const b = body(base);
      b.y = rec.alt || 0;
      if (mode === 'shot') { bloodSpray(x, 0.42, z, 18, dx, dz); smoke(x, 0.45, z, { s: 0.14, vy: 0.15, life: 0.4, c: [0.22, 0.006, 0.004], a: 0.9 }); }
      else if (mode === 'blast') {
        b.vx = dx * rnd(0.8, 2.4); b.vz = dz * rnd(0.8, 2.4); b.vy = rnd(3, 5); b.vr = b.side * rnd(7, 15); b.life = 8; b.rot = 0;
        bloodSpray(x, 0.35, z, 22, dx, dz); debris(x, 0.3, z, 2, 1.8, { team: rec.team, size: 0.6 });
      } else if (mode === 'fire') b.life = 9;
      else if (mode === 'zap') { b.life = 1.5; light(x, 0.7, z, 0x60c8ff, 7, 0.8, 4); }
    }
    function stepBody(b, dt) {
      if (b.k === 'man') {
        if (b.mode === 'shot') {
          if (b.t < 0.22) { b.x += b.dx * 0.7 * dt; b.z += b.dz * 0.7 * dt; }
          else if (!b.down && b.t > 0.55) { b.down = true; blood(b.x + Math.cos(b.f) * 0.3 * b.side, b.z + Math.sin(b.f) * 0.3 * b.side, rnd(0.6, 0.9), { grow: 2.2, life: 11 }); smoke(b.x, 0.08, b.z, { s: 0.16, vy: 0.15, life: 0.6, c: [0.14, 0.1, 0.06], a: 0.5 }); }
        } else if (b.mode === 'blast' && !b.down) {
          b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.vy -= 10 * dt; b.rot += b.vr * dt;
          if (Math.random() < dt * 24) bloodSpray(b.x, b.y + 0.3, b.z, 1, 0, 0);
          if (b.y <= 0) {
            b.y = 0; b.down = true;
            if (isWater(b.x, b.z)) { splashFx(b.x, b.z, 0.2); b.life = b.t; return; }
            blood(b.x, b.z, rnd(0.6, 0.95), { grow: 1.6, life: 11 });
            bloodSpray(b.x, 0.08, b.z, 7, 0, 0);
            smoke(b.x, 0.08, b.z, { s: 0.22, vy: 0.2, life: 0.7, c: [0.14, 0.1, 0.06], a: 0.6 });
          }
        } else if (b.mode === 'fire') {
          if (b.t < 1.9) {
            if (Math.random() < dt * 5) { const a = rnd(0, TAU); b.dx = Math.cos(a); b.dz = Math.sin(a); b.f = a; }
            const nx = b.x + b.dx * 0.9 * dt, nz = b.z + b.dz * 0.9 * dt;
            if (!isWater(nx, nz)) { b.x = nx; b.z = nz; }
            if (Math.random() < dt * 36) fire(b.x + rnd(-0.08, 0.08), rnd(0.1, 0.6), b.z + rnd(-0.08, 0.08), { s: rnd(0.14, 0.26) });
            if (Math.random() < dt * 10) smoke(b.x, 0.65, b.z, { s: 0.12, life: 1, a: 0.6 });
            if (Math.random() < dt * 4) light(b.x, 0.5, b.z, 0xff7a20, 2.5, 0.3, 2.5);
          } else {
            if (!b.down && b.t > 2.2) { b.down = true; scorch(b.x, b.z, 0.7, 18); }
            if (b.t < 5 && Math.random() < dt * 9) { fire(b.x + rnd(-0.22, 0.22), 0.08, b.z + rnd(-0.18, 0.18), { s: rnd(0.08, 0.16) }); if (Math.random() < 0.4) smoke(b.x, 0.2, b.z, { s: 0.11, a: 0.5 }); }
          }
        } else if (b.mode === 'zap') {
          if (b.t < 1 && Math.random() < dt * 26) { arc(b.x + rnd(-0.18, 0.18), rnd(0.05, 0.75), b.z + rnd(-0.1, 0.1), b.x + rnd(-0.3, 0.3), rnd(0.05, 0.75), b.z + rnd(-0.2, 0.2), 0.028, [1.6, 4.5, 7], 1, 0.09); if (Math.random() < 0.3) sparks(b.x, 0.4, b.z, 2, 1.8, [1.5, 4, 7]); }
          if (!b.down && b.t > 1) { b.down = true; decal(F.splat, b.x, b.z, 0.6, { r: 0.09, g: 0.082, b: 0.075, life: 14 }); for (let i = 0; i < 7; i++) smoke(b.x + rnd(-0.15, 0.15), rnd(0.05, 0.45), b.z, { s: rnd(0.1, 0.2), c: [0.09, 0.08, 0.07] }); }
        }
      } else if (b.k === 'wreck') {
        const tr = b.turret;
        if (tr && !tr.done) {
          tr.x += tr.vx * dt; tr.z += tr.vz * dt; tr.y += tr.vy * dt; tr.vy -= 9.5 * dt; tr.rot += tr.vr * dt; tr.tilt += tr.vr * 0.7 * dt;
          if (Math.random() < dt * 28) { fire(tr.x, tr.y + 0.1, tr.z, { s: 0.18, life: 0.28 }); smoke(tr.x, tr.y + 0.1, tr.z, { s: 0.14, life: 1 }); }
          if (tr.y <= 0 && tr.vy < 0) {
            tr.y = 0;
            if (tr.vy < -2) { tr.vy *= -0.3; tr.vx *= 0.4; tr.vz *= 0.4; tr.vr *= 0.35; shakeAt(tr.x, tr.z, 3); sparks(tr.x, 0.05, tr.z, 8, 2); }
            else { tr.done = true; tr.tilt = 0.25 * b.side; }
          }
        }
        const k = b.r;
        if (b.t < 10 && Math.random() < dt * (b.t < 5 ? 17 : 7)) fire(b.x + rnd(-k, k) * 0.6, rnd(0.15, 0.4), b.z + rnd(-k, k) * 0.4, { s: rnd(0.4, 0.8) * k });
        if (b.t < 14 && Math.random() < dt * (b.t < 6 ? 6 : 3)) smoke(b.x + rnd(-0.15, 0.15), 0.4, b.z + rnd(-0.1, 0.1), { s: rnd(0.45, 0.85) * k, life: rnd(1.8, 3.2) });
        if (b.t < 8 && Math.random() < dt * 5) light(b.x, 0.7, b.z, 0xff6a18, 2.5 * (1 - b.t / 9), 0.35, 3);
      } else if (b.k === 'burn') {
        const k = Math.min(1, (b.life - b.t) / 4);
        if (Math.random() < dt * 14 * k) fire(b.x + rnd(-b.r, b.r), 0.1, b.z + rnd(-b.r, b.r), { s: rnd(0.5, 1.1) * b.r * (0.5 + k * 0.5) });
        if (Math.random() < dt * 4) smoke(b.x, 0.25, b.z, { s: b.r * rnd(0.7, 1.3), life: rnd(1.8, 3.4), a: 0.75 * k + 0.1 });
        if (Math.random() < dt * 3 * k) light(b.x, 0.6, b.z, 0xff6a18, 2.2, 0.4, 3);
      } else if (b.k === 'fall') {
        b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.vy -= b.g * dt; b.f += b.spin * dt;
        const s = b.big ? 0.45 : 0.2;
        if (Math.random() < dt * 40) fire(b.x + rnd(-s, s), b.y + rnd(0, 0.3), b.z + rnd(-s, s), { s: rnd(0.8, 1.5) * s, vy: 0.1 });
        if (Math.random() < dt * 26) smoke(b.x, b.y + 0.15, b.z, { s: s * rnd(0.8, 1.3), life: rnd(1, 2), vy: 0.25 });
        if (b.big && Math.random() < dt * 3) explode(b.x + rnd(-0.8, 0.8), b.y + rnd(0.2, 0.7), b.z + rnd(-0.4, 0.4), rnd(0.5, 0.9), { noGround: true });
        if (b.y <= 0) {
          b.life = b.t;
          explode(b.x, 0, b.z, b.big ? 2.6 : 1.35, { team: b.team });
          if (!isWater(b.x, b.z)) body({ k: 'wreck', nation: b.nation, type: b.type, team: b.team, x: b.x, z: b.z, f: b.f, tf: b.f, r: s + 0.2, life: 14, side: 1 });
        }
      } else if (b.k === 'sink') {
        if (b.t < 2.2 && Math.random() < dt * 3.2) explode(b.x + rnd(-0.6, 0.6), 0.3, b.z + rnd(-0.25, 0.2), rnd(0.45, 0.85), { noGround: true });
        if (b.t < 3.4 && Math.random() < dt * 8) smoke(b.x + rnd(-0.3, 0.3), 0.3, b.z, { s: rnd(0.2, 0.36) });
        if (Math.random() < dt * 9) ringP(b.x + rnd(-b.r, b.r), WATER_Y + 0.02, b.z + rnd(-0.2, 0.2), 0.04, rnd(0.18, 0.4), 0.7, [0.6, 0.75, 0.8], false, 0.6);
      }
    }
    function dieVehicle(rec, x, z, cause) {
      const d = rec.d, big = d.radius >= 0.55 ? 1.35 : d.radius < 0.35 ? 0.55 : 1;
      if (cause.mode === 'zap') for (let i = 0; i < 9; i++) later(i * 0.05, () => arc(x + rnd(-0.35, 0.35), rnd(0.1, 0.6), z + rnd(-0.3, 0.3), x + rnd(-0.35, 0.35), rnd(0.1, 0.6), z + rnd(-0.3, 0.3), 0.03, [1.6, 4.5, 7], 1, 0.15));
      if (isWater(x, z) && d.move !== 'amphib') { explode(x, 0, z, big, { team: rec.team }); return; }
      explode(x, 0.1, z, big * 1.15, { team: rec.team, noGround: true });
      if (big < 0.7) { debris(x, 0.15, z, 12, 2.6, { trail: true }); scorch(x, z, 0.9, 20); return; }
      scorch(x, z, big * 2.1, 30); decal(F.splat, x, z, big * 1.5, { r: 0.012, g: 0.01, b: 0.012, a: 0.75, grow: 3, life: 18 });
      debris(x, 0.3, z, 10, 3, { trail: true, team: rec.team });
      const b = { k: 'wreck', nation: rec.nation, type: rec.type, team: rec.team, x, z, f: rec.f, tf: rec.tf, r: 0.42 * big, life: 15, side: Math.random() < 0.5 ? -1 : 1 };
      const tp = model(vid(rec.type, rec.nation)).parts.find((p) => p.kind === 'turret');
      if (tp) { const a = rnd(0, TAU); b.turret = { x, z, y: tp.pivot[1] * unitScale(rec.type), vx: Math.cos(a) * rnd(0.6, 1.7), vz: Math.sin(a) * rnd(0.6, 1.7), vy: rnd(4, 6), rot: rec.tf, tilt: 0, vr: b.side * rnd(5, 11), done: false }; }
      body(b);
      later(rnd(0.35, 0.8), () => explode(x + rnd(-0.25, 0.25), 0.25, z + rnd(-0.2, 0.2), big * 0.6, { noGround: true, team: rec.team }));
    }
    function dieAircraft(rec, x, z) {
      const big = rec.type === 'e_zeppelin';
      explode(x, rec.alt, z, big ? 1.9 : 0.9, { noGround: true, team: rec.team });
      const sp = big ? 0.45 : 2.1;
      body({ k: 'fall', nation: rec.nation, type: rec.type, team: rec.team, x, z, y: Math.max(0.3, rec.alt), f: rec.f, vx: Math.cos(rec.f) * sp, vz: Math.sin(rec.f) * sp, vy: big ? 0 : 0.5, g: big ? 0.35 : 1.6, spin: big ? rnd(-0.4, 0.4) : (Math.random() < 0.5 ? -1 : 1) * rnd(3.5, 6), big, life: 9 });
    }
    function dieShip(rec, x, z) {
      explode(x, 0.3, z, 1.6, { noGround: true, team: rec.team });
      splashFx(x, z, 0.9);
      decal(F.splat, x, z, 2.2, { r: 0.01, g: 0.008, b: 0.012, a: 0.7, grow: 5, life: 18, wet: true });
      body({ k: 'sink', nation: rec.nation, type: rec.type, team: rec.team, x, z, f: rec.f, tf: rec.tf, r: 0.65, life: 5.5, list: Math.random() < 0.5 ? -0.55 : 0.55 });
    }
    function dieBuilding(rec) {
      const d = rec.d, W = d.size[0], H = d.size[1], cx = rec.cx, cz = rec.cy;
      const size = Math.max(W, H);
      body({ k: 'rubble', nation: rec.nation, type: rec.type, team: rec.team, x: cx, z: cz, w: W, d: H, life: d.role === 'wall' ? 16 : 32, water: !!d.water });
      if (d.role === 'wall') { explode(cx, 0.2, cz, 0.6, { noGround: true }); debris(cx, 0.3, cz, 10, 2.2); return; }
      scorch(cx, cz, size * 1.9, 40);
      body({ k: 'collapse', nation: rec.nation, type: rec.type, team: rec.team, x: cx, z: cz, w: W, d: H, life: 1.7 });
      explode(cx, 0.6, cz, size * 0.6, { noGround: true, team: rec.team });
      for (let i = 0; i < 2 + size * 2; i++) later(rnd(0.1, 1.3), () => explode(cx + rnd(-0.45, 0.45) * W, rnd(0.1, 1), cz + rnd(-0.4, 0.4) * H, rnd(0.6, 1.1), { noGround: true, team: rec.team }));
      later(1.35, () => {
        explode(cx, 0.2, cz, size * 0.8, { team: rec.team, noGround: true });
        for (let i = 0; i < size * 10; i++) smoke(cx + rnd(-0.6, 0.6) * W, rnd(0.05, 0.4), cz + rnd(-0.5, 0.5) * H, { vy: rnd(0.1, 0.45), vx: rnd(-0.6, 0.7), vz: rnd(-0.4, 0.4), s: rnd(0.35, 0.65), c: [0.13, 0.095, 0.065], a: 0.82 });
      });
      for (let i = 0; i < size; i++) body({ k: 'burn', x: cx + rnd(-0.3, 0.3) * W, z: cz + rnd(-0.3, 0.3) * H, r: rnd(0.2, 0.32), life: rnd(9, 16) });
    }
    // wrecks and the fallen, posed as model instances
    function drawBody(b) {
      if (!onScreen(b.x, b.z, 3)) return;
      const fade = clamp(b.life - b.t, 0, 1);
      if (b.k === 'man') {
        const dog = !!(CR[b.type] && CR[b.type].quad);
        let y = b.y || 0, yaw = -b.f, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1, chr = 0, glow = 0, phase = 0, jx = 0, alpha = 1;
        const pose = [0, 0, 0, 0]; // walk, aim (negative: arms fall), recoil, knees buckle
        const lie = (k) => { if (dog) { roll = b.side * 1.5 * k; } else pitch = b.side * 1.5 * k; y += 0.09 * k; };
        if (b.mode === 'shot') {
          if (b.t < 0.22) pitch = Math.sin(b.t / 0.22 * Math.PI) * 0.22; else { const k = clamp((b.t - 0.3) / 0.45, 0, 1); lie(k * k); }
          pose[3] = smooth(0.08, 0.34, b.t) * (1 - 0.6 * smooth(0.55, 0.85, b.t));
          pose[1] = -0.5 * smooth(0.1, 0.7, b.t);
        } else if (b.mode === 'fire') {
          if (b.t < 1.9) { phase = b.t * 17; pose[0] = 1; pose[1] = 0.4 + Math.sin(b.t * 13) * 0.6; roll = Math.sin(b.t * 17) * 0.12; } else { lie(clamp((b.t - 1.9) / 0.35, 0, 1)); pose[3] = 0.35; pose[1] = -0.4; }
          chr = clamp((b.t - 0.5) * 0.7, 0, 1);
        } else if (b.mode === 'blast') {
          if (b.down) { lie(1); pose[3] = 0.3; pose[1] = -0.6; } else { pitch = b.rot; roll = b.rot * 0.4; y += 0.3; phase = b.rot; pose[0] = 0.8; pose[1] = -0.6; }
        } else if (b.mode === 'zap') {
          if (b.t > 1.25) return;
          const ph = (b.t * 22) | 0;
          chr = b.t > 0.7 || ph % 3 === 0 ? 1 : 0; glow = !chr && ph % 3 === 1 ? 2 : 0;
          jx = (hash(ph, 3) - 0.5) * 0.09; phase = ph % 2 ? 1.6 : 4.7; pose[0] = 0.7; pose[1] = ph % 2;
          if (b.t > 1) sy = Math.max(0.05, 1 - (b.t - 1) * 3.8);
        } else if (b.mode === 'crush') { sy = 0.09; sx = sz = 1.25; }
        if (b.life - b.t < 1.6) { alpha = (b.life - b.t) / 1.6; y -= (1 - alpha) * 0.12; }
        compose(_base, b.x + jx, y, b.z, yaw, pitch, roll, sx, sy, sz);
        put(figureKey(b.type, b.nation, b.id || 0), _base.scale(_scl.set(unitScale(b.type) * 1.12, unitScale(b.type), unitScale(b.type) * 1.12)), b.team, { chr, glow, alpha, phase, pose });
      } else if (b.k === 'wreck') {
        const water = isWater(b.x, b.z);
        const jolt = b.t < 0.3 ? Math.sin(b.t / 0.3 * Math.PI) * 0.25 : 0;
        const y = (water ? WATER_Y : 0) + jolt - (1 - fade) * 0.3;
        const tr = b.turret;
        const us = unitScale(b.type);
        compose(_base, b.x, y, b.z, -b.f, 0.04, b.side * 0.07, us);
        put(vid(b.type, b.nation), _base, b.team, { chr: 1, only: tr ? 'body' : null, turret: -(b.tf - b.f) });
        if (tr) {
          const p = model(vid(b.type, b.nation)).parts.find((q) => q.kind === 'turret').pivot;
          compose(_base, tr.x, tr.y - (tr.done ? p[1] - 0.04 : p[1]) * us - (1 - fade) * 0.3, tr.z, -tr.rot, tr.done ? 0 : tr.tilt, tr.done ? tr.tilt : 0, us);
          _loc.makeTranslation(-p[0], 0, -p[2]); _base.multiply(_loc);
          if (tr.done) _base.elements[13] = -p[1] * us * 0.75 - (1 - fade) * 0.3;
          put(vid(b.type, b.nation), _base, b.team, { chr: 1, only: 'turret' });
        }
      } else if (b.k === 'fall') {
        const roll = Math.sin(b.t * (b.big ? 1.6 : 7)) * (b.big ? 0.22 : 0.7);
        compose(_base, b.x, b.y, b.z, -b.f, b.big ? -0.08 : -0.35, roll, unitScale(b.type));
        put(vid(b.type, b.nation), _base, b.team, { chr: clamp(b.t * 0.8, 0, 0.9), time: b.t });
      } else if (b.k === 'sink') {
        const k = b.t / b.life;
        compose(_base, b.x, WATER_Y + 0.03 - Math.pow(k, 1.5) * 1.3, b.z, -b.f, b.list * 0.5 * Math.min(1, b.t / 3), b.list * Math.min(1, b.t / 3), unitScale(b.type));
        put(vid(b.type, b.nation), _base, b.team, { chr: clamp(b.t * 0.7, 0, 0.9), turret: -(b.tf - b.f) });
      } else if (b.k === 'collapse') {
        const k = clamp((b.t - 0.25) / (b.life - 0.25), 0, 1);
        compose(_base, b.x + rnd(-0.03, 0.03), -k * k * (model(vid(b.type, b.nation)).h + 0.1), b.z + rnd(-0.03, 0.03), 0, (hash(b.w, b.x | 0) - 0.5) * 0.5 * k, (hash(b.d, b.z | 0) - 0.5) * 0.5 * k, 1, 1 - k * 0.3, 1);
        put(vid(b.type, b.nation), _base, b.team, { chr: clamp(b.t * 0.9, 0, 0.9) });
      } else if (b.k === 'rubble') {
        if (b.water && b.t > 3) return;
        const grow = clamp(b.t * 1.2, 0.05, 1);
        compose(_base, b.x, (b.water ? WATER_Y : 0) - (1 - clamp((b.life - b.t) / 5, 0, 1)) * 0.3, b.z, 0, 0, 0, b.w, grow * (b.w > 1 ? 1.4 : 1), b.d);
        put('rubble', _base, b.team, { chr: 0.25 });
      }
    }

    // ------------------------------------------------ entities
    const nationOf = (game, owner) => { const p = owner >= 0 && game.players && game.players[owner]; return p && NATION_LOOK[p.nation] ? p.nation : ''; };
    const colorOf = (game, owner) => { const p = owner >= 0 && game.players[owner]; return p ? p.color || MC.PLAYER_COLORS[owner % 8] : NEUTRAL; };
    const footprint = (e, d) => [e.tx != null ? e.tx : Math.round(e.x - d.size[0] / 2), e.ty != null ? e.ty : Math.round(e.y - d.size[1] / 2)];
    function canSee(game, pid, e) {
      if (pid == null || pid < 0 || e.owner === pid) return true;
      const i = clamp(e.y | 0, 0, map.height - 1) * map.width + clamp(e.x | 0, 0, map.width - 1);
      const p = game.players[pid];
      if (e.disguise && e.disguise.type === 'tree') return !p || !p.visible || !!p.visible[i];
      if (e.kind === 'building' && p && p.explored && p.explored[i] && !e.cloaked) return true;
      if (MC.canSee) return MC.canSee(game, pid, e);
      if (e.cloaked) return false;
      return !p || !p.visible || !!p.visible[i];
    }
    const isAlly = (game, pid, owner) => owner === pid || (owner >= 0 && pid >= 0 && game.players[owner] && game.players[pid] && game.players[owner].team === game.players[pid].team);
    const isFlyer = (d) => d.move === 'air' || d.cat === 'air';
    const altOf = (e, d) => {
      if (isFlyer(d)) return (e.altitude != null ? e.altitude : 1) * (d.cat === 'infantry' ? 1.0 : 1.4);
      return (e.altitude || 0) * 3;
    };
    const topOf = (id) => model(id).h;

    // visual size only: models are drawn larger than their sim radius so they read
    const unitScale = (type) => {
      if (CR[type]) return (type.startsWith('c_') ? 1.45 : 1.3) * (CR[type].s || 1) * (CR[type].quad ? 1.08 : 1);
      const d = MC.DEFS[type];
      return d && d.cat === 'air' ? 1.25 : 1.34;
    };
    const figureKey = (type, nation, id) => vid(type, nation) + '#' + (id % 3) + (camera.zoom < 0.6 || crowd > 130 ? '~~' : camera.zoom < 0.85 || crowd > 45 ? '~' : ''); // light models when zoomed out or crowded
    let crowd = 0, crowdNow = 0; // infantry drawn last frame and this frame
    // remember every entity so that its disappearance can be animated
    function trackEntities(game, pid) {
      for (const e of game.entities.values()) {
        const d = e.def || MC.DEFS[e.type];
        if (!d || e.dead || e.hp <= 0) continue;
        let rec = recs.get(e.id);
        if (!rec) { rec = { id: e.id, dist: 0, x: e.x, y: e.y, yaw: null }; recs.set(e.id, rec); }
        if (gdt > 0) rec.dist += Math.min(0.5, Math.hypot(e.x - rec.x, e.y - rec.y));
        rec.type = e.type; rec.d = d; rec.x = e.x; rec.y = e.y; rec.owner = e.owner;
        rec.f = e.facing || 0; rec.tf = e.turretFacing != null ? e.turretFacing : rec.f;
        rec.team = color(colorOf(game, e.owner)); rec.nation = nationOf(game, e.owner);
        rec.alt = d.kind === 'unit' ? altOf(e, d) : 0;
        if (e.champion) {
          if (rec.level && e.level > rec.level) { ringP(e.x, 0.1, e.y, 0.2, 1.6, 0.8, [5, 3.6, 1], true, 1); for (let i = 0; i < 24; i++) emit(e.x + rnd(-0.3, 0.3), rnd(0, 0.4), e.y + rnd(-0.3, 0.3), { vy: rnd(0.8, 2.2), life: rnd(0.6, 1.3), s0: 0.12, s1: 0.02, f: F.star, r: 6, gg: 4.2, b: 1.2 }); }
          rec.level = e.level;
        }
        rec.hidden = !!e.hidden; rec.selling = e.selling > 0;
        rec.vis = !e.hidden && canSee(game, pid, e);
        if (d.kind === 'building') { const fp = footprint(e, d); rec.cx = fp[0] + d.size[0] / 2; rec.cy = fp[1] + d.size[1] / 2; }
        rec.seen = frameNo;
      }
      for (const [id, rec] of recs) if (rec.seen !== frameNo) { recs.delete(id); onGone(game, rec); }
    }

    function damageFx(e, x, y, z, rad) {
      const h = e.maxHp ? e.hp / e.maxHp : 1;
      if (h >= 0.55 || gdt <= 0) return;
      if (Math.random() < gdt * (h < 0.28 ? 7 : 4)) smoke(x + rnd(-0.08, 0.08), y + rnd(0, 0.15), z, { s: Math.min(0.3, 0.08 + rad * 0.2), c: h < 0.3 ? [0.012, 0.01, 0.009] : [0.09, 0.08, 0.07], life: rnd(0.9, 1.8) });
      if (h < 0.28 && Math.random() < gdt * 14) fire(x + rnd(-0.1, 0.1), y, z + rnd(-0.08, 0.08), { s: rnd(0.08, 0.2) });
    }

    // what the ground under a wheel or track throws up: colour, amount, and whether it clots as mud
    const _dust = { c: [0.2, 0.15, 0.095], k: 1, mud: false };
    function groundDust(x, z, nation) {
      const K = TER(), g = terrainAt(x, z);
      if (g === K.ROAD || g === K.BRIDGE) { _dust.c = [0.2, 0.19, 0.18]; _dust.k = 0.3; _dust.mud = false; }
      else if (theme.base === 5) { _dust.c = [0.55, 0.58, 0.62]; _dust.k = 0.9; _dust.mud = false; }
      else if (theme.base === 2 || g === K.SAND || nation === 'ashkar') { _dust.c = [0.46, 0.34, 0.2]; _dust.k = nation === 'ashkar' ? 2.4 : 2; _dust.mud = false; }
      else { _dust.c = [0.17, 0.12, 0.075]; _dust.k = 1; _dust.mud = true; }
      return _dust;
    }
    const rotorCache = new Map();
    function hasRotor(id) { let v = rotorCache.get(id); if (v === undefined) { v = model(id).parts.some((p) => p.kind === 'spin' && p.speed >= 10); rotorCache.set(id, v); } return v; }

    function drawUnit(game, view, e, t, anchors) {
      const d = e.def || MC.DEFS[e.type]; if (!d) return;
      const rec = recs.get(e.id);
      const x = e.x, z = e.y;
      const air = isFlyer(d);
      const alt = altOf(e, d), dropping = !air && alt > 0.06;
      let type = e.type, team = rec ? rec.team : color(colorOf(game, e.owner));
      const mine = isAlly(game, view.playerId, e.owner);
      let nation = rec ? rec.nation : nationOf(game, e.owner);
      const asTree = e.disguise && e.disguise.type === 'tree';
      if (e.disguise && !asTree && !mine) {
        const dt = typeof e.disguise === 'string' ? e.disguise : e.disguise.type;
        if (MC.DEFS[dt]) type = dt;
        const as = e.disguise.owner != null ? e.disguise.owner : view.playerId;
        team = color(colorOf(game, as)); nation = nationOf(game, as);
      }
      const wet = !air && !dropping && isWater(x, z);
      const inf = !!CR[type];
      if (inf) crowdNow++;
      const moving = !!e.moving;
      let y = alt;
      if (air) y += Math.sin(t * 2.4 + e.id) * 0.035;
      if (wet) y = inf ? -0.72 : WATER_Y + 0.035 + Math.sin(t * 2 + e.id) * 0.014;
      if (d.submerged && !(e.firingT != null && e.firingT < 1)) y -= 0.07;
      let alpha = 1;
      if (e.cloaked) alpha = mine ? 0.55 : 0.3;
      let face = e.facing || 0, tf = e.turretFacing != null ? e.turretFacing : face;
      if (rec) {
        const turn = (from, to, rate) => from == null ? to : from + (to - from - TAU * Math.round((to - from) / TAU)) * Math.min(1, gdt * rate);
        face = rec.sf = turn(rec.sf, face, inf ? 14 : 18);
        tf = rec.stf = turn(rec.stf, tf, inf ? 16 : clamp(15 - (d.radius || 0.3) * 12, 6, 15)); // heavy turrets slew with weight
      }
      // display-only chassis dynamics (never touches the sim): speed, acceleration, yaw rate -> pitch and roll springs
      let kPitch = 0, kRoll = 0, kSpeed = 0;
      const ground = !inf && !air && d.cat !== 'naval';
      if (rec && ground && gdt > 0.0005) {
        if (rec.kx == null) { rec.kx = x; rec.kz = z; rec.ksf = face; rec.ksp = 0; rec.kac = 0; rec.kp = 0; rec.kpv = 0; rec.kr = 0; rec.krv = 0; rec.kyr = 0; }
        const cf = Math.cos(face), sf = Math.sin(face);
        const fwd = clamp(((x - rec.kx) * cf + (z - rec.kz) * sf) / gdt, -9, 9);
        const kk = Math.min(1, gdt * 9);
        const nsp = lerp(rec.ksp, fwd, kk);
        rec.kac = lerp(rec.kac, clamp((nsp - rec.ksp) / gdt, -30, 30), Math.min(1, gdt * 6));
        const yr = (face - rec.ksf - TAU * Math.round((face - rec.ksf) / TAU)) / gdt;
        rec.kyr = lerp(rec.kyr, clamp(yr, -6, 6), Math.min(1, gdt * 8));
        rec.ksp = nsp; rec.kx = x; rec.kz = z; rec.ksf = face;
        // under-damped springs give the settle-and-rock after a stop
        const tp = clamp(rec.kac * 0.0045, -0.05, 0.05), tr = clamp(-rec.kyr * nsp * 0.012, -0.06, 0.06);
        const h = Math.min(gdt, 0.05);
        rec.kpv += ((tp - rec.kp) * 90 - rec.kpv * 7) * h; rec.kp += rec.kpv * h;
        rec.krv += ((tr - rec.kr) * 90 - rec.krv * 7) * h; rec.kr += rec.krv * h;
        kSpeed = nsp;
        const rough = Math.min(1, Math.abs(nsp)) * (hash(e.id, 3, 1) > 0.5 ? 1 : 0.8);
        const rum = Math.sin(t * 23 + e.id * 1.7) * 0.0022 + Math.sin(t * 9.3 + e.id) * 0.003 * Math.min(1, Math.abs(nsp));
        kPitch = rec.kp + rum + Math.sin(rec.dist * 2.3 + e.id) * 0.01 * rough;
        kRoll = rec.kr + Math.sin(rec.dist * 1.7 + e.id * 2.1) * 0.012 * rough + Math.sin(t * 17 + e.id * 0.7) * 0.0018;
      }
      const w = d.weapon && MC.WEAPONS[d.weapon];
      const rq = e.firingT != null && e.firingT < 0.26 ? 1 - e.firingT / 0.26 : 0, recoil = rq * rq * rq;
      let ox = 0, oz = 0;
      if (recoil) { const k = inf ? 0.008 : 0.07; ox = -Math.cos(tf) * recoil * k; oz = -Math.sin(tf) * recoil * k; }
      const rad = d.radius || 0.3;
      const glow = e.invulnT > 0 ? 1 : 0;
      const scaleU = unitScale(type);
      let phase = 0;
      if (inf) phase = (rec ? rec.dist * 6 * (0.86 + 0.28 * hash(e.id, 5, 2)) : t * d.speed * 6) + e.id * 1.9; // every soldier has his own cadence
      else phase = (rec ? rec.dist * 14 : 0) + (type === 'e_squid' ? t * 4 + e.id : 0) + (type === 'm_harvester' && e.order && e.order.type === 'harvest' && !moving ? t * 8 : 0);
      if (dropping) putAt('chute', x, y + 0.25, z, 0, 1, team);
      if (asTree || (type === 'm_mirage' && e.cloaked && !moving)) putAt((e.id & 1) ? 'pine' : 'oak', x, 0, z, e.id, 1, WHITE);
      else {
        const bob = 0;
        let pose = null;
        const key = inf ? figureKey(type, nation, e.id) : vid(type, nation);
        if (inf) {
          const s = rec || { walk: moving ? 1 : 0, aim: 0 };
          const firing = w && e.firingT != null && e.firingT < 1.6;
          const k = Math.min(1, gdt * 10);
          s.walk = lerp(s.walk || 0, moving && !air ? 1 : 0, k);
          s.aim = lerp(s.aim || 0, firing ? 1 : moving ? 0.25 : air ? 0.6 : 0, k);
          // reload: after a burst the gun comes up and the magazine is swapped before standing down
          let aimP = s.aim, buckle = 0;
          if (s.rlArm === undefined) { s.rlArm = 0; s.hpSeen = e.hp; s.stag = 0; }
          if (firing) s.rlArm = 1;
          if (s.rlArm && !firing && !moving && e.firingT != null && e.firingT < 3.4 && !air) aimP = 1 + (e.firingT - 1.6) / 1.8;
          else if (!firing && (moving || e.firingT == null || e.firingT >= 3.4)) s.rlArm = 0;
          // stagger when hit
          if (e.hp < s.hpSeen - 0.5) s.stag = Math.min(1, s.stag + 0.8);
          s.hpSeen = e.hp; s.stag = Math.max(0, s.stag - gdt * 3.2);
          buckle = Math.min(0.24, s.stag * s.stag * 0.3);
          pose = [s.walk, aimP, recoil, buckle];
        }
        let roll = d.cat === 'naval' ? Math.sin(t * 1.3 + e.id) * 0.025 : type === 'm_jet' || type === 'm_eagle' ? Math.sin(t * 1.1 + e.id) * 0.06 : 0;
        let pitch = air && moving && !inf ? -0.08 : 0;
        if (ground) {
          pitch += kPitch; roll += kRoll;
          if (recoil && w && w.damage > 40) { const kr = clamp(w.damage / 220, 0.25, 1) * 0.05 * recoil, rel = tf - face; pitch += kr * Math.cos(rel); roll -= kr * Math.sin(rel); }
        }
        const girth = inf ? scaleU * 1.12 : scaleU; // people are a touch broader than life so they read from above
        compose(_base, x + ox, y + bob, z + oz, -face, pitch, roll, girth, scaleU, girth);
        put(key, _base, team, { glow: glow || (e._slow > 0 ? 5 : 0), alpha, phase, pose, turret: -(tf - face), time: t + e.id });
      }
      // contact shadow and a thin team ring under every unit
      if (!wet && !asTree) {
        const sz = inf ? 0.5 * scaleU : clamp(rad * 3.4, 0.9, 2.3);
        contactS.add(x, 0.033, z, sz * (air ? 0.7 : 1), sz * (air ? 0.7 : 1), 0, F.glow, 0, 0, 0, (air ? 0.35 : 0.8) * alpha, 2);
        if (!air && alpha > 0.5) {
          const rs = inf ? 0.56 * scaleU : clamp(rad * 2.9, 0.8, 2);
          contactS.add(x, 0.036, z, rs, rs, 0, F.team, team.r * 0.8, team.g * 0.8, team.b * 0.8, 0.75, 2);
        }
      }
      if (e.champion) drawAura(e, t);
      if (d.shieldRadius) addS.add(x, 0.05, z, d.shieldRadius * 2.2, d.shieldRadius * 2.2, -t * 0.1, F.aura, 0.02, 0.12, 0.18, 0.45, 2);
      const chilled = e._slow > 0;
      if (chilled && gdt > 0 && Math.random() < gdt * 5) smoke(x + rnd(-0.2, 0.2), rnd(0.1, 0.4), z + rnd(-0.2, 0.2), { s: 0.16, c: [0.5, 0.66, 0.78], a: 0.55, vy: 0.1, life: 0.9 });
      // muzzle blast, casings and light
      if (w && e.firingT != null && e.firingT < 0.09 && w.type !== 'bite' && w.type !== 'zap' && w.type !== 'beam' && w.type !== 'ram' && w.type !== 'gas' && w.type !== 'cryo' && w.proj !== 'flame') {
        const mz = model(type).muzzle.map((v) => v * scaleU);
        const len = w.damage > 80 ? 0.55 : w.damage > 40 ? 0.4 : 0.22;
        const c = Math.cos(tf), s = Math.sin(tf);
        const mx = x + c * mz[0], my = y + mz[1], mzz = z + s * mz[0];
        addS.add(mx, my, mzz, len * 1.5, len * 1.5, 0, F.glow, 5, 2.6, 0.8, 0.9, 0);
        addS.line(mx, my, mzz, mx + c * len * 1.3, my, mzz + s * len * 1.3, len * 0.42, 9, 6.5, 2.6, 1);
        for (const da of [-0.8, 0.8]) addS.line(mx, my, mzz, mx + Math.cos(tf + da) * len * 0.6, my, mzz + Math.sin(tf + da) * len * 0.6, len * 0.22, 7, 3.5, 0.8, 1);
        if (rec && rec.shotAt !== frameNo - 1) {
          light(mx, my + 0.15, mzz, 0xffb040, len * 9, 0.12, 1.5 + len * 4);
          if (w.type === 'bullet') emit(x, my, z, { vx: -s * 1.1 + rnd(-0.3, 0.3), vz: c * 1.1, vy: rnd(1, 2), g: 9, life: 0.7, s0: 0.07, s1: 0.07, f: F.streak, r: 2.2, gg: 1.4, b: 0.4, mode: 1, stretch: 0.04 });
          if (w.damage > 40) for (let i = 0; i < 5; i++) smoke(mx, my, mzz, { s: rnd(0.08, 0.18), vx: c * rnd(0.3, 1.2), vz: s * rnd(0.3, 1.2), vy: rnd(0.05, 0.3), drag: 2.5, life: rnd(0.5, 1), c: [0.2, 0.18, 0.16], a: 0.55 });
          if (inf && w.type === 'bullet') smoke(mx, my, mzz, { s: 0.05, vx: c * 0.25, vz: s * 0.25, vy: 0.16, drag: 1.5, life: 0.8, c: [0.3, 0.28, 0.25], a: 0.22 });
          else if (!inf && w.damage > 40) {
            // heavy gun: a lingering bore plume, spent brass and a blast of dust off the ground
            for (let i = 0; i < 3; i++) smoke(mx, my, mzz, { s: rnd(0.1, 0.2) * (w.damage > 80 ? 1.5 : 1), vx: c * rnd(0.05, 0.4), vz: s * rnd(0.05, 0.4), vy: rnd(0.25, 0.6), drag: 1.2, life: rnd(1.1, 1.9), c: [0.13, 0.12, 0.11], a: 0.4 });
            emit(x - c * 0.1 * scaleU, my + 0.05, z - s * 0.1 * scaleU, { vx: -s * rnd(0.7, 1.3), vz: c * rnd(0.7, 1.3), vy: rnd(1.2, 2.2), g: 9, life: 0.8, s0: 0.06, s1: 0.06, f: F.streak, r: 3, gg: 2.2, b: 0.6, mode: 1, stretch: 0.05 });
            if (w.damage > 80 && !wet && !air) { const dc = groundDust(x, z); for (let i = 0; i < 5; i++) smoke(mx + c * 0.2, 0.06, mzz + s * 0.2, { s: rnd(0.15, 0.3), vx: c * rnd(0.3, 1.4) + rnd(-0.5, 0.5), vz: s * rnd(0.3, 1.4) + rnd(-0.5, 0.5), vy: rnd(0.05, 0.3), drag: 2, life: rnd(0.6, 1.3), c: dc.c, a: 0.5 * dc.k }); }
          }
        }
        if (rec) rec.shotAt = frameNo;
      }
      if (gdt > 0) {
        const cf = Math.cos(face), sf = Math.sin(face), hv = topOf(vid(type, nation)) * scaleU;
        if (ground && !wet) {
          // dust and mud thrown by tracks and wheels: heavy on sand, light on tarmac, hovercraft only stir it
          const hover = d.faction === 'meadow', sp = Math.min(1, Math.abs(kSpeed) / 1.4);
          if (moving && sp > 0.08) {
            const dc = groundDust(x, z, nation), n = (hover ? 0.5 : 1) * dc.k * sp * (6 + rad * 18);
            if (Math.random() < gdt * n) {
              const side = Math.random() < 0.5 ? -1 : 1, off = rad * (hover ? 0.2 : 0.62) * side;
              smoke(x - cf * rad * 0.9 - sf * off, 0.06, z - sf * rad * 0.9 + cf * off, { vx: -cf * rnd(0.1, 0.5) - sf * side * rnd(0.05, 0.4), vz: -sf * rnd(0.1, 0.5) + cf * side * rnd(0.05, 0.4), vy: rnd(0.1, 0.4), drag: 1.4, life: rnd(0.7, 1.5) * (0.7 + dc.k * 0.4), s: rad * rnd(0.22, 0.4), c: dc.c, a: Math.min(0.62, 0.3 + dc.k * 0.18) });
              if (!hover && dc.mud && Math.random() < 0.4) emit(x - cf * rad * 0.7 - sf * off, 0.07, z - sf * rad * 0.7 + cf * off, { vx: -cf * rnd(0.3, 1) , vz: -sf * rnd(0.3, 1), vy: rnd(0.8, 1.7), g: 9, life: 0.5, s0: 0.035, s1: 0.03, f: F.smoke, add: false, r: dc.c[0] * 0.5, gg: dc.c[1] * 0.5, b: dc.c[2] * 0.5, a: 0.9 });
            }
          }
          // Dominion stacks breathe black smoke, heavier under load; Vanguard engines shimmer faintly
          if (d.faction === 'ember' && d.cat !== 'building') {
            if (Math.random() < gdt * (moving ? 6 : 2.2)) smoke(x - cf * rad * 0.8, y + hv * 0.72, z - sf * rad * 0.8, { s: 0.07 + rad * 0.09, vx: -cf * 0.18 + 0.12, vz: -sf * 0.18, vy: rnd(0.35, 0.65), drag: 0.4, life: rnd(1, 1.9), c: moving ? [0.02, 0.018, 0.016] : [0.06, 0.055, 0.05], a: moving ? 0.6 : 0.4 });
          } else if (d.faction === 'meadow' && Math.random() < gdt * (moving ? 5 : 2)) {
            emit(x - cf * rad * 0.8, y + hv * 0.5, z - sf * rad * 0.8, { vy: rnd(0.35, 0.7), vx: 0.1, life: 1.1, s0: 0.08 + rad * 0.08, s1: 0.28 + rad * 0.2, f: F.smoke, add: false, r: 0.55, gg: 0.66, b: 0.78, a: 0.1, rot: rnd(0, 6) });
          }
        }
        if (air && alt < 1.6 && hasRotor(vid(type, nation)) && Math.random() < gdt * 22) {
          // rotor downwash scours the ground
          const a = rnd(0, TAU), dc = groundDust(x, z, nation);
          smoke(x + Math.cos(a) * 0.3, 0.05, z + Math.sin(a) * 0.3, { vx: Math.cos(a) * rnd(0.8, 1.8), vz: Math.sin(a) * rnd(0.8, 1.8), vy: rnd(0.05, 0.25), drag: 1.5, life: rnd(0.6, 1.1), s: rnd(0.14, 0.26), c: dc.c, a: 0.4 * dc.k });
        }
        if (d.cat === 'naval' && wet) {
          // bow wave, churned stern and a long white wake; idle hulls shed slow ripples
          const spd = Math.min(1, Math.abs(rec ? (rec.ksp != null ? rec.ksp : 0) : 0));
          if (moving) {
            if (Math.random() < gdt * 26) {
              for (const a of [-1, 1]) emit(x + cf * rad * 1.5 - sf * a * rad * 0.35, WATER_Y + 0.03, z + sf * rad * 1.5 + cf * a * rad * 0.35, { vx: -sf * a * 0.35 + cf * 0.2, vz: cf * a * 0.35 + sf * 0.2, vy: 0.15, life: 0.8, s0: rad * 0.25, s1: rad * 0.7, f: F.smoke, add: false, r: 0.85, gg: 0.92, b: 0.95, a: 0.5 });
              emit(x - cf * rad * 1.5, WATER_Y + 0.05, z - sf * rad * 1.5, { vx: -cf * 0.5 + rnd(-0.1, 0.1), vz: -sf * 0.5 + rnd(-0.1, 0.1), vy: 0.1, life: 1.6, s0: rad * 0.5, s1: rad * 1.4, f: F.smoke, add: false, r: 0.8, gg: 0.9, b: 0.93, a: 0.45 });
            }
            if (d.faction === 'ember' && Math.random() < gdt * 4) smoke(x - cf * rad * 0.2, y + hv * 0.8, z - sf * rad * 0.2, { s: 0.14, vx: -cf * 0.2, vz: -sf * 0.2, vy: rnd(0.3, 0.55), life: rnd(1.4, 2.4), c: [0.03, 0.028, 0.025], a: 0.55 });
          } else if (Math.random() < gdt * 0.7) ringP(x + rnd(-rad, rad), WATER_Y + 0.03, z + rnd(-rad, rad) * 0.6, 0.1, rad * 0.5, 1.6, [0.5, 0.65, 0.7], false, 0.35);
        }
        if (moving && wet && !inf && d.cat !== 'naval' && Math.random() < gdt * 18) {
          const c = Math.cos(face), s = Math.sin(face);
          for (const a of [-1, 1]) emit(x - c * rad * 1.3, WATER_Y + 0.02, z - s * rad * 1.3, { vx: -s * a * 0.45, vz: c * a * 0.45, life: 1.1, s0: rad * 0.4, s1: rad * 1.2, f: F.smoke, add: false, r: 0.6, gg: 0.75, b: 0.8, a: 0.6, mode: 2 });
        }
      }
      if (type === 'e_teslatank' && hash((t * 8) | 0, e.id) > 0.7) arc(x, y + 0.81, z, x + rnd(-0.4, 0.4), y + 0.35, z + rnd(-0.4, 0.4), 0.022, [1.5, 4, 6], 1);
      if (air && !inf && type !== 'e_zeppelin') addS.add(x - Math.cos(face) * 0.55, y + 0.1, z - Math.sin(face) * 0.55, 0.34, 0.34, 0, F.glow, 0.6, 2.2, 5, 0.8, 0);
      damageFx(e, x, y + (inf ? 0.7 : 0.4), z, rad);
      if (e.mindControlledBy) { addS.add(x, y + 1, z, 0.3, 0.3, 0, F.glow, 4, 0.4, 0.2, 0.9, 0); for (let i = 0; i < 2; i++) { const p = (t * 1.4 + i / 2) % 1; addS.add(x, y + 1, z, 0.2 + p * 0.5, 0.2 + p * 0.5, 0, F.ring, 4, 0.6, 0.4, 1 - p, 0); } }
      anchors.set(e.id, [x, y + (dropping ? 1.1 : 0), z, topOf(vid(type, nation)) * scaleU]);
    }

    function drawBuildingEnt(game, view, e, t, anchors) {
      const d = e.def || MC.DEFS[e.type]; if (!d) return;
      const [tx, ty] = footprint(e, d);
      const cx = tx + d.size[0] / 2, cz = ty + d.size[1] / 2, W = d.size[0], H = d.size[1];
      const rec = recs.get(e.id);
      let team = rec ? rec.team : color(colorOf(game, e.owner));
      if (e.disguise && !isAlly(game, view.playerId, e.owner)) team = color(NEUTRAL);
      const ba = e.buildAnim != null ? clamp(e.buildAnim, 0, 1) : 1;
      const sell = e.selling || 0;
      const up = Math.max(0.03, Math.min(ba, 1 - sell));
      // the last girder lands: a ring of dust rolls out from the footings
      if (rec) {
        if (rec.ba < 1 && ba >= 1 && d.role !== 'wall' && !d.water) {
          ringP(cx, 0.08, cz, 0.3, Math.max(W, H) * 1.15, 0.8, [0.34, 0.27, 0.18], false, 0.65);
          for (let i = 0; i < 6 + W * H * 2; i++) {
            const g = rnd(0, TAU);
            smoke(cx + Math.cos(g) * W * 0.55, 0.1, cz + Math.sin(g) * H * 0.55, { vx: Math.cos(g) * rnd(0.4, 1.1), vz: Math.sin(g) * rnd(0.4, 1.1), vy: rnd(0.05, 0.3), drag: 2, life: rnd(0.7, 1.4), s: rnd(0.2, 0.4), c: [0.24, 0.19, 0.12], a: 0.6 });
          }
        }
        rec.ba = ba;
      }
      const glow = e.invulnT > 0 ? 1 : 0, alpha = e.cloaked ? 0.55 : 1;
      let top = 0.8;
      if (up > 0.6 && !d.water) contactS.add(cx, 0.033, cz, W * 1.32, H * 1.32, 0, F.box, 0, 0, 0, d.role === 'wall' ? 0.5 : 0.72, 2);
      const nation = e.disguise && !isAlly(game, view.playerId, e.owner) ? '' : rec ? rec.nation : nationOf(game, e.owner);
      if (d.role === 'wall') {
        const f = d.faction === 'ember' ? 'e' : 'm';
        compose(_base, cx, (up - 1) * 0.8, cz, 0, 0, 0);
        put(vid('wallpost:' + f, nation), _base, team, { glow, alpha });
        const has = (a, b) => walls.has(a + ',' + b);
        for (const [dx, dy, yaw] of [[1, 0, 0], [0, -1, Math.PI / 2], [-1, 0, Math.PI], [0, 1, -Math.PI / 2]]) if (has(tx + dx, ty + dy)) putAt(vid('wallarm:' + f, nation), cx, (up - 1) * 0.8, cz, yaw, 1, team, { glow, alpha });
      } else {
        const key = vid(e.type, nation), m = model(key);
        top = m.h;
        const powered = !(d.needsPower || d.super) || !(game.players[e.owner] && game.players[e.owner].lowPower);
        const aim = e.turretFacing != null ? e.turretFacing : e.facing != null ? e.facing : 1.2;
        const live = ba >= 1 && !sell;
        const y = -(1 - up) * (m.h * 0.92);
        compose(_base, cx, y, cz, 0, 0, 0);
        put(key, _base, team, { glow, alpha, turret: -aim, time: powered && live ? t + (e.id % 17) * 0.31 : 0 });
        if (up < 1) {
          compose(_base, cx, 0, cz, 0, 0, 0, W * 0.94, m.h * Math.min(1, up + 0.25), H * 0.94);
          put('scaffold', _base, WHITE);
          if (gdt > 0 && Math.random() < gdt * 14) sparks(cx + rnd(-0.45, 0.45) * W, rnd(0.1, m.h * up + 0.1), cz + H * 0.47, 3, 1.4, [6, 4.5, 2]);
          if (gdt > 0 && Math.random() < gdt * 7) smoke(cx + rnd(-0.5, 0.5) * W, 0.08, cz + H * 0.5, { vy: 0.2, life: 0.9, s: 0.22, c: [0.2, 0.15, 0.09], a: 0.6 });
        }
        if (live && powered) buildingFx(game, e, d, cx, cz, t + (e.id % 17) * 0.31);
        const w = d.weapon && MC.WEAPONS[d.weapon];
        if (w && e.firingT != null && e.firingT < 0.09 && w.type !== 'beam' && w.type !== 'zap') {
          const mz = m.muzzle, c = Math.cos(aim), s = Math.sin(aim), mx = cx + c * mz[0], mzz = cz + s * mz[0];
          addS.add(mx, mz[1], mzz, 0.7, 0.7, 0, F.glow, 5, 2.6, 0.8, 0.9, 0);
          addS.line(mx, mz[1], mzz, mx + c * 0.55, mz[1], mzz + s * 0.55, 0.2, 9, 6.5, 2.6, 1);
          light(mx, mz[1] + 0.2, mzz, 0xffb040, 4, 0.1, 3);
        }
        const hr = e.maxHp ? e.hp / e.maxHp : 1;
        if (hr < 0.55) {
          damageFx(e, cx - W * 0.2, top * 0.55, cz, W * 0.5);
          if (hr < 0.4 && W > 1) damageFx(e, cx + W * 0.24, top * 0.35, cz + H * 0.15, W * 0.4);
        }
      }
      if (d.garrison && e.passengers && e.passengers.length) {
        const ent = game.entities.get(e.passengers[0]);
        putAt('flag', cx + W * 0.36, 0, cz + H * 0.3, 0, 1, ent ? color(colorOf(game, ent.owner)) : team);
      }
      if (d.faction === 'neutral' && d.capturable && e.owner >= 0) putAt('flag', cx - W * 0.42, 0, cz + H * 0.38, 0, 1, team);
      anchors.set(e.id, [cx, 0, cz, top]);
    }

    // glows, smoke plumes and arcs that make buildings feel alive
    function buildingFx(game, e, d, cx, cz, t) {
      const plume = (x, y, z, rate, c, s) => { if (gdt > 0 && Math.random() < gdt * rate) smoke(cx + x, y, cz + z, { c, s: s || 0.18, vy: rnd(0.45, 0.8), vx: rnd(0.15, 0.4), vz: rnd(-0.1, 0.05), life: rnd(1.6, 3), a: 0.6 }); };
      const glow = (x, y, z, s, r_, g_, b_, a) => addS.add(cx + x, y, cz + z, s, s, 0, F.glow, r_, g_, b_, a, 0);
      const zap = (x, y, z, rate, reach) => { if (hash((t * rate) | 0, e.id) > 0.55) arc(cx + x, y, cz + z, cx + x + rnd(-reach, reach), y - rnd(0.3, 0.8), cz + z + rnd(-reach, reach), 0.022, [1.5, 4, 6.5], 1); };
      const DARK = [0.03, 0.026, 0.023], PALE = [0.35, 0.34, 0.33];
      let charge = 0;
      if (d.super) { const p = game.players[e.owner]; const s = p && p.supers && p.supers[d.super]; charge = s ? clamp(s.ready ? 1 : s.charge || 0, 0, 1) : 0; }
      switch (e.type) {
        case 'e_hq': plume(-1.05, 1.75, 0.55, 3, DARK); glow(0, 0.35, 1.35, 0.9, 3, 1.2, 0.2, 0.5 + Math.sin(t * 5) * 0.15); break;
        case 'e_power': plume(-0.55, 1.4, -0.4, 4, DARK, 0.22); plume(-0.02, 1.6, -0.5, 4, DARK, 0.22); glow(-0.3, 0.3, 0.9, 0.7, 3, 1, 0.15, 0.5 + Math.sin(t * 9) * 0.2); break;
        case 'm_power': for (const x of [-0.46, 0.46]) glow(x, 0.55, 0.25, 0.7, 0.3, 2.2, 3.5, 0.35 + Math.sin(t * 6 + x) * 0.15); break;
        case 'e_refinery': plume(-1.15, 1.9, -1, 4, DARK, 0.24); plume(-0.7, 1.55, -1.12, 3, DARK); break;
        case 'm_refinery': plume(-0.92, 1.35, -0.75, 1.5, PALE, 0.12); plume(-0.35, 1.35, -0.75, 1.5, PALE, 0.12); break;
        case 'e_barracks': plume(0.55, 1.2, -0.35, 2, PALE, 0.09); break;
        case 'm_factory': plume(1.15, 1.55, -1.1, 2, PALE, 0.14); break;
        case 'e_factory': plume(-1.1, 2.1, -1.15, 5, DARK, 0.3); plume(-0.55, 1.75, -1.2, 4, DARK, 0.24); if (hash((t * 14) | 0, 3) > 0.7) { glow(0, 0.3, 0.75, 0.5, 6, 3.5, 1, 1); if (gdt > 0 && Math.random() < 0.2) sparks(cx, 0.35, cz + 0.65, 3, 1.3); } break;
        case 'e_tech': zap(-0.7, 2.14, -0.2, 8, 0.5); glow(-0.7, 2.14, -0.2, 0.6, 0.5, 2.5, 4, 0.6 + Math.sin(t * 6) * 0.25); plume(0.45, 1.35, -0.3, 1.5, [0.1, 0.2, 0.05], 0.12); break;
        case 'm_tech': glow(-0.7, 1.3, -0.1, 1.4, 0.2, 1.4, 2.4, 0.25 + Math.sin(t * 2) * 0.12); break;
        case 'm_prism': { const s = 0.7 + Math.sin(t * 3) * 0.12 + (e.firingT != null && e.firingT < 0.3 ? 1.2 - e.firingT * 4 : 0); glow(0, 1.46, 0, s, 0.5, 3, 4.5, 0.6); break; }
        case 'e_tesla': zap(0, 1.6, 0, 7, 0.5); glow(0, 1.6, 0, 0.6 + (e.firingT != null && e.firingT < 0.3 ? 1.4 - e.firingT * 4.5 : 0), 0.6, 2.6, 5, 0.65 + Math.sin(t * 9) * 0.2); break;
        case 'e_reactor': for (const x of [-0.75, 0.75]) plume(x, 1.7, -0.55, 4, [0.45, 0.44, 0.42], 0.36); glow(0, 1.1, 0.85, 0.9, 0.8, 3.5, 0.3, 0.35 + Math.pow(Math.max(0, Math.sin(t * 3)), 4) * 0.5); break;
        case 'e_vats': for (const z of [-0.65, 0.62]) { glow(0, 1.0, z, 0.9, 0.3, 1.5, 0.15, 0.2 + Math.sin(t * 2 + z) * 0.06); plume(0, 1.05, z, 1.2, [0.14, 0.28, 0.06], 0.18); } break;
        case 'm_cloud': for (const x of [-0.4, 0.4]) plume(x, 1.15, -0.15, 3.5, [0.3, 0.34, 0.38], 0.3); break;
        case 'm_super_blink': glow(0, 1.2, 0, 0.6 + charge * 2, 2.2, 0.6, 5, charge * 0.8); for (let i = 0; i < 6; i++) { const a = t * 1.8 + i * TAU / 6; glow(Math.cos(a) * 0.72, 0.45, 0.05 + Math.sin(a) * 0.72, 0.28, 2.4, 0.8, 5, 0.3 + charge * 0.7); } break;
        case 'm_super_storm': glow(0, 2.55, 0, 0.6 + charge * 1.4, 1.2, 2, 5.5, charge * 0.85); if (hash((t * 7) | 0, 11) > 0.92 - charge * 0.55) { const s = Math.random() < 0.5 ? -1 : 1; arc(cx, 2.55, cz, cx + s * 1.02, 1.52, cz + (Math.random() < 0.5 ? -0.95 : 0.95), 0.025, [2, 3.5, 7], 1); } break;
        case 'e_super_shield': glow(0, 1.2, 0, 1.6 + charge, 4, 1.8, 0.2, charge * (0.4 + Math.sin(t * 3) * 0.12)); break;
        case 'e_super_comet': glow(0, 2.15, 0, 0.3 + charge * 0.5, 5, 0.6, 0.2, charge * (0.6 + Math.sin(t * 8) * 0.4)); plume(-0.7, 0.6, 0.2, 1.5, PALE, 0.2); plume(0.7, 0.6, 0.2, 1.5, PALE, 0.2); break;
        case 'n_house': plume(-0.4, 1.45, -0.3, 1.5, DARK, 0.12); break;
        case 'n_well': glow(-0.45, 1.0, -0.3, 0.45, 5, 2, 0.3, 0.7 + Math.sin(t * 17) * 0.2); plume(-0.45, 1.1, -0.3, 2.5, DARK, 0.14); break;
        case 'n_tower': glow(Math.cos(t * 1.2) * 0.45, 1.47, Math.sin(t * 1.2) * 0.45, 0.45, 4, 3.6, 2.4, 0.8); break;
      }
    }

    // ------------------------------------------------ champion abilities
    // colour (additive), dust/gas colour and flavour per champion
    const STYLE = {
      c_vane: { c: [5, 3.4, 0.9], d: [0.2, 0.16, 0.1], kind: 'rally' }, c_roe: { c: [6, 2.2, 0.3], d: [0.03, 0.02, 0.018], kind: 'fire' },
      c_quinn: { c: [0.7, 3.6, 5], d: [0.18, 0.26, 0.3], kind: 'shield' }, c_marr: { c: [3.4, 4, 5], d: [0.24, 0.24, 0.24], kind: 'air' },
      c_korr: { c: [4.5, 1.2, 0.5], d: [0.2, 0.17, 0.13], kind: 'quake' }, c_sahra: { c: [4.5, 3, 1.2], d: [0.42, 0.3, 0.15], kind: 'sand' },
      c_nettle: { c: [1.2, 4.2, 0.4], d: [0.16, 0.3, 0.05], kind: 'gas' }, c_hakon: { c: [1.6, 3.4, 5.5], d: [0.55, 0.68, 0.78], kind: 'frost' },
    };
    const styleOf = (f) => {
      const s = STYLE[f.champion];
      if (s) return s;
      const id = String(f.ability || '').toLowerCase();
      if (/fire|flame|burn|inferno|cinder/.test(id)) return STYLE.c_roe;
      if (/gas|poison|toxic|blight|plague/.test(id)) return STYLE.c_nettle;
      if (/frost|ice|cryo|freez|winter/.test(id)) return STYLE.c_hakon;
      if (/shield|ward|field|barrier/.test(id)) return STYLE.c_quinn;
      if (/air|strike|bomb|dive|strafe/.test(id)) return STYLE.c_marr;
      return STYLE.c_vane;
    };
    const has2 = (f) => f.x2 != null && f.y2 != null && Math.hypot(f.x2 - f.x, f.y2 - f.y) > 0.4;
    // seconds until a strike lands (the sim draws its own explosion then)
    const DELAY = { volley: 1, magma: 0.4, airstrike: 1.8, quake: 0.2, stasis: 0.3, snare: 0.4, whiteout: 0.5 };
    function abilityBurst(f) {
      const wait = DELAY[f.ability] || 0, R = clamp(f.size || 2, 0.5, 9), tx = has2(f) ? f.x2 : f.x, tz = has2(f) ? f.y2 : f.y;
      if (f.ability === 'volley' || f.ability === 'airstrike') for (let i = 0; i < 9; i++) later(Math.max(0, wait - 0.35) + i * 0.035, () => { const x = tx + rnd(-0.75, 0.75) * R, z = tz + rnd(-0.75, 0.75) * R; emit(x - 2.4, 6, z, { vx: 8, vy: -20, life: 0.3, s0: 0.11, s1: 0.11, f: F.streak, r: 6, gg: 4, b: 1.6, mode: 1, stretch: 0.06 }, true); });
      if (f.ability === 'nanite') for (let i = 0; i < 24; i++) { const x = tx + rnd(-0.8, 0.8) * R, z = tz + rnd(-0.8, 0.8) * R; emit(x, rnd(0.1, 0.6), z, { vy: rnd(0.4, 1), life: rnd(0.7, 1.3), s0: 0.16, s1: 0.05, f: F.star, r: 0.8, gg: 4.5, b: 2 }); }
      if (wait > 0.15) { flashP(f.x, 0.6, f.y, 1, 0.2, styleOf(f).c); later(wait, () => impact(f)); } else impact(f);
    }
    function impact(f) {
      const s = styleOf(f), R = clamp(f.size || 2, 0.5, 9);
      const tx = has2(f) ? f.x2 : f.x, tz = has2(f) ? f.y2 : f.y;
      if (!DELAY[f.ability]) flashP(f.x, 0.6, f.y, 1.6, 0.25, s.c);
      light(tx, 1.2, tz, new THREE.Color(s.c[0] / 6, s.c[1] / 6, s.c[2] / 6).getHex(), 18, 0.7, R * 2 + 3);
      ringP(tx, 0.1, tz, 0.2, R, 0.55, [s.c[0] * 0.4, s.c[1] * 0.4, s.c[2] * 0.4], true, 0.75);
      const n = Math.round((14 + R * 9) * capScale);
      for (let i = 0; i < n; i++) {
        const a = rnd(0, TAU), q = Math.sqrt(Math.random()) * R, x = tx + Math.cos(a) * q, z = tz + Math.sin(a) * q;
        if (s.kind === 'fire') { fire(x, rnd(0.05, 0.3), z, { s: rnd(0.35, 0.8), life: rnd(0.4, 1.1), t: -q * 0.08 }); if (i % 3 === 0) smoke(x, 0.3, z, { s: rnd(0.3, 0.6), t: -rnd(0.2, 0.7) }); }
        else if (s.kind === 'gas') smoke(x, rnd(0.1, 0.4), z, { s: rnd(0.35, 0.75), c: s.d, a: 0.65, vy: rnd(0.02, 0.2), vx: rnd(-0.15, 0.15), life: rnd(1.6, 3.2) });
        else if (s.kind === 'frost') { sparks(x, 0.1, z, 1, 1.2, s.c); if (i % 2 === 0) smoke(x, 0.1, z, { s: rnd(0.25, 0.55), c: s.d, a: 0.6, vy: 0.1, life: rnd(1, 2.2) }); }
        else if (s.kind === 'sand' || s.kind === 'quake') smoke(x, 0.1, z, { s: rnd(0.3, 0.65), c: s.d, a: 0.75, vy: rnd(0.1, 0.6), vx: -Math.sin(a) * (s.kind === 'sand' ? 1.6 : 0.2), vz: Math.cos(a) * (s.kind === 'sand' ? 1.6 : 0.2), drag: 1.2, life: rnd(0.8, 1.8), t: -q * 0.05 });
        else emit(x, rnd(0.05, 0.3), z, { vy: rnd(0.6, 1.8), life: rnd(0.5, 1.3), s0: rnd(0.08, 0.18), s1: 0.02, f: F.glow, r: s.c[0], gg: s.c[1], b: s.c[2] });
      }
      if (s.kind === 'quake') { debris(tx, 0.1, tz, 16, 2.6); shakeAt(tx, tz, 8); ringP(tx, 0.08, tz, 0.2, R * 1.2, 0.9, [0.3, 0.24, 0.17], false, 0.7); }
      if (s.kind === 'frost') decal(F.splat, tx, tz, R * 1.7, { r: 0.55, g: 0.72, b: 0.85, a: 0.6, life: 6, grow: 0.5 });
      if (s.kind === 'gas') decal(F.splat, tx, tz, R * 1.6, { r: 0.09, g: 0.16, b: 0.02, a: 0.55, life: 7, grow: 1 });
      if (s.kind === 'fire') scorch(tx, tz, R * 1.8, 14);
    }
    // lasting part of an ability: ground sigil, light pillar, beam to the target
    function drawAbility(f) {
      const s = styleOf(f), age = f.t || 0, dur = f.dur || 0.8, p = clamp(age / dur, 0, 1), q = 1 - p;
      const R = clamp(f.size || 2, 0.5, 9), tx = has2(f) ? f.x2 : f.x, tz = has2(f) ? f.y2 : f.y;
      const c = s.c, a = Math.min(1, q * 2.5) * Math.min(1, age * 6 + 0.2);
      addS.add(tx, 0.07, tz, R * 2.15, R * 2.15, age * 0.8, F.aura, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, a, 2);
      if (has2(f) && age < 0.6) { addS.line(f.x, 0.6, f.y, tx, 0.3, tz, 0.28, c[0] * 0.4, c[1] * 0.4, c[2] * 0.4, q); addS.line(f.x, 0.6, f.y, tx, 0.3, tz, 0.08, c[0], c[1], c[2], q); }
      if (age < 0.5) addS.line(f.x, 0.1, f.y, f.x, 4.2, f.y, 0.5 * (1 - age * 2) + 0.05, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 1 - age * 2);
      if (s.kind === 'shield') for (let i = 0; i < 3; i++) addS.add(tx, 0.15 + i * 0.35, tz, R * (2 - i * 0.35), R * (2 - i * 0.35), 0, F.ring, c[0] * 0.14, c[1] * 0.14, c[2] * 0.14, a, 2);
      if (gdt > 0) {
        if (s.kind === 'gas' && Math.random() < gdt * 12) smoke(tx + rnd(-0.7, 0.7) * R, 0.2, tz + rnd(-0.7, 0.7) * R, { s: rnd(0.4, 0.8), c: s.d, a: 0.5 * q, vy: 0.08, life: 1.6 });
        if (s.kind === 'fire' && q > 0.2 && Math.random() < gdt * 18) fire(tx + rnd(-0.7, 0.7) * R, 0.1, tz + rnd(-0.7, 0.7) * R, { s: rnd(0.3, 0.6) });
        if (s.kind === 'rally' && Math.random() < gdt * 14) emit(tx + rnd(-0.8, 0.8) * R, 0.1, tz + rnd(-0.8, 0.8) * R, { vy: rnd(0.5, 1.1), life: 0.8, s0: 0.09, s1: 0.02, f: F.star, r: c[0], gg: c[1], b: c[2] });
      }
    }
    // champion on the field: aura circle at its feet
    function drawAura(e, t) {
      const s = STYLE[e.type] || STYLE.c_vane, R = e.auraRadius || 0;
      if (R > 0) addS.add(e.x, 0.055, e.y, R * 2.2, R * 2.2, t * 0.12, F.aura, s.c[0] * 0.09, s.c[1] * 0.09, s.c[2] * 0.09, 0.4, 2);
      addS.add(e.x, 0.06, e.y, 1.25, 1.25, -t * 0.7, F.aura, s.c[0] * 0.2, s.c[1] * 0.2, s.c[2] * 0.2, 0.7, 2);
      const lv = clamp(e.level || 1, 1, 5);
      if (gdt > 0 && Math.random() < gdt * lv * 1.6) emit(e.x + rnd(-0.25, 0.25), rnd(0.05, 0.3), e.y + rnd(-0.2, 0.2), { vy: rnd(0.4, 0.9), life: 0.8, s0: 0.06, s1: 0.015, f: F.glow, r: s.c[0], gg: s.c[1], b: s.c[2] });
    }

    // ------------------------------------------------ projectiles and effects
    function drawProjectile(p, t) {
      const k = p.kind, x = p.x, z = p.y;
      let hz = p.z || 0;
      if (!hz && (k === 'arc' || k === 'missile' || k === 'bomb')) hz = Math.sin(clamp(p.t || 0, 0, 1) * Math.PI) * (k === 'bomb' ? 0.4 : 2);
      const y = clamp(hz, 0, 8) * 1.2 + (k === 'torpedo' ? WATER_Y + 0.02 : 0.42);
      const dx = (p.tx != null ? p.tx : p.x) - (p.sx != null ? p.sx : p.x), dz = (p.ty != null ? p.ty : p.y) - (p.sy != null ? p.sy : p.y);
      const L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
      let uy = 0;
      if (k === 'arc' || k === 'missile') uy = Math.cos(clamp(p.t || 0, 0, 1) * Math.PI) * 2.4 * Math.PI / L;
      const n = Math.hypot(1, uy), vx = ux / n, vy = uy / n, vz = uz / n;
      const streak = (len, w, r_, g_, b_, a) => addS.line(x - vx * len, y - vy * len, z - vz * len, x, y, z, w, r_, g_, b_, a);
      if (k === 'flame') {
        for (let i = 0; i < 5; i++) { const b = i * 0.16, w = 0.42 - i * 0.055; addS.add(x - vx * b, y - vy * b, z - vz * b, w, w, t * 9 + i * 2, FLAMES[(i + ((t * 14) | 0)) % 3], 4.5, 1.8 - i * 0.22, 0.35, 0.95 - i * 0.12, 0); }
        return;
      }
      if (k === 'gas') {
        for (let i = 0; i < 4; i++) { const b = i * 0.2, w = 0.3 + i * 0.09; alphaS.add(x - vx * b, y - vy * b, z - vz * b, w, w, i * 2 + t * 2, SMOKES[i % 3], 0.2, 0.34, 0.05, 0.75 - i * 0.12, 0); }
        addS.add(x, y, z, 0.2, 0.2, 0, F.glow, 0.8, 2.4, 0.2, 0.7, 0);
        return;
      }
      if (k === 'cryo') { streak(0.7, 0.16, 0.6, 1.8, 3.5, 0.8); streak(0.35, 0.06, 5, 8, 9, 1); addS.add(x, y, z, 0.4, 0.4, t * 5, F.star, 2, 4.5, 6, 1, 0); return; }
      if (k === 'bullet' || k === 'tracer') { streak(0.65, 0.11, 2.4, 0.8, 0.1, 0.8); streak(0.4, 0.045, 9, 7, 3, 1); }
      else if (k === 'flak') { streak(0.45, 0.085, 6, 3, 0.6, 1); addS.add(x, y, z, 0.28, 0.28, 0, F.glow, 5, 2.4, 0.5, 0.9, 0); }
      else if (k === 'shell') { streak(0.95, 0.19, 2.2, 0.6, 0.05, 0.6); streak(0.5, 0.085, 9, 6, 2, 1); addS.add(x, y, z, 0.36, 0.36, 0, F.glow, 6, 3.6, 0.8, 0.9, 0); }
      else if (k === 'bomb') { compose(_base, x, y, z, -Math.atan2(dz, dx), -1.3, 0, 0.3); put('warhead', _base, WHITE); }
      else if (k === 'torpedo') {
        if (gdt > 0 && Math.random() < gdt * 30) emit(x - ux * 0.2, WATER_Y + 0.02, z - uz * 0.2, { life: 0.9, s0: 0.1, s1: 0.3, f: F.smoke, add: false, r: 0.7, gg: 0.82, b: 0.86, a: 0.7, mode: 2 });
        compose(_base, x, WATER_Y, z, -Math.atan2(dz, dx), 0, 0, 0.22); put('warhead', _base, WHITE);
      } else {
        const big = k === 'missile' ? 1.7 : 1;
        if (gdt > 0 && Math.random() < gdt * 45) smoke(x - vx * 0.22 * big, y - vy * 0.22, z - vz * 0.22 * big, { vy: rnd(-0.05, 0.15), vx: rnd(-0.1, 0.1), vz: rnd(-0.1, 0.1), life: rnd(0.6, 1.3), s: 0.085 * big, c: [0.3, 0.28, 0.26], a: 0.75 });
        if (k === 'arc') { streak(0.55, 0.075, 4, 2, 0.6, 0.8); compose(_base, x, y, z, -Math.atan2(dz, dx), Math.asin(vy), 0, 0.14); put('warhead', _base, WHITE); addS.add(x, y, z, 0.22, 0.22, 0, F.glow, 5, 2, 0.3, 0.8, 0); }
        else {
          compose(_base, x, y, z, -Math.atan2(dz, dx), Math.asin(vy), 0, 0.17 * big); put('warhead', _base, WHITE);
          addS.add(x - vx * 0.2 * big, y - vy * 0.2 * big, z - vz * 0.2 * big, 0.42 * big, 0.42 * big, 0, F.glow, 7, 3, 0.5, 1, 0);
          streak(0.55 * big, 0.11 * big, 6, 2.4, 0.3, 0.9);
        }
      }
    }
    const isWarning = (f) => f.kind === 'ring' && (f.dur || 0) >= 3;
    const hexRGB = (h, k) => { const c = color(h || '#ffffff'); return [c.r * k, c.g * k, c.b * k]; };

    // turn newly created sim effects into particles
    function ingest(game, vis) {
      for (const f of game.effects || []) {
        if (seenFx.has(f)) continue;
        seenFx.add(f);
        if (f.kind === 'corpse' || (f.kind === 'debris' && seenDeath.has(f))) continue;
        if (!vis(f.x, f.y) && f.kind !== 'nuke') continue;
        const x = f.x, z = f.y, size = clamp(f.size || 0.5, 0.05, 9);
        switch (f.kind) {
          case 'explosion':
            explode(x, 0.05, z, clamp(size, 0.5, 3.5));
            if (f.color === '#cbd5ff') { flashP(x, 0.5, z, 3, 0.22, [3, 4, 8]); light(x, 1, z, 0x8090ff, 30, 0.3, 8); }
            break;
          case 'nuke': megaBoom(x, z, Math.max(3, size)); break;
          case 'muzzle': break;   // drawn from the shooter
          case 'ability': abilityBurst(f); break;
          case 'hit':
            if (isWater(x, z)) { splashFx(x, z, size * 0.25); break; }
            if (size >= 0.7) { explode(x, 0.2, z, 0.6, { noGround: true, quiet: true }); if (Math.random() < 0.7) scorch(x + rnd(-0.1, 0.1), z, rnd(0.6, 0.9), 16); }
            else { flashP(x, 0.3, z, 0.34, 0.08); sparks(x, 0.3, z, 4, 1.8); smoke(x, 0.1, z, { s: 0.1, vy: 0.35, life: 0.5, c: [0.18, 0.13, 0.08], a: 0.7 }); }
            break;
          case 'spark': sparks(x, 0.3, z, 7, 1.9, hexRGB(f.color, 6)); flashP(x, 0.3, z, 0.4, 0.1, hexRGB(f.color, 3)); break;
          case 'debris': debris(x, 0.2, z, Math.round(4 + size * 4), 2.2); break;
          case 'smoke': for (let i = 0; i < 4 + size * 3; i++) smoke(x + rnd(-size, size) * 0.5, rnd(0, 0.35), z + rnd(-size, size) * 0.4, { t: -rnd(0, 0.6), s: rnd(0.25, 0.45) }); break;
          case 'splash': splashFx(x, z, size * 0.7); break;
          case 'beam': if (size >= 0.5) light(f.x2, 0.6, f.y2, 0x40d0ff, 10, 0.3, 4); break;
          case 'zap': light(f.x2 != null ? f.x2 : x, 0.8, f.y2 != null ? f.y2 : z, 0x60b8ff, size >= 2.5 ? 40 : 10, 0.25, size >= 2.5 ? 9 : 4); break;
          case 'warp': flashP(x, 0.4, z, size * 1.6, 0.3, [3.5, 1.2, 7]); light(x, 0.8, z, 0x9040ff, 16, 0.6, 5); sparks(x, 0.4, z, 16, 2.4, [3, 1.2, 7]); break;
        }
      }
    }
    // effects that persist for their lifetime are redrawn every frame
    function drawEffect(f) {
      const x = f.x, z = f.y, age = f.t || 0, dur = f.dur || 0.6, p = clamp(age / dur, 0, 1), q = 1 - p;
      const size = clamp(f.size || 0.5, 0.05, 9);
      const x2 = f.x2 != null ? f.x2 : x, z2 = f.y2 != null ? f.y2 : z;
      const seed = ((f.x * 97 + f.y * 57) * 3) | 0;
      switch (f.kind) {
        case 'beam': {
          if (size < 0.5) { addS.line(x, 0.42, z, x2, 0.35, z2, 0.07, 3, 1.6, 0.5, q * 0.8); addS.line(x, 0.42, z, x2, 0.35, z2, 0.025, 8, 7, 4, q); break; }
          const y = size >= 1.3 ? 1.46 : 0.6, w = size;
          addS.line(x, y, z, x2, 0.35, z2, (0.45 * q + 0.14) * w, 0.2, 1.6, 2.4, q * 0.8);
          addS.line(x, y, z, x2, 0.35, z2, (0.18 * q + 0.04) * w, 2, 6.5, 8, q);
          addS.line(x, y, z, x2, 0.35, z2, 0.05, 10, 10, 10, q);
          addS.add(x2, 0.4, z2, 0.8 * q + 0.3, 0.8 * q + 0.3, 0, F.glow, 2, 6, 9, q, 0); addS.add(x, y, z, 0.6, 0.6, 0, F.glow, 2, 5, 8, q, 0);
          if (gdt > 0 && Math.random() < 0.5) sparks(x2, 0.35, z2, 2, 2.2, [3, 6, 8]);
          break;
        }
        case 'zap': {
          const tall = size >= 2.5, sy = tall ? 6.5 : size >= 1.3 ? 1.6 : 0.75;
          for (let k = 0; k < (tall ? 3 : 2); k++) arc(x + (tall ? (k - 1) * 0.5 : 0), sy, z, x2, tall ? 0.05 : 0.35, z2, (tall ? 0.085 : 0.035) * (k ? 0.6 : 1), [2.2, 4.5, 8], Math.min(1, q * 1.6));
          addS.add(x2, 0.3, z2, tall ? 2.6 : 0.8, tall ? 2.6 : 0.8, 0, F.glow, 1.5, 3.5, 8, q, 0);
          if (gdt > 0 && Math.random() < 0.35) sparks(x2, 0.2, z2, 3, 2, [2, 4, 8]);
          break;
        }
        case 'heal':
          for (let i = 0; i < 4; i++) { const hx = x + (hash(i, seed) - 0.5) * (size + 0.4), hz = z + (hash(i, seed, 3) - 0.5) * 0.4, y = 0.4 + p * 0.7 + hash(i, seed, 2) * 0.35; addS.line(hx, y - 0.11, hz, hx, y + 0.11, hz, 0.07, 0.6, 5, 0.9, q); addS.line(hx - 0.1, y, hz, hx + 0.1, y, hz, 0.07, 0.6, 5, 0.9, q); }
          break;
        case 'storm': {
          const R = Math.max(2, f.size || 6), fade = clamp(Math.min(age * 2, (dur - age) * 1.5), 0, 1);
          decalS.add(x, 0.05, z, R * 2.6, R * 2.6, 0, F.glow, 0.004, 0.006, 0.02, 0.75 * fade, 6);
          for (let i = 0; i < 46; i++) {
            const a = hash(i, 71) * TAU + age * (0.15 + hash(i, 75) * 0.22), d = Math.sqrt(hash(i, 72)) * R, s = 1.7 + hash(i, 73) * 1.6;
            const c = i % 3 ? [0.02, 0.02, 0.032] : [0.08, 0.09, 0.16];
            alphaS.add(x + Math.cos(a) * d, 4.4 + hash(i, 74) * 0.8, z + Math.sin(a) * d, s, s * 0.7, hash(i, 76) * 0.6, F.smoke, c[0], c[1], c[2], 0.7 * fade, 4);
          }
          const step = (age * 9) | 0;
          if (hash(step, 5) > 0.5) { const lx = x + (hash(step, 1) - 0.5) * R, lz = z + (hash(step, 2) - 0.5) * R; addS.add(lx, 4.6, lz, 4, 3, 0, F.glow, 1.6, 2, 6, fade * 0.8, 4); if (gdt > 0) light(lx, 3, lz, 0x8898ff, 20, 0.12, 9); }
          break;
        }
        case 'warp': {
          const R = Math.max(0.6, f.size || 1.5);
          for (let i = 0; i < 3; i++) { const k = (p * 1.6 + i / 3) % 1, s = R * (1 - k * 0.6) * 2.4; addS.add(x, 0.08 + k * 1.2, z, s, s, 0, F.ring, 3.2, 1, 7, q, 2); }
          for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + p * 6, d = R * q; addS.line(x + Math.cos(a) * d, 0.1 + p * 0.4, z + Math.sin(a) * d, x + Math.cos(a) * d, 0.7 + p * 0.9, z + Math.sin(a) * d, 0.08 * q, 5, 3, 8, q); }
          break;
        }
        case 'ring':
          if (isWarning(f)) inbound(x, z, size, age, dur);
          else { const c = hexRGB(f.color, 3), s = size * (0.3 + p * 0.9) * 2.5; addS.add(x, 0.09, z, s, s, 0, F.ring, c[0], c[1], c[2], q, 2); }
          break;
        case 'shield': case 'text': break;
        case 'ability': drawAbility(f); break;
        case 'explosion': case 'muzzle': case 'hit': case 'smoke': case 'spark': case 'debris': case 'splash': case 'corpse': case 'nuke': break;
        default: { const c = hexRGB(f.color, 2); addS.add(x, 0.3, z, size, size, 0, F.glow, c[0], c[1], c[2], q, 0); }
      }
    }
    // superweapon inbound: a warhead screaming down on the marked ground
    function inbound(x, z, R, age, delay) {
      const k = clamp(age / delay, 0, 1), h = (1 - k * k) * 16, mx = x - h * 0.5, mz = z - h * 0.3;
      const pulse = R * (1.1 - ((age * (1 + k * 3)) % 1) * 0.3) * 2.5;
      addS.add(x, 0.09, z, pulse, pulse, 0, F.ring, 5, 0.5, 0.15, 0.85, 6); addS.add(x, 0.09, z, R * 2.5, R * 2.5, 0, F.ring, 4, 1.8, 0.2, 0.6, 6);
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4; addS.line(x + Math.cos(a) * R * 0.7, 0.1, z + Math.sin(a) * R * 0.7, x + Math.cos(a) * R * 1.15, 0.1, z + Math.sin(a) * R * 1.15, 0.14, 5, 0.5, 0.15, 0.9, 5); }
      decalS.add(x, 0.04, z, 1 + k * R, 1 + k * R, 0, F.glow, 0, 0, 0, k * 0.8, 6);
      _v.set(x - mx, -h - 0.01, z - mz).normalize();
      _qq.setFromUnitVectors(_pos.set(1, 0, 0), _v);
      _base.compose(_pos.set(mx, h + 0.4, mz), _qq, _scl.set(1.5, 1.5, 1.5));
      put('warhead', _base, WHITE);
      for (let i = 1; i < 10; i++) addS.add(mx - _v.x * i * 0.55, h + 0.4 - _v.y * i * 0.55, mz - _v.z * i * 0.55, 1.5 - i * 0.11, 1.5 - i * 0.11, 0, F.glow, 6, i < 3 ? 4 : 1.8, i < 3 ? 1.6 : 0.2, 0.9 - i * 0.08, 4);
      light(mx, h + 0.4, mz, 0xff7020, 30, 0.05, 9);
    }

    // ------------------------------------------------ fog of war
    function updateFog(game, pid) {
      const p = game.players[pid];
      if (!p || !p.visible || !p.explored) return;
      const key = pid + ':' + Math.floor((game.tick || 0) / 4);
      if (key === fogKey) return;
      fogKey = key;
      const W = map.width, H = map.height, d = fogTex.image.data;
      for (let i = 0; i < W * H; i++) fogBuf[i] = p.visible[i] ? 255 : p.explored[i] ? 125 : 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let sum = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) sum += fogBuf[clamp(y + oy, 0, H - 1) * W + clamp(x + ox, 0, W - 1)] * (ox && oy ? 1 : ox || oy ? 2 : 4);
        d[(y * W + x) * 4] = sum / 16;
      }
      fogTex.needsUpdate = true;
    }

    // ------------------------------------------------ 2D overlay
    const S2 = (x, h, z) => ({ x: (x - camera.x) * scale() + vw / 2 + shx, y: ((z - camera.y) * SINP - h * COSP) * scale() + vh / 2 + shy });
    const line = (x0, y0, x1, y1, w, c) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); };
    const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    function groundEllipse(x, z, rad) { const p = S2(x, 0, z), k = scale(); ctx.beginPath(); ctx.ellipse(p.x, p.y, Math.max(0.1, rad * k), Math.max(0.1, rad * k * SINP), 0, 0, TAU); }
    function groundRect(x0, z0, w, d) { const p = S2(x0, 0, z0), k = scale(); return [p.x, p.y, w * k, d * k * SINP]; }
    function healthBar(x, y, w, ratio, trail) {
      const n = clamp(Math.round(w / 6), 5, 24), pw = w / n;
      rect(x - w / 2 - 1.5, y - 1.5, w + 2, 7, 'rgba(6,5,5,0.88)');
      const col = ratio > 0.55 ? '#6fe23a' : ratio > 0.28 ? '#ffb520' : '#ff3a22';
      const lit = Math.max(1, Math.ceil(ratio * n));
      const was = trail > ratio ? Math.ceil(trail * n) : lit;
      for (let i = 0; i < n; i++) rect(x - w / 2 + i * pw, y, pw - 1, 4, i < lit ? col : i < was ? '#ffe9c2' : '#2e2a26');
    }
    function corners(x, y, w, h, c) {
      const k = Math.min(w, h) * 0.22;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const cx = x + sx * w / 2, cy = y + sy * h / 2; ctx.moveTo(cx - sx * k, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy - sy * k); }
      ctx.lineCap = 'butt'; ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = c; ctx.stroke(); ctx.lineCap = 'round';
    }
    const relColor = (game, pid, e) => (e.owner === pid ? '#9dff6a' : isAlly(game, pid, e.owner) ? '#6fd8ff' : e.owner < 0 ? '#ffcf3a' : '#ff4a32');

    function drawOverlay(game, view, shown, anchors, now, t) {
      const d2 = canvas.width / vw;
      ctx.setTransform(d2, 0, 0, d2, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      ctx.lineCap = 'round';
      const pid = view.playerId, me = pid != null ? game.players[pid] : null;
      const selected = view.selected || new Set();
      const k = scale(), z = camera.zoom;
      for (const e of shown) {
        const a = anchors.get(e.id); if (!a) continue;
        const d = e.def || MC.DEFS[e.type];
        const sel = selected.has(e.id), hov = view.hoverId === e.id;
        const isB = d.kind === 'building';
        const mine = e.owner === pid;
        const color_ = relColor(game, pid, e);
        if (sel || hov) {
          ctx.globalAlpha = sel ? 1 : 0.55;
          if (isB) {
            const fp = footprint(e, d), q = groundRect(fp[0] - 0.05, fp[1] - 0.05, d.size[0] + 0.1, d.size[1] + 0.1);
            corners(q[0] + q[2] / 2, q[1] + q[3] / 2, q[2], q[3], color_);
            if (sel && mine && e.rallyX != null && e.rallyY != null && (e.rallyX || e.rallyY)) {
              const p0 = S2(a[0], 0, a[2]), p1 = S2(e.rallyX, 0, e.rallyY);
              ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 22; line(p0.x, p0.y, p1.x, p1.y, 1.6, color_); ctx.setLineDash([]);
              groundEllipse(e.rallyX, e.rallyY, 0.24); ctx.lineWidth = 1.8; ctx.strokeStyle = color_; ctx.stroke();
              const wv = Math.sin(t * 5) * 2;
              line(p1.x, p1.y, p1.x, p1.y - 28 * z, 2.2, '#161310');
              ctx.beginPath(); ctx.moveTo(p1.x, p1.y - 28 * z); ctx.lineTo(p1.x + 15 * z, p1.y - 26 * z + wv); ctx.lineTo(p1.x + 13 * z, p1.y - 18 * z - wv); ctx.lineTo(p1.x, p1.y - 19 * z); ctx.closePath(); ctx.fillStyle = colorOf(game, pid); ctx.fill();
            }
          } else {
            const rad = (d.radius || 0.3) * 1.25 + 0.08;
            groundEllipse(a[0], a[2], rad);
            ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke();
            ctx.lineWidth = 1.7; ctx.strokeStyle = color_; ctx.setLineDash([rad * k * 0.5, rad * k * 0.3]); ctx.lineDashOffset = -t * 16; ctx.stroke(); ctx.setLineDash([]);
          }
          ctx.globalAlpha = 1;
        }
        const ratio = e.maxHp ? clamp(e.hp / e.maxHp, 0, 1) : 1;
        const rec = recs.get(e.id);
        if (rec) rec.hpShown = rec.hpShown == null || rec.hpShown < ratio ? ratio : Math.max(ratio, rec.hpShown - gdt * (0.12 + (rec.hpShown - ratio) * 2.5));
        const p = S2(a[0], a[1] + a[3], a[2]);
        const top = p.y - (isB ? 4 : 9);
        const w = isB ? d.size[0] * k * 0.8 : Math.max(20, (d.radius || 0.3) * k * 2);
        if (sel || hov || e.champion || (ratio < 0.35 && mine)) healthBar(p.x, top, w, ratio, rec && rec.hpShown);
        if (e.champion) {
          const lv = clamp(e.level || 1, 1, 5), by = top - 11;
          rect(p.x - 25, by - 6, 50, 11, 'rgba(10,8,6,0.82)');
          ctx.strokeStyle = '#c9a24a'; ctx.lineWidth = 1; ctx.strokeRect(p.x - 25, by - 6, 50, 11);
          for (let i = 0; i < 5; i++) { const cx = p.x - 18 + i * 9; ctx.beginPath(); ctx.moveTo(cx, by - 4); ctx.lineTo(cx + 3.5, by - 0.5); ctx.lineTo(cx, by + 3); ctx.lineTo(cx - 3.5, by - 0.5); ctx.closePath(); ctx.fillStyle = i < lv ? '#f2c14e' : '#3a332a'; ctx.fill(); }
          if (e.xp > 0 && lv < 5) rect(p.x - 25, by + 5, 50 * clamp(e.xp, 0, 1), 2, '#7fd4ff');
        }
        if (e.vet > 0) for (let i = 0; i < Math.min(2, e.vet); i++) {
          const vx = p.x + w / 2 + 8, vy = top + 6 - i * 5;
          for (const [lw, c] of [[3.6, '#0c0a08'], [1.8, '#ffc53a']]) { line(vx - 4, vy + 2, vx, vy - 1.5, lw, c); line(vx, vy - 1.5, vx + 4, vy + 2, lw, c); }
        }
        if (sel && d.harvester && mine) { rect(p.x - w / 2, top + 8, w, 3, 'rgba(8,7,6,0.85)'); if (e.cargo > 0) rect(p.x - w / 2, top + 8, w * clamp(e.cargo, 0, 1), 3, '#f0b020'); }
        if (sel && mine && d.transport) for (let i = 0; i < Math.min(d.transport, 12); i++) rect(p.x - w / 2 + i * 5, top + 9, 4, 4, e.passengers && i < e.passengers.length ? '#e8f0d8' : 'rgba(8,7,6,0.75)');
        if (sel && mine && d.needsPad && d.ammo) for (let i = 0; i < d.ammo; i++) rect(p.x - w / 2 + i * 6, top + 9, 4, 5, i < (e.ammo || 0) ? '#ffc53a' : 'rgba(8,7,6,0.75)');
        if (d.garrison && e.passengers && e.passengers.length) { const c = S2(a[0], 0, a[2] + d.size[1] / 2); const ent = game.entities.get(e.passengers[0]); for (let i = 0; i < Math.min(e.passengers.length, 8); i++) rect(c.x - w * 0.35 + i * 8, c.y - 8, 5, 5, colorOf(game, ent ? ent.owner : e.owner)); }
        if (isB && mine && me) {
          const c = S2(a[0], 0.5, a[2]);
          const prim = me.primary && d.produces && me.primary[d.produces] === e.id;
          if (prim && sel) { const b = S2(a[0], 0, a[2] + d.size[1] / 2); rect(b.x - 27, b.y - 8, 54, 13, 'rgba(8,7,6,0.88)'); ctx.font = '900 9px Impact, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffc53a'; ctx.fillText('PRIMARY', b.x, b.y + 2); }
          if (e.repairing) {
            ctx.save(); ctx.translate(c.x, c.y); const s = 1 + Math.sin(t * 7) * 0.1; ctx.scale(s, s);
            rect(-10, -10, 20, 20, 'rgba(8,7,6,0.85)'); ctx.rotate(Math.sin(t * 6) * 0.5); line(-4, 4, 3, -3, 3, '#9dff6a'); ctx.beginPath(); ctx.arc(3.5, -3.5, 3.5, 0.3, 5); ctx.lineWidth = 2.2; ctx.strokeStyle = '#9dff6a'; ctx.stroke(); ctx.restore();
          }
          if (me.lowPower && (d.needsPower || d.super || d.radar) && (t * 2 | 0) & 1) { rect(c.x + 2, c.y - 17, 20, 22, 'rgba(8,7,6,0.85)'); ctx.beginPath(); ctx.moveTo(c.x + 14, c.y - 14); ctx.lineTo(c.x + 7, c.y - 5); ctx.lineTo(c.x + 12, c.y - 5); ctx.lineTo(c.x + 10, c.y + 2); ctx.lineTo(c.x + 17, c.y - 8); ctx.lineTo(c.x + 12, c.y - 8); ctx.closePath(); ctx.fillStyle = '#ffc520'; ctx.fill(); }
        }
      }
      // floating text
      for (const f of game.effects || []) {
        if (f.kind !== 'text') continue;
        if (me && me.visible && f.y >= 0 && f.x >= 0 && !me.visible[(f.y | 0) * map.width + (f.x | 0)] && (f.dur || 0) < 3) continue;
        const p = clamp((f.t || 0) / (f.dur || 1), 0, 1), s = S2(f.x, 0.6 + p * 0.7, f.y);
        ctx.globalAlpha = clamp((1 - p) * 2.5, 0, 1); ctx.font = '900 14px Impact, "Arial Narrow", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
        ctx.lineWidth = 3.5; ctx.strokeStyle = '#0c0a09'; ctx.strokeText(String(f.text || ''), s.x, s.y); ctx.fillStyle = f.color || '#ffcf3a'; ctx.fillText(String(f.text || ''), s.x, s.y);
        ctx.globalAlpha = 1;
      }
      // placement grid and weapon range
      const pl = view.placing;
      if (pl && MC.DEFS[pl.type]) {
        const d = MC.DEFS[pl.type];
        for (let y = 0; y < d.size[1]; y++) for (let x = 0; x < d.size[0]; x++) {
          const q = groundRect(pl.tx + x, pl.ty + y, 1, 1);
          rect(q[0] + 1.5, q[1] + 1.5, q[2] - 3, q[3] - 3, pl.ok ? 'rgba(120,255,80,0.22)' : 'rgba(255,50,30,0.34)');
          ctx.lineWidth = 1.6; ctx.strokeStyle = pl.ok ? '#b6ff8a' : '#ff7a62'; ctx.strokeRect(q[0] + 1.5, q[1] + 1.5, q[2] - 3, q[3] - 3);
        }
        if (d.weapon && MC.WEAPONS[d.weapon]) { groundEllipse(pl.tx + d.size[0] / 2, pl.ty + d.size[1] / 2, MC.WEAPONS[d.weapon].range); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,138,90,0.6)'; ctx.stroke(); }
      }
      // super targeting reticle
      const tg = view.targeting;
      if (tg && tg.x != null) {
        const sd = MC.SUPERS && MC.SUPERS[tg.super];
        const R = tg.radius || (sd && sd.radius) || 2;
        const col = { blink: '#c08aff', storm: '#8fb0ff', shield: '#ffb02a', comet: '#ff4a32', paradrop: '#b8d86a' }[tg.super] || '#ffffff';
        ctx.globalAlpha = 0.14 + Math.sin(now * 6) * 0.05; groundEllipse(tg.x, tg.y, R); ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha = 1;
        groundEllipse(tg.x, tg.y, R); ctx.lineWidth = 2.4; ctx.strokeStyle = col; ctx.setLineDash([16, 8]); ctx.lineDashOffset = -now * 30; ctx.stroke(); ctx.setLineDash([]);
        for (let i = 0; i < 4; i++) {
          const a = i * TAU / 4 + now * 0.8, p0 = S2(tg.x + Math.cos(a) * R * 0.75, 0, tg.y + Math.sin(a) * R * 0.75), p1 = S2(tg.x + Math.cos(a) * R * 1.18, 0, tg.y + Math.sin(a) * R * 1.18), p2 = S2(tg.x + Math.cos(a) * 0.2, 0, tg.y + Math.sin(a) * 0.2), p3 = S2(tg.x + Math.cos(a) * 0.5, 0, tg.y + Math.sin(a) * 0.5);
          line(p0.x, p0.y, p1.x, p1.y, 3, col); line(p2.x, p2.y, p3.x, p3.y, 2, col);
        }
      }
      // command markers
      for (const m of view.markers || []) {
        let age = m.t || 0;
        if (age > 3 && view.time != null) age = view.time - m.t;
        if (age < 0 || age > 1.2) continue;
        const p = clamp(age / 0.8, 0, 1), s = S2(m.x, 0, m.y);
        const col = /attackmove/i.test(m.kind) ? '#ffa020' : /attack|force|enemy/.test(m.kind) ? '#ff3a22' : /rally/.test(m.kind) ? '#ffd23a' : '#9dff6a';
        ctx.globalAlpha = 1 - p * p;
        ctx.beginPath(); ctx.ellipse(s.x, s.y, 22 * (1 - p * 0.6), 18 * (1 - p * 0.6), 0, 0, TAU); ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke();
        for (let i = 0; i < 4; i++) {
          const a = i * TAU / 4 + Math.PI / 4, d = 8 + (1 - p) * 16, cx = Math.cos(a), cy = Math.sin(a) * SINP;
          ctx.beginPath(); ctx.moveTo(s.x + cx * d * 0.45, s.y + cy * d * 0.45); ctx.lineTo(s.x + cx * d - cy * 6, s.y + cy * d + cx * 5); ctx.lineTo(s.x + cx * d * 0.82, s.y + cy * d * 0.82); ctx.lineTo(s.x + cx * d + cy * 6, s.y + cy * d - cx * 5); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      const dr = view.dragRect;
      if (dr) {
        const x = Math.min(dr.x0, dr.x1), y = Math.min(dr.y0, dr.y1), w = Math.abs(dr.x1 - dr.x0), h = Math.abs(dr.y1 - dr.y0);
        rect(x, y, w, h, 'rgba(150,255,100,0.08)');
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.strokeRect(x, y, w, h); ctx.lineWidth = 1.3; ctx.strokeStyle = '#9dff6a'; ctx.strokeRect(x, y, w, h);
      }
    }

    // ------------------------------------------------ quality auto-scaling
    // The title screen battle runs at a fixed, lower quality; matches go back to automatic scaling.
    let menuQ = null;
    r.menuMode = (q) => {
      menuQ = q;
      quality = q == null ? 2 : q; perfT = perfN = goodT = 0;
      if (q == null) { camera.x = camera.y = 0; camera.zoom = 1; shakeAmt = 0; }
      applyQuality();
    };
    function autoScale(rdt) {
      if (menuQ != null || rdt <= 0 || rdt > 0.2 || document.hidden) return;
      perfT += rdt; perfN++;
      if (perfT < 2) return;
      const avg = perfT / perfN;
      perfT = 0; perfN = 0;
      if (avg > 1 / 45 && quality > 0) { quality--; goodT = 0; applyQuality(); }
      else if (avg < 1 / 57 && quality < 2) { if (++goodT >= 15) { goodT = 0; quality++; applyQuality(); } }
      else goodT = 0;
    }

    // ------------------------------------------------ main draw
    r.maxOre = 1; r.maxGem = 1;
    r.draw = (game, view) => {
      if (!game || !game.map) return;
      view = view || {};
      const now = performance.now() / 1000;
      const rdt = lastNow ? Math.min(0.25, now - lastNow) : 0.016; lastNow = now;
      if (game.map !== map) {
        setMap(game.map);
        r.maxOre = 1; r.maxGem = 1;
        if (map.ore) for (let i = 0; i < map.ore.length; i++) { if (map.gems && map.gems[i]) r.maxGem = Math.max(r.maxGem, map.ore[i]); else r.maxOre = Math.max(r.maxOre, map.ore[i]); }
        const s = map.starts && map.starts[view.playerId || 0];
        if (s && !camera.x && !camera.y) { camera.x = s.x; camera.y = s.y; }
      }
      if (game !== curGame) { curGame = game; resetBattle(); fogKey = ''; lastGameT = game.time || 0; vt = lastGameT; }
      if (canvas.clientWidth && (Math.abs(canvas.clientWidth - vw) > 1 || Math.abs(canvas.clientHeight - vh) > 1)) r.resize();
      autoScale(rdt);
      clampCam();
      frameNo++;
      // visual clock: smooth between 30 Hz sim ticks, frozen while the game is paused
      const t = game.time || 0;
      if (t !== lastGameT) { const step = t - lastGameT; if (step > 0 && step < 0.5) gameRate = lerp(gameRate, clamp(step / Math.max(0.001, now - lastAdvance), 0.25, 3), 0.05); lastGameT = t; lastAdvance = now; }
      gdt = now - lastAdvance < 0.15 ? Math.min(0.1, rdt * gameRate) : 0;
      vt += gdt;
      if (frameNo % 90 === 0 && terrainSum() !== staticSum) buildStatics();

      const k = scale(), hw = vw / 2 / k, hh = vh / 2 / (k * SINP);
      view_.x0 = camera.x - hw - 2; view_.x1 = camera.x + hw + 2; view_.z0 = camera.y - hh - 2; view_.z1 = camera.y + hh + 4;
      if (shakeAmt > 0.2) { shx = (Math.sin(now * 53) + Math.sin(now * 31 + 1.7)) * shakeAmt * 0.27; shy = (Math.sin(now * 47 + 4.1) + Math.sin(now * 29)) * shakeAmt * 0.27; shakeAmt *= Math.pow(0.02, rdt); } else shakeAmt = shx = shy = 0;

      const pid = view.playerId;
      const me = pid != null ? game.players[pid] : null;
      const W = map.width, H = map.height;
      const vis = (x, y) => {
        if (!me || !me.visible) return true;
        const ix = x | 0, iy = y | 0;
        return ix < 0 || iy < 0 || ix >= W || iy >= H || !!me.visible[iy * W + ix];
      };

      for (const list of batches.values()) for (const p of list.parts) p.b.n = 0;
      contactS.n = 0; decalS.n = 0; alphaS.n = 0; addS.n = 0;
      if (me) updateFog(game, pid);

      trackEntities(game, pid);
      ingest(game, vis);
      if (gdt > 0) updateBattle(gdt);

      // entities
      const shown = [], anchors = new Map();
      walls.clear();
      for (const e of game.entities.values()) {
        const d = e.def || MC.DEFS[e.type];
        if (!d || e.dead) continue;
        if (d.role === 'wall') { const fp = footprint(e, d); walls.set(fp[0] + ',' + fp[1], e); }
      }
      for (const e of game.entities.values()) {
        const d = e.def || MC.DEFS[e.type];
        if (!d || e.dead || e.hidden) continue;
        if (e.x < view_.x0 - 2 || e.x > view_.x1 + 2 || e.y < view_.z0 - 2 || e.y > view_.z1 + 2) continue;
        if (!canSee(game, pid, e)) continue;
        if (d.kind === 'building') drawBuildingEnt(game, view, e, vt, anchors);
        else drawUnit(game, view, e, vt, anchors);
        shown.push(e);
      }
      crowd = crowdNow; crowdNow = 0;
      for (const b of bodies) drawBody(b);
      drawStatics();
      drawOre();
      for (const c of game.crates || []) {
        putAt('crate', c.x, 0, c.y, 0.3, 1, WHITE);
        if (((vt * 2.5) | 0) & 1) addS.add(c.x + 0.17, 0.42, c.y + 0.14, 0.4, 0.4, 0, F.glow, 6, 3, 0.4, 0.9, 0);
      }
      for (const p of game.projectiles || []) if (onScreen(p.x, p.y, 6) && vis(p.x, p.y)) drawProjectile(p, vt);

      let dome = 0;
      for (const f of game.effects || []) {
        const sky = f.kind === 'storm' || isWarning(f);
        if (!sky) {
          const x2 = f.x2 != null ? f.x2 : f.x, y2 = f.y2 != null ? f.y2 : f.y;
          if (!onScreen(f.x, f.y, 8) && !onScreen(x2, y2, 8)) continue;
          if (!vis(f.x, f.y) && !vis(x2, y2)) continue;
        }
        if (f.kind === 'shield' && dome < domes.length) {
          const m = domes[dome++], q = 1 - clamp((f.t || 0) / (f.dur || 1.5), 0, 1), R = Math.max(0.8, f.size || 1.5) * Math.min(1, 0.4 + (f.t || 0) * 3);
          m.visible = true; m.position.set(f.x, 0, f.y); m.scale.set(R, R, R); m.material.uniforms.uA.value = Math.min(1, q * 2.5) * 0.8;
        }
        drawEffect(f);
      }
      for (let i = dome; i < domes.length; i++) domes[i].visible = false;
      pushParticles();

      // placement ghost
      const pl = view.placing;
      if (pl && MC.DEFS[pl.type]) {
        const d = MC.DEFS[pl.type], team = color(colorOf(game, pid));
        const cx = pl.tx + d.size[0] / 2, cz = pl.ty + d.size[1] / 2;
        const o = { alpha: 0.6, glow: pl.ok ? 3 : 4, turret: -1.2 };
        const n = nationOf(game, pid);
        if (d.role === 'wall') putAt(vid('wallpost:' + (d.faction === 'ember' ? 'e' : 'm'), n), cx, 0, cz, 0, 1, team, o);
        else putAt(vid(pl.type, n), cx, 0, cz, 0, 1, team, o);
      }

      for (const list of batches.values()) for (const p of list.parts) p.b.flush();
      contactS.flush(); decalS.flush(); alphaS.flush(); addS.flush();

      // camera and sun follow the view; shadow box snapped to texels to stop shimmer
      U.uTime.value = vt;
      cam.left = -vw / 2 / k; cam.right = vw / 2 / k; cam.top = vh / 2 / k; cam.bottom = -vh / 2 / k;
      cam.updateProjectionMatrix();
      const camX = camera.x - shx / k, camZ = camera.y - shy / (k * SINP);
      cam.position.set(camX, SINP * 80, camZ + COSP * 80); cam.lookAt(camX, 0, camZ);
      const ext = Math.ceil(Math.max(hw, hh) * 1.15 + 3), texel = ext * 2 / sun.shadow.mapSize.x;
      const sx = Math.round(camera.x / texel / 4) * texel * 4, sz = Math.round(camera.y / texel / 4) * texel * 4;
      sun.target.position.set(sx, 0, sz); sun.position.copy(SUN).multiplyScalar(60).add(sun.target.position);
      const sc = sun.shadow.camera;
      if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 20; sc.far = 110; sc.updateProjectionMatrix(); }
      sun.target.updateMatrixWorld();

      gl.setRenderTarget(post.target);
      gl.clear();
      gl.render(scene, cam);
      post.render(vt, Math.min(0.85, flashAmt * flashAmt), quality > 0 ? 4 : 2);

      drawOverlay(game, view, shown, anchors, now, vt);
    };

    // ------------------------------------------------ minimap
    const miniFit = (c2) => {
      const k = Math.min(c2.width / map.width, c2.height / map.height);
      return { k, ox: (c2.width - map.width * k) / 2, oy: (c2.height - map.height * k) / 2 };
    };
    let miniFog = null;
    r.drawMinimap = (c2, game, view) => {
      if (!c2 || !game || !game.map || game.map !== map) return;
      const g = c2.getContext('2d'), W = map.width, H = map.height, K = TER();
      view = view || {};
      const pid = view.playerId, me = pid != null ? game.players[pid] : null;
      const now = performance.now() / 1000;
      if (!mini || now - miniT > 1) {
        if (!mini) { mini = mkCanvas(W, H); miniFog = mkCanvas(W, H); }
        miniT = now;
        const mg = mini.getContext('2d'), img = mg.createImageData(W, H), d = img.data;
        const pal = [];
        pal[K.GRASS] = rgb(theme.grass); pal[K.SAND] = rgb(theme.sand); pal[K.WATER] = rgb(theme.water); pal[K.ROCK] = rgb(theme.rock).map((v) => v * 0.6);
        pal[K.ROAD] = rgb(theme.road); pal[K.BRIDGE] = [119, 114, 106]; pal[K.TREE] = [34, 52, 31];
        for (let i = 0; i < W * H; i++) {
          let c = pal[map.terrain[i]] || pal[K.GRASS];
          if (map.ore && map.ore[i] > 0) c = map.gems && map.gems[i] ? [216, 60, 192] : [217, 152, 28];
          d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
        }
        mg.putImageData(img, 0, 0);
      }
      const f = miniFit(c2);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#0b0a09'; g.fillRect(0, 0, c2.width, c2.height);
      g.imageSmoothingEnabled = true;
      g.setTransform(f.k, 0, 0, f.k, f.ox, f.oy);
      g.drawImage(mini, 0, 0);
      if (me && me.visible && me.explored) {
        const mg = miniFog.getContext('2d'), img = mg.createImageData(W, H), d = img.data;
        for (let i = 0; i < W * H; i++) d[i * 4 + 3] = me.visible[i] ? 0 : me.explored[i] ? 120 : 255;
        mg.putImageData(img, 0, 0);
        g.drawImage(miniFog, 0, 0);
      }
      for (const e of game.entities.values()) {
        const d = e.def || MC.DEFS[e.type];
        if (!d || e.dead || e.hidden || !canSee(game, pid, e)) continue;
        const col = e.owner < 0 ? '#d8d0b8' : colorOf(game, e.owner);
        if (d.kind === 'building') {
          const fp = footprint(e, d);
          g.fillStyle = '#050403'; g.fillRect(fp[0] - 0.4, fp[1] - 0.4, d.size[0] + 0.8, d.size[1] + 0.8);
          g.fillStyle = col; g.fillRect(fp[0], fp[1], d.size[0], d.size[1]);
        } else { const u = Math.max(1.6, 2.6 / f.k); g.fillStyle = col; g.fillRect(e.x - u / 2, e.y - u / 2, u, u); }
      }
      const a = r.screenToWorld(0, 0), b = r.screenToWorld(vw, vh);
      g.lineWidth = 1.5 / f.k; g.strokeStyle = '#e8f0d8';
      g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      g.setTransform(1, 0, 0, 1, 0, 0);
    };
    r.minimapToWorld = (c2, px, py, game) => {
      const m = (game && game.map) || map;
      if (!m) return { x: 0, y: 0 };
      const k = Math.min(c2.width / m.width, c2.height / m.height), ox = (c2.width - m.width * k) / 2, oy = (c2.height - m.height * k) / 2;
      const sx = px * (c2.clientWidth ? c2.width / c2.clientWidth : 1), sy = py * (c2.clientHeight ? c2.height / c2.clientHeight : 1);
      return { x: clamp((sx - ox) / k, 0, m.width), y: clamp((sy - oy) / k, 0, m.height) };
    };

    r.resize();
    r.gl = gl;
    return r;
  }

  MC.Renderer2D = R2D;
  MC.Renderer = {
    create(canvas) {
      let glCanvas = null;
      try {
        glCanvas = document.createElement('canvas');
        glCanvas.id = 'game3d';
        glCanvas.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none';
        canvas.parentNode.insertBefore(glCanvas, canvas);
        const r = create3d(canvas, glCanvas);
        MC.Art = art3d;
        return r;
      } catch (e) {
        console.warn('3D renderer unavailable, using 2D', e);
        if (glCanvas && glCanvas.parentNode) glCanvas.parentNode.removeChild(glCanvas);
        return R2D.create(canvas);
      }
    },
  };
  MC.render3dModel = model;
})();
