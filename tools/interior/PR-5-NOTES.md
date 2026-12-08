# PR-5 notes: working lifts

Branch `walk-complete`. Data: `lifts` and the `lifts` / `lifts2` cut boxes in `public/models/seven/interior/Tn.json`
(FORMAT.md), from `tools/interior/build_interior.py`. Runtime: `src/interior/liftspec.js` (lift-local frame and
dimensions, pure math), `src/interior/lifts.js` (`TowerLifts`: meshes, indicators, state machine), `src/interior/build.js`
(`liftShell`: shaft walls, front wall, steel architrave, sill, call plate, indicator housing), `src/interior/raster.js`
(shafts are WALL), `src/interior/collide.js` (car floor), `src/interior/manager.js` (`stepLifts`, `liftFocus`, riding
rules), `src/walk/walk.js` (prompt, floor panel, number keys, rumble), `src/walk/audio.js` (`ding`, `button`, `hum`),
`src/walk/input-desktop.js`, `src/walk/walk.css`.

## In

- **Four lifts per tower** (three passenger, one service, from the DWG lift blocks and their labels), each with a shaft,
  a landing on every served level and a car. Landing: stainless two-panel centre-opening sliding doors (4 mm meeting gap),
  steel architrave and linings, sill, a call plate whose button lights while a call is pending, and a
  floor indicator over the door (floor number + direction arrow; the podium floors 1–5 are counted while a car passes
  them). The DWG lobby wall sits 0.1–0.4 m in front of every lift box (checked on all 28), so the front wall is built
  0.42 m proud of the box and the doorway reads as a reveal instead of the old leafless gap with wall fins.
- **Car**: warm panels, a tinted mirror on the back wall, handrails on three walls, a light panel in the ceiling, a dark
  floor, centre-opening car doors behind the landing doors, an in-car indicator (same canvas texture as the landing ones)
  and an operating panel with the floor buttons.
- **Calls**: E (or the touch door button) at the call panel calls the car. The prompt shows where it is
  (`Call Lift 2 · at 20`, `Lift 2 coming · 20 ▼`). The car travels there (simulated, but real: it moves through the
  shaft), dings, and the doors open in 1 s, hold 4.5 s and reopen while anyone stands in the doorway.
- **Floor choice**: inside the car E (or tap) opens the floor panel (G, 6–35, 20 marked Connect, the current floor
  highlighted, "Open doors"); click / tap a floor, or type it with 0–9 / G / Enter (digits are collected for 0.9 s, so
  `1` `4` is 14). Esc closes the panel. The panel releases pointer lock while it is open and re-locks on close.
- **Ride**: doors close, 0.6 s brake release, then a raised-cosine acceleration / cruise / deceleration profile
  (6 m/s, mean 1.4 m/s² with a rider; 10 m/s, 2.2 m/s² empty), a small camera rumble scaled by speed, a hum scaled by
  speed, the indicators and the HUD label update (`Lift 2 · 14 ▲ · Imperial`), a ding on arrival, the doors open.
- **Physical ride, not a teleport**: the walker stands on the car floor (`pos.h = car.y` every frame) and the car really
  moves through the shaft. The tower's levels are instanced and share one set of plan meshes, so `showAround(h)`
  re-places the neighbouring levels as the car passes; nothing is downloaded or built mid-ride, so the arrival floor is
  already there (no pop-in) and the GLB cuts for the shafts span the whole height. A teleport would have needed a fade
  and would lose the passing floors through the door gap.
- **Collision**: the shaft rect is WALL in the raster; the only walkable part is the car floor while the car stands at
  that level with its doors at least 85 % open (`TowerLifts.floorAt`). Closed or moving doors block the doorway, so you
  can't walk into an empty shaft or fall in. While riding only positions inside the car are accepted, so you can't leave
  a moving car. Doors do not close on the walker (standing in the doorway band reopens them and extends the hold).
- **Cut boxes**: one per lift bank (`lifts`, `lifts2`) so the exterior GLB core walls never hide the cars and doors.
  Worst case is T3 with 11 tower cuts + 4 podium doors = 15 of `CUT.MAX` 16.
- **Generator fixes**: a lift whose DWG face disagreed with its bank (T6 car 1 faced its back wall) takes the bank face.
  The PR-4 lift door lines keep `null` leaves, and their PR-C frame / lintel is skipped (the lift shell draws its own).
- **Stops are data**: `lifts.stops` lists the served levels; the panel, keys, indicators and state machine all read it.

## Verified (headless Chromium, SwiftShader, instrumented build)

- T3 ground: walking into the closed doors is blocked; the call prompt reads `Call Lift 2 · at 20`; the car arrives
  after 13.5 s, doors open; walk in, `Choose floor`, panel with 31 buttons; click 14; departs after 2.1 s; mid-ride at
  6 m/s the label reads `Lift 2 · 5 ▲`; pushing toward the doors while moving keeps the walker in the car; arrives at 14
  with the walker exactly on the floor height (453 frames: no frame airborne, off the car or outside the tower); walk out
  onto floor 14, valid; the doors close behind after 4.2 s.
- 14 → 20 by typing `2` `0` (10.3 s), walk out on floor 20 Connect, cross the T3–T2 sky bridge into T2, call Lift 1 at
  20 (car from G, 13.5 s), ride down to G (19.6 s, 589 frames on the car floor), walk out into the T2 ground lobby.
- No console errors. `npm run build` passes on every pushed commit.

## Out / leftovers

- Basements, podium floors 1–5 and the roof are not served (`stops` from the plans). Adding them needs plans for those
  levels and landing geometry there.
- One call button set per car, no group dispatch: each landing calls its own car.
- No real GPU, real input device or audible sound check; the sounds are synthesised (WebAudio) and untested by ear.
- The mirror is an environment-map reflection, not a live reflection of the car.
- PR-3 floor 20 Connect pathing stall seen in headless driving at T3 local (16.48, −0.41) (unrelated to lifts; the test
  drives round it).
