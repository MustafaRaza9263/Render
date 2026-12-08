// Lift shafts and cars (PR-5). Pure math, no three.js.
// Data: Tn.json `lifts` = { cars: [{ rect, face, kind }], stops: [level n, ...] } (FORMAT.md). Older data without it falls
// back to the typical plan's lift boxes and every level with a plan.
// Lift-local frame of a car: d = depth into the shaft from the door face plane (0 at the face, D at the back), w = across the
// face, from the face centre, along t = n turned +90 deg (n = outward door normal, towards the lobby). Plan (u, v) = o + t w - n d.

const M = 0.01;
export const FRONT_T = 0.12;     // shaft front wall: d -FRONT_OUT .. FRONT_T, door opening through it
// The DWG draws the lobby wall of every bank 0.1-0.4 m in front of the lift boxes, with a ~1.0 m opening per car (checked on
// all 28 cars); the front wall fills that, its lobby face 2 cm proud of the DWG wall face.
export const FRONT_OUT = 0.42;
export const SIDE_T = 0.15;      // side / back shaft walls outside the box where no neighbour shares the wall
export const NEIGHBOUR_GAP = 0.8; // boxes side by side closer than this share one dividing wall (half the gap each)
export const LAND_D0 = 0.02, LAND_D1 = 0.05;   // landing door leaves (inside the front wall)
export const CAR_D0 = 0.14;      // car box front (outside face of the car front wall)
export const CAR_IN = 0.2;       // car floor starts here (inner face of the car front wall)
export const CAR_BACK = 0.07;    // car inner back face this far in front of the shaft back (D - CAR_BACK)
export const CAR_SIDE = 0.08;    // car inner side faces this far inside the box sides
export const CAR_DOOR_D0 = 0.155, CAR_DOOR_D1 = 0.185;
export const DOOR_H = 2.1;       // clear opening height
export const CAR_H = 2.3;        // car clear height (floor finish to ceiling)
export const SILL_D0 = -FRONT_OUT - 0.04;    // stainless sill plate from just outside the lobby face to the car floor
const FACES = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** Car specs of a tower (cached on data): [{ i, kind, name, r, n, t, o, W, D, ow, sideL, sideR, back, stops: [level index] }]. */
export function liftSpecs(data) {
  if (data._lifts) return data._lifts;
  const L = data.levels;
  const src = data.lifts && data.lifts.cars ? data.lifts.cars.map((c) => ({ rect: c.rect, face: c.face, kind: c.kind || 'pass' }))
    : ((data.plans.typ && data.plans.typ.lifts) || []).map((c) => ({ rect: c.slice(0, 4), face: c[4] | 0, kind: 'pass' }));
  const stopN = data.lifts && data.lifts.stops ? data.lifts.stops.map(String) : null;
  const stops = [];
  L.forEach((l, i) => { if (l.plan && (!stopN || stopN.includes(String(l.n)))) stops.push(i); });
  let np = 0;
  const specs = src.map((c, i) => {
    const r = [c.rect[0] * M, c.rect[1] * M, c.rect[2] * M, c.rect[3] * M];
    const f = c.face | 0;
    const n = FACES[f];
    const t = [-n[1], n[0]];
    const fu = f === 0 ? r[0] : f === 1 ? r[2] : (r[0] + r[2]) / 2;
    const fv = f === 2 ? r[1] : f === 3 ? r[3] : (r[1] + r[3]) / 2;
    const W = f < 2 ? r[3] - r[1] : r[2] - r[0];
    const D = f < 2 ? r[2] - r[0] : r[3] - r[1];
    const kind = c.kind === 'cargo' ? 'cargo' : 'pass';
    if (kind === 'pass') np++;
    return {
      i, kind, name: kind === 'cargo' ? 'Service lift' : `Lift ${np}`, r, f, n, t, o: [fu, fv], W, D,
      ow: Math.min(kind === 'cargo' ? 1.1 : 1.0, W - 0.4), sideL: SIDE_T, sideR: SIDE_T, back: SIDE_T, stops,
    };
  });
  // shared dividing walls between boxes side by side with the same face
  for (const a of specs) {
    for (const b of specs) {
      if (a === b || a.f !== b.f) continue;
      const da = liftLocal(a, b.o[0], b.o[1]);
      if (Math.abs(da.d) > 0.3) continue;   // not on the same face line
      const gap = Math.abs(da.w) - (a.W + b.W) / 2;
      if (gap < 0 || gap > NEIGHBOUR_GAP) continue;
      if (da.w > 0) a.sideR = gap / 2; else a.sideL = gap / 2;   // meet the neighbour's wall half way
    }
  }
  return (data._lifts = specs);
}

/** Plan (u, v) -> lift-local { d, w }. */
export function liftLocal(s, u, v) {
  const du = u - s.o[0], dv = v - s.o[1];
  return { d: -(du * s.n[0] + dv * s.n[1]), w: du * s.t[0] + dv * s.t[1] };
}

/** Lift-local (w, d) -> plan [u, v]. */
export function liftPlan(s, w, d) {
  return [s.o[0] + s.t[0] * w - s.n[0] * d, s.o[1] + s.t[1] * w - s.n[1] * d];
}

/** Plan rect [u0, v0, u1, v1] of a lift-local box w0..w1 x d0..d1. */
export function liftRect(s, w0, w1, d0, d1) {
  const a = liftPlan(s, w0, d0), b = liftPlan(s, w1, d1);
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

/** Everything the shaft occupies on a plan (box, front wall, side and back walls): blocked in the raster. */
export function shaftRect(s) {
  return liftRect(s, -s.W / 2 - s.sideL, s.W / 2 + s.sideR, -FRONT_OUT, s.D + s.back);
}

/** Car floor (lift-local): d CAR_IN .. D - CAR_BACK, |w| <= W/2 - CAR_SIDE. */
export function inCar(s, d, w, pad = 0) {
  return d >= CAR_IN + pad && d <= s.D - CAR_BACK - pad && Math.abs(w) <= s.W / 2 - CAR_SIDE - pad;
}

/** Door threshold (lift-local): from the landing through the front wall to the car floor, the clear opening wide. */
export function inThreshold(s, d, w) {
  return d >= -FRONT_OUT - 0.02 && d < CAR_IN + 0.001 && Math.abs(w) <= s.ow / 2;
}

/** Call panel centre (lift-local w, d, y): on the landing face of the front wall, right of the door seen from the lobby. */
export function callPanel(s) {
  const w = -Math.min(s.ow / 2 + 0.17, s.W / 2 + s.sideL - 0.07);
  return { w, d: -FRONT_OUT - 0.012, y: 1.15 };
}
