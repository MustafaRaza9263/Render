import * as THREE from 'three';
import { webToLocal } from './tower.js';
import { FACADE_ZONE } from './raster.js';

/**
 * Phase 3: strip the tower GLB's interior partitions on the floors whose walls are CAD solids (plans[kind].solid), at
 * load time, so the CAD solids own every interior wall (no single-sided GLB planes, no double walls).
 * A triangle of a non-instanced, non-glass mesh of `<id>_lod0` is removed when it is vertical (|n.y| < 0.35), its centroid
 * lies inside the slab outline more than STRIP_IN from it (the facade shell, balcony rails and slab edges stay), and its
 * centroid height falls inside a solid floor (floor finish + 0.05 .. the next slab underside); on the pod floors (1-5)
 * only inside the lobby rect. Indexed geometries get a filtered index, others degenerate triangles: no new draw calls.
 * Returns the number of triangles removed.
 */
const STRIP_IN = FACADE_ZONE;
export function stripTowerGlb(obj, data) {
  if (!obj || obj.userData.stripped) return 0;
  const L = data.levels, bands = [];
  for (let i = 0; i < L.length - 1; i++) {
    const p = L[i].plan && data.plans[L[i].plan];
    if (p && p.solid) bands.push([L[i].y + 0.05, L[i + 1].y - 0.2, L[i].plan]);
  }
  if (!bands.length) return 0;
  const S = data.slab.map((x) => x / 100), n = S.length / 2;
  const lob = data.lobby.map((x) => x / 100);
  const inPoly = (u, v) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const yi = S[2 * i + 1], yj = S[2 * j + 1]; if ((yi > v) !== (yj > v) && u < ((S[2 * j] - S[2 * i]) * (v - yi)) / (yj - yi) + S[2 * i]) c = !c; } return c; };
  const edgeD = (u, v) => { let d = Infinity; for (let i = 0, j = n - 1; i < n; j = i++) { const ax = S[2 * j], ay = S[2 * j + 1], bx = S[2 * i], by = S[2 * i + 1]; const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / l2)); d = Math.min(d, Math.hypot(u - ax - t * dx, v - ay - t * dy)); } return d; };
  const strip = (x, y, z) => {
    const band = bands.find((b) => y > b[0] && y < b[1]);
    if (!band) return false;
    const q = webToLocal(data.frame, x, z);
    if (band[2] === 'pod') return q.u > lob[0] + 0.3 && q.u < lob[2] - 0.3 && q.v > lob[1] + 0.3 && q.v < lob[3] - 0.3;
    return inPoly(q.u, q.v) && edgeD(q.u, q.v) > STRIP_IN;
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  let removed = 0;
  obj.updateMatrixWorld(true);
  obj.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !m.geometry) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    if (mats.some((x) => /glass/i.test(x.name || ''))) return;
    if (m.geometry.groups && m.geometry.groups.length > 1) return;
    const g = m.geometry, pos = g.attributes.position, idx = g.index, mw = m.matrixWorld;
    const nTri = (idx ? idx.count : pos.count) / 3;
    const keep = [];
    let cut = 0;
    for (let t = 0; t < nTri; t++) {
      const i0 = idx ? idx.getX(3 * t) : 3 * t, i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1, i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mw); b.fromBufferAttribute(pos, i1).applyMatrix4(mw); c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
      e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2);
      const len = e1.length();
      const vert = len > 1e-9 && Math.abs(e1.y / len) < 0.35;
      if (vert && strip((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3)) {
        cut++;
        if (!idx) { for (const k of [i1, i2]) pos.setXYZ(k, pos.getX(i0), pos.getY(i0), pos.getZ(i0)); }
        continue;
      }
      if (idx) keep.push(i0, i1, i2);
    }
    if (!cut) return;
    removed += cut;
    if (idx) g.setIndex(keep); else pos.needsUpdate = true;
  });
  obj.userData.stripped = removed;
  return removed;
}
