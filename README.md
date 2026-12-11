# Archery

Archery in the browser, built with [three.js](https://threejs.org), React and Vite. Start on a practice
range, or pick one of five timed courses (Options → Game → Course) and hit every target before the clock
runs out. Each course keeps its own leaderboard on this device. It's also a test bed for aim assists:
**gyro aim** from a PlayStation or Switch Pro controller, and experimental **webcam eye-tracking**
(MediaPipe's [face landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker)).
Menu and options are shared with the other three.js projects (`../threejs-ui/README.md`).

## Run

```sh
npm install
npm run dev        # http://localhost:5178
npm run build      # static site in dist/ (relative paths, any host)
npm run preview    # the build, on http://localhost:5278
```

## Controls

| | Mouse / Keyboard | Gamepad |
|---|---|---|
| Walk (run) | W A S D (Shift) | Left stick (L3 pressed in, till it lets go) |
| Aim | Mouse (click the view first) | Right stick |
| Draw, pull, loose | Hold left button, let go | Hold L2, hold R2, let go of R2 |
| Let the bow down | Right button | Let go of L2 first |
| Options | Enter / Esc | Start |
| After a round: again / practice / leaderboard | Space / P / — | A / X / B |

Full draw takes just over a second: the bow bends and the string comes back as you pull, and at full draw the arrow flies at 82 m/s.
Held past about 3.5 s, the aim wanders. **Sight Pins** (Options → Accessibility) mark where to hold for 10–50 m.
Accessibility → **Show Arrow Path** draws, while the bow is drawn, a dashed curve where the arrow would
fly if loosed now (without its random spread), to the first thing it would hit.

## XR

In a WebXR headset (its browser, or a PC browser with one connected), the headset button beneath Options,
or Options → Display → View Mode → **XR: HMD Stereo**. The bow is in your left hand, pointing where it points. Bring your right hand to the
string and hold its trigger or grip to nock an arrow, draw back (about 55 cm past the string's rest is
full draw), and let go to loose; the bow points from your drawing hand through its grip. Accessibility →
**Handedness: Left-Handed** swaps the hands (and mirrors the bow on the screen too).
The left stick walks where you face (pressed in: run); **XR Movement: Teleport** makes it throw an arc
instead (push forward, aim with the hand, let go to jump there). The right stick turns: **XR Turning:
Smooth** (the default) or **Snap** (30° a push).

The left stick walks where you face, the right turns in 30° steps. B or Y opens Options, standing before
you, with the monitor button beneath it to leave XR; point and pull the trigger to press, the stick to
scroll. Point a grip at a panel and hold it to carry the panel; meanwhile that hand's stick pushes it away
or pulls it in (up / down) and rotates it (left / right). The controllers hum as you draw, harder as the
string's tension grows. The clock and score are on a label low in front of your chest; the round's result
and the leaderboards come up as panels. Gyro, eye and mouse aiming
settings are disabled in XR, and the leaderboard marks XR rounds' aim as XR.

## Courses and scoring

| Course | Time | Targets | Space |
|---|---|---|---|
| Practice | — | 10 | The open range, 10–90 m; no clock, nothing tallied. |
| Meadow Range | 2:00 | 12 | The range from the shooting box, 12–92 m, two raised, two moving. |
| Woodland Trail | 3:00 | 12 | A 160 m trail through woods; targets in clearings, trees stop arrows. |
| Hedge Garden | 2:30 | 11 | Hedged rooms off an avenue, each seen through its gap. |
| Watchtower | 2:00 | 12 | A deck 7 m up, targets all round at 20–70 m. |
| Long Alley | 1:30 | 9 | A 125 m walled lane, targets hidden in side bays. |

Each target scores once, on its first hit: ring (1–10) × (1 + distance ÷ 25 m). Clearing every target
adds 5 points per second left. Arrows stay where they land until a round starts or Game → Gather Arrows.

## Aim assists (Options → Controls)

- **Gyro Aim** (Off / While Drawn / Always): browsers' Gamepad API has no motion data, so **Find Gyro
  Controller** reads the pad over WebHID (Chrome / Edge on a computer): DualShock 4, DualSense, Switch
  Pro / Joy-Cons and PS4-style pads. Pads in XInput mode have no gyro to read. Rest bias is removed
  automatically.
- **Eye Aim**: pick the **Eye Camera**; a 5-dot calibration (the middle and the corners, about 10 s) runs if
  none is saved for it (**C** opens it any time). Sit as you'll play: the camera's picture asks you to move only
  when too near, too far or at its edge, and **Set Face Position** (or R3, or a right click on the picture) keeps
  your place as a dotted oval. **Camera FoV** (corner to corner) corrects the head's distance. The calibration
  keeps the zone your head moved in; the head is drawn green in range, red when out of it.
  The gaze is fitted as eye angle plus head pose, so head movement after calibrating is followed. Under
  5% error is good, under 9% usable. In play the view turns toward where you look, faster the further
  from centre (**Eye Turn Speed** sets how fast; **Eye Smoothing**, how steadily the gaze ring follows the eyes), always or only while drawn, as Gyro Aim; the arrow always flies where the bow points.
  **R3** or the **right mouse button** (when not drawing) recentres: where you look now becomes the middle,
  and with Gyro Aim on the view levels.

Results and leaderboards record which assists a round used.

## Files

- `src/game/`: `Game.js` (loop, player, bow, round, overlay), `world.js` (scenery per course),
  `course.js` (courses, scoring), `bow.js`, `arrows.js`, `input.js`, `gyro.js` (WebHID), `leaderboard.js`.
- `src/eye/`: `tracker.js`, `calibration.js`, `EyeWizard.jsx`.
- `src/Hud.jsx`, `menu.js`, `Icon.jsx`, `styles.css`, `sound.js`: the shared menu shell.
  `src/controlsGuide.js`: threejs-ui's; `src/controls.js`: this game's bindings.
- `public/models/face_landmarker.task`: MediaPipe's model; its WebAssembly is served as `mediapipe/`
  (`vite.config.js`).

Dev URLs `?test=draw&pull=0.7`, `?test=done`, `?menu=controls` and `?wizard` open those states directly.
