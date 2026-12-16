// The display Eye Aiming looks at, as the player describes it in Calibrate Eye Aiming: its size, and where
// the camera sits on it. Kept in localStorage (one display: the one the camera is on).
//
// In the camera's own space (cm; the camera at the origin looking along -z, y up, x to the player's
// left, as MediaPipe gives it), the display lies in the camera's plane (z = 0):
//   - `cameraX`: how far the camera sits right of the display's middle, as the player faces it, so
//     the display's middle is at x = cameraX (the player's left is +x);
//   - `cameraY`: how far the camera sits above the display's top edge (below it, negative), so the
//     top edge is at y = -cameraY.
// Before a calibration, this is the mapping the live gaze is guessed by (the window taken as the
// whole display); the 3D map draws it, its edges and the camera dragged to fit.

const KEY = 'archery.eyeDisplay';

export const DISPLAY_DEFAULT = Object.freeze({ width: 52, height: 29, cameraX: 0, cameraY: 1, fov: 78 }); // (a 24″ monitor, the camera on top; a usual webcam's field of view)
export const DISPLAY_WIDTH = Object.freeze({ min: 10, max: 200, step: 0.5 });
export const DISPLAY_HEIGHT = Object.freeze({ min: 5, max: 150, step: 0.5 });
export const CAMERA_X = Object.freeze({ min: -80, max: 80, step: 0.5 });
export const CAMERA_Y = Object.freeze({ min: -80, max: 20, step: 0.5 });
/** The camera's field of view, corner to corner (degrees), as webcams' specifications give it. */
export const CAMERA_FOV = Object.freeze({ min: 30, max: 120, step: 1 });

/**
 * How much farther the head is than MediaPipe makes it, for diagonal `fov` and `aspect`: it places the
 * head as if the camera saw 63° up and down, and a narrower one shows the face bigger (so nearer).
 */
export const depthScale = (fov, aspect = 16 / 9) => Math.tan((63 * Math.PI) / 360) / fovTangents(fov, aspect).ty;

/** The tangents of half the camera's field of view across and up / down, for diagonal `fov` (degrees) and a picture `aspect` (width / height). */
export function fovTangents(fov, aspect = 16 / 9) {
  const t = Math.tan((fov * Math.PI) / 360) / Math.hypot(aspect, 1);
  return { tx: t * aspect, ty: t };
}

const clamp = (spec, v) => Math.min(spec.max, Math.max(spec.min, v));
const tenth = (v) => Math.round(v * 10) / 10;

/** `d` kept in range and rounded to a millimetre; missing values the defaults'. */
export function cleanDisplay(d) {
  const n = (k) => (Number.isFinite(d?.[k]) ? d[k] : DISPLAY_DEFAULT[k]);
  return {
    width: tenth(clamp(DISPLAY_WIDTH, n('width'))),
    height: tenth(clamp(DISPLAY_HEIGHT, n('height'))),
    cameraX: tenth(clamp(CAMERA_X, n('cameraX'))),
    cameraY: tenth(clamp(CAMERA_Y, n('cameraY'))),
    fov: Math.round(clamp(CAMERA_FOV, n('fov'))),
  };
}

export function loadDisplay() {
  try {
    return cleanDisplay(JSON.parse(localStorage.getItem(KEY)) ?? {});
  } catch {
    return { ...DISPLAY_DEFAULT };
  }
}

export const saveDisplay = (d) => localStorage.setItem(KEY, JSON.stringify(cleanDisplay(d)));

/** The display's edges in the camera's plane (cm): left and right x (the player's), top and bottom y. */
export const displayEdges = (d) => ({ l: d.cameraX + d.width / 2, r: d.cameraX - d.width / 2, t: -d.cameraY, b: -d.cameraY - d.height });

/** The display from its edges (as displayEdges gives them). */
export const fromEdges = (e) => ({ width: e.l - e.r, height: e.t - e.b, cameraX: (e.l + e.r) / 2, cameraY: -e.t });

/** Where the display's share (u across, v down) lies in the camera's plane (cm). */
export const displayPlane = (d) => (u, v) => ({ x: d.cameraX - (u - 0.5) * d.width, y: -d.cameraY - v * d.height });

/** The display as a mapping, for predictGaze (the plane to the display's shares, the usual eye gain). */
export const displayModel = (d) => ({
  center: [0.5, 0.02],
  gain: [2.5, 2.5],
  bx: [0.5 + d.cameraX / d.width, -1 / d.width, 0],
  by: [-d.cameraY / d.height, 0, -1 / d.height],
});

/** "3 cm right", "centred", …: the camera across, for its slider. */
export const cameraXLabel = (x) => (Math.abs(x) < 0.05 ? 'Centred' : `${Math.abs(x)} cm ${x > 0 ? 'Right' : 'Left'}`);
/** "1 cm above", "4 cm below": the camera's height against the top edge, for its slider. */
export const cameraYLabel = (y) => (Math.abs(y) < 0.05 ? 'On the Edge' : `${Math.abs(y)} cm ${y > 0 ? 'Above' : 'Below'}`);
