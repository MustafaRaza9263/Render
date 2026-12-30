import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { fastConnection, fetchArrayBuffer } from './net.js';
import { FX } from './progress.js';

// Exterior shells exported from the architect model, already baked into the
// web/site frame (metres, Y-up). See public/models/seven/manifest.json.
// Normals are authored (smooth on curves, split on hard edges). Do not call
// computeVertexNormals — that would throw the split away.

const BASE = `${import.meta.env.BASE_URL}models/seven/`;

// User labels. T1 is the cut-corner tower (GLB tower 2); T2 is the rectangular
// tower by the main road (GLB tower 1). Centres from manifest v2.
export const REAL_TOWERS = [
  { id: 'T1', x: 8.32, z: 46.57, angle: 0 },
  { id: 'T2', x: -50.53, z: 39.25, angle: 0 },
  { id: 'T3', x: -35.83, z: -15.92, angle: 31.26 },
  { id: 'T4', x: 30.91, z: 24.6, angle: 31.26 },
  { id: 'T5', x: -39.14, z: -58.46, angle: 31.26 },
  { id: 'T6', x: 15.83, z: -24.94, angle: 31.26 },
  { id: 'T7', x: 71.22, z: 8.53, angle: 31.26 },
];

// Axis-aligned bounds of podium + towers, with a small pad so context
// buildings and trees are not planted through the facades.
export const REAL_FOOTPRINT = { minX: -74, maxX: 116, minZ: -97, maxZ: 120 };

export const COMPOUND_CENTER = new THREE.Vector3(20.2, 48, -7.2);

const LOD_Y = 64;
// Aerial is ~340–430 m from the towers and CAM02 ~290–380 m, so both sit on
// lod1. PR-8: lod0 only within 160 m of a tower's mid-height in the orbit views, so the far side of the compound stays on
// lod1 from the courtyard / street / rear views (the compound is ~170 m across: at 270 m every tower was lod0). In Walk
// mode setFocus() takes over: only the walker's own tower (or the one they stand by) is lod0. site_far
// replaces the compound once the camera leaves the neighbourhood.
const LOD1_DISTANCE = 160;
// Start the lod0 download before the swap so the high detail is ready on arrival.
const LOD0_FETCH = 350;
const FAR_DISTANCE = 2400;
const CLOSE_VIEWS = new Set(['rear', 'street', 'courtyard', 'bridge']);

// PR-8: flat ground finishes (courts, jogging track) cast nothing visible either
const NO_CAST = new Set(['glass', 'balcony_glass_rail', 'water_pool', 'planter_green', 'solar', 'podium_court_green', 'podium_court_red', 'jogging_pink', 'gold_logo']);
const SMALL_CAST = 1.2;   // PR-8: m, GLB pieces with a smaller bounding radius (fittings, small props) do not cast

function nextFrame() {
  return new Promise((r) => requestAnimationFrame(() => r()));
}

// The flat planting patches on the Connect (floor 20) decks lie at the deck level, coplanar with the GLB deck and the
// walk-mode floor finish (+2 cm): lift them CONNECT_PLANT_LIFT so they read as a bed on the floor instead of z-fighting.
const CONNECT_Y = [73.9, 74.4];
const CONNECT_PLANT_LIFT = 0.035;
const _bb = new THREE.Box3();

function dress(root, lib) {
  const doomed = new Set();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const swap = (mat) => {
      if (!mat) return mat;
      const repl = lib[mat.name];
      if (!repl) {
        console.warn('unmapped glb material', mat.name);
        return mat;
      }
      doomed.add(mat);
      return repl;
    };
    obj.material = Array.isArray(obj.material) ? obj.material.map(swap) : swap(obj.material);
    const matName = (Array.isArray(obj.material) ? obj.material[0] : obj.material)?.name || '';
    const proxy = (obj.name || '').startsWith('inst|') || (obj.name || '').startsWith('vegetation');
    if ((obj.name || '').startsWith('vegetation')) obj.visible = false;
    if (matName === 'planter_green' && !proxy && obj.geometry) {
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      _bb.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
      if (_bb.min.y > CONNECT_Y[0] && _bb.max.y < CONNECT_Y[1]) { obj.position.y += CONNECT_PLANT_LIFT; obj.updateMatrix(); }
    }
    let small = false;
    if (obj.geometry && !obj.isInstancedMesh) { if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere(); small = obj.geometry.boundingSphere.radius < SMALL_CAST; }
    obj.castShadow = !proxy && !small && !NO_CAST.has(matName);
    obj.receiveShadow = matName !== 'balcony_glass_rail';
  });
  for (const mat of doomed) mat.dispose();
}

/**
 * Load the real exterior. `firstPaint` resolves once site_far, lod1 towers,
 * podium and bridges are in the scene — never waits on lod0. `complete`
 * resolves once lod0 required by the URL view is attached (immediately for
 * distant views). `noteView` / `update` fetch a tower's lod0 when a close
 * view is chosen or the camera comes within LOD0_FETCH metres. lod0 parses
 * one tower per idle callback. Background prefetch starts after about 3s of
 * idle time and waits while the user is interacting or the camera is moving.
 * Towers inside the lod switch distance keep their place at the front of that
 * queue. lod1 stays visible until that mesh is attached.
 */
export function loadRealCompound(scene, M, { onProgress = () => {}, onShadow = () => {}, mobile = false, lod0Allowed = !mobile, requestRender = () => {} } = {}) {
  const lib = M.real;
  const farLib = M.realFar || lib;
  const api = {
    towers: REAL_TOWERS,
    footprint: REAL_FOOTPRINT,
    center: COMPOUND_CENTER,
    update() {},
    noteView() {},
    arm() {},
    firstPaint: null,
    complete: null,
    detailReady: null,
  };
  let resolveDetail = () => {};
  api.detailReady = new Promise((resolve) => { resolveDetail = resolve; });
  let resolveFirst = () => {};
  let rejectFirst = () => {};
  api.firstPaint = new Promise((resolve, reject) => { resolveFirst = resolve; rejectFirst = reject; });
  let resolveComplete = () => {};
  api.complete = new Promise((resolve) => { resolveComplete = resolve; });

  const root = new THREE.Group();
  root.name = 'RealCompound';
  scene.add(root);

  let detail = null;
  let farRoot = null;
  const lods = {};
  const lod0Jobs = new Map();
  const lod0Queue = [];
  let armed = false;
  let lastCamera = null;
  let gltfLoader = null;
  let shellPromise = null;
  let interacting = false;
  let cameraMoving = false;
  let lastActivity = 0;
  let lod0Scheduled = false;
  let lod0Retry = 0;
  let bgTimer = 0;
  const camPos = new THREE.Vector3();
  let seenCam = false;

  const towerById = Object.fromEntries(REAL_TOWERS.map((t) => [t.id, t]));

  // PR-8: Walk-mode focus. undefined = distance-based LOD (orbit views); a tower id or null = Walk mode: that tower on
  // lod0, every other tower on lod1 whatever the distance.
  let focus;
  function setLevel(lod, k) {
    if (lod.getCurrentLevel() === k) return false;
    lod.levels.forEach((l, i) => { l.object.visible = i === k; });
    lod._currentLevel = k;
    return true;
  }
  function refreshLod(camera) {
    if (!camera) return;
    for (const [id, lod] of Object.entries(lods)) {
      if (lod.levels.length < 2) continue;
      if (focus !== undefined) {
        // levels are sorted by distance: 0 = lod0 (distance 0), 1 = lod1
        if (setLevel(lod, id === focus ? 0 : 1)) onShadow();
        continue;
      }
      const before = lod.getCurrentLevel();
      lod.update(camera);
      if (lod.getCurrentLevel() !== before) onShadow();
    }
  }

  function attachLod0(id, near) {
    const t = towerById[id];
    const lod = lods[id];
    if (!t || !lod) return;
    if ([...lod.children].some((c) => c.name === `${id}_lod0`)) return;
    near.position.set(-t.x, -LOD_Y, -t.z);
    near.name = `${id}_lod0`;
    lod.autoUpdate = false;
    lod.addLevel(near, 0);
    if (lastCamera) refreshLod(lastCamera);
    else near.visible = false;
    onShadow();
  }

  function onIdle(fn, timeout) {
    const ric = window.requestIdleCallback;
    if (typeof ric === 'function') ric(() => fn(), { timeout });
    else setTimeout(fn, 48);
  }

  function lod0Deferred(job) {
    if (job.near) return false;
    if (interacting || cameraMoving) return true;
    return job.priority >= 3 && performance.now() - lastActivity < 3000;
  }

  function lod0Rank(job) {
    const base = (job.near ? 0 : 10) + job.priority;
    const t = towerById[job.id];
    if (!seenCam || !t) return base;
    // Closest tower first within the same band (distance / 1000 stays below 1).
    return base + Math.min(0.999, Math.hypot(camPos.x - t.x, camPos.z - t.z) / 1000);
  }

  function pickLod0() {
    let best = null;
    for (const job of lod0Queue) {
      if (job.done || job.parsing || !job.ready || lod0Deferred(job)) continue;
      if (!best || lod0Rank(job) < lod0Rank(best)) best = job;
    }
    return best;
  }

  function settleLod0(job, err) {
    job.done = true;
    const i = lod0Queue.indexOf(job);
    if (i >= 0) lod0Queue.splice(i, 1);
    if (err) {
      console.warn('lod0', job.id, err);
      lod0Jobs.delete(job.id);
    }
    job.resolve();
  }

  // GLTFLoader.parse finishes on a promise, after a synchronous JSON/binary read.
  // Hold the queue until that callback so the next tower waits for a new idle slot.
  let lod0Busy = false;

  function finishLod0(job, err, gltf) {
    if (job.done) return;
    try {
      if (err) throw err;
      dress(gltf.scene, lib);
      attachLod0(job.id, gltf.scene);
      settleLod0(job);
    } catch (fail) {
      settleLod0(job, fail);
    }
    lod0Busy = false;
    pumpLod0();
  }

  function pumpLod0() {
    if (lod0Scheduled || lod0Busy) return;
    if (!pickLod0()) {
      if (lod0Queue.some((job) => !job.done) && !lod0Retry) {
        lod0Retry = setTimeout(() => { lod0Retry = 0; pumpLod0(); }, 200);
      }
      return;
    }
    if (lod0Retry) { clearTimeout(lod0Retry); lod0Retry = 0; }
    lod0Scheduled = true;
    onIdle(() => {
      lod0Scheduled = false;
      if (lod0Busy) return;
      const job = pickLod0();
      if (!job || !gltfLoader || !lods[job.id]) {
        pumpLod0();
        return;
      }
      if (job.fetchError) {
        settleLod0(job, job.fetchError);
        pumpLod0();
        return;
      }
      lod0Busy = true;
      job.parsing = true;
      try {
        gltfLoader.parse(
          job.buf,
          `${BASE}towers/`,
          (gltf) => finishLod0(job, null, gltf),
          (err) => finishLod0(job, err || new Error('lod0 parse failed')),
        );
      } catch (err) {
        finishLod0(job, err);
      }
    }, 250);
  }

  function ensureLod0(ids, priority = 2, near = false) {
    if (!lod0Allowed) return Promise.resolve();
    const pending = [];
    for (const id of ids) {
      if (!towerById[id]) continue;
      let job = lod0Jobs.get(id);
      if (!job) {
        let resolve;
        const promise = new Promise((res) => { resolve = res; });
        job = { id, priority, near: !!near, promise, resolve, done: false, ready: false, buf: null, fetchError: null };
        lod0Jobs.set(id, job);
        lod0Queue.push(job);
        fetchArrayBuffer(`models/seven/towers/${id}_lod0.glb`, { priority }).then(
          (buf) => { job.buf = buf; job.ready = true; },
          (err) => { job.fetchError = err; job.ready = true; },
        ).then(() => pumpLod0());
      } else {
        if (near) job.near = true;
        if (priority < job.priority) job.priority = priority;
      }
      pending.push(job.promise);
    }
    pumpLod0();
    return Promise.all(pending);
  }

  function scheduleBackground() {
    if (!lod0Allowed || !fastConnection()) return;
    clearTimeout(bgTimer);
    bgTimer = setTimeout(runBackground, 3000);
  }

  function runBackground() {
    bgTimer = 0;
    if (!lod0Allowed || !armed || !fastConnection() || focus !== undefined) return;   // PR-8: no background lod0 parsing while walking
    const idleFor = performance.now() - lastActivity;
    if (interacting || cameraMoving || idleFor < 3000) {
      bgTimer = setTimeout(runBackground, Math.max(200, 3000 - idleFor));
      return;
    }
    const rest = REAL_TOWERS.map((t) => t.id).filter((id) => !lod0Jobs.has(id));
    if (rest.length) ensureLod0(rest, 3, false);
  }

  /** PR-8: Walk mode: only tower `id` (or none: null) gets lod0; undefined restores the distance-based LOD. */
  api.setFocus = (id) => {
    if (focus === id) return;
    const was = focus;
    focus = id;
    if (id) ensureLod0([id], 1, true);
    if (id === undefined && was !== undefined) scheduleBackground();
    if (lastCamera) refreshLod(lastCamera);
  };

  api.noteView = (name) => {
    if (CLOSE_VIEWS.has(name)) ensureLod0(REAL_TOWERS.map((t) => t.id), 2, false);
  };

  api.update = (camera, activity) => {
    lastCamera = camera;
    const moved = seenCam && camPos.distanceToSquared(camera.position) > 1e-4;
    camPos.copy(camera.position);
    seenCam = true;
    interacting = !!(activity && activity.interacting);
    cameraMoving = !!(activity && activity.moving) || moved;
    if (interacting || cameraMoving) lastActivity = performance.now();
    if (detail && farRoot) {
      const far = camera.position.distanceTo(COMPOUND_CENTER) > FAR_DISTANCE;
      if (FX.uRevealOn.value > 0.5) {
        // keep the light shell under the dissolving detail until the cross-fade ends
      } else if (detail.visible === far || farRoot.visible !== far) {
        detail.visible = !far;
        farRoot.visible = far;
        onShadow();
      }
    }
    refreshLod(camera);
    if (!lod0Allowed || !armed || !detail || focus !== undefined) return;   // PR-8: Walk mode fetches only the focus tower's lod0
    const near = [];
    const soon = [];
    const switchD = LOD1_DISTANCE * LOD1_DISTANCE;
    const fetchD = LOD0_FETCH * LOD0_FETCH;
    for (const t of REAL_TOWERS) {
      const dx = camera.position.x - t.x;
      const dy = camera.position.y - LOD_Y;
      const dz = camera.position.z - t.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < switchD) near.push(t.id);
      else if (d2 < fetchD) soon.push(t.id);
    }
    if (near.length) ensureLod0(near, 1, true);
    if (soon.length) ensureLod0(soon, 2, false);
    else if (!interacting && !cameraMoving) pumpLod0();
  };

  api.arm = () => {
    armed = true;
    lastActivity = performance.now();
    if (lastCamera) api.update(lastCamera);
    scheduleBackground();
  };


  /** Dither-dissolve the podium/bridges and then each tower's lod1 in, staggered, ~0.6 s each. */
  function revealDetail(done) {
    const groups = [];
    const base = detail.getObjectByName('podium') ? [detail.getObjectByName('podium'), detail.getObjectByName('bridges')].filter(Boolean) : [];
    if (base.length) groups.push(base);
    for (const t of REAL_TOWERS) if (lods[t.id]) groups.push([lods[t.id]]);
    if (!groups.length) { done(); return; }
    const DUR = 600;
    const STEP = mobile ? 110 : 140;
    for (const g of groups) for (const o of g) o.userData.reveal = 0;
    FX.uRevealOn.value = 1;
    const t0 = performance.now();
    const ease = (x) => x * x * (3 - 2 * x);
    const tick = () => {
      const now = performance.now();
      let allDone = true;
      groups.forEach((g, i) => {
        const k = Math.min(1, Math.max(0, (now - t0 - i * STEP) / DUR));
        if (k < 1) allDone = false;
        const v = ease(k);
        for (const o of g) o.userData.reveal = v;
      });
      requestRender();
      if (!allDone) { requestAnimationFrame(tick); return; }
      for (const g of groups) for (const o of g) delete o.userData.reveal;
      done();
    };
    requestAnimationFrame(tick);
  }


  /** Light sweep up the light shell while the detailed models stream in. */
  let shimmerRaf = 0;
  function startShimmer() {
    const t0 = performance.now();
    const tick = () => {
      shimmerRaf = 0;
      if (FX.uShimmer.value < 0 && detail && FX.uRevealOn.value < 0.5 && !farRoot.visible) return;
      if (detail && FX.uRevealOn.value < 0.5 && !farRoot.visible) { FX.uShimmer.value = 0; return; }
      FX.uShimmer.value = Math.max(0.001, (performance.now() - t0) / 1000);
      requestRender();
      shimmerRaf = requestAnimationFrame(tick);
    };
    shimmerRaf = requestAnimationFrame(tick);
  }

  shellPromise = (async () => {
    if (!MeshoptDecoder.supported) throw new Error('Meshopt decoder is not supported in this browser');
    await MeshoptDecoder.ready;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    gltfLoader = loader;
    const parse = (buffer, path) => new Promise((resolve, reject) => loader.parse(buffer, path, resolve, reject));

    onProgress(0.15, 'Loading the site');
    const farBufP = fetchArrayBuffer('models/seven/site_far.glb', { priority: 0 });
    const farGltf = await parse(await farBufP, BASE);
    dress(farGltf.scene, farLib);
    farGltf.scene.name = 'site_far';
    farRoot = farGltf.scene;
    root.add(farRoot);
    farRoot.visible = true;
    startShimmer();
    onProgress(1, 'Scene ready');
    onShadow();
    resolveFirst();
    await nextFrame();

    // Stream podium, bridges, and LOD1 towers after first paint so the map is interactive immediately
    const midRels = ['podium.glb', 'bridges.glb', ...REAL_TOWERS.map((t) => `towers/${t.id}_lod1.glb`)];
    const midBuf = {};
    await Promise.all(midRels.map(async (rel) => {
      midBuf[rel] = await fetchArrayBuffer(`models/seven/${rel}`, { priority: 1 });
    }));

    const mid = {};
    for (let i = 0; i < midRels.length; i++) {
      const rel = midRels[i];
      mid[rel] = await parse(midBuf[rel], BASE + rel.replace(/[^/]+$/, ''));
      await nextFrame();
    }

    detail = new THREE.Group();
    detail.name = 'RealDetail';
    const podium = mid['podium.glb'].scene;
    dress(podium, lib);
    podium.name = 'podium';
    const bridges = mid['bridges.glb'].scene;
    dress(bridges, lib);
    bridges.name = 'bridges';
    detail.add(podium, bridges);

    for (const t of REAL_TOWERS) {
      const lod = new THREE.LOD();
      lod.name = t.id;
      lod.autoUpdate = false;
      lod.position.set(t.x, LOD_Y, t.z);
      const midScene = mid[`towers/${t.id}_lod1.glb`].scene;
      dress(midScene, lib);
      midScene.position.set(-t.x, -LOD_Y, -t.z);
      midScene.name = `${t.id}_lod1`;
      lod.addLevel(midScene, lod0Allowed ? LOD1_DISTANCE : 0);
      detail.add(lod);
      lods[t.id] = lod;
    }
    root.add(detail);
    detail.visible = true;
    if (lastCamera) api.update(lastCamera);
    // Cross-fade the detailed podium + towers in over the light site_far shell, tower by tower (dither dissolve).
    revealDetail(() => {
      farRoot.visible = false;
      FX.uRevealOn.value = 0;
      FX.uShimmer.value = 0;
      onShadow();
      requestRender();
      resolveDetail();
    });
  })().then(() => {
    const initial = new URLSearchParams(location.search).get('view') || 'aerial';
    if (lod0Allowed && CLOSE_VIEWS.has(initial)) {
      ensureLod0(REAL_TOWERS.map((t) => t.id), 2).then(() => resolveComplete());
    } else {
      resolveComplete();
    }
  }).catch((err) => {
    rejectFirst(err);
    resolveComplete();
    resolveDetail();
  });

  return api;
}
