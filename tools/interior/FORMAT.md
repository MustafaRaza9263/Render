# Tower interior data (`public/models/seven/interior/`)

Generated offline by `build_interior.py` from the DWG extraction (sheets "7th to 12th", "20th Connect", "Ground"),
the GLB slab outlines (structure_spec), `bridges.glb`, `glb_solids.json` and `podium.bin` (podium walk layers, `tools/podium/`; build that first). Do not edit by hand.

### Regenerating
1. `node tools/interior/glb_solids.mjs` (only when the tower GLBs or the level heights change) writes `tools/interior/glb_solids.json`.
2. `python3 tools/interior/build_interior.py <repo> <repo>/public/models/seven/interior` (needs `/workspace/cad`, `/workspace/seven` and `bridges_tris.json` next to the script).
3. `node tools/podium/build_podium.mjs` (clears the tower cut boxes out of the podium layers), then step 2 again so the entrance passages see the new podium. A second round changes nothing.

The DWG plans are shifted per tower by `CAD_FIT` in `build_interior.py` (a rigid fit of the plan walls to GLB LOD0 sections at
floors 14 and 26, checked on 8, 32 and 20; 0–0.23 m) so the generated walls sit on the GLB ones. The stair cut boxes `main` / `emg`
are clipped to stay `CUT_INSET` 0.3 m inside the floor outline (slab outline + `open` rects), so the facade, balconies and their
rails are never discarded. Loaded at runtime through
`net.js` `fetchJson` (gzip + `?v=<hash>`, immutable cache).

## `Tn.json` (one per tower, v = 1)

All plan coordinates are **integer centimetres** in the tower's local frame (u, v).

| key | meaning |
| --- | --- |
| `v` | format version (runtime checks `v === 1`) |
| `id`, `name` | `T3`, `Imperial` |
| `frame` | `{cx, cz, a}`: web x = cx + u·cos(a) − v·sin(a); web z = cz + u·sin(a) + v·cos(a); `a` in degrees. three.js group: `position (cx, 0, cz)`, `rotation.y = −a` (radians); local mesh x = u, z = v |
| `consts` | `slab` 0.152 (slab thickness m), `lobbyTop` 7.30 (ground lobby ceiling, m), `passTop` 3.66 (entrance passage ceiling), `riser` 0.1524 (target riser) |
| `levels` | 32 entries `{n, y, plan}` bottom to top: `G` (y 0.612, plan `gnd`), 6–19 (`typ`, 31.408 + 3.048k), 20 (`conn`, 74.080), 21–35 (`typ`, 78.956 + 3.048m), `R` (124.676, plan `null`). `y` = finished floor level in metres (GLB slab top) |
| `slab` | flat `[u0, v0, u1, v1, ...]` GLB slab outline of the residential floors (balconies included) |
| `open` | rects `[u0, v0, u1, v1]` forced open on typ and conn before walls are drawn: the stair cores (`CORE_ACROSS` 1.5 m across the flights, clipped 0.3 m inside the slab bbox) and the stair-foyer notches of the GLB outline (`stair_notches`, PR-3); the GLB outline has GLB stair-well notches that otherwise cut the stair foyers off |
| `plans.conn.open` | optional plan-level open rects added to `open` for that plan only (PR-3: sky bridge doorways, from 1.0 m inside a deck end that meets the tower square to its frame to 1.6 m out over the deck, deck width less 0.6 m each side) |
| `plans.typ / conn / gnd` | `walls`: closed polygons (flat lists); `lines`: open wall lines `[ua, va, ub, vb]` (drawn as 0.12 m strips); `cols`: column rects; `lifts`: `[u0, v0, u1, v1, face]` with door face 0 −u, 1 +u, 2 −v, 3 +v (a lift between two or more neighbours that agree on a face takes that face; PR-5); `doors`: door openings `[ua, va, ub, vb]` (one line per opening; lintel, frame and the PR-4 leaf from `leaves`); `wins`: window spans `[ua, va, ub, vb]`; `rooms`: `[name, u, v]` label points |
| `plans.typ / conn / gnd .leaves` | PR-4 door leaves, one entry per `doors` line (same index): `null` (lift door line, or a PR-3 `EXTRA_DOORS` glazed-passage opening: no leaf) or `[hinge, side, type, open]`. `hinge` 0 = end a, 1 = end b, 2 = a pair of leaves hinged at both ends (openings ≥ 1.4 m); for a slider the end it slides towards (into the wall, a pocket slider). `side` +1 / −1: the leaf swings (a slider runs) on the side of the left normal of a→b, n = (−(vb−va), ub−ua) / L, or on the other side. `type` `entry` (flat entrance: the door line nearest each DWG "ENT." text, swings into the flat), `stair` (a side point within 0.6 m of a stair shaft: fire door with a vision panel, swings into the stair, the exit direction from the floor), `bath` (narrower than 0.88 m, or a small wet room), `room`, `slide` (≥ 1.0 m between a room and a balcony / terrace / open deck). `open` = the largest swing in degrees (60..95, 5° steps) whose leaf stays clear of the plan walls. The DWG has no swing arcs (its door blocks are 2-3 parallel lines across the opening), so hinge and swing are inferred by `door_leaves` in `build_interior.py` (PR-6: when the lobby flood leaked into the flat, so both sides are lobby region, the entrance swings away from the side the walk from the lift fronts reaches first): lobby reach with every doorway closed (flood from the lift fronts), room labels, region areas, and the free floor / wall beside each jamb. Runtime: `src/interior/doors.js` |
| `plans.<kind>.solid` / `.doorT` | Phase 3 (T2 only so far, `SOLID_TOWERS`): `solid: 1` marks a plan whose walls are all CAD solids (`walls_solid.py`: paired lines, thin rings, single lines 0.115 / 0.23 m; `lines` empty). The runtime then strips the tower GLB's interior partitions on those floors at load (`src/interior/gstrip.js`: vertical faces of the non-instanced, non-glass lod0 meshes more than `FACADE_ZONE` inside the slab outline, or inside the lobby rect on `pod`) and lets the GLB stand in for a CAD wall only within `FACADE_ZONE` of the floor outline. `doorT`: one number per `doors` line (cm, 0.1 cm precision so the lintel is flush with the wall) (same index), the host wall thickness in cm measured across the wall 0.12 m beyond each jamb (mean of the ends that hit a wall, clamped 8..45; 16 when neither does). `doorO`: one number per `doors` line (0.1 cm precision), the host wall centre's offset from the door line along its left normal n = (−(vb−va), ub−ua) / L, in cm (±20 max; DWG door lines often sit on one wall face). The lintel is `doorT` thick and the frame `doorT` + 4 cm deep, both centred on the wall (door line + `doorO`). `wallsHead` (run 5): the plan's wall polygons before `open_doorways` cut the doors; the runtime extrudes `walls` (door-cut, also the collision raster) from the floor to the door head and `wallsHead` from the door head to the ceiling, so the wall runs over every door as one solid and no separate lintel is drawn |
| `plans.typ / conn / gnd .hall` | PR-6 common hall (corridors, lift lobby; the ground lobby on `gnd`): rects `[u0, v0, u1, v1]` cm on the 0.1 m lattice. From `hall_and_flats` in `build_interior.py`: the lobby flood region of `door_leaves` (doorways closed, seeded at the lift fronts), split by a geodesic Voronoi between hall seeds (lift fronts, the corridor side of each entrance, Lobby / Passage / Corridor / Stair labels, with a `HALL_LEAD` 2.5 m head start) and flat seeds (the flat side of each entrance, flat room labels), so the DWG's doorless flat openings do not pull the hall into the flats; the flat side of every entrance is cut out (door width + 0.3 m each end, 2 m deep), corridor-end pockets closed off by entrance door bands (< 8 m2) are added, pieces under 1 m2 dropped. Runtime: hall flooring, dropped ceiling, skirting / wainscot, lights and signs (`src/interior/hall.js`) |
| `plans.typ / conn / gnd .flats` | PR-6 flat numbers: `[[door index, flat], ...]` for every `entry` door. Flats are numbered 1.. **clockwise seen from above** (increasing `atan2(v, u)`: v runs down the plan like the screen) along the hall outline, starting at the main lift bank (the bank with the most cars): the order the outline (oriented with positive signed area in (u, v)) passes each door's corridor-side point (0.45 m out). Doors on a stair foyer within 3 m of the outline project onto it there. Plaques read `<tower> <floor 2 digits><flat 2 digits>`, e.g. `Imperial 0704` (floor 7, flat 4); floor 20 Connect and the ground have no flats in the DWG (no "ENT." texts), so their lists are empty |
| `plans.typ / conn .glb` | `{solid, rail}` rects (cm, on the 0.1 m lattice) where the exterior GLB stands: `solid` = GLB geometry crossed at 0.5, 1.2 and 1.9 m above every sampled level of the plan (walls, facade panels, glazing, columns), `rail` = at 0.5 m only (balcony rails, parapets). Copied from `glb_solids.json`. Runtime: within 1 m of the floor outline they block the walker (DWG doorways stay open); DWG walls, lines, windows, lintels and columns whose footprint is ≥ 70 % inside them (grown by 0.1 m) are not drawn, because the GLB already draws them |
| `lobby` | ground lobby rect (lifts + main stair shaft, padded 1.5 m). The ground plan only covers this rect |
| `entry` | street passage `{rect, ax, dir, len, hs, legs?}` from the lobby edge to the nearest street-level ground, where the podium ground hall (`podium.bin` layers at ~1.22 m) counts as street; the 0.5 m apron and 1.25 m beyond it must be solid ground. Since the final stage every tower's passage is 1.25–1.5 m long and opens into the hall: `rect` in cm runs along `ax` (0 = u, 1 = v) in direction `dir` away from the lobby; `hs` = street height (m) at the outer end. Cove (T6) has no street within 20 m, so its entry is a two-leg arcade: `legs` = `[{rect, ax, dir}, ...]` ordered from the lobby outward (`rect`/`ax`/`dir` repeat leg 1; the last leg is the outer end), `arcade: true`, `len` ≈ 69 m, one cut box per leg (`entry`, `entry2`). Runtime (stage 2) adds a 0.5 m walkable APRON strip beyond the outer end and builds the entrance steps from `hs` |
| `spawn` | `[u, v]` corridor point by the lifts on residential floors (test entry `?walkat=`) |
| `stairs` | 2 dog-leg stairs: `{id: 'main'|'emg', box, ax, enter, dA, dB, up, from, to}`. `box` = tread zone rect (cm). `ax` = travel axis (0 = u, 1 = v). `enter` = −1/+1: end of the travel axis with the floor landing (depth `dA` cm); the mid landing (depth `dB`) is at the other end. `up` = lane (0 = lower cross-axis half) that climbs from the floor landing. `from` = `'G'` or 6, `to` = `'R'` |
| `lifts` | PR-5 working lifts: `{cars: [{rect, face, kind}], stops: [k…]}`. `rect` is the typical-floor lift box in cm (DWG), `face` as in `plans.*.lifts`, `kind` `'pass'` or `'cargo'` (from the lift block label or the nearest "Pass" / "Cargo" text within 0.6 m; one service lift per tower). `stops` are the level indices the cars serve (every level with a plan: G, floors 6–35 with 20 Connect; no basements, podium floors 1–5 or roof). The runtime (`src/interior/liftspec.js`) derives the shaft, car, door opening (1.0 m passenger, 1.1 m service) and call panel from these; the raster marks each shaft rect WALL and `collide.js` asks `TowerLifts.floorAt` for a car floor there |
| `cuts` | up to 11 boxes `{id, rect, y0, y1}` where the exterior GLB is discarded while the walker is in this tower (and the raster's GLB mask ignores the GLB inside them on the plans whose level they span): `main` / `emg` stair shafts (the whole shaft rect, PR-B, kept 5 cm inside the floor outline), `lobby`, `deckN` sky bridge doorways at square deck ends (N = index in `bridges.json`; 1.6 m deep, deck width less 0.4 m each side, floor + 0.05..2.6 m; the runtime then skips its own doorway box for that deck), the PR-3 `EXTRA_CUTS` (`foyer1`, `wingN` / `wingS`, `wing20`, `wedge20`) `entry` / `entry2`, and `lifts` / `lifts2` (PR-5: one per lift bank, the bbox of the bank's lift rects plus 0.42 m in front for the lobby wall and 0.15 m at the back and sides, y 0.3 .. roof − slab − 0.02, so the GLB core never covers the shafts, cars or landing doors). Budget: `CUT.MAX` 16 = tower cuts + runtime doorways for skew deck ends + podium doors (worst case T3: 11 + 0 + 4 = 15) |

Runtime finishes (`src/interior/build.js`): the GLB slab top is at the level `y` and its soffit at the next level `y − consts.slab`
(±3 mm, printed by `glb_solids.mjs`). Generated floors sit 2 cm above the slab top, ceilings 3 cm below the soffit. Every DWG door
gets a frame (5 cm jambs and head, 0.2 m deep) under its lintel.

Shaft rect = `box` extended by `dA` at the `enter` end and `dB` at the other end along `ax`.

### Flipping a stair
- `up` (0/1) picks the lane that climbs from the floor landing. To swap lanes, change `up` on that stair in `Tn.json`; nothing else changes.
- `enter` (−1/+1) is the end with the floor landing. To flip it, negate `enter` and swap `dA`/`dB`; the shaft rect and cut boxes stay the same. `build_interior.py` does this for the stairs listed in `STAIR_FLIP` and sets `up` from `STAIR_UP`. Both come from the DWG: every plan sheet has an "Up" and a "Dn" text on each stair's floor landing, in front of the up and down flights (checked on the ground, 6, 7-12, 13-18, 19, 20, 21, 30-35 and roof sheets for all 14 stairs). T5/T7 `main` (also found in the stage-3 connectivity check) and T6 `main` are flipped; T1 `main`, T4 `emg` and T6 `emg` climb in the upper lane. T3 `emg` keeps its reachable -u floor landing although the DWG has it at +u (that foyer is closed by GLB core walls; see the note in `build_interior.py`).
- Riser layout per rise H (runtime, `src/interior/stairs.js`): n0 = round(H / `consts.riser`), pairs p = ceil(n0 / 20), r = round(n0 / 2p) risers per flight, riser = H / 2pr. Typical floors: 1 pair of 10 × 152.4 mm. 20→21: 2 pairs of 8 × 152.4 mm. G→6 (podium): 11 pairs of 9 × 155.5 mm.
- Stair geometry (PR-B, `stairs.js`): each flight is one folded-plate prism (saw-tooth top with 25 mm nosings, 150 mm waist soffit that meets the landing soffit), with 40 mm stringers on both sides; landings are full-width 200 mm slabs flush with the level (+2 cm finish, like the floors). Well-side balustrade: one continuous round rail per flight pair at 0.9 m over the nosing line that turns across the well at each landing, newels at the turns, two balusters per tread; a wall rail on brackets on the other side; a guard round the void at the top stop. The walker's eye follows `stairRamp` (the pitch line through the tread centres), so it glides over the risers.

## `furniture_T2.json` (PR-7 trial, v = 1)

Generated by `tools/interior/build_furniture.py [repo]` from `T2.json` (plan `typ`) and the DWG segments
(`/workspace/cad/segs.pkl`, layers `FURNITURE` / `KITCHEN COUNTER` on the 7th-12th floor sheet, mapped with
`data/index.json` `dwg_to_local` plus `CAD_FIT['T2']`). Run it after `build_interior.py` whenever `T2.json` changes.

| key | meaning |
|---|---|
| `tower`, `plan`, `floors` | `T2`, `typ`, the level numbers that show the furniture (`[9, 10, 11]`; the runtime shows them while the walker is within one level) |
| `items` | `{t, u, v, a, w, d, room, flat, ...}`: type (`bed`, `nightstand`, `dresser`, `wardrobe`, `sofa`, `armchair`, `coffee`, `dining`, `counter`, `fridge`, `wc`, `vanity`, `shower`), centre `u, v` (tower-local cm), `a` the direction the front faces in degrees, front = (sin a, cos a) in (u, v) (0, 90, 180, 270; the back sits on a wall), `w` width across the front and `d` depth (cm), the DWG `room` label, the `flat` number (PR-6 numbering). Extras: `src: 'dwg'` (from a DWG line), `master` (bed), `chairs` (dining: 4 or 6) |
| `counts`, `dwg_lines`, `unplaced`, `verify` | per-type counts, DWG lines used, pieces that found no spot `[room, type, flat]`, and the generator's self-check (footprints overlapping walls by more than 5 %, pairs of overlapping footprints) |

Runtime: `src/interior/furniture.js` (parts per type, one merged geometry per material instanced per furnished level;
beds, sofas, armchairs, coffee and dining tables (with the chairs), counters, fridges, dressers and wardrobes collide
through `TowerFurniture.blocks`, called from `collide.js standAt`).

## `bridges.json` (v = 1)

`decks`: `{a: [x, z], b: [x, z], w, y, link: [Ti, Tj]}` in **web metres**: a deck rectangle from a to b, width w,
walkable at y = 74.08 (the Connect floor level). The GLB already draws the deck, rails and roof.

### PR-3 generator tables (`build_interior.py`)

- `EXTRA_DOORS[tid][kind]`: DWG door lines appended to a plan before `open_doorways` (T3 / T4 Connect -u wing passage).
- `open_doorways(plan)`: every door line cuts a `DOOR_T` 0.40 m deep gap through walls / lines / windows (shapely), so doorways
  stay open (door leaves come in PR-4).
- `EXTRA_CUTS[tid]`: `(id, [u0, v0, u1, v1] m, span)` GLB cut boxes; span `'typ'` = floors 6..R, `'conn'` = floor 20 only, or an
  explicit `(y0, y1)` tuple.
- `STAIR_FLIP` / `STAIR_UP`: see *Flipping a stair* (T3 emg now flipped to the DWG +u end, up = 1).
- Deck doorways: computed from `compute_decks()` (run before the tower loop) for every deck end within 1 deg of square to the tower frame.

