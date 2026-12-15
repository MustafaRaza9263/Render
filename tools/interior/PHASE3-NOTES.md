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


## Run 2 (Dec 15): GLB partitions stripped, CAD solids own the T2 interior walls

Commits on walk-complete: 41c262a [3a], b06e488 [3a+], 917d51e [3c], de556a9 [3c+], then this notes commit.

**(a) Strip at load (src/interior/gstrip.js, main.js stripSolidGlb).** When a tower's interior data has a plan with
`solid: 1` (generator, T2 typ + pod) and its `<id>_lod0` is in the scene, every vertical triangle (|n.y| < 0.35) of the
non-instanced, non-glass lod0 meshes whose centroid is inside the slab outline and more than FACADE_ZONE (1.0 m) from it,
at a height inside a solid floor (floor + 0.05 .. next floor - 0.2; pod floors only inside the lobby rect) is removed by
rewriting the index (no new meshes, no draw calls). T2: 17,489 triangles removed. Windows and sliders (instanced), facade
shell, slab edges, rails and conn floor 20 are untouched. build.js: on a solid plan the GLB mask that suppresses a CAD piece
(>= 70 % covered) is cut to the FACADE_ZONE band (facadeOnly), so every interior CAD solid is drawn. The strip lasts for
the session (an evicted interior leaves the GLB stripped; only visible through windows).

**Floors 9-11 reach 0.942 (pre-existing, also at 3873ff9):** PR-7 furniture: flat 6's dining table (with its 0.35 m chair
pad) sealed ~34 m2 of the flat. Moved 0.2 m along v (build_furniture.py FIXES, furniture_T2.json): 0.976.

**(b) The 34-40 m/floor.** That audit figure is T3/T4 (self-intersecting closed WALL rings > 0.8 m dropped as hatch). T2's
DWG has 70 closed rings, all valid and all kept in solid mode (make_valid area = buffer(0) area, none fails keep_slab;
script impl/p3/wallm.py): nothing in extract_plan / walls_solid drops T2 walls now. What still hid CAD walls after
walls_solid was the runtime 70 %-inside-GLB rule, now limited to the facade band. Drawn T2 typ wall mesh per floor (vertical
face area / height): 1,762 -> 3,073 m2 = 608 -> 1,061 m of wall face, about +227 m of centreline per typical floor now drawn
as CAD solids (includes lintels; pod/bas/gnd/conn unchanged).

**(c) Door heads.** Generator door_thickness: plans.<kind>.doorT (host wall thickness, cm, probed 0.12 m past each jamb)
and doorO (wall centre offset from the door line, cm; 49 of 87 typ door lines sit off-centre, up to 14 cm). Lintel = doorT
thick, frame = doorT + 4 cm, both centred on the wall. hall.js trim/plaque face cap 0.2 -> 0.3 m (the 0705 plaque was buried
in a 36 cm wall before that). T2 typ doorT: mostly 37/36 cm (corridor/party walls) and 15/16 cm; 4 clamped at 45.

**(d) Checks (testA = de556a9 vs testB = 3873ff9, T2):**
- Reach, doors open, every level: min 0.975 (floors 9-11), typ 0.991, conn 0.996, pod/bas 1.0.
- Main stair 12 -> B2: 14/14 ok.
- Floor 7 corridor perf: calls 239 -> 237, triangles 3,203,972 -> 3,148,185 (GLB -17.5k stripped, CAD walls +2.5k).
- Shots: impl/shots/phase3/after2/ (4 spots + T2_f7_corridor_dusk.png), compare2.jpg (before | after2), after2/checks/
  (f12 flat, f25 corridor, f3). No sky/void seen; the grey GLB panel in the flat shot is now the CAD wall.
- Not proven exhaustively: GLB-only partitions (no CAD wall under them) are removed too, so a few spots can now be open plan
  where the GLB had a wall; partial CAD/GLB overlaps inside the 1 m facade band can still z-fight.
