import { CELL, OPEN, PASSAGE, APRON, entryLegs, cmRect } from './raster.js';

// Walker collision against a tower's plan raster. Pure math, no three.js.
// A level is walkable where its plan grid is OPEN, PASSAGE or APRON. WALL and SHAFT cells block (stairs come later).
// Height is the level's finished floor, except in the street passage where the entrance steps set it.

export const RADIUS_IN = 0.25;   // body radius indoors (m); doorways are 0.76 m or wider
const STEP_MAX = 0.5;            // largest height change accepted in one move (m)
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
  const hl = data.levels[0].y;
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

/**
 * Floor height if a body can stand at local (u, v) on level index k, coming from height fromH; NaN otherwise.
 * ti = TowerInterior (uses ti.data and ti.plans[kind].grid).
 */
export function standAt(ti, k, u, v, fromH) {
  const L = ti.data.levels[k];
  const p = L && L.plan ? ti.plans[L.plan] : null;
  if (!p) return NaN;
  const g = p.grid;
  const c = cellVal(g, u, v);
  if (!walkable(c)) return NaN;
  for (const [px, pz] of PROBES) if (!walkable(cellVal(g, u + px * RADIUS_IN, v + pz * RADIUS_IN))) return NaN;
  const h = c === PASSAGE || c === APRON ? passageH(passageInfo(ti.data), u, v) : L.y;
  if (Math.abs(h - fromH) > STEP_MAX) return NaN;
  return h;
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
