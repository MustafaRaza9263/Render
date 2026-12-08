import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { podiumCell, COVERED } from './podium.js';

// PR-D exterior light fittings for Walk mode: lamp posts along the compound walkways at street level and low bollards
// along the edges of the open podium roof. Two instanced meshes each (poles / heads), visual only (thin, at the walkway
// edges). Their positions also feed the near-walker real light pool at night (manager.js placeLamps, kinds 1 and 2);
// the parking ceiling panels (podium.bin lights) are kind 0. Heads and the parking panels glow by night (emissive +
// bloom).

const POST_H = 4.6, POST_SPACING = 16, BOLL_H = 0.9, BOLL_SPACING = 9;

/** Greedy pick of points at least `sp` metres apart. */
function spaced(pts, sp) {
  const out = [], cell = new Map(), k = (x, z) => `${Math.floor(x / sp)},${Math.floor(z / sp)}`;
  for (const p of pts) {
    const cx = Math.floor(p[0] / sp), cz = Math.floor(p[2] / sp);
    let ok = true;
    for (let j = -1; j <= 1 && ok; j++) for (let i = -1; i <= 1 && ok; i++) {
      const b = cell.get(`${cx + i},${cz + j}`);
      if (b) for (const q of b) if ((q[0] - p[0]) ** 2 + (q[2] - p[2]) ** 2 < sp * sp) { ok = false; break; }
    }
    if (!ok) continue;
    out.push(p);
    const kk = k(p[0], p[2]);
    if (!cell.has(kk)) cell.set(kk, []);
    cell.get(kk).push(p);
  }
  return out;
}

/** Street-level walkway edges (street grid open, the podium not deciding) with a blocked cell 1.2 m to one side. */
function postSpots(ground) {
  const g = ground.grid, pts = [];
  const step = Math.max(1, Math.round(1 / g.cell));
  const openAt = (x, z) => { const h = ground.heightAt(x, z, 0.6); return h === h && h < 1.6; };
  for (let iz = step; iz < g.nz - step; iz += step) for (let ix = step; ix < g.nx - step; ix += step) {
    const x = g.x0 + (ix + 0.5) * g.cell, z = g.z0 + (iz + 0.5) * g.cell;
    const c = iz * g.nx + ix;
    if (g.nx && (ground.height[c] === ground.BLOCKED || !(ground.flags[c] & ground.INSIDE))) continue;
    if (ground.surface(x, z, 0.6).kind !== 'street' || !openAt(x, z)) continue;
    // a blocked side (kerb, planting, wall) 1.2 m away, and open floor on the opposite side (not a dead corner)
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!openAt(x + dx * 1.2, z + dz * 1.2) && openAt(x - dx * 1.5, z - dz * 1.5) && openAt(x - dx * 3, z - dz * 3)) {
        pts.push([x + dx * 0.45, ground.heightAt(x, z, 0.6), z + dz * 0.45]);
        break;
      }
    }
  }
  return spaced(pts, POST_SPACING);
}

/** Open (uncovered) podium roof edges near 30 m. */
function bollardSpots(p) {
  const pts = [];
  const roofAt = (x, z) => {
    const c = podiumCell(p, x, z);
    if (c < 0) return NaN;
    for (let i = p.start[c]; i < p.start[c + 1]; i++) if (p.h[i] > 29 && p.h[i] < 32 && !(p.flags[i] & COVERED) && p.clear[i] >= 185) return p.h[i];
    return NaN;
  };
  const step = 1;
  for (let z = p.z0 + 0.5; z < p.z0 + p.nz * p.cell; z += step) for (let x = p.x0 + 0.5; x < p.x0 + p.nx * p.cell; x += step) {
    const h = roofAt(x, z);
    if (h !== h) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const hn = roofAt(x + dx, z + dz);
      if ((hn !== hn || Math.abs(hn - h) > 0.3) && roofAt(x - dx * 1.5, z - dz * 1.5) === roofAt(x - dx * 1.5, z - dz * 1.5) && roofAt(x - dx * 3, z - dz * 3) === roofAt(x - dx * 3, z - dz * 3)) {
        pts.push([x + dx * 0.3, h, z + dz * 0.3]);
        break;
      }
    }
  }
  return spaced(pts, BOLL_SPACING);
}

function instanced(geo, mat, pts, name) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, pts.length));
  const t = new THREE.Matrix4();
  pts.forEach((q, i) => { t.makeTranslation(q[0], q[1], q[2]); m.setMatrixAt(i, t); });
  m.count = pts.length;
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere();
  m.name = name;
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

/**
 * Build the fittings. Returns { group, lamps: [[x, y, z, kind]], setNight(n) }. `panels` = the podium ceiling light mesh
 * (buildPodiumLights) to brighten by night.
 */
export function buildOutdoorLights(p, ground, panels) {
  const posts = postSpots(ground), bolls = bollardSpots(p);
  const metal = new THREE.MeshStandardMaterial({ name: 'lamp_pole', color: '#3a3d40', roughness: 0.45, metalness: 0.7 });
  const glow = new THREE.MeshStandardMaterial({ name: 'lamp_glow', color: '#f4f1ea', roughness: 0.3, metalness: 0, emissive: '#ffd6a0', emissiveIntensity: 0 });
  const pole = new THREE.CylinderGeometry(0.05, 0.075, POST_H, 8).translate(0, POST_H / 2, 0);
  const arm = new THREE.BoxGeometry(0.7, 0.06, 0.08).translate(0.3, POST_H - 0.05, 0);
  const head = new THREE.BoxGeometry(0.46, 0.08, 0.2).translate(0.55, POST_H - 0.12, 0);
  const bPole = new THREE.CylinderGeometry(0.08, 0.09, BOLL_H, 10).translate(0, BOLL_H / 2, 0);
  const bHead = new THREE.CylinderGeometry(0.075, 0.075, 0.12, 10).translate(0, BOLL_H - 0.14, 0);
  const group = new THREE.Group();
  group.name = 'WalkOutdoorLights';
  group.add(instanced(mergeGeometries([pole, arm]), metal, posts, 'lamp_posts'));
  group.add(instanced(head, glow, posts, 'lamp_heads'));
  group.add(instanced(bPole, metal, bolls, 'bollards'));
  group.add(instanced(bHead, glow, bolls, 'bollard_heads'));
  const lamps = [];
  for (const q of posts) lamps.push([q[0] + 0.55, q[1] + POST_H - 0.3, q[2], 1]);
  for (const q of bolls) lamps.push([q[0], q[1] + BOLL_H - 0.1, q[2], 2]);
  const L = p.lights;
  for (let i = 0; i < L.length; i += 3) lamps.push([L[i], L[i + 1] - 0.7, L[i + 2], 0]);   // below the panel, so the slab is not blown out
  const setNight = (n) => {
    glow.emissiveIntensity = 0.15 + n * 7;
    if (panels) panels.material.color.set('#fff6e6').multiplyScalar(1.6 + 2.6 * n);
  };
  setNight(0);
  return { group, lamps, setNight, counts: { posts: posts.length, bollards: bolls.length, panels: L.length / 3 } };
}
