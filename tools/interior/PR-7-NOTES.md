# PR-7 — furniture trial (Oasis T2, floors 9–11)

Scope: one tower, the typical plan, levels floor 10 ±1 (floors 9, 10, 11). Everything else (towers, floors, podium) is untouched.

## Where the placements come from (honest version)

**The CAD has no furniture blocks.** The DWG was checked with ezdxf: there are no INSERT/block references for beds, sofas, WCs etc.
Furniture in the drawing is only loose polylines on two layers. So:

* **From actual CAD geometry (38 line segments in T2 ≥ 0.5 m, from 27 `FURNITURE` + 2 `KITCHEN COUNTER` polylines):**
  * `FURNITURE` lines shorter than 1.6 m are wardrobe fronts (1.52 m long, W/R and Dress rooms) → **22 wardrobes**, 0.6 m deep on the wall side of the line.
  * `KITCHEN COUNTER` lines and longer `FURNITURE` lines are counter edges → **12 counters** (16 were generated; 4 were dropped because two drawn edges of the same counter overlapped).
  * Position, length and orientation of these 34 pieces are the drawing's. Depth (0.6 m) is assumed; where that ran into a wall it was thinned to 0.5–0.25 m.
* **From room-label rules (not from the CAD):** everything else — beds + nightstands, dressers, sofa + coffee table, dining sets, WC, vanity, shower, fridge. The plan's room labels (Bed Room, Lounge, Bath, Powder, Kitchen, W/R, Dress) place a piece with a
  back-to-wall search on a 0.1 m raster of the plan (walls, columns, windows, door swing keep-outs), near the label point. These are plausible layouts, **not** the architect's furniture layout.

`tools/interior/build_furniture.py` does all of it and writes `public/models/seven/interior/furniture_T2.json` (format: `FORMAT.md`, "furniture_T2.json"). Rebuild: `python3 tools/interior/build_furniture.py` (`PLOT=/tmp/x.png` draws a plan).

## Mapping table (source → Three.js model, `src/interior/furniture.js`)

| Piece | Source | Footprint (m) | Model (PR-D material) | Collider |
|---|---|---|---|---|
| wardrobe | CAD `FURNITURE` line < 1.6 m (W/R, Dress); rule if the room has no line | line length × 0.25–0.6 | tall box, oak fronts + door lines + handles (oak, dark) | yes |
| counter | CAD `KITCHEN COUNTER` / long `FURNITURE` line | length × 0.6 | base cabinets (cabinet), stone top (stone); sink + hob on each flat's two longest runs (steel, dark) | yes |
| bed | rule: Bed Room (1.8 master / 1.5 / 1.0) | 1.8×2.05 | walnut base, linen mattress, beige throw, 2 pillows, headboard (walnut, linen, beige) | yes |
| nightstand | rule, in the bed's side clearance | 0.45×0.42 | walnut box | no |
| dresser | rule: Bed Room | 1.0×0.45 | walnut chest with drawer lines | yes |
| sofa | rule: Lounge | 2.2×0.92 | 3-seat fabric sofa: base, back, arms, feet (fabric, dark) | yes |
| coffee | rule: with each sofa | 1.1×0.6 | oak top + legs | yes |
| armchair | rule: beside the coffee table (none fitted) | 0.85×0.85 | fabric chair | yes |
| dining | rule: Lounge | 1.6×0.9 (+6 chairs) / 1.2×0.8 (+4) | oak table, fabric chairs, dark legs | yes, with 0.35 m pad for chairs |
| fridge | rule: Kitchen | 0.7×0.7 | steel box | yes |
| wc | rule: Bath, Powder | 0.4×0.68 | ceramic bowl + cistern | no |
| vanity | rule: Bath, Powder | 0.8×0.5 / 0.55×0.5 | cabinet, stone top, ceramic basin, steel tap | no |
| shower | rule: Bath ≥ 2.6 m² | 0.9×0.9 | tray (ceramic) + glass screen + steel head | no |

Large pieces ("yes") are collision rects via `ti.furn.blocks(k,u,v,r)` in `collide.js standAt`, per level (so the shared typical plan still works for the other floors). Small pieces are not collidable (WC, vanity, nightstand, shower tray) so doorways and bathrooms stay passable.
Door swings: each door's swing arc (leaf side L+0.15 m, other side 0.6 m) is a keep-out in the generator, so nothing is placed in a door sweep. The corridor shot is through an open entrance door with nothing in the way.

## Counts (`furniture_T2.json`)

183 items per level, instanced on 3 levels (549 pieces): wardrobe 22, counter 12, bed 28, dresser 28, nightstand 10, wc 30, vanity 29, shower 7, sofa 4, coffee 4, fridge 6, dining 3, armchair 0. By flat (1–6): 46, 41, 5, 38, 43, 10.
Geometry: 29,944 triangles once, merged into **11 meshes (one per material)**, one translation-only instance per furnished level. 107 collider rects.
Unmapped (could not be placed by the rules): 16 showers (bathrooms < room for a 0.8 m tray after WC + vanity), 3 dining sets, 2 sofas, 2 vanities, 2 wardrobes, 1 WC — all listed in `unplaced` in the JSON.
Self-check (`verify` in the JSON): 0 piece overlaps; 1 wardrobe overlaps a wall by 7%.

## Perf (headless SwiftShader, living-room spot, day, furniture on vs hidden; `shots/pr7/res.json`)

| | draw calls | triangles | programs |
|---|---|---|---|
| furniture hidden | 230 | 2,729,223 | 101 |
| furniture shown (3 levels) | 244 | 2,822,943 | 101 |
| delta | +14 | +93,720 (+3.4 %) | 0 (no new shader programs, all PR-D materials) |

(Earlier flat-1 spot measured +14 calls and +91–95k triangles too; the full-resolution first version was +201k triangles, trimmed by dropping segments.) Floor 8 and other floors show no furniture and no colliders (checked).

## Shots

`shots/pr7/` (on the box, not in the repo): `living|bedroom|kitchen|bath|corridor` × `_day|_night`, flat 2 of T2 floor 10. Checked by eye: nothing floating (pieces sit on the slab), bed, sofa and counters against solid walls, the corridor view through an open entrance door is clear. The bathroom shot only frames the WC and vanity edge (weakest view; extra angles landed inside walls).

## Leftovers

* Layout is rule-based, not the architect's: no CAD furniture blocks exist. If the architect can supply a furniture layer or block library, replace the rule placement with it and keep `furniture.js` as the model library.
* Flat assignment is wrong for the middle flats 3 and 6 (doorless openings join them to the hall); they are sparsely furnished (5 and 10 items).
* No terrace furniture, no armchairs, no lights, rugs, curtains or kitchen wall units; showers often unplaced.
* One DWG wardrobe still touches a wall (7 %); a few pieces sit tight against columns.
* Only T2 floors 9–11; extending to other floors is a one-line change in `loadFurniture` (`levels`) plus a generator run per tower.
* The generated JSON is per typical plan, so floors 9–11 all have identical layouts.
* The sign dedupe from PR-D step 0 also removed lobby signs in T3, T4, T5 and T7.
