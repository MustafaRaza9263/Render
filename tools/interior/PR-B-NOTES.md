# PR-B (realistic stair rebuild): what is in and what is left

In:
- Geometry (`src/interior/stairs.js`): each flight is one folded-plate prism (saw-tooth top, 25 mm nosings, 150 mm waist
  soffit that meets the landing soffit), 40 mm stringers on both sides of every flight, full-width 200 mm landing slabs
  (mid landing and floor landing) that butt the flights back-to-back, so no two faces share a plane. Stairs sit +2 cm like
  the floor finishes. Balustrade on the well side: one continuous 44 mm round rail per flight pair at 0.9 m over the nosing
  line that turns across the well at each landing (ball joints at the bends), newels at the turns and at the bottom stop,
  two balusters per tread on the stringer; 40 mm wall rail on brackets with 0.3 m level runs on the other side; a guard
  rail with balusters round the void at the top stop. Shaft walls (podium and roof head room) meet without overlaps.
- Materials (`mats.js`): the tile grid is drawn only on faces pointing up (normal.y > 0.9); soffits and landing undersides
  are plain plaster; rails/balusters are brushed steel instead of near-black.
- Data (`build_interior.py`): stair up-ends checked against the DWG "Up"/"Dn" texts on every plan sheet (all 14 stairs):
  T1 main, T4 emg, T6 emg now climb in the upper lane; T6 main floor landing flipped to the +u end (T5/T7 main were
  already flipped). Stair cut boxes are the whole shaft rect (kept 5 cm inside the slab outline), which removes the GLB
  slab edges that showed as slats in the well (the old 0.3 m inset left 0.15-0.2 m strips on T1 main, T3/T4 emg, T5/T6/T7
  main, T6 emg). Cut-box budget: 4 per tower + 2 bridge doorways + podium doors, well under CUT.MAX 16; no change needed.
- Movement (`manager.js`, `walk.js`): the eye follows `stairRamp` (the pitch line through the tread centres, half a tread
  into each landing) instead of the risers, at 14/s, so climbing is one smooth glide; stair speed 0.45 x walk
  (0.72 m/s, about 2.6 treads a second); head bob and footsteps paced one per tread.

Left:
- T3 emg: the DWG puts its floor landing at the +u end (foyer through the door at u 0.2, v -6.2..-7.1), but GLB core walls
  (glb solids at v -6.7..-7.0) close that foyer on the typical floors, so the walk keeps the -u end. PR-3 should open the
  foyer (DWG walls decide there) and then flip it in STAIR_FLIP with up = 1.
- Not reachable from the corridor spawn on typical floors (floor 14, same before and after PR-B): T5, T6 and T7 main
  (they work from the ground lobby) and T4 emg. The other 10 stairs are. PR-3 (floor connectivity).
- Floor 20 extra 5-riser flights (going 0.357 m) to the raised deck and the roof tank-room stairs are not built.
- Stair doors (foyer and roof doors) come with the doors PR.
- T1 has no GLB core: the generated walls beside its stairs still show GLB facade_grey_panel stripes behind them (PR-C
  leftover, ~20 core-wall pairs per floor).
