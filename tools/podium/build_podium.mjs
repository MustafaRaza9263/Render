// Walkable layers for the podium (all decks, ramps, court steps and the roof garden) from podium.glb.
// Run from the repo root:  node tools/podium/build_podium.mjs
// Writes public/models/seven/interior/podium.bin and its text twin tools/podium/podium.bin.gz.b64 (the committed copy;
// the build decodes it, see decode_podium.mjs). Format in tools/podium/FORMAT.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as THREE from 'three';
import { COMPOUND_POLY, SPAWN, TOWER_HULLS } from '../../src/data/walk_data.js';
import { PODIUM_DOORS } from '../../src/data/podium_doors.js';

const CELL = 0.25;          // plan cell (m)
const BIN = 0.1;            // occupancy height bin (m)
const Y0 = -3.2, Y1 = 34.0; // occupancy range (m)
const NB = Math.ceil((Y1 - Y0) / BIN);
const SAMPLE = 0.1;         // triangle sample spacing (m)
const WALK_NY = 0.8;        // up-facing normal y for a walkable surface (slopes up to ~37 deg)
const KNEE = 0.35;          // geometry lower than this above a surface is a step, not an obstacle
const CLEAR_MIN = 1.15;     // crouch clearance; layers with less head room are dropped
const CLEAR_CAP = 2.5;      // clearance is stored up to this (m)
const MERGE = 0.25;         // surfaces closer than this in one cell merge (top one kept)
const STEP = 0.45;          // flood-fill step between neighbouring layers
const COVER = 12;           // covered when anything is within this height above the head
const PAD = 0.3;            // tower cut boxes are kept clear by this margin
const LIGHT_GRID = 6;       // fake ceiling light spacing (m)
const GRASS = new Set(['planter_green', 'podium_court_green', 'grass']);
// Openings (src/data/podium_doors.js, shared with the runtime cut boxes): the GLB draws door leaves and walls there,
// so this tool clears them from the occupancy, and where a door has a `floor` it lays a walkable threshold at that
// height across the wall (the hall slab does not always run under a wall).
export const DOORS = PODIUM_DOORS;
/** Cells of the plan grid inside door d: [cell index, ...] for cell centres inside the oriented box. */
function doorCells(d, x0, z0, nx, nz) {
  const c = Math.cos(d.a || 0), s = Math.sin(d.a || 0), r = Math.hypot(d.w, d.d) / 2 + CELL;
  const out = [];
  for (let iz = Math.floor((d.z - r - z0) / CELL); iz <= Math.floor((d.z + r - z0) / CELL); iz++)
    for (let ix = Math.floor((d.x - r - x0) / CELL); ix <= Math.floor((d.x + r - x0) / CELL); ix++) {
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
      const dx = x0 + (ix + 0.5) * CELL - d.x, dz = z0 + (iz + 0.5) * CELL - d.z;
      const u = dx * c - dz * s, v = dx * s + dz * c;   // local x = (cos a, -sin a), local z = (sin a, cos a)
      if (Math.abs(u) <= d.w / 2 && Math.abs(v) <= d.d / 2 + CELL / 2) out.push(iz * nx + ix);
    }
  return out;
}
const TOWER_Y = 26;         // above this the tower plan hulls are solid (the tower GLBs are not in podium.glb)

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root));

async function loadTris() {
  await MeshoptDecoder.ready;
  const buf = read('public/models/seven/podium.glb');
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
  gltf.scene.updateMatrixWorld(true);
  const pos = [], mat = [];
  const v = new THREE.Vector3();
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count;
    const name = (Array.isArray(o.material) ? o.material[0] : o.material).name || '';
    const grass = GRASS.has(name) ? 1 : 0;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
      pos.push(v.x, v.y, v.z);
      if (i % 3 === 0) mat.push(grass);
    }
  });
  return { pos: new Float32Array(pos), grass: Uint8Array.from(mat) };
}

function towerBlocks() {
  // the ground lobby and both stair shafts of every tower belong to the tower interior (src/interior); the
  // street passages are kept out of the podium at runtime (manager.js), so they can be rebuilt from this file
  const out = [];
  for (let i = 1; i <= 7; i++) {
    const d = JSON.parse(read(`public/models/seven/interior/T${i}.json`));
    const f = d.frame, a = (f.a * Math.PI) / 180;
    const frame = { cx: f.cx, cz: f.cz, c: Math.cos(a), s: Math.sin(a) };
    for (const cut of d.cuts) {
      if (cut.id.startsWith('entry')) continue;
      const r = cut.rect.map((x) => x / 100);
      out.push({ frame, box: [r[0] - PAD, r[1] - PAD, r[2] + PAD, r[3] + PAD], y0: cut.y0 - 0.6, y1: cut.y1 });
    }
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
const HULLS = Object.values(TOWER_HULLS).map((t) => t.pts);

const toLocal = (f, x, z) => { const dx = x - f.cx, dz = z - f.cz; return [dx * f.c + dz * f.s, -dx * f.s + dz * f.c]; };

async function main() {
  const { pos, grass } = await loadTris();
  const nt = pos.length / 9;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i + 1] > Y1) continue;
    x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]);
  }
  x0 = Math.floor(x0) - 1; z0 = Math.floor(z0) - 1;
  const nx = Math.ceil((x1 + 1 - x0) / CELL), nz = Math.ceil((z1 + 1 - z0) / CELL), N = nx * nz;
  console.log(`tris ${nt}, grid ${nx} x ${nz} (${x0}, ${z0})`);

  // 1. occupancy: every triangle sampled every SAMPLE m, binned by cell and height
  const occ = new Uint8Array(N * NB);
  const surf = []; // [cell, h, grass]
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let t = 0; t < nt; t++) {
    const o = t * 9;
    A.fromArray(pos, o); B.fromArray(pos, o + 3); C.fromArray(pos, o + 6);
    e1.subVectors(B, A); e2.subVectors(C, A); nrm.crossVectors(e1, e2);
    const area2 = nrm.length();
    if (area2 < 1e-8) continue;
    nrm.divideScalar(area2);
    const m = Math.max(e1.length(), e2.length(), B.distanceTo(C));
    const k = Math.max(1, Math.ceil(m / SAMPLE));
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
      const u = i / k, w = j / k;
      const x = A.x + e1.x * u + e2.x * w, y = A.y + e1.y * u + e2.y * w, z = A.z + e1.z * u + e2.z * w;
      const ix = Math.floor((x - x0) / CELL), iz = Math.floor((z - z0) / CELL), b = Math.floor((y - Y0) / BIN);
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz || b < 0 || b >= NB) continue;
      occ[(iz * nx + ix) * NB + b] = 1;
    }
    // 2. walkable surface candidates: cell centres inside an up-facing triangle
    if (nrm.y < WALK_NY) continue;
    const bx0 = Math.max(0, Math.floor((Math.min(A.x, B.x, C.x) - x0) / CELL - 0.5)), bx1 = Math.min(nx - 1, Math.ceil((Math.max(A.x, B.x, C.x) - x0) / CELL - 0.5));
    const bz0 = Math.max(0, Math.floor((Math.min(A.z, B.z, C.z) - z0) / CELL - 0.5)), bz1 = Math.min(nz - 1, Math.ceil((Math.max(A.z, B.z, C.z) - z0) / CELL - 0.5));
    const det = e1.x * e2.z - e2.x * e1.z;
    if (Math.abs(det) < 1e-9) continue;
    for (let iz = bz0; iz <= bz1; iz++) for (let ix = bx0; ix <= bx1; ix++) {
      const px = x0 + (ix + 0.5) * CELL - A.x, pz = z0 + (iz + 0.5) * CELL - A.z;
      const u = (px * e2.z - e2.x * pz) / det, w = (e1.x * pz - px * e1.z) / det;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      surf.push(iz * nx + ix, A.y + e1.y * u + e2.y * w, grass[t]);
    }
  }
  console.log(`surface samples ${surf.length / 3}`);
  for (const d of DOORS) {
    for (const cell of doorCells(d, x0, z0, nx, nz)) {
      for (let b = Math.floor((d.y0 - Y0) / BIN); b <= Math.floor((d.y1 - Y0) / BIN); b++) occ[cell * NB + b] = 0;
      if (d.floor !== undefined) surf.push(cell, d.floor, 0);
    }
  }

  // 3. layers per cell: merged surfaces with their head room
  const blocks = towerBlocks();
  const byCell = new Map();
  for (let i = 0; i < surf.length; i += 3) {
    const c = surf[i];
    let l = byCell.get(c);
    if (!l) byCell.set(c, (l = []));
    l.push([surf[i + 1], surf[i + 2]]);
  }
  const layers = new Map(); // cell -> [{h, c, cov, g}]
  for (const [cell, l] of byCell) {
    l.sort((a, b) => b[0] - a[0]);
    const kept = [];
    for (const s of l) if (!kept.length || kept[kept.length - 1][0] - s[0] > MERGE) kept.push(s);
    const ix = cell % nx, iz = (cell - ix) / nx;
    const x = x0 + (ix + 0.5) * CELL, z = z0 + (iz + 0.5) * CELL;
    const out = [];
    if (!inPoly(COMPOUND_POLY, x, z)) continue;
    const underTower = HULLS.some((p) => inPoly(p, x, z));
    for (const [h, g] of kept) {
      if (h > TOWER_Y && underTower) continue;
      if (blocks.some((bk) => { if (h < bk.y0 || h > bk.y1) return false; const [u, v] = toLocal(bk.frame, x, z); return u > bk.box[0] && u < bk.box[2] && v > bk.box[1] && v < bk.box[3]; })) continue;
      const b0 = Math.max(0, Math.floor((h + KNEE - Y0) / BIN));
      let clear = CLEAR_CAP, cov = 0;
      for (let b = b0; b < NB; b++) {
        if (!occ[cell * NB + b]) continue;
        const y = Y0 + b * BIN;
        if (y - h > COVER + 1.7) break;
        if (clear === CLEAR_CAP && y - h < CLEAR_CAP) clear = y - h;
        if (y - h >= 1.9) { cov = 1; break; }
      }
      if (clear < CLEAR_MIN) continue;
      out.push({ h, c: clear, cov, g });
    }
    if (out.length) layers.set(cell, out);
  }

  // 4. keep what can be walked to from the walk SPAWN on the street, stepping at most STEP between neighbours
  const seen = new Map();
  const queue = [];
  const mark = (cell, li) => { let s = seen.get(cell); if (!s) seen.set(cell, (s = new Set())); if (s.has(li)) return; s.add(li); queue.push(cell, li); };
  {
    const ix = Math.floor((SPAWN.x - x0) / CELL), iz = Math.floor((SPAWN.z - z0) / CELL);
    const l = layers.get(iz * nx + ix);
    if (!l) throw new Error('SPAWN is not on a podium layer');
    l.forEach((s, li) => { if (Math.abs(s.h - SPAWN.ground) < 0.5) mark(iz * nx + ix, li); });
  }
  while (queue.length) {
    const li = queue.pop(), cell = queue.pop();
    const h = layers.get(cell)[li].h;
    const ix = cell % nx, iz = (cell - ix) / nx;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const jx = ix + dx, jz = iz + dz;
      if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
      const nc = jz * nx + jx, nl = layers.get(nc);
      if (!nl) continue;
      nl.forEach((s, k) => { if (Math.abs(s.h - h) <= STEP) mark(nc, k); });
    }
  }
  const count = new Uint8Array(N);
  const H = [], Cl = [], F = [];
  for (let cell = 0; cell < N; cell++) {
    const l = layers.get(cell), s = seen.get(cell);
    if (!l || !s) continue;
    const keep = l.filter((_, i) => s.has(i)).sort((a, b) => a.h - b.h);
    count[cell] = keep.length;
    for (const q of keep) { H.push(Math.round(q.h * 100)); Cl.push(Math.min(250, Math.round(q.c * 100) / 1 | 0) & 255); F.push(q.cov | (q.g << 1)); }
  }

  // 5. fake ceiling lights: one per LIGHT_GRID cell block where a covered layer has a flat 2.4..9 m ceiling
  const lights = [];
  const step = Math.round(LIGHT_GRID / CELL);
  for (let iz = step / 2; iz < nz; iz += step) for (let ix = step / 2; ix < nx; ix += step) {
    const cell = iz * nx + ix;
    const l = layers.get(cell), s = seen.get(cell);
    if (!l || !s) continue;
    for (const [i, q] of l.entries()) {
      if (!s.has(i)) continue;
      // ceiling: first occupied bin above 2.4 m
      let ceil = NaN;
      for (let b = Math.floor((q.h + 2.4 - Y0) / BIN); b < NB && Y0 + b * BIN < q.h + 9; b++) if (occ[cell * NB + b]) { ceil = Y0 + b * BIN; break; }
      if (ceil !== ceil) continue;
      lights.push(x0 + (ix + 0.5) * CELL, ceil - 0.02, z0 + (iz + 0.5) * CELL);
    }
  }

  // write
  const nl = H.length, nL = lights.length / 3;
  const head = 32, off1 = head + N, off2 = off1 + (off1 & 1), off3 = off2 + nl * 2, off4 = off3 + nl, off5 = off4 + nl, off6 = (off5 + 3) & ~3;
  const out = Buffer.alloc(off6 + nL * 12);
  out.writeUInt32LE(0x314c4450, 0); // 'PDL1'
  out.writeFloatLE(x0, 4); out.writeFloatLE(z0, 8); out.writeFloatLE(CELL, 12);
  out.writeInt32LE(nx, 16); out.writeInt32LE(nz, 20); out.writeInt32LE(nl, 24); out.writeInt32LE(nL, 28);
  Buffer.from(count.buffer).copy(out, head);
  for (let i = 0; i < nl; i++) { out.writeInt16LE(H[i], off2 + i * 2); out[off3 + i] = Cl[i]; out[off4 + i] = F[i]; }
  for (let i = 0; i < lights.length; i++) out.writeFloatLE(lights[i], off6 + i * 4);
  writeFileSync(new URL('public/models/seven/interior/podium.bin', root), out);
  writeFileSync(new URL('tools/podium/podium.bin.gz.b64', root), gzipSync(out, { level: 9 }).toString('base64').replace(/.{1,100}/g, '$&\n'));
  const hist = {};
  for (const h of H) { const k = Math.round(h / 100); hist[k] = (hist[k] || 0) + 1; }
  console.log(`layers ${nl}, lights ${nL}, bytes ${out.length}`, JSON.stringify(hist));
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) main();
