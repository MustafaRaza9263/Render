// Touch controls for walk mode on coarse-pointer devices.
// Left half (lower 60%): floating joystick. Anywhere else on the canvas: drag to look.
// Right side: run (toggle), jump (tap) and crouch (toggle) buttons.
// Each zone follows one pointer id, so moving and looking work at the same time.

const STICK_R = 48;      // px, knob travel
const DEAD = 0.12;       // stick dead zone (fraction of STICK_R)
const LOOK_K = 0.0055;   // rad per px of drag
const BUMP_GAP_MS = 500;

export function buzz(ms) {
  if (typeof navigator.vibrate !== 'function') return;
  try { navigator.vibrate(ms); } catch { /* not allowed */ }
}

export function attachTouch(walk) {
  const { stickZone, stick, knob, lookZone, sprint, jump, crouch } = walk.hud;
  let stickId = null;
  let lookId = null;
  let origin = null;
  let last = null;
  let lastBump = 0;

  const setKnob = (dx, dy) => { knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`; };
  const resetStick = () => {
    stickId = null;
    origin = null;
    walk.stick.x = 0;
    walk.stick.y = 0;
    stick.classList.remove('active');
    stick.style.left = '';
    stick.style.top = '';
    setKnob(0, 0);
    if (walk.sprintToggle) setSprint(false);
    walk.host.requestRender();
  };
  const setSprint = (on) => {
    walk.sprintToggle = on;
    sprint.classList.toggle('on', on);
    sprint.setAttribute('aria-pressed', on ? 'true' : 'false');
  };

  const onStickDown = (e) => {
    if (!walk.active || stickId !== null) return;
    stickId = e.pointerId;
    stickZone.setPointerCapture(e.pointerId);
    const box = stickZone.getBoundingClientRect();
    origin = { x: e.clientX, y: e.clientY };
    stick.style.left = `${e.clientX - box.left}px`;
    stick.style.top = `${e.clientY - box.top}px`;
    stick.classList.add('active');
    buzz(8);
    e.preventDefault();
  };
  const onStickMove = (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_R) { dx *= STICK_R / len; dy *= STICK_R / len; }
    setKnob(dx, dy);
    const m = Math.min(1, len / STICK_R);
    const k = m < DEAD ? 0 : (m - DEAD) / (1 - DEAD) / (m || 1);
    walk.stick.x = (dx / STICK_R) * k;
    walk.stick.y = (-dy / STICK_R) * k;
    walk.host.requestRender();
  };
  const onStickUp = (e) => { if (e.pointerId === stickId) resetStick(); };

  const onLookDown = (e) => {
    if (!walk.active || lookId !== null) return;
    lookId = e.pointerId;
    lookZone.setPointerCapture(e.pointerId);
    last = { x: e.clientX, y: e.clientY };
    e.preventDefault();
  };
  const onLookMove = (e) => {
    if (e.pointerId !== lookId) return;
    walk.look(e.clientX - last.x, e.clientY - last.y, LOOK_K * walk.settings.sens);
    last = { x: e.clientX, y: e.clientY };
  };
  const onLookUp = (e) => { if (e.pointerId === lookId) { lookId = null; last = null; } };

  const onSprint = () => {
    setSprint(!walk.sprintToggle);
    buzz(12);
    walk.host.requestRender();
  };
  const onJump = (e) => {
    e.preventDefault();
    walk.jumpReq = true;
    buzz(10);
    walk.host.requestRender();
  };
  const onCrouch = () => {
    walk.crouchToggle = !walk.crouchToggle;
    buzz(12);
    walk.host.requestRender();
  };
  walk.onBump = () => {
    const now = performance.now();
    if (now - lastBump > BUMP_GAP_MS) { lastBump = now; buzz(15); }
  };

  stickZone.addEventListener('pointerdown', onStickDown);
  stickZone.addEventListener('pointermove', onStickMove);
  stickZone.addEventListener('pointerup', onStickUp);
  stickZone.addEventListener('pointercancel', onStickUp);
  lookZone.addEventListener('pointerdown', onLookDown);
  lookZone.addEventListener('pointermove', onLookMove);
  lookZone.addEventListener('pointerup', onLookUp);
  lookZone.addEventListener('pointercancel', onLookUp);
  sprint.addEventListener('click', onSprint);
  jump.addEventListener('pointerdown', onJump);
  crouch.addEventListener('click', onCrouch);

  return function detach() {
    resetStick();
    lookId = null;
    setSprint(false);
    walk.onBump = null;
    stickZone.removeEventListener('pointerdown', onStickDown);
    stickZone.removeEventListener('pointermove', onStickMove);
    stickZone.removeEventListener('pointerup', onStickUp);
    stickZone.removeEventListener('pointercancel', onStickUp);
    lookZone.removeEventListener('pointerdown', onLookDown);
    lookZone.removeEventListener('pointermove', onLookMove);
    lookZone.removeEventListener('pointerup', onLookUp);
    lookZone.removeEventListener('pointercancel', onLookUp);
    sprint.removeEventListener('click', onSprint);
    jump.removeEventListener('pointerdown', onJump);
    crouch.removeEventListener('click', onCrouch);
    walk.crouchToggle = false;
  };
}
