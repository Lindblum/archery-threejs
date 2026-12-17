// Calibrate Head Tracking's 3D map (HeadWizard.jsx), drawn as Eye Aiming's is (awarenessMap.js shares
// its projection and the head's shape). In the camera's space (cm; the camera at the origin looking
// along -z, y up, x to the player's left):
//   - the display and the camera, as Calibrate Eye Aiming describes them (display.js);
//   - home: a dotted oval where the head rests; the head's range, green and dotted in the webcam's
//     view (as Eye Aiming's map), from home less the lean in to home plus the lean out (the reach
//     calibrated, else the usual), within the tracker's limits;
//   - the head: three rings turned by its pose, its eyes, a line from home to it, its offset in words;
//   - during a lean, an arrow from home the way to lean (by the tracker's usual axes);
//   - the webcam's view (amber, dotted), and the game camera (a blue dot): where Head Tracking puts it
//     (home plus the head's offset × Head Parallax) and its frustum (Move: the game's own field of
//     view; Window: the display's, as you see it from home, its window Window Depth away);
//   - the browser's page on the display, a dashed rectangle inside it.
// Distances in the game are the room's (1 cm a cm); only the camera's move is scaled by Head Parallax.

import { EYE_AT, EYE_COLOUR, EYE_R, EYE_RY, HEAD, browserCorners, displayGrid, headEnvelope, mapFrame, mapProjection } from './awarenessMap.js';
import { FARTHEST, NEAREST } from './position.js';
import { displayEdges, fovTangents } from './display.js';
import { DEFAULT_SIGNS, browserLabel, offsetText, viewportRect, windowTangents } from './head.js';


/**
 * The game camera, in the view's terms from home (cm): { at (its place), tanX, tanY, window (Window's
 * plane distance, or null in Move) }, for `game` { mode, parallax, windowDistance (m), fov, aspect,
 * display } and the head's `offset`; `d`, home's distance from the screen. (As Game.js's applyHead.)
 */
export function gameCamera(game, offset, d, home = null) {
  const o = offset ?? { x: 0, y: 0, z: 0 };
  const p = game.parallax;
  const w = game.mode === 'window' && game.display ? windowTangents(game.display, d, game.aspect, home) : null;
  const tanY = w ? w.tanY : Math.tan((game.fov * Math.PI) / 360);
  return {
    at: { x: o.x * p, y: o.y * p, z: o.z * p },
    tanY,
    tanX: tanY * game.aspect,
    cx: w?.cx ?? 0,
    cy: w?.cy ?? 0,
    window: game.mode === 'window' ? (game.windowDistance > 0 ? game.windowDistance * 100 : d * p) : null,
  };
}

const AXIS = { x: 0, y: 1, z: 2 };

/** A view offset ({ x right, y up, z back }, cm) back into the tracker's space, from `home`, by `signs`. */
// (`turn`: the camera's against the display, display.js's cameraTurn: the offset's in the display's axes)
export function fromView(home, o, signs = DEFAULT_SIGNS, turn = null) {
  let v = [o.x * signs.x, o.y * signs.y, o.z * signs.z];
  if (turn) v = turn.toCamera(v);
  return [home[0] + v[0], home[1] + v[1], home[2] + v[2]];
}

export { offsetText };

/**
 * Draws the map onto `canvas`. `place`: the head's steadied place (or null); `rotation`: its pose (9
 * numbers, tracker.js); `home`; `signs`, `reach` (head.js's calibration, either may be null);
 * `lean`: { axis, dir } the way being asked for, or null; `offset`: the head's view offset.
 */
export function drawHeadMap(canvas, { place, lost = false, outside = false, rotation, home, signs, reach, lean, offset, display, view, aspect = 16 / 9, game = null, hover = null }) {
  if (!canvas) return;
  const r = devicePixelRatio;
  const w = (canvas.width = Math.round(canvas.clientWidth * r));
  const h = (canvas.height = Math.round(canvas.clientHeight * r));
  const g = canvas.getContext('2d');
  g.fillStyle = '#05070d';
  g.fillRect(0, 0, w, h);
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
  const label = (p, text, colour = 'rgba(232, 236, 242, 0.75)') => {
    const q = P(p);
    if (!q) return;
    g.fillStyle = colour;
    g.font = `${12 * r}px system-ui, sans-serif`;
    g.fillText(text, q[0] + 6 * r, q[1] - 6 * r);
  };
  const ring = (c, a, b, ra, rb, n = 40) =>
    Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      return c.map((v, k) => v + a[k] * Math.cos(t) * ra + b[k] * Math.sin(t) * rb);
    });
  const arrow = (from, to, colour, width = 2.5) => {
    const a = P(from);
    const b = P(to);
    if (!a || !b) return;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 4 * r) return;
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    const s = 10 * r;
    g.strokeStyle = colour;
    g.lineWidth = width * r;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.moveTo(b[0] - ux * s - uy * s * 0.6, b[1] - uy * s + ux * s * 0.6);
    g.lineTo(b[0], b[1]);
    g.lineTo(b[0] - ux * s + uy * s * 0.6, b[1] - uy * s - ux * s * 0.6);
    g.stroke();
    g.lineCap = 'butt';
  };

  // the display's plane, faintly
  displayGrid(line, display, D);
  // the display and the camera
  const e = displayEdges(display);
  const dz = display.cameraZ ?? 0; // (the display's plane: the camera this far forward of it)
  const corners = [[e.l, e.t, dz], [e.r, e.t, dz], [e.r, e.b, dz], [e.l, e.b, dz]].map(D);
  line(corners, 'rgba(232, 236, 242, 0.85)', 2, true);
  // (the edge the pointer's on lit, as Eye Aiming's map: top, right, bottom, left)
  const SEG = { t: [0, 1], r: [1, 2], b: [2, 3], l: [3, 0] };
  for (const k of hover?.edges ?? []) line(SEG[k].map((i) => corners[i]), '#5aa0ff', 4);
  label(corners[0], `Display: ${display.width} × ${display.height} cm (top left)`);
  // the browser's page on it: the part of the display the game's picture fills
  {
    const v = viewportRect();
    const page = browserCorners(display).map(D);
    line(page, hover?.browser ? '#9cc6ff' : 'rgba(156, 198, 255, 0.85)', hover?.browser ? 2.5 : 1.2, true);
    // (with what it's from, to check it: the page's size against the screen's, in its pixels)
    label(page[3], browserLabel(v), 'rgba(156, 198, 255, 0.85)');
  }
  const b = 1.6;
  line([[-b, b, 0], [b, b, 0], [b, -b, 0], [-b, -b, 0]], hover?.camera ? '#fff' : '#ffc85a', hover?.camera ? 3 : 2, true);
  label([b, b, 0], 'Camera', 'rgba(255, 200, 90, 0.9)');
  // the head's range: home's distance less the lean in, to it plus the lean out (calibrated, else the
  // usual), kept within the tracker's limits; green, as the head is when in it, red out of it
  let range = { near: NEAREST, far: FARTHEST };
  if (home) {
    const rc = reach ?? { in: 15, out: 15 };
    const a = -fromView(home, { x: 0, y: 0, z: -rc.in }, signs)[2];
    const z = -fromView(home, { x: 0, y: 0, z: rc.out }, signs)[2];
    range = { near: Math.max(NEAREST, Math.min(a, z)), far: Math.min(FARTHEST, Math.max(a, z)) };
  }
  const depth = place ? -place[2] : null;
  const tooNear = outside === 'close' || (depth != null && depth < range.near);
  const tooFar = outside === 'far' || (depth != null && depth > range.far);
  // the webcam's view, out to the far end of the head's range
  {
    const { tx, ty } = fovTangents(display.fov, aspect);
    const at = (depth) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => [sx * tx * depth, sy * ty * depth, -depth]);
    const near = at(range.near);
    const back = at(range.far);
    for (const c of back) line([[0, 0, 0], c], 'rgba(255, 200, 90, 0.35)', 1, false, [1.5, 4]);
    label(back[1], 'Webcam view', 'rgba(255, 200, 90, 0.7)');
    const GREEN = 'rgba(79, 216, 168, 0.7)';
    line(near, GREEN, 1.2, true, [1.5, 4]);
    line(back, GREEN, 1.2, true, [1.5, 4]);
    for (let k = 0; k < 4; k++) line([near[k], back[k]], 'rgba(79, 216, 168, 0.5)', 1.2, false, [1.5, 4]);
    label(near[0], `Head range: near (${Math.round(range.near)} cm)`, 'rgba(79, 216, 168, 0.85)');
    label(back[0], `Head range: far (${Math.round(range.far)} cm)`, 'rgba(79, 216, 168, 0.85)');
  }
  // the game camera: Move, a dot where Head Tracking puts it; Window, just the window it looks through
  // (at 100% Head Parallax and Window Depth: Screen, the browser's rectangle)
  if (home) {
    const homeD = F.turn ? F.turn.toDisplay(home) : home;
    const d = -homeD[2] + dz; // (home to the display)
    const V = (q) => fromView(home, q, DEFAULT_SIGNS, F.turn);
    if (game) {
      const cam = gameCamera(game, offset, d, homeD);
      const c = cam.at;
      const apex = V(c);
      if (cam.window != null) {
        if (cam.window <= d + 100) {
          const win = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([sx, sy]) =>
            V({ x: (cam.cx + sx * cam.tanX) * cam.window, y: (cam.cy + sy * cam.tanY) * cam.window, z: -cam.window }),
          );
          line(win, 'rgba(156, 198, 255, 0.9)', 1.5, true, [6, 4]);
          label(win[0], 'Game window', 'rgba(156, 198, 255, 0.85)');
        }
      }
      const q = cam.window == null && P(apex); // (Window: no dot, just the window)
      if (q) {
        g.fillStyle = '#5aa0ff';
        g.beginPath();
        g.arc(q[0], q[1], 4 * r, 0, Math.PI * 2);
        g.fill();
      }
      if (q) label(apex, 'Game camera (Move)', 'rgba(156, 198, 255, 0.85)');
    }
  }

  if (home) {
    line(ring(home, [1, 0, 0], [0, 1, 0], HEAD[0], HEAD[1]), 'rgba(232, 236, 242, 0.65)', 1.4, true, [1.5, 4]);
    label(home.map((v, k) => v + [HEAD[0], -HEAD[1], 0][k]), 'Home', 'rgba(232, 236, 242, 0.75)');
    // the way to lean, by the tracker's usual axes
    if (lean) {
      const o = { x: 0, y: 0, z: 0 };
      o[lean.axis] = lean.dir * (lean.axis === 'y' ? 12 : 18);
      arrow(home, fromView(home, o, DEFAULT_SIGNS, F.turn), 'rgba(255, 200, 90, 0.9)', 3);
    }
  }

  if (!place) {
    const q = P(home ?? [0, -12, -60]);
    if (q) {
      g.fillStyle = 'rgba(232, 236, 242, 0.5)';
      g.font = `${12 * r}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillText('No face seen', q[0], q[1]);
      g.textAlign = 'start';
    }
    return;
  }

  // the head: three rings, turned by its pose, and its outline (out of sight: where it was last
  // seen, grey and dotted)
  const R = rotation ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const ax = [R[0], R[1], R[2]];
  const ay = [R[3], R[4], R[5]];
  const az = [R[6], R[7], R[8]];
  const toWorld = (l) => place.map((v, k) => v + ax[k] * l[0] + ay[k] * l[1] + az[k] * l[2]);
  // (red out of frame, or past the tracker's limits; out of frame, dotted where it was last seen)
  const rgb = lost || tooNear || tooFar ? '255, 110, 96' : '79, 216, 168';
  const dash = lost ? [2, 4] : null;
  line(ring(place, ax, ay, HEAD[0], HEAD[1]), `rgba(${rgb}, ${lost ? 0.7 : 0.9})`, 1.5, true, dash);
  line(ring(place, az, ay, HEAD[2], HEAD[1]), `rgba(${rgb}, 0.45)`, 1, true, dash);
  line(ring(place, ax, az, HEAD[0], HEAD[2]), `rgba(${rgb}, 0.45)`, 1, true, dash);
  // the eyes: an oval each, as the camera's picture draws them, the pupil looking straight out of the face
  for (const e of EYE_AT) {
    const c = toWorld(e);
    line(ring(c, ax, ay, EYE_R, EYE_RY, 24), lost ? 'rgba(255, 110, 96, 0.6)' : EYE_COLOUR, 1.5, true, dash);
    const q = !lost && P(c.map((v, k) => v + az[k] * EYE_RY));
    if (q) {
      g.fillStyle = EYE_COLOUR;
      g.beginPath();
      g.arc(q[0], q[1], 2.5 * r, 0, Math.PI * 2);
      g.fill();
    }
  }
  const outline = headEnvelope((l) => P(toWorld(l)));
  if (outline) {
    g.strokeStyle = `rgba(${rgb}, 0.7)`;
    g.lineWidth = 1.2 * r;
    g.setLineDash(dash ? dash.map((v) => v * r) : []);
    g.beginPath();
    outline.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
    g.closePath();
    g.stroke();
    g.setLineDash([]);
  }
  const tag = toWorld([HEAD[0], HEAD[1] * 0.6, 0]);
  if (lost) label(tag, 'Head: out of frame', 'rgba(255, 110, 96, 0.9)');
  else if (tooNear || tooFar) {
    if (home) line([home, place], 'rgba(232, 236, 242, 0.55)', 1.4, false, [5, 5]);
    label(tag, `Head: ${tooNear ? 'too close' : 'too far'}`, 'rgba(255, 110, 96, 0.9)');
  } else if (home) {
    line([home, place], 'rgba(232, 236, 242, 0.55)', 1.4, false, [5, 5]); // (from home)
    if (offset) label(toWorld([HEAD[0], HEAD[1] * 0.6, 0]), `Head: ${offsetText(offset)}`, '#9cc6ff');
  } else label(toWorld([HEAD[0], HEAD[1] * 0.6, 0]), 'Head');
}

export { AXIS };
