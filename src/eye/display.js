// The display Head Turning looks at, as the player describes it in Calibrate Head Turning: its size, and where
// the camera sits on it. Kept in localStorage (one display: the one the camera is on).
//
// In the camera's own space (cm; the camera at the origin looking along -z, y up, x to the player's
// left, as MediaPipe gives it), the display is a rectangle facing the player:
//   - `cameraX`: how far the camera sits right of the display's middle, as the player faces it, so
//     the display's middle is at x = cameraX (the player's left is +x);
//   - `cameraY`: how far the camera sits above the display's top edge (below it, negative), so the
//     top edge is at y = -cameraY;
//   - `cameraZ`: how far the camera sits forward of the display's face, toward the player (behind
//     it, negative), so the display lies in the plane z = cameraZ (the player at negative z).
// Before a calibration, this is the mapping the live gaze is guessed by (the window taken as the
// whole display); the 3D map draws it, its edges and the camera dragged to fit.

const KEY = 'archery.eyeDisplay';

export const DISPLAY_DEFAULT = Object.freeze({ width: 52, height: 29, cameraX: 0, cameraY: 1, cameraZ: 0, tilt: 0, pan: 0, fov: 78 }); // (a 24″ monitor, the camera on top; a usual webcam's field of view)
export const DISPLAY_WIDTH = Object.freeze({ min: 10, max: 200, step: 0.5 });
export const DISPLAY_HEIGHT = Object.freeze({ min: 5, max: 150, step: 0.5 });
export const CAMERA_X = Object.freeze({ min: -80, max: 80, step: 0.5 });
export const CAMERA_Y = Object.freeze({ min: -80, max: 20, step: 0.5 });
export const CAMERA_Z = Object.freeze({ min: -30, max: 30, step: 0.5 });
/** The camera's aim against the display's facing (degrees): tilted up (+) or down, panned to your right (+) or left. */
export const CAMERA_TILT = Object.freeze({ min: -45, max: 45, step: 1 });
export const CAMERA_PAN = Object.freeze({ min: -45, max: 45, step: 1 });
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

/** The display's aspect (width / height), from its resolution as the browser reports it. */
export const screenAspect = () => (screen.width > 0 && screen.height > 0 ? screen.width / screen.height : 16 / 9);

/** `d` with its other side fitted to the display's aspect: its height from its width (keep 'width'), or the reverse. */
export const fitAspect = (d, keep = 'width') =>
  keep === 'height' ? { ...d, width: d.height * screenAspect() } : { ...d, height: d.width / screenAspect() };

const clamp = (spec, v) => Math.min(spec.max, Math.max(spec.min, v));
const tenth = (v) => Math.round(v * 10) / 10;

/** `d` kept in range and rounded to a millimetre; missing values the defaults'. */
export function cleanDisplay(d) {
  // (its height always the width's at the display's aspect, which the browser knows)
  const n = (k) => (k === 'height' ? fitAspect({ width: n('width') }).height : Number.isFinite(d?.[k]) ? d[k] : DISPLAY_DEFAULT[k]);
  return {
    width: tenth(clamp(DISPLAY_WIDTH, n('width'))),
    height: tenth(clamp(DISPLAY_HEIGHT, n('height'))),
    cameraX: tenth(clamp(CAMERA_X, n('cameraX'))),
    cameraY: tenth(clamp(CAMERA_Y, n('cameraY'))),
    cameraZ: tenth(clamp(CAMERA_Z, n('cameraZ'))),
    tilt: Math.round(clamp(CAMERA_TILT, n('tilt'))),
    pan: Math.round(clamp(CAMERA_PAN, n('pan'))),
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

/** The display's edges (cm): left and right x (the player's), top and bottom y; its plane z = cameraZ. */
export const displayEdges = (d) => ({ l: d.cameraX + d.width / 2, r: d.cameraX - d.width / 2, t: -d.cameraY, b: -d.cameraY - d.height });

/** The display from its edges (as displayEdges gives them). */
export const fromEdges = (e) => ({ width: e.l - e.r, height: e.t - e.b, cameraX: (e.l + e.r) / 2, cameraY: -e.t });

/** Where the display's share (u across, v down) lies in the camera's space (cm). */
export const displayPlane = (d) => (u, v) => ({ x: d.cameraX - (u - 0.5) * d.width, y: -d.cameraY - v * d.height, z: d.cameraZ ?? 0 });

/** The display as a mapping, for predictGaze (the plane to the display's shares: the face's ray where it meets it). */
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
/**
 * The camera's turn against the display (its Camera Tilt and Pan), or null when it faces straight out:
 * { toDisplay(v), toCamera(v) } turn a vector from the camera's own axes (the tracker's) to the
 * display's (x to the player's left, y up, z out of the display's back), and back. Tilted up, the
 * camera's view axis (-z) points up; panned right, toward the player's right (-x).
 */
export function cameraTurn(d) {
  const t = ((d?.tilt ?? 0) * Math.PI) / 180;
  const p = ((d?.pan ?? 0) * Math.PI) / 180;
  if (!t && !p) return null;
  const [ct, st, cp, sp] = [Math.cos(t), Math.sin(t), Math.cos(p), Math.sin(p)];
  return {
    toDisplay: ([x, y, z]) => {
      const y1 = ct * y - st * z;
      const z1 = st * y + ct * z;
      return [cp * x + sp * z1, y1, -sp * x + cp * z1];
    },
    toCamera: ([x, y, z]) => {
      const x1 = cp * x - sp * z;
      const z1 = sp * x + cp * z;
      return [x1, ct * y + st * z1, -st * y + ct * z1];
    },
  };
}

/** "5° Up", "Level": the camera's tilt, for its slider. */
export const cameraTiltLabel = (t) => (Math.abs(t) < 0.5 ? 'Level' : `${Math.abs(t)}° ${t > 0 ? 'Up' : 'Down'}`);
/** "5° Right", "Straight": the camera's pan (as you face it), for its slider. */
export const cameraPanLabel = (p) => (Math.abs(p) < 0.5 ? 'Straight' : `${Math.abs(p)}° ${p > 0 ? 'Right' : 'Left'}`);

/** "2 cm Forward", "Flush": the camera against the display's face, toward you or behind it, for its slider. */
export const cameraZLabel = (z) => (Math.abs(z) < 0.05 ? 'Flush' : `${Math.abs(z)} cm ${z > 0 ? 'Forward' : 'Back'}`);
