# The Seven

Vite + Three.js view of the Seven Towers compound.

```
npm install
npm run dev
```

The default scene loads the architect exterior and the road network in `src/data/road_network.json` (render backdrop for the nala and Lyari Expressway; `?backdrop=map` uses the map-true left side). `?procedural=1` builds the original procedural scene.

Day lighting is a Karachi afternoon sun plus a CC0 clear-sky HDRI (see CREDITS.md). The first view — far site, sky and planting, then the mid-detail towers, podium and bridges — is shown before the full tower meshes download; those load as the camera gets within about 350 m, or when a close view is selected. `?q=low` drops AO and SMAA (FXAA instead), uses a 1024 shadow map and caps the pixel ratio around 1.25. Phones and other low-power devices use that tier unless `?q=high` is set. `?traffic=0` stops the cars. Camera presets: Aerial (default), Bird's eye (`?view=cam02`), Rear, Top, plus street / courtyard / skybridge. `npm run build && npm run preview`, then `node shoot.mjs`, writes screenshots. The build also writes `.gz` siblings for the models and the sky; the viewer decompresses them in the browser. Deploy is still `npx wrangler deploy --assets=./dist --name=render`. `public/_headers` sets a long cache on hashed files and `no-cache` on `index.html`.

## Walk mode

Press **Walk** to fly down to the street and walk the compound in first person.

- **Desktop:** click to capture the mouse, W A S D / arrows to walk, Shift to sprint, Space to jump, hold C to crouch, E to open or close the door in front, call a lift at its call panel or choose a floor inside the car (a prompt shows under the crosshair; in a car the number keys 0–9 and G pick a floor too), Esc to pause (the pause card lists the controls and has Resume / Exit walk). Look sensitivity, walking speed, head bob and footsteps are in the settings popup.
- **Touch:** left thumb joystick, drag anywhere else to look, Run / Jump / Crouch buttons on the right; a door button appears when a door or a lift call panel is in front, and inside a lift it opens the floor panel. The podium street glass doors open by themselves.
- **Where to go:** the *Ambiance Events* glass doors on the south street lead into the podium ground hall; from there every tower has a short entrance passage into its ground lobby, the dog-leg stairs climb every floor to the roof, four lifts per tower (three passenger, one service) serve the ground lobby and floors 6–35, and floor 20 (Connect) opens onto the sky bridges to the neighbouring towers. The car ramps climb from the hall to parking decks P1–P5 and the roof garden courts.
- **Test entry:** `?walkat=T3:14` (or `T3:G`, `T3:20`, `T3:R`) starts inside a tower; add `&noclip` to walk through walls.

Data: `public/models/seven/interior/Tn.json` + `bridges.json` (tower interiors, see `tools/interior/FORMAT.md`, built by `tools/interior/build_interior.py`) and `podium.bin` (podium walk layers, see `tools/podium/FORMAT.md`, built by `node tools/podium/build_podium.mjs`; run that first). Code: `src/walk/` (camera, input, ground + podium collision, minimap, footsteps) and `src/interior/` (tower interior geometry, stairs, collision, loading).
