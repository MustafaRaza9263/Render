import * as THREE from 'three';
import { detailMaps, detail, useEnv } from './surface.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  liftSpecs, liftLocal, liftPlan, inCar, inThreshold, callPanel,
  LAND_D0, LAND_D1, CAR_D0, CAR_IN, CAR_BACK, CAR_SIDE, CAR_DOOR_D0, CAR_DOOR_D1, DOOR_H, CAR_H, FRONT_OUT,
} from './liftspec.js';

// Working lifts (PR-5): one TowerLifts per tower interior. Each car has a state machine (doors, travel), its own meshes (car
// with interior, car doors, indicators) and the landing door leaves of the levels the tower shows. The walker rides
// physically: the car and the walker move together through the shaft (InteriorManager keeps the walker on the car floor), and
// the tower's levels around the walker are re-instanced as the car passes them, so the floor at the destination is already
// drawn when the doors open (every level of a tower shares its plan meshes; nothing is downloaded during a ride).

export const DOOR_S = 1.0;      // doors open / close (s)
const HOLD_S = 4.5;             // doors stay open (s), longer while someone stands in the doorway
const OPEN_OK = 0.85;           // the doorway is walkable from this door fraction
const RIDE_V = 6, RIDE_A = 1.4;  // with the walker aboard: 6 m/s, mean acceleration 1.4 m/s^2 (G -> 14 in ~13 s)
const EMPTY_V = 10, EMPTY_A = 2.2; // an empty car answering a call
const START_S = 0.6;            // after the doors close, before the car moves (brake release)
const FOCUS_DIST = 1.7, FOCUS_NEAR = 0.8, FOCUS_DOT = 0.55;
const easeDoor = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Level label for indicators and the panel: 'G', '14', 'R'. */
export const levelTag = (n) => (n === 'G' ? 'G' : n === 'R' ? 'R' : String(n));

// ---------- motion profile: raised-cosine acceleration, cruise, mirror deceleration ----------
function profile(y0, y1, vmax, amean) {
  const S = Math.abs(y1 - y0);
  let V = vmax, Ta = V / amean;
  if (S < V * Ta) { V = Math.sqrt(S * amean); Ta = V / amean; }
  const Tc = V > 0 ? (S - V * Ta) / V : 0;
  return { y0, y1, sg: Math.sign(y1 - y0), S, V, Ta, Tc, T: 2 * Ta + Tc, t: 0 };
}
/** Distance and speed at time t of a profile. */
function along(p, t) {
  const { V, Ta, Tc, T } = p;
  if (t <= 0) return { s: 0, v: 0, a: 0 };
  if (t >= T) return { s: p.S, v: 0, a: 0 };
  const ramp = (x) => (V / 2) * (x - (Ta / Math.PI) * Math.sin((Math.PI * x) / Ta));
  if (t < Ta) return { s: ramp(t), v: (V / 2) * (1 - Math.cos((Math.PI * t) / Ta)), a: ((V * Math.PI) / (2 * Ta)) * Math.sin((Math.PI * t) / Ta) };
  const sA = ramp(Ta);
  if (t < Ta + Tc) return { s: sA + V * (t - Ta), v: V, a: 0 };
  const x = T - t;
  return { s: p.S - ramp(x), v: (V / 2) * (1 - Math.cos((Math.PI * x) / Ta)), a: -((V * Math.PI) / (2 * Ta)) * Math.sin((Math.PI * x) / Ta) };
}

// ---------- materials and geometry ----------
let MATS = null;
function liftMaterials() {
  if (MATS) return MATS;
  const std = (p) => new THREE.MeshStandardMaterial(p);
  const D = detailMaps();
  const v2 = (k) => new THREE.Vector2(k, k);
  const brushed = (p) => useEnv(detail(std({ normalMap: D.brushN, normalScale: v2(0.02), roughnessMap: D.brushR, ...p }), { nor: 0.12, rough: 0.12 }), 1);
  MATS = {
    // brushed stainless: not too metallic, or it mirrors the blue sky environment (PR-D: indoor probe + brushed grain)
    steel: brushed({ name: 'lift_steel', color: '#c3c7cb', roughness: 0.38, metalness: 0.75 }),
    leaf: brushed({ name: 'lift_leaf', color: '#b7bcc1', roughness: 0.34, metalness: 0.8 }),
    panel: useEnv(detail(std({ name: 'lift_car_panel', color: '#c9b394', roughness: 0.45, metalness: 0.05, map: D.wood, normalMap: D.woodN, normalScale: v2(0.15) }), { map: 0.8, nor: 0.8 }), 0.8),
    mirror: useEnv(std({ name: 'lift_mirror', color: '#cdd3d7', roughness: 0.07, metalness: 1 }), 0.55),
    floor: useEnv(detail(std({ name: 'lift_floor', color: '#55514c', roughness: 0.22, metalness: 0.05, map: D.terrazzo, roughnessMap: D.polishR }), { map: 0.7, rough: 1.5 }), 1),
    ceil: useEnv(std({ name: 'lift_ceiling', color: '#2b2b2c', roughness: 0.6, metalness: 0.3 }), 0.8),
    light: new THREE.MeshBasicMaterial({ name: 'lift_light', color: '#fff3df' }),
    lit: new THREE.MeshBasicMaterial({ name: 'lift_button_lit', color: '#ffb54a' }),
  };
  return MATS;
}

function bx(w0, w1, y0, y1, d0, d1) {
  const g = new THREE.BoxGeometry(w1 - w0, y1 - y0, d1 - d0);
  g.translate((w0 + w1) / 2, (y0 + y1) / 2, (d0 + d1) / 2);
  g.deleteAttribute('uv');
  return g.toNonIndexed();
}
function tube(a, b, r) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r, r, L, 10, 1, false);
  g.deleteAttribute('uv');
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q);
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g.toNonIndexed();
}
const merge = (list) => { const g = mergeGeometries(list, false); for (const x of list) x.dispose(); g.computeBoundingSphere(); return g; };

/** Car geometry in lift-local space (x = w, y up from the car floor level, z = d). */
function carGeometry(s) {
  const o = s.ow / 2;
  const wi = s.W / 2 - CAR_SIDE, wo = s.W / 2 - 0.04;   // inner / outer side faces
  const db = s.D - CAR_BACK, dbo = s.D - 0.03;           // inner / outer back faces
  const top = CAR_H, roof = CAR_H + 0.15;
  const panel = [
    bx(-wo, -wi, 0, roof, CAR_D0, dbo), bx(wi, wo, 0, roof, CAR_D0, dbo),   // side walls
    bx(-wi, wi, 0, 0.95, db, dbo), bx(-wi, wi, 2.2, roof, db, dbo),          // back wall below / above the mirror
    bx(-wi, -wi + 0.06, 0.95, 2.2, db - 0.002, db), bx(wi - 0.06, wi, 0.95, 2.2, db - 0.002, db),
  ];
  const steel = [
    // car front wall (return panels each side of the opening, transom) and the door frame
    bx(-wi, -o, 0, top, CAR_D0, CAR_IN), bx(o, wi, 0, top, CAR_D0, CAR_IN), bx(-o, o, DOOR_H, roof, CAR_D0, CAR_IN),
    bx(-o - 0.03, -o + 0.01, 0.02, DOOR_H + 0.03, CAR_IN - 0.002, CAR_IN + 0.012), bx(o - 0.01, o + 0.03, 0.02, DOOR_H + 0.03, CAR_IN - 0.002, CAR_IN + 0.012),
    bx(-o - 0.03, o + 0.03, DOOR_H - 0.01, DOOR_H + 0.03, CAR_IN - 0.002, CAR_IN + 0.012),
    // car sill, kick rails, handrails (sides and back) on brackets
    bx(-o, o, 0, 0.022, CAR_D0, CAR_IN + 0.03),
    bx(-wi, wi, 0.02, 0.12, db - 0.004, db), bx(-wi, -wi + 0.004, 0.02, 0.12, CAR_IN, db), bx(wi - 0.004, wi, 0.02, 0.12, CAR_IN, db),
    tube([-wi + 0.12, 0.9, db - 0.05], [wi - 0.12, 0.9, db - 0.05], 0.02),
    tube([-wi + 0.05, 0.9, CAR_IN + 0.3], [-wi + 0.05, 0.9, db - 0.12], 0.02),
    tube([wi - 0.05, 0.9, CAR_IN + 0.3], [wi - 0.05, 0.9, db - 0.12], 0.02),
    ...[[-wi + 0.12, db], [wi - 0.12, db]].map(([w, d]) => tube([w, 0.9, d - 0.05], [w, 0.9, d], 0.012)),
    ...[[-wi, CAR_IN + 0.3], [-wi, db - 0.12], [wi, CAR_IN + 0.3], [wi, db - 0.12]].map(([w, d]) => tube([w + Math.sign(-w) * 0.05, 0.9, d], [w, 0.9, d], 0.012)),
    // car operating panel on the side wall by the door (+w)
    bx(wi - 0.012, wi, 0.85, 1.55, CAR_IN + 0.08, CAR_IN + 0.26),
    // ceiling frame round the light panel
    bx(-wi, wi, top - 0.01, top + 0.02, CAR_IN, CAR_IN + 0.12), bx(-wi, wi, top - 0.01, top + 0.02, db - 0.12, db),
  ];
  const ceil = [bx(-wi, wi, top, roof, CAR_IN, db)];
  const floor = [bx(-wi, wi, 0, 0.02, CAR_IN, db)];
  const mirror = [bx(-wi + 0.06, wi - 0.06, 0.95, 2.2, db - 0.006, db)];
  const light = [bx(-wi + 0.1, wi - 0.1, top - 0.012, top - 0.002, CAR_IN + 0.14, db - 0.14)];
  return { panel: merge(panel), steel: merge(steel), ceil: merge(ceil), floor: merge(floor), mirror: merge(mirror), light: merge(light) };
}

// ---------- indicator and panel textures ----------
function indicatorCanvas() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 56;
  return c;
}
function drawIndicator(ctx, tag, dir) {
  ctx.fillStyle = '#07090b';
  ctx.fillRect(0, 0, 128, 56);
  ctx.fillStyle = '#ff9a2e';
  ctx.font = 'bold 40px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, 72, 30);
  if (dir) {
    ctx.beginPath();
    const y = 28, s = dir > 0 ? -1 : 1;
    ctx.moveTo(14, y - s * 10); ctx.lineTo(30, y - s * 10); ctx.lineTo(22, y + s * 10); ctx.closePath();
    ctx.fill();
  }
}
function copTexture(tags) {
  const c = document.createElement('canvas');
  const cols = 3, rows = Math.ceil(tags.length / cols);
  c.width = 96; c.height = Math.max(160, rows * 26 + 20);
  const x = c.getContext('2d');
  x.fillStyle = '#c3c7cb'; x.fillRect(0, 0, c.width, c.height);
  x.font = 'bold 11px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  tags.slice().reverse().forEach((t, i) => {
    const cx = 18 + (i % cols) * 30, cy = 16 + Math.floor(i / cols) * 26;
    x.fillStyle = '#8e9398'; x.beginPath(); x.arc(cx, cy, 10, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#e9ecee'; x.beginPath(); x.arc(cx, cy, 8, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#30353a'; x.fillText(t, cx, cy + 0.5);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: c.height / c.width };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

export class TowerLifts {
  constructor(data, group) {
    this.data = data;
    this.specs = liftSpecs(data);
    this.group = new THREE.Group();
    this.group.name = `${data.id}_lifts`;
    group.add(this.group);
    const mats = liftMaterials();
    const L = data.levels;
    this.cars = this.specs.map((s, i) => {
      const st = s.stops;
      // spread the cars over the building at start: ground, Connect, ground, mid floors
      const pick = [0, st.findIndex((k) => L[k].n === 20), 0, Math.floor(st.length * 0.35)][i % 4];
      // (pick 0 = the ground stop, not the lowest basement)
      const g0 = Math.max(0, st.findIndex((k) => L[k].n === 'G'));
      const k = st[pick <= 0 ? g0 : pick];
      return { s, i, k, y: L[k].y, v: 0, a: 0, state: 'idle', door: 0, target: 0, hold: 0, wait: 0, calls: new Set(), prof: null, dest: -1, dir: 0, tag: '', rider: false };
    });
    // per car: a group in lift-local space (x = w, z = d) moved to the car floor height
    const basis = (s) => new THREE.Matrix4().makeBasis(new THREE.Vector3(s.t[0], 0, s.t[1]), Y, new THREE.Vector3(-s.n[0], 0, -s.n[1]));
    for (const c of this.cars) {
      const s = c.s;
      const g = carGeometry(s);
      const root = new THREE.Group();
      root.name = `${data.id}_car${c.i}`;
      root.matrixAutoUpdate = false;
      c.basis = basis(s);
      c.root = root;
      for (const key of ['panel', 'steel', 'ceil', 'floor', 'mirror', 'light']) {
        const mesh = new THREE.Mesh(g[key], mats[key]);
        mesh.name = `${root.name}_${key}`;
        mesh.receiveShadow = key !== 'light';
        root.add(mesh);
      }
      // car doors (2 leaves) and the in-car indicator over the door
      c.carLeaves = [0, 1].map(() => { const m = new THREE.Mesh(LEAF_GEO(), mats.leaf); m.matrixAutoUpdate = false; root.add(m); return m; });
      c.canvas = indicatorCanvas();
      c.ctx = c.canvas.getContext('2d');
      c.tex = new THREE.CanvasTexture(c.canvas);
      c.tex.colorSpace = THREE.SRGBColorSpace;
      const ind = new THREE.MeshBasicMaterial({ map: c.tex, toneMapped: false });
      c.indMat = ind;
      const inCarInd = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.114), ind);
      inCarInd.position.set(0, DOOR_H + 0.1, CAR_IN + 0.003);
      root.add(inCarInd);
      // landing indicator and call button light (placed at the walker's level)
      c.landInd = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.175), ind);
      c.landInd.rotation.y = Math.PI;
      c.landInd.matrixAutoUpdate = false;
      c.callLit = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.004), mats.lit);
      c.callLit.matrixAutoUpdate = false;
      this.group.add(root, c.landInd, c.callLit);
      this.drawTag(c, true);
    }
    // in-car operating panel face (one texture per tower: its stops)
    const cop = copTexture(this.specs.length ? this.specs[0].stops.map((k) => levelTag(L[k].n)) : []);
    this.copMat = new THREE.MeshBasicMaterial({ map: cop.tex });
    for (const c of this.cars) {
      const h = Math.min(0.62, 0.16 * cop.aspect);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, h), this.copMat);
      const wi = c.s.W / 2 - CAR_SIDE;
      m.position.set(wi - 0.013, 1.2, CAR_IN + 0.17);
      m.rotation.y = -Math.PI / 2;
      c.root.add(m);
    }
    // landing door leaves: 2 per car per shown level
    this.leafMesh = new THREE.InstancedMesh(LEAF_GEO(), mats.leaf, this.cars.length * 2 * 3);
    this.leafMesh.name = `${data.id}_lift_leaves`;
    this.leafMesh.count = 0;
    this.leafMesh.frustumCulled = false;
    this.group.add(this.leafMesh);
    this.k = -2;
    this.dirty = true;
  }

  /** Car under / around lift-local test fn, by plan point: { car, d, w } of the shaft that contains (u, v), or null. */
  carAt(u, v) {
    for (const c of this.cars) {
      const s = c.s;
      const { d, w } = liftLocal(s, u, v);
      if (d >= -FRONT_OUT - 0.05 && d <= s.D + 0.01 && Math.abs(w) <= s.W / 2 + 0.01) return { car: c, d, w };
    }
    return null;
  }

  /** Stopped at level index k (doors may be moving), not travelling. */
  stoppedAt(c, k) { return c.state !== 'moving' && c.k === k; }

  /**
   * Floor height of a lift spot on level index k at plan (u, v), for collide.js (the raster blocks every shaft cell): the car
   * floor when the car stands at k, the doorway when its doors are open far enough; NaN elsewhere (never the empty shaft).
   */
  floorAt(k, u, v, y) {
    const hit = this.carAt(u, v);
    if (!hit) return NaN;
    const { car: c, d, w } = hit;
    if (!this.stoppedAt(c, k)) return NaN;
    if (inCar(c.s, d, w)) return y;
    if (inThreshold(c.s, d, w) && c.door >= OPEN_OK) return y;
    return NaN;
  }

  /** The car whose floor holds plan point (u, v) with a body pad, or null. */
  carHolding(u, v, pad = 0) {
    for (const c of this.cars) { const { d, w } = liftLocal(c.s, u, v); if (inCar(c.s, d, w, pad)) return c; }
    return null;
  }

  /** Call car c to level index k (a landing button or the car panel). Returns 'open' | 'called' | 'none'. */
  call(c, k) {
    if (!c.s.stops.includes(k)) return 'none';
    if (this.stoppedAt(c, k) && c.calls.size === 0) {
      c.target = 1; c.hold = HOLD_S; c.state = 'open';
      return 'open';
    }
    c.calls.add(k);
    return 'called';
  }

  /** From inside the car: go to level index k. The doors close straight away. */
  choose(c, k) {
    if (this.stoppedAt(c, k)) return this.call(c, k);
    c.calls.add(k);
    if (c.state !== 'moving' && c.state !== 'starting') { c.hold = Math.min(c.hold, 0.4); }
    return 'called';
  }

  /**
   * Advance every car. body = { u, v, r, k } walker inside this tower (plan coords), or null. Returns events
   * [{ type: 'ding' | 'open' | 'close' | 'depart', car }] and sets this.moved when anything visible changed.
   */
  step(dt, body) {
    const ev = [];
    let moved = false;
    const L = this.data.levels;
    for (const c of this.cars) {
      const s = c.s;
      let inDoor = false, aboard = false;
      if (body) {
        const { d, w } = liftLocal(s, body.u, body.v);
        aboard = inCar(s, d, w, -0.02) && Math.abs(L[c.k].y - body.y) < 0.3;
        // the body overlaps the doorway band (between the landing and the car floor) of this car's stop on the walker's level
        inDoor = body.k === c.k && Math.abs(w) < s.ow / 2 + body.r && d > -FRONT_OUT - body.r - 0.02 && d < CAR_IN + body.r;
        if (c.state === 'moving') aboard = c.rider;
      }
      if (c.state === 'moving') {
        const p = c.prof;
        p.t += dt;
        const a = along(p, p.t);
        c.y = p.y0 + p.sg * a.s;
        c.v = p.sg * a.v;
        c.a = p.sg * a.a;
        moved = true;
        if (p.t >= p.T) {
          c.y = L[c.dest].y; c.v = 0; c.a = 0;
          c.k = c.dest; c.calls.delete(c.k); c.dest = -1;
          c.state = 'open'; c.target = 1; c.hold = HOLD_S;
          ev.push({ type: 'ding', car: c });
        }
        if (this.drawTag(c)) moved = true;
        continue;
      }
      if (c.state === 'starting') {
        c.wait -= dt;
        if (c.wait <= 0) {
          const ride = aboard;
          c.rider = ride;
          c.prof = profile(c.y, L[c.dest].y, ride ? RIDE_V : EMPTY_V, ride ? RIDE_A : EMPTY_A);
          c.state = 'moving';
          ev.push({ type: 'depart', car: c });
        }
        continue;
      }
      // doors
      if (c.state === 'open') {
        if (c.target === 1 && c.door >= 1) {
          if (inDoor) c.hold = Math.max(c.hold, 1.2);
          c.hold -= dt;
          if (c.hold <= 0 && !inDoor) { c.target = 0; ev.push({ type: 'close', car: c }); }
        } else if (c.target === 0 && inDoor && c.door > 0) {
          c.target = 1; c.hold = 1.5; ev.push({ type: 'open', car: c });   // the doors reopen on the walker
        }
      }
      if (c.door !== c.target) {
        const was = c.door;
        c.door = c.target > c.door ? Math.min(1, c.door + dt / DOOR_S) : Math.max(0, c.door - dt / DOOR_S);
        if (was === 0 && c.target === 1) ev.push({ type: 'open', car: c });
        moved = true;
      }
      if (c.state === 'open' && c.target === 0 && c.door === 0) c.state = 'idle';
      if (c.state === 'idle' && c.calls.size) {
        // nearest call first
        let best = -1, bd = Infinity;
        for (const k of c.calls) { const dd = Math.abs(L[k].y - c.y); if (dd < bd) { bd = dd; best = k; } }
        if (best === c.k) { c.calls.delete(best); c.state = 'open'; c.target = 1; c.hold = HOLD_S; ev.push({ type: 'ding', car: c }); }
        else { c.dest = best; c.dir = Math.sign(L[best].y - c.y); c.state = 'starting'; c.wait = START_S; this.drawTag(c, true); }
      }
      if (c.state === 'idle' && c.dir) { c.dir = 0; this.drawTag(c, true); }
    }
    this.moved = moved || this.dirty;
    return ev;
  }

  /** Redraw a car's indicator when its floor or direction changed. */
  drawTag(c, force = false) {
    const L = this.data.levels;
    let k = 0;
    for (let i = 0; i < L.length; i++) if (L[i].y <= c.y + 1.2) k = i;
    let t = levelTag(L[k].n);
    // between two stops that skip floors (G -> 6: floors 1-5 are not built yet) count the floors passed
    const num = (n) => (n === 'G' ? 0 : n === 'B1' ? -1 : n === 'B2' ? -2 : typeof n === 'number' ? n : NaN);
    const a = num(L[k].n), b = L[k + 1] ? num(L[k + 1].n) : NaN;
    if (b - a > 1) {
      const m = Math.min(b - 1, a + Math.floor((c.y - L[k].y) / ((L[k + 1].y - L[k].y) / (b - a)) + 0.25));
      if (m > a) t = String(m);
    }
    const dir = c.state === 'moving' || c.state === 'starting' ? c.dir : 0;
    const tag = `${t}|${dir}`;
    if (tag === c.tag && !force) return false;
    c.tag = tag;
    drawIndicator(c.ctx, t, dir);
    c.tex.needsUpdate = true;
    return true;
  }

  /** Write meshes for the walker's level index k (cars near it, landing leaves on k-1..k+1, indicators and call lights on k). */
  write(k, h) {
    const L = this.data.levels;
    if (!this.moved && k === this.k) return false;
    this.k = k;
    this.dirty = false;
    const yk = L[k] ? L[k].y : 0;
    let n = 0;
    for (const c of this.cars) {
      const s = c.s;
      // car: visible when within two storeys of the walker (riding through the podium the walker is far above level k)
      c.root.visible = Math.abs(c.y - (h === undefined ? yk : h)) < 7;
      if (c.root.visible) {
        _m.copy(c.basis).setPosition(s.o[0], c.y, s.o[1]);
        c.root.matrix.copy(_m);
        c.root.matrixWorldNeedsUpdate = true;
        const f = this.stoppedAt(c, c.k) ? easeDoor(c.door) : 0;
        leafPair(s, f, CAR_DOOR_D0, CAR_DOOR_D1, 0, (i, m) => c.carLeaves[i].matrix.copy(m));
      }
      for (const li of [k - 1, k, k + 1]) {
        if (!L[li] || !s.stops.includes(li)) continue;
        const f = this.stoppedAt(c, li) ? easeDoor(c.door) : 0;
        leafPair(s, f, LAND_D0, LAND_D1, L[li].y, (i, m) => { _m.multiplyMatrices(c.basis, m); _m.elements[12] += s.o[0]; _m.elements[14] += s.o[1]; this.leafMesh.setMatrixAt(n++, _m); });
      }
      const serves = s.stops.includes(k);
      c.landInd.visible = serves;
      c.callLit.visible = serves && c.calls.has(k);
      if (serves) {
        placeLocal(c, 0, yk + DOOR_H + 0.24, -FRONT_OUT - 0.018, c.landInd.matrix, Math.PI);
        const cp = callPanel(s);
        placeLocal(c, cp.w, yk + cp.y + 0.05, cp.d - 0.009, c.callLit.matrix, 0);
      }
    }
    this.leafMesh.count = n;
    this.leafMesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  get busy() { return this.cars.some((c) => c.state !== 'idle' || c.door !== c.target || c.calls.size); }

  /**
   * E prompt target on level index k for a walker at plan (u, v) facing (fu, fv): the call panel of a car serving k within
   * reach and in view, or the car the walker stands in. { car, kind: 'call' | 'car', dist } or null.
   */
  focus(k, u, v, fu, fv) {
    const inside = this.carHolding(u, v, -0.05);
    if (inside && this.stoppedAt(inside, k)) return { car: inside, kind: 'car', dist: 0 };
    if (inside) return { car: inside, kind: 'riding', dist: 0 };
    let best = null;
    for (const c of this.cars) {
      const s = c.s;
      if (!s.stops.includes(k)) continue;
      const cp = callPanel(s);
      const [pu, pv] = liftPlan(s, cp.w, cp.d);
      const du = pu - u, dv = pv - v, dist = Math.hypot(du, dv);
      if (dist > FOCUS_DIST) continue;
      // standing in front of the shaft (landing side) only
      if (liftLocal(s, u, v).d > -FRONT_OUT - 0.1) continue;
      const dot = (du * fu + dv * fv) / (dist || 1);
      // also the doors themselves: facing the door opening counts as facing the panel
      const [ou, ov] = liftPlan(s, 0, -FRONT_OUT);
      const dd = Math.hypot(ou - u, ov - v), dotD = ((ou - u) * fu + (ov - v) * fv) / (dd || 1);
      const ok = dist < FOCUS_NEAR || dot > FOCUS_DOT || (dd < 2 && dotD > 0.8);
      if (!ok) continue;
      const score = Math.min(dist, dd) - Math.max(dot, dotD) * 0.5;
      if (!best || score < best.score) best = { car: c, kind: 'call', dist: Math.min(dist, dd), score };
    }
    return best;
  }

  dispose() {
    for (const c of this.cars) {
      c.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      c.tex.dispose(); c.indMat.dispose();
      c.landInd.geometry.dispose(); c.callLit.geometry.dispose();
    }
    this.copMat.map.dispose(); this.copMat.dispose();
    this.leafMesh.geometry.dispose(); this.leafMesh.dispose();
    this.group.removeFromParent();
  }
}

let _leaf = null;
/** Unit door leaf (1 m wide, centred, 1 m tall from 0, 1 m deep, centred) with a vertical brushed groove; scaled per use. */
function LEAF_GEO() {
  if (!_leaf) _leaf = bx(-0.5, 0.5, 0, 1, -0.5, 0.5);
  return _leaf.clone();
}

/** Leaf matrices (lift-local) of a centre-opening pair at open fraction f, between depths d0..d1, base y. */
const _lm = new THREE.Matrix4();
function leafPair(s, f, d0, d1, y, out) {
  const pw = s.ow / 2 + 0.02;
  const slide = f * (pw - 0.03);
  for (let i = 0; i < 2; i++) {
    const sg = i === 0 ? -1 : 1;
    const cx = sg * (pw / 2 + 0.002 + slide);   // 4 mm meeting gap: the seam shows
    _lm.makeScale(pw, DOOR_H - 0.03, d1 - d0);
    _lm.setPosition(cx, y + 0.025, (d0 + d1) / 2);
    out(i, _lm);
  }
}

/** Matrix in the lifts group (tower-local) for lift-local (w, y, d), turned by ry about Y in lift space. */
function placeLocal(c, w, y, d, out, ry) {
  const s = c.s;
  const [u, v] = liftPlan(s, w, d);
  _q.setFromAxisAngle(Y, ry);
  _m.makeRotationFromQuaternion(_q);
  out.multiplyMatrices(c.basis, _m);
  out.setPosition(u, y, v);
}
