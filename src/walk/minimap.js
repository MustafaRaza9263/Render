import { COMPOUND_POLY, TOWER_HULLS, NORTH, EAST } from '../data/walk_data.js';

// Round north-up minimap. The site is painted once into an offscreen canvas
// (one pixel per 0.5 m ground cell); each draw is a single transformed drawImage.

const SCALE = 1.25; // CSS px per metre

export class Minimap {
  constructor(ground, canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grid = ground.grid;
    this.base = paintBase(ground);
    this.size = 0;
    this.dpr = 1;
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

  draw(x, z, yaw) {
    this.resize();
    const key = `${x.toFixed(2)},${z.toFixed(2)},${yaw.toFixed(3)}`;
    if (key === this.last) return;
    this.last = key;
    const c = this.ctx;
    const g = this.grid;
    const R = (this.size / 2) * this.dpr;
    const S = SCALE * this.dpr;
    const [ex, ez] = EAST;
    const [nx, nz] = NORTH;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.save();
    c.beginPath();
    c.arc(R, R, R, 0, Math.PI * 2);
    c.clip();
    // screen = R + S * [east; -north] . (world - player); image pixel (u, v) is world (x0 + u*cell, z0 + v*cell)
    const ox = g.x0 - x;
    const oz = g.z0 - z;
    c.setTransform(
      S * ex * g.cell, -S * nx * g.cell,
      S * ez * g.cell, -S * nz * g.cell,
      R + S * (ex * ox + ez * oz), R - S * (nx * ox + nz * oz),
    );
    c.drawImage(this.base, 0, 0);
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
