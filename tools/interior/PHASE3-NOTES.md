# Phase 3: solid walls (T2 first)

Branch `walk-complete`, built on dbe6ae7.

## 1. walls_solid.py + T2 typ / floors 1-5 (this commit)
- `tools/interior/walls_solid.py` `solidify(rings, lines, outer, core)`:
  - Lines are paired when within 2°, 0.08–0.40 m apart and overlapping ≥ 0.3 m. Each pair becomes a rectangle of the real gap thickness. Partial overlaps are split, and the remainders go on to the next pairing.
  - Closed WALL rings are kept as solids when thin (2A/P ≤ 0.5 m or minimum rotated-rect side ≤ 0.5 m). Wider rings are exploded into lines; the extraction has no HATCH entities, so nothing is dropped as "fill".
  - Leftover single lines are extruded 0.115 m thick (0.23 m within 0.3 m of the slab outline or touching a lift box).
  - The result is unioned, gaps under 6 cm are closed (T-junctions, corners), simplified, and polygons with holes are split into hole-free pieces.
- `build_interior.py`: `extract_plan(..., solid=True)` for towers in `SOLID_TOWERS` (env, default `T2`) on the typ plan (floors 6–19, 21–35) and the pod plan (floors 1–5). In those plans every wall is a polygon in `walls`, and `lines` is empty. The existing `open_doorways` cuts the door openings from the CAD door lines. Glass stays in `wins`. The runtime already extrudes `walls` polygons as closed solids with top and bottom caps, merged into one geometry per plan, so the JSON format and runtime are unchanged.
- Reproducibility: with the change off, the generator reproduces T1–T6 and bridges.json byte for byte. T7.json differs; it was written by a later PR-E tool run and was not touched here. Only T2.json is replaced.
- T2 typ: 70 thin rings kept, 54 pairs (76.6 m of wall), 17.9 m of single lines → 106 polygons (was 69 polygons + 166 hollow strips). Pod: 4 rings, 6 pairs → 7 polygons (was 2 + 15 strips).

## 2. Checks (T2, headless, `impl/h/p3reach.mjs`; before = dbe6ae7, after = 36f6b3e)
| Level | Reach share (doors open) before → after | m² before → after |
|---|---|---|
| B2, B1 | 1.0 → 1.0 | 73.4 / 74.7 (same) |
| 1, 3 (pod) | 1.0 → 1.0 | 83.5 → 84.6 |
| 5 (pod) | 1.0 → 1.0 | 74.6 → 75.8 |
| 6–19, 21–35 (typ) | 0.990 → 0.991 | 762.9 / 770.7 → 766.6 / 773.4 |
| 20 (conn, unchanged) | 0.996 → 0.996 | 840.6 |

- Main stair: walking down 12→11→…→1→G→B1→B2 ends on each lower floor, before and after (14/14).
- Perf, T2 floor 7 corridor: draw calls 239 → 239; triangles 3,204,716 → 3,203,972; wall geometry 7,040 → 7,008 tris (still one merged wall mesh per plan).
- Wall metres per typ floor (generator data; the runtime GLB 70 % rule applied):
  - Before: 69 polygons + 166 strips, 596 m of face lines (each double-line wall counted twice). 223 m drawn.
  - After: 106 solid polygons, 523 m (half-perimeter of the pieces). 187 m drawn.
  - The two counts aren't like for like: before counts both faces of a paired wall, after counts each solid once. The 34–40 m/floor the audit found missing come from the GLB suppression and the T6 open rect, not from pairing. They are not recovered here (see below).
- Shots (`/workspace/walkshell/impl/shots/phase3/`): `after/T2_f7_corridor.png`, `after/T2_f7_door_reveal.png`, `after/T2_f7_flat.png`, `after/T2_f7_flat_back.png`; the same names in `before/`; `compare.jpg` (left before, right after).

## 3. Findings / leftovers
- **Visually almost no change at these spots.** In T2 the walls you see in the corridor and flats are mostly the exterior GLB's interior partitions and facade (blue-grey). The CAD wall is not drawn where its footprint is ≥ 70 % inside the GLB solids (build.js `COVERED`). The cardboard look comes from those single-sided GLB partitions. The next step is the planned "GLB shell only": strip the GLB interior partitions in the walk (cut or hide them inside the slab outline, keeping the facade ring) and drop the 70 % rule for solid plans. The CAD solids then own every interior wall.
- Door lintels and frames are still 0.16 m deep (`segBox(..., 0.16)`) while paired walls are 0.15–0.40 m thick. A lintel thinner than its wall shows a step at the head. Next: record each door's wall thickness in the plan (e.g. `doorT`) and size the lintel and frame to it.
- Pairing reliability, T2: every ring was thin (70 rings kept, none exploded). 54 pairs; 17.9 m left as single lines (0.115 m), mostly short returns and stubs. Towers to watch when rolling out, from AUDIT_WALLS: T5 (150 single lines on the ground sheet) and T4/T3 (the typ plan is mirrored or rotated, and the strips paired 30/67 and 32/68). The 2° / 0.40 m limits may pair a wall face with a parallel kitchen counter or shaft line 0.3–0.4 m away; check the T3/T4 kitchens first.
- Floor 20 (conn) is not switched (outside this run's scope).
