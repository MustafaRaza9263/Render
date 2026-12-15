import { WALK_GRID } from '../data/walk_grid.js';
import { podiumLayer, podiumHasGround, podiumCell, COVERED, GRASS } from './podium.js';

// Collision and ground height for Walk mode outside the towers. Pure math, no three.js objects.
// Two sources: the street grid (walk_grid.js, one height per 0.5 m cell) and, once loaded, the podium layers
// (podium.js: several stacked walkable surfaces per 0.25 m cell with their head room). The podium decides
// wherever it has a ground-level layer and everywhere above 2.5 m; the street grid decides elsewhere.
export const STEP_UP = 0.45;   // highest kerb/step the walker climbs (m)
export const STEP_DOWN = 1.0;  // highest drop the walker steps off (m)
export const RADIUS = 0.35;    // body radius (m); walk.js nearFor() keeps the near plane inside it
export const RADIUS_CROUCH = 0.25;
export const HEAD = 1.85;      // head room needed standing (m)
export const HEAD_CROUCH = 1.15;
const POD_PROBE_TOL = 0.45;    // a probe may sit this much above/below the centre on the podium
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
  let pod = null;
  let crouch = false;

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
  /** True when the podium layers decide at (x, z) for a walker at height h: above 2.5 m, where the podium has a
   *  ground-level layer, or where it has a layer within a step of h (the car ramps climb through 2.5 m over cells
   *  whose lowest layer is already above it; without this the street grid decided there and the ramps stalled at 2.43 m). */
  const podDecides = (x, z, h) => !!pod && (h > 2.5 || podiumHasGround(pod, x, z) || podiumLayer(pod, x, z, h, STEP_UP, STEP_DOWN, 0) >= 0);
  /** Ground height in metres at (x, z) near height h (default: street level), or NaN when not walkable. */
  function heightAt(x, z, h = 0.6) {
    if (podDecides(x, z, h)) {
      const i = podiumLayer(pod, x, z, h, 50, 50, HEAD_CROUCH);
      return i < 0 ? NaN : pod.h[i];
    }
    const c = cellAt(x, z);
    if (!open(c)) return NaN;
    return g.hBase + height[c] * g.hStep;
  }
  /** Podium standAt: centre layer within the step limits, every probe on a layer within POD_PROBE_TOL. */
  function podStand(x, z, fromH) {
    const head = crouch ? HEAD_CROUCH : HEAD;
    const i = podiumLayer(pod, x, z, fromH, STEP_UP, STEP_DOWN, head);
    if (i < 0) return NaN;
    const h = pod.h[i];
    const r = crouch ? RADIUS_CROUCH : RADIUS;
    for (const [px, pz] of PROBES) {
      const qx = x + px * r, qz = z + pz * r;
      if (podDecides(qx, qz, h)) {
        if (podiumLayer(pod, qx, qz, h, POD_PROBE_TOL, POD_PROBE_TOL, head) < 0) return NaN;
      } else {
        const c = cellAt(qx, qz);
        if (!open(c) || g.hBase + height[c] * g.hStep - h > STEP_UP) return NaN;
      }
    }
    return h;
  }
  /** Ground height if a body can stand at (x, z) coming from (fx, fz) at ground fromH; NaN otherwise. */
  let blocker = null;   // PR-4: (x, z, h, r) -> true where a door leaf stands (podium-doors.js)
  function standAt(x, z, fromH, fx, fz) {
    if (blocker && blocker(x, z, fromH, crouch ? RADIUS_CROUCH : RADIUS)) return NaN;
    if (podDecides(x, z, fromH)) return podStand(x, z, fromH);
    const c = cellAt(x, z);
    if (!open(c)) return NaN;
    const h = g.hBase + height[c] * g.hStep;
    if (h - fromH > STEP_UP || fromH - h > STEP_DOWN) return NaN;
    if (city) {
      const f = cellAt(fx, fz);
      if (f >= 0 && ((flags[f] ^ flags[c]) & INSIDE) && !((flags[f] | flags[c]) & GATE)) return NaN;
    }
    const r = crouch ? RADIUS_CROUCH : RADIUS;
    for (const [px, pz] of PROBES) {
      const qx = x + px * r, qz = z + pz * r;
      if (podDecides(qx, qz, h)) {
        if (podiumLayer(pod, qx, qz, h, POD_PROBE_TOL, POD_PROBE_TOL, crouch ? HEAD_CROUCH : HEAD) < 0) return NaN;
        continue;
      }
      const p = cellAt(qx, qz);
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
    const steps = Math.max(1, Math.ceil(len / 0.1));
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
  /** Head room above the podium layer at (x, z, h) in metres (2.5 = open), Infinity off the podium. */
  function headroom(x, z, h) {
    if (!podDecides(x, z, h)) return Infinity;
    const i = podiumLayer(pod, x, z, h, 0.1, 0.1, 0);
    return i < 0 ? Infinity : pod.clear[i] / 100;
  }
  /** 'grass' | 'concrete' footstep surface, and whether a deck or roof is overhead. */
  function surface(x, z, h) {
    if (!podDecides(x, z, h)) return { kind: 'street', covered: false };
    const i = podiumLayer(pod, x, z, h, 0.2, 0.2, 0);
    if (i < 0) return { kind: 'concrete', covered: false };
    // phase 2: `deck` = a real covered podium volume (ground hall, parking decks P1-P5): another walkable podium layer,
    // i.e. a deck slab, 2.2-12 m overhead in the same cell. `covered` alone (anything within 12 m) also caught canopies.
    const c = podiumCell(pod, x, z);
    let deck = false;
    if ((pod.flags[i] & COVERED) !== 0) for (let j = pod.start[c]; j < pod.start[c + 1]; j++) { const d = pod.h[j] - pod.h[i]; if (d > 2.2 && d < 12) { deck = true; break; } }
    return { kind: pod.flags[i] & GRASS ? 'grass' : 'concrete', covered: (pod.flags[i] & COVERED) !== 0, deck };
  }
  function setCity(on) { city = !!on; }
  function setPodium(p) { pod = p; }
  function setCrouch(on) { crouch = !!on; }
  return {
    setBlocker(fn) { blocker = fn; },
    heightAt, standAt, move, headroom, surface, setCity, setPodium, setCrouch,
    get podium() { return pod; }, podiumCell: (x, z) => (pod ? podiumCell(pod, x, z) : -1),
    grid: g, height, flags, BLOCKED, INSIDE,
  };
}
