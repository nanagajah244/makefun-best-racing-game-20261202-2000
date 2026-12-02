// Keyboard + mouse input for APEX MONSOON. Keyboard drives the car; the mouse
// clicks canvas buttons (menu, results). Keys are tracked as a live set so the
// main loop reads a fresh control state every frame.
export const ACTION_PAUSE = 'pause';
export const ACTION_RESTART = 'restart';
export const ACTION_MENU = 'menu';
export const ACTION_MUTE = 'mute';

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'drift',
  ShiftLeft: 'boost', ShiftRight: 'boost',
};

/** Live control state, updated by listeners. */
export function createInput(canvas) {
  const input = {
    keys: new Set(),
    mouse: { x: -1, y: -1, clicked: null },
    pressed: new Set(),
  };
  window.addEventListener('keydown', (e) => {
    if (KEYMAP[e.code]) e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    input.keys.add(e.code);
    if (e.code === 'KeyM') input.pressed.add('__mute');
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.code));
  window.addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.x = e.clientX - r.left;
    input.mouse.y = e.clientY - r.top;
  });
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.clicked = { x: e.clientX - r.left, y: e.clientY - r.top };
  });
  return input;
}

/** Read the player's driving controls from the live key set. */
export function readDriveInput(input) {
  const k = input.keys;
  const left = k.has('KeyA') || k.has('ArrowLeft');
  const right = k.has('KeyD') || k.has('ArrowRight');
  return {
    throttle: (k.has('KeyW') || k.has('ArrowUp')) ? 1 : 0,
    brake: (k.has('KeyS') || k.has('ArrowDown')) ? 1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    handbrake: k.has('Space'),
    boost: k.has('ShiftLeft') || k.has('ShiftRight'),
  };
}

/** One-shot actions consumed by the main loop (pause, restart, mute, menu). */
export function readActions(input) {
  const actions = [];
  if (input.pressed.has('KeyP')) actions.push(ACTION_PAUSE);
  if (input.pressed.has('KeyR')) actions.push(ACTION_RESTART);
  if (input.pressed.has('Escape')) actions.push(ACTION_MENU);
  if (input.pressed.has('__mute')) actions.push(ACTION_MUTE);
  input.pressed.clear();
  return actions;
}
