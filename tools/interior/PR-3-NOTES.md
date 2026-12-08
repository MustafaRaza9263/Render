# PR-3 notes: floor connectivity, bridges, balconies

Branch `walk-complete`. Generator: `python3 tools/interior/build_interior.py` (deterministic; data in `public/models/seven/interior/`).

## In

- **Stair foyers re-opened** (T5 / T6 / T7 main, T4 emg were unreachable): the GLB slab outline has stair-well notches that cut
  the foyers out. `open` now holds the stair cores padded `CORE_ACROSS` 1.5 m across the flights plus `stair_notches`.
  All 14 stairs are reachable from the lift lobby on typical and Connect floors in all 7 towers.
- **T3 emg** flipped to the DWG +u landing end (`STAIR_FLIP`, `STAIR_UP`), foyer opened, GLB core wall cut (`foyer1`).
- **Doorways open**: `open_doorways` cuts every DWG door line through walls / lines / windows (door leaves: PR-4).
- **Connect (floor 20)**: T3 / T4 -u wing reached through the glazed passage (`EXTRA_DOORS` + `wingN` / `wingS` cuts); T2 NE wing,
  where the T2-T1 bridge lands, reached past the cargo lift (`wing20`); T1 facade wedge (a lone GLB facade panel triangle,
  plane v 1.37 m, u 2.67..8.07 m) clipped (`wedge20`); flat GLB planting patches at 74.1 m lifted 3.5 cm (`real.js`) so they no
  longer z-fight the deck and walk floor.
- **Bridges**: square deck ends get a conn-only open rect and a `deckN` cut box, so the GLB facade no longer blocks the T5-T6 and
  T6-T7 deck ends. All 7 bridges walk end to end both ways headless (T5-T6 / T6-T7 land facing a core wall; walk on by the side lanes).

## Left

- Floor-20 5-riser flights: shown in the CAD (e.g. T2 NE wing, T4) but the GLB has no raised deck for them (no up-facing surface
  > 2 m² between 74.15 and 76 m), so they were not built.
- Basements B2 / B1 and tower cores on floors 1-5: not in PR-1 (PR-1 was the podium). CAD has `U-Tn_basement2` (-22') and
  `floor05` (+62') core plans (walk y = ft x 0.3048 - 0.302: B2 -7.008, B1 -3.350, floor 5 18.596). Needs new plan kinds and
  levels and generalising the `levels[0]` / `'gnd'` / `k === 0` assumptions (collide.js, build.js, manager.js, stairs.js podium
  shaft walls, raster plansStairs, tower.js PLANS, floor label), plus lobby closing walls and cut boxes against the GLB podium
  decks (8-27.7 m, which differ from the DWG). Kept for a later PR.
- T5 / T7 typical floors reach ~95 % raw (97 % excluding pockets < 1 m²): the rest are small pockets behind GLB columns / rails.
- GLB slab edges show at the cut-box holes; planting patches are lifted, not removed.
