import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELL, LOBBY_KINDS, gIndex, lobbyRects, cmPts, cmRect, greedyRects, OPEN, WALL, PASSAGE, blankLike, dilate, fillPoly, fillRect, glbMask, rectPts, segPts, FACADE_ZONE } from './raster.js';
import { passageInfo, passageH } from './collide.js';
import { liftSpecs, liftRect, callPanel, shaftRect, FRONT_T, FRONT_OUT, DOOR_H, SILL_D0, CAR_D0 } from './liftspec.js';
import { buildHall, hallGrid } from './hall.js';

// Geometry for one plan kind, in tower-local metres: x = u, z = v, y = 0 at the finished floor level.
// Instancing (tower.js) moves a copy to each level that uses the plan.

const M = 0.01;
const DOOR_HEAD = 2.13;
const SILL = 0.9;
const WIN_HEAD = 2.29;
// The GLB slab top is at the level y and its soffit at the next level y - consts.slab (measured by glb_solids.mjs, +-3 mm),
// so the generated floor sits FLOOR_FINISH above the one and the ceiling CEIL_GAP below the other: no coplanar faces.
const FLOOR_FINISH = 0.02;
const CEIL_GAP = 0.03;
const COVERED = 0.7;    // a generated piece whose footprint is this much inside the GLB solids (or a DWG wall) is not drawn
export const FRAME_T = 0.2;    // door frame depth across the wall (the lintel is 0.16, so the frame stands 2 cm proud each side)
const FRAME_W = 0.05;   // jamb / head width
const FACADE_GAP = 0.05; // a DWG wall face that runs along a GLB solid (facade, core wall) is pulled this far back into the wall
const LINE_T = 0.12;    // open DWG wall lines become strips this thick
const LOBBY_T = 0.2;
const PASS_BASE = 0.3;  // underside of the passage floor boxes (m, absolute), matches the GLB cut box
const PASS_WALL_T = 0.2;

/** Clear storey height (floor finish to the next slab soffit) for a plan kind. */
export function planHeight(data, kind) {
  const L = data.levels;
  if (kind === 'gnd') return data.consts.lobbyTop - L[gIndex(data)].y;
  // the lowest storey of the levels drawn with this plan (PR-E: floor 5 -> 6 is lower than the parking decks)
  let H = Infinity;
  for (let i = 0; i + 1 < L.length; i++) if (L[i].plan === kind) H = Math.min(H, L[i + 1].y - L[i].y - data.consts.slab);
  return H;
}

function clean(g) {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  return out;
}

/** Closed polygon (flat metres) extruded from y0 to y1. */
function extrude(pts, y0, y1) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0], -pts[1]);
  for (let i = 2; i < pts.length; i += 2) shape.lineTo(pts[i], -pts[i + 1]);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, steps: 1, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return clean(g);
}

/** Box along segment a-b (metres), thickness t, from y0 to y1. */
function segBox(au, av, bu, bv, t, y0, y1) {
  const du = bu - au, dv = bv - av;
  const L = Math.hypot(du, dv);
  const g = new THREE.BoxGeometry(L, y1 - y0, t);
  g.rotateY(-Math.atan2(dv, du));
  g.translate((au + bu) / 2, (y0 + y1) / 2, (av + bv) / 2);
  return clean(g);
}

function rectBox(r, y0, y1) {
  const g = new THREE.BoxGeometry(r[2] - r[0], y1 - y0, r[3] - r[1]);
  g.translate((r[0] + r[2]) / 2, (y0 + y1) / 2, (r[1] + r[3]) / 2);
  return clean(g);
}

/** Horizontal quads for rects at height y. up = true faces +Y (floor), false faces -Y (ceiling). */
function quads(rects, y, up) {
  const pos = new Float32Array(rects.length * 18);
  const nor = new Float32Array(rects.length * 18);
  const ny = up ? 1 : -1;
  let o = 0;
  for (const [u0, v0, u1, v1] of rects) {
    const a = [u0, y, v0], b = [u0, y, v1], c = [u1, y, v1], d = [u1, y, v0];
    const tri = up ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    for (const p of tri) { pos.set(p, o); nor[o + 1] = ny; o += 3; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/**
 * PR-5 lift shaft on one level: front wall (landing side) with the door opening, side and back walls (shared halves between
 * neighbours) -> `wall`; stainless architrave and jamb linings, sill plate, call panel plate and buttons, floor indicator
 * housing -> `steel`. The landing door leaves, cars and indicators move (lifts.js).
 */
function liftShell(s, H, drawn, wall, steel) {
  const box = (w0, w1, d0, d1, y0, y1, out, test = false) => {
    if (w1 - w0 < 0.005 || d1 - d0 < 0.005 || y1 - y0 < 0.005) return;
    const r = liftRect(s, w0, w1, d0, d1);
    if (test && !drawn(rectPts(r), false)) return;
    out.push(rectBox(r, y0, y1));
  };
  const a = -s.W / 2 - s.sideL, b = s.W / 2 + s.sideR, o = s.ow / 2, top = H;
  const F = -FRONT_OUT;
  box(a, -o, F, FRONT_T, 0, top, wall, true);
  box(o, b, F, FRONT_T, 0, top, wall, true);
  box(-o, o, F, FRONT_T, DOOR_H, top, wall, true);
  box(a, -s.W / 2, FRONT_T, s.D + s.back, 0, top, wall, true);
  box(s.W / 2, b, FRONT_T, s.D + s.back, 0, top, wall, true);
  box(a, b, s.D, s.D + s.back, 0, top, wall, true);
  // architrave: jambs and head 70 mm on the landing face, lining the opening through the wall
  box(-o - 0.07, -o + 0.012, F - 0.02, FRONT_T, 0.02, DOOR_H + 0.08, steel);
  box(o - 0.012, o + 0.07, F - 0.02, FRONT_T, 0.02, DOOR_H + 0.08, steel);
  box(-o + 0.012, o - 0.012, F - 0.02, FRONT_T, DOOR_H - 0.012, DOOR_H + 0.08, steel);
  box(-o - 0.03, o + 0.03, SILL_D0, CAR_D0 - 0.005, 0, 0.022, steel);
  // call panel (plate and two buttons) and the indicator housing over the door
  const cp = callPanel(s);
  box(cp.w - 0.05, cp.w + 0.05, F - 0.012, F, cp.y - 0.15, cp.y + 0.15, steel);
  for (const dy of [0.05, -0.05]) box(cp.w - 0.018, cp.w + 0.018, F - 0.02, F - 0.012, cp.y + dy - 0.018, cp.y + dy + 0.018, steel);
  box(-0.22, 0.22, F - 0.016, F, DOOR_H + 0.14, DOOR_H + 0.34, steel);
}

/**
 * Walls round the lobby rect: on the ground with the entrance passage mouth left open (lintel above); PR-E: on the
 * basements / podium floors (exits given) with the parking-deck exits left open (2.4 m, lintel above).
 */
function lobbyWalls(data, H, out, exits = null, kind = 'gnd') {
  // PR-E: the region is the lobby rect plus the plan's extra rects (emergency stair region, basement corridor); each rect
  // edge is walled where no other region rect covers it
  const rects = lobbyRects(data, kind);
  const t = LOBBY_T, h = t / 2;
  let open = Math.min(data.consts.passTop - data.levels[gIndex(data)].y, H - 0.2);   // passage ceiling above the lobby floor
  if (exits) open = Math.min(2.4, H - 0.2);
  const seg = (ed, a, b, y0, y1) => {
    if (b - a < 0.01) return;
    out.push(ed.ax === 0 ? segBox(a, ed.at, b, ed.at, t, y0, y1) : segBox(ed.at, a, ed.at, b, t, y0, y1));
  };
  rects.forEach((R, ri) => {
    const [u0, v0, u1, v1] = R;
    // edges: [fixed axis value (wall centre), raw edge value, along-axis min, max, axis (0 = edge runs along u at fixed v)]
    const edges = [
      { ax: 0, at: v0 - h, raw: v0, a: u0 - t, b: u1 + t, sgn: -1 },
      { ax: 0, at: v1 + h, raw: v1, a: u0 - t, b: u1 + t, sgn: 1 },
      { ax: 1, at: u0 - h, raw: u0, a: v0, b: v1, sgn: -1 },
      { ax: 1, at: u1 + h, raw: u1, a: v0, b: v1, sgn: 1 },
    ];
    for (const ed of edges) {
      const gaps = [], solid = [];
      // parts of the edge inside another region rect: no wall at all
      rects.forEach((o, oi) => {
        if (oi === ri) return;
        const c0 = ed.ax === 0 ? o[1] : o[0], c1 = ed.ax === 0 ? o[3] : o[2];
        if (c0 < ed.raw - 0.005 && c1 > ed.raw + 0.005) solid.push(ed.ax === 0 ? [o[0] - t, o[2] + t] : [o[1] - t, o[3] + t]);
      });
      if (exits) {
        for (const x of exits) {
          // exit [u0, v0, u1, v1 (cm), ax, sgn]: ax 1 = on an edge at fixed v (that edge runs along u)
          if ((x[4] === 1 ? 0 : 1) !== ed.ax || x[5] !== ed.sgn) continue;
          const r = cmRect(x), c0 = ed.ax === 0 ? r[1] : r[0], c1 = ed.ax === 0 ? r[3] : r[2];
          if (c0 < ed.raw && c1 > ed.raw) gaps.push(ed.ax === 0 ? [r[0], r[2]] : [r[1], r[3]]);
        }
      } else if (ri === 0 && data.entry) {
        const e = cmRect(data.entry.rect);
        // passage along u (ax 0) meets an edge at fixed u; along v meets an edge at fixed v
        if ((data.entry.ax === 0 ? 1 : 0) === ed.ax && data.entry.dir === ed.sgn) gaps.push(data.entry.ax === 0 ? [e[1], e[3]] : [e[0], e[2]]);
      }
      // merged intervals: kind 2 = no wall (inside another rect), 1 = opening with a lintel
      const iv = solid.map((g) => [g[0], g[1], 2]).concat(gaps.map((g) => [g[0], g[1], 1]))
        .map((g) => [Math.max(ed.a, g[0]), Math.min(ed.b, g[1]), g[2]]).filter((g) => g[1] > g[0]).sort((x, y) => x[0] - y[0]);
      // sweep: wall where nothing, lintel where only gaps, nothing where solid
      const cuts = [ed.a, ed.b];
      for (const g of iv) cuts.push(g[0], g[1]);
      const xs = [...new Set(cuts)].sort((x, y) => x - y);
      for (let k = 0; k + 1 < xs.length; k++) {
        const a = xs[k], b = xs[k + 1], mid = (a + b) / 2;
        let m = 0;
        for (const g of iv) if (g[0] <= mid && g[1] >= mid) m = Math.max(m, g[2]);
        if (m === 0) seg(ed, a, b, 0, H); else if (m === 1) seg(ed, a, b, open, H);
      }
    }
  });
}

/**
 * Street passage (ground plan): floor boxes (flat, with the entrance steps), side walls and a ceiling, all derived from the
 * PASSAGE cells of the raster. The outer end stays open. Heights are relative to the lobby floor (instance y).
 * Pushes into the wall / floor / ceil lists.
 */
export function passageParts(data, grid, wall, floor, ceil, ceiling = true) {
  const info = passageInfo(data);
  if (!info) return;
  const { nu, nv, a, u0, v0 } = grid;
  const y0 = data.levels[gIndex(data)].y;
  const base = PASS_BASE - y0;
  const top = data.consts.passTop - y0;
  // floor: one box set per distinct height
  const buckets = new Map();
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      if (a[j * nu + i] !== PASSAGE) continue;
      const h = passageH(info, u0 + (i + 0.5) * CELL, v0 + (j + 0.5) * CELL);
      const key = Math.round(h * 1000);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { h, a: new Uint8Array(nu * nv) }));
      b.a[j * nu + i] = 1;
    }
  }
  for (const b of buckets.values()) {
    const g = { u0, v0, nu, nv, a: b.a };
    for (const r of greedyRects(g, 1)) floor.push(rectBox(r, base, b.h - y0 + FLOOR_FINISH));
  }
  const g = { u0, v0, nu, nv, a: new Uint8Array(nu * nv) };
  for (let k = 0; k < a.length; k++) if (a[k] === PASSAGE) g.a[k] = 1;
  const rects = greedyRects(g, 1);
  if (ceiling && rects.length) ceil.push(quads(rects, top, false));
  // side walls: every PASSAGE cell edge that faces a WALL cell (the outer end faces APRON cells, so it stays open)
  const at = (i, j) => (i < 0 || j < 0 || i >= nu || j >= nv ? WALL : a[j * nu + i]);
  const T = PASS_WALL_T;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const alongN = di !== 0 ? nv : nu;
    const acrossN = di !== 0 ? nu : nv;
    for (let c = 0; c < acrossN; c++) {
      let start = -1;
      for (let r = 0; r <= alongN; r++) {
        const i = di !== 0 ? c : r, j = di !== 0 ? r : c;
        const edge = r < alongN && at(i, j) === PASSAGE && at(i + di, j + dj) === WALL;
        if (edge && start < 0) start = r;
        if (edge || start < 0) continue;
        if (di !== 0) {
          const u = u0 + (c + (di > 0 ? 1 : 0)) * CELL;
          wall.push(rectBox([Math.min(u, u + di * T), v0 + start * CELL, Math.max(u, u + di * T), v0 + r * CELL], base, top));
        } else {
          const v = v0 + (c + (dj > 0 ? 1 : 0)) * CELL;
          wall.push(rectBox([u0 + start * CELL, Math.min(v, v + dj * T), u0 + r * CELL, Math.max(v, v + dj * T)], base, top));
        }
        start = -1;
      }
    }
  }
}

/**
 * Footprint coverage test on the plan grid: share of the cells of polygon `pts` (flat metres) that are set in `mask`.
 * Pieces too thin to cover a cell centre are tested on their centre line cells. Uses one scratch grid.
 */
function coverTester(grid) {
  const scratch = blankLike(grid);
  const { nu, nv, u0, v0 } = grid;
  return (pts, mask) => {
    let iu0 = nu, iu1 = -1, jv0 = nv, jv1 = -1;
    for (let k = 0; k < pts.length; k += 2) {
      const i = Math.floor((pts[k] - u0) / CELL), j = Math.floor((pts[k + 1] - v0) / CELL);
      iu0 = Math.min(iu0, i); iu1 = Math.max(iu1, i); jv0 = Math.min(jv0, j); jv1 = Math.max(jv1, j);
    }
    iu0 = Math.max(0, iu0); jv0 = Math.max(0, jv0); iu1 = Math.min(nu - 1, iu1); jv1 = Math.min(nv - 1, jv1);
    fillPoly(scratch, pts, 1);
    let n = 0, hit = 0;
    for (let j = jv0; j <= jv1; j++) {
      for (let i = iu0; i <= iu1; i++) {
        const k = j * nu + i;
        if (!scratch.a[k]) continue;
        scratch.a[k] = 0; n++;
        if (mask.a[k]) hit++;
      }
    }
    if (n) return hit / n;
    // thin piece: sample its outline vertices' mid points
    let m = 0;
    for (let k = 0; k < pts.length; k += 2) {
      const q = (k + 2) % pts.length;
      const i = Math.floor(((pts[k] + pts[q]) / 2 - u0) / CELL), j = Math.floor(((pts[k + 1] + pts[q + 1]) / 2 - v0) / CELL);
      if (i >= 0 && j >= 0 && i < nu && j < nv && mask.a[j * nu + i]) m++;
    }
    return m / (pts.length / 2);
  };
}

/**
 * Wall polygon `pts` (flat metres) with every edge that runs along the GLB solids (`raw`, undilated glbMask) moved
 * FACADE_GAP into the wall (capped at 30% of the wall's mean width), so the generated face sits behind the GLB face
 * instead of on it. Other edges stay. Returns the original points when the result would fold over.
 */
function insetOnGlb(pts, raw) {
  const n = pts.length / 2;
  if (n < 3) return pts;
  const { nu, nv, u0, v0 } = raw;
  const at = (u, v) => { const i = Math.floor((u - u0) / CELL), j = Math.floor((v - v0) / CELL); return i >= 0 && j >= 0 && i < nu && j < nv && raw.a[j * nu + i] === 1; };
  let area = 0, per = 0;
  for (let k = 0; k < n; k++) { const q = (k + 1) % n; area += pts[2 * k] * pts[2 * q + 1] - pts[2 * q] * pts[2 * k + 1]; per += Math.hypot(pts[2 * q] - pts[2 * k], pts[2 * q + 1] - pts[2 * k + 1]); }
  if (!per || Math.abs(area) < 1e-4) return pts;
  const sgn = area > 0 ? 1 : -1;                 // CCW in (u, v): inward normal of edge (du, dv) is (-dv, du)
  const d = Math.min(FACADE_GAP, 0.3 * Math.abs(area) / per);   // |area| / per ~ half the width of a thin wall
  const off = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
  let any = false;
  for (let k = 0; k < n; k++) {
    const q = (k + 1) % n, au = pts[2 * k], av = pts[2 * k + 1], bu = pts[2 * q], bv = pts[2 * q + 1];
    const L = Math.hypot(bu - au, bv - av);
    if (L < 1e-3) continue;
    const iu = -sgn * (bv - av) / L, iv = sgn * (bu - au) / L;
    nx[k] = iu; ny[k] = iv;
    if (L < 0.08) continue;
    const m = Math.max(2, Math.ceil(L / CELL));
    let hit = 0;
    for (let s = 0; s < m; s++) {
      const t = (s + 0.5) / m, pu = au + (bu - au) * t, pv = av + (bv - av) * t;
      if (at(pu - iu * 0.05, pv - iv * 0.05) || at(pu + iu * 0.03, pv + iv * 0.03)) hit++;
    }
    if (hit >= 0.6 * m) { off[k] = d; any = true; }
  }
  if (!any) return pts;
  const out = new Array(2 * n);
  for (let k = 0; k < n; k++) {
    const p = (k + n - 1) % n;                    // edge p ends at vertex k, edge k starts there
    const pu = pts[2 * k], pv = pts[2 * k + 1];
    const a1u = nx[p] * off[p], a1v = ny[p] * off[p], a2u = nx[k] * off[k], a2v = ny[k] * off[k];
    const cr = nx[p] * ny[k] - ny[p] * nx[k];
    if (Math.abs(cr) < 0.2) { out[2 * k] = pu + (off[k] ? a2u : a1u); out[2 * k + 1] = pv + (off[k] ? a2v : a1v); continue; }
    // vertex of the two offset lines: x = P + a, with x.n_p = P.n_p + off_p and x.n_k = P.n_k + off_k
    const r1 = off[p], r2 = off[k];
    out[2 * k] = pu + (r1 * ny[k] - r2 * ny[p]) / cr;
    out[2 * k + 1] = pv + (r2 * nx[p] - r1 * nx[k]) / cr;
  }
  let a2 = 0;
  for (let k = 0; k < n; k++) { const q = (k + 1) % n; a2 += out[2 * k] * out[2 * q + 1] - out[2 * q] * out[2 * k + 1]; }
  return a2 * area > 0 && Math.abs(a2) > 0.3 * Math.abs(area) ? out : pts;
}

/** Phase 3: keep only the GLB mask cells within FACADE_ZONE of the floor outline (slab + open rects). */
function facadeOnly(data, kind, grid, raw) {
  const plan = data.plans[kind];
  const inside = blankLike(grid);
  fillPoly(inside, cmPts(data.slab), 1);
  for (const r of plan.open ? data.open.concat(plan.open) : data.open) fillRect(inside, cmRect(r), 1);
  const edge = blankLike(grid);
  for (let k = 0; k < edge.a.length; k++) edge.a[k] = inside.a[k] ? 0 : 1;
  const zone = dilate(edge, Math.round(FACADE_ZONE / CELL));
  for (let k = 0; k < raw.a.length; k++) if (!zone.a[k]) raw.a[k] = 0;
  return raw;
}

/** Door frame: two jambs and a head, FRAME_T deep (Phase 3: or the host wall + 4 cm, plan.doorT), round the opening a-b
 * (metres), head at DOOR_HEAD. */
export function doorFrame(au, av, bu, bv, out, depth = FRAME_T) {
  const L = Math.hypot(bu - au, bv - av);
  if (L < 0.3) return;
  const tu = (bu - au) / L, tv = (bv - av) / L, h = FRAME_W / 2;
  for (const [cu, cv] of [[au, av], [bu, bv]]) out.push(segBox(cu - tu * h, cv - tv * h, cu + tu * h, cv + tv * h, depth, 0, DOOR_HEAD));
  out.push(segBox(au - tu * h, av - tv * h, bu + tu * h, bv + tv * h, depth, DOOR_HEAD - FRAME_W, DOOR_HEAD));
}

/**
 * Build the merged geometries for one plan. `grid` comes from rasterPlan(data, kind).
 * On typ/conn, DWG pieces that the exterior GLB already draws (footprint COVERED inside the GLB solids, glbMask grown by a
 * cell) are left out, and so are wall lines / window spans that only repeat a DWG wall polygon: no double, coplanar walls.
 * Returns { wall, floor, ceil, col, liftDoor, frame } BufferGeometries (any may be null) and drawnDoors (per door line: frame drawn);
 * with a PR-6 hall also { hallFloor | lobbyFloor, hallCeil, trim, fixture, feature, metal } geometries, lamps and sign records.
 */
export function buildPlan(data, kind, grid, decks = []) {
  const plan = data.plans[kind];
  const H = planHeight(data, kind);
  const wall = [];
  const col = [];
  const doors = [];
  const frame = [];
  const drawnDoors = plan.doors.map(() => false);   // PR-4: door leaves hang only in the frames drawn here
  const cover = coverTester(grid);
  // Phase 3: on a solid-wall plan the GLB interior partitions are stripped at load (gstrip.js), so only the GLB facade
  // (within FACADE_ZONE of the floor outline) may stand in for a CAD wall; every interior CAD solid is drawn
  const raw = LOBBY_KINDS.has(kind) ? null : plan.solid ? facadeOnly(data, kind, grid, glbMask(data, kind, grid)) : glbMask(data, kind, grid);
  const glb = raw ? dilate(raw, 1) : null;
  const dwg = blankLike(grid);
  for (const w of plan.walls) fillPoly(dwg, cmPts(w), 1);
  const drawn = (pts, alsoDwg) => !(glb && cover(pts, glb) >= COVERED) && !(alsoDwg && cover(pts, dwg) >= COVERED);
  const seen = new Set();
  const faces = [];   // PR-6: outlines of the drawn walls, wall line strips and columns (hall trims follow their faces)
  for (const w of plan.walls) {
    const key = w.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const p = cmPts(w);
    // run 5: on a plan with wallsHead the door-cut walls stop at the door head and the uncut walls carry over every door
    // as one solid (no separate lintel, no seam above the frame)
    const top = plan.wallsHead && H > DOOR_HEAD + 0.05 ? DOOR_HEAD : H;
    if (drawn(p, false)) { const q = raw ? insetOnGlb(p, raw) : p; wall.push(extrude(q, 0, top)); faces.push(q); }
  }
  if (plan.wallsHead && H > DOOR_HEAD + 0.05) {
    for (const w of plan.wallsHead) {
      const p = cmPts(w);
      if (drawn(p, false)) wall.push(extrude(raw ? insetOnGlb(p, raw) : p, DOOR_HEAD, H));
    }
  }
  for (const l of plan.lines) {
    const p = cmPts(l);
    if (Math.hypot(p[2] - p[0], p[3] - p[1]) > 0.02 && drawn(segPts(p[0], p[1], p[2], p[3], LINE_T), true)) {
      wall.push(segBox(p[0], p[1], p[2], p[3], LINE_T, 0, H));
      faces.push(segPts(p[0], p[1], p[2], p[3], LINE_T));
    }
  }
  for (const w of plan.wins) {
    const p = cmPts(w);
    if (!drawn(segPts(p[0], p[1], p[2], p[3], 0.15), true)) continue;
    wall.push(segBox(p[0], p[1], p[2], p[3], 0.15, 0, SILL));
    if (H > WIN_HEAD + 0.02) wall.push(segBox(p[0], p[1], p[2], p[3], 0.15, WIN_HEAD, H));
  }
  if (H > DOOR_HEAD + 0.05) {
    // PR-5: the DWG lift door lines sit in the lift front walls (liftShell draws those openings): no lintel or frame
    const shafts = liftSpecs(data).map(shaftRect);
    const inShaft = (u, v) => shafts.some((r) => u > r[0] - 0.3 && u < r[2] + 0.3 && v > r[1] - 0.3 && v < r[3] + 0.3);
    plan.doors.forEach((d, di) => {
      const p = cmPts(d);
      if (inShaft((p[0] + p[2]) / 2, (p[1] + p[3]) / 2)) return;
      if (!drawn(segPts(p[0], p[1], p[2], p[3], 0.16), false)) return;
      drawnDoors[di] = true;
      // Phase 3: the lintel is as thick as the host wall (plan.doorT, cm), the frame 2 cm proud of it each side
      // and centred on the wall (plan.doorO, cm along the door line's left normal: DWG door lines often sit on one face)
      const t = plan.doorT ? plan.doorT[di] / 100 : 0.16;
      const o = plan.doorO ? plan.doorO[di] / 100 : 0, L = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1;
      const ou = (-(p[3] - p[1]) / L) * o, ov = ((p[2] - p[0]) / L) * o;
      // run 3: 2 cm into the jamb walls each end, so no hairline of light shows between the lintel and the wall ends
      const eu = ((p[2] - p[0]) / L) * 0.02, ev = ((p[3] - p[1]) / L) * 0.02;
      if (!plan.wallsHead) wall.push(segBox(p[0] + ou - eu, p[1] + ov - ev, p[2] + ou + eu, p[3] + ov + ev, t, DOOR_HEAD, H));
      doorFrame(p[0] + ou, p[1] + ov, p[2] + ou, p[3] + ov, frame, plan.doorT ? t + 0.04 : FRAME_T);
    });
  }
  const floor = [];
  const ceil = [];
  if (kind === 'gnd') { lobbyWalls(data, H, wall, null, 'gnd'); passageParts(data, grid, wall, floor, ceil); }
  else if (LOBBY_KINDS.has(kind)) lobbyWalls(data, H, wall, plan.exits ? Object.values(plan.exits).flat() : [], kind);
  for (const c of plan.cols) { const r = cmRect(c); if (drawn(rectPts(r), false)) { col.push(rectBox(r, 0, H)); faces.push(rectPts(r)); } }
  for (const sp of liftSpecs(data)) liftShell(sp, H, drawn, wall, doors);
  // PR-6: the common hall gets its own floor and a dropped ceiling (hall.js); the plain floor and ceiling skip its cells
  let hall = null, hg = null;
  if (plan.hall && plan.hall.length) {
    hg = hallGrid(plan, grid);
    hall = buildHall(data, kind, grid, hg, H, faces, drawnDoors, decks);
  }
  const rest = hg ? { ...grid, a: grid.a.map((x, k) => (hg.a[k] ? WALL : x)) } : grid;
  const rects = greedyRects(rest, OPEN);
  const merge = (list) => {
    if (!list.length) return null;
    const g = mergeGeometries(list, false);
    for (const x of list) x.dispose();
    g.computeBoundingSphere();
    return g;
  };
  return {
    wall: merge(wall),
    col: merge(col),
    liftDoor: merge(doors),
    frame: merge(frame),
    drawnDoors,
    floor: merge(rects.length ? [quads(rects, FLOOR_FINISH, true), ...floor] : floor),
    ceil: merge(rects.length ? [quads(rects, H - CEIL_GAP, false), ...ceil] : ceil),
    ...(hall ? hall.geos : {}),
    lamps: hall ? hall.lamps : [],
    signs: hall ? hall.signs : [],
  };
}
