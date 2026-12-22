// Pure UI helper: plain-language roles and strong/weak matchups derived from weapon damage multipliers.
// Reads MC.DEFS / MC.WEAPONS / MC.ARMOR_MULT only. Never touches sim state.
(function () {
  const MC = globalThis.MC;
  const CATS = [
    { id: 'inf', label: 'Infantry', short: 'INF', armor: 'none' },
    { id: 'arm', label: 'Armour', short: 'ARM', armor: 'heavy' },
    { id: 'air', label: 'Air', short: 'AIR', armor: 'heavy' },
    { id: 'bld', label: 'Buildings', short: 'BLD', armor: 'concrete' },
  ];
  const STRONG = 0.85, WEAK = 0.45;

  function weaponsOf(d) {
    return [d.weapon, d.weapon2].filter(Boolean).map((k) => MC.WEAPONS[k]).filter(Boolean);
  }
  // multiplier of the best weapon against a category (0 = cannot hit)
  function score(ws, cat) {
    let best = 0;
    for (const w of ws) {
      let m;
      if (cat.id === 'air') m = w.air ? Math.max((MC.ARMOR_MULT[w.type] || {}).heavy || 0, w.ground ? 0 : 1) : 0;
      else if (w.navalOnly) m = cat.id === 'arm' ? (MC.ARMOR_MULT[w.type] || {})[cat.armor] || 0 : 0;
      else if (!w.ground) m = 0;
      else m = (MC.ARMOR_MULT[w.type] || {})[cat.armor] || 0;
      if (m > best) best = m;
    }
    return best;
  }
  function matchups(type) {
    const d = MC.DEFS[type];
    const out = { strong: [], weak: [] };
    if (!d) return out;
    const ws = weaponsOf(d);
    if (!ws.length) return out;
    for (const c of CATS) {
      const s = score(ws, c);
      if (s >= STRONG) out.strong.push(c);
      else if (s <= WEAK) out.weak.push(c);
    }
    return out;
  }
  function list(a) { const n = a.map((c) => c.label.toLowerCase()); return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0]; }
  function roleLine(type) {
    const d = MC.DEFS[type];
    if (!d) return '';
    if (d.harvester) return 'Collects ore for cash. Keep it guarded.';
    if (d.deploysTo) return 'Deploys into a new base. Protect it.';
    if (d.transport) return 'Carries troops across water.';
    if (d.champion) return 'Elite hero. Tough, with special abilities.';
    const ws = weaponsOf(d);
    if (!ws.length) return d.kind === 'building' ? '' : 'Support unit. Cannot attack.';
    const m = matchups(type);
    const isB = d.kind === 'building';
    let lead;
    if (isB) lead = 'Defence structure.';
    else if (d.cat === 'air') lead = 'Aircraft.';
    else if (d.cat === 'naval') lead = 'Warship.';
    else if (d.speed >= 3 && d.hp <= 300) lead = 'Fast scout.';
    else if (d.hp >= 700) lead = 'Heavy hitter.';
    else if (d.cat === 'infantry') lead = 'Foot soldier.';
    else lead = 'Combat vehicle.';
    const parts = [lead];
    if (m.strong.length) parts.push('Good vs ' + list(m.strong) + '.');
    if (m.weak.length) parts.push('Weak vs ' + list(m.weak) + '.');
    return parts.join(' ');
  }
  // DOM chip row; returns null when nothing to show.
  function chipRow(type, doc) {
    const m = matchups(type);
    if (!m.strong.length && !m.weak.length) return null;
    const row = doc.createElement('div');
    row.className = 'cnt-row';
    for (const [lab, arr, cls] of [['Strong', m.strong, 'cnt-strong'], ['Weak', m.weak, 'cnt-weak']]) {
      if (!arr.length) continue;
      const g = doc.createElement('span');
      g.className = 'cnt-group ' + cls;
      const l = doc.createElement('em');
      l.textContent = lab;
      g.appendChild(l);
      for (const c of arr) {
        const ch = doc.createElement('i');
        ch.className = 'cnt-chip cnt-' + c.id;
        ch.textContent = c.short;
        ch.title = lab + ' vs ' + c.label.toLowerCase();
        g.appendChild(ch);
      }
      row.appendChild(g);
    }
    return row;
  }
  MC.Counters = { roleLine, matchups, chipRow, CATS };
})();
