# PR-C (interior vs GLB alignment): what is in and what is left

In: per-tower DWG fit (CAD_FIT in build_interior.py), GLB solid/rail probe (glb_solids.mjs/json), floor +2 cm / ceiling -3 cm
against the measured GLB slab, DWG pieces covered >=70% by GLB solids are not drawn, wall faces that run along a GLB solid are
inset 5 cm (build.js insetOnGlb), stair cut boxes inset 0.3 m from the slab outline (balcony slab and rail stay), door frames,
polygon offset on generated finishes.
Measured (6 mm coplanar pairs, 7 probe points x 3 heights x 24 dirs x 5 elevations): T3 f6 306 -> 29, T3 f14 -> 21, T1 f20 -> 4.

Left for later PRs:
- PR-B: GLB stair-well hole vs generated stairs (T3 f6 stairs_stair~facade_white coplanar before the cut inset), stair up-ends.
- PR-3: Connect floor (f20) has a sloped GLB facade_white wedge in T1 and GLB slivers in the cores; core-wall INT~facade_grey_panel
  pairs remain (~20 per floor, hidden by polygonOffset); Connect floor decks/bridges ends.
