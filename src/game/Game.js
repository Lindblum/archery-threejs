// The game: the world (world.js), the player walking it with the bow (bow.js), the arrows
// (arrows.js), the course and the round (course.js), and the drawing, in Normal or 3D: SBS views, of the world,
// the bow over it, and an overlay canvas with the aim's marks (the reticle, the sight pins, where
// the eyes look, the targets' markers and the points scored).
//
// The bow: raised (L2, or the left button held), then pulled back (R2 held, or the left button
// still held). The longer it's pulled, up to full draw in a second and a bit, the faster and
// straighter the arrow flies. Held at full draw for long, the aim starts to wander (the arms
// tire). Let go (R2, or the left button) and it's loosed; the next arrow's nocked in half a second.
//
// Aiming: the mouse and the right stick turn the view; Controls → Gyro Turning adds the controller's
// own turning; Head Turning, like a gyro, turns the view toward where you look. The arrow always flies
// where the bow points: the middle of the view. Head Tracking (eye/head.js): the camera follows the
// head (from its home; R3 / the right button sets it), the bow staying where the hands hold it. Move:
// just that. Window: the view's frustum skewed too, so the screen's edges stay put (a real window).
//
// Practice (phase 'practice', where it starts): the practice range, no clock; every hit shows its
// points, but none are kept. A course's round: a countdown, then the course's seconds to hit every
// target. Each target scores once, for its first arrow (the ring, more for a longer shot); every
// target hit before the end adds a bonus for the seconds left. Then 'done', with the result.
// Paused while Options or the eye calibration is open.
//
// XR (View Mode → XR: HMD Stereo): xr.js takes over the camera, the bow and the walking; the
// round, the arrows and the world are the same. Accessibility → Handedness puts the bow in the
// other hand there, and mirrors the bow on the screen.
//
// React (App.jsx) hears of it through subscribe(): a snapshot of the round, a few times a second;
// 'xrStart', 'xrEnd' and 'xrMenu' (B or Y pressed in XR).

import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Bow } from './bow.js';
import { Arrows, GRAVITY } from './arrows.js';
import { Input } from './input.js';
import { readPadPose, takeGyro } from './gyro.js';
import { BODY as EDGE, CLEAR_BONUS_PER_SECOND, COUNTDOWN_SECONDS, FACE_HEIGHT, PATH_WIDTH, PRACTICE, courseById, isX, ringAt, shotPoints } from './course.js';
import { perfFrameEnd, perfFrameStart, setPerf } from '../perf.js';
import { playBeep, playEnd, playHit, playLoose, playScore, playWarn, startCreak } from '../sound.js';
import { XRPlay } from './xr.js';
import { HeadWindow, windowProjection, windowTangents } from '../eye/head.js';
import { cameraTurn } from '../eye/display.js';
import { drawEdgeArrow } from '../eye/edgeArrow.js';

const EYE_HEIGHT = 1.62;
const BODY = 0.35; // the player's radius, against walls and trunks
const WALK = 3.8;
const RUN = 6.5;
const WALK_DRAWN = 1.6;
const TAP_REACH = 80; // m: a tap farther off than this walks nowhere
const PATH_POINTS = 300; // the arrow path's most points, one each 1/60 s of flight (5 s)
const PATH_SKIP = 1.5; // m of it not drawn (in front of the eyes)
export const FOV = 72; // (the default: Display → Field of View sets it)
const DRAWN_ZOOM = 1.1; // at full draw, the view magnified this much (10%)
const RAISE_S = 0.28; // raising or lowering the bow
const PULL_S = 1.15; // pulling to full draw
const NOCK_S = 0.5; // the next arrow on the string
const MIN_PULL = 0.06; // let go before this: no shot
const SPEED_MIN = 16; // m/s, barely pulled...
const SPEED_MAX = 82; // ...and at full draw
const SPREAD_MAX = 4; // degrees off (1 sd), barely pulled...
const SPREAD_MIN = 0.1; // ...and at full draw
const TIRE_AFTER = 3.5; // s at full draw before the aim starts to wander
const PIN_DISTANCES = [10, 20, 30, 40, 50];

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** The arrow's speed (m/s) and spread (degrees, 1 sd) at `pull` (0..1). */
export const shotSpeed = (pull) => SPEED_MIN + (SPEED_MAX - SPEED_MIN) * pull ** 0.85;
export const shotSpread = (pull) => SPREAD_MIN + (SPREAD_MAX - SPREAD_MIN) * (1 - pull) ** 1.6;

/** A sample of the normal distribution (Box–Muller). */
function gauss() {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

export class Game {
  constructor(container, overlay) {
    this.container = container;
    this.overlay = overlay;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.autoClear = false;
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;
    setPerf({ renderer: this.renderer });

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 2000);
    this.camera.rotation.order = 'YXZ';
    this.stereo = new THREE.StereoCamera();
    this.world = buildWorld(this.scene);
    this.course = courseById(PRACTICE);
    this.world.setCourse(this.course);
    this.arrows = new Arrows(this.scene);
    // Accessibility → Show Arrow Path: where an arrow loosed now would fly, dashed, while the bow is drawn
    const pathGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(PATH_POINTS * 3), 3));
    this.pathLine = new THREE.Line(pathGeo, new THREE.LineDashedMaterial({ color: '#ffd166', dashSize: 0.6, gapSize: 0.4, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }));
    this.pathLine.frustumCulled = false;
    this.pathLine.visible = false;
    this.scene.add(this.pathLine);
    // (XR: a dot where it would land; windowed, drawOverlay draws one)
    this.pathDot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
    this.pathDot.renderOrder = 2;
    this.pathDot.visible = false;
    this.scene.add(this.pathDot);
    this.pathZone = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.18, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    this.pathZone.renderOrder = 1;
    this.pathZone.visible = false;
    this.scene.add(this.pathZone);
    this.pathShot = null; // XR: { from, dir, pull } while drawn (xr.js sets it each frame)

    // the bow, drawn over the world (its own scene, after the depth is cleared)
    this.viewScene = new THREE.Scene();
    this.viewScene.add(new THREE.HemisphereLight('#dfeaf5', '#4a5a2a', 1.4));
    const key = new THREE.DirectionalLight('#fff4e0', 1.6);
    key.position.set(-1, 2, 1);
    this.viewScene.add(key);
    this.holder = new THREE.Group();
    this.viewScene.add(this.holder);
    this.bow = new Bow();
    this.holder.add(this.bow.group);

    this.input = new Input(this.canvas);
    this.settings = {
      view: 'normal', stereoDepth: 1, stereoConvergence: 10, background: 'skybox', skybox: 'space', solidColor: '#242424', vsync: true, aimSensitivity: 1, invertY: false,
      gyroMode: 'off', gyroSensitivity: 1, eyeSensitivity: 1, eyeMode: 'off', sightPins: true, vibration: 1, gamepad: 'auto',
      handedness: 'right', turning: 'smooth', movement: 'smooth', arrowPath: false, xrResolution: 1, headMode: 'off', headParallax: 1, headWindow: 5, headDisplay: null,
    };
    this.minPull = MIN_PULL;
    this.xr = new XRPlay(this); // (the camera goes on its rig, at the world's origin outside XR)
    this.eyeSource = null;
    this.headSource = null; // () => the face tracker's latest frame (Head Tracking)
    this.head = new HeadWindow();
    this.headView = null; // this frame's { x, y, z, d } (cm, eye/head.js) and base (the home eye's place), or null
    this.headEyes = [0, 1].map(() => new THREE.PerspectiveCamera());
    this.pausedBy = new Set();
    this.listeners = new Set();

    this.player = { pos: new THREE.Vector3(), yaw: 0, pitch: 0 };
    this.toStart();
    this.bowState = { raise: 0, pull: 0, nock: 0, full: 0, kick: 0, wanted: false, source: 'mouse' };
    this.sway = { t: 0, yaw: 0, pitch: 0 };
    this.aim = new THREE.Vector2(0, 0); // where the arrow goes, in the view (normalised device coordinates)
    this.gaze = null; // where the eyes look, in the same, or null
    this.eyeCenter = new THREE.Vector2(); // (the gaze taken as the middle: set by recentring)
    this.popups = [];
    this.round = this.freshRound('practice');
    this.creak = null;
    this.lastEmit = 0;
    this.lastSecond = null;
    this.raycaster = new THREE.Raycaster();
    if (import.meta.env.DEV) window.__game = this; // (for testing in the console)
    this.applyHandedness();

    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.onClick = () => {
      if (!this.paused && this.active && this.pointerType !== 'touch') this.input.lock(); // (touch aims without the lock)
    };
    this.onPointerType = (e) => (this.pointerType = e.pointerType);
    this.canvas.addEventListener('pointerdown', this.onPointerType, true);
    this.canvas.addEventListener('click', this.onClick);
    this.onLockChange = () => {
      if (!this.input.locked && this.active && !this.paused) this.emit('lockLost');
      this.emitSnapshot(true);
    };
    document.addEventListener('pointerlockchange', this.onLockChange);
    this.resize();
    this.world.setBackground(this.settings);

    this.last = performance.now();
    this.running = true;
    // (development only, for screenshots: ?test=draw&pull=0.7 holds the bow up mid-round;
    // ?course=garden&yaw=30 starts on that course, turned)
    if (import.meta.env.DEV) {
      const q = new URLSearchParams(location.search);
      if (q.get('course')) {
        this.startRound(q.get('course'));
        if (this.round.phase === 'countdown') this.round.phase = 'playing';
        this.player.yaw += Number(q.get('yaw') ?? 0) * DEG;
        this.player.pitch = Number(q.get('pitch') ?? 0) * DEG;
        if (q.get('x')) this.player.pos.set(Number(q.get('x')), this.player.pos.y, Number(q.get('z')));
      }
      if (q.get('test') === 'draw') {
        if (this.round.phase === 'practice') this.round = this.freshRound('playing');
        this.testHold = { pull: Number(q.get('pull') ?? 1), yaw: Number(q.get('yaw') ?? 0) };
      }
      if (q.get('test') === 'done') {
        this.startRound('meadow');
        Object.assign(this.round, { phase: 'playing', time: 23.4, score: 287, hits: 12, arrows: 17, scoringArrows: 12, bullseyes: 4, xs: 1, longest: 61.2 });
        this.endRound(true);
      }
    }
    this.schedule();
  }

  freshRound(phase) {
    return { phase, time: this.course.seconds ?? 0, countdown: COUNTDOWN_SECONDS, clock: 0, score: 0, hits: 0, arrows: 0, bullseyes: 0, xs: 0, scoringArrows: 0, longest: 0, result: null };
  }

  dispose() {
    this.running = false;
    this.xr.exit();
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('click', this.onClick);
    this.canvas.removeEventListener('pointerdown', this.onPointerType, true);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    this.input.dispose();
    this.creak?.stop();
    setPerf({ renderer: null });
    this.renderer.dispose();
    this.canvas.remove();
  }

  // --- for App.jsx ---

  /** `fn(event)`: 'snapshot' (see snapshot) a few times a second, 'lockLost' (the mouse freed mid-round). */
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(type) {
    for (const l of this.listeners) l(type, this.snapshot());
  }

  emitSnapshot(force = false) {
    const now = performance.now();
    if (!force && now - this.lastEmit < 100) return;
    this.lastEmit = now;
    this.emit('snapshot');
  }

  /** Whether the player's at the bow: practising, or in a round (not its result). */
  get active() {
    const p = this.round.phase;
    return p === 'practice' || p === 'playing' || p === 'countdown';
  }

  /** The round as React shows it. */
  snapshot() {
    const r = this.round;
    return {
      phase: r.phase,
      course: this.course.id,
      courseName: this.course.name,
      time: r.time,
      countdown: r.countdown,
      score: r.score,
      hits: r.hits,
      total: this.world.targets.length,
      arrows: r.arrows,
      result: r.result,
      locked: this.input.locked,
      paused: this.paused,
      xr: this.xr.presenting,
    };
  }

  setSettings(settings) {
    const before = this.settings;
    this.settings = { ...before, ...settings };
    const s = this.settings;
    if (s.background !== before.background || s.skybox !== before.skybox || s.solidColor !== before.solidColor) this.world.setBackground(s);
    if (settings.vsync !== undefined && settings.vsync !== before.vsync) this.schedule();
    if (settings.view && settings.view !== before.view) this.resize();
    if (s.handedness !== before.handedness) this.applyHandedness();
    this.input.padId = this.settings.gamepad;
    if (settings.headDisplay !== undefined) this.head.turn = cameraTurn(s.headDisplay);
  }

  /**
   * The bow mirrored for a left-handed archer on the screen (held to the right); in XR, the bow
   * hand's bow drawn with its arrow on the archer's side (the left of the riser for the right-handed).
   */
  applyHandedness() {
    const left = this.settings.handedness === 'left';
    const mirror = this.xr?.presenting ? (left ? 1 : -1) : left ? -1 : 1;
    this.bow.group.scale.x = mirror;
  }

  // --- XR ---

  /** Into XR (needs the user's gesture: call it from a click). Rejects if the headset refuses. */
  enterXR() {
    return this.xr.enter(this.settings.xrResolution);
  }

  exitXR() {
    this.xr.exit();
  }

  /** The XR panels: { menu, view, performance, card } (menu.js panel shapes, or null), { onMenu, onCard } their presses, textSize. */
  setXRPanels(panels) {
    this.xr.setPanels(panels);
  }

  /** `fn()` → the gaze, { x, y } (shares of the view) or null. */
  setEyeSource(fn) {
    this.eyeSource = fn;
    this.eyeCenter.set(0, 0); // (a new calibration: its own middle)
  }

  /** `fn()` → the face tracker's latest frame (tracker.js), for Head Tracking. */
  setHeadSource(fn) {
    this.headSource = fn;
  }

  /**
   * `fn()` → the camera tracking's guide while it can't see the head well: { x, y } (the way to move
   * back toward home, the view's terms: right, up; length 0 when there's no telling), `lost` (out of
   * the picture, else near its edge); or null while all's well.
   */
  setTrackGuide(fn) {
    this.trackGuide = fn;
  }

  /** The camera's Head Tracking calibration (eye/head.js), or null. */
  setHeadCalibration(cal) {
    this.head.setCalibration(cal);
  }

  /** Paused while any reason is set ('menu', 'wizard', …). */
  setPaused(reason, on) {
    if (on) this.pausedBy.add(reason);
    else this.pausedBy.delete(reason);
    if (on) {
      this.input.unlock();
      this.letDown();
    }
    this.emitSnapshot(true);
  }

  get paused() {
    return this.pausedBy.size > 0;
  }

  lock() {
    this.input.lock();
  }

  /** The player at the course's start, looking down it. */
  toStart() {
    const s = this.course.start;
    this.player.pos.set(s.x, s.y ?? 0, s.z);
    this.walkTarget = null;
    this.player.yaw = (s.yaw ?? 0) * DEG;
    this.player.pitch = 0;
  }

  /** To the course `id` (built anew if it's another), the arrows gathered, the player at its start. */
  setCourse(id) {
    const course = courseById(id);
    if (course !== this.course) {
      this.course = course;
      this.world.setCourse(course);
    } else this.world.reset();
    this.arrows.clear();
    this.popups = [];
    this.letDown();
    this.toStart();
  }

  /** A round of course `id` (this one if not given); Practice goes to practice. */
  startRound(id = this.course.id) {
    if (id === PRACTICE) {
      this.toPractice();
      return;
    }
    this.setCourse(id);
    this.round = this.freshRound('countdown');
    this.lastSecond = null;
    playBeep(false);
    this.emitSnapshot(true);
  }

  /** To the practice range: no clock, no score. */
  toPractice() {
    this.setCourse(PRACTICE);
    this.round = this.freshRound('practice');
    this.emitSnapshot(true);
  }

  /** Every arrow gathered up (Practice's Gather Arrows). */
  gatherArrows() {
    this.arrows.clear();
    this.emitSnapshot(true);
  }

  // --- the loop ---

  schedule() {
    this.renderer.setAnimationLoop(null);
    clearTimeout(this.timer);
    if (!this.running) return;
    if (this.settings.vsync || this.xr?.presenting) this.renderer.setAnimationLoop((t) => this.frame(t));
    else {
      const channel = new MessageChannel();
      const step = () => {
        if (!this.running || this.settings.vsync) return;
        this.frame();
        channel.port2.postMessage(0);
      };
      channel.port1.onmessage = step;
      channel.port2.postMessage(0);
    }
  }

  /** `t`: the animation frame's own time, where there is one. The two ends are measured for the Performance panel (perf.js). */
  frame(t) {
    perfFrameStart(t);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.update(dt);
    if (this.xr.presenting) {
      this.renderer.render(this.scene, this.camera); // (the headset's two eyes; the bow's in the world there)
      if (!this.overlayCleared) {
        this.overlay.getContext('2d').clearRect(0, 0, this.overlay.width, this.overlay.height);
        this.overlayCleared = true;
      }
    } else {
      this.overlayCleared = false;
      this.render();
      this.drawOverlay();
    }
    this.emitSnapshot();
    perfFrameEnd();
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.size = { w, h };
    if (this.xr?.presenting) return; // (the headset sizes its own picture)
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const o = this.overlay;
    o.width = Math.round(w * devicePixelRatio);
    o.height = Math.round(h * devicePixelRatio);
    o.style.width = `${w}px`;
    o.style.height = `${h}px`;
  }

  update(dt) {
    const r = this.round;
    const active = !this.paused && this.active;
    const xr = this.xr.presenting;
    const zoom = this.camera.fov / this.baseFov();
    const intent = this.input.read(dt, { sensitivity: this.settings.aimSensitivity, invertY: this.settings.invertY, drawn: this.bowState.raise > 0.5, zoom });
    const gyro = takeGyro(); // (always taken, so turns made while paused don't pile up)
    if (intent.pad) readPadPose(intent.pad, dt);
    this.updateGaze(intent.recenter && active && !xr);
    if (intent.recenter && active && !xr) this.recenter();
    const headOn = this.settings.headMode !== 'off' && !xr;
    if (!headOn && this.head.home) this.head.reset();
    if (headOn && intent.recenter && active) this.head.recenter();
    const head = headOn ? this.head.update(this.headSource?.(), performance.now() / 1000, dt, this.bowState.raise > 0.5) : null;

    if (active) {
      // the clock
      if (r.phase === 'countdown') {
        const before = Math.ceil(r.countdown);
        r.countdown -= dt;
        if (Math.ceil(r.countdown) < before && r.countdown > 0) playBeep(false);
        if (r.countdown <= 0) {
          r.phase = 'playing';
          playBeep(true);
          this.emitSnapshot(true);
        }
      } else if (r.phase === 'playing') {
        r.time = Math.max(0, r.time - dt);
        r.clock += dt;
        const second = Math.ceil(r.time);
        if (second <= 10 && second !== this.lastSecond && second > 0) playWarn();
        this.lastSecond = second;
        if (r.time <= 0) this.endRound(false);
      }
      if (!xr) {
        this.look(intent, gyro, dt);
        if (intent.tap) this.walkTo(intent.tap);
        this.walk(intent, dt);
        this.updateBow(intent, dt, r.phase === 'playing' || r.phase === 'practice');
      }
      if (r.phase === 'practice') r.clock += dt; // (the moving targets keep moving)
    } else if (!xr) {
      // a round's result: the view drifts gently over the course
      if (r.phase === 'done') {
        this.player.yaw = (this.course.start.yaw ?? 0) * DEG + Math.sin(performance.now() / 9000) * 0.25;
        this.player.pitch = this.course.start.y ? -0.15 : 0.02;
      }
      this.updateBow({ draw: false, pull: false, source: 'mouse' }, dt, false);
    }
    if (xr) this.xr.update(dt, active, active && (r.phase === 'playing' || r.phase === 'practice'));
    this.world.update(r.clock);
    this.scene.updateMatrixWorld();
    this.checkSight(dt);
    if (!this.paused) this.arrows.update(dt, this.world, (arrow, hit) => this.onArrowHit(arrow, hit));
    this.popups = this.popups.filter((p) => (p.age += dt) < 1.6);

    // the camera, the bow in front of it (in XR, the headset and xr.js place them), and the sun's shadows round the player
    if (!xr) {
      const sway = this.sway;
      this.camera.position.set(this.player.pos.x, EYE_HEIGHT + this.player.pos.y, this.player.pos.z);
      this.camera.rotation.set(this.player.pitch + sway.pitch * DEG, this.player.yaw + sway.yaw * DEG, 0);
      const b = this.bowState;
      const base = this.baseFov();
      const zoomed = 1 + (DRAWN_ZOOM - 1) * b.raise * (0.35 + 0.65 * b.pull);
      const fov = (2 * Math.atan(Math.tan((base * DEG) / 2) / zoomed)) / DEG;
      if (Math.abs(fov - this.camera.fov) > 0.01) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.updateMatrixWorld();
      this.holder.position.copy(this.camera.position);
      this.holder.quaternion.copy(this.camera.quaternion);
      this.applyHead(head);
      this.bow.update(b.raise, b.pull, b.nock <= 0 && r.phase !== 'done', b.kick);
    }
    this.updatePath(xr);
    const sun = this.world.sun;
    sun.target.position.set(this.player.pos.x, 0, this.player.pos.z - 30);
    sun.position.copy(sun.target.position).add(new THREE.Vector3(-0.45, 0.62, 0.35).normalize().multiplyScalar(100));
  }

  /** Show Arrow Path: the flight an arrow loosed now would take (without the spread), to the first thing it hits. */
  updatePath(xr) {
    const b = this.bowState;
    let shot = null;
    if (this.settings.arrowPath && this.round.phase !== 'done') {
      if (xr) shot = this.pathShot;
      else if (b.raise > 0.5 && b.pull > 0 && b.nock <= 0) {
        shot = { ...this.shotLine(), pull: b.pull };
      }
    }
    const line = this.pathLine;
    line.visible = !!shot && xr; // (windowed, drawOverlay draws it: the bow would hide it)
    this.pathDot.visible = line.visible;
    this.pathZone.visible = line.visible;
    this.pathPoints = null;
    if (!shot) return;
    const pos = line.geometry.attributes.position;
    const at = shot.from.clone();
    const vel = shot.dir.clone().multiplyScalar(shotSpeed(shot.pull));
    const before = new THREE.Vector3();
    const dt = 1 / 60;
    let n = 0;
    let gone = 0;
    for (let i = 0; i < PATH_POINTS * 4 && n < PATH_POINTS; i++) {
      before.copy(at);
      vel.y -= GRAVITY * dt;
      at.addScaledVector(vel, dt);
      const hit = this.arrows.firstHit(before, at, this.world);
      if (hit) at.lerpVectors(before, at, hit.t);
      gone += before.distanceTo(at);
      if (gone >= PATH_SKIP) {
        if (n === 0) pos.setXYZ(n++, before.x, before.y, before.z);
        pos.setXYZ(n++, at.x, at.y, at.z);
      }
      if (hit) break;
    }
    line.geometry.setDrawRange(0, n);
    // what of it the eyes can see: a point behind a target, a tree or a wall is hidden (so a dot past the
    // target's face shows it would fly beyond; on the face, it shows). Every other point is tested, the
    // ones between take the one before; the landing point always. (XR: the line is depth-tested already.)
    const eye = this.camera.getWorldPosition(new THREE.Vector3());
    const p = new THREE.Vector3();
    const seen = (i) => {
      p.fromBufferAttribute(pos, i);
      const d = p.distanceTo(eye);
      if (d < 0.05) return true;
      p.lerp(eye, 0.03 / d); // (a little toward the eye: off the surface it lands on)
      return !this.arrows.firstHit(eye, p, this.world);
    };
    const shown = new Array(n);
    for (let i = 0; i < n; i++) {
      if (i === n - 1) shown[i] = seen(i);
      else if (xr) shown[i] = true;
      else shown[i] = i % 2 ? shown[i - 1] : seen(i);
    }
    this.pathEndSeen = n > 0 && shown[n - 1];
    if (n > 0) {
      // the same size to the eye however far (about 0.7°)
      this.pathDot.position.fromBufferAttribute(pos, n - 1);
      this.pathDot.scale.setScalar(Math.max(0.5, (0.006 * this.pathDot.position.distanceTo(this.camera.position)) / 0.06));
    }
    this.pathDot.visible = xr && n > 0 && this.pathEndSeen;
    // the spread: where 19 shots in 20 land (two sd of the shot's random turn), round the dot
    this.pathSpread = n > 0 ? this.pathDot.position.distanceTo(shot.from) * Math.tan(2 * shotSpread(shot.pull) * DEG) : 0;
    this.pathZone.visible = xr && n > 0 && this.pathEndSeen;
    if (this.pathZone.visible) {
      this.pathZone.position.copy(this.pathDot.position);
      this.pathZone.scale.setScalar(Math.max(0.05, this.pathSpread));
      this.pathZone.lookAt(this.camera.getWorldPosition(new THREE.Vector3()));
    }
    if (!xr) {
      this.pathPoints = Array.from({ length: n }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i));
      this.pathShown = shown;
    }
    pos.needsUpdate = true;
    line.computeLineDistances();
  }

  /**
   * Which targets the player can see (every 0.2 s): a line from the eyes to each face's middle,
   * not through a wall, a tree or a bank. Out of sight, a target's marker is drawn faint.
   */
  checkSight(dt) {
    this.sightIn = (this.sightIn ?? 0) - dt;
    if (this.sightIn > 0) return;
    this.sightIn = 0.2;
    const eye = new THREE.Vector3(this.player.pos.x, EYE_HEIGHT + this.player.pos.y, this.player.pos.z);
    const blockers = { targets: [], trees: this.world.trees, walls: this.world.walls, banks: this.world.banks };
    for (const t of this.world.targets) {
      const middle = t.group.localToWorld(new THREE.Vector3(0, FACE_HEIGHT, t.faceZ + 0.05));
      t.seen = !this.arrows.firstHit(eye, middle, blockers);
    }
  }

  /**
   * Where the eyes look now (Head Turning on), in the view's device coordinates, less `eyeCenter`.
   * `recenter`: where they look now becomes the middle (the view stops turning toward it).
   */
  updateGaze(recenter = false) {
    const mode = this.settings.eyeMode;
    const g = mode !== 'off' ? this.eyeSource?.() : null;
    const raw = g ? new THREE.Vector2(clamp(g.x, 0, 1) * 2 - 1, 1 - clamp(g.y, 0, 1) * 2) : null;
    if (raw && recenter) this.eyeCenter.copy(raw);
    this.gaze = raw && raw.sub(this.eyeCenter).clampScalar(-1, 1);
    this.aim.set(0, 0); // (the bow's aim: the eyes only turn the view, see look)
  }

  /**
   * Head Tracking: the camera moved by the head's offset from home (`head`, cm, eye/head.js; ×
   * Motion Multiplier, 1: real size); in Window, its frustum made a window's too, the screen's edges
   * fixed. The bow (the holder) stays at the home eye, raised or drawn, so moving the head shows it
   * from another angle; the arrow leaves from where the bow is seen. With no head, the camera's own
   * frustum back.
   */
  applyHead(head) {
    const cam = this.camera;
    if (!head) {
      if (this.headView) cam.updateProjectionMatrix();
      this.headView = null;
      return;
    }
    const base = cam.position.clone();
    const k = 0.01 * (this.settings.headParallax ?? 1);
    cam.position.add(new THREE.Vector3(head.x, head.y, head.z).multiplyScalar(k).applyQuaternion(cam.quaternion));
    cam.updateMatrixWorld();
    this.holder.position.copy(base);
    const window = this.settings.headMode === 'window';
    // Window: the view your display fills from home (its real size, Calibrate Head Turning's or Head
    // Tracking's), narrowed with the game's zoom as the bow's drawn; Move, the game's own
    let tanY = Math.tan((cam.fov * DEG) / 2) / cam.zoom;
    // (head.d: home to the camera; the display sits Camera Depth behind it)
    const toDisplay = head.d + (this.settings.headDisplay?.cameraZ ?? 0);
    // (Window: through the browser's part of the display where it sits, its middle off home's straight
    // ahead by cx, cy; the draw's zoom narrows it about its middle)
    let cx = 0;
    let cy = 0;
    if (window && this.settings.headDisplay) {
      const zoom = tanY / Math.tan((this.baseFov() * DEG) / 2);
      const t = windowTangents(this.settings.headDisplay, toDisplay, cam.aspect, head.home);
      tanY = t.tanY * zoom;
      cx = t.cx * zoom;
      cy = t.cy * zoom;
    }
    // (the window's plane: Window Depth's metres into the world, in the head's cm; 0, the screen's own place, a real window)
    const d = this.settings.headWindow > 0 ? this.settings.headWindow / k : toDisplay;
    if (window) windowProjection(cam, tanY * cam.aspect, tanY, d, head.x, head.y, head.z, cx, cy);
    else if (this.headView?.window) cam.updateProjectionMatrix();
    this.headView = { ...head, d, base, k, tanY, cx, cy, window };
  }

  /** The game camera's field of view (degrees, top to bottom) with the bow lowered: Display → Field of View. */
  baseFov() {
    return this.settings.gameFov || FOV;
  }

  /** R3 or the right button (not drawing): Gyro Turning's view levelled (its tilt drifts); Head Turning's middle set by updateGaze. */
  recenter() {
    if (this.settings.gyroMode !== 'off') this.player.pitch = 0;
  }

  look(intent, gyro, dt) {
    const p = this.player;
    const drawn = this.bowState.raise > 0.5;
    p.yaw += intent.look.yaw * DEG;
    p.pitch += intent.look.pitch * DEG;
    const gm = this.settings.gyroMode;
    if (gm === 'always' || (gm === 'drawn' && drawn)) {
      p.yaw += gyro.yaw * this.settings.gyroSensitivity * DEG;
      p.pitch += gyro.pitch * this.settings.gyroSensitivity * DEG;
    }
    // Head Turning → Steer: as a gyro would, the view turns toward where you look, at a rate in step
    // with how far off the middle that is. Keep looking at a target and it comes to the middle,
    // slowing as it nears (the gaze nears the middle with it). Past a small still patch, so the
    // reticle can be held; quicker with the bow up, and with Turn Multiplier. While Drawn: only then.
    const em = this.settings.eyeMode;
    if ((em === 'steer' || (em === 'drawn' && drawn)) && this.gaze) {
      const DEAD = 0.06; // (a share of the half-view)
      const sens = this.settings.eyeSensitivity ?? 1;
      const SETTLE_S = (drawn ? 0.45 : 0.7) / sens; // the time to close most (63%) of the gap
      const MAX_RATE = 120 * DEG * sens; // per second
      const tanY = Math.tan((this.camera.fov * DEG) / 2);
      const tanX = tanY * this.camera.aspect;
      const mag = this.gaze.length();
      if (mag > DEAD) {
        const k = (mag - DEAD) / mag; // (the still patch taken off, smoothly)
        const offYaw = Math.atan(this.gaze.x * k * tanX);
        const offPitch = Math.atan(this.gaze.y * k * tanY);
        const step = (off) => clamp(off / SETTLE_S, -MAX_RATE, MAX_RATE) * dt;
        p.yaw -= step(offYaw);
        p.pitch += step(offPitch);
      }
    }
    p.pitch = clamp(p.pitch, -80 * DEG, 80 * DEG);
  }

  /**
   * A tap on the view (touch): if it points at the floor you stand on, with nothing in the way, walk
   * there (walk() takes you, till you arrive, are stopped, or walk with the keys or a stick).
   */
  walkTo({ x, y }) {
    const rect = this.canvas.getBoundingClientRect();
    let u = (x - rect.left) / rect.width;
    // (3D: SBS: each half is a whole view)
    if (this.settings.view === 'sbs' || this.settings.view === 'sbsFull') u = (u * 2) % 1;
    const ndc = new THREE.Vector2(u * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2);
    this.raycaster.setFromCamera(ndc, this.camera);
    const { origin, direction } = this.raycaster.ray;
    const floor = this.player.pos.y;
    if (direction.y > -1e-3) return;
    const d = (origin.y - floor) / -direction.y;
    if (d > TAP_REACH) return;
    const at = origin.clone().addScaledVector(direction, d);
    const above = at.clone().setY(floor + 0.05);
    if (this.arrows.firstHit(origin, above, this.world)) return; // (a target, a wall, a bank… in the way)
    this.walkTarget = { x: at.x, z: at.z };
  }

  /** Walks the player by `intent.move`, facing `yaw` (the view's, or in XR the head's), then out of whatever it walked into. */
  walk(intent, dt, yaw = this.player.yaw) {
    const p = this.player;
    const { x, y } = intent.move;
    const len = Math.hypot(x, y);
    // a tap's walk: toward where it pointed, given up for the keys or a stick, on arriving, or stopped
    let aim = null;
    if (this.walkTarget && len > 0) this.walkTarget = null;
    if (this.walkTarget && dt > 0) {
      const dx = this.walkTarget.x - p.pos.x;
      const dz = this.walkTarget.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      const step = Math.min(d, (this.bowState.raise > 0.3 ? WALK_DRAWN : WALK) * dt);
      if (d < 0.05) this.walkTarget = null;
      else {
        p.pos.x += (dx / d) * step;
        p.pos.z += (dz / d) * step;
        aim = { x: p.pos.x, z: p.pos.z, step };
      }
    }
    if (len > 0) {
      const speed = this.bowState.raise > 0.3 ? WALK_DRAWN : intent.run ? RUN : WALK;
      const s = (speed * dt * Math.min(1, len)) / len;
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      p.pos.x += (x * cos - y * sin) * s;
      p.pos.z += (-x * sin - y * cos) * s;
    }
    const b = this.course.bounds;
    // not through a target's stand, nor a tree's trunk
    const pushOut = (cx, cz, reach) => {
      const dx = p.pos.x - cx;
      const dz = p.pos.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < reach && d > 1e-6) {
        p.pos.x = cx + (dx / d) * reach;
        p.pos.z = cz + (dz / d) * reach;
      }
    };
    for (const t of this.world.targets) {
      if (t.group.position.y > p.pos.y + 2) continue;
      pushOut(t.group.position.x, t.group.position.z, t.raised ? 1.4 : 1.0);
    }
    for (const t of this.world.trees) {
      if (Math.abs(t.x - p.pos.x) < 2 && Math.abs(t.z - p.pos.z) < 2) pushOut(t.x, t.z, 0.3 + BODY);
    }
    // not through a wall (those at the player's height): pushed out the nearest way
    for (const w of this.world.walls) {
      if (w.y > p.pos.y + 1.8 || w.y + w.h < p.pos.y + 0.1) continue;
      const hx = w.w / 2 + BODY;
      const hz = w.d / 2 + BODY;
      const dx = p.pos.x - w.x;
      const dz = p.pos.z - w.z;
      if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) continue;
      if (hx - Math.abs(dx) < hz - Math.abs(dz)) p.pos.x = w.x + Math.sign(dx || 1) * hx;
      else p.pos.z = w.z + Math.sign(dz || 1) * hz;
    }
    // on a trail: back onto it, within its edges
    const path = this.course.path;
    if (path) {
      const room = PATH_WIDTH / 2 - EDGE;
      let best = null;
      for (let i = 1; i < path.length; i++) {
        const [ax, az] = path[i - 1];
        const [bx, bz] = path[i];
        const dx = bx - ax;
        const dz = bz - az;
        const t = clamp(((p.pos.x - ax) * dx + (p.pos.z - az) * dz) / (dx * dx + dz * dz), 0, 1);
        const cx = ax + dx * t;
        const cz = az + dz * t;
        const d = Math.hypot(p.pos.x - cx, p.pos.z - cz);
        if (!best || d < best.d) best = { d, cx, cz };
      }
      if (best.d > room) {
        p.pos.x = best.cx + ((p.pos.x - best.cx) / best.d) * room;
        p.pos.z = best.cz + ((p.pos.z - best.cz) / best.d) * room;
      }
    }
    // the course's bounds (on the range, the shooting box: not over the line)
    p.pos.x = clamp(p.pos.x, b.minX + EDGE, b.maxX - EDGE);
    p.pos.z = clamp(p.pos.z, b.minZ + EDGE, b.maxZ - EDGE);
    // (the tap's walk, pushed back more than half its step: as far as it goes)
    if (aim && Math.hypot(p.pos.x - aim.x, p.pos.z - aim.z) > aim.step * 0.5) this.walkTarget = null;
  }

  /** The bow: raised, pulled, loosed or let down, as the intent says (see the top of the file). */
  updateBow(intent, dt, canShoot) {
    const b = this.bowState;
    if (this.testHold) {
      b.raise = 1;
      b.pull = this.testHold.pull;
      this.player.yaw = this.testHold.yaw * DEG;
      return;
    }
    b.nock = Math.max(0, b.nock - dt);
    b.kick = Math.max(0, b.kick - dt * 6);
    const wasWanted = b.wanted;
    b.wanted = intent.draw;
    if (intent.draw) b.source = intent.source;
    b.raise = clamp(b.raise + (intent.draw ? dt : -dt) / RAISE_S, 0, 1);
    if (!intent.pull) b.needRelease = false; // (after a shot, the pull is let go before the next)
    const ready = b.raise >= 1 && b.nock <= 0 && canShoot && !b.needRelease;
    if (intent.draw && intent.pull && ready) {
      b.pull = Math.min(1, b.pull + dt / PULL_S);
      if (!this.creak) this.creak = startCreak();
      // a rumble growing with the string's tension, renewed before it runs out so it doesn't break
      const now = performance.now();
      if (now - (this.humAt ?? 0) >= 60) {
        this.humAt = now;
        const v = this.settings.vibration;
        const tension = b.pull * b.pull;
        this.input.rumble(0.25 * tension * v, (0.04 + 0.4 * tension) * v, 100);
      }
    } else if (b.pull > 0) {
      // let go: loosed (the pull let go with the bow still up, or the mouse let go), or let down
      const loose = canShoot && !intent.cancel && b.pull >= MIN_PULL && (intent.draw ? !intent.pull : wasWanted && b.source === 'mouse');
      if (loose) this.loose();
      else b.pull = Math.max(0, b.pull - dt * 4);
      if (loose) b.pull = 0;
    }
    this.creak?.set(b.pull, intent.pull && ready);
    if (b.pull === 0 && this.creak && !intent.pull) {
      this.creak.stop();
      this.creak = null;
    }
    // full draw: held long, the arms tire and the aim wanders
    b.full = b.pull >= 1 ? b.full + dt : 0;
    const tire = Math.max(0, b.full - TIRE_AFTER);
    const amp = (this.settings.bowSway ?? 1) * b.raise * (0.07 + 0.35 * (1 - b.pull) * b.pull + Math.min(1.4, tire * 0.35)); // (× Accessibility → Bow Sway)
    const s = this.sway;
    s.t += dt;
    s.yaw = amp * (Math.sin(s.t * 1.3) * 0.6 + Math.sin(s.t * 2.9 + 1) * 0.4);
    s.pitch = amp * (Math.sin(s.t * 1.7 + 2) * 0.6 + Math.sin(s.t * 3.7) * 0.4);
    if (b.pull >= 1 && b.full < dt * 1.5) this.input.rumble(0, 0.25 * this.settings.vibration, 50); // (a tap at full draw)
  }

  /** Lets the bow down: the pull gone, no shot. */
  letDown() {
    this.bowState.pull = 0;
    this.bowState.full = 0;
    this.creak?.stop();
    this.creak = null;
    if (this.xr) this.xr.draw.holding = false;
  }

  /** Looses the arrow at the current pull, through the aim point, a little off as the spread says. */
  loose() {
    const b = this.bowState;
    const pull = b.pull;
    const { from, dir } = this.shotLine();
    this.fire(from, dir, pull);
    b.needRelease = true;
    b.full = 0;
    this.input.rumble(0.45 * pull * this.settings.vibration, 0.6 * this.settings.vibration, 90);
    this.letDown();
  }

  /**
   * Windowed: where the arrow on the bow leaves from and the way it points (the bow's drawn over the
   * world in the camera's frame, so its place is the world's too): from the rest, along the shaft.
   * The bow's held below and left of the eye, so the arrow flies that far beside the reticle's line.
   */
  shotLine() {
    // (with Head Tracking, applyHead placed it, at the home eye)
    if (!this.headView) this.holder.position.copy(this.camera.position);
    this.holder.quaternion.copy(this.camera.quaternion);
    this.holder.updateMatrixWorld(true);
    const from = this.bow.restWorld(new THREE.Vector3());
    const dir = new THREE.Vector3(0, 0, -1).transformDirection(this.bow.bow.matrixWorld);
    return { from, dir };
  }

  /** XR: looses from `from` along `dir` (unit) at `pull` (xr.js has drawn it). */
  looseXR(from, dir, pull) {
    this.fire(from, dir.clone(), pull);
  }

  /** An arrow away: off by the spread (a random turn about a random line across the flight), the next nocked in a moment. */
  fire(from, dir, pull) {
    const b = this.bowState;
    const off = Math.abs(gauss()) * shotSpread(pull) * DEG;
    const across = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize().applyAxisAngle(dir, Math.random() * Math.PI * 2);
    dir.applyAxisAngle(across, off).normalize();
    this.arrows.fire(from, dir.multiplyScalar(shotSpeed(pull)));
    this.round.arrows++;
    b.nock = NOCK_S;
    b.kick = 1;
    playLoose(pull);
  }

  onArrowHit(arrow, hit) {
    const r = this.round;
    if (hit.kind === 'ground') {
      playHit('ground', 0.7);
      return;
    }
    if (hit.kind === 'wood') {
      playHit('wood');
      return;
    }
    if (hit.kind === 'straw') {
      playHit('target', 0.6);
      return;
    }
    if (hit.kind === 'hedge') {
      playHit('ground', 0.5);
      return;
    }
    playHit('target');
    const t = hit.target;
    const ring = hit.kind === 'face' ? ringAt(hit.r) : 0;
    const at = new THREE.Vector3(0, FACE_HEIGHT + 0.9, 0);
    t.group.localToWorld(at);
    const name = isX(hit.r) ? 'X!' : ring === 10 ? 'Bullseye!' : `${ring}`;
    const colour = ring >= 9 ? '#ffd23f' : ring >= 7 ? '#ff7a66' : '#e8ecf2';
    // practice: the points the hit would score, nothing kept
    if (ring && r.phase === 'practice') {
      this.popups.push({ at, text: `${shotPoints(ring, hit.distance)}  ${name}`, sub: `${hit.distance.toFixed(0)} m`, colour, age: 0 });
      playScore(ring);
      return;
    }
    if (!ring || r.phase !== 'playing') {
      this.popups.push({ at, text: ring ? `${ring}` : 'Straw', colour: '#e8ecf2', age: 0 });
      return;
    }
    if (t.hit) {
      this.popups.push({ at, text: `${isX(hit.r) ? 'X' : ring} (scored)`, colour: '#e8ecf2', age: 0 });
      return;
    }
    t.hit = true;
    t.flag.visible = true;
    t.faceMat.color.set('#b9c4b4');
    const points = shotPoints(ring, hit.distance);
    r.score += points;
    r.hits++;
    r.scoringArrows++;
    r.longest = Math.max(r.longest, hit.distance);
    if (ring === 10) r.bullseyes++;
    if (isX(hit.r)) r.xs++;
    this.popups.push({ at, text: `+${points}  ${name}`, sub: `${hit.distance.toFixed(0)} m`, colour, age: 0 });
    playScore(ring);
    this.input.rumble(0.3 * this.settings.vibration, 0.5 * this.settings.vibration, 70);
    if (this.xr.presenting) this.xr.buzzHit();
    if (r.hits === this.world.targets.length) this.endRound(true);
    this.emitSnapshot(true);
  }

  endRound(cleared) {
    const r = this.round;
    const bonus = cleared ? Math.round(r.time * CLEAR_BONUS_PER_SECOND) : 0;
    r.score += bonus;
    r.phase = 'done';
    r.result = {
      course: this.course.id,
      courseName: this.course.name,
      score: r.score,
      bonus,
      cleared,
      hits: r.hits,
      total: this.world.targets.length,
      arrows: r.arrows,
      accuracy: r.arrows ? r.scoringArrows / r.arrows : 0,
      bullseyes: r.bullseyes,
      xs: r.xs,
      longest: r.longest,
      timeLeft: r.time,
      aim: this.xr.presenting ? 'XR' : [this.settings.gyroMode !== 'off' ? 'Gyro' : null, this.settings.eyeMode !== 'off' ? 'Eye' : null].filter(Boolean).join(', '),
    };
    this.letDown();
    this.input.unlock();
    playEnd(cleared);
    this.emitSnapshot(true);
  }

  // --- drawing ---

  /** The eyes' parts of the screen: [{ x, width, camera, squeeze (0.5: drawn squeezed, Half), ndcX (the device x scale) }]. */
  views() {
    const { w } = this.size;
    const view = this.settings.view;
    if (view !== 'sbs' && view !== 'sbsFull') return [{ x: 0, width: w, camera: this.camera, squeeze: 1, ndcX: 1 }]; // (Normal; an XR view drawn by the headset)
    const full = view === 'sbsFull';
    const hv = this.headView;
    if (hv?.window) {
      // Head Tracking: each eye its own window onto the world, half 3D Depth's separation either side
      // of the head (the screen is where the eyes converge, as a real window's frame)
      const aspect = this.camera.aspect * (full ? 0.5 : 1);
      const sep = 3.2 * this.settings.stereoDepth; // cm
      return this.headEyes.map((camera, i) => {
        const x = hv.x + (i ? sep : -sep);
        camera.near = this.camera.near;
        camera.far = this.camera.far;
        camera.position.copy(hv.base).add(new THREE.Vector3(x, hv.y, hv.z).multiplyScalar(hv.k).applyQuaternion(this.camera.quaternion));
        camera.quaternion.copy(this.camera.quaternion);
        camera.updateMatrixWorld();
        windowProjection(camera, hv.tanY * aspect, hv.tanY, hv.d, x, hv.y, hv.z, hv.cx, hv.cy);
        return { x: (i * w) / 2, width: w / 2, camera, squeeze: full ? 1 : 0.5, ndcX: full ? 2 : 1 };
      });
    }
    this.stereo.aspect = full ? 0.5 : 1;
    this.stereo.eyeSep = 0.064 * this.settings.stereoDepth;
    this.camera.focus = this.settings.stereoConvergence;
    this.stereo.update(this.camera);
    return [this.stereo.cameraL, this.stereo.cameraR].map((camera, i) => ({ x: (i * w) / 2, width: w / 2, camera, squeeze: full ? 1 : 0.5, ndcX: full ? 2 : 1 }));
  }

  render() {
    const { w, h } = this.size;
    const r = this.renderer;
    this.currentViews = this.views();
    r.setScissorTest(this.currentViews.length > 1);
    for (const v of this.currentViews) {
      r.setViewport(v.x, 0, v.width, h);
      r.setScissor(v.x, 0, v.width, h);
      r.clear();
      r.render(this.scene, v.camera);
      r.clearDepth();
      r.render(this.viewScene, v.camera);
    }
    r.setScissorTest(false);
    r.setViewport(0, 0, w, h);
  }

  /**
   * The camera tracking's guide (setTrackGuide): an arrow at the view's edge pointing the way back
   * toward home, pulsing, with why; with no way to tell, the words alone at the top. `hw`, `hh`: the
   * view's half-size, about its middle (where `g` stands).
   */
  drawTrackGuide(g, guide, hw, hh) {
    drawEdgeArrow(g, hw, hh, guide.x, -guide.y);
  }

  /** The overlay: per eye, the targets' markers, the points scored, the reticle and the pins, the gaze. */
  drawOverlay() {
    const g = this.overlay.getContext('2d');
    const { h } = this.size;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.overlay.width, this.overlay.height);
    const dpr = devicePixelRatio;
    const b = this.bowState;
    const v3 = new THREE.Vector3();
    const views = this.currentViews ?? [];
    // 3D: SBS: the reticle at the depth of what it's on (its own place in each eye), so it fuses
    // with the target rather than floating at the screen's depth, seen double against it
    let aimPoint = null;
    if (views.length > 1) {
      this.raycaster.setFromCamera(this.aim, this.camera);
      const from = this.camera.position;
      const dir = this.raycaster.ray.direction;
      const far = from.clone().addScaledVector(dir, 400);
      const hit = this.arrows.firstHit(from, far, this.world);
      aimPoint = from.clone().addScaledVector(dir, hit ? 400 * hit.t : this.settings.stereoConvergence);
    }
    // Head Tracking: the aim's a line from the home eye (the bow's), seen from the head: off the middle
    if (!aimPoint && this.headView) aimPoint = new THREE.Vector3(0, 0, -50).applyQuaternion(this.camera.quaternion).add(this.holder.position);
    const eyeInverse = new THREE.Matrix4();
    const guide = this.trackGuide?.() ?? null;
    for (const v of views) {
      const lw = v.width / v.squeeze; // (the logical width drawn in, before the squeeze)
      g.setTransform(dpr * v.squeeze, 0, 0, dpr, dpr * (v.x + v.width / 2), dpr * (h / 2));
      const toScreen = (ndc) => ({ x: ndc.x * v.ndcX * (lw / 2), y: -ndc.y * (h / 2) });
      if (guide) this.drawTrackGuide(g, guide, Math.min(lw, v.width / v.squeeze) / 2, h / 2);
      // things in the world: through this eye's own camera (in stereo each eye sees them from its side, at their depth)
      eyeInverse.copy(v.camera.matrixWorld).invert();
      const project = (p) => {
        v3.copy(p).applyMatrix4(eyeInverse).applyMatrix4(v.camera.projectionMatrix);
        return v3.z < 1 ? { x: v3.x * (lw / 2), y: -v3.y * (h / 2) } : null;
      };
      // the targets not yet hit: a marker above each, with its distance
      if (this.active) {
        g.font = '600 12px system-ui, sans-serif';
        g.textAlign = 'center';
        for (const t of this.world.targets) {
          if (t.hit) continue;
          const top = new THREE.Vector3(0, FACE_HEIGHT + 0.95, 0);
          t.group.localToWorld(top);
          const s = project(top);
          if (!s || Math.abs(s.x) > lw / 2 || Math.abs(s.y) > h / 2) continue;
          const d = top.distanceTo(this.camera.position);
          const seen = t.seen !== false;
          const k = seen ? 1 : 0.6; // (out of sight: smaller, faint, no distance)
          g.fillStyle = seen ? 'rgba(255, 200, 90, 0.9)' : 'rgba(255, 200, 90, 0.35)';
          g.beginPath();
          g.moveTo(s.x, s.y + 6 * k);
          g.lineTo(s.x - 5 * k, s.y);
          g.lineTo(s.x, s.y - 6 * k);
          g.lineTo(s.x + 5 * k, s.y);
          g.fill();
          if (!seen) continue;
          g.fillStyle = 'rgba(232, 236, 242, 0.85)';
          g.fillText(`${Math.round(d)} m`, s.x, s.y - 10);
        }
      }
      // Show Arrow Path (windowed): the flight on the overlay, over the bow, dashed, a ring where it lands
      if (this.pathPoints && !this.xr?.presenting) {
        const pts = this.pathPoints.map(project);
        if (pts.filter(Boolean).length > 1) {
          g.save();
          g.strokeStyle = 'rgba(255, 209, 102, 0.9)';
          g.lineWidth = 2;
          g.setLineDash([7, 6]);
          g.beginPath();
          // (only the stretches in sight: hidden behind a target, a tree or a wall, it breaks off)
          let pen = false;
          pts.forEach((q, i) => {
            const on = q && this.pathShown?.[i] !== false;
            if (on && pen) g.lineTo(q.x, q.y);
            else if (on) g.moveTo(q.x, q.y);
            pen = on;
          });
          g.stroke();
          const end = this.pathEndSeen ? pts[pts.length - 1] : null;
          // (the landing dot and its spread: only if that point's in sight)
          if (end) {
            // the spread: a faint disc as wide as where 19 shots in 20 land
            const last = this.pathPoints[this.pathPoints.length - 1];
            const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
            const edge = project(last.clone().addScaledVector(right, this.pathSpread ?? 0));
            if (edge) {
              const rad = Math.hypot(edge.x - end.x, edge.y - end.y);
              if (rad > 5) {
                g.fillStyle = 'rgba(255, 209, 102, 0.16)';
                g.beginPath();
                g.arc(end.x, end.y, rad, 0, Math.PI * 2);
                g.fill();
              }
            }
            g.fillStyle = 'rgba(255, 209, 102, 0.95)';
            g.beginPath();
            g.arc(end.x, end.y, 4, 0, Math.PI * 2);
            g.fill();
          }
          g.restore();
        }
      }
      // the points scored, rising and fading over where they were won
      g.textAlign = 'center';
      for (const p of this.popups) {
        const s = project(p.at);
        if (!s) continue;
        const k = p.age / 1.6;
        g.globalAlpha = 1 - k * k;
        g.font = '800 22px system-ui, sans-serif';
        g.lineWidth = 4;
        g.strokeStyle = 'rgba(0, 0, 0, 0.55)';
        g.strokeText(p.text, s.x, s.y - k * 40);
        g.fillStyle = p.colour;
        g.fillText(p.text, s.x, s.y - k * 40);
        if (p.sub) {
          g.font = '600 13px system-ui, sans-serif';
          g.strokeText(p.sub, s.x, s.y - k * 40 + 18);
          g.fillText(p.sub, s.x, s.y - k * 40 + 18);
        }
        g.globalAlpha = 1;
      }
      // where the eyes look (Head Turning on): a blue ring
      if (this.gaze && this.active) {
        const s = toScreen(this.gaze);
        g.strokeStyle = 'rgba(90, 160, 255, 0.75)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(s.x, s.y, 9, 0, Math.PI * 2);
        g.stroke();
      }
      if (!this.active) continue;
      const aim = (aimPoint && project(aimPoint)) || toScreen(this.aim);
      const pxPerRad = h / 2 / Math.tan((this.camera.fov * DEG) / 2);
      // (no reticle: the bow, the sight pins and Show Arrow Path aim)
      // the sight pins: beneath the aim, where an arrow at full draw drops to at each distance
      if (this.settings.sightPins && b.raise > 0.5) {
        g.globalAlpha = 0.35 + 0.65 * b.pull;
        g.font = '600 11px system-ui, sans-serif';
        g.textAlign = 'left';
        for (const d of PIN_DISTANCES) {
          const t = d / SPEED_MAX;
          const drop = Math.atan((0.5 * GRAVITY * t * t) / d);
          const y = aim.y + Math.tan(drop) * pxPerRad;
          g.strokeStyle = '#ffc85a';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(aim.x - 7, y);
          g.lineTo(aim.x + 7, y);
          g.stroke();
          g.fillStyle = '#ffc85a';
          g.fillText(`${d}`, aim.x + 11, y + 4);
        }
        g.globalAlpha = 1;
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}
