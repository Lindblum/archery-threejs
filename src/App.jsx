// The page: the game (game/Game.js) filling the window, Options in the top-left corner (Hud.jsx,
// menu.js), the round's clock and score at the top (or Practice's note), the cards after a round
// (the result and a name for the board, the leaderboards), and the eye-aim calibration
// (eye/EyeWizard.jsx). It starts in Practice; Options → Game → Course starts a round. The settings are kept in
// localStorage, as are the leaderboard and each camera's eye calibration. In XR (View Mode → XR:
// HMD Stereo) the game draws Options and the cards on panels of its own (game/xr.js), from the same
// models; the aiming settings there are disabled, and the eye tracker and gyro are off.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Hud, { useMenuKeys } from './Hud.jsx';
import EyeWizard from './eye/EyeWizard.jsx';
import HeadWizard from './eye/HeadWizard.jsx';
import { DEFAULT_SIGNS, loadHeadCalibration, saveHeadCalibration, viewOffset } from './eye/head.js';
import { headCheck, headPlace, loadSeat, seatPlace } from './eye/position.js';
import { loadDisplay } from './eye/display.js';
import { EyeTracker, allowCameras, cameraError, listCameras } from './eye/tracker.js';
import { GazeFilter, predictGaze, usableCalibration } from './eye/calibration.js';
import { Game } from './game/Game.js';
import { cardNav } from './game/input.js';
import { gyroName, gyroSupported, requestGyro, restoreGyro, subscribeGyro } from './game/gyro.js';
import { addToBoard, clearBoard, lastName, loadBoard, makesBoard } from './game/leaderboard.js';
import { COURSES, PRACTICE, courseById } from './game/course.js';
import { getLastInput, subscribeLastInput, watchXRInput } from './controlsGuide.js';
import { initSound, playTick, setVolume } from './sound.js';
import {
  AIM_SENSITIVITY,
  ALLOW_CAMERAS,
  EYE_SMOOTHING,
  HEAD_PARALLAX,
  GAME_FOV,
  HEAD_WINDOW,
  GYRO_SENSITIVITY,
  EYE_SENSITIVITY,
  MENU_TOGGLE,
  VIEW_TOGGLE,
  PICK_PREFIX,
  SOLID_BACKGROUND,
  parseColor,
  SCREEN_STEREO_VIEWS,
  XR_VIEWS,
  STEREO_CONVERGENCE,
  STEREO_DEPTH,
  TEXT_SIZE,
  VIBRATION,
  VOLUME,
  XR_RESOLUTION,
  availableViews,
  menuItems,
  viewPanel,
  menuNav,
  optionsPanel,
  parseSlide,
  parseSlideEnd,
  pickedChoice,
  possibleLabels,
  possibleSliderNames,
  snapToSlider,
} from './menu.js';

const SETTINGS_KEY = 'archery.settings';
const CALIBRATION_KEY = 'archery.eyeCalibration';

const SLIDERS = {
  aimSensitivity: AIM_SENSITIVITY,
  gyroSensitivity: GYRO_SENSITIVITY,
  eyeSensitivity: EYE_SENSITIVITY,
  eyeSmoothing: EYE_SMOOTHING,
  headParallax: HEAD_PARALLAX,
  headWindow: HEAD_WINDOW,
  gameFov: GAME_FOV,
  stereoDepth: STEREO_DEPTH,
  stereoConvergence: STEREO_CONVERGENCE,
  xrResolution: XR_RESOLUTION,
  volume: VOLUME,
  vibration: VIBRATION,
  textSize: TEXT_SIZE,
};
const DEFAULTS = {
  sightPins: true,
  gamepad: 'auto',
  invertY: false,
  gyroMode: 'off',
  camera: '',
  eyeMode: 'off',
  headMode: 'off',
  view: 'normal',
  background: 'skybox',
  skybox: 'stars',
  solidColor: SOLID_BACKGROUND,
  vsync: true,
  controllerGuide: false,
  handedness: 'right',
  turning: 'smooth',
  movement: 'smooth',
  arrowPath: false,
  ...Object.fromEntries(Object.entries(SLIDERS).map(([k, spec]) => [k, spec.default])),
};
const TOGGLES = ['sightPins', 'invertY', 'vsync', 'arrowPath'];
const DROPDOWNS = { game: ['course'], controls: ['gamepad', 'gyroMode', 'camera', 'eyeMode', 'headMode'], display: ['view', 'background', 'skybox'] };
const GROUPS = ['game', 'controls', 'display', 'accessibility'];
const SUBGROUPS = []; // (groups within a group: none now)

function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)) ?? {};
  } catch {
    // (nothing kept)
  }
  const out = { ...DEFAULTS, ...saved };
  if (out.eyeMode === 'crosshair') out.eyeMode = 'steer'; // (Crosshair is gone: the eyes only turn the view)
  if (saved.headTrack !== undefined && saved.headMode === undefined) out.headMode = saved.headTrack ? 'move' : 'off'; // (Head Tracking was a switch)
  delete out.headTrack;
  if (saved.eyeTrack === false) out.eyeMode = 'off'; // (Eye Tracking's switch is gone: Eye Aiming's Off is it)
  delete out.eyeTrack;
  if (XR_VIEWS.includes(out.view)) out.view = 'normal'; // (XR is entered by a press, not on load)
  for (const [k, spec] of Object.entries(SLIDERS)) out[k] = snapToSlider(spec, saved[k]);
  return out;
}

const loadCalibrations = () => {
  try {
    return JSON.parse(localStorage.getItem(CALIBRATION_KEY)) ?? {};
  } catch {
    return {};
  }
};

/** `id` added to the list, or taken out if there; added, it closes the others at its level (threejs-ui). */
const toggleAlone = (id, siblings) => (list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list.filter((x) => !siblings.includes(x)), id]);

/** The courses with a leaderboard (all but Practice). */
const RANKED = COURSES.filter((c) => c.id !== PRACTICE);

const isPhoneOrHeadset = () => /OculusBrowser|Quest|Pico/i.test(navigator.userAgent);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function useGamepads() {
  const [pads, setPads] = useState([]);
  useEffect(() => {
    const read = () => {
      const list = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected).map((p) => ({ id: p.id }));
      setPads((before) => (JSON.stringify(before) === JSON.stringify(list) ? before : list));
    };
    read();
    window.addEventListener('gamepadconnected', read);
    window.addEventListener('gamepaddisconnected', read);
    const timer = setInterval(read, 1500);
    return () => {
      window.removeEventListener('gamepadconnected', read);
      window.removeEventListener('gamepaddisconnected', read);
      clearInterval(timer);
    };
  }, []);
  return pads;
}

export default function App() {
  const [settings, setSettings] = useState(loadSettings);
  // (development only, for screenshots: ?menu=controls opens Options at that group)
  const testMenu = import.meta.env.DEV ? new URLSearchParams(location.search).get('menu') : null;
  const [open, setOpen] = useState(Boolean(testMenu));
  const [groups, setGroups] = useState(testMenu ? [testMenu] : []);
  const [dropdowns, setDropdowns] = useState([]);
  const [clearArmed, setClearArmed] = useState(false);
  const [textSizeDrag, setTextSizeDrag] = useState(null);
  const [snap, setSnap] = useState(null);
  const [boardCourse, setBoardCourse] = useState(RANKED[0].id);
  const [boardVersion, setBoardVersion] = useState(0); // (read again after a save or a clear)
  const board = useMemo(() => loadBoard(boardCourse), [boardCourse, boardVersion]);
  const [showBoard, setShowBoard] = useState(false);
  const [saved, setSaved] = useState(null); // the place the last round took on the board
  const [name, setName] = useState(lastName);
  const [wizard, setWizard] = useState(() => import.meta.env.DEV && new URLSearchParams(location.search).has('wizard'));
  const [cameras, setCameras] = useState([]);
  const [cameraProblem, setCameraProblem] = useState(null);
  const [calibrations, setCalibrations] = useState(loadCalibrations);
  const [gyroStatus, setGyroStatus] = useState(null);
  const [trackerStatus, setTrackerStatus] = useState('off');
  const gyro = useSyncExternalStore(subscribeGyro, gyroName);
  const input = useSyncExternalStore(subscribeLastInput, getLastInput);
  const pads = useGamepads();
  const container = useRef(null);
  const overlay = useRef(null);
  const game = useRef(null);
  const tracker = useMemo(() => new EyeTracker(), []);
  const lockLostAt = useRef(0);
  // XR: whether the headset's browser offers it, whether it's on, and why it wouldn't start
  const [xrSupported, setXrSupported] = useState(false);
  const [inXR, setInXR] = useState(false);
  const [xrProblem, setXrProblem] = useState(null);
  const viewAfterXR = useRef('normal');
  useEffect(() => {
    navigator.xr
      ?.isSessionSupported('immersive-vr')
      .then(setXrSupported)
      .catch(() => setXrSupported(false));
  }, []);

  const set = (patch) => setSettings((s) => ({ ...s, ...patch }));
  useEffect(() => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)), [settings]);
  useEffect(() => initSound(), []);
  useEffect(() => setVolume(settings.volume), [settings.volume]);
  useEffect(() => document.documentElement.style.setProperty('--text-scale', settings.textSize), [settings.textSize]);
  useEffect(() => {
    restoreGyro();
  }, []);

  // the game
  useEffect(() => {
    const g = new Game(container.current, overlay.current);
    game.current = g;
    let unwatchXR = null;
    const off = g.subscribe((type, s) => {
      setSnap(s);
      if (type === 'lockLost') {
        lockLostAt.current = performance.now();
        setOpen(true);
      } else if (type === 'xrStart') {
        setInXR(true);
        setXrProblem(null);
        setSettings((st) => ({ ...st, view: 'hmd' }));
        unwatchXR = watchXRInput(g.xr.session);
      } else if (type === 'xrEnd') {
        setInXR(false);
        unwatchXR?.();
        unwatchXR = null;
        setSettings((st) => ({ ...st, view: viewAfterXR.current }));
        viewAfterXR.current = 'normal';
      } else if (type === 'xrMenu') selectRef.current(MENU_TOGGLE);
    });
    setSnap(g.snapshot());
    return () => {
      off();
      unwatchXR?.();
      g.dispose();
      game.current = null;
    };
  }, []);
  useEffect(() => {
    game.current?.setSettings({
      view: settings.view,
      stereoDepth: settings.stereoDepth,
      stereoConvergence: settings.stereoConvergence,
      background: settings.background,
      skybox: settings.skybox,
      solidColor: settings.solidColor,
      vsync: settings.vsync,
      aimSensitivity: settings.aimSensitivity,
      invertY: settings.invertY,
      gyroMode: gyro && !inXR ? settings.gyroMode : 'off',
      gyroSensitivity: settings.gyroSensitivity,
      eyeSensitivity: settings.eyeSensitivity,
      eyeMode: usableCalibration(calibrations[settings.camera]) && !inXR ? settings.eyeMode : 'off',
      headMode: settings.camera && !inXR ? settings.headMode : 'off',
      headParallax: settings.headParallax,
      headWindow: settings.headWindow,
      gameFov: settings.gameFov,
      sightPins: settings.sightPins,
      vibration: settings.vibration,
      gamepad: settings.gamepad,
      handedness: settings.handedness,
      turning: settings.turning,
      movement: settings.movement,
      arrowPath: settings.arrowPath,
      xrResolution: settings.xrResolution,
    });
  }, [settings, gyro, calibrations, inXR]);
  useEffect(() => {
    menuNav.open = open;
    game.current?.setPaused('menu', open);
  }, [open]);
  useEffect(() => game.current?.setPaused('wizard', wizard), [wizard]);
  // Calibrate Head Tracking (eye/HeadWizard.jsx), and this camera's calibration from it
  const [headWizard, setHeadWizard] = useState(false);
  const anyWizard = wizard || headWizard;
  const [headCal, setHeadCal] = useState(null);
  useEffect(() => setHeadCal(loadHeadCalibration(settings.camera)), [settings.camera]);
  // home is one place for both calibrations: your head position (Set Head Position, in either; the
  // head calibration's still spell sets it too), else the head calibration's own (from before)
  const headHome = useMemo(() => {
    const seat = anyWizard ? null : loadSeat(settings.camera);
    return seat ? seatPlace(seat, tracker.fov) : null;
  }, [settings.camera, anyWizard, headCal, tracker]);
  const headCalHome = useMemo(() => (headHome ? { ...(headCal ?? {}), home: headHome } : headCal), [headCal, headHome]);
  useEffect(() => game.current?.setHeadCalibration(headCalHome), [headCalHome]);
  useEffect(() => game.current?.setPaused('headWizard', headWizard), [headWizard]);
  // the display's real size (either calibration sets it), for Head Tracking's Window
  useEffect(() => {
    if (!anyWizard) game.current?.setSettings({ headDisplay: loadDisplay() });
  }, [anyWizard]);

  // the cameras (their names come once one has been allowed)
  useEffect(() => {
    const read = () => listCameras().then(setCameras).catch(() => {});
    read();
    navigator.mediaDevices?.addEventListener?.('devicechange', read);
    const off = tracker.subscribe((what) => {
      if (what !== 'status') return;
      setTrackerStatus(tracker.status);
      if (tracker.status === 'on') read();
    });
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', read);
      off();
    };
  }, [tracker]);

  // (development only: ?wizard with no camera chosen takes the first)
  useEffect(() => {
    if (import.meta.env.DEV && wizard && !settings.camera && cameras[0]) set({ camera: cameras[0].deviceId });
  }, [wizard, cameras, settings.camera]);
  // the eye tracker: on while calibrating, or while Eye Aiming is on with a calibration for the camera
  // (one made before Eye Aiming followed the head is set aside: it needs doing again)
  const calibration = usableCalibration(calibrations[settings.camera]) ? calibrations[settings.camera] : null;
  const eyeOn = Boolean(settings.camera) && !inXR && (wizard || (settings.eyeMode !== 'off' && calibration));
  // (and while Head Tracking is on: it needs no calibration, only the face's place)
  const headOn = Boolean(settings.camera) && !inXR && (headWizard || settings.headMode !== 'off');
  const trackerOn = eyeOn || headOn;
  useEffect(() => {
    if (trackerOn) tracker.start(settings.camera);
    else tracker.stop();
  }, [trackerOn, settings.camera, tracker]);
  useEffect(() => game.current?.setHeadSource(() => tracker.latest), [tracker]);
  useEffect(() => () => tracker.stop(), [tracker]);
  // the camera tracking's guide (Game.js drawTrackGuide): with the head out of the picture, or near its
  // edge, for a moment, the way back toward home: Head Tracking's home, else your head position, else
  // the last Eye Aiming calibration's head, else the picture's middle (the direction by the head's
  // calibrated axes, so it's the way you move)
  const guideOn = trackerOn && !anyWizard;
  const guideCal = useRef(headCal);
  guideCal.current = headCal;
  useEffect(() => {
    let lastPlace = null;
    let badSince = null;
    const seat = loadSeat(settings.camera);
    game.current?.setTrackGuide(() => {
      if (!guideOn || tracker.status !== 'on') return null;
      const l = tracker.latest;
      const now = performance.now();
      const seen = Boolean(l?.face) && now - l.time < 500;
      if (seen) lastPlace = headPlace(l.features);
      const lost = !seen;
      const edge = seen && headCheck(l)?.edge;
      if (!lost && !edge) {
        badSince = null;
        return null;
      }
      badSince ??= now;
      if (now - badSince < 300 || (lost && !l && !lastPlace)) return null;
      if (!lastPlace) return { x: 0, y: 0, lost };
      const middle = [0, 0, lastPlace[2]];
      const home = game.current?.head.home ?? (seat ? seatPlace(seat, tracker.fov) : null) ?? calibration?.head?.mean ?? middle;
      const signs = guideCal.current?.signs ?? DEFAULT_SIGNS;
      let o = viewOffset(lastPlace, home, signs);
      // (home itself near the edge, or no way off it: toward the picture's middle)
      if (Math.hypot(o.x, o.y) < 2) o = viewOffset(lastPlace, middle, signs);
      return { x: -o.x, y: -o.y, lost };
    });
  }, [guideOn, tracker, settings.camera, calibration]);

  // where the eyes look, smoothed, for the game (held a moment through a blink)
  const smoothing = useRef(settings.eyeSmoothing);
  smoothing.current = settings.eyeSmoothing;
  useEffect(() => {
    const filter = new GazeFilter();
    let last = null;
    game.current?.setEyeSource(() => {
      const l = tracker.latest;
      const now = performance.now();
      if (!calibration || !l) return null;
      if (l.face && !l.blink) {
        if (l.time !== last?.time) {
          const guess = predictGaze(calibration, l.features);
          const p = guess && filter.filter(guess, l.time, smoothing.current);
          if (p) last = { time: l.time, p };
        }
      } else if (l.face) filter.blinked(l.time);
      return last && now - last.time < 400 ? last.p : null;
    });
  }, [calibration, tracker]);

  // the cards' buttons on the pad (A, B) and the keys (Space)
  const phase = snap?.phase ?? 'practice';
  const course = snap?.course ?? PRACTICE;
  const result = snap?.result;
  const qualifies = phase === 'done' && result && saved == null && makesBoard(result.score, result.course);
  /** A round of course `id` (Practice: back to practice); this course again if none given. */
  const startRound = useCallback((id) => {
    playTick();
    setShowBoard(false);
    setSaved(null);
    setOpen(false);
    game.current?.startRound(id);
    if (getLastInput() === 'mk') game.current?.lock();
  }, []);
  const toPractice = useCallback(() => startRound(PRACTICE), [startRound]);
  const openBoard = useCallback((id) => {
    setBoardCourse(id && id !== PRACTICE ? id : RANKED[0].id);
    setBoardVersion((v) => v + 1);
    setShowBoard(true);
  }, []);
  const stepBoard = useCallback((by) => {
    playTick();
    setBoardCourse((id) => RANKED[(RANKED.findIndex((c) => c.id === id) + by + RANKED.length) % RANKED.length].id);
  }, []);
  const saveScore = useCallback(() => {
    if (!result) return;
    playTick();
    const entry = { course: result.course, name: name.trim().slice(0, 16) || 'Archer', score: result.score, hits: result.hits, total: result.total, arrows: result.arrows, bullseyes: result.bullseyes, timeLeft: result.timeLeft, aim: result.aim, date: Date.now() };
    setSaved({ place: addToBoard(entry), date: entry.date });
    openBoard(result.course);
  }, [name, result, openBoard]);
  const closeBoard = useCallback(() => {
    playTick();
    setShowBoard(false);
  }, []);
  const card = !open && !anyWizard && (showBoard || phase === 'done');
  useEffect(() => {
    cardNav.primary = cardNav.secondary = cardNav.tertiary = cardNav.prev = cardNav.next = null;
    if (!card) return;
    if (showBoard) {
      cardNav.primary = () => startRound(boardCourse);
      cardNav.secondary = closeBoard;
      cardNav.prev = () => stepBoard(-1);
      cardNav.next = () => stepBoard(1);
      return;
    }
    cardNav.primary = qualifies ? saveScore : () => startRound();
    cardNav.secondary = () => {
      playTick();
      openBoard(result?.course);
    };
    cardNav.tertiary = toPractice;
  }, [card, qualifies, showBoard, boardCourse, result, saveScore, startRound, toPractice, closeBoard, stepBoard, openBoard]);

  // the menu
  const env = useMemo(
    () => ({
      views: availableViews({ headset: isPhoneOrHeadset(), xr: xrSupported }),
      inXR,
      input,
      inRound: phase === 'playing' || phase === 'countdown',
      course,
      gamepads: pads,
      gyro: { supported: gyroSupported(), name: gyro, status: gyroStatus },
      cameras,
      cameraError: cameraProblem,
      eye: { calibrated: Boolean(calibration), error: calibration ? calibration.error * calibration.width : 0 },
      head: { calibrated: Boolean(headCal) },
    }),
    [input, phase, course, pads, gyro, gyroStatus, cameras, cameraProblem, calibration, xrSupported, inXR],
  );
  const labelEnv = useMemo(() => ({ views: env.views }), [env.views]);
  const labels = useMemo(() => possibleLabels(labelEnv), [labelEnv]);
  const sliderNames = useMemo(() => possibleSliderNames(labelEnv), [labelEnv]);
  const menuState = { ...settings, textSize: textSizeDrag ?? settings.textSize, groups, dropdowns, clearArmed };
  const items = open ? menuItems(menuState, env) : [];
  const optionsShown = optionsPanel({ open, items, labels, sliderNames, status: open ? statusLine(snap, env) : null });
  // (the View panel beneath Options, where a headset can be used: the headset, into XR; in XR, the monitor, out)
  const viewShown = xrSupported || inXR ? viewPanel(inXR) : null;
  const panels = viewShown ? [optionsShown, viewShown] : [optionsShown];

  const closeMenu = () => {
    setOpen(false);
    const g = game.current;
    const s = g?.snapshot();
    if (g && s.phase !== 'done' && getLastInput() === 'mk') g.lock();
  };

  const onSelect = (id) => {
    const color = parseColor(id);
    if (color) {
      set({ [color.id]: color.value });
      return;
    }
    const slide = parseSlide(id);
    const slideEnd = parseSlideEnd(id);
    if (!slide && !slideEnd) playTick();
    if (slide) {
      if (slide.id === 'textSize') setTextSizeDrag(slide.value);
      else set({ [slide.id]: slide.value });
      return;
    }
    if (slideEnd) {
      if (slideEnd === 'textSize' && textSizeDrag != null) {
        set({ textSize: textSizeDrag });
        setTextSizeDrag(null);
      }
      return;
    }
    if (id === VIEW_TOGGLE) {
      if (inXR) {
        viewAfterXR.current = 'normal';
        game.current?.exitXR();
      } else
        game.current
          ?.enterXR()
          .catch((e) => setXrProblem(e?.message || "The headset wouldn't start"));
      return;
    }
    if (id === MENU_TOGGLE) {
      if (open) closeMenu();
      else setOpen(true);
      return;
    }
    if (GROUPS.includes(id) || SUBGROUPS.includes(id)) {
      setGroups(toggleAlone(id, GROUPS.includes(id) ? GROUPS : SUBGROUPS));
      setDropdowns([]);
      return;
    }
    const siblings = Object.values(DROPDOWNS).find((list) => list.includes(id));
    if (siblings) {
      setDropdowns(toggleAlone(id, siblings));
      return;
    }
    if (id.startsWith(PICK_PREFIX)) {
      const choice = pickedChoice(items, id);
      if (!choice) return;
      if (choice.value === ALLOW_CAMERAS) {
        // (the browser's prompt; once allowed, the cameras come with their names, and the dropdown stays open to choose)
        setCameraProblem(null);
        allowCameras()
          .then(() => listCameras())
          .then(setCameras)
          .catch((e) => {
            setCameraProblem(cameraError(e));
            listCameras().then(setCameras).catch(() => {});
          });
        return;
      }
      setDropdowns((list) => list.filter((x) => x !== choice.id));
      // the headset's view: into XR (this click the gesture it needs); another view: out of it
      if (choice.id === 'view') {
        if (choice.value === 'hmd') {
          if (!inXR)
            game.current
              ?.enterXR()
              .catch((e) => setXrProblem(e?.message || "The headset wouldn't start"));
          return;
        }
        if (inXR) {
          viewAfterXR.current = choice.value;
          game.current?.exitXR();
          return;
        }
      }
      if (choice.id === 'course') {
        startRound(choice.value);
        return;
      }
      set({ [choice.id]: choice.value });
      // Eye Aiming turned on with no calibration for this camera yet: straight to the calibration
      if (choice.id === 'eyeMode' && choice.value !== 'off' && !usableCalibration(calibrations[settings.camera])) {
        setOpen(false);
        setWizard(true);
      }
      return;
    }
    if (TOGGLES.includes(id)) {
      set({ [id]: !settings[id] });
      return;
    }
    switch (id) {
      case 'handedness':
        set({ handedness: settings.handedness === 'left' ? 'right' : 'left' });
        break;
      case 'turning':
        set({ turning: settings.turning === 'snap' ? 'smooth' : 'snap' });
        break;
      case 'movement':
        set({ movement: settings.movement === 'teleport' ? 'smooth' : 'teleport' });
        break;
      case 'leaderboard':
        setOpen(false);
        openBoard(course);
        break;
      case 'gatherArrows':
        game.current?.gatherArrows();
        break;
      case 'clearBoard':
        if (clearArmed) {
          clearBoard();
          setBoardVersion((v) => v + 1);
          setClearArmed(false);
        } else {
          setClearArmed(true);
          setTimeout(() => setClearArmed(false), 3000);
        }
        break;
      case 'findGyro':
        setGyroStatus(null);
        requestGyro()
          .then((found) => setGyroStatus(found === '' ? 'No Gyro in It' : null))
          .catch(() => setGyroStatus('Not Found'));
        break;
      case 'calibrateHead':
        setOpen(false);
        setHeadWizard(true);
        break;
      case 'calibrate':
        setOpen(false);
        setWizard(true);
        break;
      default:
    }
  };
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  useMenuKeys(selectRef);
  // a slider's drag let go off the slider: the text size takes (threejs-ui)
  useEffect(() => {
    if (textSizeDrag == null) return;
    const up = () => selectRef.current(`slideEnd:textSize`);
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, [textSizeDrag]);

  // keys: Enter / Esc, Options; Space, the card's button
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.defaultPrevented || anyWizard || e.target.closest?.('input, textarea, select')) return;
      if (e.code === 'Escape' && showBoard && cardNav.secondary && !open) {
        e.preventDefault();
        cardNav.secondary();
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Escape') {
        // (the Esc that freed the mouse: it has opened Options already)
        if (e.code === 'Escape' && performance.now() - lockLostAt.current < 300) return;
        e.preventDefault();
        selectRef.current(MENU_TOGGLE);
      } else if (e.code === 'Space' && cardNav.primary && !open) {
        e.preventDefault();
        cardNav.primary();
      } else if (e.code === 'KeyH' && !inXR && settings.camera) {
        // H: Calibrate Head Tracking
        e.preventDefault();
        setOpen(false);
        setHeadWizard(true);
      } else if (e.code === 'KeyC' && !inXR && settings.camera) {
        // C: Calibrate Eye Aiming
        e.preventDefault();
        setOpen(false);
        setWizard(true);
      } else if (e.code === 'KeyP' && cardNav.tertiary && !open) {
        e.preventDefault();
        cardNav.tertiary();
      } else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && cardNav.prev && !open) {
        e.preventDefault();
        (e.code === 'ArrowLeft' ? cardNav.prev : cardNav.next)();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anyWizard, open, showBoard, inXR, settings.camera]);

  // XR: Options and the cards on the game's own panels
  const onCardSelect = (id) => {
    if (id === 'card:save') saveScore();
    else if (id === 'card:again') startRound();
    else if (id === 'card:practice') toPractice();
    else if (id === 'card:board') {
      playTick();
      openBoard(result?.course);
    } else if (id === 'card:prev') stepBoard(-1);
    else if (id === 'card:next') stepBoard(1);
    else if (id === 'card:play') startRound(boardCourse);
    else if (id === 'card:close') closeBoard();
  };
  const cardSelectRef = useRef(onCardSelect);
  cardSelectRef.current = onCardSelect;
  const xrCard = inXR && card ? xrCardPanel({ showBoard, boardCourse, board, saved, result, qualifies, name }) : null;
  useEffect(() => {
    game.current?.setXRPanels({
      menu: inXR && open ? optionsShown : null,
      view: inXR && open ? viewShown : null,
      card: xrCard,
      onMenu: (id) => selectRef.current(id),
      onCard: (id) => cardSelectRef.current(id),
      textSize: settings.textSize,
    });
  });

  const sbs = SCREEN_STEREO_VIEWS.includes(settings.view) ? (settings.view === 'sbs' ? 'half' : 'full') : null;
  const playing = phase === 'playing' || phase === 'countdown';
  return (
    <div className="game-root">
      <div className="game-view" ref={container} />
      <canvas className="game-overlay" ref={overlay} />
      {playing && !card && <Eyes sbs={sbs}>{<RoundHud snap={snap} />}</Eyes>}
      {phase === 'practice' && !card && <Eyes sbs={sbs}>{<PracticeHud snap={snap} />}</Eyes>}
      {card && (
        <div className="card-layer">
          {showBoard ? (
            <BoardCard course={boardCourse} board={board} highlight={saved?.date} onPlay={() => startRound(boardCourse)} onStep={stepBoard} onClose={closeBoard} />
          ) : (
            <ResultCard
              result={result}
              qualifies={qualifies}
              name={name}
              setName={setName}
              onSave={saveScore}
              onPlay={() => startRound()}
              onPractice={toPractice}
              onBoard={() => openBoard(result?.course)}
            />
          )}
        </div>
      )}
      <Hud panels={panels} onSelect={onSelect} sbs={sbs} resizable />
      {wizard && (
        <EyeWizard
          tracker={tracker}
          smoothing={settings.eyeSmoothing}
          turnSpeed={settings.eyeSensitivity}
          gameFov={settings.gameFov}
          headMode={settings.headMode}
          onSetting={set}
          previous={calibration}
          onCancel={() => setWizard(false)}
          onDone={(model) => {
            const next = { ...calibrations, [settings.camera]: model };
            setCalibrations(next);
            localStorage.setItem(CALIBRATION_KEY, JSON.stringify(next));
            if (settings.eyeMode === 'off') set({ eyeMode: 'steer' });
            setWizard(false);
          }}
        />
      )}
      {headWizard && (
        <HeadWizard
          tracker={tracker}
          parallax={settings.headParallax}
          windowDistance={settings.headWindow}
          gameFov={settings.gameFov}
          mode={settings.headMode}
          onSetting={set}
          previous={headCalHome}
          onCancel={() => setHeadWizard(false)}
          onSave={(cal) => {
            saveHeadCalibration(settings.camera, cal);
            setHeadCal(cal);
          }}
          onDone={(cal) => {
            saveHeadCalibration(settings.camera, cal);
            setHeadCal(cal);
            if (settings.headMode === 'off') set({ headMode: 'move' });
            setHeadWizard(false);
          }}
        />
      )}
      {!anyWizard && trackerStatus === 'error' && trackerOn && <p className="toast">{eyeOn ? 'Eye Aiming' : 'Head Tracking'}: {tracker.error}</p>}
      {cameraProblem && open && <p className="toast">Camera: {cameraProblem}</p>}
      {xrProblem && open && <p className="toast">XR: {xrProblem}</p>}
    </div>
  );
}

/** Options' status line: the round, and how it's aimed. */
function statusLine(snap, env) {
  if (!snap) return null;
  const lines = [];
  if (snap.phase === 'playing' || snap.phase === 'countdown') lines.push(`Paused: ${snap.courseName}, ${clock(snap.time)} left, ${snap.score} points, ${snap.hits} / ${snap.total} targets`);
  else if (snap.phase === 'practice') lines.push('Practice: choose a Course for a round');
  if (env.gyro.name) lines.push(`Gyro: ${env.gyro.name}`);
  return lines;
}

/** Its children once, or in 3D: SBS a copy for each eye (as the panels are). */
function Eyes({ sbs, children }) {
  if (!sbs) return children;
  return (
    <div className={`sbs-eyes ${sbs}`}>
      {[0, 1].map((eye) => (
        <div key={eye} className="sbs-eye" aria-hidden={eye === 1 || undefined}>
          {children}
        </div>
      ))}
    </div>
  );
}

function RoundHud({ snap }) {
  if (!snap) return null;
  const low = snap.time <= 10;
  return (
    <>
      <div className="round-hud">
        <span className={`chip time${low ? ' low' : ''}`}>{clock(Math.ceil(snap.time))}</span>
        <span className="chip">
          <b>{snap.score}</b> points
        </span>
        <span className="chip">
          <b>
            {snap.hits} / {snap.total}
          </b>{' '}
          targets
        </span>
        <span className="chip">
          <b>{snap.arrows}</b> arrows
        </span>
      </div>
      {snap.phase === 'countdown' && <div className="countdown">{Math.ceil(snap.countdown)}</div>}
      {snap.paused && <div className="hint">Paused</div>}
    </>
  );
}


/** Practice: a Practice chip. */
function PracticeHud({ snap }) {
  if (!snap) return null;
  return (
    <>
      <div className="round-hud">
        <span className="chip">
          <b>Practice</b>
        </span>
      </div>
      {snap.paused && <div className="hint">Paused</div>}
    </>
  );
}

function ResultCard({ result, qualifies, name, setName, onSave, onPlay, onPractice, onBoard }) {
  if (!result) return null;
  return (
    <div className="card">
      <h1>
        {result.courseName}: {result.cleared ? 'cleared!' : "time's up"}
      </h1>
      <p className="big-score">{result.score}</p>
      <div className="menu-well result-well">
        <span className="well-name">Targets</span>
        <span className="well-value">
          {result.hits} / {result.total}
        </span>
        <span className="well-name">Arrows</span>
        <span className="well-value">
          {result.arrows} ({Math.round(result.accuracy * 100)}% scored)
        </span>
        <span className="well-name">Tens</span>
        <span className="well-value">
          {result.bullseyes}
          {result.xs ? ` (${result.xs} X)` : ''}
        </span>
        <span className="well-name">Longest</span>
        <span className="well-value">{result.longest ? `${result.longest.toFixed(1)} m` : '–'}</span>
        {result.cleared && (
          <>
            <span className="well-name">Time bonus</span>
            <span className="well-value">
              +{result.bonus} ({result.timeLeft.toFixed(1)} s left)
            </span>
          </>
        )}
        {result.aim && (
          <>
            <span className="well-name">Aim assist</span>
            <span className="well-value">{result.aim}</span>
          </>
        )}
      </div>
      {qualifies ? (
        <>
          <p className="muted">A place on the leaderboard: your name?</p>
          <form
            className="card-buttons"
            onSubmit={(e) => {
              e.preventDefault();
              onSave();
            }}
          >
            <input className="name-input" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} autoFocus aria-label="Your name" />
            <button className="menu-btn primary" type="submit">
              Save
            </button>
          </form>
        </>
      ) : (
        <div className="card-buttons">
          <button className="menu-btn primary" onClick={onPlay}>
            Play Again
          </button>
          <button className="menu-btn" onClick={onPractice}>
            Practice
          </button>
          <button className="menu-btn" onClick={onBoard}>
            Leaderboard
          </button>
        </div>
      )}
    </div>
  );
}

/** XR: the result or the leaderboard as a panel (xrPanel.js): a title, a well of rows, buttons. */
function xrCardPanel({ showBoard, boardCourse, board, saved, result, qualifies, name }) {
  const toggle = { id: 'card:toggle', icon: 'trophy' };
  if (showBoard) {
    const rows = board.length
      ? board.slice(0, 10).map((e, i) => [`${i + 1}. ${e.name}${e.date === saved?.date ? '  (you)' : ''}`, `${e.score} pts · ${e.hits} / ${e.total} · ${e.aim || 'no assist'}`])
      : [['No rounds yet', 'kept on this device']];
    return {
      toggle,
      title: `Leaderboard: ${courseById(boardCourse).name}`,
      open: true,
      minWidth: 900,
      items: [
        { id: 'card:well', well: rows },
        { id: 'card:play', label: 'Play This Course', icon: 'play', primary: true },
        { id: 'card:prev', label: '‹ Previous Course' },
        { id: 'card:next', label: 'Next Course ›' },
        { id: 'card:close', label: 'Back' },
      ],
    };
  }
  if (!result) return null;
  const rows = [
    ['Targets', `${result.hits} / ${result.total}`],
    ['Arrows', `${result.arrows} (${Math.round(result.accuracy * 100)}% scored)`],
    ['Tens', `${result.bullseyes}${result.xs ? ` (${result.xs} X)` : ''}`],
    ['Longest', result.longest ? `${result.longest.toFixed(1)} m` : '–'],
    ...(result.cleared ? [['Time bonus', `+${result.bonus} (${result.timeLeft.toFixed(1)} s left)`]] : []),
  ];
  const buttons = qualifies
    ? [
        { id: 'card:save', label: `Save Score as ${name.trim() || 'Archer'}`, icon: 'trophy', primary: true },
        { id: 'card:practice', label: 'Practice', icon: 'target' },
      ]
    : [
        { id: 'card:again', label: 'Play Again', icon: 'play', primary: true },
        { id: 'card:practice', label: 'Practice', icon: 'target' },
        { id: 'card:board', label: 'Leaderboard', icon: 'trophy' },
      ];
  return {
    toggle,
    title: `${result.courseName}: ${result.cleared ? 'cleared!' : "time's up"}`,
    status: [`${result.score} points${qualifies ? ': a place on the leaderboard' : ''}`],
    open: true,
    minWidth: 760,
    items: [{ id: 'card:well', well: rows }, ...buttons],
  };
}

function BoardCard({ course, board, highlight, onPlay, onStep, onClose }) {
  return (
    <div className="card">
      <h1>Leaderboard</h1>
      <div className="board-tabs">
        <button className="menu-btn" onClick={() => onStep(-1)} aria-label="Previous course">
          ‹
        </button>
        <span className="board-course">{courseById(course).name}</span>
        <button className="menu-btn" onClick={() => onStep(1)} aria-label="Next course">
          ›
        </button>
      </div>
      {board.length ? (
        <table className="board">
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>Score</th>
              <th>Targets</th>
              <th>Arrows</th>
              <th>Aim</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            {board.map((e, i) => (
              <tr key={e.date} className={e.date === highlight ? 'mine' : undefined}>
                <td>{i + 1}</td>
                <td>{e.name}</td>
                <td>
                  <b>{e.score}</b>
                </td>
                <td>
                  {e.hits} / {e.total}
                </td>
                <td>{e.arrows}</td>
                <td>{e.aim || '–'}</td>
                <td>{new Date(e.date).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No rounds on this course yet. Scores are kept on this device.</p>
      )}
      <div className="card-buttons">
        <button className="menu-btn primary" onClick={onPlay}>
          Play This Course
        </button>
        <button className="menu-btn" onClick={onClose}>
          Back
        </button>
      </div>
    </div>
  );
}
