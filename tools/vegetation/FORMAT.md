# `public/models/seven/vegetation_instances.json`

Compound planting exported from the V-Ray proxies of the 3ds Max scene (web frame, metres, +Y up). One object per
instance: `{kind, name, x, y, z, h, r, file}`. `kind` is `tree` | `shrub` | `ground`, `x, y, z` the base point, `h` the
height and `r` the radius (m), `name` the proxy name, `file` the source scene. Drawn by `src/props.js`
`buildCompoundPlanting` (instanced, chunked for frustum culling, CUT-box aware through `cutify`).

## Clean-up pass (`node tools/vegetation/clean_vegetation.mjs`)
The raw export put garden props on every tower floor: about 4,500 instances inside the tower slabs, shrubs up to 4.8 m
tall that ran floor to ceiling through corridors and rooms, and hundreds of ground planes on the Connect floor. The tool
rewrites the file in place and is idempotent. It needs `public/models/seven/interior/Tn.json` (slab outlines and frames)
and `public/models/seven/interior/podium.bin` (covered podium layers). Rules:

| where | rule |
| --- | --- |
| inside a tower slab outline, y > 31 m, below the roof (124.2 m) | `ground` and `tree` dropped; a `shrub` survives only within 0.6 m of the slab edge (the planter strip) and is clamped to h ≤ 1.1 m, r ≤ 0.55 m |
| tower roof terraces (inside a slab, y ≥ 124.2 m) | kept; shrubs clamped to h ≤ 1.6 m, r ≤ 1.0 m |
| shrub within 1.5 m of a tower slab outline, y > 31 m (Connect terraces, balconies) | h ≤ 1.2 m |
| shrub on a covered podium layer (parking decks, ground hall) | h ≤ 1.2 m, r ≤ 0.8 m |
| everything else | unchanged |

Run it again after regenerating the export or the tower interiors.
