// Ultra-Premium Cinematic Guided Tour: 8 seamless Mapbox 3D chapters (~71 s)
// Zero per-frame allocations; Mapbox highlight layers fade on the GPU via native paint transitions.
import { webToLngLat } from './mapboxHost.js';
import { createTourHighlights, LUCKY_ONE_CENTER } from './tourHighlights.js';

const SITE = webToLngLat(16, -6);
const INTERCHANGE = [67.0878, 24.9448];
const LUCKY_MID = [
  (SITE[0] + LUCKY_ONE_CENTER[0]) * 0.5,
  (SITE[1] + LUCKY_ONE_CENTER[1]) * 0.5,
];
const COURTYARD = webToLngLat(4, 6);
const CONNECT_A = webToLngLat(-14, 18);
const CONNECT_B = webToLngLat(18, 6);
const RESIDENCES = webToLngLat(12, 4);

const CHAPTERS = [
  {
    eyebrow: 'THE SEVEN · KARACHI',
    title: 'A Landmark Above the Skyline',
    sub: 'Seven 35-storey towers uniting on Plot LA-4 at the heart of North Karachi.',
    dur: 8.5,
    transDur: 0.4,
    mode: 'day',
    clouds: true,
    highlights: ['plot'],
    chips: ['Plot LA-4 · FB Area Block 21', '7 Towers · 35 Floors'],
    from: { center: [67.0825, 24.9410], zoom: 11.75, pitch: 24, bearing: 128 },
    to:   { center: SITE,               zoom: 14.25, pitch: 48, bearing: 146 },
  },
  {
    eyebrow: 'CITY CONNECTIVITY',
    title: 'Direct Arterial Access',
    sub: 'Positioned directly on the Shahrah-e-Pakistan × Rashid Minhas interchange with seamless access to the M-9 Motorway.',
    dur: 9.5,
    transDur: 1.5,
    mode: 'day',
    highlights: ['roads', 'plot'],
    chips: ['M-9 Motorway', 'Shahrah-e-Pakistan', 'Rashid Minhas Rd'],
    from: { center: INTERCHANGE, zoom: 13.75, pitch: 50, bearing: 130 },
    to:   { center: INTERCHANGE, zoom: 14.70, pitch: 56, bearing: 164 },
  },
  {
    eyebrow: 'NEIGHBORHOOD LANDMARK',
    title: 'Steps From Lucky One Mall',
    sub: 'Karachi’s premier retail, cinema, and dining destination sits just two minutes down Rashid Minhas Road.',
    dur: 8.5,
    transDur: 1.6,
    mode: 'day',
    highlights: ['lucky', 'plot'],
    chips: ['Lucky One Mall · 1.3 km', '2 Min Drive · Rashid Minhas Rd'],
    from: { center: LUCKY_MID,        zoom: 15.15, pitch: 56, bearing: 164 },
    to:   { center: LUCKY_ONE_CENTER, zoom: 15.75, pitch: 61, bearing: 196 },
  },
  {
    eyebrow: 'PLOT LA-4 MASTERPLAN',
    title: 'Seven Iconic Towers',
    sub: 'Elite, Oasis, Imperial, Alpha, Harmony, Cove & Nexus — sculpted as one cohesive vertical sanctuary.',
    dur: 9.0,
    transDur: 1.8,
    mode: 'day',
    highlights: ['plot'],
    chips: ['Elite', 'Oasis', 'Imperial', 'Alpha', 'Harmony', 'Cove', 'Nexus'],
    from: { center: SITE, zoom: 16.15, pitch: 60, bearing: 174 },
    to:   { center: SITE, zoom: 16.70, pitch: 63, bearing: 112 },
  },
  {
    eyebrow: 'INSIDE THE COMPOUND',
    title: 'Car-Free Courtyard Living',
    sub: 'Lush landscaped gardens and serene podium walkways framed dramatically by 35-storey facades.',
    dur: 9.0,
    transDur: 1.7,
    mode: 'day',
    highlights: ['courtyard'],
    chips: ['Car-Free Landscaped Podium', 'Private Drop-Offs', '35-Storey Towers'],
    from: { center: COURTYARD, zoom: 18.25, pitch: 80, bearing: 140 },
    to:   { center: COURTYARD, zoom: 18.55, pitch: 84, bearing: 208 },
  },
  {
    eyebrow: 'THE CONNECT @ 20F',
    title: 'Elevated Skybridge Community',
    sub: 'A signature 20th-floor amenity deck linking all seven towers high above the Karachi skyline.',
    dur: 9.0,
    transDur: 1.5,
    mode: 'day',
    highlights: ['connect'],
    chips: ['Infinity Sky Pool', 'Fitness & Wellness Club', 'Sky Lounges', 'Rooftop Gardens'],
    from: { center: CONNECT_A, zoom: 17.85, pitch: 76, bearing: 112 },
    to:   { center: CONNECT_B, zoom: 18.25, pitch: 81, bearing: 172 },
  },
  {
    eyebrow: 'TAILORED RESIDENCES',
    title: '2 to 6 Bed Luxury Apartments',
    sub: '18 distinct layouts across 29 residential floors per tower — click any floor afterward to explore 3D plans.',
    dur: 8.5,
    transDur: 1.6,
    mode: 'day',
    highlights: [],
    specs: [
      { beds: '2 Bed', towers: 'Imperial · Alpha' },
      { beds: '3 Bed', towers: 'Harmony · Cove · Nexus' },
      { beds: '4 Bed', towers: 'Elite · Oasis' },
      { beds: '5 Bed', towers: 'Oasis' },
      { beds: '6 Bed', towers: 'Nexus' },
    ],
    from: { center: RESIDENCES, zoom: 16.85, pitch: 64, bearing: 158 },
    to:   { center: RESIDENCES, zoom: 17.05, pitch: 62, bearing: 96 },
  },
  {
    eyebrow: 'SKYLINE FINALE',
    title: 'Golden Hour to Nightfall',
    sub: 'Watch the towers illuminate against the evening sky as Karachi comes alive below.',
    dur: 9.5,
    transDur: 1.6,
    mode: 'dusk',
    midMode: 'night',
    midAt: 0.52,
    highlights: ['plot'],
    chips: ['Panoramic City Views', 'Dusk & Night Illumination'],
    from: { center: SITE, zoom: 16.55, pitch: 65, bearing: 120 },
    to:   { center: SITE, zoom: 15.65, pitch: 55, bearing: 205 },
  },
];

const CSS = `
/* Cinema letterbox & vignette */
.st-letter{position:fixed;left:0;right:0;z-index:14;height:36px;background:#090807;pointer-events:none;
  transition:transform .7s cubic-bezier(.22,1,.36,1);will-change:transform}
.st-letter.top{top:0;transform:translate3d(0,-100%,0)}
.st-letter.bot{bottom:0;transform:translate3d(0,100%,0)}
body.tour-on .st-letter.top,body.tour-on .st-letter.bot{transform:translate3d(0,0,0)}
.st-vig{position:fixed;inset:0;z-index:13;pointer-events:none;opacity:0;
  background:radial-gradient(ellipse at 50% 48%,transparent 52%,rgba(7,6,5,.58) 100%);
  transition:opacity .7s ease}
body.tour-on .st-vig{opacity:1}

/* GPU-composited volumetric cloud veil for Chapter 1 descent */
.st-clouds{position:fixed;inset:-12%;z-index:14;pointer-events:none;opacity:0;transform:scale(1);
  will-change:opacity,transform;
  background:
    radial-gradient(ellipse 68% 48% at 24% 34%,rgba(248,246,241,.92) 0%,rgba(235,238,243,.52) 48%,transparent 76%),
    radial-gradient(ellipse 72% 52% at 76% 42%,rgba(250,248,244,.9) 0%,rgba(232,236,242,.48) 50%,transparent 78%),
    radial-gradient(ellipse 84% 58% at 50% 62%,rgba(246,244,239,.88) 0%,rgba(229,233,240,.42) 52%,transparent 80%),
    linear-gradient(180deg,rgba(244,246,249,.86) 0%,rgba(236,240,246,.65) 55%,rgba(232,236,242,.3) 100%)}

/* Editorial story card */
.st-card{position:fixed;left:34px;bottom:106px;z-index:16;max-width:min(520px,calc(100vw - 68px));
  pointer-events:none;opacity:0;transform:translate3d(0,18px,0);
  transition:opacity .55s cubic-bezier(.22,1,.36,1),transform .65s cubic-bezier(.22,1,.36,1);
  color:#f7f1e6;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif;
  text-shadow:0 2px 18px rgba(0,0,0,.55)}
.st-card.on{opacity:1;transform:translate3d(0,0,0)}
.st-card.swap{opacity:0;transform:translate3d(0,10px,0);transition:opacity .22s ease,transform .22s ease}
.st-eye{display:flex;align-items:center;gap:10px;font:600 10.5px/1 inherit;letter-spacing:.24em;text-transform:uppercase;color:#e5c378}
.st-eye::before{content:"";width:22px;height:1px;background:linear-gradient(90deg,transparent,#e5c378)}
.st-title{margin-top:9px;font:400 clamp(24px,3.1vw,36px)/1.08 Georgia,"Times New Roman",serif;letter-spacing:.012em;color:#fbf6ec}
.st-sub{margin-top:8px;font:400 13.5px/1.45 inherit;color:rgba(247,241,230,.84);max-width:460px}
.st-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.st-chip{padding:5px 10px;border-radius:999px;font:500 11px/1 inherit;letter-spacing:.06em;color:#f5e4bc;
  background:rgba(15,13,11,.56);border:1px solid rgba(216,181,108,.38);
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
.st-specs{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.st-spec{display:flex;flex-direction:column;gap:2px;padding:7px 11px;border-radius:10px;
  background:rgba(14,12,10,.64);border:1px solid rgba(216,181,108,.38);
  -webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
.st-spec b{font:600 12px/1.1 inherit;color:#f3d999;letter-spacing:.04em}
.st-spec span{font:400 10.5px/1.15 inherit;color:rgba(247,241,230,.78)}

/* Minimal cinema control dock */
.st-dock{position:fixed;left:50%;bottom:44px;z-index:16;transform:translate3d(-50%,28px,0);opacity:0;visibility:hidden;
  transition:transform .6s cubic-bezier(.22,1,.36,1),opacity .35s,visibility 0s linear .6s;
  display:flex;align-items:center;gap:12px;padding:7px 10px;border-radius:999px;
  color:#f6efe2;background:rgba(14,12,10,.72);-webkit-backdrop-filter:blur(22px) saturate(1.5);backdrop-filter:blur(22px) saturate(1.5);
  box-shadow:0 16px 44px rgba(0,0,0,.48),inset 0 0 0 .5px rgba(216,181,108,.42);
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
.st-dock.on{transform:translate3d(-50%,0,0);opacity:1;visibility:visible;transition:transform .6s cubic-bezier(.22,1,.36,1),opacity .35s}
.st-dock button{appearance:none;border:0;background:transparent;color:#f6efe2;cursor:pointer;display:grid;place-items:center;transition:background .2s,color .2s,transform .15s}
.st-dock .st-ico{width:32px;height:32px;border-radius:50%;background:rgba(255,255,255,.07)}
.st-dock .st-ico:hover{background:rgba(216,181,108,.26);color:#fff}
.st-dock .st-ico:active{transform:scale(.93)}
.st-dock .st-pp{width:36px;height:36px;background:rgba(216,181,108,.2);color:#f5dea6}
.st-dock .st-pp:hover{background:rgba(216,181,108,.36);color:#fff}
.st-pills{display:flex;align-items:center;gap:5px;padding:0 4px}
.st-pills button{width:18px;height:4px;border-radius:999px;padding:0;background:rgba(246,239,226,.25);transition:width .35s cubic-bezier(.22,1,.36,1),background .3s}
.st-pills button:hover{background:rgba(246,239,226,.55)}
.st-pills button.done{background:rgba(216,181,108,.52)}
.st-pills button.on{width:34px;background:linear-gradient(90deg,#d8b56c,#f5dea6)}
.st-count{font:600 10.5px/1 inherit;letter-spacing:.14em;color:rgba(246,239,226,.7);min-width:38px;text-align:center;font-variant-numeric:tabular-nums}
.st-exit{height:32px;padding:0 12px;border-radius:999px;font:500 11.5px/1 inherit;letter-spacing:.06em;color:rgba(246,239,226,.85);background:rgba(255,255,255,.07)}
.st-exit:hover{background:rgba(255,255,255,.16);color:#fff}
.st-prog{position:fixed;left:0;right:0;bottom:36px;height:2px;z-index:16;pointer-events:none;background:rgba(255,255,255,.08);opacity:0;transition:opacity .4s}
body.tour-on .st-prog{opacity:1}
.st-prog i{display:block;height:100%;width:100%;transform-origin:0 50%;transform:scaleX(0);will-change:transform;
  background:linear-gradient(90deg,#c89d4c,#f5dea6)}

/* Finale end-card */
.st-end{position:fixed;left:50%;top:50%;z-index:17;transform:translate3d(-50%,-46%,0);opacity:0;visibility:hidden;
  transition:opacity .5s ease,transform .6s cubic-bezier(.22,1,.36,1),visibility 0s linear .5s;
  text-align:center;padding:28px 34px;border-radius:24px;max-width:min(440px,calc(100vw - 32px));
  color:#f7f1e6;background:rgba(14,12,10,.76);-webkit-backdrop-filter:blur(26px) saturate(1.5);backdrop-filter:blur(26px) saturate(1.5);
  box-shadow:0 24px 64px rgba(0,0,0,.55),inset 0 0 0 .5px rgba(216,181,108,.45);
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
.st-end.on{opacity:1;visibility:visible;transform:translate3d(-50%,-50%,0);transition:opacity .5s ease,transform .6s cubic-bezier(.22,1,.36,1)}
.st-end-k{font:600 10.5px/1 inherit;letter-spacing:.26em;text-transform:uppercase;color:#e5c378}
.st-end-t{margin-top:10px;font:400 30px/1.1 Georgia,"Times New Roman",serif;color:#fbf6ec}
.st-end-s{margin-top:8px;font:400 13px/1.45 inherit;color:rgba(247,241,230,.76)}
.st-end-act{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:20px}
.st-end-act button{appearance:none;border:1px solid rgba(216,181,108,.38);padding:10px 16px;border-radius:999px;cursor:pointer;
  font:500 12.5px/1 inherit;letter-spacing:.03em;color:#f7f1e6;background:rgba(255,255,255,.08);transition:background .2s,transform .15s,border-color .2s}
.st-end-act button:hover{background:rgba(216,181,108,.22);border-color:rgba(216,181,108,.75)}
.st-end-act button.pri{background:#d8b56c;color:#18130a;border-color:#d8b56c;font-weight:600}
.st-end-act button.pri:hover{background:#e7c882}

/* Hide main UI panel cleanly while cinema tour runs */
body.tour-on #ui{opacity:0;pointer-events:none;transition:opacity .4s ease}
body.tour-on .mb-nav-mode,body.tour-on .mapboxgl-ctrl-bottom-right{opacity:0;pointer-events:none;transition:opacity .4s ease}
body.walking .st-letter,body.walking .st-vig,body.walking .st-clouds,body.walking .st-card,body.walking .st-dock,body.walking .st-prog,body.walking .st-end{display:none}

@media (max-width:768px){
  .st-letter{height:20px}
  .st-prog{bottom:20px}
  .st-card{left:16px;right:16px;bottom:84px;max-width:none}
  .st-title{font-size:22px}
  .st-sub{font-size:12.5px;margin-top:6px}
  .st-chips,.st-specs{gap:5px;margin-top:9px}
  .st-chip{font-size:10.5px;padding:4px 8px}
  .st-spec{padding:5px 8px}
  .st-dock{bottom:28px;gap:7px;padding:6px 8px;max-width:calc(100vw - 20px)}
  .st-pills button{width:10px}
  .st-pills button.on{width:22px}
  .st-count{display:none}
  .st-exit{padding:0 10px;font-size:11px}
}
`;

// Smooth cubic ease-in-out
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  const d = ((b - a + 540) % 360) - 180;
  return a + d * t;
}

const ICON_PAUSE = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M8 5.5v13M16 5.5v13" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M8 5.5l10 6.5-10 6.5z" fill="currentColor"/></svg>';
const ICON_PREV = '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * host: { map, canvas, applyMode(name), getMode(), onStart(), onEnd(), onWalk?() }
 */
export function createTour(host) {
  if (!document.getElementById('st-style')) {
    const s = document.createElement('style');
    s.id = 'st-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  const highlights = createTourHighlights(host.map);

  const letterTop = document.createElement('div');
  letterTop.className = 'st-letter top';
  const letterBot = document.createElement('div');
  letterBot.className = 'st-letter bot';
  const vig = document.createElement('div');
  vig.className = 'st-vig';
  const clouds = document.createElement('div');
  clouds.className = 'st-clouds';

  const progWrap = document.createElement('div');
  progWrap.className = 'st-prog';
  progWrap.innerHTML = '<i></i>';
  const progEl = progWrap.firstChild;

  const card = document.createElement('div');
  card.className = 'st-card';
  card.setAttribute('aria-live', 'polite');
  card.innerHTML = '<div class="st-eye"></div><div class="st-title"></div><div class="st-sub"></div><div class="st-extra"></div>';
  const elEye = card.querySelector('.st-eye');
  const elTitle = card.querySelector('.st-title');
  const elSub = card.querySelector('.st-sub');
  const elExtra = card.querySelector('.st-extra');

  const dock = document.createElement('div');
  dock.className = 'st-dock';
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', 'Cinematic guided tour controls');
  dock.innerHTML =
    `<button type="button" class="st-ico st-prev" aria-label="Previous chapter">${ICON_PREV}</button>` +
    `<button type="button" class="st-ico st-pp" aria-label="Pause tour">${ICON_PAUSE}</button>` +
    `<button type="button" class="st-ico st-next" aria-label="Next chapter">${ICON_NEXT}</button>` +
    `<div class="st-pills">${CHAPTERS.map((c, i) => `<button type="button" data-i="${i}" title="${c.title}" aria-label="Chapter ${i + 1}: ${c.title}"></button>`).join('')}</div>` +
    `<span class="st-count">01 / 0${CHAPTERS.length}</span>` +
    `<button type="button" class="st-exit" aria-label="Exit tour">Exit</button>`;

  const endCard = document.createElement('div');
  endCard.className = 'st-end';
  endCard.setAttribute('role', 'dialog');
  endCard.setAttribute('aria-label', 'Tour complete');
  endCard.innerHTML =
    '<div class="st-end-k">THE SEVEN · PLOT LA-4</div>' +
    '<div class="st-end-t">Experience The Seven</div>' +
    '<div class="st-end-s">Click any tower floor to inspect 3D apartment plans, or step inside at eye level.</div>' +
    '<div class="st-end-act">' +
      '<button type="button" class="pri" data-act="explore">Explore 3D</button>' +
      '<button type="button" data-act="walk">Walk Inside</button>' +
      '<button type="button" data-act="replay">Replay Tour</button>' +
    '</div>';

  document.body.append(vig, clouds, letterTop, letterBot, progWrap, card, dock, endCard);

  const pills = [...dock.querySelectorAll('.st-pills button')];
  const btnPrev = dock.querySelector('.st-prev');
  const btnPP = dock.querySelector('.st-pp');
  const btnNext = dock.querySelector('.st-next');
  const btnExit = dock.querySelector('.st-exit');
  const elCount = dock.querySelector('.st-count');

  let state = 'off'; // 'off' | 'play' | 'paused' | 'ended'
  let ch = 0;
  let t = 0;
  let trans = null;
  let savedMode = null;
  let shown = -1;
  let midApplied = false;
  let rafId = 0;
  let lastT = 0;
  let cardTimer = 0;

  // Pre-allocated camera pose object to keep per-frame GC at zero
  const _pose = { center: [0, 0], zoom: 16, pitch: 60, bearing: 160 };

  function paintBtn() {
    const playing = state === 'play';
    btnPP.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    btnPP.setAttribute('aria-label', playing ? 'Pause tour' : 'Resume tour');
  }

  function setClouds(amount) {
    if (amount <= 0.002) {
      if (clouds.style.opacity !== '0') {
        clouds.style.opacity = '0';
      }
      return;
    }
    const clamped = Math.min(1, Math.max(0, amount));
    clouds.style.opacity = clamped.toFixed(3);
    const s = 1 + (1 - clamped) * 0.24;
    clouds.style.transform = `scale(${s.toFixed(3)})`;
  }

  function renderExtra(c) {
    if (c.specs) {
      return `<div class="st-specs">${c.specs.map((s) => `<div class="st-spec"><b>${s.beds}</b><span>${s.towers}</span></div>`).join('')}</div>`;
    }
    if (c.chips && c.chips.length) {
      return `<div class="st-chips">${c.chips.map((txt) => `<span class="st-chip">${txt}</span>`).join('')}</div>`;
    }
    return '';
  }

  function showChapter(i) {
    if (shown === i) return;
    shown = i;
    midApplied = false;
    const c = CHAPTERS[i];

    clearTimeout(cardTimer);
    card.classList.add('swap');
    cardTimer = window.setTimeout(() => {
      if (state === 'off' || state === 'ended') return;
      elEye.textContent = `0${i + 1} / 0${CHAPTERS.length} · ${c.eyebrow}`;
      elTitle.textContent = c.title;
      elSub.textContent = c.sub;
      elExtra.innerHTML = renderExtra(c);
      card.classList.remove('swap');
      card.classList.add('on');
    }, 180);

    elCount.textContent = `0${i + 1} / 0${CHAPTERS.length}`;
    pills.forEach((p, k) => {
      p.classList.toggle('on', k === i);
      p.classList.toggle('done', k < i);
    });

    if (c.mode && host.getMode() !== c.mode) host.applyMode(c.mode);
    highlights.setGroups(c.highlights || []);
    if (!c.clouds) setClouds(0);
  }

  function readPose() {
    const c = host.map.getCenter();
    return {
      center: [c.lng, c.lat],
      zoom: host.map.getZoom(),
      pitch: host.map.getPitch(),
      bearing: host.map.getBearing(),
    };
  }

  function applyPose(a, b, e) {
    _pose.center[0] = lerp(a.center[0], b.center[0], e);
    _pose.center[1] = lerp(a.center[1], b.center[1], e);
    _pose.zoom = lerp(a.zoom, b.zoom, e);
    _pose.pitch = lerp(a.pitch, b.pitch, e);
    _pose.bearing = lerpAngle(a.bearing, b.bearing, e);
    host.map.jumpTo(_pose);
  }

  function schedule() {
    if (rafId || state !== 'play') return;
    lastT = performance.now();
    const tick = (now) => {
      rafId = 0;
      if (state !== 'play') return;
      const dt = Math.min(0.12, (now - lastT) / 1000);
      lastT = now;
      step(dt);
      if (state === 'play') rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function finishTour() {
    state = 'ended';
    stopLoop();
    setClouds(0);
    card.classList.remove('on');
    endCard.classList.add('on');
    progEl.style.transform = 'scaleX(1)';
    paintBtn();
  }

  function step(dt) {
    const c = CHAPTERS[ch];
    if (trans) {
      trans.t = Math.min(1, trans.t + dt / trans.dur);
      const e = ease(trans.t);
      applyPose(trans.from, c.from, e);
      if (c.clouds) setClouds(Math.min(1, 0.4 + trans.t * 0.6));
      if (trans.t >= 1) trans = null;
      return;
    }

    t += dt / c.dur;
    if (c.midMode && !midApplied && t >= (c.midAt || 0.5)) {
      midApplied = true;
      if (host.getMode() !== c.midMode) host.applyMode(c.midMode);
    }

    if (t >= 1) {
      if (ch + 1 < CHAPTERS.length) {
        goChapter(ch + 1);
        return;
      }
      finishTour();
      return;
    }

    const e = ease(t);
    applyPose(c.from, c.to, e);

    // Smooth cloud-veil parting during Chapter 1 descent
    if (c.clouds) {
      const veil = Math.max(0, 1 - t / 0.52);
      setClouds(veil * veil);
    }

    const totalFrac = (ch + t) / CHAPTERS.length;
    progEl.style.transform = `scaleX(${totalFrac.toFixed(4)})`;
  }

  function start(i = 0) {
    if (state === 'off') savedMode = host.getMode();
    state = 'play';
    ch = i;
    t = 0;
    shown = -1;
    midApplied = false;
    endCard.classList.remove('on');
    highlights.ensureInstalled();

    const c = CHAPTERS[ch];
    // For Chapter 1 (Above the Clouds), snap cleanly behind the cloud veil so the dive starts dramatically from high altitude
    if (ch === 0) {
      setClouds(1);
      host.map.jumpTo({
        center: c.from.center,
        zoom: c.from.zoom,
        pitch: c.from.pitch,
        bearing: c.from.bearing,
      });
      trans = null;
    } else {
      setClouds(0);
      trans = { t: 0, dur: c.transDur || 1.5, from: readPose() };
    }

    document.body.classList.add('tour-on');
    dock.classList.add('on');
    showChapter(ch);
    paintBtn();
    host.onStart && host.onStart();
    schedule();
  }

  function goChapter(i) {
    ch = (i + CHAPTERS.length) % CHAPTERS.length;
    t = 0;
    midApplied = false;
    endCard.classList.remove('on');
    const c = CHAPTERS[ch];
    if (ch === 0) {
      setClouds(1);
      host.map.jumpTo({
        center: c.from.center,
        zoom: c.from.zoom,
        pitch: c.from.pitch,
        bearing: c.from.bearing,
      });
      trans = null;
    } else {
      setClouds(0);
      trans = { t: 0, dur: c.transDur || 1.5, from: readPose() };
    }
    state = 'play';
    showChapter(ch);
    paintBtn();
    schedule();
  }

  function pause() {
    if (state !== 'play') return;
    state = 'paused';
    stopLoop();
    paintBtn();
  }

  function resume() {
    if (state === 'off' || state === 'ended') {
      start(0);
      return;
    }
    if (state === 'play') return;
    state = 'play';
    trans = { t: 0, dur: 1.0, from: readPose() };
    paintBtn();
    schedule();
  }

  function exit(restoreLight = true) {
    if (state === 'off') return;
    state = 'off';
    trans = null;
    shown = -1;
    midApplied = false;
    clearTimeout(cardTimer);
    stopLoop();
    setClouds(0);
    highlights.clearAll();
    document.body.classList.remove('tour-on');
    dock.classList.remove('on');
    card.classList.remove('on', 'swap');
    endCard.classList.remove('on');
    progEl.style.transform = 'scaleX(0)';
    if (restoreLight && savedMode && host.getMode() !== savedMode) host.applyMode(savedMode);
    savedMode = null;
    host.onEnd && host.onEnd();
  }

  btnPP.onclick = () => { if (state === 'play') pause(); else resume(); };
  btnPrev.onclick = () => goChapter(ch - 1);
  btnNext.onclick = () => goChapter(ch + 1);
  btnExit.onclick = () => exit(true);
  pills.forEach((p) => { p.onclick = () => goChapter(+p.dataset.i); });

  endCard.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'replay') {
      start(0);
    } else if (act === 'walk') {
      exit(true);
      if (host.onWalk) host.onWalk();
    } else {
      exit(true);
    }
  });

  // Escape key exits tour cleanly
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state !== 'off') exit(true);
  });

  // Direct user interaction on the map canvas pauses playback so visitor can orbit freely
  const takeOver = () => { if (state === 'play') pause(); };
  host.canvas.addEventListener('pointerdown', takeOver);
  host.canvas.addEventListener('wheel', takeOver, { passive: true });
  host.canvas.addEventListener('touchstart', takeOver, { passive: true });

  return {
    start,
    pause,
    resume,
    exit,
    goChapter,
    update: () => false,
    get active() { return state !== 'off'; },
    get playing() { return state === 'play'; },
    toggle() {
      if (state === 'off' || state === 'ended') start(0);
      else if (state === 'play') pause();
      else resume();
    },
    chapters: CHAPTERS.map((c) => c.title),
  };
}
