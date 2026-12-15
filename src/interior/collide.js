import { CELL, OPEN, WALL, PASSAGE, APRON, entryLegs, cmRect, gIndex } from './raster.js';
import { stairAt, stairHeight, inTread, DIV } from './stairs.js';

// Walker collision against a tower's plan raster. Pure math, no three.js.
// A level is walkable where its plan grid is OPEN, PASSAGE or APRON. WALL and SHAFT cells block (stairs come later).
// Height is the level's finished floor, except in the street passage where the entrance steps set it, and in a stair
// shaft where stairs.js gives the step under the walker (the nearest one within STAIR_TOL of the current height).

export const RADIUS_IN = 0.2;    // body radius indoors (m). Phase 3 run 7: was 0.25; a 0.76 m CAD door is cut 0.72 m clear and the 0.1 m raster leaves 0.7 m open, so 0.25 left a 0.2 m band that the 0.25 m reach probe and diagonal walking missed (T2 bath, T6 service balconies); 0.2 leaves 0.3 m, so any CAD door >= 0.7 m is walkable. walk.js nearFor() keeps the near plane inside it
const STEP_MAX = 0.5;            // largest height change accepted in one move (m)
const STAIR_TOL = 0.2;           // body centre on a stair: one riser (~0.155 m) at a time
const PROBE_TOL = 0.45;          // body edge probes: the ground under them may differ by this much (a kerb or 2-3 risers)
const RISER = 0.15;              // entrance step riser (m)
const TREAD = 0.3;               // entrance step tread (m)
const M0 = 0.15;                 // flat landing at the street end before the first step (m)
const PROBES = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071]];

export const walkable = (c) => c === OPEN || c === PASSAGE || c === APRON;

export function cellVal(g, u, v) {
  const i = Math.floor((u - g.u0) / CELL);
  const j = Math.floor((v - g.v0) / CELL);
  if (i < 0 || j < 0 || i >= g.nu || j >= g.nv) return -1;
  return g.a[j * g.nu + i];
}

/**
 * Entrance passage geometry for a tower (cached on data): the outer leg, the street height hs, the lobby floor hl,
 * and the n entrance steps (n = 0 when the street is level with the lobby). null when the tower has no entrance.
 * s = distance inward from the outer end of the outer leg.
 */
export function passageInfo(data) {
  if (data._pass !== undefined) return data._pass;
  const legs = entryLegs(data);
  if (!legs.length) return (data._pass = null);
  const outer = legs[legs.length - 1];
  const r = cmRect(outer.rect);
  const hs = data.entry.hs;
  const hl = data.levels[gIndex(data)].y;
  const dh = hl - hs;
  const n = Math.abs(dh) < 0.04 ? 0 : Math.max(1, Math.round(Math.abs(dh) / RISER));
  const legLen = r[2 + outer.ax] - r[outer.ax];
  const tread = n ? Math.min(TREAD, (legLen - 2 * M0) / n) : 0;
  return (data._pass = {
    ax: outer.ax, dir: outer.dir, hs, hl, n, tread,
    outerCoord: outer.dir > 0 ? r[2 + outer.ax] : r[outer.ax],
  });
}

/** Signed distance inward from the outer end of the street passage at local (u, v): negative beyond it (street side). */
export function passageS(info, u, v) {
  const c = info.ax === 0 ? u : v;
  return info.dir > 0 ? info.outerCoord - c : c - info.outerCoord;
}

/** Floor height in the street passage at local (u, v): street level, then n steps up to the lobby floor. */
export function passageH(info, u, v) {
  if (!info.n) return info.hl;
  const k = Math.max(0, Math.min(info.n, Math.floor((passageS(info, u, v) - M0) / info.tread) + 1));
  return info.hs + ((info.hl - info.hs) * k) / info.n;
}

/** PR-E: local (u, v) inside a parking-deck exit strip of podium floor n. */
export function inExit(data, n, u, v) {
  const ex = data.plans.pod && data.plans.pod.exits && data.plans.pod.exits[String(n)];
  if (!ex) return false;
  const U = u * 100, V = v * 100;
  return ex.some((r) => U > r[0] && U < r[2] && V > r[1] && V < r[3]);
}

/** Floor height of level index k at local (u, v) from its plan grid (street passage heights included); NaN when blocked. */
function floorAt(ti, k, u, v) {
  const L = ti.data.levels[k];
  const p = L && L.plan ? ti.plans[L.plan] : null;
  if (!p) return NaN;
  const c = cellVal(p.grid, u, v);
  if (!walkable(c)) return c === WALL && ti.liftFloor ? ti.liftFloor(k, u, v) : NaN;   // PR-5: a lift car standing at k, its open doorway
  if (c === APRON && L.plan === 'pod') return inExit(ti.data, L.n, u, v) ? L.y : NaN;   // PR-E: deck exits are per level
  return c === PASSAGE || c === APRON ? passageH(passageInfo(ti.data), u, v) : L.y;
}

/**
 * Floor height if a body can stand at local (u, v), coming from height fromH on level index k; NaN otherwise.
 * Inside a stair shaft the step under the body decides; elsewhere the plan grid of the level. Each edge probe must
 * land on ground within PROBE_TOL of the new height, and may not cross the lane divider while on a flight, so a
 * floor beside a flight (or the podium lobby far below) acts as a wall. ti = TowerInterior.
 */
export function standAt(ti, k, u, v, fromH) {
  const d = ti.data;
  const sp = stairAt(d, u, v, fromH);
  let h, kk = k;
  if (sp) {
    if (inTread(sp) && Math.abs(sp.c - sp.si.cm) < DIV / 2) return NaN;
    h = stairHeight(sp, fromH, STAIR_TOL);
    if (h !== h) return NaN;
    kk = ti.levelIndexAt(h);
  } else {
    h = floorAt(ti, k, u, v);
    if (h !== h || Math.abs(h - fromH) > STEP_MAX) return NaN;
  }
  // PR-4: a door leaf that is not fully open blocks the body
  // (only on the floor itself: an intermediate stair landing of a tall storey sits in the shaft above or below the leaf)
  if (ti.doorBlocks && Math.abs(h - d.levels[kk].y) < 0.3 && ti.doorBlocks(kk, u, v, RADIUS_IN)) return NaN;
  // PR-7: large furniture pieces (beds, sofas, tables, counters, wardrobes) on the furnished trial floors
  if (ti.furn && ti.furn.blocks(kk, u, v, RADIUS_IN)) return NaN;
  for (const [px, pz] of PROBES) {
    const pu = u + px * RADIUS_IN, pv = v + pz * RADIUS_IN;
    const pp = stairAt(d, pu, pv, h);
    if (pp) {
      if (inTread(pp) && Math.abs(pp.c - pp.si.cm) < DIV / 2) return NaN;
      if (sp && pp.si === sp.si && inTread(sp) && inTread(pp) && (sp.c < sp.si.cm) !== (pp.c < pp.si.cm)) return NaN;
      if (stairHeight(pp, h, PROBE_TOL) !== stairHeight(pp, h, PROBE_TOL)) return NaN;
    } else {
      const fh = floorAt(ti, kk, pu, pv);
      if (fh !== fh || Math.abs(fh - h) > PROBE_TOL) return NaN;
    }
  }
  return h;
}

/** Lower level index of the flight the walker is on, or -1 when on a floor (or a stop landing). */
export function stairLevel(ti, u, v, h) {
  if (!stairAt(ti.data, u, v, h)) return -1;
  const L = ti.data.levels;
  let k = -1;
  for (let i = 0; i < L.length; i++) {
    if (Math.abs(L[i].y - h) < 0.03) return -1;
    if (L[i].y <= h) k = i;
  }
  return k;
}

/** A standable spot near local (u, v) on level index k (spiral search, 0.25 m steps, up to 8 m): { u, v, h } or null. */
export function findStand(ti, k, u, v) {
  const y = ti.data.levels[k].y;
  for (let r = 0; r <= 8; r += 0.25) {
    const n = Math.max(1, Math.round(r * 8));
    for (let a = 0; a < n; a++) {
      const t = (a / n) * Math.PI * 2;
      const uu = u + r * Math.cos(t), vv = v + r * Math.sin(t);
      const h = standAt(ti, k, uu, vv, y);
      if (h === h) return { u: uu, v: vv, h };
    }
  }
  return null;
}
