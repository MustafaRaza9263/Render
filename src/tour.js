// Guided Tour: 1-click cinematic journey through 5 curated Mapbox 3D chapters (~11 s each).
// Any pointer / wheel / touch on the map pauses it and hands control back to the visitor.
import { webToLngLat } from './mapboxHost.js';

const CHAPTER_S = 11;
const SITE = webToLngLat(16, -6);
const PODIUM = webToLngLat(8, 12);
const CONNECT = webToLngLat(-6, 14);

const CHAPTERS = [
  {
    title: 'Karachi Context',
    sub: 'Prime position at the Shahrah-e-Pakistan \u00d7 Rashid Minhas interchange, minutes from the city.',
    mode: 'day',
    from: { center: SITE, zoom: 14.3, pitch: 50, bearing: 138 },
    to:   { center: SITE, zoom: 15.4, pitch: 58, bearing: 168 },
  },
  {
    title: 'Arrival at Plot LA-4',
    sub: 'Seven iconic towers rising together on a landscaped podium overlooking Karachi.',
    mode: 'day',
    from: { center: SITE, zoom: 15.9, pitch: 62, bearing: 170 },
    to:   { center: SITE, zoom: 16.55, pitch: 60, bearing: 122 },
  },
  {
    title: 'The Seven & Podium',
    sub: 'Elite, Oasis, Imperial, Alpha, Harmony, Cove and Nexus encircling a car-free courtyard.',
    mode: 'day',
    from: { center: PODIUM, zoom: 16.6, pitch: 62, bearing: 118 },
    to:   { center: PODIUM, zoom: 16.75, pitch: 58, bearing: 32 },
  },
  {
    title: 'The Connect @ 20F',
    sub: 'A sky-bridge amenity deck with pool, gym, lounges and rooftop gardens.',
    mode: 'day',
    from: { center: CONNECT, zoom: 17.65, pitch: 68, bearing: 112 },
    to:   { center: CONNECT, zoom: 17.95, pitch: 70, bearing: 162 },
  },
  {
    title: 'Sunset Over Karachi',
    sub: 'Golden-hour views across the skyline as the towers illuminate at dusk.',
    mode: 'dusk',
    from: { center: SITE, zoom: 16.45, pitch: 64, bearing: 162 },
    to:   { center: SITE, zoom: 15.75, pitch: 56, bearing: 222 },
  },
];

const CSS = `
.st-bar{position:fixed;left:50%;bottom:24px;z-index:15;transform:translate3d(-50%,24px,0);opacity:0;visibility:hidden;
  transition:transform .6s cubic-bezier(.2,1.1,.3,1),opacity .35s,visibility 0s linear .6s;
  display:flex;align-items:center;gap:18px;max-width:min(680px,calc(100vw - 28px));padding:12px 14px 12px 22px;border-radius:22px;
  color:#f6efe2;background:rgba(18,16,14,.64);-webkit-backdrop-filter:blur(22px) saturate(1.6);backdrop-filter:blur(22px) saturate(1.6);
  box-shadow:0 18px 50px rgba(0,0,0,.4),inset 0 0 0 .5px rgba(229,185,99,.45);
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
.st-bar.on{transform:translate3d(-50%,0,0);opacity:1;visibility:visible;transition:transform .6s cubic-bezier(.2,1.1,.3,1),opacity .35s}
.st-copy{min-width:0}
.st-k{font:600 10.5px/1 inherit;letter-spacing:.2em;text-transform:uppercase;color:#e5b963}
.st-t{margin-top:5px;font:500 22px/1.1 Georgia,"Times New Roman",serif;letter-spacing:.02em;white-space:nowrap}
.st-s{margin-top:4px;font:400 13px/1.35 inherit;color:rgba(246,239,226,.76)}
.st-dots{display:flex;gap:7px;flex:none}
.st-dots button{appearance:none;border:0;padding:0;width:8px;height:8px;border-radius:999px;background:rgba(246,239,226,.32);cursor:pointer;transition:width .35s,background .35s}
.st-dots button.on{width:22px;background:#e5b963}
.st-ctl{display:flex;gap:6px;flex:none}
.st-ctl button{appearance:none;border:0;width:36px;height:36px;border-radius:50%;cursor:pointer;color:#f6efe2;background:rgba(255,255,255,.1);display:grid;place-items:center}
.st-ctl button:hover{background:rgba(229,185,99,.25)}
.st-prog{position:absolute;left:22px;right:14px;bottom:0;height:2px;border-radius:2px;background:rgba(255,255,255,.08);overflow:hidden}
.st-prog i{display:block;height:100%;width:0;background:linear-gradient(90deg,#d4a853,#f1d28c)}
body.walking .st-bar{display:none}
@media (max-width:768px){.st-bar{bottom:calc(80px + env(safe-area-inset-bottom));gap:12px;padding:10px 10px 10px 16px}.st-t{font-size:18px}.st-s{font-size:12px}}
`;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = ((b - a + 540) % 360) - 180;
  return a + d * t;
}

/**
 * host: { map, canvas, applyMode(name), getMode(), onStart(), onEnd() }
 */
export function createTour(host) {
  if (!document.getElementById('st-style')) {
    const s = document.createElement('style');
    s.id = 'st-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  const bar = document.createElement('div');
  bar.className = 'st-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Guided tour');
  bar.innerHTML = `<div class="st-copy"><div class="st-k"></div><div class="st-t"></div><div class="st-s"></div></div>
    <div class="st-dots">${CHAPTERS.map((c, i) => `<button type="button" data-i="${i}" aria-label="${c.title}"></button>`).join('')}</div>
    <div class="st-ctl">
      <button type="button" class="st-pp" aria-label="Pause tour"></button>
      <button type="button" class="st-x" aria-label="Exit tour"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
    </div><div class="st-prog"><i></i></div>`;
  document.body.appendChild(bar);
  const elK = bar.querySelector('.st-k'), elT = bar.querySelector('.st-t'), elS = bar.querySelector('.st-s');
  const dots = [...bar.querySelectorAll('.st-dots button')], pp = bar.querySelector('.st-pp'), prog = bar.querySelector('.st-prog i');
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M8 5.5v13M16 5.5v13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const ICON_PLAY = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M8 5.5l10 6.5-10 6.5z" fill="currentColor"/></svg>';

  let state = 'off', ch = 0, t = 0, trans = null, savedMode = null, shown = -1;
  let rafId = 0, lastT = 0;

  function paintBtn() {
    const playing = state === 'play';
    pp.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    pp.setAttribute('aria-label', playing ? 'Pause tour' : 'Resume tour');
  }
  function showChapter(i) {
    if (shown === i) return;
    shown = i;
    const c = CHAPTERS[i];
    elK.textContent = `Chapter ${i + 1} of ${CHAPTERS.length}`;
    elT.textContent = c.title;
    elS.textContent = c.sub;
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
    if (c.mode && host.getMode() !== c.mode) host.applyMode(c.mode);
  }
  function readPose() {
    const c = host.map.getCenter();
    return { center: [c.lng, c.lat], zoom: host.map.getZoom(), pitch: host.map.getPitch(), bearing: host.map.getBearing() };
  }
  function applyPose(a, b, e) {
    host.map.jumpTo({
      center: [lerp(a.center[0], b.center[0], e), lerp(a.center[1], b.center[1], e)],
      zoom: lerp(a.zoom, b.zoom, e),
      pitch: lerp(a.pitch, b.pitch, e),
      bearing: lerpAngle(a.bearing, b.bearing, e),
    });
  }
  function schedule() {
    if (rafId || state !== 'play') return;
    lastT = performance.now();
    const tick = (now) => {
      rafId = 0;
      if (state !== 'play') return;
      const dt = Math.min(0.25, (now - lastT) / 1000);
      lastT = now;
      step(dt);
      if (state === 'play') rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }
  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }
  function step(dt) {
    const c = CHAPTERS[ch];
    if (trans) {
      trans.t = Math.min(1, trans.t + dt / trans.dur);
      applyPose(trans.from, c.from, ease(trans.t));
      if (trans.t >= 1) trans = null;
      return;
    }
    t += dt / CHAPTER_S;
    if (t >= 1) {
      if (ch + 1 < CHAPTERS.length) { goChapter(ch + 1); return; }
      exit(true);
      return;
    }
    applyPose(c.from, c.to, ease(t));
    prog.style.width = (((ch + t) / CHAPTERS.length) * 100).toFixed(1) + '%';
  }

  function start(i = 0) {
    if (state === 'off') savedMode = host.getMode();
    state = 'play'; ch = i; t = 0; shown = -1;
    trans = { t: 0, dur: 2.0, from: readPose() };
    document.body.classList.add('tour-on');
    bar.classList.add('on');
    showChapter(ch);
    paintBtn();
    host.onStart && host.onStart();
    schedule();
  }
  function goChapter(i) {
    ch = (i + CHAPTERS.length) % CHAPTERS.length; t = 0;
    trans = { t: 0, dur: 1.8, from: readPose() };
    if (state !== 'play') state = 'play';
    showChapter(ch); paintBtn();
    schedule();
  }
  function pause() {
    if (state !== 'play') return;
    state = 'paused';
    stopLoop();
    paintBtn();
  }
  function resume() {
    if (state === 'off') { start(0); return; }
    if (state === 'play') return;
    state = 'play';
    trans = { t: 0, dur: 1.2, from: readPose() };
    paintBtn();
    schedule();
  }
  function exit(restoreLight = true) {
    if (state === 'off') return;
    state = 'off'; trans = null; shown = -1;
    stopLoop();
    document.body.classList.remove('tour-on');
    bar.classList.remove('on');
    prog.style.width = '0';
    if (restoreLight && savedMode && host.getMode() !== savedMode) host.applyMode(savedMode);
    savedMode = null;
    host.onEnd && host.onEnd();
  }

  pp.onclick = () => { if (state === 'play') pause(); else resume(); };
  bar.querySelector('.st-x').onclick = () => exit(true);
  dots.forEach((d) => { d.onclick = () => goChapter(+d.dataset.i); });

  const takeOver = () => { if (state === 'play') pause(); };
  host.canvas.addEventListener('pointerdown', takeOver);
  host.canvas.addEventListener('wheel', takeOver, { passive: true });
  host.canvas.addEventListener('touchstart', takeOver, { passive: true });

  return {
    start, pause, resume, exit, goChapter,
    update: () => false,
    get active() { return state !== 'off'; },
    get playing() { return state === 'play'; },
    toggle() { if (state === 'off') start(0); else if (state === 'play') pause(); else resume(); },
    chapters: CHAPTERS.map((c) => c.title),
  };
}
