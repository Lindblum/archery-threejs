import globe from 'lineicons/assets/svgs/regular/globe-1.svg?raw';
import picture from 'lineicons/assets/svgs/regular/gallery.svg?raw';
import gear from 'lineicons/assets/svgs/regular/gear-1.svg?raw';
import chevronDown from 'lineicons/assets/svgs/regular/chevron-down.svg?raw';
import chevronUp from 'lineicons/assets/svgs/regular/chevron-up.svg?raw';
import check from 'lineicons/assets/svgs/regular/check.svg?raw';
import gamepad from 'lineicons/assets/svgs/regular/game-pad-modern-1.svg?raw';
import volume from 'lineicons/assets/svgs/regular/volume-high.svg?raw';
import volumeMute from 'lineicons/assets/svgs/regular/volume-mute.svg?raw';
import trash from 'lineicons/assets/svgs/regular/trash-3.svg?raw';
import layers from 'lineicons/assets/svgs/regular/layers-1.svg?raw';
import eye from 'lineicons/assets/svgs/regular/eye.svg?raw';
import face from 'lineicons/assets/svgs/regular/user-4.svg?raw';
import camera from 'lineicons/assets/svgs/regular/camera-1.svg?raw';
import trophy from 'lineicons/assets/svgs/regular/trophy-1.svg?raw';
import play from 'lineicons/assets/svgs/regular/play.svg?raw';
// (the calibration screens' controls)
import calWidthSvg from 'lineicons/assets/svgs/regular/arrow-both-direction-horizontal-1.svg?raw';
import calHeightSvg from 'lineicons/assets/svgs/regular/arrow-both-direction-vertical-1.svg?raw';
import calSeatSvg from 'lineicons/assets/svgs/regular/target-user.svg?raw';
import calDepthSvg from 'lineicons/assets/svgs/regular/arrow-angular-top-right.svg?raw';
import calTiltSvg from 'lineicons/assets/svgs/regular/angle-double-up.svg?raw';
import calPanSvg from 'lineicons/assets/svgs/regular/angle-double-right.svg?raw';
import calCameraSvg from 'lineicons/assets/svgs/regular/camera-1.svg?raw';
import calEyeSvg from 'lineicons/assets/svgs/regular/eye.svg?raw';
import calSpeedSvg from 'lineicons/assets/svgs/regular/gauge-1.svg?raw';
import calSmoothSvg from 'lineicons/assets/svgs/regular/water-drop-1.svg?raw';
import calMoveSvg from 'lineicons/assets/svgs/regular/arrow-all-direction.svg?raw';
import calWindowSvg from 'lineicons/assets/svgs/regular/monitor.svg?raw';
import calLayersSvg from 'lineicons/assets/svgs/regular/layers-1.svg?raw';
import calParallaxSvg from 'lineicons/assets/svgs/regular/expand-arrow-1.svg?raw';
import calStartSvg from 'lineicons/assets/svgs/regular/play.svg?raw';
import calApplySvg from 'lineicons/assets/svgs/regular/check.svg?raw';
import calRedoSvg from 'lineicons/assets/svgs/regular/refresh-circle-1-clockwise.svg?raw';
import calCancelSvg from 'lineicons/assets/svgs/regular/arrow-left.svg?raw';
import mouse from 'lineicons/assets/svgs/regular/mouse-2.svg?raw';
import themeSvg from 'lineicons/assets/svgs/regular/colour-palette-3.svg?raw';
import themeLightSvg from 'lineicons/assets/svgs/regular/sun-1.svg?raw';
import themeDarkSvg from 'lineicons/assets/svgs/regular/moon-half-right-5.svg?raw';
import themeGreenSvg from 'lineicons/assets/svgs/regular/leaf-1.svg?raw';
import themePinkSvg from 'lineicons/assets/svgs/regular/heart.svg?raw';
import bowSwaySvg from 'lineicons/assets/svgs/regular/hand-stop.svg?raw';

// Lineicons ship with a fixed fill; recolour to follow the surrounding text.
// (Sized by the CSS: --ui-icon, threejs-ui.)
const recolour = (svg) =>
  svg
    .replace(/fill="#323544"/g, 'fill="currentColor"')
    .replace(/\swidth="\d+"\sheight="\d+"/, ' width="1.25em" height="1.25em" aria-hidden="true"');

// The free Lineicons set has no VR headset (its "oculus" icon is the brand
// wordmark), so it's drawn to match: 24px grid, 1.5px
// rounded strokes.
const headset = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<path d="M5.5 7h13A2.5 2.5 0 0 1 21 9.5v5a2.5 2.5 0 0 1-2.5 2.5h-3.13a1.5 1.5 0 0 1-1.3-.76l-.77-1.35a1.5 1.5 0 0 0-2.6 0l-.77 1.35a1.5 1.5 0 0 1-1.3.76H5.5A2.5 2.5 0 0 1 3 14.5v-5A2.5 2.5 0 0 1 5.5 7Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M3 11.5H1.75M21 11.5h1.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;

// Solid background: a filled rectangle, as in grid-game-threejs
const solid = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<rect x="2.75" y="5" width="18.5" height="14" rx="1.5" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.5"/>
</svg>`;

// View Mode icons, drawn to match: a screen, the screen split in two,
// the screen in rows, a phone, and a phone turned sideways in a viewer (two lenses)
const monitor = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<rect x="2.75" y="4.25" width="18.5" height="12" rx="1.75" stroke="currentColor" stroke-width="1.5"/>
<path d="M12 16.25v3.5M8.5 19.75h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;

// Display: the screen, as Normal view's
const display = monitor;

const monitorSbs = monitor.replace(
  '</svg>',
  `<path d="M12 6v8.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
<circle cx="7.4" cy="10.25" r="1.4" fill="currentColor"/>
<circle cx="16.6" cy="10.25" r="1.4" fill="currentColor"/>
</svg>`,
);

// 3D: SBS (Full): the split screen with a whole, unsqueezed eye in each half
const monitorSbsFull = monitor.replace(
  '</svg>',
  `<path d="M12 6v8.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
<circle cx="7.4" cy="10.25" r="2.4" stroke="currentColor" stroke-width="1.5"/>
<circle cx="16.6" cy="10.25" r="2.4" stroke="currentColor" stroke-width="1.5"/>
</svg>`,
);

// 3D Depth: two frames offset, one before the other (the two eyes' views), as grid-game-threejs draws it
const stereoDepth = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<path d="M4.57 7.87H14.48V17.78H4.57Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M9.52 7.87V5.4H19.43V15.3H14.48" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.55"/>
</svg>`;

// 3D Convergence: two eyes' lines of sight meeting at a point, as grid-game-threejs draws it
const stereoConvergence = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<circle cx="6.63" cy="18.19" r="1.44" stroke="currentColor" stroke-width="1.5"/>
<circle cx="17.37" cy="18.19" r="1.44" stroke="currentColor" stroke-width="1.5"/>
<path d="M7.25 16.54 12 5.81l4.75 10.73" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="12" cy="5.81" r="1.03" fill="currentColor"/>
</svg>`;

const phone = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<rect x="6.75" y="2.75" width="10.5" height="18.5" rx="2" stroke="currentColor" stroke-width="1.5"/>
<path d="M10.75 18.25h2.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;

const phoneViewer = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<rect x="2.75" y="6.75" width="18.5" height="10.5" rx="2" stroke="currentColor" stroke-width="1.5"/>
<path d="M12 6.75v10.5" stroke="currentColor" stroke-width="1.5"/>
<circle cx="7.4" cy="12" r="2.1" stroke="currentColor" stroke-width="1.5"/>
<circle cx="16.6" cy="12" r="2.1" stroke="currentColor" stroke-width="1.5"/>
</svg>`;

// Controls: a gamepad, as grid-game-threejs's (its outline, D-pad and two buttons)
const controls = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<path d="M7.2 7.2h9.6l3.84 1.44 1.92 7.2-2.4 2.88-4.32-3.36H8.16l-4.32 3.36-2.4-2.88 1.92-7.2Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M7.2 9.6v3.36M5.52 11.28h3.36" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
<circle cx="15.84" cy="10.32" r="1" fill="currentColor"/>
<circle cx="17.76" cy="12.48" r="1" fill="currentColor"/>
</svg>`;

// Accessibility: a figure with open arms, in a circle (grid-game-threejs's, drawn on this grid; the same in every project)
const accessibility = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<circle cx="12" cy="12" r="9.6" stroke="currentColor" stroke-width="1.5"/>
<circle cx="12" cy="6.5" r="1.5" fill="currentColor"/>
<path d="M6.25 9.6h11.5M12 9.6v4.3M9.1 18.7l2.9-4.8 2.9 4.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

// About: an i in a circle (the circle as Accessibility's)
const about = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<circle cx="12" cy="12" r="9.6" stroke="currentColor" stroke-width="1.5"/>
<circle cx="12" cy="7.5" r="1" fill="currentColor"/>
<path d="M12 11.1v5.9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;

// Text Size: a big A beside a small one (the same in every project)
const textSize = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<path d="M2.75 19.25 8 4.75l5.25 14.5M4.6 14.25h6.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M14.25 19.25 17.75 10l3.5 9.25M15.5 16.25h4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

// VSync, as in grid-game-threejs: a display with a frame edge running
// straight down it, or, off, torn: the edge jumping sideways halfway down
const vsyncOn = monitor.replace(
  '</svg>',
  `<path d="M10.5 6.75v7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`,
);
const vsyncOff = monitor.replace(
  '</svg>',
  `<path d="M9.5 6.75v3.5M13.5 10.25v3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
<path d="M6 10.25h12" stroke="currentColor" stroke-width="1" stroke-opacity="0.45" stroke-linecap="round"/>
</svg>`,
);

// XR Resolution: a pixel grid, its cells finer toward one corner (as in grid-game-threejs)
const xrResolution = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<rect x="3.75" y="3.75" width="16.5" height="16.5" rx="1.5" stroke="currentColor" stroke-width="1.5"/>
<path d="M12 3.75v16.5M3.75 12h16.5" stroke="currentColor" stroke-width="1.5"/>
<path d="M7.9 3.75V12M3.75 7.9H12" stroke="currentColor" stroke-width="1" stroke-opacity="0.6"/>
</svg>`;

// XR Control Guides: a gamepad, struck through when off
const controllerGuideOn = recolour(gamepad);
const controllerGuideOff = recolour(gamepad).replace(
  '</svg>',
  `<path d="M3.5 3.5 20.5 20.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`,
);

/** `svg` struck through, for an effect turned off. */
const struck = (svg) => svg.replace('</svg>', '<path d="M3.5 3.5 20.5 20.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>');
const drawn = (d) =>
  `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="${d}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// Vibration (xr-music-threejs's; the same in every project): a controller between buzz marks; off, the marks gone and a slash through it
const vibrationBody = `<rect x="8" y="4" width="8" height="16" rx="2.5" stroke="currentColor" stroke-width="1.5"/>`;
const vibrationOn = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
${vibrationBody}
<path d="M4.75 8.5 3 10.25l1.75 1.75L3 13.75l1.75 1.75M19.25 8.5 21 10.25l-1.75 1.75L21 13.75l-1.75 1.75" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
const vibrationOff = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
${vibrationBody}
<path d="M3.5 3.5l17 17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;


// --- archery-threejs's own, drawn to match (24 grid, 1.5 strokes) ---
// Game: a target, three rings
const target = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<circle cx="12" cy="12" r="9.25" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="5.5" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="1.75" fill="currentColor"/>
</svg>`;
// Aim sensitivity: a crosshair
const crosshair = drawn('M12 2.75v5M12 16.25v5M2.75 12h5M16.25 12h5M12 12h.01M17.5 12a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0Z');
// Gyro: a gamepad's outline with a turning arrow over it
const gyro = drawn('M7.2 11.2h9.6l3.84 1.44 1.92 5.2-2.4 2.4-4.32-2.6H8.16l-4.32 2.6-2.4-2.4 1.92-5.2ZM6 6.5a8.5 5 0 0 1 12 0M18 6.5l.4-2.6M18 6.5l-2.6-.2');
// Calibrate: an eye in a frame's four corners
const calibrate = drawn('M3 7.5V4.5a1.5 1.5 0 0 1 1.5-1.5h3M16.5 3h3A1.5 1.5 0 0 1 21 4.5v3M21 16.5v3a1.5 1.5 0 0 1-1.5 1.5h-3M7.5 21h-3A1.5 1.5 0 0 1 3 19.5v-3M6.5 12s2-3.5 5.5-3.5 5.5 3.5 5.5 3.5-2 3.5-5.5 3.5S6.5 12 6.5 12ZM12 12h.01');
// Smoothing: a jagged line made smooth
const smoothing = drawn('M2.75 15.5l2.5-4 2 3 2-5M10.5 12c2.5 0 3-4 5.25-4s2.5 4 5.5 4');

// Head Tracking: a head and shoulders seen through a window's frame
const head = drawn('M3.5 4.5h17v15h-17ZM12 12a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5ZM6.75 19.5c0-2.9 2.35-5 5.25-5s5.25 2.1 5.25 5');

// Gather Arrows: an arrow, its head up and right, its fletching below
const arrow = drawn('M5 19 18.5 5.5M13.5 5h5.5v5.5M5 19l-.5-3.5M5 19l3.5.5M7.5 16.5 7 13.5M7.5 16.5l3 .5');

// Turning, Smooth: a circling arrow; Snap: the circle in steps
const turnSmooth = drawn('M19.5 12a7.5 7.5 0 1 1-2.2-5.3M17.3 6.7V3M17.3 6.7H13.6');
const turnSnap = drawn('M19.5 12h-3M12 19.5v-3M4.5 12h3M12 4.5v3M17.3 6.7V3M17.3 6.7H13.6M12 4.5a7.5 7.5 0 0 1 5.3 2.2');
// Movement, Smooth: footsteps; Teleport: an arc landing on a ring
const moveSmooth = drawn('M7 14.5c-1.4 0-2.25-1.5-2.25-4S5.6 5 7 5s2.25 2.5 2.25 5.5-.85 4-2.25 4ZM5.5 17.5a1.5 1.5 0 0 0 3 0M17 11.5c-1.4 0-2.25-1.5-2.25-4S15.6 2 17 2s2.25 2.5 2.25 5.5-.85 4-2.25 4ZM15.5 14.5a1.5 1.5 0 0 0 3 0');
const moveTeleport = drawn('M3.5 20c1-9 9-14 15-9M18.5 11l-.2-3M18.5 11l-2.9.6M13 19.5a4.5 1.5 0 1 0 9 0 4.5 1.5 0 1 0-9 0Z');

// Show Arrow Path: a dashed arc falling to a target's rings; off, struck through
const arrowPathOn = drawn('M2.75 17c1.5-6 4.5-10 8-10M14 8c1.6.9 2.8 2.5 3.6 4.5M18.75 15.5v.01M21 15.5a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z');

// Handedness: a raised hand, its thumb to the left (the right hand, palm out); the left hand mirrored
const HAND = 'M8 13V6a1.5 1.5 0 0 1 3 0v5M11 10.5V4.5a1.5 1.5 0 0 1 3 0v6M14 10.5V6a1.5 1.5 0 0 1 3 0v5.5M17 10a1.5 1.5 0 0 1 3 0v4a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.9-2.5L4.4 15.3a1.5 1.5 0 0 1 2.4-1.8L8 15';
const handRight = drawn(HAND);
const handLeft = `<svg width="1.25em" height="1.25em" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path transform="translate(24 0) scale(-1 1)" d="${HAND}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// The Header Label's input icons (threejs-ui ICONS.md): the mouse (Lineicons), a finger tapping, the Controls group's
// gamepad, and the two XR controllers, each a ring with its stick over a handle
const inputTouch = drawn('M9.5 14.75V8.5a1.5 1.5 0 0 1 3 0v4.75l4.4.9a2 2 0 0 1 1.6 2.3l-.5 2.9a3 3 0 0 1-3 2.4h-2.6a3 3 0 0 1-2.4-1.2l-3.3-4.3a1.4 1.4 0 0 1 2.1-1.85ZM6.75 9.9a4.5 4.5 0 1 1 8.5 0');
const inputXR = drawn(
  'M10 7.25a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM6.25 7.25h.01M4.5 10.6l1.15 8.2a1.8 1.8 0 0 0 3.55-.5l-1-7.85M21.5 7.25a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM17.75 7.25h.01M19.5 10.6l-1.15 8.2a1.8 1.8 0 0 1-3.55-.5l1-7.85',
);

const ICONS = {
  inputMouse: recolour(mouse),
  inputTouch,
  inputPad: controls,
  inputXR,
  handRight,
  handLeft,
  arrowPathOn,
  arrowPathOff: struck(arrowPathOn),
  turnSmooth,
  turnSnap,
  moveSmooth,
  moveTeleport,
  arrow,
  target,
  crosshair,
  gyroOn: gyro,
  gyroOff: struck(gyro),
  calibrate,
  smoothing,
  trophy: recolour(trophy),
  play: recolour(play),
  headOn: head,
  headOff: struck(head),
  eyeOn: recolour(face), // (Head Turning)
  eyeOff: struck(recolour(face)),
  camera: recolour(camera),
  gamepad: controls,
  delete: recolour(trash),
  layers: recolour(layers),
  vr: headset,
  solid,
  // (smaller, as grid-game-threejs's: about 65% of its box, not the 81% Lineicons' fills; threejs-ui)
  gear: recolour(gear),
  skybox: recolour(globe),
  passthrough: recolour(picture),
  soundOn: recolour(volume),
  soundOff: recolour(volumeMute),
  vibrationOn,
  vibrationOff,
  monitor,
  display,
  monitorSbs,
  monitorSbsFull,
  stereoDepth,
  stereoConvergence,
  phone,
  phoneViewer,
  // a dropdown, closed and open, and the chosen option in its list
  dropdown: recolour(chevronDown),
  dropdownOpen: recolour(chevronUp),
  check: recolour(check),
  accessibility,
  about,
  controls,
  textSize,
  xrResolution,
  vsyncOn,
  vsyncOff,
  controllerGuideOn,
  controllerGuideOff,
  // the calibration screens' controls (Lineicons)
  calWidth: recolour(calWidthSvg),
  calHeight: recolour(calHeightSvg),
  calSeat: recolour(calSeatSvg),
  calDepth: recolour(calDepthSvg),
  calTilt: recolour(calTiltSvg),
  calPan: recolour(calPanSvg),
  calCamera: recolour(calCameraSvg),
  calEye: recolour(calEyeSvg),
  calSpeed: recolour(calSpeedSvg),
  load: recolour(calSpeedSvg), // (the Performance panel: LI gauge-1)
  calSmooth: recolour(calSmoothSvg),
  calMove: recolour(calMoveSvg),
  calWindow: recolour(calWindowSvg),
  calLayers: recolour(calLayersSvg),
  calParallax: recolour(calParallaxSvg),
  calStart: recolour(calStartSvg),
  calApply: recolour(calApplySvg),
  calRedo: recolour(calRedoSvg),
  calCancel: recolour(calCancelSvg),
  bowSway: recolour(bowSwaySvg),
  theme: recolour(themeSvg),
  themeLight: recolour(themeLightSvg),
  themeDark: recolour(themeDarkSvg),
  themeGreen: recolour(themeGreenSvg),
  themePink: recolour(themePinkSvg),
};

/** An icon as a standalone SVG in a fixed colour, for drawing onto a canvas. */
export function iconSvg(name, color = '#ffffff') {
  return (ICONS[name] ?? '')
    .replace(/currentColor/g, color)
    .replace(/width="1\.25em" height="1\.25em"/, 'width="96" height="96"');
}

export default function Icon({ name }) {
  return <span className="icon" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />;
}
