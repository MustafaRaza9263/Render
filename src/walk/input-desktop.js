// Keyboard + mouse for walk mode on fine-pointer devices.
// Click the canvas to capture the mouse (pointer lock). Dragging with the button held also looks around.
// Shift sprint, Space jump, C (hold) crouch. Ctrl is not used for crouch: Ctrl+W would close the tab.

const KEYMAP = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b',
  KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
};
const LOCK_K = 0.0022; // rad per px of mouse movement while locked
const DRAG_K = 0.004;  // rad per px while dragging without lock
const CLICK_PX = 4;

export function attachDesktop(walk, canvas) {
  let press = null;

  const typing = (e) => !!(e.target && e.target.closest && e.target.closest('input, select, textarea'));
  const onKeyDown = (e) => {
    if (!walk.active || typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = KEYMAP[e.code];
    if (k) {
      walk.keys.add(k);
      e.preventDefault();
      walk.host.requestRender();
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      walk.sprintKey = true;
    } else if (e.code === 'Space') {
      if (!e.repeat) walk.jumpReq = true;
      e.preventDefault();
      walk.host.requestRender();
    } else if (e.code === 'KeyE') {
      if (!e.repeat) walk.useReq = true;   // PR-4: open / close the door in front
      e.preventDefault();
      walk.host.requestRender();
    } else if (e.code === 'KeyB' && walk.liftKey && walk.liftKey(e.code)) {
      e.preventDefault();   // PR-E: B1 / B2 in a lift
    } else if (/^(Digit|Numpad)\d$|^KeyG$|^(Numpad)?Enter$/.test(e.code)) {
      if (!e.repeat && walk.liftKey && walk.liftKey(e.code)) e.preventDefault();   // PR-5: floor keys in a lift
    } else if (e.code === 'KeyC') {
      walk.crouchKey = true;
      e.preventDefault();
      walk.host.requestRender();
    }
  };
  const onKeyUp = (e) => {
    const k = KEYMAP[e.code];
    if (k) walk.keys.delete(k);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') walk.sprintKey = false;
    if (e.code === 'KeyC') { walk.crouchKey = false; walk.host.requestRender(); }
  };
  const clear = () => {
    walk.keys.clear();
    walk.sprintKey = false;
    walk.crouchKey = false;
    press = null;
  };
  const locked = () => document.pointerLockElement === canvas;

  const onDown = (e) => {
    if (!walk.active || walk.paused || e.pointerType === 'touch' || e.button !== 0 || locked()) return;
    press = { x: e.clientX, y: e.clientY, dragged: false };
  };
  const onMove = (e) => {
    if (!walk.active || e.pointerType === 'touch') return;
    if (locked()) {
      walk.look(e.movementX || 0, e.movementY || 0, LOCK_K * walk.settings.sens);
      return;
    }
    if (!press || !(e.buttons & 1)) return;
    if (!press.dragged && Math.hypot(e.clientX - press.x, e.clientY - press.y) < CLICK_PX) return;
    press.dragged = true;
    walk.look(e.movementX || 0, e.movementY || 0, DRAG_K * walk.settings.sens);
  };
  const onUp = (e) => {
    if (!press || e.button !== 0) return;
    const wasDrag = press.dragged;
    press = null;
    if (wasDrag || !walk.active || !canvas.requestPointerLock) return;
    try {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* drag-to-look still works */ }
  };
  const onLockChange = () => {
    const on = locked();
    if (!on) {
      walk.lockReleasedAt = performance.now();
      // Esc while the mouse is captured releases it: show the pause card (not after our own release for the settings popup)
      if (walk.active && !walk.quietUnlock) walk.pause();
    }
    walk.quietUnlock = false;
    walk.hud.root.classList.toggle('locked', on);
    walk.host.requestRender();
  };
  const onVisibility = () => { if (document.hidden) clear(); };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('pointerlockchange', onLockChange);
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  return function detach() {
    clear();
    if (locked()) document.exitPointerLock();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', clear);
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('pointerlockchange', onLockChange);
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    walk.hud.root.classList.remove('locked');
  };
}
