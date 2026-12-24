// GPU-accelerated Mapbox GeoJSON highlight layers for the Cinematic Guided Tour.
// Lazily installed ONCE on first tour start; visibility changes use Mapbox native GPU paint transitions (0 JS per frame).
import site from './data/site.json';
import { webToLngLat } from './mapboxHost.js';

// Verified OSM building footprint for Lucky One Mall (Rashid Minhas Rd, Karachi)
export const LUCKY_ONE_CENTER = [67.087091, 24.932293];
const LUCKY_ONE_POLY = [[67.086445,24.932959],[67.086454,24.932848],[67.086476,24.932599],[67.086537,24.932603],[67.08656,24.932328],[67.086449,24.93232],[67.086456,24.932239],[67.086632,24.932252],[67.086672,24.93178],[67.08651,24.931769],[67.086515,24.931714],[67.086557,24.931717],[67.08657,24.931565],[67.08789,24.931658],[67.087838,24.932265],[67.087734,24.932258],[67.087703,24.932615],[67.087636,24.93261],[67.0876,24.933038],[67.086902,24.932989],[67.086908,24.932915],[67.086694,24.9329],[67.086687,24.932976],[67.086445,24.932959]];

// Verified OSM road-snapped polylines (zero U-turns, aligned to Mapbox Standard 3D roads)
const M9_COORDS = [[67.08742,24.94617],[67.087532,24.946251],[67.0878,24.946446],[67.088067,24.946649],[67.088173,24.946743],[67.089807,24.948056],[67.090933,24.949],[67.092263,24.950079],[67.092889,24.950608],[67.092915,24.950632],[67.093302,24.950932],[67.09352,24.951107],[67.093916,24.951396],[67.094508,24.95186],[67.096463,24.953395],[67.097471,24.954197],[67.098068,24.954663],[67.098412,24.954939],[67.100258,24.956425],[67.100401,24.956536],[67.102875,24.958539],[67.104124,24.959533],[67.104902,24.96013],[67.105127,24.960315],[67.105161,24.960342],[67.105966,24.961002],[67.106764,24.961671],[67.107506,24.962316],[67.107707,24.962492],[67.108109,24.962869],[67.108851,24.963599],[67.110318,24.965118],[67.111577,24.966433],[67.113469,24.968467],[67.113878,24.968918],[67.114177,24.969342],[67.115052,24.970269]];
const SHAHRAH_COORDS = [[67.071506,24.933493],[67.072842,24.934542],[67.073369,24.934956],[67.073877,24.935342],[67.074948,24.936187],[67.075885,24.936932],[67.076771,24.937651],[67.077867,24.938512],[67.078451,24.939002],[67.078713,24.939234],[67.080239,24.940422],[67.080375,24.940532],[67.080602,24.94071],[67.080751,24.940834],[67.081217,24.941221],[67.082188,24.941973],[67.082808,24.942453],[67.083302,24.942842],[67.084003,24.943424],[67.084346,24.943685],[67.084644,24.943919],[67.084818,24.944056],[67.085162,24.944343],[67.085839,24.944891],[67.086019,24.945043],[67.086196,24.945193],[67.086442,24.945381],[67.087397,24.946153],[67.08742,24.94617]];
const RASHID_COORDS = [[67.093599,24.919402],[67.093919,24.919628],[67.093582,24.920066],[67.09371,24.920156],[67.09394,24.920318],[67.094417,24.920655],[67.094118,24.921016],[67.094011,24.921288],[67.09352,24.921894],[67.093333,24.922125],[67.092306,24.923407],[67.09184,24.923935],[67.091381,24.924494],[67.091285,24.924613],[67.09114,24.924793],[67.091004,24.924975],[67.09089,24.925127],[67.090272,24.925829],[67.089964,24.92619],[67.089372,24.926882],[67.089002,24.927329],[67.088461,24.927925],[67.088226,24.928184],[67.088019,24.928412],[67.087225,24.929338],[67.086702,24.930023],[67.086522,24.930269],[67.086392,24.930447],[67.086138,24.930855],[67.086018,24.931147],[67.085937,24.931357],[67.085897,24.931499],[67.085775,24.931934],[67.085708,24.932171],[67.085587,24.932883],[67.085562,24.933035],[67.085546,24.933205],[67.085522,24.933498],[67.085483,24.934002],[67.085431,24.934568],[67.085313,24.935668],[67.085167,24.936816],[67.085144,24.937054],[67.085045,24.938039],[67.085001,24.938504],[67.084979,24.938747],[67.084968,24.938856],[67.084874,24.939804],[67.08484,24.940211],[67.084835,24.940258],[67.084831,24.940341],[67.084805,24.940808],[67.084789,24.941321],[67.084734,24.941822],[67.084652,24.942293],[67.084577,24.942618],[67.084466,24.942993],[67.084406,24.943193],[67.084243,24.943675],[67.084013,24.944342],[67.083833,24.944837],[67.083616,24.945294],[67.082934,24.946809],[67.082591,24.947399],[67.082114,24.948184],[67.081219,24.949557],[67.08106,24.949791],[67.081009,24.949867],[67.079861,24.951532],[67.079525,24.952026],[67.078599,24.953383],[67.078419,24.953649],[67.077715,24.95466],[67.077622,24.954792],[67.077617,24.954822],[67.077623,24.954852],[67.077639,24.954879],[67.077664,24.9549],[67.077695,24.954913],[67.077729,24.954917]];
const LUCKY_CONN_COORDS = [[67.085401,24.943189],[67.085334,24.943184],[67.084823,24.943133],[67.084822,24.942968],[67.084883,24.942652],[67.084922,24.942465],[67.084976,24.942206],[67.085054,24.941678],[67.085095,24.941343],[67.085097,24.940976],[67.085027,24.940461],[67.085044,24.940237],[67.085079,24.939775],[67.085181,24.938873],[67.085242,24.938327],[67.085313,24.937688],[67.085378,24.937113],[67.085424,24.936703],[67.085525,24.935663],[67.085589,24.935095],[67.085686,24.934082],[67.085751,24.933403],[67.085776,24.933247],[67.085938,24.932513],[67.086,24.932215],[67.086047,24.93204],[67.086293,24.932148],[67.086375,24.932174],[67.086387,24.932173]];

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

// Central landscaped car-free courtyard outline (between front, mid, and rear tower rows)
function buildCourtyardRing() {
  const pts = [
    [-34, 24], [2, 34], [28, 12], [20, -18], [-22, -32], [-42, -8], [-34, 24],
  ];
  return pts.map(([x, z]) => webToLngLat(x, z));
}

// The Connect @ 20F skybridge spine linking the seven towers
function buildConnectLines() {
  // Tower centers from road_network.json: Oasis(-50.5,39.3), Elite(8.3,46.6), Imperial(-35.8,-15.9),
  // Alpha(30.9,24.6), Harmony(-39.1,-58.5), Cove(15.8,-24.9), Nexus(71.2,8.5)
  const paths = [
    [[-50.5, 39.3], [8.3, 46.6], [30.9, 24.6], [71.2, 8.5]],
    [[-50.5, 39.3], [-35.8, -15.9], [-39.1, -58.5]],
    [[-35.8, -15.9], [15.8, -24.9], [71.2, 8.5]],
    [[8.3, 46.6], [-35.8, -15.9]],
    [[30.9, 24.6], [15.8, -24.9]],
  ];
  return paths.map((p) => p.map(([x, z]) => webToLngLat(x, z)));
}

const GOLD = '#d8b56c';
const GOLD_BRIGHT = '#f5dea6';
const IVORY = '#fff6df';
const TRANS_MS = 650;

export function createTourHighlights(map) {
  let installed = false;
  let activeGroups = new Set();
  let pendingGroups = null;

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
    try {
      map.setPaintProperty(layerId, prop, value);
    } catch {
      // style reload or layer unavailable
    }
  }

  function ensureInstalled() {
    if (installed && map.getSource('tour-roads')) return true;
    if (!map.isStyleLoaded()) return false;

    const plotRing = buildPlotRing();
    const courtyardRing = buildCourtyardRing();
    const connectLines = buildConnectLines();

    const addSrc = (id, data) => {
      if (!map.getSource(id)) {
        map.addSource(id, { type: 'geojson', data });
      }
    };

    const addLyr = (spec) => {
      if (!map.getLayer(spec.id)) {
        try {
          map.addLayer(spec);
        } catch {
          // fallback without slot if style variant rejects it
          const copy = { ...spec };
          delete copy.slot;
          try { map.addLayer(copy); } catch { /* ignore */ }
        }
      }
    };

    // 1. Connectivity roads (M-9, Shahrah-e-Pakistan, Rashid Minhas Rd)
    addSrc('tour-roads', {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { road: 'M-9 Motorway' }, geometry: { type: 'LineString', coordinates: M9_COORDS } },
        { type: 'Feature', properties: { road: 'Shahrah-e-Pakistan' }, geometry: { type: 'LineString', coordinates: SHAHRAH_COORDS } },
        { type: 'Feature', properties: { road: 'Rashid Minhas Rd' }, geometry: { type: 'LineString', coordinates: RASHID_COORDS } },
      ],
    });

    addLyr({
      id: 'tour-roads-glow',
      type: 'line',
      source: 'tour-roads',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': GOLD,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 8, 15, 14, 17, 18],
        'line-blur': 7,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-roads-core',
      type: 'line',
      source: 'tour-roads',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': GOLD_BRIGHT,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2.2, 15, 3.6, 17, 4.5],
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });

    // Minimal architectural road callout labels
    addSrc('tour-road-labels', {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { title: 'M-9 MOTORWAY' }, geometry: { type: 'Point', coordinates: [67.0975, 24.9544] } },
        { type: 'Feature', properties: { title: 'SHAHRAH-E-PAKISTAN' }, geometry: { type: 'Point', coordinates: [67.0785, 24.9390] } },
        { type: 'Feature', properties: { title: 'RASHID MINHAS RD' }, geometry: { type: 'Point', coordinates: [67.0872, 24.9293] } },
      ],
    });
    addLyr({
      id: 'tour-road-labels-layer',
      type: 'symbol',
      source: 'tour-road-labels',
      slot: 'top',
      layout: {
        'text-field': ['get', 'title'],
        'text-font': ['DIN Pro Medium', 'Arial Unicode MS Bold'],
        'text-size': 11,
        'text-letter-spacing': 0.16,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': IVORY,
        'text-halo-color': 'rgba(14, 12, 10, 0.88)',
        'text-halo-width': 2,
        'text-halo-blur': 0.5,
        'text-opacity': 0,
        'text-opacity-transition': { duration: 500, delay: 120 },
      },
    });

    // 2. Lucky One Mall highlight (exact OSM polygon + connector to Plot LA-4 + callout)
    addSrc('tour-lucky', {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { kind: 'mall' }, geometry: { type: 'Polygon', coordinates: [LUCKY_ONE_POLY] } },
      ],
    });
    addSrc('tour-lucky-conn', {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { kind: 'conn' }, geometry: { type: 'LineString', coordinates: LUCKY_CONN_COORDS } },
      ],
    });
    addSrc('tour-lucky-label', {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { title: 'LUCKY ONE MALL · 2 MIN' }, geometry: { type: 'Point', coordinates: LUCKY_ONE_CENTER } },
      ],
    });

    addLyr({
      id: 'tour-lucky-fill',
      type: 'fill',
      source: 'tour-lucky',
      slot: 'top',
      paint: {
        'fill-color': GOLD,
        'fill-opacity': 0,
        'fill-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'fill-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-lucky-glow',
      type: 'line',
      source: 'tour-lucky',
      slot: 'top',
      paint: {
        'line-color': GOLD,
        'line-width': 12,
        'line-blur': 6,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-lucky-outline',
      type: 'line',
      source: 'tour-lucky',
      slot: 'top',
      paint: {
        'line-color': GOLD_BRIGHT,
        'line-width': 2.6,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-lucky-conn-glow',
      type: 'line',
      source: 'tour-lucky-conn',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': GOLD,
        'line-width': 8,
        'line-blur': 5,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 80 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-lucky-conn-core',
      type: 'line',
      source: 'tour-lucky-conn',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': IVORY,
        'line-width': 2.2,
        'line-dasharray': [2.5, 2],
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 80 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-lucky-label-layer',
      type: 'symbol',
      source: 'tour-lucky-label',
      slot: 'top',
      layout: {
        'text-field': ['get', 'title'],
        'text-font': ['DIN Pro Medium', 'Arial Unicode MS Bold'],
        'text-size': 12,
        'text-letter-spacing': 0.16,
        'text-offset': [0, -1.8],
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': IVORY,
        'text-halo-color': 'rgba(14, 12, 10, 0.9)',
        'text-halo-width': 2.2,
        'text-opacity': 0,
        'text-opacity-transition': { duration: 500, delay: 120 },
      },
    });

    // 3. Plot LA-4 boundary architectural halo
    addSrc('tour-plot', {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [plotRing] } },
      ],
    });
    addLyr({
      id: 'tour-plot-glow',
      type: 'line',
      source: 'tour-plot',
      slot: 'top',
      paint: {
        'line-color': GOLD,
        'line-width': 10,
        'line-blur': 6,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-plot-line',
      type: 'line',
      source: 'tour-plot',
      slot: 'top',
      paint: {
        'line-color': GOLD_BRIGHT,
        'line-width': 2.2,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });

    // 4. Courtyard podium highlight ring
    addSrc('tour-courtyard', {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [courtyardRing] } },
      ],
    });
    addLyr({
      id: 'tour-courtyard-fill',
      type: 'fill',
      source: 'tour-courtyard',
      slot: 'middle',
      paint: {
        'fill-color': GOLD,
        'fill-opacity': 0,
        'fill-opacity-transition': { duration: TRANS_MS, delay: 0 },
      },
    });
    addLyr({
      id: 'tour-courtyard-line',
      type: 'line',
      source: 'tour-courtyard',
      slot: 'top',
      paint: {
        'line-color': GOLD_BRIGHT,
        'line-width': 2.0,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });

    // 5. The Connect @ 20F skybridge network trace
    addSrc('tour-connect', {
      type: 'FeatureCollection',
      features: connectLines.map((coords) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: coords },
      })),
    });
    addLyr({
      id: 'tour-connect-glow',
      type: 'line',
      source: 'tour-connect',
      slot: 'top',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': GOLD,
        'line-width': 9,
        'line-blur': 6,
        'line-opacity': 0,
        'line-opacity-transition': { duration: TRANS_MS, delay: 0 },
        'line-emissive-strength': 1,
      },
    });
    addLyr({
      id: 'tour-connect-core',
      type: 'line',
      source: 'tour-connect',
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

  function applyGroup(name, on) {
    if (name === 'roads') {
      safeSetPaint('tour-roads-glow', 'line-opacity', on ? 0.55 : 0);
      safeSetPaint('tour-roads-core', 'line-opacity', on ? 0.92 : 0);
      safeSetPaint('tour-road-labels-layer', 'text-opacity', on ? 0.95 : 0);
    } else if (name === 'lucky') {
      safeSetPaint('tour-lucky-fill', 'fill-opacity', on ? 0.22 : 0);
      safeSetPaint('tour-lucky-glow', 'line-opacity', on ? 0.62 : 0);
      safeSetPaint('tour-lucky-outline', 'line-opacity', on ? 0.96 : 0);
      safeSetPaint('tour-lucky-conn-glow', 'line-opacity', on ? 0.45 : 0);
      safeSetPaint('tour-lucky-conn-core', 'line-opacity', on ? 0.9 : 0);
      safeSetPaint('tour-lucky-label-layer', 'text-opacity', on ? 1 : 0);
    } else if (name === 'plot') {
      safeSetPaint('tour-plot-glow', 'line-opacity', on ? 0.5 : 0);
      safeSetPaint('tour-plot-line', 'line-opacity', on ? 0.92 : 0);
    } else if (name === 'courtyard') {
      safeSetPaint('tour-courtyard-fill', 'fill-opacity', on ? 0.14 : 0);
      safeSetPaint('tour-courtyard-line', 'line-opacity', on ? 0.85 : 0);
    } else if (name === 'connect') {
      safeSetPaint('tour-connect-glow', 'line-opacity', on ? 0.48 : 0);
      safeSetPaint('tour-connect-core', 'line-opacity', on ? 0.88 : 0);
    }
  }

  const ALL_GROUPS = ['roads', 'lucky', 'plot', 'courtyard', 'connect'];

  function setGroups(names = []) {
    if (!ensureInstalled()) {
      pendingGroups = [...names];
      return;
    }
    pendingGroups = null;
    const next = new Set(names);
    for (const g of ALL_GROUPS) {
      const want = next.has(g);
      const had = activeGroups.has(g);
      if (want !== had) applyGroup(g, want);
    }
    activeGroups = next;
    map.triggerRepaint();
  }

  function clearAll() {
    pendingGroups = null;
    if (!installed) return;
    for (const g of ALL_GROUPS) applyGroup(g, false);
    activeGroups = new Set();
    map.triggerRepaint();
  }

  return { ensureInstalled, setGroups, clearAll };
}
