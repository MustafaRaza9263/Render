import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fetchJson } from './net.js';
import { cutify, dayShrub } from './materials.js';
import { rng } from './batch.js';

// Low-poly stand-ins for the V-Ray proxies. Photogrammetry CC0 trees are too
// heavy to instance thousands of times, so these meshes are original and
// released CC0 (see CREDITS.md). Positions come from vegetation_instances.json,
// which already sits in the web frame. tools/vegetation/clean_vegetation.mjs keeps
// it out of the tower interiors and clamps planter sizes (rules in its FORMAT.md).

function palmGeo() {
  const g = new THREE.CylinderGeometry(0.08, 0.14, 1, 6);
  g.translate(0, 0.5, 0);
  const fr = new THREE.ConeGeometry(0.55, 0.18, 6);
  fr.rotateX(Math.PI / 2.4);
  fr.translate(0, 0.95, 0.2);
  const parts = [g];
  for (let i = 0; i < 6; i++) {
    const f = fr.clone();
    f.rotateY(i / 6 * Math.PI * 2);
    parts.push(f);
  }
  return merge(parts);
}

/** Unit icosphere (detail 1) with jittered radii: a rounded foliage lump instead of 20 flat facets. */
function lump(seed, amt) {
  let g = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g);
  const r = rng(seed), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (r() - 0.5) * 2 * amt;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  return g;
}

/** Shrub: three overlapping lumps standing on y = 0, unit height, radius 0.5 (scaled per instance by r, h, r). */
function shrubGeo() {
  const parts = [
    [0, 0.42, 0, 0.42, 0.42],
    [0.16, 0.3, 0.1, 0.3, 0.3],
    [-0.14, 0.34, -0.12, 0.32, 0.34],
  ].map(([x, y, z, rr, ry], i) => {
    const g = lump(11 + i, 0.16);
    g.scale(rr, ry, rr);
    g.translate(x, y, z);
    return g;
  });
  const g = mergeGeometries(parts, false);
  g.computeVertexNormals();
  return g;
}

/** Ground cover: a low rounded mound, unit footprint. */
function groundGeo() {
  const g = lump(7, 0.12);
  g.scale(0.5, 0.1, 0.5);
  g.translate(0, 0.06, 0);
  g.computeVertexNormals();
  return g;
}

function personGeo() {
  const body = new THREE.CapsuleGeometry(0.16, 0.55, 2, 6);
  body.translate(0, 0.85, 0);
  const head = new THREE.SphereGeometry(0.13, 6, 5);
  head.translate(0, 1.35, 0);
  return merge([body, head]);
}

function merge(geos) {
  return mergeGeometries(geos, false);
}

function instanced(geo, mat, items, colorFn, cull = false) {
  if (!items.length) return null;
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  items.forEach((it, i) => {
    p.set(it.x, it.y, it.z);
    q.setFromAxisAngle(up, it.yaw || 0);
    s.set(it.sx, it.sy, it.sz);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    if (colorFn) mesh.setColorAt(i, colorFn(c, it, i));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (colorFn) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  if (cull) mesh.computeBoundingSphere();
  mesh.frustumCulled = cull;
  return mesh;
}

// Planting is split into spatial chunks (CHUNK m in plan, by height band) so each InstancedMesh has a tight
// bounding sphere and frustum culling skips the ones out of view (walk mode sees only a few at a time).
const CHUNK = 60;
const BANDS = [33, 100];   // podium and ground | tower floors and the Connect level | roofs
function chunks(items) {
  const map = new Map();
  for (const it of items) {
    const band = BANDS.findIndex((y) => it.y < y);
    const key = `${Math.floor(it.x / CHUNK)},${Math.floor(it.z / CHUNK)},${band < 0 ? BANDS.length : band}`;
    let l = map.get(key);
    if (!l) map.set(key, (l = []));
    l.push(it);
  }
  return [...map.values()];
}

/** Compound planting from vegetation_instances.json. Not part of the city toggle. */
export async function buildCompoundPlanting(scene, M, vegetation) {
  const all = await (vegetation || fetchJson('models/seven/vegetation_instances.json', { priority: 0 }));
  const g = new THREE.Group();
  g.name = 'CompoundPlanting';
  // cutify: the tower interior cut boxes (Walk mode) discard planting inside them like the rest of the exterior
  const palmMat = cutify(new THREE.MeshStandardMaterial({ name: 'veg_palm', color: '#4f6b32', roughness: 0.8 }));
  const shrubMat = dayShrub(cutify(new THREE.MeshStandardMaterial({ name: 'veg_shrub', color: '#ffffff', roughness: 0.9 })));
  const groundMat = cutify(new THREE.MeshStandardMaterial({ name: 'veg_ground', color: '#5a7548', roughness: 0.95 }));
  const palms = [], shrubs = [], ground = [];
  for (const v of all) {
    const yaw = (v.x * 12.3 + v.z) % 6.28;
    if (v.kind === 'tree') palms.push({ x: v.x, y: v.y, z: v.z, sx: v.r, sy: v.h, sz: v.r, yaw });
    else if (v.kind === 'shrub') shrubs.push({ x: v.x, y: v.y, z: v.z, sx: v.r, sy: v.h, sz: v.r, yaw });
    else ground.push({ x: v.x, y: v.y, z: v.z, sx: v.r * 1.4, sy: 1, sz: v.r * 1.4, yaw });
  }
  const leaf = (c, it) => c.setHSL(0.24 + (((it.x * 7.1 + it.z * 3.7) % 1 + 1) % 1) * 0.05, 0.42, 0.13 + (((it.x * 1.7 + it.z * 5.3) % 1 + 1) % 1) * 0.07);
  const geos = { palm: palmGeo(), shrub: shrubGeo(), ground: groundGeo() };
  const counts = { palms: palms.length, shrubs: shrubs.length, ground: ground.length, meshes: 0 };
  for (const [items, geo, mat, colorFn, name] of [[palms, geos.palm, palmMat, null, 'veg_palms'], [shrubs, geos.shrub, shrubMat, leaf, 'veg_shrubs'], [ground, geos.ground, groundMat, null, 'veg_ground']]) {
    for (const part of chunks(items)) {
      const mesh = instanced(geo, mat, part, colorFn, true);
      mesh.name = name;
      g.add(mesh);
      counts.meshes++;
    }
  }
  scene.add(g);
  return counts;
}

/** Parked cars and people. Shown only with the city. */
export function buildCityDressing(parent, M) {
  const g = new THREE.Group();
  g.name = 'CityDressing';
  const people = [
    [-26, 0, 82], [-21, 0, 80], [-24, 0, 76], [-18, 0, 86],
    [-8, 30.5, 8], [6, 30.5, -6], [18, 30.5, -12], [-30, 30.5, -20],
    [12, 30.5, -28], [-16, 30.5, -36],
  ].map(([x, y, z], i) => ({ x, y, z, sx: 1, sy: 1, sz: 1, yaw: i }));
  const personMat = new THREE.MeshStandardMaterial({ color: '#d7d2c8', roughness: 0.8 });
  const peopleMesh = instanced(personGeo(), personMat, people, (c, it, i) => c.setHSL(0.08 + (i % 4) * 0.04, 0.25, 0.35 + (i % 3) * 0.08));
  if (peopleMesh) g.add(peopleMesh);
  const parked = [[-28, 0.05, 90], [-20, 0.05, 92], [-16, 0.05, 86], [-30, 0.05, 84]];
  const body = new THREE.BoxGeometry(4.2, 0.7, 1.8).translate(0, 0.55, 0);
  const cabin = new THREE.BoxGeometry(2.2, 0.55, 1.6).translate(-0.2, 1.15, 0);
  const carGeo = merge([body, cabin]);
  const carMat = M.carBody.clone();
  carMat.vertexColors = false;
  const cars = instanced(carGeo, carMat, parked.map(([x, y, z], i) => ({ x, y, z, sx: 1, sy: 1, sz: 1, yaw: 0.15 + i })), (c, it, i) => c.set(['#f4f4f4', '#1d1f22', '#8a1b1b', '#2b4d7a'][i]));
  if (cars) { cars.castShadow = false; g.add(cars); }
  parent.add(g);
  return g;
}
