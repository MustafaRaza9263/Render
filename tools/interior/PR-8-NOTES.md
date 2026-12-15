# PR-8 — walk speed (phase 1)

Branch `walk-complete`, from `2c01be1` (main). One commit per step:

| Step | Commit | What |
|---|---|---|
| 1 | 21f2dd2 | From the pr8-wip stash, only `src/net.js` + `vite.config.js`: `podium.bin` ships gzip-only |
| 2 | 6b466a5 | Walk AO at half resolution (8 samples, 4 denoise; full on High), off on Low; pixel-ratio cap 1.0 Low / 1.25 Medium / 1.5 High |
| 3 | c29e943 | LOD: walking, only the walker's tower is at full detail (others lod1); aerial LOD1 distance 270 → 160 m |
| 4 | 1b0baa4 | One interior resident: the tower you are in or nearest (40 m, 3 m hysteresis; both ends on a bridge); others disposed, incl. furniture (leak fixed) |
| 5 | 51bc3b5 | Shadows: 70 m box centred on the walker (200 m orbit), re-rendered only when the sun or a 12 m cell changes; small meshes (< 1.2 m) and flat decals don't cast |
| 6 | 4afcdfe | Shaders: `compileAsync` of the walk lights' programs behind a "Preparing the walk…" veil; each interior is hidden while it builds and compiles; `checkShaderErrors` off in production |
| 7 | ca19f90 | Settings → Graphics: Auto / Low / Medium / High (walk settings panel). Auto times ~2 s of frames after load, stores the tier (`seven.quality.v1`); a manual pick reloads |
| 8 | (this) | Remeasure + these notes |

## Before / after

Headless Chrome, SwiftShader (software GL), 1280×720, DPR 1, Medium tier, day. Same script and spots as the Dec 15 audit
(`h/audit_perf3.mjs` → `h/audit_perf8.mjs`). "Frame ms" is a full GPU-finished frame; on SwiftShader it scales with the
triangle and fragment load, so read the **ratio**, not the absolute value.

| Spot | Draw calls | Triangles | Shadow frame (calls / tris) | Programs | Texture MB | Frame ms (ratio) |
|---|---|---|---|---|---|---|
| Aerial | 307 → 307 | 2.51M → 2.51M | 347 / 3.60M → 322 / 3.14M | 54 → 54 | 12 → 12 | 3200 → 1519 (0.47) |
| Street, T3 | 227 → 201 | 2.76M → 1.25M | 267 / 5.28M → 216 / 1.88M | 134 → 142 | 86 → 46 | 2365 → 1769 (0.75) |
| T3 floor 7 | 263 → 199 | 3.19M → 1.84M | 303 / 5.72M → 213 / 2.46M | 146 → 144 | 174 → 94 | 6832 → 3525 (0.52) |
| Parking P1 | 314 → 263 | 4.62M → 2.35M | 354 / 7.14M → 277 / 2.98M | 146 → 140 | 98 → 16 | 6182 → 2530 (0.41) |
| T1 floor 20 (Connect) | 426 → 350 | 6.14M → 2.82M | 466 / 8.66M → 364 / 3.44M | 152 → 145 | 118 → 102 | 10266 → 4728 (0.46) |
| T2 floor 10 | 422 → 357 | 6.27M → 3.09M | 462 / 8.79M → 370 / 3.67M | 152 → 155 | 166 → 70 | 11332 → 5299 (0.47) |

| Load / walk entry | Before | After |
|---|---|---|
| City ready (data-ready) | 10.0–13.3 s | 7.4 s |
| Walk button → walking | 9.6–16.4 s | 5.1 s |
| Worst long task, walk entry | 8.2 s | 4.5 s |
| Long tasks > 1 s, walk entry | 4 | 5 (1.1, 2.2, 4.5, 1.6, 2.3 s) |
| Walk-entry CPU profile (busy) | ~39 s, 33 s of it sync shader checks | ~10 s, 6.3 s `getProgramParameter` |
| Geometries after a 16-stop, 10-floor walk | grew per tower | flat (T3 326–330; T2 395 on both visits) |

SwiftShader has no `KHR_parallel_shader_compile`, so `compileAsync` can't take the compile off the main thread here:
the remaining 1–4.5 s tasks headless are the link itself. On a GPU browser (Chrome/Edge/Firefox/Safari all expose it) the
same compile runs behind the veil, so the walk entry hitch should drop much further than this table shows.

## Leftovers (not done in phase 1)

- **Program count is unchanged (~145 in walk).** No variant cut was safe without touching the look: most come from the
  interior / podium material set × fog × shadow × the 6-lamp pool. Next: share interior materials across towers, a
  fixed light count for every material, and `onBeforeCompile` keys audited for duplicates.
- **Shader link still blocks on browsers without the parallel-compile extension** (the 1–4.5 s tasks above). A
  per-material warm-up spread over frames would split them.
- **Interior build chunks** are up to 97–144 ms (T2, T5 furniture/plan steps): over a frame. Split the two biggest steps.
- **Auto tier** sets the pixel ratio at once, but shadow-map size, AO and bloom follow on the next load (the post chain
  is built per tier). The label shows the tier this load runs at.
- T3 floor 7 still draws 1.84M triangles: about 1.4M are T3's own lod0 shell. A lighter shell from inside (or
  per-floor culling of the shell) is phase 2 territory.
- Texture MB at T1 floor 20 is still 102 MB: both bridge-end towers stay resident on a bridge by design.
