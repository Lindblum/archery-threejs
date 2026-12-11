// Where the head should be for Eye Aim, and how far off it is: the setup before calibrating (arrows
// on the camera's picture, Start once in place) and the warning while the dots run.
//
// The place to be is this camera's last calibration's (its head zone's middle), or, before any, a
// usual one: straight out from the camera, a little below it, about 60 cm away. In the camera's
// space (cm): x to the player's left, y up, z toward the player (negative).

const TYPICAL = [0, -6, -60];
const TOLERANCE = [8, 8, 14]; // how far off (cm), across, up / down, near / far, still counts as in place
const NEAREST = 35; // (nearer, or farther than FARTHEST, the tracker loses accuracy, whatever the target)
const FARTHEST = 95;
const EDGE = 0.07; // the eyes within this share of the picture's edge: near its edge
export const CAMERA_HFOV = 60; // degrees across: a typical webcam's (the picture's mark is only a guide)

/** The head's place in `features` (cm). */
export const headPlace = (features) => features.slice(11, 14);

/** Where to put the head: `model`'s head zone's middle, or the usual place. */
export const targetPlace = (model) => model?.head?.mean ?? TYPICAL;

/**
 * How the head in `latest` (the tracker's frame) stands against `target` ([x, y, z] cm): { ok, moves
 * (the player's ways to move: 'left', 'right', 'up', 'down', 'closer', 'back'), edge (the eyes near the
 * picture's edge) }, or null with no face. `slack` widens the tolerance (2: twice as loose).
 */
export function headCheck(latest, target, slack = 1) {
  if (!latest?.face) return null;
  const [x, y, z] = headPlace(latest.features);
  const moves = [];
  // (x is the player's left: too far that way, they move right)
  if (x - target[0] > TOLERANCE[0] * slack) moves.push('right');
  else if (target[0] - x > TOLERANCE[0] * slack) moves.push('left');
  if (y - target[1] > TOLERANCE[1] * slack) moves.push('down');
  else if (target[1] - y > TOLERANCE[1] * slack) moves.push('up');
  const d = -z;
  if (d < -target[2] - TOLERANCE[2] * slack || d < NEAREST) moves.push('back');
  else if (d > -target[2] + TOLERANCE[2] * slack || d > FARTHEST) moves.push('closer');
  const edge = latest.points.some((p) => p.x < EDGE || p.x > 1 - EDGE || p.y < EDGE || p.y > 1 - EDGE);
  return { ok: moves.length === 0 && !edge, moves, edge };
}

/** "Move left and back", "Move closer": the moves in words (null if none). */
export function movesText(check) {
  if (!check) return null;
  if (check.edge && !check.moves.length) return 'Move toward the middle of the picture';
  if (!check.moves.length) return null;
  const words = check.moves;
  return `Move ${words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]}`;
}

/**
 * Where `target` falls in the camera's picture, as shares (u across the raw picture, v down) and the
 * face's half-size there: { u, v, ru, rv }, for a video `vw` × `vh`. Rough: the webcam's field of view
 * is a guess (CAMERA_HFOV).
 */
export function targetInPicture(target, vw, vh) {
  const tanH = Math.tan((CAMERA_HFOV * Math.PI) / 360);
  const tanV = (tanH * vh) / vw;
  const d = -target[2];
  return {
    u: 0.5 + target[0] / d / tanH / 2,
    v: 0.5 - target[1] / d / tanV / 2,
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
