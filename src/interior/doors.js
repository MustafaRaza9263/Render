import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { interiorMaterials } from './mats.js';
import { detailMaps, detail, useEnv } from './surface.js';

// Door leaves (PR-4). Each DWG door line with a `leaves` record (FORMAT.md) gets one leaf, a pair of leaves, or a pocket
// slider, hung in the PR-C frame. Leaves are drawn with one InstancedMesh per part and plan, written only for the
// levels the tower shows (the walker's level +-1). A door's state is per level: fraction f in 0..1 of its open swing
// (or slide), eased on display. A leaf that is not fully open blocks the walker (collide.js standAt); a fully open one
// does not. The swing stops where the leaf would touch the walker, so a closing door never traps anyone.

const M = 0.01;
export const LEAF_T = 0.04;      // leaf thickness (m)
export const LEAF_Y0 = 0.025;    // leaf bottom above the finished level (the floor finish is 0.02)
export const LEAF_Y1 = 2.075;    // leaf top: 5 mm under the frame head (DOOR_HEAD 2.13 - FRAME_W 0.05)
const JAMB = 0.025;              // half jamb width (build.js FRAME_W / 2): the jambs are centred on the door line ends
const GAP = 0.004;               // clearance at the meeting stiles of a pair and at the lock jamb
const PIVOT_OFF = 0.06;          // hinge axis this far off the wall centre line on the swing side (inside the 0.2 m frame)
const SLIDE_K = 0.92;            // a pocket slider runs this much of its width into the wall
export const OPEN_S = 0.5;       // seconds for a full open or close
const BODY_PAD = 0.02;           // leaf half thickness counted against the walker's radius
const FOCUS_DIST = 1.8;          // E prompt: door within this of the walker (m) ...
const FOCUS_DOT = 0.5;           // ... and in front of the view (cos 60 deg), or within FOCUS_NEAR
const FOCUS_NEAR = 0.7;
/** Closed or open when a level is first shown. */
export const DEFAULT_OPEN = { entry: 0, stair: 0, bath: 0, room: 1, slide: 0, glass: 0, service: 0 };
export const DOOR_NAME = { entry: 'flat door', stair: 'stair door', bath: 'door', room: 'door', slide: 'balcony door', glass: 'glass door', service: 'door' };
const PART_OF = { entry: 'wood', room: 'paint', bath: 'paint', stair: 'steel', service: 'steel' };

export const easeDoor = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

// ---------- geometry (leaf-local: x 0..1 from the hinge along the closed leaf, scaled by the leaf width; y up; z across) ----------
function box(x0, x1, y0, y1, z0, z1) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  g.deleteAttribute('uv');
  return g.toNonIndexed();
}
function cyl(r, h, x, y, z) {
  const g = new THREE.CylinderGeometry(r, r, h, 10, 1, false);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  g.deleteAttribute('uv');
  return g.toNonIndexed();
}
const merged = (list) => { const g = mergeGeometries(list, false); for (const x of list) x.dispose(); g.computeBoundingSphere(); return g; };
const T2 = LEAF_T / 2;
let GEO = null;
/** Shared part geometries, built once. */
export function doorGeometries() {
  if (GEO) return GEO;
  const VX0 = 0.56, VX1 = 0.8, VY0 = 1.2, VY1 = 1.8;   // stair door vision panel
  GEO = {
    // flat entrance: solid wood leaf with two raised panels each face
    wood: merged([box(0, 1, LEAF_Y0, LEAF_Y1, -T2, T2),
      ...[-1, 1].flatMap((s) => [box(0.17, 0.83, 1.18, 1.86, s * T2 - 0.003, s * T2 + 0.003), box(0.17, 0.83, 0.22, 1.0, s * T2 - 0.003, s * T2 + 0.003)])]),
    // internal doors: flush painted leaf
    paint: box(0, 1, LEAF_Y0, LEAF_Y1, -T2, T2),
    // stair / fire door: steel leaf round a vision panel, kick plate both faces
    steel: merged([box(0, VX0, LEAF_Y0, LEAF_Y1, -T2, T2), box(VX1, 1, LEAF_Y0, LEAF_Y1, -T2, T2),
      box(VX0, VX1, LEAF_Y0, VY0, -T2, T2), box(VX0, VX1, VY1, LEAF_Y1, -T2, T2),
      box(0.03, 0.97, LEAF_Y0 + 0.01, 0.28, -T2 - 0.002, T2 + 0.002)]),
    vision: box(VX0, VX1, VY0, VY1, -0.004, 0.004),
    // pocket slider / glass doors: aluminium frame round a glass pane
    alu: merged([box(0, 0.035, LEAF_Y0, LEAF_Y1, -0.025, 0.025), box(0.965, 1, LEAF_Y0, LEAF_Y1, -0.025, 0.025),
      box(0.035, 0.965, LEAF_Y0, LEAF_Y0 + 0.09, -0.025, 0.025), box(0.035, 0.965, LEAF_Y1 - 0.05, LEAF_Y1, -0.025, 0.025)]),
    glass: box(0.035, 0.965, LEAF_Y0 + 0.09, LEAF_Y1 - 0.05, -0.005, 0.005),
    // lever handle, both faces (not scaled with the leaf): rose + neck + lever pointing back to the hinge
    handle: merged([-1, 1].flatMap((s) => [cyl(0.028, 0.012, 0, 0, s * (T2 + 0.006)), cyl(0.009, 0.05, 0, 0, s * (T2 + 0.03)),
      box(-0.12, 0.012, -0.009, 0.009, s * (T2 + 0.046), s * (T2 + 0.064))])),
    // flush pull for sliders: a vertical bar both faces
    pull: merged([-1, 1].flatMap((s) => [box(-0.012, 0.012, -0.2, 0.2, s * 0.025, s * 0.045)])),
  };
  return GEO;
}

let MATS = null;
export function doorMaterials() {
  if (MATS) return MATS;
  const base = interiorMaterials();
  const std = (p) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, ...p });
  // PR-D: walnut veneer with grain (leaf-local projection, so the grain swings with the leaf), satin paint, painted steel,
  // physical glass (slight green-grey tint, env reflections), brushed aluminium; all on the indoor environment probe
  const D = detailMaps();
  const v2 = (k) => new THREE.Vector2(k, k);
  const glass = (p) => useEnv(new THREE.MeshPhysicalMaterial({ roughness: 0.04, metalness: 0, ior: 1.5, specularIntensity: 1, transparent: true, depthWrite: false, ...p }), 1.2);
  MATS = {
    wood: useEnv(detail(std({ name: 'door_wood', color: '#7a5539', roughness: 0.42, map: D.wood, normalMap: D.woodN, normalScale: v2(0.25), roughnessMap: D.paintR }), { map: 1.1, nor: 1.1, rough: 0.8 }), 0.8),
    paint: useEnv(detail(std({ name: 'door_paint', color: '#ebe9e4', roughness: 0.5, normalMap: D.paintN, normalScale: v2(0.12) }), { nor: 0.5 }), 0.8),
    steel: useEnv(detail(std({ name: 'door_steel', color: '#7d8a86', roughness: 0.42, metalness: 0.35, normalMap: D.paintN, normalScale: v2(0.1), roughnessMap: D.paintR }), { nor: 0.4, rough: 0.8 }), 0.9),
    vision: glass({ name: 'door_vision', color: '#c4d4d3', opacity: 0.3 }),
    alu: useEnv(detail(std({ name: 'door_alu', color: '#b7bcc0', roughness: 0.35, metalness: 0.8, normalMap: D.brushN, normalScale: v2(0.06), roughnessMap: D.brushR }), { nor: 0.3, rough: 0.5 }), 1),
    glass: glass({ name: 'door_glass', color: '#cfe0df', opacity: 0.2 }),
    handle: base.rail,
    pull: base.rail,
  };
  return MATS;
}

// ---------- door records ----------
/**
 * Door records for one plan (tower-local metres), for the door lines whose frame build.js draws (`drawn[i]`).
 * { i, type, a, b, t, n, L, mid, open (rad), slide, leaves: [{ p (pivot or closed origin), d (closed direction), w }] }.
 * keep(dr) -> false drops a door (tower.js: a door with no walkable floor on one side, e.g. a DWG slider in the GLB facade glazing).
 */
export function planDoors(plan, drawn, keep = null) {
  const out = [];
  if (!plan.leaves) return out;
  plan.doors.forEach((d, i) => {
    const lf = plan.leaves[i];
    if (!lf || (drawn && !drawn[i])) return;
    const [hinge, side, type, openDeg] = lf;
    const au = d[0] * M, av = d[1] * M, bu = d[2] * M, bv = d[3] * M;
    const L = Math.hypot(bu - au, bv - av);
    if (L < 0.5) return;
    const t = [(bu - au) / L, (bv - av) / L];
    const n = [-t[1] * side, t[0] * side];
    const clear = L - 2 * JAMB;
    const leaf = (eu, ev, du, dv, w, off) => ({ p: [eu + du * JAMB + n[0] * off, ev + dv * JAMB + n[1] * off], d: [du, dv], w });
    const leaves = [];
    const slide = type === 'slide' || type === 'glass';
    if (slide && hinge === 2) {
      // a pair of sliders parting from the middle (automatic glass doors): each covers half the opening, then runs outwards
      const w = clear / 2, mu = (au + bu) / 2, mv = (av + bv) / 2;
      leaves.push({ p: [mu + n[0] * PIVOT_OFF, mv + n[1] * PIVOT_OFF], d: [t[0], t[1]], w }, { p: [mu + n[0] * PIVOT_OFF, mv + n[1] * PIVOT_OFF], d: [-t[0], -t[1]], w });
    } else if (slide) {
      // the panel's closed origin is the jamb it closes against; it runs towards the `hinge` end, into the wall
      if (hinge === 1) leaves.push(leaf(au, av, t[0], t[1], clear, PIVOT_OFF));
      else leaves.push(leaf(bu, bv, -t[0], -t[1], clear, PIVOT_OFF));
    } else if (hinge === 2) {
      const w = clear / 2 - GAP;
      leaves.push(leaf(au, av, t[0], t[1], w, PIVOT_OFF), leaf(bu, bv, -t[0], -t[1], w, PIVOT_OFF));
    } else if (hinge === 0) leaves.push(leaf(au, av, t[0], t[1], clear - GAP, PIVOT_OFF));
    else leaves.push(leaf(bu, bv, -t[0], -t[1], clear - GAP, PIVOT_OFF));
    const r = L + 0.6;
    const mid = [(au + bu) / 2, (av + bv) / 2];
    const dr = { i, type, a: [au, av], b: [bu, bv], t, n, L, mid, slide, open: THREE.MathUtils.degToRad(openDeg || 90), leaves,
      box: [mid[0] - r, mid[1] - r, mid[0] + r, mid[1] + r] };
    if (!keep || keep(dr)) out.push(dr);
  });
  return out;
}

/** Leaf segment [u0, v0, u1, v1] of leaf `lf` of door `dr` at displayed fraction e (0 closed .. 1 open). */
export function leafSeg(dr, lf, e, out = [0, 0, 0, 0]) {
  if (dr.slide) {
    // closed: the panel runs from its closing jamb (p) over the opening; opening slides it along d into the pocket
    const s = e * lf.w * SLIDE_K;
    out[0] = lf.p[0] + lf.d[0] * s; out[1] = lf.p[1] + lf.d[1] * s;
    out[2] = out[0] + lf.d[0] * lf.w; out[3] = out[1] + lf.d[1] * lf.w;
    return out;
  }
  const c = Math.cos(e * dr.open), s = Math.sin(e * dr.open);
  const du = c * lf.d[0] + s * dr.n[0], dv = c * lf.d[1] + s * dr.n[1];
  out[0] = lf.p[0]; out[1] = lf.p[1]; out[2] = lf.p[0] + du * lf.w; out[3] = lf.p[1] + dv * lf.w;
  return out;
}

/** Distance from (u, v) to segment s. */
export function segDist(s, u, v) {
  const dx = s[2] - s[0], dz = s[3] - s[1];
  const k = Math.max(0, Math.min(1, ((u - s[0]) * dx + (v - s[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(u - (s[0] + k * dx), v - (s[1] + k * dz));
}
const _seg = [0, 0, 0, 0];
/** True when door dr at displayed fraction e would overlap a body of radius r at (u, v). Fully open never blocks. */
export function doorHits(dr, e, u, v, r) {
  if (e >= 0.999) return false;
  if (u < dr.box[0] - r || u > dr.box[2] + r || v < dr.box[1] - r || v > dr.box[3] + r) return false;
  for (const lf of dr.leaves) if (segDist(leafSeg(dr, lf, e, _seg), u, v) < r + BODY_PAD) return true;
  return false;
}

const PUSH_MAX = 0.06;           // m per frame a swinging leaf may nudge the walker out of its path
/**
 * Nudge (local [du, dv]) that moves a body of radius r at (u, v) clear of door dr's leaves at displayed fraction e, or
 * null when they do not touch.
 */
export function pushOut(dr, e, u, v, r) {
  let best = null, bd = Infinity;
  for (const lf of dr.leaves) {
    const s = leafSeg(dr, lf, e, _seg);
    const dx = s[2] - s[0], dz = s[3] - s[1];
    const k = Math.max(0, Math.min(1, ((u - s[0]) * dx + (v - s[1]) * dz) / (dx * dx + dz * dz || 1)));
    const cu = s[0] + k * dx, cv = s[1] + k * dz, d = Math.hypot(u - cu, v - cv);
    if (d < r + BODY_PAD && d < bd) {
      bd = d;
      // out of the swept circle, radially from the hinge (always clear of the swing once beyond the leaf), else away
      // from the leaf
      const ru = u - lf.p[0], rv = v - lf.p[1], rd = Math.hypot(ru, rv);
      let nu, nv;
      if (rd > 0.05 && rd < lf.w + r + BODY_PAD) { nu = ru / rd; nv = rv / rd; }
      else { nu = d > 1e-4 ? (u - cu) / d : -dr.n[0]; nv = d > 1e-4 ? (v - cv) / d : -dr.n[1]; }
      const m = Math.min(PUSH_MAX, r + BODY_PAD - d + 0.005);
      best = [nu * m, nv * m];
    }
  }
  return best;
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
const _h = new THREE.Matrix4(), _un = new THREE.Matrix4(), _inv = new THREE.Matrix4();
const Y = new THREE.Vector3(0, 1, 0);
/** Leaf matrix (group-local) for a leaf at displayed fraction e on a floor at height y. */
export function leafMatrix(dr, lf, e, y, out) {
  let ox = lf.p[0], oz = lf.p[1], du = lf.d[0], dv = lf.d[1];
  if (dr.slide) { const s = e * lf.w * SLIDE_K; ox += du * s; oz += dv * s; }
  else {
    const c = Math.cos(e * dr.open), s = Math.sin(e * dr.open);
    const nu = c * du + s * dr.n[0], nv = c * dv + s * dr.n[1]; du = nu; dv = nv;
  }
  _q.setFromAxisAngle(Y, Math.atan2(-dv, du));
  _p.set(ox, y, oz);
  return out.compose(_p, _q, _s.set(lf.w, 1, 1));
}

/**
 * One plan's door leaves: records, per-level state and the instanced parts. `levels` = the level indices that use the
 * plan; `ys` = their floor heights.
 */
export class PlanDoors {
  constructor(plan, drawn, levels, ys, group, name, keep = null) {
    this.defs = planDoors(plan, drawn, keep);
    this.levels = levels;
    this.ys = ys;
    this.state = new Map();   // `${level}:${i}` -> f (only doors moved away from their default)
    this.anim = new Map();    // key -> { li, dr, f, target, held }
    this.push = null;         // after step(): local [du, dv] nudge for the walker in the path of a swinging leaf, or null
    this.meshes = {};
    this.shown = [];
    this.dirty = true;
    if (!this.defs.length) return;
    const geo = doorGeometries(), mats = doorMaterials();
    const count = {};
    const add = (k, n = 1) => { count[k] = (count[k] || 0) + n; };
    for (const dr of this.defs) {
      const n = dr.leaves.length;
      if (dr.slide) { add('alu', n); add('glass', n); add('pull', n); continue; }
      const part = PART_OF[dr.type] || 'paint';
      add(part, n); add('handle', n);
      if (part === 'steel') add('vision', n);
    }
    for (const [k, c] of Object.entries(count)) {
      const mesh = new THREE.InstancedMesh(geo[k], mats[k], c * 3);
      mesh.name = `${name}_door_${k}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      if (k === 'glass' || k === 'vision') mesh.renderOrder = 2;
      group.add(mesh);
      this.meshes[k] = mesh;
    }
  }

  /** Current fraction (0..1 of the open swing) of door dr on level index li. */
  frac(li, dr) {
    const v = this.state.get(`${li}:${dr.i}`);
    return v === undefined ? DEFAULT_OPEN[dr.type] ?? 0 : v;
  }

  /** True when a not-fully-open leaf on level li overlaps a body of radius r at (u, v). */
  blocks(li, u, v, r) {
    for (const dr of this.defs) if (doorHits(dr, easeDoor(this.frac(li, dr)), u, v, r)) return true;
    return false;
  }

  /** Start opening or closing door dr on level li. Returns the new target (1 open, 0 closed). */
  toggle(li, dr) {
    const key = `${li}:${dr.i}`;
    const a = this.anim.get(key);
    const f = a ? a.f : this.frac(li, dr);
    const target = a ? 1 - a.target : f > 0.5 ? 0 : 1;
    this.anim.set(key, { li, dr, f, target, held: 0 });
    return target;
  }

  /** Set (or animate) door dr on level li to target. */
  set(li, dr, target, now = false) {
    const key = `${li}:${dr.i}`;
    if (now) { this.anim.delete(key); this.state.set(key, target); this.dirty = true; return; }
    const a = this.anim.get(key);
    if (a) { a.target = target; return; }
    if (this.frac(li, dr) !== target) this.anim.set(key, { li, dr, f: this.frac(li, dr), target, held: 0 });
  }

  /** Advance the moving doors. body = { li, u, v, r } (the walker on this plan) or null. Returns true when a leaf moved. */
  step(dt, body) {
    this.push = null;
    if (!this.anim.size) return false;
    let moved = false;
    for (const [key, a] of this.anim) {
      const dir = Math.sign(a.target - a.f);
      let f = a.f + dir * (dt / OPEN_S);
      f = dir > 0 ? Math.min(a.target, f) : Math.max(a.target, f);
      // the leaf never moves into the walker (no trapping): a swinging leaf nudges them out of its path and carries on
      // once they are clear; where they cannot move (or a slider meets them) it waits
      if (body && body.li === a.li && doorHits(a.dr, easeDoor(f), body.u, body.v, body.r) && !doorHits(a.dr, easeDoor(a.f), body.u, body.v, body.r)) {
        a.held += dt;
        if (!a.dr.slide) {
          const p = pushOut(a.dr, easeDoor(f), body.u, body.v, body.r);
          if (p) this.push = this.push ? [this.push[0] + p[0], this.push[1] + p[1]] : p;
        }
        continue;
      }
      a.f = f;
      this.state.set(key, f);
      moved = true;
      if (f === a.target) this.anim.delete(key);
    }
    if (moved) this.dirty = true;
    return moved;
  }

  get busy() { return this.anim.size > 0; }

  /** Write the instances for the shown level indices (the walker's level +-1). */
  write(shown) {
    if (!this.defs.length) return;
    if (!this.dirty && shown.length === this.shown.length && shown.every((x, k) => x === this.shown[k])) return;
    this.dirty = false;
    this.shown = shown.slice();
    const n = {};
    for (const k of Object.keys(this.meshes)) n[k] = 0;
    const put = (k, m) => { const mesh = this.meshes[k]; if (mesh) mesh.setMatrixAt(n[k]++, m); };
    for (const li of shown) {
      const y = this.ys[this.levels.indexOf(li)];
      for (const dr of this.defs) {
        const e = easeDoor(this.frac(li, dr));
        for (const lf of dr.leaves) {
          leafMatrix(dr, lf, e, y, _m);
          // the same frame without the width scale, for the handles
          _un.copy(_m).multiply(_inv.makeScale(1 / lf.w, 1, 1));
          if (dr.slide) {
            put('alu', _m); put('glass', _m);
            put('pull', _h.copy(_un).multiply(_inv.makeTranslation(0.08, 1.05, 0)));   // at the leading stile
            continue;
          }
          const part = PART_OF[dr.type] || 'paint';
          put(part, _m);
          if (part === 'steel') put('vision', _m);
          put('handle', _h.copy(_un).multiply(_inv.makeTranslation(lf.w - 0.065, 1.0, 0)));   // 65 mm in from the lock edge
        }
      }
    }
    for (const [k, mesh] of Object.entries(this.meshes)) { mesh.count = n[k]; mesh.instanceMatrix.needsUpdate = true; }
  }

  /**
   * The door the walker faces on level li: within FOCUS_DIST of (u, v) and in front of the view (fu, fv), with the
   * plan grid walkable on the way (`clearFn(u0, v0, u1, v1)`). { dr, d } or null.
   */
  focus(li, u, v, fu, fv, clearFn) {
    let best = null, bs = Infinity;
    for (const dr of this.defs) {
      const qu = dr.mid[0] - u, qv = dr.mid[1] - v;
      const d = Math.hypot(qu, qv);
      if (d > FOCUS_DIST) continue;
      const dot = d > 1e-3 ? (qu * fu + qv * fv) / d : 1;
      if (dot < FOCUS_DOT && d > FOCUS_NEAR) continue;
      if (clearFn && !clearFn(u, v, dr.mid[0], dr.mid[1])) continue;
      const s = d * (2 - dot);
      if (s < bs) { bs = s; best = { dr, d, li }; }
    }
    return best;
  }

  dispose() {
    for (const mesh of Object.values(this.meshes)) { mesh.removeFromParent(); mesh.dispose(); }
    this.meshes = {};
  }
}
