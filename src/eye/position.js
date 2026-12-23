// Whether the head is where Head Turning can track it well: the setup before calibrating and the warning
// while the dots run. The player sits as they'll play; only the tracker's limits ask them to move:
// too near or too far, or the eyes near the picture's edge. (The calibration follows the head, so
// no particular place is needed; the last calibration's place is shown only as a reminder.)
// In the camera's space (cm): x to the player's left, y up, z toward the player (negative).

import { depthScale, fovTangents } from './display.js';

export const NEAREST = 35; // (nearer, or farther than FARTHEST, the tracker loses accuracy)
export const FARTHEST = 95;
const EDGE = 0.07; // the eyes within this share of the picture's edge: near its edge

const SEAT_KEY = 'archery.eyeSeat';

/** The place the player set as theirs for `camera` (a deviceId): { outline, place }, or null. */
export function loadSeat(camera) {
  try {
    return (camera && JSON.parse(localStorage.getItem(SEAT_KEY))?.[camera]) || null;
  } catch {
    return null;
  }
}

/**
 * Sets `latest` (the tracker's frame) as the player's place for `camera`, its distance made with
 * Camera FoV `fov` (kept with it, so a later FoV puts it right), and `envelope`, the head's outline
 * in the picture (EyeWizard.jsx's headOutline), drawn as the place; `place`, the head's (cm), if not
 * the frame's own (a steadied one); the seat, or null. It's home for Head Tracking too.
 */
export function saveSeat(camera, latest, fov, envelope = null, place = null) {
  if (!camera || !latest?.face || !latest.outline) return null;
  const seat = { outline: latest.outline, place: place ?? headPlace(latest.features), fov, envelope };
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem(SEAT_KEY)) ?? {};
  } catch {}
  localStorage.setItem(SEAT_KEY, JSON.stringify({ ...all, [camera]: seat }));
  return seat;
}

/**
 * Where `seat`'s head is (cm) with Camera FoV `fov` now: its distance rescaled from the FoV it was set
 * with (one set before there was a FoV: MediaPipe's own distance); or null.
 */
export function seatPlace(seat, fov, aspect = 16 / 9) {
  if (!seat?.place) return null;
  const k = depthScale(fov, aspect) / (seat.fov ? depthScale(seat.fov, seat.outline?.aspect ? 1 / seat.outline.aspect : aspect) : 1);
  return [seat.place[0], seat.place[1], seat.place[2] * k];
}

/** Whether the face's `outline` sits in `seat`'s: its middle within 40% of the face's half-width, its size within 12%. */
export function atSeat(outline, seat) {
  const s = seat?.outline;
  if (!outline || !s) return false;
  const dx = outline.x - s.x;
  const dy = (outline.y - s.y) * (s.aspect ?? 9 / 16);
  return Math.hypot(dx, dy) < 0.4 * s.rx && Math.abs(outline.rx / s.rx - 1) < 0.12;
}

const ZONE_SLACK = 7;

/**
 * The distances from the camera (cm) the head belongs between: the tracker's limits, narrowed to the
 * calibration's head `zone` (with zoneCheck's slack) where there is one: { near, far }.
 */
export function headRange(zone) {
  if (!zone) return { near: NEAREST, far: FARTHEST };
  return { near: Math.max(NEAREST, -(zone.max[2] + ZONE_SLACK)), far: Math.min(FARTHEST, -(zone.min[2] - ZONE_SLACK)) };
}

/**
 * Where `head` ([x, y, z] cm) stands against a calibration's head `zone` ({ min, max }): null within it
 * (2 cm of padding, 5 more of slack), else which way it's out: 'Too close', 'Too far', 'Too far left',
 * 'Too far right', 'Too high' or 'Too low' (nearness first).
 */
export function zoneCheck(head, zone) {
  if (!head || !zone) return null;
  const out = (k) => (head[k] < zone.min[k] - ZONE_SLACK ? -1 : head[k] > zone.max[k] + ZONE_SLACK ? 1 : 0);
  // (z is toward the player, negative: lower is farther; x is the player's left)
  if (out(2)) return out(2) < 0 ? 'Too far' : 'Too close';
  if (out(0)) return out(0) > 0 ? 'Too far left' : 'Too far right';
  if (out(1)) return out(1) > 0 ? 'Too high' : 'Too low';
  return null;
}

/** The head's place in `features` (cm). */
export const headPlace = (features) => features.slice(11, 14);

/** Where the head was for `model` (its head zone's middle), or null. */
export const lastPlace = (model) => model?.head?.mean ?? null;

/**
 * Whether the head in `latest` (the tracker's frame) is within the tracker's limits: { ok, moves
 * ('closer' or 'back'), edge (the eyes near the picture's edge) }, or null with no face.
 */
export function headCheck(latest) {
  if (!latest?.face) return null;
  const d = -headPlace(latest.features)[2];
  const moves = d < NEAREST ? ['back'] : d > FARTHEST ? ['closer'] : [];
  const edge = latest.points.some((p) => p.x < EDGE || p.x > 1 - EDGE || p.y < EDGE || p.y > 1 - EDGE);
  return { ok: moves.length === 0 && !edge, moves, edge };
}

/** "Move closer to the camera", …: the moves in words (null if none). */
export function movesText(check) {
  if (!check) return null;
  const words = [...check.moves.map((m) => (m === 'back' ? 'back from the camera' : 'closer to the camera')), ...(check.edge ? ['toward the middle of the picture'] : [])];
  if (!words.length) return null;
  return `Move ${words.join(' and ')}`;
}

/**
 * Where `place` ([x, y, z] cm) falls in the camera's picture, as shares (u across the raw picture, v down) and the
 * face's half-size there: { u, v, ru, rv }, for a video `vw` × `vh`. Rough: the webcam's field of view
 * is the Camera Field of View setting's (`fov`, diagonal degrees).
 */
export function placeInPicture(place, vw, vh, fov = 78) {
  const { tx: tanH, ty: tanV } = fovTangents(fov, vw / vh);
  const d = -place[2];
  return {
    u: 0.5 + place[0] / d / tanH / 2,
    v: 0.5 - place[1] / d / tanV / 2,
    ru: 7.5 / d / tanH / 2,
    rv: 10.5 / d / tanV / 2,
  };
}

/** The head zone of calibration `samples` ([{ f }]): { mean, min, max } (cm). */
export function headZone(samples) {
  const places = samples.map((s) => headPlace(s.f));
  const mean = [0, 1, 2].map((k) => places.reduce((sum, p) => sum + p[k], 0) / places.length);
  const min = [0, 1, 2].map((k) => Math.min(...places.map((p) => p[k])));
  const max = [0, 1, 2].map((k) => Math.max(...places.map((p) => p[k])));
  return { mean, min, max };
}
