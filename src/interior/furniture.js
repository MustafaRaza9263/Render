import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { fetchJson } from '../net.js';
import { detailMaps, detail, useEnv } from './surface.js';

// PR-7 furniture trial (Oasis T2, typical floors 9-11; data: models/seven/interior/furniture_T2.json from
// tools/interior/build_furniture.py, FORMAT.md). Every piece is a few low-poly parts in item-local metres (x across the
// width, z towards the front, y up from the floor), placed in tower-local metres and merged into ONE geometry per
// material; that geometry is an InstancedMesh with one translation-only instance per furnished level (the PR-D detail
// maps are projected from the tower-local position, so nothing stretches). Built on first need, shown while the walker is
// on a furnished level +-1. Large pieces collide (blocks(), called from collide.js standAt).

const SOLID = { bed: 1, sofa: 1, dining: 1, counter: 1, wardrobe: 1, fridge: 1, dresser: 1, armchair: 1, coffee: 1 };
const PAD = { dining: 0.35 };   // chairs round the table

let MATS = null;
function mats() {
  if (MATS) return MATS;
  const D = detailMaps();
  const v2 = (k) => new THREE.Vector2(k, k);
  const std = (p) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, ...p });
  MATS = {
    walnut: useEnv(detail(std({ name: 'f_walnut', color: '#7a5539', roughness: 0.45, map: D.wood, normalMap: D.woodN, normalScale: v2(0.2) }), { map: 0.9, nor: 0.9 }), 0.7),
    oak: useEnv(detail(std({ name: 'f_oak', color: '#c09a6e', roughness: 0.5, map: D.wood, normalMap: D.woodN, normalScale: v2(0.2) }), { map: 0.8, nor: 0.8 }), 0.7),
    linen: useEnv(detail(std({ name: 'f_linen', color: '#ecebe6', roughness: 0.95, normalMap: D.paintN, normalScale: v2(0.5) }), { nor: 0.25 }), 0.4),
    fabric: useEnv(detail(std({ name: 'f_fabric', color: '#7d8790', roughness: 0.97, normalMap: D.paintN, normalScale: v2(0.6) }), { nor: 0.2 }), 0.35),
    beige: useEnv(detail(std({ name: 'f_beige', color: '#b9a88e', roughness: 0.95, normalMap: D.paintN, normalScale: v2(0.5) }), { nor: 0.2 }), 0.35),
    cabinet: useEnv(detail(std({ name: 'f_cabinet', color: '#e6e2da', roughness: 0.42, normalMap: D.paintN, normalScale: v2(0.08) }), { nor: 0.5 }), 0.9),
    stone: useEnv(detail(std({ name: 'f_stone', color: '#4a4846', roughness: 0.22, map: D.stone, roughnessMap: D.polishR }), { map: 0.7, rough: 1.2 }), 1.1),
    ceramic: useEnv(std({ name: 'f_ceramic', color: '#f3f3f1', roughness: 0.1 }), 1.2),
    steel: useEnv(std({ name: 'f_steel', color: '#b8bbbe', roughness: 0.3, metalness: 0.85 }), 1),
    dark: useEnv(std({ name: 'f_dark', color: '#27272a', roughness: 0.35, metalness: 0.2 }), 0.8),
    glass: useEnv(new THREE.MeshPhysicalMaterial({ name: 'f_glass', color: '#dfe9e8', roughness: 0.04, ior: 1.5, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }), 1.2),
  };
  return MATS;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const ROUND = new Map();
function rounded(w, h, d, r) {
  const k = `${w.toFixed(2)},${h.toFixed(2)},${d.toFixed(2)},${r}`;
  if (!ROUND.has(k)) ROUND.set(k, new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2, h / 2, d / 2) * 0.999));
  return ROUND.get(k);
}

/**
 * Parts of one item: [material, kind, sx, sy, sz, x, y, z] in item-local metres (kind 'b' box, 'r' rounded box, 'c'
 * cylinder (sx = diameter, sy = height)). y = centre height.
 */
function parts(it) {
  const w = it.w / 100, d = it.d / 100, P = [];
  const b = (m, sx, sy, sz, x, y, z) => P.push([m, 'b', sx, sy, sz, x, y, z]);
  const r = (m, sx, sy, sz, x, y, z) => P.push([m, 'r', sx, sy, sz, x, y, z]);
  const c = (m, dia, h, x, y, z) => P.push([m, 'c', dia, h, dia, x, y, z]);
  const legs = (m, sx, sz, h, t = 0.04, inset = 0.04) => { for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b(m, t, h, t, i * (sx / 2 - inset), h / 2, j * (sz / 2 - inset)); };
  switch (it.t) {
    case 'bed': {
      b('walnut', w, 0.3, d - 0.04, 0, 0.17, 0.02);                    // base
      r('linen', w - 0.04, 0.22, d - 0.1, 0, 0.42, 0.04);              // mattress
      r('beige', w - 0.02, 0.06, d * 0.62, 0, 0.55, d * 0.17);         // throw / duvet over the foot two thirds
      b('beige', w + 0.04, 1.05, 0.08, 0, 0.6, -d / 2 + 0.04);         // upholstered headboard
      const np = w > 1.2 ? 2 : 1, pw = np === 2 ? w / 2 - 0.12 : w - 0.2;
      for (let i = 0; i < np; i++) r('linen', pw, 0.13, 0.4, np === 2 ? (i ? 1 : -1) * (w / 4) : 0, 0.6, -d / 2 + 0.35);
      break;
    }
    case 'nightstand': b('walnut', w, 0.5, d, 0, 0.25, 0); b('dark', w * 0.35, 0.02, 0.02, 0, 0.36, d / 2 + 0.005); break;
    case 'dresser': b('walnut', w, 0.8, d, 0, 0.4, 0); for (const y of [0.22, 0.48, 0.72]) b('dark', w * 0.5, 0.015, 0.015, 0, y, d / 2 + 0.006); break;
    case 'wardrobe': {
      b('oak', w, 2.35, d, 0, 1.175, 0);
      const n = Math.max(2, Math.round(w / 0.5));
      for (let i = 1; i < n; i++) b('dark', 0.006, 2.25, 0.006, -w / 2 + (w * i) / n, 1.175, d / 2 + 0.003);   // door seams
      for (let i = 0; i < n; i++) b('steel', 0.012, 0.3, 0.02, -w / 2 + (w * (i + (i % 2 ? 0.1 : 0.9))) / n, 1.1, d / 2 + 0.012);
      break;
    }
    case 'sofa': {
      b('dark', w - 0.1, 0.08, d - 0.1, 0, 0.04, 0);                    // plinth
      r('fabric', w, 0.3, d, 0, 0.25, 0);                               // base
      r('fabric', w - 0.3, 0.42, 0.22, 0, 0.6, -d / 2 + 0.11);          // back
      for (const s of [-1, 1]) r('fabric', 0.16, 0.25, d, s * (w / 2 - 0.08), 0.52, 0);   // arms
      const n = 3, cw = (w - 0.34) / n;
      for (let i = 0; i < n; i++) r('fabric', cw - 0.02, 0.14, d - 0.3, -w / 2 + 0.17 + cw * (i + 0.5), 0.46, 0.07);
      break;
    }
    case 'armchair': r('beige', w, 0.32, d, 0, 0.24, 0); r('beige', w - 0.2, 0.42, 0.18, 0, 0.6, -d / 2 + 0.09); for (const s of [-1, 1]) r('beige', 0.13, 0.22, d, s * (w / 2 - 0.065), 0.5, 0); break;
    case 'coffee': b('oak', w, 0.04, d, 0, 0.4, 0); b('dark', w - 0.1, 0.02, d - 0.1, 0, 0.12, 0); legs('dark', w, d, 0.4, 0.035, 0.05); break;
    case 'dining': {
      b('walnut', w, 0.04, d, 0, 0.74, 0); legs('walnut', w, d, 0.72, 0.06, 0.08);
      const n = it.chairs || 6, per = n === 6 ? 2 : 1, xs = per === 2 ? [-w / 4, w / 4] : [0];
      const chair = (x, z, rot) => {
        // seat 0.44 x 0.44 at 0.46 m, back 0.4 m high on the far side; rot 0: faces +z
        const cs = Math.cos(rot), sn = Math.sin(rot), at = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
        const box = (m, sx, sy, sz, lx, y, lz) => { const [px, pz] = at(lx, lz); const sw = Math.abs(sn) > 0.5; P.push([m, 'b', sw ? sz : sx, sy, sw ? sx : sz, px, y, pz]); };
        box('fabric', 0.44, 0.06, 0.44, 0, 0.46, 0); box('fabric', 0.44, 0.42, 0.06, 0, 0.72, -0.2);
        for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box('dark', 0.03, 0.44, 0.03, i * 0.19, 0.22, j * 0.19);
      };
      for (const x of xs) { chair(x, -d / 2 - 0.25, 0); chair(x, d / 2 + 0.25, Math.PI); }
      if (n === 6) { chair(-w / 2 - 0.25, 0, Math.PI / 2); chair(w / 2 + 0.25, 0, -Math.PI / 2); }
      break;
    }
    case 'counter': {
      b('cabinet', w, 0.82, d - 0.04, 0, 0.47, -0.02);   // base cabinets on a recessed plinth
      b('dark', w, 0.1, d - 0.1, 0, 0.05, -0.05);
      b('stone', w + 0.01, 0.04, d + 0.02, 0, 0.9, 0.01);
      const n = Math.max(1, Math.round(w / 0.6));
      for (let i = 1; i < n; i++) b('dark', 0.005, 0.76, 0.005, -w / 2 + (w * i) / n, 0.5, d / 2 - 0.035);
      for (let i = 0; i < n; i++) b('steel', 0.16, 0.012, 0.02, -w / 2 + (w * (i + 0.5)) / n, 0.82, d / 2 - 0.02);
      if (it.sink) { b('steel', 0.55, 0.012, 0.42, it.sink, 0.925, 0.02); b('dark', 0.47, 0.01, 0.34, it.sink, 0.932, 0.02); b('steel', 0.03, 0.28, 0.03, it.sink, 1.06, -d / 2 + 0.08); b('steel', 0.025, 0.025, 0.2, it.sink, 1.19, -d / 2 + 0.17); }
      if (it.hob) { b('dark', 0.58, 0.01, 0.5, it.hob, 0.925, 0.02); b('steel', 0.6, 0.35, 0.02, it.hob, 1.7, -d / 2 + 0.25); b('steel', 0.6, 0.12, 0.45, it.hob, 1.9, -d / 2 + 0.24); }
      break;
    }
    case 'fridge': b('steel', w, 1.85, d - 0.04, 0, 0.925, -0.02); b('dark', w - 0.02, 0.006, 0.006, 0, 1.15, d / 2 - 0.035); b('dark', 0.02, 0.5, 0.03, w / 2 - 0.07, 1.4, d / 2 - 0.01); break;
    case 'wc': {
      c('ceramic', 0.36, 0.38, 0, 0.19, 0.08);                          // bowl
      r('ceramic', 0.38, 0.05, 0.46, 0, 0.405, 0.08);                   // seat
      b('ceramic', 0.38, 0.4, 0.16, 0, 0.6, -d / 2 + 0.08);             // cistern
      b('steel', 0.08, 0.01, 0.05, 0, 0.805, -d / 2 + 0.08);            // flush button
      break;
    }
    case 'vanity': {
      b('walnut', w, 0.45, d - 0.02, 0, 0.6, -0.01);                    // wall-hung cabinet
      b('ceramic', w, 0.06, d, 0, 0.855, 0);                            // basin top
      b('dark', Math.min(0.42, w - 0.12), 0.012, d - 0.16, 0, 0.88, 0.03);
      b('steel', 0.03, 0.18, 0.03, 0, 0.97, -d / 2 + 0.06); b('steel', 0.025, 0.025, 0.12, 0, 1.05, -d / 2 + 0.11);
      b('glass', Math.min(0.7, w), 0.8, 0.008, 0, 1.55, -d / 2 + 0.006);    // mirror (reflective glass)
      break;
    }
    case 'shower': {
      b('ceramic', w, 0.05, d, 0, 0.025, 0);
      b('dark', 0.1, 0.005, 0.1, 0, 0.053, 0);
      b('glass', w, 1.95, 0.01, 0, 1.03, d / 2 - 0.005);               // glass screen on the open side
      b('steel', 0.025, 0.9, 0.025, w / 2 - 0.12, 1.55, -d / 2 + 0.03); c('steel', 0.2, 0.012, w / 2 - 0.12, 2.0, -d / 2 + 0.12);
      break;
    }
    default: break;
  }
  return P;
}

export class TowerFurniture {
  constructor(ti, data) {
    this.ti = ti;
    this.data = data;
    const L = ti.data.levels;
    this.levels = data.floors.map((n) => L.findIndex((l) => l.n === n)).filter((k) => k >= 0);
    this.meshes = [];
    this.rects = [];   // [u0, v0, u1, v1] colliders (tower-local m)
    this.shownK = null;
    this.stats = { items: data.items.length, tris: 0, calls: 0 };
    this.build();
  }

  build() {
    const M = mats(), byMat = new Map();
    // kitchens: a sink on each flat's longest counter run, the hob on the next one (on the same run if there is only one)
    const runs = new Map();
    for (const it of this.data.items) if (it.t === 'counter') { if (!runs.has(it.flat)) runs.set(it.flat, []); runs.get(it.flat).push(it); }
    for (const list of runs.values()) {
      list.sort((x, y) => y.w - x.w);
      const s = list[0]; s.sink = 0;
      if (list[1] && list[1].w >= 80) list[1].hob = 0;
      else if (s.w >= 200) { s.sink = -s.w / 400; s.hob = s.w / 400; }
    }
    for (const it of this.data.items) {
      const cu = it.u / 100, cv = it.v / 100, a = THREE.MathUtils.degToRad(it.a);
      // item-local +z (front) -> (sin a, cos a) in (u, v): a rotation about y by a
      _q.setFromAxisAngle(_Y, a);
      // counters: sink on the longest run of each kitchen, hob on the next (data has no fittings)
      for (const [m, kind, sx, sy, sz, x, y, z] of parts(it)) {
        const g = kind === 'r' ? rounded(sx, sy, sz, 0.04) : kind === 'c' ? CYL : BOX;
        const gg = g.clone();
        if (kind !== 'r') gg.scale(sx, sy, sz);
        _p.set(x, y, z).applyQuaternion(_q).add(_s.set(cu, 0, cv));
        _m.compose(_p, _q, new THREE.Vector3(1, 1, 1));
        gg.applyMatrix4(_m);
        if (!byMat.has(m)) byMat.set(m, []);
        byMat.get(m).push(gg.index ? gg.toNonIndexed() : gg);
      }
      if (SOLID[it.t]) {
        const sw = Math.abs(Math.sin(a)) > 0.5, w = (sw ? it.d : it.w) / 200, d = (sw ? it.w : it.d) / 200, p = PAD[it.t] || 0;
        // the dining table keeps its chairs inside the collider (0.35 m round the table: the chair seats)
        this.rects.push([cu - w - p, cv - d - p, cu + w + p, cv + d + p]);
      }
    }
    const n = Math.max(1, this.levels.length);
    for (const [m, list] of byMat) {
      for (const g of list) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
      const geo = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      geo.computeBoundingSphere();
      const mesh = new THREE.InstancedMesh(geo, M[m], n);
      mesh.name = `${this.ti.id}_furniture_${m}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = false; mesh.receiveShadow = false;
      if (m === 'glass') mesh.renderOrder = 2;
      this.ti.group.add(mesh);
      this.meshes.push(mesh);
      this.stats.tris += geo.attributes.position.count / 3;
    }
    this.stats.calls = this.meshes.length;
  }

  /** Show the furnished levels within 1 of level index k. True when the shown set changed. */
  show(k) {
    const sh = this.levels.filter((li) => Math.abs(li - k) <= 1);
    const key = sh.join();
    if (key === this.shownK) return false;
    this.shownK = key;
    const L = this.ti.data.levels;
    for (const mesh of this.meshes) {
      sh.forEach((li, i) => { _m.makeTranslation(0, L[li].y, 0); mesh.setMatrixAt(i, _m); });
      mesh.count = sh.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    return true;
  }

  /** PR-8: free the merged geometries (the tower interior is disposed when the walker leaves it). */
  dispose() {
    for (const mesh of this.meshes) { mesh.geometry.dispose(); mesh.dispose(); mesh.removeFromParent(); }
    this.meshes = [];
    this.rects = [];
  }

  /** True when a body of radius r at local (u, v) on level index k overlaps a large piece. */
  blocks(k, u, v, r) {
    if (!this.levels.includes(k)) return false;
    for (const q of this.rects) if (u > q[0] - r && u < q[2] + r && v > q[1] - r && v < q[3] + r) return true;
    return false;
  }
}

/** Load and build the furniture of tower ti when it has a furniture file (PR-7: T2 only). */
export async function loadFurniture(ti) {
  if (ti.id !== 'T2') return null;
  try {
    const data = await fetchJson(`models/seven/interior/furniture_${ti.id}.json`, { priority: 2 });
    return new TowerFurniture(ti, data);
  } catch (e) { console.warn('furniture', e); return null; }
}
