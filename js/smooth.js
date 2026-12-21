// Display smoothing: the sim steps about 21 times a second, the screen draws far more often.
// snap() before each step, apply() just before drawing, restore() straight after, so the
// sim only ever sees its own exact values and online games stay in sync.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  const before = new WeakMap(); // object -> its values one step ago
  const undo = [];              // [object, key, true value]
  let count = 0;
  const TAU = Math.PI * 2;

  const UNIT = ['x', 'y', 'facing', 'turretFacing', 'altitude', 'firingT', 'buildAnim', 'selling'];
  const SHOT = ['x', 'y', 'z', 't'];
  const FX = ['t'];
  const ANGLE = { facing: 1, turretFacing: 1 };

  function keep(o, keys) {
    let v = before.get(o);
    if (!v) before.set(o, (v = {}));
    for (const k of keys) v[k] = o[k];
  }

  function snap(game) {
    for (const e of game.entities.values()) keep(e, UNIT);
    for (const p of game.projectiles) keep(p, SHOT);
    for (const f of game.effects) keep(f, FX);
  }

  function put(o, k, value) {
    const u = undo[count] || (undo[count] = [null, '', 0]);
    u[0] = o; u[1] = k; u[2] = o[k];
    count++;
    o[k] = value;
  }

  function blend(o, keys, a) {
    const v = before.get(o);
    if (!v) return;
    // a jump of more than a tile and a half is a teleport, not movement
    if (v.x !== undefined && (o.x - v.x) * (o.x - v.x) + (o.y - v.y) * (o.y - v.y) > 2.25) return;
    for (const k of keys) {
      const from = v[k], to = o[k];
      if (from === to || typeof from !== 'number' || typeof to !== 'number') continue;
      // a timer that went backwards has just restarted
      if ((k === 'firingT' || k === 't') && to < from) continue;
      let d = to - from;
      if (ANGLE[k]) d -= TAU * Math.round(d / TAU);
      put(o, k, from + d * a);
    }
  }

  function apply(game, alpha) {
    restore();
    const a = Math.max(0, Math.min(1, alpha));
    for (const e of game.entities.values()) blend(e, UNIT, a);
    for (const p of game.projectiles) blend(p, SHOT, a);
    for (const f of game.effects) blend(f, FX, a);
  }

  function restore() {
    while (count > 0) {
      const u = undo[--count];
      u[0][u[1]] = u[2];
      u[0] = null;
    }
  }

  MC.Smooth = { snap, apply, restore };
})();
