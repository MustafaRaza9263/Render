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
// RASHID_COORDS = centreline between the two OSM Rashid Minhas Road carriageways (north of the
// Shahrah-e-Pakistan interchange -> through the interchange viaduct directly IN FRONT of Plot LA-4 ->
// south past Lucky One Mall). Source: OSM ways 791855296/176084968 ... 1392199815 (Overpass).
const M9_COORDS = [[67.115052,24.970269],[67.114177,24.969342],[67.113878,24.968918],[67.113469,24.968467],[67.111577,24.966433],[67.110318,24.965118],[67.108851,24.963599],[67.108109,24.962869],[67.107707,24.962492],[67.107506,24.962316],[67.106764,24.961671],[67.105966,24.961002],[67.105161,24.960342],[67.105127,24.960315],[67.104902,24.96013],[67.104124,24.959533],[67.102875,24.958539],[67.100401,24.956536],[67.100258,24.956425],[67.098412,24.954939],[67.098068,24.954663],[67.097471,24.954197],[67.096463,24.953395],[67.094508,24.95186],[67.093916,24.951396],[67.09352,24.951107],[67.093302,24.950932],[67.092915,24.950632],[67.092889,24.950608],[67.092263,24.950079],[67.090933,24.949],[67.089807,24.948056],[67.088173,24.946743],[67.088067,24.946649],[67.0878,24.946446],[67.087532,24.946251],[67.08742,24.94617]];
const SHAHRAH_COORDS = [[67.071506,24.933493],[67.072842,24.934542],[67.073369,24.934956],[67.073877,24.935342],[67.074948,24.936187],[67.075885,24.936932],[67.076771,24.937651],[67.077867,24.938512],[67.078451,24.939002],[67.078713,24.939234],[67.080239,24.940422],[67.080375,24.940532],[67.080602,24.94071],[67.080751,24.940834],[67.081217,24.941221],[67.082188,24.941973],[67.082808,24.942453],[67.083302,24.942842],[67.084003,24.943424],[67.084346,24.943685],[67.084644,24.943919],[67.084818,24.944056],[67.085162,24.944343],[67.085839,24.944891],[67.086019,24.945043],[67.086196,24.945193],[67.086442,24.945381],[67.087397,24.946153],[67.08742,24.94617]];
const RASHID_COORDS = [[67.079919,24.951635],[67.080222,24.951201],[67.080524,24.950767],[67.080819,24.950329],[67.081116,24.949891],[67.081413,24.949454],[67.081705,24.949014],[67.081995,24.948573],[67.082269,24.948124],[67.082537,24.947672],[67.082801,24.947218],[67.083056,24.946759],[67.08328,24.946287],[67.083498,24.945813],[67.083675,24.94533],[67.083863,24.944867],[67.084094,24.944408],[67.084267,24.943918],[67.084436,24.943428],[67.084593,24.942934],[67.084718,24.942433],[67.084816,24.941927],[67.084874,24.941416],[67.084906,24.940902],[67.08493,24.940388],[67.084974,24.939876],[67.085019,24.939363],[67.085072,24.938851],[67.085125,24.938339],[67.08518,24.937827],[67.085234,24.937314],[67.085294,24.936803],[67.085355,24.936292],[67.08541,24.93578],[67.085462,24.935267],[67.085515,24.934755],[67.085563,24.934243],[67.085608,24.93373],[67.085669,24.933219],[67.085742,24.932709],[67.085868,24.932208],[67.086002,24.931709],[67.086182,24.931224],[67.086417,24.930761],[67.086675,24.930308],[67.086948,24.929862],[67.087254,24.929433],[67.087593,24.929022],[67.087945,24.928621],[67.0883,24.928221],[67.088656,24.927823],[67.089004,24.927419],[67.089356,24.927017],[67.089708,24.926615],[67.090059,24.926213],[67.090406,24.925807],[67.090748,24.9254],[67.091087,24.924989],[67.091425,24.924577],[67.091773,24.924173],[67.092119,24.923767],[67.092457,24.923355],[67.092787,24.922939],[67.093118,24.922522]];
const LEW_COORDS = [[67.079544,24.917268],[67.079659,24.918068],[67.079919,24.919912],[67.07995,24.920122],[67.080331,24.922362],[67.080353,24.922612],[67.080381,24.922812],[67.080473,24.923178],[67.08054,24.923367],[67.080614,24.923554],[67.080699,24.923738],[67.080792,24.923919],[67.080889,24.924094],[67.080998,24.924265],[67.081106,24.924433],[67.081218,24.9246],[67.08134,24.924758],[67.081474,24.924909],[67.081614,24.925055],[67.081756,24.9252],[67.081908,24.925338],[67.082065,24.925468],[67.082229,24.925594],[67.082394,24.925716],[67.082565,24.925832],[67.082744,24.925947],[67.082922,24.926052],[67.083106,24.926151],[67.083301,24.926241],[67.083501,24.926329],[67.083699,24.926414],[67.083898,24.9265],[67.084092,24.926585],[67.084291,24.926672],[67.084391,24.926714],[67.084486,24.926755],[67.084683,24.926836],[67.084886,24.926919],[67.085087,24.927003],[67.085286,24.927085],[67.085488,24.927167],[67.085685,24.927249],[67.08588,24.927332],[67.086071,24.92742],[67.086259,24.92751],[67.086441,24.9276],[67.086618,24.927691],[67.086789,24.927783],[67.086956,24.927875],[67.087116,24.927968],[67.087272,24.928062],[67.087426,24.928158],[67.087576,24.928254],[67.087727,24.928349],[67.088465,24.928848],[67.088778,24.929076],[67.089076,24.929353],[67.089357,24.929639],[67.089547,24.929897],[67.089727,24.930149],[67.08993,24.930467],[67.090095,24.930764],[67.090265,24.931147],[67.090403,24.931496],[67.090502,24.931905],[67.09067,24.932821],[67.09084,24.933758],[67.090925,24.934436],[67.090985,24.935385],[67.090994,24.935986],[67.090955,24.936602],[67.09088,24.937322],[67.090771,24.937953],[67.090584,24.938696],[67.090174,24.940056],[67.090023,24.94057],[67.089843,24.94118],[67.089613,24.942034],[67.08951,24.942345],[67.089394,24.942732],[67.089231,24.943267],[67.089082,24.943724],[67.088968,24.944112],[67.08886,24.944436],[67.088727,24.944751],[67.088616,24.945041],[67.088519,24.94529],[67.088478,24.945461],[67.088451,24.945723],[67.088465,24.945964],[67.088511,24.946192],[67.088572,24.946372],[67.088637,24.946513],[67.088745,24.946693],[67.08881,24.946773],[67.088934,24.946925],[67.089185,24.947164],[67.089524,24.947476],[67.089744,24.947846]];
const LUCKY_CONNECTOR = [[67.087091,24.932293],[67.085931,24.931957],[67.085868,24.932208],[67.085742,24.932709],[67.085669,24.933219],[67.085608,24.93373],[67.085515,24.934755],[67.08541,24.93578],[67.085294,24.936803],[67.08518,24.937827],[67.085072,24.938851],[67.084974,24.939876],[67.084906,24.940902],[67.084816,24.941927],[67.084718,24.942433],[67.084593,24.942934],[67.084436,24.943428],[67.084267,24.943918],[67.084094,24.944408],[67.0851,24.94455],[67.0859,24.94475]];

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
.th-mk{pointer-events:none;width:0;height:0;overflow:visible;z-index:11;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
.th-arr{position:relative;width:0;height:0;opacity:0;transform:scale(.92);
  transition:opacity .42s cubic-bezier(.22,1,.36,1),transform .42s cubic-bezier(.22,1,.36,1);will-change:opacity,transform}
.th-arr.on{opacity:1;transform:scale(1)}
.th-arr svg{position:absolute;left:0;top:0;overflow:visible;pointer-events:none;filter:drop-shadow(0 1px 2px rgba(0,0,0,.85))}
.th-arr-lbl{position:absolute;white-space:nowrap;color:#7fe3ff;font:700 13.5px/1 inherit;letter-spacing:.12em;text-transform:uppercase;
  text-shadow:0 1px 3px rgba(0,0,0,.95),0 0 2px rgba(0,0,0,.95),0 0 10px rgba(0,20,40,.75)}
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

  // Crisp architectural angled leader-line arrow + plain uppercase name (NO chips, NO boxes, NO glow)
  // dir: 'ne' | 'nw' | 'se' | 'sw' — direction the leader stem extends AWAY from the anchor point
  function makeArrowCallout(lngLat, name, dir = 'ne', stem = 34, elbow = 14) {
    const sx = dir.includes('e') ? 1 : -1;
    const sy = dir.includes('s') ? 1 : -1;
    const dx = sx * stem;
    const dy = sy * stem;
    const ex = dx + sx * elbow;
    const ey = dy;
    // Small sharp arrowhead at (0,0) pointing into the road/landmark along (-sx, -sy)
    const a1x = sx * 6.5;
    const a1y = sy * 1.6;
    const a2x = sx * 1.6;
    const a2y = sy * 6.5;
    const lblStyle = sx > 0
      ? `left:${ex + 6}px;top:${ey - 5.5}px;text-align:left`
      : `left:${ex - 6}px;top:${ey - 5.5}px;transform:translateX(-100%);text-align:right`;

    const el = document.createElement('div');
    el.className = 'th-mk';
    el.innerHTML = `
      <div class="th-arr">
        <svg width="1" height="1" viewBox="0 0 1 1">
          <path d="M 0 0 L ${dx} ${dy} L ${ex} ${ey}" fill="none" stroke="#f8f2e4" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
          <polygon points="0,0 ${a1x},${a1y} ${a2x},${a2y}" fill="#f8f2e4"/>
        </svg>
        <span class="th-arr-lbl" style="${lblStyle}">${name}</span>
      </div>
    `;
    const inner = el.firstElementChild;
    const mk = new mapboxgl.Marker({ element: el, anchor: 'center' }).setLngLat(lngLat).addTo(map);
    return { mk, inner };
  }

  function ensureMarkers() {
    if (!markerGroups.roads.length) {
      markerGroups.roads.push(
        makeArrowCallout([67.0912, 24.9492], 'M-9 Motorway', 'se', 40, 14),
        makeArrowCallout([67.0762, 24.9372], 'Shahrah-e-Pakistan', 'se', 36, 14),
        makeArrowCallout([67.08480, 24.94210], 'Rashid Minhas Rd', 'ne', 58, 16),  // tip ON RASHID_COORDS, east of Plot LA-4, leader angled up-right
        makeArrowCallout([67.082565, 24.925832], 'Lyari Expressway', 'se', 34, 14),
      );
    }
    if (!markerGroups.lucky.length) {
      markerGroups.lucky.push(
        makeArrowCallout(LUCKY_ONE_CENTER, 'Lucky One Mall', 'ne', 38, 16),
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
// v5: NO full-body tint — the tower facade stays 100% crisp, natural and uncovered.
// The active tower is framed by architectural light only:
//   - a luminous champagne-gold / warm-white double-ring rooftop crown (crisp perimeter light-bars on the roofline)
//   - four razor-slim vertical corner light-edges (sit just outside the corners, never covering windows)
//   - a soft upward rooftop beacon + a thin floating halo ring hovering above the crown
//   - a crisp podium-base perimeter glow with a faint ground pool
// Clearly visible in daylight and dusk; zero shared-material mutation; 100% restored on exit.
export function createTowerHighlighter(scene, realApi, triggerRepaint = () => {}) {
  const root = new THREE.Group();
  root.name = 'TourTowerHighlights';
  root.visible = false;
  scene.add(root);

  const entries = new Map(); // towerId -> { group, mats..., target, current }
  let built = false;
  let raf = 0;
  let lastT = 0;
  let pulseT = 0;

  // Exact tower-local OBB footprints from public/models/seven/types/map.json (+1.4m outward pad so
  // the light lines sit cleanly OUTSIDE the 130m tower facades and balconies with zero occlusion!)
  const FOOTPRINT = {
    T1: { w: 49.8, d: 34.2, y0: 27.6, y1: 130.6 }, // Elite    (47.05 x 31.35)
    T2: { w: 33.0, d: 51.2, y0: 27.6, y1: 130.6 }, // Oasis    (30.25 x 48.40)
    T3: { w: 45.6, d: 23.6, y0: 27.6, y1: 130.6 }, // Imperial (42.75 x 20.85)
    T4: { w: 45.6, d: 23.6, y0: 27.6, y1: 130.6 }, // Alpha    (42.75 x 20.85)
    T5: { w: 50.6, d: 27.6, y0: 27.6, y1: 130.6 }, // Harmony  (47.80 x 24.80)
    T6: { w: 29.4, d: 27.0, y0: 27.6, y1: 130.6 }, // Cove     (26.50 x 24.15)
    T7: { w: 50.6, d: 27.6, y0: 27.6, y1: 130.6 }, // Nexus    (47.80 x 24.80)
  };

  function lightMat(color, blending = THREE.NormalBlending) {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      blending,
    });
  }

  // Four thin bars forming a rectangular perimeter frame (w x d) — crisp architectural light-bar
  function addFrame(g, mat, w, d, y, t, h, order = 7) {
    const hw = w * 0.5, hd = d * 0.5;
    const bars = [
      [w + t, h, t, 0, -hd],
      [w + t, h, t, 0,  hd],
      [t, h, d + t, -hw, 0],
      [t, h, d + t,  hw, 0],
    ];
    for (const [bw, bh, bd, bx, bz] of bars) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
      m.position.set(bx, y, bz);
      m.renderOrder = order;
      g.add(m);
    }
  }

  function verticalFadeMat(color, power, blending) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
      blending,
      uniforms: {
        uAlpha: { value: 0 },
        uColor: { value: new THREE.Color(color) },
        uPower: { value: power },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uAlpha;
        uniform vec3 uColor;
        uniform float uPower;
        varying vec2 vUv;
        void main() {
          // uv.y: 0 at bottom -> 1 at top. Fade upward, soften the vertical side edges.
          float up = pow(1.0 - clamp(vUv.y, 0.0, 1.0), uPower);
          float side = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          gl_FragColor = vec4(uColor, up * side * uAlpha);
        }
      `,
    });
  }

  function radialPoolMat(color) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uAlpha: { value: 0 }, uColor: { value: new THREE.Color(color) } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uAlpha;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          // rectangular perimeter falloff: bright just outside the podium edge, fading outward
          vec2 p = abs(vUv - 0.5) * 2.0;
          float e = max(p.x, p.y);
          float ring = smoothstep(0.62, 0.80, e) * (1.0 - smoothstep(0.80, 1.0, e));
          gl_FragColor = vec4(uColor, ring * uAlpha);
        }
      `,
    });
  }

  function ensureBuilt() {
    if (built || !realApi || !realApi.towers) return;
    built = true;

    for (const t of realApi.towers) {
      const fp = FOOTPRINT[t.id] || { w: 46, d: 28, y0: 27.6, y1: 130.6 };
      const g = new THREE.Group();
      g.position.set(t.x, 0, t.z);
      g.rotation.y = -THREE.MathUtils.degToRad(t.angle || 0);
      g.visible = false;

      const h = fp.y1 - fp.y0;
      const hw = fp.w * 0.5;
      const hd = fp.d * 0.5;

      // 1. Rooftop crown — double ring of crisp light-bars framing the roofline
      const crownMat = lightMat('#fff1c4');            // warm-white upper ring
      const crownLowMat = lightMat('#f6c75e');         // champagne-gold lower ring
      addFrame(g, crownMat, fp.w + 0.6, fp.d + 0.6, fp.y1 + 0.9, 0.85, 1.15, 8);
      addFrame(g, crownLowMat, fp.w + 1.8, fp.d + 1.8, fp.y1 - 1.3, 0.55, 0.6, 8);

      // 2. Four razor-slim vertical corner light-edges
      const edgeMat = lightMat('#ffe6a3');
      const edgeGeo = new THREE.BoxGeometry(0.55, h - 1.0, 0.55);
      for (const [cx, cz] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]]) {
        const m = new THREE.Mesh(edgeGeo, edgeMat);
        m.position.set(cx, fp.y0 + (h - 1.0) * 0.5 + 1.0, cz);
        m.renderOrder = 7;
        g.add(m);
      }

      // 3. Soft upward rooftop beacon: four faint vertical light-veils rising from the crown, fading upward
      const beaconMat = verticalFadeMat('#ffd98a', 1.8, THREE.AdditiveBlending);
      const beaconH = 26;
      const veilDefs = [
        [fp.w + 0.6, 0, -(hd + 0.3), 0],
        [fp.w + 0.6, 0,  (hd + 0.3), 0],
        [fp.d + 0.6, -(hw + 0.3), 0, Math.PI / 2],
        [fp.d + 0.6,  (hw + 0.3), 0, Math.PI / 2],
      ];
      for (const [len, x, z, ry] of veilDefs) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(len, beaconH), beaconMat);
        m.position.set(x, fp.y1 + 1.4 + beaconH * 0.5, z);
        m.rotation.y = ry;
        m.renderOrder = 6;
        g.add(m);
      }

      // 4. Thin floating halo ring hovering above the crown
      const halo = new THREE.Group();
      const haloMat = lightMat('#fff4d2');
      addFrame(halo, haloMat, fp.w + 4.2, fp.d + 4.2, 0, 0.42, 0.42, 8);
      halo.position.y = fp.y1 + 7.5;
      g.add(halo);

      // 5. Crisp podium-base perimeter glow + faint ground pool
      const baseMat = lightMat('#ffd972');
      addFrame(g, baseMat, fp.w + 2.4, fp.d + 2.4, fp.y0 + 0.7, 0.9, 1.0, 7);
      const poolMat = radialPoolMat('#ffcf6a');
      const pool = new THREE.Mesh(new THREE.PlaneGeometry((fp.w + 2.4) * 1.25, (fp.d + 2.4) * 1.25), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = fp.y0 + 0.25;
      pool.renderOrder = 6;
      g.add(pool);

      root.add(g);
      entries.set(t.id, { group: g, halo, crownMat, crownLowMat, edgeMat, beaconMat, haloMat, baseMat, poolMat, target: 0, current: 0 });
    }
  }

  function applyEntry(e, v, pulse) {
    e.group.visible = v > 0.005;
    if (!e.group.visible) return;
    e.crownMat.opacity = v;
    e.crownLowMat.opacity = v * 0.92;
    e.edgeMat.opacity = v * (0.86 + 0.1 * pulse);
    e.beaconMat.uniforms.uAlpha.value = v * (0.34 + 0.1 * pulse);
    e.haloMat.opacity = v * (0.7 + 0.25 * pulse);
    e.baseMat.opacity = v * (0.8 + 0.18 * pulse);
    e.poolMat.uniforms.uAlpha.value = v * (0.32 + 0.14 * pulse);
    // gentle architectural light sweep: halo breathes up/down by ~0.8 m
    e.halo.position.y = e.halo.userData.baseY ?? (e.halo.userData.baseY = e.halo.position.y);
    e.halo.position.y = e.halo.userData.baseY + (pulse - 0.5) * 1.6;
  }

  function startAnim() {
    if (raf) return;
    lastT = performance.now();
    const tick = (now) => {
      raf = 0;
      const dt = Math.min((now - lastT) / 1000, 0.05);
      lastT = now;
      pulseT += dt * 2.4;
      const pulse = 0.5 + 0.5 * Math.sin(pulseT);
      const k = 1 - Math.exp(-9.0 * dt);
      let anyVisible = false;

      for (const e of entries.values()) {
        if (Math.abs(e.target - e.current) > 0.004) {
          e.current += (e.target - e.current) * k;
        } else {
          e.current = e.target;
        }
        applyEntry(e, e.current, pulse);
        if (e.group.visible) anyVisible = true;
      }
      root.visible = anyVisible;
      if (anyVisible) {
        triggerRepaint();
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
  }

  function setTowers(ids = [], instant = false) {
    ensureBuilt();
    const want = new Set(ids);
    let anyVisible = false;
    for (const [id, e] of entries.entries()) {
      e.target = want.has(id) ? 1 : 0;
      if (instant) {
        e.current = e.target;
        applyEntry(e, e.current, 0.8);
      }
      if (e.target > 0 || e.current > 0.005) anyVisible = true;
    }
    root.visible = anyVisible;
    if (instant) triggerRepaint();
    if (anyVisible) startAnim();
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
