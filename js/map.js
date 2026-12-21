// Mochi Command — map generation. No DOM.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const T = MC.TERRAIN = { GRASS: 0, SAND: 1, WATER: 2, ROCK: 3, ROAD: 4, BRIDGE: 5, TREE: 6 };

  // mulberry32
  MC.makeRng = function (seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function makeNoise(seed) {
    const hash = (x, y) => {
      let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
      h = Math.imul(h ^ (h >>> 13), 1103515245);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
  }

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    let t = ((px - ax) * dx + (py - ay) * dy) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }

  MC.createMap = function (opts) {
    opts = opts || {};
    const width = opts.width || 96, height = opts.height || width;
    const seed = (opts.seed === undefined ? 1234 : opts.seed) | 0;
    const theme = ['meadow', 'snow', 'desert', 'islands'].includes(opts.theme) ? opts.theme : 'meadow';
    const N = Math.max(2, Math.min(8, opts.players || 2));
    const islands = theme === 'islands';
    const S = Math.min(width, height);
    const cx = width / 2, cy = height / 2;
    const n = width * height;
    const rng = MC.makeRng(seed * 7919 + 17);
    const noise = makeNoise(seed);
    const noise2 = makeNoise(seed + 99);
    const ground = theme === 'desert' ? T.SAND : T.GRASS;
    const terrain = new Uint8Array(n).fill(islands ? T.WATER : ground);
    const ore = new Float32Array(n);
    const gems = new Uint8Array(n);

    const sec = (Math.PI * 2) / N;
    const a0 = N === 2 || N === 4 ? -3 * Math.PI / 4 : -Math.PI / 2;
    const R = (N === 2 || N === 4 ? 0.47 : 0.40) * S;

    const rot = (p, k) => {
      const c = Math.cos(k * sec), s = Math.sin(k * sec), dx = p.x - cx, dy = p.y - cy;
      return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
    };
    const clampPt = (p, m) => ({ x: Math.max(m, Math.min(width - m, p.x)), y: Math.max(m, Math.min(height - m, p.y)) });
    const polar = (frac, r) => ({ x: cx + Math.cos(a0 + frac * sec) * r, y: cy + Math.sin(a0 + frac * sec) * r });

    let s0 = clampPt(polar(0, R), 10);
    s0 = { x: Math.floor(s0.x) + 0.5, y: Math.floor(s0.y) + 0.5 };
    const starts = [];
    for (let k = 0; k < N; k++) {
      const p = rot(s0, k);
      starts.push({ x: Math.max(3, Math.min(width - 4, Math.floor(p.x + 1e-6))), y: Math.max(3, Math.min(height - 4, Math.floor(p.y + 1e-6))) });
    }
    const startC = starts.map((s) => ({ x: s.x + 0.5, y: s.y + 0.5 }));
    const startDist = (x, y) => Math.min(...startC.map((s) => Math.hypot(x - s.x, y - s.y)));

    // Local frame at start 0: u points to the centre, v is sideways.
    const ul = Math.hypot(cx - s0.x, cy - s0.y) || 1;
    const ux = (cx - s0.x) / ul, uy = (cy - s0.y) / ul, vx = -uy, vy = ux;
    const local = (u, v) => ({ x: s0.x + ux * u + vx * v, y: s0.y + uy * u + vy * v });
    const lake = clampPt(local(-1, 14), 5);
    const all = (p) => { const a = []; for (let k = 0; k < N; k++) a.push(rot(p, k)); return a; };
    const lakes = all(lake);

    // Canonical (sector 0) coordinates for symmetric noise.
    function canon(x, y) {
      const a = Math.atan2(y - cy, x - cx) - a0;
      const k = Math.floor((a + sec / 2) / sec + 1e-7);
      return rot({ x, y }, -k);
    }

    const riverA = a0 + sec / 2;
    const rcos = Math.cos(riverA), rsin = Math.sin(riverA);
    const rivers = !islands && N <= 4;
    const startIsle = Math.max(14, Math.min(19, S * 0.16));
    const midIsle = Math.max(9, S * 0.15);
    const islet = polar(0.5, S * 0.34);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x, px = x + 0.5, py = y + 0.5;
        const c = canon(px, py);
        const wob = (noise(c.x * 0.18, c.y * 0.18) - 0.5) * 5;
        const sd = startDist(px, py);
        if (islands) {
          const isl = sd < startIsle + wob || Math.hypot(px - cx, py - cy) < midIsle + wob ||
            Math.hypot(c.x - islet.x, c.y - islet.y) < 5.5 + wob * 0.5;
          if (isl) terrain[i] = ground;
        }
        if (terrain[i] === T.WATER) continue;
        // rocks and trees
        const tn = noise(c.x * 0.13 + 40, c.y * 0.13 + 7), rn = noise2(c.x * 0.16 + 11, c.y * 0.16 + 3);
        const speck = noise2(c.x * 1.7, c.y * 1.7);
        if (sd > 12) {
          if (rn > 0.8) terrain[i] = T.ROCK;
          else if (tn > (theme === 'desert' ? 0.82 : theme === 'snow' ? 0.72 : 0.74) && speck > 0.3) terrain[i] = T.TREE;
        }
        // lakes / rivers
        let wet = false;
        for (const l of lakes) if (Math.hypot(px - l.x, py - l.y) < 5.5 + wob * 0.45) wet = true;
        if (rivers) {
          const dx = c.x - cx, dy = c.y - cy;
          // distance to the two sector boundary rays adjacent to sector 0
          for (const sign of [1, -1]) {
            const bc = sign === 1 ? rcos : Math.cos(a0 - sec / 2), bs = sign === 1 ? rsin : Math.sin(a0 - sec / 2);
            const along = dx * bc + dy * bs;
            const across = Math.abs(dx * bs - dy * bc);
            const halfW = (theme === 'desert' ? 1.3 : 1.9) + wob * 0.15;
            if (along > S * 0.19 && across < halfW) wet = true;
          }
        }
        if (wet && sd > 6.8) terrain[i] = T.WATER;
      }
    }

    const carve = (ax, ay, bx, by, half, road) => {
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - half - 2)), x1 = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + half + 2));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - half - 2)), y1 = Math.min(height - 1, Math.ceil(Math.max(ay, by) + half + 2));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = y * width + x, d = segDist(x + 0.5, y + 0.5, ax, ay, bx, by);
          const t = terrain[i];
          if (d <= half) {
            if (t === T.WATER) terrain[i] = T.BRIDGE;
            else if (road && t !== T.BRIDGE) terrain[i] = T.ROAD;
            else if (t === T.ROCK || t === T.TREE) terrain[i] = ground;
          } else if (d <= half + 1.2 && (t === T.ROCK || t === T.TREE)) terrain[i] = ground;
        }
      }
    };

    // Bridges over boundary rivers.
    if (rivers) {
      for (let k = 0; k < N; k++) {
        const a = riverA + k * sec, r = S * 0.31;
        const mx = cx + Math.cos(a) * r, my = cy + Math.sin(a) * r;
        const tx = -Math.sin(a), ty = Math.cos(a);
        carve(mx - tx * 4, my - ty * 4, mx + tx * 4, my + ty * 4, 1.45, false);
      }
    }
    // Roads from every base to the centre (bridging any water in the way).
    for (const s of startC) {
      const d = Math.hypot(cx - s.x, cy - s.y) || 1;
      carve(s.x + (cx - s.x) / d * 6, s.y + (cy - s.y) / d * 6, cx, cy, 1.15, true);
    }

    // Beaches
    if (theme === 'meadow' || islands) {
      const beach = [];
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const i = y * width + x;
          if (terrain[i] !== T.GRASS || startDist(x + 0.5, y + 0.5) < 6) continue;
          if (terrain[i - 1] === T.WATER || terrain[i + 1] === T.WATER || terrain[i - width] === T.WATER || terrain[i + width] === T.WATER) beach.push(i);
        }
      }
      for (const i of beach) terrain[i] = T.SAND;
    }

    // Ore and gem fields.
    const fields = [];
    const add = (p, r, gem) => all(clampPt(p, Math.min(4, r + 0.5))).forEach((q) => fields.push({ x: q.x, y: q.y, r, gem }));
    add(local(1, -10), 4.4, false);
    add(islands ? local(9, -8) : local(15, -7), 3.6, false);
    add(polar(0.5, S * 0.11), 2.8, true);
    if (islands) add(islet, 3.4, true);
    else add(polar(0.33, S * 0.33), 3.6, false);

    for (const f of fields) {
      for (let y = Math.max(1, Math.floor(f.y - f.r - 2)); y <= Math.min(height - 2, Math.ceil(f.y + f.r + 2)); y++) {
        for (let x = Math.max(1, Math.floor(f.x - f.r - 2)); x <= Math.min(width - 2, Math.ceil(f.x + f.r + 2)); x++) {
          const i = y * width + x, c = canon(x + 0.5, y + 0.5);
          const d = Math.hypot(x + 0.5 - f.x, y + 0.5 - f.y) + (noise2(c.x * 0.5, c.y * 0.5) - 0.5) * 2;
          if (d > f.r) continue;
          let t = terrain[i];
          if (t === T.WATER || t === T.BRIDGE || t === T.ROAD) continue;
          if (startDist(x + 0.5, y + 0.5) < 5.5) continue;
          if (t === T.ROCK || t === T.TREE) terrain[i] = ground;
          const fall = 1 - 0.55 * Math.max(0, d) / f.r;
          ore[i] = Math.max(ore[i], Math.round((f.gem ? 900 : 560) * fall));
          if (f.gem) gems[i] = 1;
        }
      }
    }

    // Neutral buildings.
    const neutrals = [];
    const taken = new Uint8Array(n);
    const sizeOf = (type) => (MC.DEFS && MC.DEFS[type] ? MC.DEFS[type].size : [2, 2]);
    function fits(tx, ty, w, h) {
      if (tx < 2 || ty < 2 || tx + w > width - 2 || ty + h > height - 2) return false;
      for (let y = ty - 1; y <= ty + h; y++) {
        for (let x = tx - 1; x <= tx + w; x++) {
          const i = y * width + x, inside = x >= tx && x < tx + w && y >= ty && y < ty + h;
          if (taken[i]) return false;
          if (!inside) continue;
          const t = terrain[i];
          if (t === T.WATER || t === T.BRIDGE || t === T.ROAD || ore[i] > 0) return false;
          if (startDist(x + 0.5, y + 0.5) < 10) return false;
        }
      }
      return true;
    }
    function putNeutral(type, p) {
      const [w, h] = sizeOf(type);
      const bx = Math.round(p.x - w / 2), by = Math.round(p.y - h / 2);
      for (let r = 0; r < 12; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const tx = bx + dx, ty = by + dy;
            if (!fits(tx, ty, w, h)) continue;
            for (let y = ty - 1; y <= ty + h; y++) {
              for (let x = tx - 1; x <= tx + w; x++) {
                const i = y * width + x;
                if (terrain[i] === T.ROCK || terrain[i] === T.TREE) terrain[i] = ground;
                if (x >= tx && x < tx + w && y >= ty && y < ty + h) taken[i] = 1;
              }
            }
            neutrals.push({ type, x: tx, y: ty });
            return true;
          }
        }
      }
      return false;
    }
    const each = (type, p) => all(p).forEach((q) => putNeutral(type, q));
    putNeutral('n_airport', { x: cx, y: cy });
    const h0 = polar(0.2, S * (islands ? 0.09 : 0.21));
    each('n_house', h0);
    each('n_house', { x: h0.x + 3.5, y: h0.y });
    each('n_house', { x: h0.x, y: h0.y + 3.5 });
    each('n_well', polar(-0.22, S * (islands ? 0.11 : 0.22)));
    each('n_tower', polar(-0.3, S * (islands ? 0.34 : 0.15)));
    each('n_hospital', polar(0.42, S * (islands ? 0.12 : 0.27)));

    // Decorations (purely cosmetic).
    const KINDS = {
      meadow: ['flower', 'flower', 'tuft', 'tuft', 'pebble', 'mushroom', 'bush'],
      snow: ['pebble', 'pebble', 'tuft', 'stump', 'bush'],
      desert: ['pebble', 'pebble', 'tuft', 'tuft', 'stump', 'bush'],
      islands: ['flower', 'flower', 'pebble', 'tuft', 'bush'],
    }[theme];
    const decor = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x, t = terrain[i];
        if (taken[i] || ore[i] > 0) continue;
        if (t === T.WATER) {
          if (theme !== 'snow' && rng() < 0.012) decor.push({ x: x + 0.5, y: y + 0.5, kind: 'lilypad', seed: (rng() * 1e6) | 0 });
        } else if ((t === T.GRASS || t === T.SAND) && rng() < 0.065) {
          decor.push({ x: x + 0.2 + rng() * 0.6, y: y + 0.2 + rng() * 0.6, kind: KINDS[(rng() * KINDS.length) | 0], seed: (rng() * 1e6) | 0 });
        }
      }
    }

    return { width, height, seed, theme, terrain, ore, gems, starts, neutrals, decor };
  };
})();
