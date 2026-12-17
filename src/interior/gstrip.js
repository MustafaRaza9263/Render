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
const STRIP_IN_CAD = 0.40;
export function stripTowerGlb(obj, data) {
  if (!obj || obj.userData.stripped) return 0;
  const L = data.levels, bands = [];
  for (let i = 0; i < L.length - 1; i++) {
    const p = L[i].plan && data.plans[L[i].plan];
    if (p && p.solid) bands.push([L[i].y + 0.05, L[i + 1].y - 0.2, L[i].plan, p.cad ? STRIP_IN_CAD : STRIP_IN, !!p.cad]);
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
    return inPoly(q.u, q.v) && edgeD(q.u, q.v) > band[3];
  };
  // Run 3: in the facade band a GLB face lying within ZF (2 cm) of a parallel CAD wall face that covers it is dropped, so
  // the two can't z-fight (the CAD solid stays). CAD wall edges per solid plan, bucketed on a 1 m grid.
  const ZF = 0.02, edges = {};
  for (const b of bands) {
    if (edges[b[2]]) continue;
    const E = new Map();
    for (const w of data.plans[b[2]].walls) {
      const m = w.length / 2;
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m, x0 = w[2 * i] / 100, y0 = w[2 * i + 1] / 100, x1 = w[2 * j] / 100, y1 = w[2 * j + 1] / 100;
        const l = Math.hypot(x1 - x0, y1 - y0);
        if (l < 0.05) continue;
        const e = [x0, y0, (x1 - x0) / l, (y1 - y0) / l, l];
        for (let gx = Math.floor(Math.min(x0, x1)); gx <= Math.floor(Math.max(x0, x1)); gx++)
          for (let gy = Math.floor(Math.min(y0, y1)); gy <= Math.floor(Math.max(y0, y1)); gy++) {
            const k = gx + ',' + gy; if (!E.has(k)) E.set(k, []); E.get(k).push(e);
          }
      }
    }
    edges[b[2]] = E;
  }
  const covered = (kind, P) => {   // P: three local (u, v) points of a vertical triangle
    const mu = (P[0].u + P[1].u + P[2].u) / 3, mv = (P[0].v + P[1].v + P[2].v) / 3;
    const list = edges[kind].get(Math.floor(mu) + ',' + Math.floor(mv));
    if (!list) return false;
    for (const [x0, y0, dx, dy, l] of list) {
      let ok = true;
      for (const q of P) {
        const s = (q.u - x0) * dx + (q.v - y0) * dy, d = Math.abs(-(q.u - x0) * dy + (q.v - y0) * dx);
        if (d > ZF || s < -ZF || s > l + ZF) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  };
  // CAD upper floors: a horizontal GLB face strictly inside the storey band (above the slab top, below the soffit) and in
  // from the facade is a bulkhead or soffit step whose sides were stripped; left alone it hangs in mid-air over the CAD
  // corridor (Connect: a facade_white band at +3.1 m). The ground band is left alone: the podium ground (street level) lies in it.
  const flatStrip = (x, y, z) => {
    const band = bands.find((b) => y > b[0] && y < b[1]);
    if (!band || !band[4] || band[2] === 'gnd') return false;
    const q = webToLocal(data.frame, x, z);
    return inPoly(q.u, q.v) && edgeD(q.u, q.v) > band[3];
  };
  const zfight = (A, B, C) => {
    const y = (A.y + B.y + C.y) / 3, band = bands.find((b) => y > b[0] && y < b[1]);
    if (!band || band[2] === 'pod') return false;
    const P = [A, B, C].map((p) => webToLocal(data.frame, p.x, p.z));
    const mu = (P[0].u + P[1].u + P[2].u) / 3, mv = (P[0].v + P[1].v + P[2].v) / 3;
    if (!inPoly(mu, mv) || edgeD(mu, mv) > STRIP_IN + 0.05) return false;
    return covered(band[2], P);
  };
  let zf = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  let removed = 0, pairs = 0;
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
    // run 7: decide per triangle, then also drop the coplanar partner that shares an edge with a dropped vertical triangle,
    // so a GLB quad straddling the facade band (centroid test) never keeps only one half: the leftover half showed as a hard
    // dark diagonal triangle on a column / wall (T1 lounge)
    const tri = [], dec = new Uint8Array(nTri), nrm = new Float32Array(nTri * 3);
    const key = (p) => Math.round(p.x * 200) + ',' + Math.round(p.y * 200) + ',' + Math.round(p.z * 200);
    const emap = new Map();
    for (let t = 0; t < nTri; t++) {
      const i0 = idx ? idx.getX(3 * t) : 3 * t, i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1, i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
      tri.push([i0, i1, i2]);
      a.fromBufferAttribute(pos, i0).applyMatrix4(mw); b.fromBufferAttribute(pos, i1).applyMatrix4(mw); c.fromBufferAttribute(pos, i2).applyMatrix4(mw);
      e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2);
      const len = e1.length();
      const vert = len > 1e-9 && Math.abs(e1.y / len) < 0.35;
      if (len > 1e-9) { nrm[3 * t] = e1.x / len; nrm[3 * t + 1] = e1.y / len; nrm[3 * t + 2] = e1.z / len; }
      const zfx = vert && !strip((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3) && zfight(a, b, c);
      if (zfx) zf++;
      if (vert && (zfx || strip((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3))) dec[t] = 1;
      else if (!vert && len > 1e-9 && Math.abs(e1.y / len) > 0.95 && Math.min(a.y, b.y, c.y) > 0 && flatStrip((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3)) {
        // all three corners in the same band and inside the slab, not just the centroid
        const yb = (y) => bands.find((bb) => y > bb[0] && y < bb[1]);
        const ba = yb(a.y);
        if (ba && ba === yb(b.y) && ba === yb(c.y)) dec[t] = 1;
      }
      if (vert) { const ks = [key(a), key(b), key(c)]; for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const ek = ks[p] < ks[q] ? ks[p] + '|' + ks[q] : ks[q] + '|' + ks[p]; if (!emap.has(ek)) emap.set(ek, []); emap.get(ek).push(t); } }
    }
    for (const ts of emap.values()) {
      if (ts.length < 2) continue;
      for (const t of ts) if (dec[t] === 1) for (const s of ts) if (!dec[s] && nrm[3 * t] * nrm[3 * s] + nrm[3 * t + 1] * nrm[3 * s + 1] + nrm[3 * t + 2] * nrm[3 * s + 2] > 0.99) { dec[s] = 2; pairs++; }
    }
    for (let t = 0; t < nTri; t++) {
      const [i0, i1, i2] = tri[t];
      if (dec[t]) {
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
  obj.userData.zfight = zf;
  obj.userData.stripPairs = pairs;
  return removed;
}
