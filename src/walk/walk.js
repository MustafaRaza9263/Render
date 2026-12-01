import * as THREE from 'three';
import { SPAWN } from '../data/walk_data.js';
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

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this.onKey = this.onKey.bind(this);
    this.hud = this.buildHud();
  }

  /** True while walking or flying in/out. main.js skips OrbitControls then. */
  get owns() { return this.active || !!this.flight; }
  /** True while frames are still needed even if the camera did not change this frame. */
  get busy() { return !!this.flight; }

  buildHud() {
    const root = document.createElement('div');
    root.className = 'walk-hud';
    root.hidden = true;
    root.innerHTML = `
      <div class="wk-top">
        <button type="button" class="wk-btn wk-exit" aria-label="Exit walk mode">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          <span>Exit</span>
        </button>
      </div>`;
    document.body.appendChild(root);
    const exit = root.querySelector('.wk-exit');
    exit.addEventListener('click', () => this.exit());
    return { root, exit };
  }

  look(dx, dy, k) {
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -PITCH_MAX, PITCH_MAX);
    this.host.requestRender();
  }

  eyePosition(out) { return out.set(this.pos.x, this.pos.h + EYE, this.pos.z); }
  lookQuaternion(out) { this._euler.set(this.pitch, this.yaw, 0); return out.setFromEuler(this._euler); }

  enter() {
    if (this.owns) return;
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
    this.pos.x = SPAWN.x; this.pos.z = SPAWN.z; this.pos.h = SPAWN.ground;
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
    this.applyCamera(0);
    this.hud.exit.focus({ preventScroll: true });
    this.host.requestRender();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    if (document.pointerLockElement) document.exitPointerLock();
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
    this.hud.root.hidden = true;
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
      this.stepFlight(dt);
      return true;
    }
    if (!this.active) return false;
    return this.applyCamera(0);
  }

  onKey(e) {
    if (e.key !== 'Escape' || !this.active || document.pointerLockElement) return;
    if (performance.now() - this.lockReleasedAt < ESC_GRACE_MS) return;
    e.preventDefault();
    this.exit();
  }
}
