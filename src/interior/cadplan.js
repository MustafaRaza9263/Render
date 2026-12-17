import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { doorFrame, FRAME_T, planHeight } from './build.js';

// CAD v2 plan geometry. Wall and column prisms are the closed solids from the plan;
// openings cut sill and lintel prisms out of that height and hang frames and glass on the same quad.

const M = 0.01;

function flipWinding(g) {
  const idx = g.getIndex();
  if (!idx) return g;
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i);
    idx.setX(i, idx.getX(i + 2));
    idx.setX(i + 2, a);
  }
  idx.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Extrude a cm ring from y0 to y1. rotateX(+90°) maps plan (u, v) onto (x, z). */
function prism(ring, y0, y1) {
  if (!ring || ring.length < 6 || y1 - y0 < 0.005) return null;
  const shape = new THREE.Shape();
  shape.moveTo(ring[0] * M, ring[1] * M);
  for (let i = 2; i < ring.length; i += 2) shape.lineTo(ring[i] * M, ring[i + 1] * M);
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(Math.PI / 2);
  g.translate(0, y1, 0);
  return g;
}

function shapeOf(poly) {
  const shape = new THREE.Shape();
  const outer = poly[0];
  shape.moveTo(outer[0] * M, outer[1] * M);
  for (let i = 2; i < outer.length; i += 2) shape.lineTo(outer[i] * M, outer[i + 1] * M);
  for (let h = 1; h < poly.length; h++) {
    const hole = poly[h];
    const path = new THREE.Path();
    path.moveTo(hole[0] * M, hole[1] * M);
    for (let i = 2; i < hole.length; i += 2) path.lineTo(hole[i] * M, hole[i + 1] * M);
    shape.holes.push(path);
  }
  return shape;
}

/** Floor plate at y = 0.02, facing up. CCW plan rings face down after rotateX(+90°), so the winding is flipped. */
function floorGeom(poly) {
  const g = new THREE.ShapeGeometry(shapeOf(poly));
  g.rotateX(Math.PI / 2);
  g.translate(0, 0.02, 0);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) flipWinding(g);
  return g;
}

/** Ceiling: the floor triangles moved to H − 0.03 and turned to face down, without mirroring u, v. */
function ceilGeom(floor, y) {
  const g = floor.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, y);
  p.needsUpdate = true;
  return flipWinding(g);
}

function pane(au, av, bu, bv, t, y0, y1) {
  const du = bu - au, dv = bv - av;
  const L = Math.hypot(du, dv);
  if (L < 0.05 || y1 - y0 < 0.02) return null;
  const g = new THREE.BoxGeometry(L, y1 - y0, t);
  g.rotateY(-Math.atan2(dv, du));
  g.translate((au + bu) / 2, (y0 + y1) / 2, (av + bv) / 2);
  return g;
}

function mergeList(list) {
  const geos = list.filter(Boolean);
  if (!geos.length) return null;
  for (const g of geos) if (g.getAttribute('uv')) g.deleteAttribute('uv');
  let merged;
  try {
    merged = mergeGeometries(geos, false);
  } catch (e) {
    for (const g of geos) g.dispose();
    return null;
  }
  for (const g of geos) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Merged geometries for one CAD plan kind.
 * { wall, col, frame, floor, ceil, hallFloor, hallCeil, glass, drawnDoors, lamps, signs }
 */
export function buildCadPlan(data, kind) {
  const plan = data.plans[kind];
  const H = planHeight(data, kind);
  const wall = [];
  const col = [];
  const frame = [];
  const glass = [];
  for (const s of plan.solids) {
    const g = prism(s.r, 0, H);
    if (!g) continue;
    if (s.k === 'wall') wall.push(g);
    else col.push(g);
  }
  for (const op of plan.openings) {
    const head = op.head * M;
    const sill = op.sill * M;
    if (op.k === 'door' || op.k === 'doorway' || op.k === 'slider') {
      const g = prism(op.quad, head, H);
      if (g) wall.push(g);
    } else if (op.k === 'window' || op.k === 'vent') {
      const below = prism(op.quad, 0, sill);
      const above = prism(op.quad, head, H);
      if (below) wall.push(below);
      if (above) wall.push(above);
    }
    if (op.glass) {
      const paneG = pane(op.a[0] * M, op.a[1] * M, op.b[0] * M, op.b[1] * M, 0.006, sill, head);
      if (paneG) glass.push(paneG);
    }
    if (op.k === 'door' || op.k === 'doorway') {
      doorFrame(op.a[0] * M, op.a[1] * M, op.b[0] * M, op.b[1] * M, frame, FRAME_T);
    }
  }
  const floor = [];
  const hallFloor = [];
  for (const poly of plan.floors.flat) floor.push(floorGeom(poly));
  for (const poly of plan.floors.hall) hallFloor.push(floorGeom(poly));
  const ceil = floor.map((g) => ceilGeom(g, H - 0.03));
  const hallCeil = hallFloor.map((g) => ceilGeom(g, H - 0.03));
  return {
    wall: mergeList(wall),
    col: mergeList(col),
    frame: mergeList(frame),
    floor: mergeList(floor),
    ceil: mergeList(ceil),
    hallFloor: mergeList(hallFloor),
    hallCeil: mergeList(hallCeil),
    glass: mergeList(glass),
    drawnDoors: plan.doors.map(() => true),
    lamps: [],
    signs: [],
  };
}
