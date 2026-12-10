# Archery

Archery in the browser. It starts on a practice range where you shoot as long as you like, each hit
showing its points. Options → Game → Course picks one of five timed courses: walk it, draw, pull back
and loose at every target before the clock runs out. A longer pull flies faster and straighter. Each
course has its own leaderboard, kept on this device.

It's also a test bed for aim assists: **gyro aiming** from a PlayStation or Switch Pro controller, and
an experimental **webcam eye-tracking** aim for players whose controllers have no gyro.

Built with [three.js](https://threejs.org), React and Vite; eye tracking with MediaPipe's
[face landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker).
Shares its menu and options with the other three.js projects (`../threejs-ui/README.md`).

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
| Walk / strafe | W A S D (Shift: run) | Left stick (L3 held: run) |
| Turn and aim | The mouse (click the view first) | Right stick |
| Draw the bow | Hold the left button | Hold L2 |
| Pull back | Keep holding the left button | Hold R2 (with L2 held) |
| Loose | Let go of the left button | Let go of R2 |
| Let the bow down | Right button | Let go of L2 first |
| Options | Enter / Esc | Start |
| Start a round | Options → Game → Course | Start → Game → Course |
| After a round: play again (or save a score) | Space | A |
| After a round: back to practice | P | X |
| After a round: leaderboard | | B |
| Leaderboard: other courses, back | ← / →, Esc | LB / RB, B |

Pulling to full draw takes just over a second. At full draw the reticle's ring turns green, the arrow
flies at 82 m/s, and the spread is a tenth of a degree. Hold full draw for more than about 3.5 s and
the aim starts to wander. With **Sight Pins** on (Options → Game), the marks below the reticle show
where to hold for 10–50 m at full draw.

## Practice and courses

**Practice** (where the game starts): the open range with ten targets from 10 to 90 m, one raised, one
moving, shot from the shooting box. No clock; every hit shows the points it would score, but nothing is tallied. **Course** in
Options → Game starts a round (choosing the course you're on starts it again; choosing Practice leaves
the round).

| Course | Time | Targets | The space |
|---|---|---|---|
| Meadow Range | 2:00 | 12 | The open range, 12–92 m, two raised, two moving. You stay in the shooting box behind the line (white lines round it). |
| Woodland Trail | 3:00 | 12 | A trail winding 160 m through dense woods; you stay on it, between its white edges. The targets stand in clearings off it, each seen only from its stretch of trail; the trees stop your arrows. |
| Hedge Garden | 2:30 | 11 | Hedged rooms off a central avenue. Each room's targets show only through its gap; one raised target over the far hedges is in view from the start. |
| Watchtower | 2:00 | 12 | You stand on a deck 7 m up and can't leave it. Targets all round, behind you too, from 20 to 70 m, two moving. |
| Long Alley | 1:30 | 9 | A narrow lane 125 m long between stone walls, its targets hidden in bays to either side until you're close. |

A target's marker shows its distance while it's in sight, and a faint diamond while it's hidden behind
a wall, a hedge or the trees.

## Scoring

Each target scores once, on the first arrow to hit its face: the ring (1–10) × (1 + shot distance ÷ 25 m),
so a 10 from 25 m is worth 20. Hit every target before time runs out and each second left adds 5 points.
Where a course lets you walk nearer (the trail, the garden, the alley), closer shots are easier but score less, and the clock keeps running.

## Controls menu: gamepad, gyro, eye aim

Options → Controls has its own settings before the shared guide:

- **Gamepad**: which pad plays when more than one is connected (Auto: the first).
- **Aim Sensitivity**, **Invert Look Y**: for the mouse and the right stick.
- **Gyro Aim** (Off / While Drawn / Always) and **Gyro Sensitivity**. Browsers' Gamepad API carries no
  motion data, so **Find Gyro Controller** picks the controller over WebHID (Chrome or Edge on a computer).
  After that it reconnects on load. It reads the DualShock 4, the DualSense (and Edge), the Switch
  Pro / Joy-Cons, and other makers' PS4-style pads that send a DualShock 4's report. A pad only counts
  as having a gyro once its reports show one moving. A pad in Xbox 360 / XInput mode (Windows lists it
  as "Xbox 360 Controller for Windows", 045E:028E) has no gyro to read. Many generic PS4 pads switch
  to their PS4 mode when paired over Bluetooth (hold Share + PS). The bias of a controller at rest is learned and removed while it sits still. 100%
  sensitivity turns the view as far as the controller turned. (The Sony report layouts are the
  well-documented ones; the Nintendo axes are untested.)
- **Eye Camera**, **Calibrate Eye Aim**, **Eye Aim** (On / Off) and **Eye Smoothing**. See below.

### Eye aim (experimental)

Choose the webcam facing you under **Eye Camera**. With no calibration saved for that camera, the calibration starts at
once. It fills the window, and a red dot visits 13 places. Follow it with your eyes and look at its
centre until it turns green (about 30 s). The tracker (`src/eye/tracker.js`) runs MediaPipe's face
landmarker on each frame and reduces it to where each iris sits between its eye's corners (across and
up / down) and the head's pose (its rotation and position, from MediaPipe's facial transformation matrix).

The calibration (`src/eye/calibration.js`) works out the gaze as eye angle plus head angle: the iris's
offset becomes the eye's angle within the head, the head's rotation turns that into a direction, and a
ray from the head's position along it meets the plane the camera sits in. Only the last step, from
that plane to the screen, is fitted (an affine map), along with the eye's angle gain. So moving or
turning your head after calibrating is followed rather than read as the eyes moving, and you needn't
hold your head still while calibrating. Its reported error is honest: each dot is predicted by a
mapping made without it. Under 5% of the window's width is good, under 9% usable. The result
screen shows each dot, the mapping's guess for it, and a live dot where you look, so you can try it
out. One calibration is kept per camera (localStorage). Redo it if you move the camera, the lighting
changes a lot, or you play at a different window size.

In play, the gaze is smoothed (a one-euro filter, steadier with more **Eye Smoothing**) and shown as a
blue ring. Like gyro aiming, the view turns toward where you look, faster the further from the middle, so a
target you keep looking at glides to the middle of the screen and stops there. A small patch in the
middle is still, so the reticle can be held. It settles quicker with the bow drawn. The arrow always
flies where the bow points (the middle of the view), and the mouse and sticks still turn the view too.

The result card and the leaderboard record which aim assists a round used, to compare them.

## Arrows

Every arrow stays where it lands (in a target, the straw, a tree, a wall or the ground) until a round
starts, or Options → Game → Gather Arrows picks them up.

## Display, Accessibility

As in the other projects: View Mode (Normal, 3D: SBS Half / Full; the XR views are listed but disabled,
as this game has no XR yet), 3D Depth, 3D Convergence, Background (Solid / Skybox), then this game's
**Skybox** (Stars, the projects' shared sky and a moonlit range, the default; or Day Sky, sunlit) and
**Solid Color** (a colour picker, for Background: Solid), VSync; Volume (every
sound, all synthesized), Vibration (the pad's rumble on loosing, at full draw and on a hit), Text Size.

## Files

- `src/game/`: `Game.js` (the loop, the player, the bow's draw and loose, the round, rendering and
  the overlay), `world.js` (the sky and ground, and each course's scenery, walls and targets), `course.js` (the
  courses, Practice's included, and scoring),
  `bow.js`, `arrows.js` (flight and hits), `input.js` (keys, mouse, gamepad), `gyro.js` (WebHID),
  `leaderboard.js`.
- `src/eye/`: `tracker.js`, `calibration.js`, `EyeWizard.jsx`.
- `src/Hud.jsx`, `menu.js`, `Icon.jsx`, `styles.css`, `sound.js`: the shared menu shell, from earth-threejs.
- `src/controlsGuide.js`: threejs-ui's, unchanged. `src/controls.js`: this game's bindings.
- `public/models/face_landmarker.task`: MediaPipe's model (float16). Its WebAssembly is served from
  `node_modules/@mediapipe/tasks-vision/wasm` as `mediapipe/` (`vite.config.js`), in development and
  in the build.

In development, `?test=draw&pull=0.7`, `?test=done`, `?menu=controls` and `?wizard` open those
states directly, for screenshots.
