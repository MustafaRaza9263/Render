import * as THREE from 'three';
import { SPAWN } from '../data/walk_data.js';
import { attachDesktop } from './input-desktop.js';
import { attachTouch } from './input-touch.js';
import { createGround } from './ground.js';
import { Minimap } from './minimap.js';
import { InteriorManager } from '../interior/manager.js';
import { localToWeb } from '../interior/tower.js';
import { findStand } from '../interior/collide.js';
import './walk.css';

// First-person walk mode. Loaded on the first press of the Walk button.
// main.js calls update(dt) every frame while `owns` is true and skips OrbitControls.

export const EYE = 1.7;
const FLIGHT_S = 2.6;
const CRUISE_Y = 260;
const WALK_FOV = 70;
const WALK_NEAR = 0.2;
const WALK_FAR = 3200;
const PITCH_MAX = THREE.MathUtils.degToRad(85);
const ESC_GRACE_MS = 300;
export const WALK_SPEED = 1.6;
export const SPRINT_SPEED = 4;
const ACCEL = 10;
const HINT_MS = 5000;
const EYE_RISE = 12;   // 1/s, eye follows steps up
const EYE_FALL = 8;    // 1/s, eye follows steps down
const BOB_AMP = 0.028; // m at walking pace
const STAIR_SPEED_K = 0.6;  // horizontal speed on a flight of stairs
const STAIR_BOB_K = 1.3;    // head bob on a flight of stairs
const BOB_STRIDE = 0.75; // m per step
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const coarsePointer = () => window.matchMedia('(pointer: coarse)').matches;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SETTINGS_KEY = 'seven.walk.v1';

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
  if (k < 0) k = 1;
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
  } else { u = d.spawn[0] / 100; v = d.spawn[1] / 100; }
  const s = level.plan ? findStand(ti, k, u, v) : null;
  if (s) { u = s.u; v = s.v; h = s.h; }
  const w = localToWeb(d.frame, u, v);
  return { x: w.x, z: w.z, h, ti, noclip: !level.plan || new URLSearchParams(location.search).has('noclip') };
}

function loadSettings() {
  const out = { sens: 1, speed: 1, bob: !reducedMotion() };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw) {
      if (raw.sens >= 0.4 && raw.sens <= 2) out.sens = raw.sens;
      if (raw.speed >= 0.75 && raw.speed <= 1.5) out.speed = raw.speed;
      if (typeof raw.bob === 'boolean') out.bob = raw.bob;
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
      || Math.abs(this.eyeY - this.pos.h - EYE) > 0.002 || this.bobAmp > 0.001;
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
      </div>
      <div class="wk-reticle" aria-hidden="true"></div>
      ${this.touch ? `
      <div class="wk-look-zone"></div>
      <div class="wk-stick-zone"><div class="wk-stick" aria-hidden="true"><div class="wk-knob"></div></div></div>
      <button type="button" class="wk-btn wk-round wk-sprint" aria-label="Run" aria-pressed="false">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="14.5" cy="4.5" r="2" fill="currentColor"/><path d="M5 20l3.5-4.5 2.5 1.5 1.5-5 3 3.5h3.5M8.5 9.5l3-2.5 3 1.5-2 5M4 12h3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>` : ''}
      <div class="wk-hint" role="status" aria-live="polite"></div>`;
    document.body.appendChild(root);
    const exit = root.querySelector('.wk-exit');
    exit.addEventListener('click', () => this.exit());
    this.wireSettings(root);
    return {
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
    const paint = () => {
      const st = this.settings;
      sens.value = String(st.sens);
      speed.value = String(st.speed);
      pop.querySelector('[data-out="sens"]').textContent = `${st.sens.toFixed(1)}×`;
      pop.querySelector('[data-out="speed"]').textContent = `${(WALK_SPEED * st.speed).toFixed(1)} m/s`;
      bob.classList.toggle('on', st.bob);
      bob.setAttribute('aria-checked', st.bob ? 'true' : 'false');
    };
    const save = () => {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* private mode */ }
      paint();
    };
    sens.addEventListener('input', () => { this.settings.sens = +sens.value; save(); });
    speed.addEventListener('input', () => { this.settings.speed = +speed.value; save(); });
    bob.addEventListener('click', () => { this.settings.bob = !this.settings.bob; save(); });
    const close = () => {
      pop.classList.remove('open');
      pop.setAttribute('aria-hidden', 'true');
      gear.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', onOutside, true);
    };
    const onOutside = (e) => { if (!pop.contains(e.target) && !gear.contains(e.target)) close(); };
    gear.addEventListener('click', () => {
      if (pop.classList.contains('open')) { close(); return; }
      if (document.pointerLockElement) document.exitPointerLock();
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

  enter() {
    if (this.owns || this.entering) return;
    if (!this.interior) this.interior = new InteriorManager(this.host);
    this.interior.setVisible(true);
    if (this.walkAt) { this.enterAt(this.walkAt); return; }
    this.startEnter(null);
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
    this.ground.setCity(this.host.isCityOn());
    if (spot) {
      this.pos.x = spot.x; this.pos.z = spot.z; this.pos.h = spot.h;
    } else {
      const h = this.ground.heightAt(SPAWN.x, SPAWN.z);
      this.pos.x = SPAWN.x; this.pos.z = SPAWN.z; this.pos.h = h === h ? h : SPAWN.ground;
    }
    this.eyeY = this.pos.h + EYE;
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
    this.minimap.last = '';
    this.minimap.draw(this.pos.x, this.pos.z, this.yaw);
    if (this.touch) {
      this.detachInput = attachTouch(this);
      this.showHint('Left thumb to walk · drag to look around');
    } else {
      this.detachInput = attachDesktop(this, this.host.canvas);
      this.showHint('Click to look around · W A S D to move · Shift to run · Esc to exit');
    }
    this.host.requestRender();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    if (this.detachInput) { this.detachInput(); this.detachInput = null; }
    if (document.pointerLockElement) document.exitPointerLock();
    this.hud.hint.classList.remove('show');
    this.closeSettings();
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
    this.stepMove(dt);
    const shown = this.interior ? this.interior.update(this.pos, dt) : false;
    this.updateFloorLabel();
    const changed = this.applyCamera(this.stepEye(dt));
    if (changed) this.minimap.draw(this.pos.x, this.pos.z, this.yaw);
    return changed || shown;
  }

  /** HUD label such as "Floor 14 · Imperial"; hidden on the street. */
  updateFloorLabel() {
    const text = this.interior ? this.interior.label(this.pos) : '';
    if (text === this.floorLabel) return;
    this.floorLabel = text;
    this.hud.floor.textContent = text;
    this.hud.floor.hidden = !text;
  }

  /** Smooth the eye onto ground + EYE and return the head-bob offset. */
  stepEye(dt) {
    const target = this.pos.h + EYE;
    const d = target - this.eyeY;
    this.eyeY += d * (1 - Math.exp(-(d > 0 ? EYE_RISE : EYE_FALL) * dt));
    if (Math.abs(target - this.eyeY) < 0.002) this.eyeY = target;
    const speed = Math.hypot(this.vx, this.vz);
    if (this.settings.bob && speed > 0.2) {
      this.bobPhase += (2 * Math.PI * Math.min(speed / BOB_STRIDE, 2.6) / 2) * dt;
      const k = this.interior && this.interior.stairs ? STAIR_BOB_K : 1;
      this.bobAmp += (BOB_AMP * k * Math.min(1.5, speed / (WALK_SPEED * (k > 1 ? STAIR_SPEED_K : 1))) - this.bobAmp) * (1 - Math.exp(-6 * dt));
    } else {
      this.bobAmp *= Math.exp(-8 * dt);
      if (this.bobAmp < 0.001) this.bobAmp = 0;
    }
    return Math.abs(Math.sin(this.bobPhase)) * this.bobAmp * 2 - this.bobAmp;
  }

  /** Input as { x: strafe right, z: forward }, length <= 1. */
  readInput() {
    const k = this.keys;
    let x = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0) + this.stick.x;
    let z = (k.has('f') ? 1 : 0) - (k.has('b') ? 1 : 0) + this.stick.y;
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    return { x, z, sprint: this.sprintKey || this.sprintToggle };
  }

  stepMove(dt) {
    const inp = this.readInput();
    const onStairs = !!(this.interior && this.interior.stairs);
    const speed = (inp.sprint ? SPRINT_SPEED : WALK_SPEED) * this.settings.speed * (onStairs ? STAIR_SPEED_K : 1);
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    // forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw) in web XZ
    const tvx = (-sy * inp.z + cy * inp.x) * speed;
    const tvz = (-cy * inp.z - sy * inp.x) * speed;
    const a = 1 - Math.exp(-ACCEL * dt);
    this.vx += (tvx - this.vx) * a;
    this.vz += (tvz - this.vz) * a;
    if (!inp.x && !inp.z && this.vx * this.vx + this.vz * this.vz < 1e-4) { this.vx = 0; this.vz = 0; return; }
    this.moveBy(this.vx * dt, this.vz * dt);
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
    if (this.hud.pop.classList.contains('open')) { this.closeSettings(); this.hud.gear.focus({ preventScroll: true }); return; }
    this.exit();
  }
}
