// IRON VERDICT — renderer and art. Gritty modern war, 3/4 view, Canvas 2D only.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  'use strict';

  const T = 40;            // base pixels per tile at zoom 1
  const CH = 16;           // tiles per terrain chunk
  const TAU = Math.PI * 2;
  const SQ = 0.82;         // vertical squash of rotated parts (3/4 view)
  const INK = '#0d0b0a';
  const NEUTRAL = '#a89f8c';
  const TER = () => MC.TERRAIN || { GRASS: 0, SAND: 1, WATER: 2, ROCK: 3, ROAD: 4, BRIDGE: 5, TREE: 6 };

  // ---------------------------------------------------------------- helpers
  const shadeCache = new Map();
  function shade(hex, a) {
    const key = hex + a;
    let v = shadeCache.get(key);
    if (v) return v;
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16) || 0;
    const to = a >= 0 ? [255, 242, 218] : [14, 12, 14];
    const k = Math.min(1, Math.abs(a));
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x, i) => Math.round(x + (to[i] - x) * k));
    v = '#' + c.map((x) => (x < 16 ? '0' : '') + x.toString(16)).join('');
    shadeCache.set(key, v);
    return v;
  }
  function hash(x, y, s) {
    let h = (x * 374761393 + y * 668265263 + (s || 0) * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  function mkCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  function rr(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function frr(g, x, y, w, h, r, c) { rr(g, x, y, w, h, r); g.fillStyle = c; g.fill(); }
  function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
  function ell(g, x, y, rx, ry, c, rot) {
    g.beginPath(); g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot || 0, 0, TAU);
    g.fillStyle = c; g.fill();
  }
  function poly(g, pts, c) {
    g.beginPath(); g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath(); g.fillStyle = c; g.fill();
  }
  function line(g, x0, y0, x1, y1, w, c) {
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
    g.lineWidth = w; g.strokeStyle = c; g.lineCap = 'round'; g.stroke();
  }
  // hard-lit metal sphere
  function ball(g, x, y, rx, c, ry) {
    ry = ry || rx;
    const gr = g.createRadialGradient(x - rx * 0.4, y - ry * 0.5, rx * 0.05, x, y, Math.max(rx, ry) * 1.1);
    gr.addColorStop(0, shade(c, 0.45)); gr.addColorStop(0.35, c); gr.addColorStop(1, shade(c, -0.55));
    ell(g, x, y, rx, ry, gr);
  }
  // hard-edged block: footprint w x d centred on (x,y), extruded h upward
  function box(g, x, y, w, d, h, c, r) {
    r = r == null ? 2 : r;
    const top = y - d / 2 - h;
    frr(g, x - w / 2, top, w, d + h, r, shade(c, -0.48));
    rect(g, x - w / 2 + 1, y + d / 2 - h, w * 0.5, h - 1, shade(c, -0.34));
    const gt = g.createLinearGradient(x - w / 2, top, x + w / 2, top + d);
    gt.addColorStop(0, shade(c, 0.24)); gt.addColorStop(0.5, c); gt.addColorStop(1, shade(c, -0.18));
    frr(g, x - w / 2, top, w, d, r, gt);
    line(g, x - w / 2 + 1, top + 0.7, x + w / 2 - 1, top + 0.7, 1, 'rgba(255,240,215,0.45)');
    line(g, x - w / 2 + 0.7, top + 1, x - w / 2 + 0.7, top + d - 1, 1, 'rgba(255,240,215,0.25)');
    line(g, x - w / 2 + 1, top + d, x + w / 2 - 1, top + d, 1, 'rgba(0,0,0,0.45)');
  }
  function cyl(g, x, y, rx, h, c, ry) {
    ry = ry == null ? rx * 0.5 : ry;
    const gr = g.createLinearGradient(x - rx, 0, x + rx, 0);
    gr.addColorStop(0, shade(c, -0.15)); gr.addColorStop(0.28, shade(c, 0.22)); gr.addColorStop(1, shade(c, -0.58));
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI); g.lineTo(x - rx, y - h);
    g.ellipse(x, y - h, rx, ry, 0, Math.PI, TAU); g.closePath(); g.fillStyle = gr; g.fill();
    ell(g, x, y - h, rx, ry, shade(c, 0.1));
    g.beginPath(); g.ellipse(x, y - h, rx - 0.5, ry - 0.5, 0, Math.PI * 0.7, Math.PI * 1.8);
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,240,215,0.45)'; g.stroke();
  }
  function dome(g, x, y, rx, h, c) {
    const gr = g.createRadialGradient(x - rx * 0.4, y - h * 0.7, 1, x, y - h * 0.3, Math.max(rx, h) * 1.2);
    gr.addColorStop(0, shade(c, 0.45)); gr.addColorStop(0.4, c); gr.addColorStop(1, shade(c, -0.55));
    g.beginPath(); g.ellipse(x, y, rx, h, 0, Math.PI, TAU); g.ellipse(x, y, rx, rx * 0.35, 0, 0, Math.PI);
    g.fillStyle = gr; g.fill();
  }
  function zigzag(g, x0, y0, x1, y1, seed, amp) {
    const n = Math.max(3, Math.min(14, Math.round(Math.hypot(x1 - x0, y1 - y0) / 12)));
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    g.beginPath(); g.moveTo(x0, y0);
    for (let i = 1; i < n; i++) {
      const o = (hash(i, seed) - 0.5) * 2 * amp;
      g.lineTo(x0 + dx * i / n - dy / L * o, y0 + dy * i / n + dx / L * o);
    }
    g.lineTo(x1, y1);
  }
  function softShadow(g, x, y, rx, ry, a) {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, 'rgba(8,6,6,' + a + ')'); gr.addColorStop(0.65, 'rgba(8,6,6,' + a * 0.75 + ')'); gr.addColorStop(1, 'rgba(8,6,6,0)');
    g.save(); g.translate(x, y); g.scale(rx, ry); ell(g, 0, 0, 1, 1, gr); g.restore();
  }
  const glowCache = new Map();
  function glow(color) {
    let c = glowCache.get(color);
    if (c) return c;
    c = mkCanvas(64, 64);
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, shade(color, 0.75)); gr.addColorStop(0.3, color); gr.addColorStop(1, color + '00');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    glowCache.set(color, c);
    return c;
  }
  function addGlow(g, x, y, r, color, a) {
    const op = g.globalCompositeOperation, al = g.globalAlpha;
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = al * clamp(a == null ? 1 : a, 0, 1);
    g.drawImage(glow(color), x - r, y - r, r * 2, r * 2);
    g.globalCompositeOperation = op; g.globalAlpha = al;
  }
  const puffCache = new Map();
  function puffImg(color) {
    let c = puffCache.get(color);
    if (c) return c;
    c = mkCanvas(64, 64);
    const g = c.getContext('2d');
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, d = i ? 13 : 0, x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d, rad = i ? 17 : 24;
      const gr = g.createRadialGradient(x - 4, y - 5, 0, x, y, rad);
      gr.addColorStop(0, color + 'cc'); gr.addColorStop(0.6, color + '88'); gr.addColorStop(1, color + '00');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }
    puffCache.set(color, c);
    return c;
  }
  // rising smoke column without particles (building idle animation)
  function puffs(g, x, y, t, col, n, rise, size) {
    const al = g.globalAlpha, img = puffImg(col);
    for (let i = 0; i < n; i++) {
      const p = (t * 0.4 + i / n) % 1, s = size * (0.7 + p * 2);
      g.globalAlpha = al * (1 - p) * Math.min(1, p * 5);
      g.drawImage(img, x + p * p * rise * 0.7 - s, y - p * rise - s, s * 2, s * 2);
    }
    g.globalAlpha = al;
  }

  // ---------------------------------------------------------------- directional parts (vehicles)
  const P = (f, lx, ly) => [Math.cos(f) * lx - Math.sin(f) * ly, (Math.sin(f) * lx + Math.cos(f) * ly) * SQ];
  // extruded hard-edged shape in rotated local space
  function slab(g, f, lx, ly, len, wid, z, h, c, r) {
    r = r == null ? Math.min(len, wid) * 0.14 : r;
    g.save(); g.translate(0, -z); g.scale(1, SQ);
    const side = shade(c, -0.38);
    for (let i = 0; i < h; i += 1) {
      g.save(); g.translate(0, -i / SQ); g.rotate(f);
      frr(g, lx - len / 2, ly - wid / 2, len, wid, r, i < 1.5 ? shade(c, -0.62) : side);
      g.restore();
    }
    g.translate(0, -h / SQ); g.rotate(f);
    const ux = -0.55 * Math.cos(f) - 0.83 * Math.sin(f), uy = 0.55 * Math.sin(f) - 0.83 * Math.cos(f);
    const m = Math.max(len, wid) / 2;
    const gr = g.createLinearGradient(lx + ux * m, ly + uy * m, lx - ux * m, ly - uy * m);
    gr.addColorStop(0, shade(c, 0.26)); gr.addColorStop(0.5, c); gr.addColorStop(1, shade(c, -0.26));
    frr(g, lx - len / 2, ly - wid / 2, len, wid, r, gr);
    rr(g, lx - len / 2 + 0.6, ly - wid / 2 + 0.6, len - 1.2, wid - 1.2, r);
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,238,210,0.3)'; g.stroke();
    g.restore();
  }
  // arbitrary plate: pts = [lx,ly,...] in rotated local space, extruded h from height z
  function plate(g, f, pts, z, h, c) {
    const q = [];
    for (let i = 0; i < pts.length; i += 2) { const p = P(f, pts[i], pts[i + 1]); q.push(p[0], p[1] - z); }
    const up = (d) => q.map((v, i) => (i & 1 ? v - d : v));
    const side = shade(c, -0.42);
    for (let i = 0; i < h; i++) poly(g, up(i), i < 1 ? shade(c, -0.65) : side);
    const top = up(h);
    poly(g, top, c);
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,238,210,0.35)'; g.stroke();
  }
  function orb(g, f, lx, ly, z, r, c, ry) { const p = P(f, lx, ly); ball(g, p[0], p[1] - z, r, c, ry); }
  function dot(g, f, lx, ly, z, r, c) { const p = P(f, lx, ly); ell(g, p[0], p[1] - z, r, r, c); }
  function rod(g, f, x0, y0, z0, x1, y1, z1, w, c) {
    const a = P(f, x0, y0), b = P(f, x1, y1);
    line(g, a[0], a[1] - z0, b[0], b[1] - z1, w, c);
  }
  function barrel(g, f, lx, ly, len, z, th, c, brake) {
    const a = P(f, lx, ly), b = P(f, lx + len, ly);
    line(g, a[0], a[1] - z, b[0], b[1] - z, th + 1.2, INK);
    line(g, a[0], a[1] - z, b[0], b[1] - z, th, shade(c, -0.2));
    line(g, a[0], a[1] - z - th * 0.2, b[0], b[1] - z - th * 0.2, th * 0.35, shade(c, 0.28));
    if (brake !== false) { const m = P(f, lx + len - 3.5, ly); line(g, m[0], m[1] - z, b[0], b[1] - z, th * 1.5, shade(c, -0.4)); }
    ell(g, b[0], b[1] - z, th * 0.3, th * 0.3, INK);
  }
  // draw list of local items back-to-front
  function sorted(f, items) {
    items.map((it) => [P(f, it[0], it[1])[1], it[2]]).sort((a, b) => a[0] - b[0]).forEach((it) => it[1]());
  }
  function track1(g, f, x, y, len, wid, frame) {
    slab(g, f, x, y, len, wid, 0, 5, '#2b2825', wid / 2.4);
    for (let i = -len / 2 + 2.5 + frame * 2; i < len / 2 - 2; i += 4) rod(g, f, x + i, y - wid / 2 + 0.8, 5.4, x + i, y + wid / 2 - 0.8, 5.4, 1.2, '#6a625a');
  }
  function tracks(g, f, len, gap, wid, frame) {
    sorted(f, [-1, 1].map((s) => [0, s * gap, () => track1(g, f, 0, s * gap, len, wid, frame)]));
  }
  function wheels(g, f, xs, gap, r) {
    const list = [];
    for (const x of xs) for (const s of [-1, 1]) list.push([x, s * gap, () => {
      slab(g, f, x, s * gap, r * 2.2, r * 1.15, 0, r * 1.25, '#24211f', r * 0.6);
      dot(g, f, x, s * gap, r * 1.3, r * 0.42, '#77706a');
    }]);
    sorted(f, list);
  }
  // pointed warship hull
  function hull(g, f, len, wid, z, h, c) {
    g.save(); g.translate(0, -z); g.scale(1, SQ);
    const path = () => {
      g.beginPath(); g.moveTo(len / 2, 0);
      g.lineTo(len * 0.2, wid / 2); g.lineTo(-len * 0.44, wid * 0.46); g.lineTo(-len / 2, wid * 0.25);
      g.lineTo(-len / 2, -wid * 0.25); g.lineTo(-len * 0.44, -wid * 0.46); g.lineTo(len * 0.2, -wid / 2);
      g.closePath();
    };
    for (let i = 0; i <= h; i++) {
      g.save(); g.translate(0, -i / SQ); g.rotate(f); path();
      g.fillStyle = i < 2 ? '#8a3a2a' : shade(c, -0.42); g.fill(); g.restore();
    }
    g.translate(0, -h / SQ); g.rotate(f); path(); g.fillStyle = shade(c, 0.14); g.fill();
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,238,210,0.4)'; g.stroke();
    g.scale(0.82, 0.74); path(); g.fillStyle = shade(c, -0.14); g.fill();
    g.restore();
  }

  // ---------------------------------------------------------------- infantry: soldiers and war dogs
  const SKIN = '#b98a68', GUN = '#26231f';
  const CR = {
    m_infantry: { suit: '#56646f', helm: 'angular', gun: 'rifle', visor: '#5ff2ff' },
    m_engineer: { suit: '#8a7434', helm: 'hard', gun: 'torch', pack: 'tool', stripes: true },
    m_dog: { quad: true, fur: '#4a3b2c', vest: true },
    m_rocketeer: { suit: '#414d5c', helm: 'full', gun: 'rotary', visor: '#ffb24a', jet: true },
    m_sniper: { suit: '#56553a', helm: 'hood', gun: 'sniper', ghillie: true },
    m_spy: { suit: '#34343a', helm: 'cap', gun: 'silenced', coat: true },
    m_hero: { suit: '#39444f', helm: 'beret', gun: 'twin', plates: true, pack: 'satchel', s: 1.28, visor: '#5ff2ff' },
    e_infantry: { suit: '#605c44', helm: 'stahl', gun: 'rifle', mask: true, coat: true },
    e_engineer: { suit: '#6d4a32', helm: 'weld', gun: 'wrench', pack: 'tool' },
    e_dog: { quad: true, fur: '#2b2522', spikes: true, bulk: 1.18 },
    e_flak: { suit: '#5c4a3c', helm: 'stahl', gun: 'flak', mask: true, pack: 'drum', s: 1.1 },
    e_shock: { suit: '#4d4b48', helm: 'diver', gun: 'arc', pack: 'coils', plates: true, s: 1.14 },
    e_bomber: { suit: '#5a5236', helm: 'stahl', gun: 'tube', pack: 'satchel', goggles: true },
    e_mind: { suit: '#3a2228', helm: 'psi', gun: null, coat: true, s: 1.1 },
    e_hero: { suit: '#4a332c', helm: 'officer', gun: 'twin', coat: true, fur: true, s: 1.36 },
    // nation trooper and champions: placeholder figures built from the same parts
    u_blight: { suit: '#4f5a2e', helm: 'diver', gun: 'arc', pack: 'drum', mask: true, s: 1.12 },
    c_vane: { suit: '#3d5070', helm: 'beret', gun: 'sniper', coat: true, plates: true, s: 1.45 },
    c_roe: { suit: '#7a3a22', helm: 'full', gun: 'flak', plates: true, pack: 'drum', s: 1.45 },
    c_quinn: { suit: '#cdd6dc', helm: 'cap', gun: 'arc', coat: true, pack: 'coils', s: 1.42 },
    c_marr: { suit: '#2f5866', helm: 'angular', gun: 'twin', jet: true, visor: '#5ff2ff', s: 1.45 },
    c_korr: { suit: '#3b3530', helm: 'weld', gun: 'wrench', plates: true, s: 1.6 },
    c_sahra: { suit: '#8a6c42', helm: 'hood', gun: 'silenced', coat: true, s: 1.42 },
    c_nettle: { suit: '#3f4a2a', helm: 'psi', gun: 'arc', coat: true, s: 1.45 },
    c_hakon: { suit: '#44525c', helm: 'officer', gun: 'twin', coat: true, fur: true, s: 1.55 },
  };
  function warDog(g, d, f, col, st) {
    const fx = Math.cos(f), fy = Math.sin(f), back = fy < -0.45;
    g.scale(d.bulk || 1, d.bulk || 1);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const hip = P(f, a * 6, b * 3), paw = P(f, a * 6 + st * a * b * 4, b * 3.6);
      line(g, hip[0], hip[1] - 8, paw[0], paw[1] - (st * a * b > 0 ? 2.5 : 0.5), 2.4, shade(d.fur, -0.3));
    }
    const tail = () => rod(g, f, -8, 0, 10, -15, 0, 14 + st, 2.4, d.fur);
    const head = () => {
      const hx = fx * 11, hy = -15 + fy * 7;
      line(g, fx * 6, -11 + fy * 4, hx, hy, 6, d.fur);
      for (const a of [-1, 1]) poly(g, [hx + a * 2, hy - 2, hx + a * 4.6 - fx * 2, hy - 10, hx + a * 5 - fx, hy - 1], shade(d.fur, -0.25));
      ball(g, hx, hy, 5, d.fur);
      line(g, hx + fx * 2, hy + 1 + fy, hx + fx * 8, hy + 2 + fy * 5, 4.4, shade(d.fur, -0.1));
      ell(g, hx + fx * 8.5, hy + 1.6 + fy * 5.2, 1.6, 1.4, INK);
      if (!back) {
        line(g, hx + fx * 3, hy + 3.4 + fy * 2, hx + fx * 7, hy + 4 + fy * 4.5, 1.4, '#e9e2d2');
        for (const a of [-1, 1]) ell(g, hx + a * 2.2 + fx * 2, hy - 1.2, 1, 0.8, '#ffb02a');
      }
      line(g, hx - 4, hy + 3.5, hx + 4, hy + 3.5, 2.2, col);
      if (d.spikes) for (let i = -1; i <= 1; i++) ell(g, hx + i * 3, hy + 4, 0.9, 0.9, '#d8d4cc');
    };
    if (fy >= 0) tail();
    if (back) head();
    slab(g, f, 0, 0, 18, 8, 6, 6, d.fur, 4);
    if (d.vest) { slab(g, f, 1, 0, 9, 9, 10, 3, '#4d5a64', 2); slab(g, f, 1, 0, 3, 9.4, 13, 1, col, 1); }
    else slab(g, f, 4, 0, 4, 9.4, 11, 1.5, col, 1);
    if (fy < 0) tail();
    if (!back) head();
  }
  // origin = feet. frame 0 idle / 1,2 walking
  function soldier(g, k, f, col, frame) {
    const d = CR[k] || CR.e_infantry, s = d.s || 1;
    const fx = Math.cos(f), fy = Math.sin(f), back = fy < -0.35;
    const st = frame === 1 ? 1 : frame === 2 ? -1 : 0;
    g.save(); g.scale(s, s);
    if (d.quad) { warDog(g, d, f, col, st); g.restore(); return; }
    const bob = st ? -0.8 : 0;
    const rx = -fy, ry = fx * 0.5;       // screen direction of the soldier's right hand side
    const suit = d.suit, dk = shade(suit, -0.4);
    // legs and boots
    for (const a of [-1, 1]) {
      const fwd = st * a * 3.6;
      const hipx = rx * a * 2.4, hipy = -10 + bob;
      const footx = rx * a * 3.2 + fx * fwd, footy = -1 + ry * a * 2 + fy * fwd * 0.6 - (fwd > 0 ? 1.4 : 0);
      line(g, hipx, hipy, footx, footy - 1, 4.2, INK);
      line(g, hipx, hipy, footx, footy - 1, 3, dk);
      line(g, footx - fx, footy, footx + fx * 2, footy + fy, 3.6, '#1c1916');
    }
    const cloak = () => {
      if (d.coat) poly(g, [-6, -18 + bob, 6, -18 + bob, 7.6 - fx * 2, -4, -7.6 - fx * 2, -4], shade(suit, -0.18));
      if (d.ghillie) for (let i = 0; i < 16; i++) line(g, -6 + hash(i, 4) * 12, -19 + hash(i, 5) * 8 + bob, -8 + hash(i, 6) * 16, -10 + hash(i, 7) * 8, 1.8, i & 1 ? '#6b6a42' : '#40402a');
    };
    const pack = () => {
      const bx = -fx * 6, by = -15 - fy * 3 + bob;
      if (d.jet) {
        for (const a of [-1, 1]) {
          const jx = bx + rx * a * 3.4, jy = by + ry * a * 3;
          addGlow(g, jx, jy + 10, 7 + st, '#ff9a2a', 0.9);
          poly(g, [jx - 1.6, jy + 6, jx, jy + 13 + st * 2, jx + 1.6, jy + 6], '#ffd27a');
          frr(g, jx - 2.6, jy - 6, 5.2, 13, 2, '#232a33'); frr(g, jx - 2, jy - 5, 2, 10, 1, '#7c8a99');
          line(g, jx, jy - 3, jx + rx * a * 8, jy - 5 + ry * a * 6, 2.6, '#4a5663');
        }
      }
      if (d.pack === 'tool') { frr(g, bx - 5, by - 3, 10, 9, 2, '#8c2f22'); rect(g, bx - 5, by, 10, 1.6, '#d9b23a'); }
      if (d.pack === 'satchel') { frr(g, bx - 4.5, by + 1, 9, 8, 2, '#4a4126'); ell(g, bx, by + 4, 1.4, 1.4, '#ff3b22'); }
      if (d.pack === 'drum') { ball(g, bx, by + 1, 6, '#3c3833'); ell(g, bx, by + 1, 2, 2, col); }
      if (d.pack === 'coils') {
        frr(g, bx - 5, by - 2, 10, 10, 2, '#2e2b28');
        for (const a of [-1, 1]) { line(g, bx + a * 4, by, bx + a * 4, by - 11, 2, '#8a5a32'); for (let i = 0; i < 3; i++) ell(g, bx + a * 4, by - 4 - i * 2.6, 2.8, 1, '#c98a4a'); ell(g, bx + a * 4, by - 12, 2, 2, '#bff6ff'); }
      }
    };
    const weapon = () => {
      if (!d.gun) return;
      const hx = fx * 5 + rx * 2.6, hy = -13 + bob + fy * 3 + ry * 2;
      const at = (l, up) => [hx + fx * l, hy + fy * l * 0.7 - (up || 0)];
      const seg = (a, b, w, c, ua, ub) => { const p = at(a, ua), q = at(b, ub == null ? ua : ub); line(g, p[0], p[1], q[0], q[1], w + 1.2, INK); line(g, p[0], p[1], q[0], q[1], w, c); };
      if (d.gun === 'rifle') { seg(-6, 10, 2.6, GUN); seg(-6, -2, 3.6, '#3a332a'); seg(1, 3, 2, GUN, -3); }
      if (d.gun === 'sniper') { seg(-7, 17, 2, GUN); seg(-7, 0, 3.2, '#4a4430'); seg(0, 5, 2.2, '#111', 3.2); }
      if (d.gun === 'silenced') { seg(0, 4, 2.4, GUN); seg(4, 9, 3, '#4a4a50'); }
      if (d.gun === 'twin') { for (const a of [-1, 1]) { const ox = rx * a * 4, oy = ry * a * 3; line(g, hx + ox - rx * 2.6, hy + oy, hx + ox - rx * 2.6 + fx * 8, hy + oy + fy * 6, 3.2, INK); line(g, hx + ox - rx * 2.6, hy + oy, hx + ox - rx * 2.6 + fx * 8, hy + oy + fy * 6, 2, '#aeb4ba'); } }
      if (d.gun === 'rotary') { seg(-3, 9, 5, '#39414b'); seg(5, 12, 1.4, '#aab4c0', 1.6); seg(5, 12, 1.4, '#aab4c0', -1.6); }
      if (d.gun === 'flak') { seg(-8, 11, 5.4, '#3d3a34', 4); seg(8, 14, 3, GUN, 4); seg(-2, 2, 4, '#5a5248', 0); }
      if (d.gun === 'tube') { seg(-9, 11, 5.8, '#525638', 7); seg(9, 12, 7.4, '#33361f', 7); seg(-10, -8, 7, '#33361f', 7); const p = at(13, 7); ell(g, p[0], p[1], 2, 2, '#c8432a'); }
      if (d.gun === 'arc') { seg(-3, 10, 3, '#3b3833'); const p = at(13, 0); line(g, p[0], p[1] - 2.5, p[0] - fx * 3, p[1], 1.2, '#d8d4cc'); addGlow(g, p[0], p[1], 6, '#4fd8ff', 1); ell(g, p[0], p[1], 1.7, 1.7, '#eaffff'); }
      if (d.gun === 'torch') { seg(0, 8, 3.4, '#8c3a22'); const p = at(11, 0); addGlow(g, p[0], p[1], 5, '#6fd8ff', 0.9); }
      if (d.gun === 'wrench') { seg(-2, 10, 2.6, '#9aa0a6'); const p = at(11, 0); g.beginPath(); g.arc(p[0], p[1], 3, 0.6, 5.4); g.lineWidth = 2.2; g.strokeStyle = '#9aa0a6'; g.stroke(); }
      for (const a of [-1, 1]) {
        const sx = rx * a * 6.4, sy = -18 + bob + ry * a * 4;
        line(g, sx, sy, hx + (a < 0 ? fx * 4 : 0), hy + (a < 0 ? fy * 3 : 0), 3.6, INK);
        line(g, sx, sy, hx + (a < 0 ? fx * 4 : 0), hy + (a < 0 ? fy * 3 : 0), 2.4, shade(suit, -0.1));
      }
      ell(g, hx, hy, 1.9, 1.9, '#2a241e');
    };
    if (!back) { pack(); cloak(); }
    if (back) weapon();
    // torso: armoured, broad at the shoulders
    const w = d.plates ? 8 : 6.6;
    poly(g, [-w - 1, -19.5 + bob, w + 1, -19.5 + bob, 4.8, -8.5 + bob, -4.8, -8.5 + bob], INK);
    poly(g, [-w, -19 + bob, w, -19 + bob, 4.2, -9 + bob, -4.2, -9 + bob], suit);
    poly(g, [-w, -19 + bob, -1, -19 + bob, -1.4, -9 + bob, -4.2, -9 + bob], shade(suit, 0.16));
    rect(g, -4.6, -10.8 + bob, 9.2, 2.2, '#201c18');
    if (d.stripes) for (const y of [-17, -13]) rect(g, -w + 1.2, y + bob, w * 2 - 2.4, 1.4, '#f2d038');
    if (!back && (d.plates || !d.coat)) { frr(g, -4 + fx * 1.6, -18 + bob, 8, 6.4, 1.5, shade(suit, -0.22)); for (const x of [-3.4, 0.8]) rect(g, x + fx * 1.6, -12.6 + bob, 2.6, 2.8, shade(suit, -0.32)); }
    if (d.fur) for (let i = -3; i <= 3; i++) ell(g, i * 2.3, -19 + bob + Math.abs(i) * 0.3, 2, 2, i & 1 ? '#7c6a56' : '#5f4f40');
    for (const a of [-1, 1]) { ell(g, a * (w + 0.2), -18.2 + bob, 3.4, 3, INK); ell(g, a * (w + 0.2), -18.4 + bob, 2.7, 2.3, a < 0 ? col : shade(col, -0.25)); }
    // head
    const hx = fx * 1.4, hy = -23.5 + bob + fy * 0.8;
    const h = d.helm;
    ell(g, hx, hy, 5, 5.2, INK); ell(g, hx, hy, 4.3, 4.5, h === 'full' || h === 'diver' ? shade(suit, -0.2) : SKIN);
    if (!back) {
      const ex = hx + fx * 2, ey = hy + fy * 0.8;
      if (d.mask) { ell(g, ex, ey + 1.6, 3.6, 3.2, '#2c2a24'); for (const a of [-1, 1]) ell(g, ex + a * 1.8, ey, 1.4, 1.4, '#c9b25a'); ell(g, ex + fx, ey + 3.6, 1.8, 1.8, '#17140f'); }
      else if (d.visor) { frr(g, ex - 3.8, ey - 1.6, 7.6, 3, 1, '#0c1216'); rect(g, ex - 3, ey - 0.8, 6, 1.3, d.visor); addGlow(g, ex, ey, 5, d.visor, 0.6); }
      else if (d.goggles) for (const a of [-1, 1]) { ell(g, ex + a * 2, ey, 1.8, 1.6, '#14110f'); ell(g, ex + a * 2, ey - 0.3, 1, 0.8, '#ffb24a'); }
      else if (h !== 'weld' && h !== 'diver' && h !== 'psi') { for (const a of [-1, 1]) line(g, ex + a * 0.8, ey - 0.6, ex + a * 3, ey - 1.6, 1.2, INK); line(g, ex - 1.4, ey + 2.6, ex + 1.4, ey + 2.6, 0.9, '#5a362a'); }
    }
    if (h === 'angular') { poly(g, [hx - 6, hy - 1, hx - 4.6, hy - 5.6, hx - 1.5, hy - 7.4, hx + 2.5, hy - 7.2, hx + 5.6, hy - 4, hx + 6, hy - 1], '#47535e'); poly(g, [hx - 4.6, hy - 5.6, hx - 1.5, hy - 7.4, hx + 1, hy - 7.3, hx - 2, hy - 4], '#7d8c99'); rect(g, hx - 5.5, hy - 2.8, 11, 1.4, col); }
    if (h === 'stahl') { dome(g, hx, hy - 1.6, 6, 6.2, '#4b4a38'); ell(g, hx + fx, hy - 1.4 + fy * 0.6, 6.8, 2, '#33322a'); rect(g, hx - 4.6, hy - 4.6, 9.2, 1.5, col); }
    if (h === 'hard') { dome(g, hx, hy - 2, 5.8, 5.4, '#c9a22c'); ell(g, hx, hy - 1.8, 6.6, 1.7, '#9a7a1c'); ell(g, hx + fx * 4, hy - 4.6, 1.8, 1.8, '#fff3c0'); rect(g, hx - 1, hy - 7.4, 2, 4.5, col); }
    if (h === 'full') { ball(g, hx, hy - 1.5, 5.8, '#404b59'); if (!back) { frr(g, hx + fx * 2.4 - 3.8, hy - 2.4, 7.6, 3.4, 1.4, '#0c1216'); rect(g, hx + fx * 2.4 - 3, hy - 1.5, 6, 1.4, d.visor); } rect(g, hx - 1, hy - 7.2, 2, 4, col); }
    if (h === 'hood') { poly(g, [hx - 6.4, hy + 3, hx - 5, hy - 5, hx - fx * 2, hy - 8.5, hx + 5, hy - 5, hx + 6.4, hy + 3, hx + 4, hy - 2.6, hx - 4, hy - 2.6], '#474a2c'); for (let i = 0; i < 7; i++) line(g, hx - 5 + i * 1.6, hy - 5 - (i % 3), hx - 6 + i * 2, hy - 2, 1.4, i & 1 ? '#73714a' : '#35361f'); }
    if (h === 'cap') { dome(g, hx, hy - 2.4, 5.4, 3.8, '#232328'); ell(g, hx + fx * 4, hy - 2.6 + fy * 2.4, 3.8, 1.5, '#17171a'); rect(g, hx - 5, hy - 3.6, 10, 1.3, col); }
    if (h === 'beret') { ell(g, hx - 1, hy - 4.4, 6.4, 3, shade(col, -0.35), -0.2); ell(g, hx - 2, hy - 5, 3.4, 1.4, shade(col, -0.05), -0.2); ell(g, hx + fx * 3, hy - 3.8, 1.2, 1.2, '#e8d08a'); }
    if (h === 'weld') { dome(g, hx, hy - 1.6, 5.8, 6, '#3a3631'); if (!back) { frr(g, hx + fx * 2 - 4.2, hy - 3.4, 8.4, 8, 2, '#4a443d'); rect(g, hx + fx * 2 - 2.8, hy - 1.6, 5.6, 1.8, '#ff9a3a'); } rect(g, hx - 4, hy - 6, 8, 1.4, col); }
    if (h === 'diver') { ball(g, hx, hy - 1.4, 6.6, '#6a5a48'); if (!back) { ell(g, hx + fx * 3, hy - 1, 3.4, 3, '#15191c'); ell(g, hx + fx * 3 - 0.8, hy - 1.8, 1.6, 1.2, '#8feaff'); } ell(g, hx, hy - 7.6, 2.6, 1.4, col); }
    if (h === 'psi') { poly(g, [hx - 6.6, hy + 4, hx - 5.6, hy - 5, hx, hy - 8.6, hx + 5.6, hy - 5, hx + 6.6, hy + 4, hx + 4, hy - 2, hx, hy - 4.6, hx - 4, hy - 2], '#2a1519'); for (const a of [-1, 1]) { line(g, hx + a * 3, hy - 6, hx + a * 7, hy - 11, 1.3, '#8d8880'); ell(g, hx + a * 7, hy - 11, 1.5, 1.5, '#ff4030'); } if (!back) { for (const a of [-1, 1]) ell(g, hx + a * 1.8 + fx * 2, hy + 0.2, 1.1, 0.8, '#ff3b28'); addGlow(g, hx + fx * 2, hy, 8, '#ff2a1a', 0.55); } }
    if (h === 'officer') { poly(g, [hx - 7, hy - 7.6, hx + 7, hy - 7.6, hx + 5.4, hy - 3, hx - 5.4, hy - 3], '#2d201c'); rect(g, hx - 5.6, hy - 4.2, 11.2, 1.8, col); ell(g, hx + fx * 4, hy - 2.4 + fy * 2, 4.6, 1.5, INK); ell(g, hx + fx * 2, hy - 5.6, 1.5, 1.5, '#e8d08a'); }
    if (back) { pack(); cloak(); }
    else weapon();
    g.restore();
  }

  // ---------------------------------------------------------------- vehicles, warships, aircraft
  // V[type] = [hullFn(g,f,color,frame,variant), turretFn(g,f,color) | null]
  // Vanguard Pact: faceted blue-grey steel. Iron Dominion: riveted gunmetal, olive drab and rust.
  const VS = '#6c7a87', VD = '#3f4852', VL = '#93a1ad';
  const IS = '#67604c', ID = '#3b3630', IR = '#7a4a30';
  const MET = '#8b8f92', GLASS = '#8fe8ff';
  const rivets = (g, f, x0, x1, y, z) => { for (let x = x0; x <= x1; x += 5) dot(g, f, x, y, z, 0.8, '#c2b49a'); };
  const behind = (f, gun, body) => { if (Math.sin(f) < 0) { gun(); body(); } else { body(); gun(); } };
  const oreLoad = (g, f, x0, z, n) => { for (let i = 0; i < n; i++) { const p = P(f, x0 + (i % 3) * 6, -4 + ((i / 3) | 0) * 4); const y = p[1] - z - (i > 5 ? 2 : 0); poly(g, [p[0] - 3, y + 1, p[0] - 1, y - 4, p[0] + 3, y - 1, p[0] + 2, y + 2], i & 1 ? '#d9a12c' : '#ffcf4a'); } };
  function jetShape(g, f, pts, z, c) {
    const q = [];
    for (let i = 0; i < pts.length; i += 2) { const p = P(f, pts[i], pts[i + 1]); q.push(p[0], p[1] - z); }
    poly(g, q, c); g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,238,210,0.4)'; g.stroke();
  }
  const V = {
    m_harvester: [(g, f, c, fr, cargo) => {
      tracks(g, f, 36, 12, 8, fr);
      sorted(f, [
        [-7, 0, () => {
          plate(g, f, [-20, -10, -16, -12, 7, -12, 7, 12, -16, 12, -20, 10], 5, 11, VS);
          slab(g, f, -6, 0, 21, 17, 16, 1, '#1e2226');
          oreLoad(g, f, -13, 17, [0, 4, 9][cargo || 0]);
          rod(g, f, -16, -11, 17, 4, -11, 17, 2, c); rod(g, f, -16, 11, 17, 4, 11, 17, 2, c);
        }],
        [13, 0, () => { plate(g, f, [6, -9, 15, -8, 18, -4, 18, 4, 15, 8, 6, 9], 5, 12, VL); slab(g, f, 12, 0, 6, 11, 17, 1, GLASS, 1); }],
        [21, 0, () => { slab(g, f, 22, 0, 7, 27, 1, 6, VD, 3); for (let y = -11; y <= 11; y += 4.4) rod(g, f, 22, y, 7, 28, y, 3, 1.6, MET); }],
      ]);
    }],
    m_mcv: [(g, f, c, fr) => {
      wheels(g, f, [-17, -4, 9, 20], 13, 5.5);
      sorted(f, [
        [-8, 0, () => {
          slab(g, f, -7, 0, 34, 23, 6, 9, VS);
          slab(g, f, -12, 0, 17, 19, 15, 8, VD);
          for (const x of [-18, -12, -6]) slab(g, f, x, 0, 4, 17, 23, 1, VL, 0.5);
          slab(g, f, 3, 0, 9, 17, 15, 3, c);
          rod(g, f, 2, -6, 17, 2, -6, 38, 1.6, MET); dot(g, f, 2, -6, 39, 1.6, '#ff4a32');
          const p = P(f, -2, 6); ell(g, p[0], p[1] - 24, 6, 4, VL, -0.4); line(g, p[0], p[1] - 24, p[0] + 3, p[1] - 29, 1.2, INK);
        }],
        [18, 0, () => { plate(g, f, [11, -10, 21, -10, 26, -5, 26, 5, 21, 10, 11, 10], 6, 13, VL); slab(g, f, 19, 0, 6, 16, 19, 1, GLASS, 1); }],
      ]);
    }],
    m_tank: [(g, f, c, fr) => {
      tracks(g, f, 33, 10.5, 8, fr);
      plate(g, f, [-16, -9, 9, -9, 18, -4, 18, 4, 9, 9, -16, 9], 4, 6, VS);
      for (const s of [-1, 1]) slab(g, f, -3, s * 11.5, 26, 4, 7, 2.5, VD, 1);
      for (const x of [-13, -9]) rod(g, f, x, -6, 10.5, x, 6, 10.5, 1.4, INK);
    }, (g, f, c) => {
      const body = () => {
        plate(g, f, [-11, -8, 3, -8.5, 11, -3, 11, 3, 3, 8.5, -11, 8], 11, 6, VL);
        slab(g, f, -7, 0, 5, 15, 17, 1.4, c, 0.5);
        slab(g, f, -1, 4, 5, 5, 17, 2.5, VD, 2);
        rod(g, f, -9, -6, 17, -13, -8, 31, 0.9, INK);
      };
      behind(f, () => barrel(g, f, 8, 0, 20, 14, 3.4, MET), body);
    }],
    m_ifv: [(g, f, c) => {
      wheels(g, f, [-10, 10], 11, 5.5);
      plate(g, f, [-16, -9, 8, -9, 16, -5, 16, 5, 8, 9, -16, 9], 5, 8, VS);
      slab(g, f, 6, 0, 7, 14, 13, 1, '#16323c', 1);
      slab(g, f, -9, 0, 12, 15, 13, 2, VD);
      for (const s of [-1, 1]) slab(g, f, -3, s * 9.4, 20, 1.4, 9, 2.4, c, 0.5);
    }, (g, f, c) => {
      const body = () => { slab(g, f, -4, 0, 9, 10, 17, 5, VL); slab(g, f, -6, 0, 3, 11, 22, 1, c, 0.5); dot(g, f, 0, 3, 24, 1.4, GLASS); };
      behind(f, () => { barrel(g, f, -1, -1.6, 14, 20, 2, MET, false); barrel(g, f, -1, 1.6, 14, 20, 2, MET, false); }, body);
    }],
    m_mortar: [(g, f, c, fr) => {
      tracks(g, f, 32, 10.5, 7, fr); slab(g, f, 0, 0, 29, 17, 4, 6, VS);
      sorted(f, [
        [-6, 0, () => {
          slab(g, f, -7, 0, 14, 17, 10, 3, VD);
          for (const s of [-4.5, 4.5]) { rod(g, f, -10, s, 13, 1, s, 29, 6.2, INK); rod(g, f, -10, s, 13, 1, s, 29, 4.6, MET); dot(g, f, 1, s, 29, 2, INK); rod(g, f, -6, s, 19, -4, s, 22, 5.6, c); }
        }],
        [10, 0, () => { plate(g, f, [5, -8, 12, -8, 15, -3, 15, 3, 12, 8, 5, 8], 10, 6, VL); slab(g, f, 11, 0, 3, 11, 16, 0.8, GLASS, 0.5); }],
      ]);
    }],
    m_mirage: [(g, f, c, fr) => {
      tracks(g, f, 31, 10.5, 7, fr);
      plate(g, f, [-17, -6, -10, -11, 8, -11, 19, -2, 19, 2, 8, 11, -10, 11, -17, 6], 4, 5, '#4b545c');
      plate(g, f, [-12, -7, 4, -8, 13, 0, 4, 8, -12, 7], 9, 4, '#5f6a72');
      plate(g, f, [-10, -4, 0, -5, 6, 0, 0, 5, -10, 4], 13, 3, '#76828b');
      behind(f, () => { barrel(g, f, 4, 0, 16, 15, 3.6, '#56606a'); dot(g, f, 20, 0, 15, 1.6, '#ff7ae0'); }, () => slab(g, f, -5, 0, 8, 7, 16, 2.5, VD));
      for (const s of [-1, 1]) rod(g, f, -14, s * 5, 9.6, 2, s * 9.4, 9.6, 1.6, c);
    }],
    m_prismtank: [(g, f, c, fr) => {
      tracks(g, f, 31, 10.5, 7, fr);
      plate(g, f, [-16, -10, 10, -10, 16, -4, 16, 4, 10, 10, -16, 10], 4, 6, VS);
      for (const s of [-1, 1]) slab(g, f, -8, s * 6, 12, 4, 10, 2, VD, 1);
      slab(g, f, -12, 0, 6, 17, 10, 1.4, c, 0.5);
    }, (g, f, c) => {
      const base = () => { slab(g, f, -3, 0, 13, 13, 11, 6, VL, 4); slab(g, f, -7, 0, 4, 13.4, 17, 1.4, c, 0.5); };
      const lens = () => {
        for (const s of [-4, 4]) rod(g, f, -2, s, 18, 12, s * 0.55, 23, 2.4, VD);
        const p = P(f, 12, 0), x = p[0], y = p[1] - 23;
        ball(g, x, y, 5.4, '#5a6670'); addGlow(g, x, y, 10, '#59e6ff', 0.9); poly(g, [x, y - 4, x + 3.4, y, x, y + 4, x - 3.4, y], '#dcfbff');
      };
      behind(f, lens, base);
    }],
    e_harvester: [(g, f, c, fr, cargo) => {
      wheels(g, f, [-14, -2, 14], 12, 6);
      sorted(f, [
        [-8, 0, () => {
          slab(g, f, -7, 0, 27, 23, 7, 12, IR);
          slab(g, f, -7, 0, 23, 19, 19, 0.8, '#201a16');
          oreLoad(g, f, -13, 21, [0, 3, 9][cargo || 0]);
          for (const s of [-1, 1]) { rivets(g, f, -18, 4, s * 11, 19); for (const x of [-16, -7, 2]) rod(g, f, x, s * 11.8, 8, x, s * 11.8, 18, 2, ID); }
        }],
        [14, 0, () => { slab(g, f, 14, 0, 13, 20, 7, 12, IS); slab(g, f, 17, 0, 4, 16, 19, 1, '#1d262a', 0.5); slab(g, f, 12, 0, 4, 21, 19, 1.6, c, 0.5); slab(g, f, 22, 0, 3, 23, 3, 5, ID, 0.5); rod(g, f, 7, -9, 14, 7, -9, 31, 3, ID); }],
      ]);
    }, (g, f) => { behind(f, () => barrel(g, f, 13, 0, 13, 25, 2.4, MET, false), () => slab(g, f, 12, 0, 7, 7, 20, 5, ID, 3)); }],
    e_mcv: [(g, f, c, fr) => {
      tracks(g, f, 50, 15, 10, fr); slab(g, f, 0, 0, 46, 26, 4, 7, ID);
      sorted(f, [
        [-9, 0, () => {
          slab(g, f, -9, 0, 28, 24, 11, 11, IS);
          slab(g, f, -12, 0, 15, 18, 22, 6, IR);
          for (const s of [-7, 7]) { rod(g, f, -20, s, 26, -20, s, 41, 5, INK); rod(g, f, -20, s, 26, -20, s, 41, 3.4, '#4a423c'); }
          rod(g, f, -4, 0, 28, 14, 0, 38, 3.4, '#b0882c'); rod(g, f, 14, 0, 38, 14, 0, 27, 1, INK);
          rivets(g, f, -21, 3, 12, 22);
        }],
        [17, 0, () => { plate(g, f, [10, -11, 21, -11, 26, -6, 26, 6, 21, 11, 10, 11], 11, 11, IS); slab(g, f, 20, 0, 4, 17, 22, 1, '#ffb45a', 0.5); slab(g, f, 14, 0, 6, 23, 22, 2, c, 0.5); }],
      ]);
    }],
    e_tank: [(g, f, c, fr) => {
      tracks(g, f, 36, 12, 9, fr); slab(g, f, -1, 0, 32, 18, 5, 7, IS);
      for (const s of [-1, 1]) { slab(g, f, -1, s * 13, 33, 4, 7, 3, ID, 0.5); rivets(g, f, -14, 12, s * 13, 10.5); }
      slab(g, f, -13, 0, 7, 15, 12, 3, IR);
    }, (g, f, c) => {
      const body = () => {
        plate(g, f, [-12, -10, 6, -10, 11, -6, 11, 6, 6, 10, -12, 10], 12, 8, '#736a52');
        slab(g, f, -5, 0, 4, 20.4, 20, 1.2, c, 0.5);
        slab(g, f, -1, -4, 7, 7, 20, 3, ID, 3.5);
        rivets(g, f, -10, 4, 8.6, 20.6);
      };
      behind(f, () => barrel(g, f, 9, 0, 19, 16, 5.4, '#6d6a62'), body);
    }],
    e_flaktrak: [(g, f, c, fr) => {
      sorted(f, [
        [-7, 0, () => tracks2(g, f, -7, 19, 10.5, 7, fr)],
        [12, 0, () => wheels(g, f, [12], 10.5, 5)],
      ]);
      slab(g, f, -5, 0, 22, 18, 5, 7, IS);
      sorted(f, [[11, 0, () => { plate(g, f, [5, -8, 13, -8, 18, -4, 18, 4, 13, 8, 5, 8], 6, 11, IS); slab(g, f, 10, 0, 3, 14, 17, 1, '#1d262a', 0.5); }]]);
      for (const s of [-1, 1]) rod(g, f, -15, s * 8, 13, 2, s * 8, 13, 2.2, c);
    }, (g, f, c) => {
      const body = () => { slab(g, f, -7, 0, 10, 12, 13, 6, ID, 3); slab(g, f, -10, 0, 3, 13, 19, 1.2, c, 0.5); };
      behind(f, () => { for (const s of [-3.6, 3.6]) barrel(g, f, -5, s, 17, 23, 3, '#6d6a62'); }, body);
    }],
    e_drone: [(g, f, c, fr) => {
      for (const s of [-1, 1]) for (const x of [-6, 0, 6]) {
        const k = (fr ? 2.6 : -2.6) * (x === 0 ? -1 : 1);
        rod(g, f, x * 0.5, s * 3, 8, x * 1.3 + k, s * 10, 14, 2.4, INK);
        rod(g, f, x * 1.3 + k, s * 10, 14, x * 1.7 + k, s * 14, 0, 1.8, '#8a847a');
      }
      sorted(f, [
        [-4, 0, () => { orb(g, f, -4, 0, 10, 7.5, ID, 6.5); dot(g, f, -5, 0, 16, 2.4, c); }],
        [6, 0, () => {
          orb(g, f, 5, 0, 9, 5, '#4a4540'); const p = P(f, 10, 0); addGlow(g, p[0], p[1] - 10, 7, '#ff2a14', 1); ell(g, p[0], p[1] - 10, 1.6, 1.6, '#ffb09a');
          for (const s of [-1, 1]) { rod(g, f, 8, s * 4, 8, 15, s * 6, 7, 2.2, MET); rod(g, f, 15, s * 6, 7, 17, s * 1, 6, 1.6, '#d8d4cc'); }
        }],
      ]);
    }],
    e_v3: [(g, f, c) => {
      wheels(g, f, [-15, -3, 14], 10.5, 5.2);
      slab(g, f, -1, 0, 38, 17, 5, 5, ID);
      const rocket = () => {
        rod(g, f, -17, 0, 12, 7, 0, 25, 3.6, '#2c2824');
        rod(g, f, -19, 0, 16, 9, 0, 31, 9.6, INK); rod(g, f, -19, 0, 16, 9, 0, 31, 8, '#8d9088');
        rod(g, f, -18, -1, 18.6, 8, -1, 32.6, 2, '#c9ccc2');
        rod(g, f, -5, 0, 23.5, -1, 0, 25.6, 8.4, c);
        rod(g, f, 9, 0, 31, 13, 0, 33, 6.4, '#8c2a1c'); rod(g, f, 13, 0, 33, 17, 0, 35, 2.8, '#8c2a1c');
        for (const s of [-1, 1]) rod(g, f, -19, 0, 16, -22, s * 7, 14, 2.4, ID);
      };
      sorted(f, [[-3, 0, rocket], [14, 0, () => { plate(g, f, [9, -8, 16, -8, 20, -4, 20, 4, 16, 8, 9, 8], 10, 9, IS); slab(g, f, 16, 0, 3, 13, 19, 1, '#1d262a', 0.5); }]]);
    }],
    e_apoc: [(g, f, c, fr) => {
      sorted(f, [-1, 1].flatMap((s) => [-12, 12].map((x) => [x, s * 15, () => track1(g, f, x, s * 15, 21, 11, fr)])));
      slab(g, f, 0, 0, 40, 25, 5, 9, IS);
      plate(g, f, [14, -11, 23, -5, 23, 5, 14, 11], 8, 5, IR);
      slab(g, f, -16, 0, 9, 19, 14, 3, ID);
      for (const s of [-1, 1]) rivets(g, f, -14, 10, s * 11, 14.4);
    }, (g, f, c) => {
      const body = () => {
        plate(g, f, [-16, -12, 5, -13, 13, -7, 13, 7, 5, 13, -16, 12], 14, 10, '#6e6450');
        slab(g, f, -8, 0, 5, 25, 24, 1.4, c, 0.5);
        slab(g, f, 0, 5, 8, 8, 24, 3, ID, 4);
        sorted(f, [-1, 1].map((s) => [-8, s * 14, () => { slab(g, f, -8, s * 14, 13, 7, 20, 6, ID, 1); for (const q of [-4, 0, 4]) dot(g, f, -1.4, s * 14 + q * 0.5, 24, 1.4, '#d8432a'); }]));
      };
      behind(f, () => { for (const s of [-6, 6]) barrel(g, f, 10, s, 23, 20, 5.6, '#6d6a62'); }, body);
    }],
    e_teslatank: [(g, f, c, fr) => {
      tracks(g, f, 34, 11, 8, fr); slab(g, f, 0, 0, 31, 18, 4, 7, IS);
      for (const s of [-1, 1]) { slab(g, f, -2, s * 8, 24, 3, 11, 2, IR, 1); rivets(g, f, -11, 9, s * 8, 13.6); }
      slab(g, f, 12, 0, 6, 12, 11, 2, ID);
    }, (g, f, c) => {
      const p = P(f, -3, 0), x = p[0], y = p[1];
      cyl(g, x, y - 11, 9.5, 5, ID); ell(g, x, y - 16, 7, 3.4, c);
      cyl(g, x, y - 16, 3.6, 15, '#9a8f80');
      for (let i = 0; i < 4; i++) { ell(g, x, y - 19 - i * 3.4, 7.6 - i * 0.7, 2.4, INK); ell(g, x, y - 19.6 - i * 3.4, 7 - i * 0.7, 2, '#b8733c'); }
      ball(g, x, y - 35, 5.6, '#a9c4cc'); addGlow(g, x, y - 35, 11, '#4fd8ff', 0.8);
      for (const s of [-1, 1]) { rod(g, f, -6, s * 7, 16, 5, s * 8, 27, 2, MET); dot(g, f, 5, s * 8, 27, 2, '#bff6ff'); }
    }],
    m_transport: [(g, f, c) => {
      slab(g, f, 0, 0, 46, 29, 0, 6, '#1f1e1c', 12);
      plate(g, f, [-21, -12, 13, -12, 22, -6, 22, 6, 13, 12, -21, 12], 6, 4, VS);
      slab(g, f, 2, 0, 22, 15, 10, 0.8, VD);
      for (const s of [-1, 1]) slab(g, f, 0, s * 10.6, 34, 2.4, 10, 3, VL, 0.5);
      sorted(f, [-1, 1].map((s) => [-17, s * 7, () => { orb(g, f, -18, s * 7, 17, 7, VD); const p = P(f, -18, s * 7); ell(g, p[0], p[1] - 17, 5, 5, INK); for (let i = 0; i < 3; i++) line(g, p[0] - Math.cos(i * 1.05) * 5, p[1] - 17 - Math.sin(i * 1.05) * 5, p[0] + Math.cos(i * 1.05) * 5, p[1] - 17 + Math.sin(i * 1.05) * 5, 1, MET); }]));
      slab(g, f, 11, 7, 7, 6, 10, 7, VL); slab(g, f, 13, 7, 2, 4.6, 17, 0.8, GLASS, 0.5);
      for (const s of [-1, 1]) rod(g, f, -8, s * 12, 13.4, 10, s * 12, 13.4, 1.8, c);
    }],
    m_destroyer: [(g, f, c) => {
      hull(g, f, 52, 19, 0, 7, VS);
      sorted(f, [
        [-9, 0, () => { plate(g, f, [-17, -6, 1, -6, 5, 0, 1, 6, -17, 6], 7, 6, VD); slab(g, f, -7, 0, 9, 9, 13, 6, VL); slab(g, f, -4, 0, 2, 9.4, 17, 1.2, GLASS, 0.5); rod(g, f, -9, 0, 19, -10, 0, 34, 1.4, INK); rod(g, f, -9.6, -4, 29, -9.6, 4, 29, 1, INK); dot(g, f, -10, 0, 34, 1.4, '#ff4a32'); }],
        [-22, 0, () => { slab(g, f, -21, 0, 8, 11, 7, 3, VD); dot(g, f, -21, 0, 11, 3, c); }],
        [13, 0, () => behind(f, () => barrel(g, f, 14, 0, 14, 13, 3.2, MET), () => { plate(g, f, [7, -6, 14, -5, 17, 0, 14, 5, 7, 6], 7, 7, VL); slab(g, f, 9, 0, 2, 11.4, 14, 1, c, 0.5); })],
      ]);
    }],
    m_aegis: [(g, f, c) => {
      hull(g, f, 52, 25, 0, 8, VS);
      sorted(f, [
        [-7, 0, () => {
          plate(g, f, [-15, -8, 0, -8, 5, -3, 5, 3, 0, 8, -15, 8], 8, 11, VL);
          slab(g, f, 2, 0, 2.4, 9, 12, 6, '#2b3a44', 0.5); for (const s of [-1, 1]) slab(g, f, -6, s * 8, 9, 1.6, 12, 6, '#2b3a44', 0.5);
          rod(g, f, -8, 0, 19, -8, 0, 33, 2, MET); const p = P(f, -8, 0); ell(g, p[0], p[1] - 34, 7, 3, VD); ell(g, p[0], p[1] - 35, 7, 3, VL);
          slab(g, f, -13, 0, 4, 16.6, 19, 1.4, c, 0.5);
        }],
        ...[12, -21].map((x) => [x, 0, () => { slab(g, f, x, 0, 9, 13, 8, 3, VD); for (const a of [-2.4, 2.4]) for (const b of [-4, 0, 4]) { dot(g, f, x + a, b, 11.4, 1.4, INK); dot(g, f, x + a, b, 11.8, 0.7, '#d8432a'); } }]),
      ]);
    }],
    m_carrier: [(g, f, c) => {
      hull(g, f, 66, 30, 0, 8, VS);
      plate(g, f, [-31, -13, 20, -15, 31, -6, 31, 7, 20, 15, -31, 13], 9, 2, '#3a4148');
      for (let x = -27; x < 24; x += 9) rod(g, f, x, -2, 11.4, x + 5, -2, 11.4, 1.2, '#e8e0c8');
      rod(g, f, -28, 6, 11.4, 22, -11, 11.4, 1, '#d8a828');
      sorted(f, [
        [-14, 7, () => jetShape(g, f, [-4, 7, -17, 2, -15, 7, -17, 12], 13, VL)],
        [8, 7, () => jetShape(g, f, [20, 7, 7, 2, 9, 7, 7, 12], 13, VL)],
        [-6, -11, () => { slab(g, f, -5, -11, 13, 7, 11, 11, VL); slab(g, f, -5, -11, 9, 7.6, 18, 1.6, '#12242c', 0.5); slab(g, f, -5, -11, 3, 7.8, 22, 1.4, c, 0.5); rod(g, f, -8, -11, 24, -8, -11, 36, 1.2, INK); }],
      ]);
    }],
    e_transport: [(g, f, c) => {
      hull(g, f, 46, 30, 0, 5, ID);
      slab(g, f, -1, 0, 34, 21, 5, 1, '#26231f');
      sorted(f, [-1, 1].map((s) => [0, s * 12, () => { slab(g, f, -2, s * 12, 36, 4, 5, 7, IS, 0.5); rivets(g, f, -18, 14, s * 12, 12.6); }]).concat([
        [20, 0, () => { slab(g, f, 20, 0, 3, 22, 5, 9, IR, 0.5); for (const y of [-7, 0, 7]) rod(g, f, 21.6, y, 7, 21.6, y, 13, 1.4, ID); }],
        [-17, 0, () => { slab(g, f, -16, 0, 9, 17, 6, 12, IS); slab(g, f, -13, 0, 2, 13, 16, 1.2, '#ffb45a', 0.5); slab(g, f, -18, 0, 3, 18, 18, 1.6, c, 0.5); rod(g, f, -19, -5, 19, -19, -5, 30, 3.4, ID); }],
      ]));
    }],
    e_sub: [(g, f, c) => {
      hull(g, f, 50, 15, 0, 4, '#4a4640');
      sorted(f, [
        [-22, 0, () => { const p = P(f, -23, 0); poly(g, [p[0] - 3, p[1] - 4, p[0], p[1] - 14, p[0] + 3, p[1] - 4], ID); }],
        [-2, 0, () => { slab(g, f, -3, 0, 15, 8, 4, 10, '#55504a', 3.5); slab(g, f, -3, 0, 5, 8.4, 11, 2, c, 1); rod(g, f, -4, 0, 14, -4, 0, 25, 1.4, MET); rod(g, f, -4, 0, 25, -1, 0, 25, 1.4, MET); rod(g, f, -1, 0, 14, -1, 0, 20, 1, INK); }],
        [15, 0, () => { for (const y of [-2.4, 2.4]) rod(g, f, 6, y, 5.4, 18, y, 5.4, 1.2, INK); rivets(g, f, 7, 18, 0, 5.6); }],
      ]);
    }],
    e_scorpion: [(g, f, c) => {
      hull(g, f, 38, 18, 0, 5, IS);
      plate(g, f, [-12, -6, 1, -6, 4, 0, 1, 6, -12, 6], 5, 6, ID);
      slab(g, f, -12, 0, 6, 11, 11, 5, IR); slab(g, f, -10, 0, 2, 11.4, 14, 1, '#ffb45a', 0.5);
      rod(g, f, -16, 0, 11, -16, 0, 26, 1.4, INK); const p = P(f, -16, 0); poly(g, [p[0], p[1] - 26, p[0] - 9, p[1] - 24, p[0], p[1] - 20], c);
    }, (g, f, c) => { behind(f, () => { for (const s of [-3, 3]) barrel(g, f, 5, s, 14, 17, 2.6, '#6d6a62'); }, () => { slab(g, f, 4, 0, 10, 11, 11, 7, IS, 4); slab(g, f, 1, 0, 3, 11.4, 18, 1, c, 0.5); }); }],
    e_squid: [(g, f, c, fr) => {
      // armoured assault submersible with hydraulic cutting claws
      const snap = fr ? 3 : 0;
      sorted(f, [
        ...[-1, 1].map((s) => [6, s * 11, () => {
          rod(g, f, -3, s * 8, 8, 8, s * 17, 10, 5.4, INK); rod(g, f, -3, s * 8, 8, 8, s * 17, 10, 3.8, IR);
          rod(g, f, 8, s * 17, 10, 20, s * (10 + snap), 7, 4.6, '#6d6a62');
          rod(g, f, 20, s * (10 + snap), 7, 27, s * (4 + snap), 6, 2.4, '#d8d4cc'); rod(g, f, 20, s * (10 + snap), 7, 26, s * (13 + snap), 6, 2, '#d8d4cc');
          dot(g, f, 8, s * 17, 11, 2.6, ID);
        }]),
        [-2, 0, () => { orb(g, f, -5, 0, 9, 12, '#514c43', 9.5); slab(g, f, -6, 0, 5, 17, 15, 2, c, 1); const p = P(f, 5, 0); ell(g, p[0], p[1] - 12, 4.4, 3.6, INK); addGlow(g, p[0], p[1] - 12, 9, '#ff5a1a', 1); ell(g, p[0], p[1] - 12, 2, 1.6, '#ffd2a0'); }],
        [-18, 0, () => { slab(g, f, -19, 0, 7, 9, 3, 6, ID, 3); const p = P(f, -25, 0); ell(g, p[0], p[1] - 6, 2, 6, MET); }],
      ]);
    }],
    e_dreadnought: [(g, f, c) => {
      hull(g, f, 68, 29, 0, 8, '#5a554a');
      sorted(f, [
        [-4, 0, () => { plate(g, f, [-13, -9, 3, -9, 8, -4, 8, 4, 3, 9, -13, 9], 8, 8, IS); slab(g, f, -5, 0, 9, 11, 16, 9, ID); slab(g, f, -2, 0, 2, 11.4, 22, 1.2, '#ffb45a', 0.5); slab(g, f, -9, 0, 3, 12, 25, 1.6, c, 0.5); for (const s of [-3, 3]) { rod(g, f, -11, s, 17, -12, s, 37, 5, INK); rod(g, f, -11, s, 17, -12, s, 37, 3.4, IR); } }],
        ...[18, -23].map((x) => [x, 0, () => { const dir = x > 0 ? 1 : -1; behind(f + (dir < 0 ? Math.PI : 0), () => { for (const s of [-3.6, 3.6]) barrel(g, f, x, s, dir * 14, 15, 3.2, '#6d6a62', false); }, () => { slab(g, f, x, 0, 12, 14, 8, 8, IS, 5); rivets(g, f, x - 3, x + 3, 4, 16.6); }); }]),
        ...[-1, 1].map((s) => [4, s * 11, () => { rod(g, f, 2, s * 10, 9, 12, s * 11, 19, 5, INK); rod(g, f, 2, s * 10, 9, 12, s * 11, 19, 3.6, '#8d9088'); dot(g, f, 12, s * 11, 19, 1.8, '#d8432a'); }]),
      ]);
    }],
    m_jet: [(g, f, c) => {
      jetShape(g, f, [24, 0, 9, -3.5, -12, -20, -15, -18, -10, -5, -16, -4, -16, 4, -10, 5, -15, 18, -12, 20, 9, 3.5], 4, VL);
      jetShape(g, f, [20, 0, 4, -4, -14, -3, -14, 3, 4, 4], 6, VS);
      for (const s of [-1, 1]) { jetShape(g, f, [-1, s * 8, -11, s * 17, -13, s * 15, -9, s * 7], 5, c); const a = P(f, -8, s * 3), b = P(f, -16, s * 6); poly(g, [a[0] - 1, a[1] - 7, b[0], b[1] - 17, a[0] + 3, a[1] - 6], VD); dot(g, f, -16, s * 2.4, 4, 2.4, INK); const p = P(f, -18, s * 2.4); addGlow(g, p[0], p[1] - 4, 6, '#59c8ff', 1); }
      jetShape(g, f, [13, 0, 7, -2.6, 1, 0, 7, 2.6], 8, '#10303c'); rod(g, f, 7, -1, 8.6, 11, -0.4, 8.6, 1, GLASS);
      for (const s of [-1, 1]) rod(g, f, -5, s * 11, 3, 4, s * 11, 3, 1.8, '#d8d4cc');
    }],
    m_eagle: [(g, f, c, fr) => {
      jetShape(g, f, [8, -5, -6, -29, -12, -28, -8, -6, -8, 6, -12, 28, -6, 29, 8, 5], 4, VS);
      for (const s of [-1, 1]) { jetShape(g, f, [-3, s * 20, -7, s * 28, -11, s * 27, -8, s * 19], 5, c); slab(g, f, -3, s * 10, 13, 5, 2, 4, VD, 2); const p = P(f, -11, s * 10); addGlow(g, p[0], p[1] - 4, 7 + fr, '#59c8ff', 1); }
      plate(g, f, [28, 0, 17, -5, -16, -6, -19, 0, -16, 6, 17, 5], 3, 5, VL);
      for (const s of [-1, 1]) { jetShape(g, f, [-10, s * 4, -21, s * 13, -23, s * 11, -18, s * 2], 8, VS); const a = P(f, -12, s * 3); poly(g, [a[0] - 2, a[1] - 8, a[0] - Math.cos(f) * 7, a[1] - 20, a[0] - Math.cos(f) * 4 + 3, a[1] - 8], c); }
      jetShape(g, f, [22, 0, 16, -3, 11, 0, 16, 3], 8.4, '#10303c');
    }],
    e_zeppelin: [(g, f, c) => {
      plate(g, f, [-13, -6, 12, -6, 17, 0, 12, 6, -13, 6], 0, 8, ID);
      for (let x = -9; x <= 9; x += 6) dot(g, f, x, 6.2, 4, 1.4, '#ffb45a');
      behind(f, () => barrel(g, f, 12, 0, 11, 3, 3, MET), () => {});
      for (const s of [-1, 1]) { rod(g, f, 9 * s, 4, 7, 14 * s, 6, 24, 1.4, INK); rod(g, f, -2, s * 6, 6, -2, s * 21, 14, 2.4, ID); orb(g, f, -2, s * 22, 14, 5, IR); }
      const fin = (s) => { const p = P(f, -30, s), q = P(f, -44, s * 2.4); poly(g, [p[0], p[1] - 28, q[0], q[1] - (s ? 30 : 48), q[0], q[1] - (s ? 22 : 24)], s ? ID : c); };
      if (Math.sin(f) >= 0) { fin(0); fin(8); fin(-8); }
      slab(g, f, 0, 0, 66, 32, 20, 8, '#57524a', 16); slab(g, f, 1, 0, 58, 26, 28, 6, '#645e52', 13); slab(g, f, 2, 0, 42, 17, 34, 4, '#726b5c', 8.5);
      for (const x of [-18, -4, 10, 22]) slab(g, f, x, 0, 2.2, x > 15 ? 17 : 27, 34, 4.4, ID, 1);
      slab(g, f, 3, 0, 8, 28, 36, 2.6, c, 1);
      if (Math.sin(f) < 0) { fin(0); fin(8); fin(-8); }
      slab(g, f, 30, 0, 9, 13, 27, 5, IR, 4); rivets(g, f, -20, 20, 7, 38.6);
    }],
  };
  function tracks2(g, f, x, len, gap, wid, fr) { sorted(f, [-1, 1].map((s) => [x, s * gap, () => track1(g, f, x, s * gap, len, wid, fr)])); }
  const BIG = { m_mcv: 1.05, e_mcv: 1.05, e_apoc: 1.05, m_carrier: 1.15, e_dreadnought: 1.15, e_zeppelin: 1.25 };

  // ---------------------------------------------------------------- buildings
  // Each draws around the footprint centre. Concrete pad is drawn first by drawBuilding.
  const CON = '#77736b', DCON = '#4c4944', STL = '#6a7783', STD = '#3c454e', RST = '#80503a', GUNM = '#514c46', OLV = '#5d6044', WD = '#6b4a30';
  function hazard(g, x, y, w, h) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); rect(g, x, y, w, h, '#c9a12a');
    for (let i = -h; i < w + h; i += 8) poly(g, [x + i, y + h, x + i + 4, y + h, x + i + 4 + h, y, x + i + h, y], '#1a1714');
    g.restore();
  }
  function lamp(g, x, y, c) { addGlow(g, x, y, 6, c, 0.9); ell(g, x, y, 1.6, 1.6, shade(c, 0.6)); }
  function slit(g, x, y, w, c) { rect(g, x - w / 2 - 1, y - 2.5, w + 2, 5, INK); rect(g, x - w / 2, y - 1.4, w, 2.8, c || '#ffb04a'); }
  function blast(g, x, y, w, h) { // heavy blast door
    rect(g, x - w / 2 - 3, y - h - 3, w + 6, h + 3, '#2a2622'); rect(g, x - w / 2, y - h, w, h, '#15120f');
    for (let i = y - h + 2; i < y - 1; i += 4) rect(g, x - w / 2 + 1, i, w - 2, 2, '#48423b');
    hazard(g, x - w / 2 - 3, y - h - 7, w + 6, 4);
  }
  function mast(g, x, y, h, c) {
    line(g, x - 5, y, x, y - h, 1.6, '#2a2724'); line(g, x + 5, y, x, y - h, 1.6, '#2a2724');
    for (let i = 1; i < 5; i++) { const k = i / 5; line(g, x - 5 * (1 - k), y - h * k, x + 5 * (1 - k - 0.2), y - h * (k + 0.2), 0.9, '#8a847a'); }
    line(g, x, y - h, x, y - h - 7, 1.2, '#2a2724'); lamp(g, x, y - h - 8, c || '#ff3a22');
  }
  function banner(g, x, y, h, c, wave) {
    line(g, x, y, x, y - h, 2.4, '#1f1b18'); line(g, x - 0.6, y, x - 0.6, y - h, 0.8, '#9a948a');
    const w = wave || 0;
    poly(g, [x, y - h, x + 9, y - h - 1 + w, x + 17, y - h + 1 - w, x + 13, y - h + 6, x + 17, y - h + 11 - w, x + 9, y - h + 9 + w, x, y - h + 10], shade(c, -0.12));
    poly(g, [x, y - h, x + 9, y - h - 1 + w, x + 17, y - h + 1 - w, x, y - h + 4], c);
  }
  function sandbags(g, x, y, rx, ry, a0, a1, n) {
    for (let row = 0; row < 2; row++) for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * (i + row * 0.5) / n, px = x + Math.cos(a) * rx, py = y + Math.sin(a) * ry - row * 4.5;
      ell(g, px, py + 0.8, 6.2, 3.8, '#2a241a'); ell(g, px, py, 5.6, 3.2, row ? '#8d7d58' : '#75674a'); ell(g, px - 1.4, py - 1, 2.6, 1, 'rgba(255,240,200,0.3)');
    }
  }
  function sawRoof(g, x0, y, n, w, h, d, c) {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * w;
      poly(g, [x, y, x + w * 0.15, y - h, x + w, y - h * 0.15, x + w, y], shade(c, -0.4));
      poly(g, [x + w * 0.15, y - h, x + w * 0.15 + 6, y - h - d, x + w + 5, y - h * 0.15 - d, x + w, y - h * 0.15], c);
      poly(g, [x, y, x + w * 0.15, y - h, x + w * 0.15, y - 3], '#8fc8d8');
    }
  }
  function stack(g, x, y, r, h, c, band) { cyl(g, x, y, r, h, c); g.beginPath(); g.ellipse(x, y - h * 0.8, r, r * 0.5, 0, 0, Math.PI); g.lineWidth = 4; g.strokeStyle = band || '#2a2622'; g.stroke(); ell(g, x, y - h, r * 0.66, r * 0.32, INK); }
  function helipad(g, x, y, rx, c) {
    ell(g, x, y, rx, rx * 0.75, '#383a3c'); g.beginPath(); g.ellipse(x, y, rx - 3, rx * 0.75 - 3, 0, 0, TAU); g.lineWidth = 2; g.strokeStyle = '#d8b02c'; g.stroke();
    line(g, x - 4, y - 5, x - 4, y + 5, 2, c); line(g, x + 4, y - 5, x + 4, y + 5, 2, c); line(g, x - 4, y, x + 4, y, 2, c);
  }
  function greeble(g, x, y, w, d, seed, c) {
    for (let i = 0; i < 6; i++) box(g, x + (hash(i, seed) - 0.5) * w, y + (hash(i, seed, 2) - 0.5) * d, 6 + hash(i, seed, 3) * 8, 5 + hash(i, seed, 4) * 5, 2 + hash(i, seed, 5) * 4, c);
  }
  const BD = {
    m_hq(g, c) {
      box(g, 0, 14, 104, 60, 18, STL);
      poly(g, [-40, -10, -26, -44, 18, -44, 34, -10], STD); poly(g, [-40, -10, -26, -44, -6, -44, -14, -10], '#56626d');
      box(g, -6, -14, 46, 26, 22, STL); rect(g, -27, -30, 42, 5, '#0d1c24'); rect(g, -25, -29, 38, 2.4, '#7fe4ff');
      rect(g, -52, 6, 104, 3, c); blast(g, -6, 44, 30, 20); slit(g, -36, 34, 16, '#7fe4ff'); slit(g, 28, 34, 16, '#7fe4ff');
      helipad(g, 34, -26, 16, c); mast(g, -40, -16, 46); banner(g, 47, 40, 48, c);
      greeble(g, 18, 6, 50, 16, 3, STD);
    },
    e_hq(g, c) {
      box(g, 0, 16, 108, 60, 22, CON);
      box(g, -36, -10, 30, 30, 40, GUNM); box(g, 36, -10, 30, 30, 40, GUNM);
      box(g, 0, -6, 48, 34, 34, RST); poly(g, [-28, -58, 0, -76, 28, -58], '#3a332e'); poly(g, [-28, -58, 0, -76, 0, -58], '#5a5048');
      for (const x of [-42, -30, 30, 42]) slit(g, x, -24, 5); slit(g, -8, -28, 8); slit(g, 8, -28, 8);
      blast(g, 0, 46, 34, 26); rect(g, -54, 0, 108, 4, c);
      for (let x = -48; x <= 48; x += 9) ell(g, x, 8, 1.3, 1.3, '#c2b49a');
      poly(g, [-9, -48, 9, -48, 9, -34, 0, -27, -9, -34], c); poly(g, [-5, -44, 0, -34, 5, -44], INK);
      stack(g, -46, -36, 6, 32, '#3f3934'); banner(g, 44, -46, 30, c);
      sandbags(g, -36, 40, 14, 7, 0.3, 2.8, 4); sandbags(g, 36, 40, 14, 7, 0.3, 2.8, 4);
    },
    m_power(g, c) {
      box(g, 0, 16, 68, 38, 8, CON);
      for (const x of [-17, 17]) {
        cyl(g, x, 8, 15, 22, STL, 8); ell(g, x, -14, 11, 5.5, '#0e161c');
        for (let i = 0; i < 4; i++) line(g, x, -14, x + Math.cos(i * TAU / 4 + 0.5) * 10, -14 + Math.sin(i * TAU / 4 + 0.5) * 5, 2, '#77848f');
        rect(g, x - 15, -4, 30, 3, c); lamp(g, x, 4, '#59d8ff');
      }
      box(g, 0, 28, 24, 10, 8, STD); slit(g, 0, 26, 14, '#59d8ff'); line(g, -17, -16, 17, -16, 2.6, '#22272c');
    },
    e_power(g, c) {
      box(g, 0, 14, 70, 42, 12, GUNM);
      stack(g, -20, -4, 9, 40, RST); stack(g, 0, -10, 9, 46, RST);
      cyl(g, 20, 8, 15, 20, '#55524c'); dome(g, 20, -12, 15, 11, '#4a4640'); rect(g, 6, -2, 29, 3, c);
      blast(g, -16, 33, 16, 14); slit(g, 8, 24, 10); line(g, -20, -2, 14, 4, 4, '#2a2622'); hazard(g, -4, 32, 34, 4);
    },
    m_refinery(g, c) {
      box(g, -24, -8, 58, 52, 20, STL); rect(g, -53, 4, 58, 3, c); slit(g, -34, 12, 14, '#7fe4ff'); blast(g, -10, 18, 16, 14);
      for (const x of [-38, -18]) { cyl(g, x, -28, 9, 18, STD); ell(g, x, -46, 6, 3, INK); }
      cyl(g, 30, -12, 19, 38, VL); dome(g, 30, -50, 19, 13, STL); rect(g, 11, -34, 38, 4, c); lamp(g, 30, -64, '#59d8ff');
      line(g, 4, -20, 14, -20, 7, '#2b3238');
      box(g, 18, 42, 62, 30, 3, '#41464b'); hazard(g, -13, 27, 62, 4); hazard(g, -13, 55, 62, 3);
      for (let i = 0; i < 9; i++) poly(g, [-6 + i * 6, 46, -2 + i * 6, 39 - (i % 3) * 3, 3 + i * 6, 46], i & 1 ? '#c99426' : '#f0c04a');
    },
    e_refinery(g, c) {
      box(g, -16, -4, 74, 48, 24, RST); for (let x = -50; x < 20; x += 8) line(g, x, 0, x, 18, 1.4, '#3a241c');
      sawRoof(g, -52, -28, 3, 24, 18, 12, GUNM);
      stack(g, -42, -30, 8, 46, '#4a433d'); stack(g, -22, -38, 6, 34, '#4a433d');
      blast(g, -26, 20, 26, 18); addGlow(g, -26, 16, 18, '#ff7a1a', 0.7); rect(g, -53, -8, 74, 4, c);
      cyl(g, 36, -2, 18, 28, GUNM); dome(g, 36, -30, 18, 9, '#3f3a35'); for (const y of [-6, -18]) { g.beginPath(); g.ellipse(36, y, 18, 9, 0, 0, Math.PI); g.lineWidth = 2.4; g.strokeStyle = '#8a5236'; g.stroke(); }
      line(g, 20, -16, 12, -16, 7, '#2a2622');
      box(g, 18, 42, 62, 30, 3, '#4b433d'); hazard(g, -13, 55, 62, 3);
      for (let i = 0; i < 9; i++) poly(g, [-6 + i * 6, 46, -2 + i * 6, 39 - (i % 3) * 3, 3 + i * 6, 46], i & 1 ? '#c99426' : '#f0c04a');
    },
    m_barracks(g, c) {
      box(g, 0, 8, 68, 44, 16, STL);
      poly(g, [-34, -30, -24, -40, 24, -40, 34, -30, 34, 14, -34, 14], '#4a555f'); poly(g, [-34, -30, -24, -40, 0, -40, 0, 14, -34, 14], '#66737e');
      line(g, 0, -40, 0, 14, 2, '#9fadb8'); rect(g, -34, -12, 68, 5, c);
      blast(g, 0, 30, 18, 16); slit(g, -22, 22, 12, '#7fe4ff'); slit(g, 22, 22, 12, '#7fe4ff');
      mast(g, 26, -20, 24); sandbags(g, -22, 33, 13, 5, 0.4, 2.7, 3); sandbags(g, 22, 33, 13, 5, 0.4, 2.7, 3);
    },
    e_barracks(g, c) {
      box(g, 0, 10, 66, 40, 16, '#6a5442'); for (let y = 16; y < 30; y += 5) line(g, -32, y, 32, y, 1, '#32241a');
      poly(g, [-38, -8, 0, -40, 38, -8, 32, 2, 0, -22, -32, 2], '#3c3a2c'); poly(g, [-38, -8, 0, -40, 0, -22, -32, 2], OLV);
      for (let i = -2; i <= 2; i++) line(g, i * 13, -22 + Math.abs(i) * 8, i * 13, -30 + Math.abs(i) * 11, 1.2, '#2a281e');
      blast(g, 0, 30, 18, 17); slit(g, -22, 22, 10); slit(g, 22, 22, 10);
      poly(g, [-7, -20, 7, -20, 7, -8, 0, -3, -7, -8], c); banner(g, -34, 26, 40, c); stack(g, 24, -20, 4, 18, GUNM);
      sandbags(g, 22, 33, 14, 5, 0.3, 2.8, 4);
    },
    m_factory(g, c) {
      box(g, 0, 2, 108, 70, 30, STL);
      poly(g, [-54, -63, -40, -74, 40, -74, 54, -63, 54, -33, -54, -33], '#46515b');
      for (let x = -42; x <= 30; x += 24) { poly(g, [x, -70, x + 12, -70, x + 16, -37, x + 4, -37], '#5f6c77'); rect(g, x + 6, -66, 5, 24, '#7fe4ff'); }
      blast(g, 0, 36, 58, 34); rect(g, -54, -6, 30, 5, c); rect(g, 24, -6, 30, 5, c);
      slit(g, -41, 16, 14, '#7fe4ff'); slit(g, 41, 16, 14, '#7fe4ff'); stack(g, 44, -40, 6, 26, STD); mast(g, -46, -44, 30);
      lamp(g, -34, 4, '#ffb02a'); lamp(g, 34, 4, '#ffb02a');
    },
    e_factory(g, c) {
      stack(g, -38, -30, 10, 52, RST); stack(g, -18, -38, 8, 36, RST);
      box(g, 0, 4, 110, 68, 28, GUNM);
      sawRoof(g, -55, -30, 4, 26, 24, 24, '#6b5a4a');
      blast(g, 0, 37, 62, 34); addGlow(g, 0, 32, 34, '#ff6a12', 0.55); rect(g, -55, -4, 22, 6, c); rect(g, 33, -4, 22, 6, c);
      for (let x = -52; x <= 52; x += 8) ell(g, x, 6, 1.2, 1.2, '#c2b49a');
      slit(g, -43, 18, 12); slit(g, 43, 18, 12);
      line(g, 46, -18, 46, -58, 5, '#9a7a24'); line(g, 46, -58, 18, -52, 4, '#9a7a24'); line(g, 22, -52, 22, -36, 1.2, INK);
    },
    m_radar(g, c) {
      box(g, 0, 12, 68, 48, 14, STL); rect(g, -34, 18, 68, 4, c); slit(g, -18, 30, 14, '#7fe4ff'); blast(g, 16, 36, 14, 12);
      helipad(g, -20, 0, 13, c); helipad(g, 16, 14, 13, c);
      cyl(g, 10, -10, 9, 24, STD); box(g, 10, -36, 20, 10, 7, VL);
    },
    e_radar(g, c) {
      box(g, 0, 14, 66, 44, 14, CON); rect(g, -33, 18, 66, 4, c); slit(g, -16, 30, 12); blast(g, 14, 36, 14, 12);
      box(g, -18, -4, 24, 18, 14, GUNM); mast(g, -18, -18, 44);
      for (const s of [-1, 1]) line(g, 12 + s * 12, 4, 12 + s * 4, -30, 4, '#2f2a26');
      line(g, 2, -6, 22, -22, 2, '#2f2a26'); line(g, 22, -6, 2, -22, 2, '#2f2a26'); box(g, 12, -28, 22, 14, 7, RST);
    },
    m_tech(g, c) {
      box(g, 0, 8, 110, 60, 18, STL); rect(g, -55, 10, 110, 4, c);
      cyl(g, -24, -8, 28, 12, STD); dome(g, -24, -20, 27, 30, VL);
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(-24, -20, Math.abs(i) * 11 + 1, 30, 0, Math.PI, TAU); g.lineWidth = 0.9; g.strokeStyle = '#2b3440'; g.stroke(); }
      box(g, 28, -2, 40, 30, 24, STD); for (let i = 0; i < 3; i++) slit(g, 28, -28 + i * 8, 30, '#59d8ff');
      blast(g, 6, 38, 20, 16); slit(g, -34, 30, 16, '#7fe4ff'); slit(g, 36, 30, 16, '#7fe4ff'); mast(g, 44, -38, 26);
    },
    e_tech(g, c) {
      box(g, 0, 8, 110, 60, 22, CON);
      box(g, -26, -8, 42, 32, 24, GUNM); dome(g, -26, -32, 19, 17, RST); line(g, -26, -46, -26, -66, 3, '#2a2622');
      for (let i = 0; i < 3; i++) ell(g, -26, -52 - i * 6, 8 - i, 2.6, '#b8733c'); ball(g, -26, -68, 4.4, '#bfe8f0');
      for (const x of [16, 40]) { cyl(g, x, -4, 10, 30, '#4c5448'); ell(g, x, -34, 7, 3.5, '#8aff4a'); addGlow(g, x, -34, 12, '#5aff2a', 0.6); }
      line(g, 16, -20, 40, -20, 4, '#2a2622'); rect(g, -55, 6, 110, 4, c);
      blast(g, 6, 38, 20, 16); slit(g, -34, 28, 14); slit(g, 36, 28, 14); hazard(g, -54, 34, 30, 4);
    },
    m_depot(g, c) {
      box(g, 0, 4, 110, 100, 4, '#565b60');
      rect(g, -36, -30, 72, 68, '#34383c'); hazard(g, -40, -34, 80, 4); hazard(g, -40, 38, 80, 4);
      for (const x of [-28, 22]) rect(g, x, -30, 6, 68, '#1b1d1f');
      for (let i = -22; i < 30; i += 8) line(g, -20, i, 20, i, 1.2, '#60676e');
      rect(g, -36, 0, 72, 3, c);
      for (const [x, y] of [[-46, -26], [46, -26], [-46, 40], [46, 40]]) { box(g, x, y, 9, 9, 22, STL); lamp(g, x, y - 26, '#ffb02a'); }
      line(g, -46, -44, 46, -44, 5, STD); line(g, 0, -44, 0, -24, 1.4, INK); box(g, 0, -20, 10, 6, 4, VL);
    },
    e_depot(g, c) {
      box(g, 0, 4, 110, 100, 4, '#57514a');
      ell(g, 0, 6, 38, 29, '#2c2824'); for (let i = 0; i < 12; i++) line(g, 0, 6, Math.cos(i * TAU / 12) * 34, 6 + Math.sin(i * TAU / 12) * 25, 1.2, '#57504a');
      ell(g, 0, 6, 12, 9, c);
      hazard(g, -52, 46, 104, 5);
      box(g, 36, -26, 30, 20, 20, RST); slit(g, 36, -26, 18);
      cyl(g, -40, -14, 7, 46, '#7a6424'); line(g, -40, -60, 6, -50, 7, '#a8862a'); line(g, 4, -50, 4, -20, 1.6, INK);
      g.beginPath(); g.arc(4, -16, 4.5, -0.6, 3.6); g.lineWidth = 3; g.strokeStyle = '#9a948a'; g.stroke();
      for (let i = 0; i < 4; i++) cyl(g, -42 + i * 9, 36 - (i & 1) * 6, 4.4, 10, i & 1 ? OLV : '#7a3a26');
    },
    m_shipyard(g, c) {
      box(g, 0, -28, 108, 32, 10, CON); box(g, -46, 14, 14, 58, 8, CON); box(g, 46, 14, 14, 58, 8, CON);
      hazard(g, -39, -22, 78, 4); rect(g, -53, 0, 14, 4, c); rect(g, 39, 0, 14, 4, c);
      box(g, -28, -34, 40, 24, 24, STL); slit(g, -28, -40, 28, '#7fe4ff'); rect(g, -48, -30, 40, 3, c);
      for (const x of [14, 42]) box(g, x, -30, 8, 8, 34, STD); box(g, 28, -34, 44, 8, 6, VL); line(g, 28, -66, 28, -34, 1.4, INK);
      mast(g, -44, -58, 22); for (const y of [-6, 14, 34]) { lamp(g, -40, y, '#ffb02a'); lamp(g, 40, y, '#ffb02a'); }
    },
    e_shipyard(g, c) {
      box(g, 0, -28, 108, 34, 12, '#605850'); box(g, -45, 14, 17, 60, 10, '#605850'); box(g, 45, 14, 17, 60, 10, '#605850');
      for (let y = -8; y < 40; y += 10) { line(g, -52, y, -38, y, 1.4, '#2a2622'); line(g, 38, y, 52, y, 1.4, '#2a2622'); }
      box(g, -26, -34, 42, 26, 28, RST); sawRoof(g, -47, -74, 2, 21, 12, 8, GUNM); blast(g, -26, -22, 16, 12);
      cyl(g, 30, -28, 7, 46, '#7a6424'); line(g, 30, -74, 2, -58, 6, '#a8862a'); line(g, 4, -58, 4, -20, 1.6, INK);
      line(g, 4, -20, 4, -8, 5, '#3a3530'); banner(g, 44, -30, 40, c); stack(g, 14, -38, 5, 20, GUNM);
    },
    m_turret(g, c) { box(g, 0, 6, 34, 26, 7, CON, 6); cyl(g, 0, 0, 13, 6, STD); rect(g, -14, 10, 28, 3, c); },
    e_turret(g, c) { ell(g, 0, 5, 19, 13, '#3a332a'); sandbags(g, 0, 4, 16, 11, 0, TAU, 11); cyl(g, 0, 0, 9, 7, GUNM); ell(g, 0, -7, 6, 3, c); },
    m_aa(g, c) { box(g, 0, 7, 34, 26, 9, CON); hazard(g, -17, 15, 34, 4); cyl(g, 0, -4, 8, 14, STL); rect(g, -8, -12, 16, 3, c); },
    e_aa(g, c) { box(g, 0, 8, 34, 26, 8, GUNM); for (const [x, y] of [[-13, -2], [13, -2], [-13, 14], [13, 14]]) ell(g, x, y - 2, 2, 2, '#c2b49a'); cyl(g, 0, 0, 11, 12, RST); rect(g, -11, -6, 22, 3, c); },
    m_prism(g, c) {
      box(g, 0, 8, 32, 24, 8, CON); rect(g, -16, 12, 32, 3, c);
      poly(g, [-10, 2, -5, -34, 5, -34, 10, 2], STD); poly(g, [-10, 2, -5, -34, 0, -34, 0, 2], STL);
      for (let i = 0; i < 3; i++) rect(g, -8 + i * 1.3, -8 - i * 9, 16 - i * 2.6, 2.4, '#59d8ff');
      for (const s of [-1, 1]) poly(g, [s * 4, -34, s * 11, -44, s * 8, -58, s * 4, -50], VL);
      const gr = ['#eaffff', '#6fe6ff']; poly(g, [0, -58, 6, -47, 0, -36, -6, -47], gr[1]); poly(g, [0, -58, 0, -36, -6, -47], gr[0]);
    },
    e_tesla(g, c) {
      box(g, 0, 8, 32, 24, 8, GUNM); hazard(g, -16, 13, 32, 4); cyl(g, 0, 0, 11, 9, RST); ell(g, 0, -9, 9, 4, c);
      cyl(g, 0, -9, 4, 34, '#8a8074');
      for (let i = 0; i < 5; i++) { ell(g, 0, -14 - i * 6, 11 - i * 1.1, 3.6, INK); ell(g, 0, -15 - i * 6, 10.4 - i * 1.1, 3, '#b8733c'); }
      ball(g, 0, -48, 8, '#a9c4cc');
      for (const s of [-1, 1]) { line(g, s * 13, 4, s * 9, -24, 2.4, '#2a2622'); ell(g, s * 9, -25, 2.4, 2.4, '#bfe8f0'); }
    },
    e_bunker(g, c) {
      ell(g, 0, 8, 40, 32, '#37302a');
      poly(g, [-34, 26, -28, -4, -16, -20, 16, -20, 28, -4, 34, 26], DCON);
      poly(g, [-28, -4, -16, -20, 16, -20, 28, -4], CON); poly(g, [-16, -20, -10, -25, 10, -25, 16, -20], '#8d887e');
      for (const x of [-18, 0, 18]) slit(g, x, 6, 11, '#2a1c12');
      rect(g, -30, 14, 60, 4, c); sandbags(g, 0, 22, 34, 12, 0.15, 3.0, 9); banner(g, 14, -20, 22, c);
    },
    e_reactor(g, c) {
      box(g, 0, 12, 108, 82, 10, CON); hazard(g, -54, 38, 108, 6);
      cyl(g, -30, -4, 17, 42, '#77726a', 9); ell(g, -30, -46, 13, 6.5, INK);
      cyl(g, 30, -4, 17, 42, '#77726a', 9); ell(g, 30, -46, 13, 6.5, INK);
      box(g, 0, 20, 46, 32, 20, GUNM); dome(g, 0, -4, 20, 24, RST);
      ell(g, 0, -12, 7, 7, '#ffcf3a'); for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * TAU / 3; poly(g, [0, -12, Math.cos(a - 0.45) * 7, -12 + Math.sin(a - 0.45) * 7, Math.cos(a + 0.45) * 7, -12 + Math.sin(a + 0.45) * 7], INK); }
      line(g, -20, 8, -36, 4, 6, '#2a2622'); line(g, 20, 8, 36, 4, 6, '#2a2622'); rect(g, -23, 18, 46, 4, c); slit(g, 0, 30, 24, '#8aff4a');
    },
    e_vats(g, c) {
      box(g, 0, 6, 72, 104, 12, GUNM);
      for (const y of [-18, 30]) { cyl(g, 0, y, 26, 24, '#46493c', 14); ell(g, 0, y - 24, 22, 11.5, '#5a7a2a'); addGlow(g, 0, y - 24, 24, '#7aff2a', 0.5); ell(g, -6, y - 25, 5, 2.6, '#b8ff7a'); rect(g, -26, y - 10, 52, 4, c); for (let x = -20; x <= 20; x += 10) ell(g, x, y + 6, 1.2, 1.2, '#c2b49a'); }
      line(g, 30, -36, 30, 30, 6, '#77726a'); line(g, 18, -40, 30, -34, 5, '#77726a'); line(g, 18, 8, 30, 14, 5, '#77726a'); hazard(g, -36, 52, 72, 5); banner(g, -30, -36, 26, c);
    },
    m_extractor(g, c) {
      box(g, -8, 6, 94, 78, 18, STL); rect(g, -55, 26, 94, 4, c);
      cyl(g, -24, -14, 20, 28, STD); dome(g, -24, -42, 20, 10, VL);
      box(g, 26, 18, 52, 26, 10, '#41464b'); hazard(g, 0, 30, 52, 4);
      for (let i = 0; i < 4; i++) { const x = 8 + i * 12; poly(g, [x, -6, x + 5, 4, x, 11, x - 5, 4], i & 1 ? '#3fd8e8' : '#d84ac8'); poly(g, [x, -6, x, 11, x - 5, 4], i & 1 ? '#c9fbff' : '#ffb0f0'); }
      line(g, 4, -40, 44, -30, 5, '#9a7a24'); line(g, 44, -30, 44, -6, 3, '#2a2724'); slit(g, -36, 30, 14, '#7fe4ff'); mast(g, -46, -16, 30);
    },
    m_cloud(g, c) {
      box(g, 0, 8, 66, 50, 14, STL); rect(g, -33, 18, 66, 4, c);
      for (const x of [-16, 16]) { cyl(g, x, -6, 13, 20, STD); ell(g, x, -26, 10, 5, '#0e161c'); line(g, x - 8, -26, x + 8, -26, 1.4, '#77848f'); line(g, x, -30, x, -22, 1.4, '#77848f'); }
      box(g, 0, 20, 24, 14, 10, VL); slit(g, 0, 18, 14, '#7fe4ff'); mast(g, 0, -12, 34, '#59d8ff');
    },
    m_super_blink(g, c) {
      box(g, 0, 8, 106, 86, 12, STL); ell(g, 0, 4, 38, 26, STD); ell(g, 0, 4, 28, 19, '#101824');
      for (const x of [-40, 40]) { box(g, x, 6, 16, 20, 40, STD); rect(g, x - 8, -20, 16, 4, c); lamp(g, x, -46, '#c06aff'); }
      g.beginPath(); g.ellipse(0, -28, 36, 40, 0, Math.PI * 0.92, Math.PI * 2.08); g.lineWidth = 10; g.strokeStyle = STD; g.stroke(); g.lineWidth = 6; g.strokeStyle = VL; g.stroke(); g.lineWidth = 1.6; g.strokeStyle = '#d59aff'; g.stroke();
      for (let i = 0; i < 5; i++) { const a = Math.PI + (i + 0.5) * Math.PI / 5; ell(g, Math.cos(a) * 36, -28 + Math.sin(a) * 40, 4, 4, STD); }
      hazard(g, -53, 44, 106, 5);
    },
    m_super_storm(g, c) {
      box(g, 0, 8, 106, 86, 14, STL); cyl(g, 0, 16, 34, 14, STD); rect(g, -34, 6, 68, 4, c);
      cyl(g, 0, 0, 14, 30, VL);
      for (const [x, y] of [[-38, -10], [38, -10], [-38, 36], [38, 36]]) { line(g, x, y, x, y - 34, 4, '#2a3036'); for (let i = 0; i < 3; i++) ell(g, x, y - 18 - i * 6, 6, 2.2, '#8a9aa8'); lamp(g, x, y - 36, '#8fa8ff'); line(g, x, y - 8, 0, -16, 1.4, '#22272c'); }
      line(g, 0, -30, 0, -68, 5, STD); for (let i = 0; i < 4; i++) ell(g, 0, -38 - i * 8, 14 - i * 2.4, 4 - i * 0.5, i & 1 ? VL : '#59d8ff'); ball(g, 0, -70, 6, '#cfd8ff');
    },
    e_super_shield(g, c) {
      box(g, 0, 10, 106, 84, 14, CON); rect(g, -53, 34, 106, 5, c);
      for (const [x, y] of [[-40, -18], [40, -18], [-40, 34], [40, 34]]) { box(g, x, y, 15, 15, 16, RST); poly(g, [x - 5, y - 24, x, y - 44, x + 5, y - 24], GUNM); lamp(g, x, y - 44, '#ffb02a'); }
      cyl(g, 0, 18, 30, 12, GUNM); dome(g, 0, 6, 27, 40, '#b0701c');
      g.strokeStyle = 'rgba(40,20,5,0.75)'; g.lineWidth = 2;
      for (const k of [8, 19]) { g.beginPath(); g.ellipse(0, 6, k, 40, 0, Math.PI, TAU); g.stroke(); }
      for (const y of [-10, -24]) { g.beginPath(); g.ellipse(0, y, y < -16 ? 21 : 26, 6, 0, 0, Math.PI); g.stroke(); }
      lamp(g, 0, -36, '#ffcf4a');
    },
    e_super_comet(g, c) {
      box(g, 0, 8, 106, 86, 14, CON); ell(g, 0, -2, 38, 27, '#3a352f'); ell(g, 0, -2, 30, 21, '#0e0b09');
      poly(g, [-38, -6, -56, -38, -32, -44, -22, -22], GUNM); poly(g, [38, -6, 56, -38, 32, -44, 22, -22], '#3f3a35');
      line(g, -38, -8, -52, -36, 3, c); line(g, 38, -8, 52, -36, 3, c);
      cyl(g, 0, 4, 12, 46, '#a4a89c'); rect(g, -12, -20, 24, 5, c); rect(g, -12, -34, 24, 3, '#c9a12a');
      poly(g, [-12, -42, -8, -58, 0, -70, 8, -58, 12, -42], '#8c2a1c'); poly(g, [-12, -42, -8, -58, 0, -70, 0, -42], '#b84a32');
      for (const s of [-1, 1]) line(g, s * 30, 8, s * 14, -26, 4, '#7a6424');
      hazard(g, -53, 36, 106, 7); box(g, 36, 28, 20, 14, 10, RST); slit(g, 36, 28, 12);
    },
    n_house(g) {
      box(g, 4, 12, 58, 38, 24, '#8d8272');
      poly(g, [-28, -12, -14, -38, 10, -37, 4, -26, 16, -30, 26, -36, 37, -12], '#5c3a30'); poly(g, [-28, -12, -14, -38, 0, -37, -2, -12], '#74483a');
      poly(g, [5, -26, 16, -30, 14, -18, 8, -16], '#17120e'); box(g, 20, -20, 9, 8, 20, '#6e4638');
      rect(g, -2, 12, 13, 19, '#1c1510'); line(g, -2, 13, 11, 30, 2, WD);
      for (const x of [-16, 24]) { rect(g, x - 6, 8, 12, 12, '#15110e'); line(g, x - 6, 9, x + 6, 19, 2, WD); line(g, x - 6, 18, x + 6, 11, 2, WD); }
      line(g, -20, -6, -12, 4, 1, '#3f382f'); line(g, -12, 4, -16, 14, 1, '#3f382f');
      for (let i = 0; i < 9; i++) box(g, -28 + hash(i, 3) * 22, 28 + hash(i, 4) * 6, 5 + hash(i, 5) * 5, 4, 2 + hash(i, 6) * 3, i & 1 ? '#6e665a' : '#73483a');
    },
    n_well(g, c) {
      box(g, 0, 12, 68, 46, 4, DCON);
      cyl(g, -18, 4, 14, 22, '#6a5a48'); dome(g, -18, -18, 14, 6, '#57493a'); cyl(g, 22, 16, 9, 14, RST);
      for (const s of [-1, 1]) line(g, 14 + s * 13, 8, 14 + s * 3, -48, 3, '#2f2a26');
      for (let i = 0; i < 4; i++) { const y = -4 - i * 11, w = 11 - i * 2.2; line(g, 14 - w, y, 14 + w, y - 9, 1.2, '#57504a'); line(g, 14 + w, y, 14 - w, y - 9, 1.2, '#57504a'); }
      box(g, 14, -48, 12, 7, 5, c); line(g, 14, -20, 22, 14, 2, INK); hazard(g, -30, 30, 60, 4);
    },
    n_hospital(g, c) {
      box(g, 0, 8, 68, 50, 28, '#b9b4a8'); rect(g, -34, 12, 68, 4, c);
      box(g, 0, -28, 30, 20, 8, '#c9c4b8'); rect(g, -3.5, -46, 7, 18, '#a81f18'); rect(g, -9, -40.5, 18, 7, '#a81f18');
      blast(g, 0, 33, 16, 16); for (const x of [-23, 23]) { rect(g, x - 6, 18, 12, 10, '#1a2226'); line(g, x - 5, 19, x + 4, 27, 1, '#8fb8c8'); }
      sandbags(g, -22, 36, 13, 5, 0.3, 2.8, 3); sandbags(g, 22, 36, 13, 5, 0.3, 2.8, 3); poly(g, [-34, -26, -20, -26, -26, -16, -34, -18], '#57504a');
    },
    n_tower(g, c) {
      for (let i = 0; i < 10; i++) box(g, -30 + hash(i, 9) * 60, 22 + hash(i, 10) * 12, 7, 5, 3, '#6e665a');
      poly(g, [-21, 28, -13, -36, 13, -36, 21, 28], '#716a5e'); poly(g, [-21, 28, -13, -36, -2, -36, -5, 30], '#948c7e');
      for (let y = -24; y < 26; y += 9) line(g, -18, y, 18, y, 0.8, '#3f382f');
      rect(g, -6, 12, 12, 17, '#15110e'); slit(g, 0, -8, 8); slit(g, 0, -24, 8);
      box(g, 0, -34, 34, 18, 10, '#57504a'); rect(g, -15, -46, 30, 5, '#15110e'); poly(g, [-20, -52, 0, -64, 14, -54, 6, -56, 2, -52], '#5c3a30'); banner(g, 14, -50, 20, c);
    },
    n_airport(g, c) {
      box(g, 0, 4, 112, 102, 3, '#55524c');
      poly(g, [-52, 2, 20, -8, 24, 42, -48, 50], '#383736'); for (let i = 0; i < 5; i++) line(g, -40 + i * 13, 25 - i * 1.8, -33 + i * 13, 24 - i * 1.8, 2.4, '#d8d0b0');
      helipad(g, 34, 28, 15, c);
      box(g, -24, -26, 48, 24, 16, OLV); dome(g, -24, -42, 24, 20, '#6b6e50'); blast(g, -24, -14, 26, 16);
      box(g, 34, -24, 16, 16, 34, CON); box(g, 34, -58, 22, 18, 8, '#3a4a52'); slit(g, 34, -58, 16, '#8fd8e8'); mast(g, 34, -74, 16);
      line(g, 4, -6, 4, -32, 1.6, '#2a2724'); poly(g, [4, -32, 18, -29, 18, -26, 4, -23], '#c85a20');
    },
  };
  // rotating heads of defensive buildings
  const TUR = {
    m_turret: (g, f, c) => behind(f, () => { barrel(g, f, 3, -2.6, 17, 15, 2.6, MET); barrel(g, f, 3, 2.6, 17, 15, 2.6, MET); }, () => { plate(g, f, [-9, -8, 3, -8, 9, -3, 9, 3, 3, 8, -9, 8], 9, 9, VL); slab(g, f, -5, 0, 3, 16.4, 18, 1.2, c, 0.5); dot(g, f, 2, -5, 19, 1.5, GLASS); }),
    e_turret: (g, f, c) => behind(f, () => { barrel(g, f, 3, 0, 18, 14, 3.4, '#6d6a62'); rod(g, f, 2, 5, 12, -4, 6, 8, 4, '#b08a30'); }, () => { slab(g, f, -2, 0, 9, 10, 8, 8, GUNM, 4); slab(g, f, 4, 0, 2.4, 17, 9, 11, '#6e6450', 0.5); slab(g, f, 4, 0, 2.6, 17.4, 17, 1.4, c, 0.5); }),
    m_aa: (g, f, c) => { sorted(f, [-1, 1].map((s) => [0, s * 9, () => { slab(g, f, 0, s * 9, 18, 9, 22, 8, STL, 1); for (const q of [-2, 2]) { rod(g, f, 7, s * 9 + q, 28, 13, s * 9 + q, 30, 3, '#d8d4cc'); dot(g, f, 13, s * 9 + q, 30, 1.6, '#d8432a'); } slab(g, f, -6, s * 9, 3, 9.4, 30, 1, c, 0.5); }])); slab(g, f, 0, 0, 8, 8, 22, 9, STD, 3); dot(g, f, 4, 0, 32, 2.4, GLASS); },
    e_aa: (g, f, c) => behind(f, () => { for (const s of [-5, 0, 5]) barrel(g, f, 2, s, 20, 24 + (s ? 0 : 5), 3, '#6d6a62'); }, () => { slab(g, f, -4, 0, 13, 17, 14, 11, GUNM, 4); slab(g, f, -8, 0, 4, 17.4, 25, 1.4, c, 0.5); orb(g, f, -5, 9, 22, 4.4, ID); }),
  };
  const bHeight = (d) => (d.role === 'wall' ? 26 : d.size[0] === 1 ? 64 : 92);

  function pad(g, W, H, c, def) {
    if (def.water) return;
    const base = def.faction === 'neutral' ? '#5b5347' : def.faction === 'ember' ? '#564c43' : '#545a5e';
    const i = 1.5;
    frr(g, -W / 2 + i, -H / 2 + i + 4, W - i * 2, H - i * 2, 4, '#1d1a17');
    frr(g, -W / 2 + i, -H / 2 + i, W - i * 2, H - i * 2, 4, base);
    for (let k = 0; k < W * H / 120; k++) rect(g, -W / 2 + 4 + hash(k, W, 1) * (W - 8), -H / 2 + 4 + hash(k, H, 2) * (H - 8), 1.5 + hash(k, 3) * 2, 1.2, hash(k, 4) < 0.5 ? 'rgba(0,0,0,0.28)' : 'rgba(255,240,210,0.13)');
    for (let x = -W / 2 + T; x < W / 2 - 4; x += T) line(g, x, -H / 2 + 3, x, H / 2 - 3, 0.8, 'rgba(0,0,0,0.3)');
    for (let y = -H / 2 + T; y < H / 2 - 4; y += T) line(g, -W / 2 + 3, y, W / 2 - 3, y, 0.8, 'rgba(0,0,0,0.3)');
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = sx * (W / 2 - 4), y = sy * (H / 2 - 4);
      line(g, x, y, x - sx * 9, y, 2.4, c); line(g, x, y, x, y - sy * 9, 2.4, c);
    }
  }
  function wall(g, type, c, mask) {
    const iron = type === 'e_wall';
    const col = iron ? '#6e5a4a' : '#7b7e80';
    const piece = (x, y, w, d) => {
      box(g, x, y, w, d, 15, col, 1);
      if (iron) { for (let i = -w / 2 + 3; i < w / 2 - 1; i += 6) ell(g, x + i, y + d / 2 - 8, 1.1, 1.1, '#c2a88a'); line(g, x - w / 2 + 1, y + d / 2 - 12, x + w / 2 - 1, y + d / 2 - 12, 1.2, '#35261c'); }
      else line(g, x - w / 2 + 1, y + d / 2 - 7, x + w / 2 - 1, y + d / 2 - 7, 1, '#2e3032');
    };
    if (mask & 1) piece(0, -12, 14, 18);
    if (mask & 8) piece(-12, 0, 18, 14);
    if (mask & 2) piece(12, 0, 18, 14);
    piece(0, 0, 22, 20);
    if (mask & 4) piece(0, 12, 14, 18);
    rect(g, -6, -20, 12, 4, c);
    for (let i = 0; i < 7; i++) { const x = -10 + i * 3.4; g.beginPath(); g.ellipse(x, -24, 3, 3.4, 0.5, 0, TAU); g.lineWidth = 0.9; g.strokeStyle = '#2c2925'; g.stroke(); }
  }
  // full static building art (no ground shadow)
  function drawBuilding(g, type, c, mask) {
    const d = MC.DEFS[type]; if (!d) return;
    const W = d.size[0] * T, H = d.size[1] * T;
    if (d.role === 'wall') { wall(g, type, c, mask || 0); return; }
    pad(g, W, H, c, d);
    if (BD[type]) BD[type](g, c, W, H);
    else { box(g, 0, H * 0.1, W * 0.7, H * 0.6, 24, CON); rect(g, -W * 0.35, H * 0.1, W * 0.7, 4, c); }
  }

  // live building animation
  const smokeB = '#24201e', smokeG = '#8d8a86';
  const ANIM = {
    m_hq: (g, t) => { g.save(); g.translate(-40, -68); line(g, -Math.cos(t * 2) * 8, -Math.sin(t * 2) * 3, Math.cos(t * 2) * 8, Math.sin(t * 2) * 3, 2.4, '#9fadb8'); g.restore(); lamp(g, 34, -40, (t * 2 | 0) & 1 ? '#59d8ff' : '#1a4a5a'); },
    e_hq: (g, t) => { puffs(g, -46, -68, t, smokeB, 4, 40, 6); addGlow(g, 0, 36, 20, '#ff7a1a', 0.35 + Math.sin(t * 5) * 0.12); },
    m_power: (g, t) => { for (const x of [-17, 17]) { for (let i = 0; i < 4; i++) { const a = t * 7 + i * TAU / 4; line(g, x, -14, x + Math.cos(a) * 10, -14 + Math.sin(a) * 5, 2.4, '#9fadb8'); } addGlow(g, x, 4, 12, '#59d8ff', 0.4 + Math.sin(t * 6 + x) * 0.2); } },
    e_power: (g, t) => { puffs(g, -20, -46, t, smokeB, 5, 46, 7); puffs(g, 0, -58, t + 0.5, smokeB, 5, 46, 7); addGlow(g, -16, 26, 16, '#ff6a12', 0.45 + Math.sin(t * 9) * 0.2); },
    m_refinery: (g, t) => { puffs(g, -38, -48, t, smokeG, 3, 30, 4); puffs(g, -18, -48, t + 0.3, smokeG, 3, 30, 4); },
    e_refinery: (g, t) => { puffs(g, -42, -78, t, smokeB, 5, 46, 8); puffs(g, -22, -74, t + 0.4, smokeB, 4, 36, 6); addGlow(g, -26, 16, 18, '#ff7a1a', 0.3 + Math.sin(t * 8) * 0.2); },
    e_barracks: (g, t) => { puffs(g, 24, -40, t, smokeG, 3, 26, 3.5); },
    m_factory: (g, t) => { puffs(g, 44, -68, t, smokeG, 3, 30, 5); },
    e_factory: (g, t) => { puffs(g, -38, -84, t, smokeB, 5, 52, 10); puffs(g, -18, -76, t + 0.5, smokeB, 4, 40, 8); if (hash((t * 14) | 0, 3) > 0.6) addGlow(g, 10, 30, 12, '#ffd27a', 1); },
    m_radar: (g, t) => { const s = Math.cos(t * 1.6); ell(g, 10, -52, Math.abs(s) * 16 + 2, 13, s > 0 ? '#aab8c4' : '#59666f', -0.25); ell(g, 10, -52, Math.abs(s) * 11 + 1, 9, s > 0 ? '#7d8c99' : '#3f4a52', -0.25); line(g, 10, -52, 10 + Math.sin(t * 1.6) * 12, -55, 1.6, INK); lamp(g, 10 + Math.sin(t * 1.6) * 12, -55, '#59d8ff'); },
    e_radar: (g, t) => { const a = t * 1.3, x = Math.cos(a) * 24, y = Math.sin(a) * 6; poly(g, [12 - x, -48 - y, 12 + x, -48 + y, 12 + x * 0.7, -38 + y, 12 - x * 0.7, -38 - y], '#3a332c'); for (let i = -3; i <= 3; i++) line(g, 12 + x * i / 3.4, -48 + y * i / 3.4, 12 + x * i / 4.4, -38 + y * i / 3.4, 1, '#a89878'); line(g, 12, -34, 12, -48, 3, '#2a2622'); },
    m_tech: (g, t) => { addGlow(g, -24, -44, 20, '#59d8ff', 0.2 + Math.sin(t * 2) * 0.12); for (let i = 0; i < 3; i++) lamp(g, 16 + i * 12, -44, ((t * 3 | 0) % 3) === i ? '#59ffb0' : '#1a4a3a'); },
    e_tech: (g, t) => { addGlow(g, -26, -68, 13, '#4fd8ff', 0.5 + Math.sin(t * 6) * 0.3); if (hash((t * 8) | 0, 5) > 0.6) { zigzag(g, -26, -68, -26 + (hash((t * 8) | 0, 2) - 0.5) * 36, -44, (t * 16) | 0, 5); g.lineWidth = 1.3; g.strokeStyle = '#e0fbff'; g.stroke(); } puffs(g, 16, -36, t, '#5a7a3a', 3, 22, 4); },
    m_turret: null,
    m_prism: (g, t) => { addGlow(g, 0, -47, 18, '#59d8ff', 0.45 + Math.sin(t * 3) * 0.2); },
    e_tesla: (g, t) => { addGlow(g, 0, -48, 18, '#4fd8ff', 0.4 + Math.sin(t * 9) * 0.25); if (hash((t * 7) | 0, 9) > 0.55) { zigzag(g, 0, -48, (hash((t * 7) | 0, 2) - 0.5) * 34, -16, (t * 20) | 0, 6); g.lineWidth = 1.3; g.strokeStyle = '#e0fbff'; g.stroke(); } },
    e_reactor: (g, t) => { puffs(g, -30, -48, t, '#b8b4ac', 5, 50, 10); puffs(g, 30, -48, t + 0.45, '#b8b4ac', 5, 50, 10); addGlow(g, 0, 28, 24, '#7aff2a', 0.3 + Math.pow(Math.max(0, Math.sin(t * 3)), 4) * 0.5); },
    e_vats: (g, t) => { for (const y of [-42, 6]) puffs(g, 0, y, t + y, '#6a9a3a', 3, 22, 5); },
    m_extractor: (g, t) => { addGlow(g, 26, 2, 30, '#59d8ff', 0.2 + Math.sin(t * 3) * 0.15); const x = 24 + Math.sin(t * 1.4) * 18; box(g, x, -24 + Math.sin(t * 1.4) * 4, 8, 6, 4, VL); },
    m_cloud: (g, t) => { for (const x of [-16, 16]) puffs(g, x, -28, t + x, '#9aa4ac', 5, 34, 10); },
    m_super_blink: (g, t, c, e, charge) => { for (let i = 0; i < 6; i++) { const a = t * 1.8 + i * TAU / 6; addGlow(g, Math.cos(a) * 24, 4 + Math.sin(a) * 16, 8, '#c06aff', 0.3 + charge * 0.7); } addGlow(g, 0, -28, 14 + charge * 26, '#a04aff', charge * 0.8); },
    m_super_storm: (g, t, c, e, charge) => { addGlow(g, 0, -70, 16 + charge * 24, '#8fa8ff', charge * 0.85); if (hash((t * 7) | 0, 11) > 0.92 - charge * 0.55) { zigzag(g, 0, -68, (hash((t * 7) | 0, 3) - 0.5) * 80, -30, (t * 14) | 0, 7); g.lineWidth = 2; g.strokeStyle = '#e8eeff'; g.stroke(); } },
    e_super_shield: (g, t, c, e, charge) => { addGlow(g, 0, -12, 30 + charge * 22, '#ff9a1a', charge * (0.45 + Math.sin(t * 3) * 0.15)); },
    e_super_comet: (g, t, c, e, charge) => { puffs(g, -18, 2, t, smokeG, 3, 22, 6); puffs(g, 18, 2, t + 0.5, smokeG, 3, 22, 6); addGlow(g, 0, -70, 8 + charge * 12, '#ff3a22', charge * (0.6 + Math.sin(t * 8) * 0.4)); for (const s of [-1, 1]) lamp(g, s * 50, -38, ((t * (1 + charge * 4) | 0) & 1) ? '#ff3a22' : '#5a1a12'); },
    n_house: (g, t) => { puffs(g, 20, -40, t, smokeB, 3, 26, 4); },
    n_well: (g, t) => { addGlow(g, 14, -54, 10, '#ff8a1a', 0.8 + Math.sin(t * 17) * 0.2); puffs(g, 14, -60, t, smokeB, 3, 30, 4); },
    n_tower: (g, t) => { addGlow(g, Math.cos(t * 1.2) * 16, -43, 9, '#fff0c0', 0.8); },
  };

  // ---------------------------------------------------------------- scenery
  const themeOf = (map) => {
    const s = String((map && map.theme) || '').toLowerCase();
    if (/snow|winter|frost|ice/.test(s)) return { grass: '#98a3a6', g2: '#b3bdbf', g3: '#7f898c', tuft: '#5c6464', sand: '#8d8a84', water: '#2f4a58', deep: '#1f3442', road: '#4d4c4e', rock: '#6b7078', leaf: ['#2f4038', '#3f5248', '#b8c4c6'] };
    if (/desert|sand|dune|canyon/.test(s)) return { grass: '#9c7f52', g2: '#ac8f60', g3: '#86693f', tuft: '#6a5a30', sand: '#b69a68', water: '#2c5a5c', deep: '#1c4044', road: '#5e5348', rock: '#8a6248', leaf: ['#4a5230', '#5e6438', '#787440'] };
    if (/autumn|fall|harvest|amber|ember/.test(s)) return { grass: '#6c6038', g2: '#7d6c3e', g3: '#57482c', tuft: '#43421f', sand: '#8c7450', water: '#2c4a52', deep: '#1b323a', road: '#514a44', rock: '#655a54', leaf: ['#6e3a20', '#8a4c24', '#a06a2c'] };
    return { grass: '#596238', g2: '#66703f', g3: '#4a4a2e', tuft: '#333d1f', sand: '#877350', water: '#27495a', deep: '#182f3e', road: '#47443f', rock: '#69655e', leaf: ['#22341f', '#314628', '#445a30'] };
  };
  function drawTree(g, th, v) {
    const L = th.leaf;
    if (v === 2) { // shell-blasted dead trunk
      line(g, 0, 2, -1, -30, 6, '#241a13'); line(g, -1, 2, -2, -30, 2, '#5a4634');
      for (const [a, b, c, d] of [[-1, -18, -13, -29], [-1, -23, 11, -36], [-1, -30, -5, -42], [-13, -29, -15, -36]]) line(g, a, b, c, d, 2.4, '#2a1f17');
      poly(g, [-4, -29, -2, -36, 0, -31, 2, -34, 2, -28], '#8a6a48');
      return;
    }
    line(g, 0, 2, 0, -12, 5, '#2a1f17');
    if (v === 1) {
      for (let i = 0; i < 5; i++) {
        const y = -5 - i * 8, w = 17 - i * 2.7;
        poly(g, [-w, y, -w * 0.5, y - 3, -w * 0.6, y - 5, 0, y - 16, w * 0.6, y - 5, w * 0.45, y - 2, w, y, w * 0.3, y + 1, 0, y + 3, -w * 0.4, y + 1], L[0]);
        poly(g, [-w, y, -w * 0.5, y - 3, -w * 0.6, y - 5, 0, y - 16, -1, y - 2], L[1]);
      }
    } else {
      for (const [x, y, r] of [[-9, -17, 11], [10, -18, 11], [1, -29, 14], [-5, -22, 9], [7, -32, 7]]) {
        ell(g, x + 1.5, y + 2, r, r * 0.85, '#141c10'); ell(g, x, y, r * 0.92, r * 0.8, L[0]);
        for (let i = 0; i < 9; i++) { const px = x - 2 + (hash(i, r, x) - 0.5) * r * 1.3, py = y - 2 + (hash(i, x, r) - 0.5) * r; ell(g, px, py, 2.6, 2, i < 3 ? L[2] : L[1]); }
      }
    }
  }
  // ore: jagged gold-bearing shards; gems: tall crystals
  function drawOre(g, gem, level, v) {
    const cols = gem ? ['#d83cc0', '#2fd0e0', '#8a5cf0'] : ['#d9981c', '#b86a18', '#f0bc34'];
    const n = [3, 5, 8][level];
    const spots = [];
    for (let i = 0; i < n; i++) spots.push([(hash(i, v, 21) - 0.5) * 30, (hash(i, v, 22) - 0.5) * 26, 3.4 + hash(i, v, 23) * 2.6 + level * 0.4, cols[(i + v) % 3]]);
    spots.sort((a, b) => a[1] - b[1]);
    ell(g, 0, 2, 17, 11, 'rgba(20,14,8,0.35)');
    for (const [x, y, r, c] of spots) {
      ell(g, x + 3, y + 1.5, r * 1.3, r * 0.55, 'rgba(8,6,4,0.45)');
      const h = gem ? r * 2.6 : r * 1.3, lean = (hash(x | 0, y | 0, 5) - 0.5) * r * 1.4;
      poly(g, [x - r, y, x - r * 0.6 + lean * 0.5, y - h * 0.75, x + lean, y - h, x + r * 0.8 + lean * 0.4, y - h * 0.6, x + r, y], shade(c, -0.3));
      poly(g, [x - r, y, x - r * 0.6 + lean * 0.5, y - h * 0.75, x + lean, y - h, x, y - h * 0.25, x - r * 0.1, y], c);
      poly(g, [x - r * 0.6 + lean * 0.5, y - h * 0.75, x + lean, y - h, x, y - h * 0.25], shade(c, 0.55));
    }
  }
  function drawDecor(g, d, th) {
    const k = String(d.kind), s = (d.seed || 0) | 0;
    if (/lily/.test(k)) { ell(g, 0, 0, 16, 9, 'rgba(10,10,12,0.4)'); ell(g, -3, -1, 7, 4, 'rgba(90,70,120,0.35)'); line(g, -6, 2, 7, -3, 3, '#3a2a1c'); }
    else if (/bush|shrub/.test(k)) { for (let i = 0; i < 9; i++) { const x = (hash(i, s, 1) - 0.5) * 16, y = (hash(i, s, 2) - 0.5) * 9; ell(g, x + 2, y + 2, 4.5, 3, 'rgba(8,10,4,0.45)'); ell(g, x, y - 1, 4.2, 3.4, th.leaf[i % 2]); } }
    else if (/mush/.test(k)) { for (const [x, y] of [[-5, 1], [5, 3]]) { ell(g, x + 4, y + 2, 8, 4, 'rgba(8,6,4,0.5)'); cyl(g, x, y, 5, 10, s & 1 ? '#6e3020' : '#4a5030'); rect(g, x - 5, y - 6, 10, 2, '#2a2622'); } }
    else if (/rock|pebble|stone/.test(k)) { for (const [x, y, r] of [[-4, 1, 6], [5, 3, 4], [1, -3, 3]]) { ell(g, x + 3, y + 2, r, r * 0.6, 'rgba(8,6,4,0.45)'); poly(g, [x - r, y + 1, x - r * 0.4, y - r, x + r * 0.6, y - r * 0.7, x + r, y + 2], shade(th.rock, -0.2)); poly(g, [x - r, y + 1, x - r * 0.4, y - r, x + r * 0.6, y - r * 0.7, x, y - r * 0.1], shade(th.rock, 0.2)); } }
    else if (/tuft|grass|reed/.test(k)) for (let i = -3; i <= 3; i++) line(g, i * 2, 3, i * 3.6, -6 - hash(i, s) * 4, 1.3, th.tuft);
    else if (/stump|log/.test(k)) { cyl(g, 0, 3, 7, 6, '#3a2a1c'); ell(g, 0, -3, 5, 2.4, '#8a6a48'); line(g, 6, 2, 15, 6, 4, '#2a1f17'); }
    else if (/lamp|fence|post/.test(k)) { line(g, 0, 4, 3, -16, 3, '#3a332c'); line(g, 3, -16, 9, -14, 2, '#3a332c'); for (let i = 0; i < 3; i++) line(g, -12, -2 - i * 4, 14, -4 - i * 4, 0.8, '#2a2622'); }
    else { // battlefield litter: rubble, bent rebar, spent brass
      for (let i = 0; i < 6; i++) { const x = (hash(i, s, 4) - 0.5) * 26, y = (hash(i, s, 5) - 0.5) * 20; rect(g, x + 1, y + 1, 4, 2.6, 'rgba(8,6,4,0.45)'); rect(g, x, y, 2 + hash(i, s, 6) * 4, 2 + hash(i, s, 7) * 2, i < 4 ? shade(th.rock, (i - 2) * 0.12) : '#7a4a30'); }
      line(g, -7, 3, 1, -5, 1, '#5a3a28');
    }
  }

  // ---------------------------------------------------------------- terrain chunks
  // union over tiles matching inside(); convex corners rounded, concave corners filled
  function blob(g, inside, x0, y0, x1, y1, r) {
    g.beginPath();
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const px = x * T, py = y * T;
      const n = inside(x, y - 1), s = inside(x, y + 1), w = inside(x - 1, y), e = inside(x + 1, y);
      if (inside(x, y)) {
        const tl = !n && !w ? r : 0, tr = !n && !e ? r : 0, br = !s && !e ? r : 0, bl = !s && !w ? r : 0;
        g.moveTo(px + tl, py);
        g.lineTo(px + T - tr, py); if (tr) g.quadraticCurveTo(px + T, py, px + T, py + tr);
        g.lineTo(px + T, py + T - br); if (br) g.quadraticCurveTo(px + T, py + T, px + T - br, py + T);
        g.lineTo(px + bl, py + T); if (bl) g.quadraticCurveTo(px, py + T, px, py + T - bl);
        g.lineTo(px, py + tl); if (tl) g.quadraticCurveTo(px, py, px + tl, py);
        g.closePath();
      } else {
        const k = r * 0.8;
        if (n && w && inside(x - 1, y - 1)) { g.moveTo(px, py); g.lineTo(px + k, py); g.quadraticCurveTo(px, py, px, py + k); g.closePath(); }
        if (n && e && inside(x + 1, y - 1)) { g.moveTo(px + T, py); g.lineTo(px + T, py + k); g.quadraticCurveTo(px + T, py, px + T - k, py); g.closePath(); }
        if (s && e && inside(x + 1, y + 1)) { g.moveTo(px + T, py + T); g.lineTo(px + T - k, py + T); g.quadraticCurveTo(px + T, py + T, px + T, py + T - k); g.closePath(); }
        if (s && w && inside(x - 1, y + 1)) { g.moveTo(px, py + T); g.lineTo(px, py + T - k); g.quadraticCurveTo(px, py + T, px + k, py + T); g.closePath(); }
      }
    }
  }
  function layer(g, inside, b, color, grow, r) {
    blob(g, inside, b[0], b[1], b[2], b[3], r == null ? T * 0.5 : r);
    if (grow) { g.strokeStyle = color; g.lineWidth = grow * 2; g.lineJoin = 'round'; g.stroke(); }
    g.fillStyle = color; g.fill();
    // bridge diagonal steps
    const w = T * 0.62 + (grow || 0) * 2;
    for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) {
      if (!inside(x, y) || inside(x, y + 1)) continue;
      for (const s of [-1, 1]) if (inside(x + s, y + 1) && !inside(x + s, y)) line(g, (x + 0.5) * T, (y + 0.5) * T, (x + s + 0.5) * T, (y + 1.5) * T, w, color);
    }
  }
  function paintChunk(canvas, map, cx, cy, res, th, decor) {
    const g = canvas.getContext('2d');
    const K = TER(), W = map.width, H = map.height, ter = map.terrain;
    const at = (x, y) => ter[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)];
    const ox = cx * CH, oy = cy * CH;
    g.setTransform(res, 0, 0, res, -ox * T * res, -oy * T * res);
    g.fillStyle = th.grass; g.fillRect(ox * T, oy * T, CH * T, CH * T);
    const b = [Math.max(-1, ox - 2), Math.max(-1, oy - 2), Math.min(W + 1, ox + CH + 2), Math.min(H + 1, oy + CH + 2)];
    const each = (fn) => { for (let y = b[1]; y < b[3]; y++) for (let x = b[0]; x < b[2]; x++) fn(x, y); };
    // mud patches and mottling
    each((x, y) => {
      const h = hash(x, y, 1);
      if (h < 0.34) {
        g.globalAlpha = 0.4;
        g.drawImage(puffImg(h < 0.12 ? th.g2 : h < 0.29 ? th.g3 : '#2e241a'), (x + hash(x, y, 2) - 1) * T, (y + hash(x, y, 3) - 0.9) * T, T * (1.6 + h * 3), T * (1.3 + h * 2));
        g.globalAlpha = 1;
      }
    });
    // grit, pebbles, dry grass, old cracks
    each((x, y) => {
      for (let i = 0; i < 7; i++) rect(g, (x + hash(x, y, 70 + i)) * T, (y + hash(x, y, 80 + i)) * T, 1.6, 1.3, i & 1 ? 'rgba(10,8,5,0.3)' : 'rgba(255,235,195,0.13)');
      const h = hash(x, y, 4), px = (x + 0.15 + hash(x, y, 5) * 0.7) * T, py = (y + 0.15 + hash(x, y, 6) * 0.7) * T;
      if (h < 0.3) for (let i = -2; i <= 2; i++) line(g, px + i * 1.6, py, px + i * 2.8, py - 3 - hash(i, x, y) * 4, 1, i & 1 ? th.tuft : shade(th.tuft, 0.2));
      else if (h > 0.93) { ell(g, px + 2, py + 1.5, 3.4, 2, 'rgba(8,6,4,0.45)'); ell(g, px, py, 3, 2.2, shade(th.rock, 0.05)); }
      else if (h > 0.9) { line(g, px, py, px + 8, py + 3, 1, 'rgba(10,8,5,0.45)'); line(g, px + 8, py + 3, px + 11, py + 10, 1, 'rgba(10,8,5,0.45)'); }
    });
    const is = (t) => (x, y) => at(x, y) === t;
    const sand = is(K.SAND);
    layer(g, sand, b, shade(th.sand, -0.22), 5);
    layer(g, sand, b, th.sand, 1);
    each((x, y) => { if (sand(x, y)) for (let i = 0; i < 9; i++) rect(g, (x + hash(x, y, 10 + i)) * T, (y + hash(x, y, 20 + i)) * T, 2, 1.4, shade(th.sand, i & 1 ? -0.3 : 0.14)); });
    layer(g, is(K.ROCK), b, shade(th.rock, -0.38), 5);
    const road = is(K.ROAD);
    layer(g, road, b, shade(th.road, -0.35), 3, T * 0.3);
    layer(g, road, b, th.road, -0.01, T * 0.3);
    each((x, y) => {
      if (!road(x, y)) return;
      for (let i = 0; i < 8; i++) rect(g, (x + hash(x, y, 30 + i)) * T, (y + hash(x, y, 40 + i)) * T, 2, 1.6, shade(th.road, i & 1 ? 0.18 : -0.3));
      const h = hash(x, y, 33), px = (x + 0.5) * T, py = (y + 0.5) * T;
      if (h < 0.3) { line(g, px - 16 + h * 30, py - 14, px - 2, py, 1.2, shade(th.road, -0.55)); line(g, px - 2, py, px + 3, py + 13, 1.2, shade(th.road, -0.55)); }
      else if (h > 0.88) { ell(g, px, py, 10, 6, shade(th.road, -0.4)); ell(g, px + 1, py + 1, 6, 3.4, shade(th.road, -0.55)); }
      const horiz = road(x - 1, y) && road(x + 1, y) && !road(x, y - 1), vert = road(x, y - 1) && road(x, y + 1) && !road(x - 1, y);
      if (horiz && h > 0.15) rect(g, px - 8, py - 1, 16, 2.2, 'rgba(216,196,130,0.5)');
      if (vert && h > 0.15) rect(g, px - 1, py - 8, 2.2, 16, 'rgba(216,196,130,0.5)');
    });
    const water = (x, y) => { const t = at(x, y); return t === K.WATER || t === K.BRIDGE; };
    layer(g, water, b, shade(th.sand, -0.25), 9);
    layer(g, water, b, shade(th.sand, -0.55), 4);
    layer(g, water, b, '#8fa4a4', 1.5);
    layer(g, water, b, shade(th.water, 0.12), -0.01);
    blob(g, water, b[0], b[1], b[2], b[3], T * 0.5); g.save(); g.clip();
    const d1 = (x, y) => water(x, y) && water(x - 1, y) && water(x + 1, y) && water(x, y - 1) && water(x, y + 1);
    layer(g, d1, b, th.water, 7);
    const d2 = (x, y) => d1(x, y) && d1(x - 1, y) && d1(x + 1, y) && d1(x, y - 1) && d1(x, y + 1);
    layer(g, d2, b, th.deep, 4);
    g.restore();
    // bridges: steel deck with girders
    each((x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= H || at(x, y) !== K.BRIDGE) return;
      const solid = (xx, yy) => { const t = at(xx, yy); return t === K.BRIDGE || t === K.ROAD; };
      const vert = (solid(x, y - 1) ? 1 : 0) + (solid(x, y + 1) ? 1 : 0) > (solid(x - 1, y) ? 1 : 0) + (solid(x + 1, y) ? 1 : 0);
      g.save(); g.translate((x + 0.5) * T, (y + 0.5) * T); if (vert) g.rotate(Math.PI / 2);
      const eN = vert ? at(x + 1, y) : at(x, y - 1), eS = vert ? at(x - 1, y) : at(x, y + 1);
      rect(g, -20, -17, 40, 42, 'rgba(0,0,0,0.4)');
      rect(g, -20.5, -20, 41, 40, '#4b4844');
      for (let i = 0; i < 4; i++) { rect(g, -20 + i * 10, -20, 1.4, 40, '#26231f'); rect(g, -18.6 + i * 10, -20, 1, 40, '#77726a'); }
      for (const [edge, yy] of [[eN, -20], [eS, 16]]) if (edge === K.WATER) { rect(g, -20.5, yy - 1, 41, 6, '#332e29'); line(g, -20, yy, 20, yy, 1.4, '#9a948a'); for (let xx = -16; xx <= 16; xx += 8) ell(g, xx, yy + 2.6, 1.2, 1.2, '#b8a888'); }
      g.restore();
    });
    // cliffs: jagged faceted rock, lit from upper left
    each((x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= H || at(x, y) !== K.ROCK) return;
      const px = (x + 0.5) * T, py = (y + 0.5) * T, h = hash(x, y, 8);
      poly(g, [px - 14, py + 14, px + 18, py + 2, px + 38, py + 20, px + 8, py + 24], 'rgba(8,6,6,0.38)');
      const crag = (ax, ay, w, hh, k) => {
        const tipx = ax + (hash(x, y, k) - 0.5) * w * 0.8, tipy = ay - hh;
        poly(g, [ax - w, ay, ax - w * 0.7, ay - hh * 0.55, tipx, tipy, ax + w * 0.6, ay - hh * 0.65, ax + w, ay, ax, ay + 4], shade(th.rock, -0.35));
        poly(g, [ax - w, ay, ax - w * 0.7, ay - hh * 0.55, tipx, tipy, tipx - 2, ay - hh * 0.3, ax - 3, ay + 3], shade(th.rock, 0.08));
        poly(g, [ax - w * 0.7, ay - hh * 0.55, tipx, tipy, tipx - 2, ay - hh * 0.3], shade(th.rock, 0.34));
      };
      crag(px + (h - 0.5) * 10, py + 12, 19 + h * 4, 26 + hash(x, y, 9) * 16, 11);
      if (h > 0.4) crag(px - 11, py + 17, 11, 15, 12);
      crag(px + 11, py + 18, 9 + h * 4, 12, 13);
    });
    const list = decor.get(cx + ',' + cy);
    if (list) for (const d of list) { if (/tree/.test(String(d.kind))) continue; g.save(); g.translate(d.x * T + (Number.isInteger(d.x) ? T / 2 : 0), d.y * T + (Number.isInteger(d.y) ? T / 2 : 0)); drawDecor(g, d, th); g.restore(); }
  }

  // ---------------------------------------------------------------- icons
  const SUPER_ICONS = {
    blink(g) {
      for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, 0, 24 - i * 7, i * 2.1, i * 2.1 + 4.4); g.lineWidth = 5 - i; g.strokeStyle = ['#5a2a9a', '#a05ae8', '#e0b8ff'][i]; g.stroke(); }
      addGlow(g, 0, 0, 16, '#c06aff', 1); poly(g, [-9, -5, 3, -5, 3, -11, 14, 0, 3, 11, 3, 5, -9, 5], '#f2e8ff');
    },
    storm(g) {
      for (const [x, y, r] of [[-14, -8, 12], [13, -8, 12], [0, -15, 15], [2, -5, 13]]) ball(g, x, y, r, '#4a4e62', r * 0.75);
      addGlow(g, 2, 10, 22, '#6a8aff', 0.8); poly(g, [3, -4, -12, 14, -2, 12, -9, 29, 14, 5, 3, 7, 12, -4], '#eef2ff');
    },
    shield(g) {
      poly(g, [0, -27, 23, -17, 19, 11, 0, 27, -19, 11, -23, -17], '#6a4a14'); poly(g, [0, -22, 18, -14, 15, 8, 0, 22, -15, 8, -18, -14], '#e89a20'); poly(g, [0, -22, 0, 22, -15, 8, -18, -14], '#ffc04a');
      poly(g, [0, -13, 8, -3, 3, -3, 3, 11, -3, 11, -3, -3, -8, -3], '#2a1a08'); for (const [x, y] of [[-15, -11], [15, -11], [0, 18]]) ell(g, x, y, 1.8, 1.8, '#fff0c0');
    },
    comet(g) {
      addGlow(g, -10, -10, 22, '#ff6a12', 0.9); poly(g, [-28, -28, 6, -10, -10, 6], '#ff9a2a'); poly(g, [-22, -22, 4, -7, -7, 4], '#ffe27a');
      g.save(); g.rotate(Math.PI / 4); frr(g, -8, -7.5, 24, 15, 3, '#8d9088'); rect(g, -8, -7.5, 24, 5, '#c2c6ba'); poly(g, [16, -7.5, 29, 0, 16, 7.5], '#8c2a1c'); rect(g, 6, -7.5, 4, 15, '#c9a12a'); for (const s of [-1, 1]) poly(g, [-8, s * 7, -15, s * 15, 1, s * 7], '#3f3a35'); g.restore();
    },
    paradrop(g) {
      for (const [x, y, s] of [[-13, 4, 0.62], [14, -1, 0.62], [0, -5, 1]]) {
        g.save(); g.translate(x, y); g.scale(s, s);
        g.beginPath(); g.arc(0, -6, 19, Math.PI, TAU); g.quadraticCurveTo(10, -12, 0, -6); g.quadraticCurveTo(-10, -12, -19, -6); g.fillStyle = '#5d6044'; g.fill(); ell(g, -6, -18, 5, 6, '#85886a');
        for (const a of [-18, 0, 18]) line(g, a, -6, 0, 12, 1.1, '#c2b49a');
        frr(g, -4.5, 10, 9, 14, 3, '#34372a'); ball(g, 0, 9, 4.6, '#4b4a38');
        g.restore();
      }
    },
  };
  // Nation vehicles borrow the closest existing silhouette in the 2D fallback.
  const STAND_IN = { u_ridgeback: 'm_ifv', u_cinder: 'm_tank', u_aegis: 'm_mortar', u_petrel: 'm_jet', u_ram: 'e_tank', u_dustraider: 'e_flaktrak', u_frost: 'e_teslatank' };
  for (const id in STAND_IN) { V[id] = V[STAND_IN[id]]; if (BIG[STAND_IN[id]]) BIG[id] = BIG[STAND_IN[id]]; }
  function drawUnitArt(g, type, f, col, frame, variant) {
    if (CR[type]) { soldier(g, type, f, col, frame); return; }
    const v = V[type];
    if (v) { g.save(); const s = BIG[type] || 1; g.scale(s, s); v[0](g, f, col, frame ? frame - 1 : 0, variant); g.restore(); }
    else ball(g, 0, -8, 12, col);
  }
  MC.Art = {
    icon(type, ctx, size, color) {
      const col = color || '#3fa9f5';
      ctx.save();
      ctx.translate(size / 2, size / 2);
      const d = MC.DEFS && MC.DEFS[type];
      if (SUPER_ICONS[type]) { const s = size / 64; ctx.scale(s, s); SUPER_ICONS[type](ctx); }
      else if (d && d.kind === 'building') {
        const W = d.size[0] * T, H = d.size[1] * T;
        if (d.role === 'wall') { const s = size / 52; ctx.scale(s, s); ctx.translate(0, 8); softShadow(ctx, 0, 8, 26, 14, 0.5); wall(ctx, type, col, 10); }
        else {
          const top = -H / 2 - (d.size[0] === 1 ? 36 : 40), bot = H / 2 + 5;
          const s = size / Math.max(W + 4, bot - top);
          ctx.scale(s, s); ctx.translate(0, -(top + bot) / 2);
          drawBuilding(ctx, type, col, 0);
          if (TUR[type]) TUR[type](ctx, 0.9, col);
          if (/radar|prism|tesla/.test(type) && ANIM[type]) ANIM[type](ctx, 0.6, col, null, 1);
        }
      } else if (d) {
        const cr = CR[type];
        const s = size / (cr ? (cr.quad ? 36 : 40 * (cr.s || 1)) : (BIG[type] ? 88 : type === 'e_drone' ? 56 : d.radius < 0.4 ? 40 : d.cat === 'naval' || d.cat === 'air' ? 66 : 54));
        ctx.scale(s, s); ctx.translate(0, cr ? 15 * (cr.s || 1) : type === 'e_zeppelin' ? 24 : type === 'e_v3' ? 18 : 12);
        softShadow(ctx, 3, 1, cr ? 13 : 25, cr ? 6 : 13, 0.5);
        const f = cr ? 0.95 : 0.55;
        drawUnitArt(ctx, type, f, col, 0, 2);
        if (V[type] && V[type][1]) { const k = BIG[type] || 1; ctx.scale(k, k); V[type][1](ctx, f, col); }
      }
      ctx.restore();
    },
  };

  // ---------------------------------------------------------------- decal art (prerendered once)
  const decalCache = new Map();
  function decalArt(key, w, h, draw) {
    let c = decalCache.get(key);
    if (c) return c;
    const cv = mkCanvas(w * 1.5, h * 1.5), g = cv.getContext('2d');
    g.setTransform(1.5, 0, 0, 1.5, w * 0.75, h * 0.75);
    draw(g);
    c = { c: cv, w, h };
    decalCache.set(key, c);
    return c;
  }
  const scorchArt = (v) => decalArt('scorch' + v, 96, 72, (g) => {
    softShadow(g, 0, 0, 42, 30, 0.8);
    for (let i = 0; i < 26; i++) { const a = hash(i, v, 1) * TAU, d = 16 + hash(i, v, 2) * 28; line(g, Math.cos(a) * d * 0.5, Math.sin(a) * d * 0.36, Math.cos(a) * d, Math.sin(a) * d * 0.72, 1 + hash(i, v, 3) * 2.4, 'rgba(10,7,5,0.4)'); }
    for (let i = 0; i < 16; i++) ell(g, (hash(i, v, 4) - 0.5) * 50, (hash(i, v, 5) - 0.5) * 34, 2 + hash(i, v, 6) * 3, 1.6, i < 3 ? 'rgba(120,108,96,0.5)' : 'rgba(8,6,4,0.55)');
  });
  const craterArt = (v) => decalArt('crater' + v, 96, 72, (g) => {
    softShadow(g, 0, 0, 44, 32, 0.6);
    const ringPts = (rx, ry, dy) => { const pts = []; for (let i = 0; i < 16; i++) { const a = i * TAU / 16, k = 0.82 + hash(i, v, 7) * 0.32; pts.push(Math.cos(a) * rx * k, Math.sin(a) * ry * k + dy); } return pts; };
    poly(g, ringPts(30, 21, 0), '#4a3a28');
    poly(g, ringPts(25, 17, -1), '#1b130d');
    poly(g, ringPts(17, 11, 1), '#0c0806');
    g.beginPath(); g.ellipse(0, 1, 24, 16, 0, 0.15, Math.PI - 0.15); g.lineWidth = 2.6; g.strokeStyle = 'rgba(170,140,100,0.55)'; g.stroke();
    for (let i = 0; i < 22; i++) { const a = hash(i, v, 8) * TAU, d = 26 + hash(i, v, 9) * 18; rect(g, Math.cos(a) * d, Math.sin(a) * d * 0.7, 2 + hash(i, v, 10) * 3, 2, i & 1 ? '#2a1d12' : '#6a563c'); }
  });
  const bloodArt = (v) => decalArt('blood' + v, 56, 40, (g) => {
    for (let i = 0; i < 9; i++) ell(g, (hash(i, v, 31) - 0.5) * 18, (hash(i, v, 32) - 0.5) * 10, 3 + hash(i, v, 33) * 7, 2 + hash(i, v, 34) * 4, i < 6 ? 'rgba(92,8,6,0.78)' : 'rgba(130,16,10,0.8)');
    for (let i = 0; i < 16; i++) { const a = hash(i, v, 35) * TAU, d = 10 + hash(i, v, 36) * 15; ell(g, Math.cos(a) * d, Math.sin(a) * d * 0.62, 0.7 + hash(i, v, 37) * 1.8, 0.6 + hash(i, v, 38), 'rgba(96,8,6,0.8)'); }
  });
  const ashArt = () => decalArt('ash', 40, 28, (g) => { softShadow(g, 0, 0, 17, 11, 0.7); for (let i = 0; i < 26; i++) rect(g, (hash(i, 41) - 0.5) * 24, (hash(i, 42) - 0.5) * 13, 2.4, 1.8, ['#8d8780', '#3a3531', '#b5aea4'][i % 3]); });
  const oilArt = () => decalArt('oil', 90, 60, (g) => { for (let i = 0; i < 10; i++) ell(g, (hash(i, 51) - 0.5) * 50, (hash(i, 52) - 0.5) * 30, 8 + hash(i, 53) * 14, 5 + hash(i, 54) * 8, 'rgba(8,6,8,0.4)'); ell(g, -6, -4, 14, 7, 'rgba(110,80,140,0.18)'); });
  const rubbleArt = (w, h, col, v) => decalArt('rubble' + w + 'x' + h + col + v, w * T + 30, h * T + 30, (g) => {
    const W = w * T, H = h * T;
    softShadow(g, 0, 0, W * 0.75, H * 0.66, 0.85);
    for (let i = 0; i < w * h * 16; i++) {
      const x = (hash(i, v, 1) - 0.5) * W * 0.92, y = (hash(i, v, 2) - 0.5) * H * 0.8, s = 3 + hash(i, v, 3) * 9;
      const c = ['#57534d', '#6e675d', '#3b3631', '#7a4a32', '#2a2521'][i % 5];
      poly(g, [x - s + 2, y + 3, x + s + 2, y + 2, x + 3, y - s * 0.4 + 3], 'rgba(0,0,0,0.4)');
      poly(g, [x - s, y + 1, x - s * 0.3, y - s * 0.7, x + s * 0.7, y - s * 0.35, x + s, y + 2, x, y + s * 0.4], c);
      line(g, x - s * 0.3, y - s * 0.7, x + s * 0.7, y - s * 0.35, 1, 'rgba(255,235,200,0.3)');
    }
    for (let i = 0; i < w * h * 3; i++) { const x = (hash(i, v, 4) - 0.5) * W * 0.8, y = (hash(i, v, 5) - 0.5) * H * 0.7; line(g, x, y, x + (hash(i, v, 6) - 0.5) * 28, y - 4 - hash(i, v, 7) * 16, 1.6, i & 1 ? '#2a2018' : '#6a3c24'); }
    // broken wall stubs in faction paint
    for (let i = 0; i < w + h - 1; i++) { const x = (hash(i, v, 8) - 0.5) * W * 0.8, y = (hash(i, v, 9) - 0.3) * H * 0.55; poly(g, [x - 9, y + 4, x - 9, y - 12, x - 3, y - 6, x + 2, y - 15, x + 9, y - 3, x + 9, y + 4], '#46423d'); rect(g, x - 9, y - 1, 18, 3, col); }
  });

  // ---------------------------------------------------------------- renderer
  function create(canvas) {
    const ctx = canvas.getContext('2d');
    const camera = { x: 0, y: 0, zoom: 1 };
    let vw = 800, vh = 600, dpr = 1, res = 1, shakeAmt = 0, lastT = 0, frameNo = 0;
    let map = null, theme = null, chunks = new Map(), decorIdx = new Map(), maxOre = 1, maxGem = 1;
    let sprites = new Map(), shadowImg = null, vignette = null;
    let fog = null, fogCtx = null, fogData = null, fogTick = -999, fogBuf = null;
    let mini = null, miniT = -99;
    const walls = new Map();
    // battle state
    const MAXPARTS = 1100, MAXDECALS = 220, MAXBODIES = 140;
    let parts = [], decals = [], bodies = [], queue = [], recs = new Map(), seenFx = new WeakSet();
    let lastGameT = 0, gdt = 0, flashAmt = 0, curGame = null;
    const bounds = { x0: 0, y0: 0, x1: 0, y1: 0 };   // visible area in world px

    const r = { camera };
    r.resize = () => {
      dpr = Math.min(2.5, globalThis.devicePixelRatio || 1);
      vw = canvas.clientWidth || globalThis.innerWidth || 800;
      vh = canvas.clientHeight || globalThis.innerHeight || 600;
      canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
      vignette = null;
    };
    const scale = () => T * camera.zoom;
    function clampCam() {
      camera.zoom = clamp(camera.zoom || 1, 0.35, 2.5);
      if (!map) return;
      const hw = vw / 2 / scale(), hh = vh / 2 / scale(), m = 7;
      const lim = (v, half, size) => { const a = half - m, b = size - half + m; return a > b ? size / 2 : clamp(v, a, b); };
      camera.x = lim(camera.x, hw, map.width); camera.y = lim(camera.y, hh, map.height);
    }
    r.worldToScreen = (x, y) => ({ x: (x - camera.x) * scale() + vw / 2, y: (y - camera.y) * scale() + vh / 2 });
    r.screenToWorld = (px, py) => ({ x: (px - vw / 2) / scale() + camera.x, y: (py - vh / 2) / scale() + camera.y });
    r.pan = (dx, dy) => { camera.x += dx / scale(); camera.y += dy / scale(); clampCam(); };
    r.centerOn = (x, y) => { camera.x = x; camera.y = y; clampCam(); };
    r.shake = (a) => { a = a == null ? 6 : a; shakeAmt = Math.min(24, Math.max(shakeAmt, a <= 1 ? a * 12 : a)); };

    const resetBattle = () => { parts = []; decals = []; bodies = []; queue = []; recs = new Map(); seenFx = new WeakSet(); flashAmt = 0; shakeAmt = 0; };
    function setMap(m) {
      map = m; theme = themeOf(m); chunks = new Map(); sprites = new Map(); mini = null; fog = null; fogTick = -999;
      resetBattle();
      decorIdx = new Map();
      for (const d of m.decor || []) {
        // include in neighbouring chunks so overlaps are seamless
        const seen = new Set();
        for (const ox of [-1, 1]) for (const oy of [-1, 1]) {
          const k = Math.floor((d.x + ox) / CH) + ',' + Math.floor((d.y + oy) / CH);
          if (seen.has(k)) continue; seen.add(k);
          if (!decorIdx.has(k)) decorIdx.set(k, []);
          decorIdx.get(k).push(d);
        }
      }
      maxOre = 1; maxGem = 1;
      if (m.ore) for (let i = 0; i < m.ore.length; i++) { if (m.gems && m.gems[i]) { if (m.ore[i] > maxGem) maxGem = m.ore[i]; } else if (m.ore[i] > maxOre) maxOre = m.ore[i]; }
    }

    // cached sprite: draw(g) paints around origin inside box (w x h, origin at ax,ay)
    function sprite(key, w, h, ax, ay, draw) {
      let s = sprites.get(key);
      if (s) return s;
      if (sprites.size > 2600) sprites.clear();
      const c = mkCanvas(w * res, h * res), g = c.getContext('2d');
      g.setTransform(res, 0, 0, res, ax * res, ay * res);
      draw(g);
      s = { c, w: c.width / res, h: c.height / res, ax, ay, key };
      sprites.set(key, s);
      return s;
    }
    // recoloured copy of a sprite (burnt hulks, electrocution flashes)
    function tint(s, name, color) {
      const key = name + '|' + s.key;
      let t = sprites.get(key);
      if (t) return t;
      const c = mkCanvas(s.c.width, s.c.height), g = c.getContext('2d');
      g.drawImage(s.c, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
      if (name === 'char') for (let i = 0; i < 40; i++) { g.fillStyle = i < 7 ? 'rgba(255,110,20,0.8)' : 'rgba(0,0,0,0.6)'; g.fillRect(hash(i, 91) * c.width, hash(i, 92) * c.height, res * (i < 7 ? 1.6 : 3), res * 1.6); }
      t = { c, w: s.w, h: s.h, ax: s.ax, ay: s.ay, key };
      sprites.set(key, t);
      return t;
    }
    const charred = (s) => tint(s, 'char', 'rgba(14,10,8,0.74)');
    const blit = (s, x, y) => ctx.drawImage(s.c, x - s.ax, y - s.ay, s.w, s.h);
    function shadowAt(x, y, rx, ry, a) {
      if (!shadowImg) { shadowImg = mkCanvas(64, 64); softShadow(shadowImg.getContext('2d'), 32, 32, 32, 32, 0.75); }
      const al = ctx.globalAlpha; ctx.globalAlpha = al * (a == null ? 1 : a);
      ctx.drawImage(shadowImg, x - rx, y - ry, rx * 2, ry * 2);
      ctx.globalAlpha = al;
    }

    const bucket = (f, n) => ((Math.round((f || 0) / TAU * n) % n) + n) % n;
    function unitSprite(type, facing, col, frame, variant) {
      const crit = !!CR[type];
      const n = crit ? 8 : 24, b = bucket(facing, n);
      return sprite(type + '|' + col + '|' + b + '|' + frame + '|' + variant, crit ? 72 : 112, crit ? 76 : 112, crit ? 36 : 56, crit ? 58 : 74,
        (g) => drawUnitArt(g, type, b / n * TAU, col, frame, variant));
    }
    function turretSprite(type, facing, col) {
      const b = bucket(facing, 24);
      return sprite('t' + type + '|' + col + '|' + b, 112, 112, 56, 74, (g) => { const k = BIG[type] || 1; g.scale(k, k); V[type][1](g, b / 24 * TAU, col); });
    }
    function buildingSprite(type, col, mask) {
      const d = MC.DEFS[type], W = d.size[0] * T, H = d.size[1] * T, top = bHeight(d);
      return sprite('b' + type + '|' + col + '|' + (mask || 0), W + 48, H + top + 16, W / 2 + 24, H / 2 + top, (g) => drawBuilding(g, type, col, mask));
    }

    const colorOf = (game, owner) => { const p = owner >= 0 && game.players[owner]; return p ? p.color || MC.PLAYER_COLORS[owner % 8] : NEUTRAL; };
    const footprint = (e, d) => {
      const tx = e.tx != null ? e.tx : Math.round(e.x - d.size[0] / 2), ty = e.ty != null ? e.ty : Math.round(e.y - d.size[1] / 2);
      return [tx, ty];
    };
    const terrainPx = (x, y) => map.terrain[clamp((y / T) | 0, 0, map.height - 1) * map.width + clamp((x / T) | 0, 0, map.width - 1)];
    const isWater = (x, y) => terrainPx(x, y) === TER().WATER;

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

    // ------------------------------------------------ particles
    const onScreen = (x, y, m) => x > bounds.x0 - m && x < bounds.x1 + m && y > bounds.y0 - m && y < bounds.y1 + m;
    function emit(k, x, y, o) {
      const important = k === 'flash' || k === 'ring';
      if (parts.length >= MAXPARTS && !important) return null;
      if (!onScreen(x, y, 260)) return null;
      const p = { k, x, y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, t: 0, life: 0.5, s: 6, s2: null, c: '#000000', a: 1, rot: 0, vr: 0, trail: false };
      Object.assign(p, o);
      parts.push(p);
      return p;
    }
    const later = (delay, fn) => { if (queue.length < 200) queue.push({ t: delay, fn }); };
    function decal(art, x, y, o) {
      decals.push(Object.assign({ art, x, y, t: 0, life: 40, scale: 1, grow: 0, a: 1 }, o));
      if (decals.length > MAXDECALS) decals.shift();
    }
    function body(b) {
      b.t = 0;
      bodies.push(b);
      if (bodies.length > MAXBODIES) bodies.shift();
      return b;
    }
    const shakeAt = (x, y, a) => { if (onScreen(x, y, 120)) r.shake(a); };

    function sparks(x, y, z, n, speed, color) {
      for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(0.3, 1) * speed; emit('spark', x, y, { z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: rnd(0.2, 1) * speed, g: 420, drag: 1.5, life: rnd(0.2, 0.6), s: rnd(1, 2.4), c: color || '#ffc24a' }); }
    }
    function chunks3(x, y, z, n, power, color, trail) {
      for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(0.35, 1) * power; emit('chunk', x, y, { z, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.55, vz: rnd(0.7, 1.7) * power, g: 460, life: rnd(1, 2.2), s: rnd(2, 5.5), c: i % 4 === 0 && color ? color : i & 1 ? '#1c1815' : '#4a433c', rot: rnd(0, 6), vr: rnd(-14, 14), trail: trail && i % 2 === 0 }); }
    }
    function smoke(x, y, o) { emit('smoke', x, y, Object.assign({ vx: rnd(2, 12), vy: rnd(-4, 1), vz: rnd(14, 32), life: rnd(1.2, 2.6), s: rnd(6, 12), c: '#1c1918', a: 0.8 }, o)); }
    function fire(x, y, o) { emit('fire', x, y, Object.assign({ vz: rnd(12, 36), life: rnd(0.25, 0.55), s: rnd(5, 10), a: 1 }, o)); }
    function splashFx(x, y, s) {
      emit('ring', x, y, { life: 0.7, s: 4, s2: s * 1.8 + 10, c: '#cfe8ee' });
      for (let i = 0; i < 8 + s * 0.3; i++) { const a = rnd(0, TAU), v = rnd(10, 30 + s); emit('water', x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, vz: rnd(60, 130 + s * 2), g: 380, life: rnd(0.4, 0.9), s: rnd(1.5, 3.5) }); }
      emit('smoke', x, y, { z: 4, vz: 30, life: 0.8, s: s * 0.5 + 6, c: '#dfeef2', a: 0.7 });
    }
    // layered explosion: flash, fireball, shockwave, shrapnel, sparks, black smoke, crater
    function explode(x, y, size, o) {
      o = o || {};
      const s = size * T, z = o.z || 0;
      if (z < 6 && !o.noGround && isWater(x, y)) { splashFx(x, y, s); }
      else if (z < 6 && !o.noGround && size >= 0.55) decal(size >= 1 ? craterArt((Math.random() * 3) | 0) : scorchArt((Math.random() * 3) | 0), x, y, { scale: clamp(size * 0.75, 0.5, 4), life: 45 });
      emit('flash', x, y, { z: z + 6, life: 0.14, s: s * 1.7 + 16 });
      const nf = Math.round(6 + size * 9);
      for (let i = 0; i < nf; i++) { const a = rnd(0, TAU), v = rnd(0, s * 1.9 + 14); emit('fire', x + Math.cos(a) * s * 0.18, y + Math.sin(a) * s * 0.12, { z: z + rnd(0, s * 0.3 + 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: rnd(8, s + 30), drag: 3.5, life: rnd(0.25, 0.5 + size * 0.14), s: rnd(0.22, 0.5) * s + 5 }); }
      if (size >= 0.7) emit('ring', x, y, { z, life: 0.3 + size * 0.06, s: s * 0.3, s2: s * 2.4, c: '#ffe2b0' });
      sparks(x, y, z + 6, Math.round(6 + size * 9), 90 + s * 1.4);
      chunks3(x, y, z + 4, Math.round(2 + size * 5), 55 + s * 0.8, o.color, size >= 0.9);
      const ns = Math.round(3 + size * 5);
      for (let i = 0; i < ns; i++) smoke(x + rnd(-0.4, 0.4) * s, y + rnd(-0.25, 0.25) * s, { z: z + rnd(4, s * 0.5 + 8), life: rnd(1.1, 1.8 + size * 0.5), s: rnd(0.25, 0.55) * s + 6, t: -rnd(0.05, 0.3), vz: rnd(14, 26 + s * 0.3) });
      if (!o.quiet) shakeAt(x, y, Math.min(20, size * 4.2));
    }
    // superweapon / reactor detonation
    function megaBoom(x, y, size) {
      const R = size * T;
      flashAmt = Math.max(flashAmt, onScreen(x, y, R * 2) ? 1 : 0.25);
      r.shake(24);
      decal(craterArt(1), x, y, { scale: clamp(size * 1.1, 2, 6.5), life: 90 });
      decal(scorchArt(2), x, y, { scale: clamp(size * 1.6, 3, 9), life: 90 });
      explode(x, y, Math.min(3.6, size * 0.7), { noGround: true });
      emit('flash', x, y, { z: 30, life: 0.45, s: R * 2.4 });
      emit('ring', x, y, { life: 0.8, s: 20, s2: R * 2.6, c: '#fff2d0' });
      emit('ring', x, y, { life: 1.3, s: 10, s2: R * 1.8, c: '#ff8a2a' });
      for (let i = 0; i < 7 + size; i++) later(rnd(0.08, 0.9), () => { const a = rnd(0, TAU), d = rnd(0.3, 1) * R; explode(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.75, rnd(0.8, 1.7), { quiet: true }); });
      // ground dust wall
      for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, v = R * rnd(1.4, 1.9); emit('smoke', x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: 8, drag: 2, life: rnd(1.4, 2.2), s: rnd(18, 30), c: '#6a5642', a: 0.75 }); }
      // mushroom stem and cap
      for (let i = 0; i < 26; i++) emit('smoke', x + rnd(-14, 14), y + rnd(-8, 8), { z: i * 4, vz: rnd(30, 75), life: rnd(2.4, 4), s: rnd(16, 28), c: '#241c18', a: 0.9 });
      for (let i = 0; i < 26; i++) fire(x + rnd(-12, 12), y, { z: rnd(0, 80), vz: rnd(50, 110), life: rnd(0.6, 1.5), s: rnd(16, 30) });
      for (let i = 0; i < 34; i++) { const a = rnd(0, TAU), v = rnd(10, 55); emit('fire', x, y, { z: rnd(70, 100), vx: Math.cos(a) * v * 1.4, vy: Math.sin(a) * v * 0.6, vz: rnd(40, 80), drag: 1.2, life: rnd(0.9, 2), s: rnd(18, 34) }); smoke(x + Math.cos(a) * 20, y + Math.sin(a) * 10, { z: rnd(90, 130), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, vz: rnd(30, 55), life: rnd(2.6, 4.4), s: rnd(22, 36), t: -rnd(0.2, 0.9) }); }
      chunks3(x, y, 10, 34, 260, null, true);
      for (let i = 0; i < 8; i++) body({ k: 'burn', x: x + rnd(-0.8, 0.8) * R, y: y + rnd(-0.6, 0.6) * R, r: rnd(6, 12), life: rnd(6, 11) });
    }

    function updateBattle(dt) {
      for (let i = queue.length - 1; i >= 0; i--) { const q = queue[i]; q.t -= dt; if (q.t <= 0) { queue.splice(i, 1); q.fn(); } }
      let n = 0;
      const count = parts.length;
      for (let i = 0; i < count; i++) {
        const p = parts[i];
        p.t += dt;
        if (p.t >= p.life) continue;
        if (p.t > 0) {
          if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; if (!p.g) p.vz *= k; }
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
          if (p.g) {
            p.vz -= p.g * dt;
            if (p.z <= 0 && p.vz < 0) {
              p.z = 0;
              if (p.k === 'blood') { if (Math.random() < 0.35) decal(bloodArt((Math.random() * 3) | 0), p.x, p.y, { scale: rnd(0.14, 0.3), life: 12 }); continue; }
              if (p.k === 'water') continue;
              if (p.k === 'chunk' && p.vz < -50) { p.vz *= -0.32; p.vx *= 0.5; p.vy *= 0.5; p.vr *= 0.5; } else { p.vx = p.vy = p.vz = p.vr = 0; p.trail = false; }
            }
          }
          if (p.trail && Math.random() < dt * 30) { fire(p.x, p.y, { z: p.z, s: p.s * 1.3, life: 0.2, vz: 4 }); smoke(p.x, p.y, { z: p.z, s: p.s, life: 0.7, vz: 8, a: 0.55 }); }
        }
        parts[n++] = p;
      }
      for (let i = count; i < parts.length; i++) parts[n++] = parts[i];   // trails emitted this step
      parts.length = n;
      for (let i = decals.length - 1; i >= 0; i--) { const d = decals[i]; d.t += dt; if (d.t >= d.life) decals.splice(i, 1); }
      for (let i = bodies.length - 1; i >= 0; i--) { const b = bodies[i]; b.t += dt; stepBody(b, dt); if (b.t >= b.life) bodies.splice(i, 1); }
      flashAmt = Math.max(0, flashAmt - dt * 1.6);
    }

    function drawDecals() {
      for (const d of decals) {
        const w = d.art.w * d.scale * (d.grow ? Math.min(1, 0.25 + d.t / d.grow) : 1), h = d.art.h * d.scale * (d.grow ? Math.min(1, 0.25 + d.t / d.grow) : 1);
        if (!onScreen(d.x, d.y, Math.max(w, h))) continue;
        ctx.globalAlpha = d.a * Math.min(1, (d.life - d.t) / Math.min(6, d.life * 0.35));
        ctx.drawImage(d.art.c, d.x - w / 2, d.y - h / 2, w, h);
      }
      ctx.globalAlpha = 1;
    }

    const FIRE_STEPS = ['#ffe9a8', '#ffb02a', '#ff6a12', '#c02a08'];
    function drawParticles() {
      // solid matter and smoke
      for (const p of parts) {
        if (p.t < 0 || (p.k !== 'chunk' && p.k !== 'smoke' && p.k !== 'blood' && p.k !== 'water' && p.k !== 'casing')) continue;
        const k = p.t / p.life, y = p.y - p.z;
        if (p.k === 'smoke') {
          const s = p.s * (0.7 + k * 1.5);
          ctx.globalAlpha = p.a * (1 - k) * Math.min(1, p.t * 9);
          ctx.drawImage(puffImg(p.c), p.x - s, y - s, s * 2, s * 2);
        } else if (p.k === 'chunk') {
          ctx.globalAlpha = Math.min(1, (1 - k) * 3);
          const c = Math.cos(p.rot) * p.s, s = Math.sin(p.rot) * p.s;
          poly(ctx, [p.x + c, y + s, p.x - s * 0.7, y + c * 0.7, p.x - c, y - s, p.x + s * 0.5, y - c * 0.5], p.c);
        } else if (p.k === 'casing') { ctx.globalAlpha = 1 - k; rect(ctx, p.x, y, 2.4, 1.4, '#d8a838'); }
        else { ctx.globalAlpha = 1 - k * k; ell(ctx, p.x, y, p.s * 0.6, p.s * (p.k === 'water' ? 1.2 : 0.8), p.k === 'blood' ? '#7a0c08' : '#e4f4f8'); }
      }
      // light
      ctx.globalCompositeOperation = 'lighter';
      for (const p of parts) {
        if (p.t < 0) continue;
        const k = p.t / p.life, y = p.y - p.z;
        if (p.k === 'fire') {
          const s = p.s * (k < 0.2 ? 0.6 + k * 2 : 1.04 - (k - 0.2) * 0.8) * 1.35;
          ctx.globalAlpha = p.a * (1 - k * k) * 0.72;
          ctx.drawImage(glow(FIRE_STEPS[Math.min(3, (k * 4) | 0)]), p.x - s, y - s, s * 2, s * 2);
        } else if (p.k === 'spark') {
          ctx.globalAlpha = 1 - k;
          line(ctx, p.x, y, p.x - p.vx * 0.03, y - (p.vy - p.vz) * 0.03, p.s, p.c);
        } else if (p.k === 'flash') {
          ctx.globalAlpha = 1 - k;
          const s = p.s * (0.6 + k * 0.6);
          ctx.drawImage(glow('#ffd890'), p.x - s, y - s, s * 2, s * 2);
          if (k < 0.5) ctx.drawImage(glow('#ffffff'), p.x - s * 0.5, y - s * 0.5, s, s);
        } else if (p.k === 'ring') {
          const rad = p.s + (p.s2 - p.s) * (1 - (1 - k) * (1 - k));
          ctx.globalAlpha = (1 - k) * 0.85; ctx.beginPath(); ctx.ellipse(p.x, y, rad, rad * 0.68, 0, 0, TAU);
          ctx.lineWidth = Math.max(1, (1 - k) * Math.min(18, 3 + p.s2 * 0.045)); ctx.strokeStyle = p.c; ctx.stroke();
        } else if (p.k === 'arc') {
          ctx.globalAlpha = 1 - k;
          zigzag(ctx, p.x, y, p.x + p.vr, y + p.rot, (Math.random() * 999) | 0, 5);
          ctx.lineWidth = 3; ctx.strokeStyle = '#3aa8ff'; ctx.stroke(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#eaffff'; ctx.stroke();
        }
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }

    // ------------------------------------------------ deaths
    function causeOf(game, rec, x, y) {
      const inf = rec.d.cat === 'infantry';
      if (inf && rec.d.move !== 'air') {
        for (const e of game.entities.values()) {
          if (e.kind === 'unit' && !e.dead && e.def.crusher && Math.abs(e.x - x) < 1 && Math.hypot(e.x - x, e.y - y) < e.def.radius + 0.25 && MC.isEnemy && MC.isEnemy(game, e.owner, rec.owner)) return { mode: 'crush', f: e.facing };
        }
      }
      let out = null;
      for (const f of game.effects || []) {
        const d = Math.hypot(f.x - x, f.y - y), d2 = Math.hypot((f.x2 != null ? f.x2 : f.x) - x, (f.y2 != null ? f.y2 : f.y) - y);
        const fresh = (f.t || 0) < 0.45;
        if (!fresh) continue;
        if (f.kind === 'nuke' && d < (f.size || 4) + 0.6) return { mode: d < (f.size || 4) * 0.45 ? 'fire' : 'blast', sx: f.x, sy: f.y };
        if (f.kind === 'zap' && d2 < 0.6) return { mode: 'zap' };
        if (f.kind === 'explosion' && !seenDeath.has(f) && d < (f.size || 1) + 0.4) out = { mode: Math.random() < 0.22 ? 'fire' : 'blast', sx: f.x, sy: f.y };
        else if (f.kind === 'beam' && (f.size || 1) >= 0.5 && d2 < 0.7) out = out || { mode: 'fire' };
        else if (f.kind === 'hit' && (f.size || 0) >= 0.8 && d < 0.6) out = out || { mode: 'blast', sx: f.x, sy: f.y };
      }
      return out || { mode: 'shot' };
    }
    let seenDeath = new WeakSet();   // sim effects already turned into a death animation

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
      const x = ev.x * T, y = ev.y * T, col = rec.col;
      if (d.kind === 'building') dieBuilding(rec, x, y, col);
      else if (inf) dieSoldier(rec, x, y, col, cause);
      else if (d.cat === 'air') dieAircraft(rec, x, y, col);
      else if (d.cat === 'naval') dieShip(rec, x, y, col);
      else dieVehicle(rec, x, y, col, cause);
    }

    function bloodSpray(x, y, z, n, dx, dy) {
      for (let i = 0; i < n; i++) emit('blood', x, y, { z, vx: dx * rnd(10, 80) + rnd(-30, 30), vy: dy * rnd(8, 50) + rnd(-18, 18), vz: rnd(20, 130), g: 420, life: 1.2, s: rnd(1.4, 3.4) });
    }
    function dieSoldier(rec, x, y, col, cause) {
      let mode = cause.mode;
      const dog = !!(CR[rec.type] && CR[rec.type].quad);
      const a = cause.sx != null ? Math.atan2(y - cause.sy * T, x - cause.sx * T) + rnd(-0.4, 0.4) : rnd(0, TAU);
      const flying = rec.alt > 4;
      if (mode !== 'zap' && mode !== 'crush' && isWater(x, y) && !flying) { splashFx(x, y, 10); bloodSpray(x, y, 8, 10, Math.cos(a), Math.sin(a)); decal(bloodArt(1), x, y, { scale: 0.9, grow: 2, life: 5, a: 0.7 }); return; }
      if (mode === 'crush') {
        decal(bloodArt((Math.random() * 3) | 0), x, y, { scale: 1.25, life: 16 });
        bloodSpray(x, y, 4, 22, Math.cos(cause.f || 0), Math.sin(cause.f || 0));
        chunks3(x, y, 4, 3, 50, col);
        body({ k: 'man', mode, type: rec.type, col, f: rec.f, x, y, z: 0, rot: 0, life: 7, side: 1, dog });
        return;
      }
      if (flying) mode = mode === 'zap' ? 'zap' : 'blast';
      const b = body({ k: 'man', mode, type: rec.type, col, f: rec.f, x, y, z: rec.alt || 0, vx: 0, vy: 0, vz: 0, rot: 0, vr: 0, side: Math.cos(a) >= 0 ? 1 : -1, dog, life: 7, down: false, dx: Math.cos(a), dy: Math.sin(a) });
      if (mode === 'shot') { bloodSpray(x, y, 16, 14, b.dx, b.dy); emit('smoke', x, y, { z: 16, vz: 6, life: 0.35, s: 6, c: '#8a120c', a: 0.9 }); }
      else if (mode === 'blast') {
        b.vx = b.dx * rnd(30, 95); b.vy = b.dy * rnd(20, 60); b.vz = rnd(120, 220); b.vr = b.side * rnd(7, 15); b.life = 8;
        bloodSpray(x, y, 14, 18, b.dx, b.dy);
        chunks3(x, y, 10, 2, 90, col);
      } else if (mode === 'fire') { b.life = 9; }
      else if (mode === 'zap') { b.life = 1.5; }
    }
    function stepBody(b, dt) {
      if (b.k === 'man') {
        if (b.mode === 'shot') {
          if (b.t < 0.22) { b.x += b.dx * 28 * dt; b.y += b.dy * 16 * dt; }
          else if (!b.down && b.t > 0.52) { b.down = true; decal(bloodArt((Math.random() * 3) | 0), b.x + b.side * 9, b.y, { scale: rnd(0.7, 1.05), grow: 2.2, life: 11 }); emit('smoke', b.x, b.y, { vz: 6, life: 0.6, s: 7, c: '#6a5844', a: 0.5 }); }
        } else if (b.mode === 'blast' && !b.down) {
          b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz -= 430 * dt; b.rot += b.vr * dt;
          if (Math.random() < dt * 22) emit('blood', b.x, b.y, { z: b.z + 8, vz: 0, g: 300, life: 1, s: rnd(1.2, 2.4) });
          if (b.z <= 0) {
            b.z = 0; b.down = true; b.rot = b.side * 1.6;
            if (isWater(b.x, b.y)) { splashFx(b.x, b.y, 9); b.life = b.t; return; }
            decal(bloodArt((Math.random() * 3) | 0), b.x, b.y, { scale: rnd(0.65, 1), grow: 1.6, life: 11 });
            bloodSpray(b.x, b.y, 3, 6, 0, 0);
            emit('smoke', b.x, b.y, { vz: 8, life: 0.7, s: 9, c: '#6a5844', a: 0.6 });
          }
        } else if (b.mode === 'fire') {
          if (b.t < 1.9) {
            if (Math.random() < dt * 5) { const a = rnd(0, TAU); b.dx = Math.cos(a); b.dy = Math.sin(a); b.f = a; }
            b.x += b.dx * 34 * dt; b.y += b.dy * 24 * dt;
            if (Math.random() < dt * 34) fire(b.x + rnd(-4, 4), b.y, { z: rnd(4, 24), s: rnd(5, 9) });
            if (Math.random() < dt * 10) smoke(b.x, b.y, { z: 26, s: 4, life: 1, a: 0.6 });
          } else {
            if (!b.down && b.t > 2.2) { b.down = true; b.x0 = b.x; decal(scorchArt(0), b.x, b.y, { scale: 0.45, life: 18 }); }
            if (b.t < 5 && Math.random() < dt * 9) { fire(b.x + rnd(-9, 9), b.y - 2, { s: rnd(3, 6) }); if (Math.random() < 0.4) smoke(b.x, b.y, { z: 8, s: 4, a: 0.5 }); }
          }
        } else if (b.mode === 'zap') {
          if (b.t < 1 && Math.random() < dt * 28) { emit('arc', b.x + rnd(-6, 6), b.y, { z: rnd(2, 28), vr: rnd(-18, 18), rot: rnd(-14, 14), life: 0.09 }); if (Math.random() < 0.3) sparks(b.x, b.y, 16, 2, 80, '#9fe8ff'); }
          if (!b.down && b.t > 1) { b.down = true; decal(ashArt(), b.x, b.y, { life: 14 }); for (let i = 0; i < 6; i++) smoke(b.x + rnd(-6, 6), b.y, { z: rnd(2, 18), s: rnd(4, 8), c: '#57504a' }); }
        }
      } else if (b.k === 'wreck') {
        const tr = b.turret;
        if (tr && !tr.done) {
          tr.x += tr.vx * dt; tr.y += tr.vy * dt; tr.z += tr.vz * dt; tr.vz -= 420 * dt; tr.rot += tr.vr * dt;
          if (Math.random() < dt * 26) { fire(tr.x, tr.y - 16, { z: tr.z, s: 6, life: 0.25 }); smoke(tr.x, tr.y - 16, { z: tr.z, s: 6, life: 1 }); }
          if (tr.z <= 0 && tr.vz < 0) {
            tr.z = 0;
            if (tr.vz < -90) { tr.vz *= -0.3; tr.vx *= 0.4; tr.vy *= 0.4; tr.vr *= 0.35; shakeAt(tr.x, tr.y, 3); sparks(tr.x, tr.y, 2, 8, 90); }
            else { tr.done = true; }
          }
        }
        const k = b.r;
        if (b.t < 10 && Math.random() < dt * (b.t < 5 ? 16 : 7)) fire(b.x + rnd(-k, k) * 0.6, b.y + rnd(-k, k) * 0.3 - 6, { z: rnd(0, 6), s: rnd(0.35, 0.75) * k });
        if (b.t < 14 && Math.random() < dt * (b.t < 6 ? 6 : 3)) smoke(b.x + rnd(-6, 6), b.y - 10, { z: 6, s: rnd(0.4, 0.8) * k, life: rnd(1.6, 3) });
      } else if (b.k === 'burn') {
        const k = Math.min(1, (b.life - b.t) / 4);
        if (Math.random() < dt * 14 * k) fire(b.x + rnd(-b.r, b.r), b.y + rnd(-b.r, b.r) * 0.4, { s: rnd(0.4, 1) * b.r * (0.5 + k * 0.5) });
        if (Math.random() < dt * 4) smoke(b.x, b.y, { z: 8, s: b.r * rnd(0.6, 1.1), life: rnd(1.8, 3.4), a: 0.75 * k + 0.1 });
      } else if (b.k === 'fall') {
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz -= b.g * dt; b.f += b.spin * dt;
        const s = b.big ? 16 : 8;
        if (Math.random() < dt * 40) fire(b.x + rnd(-s, s), b.y - 4, { z: b.z + rnd(-4, 8), s: rnd(0.6, 1.2) * s, vz: 4 });
        if (Math.random() < dt * 26) smoke(b.x, b.y, { z: b.z + 6, s: s * rnd(0.7, 1.1), life: rnd(0.9, 1.8), vz: 10 });
        if (b.big && Math.random() < dt * 3) explode(b.x + rnd(-30, 30), b.y + rnd(-14, 14), rnd(0.5, 0.9), { z: b.z + rnd(0, 20), noGround: true });
        if (b.z <= 0) {
          b.life = b.t;
          explode(b.x, b.y, b.big ? 2.6 : 1.35, { color: b.col });
          if (!isWater(b.x, b.y)) body({ k: 'wreck', type: b.type, col: b.col, x: b.x, y: b.y, f: b.f, r: s + 4, life: 14 });
        }
      } else if (b.k === 'sink') {
        if (b.t < 2.2 && Math.random() < dt * 3.2) explode(b.x + rnd(-24, 24), b.y + rnd(-10, 6), rnd(0.45, 0.85), { z: 10, noGround: true });
        if (b.t < 3.2 && Math.random() < dt * 8) smoke(b.x + rnd(-12, 12), b.y - 12, { s: rnd(7, 13) });
        if (Math.random() < dt * 9) emit('ring', b.x + rnd(-b.r, b.r), b.y + rnd(-6, 8), { life: 0.6, s: 2, s2: rnd(7, 16), c: '#cfe8ee' });
      }
    }
    function dieVehicle(rec, x, y, col, cause) {
      const d = rec.d, big = d.radius >= 0.55 ? 1.35 : d.radius < 0.35 ? 0.55 : 1;
      if (cause.mode === 'zap') for (let i = 0; i < 9; i++) emit('arc', x + rnd(-14, 14), y, { z: rnd(4, 26), vr: rnd(-24, 24), rot: rnd(-18, 18), life: rnd(0.15, 0.6) });
      if (isWater(x, y) && d.move !== 'amphib') { explode(x, y, big, { color: col }); return; }
      explode(x, y, big * 1.15, { color: col, noGround: big < 0.7 });
      if (big < 0.7) { chunks3(x, y, 6, 10, 110, col, true); decal(scorchArt(1), x, y, { scale: 0.55, life: 20 }); return; }
      decal(oilArt(), x, y + 3, { scale: big * 0.8, grow: 3, life: 17 });
      chunks3(x, y, 10, 8, 150, col, true);
      const b = { k: 'wreck', type: rec.type, col, x, y, f: rec.f, tf: rec.tf, r: 17 * big, life: 15 };
      if (V[rec.type] && V[rec.type][1]) { const a = rnd(0, TAU); b.turret = { x, y, z: 4, vx: Math.cos(a) * rnd(30, 75), vy: Math.sin(a) * rnd(18, 45), vz: rnd(190, 280), rot: 0, vr: (Math.random() < 0.5 ? -1 : 1) * rnd(5, 11), done: false }; }
      body(b);
      later(rnd(0.35, 0.8), () => explode(x + rnd(-10, 10), y + rnd(-6, 6), big * 0.6, { z: 8, noGround: true, color: col }));
    }
    function dieAircraft(rec, x, y, col) {
      const big = rec.type === 'e_zeppelin';
      explode(x, y, big ? 1.9 : 0.9, { z: rec.alt, noGround: true, color: col });
      const sp = big ? 18 : 85;
      body({ k: 'fall', type: rec.type, col, x, y, z: Math.max(10, rec.alt), f: rec.f, vx: Math.cos(rec.f) * sp, vy: Math.sin(rec.f) * sp * 0.8, vz: big ? 0 : 20, g: big ? 14 : 62, spin: big ? rnd(-0.4, 0.4) : (Math.random() < 0.5 ? -1 : 1) * rnd(3.5, 6), big, life: 9 });
    }
    function dieShip(rec, x, y, col) {
      explode(x, y, 1.6, { z: 10, noGround: true, color: col });
      splashFx(x, y, 36);
      decal(oilArt(), x, y + 4, { scale: 1.4, grow: 5, life: 18 });
      body({ k: 'sink', type: rec.type, col, x, y, f: rec.f, tf: rec.tf, r: 26, life: 5.5, list: Math.random() < 0.5 ? -0.55 : 0.55 });
    }
    function dieBuilding(rec, x, y, col) {
      const d = rec.d, W = d.size[0] * T, H = d.size[1] * T;
      const cx = rec.cx, cy = rec.cy;
      const size = Math.max(d.size[0], d.size[1]);
      decal(rubbleArt(d.size[0], d.size[1], shade(col, -0.35), (rec.id | 0) % 3), cx, cy, { life: d.role === 'wall' ? 16 : 32, a: d.water ? 0.6 : 1 });
      if (d.role === 'wall') { explode(x, y, 0.6, { noGround: true }); chunks3(x, y, 8, 9, 90, col); return; }
      body({ k: 'collapse', type: rec.type, col, x: cx, y: cy, W, H, life: 1.7 });
      explode(cx, cy, size * 0.6, { z: 16, noGround: true, color: col });
      for (let i = 0; i < 2 + size * 2; i++) later(rnd(0.1, 1.3), () => explode(cx + rnd(-0.45, 0.45) * W, cy + rnd(-0.4, 0.4) * H, rnd(0.6, 1.1), { z: rnd(0, 38), noGround: true, color: col }));
      later(1.35, () => {
        explode(cx, cy, size * 0.8, { color: col, noGround: true });
        for (let i = 0; i < size * 9; i++) smoke(cx + rnd(-0.6, 0.6) * W, cy + rnd(-0.4, 0.45) * H, { vz: rnd(4, 20), vx: rnd(-20, 24), s: rnd(12, 24), c: '#57493c', a: 0.85 });
      });
      for (let i = 0; i < size; i++) body({ k: 'burn', x: cx + rnd(-0.3, 0.3) * W, y: cy + rnd(-0.25, 0.25) * H, r: rnd(7, 11), life: rnd(9, 16) });
    }

    function drawMan(b) {
      const q = !!b.dog;
      let frame = 0, rot = b.rot, z = b.z || 0, alpha = 1, sx = 0, sq = 1, burnt = false, flash = false;
      const lay = q ? 1.45 : 1.6;
      if (b.mode === 'shot') {
        const k = clamp((b.t - 0.22) / 0.3, 0, 1);
        rot = b.t < 0.22 ? -b.side * 0.25 * Math.sin(b.t / 0.22 * Math.PI) : b.side * lay * k * k;
      } else if (b.mode === 'fire') {
        if (b.t < 1.9) { frame = 1 + ((b.t * 14) & 1); rot = Math.sin(b.t * 17) * 0.2; }
        else rot = b.side * lay * clamp((b.t - 1.9) / 0.35, 0, 1);
        burnt = b.t > 0.9;
      } else if (b.mode === 'zap') {
        if (b.t > 1.25) return;
        const ph = (b.t * 22) | 0;
        burnt = b.t > 0.7 || ph % 3 === 0; flash = !burnt && ph % 3 === 1;
        sx = (hash(ph, 3) - 0.5) * 4; frame = ph % 2 ? 1 : 2;
        if (b.t > 1) { sq = 1 - (b.t - 1) * 3.6; alpha = 1 - (b.t - 1) * 4; }
      } else if (b.mode === 'crush') { sq = 0.3; rot = 0; }
      if (alpha <= 0 || sq <= 0) return;
      alpha *= Math.min(1, (b.life - b.t) / 1.6);
      const src = unitSprite(b.type, b.f, b.col, frame, 0);
      const s = burnt ? charred(src) : flash ? tint(src, 'zap', 'rgba(215,245,255,0.92)') : src;
      const mid = q ? 9 : 13;
      const lie = b.mode === 'crush' ? 0 : clamp(Math.abs(rot) / lay, 0, 1);
      if (z > 2) shadowAt(b.x + z * 0.25, b.y + 2, 10, 5, 0.6);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(b.x + sx, b.y - z - mid * sq + (b.z > 2 ? 0 : lie * (mid - 4)));
      ctx.rotate(b.mode === 'blast' && !b.down ? b.rot : rot);
      ctx.scale(b.mode === 'crush' ? 1.25 : 1, sq);
      ctx.drawImage(s.c, -s.ax, -s.ay + mid, s.w, s.h);
      ctx.restore();
    }
    function drawBody(b, t) {
      if (!onScreen(b.x, b.y, 200)) return;
      if (b.k === 'man') { drawMan(b); return; }
      const fade = Math.min(1, (b.life - b.t) / 3);
      if (b.k === 'wreck') {
        ctx.globalAlpha = fade;
        const water = isWater(b.x, b.y);
        if (!water) shadowAt(b.x + 5, b.y + 3, b.r * 1.7, b.r, 0.8);
        const jolt = b.t < 0.3 ? Math.sin(b.t / 0.3 * Math.PI) * 9 : 0;
        blit(charred(unitSprite(b.type, b.f, b.col, 0, 0)), b.x, b.y - jolt);
        const tr = b.turret;
        if (tr) {
          const s = charred(turretSprite(b.type, b.tf != null ? b.tf : b.f, b.col));
          if (tr.z > 1) shadowAt(tr.x + tr.z * 0.25, tr.y, 14, 8, fade * 0.6);
          ctx.save(); ctx.translate(tr.x, tr.y - tr.z - (tr.done ? 6 : 16)); ctx.rotate(tr.done ? tr.rot * 0.15 : tr.rot);
          ctx.drawImage(s.c, -s.ax, -s.ay + 16, s.w, s.h); ctx.restore();
        }
        if (b.t < 10) addGlow(ctx, b.x, b.y - 8, b.r * 2, '#ff6a12', (0.3 + Math.sin(t * 13 + b.x) * 0.08) * (1 - b.t / 10));
        ctx.globalAlpha = 1;
      } else if (b.k === 'burn') addGlow(ctx, b.x, b.y - 4, b.r * 3, '#ff6a12', (0.28 + Math.sin(t * 11 + b.x) * 0.08) * Math.min(1, (b.life - b.t) / 4));
      else if (b.k === 'fall') {
        shadowAt(b.x + b.z * 0.2, b.y + 2, b.big ? 40 : 18, b.big ? 20 : 10, 0.6);
        const s = unitSprite(b.type, b.f, b.col, 0, 0);
        ctx.save(); ctx.translate(b.x, b.y - b.z); ctx.rotate(Math.sin(b.t * (b.big ? 1.6 : 7)) * (b.big ? 0.22 : 0.4));
        ctx.drawImage(s.c, -s.ax, -s.ay, s.w, s.h);
        ctx.globalAlpha = clamp(b.t * 0.8, 0, 0.8); const c = charred(s); ctx.drawImage(c.c, -c.ax, -c.ay, c.w, c.h);
        ctx.restore(); ctx.globalAlpha = 1;
      } else if (b.k === 'sink') {
        const k = b.t / b.life, s = unitSprite(b.type, b.f, b.col, 0, 0);
        const tu = V[b.type] && V[b.type][1] ? turretSprite(b.type, b.tf != null ? b.tf : b.f, b.col) : null;
        ctx.save();
        ctx.beginPath(); ctx.rect(b.x - 90, b.y - 130, 180, 140); ctx.clip();
        ctx.translate(b.x, b.y); ctx.rotate(b.list * Math.min(1, b.t / 3)); ctx.translate(0, Math.pow(k, 1.5) * 52);
        const fa = Math.min(1, (b.life - b.t) / 1.2);
        ctx.globalAlpha = fa; ctx.drawImage(s.c, -s.ax, -s.ay, s.w, s.h); if (tu) ctx.drawImage(tu.c, -tu.ax, -tu.ay, tu.w, tu.h);
        ctx.globalAlpha = fa * clamp(b.t * 0.7, 0, 0.9); const c = charred(s); ctx.drawImage(c.c, -c.ax, -c.ay, c.w, c.h);
        ctx.restore(); ctx.globalAlpha = 1;
        ring(b.x, b.y + 6, b.r * (1 + k * 0.5), 2.4, '#dcefF2', 0.7 * (1 - k));
      } else if (b.k === 'collapse') {
        const k = clamp((b.t - 0.25) / (b.life - 0.25), 0, 1), s = buildingSprite(b.type, b.col, 0);
        const bottom = b.y + b.H / 2 + 4;
        ctx.save();
        ctx.beginPath(); ctx.rect(b.x - b.W / 2 - 30, b.y - b.H / 2 - 120, b.W + 60, bottom - (b.y - b.H / 2 - 120)); ctx.clip();
        ctx.translate(b.x + (Math.random() - 0.5) * 6, bottom); ctx.rotate((hash(b.W, b.x | 0) - 0.5) * 0.3 * k);
        ctx.translate(-b.x, -bottom + k * k * (b.H * 0.7 + 60));
        ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
        blit(s, b.x, b.y);
        ctx.globalAlpha *= clamp(b.t * 0.9, 0, 0.9); blit(charred(s), b.x, b.y);
        ctx.restore(); ctx.globalAlpha = 1;
        addGlow(ctx, b.x, b.y - 10, Math.max(b.W, b.H), '#ff7a1a', 0.45 * (1 - k));
      }
    }

    // remember every entity so that its disappearance can be animated
    function trackEntities(game, pid) {
      for (const e of game.entities.values()) {
        const d = e.def || MC.DEFS[e.type];
        if (!d || e.dead || e.hp <= 0) continue;
        let rec = recs.get(e.id);
        if (!rec) { rec = { id: e.id }; recs.set(e.id, rec); }
        rec.type = e.type; rec.d = d; rec.x = e.x; rec.y = e.y; rec.owner = e.owner;
        rec.f = e.facing || 0; rec.tf = e.turretFacing != null ? e.turretFacing : rec.f;
        rec.col = colorOf(game, e.owner);
        rec.alt = d.cat === 'air' || d.move === 'air' ? (e.altitude != null ? e.altitude : 1) * (CR[e.type] ? 22 : 40) : (e.altitude || 0) * 60;
        rec.hidden = !!e.hidden; rec.selling = e.selling > 0;
        rec.vis = !e.hidden && canSee(game, pid, e);
        if (d.kind === 'building') { const fp = footprint(e, d); rec.cx = (fp[0] + d.size[0] / 2) * T; rec.cy = (fp[1] + d.size[1] / 2) * T; }
        rec.seen = frameNo;
      }
      for (const [id, rec] of recs) if (rec.seen !== frameNo) { recs.delete(id); onGone(game, rec); }
    }

    // turn newly created sim effects into particles
    function ingest(game, vis) {
      for (const f of game.effects || []) {
        if (seenFx.has(f)) continue;
        seenFx.add(f);
        if (f.kind === 'corpse' || f.kind === 'debris' && seenDeath.has(f)) continue;
        if (!vis(f.x, f.y) && f.kind !== 'nuke') continue;
        const x = f.x * T, y = f.y * T, size = clamp(f.size || 0.5, 0.05, 9);
        switch (f.kind) {
          case 'explosion':
            explode(x, y, clamp(size, 0.5, 3.5));
            if (f.color === '#cbd5ff') emit('flash', x, y, { life: 0.2, s: 90 });
            break;
          case 'nuke': megaBoom(x, y, Math.max(3, size)); break;
          case 'muzzle': emit('flash', x, y, { z: 14, life: 0.07, s: 8 + size * 24 }); if (size > 0.5) { smoke(x, y, { z: 14, s: 5, life: 0.8, c: '#8d8880', a: 0.6 }); shakeAt(x, y, 1.2); } break;
          case 'hit': {
            if (isWater(x, y)) { splashFx(x, y, size * 10); break; }
            if (size >= 0.7) { explode(x, y, 0.55, { z: 6, noGround: true, quiet: true }); if (Math.random() < 0.6) decal(scorchArt((Math.random() * 3) | 0), x, y, { scale: 0.4, life: 16 }); }
            else { emit('flash', x, y, { z: 10, life: 0.08, s: 9 }); sparks(x, y, 10, 4, 75, '#ffd880'); emit('smoke', x, y, { z: 6, vz: 16, life: 0.5, s: 4, c: '#77644c', a: 0.7 }); }
            break;
          }
          case 'spark': sparks(x, y, 10, 7, 80, f.color); emit('flash', x, y, { z: 10, life: 0.1, s: 10 }); break;
          case 'debris': chunks3(x, y, 8, Math.round(4 + size * 4), 90, f.color); break;
          case 'smoke': for (let i = 0; i < 4 + size * 3; i++) smoke(x + rnd(-size, size) * T * 0.5, y + rnd(-size, size) * T * 0.3, { z: rnd(0, 14), t: -rnd(0, 0.6), s: rnd(10, 18) }); break;
          case 'splash': splashFx(x, y, size * T * 0.7); break;
        }
      }
    }

    // -------- entity drawing (ctx is in world-pixel space: tile * T)
    function damageFx(e, x, y, rad) {
      const h = e.maxHp ? e.hp / e.maxHp : 1;
      if (h >= 0.55) return;
      if (Math.random() < gdt * (h < 0.28 ? 7 : 4)) smoke(x + rnd(-3, 3), y, { z: rnd(0, 6), s: Math.min(11, 3 + rad * 0.2), c: h < 0.3 ? '#14110f' : '#57524c', life: rnd(0.9, 1.8) });
      if (h < 0.28) {
        if (Math.random() < gdt * 12) fire(x + rnd(-4, 4), y + rnd(-2, 3), { s: rnd(3, 7) });
        addGlow(ctx, x, y, 10, '#ff6a12', 0.6);
      }
    }
    function shieldFx(x, y, rad, t) {
      addGlow(ctx, x, y, rad * 1.4, '#ff9a1a', 0.35 + Math.sin(t * 6) * 0.1);
      ctx.beginPath(); ctx.ellipse(x, y, rad, rad * 0.9, 0, 0, TAU); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,190,80,0.85)'; ctx.stroke();
    }
    function chute(x, y, col) {
      ctx.beginPath(); ctx.arc(x, y - 52, 18, Math.PI, TAU); ctx.quadraticCurveTo(x + 9, y - 57, x, y - 52); ctx.quadraticCurveTo(x - 9, y - 57, x - 18, y - 52); ctx.fillStyle = '#585b42'; ctx.fill();
      rect(ctx, x - 3, y - 68, 6, 10, col);
      for (const a of [-17, 0, 17]) line(ctx, x + a, y - 52, x, y - 22, 0.8, '#c2b49a');
    }

    function drawUnit(game, view, e, t) {
      const d = e.def || MC.DEFS[e.type]; if (!d) return;
      const px = e.x * T, py = e.y * T;
      const air = d.move === 'air' || d.cat === 'air';
      const dropping = !air && (e.altitude || 0) > 0.02;
      const alt = air ? (e.altitude != null ? e.altitude : 1) * (CR[e.type] ? 22 : 40) : dropping ? e.altitude * 60 : 0;
      let type = e.type, col = colorOf(game, e.owner);
      const mine = isAlly(game, view.playerId, e.owner);
      const asTree = e.disguise && e.disguise.type === 'tree';
      if (e.disguise && !asTree && !mine) {
        const dt = typeof e.disguise === 'string' ? e.disguise : e.disguise.type;
        if (MC.DEFS[dt]) type = dt;
        const ow = e.disguise.owner != null ? e.disguise.owner : view.playerId;
        col = colorOf(game, ow);
      }
      const terr = map.terrain[clamp(e.y | 0, 0, map.height - 1) * map.width + clamp(e.x | 0, 0, map.width - 1)];
      const wet = !air && terr === TER().WATER;
      const moving = !!e.moving;
      let alpha = 1;
      if (e.cloaked) alpha = mine ? 0.7 : 0.4;
      if (d.submerged) alpha = Math.min(alpha, e.firingT != null && e.firingT < 1 ? 1 : 0.78);
      ctx.globalAlpha = alpha;
      const crit = !!CR[type];
      const rad = (d.radius || 0.3) * T;
      const face = e.facing || 0, cf = Math.cos(face), sf = Math.sin(face);
      if (wet && d.cat !== 'infantry') {
        ctx.strokeStyle = 'rgba(200,225,230,0.4)'; ctx.lineWidth = 1.6;
        const k = 1 + Math.sin(t * 3 + e.id) * 0.08;
        ctx.beginPath(); ctx.ellipse(px, py, rad * 1.45 * k, rad * 0.85 * k, 0, 0, TAU); ctx.stroke();
        if (moving) {
          for (const a of [-1, 1]) line(ctx, px + cf * rad, py + sf * rad * SQ, px - cf * rad * 3.4 - sf * a * rad * 1.5, py - sf * rad * 2.8 + cf * a * rad * 1.2, 2, 'rgba(220,240,244,0.35)');
          if (Math.random() < gdt * 10) emit('smoke', px - cf * rad * 1.6, py - sf * rad * 1.3, { vz: 2, vx: 0, vy: 0, life: 0.9, s: rad * 0.32, c: '#d5e8ec', a: 0.6 });
        }
      } else if (!wet || crit) shadowAt(px + 4 + alt * 0.25, py + 3 + alt * 0.08, rad * (crit ? 1.5 : 1.9), rad * (crit ? 0.75 : 1.05), air ? 0.55 : 0.9);
      // dust thrown up by heavy movers
      if (moving && !air && !wet && !crit && Math.random() < gdt * 7) emit('smoke', px - cf * rad, py - sf * rad * 0.8 + 2, { vz: rnd(3, 9), vx: rnd(-5, 5), life: rnd(0.6, 1.1), s: rad * 0.3, c: '#8a755a', a: 0.5 });
      let bx = px, by = py - alt, frame = 0, variant = 0;
      if (air) by += Math.sin(t * 2.4 + e.id) * 1.5;
      if (crit) {
        if (moving) { const ph = t * (d.speed || 2) * 6 + e.id; frame = Math.sin(ph) > 0 ? 1 : 2; by -= Math.abs(Math.sin(ph)) * 1.2; }
        if (wet) by += 6;
      } else {
        frame = moving ? 1 + ((t * 12 + e.id) & 1) : type === 'e_squid' ? 1 + ((t * 2 + e.id) & 1) : 0;
        if (d.harvester) variant = e.cargo > 0.6 ? 2 : e.cargo > 0.05 ? 1 : 0;
        if (moving && !air) by += Math.sin(t * 21 + e.id) * 0.45;
        if (wet) by += Math.sin(t * 2 + e.id) * 1.2;
      }
      const tf = e.turretFacing != null ? e.turretFacing : face;
      const recoil = e.firingT != null && e.firingT < 0.14 ? 1 - e.firingT / 0.14 : 0;
      if (recoil) { const k = crit ? 1.5 : 3.5; bx -= Math.cos(tf) * recoil * k; by -= Math.sin(tf) * recoil * k * 0.8; }
      if (dropping) chute(bx, by, col);
      if (asTree || (type === 'm_mirage' && e.cloaked && !moving)) {
        ctx.globalAlpha = 1;
        blit(treeSprite((e.id | 0) % 2), px, py);
        if (mine) lamp(ctx, px, py - 14, col);
      } else {
        blit(unitSprite(type, face, col, frame, variant), bx, by);
        if (V[type] && V[type][1]) blit(turretSprite(type, tf, col), bx, by);
      }
      ctx.globalAlpha = 1;
      // muzzle blast at the business end
      const w = d.weapon && MC.WEAPONS[d.weapon];
      if (w && e.firingT != null && e.firingT < 0.09 && w.type !== 'bite' && w.type !== 'zap' && w.type !== 'beam') {
        const reach = crit ? 16 : rad + 10, mx = bx + Math.cos(tf) * reach, my = by - (crit ? 14 : 16) + Math.sin(tf) * reach * SQ;
        const len = w.damage > 80 ? 22 : w.damage > 40 ? 16 : 9, c = Math.cos(tf), s = Math.sin(tf) * SQ;
        addGlow(ctx, mx, my, len * 1.3, '#ffb02a', 0.95);
        poly(ctx, [mx - s * len * 0.22, my + c * len * 0.22, mx + c * len, my + s * len, mx + s * len * 0.22, my - c * len * 0.22], '#fff2b8');
        for (const a of [-0.75, 0.75]) line(ctx, mx, my, mx + Math.cos(tf + a) * len * 0.55, my + Math.sin(tf + a) * len * 0.45, 2, '#ffd060');
        if (gdt > 0 && w.type === 'bullet' && Math.random() < 0.3) emit('casing', bx, by, { z: 14, vx: -s * 45 + rnd(-10, 10), vy: c * 22, vz: rnd(40, 90), g: 380, life: 0.7 });
      }
      if (wet && crit) ell(ctx, px, py + 1, 11, 4, 'rgba(50,90,104,0.9)');
      if (e.deployed && d.cat === 'infantry') sandbags(ctx, px, py, 14, 7, 0.1, 3.05, 4);
      if (type === 'e_teslatank' && hash((t * 8) | 0, e.id) > 0.7) { addGlow(ctx, bx, by - 35, 15, '#4fd8ff', 0.9); zigzag(ctx, bx, by - 35, bx + (hash((t * 8) | 0, 3) - 0.5) * 30, by - 14, (t * 30) | 0, 4); ctx.lineWidth = 1.2; ctx.strokeStyle = '#dff8ff'; ctx.stroke(); }
      if (type === 'm_prismtank' && !e.cloaked) addGlow(ctx, bx, by - 23, 9, '#59e6ff', 0.3);
      damageFx(e, bx, by - (crit ? 14 : 12), rad);
      if (e.invulnT > 0) shieldFx(bx, by - 8, rad * 1.5 + 4, t);
      if (e.mindControlledBy) { addGlow(ctx, bx, by - (crit ? 34 : 30), 9, '#ff2a1a', 0.8); for (let i = 0; i < 2; i++) { const p = (t * 1.4 + i / 2) % 1; ring(bx, by - (crit ? 34 : 30), 3 + p * 9, 1.4, '#ff5a4a', 1 - p); } }
      return [bx, by];
    }
    function treeSprite(v) { return sprite('tree' + v, 80, 84, 36, 66, (g) => { poly(g, [-3, 0, 6, -5, 36, 9, 26, 15], 'rgba(8,6,4,0.3)'); softShadow(g, 8, 3, 22, 11, 0.6); drawTree(g, theme, v); }); }

    function drawBuildingEnt(game, view, e, t) {
      const d = e.def || MC.DEFS[e.type]; if (!d) return;
      const [tx, ty] = footprint(e, d);
      const cx = (tx + d.size[0] / 2) * T, cy = (ty + d.size[1] / 2) * T;
      const W = d.size[0] * T, H = d.size[1] * T;
      let col = colorOf(game, e.owner);
      if (e.disguise && !isAlly(game, view.playerId, e.owner)) col = NEUTRAL;
      let mask = 0;
      if (d.role === 'wall') {
        const has = (x, y) => walls.has(x + ',' + y);
        mask = (has(tx, ty - 1) ? 1 : 0) | (has(tx + 1, ty) ? 2 : 0) | (has(tx, ty + 1) ? 4 : 0) | (has(tx - 1, ty) ? 8 : 0);
      }
      const ba = e.buildAnim != null ? clamp(e.buildAnim, 0, 1) : 1;
      const sell = e.selling || 0;
      const up = Math.max(0.03, Math.min(ba, 1 - sell));       // fraction erected
      const hh = bHeight(d);
      if (d.role !== 'wall') {
        // long hard shadow toward lower right
        const l = (d.size[0] === 1 ? 30 : 46) * up;
        if (!d.water) poly(ctx, [cx - W / 2 + 4, cy + H / 2 - 3, cx + W / 2 - 3, cy - H / 2 + 6, cx + W / 2 + l, cy - H / 2 + 6 + l * 0.5, cx + W / 2 + l, cy + H / 2 + l * 0.3, cx - W / 2 + l * 0.8, cy + H / 2 + l * 0.3], 'rgba(8,6,5,0.34)');
        shadowAt(cx + W * 0.1, cy + H * 0.16, W * 0.68, H * 0.62, d.water ? 0.5 : 0.75);
      }
      ctx.save();
      if (e.cloaked) ctx.globalAlpha = 0.55;
      if (up < 1) {
        // rises out of the ground behind scaffolding
        ctx.beginPath(); ctx.rect(cx - W / 2 - 30, cy - H / 2 - hh - 20, W + 60, H + hh + 26); ctx.clip();
        ctx.translate(0, (1 - up) * (hh + H * 0.6));
      }
      ctx.translate(cx, cy);
      if (MC.DEFS[e.type]) blit(buildingSprite(e.type, col, mask), 0, 0);
      const powered = !(d.needsPower || d.super) || !(game.players[e.owner] && game.players[e.owner].lowPower);
      if (ba >= 1 && !sell) {
        if (TUR[e.type]) {
          const f = e.turretFacing != null ? e.turretFacing : e.facing != null ? e.facing : 1.2;
          const b = bucket(f, 24);
          const k = e.firingT != null && e.firingT < 0.14 ? (1 - e.firingT / 0.14) * 3 : 0;
          blit(sprite('bt' + e.type + col + b, 80, 90, 40, 62, (g) => TUR[e.type](g, b / 24 * TAU, col)), -Math.cos(f) * k, -Math.sin(f) * k);
          if (e.firingT != null && e.firingT < 0.09) { const mx = Math.cos(f) * 25, my = Math.sin(f) * 20 - (e.type === 'e_aa' ? 27 : e.type === 'm_aa' ? 29 : 14); addGlow(ctx, mx, my, 22, '#ffb02a', 1); line(ctx, mx, my, mx + Math.cos(f) * 13, my + Math.sin(f) * 11, 4, '#fff2b8'); }
        }
        if (ANIM[e.type] && powered) {
          let charge = 0;
          if (d.super) { const p = game.players[e.owner]; const s = p && p.supers && p.supers[d.super]; charge = s ? clamp(s.ready ? 1 : s.charge || 0, 0, 1) : 0; }
          ANIM[e.type](ctx, t + (e.id % 17) * 0.31, col, e, charge);
          ctx.globalAlpha = 1;
        }
        if (e.firingT != null && e.firingT < 0.25 && (e.type === 'm_prism' || e.type === 'e_tesla')) addGlow(ctx, 0, -48, 34, e.type === 'm_prism' ? '#6fe6ff' : '#4fd8ff', 1 - e.firingT * 4);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      if (up < 1) {
        const h = hh * 0.8;
        ctx.globalAlpha = 0.9;
        for (const x of [-0.45, -0.15, 0.15, 0.45]) line(ctx, cx + x * W, cy + H * 0.4, cx + x * W, cy + H * 0.4 - h, 1.6, '#8a6a2a');
        for (let i = 1; i <= 3; i++) line(ctx, cx - W * 0.45, cy + H * 0.4 - h * i / 3, cx + W * 0.45, cy + H * 0.4 - h * i / 3, 1.2, '#8a6a2a');
        ctx.globalAlpha = 1;
        if (Math.random() < gdt * 14) sparks(cx + rnd(-0.45, 0.45) * W, cy + H * 0.3, rnd(6, h), 3, 60, '#ffe0a0');
        if (Math.random() < gdt * 7) emit('smoke', cx + rnd(-0.5, 0.5) * W, cy + H * 0.45, { vz: 8, life: 0.9, s: 9, c: '#7a6650', a: 0.6 });
      }
      // damage
      const hr = e.maxHp ? e.hp / e.maxHp : 1;
      if (hr < 0.55 && d.role !== 'wall') {
        damageFx(e, cx - W * 0.2, cy - 12, W * 0.3);
        if (hr < 0.4 && d.size[0] > 1) damageFx(e, cx + W * 0.22, cy + 4, W * 0.25);
      }
      if (e.invulnT > 0) shieldFx(cx, cy - 16, W * 0.68, t);
      // garrison flag
      if (d.garrison && e.passengers && e.passengers.length) {
        const occ = e.passengers.length;
        const ent = game.entities.get(e.passengers[0]);
        const oc = ent ? colorOf(game, ent.owner) : col;
        banner(ctx, cx + W * 0.32, cy - 8, 36, oc, Math.sin(t * 4) * 2);
        for (let i = 0; i < Math.min(occ, 8); i++) rect(ctx, cx - W * 0.3 + i * 8, cy + H * 0.42, 5, 5, oc);
      }
      if (d.faction === 'neutral' && d.capturable && e.owner >= 0) banner(ctx, cx - W * 0.42, cy + H * 0.36, 34, col, Math.sin(t * 4) * 2);
      return [cx, cy];
    }

    // -------- projectiles & effects (world-pixel space)
    function drawProjectile(p, t) {
      const k = p.kind, x = p.x * T, y = p.y * T;
      let z = p.z || 0;
      if (!z && (k === 'arc' || k === 'missile' || k === 'bomb')) z = Math.sin(clamp(p.t || 0, 0, 1) * Math.PI) * (k === 'bomb' ? 0.4 : 2);
      const zz = clamp(z, 0, 8) * T + (k === 'torpedo' ? 0 : 14);
      const a = Math.atan2((p.ty != null ? p.ty : p.y) - (p.sy != null ? p.sy : p.y), (p.tx != null ? p.tx : p.x) - (p.sx != null ? p.sx : p.x));
      const dx = Math.cos(a), dy = Math.sin(a);
      // screen heading follows the arc
      let sdy = dy;
      if (k === 'arc' || k === 'missile') { const dist = Math.hypot((p.tx - p.sx) || 0, (p.ty - p.sy) || 0) || 1; sdy = dy - Math.cos(clamp(p.t || 0, 0, 1) * Math.PI) * 2 * Math.PI / dist; }
      const n = Math.hypot(dx, sdy) || 1, ux = dx / n, uy = sdy / n;
      const hy = y - zz;
      if (k !== 'torpedo' && z > 0.2) shadowAt(x, y, 7, 4, 0.7);
      const streak = (len, w, c) => line(ctx, x - ux * len, hy - uy * len, x, hy, w, c);
      if (k === 'bullet' || k === 'tracer') { ctx.globalCompositeOperation = 'lighter'; streak(24, 3.6, 'rgba(255,120,20,0.55)'); streak(14, 1.8, '#ffe890'); ctx.globalCompositeOperation = 'source-over'; }
      else if (k === 'flak') { addGlow(ctx, x, hy, 9, '#ff8a1a', 0.95); streak(16, 2.6, '#ffc060'); ell(ctx, x, hy, 2.4, 2.4, '#fff1c4'); }
      else if (k === 'shell') { ctx.globalCompositeOperation = 'lighter'; streak(32, 6, 'rgba(255,100,10,0.35)'); streak(18, 3, 'rgba(255,200,90,0.9)'); ctx.globalCompositeOperation = 'source-over'; addGlow(ctx, x, hy, 10, '#ffb02a', 0.9); ell(ctx, x, hy, 3, 3, '#fff6d0'); }
      else if (k === 'bomb') { ball(ctx, x, hy, 7, '#3a3d34', 9); rect(ctx, x - 6, hy - 14, 12, 4, '#23251f'); ell(ctx, x, hy - 1, 7, 1.6, '#c9a12a'); }
      else if (k === 'torpedo') {
        if (Math.random() < gdt * 30) emit('smoke', x - dx * 8, y - dy * 8, { vz: 0, vx: 0, vy: 0, life: 0.8, s: 4, c: '#e0f0f4', a: 0.7 });
        line(ctx, x - dx * 9, y - dy * 9, x + dx * 6, y + dy * 6, 6, '#24272a'); ell(ctx, x + dx * 7, y + dy * 7, 2.6, 2.6, '#c8432a');
      } else if (k === 'flame' || k === 'gas' || k === 'cryo') {
        const c = k === 'flame' ? '#ff7a18' : k === 'gas' ? '#9ccf3a' : '#8fe6ff';
        ctx.globalCompositeOperation = 'lighter'; streak(18, 5, c); ctx.globalCompositeOperation = 'source-over';
        addGlow(ctx, x, hy, k === 'gas' ? 12 : 10, c, 0.9);
      } else { // rocket, missile, arc (mortar)
        const big = k === 'missile' ? 1.7 : 1;
        if (Math.random() < gdt * 38) emit('smoke', x - ux * 10 * big, y - uy * 4, { z: zz, vz: rnd(-3, 6), vx: rnd(-4, 4), vy: rnd(-3, 3), life: rnd(0.5, 1.1), s: 3.4 * big, c: '#a7a29a', a: 0.75 });
        if (k === 'arc') { streak(20, 2.4, 'rgba(255,190,110,0.6)'); ell(ctx, x, hy, 4, 4, '#1d1c1a'); addGlow(ctx, x - ux * 5, hy - uy * 5, 8, '#ff8a1a', 0.9); }
        else {
          addGlow(ctx, x - ux * 10 * big, hy - uy * 10 * big, 11 * big, '#ff8a1a', 1);
          streak(9 * big, 5.4 * big, '#22211f');
          line(ctx, x - ux * 8 * big, hy - uy * 8 * big, x + ux * 3 * big, hy + uy * 3 * big, 3.6 * big, '#b9bcb2');
          line(ctx, x + ux * 2 * big, hy + uy * 2 * big, x + ux * 6 * big, hy + uy * 6 * big, 2.6 * big, '#a02a1a');
          poly(ctx, [x - ux * 6 * big - uy * 4 * big, hy - uy * 6 * big + ux * 4 * big, x - ux * 3 * big, hy - uy * 3 * big, x - ux * 6 * big + uy * 4 * big, hy - uy * 6 * big - ux * 4 * big], '#3f3a35');
        }
      }
    }
    function ring(x, y, rx, w, color, a) {
      ctx.globalAlpha = clamp(a, 0, 1); ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, rx * 0.72), 0, 0, TAU);
      ctx.lineWidth = Math.max(0.5, w); ctx.strokeStyle = color; ctx.stroke(); ctx.globalAlpha = 1;
    }
    // superweapon inbound: a warhead screaming down on the marked ground
    function inbound(x, y, R, age, delay) {
      const k = clamp(age / delay, 0, 1), hh = (1 - k * k) * 800, mx = x - hh * 0.5, my = y - hh;
      ring(x, y, R * (1.1 - ((age * (1 + k * 3)) % 1) * 0.3), 3, '#ff3a22', 0.85); ring(x, y, R, 1.6, '#ffb02a', 0.6);
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4; line(ctx, x + Math.cos(a) * R * 0.75, y + Math.sin(a) * R * 0.54, x + Math.cos(a) * R * 1.1, y + Math.sin(a) * R * 0.8, 2.4, '#ff3a22'); }
      shadowAt(x, y, 12 + k * R * 0.4, 8 + k * R * 0.28, k);
      ctx.save(); ctx.translate(mx, my); ctx.rotate(Math.atan2(1, 0.5 * (1 - k) + 0.05));
      for (let i = 9; i > 0; i--) addGlow(ctx, -28 - i * 20, Math.sin(i * 3 + age * 30) * 3, 36 - i * 2.4, i < 3 ? '#fff0b0' : '#ff6a12', 0.9 - i * 0.08);
      frr(ctx, -30, -11, 52, 22, 5, '#4a4d46'); rect(ctx, -30, -11, 52, 7, '#8d9088'); rect(ctx, 8, -11, 5, 22, '#c9a12a');
      poly(ctx, [22, -11, 46, 0, 22, 11], '#7a2416'); poly(ctx, [-30, -10, -44, -24, -16, -10], '#2f2a26'); poly(ctx, [-30, 10, -44, 24, -16, 10], '#2f2a26');
      ctx.restore();
    }
    const isWarning = (f) => f.kind === 'ring' && (f.dur || 0) >= 3;
    const IMPACT_KINDS = { explosion: 1, muzzle: 1, hit: 1, smoke: 1, spark: 1, debris: 1, splash: 1, corpse: 1, nuke: 1 };
    function drawEffect(f) {
      if (IMPACT_KINDS[f.kind]) return;   // handled by the particle system
      const x = f.x * T, y = f.y * T;
      const age = f.t || 0, dur = f.dur || 0.6, p = clamp(age / dur, 0, 1), q = 1 - p;
      const size = clamp(f.size || 0.5, 0.05, 9), s = size * T;
      const seed = ((f.x * 97 + f.y * 57) * 3) | 0;
      const x2 = (f.x2 != null ? f.x2 : f.x) * T, y2 = (f.y2 != null ? f.y2 : f.y) * T;
      switch (f.kind) {
        case 'beam': {
          if (size < 0.5) { ctx.globalAlpha = q; line(ctx, x, y - 16, x2, y2 - 14, 2.6, 'rgba(255,170,60,0.6)'); line(ctx, x, y - 16, x2, y2 - 14, 1, '#fff6d0'); ctx.globalAlpha = 1; break; }
          const c = '#3fdcff';
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = q * 0.5; line(ctx, x, y - 26, x2, y2 - 12, (13 * q + 4) * size, c);
          ctx.globalAlpha = q; line(ctx, x, y - 26, x2, y2 - 12, (5 * q + 1) * size, '#b8f6ff'); line(ctx, x, y - 26, x2, y2 - 12, 1.8, '#ffffff');
          ctx.restore();
          addGlow(ctx, x2, y2 - 12, 24 * q + 8, c, q); addGlow(ctx, x, y - 26, 15, c, q);
          if (Math.random() < 0.5) sparks(x2, y2, 10, 2, 90, '#b8f6ff');
          break;
        }
        case 'zap': {
          const c = '#4fc8ff', tall = size >= 2.5;
          const sy = tall ? y - 260 : y - 34, ey = y2 - 10;
          for (let k = 0; k < (tall ? 3 : 2); k++) {
            zigzag(ctx, x + (tall ? (k - 1) * 20 : 0), sy, x2, ey, ((age * 30) | 0) + k * 13 + seed, tall ? 18 : 10);
            ctx.lineJoin = 'miter'; ctx.globalAlpha = q * 0.5; ctx.lineWidth = tall ? 10 : 7; ctx.strokeStyle = c; ctx.stroke();
            ctx.globalAlpha = q; ctx.lineWidth = k ? 1.2 : 2.6; ctx.strokeStyle = '#f4ffff'; ctx.stroke();
          }
          ctx.globalAlpha = 1; addGlow(ctx, x2, ey, tall ? 60 : 20, c, q); if (!tall) addGlow(ctx, x, sy, 13, c, q);
          if (Math.random() < 0.35) sparks(x2, y2, 8, 2, 80, '#bfeaff');
          break;
        }
        case 'heal': ctx.globalAlpha = q; for (let i = 0; i < 4; i++) { const hx = x + (hash(i, seed) - 0.5) * (s + 16), hy = y - 8 - p * 24 - hash(i, seed, 2) * 14; rect(ctx, hx - 1.4, hy - 4.5, 2.8, 9, '#7dff8a'); rect(ctx, hx - 4.5, hy - 1.4, 9, 2.8, '#7dff8a'); } ctx.globalAlpha = 1; break;
        case 'storm': {
          const R = Math.max(2, f.size || 6) * T, fade = clamp(Math.min(age * 2, (dur - age) * 1.5), 0, 1);
          ctx.globalAlpha = 0.38 * fade; ell(ctx, x, y, R * 1.15, R * 0.85, '#05060c');
          const img = puffImg('#14141e'), img2 = puffImg('#343a52');
          for (let i = 0; i < 30; i++) {
            const a = hash(i, 71) * TAU + age * (0.15 + hash(i, 75) * 0.2), d = Math.sqrt(hash(i, 72)) * R;
            const sz = 60 + hash(i, 73) * 50;
            ctx.globalAlpha = 0.72 * fade; ctx.drawImage(i % 3 ? img : img2, x + Math.cos(a) * d - sz, y + Math.sin(a) * d * 0.72 - 210 - sz * 0.6, sz * 2, sz * 1.2);
          }
          ctx.globalAlpha = 1;
          const step = (age * 9) | 0;
          if (hash(step, 5) > 0.5) addGlow(ctx, x + (hash(step, 1) - 0.5) * R, y - 210 + (hash(step, 2) - 0.5) * 60, 130, '#8fa0ff', fade * 0.8);
          break;
        }
        case 'shield': {
          const R = Math.max(0.8, f.size || 1.5) * T, a = Math.min(1, q * 2.5), rr2 = R * Math.min(1, 0.4 + age * 3);
          addGlow(ctx, x, y - 10, rr2 * 1.6, '#ff9a1a', a * 0.6); ring(x, y, rr2, 3, '#ffcf6a', a);
          ctx.globalAlpha = a * 0.8; ctx.strokeStyle = '#ffc04a'; ctx.lineWidth = 1.4;
          for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.ellipse(x, y, rr2, rr2 * 0.72 * k / 3 + rr2 * 0.1, 0, Math.PI, TAU); ctx.stroke(); }
          ctx.globalAlpha = 1;
          break;
        }
        case 'warp': {
          const R = Math.max(0.6, f.size || 1.5) * T;
          addGlow(ctx, x, y - 6, R * 1.6, '#8a3aff', q);
          for (let i = 0; i < 3; i++) { const k = (p * 1.6 + i / 3) % 1; ring(x, y - k * 40, R * (1 - k * 0.6), 4 * (1 - k), i & 1 ? '#e0b8ff' : '#a05ae8', q * 1.5); }
          for (let i = 0; i < 8; i++) { const an = i * TAU / 8 + p * 6, d = R * q; line(ctx, x + Math.cos(an) * d, y - 8 + Math.sin(an) * d * 0.7, x + Math.cos(an) * d, y - 24 + Math.sin(an) * d * 0.7 - p * 20, 1.6 * q, '#f0e0ff'); }
          break;
        }
        case 'ability':
          ring(x2, y2, s * (0.4 + p * 0.7), 4 * q + 1, '#ffd166', q); addGlow(ctx, x2, y2, s * 0.8, '#ffb02a', q * 0.6);
          break;
        case 'text':
          ctx.globalAlpha = clamp(q * 2.5, 0, 1); ctx.font = '900 13px Impact, "Arial Narrow", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
          ctx.lineWidth = 3.5; ctx.strokeStyle = '#0c0a09'; ctx.strokeText(String(f.text || ''), x, y - 20 - p * 22); ctx.fillStyle = f.color || '#ffcf3a'; ctx.fillText(String(f.text || ''), x, y - 20 - p * 22); ctx.globalAlpha = 1;
          break;
        case 'ring':
          if (isWarning(f)) inbound(x, y, s, age, dur);
          else ring(x, y, s * (0.3 + p * 0.9), 3 * q + 1, f.color || '#ffffff', q);
          break;
        default: addGlow(ctx, x, y, s, f.color || '#ffffff', q);
      }
    }

    function healthBar(x, y, w, ratio) {
      const n = clamp(Math.round(w / 5), 5, 24), pw = w / n;
      rect(ctx, x - w / 2 - 1.5, y - 1.5, w + 3, 7, 'rgba(8,7,6,0.9)');
      const col = ratio > 0.55 ? '#6fd83a' : ratio > 0.28 ? '#f0b020' : '#f03a22';
      const lit = Math.max(1, Math.ceil(ratio * n));
      for (let i = 0; i < n; i++) rect(ctx, x - w / 2 + i * pw, y, pw - 1, 4, i < lit ? col : '#35302a');
    }
    function selRing(x, y, rx, ry, color, t) {
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.stroke();
      ctx.lineWidth = 1.6; ctx.strokeStyle = color; ctx.setLineDash([rx * 0.5, rx * 0.3]); ctx.lineDashOffset = -t * 16; ctx.stroke(); ctx.setLineDash([]);
    }
    function corners(x, y, w, h, color) {
      const k = Math.min(w, h) * 0.22;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const cx = x + sx * w / 2, cy = y + sy * h / 2;
        ctx.moveTo(cx - sx * k, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy - sy * k);
      }
      ctx.lineCap = 'butt'; ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke(); ctx.lineCap = 'round';
    }

    function updateFog(game, pid) {
      const p = game.players[pid];
      if (!p || !p.visible || !p.explored) return false;
      const W = map.width, H = map.height;
      if (!fog) { fog = mkCanvas(W + 2, H + 2); fogCtx = fog.getContext('2d'); fogData = fogCtx.createImageData(W + 2, H + 2); fogBuf = new Float32Array(W * H); fogTick = -999; }
      if (Math.abs((game.tick || 0) - fogTick) < 4) return true;
      fogTick = game.tick || 0;
      for (let i = 0; i < W * H; i++) fogBuf[i] = p.visible[i] ? 0 : p.explored[i] ? 115 : 255;
      const d = fogData.data;
      for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) {
        let sum = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) sum += fogBuf[clamp(y + oy, 0, H - 1) * W + clamp(x + ox, 0, W - 1)] * (ox && oy ? 1 : ox || oy ? 2 : 4);
        const j = ((y + 1) * (W + 2) + x + 1) * 4;
        d[j] = 9; d[j + 1] = 9; d[j + 2] = 11; d[j + 3] = sum / 16;
      }
      fogCtx.putImageData(fogData, 0, 0);
      return true;
    }

    // ------------------------------------------------ main draw
    r.draw = (game, view) => {
      if (!game || !game.map) return;
      view = view || {};
      if (game.map !== map) {
        setMap(game.map);
        const s = map.starts && map.starts[view.playerId || 0];
        if (s && !camera.x && !camera.y) { camera.x = s.x; camera.y = s.y; }
      }
      if (game !== curGame) { curGame = game; resetBattle(); seenDeath = new WeakSet(); lastGameT = game.time || 0; }
      if (canvas.clientWidth && (Math.abs(canvas.clientWidth - vw) > 1 || Math.abs(canvas.clientHeight - vh) > 1)) r.resize();
      clampCam();
      frameNo++;
      const t = game.time || 0;
      gdt = clamp(t - lastGameT, 0, 0.12); lastGameT = t;
      const now = performance.now() / 1000;
      const rdt = Math.min(0.1, now - lastT); lastT = now;
      const want = dpr * camera.zoom;
      const q = want <= 0.85 ? 0.75 : want <= 1.2 ? 1 : want <= 1.75 ? 1.5 : want <= 2.4 ? 2 : 3;
      if (q !== res) { res = q; sprites = new Map(); }

      const s = scale();
      let ox = vw / 2 - camera.x * s, oy = vh / 2 - camera.y * s;
      bounds.x0 = -ox / camera.zoom; bounds.y0 = -oy / camera.zoom; bounds.x1 = (vw - ox) / camera.zoom; bounds.y1 = (vh - oy) / camera.zoom;

      const pid = view.playerId;
      const me = pid != null ? game.players[pid] : null;
      const explored = me && me.explored;
      const W = map.width, H = map.height, K = TER();
      const vis = (x, y) => {
        if (!me || !me.visible) return true;
        const ix = x | 0, iy = y | 0;
        return ix < 0 || iy < 0 || ix >= W || iy >= H || !!me.visible[iy * W + ix];
      };

      // battle simulation (visual only)
      trackEntities(game, pid);
      ingest(game, vis);
      if (gdt > 0) updateBattle(gdt);

      if (shakeAmt > 0.2) { ox += (Math.random() - 0.5) * shakeAmt; oy += (Math.random() - 0.5) * shakeAmt; shakeAmt *= Math.pow(0.02, rdt); } else shakeAmt = 0;
      ox = Math.round(ox * dpr) / dpr; oy = Math.round(oy * dpr) / dpr;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0b0a09'; ctx.fillRect(0, 0, vw, vh);
      const worldTf = () => ctx.setTransform(dpr * camera.zoom, 0, 0, dpr * camera.zoom, ox * dpr, oy * dpr);
      worldTf();
      const tx0 = Math.max(0, Math.floor(-ox / s)), ty0 = Math.max(0, Math.floor(-oy / s));
      const tx1 = Math.min(W, Math.ceil((vw - ox) / s)), ty1 = Math.min(H, Math.ceil((vh - oy) / s));

      // terrain chunks
      const cres = camera.zoom * dpr < 0.8 ? 0.75 : camera.zoom * dpr < 1.25 ? 1 : 1.5;
      let visCount = 0, built = 0;
      for (let cy = Math.floor(ty0 / CH); cy * CH < ty1; cy++) for (let cx = Math.floor(tx0 / CH); cx * CH < tx1; cx++) {
        visCount++;
        const key = cx + ',' + cy;
        let c = chunks.get(key);
        let sum = c ? c.sum : 0;
        const check = !c || (frameNo + cx * 7 + cy * 13) % 45 === 0;
        if (check) {
          sum = 0;
          for (let y = cy * CH - 2; y < (cy + 1) * CH + 2; y++) for (let x = cx * CH - 2; x < (cx + 1) * CH + 2; x++) if (x >= 0 && y >= 0 && x < W && y < H) { const v = map.terrain[y * W + x]; sum = (Math.imul(sum, 31) + (v === K.TREE ? 0 : v)) | 0; }
        }
        // repaint at most a few per frame when only the resolution changed
        if (!c || sum !== c.sum || (c.res !== cres && built < 2)) {
          const cv = mkCanvas(CH * T * cres, CH * T * cres);
          paintChunk(cv, map, cx, cy, cres, theme, decorIdx);
          c = { cv, sum, res: cres }; built++;
        }
        chunks.delete(key); chunks.set(key, c);
        const wT = Math.min(CH, W - cx * CH), hT = Math.min(CH, H - cy * CH);
        ctx.drawImage(c.cv, 0, 0, wT * T * c.res, hT * T * c.res, cx * CH * T, cy * CH * T, wT * T + 0.6, hT * T + 0.6);
      }
      const cap = Math.max(36, visCount + 6);
      while (chunks.size > cap) chunks.delete(chunks.keys().next().value);

      // water glints + ore
      const waves = [[], [], []];
      for (let y = ty0; y < ty1; y++) for (let x = tx0; x < tx1; x++) {
        const i = y * W + x;
        if (map.terrain[i] === K.WATER) {
          const h = hash(x, y, 50);
          if (h < 0.3 && x > 0 && y > 0 && x < W - 1 && y < H - 1 && map.terrain[i - 1] === K.WATER && map.terrain[i + 1] === K.WATER && map.terrain[i + W] === K.WATER && map.terrain[i - W] === K.WATER) {
            const ph = Math.sin(t * 1.4 + h * 40);
            if (ph > 0) waves[ph > 0.75 ? 2 : ph > 0.4 ? 1 : 0].push((x + h * 2) * T + Math.sin(t * 0.6 + h * 20) * 6, (y + 0.3 + h) * T);
          }
        } else if (map.ore && map.ore[i] > 0 && (!explored || explored[i])) {
          const gem = map.gems && map.gems[i] ? 1 : 0;
          const fr = map.ore[i] / (gem ? maxGem : maxOre);
          const lv = fr > 0.6 ? 2 : fr > 0.25 ? 1 : 0, v = (hash(x, y, 51) * 4) | 0;
          blit(sprite('ore' + gem + lv + v, 52, 56, 26, 32, (g) => drawOre(g, gem, lv, v)), (x + 0.5) * T, (y + 0.55) * T);
          if (hash(x, y, (t * 2) | 0) > (gem ? 0.94 : 0.98)) addGlow(ctx, (x + hash(x, y, 52)) * T, (y + hash(x, y, 53) * 0.6) * T, 7 * Math.sin((t * 2 % 1) * Math.PI), '#fff0b0', 1);
        }
      }
      ctx.lineCap = 'round'; ctx.lineWidth = 1.4;
      waves.forEach((w, k) => {
        if (!w.length) return;
        ctx.beginPath();
        for (let i = 0; i < w.length; i += 2) { ctx.moveTo(w[i] - 9, w[i + 1]); ctx.quadraticCurveTo(w[i], w[i + 1] - 3, w[i] + 9, w[i + 1]); }
        ctx.strokeStyle = 'rgba(190,220,230,' + (0.09 + k * 0.09) + ')'; ctx.stroke();
      });

      drawDecals();

      // gather objects
      const ground = [], flying = [], shown = [];
      walls.clear();
      const selected = view.selected || new Set();
      const pad2 = 4;
      for (const e of game.entities.values()) {
        const d = e.def || MC.DEFS[e.type];
        if (!d || e.dead) continue;
        if (d.role === 'wall') { const fp = footprint(e, d); walls.set(fp[0] + ',' + fp[1], e); }
        if (e.hidden) continue;
        if (e.x < tx0 - pad2 || e.x > tx1 + pad2 || e.y < ty0 - pad2 || e.y > ty1 + pad2 + 1) continue;
        if (!canSee(game, pid, e)) continue;
        if (e.kind === 'building' || d.kind === 'building') { const fp = footprint(e, d); ground.push([d.water ? fp[1] + d.size[1] * 0.5 : fp[1] + d.size[1] - 0.45, e]); }
        else if (d.move === 'air' || d.cat === 'air') flying.push([e.y, e]);
        else ground.push([e.y, e]);
        shown.push(e);
      }
      for (let y = Math.max(0, ty0 - 1); y < Math.min(H, ty1 + 2); y++) for (let x = Math.max(0, tx0 - 1); x < Math.min(W, tx1 + 1); x++) {
        const i = y * W + x;
        if (map.terrain[i] === K.TREE && (!explored || explored[i])) ground.push([y + 0.65, null, x, y]);
      }
      // bonus crates: [sortY, null, x, y, isCrate]
      for (const c of game.crates || []) {
        const ix = c.x | 0, iy = c.y | 0;
        if (ix < tx0 - 1 || ix > tx1 || iy < ty0 - 1 || iy > ty1) continue;
        if (!explored || explored[iy * W + ix]) ground.push([c.y, null, c.x, c.y, true]);
      }
      // wrecks and the fallen: [sortY, null, body]
      for (const b of bodies) {
        if (b.k === 'fall') flying.push([b.y / T, null, b]);
        else ground.push([b.y / T - (b.k === 'man' && b.down ? 0.35 : b.k === 'collapse' ? -b.H / T / 2 + 0.45 : 0), null, b]);
      }
      ground.sort((a, b) => a[0] - b[0]); flying.sort((a, b) => a[0] - b[0]);

      // ground decals: selection rings and rally lines
      for (const e of shown) {
        const sel = selected.has(e.id), hov = view.hoverId === e.id;
        if (!sel && !hov) continue;
        const d = e.def || MC.DEFS[e.type];
        const color = e.owner === pid ? '#9dff6a' : isAlly(game, pid, e.owner) ? '#6fd8ff' : e.owner < 0 ? '#ffcf3a' : '#ff4a32';
        ctx.globalAlpha = sel ? 1 : 0.6;
        if (d.kind === 'building') {
          const fp = footprint(e, d);
          corners((fp[0] + d.size[0] / 2) * T, (fp[1] + d.size[1] / 2) * T, d.size[0] * T + 4, d.size[1] * T + 4, color);
          if (sel && e.owner === pid && e.rallyX != null && e.rallyY != null && (e.rallyX || e.rallyY)) {
            const rx = e.rallyX * T, ry = e.rallyY * T;
            ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 22;
            line(ctx, (fp[0] + d.size[0] / 2) * T, (fp[1] + d.size[1] / 2) * T, rx, ry, 1.6, color); ctx.setLineDash([]);
            ring(rx, ry, 9, 1.6, color, 1);
            banner(ctx, rx, ry, 30, colorOf(game, pid), Math.sin(t * 5) * 2);
          }
        } else selRing(e.x * T, e.y * T + 2, (d.radius || 0.3) * T * 1.45 + 2, (d.radius || 0.3) * T * 0.95 + 1, color, t);
        ctx.globalAlpha = 1;
      }

      const anchors = new Map();
      const drawEnt = (e) => {
        const d = e.def || MC.DEFS[e.type];
        const a = d.kind === 'building' ? drawBuildingEnt(game, view, e, t) : drawUnit(game, view, e, t);
        if (a) anchors.set(e.id, a);
      };
      for (const o of ground) {
        if (o[1]) { drawEnt(o[1]); continue; }
        if (o.length === 3) { drawBody(o[2], t); continue; }
        if (o[4]) {
          // military supply crate with a beacon
          const px = o[2] * T, py = o[3] * T;
          shadowAt(px + 6, py + 7, 20, 10, 0.9);
          box(ctx, px, py, 24, 16, 13, '#565a38');
          rect(ctx, px - 12, py - 12, 3, 20, '#2a2c1c'); rect(ctx, px + 9, py - 12, 3, 20, '#2a2c1c');
          hazard(ctx, px - 8, py + 1, 16, 4);
          star5(px, py - 13, 5, '#e8e0c8');
          lamp(ctx, px + 9, py - 21, (t * 2.5 | 0) & 1 ? '#ffb02a' : '#5a3a10');
          continue;
        }
        const x = o[2], y = o[3], h = hash(x, y, 60);
        const v = h < 0.45 ? 1 : h < 0.58 ? 2 : 0;
        const sp = treeSprite(v), k = 0.85 + hash(x, y, 61) * 0.34;
        const bx = (x + 0.5 + (hash(x, y, 62) - 0.5) * 0.3) * T, by = (y + 0.65) * T;
        const sway = Math.sin(t * 1.3 + x * 0.7 + y * 0.4) * 0.022;
        ctx.save(); ctx.translate(bx, by); ctx.transform(1, 0, sway, 1, 0, 0);
        ctx.drawImage(sp.c, -sp.ax * k, -sp.ay * k, sp.w * k, sp.h * k);
        ctx.restore();
      }

      // air units, projectiles, particles, effects
      for (const o of flying) { if (o[1]) drawEnt(o[1]); else drawBody(o[2], t); }
      for (const p of game.projectiles || []) {
        if (p.x < tx0 - 3 || p.x > tx1 + 3 || p.y < ty0 - 3 || p.y > ty1 + 10 || !vis(p.x, p.y)) continue;
        drawProjectile(p, t);
      }
      drawParticles();
      const late = [];
      for (const f of game.effects || []) {
        if (f.kind === 'storm' || isWarning(f)) { late.push(f); continue; }
        const x2 = f.x2 != null ? f.x2 : f.x, y2 = f.y2 != null ? f.y2 : f.y;
        if (Math.max(f.x, x2) < tx0 - 8 || Math.min(f.x, x2) > tx1 + 8 || Math.max(f.y, y2) < ty0 - 8 || Math.min(f.y, y2) > ty1 + 8) continue;
        if (!vis(f.x, f.y) && !vis(x2, y2)) continue;
        drawEffect(f);
      }

      // fog of war
      if (me && updateFog(game, pid)) {
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(fog, -T, -T, (W + 2) * T, (H + 2) * T);
      }
      // super weapons are visible through the fog
      for (const f of late) drawEffect(f);

      // overlays
      for (const e of shown) {
        const a = anchors.get(e.id); if (!a) continue;
        const d = e.def || MC.DEFS[e.type];
        const sel = selected.has(e.id), hov = view.hoverId === e.id;
        const isB = d.kind === 'building';
        const ratio = e.maxHp ? clamp(e.hp / e.maxHp, 0, 1) : 1;
        const top = isB ? a[1] - d.size[1] * T / 2 - (d.size[0] === 1 ? 30 : 34) : a[1] - (CR[e.type] ? 36 * (CR[e.type].s || 1) + 5 : e.type === 'e_zeppelin' ? 62 : 38);
        const w = isB ? d.size[0] * T * 0.8 : Math.max(22, (d.radius || 0.3) * T * 2);
        const mine = e.owner === pid;
        if (sel || hov || (ratio < 0.35 && mine)) healthBar(a[0], top, w, ratio);
        if (e.vet > 0) for (let i = 0; i < Math.min(2, e.vet); i++) {
          const vx = a[0] + w / 2 + 7, vy = top + 6 - i * 5;
          line(ctx, vx - 4, vy + 2, vx, vy - 1.5, 3.6, '#0c0a08'); line(ctx, vx, vy - 1.5, vx + 4, vy + 2, 3.6, '#0c0a08');
          line(ctx, vx - 4, vy + 2, vx, vy - 1.5, 1.8, '#ffc53a'); line(ctx, vx, vy - 1.5, vx + 4, vy + 2, 1.8, '#ffc53a');
        }
        if (sel && d.harvester && mine) { rect(ctx, a[0] - w / 2, top + 8, w, 3, 'rgba(8,7,6,0.85)'); if (e.cargo > 0) rect(ctx, a[0] - w / 2, top + 8, w * clamp(e.cargo, 0, 1), 3, '#f0b020'); }
        if (sel && mine && d.transport) for (let i = 0; i < Math.min(d.transport, 12); i++) rect(ctx, a[0] - w / 2 + i * 5, top + 9, 4, 4, e.passengers && i < e.passengers.length ? '#e8f0d8' : 'rgba(8,7,6,0.75)');
        if (sel && mine && d.needsPad && d.ammo) for (let i = 0; i < d.ammo; i++) rect(ctx, a[0] - w / 2 + i * 6, top + 9, 4, 5, i < (e.ammo || 0) ? '#ffc53a' : 'rgba(8,7,6,0.75)');
        if (isB && mine && me) {
          const prim = me.primary && d.produces && me.primary[d.produces] === e.id;
          if (prim && sel) { rect(ctx, a[0] - 27, a[1] + d.size[1] * T / 2 - 8, 54, 13, 'rgba(8,7,6,0.88)'); ctx.font = '900 9px Impact, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffc53a'; ctx.fillText('PRIMARY', a[0], a[1] + d.size[1] * T / 2 + 2); }
          if (e.repairing) {
            ctx.save(); ctx.translate(a[0], a[1] - 18); const k = 1 + Math.sin(t * 7) * 0.1; ctx.scale(k, k);
            rect(ctx, -10, -10, 20, 20, 'rgba(8,7,6,0.85)'); ctx.rotate(Math.sin(t * 6) * 0.5); line(ctx, -4, 4, 3, -3, 3, '#9dff6a'); ctx.beginPath(); ctx.arc(3.5, -3.5, 3.5, 0.3, 5); ctx.lineWidth = 2.2; ctx.strokeStyle = '#9dff6a'; ctx.stroke(); ctx.restore();
          }
          if (me.lowPower && (d.needsPower || d.super || d.radar) && (t * 2 | 0) & 1) { rect(ctx, a[0] + 2, a[1] - 17, 20, 22, 'rgba(8,7,6,0.85)'); poly(ctx, [a[0] + 14, a[1] - 14, a[0] + 7, a[1] - 5, a[0] + 12, a[1] - 5, a[0] + 10, a[1] + 2, a[0] + 17, a[1] - 8, a[0] + 12, a[1] - 8], '#ffc520'); }
        }
      }

      // placement ghost
      const pl = view.placing;
      if (pl && MC.DEFS[pl.type]) {
        const d = MC.DEFS[pl.type], col = colorOf(game, pid);
        const cx = (pl.tx + d.size[0] / 2) * T, cy = (pl.ty + d.size[1] / 2) * T;
        ctx.globalAlpha = 0.65;
        blit(buildingSprite(pl.type, col, 0), cx, cy);
        if (TUR[pl.type]) { ctx.save(); ctx.translate(cx, cy); TUR[pl.type](ctx, 1.2, col); ctx.restore(); }
        ctx.globalAlpha = 1;
        for (let y = 0; y < d.size[1]; y++) for (let x = 0; x < d.size[0]; x++) {
          rr(ctx, (pl.tx + x) * T + 1.5, (pl.ty + y) * T + 1.5, T - 3, T - 3, 2);
          ctx.fillStyle = pl.ok ? 'rgba(120,255,80,0.24)' : 'rgba(255,50,30,0.38)'; ctx.fill();
          ctx.lineWidth = 1.6; ctx.strokeStyle = pl.ok ? '#b6ff8a' : '#ff7a62'; ctx.stroke();
        }
        if (d.weapon && MC.WEAPONS[d.weapon]) ring(cx, cy, MC.WEAPONS[d.weapon].range * T, 2, '#ff8a5a', 0.55);
      }

      // super targeting reticle
      const tg = view.targeting;
      if (tg && tg.x != null) {
        const sd = MC.SUPERS && MC.SUPERS[tg.super];
        const R = (tg.radius || (sd && sd.radius) || 2) * T, x = tg.x * T, y = tg.y * T;
        const col = { blink: '#c08aff', storm: '#8fb0ff', shield: '#ffb02a', comet: '#ff4a32', paradrop: '#b8d86a' }[tg.super] || '#ffffff';
        ctx.save(); ctx.translate(x, y);
        ctx.globalAlpha = 0.16 + Math.sin(now * 6) * 0.06; ell(ctx, 0, 0, R, R, col); ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.lineWidth = 2.4; ctx.strokeStyle = col; ctx.setLineDash([16, 8]); ctx.lineDashOffset = -now * 30; ctx.stroke(); ctx.setLineDash([]);
        ctx.rotate(now * 0.8);
        for (let i = 0; i < 4; i++) { ctx.rotate(TAU / 4); line(ctx, R - 16, 0, R + 10, 0, 3, col); line(ctx, 8, 0, 18, 0, 2, col); }
        ctx.restore();
      }

      // command markers
      for (const m of view.markers || []) {
        let age = m.t || 0;
        if (age > 3 && view.time != null) age = view.time - m.t;
        if (age < 0 || age > 1.2) continue;
        const p = clamp(age / 0.8, 0, 1), x = m.x * T, y = m.y * T;
        const col = /attackmove/i.test(m.kind) ? '#ffa020' : /attack|force|enemy/.test(m.kind) ? '#ff3a22' : /rally/.test(m.kind) ? '#ffd23a' : '#9dff6a';
        ring(x, y, 22 * (1 - p * 0.6), 2, col, 1 - p);
        ctx.globalAlpha = 1 - p * p;
        for (let i = 0; i < 4; i++) {
          const a = i * TAU / 4 + Math.PI / 4, d = 8 + (1 - p) * 16, cx = Math.cos(a), cy = Math.sin(a) * 0.8;
          poly(ctx, [x + cx * d * 0.45, y + cy * d * 0.45, x + cx * d - cy * 6, y + cy * d + cx * 5, x + cx * d * 0.82, y + cy * d * 0.82, x + cx * d + cy * 6, y + cy * d - cx * 5], col);
        }
        ctx.globalAlpha = 1;
      }

      // screen space: vignette, detonation flash, drag box
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!vignette) {
        vignette = mkCanvas(256, 256);
        const g = vignette.getContext('2d'), gr = g.createRadialGradient(128, 128, 60, 128, 128, 182);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.5)');
        g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
      }
      ctx.drawImage(vignette, 0, 0, vw, vh);
      if (flashAmt > 0.01) { ctx.fillStyle = 'rgba(255,236,200,' + Math.min(0.85, flashAmt * flashAmt) + ')'; ctx.fillRect(0, 0, vw, vh); }
      const dr = view.dragRect;
      if (dr) {
        const x = Math.min(dr.x0, dr.x1), y = Math.min(dr.y0, dr.y1), w = Math.abs(dr.x1 - dr.x0), h = Math.abs(dr.y1 - dr.y0);
        ctx.fillStyle = 'rgba(150,255,100,0.08)'; ctx.fillRect(x, y, w, h);
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.strokeRect(x, y, w, h); ctx.lineWidth = 1.3; ctx.strokeStyle = '#9dff6a'; ctx.strokeRect(x, y, w, h);
      }
    };
    function star5(x, y, rad, c) {
      const pts = [];
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i & 1 ? rad * 0.42 : rad; pts.push(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.8); }
      poly(ctx, pts, c);
    }

    // ------------------------------------------------ minimap
    const miniFit = (c2) => {
      const k = Math.min(c2.width / map.width, c2.height / map.height);
      return { k, ox: (c2.width - map.width * k) / 2, oy: (c2.height - map.height * k) / 2 };
    };
    r.drawMinimap = (c2, game, view) => {
      if (!c2 || !game || !game.map) return;
      if (game.map !== map) setMap(game.map);
      const g = c2.getContext('2d'), W = map.width, H = map.height, K = TER();
      view = view || {};
      const pid = view.playerId, me = pid != null ? game.players[pid] : null;
      const now = performance.now() / 1000;
      if (!mini || now - miniT > 1) {
        if (!mini) mini = mkCanvas(W, H);
        miniT = now;
        const mg = mini.getContext('2d'), img = mg.createImageData(W, H), d = img.data;
        const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
        const pal = [];
        pal[K.GRASS] = rgb(theme.grass); pal[K.SAND] = rgb(theme.sand); pal[K.WATER] = rgb(theme.water); pal[K.ROCK] = rgb(shade(theme.rock, -0.3));
        pal[K.ROAD] = rgb(theme.road); pal[K.BRIDGE] = [119, 114, 106]; pal[K.TREE] = rgb(theme.leaf[0]);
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
      const haveFog = me && updateFog(game, pid);
      if (haveFog) g.drawImage(fog, -1, -1);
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
      if (game && game.map && game.map !== map) setMap(game.map);
      if (!map) return { x: 0, y: 0 };
      const f = miniFit(c2);
      const sx = px * (c2.clientWidth ? c2.width / c2.clientWidth : 1), sy = py * (c2.clientHeight ? c2.height / c2.clientHeight : 1);
      return { x: clamp((sx - f.ox) / f.k, 0, map.width), y: clamp((sy - f.oy) / f.k, 0, map.height) };
    };

    r.resize();
    return r;
  }

  MC.Renderer = { create };
})();
