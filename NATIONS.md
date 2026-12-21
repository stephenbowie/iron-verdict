# Expansion: nations and champions

All names, designs and abilities are ORIGINAL. Do not model any of them on another game's countries,
special units or heroes. Stats and abilities below are a starting point; tune them for balance.

The player picks a NATION (which implies the faction). `MC.NATIONS[id] = {id, faction, name, blurb,
perk, unit, champion}`; players get `player.nation` (createGame / lobby / skirmish / AI / online cfg).
A nation's special unit and champion are buildable only by that nation.

| nation id | faction | name | perk | special unit id (name, role) | champion id (name) |
|---|---|---|---|---|---|
| skarn | meadow | Skarn Highlands | +20% sight | u_ridgeback (Ridgeback Walker: two-legged autocannon, anti-infantry and anti-air) | c_vane (Marshal Ysolde Vane) |
| caldera | meadow | Caldera Republic | +10% ore income | u_cinder (Cinder Skimmer: hover flame tank) | c_roe (Ignatius Roe) |
| norvale | meadow | Norvale Union | vehicles build 15% faster | u_aegis (Aegis Carrier: mobile shield projector, cuts damage to nearby allies) | c_quinn (Dr. Sable Quinn) |
| meridian | meadow | Meridian Isles | air and naval 10% cheaper | u_petrel (Stormpetrel: rotor gunship) | c_marr (Wing Captain Teo Marr) |
| varkos | ember | Varkos | buildings +15% hp | u_ram (Breaker Ram: armoured siege dozer) | c_korr (Warden Korr) |
| ashkar | ember | Ashkar Dunes | infantry 10% cheaper | u_dustraider (Dust Raider: fast rocket buggy, hides when still) | c_sahra (Sahra the Veiled) |
| hollowmere | ember | Hollowmere | units slowly regenerate | u_blight (Blight Sprayer: heavy gas trooper, area damage) | c_nettle (Mother Nettle) |
| tundrak | ember | Tundrak | vehicles +10% hp | u_frost (Frost Crawler: cryo tank that slows targets) | c_hakon (Jarl Hakon Ise) |

## Champions
Def flags: `champion: true, nation`. Infantry-sized but larger than normal troops (`radius` 0.4).
- One per player. Trained at the barracks. When killed, revives automatically after
  `20 + 10*level` seconds (cap 70) beside the barracks or HQ, keeping level and XP. No second copy.
- XP from damage/kills by itself and nearby allies; levels 1-5, each adds hp and damage.
- Uncrushable, immune to mind control, spies and instant-kill weapons (sniper, bite do normal damage).
- Each has a passive aura plus two active abilities (first from level 1, second unlocks at level 3),
  with cooldowns, themed on the champion. Command: `{type:'ability', ids:[id], slot:0|1, x, y}`; keys Q / W.
  AI champions use them.
- Entity fields for renderer/UI: `champion: true, level (1-5), xp (0..1 to next), cds:[s,s], auraRadius`.
  Player field `champion: {type, level, reviveIn (s, 0 when not dead), entityId}`.
- Ability visuals go through `game.effects` with
  `{kind:'ability', ability:<id string>, champion:<type>, x, y, x2?, y2?, size (tiles), t, dur}`.
- Events: `championDown`, `championRevived`, `championLevel` `{player, what, x, y}`.
