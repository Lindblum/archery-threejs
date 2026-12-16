// The webcam eye tracker behind Controls → Eye Aiming: MediaPipe's face landmarker (478 points, the
// irises among them) run on each camera frame, boiled down to a few numbers that move with the
// gaze (features), which the calibration (calibration.js) maps onto the screen.
//
// Features: where each iris sits between its eye's corners (across, 0..1) and above or below the
// line between them (as a share of the eye's width), both eyes averaged; then the head's pose, from
// MediaPipe's facial transformation matrix: its rotation (9 numbers, the matrix's 3 × 3, column by
// column) and its place (3, in cm from the camera, which looks along -z, y up). calibration.js
// turns the eyes into a direction within the head, the head's pose into a ray, and the ray into a
// point on the screen.
import { depthScale, loadDisplay } from './display.js';

const MODEL = `${import.meta.env.BASE_URL}models/face_landmarker.task`;
// (the WebAssembly, served from the package: see vite.config.js)
const WASM = new URL('mediapipe', document.baseURI).href;

// Face mesh indices: each eye's corners, its lids' middles, its iris's centre
const EYES = [
  { corners: [33, 133], lids: [159, 145], iris: 468 }, // the person's right (the picture's left)
  { corners: [362, 263], lids: [386, 374], iris: 473 },
];
const BLINK = 0.14; // lids closer than this share of the eye's width: a blink (no sample)

let landmarkerPromise = null;
function getLandmarker() {
  landmarkerPromise ??= (async () => {
    // (loaded only when Eye Aiming is first used: most rounds never need it)
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks(WASM);
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFacialTransformationMatrixes: true,
    });
    try {
      return await FaceLandmarker.createFromOptions(files, options('GPU'));
    } catch {
      return await FaceLandmarker.createFromOptions(files, options('CPU'));
    }
  })();
  landmarkerPromise.catch(() => (landmarkerPromise = null));
  return landmarkerPromise;
}

/**
 * The cameras on this device: [{ deviceId, label }]. Until the page has been allowed a camera, the
 * browser hides them: a single entry with no id or name stands for them all (see allowCameras).
 */
export async function listCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput').map((d) => ({ deviceId: d.deviceId, label: d.label }));
}

/** Asks to use a camera (the browser's prompt), so the cameras can be listed by name; lets it go again at once. */
export async function allowCameras() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  stream.getTracks().forEach((t) => t.stop());
}

/** A camera that couldn't be opened: why, in words. */
export function cameraError(e) {
  if (e?.name === 'NotAllowedError') return 'The camera was not allowed (the camera icon in the address bar lets it be)';
  if (e?.name === 'NotReadableError' || e?.name === 'TrackStartError' || e?.name === 'AbortError')
    return 'The camera is busy: another app has it open (OBS, Teams, Zoom, the Camera app…). Close it there, then choose the camera again';
  if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return 'That camera is gone: unplugged, or listed under a new id. Choose it again';
  return e?.message || String(e);
}

/**
 * One camera, watched. `start(deviceId)` opens it and runs the landmarker on every frame; `latest`
 * is the last frame's { time, face, blink, features, points (the eye points, for drawing), outline (the face's ellipse) }.
 */
export class EyeTracker {
  constructor() {
    this.fov = loadDisplay().fov; // (the camera's diagonal field of view: setFov)
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.stream = null;
    this.deviceId = null;
    this.latest = null;
    this.status = 'off'; // 'off' | 'starting' | 'on' | 'error'
    this.error = null;
    this.listeners = new Set();
    this.running = false;
    this.lastVideoTime = -1;
    this.gen = 0;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setStatus(status, error = null) {
    this.status = status;
    this.error = error;
    this.listeners.forEach((l) => l('status'));
  }

  async start(deviceId) {
    if (this.deviceId === deviceId && this.status !== 'off' && this.status !== 'error') return;
    this.stop();
    this.deviceId = deviceId;
    const gen = ++this.gen; // (a later start or stop makes this one stale)
    this.setStatus('starting');
    try {
      const [stream, landmarker] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        }),
        getLandmarker(),
      ]);
      if (gen !== this.gen) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      this.landmarker = landmarker;
      this.video.srcObject = stream;
      // (not awaited: the loop waits for frames itself, and play() can stay pending a while)
      this.video.play().catch(() => {});
      this.running = true;
      this.setStatus('on');
      this.loop();
    } catch (e) {
      if (gen !== this.gen) return; // (stale: its failure is no one's)
      this.deviceId = null;
      this.setStatus('error', cameraError(e));
    }
  }

  stop() {
    this.gen++;
    this.running = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.deviceId = null;
    this.latest = null;
    if (this.status !== 'off') this.setStatus('off');
  }

  loop() {
    if (!this.running) return;
    const next = () => (this.video.requestVideoFrameCallback ? this.video.requestVideoFrameCallback(() => this.loop()) : requestAnimationFrame(() => this.loop()));
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      try {
        const result = this.landmarker.detectForVideo(v, performance.now());
        this.latest = this.read(result, v.videoWidth, v.videoHeight);
        this.listeners.forEach((l) => l('frame'));
      } catch {
        // (a frame the landmarker couldn't take: the next one will do)
      }
    }
    next();
  }

  /** One frame's landmarks boiled down (see the top of the file). */
  read(result, w, h) {
    const time = performance.now();
    const marks = result.faceLandmarks?.[0];
    if (!marks) return { time, face: false };
    const P = (i) => ({ x: marks[i].x * w, y: marks[i].y * h });
    let ex = 0;
    let ey = 0;
    let open = 0;
    const points = [];
    for (const eye of EYES) {
      let [a, b] = eye.corners.map(P);
      if (a.x > b.x) [a, b] = [b, a]; // (left to right in the picture)
      const ux = b.x - a.x;
      const uy = b.y - a.y;
      const w2 = ux * ux + uy * uy;
      const len = Math.sqrt(w2);
      const iris = P(eye.iris);
      const [top, bottom] = eye.lids.map(P);
      ex += ((iris.x - a.x) * ux + (iris.y - a.y) * uy) / w2;
      // (below the corners' line: positive; across the eye's width)
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      ey += ((iris.x - mx) * -uy + (iris.y - my) * ux) / w2;
      open += Math.hypot(top.x - bottom.x, top.y - bottom.y) / len;
      points.push(a, b, iris, top, bottom);
    }
    ex /= 2;
    ey /= 2;
    open /= 2;
    const m = result.facialTransformationMatrixes?.[0]?.data;
    if (!m) return { time, face: false };
    const rotation = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
    // MediaPipe places the head as if the camera saw 63° up and down; a narrower one shows the face
    // bigger, so it's put too near: its distance scaled by the real field of view (across and up are
    // right as they are: they scale with the distance and the narrower view alike)
    const depth = depthScale(this.fov, w / h);
    const place = [m[12], m[13], m[14] * depth];
    // the face's outline in the picture: an ellipse from the forehead (10) to the chin (152), as wide
    // as cheek (234) to cheek (454), turned with the head; centre in shares, radii in shares of the width
    const [top, chin, cl, cr] = [10, 152, 234, 454].map(P);
    const outline = {
      x: (top.x + chin.x + cl.x + cr.x) / 4 / w,
      y: (top.y + chin.y + cl.y + cr.y) / 4 / h,
      rx: Math.hypot(cr.x - cl.x, cr.y - cl.y) / 2 / w,
      ry: Math.hypot(chin.x - top.x, chin.y - top.y) / 2 / w,
      angle: Math.atan2(chin.y - top.y, chin.x - top.x) - Math.PI / 2,
      aspect: h / w,
    };
    return {
      time,
      face: true,
      outline,
      blink: open < BLINK,
      open,
      features: [ex, ey, ...rotation, ...place],
      points: points.map((p) => ({ x: p.x / w, y: p.y / h })),
    };
  }
}
