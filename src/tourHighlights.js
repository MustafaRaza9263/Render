// Ultra-Premium Architectural Highlights for the Cinematic Guided Tour (v3 — 4K Netflix Edition).
// Features:
// - Verified OSM road-snapped polylines for M-9 Motorway, Shahrah-e-Pakistan, Rashid Minhas Road, AND Lyari Expressway (LEW)
// - Vivid multi-layer golden-amber highway glow + fast dual-lane multi-comet animated moving light-streams (60fps GPU line-gradient)
// - 3D translucent champagne-gold fill-extrusion for Lucky One Mall's verified 24-vertex OSM building footprint + flowing golden connector
// - Ultra-slim compact micro-badges for roads & landmarks; ZERO text chips over the 3D Seven Towers!
// - Sleek Three.js 3D architectural tower highlighting (luminous champagne-gold cornice crown + vertical edge accents + base halo)
import * as THREE from 'three';
import mapboxgl from 'mapbox-gl';
import site from './data/site.json';
import { webToLngLat } from './mapboxHost.js';

// Verified OSM building footprint for Lucky One Mall (Rashid Minhas Rd, Karachi)
export const LUCKY_ONE_CENTER = [67.087091, 24.932293];
const LUCKY_ONE_POLY = [[67.086445,24.932959],[67.086454,24.932848],[67.086476,24.932599],[67.086537,24.932603],[67.08656,24.932328],[67.086449,24.93232],[67.086456,24.932239],[67.086632,24.932252],[67.086672,24.93178],[67.08651,24.931769],[67.086515,24.931714],[67.086557,24.931717],[67.08657,24.931565],[67.08789,24.931658],[67.087838,24.932265],[67.087734,24.932258],[67.087703,24.932615],[67.087636,24.93261],[67.0876,24.933038],[67.086902,24.932989],[67.086908,24.932915],[67.086694,24.9329],[67.086687,24.932976],[67.086445,24.932959]];

// Verified OSM road-snapped polylines (ordered flowing toward/through Plot LA-4)
const M9_COORDS = [[67.115052,24.970269],[67.114177,24.969342],[67.113878,24.968918],[67.113469,24.968467],[67.111577,24.966433],[67.110318,24.965118],[67.108851,24.963599],[67.108109,24.962869],[67.107707,24.962492],[67.107506,24.962316],[67.106764,24.961671],[67.105966,24.961002],[67.105161,24.960342],[67.105127,24.960315],[67.104902,24.96013],[67.104124,24.959533],[67.102875,24.958539],[67.100401,24.956536],[67.100258,24.956425],[67.098412,24.954939],[67.098068,24.954663],[67.097471,24.954197],[67.096463,24.953395],[67.094508,24.95186],[67.093916,24.951396],[67.09352,24.951107],[67.093302,24.950932],[67.092915,24.950632],[67.092889,24.950608],[67.092263,24.950079],[67.090933,24.949],[67.089807,24.948056],[67.088173,24.946743],[67.088067,24.946649],[67.0878,24.946446],[67.087532,24.946251],[67.08742,24.94617]];
const SHAHRAH_COORDS = [[67.071506,24.933493],[67.072842,24.934542],[67.073369,24.934956],[67.073877,24.935342],[67.074948,24.936187],[67.075885,24.936932],[67.076771,24.937651],[67.077867,24.938512],[67.078451,24.939002],[67.078713,24.939234],[67.080239,24.940422],[67.080375,24.940532],[67.080602,24.94071],[67.080751,24.940834],[67.081217,24.941221],[67.082188,24.941973],[67.082808,24.942453],[67.083302,24.942842],[67.084003,24.943424],[67.084346,24.943685],[67.084644,24.943919],[67.084818,24.944056],[67.085162,24.944343],[67.085839,24.944891],[67.086019,24.945043],[67.086196,24.945193],[67.086442,24.945381],[67.087397,24.946153],[67.08742,24.94617]];
const RASHID_COORDS = [[67.085978,24.918116],[67.086425,24.920725],[67.086575,24.921495],[67.086606,24.921662],[67.086703,24.922223],[67.086811,24.922829],[67.087021,24.923828],[67.087109,24.924259],[67.087158,24.924497],[67.087279,24.925077],[67.087344,24.925388],[67.087439,24.925884],[67.087503,24.926227],[67.087574,24.926606],[67.087713,24.927319],[67.087756,24.927545],[67.087792,24.927739],[67.087846,24.928019],[67.087974,24.928718],[67.088196,24.929842],[67.088332,24.930651],[67.08843,24.931317],[67.088496,24.931849],[67.088535,24.932425],[67.088547,24.933349],[67.088544,24.933721],[67.088535,24.93446],[67.088479,24.935562],[67.088438,24.936211],[67.088434,24.93628],[67.088342,24.937487],[67.088306,24.937876],[67.088111,24.940319],[67.088062,24.940858],[67.088022,24.941276],[67.087845,24.943263],[67.087833,24.9434],[67.087775,24.943984],[67.087735,24.944353],[67.08759,24.945582],[67.087534,24.946134],[67.08742,24.94617]];
const LEW_COORDS = [[67.079544,24.917268],[67.079659,24.918068],[67.079919,24.919912],[67.07995,24.920122],[67.080331,24.922362],[67.080353,24.922612],[67.080381,24.922812],[67.080473,24.923178],[67.08054,24.923367],[67.080614,24.923554],[67.080699,24.923738],[67.080792,24.923919],[67.080889,24.924094],[67.080998,24.924265],[67.081106,24.924433],[67.081218,24.9246],[67.08134,24.924758],[67.081474,24.924909],[67.081614,24.925055],[67.081756,24.9252],[67.081908,24.925338],[67.082065,24.925468],[67.082229,24.925594],[67.082394,24.925716],[67.082565,24.925832],[67.082744,24.925947],[67.082922,24.926052],[67.083106,24.926151],[67.083301,24.926241],[67.083501,24.926329],[67.083699,24.926414],[67.083898,24.9265],[67.084092,24.926585],[67.084291,24.926672],[67.084391,24.926714],[67.084486,24.926755],[67.084683,24.926836],[67.084886,24.926919],[67.085087,24.927003],[67.085286,24.927085],[67.085488,24.927167],[67.085685,24.927249],[67.08588,24.927332],[67.086071,24.92742],[67.086259,24.92751],[67.086441,24.9276],[67.086618,24.927691],[67.086789,24.927783],[67.086956,24.927875],[67.087116,24.927968],[67.087272,24.928062],[67.087426,24.928158],[67.087576,24.928254],[67.087727,24.928349],[67.088465,24.928848],[67.088778,24.929076],[67.089076,24.929353],[67.089357,24.929639],[67.089547,24.929897],[67.089727,24.930149],[67.08993,24.930467],[67.090095,24.930764],[67.090265,24.931147],[67.090403,24.931496],[67.090502,24.931905],[67.09067,24.932821],[67.09084,24.933758],[67.090925,24.934436],[67.090985,24.935385],[67.090994,24.935986],[67.090955,24.936602],[67.09088,24.937322],[67.090771,24.937953],[67.090584,24.938696],[67.090174,24.940056],[67.090023,24.94057],[67.089843,24.94118],[67.089613,24.942034],[67.08951,24.942345],[67.089394,24.942732],[67.089231,24.943267],[67.089082,24.943724],[67.088968,24.944112],[67.08886,24.944436],[67.088727,24.944751],[67.088616,24.945041],[67.088519,24.94529],[67.088478,24.945461],[67.088451,24.945723],[67.088465,24.945964],[67.088511,24.946192],[67.088572,24.946372],[67.088637,24.946513],[67.088745,24.946693],[67.08881,24.946773],[67.088934,24.946925],[67.089185,24.947164],[67.089524,24.947476],[67.089744,24.947846]];
const LUCKY_CONNECTOR = [[67.087091,24.932293],[67.088535,24.932425],[67.088547,24.933349],[67.088535,24.93446],[67.088479,24.935562],[67.088342,24.937487],[67.088111,24.940319],[67.088022,24.941276],[67.087845,24.943263],[67.087735,24.944353],[67.087534,24.946134],[67.08675,24.94592]];

function buildPlotPolygon() {
  const { c, r, from, to } = site.boundary.arc;
  const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]);
  const a1 = Math.atan2(to[1] - c[1], to[0] - c[0]);
  let sweep = a0 - a1;
  if (sweep < 0) sweep += Math.PI * 2;
  if (sweep > Math.PI) sweep -= Math.PI * 2;
  const arcPts = [];
  for (let i = 0; i <= 24; i++) {
    const a = a0 - (sweep * i) / 24;
    arcPts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
  }
  const polyWeb = [
    site.boundary.apex,
    ...site.boundary.frontStraight,
    ...arcPts.slice(1),
    site.boundary.backRight,
    site.boundary.apex,
  ];
  return polyWeb.map(([x, z]) => webToLngLat(x, z));
}

const AMBER_BLOOM = '#e69b30';
const GOLD_MID = '#f3bf52';
const GOLD_BRIGHT = '#fce49e';
const TRANS_MS = 480;

// Ultra-slim compact micro-badges (~45% smaller than v2) — zero bulky boxes, never covering 3D models
const BADGE_CSS = `
.th-mk{pointer-events:none}
.th-mk-in{opacity:0;transform:translateY(5px) scale(.96);transition:opacity .35s ease,transform .35s cubic-bezier(.22,1,.36,1);pointer-events:none}
.th-mk-in.on{opacity:1;transform:translateY(0) scale(1)}
.th-pill{display:inline-flex;align-items:center;gap:5px;padding:3px 8px 3px 6.5px;border-radius:999px;
  background:rgba(10,9,7,.78);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);
  border:1px solid rgba(235,198,116,.46);box-shadow:0 6px 18px rgba(0,0,0,.46),0 0 12px rgba(230,155,48,.16);
  color:#fbf4e6;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;white-space:nowrap}
.th-dot{width:4.5px;height:4.5px;border-radius:50%;background:#ffe6a0;box-shadow:0 0 0 2px rgba(243,191,82,.26),0 0 8px #ffe08a;flex:none}
.th-name{font:600 8.5px/1 inherit;letter-spacing:.13em;text-transform:uppercase;color:#fcf6ea}
.th-meta{font:500 8px/1 inherit;letter-spacing:.05em;color:#f0c975;padding-left:5px;border-left:1px solid rgba(235,198,116,.28)}
`;

// Multi-comet Mapbox line-gradient expression: 3 luminous fast-moving golden-ivory highway streaks per road!
function multiCometGradient(phase, count = 3, tailW = 0.085, headW = 0.024) {
  const pts = new Map();
  pts.set(0, 'rgba(243,191,82,0.16)');
  pts.set(1, 'rgba(243,191,82,0.16)');

  const base = ((phase % 1) + 1) % 1;
  const stops = [[0, 'rgba(243,191,82,0.14)'], [1, 'rgba(243,191,82,0.14)']];

  for (let i = 0; i < count; i++) {
    const c = (base + i / count) % 1;
    // Comet tail -> warm amber -> bright gold -> white-hot ivory head -> sharp dropoff
    const s0 = c - tailW;
    const s1 = c - tailW * 0.45;
    const s2 = c - headW * 0.5;
    const s3 = c;
    const s4 = c + headW;
    if (s0 > 0.004 && s0 < 0.996) stops.push([s0, 'rgba(243,191,82,0.18)']);
    if (s1 > 0.004 && s1 < 0.996) stops.push([s1, 'rgba(248,208,108,0.68)']);
    if (s2 > 0.004 && s2 < 0.996) stops.push([s2, 'rgba(255,238,176,0.96)']);
    if (s3 > 0.004 && s3 < 0.996) stops.push([s3, 'rgba(255,253,244,1.0)']);
    if (s4 > 0.004 && s4 < 0.996) stops.push([s4, 'rgba(243,191,82,0.18)']);
  }

  stops.sort((a, b) => a[0] - b[0]);
  const expr = ['interpolate', ['linear'], ['line-progress']];
  let lastT = -1;
  for (const [t, col] of stops) {
    const clamped = Math.max(0, Math.min(1, t));
    if (clamped <= lastT + 0.003) continue;
    expr.push(clamped, col);
    lastT = clamped;
  }
  if (lastT < 1) expr.push(1, 'rgba(243,191,82,0.14)');
  return expr;
}

export function createTourHighlights(map) {
  if (!document.getElementById('th-badge-css')) {
    const s = document.createElement('style');
    s.id = 'th-badge-css';
    s.textContent = BADGE_CSS;
    document.head.appendChild(s);
  }

  let installed = false;
  let activeGroups = new Set();
  let pendingGroups = null;
  let pulseRaf = 0;
  let pulseLast = 0;
  const markerGroups = { roads: [], lucky: [] };

  function flushPending() {
    if (pendingGroups && pendingGroups.length) {
      const toApply = pendingGroups;
      pendingGroups = null;
      setGroups(toApply);
    }
  }
  map.on('style.load', () => {
    installed = false;
    activeGroups = new Set();
    flushPending();
  });
  map.on('idle', () => {
    if (pendingGroups && pendingGroups.length) flushPending();
  });

  function safeSetPaint(layerId, prop, value) {
    if (!map.getLayer(layerId)) return;
    try { map.setPaintProperty(layerId, prop, value); } catch { /* ok */ }
  }

  function makeBadgeMarker(lngLat, name, meta = '') {
    const el = document.createElement('div');
    el.className = 'th-mk';
    el.innerHTML = `
      <div class="th-mk-in">
        <div class="th-pill">
          <span class="th-dot"></span>
          <span class="th-name">${name}</span>
          ${meta ? `<span class="th-meta">${meta}</span>` : ''}
        </div>
      </div>
    `;
    const inner = el.firstElementChild;
    const mk = new mapboxgl.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat(lngLat).addTo(map);
    return { mk, inner };
  }

  function ensureMarkers() {
    if (!markerGroups.roads.length) {
      markerGroups.roads.push(
        makeBadgeMarker([67.1018, 24.9578], 'M-9 Motorway', 'Direct Access'),
        makeBadgeMarker([67.0792, 24.9396], 'Shahrah-e-Pakistan', 'Main Frontage'),
        makeBadgeMarker([67.0875, 24.9296], 'Rashid Minhas Rd', '1 Min'),
        makeBadgeMarker([67.0908, 24.9368], 'Lyari Expressway', 'LEW'),
      );
    }
    if (!markerGroups.lucky.length) {
      markerGroups.lucky.push(
        makeBadgeMarker(LUCKY_ONE_CENTER, 'Lucky One Mall', '1.3 km · 2 Min'),
      );
    }
  }

  function setMarkerGroup(name, on) {
    ensureMarkers();
    const list = markerGroups[name];
    if (!list) return;
    for (const item of list) item.inner.classList.toggle('on', on);
  }

  function ensureInstalled() {
    if (installed && map.getSource('tour-roads-src')) return true;
    if (!map.getStyle()) return false;

    const plotPoly = buildPlotPolygon();

    if (!map.getSource('tour-roads-src')) {
      map.addSource('tour-roads-src', {
        type: 'geojson',
        lineMetrics: true,
        data: {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: { name: 'M-9 Motorway' }, geometry: { type: 'LineString', coordinates: M9_COORDS } },
            { type: 'Feature', properties: { name: 'Shahrah-e-Pakistan' }, geometry: { type: 'LineString', coordinates: SHAHRAH_COORDS } },
            { type: 'Feature', properties: { name: 'Rashid Minhas Road' }, geometry: { type: 'LineString', coordinates: RASHID_COORDS } },
            { type: 'Feature', properties: { name: 'Lyari Expressway' }, geometry: { type: 'LineString', coordinates: LEW_COORDS } },
          ],
        },
      });
    }

    if (!map.getSource('tour-lucky-src')) {
      map.addSource('tour-lucky-src', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: { name: 'Lucky One Mall' }, geometry: { type: 'Polygon', coordinates: [LUCKY_ONE_POLY] } }],
        },
      });
    }

    if (!map.getSource('tour-lucky-conn-src')) {
      map.addSource('tour-lucky-conn-src', {
        type: 'geojson',
        lineMetrics: true,
        data: {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: LUCKY_CONNECTOR } }],
        },
      });
    }

    if (!map.getSource('tour-plot-src')) {
      map.addSource('tour-plot-src', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: { name: 'Plot LA-4' }, geometry: { type: 'Polygon', coordinates: [plotPoly] } }],
        },
      });
    }

    const add = (layer) => { if (!map.getLayer(layer.id)) map.addLayer(layer); };

    // 1. Vivid multi-layer golden-amber highway stack + dual-lane animated moving light-streams
    add({
      id: 'tour-roads-bloom',
      type: 'line',
      source: 'tour-roads-src',
      slot: 'top',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': AMBER_BLOOM,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 18, 14, 28, 16, 38],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 12, 12, 14, 18, 16, 24],
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });
    add({
      id: 'tour-roads-glow',
      type: 'line',
      source: 'tour-roads-src',
      slot: 'top',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': GOLD_MID,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 7.5, 14, 12, 16, 17],
        'line-blur': ['interpolate', ['linear'], ['zoom'], 12, 4, 14, 6, 16, 9],
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });
    add({
      id: 'tour-roads-core',
      type: 'line',
      source: 'tour-roads-src',
      slot: 'top',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': GOLD_BRIGHT,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.8, 14, 4.2, 16, 5.8],
        'line-blur': 0.7,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });
    add({
      id: 'tour-roads-pulse',
      type: 'line',
      source: 'tour-roads-src',
      slot: 'top',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-gradient': multiCometGradient(0, 3),
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4.2, 14, 6.2, 16, 8.2],
        'line-blur': 1.2,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });
    add({
      id: 'tour-roads-pulse-b',
      type: 'line',
      source: 'tour-roads-src',
      slot: 'top',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-gradient': multiCometGradient(0.5, 4, 0.055, 0.016),
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.2, 14, 3.2, 16, 4.4],
        'line-blur': 0.4,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });

    // 2. Lucky One Mall — 3D champagne-gold architectural extrusion + luminous rim + flowing connector
    add({
      id: 'tour-lucky-extrusion',
      type: 'fill-extrusion',
      source: 'tour-lucky-src',
      slot: 'top',
      paint: {
        'fill-extrusion-color': GOLD_MID,
        'fill-extrusion-height': 24,
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0,
        'fill-extrusion-opacity-transition': { duration: TRANS_MS },
        'fill-extrusion-emissive-strength': 0.9,
      },
    });
    add({
      id: 'tour-lucky-glow',
      type: 'line',
      source: 'tour-lucky-src',
      slot: 'middle',
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': AMBER_BLOOM,
        'line-width': 18,
        'line-blur': 14,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });
    add({
      id: 'tour-lucky-rim',
      type: 'line',
      source: 'tour-lucky-src',
      slot: 'middle',
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': GOLD_BRIGHT,
        'line-width': 3.2,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });
    add({
      id: 'tour-lucky-conn-aura',
      type: 'line',
      source: 'tour-lucky-conn-src',
      slot: 'top',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': AMBER_BLOOM,
        'line-width': 14,
        'line-blur': 10,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });
    add({
      id: 'tour-lucky-conn-pulse',
      type: 'line',
      source: 'tour-lucky-conn-src',
      slot: 'top',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-gradient': multiCometGradient(0, 3),
        'line-width': 5.0,
        'line-blur': 0.8,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });

    // 3. Plot LA-4 subtle architectural perimeter halo
    add({
      id: 'tour-plot-fill',
      type: 'fill',
      source: 'tour-plot-src',
      slot: 'middle',
      paint: {
        'fill-color': GOLD_MID,
        'fill-opacity': 0,
        'fill-opacity-transition': { duration: TRANS_MS },
      },
    });
    add({
      id: 'tour-plot-glow',
      type: 'line',
      source: 'tour-plot-src',
      slot: 'middle',
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': AMBER_BLOOM,
        'line-width': 14,
        'line-blur': 11,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });
    add({
      id: 'tour-plot-core',
      type: 'line',
      source: 'tour-plot-src',
      slot: 'middle',
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': GOLD_BRIGHT,
        'line-width': 2.6,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS },
        'line-emissive-strength': 1,
      },
    });

    installed = true;
    return true;
  }

  let pulsePhaseA = 0;
  let pulsePhaseB = 0.5;
  function startPulseLoop() {
    if (pulseRaf) return;
    pulseLast = performance.now();
    const step = (now) => {
      pulseRaf = 0;
      if (!activeGroups.has('roads') && !activeGroups.has('lucky')) return;
      const dt = Math.min((now - pulseLast) / 1000, 0.05);
      pulseLast = now;
      pulsePhaseA = (pulsePhaseA + dt * 0.36) % 1;
      pulsePhaseB = (pulsePhaseB + dt * 0.52) % 1;
      if (activeGroups.has('roads')) {
        safeSetPaint('tour-roads-pulse', 'line-gradient', multiCometGradient(pulsePhaseA, 3, 0.09, 0.025));
        safeSetPaint('tour-roads-pulse-b', 'line-gradient', multiCometGradient(pulsePhaseB, 4, 0.055, 0.016));
      }
      if (activeGroups.has('lucky')) {
        safeSetPaint('tour-lucky-conn-pulse', 'line-gradient', multiCometGradient(pulsePhaseA, 3, 0.11, 0.028));
      }
      pulseRaf = requestAnimationFrame(step);
    };
    pulseRaf = requestAnimationFrame(step);
  }

  function stopPulseLoop() {
    if (pulseRaf) { cancelAnimationFrame(pulseRaf); pulseRaf = 0; }
  }

  function applyGroup(name, on) {
    if (name === 'roads') {
      safeSetPaint('tour-roads-bloom', 'line-opacity', on ? 0.56 : 0);
      safeSetPaint('tour-roads-glow', 'line-opacity', on ? 0.78 : 0);
      safeSetPaint('tour-roads-core', 'line-opacity', on ? 0.94 : 0);
      safeSetPaint('tour-roads-pulse', 'line-opacity', on ? 1.0 : 0);
      safeSetPaint('tour-roads-pulse-b', 'line-opacity', on ? 0.85 : 0);
      setMarkerGroup('roads', on);
    } else if (name === 'lucky') {
      safeSetPaint('tour-lucky-extrusion', 'fill-extrusion-opacity', on ? 0.54 : 0);
      safeSetPaint('tour-lucky-glow', 'line-opacity', on ? 0.76 : 0);
      safeSetPaint('tour-lucky-rim', 'line-opacity', on ? 0.98 : 0);
      safeSetPaint('tour-lucky-conn-aura', 'line-opacity', on ? 0.58 : 0);
      safeSetPaint('tour-lucky-conn-pulse', 'line-opacity', on ? 1.0 : 0);
      setMarkerGroup('lucky', on);
    } else if (name === 'plot') {
      safeSetPaint('tour-plot-fill', 'fill-opacity', on ? 0.12 : 0);
      safeSetPaint('tour-plot-glow', 'line-opacity', on ? 0.65 : 0);
      safeSetPaint('tour-plot-core', 'line-opacity', on ? 0.92 : 0);
    }
  }

  const ALL_GROUPS = ['roads', 'lucky', 'plot'];

  let retryTimer = 0;
  function setGroups(names = []) {
    const next = new Set(names);
    setMarkerGroup('roads', next.has('roads'));
    setMarkerGroup('lucky', next.has('lucky'));

    let ok = false;
    try { ok = ensureInstalled(); } catch (err) { console.warn('tourHighlights install:', err); ok = false; }
    if (!ok) {
      pendingGroups = [...next];
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (pendingGroups) {
          const toApply = pendingGroups;
          pendingGroups = null;
          setGroups(toApply);
        }
      }, 180);
      return;
    }
    for (const g of ALL_GROUPS) {
      const want = next.has(g);
      const has = activeGroups.has(g);
      if (want !== has) applyGroup(g, want);
    }
    activeGroups = next;
    if (activeGroups.has('roads') || activeGroups.has('lucky')) startPulseLoop();
    else stopPulseLoop();
  }

  function clearAll() {
    pendingGroups = null;
    stopPulseLoop();
    if (installed) {
      for (const g of ALL_GROUPS) applyGroup(g, false);
    }
    setMarkerGroup('roads', false);
    setMarkerGroup('lucky', false);
    activeGroups = new Set();
  }

  return { setGroups, clearAll };
}

// ---------------- Sleek 3D Architectural Tower Highlighter (Three.js) ----------------
// Highlights individual 3D towers cleanly with a luminous champagne-gold crown rim,
// razor-thin vertical architectural corner fins, and a subtle warm podium-to-sky aura.
// Zero shared-material mutation, zero floating text over the models, 100% restored on exit.
export function createTowerHighlighter(scene, realApi, triggerRepaint = () => {}) {
  const root = new THREE.Group();
  root.name = 'TourTowerHighlights';
  root.visible = false;
  scene.add(root);

  const entries = new Map(); // towerId -> { group, mats, target, current }
  let built = false;
  let raf = 0;
  let lastT = 0;

  function ensureBuilt() {
    if (built || !realApi || !realApi.towers) return;
    built = true;

    // Approximate architectural footprint per tower (m) in local tower frame
    const FOOTPRINT = {
      T1: { w: 28, d: 24, y0: 27, y1: 117.5 }, // Elite
      T2: { w: 30, d: 22, y0: 27, y1: 117.5 }, // Oasis
      T3: { w: 28, d: 22, y0: 27, y1: 117.5 }, // Imperial
      T4: { w: 28, d: 22, y0: 27, y1: 117.5 }, // Alpha
      T5: { w: 28, d: 22, y0: 27, y1: 117.5 }, // Harmony
      T6: { w: 28, d: 22, y0: 27, y1: 117.5 }, // Cove
      T7: { w: 30, d: 24, y0: 27, y1: 117.5 }, // Nexus
    };

    for (const t of realApi.towers) {
      const fp = FOOTPRINT[t.id] || { w: 28, d: 22, y0: 27, y1: 117.5 };
      const g = new THREE.Group();
      g.position.set(t.x, 0, t.z);
      g.rotation.y = -THREE.MathUtils.degToRad(t.angle || 0);
      g.visible = false;

      const h = fp.y1 - fp.y0;
      const hw = fp.w * 0.5;
      const hd = fp.d * 0.5;

      // 1. Sleek luminous champagne-gold crown rim (hollow architectural rectangular bezel at roofline)
      const rimMat = new THREE.MeshBasicMaterial({
        color: '#f5c754',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const barThick = 1.25;
      const barH = 2.4;
      const bars = [
        [fp.w + barThick, barH, barThick, 0, fp.y1, -hd],
        [fp.w + barThick, barH, barThick, 0, fp.y1,  hd],
        [barThick, barH, fp.d, -hw, fp.y1, 0],
        [barThick, barH, fp.d,  hw, fp.y1, 0],
      ];
      for (const [bw, bh, bd, bx, by, bz] of bars) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), rimMat);
        m.position.set(bx, by, bz);
        g.add(m);
      }

      // 2. Four razor-thin vertical champagne-gold architectural corner light-edges
      const edgeMat = new THREE.MeshBasicMaterial({
        color: '#ebb63e',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const edgeGeo = new THREE.BoxGeometry(0.72, h, 0.72);
      const corners = [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]];
      for (const [cx, cz] of corners) {
        const m = new THREE.Mesh(edgeGeo, edgeMat);
        m.position.set(cx, fp.y0 + h * 0.5, cz);
        g.add(m);
      }

      // 3. Subtle translucent golden architectural veil around the tower volume
      const veilMat = new THREE.MeshBasicMaterial({
        color: '#e5b95c',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
      });
      const veil = new THREE.Mesh(new THREE.BoxGeometry(fp.w + 0.6, h, fp.d + 0.6), veilMat);
      veil.position.set(0, fp.y0 + h * 0.5, 0);
      g.add(veil);

      root.add(g);
      entries.set(t.id, { group: g, rimMat, edgeMat, veilMat, target: 0, current: 0 });
    }
  }

  function startAnim() {
    if (raf) return;
    lastT = performance.now();
    const tick = (now) => {
      raf = 0;
      const dt = Math.min((now - lastT) / 1000, 0.05);
      lastT = now;
      const k = 1 - Math.exp(-7.5 * dt);
      let anyVisible = false;
      let anyMoving = false;

      for (const e of entries.values()) {
        if (Math.abs(e.target - e.current) > 0.004) {
          e.current += (e.target - e.current) * k;
          anyMoving = true;
        } else {
          e.current = e.target;
        }
        const v = e.current;
        e.group.visible = v > 0.005;
        if (e.group.visible) {
          anyVisible = true;
          e.rimMat.opacity = v * 0.94;
          e.edgeMat.opacity = v * 0.78;
          e.veilMat.opacity = v * 0.14;
        }
      }
      root.visible = anyVisible;
      if (anyVisible || anyMoving) triggerRepaint();
      if (anyMoving) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function setTowers(ids = []) {
    ensureBuilt();
    const want = new Set(ids);
    for (const [id, e] of entries.entries()) {
      e.target = want.has(id) ? 1 : 0;
    }
    startAnim();
  }

  function clear() {
    if (!built) return;
    for (const e of entries.values()) {
      e.target = 0;
      e.current = 0;
      e.group.visible = false;
    }
    root.visible = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    triggerRepaint();
  }

  return { setTowers, clear };
}
