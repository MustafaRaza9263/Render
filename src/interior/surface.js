import * as THREE from 'three';

// PR-D: procedural PBR detail for the walk-mode finishes. The generated interior geometry has no UVs, so every map is
// projected from the object-space position along the dominant axis of the object-space normal (plan meshes are in
// tower-local metres; door and lift leaves in leaf-local metres, so the grain moves with the leaf). The textures are
// small tiling DataTextures, generated once on first use and shared by every material (about 6 MB with mipmaps).
// Also: the indoor environment map (an IBL probe for the interior materials) and the night state of the fixtures.

const N = 256;          // detail maps (normal / roughness)
const NB = 512;         // albedo maps (terrazzo, stone, wood, concrete)

// ---------- tileable value noise ----------
function hash2(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
/** Value noise with period P lattice cells (P integer), so the map tiles. */
function vnoise(x, y, P, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
  const m = (a) => ((a % P) + P) % P;
  const x0 = m(xi), x1 = m(xi + 1), y0 = m(yi), y1 = m(yi + 1);
  const a = hash2(x0, y0, s), b = hash2(x1, y0, s), c = hash2(x0, y1, s), d = hash2(x1, y1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
/** fBm in [0, 1] over the unit square (u, v in [0, 1)), base period P cells, tiles at 1. */
function fbm(u, v, P, oct, s, gain = 0.5) {
  let sum = 0, amp = 1, tot = 0, p = P;
  for (let o = 0; o < oct; o++) { sum += amp * vnoise(u * p, v * p, p, s + o * 17); tot += amp; amp *= gain; p *= 2; }
  return sum / tot;
}
function field(n, f) {
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = f(x / n, y / n, x, y);
  return h;
}
function tex(data, n, srgb) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
/** Tangent-space normal map from a height field (wraps at the edges). */
function normalTex(h, n, k) {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const L = h[y * n + ((x + n - 1) % n)], R = h[y * n + ((x + 1) % n)];
    const D = h[((y + n - 1) % n) * n + x], U = h[((y + 1) % n) * n + x];
    let nx = (L - R) * k, ny = (D - U) * k, nz = 1;
    const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il;
    const i = (y * n + x) * 4;
    d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  return tex(d, n, false);
}
/** Grey map: value v(i) in [0, 1] in R, G and B (roughness reads G). */
function greyTex(h, n, f, srgb = false) {
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const v = Math.max(0, Math.min(255, f(h[i], i) * 255)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  return tex(d, n, srgb);
}
function rgbTex(n, f) {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const c = f(x / n, y / n, x, y), i = (y * n + x) * 4;
    d[i] = Math.max(0, Math.min(255, c[0] * 255)); d[i + 1] = Math.max(0, Math.min(255, c[1] * 255)); d[i + 2] = Math.max(0, Math.min(255, c[2] * 255)); d[i + 3] = 255;
  }
  return tex(d, n, true);
}

let MAPS = null;
/** The shared detail maps, generated on first use. Albedo maps are multipliers around 1 (tinted by the material colour). */
export function detailMaps() {
  if (MAPS) return MAPS;
  // paint / plaster: fine orange-peel + a few trowel undulations; roughness varies gently
  const peel = field(N, (u, v) => fbm(u, v, 32, 3, 1) * 0.7 + fbm(u, v, 4, 3, 2) * 0.3);
  const rough = field(N, (u, v) => fbm(u, v, 3, 4, 3));
  // brushed metal: streaks along u
  const brush = field(N, (u, v) => fbm(u * 0.02, v, 128, 3, 4) * 0.8 + fbm(u, v, 16, 2, 5) * 0.2);
  // concrete: pores + soft stains
  const pores = field(NB, (u, v) => { const p = fbm(u, v, 96, 2, 6); return p > 0.74 ? -1 : 0; });
  const stain = field(NB, (u, v) => fbm(u, v, 3, 5, 7) * 0.7 + fbm(u, v, 24, 3, 8) * 0.3);
  const concHeight = new Float32Array(NB * NB);
  for (let i = 0; i < concHeight.length; i++) concHeight[i] = pores[i] * 0.6 + stain[i] * 0.4;
  MAPS = {
    paintN: normalTex(peel, N, 2.2),
    paintR: greyTex(rough, N, (h) => 0.82 + 0.18 * h),
    brushN: normalTex(brush, N, 3.5),
    brushR: greyTex(brush, N, (h) => 0.88 + 0.16 * h),
    // polished stone floors: very low-contrast roughness clouds (waxed / worn patches)
    polishR: greyTex(rough, N, (h) => 0.72 + 0.4 * h),
    concreteN: normalTex(concHeight, NB, 3.0),
    concrete: greyTex(stain, NB, (h, i) => (0.92 + 0.12 * h) * (pores[i] < 0 ? 0.95 : 1), true),
    // porcelain: faint clouding and a fine speckle
    speckle: rgbTex(N, (u, v) => { const c = 0.95 + 0.06 * fbm(u, v, 4, 4, 9) - (fbm(u, v, 160, 1, 10) > 0.86 ? 0.06 : 0); return [c, c, c * 0.995]; }),
    // limestone: soft mottling, fossil flecks and a faint bedding vein
    stone: rgbTex(N, (u, v) => {
      const m = fbm(u, v, 5, 5, 11), f = fbm(u, v, 64, 2, 12) > 0.8 ? 0.93 : 1;
      const vein = Math.pow(Math.abs(Math.sin((v * 3 + fbm(u, v, 3, 4, 13) * 1.6) * Math.PI * 2)), 18) * 0.06;
      const c = (0.9 + 0.12 * m) * f - vein; return [c, c * 0.985, c * 0.96];
    }),
    // terrazzo: white / grey / charcoal / warm chips in a pale matrix
    terrazzo: rgbTex(NB, (u, v) => {
      const cell = (P, s) => { const x = u * P, y = v * P, xi = Math.floor(x), yi = Math.floor(y); let best = 9, id = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = xi + i, cy = yi + j, w = ((cx % P) + P) % P, q = ((cy % P) + P) % P;
          const px = cx + hash2(w, q, s), py = cy + hash2(w, q, s + 1), dd = Math.hypot(x - px, y - py) * (0.7 + 0.6 * hash2(w, q, s + 2)); if (dd < best) { best = dd; id = hash2(w, q, s + 3); } }
        return [best, id]; };
      const base = 0.88 + 0.05 * fbm(u, v, 6, 3, 14);
      let c = [base, base * 0.99, base * 0.97];
      for (const [P, s, r] of [[16, 20, 0.2], [40, 30, 0.2], [90, 40, 0.22]]) {
        const [dd, id] = cell(P, s);
        if (dd < r) c = id < 0.45 ? [0.97, 0.97, 0.96] : id < 0.72 ? [0.66, 0.66, 0.67] : id < 0.86 ? [0.34, 0.34, 0.36] : [0.78, 0.66, 0.56];
      }
      return c;
    }),
    // wood: straight grain along v (vertical on doors), growth rings warped by noise, fine pores
    wood: rgbTex(NB, (u, v) => {
      const w = fbm(u, v, 2, 4, 15) * 1.8 + fbm(u, v * 0.25, 8, 2, 16) * 0.3;
      const ring = 0.5 + 0.5 * Math.sin((u * 22 + w * 0.5) * Math.PI * 2);
      const streak = fbm(u, v, 64, 3, 19);   // fine straight figure (period 64 across, stretched along the grain below)
      const pore = vnoise(u * 256, v * 8, 256, 17) > 0.8 ? 0.9 : 1;
      const c = (0.82 + 0.12 * Math.pow(ring, 3) + 0.1 * (streak - 0.5)) * pore * (0.95 + 0.07 * fbm(u, v, 3, 2, 18));
      return [c, c * 0.97, c * 0.93];
    }),
  };
  const wh = field(NB, (u, v) => { const w = fbm(u, v, 2, 4, 15) * 1.8 + fbm(u, v * 0.25, 8, 2, 16) * 0.3; return 0.5 + 0.5 * Math.sin((u * 22 + w * 0.5) * Math.PI * 2); });
  MAPS.woodN = normalTex(wh, NB, 1.2);
  return MAPS;
}

/** Approximate GPU bytes of the detail maps (RGBA8 + mips). */
export function detailBytes() {
  if (!MAPS) return 0;
  let b = 0;
  for (const t of Object.values(MAPS)) b += t.image.width * t.image.height * 4 * 4 / 3;
  return Math.round(b);
}

/**
 * Patch `mat` so its map / normalMap / roughnessMap / bumpMap are sampled from the object-space position (metres) along
 * the dominant normal axis. o = { map, nor, rough } repeat sizes in metres. Chains an existing onBeforeCompile.
 */
export function detail(mat, o = {}) {
  const sm = (o.map || 1).toFixed(3), sn = (o.nor || 1).toFixed(3), sr = (o.rough || 1).toFixed(3);
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        // horizontal faces: plan xz; vertical and sloped faces: along the face (horizontal tangent, distance up the
        // slope), so walls at any angle and stair soffits never stretch the maps
        vec2 _duv;
        if (abs(normal.y) > 0.7) _duv = position.xz;
        else {
          float _l = max(length(normal.xz), 0.3);
          vec2 _t = normal.xz / _l;
          _duv = vec2(dot(position.xz, vec2(-_t.y, _t.x)), position.y / _l);
        }
        #ifdef USE_MAP
          vMapUv = _duv / ${sm};
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = _duv / ${sn};
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = _duv / ${sr};
        #endif
      }`);
  };
  const key = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => `dtl${sm}/${sn}/${sr}|${key()}`;
  return mat;
}

// ---------- indoor environment (IBL) ----------
const ENV = { tex: null, mats: new Map(), k: 0.85 };
/** Register an interior material for the indoor environment map, with its own intensity. */
export function useEnv(mat, intensity = 1) {
  ENV.mats.set(mat, intensity);
  if (ENV.tex) { mat.envMap = ENV.tex; mat.envMapIntensity = intensity * ENV.k; }
  return mat;
}
export function dropEnv(mat) { ENV.mats.delete(mat); }
export function setInteriorEnv(tex) {
  ENV.tex = tex;
  for (const [m, i] of ENV.mats) { m.envMap = tex; m.envMapIntensity = i * ENV.k; m.needsUpdate = true; }
}
/** Scale every interior env intensity (night: lower, the fixtures light the rooms). */
export function setEnvScale(k) {
  ENV.k = k;
  for (const [m, i] of ENV.mats) m.envMapIntensity = i * k;
}

// ---------- night state of interior fixtures ----------
const NIGHT = { n: 0, fns: new Set() };
/** fn(n) runs now and whenever the night level changes (0 day .. 1 night). */
export function onNight(fn) { NIGHT.fns.add(fn); fn(NIGHT.n); return () => NIGHT.fns.delete(fn); }
export function setNight(n) {
  if (Math.abs(n - NIGHT.n) < 1e-3) return false;
  NIGHT.n = n;
  for (const f of NIGHT.fns) f(n);
  return true;
}
export const nightLevel = () => NIGHT.n;
