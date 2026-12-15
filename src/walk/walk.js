import * as THREE from 'three';
import { SPAWN } from '../data/walk_data.js';
import { attachDesktop } from './input-desktop.js';
import { attachTouch } from './input-touch.js';
import { createGround } from './ground.js';
import { Minimap } from './minimap.js';
import { InteriorManager } from '../interior/manager.js';
import { localToWeb } from '../interior/tower.js';
import { findStand, RADIUS_IN } from '../interior/collide.js';
import { loadPodium, buildPodiumLights } from './podium.js';
import { Footsteps } from './audio.js';
import { PodiumDoors } from './podium-doors.js';
import { DOOR_NAME } from '../interior/doors.js';
import { levelTag } from '../interior/lifts.js';
import { HEAD, RADIUS, RADIUS_CROUCH } from './ground.js';
import { buildOutdoorLights } from './lights.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { setInteriorEnv, setEnvScale, setNight } from '../interior/surface.js';
import { U, setParkMask } from '../materials.js';
import './walk.css';

// First-person walk mode. Loaded on the first press of the Walk button.
// main.js calls update(dt) every frame while `owns` is true and skips OrbitControls.

export const EYE = 1.7;
const EYE_CROUCH = 1.05;
const FLIGHT_S = 2.6;
const CRUISE_Y = 260;
const WALK_FOV = 70;
const WALK_NEAR = 0.2;   // during the fly-in/out; while walking nearFor() sets it from the body radius
const NEAR_MIN = 0.03;
const NEAR_MARGIN = 0.12; // the near rectangle stays this far inside the collision radius (0.1 m raster cell + 2 cm)
const WALK_FAR = 3200;
const PITCH_MAX = THREE.MathUtils.degToRad(85);
const ESC_GRACE_MS = 300;
export const WALK_SPEED = 1.6;
export const SPRINT_SPEED = 4;
const ACCEL = 10;      // 1/s, speeding up towards the input velocity
const DECEL = 12;      // 1/s, slowing down with no input
const CROUCH_K = 0.5;  // speed while crouched
const JUMP_V = 4.2;    // m/s take-off speed (~0.68 m hop)
const GRAVITY = 13;    // m/s^2
const FALL_GAP = 0.5;  // ground this far below the feet starts a fall instead of a smoothed step down
const DIP_K = 140;     // landing dip spring (1/s^2), critically damped
const FOV_KICK = 7;    // extra degrees of field of view at full sprint
// PR-D: neutral ambient fill (the indoor environment probe gives the interiors their bounce light): inside the towers and
// under the podium decks (parking: concrete under the sky probe needs more fill)
const AMBIENT_IN = 0.3;
const AMBIENT_POD = 0.32;   // PR-D: was 0.6; the near-walker ceiling battens (manager.js placeLamps kind 0) carry the decks
const AMB_NIGHT = new THREE.Color('#ffe2c2');
const AMB_DAY = new THREE.Color('#eef0f2'), AMB_PARK_NIGHT = new THREE.Color('#e4ebf0'); // PR-D: parking LED battens read cool
const HINT_MS = 5000;
const EYE_RISE = 12;   // 1/s, eye follows steps up
const EYE_FALL = 8;    // 1/s, eye follows steps down
const EYE_STAIR = 14;  // 1/s, eye follows the stair ramp (interior.rampH: the pitch line, continuous over the risers)
const BOB_AMP = 0.02;  // m at walking pace
const STAIR_SPEED_K = 0.45; // horizontal speed on a flight of stairs (0.72 m/s walking: ~2.6 treads a second)
const STAIR_BOB_K = 0.85;   // head bob on a flight of stairs, one bob per tread (the ramp itself is smooth)
const BOB_STRIDE = 0.75; // m per step
const LIFT_KEY_S = 0.9;    // PR-5: a single floor digit waits this long for a second one
const RUMBLE = 0.0035;     // PR-5: eye shake in a travelling lift at full speed (m)
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const coarsePointer = () => window.matchMedia('(pointer: coarse)').matches;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SETTINGS_KEY = 'seven.walk.v1';
const LIGHT_EASE = 1.0; // s, phase 2: one ease for every indoor / outdoor lighting change

/**
 * Near plane that keeps the whole near rectangle inside the walker's body, so the view never pokes through a wall it
 * is pressed against: the rectangle's corner is n * sqrt(1 + tan^2(fov / 2) * (1 + aspect^2)) from the eye, and must
 * stay NEAR_MARGIN inside the collision radius. 16:9 at the sprint FOV gives 0.068 m indoors and 0.12 m outdoors.
 */
export function nearFor(radius, fovDeg, aspect) {
  const t = Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2);
  const k = Math.sqrt(1 + t * t * (1 + aspect * aspect));
  return THREE.MathUtils.clamp((radius - NEAR_MARGIN) / k, NEAR_MIN, WALK_NEAR);
}

/** Test entry: ?walkat=T3:14 (or T3:G, T3:20, T3:R) starts Walk mode on that level of that tower. */
function parseWalkAt() {
  const m = /^T([1-7]):(G|R|\d{1,2})$/i.exec(new URLSearchParams(location.search).get('walkat') || '');
  if (!m) return null;
  return { id: `T${m[1]}`, n: /^\d+$/.test(m[2]) ? Number(m[2]) : m[2].toUpperCase() };
}

/** Web-frame spot for a ?walkat level: the nearest standable cell to the ground lobby centre, or to the corridor spawn on upper levels.
 *  Collision is on, except on the roof (no plan yet) or with &noclip in the URL. */
function walkAtSpot(ti, n) {
  const d = ti.data;
  let k = d.levels.findIndex((l) => String(l.n) === String(n));
  if (k < 0) k = d.levels.findIndex((l) => l.plan === 'typ');
  const level = d.levels[k];
  let u, v, h = level.y;
  if (level.plan === 'gnd') {
    // 0.8 m inside the lobby from the passage mouth (the lobby centre can be a stair shaft)
    const e = d.entry && (d.entry.legs ? d.entry.legs[0] : d.entry);
    if (e) {
      const r = e.rect.map((x) => x / 100), ay = 1 - e.ax;
      const along = (e.dir > 0 ? r[e.ax] : r[2 + e.ax]) - e.dir * 0.8, across = (r[ay] + r[2 + ay]) / 2;
      [u, v] = e.ax === 0 ? [along, across] : [across, along];
    } else { u = (d.lobby[0] + d.lobby[2]) / 200; v = (d.lobby[1] + d.lobby[3]) / 200; }
  } else if (level.plan === 'bas' || level.plan === 'pod') {
    // PR-E: the lift lobby (in front of the lift bank)
    const cs = d.lifts.cars.map((c) => c.rect.map((x) => x / 100));
    u = cs.reduce((a, r) => a + (r[0] + r[2]) / 2, 0) / cs.length; v = cs.reduce((a, r) => a + (r[1] + r[3]) / 2, 0) / cs.length;
    const f = d.lifts.cars[0].face, off = 2.0;
    if (f === 0) u = Math.min(...cs.map((r) => r[0])) - off; else if (f === 1) u = Math.max(...cs.map((r) => r[2])) + off;
    else if (f === 2) v = Math.min(...cs.map((r) => r[1])) - off; else v = Math.max(...cs.map((r) => r[3])) + off;
  } else { u = d.spawn[0] / 100; v = d.spawn[1] / 100; }
  const s = level.plan ? findStand(ti, k, u, v) : null;
  if (s) { u = s.u; v = s.v; h = s.h; }
  const w = localToWeb(d.frame, u, v);
  return { x: w.x, z: w.z, h, ti, noclip: !level.plan || new URLSearchParams(location.search).has('noclip') };
}

function loadSettings() {
  const out = { sens: 1, speed: 1, bob: !reducedMotion(), steps: true };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw) {
      if (raw.sens >= 0.4 && raw.sens <= 2) out.sens = raw.sens;
      if (raw.speed >= 0.75 && raw.speed <= 1.5) out.speed = raw.speed;
      if (typeof raw.bob === 'boolean') out.bob = raw.bob;
      if (typeof raw.steps === 'boolean') out.steps = raw.steps;
    }
  } catch { /* private mode */ }
  return out;
}

export class WalkMode {
  constructor(host) {
    this.host = host;
    this.camera = host.camera;
    this.active = false;
    this.flight = null;
    this.saved = null;
    this.fogMix = 0;
    this.pos = { x: SPAWN.x, z: SPAWN.z, h: SPAWN.ground };
    this.yaw = SPAWN.yaw;
    this.pitch = SPAWN.pitch;
    this.lockReleasedAt = 0;
    this.keys = new Set();
    this.sprintKey = false;
    this.sprintToggle = false;
    this.stick = { x: 0, y: 0 };
    this.onBump = null;
    this.touch = coarsePointer();
    this.vx = 0;
    this.vz = 0;
    this.settings = loadSettings();
    this.minimap = null;
    this.detachInput = null;
    this.hintTimer = 0;
    this.ground = null;
    this.eyeY = SPAWN.ground + EYE;
    this.bobPhase = 0;
    this.bobAmp = 0;
    this.bumped = false;
    this.interior = null;
    this.noclip = false;
    this.floorLabel = null;
    this.entering = false;
    this.walkAt = parseWalkAt();
    this.crouch = false;       // crouched now
    this.crouchKey = false;    // C held (desktop)
    this.crouchToggle = false; // crouch button (touch)
    this.jumpReq = false;
    this.useReq = false;   // PR-4: E / the door button
    this.useText = '';
    this.liftUI = null;    // PR-5: open car panel { ti, car }
    this.liftKeys = '';    // PR-5: floor digits typed in a lift
    this.liftKeyT = 0;
    this.rumbleT = 0;
    this.podDoors = null;
    this.bodyY = SPAWN.ground; // feet height; follows pos.h on the ground, ballistic in the air
    this.vy = 0;
    this.air = false;
    this.eyeH = EYE;
    this.dip = 0;
    this.dipV = 0;
    this.paused = false;
    this.quietUnlock = false;
    this.indoor = 0;
    this.surf = { kind: 'street', covered: false };
    this.surfT = 0;
    this.stuckT = 0;
    this.lastGood = { x: SPAWN.x, z: SPAWN.z, h: SPAWN.ground, in: null };
    this.podium = null;
    this.podiumP = null;
    this.podLights = null;
    this.ambient = new THREE.AmbientLight('#eef0f2', 0);
    this.ambient.name = 'WalkAmbient';
    this.ambTarget = 0;
    this.indoorLook = 0;  // PR-D: smoothed indoor 0..1, read by main.js (fog, AO, grade, exposure)
    this.indoorRamp = 0;  // phase 2: linear 0..1 ramp behind indoorLook
    this.outLights = null; // PR-D: lamp posts, bollards (lights.js)
    // PR-D indoor IBL: a neutral PMREM room probe for the interior materials (surface.js), made once
    const pm = new THREE.PMREMGenerator(host.renderer);
    this.envRT = pm.fromScene(new RoomEnvironment(), 0.04);
    pm.dispose();
    setInteriorEnv(this.envRT.texture);
    this.steps = new Footsteps();
    this.steps.setOn(this.settings.steps);
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this.onKey = this.onKey.bind(this);
    this.hud = this.buildHud();
  }

  /** True while walking or flying in/out. main.js skips OrbitControls then. */
  get owns() { return this.active || !!this.flight; }
  /** True while frames are still needed even if the camera did not change this frame. */
  get busy() {
    return !!this.flight || this.keys.size > 0 || this.stick.x !== 0 || this.stick.y !== 0 || this.vx * this.vx + this.vz * this.vz > 1e-4
      || this.air || Math.abs(this.bodyY - (this.bodyTarget ?? this.pos.h)) > 0.002 || Math.abs(this.eyeH - (this.crouch ? EYE_CROUCH : EYE)) > 0.002
      || Math.abs(this.dip) > 0.001 || this.bobAmp > 0.001 || Math.abs(this.camera.fov - this.fovTarget()) > 0.05
      || Math.abs(this.ambient.intensity - this.ambTarget) > 0.01 || Math.abs(this.indoorLook - this.indoor) > 0.01
      || !!(this.interior && (this.interior.doorsBusy || this.interior.ride)) || !!(this.podDoors && this.podDoors.busy);
  }

  buildHud() {
    const root = document.createElement('div');
    root.className = this.touch ? 'walk-hud touch' : 'walk-hud';
    root.hidden = true;
    root.innerHTML = `
      <div class="wk-map" aria-hidden="true"><canvas></canvas><span class="wk-north">N</span></div>
      <div class="wk-floor" role="status" hidden></div>
      <div class="wk-top">
        <button type="button" class="wk-btn wk-gear" aria-label="Walk settings" aria-haspopup="true" aria-expanded="false">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="16" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="10" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
        </button>
        <button type="button" class="wk-btn wk-exit" aria-label="Exit walk mode">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          <span>Exit</span>
        </button>
      </div>
      <div class="wk-pop" role="dialog" aria-label="Walk settings" aria-hidden="true">
        <label class="wk-row"><span>Look sensitivity <output data-out="sens"></output></span>
          <input type="range" data-set="sens" min="0.4" max="2" step="0.1"></label>
        <label class="wk-row"><span>Walking speed <output data-out="speed"></output></span>
          <input type="range" data-set="speed" min="0.75" max="1.5" step="0.05"></label>
        <button type="button" class="wk-switch" data-set="bob" role="switch" aria-checked="true">Head bob</button>
        <button type="button" class="wk-switch" data-set="steps" role="switch" aria-checked="true">Footsteps</button>
        <div class="wk-row wk-qrow"><span>Graphics <output data-out="q"></output></span>
          <div class="wk-seg" role="radiogroup" aria-label="Graphics quality">
            <button type="button" role="radio" data-q="auto">Auto</button><button type="button" role="radio" data-q="low">Low</button><button type="button" role="radio" data-q="med">Medium</button><button type="button" role="radio" data-q="high">High</button>
          </div></div>
      </div>
      <div class="wk-pause" role="dialog" aria-label="Paused" aria-hidden="true" hidden>
        <div class="wk-pause-card">
          <h2>Paused</h2>
          <dl class="wk-keys">
            ${this.touch ? `
            <dt>Left thumb</dt><dd>Walk</dd><dt>Drag</dt><dd>Look around</dd>
            <dt>Run</dt><dd>Sprint</dd><dt>Jump</dt><dd>Hop</dd><dt>Crouch</dt><dd>Duck under low decks</dd><dt>Door button</dt><dd>Open / close the door in front, call a lift, choose a floor</dd>` : `
            <dt>W A S D / arrows</dt><dd>Walk</dd><dt>Mouse</dt><dd>Look (click to capture)</dd>
            <dt>Shift</dt><dd>Sprint</dd><dt>Space</dt><dd>Jump</dd><dt>C (hold)</dt><dd>Crouch</dd><dt>E</dt><dd>Open / close the door in front, call a lift, choose a floor</dd><dt>0–9, G, B1/B2</dt><dd>Floor, inside a lift (B then 1 or 2 for a basement)</dd><dt>Esc</dt><dd>Pause</dd>`}
          </dl>
          <p class="wk-pause-tip">Towers: in through the ground lobby, up the stairs or the lifts; floor 20 has the sky bridges. The podium hall leads up the car ramps to every parking deck and the roof garden.</p>
          <div class="wk-pause-row">
            <button type="button" class="wk-btn wk-resume">Resume</button>
            <button type="button" class="wk-btn wk-quit">Exit walk</button>
          </div>
        </div>
      </div>
      <div class="wk-lift" role="dialog" aria-label="Lift panel" aria-hidden="true" hidden>
        <div class="wk-lift-card">
          <div class="wk-lift-head"><span class="wk-lift-title"></span><button type="button" class="wk-btn wk-lift-x" aria-label="Close">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div>
          <div class="wk-lift-grid"></div>
          <div class="wk-lift-row"><button type="button" class="wk-btn wk-lift-open">◀ ▶ Open doors</button></div>
          <p class="wk-lift-tip">${this.touch ? 'Tap a floor.' : 'Click a floor, or type it (0–9, G). Esc closes.'}</p>
        </div>
      </div>
      <div class="wk-reticle" aria-hidden="true"></div>
      <button type="button" class="wk-btn wk-use" hidden></button>
      ${this.touch ? `
      <div class="wk-look-zone"></div>
      <div class="wk-stick-zone"><div class="wk-stick" aria-hidden="true"><div class="wk-knob"></div></div></div>
      <button type="button" class="wk-btn wk-round wk-jump" aria-label="Jump">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 19V6M6.5 11.5L12 6l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button type="button" class="wk-btn wk-round wk-crouch" aria-label="Crouch" aria-pressed="false">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 5v13M6.5 12.5L12 18l5.5-5.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button type="button" class="wk-btn wk-round wk-sprint" aria-label="Run" aria-pressed="false">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="14.5" cy="4.5" r="2" fill="currentColor"/><path d="M5 20l3.5-4.5 2.5 1.5 1.5-5 3 3.5h3.5M8.5 9.5l3-2.5 3 1.5-2 5M4 12h3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>` : ''}
      <div class="wk-hint" role="status" aria-live="polite"></div>`;
    document.body.appendChild(root);
    const exit = root.querySelector('.wk-exit');
    exit.addEventListener('click', () => this.exit());
    this.wireSettings(root);
    const pause = root.querySelector('.wk-pause');
    root.querySelector('.wk-resume').addEventListener('click', () => this.resume(true));
    root.querySelector('.wk-quit').addEventListener('click', () => { this.resume(false); this.exit(); });
    const lift = root.querySelector('.wk-lift');
    lift.querySelector('.wk-lift-x').addEventListener('click', () => this.closeLift(true));
    lift.querySelector('.wk-lift-open').addEventListener('click', () => { const u = this.liftUI; if (u) this.pickLift(u.car.k); });
    lift.querySelector('.wk-lift-grid').addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (b) this.pickLift(Number(b.dataset.k));
    });
    const use = root.querySelector('.wk-use');
    use.addEventListener('click', (e) => { e.preventDefault(); this.useReq = true; this.host.requestRender(); });
    return {
      lift, pause, use, jump: root.querySelector('.wk-jump'), crouch: root.querySelector('.wk-crouch'),
      root, exit, hint: root.querySelector('.wk-hint'), floor: root.querySelector('.wk-floor'),
      map: root.querySelector('.wk-map canvas'), gear: root.querySelector('.wk-gear'), pop: root.querySelector('.wk-pop'),
      lookZone: root.querySelector('.wk-look-zone'), stickZone: root.querySelector('.wk-stick-zone'),
      stick: root.querySelector('.wk-stick'), knob: root.querySelector('.wk-knob'), sprint: root.querySelector('.wk-sprint'),
    };
  }

  wireSettings(root) {
    const pop = root.querySelector('.wk-pop');
    const gear = root.querySelector('.wk-gear');
    const sens = pop.querySelector('[data-set="sens"]');
    const speed = pop.querySelector('[data-set="speed"]');
    const bob = pop.querySelector('[data-set="bob"]');
    const steps = pop.querySelector('[data-set="steps"]');
    const paint = () => {
      const st = this.settings;
      sens.value = String(st.sens);
      speed.value = String(st.speed);
      pop.querySelector('[data-out="sens"]').textContent = `${st.sens.toFixed(1)}×`;
      pop.querySelector('[data-out="speed"]').textContent = `${(WALK_SPEED * st.speed).toFixed(1)} m/s`;
      bob.classList.toggle('on', st.bob);
      bob.setAttribute('aria-checked', st.bob ? 'true' : 'false');
      steps.classList.toggle('on', st.steps);
      steps.setAttribute('aria-checked', st.steps ? 'true' : 'false');
      const qa = this.host.quality;
      const qrow = pop.querySelector('.wk-qrow');
      qrow.hidden = !qa;
      if (qa) {
        const q = qa.get();
        pop.querySelector('[data-out="q"]').textContent = ({ low: 'Low', med: 'Medium', high: 'High' })[q.tier] + (q.forced ? ' (URL)' : q.pref === 'auto' ? ' (auto)' : '');
        for (const b of qrow.querySelectorAll('[data-q]')) b.setAttribute('aria-checked', b.dataset.q === q.pref ? 'true' : 'false');
      }
    };
    // PR-8: graphics tier; a change reloads the page (shadow maps, AO and the post chain are built for one tier)
    for (const b of pop.querySelectorAll('[data-q]')) {
      b.addEventListener('click', () => {
        const qa = this.host.quality;
        if (qa && b.dataset.q !== qa.get().pref) qa.set(b.dataset.q);
      });
    }
    const save = () => {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* private mode */ }
      paint();
    };
    sens.addEventListener('input', () => { this.settings.sens = +sens.value; save(); });
    speed.addEventListener('input', () => { this.settings.speed = +speed.value; save(); });
    bob.addEventListener('click', () => { this.settings.bob = !this.settings.bob; save(); });
    steps.addEventListener('click', () => {
      this.settings.steps = !this.settings.steps;
      this.steps.setOn(this.settings.steps);
      if (this.settings.steps) this.steps.wake();
      save();
    });
    const close = () => {
      pop.classList.remove('open');
      pop.setAttribute('aria-hidden', 'true');
      gear.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', onOutside, true);
    };
    const onOutside = (e) => { if (!pop.contains(e.target) && !gear.contains(e.target)) close(); };
    gear.addEventListener('click', () => {
      if (pop.classList.contains('open')) { close(); return; }
      if (document.pointerLockElement) { this.quietUnlock = true; document.exitPointerLock(); }
      paint();
      pop.classList.add('open');
      pop.setAttribute('aria-hidden', 'false');
      gear.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', onOutside, true);
    });
    this.closeSettings = close;
    paint();
  }

  showHint(text) {
    const el = this.hud.hint;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => el.classList.remove('show'), HINT_MS);
  }

  look(dx, dy, k) {
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -PITCH_MAX, PITCH_MAX);
    this.host.requestRender();
  }

  eyePosition(out) { return out.set(this.pos.x, this.eyeY, this.pos.z); }
  lookQuaternion(out) { this._euler.set(this.pitch, this.yaw, 0); return out.setFromEuler(this._euler); }

  /** PR-8: put the walk-only lights in the scene before enter(), so main.js can precompile the programs they need. */
  prepare() {
    if (!this.interior) this.interior = new InteriorManager(this.host);
    this.interior.setVisible(true);
    if (!this.ambient.parent) this.host.scene.add(this.ambient);
  }

  enter() {
    if (this.owns || this.entering) return;
    if (!this.interior) this.interior = new InteriorManager(this.host);
    this.interior.setVisible(true);
    this.steps.wake();
    this.loadPodium();
    if (this.podLights) this.podLights.visible = true;
    if (this.outLights) this.outLights.group.visible = true;
    this.host.scene.add(this.ambient);
    if (this.walkAt) { this.enterAt(this.walkAt); return; }
    this.startEnter(null);
  }

  /** Podium layers (decks, ramps, hall) for the ground collision, and the fake ceiling lights. Loads once. */
  loadPodium() {
    if (this.podiumP) return this.podiumP;
    this.podiumP = loadPodium()
      .then((p) => {
        this.podium = p;
        setParkMask(p);   // phase 2: bay lines only on covered parking deck floors
        if (this.ground) this.ground.setPodium(p);
        this.podLights = buildPodiumLights(p);
        this.podLights.visible = this.owns;
        this.host.scene.add(this.podLights);
        if (this.minimap) this.minimap.setPodium(p);
        this.host.requestRender();
        return p;
      })
      .catch((err) => { console.warn('podium layers', err); this.podiumP = null; return null; });
    return this.podiumP;
  }

  /** ?walkat entry: load that tower's interior first, then fly to the chosen level. */
  async enterAt(at) {
    this.entering = true;
    let spot = null;
    try {
      const ti = await this.interior.ensure(at.id, 0);
      if (ti) spot = walkAtSpot(ti, at.n);
    } finally {
      this.entering = false;
    }
    this.startEnter(spot);
  }

  /** spot = { x, z, h, ti, noclip } to start inside a tower, or null for SPAWN. */
  startEnter(spot) {
    if (this.owns) return;
    this.noclip = !!(spot && spot.noclip);
    this.interior.in = spot ? spot.ti : null;
    const { camera, controls } = this.host;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    this.saved = {
      pos: camera.position.clone(), quat: camera.quaternion.clone(), target: controls.target.clone(),
      fov: camera.fov, near: camera.near, far: camera.far, autoRotate: controls.autoRotate,
    };
    this.host.setAutoOrbit(false);
    controls.enabled = false;
    if (!this.ground) this.ground = createGround(this.host.isCityOn());
    if (!this.podDoors) this.podDoors = new PodiumDoors(this.host.scene);
    this.podDoors.visible = true;
    this.ground.setBlocker((x, z, h, r) => this.podDoors.blocks(x, z, h, r));
    if (this.interior) this.interior.groundRef = this.ground;
    this.ground.setCity(this.host.isCityOn());
    if (this.podium) this.ground.setPodium(this.podium);
    if (spot) {
      this.pos.x = spot.x; this.pos.z = spot.z; this.pos.h = spot.h;
    } else {
      const h = this.ground.heightAt(SPAWN.x, SPAWN.z);
      this.pos.x = SPAWN.x; this.pos.z = SPAWN.z; this.pos.h = h === h ? h : SPAWN.ground;
    }
    this.eyeY = this.pos.h + EYE;
    this.bodyY = this.pos.h; this.bodyTarget = this.pos.h; this.vy = 0; this.air = false; this.eyeH = EYE; this.dip = 0; this.dipV = 0;
    this.setCrouch(false);
    this.lastGood = { x: this.pos.x, z: this.pos.z, h: this.pos.h, in: this.interior.in };
    this.bobAmp = 0;
    this.yaw = SPAWN.yaw; this.pitch = SPAWN.pitch;
    camera.near = WALK_NEAR; camera.far = WALK_FAR; camera.updateProjectionMatrix();
    const to = this.eyePosition(new THREE.Vector3());
    this.flight = this.makeFlight(camera.position, to, camera.quaternion, this.lookQuaternion(new THREE.Quaternion()), camera.fov, WALK_FOV, to, 1, () => this.arrive());
    this.host.setChromeHidden(true);
    this.hud.root.hidden = false;
    requestAnimationFrame(() => this.hud.root.classList.add('show'));
    document.addEventListener('keydown', this.onKey);
    this.host.requestRender();
  }

  arrive() {
    this.active = true;
    this.fogMix = 1;
    this.vx = 0;
    this.vz = 0;
    this.applyCamera(0);
    if (!this.minimap) this.minimap = new Minimap(this.ground, this.hud.map);
    if (this.podium) this.minimap.setPodium(this.podium);
    this.minimap.last = '';
    this.minimap.draw(this.pos.x, this.pos.z, this.yaw);
    if (this.touch) {
      this.detachInput = attachTouch(this);
      this.showHint('Left thumb to walk · drag to look · jump and crouch buttons on the right');
    } else {
      this.detachInput = attachDesktop(this, this.host.canvas);
      this.showHint('Click to look around · W A S D to move · Shift run · Space jump · C crouch · E doors · Esc pause');
    }
    this.host.requestRender();
  }

  exit() {
    if (!this.active) return;
    this.resume(false);
    this.active = false;
    if (this.detachInput) { this.detachInput(); this.detachInput = null; }
    if (document.pointerLockElement) { this.quietUnlock = true; document.exitPointerLock(); }
    this.hud.hint.classList.remove('show');
    this.closeSettings();
    this.closeLift(false);
    this.steps.hum(0);
    clearTimeout(this.hintTimer);
    const cam = this.camera;
    const s = this.saved;
    this.flight = this.makeFlight(cam.position, s.pos, cam.quaternion, s.quat, cam.fov, s.fov, cam.position, -1, () => this.restore());
    this.hud.root.classList.remove('show');
    document.removeEventListener('keydown', this.onKey);
    this.host.requestRender();
  }

  restore() {
    const { camera, controls } = this.host;
    const s = this.saved;
    camera.position.copy(s.pos);
    camera.quaternion.copy(s.quat);
    camera.fov = s.fov; camera.near = s.near; camera.far = s.far;
    camera.updateProjectionMatrix();
    controls.target.copy(s.target);
    controls.enabled = true;
    controls.update();
    if (s.autoRotate) this.host.setAutoOrbit(true);
    this.fogMix = 0;
    this.saved = null;
    if (this.interior) this.interior.setVisible(false);
    if (this.podLights) this.podLights.visible = false;
    if (this.outLights) this.outLights.group.visible = false;
    if (this.podDoors) this.podDoors.visible = false;
    this.useText = '';
    this.hud.use.hidden = true;
    this.ambient.intensity = 0;
    this.ambient.removeFromParent();
    this.hud.root.hidden = true;
    this.hud.floor.hidden = true;
    this.floorLabel = null;
    this.host.setChromeHidden(false);
    document.querySelector('#btn-walk')?.focus({ preventScroll: true });
    this.host.requestRender();
  }

  /** Quadratic Bezier through a point high above the ground end, so the path clears the towers (roofs ~130 m). */
  makeFlight(from, to, q0, q1, fov0, fov1, ground, fogDir, done) {
    const p1 = new THREE.Vector3(ground.x, Math.max(CRUISE_Y, from.y, to.y), ground.z);
    return {
      t: 0, dur: reducedMotion() ? 0.001 : FLIGHT_S, fogDir,
      p0: from.clone(), p1, p2: to.clone(), q0: q0.clone(), q1: q1.clone(), fov0, fov1, done,
    };
  }

  stepFlight(dt) {
    const f = this.flight;
    const cam = this.camera;
    f.t = Math.min(1, f.t + dt / f.dur);
    const e = ease(f.t);
    const u = 1 - e;
    cam.position.set(0, 0, 0).addScaledVector(f.p0, u * u).addScaledVector(f.p1, 2 * u * e).addScaledVector(f.p2, e * e);
    cam.quaternion.slerpQuaternions(f.q0, f.q1, e);
    cam.fov = f.fov0 + (f.fov1 - f.fov0) * e;
    cam.updateProjectionMatrix();
    this.fogMix = f.fogDir > 0 ? e : 1 - e;
    if (f.t >= 1) {
      this.flight = null;
      f.done();
    }
  }

  /** Put the camera at the eye point. Returns true when the camera actually changed. */
  applyCamera(bob) {
    const cam = this.camera;
    const p = this.eyePosition(this._v);
    p.y += bob;
    const q = this.lookQuaternion(this._q);
    const changed = cam.position.distanceToSquared(p) > 1e-10 || 1 - Math.abs(cam.quaternion.dot(q)) > 1e-12;
    if (changed) {
      cam.position.copy(p);
      cam.quaternion.copy(q);
    }
    return changed;
  }

  /** Called by main.js every frame while `owns`. Returns true when the camera moved. */
  update(dt) {
    if (this.flight) {
      if (this.interior) this.interior.update(this.pos, dt);
      this.stepFlight(dt);
      return true;
    }
    if (!this.active) return false;
    if (!this.paused) this.stepMove(dt);
    const doors = this.stepDoors(dt);
    const shown = (this.interior ? this.interior.update(this.pos, dt) : false) || doors;
    this.stepLiftFx(dt);
    this.updateFloorLabel();
    this.updateSurface(dt);
    const lit = this.stepNight();
    const fov = this.stepFov(dt);
    const near = this.stepNear();
    const changed = this.applyCamera(this.stepEye(dt) + this.stepRumble(dt)) || fov || near;
    if (changed || shown) this.minimap.draw(this.pos.x, this.pos.z, this.yaw, this.mapLevel());
    return changed || shown || lit;
  }

  /** PR-D: follow the app's day / dusk / night level (fixtures, env, outdoor lights); build the outdoor fittings once. */
  stepNight() {
    let changed = false;
    if (!this.outLights && this.podium && this.ground && this.interior) {
      this.outLights = buildOutdoorLights(this.podium, this.ground, this.podLights);
      this.outLights.group.visible = this.owns;
      this.host.scene.add(this.outLights.group);
      this.interior.setOutdoorLamps(this.outLights.lamps);
      this.outLights.setNight(U.uNight.value);
      changed = true;
    }
    const n = U.uNight.value;
    if (setNight(n)) {
      setEnvScale(1 - 0.45 * n);
      this.surfT = 0; // PR-D: re-pick the ambient tint / level (updateSurface)
      if (this.outLights) this.outLights.setNight(n);
      changed = true;
    }
    return changed;
  }

  /**
   * PR-4 doors: the podium doors (automatic glass doors follow the walker), the door in front of the walker (prompt,
   * E or the door button toggles it). Tower door leaves advance in InteriorManager.update. Returns true when a podium
   * leaf moved.
   */
  stepDoors(dt) {
    let moved = false;
    const it = this.interior;
    if (this.podDoors) {
      const r = this.podDoors.step(dt, this.pos, this.crouch ? RADIUS_CROUCH : RADIUS);
      for (const e of r.events) this.steps.door('slide', e.opening);
      moved = r.moved;
      if (this.podDoors.push && !(it && (it.in || it.bridge))) { this.ground.move(this.pos, this.podDoors.push[0], this.podDoors.push[1]); moved = true; }
    }
    let f = null;
    if (!this.paused && !this.air) {
      if (it && it.in) {
        const h = it.doorFocus(this.pos, this.yaw);
        if (h) f = { kind: 'in', ...h };
        // PR-5: a lift call panel (nearer than the door), or the car the walker stands in
        const l = it.liftFocus(this.pos, this.yaw);
        if (l && (l.kind !== 'call' || !f || l.dist < f.d)) f = { ...l, where: l.kind, kind: 'lift' };
      }
      else if (this.podDoors && !(it && it.bridge)) { const h = this.podDoors.focus(this.pos, -Math.sin(this.yaw), -Math.cos(this.yaw)); if (h) f = { kind: 'pod', ...h }; }
    }
    if (this.useReq) { this.useReq = false; if (f) this.useDoor(f); }
    this.setUsePrompt(f);
    return moved;
  }

  /** Open or close the focused door, with its sound. PR-5: call the lift / open the car panel. */
  useDoor(f) {
    if (f.kind === 'lift') return this.useLift(f);
    const opening = f.kind === 'in' ? f.pd.toggle(f.li, f.dr) === 1 : this.podDoors.toggle(f);
    const t = f.dr.type;
    this.steps.door(f.dr.slide ? 'slide' : t === 'stair' || t === 'service' ? 'steel' : 'swing', opening);
    this.host.requestRender();
  }

  setUsePrompt(f) {
    let text = '';
    if (f && f.kind === 'lift') text = this.liftPrompt(f);
    else if (f) {
      const pd = f.kind === 'in' ? f.pd : f.it.pd, li = f.kind === 'in' ? f.li : 0;
      const a = pd.anim.get(`${li}:${f.dr.i}`);
      const open = a ? a.target === 1 : pd.frac(li, f.dr) > 0.5;
      text = `${open ? 'Close' : 'Open'} ${DOOR_NAME[f.dr.type] || 'door'}`;
    }
    if (text === this.useText) return;
    this.useText = text;
    const el = this.hud.use;
    el.innerHTML = text ? `${this.touch ? '' : '<kbd>E</kbd>'}<span>${text}</span>` : '';
    el.hidden = !text;
  }

  /** PR-5: E on a lift call panel calls that car; E in a car opens the floor panel. */
  useLift(f) {
    const lifts = f.ti.lifts;
    if (f.where === 'call') {
      lifts.call(f.car, f.k);
      this.steps.button();
    } else if (f.where === 'car') this.openLift(f.ti, f.car);
    this.host.requestRender();
  }

  /** Prompt text for a lift focus ('' when there is nothing to press). */
  liftPrompt(f) {
    const c = f.car, L = f.ti.data.levels, name = c.s.name;
    if (f.where === 'riding') return '';
    if (f.where === 'car') return 'Choose floor';
    const here = c.state !== 'moving' && c.state !== 'starting' && c.k === f.k;
    if (here && (c.door > 0 || c.target === 1)) return `Hold doors · ${name}`;
    if (c.calls.has(f.k)) {
      const tag = c.tag.split('|');
      return `${name} coming · ${tag[0]}${tag[1] === '1' ? ' ▲' : tag[1] === '-1' ? ' ▼' : ''}`;
    }
    return `Call ${name} · ${levelTag(L[c.k].n) === levelTag(L[f.k].n) ? 'here' : `at ${tag2(L, c)}`}`;
  }

  /** Floor panel inside a car: every stop, the current one marked, the called ones lit. */
  openLift(ti, car) {
    const el = this.hud.lift;
    const L = ti.data.levels;
    this.liftUI = { ti, car };
    el.querySelector('.wk-lift-title').textContent = `${ti.name} · ${car.s.name}`;
    const grid = el.querySelector('.wk-lift-grid');
    grid.innerHTML = car.s.stops.slice().reverse().map((k) => {
      const n = L[k].n;
      const cls = `wk-btn wk-lift-b${k === car.k ? ' here' : ''}${car.calls.has(k) ? ' on' : ''}`;
      return `<button type="button" class="${cls}" data-k="${k}" aria-label="${n === 'G' ? 'Ground' : /^B\d$/.test(String(n)) ? `Basement ${String(n)[1]}` : `Floor ${n}`}">${levelTag(n)}${n === 20 ? '<small>Connect</small>' : ''}</button>`;
    }).join('');
    el.hidden = false;
    el.setAttribute('aria-hidden', 'false');
    this.hud.root.classList.add('lifting');
    if (document.pointerLockElement) { this.quietUnlock = true; document.exitPointerLock(); }
    const cur = grid.querySelector('.here') || grid.firstElementChild;
    if (cur && !this.touch) cur.focus({ preventScroll: true });
    this.host.requestRender();
  }

  closeLift(relock) {
    if (!this.liftUI) return;
    this.liftUI = null;
    const el = this.hud.lift;
    el.hidden = true;
    el.setAttribute('aria-hidden', 'true');
    this.hud.root.classList.remove('lifting');
    if (relock && this.active && !this.touch && this.host.canvas.requestPointerLock) {
      try { const p = this.host.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* drag-to-look still works */ }
    }
    this.host.requestRender();
  }

  /** A floor picked on the panel (or typed): the doors close and the car goes. */
  pickLift(k) {
    const u = this.liftUI || (this.interior && this.interior.liftCar ? { ti: this.interior.in, car: this.interior.liftCar } : null);
    if (!u) return;
    u.ti.lifts.choose(u.car, k);
    this.steps.button();
    this.closeLift(true);
  }

  /** Number keys in a lift: 1-2 digits pick a floor (one digit waits LIFT_KEY_S for a second), 0 or G the ground, B1 / B2 a basement. */
  liftKey(code) {
    const it = this.interior;
    if (!this.active || this.paused || !(this.liftUI || (it && it.liftCar && !it.ride))) return false;
    if (code === 'KeyG') { this.liftKeys = ''; this.pickTag('G'); return true; }
    // PR-E: basements, B then a digit (B1, B2)
    if (code === 'KeyB') { this.liftKeys = 'B'; this.liftKeyT = LIFT_KEY_S * 2; return true; }
    if (code === 'Enter' || code === 'NumpadEnter') {
      if (!this.liftKeys) return false;
      this.flushLiftKeys();
      return true;
    }
    const m = /^(?:Digit|Numpad)(\d)$/.exec(code);
    if (!m) return false;
    if (this.liftKeys === 'B') { this.liftKeys = ''; this.pickTag(`B${m[1]}`); return true; }
    this.liftKeys += m[1];
    this.liftKeyT = LIFT_KEY_S;
    if (this.liftKeys.length >= 2 || this.liftKeys === '0') this.flushLiftKeys();
    return true;
  }

  flushLiftKeys() {
    const s = this.liftKeys;
    this.liftKeys = '';
    if (s === 'B') return;   // B alone timed out: nothing picked
    if (s) this.pickTag(s === '0' ? 'G' : String(Number(s)));
  }

  pickTag(tag) {
    const u = this.liftUI || (this.interior && this.interior.liftCar ? { ti: this.interior.in, car: this.interior.liftCar } : null);
    if (!u) return;
    const L = u.ti.data.levels;
    const k = u.car.s.stops.find((i) => levelTag(L[i].n) === tag);
    if (k === undefined) { this.flashHint(`No lift stop ${tag}`); return; }
    if (!this.liftUI) this.liftUI = u;
    this.pickLift(k);
  }

  flashHint(text) {
    const el = this.hud.hint;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }

  /** Lift sounds (chime, doors, buttons), the travel hum, the digit timer; closes the panel when the walker leaves the car. */
  stepLiftFx(dt) {
    const it = this.interior;
    if (!it) return;
    for (const e of it.liftEvents) {
      if (!e.here) continue;
      if (e.type === 'ding') this.steps.ding();
      else if (e.type === 'open' || e.type === 'close') this.steps.door('slide', e.type === 'open');
    }
    it.liftEvents.length = 0;
    const r = it.ride;
    this.steps.hum(r ? Math.min(1, 0.25 + Math.abs(r.v) / 6) : 0);
    if (this.liftKeys) { this.liftKeyT -= dt; if (this.liftKeyT <= 0) this.flushLiftKeys(); }
    if (this.liftUI && it.liftCar !== this.liftUI.car) this.closeLift(false);
  }

  /** Eye shake in a travelling lift: a fine rumble with the speed and a nudge with the acceleration. */
  stepRumble(dt) {
    const r = this.interior && this.interior.ride;
    if (!r || reducedMotion()) return 0;
    this.rumbleT += dt;
    const t = this.rumbleT, sp = Math.min(1, Math.abs(r.v) / 6);
    const n = Math.sin(t * 61) * 0.5 + Math.sin(t * 37.3 + 1.3) * 0.35 + Math.sin(t * 89.1 + 0.4) * 0.15;
    return RUMBLE * sp * n - r.a * 0.004;
  }

  /** HUD label such as "Floor 14 · Imperial"; hidden on the street. */
  updateFloorLabel() {
    const text = this.interior ? this.interior.label(this.pos, this.ground) : '';
    if (text === this.floorLabel) return;
    this.floorLabel = text;
    this.hud.floor.textContent = text;
    this.hud.floor.hidden = !text;
  }

  /**
   * Feet, eye height and head bob. On the ground the feet follow pos.h (smoothed steps); a jump or a drop of more
   * than FALL_GAP is ballistic, and the landing dips the eye on a critically damped spring. Returns the bob offset;
   * sets this.eyeY.
   */
  stepEye(dt) {
    const ground = this.pos.h;
    const it = this.interior;
    const onStairs = !!(it && it.stairs);
    // in a stair shaft the feet follow the smooth pitch line, not the risers (same step under the walker only)
    const ramp = it && it.rampH === it.rampH && Math.abs(it.rampAt - ground) < 0.01 && Math.abs(it.rampH - ground) < 0.2 ? it.rampH : NaN;
    if (this.jumpReq) {
      this.jumpReq = false;
      if (!this.air && !this.crouch && !this.paused) { this.air = true; this.vy = JUMP_V; }
    }
    if (it && it.ride) { this.air = false; this.vy = 0; this.bodyY = ground; this.bodyTarget = ground; }   // PR-5: the car carries the feet
    if (!this.air && this.bodyY - ground > FALL_GAP) { this.air = true; this.vy = 0; }
    if (this.air) {
      this.vy -= GRAVITY * dt;
      this.bodyY += this.vy * dt;
      if (this.bodyY <= ground) {
        const impact = -this.vy;
        this.bodyY = ground;
        this.vy = 0;
        this.air = false;
        if (impact > 1) {
          this.dipV -= Math.min(2.4, impact * 0.32);
          this.steps.land(this.stepKind(), impact);
        }
      }
    } else {
      const target = ramp === ramp ? ramp : ground;
      this.bodyTarget = target;
      const d = target - this.bodyY;
      const rate = ramp === ramp && ramp !== ground ? EYE_STAIR : onStairs ? EYE_STAIR : d > 0 ? EYE_RISE : EYE_FALL;
      this.bodyY += d * (1 - Math.exp(-rate * dt));
      if (Math.abs(d) < 0.002) this.bodyY = target;
    }
    const eyeT = this.crouch ? EYE_CROUCH : EYE;
    this.eyeH += (eyeT - this.eyeH) * (1 - Math.exp(-10 * dt));
    if (Math.abs(eyeT - this.eyeH) < 0.002) this.eyeH = eyeT;
    // landing dip: x'' = -k x - 2 sqrt(k) x'
    const h = Math.min(dt, 1 / 30);
    this.dipV += (-DIP_K * this.dip - 2 * Math.sqrt(DIP_K) * this.dipV) * h;
    this.dip += this.dipV * h;
    if (Math.abs(this.dip) < 0.0005 && Math.abs(this.dipV) < 0.005) { this.dip = 0; this.dipV = 0; }
    this.eyeY = this.bodyY + this.eyeH + this.dip;

    const speed = Math.hypot(this.vx, this.vz);
    if (!this.air && speed > 0.2) {
      const before = this.bobPhase;
      const stride = onStairs && it.stairT > 0.15 ? it.stairT : BOB_STRIDE;   // on a flight: one step per tread
      this.bobPhase += (2 * Math.PI * Math.min(speed / stride, 2.6) / 2) * dt;
      if (Math.floor(before / Math.PI) !== Math.floor(this.bobPhase / Math.PI)) this.steps.step(this.stepKind(), speed / WALK_SPEED * (this.crouch ? 0.5 : 0.8));
      if (this.settings.bob) {
        const k = onStairs ? STAIR_BOB_K : this.crouch ? 0.6 : 1;
        const pace = Math.min(1.4, speed / WALK_SPEED) ** 0.7;
        this.bobAmp += (BOB_AMP * k * pace - this.bobAmp) * (1 - Math.exp(-6 * dt));
      } else this.bobAmp = 0;
    } else {
      this.bobAmp *= Math.exp(-8 * dt);
      if (this.bobAmp < 0.001) this.bobAmp = 0;
    }
    return Math.abs(Math.sin(this.bobPhase)) * this.bobAmp * 2 - this.bobAmp;
  }

  /** Footstep surface under the walker. */
  stepKind() {
    const it = this.interior;
    if (it && it.stairs) return 'stairs';
    if (it && (it.in || it.bridge)) return 'tile';
    return this.surf.kind;
  }

  /** Every 0.25 s: footstep surface and indoor light (podium decks overhead, or inside a tower). */
  updateSurface(dt) {
    this.surfT -= dt;
    if (this.surfT <= 0) {
      this.surfT = 0.25;
      this.surf = this.ground ? this.ground.surface(this.pos.x, this.pos.z, this.pos.h) : { kind: 'street', covered: false };
      const it = this.interior;
      // phase 2: indoor = inside a tower volume, or in a covered podium volume (a deck slab overhead), not "anything within 12 m"
      const deck = !!this.surf.deck;
      this.indoor = it && it.in ? 1 : it && it.bridge ? 0.5 : deck ? 1 : 0;
      const park = !(it && (it.in || it.bridge)) && deck;
      // PR-D: the parking decks dim at night (the battens carry them) and stay cool-neutral, not warm
      // PR-D: the open Connect floor (floor 20) is too deep for the 6-light pool at night: a night fill there
      const ti = it && it.in, lv = ti && ti.ready ? ti.data.levels[ti.levelIndexAt(this.pos.h)] : null;
      const fill = lv && lv.plan === 'conn' ? 1 + 1.2 * U.uNight.value : 1;
      this.ambTarget = !park ? (it && (it.in || it.bridge) ? this.indoor * AMBIENT_IN * fill : 0) : AMBIENT_POD * (1 - 0.45 * U.uNight.value);
      this.ambient.color.copy(AMB_DAY).lerp(park ? AMB_PARK_NIGHT : AMB_NIGHT, U.uNight.value);
    }
    // phase 2: every lighting change eases over LIGHT_EASE s (smoothstep of a linear ramp), one value drives
    // the exposure, grade, env and ambient together
    const step = dt / LIGHT_EASE;
    const d = this.indoor - this.indoorRamp;
    this.indoorRamp += Math.sign(d) * Math.min(Math.abs(d), step);
    const s = this.indoorRamp;
    this.indoorLook = s * s * (3 - 2 * s);
    if (this.ambFrom === undefined || this.ambGoal !== this.ambTarget) { this.ambFrom = this.ambient.intensity; this.ambGoal = this.ambTarget; this.ambK = 0; }
    this.ambK = Math.min(1, this.ambK + step);
    const k = this.ambK * this.ambK * (3 - 2 * this.ambK);
    this.ambient.intensity = this.ambFrom + (this.ambGoal - this.ambFrom) * k;
  }

  fovTarget() {
    const sp = Math.hypot(this.vx, this.vz);
    const k = THREE.MathUtils.clamp((sp - WALK_SPEED * 1.15) / (SPRINT_SPEED - WALK_SPEED * 1.15), 0, 1);
    return WALK_FOV + (reducedMotion() ? 0 : FOV_KICK * k);
  }

  /** Near plane for the current body radius (towers and bridges, crouching, or standing outdoors) and the widest
   *  FOV the sprint kick reaches, so it does not change while sprinting. Returns true when the projection changed. */
  stepNear() {
    const it = this.interior;
    const r = it && (it.in || it.bridge) ? RADIUS_IN : this.crouch ? RADIUS_CROUCH : RADIUS;
    const cam = this.camera;
    const n = nearFor(r, WALK_FOV + FOV_KICK, cam.aspect);
    if (Math.abs(cam.near - n) < 1e-4) return false;
    cam.near = n;
    cam.updateProjectionMatrix();
    return true;
  }

  /** Sprint FOV kick. Returns true when the projection changed. */
  stepFov(dt) {
    const cam = this.camera;
    const t = this.fovTarget();
    if (Math.abs(cam.fov - t) < 0.01) return false;
    cam.fov += (t - cam.fov) * (1 - Math.exp(-6 * dt));
    cam.updateProjectionMatrix();
    return true;
  }

  /** Crouch on/off. Standing up waits until there is head room. */
  setCrouch(on) {
    if (!on && this.crouch && this.ground && this.ground.headroom(this.pos.x, this.pos.z, this.pos.h) < HEAD) return;
    this.crouch = on;
    if (this.ground) this.ground.setCrouch(on);
    if (this.hud.crouch) {
      this.hud.crouch.classList.toggle('on', on);
      this.hud.crouch.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  /** Esc / pointer-lock release: freeze movement and show the controls card. */
  pause() {
    if (!this.active || this.paused) return;
    this.paused = true;
    this.keys.clear();
    this.sprintKey = false;
    this.crouchKey = false;
    this.hud.pause.hidden = false;
    this.hud.pause.setAttribute('aria-hidden', 'false');
    this.hud.root.classList.add('paused');
    this.hud.pause.querySelector('.wk-resume').focus({ preventScroll: true });
    this.host.requestRender();
  }

  resume(lock) {
    if (!this.paused) return;
    this.paused = false;
    this.hud.pause.hidden = true;
    this.hud.pause.setAttribute('aria-hidden', 'true');
    this.hud.root.classList.remove('paused');
    if (lock && !this.touch && this.host.canvas.requestPointerLock) {
      try { const p = this.host.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* drag-to-look still works */ }
    }
    this.host.requestRender();
  }

  /** Minimap level: the tower level plan, or the podium deck, the walker is on. */
  mapLevel() {
    const it = this.interior;
    if (it && it.in) return { ti: it.in, k: it.in.levelIndexAt(this.pos.h) };
    return { h: this.pos.h };
  }

  /** Input as { x: strafe right, z: forward }, length <= 1. */
  readInput() {
    const k = this.keys;
    let x = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0) + this.stick.x;
    let z = (k.has('f') ? 1 : 0) - (k.has('b') ? 1 : 0) + this.stick.y;
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    return { x, z, sprint: (this.sprintKey || this.sprintToggle) && !this.crouch };
  }

  stepMove(dt) {
    const wantCrouch = this.crouchKey || this.crouchToggle;
    if (wantCrouch !== this.crouch) this.setCrouch(wantCrouch);
    const inp = this.readInput();
    const onStairs = !!(this.interior && this.interior.stairs);
    const speed = (inp.sprint ? SPRINT_SPEED : WALK_SPEED) * this.settings.speed * (onStairs ? STAIR_SPEED_K : 1) * (this.crouch ? CROUCH_K : 1);
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    // forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw) in web XZ
    const tvx = (-sy * inp.z + cy * inp.x) * speed;
    const tvz = (-cy * inp.z - sy * inp.x) * speed;
    // less grip in the air
    const a = 1 - Math.exp(-(inp.x || inp.z ? ACCEL : DECEL) * (this.air ? 0.25 : 1) * dt);
    this.vx += (tvx - this.vx) * a;
    this.vz += (tvz - this.vz) * a;
    if (!inp.x && !inp.z && this.vx * this.vx + this.vz * this.vz < 1e-4) { this.vx = 0; this.vz = 0; this.stuckT = 0; return; }
    const x0 = this.pos.x, z0 = this.pos.z;
    this.moveBy(this.vx * dt, this.vz * dt);
    // wall sliding keeps the velocity along the wall only
    if (dt > 0) {
      const mx = (this.pos.x - x0) / dt, mz = (this.pos.z - z0) / dt;
      if (this.bumped) { this.vx = mx; this.vz = mz; }
    }
    this.guard(inp, x0, z0, dt);
  }

  /** Never keep a NaN height; if pressing a direction moves nothing and the spot itself is not standable, step out. */
  guard(inp, x0, z0, dt) {
    const p = this.pos;
    const it = this.interior;
    if (!(p.h === p.h) || !(p.x === p.x)) {
      const g = this.lastGood;
      p.x = g.x; p.z = g.z; p.h = g.h;
      if (it) { it.in = g.in; it.bridge = null; }
      return;
    }
    const moved = Math.hypot(p.x - x0, p.z - z0) > 1e-4;
    if (moved || !(inp.x || inp.z)) {
      this.stuckT = 0;
      if (moved) this.lastGood = { x: p.x, z: p.z, h: p.h, in: it ? it.in : null };
      return;
    }
    this.stuckT += dt;
    if (this.stuckT < 0.4 || !it || this.noclip || it.valid(p, this.ground)) return;
    this.stuckT = 0;
    const spot = it.rescue(p, this.ground);
    if (spot) { p.x = spot.x; p.z = spot.z; p.h = spot.h; }
  }

  moveBy(dx, dz) {
    if (this.noclip) {
      this.pos.x += dx;
      this.pos.z += dz;
      this.bumped = false;
      return;
    }
    this.bumped = this.interior ? this.interior.move(this.pos, dx, dz, this.ground) : this.ground.move(this.pos, dx, dz);
    if (this.bumped && this.onBump) this.onBump();
  }

  onKey(e) {
    if (e.key !== 'Escape' || !this.active || document.pointerLockElement) return;
    if (performance.now() - this.lockReleasedAt < ESC_GRACE_MS) return;
    e.preventDefault();
    if (this.liftUI) { this.closeLift(true); return; }
    if (this.hud.pop.classList.contains('open')) { this.closeSettings(); this.hud.gear.focus({ preventScroll: true }); return; }
    if (this.paused) this.resume(true);
    else this.pause();
  }
}

/** Car position as a floor tag for the call prompt ('14', 'G'). */
function tag2(L, c) {
  let k = 0;
  for (let i = 0; i < L.length; i++) if (L[i].y <= c.y + 1.2) k = i;
  return levelTag(L[k].n);
}
