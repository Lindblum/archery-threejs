// Options menu model (threejs-ui: one template, two renderers: Hud.jsx windowed, game/xrPanel.js
// in XR): the groups Game, Top Scores, Controls, Display, Accessibility and About, each opening a
// list of setting buttons beneath it, each "Name: Value". A dropdown opens a list of choices
// beneath it (a chevron on its right); a slider sets a value along its track; the rest toggle or
// act when pressed.
//
// Controls differs from the other projects' (a group with no settings): it has the gamepad and
// aim settings first, Gyro Turning, Head Turning and Head Tracking each a submenu of their own (one
// open at a time), then the shared drawing of the input last touched. In XR the
// aiming settings (the mouse's, the gyro's, the eyes') are disabled: the bow is aimed by hand.

import { ABOUT_LINKS, aboutRows } from './about.js';
import { controlsGuide } from './controlsGuide.js';
import { THEMES, themeLabel, themeOptions } from './theme.js';
import { controlsFor } from './controls.js';
import { COURSES, PRACTICE, courseById } from './game/course.js';
import { SKIES, skyById } from './game/skies.js';

export const MENU_TITLE = 'Archery';

/** Options' gear (opens and closes it). */
export const MENU_TOGGLE = 'menu:toggle';

export function optionsPanel(menu) {
  return {
    id: 'options',
    toggle: { id: MENU_TOGGLE, icon: 'gear', label: menu.open ? 'Hide options' : 'Show options' },
    title: MENU_TITLE,
    ...menu,
  };
}

/** The View panel's one button (threejs-ui): outside XR the headset, entering XR; in XR the monitor, back to Normal. */
export const VIEW_TOGGLE = 'view:toggle';

/** The View panel, as in the other projects: one button, never opened, beneath Options. */
export function viewPanel(inXR) {
  const label = inXR ? 'Normal view' : 'XR: HMD Stereo';
  return { id: 'view', toggle: { id: VIEW_TOGGLE, icon: inXR ? 'monitor' : 'vr', label }, title: label, open: false, items: [] };
}

/** Display → Background, in list order (passthrough last). */
export const BACKGROUNDS = ['solid', 'skybox', 'passthrough'];
const BACKGROUND_LABELS = { solid: 'Solid', skybox: 'Skybox', passthrough: 'Passthrough (XR Only)' };
export const SOLID_BACKGROUND = '#242424';
/** A colour picker's id: "color:<id>=<#rrggbb>". */
export const COLOR_PREFIX = 'color:';
export const colorId = (id, value) => `${COLOR_PREFIX}${id}=${value}`;
export function parseColor(id) {
  if (!id.startsWith(COLOR_PREFIX)) return null;
  const [name, value] = id.slice(COLOR_PREFIX.length).split('=');
  return /^#[0-9a-f]{6}$/i.test(value) ? { id: name, value: value.toLowerCase() } : null;
}

/** Display → View Mode. Of the XR views, the headset's: the phones' are listed (as everywhere) but not in this game. */
export const VIEWS = ['normal', 'sbs', 'sbsFull', 'hmd', 'phoneAR', 'phoneViewer'];
export const XR_VIEWS = ['hmd', 'phoneAR', 'phoneViewer'];
export const SCREEN_STEREO_VIEWS = ['sbs', 'sbsFull'];
const VIEW_LABELS = {
  normal: 'Normal',
  sbs: '3D: SBS (Half)',
  sbsFull: '3D: SBS (Full)',
  hmd: 'XR: HMD Stereo',
  phoneAR: 'XR: Phone AR',
  phoneViewer: 'XR: Phone Viewer',
};
export const VIEW_ICONS = { normal: 'monitor', sbs: 'monitorSbs', sbsFull: 'monitorSbsFull', hmd: 'vr', phoneAR: 'phone', phoneViewer: 'phoneViewer' };
const NO_PHONE_XR = "Not in this game: it's played in a headset";
const NO_HEADSET = 'Needs a WebXR headset (its browser, or a PC browser with a headset connected)';
const NOT_IN_XR = 'Not used in XR: you aim the bow with your hands';
/** In XR, these settings don't apply: disabled there. */
const XR_UNUSED = ['aimSensitivity', 'invertY', 'gyroMode', 'findGyro', 'gyroSensitivity', 'camera', 'calibrate', 'eyeMode', 'eyeSensitivity', 'eyeSmoothing', 'headMode', 'headParallax', 'headWindow', 'gameFov'];
/** Accessibility → Handedness: which hand draws (the bow in the other). */
export const HANDEDNESS = ['right', 'left'];
const HANDEDNESS_LABELS = { right: 'Right-Handed', left: 'Left-Handed' };
/** Accessibility → XR Turning (the right stick) and XR Movement (the left stick); only in XR. */
export const TURNING = ['smooth', 'snap'];
export const MOVEMENT = ['smooth', 'teleport'];
const TURNING_LABELS = { smooth: 'Smooth', snap: 'Snap' };
const MOVEMENT_LABELS = { smooth: 'Smooth', teleport: 'Teleport' };

/** The views this device can show: the windowed ones (3D: SBS not in a headset's browser), and the headset's if WebXR has one (`env.xr`). */
export function availableViews(env) {
  return VIEWS.filter((view) => (SCREEN_STEREO_VIEWS.includes(view) ? !env.headset : view === 'normal' || (view === 'hmd' && env.xr)));
}

/** Controls → Gyro Turning and Head Turning, in list order. */
export const GYRO_MODES = ['off', 'drawn', 'always'];
const GYRO_LABELS = { off: 'Off', drawn: 'While Drawn', always: 'Always' };
/** Head Turning: off, or on (the view turns toward where your face points; the arrow still flies where the bow points). */
// (Always keeps its old id, 'steer', so a saved On stays on)
export const EYE_MODES = ['off', 'drawn', 'steer'];
const EYE_LABELS = { off: 'Off', drawn: 'While Drawn', steer: 'Always' };

/** A label's setting name and its value, split at the first ": ". */
export function splitLabel(label) {
  const at = label.indexOf(': ');
  return at < 0 ? { name: label, value: '' } : { name: label.slice(0, at), value: label.slice(at + 2) };
}

export const PICK_PREFIX = 'pick:';

/** Controls → Aim Sensitivity (mouse and right stick) and Gyro Sensitivity: a multiplier. */
export const AIM_SENSITIVITY = Object.freeze({ min: 0.25, max: 2, step: 0.05, default: 1 });
export const GYRO_SENSITIVITY = Object.freeze({ min: 0.25, max: 2, step: 0.25, default: 1 });
/** Controls → Turn Multiplier: how fast the view turns toward where your face points (1: as it did). */
export const EYE_SENSITIVITY = Object.freeze({ min: 0.05, max: 2, step: 0.05, default: 1 });
/** Controls → Path Smoothing: how much the face's aim is steadied (more: steadier, slower to follow). */
export const EYE_SMOOTHING = Object.freeze({ min: 0, max: 0.95, step: 0.05, default: 0.5 });
/** Controls → Motion Multiplier: how far the camera moves for the head's move (1: as far). */
export const HEAD_PARALLAX = Object.freeze({ min: 0.25, max: 5, step: 0.25, default: 2 });
/** Tracking Smoothing (Camera Tracking Calibration): how much the head's place is steadied (more: steadier, slower to follow). */
export const HEAD_SMOOTHING = Object.freeze({ min: 0, max: 0.95, step: 0.05, default: 0.25 });
/** Controls → Head Tracking: off; Move (the camera follows the head); Window (the screen as a real window). */
export const HEAD_MODES = ['off', 'move', 'window'];
const HEAD_LABELS = { off: 'Off', move: 'Move', window: 'Window' };
/** Controls → Window Depth (m): how far into the world the screen's window sits (0: at the screen, a real window). */
export const HEAD_WINDOW = Object.freeze({ min: 0, max: 30, step: 0.5, default: 5 });
export const windowDistanceText = (m) => (m > 0 ? `${m} m` : 'Screen');
/** Display → Field of View (degrees, top to bottom): the game camera's, before drawing zooms it. */
export const GAME_FOV = Object.freeze({ min: 40, max: 100, step: 2, default: 72 });

/** Accessibility → Volume, Vibration, Text Size (threejs-ui). */
export const VOLUME = Object.freeze({ min: 0, max: 1, step: 0.1, default: 1 });
export const VIBRATION = Object.freeze({ min: 0, max: 2, step: 0.1, default: 1 });
export const BOW_SWAY = Object.freeze({ min: 0, max: 1, step: 0.1, default: 1 });
export const TEXT_SIZE = Object.freeze({ min: 0.75, max: 2, step: 0.25, default: 1 });
/** Display → 3D Depth, 3D Convergence, XR Resolution (threejs-ui). */
export const STEREO_DEPTH = Object.freeze({ min: 0, max: 2, step: 0.1, default: 1 });
export const STEREO_CONVERGENCE = Object.freeze({ min: 0.5, max: 20, step: 0.5, default: 10 });
export const XR_RESOLUTION = Object.freeze({ min: 0.5, max: 1, step: 0.05, default: 1 });

/** `value` within `spec` ({ min, max, step, default }), snapped to its steps. */
export function snapToSlider(spec, value) {
  const n = value == null || value === '' ? NaN : Number(value); // (nothing saved: the default, not 0)
  const v = Math.min(spec.max, Math.max(spec.min, Number.isFinite(n) ? n : spec.default));
  return +(Math.round(v / spec.step) * spec.step).toFixed(4);
}

const SLIDE_PREFIX = 'slide:';
const SLIDE_END_PREFIX = 'slideEnd:';
export const slideId = (id, value) => `${SLIDE_PREFIX}${id}=${value}`;
export function parseSlide(slide) {
  if (!slide?.startsWith(SLIDE_PREFIX)) return null;
  const [id, value] = slide.slice(SLIDE_PREFIX.length).split('=');
  return { id, value: Number(value) };
}
export const slideEndId = (id) => `${SLIDE_END_PREFIX}${id}`;
export const parseSlideEnd = (id) => (id?.startsWith(SLIDE_END_PREFIX) ? id.slice(SLIDE_END_PREFIX.length) : null);

const percent = (v) => `${Math.round(v * 100)}%`;
const metres = (v) => `${v.toFixed(1)} m`;
const onOff = (v) => (v ? 'On' : 'Off');

function dropdown(state, id, choices, current) {
  return {
    open: state.dropdowns.includes(id),
    options: choices.map((choice, i) => ({ ...choice, id: `${PICK_PREFIX}${id}:${i}`, selected: choice.value === current })),
  };
}

/** Whether the mouse is over a windowed panel: the keys that move you work the panel instead. */
export const menuPointer = { over: false };
/** The windowed panel, for the gamepad (input.js): `open`, `act(action, opts)`, `select(id)`. Set by Hud.jsx / App.jsx. */
export const menuNav = { open: false, act: null, select: null };

/** Every setting in `items`, the ones inside groups (and side by side in a row) included. */
export function settingItems(items) {
  return items.flatMap((item) => (item.group ? settingItems(item.group.items) : item.row ?? [item]));
}

/** The dropdown choice a "pick:<id>:<index>" id names, from `items`: { id, value } or null. */
export function pickedChoice(items, pickId) {
  const [id, index] = pickId.slice(PICK_PREFIX.length).split(':');
  const option = settingItems(items).find((item) => item.id === id)?.dropdown?.options[Number(index)];
  return option && !option.disabled ? { id, value: option.value } : null;
}

/** A gamepad's name as the browser gives it, shortened ("Xbox 360 Controller (XInput STANDARD GAMEPAD)" → "Xbox 360 Controller"). */
// (known pads by maker and model, as the id carries them: Chrome's "Vendor: 054c Product: 09cc", Firefox's "054c-09cc-")
const KNOWN_PADS = {
  '054c:05c4': 'DualShock 4',
  '054c:09cc': 'DualShock 4',
  '054c:0ba0': 'DualShock 4',
  '054c:0ce6': 'DualSense',
  '054c:0df2': 'DualSense Edge',
  '057e:2009': 'Switch Pro Controller',
};
export const padName = (id) => {
  const m = /Vendor:\s*([0-9a-f]{4})\s*Product:\s*([0-9a-f]{4})/i.exec(id ?? '') ?? /^([0-9a-f]{4})-([0-9a-f]{4})-/i.exec(id ?? '');
  const known = m && KNOWN_PADS[`${m[1].toLowerCase()}:${m[2].toLowerCase()}`];
  return known ?? shortPadName(id);
};
const shortPadName = (id) => (id ?? '').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '').replace(/\s*\((?:STANDARD GAMEPAD|XInput[^)]*|Vendor:[^)]*)[^)]*\)/gi, '').replace(/\s+/g, ' ').trim() || 'Gamepad';
/** Camera's choice that asks to use the cameras, so they can be listed (the browser hides them until then). */
export const ALLOW_CAMERAS = 'allow-cameras';
const cameraName = (camera, i) => (camera.label || `Camera ${i + 1}`).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)/i, '');

/**
 * Items: the groups Game, Top Scores, Controls, Display, Accessibility and About. `env`: { views, input, gamepads:
 * [{ id }], gyro: { supported (WebHID), name (connected device, or null), status }, cameras:
 * [{ deviceId, label }], eye: { calibrated, error (px), status } }.
 */
export function menuItems(state, env) {
  const settings = settingsById(state, env);
  const group = (id, label, icon, ids, extra = {}) => ({
    id,
    label,
    icon,
    group: { open: state.groups.includes(id), items: ids.map((setting) => (typeof setting === 'string' ? settings[setting] : setting)).filter(Boolean), ...extra },
  });
  const input = env.input ?? 'mk';
  const controlsOpen = state.groups.includes('controls');
  return [
    group('game', 'Game', 'target', ['course', 'gatherArrows']),
    // (each course's best round on this device, and a button to forget them)
    ...(env.topScores ? [group('scores', 'Top Scores', 'trophy', [{ id: 'topScores', well: env.topScores }, 'clearBoard'])] : []),
    {
      ...group('controls', 'Controls', 'controls', [
        'gamepad',
        'aimSensitivity',
        'invertY',
        'gyroMode',
        'gyroSensitivity', // (Gyro Controller hidden: the pads have been found without it; 'findGyro' still works)
        'camera',
        // (the camera's features, each turned on by itself; their calibrations and finer settings in one panel)
        'calibrate',
        'headMode',
        'eyeMode',
      ]),
    },
    group('display', 'Display', 'display', ['theme', 'view', 'stereoDepth', 'stereoConvergence', 'background', 'skybox', 'solidColor', 'gameFov', 'vsync', 'xrResolution']),
    group('accessibility', 'Accessibility', 'accessibility', ['handedness', 'turning', 'movement', 'sightPins', 'arrowPath', 'bowSway', 'volume', 'vibration', 'textSize', 'controllerGuide']),
    // (read-only; its text can be selected, to copy the version)
    group('about', 'About', 'about', [{ id: 'about:well', well: aboutRows(MENU_TITLE), links: ABOUT_LINKS, selectable: true }]),
  ].map((item) => (item.id === 'controls' ? { ...item, group: { ...item.group, guide: controlsOpen ? controlsGuide(input, controlsFor(state.handedness)) : null } } : item));
}

function settingsById(state, env) {
  const screenStereo = SCREEN_STEREO_VIEWS.includes(state.view);
  const pads = env.gamepads ?? [];
  const gyro = env.gyro ?? {};
  const hidden = (env.cameras ?? []).some((c) => !c.deviceId);
  const cameras = (env.cameras ?? []).filter((c) => c.deviceId);
  const currentPad = state.gamepad === 'auto' ? null : pads.find((p) => p.id === state.gamepad);
  const camera = cameras.findIndex((c) => c.deviceId === state.camera);
  // the camera's two uses, each turned on by itself: Eye Tracking (then its calibration and Head Turning) and Head Tracking
  const headCamera = camera >= 0;
  const headTracking = headCamera && state.headMode !== 'off' && Boolean(state.headMode);
  const eye = { ...(env.eye ?? {}), calibrated: camera >= 0 && Boolean(env.eye?.calibrated) };
  const eyeAiming = camera >= 0 && state.eyeMode !== 'off'; // (calibrated or not: uncalibrated, it aims by the display's geometry)
  const items = [
    // --- Game ---
    {
      id: 'course',
      label: `Course: ${courseById(env.course).name}`,
      icon: 'play',
      title: 'Practice: shoot freely, nothing kept. A course: a round against the clock, hitting every target; choosing the one you are on starts it again',
      dropdown: dropdown(
        state,
        'course',
        COURSES.map((c) => ({ value: c.id, label: c.name, icon: c.id === PRACTICE ? 'target' : 'play', title: c.blurb })),
        env.course ?? PRACTICE,
      ),
    },
    { id: 'gatherArrows', label: 'Gather Arrows', icon: 'arrow', title: 'Pick up every arrow shot (they stay where they land until then, or a new round)' },
    {
      id: 'sightPins',
      label: `Sight Pins: ${onOff(state.sightPins)}`,
      icon: 'crosshair',
      title: 'Marks beneath the aim for 10 to 50 m: at full draw, put the pin for the distance on the target',
    },
    {
      id: 'clearBoard',
      label: state.clearArmed ? 'Clear: Press Again' : 'Clear',
      icon: 'delete',
      title: 'Forget every score kept on this device',
    },
    // --- Controls ---
    {
      id: 'gamepad',
      label: `Gamepad: ${state.gamepad === 'auto' ? 'Auto' : currentPad ? padName(currentPad.id) : 'Not Connected'}`,
      icon: 'gamepad',
      dropdown: dropdown(
        state,
        'gamepad',
        [
          { value: 'auto', label: 'Auto', icon: 'gamepad', title: 'The first gamepad connected' },
          ...pads.map((p, i) => ({ value: p.id, label: `${i + 1}: ${padName(p.id)}`, icon: 'gamepad', title: p.id })),
          ...(pads.length ? [] : [{ value: 'none', label: 'None Found', disabled: true, title: 'Connect a gamepad and press one of its buttons' }]),
        ],
        state.gamepad,
      ),
      title: 'Which gamepad plays, if more than one is connected (press a button on a pad for the browser to list it)',
    },
    {
      id: 'aimSensitivity',
      label: `Aim Sensitivity: ${percent(state.aimSensitivity)}`,
      icon: 'crosshair',
      slider: { ...AIM_SENSITIVITY, value: state.aimSensitivity },
      title: 'How fast the mouse and the right stick turn you',
    },
    { id: 'invertY', label: `Invert Look Y: ${onOff(state.invertY)}`, icon: 'crosshair', title: 'Up on the mouse or right stick looks down' },
    {
      id: 'gyroMode',
      label: `Gyro Turning: ${GYRO_LABELS[state.gyroMode]}`,
      icon: state.gyroMode !== 'off' ? 'gyroOn' : 'gyroOff',
      disabled: !gyro.supported, // (on first, then Gyro Controller and Gyro Sensitivity)
      dropdown: gyro.supported ? dropdown(state, 'gyroMode', GYRO_MODES.map((m) => ({ value: m, label: GYRO_LABELS[m], icon: m === 'off' ? 'gyroOff' : 'gyroOn' })), state.gyroMode) : undefined,
      title: gyro.name
        ? "Turn the controller to aim: While Drawn, only with the bow drawn (L2 held); Always, all the time"
        : gyro.supported
          ? 'No gyro found yet: turn this on, then Gyro Controller picks the gamepad (a PlayStation, PS4-style or Switch Pro controller; not one in Xbox mode)'
          : "This browser can't read a gamepad's gyro (it needs WebHID: Chrome or Edge on a computer)",
    },
    {
      id: 'findGyro',
      label: gyro.name ? `Gyro Controller: ${gyro.name}` : gyro.status ? `Gyro Controller: ${gyro.status}` : 'Gyro Controller',
      icon: 'gyroOn',
      disabled: !gyro.supported || state.gyroMode === 'off',
      title: state.gyroMode === 'off' && gyro.supported
        ? 'Turn Gyro Turning on first'
        : gyro.supported
          ? "Browsers don't pass a gamepad's gyro on: pick the controller here (PlayStation 4 or 5, Switch Pro) to read it directly"
          : "This browser can't read a gamepad's gyro (it needs WebHID: Chrome or Edge on a computer)",
    },
    {
      id: 'gyroSensitivity',
      label: `Gyro Sensitivity: ${percent(state.gyroSensitivity)}`,
      icon: 'gyroOn',
      slider: { ...GYRO_SENSITIVITY, value: state.gyroSensitivity },
      disabled: !gyro.name || state.gyroMode === 'off',
      title: state.gyroMode === 'off' ? 'Turn Gyro Turning on first' : gyro.name ? 'How far the view turns for a turn of the controller (100%: as far)' : 'No gyro found in a gamepad',
    },
    {
      id: 'camera',
      label: `Camera: ${camera >= 0 ? cameraName(cameras[camera], camera) : 'None'}`,
      icon: 'camera',
      dropdown: dropdown(
        state,
        'camera',
        [
          { value: '', label: 'None', icon: 'camera' },
          ...cameras.map((c, i) => ({ value: c.deviceId, label: cameraName(c, i), icon: 'camera', title: c.label || undefined })),
          ...(hidden || !cameras.length
            ? [{ value: ALLOW_CAMERAS, label: hidden ? 'Allow Cameras…' : 'None Found', icon: 'camera', disabled: !hidden, title: hidden ? 'The browser lists the cameras once the page may use one: it asks' : 'No camera is connected' }]
            : []),
        ],
        camera >= 0 ? state.camera : '',
      ),
      title: env.cameraError ?? 'The webcam facing you, for Head Turning and Head Tracking (choosing one asks to use it; each is turned on below)',
    },
    {
      id: 'calibrate',
      label: 'Camera Tracking Calibration',
      icon: 'calibrate',
      disabled: camera < 0,
      title: camera < 0
        ? 'Choose a Camera first'
        : 'One panel for the camera: your display and the camera on it, then Head Tracking and Head Turning, each with its settings and calibration. Keys: H opens it at Head Tracking, C at Head Turning',
    },
    {
      id: 'eyeMode',
      label: `Head Turning: ${EYE_LABELS[eyeAiming ? state.eyeMode : 'off'] ?? 'Off'}`,
      icon: eyeAiming ? 'eyeOn' : 'eyeOff',
      disabled: camera < 0,
      dropdown: camera >= 0 ? dropdown(state, 'eyeMode', EYE_MODES.map((m) => ({ value: m, label: EYE_LABELS[m], icon: m === 'off' ? 'eyeOff' : 'eyeOn' })), eyeAiming ? state.eyeMode : 'off') : undefined,
      title: camera >= 0
        ? 'Like a gyro: the view turns toward where your face points, bringing it to the middle. While Drawn, only with the bow drawn; Always, all the time. The arrow still flies where the bow points. It works uncalibrated, from your display and camera settings; Calibrate Head Turning makes it more exact'
        : 'Choose a Camera first',
    },
    {
      id: 'eyeSensitivity',
      label: `Turn Multiplier: ${percent(state.eyeSensitivity)}`,
      icon: 'eyeOn',
      slider: { ...EYE_SENSITIVITY, value: state.eyeSensitivity },
      disabled: !eye.calibrated,
      title: eye.calibrated ? 'How fast the view turns toward where your face points (more: quicker). How steadily the blue ring follows your face is Path Smoothing' : 'Calibrate Head Turning first',
    },
    {
      id: 'eyeSmoothing',
      label: `Path Smoothing: ${percent(state.eyeSmoothing)}`,
      icon: 'smoothing',
      slider: { ...EYE_SMOOTHING, value: state.eyeSmoothing },
      disabled: !eye.calibrated,
      title: eye.calibrated ? 'How steadily the blue ring (where your face points) follows it: more, steadier but slower to catch up; less, quicker but jittery. It steers the view, so a steadier ring turns it more smoothly' : 'Calibrate Head Turning first',
    },
    {
      id: 'headMode',
      label: `Head Tracking: ${HEAD_LABELS[headTracking ? state.headMode : 'off']}`,
      icon: headTracking ? 'headOn' : 'headOff',
      disabled: !headCamera,
      dropdown: headCamera ? dropdown(state, 'headMode', HEAD_MODES.map((m) => ({ value: m, label: HEAD_LABELS[m], icon: m === 'off' ? 'headOff' : 'headOn' })), state.headMode) : undefined,
      title: headCamera
        ? 'Experimental. The in-game camera follows your head: lean to look round things. Move: it goes where your head goes. Window: the screen also acts as a real window (lean in to see more of the world through it). R3 or the right button: where your head is now becomes home'
        : 'Choose a Camera first',
    },
    {
      id: 'headParallax',
      label: `Motion Multiplier: ${percent(state.headParallax)}`,
      icon: 'headOn',
      slider: { ...HEAD_PARALLAX, value: state.headParallax },
      disabled: !headTracking,
      title: headTracking ? 'How far the in-game camera moves for a move of your head: 100%, as far; more, further' : 'Turn Head Tracking on first',
    },
    {
      id: 'headWindow',
      label: `Window Depth: ${windowDistanceText(state.headWindow)}`,
      icon: 'headOn',
      slider: { ...HEAD_WINDOW, value: state.headWindow },
      disabled: !(headTracking && state.headMode === 'window'),
      title:
        headTracking && state.headMode === 'window'
          ? "Window: where the screen's window sits in the world. Nearer things move as in Move; farther ones pivot about it, shifting with your head as through a real window. Screen: a real window at the screen itself"
          : 'Set Head Tracking to Window first',
    },
    // --- Display ---
    {
      id: 'theme', // (state.theme: the one shown, the system's light or dark until one's chosen)
      label: `Theme: ${themeLabel(state.theme)}`,
      icon: 'theme',
      title: "The menus' colours (until you choose, your system's light or dark)",
      dropdown: dropdown(state, 'theme', themeOptions(), state.theme),
    },
    {
      id: 'view',
      label: `View Mode: ${VIEW_LABELS[state.view]}`,
      icon: VIEW_ICONS[state.view],
      dropdown: dropdown(
        state,
        'view',
        VIEWS.map((view) => {
          const unavailable = !env.views.includes(view);
          return {
            value: view,
            label: VIEW_LABELS[view],
            icon: VIEW_ICONS[view],
            disabled: unavailable,
            title: unavailable ? (view === 'hmd' ? NO_HEADSET : XR_VIEWS.includes(view) ? NO_PHONE_XR : `A headset's browser can't show ${VIEW_LABELS[view]}`) : undefined,
          };
        }),
        state.view,
      ),
    },
    {
      id: 'stereoDepth',
      label: `3D Depth: ${percent(state.stereoDepth)}`,
      icon: 'stereoDepth',
      slider: { ...STEREO_DEPTH, value: state.stereoDepth },
      disabled: !screenStereo,
      title: screenStereo ? 'How far apart the eyes are: more for stronger 3D, 0% for flat' : 'Needs a 3D View Mode',
    },
    {
      id: 'stereoConvergence',
      label: `3D Convergence: ${metres(state.stereoConvergence)}`,
      icon: 'stereoConvergence',
      slider: { ...STEREO_CONVERGENCE, value: state.stereoConvergence },
      disabled: !screenStereo,
      title: screenStereo ? "The distance that sits at the screen's depth: nearer comes out of the screen, farther goes behind it" : 'Needs a 3D View Mode',
    },
    {
      id: 'background',
      label: `Background: ${BACKGROUND_LABELS[state.background]}`,
      icon: state.background,
      dropdown: dropdown(
        state,
        'background',
        BACKGROUNDS.map((b) => ({ value: b, label: BACKGROUND_LABELS[b], icon: b, disabled: b === 'passthrough', title: b === 'passthrough' ? 'Not in this game: archery needs its range round you' : undefined })),
        state.background,
      ),
    },
    {
      id: 'skybox',
      label: `Skybox: ${skyById(state.skybox).label}`,
      icon: 'skybox',
      disabled: state.background !== 'skybox',
      title: state.background === 'skybox' ? 'The sky, and the light that goes with it' : 'Needs Background: Skybox',
      dropdown: dropdown(state, 'skybox', SKIES.map((s) => ({ value: s.id, label: s.label, icon: 'skybox' })), skyById(state.skybox).id),
    },
    {
      id: 'solidColor',
      label: `Solid Color: ${(state.solidColor ?? SOLID_BACKGROUND).toUpperCase()}`,
      icon: 'solid',
      color: { value: state.solidColor ?? SOLID_BACKGROUND },
      disabled: state.background !== 'solid',
      title: state.background === 'solid' ? 'The colour behind everything (and the haze in the distance)' : 'Needs Background: Solid',
    },
    {
      id: 'gameFov',
      label: `Field of View: ${state.gameFov}°`,
      icon: 'display',
      slider: { ...GAME_FOV, value: state.gameFov },
      disabled: headTracking && state.headMode === 'window',
      title:
        headTracking && state.headMode === 'window'
          ? "Head Tracking's Window takes the view from your display (its size and your distance from it)"
          : "The game camera's view, top to bottom (wider sees more, smaller). Drawing the bow narrows it",
    },
    {
      id: 'vsync',
      label: `VSync: ${onOff(state.vsync)}`,
      icon: state.vsync ? 'vsyncOn' : 'vsyncOff',
      title: 'On: a frame per display refresh. Off: frames as fast as they can be drawn',
    },
    {
      id: 'xrResolution',
      label: `XR Resolution: ${percent(state.xrResolution)}`,
      icon: 'xrResolution',
      slider: { ...XR_RESOLUTION, value: state.xrResolution },
      disabled: state.view !== 'hmd' && !env.inXR,
      title:
        state.view !== 'hmd' && !env.inXR
          ? 'Needs an XR View Mode'
          : env.inXR
            ? "The headset's picture, sharper or lighter on the GPU: takes effect the next time you enter XR"
            : "The headset's picture, sharper or lighter on the GPU",
    },
    // --- Accessibility ---
    {
      id: 'handedness',
      label: `Handedness: ${HANDEDNESS_LABELS[state.handedness] ?? HANDEDNESS_LABELS.right}`,
      icon: state.handedness === 'left' ? 'handLeft' : 'handRight',
      title: 'Which hand draws the string: the bow is in the other (in XR, and on the screen)',
    },
    {
      id: 'turning',
      label: `XR Turning: ${TURNING_LABELS[state.turning] ?? TURNING_LABELS.smooth}`,
      icon: state.turning === 'snap' ? 'turnSnap' : 'turnSmooth',
      disabled: !env.inXR,
      title: !env.inXR ? 'Only in XR' : "The right stick's turn: Smooth (steadily, faster the farther it's pushed) or Snap (30° a push, easier on the stomach)",
    },
    {
      id: 'movement',
      label: `XR Movement: ${MOVEMENT_LABELS[state.movement] ?? MOVEMENT_LABELS.smooth}`,
      icon: state.movement === 'teleport' ? 'moveTeleport' : 'moveSmooth',
      disabled: !env.inXR,
      title: !env.inXR ? 'Only in XR' : "The left stick: Smooth (walk where you face; L3: run) or Teleport (push it forward, aim the arc with that hand, let go to jump there)",
    },
    {
      id: 'arrowPath',
      label: `Show Arrow Path: ${onOff(state.arrowPath)}`,
      icon: state.arrowPath ? 'arrowPathOn' : 'arrowPathOff',
      title: 'While the bow is drawn, a dashed curve where the arrow would fly if loosed now (to what it would hit)',
    },
    {
      id: 'bowSway',
      label: `Bow Sway: ${state.bowSway > 0 ? percent(state.bowSway) : 'Off'}`,
      icon: 'bowSway',
      slider: { ...BOW_SWAY, value: state.bowSway },
      title: "How much the aim wanders while the bow's raised: a little always, more mid-draw, and growing as your arms tire at full draw (Off: perfectly steady; the shot's spread stays)",
    },
    {
      id: 'volume',
      label: `Volume: ${state.volume > 0 ? percent(state.volume) : 'Off'}`,
      icon: state.volume > 0 ? 'soundOn' : 'soundOff',
      slider: { ...VOLUME, value: state.volume },
      title: 'Every sound: the bow, the arrows, the round and the menu tick',
    },
    {
      id: 'vibration',
      label: `Vibration: ${state.vibration > 0 ? percent(state.vibration) : 'Off'}`,
      icon: state.vibration > 0 ? 'vibrationOn' : 'vibrationOff',
      slider: { ...VIBRATION, value: state.vibration },
      title: "The gamepad's rumble and the XR controllers' buzz: drawing (growing with the string's tension), loosing an arrow, and a hit (above 100%: stronger)",
    },
    { id: 'textSize', label: `Text Size: ${percent(state.textSize)}`, icon: 'textSize', slider: { ...TEXT_SIZE, value: state.textSize } },
    {
      id: 'controllerGuide',
      label: `XR Control Guides: ${onOff(state.controllerGuide)}`,
      icon: state.controllerGuide ? 'controllerGuideOn' : 'controllerGuideOff',
      disabled: true,
      title: "Not in this game's XR yet: Options → Controls shows what each button does",
    },
  ];
  // (in XR, the aiming settings don't apply)
  const shown = env.inXR ? items.map((item) => (XR_UNUSED.includes(item.id) ? { ...item, disabled: true, dropdown: undefined, slider: item.slider, title: NOT_IN_XR } : item)) : items;
  return Object.fromEntries(shown.map((item) => [item.id, item]));
}

/**
 * Every label the settings can show (with names as long as a gamepad's or camera's are likely
 * to be), so the panel sizes itself to the widest and doesn't change width as values change.
 */
function labelSets(env) {
  const labels = new Set();
  const sliderNames = new Set();
  const longEnv = {
    ...env,
    gamepads: [{ id: 'Wireless Controller Pro' }],
    gyro: { supported: true, name: 'DualSense (USB)' },
    cameras: [{ deviceId: 'x', label: 'Logi C270 HD WebCam' }],
    eye: { calibrated: true, error: 188 },
    head: { calibrated: true },
  };
  for (const flag of [false, true])
    for (const background of BACKGROUNDS)
      for (const view of VIEWS)
        for (const gyroMode of GYRO_MODES)
          for (const eyeMode of EYE_MODES) {
            const state = {
              groups: [], dropdowns: [], theme: 'light', sightPins: flag, clearArmed: flag, gamepad: flag ? 'Wireless Controller Pro' : 'auto', aimSensitivity: AIM_SENSITIVITY.max,
              invertY: flag, gyroMode, gyroSensitivity: GYRO_SENSITIVITY.max, camera: flag ? 'x' : '', eyeMode, eyeSensitivity: EYE_SENSITIVITY.max, eyeSmoothing: EYE_SMOOTHING.max, headMode: flag ? 'window' : 'move', headParallax: HEAD_PARALLAX.max, headWindow: HEAD_WINDOW.max, gameFov: GAME_FOV.max, view,
              stereoDepth: STEREO_DEPTH.max, stereoConvergence: STEREO_CONVERGENCE.max, background, skybox: 'space', solidColor: '#ffffff', vsync: flag, xrResolution: 1, volume: 1, vibration: VIBRATION.max,
              textSize: TEXT_SIZE.max, controllerGuide: flag, handedness: flag ? 'left' : 'right', turning: flag ? 'snap' : 'smooth', arrowPath: flag, bowSway: BOW_SWAY.max, movement: flag ? 'teleport' : 'smooth',
            };
            for (const e of [env, { ...longEnv, inRound: flag }])
              for (const item of Object.values(settingsById(state, e))) {
                labels.add(item.label);
                if (item.slider) sliderNames.add(splitLabel(item.label).name);
              }
          }
  labels.add('Gyro Controller: Not Found');
  labels.add('Gyro Controller: No Gyro in It');
  labels.add('Gyro Controller: PS4-Style Controller');
  for (const name of ['Gyro Turning', 'Head Turning', 'Head Tracking']) labels.add(name);
  for (const theme of THEMES) labels.add(`Theme: ${themeLabel(theme)}`);
  for (const c of COURSES) labels.add(`Course: ${c.name}`);
  for (const s of SKIES) labels.add(`Skybox: ${s.label}`);
  return { labels: [...labels], sliderNames: [...sliderNames] };
}

export const possibleLabels = (env) => labelSets(env).labels;
export const possibleSliderNames = (env) => labelSets(env).sliderNames;
