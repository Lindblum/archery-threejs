// Controls → Calibrate Eye Aim: the whole window, a red dot travelling round it. The player
// follows it with their eyes; at each stop the tracker's features are sampled while the dot
// shrinks, and it turns green when it has enough (a stop where the eyes can't be seen is tried
// again). Then the mapping is made (calibration.js) and shown: each point, where the mapping
// guesses it, and a live dot where you look now, to try it. Use it, redo it, or cancel.
// Beside the steps, the camera's picture and the 3D awareness map (awarenessMap.js): the screen,
// the camera, the head, the eyes and their sight lines as Eye Aim sees them, turned by a drag or
// the right stick.
//
// Keys: Space / Enter (or the pad's A) go on, R (or X) redoes, Esc (or B) cancels.

import { useEffect, useRef, useState } from 'react';
import { CALIBRATION_POINTS, GazeFilter, fitCalibration, predictGaze } from './calibration.js';
import { playTick, playScore } from '../sound.js';
import { defaultMapView, drawAwarenessMap } from './awarenessMap.js';

const MOVE_S = 0.7; // the dot travelling to its next stop
const SETTLE_S = 0.45; // then still, before sampling (the eyes catching up)
const WANT = 24; // samples per stop...
const GIVE_UP_S = 3; // ...gathered within this long, or the stop is tried again
const MIN_SAMPLES = 10; // (at least this many to keep a stop)
const TRIES = 3;

const GOOD = 0.05; // a mean miss under this share of the width: good
const FAIR = 0.09; // ...under this: usable

/** A, B, X pressed this frame on any pad (standard mapping), read by polling. */
function padEdges(was) {
  const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
  const now = [0, 1, 2].map((i) => pads.some((p) => p.buttons[i]?.pressed));
  const edges = { a: now[0] && !was[0], b: now[1] && !was[1], x: now[2] && !was[2] };
  return { edges, now };
}

/** (development only, for screenshots: ?simtest stands in a face, turned a little, looking down and left) */
const FAKE_FACE = import.meta.env.DEV && new URLSearchParams(location.search).has('simtest');
function fakeFrame() {
  const yaw = 0.25 + Math.sin(performance.now() / 1500) * 0.1;
  const pitch = -0.15;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return { time: performance.now(), face: true, features: [0.58, 0.06, cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp, 8, -10, -58], points: [] };
}

export default function EyeWizard({ tracker, smoothing, previous, onDone, onCancel }) {
  const canvas = useRef(null);
  const preview = useRef(null);
  const map = useRef(null);
  const mapView = useRef(defaultMapView());
  const [phase, setPhase] = useState('intro'); // 'intro' | 'points' | 'result'
  const [face, setFace] = useState(false);
  const [, setStatus] = useState(tracker.status); // (drawn again as the camera starts, or fails)
  useEffect(() => tracker.subscribe((what) => what === 'status' && setStatus(tracker.status)), [tracker]);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState(null);
  const run = useRef(null); // the sampling's state, in the animation loop
  const actions = useRef({});

  const start = () => {
    playTick();
    run.current = { index: 0, t: 0, from: [0.5, 0.5], tries: 0, samples: [], all: [] };
    setResult(null);
    setMessage('');
    setPhase('points');
  };
  const use = () => {
    if (!result) return;
    playTick();
    onDone(result);
  };
  const cancel = () => {
    playTick();
    onCancel();
  };
  actions.current = { start, use, cancel, phase, face, result };
  const previousRef = useRef(previous);
  previousRef.current = previous;
  // a drag on the map turns it
  const drag = useRef(null);
  const onMapDown = (e) => {
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMapMove = (e) => {
    if (!drag.current) return;
    const v = mapView.current;
    v.yaw += (e.clientX - drag.current.x) * 0.01;
    v.pitch = Math.max(-1.4, Math.min(1.4, v.pitch + (e.clientY - drag.current.y) * 0.01));
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onMapUp = () => (drag.current = null);

  // keys
  useEffect(() => {
    const onKey = (e) => {
      const a = actions.current;
      e.stopPropagation();
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'Backspace') a.cancel();
      else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        if (a.phase === 'intro' && a.face) a.start();
        else if (a.phase === 'result') a.use();
      } else if (e.code === 'KeyR' && a.phase === 'result') a.start();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // the loop: the pad, the dot, the sampling, the live gaze and the camera preview
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let was = [];
    const filter = new GazeFilter();
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const a = actions.current;
      const pad = padEdges(was);
      was = pad.now;
      if (pad.edges.b) a.cancel();
      if (pad.edges.a) {
        if (a.phase === 'intro' && a.face) a.start();
        else if (a.phase === 'result') a.use();
      }
      if (pad.edges.x && a.phase === 'result') a.start();
      // the right stick turns the map
      for (const p of navigator.getGamepads?.() ?? []) {
        if (!p?.connected) continue;
        const [, , rx = 0, ry = 0] = p.axes;
        if (Math.abs(rx) > 0.15) mapView.current.yaw += rx * dt * 2;
        if (Math.abs(ry) > 0.15) mapView.current.pitch = Math.max(-1.4, Math.min(1.4, mapView.current.pitch + ry * dt * 1.5));
      }

      const latest = FAKE_FACE && !tracker.latest?.face ? fakeFrame() : tracker.latest;
      const seen = Boolean(latest?.face);
      if (seen !== a.face) setFace(seen);
      const c = canvas.current;
      if (!c) return;
      const w = (c.width = c.clientWidth * devicePixelRatio);
      const h = (c.height = c.clientHeight * devicePixelRatio);
      const g = c.getContext('2d');
      g.clearRect(0, 0, w, h);
      const r = devicePixelRatio;

      if (a.phase === 'points' && run.current) step(run.current, dt, latest, g, w, h, r);
      if (a.phase === 'result' && a.result) {
        drawResult(g, a.result, w, h, r);
        if (latest?.face && !latest.blink && predictGaze(a.result, latest.features)) {
          const guess = predictGaze(a.result, latest.features);
          const p = guess && filter.filter(guess, latest.time, smoothing);
          g.fillStyle = 'rgba(90, 160, 255, 0.9)';
          g.strokeStyle = '#fff';
          g.lineWidth = 2 * r;
          g.beginPath();
          g.arc(p.x * w, p.y * h, 11 * r, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
      }
      if (a.phase !== 'points') {
        drawPreview(preview.current, tracker, latest);
        drawAwarenessMap(map.current, latest, a.result ?? previousRef.current, mapView.current);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [tracker, smoothing]);

  /** The dot's journey: travel, settle, sample; then the next stop, or the mapping. */
  function step(s, dt, latest, g, w, h, r) {
    const to = CALIBRATION_POINTS[s.index];
    s.t += dt;
    const ease = (k) => k * k * (3 - 2 * k);
    const k = Math.min(1, s.t / MOVE_S);
    const x = s.from[0] + (to[0] - s.from[0]) * ease(k);
    const y = s.from[1] + (to[1] - s.from[1]) * ease(k);
    const sampling = s.t > MOVE_S + SETTLE_S;
    if (sampling && latest?.face && !latest.blink && latest.time !== s.lastTime) {
      s.lastTime = latest.time;
      s.samples.push({ f: latest.features, x: to[0], y: to[1] });
    }
    const progress = Math.min(1, s.samples.length / WANT);
    // the dot: red, a ring closing in as the samples come; a pinpoint to look at
    const px = x * w;
    const py = y * h;
    g.fillStyle = progress >= 1 ? '#4fd8a8' : '#ff3b30';
    g.beginPath();
    g.arc(px, py, 13 * r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    g.lineWidth = 2 * r;
    g.beginPath();
    g.arc(px, py, (13 + 22 * (1 - progress)) * r, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#000';
    g.beginPath();
    g.arc(px, py, 2.5 * r, 0, Math.PI * 2);
    g.fill();
    // progress: which stop of how many
    g.fillStyle = 'rgba(232, 236, 242, 0.55)';
    g.font = `${13 * r}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.fillText(`${s.index + 1} / ${CALIBRATION_POINTS.length}`, w / 2, h - 18 * r);

    const done = s.samples.length >= WANT;
    const late = sampling && s.t > MOVE_S + SETTLE_S + GIVE_UP_S;
    if (!done && !late) return;
    const advance = done || s.samples.length >= MIN_SAMPLES || s.tries + 1 >= TRIES;
    if (advance) {
      if (s.samples.length >= MIN_SAMPLES) {
        s.all.push(...s.samples);
        playTick();
      }
      setMessage('');
      s.index++;
      s.tries = 0;
    } else {
      s.tries++;
      setMessage("Can't see your eyes well: look at the dot, face lit, and keep your eyes open");
    }
    s.from = [x, y];
    s.t = advance ? 0 : MOVE_S; // (tried again: in place, no travelling)
    s.samples = [];
    if (s.index < CALIBRATION_POINTS.length) return;
    const stops = new Set(s.all.map((p) => `${p.x},${p.y}`)).size;
    run.current = null;
    if (stops < 9) {
      setMessage('Too few of the dots were seen to make a mapping. Check the camera sees both eyes, then try again.');
      setPhase('intro');
      return;
    }
    let fitted;
    try {
      fitted = fitCalibration(s.all, w / h);
    } catch (e) {
      setMessage(`${e.message}. Check the camera sees your whole face, then try again.`);
      setPhase('intro');
      return;
    }
    setResult({ ...fitted, aspect: w / h, points: stops, at: Date.now(), width: w / r });
    playScore(fitted.error < GOOD ? 10 : 8);
    setPhase('result');
  }

  const quality = result ? (result.error < GOOD ? 'Good' : result.error < FAIR ? 'Usable' : 'Poor') : null;
  return (
    <div className="eye-wizard">
      <canvas ref={canvas} className="eye-wizard-canvas" />
      {phase !== 'points' && (
        <div className="eye-wizard-card card">
          <h1>{phase === 'result' ? `Eye Aim: ${quality}` : 'Calibrate Eye Aim'}</h1>
          <canvas ref={preview} className="eye-preview" width={640} height={360} />
          <canvas
            ref={map}
            className="eye-map"
            onPointerDown={onMapDown}
            onPointerMove={onMapMove}
            onPointerUp={onMapUp}
            onPointerCancel={onMapUp}
            onDoubleClick={() => (mapView.current = defaultMapView())}
            title="Drag (or the right stick) to turn it; double-click to set it straight"
          />
          <p className="eye-face">{tracker.status === 'on' ? (face ? 'Face found' : 'Looking for your face…') : tracker.status === 'error' ? tracker.error : 'Starting the camera…'}</p>
          {phase === 'intro' ? (
            <>
              <p className="note">
                Sit as you will play, your face lit and both eyes in view. Follow the red dot and look at its centre until it turns green. Your head
                needn't be still: let it move naturally, even turn a little toward the far dots; the mapping follows the head as well as the eyes. {CALIBRATION_POINTS.length} dots, about 30 seconds.
              </p>
              <p className="note">The mapping is made for this window: calibrate at the size you'll play at (full screen is best).</p>
            </>
          ) : (
            <p className="note">
              It misses by about <b>{Math.round(result.error * result.width)} px</b> ({(result.error * 100).toFixed(1)}% of the width), judged on each dot with
              the others' mapping. White crosses are the dots; blue rings, its guesses; the blue dot, where you look now. Under 5% is good, under 9% usable.
            </p>
          )}
          {message && <p className="note error">{message}</p>}
          <div className="card-buttons">
            {phase === 'intro' ? (
              <button className="menu-btn primary" disabled={!face} onClick={start}>
                Start
              </button>
            ) : (
              <>
                <button className="menu-btn primary" onClick={use}>
                  Use It
                </button>
                <button className="menu-btn" onClick={start}>
                  Redo
                </button>
              </>
            )}
            <button className="menu-btn" onClick={cancel}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {phase === 'points' && message && <p className="eye-wizard-message">{message}</p>}
    </div>
  );
}

/** The result: each dot a white cross, the mapping's guess for it a blue ring, joined. */
function drawResult(g, result, w, h, r) {
  for (const p of result.perPoint) {
    const x = p.x * w;
    const y = p.y * h;
    const gx = p.gx * w;
    const gy = p.gy * h;
    g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    g.lineWidth = 1.5 * r;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(gx, gy);
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 2 * r;
    g.beginPath();
    g.moveTo(x - 8 * r, y);
    g.lineTo(x + 8 * r, y);
    g.moveTo(x, y - 8 * r);
    g.lineTo(x, y + 8 * r);
    g.stroke();
    g.strokeStyle = '#5aa0ff';
    g.beginPath();
    g.arc(gx, gy, 7 * r, 0, Math.PI * 2);
    g.stroke();
  }
}

/** The camera's picture, mirrored (as a mirror is), the eye points over it. */
function drawPreview(c, tracker, latest) {
  if (!c) return;
  const g = c.getContext('2d');
  const v = tracker.video;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  if (v.readyState < 2) return;
  // (cover the box, cut to its aspect)
  const s = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
  const dw = v.videoWidth * s;
  const dh = v.videoHeight * s;
  const ox = (c.width - dw) / 2;
  const oy = (c.height - dh) / 2;
  g.save();
  g.translate(c.width, 0);
  g.scale(-1, 1);
  g.drawImage(v, ox, oy, dw, dh);
  if (latest?.face) {
    latest.points.forEach((p, i) => {
      g.fillStyle = i % 5 === 2 ? '#4fd8a8' : '#ffc85a';
      g.beginPath();
      g.arc(ox + p.x * dw, oy + p.y * dh, i % 5 === 2 ? 3 : 2, 0, Math.PI * 2);
      g.fill();
    });
  }
  g.restore();
}
