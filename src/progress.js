// Progressive first impression helpers: loading shimmer + dither dissolve on the exterior materials,
// the "Loading full detail…" pill, and the picture-first opening still.

import * as THREE from 'three';

/** Shared uniforms. uShimmer: 0 = off, otherwise seconds. uRevealOn: 1 while any dissolve is running. */
export const FX = {
  uShimmer: { value: 0 },
  uRevealOn: { value: 0 },
};

function revealOf(obj) {
  let o = obj;
  while (o) {
    if (o.userData && o.userData.reveal !== undefined) return o.userData.reveal;
    o = o.parent;
  }
  return 1;
}

/** Adds the upward light sweep (while uShimmer > 0) and a per-object dither dissolve to a material. */
export function loadFx(mat) {
  if (!mat || mat.userData.loadFx) return mat;
  mat.userData.loadFx = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, renderer) => {
    if (prev) prev(sh, renderer);
    sh.uniforms.uShimmer = FX.uShimmer;
    sh.uniforms.uRevealOn = FX.uRevealOn;
    sh.uniforms.uReveal = { value: 1 };
    mat.userData.uReveal = sh.uniforms.uReveal;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFxY;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec4 _fxP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _fxP = instanceMatrix * _fxP;
        #endif
        vFxY = (modelMatrix * _fxP).y;
      }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFxY;\nuniform float uShimmer;\nuniform float uRevealOn;\nuniform float uReveal;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uRevealOn > 0.5 && uReveal < 0.999) {
        // interleaved gradient noise: stable screen-space dither, no sorting, no blending
        float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (dn > uReveal) discard;
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uShimmer > 0.0) {
        float band = fract(vFxY / 150.0 - uShimmer * 0.42);
        float sweep = smoothstep(0.0, 0.10, band) * (1.0 - smoothstep(0.10, 0.30, band));
        float fadeIn = smoothstep(0.0, 0.6, uShimmer);
        totalEmissiveRadiance += vec3(0.95, 0.88, 0.72) * sweep * 0.28 * fadeIn;
      }`);
  };
  const prevRender = mat.onBeforeRender;
  mat.onBeforeRender = function (renderer, scene, camera, geometry, object, group) {
    if (prevRender) prevRender.call(this, renderer, scene, camera, geometry, object, group);
    const u = mat.userData.uReveal;
    if (u) u.value = FX.uRevealOn.value > 0.5 ? revealOf(object) : 1;
  };
  const key = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => 'loadfx' + key();
  mat.needsUpdate = true;
  return mat;
}

// ---------------- "Loading full detail…" pill ----------------
let pill = null;
export function showDetailPill() {
  if (pill) return;
  pill = document.createElement('div');
  pill.id = 'detail-pill';
  pill.setAttribute('role', 'status');
  pill.innerHTML = '<span class="dp-dot" aria-hidden="true"></span><span>Loading full detail…</span>';
  document.body.appendChild(pill);
  requestAnimationFrame(() => pill && pill.classList.add('on'));
}
export function hideDetailPill() {
  if (!pill) return;
  const el = pill;
  pill = null;
  el.classList.remove('on');
  setTimeout(() => el.remove(), 500);
}

// ---------------- picture-first opening still ----------------
const STILLS = [
  ['phone-portrait', 390 / 844],
  ['tablet-portrait', 820 / 1180],
  ['tablet-landscape', 1180 / 820],
  ['desktop-16x10', 1440 / 900],
  ['desktop-16x9', 1920 / 1080],
  ['phone-landscape', 844 / 390],
];

export function pickStill(w = window.innerWidth, h = window.innerHeight) {
  const a = w / Math.max(1, h);
  let best = STILLS[0];
  let bd = Infinity;
  for (const s of STILLS) {
    const d = Math.abs(Math.log(a / s[1]));
    if (d < bd) { bd = d; best = s; }
  }
  return best[0];
}

export function stillWanted(params) {
  if (params.has('shot') || params.has('nostill')) return false;
  if (params.get('tower')) return false;
  if (params.get('tour') === '1') return false;
  const view = (params.get('view') || 'aerial').toLowerCase();
  if (view !== 'aerial') return false;
  const light = (params.get('light') || params.get('mode') || 'day').toLowerCase();
  if (light !== 'day') return false;
  if (params.get('map') === 'satellite') return false;
  return true;
}

/**
 * Controls the inline #opening-still placed by index.html (paints before any JS).
 * Locks the opening camera while shown; any user gesture dismisses it with a fast fade.
 */
export function createOpeningStill({ map, onDismissInteract = () => {} }) {
  const el = document.getElementById('opening-still');
  const wanted = !!el && document.documentElement.classList.contains('has-still');
  let active = wanted;
  let locked = false;
  const handlers = [];
  const lock = () => {
    if (!map || locked) return;
    locked = true;
    try {
      map.scrollZoom.disable();
      map.touchZoomRotate.disable();
      map.doubleClickZoom.disable();
      map.keyboard.disable();
      map.boxZoom.disable();
    } catch { /* ok */ }
  };
  const unlock = () => {
    if (!map || !locked) return;
    locked = false;
    try {
      map.scrollZoom.enable();
      map.touchZoomRotate.enable();
      map.doubleClickZoom.enable();
      map.keyboard.enable();
      map.boxZoom.enable();
    } catch { /* ok */ }
  };
  const remove = () => {
    active = false;
    unlock();
    for (const [t, type, fn, opts] of handlers) t.removeEventListener(type, fn, opts);
    handlers.length = 0;
    if (el) el.remove();
  };
  const fade = (ms) => {
    if (!active || !el) return;
    active = false;
    unlock();
    el.style.transition = `opacity ${ms}ms ease`;
    el.style.opacity = '0';
    setTimeout(remove, ms + 60);
  };
  if (wanted) {
    lock();
    const onGesture = () => {
      if (!active) return;
      fade(220);
      onDismissInteract();
    };
    const opts = { capture: true, passive: true };
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
      window.addEventListener(type, onGesture, opts);
      handlers.push([window, type, onGesture, opts]);
    }
    const onResize = () => { if (active) fade(220); };
    window.addEventListener('resize', onResize);
    handlers.push([window, 'resize', onResize, undefined]);
    // Safety: never leave the still on screen if loading stalls.
    setTimeout(() => { if (active) fade(600); }, 45000);
  } else if (el) {
    el.remove();
  }
  return {
    get active() { return active; },
    /** Detail is ready: fade out over ~1 s (or quickly if already dismissed). */
    finish(ms = 1000) { if (active) fade(ms); },
    unlock,
  };
}

export { THREE };
