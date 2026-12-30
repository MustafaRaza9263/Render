let plantingP0 = Promise.resolve();
import * as THREE from 'three';
import { createSky, applySky, SKY_PRESETS } from './sky.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { createMaterials, createRealMaterials, loadPlasterMaps, U, WIN, GLBIN } from './materials.js';
import { fetchArrayBuffer, preloadVegetation } from './net.js';
import { buildCompoundPlanting } from './props.js';
import { stripTowerGlb } from './interior/gstrip.js';
import './sheet.js';
import { createCourtyardView } from './courtyardView.js';
import { createMapboxHost, MAP_VIEWS } from './mapboxHost.js';
import { createOpeningStill, showDetailPill, hideDetailPill } from './progress.js';

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const DEBUG = params.get('debug') === '1';
if (!DEBUG) { const st = document.getElementById('stats'); if (st) st.hidden = true; }

const QKEY = 'seven.quality.v1';
const TIERS = ['low', 'med', 'high'];
const qStore = (() => { try { return JSON.parse(localStorage.getItem(QKEY) || 'null') || {}; } catch { return {}; } })();
const saveQ = () => { try { localStorage.setItem(QKEY, JSON.stringify(qStore)); } catch { /* private mode */ } };
function detectQuality() {
  const q = params.get('q');
  if (q === 'low' || q === 'med' || q === 'high') return q;
  if (SHOT) return 'high';
  if (TIERS.includes(qStore.pref)) return qStore.pref;
  if (TIERS.includes(qStore.auto)) return qStore.auto;
  const ua = navigator.userAgent || '';
  const phone = /Android|iPhone|iPod|iPad|Mobile/i.test(ua);
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory || 8;
  return (phone || coarse || mem <= 2) ? 'low' : 'med';
}
const Q = detectQuality();
document.body.dataset.tier = Q;

// Walk mode is desktop-only: phones, tablets, touch-only devices and small screens never see it or load its code.
const WALK_ENABLED = (() => {
  const ua = navigator.userAgent || '';
  const ipadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const touchOnly = window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches;
  const small = window.matchMedia('(max-width: 768px)').matches;
  return !(/Android|iPhone|iPod|iPad|Mobile/i.test(ua) || ipadOS || touchOnly || small);
})();
document.body.classList.toggle('no-walk', !WALK_ENABLED);
const IS_MOBILE = !WALK_ENABLED || Q === 'low';
const TARGET_DPR = IS_MOBILE
  ? Math.min(window.devicePixelRatio || 1, (Q === 'low' || (navigator.deviceMemory || 8) <= 4) ? 1.25 : 1.5)
  : (window.devicePixelRatio || 1);

const $ = (s) => document.querySelector(s);
const setLoad = (p, msg) => { $('#bar-fill').style.width = (p * 100) + '%'; $('#load-msg').textContent = msg; };
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const vegPromise = preloadVegetation();

const W = () => window.innerWidth;
const H = () => window.innerHeight;

// ---------------- Three.js scene (hosted inside Mapbox 3D custom layer) ----------------
const scene = new THREE.Scene();

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(W(), H());
Object.assign(labelRenderer.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '4' });
$('#app').appendChild(labelRenderer.domElement);

// ---------------- lights ----------------
const focus = new THREE.Vector3(16, 45, -6);
const sun = new THREE.DirectionalLight('#fff4e5', 3.2);
sun.castShadow = !IS_MOBILE;
const SM = +(params.get('sm') || (Q === 'low' ? 1024 : Q === 'high' ? 4096 : 2048));
sun.shadow.mapSize.set(SM, SM);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -200; sc.right = sc.top = 200; sc.near = 10; sc.far = 900;
sc.updateProjectionMatrix();
sun.shadow.bias = -0.0002;
sun.shadow.normalBias = 0.06;
sun.shadow.radius = 2.5;
scene.add(sun, sun.target);

const hemi = new THREE.HemisphereLight('#cfe2ff', '#a89a83', 0.35);
scene.add(hemi);

// Sky & grassField stay hidden in Mapbox mode (Mapbox provides real 3D ground, buildings, sky & fog)
// and are only shown when entering Walk mode.
const sky = createSky();
sky.visible = false;
scene.add(sky);

const envScene = new THREE.Scene();
const envSky = createSky();
envScene.add(envSky);
const glowCards = new THREE.Group();
envScene.add(glowCards);
for (let i = 0; i < 24; i++) {
  const a = (i / 24) * Math.PI * 2;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 40),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb070').multiplyScalar(0.25), side: THREE.DoubleSide }),
  );
  m.position.set(Math.cos(a) * 2000, 20, Math.sin(a) * 2000);
  m.lookAt(0, 20, 0);
  glowCards.add(m);
}

/** Afternoon sun at Karachi (24.94N, 67.09E), 14:00 PKT on 15 Nov. Web north is (-0.5651, 0.825). */
function karachiAfternoon() {
  const lat = (24.94 * Math.PI) / 180, lon = 67.09, tz = 5, doy = 319, hour = 14;
  const g = ((2 * Math.PI) / 365) * (doy - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const ha = (((hour * 60 + eq + 4 * lon - tz * 60) / 4 - 180) * Math.PI) / 180;
  const cosphi = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
  const phi = Math.acos(Math.min(1, Math.max(-1, cosphi)));
  let az = Math.acos(Math.min(1, Math.max(-1, (Math.sin(lat) * cosphi - Math.sin(decl)) / (Math.cos(lat) * Math.sin(phi) + 1e-9))));
  if (ha > 0) az = 2 * Math.PI - az;
  const el = Math.PI / 2 - phi;
  const nx = -0.5651, nz = 0.825, ex = -nz, ez = nx;
  const s = Math.sin(el);
  const dir = new THREE.Vector3(nx * Math.cos(az) + ex * Math.sin(az), s, nz * Math.cos(az) + ez * Math.sin(az)).normalize();
  return { dir, elev: THREE.MathUtils.radToDeg(Math.asin(dir.y)), az: THREE.MathUtils.radToDeg(Math.atan2(dir.x, dir.z)) };
}
const DAY_SUN = karachiAfternoon();

function alignHdri(tex) {
  const { data, width, height } = tex.image || {};
  if (!data || !width) return 0;
  let max = 0, u = 0.5;
  for (let y = 0; y < height; y += 4) for (let x = 0; x < width; x += 4) {
    const i = (y * width + x) * 4;
    const lum = data[i] + data[i + 1] + data[i + 2];
    if (lum > max) { max = lum; u = x / width; }
  }
  const srcAz = (0.5 - u) * Math.PI * 2;
  const dstAz = Math.atan2(DAY_SUN.dir.x, DAY_SUN.dir.z);
  return dstAz - srcAz;
}

function hdrTexture(buffer) {
  const texData = new HDRLoader().setDataType(THREE.FloatType).parse(buffer);
  const tex = new THREE.DataTexture(texData.data, texData.width, texData.height, THREE.RGBAFormat, texData.type);
  tex.colorSpace = texData.colorSpace;
  tex.minFilter = texData.minFilter;
  tex.magFilter = texData.magFilter;
  tex.generateMipmaps = false;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

const MODES = {
  day:   { elev: DAY_SUN.elev, az: DAY_SUN.az, sun: '#fff6e8', sunI: 3.2,  hemiI: 0.42, night: 0,    fog: '#d8d9d4', fogD: 0.00028, env: 0.85, exp: 1.04 },
  dusk:  { elev: 7,            az: 292,        sun: '#ffae66', sunI: 1.02, hemiI: 0.22, night: 0.72, fog: '#524c60', fogD: 0.00062, env: 0.28, exp: 0.92 },
  night: { elev: 28,           az: 300,        sun: '#9ab8e8', sunI: 0.82, hemiI: 0.62, night: 1.0,  fog: '#141d32', fogD: 0.00055, env: 0.45, exp: 1.12 },
};

let mode = (params.get('light') || params.get('mode') || 'day').toLowerCase();
if (!MODES[mode]) mode = 'day';
const initialView = (params.get('view') || 'aerial').toLowerCase();
const initialStyle = params.get('map') === 'satellite' ? 'satellite' : 'standard';

// ---------------- Mapbox 3D host ----------------
let M = null;
let realApi = null;
let grassField = null;
let shadowDirty = true;
let shadowTimer = 0;
let pmremMap = null;
let mapEnvRT = null;
let mapHdriEnv = null;
let mapModeEnv = null;
let hdrBuffer = null;
let walk = null;
let tour = null;
let courtyardView = null;
let fvApi = null;
let booted = false;
let frames = 0;
let lastFrameT = performance.now();

function markShadows() {
  shadowDirty = true;
  mapboxHost.triggerRepaint();
}
function scheduleShadows() {
  clearTimeout(shadowTimer);
  shadowTimer = setTimeout(() => { markShadows(); }, 220);
}
function requestRender() {
  mapboxHost.triggerRepaint();
}

function setMapSkyEnv(name, sunDir) {
  applySky(sky, SKY_PRESETS[name], sunDir);
  applySky(envSky, { ...SKY_PRESETS[name], disc: Math.min(SKY_PRESETS[name].disc, 3) }, sunDir);
  glowCards.visible = name === 'night';
  if (!pmremMap) return;
  const usingWalkCtx = (walk && walk.owns) || (courtyardView && courtyardView.active);
  if (name === 'day' && mapHdriEnv) {
    mapModeEnv = mapHdriEnv;
    if (!usingWalkCtx) scene.environment = mapModeEnv;
    return;
  }
  if (mapEnvRT) mapEnvRT.dispose();
  mapEnvRT = pmremMap.fromScene(envScene, 0, 1, 5000);
  mapModeEnv = mapEnvRT.texture;
  if (!usingWalkCtx) scene.environment = mapModeEnv;
}

const mapboxHost = createMapboxHost({
  container: 'map',
  scene,
  sun,
  labelRenderer,
  initialStyle,
  initialLight: mode,
  initialView: MAP_VIEWS[initialView] ? initialView : 'aerial',
  preserveDrawingBuffer: SHOT,
  pixelRatio: TARGET_DPR,
  antialias: !IS_MOBILE,
  mobile: IS_MOBILE,
  isActive: () => !(walk && walk.owns) && !(courtyardView && courtyardView.active),
  consumeShadowDirty: () => {
    if (!shadowDirty) return false;
    shadowDirty = false;
    return true;
  },
  onRendererReady: (mapRenderer) => {
    pmremMap = new THREE.PMREMGenerator(mapRenderer);
    if (hdrBuffer) buildMapHdri(hdrBuffer);
    applyMode(mode);
  },
  onBeforeRender: (mapCamera) => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastFrameT) / 1000);
    lastFrameT = now;
    U.uTime.value += dt;
    if (themeAnim) stepTheme(now);
    if (M && M.water && M.water.normalMap) {
      M.water.normalMap.offset.x += dt * 0.01;
      M.water.normalMap.offset.y += dt * 0.006;
    }
    if (realApi) {
      realApi.update(mapCamera, { interacting: false, moving: false });
    }
    window.__frames = ++frames;
    if (DEBUG && frames % 20 === 0 && mapboxHost.renderer) {
      const info = mapboxHost.renderer.info;
      const el = $('#stats');
      if (el) el.textContent = `${(info.render.triangles / 1e6).toFixed(2)}M tris · ${info.render.calls} calls · Mapbox 3D`;
    }
  },
  onInteract: () => {
    $('#btn-orbit')?.classList.remove('on');
    if (tour && tour.playing) tour.pause();
  },
});

function buildMapHdri(buf) {
  if (!pmremMap) return;
  try {
    const tex = hdrTexture(buf);
    scene.environmentRotation.y = alignHdri(tex);
    const rt = pmremMap.fromEquirectangular(tex);
    tex.dispose();
    mapHdriEnv = rt.texture;
    if (mode === 'day' && !(walk && walk.owns)) {
      scene.environment = mapModeEnv = mapHdriEnv;
      mapboxHost.triggerRepaint();
    }
  } catch (err) {
    console.warn('hdri', err);
  }
}

// On phones skip the 652 KB 1K FloatType HDRI (procedural envSky PMREM is fast & GPU-safe); desktop keeps full HDRI.
const hdrPromise = IS_MOBILE
  ? Promise.resolve(null)
  : fetchArrayBuffer('textures/kloofendal_43d_clear_puresky_1k.hdr', { priority: 0 })
      .then((buf) => {
        hdrBuffer = buf;
        buildMapHdri(buf);
        return buf;
      })
      .catch((err) => { console.warn('hdri', err); return null; });

// Pre-warm far shell first so firstPaint resolves immediately; desktop also pre-warms lod1/podium/bridges
fetchArrayBuffer('models/seven/site_far.glb', { priority: 0 });
if (!IS_MOBILE) {
  for (const id of ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']) {
    fetchArrayBuffer(`models/seven/towers/${id}_lod1.glb`, { priority: 1 });
  }
  fetchArrayBuffer('models/seven/podium.glb', { priority: 1 });
  fetchArrayBuffer('models/seven/bridges.glb', { priority: 1 });
}

// Adaptive resolution while moving: drop the shared canvas backing store while the user drags / zooms / rotates
// (and while the guided tour or auto-orbit moves the camera), restore full sharpness ~200 ms after motion ends.
(() => {
  const map = mapboxHost.map;
  const lowFactor = IS_MOBILE ? 0.65 : 0.75;
  const minDpr = IS_MOBILE ? 0.75 : 0.75;
  const base = mapboxHost.getBasePixelRatio();
  const lowScale = Math.min(1, Math.max(lowFactor, minDpr / Math.max(0.1, base)));
  if (lowScale >= 0.999) return;
  let low = false;
  let pointers = 0;
  let restoreTimer = 0;
  let lastCam = '';
  let lastChange = 0;
  const camKey = () => {
    const c = map.getCenter();
    return c.lng.toFixed(6) + ',' + c.lat.toFixed(6) + ',' + map.getZoom().toFixed(3) + ',' + map.getBearing().toFixed(2) + ',' + map.getPitch().toFixed(2);
  };
  const drop = () => {
    if (low) return;
    low = true;
    mapboxHost.setResolutionScale(lowScale);
  };
  const tryRestore = () => {
    restoreTimer = 0;
    if (!low) return;
    // stay soft while a finger/mouse is down, while the map is still moving (inertia), or until the camera has been still for 200 ms
    if (pointers > 0 || map.isMoving()) {
      restoreTimer = setTimeout(tryRestore, 200);
      return;
    }
    const idleFor = performance.now() - lastChange;
    if (idleFor < 200) {
      restoreTimer = setTimeout(tryRestore, Math.max(16, 200 - idleFor));
      return;
    }
    low = false;
    mapboxHost.setResolutionScale(1);
  };
  const restoreSoon = () => {
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(tryRestore, 200);
  };
  const noteMotion = () => {
    lastChange = performance.now();
    drop();
    restoreSoon();
  };
  map.on('movestart', noteMotion);
  map.on('move', noteMotion);
  map.on('moveend', restoreSoon);
  const canvas = map.getCanvas();
  // Track the gesture with touch/mouse events. Mapbox fires pointercancel once it claims a drag,
  // so pointer events alone would think the finger lifted mid-pan and restore sharpness too early.
  canvas.addEventListener('touchstart', (e) => { pointers = e.touches.length; drop(); }, { passive: true });
  const touchRelease = (e) => { pointers = e.touches.length; if (pointers === 0) restoreSoon(); };
  window.addEventListener('touchend', touchRelease, { passive: true });
  window.addEventListener('touchcancel', touchRelease, { passive: true });
  canvas.addEventListener('mousedown', () => { pointers = Math.max(pointers, 1); drop(); });
  window.addEventListener('mouseup', () => { pointers = 0; restoreSoon(); });
  canvas.addEventListener('wheel', noteMotion, { passive: true });
  // Guided tour flights and auto-orbit change the camera without a user gesture.
  const check = () => {
    const key = camKey();
    if (lastCam && key !== lastCam) noteMotion();
    lastCam = key;
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
  window.__adaptive = { lowScale, base };
})();

// Picture-first opening: the inline still from index.html stays over the canvas (camera locked) until full detail is in.
const openingStill = createOpeningStill({ map: mapboxHost.map });

// ---------------- labels ----------------
const labels = [];
function addLabel(name, x, y, z, side) {
  const el = document.createElement('div');
  el.className = 'tlabel ' + side;
  el.innerHTML = `<span class="dot"></span><span class="line"></span><span class="txt">${name}</span>`;
  const o = new CSS2DObject(el);
  o.center.set(side === 'left' ? 1 : 0, 0.5);
  o.position.set(x, y, z);
  scene.add(o);
  labels.push(o);
}

const TOWER_NAMES = { T1: 'Elite', T2: 'Oasis', T3: 'Imperial', T4: 'Alpha', T5: 'Harmony', T6: 'Cove', T7: 'Nexus' };
function towerIdOf(q) {
  if (!q) return null;
  const k = q.trim().toLowerCase();
  for (const [id, n] of Object.entries(TOWER_NAMES)) {
    if (n.toLowerCase() === k || id.toLowerCase() === k) return id;
  }
  return null;
}

// ---------------- grassField (used only in Walk mode) ----------------
function addGrassField(s, mats) {
  const geo = new THREE.PlaneGeometry(4200, 4200).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: '#9c9e8a', roughness: 0.96 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.15;
  mesh.receiveShadow = true;
  mesh.visible = false;
  s.add(mesh);
  return mesh;
}

// ---------------- build compound ----------------
async function build() {
  setLoad(0.08, 'Connecting 3D Karachi map');
  await mapboxHost.ready;
  setLoad(0.16, 'Creating materials');
  await frame();
  const maxAniso = mapboxHost.renderer ? mapboxHost.renderer.capabilities.getMaxAnisotropy() : 8;
  M = createMaterials(maxAniso);
  grassField = addGrassField(scene, M);
  const plaster = IS_MOBILE ? null : await loadPlasterMaps().catch((err) => { console.warn('plaster maps', err); return null; });
  createRealMaterials(M, plaster, { mobile: IS_MOBILE });
  const { loadRealCompound } = await import('./real.js');
  realApi = loadRealCompound(scene, M, {
    onProgress: (t, msg) => setLoad(0.18 + t * 0.68, msg),
    onShadow: () => scheduleShadows(),
    mobile: IS_MOBILE,
    lod0Allowed: !IS_MOBILE,
    requestRender: () => mapboxHost.triggerRepaint(),
  });
  showDetailPill();
  const plantingP = buildCompoundPlanting(scene, M, vegPromise, { mobile: IS_MOBILE });
  plantingP0 = plantingP;
  await realApi.firstPaint;
  if (!IS_MOBILE) {
    setLoad(0.88, 'Landscaping');
    await plantingP;
  } else {
    plantingP.then(() => mapboxHost.triggerRepaint()).catch(() => {});
  }
  for (const t of realApi.towers) {
    addLabel(TOWER_NAMES[t.id] || t.id, t.x, 106, t.z, t.x < 15 ? 'left' : 'right');
  }
  const sub = document.querySelector('#ui .title small');
  if (sub) sub.textContent = 'Interactive 3D Karachi · 7 towers · Plot LA-4';
  setLoad(0.96, 'Lighting');
  await frame();
}

// ---------------- lighting & presets ----------------
const sunDir = new THREE.Vector3(0, 1, 0);
function placeSun(c = null) {
  const R = c ? 70 : 200;
  const tgt = c || focus;
  sun.target.position.copy(tgt);
  sun.position.copy(sunDir).multiplyScalar(450).add(tgt);
  if (sc.right !== R) { sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.updateProjectionMatrix(); }
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
}

// Silky ~1.4 s easeInOutCubic cross-fade between Day / Dusk / Night for every Three.js lighting
// parameter. Mapbox's basemap lightPreset can only switch discretely, so it is swapped at the
// smooth midpoint of the ramp while a brief, soft atmospheric veil breathes over the canvas —
// zero harsh flash or snap, both for manual Day/Dusk/Night clicks and for Guided Tour chapters.
const THEME_DUR = 1400;
const THEME_VEIL = {
  day:   'rgba(255,246,228,0.34)',
  dusk:  'rgba(214,132,92,0.36)',
  night: 'rgba(10,16,38,0.46)',
};
let themeVeil = null;
let themeAnim = null; // { from, to, name, t0, swapped }
let themeCur = null;  // last applied interpolated lighting state

function ensureThemeVeil() {
  if (themeVeil) return themeVeil;
  themeVeil = document.createElement('div');
  themeVeil.id = 'theme-veil';
  themeVeil.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;transition:none;mix-blend-mode:normal';
  document.body.appendChild(themeVeil);
  return themeVeil;
}

function themeStateOf(name) {
  const m = MODES[name];
  const th = THREE.MathUtils.degToRad(m.az);
  const sdir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - m.elev), th);
  const ldir = name === 'night' ? new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(50), th) : sdir.clone();
  if (name !== 'night' && m.elev < 12) ldir.y = Math.max(ldir.y, 0.14);
  ldir.normalize();
  return {
    sunDir: ldir,
    skySunDir: sdir,
    sun: new THREE.Color(m.sun),
    sunI: m.sunI,
    hemiI: m.hemiI,
    hemiSky: new THREE.Color(name === 'night' ? '#7c9ed8' : name === 'dusk' ? '#dfe2e8' : '#cfe2ff'),
    hemiGround: new THREE.Color(name === 'night' ? '#735e4a' : name === 'dusk' ? '#5e504a' : '#a89a83'),
    env: m.env,
    exp: m.exp,
    night: m.night,
    fog: new THREE.Color(m.fog),
    fogD: m.fogD,
  };
}

const _themeDir = new THREE.Vector3();
function applyThemeState(a, b, u, name) {
  const L = (x, y) => x + (y - x) * u;
  _themeDir.copy(a.sunDir).lerp(b.sunDir, u);
  if (_themeDir.lengthSq() < 1e-6) _themeDir.copy(b.sunDir);
  sunDir.copy(_themeDir.normalize());
  placeSun();
  sun.color.copy(a.sun).lerp(b.sun, u);
  sun.intensity = L(a.sunI, b.sunI);
  hemi.intensity = L(a.hemiI, b.hemiI);
  hemi.color.copy(a.hemiSky).lerp(b.hemiSky, u);
  hemi.groundColor.copy(a.hemiGround).lerp(b.hemiGround, u);
  scene.environmentIntensity = L(a.env, b.env);
  const exp = L(a.exp, b.exp);
  if (mapboxHost.renderer) mapboxHost.renderer.toneMappingExposure = exp;
  const inWalkCtx = (walk && walk.owns) || (courtyardView && courtyardView.active);
  if (inWalkCtx && walkRenderer) walkRenderer.toneMappingExposure = exp;
  if (scene.fog && scene.fog.isFogExp2) {
    scene.fog.color.copy(a.fog).lerp(b.fog, u);
    scene.fog.density = L(a.fogD, b.fogD);
  }

  const n = L(a.night, b.night);
  U.uNight.value = n;
  if (M) {
    M.slab.emissiveIntensity = 0;
    M.uplight.emissiveIntensity = n * 3.4;
    M.soffitLed.emissiveIntensity = n * n * 2.6;
    M.led.emissiveIntensity = n * n * 8.5;
    M.floorStone.emissive.set('#ffd29c');
    M.floorStone.emissiveIntensity = n * 1.15;
    M.bridgeGlass.emissive.set('#ffd8a4');
    M.bridgeGlass.emissiveIntensity = n * n * 0.72;
    M.lampHead.emissiveIntensity = n * 15;
    if (M.real) {
      const R = M.real;
      R.glass.emissive.set('#ffd29e');
      R.glass.emissiveIntensity = n * n * 0.38;
      R.water_pool.emissive.set('#7fd4ff');
      R.water_pool.emissiveIntensity = 0.05 + n * 1.35;
      R.facade_white.emissive.set('#343c52');
      R.facade_white.emissiveIntensity = n * 0.22;
      R.facade_grey_panel.emissive.set('#283044');
      R.facade_grey_panel.emissiveIntensity = n * 0.16;
      R.gold_logo.emissive.set('#f0c258');
      R.gold_logo.emissiveIntensity = n * 1.35;
    }
  }

  // Sky dome (visible in Walk mode) — interpolate its gradient uniforms directly
  const skyDir = _themeSkyDir.copy(a.skySunDir).lerp(b.skySunDir, u).normalize();
  lerpSky(sky, a.skyName, b.skyName, u, skyDir);
  lerpSky(envSky, a.skyName, b.skyName, u, skyDir);

  themeCur = snapshotTheme(a, b, u, name);
}

const _themeSkyDir = new THREE.Vector3();
const SKY_COLOR_KEYS = [['zenith', 'zenith'], ['horizon', 'horizon'], ['ground', 'ground'], ['sunCol', 'sun'], ['cloudCol', 'cloud']];
const SKY_NUM_KEYS = [['glow', 'glow'], ['disc', 'disc'], ['clouds', 'clouds'], ['stars', 'stars'], ['k', 'k'], ['haze', 'haze']];
const _skyTmpA = new THREE.Color();
const _skyTmpB = new THREE.Color();
function lerpSky(mesh, nameA, nameB, u, dir) {
  const pa = SKY_PRESETS[nameA], pb = SKY_PRESETS[nameB];
  const uu = mesh.material.uniforms;
  for (const [uk, pk] of SKY_COLOR_KEYS) uu[uk].value.copy(_skyTmpA.set(pa[pk])).lerp(_skyTmpB.set(pb[pk]), u);
  for (const [uk, pk] of SKY_NUM_KEYS) {
    let va = pa[pk], vb = pb[pk];
    if (uk === 'disc') { if (mesh === envSky) { va = Math.min(va, 3); vb = Math.min(vb, 3); } }
    uu[uk].value = va + (vb - va) * u;
  }
  uu.sunDir.value.copy(dir);
}

function snapshotTheme(a, b, u, name) {
  const L = (x, y) => x + (y - x) * u;
  return {
    sunDir: a.sunDir.clone().lerp(b.sunDir, u).normalize(),
    skySunDir: a.skySunDir.clone().lerp(b.skySunDir, u).normalize(),
    sun: a.sun.clone().lerp(b.sun, u),
    sunI: L(a.sunI, b.sunI), hemiI: L(a.hemiI, b.hemiI),
    hemiSky: a.hemiSky.clone().lerp(b.hemiSky, u),
    hemiGround: a.hemiGround.clone().lerp(b.hemiGround, u),
    env: L(a.env, b.env), exp: L(a.exp, b.exp), night: L(a.night, b.night),
    fog: a.fog.clone().lerp(b.fog, u), fogD: L(a.fogD, b.fogD),
    skyName: u < 0.5 ? a.skyName : b.skyName,
    name,
  };
}

// Swap the environment map (PMREM) — done once, at the veiled midpoint of a transition
let envSwapName = null;
function swapEnvironment(name, sunDirForSky) {
  envSwapName = name;
  glowCards.visible = name === 'night';
  setMapSkyEnv(name, sunDirForSky);
  const inWalkCtx = (walk && walk.owns) || (courtyardView && courtyardView.active);
  if (inWalkCtx && courtyardView && courtyardView.active && walkRenderer && walkPmrem) {
    if (walkEnvRT) walkEnvRT.dispose();
    walkEnvRT = walkPmrem.fromScene(envScene, 0, 1, 5000);
    scene.environment = walkEnvRT.texture;
  }
}

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function finishThemeTransition() {
  if (!themeAnim) return;
  const an = themeAnim;
  themeAnim = null;
  const target = themeStateOf(an.name);
  target.skyName = an.name;
  applyThemeState(target, target, 1, an.name);
  if (envSwapName !== an.name) swapEnvironment(an.name, target.skySunDir);
  mapboxHost.setLight(an.name);
  if (themeVeil) themeVeil.style.opacity = '0';
  markShadows();
}

function stepTheme(now) {
  if (!themeAnim) return;
  const an = themeAnim;
  const t = Math.min(1, (now - an.t0) / THEME_DUR);
  const u = easeInOutCubic(t);
  applyThemeState(an.from, an.to, u, an.name);
  // Mapbox lightPreset swap at the smooth midpoint, hidden under a ~450 ms atmospheric breath
  if (!an.swapped && t >= 0.5) {
    an.swapped = true;
    mapboxHost.setLight(an.name);
    swapEnvironment(an.name, an.to.skySunDir);
    // restore interpolated sky (setMapSkyEnv writes the target preset exactly)
    applyThemeState(an.from, an.to, u, an.name);
  }
  if (themeVeil) {
    const w = Math.max(0, 1 - Math.abs(t - 0.5) / 0.17); // ~450 ms wide bell around the midpoint
    themeVeil.style.opacity = (w * w * (3 - 2 * w)).toFixed(3);
  }
  if (Math.floor(t * 8) !== an.shadowStep) { an.shadowStep = Math.floor(t * 8); shadowDirty = true; }
  if (t >= 1) { finishThemeTransition(); return; }
  mapboxHost.triggerRepaint();
  if ((walk && walk.owns) || (courtyardView && courtyardView.active)) requestAnimationFrame(stepTheme);
}

function applyMode(name, instant = false) {
  if (!MODES[name]) return;
  const prevName = mode;
  mode = name;
  document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === name));

  const canAnimate = !instant && !SHOT && themeCur && prevName !== name;
  if (themeAnim) { themeAnim = null; }
  if (!canAnimate) {
    const target = themeStateOf(name);
    target.skyName = name;
    applyThemeState(target, target, 1, name);
    swapEnvironment(name, target.skySunDir);
    mapboxHost.setLight(name);
    if (themeVeil) themeVeil.style.opacity = '0';
    markShadows();
    return;
  }

  const from = { ...themeCur };
  const to = themeStateOf(name);
  to.skyName = name;
  from.skyName = from.skyName || prevName;
  const veil = ensureThemeVeil();
  veil.style.background = THEME_VEIL[name];
  themeAnim = { from, to, name, t0: performance.now(), swapped: false, shadowStep: -1 };
  if ((walk && walk.owns) || (courtyardView && courtyardView.active)) requestAnimationFrame(stepTheme);
  mapboxHost.triggerRepaint();
}

function setMapStyle(name) {
  mapboxHost.setStyle(name);
  document.querySelectorAll('#mapstyle button').forEach((b) => b.classList.toggle('on', b.dataset.mapstyle === name));
}

function goView(name, instant = false) {
  if (tour && tour.active) tour.exit(false);
  if (courtyardView && courtyardView.active) courtyardView.exit(true);
  if (fvApi && fvApi.balcony) fvApi.leaveBalcony(false);
  mapboxHost.setAutoOrbit(false);
  $('#btn-orbit')?.classList.remove('on');
  document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.view === name));
  if (name === 'courtyard' && courtyardView) {
    courtyardView.enterInteractive('atrium');
    return;
  }
  if (courtyardView && courtyardView.active) courtyardView.exit(instant);
  mapboxHost.goView(name, instant);
  if (realApi) realApi.noteView(name);
}

// ---------------- UI bindings ----------------
document.querySelectorAll('#modes button').forEach((b) => { b.onclick = () => applyMode(b.dataset.mode); });
document.querySelectorAll('#mapstyle button').forEach((b) => { b.onclick = () => setMapStyle(b.dataset.mapstyle); });
document.querySelectorAll('#views button').forEach((b) => { b.onclick = () => goView(b.dataset.view); });
document.querySelectorAll('#mapstyle button').forEach((b) => b.classList.toggle('on', b.dataset.mapstyle === initialStyle));

let labelsOn = params.get('labels') === '1';
const setLabels = (on) => {
  labelsOn = on;
  document.body.classList.toggle('labels-off', !on);
  $('#btn-labels')?.classList.toggle('on', on);
  requestRender();
};
$('#btn-labels').onclick = () => setLabels(!labelsOn);

$('#btn-orbit').onclick = () => {
  if (tour && tour.active) tour.exit(false);
  const next = !mapboxHost.autoOrbit;
  mapboxHost.setAutoOrbit(next);
  $('#btn-orbit').classList.toggle('on', next);
};

// ---------------- Floor Viewer ----------------
let pendingDeep = null;
function applyDeepFloor(d) {
  fvApi.pinFloor(d.id, d.floor, d.balcony, d.unit, d.type).catch((err) => console.warn('deep link', err));
}

function startFloorViewer() {
  import('./floorviewer/index.js').then((m) => {
    fvApi = m.initFloorViewer({
      camera: mapboxHost.camera,
      scene,
      canvas: mapboxHost.canvas,
      requestRender,
      towers: realApi.towers,
      getRay: mapboxHost.getRay,
      projectPoint: mapboxHost.projectWebPoint,
      isWalking: () => !!(walk && (walk.active || walk.owns)),
      isBusy: () => false,
      flyTo: (pos, tgt, fov, o = {}) => {
        if (tour && tour.active) tour.exit(false);
        mapboxHost.setAutoOrbit(false);
        $('#btn-orbit')?.classList.remove('on');
        mapboxHost.flyToWebPose(pos, tgt, o);
      },
      flyBack: () => mapboxHost.flyBack(),
      getMode: () => mode,
    });
    if (pendingDeep) { const d = pendingDeep; pendingDeep = null; applyDeepFloor(d); }
    window.__fv = fvApi;
  }).catch((err) => console.warn('floor viewer', err));
}

// ---------------- Guided Tour ----------------
function initCourtyardView() {
  if (courtyardView) return courtyardView;
  courtyardView = createCourtyardView({
    scene,
    getRenderer: () => walkRenderer,
    getCamera: () => walkCamera,
    ensureRenderer: () => initWalkRenderer(),
    syncEnvironment: () => {
      const m = MODES[mode];
      if (walkRenderer) walkRenderer.toneMappingExposure = m.exp;
      if (walkPmrem) {
        if (walkEnvRT) walkEnvRT.dispose();
        walkEnvRT = walkPmrem.fromScene(envScene, 0, 1, 5000);
        scene.environment = walkEnvRT.texture;
      }
      scene.fog = new THREE.FogExp2(m.fog, m.fogD);
      markShadows();
    },
    restoreMapEnvironment: () => {
      scene.fog = null;
      if (mapModeEnv) scene.environment = mapModeEnv;
      if (mapboxHost.renderer) mapboxHost.renderer.toneMappingExposure = MODES[mode].exp;
      mapboxHost.setLight(mode);
      mapboxHost.resize();
      markShadows();
    },
    sky,
    getGrassField: () => grassField,
    labelRenderer,
    realApi,
    uTime: U.uTime,
    consumeShadowDirty: () => {
      if (!shadowDirty) return false;
      shadowDirty = false;
      return true;
    },
    onExitToAerial: () => goView('aerial', false),
  });
  return courtyardView;
}

let tourLoading = null;
async function ensureTour() {
  if (tour) return tour;
  if (!tourLoading) {
    const tourBtn = $('#btn-tour');
    tourLoading = import('./tour.js').then(({ createTour }) => {
      initCourtyardView();
      tour = createTour({
        map: mapboxHost.map,
        mapboxHost,
        scene,
        realApi,
        canvas: mapboxHost.canvas,
        applyMode,
        getMode: () => mode,
        courtyardView,
        onStart: () => {
          if (courtyardView && courtyardView.active) courtyardView.exit(true);
          mapboxHost.setAutoOrbit(false);
          $('#btn-orbit')?.classList.remove('on');
          if (tourBtn) tourBtn.classList.add('on');
          if (fvApi && fvApi.balcony) fvApi.leaveBalcony(false);
          document.querySelector('.fv-back')?.classList.remove('on');
        },
        onEnd: () => {
          if (tourBtn) tourBtn.classList.remove('on');
        },
        onWalk: () => enterWalk(),
      });
      window.__tour = tour;
      return tour;
    }).catch((err) => {
      tourLoading = null;
      throw err;
    });
  }
  return tourLoading;
}

function setupTour({ deep, wantTour }) {
  const tourBtn = $('#btn-tour');
  if (tourBtn) {
    tourBtn.onclick = async () => {
      tourBtn.classList.add('busy');
      try {
        const t = await ensureTour();
        if (!t.active) t.start(0); else t.exit(true);
        tourBtn.classList.toggle('on', t.active);
        if (t.active && window.matchMedia('(max-width: 768px)').matches) $('#sheet-close')?.click();
      } catch (err) {
        console.warn('tour load failed', err);
      } finally {
        tourBtn.classList.remove('busy');
      }
    };
  }
  if (deep) {
    if (fvApi) applyDeepFloor(deep); else pendingDeep = deep;
  } else if (wantTour) {
    ensureTour().then((t) => t.start(0)).catch((err) => console.warn('tour load failed', err));
  }
}

// ---------------- Walk Mode (lazy standalone Three.js canvas when clicked) ----------------
let walkRenderer = null;
let walkCamera = null;
let walkPmrem = null;
let walkEnvRT = null;
let walkRaf = 0;
let walkLoading = null;
const stripped = new Set();
let stripTick = 0;

function walkFocus() {
  const it = walk.interior;
  if (it && it.in) return it.in.id;
  if (it && it.bridge) return null;
  let best = null, bd = 45 * 45;
  for (const t of realApi.towers) {
    const dx = walk.pos.x - t.x, dz = walk.pos.z - t.z, d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = t.id; }
  }
  return best;
}

function stripSolidGlb() {
  if (!walk || !walk.interior) return;
  for (const [id, rec] of walk.interior.towers) {
    if (!rec.ti || stripped.has(id)) continue;
    const d = rec.ti.data;
    if (!Object.values(d.plans).some((p) => p && p.solid)) { stripped.add(id); continue; }
    const obj = scene.getObjectByName(`${id}_lod0`);
    if (!obj) continue;
    stripTowerGlb(obj, d);
    stripped.add(id);
  }
}

function initWalkRenderer() {
  if (walkRenderer) return;
  walkRenderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  walkRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  walkRenderer.setSize(W(), H());
  walkRenderer.shadowMap.enabled = true;
  walkRenderer.shadowMap.autoUpdate = false;
  walkRenderer.shadowMap.type = THREE.PCFShadowMap;
  walkRenderer.toneMapping = THREE.AgXToneMapping;
  walkRenderer.toneMappingExposure = 1.0;
  walkRenderer.outputColorSpace = THREE.SRGBColorSpace;
  Object.assign(walkRenderer.domElement.style, { position: 'fixed', inset: '0', zIndex: '3', display: 'none' });
  $('#app').appendChild(walkRenderer.domElement);
  walkCamera = new THREE.PerspectiveCamera(60, W() / H(), 0.2, 4000);
  walkPmrem = new THREE.PMREMGenerator(walkRenderer);
}

const walkClock = new THREE.Timer();
function startWalkLoop() {
  if (walkRaf) return;
  const tick = () => {
    walkRaf = 0;
    if (!walk || !walk.owns) return;
    walkClock.update();
    const dt = Math.min(walkClock.getDelta(), 0.1);
    U.uTime.value += dt;
    walk.update(dt);
    if (walk.active && walk.interior && ++stripTick % 30 === 0) stripSolidGlb();
    if (realApi) {
      realApi.setFocus(walk.active ? walkFocus() : undefined);
      realApi.update(walkCamera, { interacting: false, moving: true });
    }
    if (shadowDirty) { walkRenderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    walkRenderer.render(scene, walkCamera);
    walkRaf = requestAnimationFrame(tick);
  };
  walkRaf = requestAnimationFrame(tick);
}

const quality = {
  get: () => ({ pref: TIERS.includes(qStore.pref) ? qStore.pref : 'auto', tier: Q, forced: !!params.get('q') }),
  set: (pref) => {
    if (pref === 'auto') { delete qStore.pref; delete qStore.auto; } else qStore.pref = pref;
    saveQ();
    const u = new URL(location.href); u.searchParams.delete('q');
    location.replace(u.toString());
  },
};

function walkHost() {
  const dummyControls = { target: new THREE.Vector3(), enabled: true, autoRotate: false, update: () => {} };
  return {
    scene,
    camera: walkCamera,
    controls: dummyControls,
    domElement: walkRenderer.domElement,
    canvas: walkRenderer.domElement,
    renderer: walkRenderer,
    M,
    towers: realApi.towers,
    real: realApi,
    sun,
    hemi,
    requestRender: () => { if (walk && walk.owns) startWalkLoop(); },
    markShadows,
    setAutoOrbit: () => {},
    getMode: () => mode,
    setMode: (m) => applyMode(m),
    compile: (obj) => walkRenderer.compileAsync(obj, walkCamera, scene),
    quality,
    isCityOn: () => false,
    setChromeHidden(on) {
      document.body.classList.toggle('walking', on);
      if (fvApi) fvApi.setWalking(on);
      labelRenderer.domElement.style.display = on ? 'none' : '';
      walkRenderer.domElement.style.display = on ? 'block' : 'none';
      sky.visible = on;
      if (grassField) grassField.visible = on;
      if (on) {
        if (walkEnvRT) walkEnvRT.dispose();
        walkEnvRT = walkPmrem.fromScene(envScene, 0, 1, 5000);
        scene.environment = walkEnvRT.texture;
        scene.fog = new THREE.FogExp2(MODES[mode].fog, MODES[mode].fogD);
        markShadows();
        startWalkLoop();
      } else {
        if (walkRaf) { cancelAnimationFrame(walkRaf); walkRaf = 0; }
        scene.fog = null;
        if (mapModeEnv) scene.environment = mapModeEnv;
        WIN.uNear.value = 0;
        GLBIN.uPark.value = 0;
        GLBIN.uLobby.value = 0;
        mapboxHost.resize();
        markShadows();
      }
    },
  };
}

async function enterWalk() {
  if (!WALK_ENABLED || !booted || (walk && walk.owns)) return;
  if (tour && tour.active) tour.exit(false);
  mapboxHost.setAutoOrbit(false);
  $('#btn-orbit')?.classList.remove('on');
  const btn = $('#btn-walk');
  initWalkRenderer();
  if (!walkLoading) walkLoading = import('./walk/walk.js').then((m) => new m.WalkMode(walkHost()));
  btn.classList.add('busy');
  try { walk = await walkLoading; }
  catch (err) { console.error(err); walkLoading = null; return; }
  finally { btn.classList.remove('busy'); }
  if (walk.prepare) walk.prepare();
  walk.enter();
}
$('#btn-walk').onclick = () => { enterWalk(); };

window.addEventListener('resize', () => {
  labelRenderer.setSize(W(), H());
  mapboxHost.resize();
  if (walkRenderer && walkCamera) {
    walkCamera.aspect = W() / H();
    walkCamera.updateProjectionMatrix();
    walkRenderer.setSize(W(), H());
  }
});

// ---------------- boot ----------------
(async () => {
  try {
    await build();
  } catch (err) {
    console.error(err);
    setLoad(1, 'Model failed to load');
    return;
  }
  applyMode(mode);
  initCourtyardView();
  goView(MAP_VIEWS[initialView] ? initialView : 'aerial', true);
  setLabels(labelsOn);

  const deepTower = towerIdOf(params.get('tower'));
  const deepFloor = parseInt(params.get('floor') || '', 10);
  const deep = deepTower ? { id: deepTower, floor: Number.isFinite(deepFloor) ? deepFloor : 6, balcony: params.get('balcony') === '1', unit: params.get('unit'), type: params.get('type') } : null;
  const wantTour = params.get('tour') === '1';

  setLoad(1, 'Ready');
  $('#loader').classList.add('done');
  if (!SHOT || params.get('ui') === '1') $('#ui').classList.remove('hidden');

  booted = true;
  if (realApi) realApi.arm();
  if (realApi && (!SHOT || params.get('fv') === '1')) startFloorViewer();
  setupTour({ deep, wantTour });

  if (params.get('orbit') === '1') {
    mapboxHost.setAutoOrbit(true);
    $('#btn-orbit')?.classList.add('on');
  }

  window.__app = {
    scene,
    camera: mapboxHost.camera,
    map: mapboxHost.map,
    mapboxHost,
    courtyardView,
    goView,
    applyMode,
    setMapStyle,
    VIEWS: MAP_VIEWS,
    quality: Q,
  };

  try { await hdrPromise; } catch { /* ok */ }
  if (realApi) {
    try { await realApi.complete; } catch (err) { console.error(err); }
  }
  markShadows();
  document.body.dataset.ready = '1';
  finishFirstImpression();
})();

/** Hide the loading pill and fade the opening still once podium + all seven lod1 towers are attached (and planted). */
async function finishFirstImpression() {
  try {
    if (realApi) await realApi.detailReady;
    if (IS_MOBILE) { try { await plantingP0; } catch { /* ok */ } }
    // desktop aerial ends on lod0 when it streams in; give it a short window so the still fades onto the final look
    if (!IS_MOBILE && realApi) {
      const t0 = performance.now();
      while (performance.now() - t0 < 6000) {
        let n = 0;
        scene.traverse((o) => { if (o.isLOD && o.levels.length > 1) n++; });
        if (n >= 7) break;
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  } catch { /* never block */ }
  hideDetailPill();
  // let the tower-by-tower dissolve finish before the still fades
  await new Promise((r) => setTimeout(r, 250));
  openingStill.finish(1000);
  if (IS_MOBILE) schedule3dObjects();
}



/** Phones: open flat, then turn Mapbox Standard 3D buildings/landmarks on once detail is in and the map is idle. */
function schedule3dObjects() {
  const map = mapboxHost.map;
  let done = false;
  const enable = () => {
    if (done) return;
    done = true;
    const run = () => { mapboxHost.enable3dObjects(); window.__3dOnAt = performance.now(); };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 300);
  };
  const afterIdle = () => setTimeout(enable, 1200);
  if (map.loaded()) map.once('idle', afterIdle);
  else map.once('idle', afterIdle);
  setTimeout(enable, 9000);
}
