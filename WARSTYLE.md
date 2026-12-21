# Art direction v2: total war (replaces the "cute" direction in SPEC.md)

Still an ORIGINAL game: own name, factions, designs, maps, music and lines. Never reproduce another
game's names, unit/building designs, logos, quotes or music.

Tone: mean, gritty, modern war. No cute faces, animal critters, pastels, candy or toys anywhere.
Smooth, crisp, high-end modern rendering: steel, concrete, camo, scorched earth, smoke, fire,
hard directional light, long shadows, muted terrain with vivid team colour and hot orange/cyan effects.

Game title: **HENRY'S WRATH**. Keep the `MC` global and every internal id unchanged.

Factions (internal ids stay `meadow` and `ember`):
- meadow -> "Vanguard Pact": angular, high-tech, precision; blue-grey steel, beam weapons.
- ember  -> "Iron Dominion": heavy, riveted, industrial brutalism; rust and gunmetal, electric arcs.
Infantry are human soldiers (helmets, visors, gas masks, rifles); dogs are war dogs; neutral buildings
are ruined-war-era civilian structures.

Killing and destruction (important to the player):
- Big layered explosions: white flash, fireball, shockwave ring, flying burning debris, sparks, rolling
  black smoke, lingering scorch crater; screen shake scaled by size. Superweapons are enormous.
- Infantry deaths, varied by cause: shot (stagger, fall, blood spray, fading blood pool), explosion
  (body thrown and tumbling), fire (burning), zap (electrocuted flicker to ash), crushed (splat).
- Vehicles: blow apart, turret flies off, burning wreck that fades after ~15 s. Aircraft spiral down
  trailing fire. Ships list and sink. Buildings collapse in chain explosions into rubble.
- Stylised video-game war violence; no gratuitous gore beyond blood splashes and pools.

Performance: still 60fps with ~300 units; cap particles and decals.

## Sim -> renderer death events
`effects` entry `{kind:'corpse'|'wreck'..}` may be incomplete. The renderer must detect deaths itself:
track entities seen last frame; when one disappears or has `dead`/hp<=0, spawn the death animation from
its last known type/x/y/owner/facing, choosing cause from nearby effects/projectiles. Entities that
merely became hidden (`hidden`, entered transport/garrison, sold, deployed) must not play a death.
