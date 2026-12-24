// Ultra-Premium Architectural Highlights for the Cinematic Guided Tour.
// Features:
// - Animated travelling champagne-gold & ivory light-streams along verified OSM roads (M-9, Shahrah-e-Pakistan, Rashid Minhas Rd)
// - 3D translucent champagne-gold fill-extrusion for Lucky One Mall's verified 24-vertex OSM building footprint + animated connector
// - Plot LA-4 architectural perimeter halo + minimal editorial Mapbox HTML badges (zero cartoonish icons)
// - All 7 towers labeled strictly by name: Elite, Oasis, Imperial, Alpha, Harmony, Cove, Nexus
// - Zero CPU when inactive: rAF light-stream pulse runs ONLY while roads or lucky highlights are visible.
import mapboxgl from 'mapbox-gl';
import site from './data/site.json';
import { webToLngLat } from './mapboxHost.js';

// Verified OSM building footprint for Lucky One Mall (Rashid Minhas Rd, Karachi)
export const LUCKY_ONE_CENTER = [67.087091, 24.932293];
const LUCKY_ONE_POLY = [[67.086445,24.932959],[67.086454,24.932848],[67.086476,24.932599],[67.086537,24.932603],[67.08656,24.932328],[67.086449,24.93232],[67.086456,24.932239],[67.086632,24.932252],[67.086672,24.93178],[67.08651,24.931769],[67.086515,24.931714],[67.086557,24.931717],[67.08657,24.931565],[67.08789,24.931658],[67.087838,24.932265],[67.087734,24.932258],[67.087703,24.932615],[67.087636,24.93261],[67.0876,24.933038],[67.086902,24.932989],[67.086908,24.932915],[67.086694,24.9329],[67.086687,24.932976],[67.086445,24.932959]];

// Verified OSM road-snapped polylines (ordered flowing toward/through Plot LA-4)
const M9_COORDS = [[67.115052,24.970269],[67.114177,24.969342],[67.113878,24.968918],[67.113469,24.968467],[67.111577,24.966433],[67.110318,24.965118],[67.108851,24.963599],[67.108109,24.962869],[67.107707,24.962492],[67.107506,24.962316],[67.106764,24.961671],[67.105966,24.961002],[67.105161,24.960342],[67.105127,24.960315],[67.104902,24.96013],[67.104124,24.959533],[67.102875,24.958539],[67.100401,24.956536],[67.100258,24.956425],[67.098412,24.954939],[67.098068,24.954663],[67.097471,24.954197],[67.096463,24.953395],[67.094508,24.95186],[67.093916,24.951396],[67.09352,24.951107],[67.093302,24.950932],[67.092915,24.950632],[67.092889,24.950608],[67.092263,24.950079],[67.090933,24.949],[67.089807,24.948056],[67.088173,24.946743],[67.088067,24.946649],[67.0878,24.946446],[67.087532,24.946251],[67.08742,24.94617]];
const SHAHRAH_COORDS = [[67.071506,24.933493],[67.072842,24.934542],[67.073369,24.934956],[67.073877,24.935342],[67.074948,24.936187],[67.075885,24.936932],[67.076771,24.937651],[67.077867,24.938512],[67.078451,24.939002],[67.078713,24.939234],[67.080239,24.940422],[67.080375,24.940532],[67.080602,24.94071],[67.080751,24.940834],[67.081217,24.941221],[67.082188,24.941973],[67.082808,24.942453],[67.083302,24.942842],[67.084003,24.943424],[67.084346,24.943685],[67.084644,24.943919],[67.084818,24.944056],[67.085162,24.944343],[67.085839,24.944891],[67.086019,24.945043],[67.086196,24.945193],[67.086442,24.945381],[67.087397,24.946153],[67.08742,24.94617]];
const RASHID_COORDS = [[67.093599,24.919402],[67.093919,24.919628],[67.093582,24.920066],[67.09371,24.920156],[67.09394,24.920318],[67.094417,24.920655],[67.094118,24.921016],[67.094011,24.921288],[67.09352,24.921894],[67.093333,24.922125],[67.092306,24.923407],[67.09184,24.923935],[67.091381,24.924494],[67.091285,24.924613],[67.09114,24.924793],[67.091004,24.924975],[67.09089,24.925127],[67.090272,24.925829],[67.089964,24.92619],[67.089372,24.926882],[67.089002,24.927329],[67.088461,24.927925],[67.088226,24.928184],[67.088019,24.928412],[67.087225,24.929338],[67.086702,24.930023],[67.086522,24.930269],[67.086392,24.930447],[67.086138,24.930855],[67.086018,24.931147],[67.085937,24.931357],[67.085897,24.931499],[67.085775,24.931934],[67.085708,24.932171],[67.085587,24.932883],[67.085562,24.933035],[67.085546,24.933205],[67.085522,24.933498],[67.085483,24.934002],[67.085431,24.934568],[67.085313,24.935668],[67.085167,24.936816],[67.085144,24.937054],[67.085045,24.938039],[67.085001,24.938504],[67.084979,24.938747],[67.084968,24.938856],[67.084874,24.939804],[67.08484,24.940211],[67.084835,24.940258],[67.084831,24.940341],[67.084805,24.940808],[67.084789,24.941321],[67.084734,24.941822],[67.084652,24.942293],[67.084577,24.942618],[67.084466,24.942993],[67.084406,24.943193],[67.084243,24.943675],[67.084013,24.944342],[67.083833,24.944837],[67.083616,24.945294],[67.082934,24.946809],[67.082591,24.947399],[67.082114,24.948184],[67.081219,24.949557],[67.08106,24.949791],[67.081009,24.949867],[67.079861,24.951532],[67.079525,24.952026],[67.078599,24.953383],[67.078419,24.953649],[67.077715,24.95466],[67.077622,24.954792],[67.077617,24.954822],[67.077623,24.954852],[67.077639,24.954879],[67.077664,24.9549],[67.077695,24.954913],[67.077729,24.954917]];
const LUCKY_CONN_COORDS = [[67.085401,24.943189],[67.085334,24.943184],[67.084823,24.943133],[67.084822,24.942968],[67.084883,24.942652],[67.084922,24.942465],[67.084976,24.942206],[67.085054,24.941678],[67.085095,24.941343],[67.085097,24.940976],[67.085027,24.940461],[67.085044,24.940237],[67.085079,24.939775],[67.085181,24.938873],[67.085242,24.938327],[67.085313,24.937688],[67.085378,24.937113],[67.085424,24.936703],[67.085525,24.935663],[67.085589,24.935095],[67.085686,24.934082],[67.085751,24.933403],[67.085776,24.933247],[67.085938,24.932513],[67.086,24.932215],[67.086047,24.93204],[67.086293,24.932148],[67.086375,24.932174],[67.086387,24.932173]];

// Exact geo-registered tower positions (REAL_TOWERS from src/real.js) — strictly named, never T1-T7
const TOWER_GEO = [
  { name: 'Elite',    lngLat: webToLngLat(8.32, 46.57) },
  { name: 'Oasis',    lngLat: webToLngLat(-50.53, 39.25) },
  { name: 'Imperial', lngLat: webToLngLat(-35.83, -15.92) },
  { name: 'Alpha',    lngLat: webToLngLat(30.91, 24.6) },
  { name: 'Harmony',  lngLat: webToLngLat(-39.14, -58.46) },
  { name: 'Cove',     lngLat: webToLngLat(15.83, -24.94) },
  { name: 'Nexus',    lngLat: webToLngLat(71.22, 8.53) },
];

const SITE_LNG_LAT = webToLngLat(16, -6);

// Build exact Plot LA-4 perimeter ring from site.json
function buildPlotRing() {
  const { c, r, from, to } = site.boundary.arc;
  const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]);
  const a1 = Math.atan2(to[1] - c[1], to[0] - c[0]);
  let sweep = a0 - a1;
  if (sweep < 0) sweep += Math.PI * 2;
  if (sweep > Math.PI) sweep -= Math.PI * 2;
  const arcPts = [];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const a = a0 - sweep * (i / N);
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

const GOLD = '#d8b56c';
const GOLD_BRIGHT = '#f6df9e';
const IVORY = '#fffaf0';
const TRANS_MS = 650;

const BADGE_CSS = `
.th-mk{pointer-events:none}
.th-mk-in{opacity:0;transform:translateY(8px) scale(.96);transition:opacity .45s ease,transform .45s cubic-bezier(.22,1,.36,1);pointer-events:none}
.th-mk-in.on{opacity:1;transform:translateY(0) scale(1)}
.th-pill{display:inline-flex;align-items:center;gap:7px;padding:5px 11px 5px 9px;border-radius:999px;
  background:rgba(11,10,8,.76);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
  border:1px solid rgba(229,195,120,.58);box-shadow:0 10px 26px rgba(0,0,0,.44),0 0 18px rgba(216,181,108,.18);
  color:#fbf4e6;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;white-space:nowrap}
.th-dot{width:6px;height:6px;border-radius:50%;background:#f6df9e;box-shadow:0 0 0 3px rgba(229,195,120,.26),0 0 10px #f6df9e;flex:none}
.th-name{font:600 10.5px/1 inherit;letter-spacing:.14em;text-transform:uppercase;color:#fcf6ea}
.th-meta{font:500 10px/1 inherit;letter-spacing:.06em;color:#e5c378;padding-left:6px;border-left:1px solid rgba(229,195,120,.3)}
.th-tower{display:flex;flex-direction:column;align-items:center}
.th-tower-tag{padding:4px 9px;border-radius:5px;background:rgba(11,10,8,.72);border:1px solid rgba(229,195,120,.5);
  color:#fcf5e6;font:600 10px/1 -apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;letter-spacing:.15em;text-transform:uppercase;
  box-shadow:0 6px 18px rgba(0,0,0,.42)}
.th-tower-stem{width:1px;height:16px;background:linear-gradient(180deg,rgba(229,195,120,.8),transparent)}
`;

// Strictly monotonic Mapbox line-gradient expression for a silky travelling light-pulse
function pulseGradient(phase) {
  const p = ((phase % 1) + 1) % 1;
  const w = 0.14; // pulse half-width
  // Build clean sorted stops in [0, 1]
  const raw = [
    [0.0, 'rgba(216,181,108,0.34)'],
    [Math.max(0.01, p - w), 'rgba(216,181,108,0.42)'],
    [Math.max(0.02, p - w * 0.35), 'rgba(246,223,158,0.92)'],
    [Math.min(0.97, Math.max(0.03, p)), 'rgba(255,250,240,1.0)'],
    [Math.min(0.98, p + w * 0.35), 'rgba(246,223,158,0.92)'],
    [Math.min(0.99, p + w), 'rgba(216,181,108,0.42)'],
    [1.0, 'rgba(216,181,108,0.34)'],
  ];
  const expr = ['interpolate', ['linear'], ['line-progress']];
  let lastT = -1;
  for (const [t, col] of raw) {
    const clamped = Math.max(0, Math.min(1, t));
    if (clamped <= lastT + 0.002) continue;
    expr.push(clamped, col);
    lastT = clamped;
  }
  if (lastT < 1) expr.push(1, 'rgba(216,181,108,0.34)');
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
  const markerGroups = { roads: [], lucky: [], towers: [] };

  map.on('style.load', () => {
    installed = false;
    activeGroups = new Set();
    if (pendingGroups && pendingGroups.length) {
      const toApply = pendingGroups;
      pendingGroups = null;
      setGroups(toApply);
    }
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
    const mk = new mapboxgl.Marker({ element: el, anchor: 'bottom', offset: [0, -8] }).setLngLat(lngLat).addTo(map);
    return { mk, el: inner };
  }

  function makeTowerMarker(lngLat, name) {
    const el = document.createElement('div');
    el.className = 'th-mk';
    el.innerHTML = `<div class="th-mk-in"><div class="th-tower"><div class="th-tower-tag">${name}</div><div class="th-tower-stem"></div></div></div>`;
    const inner = el.firstElementChild;
    const mk = new mapboxgl.Marker({ element: el, anchor: 'bottom', offset: [0, -18] }).setLngLat(lngLat).addTo(map);
    return { mk, el: inner };
  }

  function ensureMarkers() {
    if (markerGroups.roads.length) return;
    markerGroups.roads = [
      makeBadgeMarker([67.0992, 24.9556], 'M-9 Motorway', 'Direct Access'),
      makeBadgeMarker([67.0785, 24.9390], 'Shahrah-e-Pakistan', 'Main Frontage'),
      makeBadgeMarker([67.0853, 24.9362], 'Rashid Minhas Rd', '1 Min'),
      makeBadgeMarker(SITE_LNG_LAT, 'The Seven', 'Plot LA-4'),
    ];
    markerGroups.lucky = [
      makeBadgeMarker(LUCKY_ONE_CENTER, 'Lucky One Mall', '2 Min · 1.3 km'),
      makeBadgeMarker(SITE_LNG_LAT, 'The Seven', 'Plot LA-4'),
    ];
    markerGroups.towers = TOWER_GEO.map((t) => makeTowerMarker(t.lngLat, t.name));
  }

  function setMarkerGroup(groupKey, on) {
    ensureMarkers();
    const list = markerGroups[groupKey] || [];
    for (const item of list) item.el.classList.toggle('on', on);
  }

  function ensureInstalled() {
    if (installed) return true;
    if (!map.getStyle()) return false;

    const plotRing = buildPlotRing();

    const addSrc = (id, data, extra = {}) => {
      if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data, ...extra });
    };
    const addLyr = (spec) => {
      if (!map.getLayer(spec.id)) map.addLayer(spec);
    };

    // 1. Road Connectivity — separate lineMetrics sources so each artery has its own crisp flowing light-stream
    const roadDefs = [
      { id: 'm9', coords: M9_COORDS },
      { id: 'shahrah', coords: SHAHRAH_COORDS },
      { id: 'rashid', coords: RASHID_COORDS },
    ];
    for (const r of roadDefs) {
      addSrc(`tour-road-${r.id}`, {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: r.coords },
      }, { lineMetrics: true });

      // Soft feathered ambient aura
      addLyr({
        id: `tour-road-${r.id}-aura`,
        type: 'line',
        source: `tour-road-${r.id}`,
        slot: 'top',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': GOLD,
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 14, 15, 22, 17, 28],
          'line-blur': 10,
          'line-opacity': 0,
          'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
          'line-emissive-strength': 1,
        },
      });
      // Razor-sharp architectural gold & ivory animated pulse ribbon
      addLyr({
        id: `tour-road-${r.id}-pulse`,
        type: 'line',
        source: `tour-road-${r.id}`,
        slot: 'top',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3.2, 15, 5.2, 17, 6.8],
          'line-opacity': 0,
          'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
          'line-emissive-strength': 1,
          'line-gradient': pulseGradient(0.15),
        },
      });
    }

    // 2. Lucky One Mall — 3D Translucent Champagne-Gold Architectural Volume + Animated Connector Stream
    addSrc('tour-lucky-poly', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [LUCKY_ONE_POLY] },
    });
    addLyr({
      id: 'tour-lucky-extrusion',
      type: 'fill-extrusion',
      source: 'tour-lucky-poly',
      slot: 'top',
      paint: {
        'fill-extrusion-color': GOLD_BRIGHT,
        'fill-extrusion-height': 28,
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0,
        'fill-extrusion-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'fill-extrusion-emissive-strength': 0.85,
      },
    });
    addLyr({
      id: 'tour-lucky-glow',
      type: 'line',
      source: 'tour-lucky-poly',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': GOLD,
        'line-width': 16,
        'line-blur': 11,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-lucky-rim',
      type: 'line',
      source: 'tour-lucky-poly',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': IVORY,
        'line-width': 2.2,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });

    addSrc('tour-lucky-conn', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: LUCKY_CONN_COORDS },
    }, { lineMetrics: true });
    addLyr({
      id: 'tour-lucky-conn-aura',
      type: 'line',
      source: 'tour-lucky-conn',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': GOLD,
        'line-width': 13,
        'line-blur': 9,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-lucky-conn-pulse',
      type: 'line',
      source: 'tour-lucky-conn',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-width': 3.4,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
        'line-gradient': pulseGradient(0.2),
      },
    });

    // 3. Plot LA-4 Architectural Perimeter Halo
    addSrc('tour-plot', {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [plotRing] },
    });
    addLyr({
      id: 'tour-plot-fill',
      type: 'fill',
      source: 'tour-plot',
      slot: 'middle',
      paint: {
        'fill-color': GOLD,
        'fill-opacity': 0,
        'fill-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'fill-emissive-strength': 0.5,
      },
    });
    addLyr({
      id: 'tour-plot-glow',
      type: 'line',
      source: 'tour-plot',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': GOLD,
        'line-width': 14,
        'line-blur': 10,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-plot-core',
      type: 'line',
      source: 'tour-plot',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': IVORY,
        'line-width': 2.0,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });

    installed = true;
    return true;
  }

  // Lightweight travelling light-pulse loop (throttled ~30fps, runs ONLY while roads or lucky is active)
  function startPulseLoop() {
    if (pulseRaf) return;
    const step = (now) => {
      pulseRaf = 0;
      const wantRoads = activeGroups.has('roads');
      const wantLucky = activeGroups.has('lucky');
      if (!wantRoads && !wantLucky) return;
      if (now - pulseLast >= 33) {
        pulseLast = now;
        const base = (now * 0.00032) % 1;
        if (wantRoads) {
          safeSetPaint('tour-road-m9-pulse', 'line-gradient', pulseGradient(base));
          safeSetPaint('tour-road-shahrah-pulse', 'line-gradient', pulseGradient((base + 0.33) % 1));
          safeSetPaint('tour-road-rashid-pulse', 'line-gradient', pulseGradient((base + 0.66) % 1));
        }
        if (wantLucky) {
          safeSetPaint('tour-lucky-conn-pulse', 'line-gradient', pulseGradient((base * 1.25) % 1));
        }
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
      for (const id of ['m9', 'shahrah', 'rashid']) {
        safeSetPaint(`tour-road-${id}-aura`, 'line-opacity', on ? 0.72 : 0);
        safeSetPaint(`tour-road-${id}-pulse`, 'line-opacity', on ? 0.98 : 0);
      }
      setMarkerGroup('roads', on);
    } else if (name === 'lucky') {
      safeSetPaint('tour-lucky-extrusion', 'fill-extrusion-opacity', on ? 0.62 : 0);
      safeSetPaint('tour-lucky-glow', 'line-opacity', on ? 0.72 : 0);
      safeSetPaint('tour-lucky-rim', 'line-opacity', on ? 0.95 : 0);
      safeSetPaint('tour-lucky-conn-aura', 'line-opacity', on ? 0.48 : 0);
      safeSetPaint('tour-lucky-conn-pulse', 'line-opacity', on ? 0.98 : 0);
      setMarkerGroup('lucky', on);
    } else if (name === 'plot') {
      safeSetPaint('tour-plot-fill', 'fill-opacity', on ? 0.14 : 0);
      safeSetPaint('tour-plot-glow', 'line-opacity', on ? 0.62 : 0);
      safeSetPaint('tour-plot-core', 'line-opacity', on ? 0.92 : 0);
    } else if (name === 'towers') {
      setMarkerGroup('towers', on);
    }
  }

  const ALL_GROUPS = ['roads', 'lucky', 'plot', 'towers'];

  let retryTimer = 0;
  function setGroups(names = []) {
    const next = new Set(names);
    // Always toggle editorial badges immediately (zero dependency on style idle)
    setMarkerGroup('roads', next.has('roads'));
    setMarkerGroup('lucky', next.has('lucky'));
    setMarkerGroup('towers', next.has('towers'));

    let ok = false;
    try { ok = ensureInstalled(); } catch { ok = false; }
    if (!ok) {
      pendingGroups = [...next];
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (pendingGroups) {
          const toApply = pendingGroups;
          pendingGroups = null;
          setGroups(toApply);
        }
      }, 220);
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
    setMarkerGroup('towers', false);
    activeGroups = new Set();
  }

  return { setGroups, clearAll };
}
