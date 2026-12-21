# Renderer art-direction backlog

Source: headless Chrome (SwiftShader) screenshots of staged matches, Skarn vs Varkos, on a snapshot of the
code taken while soldiers were being edited. Function names are given instead of line numbers. Soldiers were
not judged. Screenshots: `scratchpad/critique/out`.

Coverage: meadow in full (only two battle frames); snow, desert, islands for still shots only.
Not seen: aircraft deaths, ship sinking, wrecks after a fight, superweapons, other six nations.
Frame rate was not measured; all costs below are estimates.

Budget for every item: 60 fps with about 300 units. Original art only.

## P0: looks broken

### 1. Rainbow stripes on buildings (bug)
Seen: multicoloured bands along the base of Varkos buildings and up their chimneys and tanks, in all themes.
Cause (from reading the code, fix not yet tried): `paint()` adds the nation index to `aKind` per vertex, only
where `y > 0.1`. A triangle spanning that height interpolates `vKind` from 0 to about 208, so the fragment
shader (`batchMaterial`) sweeps through every nation's pattern.
Fix: in `paint()` stamp all vertices of paintable kinds (`ground = -9`). Keep the unpainted plinth in the
shader: skip the national paint when `nat > 8.5 && vWp.y < 0.1`. Alternative: stamp per triangle (all three
vertices decided by the triangle centroid; geometry is non-indexed).

### 2. National paint reads as a test texture
Seen: Skarn roofs and domes are a green and white checkerboard; vehicles are confetti camo. Varkos is one
saturated brick grid on roofs, hulls and the zeppelin, like toy blocks.
Fix, in `batchMaterial`:
- Buildings: cover 0.82/0.62 -> about 0.3. Apply the pattern to trim bands and one roof panel, not every face.
- Skarn splinter: frequency 4.2 -> 1.6, contrast halved, warp the coordinates with `uNoise` so edges are not a grid.
- Varkos: brick pattern only on vertical concrete faces. Hulls and roofs get flat oxblood (#5a1a14) with large
  soft weathering. Desaturate the team colour mix (0.85 -> 0.65).
- Fade all pattern detail with `fwidth` so it does not shimmer when zoomed out.

### 3. Big fights turn into white balls and mush
Seen: round white-cream blobs hide whole buildings and tank groups.
Fix:
- `explode()`: `flashP` colour [7,4.6,2.2] -> about [3.5,2,0.8], size `s*2.4+0.7` -> `s*1.4+0.35`, life 0.07.
  Use the `star`/flame cells rather than the round `glow` cell.
- Cap overlapping flashes: skip a new flash if one spawned within 0.8 tiles in the last 0.1 s.
- Post: bloom threshold 0.95 -> 1.3; clamp bloom input to 4 instead of 8.
- Add dark smoke that outlives the fire, so a blast has a light core, orange body and black edge.

### 4. Massed units are unreadable
Seen: a Dominion group is one red mass; rows of identical yellow lamps add noise.
Fix: remove one of the two lamps per vehicle and lower emissive by half; darker hull sides with lighter top
plates (use `vObjN.y`); team colour on one clear panel only; a tight dark contact shadow under each vehicle
in `contactS`. (Overlap itself is sim spacing and `unitScale` 1.34; try 1.2.)

## P1: looks cheap

### 5. Rocks and cliffs
Seen: identical faceted balls dropped on a smeared, streaked mound.
Fix: `rock()`: non-uniform scale, flattened tops, 4-5 seeded shape variants, two-octave displacement.
`buildStatics()`: place a few large slabs and many small scree instead of one ball per tile. `buildTerrain`
cliff branch: replace the planar `(x+z, y)` lookup with triplanar, add horizontal strata bands and a darker
foot. Add per-theme rock tint and snow on upward faces (snow theme).

### 6. Ore fields
Seen: an orange polyhedron grid with visible rows, repeated every tile.
Fix: `drawOre()`: offset each instance by +/-0.3 tile, scale 0.8-1.3, 3 variants per level. `crystals()`:
cluster around one larger shard using tapered 5-sided prisms. Add a soft dark-gold ground decal under each
ore tile so the field reads as one deposit. Sparser edge tiles.

### 7. Black blots: scorch, crater, hulk
Seen: spiky ink stains under every hulk; craters look like round holes with a pale ring.
Fix: `makeAtlas` `F.scorch`: remove most of the `rays` term, soften falloff, alpha 0.93 -> 0.55, warm brown.
`F.crater`: lighter centre with a directional rim, centre alpha below 0.7. `hulk` scorch size 2 -> 1.3.

### 8. Roads and bridges
Seen: road is a flat dark ribbon with scalloped edges and rounded ends; bridge is a barcode of planks in a
stepped cross shape.
Fix: `paintGround`: less domain warp for roads (0.22 -> 0.08), distance-based edge, lighter gravel shoulder,
two wheel ruts. `PROP.bridge`/`rail`: plank-by-plank colour variation, side girders, piers, ramps at the
ends; draw side beams only on open-water edges.

### 9. Water
Seen: flat navy with grainy grey speckle, same in all themes; a hard double outline at the shore.
Fix, water shader in `buildTerrain`: replace the noise-derived normal with 3 summed directional waves plus one
low-amplitude noise; wider depth gradient (`smoothstep(0.3, 0.96, w)`) with a visible shallow tint; thinner,
broken foam; per-theme shallow colour (turquoise for islands, ice grey for snow).

### 10. Map edge
Seen: the ground stops at a ruler-straight line into pure black.
Fix: add a skirt plane extending 12 tiles with the edge terrain darkened, or clamp the camera tighter
(`clampCam`, margin `m = 4` -> 0).

### 11. Theme identity
Seen: snow, desert and islands mostly change the ground. Green bushes stand in snow; buildings, units, rocks
and props are identical.
Fix: a `uTheme` uniform: snow cover on `vObjN.y > 0.7` (buildings, rocks, trees), sand dust in desert.
Per-theme foliage tint and decor in `buildStatics`. Per-theme sun and hemisphere colours.

## P2: polish

### 12. Construction
Seen: a bare yellow wire cage with rooftop chimneys floating inside it, because the model rises from below.
Fix: reveal by height in the shader (discard above `buildAnim * h`, bright edge at the cut) instead of sinking
the model; scaffold only as tall as the current cut, in dull steel, with a foundation slab and one crane.

### 13. Building surfaces and silhouettes
Skarn and Varkos each repeat one template (dome and helipad box; brick block with chimneys). Flat white
`badge()` plates and pennants look like UI arrows.
Fix: smaller, darker badges inset on one surface; per-role roof features; baked ambient occlusion per vertex
in `Geo.build()` (darken low and inward-facing vertices).

### 14. Ground detail
Pebbles and tufts appear as evenly spread identical triplets.
Fix: cluster them with a low-frequency noise gate, add 3 variants, lower the flat 0.3 spawn chance.

### 15. Carrier deck and fog edge
The carrier deck is pure black: use dark grey with markings. The fog edge is a smooth round blur: perturb the
fog lookup in `FOG_GLSL` with noise and show explored ground less dark at the boundary.

## Suggested order
1, 2, 3, 7 first (small changes, large gain), then 4, 6, 5, 9, then the rest.
Measure frame time with 300 units after 2, 9, 11 and 13.
