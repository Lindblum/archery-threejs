# archery-threejs

Shared menu / UI conventions for our three.js projects (style, panels, icons, common options):
@../threejs-ui/README.md
Before changing XR panels, icons or the CSS, read ../threejs-ui/XR.md, ICONS.md or LOOK.md; note differences from them in ../threejs-ui/DRIFT.md.

Plain three.js game (src/game/) under a React menu shell taken from earth-threejs (Hud.jsx, menu.js, Icon.jsx, styles.css).
Starts in Practice (phase 'practice'); Options → Game → Course starts a round of one of the courses in src/game/course.js (world.js rebuilds the scenery per course). Each course keeps its top scores (game/leaderboard.js); the best of each sits in a well at the foot of Options.
XR (View Mode → XR: HMD Stereo, src/game/xr.js): the bow in the left hand, drawn by the right's trigger or grip (Accessibility → Handedness swaps them, and mirrors the bow windowed); Options and the result card on canvas panels (src/game/xrPanel.js, ported from earth-threejs's XRMenuPanel.jsx) standing before you, B / Y opening Options, with the View panel's monitor button beneath it (leaves XR; windowed, the headset button enters it). Accessibility → XR Turning (Smooth / Snap) and XR Movement (enabled only in XR; Smooth, L3 running / Teleport, an arc from the left hand) set the sticks. A grip pointed at a panel carries it, its stick pushing / pulling and rolling it (as xr-music's Grab.jsx). The clock and score are on a label in front of the chest. The phone XR views stay disabled. Controls has its own settings before the guide, disabled in XR: gamepad, aim, Gyro Aiming, Camera, then Eye Aiming (Experimental) and Head Tracking (Move or Window, src/eye/head.js), each with its Calibrate button; their finer settings (Eye Turn Speed, Eye Smoothing, Head Parallax, Window Depth) only on the calibration screens (eye/EyeWizard.jsx (C), eye/HeadWizard.jsx (H); R3 sets home).
Dev server: http://localhost:5178, preview: http://localhost:5278.
