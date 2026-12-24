// True Upward-Looking Courtyard & Inside-The-Connect@20F Three.js Camera Engine.
// Reuses the already-loaded Three.js scene + walkRenderer with ZERO extra GLB loading and 0 ms model switch cost.
// Pure, unobstructed 4K architectural framing — ZERO floating chips or overlays over the 3D towers.
import * as THREE from 'three';

// Curated upward-looking vantage points verified against public/models/seven/interior/podium.bin
export const COURTYARD_SPOTS = {
  atrium: {
    label: 'Central Courtyard',
    pos: new THREE.Vector3(-14.0, 29.8, 12.0),
    yaw: 0.52,       // looking across the landscaped podium courtyard toward Alpha, Cove & Nexus
    pitch: 0.54,     // +31 deg UPWARD look-up at the 35-storey towers & Connect @ 20F
    fov: 60,
  },
  terrace: {
    label: 'East Garden',
    pos: new THREE.Vector3(16.0, 29.8, 6.0),
    yaw: -0.82,      // looking back across the courtyard toward Imperial, Oasis, Elite & Harmony
    pitch: 0.50,     // +29 deg UPWARD look-up
    fov: 58,
  },
};

const CSS = `
.cy-hud{position:fixed;left:50%;bottom:24px;z-index:12;transform:translate3d(-50%,16px,0);
  display:flex;align-items:center;gap:8px;padding:6px 9px 6px 13px;border-radius:999px;
  background:rgba(12,11,9,.72);-webkit-backdrop-filter:blur(20px) saturate(1.5);backdrop-filter:blur(20px) saturate(1.5);
  border:1px solid rgba(216,181,108,.34);box-shadow:0 14px 36px rgba(0,0,0,.44);
  color:#f6efe2;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;
  opacity:0;pointer-events:none;transition:opacity .35s ease,transform .35s cubic-bezier(.22,1,.36,1)}
.cy-hud.on{opacity:1;pointer-events:auto;transform:translate3d(-50%,0,0)}
.cy-dot{width:6px;height:6px;border-radius:50%;background:#e5c378;box-shadow:0 0 10px rgba(229,195,120,.85);flex:none}
.cy-hint{font:500 11px/1 inherit;letter-spacing:.03em;color:rgba(246,239,226,.82);white-space:nowrap}
.cy-sep{width:1px;height:15px;background:rgba(255,255,255,.14);margin:0 2px}
.cy-btn{height:26px;padding:0 10px;border-radius:999px;border:1px solid rgba(255,255,255,.12);
  background:rgba(255,255,255,.06);color:#f6efe2;font:500 10.5px/1 inherit;letter-spacing:.04em;cursor:pointer;
  transition:background .2s,border-color .2s,color .2s}
.cy-btn:hover{background:rgba(216,181,108,.2);border-color:rgba(216,181,108,.55)}
.cy-btn.on{background:rgba(216,181,108,.24);border-color:rgba(216,181,108,.7);color:#f8e6bd}
.cy-btn.exit{color:rgba(246,239,226,.72)}

@media (max-width:768px){
  .cy-hud{bottom:16px;padding:5px 7px 5px 11px;gap:6px;max-width:calc(100vw - 24px)}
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
  const _look = new THREE.Vector3();

  // Minimal HUD for interactive Courtyard mode (zero floating chips over the buildings)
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

  function showCanvas(on, instant = false) {
    const renderer = getRenderer();
    if (!renderer) return;
    const el = renderer.domElement;
    el.style.transition = instant ? 'none' : 'opacity 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
    if (on) {
      el.style.display = 'block';
      el.style.cursor = mode === 'interactive' ? 'grab' : 'default';
      el.style.pointerEvents = mode === 'interactive' ? 'auto' : 'none';
      if (instant) {
        el.style.opacity = '1';
      } else {
        el.style.opacity = '0';
        requestAnimationFrame(() => {
          if (active) el.style.opacity = '1';
        });
      }
    } else {
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      if (instant) {
        el.style.display = 'none';
      } else {
        setTimeout(() => {
          if (!active) el.style.display = 'none';
        }, 240);
      }
    }
  }

  function startLoop() {
    if (raf) return;
    lastT = performance.now();
    const tick = (now) => {
      raf = 0;
      if (!active) return;
      const dt = Math.min((now - lastT) / 1000, 0.05);
      lastT = now;
      if (uTime) uTime.value += dt;

      const renderer = getRenderer();
      const camera = getCamera();
      if (!renderer || !camera) return;

      if (mode === 'interactive') {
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
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function activateCommon(nextMode, instant = false) {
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
      showCanvas(true, instant);
    } else {
      renderer.domElement.style.pointerEvents = mode === 'interactive' ? 'auto' : 'none';
      renderer.domElement.style.cursor = mode === 'interactive' ? 'grab' : 'default';
    }
    startLoop();
  }

  function enterInteractive(initialSpot = 'atrium') {
    activateCommon('interactive', false);
    spotKey = initialSpot;
    const sp = COURTYARD_SPOTS[spotKey] || COURTYARD_SPOTS.atrium;
    const camera = getCamera();
    camera.position.copy(sp.pos);
    yaw = targetYaw = sp.yaw;
    pitch = targetPitch = sp.pitch;
    fov = targetFov = sp.fov;
    lastInteractAt = performance.now() - 1000;
    hud.querySelectorAll('button[data-spot]').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.spot === spotKey);
    });
    hud.classList.add('on');
    document.body.classList.add('courtyard-on');
  }

  function enterCinematic(instant = false) {
    activateCommon('cinematic', instant);
    hud.classList.remove('on');
    document.body.classList.remove('courtyard-on');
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
    dragging = false;
    activePointers.clear();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    hud.classList.remove('on');
    document.body.classList.remove('courtyard-on');
    if (sky) sky.visible = false;
    const gf = getGrassField && getGrassField();
    if (gf) gf.visible = false;
    if (labelRenderer) labelRenderer.domElement.style.display = '';
    if (restoreMapEnvironment) restoreMapEnvironment();
    showCanvas(false, instant);
  }

  return {
    get active() { return active; },
    get mode() { return mode; },
    enterInteractive,
    enterCinematic,
    setCinematicPose,
    exit,
  };
}
