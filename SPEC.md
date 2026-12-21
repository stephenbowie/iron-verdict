# Mochi Command — shared contract

An ORIGINAL browser RTS in the classic base-building style. Own names, characters, art, look, maps,
sounds and music. Never reproduce another game's names, designs, quotes or assets.

Look: cute, smooth, modern "soft clay toy" — 3/4 view over a square grid, rounded shapes, soft
shadows, pastel-but-rich palette, gentle squash-and-stretch animation, glowy particles. All art is
drawn in code (Canvas 2D). No external assets, libraries, fonts or network requests.

## Tech rules
- Plain classic scripts (NO ES modules, NO build step): double-clicking index.html must work.
- Everything hangs off the global `MC`. Each file starts `var MC = globalThis.MC || (globalThis.MC = {});`
  and wraps internals in an IIFE.
- `js/defs.js` (data) and `js/map.js`, `js/sim*.js` must run headless in Node (no DOM).
- Script order: defs, map, sim, ai, audio, render, ui, main.

## Units of measure
Positions are in TILE units (floats). Tile (tx,ty) covers [tx,tx+1)x[ty,ty+1). Time is seconds.
Sim ticks at fixed `MC.DT = 1/30`. All ranges/speeds in defs are tiles and tiles/sec.

## defs.js (already written; read it)
`MC.DEFS[type]`, `MC.WEAPONS`, `MC.ARMOR_MULT`, `MC.FACTIONS`, `MC.SUPERS`, `MC.PLAYER_COLORS`.
If a def is missing something you need, add a field, do not rename existing ones.

## map.js (SIM owner)
`MC.createMap({width,height,players,seed,theme})` -> map:
`{width,height,seed, terrain:Uint8Array, ore:Float32Array /*credits left on tile*/, gems:Uint8Array,
  height? , starts:[{x,y}], neutrals:[{type,x,y}], decor:[{x,y,kind,seed}]}`
`MC.TERRAIN = {GRASS:0, SAND:1, WATER:2, ROCK:3, ROAD:4, BRIDGE:5, TREE:6}` index = y*width+x.
Land units use non-water non-rock non-tree; naval use WATER (and pass under BRIDGE); air ignore terrain.
Maps are symmetric/fair, have ore fields near each start, contested gem fields, water with room for
shipyards, neutral garrisonable houses and capturable tech buildings.

## sim (SIM owner)
`MC.createGame({map, players:[{name,faction,color,team,isAI,difficulty,credits}], options:{superweapons,crates,shroud}})`
-> `game`:
```
game = { map, time, tick, rng(), entities: Map<id,Entity>, projectiles: [], effects: [],
         players: [Player], events: [], over: false, winnerTeam: null }
Player = { id, name, faction, color, team, isAI, difficulty, defeated, credits, powerMade, powerUsed,
  lowPower, radar (bool: minimap available),
  queues: { building:Q, defense:Q, infantry:Q, vehicle:Q, air:Q, naval:Q },   // Q = [{type, progress 0..1, paid, ready, onHold}]
  primary: {category: entityId},
  supers: { superId: {type, charge 0..1, ready, buildingId} },
  explored: Uint8Array, visible: Uint8Array,   // per tile
  stats: {built, lost, killed, earned} }
Entity = { id, type, def (=MC.DEFS[type]), kind:'unit'|'building', owner (player id, -1 neutral),
  x, y (centre, tiles), tx, ty (building top-left tile), hp, maxHp, facing (radians, 0=+x), turretFacing,
  order: {type, x, y, targetId}, moving (bool), firingT (seconds since last shot), buildAnim (0..1, buildings),
  cargo (0..1 harvester fill), passengers: [ids], vet (0,1,2), kills, rank, deployed (bool), altitude (air, 0..1),
  ammo, invulnT, rallyX, rallyY, repairing (bool), selling (0..1), disguise, mindControlledBy, controlling:[],
  hidden (bool: inside transport/garrison — skip draw), cloaked (bool), dead }
projectiles = { x,y, sx,sy, tx,ty, kind /*weapon.proj*/, t (0..1), z (arc height), owner }
effects     = { kind:'explosion'|'muzzle'|'hit'|'smoke'|'spark'|'debris'|'beam'|'zap'|'heal'|'storm'|'nuke'|'shield'|'warp'|'text'|'ring'|'splash'|'corpse',
                x,y, x2,y2, size, t (age s), dur, color, text }
events (drained by UI/audio each frame: `game.events.splice(0)`):
  {type:'shot', weapon, x,y, owner} {type:'explosion', size, x,y} {type:'ready', player, category, what}
  {type:'built'|'trained'|'lost'|'underAttack'|'captured'|'sold'|'promoted', player, what, x, y}
  {type:'lowPower'|'noFunds'|'cannotPlace'|'radarOn'|'radarOff'|'defeated', player}
  {type:'superDetected'|'superReady'|'superLaunched', player, super, x, y} {type:'crate', player, x, y}
  {type:'gameover', winnerTeam}
```
Sim functions (the ONLY way UI and AI change the game):
```
MC.step(game)                       // advance one DT
MC.cmd(game, playerId, command) -> boolean
  {type:'move'|'attackMove', ids, x, y, queued?}
  {type:'attack', ids, targetId, force?}   {type:'forceFire', ids, x, y}
  {type:'stop'|'guard'|'scatter'|'deploy', ids}
  {type:'harvest', ids, x, y}   {type:'enter', ids, targetId}  // transport, garrison, engineer capture/repair, spy infiltrate
  {type:'unload', ids}
  {type:'produce', what}        {type:'hold'|'cancel', what}
  {type:'place', what, x, y}    // ready building, top-left tile
  {type:'sell', targetId}  {type:'repair', targetId}  {type:'primary', targetId}
  {type:'rally', targetId, x, y}
  {type:'super', super, x, y, x2?, y2?}   // two points for the teleport one
MC.canProduce(game, playerId, type) -> bool      // prerequisites met
MC.available(game, playerId) -> {building:[types], defense:[], infantry:[], vehicle:[], air:[], naval:[]}
MC.canPlace(game, playerId, type, tx, ty) -> bool  // terrain, occupancy, adjacency to own base
MC.entityAt(game, x, y) -> Entity|null
MC.isVisible(game, playerId, x, y) / MC.canSee(game, playerId, entity) -> bool
MC.isEnemy(game, a, b) -> bool   // player ids; neutral (-1) is never an auto-target
```

## render (RENDER owner)
`MC.Renderer = { create(canvas) -> r }`
r.resize(); r.draw(game, view) ; r.camera = {x,y (tile at screen centre), zoom}
r.worldToScreen(x,y) -> {x,y} ; r.screenToWorld(px,py) -> {x,y} ; r.pan(dxPx,dyPx) ; r.centerOn(x,y) ; r.shake(amount)
view = { playerId, selected:Set<id>, hoverId, dragRect:{x0,y0,x1,y1}|null (screen px),
         placing:{type,tx,ty,ok}|null, targeting:{super,x,y,radius}|null, markers:[{x,y,kind,t}], time }
r.drawMinimap(canvas2, game, view)   // fills canvas2; shows terrain, ore, units, shroud, camera box
r.minimapToWorld(canvas2, px, py, game) -> {x,y}
`MC.Art.icon(type, ctx, size, color)` — draws a cute portrait of any unit/building/super id for sidebar.
Screen px are CSS pixels relative to the canvas.

## ui (UI owner) — js/ui.js + css/style.css + index.html body
`MC.UI.showMenu(onStart)` — title screen + skirmish setup, calls
  onStart({faction, color, opponents:[{faction,difficulty}], mapSize, theme, credits, superweapons, crates, seed})
`MC.UI.create(game, renderer, playerId) -> ui` ; ui.update(dt) (every frame: camera input, HUD, events,
  calls MC.Audio), ui.view (the view object above), ui.paused, ui.speed (multiplier), ui.destroy()

## ai (AI owner) — js/ai.js
`MC.AI.create(game, playerId, difficulty /*'easy'|'normal'|'hard'*/) -> {update(dt)}` — uses only MC.cmd.

## audio (AI owner) — js/audio.js (WebAudio synthesis only)
`MC.Audio = { init() /*on user gesture*/, sfx(name, {x?,pan?,vol?}), handle(event, game, playerId, camera),
  say(text) /*short own-wording announcer via speechSynthesis, rate-limited*/, music(on), setVolume(music, sfx), muted }`
sfx names at least: click, select, move, deny, place, shot_<weapon.sfx>, boom_small, boom_big, ready, alert, cash.
