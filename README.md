# Archery

Archery in the browser ([three.js](https://threejs.org), React, Vite). Practise on the open range, or pick
one of four timed courses (Options → Game → Course); each keeps its top scores on this device, the best shown in Options → Top Scores. Also a
test bed for gyro aim, webcam face aiming and head tracking (MediaPipe's
[face landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker)). The menu is shared
with the other three.js projects (`../threejs-ui/README.md`).

## Run

```sh
npm install
npm run dev        # http://localhost:5178
npm run build      # static site in dist/ (relative paths, any host)
npm run preview    # http://localhost:5278
```

## Controls

| | Mouse / Keyboard | Touch | Gamepad |
|---|---|---|---|
| Walk (run) | W A S D (Shift) | Tap the ground | Left stick (L3) |
| Aim | Mouse (click the view first) | Drag; two fingers to turn without drawing | Right stick |
| Draw, pull, loose | Hold left button, let go | Hold, lift | Hold L2, hold R2, let go of R2 |
| Let the bow down | Right button | Add a second finger | Let go of L2 |
| Recentre gyro / face / head | Right button (bow down) | — | R3 |
| Options | Enter / Esc | The gear | Start (B: back a level, then out) |

Full draw takes about a second (arrows leave at 82 m/s); held past 3.5 s the aim wanders. Accessibility has
**Sight Pins** (10–50 m) and **Show Arrow Path**.

## XR

Options → Display → View Mode → **XR: HMD Stereo** (or the headset button). The bow is in your left hand
(**Handedness** swaps them); hold the right trigger or grip at the string to nock and draw (about 55 cm is
full draw), let go to loose. The left stick walks (**XR Movement: Teleport** throws an arc instead), the right
turns (**XR Turning**: Smooth or Snap). B / Y opens Options; a grip carries a panel. The gauge beside Options opens Performance (`Alt+P`, windowed). Gyro, face and head
settings are disabled in XR.

## Courses and scoring

| Course | Time | Targets | |
|---|---|---|---|
| Practice | — | 10 | The open range, 10–90 m; nothing tallied. |
| Meadow Range | 2:00 | 12 | 12–92 m, two raised, two moving. |
| Woodland Trail | 3:00 | 12 | A 160 m trail; trees stop arrows. |
| Hedge Garden | 2:30 | 11 | Hedged rooms, each seen through its gap. |
| Watchtower | 2:00 | 12 | A deck 7 m up, targets all round. |

A target scores once: ring (1–10) × (1 + distance ÷ 25 m), plus 5 a second left for clearing them all.
Results and top scores record the aim assists used.

## Aim assists (Options → Controls)

- **Gyro Turning** (Off / While Drawn / Always): read over WebHID (Chrome-based browsers): DualShock 4,
  DualSense, Switch Pro, Joy-Cons. Rest bias is removed automatically.
- **Camera**: the webcam for the features below. **Camera Tracking** (Alt+C) is their panel: the camera's picture,
  **Set Home Position** (R3; pressed looking at the screen, it keeps where you are and the way you face, so the
  camera can sit anywhere), Camera FoV, and both features' finer settings. Nothing to calibrate.
- **Head Tracking** (On / Off): the game camera follows your head from home, × Motion Multiplier, steadied by
  Tracking Smoothing.
- **Head Turning** (On / Off): the view turns with your face from home, × Turn Multiplier, on top of where the controls
  point it: hold your face still and it stays, face home and it's back. The arrow still flies where the bow points.
- **Only Track While Aiming** (On / Off): both of these only with the bow drawn. It's the game's own (`Game.js`),
  not part of `src/eye/`.
- Within 10% of the edge of the camera's picture, a dashed orange outline shows where your head is, clearer the
  nearer the edge; out of the picture, it stays where it was, red.

## Files

- `src/game/`: `Game.js` (loop, player, bow, round, overlay), `world.js`, `skies.js`, `course.js`, `bow.js`, `arrows.js`,
  `input.js`, `gyro.js`, `leaderboard.js`, `xr.js`, `xrPanel.js`.
- `src/eye/`: camera tracking, threejs-ui's `eye/` copied unchanged (its `CAMERA.md` says what each file is).
- `src/perf.js`: the Performance panel's figures (threejs-ui's, copied unchanged); the gauge button opens it, without pausing.
- `src/Hud.jsx`, `menu.js`, `Icon.jsx`, `styles.css`, `sound.js`: the shared menu shell; `controlsGuide.js`
  (threejs-ui's), `controls.js` (this game's bindings).
- `public/models/face_landmarker.task`: MediaPipe's model (its WebAssembly served as `mediapipe/`).
- `public/img/`: the skyboxes, listed with their light in `src/game/skies.js`. All but `space.jpg` are
  free-licensed from [freestylized.com](https://freestylized.com).

Dev URLs: `?test=draw&pull=0.7`, `?test=done`, `?menu=controls`, `?wizard`.
