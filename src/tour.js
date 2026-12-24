// 4K Hollywood / Netflix-Grade Multi-Cut Cinematic Guided Tour for The Seven (Plot LA-4, Karachi).
// 8 Narrated Chapters · 19 Distinct Purposeful Cinema Shots · Varied Speeds, Angles, Elevations & Directions.
// - 100% synchronized Mapbox + Three.js lighting (Day / Dusk / Night) via single applyMode() source of truth
// - Vivid multi-comet animated golden highway light-streams (M-9, Shahrah-e-Pakistan, Rashid Minhas Rd, Lyari Expressway)
// - Sleek Three.js 3D architectural tower highlighting paired with lower-third editorial specs (ZERO text over 3D models!)
// - Pure, unobstructed Three.js upward-looking Courtyard & Inside-The-Connect@20F Steadicam shots (ZERO floating chips!)
// - Lazy-loaded neural voiceover narration + procedural Web Audio ambient film score with automatic ducking
import * as THREE from 'three';
import { createTourHighlights, createTowerHighlighter, LUCKY_ONE_CENTER } from './tourHighlights.js';
import { createTourAudio } from './tourAudio.js';

const SITE = [67.08675, 24.94592];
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
const CHAPTERS = [
  {
    eyebrow: 'THE SEVEN · KARACHI',
    title: 'A Landmark Above the Skyline',
    caption: 'High above Karachi, a new architectural signature emerges — seven 35-storey towers rising as one landmark on Plot LA-4.',
    mode: 'day',
    highlights: ['plot'],
    chips: ['Plot LA-4 · FB Area Block 21', '7 Towers · 35 Storeys'],
    shots: [
      {
        // Shot 1A: Fast speed-ramp high-altitude dive breaking through volumetric clouds
        dur: 5.2,
        ease: 'speedRamp',
        clouds: true,
        from: { center: [67.0810, 24.9410], zoom: 11.15, pitch: 18, bearing: 118 },
        to:   { center: SITE,               zoom: 14.40, pitch: 54, bearing: 152 },
      },
      {
        // Shot 1B: Crisp cut to a low, sweeping heroic wide-angle approach skimming toward the seven towers
        dur: 6.4,
        ease: 'glide',
        cut: 'hard',
        from: { center: [67.0852, 24.9448], zoom: 15.65, pitch: 68, bearing: 196 },
        to:   { center: SITE,               zoom: 16.55, pitch: 64, bearing: 158 },
      },
    ],
  },
  {
    eyebrow: 'CITY CONNECTIVITY',
    title: 'Four Express Arteries',
    caption: 'Anchored directly at the Shahrah-e-Pakistan & Rashid Minhas interchange, with seamless access to Lyari Expressway and the M-9 Motorway.',
    mode: 'dusk',
    highlights: ['roads', 'plot'],
    chips: ['M-9 Motorway', 'Shahrah-e-Pakistan', 'Rashid Minhas Rd', 'Lyari Expressway'],
    shots: [
      {
        // Shot 2A: High angled God's-eye establishing shot showing all 4 glowing golden arteries
        dur: 3.5,
        ease: 'outQuart',
        cut: 'dip',
        from: { center: INTERCHANGE, zoom: 13.05, pitch: 48, bearing: 112 },
        to:   { center: INTERCHANGE, zoom: 13.85, pitch: 56, bearing: 138 },
      },
      {
        // Shot 2B: Fast, low dynamic tracking shot sweeping along Lyari Expressway & Shahrah-e-Pakistan interchange
        dur: 3.2,
        ease: 'glide',
        cut: 'hard',
        from: { center: LEW_MID,     zoom: 14.85, pitch: 66, bearing: 168 },
        to:   { center: INTERCHANGE, zoom: 15.35, pitch: 64, bearing: 198 },
      },
      {
        // Shot 2C: Opposite-direction reverse angle pulling swiftly across Rashid Minhas Road into Plot LA-4
        dur: 3.2,
        ease: 'push',
        cut: 'hard',
        from: { center: RASHID_MID, zoom: 14.65, pitch: 62, bearing: 26 },
        to:   { center: SITE,       zoom: 15.55, pitch: 58, bearing: -14 },
      },
    ],
  },
  {
    eyebrow: 'NEIGHBORHOOD LANDMARK',
    title: 'Steps From Lucky One Mall',
    caption: 'Just two minutes down Rashid Minhas Road lies Karachi’s premier retail, cinema, and dining destination.',
    mode: 'dusk',
    highlights: ['lucky', 'plot'],
    chips: ['Lucky One Mall · 1.3 km', '2 Min · Rashid Minhas Rd'],
    shots: [
      {
        // Shot 3A: Sweeping medium-altitude orbit around the glowing 3D champagne-gold Lucky One Mall volume
        dur: 5.2,
        ease: 'glide',
        cut: 'hard',
        from: { center: LUCKY_ONE_CENTER, zoom: 16.05, pitch: 62, bearing: 142 },
        to:   { center: LUCKY_ONE_CENTER, zoom: 16.45, pitch: 66, bearing: 214 },
      },
      {
        // Shot 3B: Fast directional glide following the luminous golden light-stream straight up Rashid Minhas Rd onto Plot LA-4
        dur: 5.4,
        ease: 'speedRamp',
        cut: 'hard',
        from: { center: LUCKY_ONE_CENTER, zoom: 15.55, pitch: 64, bearing: 10 },
        to:   { center: SITE,             zoom: 16.15, pitch: 60, bearing: -12 },
      },
    ],
  },
  {
    eyebrow: 'PLOT LA-4 MASTERPLAN',
    title: 'Seven Iconic Towers',
    caption: 'Elite, Oasis, Imperial, Alpha, Harmony, Cove, and Nexus — sculpted in harmony around a private urban sanctuary.',
    mode: 'day',
    highlights: ['plot'],
    chips: ['Elite', 'Oasis', 'Imperial', 'Alpha', 'Harmony', 'Cove', 'Nexus'],
    shots: [
      {
        // Shot 4A: Sweeping low-angle dramatic orbit from Southwest catching the full 7-tower silhouette
        dur: 3.6,
        ease: 'glide',
        cut: 'dip',
        highlightTowers: ['T1', 'T2'],
        shotSpec: 'FRONTAGE TOWERS · ELITE & OASIS',
        from: { center: SITE, zoom: 16.25, pitch: 68, bearing: 208 },
        to:   { center: SITE, zoom: 16.65, pitch: 65, bearing: 156 },
      },
      {
        // Shot 4B: High diagonal bird's-eye sweep from Northeast looking down across rooflines & Connect skybridges
        dur: 3.5,
        ease: 'glide',
        cut: 'hard',
        highlightTowers: ['T3', 'T4', 'T6'],
        shotSpec: 'CENTRAL SANCTUARY · IMPERIAL, ALPHA & COVE',
        from: { center: SITE, zoom: 16.35, pitch: 48, bearing: 32 },
        to:   { center: SITE, zoom: 16.80, pitch: 56, bearing: 82 },
      },
      {
        // Shot 4C: Fast tight upward-angled facade pass illuminating Harmony & Nexus
        dur: 3.9,
        ease: 'push',
        cut: 'hard',
        highlightTowers: ['T5', 'T6', 'T7'],
        shotSpec: 'NORTHERN CROWN · HARMONY, COVE & NEXUS',
        from: { center: SITE, zoom: 16.85, pitch: 70, bearing: 292 },
        to:   { center: SITE, zoom: 17.25, pitch: 66, bearing: 242 },
      },
    ],
  },
  {
    eyebrow: 'INSIDE THE COMPOUND',
    title: 'Car-Free Courtyard Living',
    caption: 'Step into a serene, car-free landscaped courtyard where lush podium gardens open dramatically to 35 storeys overhead.',
    mode: 'day',
    highlights: [],
    chips: ['Car-Free Landscaped Courtyard', 'Podium Gardens', '35-Storey Towers'],
    shots: [
      {
        // Shot 5A: Energetic upward tilt-reveal from Central Courtyard looking straight up the soaring 35-storey towers
        dur: 5.8,
        ease: 'speedRamp',
        cut: 'dip',
        three: {
          posFrom:  new THREE.Vector3(-17.0, 29.8, 17.0),
          posTo:    new THREE.Vector3(-7.0, 30.2, 7.0),
          lookFrom: new THREE.Vector3(16.0, 42.0, -14.0),
          lookTo:   new THREE.Vector3(12.0, 114.0, -12.0),
          fovFrom:  52,
          fovTo:    64,
        },
      },
      {
        // Shot 5B: Smooth lateral Steadicam tracking shot from East Garden sweeping across the sunlit courtyard canopy
        dur: 5.4,
        ease: 'glide',
        cut: 'hard',
        three: {
          posFrom:  new THREE.Vector3(20.0, 30.0, 14.0),
          posTo:    new THREE.Vector3(8.0, 30.4, -8.0),
          lookFrom: new THREE.Vector3(-24.0, 68.0, 8.0),
          lookTo:   new THREE.Vector3(-28.0, 96.0, -18.0),
          fovFrom:  58,
          fovTo:    54,
        },
      },
    ],
  },
  {
    eyebrow: 'THE CONNECT @ 20F',
    title: 'Elevated Skybridge Community',
    caption: 'Walk The Connect on the 20th floor — uniting all seven towers with an infinity sky pool, wellness club, lounges, and gardens.',
    mode: 'day',
    highlights: [],
    chips: ['Infinity Sky Pool', 'Fitness & Wellness Club', 'Sky Lounges', 'Rooftop Gardens'],
    shots: [
      {
        // Shot 6A: Smooth forward Steadicam walk gliding right through the glass-truss skybridge corridor
        dur: 6.0,
        ease: 'glide',
        cut: 'dip',
        shotSpec: 'THE CONNECT @ 20F · SKYBRIDGE CORRIDOR',
        three: {
          posFrom:  new THREE.Vector3(-42.5, 75.95, 16.5),
          posTo:    new THREE.Vector3(-31.0, 75.95, -2.5),
          lookFrom: new THREE.Vector3(10.0, 80.0, 26.0),
          lookTo:   new THREE.Vector3(22.0, 96.0, 0.0),
          fovFrom:  58,
          fovTo:    52,
        },
      },
      {
        // Shot 6B: Elevated parallax glide panning across the skybridge courtyard & sky-deck vista
        dur: 5.8,
        ease: 'cinema',
        cut: 'hard',
        shotSpec: 'INFINITY SKY POOL · WELLNESS CLUB · SKY LOUNGES',
        three: {
          posFrom:  new THREE.Vector3(-18.0, 78.2, 34.0),
          posTo:    new THREE.Vector3(12.0, 79.0, 22.0),
          lookFrom: new THREE.Vector3(24.0, 86.0, -18.0),
          lookTo:   new THREE.Vector3(-26.0, 92.0, -24.0),
          fovFrom:  54,
          fovTo:    58,
        },
      },
    ],
  },
  {
    eyebrow: 'TAILORED RESIDENCES',
    title: '2 to 6 Bed Luxury Apartments',
    caption: 'From refined 2-bedroom residences to expansive 6-bedroom sky suites, every floor plan is crafted for natural light and openness.',
    mode: 'dusk',
    highlights: ['plot'],
    specs: [
      { beds: '2 Bed',     towers: 'Imperial & Alpha',        group: 'A' },
      { beds: '3 & 6 Bed', towers: 'Harmony, Cove & Nexus',   group: 'B' },
      { beds: '4 & 5 Bed', towers: 'Elite & Oasis',           group: 'C' },
    ],
    shots: [
      {
        // Shot 7A: Dynamic close-up facade sweep along Imperial & Alpha (highlighted in 3D!)
        dur: 4.0,
        ease: 'glide',
        cut: 'dip',
        highlightTowers: ['T3', 'T4'],
        activeSpecGroup: 'A',
        shotSpec: '2 BED RESIDENCES · IMPERIAL & ALPHA',
        from: { center: SITE, zoom: 16.95, pitch: 68, bearing: 108 },
        to:   { center: SITE, zoom: 17.30, pitch: 64, bearing: 62 },
      },
      {
        // Shot 7B: Opposite-direction sweep across Harmony, Cove & Nexus (highlighted in 3D!)
        dur: 4.0,
        ease: 'glide',
        cut: 'hard',
        highlightTowers: ['T5', 'T6', 'T7'],
        activeSpecGroup: 'B',
        shotSpec: '3 & 6 BED RESIDENCES · HARMONY, COVE & NEXUS',
        from: { center: SITE, zoom: 16.85, pitch: 66, bearing: 304 },
        to:   { center: SITE, zoom: 17.20, pitch: 62, bearing: 348 },
      },
      {
        // Shot 7C: Sweeping golden-hour pass across Elite & Oasis (highlighted in 3D!)
        dur: 4.0,
        ease: 'push',
        cut: 'hard',
        highlightTowers: ['T1', 'T2'],
        activeSpecGroup: 'C',
        shotSpec: '4 & 5 BED RESIDENCES · ELITE & OASIS',
        from: { center: SITE, zoom: 16.90, pitch: 68, bearing: 218 },
        to:   { center: SITE, zoom: 17.25, pitch: 64, bearing: 168 },
      },
    ],
  },
  {
    eyebrow: 'KARACHI’S NEW ICON',
    title: 'Golden Hour to Nightfall',
    caption: 'As twilight settles over Karachi, The Seven illuminates the skyline — ready for you to explore.',
    mode: 'dusk',
    highlights: ['plot'],
    chips: ['Plot LA-4 · Karachi', 'Ready to Explore in 3D'],
    shots: [
      {
        // Shot 8A: Dramatic golden-hour Dusk wide pull-back across the illuminated interchange & towers
        dur: 4.4,
        ease: 'glide',
        cut: 'hard',
        mode: 'dusk',
        from: { center: SITE, zoom: 16.45, pitch: 64, bearing: 168 },
        to:   { center: SITE, zoom: 15.85, pitch: 60, bearing: 132 },
      },
      {
        // Shot 8B: Match cut into luminous Nightfall (100% synced Mapbox + 3D towers with warm glowing windows!)
        dur: 5.2,
        ease: 'outQuart',
        cut: 'dip',
        mode: 'night',
        from: { center: SITE, zoom: 15.95, pitch: 62, bearing: 132 },
        to:   { center: SITE, zoom: 15.35, pitch: 57, bearing: 96 },
      },
    ],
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
  border:1px solid rgba(216,181,108,.36);color:#f3dfb0;font:500 9.5px/1 inherit;letter-spacing:.06em}
.st-specs{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.st-spec{padding:4.5px 9px;border-radius:7px;background:rgba(12,11,9,.68);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
  border:1px solid rgba(216,181,108,.28);display:flex;flex-direction:column;gap:2px;transition:border-color .3s,background .3s,transform .3s}
.st-spec.lit{background:rgba(216,181,108,.2);border-color:rgba(246,216,138,.82);transform:translateY(-1px)}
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
  let shotIdx = 0;
  let phase = 'play'; // 'play' | 'finale'
  let shotElapsed = 0;
  let chapterElapsed = 0;
  let savedMode = 'day';
  let rafId = 0;
  let lastNow = 0;
  let cardTimer = 0;
  let cutTimer = 0;

  // Scratch vectors for Three.js shots
  const _pos = new THREE.Vector3();
  const _look = new THREE.Vector3();

  function chapterTotalDur(ch) {
    let s = 0;
    for (const sh of ch.shots) s += sh.dur;
    return s;
  }

  function triggerDipCut() {
    clearTimeout(cutTimer);
    cutVeil.classList.add('on');
    cutTimer = setTimeout(() => {
      cutVeil.classList.remove('on');
    }, 140);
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

  function applyMapPose(p) {
    map.jumpTo({
      center: p.center,
      zoom: p.zoom,
      pitch: p.pitch,
      bearing: p.bearing,
    });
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
        elExtra.innerHTML = `<div class="st-chips">${ch.chips.map((c) => `<span class="st-chip">${c}</span>`).join('')}</div>`;
      } else {
        elExtra.innerHTML = '';
      }
      elCount.textContent = `0${idx + 1} / 0${CHAPTERS.length}`;
      updateShotEditorial(ch.shots[shotIdx]);
      card.classList.remove('swap');
      card.classList.add('on');
    }, 150);
  }

  function updateShotEditorial(shot) {
    if (shot && shot.shotSpec) {
      elShotSpec.textContent = shot.shotSpec;
      elShotSpec.classList.add('on');
    } else {
      elShotSpec.classList.remove('on');
    }
    const activeGrp = shot && shot.activeSpecGroup ? shot.activeSpecGroup : '';
    elExtra.querySelectorAll('.st-spec').forEach((el) => {
      el.classList.toggle('lit', !!activeGrp && el.dataset.grp === activeGrp);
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

  function setCloudVeil(shot, progress) {
    if (!shot || !shot.clouds) {
      clouds.style.opacity = '0';
      return;
    }
    const fade = 1 - EASE.outQuart(Math.min(1, progress / 0.58));
    const scale = 1 + EASE.outQuart(Math.min(1, progress / 0.65)) * 0.45;
    clouds.style.opacity = fade.toFixed(3);
    clouds.style.transform = `scale(${scale.toFixed(3)})`;
  }

  function applyShotAt(shot, t) {
    const easeFn = EASE[shot.ease] || EASE.cinema;
    const u = easeFn(t);
    if (shot.three && courtyardView) {
      _pos.lerpVectors(shot.three.posFrom, shot.three.posTo, u);
      _look.lerpVectors(shot.three.lookFrom, shot.three.lookTo, u);
      const fov = lerp(shot.three.fovFrom, shot.three.fovTo, u);
      courtyardView.setCinematicPose(_pos, _look, fov);
    } else if (shot.from && shot.to) {
      applyMapPose({
        center: [lerp(shot.from.center[0], shot.to.center[0], u), lerp(shot.from.center[1], shot.to.center[1], u)],
        zoom: lerp(shot.from.zoom, shot.to.zoom, u),
        pitch: lerp(shot.from.pitch, shot.to.pitch, u),
        bearing: lerpBearing(shot.from.bearing, shot.to.bearing, u),
      });
    }
    setCloudVeil(shot, t);
  }

  function enterShot(ch, sIdx, allowDip = true) {
    shotIdx = Math.max(0, Math.min(ch.shots.length - 1, sIdx));
    shotElapsed = 0;
    const shot = ch.shots[shotIdx];

    if (allowDip && shot.cut === 'dip') {
      triggerDipCut();
    }

    // Per-shot mode override (e.g. Ch8 Shot 8A Dusk -> Shot 8B Night)
    const wantMode = shot.mode || ch.mode;
    if (wantMode) applyMode(wantMode);

    // 3D Tower architectural highlight (ZERO text over models!)
    if (towerHL) {
      if (shot.highlightTowers && shot.highlightTowers.length) {
        towerHL.setTowers(shot.highlightTowers);
      } else {
        towerHL.setTowers([]);
      }
    }

    // Switch cleanly between Mapbox and Three.js Courtyard/Connect camera
    if (shot.three && courtyardView) {
      courtyardView.enterCinematic(shot.cut === 'hard');
    } else if (courtyardView && courtyardView.active) {
      courtyardView.exit(shot.cut === 'hard');
    }

    applyShotAt(shot, 0);
    updateShotEditorial(shot);
  }

  function enterChapter(idx, instant = false) {
    chapterIdx = Math.max(0, Math.min(CHAPTERS.length - 1, idx));
    const ch = CHAPTERS[chapterIdx];
    chapterElapsed = 0;
    phase = 'play';
    fin.classList.remove('on');

    if (ch.mode) applyMode(ch.mode);
    highlights.setGroups(ch.highlights || []);
    renderCard(ch, chapterIdx);
    updateSegments(chapterIdx, 0);

    // Trigger chapter voiceover narration & film score chord evolution
    audio.playChapter(chapterIdx);

    enterShot(ch, 0, !instant);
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

  function tick(now) {
    rafId = 0;
    if (!active) return;
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

    if (!paused && phase !== 'finale') {
      const ch = CHAPTERS[chapterIdx];
      const shot = ch.shots[shotIdx];
      shotElapsed += dt;
      chapterElapsed += dt;

      const st = Math.min(1, shotElapsed / shot.dur);
      applyShotAt(shot, st);
      updateSegments(chapterIdx, chapterElapsed / chapterTotalDur(ch));

      if (st >= 1) {
        if (shotIdx + 1 < ch.shots.length) {
          enterShot(ch, shotIdx + 1, true);
        } else if (chapterIdx + 1 < CHAPTERS.length) {
          enterChapter(chapterIdx + 1, false);
        } else {
          showFinale();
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
    clearTimeout(cutTimer);
    audio.stop();
    if (courtyardView && courtyardView.active) courtyardView.exit(true);
    if (towerHL) towerHL.clear();
    highlights.clearAll();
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

  // Deterministic shot jump helper (for QA/verification & chapter navigation)
  function jumpToShot(chIdx, sIdx = 0, progress = 0.5) {
    if (!active) start(chIdx);
    else enterChapter(chIdx, true);
    const ch = CHAPTERS[chapterIdx];
    enterShot(ch, sIdx, false);
    const shot = ch.shots[shotIdx];
    const p = clamp01(progress);
    shotElapsed = p * shot.dur;
    let prev = 0;
    for (let i = 0; i < shotIdx; i++) prev += ch.shots[i].dur;
    chapterElapsed = prev + shotElapsed;
    applyShotAt(shot, p);
    updateSegments(chapterIdx, chapterElapsed / chapterTotalDur(ch));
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
    get shotIndex() { return shotIdx; },
    start,
    exit,
    pause: () => { if (active && !paused) togglePause(); },
    jumpToChapter: (idx) => enterChapter(idx, true),
    jumpToShot,
    togglePause,
  };
}
