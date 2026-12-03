// Keyboard and pointer input. Held keys give steering and pedals; one-shot presses (start,
// restart, pause) are queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

const STEER_LEFT = new Set(['ArrowLeft', 'KeyA']);
const STEER_RIGHT = new Set(['ArrowRight', 'KeyD']);
const THROTTLE = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const HANDBRAKE = new Set(['Space']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);

export function createInput(target) {
  let left = false;
  let right = false;
  let throttle = false;
  let brake = false;
  let handbrake = false;
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (STEER_LEFT.has(event.code)) left = true;
    else if (STEER_RIGHT.has(event.code)) right = true;
    else if (THROTTLE.has(event.code)) throttle = true;
    else if (BRAKE.has(event.code)) brake = true;
    else if (HANDBRAKE.has(event.code)) handbrake = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (STEER_LEFT.has(event.code)) left = false;
    else if (STEER_RIGHT.has(event.code)) right = false;
    else if (THROTTLE.has(event.code)) throttle = false;
    else if (BRAKE.has(event.code)) brake = false;
    else if (HANDBRAKE.has(event.code)) handbrake = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    throttle = false;
    brake = false;
    handbrake = false;
  });
  target.addEventListener('pointerdown', () => {
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The driving state right now: steer -1..1, pedals as booleans. */
    driving() {
      return {
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        throttle,
        brake,
        handbrake,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
