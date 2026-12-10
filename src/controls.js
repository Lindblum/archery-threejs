// What each input does here, for Options → Controls (controlsGuide.js draws it). No XR yet.

export const CONTROLS = {
  mk: {
    mouse: {
      left: 'Hold: draw and pull back\n(longer: faster, straighter)\nLet go: loose',
      right: 'Drawn: let the bow down',
      move: 'Turn and aim\n(click the view first)',
    },
    keys: [
      { keys: ['W', 'A', 'S', 'D'], action: 'Walk / strafe' },
      { keys: ['Shift'], action: 'Held: run (not while drawn)' },
      { keys: ['Space'], action: 'Start a round / save a score' },
      { keys: ['Enter', '/', 'Esc'], action: 'Options (Esc frees the mouse first)' },
      { keys: ['W', 'S', '/', '↑', '↓'], action: 'Mouse over a menu: step through it' },
      { keys: ['A', 'D', '/', '←', '→'], action: 'Mouse over a menu: set a slider' },
      { keys: ['Enter', '/', 'Space'], action: 'Mouse over a menu: press' },
      { keys: ['Backspace'], action: 'Mouse over a menu: back a level' },
    ],
  },
  pad: {
    L: 'Walk / strafe',
    L3: 'Held in: run',
    R: 'Turn and aim',
    LT: 'Hold: draw the bow\nLet go: let it down',
    RT: 'Drawn, hold: pull back\nLet go: loose',
    A: 'Start a round / save a score\nIn Options: press',
    B: 'In Options: back a level',
    start: 'Options',
    dpad: 'In Options: step;\n← / →: set a slider',
  },
  xr: { left: {}, right: {} },
};
