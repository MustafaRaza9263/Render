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
