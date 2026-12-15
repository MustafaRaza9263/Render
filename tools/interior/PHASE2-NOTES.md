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
