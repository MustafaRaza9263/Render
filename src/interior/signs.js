import * as THREE from 'three';
import { useEnv, dropEnv, onNight, nightLevel } from './surface.js';

// PR-D: lit EXIT signs and the backlit tower letters glow brighter at night
const LIVE = new Set();
const glowAt = (n) => 1.4 + 1.6 * n;
onNight((n) => { for (const m of LIVE) m.emissiveIntensity = glowAt(n); });

// PR-6 physical signs: the faces of the sign records hall.js places (flat plaques, lift lobby floor signs, stair landing
// signs, EXIT signs, extinguisher labels, tower name panels, bridge signs). Their plates / housings are real geometry in the
// plan meshes (hall.js); the faces are quads a few mm in front, textured from one canvas atlas per shown level, because
// the text depends on the level (floor number). Per level: a colour canvas (sRGB), an aux canvas (R = height for the
// bump map, so engraved / raised letters catch the light; G = roughness; B = metalness) and a glow canvas (emissive: lit
// EXIT signs and the backlit tower letters). Built only for the levels a tower shows, cached for a few, then disposed.

const PX = { plaque: 900, floor: 460, stair: 560, exit: 700, fire: 600, tower: 260, bridge: 420 };   // pixels per metre
const ATLAS_W = 1024, ATLAS_MAX = 2048;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const CACHE = 5;

const pad2 = (n) => String(n).padStart(2, '0');
/** Floor words for level n: { num: '14', two: '14', word: 'FLOOR 14' }. */
function floorWords(n) {
  if (n === 'G') return { num: 'G', two: 'G', word: 'GROUND' };
  if (n === 'B1' || n === 'B2') return { num: n, two: n, word: `BASEMENT ${n[1]}` };
  if (n === 20) return { num: '20', two: '20', word: 'FLOOR 20 · CONNECT' };
  return { num: String(n), two: pad2(n), word: `FLOOR ${n}` };
}
/** '0701–0703', '0705, 0708' */
function rangeText(two, nos) {
  const runs = [];
  for (const x of nos) { const r = runs[runs.length - 1]; if (r && x === r[1] + 1) r[1] = x; else runs.push([x, x]); }
  return runs.map(([a, b]) => (a === b ? `${two}${pad2(a)}` : b === a + 1 ? `${two}${pad2(a)}, ${two}${pad2(b)}` : `${two}${pad2(a)}–${two}${pad2(b)}`)).join(', ');
}

// deterministic noise for brushed metal / stone
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** Fit text into width w: shrink the font from size px. */
function fitFont(ctx, text, weight, size, w) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > 6 && ctx.measureText(text).width > w) { s -= 1; ctx.font = `${weight} ${s}px ${FONT}`; }
  return s;
}

/**
 * Draw sign `d` for level n into the three contexts at the atlas rect (x, y, w, h) px.
 * c = colour, a = aux (R height, G roughness, B metalness), g = glow.
 */
function drawSign(d, n, c, a, g, x, y, w, h) {
  const F = floorWords(n);
  const fillAll = (ctx, style) => { ctx.fillStyle = style; ctx.fillRect(x, y, w, h); };
  const aux = (hgt, rough, metal) => `rgb(${Math.round(hgt * 255)},${Math.round(rough * 255)},${Math.round(metal * 255)})`;
  const text = (ctx, s, cx, cy, weight, size, maxW, align = 'center') => {
    fitFont(ctx, s, weight, size, maxW);
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillText(s, cx, cy);
  };
  // write a text into colour (fill), aux (height/rough/metal) and optionally glow, in one go
  const ink = (s, cx, cy, weight, size, maxW, col, auxStyle, glow = null, align = 'center') => {
    c.fillStyle = col; text(c, s, cx, cy, weight, size, maxW, align);
    a.fillStyle = auxStyle; text(a, s, cx, cy, weight, size, maxW, align);
    if (glow) { g.fillStyle = glow; text(g, s, cx, cy, weight, size, maxW, align); }
  };
  c.save(); a.save(); g.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  a.beginPath(); a.rect(x, y, w, h); a.clip();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  fillAll(g, '#000');
  const R = rng((x * 73856093) ^ (y * 19349663));
  if (d.kind === 'plaque') {
    // brushed stainless: fine horizontal streaks, bevelled edge, engraved digits and tower name
    fillAll(c, '#b9bcbf');
    for (let i = 0; i < h; i += 1) { c.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '60,64,68'},${0.05 + R() * 0.08})`; c.fillRect(x, y + i, w, 1); }
    fillAll(a, aux(0.75, 0.32, 0.9));
    a.strokeStyle = aux(0.55, 0.3, 0.9); a.lineWidth = Math.max(2, h * 0.05); a.strokeRect(x + a.lineWidth / 2, y + a.lineWidth / 2, w - a.lineWidth, h - a.lineWidth);
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2; c.strokeRect(x + 2, y + 2, w - 4, h - 4);
    const num = `${F.two}${pad2(d.flat)}`;
    ink(num, x + w / 2, y + h * 0.42, '700', h * 0.62, w * 0.86, '#2b2d30', aux(0.2, 0.75, 0.25));
    ink(d.name.toUpperCase(), x + w / 2, y + h * 0.83, '600', h * 0.17, w * 0.8, '#3a3d41', aux(0.35, 0.7, 0.3));
  } else if (d.kind === 'floor') {
    // satin charcoal panel with raised white characters: big floor number, FLOOR n, tower name, flat directions
    fillAll(c, '#262a2e'); fillAll(a, aux(0.45, 0.55, 0.15));
    const top = d.dirs.length ? h * 0.62 : h;
    ink(F.num, x + w * 0.27, y + top * 0.5, '700', top * 0.78, w * 0.44, '#f3efe6', aux(0.85, 0.4, 0.1));
    ink(F.word, x + w * 0.58, y + top * 0.4, '700', top * 0.17, w * 0.4, '#f3efe6', aux(0.8, 0.4, 0.1), null, 'left');
    ink(d.name.toUpperCase(), x + w * 0.58, y + top * 0.64, '500', top * 0.14, w * 0.4, '#c9b48a', aux(0.8, 0.35, 0.6), null, 'left');
    c.fillStyle = '#c9b48a'; c.fillRect(x + w * 0.56, y + top * 0.22, 3, top * 0.56);
    if (d.dirs.length) {
      c.fillStyle = '#3a3f44'; c.fillRect(x + w * 0.05, y + top, w * 0.9, 2);
      const rows = d.dirs.length, rh = (h - top) / rows;
      d.dirs.forEach((r, i) => {
        const cy = y + top + rh * (i + 0.5);
        const left = r.arrow === '←';
        ink(r.arrow, left ? x + w * 0.09 : x + w * 0.91, cy, '700', rh * 0.7, w * 0.1, '#f3efe6', aux(0.85, 0.4, 0.1));
        ink(rangeText(F.two, r.nos), x + w / 2, cy, '600', rh * 0.5, w * 0.72, '#f3efe6', aux(0.8, 0.4, 0.1));
      });
    }
  } else if (d.kind === 'stair') {
    // white enamel stair identification sign: big number, FLOOR n, stair, tower
    fillAll(c, '#f2f0ea'); fillAll(a, aux(0.6, 0.25, 0.05));
    c.fillStyle = '#1d6b45'; c.fillRect(x, y, w, h * 0.16);
    ink(d.stair, x + w / 2, y + h * 0.08, '700', h * 0.09, w * 0.9, '#ffffff', aux(0.62, 0.25, 0.05));
    ink(F.num, x + w / 2, y + h * 0.43, '800', h * 0.42, w * 0.9, '#1b1c1e', aux(0.75, 0.35, 0.05));
    ink(F.word, x + w / 2, y + h * 0.7, '700', h * 0.075, w * 0.9, '#1b1c1e', aux(0.7, 0.35, 0.05));
    ink(d.name.toUpperCase(), x + w / 2, y + h * 0.8, '500', h * 0.065, w * 0.9, '#55585c', aux(0.7, 0.35, 0.05));
    ink(n === 'G' ? 'EXIT HERE' : 'EXIT ↓ G', x + w / 2, y + h * 0.91, '700', h * 0.07, w * 0.9, '#1d6b45', aux(0.7, 0.35, 0.05));
  } else if (d.kind === 'exit') {
    // lit EXIT box face: green, white running figure and letters
    fillAll(c, '#1e8a4c'); fillAll(a, aux(0.5, 0.2, 0)); fillAll(g, '#0b5a2c');
    const s = h * 0.36, fx = x + w * 0.2, fy = y + h * 0.5;
    const man = (ctx) => {
      ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = s * 0.28;
      ctx.beginPath(); ctx.arc(fx + s * 0.25, fy - s * 0.85, s * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(fx + s * 0.15, fy - s * 0.55); ctx.lineTo(fx - s * 0.1, fy + s * 0.15);
      ctx.moveTo(fx - s * 0.1, fy + s * 0.15); ctx.lineTo(fx + s * 0.35, fy + s * 0.85);
      ctx.moveTo(fx - s * 0.1, fy + s * 0.15); ctx.lineTo(fx - s * 0.6, fy + s * 0.75);
      ctx.moveTo(fx + s * 0.05, fy - s * 0.35); ctx.lineTo(fx + s * 0.6, fy - s * 0.1);
      ctx.moveTo(fx + s * 0.05, fy - s * 0.35); ctx.lineTo(fx - s * 0.5, fy - s * 0.35);
      ctx.stroke(); ctx.restore();
    };
    c.fillStyle = '#ffffff'; c.strokeStyle = '#ffffff'; man(c);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#ffffff'; man(g);
    ink('EXIT', x + w * 0.62, y + h * 0.53, '800', h * 0.62, w * 0.55, '#ffffff', aux(0.55, 0.2, 0), '#ffffff');
  } else if (d.kind === 'fire') {
    fillAll(c, '#c62a20'); fillAll(a, aux(0.5, 0.3, 0));
    ink('FIRE EXTINGUISHER', x + w / 2, y + h * 0.5, '700', h * 0.38, w * 0.9, '#ffffff', aux(0.55, 0.3, 0));
  } else if (d.kind === 'tower') {
    // backlit dark stone: veined background, raised letters that glow warm white from behind
    fillAll(c, '#34302b'); fillAll(a, aux(0.4, 0.3, 0));
    for (let i = 0; i < 26; i++) {
      c.strokeStyle = `rgba(${R() < 0.6 ? '120,110,96' : '20,18,16'},${0.12 + R() * 0.2})`; c.lineWidth = 1 + R() * 3;
      c.beginPath(); c.moveTo(x + R() * w, y); c.bezierCurveTo(x + R() * w, y + h * 0.3, x + R() * w, y + h * 0.7, x + R() * w, y + h); c.stroke();
    }
    const big = d.name.toUpperCase().split('').join(String.fromCharCode(8202));
    g.shadowColor = '#ffd9a0'; g.shadowBlur = h * 0.08;
    ink(big, x + w / 2, y + h * 0.42, '300', h * 0.48, w * 0.9, '#f6efe2', aux(0.9, 0.35, 0.2), '#ffe7c4');
    g.shadowBlur = 0;
    ink(d.small, x + w / 2, y + h * 0.8, '500', h * 0.12, w * 0.6, '#c9b48a', aux(0.8, 0.3, 0.7), '#5a4a30');
  } else if (d.kind === 'bridge') {
    fillAll(c, '#23272b'); fillAll(a, aux(0.45, 0.5, 0.2));
    c.fillStyle = '#c9b48a'; c.fillRect(x, y + h - 4, w, 4);
    if (d.arrow) {
      ink(d.arrow, x + w * 0.08, y + h * 0.5, '700', h * 0.7, w * 0.12, '#f3efe6', aux(0.85, 0.4, 0.1), '#30302c');
      ink(d.text.toUpperCase(), x + w * 0.55, y + h * 0.5, '700', h * 0.42, w * 0.8, '#f3efe6', aux(0.85, 0.4, 0.1), '#30302c');
    } else {
      ink(d.text.toUpperCase(), x + w / 2, y + h * 0.4, '700', h * 0.42, w * 0.9, '#f3efe6', aux(0.85, 0.4, 0.1), '#30302c');
      ink(d.sub.toUpperCase(), x + w / 2, y + h * 0.78, '500', h * 0.2, w * 0.9, '#c9b48a', aux(0.8, 0.4, 0.6));
    }
  }
  c.restore(); a.restore(); g.restore();
}

/** Shelf-pack the signs; returns { W, H, rects: [[x, y, w, h]] } or null when they do not fit at scale k. */
function pack(defs, k) {
  const sz = defs.map((d) => [Math.ceil(d.w * PX[d.kind] * k), Math.ceil(d.h * PX[d.kind] * k)]);
  const order = sz.map((_, i) => i).sort((p, q) => sz[q][1] - sz[p][1]);
  const rects = new Array(defs.length);
  let x = 0, y = 0, row = 0;
  for (const i of order) {
    const [w, h] = sz[i];
    if (w + 2 > ATLAS_W) return null;
    if (x + w + 2 > ATLAS_W) { x = 0; y += row + 2; row = 0; }
    rects[i] = [x + 1, y + 1, w, h];
    x += w + 2; row = Math.max(row, h);
  }
  const H = Math.max(64, 2 ** Math.ceil(Math.log2(y + row + 2)));
  return H > ATLAS_MAX ? null : { W: ATLAS_W, H, rects };
}

function canvas(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  return cv;
}

/** One level's sign faces: a Mesh at level height y (tower-local), or null when the plan has no signs. */
export function levelSignMesh(defs, n, y, name) {
  if (!defs.length) return null;
  let P = null;
  for (let k = 1; !P && k > 0.2; k *= 0.8) P = pack(defs, k);
  if (!P) return null;
  const cc = canvas(P.W, P.H), ac = canvas(P.W, P.H), gc = canvas(P.W, P.H);
  const c = cc.getContext('2d'), a = ac.getContext('2d'), g = gc.getContext('2d');
  c.fillStyle = '#808080'; c.fillRect(0, 0, P.W, P.H);
  a.fillStyle = '#80ff00'; a.fillRect(0, 0, P.W, P.H);
  g.fillStyle = '#000'; g.fillRect(0, 0, P.W, P.H);
  const pos = [], nor = [], uv = [];
  defs.forEach((d, i) => {
    const [x, yy, w, h] = P.rects[i];
    drawSign(d, n, c, a, g, x, yy, w, h);
    // quad: right r = (n.v, -n.u) for a viewer facing the sign
    const r = [d.n[1], -d.n[0]];
    const hw = d.w / 2, hh = d.h / 2;
    const corner = (sx, sy) => [d.u + r[0] * sx, d.y + sy, d.v + r[1] * sx];
    const bl = corner(-hw, -hh), br = corner(hw, -hh), tr = corner(hw, hh), tl = corner(-hw, hh);
    const u0 = x / P.W, u1 = (x + w) / P.W, vt = 1 - yy / P.H, vb = 1 - (yy + h) / P.H;
    for (const [p, t] of [[bl, [u0, vb]], [br, [u1, vb]], [tr, [u1, vt]], [bl, [u0, vb]], [tr, [u1, vt]], [tl, [u0, vt]]]) {
      pos.push(...p); nor.push(d.n[0], 0, d.n[1]); uv.push(...t);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  const tex = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const map = tex(cc, true), auxT = tex(ac, false), glow = tex(gc, true);
  const mat = new THREE.MeshStandardMaterial({
    name: 'in_sign', map, roughnessMap: auxT, metalnessMap: auxT, bumpMap: auxT, bumpScale: 3, roughness: 1, metalness: 1,
    emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: glowAt(nightLevel()), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  useEnv(mat, 0.9);
  LIVE.add(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `${name}_signs`;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  mesh.userData.atlas = [P.W, P.H];
  return mesh;
}

/** Cache of sign meshes per level index for one plan. */
export class PlanSigns {
  constructor(defs, group, name) {
    this.defs = defs;
    this.group = group;
    this.name = name;
    this.cache = new Map();   // li -> Mesh | null
  }

  /** Show the sign faces of the levels [{ li, n, y }]; build missing ones, hide others, keep at most CACHE. */
  show(levels) {
    if (!this.defs.length) return false;
    const want = new Set(levels.map((l) => l.li));
    for (const l of levels) {
      if (this.cache.has(l.li)) { const m = this.cache.get(l.li); this.cache.delete(l.li); this.cache.set(l.li, m); continue; }
      const m = levelSignMesh(this.defs, l.n, l.y, `${this.name}_${l.n}`);
      if (m) this.group.add(m);
      this.cache.set(l.li, m);
    }
    for (const [li, m] of this.cache) if (m) m.visible = want.has(li);
    while (this.cache.size > CACHE) {
      const [li, m] = this.cache.entries().next().value;
      if (want.has(li)) break;
      this.cache.delete(li);
      if (m) disposeMesh(m);
    }
    return true;
  }

  dispose() {
    for (const m of this.cache.values()) if (m) disposeMesh(m);
    this.cache.clear();
  }
}

function disposeMesh(m) {
  m.removeFromParent();
  m.geometry.dispose();
  const mt = m.material;
  for (const k of ['map', 'roughnessMap', 'emissiveMap']) if (mt[k]) mt[k].dispose();
  LIVE.delete(mt);
  dropEnv(mt);
  mt.dispose();
}
