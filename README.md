# The Seven

Vite + Three.js view of the Seven Towers compound.

```
npm install
npm run dev
```

The default scene loads the architect exterior and the road network in `src/data/road_network.json` (render backdrop for the nala and Lyari Expressway; `?backdrop=map` uses the map-true left side). `?procedural=1` builds the original procedural scene.

Day lighting is a Karachi afternoon sun plus a CC0 clear-sky HDRI (see CREDITS.md). The first view — far site, sky and planting, then the mid-detail towers, podium and bridges — is shown before the full tower meshes download; those load as the camera gets within about 350 m, or when a close view is selected. `?q=low` drops AO and SMAA (FXAA instead), uses a 1024 shadow map and caps the pixel ratio around 1.25. Phones and other low-power devices use that tier unless `?q=high` is set. `?traffic=0` stops the cars. Camera presets: Aerial (default), Bird's eye (`?view=cam02`), Rear, Top, plus street / courtyard / skybridge. `npm run build && npm run preview`, then `node shoot.mjs`, writes screenshots. The build also writes `.gz` siblings for the models and the sky; the viewer decompresses them in the browser. Deploy is still `npx wrangler deploy --assets=./dist --name=render`. `public/_headers` sets a long cache on hashed files and `no-cache` on `index.html`.
