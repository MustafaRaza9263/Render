# PR-6: real hallways and physical signage

## Data (generator, `build_interior.py`)
- `plans.*.hall`: the common hall (corridors + lift lobbies) as cm rects. A geodesic Voronoi over the
  lobby flood: hall seeds (lift fronts, corridor side of every flat entrance, Lobby/Passage/Corridor/Stair
  labels) against flat seeds (flat side of every entrance, flat room labels); the flat side of every
  entrance is cut off, small door-band pockets are kept, pieces < 1 m² dropped.
- `plans.typ.flats`: `[doorIdx, no]`, flat numbers 1..n clockwise (seen from above) along the hall outline
  from the main lift bank. Plaques read `<Tower> FFNN` (Imperial 0704 = floor 7, flat 4).
- Entrance swing fix: where both sides of an entry door were in the lobby flood, the side nearer the
  lifts (walking distance) is the corridor (T3 typ doors 16/17 swung into the corridor).

## Runtime
- `src/interior/hall.js` (new): per plan, built once and instanced per level like the rest of the plan:
  - corridor floor (tiled porcelain 0.8 m) and lift lobby floor (lighter tone) with a darker border band;
    ground lobby: large stone tiles (1.2 m) with a border;
  - dropped gypsum ceiling over the hall (typ 2.546 m, Connect up to 3.3 m, ground up to 4.2 m) with a
    fascia where it meets the higher flat/shaft ceiling;
  - along every drawn wall face in the hall: skirting, wainscot (0.92 m, ground 1.1 m), dado rail and an
    emissive cove strip under the dropped ceiling; the lift landing wall is clad in stone panels;
  - architraves on the hall face of every door (walnut at flat entrances, steel at stairs, paint elsewhere);
  - downlights every ~2.4 m (emissive disc + rim) and sprinkler heads every ~3 m;
  - fire safety at every stair opening (drawn door or, where the DWG has none, the floor-landing mouth
    found on the stair shaft): green EXIT box over it (hanger rods where there is no lintel),
    extinguisher cabinet beside it where a wall stretch faces open floor, and a landing sign on the stair side;
  - sign records (below).
- `src/interior/signs.js` (new): sign faces per level. All signs of one level are packed into one canvas
  atlas (colour + roughness/metal + bump from the engraving height + emissive for EXIT) and drawn as one
  mesh; built only for the walker's level ±1, LRU of 5 levels per plan. Kinds: `plaque` (brushed steel,
  engraved `0704` + tower name), `floor` (lift lobby, facing the lift doors, with flat ranges and arrows
  from a hall BFS; on the lift wall beside the bank where nothing faces it), `stair` (landing: MAIN/FIRE
  STAIR, floor number, tower, exit level), `exit`, `fire`, `tower` (ground: over the street mouth of the
  entrance passage and on the lobby wall the passage looks at), `bridge` (Connect floor: hanging two-sided
  sign in every bridge doorway, "↑ Bridge to Oasis" inside, tower name + "Floor 20 · Connect" on the bridge side).
- `mats.js`: tile shader in tower-local coordinates (tiles were skewed in the rotated towers T3-T7), new
  materials hallFloor, lobbyFloor, hallCeil, trim, fixture, feature (stone panels), metal.
- `manager.js`: a fixed pool of 4 PointLights moved to the downlights nearest the walker on its level
  (constant light count, no shader rebuilds); all other fixtures are emissive only.
- No reception desk: the ground plans in the CAD have none (only a Guard Room).

## Checks
- Headless: shots/pr6 (T3 floor 7 plaques 0701..0708, T1 floor 14 floor sign, T3 fire stair landing sign
  and EXIT, T2 ground entrance and lobby name signs, T3 floor 20 bridge sign).
- T3 floor 20 "stuck spot" (16.48, -0.41): the NE corner of a real column (DWG col and GLB solid
  14.9..16.5 x -0.4..0.36); the walker leaves it to +u, -v and both diagonals; no layout change.

## Known limits
- Walls that exist only in the GLB (no DWG polygon) get no skirting/wainscot.
- T3/T4/T5/T7 main stair: the floor landing is open to the lobby on three sides (no wall), so it has an
  EXIT box but no landing sign.
- Arrows on the lift lobby signs come from the first 2 m of the hall path to each flat (heuristic).
