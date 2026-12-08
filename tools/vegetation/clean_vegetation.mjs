// Keeps the compound planting out of the tower interiors and the parking decks.
// Run from the repo root:  node tools/vegetation/clean_vegetation.mjs
// Rewrites public/models/seven/vegetation_instances.json in place (format and rules in tools/vegetation/FORMAT.md).
// Idempotent: running it again on its own output changes nothing.
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'public/models/seven/vegetation_instances.json';
const TOWER_Y = 31;          // above this an instance can be on a tower floor (floor 6 is at 31.408)
const ROOF_Y = 124.2;        // tower roof terraces (slab top 124.676) stay planted
const EDGE = 0.6;            // planter strip along the slab edge (m); deeper inside the slab is the interior
const NEAR = 1.5;            // "near a building": within this of a tower slab outline (m)
const IN_H = 1.1, IN_R = 0.55;        // planter shrubs on tower floors
const NEAR_H = 1.2;                   // shrubs next to a tower facade
const ROOF_H = 1.6, ROOF_R = 1.0;     // roof terrace planters
const DECK_H = 1.2, DECK_R = 0.8;     // planters on a covered (indoor) podium layer: parking decks and the hall

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root));

function towers() {
  const out = [];
  for (let i = 1; i <= 7; i++) {
    const d = JSON.parse(read(`public/models/seven/interior/T${i}.json`));
    const a = (d.frame.a * Math.PI) / 180;
    const pts = [];
    for (let k = 0; k < d.slab.length; k += 2) pts.push([d.slab[k] / 100, d.slab[k + 1] / 100]);
    out.push({ id: d.id, cx: d.frame.cx, cz: d.frame.cz, c: Math.cos(a), s: Math.sin(a), pts });
  }
  return out;
}

function inPoly(pts, x, z) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[j], [bx, bz] = pts[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
  }
  return inside;
}

function edgeDist(pts, x, z) {
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[j], [bx, bz] = pts[i];
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
    const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

/** podium.bin (tools/podium/FORMAT.md): is there a covered walkable layer within 0.5 m of (x, y, z)? */
function podium() {
  const b = read('public/models/seven/interior/podium.bin');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const x0 = dv.getFloat32(4, true), z0 = dv.getFloat32(8, true), cell = dv.getFloat32(12, true);
  const nx = dv.getInt32(16, true), nz = dv.getInt32(20, true), nl = dv.getInt32(24, true);
  const n = nx * nz;
  let o = 32 + n; o += o & 1;
  const hAt = (i) => dv.getInt16(o + i * 2, true) / 100;
  const flagsOff = o + nl * 2 + nl;
  const start = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + b[32 + i];
  return (x, y, z) => {
    const ix = Math.floor((x - x0) / cell), iz = Math.floor((z - z0) / cell);
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return false;
    const c = iz * nx + ix;
    for (let i = start[c]; i < start[c + 1]; i++) if (Math.abs(hAt(i) - y) < 0.5 && (b[flagsOff + i] & 1)) return true;
    return false;
  };
}

const T = towers();
const covered = podium();
const all = JSON.parse(read(FILE));
const stats = { in: all.length, droppedInTower: 0, planterInTower: 0, roof: 0, nearFacade: 0, deck: 0 };
const out = [];
const clamp = (v, h, r) => { v.h = Math.min(v.h, h); if (r !== undefined) v.r = Math.min(v.r, r); };
for (const v of all) {
  let tower = null, local = null;
  if (v.y > TOWER_Y) {
    for (const t of T) {
      const dx = v.x - t.cx, dz = v.z - t.cz, u = dx * t.c + dz * t.s, w = -dx * t.s + dz * t.c;
      if (inPoly(t.pts, u, w)) { tower = t; local = [u, w]; break; }
    }
  }
  if (tower) {
    if (v.y >= ROOF_Y) { if (v.kind === 'shrub') { clamp(v, ROOF_H, ROOF_R); stats.roof++; } out.push(v); continue; }
    // tower floors: only shrubs in the planter strip at the slab edge survive, at planter size
    if (v.kind !== 'shrub' || edgeDist(tower.pts, local[0], local[1]) > EDGE) { stats.droppedInTower++; continue; }
    clamp(v, IN_H, IN_R); stats.planterInTower++; out.push(v); continue;
  }
  if (v.kind === 'shrub') {
    if (v.y > TOWER_Y && T.some((t) => { const dx = v.x - t.cx, dz = v.z - t.cz; return edgeDist(t.pts, dx * t.c + dz * t.s, -dx * t.s + dz * t.c) < NEAR; })) { clamp(v, NEAR_H); stats.nearFacade++; }
    else if (v.y <= TOWER_Y && covered(v.x, v.y, v.z)) { clamp(v, DECK_H, DECK_R); stats.deck++; }
  }
  out.push(v);
}
stats.out = out.length;
writeFileSync(new URL(FILE, root), '[' + out.map((v) => JSON.stringify(v)).join(',\n') + ']\n');
console.log(JSON.stringify(stats));
