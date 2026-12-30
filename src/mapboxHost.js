import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import * as THREE from 'three';
import site from './data/site.json';

export const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || '';

export const MAP_STYLES = {
  standard: 'mapbox://styles/mapbox/standard',
  satellite: 'mapbox://styles/mapbox/standard',
};

// Exact Plot LA-4 geo-registration from src/data/road_network.json (meta.registration):
// local_enu_origin_latlon: [24.9435, 67.0855], theta_deg: 214.407, tx: 55.27, ty: 15.94
// web_to_enu: E = cos(t)*x + sin(t)*z + tx ; N = sin(t)*x - cos(t)*z + ty
const REF_LAT = 24.9435;
const REF_LNG = 67.0855;
const THETA_DEG = 214.407;
const THETA = (THETA_DEG * Math.PI) / 180;
const TX = 55.27;
const TY = 15.94;
const COS_T = Math.cos(THETA);
const SIN_T = Math.sin(THETA);

const refMerc = mapboxgl.MercatorCoordinate.fromLngLat([REF_LNG, REF_LAT], 0);
const M_SCALE = refMerc.meterInMercatorCoordinateUnits();
const ORIGIN_MX = refMerc.x + TX * M_SCALE;
const ORIGIN_MY = refMerc.y - TY * M_SCALE; // Mercator +Y is South (-North)
const ORIGIN_MZ = refMerc.z;

const rotX = new THREE.Matrix4().makeRotationX(Math.PI / 2);
const rotY = new THREE.Matrix4().makeRotationY(THETA);

// Transforms Three.js web/site coordinates (X right, Y up, Z front) -> Mapbox Mercator coordinates
export const MODEL_MATRIX = new THREE.Matrix4()
  .makeTranslation(ORIGIN_MX, ORIGIN_MY, ORIGIN_MZ)
  .scale(new THREE.Vector3(M_SCALE, -M_SCALE, M_SCALE))
  .multiply(rotX)
  .multiply(rotY);

export const MODEL_MATRIX_INV = MODEL_MATRIX.clone().invert();

export function webToMercator(x, y, z) {
  return new mapboxgl.MercatorCoordinate(
    ORIGIN_MX + M_SCALE * (COS_T * x + SIN_T * z),
    ORIGIN_MY + M_SCALE * (-SIN_T * x + COS_T * z),
    ORIGIN_MZ + M_SCALE * y,
  );
}

export function webToLngLat(x, z) {
  const ll = webToMercator(x, 0, z).toLngLat();
  return [ll.lng, ll.lat];
}

export function mercatorToWeb(mx, my, mz, out = new THREE.Vector3()) {
  return out.set(mx, my, mz).applyMatrix4(MODEL_MATRIX_INV);
}

// Build exact Plot LA-4 polygon in [lng, lat] for Mapbox clip layer (suppresses OSM placeholder buildings inside Plot LA-4)
function buildPlotClipGeoJson() {
  const { c, r, from, to } = site.boundary.arc;
  const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]);
  const a1 = Math.atan2(to[1] - c[1], to[0] - c[0]);
  let sweep = a0 - a1;
  if (sweep < 0) sweep += Math.PI * 2;
  if (sweep > Math.PI) sweep -= Math.PI * 2;
  const arcPts = [];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const a = a0 - sweep * (i / N);
    arcPts.push([c[0] + Math.cos(a) * (r + 6), c[1] + Math.sin(a) * (r + 2)]);
  }
  const polyWeb = [
    site.boundary.apex,
    ...site.boundary.frontStraight,
    ...arcPts.slice(1),
    site.boundary.backRight,
    site.boundary.apex,
  ];
  const ring = polyWeb.map(([x, z]) => webToLngLat(x, z));
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [ring] },
    }],
  };
}

const SITE_CENTER = webToLngLat(16, -6);

export const MAP_VIEWS = {
  aerial:    { center: webToLngLat(16, -6),   zoom: 16.45, pitch: 60, bearing: 165 },
  cam02:     { center: webToLngLat(10, -4),   zoom: 16.55, pitch: 58, bearing: 118 },
  rear:      { center: webToLngLat(14, -10),  zoom: 16.45, pitch: 64, bearing: -35 },
  top:       { center: webToLngLat(16, -6),   zoom: 16.75, pitch: 0,  bearing: 145 },
  iso:       { center: webToLngLat(16, -8),   zoom: 16.1,  pitch: 52, bearing: 128 },
  street:    { center: webToLngLat(14, 24),   zoom: 17.55, pitch: 76, bearing: 148 },
  bridge:    { center: webToLngLat(-8, 16),   zoom: 17.95, pitch: 68, bearing: 132 },
  karachi:   { center: webToLngLat(16, -6),   zoom: 14.35, pitch: 54, bearing: 155 },
  courtyard: { center: webToLngLat(4, 6),     zoom: 18.45, pitch: 82, bearing: 158 },
  // Front View: low-angle hero front elevation facing the “7 THE SEVEN TOWERS” podium emblem at the
  // Shahrah-e-Pakistan × Rashid Minhas Road corner (camera stands on the interchange side, +Z front)
  front:     { center: webToLngLat(28, 78),   zoom: 18.90, pitch: 80, bearing: 146 },
};

export function createMapboxHost({
  container,
  scene,
  sun,
  labelRenderer,
  initialStyle = 'standard',
  initialLight = 'day',
  initialView = 'aerial',
  preserveDrawingBuffer = false,
  pixelRatio = null,
  antialias = true,
  mobile = false,
  onRendererReady = () => {},
  onBeforeRender = () => {},
  onInteract = () => {},
  consumeShadowDirty = () => false,
  isActive = () => true,
}) {
  mapboxgl.accessToken = MAPBOX_TOKEN;

  const v0 = MAP_VIEWS[initialView] || MAP_VIEWS.aerial;
  let currentStyle = MAP_STYLES[initialStyle] ? initialStyle : 'standard';
  let currentLight = initialLight;

  // Mapbox GL v3 reads window.devicePixelRatio directly in _resizeCanvas; cap it on phones before Map init.
  const effectiveDpr = pixelRatio && pixelRatio > 0 ? Math.min(window.devicePixelRatio || 1, pixelRatio) : (window.devicePixelRatio || 1);
  if (mobile && pixelRatio && (window.devicePixelRatio || 1) > effectiveDpr) {
    try {
      Object.defineProperty(window, 'devicePixelRatio', { value: effectiveDpr, configurable: true });
    } catch { /* non-configurable in some browsers */ }
  }

  const map = new mapboxgl.Map({
    container,
    style: MAP_STYLES[currentStyle],
    center: v0.center,
    zoom: v0.zoom,
    pitch: v0.pitch,
    bearing: v0.bearing,
    maxPitch: 85,
    minZoom: 11,
    maxZoom: 20,
    antialias,
    pixelRatio: effectiveDpr,
    preserveDrawingBuffer,
    attributionControl: true,
    config: {
      basemap: {
        lightPreset: currentLight,
        showPlaceLabels: true,
        showRoadLabels: true,
        showPointOfInterestLabels: !mobile,
        showTransitLabels: !mobile,
        show3dObjects: !mobile,
      },
    },
  });

  // Compact navigation compass/zoom in bottom-right (away from our left control panel and right floor card)
  map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), 'bottom-right');

  // --- Full 3D Orbit + Pan Controls (matches Three.js OrbitControls feel) ---
  // In 'orbit' mode (default): Left-drag = 360° Rotate + Tilt Up/Down (0..85°), Right-drag / Shift+Left-drag / Middle-drag = Pan across Karachi.
  // In 'pan' mode: Mapbox native Left-drag = Pan, Right-drag = Rotate + Tilt.
  // Users can also toggle Orbit / Pan with one click on the bottom-right pill.
  let navMode = 'orbit';
  const canvasEl = map.getCanvas();

  function applyNavMode(mode) {
    navMode = mode === 'pan' ? 'pan' : 'orbit';
    if (navMode === 'orbit') {
      map.dragPan.disable();
      map.dragRotate.disable();
      canvasEl.style.cursor = 'grab';
    } else {
      map.dragPan.enable();
      map.dragRotate.enable();
      canvasEl.style.cursor = '';
    }
    if (modeToggleBtn) {
      modeToggleBtn.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('on', b.dataset.navmode === navMode);
      });
    }
  }

  // Compact Orbit / Pan toggle pill next to the bottom-right compass
  const modeToggleBtn = document.createElement('div');
  modeToggleBtn.className = 'mb-nav-mode';
  modeToggleBtn.innerHTML =
    '<button type="button" data-navmode="orbit" class="on" title="Left-drag orbits & tilts (Right-drag pans)">Orbit</button>' +
    '<button type="button" data-navmode="pan" title="Left-drag pans map (Right-drag rotates)">Pan</button>';
  modeToggleBtn.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-navmode]');
    if (!btn) return;
    applyNavMode(btn.dataset.navmode);
  });
  map.getContainer().appendChild(modeToggleBtn);

  // Prevent context menu on canvas so right-click drag pans smoothly in Orbit mode
  canvasEl.addEventListener('contextmenu', (e) => {
    if (navMode === 'orbit') e.preventDefault();
  });

  // Custom smooth pointer handler for Orbit mode (desktop mouse + 1-finger touch orbit)
  let dragKind = null; // 'orbit' | 'pan' | null
  let dragPointerId = null;
  let lastX = 0, lastY = 0;
  let moved = false;
  let velBearing = 0, velPitch = 0;
  let inertiaRaf = 0;
  const activeTouches = new Set();

  function stopInertia() {
    if (inertiaRaf) { cancelAnimationFrame(inertiaRaf); inertiaRaf = 0; }
    velBearing = 0;
    velPitch = 0;
  }

  function runInertia() {
    if (Math.abs(velBearing) < 0.02 && Math.abs(velPitch) < 0.02) {
      inertiaRaf = 0;
      return;
    }
    if (isActive() && !dragKind) {
      map.jumpTo({
        bearing: map.getBearing() + velBearing,
        pitch: Math.max(0, Math.min(85, map.getPitch() + velPitch)),
      });
      velBearing *= 0.88;
      velPitch *= 0.88;
      inertiaRaf = requestAnimationFrame(runInertia);
    } else {
      inertiaRaf = 0;
    }
  }

  canvasEl.addEventListener('pointerdown', (e) => {
    if (navMode !== 'orbit' || !isActive()) return;
    if (e.pointerType === 'touch') {
      activeTouches.add(e.pointerId);
      if (activeTouches.size > 1) {
        // Let Mapbox handle 2-finger pinch/zoom/pan natively
        dragKind = null;
        dragPointerId = null;
        return;
      }
    }
    stopInertia();
    const isPan = e.button === 2 || e.button === 1 || (e.button === 0 && (e.shiftKey || e.ctrlKey || e.metaKey));
    if (e.button !== 0 && !isPan) return;
    dragKind = isPan ? 'pan' : 'orbit';
    dragPointerId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    moved = false;
  });

  window.addEventListener('pointermove', (e) => {
    if (navMode !== 'orbit' || !dragKind || e.pointerId !== dragPointerId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (!moved && Math.hypot(dx, dy) < 3) return;
    if (!moved) {
      moved = true;
      canvasEl.style.cursor = 'grabbing';
      stopAuto();
    }
    lastX = e.clientX;
    lastY = e.clientY;

    if (dragKind === 'orbit') {
      // Match Three.js OrbitControls: dragging right moves the camera left around the target, so the front face
      // follows the cursor. Mapbox bearing is the compass direction facing 'up'; moving the camera left increases it.
      // Dragging down raises the camera (more top-down) = lower pitch; dragging up lowers it = higher pitch.
      const dBearing = dx * 0.32;
      const dPitch = -dy * 0.28;
      velBearing = dBearing * 0.65;
      velPitch = dPitch * 0.65;
      map.jumpTo({
        bearing: map.getBearing() + dBearing,
        pitch: Math.max(0, Math.min(85, map.getPitch() + dPitch)),
      });
    } else if (dragKind === 'pan') {
      map.panBy([-dx, -dy], { duration: 0, animate: false });
    }
  });

  function endDrag(e) {
    if (e.pointerType === 'touch') activeTouches.delete(e.pointerId);
    if (e.pointerId !== dragPointerId) return;
    const wasOrbit = dragKind === 'orbit' && moved;
    dragKind = null;
    dragPointerId = null;
    if (navMode === 'orbit') canvasEl.style.cursor = 'grab';
    if (wasOrbit && (Math.abs(velBearing) > 0.08 || Math.abs(velPitch) > 0.08)) {
      inertiaRaf = requestAnimationFrame(runInertia);
    }
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  applyNavMode('orbit');

  let mapRenderer = null;
  const mapCamera = new THREE.Camera();
  mapCamera.matrixAutoUpdate = false;

  const _m = new THREE.Matrix4();
  const _mvp = new THREE.Matrix4();
  const _mvpInv = new THREE.Matrix4();
  const _tPos = new THREE.Matrix4();
  const _tNeg = new THREE.Matrix4();
  const _camWeb = new THREE.Vector3(-150, 250, 310);
  let hasMvp = false;

  const plotClipGeoJson = buildPlotClipGeoJson();

  const customLayer = {
    id: 'seven-towers-3d',
    type: 'custom',
    renderingMode: '3d',

    onAdd(m, gl) {
      if (!mapRenderer) {
        mapRenderer = new THREE.WebGLRenderer({
          canvas: m.getCanvas(),
          context: gl,
          antialias,
        });
        mapRenderer.autoClear = false;
        mapRenderer.shadowMap.enabled = false;
        mapRenderer.toneMapping = THREE.AgXToneMapping;
        mapRenderer.toneMappingExposure = 1.05;
        mapRenderer.outputColorSpace = THREE.SRGBColorSpace;
        onRendererReady(mapRenderer);
      }
    },

    render(gl, matrix) {
      if (!mapRenderer || !isActive()) return;

      _m.fromArray(matrix);
      _mvp.multiplyMatrices(_m, MODEL_MATRIX);
      _mvpInv.copy(_mvp).invert();
      hasMvp = true;

      const freeCam = map.getFreeCameraOptions();
      if (freeCam && freeCam.position) {
        mercatorToWeb(freeCam.position.x, freeCam.position.y, freeCam.position.z, _camWeb);
      }

      _tPos.makeTranslation(_camWeb.x, _camWeb.y, _camWeb.z);
      _tNeg.makeTranslation(-_camWeb.x, -_camWeb.y, -_camWeb.z);

      mapCamera.position.copy(_camWeb);
      mapCamera.matrixWorld.copy(_tPos);
      mapCamera.matrixWorldInverse.copy(_tNeg);
      mapCamera.projectionMatrix.copy(_mvp).multiply(_tPos);
      mapCamera.projectionMatrixInverse.copy(mapCamera.projectionMatrix).invert();

      onBeforeRender(mapCamera);

      mapRenderer.resetState();
      mapRenderer.render(scene, mapCamera);
      mapRenderer.resetState();

      if (labelRenderer) labelRenderer.render(scene, mapCamera);
    },
  };

  let styleReadyOnce = false;
  let lightRetryTimer = 0;

  function applyBasemapLight(light) {
    currentLight = light;
    clearTimeout(lightRetryTimer);
    if (!styleReadyOnce) return;
    try {
      map.setConfigProperty('basemap', 'lightPreset', light);
      map.triggerRepaint();
    } catch {
      lightRetryTimer = setTimeout(() => {
        try {
          map.setConfigProperty('basemap', 'lightPreset', currentLight);
          map.triggerRepaint();
        } catch { /* style still busy */ }
      }, 120);
    }
  }

  function setTourClutter(hidden) {
    if (!styleReadyOnce) return;
    try {
      map.setConfigProperty('basemap', 'showPointOfInterestLabels', !hidden);
      map.setConfigProperty('basemap', 'showTransitLabels', !hidden);
      // Immediately re-assert lightPreset so Mapbox v3 never drops it during config rebuild
      map.setConfigProperty('basemap', 'lightPreset', currentLight);
      map.triggerRepaint();
    } catch { /* ok */ }
  }

  function installLayers() {
    applyBasemapLight(currentLight);
    try {
      if (!map.getSource('plot-la4-clip')) {
        map.addSource('plot-la4-clip', { type: 'geojson', data: plotClipGeoJson });
      }
      if (!map.getLayer('plot-la4-clip-layer')) {
        map.addLayer({
          id: 'plot-la4-clip-layer',
          type: 'clip',
          source: 'plot-la4-clip',
          layout: { 'clip-layer-types': ['symbol', 'model'] },
        });
      }
    } catch {
      // clip layer is optional fallback
    }
    // Instant 3D Satellite overlay (Esri World Imagery in slot:'middle' — above flat ground, below 3D buildings & labels)
    try {
      if (!map.getSource('esri-satellite')) {
        map.addSource('esri-satellite', {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          maxzoom: 19,
          attribution: 'Imagery © Esri',
        });
      }
      if (!map.getLayer('esri-satellite-layer')) {
        map.addLayer({
          id: 'esri-satellite-layer',
          type: 'raster',
          source: 'esri-satellite',
          slot: 'middle',
          layout: { visibility: currentStyle === 'satellite' ? 'visible' : 'none' },
          paint: { 'raster-opacity': 0.92, 'raster-fade-duration': 250 },
        });
      }
    } catch {
      // optional satellite overlay
    }
    if (!map.getLayer('seven-towers-3d')) {
      map.addLayer(customLayer);
    }
    map.triggerRepaint();
  }

  const FALLBACK_STYLE = 'mapbox://styles/mapbox/streets-v12';
  const STYLE_TIMEOUT_MS = 12000;
  let styleResolve = () => {};
  let readySettled = false;
  let styleAttempt = 0; // 0 = initial standard, 1 = retry standard, 2 = streets-v12 fallback
  let styleTimer = 0;
  const finishReady = (info = { ok: true }) => {
    if (readySettled) return;
    readySettled = true;
    clearTimeout(styleTimer);
    styleResolve(info);
  };
  const ready = new Promise((r) => { styleResolve = r; });

  function recoverStyle(reason) {
    if (styleReadyOnce || readySettled) return;
    clearTimeout(styleTimer);
    styleAttempt++;
    if (styleAttempt === 1) {
      console.warn('Mapbox style load failed/timed out, retrying Standard:', reason);
      try { map.setStyle(MAP_STYLES[currentStyle]); } catch { /* ignore */ }
      styleTimer = setTimeout(() => recoverStyle('retry-timeout'), STYLE_TIMEOUT_MS);
    } else if (styleAttempt === 2) {
      console.warn('Mapbox Standard retry failed, falling back to streets-v12:', reason);
      try { map.setStyle(FALLBACK_STYLE); } catch { /* ignore */ }
      styleTimer = setTimeout(() => recoverStyle('fallback-timeout'), 10000);
    } else {
      console.warn('Mapbox fallback timed out, continuing without blocking loader:', reason);
      finishReady({ ok: false, reason });
    }
  }

  styleTimer = setTimeout(() => recoverStyle('timeout'), STYLE_TIMEOUT_MS);

  map.on('error', (e) => {
    const msg = (e && e.error && (e.error.message || String(e.error))) || 'mapbox-error';
    if (!styleReadyOnce) {
      // Trigger retry/fallback on fatal style/network/token errors before first load
      if (/style|failed to fetch|network|401|403|404|webgl|timeout/i.test(msg)) {
        recoverStyle(msg);
      }
    }
  });

  map.on('style.load', () => {
    styleReadyOnce = true;
    clearTimeout(styleTimer);
    installLayers();
    finishReady({ ok: true, fallback: styleAttempt >= 2 });
  });

  // WebGL context loss / restoration recovery on mobile GPUs
  let ctxToast = null;
  let ctxReloadTimer = 0;
  function showCtxToast(show) {
    if (show) {
      if (!ctxToast) {
        ctxToast = document.createElement('div');
        ctxToast.textContent = 'Reloading 3D…';
        ctxToast.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;padding:8px 14px;border-radius:999px;background:rgba(14,16,22,0.88);color:#f3dfb0;font:500 13px/1.2 system-ui,sans-serif;border:1px solid rgba(216,181,108,0.45);pointer-events:none';
        document.body.appendChild(ctxToast);
      }
      ctxToast.style.display = 'block';
    } else if (ctxToast) {
      ctxToast.style.display = 'none';
    }
  }
  canvasEl.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    showCtxToast(true);
    clearTimeout(ctxReloadTimer);
    ctxReloadTimer = setTimeout(() => {
      try {
        const last = Number(sessionStorage.getItem('seven.ctxReload') || '0');
        if (Date.now() - last > 30000) {
          sessionStorage.setItem('seven.ctxReload', String(Date.now()));
          location.reload();
        }
      } catch {
        location.reload();
      }
    }, 4000);
  }, false);
  canvasEl.addEventListener('webglcontextrestored', () => {
    clearTimeout(ctxReloadTimer);
    showCtxToast(false);
    mapRenderer = null;
    if (styleReadyOnce) {
      try {
        if (map.getLayer('seven-towers-3d')) map.removeLayer('seven-towers-3d');
      } catch { /* ignore */ }
      installLayers();
    }
    map.triggerRepaint();
  }, false);

  // Track user gestures to stop auto-orbit / free-camera animations
  let freeAnim = null;
  let savedView = null;
  let autoOrbit = false;
  let orbitRaf = 0;
  let lastOrbitT = 0;

  function cancelFreeAnim() {
    if (freeAnim) {
      cancelAnimationFrame(freeAnim);
      freeAnim = null;
    }
  }

  const stopAuto = (e) => {
    // Ignore programmatic Mapbox camera events (e.g. Guided Tour jumpTo / flyTo)
    if (e && !e.originalEvent) return;
    cancelFreeAnim();
    if (autoOrbit) setAutoOrbit(false);
    onInteract();
  };
  map.on('dragstart', stopAuto);
  map.on('rotatestart', stopAuto);
  map.on('pitchstart', stopAuto);
  map.on('wheel', stopAuto);

  function setAutoOrbit(on) {
    autoOrbit = !!on;
    if (orbitRaf) { cancelAnimationFrame(orbitRaf); orbitRaf = 0; }
    if (!autoOrbit) return;
    lastOrbitT = performance.now();
    const step = (now) => {
      if (!autoOrbit) return;
      const dt = Math.min(0.1, (now - lastOrbitT) / 1000);
      lastOrbitT = now;
      if (isActive()) {
        map.setBearing(map.getBearing() + 4.5 * dt);
      }
      orbitRaf = requestAnimationFrame(step);
    };
    orbitRaf = requestAnimationFrame(step);
  }

  function setStyle(name) {
    if (!MAP_STYLES[name] || name === currentStyle) return;
    currentStyle = name;
    if (map.isStyleLoaded() && map.getLayer('esri-satellite-layer')) {
      map.setLayoutProperty('esri-satellite-layer', 'visibility', name === 'satellite' ? 'visible' : 'none');
      map.triggerRepaint();
    }
  }

  function goView(name, instant = false) {
    const v = MAP_VIEWS[name];
    if (!v) return;
    cancelFreeAnim();
    if (instant) {
      map.jumpTo({ center: v.center, zoom: v.zoom, pitch: v.pitch, bearing: v.bearing });
    } else {
      map.flyTo({
        center: v.center,
        zoom: v.zoom,
        pitch: v.pitch,
        bearing: v.bearing,
        duration: 1600,
        essential: true,
      });
    }
  }

  function saveCamera() {
    savedView = {
      center: map.getCenter(),
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
    };
  }

  function flyBack(dur = 1400) {
    cancelFreeAnim();
    const v = savedView || MAP_VIEWS.aerial;
    savedView = null;
    map.flyTo({
      center: v.center,
      zoom: v.zoom,
      pitch: v.pitch,
      bearing: v.bearing,
      duration: dur,
      essential: true,
    });
  }

  /** Smoothly position Mapbox camera at a floor's outward balcony vantage looking across real 3D Karachi. */
  function flyToWebPose(posWeb, tgtWeb, { save = false, dur = 1.6 } = {}) {
    cancelFreeAnim();
    if (save) saveCamera();

    // Outward sightline direction in web XZ -> ENU (dE, dN) -> compass bearing
    const dx = tgtWeb[0] - posWeb[0];
    const dz = tgtWeb[2] - posWeb[2];
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const dE = COS_T * ux + SIN_T * uz;
    const dN = SIN_T * ux - COS_T * uz;
    const bearing = (Math.atan2(dE, dN) * 180) / Math.PI;

    // Look center ~210m outward from the balcony so the camera hovers right at the floor's elevation looking across Karachi
    const floorH = Math.max(12, posWeb[1]);
    const lookDist = 160 + floorH * 1.1;
    const center = webToLngLat(posWeb[0] + ux * lookDist, posWeb[2] + uz * lookDist);
    const pitch = Math.min(76, Math.max(66, 68 + floorH * 0.08));
    const zoom = Math.max(16.6, Math.min(18.0, 17.85 - floorH * 0.008));

    map.flyTo({
      center,
      zoom,
      pitch,
      bearing,
      duration: Math.max(600, Math.round(dur * 1000)),
      essential: true,
    });
  }

  /** Unproject a pointer NDC (x, y in [-1, 1]) into a Three.js ray in web/site coordinates. */
  const _pNear = new THREE.Vector3();
  const _pFar = new THREE.Vector3();
  function getRay(ndc, outOrigin, outDir) {
    if (!hasMvp) return false;
    _pNear.set(ndc.x, ndc.y, -1).applyMatrix4(_mvpInv);
    _pFar.set(ndc.x, ndc.y, 1).applyMatrix4(_mvpInv);
    outOrigin.copy(_pNear);
    outDir.copy(_pFar).sub(_pNear).normalize();
    return true;
  }

  function projectWebPoint(v3) {
    const p = v3.clone().applyMatrix4(_mvp);
    const r = map.getCanvas().getBoundingClientRect();
    return [(p.x + 1) / 2 * r.width + r.left, (1 - p.y) / 2 * r.height + r.top];
  }


  let resScale = 1;
  function setResolutionScale(scale) {
    const next = Math.max(0.3, Math.min(1, scale));
    if (Math.abs(next - resScale) < 0.01) return;
    resScale = next;
    const dpr = effectiveDpr * resScale;
    const w = map.getContainer().clientWidth;
    const h = map.getContainer().clientHeight;
    const cw = Math.max(1, Math.round(dpr * Math.ceil(w)));
    const ch = Math.max(1, Math.round(dpr * Math.ceil(h)));
    const canvas = map.getCanvas();
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    // keep the canvas CSS size stable (some browsers briefly clear on resize)
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    map.triggerRepaint();
  }

  return {
    map,
    ready,
    camera: mapCamera,
    get renderer() { return mapRenderer; },
    get canvas() { return map.getCanvas(); },
    get style() { return currentStyle; },
    get autoOrbit() { return autoOrbit; },
    SITE_CENTER,
    MAP_VIEWS,
    setStyle,
    setLight: applyBasemapLight,
    setTourClutter,
    goView,
    saveCamera,
    flyBack,
    flyToWebPose,
    setAutoOrbit,
    cancelFreeAnim,
    getRay,
    projectWebPoint,
    triggerRepaint: () => map.triggerRepaint(),
    enable3dObjects: () => {
      if (!styleReadyOnce) return false;
      try {
        map.setConfigProperty('basemap', 'show3dObjects', true);
        map.triggerRepaint();
        return true;
      } catch { return false; }
    },
    /** Adaptive resolution while moving: scales the shared canvas backing store without touching CSS size. */
    setResolutionScale,
    getBasePixelRatio: () => effectiveDpr,
    resize: () => map.resize(),
  };
}
