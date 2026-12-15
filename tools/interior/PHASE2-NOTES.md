# Phase 2: entrances, parking lines, lighting

Branch `walk-complete`, built on cb67b8a (PR-8). Status: steps 1 and 2 are done. **Step 3 (the CAD ground floors) has not
started**; see "Not done" below.

| Commit | What |
|---|---|
| 52519f4 | **Parking lines** only on enclosed parking deck floors. `setParkMask()` (materials.js) bakes a 0.5 m mask per deck from podium.bin when Walk loads it. P1–P5 sit at 8.0 + 4.9 k m. A cell is painted where a walkable layer is on the deck level (±0.2 m), the layer is covered, and it isn't planted. Nothing is painted before the mask exists (aerial views), or on open decks, the podium top, the ground hall or ramps. Soffit and board-form texture are unchanged. |
| 6c3629d | **Lighting.** (a) The indoor flag is the tower volume (`interior.in`) or a covered podium *deck volume*: `ground.surface().deck` means another podium walkable layer (a slab) is 2.2–12 m overhead in the same cell, so canopies and overhangs no longer count. (b) One ease: `LIGHT_EASE` = 1.0 s, a smoothstep of a linear ramp, drives indoorLook (exposure, grade, bloom, window-glow radius and env) and the ambient intensity. (c) No env swap: the sky probe stays and `scene.environmentIntensity` eases to 0.7× indoors. The interior materials keep their own room probe. (d) GLB facades are no longer re-skinned near the walker (GLBIN uPark and uLobby = 0). (e) No emissive at dusk or night on facade_white, slab, slabWhite, fin or steel. The uplight wash is night-only, weaker and cooler. |
| b853705 | Dusk sun #ffb27a/2.0 → #ffd8b4/1.4, hemisphere 0.1 → 0.2, dusk grade less warm. |

## Shots (headless, `impl/shots/phase2/`)
- `entry_T1..T7_{day,dusk}.png`: from the compound at each tower's current G entrance (T6's spot faces a wall; the camera spot needs fixing).
- `T2_entry_close_{day,dusk,night}.png` and `T2_lobby_inside_{day,dusk,night}.png`: the same entrance from outside and from inside.
- `P1_T4_core_day.png`: bays and aisle line on P1. `podium_top_day.png`: no lines on the podium top.
- `s1/`: line checks (T4 P1 painted; P5 open deck, ground hall and podium top clean). `contact.jpg`: all of them on one sheet.

## Verification
- Wall colours at the T2 entrance from outside and inside at day, dusk and night: no env swap or facade re-skin is left, so the GLB walls keep one colour across the threshold. The change is eased over 1 s. Remaining differences are real light: sun-facing walls at dusk, and warm interior lamps at night.
- Builds pass. No page errors in any shot run.

## Not done (left for the next run)
- **Step 3: the CAD ground floors** have not started. It is a rework of build_interior.py, not a patch. Today the gnd, pod and bas plans exist only inside the padded lobby rect (lifts + main stair + 1.5 m), and G is reached by the generated 3 m entrance passage (`entrance()` / `entrance_legs()`, cut box `entry`). The work:
  1. Re-extract T4's ground sheet. `/workspace/cad/data/towers/U-T4_ground.json` has 1 wall, 0 columns, 0 doors. Today it is the mirrored T3 core. T6 and T7 ground sheets have 0 columns.
  2. Extract the whole ground footprint: columns, closed WALL rings, doors, windows and labels. Classify rooms from labels (guard, utility, community hall, bank, shops, clinic, canteen) as closed rooms with doors. Add glass screens where the CAD has window segments on the lobby line.
  3. Drop `entrance*()` and the padded lobby rect for G. Open the column field to the podium ground hall and street: collision hand-over between interior and podium at the footprint edge, and a GLB cut box over the whole ground storey.
  4. pod/bas: CAD core walls only (no padding box), with the parking deck running up to them. Deck exits become the gaps in the core walls.
  5. Re-run the PR-3/PR-E reachability checks (≥95%) and the stair/lift connectivity.
- Step 4's shots therefore show the *current* entrances (passage + lobby box) with the new lighting.
- Dusk inside the covered ground hall reads brown on shadowed column faces (dusk env + hemisphere). Next tuning: a neutral hemisphere colour at dusk.
- Day: a shadowed GLB wall outside still takes the blue sky probe, while the interior walls use the neutral room probe. This is a real difference, but noticeable at the passage mouth.

## Step 3 run 2 (Dec 15, 13:41–14:20 PKT)

| Commit | What |
|---|---|
| 812a591 | (a) Dusk: neutral sky fill (hemisphere #dfe2e8 at 0.3), dimmer pink sky probe (env 0.32), sun #ffe2c8 at 1.35. |
| cc38f9a (+2 parts) | (b) `extract_ground.py`: the CAD extractor matched column layers case-sensitively ('COLUM'), so 'S-Column', 'S-Column Planted' and 'S-Wall' were dropped. Re-extracted ground columns: T3 24 → 32, T4 0 → 36, T6 0 → 21, T7 0 → 31 (T1, T2 and T5 unchanged). T4's ground sheet has only structure (S-Column, S-Wall, STAIR, one WALL), so it has **no CAD rooms or walls**. Outputs: `cad_ground/U-Tn_ground.json`. |
| (this) | (c, part 1) `ground_plan.py`: the full CAD ground floor per tower → `ground_plans/Tn_ground_full.json`: columns, closed rings, wall lines, doors, glass, named rooms. A review PNG is written beside it on the box (not pushed). No runtime use yet. |

What the CAD ground floors actually hold (within the slab outline + 1.5 m):
- T1: Community Hall, Bridal Room, Pantry, 3 baths, foyers; 47 columns, 7 rings, 52 lines, 17 doors, 15 glass.
- T2: Super Market (~430 m², the whole -v half), 2 Bank Spaces (+v), R.Room, passages; 50 columns, 4 rings, 50 lines, 12 doors, 19 glass.
- T3: Emergency Clinic, 3 OPD, Canteen, Ladies Parlour, stair foyers; 29 columns, 6 rings, 15 lines.
- T4: structure only (32 columns): no rooms in the DWG.
- T5: K-Electric sub-station and meter rooms, 2 Chokidar (guard) rooms, CCTV room, prayer and ablution areas, baths, lift lobby; 150 wall lines.
- T6: 2 Guard Rooms, baths, handicap ramp, lift lobby; 21 columns.
- T7: LNG gas plant, RO plants, 2 Chokidar rooms, Management Room, lift lobby; 31 columns.

### Why c (runtime), d and e are not done yet
1. **Walls are mostly single lines** (T2 has 50 lines vs 4 closed rings; T5 150 vs 6). Drawing them "as solid closed rings" first needs the double-line pairing / union that is phase 3 item 1 (AUDIT_WALLS.md §"cardboard walls"). Extruding the lines as 0.12 m strips gives the same paper walls the owner rejected.
2. **The ground floor sits 0.6 m below the podium hall** (lobby 0.612 m, hall and street ~1.22 m at T2). Today one passage carries the 4 steps. An open column field needs a perimeter handover with steps or ramps along every open side (where the CAD shows them; T6 has a handicap ramp), plus collision and handover code in `collide.js` / `manager.js`. At the moment only the lobby rect is "in".
3. **The runtime is built around the lobby rect**: `raster.js rasterPlan` (region = lobby + xr), `build.js lobbyWalls` (walls round the region), `hall.js` (ground hall finish), `walk.js` spawn, the GLB cut box `lobby`. A full ground needs a region = footprint, a GLB cut over the whole ground storey, and new ceilings and lights for the shops and halls.
4. Every tower's reachability and the PR-3/PR-E stair and lift checks must be rerun after each of those.

Estimate: 2–3 days for c–e done properly, sharing the wall work with phase 3. Recommended order: phase 3 wall solids first (they are needed here anyway), then the ground region and perimeter handover for T2, then roll out.
