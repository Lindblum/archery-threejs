// The player's inputs, gathered each frame into one intent (see read): the keys and the mouse
// (its moves while the pointer is locked to the view), and the gamepad chosen in Controls →
// Gamepad. While Options is open, the gamepad steps through it instead (as earth-threejs's:
// the D-pad or a stick steps, A presses, B goes back, Start opens and closes it); while a card is
// up (a round's result), the D-pad and the sticks step through its buttons, A presses the one lit, B and
// X are Practice (cardNav).
//
// Bow controls:
//   Mouse: hold the left button to raise the bow and pull back; let go to loose. The right button
//     lets the bow down (no shot) until the left is let go.
//   Touch: as the mouse: press to raise the bow and pull back, drag to turn, lift to loose. Two
//     fingers turn without drawing (and let a drawn bow down); a quick tap walks to where it points.
//   Gamepad: hold L2 to raise the bow; with it up, hold R2 to pull back; let go of R2 to loose.
//     Let go of L2 first and the bow comes down, no shot.

import { MENU_TOGGLE, menuNav, menuPointer } from '../menu.js';

const DEAD = 0.15;
const STEP_AT = 0.6;
const REPEAT_DELAY = 0.4;
const REPEAT_EVERY = 0.11;

// standard mapping
const A = 0;
const B = 1;
const X = 2;
const LB = 4;
const RB = 5;
const L2 = 6;
const R2 = 7;
const START = 9;
const L3 = 10;
const R3 = 11;
const UP = 12;
const DOWN = 13;
const LEFT = 14;
const RIGHT = 15;

const MOUSE_DEG_PER_PX = 0.11;
const TAP_MS = 300; // a touch lifted this soon…
const TAP_PX = 12; // …having moved no farther is a tap (walk there), not a draw
const STICK_YAW_DPS = 200;
const STICK_PITCH_DPS = 130;

/** What a card shows does on the pad's A / B (set by App.jsx while a card is up). */
export const cardNav = { act: null, primary: null, secondary: null, tertiary: null, prev: null, next: null };

const live = (v) => (Math.abs(v) < DEAD ? 0 : (Math.sign(v) * (Math.abs(v) - DEAD)) / (1 - DEAD));

export class Input {
  constructor(element) {
    this.element = element;
    this.keys = new Set();
    this.mouse = { dx: 0, dy: 0, left: false, blocked: false };
    // touches on the view: { at (id → last { x, y }), draw (one finger down), two (a second came:
    // turning only, till all are lifted), start, startAt, moved, tap (a tap's { x, y }, read once),
    // letDown (a tap or a second finger: the bow down, no shot, once) }
    this.touch = { at: new Map(), draw: false, two: false, start: null, startAt: 0, moved: 0, tap: null, letDown: false };
    this.padWas = [];
    this.held = {};
    this.padId = 'auto';
    this.pad = null;
    this.onKey = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      if (e.type === 'keydown') {
        if (menuNav.open && menuPointer.over && /^(Key[WASD]|Arrow)/.test(e.code)) return; // (they work the menu)
        this.keys.add(e.code);
      } else this.keys.delete(e.code);
    };
    this.onBlur = () => {
      this.keys.clear();
      this.mouse.left = false;
    };
    this.onMove = (e) => {
      if (document.pointerLockElement !== element) return;
      // (a big jump is the browser's glitch when the lock starts: dropped)
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouse.dx += e.movementX;
      this.mouse.dy += e.movementY;
    };
    this.onDown = (e) => {
      if (document.pointerLockElement !== element) return;
      if (e.button === 0) {
        this.mouse.left = true;
        this.mouse.blocked = false;
      }
      if (e.button === 2 && this.mouse.left) this.mouse.blocked = true;
      else if (e.button === 2) this.mouse.recenter = true; // (not drawing: recentre Gyro / Head Turning)
    };
    this.onUp = (e) => {
      if (e.button === 0) {
        this.mouse.left = false;
        this.mouse.blocked = false;
      }
    };
    this.onLock = () => {
      if (document.pointerLockElement !== element) this.mouse.left = false;
    };
    this.onTouchDown = (e) => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault();
      element.setPointerCapture?.(e.pointerId);
      const t = this.touch;
      t.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (t.at.size === 1) {
        t.draw = true;
        t.two = false;
        t.start = { x: e.clientX, y: e.clientY };
        t.startAt = performance.now();
        t.moved = 0;
      } else {
        t.two = true;
        t.letDown = true;
      }
    };
    this.onTouchMove = (e) => {
      const t = this.touch;
      const was = e.pointerType === 'touch' && t.at.get(e.pointerId);
      if (!was) return;
      const dx = e.clientX - was.x;
      const dy = e.clientY - was.y;
      t.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      t.moved += Math.abs(dx) + Math.abs(dy);
      // (one finger, as the mouse; two, their average)
      const share = t.two ? 1 / Math.max(2, t.at.size) : 1;
      this.mouse.dx += dx * share;
      this.mouse.dy += dy * share;
    };
    this.onTouchUp = (e) => {
      const t = this.touch;
      if (e.pointerType !== 'touch' || !t.at.has(e.pointerId)) return;
      t.at.delete(e.pointerId);
      if (t.at.size) return;
      if (!t.two && e.type === 'pointerup' && t.moved < TAP_PX && performance.now() - t.startAt < TAP_MS) {
        t.tap = { x: e.clientX, y: e.clientY };
        t.letDown = true;
      }
      if (e.type === 'pointercancel') t.letDown = true;
      t.draw = t.two = false;
    };
    this.noMenu = (e) => e.preventDefault();
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('mousemove', this.onMove);
    document.addEventListener('mousedown', this.onDown);
    document.addEventListener('mouseup', this.onUp);
    document.addEventListener('pointerlockchange', this.onLock);
    element.addEventListener('contextmenu', this.noMenu);
    element.addEventListener('pointerdown', this.onTouchDown);
    element.addEventListener('pointermove', this.onTouchMove);
    element.addEventListener('pointerup', this.onTouchUp);
    element.addEventListener('pointercancel', this.onTouchUp);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('mousemove', this.onMove);
    document.removeEventListener('mousedown', this.onDown);
    document.removeEventListener('mouseup', this.onUp);
    document.removeEventListener('pointerlockchange', this.onLock);
    this.element.removeEventListener('contextmenu', this.noMenu);
    this.element.removeEventListener('pointerdown', this.onTouchDown);
    this.element.removeEventListener('pointermove', this.onTouchMove);
    this.element.removeEventListener('pointerup', this.onTouchUp);
    this.element.removeEventListener('pointercancel', this.onTouchUp);
  }

  get locked() {
    return document.pointerLockElement === this.element;
  }

  lock() {
    if (this.locked) return;
    try {
      const p = this.element.requestPointerLock?.({ unadjustedMovement: true });
      p?.catch?.(() => this.element.requestPointerLock?.()?.catch?.(() => {}));
    } catch {
      // (not allowed now: the next click on the view will)
    }
  }

  unlock() {
    if (this.locked) document.exitPointerLock();
  }

  /** The pad to read: the one chosen (by its id), or the first connected (a standard one first). */
  findPad() {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
    if (this.padId !== 'auto') return pads.find((p) => p.id === this.padId) ?? null;
    return pads.find((p) => p.mapping === 'standard') ?? pads[0] ?? null;
  }

  /** A buzz on the pad: `strong` and `weak` 0..1, for `ms`. */
  rumble(strong, weak, ms) {
    const act = this.pad?.vibrationActuator;
    if (!act || (strong <= 0 && weak <= 0)) return;
    act.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch?.(() => {});
  }

  /**
   * This frame's intent (`dt` s): { move: { x (right), y (forward) }, run, look: { yaw, pitch }
   * (degrees, + left / up; the mouse's and the right stick's), draw (the bow wanted up), pull
   * (pulling back), source ('mouse' | 'pad': whose draw it is), pad (the pad read, or null) }.
   * `opts`: { sensitivity, invertY, drawn (the bow is up: finer turning), zoom (field of view now
   * / as usual) }.
   */
  read(dt, opts) {
    const pad = this.findPad();
    this.pad = pad;
    const k = this.keys;
    const t = this.touch;
    const touchDraw = t.draw && !t.two;
    const intent = {
      move: { x: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), y: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) },
      run: k.has('ShiftLeft') || k.has('ShiftRight'),
      look: { yaw: 0, pitch: 0 },
      draw: (this.mouse.left && !this.mouse.blocked) || touchDraw,
      pull: (this.mouse.left && !this.mouse.blocked) || touchDraw,
      cancel: this.mouse.blocked || t.letDown, // (the right button, a tap or a second finger: let down, no shot)
      tap: t.tap, // (a tap on the view: { x, y } in the page, to walk to)
      recenter: Boolean(this.mouse.recenter), // (the right button, not drawing; or R3)
      source: 'mouse',
      pad,
    };
    const invert = opts.invertY ? -1 : 1;
    const mouseScale = MOUSE_DEG_PER_PX * opts.sensitivity * opts.zoom;
    intent.look.yaw -= this.mouse.dx * mouseScale;
    intent.look.pitch -= this.mouse.dy * mouseScale * invert;
    this.mouse.dx = this.mouse.dy = 0;
    this.mouse.recenter = false;
    t.tap = null;
    t.letDown = false;
    if (!pad) {
      this.padWas = [];
      return intent;
    }
    const pressed = pad.buttons.map((b) => b.pressed);
    const before = this.padWas;
    const down = (i) => pressed[i] && !before[i];
    this.padWas = pressed;
    if (down(START)) menuNav.select?.(MENU_TOGGLE);
    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
    if (menuNav.open) {
      if (down(A)) menuNav.act?.('press');
      if (down(B)) menuNav.act?.('back', { exit: true });
      this.steps(menuNav.act, pad, pressed, dt);
      return intent;
    }
    if (cardNav.act) {
      if (down(A) && !cardNav.act('press')) cardNav.primary?.();
      if (down(B)) cardNav.secondary?.();
      if (down(X)) cardNav.tertiary?.();
      // (a stick still held from the round steps nothing till it's let go)
      if (this.cardReady) this.steps(cardNav.act, pad, pressed, dt);
      else this.cardReady = !Object.values(this.directions(pad, pressed)).some(Boolean);
      return intent;
    }
    this.cardReady = false;
    this.releaseSteps();
    if (down(A)) cardNav.primary?.();
    if (down(B)) cardNav.secondary?.();
    if (down(X)) cardNav.tertiary?.();
    if (down(LB)) cardNav.prev?.();
    if (down(RB)) cardNav.next?.();
    const mx = live(lx);
    const my = -live(ly);
    if (mx || my) {
      intent.move.x = mx;
      intent.move.y = my;
    }
    // L3 pressed in: run, until the stick comes back to the middle
    if (down(L3)) this.padRun = true;
    if (!mx && !my) this.padRun = false;
    if (this.padRun || pressed[L3]) intent.run = true;
    if (down(R3)) intent.recenter = true;
    // the right stick: a curve, for fine aim near the middle; slower with the bow up
    const curve = (v) => Math.sign(v) * Math.abs(v) ** 1.8;
    const slow = opts.drawn ? 0.45 : 1;
    intent.look.yaw -= curve(live(rx)) * STICK_YAW_DPS * opts.sensitivity * slow * dt;
    intent.look.pitch -= curve(live(ry)) * STICK_PITCH_DPS * opts.sensitivity * slow * dt * invert;
    const l2 = (pad.buttons[L2]?.value ?? 0) > 0.3 || pad.buttons[L2]?.pressed;
    const r2 = (pad.buttons[R2]?.value ?? 0) > 0.3 || pad.buttons[R2]?.pressed;
    if (l2 || !intent.draw) {
      // (the pad's draw, unless the mouse is holding one)
      if (l2 || this.padDrawing) {
        intent.draw = l2;
        intent.pull = l2 && r2;
        intent.source = 'pad';
      }
    }
    this.padDrawing = l2;
    return intent;
  }

  /** Which ways the D-pad and the sticks are pushed: { up, down, left, right }. */
  directions(pad, pressed) {
    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
    const stick = (x, y) => (Math.max(Math.abs(x), Math.abs(y)) < STEP_AT ? null : Math.abs(y) >= Math.abs(x) ? (y < 0 ? 'up' : 'down') : x < 0 ? 'left' : 'right');
    const sticks = [stick(lx, ly), stick(rx, ry)];
    const on = (button, dir) => Boolean(pressed[button]) || sticks.includes(dir);
    return { up: on(UP, 'up'), down: on(DOWN, 'down'), left: on(LEFT, 'left'), right: on(RIGHT, 'right') };
  }

  /** The D-pad and the sticks step through Options or the result card (`act`: menuNav's or cardNav's), repeating while held. */
  steps(act, pad, pressed, dt) {
    for (const [dir, on] of Object.entries(this.directions(pad, pressed))) {
      if (!on) {
        if (this.held[dir] != null) act?.(dir, { release: true });
        delete this.held[dir];
        continue;
      }
      if (this.held[dir] == null) {
        this.held[dir] = 0;
        act?.(dir);
        continue;
      }
      const was = this.held[dir];
      this.held[dir] += dt;
      const n = (t) => (t < REPEAT_DELAY ? 0 : Math.floor((t - REPEAT_DELAY) / REPEAT_EVERY) + 1);
      if (n(this.held[dir]) > n(was)) act?.(dir, { repeat: true });
    }
  }

  releaseSteps() {
    for (const dir of Object.keys(this.held)) {
      menuNav.act?.(dir, { release: true });
      delete this.held[dir];
    }
  }
}
