# archery-threejs

Shared menu / UI conventions for our three.js projects (style, panels, icons, common options):
@../threejs-ui/README.md

Plain three.js game (src/game/) under a React menu shell taken from earth-threejs (Hud.jsx, menu.js, Icon.jsx, styles.css).
Starts in Practice (phase 'practice'); Options → Game → Course starts a round of one of the courses in src/game/course.js (world.js rebuilds the scenery per course). Leaderboards are per course.
No WebXR: the XR views are listed but disabled. Controls has its own settings (gamepad, gyro, eye aim) before the guide.
Dev server: http://localhost:5178, preview: http://localhost:5278.
