// 4K Hollywood / Netflix-Grade Multi-Cut Cinematic Guided Tour for The Seven (Plot LA-4, Karachi).
// 8 Narrated Chapters · One unbroken smooth camera move per chapter · Steady hero angle while towers are highlighted
// - 100% synchronized Mapbox + Three.js lighting (Day / Dusk / Night) via single applyMode() source of truth
// - Vivid multi-comet animated golden highway light-streams (M-9, Shahrah-e-Pakistan, Rashid Minhas Rd, Lyari Expressway)
// - Sleek Three.js 3D architectural tower highlighting paired with lower-third editorial specs (ZERO text over 3D models!)
// - Pure, unobstructed Three.js upward-looking Courtyard & Inside-The-Connect@20F Steadicam shots (ZERO floating chips!)
// - Lazy-loaded neural voiceover narration + procedural Web Audio ambient film score with automatic ducking
import * as THREE from 'three';
import { createTourHighlights, createTowerHighlighter, LUCKY_ONE_CENTER } from './tourHighlights.js';
import { createTourAudio } from './tourAudio.js';

const SITE = [67.08675, 24.94592];
// Ground-level front of the podium: the Shahrah-e-Pakistan × Rashid Minhas corner carrying the “7 THE SEVEN TOWERS” emblem
const FRONT_LOGO = [67.08546, 24.94398]; // “7 THE SEVEN TOWERS” entrance emblem (web 28, 64)
const INTERCHANGE = [67.0884, 24.9442];
const LEW_MID = [67.0894, 24.9388];
const RASHID_MID = [67.0879, 24.9385];
const LUCKY_MID = [67.0877, 24.9390];

// Easing library for varied cinema camera pacing
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const EASE = {
  // Dramatic fast entry with silky deceleration (cloud dive, hero reveal)
  speedRamp: (t) => {
    const x = clamp01(t);
    return 1 - Math.pow(1 - x, 3.2);
  },
  // Classic Hollywood S-curve
  cinema: (t) => {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  },
  // Energetic Steadicam tracking glide (minimal slow start/stop so camera feels alive)
  glide: (t) => {
    const x = clamp01(t);
    return x * 0.72 + (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2) * 0.28;
  },
  // Smooth ease-out quart
  outQuart: (t) => 1 - Math.pow(1 - clamp01(t), 4),
  // Punchy push-in
  push: (t) => {
    const x = clamp01(t);
    return Math.pow(x, 0.78);
  },
};

// 8 Chapters · 19 Distinct Cinema Shots (~86s total, tightly timed to neural voiceover clips)
// 8 Chapters · ONE unbroken, silky-smooth camera move per chapter (no mid-chapter cuts).
// Each chapter has its own distinct angle & elevation for variety across the tour; between Mapbox
// chapters the camera glides smoothly from the previous end pose into the next start pose.
// 7 Chapters · ONE unbroken, silky-smooth camera move per chapter (no mid-chapter cuts).
// Exact edge-tts WordBoundary timestamps synchronize 3D tower highlights & lower-third readouts to the narrator's voice.
const CHAPTERS = [
  {
    eyebrow: 'THE SEVEN · KARACHI',
    title: 'A Landmark Above the Skyline',
    caption: 'High above Karachi, a new architectural signature emerges — seven 35-storey towers rising as one landmark on Plot LA-4.',
    dur: 13.0,
    transDur: 0,
    mode: 'day',
    clouds: true,
    phasedDescent: true,
    highlights: ['plot'],
    chips: ['Plot LA-4 · FB Area Block 21', '7 Towers · 35 Storeys'],
    // Opens on the previous high establishing view over Karachi (the "Karachi" label clearly visible) while the clouds part,
    // then one continuous silky dive down close to the seven towers, lowering elevation and rotating around Plot LA-4
    from: { center: [67.0810, 24.9410], zoom: 11.80, pitch: 18, bearing: 118 },
    to:   { center: [67.08585, 24.94385], zoom: 17.85, pitch: 72, bearing: 176 },
  },
  {
    eyebrow: 'CITY CONNECTIVITY & LANDMARKS',
    title: 'Four Arteries & Lucky One Mall',
    caption: 'Positioned directly at the interchange of Shahrah-e-Pakistan and Rashid Minhas Road, with instant access to Lyari Expressway and the M-9 Motorway — and Lucky One Mall glowing just two minutes away.',
    dur: 16.6,
    transDur: 1.5,
    mode: 'dusk',
    highlights: ['roads', 'lucky', 'plot'],
    chips: ['Shahrah-e-Pakistan', 'Rashid Minhas Rd', 'Lyari Expressway', 'M-9 Motorway', 'Lucky One Mall · 2 Min'],
    // ONE unified aerial frame showing Plot LA-4, all 4 glowing golden arteries, AND glowing 3D Lucky One Mall together
    from: { center: [67.0876, 24.9408], zoom: 13.15, pitch: 44, bearing: 134 },
    to:   { center: [67.0874, 24.9396], zoom: 13.55, pitch: 48, bearing: 150 },
  },
  {
    eyebrow: 'PLOT LA-4 MASTERPLAN',
    title: 'Seven Iconic Towers',
    caption: 'Meet the seven iconic towers: Elite, Oasis, Imperial, Alpha, Harmony, Cove, and Nexus — sculpted in harmony around a private urban sanctuary.',
    dur: 13.7,
    transDur: 1.6,
    mode: 'dusk',
    highlights: ['plot'],
    chips: ['Elite', 'Oasis', 'Imperial', 'Alpha', 'Harmony', 'Cove', 'Nexus'],
    // Close-up steady hero angle framing all seven towers — gentle 8° drift only
    from: { center: [67.0858, 24.9438], zoom: 17.35, pitch: 56, bearing: 148 },
    to:   { center: [67.0858, 24.9438], zoom: 17.48, pitch: 58, bearing: 186 },
    // Word-aligned cue timestamps for the Kokoro am_michael voiceover (seconds from voiceover start)
    towerCues: [
      { atSec: 2.58,  towers: ['T1'], spec: 'ELITE',    chip: 'Elite' },
      { atSec: 3.38,  towers: ['T2'], spec: 'OASIS',    chip: 'Oasis' },
      { atSec: 4.44,  towers: ['T3'], spec: 'IMPERIAL', chip: 'Imperial' },
      { atSec: 5.30,  towers: ['T4'], spec: 'ALPHA',    chip: 'Alpha' },
      { atSec: 6.06,  towers: ['T5'], spec: 'HARMONY',  chip: 'Harmony' },
      { atSec: 6.74,  towers: ['T6'], spec: 'COVE',     chip: 'Cove' },
      { atSec: 7.36,  towers: ['T7'], spec: 'NEXUS',    chip: 'Nexus' },
      { atSec: 8.32,  towers: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], spec: 'THE SEVEN · PRIVATE URBAN SANCTUARY', chip: '' },
    ],
  },
  {
    eyebrow: 'INSIDE THE COMPOUND',
    title: 'Car-Free Courtyard Living',
    caption: 'Step into a serene, car-free landscaped courtyard where lush podium gardens open dramatically to 35 storeys overhead.',
    dur: 11.3,
    transDur: 0,
    mode: 'day',
    highlights: [],
    chips: ['Car-Free Landscaped Courtyard', 'Podium Gardens', '35-Storey Towers'],
    // One continuous upward look-up sweep inside the landscaped Central Courtyard (Three.js camera, zero chips)
    three: {
      posFrom:  new THREE.Vector3(-16.0, 29.8, 16.0),
      posTo:    new THREE.Vector3(-6.0, 30.2, 6.0),
      lookFrom: new THREE.Vector3(16.0, 44.0, -14.0),
      lookTo:   new THREE.Vector3(12.0, 112.0, -12.0),
      fovFrom:  54,
      fovTo:    64,
    },
  },
  {
    eyebrow: 'THE CONNECT @ 20F',
    title: 'Elevated Skybridge Community',
    caption: 'Walk The Connect on the 20th floor — uniting all seven towers with an infinity sky pool, wellness club, lounges, and gardens.',
    dur: 11.5,
    transDur: 0,
    mode: 'day',
    highlights: [],
    chips: ['Infinity Sky Pool', 'Fitness & Wellness Club', 'Sky Lounges', 'Rooftop Gardens'],
    specLabel: 'THE CONNECT @ 20F · SKYBRIDGE CORRIDOR',
    // One continuous forward Steadicam glide inside the 20th-floor skybridge (Three.js camera, zero pins)
    three: {
      posFrom:  new THREE.Vector3(-41.5, 75.95, 14.5),
      posTo:    new THREE.Vector3(-32.2, 75.95, -0.8),
      lookFrom: new THREE.Vector3(10.0, 82.0, 24.0),
      lookTo:   new THREE.Vector3(18.0, 96.0, 2.0),
      fovFrom:  56,
      fovTo:    52,
    },
  },
  {
    eyebrow: 'TAILORED RESIDENCES',
    title: '2 to 6 Bed Luxury Apartments',
    caption: 'Discover tailored luxury residences across twenty-nine floors: spacious two-bedroom homes in Imperial and Alpha, refined three-bedroom residences in Harmony, Cove, and Nexus, expansive four-bedroom suites in Elite and Oasis, grand five-bedroom residences in Oasis, and signature six-bedroom penthouses in Nexus.',
    dur: 24.0,
    transDur: 1.4,
    mode: 'day',
    highlights: ['plot'],
    specs: [
      { beds: '2 Bed', towers: 'Imperial & Alpha',        group: '2B' },
      { beds: '3 Bed', towers: 'Harmony, Cove & Nexus',   group: '3B' },
      { beds: '4 Bed', towers: 'Elite & Oasis',           group: '4B' },
      { beds: '5 Bed', towers: 'Oasis',                   group: '5B' },
      { beds: '6 Bed', towers: 'Nexus Penthouses',        group: '6B' },
    ],
    fullOrbit: true,
    // One complete 360° close-up revolution around the structure while showcasing 2 to 6 Bed residences
    from: { center: [67.0858, 24.9438], zoom: 17.35, pitch: 56, bearing: 192 },
    to:   { center: [67.0858, 24.9438], zoom: 17.42, pitch: 58, bearing: 552 },
    // Word-aligned cue timestamps for the Kokoro am_michael voiceover (seconds from voiceover start)
    towerCues: [
      { atSec: 4.78,  towers: ['T3', 'T4'],       spec: '2 BED RESIDENCES · IMPERIAL & ALPHA',         group: '2B' },
      { atSec: 8.48,  towers: ['T5', 'T6', 'T7'], spec: '3 BED RESIDENCES · HARMONY, COVE & NEXUS',    group: '3B' },
      { atSec: 13.10, towers: ['T1', 'T2'],       spec: '4 BED SUITES · ELITE & OASIS',                group: '4B' },
      { atSec: 16.68, towers: ['T2'],             spec: '5 BED RESIDENCES · OASIS',                    group: '5B' },
      { atSec: 20.10, towers: ['T7'],             spec: '6 BED PENTHOUSES · NEXUS',                    group: '6B' },
    ],
  },
  {
    eyebrow: 'KARACHI’S NEW ICON',
    title: 'Golden Hour to Nightfall',
    caption: 'As twilight settles over Karachi, The Seven illuminates the skyline — ready for you to explore.',
    dur: 11.4,
    transDur: 1.5,
    mode: 'dusk',
    midMode: 'night',
    midAt: 0.58,
    highlights: ['plot'],
    chips: ['Plot LA-4 · Karachi', 'Ready to Explore in 3D'],
    // Majestic continuous pull-back, Dusk -> Luminous Nightfall with warm illuminated facades & windows
    from: { center: FRONT_LOGO, zoom: 18.90, pitch: 80, bearing: 134 },
    to:   { center: [67.0860, 24.9437], zoom: 16.55, pitch: 66, bearing: 174 },
  },
];
const CSS = `
body.tour-on #ui,
body.tour-on .fv-dock,
body.tour-on .fv-panel,
body.tour-on .fv-back,
body.tour-on .cy-hud,
body.tour-on .tlabel { opacity: 0 !important; pointer-events: none !important; transition: opacity .35s ease; }

/* Subtle widescreen cinema letterbox */
.st-letter{position:fixed;left:0;right:0;height:32px;background:linear-gradient(180deg,rgba(6,5,4,.9),rgba(6,5,4,.68));
  z-index:13;pointer-events:none;opacity:0;transition:opacity .45s ease}
.st-letter.top{top:0}
.st-letter.bot{bottom:0;background:linear-gradient(0deg,rgba(6,5,4,.92),rgba(6,5,4,.68))}
body.tour-on .st-letter{opacity:1}

/* Crisp 140ms filmic dip-to-black micro-dissolve for major cuts */
.st-cut{position:fixed;inset:0;z-index:14;pointer-events:none;background:#070605;opacity:0;transition:opacity .14s ease}
.st-cut.on{opacity:.82}

/* Volumetric parting clouds overlay (Ch1 Shot 1A) */
.st-clouds{position:fixed;inset:-14%;z-index:12;pointer-events:none;opacity:0;will-change:opacity,transform;
  background:
    radial-gradient(ellipse 68% 48% at 16% 24%, rgba(255,255,255,.94), rgba(244,247,252,.55) 45%, transparent 74%),
    radial-gradient(ellipse 62% 46% at 84% 20%, rgba(255,255,255,.92), rgba(242,246,252,.52) 44%, transparent 72%),
    radial-gradient(ellipse 74% 52% at 50% 62%, rgba(255,255,255,.88), rgba(240,244,250,.48) 48%, transparent 76%),
    radial-gradient(ellipse 56% 42% at 24% 82%, rgba(255,255,255,.84), rgba(240,244,250,.4) 46%, transparent 74%),
    linear-gradient(180deg, rgba(238,243,250,.62), rgba(255,255,255,.32));
  filter:blur(28px)}

/* Top-left signature brand mark */
.st-brand{position:fixed;left:28px;top:44px;z-index:15;pointer-events:none;display:flex;align-items:center;gap:9px;
  opacity:0;transform:translateY(-6px);transition:opacity .45s ease,transform .45s cubic-bezier(.22,1,.36,1);
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
body.tour-on .st-brand{opacity:1;transform:translateY(0)}
.st-brand-dot{width:6px;height:6px;border-radius:50%;background:#e6c57a;box-shadow:0 0 10px rgba(230,197,122,.85)}
.st-brand-txt{font:600 9.5px/1 inherit;letter-spacing:.26em;text-transform:uppercase;color:rgba(251,245,233,.9);
  text-shadow:0 2px 10px rgba(0,0,0,.6)}

/* Refined compact Apple/Netflix 4K editorial lower-third card */
.st-scrim{position:fixed;left:0;bottom:0;width:620px;height:360px;z-index:13;pointer-events:none;opacity:0;transition:opacity .45s ease;
  background:radial-gradient(ellipse 95% 88% at 0% 100%, rgba(8,7,6,.68) 0%, rgba(8,7,6,.36) 52%, transparent 80%)}
body.tour-on .st-scrim{opacity:1}
.st-card{position:fixed;left:28px;bottom:92px;z-index:15;max-width:460px;pointer-events:none;
  color:#f7f1e6;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;
  opacity:0;transform:translate3d(0,14px,0);transition:opacity .42s cubic-bezier(.22,1,.36,1),transform .42s cubic-bezier(.22,1,.36,1)}
.st-card.on{opacity:1;transform:translate3d(0,0,0)}
.st-card.swap{opacity:0;transform:translate3d(0,8px,0)}
.st-eye{display:inline-flex;align-items:center;gap:8px;font:600 9.5px/1 inherit;letter-spacing:.24em;text-transform:uppercase;
  color:#e8c97e;text-shadow:0 2px 10px rgba(0,0,0,.78)}
.st-eye::before{content:'';width:18px;height:1px;background:linear-gradient(90deg,#e8c97e,rgba(232,201,126,.2))}
.st-title{margin-top:8px;font:400 30px/1.1 Georgia,"Times New Roman",serif;letter-spacing:.005em;color:#fdf9f0;
  text-shadow:0 4px 20px rgba(0,0,0,.78)}
.st-sub{margin-top:7px;font:400 12.5px/1.5 inherit;color:rgba(247,241,230,.88);text-shadow:0 2px 12px rgba(0,0,0,.85);
  transition:opacity .25s ease}
.st-sub.cc-off{opacity:0;max-height:0;margin-top:0;overflow:hidden}

/* Dynamic active-shot editorial highlight strip (replaces floating text over 3D towers!) */
.st-shot-spec{display:inline-flex;align-items:center;gap:7px;margin-top:9px;padding:4px 10px;border-radius:999px;
  background:rgba(14,12,9,.72);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);
  border:1px solid rgba(235,198,116,.55);box-shadow:0 6px 18px rgba(0,0,0,.42);
  font:600 9px/1 inherit;letter-spacing:.16em;text-transform:uppercase;color:#fae5ac;
  opacity:0;transform:translateY(4px);transition:opacity .3s ease,transform .3s ease}
.st-shot-spec.on{opacity:1;transform:translateY(0)}
.st-shot-spec::before{content:'';width:5px;height:5px;border-radius:50%;background:#ffe6a0;box-shadow:0 0 8px #ffe08a}

/* Compact micro-chips & residential spec pills (~30% sleeker) */
.st-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
.st-chip{padding:3.5px 9px;border-radius:999px;background:rgba(12,11,9,.64);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
.st-chip.lit{background:rgba(240,192,84,.28);border-color:rgba(248,214,128,.95);color:#fff7e0;transform:translateY(-1px)}
  border:1px solid rgba(216,181,108,.36);color:#f3dfb0;font:500 9.5px/1 inherit;letter-spacing:.06em}
.st-specs{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.st-spec{padding:4.5px 9px;border-radius:7px;background:rgba(12,11,9,.68);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
  border:1px solid rgba(216,181,108,.28);display:flex;flex-direction:column;gap:2px;transition:border-color .3s,background .3s,transform .3s}
.st-spec.lit{background:rgba(28,21,10,.88);border-color:#f5cd70;color:#fff8e4;box-shadow:0 8px 22px rgba(0,0,0,.52);transform:translateY(-1px)}
.st-spec b{font:600 10px/1 inherit;letter-spacing:.09em;color:#f5d88e;text-transform:uppercase}
.st-spec span{font:400 9.5px/1.15 inherit;color:rgba(247,241,230,.88)}

/* Sleek Cinema Playback Dock */
.st-dock{position:fixed;left:50%;bottom:38px;z-index:16;transform:translate3d(-50%,16px,0);
  display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;
  background:rgba(11,10,8,.76);-webkit-backdrop-filter:blur(20px) saturate(1.5);backdrop-filter:blur(20px) saturate(1.5);
  border:1px solid rgba(216,181,108,.32);box-shadow:0 16px 42px rgba(0,0,0,.52);
  color:#f7f1e6;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;
  opacity:0;pointer-events:none;transition:opacity .4s ease,transform .4s cubic-bezier(.22,1,.36,1)}
body.tour-on .st-dock{opacity:1;pointer-events:auto;transform:translate3d(-50%,0,0)}
.st-btn{width:28px;height:28px;border-radius:50%;border:1px solid rgba(255,255,255,.12);
  background:rgba(255,255,255,.06);color:#f7f1e6;display:grid;place-items:center;cursor:pointer;
  transition:background .2s,border-color .2s,color .2s;padding:0;font:600 9.5px/1 inherit}
.st-btn:hover{background:rgba(216,181,108,.22);border-color:rgba(216,181,108,.55)}
.st-btn.on{background:rgba(216,181,108,.24);border-color:rgba(216,181,108,.65);color:#f8e6bd}
.st-btn svg{width:13px;height:13px;fill:currentColor}
.st-segs{display:flex;align-items:center;gap:4px;padding:0 5px}
.st-seg{width:22px;height:3.5px;border-radius:999px;background:rgba(255,255,255,.16);overflow:hidden;cursor:pointer;border:0;padding:0;position:relative}
.st-seg i{position:absolute;inset:0 auto 0 0;width:0;border-radius:999px;background:linear-gradient(90deg,#d8b56c,#fbf0cf)}
.st-seg.done i{width:100%}
.st-count{font:500 10px/1 inherit;letter-spacing:.12em;color:rgba(247,241,230,.72);padding:0 4px;font-variant-numeric:tabular-nums}
.st-sep{width:1px;height:14px;background:rgba(255,255,255,.14)}
.st-exit{height:26px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,.14);
  background:rgba(255,255,255,.06);color:#f7f1e6;font:500 10px/1 inherit;letter-spacing:.08em;text-transform:uppercase;
  cursor:pointer;transition:background .2s,border-color .2s}
.st-exit:hover{background:rgba(216,181,108,.22);border-color:rgba(216,181,108,.55)}

/* Paused badge */
.st-paused{position:fixed;top:48px;left:50%;z-index:16;transform:translate3d(-50%,-8px,0);
  padding:5px 12px;border-radius:999px;background:rgba(12,11,9,.78);border:1px solid rgba(216,181,108,.36);
  color:#f5e4bc;font:500 10px/1 -apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;letter-spacing:.12em;text-transform:uppercase;
  opacity:0;pointer-events:none;transition:opacity .25s ease,transform .25s ease}
.st-paused.on{opacity:1;transform:translate3d(-50%,0,0)}

/* Finale CTA card */
.st-fin{position:fixed;inset:0;z-index:17;display:grid;place-items:center;padding:24px;
  background:rgba(7,6,5,.52);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
  opacity:0;pointer-events:none;transition:opacity .5s ease;
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
.st-fin.on{opacity:1;pointer-events:auto}
.st-fin-box{max-width:420px;width:100%;padding:30px 28px;border-radius:18px;text-align:center;
  background:linear-gradient(160deg,rgba(20,18,15,.94),rgba(10,9,8,.96));
  border:1px solid rgba(216,181,108,.4);box-shadow:0 30px 76px rgba(0,0,0,.64);color:#f7f1e6}
.st-fin-eye{font:600 10px/1 inherit;letter-spacing:.26em;text-transform:uppercase;color:#e5c378}
.st-fin-title{margin-top:10px;font:400 28px/1.12 Georgia,"Times New Roman",serif;color:#fdf9f0}
.st-fin-sub{margin-top:9px;font:400 13px/1.5 inherit;color:rgba(247,241,230,.78)}
.st-fin-acts{display:flex;flex-wrap:wrap;justify-content:center;gap:9px;margin-top:22px}
.st-fin-btn{height:38px;padding:0 16px;border-radius:999px;border:1px solid rgba(216,181,108,.45);
  background:rgba(216,181,108,.12);color:#f8e6bd;font:500 12px/1 inherit;letter-spacing:.05em;cursor:pointer;
  transition:background .2s,transform .2s,border-color .2s}
.st-fin-btn:hover{background:rgba(216,181,108,.26);border-color:#e5c378;transform:translateY(-1px)}
.st-fin-btn.pri{background:linear-gradient(135deg,#e3c072,#c29948);border-color:transparent;color:#14110b;font-weight:600}
.st-fin-btn.pri:hover{filter:brightness(1.06)}

@media (max-width:768px){
  .st-letter{height:22px}
  .st-brand{left:16px;top:30px}
  .st-card{left:16px;right:16px;bottom:86px;max-width:none}
  .st-title{font-size:22px}
  .st-sub{font-size:12px}
  .st-dock{bottom:28px;padding:5px 8px;gap:4px;max-width:calc(100vw - 20px)}
  .st-seg{width:13px}
  .st-count{display:none}
}
`;

const lerp = (a, b, t) => a + (b - a) * t;
const lerpBearing = (a, b, t) => {
  const d = ((b - a + 540) % 360) - 180;
  return a + d * t;
};

export function createTour({
  map,
  mapboxHost,
  scene,
  realApi,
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
  const towerHL = scene ? createTowerHighlighter(scene, realApi, () => mapboxHost && mapboxHost.triggerRepaint()) : null;
  const audio = createTourAudio();

  // DOM
  const letterTop = document.createElement('div');
  letterTop.className = 'st-letter top';
  const letterBot = document.createElement('div');
  letterBot.className = 'st-letter bot';
  const cutVeil = document.createElement('div');
  cutVeil.className = 'st-cut';
  const scrim = document.createElement('div');
  scrim.className = 'st-scrim';
  const clouds = document.createElement('div');
  clouds.className = 'st-clouds';

  const brand = document.createElement('div');
  brand.className = 'st-brand';
  brand.innerHTML = '<span class="st-brand-dot"></span><span class="st-brand-txt">The Seven · Architectural Film</span>';

  const card = document.createElement('div');
  card.className = 'st-card';
  card.innerHTML = `
    <div class="st-eye"></div>
    <div class="st-title"></div>
    <div class="st-sub"></div>
    <div class="st-shot-spec"></div>
    <div class="st-extra"></div>
  `;
  const elEye = card.querySelector('.st-eye');
  const elTitle = card.querySelector('.st-title');
  const elSub = card.querySelector('.st-sub');
  const elShotSpec = card.querySelector('.st-shot-spec');
  const elExtra = card.querySelector('.st-extra');

  const pausedBadge = document.createElement('div');
  pausedBadge.className = 'st-paused';
  pausedBadge.textContent = 'Tour Paused — Press Play to Resume';

  const dock = document.createElement('div');
  dock.className = 'st-dock';
  dock.innerHTML = `
    <button type="button" class="st-btn" data-act="prev" title="Previous chapter (Left Arrow)">
      <svg viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg>
    </button>
    <button type="button" class="st-btn" data-act="toggle" title="Play / Pause (Space)"></button>
    <button type="button" class="st-btn" data-act="next" title="Next chapter (Right Arrow)">
      <svg viewBox="0 0 24 24"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>
    </button>
    <div class="st-segs"></div>
    <span class="st-count">01 / 08</span>
    <span class="st-sep"></span>
    <button type="button" class="st-btn on" data-act="audio" title="Mute / Unmute narration &amp; score (M)"></button>
    <button type="button" class="st-btn on" data-act="cc" title="Toggle captions">CC</button>
    <span class="st-sep"></span>
    <button type="button" class="st-exit" data-act="exit">Exit</button>
  `;

  const btnToggle = dock.querySelector('[data-act="toggle"]');
  const btnAudio = dock.querySelector('[data-act="audio"]');
  const btnCc = dock.querySelector('[data-act="cc"]');
  const elSegs = dock.querySelector('.st-segs');
  const elCount = dock.querySelector('.st-count');
  const segEls = [];
  const segFills = [];
  CHAPTERS.forEach((ch, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'st-seg';
    b.dataset.ch = String(i);
    b.title = `${i + 1}. ${ch.title}`;
    const fill = document.createElement('i');
    b.appendChild(fill);
    elSegs.appendChild(b);
    segEls.push(b);
    segFills.push(fill);
  });

  const fin = document.createElement('div');
  fin.className = 'st-fin';
  fin.innerHTML = `
    <div class="st-fin-box">
      <div class="st-fin-eye">THE SEVEN · PLOT LA-4</div>
      <div class="st-fin-title">Experience Karachi’s Landmark</div>
      <div class="st-fin-sub">Explore the seven towers in interactive 3D, step inside the landscaped compound, or replay the narrated architectural film.</div>
      <div class="st-fin-acts">
        <button type="button" class="st-fin-btn pri" data-fin="explore">Explore 3D</button>
        <button type="button" class="st-fin-btn" data-fin="walk">Walk Inside</button>
        <button type="button" class="st-fin-btn" data-fin="replay">Replay Tour</button>
      </div>
    </div>
  `;

  document.body.append(letterTop, letterBot, scrim, cutVeil, clouds, brand, card, pausedBadge, dock, fin);

  // Playback state
  let active = false;
  let paused = false;
  let ccEnabled = true;
  let chapterIdx = 0;
  let phase = 'play'; // 'trans' | 'play' | 'finale'
  let elapsed = 0;
  let savedMode = 'day';
  let rafId = 0;
  let lastNow = 0;
  let cardTimer = 0;
  let midSwitched = false;
  let cueIdx = -1;
  let transStartPose = null;
  let lastThree = null; // last applied Three.js pose (for silky Courtyard -> Connect glide)
  let blendFrom = null; // Three.js pose we are gliding away from during a Three -> Three transition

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
    btnToggle.innerHTML = paused
      ? '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';
    pausedBadge.classList.toggle('on', active && paused && phase !== 'finale');
  }

  function updateAudioButton() {
    const m = audio.isMuted();
    btnAudio.classList.toggle('on', !m);
    btnAudio.innerHTML = m
      ? '<svg viewBox="0 0 24 24"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';
  }

  function updateCcButton() {
    btnCc.classList.toggle('on', ccEnabled);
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
        elExtra.innerHTML = `<div class="st-specs">${ch.specs.map((s) => `<div class="st-spec" data-grp="${s.group || ''}"><b>${s.beds}</b><span>${s.towers}</span></div>`).join('')}</div>`;
      } else if (ch.chips && ch.chips.length) {
        elExtra.innerHTML = `<div class="st-chips">${ch.chips.map((c) => `<span class="st-chip" data-chip="${c}">${c}</span>`).join('')}</div>`;
      } else {
        elExtra.innerHTML = '';
      }
      elCount.textContent = `0${idx + 1} / 0${CHAPTERS.length}`;
      setSpecLabel(ch.specLabel || '');
      if (ch.towerCues) {
        // Card content is (re)built after a short delay — restore the active tower cue readout
        const cue = cueIdx >= 0 ? ch.towerCues[cueIdx] : null;
        setSpecLabel(cue ? cue.spec : '');
        const grp = cue && cue.group ? cue.group : '';
        const chipName = cue && cue.chip ? cue.chip : '';
        elExtra.querySelectorAll('.st-spec').forEach((el) => {
          el.classList.toggle('lit', !!grp && el.dataset.grp === grp);
        });
        elExtra.querySelectorAll('.st-chip').forEach((el) => {
          el.classList.toggle('lit', !!chipName && el.dataset.chip === chipName);
        });
      }
      card.classList.remove('swap');
      card.classList.add('on');
    }, 150);
  }

  function setSpecLabel(text) {
    if (text) {
      elShotSpec.textContent = text;
      elShotSpec.classList.add('on');
    } else {
      elShotSpec.classList.remove('on');
    }
  }

  // Audio-synchronized lower-third readout + 3D golden tower highlight.
  // Driven directly by voiceover audio.currentTime (exact edge-tts WordBoundary timestamps),
  // falling back to elapsed chapter time when muted or jumping deterministically.
  function applyTowerCues(ch, elapsedSec, instant = false) {
    const cues = ch.towerCues;
    if (!cues) return;
    const vt = audio.getVoiceTime ? audio.getVoiceTime() : { time: -1, active: false };
    const sec = (!instant && vt.active) ? vt.time : Math.max(0, elapsedSec - 0.35);
    let idx = -1;
    for (let i = 0; i < cues.length; i++) if (sec >= cues[i].atSec) idx = i;
    if (idx === cueIdx && !instant) return;
    cueIdx = idx;
    const cue = idx >= 0 ? cues[idx] : null;
    if (towerHL) towerHL.setTowers(cue ? cue.towers : [], instant);
    setSpecLabel(cue ? cue.spec : '');
    const grp = cue && cue.group ? cue.group : '';
    const chipName = cue && cue.chip ? cue.chip : '';
    elExtra.querySelectorAll('.st-spec').forEach((el) => {
      el.classList.toggle('lit', !!grp && el.dataset.grp === grp);
    });
    elExtra.querySelectorAll('.st-chip').forEach((el) => {
      el.classList.toggle('lit', !!chipName && el.dataset.chip === chipName);
    });
  }

  function updateSegments(idx, progress) {
    for (let i = 0; i < CHAPTERS.length; i++) {
      segEls[i].classList.toggle('done', i < idx);
      if (i < idx) segFills[i].style.width = '100%';
      else if (i > idx) segFills[i].style.width = '0%';
      else segFills[i].style.width = `${(clamp01(progress) * 100).toFixed(1)}%`;
    }
  }

  function setCloudVeil(ch, progress) {
    if (!ch.clouds) {
      clouds.style.opacity = '0';
      return;
    }
    // Parting mist: starts translucent so the high establishing view (incl. the "Karachi" label) reads clearly
    const fade = 0.5 * (1 - EASE.outQuart(Math.min(1, progress / 0.34)));
    const scale = 1 + EASE.outQuart(Math.min(1, progress / 0.65)) * 0.45;
    clouds.style.opacity = fade.toFixed(3);
    clouds.style.transform = `scale(${scale.toFixed(3)})`;
  }

  function applyMapChapterAt(ch, t) {
    if (ch.phasedDescent) {
      // Scene 1: hold the high Karachi establishing view while the clouds part, then one continuous
      // ease-in-out dive close to the model, dropping elevation low and rotating around the towers
      const HOLD = 0.20;
      const td = Math.max(0, Math.min(1, (t - HOLD) / (1 - HOLD)));
      const uz = EASE.cinema(td);
      const up = EASE.cinema(Math.min(1, td / 0.92));
      const ub = EASE.cinema(td);
      applyMapPose({
        center: [lerp(ch.from.center[0], ch.to.center[0], uz), lerp(ch.from.center[1], ch.to.center[1], uz)],
        zoom: lerp(ch.from.zoom, ch.to.zoom, uz),
        pitch: lerp(ch.from.pitch, ch.to.pitch, up),
        bearing: lerpBearing(ch.from.bearing, ch.to.bearing, ub),
      });
      return;
    }
    const u = EASE.cinema(t);
    applyMapPose({
      center: [lerp(ch.from.center[0], ch.to.center[0], u), lerp(ch.from.center[1], ch.to.center[1], u)],
      zoom: lerp(ch.from.zoom, ch.to.zoom, u),
      pitch: lerp(ch.from.pitch, ch.to.pitch, u),
      bearing: ch.fullOrbit ? lerp(ch.from.bearing, ch.to.bearing, u) : lerpBearing(ch.from.bearing, ch.to.bearing, u),
    });
  }

  function applyThreeAt(shot, u) {
    if (!courtyardView) return;
    _pos.lerpVectors(shot.posFrom, shot.posTo, u);
    _look.lerpVectors(shot.lookFrom, shot.lookTo, u);
    const fov = lerp(shot.fovFrom, shot.fovTo, u);
    courtyardView.setCinematicPose(_pos, _look, fov);
    lastThree = { pos: _pos.clone(), look: _look.clone(), fov };
  }

  function enterChapter(idx, instant = false) {
    chapterIdx = Math.max(0, Math.min(CHAPTERS.length - 1, idx));
    const ch = CHAPTERS[chapterIdx];
    midSwitched = false;
    cueIdx = -1;
    blendFrom = null;
    fin.classList.remove('on');

    if (ch.mode) applyMode(ch.mode);
    highlights.setGroups(ch.highlights || []);
    renderCard(ch, chapterIdx);
    updateSegments(chapterIdx, 0);
    if (towerHL) {
      if (ch.towerCues) towerHL.setTowers([]);
      else towerHL.clear();
    }

    // Trigger chapter voiceover narration & film score chord evolution
    audio.playChapter(chapterIdx);

    const wasThree = !!(courtyardView && courtyardView.active);

    if (ch.three && courtyardView) {
      clouds.style.opacity = '0';
      if (wasThree && lastThree && !instant) {
        // Three.js -> Three.js (Courtyard -> Connect): stay in the 3D view and glide to the new start pose
        blendFrom = lastThree;
        courtyardView.enterCinematic(true);
        phase = 'trans';
      } else {
        // Mapbox -> Three.js: subtle silky crossfade into the Courtyard / Connect view
        courtyardView.enterCinematic(false);
        applyThreeAt(ch.three, 0);
        phase = 'play';
      }
      elapsed = 0;
      return;
    }

    if (wasThree) {
      // Three.js -> Mapbox: subtle silky crossfade back to the aerial map
      courtyardView.exit(false);
      lastThree = null;
    }

    if (instant || wasThree || !ch.transDur) {
      applyMapPose(ch.from);
      phase = 'play';
    } else {
      // Mapbox -> Mapbox: smooth eased glide from the previous end pose into this chapter's start pose
      transStartPose = getCurrentMapPose();
      phase = 'trans';
    }
    elapsed = 0;
    setCloudVeil(ch, 0);
    applyTowerCues(ch, 0);
  }

  function showFinale() {
    phase = 'finale';
    if (towerHL) towerHL.clear();
    updateSegments(CHAPTERS.length, 1);
    card.classList.remove('on');
    clouds.style.opacity = '0';
    fin.classList.add('on');
    pausedBadge.classList.remove('on');
  }

  function advance() {
    if (chapterIdx + 1 < CHAPTERS.length) enterChapter(chapterIdx + 1, false);
    else showFinale();
  }

  function tick(now) {
    rafId = 0;
    if (!active) return;
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

    if (!paused && phase !== 'finale') {
      const ch = CHAPTERS[chapterIdx];
      elapsed += dt;

      if (phase === 'trans') {
        if (ch.three && blendFrom) {
          const td = 0.9;
          const u = EASE.cinema(Math.min(1, elapsed / td));
          _pos.lerpVectors(blendFrom.pos, ch.three.posFrom, u);
          _look.lerpVectors(blendFrom.look, ch.three.lookFrom, u);
          courtyardView.setCinematicPose(_pos, _look, lerp(blendFrom.fov, ch.three.fovFrom, u));
          lastThree = { pos: _pos.clone(), look: _look.clone(), fov: lerp(blendFrom.fov, ch.three.fovFrom, u) };
          if (elapsed >= td) { blendFrom = null; phase = 'play'; elapsed = 0; }
        } else {
          const u = EASE.cinema(Math.min(1, elapsed / ch.transDur));
          applyMapPose({
            center: [lerp(transStartPose.center[0], ch.from.center[0], u), lerp(transStartPose.center[1], ch.from.center[1], u)],
            zoom: lerp(transStartPose.zoom, ch.from.zoom, u),
            pitch: lerp(transStartPose.pitch, ch.from.pitch, u),
            bearing: lerpBearing(transStartPose.bearing, ch.from.bearing, u),
          });
          if (elapsed >= ch.transDur) { phase = 'play'; elapsed = 0; }
        }
      } else {
        const t = Math.min(1, elapsed / ch.dur);
        const u = EASE.cinema(t);
        if (ch.three) {
          applyThreeAt(ch.three, u);
        } else {
          applyMapChapterAt(ch, t);
          setCloudVeil(ch, t);
          applyTowerCues(ch, elapsed, false);
          if (ch.midMode && !midSwitched && t >= (ch.midAt || 0.5)) {
            midSwitched = true;
            applyMode(ch.midMode);
          }
        }
        updateSegments(chapterIdx, t);
        if (t >= 1) advance();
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
    if (mapboxHost && mapboxHost.setTourClutter) {
      mapboxHost.setTourClutter(true);
    }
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
    if (towerHL) towerHL.clear();
    highlights.clearAll();
    lastThree = null;
    blendFrom = null;
    cutVeil.classList.remove('on');
    clouds.style.opacity = '0';
    card.classList.remove('on', 'swap');
    fin.classList.remove('on');
    pausedBadge.classList.remove('on');
    document.body.classList.remove('tour-on');
    if (mapboxHost && mapboxHost.setTourClutter) {
      mapboxHost.setTourClutter(false);
    }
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

  // Deterministic chapter jump helper (kept for QA/verification & chapter navigation)
  function jumpToShot(chIdx, _sIdx = 0, progress = 0.5) {
    if (!active) start(chIdx);
    else enterChapter(chIdx, true);
    const ch = CHAPTERS[chapterIdx];
    const p = clamp01(progress);
    phase = 'play';
    elapsed = p * ch.dur;
    if (ch.three) applyThreeAt(ch.three, EASE.cinema(p));
    else {
      applyMapChapterAt(ch, p);
      setCloudVeil(ch, p);
      if (ch.midMode && p >= (ch.midAt || 0.5)) {
        midSwitched = true;
        applyMode(ch.midMode);
      }
      cueIdx = -1;
      applyTowerCues(ch, elapsed, true);
    }
    updateSegments(chapterIdx, p);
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

  const pauseOnUserInteract = (e) => {
    if (!active || paused || phase === 'finale') return;
    if (e.target && e.target.closest && e.target.closest('.st-dock, .st-fin')) return;
    if (courtyardView && courtyardView.active) return;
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
    get playing() { return active && !paused && phase !== 'finale'; },
    get chapterIndex() { return chapterIdx; },
    get shotIndex() { return 0; },
    start,
    exit,
    pause: () => { if (active && !paused) togglePause(); },
    jumpToChapter: (idx) => enterChapter(idx, true),
    jumpToShot,
    togglePause,
  };
}
