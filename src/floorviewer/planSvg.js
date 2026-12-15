// Crisp SVG floor plan of a tower's typical (or Connect) floor from the interior JSON plan (tower-local cm, v runs down
// the plan like the screen: u -> x, v -> y). Layers, bottom to top: floor plate, flats (per-type fill, interactive),
// lifts, walls, columns, windows, door leaves and swings, flat numbers, optional room names.

const f = (a) => a.map((x) => Math.round(x)).join(' ');
function poly(flat) {
  let d = 'M' + flat[0] + ' ' + flat[1];
  for (let i = 2; i < flat.length; i += 2) d += 'L' + flat[i] + ' ' + flat[i + 1];
  return d + 'Z';
}
function ringPath(ring) {
  let d = '';
  ring.forEach(([x, y], i) => { d += (i ? 'L' : 'M') + x + ' ' + y; });
  return d + 'Z';
}

/** Visual centre of the largest part of a flat region: grid search for the point furthest from its edges. */
function labelPoint(rings) {
  let best = rings[0], ba = -1;
  for (const r of rings) {
    let a = 0;
    for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
    if (Math.abs(a) > ba) { ba = Math.abs(a); best = r; }
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of best) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const inside = (x, y) => { let c = false; for (let i = 0, j = best.length - 1; i < best.length; j = i++) { const a = best[i], b = best[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const dist = (x, y) => { let m = Infinity; for (let i = 0; i < best.length; i++) { const a = best[i], b = best[(i + 1) % best.length]; const dx = b[0] - a[0], dy = b[1] - a[1]; const l2 = dx * dx + dy * dy || 1; let t = ((x - a[0]) * dx + (y - a[1]) * dy) / l2; t = Math.max(0, Math.min(1, t)); m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return m; };
  const step = Math.max(40, Math.min(x1 - x0, y1 - y0) / 24);
  let bx = (x0 + x1) / 2, by = (y0 + y1) / 2, bd = -1;
  for (let x = x0; x <= x1; x += step) for (let y = y0; y <= y1; y += step) { if (!inside(x, y)) continue; const d = dist(x, y); if (d > bd) { bd = d; bx = x; by = y; } }
  return [Math.round(bx), Math.round(by)];
}

function leafSvg(door, leaf) {
  if (!leaf) return '';
  const [ua, va, ub, vb] = door;
  const [hinge, side, type, open] = leaf;
  const L = Math.hypot(ub - ua, vb - va);
  if (L < 30) return '';
  const nx = (-(vb - va) / L) * side, ny = ((ub - ua) / L) * side;
  const one = (hx, hy, dx, dy, len) => {
    const th = (open * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
    const cx = hx + dx * len, cy = hy + dy * len;                       // closed leaf end
    const ox = hx + (dx * c + nx * s) * len, oy = hy + (dy * c + ny * s) * len; // open leaf end
    const sweep = dx * ny - dy * nx > 0 ? 1 : 0;
    return '<path class="arc" d="M' + f([cx, cy]) + 'A' + Math.round(len) + ' ' + Math.round(len) + ' 0 0 ' + sweep + ' ' + f([ox, oy]) + '"/><path class="leaf" d="M' + Math.round(hx) + ' ' + Math.round(hy) + 'L' + Math.round(ox) + ' ' + Math.round(oy) + '"/>';
  };
  const ux = (ub - ua) / L, uy = (vb - va) / L;
  if (type === 'slide') return '<path class="leaf slide" d="M' + f([ua, va]) + 'L' + f([ub, vb]) + '"/>';
  if (hinge === 2) return one(ua, va, ux, uy, L / 2) + one(ub, vb, -ux, -uy, L / 2);
  if (hinge === 1) return one(ub, vb, -ux, -uy, L);
  return one(ua, va, ux, uy, L);
}

/**
 * data: interior Tn.json; tm: map.json tower; kind 'typ' | 'conn'.
 * Returns { svg, vb: [x, y, w, h], flats: [{no, type, cx, cy}] }.
 */
export function buildPlan(data, tm, kind) {
  const plan = data.plans[kind];
  const slab = data.slab;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < slab.length; i += 2) { x0 = Math.min(x0, slab[i]); x1 = Math.max(x1, slab[i]); y0 = Math.min(y0, slab[i + 1]); y1 = Math.max(y1, slab[i + 1]); }
  const pad = 140;
  const vb = [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2];
  let s = '<svg class="fv-svg" xmlns="http://www.w3.org/2000/svg" viewBox="' + vb.join(' ') + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + tm.name + ' floor plan">';
  s += '<path class="plate" d="' + poly(slab) + '"/>';
  const flats = [];
  if (kind === 'typ') {
    s += '<g class="flats">';
    for (const fl of tm.flats) {
      const [cx, cy] = labelPoint(fl.poly);
      flats.push({ no: fl.no, type: fl.type, cx, cy });
      s += '<path class="flat" data-no="' + fl.no + '" data-t="' + fl.type + '" d="' + fl.poly.map(ringPath).join('') + '"/>';
    }
    s += '</g>';
  }
  s += '<g class="lifts">' + (plan.lifts || []).map((l) => '<rect x="' + Math.min(l[0], l[2]) + '" y="' + Math.min(l[1], l[3]) + '" width="' + Math.abs(l[2] - l[0]) + '" height="' + Math.abs(l[3] - l[1]) + '"/>').join('') + '</g>';
  s += '<path class="walls" fill-rule="nonzero" d="' + (plan.walls || []).map(poly).join('') + '"/>';
  s += '<g class="cols">' + (plan.cols || []).map((c) => '<rect x="' + Math.min(c[0], c[2]) + '" y="' + Math.min(c[1], c[3]) + '" width="' + Math.abs(c[2] - c[0]) + '" height="' + Math.abs(c[3] - c[1]) + '"/>').join('') + '</g>';
  s += '<g class="wins">' + (plan.wins || []).map((w) => '<path class="win" d="M' + f([w[0], w[1]]) + 'L' + f([w[2], w[3]]) + '"/><path class="win-in" d="M' + f([w[0], w[1]]) + 'L' + f([w[2], w[3]]) + '"/>').join('') + '</g>';
  s += '<g class="doors">' + (plan.doors || []).map((d, i) => leafSvg(d, plan.leaves && plan.leaves[i])).join('') + '</g>';
  if (kind === 'typ') {
    s += '<g class="nums">' + flats.map((q) => '<text class="num" x="' + q.cx + '" y="' + (q.cy - 70) + '" data-no="' + q.no + '">{N' + q.no + '}</text><text class="tag" x="' + q.cx + '" y="' + (q.cy + 90) + '" data-no="' + q.no + '">Type ' + q.type + '</text>').join('') + '</g>';
  }
  s += '</svg>';
  return { svg: s, vb, flats };
}
