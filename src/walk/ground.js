import { WALK_GRID } from '../data/walk_grid.js';

// Collision and ground height for Walk mode. Pure math, no three.js objects.
export const STEP_UP = 0.45;   // highest kerb/step the walker climbs (m)
export const STEP_DOWN = 1.0;  // highest drop the walker steps off (m)
export const RADIUS = 0.35;    // body radius (m); keeps the 0.2 m near plane out of walls
const BLOCKED = 255;
const INSIDE = 1;
const GATE = 2;
const PROBES = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071]];

function unrle(bin, start, len, out) {
  let o = 0;
  for (let i = start; i < start + len; i += 2) {
    const count = bin.charCodeAt(i);
    out.fill(bin.charCodeAt(i + 1), o, o + count);
    o += count;
  }
}

export function createGround(cityOn) {
  const g = WALK_GRID;
  const bin = atob(g.data);
  const n = g.nx * g.nz;
  const height = new Uint8Array(n);
  const flags = new Uint8Array(n);
  unrle(bin, 0, g.heightBytes, height);
  unrle(bin, g.heightBytes, g.flagBytes, flags);
  const inv = 1 / g.cell;
  let city = !!cityOn;

  function cellAt(x, z) {
    const ix = Math.floor((x - g.x0) * inv);
    const iz = Math.floor((z - g.z0) * inv);
    if (ix < 0 || iz < 0 || ix >= g.nx || iz >= g.nz) return -1;
    return iz * g.nx + ix;
  }
  function open(c) {
    if (c < 0 || height[c] === BLOCKED) return false;
    return city || (flags[c] & INSIDE) !== 0;
  }
  /** Ground height in metres at (x, z), or NaN when the cell is not walkable. */
  function heightAt(x, z) {
    const c = cellAt(x, z);
    if (!open(c)) return NaN;
    return g.hBase + height[c] * g.hStep;
  }
  /** Ground height if a body of RADIUS can stand at (x, z) coming from (fx, fz) at ground fromH; NaN otherwise. */
  function standAt(x, z, fromH, fx, fz) {
    const c = cellAt(x, z);
    if (!open(c)) return NaN;
    const h = g.hBase + height[c] * g.hStep;
    if (h - fromH > STEP_UP || fromH - h > STEP_DOWN) return NaN;
    if (city) {
      const f = cellAt(fx, fz);
      if (f >= 0 && ((flags[f] ^ flags[c]) & INSIDE) && !((flags[f] | flags[c]) & GATE)) return NaN;
    }
    for (const [px, pz] of PROBES) {
      const p = cellAt(x + px * RADIUS, z + pz * RADIUS);
      if (!open(p)) return NaN;
      const ph = g.hBase + height[p] * g.hStep;
      if (ph - h > STEP_UP) return NaN;
    }
    return h;
  }
  /**
   * Move from pos {x, z, h} by (dx, dz) with wall sliding. Mutates pos.
   * Returns true when any part of the move was blocked.
   */
  function move(pos, dx, dz) {
    const len = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(len / 0.2));
    const sx = dx / steps, sz = dz / steps;
    let blocked = false;
    for (let i = 0; i < steps; i++) {
      let h = standAt(pos.x + sx, pos.z + sz, pos.h, pos.x, pos.z);
      if (h === h) { pos.x += sx; pos.z += sz; pos.h = h; continue; }
      blocked = true;
      h = standAt(pos.x + sx, pos.z, pos.h, pos.x, pos.z);
      if (h === h) { pos.x += sx; pos.h = h; continue; }
      h = standAt(pos.x, pos.z + sz, pos.h, pos.x, pos.z);
      if (h === h) { pos.z += sz; pos.h = h; continue; }
      break;
    }
    return blocked;
  }
  function setCity(on) { city = !!on; }
  return { heightAt, standAt, move, setCity, grid: g, height, flags, BLOCKED, INSIDE };
}
