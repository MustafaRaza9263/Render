# Tower interior data (`public/models/seven/interior/`)

Generated offline by `build_interior.py` from the DWG extraction (sheets "7th to 12th", "20th Connect", "Ground"),
the GLB slab outlines (structure_spec), `bridges.glb` and `podium.bin` (podium walk layers, `tools/podium/`; build that first). Do not edit by hand. Loaded at runtime through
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
| `open` | rects `[u0, v0, u1, v1]` forced open before walls are drawn (the GLB outline has GLB stair-well notches) |
| `plans.typ / conn / gnd` | `walls`: closed polygons (flat lists); `lines`: open wall lines `[ua, va, ub, vb]` (drawn as 0.12 m strips); `cols`: column rects; `lifts`: `[u0, v0, u1, v1, face]` with door face 0 −u, 1 +u, 2 −v, 3 +v; `doors`: door openings `[ua, va, ub, vb]` (one line per opening; doors arrive in the next PR, this PR draws lintels); `wins`: window spans `[ua, va, ub, vb]`; `rooms`: `[name, u, v]` label points |
| `lobby` | ground lobby rect (lifts + main stair shaft, padded 1.5 m). The ground plan only covers this rect |
| `entry` | street passage `{rect, ax, dir, len, hs, legs?}` from the lobby edge to the nearest street-level ground, where the podium ground hall (`podium.bin` layers at ~1.22 m) counts as street; the 0.5 m apron and 1.25 m beyond it must be solid ground. Since the final stage every tower's passage is 1.25–1.5 m long and opens into the hall: `rect` in cm runs along `ax` (0 = u, 1 = v) in direction `dir` away from the lobby; `hs` = street height (m) at the outer end. Cove (T6) has no street within 20 m, so its entry is a two-leg arcade: `legs` = `[{rect, ax, dir}, ...]` ordered from the lobby outward (`rect`/`ax`/`dir` repeat leg 1; the last leg is the outer end), `arcade: true`, `len` ≈ 69 m, one cut box per leg (`entry`, `entry2`). Runtime (stage 2) adds a 0.5 m walkable APRON strip beyond the outer end and builds the entrance steps from `hs` |
| `spawn` | `[u, v]` corridor point by the lifts on residential floors (test entry `?walkat=`) |
| `stairs` | 2 dog-leg stairs: `{id: 'main'|'emg', box, ax, enter, dA, dB, up, from, to}`. `box` = tread zone rect (cm). `ax` = travel axis (0 = u, 1 = v). `enter` = −1/+1: end of the travel axis with the floor landing (depth `dA` cm); the mid landing (depth `dB`) is at the other end. `up` = lane (0 = lower cross-axis half) that climbs from the floor landing. `from` = `'G'` or 6, `to` = `'R'` |
| `cuts` | up to 4 boxes `{id, rect, y0, y1}` where the exterior GLB is discarded while the walker is in this tower (stair shafts, ground lobby, entrance passage) |

Shaft rect = `box` extended by `dA` at the `enter` end and `dB` at the other end along `ax`.

### Flipping a stair
- `up` (0/1) picks the lane that climbs from the floor landing. To swap lanes, change `up` on that stair in `Tn.json`; nothing else changes.
- `enter` (−1/+1) is the end with the floor landing. To flip it, negate `enter` and swap `dA`/`dB`; the shaft rect and cut boxes stay the same. `build_interior.py` does this for the stairs listed in `STAIR_FLIP`. T5 and T7 `main` are flipped there because the inferred end was a dead-end pocket on the typical floors.
- Riser layout per rise H (runtime, `src/interior/stairs.js`): n0 = round(H / `consts.riser`), pairs p = ceil(n0 / 20), r = round(n0 / 2p) risers per flight, riser = H / 2pr. Typical floors: 1 pair of 10 × 152.4 mm. 20→21: 2 pairs of 8 × 152.4 mm. G→6 (podium): 11 pairs of 9 × 155.5 mm.

## `bridges.json` (v = 1)

`decks`: `{a: [x, z], b: [x, z], w, y, link: [Ti, Tj]}` in **web metres**: a deck rectangle from a to b, width w,
walkable at y = 74.08 (the Connect floor level). The GLB already draws the deck, rails and roof.
