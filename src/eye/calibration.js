// Eye Aiming's calibration: from samples of the tracker's features taken while the player looked at
// known points on the screen, a mapping from the features to where on the screen they look. Points
// are shares of the view (0..1), so a mapping holds at any window size, though it's best used in the
// window it was made in.
//
// The gaze is worked out as eye angle plus head angle, so a head that moves or turns after
// calibration is followed rather than mistaken for the eyes moving:
//   1. The eyes: the iris's place across the eye and up / down (shares of the eye's width), from
//      where it sat on average during calibration, made an angle: the iris rides on a ball about
//      0.4 eye-widths in radius, so the sine of the angle is the offset × a gain (about 2.5).
//   2. That direction within the head, turned by the head's rotation (MediaPipe's pose).
//   3. A ray from the head's place along it, to where it meets the plane the camera sits in (z = 0):
//      a point in cm.
//   4. That point onto the screen: a plain affine fit (it takes in the screen's size, where the
//      camera is on it, and which way round the picture is).
// The eye's gain is chosen too, from a range, whichever guesses the points best (left out in turn);
// it matters only as far as the head moved while calibrating, and otherwise stays near the usual.

import { headZone } from './position.js';

export const MODEL_VERSION = 2;
const GAINS = [1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 4];
const USUAL_GAIN = 2.5;

/** The calibration's points, as shares of the view: a 3 × 3 grid near the edges, and four between. */
// the dots (shares of the window): the middle, then the corners, near the window's own, round it
export const CALIBRATION_POINTS = [
  [0.5, 0.5],
  [0.04, 0.06], [0.96, 0.06], [0.96, 0.94], [0.04, 0.94],
];

/** Solves A x = b (A n × n) by Gaussian elimination with partial pivoting. */
function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = M[r][c] / d;
      if (k) for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((row, i) => row[n] / (row[i] || 1e-12));
}

/**
 * The gaze as a ray, by the eyes' `center` and `gain` ([across, up]): { origin (the head's place,
 * cm), dir (unit), rotation (the head's 3 × 3, its axes as columns), eyeAngles: [a, b] }.
 */
export function gazeRay(features, center, gain) {
  const [ex, ey, r0, r1, r2, r3, r4, r5, r6, r7, r8, tx, ty, tz] = features;
  const clampSin = (v) => Math.max(-0.95, Math.min(0.95, v));
  const a = Math.asin(clampSin(gain[0] * (ex - center[0]))); // (toward the picture's right: the camera's +x)
  const b = Math.asin(clampSin(gain[1] * (ey - center[1]))); // (down in the picture: the camera's -y)
  // within the head: its forward is +z (toward the camera, when it faces it)
  const lx = Math.sin(a) * Math.cos(b);
  const ly = -Math.sin(b);
  const lz = Math.cos(a) * Math.cos(b);
  // turned by the head (the rotation's columns are its x, y and z axes)
  const dir = [r0 * lx + r3 * ly + r6 * lz, r1 * lx + r4 * ly + r7 * lz, r2 * lx + r5 * ly + r8 * lz];
  return { origin: [tx, ty, tz], dir, rotation: [r0, r1, r2, r3, r4, r5, r6, r7, r8], eyeAngles: [a, b] };
}

/** Where the gaze meets the camera's plane (cm), by the eyes' `center` and `gain`; null if it doesn't. */
export function planePoint(features, center, gain) {
  const { origin, dir } = gazeRay(features, center, gain);
  if (dir[2] <= 1e-3 || origin[2] >= 0) return null; // (looking away from the camera's plane)
  const t = -origin[2] / dir[2];
  return { x: origin[0] + dir[0] * t, y: origin[1] + dir[1] * t };
}

/** The affine fit from plane points to the screen, for `rows` ([{ p, x, y }]): { bx, by } (3 each). */
function fitAffine(rows) {
  const XtX = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const Xtx = [0, 0, 0];
  const Xty = [0, 0, 0];
  for (const { p, x, y } of rows) {
    const v = [1, p.x, p.y];
    for (let i = 0; i < 3; i++) {
      Xtx[i] += v[i] * x;
      Xty[i] += v[i] * y;
      for (let j = 0; j < 3; j++) XtX[i][j] += v[i] * v[j];
    }
  }
  for (let i = 1; i < 3; i++) XtX[i][i] += 1e-6 * rows.length; // (a whisker of ridge)
  return { bx: solve(XtX, Xtx), by: solve(XtX, Xty) };
}

export const onScreen = (fit, p) => ({ x: fit.bx[0] + fit.bx[1] * p.x + fit.bx[2] * p.y, y: fit.by[0] + fit.by[1] * p.x + fit.by[2] * p.y });

/**
 * The mapping from `samples` ([{ f: features, x, y }]): { version, center, gain, bx, by, head } (see
 * predictGaze), with `error`, how far off it is on average (a share of the view's width), and
 * `perPoint` ([{ x, y, gx, gy }]) to show it. Both are honest: each point is guessed by a mapping
 * made without it (left out in turn), so they say how it does on places it wasn't shown, as in play.
 */
export function fitCalibration(samples, aspect = 16 / 9) {
  const center = [0, 1].map((i) => samples.reduce((sum, s) => sum + s.f[i], 0) / samples.length);
  const keys = [...new Set(samples.map((s) => `${s.x},${s.y}`))];
  let best = null;
  for (const gx of GAINS)
    for (const gy of GAINS) {
      const gain = [gx, gy];
      const rows = samples.map((s) => ({ p: planePoint(s.f, center, gain), x: s.x, y: s.y, key: `${s.x},${s.y}` })).filter((r) => r.p);
      if (rows.length < samples.length * 0.8) continue;
      const perPoint = [];
      for (const key of keys) {
        const own = rows.filter((r) => r.key === key);
        if (!own.length) continue;
        const without = fitAffine(rows.filter((r) => r.key !== key));
        let sx = 0;
        let sy = 0;
        for (const r of own) {
          const g = onScreen(without, r.p);
          sx += g.x / own.length;
          sy += g.y / own.length;
        }
        perPoint.push({ x: own[0].x, y: own[0].y, gx: sx, gy: sy });
      }
      const error = perPoint.reduce((sum, p) => sum + Math.hypot(p.gx - p.x, (p.gy - p.y) / aspect), 0) / perPoint.length;
      // (held a little toward the usual gain: with the head still, every gain does about as well)
      const score = error + 0.002 * (Math.abs(gx - USUAL_GAIN) + Math.abs(gy - USUAL_GAIN));
      if (!best || score < best.score) best = { score, error, perPoint, gain, fit: fitAffine(rows) };
    }
  if (!best) throw new Error('The eyes were never seen looking toward the screen');
  // (and where the head was meanwhile: the place to come back to, and the zone it's good in)
  return { version: MODEL_VERSION, center, gain: best.gain, bx: best.fit.bx, by: best.fit.by, error: best.error, perPoint: best.perPoint, head: headZone(samples) };
}

/** Where `features` look, by `model`: { x, y }, shares of the view (may run past 0..1), or null. */
export function predictGaze(model, features) {
  const p = planePoint(features, model.center, model.gain);
  return p ? onScreen(model, p) : null;
}

/** Where the screen's share (u, v) lies on the camera's plane (cm), by `model`'s fit turned round; null if it can't be. */
export function screenToPlane(model, u, v) {
  const [c0, a, b] = model.bx;
  const [d0, c, d] = model.by;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  const du = u - c0;
  const dv = v - d0;
  return { x: (d * du - b * dv) / det, y: (-c * du + a * dv) / det };
}

/** Whether `model` is a calibration this version can use (older ones were made from other features). */
export const usableCalibration = (model) => model?.version === MODEL_VERSION;

/**
 * The gaze steadied, in two stages. A median of the last few frames (more with more smoothing)
 * throws out single bad frames, such as those as the lids close and open. Then the one-euro filter
 * (Casiez et al.): steady when the gaze rests, quick when it jumps. `smoothing` (0..0.95, Controls →
 * Eye Smoothing) lowers its resting cut-off and how much speed loosens it (the eyes' own jitter reads
 * as speed, so a fixed amount let it through however high Smoothing was). Frames just after a blink
 * are skipped (`blinked`), and a frame already filtered isn't filtered again.
 */
export class GazeFilter {
  constructor() {
    this.reset();
  }

  reset() {
    this.x = null;
    this.dx = { x: 0, y: 0 };
    this.t = 0;
    this.recent = [];
    this.blinkAt = -Infinity;
  }

  /** The eyes were closed at `time`: the next frames, while the lids open, are skipped. */
  blinked(time) {
    this.blinkAt = time;
    this.recent = [];
  }

  /** The steadied gaze ({ x, y }) for the guess `p` at `time` (ms), or null before any. */
  filter(p, time, smoothing) {
    if (time === this.t) return this.x && { ...this.x };
    if (time - this.blinkAt < 120) return this.x && { ...this.x };
    const n = 1 + 2 * Math.round(smoothing * 4); // (1 to 9 frames: at 30 fps, at most 0.15 s late)
    this.recent.push(p);
    while (this.recent.length > n) this.recent.shift();
    const median = (k) => {
      const v = this.recent.map((q) => q[k]).sort((a, b) => a - b);
      return v[(v.length - 1) >> 1];
    };
    const m = { x: median('x'), y: median('y') };
    if (!this.x) {
      this.x = m;
      this.t = time;
      return { ...m };
    }
    const dt = Math.max(1e-3, (time - this.t) / 1000);
    this.t = time;
    const loose = 1 - smoothing;
    const minCutoff = 3 * loose ** 2 + 0.05;
    const beta = 0.6 * loose;
    const alpha = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    const ad = alpha(1);
    for (const k of ['x', 'y']) {
      const d = (m[k] - this.x[k]) / dt;
      this.dx[k] += ad * (d - this.dx[k]);
    }
    const speed = Math.hypot(this.dx.x, this.dx.y);
    const a = alpha(minCutoff + beta * speed);
    this.x.x += a * (m.x - this.x.x);
    this.x.y += a * (m.y - this.x.y);
    return { ...this.x };
  }
}
