/* Post-match "Commander's review": pure tip picking. No DOM, no game access.
   MC.Recap.pick(stats) -> [{tone:'good'|'warn'|'info', title, text}]  (2-3 items)
   stats: { win, time, built, lost, killed, earned, credits, peakCredits, peakArmy,
            armySecs, idleSecs, lowPowerSecs, firstAttack, firstBarracks, firstFactory,
            firstDefence, firstRadar, firstPower2 }  (times in seconds, null = never) */
(function () {
  const MC = (window.MC = window.MC || {});
  const clock = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const has = (v) => v !== null && v !== undefined;

  function pick(s) {
    s = s || {};
    const time = s.time || 0, c = [];
    const add = (pri, tone, title, text) => c.push({ pri, tone, title, text });
    const lowFrac = time > 0 ? (s.lowPowerSecs || 0) / time : 0;
    const idleFrac = s.armySecs > 30 ? (s.idleSecs || 0) / s.armySecs : 0;

    // Warnings (honest)
    if (!has(s.firstBarracks) && time > 120) add(90, 'warn', 'No army training', 'You never built a barracks, so you could not train soldiers. Barracks come cheap and early.');
    if (!has(s.firstDefence) && time > 300 && (s.lost || 0) > 0) add(80, 'warn', 'No base defence', 'You never built a defence. Towers hold the base while your army is away.');
    if ((s.lowPowerSecs || 0) >= 45 && lowFrac > 0.08) add(85, 'warn', 'Low power', 'Power was low for ' + clock(s.lowPowerSecs) + '. Low power slows production and shuts down radar and defences. Build another power plant before you add more buildings.');
    if ((s.credits || 0) >= 1500 && time > 240) add(75, 'warn', 'Unspent credits', 'You finished with ' + money(s.credits) + ' unspent. Spend credits to keep your army growing. Idle money wins no battles.');
    else if ((s.peakCredits || 0) >= 3000 && time > 300) add(55, 'info', 'Cash piled up', 'Your bank peaked at ' + money(s.peakCredits) + '. Queue units in several buildings at once to spend it faster.');
    if (!has(s.firstAttack) && time > 240) add(82, 'warn', 'No attack made', 'You never destroyed an enemy unit or building. Gather a group, then use attack-move (A) toward the enemy base.');
    else if (has(s.firstAttack) && s.firstAttack > 840) add(60, 'info', 'Late first strike', 'Your first attack came at ' + clock(s.firstAttack) + '. Stronger players strike before 10:00, while the enemy is still growing.');
    if (idleFrac > 0.6 && s.armySecs > 120) add(58, 'info', 'Idle army', 'Your army sat idle for ' + Math.round(idleFrac * 100) + '% of the time. Send it out, or at least rally new units forward.');
    if (!has(s.firstRadar) && time > 420) add(45, 'info', 'No radar', 'A radar gives you the minimap and unlocks advanced buildings. Build one once you have a refinery.');
    if (!s.win && (s.lost || 0) > (s.killed || 0) * 1.5 && (s.lost || 0) > 8) add(50, 'info', 'Costly trades', 'You lost ' + s.lost + ' units for ' + (s.killed || 0) + ' kills. Fight near your defences and retreat damaged units to repair.');

    // Positives (deserved)
    if (s.win && has(s.firstAttack) && s.firstAttack <= 600) add(70, 'good', 'Early aggression', 'You struck first at ' + clock(s.firstAttack) + '. Attacking before the enemy is ready is how matches are won.');
    if (s.win && time > 0 && time <= 900) add(68, 'good', 'Swift victory', 'Victory in ' + clock(time) + '. That is a fast, decisive campaign.');
    if ((s.peakArmy || 0) >= 25) add(52, 'good', 'Strong army', 'Your army peaked at ' + s.peakArmy + ' units. A big force wins fights.');
    if ((s.killed || 0) >= 20 && (s.killed || 0) >= (s.lost || 0) * 1.5) add(62, 'good', 'Efficient fighting', 'You destroyed ' + s.killed + ' enemies for ' + (s.lost || 0) + ' losses. Excellent trades.');
    if (has(s.firstDefence) && has(s.firstBarracks) && has(s.firstFactory) && lowFrac < 0.05) add(48, 'good', 'Solid economy', 'Power held steady and you built across the whole tech tree. A good foundation.');
    if (has(s.firstFactory) && s.firstFactory <= 420) add(46, 'good', 'Quick tech', 'Your first war factory was up by ' + clock(s.firstFactory) + '. Fast armour gives you the edge.');
    if (has(s.firstBarracks) && s.firstBarracks <= 150) add(44, 'good', 'Fast start', 'Barracks at ' + clock(s.firstBarracks) + '. Getting troops out early keeps you safe.');
    if (s.win) add(30, 'good', 'Victory', 'You destroyed the enemy. Try a harder opponent next.');

    c.sort((a, b) => b.pri - a.pri);
    const out = c.slice(0, 3);
    // Guarantee a positive note when one is deserved
    if (!out.some((t) => t.tone === 'good')) {
      const g = c.find((t) => t.tone === 'good');
      if (g) out[out.length - 1] = g;
    }
    if (out.length < 2) {
      out.push(s.win
        ? { pri: 0, tone: 'good', title: 'Well fought', text: 'You held the field. Replay on a harder setting to sharpen your timing.' }
        : { pri: 0, tone: 'info', title: 'Keep going', text: 'Every defeat teaches something. Build barracks and power early, then scout the enemy.' });
    }
    if (out.length < 2) out.push({ pri: 0, tone: 'info', title: 'Tip', text: 'Press Space to jump to the last alert, and use the Hints advisor for next steps.' });
    return out.map(({ tone, title, text }) => ({ tone, title, text }));
  }

  MC.Recap = { pick, clock };
})();
