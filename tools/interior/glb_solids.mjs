#!/usr/bin/env node
// Vertical GLB solids per tower interior plan, for src/interior (collision and de-duplication of generated walls).
//
// For every tower LOD0 GLB (public/models/seven/towers/Tn_lod0.glb) and plan kind ('typ', 'conn'), the GLB triangles
// are cut by horizontal planes at SECTIONS metres above a few sampled levels that use the plan. A 0.1 m lattice cell
// (tower-local u, v, same lattice as src/interior/raster.js) is
//   solid: crossed by GLB geometry at every section height on every sampled level (full-height wall, column, facade
//          panel or glazing; door openings stay out because the top section at 1.9 m passes through them on a 2.1 m door);
//   rail:  crossed at the rail height on every sampled level but not solid (balcony glass rails, low parapets).
// Cells are merged into rectangles in integer centimetres.
//
// Usage: node tools/interior/glb_solids.mjs        (repo root; reads levels and frames from public/models/seven/interior/Tn.json)
// Output: tools/interior/glb_solids.json, read by tools/interior/build_interior.py into plans[kind].glb (see FORMAT.md).
// It also prints the GLB floor-top / soffit offsets measured against the level heights, as a check on build.js FINISH values.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { greedyRects } from '../../src/interior/raster.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CELL = 0.1;
const SECTIONS = [0.5, 1.2, 1.9];
const RAIL_AT = 0.5;
const SAMPLE = 3;   // sampled levels per plan kind (first, middle, last)

async function loadTris(id) {
  const buf = readFileSync(`${ROOT}public/models/seven/towers/${id}_lod0.glb`);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gl = await new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
  gl.scene.updateMatrixWorld(true);
  const pos = [];
  const v = new THREE.Vector3();
  gl.scene.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : p.count;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld); pos.push(v.x, v.y, v.z); }
  });
  return new Float32Array(pos);
}

function sampleLevels(levels, kind) {
  const ix = levels.map((l, i) => (l.plan === kind && i + 1 < levels.length ? i : -1)).filter((i) => i >= 0);
  if (ix.length <= SAMPLE) return ix;
  return [ix[0], ix[Math.floor(ix.length / 2)], ix[ix.length - 1]];
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

async function tower(id) {
  const d = JSON.parse(readFileSync(`${ROOT}public/models/seven/interior/${id}.json`));
  const tri = await loadTris(id);
  const a = (d.frame.a * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const loc = (x, z) => { const dx = x - d.frame.cx, dz = z - d.frame.cz; return [dx * c + dz * s, -dx * s + dz * c]; };
  // local triangles: u, y, v
  const L = new Float32Array(tri.length);
  for (let i = 0; i < tri.length; i += 3) { const [u, v] = loc(tri[i], tri[i + 2]); L[i] = u; L[i + 1] = tri[i + 1]; L[i + 2] = v; }
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let i = 0; i < d.slab.length; i += 2) { u0 = Math.min(u0, d.slab[i] / 100); u1 = Math.max(u1, d.slab[i] / 100); v0 = Math.min(v0, d.slab[i + 1] / 100); v1 = Math.max(v1, d.slab[i + 1] / 100); }
  const g0u = Math.floor(u0 * 10) / 10 - 1, g0v = Math.floor(v0 * 10) / 10 - 1;
  const nu = Math.ceil((u1 + 1 - g0u) / CELL), nv = Math.ceil((v1 + 1 - g0v) / CELL);
  const out = {};
  const check = { floor: [], soffit: [] };
  for (const kind of ['typ', 'conn']) {
    const lv = sampleLevels(d.levels, kind);
    if (!lv.length) continue;
    const solid = new Uint8Array(nu * nv).fill(1), rail = new Uint8Array(nu * nv).fill(1);
    for (const li of lv) {
      const base = d.levels[li].y;
      for (const dy of new Set([...SECTIONS, RAIL_AT])) {
        const Y = base + dy, hit = new Uint8Array(nu * nv);
        for (let t = 0; t < L.length; t += 9) {
          const pts = [];
          for (let k = 0; k < 3; k++) {
            const A = t + 3 * k, B = t + 3 * ((k + 1) % 3);
            if ((L[A + 1] - Y) * (L[B + 1] - Y) < 0) { const f = (Y - L[A + 1]) / (L[B + 1] - L[A + 1]); pts.push(L[A] + f * (L[B] - L[A]), L[A + 2] + f * (L[B + 2] - L[A + 2])); }
          }
          if (pts.length !== 4) continue;
          const len = Math.hypot(pts[2] - pts[0], pts[3] - pts[1]), steps = Math.max(1, Math.ceil(len / 0.02));
          for (let q = 0; q <= steps; q++) {
            const i = Math.floor((pts[0] + (q / steps) * (pts[2] - pts[0]) - g0u) / CELL), j = Math.floor((pts[1] + (q / steps) * (pts[3] - pts[1]) - g0v) / CELL);
            if (i >= 0 && j >= 0 && i < nu && j < nv) hit[j * nu + i] = 1;
          }
        }
        for (let k = 0; k < hit.length; k++) {
          if (SECTIONS.includes(dy) && !hit[k]) solid[k] = 0;
          if (dy === RAIL_AT && !hit[k]) rail[k] = 0;
        }
      }
      // horizontal faces inside the slab box (1 m in from its edges): floor tops near the level, soffits under the next one
      const top = d.levels[li + 1].y - d.consts.slab;
      for (let t = 0; t < L.length; t += 9) {
        const ax = L[t + 3] - L[t], ay = L[t + 4] - L[t + 1], az = L[t + 5] - L[t + 2], bx = L[t + 6] - L[t], by = L[t + 7] - L[t + 1], bz = L[t + 8] - L[t + 2];
        const ny = az * bx - ax * bz, nl = Math.hypot(ay * bz - az * by, ny, ax * by - ay * bx);
        if (nl < 1e-6 || Math.abs(ny / nl) < 0.98) continue;
        const up = ny > 0;
        const cu = (L[t] + L[t + 3] + L[t + 6]) / 3, cy = (L[t + 1] + L[t + 4] + L[t + 7]) / 3, cv = (L[t + 2] + L[t + 5] + L[t + 8]) / 3;
        if (cu < u0 + 1 || cu > u1 - 1 || cv < v0 + 1 || cv > v1 - 1) continue;
        if (up && Math.abs(cy - base) < 0.25) check.floor.push(cy - base);
        if (!up && Math.abs(cy - top) < 0.25) check.soffit.push(cy - top);
      }
    }
    for (let k = 0; k < solid.length; k++) if (solid[k]) rail[k] = 0;
    const cm = (r) => r.map((x) => Math.round(x * 100));
    const rects = (m) => greedyRects({ u0: g0u, v0: g0v, nu, nv, a: m }, 1).map(cm);
    out[kind] = { solid: rects(solid), rail: rects(rail) };
  }
  const f = (a) => (a.length ? `${median(a).toFixed(3)} [${Math.min(...a).toFixed(3)}, ${Math.max(...a).toFixed(3)}] n=${a.length}` : 'none');
  console.log(id, 'typ solid', out.typ.solid.length, 'rail', out.typ.rail.length, 'conn solid', out.conn?.solid.length, '| up faces - level', f(check.floor), '| down faces - (next - slab)', f(check.soffit));
  return out;
}

await MeshoptDecoder.ready;
const towers = {};
for (let t = 1; t <= 7; t++) towers[`T${t}`] = await tower(`T${t}`);
writeFileSync(`${ROOT}tools/interior/glb_solids.json`, JSON.stringify({
  v: 1,
  note: 'Generated by tools/interior/glb_solids.mjs. Tower-local u,v rects in integer cm on the 0.1 m lattice: solid = GLB geometry at 0.5, 1.2 and 1.9 m on every sampled level of the plan; rail = at 0.5 m only.',
  towers,
}) + '\n');
