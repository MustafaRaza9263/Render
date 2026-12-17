// Plan rasteriser for tower interiors. Pure math, no three.js.
import { liftSpecs, shaftRect as liftShaftRect } from './liftspec.js';
// Grid cells are CELL metres in tower-local (u, v). Cell (i, j) spans u0 + i*CELL .. +CELL, v0 + j*CELL .. +CELL.
// Index = j * nu + i. Values: OPEN (walkable floor), WALL (blocked), SHAFT (stair shaft, handled by stairs.js), PASSAGE (entrance passage), APRON (street strip at its outer end).

export const CELL = 0.1;
export const OPEN = 0;
export const WALL = 1;
export const SHAFT = 2;
export const PASSAGE = 3;   // entrance passage floor (ground plan only); walkable, height set by collide.js passageH
export const APRON = 4;     // 0.5 m of street in front of the passage's outer end: walkable, not drawn; the street/interior hand-over zone
export const APRON_LEN = 0.5;
export const FACADE_ZONE = 1.0;   // GLB solids this close to the floor outline block the walker (rasterPlan)

const M = 0.01; // data is integer centimetres

export function makeGrid(u0, v0, u1, v1) {
  const gu0 = Math.floor(u0 * 10) / 10 - 0.5;
  const gv0 = Math.floor(v0 * 10) / 10 - 0.5;
  const nu = Math.ceil((u1 - gu0 + 0.5) / CELL);
  const nv = Math.ceil((v1 - gv0 + 0.5) / CELL);
  return { u0: gu0, v0: gv0, nu, nv, a: new Uint8Array(nu * nv).fill(WALL) };
}

/** Even-odd scanline fill at cell centres. pts = flat metres [u0, v0, u1, v1, ...]. */
export function fillPoly(g, pts, val) {
  const n = pts.length >> 1;
  let vmin = Infinity, vmax = -Infinity;
  for (let i = 0; i < n; i++) { const v = pts[2 * i + 1]; if (v < vmin) vmin = v; if (v > vmax) vmax = v; }
  const j0 = Math.max(0, Math.floor((vmin - g.v0) / CELL));
  const j1 = Math.min(g.nv - 1, Math.ceil((vmax - g.v0) / CELL));
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const y = g.v0 + (j + 0.5) * CELL;
    xs.length = 0;
    for (let i = 0; i < n; i++) {
      const au = pts[2 * i], av = pts[2 * i + 1];
      const k = (i + 1) % n;
      const bu = pts[2 * k], bv = pts[2 * k + 1];
      if ((av <= y) !== (bv <= y)) xs.push(au + (y - av) * (bu - au) / (bv - av));
    }
    xs.sort((p, q) => p - q);
    const row = j * g.nu;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - g.u0) / CELL - 0.5));
      const i1 = Math.min(g.nu - 1, Math.floor((xs[k + 1] - g.u0) / CELL - 0.5));
      if (i1 >= i0) g.a.fill(val, row + i0, row + i1 + 1);
    }
  }
}

export function rectPts(r) { return [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]]; }
export function fillRect(g, r, val) { fillPoly(g, rectPts(r), val); }

/** A strip of thickness t centred on segment a-b (metres). */
export function segPts(au, av, bu, bv, t) {
  const du = bu - au, dv = bv - av;
  const L = Math.hypot(du, dv) || 1;
  const nu = (-dv / L) * t / 2, nv = (du / L) * t / 2;
  return [au + nu, av + nv, bu + nu, bv + nv, bu - nu, bv - nv, au - nu, av - nv];
}

/** PR-E: plan kinds drawn inside the lobby rect (the ground lobby, the basements and the podium floors 1-5). */
export const LOBBY_KINDS = new Set(['gnd', 'bas', 'pod']);
/** PR-E: index of level G (the basements come first). */
export const gIndex = (data) => (data._gi !== undefined ? data._gi : (data._gi = Math.max(0, data.levels.findIndex((l) => l.n === 'G'))));
export const cmRect = (r) => [r[0] * M, r[1] * M, r[2] * M, r[3] * M];
/** PR-E: region rects (metres) of a lobby-kind plan: the lobby rect, then plan.xr (emergency stair region, basement corridor). */
export function lobbyRects(data, kind) {
  const p = data.plans[kind];
  return [cmRect(data.lobby)].concat(p && p.xr ? p.xr.map(cmRect) : []);
}
/** PR-E: the region rect whose edge a deck-exit strip [u0, v0, u1, v1 (cm), ax, sgn] straddles (metres), or the lobby rect. */
export function exitRect(rects, x) {
  const m = cmRect(x), ax = x[4] === 1 ? 1 : 0, sg = x[5];
  return rects.find((r) => { const at = sg > 0 ? r[2 + ax] : r[ax]; return m[ax] < at && m[2 + ax] > at; }) || rects[0];
}
export const cmPts = (f) => f.map((x) => x * M);

/** Stair shaft rectangle (metres): tread box extended by the floor landing (dA) and the mid landing (dB). */
export function shaftRect(st) {
  const r = cmRect(st.box);
  const lo = (st.enter < 0 ? st.dA : st.dB) * M;
  const hi = (st.enter < 0 ? st.dB : st.dA) * M;
  r[st.ax] -= lo;
  r[2 + st.ax] += hi;
  return r;
}

/** Entrance passage legs, lobby outward: [{ rect (cm), ax, dir }]. One leg for a straight passage, two for an arcade (Cove). */
export function entryLegs(data) {
  const e = data.entry;
  if (!e) return [];
  return e.legs || [{ rect: e.rect, ax: e.ax, dir: e.dir }];
}

/**
 * Ground entrance: the apron beyond the outer leg, then each passage leg.
 * The first leg overlaps the lobby by one cell so a rect edge between cell centres
 * never leaves a wall strip at the mouth. Shared by rasterPlan and rasterCadPlan.
 */
export function rasterLegs(g, data, plan) {
  const legs = entryLegs(data);
  if (!legs.length) return;
  fillRect(g, apronRect(legs[legs.length - 1]), APRON);
  legs.forEach((l, i) => {
    const m = cmRect(l.rect);
    if (i === 0) { if (l.dir > 0) m[l.ax] -= CELL; else m[2 + l.ax] += CELL; }
    fillRect(g, m, PASSAGE);
  });
}

/** The APRON strip (metres [u0, v0, u1, v1]) just beyond the outer end of the last leg. */
export function apronRect(leg) {
  const m = cmRect(leg.rect);
  if (leg.dir > 0) { m[leg.ax] = m[2 + leg.ax]; m[2 + leg.ax] += APRON_LEN; } else { m[2 + leg.ax] = m[leg.ax]; m[leg.ax] -= APRON_LEN; }
  return m;
}

/** Stairs whose shaft cuts through levels drawn with this plan. */
export function plansStairs(data, kind) {
  // PR-E: the stairs whose run [from, to] covers a level drawn with this plan
  const L = data.levels, idx = (n) => L.findIndex((l) => String(l.n) === String(n));
  return data.stairs.filter((s) => { const a = idx(s.from), b = idx(s.to); return L.some((l, i) => l.plan === kind && i >= a && i <= b); });
}

/** A grid of the same size as g with an empty Uint8Array (masks and scratch rasters). */
export function blankLike(g) {
  return { u0: g.u0, v0: g.v0, nu: g.nu, nv: g.nv, a: new Uint8Array(g.nu * g.nv) };
}

/** Grow mask cells (value 1) by `n` cells in the 8-neighbourhood. Returns a new mask grid. */
export function dilate(m, n = 1) {
  let cur = m;
  for (let s = 0; s < n; s++) {
    const out = blankLike(cur), { nu, nv, a } = cur;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        if (!a[j * nu + i]) continue;
        for (let dj = -1; dj <= 1; dj++) {
          const jj = j + dj;
          if (jj < 0 || jj >= nv) continue;
          for (let di = -1; di <= 1; di++) { const ii = i + di; if (ii >= 0 && ii < nu) out.a[jj * nu + ii] = 1; }
        }
      }
    }
    cur = out;
  }
  return cur;
}

/** Cut boxes (cm rects) under which the GLB is discarded on at least one level that uses plan `kind`. */
export function planCuts(data, kind) {
  const ys = data.levels.filter((l) => l.plan === kind).map((l) => l.y);
  if (!ys.length) return [];
  const lo = Math.min(...ys), hi = Math.max(...ys) + 3;
  return data.cuts.filter((c) => c.y1 > lo && c.y0 < hi).map((c) => c.rect);
}

/**
 * Where the exterior GLB stands as a vertical solid on plan `kind` (plans[kind].glb from tools/interior/glb_solids.mjs):
 * full-height `solid` cells, plus the low `rail` cells when withRail. Cells under the plan's GLB cut boxes are left out
 * (the GLB is not drawn there). Mask grid on g (1 = GLB). Plans without GLB data give an empty mask.
 */
export function glbMask(data, kind, g, withRail = true) {
  const m = blankLike(g);
  const glb = data.plans[kind] && data.plans[kind].glb;
  if (!glb) return m;
  for (const r of glb.solid) fillRect(m, cmRect(r), 1);
  if (withRail) for (const r of glb.rail) fillRect(m, cmRect(r), 1);
  for (const r of planCuts(data, kind)) fillRect(m, cmRect(r), 0);
  return m;
}

/** DWG door openings as strips `t` metres across the wall (mask grid on g). */
export function doorMask(plan, g, t = 0.6) {
  const m = blankLike(g);
  for (const d of plan.doors) fillPoly(m, segPts(d[0] * M, d[1] * M, d[2] * M, d[3] * M, t), 1);
  return m;
}

/**
 * Collision/floor grid for one plan kind ('typ' | 'conn' | 'gnd').
 * Open area: typ/conn = slab outline + data.open rects (the GLB slab outline has the GLB stair-well notches cut out)
 * + the plan's own optional open rects (PR-3: floor 20 sky bridge doorways);
 * gnd = data.lobby rect. Then walls, line strips (0.12 m), window strips (0.2 m), columns and lifts are WALL, on typ/conn
 * so are the GLB solids and rails within FACADE_ZONE of the floor outline (glbMask, DWG doorways kept open), and stair
 * shafts are SHAFT.
 */
export function rasterPlan(data, kind) {
  const plan = data.plans[kind];
  const slab = cmPts(data.slab);
  const lobby = cmRect(data.lobby);
  const regs = LOBBY_KINDS.has(kind) ? lobbyRects(data, kind) : [lobby];
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  const grow = (u, v) => { if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; };
  const legs = kind === 'gnd' ? entryLegs(data) : [];
  const opens = plan.open ? data.open.concat(plan.open) : data.open;
  const lk = LOBBY_KINDS.has(kind);
  if (lk) {
    for (const r of regs) { grow(r[0], r[1]); grow(r[2], r[3]); }
    if (plan.exits) for (const r of Object.values(plan.exits).flat()) { const m = cmRect(r); grow(m[0], m[1]); grow(m[2], m[3]); }
    for (const l of legs) { const m = cmRect(l.rect); grow(m[0], m[1]); grow(m[2], m[3]); }
    if (legs.length) { const m = apronRect(legs[legs.length - 1]); grow(m[0], m[1]); grow(m[2], m[3]); }
  } else {
    for (let i = 0; i < slab.length; i += 2) grow(slab[i], slab[i + 1]);
    for (const r of opens) { const m = cmRect(r); grow(m[0], m[1]); grow(m[2], m[3]); }
  }
  const g = makeGrid(u0, v0, u1, v1);
  if (lk) for (const r of regs) fillRect(g, r, OPEN);
  else {
    fillPoly(g, slab, OPEN);
    for (const r of opens) fillRect(g, cmRect(r), OPEN);
  }
  const edge = blankLike(g);   // outside the floor outline
  for (let k = 0; k < g.a.length; k++) if (g.a[k] === WALL) edge.a[k] = 1;
  for (const w of plan.walls) fillPoly(g, cmPts(w), WALL);
  for (const l of plan.lines) fillPoly(g, segPts(l[0] * M, l[1] * M, l[2] * M, l[3] * M, 0.12), WALL);
  for (const w of plan.wins) fillPoly(g, segPts(w[0] * M, w[1] * M, w[2] * M, w[3] * M, 0.2), WALL);
  for (const c of plan.cols) fillRect(g, cmRect(c), WALL);
  for (const sp of liftSpecs(data)) fillRect(g, liftShaftRect(sp), WALL);   // PR-5: lift box + shaft walls (the car floor is lifts.js)
  if (!lk) {
    // The GLB facade, perimeter columns and balcony rails block too (within FACADE_ZONE of the floor edge), except across
    // the DWG doorways. Inside that zone the DWG walls decide: the GLB partitions there do not always match the plan doors.
    const glb = glbMask(data, kind, g), door = doorMask(plan, g), zone = dilate(edge, Math.round(FACADE_ZONE / CELL));
    for (let k = 0; k < g.a.length; k++) if (glb.a[k] && zone.a[k] && !door.a[k]) g.a[k] = WALL;
  }
  // PR-E: the parking-deck exits of the podium floors: the strip outside the lobby rect is APRON (walkable on the levels
  // whose exit it is, not drawn; the deck / interior hand-over zone)
  if (plan.exits) {
    for (const r of Object.values(plan.exits).flat()) {
      const m = cmRect(r), ax = r[4] === 1 ? 1 : 0, sg = r[5], rg = exitRect(regs, r);   // the part outside its region rect only
      if (sg > 0) m[ax] = Math.max(m[ax], rg[2 + ax]); else m[2 + ax] = Math.min(m[2 + ax], rg[ax]);
      if (m[2] > m[0] && m[3] > m[1]) fillRect(g, m, APRON);
    }
  }
  if (kind === 'gnd') rasterLegs(g, data, plan);
  for (const st of plansStairs(data, kind)) fillRect(g, shaftRect(st), SHAFT);
  return g;
}

/** Merge cells equal to `val` into rectangles (metres [u0, v0, u1, v1]). Row runs, then grown downwards. */
export function greedyRects(g, val = OPEN) {
  const { nu, nv, a } = g;
  const used = new Uint8Array(nu * nv);
  const out = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const k = j * nu + i;
      if (a[k] !== val || used[k]) continue;
      let w = 1;
      while (i + w < nu && a[k + w] === val && !used[k + w]) w++;
      let h = 1;
      outer: while (j + h < nv) {
        const row = (j + h) * nu + i;
        for (let x = 0; x < w; x++) if (a[row + x] !== val || used[row + x]) break outer;
        h++;
      }
      for (let y = 0; y < h; y++) used.fill(1, (j + y) * nu + i, (j + y) * nu + i + w);
      out.push([g.u0 + i * CELL, g.v0 + j * CELL, g.u0 + (i + w) * CELL, g.v0 + (j + h) * CELL]);
    }
  }
  return out;
}
