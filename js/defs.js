// Iron Verdict — all game data. No DOM.
var MC = globalThis.MC || (globalThis.MC = {});
(function () {
  MC.DT = 1 / 30;
  MC.PACE = 0.7; // overall game speed: lower is slower (movement, combat, building)
  MC.PLAYER_COLORS = ['#2f8fff', '#e8352e', '#3fbf4a', '#f5b301', '#9b5cff', '#ff6a13', '#17c7c7', '#d9dde0'];

  MC.FACTIONS = {
    meadow: { id: 'meadow', name: 'Vanguard Pact', blurb: 'Precision warfare. Fast armour, beam weapons, air superiority.', mascot: 'bunny' },
    ember: { id: 'ember', name: 'Iron Dominion', blurb: 'Brute industrial might. Heavy armour, electric arcs, mass firepower.', mascot: 'bear' },
  };

  // armor classes: none (infantry), light, heavy, wood, concrete
  MC.ARMOR_MULT = {
    bullet: { none: 1, light: 0.5, heavy: 0.2, wood: 0.35, concrete: 0.15 },
    sniper: { none: 5, light: 0.1, heavy: 0.05, wood: 0.05, concrete: 0.02 },
    shell: { none: 0.35, light: 0.9, heavy: 1, wood: 0.8, concrete: 0.6 },
    rocket: { none: 0.3, light: 1, heavy: 1, wood: 0.7, concrete: 0.6 },
    flak: { none: 1, light: 0.9, heavy: 0.35, wood: 0.4, concrete: 0.2 },
    blast: { none: 0.9, light: 0.8, heavy: 0.6, wood: 1, concrete: 0.9 },
    zap: { none: 1.2, light: 1, heavy: 0.9, wood: 0.7, concrete: 0.5 },
    beam: { none: 1, light: 1, heavy: 1, wood: 0.8, concrete: 0.6 },
    bite: { none: 10, light: 0, heavy: 0, wood: 0, concrete: 0 },
    ram: { none: 0.4, light: 0.45, heavy: 0.4, wood: 1.6, concrete: 1.5 },
    gas: { none: 1.4, light: 0.7, heavy: 0.4, wood: 0.5, concrete: 0.3 },
    cryo: { none: 0.8, light: 1, heavy: 0.9, wood: 0.5, concrete: 0.4 },
  };
  // champions have their own armour class: nothing kills them outright.
  Object.entries({ bullet: 0.8, sniper: 1, shell: 0.5, rocket: 0.5, flak: 0.8, blast: 0.7, zap: 1, beam: 0.8, bite: 1, ram: 0.5, gas: 1, cryo: 0.8 })
    .forEach(([k, v]) => { MC.ARMOR_MULT[k].hero = v; });

  // air: can hit air. ground: can hit ground/sea. reload seconds. proj: projectile/visual kind.
  function W(damage, range, reload, type, proj, speed, o) {
    return Object.assign({ damage, range, reload, type, proj, speed, ground: true, air: false, splash: 0, sfx: proj }, o);
  }
  MC.WEAPONS = {
    popgun: W(15, 4, 0.7, 'bullet', 'bullet', 30),
    lancerRifle: W(19, 4.5, 0.7, 'bullet', 'bullet', 30),
    pistol: W(100, 6, 0.6, 'bullet', 'bullet', 30, { splash: 0 }),
    zapStick: W(35, 4, 1.4, 'zap', 'zap', 0),
    flakGun: W(20, 6, 0.8, 'flak', 'flak', 22, { air: true, splash: 0.6 }),
    rocketTube: W(45, 6, 1.8, 'rocket', 'rocket', 10, { air: true }),
    bite: W(100, 1.2, 0.8, 'bite', 'bite', 0),
    sniper: W(90, 10, 2.2, 'sniper', 'tracer', 0),
    cannon: W(65, 5.5, 1.6, 'shell', 'shell', 18, { splash: 0.4 }),
    heavyCannon: W(100, 5.5, 2.0, 'shell', 'shell', 18, { splash: 0.5 }),
    twinCannon: W(170, 6.5, 2.2, 'shell', 'shell', 18, { splash: 0.7 }),
    lightGun: W(22, 5, 0.45, 'bullet', 'bullet', 30),
    flakCannon: W(30, 7, 0.6, 'flak', 'flak', 24, { air: true, splash: 0.8 }),
    mortar: W(90, 11, 3.2, 'blast', 'arc', 8, { splash: 1.3, minRange: 3 }),
    missiles: W(150, 12, 5, 'blast', 'missile', 7, { splash: 1.2, minRange: 3 }),
    prismRay: W(110, 9, 2.4, 'beam', 'beam', 0, { splash: 0.6 }),
    teslaArc: W(120, 5.5, 2.2, 'zap', 'zap', 0),
    balloonBomb: W(220, 0.8, 2.8, 'blast', 'bomb', 6, { splash: 1.4 }),
    jetRockets: W(220, 6, 0.6, 'rocket', 'rocket', 14, { splash: 0.6 }),
    chopperGun: W(25, 5, 0.3, 'bullet', 'bullet', 30, { air: true }),
    torpedo: W(120, 6, 2.4, 'shell', 'torpedo', 9, { navalOnly: true }),
    deckGun: W(75, 8, 2.0, 'shell', 'shell', 16, { splash: 0.8 }),
    shipMissiles: W(180, 14, 6, 'blast', 'missile', 8, { splash: 1.5, minRange: 4 }),
    tentacle: W(60, 1.6, 0.6, 'shell', 'bite', 0, { navalOnly: true }),
    turretGun: W(25, 6, 0.35, 'bullet', 'bullet', 30),
    prismTower: W(150, 8, 2.6, 'beam', 'beam', 0),
    teslaCoil: W(220, 7, 3.0, 'zap', 'zap', 0),
    skyMissile: W(55, 10, 1.0, 'flak', 'rocket', 16, { air: true, ground: false, splash: 0.5 }),
    bigTurret: W(160, 9, 2.8, 'shell', 'shell', 18, { splash: 1 }),
  };

  // ───── champion weapons and nation hardware ─────
  Object.assign(MC.WEAPONS, {
    ridgeCannon: W(33, 6, 0.45, 'flak', 'flak', 26, { air: true, splash: 0.4 }),
    cinderJet: W(30, 3.6, 0.4, 'blast', 'flame', 12, { splash: 0.8, sfx: 'flame' }),
    petrelGun: W(24, 5.5, 0.35, 'flak', 'bullet', 30, { air: true }),
    ramBlade: W(130, 1.2, 1.0, 'ram', 'bite', 0),
    raiderRockets: W(48, 5.5, 1.3, 'rocket', 'rocket', 12),
    blightSpray: W(24, 4, 0.8, 'gas', 'gas', 9, { splash: 1.1, sfx: 'flame' }),
    cryoShot: W(45, 5.5, 1.4, 'cryo', 'cryo', 16, { splash: 0.8, slow: 2.5, sfx: 'zap' }),
    vaneRifle: W(70, 7, 0.9, 'sniper', 'tracer', 0, { air: true }),
    roeLance: W(60, 5, 0.9, 'blast', 'flame', 14, { air: true, splash: 0.6, sfx: 'flame' }),
    quinnArc: W(65, 6, 1.0, 'beam', 'beam', 0, { air: true }),
    marrCarbines: W(30, 6, 0.4, 'flak', 'bullet', 30, { air: true }),
    korrMaul: W(110, 2.4, 0.9, 'ram', 'bite', 0, { splash: 0.8 }),
    sahraBlades: W(90, 6, 0.8, 'sniper', 'tracer', 0),
    nettleBriar: W(32, 6, 1.0, 'gas', 'gas', 12, { air: true, splash: 0.7 }),
    hakonAxe: W(85, 5.5, 0.9, 'zap', 'zap', 0, { air: true }),
  });

  MC.DEFS = {};
  // Buildings. cat: 'building' | 'defense'. size [w,h]. req: list of types or role names ("barracks").
  function B(id, faction, name, o) {
    MC.DEFS[id] = Object.assign({ id, faction, name, kind: 'building', cat: 'building', size: [2, 2], cost: 500, hp: 600,
      armor: 'wood', power: 0, sight: 6, req: [], tech: 1, buildable: true, role: null, desc: '' }, o);
  }
  // Units. cat: infantry|vehicle|air|naval. move: foot|wheel|track|hover|amphib|air|water
  function U(id, faction, name, cat, o) {
    MC.DEFS[id] = Object.assign({ id, faction, name, kind: 'unit', cat, cost: 200, hp: 125, armor: cat === 'infantry' ? 'none' : 'light',
      speed: 2, sight: 6, weapon: null, weapon2: null, req: [], radius: cat === 'infantry' ? 0.25 : 0.45,
      move: cat === 'infantry' ? 'foot' : cat === 'air' ? 'air' : cat === 'naval' ? 'water' : 'track', buildable: true, desc: '' }, o);
  }

  // role = shared function, so req:['barracks'] works for both factions.
  const fac = [['meadow', 'm'], ['ember', 'e']];
  const names = {
    hq: ['Command Bastion', 'War Citadel'], power: ['Fusion Cell', 'Furnace Dynamo'], refinery: ['Extraction Plant', 'Smelting Works'],
    barracks: ['Strike Barracks', 'Draft Hall'], factory: ['Armor Assembly', 'Siege Foundry'], radar: ['Uplink Array', 'Signal Bunker'],
    tech: ['Black Projects Lab', 'War Research Bureau'], depot: ['Field Workshop', 'Salvage Yard'], shipyard: ['Naval Drydock', 'Iron Slipway'],
    wall: ['Blast Barrier', 'Ferrocrete Wall'],
  };
  fac.forEach(([f, p], i) => {
    const n = (k) => names[k][i];
    B(p + '_hq', f, n('hq'), { role: 'hq', size: [3, 3], cost: 3000, hp: 1600, armor: 'concrete', sight: 8, buildable: false, undeploy: p + '_mcv', desc: 'Nerve centre of the base. Raises all structures.' });
    B(p + '_power', f, n('power'), { role: 'power', cost: 600, hp: 700, power: 200, req: ['hq'], desc: 'Generates power for the war effort.' });
    B(p + '_refinery', f, n('refinery'), { role: 'refinery', size: [3, 3], cost: 2000, hp: 1000, power: -50, req: ['power'], freeUnit: p + '_harvester', desc: 'Processes raw ore into war funds. Ships with a hauler.' });
    B(p + '_barracks', f, n('barracks'), { role: 'barracks', size: [2, 2], cost: 500, hp: 600, power: -20, req: ['power'], produces: 'infantry', desc: 'Drills soldiers for the front.' });
    B(p + '_factory', f, n('factory'), { role: 'factory', size: [3, 3], cost: 2000, hp: 1100, power: -40, req: ['barracks', 'refinery'], produces: 'vehicle', desc: 'Assembles armoured vehicles.' });
    B(p + '_radar', f, n('radar'), { role: 'radar', cost: 1000, hp: 800, power: -50, req: ['refinery'], sight: 10, tech: 2, radar: true, padCount: i === 0 ? 4 : 0, produces: i === 0 ? 'air' : null, desc: i === 0 ? 'Tactical map and four landing pads.' : 'Tactical map.' });
    B(p + '_depot', f, n('depot'), { role: 'depot', size: [3, 3], cost: 800, hp: 900, power: -25, req: ['factory'], repairs: true, desc: 'Repairs battle damage on vehicles.' });
    B(p + '_shipyard', f, n('shipyard'), { role: 'shipyard', size: [3, 3], cost: 1200, hp: 1200, power: -30, req: ['refinery', 'barracks'], water: true, produces: 'naval', desc: 'Launches warships. Place on water.' });
    B(p + '_tech', f, n('tech'), { role: 'tech', size: [3, 2], cost: 2000, hp: 800, power: -100, req: ['factory', 'radar'], tech: 3, desc: 'Unlocks advanced weaponry.' });
    B(p + '_wall', f, n('wall'), { role: 'wall', cat: 'defense', size: [1, 1], cost: 100, hp: 300, armor: 'concrete', sight: 1, req: ['barracks'], desc: 'Stops ground advances.' });
  });

  // Meadow-only buildings
  B('m_turret', 'meadow', 'Bulwark Nest', { cat: 'defense', size: [1, 1], cost: 500, hp: 400, armor: 'concrete', power: 0, req: ['barracks'], weapon: 'turretGun', sight: 7, garrison: 1, manned: true, desc: 'Anti-infantry gun. A soldier can man it.' });
  B('m_aa', 'meadow', 'Skylance Battery', { cat: 'defense', size: [1, 1], cost: 1000, hp: 600, armor: 'concrete', power: -50, req: ['barracks'], weapon: 'skyMissile', needsPower: true, sight: 9, desc: 'Surface-to-air missiles.' });
  B('m_prism', 'meadow', 'Helios Spire', { cat: 'defense', size: [1, 1], cost: 1500, hp: 600, armor: 'concrete', power: -75, req: ['radar'], weapon: 'prismTower', needsPower: true, chain: true, sight: 9, desc: 'Beam weapon. Nearby spires feed it.' });
  B('m_extractor', 'meadow', 'Assay Complex', { size: [3, 3], cost: 2500, hp: 900, power: -200, req: ['tech'], oreBonus: 0.25, limit: 1, tech: 3, desc: '+25% income.' });
  B('m_cloud', 'meadow', 'Blackout Projector', { size: [2, 2], cost: 1000, hp: 600, power: -100, req: ['tech'], shroudRadius: 10, needsPower: true, tech: 3, desc: 'Blinds enemy eyes around your base.' });
  B('m_super_blink', 'meadow', 'Rift Gate', { size: [3, 3], cost: 2500, hp: 800, power: -200, req: ['tech'], super: 'blink', limit: 1, tech: 3 });
  B('m_super_storm', 'meadow', 'Tempest Array', { size: [3, 3], cost: 5000, hp: 1000, power: -200, req: ['tech'], super: 'storm', limit: 1, tech: 3 });
  // Ember-only buildings
  B('e_turret', 'ember', 'Hammer Nest', { cat: 'defense', size: [1, 1], cost: 500, hp: 400, armor: 'concrete', req: ['barracks'], weapon: 'turretGun', sight: 7, desc: 'Anti-infantry machine gun.' });
  B('e_aa', 'ember', 'Shredder Battery', { cat: 'defense', size: [1, 1], cost: 1000, hp: 700, armor: 'concrete', power: -50, req: ['barracks'], weapon: 'flakCannon', needsPower: true, sight: 9, desc: 'Fills the sky with shrapnel.' });
  B('e_tesla', 'ember', 'Arc Pylon', { cat: 'defense', size: [1, 1], cost: 1500, hp: 700, armor: 'concrete', power: -75, req: ['radar'], weapon: 'teslaCoil', needsPower: true, sight: 8, chargeable: true, desc: 'Lethal high voltage. Arc Troopers can overcharge it.' });
  B('e_bunker', 'ember', 'Trench Bunker', { cat: 'defense', size: [2, 2], cost: 500, hp: 800, armor: 'concrete', req: ['barracks'], garrison: 5, desc: 'Garrisoned soldiers fire from cover.' });
  B('e_reactor', 'ember', 'Hellcore Reactor', { size: [3, 3], cost: 1000, hp: 1000, power: 2000, req: ['tech'], tech: 3, deathBlast: 4, desc: 'Massive power. Detonates violently when destroyed.' });
  B('e_vats', 'ember', 'Replication Vats', { size: [2, 3], cost: 2500, hp: 900, power: -200, req: ['tech'], cloner: true, limit: 1, tech: 3, desc: 'Every soldier trained gets a free duplicate.' });
  B('e_super_shield', 'ember', 'Ironhide Projector', { size: [3, 3], cost: 2500, hp: 800, power: -200, req: ['tech'], super: 'shield', limit: 1, tech: 3 });
  B('e_super_comet', 'ember', 'Skyfall Silo', { size: [3, 3], cost: 5000, hp: 1000, power: -200, req: ['tech'], super: 'comet', limit: 1, tech: 3 });

  // Neutral
  B('n_house', 'neutral', 'Gutted House', { cost: 0, hp: 500, buildable: false, garrison: 6 });
  B('n_well', 'neutral', 'Fuel Pumpjack', { cost: 0, hp: 800, buildable: false, capturable: true, income: 20 /* credits per second */ });
  B('n_hospital', 'neutral', 'Field Hospital', { cost: 0, hp: 800, buildable: false, capturable: true, healInfantry: true });
  B('n_tower', 'neutral', 'Watchtower', { cost: 0, hp: 600, buildable: false, capturable: true, sight: 16 });
  B('n_airport', 'neutral', 'Abandoned Airstrip', { cost: 0, hp: 900, size: [3, 3], buildable: false, capturable: true, super: 'paradrop' });

  // Meadow units
  U('m_infantry', 'meadow', 'Lancer Trooper', 'infantry', { cost: 140, hp: 140, speed: 2, weapon: 'lancerRifle', req: ['barracks'], canGarrison: true, deployWeapon: null });
  U('m_engineer', 'meadow', 'Combat Tech', 'infantry', { cost: 500, hp: 75, speed: 2, engineer: true, req: ['barracks'], desc: 'Captures and repairs structures.' });
  U('m_dog', 'meadow', 'Recon Hound', 'infantry', { cost: 200, hp: 100, speed: 4, weapon: 'bite', req: ['barracks'], detector: true, sight: 9 });
  U('m_rocketeer', 'meadow', 'Hawk Trooper', 'infantry', { cost: 550, hp: 150, speed: 3, weapon: 'chopperGun', move: 'air', sight: 9, req: ['barracks', 'radar'], uncrushable: true });
  U('m_sniper', 'meadow', 'Longshot', 'infantry', { cost: 600, hp: 125, speed: 1.6, weapon: 'sniper', sight: 10, req: ['barracks', 'radar'] });
  U('m_spy', 'meadow', 'Infiltrator', 'infantry', { cost: 1000, hp: 100, speed: 2.4, spy: true, req: ['barracks', 'tech'], sight: 9, desc: 'Wears enemy colours. Penetrates enemy structures.' });
  U('m_hero', 'meadow', 'Major Voss', 'infantry', { cost: 1500, hp: 250, speed: 2.8, weapon: 'pistol', c4: true, swims: true, move: 'amphib', req: ['barracks', 'tech'], limit: 1, selfHeal: true, desc: 'Elite commando. Swims and demolishes structures.' });
  U('m_harvester', 'meadow', 'Extraction Rig', 'vehicle', { cost: 1400, hp: 1000, armor: 'heavy', speed: 2, harvester: true, capacity: 1000, blinkHome: true, req: ['factory', 'refinery'] });
  U('m_mcv', 'meadow', 'Bastion Carrier', 'vehicle', { cost: 3000, hp: 1000, armor: 'heavy', speed: 1.5, deploysTo: 'm_hq', req: ['factory', 'depot'], radius: 0.7 });
  U('m_tank', 'meadow', 'Saber Tank', 'vehicle', { cost: 650, hp: 350, armor: 'heavy', speed: 3, weapon: 'cannon', turret: true, req: ['factory'], crusher: true });
  U('m_ifv', 'meadow', 'Viper AFV', 'vehicle', { cost: 500, hp: 240, speed: 4, weapon: 'lightGun', turret: true, move: 'wheel', transport: 1, adapts: true, req: ['factory'], desc: 'Weapon system changes with its passenger.' });
  U('m_mortar', 'meadow', 'Rainfire Battery', 'vehicle', { cost: 900, hp: 220, speed: 2.4, weapon: 'mortar', req: ['factory', 'radar'] });
  U('m_mirage', 'meadow', 'Shade Hunter', 'vehicle', { cost: 1000, hp: 250, armor: 'heavy', speed: 2.6, weapon: 'prismRay', cloakIdle: true, req: ['factory', 'tech'], desc: 'Vanishes into cover while stationary.' });
  U('m_prismtank', 'meadow', 'Sunspear', 'vehicle', { cost: 1100, hp: 240, speed: 2.4, weapon: 'prismRay', turret: true, req: ['factory', 'tech'] });
  U('m_transport', 'meadow', 'Surge Hovercraft', 'naval', { cost: 900, hp: 300, armor: 'heavy', speed: 3, move: 'hover', transport: 12, req: ['shipyard'] });
  U('m_destroyer', 'meadow', 'Cutlass Destroyer', 'naval', { cost: 1000, hp: 600, armor: 'heavy', speed: 2.4, weapon: 'deckGun', weapon2: 'torpedo', detector: true, req: ['shipyard'] });
  U('m_aegis', 'meadow', 'Warden Picket', 'naval', { cost: 1200, hp: 800, armor: 'heavy', speed: 2.2, weapon: 'skyMissile', req: ['shipyard', 'radar'] });
  U('m_carrier', 'meadow', 'Sovereign Carrier', 'naval', { cost: 2000, hp: 800, armor: 'heavy', speed: 1.8, weapon: 'shipMissiles', sight: 8, req: ['shipyard', 'tech'] });
  U('m_jet', 'meadow', 'Talon Interceptor', 'air', { cost: 1000, hp: 240, speed: 9, weapon: 'jetRockets', ammo: 2, needsPad: true, req: ['radar'], sight: 8 });
  U('m_eagle', 'meadow', 'Reaper Strike Jet', 'air', { cost: 1400, hp: 340, armor: 'heavy', speed: 8, weapon: 'jetRockets', ammo: 3, needsPad: true, req: ['radar', 'tech'], sight: 8 });

  // Ember units
  U('e_infantry', 'ember', 'Iron Levy', 'infantry', { cost: 100, hp: 125, speed: 2, weapon: 'popgun', req: ['barracks'], canGarrison: true });
  U('e_engineer', 'ember', 'Sapper', 'infantry', { cost: 500, hp: 75, speed: 2, engineer: true, req: ['barracks'], desc: 'Captures and repairs structures.' });
  U('e_dog', 'ember', 'Mauler Dog', 'infantry', { cost: 200, hp: 100, speed: 4, weapon: 'bite', req: ['barracks'], detector: true, sight: 9 });
  U('e_flak', 'ember', 'Shredder Gunner', 'infantry', { cost: 300, hp: 100, speed: 2, weapon: 'flakGun', req: ['barracks', 'radar'], canGarrison: true });
  U('e_shock', 'ember', 'Arc Trooper', 'infantry', { cost: 500, hp: 130, armor: 'light', speed: 1.6, weapon: 'zapStick', req: ['barracks'], uncrushable: true });
  U('e_bomber', 'ember', 'Demolisher', 'infantry', { cost: 600, hp: 150, speed: 2, weapon: 'rocketTube', suicide: false, c4: true, req: ['barracks', 'radar'] });
  U('e_mind', 'ember', 'Puppeteer', 'infantry', { cost: 1200, hp: 100, speed: 1.6, mindControl: 1, range: 7, req: ['barracks', 'tech'], desc: 'Seizes the mind of one enemy unit.' });
  U('e_hero', 'ember', 'Colonel Draga', 'infantry', { cost: 1500, hp: 300, speed: 2.6, weapon: 'pistol', c4: true, req: ['barracks', 'tech'], limit: 1, selfHeal: true, desc: 'Elite commando. Demolishes structures.' });
  U('e_harvester', 'ember', 'Armored Hauler', 'vehicle', { cost: 1400, hp: 1000, armor: 'heavy', speed: 2, harvester: true, capacity: 1000, weapon: 'lightGun', turret: true, req: ['factory', 'refinery'] });
  U('e_mcv', 'ember', 'Citadel Crawler', 'vehicle', { cost: 3000, hp: 1000, armor: 'heavy', speed: 1.5, deploysTo: 'e_hq', req: ['factory', 'depot'], radius: 0.7 });
  U('e_tank', 'ember', 'Ravager Tank', 'vehicle', { cost: 950, hp: 400, armor: 'heavy', speed: 2.4, weapon: 'heavyCannon', turret: true, req: ['factory'], crusher: true });
  U('e_flaktrak', 'ember', 'Grinder Halftrack', 'vehicle', { cost: 500, hp: 180, speed: 3.6, weapon: 'flakCannon', turret: true, transport: 5, req: ['factory'] });
  U('e_drone', 'ember', 'Scuttler Drone', 'vehicle', { cost: 500, hp: 100, speed: 4.5, weapon: 'bite', parasite: true, radius: 0.3, req: ['factory'], desc: 'Latches onto vehicles and tears them apart.' });
  U('e_v3', 'ember', 'Hellfire Launcher', 'vehicle', { cost: 800, hp: 150, speed: 2, weapon: 'missiles', move: 'wheel', req: ['factory', 'radar'] });
  U('e_apoc', 'ember', 'Colossus', 'vehicle', { cost: 1750, hp: 800, armor: 'heavy', speed: 1.6, weapon: 'twinCannon', weapon2: 'rocketTube', turret: true, selfHeal: true, req: ['factory', 'tech'], crusher: true, radius: 0.6 });
  U('e_teslatank', 'ember', 'Voltaic Tank', 'vehicle', { cost: 1200, hp: 300, armor: 'heavy', speed: 2.4, weapon: 'teslaArc', turret: true, req: ['factory', 'tech'], crusher: true });
  U('e_transport', 'ember', 'Landing Barge', 'naval', { cost: 900, hp: 300, armor: 'heavy', speed: 3, move: 'hover', transport: 12, req: ['shipyard'] });
  U('e_sub', 'ember', 'Ripper Submarine', 'naval', { cost: 1000, hp: 600, armor: 'heavy', speed: 2, weapon: 'torpedo', submerged: true, req: ['shipyard'] });
  U('e_scorpion', 'ember', 'Stinger Gunboat', 'naval', { cost: 600, hp: 400, speed: 3.4, weapon: 'flakCannon', req: ['shipyard'] });
  U('e_squid', 'ember', 'Kraken Drone', 'naval', { cost: 1000, hp: 300, speed: 3, weapon: 'tentacle', submerged: true, req: ['shipyard', 'radar'] });
  U('e_dreadnought', 'ember', 'Leviathan Bombard', 'naval', { cost: 2000, hp: 900, armor: 'heavy', speed: 1.6, weapon: 'shipMissiles', sight: 8, req: ['shipyard', 'tech'] });
  U('e_zeppelin', 'ember', 'Tyrant Airship', 'air', { cost: 2000, hp: 2000, armor: 'heavy', speed: 1.4, weapon: 'balloonBomb', req: ['factory', 'tech'], sight: 8, radius: 0.8, desc: 'Slow, colossal, rains heavy bombs.' });
  // ───── nation special units (buildable only by that nation) ─────
  U('u_ridgeback', 'meadow', 'Ridgeback Walker', 'vehicle', { nation: 'skarn', cost: 650, hp: 440, speed: 2.8, weapon: 'ridgeCannon', turret: true, req: ['factory'], desc: 'Two-legged autocannon. Shreds infantry and aircraft.' });
  U('u_cinder', 'meadow', 'Cinder Skimmer', 'vehicle', { nation: 'caldera', cost: 1000, hp: 340, speed: 3.6, weapon: 'cinderJet', turret: true, move: 'hover', req: ['factory'], desc: 'Hovering flame tank. Crosses water.' });
  U('u_aegis', 'meadow', 'Aegis Carrier', 'vehicle', { nation: 'norvale', cost: 800, hp: 480, armor: 'heavy', speed: 2.6, weapon: 'lightGun', turret: true, shieldRadius: 3.5, req: ['factory', 'radar'], desc: 'Shield projector: nearby allies take 30% less damage.' });
  U('u_petrel', 'meadow', 'Stormpetrel', 'air', { nation: 'meridian', cost: 1000, hp: 320, speed: 4.5, weapon: 'petrelGun', req: ['radar'], sight: 8, desc: 'Rotor gunship. Hunts infantry, light vehicles and aircraft.' });
  U('u_ram', 'ember', 'Breaker Ram', 'vehicle', { nation: 'varkos', cost: 850, hp: 540, armor: 'heavy', speed: 2.4, weapon: 'ramBlade', crusher: true, radius: 0.55, req: ['factory'], desc: 'Armoured siege dozer. Flattens structures up close.' });
  U('u_dustraider', 'ember', 'Dust Raider', 'vehicle', { nation: 'ashkar', cost: 500, hp: 260, speed: 4.6, weapon: 'raiderRockets', turret: true, move: 'wheel', hideIdle: true, req: ['factory'], desc: 'Fast rocket buggy. Hidden while standing still.' });
  U('u_blight', 'ember', 'Blight Sprayer', 'infantry', { nation: 'hollowmere', cost: 600, hp: 220, armor: 'light', speed: 1.7, weapon: 'blightSpray', radius: 0.3, req: ['barracks'], canGarrison: true, desc: 'Gas trooper. Chokes whole squads.' });
  U('u_frost', 'ember', 'Frost Crawler', 'vehicle', { nation: 'tundrak', cost: 1000, hp: 380, armor: 'heavy', speed: 2.4, weapon: 'cryoShot', turret: true, crusher: true, req: ['factory', 'radar'], desc: 'Cryo tank. Slows whatever it hits.' });

  // ───── champions: one per player, they come back after falling ─────
  // ability: { id, name, desc, cd, range (0 = on the champion), radius, kind, ... }
  function champ(id, nation, faction, name, weapon, o) {
    U(id, faction, name, 'infantry', Object.assign({ nation, champion: true, cost: 1500, hp: 600, armor: 'hero', speed: 2.6, sight: 8, radius: 0.4,
      weapon, req: ['barracks'], limit: 1, uncrushable: true, auraRadius: 4.5 }, o));
  }
  champ('c_vane', 'skarn', 'meadow', 'Marshal Ysolde Vane', 'vaneRifle', {
    desc: 'Champion. Aura: allies deal more damage.', aura: { dmg: 0.15 },
    abilities: [
      { id: 'volley', name: 'Volley Call', desc: 'Artillery volley on a point.', cd: 30, range: 9, radius: 2.5, kind: 'strike', damage: 320, delay: 1 },
      { id: 'holdline', name: 'Hold the Line', desc: 'Nearby allies take half damage.', cd: 55, range: 0, radius: 4.5, kind: 'buff', armor: 0.5, dur: 8 },
    ] });
  champ('c_roe', 'caldera', 'meadow', 'Ignatius Roe', 'roeLance', {
    desc: 'Champion. Aura: allies move faster.', aura: { speed: 0.12 },
    abilities: [
      { id: 'magma', name: 'Magma Lance', desc: 'A burst of molten fire.', cd: 25, range: 8, radius: 1.8, kind: 'strike', damage: 270, delay: 0.4 },
      { id: 'eruption', name: 'Eruption', desc: 'The ground burns for six seconds.', cd: 60, range: 8, radius: 3, kind: 'zone', dps: 55, dur: 6 },
    ] });
  champ('c_quinn', 'norvale', 'meadow', 'Dr. Sable Quinn', 'quinnArc', {
    desc: 'Champion. Aura: slowly repairs allies.', aura: { regen: 0.015 }, hp: 700,
    abilities: [
      { id: 'nanite', name: 'Nanite Burst', desc: 'Instantly restores allies in an area.', cd: 30, range: 7, radius: 3, kind: 'heal', frac: 0.35 },
      { id: 'stasis', name: 'Stasis Field', desc: 'Freezes enemy units in place.', cd: 55, range: 8, radius: 3, kind: 'strike', damage: 130, stun: 4, delay: 0.3 },
    ] });
  champ('c_marr', 'meridian', 'meadow', 'Wing Captain Teo Marr', 'marrCarbines', {
    desc: 'Champion. Aura: allies fire faster.', aura: { rate: 0.12 },
    abilities: [
      { id: 'jetleap', name: 'Jet Leap', desc: 'Leap to a point and blast everything there.', cd: 22, range: 9, radius: 1.8, kind: 'dash', damage: 170 },
      { id: 'airstrike', name: 'Air Strike', desc: 'Calls a bomber run on an area.', cd: 60, range: 12, radius: 3, kind: 'strike', damage: 450, delay: 1.8 },
    ] });
  champ('c_korr', 'varkos', 'ember', 'Warden Korr', 'korrMaul', {
    desc: 'Champion. Aura: allies take less damage.', aura: { armor: 0.18 }, hp: 950, speed: 3,
    abilities: [
      { id: 'quake', name: 'Quake Slam', desc: 'Shockwave that damages and stuns around the champion.', cd: 20, range: 0, radius: 3.2, kind: 'strike', damage: 240, stun: 2, delay: 0.2 },
      { id: 'bastion', name: 'Bastion', desc: 'Allies and structures nearby become very tough.', cd: 55, range: 0, radius: 4.5, kind: 'buff', armor: 0.6, dur: 8, buildings: true },
    ] });
  champ('c_sahra', 'ashkar', 'ember', 'Sahra the Veiled', 'sahraBlades', {
    desc: 'Champion. Aura: allies move faster.', aura: { speed: 0.12 }, hp: 720,
    abilities: [
      { id: 'veil', name: 'Sand Veil', desc: 'Hides nearby units and sharpens their attack.', cd: 40, range: 0, radius: 4, kind: 'buff', cloak: true, dmg: 0.2, dur: 9 },
      { id: 'dunestorm', name: 'Dune Storm', desc: 'A scouring sandstorm that slows and wounds.', cd: 55, range: 9, radius: 3.5, kind: 'zone', dps: 60, slow: true, dur: 8 },
    ] });
  champ('c_nettle', 'hollowmere', 'ember', 'Mother Nettle', 'nettleBriar', {
    desc: 'Champion. Aura: allies regenerate.', aura: { regen: 0.006 },
    abilities: [
      { id: 'snare', name: 'Thorn Snare', desc: 'Roots and tears at enemies.', cd: 28, range: 8, radius: 2.5, kind: 'strike', damage: 100, stun: 2.5, delay: 0.4 },
      { id: 'miasma', name: 'Miasma', desc: 'A lingering choking cloud.', cd: 55, range: 8, radius: 3, kind: 'zone', dps: 46, dur: 8 },
    ] });
  champ('c_hakon', 'tundrak', 'ember', 'Jarl Hakon Ise', 'hakonAxe', {
    desc: 'Champion. Aura: allies deal more damage.', aura: { dmg: 0.12 }, hp: 700,
    abilities: [
      { id: 'howl', name: 'War Howl', desc: 'Nearby allies strike harder and run faster.', cd: 40, range: 0, radius: 4.5, kind: 'buff', dmg: 0.3, speed: 0.3, dur: 8 },
      { id: 'whiteout', name: 'Whiteout', desc: 'A freezing blast that stops enemies cold.', cd: 55, range: 8, radius: 3, kind: 'strike', damage: 160, stun: 2.5, delay: 0.5 },
    ] });

  // ───── nations ─────
  MC.NATIONS = {};
  [
    ['skarn', 'meadow', 'Skarn Highlands', 'Sharp-eyed hill clans.', '+20% sight', 'u_ridgeback', 'c_vane'],
    ['caldera', 'meadow', 'Caldera Republic', 'Volcanic foundries and rich seams.', '+3% ore income', 'u_cinder', 'c_roe'],
    ['norvale', 'meadow', 'Norvale Union', 'Engineers of the northern yards.', 'Vehicles build 15% faster', 'u_aegis', 'c_quinn'],
    ['meridian', 'meadow', 'Meridian Isles', 'Carriers and wings.', 'Air and naval 10% cheaper', 'u_petrel', 'c_marr'],
    ['varkos', 'ember', 'Varkos', 'The fortress state.', 'Buildings +20% hp', 'u_ram', 'c_korr'],
    ['ashkar', 'ember', 'Ashkar Dunes', 'Raiders of the deep desert.', 'Infantry 15% cheaper', 'u_dustraider', 'c_sahra'],
    ['hollowmere', 'ember', 'Hollowmere', 'Marsh covens and chemists.', 'Units slowly regenerate', 'u_blight', 'c_nettle'],
    ['tundrak', 'ember', 'Tundrak', 'Iron of the frozen coast.', 'Vehicles +6% hp', 'u_frost', 'c_hakon'],
  ].forEach(([id, faction, name, blurb, perk, unit, champion]) => { MC.NATIONS[id] = { id, faction, name, blurb, perk, unit, champion }; });
  // Perk strengths, read by the sim.
  MC.PERKS = {
    skarn: { sight: 1.2 }, caldera: { income: 0.03 }, norvale: { vehicleBuild: 1.15 }, meridian: { discount: { air: 0.9, naval: 0.9 } },
    varkos: { buildingHp: 1.2 }, ashkar: { discount: { infantry: 0.85 } }, hollowmere: { regen: 0.005 }, tundrak: { vehicleHp: 1.06 },
  };
  MC.defaultNation = (faction) => (faction === 'ember' ? 'varkos' : 'skarn');
  // Champion levels: cumulative experience needed for levels 1..5.
  MC.CHAMPION_XP = [0, 500, 1400, 2800, 4800];
  MC.costFor = function (nation, type) {
    const d = MC.DEFS[type], k = MC.PERKS[nation];
    return k && k.discount && d.kind === 'unit' && !d.champion && k.discount[d.cat] ? Math.round(d.cost * k.discount[d.cat]) : d.cost;
  };

  // Ember builds its air unit at the factory
  MC.DEFS.e_factory.alsoProduces = 'air';

  // Super powers. charge seconds. fromBuilding grants it.
  MC.SUPERS = {
    blink: { id: 'blink', name: 'Rift Jump', charge: 300, radius: 1.5, twoPoint: true, desc: 'Teleports a strike group of vehicles anywhere.' },
    storm: { id: 'storm', name: 'Hellstorm', charge: 600, radius: 6, duration: 12, damage: 250, major: true, desc: 'A barrage of lightning that scours the earth.' },
    shield: { id: 'shield', name: 'Ironhide', charge: 300, radius: 1.5, duration: 20, desc: 'Vehicles and structures become invulnerable.' },
    comet: { id: 'comet', name: 'Skyfall Strike', charge: 600, radius: 5, damage: 1200, delay: 5, major: true, desc: 'An orbital impactor that levels everything.' },
    paradrop: { id: 'paradrop', name: 'Airborne Assault', charge: 240, radius: 2, count: 6, desc: 'Six paratroopers drop into the fight.' },
  };
})();
