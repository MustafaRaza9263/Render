import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createSky, applySky, SKY_PRESETS } from './sky.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { Effect, EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, FXAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { createMaterials, createRealMaterials, loadPlasterMaps, U, WIN, GLBIN } from './materials.js';
import { fetchArrayBuffer, preloadVegetation } from './net.js';
import { TOWERS, Y_TOP, Y_POD } from './layout.js';
import { buildTower } from './tower.js';
import { buildBridges, buildPeople } from './bridges.js';
import { buildRoofs } from './roof.js';
import { buildPodium } from './podium.js';
import { Foliage } from './vegetation.js';
import { buildCompoundPlanting } from './props.js';
import { stripTowerGlb } from './interior/gstrip.js';
import './sheet.js';
import { createPins } from './pins.js';
import { createTour } from './tour.js';
import { assetUrl } from './net.js';

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const DEBUG = params.get('debug') === '1';
if (!DEBUG) { const st = document.getElementById('stats'); if (st) st.hidden = true; }
const PROCEDURAL = params.get('procedural') === '1';
// PR-8: graphics tier. Order: ?q= > the walk settings pick (Low / Medium / High) > the tier measured by auto on an
// earlier visit > the device guess. Stored as { pref: 'auto' | tier, auto: measured tier }.
const QKEY = 'seven.quality.v1';
const TIERS = ['low', 'med', 'high'];
const qStore = (() => { try { return JSON.parse(localStorage.getItem(QKEY) || 'null') || {}; } catch { return {}; } })();
const saveQ = () => { try { localStorage.setItem(QKEY, JSON.stringify(qStore)); } catch { /* private mode */ } };
function detectQuality() {
  const q = params.get('q');
  if (q === 'low') return 'low';
  if (q === 'med') return 'med';
  if (q === 'high' || SHOT) return 'high';
  if (TIERS.includes(qStore.pref)) return qStore.pref;
  if (TIERS.includes(qStore.auto)) return qStore.auto;
  const ua = navigator.userAgent || '';
  const phone = /Android|iPhone|iPod|iPad|Mobile/i.test(ua);
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory || 8;
  if (phone || coarse || mem <= 2) return 'low';
  return 'med';
}
const Q = detectQuality();
document.body.dataset.tier = Q;
const $ = (s) => document.querySelector(s);
const setLoad = (p, msg) => { $('#bar-fill').style.width = (p * 100) + '%'; $('#load-msg').textContent = msg; };
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const vegPromise = PROCEDURAL ? null : preloadVegetation();

// ---------------- renderer ----------------
const renderer = new THREE.WebGLRenderer({ antialias: false, stencil: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT });
// PR-8: no synchronous getProgramInfoLog after every link in production (20-30 s of the walk-entry stall headless)
renderer.debug.checkShaderErrors = !!import.meta.env.DEV;
const W = () => window.innerWidth, H = () => window.innerHeight;
// PR-8: pixel-ratio cap per tier (a 1.5x buffer on a 1440p / 4K screen was 5-12 MP of AO + bloom per frame)
const DPR_OF = { low: 1.0, med: 1.25, high: 1.5 };
let DPR_CAP = SHOT ? 1 : DPR_OF[Q];
const targetDpr = () => Math.min(window.devicePixelRatio || 1, DPR_CAP);
let dpr = targetDpr();
renderer.setPixelRatio(dpr);
renderer.setSize(W(), H());
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = ({ basic: THREE.BasicShadowMap, vsm: THREE.VSMShadowMap })[params.get('st')] ?? THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('#app').appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(W(), H());
Object.assign(labelRenderer.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' });
$('#app').appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, W() / H(), 0.5, 6000);
camera.position.set(-260, 230, 360);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 55, 0);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.minDistance = 8; controls.maxDistance = PROCEDURAL ? 1400 : 2000;
controls.maxPolarAngle = Math.PI * 0.97;
controls.autoRotateSpeed = 0.35;

// ---------------- lights ----------------
const sun = new THREE.DirectionalLight('#fff4e5', 3.2);
sun.castShadow = true;
const SM = +(params.get('sm') || (Q === 'low' ? 1024 : Q === 'high' ? 4096 : 2048)); sun.shadow.mapSize.set(SM, SM);
const sc = sun.shadow.camera; sc.left = -135; sc.right = 135; sc.top = 135; sc.bottom = -135; sc.near = 10; sc.far = 900;
if (!PROCEDURAL) { sc.left = sc.bottom = -200; sc.right = sc.top = 200; }
sc.updateProjectionMatrix();
sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.5;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight('#cfe2ff', '#a89a83', 0.35);
scene.add(hemi);

// ---------------- sky + environment ----------------
const pmrem = new THREE.PMREMGenerator(renderer);
const sky = createSky();
scene.add(sky);
const envScene = new THREE.Scene();
const envSky = createSky(); envScene.add(envSky);
// a few city-glow cards so night reflections are not black
const glowCards = new THREE.Group(); envScene.add(glowCards);
for (let i = 0; i < 24; i++) {
  const a = i / 24 * Math.PI * 2;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(400, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb070').multiplyScalar(0.25), side: THREE.DoubleSide }));
  m.position.set(Math.cos(a) * 2000, 20, Math.sin(a) * 2000); m.lookAt(0, 20, 0); glowCards.add(m);
}
let envRT = null;
let hdriEnv = null;
let modeEnv = null;   // the sky probe of the current mode; walk mode swaps in its indoor room probe indoors (PR-D)
function setSky(name, sunDir) {
  applySky(sky, SKY_PRESETS[name], sunDir);
  applySky(envSky, { ...SKY_PRESETS[name], disc: Math.min(SKY_PRESETS[name].disc, 3) }, sunDir);
  glowCards.visible = name === 'night';
  if (name === 'day' && hdriEnv) {
    scene.environment = modeEnv = hdriEnv;
    scene.background = null;
    return;
  }
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0, 1, 5000);
  scene.environment = modeEnv = envRT.texture;
  scene.background = null;
}

/** Afternoon sun at Karachi (24.94N, 67.09E), 14:00 PKT on 15 Nov.
 *  Elevation is about 40°, close to the 43° sun in the clear-sky HDRI.
 *  Azimuth is degrees clockwise from true north. Web north is (-0.565, 0.825). */
function karachiAfternoon() {
  const lat = 24.94 * Math.PI / 180, lon = 67.09, tz = 5, doy = 319, hour = 14;
  const g = 2 * Math.PI / 365 * (doy - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const ha = ((hour * 60 + eq + 4 * lon - tz * 60) / 4 - 180) * Math.PI / 180;
  const cosphi = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha);
  const phi = Math.acos(Math.min(1, Math.max(-1, cosphi)));
  let az = Math.acos(Math.min(1, Math.max(-1, (Math.sin(lat) * cosphi - Math.sin(decl)) / (Math.cos(lat) * Math.sin(phi) + 1e-9))));
  if (ha > 0) az = 2 * Math.PI - az;
  const el = Math.PI / 2 - phi;
  const nx = -0.5651, nz = 0.825, ex = -nz, ez = nx;
  const c = Math.cos(el), s = Math.sin(el);
  const dir = new THREE.Vector3(nx * Math.cos(az) + ex * Math.sin(az), s, nz * Math.cos(az) + ez * Math.sin(az)).normalize();
  return { dir, elev: THREE.MathUtils.radToDeg(Math.asin(dir.y)), az: THREE.MathUtils.radToDeg(Math.atan2(dir.x, dir.z)) };
}
const DAY_SUN = karachiAfternoon();

function alignHdri(tex) {
  const img = tex.image;
  const { data, width, height } = img;
  if (!data || !width) return 0;
  let max = 0, u = 0.5, v = 0.5;
  const step = 4;
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    const i = (y * width + x) * 4;
    const lum = data[i] + data[i + 1] + data[i + 2];
    if (lum > max) { max = lum; u = x / width; v = y / height; }
  }
  // Equirectangular: u 0.5 looks down -Z in three.js, v 0 is +Y.
  const hdrAz = (u - 0.5) * Math.PI * 2;
  const want = Math.atan2(DAY_SUN.dir.x, DAY_SUN.dir.z);
  return want - hdrAz;
}

// ---------------- post ----------------
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
composer.addPass(new RenderPass(scene, camera));
let n8 = null;
if (params.get('ao') !== '0' && Q !== 'low') {
  n8 = new N8AOPostPass(scene, camera, W(), H());
  Object.assign(n8.configuration, { aoRadius: 4.0, distanceFalloff: 1.2, intensity: Q === 'high' ? 1.6 : 1.25, gammaCorrection: false, halfRes: Q !== 'high', aoSamples: Q === 'high' ? 16 : 8, denoiseSamples: Q === 'high' ? 8 : 4, color: new THREE.Color('#000000') });
  composer.addPass(n8);
}
const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, intensity: Q === 'low' ? 0.2 : 0.5, radius: Q === 'low' ? 0.45 : 0.72 });
const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX, whitePoint: 4.2 });
const vignette = new VignetteEffect({ darkness: 0.35, offset: 0.3 });
class ClampEffect extends Effect {
  constructor() { super('Clamp', `void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){ vec3 c = inputColor.rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0); outputColor = vec4(min(c, vec3(64.0)), inputColor.a); }`); }
}
// photographic grade: warm gain, gentle contrast around mid-grey, slight desaturation (ref renders)
class GradeEffect extends Effect {
  constructor() {
    super('Grade', `uniform vec3 uGain; uniform float uSat; uniform float uCon; uniform float uExp;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec3 c = max(inputColor.rgb, vec3(0.0)) * uExp;
        c = 0.18 * pow(c / 0.18, vec3(uCon));
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, uSat) * uGain;
        outputColor = vec4(c, inputColor.a);
      }`, { uniforms: new Map([['uGain', new THREE.Uniform(new THREE.Vector3(1, 1, 1))], ['uSat', new THREE.Uniform(1)], ['uCon', new THREE.Uniform(1)], ['uExp', new THREE.Uniform(1)]]) });
  }
}
const grade = new GradeEffect();
const FX = params.get('fx') || (Q === 'low' ? 'vig,fxaa' : 'bloom,vig,smaa');
const fxList = [new ClampEffect()];
if (FX.includes('bloom')) fxList.push(bloom);
fxList.push(tone, grade);
if (FX.includes('vig')) fxList.push(vignette);
composer.addPass(new EffectPass(camera, ...fxList));
if (FX.includes('fxaa')) composer.addPass(new EffectPass(camera, new FXAAEffect()));
if (FX.includes('smaa')) composer.addPass(new EffectPass(camera, new SMAAEffect()));

// ---------------- build scene ----------------
let M = null;
let traffic = null;
let labels = [];
let realApi = null;
let grassField = null;
let fieldMat = null;
let cityRoot = null;
let cityReady = false;
let cityTask = null;
let cityWant = false;
let cityVisible = false;
let satGround = null;
let tour = null;
let hero = null;
let pins = null;

function idle() {
  return new Promise((resolve) => {
    const ric = window.requestIdleCallback;
    if (typeof ric === 'function') ric(() => resolve(), { timeout: 48 });
    else requestAnimationFrame(() => resolve());
  });
}

function addGrassField(scene, M) {
  const map = M.T.grass.clone();
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2600 / 8, 2400 / 8);
  map.needsUpdate = true;
  fieldMat = M.grass.clone();
  fieldMat.map = map;
  fieldMat.roughness = 1;
  fieldMat.name = 'fieldGrass';
  fieldMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.uNight;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.58, 0.46), uNight);`);
  };
  fieldMat.customProgramCacheKey = () => 'fieldGrass';
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2400).rotateX(-Math.PI / 2), fieldMat);
  mesh.receiveShadow = true;
  mesh.name = 'grassField';
  scene.add(mesh);
  return mesh;
}

function applyCityVis() {
  cityVisible = !!(cityWant && cityReady && cityRoot);
  if (cityRoot) cityRoot.visible = cityVisible;
  if (grassField) grassField.visible = !cityVisible;
  if (satGround) satGround.setCity(cityVisible);
}

function paintCityBtn() {
  const btn = $('#btn-city');
  if (!btn) return;
  const busy = cityWant && !cityReady;
  btn.classList.toggle('on', cityWant);
  btn.classList.toggle('busy', busy);
  btn.setAttribute('aria-busy', busy ? 'true' : 'false');
}

async function ensureCity() {
  if (cityReady) return;
  if (!cityTask) {
    cityTask = (async () => {
      const { buildContext, Traffic } = await import('./context.js');
      const foliage = new Foliage();
      const built = await buildContext(scene, M, foliage, PROCEDURAL ? {} : { site: true });
      await idle();
      traffic = new Traffic(built.root, M);
      cityRoot = built.root;
      cityReady = true;
    })().catch((err) => { cityTask = null; throw err; });
  }
  await cityTask;
}

async function setCity(on) {
  cityWant = on;
  paintCityBtn();
  if (on && !cityReady) {
    try { await ensureCity(); }
    catch (err) {
      console.error(err);
      cityWant = false;
      paintCityBtn();
      return;
    }
  }
  applyCityVis();
  paintCityBtn();
  if (M && M.lampPool) M.lampPool.opacity = U.uNight.value * 0.1;
  markShadows();
  requestRender();
}
function addLabel(name, x, y, z, side) {
  const el = document.createElement('div');
  el.className = 'tlabel ' + side;
  el.innerHTML = `<span class="dot"></span><span class="line"></span><span class="txt">${name}</span>`;
  const o = new CSS2DObject(el);
  o.center.set(side === 'left' ? 1 : 0, 0.5);
  o.position.set(x, y, z);
  scene.add(o); labels.push(o);
}
let fvReadyResolve = () => {};
let pendingDeep = null;
const fvReady = new Promise((r) => { fvReadyResolve = r; });
const TOWER_NAMES = { T1: 'Elite', T2: 'Oasis', T3: 'Imperial', T4: 'Alpha', T5: 'Harmony', T6: 'Cove', T7: 'Nexus' };
/** 'Imperial' / 'imperial' / 'T3' -> 'T3' */
function towerIdOf(q) {
  if (!q) return null;
  const k = q.trim().toLowerCase();
  for (const [id, n] of Object.entries(TOWER_NAMES)) if (n.toLowerCase() === k || id.toLowerCase() === k) return id;
  return null;
}
function applyDeepFloor(d) {
  fvApi.pinFloor(d.id, d.floor, d.balcony).catch((err) => console.warn('deep link', err));
}

// Floor viewer: hover a floor from outside, click to pin it and open the plan card (lazy chunk, no idle cost)
let fvApi = null;
function startFloorViewer() {
  import('./floorviewer/index.js').then((m) => {
    fvApi = m.initFloorViewer({
      camera, scene, canvas: renderer.domElement, requestRender, towers: realApi.towers,
      isWalking: () => !!(walk && (walk.active || walk.owns)),
      isBusy: () => gesturing || !!tween,
      flyTo: (pos, tgt, fov, o = {}) => { if (tour && tour.active) tour.exit(false); flyTo(pos, tgt, fov, o); },
      flyBack,
      getMode: () => mode,
    });
    fvReadyResolve(fvApi);
    if (pendingDeep) { const d = pendingDeep; pendingDeep = null; applyDeepFloor(d); }
    window.__fv = fvApi;
  }).catch((err) => console.warn('floor viewer', err));
}
async function build() {
  setLoad(0.05, 'Creating materials');
  await frame();
  M = createMaterials(renderer.capabilities.getMaxAnisotropy());
  grassField = addGrassField(scene, M);
  if (PROCEDURAL) {
    const foliage = new Foliage();
    const people = [];
    setLoad(0.15, 'Modelling seven towers · 35 floors');
    await frame();
    for (const t of TOWERS) { scene.add(buildTower(t, M, foliage)); }
    setLoad(0.4, 'Building The Connect skybridges (20F)');
    await frame();
    buildBridges(scene, M, foliage, people);
    setLoad(0.5, 'Rooftop decks, pools & pergolas');
    await frame();
    buildRoofs(scene, M, foliage);
    setLoad(0.6, 'Podium, terraces & entrance');
    await frame();
    buildPodium(scene, M, foliage);
    setLoad(0.85, 'Landscaping');
    await frame();
    foliage.build(scene, M);
    buildPeople(scene, M, people);
    const lab = { Imperial: [0.86, 'left'], Harmony: [0.93, 'right'], Cove: [0.8, 'right'], Oasis: [0.72, 'left'], Elite: [0.5, 'left'], Alpha: [0.38, 'right'], Nexus: [0.62, 'right'] };
    for (const t of TOWERS) {
      const [hf, side] = lab[t.name];
      const sx = side === 'left' ? -1 : 1;
      addLabel(t.name, t.x + sx * t.w * 0.25, Y_POD + (Y_TOP - Y_POD) * hf, t.z + t.d / 2 + 0.5, side);
    }
  } else {
    const plaster = await loadPlasterMaps().catch((err) => { console.warn('plaster maps', err); return null; });
    createRealMaterials(M, plaster);
    const { loadRealCompound } = await import('./real.js');
    realApi = loadRealCompound(scene, M, {
      onProgress: (t, msg) => setLoad(0.12 + t * 0.7, msg),
      onShadow: () => scheduleShadows(),
    });
    const plantingP = buildCompoundPlanting(scene, M, vegPromise);
    await realApi.firstPaint;
    setLoad(0.86, 'Landscaping');
    await plantingP;
    const NAMES = { T1: 'Elite', T2: 'Oasis', T3: 'Imperial', T4: 'Alpha', T5: 'Harmony', T6: 'Cove', T7: 'Nexus' };
    for (const t of realApi.towers) addLabel(NAMES[t.id] || t.id, t.x, 102, t.z, t.x < 15 ? 'left' : 'right');
    const sub = document.querySelector('#ui .title small');
    if (sub) sub.textContent = 'Real exterior · 7 towers · podium · sky-bridges';
  }
  if (params.get('city') === '1') {
    setLoad(0.92, 'Loading the city');
    await setCity(true);
  }
  setLoad(0.95, 'Lighting');
  await frame();
}

// ---------------- presets ----------------
const MODES = {
  day: { elev: 40, az: 0, turb: 4, ray: 0.4, sun: '#fff6e8', sunI: 3.4, hemiI: 0.16, night: 0, fog: '#d8d9d4', fogD: 0.00028, grade: [1.04, 1.01, 0.96, 0.94, 1.12], env: 0.7, bgI: 2.0, skyK: 0.026, bloom: 0.15, thr: 1.55 },
  dusk: { elev: 5, az: 292, turb: 9, ray: 2.2, sun: '#ffe2c8', sunI: 1.35, hemiI: 0.3, night: 0.65, fog: '#8f8590', fogD: 0.00065, grade: [1.02, 1.0, 0.98, 0.96, 1.05], env: 0.32, bgI: 2.2, skyK: 0.1, bloom: 0.6, thr: 1.0 },
  night: { elev: -10, az: 300, turb: 2, ray: 1, sun: '#8fa8ff', sunI: 0.12, hemiI: 0.04, night: 1, fog: '#141824', fogD: 0.0008, grade: [1.0, 0.98, 0.97, 1.0, 1.04], env: 0.35, bgI: 1.0, bloom: 1.05, thr: 0.85 },
};
MODES.day.elev = DAY_SUN.elev;
MODES.day.az = DAY_SUN.az;
let mode = 'day';
// PR-8: shadow box. Orbit views: +-200 m round the compound focus. Walking: +-SHADOW_WALK m round the walker, re-centred
// (one shadow re-render) only when the walker leaves the SHADOW_SNAP m grid cell it was centred on, never per frame.
const SHADOW_ORBIT = 200, SHADOW_WALK = 70, SHADOW_SNAP = 12;
const sunDir = new THREE.Vector3(0, 1, 0);
let shadowAt = null;
function placeSun(c = null) {
  const R = c ? SHADOW_WALK : (PROCEDURAL ? 135 : SHADOW_ORBIT);
  const tgt = c || focus;
  sun.target.position.copy(tgt);
  sun.position.copy(sunDir).multiplyScalar(450).add(tgt);
  if (sc.right !== R) { sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.updateProjectionMatrix(); }
  sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
}
const _shadowC = new THREE.Vector3();
/** Per frame: re-centre the shadow box on the walker when they cross a grid cell (or restore the orbit box). */
function trackShadow() {
  const on = !!(walk && walk.active && walk.pos);
  const key = on ? `${Math.round(walk.pos.x / SHADOW_SNAP)},${Math.round(walk.pos.z / SHADOW_SNAP)},${Math.round(walk.pos.h / 30)}` : 'orbit';
  if (key === shadowAt) return;
  shadowAt = key;
  if (on) placeSun(_shadowC.set(Math.round(walk.pos.x / SHADOW_SNAP) * SHADOW_SNAP, walk.pos.h, Math.round(walk.pos.z / SHADOW_SNAP) * SHADOW_SNAP));
  else placeSun();
  markShadows();
}
const focus = PROCEDURAL ? new THREE.Vector3(0, 40, 0) : new THREE.Vector3(16, 45, -6);
function applyMode(name) {
  mode = name; const m = MODES[name];
  const th = THREE.MathUtils.degToRad(m.az);
  const sdir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - m.elev), th);
  setSky(name, sdir);
  M.slab.emissiveIntensity = 0; // phase 2: walls and slabs aren't lights (dusk and night)
  const ldir = name === 'night' ? new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(50), th) : sdir.clone();
  if (name !== 'night' && m.elev < 12) ldir.y = Math.max(ldir.y, 0.12);
  sunDir.copy(ldir.normalize());
  shadowAt = null;   // PR-8: placeSun() re-aims the sun (and its shadow box) for the current view
  placeSun();
  sun.color.set(m.sun); sun.intensity = m.sunI;
  hemi.intensity = m.hemiI;
  // phase 2: a neutral dusk sky fill (the pink dusk sky probe alone left shadowed faces brown)
  hemi.color.set(name === 'night' ? '#30406a' : name === 'dusk' ? '#dfe2e8' : '#cfe2ff');
  scene.fog = new THREE.FogExp2(m.fog, m.fogD);
  scene.environmentIntensity = m.env;
  U.uNight.value = m.night;
  bloom.intensity = m.bloom; bloom.luminanceMaterial.threshold = m.thr;
  grade.uniforms.get('uGain').value.set(m.grade[0], m.grade[1], m.grade[2]); grade.uniforms.get('uSat').value = m.grade[3]; grade.uniforms.get('uCon').value = m.grade[4];
  const n = m.night;
  M.uplight.emissiveIntensity = n * 2.4;
  M.soffitLed.emissiveIntensity = n * n * 1.6;
  M.led.emissiveIntensity = n * n * 7;
  M.floorStone.emissive.set('#ffcf96'); M.floorStone.emissiveIntensity = n * 0.9;
  M.bridgeGlass.emissive.set('#ffd6a0'); M.bridgeGlass.emissiveIntensity = n * n * 0.3;
  M.ledBlue.emissiveIntensity = n * 4;
  M.water.emissiveIntensity = 0.05 + n * 1.3;
  M.poolTile.emissiveIntensity = n * 1.8;
  M.sign.emissiveIntensity = n * 1.3;
  M.lampHead.emissiveIntensity = n * 14;
  M.ctxBuilding.emissiveIntensity = M.ctxBuilding2.emissiveIntensity = M.ctxBuilding3.emissiveIntensity = n * 0.45;
  M.mosque.emissiveIntensity = n * 0.1;
  if (M.lampPool) M.lampPool.opacity = n * 0.1;
  M.fin.emissiveIntensity = 0; M.slabWhite.emissiveIntensity = 0; M.steel.emissiveIntensity = 0; // phase 2: no wall glow
  if (M.real) {
    const R = M.real;
    R.glass.emissive.set('#ffd2a8'); R.glass.emissiveIntensity = n * n * 0.06; // PR-D: lit rooms are a random subset (materials.js litWindows)
    R.water_pool.emissive.set('#7fd4ff'); R.water_pool.emissiveIntensity = 0.05 + n * 1.15;
    R.facade_white.emissiveIntensity = 0; // phase 2: dusk / night walls lit only by windows, lamps and fixtures
    R.gold_logo.emissive.set('#e0b44a'); R.gold_logo.emissiveIntensity = n * 0.7; // PR-D: backlit logo / name signage
  }
  M.carLights.color.setScalar(0.6 + n * 6);
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === name));
  if (satGround) satGround.setNight(m.night);
  markShadows();
}

// Framed on the real compound (bbox centre near x 20, z -7). The same presets
// are used for the procedural fallback so before/after shots share a camera.
const VIEWS = {
  aerial: { pos: [-150, 250, 310], tgt: [16, 40, -6], fov: 34 },
  cam02: { pos: [78, 268, 236], tgt: [8, 32, 0], fov: 32 },
  rear: { pos: [28, 95, -200], tgt: [14, 40, -12], fov: 36 },
  top: { pos: [30, 1580, 42], tgt: [30, 0, 40], fov: 34 },
  interchange: { pos: [210, 2.6, 18], tgt: [150, 9, 110], fov: 52 },
  iso: { pos: [160, 360, 420], tgt: [16, 48, -8], fov: 26 },
  street: { pos: [16, 2.4, 158], tgt: [8, 26, 36], fov: 50 },
  courtyard: { pos: [-2, 32.2, 8], tgt: [6, 120, -20], fov: 72 },
  bridge: { pos: [-8, 78.5, 58], tgt: [-22, 76, 40], fov: 50 },
};
let tween = null;
// Sales PR-1: generic camera flight (reuses the view tween). save=true remembers the camera for "Back to Overview".
let savedCam = null;
function flyTo(pos, tgt, fov = camera.fov, { save = false, dur = 1.8 } = {}) {
  hero = null;
  if (save) savedCam = { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov };
  tween = { t: 0, dur, from: { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov }, to: { pos: new THREE.Vector3(...pos), tgt: new THREE.Vector3(...tgt), fov } };
  requestRender();
}
function flyBack() {
  const s = savedCam || { pos: new THREE.Vector3(...VIEWS.aerial.pos), tgt: new THREE.Vector3(...VIEWS.aerial.tgt), fov: VIEWS.aerial.fov };
  savedCam = null;
  flyTo(s.pos.toArray(), s.tgt.toArray(), s.fov, { dur: 1.8 });
}
function goView(name, instant = false) {
  hero = null;
  if (tour && tour.active) tour.exit(false);
  const v = VIEWS[name]; if (!v) return;
  const to = { pos: new THREE.Vector3(...v.pos), tgt: new THREE.Vector3(...v.tgt), fov: v.fov };
  if (instant) { camera.position.copy(to.pos); controls.target.copy(to.tgt); camera.fov = to.fov; camera.updateProjectionMatrix(); controls.update(); }
  else tween = { t: 0, from: { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov }, to };
  if (realApi) realApi.noteView(name);
  document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.view === name));
  requestRender();
}

// ---------------- UI ----------------
document.querySelectorAll('#views button').forEach(b => b.onclick = () => goView(b.dataset.view));
document.querySelectorAll('#modes button').forEach(b => b.onclick = () => applyMode(b.dataset.mode));
$('#btn-orbit').addEventListener('click', () => { hero = null; });
let labelsOn = params.get('labels') === '1';
const setLabels = (on) => { labelsOn = on; document.body.classList.toggle('labels-off', !on); $('#btn-labels').classList.toggle('on', on); };
$('#btn-labels').onclick = () => setLabels(!labelsOn);
$('#btn-orbit').onclick = () => { controls.autoRotate = !controls.autoRotate; $('#btn-orbit').classList.toggle('on', controls.autoRotate); requestRender(); };
$('#btn-city').onclick = () => { setCity(!cityWant); };

// ---------------- walk mode (lazy chunk) ----------------
// PR-D: walk-mode look. Outdoors a gentle fog (the old 0.001 hazed the open Connect floor); indoors 0.25x of that.
const WALK_FOG_OUT = 0.0005;
const WALK_FOG_IN = 0.25;
// Indoor grade: neutral gain (the warm exterior grade tinted the plaster pink-beige), a touch of contrast, mode exposure
// night: the fittings are warm white (about 3000 K), so the indoor night grade leans warm and a little lower
const IN_LOOK = {
  day: { exp: 0.86, sat: 0.97, con: 1.07, gain: [1, 1, 1] },  // 0.92 clipped the walls by sunlit openings
  dusk: { exp: 0.9, sat: 0.98, con: 1.06, gain: [1.02, 1, 0.97] },
  night: { exp: 0.84, sat: 1.0, con: 1.08, gain: [1.05, 1.0, 0.9] },
};
const IN_ENV = 0.7;   // phase 2: sky-probe intensity factor fully indoors
const HEMI_GROUND = new THREE.Color('#a89a83'), HEMI_GROUND_WALK = new THREE.Color('#8e8c88');
let aoWalk = null;
/** Tight contact AO while walking (wall / floor junctions; PR-8: half resolution except on High), the wide 4 m half-res one for the aerial views. No AO on Low. */
function setWalkAO(on) {
  if (!n8 || aoWalk === on) return;
  aoWalk = on;
  const high = Q === 'high';
  Object.assign(n8.configuration, on
    ? { aoRadius: 0.9, distanceFalloff: 0.3, intensity: high ? 2.4 : 2.1, halfRes: !high, aoSamples: high ? 12 : 8, denoiseSamples: high ? 6 : 4, denoiseRadius: high ? 6 : 4 }
    : { aoRadius: 4.0, distanceFalloff: 1.2, intensity: high ? 1.6 : 1.25, halfRes: !high, aoSamples: high ? 16 : 8, denoiseSamples: high ? 8 : 4, denoiseRadius: 12 });
}
/** mix = walk camera share (0 orbit .. 1 walking), ind = walker indoors (0 .. 1). */
function walkLook(mix, ind) {
  const m = MODES[mode], L = IN_LOOK[mode], w = mix * ind;
  const lerp = THREE.MathUtils.lerp;
  grade.uniforms.get('uGain').value.set(lerp(m.grade[0], L.gain[0], w), lerp(m.grade[1], L.gain[1], w), lerp(m.grade[2], L.gain[2], w));
  grade.uniforms.get('uSat').value = lerp(m.grade[3], L.sat, w);
  grade.uniforms.get('uCon').value = lerp(m.grade[4], L.con, w);
  grade.uniforms.get('uExp').value = lerp(1, L.exp, w);
  bloom.luminanceMaterial.threshold = lerp(m.thr, Math.min(m.thr, 1.1), w);
  bloom.intensity = lerp(m.bloom, Math.max(m.bloom, 0.35), w);
  hemi.groundColor.copy(HEMI_GROUND).lerp(HEMI_GROUND_WALK, mix);
  // phase 2: no hard one-frame env swap. The sky probe stays; indoors its intensity eases down with the same w (the
  // interior materials carry their own room probe, surface.js), so walls keep one colour across the threshold
  if (modeEnv && scene.environment !== modeEnv) scene.environment = modeEnv;
  scene.environmentIntensity = m.env * lerp(1, IN_ENV, w);
  // no lit-room glow on the windows right around an indoor walker (their own tower's glazing seen from inside), eased
  WIN.uNear.value = 22 * w;
  // phase 2: GLB facades are no longer re-skinned near the walker (PR-D uPark / uLobby): one look from both sides
  GLBIN.uPark.value = 0;
  GLBIN.uLobby.value = 0;
  setWalkAO(mix > 0.5);
}
let walk = null;
/** PR-8: the tower that gets lod0 while walking: the one the walker is in, else the nearest within 45 m (entrances, decks). */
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
let walkLoading = null;
// Phase 3: strip the GLB interior partitions of a tower whose interior plans are CAD solids, once its data and lod0 are in
const stripped = new Set();
let stripTick = 0;
function stripSolidGlb() {
  for (const [id, rec] of walk.interior.towers) {
    if (!rec.ti || stripped.has(id)) continue;
    const d = rec.ti.data;
    if (!Object.values(d.plans).some((p) => p && p.solid)) { stripped.add(id); continue; }
    const obj = scene.getObjectByName(`${id}_lod0`);
    if (!obj) continue;
    const n = stripTowerGlb(obj, d);
    stripped.add(id);
    console.info(`gstrip ${id}: ${n} GLB interior triangles removed`);
    requestRender();
  }
}
function setAutoOrbit(on) {
  controls.autoRotate = on;
  $('#btn-orbit').classList.toggle('on', on);
  requestRender();
}
function walkHost() {
  return {
    camera, controls, scene, renderer, canvas: renderer.domElement,
    requestRender, setAutoOrbit,
    // PR-8: compile an object's shaders off the main thread (KHR_parallel_shader_compile) before it is first drawn
    compile: (obj) => renderer.compileAsync(obj, camera, scene),
    quality,
    isCityOn: () => cityVisible,
    setChromeHidden(on) {
      document.body.classList.toggle('walking', on);
      if (fvApi) fvApi.setWalking(on);
      labelRenderer.domElement.style.display = on ? 'none' : '';
    },
  };
}
async function enterWalk() {
  if (PROCEDURAL || !booted || (walk && walk.owns)) return;
  const btn = $('#btn-walk');
  if (!walkLoading) walkLoading = import('./walk/walk.js').then((m) => new m.WalkMode(walkHost()));
  btn.classList.add('busy');
  try { walk = await walkLoading; }
  catch (err) { console.error(err); walkLoading = null; return; }
  finally { btn.classList.remove('busy'); }
  tween = null;
  if (!walkWarm) {
    // PR-8: the walk lights (6-lamp pool, ambient) change every lit material's program: compile them all in parallel
    // behind a veil instead of 30+ s of blocking compiles in the first walk frames (the 8 s long tasks)
    walkWarm = true;
    if (walk.prepare) walk.prepare();
    await warmShaders('Preparing the walk');
  }
  walk.enter();
}
let walkWarm = false, warming = false, veil = null;
async function warmShaders(msg) {
  if (!veil) {
    veil = document.createElement('div');
    veil.id = 'walk-veil';
    Object.assign(veil.style, { position: 'fixed', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(13,12,11,0.72)', color: '#e9e4da', font: '500 15px system-ui, sans-serif', letterSpacing: '0.04em', zIndex: '30', transition: 'opacity .4s' });
    document.body.appendChild(veil);
  }
  veil.textContent = msg + '…';
  veil.style.opacity = '1'; veil.style.pointerEvents = 'auto';
  warming = true;
  const t0 = performance.now();
  try { await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 25000))]); }
  catch (err) { console.warn('precompile', err); }
  warming = false;
  window.__warmMs = Math.round(performance.now() - t0);
  veil.style.opacity = '0'; veil.style.pointerEvents = 'none';
  requestRender();
}
if (PROCEDURAL) { $('#btn-walk').hidden = true; $('.sheet-label.walk').hidden = true; }
$('#btn-walk').onclick = () => { enterWalk(); };

let gesturing = false;
let lastMoveAt = 0;
if (!SHOT) {
  controls.addEventListener('start', () => {
    gesturing = true;
    lastMoveAt = performance.now();
    requestRender();
  });
  controls.addEventListener('end', () => {
    gesturing = false;
    lastMoveAt = performance.now();
    requestRender();
  });
  controls.addEventListener('change', () => {
    lastMoveAt = performance.now();
    requestRender();
  });
}

/**
 * PR-8 auto tier: on the first visit with no pick, time ~2 s of rendered frames once the city is in and settle the tier
 * (median frame > 40 ms: Low; > 22 ms on High: Medium; < 9 ms on Medium (desktop): High). The pixel ratio follows at
 * once; shadow-map size, AO and bloom follow on the next load. Stored, so it runs once per browser.
 */
function autoTier() {
  if (SHOT || params.get('q') || TIERS.includes(qStore.pref) || TIERS.includes(qStore.auto)) return;
  const dts = [];
  let last = performance.now();
  const t0 = last;
  const tick = (t) => {
    dts.push(t - last); last = t;
    requestRender();
    if (t - t0 < 2000 || dts.length < 8) { requestAnimationFrame(tick); return; }
    const s = dts.slice(3).sort((a, b) => a - b), ms = s[s.length >> 1];
    let tier = Q;
    if (ms > 40) tier = 'low';
    else if (ms > 22 && Q === 'high') tier = 'med';
    else if (ms < 9 && Q === 'med') tier = 'high';
    qStore.auto = tier; saveQ();
    window.__autoTier = { ms: Math.round(ms * 10) / 10, tier, from: Q };
    if (tier !== Q) { DPR_CAP = DPR_OF[tier]; window.dispatchEvent(new Event('resize')); }
  };
  requestAnimationFrame(tick);
}
const quality = {
  get: () => ({ pref: TIERS.includes(qStore.pref) ? qStore.pref : 'auto', tier: Q, forced: !!params.get('q') }),
  /** Store the pick and reload (shadow maps, AO and the post chain are built for one tier at load). */
  set: (pref) => {
    if (pref === 'auto') { delete qStore.pref; delete qStore.auto; } else qStore.pref = pref;
    saveQ();
    const u = new URL(location.href); u.searchParams.delete('q');
    location.replace(u.toString());
  },
};

window.addEventListener('resize', () => {
  camera.aspect = W() / H(); camera.updateProjectionMatrix();
  if (!gesturing) dpr = targetDpr();
  renderer.setPixelRatio(dpr);
  renderer.setSize(W(), H());
  composer.setSize(W(), H());
  labelRenderer.setSize(W(), H());
  requestRender();
});

// ---------------- loop ----------------
const clock = new THREE.Timer();
let acc = 0, frames = 0;
let booted = false, dirty = true, shadowDirty = true;
let queued = false;
let viewMoving = false;
let shadowWait = false;
let shadowTimer = 0;
let rafId = 0;
function markShadows() { shadowDirty = true; requestRender(); }
function scheduleShadows() {
  shadowWait = true;
  clearTimeout(shadowTimer);
  shadowTimer = setTimeout(flushShadows, 250);
}
function flushShadows() {
  shadowTimer = 0;
  if (!shadowWait) return;
  const sinceMove = performance.now() - lastMoveAt;
  if (sinceMove < 400) {
    shadowTimer = setTimeout(flushShadows, 400 - sinceMove);
    return;
  }
  shadowWait = false;
  markShadows();
}
function enqueue() {
  if (!booted || document.hidden || queued) return;
  queued = true;
  let ran = false;
  const fire = (t) => {
    if (ran || fireId !== rafId) return;
    ran = true;
    rafId = 0;
    loop(t || performance.now());
  };
  const fireId = requestAnimationFrame(fire);
  rafId = fireId;
}
function requestRender() {
  dirty = true;
  enqueue();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    queued = false;
    return;
  }
  requestRender();
});
const trafficOn = () => !!(traffic && cityVisible && !SHOT && params.get('traffic') !== '0');
const FRAME_MS = 1000 / 30;
let lastDraw = 0;
let trafficDt = 0;
function stats() {
  const info = renderer.info;
  window.__stats = { tris: info.render.triangles, calls: info.render.calls, fps: 1000 / Math.max(1, acc), dpr, tier: Q };
  const el = $('#stats');
  if (el) el.textContent = `${window.__stats.fps.toFixed(0)} fps · ${(info.render.triangles / 1e6).toFixed(2)}M tris · ${info.render.calls} calls · dpr ${dpr.toFixed(2)}`;
}
function loop(now) {
  queued = false;
  if (document.hidden) return;
  clock.update(); const rawDt = clock.getDelta(); const dt = Math.min(rawDt, 0.1);
  // camera flights advance on wall time (capped at 0.5 s) so they keep their intended duration on slow frames
  const camDt = Math.min(rawDt, 0.5);
  U.uTime.value += dt;
  let moving = false;
  const walking = !!(walk && walk.owns);
  if (walking && walk.update(dt)) moving = true;
  if (tour && tour.playing && tour.update(camDt)) { tween = null; moving = true; }
  if (hero) {
    hero.t = Math.min(1, hero.t + camDt / 2.5);
    const e = 1 - Math.pow(1 - hero.t, 3);
    camera.position.lerpVectors(hero.from.pos, hero.to.pos, e);
    controls.target.lerpVectors(hero.from.tgt, hero.to.tgt, e);
    if (hero.t >= 1) hero = null;
    moving = true;
  }
  if (tween) {
    tween.t = Math.min(1, tween.t + camDt / (tween.dur || 1.6));
    const e = tween.t < 0.5 ? 4 * tween.t ** 3 : 1 - (-2 * tween.t + 2) ** 3 / 2;
    camera.position.lerpVectors(tween.from.pos, tween.to.pos, e);
    controls.target.lerpVectors(tween.from.tgt, tween.to.tgt, e);
    camera.fov = THREE.MathUtils.lerp(tween.from.fov, tween.to.fov, e); camera.updateProjectionMatrix();
    if (tween.t >= 1) tween = null;
    moving = true;
  }
  const ctrl = walking ? false : controls.update(dt);
  if (!walking && camera.position.y < 1.2) { camera.position.y = 1.2; moving = true; }
  if (scene.fog && scene.fog.isFogExp2) {
    const far = camera.position.distanceTo(focus);
    const orbitFog = MODES[mode].fogD * (far > 900 ? 0.22 : 1);
    const mix = walk ? walk.fogMix : 0, ind = walk ? walk.indoorLook : 0;
    const walkFog = Math.max(MODES[mode].fogD, WALK_FOG_OUT) * (1 - (1 - WALK_FOG_IN) * ind);
    scene.fog.density = orbitFog + (walkFog - orbitFog) * mix;
    if (walk || aoWalk) walkLook(mix, ind);
  }
  const orbit = !!controls.autoRotate;
  viewMoving = moving || gesturing || (!orbit && !!ctrl);
  if (viewMoving) lastMoveAt = performance.now();
  trackShadow();
  if (walk && walk.active && walk.interior && ++stripTick % 30 === 0) stripSolidGlb();
  if (realApi) { realApi.setFocus(walk && walk.active ? walkFocus() : undefined); realApi.update(camera, { interacting: gesturing, moving: moving || !!ctrl || orbit }); }
  if (shadowWait && viewMoving) {
    if (shadowTimer) { clearTimeout(shadowTimer); shadowTimer = 0; }
  } else if (shadowWait && !viewMoving && !shadowTimer) {
    shadowTimer = setTimeout(flushShadows, 250);
  }
  const cars = trafficOn();
  if (cars) trafficDt += dt; else trafficDt = 0;
  const live = moving || ctrl || cars || orbit || dirty || gesturing;
  if (M && live) { M.water.normalMap.offset.x += dt * 0.01; M.water.normalMap.offset.y += dt * 0.006; }
  const sinceDraw = (now || performance.now()) - lastDraw;
  const steadyTraffic = cars && !moving && !ctrl && !orbit && !gesturing && !dirty;
  if (!document.hidden && !warming && live && !(steadyTraffic && sinceDraw < FRAME_MS - 4)) {
    if (cars) { traffic.update(trafficDt); trafficDt = 0; }
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    renderer.info.reset();
    renderer.info.autoReset = false;
    if (params.get('post') === '0') { renderer.toneMapping = THREE.AgXToneMapping; renderer.render(scene, camera); } else composer.render(dt);
    labelRenderer.render(scene, camera);
    if (pins) pins.update(camera);
    lastDraw = now || performance.now();
    acc = acc * 0.9 + dt * 1000 * 0.1;
    dirty = false;
    window.__frames = ++frames;
    if (frames % 30 === 0) stats();
  }
  const keep = moving || ctrl || cars || orbit || dirty || gesturing || tween || (walking && walk.busy);
  if (keep) enqueue();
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
const hdrPromise = (async () => {
  try {
    const buf = await fetchArrayBuffer('textures/kloofendal_43d_clear_puresky_1k.hdr', { priority: 0 });
    const tex = hdrTexture(buf);
    scene.environmentRotation.y = alignHdri(tex);
    const rt = pmrem.fromEquirectangular(tex);
    tex.dispose();
    hdriEnv = rt.texture;
    if (mode === 'day') { scene.environment = modeEnv = hdriEnv; scene.background = null; }
    requestRender();
    return hdriEnv;
  } catch (err) { console.warn('hdri', err); return null; }
})();

if (!PROCEDURAL) {
  fetchArrayBuffer('models/seven/site_far.glb', { priority: 0 });
  for (const id of ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']) {
    fetchArrayBuffer(`models/seven/towers/${id}_lod1.glb`, { priority: 1 });
  }
  fetchArrayBuffer('models/seven/podium.glb', { priority: 1 });
  fetchArrayBuffer('models/seven/bridges.glb', { priority: 1 });
}

(async () => {
  try { await build(); }
  catch (err) {
    console.error(err);
    setLoad(1, 'Model failed to load');
    return;
  }
  const wantMode = (params.get('mode') || 'day').toLowerCase();
  applyMode(MODES[wantMode] ? wantMode : 'day');
  const wantView = (params.get('view') || 'aerial').toLowerCase();
  goView(VIEWS[wantView] ? wantView : 'aerial', true);
  setLabels(labelsOn);
  const deepTower = towerIdOf(params.get('tower'));
  const deepFloor = parseInt(params.get('floor') || '', 10);
  const deep = deepTower ? { id: deepTower, floor: Number.isFinite(deepFloor) ? deepFloor : 6, balcony: params.get('balcony') === '1' } : null;
  const wantTour = params.get('tour') === '1';
  setupSales({ deep, wantTour });
  if (params.get('orbit') === '1') { controls.autoRotate = true; $('#btn-orbit').classList.add('on'); }
  // Loader tracks asset readiness. Shader warmup runs while it fades out.
  setLoad(1, 'Ready');
  $('#loader').classList.add('done');
  if (!SHOT || params.get('ui') === '1') $('#ui').classList.remove('hidden');
  try {
    await Promise.race([
      renderer.compileAsync(scene, camera),
      new Promise((r) => setTimeout(r, 8000)),
    ]);
  } catch (err) { console.warn('compile', err); }
  markShadows();
  booted = true;
  requestRender();
  if (realApi) realApi.arm();
  if (realApi && (!SHOT || params.get('fv') === '1')) startFloorViewer();
  window.__app = { scene, camera, controls, renderer, goView, applyMode, VIEWS, procedural: PROCEDURAL, quality: Q };
  try { await hdrPromise; } catch { /* procedural sky remains until the HDRI arrives */ }
  if (realApi) {
    try { await realApi.complete; }
    catch (err) { console.error(err); }
  }
  let n = 0;
  const chk = () => {
    requestRender();
    if (++n > 3) {
      document.body.dataset.ready = '1';
      stats();
      autoTier();
    } else requestAnimationFrame(chk);
  };
  requestAnimationFrame(chk);
})();

// ---------------- sales & marketing (PR-1) ----------------
let salesStarted = false;
function setupSales({ deep, wantTour }) {
  if (salesStarted || PROCEDURAL) return;
  salesStarted = true;
  // satellite ground: lazy, after first paint
  import('./site.js').then((m) => {
    satGround = m.addSatelliteGround(scene, { url: assetUrl('textures/karachi-sat.webp'), onLoad: () => {
      // the ground beyond the satellite disc takes the imagery's average tone so the radial fade has no colour step
      if (fieldMat && !fieldMat.userData.satTint) {
        fieldMat.userData.satTint = true;
        // unlit: the satellite disc is an unlit shader, so a lit field would read lighter and draw a pale band at the fade
        const plain = new THREE.MeshBasicMaterial({ color: '#8a8474' });
        plain.onBeforeCompile = fieldMat.onBeforeCompile;
        plain.customProgramCacheKey = () => 'fieldPlain';
        grassField.material = fieldMat = plain;
      }
      requestRender();
    } });
    satGround.setNight(MODES[mode].night);
    satGround.setCity(cityVisible);
  }).catch((err) => console.warn('satellite', err));

  pins = createPins({
    scene, camera, controls, requestRender,
    flyTo: (pos, tgt, fov) => { if (tour && tour.active) tour.exit(false); flyTo(pos, tgt, fov, { dur: 2.0 }); },
    isWalking: () => !!(walk && (walk.active || walk.owns)),
    onPick: () => { hero = null; },
  });
  const pinsBtn = $('#btn-pins');
  const setPins = (on) => { pins.setOn(on); if (pinsBtn) { pinsBtn.classList.toggle('on', on); pinsBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); } };
  setPins(params.get('pins') !== '0');
  if (pinsBtn) pinsBtn.onclick = () => setPins(!pins.isOn());

  const tourBtn = $('#btn-tour');
  tour = createTour({
    camera, controls, canvas: renderer.domElement, requestRender,
    applyMode: (n) => applyMode(n), getMode: () => mode,
    onStart: () => { hero = null; tween = null; controls.autoRotate = false; $('#btn-orbit').classList.remove('on'); if (tourBtn) tourBtn.classList.add('on'); if (fvApi && fvApi.balcony) fvApi.leaveBalcony(false); document.querySelector('.fv-back')?.classList.remove('on'); pins.hideCard(); },
    onEnd: () => { if (tourBtn) tourBtn.classList.remove('on'); },
  });
  window.__tour = tour;
  if (tourBtn) tourBtn.onclick = () => {
    if (!tour.active) tour.start(0); else tour.exit(true);
    tourBtn.classList.toggle('on', tour.active);
    if (tour.active && window.matchMedia('(max-width: 768px)').matches) $('#sheet-close')?.click();
  };

  // deep link: tower + floor
  if (deep) {
    if (fvApi) applyDeepFloor(deep); else pendingDeep = deep;
  }
  if (wantTour) {
    setTimeout(() => { if (tour && !tour.active) tour.start(0); }, 900);
  } else if (!deep && !SHOT && params.get('intro') !== '0' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // gentle hero glide into the opening view
    const to = { pos: camera.position.clone(), tgt: controls.target.clone() };
    const dir = to.pos.clone().sub(to.tgt);
    const from = { pos: to.tgt.clone().add(dir.multiplyScalar(1.16)).add(new THREE.Vector3(0, 26, 0)), tgt: to.tgt.clone() };
    camera.position.copy(from.pos);
    hero = { t: 0, from, to };
    const cancel = () => { hero = null; };
    renderer.domElement.addEventListener('pointerdown', cancel, { once: true });
    renderer.domElement.addEventListener('wheel', cancel, { once: true, passive: true });
    requestRender();
  }
}
