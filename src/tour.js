// Sales PR-1: 1-click "Guided Tour". The camera eases through 5 selling chapters (~11 s each) along a Catmull-Rom
// path per chapter with cubic ease-in-out in time. Any pointer / wheel / touch on the canvas pauses it and hands control
// back to the visitor. Scratch vectors only: no per-frame allocation.
import * as THREE from 'three';

const CHAPTER_S = 11;

// Each chapter: camera path points and target path points (web metres), optional fov and mode.
const CHAPTERS = [
  { title: 'The Landmark', sub: 'Seven iconic towers rising over the Shahrah-e-Pakistan \u00d7 Rashid Minhas interchange.', mode: 'day', fov: 34,
    pos: [[-170, 260, 330], [-40, 240, 380], [150, 220, 330], [300, 210, 150]], tgt: [[16, 42, -6], [16, 46, -6], [16, 50, -6], [16, 52, -6]] },
  { title: 'The Connect @ 20F', sub: 'A sky-bridge amenity deck with pool, gym, lounges and rooftop gardens.', mode: 'day', fov: 40,
    pos: [[190, 130, 190], [90, 108, 170], [-40, 100, 160], [-130, 110, 110]], tgt: [[0, 74, 10], [-4, 74, 14], [-8, 74, 16], [-6, 74, 10]] },
  { title: 'Podium & Courtyard', sub: 'A car-free landscaped courtyard, grand drop-off and retail frontage.', mode: 'day', fov: 48,
    pos: [[-120, 40, 200], [-40, 34, 150], [60, 36, 170], [150, 52, 140]], tgt: [[-20, 12, 70], [-4, 22, 6], [10, 20, 0], [40, 14, 30]] },
  { title: 'Prime Connectivity', sub: 'Direct access to Shahrah-e-Pakistan and Rashid Minhas Road, minutes from the city.', mode: 'day', fov: 38,
    pos: [[-420, 330, 520], [-520, 420, 260], [-420, 500, -160]], tgt: [[30, 10, 20], [40, 0, 0], [40, 0, -20]] },
  { title: 'Sunset Over Karachi', sub: 'Golden-hour views across the skyline from the upper floors.', mode: 'dusk', fov: 42,
    pos: [[-150, 118, 250], [-205, 124, 160], [-215, 128, 50]], tgt: [[60, 100, -60], [90, 96, -120], [80, 92, -200]] },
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

/**
 * host: { camera, controls, canvas, requestRender, applyMode(name), getMode(), flyTo, onStart(), onEnd() }
 */
export function createTour(host) {
  if (!document.getElementById('st-style')) { const s = document.createElement('style'); s.id = 'st-style'; s.textContent = CSS; document.head.appendChild(s); }
  const curves = CHAPTERS.map((c) => ({
    pos: new THREE.CatmullRomCurve3(c.pos.map((p) => new THREE.Vector3(...p)), false, 'centripetal'),
    tgt: new THREE.CatmullRomCurve3(c.tgt.map((p) => new THREE.Vector3(...p)), false, 'centripetal'),
  }));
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

  // state: 'off' | 'play' | 'paused'
  let state = 'off', ch = 0, t = 0, trans = null, savedMode = null, shown = -1;
  const P = new THREE.Vector3(), T = new THREE.Vector3();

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

  function start(i = 0) {
    if (state === 'off') savedMode = host.getMode();
    state = 'play'; ch = i; t = 0; shown = -1;
    // ease from the current camera into the chapter start
    const c = curves[ch];
    c.pos.getPoint(0, P); c.tgt.getPoint(0, T);
    trans = { t: 0, dur: 2.2, fromP: host.camera.position.clone(), fromT: host.controls.target.clone(), fromF: host.camera.fov, toF: CHAPTERS[ch].fov };
    host.controls.autoRotate = false;
    document.body.classList.add('tour-on');
    bar.classList.add('on');
    showChapter(ch);
    paintBtn();
    host.onStart && host.onStart();
    host.requestRender();
  }
  function goChapter(i) {
    ch = (i + CHAPTERS.length) % CHAPTERS.length; t = 0;
    const c = curves[ch];
    c.pos.getPoint(0, P); c.tgt.getPoint(0, T);
    trans = { t: 0, dur: 2.0, fromP: host.camera.position.clone(), fromT: host.controls.target.clone(), fromF: host.camera.fov, toF: CHAPTERS[ch].fov };
    if (state !== 'play') state = 'play';
    showChapter(ch); paintBtn();
    host.requestRender();
  }
  function pause() {
    if (state !== 'play') return;
    state = 'paused';
    paintBtn();
  }
  function resume() {
    if (state !== 'paused') return;
    state = 'play';
    paintBtn();
    host.requestRender();
  }
  function exit(restoreMode = false) {
    if (state === 'off') return;
    state = 'off'; trans = null;
    bar.classList.remove('on');
    document.body.classList.remove('tour-on');
    if (restoreMode && savedMode && host.getMode() !== savedMode) host.applyMode(savedMode);
    host.onEnd && host.onEnd();
    host.requestRender();
  }

  pp.onclick = () => { if (state === 'play') pause(); else resume(); };
  bar.querySelector('.st-x').onclick = () => exit(true);
  dots.forEach((d) => { d.onclick = () => goChapter(+d.dataset.i); });

  // visitor takes over: pause (the bar stays so they can resume or exit)
  const takeOver = () => { if (state === 'play') pause(); };
  host.canvas.addEventListener('pointerdown', takeOver);
  host.canvas.addEventListener('wheel', takeOver, { passive: true });
  host.canvas.addEventListener('touchstart', takeOver, { passive: true });

  /** Per-frame. Returns true while the tour is driving the camera. */
  function update(dt) {
    if (state !== 'play') return false;
    const c = curves[ch], cam = host.camera;
    if (trans) {
      trans.t = Math.min(1, trans.t + dt / trans.dur);
      const e = ease(trans.t);
      c.pos.getPoint(0, P); c.tgt.getPoint(0, T);
      cam.position.lerpVectors(trans.fromP, P, e);
      host.controls.target.lerpVectors(trans.fromT, T, e);
      const f = THREE.MathUtils.lerp(trans.fromF, trans.toF, e);
      if (Math.abs(f - cam.fov) > 1e-3) { cam.fov = f; cam.updateProjectionMatrix(); }
      if (trans.t >= 1) trans = null;
      return true;
    }
    t += dt / CHAPTER_S;
    if (t >= 1) {
      if (ch + 1 < CHAPTERS.length) { goChapter(ch + 1); return true; }
      // finished: leave the camera where it is, restore the starting light
      exit(true);
      return false;
    }
    const e = ease(t);
    c.pos.getPoint(e, cam.position);
    c.tgt.getPoint(e, host.controls.target);
    prog.style.width = (((ch + t) / CHAPTERS.length) * 100).toFixed(1) + '%';
    return true;
  }

  return {
    start, pause, resume, exit, update, goChapter,
    get active() { return state !== 'off'; },
    get playing() { return state === 'play'; },
    toggle() { if (state === 'off') start(0); else if (state === 'play') pause(); else resume(); },
    chapters: CHAPTERS.map((c) => c.title),
  };
}
