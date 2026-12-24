// True Upward-Looking Courtyard & Inside-The-Connect@20F Three.js Camera Engine.
// Reuses the already-loaded Three.js scene + walkRenderer with ZERO extra GLB loading and 0 ms model switch cost.
// Solves Mapbox GL JS's hard 85-degree downward pitch clamp so viewers can stand inside the landscaped courtyard
// and look dramatically UP at all 7 soaring 35-storey towers and The Connect @ 20F skybridge overhead.
import * as THREE from 'three';

// Curated upward-looking vantage points verified against public/models/seven/interior/podium.bin
export const COURTYARD_SPOTS = {
  atrium: {
    label: 'Central Courtyard',
    pos: new THREE.Vector3(-14.0, 29.8, 12.0),
    yaw: 0.52,       // looking across the landscaped podium courtyard toward Alpha, Cove & Nexus
    pitch: 0.54,     // +31 deg UPWARD look-up at the 35-storey towers & Connect @ 20F!
    fov: 60,
  },
  terrace: {
    label: 'East Garden',
    pos: new THREE.Vector3(16.0, 29.8, 6.0),
    yaw: -0.82,      // looking back across the courtyard toward Imperial, Oasis, Elite & Harmony
    pitch: 0.50,     // +29 deg UPWARD look-up!
    fov: 58,
  },
};

// Verified 3D tower top/mid anchor points (REAL_TOWERS from src/real.js) — strictly named, never T1-T7
export const TOWER_CALLOUTS_3D = [
  { name: 'Elite',    sub: '4 Bed Residences',   pos: new THREE.Vector3(8.32, 96, 46.57) },
  { name: 'Oasis',    sub: '4 & 5 Bed Suites',   pos: new THREE.Vector3(-50.53, 96, 39.25) },
  { name: 'Imperial', sub: '2 Bed Residences',   pos: new THREE.Vector3(-35.83, 96, -15.92) },
  { name: 'Alpha',    sub: '2 Bed Residences',   pos: new THREE.Vector3(30.91, 96, 24.6) },
  { name: 'Harmony',  sub: '3 Bed Residences',   pos: new THREE.Vector3(-39.14, 96, -58.46) },
  { name: 'Cove',     sub: '3 Bed Residences',   pos: new THREE.Vector3(15.83, 96, -24.94) },
  { name: 'Nexus',    sub: '3 & 6 Bed Suites',   pos: new THREE.Vector3(71.22, 96, 8.53) },
];

// Verified Connect @ 20F amenity callouts along the 74.08 m skybridge network
export const CONNECT_CALLOUTS_3D = [
  { name: 'Infinity Sky Pool',       sub: 'The Connect · 20F', pos: new THREE.Vector3(-25.5, 76.8, 56.5) },
  { name: 'Fitness & Wellness Club', sub: 'The Connect · 20F', pos: new THREE.Vector3(-36.5, 76.8, 8.0) },
  { name: 'Sky Lounges',             sub: 'The Connect · 20F', pos: new THREE.Vector3(16.0, 76.8, -18.5) },
  { name: 'Rooftop Gardens',         sub: 'The Connect · 20F', pos: new THREE.Vector3(32.0, 76.8, 38.0) },
];

const CSS = `
.cy-hud{position:fixed;left:50%;bottom:24px;z-index:12;transform:translate3d(-50%,16px,0);
  display:flex;align-items:center;gap:8px;padding:7px 10px 7px 14px;border-radius:999px;
  background:rgba(12,11,9,.72);-webkit-backdrop-filter:blur(20px) saturate(1.5);backdrop-filter:blur(20px) saturate(1.5);
  border:1px solid rgba(216,181,108,.34);box-shadow:0 14px 36px rgba(0,0,0,.44);
  color:#f6efe2;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;
  opacity:0;pointer-events:none;transition:opacity .45s ease,transform .45s cubic-bezier(.22,1,.36,1)}
.cy-hud.on{opacity:1;pointer-events:auto;transform:translate3d(-50%,0,0)}
.cy-dot{width:7px;height:7px;border-radius:50%;background:#e5c378;box-shadow:0 0 10px rgba(229,195,120,.85);flex:none}
.cy-hint{font:500 11.5px/1 inherit;letter-spacing:.03em;color:rgba(246,239,226,.82);white-space:nowrap}
.cy-sep{width:1px;height:16px;background:rgba(255,255,255,.14);margin:0 2px}
.cy-btn{height:28px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,.12);
  background:rgba(255,255,255,.06);color:#f6efe2;font:500 11px/1 inherit;letter-spacing:.04em;cursor:pointer;
  transition:background .2s,border-color .2s,color .2s}
.cy-btn:hover{background:rgba(216,181,108,.2);border-color:rgba(216,181,108,.55)}
.cy-btn.on{background:rgba(216,181,108,.24);border-color:rgba(216,181,108,.7);color:#f8e6bd}
.cy-btn.exit{color:rgba(246,239,226,.72)}

/* Crisp minimal 3D-projected editorial callout pins (used in Courtyard & Connect @ 20F shots) */
.cy-pins{position:fixed;inset:0;z-index:11;pointer-events:none;overflow:hidden;opacity:0;transition:opacity .45s ease}
.cy-pins.on{opacity:1}
.cy-pin{position:absolute;left:0;top:0;will-change:transform,opacity;display:flex;flex-direction:column;align-items:center;
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;pointer-events:none}
.cy-pin-tag{padding:5px 11px;border-radius:6px;background:rgba(12,11,9,.68);
  -webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);
  border:1px solid rgba(216,181,108,.48);box-shadow:0 8px 22px rgba(0,0,0,.38);
  text-align:center;white-space:nowrap}
.cy-pin-name{font:600 10.5px/1.15 inherit;letter-spacing:.14em;text-transform:uppercase;color:#fbf4e4}
.cy-pin-sub{margin-top:2px;font:400 9.5px/1.1 inherit;letter-spacing:.04em;color:rgba(229,195,120,.88)}
.cy-pin-stem{width:1px;height:22px;background:linear-gradient(180deg,rgba(229,195,120,.85),rgba(229,195,120,.15))}
.cy-pin-node{width:6px;height:6px;border-radius:50%;background:#f5dea6;box-shadow:0 0 0 3px rgba(216,181,108,.28),0 0 10px rgba(229,195,120,.9)}

@media (max-width:768px){
  .cy-hud{bottom:16px;padding:6px 8px 6px 12px;gap:6px;max-width:calc(100vw - 24px)}
  .cy-hint{display:none}
}
`;

export function createCourtyardView({
  scene,
  getRenderer,
  getCamera,
  ensureRenderer,
  syncEnvironment,
  restoreMapEnvironment,
  sky,
  getGrassField,
  labelRenderer,
  realApi,
  uTime,
  consumeShadowDirty,
  onExitToAerial,
}) {
  if (!document.getElementById('cy-css')) {
    const s = document.createElement('style');
    s.id = 'cy-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  let active = false;
  let mode = null; // 'interactive' | 'cinematic'
  let raf = 0;
  let lastT = 0;
  let spotKey = 'atrium';

  // Interactive camera state (yaw/pitch in radians, damped)
  let yaw = COURTYARD_SPOTS.atrium.yaw;
  let pitch = COURTYARD_SPOTS.atrium.pitch;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let fov = COURTYARD_SPOTS.atrium.fov;
  let targetFov = fov;
  let dragging = false;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let lastInteractAt = 0;
  let activePointers = new Map();
  let pinchStartDist = 0;
  let pinchStartFov = 58;

  // Cinematic shot state
  let cinePose = {
    pos: new THREE.Vector3(),
    look: new THREE.Vector3(),
    fov: 54,
  };

  // Scratch vectors (0 per-frame GC allocation)
  const _proj = new THREE.Vector3();
  const _look = new THREE.Vector3();
  const _dir = new THREE.Vector3();

  // HUD for interactive Courtyard mode
  const hud = document.createElement('div');
  hud.className = 'cy-hud';
  hud.innerHTML = `
    <span class="cy-dot" aria-hidden="true"></span>
    <span class="cy-hint">Drag to look up &amp; around</span>
    <span class="cy-sep"></span>
    <button type="button" class="cy-btn on" data-spot="atrium">Courtyard</button>
    <button type="button" class="cy-btn" data-spot="terrace">East Garden</button>
    <button type="button" class="cy-btn exit" data-act="exit">Aerial</button>
  `;
  document.body.appendChild(hud);

  // 3D-projected editorial pin layer
  const pinsWrap = document.createElement('div');
  pinsWrap.className = 'cy-pins';
  document.body.appendChild(pinsWrap);
  let pinItems = [];

  function setCallouts(items) {
    pinsWrap.innerHTML = '';
    pinItems = [];
    if (!items || !items.length) {
      pinsWrap.classList.remove('on');
      return;
    }
    for (const it of items) {
      const el = document.createElement('div');
      el.className = 'cy-pin';
      el.innerHTML = `
        <div class="cy-pin-tag">
          <div class="cy-pin-name">${it.name}</div>
          ${it.sub ? `<div class="cy-pin-sub">${it.sub}</div>` : ''}
        </div>
        <div class="cy-pin-stem"></div>
        <div class="cy-pin-node"></div>
      `;
      pinsWrap.appendChild(el);
      pinItems.push({ el, pos: it.pos });
    }
    pinsWrap.classList.add('on');
  }

  function updateCallouts(camera) {
    if (!pinItems.length) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.getWorldDirection(_dir);
    for (let i = 0; i < pinItems.length; i++) {
      const item = pinItems[i];
      _proj.copy(item.pos).sub(camera.position);
      const inFront = _proj.dot(_dir) > 2;
      if (!inFront) {
        item.el.style.opacity = '0';
        continue;
      }
      _proj.copy(item.pos).project(camera);
      const x = (_proj.x * 0.5 + 0.5) * w;
      const y = (-_proj.y * 0.5 + 0.5) * h;
      const margin = 48;
      if (x < margin || x > w - margin || y < 56 || y > h - 110) {
        item.el.style.opacity = '0';
        continue;
      }
      item.el.style.opacity = '1';
      item.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-100%)`;
    }
  }

  hud.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.spot && COURTYARD_SPOTS[b.dataset.spot]) {
      applySpot(b.dataset.spot);
    } else if (b.dataset.act === 'exit') {
      exit();
      if (onExitToAerial) onExitToAerial();
    }
  });

  function applySpot(key) {
    spotKey = key;
    const sp = COURTYARD_SPOTS[key] || COURTYARD_SPOTS.atrium;
    targetYaw = sp.yaw;
    targetPitch = sp.pitch;
    targetFov = sp.fov;
    hud.querySelectorAll('button[data-spot]').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.spot === key);
    });
  }

  // Pointer & wheel handlers on the Three.js canvas (only active in interactive mode)
  function onPointerDown(e) {
    if (!active || mode !== 'interactive') return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1) {
      dragging = true;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      lastInteractAt = performance.now();
    } else if (activePointers.size === 2) {
      dragging = false;
      const pts = [...activePointers.values()];
      pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartFov = targetFov;
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ok */ }
  }

  function onPointerMove(e) {
    if (!active || mode !== 'interactive') return;
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 2 && pinchStartDist > 10) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      targetFov = THREE.MathUtils.clamp(pinchStartFov * (pinchStartDist / dist), 36, 74);
      lastInteractAt = performance.now();
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    targetYaw -= dx * 0.0042;
    // Dragging down tilts camera UP (natural look-up feel, like Street View / Matterport)
    targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.0038, -0.32, 1.38);
    lastInteractAt = performance.now();
  }

  function onPointerUp(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchStartDist = 0;
    if (activePointers.size === 0) dragging = false;
  }

  function onWheel(e) {
    if (!active || mode !== 'interactive') return;
    e.preventDefault();
    targetFov = THREE.MathUtils.clamp(targetFov + e.deltaY * 0.025, 36, 74);
    lastInteractAt = performance.now();
  }

  let listenersBound = false;
  function bindCanvasListeners(canvas) {
    if (listenersBound || !canvas) return;
    listenersBound = true;
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
  }

  function showCanvas(on) {
    const renderer = getRenderer();
    if (!renderer) return;
    const el = renderer.domElement;
    el.style.transition = 'opacity 0.55s cubic-bezier(0.22, 1, 0.36, 1)';
    if (on) {
      el.style.display = 'block';
      el.style.opacity = '0';
      el.style.cursor = mode === 'interactive' ? 'grab' : 'default';
      el.style.pointerEvents = mode === 'interactive' ? 'auto' : 'none';
      // Trigger CSS crossfade on next frame
      requestAnimationFrame(() => {
        if (active) el.style.opacity = '1';
      });
    } else {
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      setTimeout(() => {
        if (!active) el.style.display = 'none';
      }, 560);
    }
  }

  function startLoop() {
    if (raf) return;
    lastT = performance.now();
    const tick = (now) => {
      raf = 0;
      if (!active) return;
      const dt = Math.min((now - lastT) / 1000, 0.1);
      lastT = now;
      if (uTime) uTime.value += dt;

      const renderer = getRenderer();
      const camera = getCamera();
      if (!renderer || !camera) return;

      if (mode === 'interactive') {
        // Gentle luxury idle drift after 3.5s of no drag
        if (!dragging && now - lastInteractAt > 3500) {
          targetYaw += dt * 0.045;
        }
        const damp = 1 - Math.exp(-8.5 * dt);
        yaw += (targetYaw - yaw) * damp;
        pitch += (targetPitch - pitch) * damp;
        fov += (targetFov - fov) * damp;

        const sp = COURTYARD_SPOTS[spotKey] || COURTYARD_SPOTS.atrium;
        camera.position.lerp(sp.pos, 1 - Math.exp(-5.0 * dt));
        const cp = Math.cos(pitch);
        _look.set(
          camera.position.x + Math.sin(yaw) * cp * 40,
          camera.position.y + Math.sin(pitch) * 40,
          camera.position.z - Math.cos(yaw) * cp * 40,
        );
        camera.lookAt(_look);
        if (Math.abs(camera.fov - fov) > 0.02) {
          camera.fov = fov;
          camera.updateProjectionMatrix();
        }
      } else if (mode === 'cinematic') {
        camera.position.copy(cinePose.pos);
        camera.lookAt(cinePose.look);
        if (Math.abs(camera.fov - cinePose.fov) > 0.02) {
          camera.fov = cinePose.fov;
          camera.updateProjectionMatrix();
        }
      }

      if (realApi) {
        realApi.setFocus(undefined);
        realApi.update(camera, { interacting: dragging, moving: true });
      }
      if (consumeShadowDirty && consumeShadowDirty()) {
        renderer.shadowMap.needsUpdate = true;
      }
      renderer.render(scene, camera);
      updateCallouts(camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function activateCommon(nextMode) {
    ensureRenderer();
    const renderer = getRenderer();
    const camera = getCamera();
    bindCanvasListeners(renderer.domElement);

    const wasActive = active;
    active = true;
    mode = nextMode;

    if (!wasActive) {
      if (sky) sky.visible = true;
      const gf = getGrassField && getGrassField();
      if (gf) gf.visible = true;
      if (labelRenderer) labelRenderer.domElement.style.display = 'none';
      if (syncEnvironment) syncEnvironment();
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.near = 0.35;
      camera.far = 3500;
      camera.updateProjectionMatrix();
      showCanvas(true);
    } else {
      renderer.domElement.style.pointerEvents = mode === 'interactive' ? 'auto' : 'none';
      renderer.domElement.style.cursor = mode === 'interactive' ? 'grab' : 'default';
    }
    startLoop();
  }

  function enterInteractive(initialSpot = 'atrium') {
    activateCommon('interactive');
    spotKey = initialSpot;
    const sp = COURTYARD_SPOTS[spotKey] || COURTYARD_SPOTS.atrium;
    const camera = getCamera();
    camera.position.copy(sp.pos);
    yaw = targetYaw = sp.yaw;
    pitch = targetPitch = sp.pitch;
    fov = targetFov = sp.fov;
    lastInteractAt = performance.now() - 1000;
    hud.classList.add('on');
    hud.querySelectorAll('button[data-spot]').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.spot === spotKey);
    });
    setCallouts(TOWER_CALLOUTS_3D);
    if (realApi) realApi.noteView('courtyard');
  }

  function enterCinematic(callouts = []) {
    activateCommon('cinematic');
    hud.classList.remove('on');
    setCallouts(callouts);
  }

  function setCinematicPose(pos, look, nextFov = 54) {
    cinePose.pos.copy(pos);
    cinePose.look.copy(look);
    cinePose.fov = nextFov;
  }

  function exit(instant = false) {
    if (!active) return;
    active = false;
    mode = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    hud.classList.remove('on');
    setCallouts([]);
    const renderer = getRenderer();
    if (renderer) {
      if (instant) {
        renderer.domElement.style.opacity = '0';
        renderer.domElement.style.display = 'none';
        renderer.domElement.style.pointerEvents = 'none';
      } else {
        showCanvas(false);
      }
    }
    if (sky) sky.visible = false;
    const gf = getGrassField && getGrassField();
    if (gf) gf.visible = false;
    if (labelRenderer) labelRenderer.domElement.style.display = '';
    if (restoreMapEnvironment) restoreMapEnvironment();
  }

  return {
    get active() { return active; },
    get mode() { return mode; },
    enterInteractive,
    enterCinematic,
    setCinematicPose,
    setCallouts,
    exit,
  };
}
