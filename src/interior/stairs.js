import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cmRect, shaftRect, gIndex } from './raster.js';

// Dog-leg stairs: layout maths, step heights for collision, and geometry.
// Stair space: t runs along the travel axis from the floor-landing end of the tread box (t = 0) to the mid-landing end
// (t = Lb); c is the tower-local cross-axis coordinate. Flight 1 climbs from landing A to landing B in lane `up`
// (0 = lower c half, 1 = upper; flip it in the data to swap lanes), flight 2 climbs back to the next landing A in the
// other lane. Between two stops (levels) of height H there are p flight pairs of r risers each: n0 = round(H / riser),
// p = ceil(n0 / 20), r = round(n0 / 2p), riser e = H / 2pr, tread T = Lb / (r - 1).

export const DIV = 0.1;          // stair well between the two flights (m); the walker may not stand in it
const PAD = 0.06;                // shaft rect padding so raster rounding never leaves a gap (m)
const FIN = 0.02;                // stair finishes sit this far above the walking height, level with the floor finishes (build.js)
const LAND_T = 0.2;              // landing slab thickness (structure + finish)
const WAIST = 0.15;              // flight slab (waist) thickness, measured square to the pitch
const NOSE = 0.025;              // tread nosing overhang
const NOSE_T = 0.035;            // nosing lip thickness
const STR_W = 0.04;              // stringer thickness (across the flight)
const STR_UP = 0.06;             // stringer top above the nosing line
const RAIL_H = 0.9;              // handrail centre height above the nosing line / landing
const RAIL_R = 0.022;            // handrail radius
const RAIL_X = 0.12;             // handrail run past the flight ends onto the landing, where it turns across the well
const BAL = 0.018;               // baluster size (square)
const NEWEL = 0.07;              // newel post size (square)
const WALL_T = 0.2;
const HEAD = 2.9;                // roof head room clear height above the roof landing

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Riser layout for one rise H with a target riser; onePair forces a single flight pair (no landing A mid-storey). */
export function riserPlan(H, target, onePair = false) {
  const n0 = Math.max(4, Math.round(H / target));
  const p = onePair ? 1 : Math.ceil(n0 / 20);
  const r = Math.max(2, Math.round(n0 / (2 * p)));
  return { p, r, e: H / (2 * p * r) };
}

/** True when level l is drawn from a CAD plan (manager.js applyCad): its floor slab covers the stair's landing A. */
export function cadLevel(data, l) {
  return !!(l && data.cadV === 2 && data.plans[l.plan] && data.plans[l.plan].cad);
}

// A storey up to this tall above a CAD level climbs in one flight pair: a second pair would hang its landing A over
// the CAD corridor in mid-storey (the Connect floor, 4.88 m).
const ONE_PAIR_H = 5.2;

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
      const H = L[i + 1].y - L[i].y;
      const rp = riserPlan(H, target, cadLevel(data, L[i]) && H <= ONE_PAIR_H);
      segs.push({ y0: L[i].y, y1: L[i + 1].y, ...rp, T: Lb / (rp.r - 1), cadTop: cadLevel(data, L[i + 1]) });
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

/**
 * Smooth eye-support height on a flight: the pitch line through the tread centres, from half a tread before the first
 * riser to half a tread past the last, so the camera glides over the risers instead of stepping. h = the step height
 * the walker stands on (stairHeight); returns h itself on landings and floors.
 */
export function stairRamp(p, h) {
  const { si, t, c } = p;
  const lane = c < si.cm ? 0 : 1;
  let best = h, bd = Infinity;
  for (const g of si.segs) {
    if (h < g.y0 - 0.6 || h > g.y1 + 0.6) continue;
    const T = g.T, rise = g.r * g.e;
    if (t < -T / 2 || t > si.Lb + T / 2) continue;
    for (let j = 0; j < g.p; j++) {
      const base = g.y0 + 2 * j * rise;
      const y = lane === si.up
        ? base + clamp((g.e * (t + T / 2)) / T, 0, rise)
        : base + rise + clamp((g.e * (si.Lb + T / 2 - t)) / T, 0, rise);
      const d = Math.abs(y - h);
      if (d < bd) { bd = d; best = y; }
    }
  }
  return bd <= 0.12 ? best : h;
}

/** Tread going of the flight under stair point p at height h (for the footstep cadence). */
export function treadAt(p, h) {
  for (const g of p.si.segs) if (h >= g.y0 - 0.01 && h <= g.y1 + 0.01) return g.T;
  return p.si.segs[0].T;
}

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
// Stair space: x = t, y = height, z = c (see stairMatrix). Every part is a closed prism or box; parts only touch
// back-to-back (no two faces share a plane facing the same way), so nothing flickers.

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();

/** Triangle soup builder with per-face normals; each triangle is wound so it faces its normal. */
class Soup {
  constructor() { this.p = []; this.n = []; }
  tri(a, b, c, n) {
    _a.fromArray(a); _b.fromArray(b).sub(_a); _c.fromArray(c).sub(_a);
    const flip = _b.cross(_c).dot(_n.fromArray(n)) < 0;
    this.p.push(...a, ...(flip ? c : b), ...(flip ? b : c));
    for (let k = 0; k < 3; k++) this.n.push(...n);
  }
  quad(a, b, c, d, n) { this.tri(a, b, c, n); this.tri(a, c, d, n); }
  /** Prism: polygon pts [[t, y], ...] (any winding, simple) extruded across c0..c1. */
  prism(pts, c0, c1) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; area += x0 * y1 - x1 * y0; }
    const sg = area > 0 ? 1 : -1;
    const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
    for (const [i, j, k] of tris) {
      const A = pts[i], B = pts[j], C = pts[k];
      this.tri([A[0], A[1], c0], [B[0], B[1], c0], [C[0], C[1], c0], [0, 0, -1]);
      this.tri([A[0], A[1], c1], [B[0], B[1], c1], [C[0], C[1], c1], [0, 0, 1]);
    }
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
      const L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 1e-6) continue;
      const n = [(sg * (y1 - y0)) / L, (-sg * (x1 - x0)) / L, 0];
      this.quad([x0, y0, c0], [x1, y1, c0], [x1, y1, c1], [x0, y0, c1], n);
    }
  }
  box(t0, t1, c0, c1, y0, y1) {
    this.prism([[Math.min(t0, t1), Math.min(y0, y1)], [Math.max(t0, t1), Math.min(y0, y1)], [Math.max(t0, t1), Math.max(y0, y1)], [Math.min(t0, t1), Math.max(y0, y1)]], Math.min(c0, c1), Math.max(c0, c1));
  }
  /** Round bar from a to b ([t, y, c]), radius r, n sides, capped. */
  bar(a, b, r, n = 10) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    const L = d.length(); if (L < 1e-6) return; d.divideScalar(L);
    const u = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const e1 = u.clone().cross(d).normalize(), e2 = d.clone().cross(e1).normalize();
    const ring = (P, k) => { const w = (2 * Math.PI * k) / n; return P.clone().addScaledVector(e1, Math.cos(w) * r).addScaledVector(e2, Math.sin(w) * r); };
    for (let k = 0; k < n; k++) {
      const w = (2 * Math.PI * (k + 0.5)) / n;
      const nn = e1.clone().multiplyScalar(Math.cos(w)).addScaledVector(e2, Math.sin(w)).toArray();
      this.quad(ring(A, k).toArray(), ring(B, k).toArray(), ring(B, k + 1).toArray(), ring(A, k + 1).toArray(), nn);
    }
  }
  /** Ball joint (keeps a bent handrail closed at its corners). */
  ball(p, r, n = 10, m = 6) {
    const P = new THREE.Vector3(...p);
    const pt = (i, j) => { const th = (Math.PI * i) / m, ph = (2 * Math.PI * j) / n; return new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)); };
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
      const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
      const nn = a.clone().add(b).add(c).add(d).normalize().toArray();
      const s = (v) => P.clone().addScaledVector(v, r).toArray();
      if (i === 0) this.tri(s(a), s(b), s(c), nn); else if (i === m - 1) this.tri(s(a), s(b), s(d), nn); else this.quad(s(a), s(b), s(c), s(d), nn);
    }
  }
  /** Handrail along a polyline of [t, y, c] points. */
  rail(pts, r = RAIL_R) {
    for (let i = 0; i + 1 < pts.length; i++) this.bar(pts[i], pts[i + 1], r);
    for (const p of pts) this.ball(p, r);
  }
  geometry(m) {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    if (m) place(g, m);
    g.computeBoundingSphere();
    return g;
  }
}

/** Stair space -> tower-local matrix (x = u, z = v), lifted by the finish height. */
function stairMatrix(si) {
  const m = new THREE.Matrix4();
  if (si.ax === 0) m.set(si.s, 0, 0, si.o, 0, 1, 0, FIN, 0, 0, 1, 0, 0, 0, 0, 1);
  else m.set(0, 0, 1, 0, 0, 1, 0, FIN, si.s, 0, 0, si.o, 0, 0, 0, 1);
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

/** Lane rects across c: up = the lane climbing from the floor landing. Each lane runs from the shaft side to the well. */
function lanes(si) {
  const lo = [si.c0, si.cm - DIV / 2], hi = [si.cm + DIV / 2, si.c1];
  return si.up ? { up: hi, dn: lo, su: 1 } : { up: lo, dn: hi, su: -1 };
}

/**
 * Flight section in (s, y): s runs from the lower landing edge along the climb, y from the lower landing top.
 * Folded plate: saw-tooth top with nosings, soffit parallel to the pitch (waist WAIST) that meets the upper landing soffit.
 */
function flightSection(g) {
  const { r, e, T } = g;
  const Lb = (r - 1) * T;
  const W = (WAIST * Math.hypot(T, e)) / T;      // vertical waist depth
  const yLand = r * e - LAND_T;                   // upper landing soffit
  const pts = [[0, -W]];
  const tk = ((yLand + W) * T) / e;
  if (tk < Lb) pts.push([tk, yLand], [Lb, yLand]); else pts.push([Lb, (e * Lb) / T - W]);
  pts.push([Lb, (r - 1) * e]);
  for (let k = r - 1; k >= 1; k--) {
    const f = (k - 1) * T;                          // riser k (front of tread k)
    pts.push([f - NOSE, k * e], [f - NOSE, k * e - NOSE_T], [f, k * e - NOSE_T], [f, (k - 1) * e]);
  }
  return pts;
}

/** Stringer band in (s, y): from the soffit to STR_UP above the nosing line, square cut at both ends. */
function stringerSection(g) {
  const { r, e, T } = g;
  const Lb = (r - 1) * T;
  const W = (WAIST * Math.hypot(T, e)) / T + 0.02;
  return [[0, -W], [Lb, (e * Lb) / T - W], [Lb, r * e + STR_UP], [0, e + STR_UP]];
}

/**
 * One flight pair: flights, stringers, mid landing B, the landing A it arrives at, nosings, balustrade, wall rails.
 * landA false leaves landing A out: the pair arrives at a CAD level whose floor slab already covers it.
 */
function pairParts(si, g, S, R, landA = true) {
  const { r, e, T } = g;
  const { Lb, c0, c1, cm, dA, dB } = si;
  const ln = lanes(si);
  const rise = r * e;
  const sec = flightSection(g), str = stringerSection(g);
  // flight 1 (up lane, s = t) and flight 2 (down lane, t = Lb - s, from landing B)
  const F1 = (p) => [p[0], p[1]], F2 = (p) => [Lb - p[0], rise + p[1]];
  const wallUp = ln.su > 0 ? [ln.up[1] - STR_W, ln.up[1]] : [ln.up[0], ln.up[0] + STR_W];
  const wellUp = ln.su > 0 ? [ln.up[0], ln.up[0] + STR_W] : [ln.up[1] - STR_W, ln.up[1]];
  const wallDn = ln.su > 0 ? [ln.dn[0], ln.dn[0] + STR_W] : [ln.dn[1] - STR_W, ln.dn[1]];
  const wellDn = ln.su > 0 ? [ln.dn[1] - STR_W, ln.dn[1]] : [ln.dn[0], ln.dn[0] + STR_W];
  const treadC = (lane, wa, we) => { const lo = Math.max(lane[0], Math.min(wa[1], we[1])); const hi = Math.min(lane[1], Math.max(wa[0], we[0])); return [lo, hi]; };
  const cu = treadC(ln.up, wallUp, wellUp), cd = treadC(ln.dn, wallDn, wellDn);
  S.prism(sec.map(F1), cu[0], cu[1]);
  S.prism(sec.map(F2), cd[0], cd[1]);
  for (const w of [wallUp, wellUp]) S.prism(str.map(F1), w[0], w[1]);
  for (const w of [wallDn, wellDn]) S.prism(str.map(F2), w[0], w[1]);
  // landings: B (mid) and A (arrival at the top of the pair), full shaft width
  S.box(Lb, Lb + dB, c0, c1, rise - LAND_T, rise);
  if (landA) S.box(-dA, 0, c0, c1, 2 * rise - LAND_T, 2 * rise);
  // nosings on the landing edges at the top riser of each flight
  S.box(Lb - NOSE, Lb, cu[0], cu[1], rise - NOSE_T, rise);
  S.box(0, NOSE, cd[0], cd[1], 2 * rise - NOSE_T, 2 * rise);

  // ---- balustrade on the well side: one continuous rail per pair, newels at the turns, two balusters per tread
  const ru = (wellUp[0] + wellUp[1]) / 2, rd = (wellDn[0] + wellDn[1]) / 2;
  const nose1 = (t) => e + (e * t) / T;                // flight 1 nosing line
  const nose2 = (t) => rise + e + (e * (Lb - t)) / T;  // flight 2 nosing line
  R.rail([
    [-RAIL_X, e + RAIL_H, ru], [0, nose1(0) + RAIL_H, ru], [Lb, nose1(Lb) + RAIL_H, ru], [Lb + RAIL_X, nose1(Lb) + RAIL_H, ru],
    [Lb + RAIL_X, nose2(Lb) + RAIL_H, rd], [Lb, nose2(Lb) + RAIL_H, rd], [0, nose2(0) + RAIL_H, rd], [-RAIL_X, nose2(0) + RAIL_H, rd],
    [-RAIL_X, nose2(0) + e + RAIL_H, ru],
  ]);
  // newels: at the landing B turn (both rails) and at the landing A turn
  const post = (t, c, y0, y1) => R.box(t - NEWEL / 2, t + NEWEL / 2, c - NEWEL / 2, c + NEWEL / 2, y0, y1);
  post(Lb + RAIL_X, ru, rise, nose1(Lb) + RAIL_H - RAIL_R);
  post(Lb + RAIL_X, rd, rise, nose2(Lb) + RAIL_H - RAIL_R);
  post(-RAIL_X, rd, 2 * rise, nose2(0) + RAIL_H - RAIL_R);
  // balusters from the stringer top to the rail
  for (let k = 1; k < r; k++) for (const f of [0.25, 0.75]) {
    const t1 = (k - 1 + f) * T;
    R.box(t1 - BAL / 2, t1 + BAL / 2, ru - BAL / 2, ru + BAL / 2, nose1(t1) + STR_UP - 0.01, nose1(t1) + RAIL_H - RAIL_R);
    const t2 = Lb - (k - 1 + f) * T;
    R.box(t2 - BAL / 2, t2 + BAL / 2, rd - BAL / 2, rd + BAL / 2, nose2(t2) + STR_UP - 0.01, nose2(t2) + RAIL_H - RAIL_R);
  }
  // ---- wall handrails (flight + 0.3 m level runs), on brackets 6 cm off the shaft side
  const wu = ln.su > 0 ? ln.up[1] - 0.075 : ln.up[0] + 0.075, wd = ln.su > 0 ? ln.dn[0] + 0.075 : ln.dn[1] - 0.075;
  const wallC = (c) => (c < cm ? c0 : c1);
  R.rail([[-0.3, e + RAIL_H, wu], [0, nose1(0) + RAIL_H, wu], [Lb, nose1(Lb) + RAIL_H, wu], [Lb + 0.3, nose1(Lb) + RAIL_H, wu]], 0.02);
  R.rail([[Lb + 0.3, nose2(Lb) + RAIL_H, wd], [Lb, nose2(Lb) + RAIL_H, wd], [0, nose2(0) + RAIL_H, wd], [-0.3, nose2(0) + RAIL_H, wd]], 0.02);
  const nb = Math.max(2, Math.ceil(Lb / 1.1) + 1);
  for (let i = 0; i < nb; i++) {
    const t = (i / (nb - 1)) * Lb;
    R.bar([t, nose1(t) + RAIL_H - 0.02, wu], [t, nose1(t) + RAIL_H - 0.08, wu], 0.008, 6);
    R.bar([t, nose1(t) + RAIL_H - 0.08, wu], [t, nose1(t) + RAIL_H - 0.08, wallC(wu)], 0.008, 6);
    R.bar([t, nose2(t) + RAIL_H - 0.02, wd], [t, nose2(t) + RAIL_H - 0.08, wd], 0.008, 6);
    R.bar([t, nose2(t) + RAIL_H - 0.08, wd], [t, nose2(t) + RAIL_H - 0.08, wallC(wd)], 0.008, 6);
  }
}

/** Four walls (thickness WALL_T, outside the rect) from y0 to y1, tower-local; corners overlap nowhere. */
function shaftWalls(rect, y0, y1, S) {
  const [u0, v0, u1, v1] = rect, t = WALL_T;
  // tower-local boxes go through Soup.box with (t, c) = (u, v): the caller passes no matrix
  S.box(u0 - t, u1 + t, v0 - t, v0, y0, y1);
  S.box(u0 - t, u1 + t, v1, v1 + t, y0, y1);
  S.box(u0 - t, u0, v0, v1, y0, y1);
  S.box(u1, u1 + t, v0, v1, y0, y1);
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
    const variant = (g, landA) => {
      const key = `${g.r}|${g.e.toFixed(5)}|${landA ? 1 : 0}`;
      let v = byKey.get(key);
      if (!v) {
        const S = new Soup(), R = new Soup();
        pairParts(si, g, S, R, landA);
        v = { stair: S.geometry(m), rail: R.geometry(m), bases: [] };
        byKey.set(key, v);
        variants.push(v);
      }
      return v;
    };
    for (const g of si.segs) {
      for (let j = 0; j < g.p; j++) variant(g, !(g.cadTop && j === g.p - 1)).bases.push(g.y0 + 2 * j * g.r * g.e);
    }
    const S = new Soup(), Rr = new Soup(), W = new Soup();
    const ln = lanes(si);
    // bottom slab under the shaft at the first stop (landing A left to the CAD floor there), and the first newel
    const lowCad = cadLevel(data, L.find((l) => Math.abs(l.y - si.yLo) < 0.01));
    S.box(lowCad ? 0 : -si.dA, si.Lb + si.dB, si.c0, si.c1, si.yLo - LAND_T, si.yLo);
    const ru = ln.su > 0 ? ln.up[0] + STR_W / 2 : ln.up[1] - STR_W / 2;
    Rr.box(-RAIL_X - NEWEL / 2, -RAIL_X + NEWEL / 2, ru - NEWEL / 2, ru + NEWEL / 2, si.yLo, si.yLo + si.segs[0].e + RAIL_H - RAIL_R);
    // top stop: guard round the void above the last up flight (rail + balusters along the well and across the lane end)
    const yT = si.yHi, gH = yT + si.segs[si.segs.length - 1].e + RAIL_H;   // meets the end of the last pair's rail
    const cw = ln.su > 0 ? ln.up[1] : ln.up[0];
    Rr.rail([[-RAIL_X, gH, ru], [si.Lb + RAIL_X, gH, ru]]);
    Rr.rail([[-RAIL_X, gH, ru], [-RAIL_X, gH, cw]]);
    Rr.box(-RAIL_X - 0.025, -RAIL_X + 0.025, Math.min(ru, cw), Math.max(ru, cw), yT, yT + 0.1);
    for (let t = -RAIL_X; t <= si.Lb + RAIL_X + 1e-6; t += 0.12) Rr.box(t - BAL / 2, t + BAL / 2, ru - BAL / 2, ru + BAL / 2, yT - 0.15, gH - RAIL_R);
    for (let c = Math.min(ru, cw) + 0.12; c < Math.max(ru, cw) - 0.04; c += 0.12) Rr.box(-RAIL_X - BAL / 2, -RAIL_X + BAL / 2, c - BAL / 2, c + BAL / 2, yT + 0.1, gH - RAIL_R);
    Rr.box(si.Lb + RAIL_X - NEWEL / 2, si.Lb + RAIL_X + NEWEL / 2, ru - NEWEL / 2, ru + NEWEL / 2, yT - 0.15, gH - RAIL_R);
    // roof head room ceiling
    S.box(-si.dA, si.Lb + si.dB, si.c0, si.c1, yT + HEAD, yT + HEAD + 0.15);
    const gs = S.geometry(m), gr = Rr.geometry(m);
    if (gs) xs.push(gs);
    if (gr) xr.push(gr);
    // shaft walls (tower-local): podium (above the ground lobby ceiling up to the floor-6 slab) and the roof head room
    const R = si.rect;
    const gi = gIndex(data);
    if (si.yLo <= L[gi].y + 0.01 && L[gi + 1] && L[gi + 1].y > data.consts.lobbyTop + 0.2) shaftWalls(R, data.consts.lobbyTop, L[gi + 1].y - data.consts.slab, W);
    shaftWalls(R, si.yHi, si.yHi + HEAD, W);
    const gw = W.geometry(null);
    if (gw) xs.push(gw);
  }
  const merge = (list) => {
    if (!list.length) return null;
    const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (list.length > 1) for (const x of list) x.dispose();
    g.computeBoundingSphere();
    return g;
  };
  return { variants, extra: { stair: merge(xs), rail: merge(xr) } };
}
