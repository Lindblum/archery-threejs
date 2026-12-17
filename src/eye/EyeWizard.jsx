// Controls → Calibrate Eye Aiming: the whole window, a red dot travelling round it. The player
// follows it with their eyes; at each stop the tracker's features are sampled while the dot
// shrinks, and it turns green when it has enough (a stop where the eyes can't be seen is tried
// again). Then the mapping is made (calibration.js) and shown: each point, where the mapping
// guesses it. Use it, redo it, or cancel. Before and after the dots, a live dot shows where you look,
// over everything, the card included: by the new mapping, else this camera's saved one, else a guess.
// Beside the steps, the camera's picture and the 3D awareness map (awarenessMap.js): the display,
// the camera, the head, the eyes and their sight lines as Eye Aiming sees them. The display's size and the
// camera's place on it are set by the fields beneath, or on the map: drag the camera, or an edge.
// Beneath those, Eye Turn Speed and Eye Smoothing (the same settings as Options → Controls): Smoothing
// shows at once in the live blue dot.
// The map: a right drag (or the right stick) turns it, a left drag pans it, the wheel zooms.
//
// Before the dots, the player sits as they'll play: the camera's picture rings the face, green when
// it's within the tracker's limits (position.js), else chevrons (nearer / farther) or an arrow (away
// from the picture's edge), with words. Set Head Position, R3 or a right click on the picture sets where they sit as
// their place (position.js, per camera): a dashed oval marks it, solid when they're back in it (before
// one's set, roughly where they sat for the last calibration). A reminder only: Start needs neither. While the dots run, a warning if the head leaves those limits.
//
// Keys: Space / Enter (or the pad's A) go on, R (or X) redoes, Esc (or B) goes back.

import { useEffect, useRef, useState } from 'react';
import { CALIBRATION_POINTS, GazeFilter, fitCalibration, predictGaze, usableCalibration } from './calibration.js';
import { playTick, playScore } from '../sound.js';
import { HEAD, defaultMapView, headEnvelope, dragBrowser, dragDisplay, drawAwarenessMap, edgeCursor, mapHit, mapProjection, zoomMapView } from './awarenessMap.js';
import {
  CAMERA_X,
  CAMERA_Y,
  DISPLAY_HEIGHT,
  DISPLAY_WIDTH,
  CAMERA_Z,
  CAMERA_TILT,
  CAMERA_PAN,
  cameraTiltLabel,
  cameraPanLabel,
  cameraTurn,
  cleanDisplay,
  displayModel,
  fitAspect,
  loadDisplay,
  saveDisplay,
  CAMERA_FOV,
} from './display.js';
import Icon from '../Icon.jsx';
import { drawEdgeArrow } from './edgeArrow.js';
import { offsetText, viewOffset } from './head.js';
import { atSeat, headCheck, headPlace, lastPlace, loadSeat, movesText, placeInPicture, saveSeat, seatPlace, zoneCheck } from './position.js';
import { EYE_SENSITIVITY, EYE_SMOOTHING, GAME_FOV, splitLabel } from '../menu.js';

const MOVE_S = 0.7; // the dot travelling to its next stop
const SETTLE_S = 0.45; // then still, before sampling (the eyes catching up)
const WANT = 24; // samples per stop...
const GIVE_UP_S = 3; // ...gathered within this long, or the stop is tried again
const MIN_SAMPLES = 10; // (at least this many to keep a stop)
const TRIES = 3;

const GOOD = 0.05; // a mean miss under this share of the width: good
const FAIR = 0.09; // ...under this: usable

/** A, B, X and R3 pressed this frame on any pad (standard mapping), read by polling. */
export function padEdges(was) {
  const pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected);
  const now = [0, 1, 2, 11].map((i) => pads.some((p) => p.buttons[i]?.pressed));
  const edges = { a: now[0] && !was[0], b: now[1] && !was[1], x: now[2] && !was[2], r3: now[3] && !was[3] };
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

/** `smoothing` and `turnSpeed`: Eye Smoothing and Eye Turn Speed, `onSetting({ eyeSmoothing | eyeSensitivity })` setting them. */
export default function EyeWizard({ tracker, smoothing, turnSpeed, gameFov = GAME_FOV.default, headMode, onSetting, previous, onDone, onCancel }) {
  const canvas = useRef(null);
  const gazeCanvas = useRef(null); // (the live gaze, over the card)
  const preview = useRef(null);
  const map = useRef(null);
  const mapView = useRef(defaultMapView());
  const [phase, setPhase] = useState('intro'); // 'intro' | 'points' | 'result'
  const [face, setFace] = useState(false);
  // the head against where it should be: { ready (in place a moment), text (which way to move) }
  const [place, setPlace] = useState({ ready: false, text: null, distance: null });
  const placeRef = useRef(place);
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
  // your place (R3, or a right click on the camera's picture): kept per camera, shown as the dashed oval
  const seatRef = useRef({ camera: null, seat: null });
  const setSeat = () => {
    const seat = saveSeat(tracker.deviceId, tracker.latest, tracker.fov, headOutline(tracker.latest, tracker.video.videoWidth, tracker.video.videoHeight, displayRef.current.fov));
    if (!seat) return;
    playTick();
    seatRef.current = { camera: tracker.deviceId, seat };
  };
  actions.current = { start, use, cancel, setSeat, phase, face, result, ready: place.ready };
  const previousRef = useRef(previous);
  previousRef.current = previous;
  // the display: its size and the camera's place on it (display.js), kept as it changes
  const [display, setDisplayState] = useState(loadDisplay);
  const displayRef = useRef(display);
  displayRef.current = display;
  const setDisplay = (d) => {
    const next = cleanDisplay(d);
    displayRef.current = next;
    setDisplayState(next);
    saveDisplay(next);
    tracker.fov = next.fov; // (the head's distance by it)
  };

  // the map: a drag turns it about the display's middle, or drags the camera or an edge it starts on
  const drag = useRef(null);
  const hover = useRef(null);
  const at = (e) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top, w: b.width, h: b.height };
  };
  const cursorFor = (p, hit) => {
    if (!hit) return '';
    if (hit.camera || hit.browser) return 'move';
    if (hit.edges.length > 1) return 'move';
    return `${edgeCursor(p.w, p.h, mapView.current, displayRef.current, hit.edges[0])}-resize`;
  };
  const onMapDown = (e) => {
    const p = at(e);
    if (e.button === 2) drag.current = { kind: 'turn', ...p };
    else if (e.button === 0) {
      const hit = mapHit(p.w, p.h, mapView.current, displayRef.current, p.x, p.y);
      drag.current = hit ? { kind: 'display', hit, ...p } : { kind: 'turn', ...p };
    } else if (e.button === 1) drag.current = { kind: 'turn', ...p };
    else return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMapMove = (e) => {
    const p = at(e);
    const d = drag.current;
    const v = mapView.current;
    if (!d) {
      hover.current = mapHit(p.w, p.h, v, displayRef.current, p.x, p.y);
      e.currentTarget.style.cursor = cursorFor(p, hover.current);
      return;
    }
    if (d.kind === 'turn') {
      v.yaw += (p.x - d.x) * 0.01;
      v.pitch = Math.max(-1.4, Math.min(1.4, v.pitch + (p.y - d.y) * 0.01));
    } else {
      const { onPlane } = mapProjection(p.w, p.h, v);
      const a = onPlane(d.x, d.y);
      const b = onPlane(p.x, p.y);
      if (a && b) {
        const move = [b[0] - a[0], b[1] - a[1]];
        if (d.hit.browser) dragBrowser(displayRef.current, move);
        else setDisplay(dragDisplay(displayRef.current, d.hit, move));
      }
    }
    drag.current = { ...d, x: p.x, y: p.y };
  };
  const onMapUp = () => (drag.current = null);
  const onMapLeave = () => {
    if (!drag.current) hover.current = null;
  };
  // the wheel on the map zooms it, about the pointer (a listener of our own: React's wheel events can't stop the page's scroll)
  useEffect(() => {
    const c = map.current;
    if (!c) return;
    const onWheel = (e) => {
      e.preventDefault();
      const b = c.getBoundingClientRect();
      zoomMapView(mapView.current, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY, b.width, b.height); // (about the display's middle)
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, [phase]);

  // keys
  useEffect(() => {
    const onKey = (e) => {
      const a = actions.current;
      // (typing in a field: its keys are its own, but Esc leaves the field)
      if (e.target.closest?.('input') && e.code !== 'Escape') return;
      if (e.target.closest?.('input')) {
        e.preventDefault();
        e.stopPropagation();
        e.target.blur();
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'Backspace') a.cancel();
      else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        if (a.phase === 'intro' && a.ready) a.start();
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
    let inPlaceSince = null;
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const a = actions.current;
      const pad = padEdges(was);
      was = pad.now;
      if (pad.edges.b) a.cancel();
      if (pad.edges.a) {
        if (a.phase === 'intro' && a.ready) a.start();
        else if (a.phase === 'result') a.use();
      }
      if (pad.edges.x && a.phase === 'result') a.start();
      if (pad.edges.r3 && a.phase !== 'points') a.setSeat();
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
      // the head within the tracker's limits (for half a second: ready); during the dots, a warning if not
      // (the calibration in force: on the result, the new one; else this camera's last)
      const prev = (a.phase === 'result' && a.result) || (usableCalibration(previousRef.current) ? previousRef.current : null);
      if (seatRef.current.camera !== tracker.deviceId) seatRef.current = { camera: tracker.deviceId, seat: loadSeat(tracker.deviceId) };
      const seat = seatRef.current.seat;
      const at = Boolean(seat && latest?.face && atSeat(latest.outline, seat));
      // (the dashed oval: your set place, else roughly where you sat for the last calibration)
      const sat = seat ? { outline: seat.outline, envelope: seat.envelope, at } : lastPlace(prev) && { place: lastPlace(prev) };
      const check = headCheck(latest);
      // (out of the last calibration's head zone, as the map shows it)
      const zone = latest?.face ? zoneCheck(headPlace(latest.features), prev?.head) : null;
      if (check?.ok) inPlaceSince ??= now;
      else inPlaceSince = null;
      const ready = a.phase !== 'points' && inPlaceSince != null && now - inPlaceSince > 500;
      // (in range: where the head is from your head position, as Calibrate Head Tracking says it)
      const from = check?.ok && seat?.place ? `Head: ${offsetText(viewOffset(headPlace(latest.features), seat.place, undefined, cameraTurn(displayRef.current)))}` : null;
      const text = !check
        ? null
        : a.phase === 'points'
          ? check.ok ? null : `${movesText(check)}: Eye Aiming can't track you well there`
          : movesText(check) ?? (zone ? `Ready (${zone.toLowerCase()} for your last calibration)` : from);
      // (how far the face is, as the tracker makes it, for Camera Field of View's label)
      const distance = latest?.face ? Math.round(-headPlace(latest.features)[2]) : null;
      const head = a.phase === 'points' ? null : from; // (after the intro too, as the head page shows it)
      if (ready !== placeRef.current.ready || text !== placeRef.current.text || distance !== placeRef.current.distance || head !== placeRef.current.head) {
        placeRef.current = { ready, text, distance, head };
        setPlace(placeRef.current);
      }
      const c = canvas.current;
      if (!c) return;
      const w = (c.width = c.clientWidth * devicePixelRatio);
      const h = (c.height = c.clientHeight * devicePixelRatio);
      const g = c.getContext('2d');
      g.clearRect(0, 0, w, h);
      const r = devicePixelRatio;

      if (a.phase === 'points' && run.current) step(run.current, dt, latest, g, w, h, r);
      if (a.phase === 'result' && a.result) drawResult(g, a.result, w, h, r);
      const model = a.result ?? (usableCalibration(previousRef.current) ? previousRef.current : null);
      const gazeAt = drawGaze(gazeCanvas.current, a.phase === 'points' ? null : latest, model ?? displayModel(displayRef.current), !model, filter, smoothing);
      if (a.phase !== 'points') {
        drawPreview(preview.current, tracker, latest, { sat, check, zone, fov: displayRef.current.fov }); // (before the dots and on the result)
        // (the camera's picture keeps its aspect; the map's view of it too)
        const v = tracker.video;
        const aspect = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
        const pane = preview.current?.parentElement;
        if (pane && pane.dataset.aspect !== String(aspect)) {
          pane.dataset.aspect = String(aspect);
          pane.style.aspectRatio = String(aspect);
        }
        drawAwarenessMap(map.current, latest, model, displayRef.current, mapView.current, drag.current?.hit ?? hover.current, {
          gazeAt,
          aspect,
          // (the head's rest position at its distance now; else where the head was for the last calibration)
          rest: seat ? { place: seatPlace(seat, displayRef.current.fov, aspect) } : prev?.head ? { place: prev.head.mean, last: true } : null,
        });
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
    // (every dot: with five, each is needed both to fit the mapping and to judge it)
    if (stops < CALIBRATION_POINTS.length) {
      setMessage('Not every dot was seen, so no mapping could be made. Check the camera sees both eyes, then try again.');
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
          <h1>
            <Icon name="calibrate" />
            {phase === 'result' ? `Eye Aiming: ${quality}` : 'Calibrate Eye Aiming'}
          </h1>
          <div className="eye-views">
          <Pane id="camera" keepAspect>
          <canvas
            ref={preview}
            className="eye-preview"
            onContextMenu={(e) => {
              e.preventDefault();
              setSeat();
            }}
            title="Right click (or R3): set where you sit now as your place"
          />
          </Pane>
          <Pane id="map">
          <canvas
            ref={map}
            className="eye-map"
            onPointerDown={onMapDown}
            onPointerMove={onMapMove}
            onPointerUp={onMapUp}
            onPointerCancel={onMapUp}
            onPointerLeave={onMapLeave}
            onContextMenu={(e) => e.preventDefault()}
            onDoubleClick={() => (mapView.current = defaultMapView())}
            title="Drag (or the right stick) turns it about the display, the wheel zooms; drag the camera or the display's edges to fit yours, and the browser's rectangle to where it sits on the display; double-click sets the view straight"
          />
          </Pane>
          </div>
          <div className="eye-display">
            <div className="eye-row">
            <NumberField icon="calWidth" label="Display Width" spec={DISPLAY_WIDTH} value={display.width} onChange={(width) => setDisplay({ ...display, width })} />
            <NumberField icon="calHeight" label="Display Height" spec={DISPLAY_HEIGHT} value={display.height} onChange={(height) => setDisplay(fitAspect({ ...display, height }, 'height'))} />
            <button className="menu-btn" disabled={!face} onClick={setSeat} title="Set where you sit now as your head position: a dashed outline of your head on the camera's picture (or R3, or a right click on the picture)">
              <Icon name="calSeat" />
              Set Head Position
            </button>
            </div>
            <div className="eye-row">
            <NumberField icon="calWidth" label="Camera Across" spec={CAMERA_X} value={display.cameraX} onChange={(cameraX) => setDisplay({ ...display, cameraX })} title="How far the camera sits right of the display's middle, as you face it (left: negative)" />
            <NumberField icon="calHeight" label="Camera Elevation" spec={CAMERA_Y} value={display.cameraY} onChange={(cameraY) => setDisplay({ ...display, cameraY })} title="How far the camera sits above the display's top edge (below: negative)" />
            <NumberField icon="calDepth" label="Camera Depth" spec={CAMERA_Z} value={display.cameraZ} onChange={(cameraZ) => setDisplay({ ...display, cameraZ })} title="How far the camera sits forward of the display's face, toward you (behind it: negative)" />
            </div>
            <div className="eye-row">
              <SliderField
                icon="calTilt"
              label={`Camera Tilt: ${cameraTiltLabel(display.tilt)}`}
                spec={CAMERA_TILT}
                value={display.tilt}
                onChange={(tilt) => setDisplay({ ...display, tilt })}
                title="How far the camera's aimed up (or down) against the display's facing"
              />
              <SliderField
                icon="calPan"
              label={`Camera Pan: ${cameraPanLabel(display.pan)}`}
                spec={CAMERA_PAN}
                value={display.pan}
                onChange={(pan) => setDisplay({ ...display, pan })}
                title="How far the camera's turned toward your right (or left) against the display's facing, as you face it"
              />
            </div>
            <div className="eye-row">
            <SliderField
              icon="calCamera"
              label={`Camera FoV: ${display.fov}°${place.distance ? ` (You: ${place.distance} cm)` : ''}`}
              spec={CAMERA_FOV}
              value={display.fov}
              onChange={(fov) => setDisplay({ ...display, fov })}
              title="Your camera's field of view, corner to corner (its specifications give it; 78° is usual). Set it until the distance shown matches your face's real distance from the camera: Eye Aiming's sense of depth hangs on it"
            />
            <SliderField
              icon="calEye"
              label={`Game FoV: ${gameFov}°`}
              spec={GAME_FOV}
              value={gameFov}
              disabled={headMode === 'window'}
              onChange={(v) => onSetting({ gameFov: v })}
              title={
                headMode === 'window'
                  ? "Head Tracking's Window takes the game camera's view from your display: its size, the browser's part of it, and your distance"
                  : "The game camera's view, top to bottom (Display → Field of View): wider sees more, smaller. Drawing the bow narrows it"
              }
            />
            </div>
            <div className="eye-row">
            <SliderField
              icon="calSpeed"
              label={`Eye Turn Speed: ${Math.round(turnSpeed * 100)}%`}
              spec={EYE_SENSITIVITY}
              value={turnSpeed}
              onChange={(eyeSensitivity) => onSetting({ eyeSensitivity })}
              title="How fast the view turns toward where you look (more: quicker)"
            />
            <SliderField
              icon="calSmooth"
              label={`Eye Smoothing: ${Math.round(smoothing * 100)}%`}
              spec={EYE_SMOOTHING}
              value={smoothing}
              onChange={(eyeSmoothing) => onSetting({ eyeSmoothing })}
              title="How steadily the blue dot (where you look) follows your eyes: more, steadier but slower to catch up; less, quicker but jittery"
            />
            </div>
          </div>
          <p className={`eye-face${phase === 'intro' && face ? (place.ready ? ' ok' : ' move') : face ? ' ok' : ''}`}>
            {tracker.status === 'on'
              ? !face
                ? 'Looking for your face…'
                : phase === 'intro'
                  ? place.text ?? (place.ready ? 'Ready: sit as you will play' : 'Hold still…')
                  : place.head ?? 'Face found'
              : tracker.status === 'error'
                ? tracker.error
                : 'Starting the camera…'}
          </p>
          {phase === 'intro' ? (
            <>
              <p className="note">
                Sit as you'll play, face lit, until the ring on the camera's picture turns green. Set Head Position (R3, or right-click the picture) marks
                your place. Then look at the centre of each red dot till it turns green; your head may move naturally. {CALIBRATION_POINTS.length} dots,
                about 10 s, at the window size you'll play at (full screen is best).
              </p>
              <p className="note">The blue dot is where Eye Aiming thinks you look{previous ? '' : ' (a hollow ring: a rough guess, before any calibration)'}.</p>
            </>
          ) : (
            <p className="note">
              It misses by about <b>{Math.round(result.error * result.width)} px</b> ({(result.error * 100).toFixed(1)}% of the width): under 5% is good, under
              9% usable. White crosses are the dots, blue rings its guesses, the blue dot where you look now.
            </p>
          )}
          {message && <p className="note error">{message}</p>}
          <div className="card-buttons">
            {phase === 'intro' ? (
              <>
              <button className={`menu-btn${place.ready ? ' primary' : ''}`} disabled={!face} onClick={start} title={place.ready ? undefined : "Eye Aiming can't track you well where you are: the calibration may be less exact"}>
                <Icon name="calStart" />
                Start
              </button>
              </>
            ) : (
              <>
                <button className="menu-btn primary" onClick={use}>
                  <Icon name="calApply" />
                  Apply
                </button>
                <button className="menu-btn" onClick={start}>
                  <Icon name="calRedo" />
                  Redo
                </button>
              </>
            )}
            <button className="menu-btn" onClick={cancel}>
              <Icon name="calCancel" />
              Back
            </button>
          </div>
        </div>
      )}
      {phase === 'points' && (message || place.text) && <p className="eye-wizard-message">{message || place.text}</p>}
      <canvas ref={gazeCanvas} className="eye-wizard-canvas eye-wizard-gaze" />
    </div>
  );
}

/**
 * The live gaze on `c` (the window's size, over everything): where `latest` looks by `model` (a hollow
 * ring if it's only `guessed`: the described display, uncalibrated); held at the window's edge when it falls past it. Cleared
 * with no face, a blink, or `latest` null (while the dots run, not to draw the eyes from them).
 */
function drawGaze(c, latest, model, guessed, filter, smoothing) {
  if (!c) return;
  const r = devicePixelRatio;
  const w = (c.width = c.clientWidth * r);
  const h = (c.height = c.clientHeight * r);
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  if (!latest?.face) return;
  if (latest.blink) filter.blinked(latest.time);
  // (through a blink, the dot holds where it was)
  const guess = latest.blink ? null : predictGaze(model, latest.features);
  const p = guess ? filter.filter(guess, latest.time, smoothing) : filter.x && { ...filter.x };
  if (!p) return null;
  const edge = 14 * r;
  const x = Math.min(w - edge, Math.max(edge, p.x * w));
  const y = Math.min(h - edge, Math.max(edge, p.y * h));
  g.lineWidth = 2 * r;
  g.beginPath();
  g.arc(x, y, 11 * r, 0, Math.PI * 2);
  if (!guessed) {
    g.fillStyle = 'rgba(90, 160, 255, 0.9)';
    g.strokeStyle = '#fff';
    g.fill();
  } else {
    g.strokeStyle = 'rgba(90, 160, 255, 0.95)';
    g.lineWidth = 3 * r;
  }
  g.stroke();
  return p;
}

/** "Name: Value", as the menu's fields read. */
function FieldLabel({ text }) {
  const { name, value } = splitLabel(text);
  return (
    <span className="label">
      <span className="name">{value ? `${name}:` : name}</span>
      {value && <span className="value">{value}</span>}
    </span>
  );
}

/** A number in cm, typed: kept as typed while it's being typed, taken when it's a number in range. */
export function NumberField({ label, spec, value, onChange, title, icon }) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);
  const shown = editing ? text : String(value);
  return (
    <label className="menu-btn menu-number" title={title}>
      {icon && <Icon name={icon} />}
      <FieldLabel text={`${label}:`} />
      <input
        type="number"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={shown}
        onFocus={() => {
          setText(String(value));
          setEditing(true);
        }}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => e.stopPropagation()}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n) && n >= spec.min && n <= spec.max) onChange(n);
        }}
      />
      <span className="unit">cm</span>
    </label>
  );
}

/** A slider, as the menu's: its label (name and value), then the track. */
export function SliderField({ label, spec, value, onChange, title, disabled = false, icon }) {
  return (
    <label className="menu-btn menu-slider" title={title} aria-disabled={disabled || undefined}>
      {icon && <Icon name={icon} />}
      <FieldLabel text={label} />
      <input type="range" min={spec.min} max={spec.max} step={spec.step} value={value} disabled={disabled} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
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
/**
 * A box the player can resize by its bottom-right corner (the camera's picture, the map); its size
 * kept in localStorage by `id`.
 */
export function Pane({ id, keepAspect = false, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const key = `archery.eyePane.${id}`;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved?.w) el.style.width = saved.w;
      if (saved?.h && !keepAspect) el.style.height = saved.h;
    } catch {}
    // (a drag of the corner sets the inline size: kept. Keeping its aspect (the camera's, in
    // data-aspect, the CSS's aspect-ratio), the drag only sets the width (resize: horizontal), the
    // height following it)
    const watch = new ResizeObserver(() => {
      if (keepAspect && el.style.height) el.style.height = '';
      if (el.style.width || el.style.height) localStorage.setItem(key, JSON.stringify({ w: el.style.width, h: el.style.height }));
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [id, keepAspect]);
  return (
    <div ref={ref} className={`eye-pane eye-pane-${id}${keepAspect ? ' keep-aspect' : ''}`} onDoubleClick={(e) => e.target === ref.current && (localStorage.removeItem(`archery.eyePane.${id}`), (ref.current.style.width = ''), (ref.current.style.height = ''))}>
      {children}
    </div>
  );
}

// (each picture's last frame with a face: the head stays there, dotted, while it's out of sight)
const lastSeen = new WeakMap();

export function drawPreview(c, tracker, latest, guide) {
  if (!c) return;
  // (drawn at the box's own size, as it's resized)
  const pw = Math.round(c.clientWidth * devicePixelRatio);
  const ph = Math.round(c.clientHeight * devicePixelRatio);
  if (c.width !== pw || c.height !== ph) [c.width, c.height] = [pw, ph];
  const g = c.getContext('2d');
  const v = tracker.video;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  if (v.readyState < 2) return;
  // (the whole picture, at its own aspect, centred in the box)
  const s = Math.min(c.width / v.videoWidth, c.height / v.videoHeight);
  const dw = v.videoWidth * s;
  const dh = v.videoHeight * s;
  const ox = (c.width - dw) / 2;
  const oy = (c.height - dh) / 2;
  g.save();
  g.translate(c.width, 0);
  g.scale(-1, 1);
  g.drawImage(v, ox, oy, dw, dh);
  const seen = latest?.face ? latest : null;
  if (seen) lastSeen.set(c, seen);
  if (seen) {
    // each eye's oval: through its corners and lids, turned with them (points: corners, iris, lids)
    const P = (p) => [ox + p.x * dw, oy + p.y * dh];
    for (let e = 0; e + 4 < latest.points.length; e += 5) {
      const [a, b, iris, top, bottom] = latest.points.slice(e, e + 5).map(P);
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const rx = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
      const ry = Math.hypot(bottom[0] - top[0], bottom[1] - top[1]) / 2; // (shut with the lids)
      g.strokeStyle = '#4fd8a8';
      g.lineWidth = 1.5 * devicePixelRatio;
      g.beginPath();
      g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, rx, ry, angle, 0, Math.PI * 2);
      g.stroke();
      if (guide?.dots === false && ry > rx * 0.2) {
        // (the iris, as the pupil's dot Eye Calibration draws)
        g.fillStyle = '#4fd8a8';
        g.beginPath();
        g.arc(iris[0], iris[1], 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  if (seen && guide?.dots !== false) {
    // (just the irises: the corners' and lids' yellow dots dropped, the ovals show them)
    latest.points.forEach((p, i) => {
      if (i % 5 !== 2) return;
      g.fillStyle = '#4fd8a8';
      g.beginPath();
      g.arc(ox + p.x * dw, oy + p.y * dh, 3, 0, Math.PI * 2);
      g.fill();
    });
  }
  const spot = guide ? drawPlaceGuide(g, guide, seen ?? lastSeen.get(c) ?? null, !seen, v.videoWidth, v.videoHeight, ox, oy, dw, dh) : null;
  g.restore();
  // out of sight, or near the picture's edge: "Move head", at the edge it went toward, as the game shows it
  if (spot && (spot.lost || spot.edge)) {
    // (the way from the head to your place, else the picture's middle; the picture's drawn mirrored)
    let dx = -(spot.to[0] - spot.at[0]);
    let dy = spot.to[1] - spot.at[1];
    if (Math.hypot(dx, dy) < 0.04 * dw) dx = dy = 0;
    const r = devicePixelRatio;
    g.save();
    g.translate(c.width / 2, c.height / 2);
    g.scale(r, r);
    drawEdgeArrow(g, c.width / 2 / r, c.height / 2 / r, dx, dy);
    g.restore();
  }
}

/**
 * The head's outline in the camera's picture (shares of it: u across the raw picture, v down) for
 * `latest` (a frame with a face), as the picture draws it: for Set Head Position's dashed outline.
 */
export function headOutline(latest, vw, vh, fov) {
  if (!latest?.face || !vw || !vh) return null;
  const { at } = headProjector(latest, vw, vh, fov, 0, 0, vw, vh);
  return headEnvelope(at).map(([x, y]) => [x / vw, y / vh]);
}

/**
 * The head's projection into the picture for `latest`: { cx, cy (its middle), S (pixels per cm), at
 * (a point in the head's own axes, cm, to the picture), ax, ay, az }, the picture drawn at (ox, oy),
 * dw × dh, for a video vw × vh.
 */
function headProjector(latest, vw, vh, fov, ox, oy, dw, dh) {
  // the head as the map draws it: about the face's middle (from its landmarks), sized to the face,
  // turned by its pose. (A fake frame has no outline: its place, roughly.)
  const o = latest.outline;
  const f = latest.features;
  const R = f.slice(2, 11);
  const ax = [R[0], R[1], R[2]];
  const ay = [R[3], R[4], R[5]];
  const az = [R[6], R[7], R[8]];
  let cx, cy, S;
  if (o) {
    cx = ox + o.x * dw;
    cy = oy + o.y * dh;
    S = (o.ry * dw) / (FACE_HALF * Math.max(0.5, Math.hypot(ay[0], ay[1]))); // (pixels per cm)
  } else {
    const t = placeInPicture(headPlace(f), vw, vh, fov);
    cx = ox + t.u * dw;
    cy = oy + t.v * dh;
    S = (t.ru * dw) / 7.5;
  }
  // (the camera's +x is the picture's +u, its +y up the picture; the head's middle is a little above
  // and behind the face's: FACE_AT)
  const at = (l) => {
    const m = [l[0] - FACE_AT[0], l[1] - FACE_AT[1], l[2] - FACE_AT[2]];
    const v = [0, 1].map((k) => ax[k] * m[0] + ay[k] * m[1] + az[k] * m[2]);
    return [cx + v[0] * S, cy - v[1] * S];
  };
  return { cx, cy, S, at };
}

/**
 * On the camera's picture (drawn mirrored, as `g` stands): a dashed oval at your head position (or,
 * before one's set, roughly where the head was for the last calibration), solid when you're in it; the
 * head as the map draws it (three rings and its outline), green within the tracker's limits and the last
 * calibration's zone, red outside them, amber near the picture's edge; and an arrow toward the picture's middle when the eyes are near its edge.
 */
// the face's landmarks against the head (cm): half the forehead-to-chin height, and the middle of the
// forehead, chin and cheeks in the head's own axes (x across, y up, z forward) from its middle
const FACE_HALF = 8.5;
const FACE_AT = [0, -0.6, 2.75];

function drawPlaceGuide(g, { sat, check, zone, fov }, latest, lost, vw, vh, ox, oy, dw, dh) {
  const oval = (place) => {
    const t = placeInPicture(place, vw, vh, fov);
    return { cx: ox + t.u * dw, cy: oy + t.v * dh, rx: t.ru * dw, ry: t.rv * dh };
  };
  const ellipse = ({ cx, cy, rx, ry, angle = 0 }) => {
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, angle, 0, Math.PI * 2);
    g.stroke();
  };
  // where "Move head" points: your place's middle, else the picture's
  let to = [ox + dw / 2, oy + dh / 2];
  if (sat) {
    // your place (the head's outline, as set; a place set before that, its face's oval) or the last
    // calibration's (roughly, by its head's place)
    g.strokeStyle = sat.at ? 'rgba(232, 236, 242, 0.9)' : 'rgba(232, 236, 242, 0.45)';
    g.lineWidth = sat.at ? 3 : 2;
    g.setLineDash(sat.at ? [] : [8, 7]);
    const o = sat.outline;
    if (sat.envelope?.length) {
      const pts = sat.envelope.map(([u, v]) => [ox + u * dw, oy + v * dh]);
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.stroke();
      to = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
    } else {
      const shape = o ? { cx: ox + o.x * dw, cy: oy + o.y * dh, rx: o.rx * dw * 1.08, ry: o.ry * dw * 1.08, angle: o.angle } : oval(sat.place);
      ellipse(shape);
      to = [shape.cx, shape.cy];
    }
    g.setLineDash([]);
  }
  if (!latest || (!check && !lost)) return null;
  // the head as the map draws it: three rings, turned by its pose, about the face's middle, sized to
  // the face; the front one bold, green within the limits and the last calibration's zone, else
  // amber. Out of sight: where it was last seen, grey and dotted.
  const { cx, cy, S, at } = headProjector(latest, vw, vh, fov, ox, oy, dw, dh);
  const ring = (a, b, ra, rb) => {
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI * 2;
      const l = [0, 0, 0];
      l[a] = Math.cos(t) * ra;
      l[b] = Math.sin(t) * rb;
      const [x, y] = at(l);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  };
  // (red out of range: too near or far, or out of the last calibration's zone; amber near the edge)
  const colour = lost ? '255, 110, 96' : check.moves.length || zone ? '255, 110, 96' : check.edge ? '255, 200, 90' : '79, 216, 168';
  g.setLineDash(lost ? [3, 6] : []);
  g.strokeStyle = `rgba(${colour}, 0.45)`;
  g.lineWidth = 1.5;
  ring(2, 1, HEAD[2], HEAD[1]);
  ring(0, 2, HEAD[0], HEAD[2]);
  g.strokeStyle = `rgb(${colour})`;
  g.lineWidth = 3;
  ring(0, 1, HEAD[0], HEAD[1]);
  // (its outline as seen)
  const outline = headEnvelope(at);
  g.strokeStyle = `rgba(${colour}, 0.75)`;
  g.lineWidth = 2;
  g.beginPath();
  outline.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.stroke();
  g.setLineDash([]);
  return { at: [cx, cy], to, lost, edge: Boolean(!lost && check?.edge) };
}
