import * as THREE from 'three';
import { CELL, OPEN, WALL, SHAFT, PASSAGE, gIndex, blankLike, cmPts, cmRect, fillPoly, plansStairs, rectPts, segPts, shaftRect as stairShaft } from './raster.js';
import { liftSpecs, liftRect, liftPlan, shaftRect as liftShaft, FRONT_OUT, DOOR_H } from './liftspec.js';

// PR-6 hallway finishes and the physical signs' positions, for one plan (tower-local metres, y = 0 at the finished floor).
// The common hall (corridors, lift lobbies; the ground lobby) is `plans[kind].hall` from build_interior.py. Here:
// - its own floor (porcelain in the corridors, a lighter stone with a dark border band in the lift lobby; polished stone
//   slabs in the ground lobby), a dropped gypsum ceiling with a fascia where it meets open floor that is not hall;
// - along every DWG wall face that bounds it: skirting, a wainscot panel with a dado rail and a cove light strip at the
//   ceiling; door architraves on the hall face; stone cladding on the lift landing walls (the lobby feature wall);
// - downlights (emissive discs, also the positions of the few real lights near the walker, manager.js) and sprinkler heads;
// - fire safety: an EXIT sign over every stair door on the floor side, an extinguisher cabinet beside it, and sign records
//   (signs.js draws their faces per level): flat number plaques over the entrances, the lift lobby floor sign with the
//   flat directions, stair landing signs, tower name signs at the street entrance and in the ground lobby, and the
//   Connect-floor bridge signs.

const FLOOR_FINISH = 0.02;
const CEIL_GAP = 0.03;
const DOOR_HEAD = 2.13;
export const HALL_DROP = 0.35;        // dropped ceiling this far under the slab soffit ...
const HALL_CEIL_MAX = 3.3;            // ... and no higher than this (floor 20 Connect); the ground lobby at GND_CEIL
const GND_CEIL = 4.2;
const LAMP_GAP = 2.4;                 // downlight spacing (m)
const LAMP_CLEAR = 0.45;              // ... at least this far from the hall edge
const SPRINKLER_GAP = 3.0;
const LOBBY_DEPTH = 3.2;              // lift lobby zone: this deep in front of a lift bank ...
const LOBBY_SIDE = 0.6;               // ... and this far past its end cars
export const TOWER_NAMES = { T1: 'Elite', T2: 'Oasis', T3: 'Imperial', T4: 'Alpha', T5: 'Harmony', T6: 'Cove', T7: 'Nexus' };

const col = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const C = {
  corr: col('#d3cbbd'), lobby: col('#ebe5da'), border: col('#4d4640'), gnd: col('#e9e2d6'), gndBorder: col('#3d3833'),
  skirt: col('#3e322a'), wain: col('#b7aa98'), rail: col('#6b5747'), gWain: col('#cdbfac'), gRail: col('#a8894f'),
  walnut: col('#4e3626'), steel: col('#6f7a77'), paint: col('#ece7de'),
  feature: col('#cfc4b4'), gFeature: col('#8e8173'),
  exitBox: col('#f1f1ee'), red: col('#b3261e'), cabinet: col('#e8e6e1'), dark: col('#2c2a28'),
};

export function hallCeilY(kind, H) {
  return kind === 'gnd' ? Math.min(H - HALL_DROP, GND_CEIL) : Math.min(H - HALL_DROP, HALL_CEIL_MAX);
}

/** Hall cells of a plan on its raster (1 = hall and OPEN). */
export function hallGrid(plan, grid) {
  const g = blankLike(grid);
  for (const r of plan.hall || []) fillPoly(g, rectPts(cmRect(r)), 1);
  for (let k = 0; k < g.a.length; k++) if (grid.a[k] !== OPEN) g.a[k] = 0;
  return g;
}

// ---------- geometry accumulator (position, normal, optional colour) ----------
class Acc {
  constructor(colored) { this.p = []; this.n = []; this.c = colored ? [] : null; }
  quad(a, b, c, d, N, k) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * N[0] + (uz * vx - ux * vz) * N[1] + (ux * vy - uy * vx) * N[2] < 0;
    const tri = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
    for (const q of tri) { this.p.push(q[0], q[1], q[2]); this.n.push(N[0], N[1], N[2]); if (this.c) this.c.push(...(k || [1, 1, 1])); }
  }
  /** Box on a wall: origin (u, v), along t (unit, plan), out n (unit, plan), s0..s1 along, o0..o1 out, y0..y1. No back face. */
  obox(u, v, t, n, s0, s1, o0, o1, y0, y1, k, back = false) {
    if (s1 - s0 < 1e-3 || o1 - o0 < 1e-4 || y1 - y0 < 1e-4) return;
    const P = (s, o, y) => [u + t[0] * s + n[0] * o, y, v + t[1] * s + n[1] * o];
    const N = [n[0], 0, n[1]], Nb = [-n[0], 0, -n[1]], T = [t[0], 0, t[1]], Tb = [-t[0], 0, -t[1]];
    this.quad(P(s0, o1, y0), P(s1, o1, y0), P(s1, o1, y1), P(s0, o1, y1), N, k);
    if (back) this.quad(P(s0, o0, y0), P(s1, o0, y0), P(s1, o0, y1), P(s0, o0, y1), Nb, k);
    this.quad(P(s1, o0, y0), P(s1, o1, y0), P(s1, o1, y1), P(s1, o0, y1), T, k);
    this.quad(P(s0, o0, y0), P(s0, o1, y0), P(s0, o1, y1), P(s0, o0, y1), Tb, k);
    this.quad(P(s0, o0, y1), P(s1, o0, y1), P(s1, o1, y1), P(s0, o1, y1), [0, 1, 0], k);
    this.quad(P(s0, o0, y0), P(s1, o0, y0), P(s1, o1, y0), P(s0, o1, y0), [0, -1, 0], k);
  }
  /** Horizontal rect [u0, v0, u1, v1] at y, facing up or down. */
  hrect(r, y, up, k) {
    this.quad([r[0], y, r[1]], [r[2], y, r[1]], [r[2], y, r[3]], [r[0], y, r[3]], [0, up ? 1 : -1, 0], k);
  }
  /** Disc (facing down) or ring r0..r1 at y. */
  disc(u, v, y, r1, seg, r0 = 0, k) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const o = (r, a) => [u + Math.cos(a) * r, y, v + Math.sin(a) * r];
      if (r0 > 0) this.quad(o(r0, a0), o(r1, a0), o(r1, a1), o(r0, a1), [0, -1, 0], k);
      else this.quad([u, y, v], o(r1, a0), o(r1, a1), o(r1, a1), [0, -1, 0], k);
    }
  }
  build() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

// ---------- solid probe (every DWG wall polygon, wall line strip, column, window strip and lift shaft) ----------
function solidProbe(data, plan) {
  const polys = [];
  const add = (pts) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (let k = 0; k < pts.length; k += 2) { a = Math.min(a, pts[k]); c = Math.max(c, pts[k]); b = Math.min(b, pts[k + 1]); d = Math.max(d, pts[k + 1]); }
    polys.push({ pts, bb: [a, b, c, d] });
  };
  for (const w of plan.walls) add(cmPts(w));
  for (const l of plan.lines) { const p = cmPts(l); add(segPts(p[0], p[1], p[2], p[3], 0.12)); }
  for (const w of plan.wins) { const p = cmPts(w); add(segPts(p[0], p[1], p[2], p[3], 0.15)); }
  for (const c of plan.cols) add(rectPts(cmRect(c)));
  for (const s of liftSpecs(data)) add(rectPts(liftShaft(s)));
  const inside = (pts, u, v) => {
    let ins = false;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
      const ui = pts[i], vi = pts[i + 1], uj = pts[j], vj = pts[j + 1];
      if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) ins = !ins;
    }
    return ins;
  };
  const at = (u, v) => polys.some((p) => u >= p.bb[0] && u <= p.bb[2] && v >= p.bb[1] && v <= p.bb[3] && inside(p.pts, u, v));
  /** Distance from (u, v) along (du, dv) to the first solid, 1 cm steps, up to max; NaN when none. */
  const ray = (u, v, du, dv, max) => {
    for (let d = 0; d <= max; d += 0.01) if (at(u + du * d, v + dv * d)) return d;
    return NaN;
  };
  return { at, ray };
}

// ---------- the build ----------
/**
 * Hall finishes and sign records for plan `kind`. `hall` = hallGrid(), H = clear storey height, `drawnPolys` = the wall,
 * line strip and column outlines build.js draws (the faces the trims follow), `drawnDoors` = per door line: frame drawn.
 * Returns { geos: { hallFloor | lobbyFloor, hallCeil, trim, fixture, feature, metal }, lamps: [[u, v, y]], signs: [...] }.
 */
export function buildHall(data, kind, grid, hall, H, drawnPolys, drawnDoors, decks = []) {
  const plan = data.plans[kind];
  const gnd = kind === 'gnd';
  const yC = hallCeilY(kind, H);
  const { nu, nv, u0, v0 } = grid;
  const hAt = (u, v) => { const i = Math.floor((u - u0) / CELL), j = Math.floor((v - v0) / CELL); return i >= 0 && j >= 0 && i < nu && j < nv && hall.a[j * nu + i] === 1; };
  const gAt = (u, v) => { const i = Math.floor((u - u0) / CELL), j = Math.floor((v - v0) / CELL); return i < 0 || j < 0 || i >= nu || j >= nv ? WALL : grid.a[j * nu + i]; };
  const solid = solidProbe(data, plan);
  // DWG solids or raster walls (GLB-only walls are in the raster)
  const wallAt = (u, v) => solid.at(u, v) || gAt(u, v) === WALL;
  const wallRay = (u, v, du, dv, max) => { for (let d = 0; d < max; d += 0.02) if (wallAt(u + du * d, v + dv * d)) return d; return NaN; };
  const floorA = new Acc(true), ceilA = new Acc(false), trim = new Acc(true), fix = new Acc(false), feat = new Acc(true), metal = new Acc(false);
  const signs = [];
  const lamps = [];
  const name = TOWER_NAMES[data.id] || data.name;
  const specs = liftSpecs(data);

  // lift banks: cars side by side on one face line
  const banks = [];
  for (const s of specs) {
    const b = banks.find((k) => k.f === s.f && k.cars.some((c) => Math.abs((c.o[0] - s.o[0]) * s.n[0] + (c.o[1] - s.o[1]) * s.n[1]) < 0.3 &&
      Math.abs((c.o[0] - s.o[0]) * s.t[0] + (c.o[1] - s.o[1]) * s.t[1]) < (c.W + s.W) / 2 + 1.0));
    if (b) b.cars.push(s); else banks.push({ f: s.f, n: s.n, t: s.t, cars: [s] });
  }
  for (const b of banks) {
    const ws = b.cars.map((c) => (c.o[0] - b.cars[0].o[0]) * b.t[0] + (c.o[1] - b.cars[0].o[1]) * b.t[1]);
    const o = b.cars[0].o;
    b.w0 = Math.min(...b.cars.map((c, i) => ws[i] - c.W / 2 - c.sideL));
    b.w1 = Math.max(...b.cars.map((c, i) => ws[i] + c.W / 2 + c.sideR));
    const wm = (b.w0 + b.w1) / 2;
    b.c = [o[0] + b.t[0] * wm + b.n[0] * FRONT_OUT, o[1] + b.t[1] * wm + b.n[1] * FRONT_OUT];   // bank front, middle
    b.o = o;
  }
  const inLobby = (u, v) => banks.some((b) => {
    const du = u - b.o[0], dv = v - b.o[1];
    const d = du * b.n[0] + dv * b.n[1], w = du * b.t[0] + dv * b.t[1];
    return d > FRONT_OUT - 0.05 && d < FRONT_OUT + LOBBY_DEPTH && w > b.w0 - LOBBY_SIDE && w < b.w1 + LOBBY_SIDE;
  });

  // ---- floor: corridor / lobby / border cells -> quads ----
  const zone = new Uint8Array(nu * nv);   // 1 corridor, 2 lobby, 3 border
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * nu + i;
    if (!hall.a[k]) continue;
    zone[k] = gnd || inLobby(u0 + (i + 0.5) * CELL, v0 + (j + 0.5) * CELL) ? 2 : 1;
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * nu + i;
    if (zone[k] !== 2) continue;
    const nb = (ii, jj) => (ii < 0 || jj < 0 || ii >= nu || jj >= nv ? 0 : zone[jj * nu + ii]);
    // band one cell wide round the lobby zone (against walls too); on the ground two cells
    let edge = false;
    const R = gnd ? 2 : 1;
    for (let d = 1; d <= R && !edge; d++) for (const [di, dj] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const z = nb(i + di, j + dj); if (z !== 2 && z !== 3) edge = true; }
    if (edge) zone[k] = 4;
  }
  for (let k = 0; k < zone.length; k++) if (zone[k] === 4) zone[k] = 3;
  const zg = { u0, v0, nu, nv, a: zone };
  const rectsOf = (val) => {
    const used = new Uint8Array(nu * nv), out = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = j * nu + i;
      if (zone[k] !== val || used[k]) continue;
      let w = 1; while (i + w < nu && zone[k + w] === val && !used[k + w]) w++;
      let h = 1;
      outer: while (j + h < nv) { const row = (j + h) * nu + i; for (let x = 0; x < w; x++) if (zone[row + x] !== val || used[row + x]) break outer; h++; }
      for (let y = 0; y < h; y++) used.fill(1, (j + y) * nu + i, (j + y) * nu + i + w);
      out.push([u0 + i * CELL, v0 + j * CELL, u0 + (i + w) * CELL, v0 + (j + h) * CELL]);
    }
    return out;
  };
  void zg;
  for (const r of rectsOf(1)) floorA.hrect(r, FLOOR_FINISH, true, C.corr);
  for (const r of rectsOf(2)) floorA.hrect(r, FLOOR_FINISH, true, gnd ? C.gnd : C.lobby);
  for (const r of rectsOf(3)) floorA.hrect(r, FLOOR_FINISH, true, gnd ? C.gndBorder : C.border);

  // ---- dropped ceiling + fascia towards open floor that is not hall ----
  const hallRects = rectsOf(1).concat(rectsOf(2), rectsOf(3));
  for (const r of hallRects) ceilA.hrect(r, yC, false);
  const top = H - CEIL_GAP;
  const nbVal = (i, j) => (i < 0 || j < 0 || i >= nu || j >= nv ? WALL : grid.a[j * nu + i]);
  const hallCell = (i, j) => i >= 0 && j >= 0 && i < nu && j < nv && hall.a[j * nu + i] === 1;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const alongN = di !== 0 ? nv : nu, acrossN = di !== 0 ? nu : nv;
    for (let c = 0; c < acrossN; c++) {
      let start = -1;
      for (let r = 0; r <= alongN; r++) {
        const i = di !== 0 ? c : r, j = di !== 0 ? r : c;
        const nb = nbVal(i + di, j + dj);
        const edge = r < alongN && hallCell(i, j) && !hallCell(i + di, j + dj) && (nb === OPEN || nb === SHAFT);
        if (edge && start < 0) start = r;
        if (edge || start < 0) continue;
        const a0 = start * CELL, a1 = r * CELL;
        if (di !== 0) {
          const u = u0 + (c + (di > 0 ? 1 : 0)) * CELL;
          ceilA.quad([u, yC, v0 + a0], [u, yC, v0 + a1], [u, top, v0 + a1], [u, top, v0 + a0], [-di, 0, 0]);
          ceilA.quad([u, yC, v0 + a0], [u, yC, v0 + a1], [u, top, v0 + a1], [u, top, v0 + a0], [di, 0, 0]);
        } else {
          const v = v0 + (c + (dj > 0 ? 1 : 0)) * CELL;
          ceilA.quad([u0 + a0, yC, v], [u0 + a1, yC, v], [u0 + a1, top, v], [u0 + a0, top, v], [0, 0, -dj]);
          ceilA.quad([u0 + a0, yC, v], [u0 + a1, yC, v], [u0 + a1, top, v], [u0 + a0, top, v], [0, 0, dj]);
        }
        start = -1;
      }
    }
  }

  // ---- wall runs: skirting, wainscot + dado rail, cove light strip ----
  const wain = gnd ? 1.1 : 0.92;
  for (const pts of drawnPolys) {
    const n = pts.length / 2;
    if (n < 2) continue;
    let area = 0;
    for (let k = 0; k < n; k++) { const q = (k + 1) % n; area += pts[2 * k] * pts[2 * q + 1] - pts[2 * q] * pts[2 * k + 1]; }
    const sg = area >= 0 ? 1 : -1;
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n, au = pts[2 * k], av = pts[2 * k + 1], bu = pts[2 * q], bv = pts[2 * q + 1];
      const L = Math.hypot(bu - au, bv - av);
      if (L < 0.12) continue;
      const t = [(bu - au) / L, (bv - av) / L], o = [sg * t[1], -sg * t[0]];
      const m = Math.max(1, Math.round(L / 0.05));
      let s0 = -1;
      for (let s = 0; s <= m; s++) {
        const x = ((s + 0.5) / m) * L;
        const ok = s < m && hAt(au + t[0] * x + o[0] * 0.08, av + t[1] * x + o[1] * 0.08) && !solid.at(au + t[0] * x + o[0] * 0.025, av + t[1] * x + o[1] * 0.025);
        if (ok && s0 < 0) s0 = s;
        if (ok || s0 < 0) continue;
        const a = (s0 / m) * L, b = (s / m) * L;
        s0 = -1;
        if (b - a < 0.12) continue;
        trim.obox(au, av, t, o, a, b, -0.005, 0.012, FLOOR_FINISH, FLOOR_FINISH + 0.1, C.skirt);
        trim.obox(au, av, t, o, a, b, -0.005, 0.006, FLOOR_FINISH + 0.1, wain, gnd ? C.gWain : C.wain);
        trim.obox(au, av, t, o, a, b, -0.005, 0.02, wain, wain + 0.045, gnd ? C.gRail : C.rail);
        fix.obox(au, av, t, o, a + 0.05, b - 0.05, 0.05, 0.075, yC - 0.004, yC - 0.001);
      }
    }
  }

  // ---- lift landing walls: stone cladding (the lobby feature wall) ----
  for (const s of specs) {
    const a = -s.W / 2 - s.sideL, b = s.W / 2 + s.sideR, ow = s.ow / 2 + 0.07, F = -FRONT_OUT;
    const mid = liftPlan(s, 0, F - 0.02);
    if (!hAt(mid[0] + s.n[0] * 0.3, mid[1] + s.n[1] * 0.3)) continue;
    const k = gnd ? C.gFeature : C.feature;
    const clad = (w0, w1, y0, y1) => {
      if (w1 - w0 < 0.01) return;
      const p0 = liftPlan(s, w0, F);
      // along t, out n
      feat.obox(p0[0], p0[1], s.t, s.n, 0, w1 - w0, -0.002, 0.008, y0, y1, k);
    };
    clad(a, -ow, FLOOR_FINISH, yC);
    clad(ow, b, FLOOR_FINISH, yC);
    clad(-ow, ow, DOOR_H + 0.08, yC);
  }

  // ---- door architraves on the hall face(s); stair door EXIT signs, extinguisher cabinets, landing signs ----
  const flatNo = new Map((plan.flats || []).map(([di, no]) => [di, no]));
  const wallHalf = (pu, pv, n) => {
    // thickness of the wall at (pu, pv) towards n: march out from inside the wall
    if (!solid.at(pu, pv)) return 0.06;
    for (let d = 0; d < 0.3; d += 0.005) if (!solid.at(pu + n[0] * d, pv + n[1] * d)) return d;
    return 0.3;
  };
  const wallHalfX = (pu, pv, n) => {
    if (!wallAt(pu, pv)) return 0.06;
    for (let d = 0; d < 0.4; d += 0.005) if (!wallAt(pu + n[0] * d, pv + n[1] * d)) return d;
    return 0.4;
  };
  const stairOf = (u, v) => {
    let best = null, bd = Infinity;
    for (const st of data.stairs) {
      const r = stairShaft(st);
      const d = Math.hypot(Math.max(r[0] - u, 0, u - r[2]), Math.max(r[1] - v, 0, v - r[3]));
      if (d < bd) { bd = d; best = st; }
    }
    return bd < 1.2 ? best : null;
  };
  // EXIT box over a stair opening (floor side), extinguisher cabinet beside it, landing sign on the stair side.
  // p = [au, av, bu, bv] opening ends, n = towards the floor, face = wall half thickness there, st = the stair
  const signed = new Set();
  const stairSigns = (p, n, face, st, isHall) => {
    const L = Math.hypot(p[2] - p[0], p[3] - p[1]);
    const t = [(p[2] - p[0]) / L, (p[3] - p[1]) / L];
    const mid = [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2];
    const o1 = face + 0.018;
    const cap = (isHall ? yC : H - CEIL_GAP) - 0.04;
    const top = Math.min(DOOR_HEAD + 0.25, cap);
    const pf = o1 + 0.045, sm = L / 2;
    trim.obox(p[0], p[1], t, n, sm - 0.18, sm + 0.18, o1 - 0.004, pf, top - 0.14, top, C.exitBox);
    if (!solid.at(mid[0] + n[0] * (face - 0.03), mid[1] + n[1] * (face - 0.03)) && cap > top + 0.02) {
      // no lintel to sit on (an open stair mouth): two hanger rods to the ceiling
      for (const x of [sm - 0.14, sm + 0.12]) trim.obox(p[0], p[1], t, n, x, x + 0.02, o1 + 0.01, o1 + 0.03, top, cap + 0.04, C.steel);
    }
    signs.push({ kind: 'exit', u: mid[0] + n[0] * (pf + 0.001), v: mid[1] + n[1] * (pf + 0.001), n, y: top - 0.07, w: 0.34, h: 0.12 });
    // extinguisher cabinet beside the opening, on a solid stretch of wall that faces open floor
    for (const s0 of [-0.75, L + 0.75, -1.3, L + 1.3]) {
      const a = s0 - 0.26, b = s0 + 0.26;
      const onWall = [a, s0, b].every((x) => solid.at(p[0] + t[0] * x + n[0] * (face - 0.04), p[1] + t[1] * x + n[1] * (face - 0.04)));
      const free = [a, s0, b].every((x) => { const c = gAt(p[0] + t[0] * x + n[0] * (face + 0.25), p[1] + t[1] * x + n[1] * (face + 0.25)); return c === OPEN; });
      if (!onWall || !free) continue;
      trim.obox(p[0], p[1], t, n, a, b, face - 0.004, face + 0.07, 0.85, 1.62, C.red);
      trim.obox(p[0], p[1], t, n, a + 0.035, b - 0.035, face + 0.07, face + 0.076, 0.9, 1.57, C.cabinet);
      signs.push({ kind: 'fire', u: p[0] + t[0] * s0 + n[0] * (face + 0.077), v: p[1] + t[1] * s0 + n[1] * (face + 0.077), n, y: 1.42, w: 0.36, h: 0.12 });
      break;
    }
    // landing sign on the stair side, beside the opening (or on the landing wall facing it)
    const ns = [-n[0], -n[1]];
    const label = st ? (st.id === 'main' ? 'MAIN STAIR' : 'FIRE STAIR') : 'STAIR';
    for (const s0 of [-0.42, L + 0.42, -0.7, L + 0.7]) {
      const wp = [p[0] + t[0] * s0, p[1] + t[1] * s0];
      // the jamb wall may sit either side of the opening line: find it, then its stair-side face
      let k = null;
      for (let x = -0.3; x <= 0.35; x += 0.025) if (wallAt(wp[0] + n[0] * x, wp[1] + n[1] * x)) { k = x; break; }
      if (k === null) continue;
      let md = 0;
      while (md < 0.5 && wallAt(wp[0] + n[0] * (k - md), wp[1] + n[1] * (k - md))) md += 0.005;
      const off = md - k;   // stair-side face, along ns from the opening line
      const c = gAt(wp[0] + ns[0] * (off + 0.15), wp[1] + ns[1] * (off + 0.15));
      if (c !== SHAFT && c !== OPEN) continue;
      metal.obox(p[0], p[1], t, ns, s0 - 0.17, s0 + 0.17, off - 0.004, off + 0.012, 1.32, 1.78);
      signs.push({ kind: 'stair', u: wp[0] + ns[0] * (off + 0.013), v: wp[1] + ns[1] * (off + 0.013), n: ns, y: 1.55, w: 0.32, h: 0.44, name, stair: label });
      return;
    }
    // no jamb wall: the far wall of the landing, facing the opening
    const D = wallRay(mid[0] + ns[0] * 0.2, mid[1] + ns[1] * 0.2, ns[0], ns[1], 4);
    if (D > 0.3 && D < 4) {
      const hp = [mid[0] + ns[0] * (0.2 + D), mid[1] + ns[1] * (0.2 + D)];
      metal.obox(hp[0], hp[1], t, n, -0.17, 0.17, -0.004, 0.012, 1.32, 1.78);
      signs.push({ kind: 'stair', u: hp[0] + n[0] * 0.013, v: hp[1] + n[1] * 0.013, n, y: 1.55, w: 0.32, h: 0.44, name, stair: label });
      return;
    }
    // else a side wall of the landing, facing across it
    const lc = [mid[0] + ns[0] * 0.6, mid[1] + ns[1] * 0.6];
    for (const sg of [1, -1]) {
      const dir = [t[0] * sg, t[1] * sg];
      const Dl = wallRay(lc[0], lc[1], dir[0], dir[1], 3);
      if (!(Dl > 0.2)) continue;
      const hp = [lc[0] + dir[0] * Dl, lc[1] + dir[1] * Dl], nb = [-dir[0], -dir[1]], tb = [nb[1], -nb[0]];
      metal.obox(hp[0], hp[1], tb, nb, -0.17, 0.17, -0.004, 0.012, 1.32, 1.78);
      signs.push({ kind: 'stair', u: hp[0] + nb[0] * 0.013, v: hp[1] + nb[1] * 0.013, n: nb, y: 1.55, w: 0.32, h: 0.44, name, stair: label });
      return;
    }
  };
  plan.doors.forEach((d, di) => {
    if (!drawnDoors[di]) return;
    const lf = plan.leaves && plan.leaves[di];
    const p = cmPts(d);
    const L = Math.hypot(p[2] - p[0], p[3] - p[1]);
    if (L < 0.5) return;
    const t = [(p[2] - p[0]) / L, (p[3] - p[1]) / L], nrm = [-t[1], t[0]];
    const mid = [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2];
    const type = lf ? lf[2] : 'room';
    const swing = lf ? [nrm[0] * lf[1], nrm[1] * lf[1]] : nrm;
    for (const sgn of [1, -1]) {
      const n = [nrm[0] * sgn, nrm[1] * sgn];
      const isHall = hAt(mid[0] + n[0] * 0.45, mid[1] + n[1] * 0.45);
      const isStairFloor = type === 'stair' && n[0] * swing[0] + n[1] * swing[1] < 0;
      const isEntryOut = type === 'entry' && flatNo.has(di) && n[0] * swing[0] + n[1] * swing[1] < 0;
      if (!isHall && !isStairFloor && !isEntryOut) continue;
      const wa = wallHalf(p[0] - t[0] * 0.12, p[1] - t[1] * 0.12, n), wb = wallHalf(p[2] + t[0] * 0.12, p[3] + t[1] * 0.12, n);
      // Phase 3: solid CAD walls run up to 0.45 m (doorT) and the door line can sit off-centre (doorO), so the trim and
      // plaque sit on faces up to 0.3 m out (wallHalf's reach)
      const face = Math.max(0.1, Math.min(wa, wb, 0.3));
      const o0 = face - 0.004, o1 = face + 0.018;
      const k = type === 'entry' ? C.walnut : type === 'stair' ? C.steel : C.paint;
      if (isHall) {
        trim.obox(p[0], p[1], t, n, -0.095, 0.025, o0, o1, FLOOR_FINISH, DOOR_HEAD + 0.07, k);
        trim.obox(p[0], p[1], t, n, L - 0.025, L + 0.095, o0, o1, FLOOR_FINISH, DOOR_HEAD + 0.07, k);
        trim.obox(p[0], p[1], t, n, 0.025, L - 0.025, o0, o1, DOOR_HEAD - 0.05, DOOR_HEAD + 0.07, k);
      }
      // flat number plaque over the entrance, on the corridor side
      if (type === 'entry' && flatNo.has(di) && n[0] * swing[0] + n[1] * swing[1] < 0) {
        const pf = o1 + 0.014, sm = L / 2;
        metal.obox(p[0], p[1], t, n, sm - 0.16, sm + 0.16, 0.06, pf, 2.29, 2.43);
        signs.push({ kind: 'plaque', u: mid[0] + n[0] * (pf + 0.001), v: mid[1] + n[1] * (pf + 0.001), n, y: 2.36, w: 0.3, h: 0.12, flat: flatNo.get(di), name });
      }
      if (isStairFloor && type === 'stair') {
        const st = stairOf(mid[0] - n[0] * 0.6, mid[1] - n[1] * 0.6);
        if (st) signed.add(st);
        stairSigns(p, n, face, st, isHall);
      }
    }
  });


  // stairs without a drawn door: find the opening(s) of the floor landing onto the floor and sign those
  for (const st of plansStairs(data, kind)) {
    if (signed.has(st)) continue;
    const r = stairShaft(st), ax = st.ax, cx = 1 - ax, dA = st.dA * 0.01;
    const lo = st.enter > 0 ? r[2 + ax] - dA : r[ax], hi = st.enter > 0 ? r[2 + ax] : r[ax] + dA;
    const P = (a, c) => (ax === 0 ? [a, c] : [c, a]);
    const sides = [
      { a0: r[cx], a1: r[2 + cx], fix: st.enter > 0 ? r[2 + ax] : r[ax], nAx: ax, sg: st.enter > 0 ? 1 : -1 },   // the landing end
      { a0: lo, a1: hi, fix: r[cx], nAx: cx, sg: -1 },
      { a0: lo, a1: hi, fix: r[2 + cx], nAx: cx, sg: 1 },
    ];
    let best = null;
    for (const sd of sides) {
      const n = sd.nAx === 0 ? [sd.sg, 0] : [0, sd.sg];
      const ok = [];
      for (let x = sd.a0 + 0.05; x < sd.a1; x += 0.1) {
        const q = sd.nAx === ax ? P(sd.fix, x) : P(x, sd.fix);
        let open = true;
        for (let d = -0.1; d <= 0.35; d += 0.05) if (solid.at(q[0] + n[0] * d, q[1] + n[1] * d)) { open = false; break; }
        const c = gAt(q[0] + n[0] * 0.4, q[1] + n[1] * 0.4);
        ok.push(open && (c === OPEN || c === PASSAGE) ? x : null);
      }
      // longest run
      let run = [], cur = [];
      for (const x of ok.concat([null])) { if (x === null) { if (cur.length > run.length) run = cur; cur = []; } else cur.push(x); }
      if (run.length < 6) continue;
      if (!best || run.length > best.run.length) best = { run, sd, n };
    }
    if (!best) continue;
    const { run, sd, n } = best;
    const a = run[0] - 0.05, b = run[run.length - 1] + 0.05;
    const qa = sd.nAx === ax ? P(sd.fix, a) : P(a, sd.fix), qb = sd.nAx === ax ? P(sd.fix, b) : P(b, sd.fix);
    // put the opening on the floor face of the wall it cuts (the jambs), if there is one
    const wa = wallHalf(qa[0] - (qb[0] - qa[0]) / (b - a) * 0.12, qa[1] - (qb[1] - qa[1]) / (b - a) * 0.12, n);
    const face = Math.max(0.02, Math.min(wa, 0.25));
    const isHall = hAt(qa[0] / 2 + qb[0] / 2 + n[0] * 0.5, qa[1] / 2 + qb[1] / 2 + n[1] * 0.5);
    stairSigns([qa[0], qa[1], qb[0], qb[1]], n, face, st, isHall);
  }

  // ---- lift lobby floor signs: on the wall facing each bank, with the flat directions ----
  const hallSteps = (from, to) => {
    // BFS over hall cells from `from` to `to` (plan points); returns the first path point 2 m from `from`, or `to`
    const idx = (u, v) => { const i = Math.floor((u - u0) / CELL), j = Math.floor((v - v0) / CELL); return i < 0 || j < 0 || i >= nu || j >= nv ? -1 : j * nu + i; };
    const s = idx(from[0], from[1]), e = idx(to[0], to[1]);
    if (s < 0 || e < 0 || !hall.a[s]) return to;
    const prev = new Int32Array(nu * nv).fill(-1);
    prev[s] = s;
    const q = [s];
    let found = false;
    for (let qi = 0; qi < q.length && !found; qi++) {
      const k = q[qi];
      for (const dk of [1, -1, nu, -nu]) {
        const m = k + dk;
        if (m < 0 || m >= nu * nv || prev[m] >= 0 || !hall.a[m]) continue;
        prev[m] = k; q.push(m);
        if (m === e) { found = true; break; }
      }
    }
    if (!found) return to;
    const path = [];
    for (let k = e; k !== s; k = prev[k]) path.push(k);
    path.reverse();
    for (const k of path) {
      const pu = u0 + ((k % nu) + 0.5) * CELL, pv = v0 + (Math.floor(k / nu) + 0.5) * CELL;
      if (Math.hypot(pu - from[0], pv - from[1]) > 2.0) return [pu, pv];
    }
    return to;
  };
  const flatPts = [];
  plan.doors.forEach((d, di) => {
    if (!flatNo.has(di) || !plan.leaves[di]) return;
    const p = cmPts(d), L = Math.hypot(p[2] - p[0], p[3] - p[1]);
    const lf = plan.leaves[di], n = [-(p[3] - p[1]) / L * lf[1], (p[2] - p[0]) / L * lf[1]];
    flatPts.push({ no: flatNo.get(di), at: [(p[0] + p[2]) / 2 - n[0] * 0.45, (p[1] + p[3]) / 2 - n[1] * 0.45] });
  });
  for (const b of banks) {
    const start = [b.c[0] + b.n[0] * 0.3, b.c[1] + b.n[1] * 0.3];
    if (!hAt(start[0], start[1])) continue;
    let hit = null, ns = null, r = null, w = 0.9, D = wallRay(start[0], start[1], b.n[0], b.n[1], 12);
    let clear = D > 0.8;
    for (let x = 0; clear && x < D - 0.05; x += 0.1) if (!hAt(start[0] + b.n[0] * x, start[1] + b.n[1] * x)) clear = false;
    if (clear) {
      // the wall facing the lift doors
      hit = [start[0] + b.n[0] * D, start[1] + b.n[1] * D];
      ns = [-b.n[0], -b.n[1]];
      r = [ns[1], -ns[0]];   // the viewer's right, facing the sign
      while (w > 0.5 && ![-w / 2, w / 2].every((x) => wallAt(hit[0] + r[0] * x + b.n[0] * 0.03, hit[1] + r[1] * x + b.n[1] * 0.03))) w -= 0.1;
    } else {
      // open lobby (no wall opposite): on the lift wall beside the bank, facing the lobby
      ns = b.n; r = [ns[1], -ns[0]]; w = 0.6; D = 3;
      for (const wc of [b.w1 + 0.45, b.w0 - 0.45, b.w1 + 0.7, b.w0 - 0.7, b.w1 + 1.0, b.w0 - 1.0]) {
        const q = [b.o[0] + b.t[0] * wc + b.n[0] * FRONT_OUT, b.o[1] + b.t[1] * wc + b.n[1] * FRONT_OUT];
        const back = [-0.32, 0, 0.32].every((x) => wallAt(q[0] + r[0] * x - b.n[0] * 0.05, q[1] + r[1] * x - b.n[1] * 0.05));
        const front = [-0.32, 0, 0.32].every((x) => !wallAt(q[0] + r[0] * x + b.n[0] * 0.1, q[1] + r[1] * x + b.n[1] * 0.1) && gAt(q[0] + r[0] * x + b.n[0] * 0.3, q[1] + r[1] * x + b.n[1] * 0.3) === OPEN);
        if (back && front) { hit = q; break; }
      }
        if (!hit) continue;
    }
    const view = [hit[0] + ns[0] * Math.min(D - 0.2, 1.6), hit[1] + ns[1] * Math.min(D - 0.2, 1.6)];
    const groups = new Map();
    for (const f of flatPts) {
      const e = hallSteps(view, f.at);
      const du = e[0] - view[0], dv = e[1] - view[1];
      const right = du * r[0] + dv * r[1], ahead = du * b.n[0] + dv * b.n[1];
      const arrow = Math.abs(right) >= Math.abs(ahead) ? (right > 0 ? '→' : '←') : (ahead > 0 ? '↑' : '↓');
      if (!groups.has(arrow)) groups.set(arrow, []);
      groups.get(arrow).push(f.no);
    }
    const dirs = [...groups.entries()].map(([arrow, nos]) => ({ arrow, nos: nos.sort((x, y) => x - y) }))
      .sort((x, y) => '←↑↓→'.indexOf(x.arrow) - '←↑↓→'.indexOf(y.arrow));
    const h = dirs.length ? 0.6 : 0.42;
    const t = [r[0], r[1]];
    metal.obox(hit[0], hit[1], t, ns, -w / 2 - 0.01, w / 2 + 0.01, -0.01, 0.018, 1.6 - h / 2 - 0.01, 1.6 + h / 2 + 0.01);
    signs.push({ kind: 'floor', u: hit[0] + ns[0] * 0.019, v: hit[1] + ns[1] * 0.019, n: ns, y: 1.6, w, h, name, dirs, gnd });
  }

  // ---- ground: tower name at the street entrance (over the passage mouth) and in the lobby ----
  if (gnd && data.entry) {
    const legs = data.entry.legs || [{ rect: data.entry.rect, ax: data.entry.ax, dir: data.entry.dir }];
    const y0 = data.levels[gIndex(data)].y, ptop = data.consts.passTop - y0;
    const out = legs[legs.length - 1], r = cmRect(out.rect), ax = out.ax, dir = out.dir;
    const endA = dir > 0 ? r[2 + ax] : r[ax];
    const c0 = r[1 - ax], c1 = r[3 - ax], cw = c1 - c0, cm = (c0 + c1) / 2;
    const n = ax === 0 ? [dir, 0] : [0, dir];
    const t = [n[1], -n[0]];   // viewer's right when facing the sign (sign normal n)
    const P = ax === 0 ? [endA - dir * 0.03, cm] : [cm, endA - dir * 0.03];
    const sw = Math.min(cw - 0.1, 2.9), sh = Math.min(0.42, ptop - 2.45);
    if (sh > 0.2) {
      trim.obox(P[0], P[1], t, n, -sw / 2, sw / 2, -0.09, 0, ptop - 0.02 - sh, ptop - 0.02, C.dark, true);
      signs.push({ kind: 'tower', u: P[0] + n[0] * 0.001, v: P[1] + n[1] * 0.001, n, y: ptop - 0.02 - sh / 2, w: sw - 0.04, h: sh - 0.04, name, small: 'THE SEVEN' });
    }
    // in the lobby: on the wall the passage looks at
    const inner = legs[0], ri = cmRect(inner.rect), ia = inner.ax, idr = inner.dir;
    const iend = idr > 0 ? ri[ia] : ri[2 + ia];
    const icm = (ri[1 - ia] + ri[3 - ia]) / 2;
    const into = ia === 0 ? [-idr, 0] : [0, -idr];
    const side = ia === 0 ? [0, 1] : [1, 0];
    let S = null, D = NaN;
    for (const off of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4]) {
      const S0 = ia === 0 ? [iend + into[0] * 0.3, icm] : [icm, iend + into[1] * 0.3];
      const Sc = [S0[0] + side[0] * off, S0[1] + side[1] * off];
      if (wallAt(Sc[0], Sc[1])) continue;
      const Dc = wallRay(Sc[0], Sc[1], into[0], into[1], 16);
      if (Dc > 2.0) { S = Sc; D = Dc; break; }
    }
    if (!S) {
      // a wall right in front of the inner end: the first thing seen on entering, so the name goes there
      const S0 = ia === 0 ? [iend + into[0] * 0.3, icm] : [icm, iend + into[1] * 0.3];
      const Dc = wallRay(S0[0], S0[1], into[0], into[1], 4);
      if (Dc > 0.6) { S = S0; D = Dc; }
    }
    // the lobby name is skipped only when it would be an exact stacked duplicate of the passage-mouth sign (same text,
    // same spot within 0.3 m, facing the same way)
    if (S && sh > 0.2) {
      const hit = [S[0] + into[0] * D, S[1] + into[1] * D], ns = [-into[0], -into[1]];
      if (Math.hypot(hit[0] - P[0], hit[1] - P[1]) < 0.3 && ns[0] * n[0] + ns[1] * n[1] > 0.7) S = null;
    }
    if (S) {
      const hit = [S[0] + into[0] * D, S[1] + into[1] * D];
      const ns = [-into[0], -into[1]], rr = [ns[1], -ns[0]];
      let w = 2.6;
      while (w > 1.2 && ![-w / 2, w / 2].every((x) => wallAt(hit[0] + rr[0] * x + into[0] * 0.03, hit[1] + rr[1] * x + into[1] * 0.03))) w -= 0.2;
      const yc = Math.min(3.1, yC - 0.7);
      trim.obox(hit[0], hit[1], rr, ns, -w / 2 - 0.05, w / 2 + 0.05, -0.01, 0.05, yc - 0.5, yc + 0.5, C.dark);
      signs.push({ kind: 'tower', u: hit[0] + ns[0] * 0.051, v: hit[1] + ns[1] * 0.051, n: ns, y: yc, w, h: 0.9, name, small: 'THE SEVEN' });
    }
  }

  // ---- Connect floor: a hanging two-sided sign inside every bridge doorway ----
  if (kind === 'conn') {
    const fr = data.frame, a = THREE.MathUtils.degToRad(fr.a), ca = Math.cos(a), sa = Math.sin(a);
    const loc = (x, z) => { const dx = x - fr.cx, dz = z - fr.cz; return [dx * ca + dz * sa, -dx * sa + dz * ca]; };
    for (const dk of decks) {
      const e = dk.link.indexOf(data.id);
      if (e < 0) continue;
      const end = loc(...(e === 0 ? dk.a : dk.b)), far = loc(...(e === 0 ? dk.b : dk.a));
      const L = Math.hypot(end[0] - far[0], end[1] - far[1]);
      const inw = [(end[0] - far[0]) / L, (end[1] - far[1]) / L];
      const S = [end[0] + inw[0] * 0.8, end[1] + inw[1] * 0.8];
      const other = TOWER_NAMES[dk.link[1 - e]] || dk.link[1 - e];
      const ceil = hAt(S[0], S[1]) ? yC : H - CEIL_GAP;
      const yc = Math.min(2.62, ceil - 0.35), w = Math.min(1.5, dk.w - 1.2), h = 0.3;
      const t = [inw[1], -inw[0]];   // viewer's right for the face whose normal is inw
      trim.obox(S[0], S[1], t, inw, -w / 2 - 0.02, w / 2 + 0.02, -0.025, 0.025, yc - h / 2 - 0.02, yc + h / 2 + 0.02, C.dark, true);
      for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) metal.obox(S[0] + t[0] * x, S[1] + t[1] * x, t, inw, -0.006, 0.006, -0.006, 0.006, yc + h / 2 + 0.02, ceil, null, true);
      signs.push({ kind: 'bridge', u: S[0] + inw[0] * 0.026, v: S[1] + inw[1] * 0.026, n: inw, y: yc, w, h, text: `Bridge to ${other}`, arrow: '↑' });
      const nb = [-inw[0], -inw[1]];
      signs.push({ kind: 'bridge', u: S[0] + nb[0] * 0.026, v: S[1] + nb[1] * 0.026, n: nb, y: yc, w, h, text: name, sub: 'Floor 20 · Connect' });
    }
  }

  // ---- downlights (also the real-light positions) and sprinkler heads: spaced picks on the hall, widest spots first ----
  const clr = new Float32Array(nu * nv);
  {
    // city-block distance (cells) to the nearest non-hall cell, two passes
    const BIG = 1e6;
    for (let k = 0; k < clr.length; k++) clr[k] = hall.a[k] ? BIG : 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = j * nu + i; if (!clr[k]) continue;
      clr[k] = Math.min(clr[k], (i ? clr[k - 1] : 0) + 1, (j ? clr[k - nu] : 0) + 1);
    }
    for (let j = nv - 1; j >= 0; j--) for (let i = nu - 1; i >= 0; i--) {
      const k = j * nu + i; if (!clr[k]) continue;
      clr[k] = Math.min(clr[k], (i < nu - 1 ? clr[k + 1] : 0) + 1, (j < nv - 1 ? clr[k + nu] : 0) + 1);
    }
  }
  const cand = [];
  for (let k = 0; k < clr.length; k++) if (clr[k] * CELL >= LAMP_CLEAR) cand.push(k);
  cand.sort((x, y) => clr[y] - clr[x] || x - y);
  const pick = (gap, avoid, avoidD) => {
    const out = [];
    for (const k of cand) {
      const u = u0 + ((k % nu) + 0.5) * CELL, v = v0 + (Math.floor(k / nu) + 0.5) * CELL;
      if (out.some((p) => Math.hypot(p[0] - u, p[1] - v) < gap)) continue;
      if (avoid.some((p) => Math.hypot(p[0] - u, p[1] - v) < avoidD)) continue;
      out.push([u, v]);
    }
    return out;
  };
  for (const [u, v] of pick(LAMP_GAP, [], 0)) {
    fix.disc(u, v, yC - 0.004, 0.075, 12);
    metal.disc(u, v, yC - 0.002, 0.098, 12, 0.075);
    lamps.push([u, v, yC - 0.05]);
  }
  for (const [u, v] of pick(SPRINKLER_GAP, lamps, 0.9)) metal.disc(u, v, yC - 0.003, 0.028, 6);

  return {
    geos: { [gnd ? 'lobbyFloor' : 'hallFloor']: floorA.build(), hallCeil: ceilA.build(), trim: trim.build(), fixture: fix.build(), feature: feat.build(), metal: metal.build() },
    lamps, signs,
  };
}
