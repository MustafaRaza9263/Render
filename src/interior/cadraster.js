// Collision grid for a CAD v2 plan. Pure math, no three.js.
import { liftSpecs, shaftRect as liftShaftRect } from './liftspec.js';
import {
  CELL, OPEN, WALL, SHAFT, makeGrid, fillPoly, fillRect,
  plansStairs, shaftRect, rasterLegs, entryLegs, apronRect, cmRect,
} from './raster.js';

const M = 0.01;

function metres(ring) {
  const out = new Array(ring.length);
  for (let i = 0; i < ring.length; i++) out[i] = ring[i] * M;
  return out;
}

/**
 * Walk grid for one CAD plan. Floors open, solids and glazing blocked, door quads open,
 * lift shafts walled, stair shafts marked. Ground also gets the v1 apron and passage.
 */
export function rasterCadPlan(data, kind) {
  const plan = data.plans[kind];
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  const grow = (u, v) => {
    if (u < u0) u0 = u;
    if (u > u1) u1 = u;
    if (v < v0) v0 = v;
    if (v > v1) v1 = v;
  };
  const growRing = (ring) => {
    for (let i = 0; i < ring.length; i += 2) grow(ring[i] * M, ring[i + 1] * M);
  };
  for (const s of plan.solids) growRing(s.r);
  for (const key of ['flat', 'hall']) {
    for (const poly of plan.floors[key]) for (const ring of poly) growRing(ring);
  }
  if (kind === 'gnd') {
    const legs = entryLegs(data);
    for (const l of legs) {
      const m = cmRect(l.rect);
      grow(m[0], m[1]);
      grow(m[2], m[3]);
    }
    if (legs.length) {
      const m = apronRect(legs[legs.length - 1]);
      grow(m[0], m[1]);
      grow(m[2], m[3]);
    }
  }
  const g = makeGrid(u0, v0, u1, v1);
  for (const key of ['flat', 'hall']) {
    for (const poly of plan.floors[key]) {
      fillPoly(g, metres(poly[0]), OPEN);
      for (let h = 1; h < poly.length; h++) fillPoly(g, metres(poly[h]), WALL);
    }
  }
  for (const s of plan.solids) fillPoly(g, metres(s.r), WALL);
  for (const op of plan.openings) {
    if (!op.quad || op.quad.length < 6) continue;
    if (op.k === 'window' || op.k === 'vent' || op.k === 'glass') fillPoly(g, metres(op.quad), WALL);
    else if (op.k === 'door' || op.k === 'doorway' || op.k === 'slider') fillPoly(g, metres(op.quad), OPEN);
  }
  for (const sp of liftSpecs(data)) fillRect(g, liftShaftRect(sp), WALL);
  for (const st of plansStairs(data, kind)) fillRect(g, shaftRect(st), SHAFT);
  if (kind === 'gnd') rasterLegs(g, data, plan);
  return g;
}

export { CELL };
