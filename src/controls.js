// What each input does here, for Options → Controls (controlsGuide.js draws it). XR's by
// Accessibility → Handedness: the bow hand and the drawing hand (the sticks stay put: the left
// walks, the right turns).

export const CONTROLS = {
  mk: {
    mouse: {
      left: 'Hold: draw and pull back\n(longer: faster, straighter)\nLet go: loose',
      right: 'Drawn: let the bow down\nElse: recentre Gyro / Head Turning / Head',
      move: 'Turn and aim\n(click the view first)',
    },
    keys: [
      { keys: ['W', 'A', 'S', 'D'], action: 'Walk / strafe' },
      { keys: ['Shift'], action: 'Held: run (not while drawn)' },
      { keys: ['Space'], action: 'Start a round / save a score' },
      { keys: ['Alt', 'C'], action: 'Camera Tracking' },
      { keys: ['Enter', '/', 'Esc'], action: 'Options (Esc frees the mouse first)' },
      { keys: ['Alt', '2'], action: 'View Mode: Normal (2D)' },
      { keys: ['Alt', '3'], action: 'View Mode: 3D: SBS (Half)' },
      { keys: ['Alt', 'P'], action: 'Performance on / off' },
      { keys: ['W', 'S', '/', '↑', '↓'], action: 'Mouse over a menu: step through it' },
      { keys: ['A', 'D', '/', '←', '→'], action: 'Mouse over a menu: set a slider' },
      { keys: ['Enter', '/', 'Space'], action: 'Mouse over a menu: press' },
      { keys: ['Backspace'], action: 'Mouse over a menu: back a level' },
    ],
  },
  touch: {
    tap: 'Tap the ground: walk there',
    hold: 'Hold: draw and pull back\n(longer: faster, straighter)\nLift: loose',
    drag: 'Drag: turn and aim',
    twoDrag: 'Two-finger drag: turn without drawing\n(a second finger lets the bow down)',
  },
  pad: {
    L: 'Walk / strafe',
    L3: 'Press in: run (till the stick lets go)',
    R3: 'Recentre Gyro / Head Turning / Head',
    R: 'Turn and aim',
    LT: 'Hold: draw the bow\nLet go: let it down',
    RT: 'Drawn, hold: pull back\nLet go: loose',
    A: 'In Options, on a result: press',
    B: 'In Options: back a level;\nat the top: close it',
    start: 'Options',
    dpad: 'In Options, on a result: step;\n← / →: set a slider',
  },
  xr: xrControls('right'),
};

/** The XR controllers' labels, the drawing hand's being `handedness`'s. */
function xrControls(handedness) {
  const bowHand = {
    'xr-standard-trigger': 'Pointing at a menu: press',
    'xr-standard-squeeze': 'Pointing at a menu, hold: move it',
  };
  const drawHand = {
    'xr-standard-trigger': 'At the string, hold: nock and draw\n(farther: faster, straighter)\nLet go: loose\nPointing at a menu: press',
    'xr-standard-squeeze': 'At the string, hold: nock and draw\nLet go: loose\nPointing at a menu, hold: move it',
  };
  const held = 'Holding a menu: push / pull (up / down),\nrotate (left / right)';
  const sticks = {
    left: { 'xr-standard-thumbstick': `Walk, where you face (XR Movement: Teleport:\nforward, aim the arc, let go to jump)\nPress in: run\nPointing at a menu: scroll\n${held}`, 'y-button': 'Options' },
    right: { 'xr-standard-thumbstick': `Left / right: turn (XR Turning: Smooth or Snap)\nPointing at a menu: scroll\n${held}`, 'b-button': 'Options' },
  };
  const drawSide = handedness === 'left' ? 'left' : 'right';
  const side = (s) => ({ ...sticks[s], ...(s === drawSide ? drawHand : bowHand) });
  return { left: side('left'), right: side('right') };
}

/** The controls, with XR's for `handedness` ('right' or 'left'). */
export const controlsFor = (handedness = 'right') => ({ ...CONTROLS, xr: xrControls(handedness) });
