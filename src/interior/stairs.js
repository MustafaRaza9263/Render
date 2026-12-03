import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cmRect, shaftRect } from './raster.js';

// Dog-leg stairs: layout maths, step heights for collision, and geometry.
// Stair space: t runs along the travel axis from the floor-landing end of the tread box (t = 0) to the mid-landing end
// (t = Lb); c is the tower-local cross-axis coordinate. Flight 1 climbs from landing A to landing B in lane `up`
// (0 = lower c half, 1 = upper; flip it in the data to swap lanes), flight 2 climbs back to the next landing A in the
// other lane. Between two stops (levels) of height H there are p flight pairs of r risers each: n0 = round(H / riser),
// p = ceil(n0 / 20), r = round(n0 / 2p), riser e = H / 2pr, tread T = Lb / (r - 1).

export const DIV = 0.1;          // lane divider (balustrade) thickness (m)
const PAD = 0.06;                // shaft rect padding so raster rounding never leaves a gap (m)
const LAND_T = 0.2;              // landing slab thickness
const SOFFIT_T = 0.16;           // flight slab thickness under the steps
const RAIL_H = 0.9;              // handrail height above the nosing line
const RAIL_W = 0.05;
const WALL_T = 0.2;
const HEAD = 2.9;                // roof head room clear height above the roof landing

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Riser layout for one rise H with a target riser. */
export function riserPlan(H, target) {
  const n0 = Math.max(4, Math.round(H / target));
  const p = Math.ceil(n0 / 20);
  const r = Math.max(2, Math.round(n0 / (2 * p)));
  return { p, r, e: H / (2 * p * r) };
}

/** Per-stair layout, cached on data. */
export function stairInfo(data) {
  if (data._stairs) return data._stairs;
  const L = data.levels;
  const target = data.consts.riser;
  data._stairs = data.stairs.map((st) => {
    const box = cmRect(st.box);
    const ax = st.ax, ay = 1 - ax;
    const Lb = box[2 + ax] - box[ax];
    const i0 = L.findIndex((l) => String(l.n) === String(st.from));
    const i1 = L.findIndex((l) => String(l.n) === String(st.to));
    const segs = [];
    for (let i = i0; i < i1; i++) {
      const rp = riserPlan(L[i + 1].y - L[i].y, target);
      segs.push({ y0: L[i].y, y1: L[i + 1].y, ...rp, T: Lb / (rp.r - 1) });
    }
    return {
      st, ax, ay, Lb,
      s: -st.enter,                                  // t grows with the axis coordinate when landing A is at the low end
      o: st.enter < 0 ? box[ax] : box[2 + ax],       // axis coordinate of t = 0
      c0: box[ay], c1: box[2 + ay], cm: (box[ay] + box[2 + ay]) / 2,
      up: st.up ? 1 : 0, dA: st.dA / 100, dB: st.dB / 100,
      rect: shaftRect(st), segs, yLo: L[i0].y, yHi: L[i1].y,
    };
  });
  return data._stairs;
}

/** The stair shaft containing local (u, v) for a walker near height h: { si, t, c } or null. */
export function stairAt(data, u, v, h) {
  for (const si of stairInfo(data)) {
    if (h < si.yLo - 0.5 || h > si.yHi + 0.5) continue;
    const r = si.rect;
    if (u < r[0] - PAD || u > r[2] + PAD || v < r[1] - PAD || v > r[3] + PAD) continue;
    const a = si.ax === 0 ? u : v;
    return { si, t: si.s * (a - si.o), c: si.ax === 0 ? v : u };
  }
  return null;
}

export const inTread = (p) => p.t > 0 && p.t < p.si.Lb;

/** Step height under stair point p nearest to h (landings, then one riser per tread); NaN when none is within tol. */
export function stairHeight(p, h, tol) {
  const { si, t, c } = p;
  const lane = c < si.cm ? 0 : 1;
  let best = NaN, bd = Infinity;
  for (const g of si.segs) {
    if (h < g.y0 - 0.6 || h > g.y1 + 0.6) continue;
    for (let j = 0; j < g.p; j++) {
      const base = g.y0 + 2 * j * g.r * g.e;
      let y;
      if (t <= 0) y = base;
      else if (t >= si.Lb) y = base + g.r * g.e;
      else if (lane === si.up) y = base + clamp(Math.floor(t / g.T) + 1, 1, g.r - 1) * g.e;
      else y = base + (g.r + clamp(Math.floor((si.Lb - t) / g.T) + 1, 1, g.r - 1)) * g.e;
      const d = Math.abs(y - h);
      if (d < bd) { bd = d; best = y; }
    }
    if (t <= 0 && Math.abs(g.y1 - h) < bd) { bd = Math.abs(g.y1 - h); best = g.y1; }
  }
  return bd <= tol ? best : NaN;
}

// ---------- geometry ----------

function clean(g) {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  return out;
}

/** Axis-aligned box in stair space (x = t, z = c). */
function box(t0, t1, c0, c1, y0, y1) {
  const g = new THREE.BoxGeometry(Math.abs(t1 - t0), Math.abs(y1 - y0), Math.abs(c1 - c0));
  g.translate((t0 + t1) / 2, (y0 + y1) / 2, (c0 + c1) / 2);
  return clean(g);
}

/** Sloped bar in stair space whose top edge runs from (tA, yA) to (tB, yB) with tA < tB, thickness th below it, across c0..c1. */
function slope(tA, yA, tB, yB, c0, c1, th) {
  const dt = tB - tA, dy = yB - yA;
  const len = Math.hypot(dt, dy);
  const g = new THREE.BoxGeometry(len, th, Math.abs(c1 - c0));
  g.rotateZ(Math.atan2(dy, dt));
  const nt = -dy / len, ny = dt / len;          // up-facing normal of the slope (dt > 0)
  g.translate((tA + tB) / 2 - (nt * th) / 2, (yA + yB) / 2 - (ny * th) / 2, (c0 + c1) / 2);
  return clean(g);
}

/** Stair space -> tower-local matrix (x = u, z = v). */
function stairMatrix(si) {
  const m = new THREE.Matrix4();
  if (si.ax === 0) m.set(si.s, 0, 0, si.o, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  else m.set(0, 0, 1, 0, 0, 1, 0, 0, si.s, 0, 0, si.o, 0, 0, 0, 1);
  return m;
}

/** Apply m and keep triangles front-facing when m mirrors. */
function place(g, m) {
  g.applyMatrix4(m);
  if (m.determinant() < 0) {
    for (const name of ['position', 'normal']) {
      const a = g.attributes[name].array;
      for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const x = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = x; }
    }
  }
  return g;
}

function merge(list) {
  if (!list.length) return null;
  const g = mergeGeometries(list, false);
  for (const x of list) x.dispose();
  g.computeBoundingSphere();
  return g;
}

function lanes(si) {
  const lo = [si.c0, si.cm - DIV / 2], hi = [si.cm + DIV / 2, si.c1];
  return si.up ? { up: hi, dn: lo } : { up: lo, dn: hi };
}

/** One flight pair (two flights, landing B, the landing A it arrives at, rails), y relative to the pair base. */
function pairParts(si, g, stair, rail) {
  const { r, e, T } = g;
  const { Lb, c0, c1, cm, dA, dB } = si;
  const ln = lanes(si);
  const top1 = (r - 1) * e;
  for (let k = 1; k < r; k++) stair.push(box((k - 1) * T, k * T, ln.up[0], ln.up[1], (k - 1) * e, k * e));
  stair.push(slope(0, 0, Lb, top1, ln.up[0], ln.up[1], SOFFIT_T));
  stair.push(box(Lb, Lb + dB, c0, c1, r * e - LAND_T, r * e));
  for (let k = 1; k < r; k++) stair.push(box(Lb - k * T, Lb - (k - 1) * T, ln.dn[0], ln.dn[1], (r + k - 1) * e, (r + k) * e));
  stair.push(slope(0, (2 * r - 1) * e, Lb, r * e, ln.dn[0], ln.dn[1], SOFFIT_T));
  stair.push(box(-dA, 0, c0, c1, 2 * r * e - LAND_T, 2 * r * e));
  // divider handrails (one per flight, either side of the centre line) and balusters every second tread
  const su = si.up ? 1 : -1;
  const cu = cm + su * (DIV / 2 - RAIL_W / 2), cd = cm - su * (DIV / 2 - RAIL_W / 2);
  rail.push(slope(0, RAIL_H, Lb, top1 + RAIL_H, cu - RAIL_W / 2, cu + RAIL_W / 2, RAIL_W));
  rail.push(slope(0, (2 * r - 1) * e + RAIL_H, Lb, r * e + RAIL_H, cd - RAIL_W / 2, cd + RAIL_W / 2, RAIL_W));
  rail.push(box(Lb - RAIL_W, Lb, cm - DIV / 2, cm + DIV / 2, top1 + RAIL_H - RAIL_W, r * e + e + RAIL_H));
  for (let k = 1; k < r; k += 2) {
    const tm = (k - 0.5) * T;
    rail.push(box(tm - 0.015, tm + 0.015, cu - 0.015, cu + 0.015, k * e, k * e + RAIL_H));
    const tn = Lb - (k - 0.5) * T;
    rail.push(box(tn - 0.015, tn + 0.015, cd - 0.015, cd + 0.015, (r + k) * e, (r + k) * e + RAIL_H));
  }
}

/** Four walls (thickness WALL_T, outside the rect) from y0 to y1, tower-local. */
function shaftWalls(rect, y0, y1, out) {
  const [u0, v0, u1, v1] = rect, t = WALL_T;
  const w = (a, b, c, d) => { const g = new THREE.BoxGeometry(c - a, y1 - y0, d - b); g.translate((a + c) / 2, (y0 + y1) / 2, (b + d) / 2); out.push(clean(g)); };
  w(u0 - t, v0 - t, u1 + t, v0);
  w(u0 - t, v1, u1 + t, v1 + t);
  w(u0 - t, v0, u0, v1);
  w(u1, v0, u1 + t, v1);
}

/**
 * Geometry for every stair of a tower.
 * variants: [{ stair, rail, bases }] one per (stair, riser layout); instance i is placed at y = bases[i].
 * extra: { stair, rail } placed once at absolute heights: bottom slab, podium shaft walls, roof head room and guard.
 */
export function buildStairs(data) {
  const variants = [];
  const xs = [], xr = [];
  const L = data.levels;
  for (const si of stairInfo(data)) {
    const m = stairMatrix(si);
    const byKey = new Map();
    for (const g of si.segs) {
      const key = `${g.r}|${g.e.toFixed(5)}`;
      let v = byKey.get(key);
      if (!v) {
        const stair = [], rail = [];
        pairParts(si, g, stair, rail);
        v = { stair: merge(stair.map((x) => place(x, m))), rail: merge(rail.map((x) => place(x, m))), bases: [] };
        byKey.set(key, v);
        variants.push(v);
      }
      for (let j = 0; j < g.p; j++) v.bases.push(g.y0 + 2 * j * g.r * g.e);
    }
    const R = si.rect;
    // bottom slab under the whole shaft at the first stop
    xs.push(place(box(-si.dA, si.Lb + si.dB, si.c0, si.c1, si.yLo - LAND_T, si.yLo), m));
    // podium: closed shaft above the ground lobby ceiling up to the floor-6 slab
    if (si.st.from === 'G') shaftWalls(R, data.consts.lobbyTop, L[1].y - data.consts.slab, xs);
    // roof head room (the roof door comes with the doors PR) and a guard where the up lane would continue
    shaftWalls(R, si.yHi, si.yHi + HEAD, xs);
    xs.push(place(box(-si.dA, si.Lb + si.dB, si.c0, si.c1, si.yHi + HEAD, si.yHi + HEAD + 0.15), m));
    const ln = lanes(si);
    xs.push(place(box(0, 0.12, ln.up[0], ln.up[1], si.yHi - 0.3, si.yHi + 1.05), m));
    xr.push(place(box(0.12, si.Lb + 0.12, si.cm - RAIL_W / 2, si.cm + RAIL_W / 2, si.yHi + RAIL_H, si.yHi + RAIL_H + RAIL_W), m));
  }
  return { variants, extra: { stair: merge(xs), rail: merge(xr) } };
}
