// The head as every calibration view draws it (the camera's picture and both 3D maps alike): a
// spheroid shown as three rings (the front one bold) and its outline as seen, an oval for each eye
// (closing with the lids), the nose, a cone the way the face points, and the mouth, an oval that opens and stretches with it. Sizes in cm, in the head's
// own axes (x across, y up, z forward, about its middle); each view supplies its own projection.

// where the eyes sit in the head (cm, the head's own axes: x across, y up, z forward), and their size
export const EYE_AT = [[-3.2, 3.2, 4], [3.2, 3.2, 4]];
export const EYE_R = 1.2; // (half the eye's width)
export const EYE_RY = EYE_R * 0.4; // (half its height: an open eye's oval, as the camera's picture draws it)
export const EYE_COLOUR = '#4fd8a8';
// the nose (the head's own axes, cm): a cone from its base, inside the face, to its tip, along the head's forward
// (where MediaPipe's face model has it: its tip about 3.4 cm below the head's origin and 6 cm in front)
export const NOSE = { base: [0, -3.4, 3.6], tip: [0, -3.4, 6], r: 1.5 };
// the mouth (as the face model has it): its middle, and its half-width as usually seen
export const MOUTH = { at: [0, -5.7, 4.6], r: 2.5 };
const MOUTH_WIDE = 0.55; // its usual width against the eyes' outer corners' (the tracker's `wide`)
export const HEAD = [8, 11.5, 10]; // (the whole head's half-sizes, about its middle; the camera's picture draws it too)
// the head's middle against the face model's origin: set back, so the face (the nose's tip, 6 cm in front) stands just out of its front
export const HEAD_AT = [0, 0, -4.5];
// …or, with the face's parts measured (the tracker's `parts`), sized and placed by the face: as wide
// as the face's sides (the head a little wider, past the ears), its forehead-to-chin height about
// two thirds of the head's (the crown above the hairline), as deep as most heads for that height,
// its chin at the bottom and its forehead at the front
const HEAD_WIDE = 1.08; // (half the cheeks' span)
const HEAD_TALL = 0.66; // (the forehead-to-chin height)
const HEAD_DEEP = 0.87; // (the head's half-height)
const FRONT = 0.92; // (the forehead's place: this share of the half-depth in front of the middle)
const NOSE_LONG = 2.4; // the nose's cone: its base this far behind the measured tip (cm)

const sub = (a, b) => a.map((v, k) => v - b[k]);
const mid = (a, b) => a.map((v, k) => (v + b[k]) / 2);
const len = (a) => Math.hypot(...a);

/** The head's spheroid, in its own axes: { centre, half (its half-sizes) }, from the measured face (`parts`), else the usual. */
export function headShape(parts) {
  if (!parts?.chin) return { centre: HEAD_AT, half: HEAD };
  const hx = (len(sub(parts.cheeks[1], parts.cheeks[0])) / 2) * HEAD_WIDE;
  const hy = len(sub(parts.forehead, parts.chin)) * HEAD_TALL;
  const hz = hy * HEAD_DEEP;
  const centre = [(parts.cheeks[0][0] + parts.cheeks[1][0]) / 2, parts.chin[1] + hy, parts.forehead[2] - hz * FRONT];
  return { centre, half: [hx, hy, hz] };
}

/** The head's middle, in its own axes (see headShape). */
export const headCentre = (parts) => headShape(parts).centre;

/** The nose's tip, in the head's own axes: measured (`parts`), else the face model's. */
export const noseTip = (parts) => parts?.nose ?? NOSE.tip;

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
export function headEnvelope(project, centre = HEAD_AT, half = HEAD) {
  const pts = [];
  for (let i = -6; i <= 6; i++) {
    const phi = (i / 6) * (Math.PI / 2);
    for (let j = 0; j < 24; j++) {
      const th = (j / 24) * Math.PI * 2;
      const q = project([centre[0] + half[0] * Math.cos(phi) * Math.cos(th), centre[1] + half[1] * Math.sin(phi), centre[2] + half[2] * Math.cos(phi) * Math.sin(th)]);
      if (!q) return null;
      pts.push(q);
    }
  }
  return hull(pts);
}

const OPEN = 0.3; // the lids' usual gap, a share of the eye's width (the tracker's `open`): the oval drawn at EYE_RY

/**
 * Draws the head on `g` through `project` (the head's own [x, y, z] cm → [x, y] on the canvas, or
 * null). `rgb`: the head's colour ('r, g, b'); `lost`: out of frame (dotted, the eyes red); `open`:
 * the lids' gap (the tracker's), or undefined for open; `px`: line widths' scale (the canvas's pixels).
 */
export function drawHeadModel(g, project, { rgb, lost = false, open, mouth, parts, px = 1 }) {
  const dash = lost ? [2 * px, 4 * px] : [];
  const stroke = (pts, colour, width, closed = true) => {
    if (pts.some((q) => !q)) return;
    g.strokeStyle = colour;
    g.lineWidth = width * px;
    g.setLineDash(dash);
    g.beginPath();
    pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
    if (closed) g.closePath();
    g.stroke();
  };
  // an ellipse about `c` in the head's (a, b) plane (axis indices), radii ra, rb
  const ring = (c, a, b, ra, rb, n = 40) =>
    Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      const l = [...c];
      l[a] += Math.cos(t) * ra;
      l[b] += Math.sin(t) * rb;
      return project(l);
    });
  // an ellipse about `c` along `u` (radius ra) and the face's other way, across it (rb): u in the head's x–y plane
  const oval = (c, u, ra, rb, n = 24) => {
    const ux = u[0] / (Math.hypot(u[0], u[1]) || 1);
    const uy = u[1] / (Math.hypot(u[0], u[1]) || 1);
    return Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      const a = Math.cos(t) * ra;
      const b = Math.sin(t) * rb;
      return project([c[0] + ux * a - uy * b, c[1] + uy * a + ux * b, c[2]]);
    });
  };
  const { centre: O, half: H } = headShape(parts);
  stroke(ring(O, 2, 1, H[2], H[1]), `rgba(${rgb}, 0.45)`, 1);
  stroke(ring(O, 0, 2, H[0], H[2]), `rgba(${rgb}, 0.45)`, 1);
  stroke(ring(O, 0, 1, H[0], H[1]), `rgba(${rgb}, 0.9)`, 1.5);
  const outline = headEnvelope(project, O, H);
  if (outline) stroke(outline, `rgba(${rgb}, 0.7)`, 1.2);
  const feature = lost ? 'rgba(255, 110, 96, 0.6)' : EYE_COLOUR;
  // (a part measured: an oval through its two corners, as tall as the gap between the other two)
  const measured = (corners, gap, least, n) => {
    const u = sub(corners[1], corners[0]);
    return oval(mid(...corners), u, len(u) / 2, Math.max(least, len(sub(gap[1], gap[0])) / 2), n);
  };
  if (parts) for (const e of parts.eyes) stroke(measured(e.corners, e.lids, 0.02, 24), feature, 1.5);
  else {
    const ry = EYE_RY * (open == null ? 1 : Math.min(1.3, Math.max(0, open / OPEN)));
    for (const at of EYE_AT) stroke(ring(at, 0, 1, EYE_R, Math.max(0.02, ry), 24), feature, 1.5);
  }
  // the mouth: an oval, wider as it's stretched (a smile), taller as it opens (a sliver, shut)
  if (parts) stroke(measured(parts.mouth.corners, parts.mouth.lips, 0.15, 32), feature, 1.5);
  else {
    const mx = MOUTH.r * (mouth ? Math.min(1.5, Math.max(0.7, mouth.wide / MOUTH_WIDE)) : 1);
    const my = Math.max(0.15, mx * (mouth ? Math.min(1, mouth.open) : 0.06));
    stroke(ring(MOUTH.at, 0, 1, mx, my, 32), feature, 1.5);
  }
  // the nose: a cone back from its tip, along the head's forward
  const nose = noseTip(parts);
  const rim = ring(sub(nose, [0, 0, NOSE_LONG]), 0, 1, NOSE.r, NOSE.r, 16);
  const tip = project(nose);
  const faint = lost ? 'rgba(255, 110, 96, 0.4)' : 'rgba(79, 216, 168, 0.45)'; // (as faint and thin as the head's side rings)
  stroke(rim, faint, 1);
  for (let k = 0; k < rim.length; k += 4) stroke([rim[k], tip], faint, 1, false);
  g.setLineDash([]);
}
