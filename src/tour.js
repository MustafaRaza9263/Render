// Hollywood-Grade Cinematic Guided Tour for The Seven (8 chapters, ~101 s)
// - Synced studio neural voiceover narration + procedural Web Audio API luxury film score (lazy-loaded on tour start)
// - Animated flowing architectural light-streams on M-9, Shahrah-e-Pakistan & Rashid Minhas Rd + 3D Lucky One Mall extrusion
// - Seamless crossfade into Three.js Courtyard Look-Up (Ch 5) & Walking Inside The Connect @ 20F (Ch 6)
// - Strict tower naming: Elite, Oasis, Imperial, Alpha, Harmony, Cove, Nexus (never T1-T7)
import * as THREE from 'three';
import { webToLngLat } from './mapboxHost.js';
import { createTourHighlights, LUCKY_ONE_CENTER } from './tourHighlights.js';
import { createTourAudio } from './tourAudio.js';
import { TOWER_CALLOUTS_3D, CONNECT_CALLOUTS_3D } from './courtyardView.js';

const SITE = webToLngLat(16, -6);
const INTERCHANGE = [67.0878, 24.9448];
const LUCKY_MID = [
  (SITE[0] + LUCKY_ONE_CENTER[0]) * 0.5,
  (SITE[1] + LUCKY_ONE_CENTER[1]) * 0.5,
];
const RESIDENCES = webToLngLat(12, 4);

const CHAPTERS = [
  {
    eyebrow: 'THE SEVEN · KARACHI',
    title: 'A Landmark Above the Skyline',
    caption: 'High above Karachi, a new architectural signature emerges — seven 35-storey towers rising as one landmark on Plot LA-4.',
    dur: 13.4,
    transDur: 0.4,
    mode: 'day',
    clouds: true,
    highlights: ['plot'],
    chips: ['Plot LA-4 · FB Area Block 21', '7 Towers · 35 Storeys'],
    from: { center: [67.0815, 24.9405], zoom: 11.45, pitch: 22, bearing: 124 },
    to:   { center: SITE,               zoom: 14.55, pitch: 52, bearing: 148 },
  },
  {
    eyebrow: 'CITY CONNECTIVITY',
    title: 'Direct Arterial Access',
    caption: 'Anchored at the Shahrah-e-Pakistan × Rashid Minhas interchange, with seamless access to the M-9 Motorway.',
    dur: 11.6,
    transDur: 1.5,
    mode: 'dusk', // Refined evening contrast so champagne-gold flowing road light-streams pop cleanly
    highlights: ['roads', 'plot'],
    chips: ['M-9 Motorway', 'Shahrah-e-Pakistan', 'Rashid Minhas Rd'],
    from: { center: INTERCHANGE, zoom: 13.65, pitch: 52, bearing: 128 },
    to:   { center: INTERCHANGE, zoom: 14.75, pitch: 58, bearing: 166 },
  },
  {
    eyebrow: 'NEIGHBORHOOD LANDMARK',
    title: 'Steps From Lucky One Mall',
    caption: 'Just two minutes down Rashid Minhas Road lies Karachi’s premier retail, cinema, and dining destination.',
    dur: 12.2,
    transDur: 1.6,
    mode: 'dusk',
    highlights: ['lucky', 'plot'],
    chips: ['Lucky One Mall · 1.3 km', '2 Min Drive · Rashid Minhas Rd'],
    from: { center: LUCKY_MID,        zoom: 15.10, pitch: 58, bearing: 166 },
    to:   { center: LUCKY_ONE_CENTER, zoom: 16.05, pitch: 63, bearing: 202 },
  },
  {
    eyebrow: 'PLOT LA-4 MASTERPLAN',
    title: 'Seven Iconic Towers',
    caption: 'Elite, Oasis, Imperial, Alpha, Harmony, Cove, and Nexus — sculpted in harmony around a private urban sanctuary.',
    dur: 12.4,
    transDur: 1.8,
    mode: 'day',
    highlights: ['plot', 'towers'],
    chips: ['Elite', 'Oasis', 'Imperial', 'Alpha', 'Harmony', 'Cove', 'Nexus'],
    from: { center: SITE, zoom: 16.10, pitch: 60, bearing: 178 },
    to:   { center: SITE, zoom: 16.75, pitch: 64, bearing: 108 },
  },
  {
    eyebrow: 'INSIDE THE COMPOUND',
    title: 'Car-Free Courtyard Living',
    caption: 'Step into a serene, car-free landscaped courtyard where lush podium gardens open dramatically to 35 storeys overhead.',
    dur: 12.9,
    transDur: 0.7,
    mode: 'day',
    highlights: [],
    chips: ['Car-Free Landscaped Courtyard', 'Podium Gardens', '35-Storey Towers'],
    // True upward-looking Three.js camera standing inside the courtyard looking UP at the towers & Connect @ 20F!
    threeShot: {
      posFrom:  new THREE.Vector3(-16.0, 29.8, 16.0),
      posTo:    new THREE.Vector3(-6.0, 30.2, 6.0),
      lookFrom: new THREE.Vector3(16.0, 44.0, -14.0),
      lookTo:   new THREE.Vector3(12.0, 112.0, -12.0),
      fovFrom:  54,
      fovTo:    64,
      callouts: TOWER_CALLOUTS_3D,
    },
  },
  {
    eyebrow: 'THE CONNECT @ 20F',
    title: 'Elevated Skybridge Community',
    caption: 'Walk The Connect on the 20th floor — uniting all seven towers with an infinity sky pool, wellness club, lounges, and gardens.',
    dur: 13.5,
    transDur: 0.7,
    mode: 'day',
    highlights: [],
    chips: ['Infinity Sky Pool', 'Fitness & Wellness Club', 'Sky Lounges', 'Rooftop Gardens'],
    // Smooth Steadicam glide right along the real 20th-floor skybridge deck (y = 74.08 m, eye = 75.95 m) between glass rails!
    threeShot: {
      posFrom:  new THREE.Vector3(-41.5, 75.95, 14.5),
      posTo:    new THREE.Vector3(-32.2, 75.95, -0.8),
      lookFrom: new THREE.Vector3(10.0, 82.0, 24.0),
      lookTo:   new THREE.Vector3(18.0, 96.0, 2.0),
      fovFrom:  56,
      fovTo:    52,
      callouts: CONNECT_CALLOUTS_3D,
    },
  },
  {
    eyebrow: 'TAILORED RESIDENCES',
    title: '2 to 6 Bed Luxury Apartments',
    caption: 'Across 29 residential floors, discover tailored 2 to 6 bedroom residences crafted for natural light, privacy, and sweeping views.',
    dur: 13.4,
    transDur: 1.5,
    mode: 'day',
    highlights: ['plot'],
    specs: [
      { beds: '2 Bed', towers: 'Imperial · Alpha' },
      { beds: '3 Bed', towers: 'Harmony · Cove · Nexus' },
      { beds: '4 Bed', towers: 'Elite · Oasis' },
      { beds: '5 Bed', towers: 'Oasis' },
      { beds: '6 Bed', towers: 'Nexus' },
    ],
    from: { center: RESIDENCES, zoom: 16.80, pitch: 64, bearing: 158 },
    to:   { center: RESIDENCES, zoom: 17.08, pitch: 62, bearing: 92 },
  },
  {
    eyebrow: 'SKYLINE FINALE',
    title: 'Golden Hour to Nightfall',
    caption: 'As golden hour gives way to evening, The Seven illuminates the Karachi skyline — a new standard of vertical living.',
    dur: 11.8,
    transDur: 1.5,
    mode: 'dusk',
    midMode: 'night',
    midAt: 0.46,
    highlights: ['plot'],
    chips: ['Panoramic City Views', 'Dusk & Night Illumination'],
    from: { center: SITE, zoom: 16.55, pitch: 66, bearing: 118 },
    to:   { center: SITE, zoom: 15.55, pitch: 54, bearing: 208 },
  },
];

const CSS = `
/* Hide standard app chrome during cinema tour for pure unobstructed widescreen */
body.tour-on #ui,body.tour-on .mapboxgl-ctrl-bottom-right,body.tour-on .mapboxgl-ctrl-bottom-left{
  opacity:0 !important;pointer-events:none !important;transition:opacity .45s ease}
/* Cinema widescreen letterbox & radial vignette */
.st-letter{position:fixed;left:0;right:0;z-index:14;height:40px;background:#070605;pointer-events:none;
  transition:transform .75s cubic-bezier(.22,1,.36,1);will-change:transform}
.st-letter.top{top:0;transform:translate3d(0,-100%,0);border-bottom:1px solid rgba(216,181,108,.12)}
.st-letter.bot{bottom:0;transform:translate3d(0,100%,0);border-top:1px solid rgba(216,181,108,.12)}
body.tour-on .st-letter.top,body.tour-on .st-letter.bot{transform:translate3d(0,0,0)}
.st-vig{position:fixed;inset:0;z-index:13;pointer-events:none;opacity:0;
  background:
    linear-gradient(16deg,rgba(7,6,5,.78) 0%,rgba(7,6,5,.42) 32%,transparent 62%),
    radial-gradient(ellipse at 50% 46%,transparent 50%,rgba(6,5,4,.58) 100%);
  transition:opacity .75s ease}
body.tour-on .st-vig{opacity:1}

/* GPU-composited volumetric cloud veil for Chapter 1 descent */
.st-clouds{position:fixed;inset:-14%;z-index:14;pointer-events:none;opacity:0;transform:scale(1);
  will-change:opacity,transform;
  background:
    radial-gradient(ellipse 68% 48% at 22% 32%,rgba(250,248,243,.95) 0%,rgba(235,239,245,.58) 46%,transparent 76%),
    radial-gradient(ellipse 74% 52% at 78% 40%,rgba(252,250,246,.94) 0%,rgba(232,237,244,.54) 48%,transparent 78%),
    radial-gradient(ellipse 88% 60% at 50% 64%,rgba(248,246,241,.92) 0%,rgba(229,234,242,.46) 52%,transparent 80%),
    linear-gradient(180deg,rgba(245,247,250,.92) 0%,rgba(236,241,247,.72) 55%,rgba(232,236,242,.35) 100%)}

/* Top-left subtle brand watermark during cinema tour */
.st-brand{position:fixed;left:34px;top:54px;z-index:16;pointer-events:none;display:flex;align-items:center;gap:10px;
  opacity:0;transform:translate3d(0,-8px,0);transition:opacity .6s ease,transform .6s ease;
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
body.tour-on .st-brand{opacity:1;transform:translate3d(0,0,0)}
.st-brand-mark{width:24px;height:24px;border-radius:6px;display:grid;place-items:center;
  background:rgba(12,11,9,.68);border:1px solid rgba(216,181,108,.5);color:#f3d893;font:600 13px/1 Georgia,serif}
.st-brand-txt{font:600 10.5px/1 inherit;letter-spacing:.26em;text-transform:uppercase;color:rgba(250,244,232,.86);
  text-shadow:0 2px 12px rgba(0,0,0,.6)}

/* Editorial lower-third story card */
.st-card{position:fixed;left:34px;bottom:108px;z-index:16;max-width:min(540px,calc(100vw - 68px));
  pointer-events:none;opacity:0;transform:translate3d(0,18px,0);
  transition:opacity .55s cubic-bezier(.22,1,.36,1),transform .65s cubic-bezier(.22,1,.36,1);
  color:#f7f1e6;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;
  text-shadow:0 2px 20px rgba(0,0,0,.68)}
.st-card.on{opacity:1;transform:translate3d(0,0,0)}
.st-card.swap{opacity:0;transform:translate3d(0,10px,0);transition:opacity .24s ease,transform .24s ease}
.st-eye{display:flex;align-items:center;gap:10px;font:600 10.5px/1 inherit;letter-spacing:.26em;text-transform:uppercase;color:#ebd08e}
.st-eye::before{content:"";width:26px;height:1px;background:linear-gradient(90deg,transparent,#ebd08e)}
.st-title{margin-top:9px;font:400 clamp(25px,3.2vw,38px)/1.07 Georgia,"Times New Roman",serif;letter-spacing:.014em;color:#fdf9f0}
.st-sub{margin-top:9px;font:400 13.5px/1.48 inherit;color:rgba(249,244,235,.88);max-width:480px;
  transition:opacity .3s ease}
.st-sub.cc-off{opacity:0;height:0;margin:0;overflow:hidden}
.st-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.st-chip{padding:5px 11px;border-radius:999px;font:500 10.5px/1 inherit;letter-spacing:.07em;text-transform:uppercase;color:#f6e6bf;
  background:rgba(12,11,9,.62);border:1px solid rgba(216,181,108,.42);
  -webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);text-shadow:none}
.st-specs{display:flex;flex-wrap:wrap;gap:7px;margin-top:13px}
.st-spec{display:flex;align-items:baseline;gap:6px;padding:6px 11px;border-radius:9px;
  background:rgba(12,11,9,.68);border:1px solid rgba(216,181,108,.38);
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);text-shadow:none}
.st-spec b{font:600 11.5px/1 inherit;letter-spacing:.04em;color:#f5dea6}
.st-spec span{font:400 11px/1 inherit;color:rgba(247,241,230,.84)}

/* Sleek glassmorphic cinema dock */
.st-dock{position:fixed;left:50%;bottom:48px;z-index:16;transform:translate3d(-50%,16px,0);
  display:flex;align-items:center;gap:8px;padding:7px 11px;border-radius:999px;
  background:rgba(12,11,9,.72);-webkit-backdrop-filter:blur(22px) saturate(1.55);backdrop-filter:blur(22px) saturate(1.55);
  border:1px solid rgba(216,181,108,.3);box-shadow:0 16px 42px rgba(0,0,0,.5);
  color:#f7f1e6;opacity:0;pointer-events:none;
  transition:opacity .5s ease,transform .55s cubic-bezier(.22,1,.36,1);
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
body.tour-on .st-dock{opacity:1;pointer-events:auto;transform:translate3d(-50%,0,0)}
.st-btn{width:30px;height:30px;border-radius:50%;border:0;background:transparent;color:#f7f1e6;
  display:grid;place-items:center;cursor:pointer;padding:0;transition:background .2s,color .2s}
.st-btn:hover{background:rgba(216,181,108,.18);color:#f8e6bd}
.st-btn.off{color:rgba(247,241,230,.42)}
.st-btn.txt{width:auto;padding:0 9px;border-radius:999px;font:600 10px/1 inherit;letter-spacing:.1em}
.st-segs{display:flex;align-items:center;gap:5px;padding:0 4px}
.st-seg{width:24px;height:4px;border-radius:999px;background:rgba(255,255,255,.2);
  border:0;padding:0;cursor:pointer;position:relative;overflow:hidden;transition:background .2s,transform .2s}
.st-seg:hover{transform:scaleY(1.5);background:rgba(255,255,255,.32)}
.st-seg i{position:absolute;inset:0 auto 0 0;width:0;border-radius:999px;background:linear-gradient(90deg,#d8b56c,#fbf0cf)}
.st-seg.done i{width:100%}
.st-count{font:500 11px/1 inherit;letter-spacing:.12em;color:rgba(247,241,230,.72);padding:0 4px;font-variant-numeric:tabular-nums}
.st-sep{width:1px;height:16px;background:rgba(255,255,255,.14)}
.st-exit{height:28px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.14);
  background:rgba(255,255,255,.06);color:#f7f1e6;font:500 11px/1 inherit;letter-spacing:.08em;text-transform:uppercase;
  cursor:pointer;transition:background .2s,border-color .2s}
.st-exit:hover{background:rgba(216,181,108,.22);border-color:rgba(216,181,108,.55)}

/* Paused badge */
.st-paused{position:fixed;top:54px;left:50%;z-index:16;transform:translate3d(-50%,-8px,0);
  padding:6px 14px;border-radius:999px;background:rgba(12,11,9,.76);border:1px solid rgba(216,181,108,.36);
  color:#f5e4bc;font:500 11px/1 -apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;letter-spacing:.12em;text-transform:uppercase;
  opacity:0;pointer-events:none;transition:opacity .3s ease,transform .3s ease}
.st-paused.on{opacity:1;transform:translate3d(-50%,0,0)}

/* Finale CTA card */
.st-fin{position:fixed;inset:0;z-index:17;display:grid;place-items:center;padding:24px;
  background:rgba(7,6,5,.5);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
  opacity:0;pointer-events:none;transition:opacity .55s ease;
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
.st-fin.on{opacity:1;pointer-events:auto}
.st-fin-box{max-width:440px;width:100%;padding:32px 30px;border-radius:20px;text-align:center;
  background:linear-gradient(160deg,rgba(20,18,15,.94),rgba(10,9,8,.96));
  border:1px solid rgba(216,181,108,.4);box-shadow:0 30px 76px rgba(0,0,0,.64);color:#f7f1e6}
.st-fin-eye{font:600 10.5px/1 inherit;letter-spacing:.26em;text-transform:uppercase;color:#e5c378}
.st-fin-title{margin-top:11px;font:400 30px/1.12 Georgia,"Times New Roman",serif;color:#fdf9f0}
.st-fin-sub{margin-top:10px;font:400 13.5px/1.5 inherit;color:rgba(247,241,230,.78)}
.st-fin-acts{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:24px}
.st-fin-btn{height:40px;padding:0 18px;border-radius:999px;border:1px solid rgba(216,181,108,.45);
  background:rgba(216,181,108,.12);color:#f8e6bd;font:500 12.5px/1 inherit;letter-spacing:.05em;cursor:pointer;
  transition:background .2s,transform .2s,border-color .2s}
.st-fin-btn:hover{background:rgba(216,181,108,.26);border-color:#e5c378;transform:translateY(-1px)}
.st-fin-btn.pri{background:linear-gradient(135deg,#e3c072,#c29948);border-color:transparent;color:#14110b;font-weight:600}
.st-fin-btn.pri:hover{filter:brightness(1.06)}

@media (max-width:768px){
  .st-letter{height:24px}
  .st-brand{left:18px;top:34px}
  .st-card{left:18px;right:18px;bottom:98px;max-width:none}
  .st-title{font-size:24px}
  .st-sub{font-size:12.5px}
  .st-dock{bottom:32px;padding:6px 8px;gap:5px;max-width:calc(100vw - 20px)}
  .st-seg{width:14px}
  .st-count{display:none}
}
`;

const lerp = (a, b, t) => a + (b - a) * t;
// Silky quintic/cubic S-curve blend for Hollywood camera motion
const easeCinema = (t) => {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOutQuart = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 4);
const lerpBearing = (a, b, t) => {
  let d = ((b - a + 540) % 360) - 180;
  return a + d * t;
};

export function createTour({
  map,
  canvas,
  applyMode,
  getMode,
  courtyardView,
  onStart = () => {},
  onEnd = () => {},
  onWalk = () => {},
}) {
  if (!document.getElementById('st-tour-css')) {
    const style = document.createElement('style');
    style.id = 'st-tour-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const highlights = createTourHighlights(map);
  const audio = createTourAudio();

  // Cinema DOM overlay
  const letterTop = document.createElement('div'); letterTop.className = 'st-letter top';
  const letterBot = document.createElement('div'); letterBot.className = 'st-letter bot';
  const vig = document.createElement('div'); vig.className = 'st-vig';
  const clouds = document.createElement('div'); clouds.className = 'st-clouds';
  const brand = document.createElement('div'); brand.className = 'st-brand';
  brand.innerHTML = '<span class="st-brand-mark">7</span><span class="st-brand-txt">The Seven · Karachi</span>';
  const pausedBadge = document.createElement('div'); pausedBadge.className = 'st-paused';
  pausedBadge.textContent = 'Paused · Press Play to Continue';

  const card = document.createElement('div'); card.className = 'st-card';
  card.innerHTML = '<div class="st-eye"></div><div class="st-title"></div><div class="st-sub"></div><div class="st-extra"></div>';
  const elEye = card.querySelector('.st-eye');
  const elTitle = card.querySelector('.st-title');
  const elSub = card.querySelector('.st-sub');
  const elExtra = card.querySelector('.st-extra');

  const dock = document.createElement('div'); dock.className = 'st-dock';
  dock.innerHTML = `
    <button type="button" class="st-btn" data-act="prev" aria-label="Previous chapter">
      <svg viewBox="0 0 24 24" width="15" height="15"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <button type="button" class="st-btn" data-act="toggle" aria-label="Pause or play">
      <svg class="ico-pause" viewBox="0 0 24 24" width="15" height="15"><rect x="6.5" y="5" width="3.8" height="14" rx="1.2" fill="currentColor"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2" fill="currentColor"/></svg>
      <svg class="ico-play" viewBox="0 0 24 24" width="15" height="15" style="display:none"><path d="M7 5.5l11 6.5-11 6.5z" fill="currentColor"/></svg>
    </button>
    <button type="button" class="st-btn" data-act="next" aria-label="Next chapter">
      <svg viewBox="0 0 24 24" width="15" height="15"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <div class="st-segs">
      ${CHAPTERS.map((c, i) => `<button type="button" class="st-seg" data-ch="${i}" aria-label="${c.title}"><i></i></button>`).join('')}
    </div>
    <span class="st-count">01 / 08</span>
    <span class="st-sep"></span>
    <button type="button" class="st-btn" data-act="audio" aria-label="Toggle sound">
      <svg class="ico-vol-on" viewBox="0 0 24 24" width="15" height="15"><path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      <svg class="ico-vol-off" viewBox="0 0 24 24" width="15" height="15" style="display:none"><path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
    </button>
    <button type="button" class="st-btn txt" data-act="cc" aria-label="Toggle subtitles">CC</button>
    <button type="button" class="st-exit" data-act="exit">Exit</button>
  `;
  const segEls = [...dock.querySelectorAll('.st-seg')];
  const segFills = segEls.map((s) => s.querySelector('i'));
  const elCount = dock.querySelector('.st-count');
  const icoPause = dock.querySelector('.ico-pause');
  const icoPlay = dock.querySelector('.ico-play');
  const icoVolOn = dock.querySelector('.ico-vol-on');
  const icoVolOff = dock.querySelector('.ico-vol-off');
  const btnAudio = dock.querySelector('[data-act="audio"]');
  const btnCc = dock.querySelector('[data-act="cc"]');

  const fin = document.createElement('div'); fin.className = 'st-fin';
  fin.innerHTML = `
    <div class="st-fin-box">
      <div class="st-fin-eye">THE SEVEN · PLOT LA-4</div>
      <div class="st-fin-title">Explore at Your Own Pace</div>
      <div class="st-fin-sub">Orbit all seven towers, stand inside the Courtyard look-up view, click any floor for 3D plans, or walk inside the compound.</div>
      <div class="st-fin-acts">
        <button type="button" class="st-fin-btn pri" data-fin="explore">Explore 3D</button>
        <button type="button" class="st-fin-btn" data-fin="walk">Walk Inside</button>
        <button type="button" class="st-fin-btn" data-fin="replay">Replay Tour</button>
      </div>
    </div>
  `;

  document.body.append(letterTop, letterBot, vig, clouds, brand, pausedBadge, card, dock, fin);

  // Runtime state
  let active = false;
  let paused = false;
  let ccEnabled = true;
  let chapterIdx = 0;
  let phase = 'play'; // 'trans' | 'play' | 'finale'
  let elapsed = 0;
  let transStartPose = null;
  let midSwitched = false;
  let savedMode = 'day';
  let rafId = 0;
  let lastNow = 0;
  let cardTimer = 0;

  // Scratch vectors for Three.js shots (0 per-frame GC allocation)
  const _pos = new THREE.Vector3();
  const _look = new THREE.Vector3();

  function getCurrentMapPose() {
    const c = map.getCenter();
    return { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
  }

  function applyMapPose(p) {
    map.jumpTo({ center: p.center, zoom: p.zoom, pitch: p.pitch, bearing: p.bearing });
  }

  function updatePlayButton() {
    icoPause.style.display = paused ? 'none' : '';
    icoPlay.style.display = paused ? '' : 'none';
    pausedBadge.classList.toggle('on', active && paused && phase !== 'finale');
  }

  function updateAudioButton() {
    const m = audio.isMuted();
    icoVolOn.style.display = m ? 'none' : '';
    icoVolOff.style.display = m ? '' : 'none';
    btnAudio.classList.toggle('off', m);
  }

  function updateCcButton() {
    btnCc.classList.toggle('off', !ccEnabled);
    elSub.classList.toggle('cc-off', !ccEnabled);
  }

  function renderCard(ch, idx) {
    clearTimeout(cardTimer);
    card.classList.add('swap');
    cardTimer = setTimeout(() => {
      if (!active) return;
      elEye.textContent = ch.eyebrow;
      elTitle.textContent = ch.title;
      elSub.textContent = ch.caption;
      elSub.classList.toggle('cc-off', !ccEnabled);
      if (ch.specs) {
        elExtra.innerHTML = `<div class="st-specs">${ch.specs.map((s) => `<div class="st-spec"><b>${s.beds}</b><span>${s.towers}</span></div>`).join('')}</div>`;
      } else if (ch.chips && ch.chips.length) {
        elExtra.innerHTML = `<div class="st-chips">${ch.chips.map((c) => `<span class="st-chip">${c}</span>`).join('')}</div>`;
      } else {
        elExtra.innerHTML = '';
      }
      elCount.textContent = `0${idx + 1} / 0${CHAPTERS.length}`;
      card.classList.remove('swap');
      card.classList.add('on');
    }, 210);
  }

  function updateSegments(idx, progress) {
    for (let i = 0; i < CHAPTERS.length; i++) {
      segEls[i].classList.toggle('done', i < idx);
      if (i < idx) segFills[i].style.width = '100%';
      else if (i > idx) segFills[i].style.width = '0%';
      else segFills[i].style.width = `${(Math.max(0, Math.min(1, progress)) * 100).toFixed(1)}%`;
    }
  }

  function setCloudVeil(ch, progress) {
    if (!ch.clouds) {
      clouds.style.opacity = '0';
      return;
    }
    // Volumetric mist parts seamlessly as camera dives through Karachi's cloud ceiling
    const fade = 1 - easeOutQuart(Math.min(1, progress / 0.48));
    const scale = 1 + easeOutQuart(Math.min(1, progress / 0.55)) * 0.42;
    clouds.style.opacity = fade.toFixed(3);
    clouds.style.transform = `scale(${scale.toFixed(3)})`;
  }

  function applyThreeShotAt(shot, u) {
    if (!courtyardView) return;
    _pos.lerpVectors(shot.posFrom, shot.posTo, u);
    _look.lerpVectors(shot.lookFrom, shot.lookTo, u);
    const fov = lerp(shot.fovFrom, shot.fovTo, u);
    courtyardView.setCinematicPose(_pos, _look, fov);
  }

  function enterChapter(idx, instant = false) {
    chapterIdx = Math.max(0, Math.min(CHAPTERS.length - 1, idx));
    const ch = CHAPTERS[chapterIdx];
    midSwitched = false;
    fin.classList.remove('on');
    if (ch.mode) applyMode(ch.mode);
    highlights.setGroups(ch.highlights || []);
    renderCard(ch, chapterIdx);
    updateSegments(chapterIdx, 0);

    // Trigger chapter voiceover narration & film score chord evolution
    audio.playChapter(chapterIdx);

    if (ch.threeShot && courtyardView) {
      // Seamless Three.js Courtyard Look-Up or Inside-The-Connect@20F shot!
      courtyardView.enterCinematic(ch.threeShot.callouts || []);
      applyThreeShotAt(ch.threeShot, 0);
      clouds.style.opacity = '0';
      phase = 'play';
      elapsed = 0;
      return;
    }

    // Returning to Mapbox aerial view (exiting Three.js shot smoothly with crossfade)
    if (courtyardView && courtyardView.active) {
      courtyardView.exit(false);
    }

    if (instant || ch.transDur <= 0.45) {
      applyMapPose(ch.from);
      phase = 'play';
      elapsed = 0;
    } else {
      transStartPose = getCurrentMapPose();
      phase = 'trans';
      elapsed = 0;
    }
    setCloudVeil(ch, 0);
  }

  function showFinale() {
    phase = 'finale';
    updateSegments(CHAPTERS.length, 1);
    card.classList.remove('on');
    clouds.style.opacity = '0';
    fin.classList.add('on');
    pausedBadge.classList.remove('on');
  }

  function tick(now) {
    rafId = 0;
    if (!active) return;
    const dt = Math.min((now - lastNow) / 1000, 0.1);
    lastNow = now;

    if (!paused && phase !== 'finale') {
      const ch = CHAPTERS[chapterIdx];
      elapsed += dt;

      if (ch.threeShot) {
        const t = Math.min(1, elapsed / ch.dur);
        const u = easeCinema(t);
        applyThreeShotAt(ch.threeShot, u);
        updateSegments(chapterIdx, t);
        if (t >= 1) {
          if (chapterIdx + 1 < CHAPTERS.length) enterChapter(chapterIdx + 1, false);
          else showFinale();
        }
      } else if (phase === 'trans') {
        const t = Math.min(1, elapsed / ch.transDur);
        const u = easeCinema(t);
        applyMapPose({
          center: [lerp(transStartPose.center[0], ch.from.center[0], u), lerp(transStartPose.center[1], ch.from.center[1], u)],
          zoom: lerp(transStartPose.zoom, ch.from.zoom, u),
          pitch: lerp(transStartPose.pitch, ch.from.pitch, u),
          bearing: lerpBearing(transStartPose.bearing, ch.from.bearing, u),
        });
        if (t >= 1) {
          phase = 'play';
          elapsed = 0;
        }
      } else {
        const t = Math.min(1, elapsed / ch.dur);
        const u = easeCinema(t);
        applyMapPose({
          center: [lerp(ch.from.center[0], ch.to.center[0], u), lerp(ch.from.center[1], ch.to.center[1], u)],
          zoom: lerp(ch.from.zoom, ch.to.zoom, u),
          pitch: lerp(ch.from.pitch, ch.to.pitch, u),
          bearing: lerpBearing(ch.from.bearing, ch.to.bearing, u),
        });
        setCloudVeil(ch, t);
        updateSegments(chapterIdx, t);

        if (ch.midMode && !midSwitched && t >= (ch.midAt || 0.5)) {
          midSwitched = true;
          applyMode(ch.midMode);
        }
        if (t >= 1) {
          if (chapterIdx + 1 < CHAPTERS.length) enterChapter(chapterIdx + 1, false);
          else showFinale();
        }
      }
    }

    rafId = requestAnimationFrame(tick);
  }

  function start(index = 0) {
    if (active) {
      enterChapter(index, true);
      paused = false;
      updatePlayButton();
      return;
    }
    savedMode = getMode ? getMode() : 'day';
    active = true;
    paused = false;
    document.body.classList.add('tour-on');
    try {
      map.setConfigProperty('basemap', 'showPointOfInterestLabels', false);
      map.setConfigProperty('basemap', 'showTransitLabels', false);
    } catch { /* ok */ }
    onStart();
    updatePlayButton();
    updateAudioButton();
    updateCcButton();
    enterChapter(index, true);
    lastNow = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function exit(restoreMode = true) {
    if (!active) return;
    active = false;
    paused = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    clearTimeout(cardTimer);
    audio.stop();
    if (courtyardView && courtyardView.active) courtyardView.exit(true);
    highlights.clearAll();
    clouds.style.opacity = '0';
    card.classList.remove('on', 'swap');
    fin.classList.remove('on');
    pausedBadge.classList.remove('on');
    document.body.classList.remove('tour-on');
    try {
      map.setConfigProperty('basemap', 'showPointOfInterestLabels', true);
      map.setConfigProperty('basemap', 'showTransitLabels', true);
    } catch { /* ok */ }
    if (restoreMode && savedMode) applyMode(savedMode);
    onEnd();
  }

  function togglePause() {
    if (!active || phase === 'finale') return;
    paused = !paused;
    if (paused) audio.pause();
    else audio.resume();
    updatePlayButton();
  }

  // Dock & finale event bindings
  dock.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ch != null) {
      paused = false;
      updatePlayButton();
      enterChapter(Number(b.dataset.ch), true);
      return;
    }
    const act = b.dataset.act;
    if (act === 'toggle') togglePause();
    else if (act === 'prev') { paused = false; updatePlayButton(); enterChapter(chapterIdx - 1, true); }
    else if (act === 'next') { paused = false; updatePlayButton(); enterChapter(chapterIdx + 1, true); }
    else if (act === 'audio') { audio.setMuted(!audio.isMuted()); updateAudioButton(); }
    else if (act === 'cc') { ccEnabled = !ccEnabled; updateCcButton(); }
    else if (act === 'exit') exit(true);
  });

  fin.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-fin]');
    if (!b) return;
    const act = b.dataset.fin;
    if (act === 'explore') exit(false);
    else if (act === 'walk') { exit(false); onWalk(); }
    else if (act === 'replay') { paused = false; updatePlayButton(); enterChapter(0, true); }
  });

  // Real user interaction on map canvas pauses smoothly so the user can inspect freely
  const pauseOnUserInteract = (e) => {
    if (!active || paused || phase === 'finale') return;
    if (e.target && e.target.closest && e.target.closest('.st-dock, .st-fin')) return;
    if (courtyardView && courtyardView.active) return; // cinematic 3D shot ignores accidental hover
    paused = true;
    audio.pause();
    updatePlayButton();
  };
  if (canvas) {
    canvas.addEventListener('pointerdown', pauseOnUserInteract, { passive: true });
    canvas.addEventListener('wheel', pauseOnUserInteract, { passive: true });
  }

  window.addEventListener('keydown', (e) => {
    if (!active) return;
    if (e.key === 'Escape') { e.preventDefault(); exit(true); }
    else if (e.key === ' ') { e.preventDefault(); togglePause(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); paused = false; updatePlayButton(); enterChapter(chapterIdx + 1, true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); paused = false; updatePlayButton(); enterChapter(chapterIdx - 1, true); }
    else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); audio.setMuted(!audio.isMuted()); updateAudioButton(); }
  });

  return {
    get active() { return active; },
    get chapterIndex() { return chapterIdx; },
    start,
    exit,
    jumpToChapter: (idx) => enterChapter(idx, true),
    togglePause,
  };
}
