// Controls → Calibrate Head Tracking: the whole window, as Calibrate Face Aiming's, with the camera's
// picture and a 3D map (headMap.js) of the display, the camera, home, the reach and the head.
//
// The steps: sit as you'll play and hold still (home: the head's mean place over a steady second);
// then lean left, right, in, back, up and down, each held a moment at its farthest, coming back home
// between them. Each lean gives how far you go that way (the reach) and, the first of each pair,
// which way the tracker's axis really runs (the signs: a lean left must read as left, whatever the
// camera makes of it); the second of a pair must go the other way. A lean not made within a while is
// skipped (its usual is kept). Then the result: each reach, whether an axis was turned round, and the
// head's offset live by the new calibration. Apply keeps it for this camera (head.js).
// Set Head Position (R3, or a right click on the camera's picture) makes where the head is now home,
// kept at once (the last leans kept with it), and your head position for Calibrate Face Aiming too
// (position.js: the dashed oval on the picture, solid when you're back in it).
// The display's size and the camera's place on it are Calibrate Face Aiming's (display.js), set here
// too: by the fields, or on the map (drag the camera, or an edge). Window takes its view from them.
// The map shows the game camera's frustum, in Move or Window (switched here too, with Motion
// Multiplier and Window Depth), to see what a lean does.
//
// Keys: Space / Enter (or the pad's A) go on, R (or X) redoes, Esc (or B) goes back; R3, Set Head Position.

import { useEffect, useRef, useState } from 'react';
import { playScore, playTick } from '../sound.js';
import { defaultMapView, dragBrowser, dragDisplay, edgeCursor, mapHit, mapProjection, zoomMapView } from './awarenessMap.js';
import { CAMERA_FOV, CAMERA_X, CAMERA_Y, DISPLAY_HEIGHT, DISPLAY_WIDTH, CAMERA_Z, CAMERA_TILT, CAMERA_PAN, cameraTiltLabel, cameraPanLabel, cameraTurn, cleanDisplay, fitAspect, loadDisplay, saveDisplay } from './display.js';
import { DEFAULT_SIGNS, viewOffset } from './head.js';
import { AXIS, drawHeadMap, offsetText } from './headMap.js';
import { FOV } from '../game/Game.js';
import { atSeat, headCheck, headPlace, loadSeat, saveSeat } from './position.js';
import { NumberField, Pane, SliderField, drawPreview, headOutline, padEdges } from './EyeWizard.jsx';
import Icon from '../Icon.jsx';
import { GAME_FOV, HEAD_PARALLAX, HEAD_WINDOW, windowDistanceText } from '../menu.js';

const STEPS = [
  { id: 'home', text: 'Sit as you will play, facing the screen, and hold still' },
  { id: 'left', axis: 'x', dir: -1, text: 'Lean to your left, as far as is comfortable, and hold' },
  { id: 'right', axis: 'x', dir: 1, text: 'Lean to your right, as far as is comfortable, and hold' },
  { id: 'in', axis: 'z', dir: -1, text: 'Lean in toward the screen, and hold' },
  { id: 'out', axis: 'z', dir: 1, text: 'Sit back, away from the screen, and hold' },
  { id: 'up', axis: 'y', dir: 1, text: 'Raise your head: sit up tall, and hold' },
  { id: 'down', axis: 'y', dir: -1, text: 'Lower your head: slouch a little, and hold' },
];
const PAIR_FIRST = { right: 'left', out: 'in', down: 'up' }; // (the second of a pair: the first's sign known)
const DEFAULT_REACH = { left: 15, right: 15, up: 8, down: 8, in: 15, out: 15 };
const SMOOTH_S = 0.12; // the head's place steadied over about this
const STEADY = 4; // cm/s: slower than this is holding still
const HOME_S = 1; // home: still this long
const HOLD_S = 0.6; // a lean: held this long
const MIN_LEAN = { x: 5, y: 3, z: 5 }; // cm: at least this far, to count
const HOME_NEAR = 3.5; // cm: back home, between leans
const GIVE_UP_S = 10;

export default function HeadWizard({ tracker, parallax, windowDistance, gameFov = FOV, mode, onSetting, previous, onSave, onDone, onCancel }) {
  const game = useRef(null);
  // (the game camera as the settings make it; Off shown as Move, the mode calibrating turns on)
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
  game.current = { mode: mode === 'window' ? 'window' : 'move', parallax, windowDistance, fov: gameFov, aspect: innerWidth / innerHeight, display };
  const preview = useRef(null);
  const map = useRef(null);
  const mapView = useRef(defaultMapView());
  const [phase, setPhase] = useState('intro'); // 'intro' | 'steps' | 'result'
  const [face, setFace] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [returning, setReturning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [live, setLive] = useState('');
  const [message, setMessage] = useState('');
  const [result, setResult] = useState(null);
  const [, setStatus] = useState(tracker.status);
  useEffect(() => tracker.subscribe((what) => what === 'status' && setStatus(tracker.status)), [tracker]);
  const run = useRef(null);
  const head = useRef({ place: null, speed: 0, time: -1 });

  const start = () => {
    playTick();
    run.current = { index: 0, t: 0, still: 0, samples: [], home: null, raw: {}, reach: {}, skipped: [], returning: false };
    setStepIndex(0);
    setReturning(false);
    setResult(null);
    setMessage('');
    setPhase('steps');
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
  // Set Head Position: home where the head is now (on the result, the new calibration's; else kept at
  // once, the last leans with it, or the usual), and your head position for Face Aiming too
  const seatRef = useRef({ camera: null, seat: null });
  const setHeadPosition = () => {
    const p = head.current.place;
    if (!p || phase === 'steps') return;
    playTick();
    const seat = saveSeat(tracker.deviceId, tracker.latest, tracker.fov, headOutline(tracker.latest, tracker.video.videoWidth, tracker.video.videoHeight, displayRef.current.fov), [...p]);
    if (seat) seatRef.current = { camera: tracker.deviceId, seat };
    if (phase === 'result' && result) setResult({ ...result, home: [...p] });
    else onSave({ signs: { ...DEFAULT_SIGNS }, reach: { ...DEFAULT_REACH }, ...(previous ?? {}), home: [...p], fov: tracker.fov, at: Date.now() });
  };
  const actions = useRef({});
  actions.current = { start, use, cancel, setHeadPosition, phase, face, result };

  // the map (as Calibrate Face Aiming's): a drag turns it about the display's middle, or drags the camera or an edge it starts on
  const drag = useRef(null);
  const hover = useRef(null);
  const at = (e) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top, w: b.width, h: b.height };
  };
  const cursorFor = (p, hit) => {
    if (!hit) return '';
    if (hit.camera || hit.browser || hit.edges.length > 1) return 'move';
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
  }, []);

  // keys
  useEffect(() => {
    const onKey = (e) => {
      const a = actions.current;
      if (e.target.closest?.('input')) {
        if (e.code === 'Escape') e.target.blur();
        else return;
      }
      e.stopPropagation();
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'Backspace') a.cancel();
      else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        if (a.phase === 'intro' && a.face) a.start();
        else if (a.phase === 'result') a.use();
      } else if (e.code === 'KeyR' && a.phase !== 'intro') a.start();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // the loop: the pad, the head steadied, the steps, the picture and the map
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let was = [];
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
      if (pad.edges.x && a.phase !== 'intro') a.start();
      if (pad.edges.r3) a.setHeadPosition();
      for (const p of navigator.getGamepads?.() ?? []) {
        if (!p?.connected) continue;
        const [, , rx = 0, ry = 0] = p.axes;
        if (Math.abs(rx) > 0.15) mapView.current.yaw += rx * dt * 2;
        if (Math.abs(ry) > 0.15) mapView.current.pitch = Math.max(-1.4, Math.min(1.4, mapView.current.pitch + ry * dt * 1.5));
      }

      // the head's place, steadied, and how fast it moves
      const latest = tracker.latest;
      const hd = head.current;
      if (latest?.face && latest.time !== hd.time) {
        const raw = headPlace(latest.features);
        const step = hd.time > 0 ? Math.min(0.2, (latest.time - hd.time) / 1000) : 0;
        hd.time = latest.time;
        if (!hd.place || !step) hd.place = raw;
        else {
          const k = 1 - Math.exp(-step / SMOOTH_S);
          const next = hd.place.map((v, i) => v + (raw[i] - v) * k);
          const speed = Math.hypot(...next.map((v, i) => v - hd.place[i])) / step;
          hd.speed += (speed - hd.speed) * Math.min(1, step / 0.15);
          hd.place = next;
        }
        hd.rotation = latest.features.slice(2, 11);
        hd.parts = latest.parts;
        hd.seenAt = now;
      }
      const seen = Boolean(latest?.face) && now - (hd.seenAt ?? 0) < 400;
      if (!seen) hd.speed = 99;
      if (seen !== a.face) setFace(seen);

      const s = run.current;
      if (a.phase === 'steps' && s) advance(s, dt, seen);

      // the home and calibration to show: the run's, the result, else the last
      const shown = a.phase === 'steps' && s ? { home: s.home, signs: signsOf(s.raw), reach: Object.keys(s.reach).length ? { ...DEFAULT_REACH, ...s.reach } : null } : a.result ?? previous ?? null;
      const offset = seen && shown?.home && hd.place ? viewOffset(hd.place, shown.home, shown.signs, cameraTurn(displayRef.current)) : null;
      const text = offset ? offsetText(offset) : '';
      setLive((t) => (t === text ? t : text));
      const v = tracker.video;
      const aspect = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
      const pane = preview.current?.parentElement;
      if (pane && pane.dataset.aspect !== String(aspect)) {
        pane.dataset.aspect = String(aspect);
        pane.style.aspectRatio = String(aspect);
      }
      const check = headCheck(latest);
      // (the dashed oval: your head position, as Calibrate Face Aiming's; else home)
      if (seatRef.current.camera !== tracker.deviceId) seatRef.current = { camera: tracker.deviceId, seat: loadSeat(tracker.deviceId) };
      const seat = seatRef.current.seat;
      drawPreview(preview.current, tracker, latest, {
        sat: seat
          ? { outline: seat.outline, envelope: seat.envelope, at: Boolean(latest?.face && atSeat(latest.outline, seat)) }
          : shown?.home
            ? { place: shown.home, at: Boolean(offset && Math.hypot(offset.x, offset.y, offset.z) < HOME_NEAR) }
            : null,
        check,
        zone: null,
        fov: displayRef.current.fov,
        dots: false,
      });
      const step = a.phase === 'steps' && s ? STEPS[s.index] : null;
      drawHeadMap(map.current, {
        place: hd.place, // (out of sight: where it was last seen, dotted)
        open: seen ? latest.open : undefined, // (the eyes' lids)
        mouth: seen ? latest.mouth : undefined,
        parts: hd.parts, // (the face's eyes, nose and mouth, measured; out of sight, as last seen)
        lost: !seen,
        outside: check?.moves.length ? (check.moves[0] === 'back' ? 'close' : 'far') : null, // (past the tracker's limits)
        rotation: hd.rotation,
        home: shown?.home ?? null,
        signs: shown?.signs,
        reach: shown?.reach,
        lean: step?.axis && !s.returning ? { axis: step.axis, dir: step.dir } : null,
        offset,
        display: displayRef.current,
        view: mapView.current,
        aspect,
        game: game.current,
        hover: drag.current?.hit ?? hover.current,
      });
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [tracker, previous]);

  /** The signs found so far (the usual for an axis not yet leaned along). */
  function signsOf(raw) {
    const sign = (v, flip) => (v == null ? null : (v > 0 ? 1 : -1) * flip);
    return {
      x: sign(raw.left, -1) ?? DEFAULT_SIGNS.x, // (a lean left reads as -x in the view)
      y: sign(raw.up, 1) ?? DEFAULT_SIGNS.y,
      z: sign(raw.in, -1) ?? DEFAULT_SIGNS.z, // (a lean in reads as -z)
    };
  }

  /** One frame of the steps: home, then each lean, back home between them; then the result. */
  function advance(s, dt, seen) {
    const hd = head.current;
    const step = STEPS[s.index];
    s.t += dt;
    const steady = seen && hd.speed < STEADY;
    if (step.id === 'home') {
      s.still = steady ? s.still + dt : 0;
      if (steady) s.samples.push(hd.place);
      else s.samples = [];
      setProgress(Math.min(1, s.still / HOME_S));
      if (s.still < HOME_S) return;
      s.home = [0, 1, 2].map((k) => s.samples.reduce((sum, p) => sum + p[k], 0) / s.samples.length);
      // (home is your head position too, Calibrate Face Aiming's: one place for both)
      const seat = saveSeat(tracker.deviceId, tracker.latest, tracker.fov, headOutline(tracker.latest, tracker.video.videoWidth, tracker.video.videoHeight, displayRef.current.fov), [...s.home]);
      if (seat) seatRef.current = { camera: tracker.deviceId, seat };
      next(s);
      return;
    }
    // (in the display's axes: the camera may be turned against it)
    const turn = cameraTurn(displayRef.current);
    const raw = seen ? hd.place.map((v, k) => v - s.home[k]) : null;
    const d = raw && turn ? turn.toDisplay(raw) : raw;
    if (s.returning) {
      // back home before the next lean (or on after a while: home's where it is)
      if ((d && Math.hypot(...d) < HOME_NEAR) || s.t > 4) {
        s.returning = false;
        s.t = 0;
        setReturning(false);
      }
      return;
    }
    const k = AXIS[step.axis];
    const v = d ? d[k] : 0;
    // the second of a pair must go the other way from the first
    const first = PAIR_FIRST[step.id];
    const want = first && s.raw[first] != null ? -Math.sign(s.raw[first]) : 0;
    const far = Math.abs(v) >= MIN_LEAN[step.axis] && (!want || Math.sign(v) === want);
    setProgress(Math.min(1, Math.abs(v) / MIN_LEAN[step.axis]) * (want && Math.sign(v) !== want ? 0 : 1));
    s.still = far && steady ? s.still + dt : 0;
    if (s.still >= HOLD_S) {
      s.raw[step.id] = v;
      s.reach[step.id] = Math.abs(v);
      next(s);
    } else if (s.t > GIVE_UP_S) {
      s.skipped.push(step.id);
      setMessage(`Couldn't see you lean ${step.id === 'out' ? 'back' : step.id}: skipped (the usual reach is kept)`);
      next(s);
    }
  }

  function next(s) {
    playTick();
    s.index++;
    s.t = 0;
    s.still = 0;
    if (s.index < STEPS.length) {
      setStepIndex(s.index);
      setProgress(0);
      if (s.index > 1) {
        s.returning = true;
        setReturning(true);
      }
      return;
    }
    run.current = null;
    const signs = signsOf(s.raw);
    const cal = { home: s.home, signs, reach: { ...DEFAULT_REACH, ...s.reach }, skipped: s.skipped, fov: tracker.fov, at: Date.now() };
    setResult(cal);
    playScore(s.skipped.length ? 8 : 10);
    setPhase('result');
  }

  const step = STEPS[stepIndex];
  const flipped = result ? ['x', 'y', 'z'].filter((k) => result.signs[k] !== DEFAULT_SIGNS[k]) : [];
  const AXIS_NAMES = { x: 'left / right', y: 'up / down', z: 'in / back' };
  return (
    <div className="eye-wizard">
      <div className="eye-wizard-card card">
        <h1>
          <Icon name="headOn" />
          {phase === 'result' ? 'Head Tracking: Calibrated' : 'Calibrate Head Tracking'}
        </h1>
        <div className="eye-views">
          <Pane id="headCamera" keepAspect>
            <canvas
              ref={preview}
              className="eye-preview"
              onContextMenu={(e) => {
                e.preventDefault();
                setHeadPosition();
              }}
              title="Right click (or R3): set where you sit now as your head position and home"
            />
          </Pane>
          <Pane id="headMap">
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
            <button
              className="menu-btn"
              disabled={!face || phase === 'steps'}
              onClick={setHeadPosition}
              title="Set where you sit now as home, and as your head position (a dashed outline of your head on the camera's picture; Calibrate Face Aiming's too). Or R3, or a right click on the picture"
            >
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
              label={`Camera FoV: ${display.fov}°${face && head.current.place ? ` (You: ${Math.round(-head.current.place[2])} cm)` : ''}`}
              spec={CAMERA_FOV}
              value={display.fov}
              onChange={(fov) => setDisplay({ ...display, fov })}
              title="Your camera's field of view, corner to corner (diagonal; 78° is usual). Set it until the distance shown matches your face's real distance from the camera: how far a lean in or back reads hangs on it"
            />
            <SliderField
              icon="calEye"
              label={`Game FoV: ${gameFov}°`}
              spec={GAME_FOV}
              value={gameFov}
              disabled={game.current.mode === 'window'}
              onChange={(v) => onSetting({ gameFov: v })}
              title={
                game.current.mode === 'window'
                  ? "Window takes the game camera's view from your display: its size, the browser's part of it, and your distance"
                  : "The game camera's view, top to bottom (Display → Field of View): wider sees more, smaller. Drawing the bow narrows it"
              }
            />
          </div>
          <div className="eye-row">
            <button
              className="menu-btn"
              onClick={() => {
                playTick();
                onSetting({ headMode: game.current.mode === 'window' ? 'move' : 'window' });
              }}
              title="Move: the camera goes where your head goes, with the game's own view. Window: the screen acts as a window, its view your display's as you see it (things past Window Depth shift with your head)"
            >
              <Icon name={game.current.mode === 'window' ? 'calWindow' : 'calMove'} />
              <span className="label">
                <span className="name">Head Tracking:</span>
                <span className="value">{game.current.mode === 'window' ? 'Window' : 'Move'}</span>
              </span>
            </button>
            <SliderField
              icon="calLayers"
              label={`Window Depth: ${windowDistanceText(windowDistance)}`}
              spec={HEAD_WINDOW}
              value={windowDistance}
              onChange={(headWindow) => onSetting({ headWindow })}
              title="Window: where the screen's window sits in the world. Nearer things move as in Move; farther ones shift with your head, as through a real window. Screen: a real window at the screen itself"
            />
            <SliderField
              icon="calParallax"
              label={`Motion Multiplier: ${Math.round(parallax * 100)}%`}
              spec={HEAD_PARALLAX}
              value={parallax}
              onChange={(headParallax) => onSetting({ headParallax })}
              title="How far the in-game camera moves for a move of your head: 100%, as far"
            />
          </div>
        </div>
        <p className={`eye-face${phase === 'steps' ? ' move' : face ? ' ok' : ''}`}>
          {tracker.status === 'error'
            ? tracker.error
            : tracker.status !== 'on'
              ? 'Starting the camera…'
              : !face
                ? 'Looking for your face…'
                : phase === 'steps'
                  ? `${stepIndex + 1} / ${STEPS.length}: ${returning ? 'Back to home…' : step.text}`
                  : live
                    ? `Head: ${live}`
                    : 'Face found'}
        </p>
        {phase === 'steps' && (
          <div className="head-progress">
            <div style={{ width: `${Math.round((returning ? 0 : progress) * 100)}%` }} />
          </div>
        )}
        {phase === 'intro' && (
          <>
            <p className="note">
              Sit as you'll play and press Start: hold still a second for home, then lean each way the map's arrow shows, pausing at the end and coming
              back between. About 20 s.
            </p>
            <p className="note">
              Or just Set Head Position (R3, or right-click the picture) to make where you sit home, for Face Aiming too. In the game, R3 resets home for
              the moment. Window mode needs your display's size and the camera's place set to match.
            </p>
          </>
        )}
        {phase === 'result' && (
          <p className="note">
            Reach: left <b>{Math.round(result.reach.left)}</b>, right <b>{Math.round(result.reach.right)}</b>, in <b>{Math.round(result.reach.in)}</b>, back{' '}
            <b>{Math.round(result.reach.out)}</b>, up <b>{Math.round(result.reach.up)}</b>, down <b>{Math.round(result.reach.down)}</b> cm.{' '}
            {flipped.length ? `${flipped.map((k) => AXIS_NAMES[k]).join(' and ').replace(/^./, (c) => c.toUpperCase())} read reversed: corrected.` : 'Every axis read as expected.'}
          </p>
        )}
        {message && <p className="note error">{message}</p>}
        <div className="card-buttons">
          {phase === 'intro' && (
            <>
              <button className={`menu-btn${face ? ' primary' : ''}`} disabled={!face} onClick={start}>
                <Icon name="calStart" />
                Start
              </button>
            </>
          )}
          {phase === 'steps' && (
            <button className="menu-btn" onClick={start}>
              <Icon name="calRedo" />
              Restart
            </button>
          )}
          {phase === 'result' && (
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
    </div>
  );
}
