import * as THREE from 'three';
import { fetchArrayBuffer } from '../net.js';
import { PODIUM_DOORS } from '../data/podium_doors.js';

export { PODIUM_DOORS };

// Walkable layers of the podium (ground hall, parking decks, car ramps, court steps, roof garden), generated
// offline from podium.glb by tools/podium/build_podium.mjs. Pure lookups; ground.js does the collision.
// File: public/models/seven/interior/podium.bin (format in tools/podium/FORMAT.md).

export const PODIUM_REL = 'models/seven/interior/podium.bin';
const MAGIC = 0x314c4450; // 'PDL1'
export const COVERED = 1; // flag bit: something within 12 m above the head (indoor light)
export const GRASS = 2;   // flag bit: planted surface (footsteps)

export function parsePodium(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('podium.bin: bad magic');
  const x0 = dv.getFloat32(4, true), z0 = dv.getFloat32(8, true), cell = dv.getFloat32(12, true);
  const nx = dv.getInt32(16, true), nz = dv.getInt32(20, true), nl = dv.getInt32(24, true), nL = dv.getInt32(28, true);
  const n = nx * nz;
  const count = new Uint8Array(buf, 32, n);
  let o = 32 + n; o += o & 1;
  const hcm = new Int16Array(buf.slice(o, o + nl * 2)); o += nl * 2;
  const clear = new Uint8Array(buf, o, nl); o += nl;
  const flags = new Uint8Array(buf, o, nl); o += nl;
  o = (o + 3) & ~3;
  const lights = new Float32Array(buf.slice(o, o + nL * 12));
  const start = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + count[i];
  const h = new Float32Array(nl);
  for (let i = 0; i < nl; i++) h[i] = hcm[i] / 100;
  return { x0, z0, cell, nx, nz, count, start, h, clear, flags, lights };
}

export async function loadPodium() {
  const buf = await fetchArrayBuffer(PODIUM_REL, { priority: 1 });
  return parsePodium(buf);
}

/** Cell index of web (x, z), or -1 outside the grid. */
export function podiumCell(p, x, z) {
  const ix = Math.floor((x - p.x0) / p.cell), iz = Math.floor((z - p.z0) / p.cell);
  if (ix < 0 || iz < 0 || ix >= p.nx || iz >= p.nz) return -1;
  return iz * p.nx + ix;
}

/**
 * Index of the layer at web (x, z) closest to height h with h - down <= layer <= h + up and at least `head` metres
 * of head room, or -1.
 */
export function podiumLayer(p, x, z, h, up, down, head) {
  const c = podiumCell(p, x, z);
  if (c < 0) return -1;
  let best = -1, bd = Infinity;
  for (let i = p.start[c]; i < p.start[c + 1]; i++) {
    const d = p.h[i] - h;
    if (d > up || d < -down || p.clear[i] < head * 100) continue;
    if (Math.abs(d) < bd) { bd = Math.abs(d); best = i; }
  }
  return best;
}

/** True when the podium has a ground-level layer (below 2.5 m) in this cell: the podium, not the street grid, decides there. */
export function podiumHasGround(p, x, z) {
  const c = podiumCell(p, x, z);
  return c >= 0 && p.count[c] > 0 && p.h[p.start[c]] < 2.5;
}

/** Fake ceiling light panels under the decks: one instanced, unlit mesh. */
export function buildPodiumLights(p) {
  const n = p.lights.length / 3;
  const geo = new THREE.BoxGeometry(1.2, 0.04, 0.3);
  const mat = new THREE.MeshBasicMaterial({ color: '#fff6e6', fog: true });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    m.makeTranslation(p.lights[i * 3], p.lights[i * 3 + 1], p.lights[i * 3 + 2]);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.name = 'PodiumLights';
  mesh.frustumCulled = false;
  return mesh;
}

/** World -> unit-cube matrices for the door cut boxes (CUT uniform, see materials.js). */
export function doorCutMatrices() {
  const up = new THREE.Vector3(0, 1, 0);
  return PODIUM_DOORS.map((d) => new THREE.Matrix4().compose(
    new THREE.Vector3(d.x, (d.y0 + d.y1) / 2, d.z),
    new THREE.Quaternion().setFromAxisAngle(up, d.a || 0),
    new THREE.Vector3(d.w / 2, (d.y1 - d.y0) / 2, d.d / 2),
  ).invert());
}
