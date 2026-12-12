// Keyboard and mouse input for Emberlight Maze.
// One clear job: turn raw DOM events into the game's own vocabulary — a
// held direction, a pressed action, a clicked cell — and nothing else.
// The game never touches `window` events directly.
export const ACTION = {
  UP: 'up',
  DOWN: 'down',
  LEFT: 'left',
  RIGHT: 'right',
  ECHO: 'echo',
  PAUSE: 'pause',
  MAP: 'map',
  CONFIRM: 'confirm',
  RESTART: 'restart',
  MUTE: 'mute',
};

const KEY_BINDINGS = {
  ArrowUp: ACTION.UP,
  KeyW: ACTION.UP,
  ArrowDown: ACTION.DOWN,
  KeyS: ACTION.DOWN,
  ArrowLeft: ACTION.LEFT,
  KeyA: ACTION.LEFT,
  ArrowRight: ACTION.RIGHT,
  KeyD: ACTION.RIGHT,
  Space: ACTION.ECHO,
  KeyP: ACTION.PAUSE,
  Escape: ACTION.PAUSE,
  KeyM: ACTION.MAP,
  Enter: ACTION.CONFIRM,
  KeyR: ACTION.RESTART,
  KeyU: ACTION.MUTE,
};

const DIRECTION_VECTORS = {
  [ACTION.UP]: { dx: 0, dy: -1 },
  [ACTION.DOWN]: { dx: 0, dy: 1 },
  [ACTION.LEFT]: { dx: -1, dy: 0 },
  [ACTION.RIGHT]: { dx: 1, dy: 0 },
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.pressed = [];
    this.clicks = [];
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('mousedown', this.onMouseDown);
  }

  onKeyDown(event) {
    const action = KEY_BINDINGS[event.code];
    if (!action) return;
    if (action === ACTION.UP || action === ACTION.DOWN || action === ACTION.LEFT || action === ACTION.RIGHT || action === ACTION.ECHO) {
      event.preventDefault();
    }
    if (!event.repeat) {
      this.pressed.push(action);
      this.held.add(action);
    }
  }

  onKeyUp(event) {
    const action = KEY_BINDINGS[event.code];
    if (action) this.held.delete(action);
  }

  onMouseDown(event) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    this.clicks.push({
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    });
  }

  /** The direction currently held, or null. Last pressed wins on ties. */
  heldDirection() {
    for (let i = this.pressed.length - 1; i >= 0; i -= 1) {
      const action = this.pressed[i];
      if (DIRECTION_VECTORS[action]) return DIRECTION_VECTORS[action];
    }
    for (const action of this.held) {
      if (DIRECTION_VECTORS[action]) return DIRECTION_VECTORS[action];
    }
    return null;
  }

  /** All actions pressed since the last drain, in order. */
  drainPressed() {
    const out = this.pressed;
    this.pressed = [];
    return out;
  }

  /** All canvas clicks since the last drain, in order. */
  drainClicks() {
    const out = this.clicks;
    this.clicks = [];
    return out;
  }

  /** Queue a direction programmatically (used by the screenshot autopilot). */
  pressDirection(dx, dy) {
    const action = Object.keys(DIRECTION_VECTORS).find((a) => DIRECTION_VECTORS[a].dx === dx && DIRECTION_VECTORS[a].dy === dy);
    if (action) {
      this.pressed.push(action);
      this.held.add(action);
    }
  }

  releaseAllDirections() {
    for (const action of [ACTION.UP, ACTION.DOWN, ACTION.LEFT, ACTION.RIGHT]) this.held.delete(action);
  }
}
