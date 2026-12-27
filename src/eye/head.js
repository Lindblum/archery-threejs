// Controls → Head Tracking: the in-game camera follows the head. The Camera's face tracker
// (tracker.js) gives the head's place each frame (cm from the camera); this keeps a home place (the
// calibration's, else the first face seen; R3 / the right button makes it where the head is now) and
// gives how far the head is from it, steadied, in the view's terms: x right, y up, z back (away from
// the screen), in cm, with the home distance from the screen. Move: the game moves its camera by
// that. Window: it also skews the view's frustum so the screen's edges stay put, as a window
// frame's would (Game.js: applyHead).
//
// Calibrate Head Tracking (HeadWizard.jsx) finds home, which way the tracker's axes really go (the
// signs: a lean left must read as left) and how far the player leans each way (the reach, told in the
// result; it doesn't limit the camera). Kept per camera.
//
// The tracker's space (position.js): x to the player's left, y up, z toward the player (negative).

import { FARTHEST, NEAREST, headPlace } from './position.js';

// (a face lost, out of the picture: its last place is held till it's back)
// the tracker's jitter (a few mm, more in depth) let through only past this much, so a still head
// holds the view still; twice as much with the bow drawn, where the aim shows the least shake
const BACKLASH = { x: 0.5, y: 0.5, z: 1.2 }; // cm
const GLIDE_S = 0.035; // the 30 Hz camera's steps glided over at the game's frame rate
// Tracking Smoothing (0..0.95; 0: only the steadying above and the filters' own): a median of more
// frames (single bad ones thrown out), the filters' cut-offs lowered, at rest and as speed loosens
// them (the jitter itself reads as speed), and a longer glide
const MEDIAN_MORE = 2; // frames either side, at most
const GLIDE_MORE_S = 0.1;
const MIN_CUTOFF = 0.5; // Hz
const BETA = 0.06;
const REACH = 60; // cm: the most the head is taken to move across or up

const CAL_KEY = 'archery.headCalibration';
/** The tracker's axes as the view's, before any calibration: x to the player's left, z toward them. */
export const DEFAULT_SIGNS = Object.freeze({ x: -1, y: 1, z: -1 });

/**
 * `camera`'s Head Tracking calibration, or null: { home: [x, y, z] (tracker's space, cm), signs:
 * { x, y, z } (±1, tracker's to the view's), reach: { left, right, up, down, in, out } (cm), fov, at }.
 */
export function loadHeadCalibration(camera) {
  try {
    return (camera && JSON.parse(localStorage.getItem(CAL_KEY))?.[camera]) || null;
  } catch {
    return null;
  }
}

export function saveHeadCalibration(camera, cal) {
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem(CAL_KEY)) ?? {};
  } catch {}
  localStorage.setItem(CAL_KEY, JSON.stringify({ ...all, [camera]: cal }));
}

/**
 * The head's offset from `home` (tracker's space) in the view's terms (x right, y up, z back), by
 * `signs`; `turn` (display.js's cameraTurn, or null) turns it to the display's axes first.
 */
export function viewOffset(place, home, signs = DEFAULT_SIGNS, turn = null) {
  let v = [place[0] - home[0], place[1] - home[1], place[2] - home[2]];
  if (turn) v = turn.toDisplay(v);
  return { x: signs.x * v[0], y: signs.y * v[1], z: signs.z * v[2] };
}

/** "4 cm right, 2 cm up, 10 cm in": a view offset in words (moves under 1 cm left out). */
export function offsetText(o) {
  const part = (v, pos, neg) => (Math.abs(v) < 1 ? null : `${Math.round(Math.abs(v))} cm ${v > 0 ? pos : neg}`);
  return [part(o.x, 'right', 'left'), part(o.y, 'up', 'down'), part(o.z, 'back', 'in')].filter(Boolean).join(', ') || 'at home';
}

/** The 1€ filter (Casiez et al.): steady when still, quick when moving. */
class OneEuro {
  constructor(minCutoff = MIN_CUTOFF, beta = BETA, dCutoff = 1) {
    Object.assign(this, { minCutoff, beta, dCutoff });
    this.reset();
  }

  reset() {
    this.x = null;
    this.dx = 0;
    this.t = 0;
  }

  static alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(x, t) {
    if (this.x == null) {
      this.x = x;
      this.t = t;
      return x;
    }
    const dt = Math.max(1e-3, t - this.t);
    this.t = t;
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (x - this.x);
    return this.x;
  }
}

export class HeadWindow {
  constructor() {
    this.filters = [new OneEuro(), new OneEuro(), new OneEuro()];
    this.cal = null;
    this.smoothing = 0;
    this.recent = []; // (the last raw places, for the median)
    this.turn = null; // (the camera's turn against the display: display.js's cameraTurn)
    this.reset();
  }

  /** A calibration (loadHeadCalibration), or null: its home is home again. */
  setCalibration(cal) {
    this.cal = cal;
    this.reset();
  }

  /** Tracking Smoothing: `s`, 0..0.95. */
  setSmoothing(s) {
    this.smoothing = s;
    for (const f of this.filters) {
      f.minCutoff = MIN_CUTOFF * (1 - 0.6 * s);
      f.beta = BETA * (1 - s);
    }
  }

  /** `raw` ([x, y, z] cm) at `t` (s), steadied. */
  steady(raw, t) {
    this.recent.push(raw);
    const n = 1 + 2 * Math.round(this.smoothing * MEDIAN_MORE);
    while (this.recent.length > n) this.recent.shift();
    return raw.map((_, i) => {
      const v = this.recent.map((p) => p[i]).sort((a, b) => a - b);
      return this.filters[i].filter(v[(v.length - 1) >> 1], t);
    });
  }

  /** Forgets the home and the head (Head Tracking turned off: on again, the head's place then is home). */
  reset() {
    this.home = null;
    this.wantHome = false;
    this.place = null; // the last steadied place (tracker's space)
    this.seenAt = 0; // (performance.now() s of the last face)
    this.lastTime = -1;
    this.shown = { x: 0, y: 0, z: 0 };
    this.held = { x: 0, y: 0, z: 0 }; // (the target past the backlash)
    this.recent = [];
    this.filters.forEach((f) => f.reset());
  }

  /** R3 / the right button: where the head is next becomes home. */
  recenter() {
    this.wantHome = true;
  }

  /**
   * `latest`: the tracker's frame (or null); `now` in seconds; `dt` the game's step; `drawn`, the bow
   * drawn (more jitter held back). The head's offset from home, { x, y, z, d (home's distance from
   * the screen, cm) }, or null with no home yet.
   */
  update(latest, now, dt, drawn = false) {
    if (latest?.face && latest.features && latest.time !== this.lastTime) {
      this.lastTime = latest.time;
      const t = latest.time / 1000;
      const raw = headPlace(latest.features);
      if (raw.every(Number.isFinite) && raw[2] < -5) {
        this.place = this.steady(raw, t);
        this.seenAt = now;
        if (!this.home || this.wantHome) {
          this.home = !this.wantHome && this.cal?.home ? [...this.cal.home] : [...this.place];
          this.wantHome = false;
          this.shown = { x: 0, y: 0, z: 0 };
          this.held = { x: 0, y: 0, z: 0 };
        }
      }
    }
    if (!this.home) return null;
    const homeD = this.turn ? this.turn.toDisplay(this.home) : this.home; // (in the display's axes)
    const d = -homeD[2];
    let target = { x: 0, y: 0, z: 0 };
    if (this.place) {
      const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
      const o = viewOffset(this.place, this.home, this.cal?.signs, this.turn);
      // (in and back: over the tracker's whole range, and never up to the screen itself)
      const near = Math.max(-0.7 * d, Math.min(0, NEAREST - d));
      const far = Math.max(0, FARTHEST - d);
      target = { x: clamp(o.x, -REACH, REACH), y: clamp(o.y, -REACH, REACH), z: clamp(o.z, near, far) };
    }
    const held = this.held;
    for (const k of ['x', 'y', 'z']) {
      const b = BACKLASH[k] * (drawn ? 2 : 1);
      if (target[k] - held[k] > b) held[k] = target[k] - b;
      else if (held[k] - target[k] > b) held[k] = target[k] + b;
    }
    const a = 1 - Math.exp(-dt / (GLIDE_S + GLIDE_MORE_S * this.smoothing));
    const s = this.shown;
    s.x += (held.x - s.x) * a;
    s.y += (held.y - s.y) * a;
    s.z += (held.z - s.z) * a;
    return { x: s.x, y: s.y, z: s.z, d, home: homeD };
  }
}

/**
 * Window's view, as a real window's: the browser's part of the display (`display`, display.js: its
 * size in cm and the camera's place on it; the browser's share and place, viewportRect) seen from home,
 * `d` cm from the display. { tanX, tanY }: its half-angle tangents (across by `aspect`, the picture's,
 * so its pixels stay square); { cx, cy }: the tangents of its middle off home's straight-ahead (x
 * right, y up), from `home` (in the display's axes about the camera, cm: x to the player's left), 0
 * without one.
 */
export function windowTangents(display, d, aspect, home = null) {
  const v = viewportRect();
  const dd = Math.max(10, d);
  const tanY = (display.height * v.h) / 2 / dd;
  let cx = 0;
  let cy = 0;
  if (home) {
    // (the browser's middle on the display: display.js's displayPlane)
    const bx = display.cameraX - (v.x + v.w / 2 - 0.5) * display.width;
    const by = -display.cameraY - (v.y + v.h / 2) * display.height;
    cx = -(bx - home[0]) / dd;
    cy = (by - home[1]) / dd;
  }
  return { tanX: tanY * aspect, tanY, cx, cy };
}

/**
 * The frustum of a window: the screen `d` cm before the home eye, as wide as `tanX` / `tanY` (the
 * view's half-angle tangents) make it there, its middle off straight ahead by the tangents `cx`, `cy`,
 * seen from the eye at (`x`, `y`, `z`) cm from home. Sets `camera`'s projection to it.
 */
export function windowProjection(camera, tanX, tanY, d, x, y, z, cx = 0, cy = 0) {
  const n = camera.near;
  const dist = Math.max(0.15 * d, d + z);
  const k = n / dist;
  camera.projectionMatrix.makePerspective((d * (cx - tanX) - x) * k, (d * (cx + tanX) - x) * k, (d * (cy + tanY) - y) * k, (d * (cy - tanY) - y) * k, n, camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

/**
 * Where the page (the game's picture) sits on the display, as shares of it from its top left:
 * { x, y, w, h } (0..1), with what it's from: { px: [w, h] (the page), screen: [w, h] }, both in the
 * display's own pixels. The browser gives the page's and the screen's sizes in the same CSS pixels
 * (both scaled by Windows' display scaling and the page zoom, which can change as the window does),
 * so their ratio is the share whatever the scale; × devicePixelRatio, real pixels. Its place: from the
 * window's, the browser's frame round the page taken as even at the sides and bottom (the rest on top).
 */
export function viewportRect() {
  const sw = screen.width || innerWidth;
  const sh = screen.height || innerHeight;
  const pw = Math.min(sw, innerWidth);
  const ph = Math.min(sh, innerHeight);
  const side = Math.max(0, (outerWidth - pw) / 2);
  const left = screenX - (screen.availLeft ?? 0) + side;
  const top = screenY - (screen.availTop ?? 0) + Math.max(0, outerHeight - ph - side);
  const w = Math.min(1, pw / sw);
  const h = Math.min(1, ph / sh);
  // (where it sits: where it's been dragged on the maps, if it has, as the browser can't be sure;
  // else the window's place, as it reports it)
  const placed = browserPlace();
  const x = Math.min(1 - w, Math.max(0, placed ? placed.x : left / sw));
  const y = Math.min(1 - h, Math.max(0, placed ? placed.y : top / sh));
  const r = devicePixelRatio || 1;
  return { x, y, w, h, px: [Math.round(pw * r), Math.round(ph * r)], screen: [Math.round(sw * r), Math.round(sh * r)], placed: Boolean(placed) };
}

const BROWSER_KEY = 'archery.browserPlace';

/** Where the browser's been dragged on the display ({ x, y }: its top left, shares of the display), or null. */
export function browserPlace() {
  try {
    const p = JSON.parse(localStorage.getItem(BROWSER_KEY));
    return Number.isFinite(p?.x) && Number.isFinite(p?.y) ? p : null;
  } catch {
    return null;
  }
}

/** Keeps the browser's place on the display (shares, its top left); null forgets it (the window's own again). */
export function setBrowserPlace(p) {
  if (p) localStorage.setItem(BROWSER_KEY, JSON.stringify({ x: p.x, y: p.y }));
  else localStorage.removeItem(BROWSER_KEY);
}

/** viewportRect's in words, for the maps: "Browser: 1600 × 900 of 1920 × 1080" (the display's pixels). */
export const browserLabel = (v) => `Browser: ${v.px[0]} × ${v.px[1]} of ${v.screen[0]} × ${v.screen[1]}`;
