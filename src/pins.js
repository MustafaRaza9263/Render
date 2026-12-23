// Sales PR-1: toggleable luxury gold pins (CSS2D) for on-site amenities and nearby Karachi landmarks.
// Landmark pins sit on the outer ring along their real compass bearings (from OSM positions, registered with
// road_network.json meta.registration) and fade in only when the camera is pulled back (> ~260 m), so close-ups stay clean.
// No per-frame allocation: update() reuses scratch objects and runs only on rendered frames.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

const CENTRE = [16, -6];
// true-north / east unit vectors in web XZ (walk_data.js NORTH / EAST)
const NORTH = [-0.5651, 0.825], EAST = [0.825, 0.5651];
const RING = 470;            // landmark ring radius (m)
const FAR_IN = 250, FAR_FULL = 330;   // camera distance from the compound where landmark pins fade in

// bearing = degrees clockwise from true north, measured from the plot
const LANDMARKS = [
  { id: 'shahrah', name: 'Shahrah-e-Pakistan', time: '1 min', bearing: 18, text: 'Shahrah-e-Pakistan runs right past the main gate: about a minute from the entrance.' },
  { id: 'rashidminhas', name: 'Rashid Minhas Rd', time: '2 min', bearing: 88, text: 'Rashid Minhas Road and its interchange sit beside the plot, about 2 minutes away.' },
  { id: 'luckyone', name: 'LuckyOne Mall', time: '5 min', bearing: 174.7, text: 'LuckyOne Mall, one of Karachi\'s largest malls, is about 5 minutes\' drive south.' },
  { id: 'airport', name: 'Jinnah Intl Airport', time: '15 min', bearing: 118.8, text: 'Jinnah International Airport is about 15 minutes\' drive to the east.' },
  { id: 'agakhan', name: 'Aga Khan Hospital', time: '12 min', bearing: 192.0, text: 'Aga Khan University Hospital on Stadium Road is about 12 minutes\' drive away.' },
];

const AMENITIES = [
  { id: 'connect', name: 'The Connect @ 20F', pos: [-6, 80, 18], text: 'Sky-bridge amenity deck linking all seven towers: pool, gym, lounges and rooftop gardens.', view: { pos: [-78, 104, 128], tgt: [-4, 72, 16], fov: 40 } },
  { id: 'courtyard', name: 'Podium Courtyard', pos: [-4, 27, 4], text: 'Landscaped, car-free podium courtyard framed by all seven towers.', view: { pos: [-30, 64, 70], tgt: [-2, 22, 2], fov: 46 } },
  { id: 'lobby', name: 'Grand Lobby', pos: [-23.6, 11, 76], text: 'Grand arrival lobby and drop-off at the main gate on Shahrah-e-Pakistan.', view: { pos: [-52, 16, 160], tgt: [-22, 8, 70], fov: 44 } },
  { id: 'retail', name: 'Retail Promenade', pos: [52, 10, 66], text: 'Retail frontage along the curved podium facing the interchange.', view: { pos: [128, 24, 150], tgt: [52, 8, 62], fov: 44 } },
];

function bearingDir(b) {
  const r = b * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  return [NORTH[0] * c + EAST[0] * s, NORTH[1] * c + EAST[1] * s];
}

const CSS = `
.sp-pin{pointer-events:auto;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:0;transform:translateY(-50%);
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;-webkit-tap-highlight-color:transparent;
  transition:opacity .45s ease;will-change:opacity}
.sp-pin .sp-lbl{display:flex;align-items:center;gap:7px;white-space:nowrap;padding:6px 12px 6px 9px;border-radius:999px;
  background:rgba(18,16,14,.62);-webkit-backdrop-filter:blur(16px) saturate(1.6);backdrop-filter:blur(16px) saturate(1.6);
  box-shadow:0 8px 26px rgba(0,0,0,.32),inset 0 0 0 .5px rgba(229,185,99,.55);color:#f6efe2;font:600 12.5px/1 inherit;letter-spacing:.02em;
  transition:transform .25s cubic-bezier(.2,1.1,.3,1),background .25s}
.sp-pin:hover .sp-lbl{transform:translateY(-2px) scale(1.04);background:rgba(28,24,18,.78)}
.sp-pin .sp-dot{width:7px;height:7px;border-radius:50%;background:#e5b963;box-shadow:0 0 0 3px rgba(229,185,99,.28),0 0 10px rgba(229,185,99,.9);flex:none}
.sp-pin .sp-time{color:#e5b963;font-weight:600}
.sp-pin .sp-stem{width:1px;height:22px;background:linear-gradient(rgba(229,185,99,.95),rgba(229,185,99,.15))}
.sp-pin .sp-foot{width:6px;height:6px;border-radius:50%;background:#e5b963;box-shadow:0 0 8px rgba(229,185,99,.9)}
.sp-pin.far .sp-lbl{font-weight:500}
.sp-pin.off{opacity:0!important;pointer-events:none}
body.walking .sp-pin,body.tour-on .sp-pin.far{opacity:0!important;pointer-events:none}
.sp-card{position:fixed;left:50%;bottom:26px;z-index:14;transform:translate3d(-50%,16px,0);opacity:0;visibility:hidden;
  transition:transform .5s cubic-bezier(.2,1.1,.3,1),opacity .3s,visibility 0s linear .5s;display:flex;align-items:center;gap:14px;
  max-width:min(520px,calc(100vw - 28px));padding:14px 14px 14px 18px;border-radius:18px;color:#f6efe2;
  background:rgba(18,16,14,.66);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);
  box-shadow:0 18px 50px rgba(0,0,0,.38),inset 0 0 0 .5px rgba(229,185,99,.45);
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
.sp-card.on{transform:translate3d(-50%,0,0);opacity:1;visibility:visible;transition:transform .5s cubic-bezier(.2,1.1,.3,1),opacity .3s}
.sp-card .sp-k{font:600 10.5px/1 inherit;letter-spacing:.18em;text-transform:uppercase;color:#e5b963}
.sp-card h3{margin:5px 0 4px;font:600 18px/1.15 Georgia,"Times New Roman",serif;letter-spacing:.02em}
.sp-card p{margin:0;font:400 13px/1.4 inherit;color:rgba(246,239,226,.78)}
.sp-card button{flex:none;appearance:none;border:0;width:32px;height:32px;border-radius:50%;cursor:pointer;color:#f6efe2;background:rgba(255,255,255,.1);font-size:16px;line-height:1}
body.walking .sp-card{display:none}
@media (max-width:768px){.sp-card{bottom:calc(84px + env(safe-area-inset-bottom))}.sp-pin .sp-lbl{font-size:11.5px;padding:5px 10px 5px 8px}}
`;

/**
 * host: { scene, camera, controls, flyTo(pos, tgt, fov), requestRender, isWalking() }
 */
export function createPins(host) {
  if (!document.getElementById('sp-style')) { const s = document.createElement('style'); s.id = 'sp-style'; s.textContent = CSS; document.head.appendChild(s); }
  const group = new THREE.Group();
  group.name = 'sales-pins';
  host.scene.add(group);
  const pins = [];
  let on = true;

  const card = document.createElement('div');
  card.className = 'sp-card';
  card.setAttribute('role', 'status');
  card.innerHTML = '<div><div class="sp-k"></div><h3></h3><p></p></div><button type="button" aria-label="Dismiss">\u00d7</button>';
  document.body.appendChild(card);
  card.querySelector('button').onclick = () => card.classList.remove('on');

  function showCard(kind, title, text) {
    card.querySelector('.sp-k').textContent = kind;
    card.querySelector('h3').textContent = title;
    card.querySelector('p').textContent = text;
    card.classList.add('on');
  }

  function add(def, kind) {
    const el = document.createElement('div');
    el.className = 'sp-pin' + (kind === 'far' ? ' far' : '');
    const label = kind === 'far'
      ? `<span class="sp-lbl"><span class="sp-dot"></span><span>${def.name}</span><span class="sp-time">\u00b7 ${def.time}</span></span>`
      : `<span class="sp-lbl"><span class="sp-dot"></span><span>${def.name}</span></span>`;
    el.innerHTML = label + '<span class="sp-stem"></span><span class="sp-foot"></span>';
    const o = new CSS2DObject(el);
    o.center.set(0.5, 1);
    o.position.set(...def.pos);
    group.add(o);
    const pin = { def, kind, el, o, farAlpha: kind === 'far' ? 0 : 1 };
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (host.isWalking && host.isWalking()) return;
      host.onPick && host.onPick();
      if (kind === 'far') {
        // curated pull-back framing that keeps the pin and the compound in view
        const dx = def.pos[0] - CENTRE[0], dz = def.pos[2] - CENTRE[1], L = Math.hypot(dx, dz) || 1;
        const px = CENTRE[0] - dx / L * 520, pz = CENTRE[1] - dz / L * 520;
        host.flyTo([px, 330, pz], [CENTRE[0] + dx / L * 120, 20, CENTRE[1] + dz / L * 120], 40);
        showCard('Nearby \u00b7 ' + def.time, def.name, def.text);
      } else {
        host.flyTo(def.view.pos, def.view.tgt, def.view.fov);
        showCard('On site', def.name, def.text);
      }
    });
    pins.push(pin);
  }

  for (const a of AMENITIES) add(a, 'site');
  for (const l of LANDMARKS) {
    const [dx, dz] = bearingDir(l.bearing);
    add({ ...l, pos: [CENTRE[0] + dx * RING, 4, CENTRE[1] + dz * RING] }, 'far');
  }

  function setOn(v) {
    on = v;
    group.visible = v;
    if (!v) card.classList.remove('on');
    apply();
    host.requestRender();
  }

  let lastFar = -1;
  function apply() {
    for (const p of pins) {
      const a = p.kind === 'far' ? p.farAlpha : 1;
      p.el.style.opacity = a >= 0.999 ? '' : a.toFixed(3);
      p.el.classList.toggle('off', !on || a < 0.02);
    }
  }
  /** Called once per rendered frame. */
  function update(camera) {
    if (!on) return;
    const dx = camera.position.x - CENTRE[0], dy = camera.position.y, dz = camera.position.z - CENTRE[1];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const k = Math.min(1, Math.max(0, (d - FAR_IN) / (FAR_FULL - FAR_IN)));
    if (Math.abs(k - lastFar) < 0.01) return;
    lastFar = k;
    for (const p of pins) if (p.kind === 'far') p.farAlpha = k * k * (3 - 2 * k);
    apply();
  }

  return { setOn, update, isOn: () => on, hideCard: () => card.classList.remove('on'), pins };
}
