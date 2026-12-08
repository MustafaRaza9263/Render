import { COMPOUND_POLY, TOWER_HULLS, NORTH, EAST } from '../data/walk_data.js';
import { OPEN, PASSAGE, APRON, SHAFT } from '../interior/raster.js';

// Round north-up minimap. The site is painted once into an offscreen canvas
// (one pixel per 0.5 m ground cell); each draw is a single transformed drawImage.
// Inside a tower it shows that level's plan (lifts, walls, stair shafts) instead, and on a podium deck the
// walkable part of that deck.

const SCALE = 1.25;   // CSS px per metre outside
const SCALE_IN = 3.2; // CSS px per metre inside a tower or on a deck

export class Minimap {
  constructor(ground, canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grid = ground.grid;
    this.base = paintBase(ground);
    this.size = 0;
    this.dpr = 1;
    this.last = '';
    this.pod = null;
    this.podGround = null;
    this.podBand = null;
    this.podBandKey = '';
    this.plans = new Map(); // `${towerId}:${kind}` -> canvas
  }

  setPodium(p) {
    this.pod = p;
    this.podGround = paintPodium(p, -1, 2.5);
    this.podBandKey = '';
    this.last = '';
  }

  resize() {
    const size = this.canvas.clientWidth || 128;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (size === this.size && dpr === this.dpr) return;
    this.size = size;
    this.dpr = dpr;
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.last = '';
  }

  draw(x, z, yaw, level = null) {
    this.resize();
    const lk = level ? (level.ti ? `${level.ti.id}:${level.k}` : `h${Math.round(level.h)}`) : '';
    const key = `${x.toFixed(2)},${z.toFixed(2)},${yaw.toFixed(3)},${lk}`;
    if (key === this.last) return;
    this.last = key;
    const c = this.ctx;
    const g = this.grid;
    const R = (this.size / 2) * this.dpr;
    const inside = !!(level && (level.ti || level.h > 2.5));
    const S = (inside ? SCALE_IN : SCALE) * this.dpr;
    const [ex, ez] = EAST;
    const [nx, nz] = NORTH;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.save();
    c.beginPath();
    c.arc(R, R, R, 0, Math.PI * 2);
    c.clip();
    // affine map for an image whose pixel (i, j) is web (X0 + i*dxi + j*dxj, Z0 + i*dzi + j*dzj)
    const put = (img, X0, Z0, dxi, dzi, dxj, dzj) => {
      const ox = X0 - x, oz = Z0 - z;
      c.setTransform(
        S * (ex * dxi + ez * dzi), -S * (nx * dxi + nz * dzi),
        S * (ex * dxj + ez * dzj), -S * (nx * dxj + nz * dzj),
        R + S * (ex * ox + ez * oz), R - S * (nx * ox + nz * oz),
      );
      c.drawImage(img, 0, 0);
    };
    const p = this.pod;
    if (level && level.ti) {
      const ti = level.ti;
      const kind = ti.data.levels[level.k].plan;
      const plan = kind && ti.plans[kind];
      if (plan && plan.grid) {
        const pk = `${ti.id}:${kind}`;
        let img = this.plans.get(pk);
        if (!img) { img = paintPlan(plan.grid); this.plans.set(pk, img); }
        const fr = ti.data.frame, a = (fr.a * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), gr = plan.grid, cs = 0.1;
        put(img, fr.cx + gr.u0 * ca - gr.v0 * sa, fr.cz + gr.u0 * sa + gr.v0 * ca, cs * ca, cs * sa, -cs * sa, cs * ca);
      }
    } else if (inside && p) {
      const bk = String(Math.round(level.h * 2));
      if (bk !== this.podBandKey) { this.podBandKey = bk; this.podBand = paintPodium(p, level.h - 1.6, level.h + 1.6); }
      put(this.podBand, p.x0, p.z0, p.cell, 0, 0, p.cell);
    } else {
      put(this.base, g.x0, g.z0, g.cell, 0, 0, g.cell);
      if (p && this.podGround) put(this.podGround, p.x0, p.z0, p.cell, 0, 0, p.cell);
    }
    c.restore();
    // heading arrow, clockwise from screen-up
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const ang = Math.atan2(fx * ex + fz * ez, fx * nx + fz * nz);
    c.setTransform(this.dpr, 0, 0, this.dpr, R, R);
    c.rotate(ang);
    c.beginPath();
    c.moveTo(0, -9);
    c.lineTo(6.5, 7);
    c.lineTo(0, 3.5);
    c.lineTo(-6.5, 7);
    c.closePath();
    c.fillStyle = '#d8b86a';
    c.shadowColor = 'rgba(0,0,0,.5)';
    c.shadowBlur = 4;
    c.fill();
    c.shadowBlur = 0;
  }
}

function paintBase(ground) {
  const g = ground.grid;
  const canvas = document.createElement('canvas');
  canvas.width = g.nx;
  canvas.height = g.nz;
  const c = canvas.getContext('2d');
  const img = c.createImageData(g.nx, g.nz);
  const px = img.data;
  for (let i = 0; i < g.nx * g.nz; i++) {
    const inside = (ground.flags[i] & ground.INSIDE) !== 0;
    const open = ground.height[i] !== ground.BLOCKED;
    let a = 0;
    let r = 255, gg = 255, b = 255;
    if (open && inside) a = 150;
    else if (open) a = 60;
    else if (inside) { r = 216; gg = 184; b = 106; a = 70; }
    const o = i * 4;
    px[o] = r; px[o + 1] = gg; px[o + 2] = b; px[o + 3] = a;
  }
  c.putImageData(img, 0, 0);
  const tx = (x) => (x - g.x0) / g.cell;
  const tz = (z) => (z - g.z0) / g.cell;
  c.fillStyle = 'rgba(216,184,106,.92)';
  for (const { pts } of Object.values(TOWER_HULLS)) {
    c.beginPath();
    pts.forEach(([x, z], i) => (i ? c.lineTo(tx(x), tz(z)) : c.moveTo(tx(x), tz(z))));
    c.closePath();
    c.fill();
  }
  c.strokeStyle = 'rgba(255,255,255,.7)';
  c.lineWidth = 1.5;
  c.beginPath();
  COMPOUND_POLY.forEach(([x, z], i) => (i ? c.lineTo(tx(x), tz(z)) : c.moveTo(tx(x), tz(z))));
  c.closePath();
  c.stroke();
  return canvas;
}

/** One pixel per 0.1 m plan cell: floor light, walls dark, stair shafts gold. */
function paintPlan(g) {
  const canvas = document.createElement('canvas');
  canvas.width = g.nu;
  canvas.height = g.nv;
  const c = canvas.getContext('2d');
  const img = c.createImageData(g.nu, g.nv);
  const px = img.data;
  for (let i = 0; i < g.nu * g.nv; i++) {
    const v = g.a[i];
    const o = i * 4;
    if (v === OPEN || v === PASSAGE) { px[o] = 255; px[o + 1] = 255; px[o + 2] = 255; px[o + 3] = 170; }
    else if (v === SHAFT) { px[o] = 216; px[o + 1] = 184; px[o + 2] = 106; px[o + 3] = 210; }
    else if (v === APRON) { px[o] = 255; px[o + 1] = 255; px[o + 2] = 255; px[o + 3] = 90; }
    else { px[o] = 24; px[o + 1] = 24; px[o + 2] = 26; px[o + 3] = 120; }
  }
  c.putImageData(img, 0, 0);
  return canvas;
}

/** One pixel per podium cell that has a walkable layer between h0 and h1. */
function paintPodium(p, h0, h1) {
  const canvas = document.createElement('canvas');
  canvas.width = p.nx;
  canvas.height = p.nz;
  const c = canvas.getContext('2d');
  const img = c.createImageData(p.nx, p.nz);
  const px = img.data;
  for (let i = 0; i < p.nx * p.nz; i++) {
    for (let k = p.start[i]; k < p.start[i + 1]; k++) {
      if (p.h[k] < h0 || p.h[k] > h1) continue;
      const o = i * 4;
      px[o] = 255; px[o + 1] = 255; px[o + 2] = 255; px[o + 3] = h1 - h0 > 3 ? 150 : 140;
      break;
    }
  }
  c.putImageData(img, 0, 0);
  return canvas;
}
