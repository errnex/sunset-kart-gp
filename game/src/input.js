// Keyboard + touch input. Actions are edge-triggered bit flags.
export const ACT = { CONFIRM: 1, PAUSE: 2, RESTART: 4, MUTE: 8, LEFT: 16, RIGHT: 32, UP: 64, DOWN: 128, BACK: 256 };

export function createInput(canvas, touchRoot) {
  const keys = new Set();
  let actions = 0;
  const touch = { steer: 0, gas: false, brake: false, drift: false, itemEdge: false };

  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake',
    ShiftLeft: 'drift', ShiftRight: 'drift', KeyX: 'drift',
    Space: 'item', KeyE: 'item', KeyF: 'item',
  };
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    const k = KEYMAP[e.code];
    if (k) keys.add(k);
    if (e.code === 'Enter' || e.code === 'Space') actions |= ACT.CONFIRM;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= ACT.PAUSE;
    if (e.code === 'KeyR') actions |= ACT.RESTART;
    if (e.code === 'KeyM') actions |= ACT.MUTE;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') actions |= ACT.LEFT;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') actions |= ACT.RIGHT;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') actions |= ACT.UP;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') actions |= ACT.DOWN;
    if (e.code === 'Backspace') actions |= ACT.BACK;
  });
  window.addEventListener('keyup', (e) => {
    const k = KEYMAP[e.code];
    if (k) keys.delete(k);
  });
  window.addEventListener('blur', () => keys.clear());

  let itemWasDown = false;
  canvas.addEventListener('pointerdown', () => { actions |= ACT.CONFIRM; });

  // Touch buttons (DOM, only shown on touch devices by main.js).
  if (touchRoot) {
    const bind = (id, on, off) => {
      const el = touchRoot.querySelector(`[data-btn="${id}"]`);
      if (!el) return;
      const start = (e) => { e.preventDefault(); el.classList.add('on'); on(); };
      const end = (e) => { e.preventDefault(); el.classList.remove('on'); if (off) off(); };
      el.addEventListener('pointerdown', start);
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('pointerleave', end);
    };
    bind('left', () => { touch.steer = -1; }, () => { if (touch.steer < 0) touch.steer = 0; });
    bind('right', () => { touch.steer = 1; }, () => { if (touch.steer > 0) touch.steer = 0; });
    bind('gas', () => { touch.gas = true; }, () => { touch.gas = false; });
    bind('brake', () => { touch.brake = true; }, () => { touch.brake = false; });
    bind('drift', () => { touch.drift = true; }, () => { touch.drift = false; });
    bind('item', () => { touch.itemEdge = true; actions |= ACT.CONFIRM; });
  }

  return {
    read() {
      const steer = (keys.has('left') ? -1 : 0) + (keys.has('right') ? 1 : 0) + touch.steer;
      const itemDown = keys.has('item');
      const item = (itemDown && !itemWasDown) || touch.itemEdge;
      itemWasDown = itemDown;
      touch.itemEdge = false;
      return {
        steer: Math.max(-1, Math.min(1, steer)),
        gas: keys.has('gas') || touch.gas,
        brake: keys.has('brake') || touch.brake,
        drift: keys.has('drift') || touch.drift,
        item,
      };
    },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
