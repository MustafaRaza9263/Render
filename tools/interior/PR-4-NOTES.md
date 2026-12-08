# PR-4 notes: doors that open and close

Branch `walk-complete`. Data: `plans.*.leaves` in `public/models/seven/interior/Tn.json` (FORMAT.md), from `door_leaves` in
`tools/interior/build_interior.py`. Runtime: `src/interior/doors.js` (records, geometry, state, collision, focus),
`src/interior/tower.js` (one `PlanDoors` per plan), `src/interior/collide.js` (`standAt`), `src/interior/manager.js`
(`stepDoors`, `doorFocus`), `src/walk/podium-doors.js` + `src/data/podium_doors.js` (`leaf`), `src/walk/walk.js` (prompt,
E / door button, sounds via `src/walk/audio.js` `door()`).

## In

- **Every DWG door line becomes a door** in its PR-C frame: entrance doors (walnut, raised panels), room and bathroom doors
  (painted flush leaves), stair doors (steel, vision panel, kick plate), pairs of leaves for openings of 1.4 m or more,
  pocket sliders between rooms and balconies / terraces, all 40 mm thick with lever handles both faces (pulls on sliders).
  Lift door lines and the PR-3 glazed-passage doorways get no leaf. A door with no floor 0.15-0.6 m out on either side
  (a DWG slider in front of the GLB facade glazing) gets no leaf.
- **Hinge, swing and type are inferred**: the DWG plan sheets have no swing arcs (every door block is 2-3 parallel lines
  across the opening; the arcs on the `DOOR &WINDOW` layer belong to the elevations). Entrances = the door nearest each
  "ENT." text (6 / 6 / 8 / 8 / 8 / 4 / 7 per typical floor for T1-T7), swinging into the flat; stair doors swing into the
  stair (the exit direction from the floor); other doors swing into the smaller room; the hinge is the jamb whose swing
  stays clear of the walls and lets the leaf fold back against a wall; `open` is the largest clear swing (60-95 deg).
- **Interaction**: a prompt ("E Open flat door" / "Close stair door" ...) when a door is within 1.8 m, in view and with
  only floor in between; E toggles it (touch: tap the door button). 0.5 s eased swing or slide. Defaults on each level:
  entrance, stair, bathroom and balcony doors closed, room doors open.
- **Collision**: a leaf that is not fully open blocks the walker (tower `standAt`, podium `ground.standAt` via
  `setBlocker`); a fully open one does not. A swinging leaf never moves into the walker: it nudges them out of its swing
  (radially from the hinge, collision-checked) and waits where they cannot move; sliders just wait.
- **Podium**: the 'Ambiance Events' street doors are a pair of automatic glass sliders that part when the walker comes
  within 2.4 m (close beyond 3 m); the hall-to-ramp door is a steel service door (E). Louvre openings stay open.
- **Sound**: procedural latch click, air and shut thud (wood and steel), roller whoosh for sliders.
- **Cost**: one InstancedMesh per part per plan (up to 8), written only for the shown levels and only when a leaf moves
  or the level changes; only doors that are moving are stepped. Cut boxes unchanged (16).

## Verified headless (instrumented build, SwiftShader; shots and results on the build box in `/workspace/walkshell/impl/shots/pr4/`, not in the repo)

- T1 floor 14 entrance door, T1 floor 14 and T6 floor 10 (pair) stair doors: prompt, blocked while closed, E opens in
  0.5 s, the prompt flips to Close, walk through, close while standing in the doorway (leaf stops, walker stays valid),
  step away and it shuts.
- Slider (T1 floor 14): opens, walk through. Ramp door: opened while standing in its swing (walker nudged), walked onto
  the ramp. Street glass doors: closed and blocking from the street, open on approach, walk into the hall, close behind.
- Reachability with every door open equals the PR-3 reach without doors (T1 14, T3 14, T6 10, T2 20).
- Draw calls +25..40 per composed frame (+8..14 per scene pass), triangles +0.05..0.14 M.

## Left

- Hinge / swing / type are inferences (no arcs in the CAD); some 'slide' doors open onto a covered "Open" area, some
  T3 / T4 facade sliders sit just inside the GLB glazing, and a few internal doors may swing the less usual way.
- Doors are only on the typical, Connect and ground plans (the ground lobby has only lift door lines).
- No frame on the two podium doors (they sit in GLB openings); flat entrance doors are not locked / unlocked yet;
  no door closers or auto-close.
- Not checked on a real GPU, with real keyboard / touch input, or for the sound.
