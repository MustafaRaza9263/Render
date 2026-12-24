// Floor viewer (outside overview): hover a tower to light up the floor under the cursor, click / tap to pin it and open
// the floor plan card (plancard.js, loaded on first pin). No per-frame work: everything runs from pointer events, and a
// render is requested only when the hovered or pinned floor changes.
import * as THREE from 'three';
import { assetUrl } from '../net.js';
import './fv.css';

const NAMES = { T1: 'Elite', T2: 'Oasis', T3: 'Imperial', T4: 'Alpha', T5: 'Harmony', T6: 'Cove', T7: 'Nexus' };
const SLAB = 0.152;          // slab thickness (m): a storey runs from its slab bottom to the next slab bottom
const TAP_PX = 7, TAP_MS = 600;

/** Lazily fetched floor viewer data (map.json): hull, levels, flats and types per tower. */
let dataPromise = null;
export function loadMap() {
  if (!dataPromise) {
    dataPromise = fetch(assetUrl('models/seven/types/map.json')).then((r) => {
      if (!r.ok) throw new Error('map.json ' + r.status);
      return r.json();
    });
    dataPromise.catch(() => { dataPromise = null; });
  }
  return dataPromise;
}

export function floorLabel(n) { return n === 20 ? 'Floor 20 \u00b7 The Connect' : 'Floor ' + n; }

// ---------------------------------------------------------------- band geometry
const bandMat = (strong) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
  uniforms: { uColor: { value: new THREE.Color(1.0, 0.62, 0.12) }, uAlpha: { value: strong ? 0.86 : 0.62 } },
  vertexShader: 'attribute float t; varying float vT; void main(){ vT = t; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 uColor; uniform float uAlpha; varying float vT; void main(){ float glow = 0.38 + 0.62 * pow(1.0 - vT, 1.5); float edge = 1.0 - smoothstep(0.0, 0.05, vT); float top = smoothstep(0.96, 1.0, vT); float a = clamp(uAlpha * glow + edge * 0.5 + top * 0.25, 0.0, 1.0); vec3 c = mix(uColor, vec3(1.0, 0.93, 0.78), edge * 0.8 + top * 0.5); gl_FragColor = vec4(c, a); }',
});

/** Vertical ribbon around the hull (pushed out by off metres), height 1 at scale.y = storey height; t = 0 at the slab. */
function ribbon(hull, off) {
  const n = hull.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const p = hull[i], q = hull[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
  const sgn = area > 0 ? 1 : -1;
  const pts = hull.map((p, i) => {
    const a = hull[(i + n - 1) % n], b = hull[(i + 1) % n];
    let e1x = p[0] - a[0], e1z = p[1] - a[1], e2x = b[0] - p[0], e2z = b[1] - p[1];
    const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1;
    // outward normal of an edge (dx, dz) for a polygon of signed area sgn: (dz, -dx) * sgn
    let nx = (e1z / l1 + e2z / l2) * sgn, nz = (-e1x / l1 - e2x / l2) * sgn;
    const l = Math.hypot(nx, nz) || 1;
    const k = Math.min(2.2, 2 / l); // miter, capped on sharp corners
    return [p[0] + (nx / l) * off * k, p[1] + (nz / l) * off * k];
  });
  const pos = new Float32Array(n * 2 * 3), tt = new Float32Array(n * 2), idx = [];
  for (let i = 0; i < n; i++) {
    pos.set([pts[i][0], 0, pts[i][1]], i * 6);
    pos.set([pts[i][0], 1, pts[i][1]], i * 6 + 3);
    tt[i * 2] = 0; tt[i * 2 + 1] = 1;
    const j = (i + 1) % n;
    idx.push(i * 2, j * 2, i * 2 + 1, j * 2, j * 2 + 1, i * 2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('t', new THREE.BufferAttribute(tt, 1));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- the viewer
/**
 * host: { camera, canvas, scene, requestRender, isWalking(): boolean, towers: realApi.towers, isBusy(): gesturing }
 */
export function initFloorViewer(host) {
  const canvas = host.canvas;
  const state = { map: null, towers: null, hover: null, pinned: null, walking: false, enabled: true };
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const geoCache = new Map();

  const chip = document.createElement('div');
  chip.className = 'fv-chip';
  chip.innerHTML = '<span class="fv-chip-dot"></span><span class="fv-chip-t"></span>';
  document.body.appendChild(chip);
  const chipText = chip.lastChild;

  const group = new THREE.Group();
  group.name = 'floor-viewer';
  group.renderOrder = 20;
  host.scene.add(group);
  const hoverBand = new THREE.Mesh(new THREE.BufferGeometry(), bandMat(false));
  const pinBand = new THREE.Mesh(new THREE.BufferGeometry(), bandMat(true));
  for (const b of [hoverBand, pinBand]) { b.visible = false; b.frustumCulled = false; b.renderOrder = 20; b.raycast = () => {}; group.add(b); }

  function prep(map) {
    state.map = map;
    state.towers = {};
    for (const rt of host.towers) {
      const m = map.towers[rt.id];
      if (!m) continue;
      const a = (m.frame.a * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const web = m.hull.map(([u, v]) => [m.frame.cx + u * c - v * s, m.frame.cz + u * s + v * c]);
      const lv = m.levels;
      state.towers[rt.id] = { id: rt.id, name: m.name, m, web, levels: lv, y0: lv[0].y - SLAB, y1: lv[lv.length - 1].y - SLAB + m.pitch };
    }
  }

  /** Nearest hit of the pointer ray with a tower's prism: { tower, n, y0, y1 } or null. */
  function pick(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (host.getRay) {
      if (!host.getRay(ndc, o, d)) return null;
    } else {
      ray.setFromCamera(ndc, host.camera);
    }
    let best = null, bt = Infinity;
    for (const id in state.towers) {
      const tw = state.towers[id];
      const poly = tw.web, n = poly.length;
      for (let i = 0; i < n; i++) {
        const p = poly[i], q = poly[(i + 1) % n];
        const ex = q[0] - p[0], ez = q[1] - p[1];
        const den = d.x * ez - d.z * ex;
        if (Math.abs(den) < 1e-9) continue;
        const wx = p[0] - o.x, wz = p[1] - o.z;
        const t = (wx * ez - wz * ex) / den;
        if (t <= 0 || t >= bt) continue;
        const sPar = (wx * d.z - wz * d.x) / den;
        if (sPar < 0 || sPar > 1) continue;
        const y = o.y + t * d.y;
        if (y < tw.y0 || y >= tw.y1) continue;
        bt = t; best = { tw, y };
      }
    }
    if (!best) return null;
    const { tw, y } = best;
    const lv = tw.levels;
    let k = 0;
    while (k + 1 < lv.length && y >= lv[k + 1].y - SLAB) k++;
    const y0 = lv[k].y - SLAB, y1 = k + 1 < lv.length ? lv[k + 1].y - SLAB : y0 + tw.m.pitch;
    return { id: tw.id, name: tw.name, n: lv[k].n, y0, y1 };
  }

  function placeBand(band, sel) {
    if (!sel) { band.visible = false; return; }
    const tw = state.towers[sel.id];
    let g = geoCache.get(sel.id);
    if (!g) { g = ribbon(tw.web, 0.8); geoCache.set(sel.id, g); }
    band.geometry = g;
    band.position.y = sel.y0;
    band.scale.y = sel.y1 - sel.y0;
    band.visible = true;
  }
  const same = (a, b) => (!a && !b) || (a && b && a.id === b.id && a.n === b.n);

  function setHover(sel, cx, cy) {
    if (sel && state.pinned && same(sel, state.pinned)) sel = null;
    if (!same(sel, state.hover)) {
      state.hover = sel;
      placeBand(hoverBand, sel);
      canvas.style.cursor = sel ? 'pointer' : '';
      host.requestRender();
    }
    if (sel) {
      chipText.textContent = sel.name + ' \u00b7 ' + floorLabel(sel.n);
      chip.style.transform = 'translate3d(' + Math.round(cx + 16) + 'px,' + Math.round(cy + 18) + 'px,0)';
      chip.classList.add('on');
    } else chip.classList.remove('on');
  }

  let raf = 0, lastX = 0, lastY = 0;
  function onMove(e) {
    if (e.pointerType === 'touch' || !state.map || state.walking || !state.enabled || host.isBusy() || document.body.classList.contains('fv-lb-open')) return;
    if (e.buttons) return;
    lastX = e.clientX; lastY = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; setHover(pick(lastX, lastY), lastX, lastY); });
  }
  function onLeave() { if (raf) { cancelAnimationFrame(raf); raf = 0; } setHover(null); }

  let down = null;
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, type: e.pointerType };
    if (!state.map && !state.walking) loadMap().then(prep).catch((err) => console.warn('floor viewer', err));
    if (e.pointerType === 'touch') setHover(null);
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = down; down = null;
    if (!d || d.id !== e.pointerId || !state.map || state.walking || !state.enabled || document.body.classList.contains('fv-lb-open')) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX || performance.now() - d.t > TAP_MS || e.button > 0) return;
    const sel = pick(e.clientX, e.clientY);
    if (sel) pin(sel); 
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  // Warm the (tiny) data on the first mouse move so the first hover is instant
  canvas.addEventListener('pointermove', () => { if (!state.map && !state.walking) loadMap().then(prep).catch(() => {}); }, { once: true });

  let ui = null;
  function pin(sel) {
    state.pinned = sel;
    placeBand(pinBand, sel);
    setHover(null);
    host.requestRender();
    if (!ui) ui = import('./plancard.js').then((m) => m.createPlanCard({
      map: state.map, onClose: unpin, floorLabel, onView: viewFromFloor, getMode: () => (host.getMode ? host.getMode() : 'day'),
      step: (id, n, dir) => { const lv = state.towers[id].levels; const k = lv.findIndex((l) => l.n === n) + dir; if (k >= 0 && k < lv.length) pin(selFor(id, lv[k].n)); },
      openType: (t) => import('./lightbox.js').then((m2) => m2.openLightbox(t, state.map)).catch((err) => console.warn('lightbox', err)),
    }));
    ui.then((card) => card.open(sel)).catch((err) => console.warn('plan card', err));
  }
  const flatNo = (floor, no) => String(floor * 100 + no).padStart(4, '0');
  /** Deep link (?unit=1201 or ?type=C): open the matching flat's (or type's) 3D plan on the pinned floor. Unknown values stay on the floor plan. */
  async function openDeepUnit(id, n, unit, type) {
    const tm = state.map && state.map.towers[id];
    if (!tm || !Array.isArray(tm.flats) || n === tm.connect) return;
    let sel = null;
    if (unit != null && String(unit).trim() !== '') {
      const u = String(unit).trim();
      if (!/^\d{1,4}$/.test(u)) return;
      const num = +u;
      const fl = tm.flats.find((q) => flatNo(n, q.no) === u.padStart(4, '0'))
        || (Math.floor(num / 100) === n || num < 100 ? tm.flats.find((q) => q.no === num % 100) : null);
      if (!fl) return;
      sel = { id, type: fl.type, flat: fl, floor: n };
    } else if (type != null && String(type).trim() !== '') {
      const t = Object.keys(tm.types).find((k) => k.toLowerCase() === String(type).trim().toLowerCase());
      if (!t) return;
      sel = { id, type: t, flat: null, floor: n };
    }
    if (!sel) return;
    try { const m2 = await import('./lightbox.js'); m2.openLightbox(sel, state.map); } catch (err) { console.warn('lightbox', err); }
  }
  function selFor(id, n) {
    const tw = state.towers[id]; const lv = tw.levels; const k = lv.findIndex((l) => l.n === n);
    return { id, name: tw.name, n, y0: lv[k].y - SLAB, y1: k + 1 < lv.length ? lv[k + 1].y - SLAB : lv[k].y - SLAB + tw.m.pitch };
  }
  function unpin() {
    state.pinned = null;
    placeBand(pinBand, null);
    host.requestRender();
  }

  // ---- "View From This Floor" (sales PR-1) ----
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'fv-back';
  back.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M14.5 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Back to Overview</span><b class="fv-back-t"></b>';
  document.body.appendChild(back);
  let balcony = null;   // { id, n } while the balcony view is showing
  const CX = 16, CZ = -6;   // compound centre
  /** Camera just outside the tower hull on the side facing away from the compound, at eye height, looking outward. */
  function balconyPose(id, n) {
    const tw = state.towers[id];
    const lv = tw.levels.find((l) => l.n === n) || tw.levels[0];
    const cx = tw.m.frame.cx, cz = tw.m.frame.cz;
    let dx = cx - CX, dz = cz - CZ;
    const L = Math.hypot(dx, dz);
    if (L < 4) { dx = 0; dz = 1; } else { dx /= L; dz /= L; }
    // distance from the tower centre to its hull along (dx, dz): farthest hull vertex projected on the direction
    let ext = 0;
    for (const [x, z] of tw.web) ext = Math.max(ext, (x - cx) * dx + (z - cz) * dz);
    const d = ext + 7;
    const y = lv.y + 1.6;
    return { pos: [cx + dx * d, y, cz + dz * d], tgt: [cx + dx * (d + 400), y - 4, cz + dz * (d + 400)], fov: 60 };
  }
  function viewFromFloor(sel) {
    if (!host.flyTo) return;
    balcony = { id: sel.id, n: sel.n };
    if (ui) ui.then((c) => { c.hide(); });
    // keep the gold floor band on the chosen floor
    state.pinned = selFor(sel.id, sel.n);
    placeBand(pinBand, state.pinned);
    const pose = balconyPose(sel.id, sel.n);
    host.flyTo(pose.pos, pose.tgt, pose.fov, { save: true, balcony: true });
    back.querySelector('.fv-back-t').textContent = '· ' + state.towers[sel.id].name + ' · Floor ' + sel.n;
    back.classList.add('on');
    host.requestRender();
  }
  function leaveBalcony(restore = true) {
    if (!balcony) return;
    const b = balcony; balcony = null;
    back.classList.remove('on');
    if (restore && host.flyBack) host.flyBack();
    if (restore) pin(selFor(b.id, b.n));
  }
  back.addEventListener('click', () => leaveBalcony(true));
  // any manual camera move ends the balcony state (without snapping back)

  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.pinned && !document.querySelector('.fv-lightbox.on')) { if (ui) ui.then((c) => c.close()); else unpin(); } });

  return {
    /** Deep link: pin a floor by tower id, optionally jump straight to its balcony view or open a unit / type 3D plan. */
    async pinFloor(id, n, balconyView = false, unit = null, type = null) {
      if (!state.map) prep(await loadMap());
      if (!state.towers[id]) return false;
      const lv = state.towers[id].levels;
      const nn = Math.min(lv[lv.length - 1].n, Math.max(lv[0].n, n));
      pin(selFor(id, nn));
      if (ui) await ui.catch(() => {});
      if (balconyView) viewFromFloor(selFor(id, nn));
      else if (unit || type) await openDeepUnit(id, nn, unit, type);
      return true;
    },
    leaveBalcony,
    get balcony() { return balcony; },
    setWalking(on) {
      if (on) leaveBalcony(false);
      state.walking = on;
      if (on) { setHover(null); if (state.pinned) { if (ui) ui.then((c) => c.close()); else unpin(); } }
      document.body.classList.toggle('fv-off', on);
    },
    setEnabled(on) { state.enabled = on; if (!on) setHover(null); },
    unpin,
    // test helpers: project the centre of a floor's facade to screen px, and pin a floor without a pointer
    debug: {
      async load() { prep(await loadMap()); },
      floorPoint(id, n) {
        const tw = state.towers[id]; const lv = tw.levels.find((l) => l.n === n);
        const THREEv = new THREE.Vector3(tw.m.frame.cx, lv.y + 1.2, tw.m.frame.cz);
        if (host.projectPoint) return host.projectPoint(THREEv);
        THREEv.project(host.camera);
        const r = canvas.getBoundingClientRect();
        return [(THREEv.x + 1) / 2 * r.width + r.left, (1 - THREEv.y) / 2 * r.height + r.top];
      },
      pick: (x, y) => pick(x, y),
      pin: (id, n) => pin(selFor(id, n)),
    },
  };
}
