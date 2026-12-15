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


## Run 3 (Dec 15): GLB-gap sweep, z-fight, rollout to T1, T3, T4, T5, T6

**(a) Sweep (walls_solid.glb_gaps, build_interior.restore_glb_gaps).** GLB section solids (plans.typ.glb.solid) inside
the strip region (slab outline inset 1.0 m) with no CAD wall or column within 0.3 m. A piece is restored as a CAD solid when
it spans (both ends within 0.45 m of a wall/column/the outline) or has one end anchored, is at least 1 m long and sits by a
bath/kitchen/store label. It keeps its GLB thickness (at least 0.115 m) and is extended 0.35 m into the walls. Pieces under
0.6 m long ('short' trim/fins), over 0.5 m thick ('block') or with free ends are left out. Rooms closed = enclosed
free-space regions (doors closed) the restored pieces add. Typical floors (pod plans carry no GLB section, so pod is not swept):

| tower | pieces | restored (m) | left out (m) | rooms closed |
|---|---|---|---|---|
| T1 | 16 | 7 (9.8) | 9.0 | 1 |
| T2 | 37 | 20 (26.3) | 14.7 | 5 |
| T3 | 24 | 10 (17.1) | 5.1 | 2 |
| T4 | 21 | 8 (17.0) | 5.5 | 1 |
| T5 | 24 | 7 (11.3) | 7.5 | 1 |
| T6 | 6 | 4 (7.6) | 0.8 | 0 |
| T7 (held) | 22 | 5 (8.3) | 6.8 | 1 |

**(b)** gstrip.js also drops a facade-band GLB face (within FACADE_ZONE + 5 cm of the outline, solid typ floors) whose three
corners lie within 2 cm of one CAD wall edge and inside its span (the CAD face covers it), so the GLB never z-fights a CAD
face. T2 4,380 triangles; T1 1,816, T3 5,974, T4 3,713, T5 8,273, T6 1,050. Floor 12 seam: the lintel is now 2 cm into the
jamb walls and doorT/doorO carry 0.1 cm, so the lintel faces are flush. A faint hairline at that door's jamb line is
still visible in chk_f12_flat_side.png (the lintel and the wall are separate pieces; a true weld would mean cutting
openings only up to the door head in the generator).

**(c, d) Rollout.** make_valid replaces buffer(0) for rings, and the repaired area replaces the signed area as the keep test.
The big closed rings that the old rule dropped as hatch are all kept: T3 5 rings = 34.4 m, T4 5 = 40.0 m, T5 1 = 6.9 m,
T7 1 = 6.8 m of centreline per typical floor. Kitchens: no open WALL line pairs 0.25-0.40 m apart within 3 m of a kitchen
label in any tower, so the 0.40 m pairing does not merge counters or shafts. T5 single lines (0.115/0.23 m solids): 9.76 m
on typ, 1.37 m on pod. Drawn wall centreline per floor, typ (wall mesh vertical area / height / 2), before -> after:
T1 388 -> 504, T3 329 -> 448, T4 329 -> 472, T5 366 -> 533, T6 156 -> 295 (T7 candidate 353 -> 536). Pod drops (T1
139 -> 98, T6 112 -> 97, T4 108 -> 89, T5 122 -> 104) because each pair of 12 cm strips (4 faces) is now one solid (2 faces).
T4's gnd changed too (133 -> 115): the stair landing depth dB and the spawn follow the new walls (gnd lines and xr); not yet
checked by eye.

Reach (doors open, every level except gnd) and main stair 12 -> B2, at the floor 7 corridor perf spot:

| tower | min reach | stair | calls | tris | stripped |
|---|---|---|---|---|---|
| T1 | 0.960 (f11) | 14/14 | 285 | 3,393,093 | 17,931 |
| T3 | 0.985 | 14/14 | 174 | 2,241,760 | 18,784 |
| T4 | 0.987 | 14/14 | 252 | 3,148,869 | 16,797 |
| T5 | 0.951 (f11) | 14/14 | 134 | 2,240,597 | 29,334 |
| T6 | 0.957 (f11) | 14/14 | 192 | 2,392,761 | 14,589 |
| T7 (held) | 0.936 | 14/14 | 231 | 3,293,872 | 28,785 |

The "before" perf numbers from the 3873ff9-era build were taken before lod0 had loaded, so they can't be compared; a fair
before/after needs the same lod0 wait (next run). T7 is NOT pushed: with solid walls its typical floors reach 0.936. The
candidate (gnd plan kept from the current file, the PR-E hand changes, only gnd differed) is in impl/p3/T7_solid_candidate.json.
(e) rollout shots and the contact sheet were not taken in this run.


## Run 4 (Dec 15): closed pockets, T7 on

Commits: 8465463 (generator + T1-T3), 42d0876 (T4-T6), d70a35a (T7), then this notes commit.

**Cause of the pockets.** They are not specific to floors 9-12. The same pockets appear on every typical floor, and floor 11
only adds a ~1 m2 pocket by the lift lobby (all towers; runtime, not plan). The main cause in T5, T6 and T7 was a
free-standing thin WALL ring (wardrobe front or screen, 1.5-1.9 m x 0.12 m) beside a bedroom door. Together with the
GLB solid in the facade band, it left under 0.5 m to reach the door (maps of these pockets, made with h/p3map.mjs and
p3/drawmap.py, were saved to /tmp/map_*.png, which a box replacement would lose). T1, T3 and T4 also had restored GLB-gap partitions across the way, and T1 had walls with a GLB
opening and no DWG door line.

**open_pockets (build_interior.py, typical plans of solid towers):**
1. Free-standing thin wall pieces (< 0.6 m2, <= 0.2 m thick) within 0.45 m of a door opening are trimmed back 0.7 m from
   it.
2. Free floor is computed with doors open, a 0.25 m walker radius, columns, lifts and the facade-band GLB solids and rails.
   For each pocket of 1 m2 or more that is not a lift or stair core:
   - a restored GLB-gap partition that separates it from the main floor is dropped;
   - otherwise a 0.9 m door line is cut where the GLB section has an opening (>= 0.75 m), or a CAD window span between the
     two becomes a door line;
   - otherwise the pocket is left closed.

Actions on typical floors:
- T1: 10 trims, 3 GLB-opening doors, 1 restored piece dropped.
- T2: 10 trims, 3 restored pieces dropped; 2 pockets left closed (2.5, -9.3) and (-2.5, -9.3), 3.5 m2 each.
- T3 and T4: 2 restored pieces dropped each.
- T5: 9 trims. T6: 5 trims. T7: 7 trims.

**Reach (doors open, every level except gnd), minimum per tower:** T1 0.964, T2 0.967, T3 0.986, T4 0.987, T5 0.968,
T6 0.991, T7 0.970. Below 0.97:
- T1: pocket by the Ser.Balcony (-0.7..2.8, -10.6..-3.1), 8.8 m2; 4.4 m2 at (6.3..10.8, -5.6..-4.6); three 3 m2 strips.
- T2 floors 9-11: a furniture pocket, 4.1 m2 at (-13.8..-10.5, -15.9..-13.9), appeared after the wall trims.
- T5 and T7: four 4.4-4.8 m2 pockets at u +-11.4..12.9 (the facade-band GLB; no GLB opening and no window line found).

**T7:** the gnd plan was kept from the PR-E file. SOLID_TOWERS now defaults to T1-T7.

Not done in this run: (c) wall carried over the door head and lintel dropped (the floor 12 hairline remains), and
(d) rollout shots, contact sheet and fair before/after perf.


## Run 5 (Dec 15): wall over the door head

**(c) Done.** In open_doorways, a solid plan keeps its walls as they were before the door cuts, in `wallsHead`. At runtime,
build.js extrudes the door-cut `walls` (also used for collision) from the floor to DOOR_HEAD and `wallsHead` from DOOR_HEAD
to the ceiling, so the wall runs over every door as one solid. The separate lintel is gone; the frames stay (doorT/doorO).
All seven towers were regenerated, and the typ/pod plans are unchanged apart from `wallsHead`. T7 keeps the PR-E gnd plan.
The re-shot floor 12 door (shots/phase3/seam/chk_f12_flat_side.png) shows no hairline above the frame; the 0705 plaque
and frame are intact (seam/T2_f7_door_reveal.png).

**(d) Fair perf, incomplete.** p3reach's perf now uses the same wait in both builds: lod0 in the scene, then up to 20 s
for the strip. Only T2 has a clean pair (678587e -> c75affe, floor 7 corridor): calls 226 -> 226, triangles 2,615,693 ->
2,623,577, wall mesh 9,516 -> 13,748 triangles, strip 17,489 -> 21,869 (+4,380 z-fight faces). The other towers hung
on the 678587e build (lod0 never appeared within the wait) and were stopped. The p3/pf_* files for the other towers are
stale and not comparable. Rollout shots (h/p3shots.mjs, written but not run) and contact.jpg are still to do.


## Run 6 (Dec 15): rollout shots, pocket classes, T2 furniture, perf

**Shots.** h/p3shots.mjs (fixed: ev arg array; snaps starts to a valid spot after placing the walker on the level;
STUBS=T:u:v adds a view of a trimmed piece). Output: impl/shots/phase3/rollout/ (19 png + contact.jpg, not in the repo):
T1-T7 f7 corridor + flat, T4_G_ground, T5/T6 trim stubs (T5 -15.8,9.3 / -8.4,9.3; T6 -5.1,-10.3 / 0.8,9.8).
In the stub shots the trimmed wardrobe fronts read as loose free-standing white panels beside the bedroom doors (they no longer
touch anything), and the door frame head runs on past the opening. It looks wrong; it should be a wardrobe or be dropped.

**Pocket classes** (floor 7, same on every typical floor; p3/q_T*.json + pock.py; labels within 1.6 m, CAD door/window lines):
- excluded (CAD void, duct or unlabelled facade ledge under 5 m2): T1 4.4 (lift lobby window ledge), 3x3.0 (0.7 m ducts
  by the "Open" label), 0.7; T2 2x2.0 (+-2.5,-9.3 ledges), 3x1.2 (ducts by the baths); T3 1.1, 1.1, 1.0, 0.5; T4 2.4
  (unlabelled, 0.5 m from the Bath Room label: a ledge by the rule, check), 0.9, 0.5; T5 and T7 4x 4.4-4.8 m2 labelled "Open"
  in the CAD (open shafts).
- real: T2 Bath (10.2..12.7, 16.6..17.6, 2.7 m2) behind a 0.76 m CAD door; T6 2x Ser.Balcony 0.9 m2 behind a 0.76 m CAD door.
  The door lines are there and the walls are cut (0.72 m clear), yet the runtime raster stays closed. Not found yet, not fixed.
- unclear: T1 8.8 m2 (-0.7..2.8, -10.6..-3.1): no label, at the facade behind a row of DWG door lines with GLB mullions,
  no door in its inner walls. Kept in the metric.
- raster slivers: T5 1.1 (u -2.8 line), T7 0.6 (Foyer line). Kept.

Reach floor 7, raw -> excluding the voids: T1 0.966 -> 0.986, T2 0.985 -> 0.995 (f10 0.980 -> 0.992), T3 0.989 -> 0.997,
T4 0.989 -> 0.997, T5 0.970 -> 0.998, T6 0.995 -> 0.995, T7 0.971 -> 0.999.

**T2 floors 9-11 furniture (7465e96).** The flat 1 fridge beside the pantry cut off the kitchen (4.1 m2) and the 0.61 m counter
return stood in the bath door (1.8 m2). The fridge moved 0.53 m along its wall in line with the counter; the return moved to the far
end of the run. These are FIXES keyed by type, flat and position in build_furniture.py, applied to the shipped file. A full furniture rerun on the
current walls moves about 10 more pieces, so it was not shipped. f10 0.969 -> 0.980.

**Perf (current build, floor 7 lift lobby, wait for lod0 then the strip):**
T1 273 calls / 2.83M tris; T2 226 / 2.62M; T3 160 / 1.63M; T4 238 / 2.53M; T5 120 / 1.48M; T6 178 / 1.77M; T7 216 / 2.49M.
Files: impl/p3/pf6_T*.json.
