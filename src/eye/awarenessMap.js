// The calibration's 3D awareness map: a wireframe of what Eye Aiming believes about the room, drawn
// on a 2D canvas. In the camera's own space (cm; the camera at the origin looking along -z, y up, x to
// the player's left, as MediaPipe's pose is given):
//   - the display: the rectangle the player describes (display.js), on the camera's plane (z = 0),
//     its edges dragged to resize it; and the browser's rectangle on it, dragged to where it sits;
//   - the camera: a small box, and its view as a frustum; dragged, it moves on the display;
//   - the head: an oval (three rings) at its place, turned by its pose; and, once calibrated, the
//     zone it was in while calibrating, a dashed box (the head drawn amber when well out of it);
//   - the eyes: an oval each (as the camera's picture draws them), the pupil where the gaze points, and a sight line from each to where
//     Eye Aiming aims, at its place in the browser's rectangle (before any aim, the raw gaze on the display's plane), marked.
// The view stays put however the head moves: it looks at a fixed point (`target`, moved only by
// panning), turned by a right drag or the right stick, panned by a left drag, zoomed by the wheel.

import { gazeRay } from './calibration.js';
import { cameraTurn, displayEdges, displayModel, displayPlane, fitAspect, fovTangents, screenAspect } from './display.js';
import { headCheck, headPlace, headRange, zoneCheck } from './position.js';
import { browserLabel, offsetText, setBrowserPlace, viewOffset, viewportRect } from './head.js';

// where the eyes sit in the head (cm, the head's own axes: x across, y up, z forward), and their size
export const EYE_AT = [[-3.2, 3.2, 4], [3.2, 3.2, 4]];
export const EYE_R = 1.2; // (half the eye's width)
export const EYE_RY = EYE_R * 0.4; // (half its height: an open eye's oval, as the camera's picture draws it)
export const EYE_COLOUR = '#4fd8a8'; // (the camera picture's eye ovals and pupils)
export const HEAD = [8, 11.5, 10]; // (the whole head's half-sizes, about its middle; the camera's picture draws it too)

/** The convex hull of 2D points ([[x, y]]), in order round it (Andrew's monotone chain). */
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out.at(-2), out.at(-1), q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}

/**
 * The head's outline as seen (the spheroid's outer envelope): its surface sampled, each point put on
 * the screen by `project` (the head's own [x, y, z] cm → [x, y], or null), the hull of them; or null.
 */
export function headEnvelope(project) {
  const pts = [];
  for (let i = -6; i <= 6; i++) {
    const phi = (i / 6) * (Math.PI / 2);
    for (let j = 0; j < 24; j++) {
      const th = (j / 24) * Math.PI * 2;
      const q = project([HEAD[0] * Math.cos(phi) * Math.cos(th), HEAD[1] * Math.sin(phi), HEAD[2] * Math.cos(phi) * Math.sin(th)]);
      if (!q) return null;
      pts.push(q);
    }
  }
  return hull(pts);
}
const NO_HEAD = [0, -12, -60]; // (where a head would be, when none is seen)
const DIST = 170; // how far the view stands from its target (cm)
const CAMERA_HANDLE = 1.6; // the camera box's half-size (cm)

/** The view the map is seen from: turned by `yaw` and `pitch` (radians), at `target` (cm), zoomed by `zoom`. */
// (from behind the player and to their right, above: the display seen as they see it, its left on the
// left; turned about the display's middle, the map's centre)
export const defaultMapView = () => ({ yaw: Math.PI - 0.55, pitch: 0.45, zoom: 1, target: [0, 0, -25] });

/**
 * The map's world: the display's own axes, its middle at the origin (so it stays put as the camera
 * moves or turns). `world(q)`: a point in the camera's space (the tracker's) to the map's;
 * `fromDisplay(q)`: a point in the display's axes about the camera (display.js) to the camera's space.
 */
export function mapFrame(display) {
  const turn = cameraTurn(display);
  const c = [display.cameraX, -display.cameraY - display.height / 2, display.cameraZ ?? 0];
  return {
    turn,
    world: (q) => {
      const v = turn ? turn.toDisplay(q) : q;
      return [v[0] - c[0], v[1] - c[1], v[2] - c[2]];
    },
    fromDisplay: (q) => (turn ? turn.toCamera(q) : q),
  };
}
export const MAP_ZOOM = { min: 0.4, max: 8 };

/**
 * The map's projection for a canvas `w` × `h` (in whatever pixels: the drawing's or the pointer's):
 * `P(p)` a point in the camera's space to [x, y] (null behind the view); `onPlane(x, y)` the point of the
 * camera's plane (z = 0) under a pixel (null if the view runs along the plane); `right`, `up`, the view's
 * axes in the camera's space, and `scale`, pixels per cm at the target.
 */
export function mapProjection(w, h, view) {
  const cy = Math.cos(view.yaw);
  const sy = Math.sin(view.yaw);
  const cp = Math.cos(view.pitch);
  const sp = Math.sin(view.pitch);
  const f = Math.min(w, h * 1.8) * (view.zoom ?? 1); // (zoomed as a lens would, the perspective kept)
  const t = view.target;
  const P = (p) => {
    const x0 = p[0] - t[0];
    const y0 = p[1] - t[1];
    const z0 = p[2] - t[2];
    const x1 = cy * x0 + sy * z0;
    const z1 = -sy * x0 + cy * z0;
    const y2 = cp * y0 - sp * z1;
    const z2 = sp * y0 + cp * z1;
    const d = DIST - z2;
    if (d < 1) return null;
    return [w / 2 + (f * x1) / d, h / 2 - (f * y2) / d];
  };
  /** The view's axes (x1, y2, z2) back into the camera's space (a direction). */
  const unturn = ([x1, y2, z2]) => {
    const y0 = cp * y2 + sp * z2;
    const z1 = -sp * y2 + cp * z2;
    return [cy * x1 - sy * z1, y0, sy * x1 + cy * z1];
  };
  const onPlane = (x, y) => {
    const o = unturn([0, 0, DIST]).map((v, k) => v + t[k]);
    const dir = unturn([(x - w / 2) / f, -(y - h / 2) / f, -1]);
    if (Math.abs(dir[2]) < 1e-3) return null;
    const k = -o[2] / dir[2];
    if (k <= 0) return null;
    return [o[0] + dir[0] * k, o[1] + dir[1] * k, 0];
  };
  return { P, onPlane, right: unturn([1, 0, 0]), up: unturn([0, 1, 0]), scale: f / DIST };
}

/** `view` panned by a drag of (dx, dy) pixels, on a canvas `w` × `h` (the same pixels). */
export function panMapView(view, w, h, dx, dy) {
  const { right, up, scale } = mapProjection(w, h, view);
  view.target = view.target.map((v, k) => v - (right[k] * dx) / scale + (up[k] * dy) / scale);
}

/** `view` zoomed by a wheel's `deltaY` (in, rolled forward), about the pixel (x, y), within MAP_ZOOM. */
export function zoomMapView(view, deltaY, w, h, x = w / 2, y = h / 2) {
  const before = mapProjection(w, h, view);
  view.zoom = Math.min(MAP_ZOOM.max, Math.max(MAP_ZOOM.min, (view.zoom ?? 1) * Math.exp(-deltaY * 0.0015)));
  const after = mapProjection(w, h, view);
  // (the point at the target's depth under the pointer stays under it)
  const k = 1 / before.scale - 1 / after.scale;
  view.target = view.target.map((v, i) => v + before.right[i] * (x - w / 2) * k - before.up[i] * (y - h / 2) * k);
}

/** The display's four corners in the camera's space, top left first (as the player sees it). */
const displayCorners = (display) => {
  const plane = displayPlane(display);
  return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => plane(u, v)).map((p) => [p.x, p.y, p.z]); // (the display's axes)
};

/** The display's plane, faintly: a grid about the camera, drawn by `line` through `D` (the display's axes to the camera's). */
export function displayGrid(line, display, D) {
  const z = display.cameraZ ?? 0;
  for (let k = -6; k <= 6; k++) {
    line([D([k * 15, -90, z]), D([k * 15, 90, z])], 'rgba(255, 255, 255, 0.05)', 1);
    line([D([-90, k * 15, z]), D([90, k * 15, z])], 'rgba(255, 255, 255, 0.05)', 1);
  }
}

/** Each draggable edge's two ends, in the camera's space: l, r, t, b (the player's left, right, top, bottom). */
const edgeSegments = (display) => {
  const [tl, tr, br, bl] = displayCorners(display);
  return { t: [tl, tr], r: [tr, br], b: [br, bl], l: [bl, tl] };
};

/**
 * What's under the pixel (x, y) of a canvas `w` × `h`: { camera: true }, { edges: ['l', 't'] } (an edge,
 * or two at a corner), or null. Pixels as the pointer's.
 */
export function mapHit(w, h, view, display, x, y) {
  const { P: P0 } = mapProjection(w, h, view);
  const F = mapFrame(display);
  const P = (q) => P0(F.world(F.fromDisplay(q)));
  const c = P([0, 0, 0]);
  if (c && Math.hypot(c[0] - x, c[1] - y) < 12) return { camera: true };
  const near = (a, b) => {
    if (!a || !b) return Infinity;
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const k = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)));
    return Math.hypot(a[0] + vx * k - x, a[1] + vy * k - y);
  };
  const edges = Object.entries(edgeSegments(display))
    .filter(([, [a, b]]) => near(P(a), P(b)) < 8)
    .map(([k]) => k);
  if (edges.length) return { edges };
  // inside the browser's rectangle: it's dragged about the display
  const page = browserCorners(display).map(P);
  if (page.every(Boolean)) {
    let inside = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const [a, b] = [page[i], page[j]];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    if (inside) return { browser: true };
  }
  return null;
}

/** The browser's rectangle on the display (viewportRect), its four corners in the display's axes, top left first. */
export function browserCorners(display) {
  const v = viewportRect();
  const plane = displayPlane(display);
  return [[v.x, v.y], [v.x + v.w, v.y], [v.x + v.w, v.y + v.h], [v.x, v.y + v.h]].map(([u, w]) => plane(u, w)).map((p) => [p.x, p.y, p.z]);
}

/** The browser's rectangle dragged on the display by `d` ([x, y] cm, the display's axes), kept within it. */
export function dragBrowser(display, d) {
  const v = viewportRect();
  setBrowserPlace({
    x: Math.min(1 - v.w, Math.max(0, v.x - d[0] / display.width)),
    y: Math.min(1 - v.h, Math.max(0, v.y - d[1] / display.height)),
  });
}

/** On the canvas, which way an edge runs: 'ew' (it's more upright, so it's dragged across) or 'ns'. */
export function edgeCursor(w, h, view, display, edge) {
  const { P: P0 } = mapProjection(w, h, view);
  const F = mapFrame(display);
  const P = (q) => P0(F.world(F.fromDisplay(q)));
  const [a, b] = edgeSegments(display)[edge].map(P);
  if (!a || !b) return 'move';
  return Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 'ns' : 'ew';
}

/**
 * The display after a drag in the camera's plane by `d` ([x, y], cm): of the camera ({ camera: true }:
 * the camera moves on the display, so the display moves by -d against it), or of `edges` (each moved by d,
 * the others staying; at least 10 × 5 cm). Unclamped otherwise: clean it (cleanDisplay) to keep.
 */
export function dragDisplay(display, hit, d) {
  if (hit.camera) return { ...display, cameraX: display.cameraX - d[0], cameraY: display.cameraY + d[1] };
  const e = displayEdges(display);
  for (const k of hit.edges) {
    if (k === 'l') e.l = Math.max(e.r + 10, e.l + d[0]);
    if (k === 'r') e.r = Math.min(e.l - 10, e.r + d[0]);
    if (k === 't') e.t = Math.max(e.b + 5, e.t + d[1]);
    if (k === 'b') e.b = Math.min(e.t - 5, e.b + d[1]);
  }
  // (the display keeps its aspect: a side dragged sets the width, the bottom following (the top
  // stays); the top or bottom alone sets the height, the sides spreading about the middle)
  let width = e.l - e.r;
  if (!hit.edges.some((k) => k === 'l' || k === 'r')) width = fitAspect({ height: e.t - e.b }, 'height').width;
  return { ...display, width, height: width / screenAspect(), cameraX: (e.l + e.r) / 2, cameraY: -e.t };
}

/**
 * Draws the map onto `canvas` (sized to its box). `latest`: the tracker's last frame ({ face,
 * features }); `model`: a calibration or null; `display`: the display (display.js); `view`: { yaw,
 * pitch, zoom, target }; `hover`: what the pointer is on (as mapHit gives), lit.
 */
// (each map's last frame with a face: the head stays there, dotted, while it's out of sight)
const lastSeen = new WeakMap();

export function drawAwarenessMap(canvas, latest, model, display, view, hover = null, { gazeAt = null, aspect = 16 / 9, rest = null } = {}) {
  if (!canvas) return;
  if (latest?.face) lastSeen.set(canvas, latest);
  const lost = !latest?.face && lastSeen.has(canvas);
  if (lost) latest = lastSeen.get(canvas);
  const r = devicePixelRatio;
  const w = (canvas.width = Math.round(canvas.clientWidth * r));
  const h = (canvas.height = Math.round(canvas.clientHeight * r));
  const g = canvas.getContext('2d');
  g.fillStyle = '#05070d';
  g.fillRect(0, 0, w, h);

  const screen = displayCorners(display);
  const guess = displayModel(display);
  const ray = latest?.face ? gazeRay(latest.features, (model ?? guess).center, (model ?? guess).gain) : null;
  const head = ray?.origin ?? NO_HEAD;
  // (points in the camera's space, as the tracker's; the display's, through D)
  const { P: P0 } = mapProjection(w, h, view);
  const F = mapFrame(display);
  const P = (q) => P0(F.world(q));
  const D = F.fromDisplay;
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

  // the display's plane, faintly: a grid about the camera
  displayGrid(line, display, D);

  // the display, its top-left corner marked (to tell which way round it is), the edge the pointer's on lit
  line(screen.map(D), 'rgba(232, 236, 242, 0.85)', 2, true);
  const segs = edgeSegments(display);
  for (const k of hover?.edges ?? []) line(segs[k].map(D), '#5aa0ff', 4);
  dot(D(screen[0]), 'rgba(232, 236, 242, 0.9)', 3);
  label(D(screen[0]), `Display: ${display.width} × ${display.height} cm (top left)`);
  // the browser's page on it: the part of the display the game's picture fills (as Head Tracking's map)
  {
    const v = viewportRect();
    const page = browserCorners(display).map(D);
    line(page, hover?.browser ? '#9cc6ff' : 'rgba(156, 198, 255, 0.85)', hover?.browser ? 2.5 : 1.2, true);
    label(page[3], browserLabel(v), 'rgba(156, 198, 255, 0.85)');
  }

  // the camera: a small box at the origin, and its view
  const { tx, ty } = fovTangents(display.fov, aspect);
  // its near and far planes: the range the head belongs in (the tracker's limits, narrowed to the
  // calibration's zone), green as the head is when in it
  const range = headRange(model?.head);
  const at = (depth) => [[-tx, ty], [tx, ty], [tx, -ty], [-tx, -ty]].map(([x, y]) => [x * depth, y * depth, -depth]);
  const near = at(range.near);
  const far = at(range.far);
  // (dotted: the things that aren't solid, the view and the sight lines)
  const DOTS = [1.5, 4];
  for (const c of far) line([[0, 0, 0], c], 'rgba(255, 200, 90, 0.5)', 1.2, false, DOTS);
  line(near, 'rgba(79, 216, 168, 0.7)', 1.2, true, DOTS);
  line(far, 'rgba(79, 216, 168, 0.7)', 1.2, true, DOTS);
  for (let k = 0; k < 4; k++) line([near[k], far[k]], 'rgba(79, 216, 168, 0.5)', 1.2, false, DOTS);
  label(near[0], `Head range: near (${Math.round(range.near)} cm)`, 'rgba(79, 216, 168, 0.85)');
  label(far[0], `Head range: far (${Math.round(range.far)} cm)`, 'rgba(79, 216, 168, 0.85)');
  const b = CAMERA_HANDLE;
  line([[-b, b, 0], [b, b, 0], [b, -b, 0], [-b, -b, 0]], hover?.camera ? '#fff' : '#ffc85a', hover?.camera ? 3 : 2, true);
  label([b, b, 0], 'Camera', 'rgba(255, 200, 90, 0.9)');

  // where the head was while calibrating: a box (a little padded), the head drawn amber when well out of it
  const zone = model?.head;
  // out of range: past the tracker's limits, or out of the calibration's zone
  const limits = headCheck(latest);
  let outside = limits?.moves.length ? (limits.moves[0] === 'back' ? 'Too close' : 'Too far') : null;
  if (zone) {
    const lo = zone.min.map((v) => v - 2);
    const hi = zone.max.map((v) => v + 2);
    const c = (i) => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]];
    const colour = 'rgba(157, 123, 255, 0.4)';
    for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) line([c(a), c(b)], colour, 1, false, [4, 4]);
    label(c(7), 'Calibrated head zone', 'rgba(190, 170, 255, 0.75)');
    outside ??= ray ? zoneCheck(head, zone) : null;
  }
  // (green in range, red out of it)
  const headRGB = lost || outside ? '255, 110, 96' : '79, 216, 168';
  const dash = lost ? [2, 4] : null;
  const headColour = `rgba(${headRGB}, 0.9)`;
  const headFaint = `rgba(${headRGB}, 0.45)`;

  // the head's rest position (Set Head Position; else the last calibration's): a dotted grey oval, the
  // head's size, facing the camera, at its distance
  if (rest?.place) {
    line(ring(rest.place, [1, 0, 0], [0, 1, 0], HEAD[0], HEAD[1]), 'rgba(232, 236, 242, 0.6)', 1.4, true, [1.5, 4]);
    label(rest.place.map((v, k) => v + [HEAD[0], HEAD[1], 0][k]), rest.last ? 'Head rest position (last calibration)' : 'Head rest position', 'rgba(232, 236, 242, 0.6)');
  }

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

  // the head: three rings, turned by its pose, and its outline as seen
  const R = ray.rotation;
  const ax = [R[0], R[1], R[2]];
  const ay = [R[3], R[4], R[5]];
  const az = [R[6], R[7], R[8]];
  const toWorld = (l) => head.map((v, k) => v + ax[k] * l[0] + ay[k] * l[1] + az[k] * l[2]);
  line(ring(head, ax, ay, HEAD[0], HEAD[1]), headColour, 1.5, true, dash);
  line(ring(head, az, ay, HEAD[2], HEAD[1]), headFaint, 1, true, dash);
  line(ring(head, ax, az, HEAD[0], HEAD[2]), headFaint, 1, true, dash);
  const outline = headEnvelope((l) => P(toWorld(l)));
  if (outline) {
    g.strokeStyle = `rgba(${headRGB}, 0.7)`;
    g.lineWidth = 1.2 * r;
    g.setLineDash(dash ? dash.map((v) => v * r) : []);
    g.beginPath();
    outline.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
    g.closePath();
    g.stroke();
    g.setLineDash([]);
  }
  // (in range: where it is from your head position, as Head Tracking's map says it)
  const from = !lost && !outside && rest?.place && latest?.features ? viewOffset(headPlace(latest.features), rest.place, undefined, F.turn) : null;
  if (from) line([rest.place, headPlace(latest.features)], 'rgba(232, 236, 242, 0.55)', 1.4, false, [5, 5]);
  label(
    toWorld([HEAD[0], HEAD[1] * 0.6, 0]),
    lost ? 'Head: out of frame' : outside ? `Head: ${outside.toLowerCase()}` : from ? `Head: ${offsetText(from)}` : 'Head',
    lost || outside ? 'rgba(255, 110, 96, 0.9)' : from ? '#9cc6ff' : undefined,
  );
  if (lost) return; // (no eyes or gaze to show)

  // where the gaze meets the camera's plane
  // (the on-screen dot's point, `gazeAt` (the page's 0–1), at its place in the browser's rectangle;
  // else the raw ray's, on the display's own plane, z = cameraZ)
  const cz = display.cameraZ ?? 0;
  const hd = F.turn ? F.turn.toDisplay(head) : head;
  const dd = F.turn ? F.turn.toDisplay(ray.dir) : ray.dir;
  const t = dd[2] > 1e-3 ? (cz - hd[2]) / dd[2] : null;
  const page = gazeAt ? browserCorners(display) : null;
  const clamp01 = (v) => Math.min(1, Math.max(0, v)); // (as the on-screen dot keeps to the window)
  const inPage = page && page[0].map((v, k) => v + (page[1][k] - v) * clamp01(gazeAt.x) + (page[3][k] - v) * clamp01(gazeAt.y));
  const hit = inPage ? D(inPage) : t != null ? D(hd.map((v, k) => v + dd[k] * t)) : null;

  // the eyes: an oval each, as the camera's picture draws them, the pupil, the sight line
  for (const at of EYE_AT) {
    const c = toWorld(at);
    line(ring(c, ax, ay, EYE_R, EYE_RY, 24), EYE_COLOUR, 1.5, true);
    dot(c.map((v, k) => v + ray.dir[k] * EYE_RY), EYE_COLOUR, 2.5);
    if (hit) line([c, hit], 'rgba(90, 160, 255, 0.9)', 1.4, false, [1.5, 4]); // (the gaze reticle's blue)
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
    label(hit, inPage ? 'Eye aim' : 'Gaze on display', '#9cc6ff');
  }
}
