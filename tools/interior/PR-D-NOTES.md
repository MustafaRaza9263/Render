# PR-D — realistic materials and day/night lighting (walk mode)

Branch `walk-complete`, on top of PR-6 (aff2be2). Commits: PR-D 1/n (WIP, pushed in three parts), 2/n, 3/n, 4/n, 5/n (these notes). Final shots are on
the box only (not in the repo).

## Design

### Materials (procedural, cached at startup, world/tower-space projection — no UV stretching)
- `src/interior/surface.js` (new): small tiling DataTextures generated once on first use and shared by every material:
  paint/gypsum peel normal + roughness, brushed-metal normal + roughness, polished roughness, concrete albedo + normal,
  speckled porcelain, limestone, terrazzo, walnut veneer albedo + normal (about 6 MB with mipmaps). `detail()` projects
  them from the object/tower-local position along the dominant normal axis (leaf-local for door and lift leaves, so the
  grain swings with the leaf). Also the indoor environment probe (`setInteriorEnv`, a PMREM of `RoomEnvironment`) and the
  night state of the fixtures (`setNight` / `onNight`).
- `src/interior/mats.js`: off-white matt paint walls (#e6e4df, no pink), gypsum ceilings, porcelain corridor tiles and
  terrazzo/limestone lobby floors with grout (tile shader in tower-local XZ), stone lift-wall cladding, walnut frames,
  brushed steel, concrete stair soffits; all on the indoor probe.
- `src/interior/doors.js`, `lifts.js`: walnut veneer leaves, satin paint, painted steel, physical glass
  (MeshPhysicalMaterial, ior 1.5), brushed stainless lift doors/cars, terrazzo car floor.
- `src/materials.js` (exterior GLB materials):
  - `worldTile` projects vertical faces along the face (no stretch on walls at an angle to the world axes).
  - `parkingConcrete`: inside the parking box, sealed concrete floor with painted bays, row ends and a dashed yellow aisle
    line; formwork panels on soffits; board marks and tie holes on vertical concrete.
  - `glbInterior` (2/n): GLB faces the walker meets indoors take interior finishes only while walking there (uniforms
    `GLBIN` set by `main.js walkLook`; zero in the aerial views so the exterior look is unchanged): board-formed concrete
    on `facade_white` faces inside the parking decks; within 16 m of a walker on a tower ground floor, `facade_white`
    walls become honed limestone panels and the `concrete` floor polished porcelain tiles with grout.
  - `litWindows`: at night a random ~45% of tower windows glow warm (a few cool), with a ceiling-lit gradient per storey;
    podium shopfront glass glows dimmer per bay with a ceiling gradient (3/n), no glow on the walker's own tower glazing
    seen from inside (`WIN.uNear`).
  - `uplightWash`: a soft warm uplight on the tower faces just above the podium roof at night.
  - `gold_logo` emissive 0.7 at night: backlit tower names / logo.

### Lighting
- Tone mapping: AgX (postprocessing ToneMappingEffect), unchanged.
- Indoor grade (`main.js IN_LOOK`): neutral gain indoors (the warm exterior grade tinted the plaster pink-beige; this
  was the floor-20 pink cast), exposure 0.92/0.9/0.84 day/dusk/night, slight contrast.
- Neutral hemisphere ground colour while walking; indoor walkers get the neutral room probe as `scene.environment`
  instead of the blue sky.
- AO (`setWalkAO`): walking uses a tight full-resolution N8AO pass (radius 0.9 m, falloff 0.3) instead of the 4 m
  half-res one; the aerial views keep the wide one.
- Fog: outdoor walk fog 0.0005 (was 0.001, hazed the open Connect floor), indoors 0.25x of that.
- Real lights: a constant pool of 6 lights (was 4) near the walker, so no shader rebuilds: hall downlights inside a
  tower (warmer and 1.5x at night); outside, the nearest parking ceiling battens (neutral-cool, always on, 9/13 cd
  day/night, 10 m) and at night the street lamp posts and podium bollards. 4/n: the pool is downward SpotLights
  (69 deg half angle, penumbra 0.6) so a fitting just under the ceiling does not blow a hot spot onto the ceiling.
- Parking ambient 0.6 -> 0.32 (x0.55 at night) and cool-neutral, so the battens make pools of light instead of a flat,
  hazy deck.
- Night fixtures: emissive light fittings (hall downlights, coves, parking panels, lamp heads) brighter and warmer at
  night and picked up by bloom.
- `src/walk/lights.js` (new): lamp posts along the compound walkways at street level (16 m spacing) and bollards along
  the open podium roof edges (9 m), two instanced meshes each; heads glow at night; their positions feed the pool.

## Verification (headless Chromium, SwiftShader)
- `npm run build` passes at every step.
- Shots: `/workspace/walkshell/impl/shots/prD/before` (aff2be2), `v1`..`v4` (iterations), `final` (this PR), each day and
  night: T3 floor 7 corridor (`corr`), T3 room (`room`), T1 stair (`stair`), T2 ground lobby (`lobby`), parking P1
  (`park`), T1 floor 20 Connect (`conn`), street (`street`), plus the exterior aerial (`night_aerial`, `aerial_day`,
  `night_courtyard`). Scripts: `h/prD.mjs`, `h/shootD.mjs`, `h/perfD.mjs`, `h/prDprobe3.mjs` (material pick under the
  crosshair).
- No shader errors in the final run (the 2/n `h21` double definition was fixed with an include guard).

## Performance
Headless Chromium + SwiftShader (CPU rasteriser, 1280x720), `h/perfD.mjs`, same spots on both builds: `before` =
aff2be2 (PR-6), `final` = PR-D 4/n. Calls / triangles from `renderer.info` for one composer frame; texture MB = unique
textures on visible materials, RGBA8 + mips; ms = mean of 10 composer frames (CPU raster, so it overstates the cost of
the full-resolution walk AO; a real GPU frame is far cheaper; compare the ratio only).

| spot | calls before -> final | triangles before -> final | programs | textures (n / MB) | ms/frame (SwiftShader) |
|---|---|---|---|---|---|
| T3 f7 corridor, day | 233 -> 236 | 3.084 M -> 3.086 M | 76 -> 94 | 23 / 60.9 -> 36 / 69.9 | 2659 -> 3257 (+22%) |
| T3 f7 corridor, night | 231 -> 234 | 3.082 M -> 3.084 M | 78 -> 96 | 21 / 76.6 -> 34 / 85.6 | 2724 -> 3213 (+18%) |
| parking P1, day | 313 -> 316 | 4.634 M -> 4.636 M | 76 -> 94 | 21 / 76.6 -> 34 / 85.6 | 2046 -> 2324 (+14%) |
| parking P1, night | 313 -> 316 | 4.634 M -> 4.636 M | 78 -> 96 | 21 / 76.6 -> 34 / 85.6 | 2012 -> 2307 (+15%) |

So: +3 draw calls (lamp posts / bollards, two instanced meshes each, only some visible), +2k triangles, +13 textures /
+9 MB (the shared procedural detail maps), +18 shader programs (compiled once; the light pool has a constant count, so
no rebuilds when the day/night toggle or the walker moves). The aerial views are unchanged in calls / triangles
(346 calls, 3.60 M triangles in `shootD` aerial day and night).

## Leftovers
- Floor 20 Connect at night: the far end of the open floor reads dark: it is lit only by the 6-light pool near the walker
  and the low night ambient. It needs an emissive or ambient fill for big open floors, or a bigger pool there
  (`final/conn_night.png`).
- The brushed-steel grain on the lift landing walls and leaves (T1 floor 20) is strong at close range; lower the
  `brushN` normalScale or use a finer period.
- The T2 ground lobby entrance has two overlapping OASIS tower-name signs (a PR-6 sign record duplicate), visible in
  `final/lobby_*.png`.
- The lobby limestone and porcelain finishes (`glbInterior`) apply only within 16 m of a walker on a tower ground floor;
  the walls still come from the GLB, so there is no skirting or reveal geometry there.
- Parking: no painted columns or wall dado (deck floor heights are not known in the shader), and no wheel stops,
  signage or level numbers yet.
- Day lobby and parking walls near the sun-lit openings still clip towards white in SwiftShader; check exposure on a
  real GPU.
- The ms numbers are SwiftShader CPU timings; profile on a real GPU (the walk AO is now full-res at 10 or 16 samples:
  drop `halfRes` back on for the `low` tier if needed).
- Lamp posts and bollards are generic instanced fittings placed from the walk grid, not from CAD.
- Not started: PR-7 (CAD furniture trial).
