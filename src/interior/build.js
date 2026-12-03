import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cmPts, cmRect, greedyRects, OPEN } from './raster.js';

// Geometry for one plan kind, in tower-local metres: x = u, z = v, y = 0 at the finished floor level.
// Instancing (tower.js) moves a copy to each level that uses the plan.

const M = 0.01;
const DOOR_HEAD = 2.13;
const SILL = 0.9;
const WIN_HEAD = 2.29;
const FINISH = 0.012;   // floor finish above the GLB slab top, ceiling below the next slab, so they never z-fight
const LINE_T = 0.12;    // open DWG wall lines become strips this thick
const LOBBY_T = 0.2;
const PASS_OPEN_H = 3.0;

/** Clear storey height (floor finish to the next slab soffit) for a plan kind. */
export function planHeight(data, kind) {
  const L = data.levels;
  if (kind === 'gnd') return data.consts.lobbyTop - L[0].y;
  const i = L.findIndex((l) => l.plan === kind);
  return L[i + 1].y - L[i].y - data.consts.slab;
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

function liftDoor(c, H) {
  const r = cmRect(c);
  const face = c[4] | 0;
  const along = face < 2 ? r[3] - r[1] : r[2] - r[0];
  const w = Math.min(1.1, along - 0.3);
  const h = Math.min(2.1, H - 0.1);
  if (face < 2) {
    const u = face === 0 ? r[0] - 0.02 : r[2] + 0.02;
    const v = (r[1] + r[3]) / 2;
    return rectBox([u - 0.02, v - w / 2, u + 0.02, v + w / 2], 0, h);
  }
  const v = face === 2 ? r[1] - 0.02 : r[3] + 0.02;
  const u = (r[0] + r[2]) / 2;
  return rectBox([u - w / 2, v - 0.02, u + w / 2, v + 0.02], 0, h);
}

/** Walls round the ground lobby rect, with the entrance passage mouth left open (lintel above). */
function lobbyWalls(data, H, out) {
  const [u0, v0, u1, v1] = cmRect(data.lobby);
  const t = LOBBY_T, h = t / 2;
  // edges: [fixed axis value, along-axis min, max, axis (0 = edge runs along u at fixed v)]
  const edges = [
    { ax: 0, at: v0 - h, a: u0 - t, b: u1 + t, sgn: -1 },
    { ax: 0, at: v1 + h, a: u0 - t, b: u1 + t, sgn: 1 },
    { ax: 1, at: u0 - h, a: v0, b: v1, sgn: -1 },
    { ax: 1, at: u1 + h, a: v0, b: v1, sgn: 1 },
  ];
  let gap = null;
  if (data.entry) {
    const e = cmRect(data.entry.rect);
    // passage along u (ax 0) meets an edge at fixed u; along v meets an edge at fixed v
    gap = data.entry.ax === 0
      ? { ax: 1, sgn: data.entry.dir, a: e[1], b: e[3] }
      : { ax: 0, sgn: data.entry.dir, a: e[0], b: e[2] };
  }
  const seg = (ed, a, b, y0, y1) => {
    if (b - a < 0.01) return;
    out.push(ed.ax === 0 ? segBox(a, ed.at, b, ed.at, t, y0, y1) : segBox(ed.at, a, ed.at, b, t, y0, y1));
  };
  for (const ed of edges) {
    if (gap && gap.ax === ed.ax && gap.sgn === ed.sgn) {
      seg(ed, ed.a, gap.a, 0, H);
      seg(ed, gap.b, ed.b, 0, H);
      seg(ed, gap.a, gap.b, Math.min(PASS_OPEN_H, H - 0.2), H);
    } else seg(ed, ed.a, ed.b, 0, H);
  }
}

/**
 * Build the merged geometries for one plan. `grid` comes from rasterPlan(data, kind).
 * Returns { wall, floor, ceil, col, liftDoor } BufferGeometries (any may be null).
 */
export function buildPlan(data, kind, grid) {
  const plan = data.plans[kind];
  const H = planHeight(data, kind);
  const wall = [];
  const col = [];
  const doors = [];
  for (const w of plan.walls) wall.push(extrude(cmPts(w), 0, H));
  for (const l of plan.lines) {
    const p = cmPts(l);
    if (Math.hypot(p[2] - p[0], p[3] - p[1]) > 0.02) wall.push(segBox(p[0], p[1], p[2], p[3], LINE_T, 0, H));
  }
  for (const w of plan.wins) {
    const p = cmPts(w);
    wall.push(segBox(p[0], p[1], p[2], p[3], 0.15, 0, SILL));
    if (H > WIN_HEAD + 0.02) wall.push(segBox(p[0], p[1], p[2], p[3], 0.15, WIN_HEAD, H));
  }
  if (H > DOOR_HEAD + 0.05) {
    for (const d of plan.doors) {
      const p = cmPts(d);
      wall.push(segBox(p[0], p[1], p[2], p[3], 0.16, DOOR_HEAD, H));
    }
  }
  if (kind === 'gnd') lobbyWalls(data, H, wall);
  for (const c of plan.cols) col.push(rectBox(cmRect(c), 0, H));
  for (const c of plan.lifts) { col.push(rectBox(cmRect(c), 0, H)); doors.push(liftDoor(c, H)); }
  const rects = greedyRects(grid, OPEN);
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
    floor: rects.length ? quads(rects, FINISH, true) : null,
    ceil: rects.length ? quads(rects, H - FINISH, false) : null,
  };
}
