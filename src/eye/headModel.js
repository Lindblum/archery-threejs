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
// the head's middle against the face model's origin: set back, so its front is about the forehead's
// (the nose's tip, 6 cm in front, stands out of it: 4.5 cm back, the head sat too far forward on the face)
export const HEAD_AT = [0, 0, -6.5];
const NOSE_OUT = 4.5; // the nose's cone: how far its tip stands out of the head's surface (cm), its base on that surface

const sub = (a, b) => a.map((v, k) => v - b[k]);
const mid = (a, b) => a.map((v, k) => (v + b[k]) / 2);
const len = (a) => Math.hypot(...a);

// where each view's fit to the face puts the face model's origin's place: the head's middle as it was
// first placed (HEAD_AT before it was set back) and the face's middle against that (a little below and
// in front). The eyes, nose and mouth are drawn from it, as measured; the head about HEAD_AT.
export const FACE_AT = [0, -0.6, 2.75];
export const FIT_AT = [0, 0, -4.5];

/**
 * The head's spheroid, in its own axes: { centre, half (its half-sizes) }: the usual head's, whatever
 * the face (sizing it by the measured face put it off: each view fits the usual head to the face).
 */
export function headShape() {
  return { centre: HEAD_AT, half: HEAD };
}

/** The head's middle, in its own axes (see headShape). */
export const headCentre = () => HEAD_AT;

/**
 * The nose's cone, in the head's own axes: { base (on the head's surface), tip (NOSE_OUT out from it,
 * along the head's forward) }, at the measured nose's height (`parts`; across, on the head's middle,
 * where a nose is), else the face model's.
 */
export function noseCone(parts) {
  const { centre: O, half: H } = headShape();
  const y = parts?.nose ? parts.nose[1] : NOSE.tip[1];
  const z = O[2] + H[2] * Math.sqrt(Math.max(0, 1 - ((y - O[1]) / H[1]) ** 2));
  return { base: [0, y, z], tip: [0, y, z + NOSE_OUT] };
}

/** The nose's tip, in the head's own axes (see noseCone). */
export const noseTip = (parts) => noseCone(parts).tip;

/**
 * `parts` with the eyes and mouth moved across together so the eyes' middle is on the head's (x = 0):
 * what's measured off it is the measuring's error (a face is symmetric), not the face. Their shapes, as measured.
 */
function centred(parts) {
  if (!parts?.eyes) return parts;
  const corners = parts.eyes.flatMap((e) => e.corners);
  const dx = corners.reduce((sum, c) => sum + c[0], 0) / corners.length;
  const shift = (p) => [p[0] - dx, p[1], p[2]];
  const moved = (pair) => pair.map(shift);
  return {
    ...parts,
    eyes: parts.eyes.map((e) => ({ corners: moved(e.corners), lids: moved(e.lids) })),
    mouth: { corners: moved(parts.mouth.corners), lips: moved(parts.mouth.lips) },
  };
}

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
export function drawHeadModel(g, project, { rgb, lost = false, open, mouth, parts: raw, px = 1 }) {
  const parts = centred(raw);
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
  // a closed line on the head's surface, its far side (deeper than the head's middle, where the
  // projection gives a depth as a third value) dashed
  const ref = project(headShape().centre)?.[2];
  const surface = (pts, colour, width) => {
    if (pts.some((q) => !q)) return;
    if (lost || ref == null || pts.some((q) => q[2] == null)) return stroke(pts, colour, width);
    const far = pts.map((q, i) => (q[2] + pts[(i + 1) % pts.length][2]) / 2 > ref);
    g.strokeStyle = colour;
    g.lineWidth = width * px;
    for (const back of [false, true]) {
      g.setLineDash(back ? [3 * px, 3 * px] : []);
      g.beginPath();
      pts.forEach((q, i) => {
        if (far[i] !== back) return;
        const n = pts[(i + 1) % pts.length];
        if (i === 0 || far[i - 1] !== back) g.moveTo(q[0], q[1]);
        g.lineTo(n[0], n[1]);
      });
      g.stroke();
    }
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
  surface(ring(O, 2, 1, H[2], H[1]), `rgba(${rgb}, 0.45)`, 1);
  surface(ring(O, 0, 2, H[0], H[2]), `rgba(${rgb}, 0.45)`, 1);
  surface(ring(O, 0, 1, H[0], H[1]), `rgba(${rgb}, 0.9)`, 1.5);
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
  // the nose: a cone from the head's surface out along its forward
  const cone = noseCone(parts);
  const rim = ring(cone.base, 0, 1, NOSE.r, NOSE.r, 16);
  const tip = project(cone.tip);
  const faint = lost ? 'rgba(255, 110, 96, 0.4)' : 'rgba(79, 216, 168, 0.45)'; // (as faint and thin as the head's side rings)
  stroke(rim, faint, 1);
  for (let k = 0; k < rim.length; k += 4) stroke([rim[k], tip], faint, 1, false);
  g.setLineDash([]);
}
