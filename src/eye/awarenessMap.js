// The calibration's 3D awareness map: a wireframe of what Eye Aim believes about the room, drawn
// on a 2D canvas, turned by the player (a drag, or the right stick). In the camera's own space
// (cm; the camera at the origin looking along -z, y up, as MediaPipe's pose is given):
//   - the screen: the rectangle the calibration's fit puts the view's corners at, on the camera's
//     plane (z = 0); before a calibration, a guess (a 52 × 29 cm screen under the camera);
//   - the camera: a small box, and its view as a frustum;
//   - the head: an oval (three rings) at its place, turned by its pose;
//   - the eyes: a ring each, the pupil where the gaze points, and a sight line from each to where
//     the gaze meets the screen's plane, with that point marked (and, on the screen, the view's
//     place it maps to: the two agree when the screen's rectangle is the fit's).

import { gazeRay, screenToPlane } from './calibration.js';

const DEFAULT_GAIN = [2.5, 2.5];
const DEFAULT_CENTER = [0.5, 0.02];
// (the guessed screen: the view's share u, v to the plane; the camera on its top edge's middle)
const GUESS = { w: 52, h: 29 };
const guessPlane = (u, v) => ({ x: -(u - 0.5) * GUESS.w, y: -1 - v * GUESS.h });
// where the eyes sit in the head (cm, the head's own axes: x across, y up, z forward), and their size
const EYE_AT = [[-3.2, 3.2, 4], [3.2, 3.2, 4]];
const EYE_R = 1.2;
const HEAD = [7.5, 10.5, 9]; // (the oval's half-sizes)
const CAMERA_FOV = [62, 38]; // degrees across, up and down (a typical webcam's)

/** The view the map is seen from: turned by `yaw` and `pitch` (radians), dragged or stuck. */
export const defaultMapView = () => ({ yaw: 0.55, pitch: 0.45 });

/**
 * Draws the map onto `canvas` (sized to its box). `latest`: the tracker's last frame ({ face,
 * features }); `model`: a calibration or null (a guessed screen, the usual eye gain); `view`: { yaw, pitch }.
 */
export function drawAwarenessMap(canvas, latest, model, view) {
  if (!canvas) return;
  const r = devicePixelRatio;
  const w = (canvas.width = Math.round(canvas.clientWidth * r));
  const h = (canvas.height = Math.round(canvas.clientHeight * r));
  const g = canvas.getContext('2d');
  g.fillStyle = '#05070d';
  g.fillRect(0, 0, w, h);

  const plane = model ? (u, v) => screenToPlane(model, u, v) ?? guessPlane(u, v) : guessPlane;
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => plane(u, v));
  const screen = corners.map((p) => [p.x, p.y, 0]);
  const ray = latest?.face ? gazeRay(latest.features, model?.center ?? DEFAULT_CENTER, model?.gain ?? DEFAULT_GAIN) : null;

  // the map's middle: between the screen's and the head's (or where a head would be)
  const sc = screen.reduce((a, p) => a.map((v, i) => v + p[i] / 4), [0, 0, 0]);
  const head = ray?.origin ?? [0, -12, -60];
  const mid = sc.map((v, i) => (v + head[i]) / 2);
  const span = Math.max(40, Math.hypot(...sc.map((v, i) => v - head[i])) + 30);

  const cy = Math.cos(view.yaw);
  const sy = Math.sin(view.yaw);
  const cp = Math.cos(view.pitch);
  const sp = Math.sin(view.pitch);
  const dist = span * 1.9;
  const f = Math.min(w, h * 1.8);
  /** A point in the camera's space onto the canvas: [x, y], or null behind the view. */
  const P = (p) => {
    const x0 = p[0] - mid[0];
    const y0 = p[1] - mid[1];
    const z0 = p[2] - mid[2];
    const x1 = cy * x0 + sy * z0;
    const z1 = -sy * x0 + cy * z0;
    const y2 = cp * y0 - sp * z1;
    const z2 = sp * y0 + cp * z1;
    const d = dist - z2;
    if (d < 1) return null;
    return [w / 2 + (f * x1) / d, h / 2 - (f * y2) / d];
  };
  const line = (pts, colour, width = 1.5, closed = false, dash = null) => {
    const s = pts.map(P);
    if (s.some((q) => !q)) return;
    g.strokeStyle = colour;
    g.lineWidth = width * r;
    g.setLineDash(dash ? dash.map((v) => v * r) : []);
    g.beginPath();
    s.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
    if (closed) g.closePath();
    g.stroke();
    g.setLineDash([]);
  };
  const dot = (p, colour, size = 3) => {
    const q = P(p);
    if (!q) return;
    g.fillStyle = colour;
    g.beginPath();
    g.arc(q[0], q[1], size * r, 0, Math.PI * 2);
    g.fill();
  };
  const label = (p, text, colour = 'rgba(232, 236, 242, 0.75)') => {
    const q = P(p);
    if (!q) return;
    g.fillStyle = colour;
    g.font = `${12 * r}px system-ui, sans-serif`;
    g.fillText(text, q[0] + 6 * r, q[1] - 6 * r);
  };
  /** A ring of `n` points about `c`, in the plane of the unit vectors `a` and `b`, radii `ra`, `rb`. */
  const ring = (c, a, b, ra, rb, n = 40) =>
    Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      return c.map((v, k) => v + a[k] * Math.cos(t) * ra + b[k] * Math.sin(t) * rb);
    });

  // the camera's plane, faintly: a grid round the screen
  for (let k = -3; k <= 3; k++) {
    line([[sc[0] + k * 15, sc[1] - 45, 0], [sc[0] + k * 15, sc[1] + 45, 0]], 'rgba(255, 255, 255, 0.05)', 1);
    line([[sc[0] - 45, sc[1] + k * 15, 0], [sc[0] + 45, sc[1] + k * 15, 0]], 'rgba(255, 255, 255, 0.05)', 1);
  }

  // the screen, and its top-left corner marked (to tell which way round it is)
  line(screen, model ? 'rgba(232, 236, 242, 0.9)' : 'rgba(232, 236, 242, 0.45)', 2, true, model ? null : [6, 4]);
  dot(screen[0], 'rgba(232, 236, 242, 0.9)', 3);
  label(screen[0], model ? 'screen (top left)' : 'screen (a guess, till calibrated)');

  // the camera: a small box at the origin, and its view
  const tx = Math.tan((CAMERA_FOV[0] * Math.PI) / 360);
  const ty = Math.tan((CAMERA_FOV[1] * Math.PI) / 360);
  const depth = 22;
  const far = [[-tx, ty], [tx, ty], [tx, -ty], [-tx, -ty]].map(([x, y]) => [x * depth, y * depth, -depth]);
  for (const c of far) line([[0, 0, 0], c], 'rgba(255, 200, 90, 0.55)', 1);
  line(far, 'rgba(255, 200, 90, 0.55)', 1, true);
  const b = 1.6;
  line([[-b, b, 0], [b, b, 0], [b, -b, 0], [-b, -b, 0]], '#ffc85a', 2, true);
  label([b, b, 0], 'camera', 'rgba(255, 200, 90, 0.9)');

  if (!ray) {
    const q = P(head);
    if (q) {
      g.fillStyle = 'rgba(232, 236, 242, 0.5)';
      g.font = `${12 * r}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillText('No face seen', q[0], q[1]);
      g.textAlign = 'start';
    }
    return;
  }

  // the head: an oval of three rings, turned by its pose
  const R = ray.rotation;
  const ax = [R[0], R[1], R[2]];
  const ay = [R[3], R[4], R[5]];
  const az = [R[6], R[7], R[8]];
  const toWorld = (l) => head.map((v, k) => v + ax[k] * l[0] + ay[k] * l[1] + az[k] * l[2]);
  line(ring(head, ax, ay, HEAD[0], HEAD[1]), 'rgba(157, 123, 255, 0.8)', 1.5, true);
  line(ring(head, az, ay, HEAD[2], HEAD[1]), 'rgba(157, 123, 255, 0.45)', 1, true);
  line(ring(head, ax, az, HEAD[0], HEAD[2]), 'rgba(157, 123, 255, 0.45)', 1, true);
  line([toWorld([0, 0, HEAD[2]]), toWorld([0, 0, HEAD[2] + 6])], 'rgba(157, 123, 255, 0.8)', 1.5); // (its facing)
  label(toWorld([HEAD[0], HEAD[1] * 0.6, 0]), 'head');

  // where the gaze meets the camera's plane
  const t = ray.dir[2] > 1e-3 ? -head[2] / ray.dir[2] : null;
  const hit = t != null ? head.map((v, k) => v + ray.dir[k] * t) : null;

  // the eyes: a ring each, the pupil, the sight line
  for (const at of EYE_AT) {
    const c = toWorld(at);
    line(ring(c, ax, ay, EYE_R, EYE_R, 20), '#e8ecf2', 1.2, true);
    dot(c.map((v, k) => v + ray.dir[k] * EYE_R), '#4fd8a8', 2.5);
    if (hit) line([c, hit], 'rgba(79, 216, 168, 0.7)', 1.2);
  }
  if (hit) {
    dot(hit, '#5aa0ff', 5);
    const q = P(hit);
    if (q) {
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5 * r;
      g.beginPath();
      g.arc(q[0], q[1], 8 * r, 0, Math.PI * 2);
      g.stroke();
    }
    label(hit, 'gaze on screen', '#9cc6ff');
  }
}
