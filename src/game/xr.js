// The game in a headset (View Mode → XR: HMD Stereo): a WebXR session on Game's renderer, the
// camera on a rig at the player's place, the two controllers, the bow in the bow hand, the panels.
//
// The bow: held in the bow hand (the left; Accessibility → Handedness: Left puts it in the right),
// pointing where that controller points. Bring the other hand to the string, hold its trigger or
// grip (either) and the arrow's nocked; draw it back, the bow turning to point from the drawing
// hand through its grip. The farther back, the faster and straighter it flies (full draw at
// XR_FULL_DRAW). Let go of both to loose; let go before the least pull and it stays on the string.
// Buzzes: nocking; drawing, a hum in both hands that grows with the string's tension; full draw;
// loosing; and a hit.
//
// Walking: the left stick, where the head faces (L3: run), or by teleport (Accessibility → XR Movement);
// the right stick, left / right, turns about the head (Accessibility → XR Turning: Smooth or Snap). The bounds and walls hold the head, not the rig. While a controller points at a
// panel its stick scrolls the panel instead.
//
// The panels (xrPanel.js): Options (B or Y opens and closes it; it stands where you look), with the
// View panel's one button beneath it (the monitor: back to Normal), and the result
// cards between rounds. Performance stands to the right of Options, and stays while you shoot (the left hand,
// where the other projects dock it, holds the bow); it never pauses, nor takes the sticks.
// A controller's trigger presses, drags a slider. A grip pointed at a panel
// takes it: it follows that hand, whose stick pushes it away or reels it in (up / down) and rolls it
// about the ray (left / right), as in xr-music-threejs; meanwhile that stick neither walks nor turns.
// The round's clock and score sit on a label low in front of the chest, facing up at the eyes and
// following the way you face; the points a hit wins float up where it landed.

import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRPanel } from './xrPanel.js';
import { parseSlide, slideEndId } from '../menu.js';
import { startCreak, wakeSound } from '../sound.js';
import { getLastInput } from '../controlsGuide.js';
import { drawHeaderLabel, headerIcons } from '../headerLabel.js';
import { ui } from '../theme.js';

export const XR_FULL_DRAW = 0.55; // m the string comes back, past the brace, at full draw
const BRACE = 0.06; // (the string at rest, from the arrow's rest)
const NOCK_REACH = 0.2; // m from the string the drawing hand nocks
const SNAP_TURN = 30; // degrees a turn of the right stick turns (Turning: Snap)
const SMOOTH_TURN = 120; // degrees a second at full tilt (Turning: Smooth)
const TELEPORT_SPEED = 8; // m/s the teleport arc leaves the hand at (Movement: Teleport)...
const TELEPORT_GRAVITY = 9.8; // ...falling as a thrown thing does
const TELEPORT_REACH = 12; // m at most
const TELEPORT_POINTS = 40;
const MENU_DISTANCE = 0.65; // m before the eyes the Options panel stands
const RAY_LENGTH = 3;
const VIEW_GAP = 0.012; // m between Options and the View panel beneath it
const PERF_GAP = 0.02; // m from Options' right edge to Performance...
const PERF_TURN = -0.5; // ...and how far it turns in toward the eyes (radians)
const PERF_ASIDE = 0.24; // m right of where you look, with Options closed
const PANEL_TOP = 0.16; // m a panel's top edge stands above its anchor
// a panel held by a grip (as xr-music-threejs's Grab.jsx)
const STICK_DEADZONE = 0.2;
const PUSH_RATE = 1.5; // per second at full tilt, this share of the held panel's distance from the hand...
const PUSH_MIN = 0.25; // ...but never slower than at this distance (m)
const REEL_MIN = 0.05; // m from the hand: reeled in no nearer
const ROLL_RATE = Math.PI; // rad per second it rolls about the ray at full tilt
// the Header Label in XR, in front of the chest
const LABEL_AHEAD = 0.3; // m before the head
const LABEL_DOWN = 0.5; // m below the eyes
const LABEL_FOLLOW = 4; // per second it swings round to the way the head faces
// the hum while drawing: every HUM_EVERY ms a pulse a little longer, so it doesn't break
const HUM_EVERY = 50;
const HUM_MS = 80;
const DEG = Math.PI / 180;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _plane = new THREE.Plane();

/** A canvas-textured plane: the bow's plaque, and the hits' points. */
function textPlane(w, h, px) {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = Math.round((px * h) / w);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
  return { canvas, texture, mesh };
}

export class XRPlay {
  constructor(game) {
    this.game = game;
    const r = game.renderer;
    r.xr.enabled = true;
    this.rig = new THREE.Group(); // (at the player's place, turned to their yaw; the camera in it)
    game.scene.add(this.rig);
    this.rig.add(game.camera);
    this.session = null;
    this.raycaster = new THREE.Raycaster();
    const factory = new XRControllerModelFactory();
    const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    this.hands = [0, 1].map((i) => {
      const ray = r.xr.getController(i);
      const grip = r.xr.getControllerGrip(i);
      const model = factory.createControllerModel(grip);
      grip.add(model);
      const line = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: '#c8ccd4', transparent: true, opacity: 0.8, toneMapped: false }));
      line.visible = false;
      ray.add(line);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
      dot.visible = false;
      this.rig.add(ray, grip, dot);
      const hand = { i, ray, grip, model, line, dot, source: null, side: null, buttons: [], stickTurned: false, hover: null, drag: null, grab: null };
      ray.addEventListener('connected', (e) => {
        hand.source = e.data;
        hand.side = e.data.handedness;
      });
      ray.addEventListener('disconnected', () => {
        hand.source = null;
        hand.side = null;
      });
      ray.addEventListener('selectstart', () => this.onPress(hand));
      ray.addEventListener('selectend', () => this.onRelease(hand));
      ray.addEventListener('squeezestart', () => this.onGrab(hand));
      ray.addEventListener('squeezeend', () => this.onLetGo(hand));
      return hand;
    });

    // the panels: Options, and a card (the result)
    this.menu = { panel: new XRPanel(), anchor: new THREE.Group(), onSelect: null, placed: false };
    this.card = { panel: new XRPanel(), anchor: new THREE.Group(), onSelect: null, placed: false };
    for (const p of [this.menu, this.card]) {
      p.anchor.add(p.panel.group);
      p.anchor.visible = false;
      this.rig.add(p.anchor);
    }
    // the View panel: beneath Options, on its anchor (it goes where Options goes)
    this.view = { panel: new XRPanel(), anchor: this.menu.anchor, onSelect: null };
    this.menu.anchor.add(this.view.panel.group);
    // Performance: at Options' right edge till a grip carries it off (`moved`); left open, it stays as Options closes
    this.perf = { panel: new XRPanel(), anchor: new THREE.Group(), onSelect: null, placed: false, moved: false };
    this.perf.anchor.add(this.perf.panel.group);
    this.perf.anchor.visible = false;
    this.rig.add(this.perf.anchor);
    this.textScale = 1;

    // the label in front of the chest: the round's clock and score
    this.plaque = textPlane(0.234, 0.075, 600);
    this.plaque.mesh.visible = false;
    this.rig.add(this.plaque.mesh);
    this.plaqueText = '';
    this.labelYaw = null;
    this.humAt = 0;
    // the points won, floating up over the hits
    this.popups = new Map();

    this.draw = { holding: false, hand: null, pull: 0, metres: 0, full: false };

    // Movement: Teleport: the arc from the left hand, and the ring where it lands
    const arcGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(TELEPORT_POINTS * 3), 3));
    this.arc = new THREE.Line(arcGeo, new THREE.LineDashedMaterial({ color: '#5aa0ff', dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.9, toneMapped: false }));
    this.arc.frustumCulled = false;
    this.landing = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.36, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#5aa0ff', transparent: true, opacity: 0.85, toneMapped: false, side: THREE.DoubleSide }),
    );
    this.arc.visible = this.landing.visible = false;
    game.scene.add(this.arc, this.landing);
    this.teleport = null; // while aiming: { x, z } where it would land
    this.running = false; // L3 pressed in (Movement: Smooth), till the stick lets go
  }

  get presenting() {
    return this.game.renderer.xr.isPresenting;
  }

  /** The hand holding the bow, and the drawing one (by Handedness), each or null. */
  roles() {
    const bowSide = this.game.settings.handedness === 'left' ? 'right' : 'left';
    const bow = this.hands.find((h) => h.side === bowSide && h.source) ?? null;
    const draw = this.hands.find((h) => h.side && h.side !== bowSide && h.source) ?? null;
    return { bow, draw };
  }

  async enter(resolution) {
    if (this.presenting || !navigator.xr) return;
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
    const r = this.game.renderer;
    r.xr.setReferenceSpaceType('local-floor');
    r.xr.setFramebufferScaleFactor(resolution);
    await r.xr.setSession(session);
    this.session = session;
    session.addEventListener('selectstart', wakeSound);
    session.addEventListener('squeezestart', wakeSound);
    session.addEventListener('end', () => this.stopped(), { once: true });
    this.started();
    return session;
  }

  exit() {
    this.session?.end().catch(() => {});
  }

  started() {
    const g = this.game;
    g.renderer.autoClear = true; // (one pass a frame in XR; windowed, the bow's drawn over a cleared depth)
    // the bow off the view's scene, into the world (placed in the bow hand each frame)
    g.scene.add(g.bow.group);
    this.plaque.mesh.visible = true;
    this.labelYaw = null;
    g.letDown();
    this.draw.holding = false;
    this.menu.placed = this.card.placed = this.perf.placed = this.perf.moved = false;
    const p = g.player;
    this.rig.position.set(p.pos.x, p.pos.y, p.pos.z);
    this.rig.rotation.set(0, p.yaw, 0);
    g.applyHandedness();
    g.schedule();
    g.emit('xrStart');
  }

  stopped() {
    const g = this.game;
    this.session = null;
    g.renderer.autoClear = false;
    // the bow back in the view's scene, in front of the camera
    this.plaque.mesh.visible = false;
    this.hideTeleport();
    g.holder.add(g.bow.group);
    g.bow.group.position.set(0, 0, 0);
    g.bow.group.quaternion.identity();
    this.creakStop();
    this.draw.holding = false;
    for (const h of this.hands) {
      h.line.visible = h.dot.visible = false;
      h.drag = null;
      h.grab = null;
    }
    for (const sprite of this.popups.values()) this.disposePopup(sprite);
    this.popups.clear();
    this.menu.anchor.visible = this.card.anchor.visible = this.perf.anchor.visible = false;
    // the player where the head was, facing as it faced
    const head = g.camera.getWorldPosition(_v);
    const dir = g.camera.getWorldDirection(_w);
    g.player.pos.set(head.x, this.rig.position.y, head.z);
    g.player.yaw = Math.atan2(-dir.x, -dir.z);
    g.player.pitch = 0;
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    g.camera.position.set(0, 0, 0);
    g.camera.quaternion.identity();
    g.applyHandedness();
    g.schedule();
    g.resize();
    g.emit('xrEnd');
  }

  /** The panels' models (menu.js panel shapes, or null to hide), their press handlers, the text size. */
  setPanels({ menu, view, performance, card, onMenu, onCard, textSize }) {
    this.menu.onSelect = onMenu;
    this.view.onSelect = onMenu;
    this.perf.onSelect = onMenu;
    this.card.onSelect = onCard;
    this.view.panel.setModel(menu ? view ?? null : null);
    this.textScale = textSize ?? 1;
    for (const [p, model] of [
      [this.menu, menu],
      [this.card, card],
      [this.perf, performance],
    ]) {
      p.panel.setModel(model);
      if (!model) {
        p.anchor.visible = false;
        p.placed = false;
        for (const h of this.hands) if (h.grab?.p === p) h.grab = null;
      } else if (this.presenting) p.anchor.visible = true;
      p.anchor.scale.setScalar(this.textScale);
    }
    if (!performance?.open) this.perf.moved = false; // (closed: back beside Options)
  }

  /** A panel where the eyes look: before them, at their height, facing them. */
  place(p) {
    const cam = this.game.camera;
    const head = cam.position; // (in the rig)
    const dir = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    p.anchor.position.copy(head).addScaledVector(dir, MENU_DISTANCE);
    p.anchor.position.y = head.y - 0.05;
    p.anchor.lookAt(_w.copy(head).applyMatrix4(this.rig.matrixWorld));
    p.placed = true;
  }

  /** The panel's group, placed at its top-left corner a little up and left of the anchor, so it's centred. */
  centre(p) {
    const { w, h } = p.panel.size;
    p.panel.group.position.set(-w / 2, PANEL_TOP, 0);
    // (the View panel beneath Options, their left edges in line, as the windowed panels stack)
    if (p === this.menu) this.view.panel.group.position.set(-w / 2, PANEL_TOP - h - VIEW_GAP, 0);
  }

  /** Performance: its left edge along Options' right one, turned in toward the eyes; Options closed, where it stood (or, never placed, off to the right). */
  placePerf() {
    const p = this.perf;
    if (!p.panel.model) return;
    p.anchor.visible = true;
    if (p.moved || (p.placed && !this.menu.panel.model)) return;
    const beside = this.menu.panel.model ? this.menu : null;
    if (!beside) this.place(p);
    const a = (beside ?? p).anchor;
    a.updateMatrix();
    _m.makeRotationY(PERF_TURN).setPosition(beside ? beside.panel.size.w / 2 + PERF_GAP : PERF_ASIDE, PANEL_TOP, 0);
    _m.premultiply(a.matrix).decompose(p.anchor.position, p.anchor.quaternion, _w);
    p.placed = true;
  }

  // --- each frame ---

  /** The frame's XR part (before the world updates): the sticks, the panels' rays, the bow. */
  update(dt, active, canShoot) {
    const g = this.game;
    this.rig.updateMatrixWorld(true);
    for (const p of [this.menu, this.card]) {
      if (!p.panel.model) continue;
      if (!p.placed) this.place(p);
      this.centre(p);
      p.anchor.visible = true;
    }
    this.placePerf();
    this.perf.panel.ease(dt);
    this.holdPanels(dt);
    this.pointPanels();
    this.readButtons();
    if (active) this.move(dt);
    this.holdBow(dt, active && canShoot);
    this.updatePlaque();
    this.placeLabel(dt);
    this.updatePopups(dt);
  }

  /** Each hand's ray against the visible panels: what it points at (lit), a slider dragged, the stick scrolling. */
  pointPanels() {
    const panels = [this.menu, this.view, this.card, this.perf].filter((p) => p.anchor.visible && p.panel.model);
    const any = panels.length > 0;
    const aimed = panels.some((p) => p !== this.perf); // (Performance alone: a ray only while it's on it)
    const hovered = new Map();
    for (const h of this.hands) {
      h.hover = null;
      const tracked = h.source?.targetRayMode === 'tracked-pointer';
      if (!tracked || !any || (this.draw.holding && h === this.draw.hand)) {
        h.line.visible = h.dot.visible = false;
        continue;
      }
      const origin = h.ray.getWorldPosition(_v);
      const dir = _w.set(0, 0, -1).applyQuaternion(h.ray.getWorldQuaternion(_q)).normalize();
      this.raycaster.set(origin, dir);
      // a slider held: followed along the panel's plane, on it or off
      if (h.drag) {
        const { p, id } = h.drag;
        _plane.setFromNormalAndCoplanarPoint(_v.set(0, 0, 1).transformDirection(p.panel.mesh.matrixWorld), p.panel.mesh.getWorldPosition(new THREE.Vector3()));
        const at = this.raycaster.ray.intersectPlane(_plane, new THREE.Vector3());
        if (at) {
          const key = p.panel.slideAt(id, p.panel.canvasPoint(at).x);
          if (key && key !== h.drag.last) {
            h.drag.last = key;
            p.onSelect?.(key);
          }
        }
      }
      let best = null;
      for (const p of panels) {
        const hit = this.raycaster.intersectObject(p.panel.mesh, false)[0];
        if (hit && (!best || hit.distance < best.hit.distance)) best = { p, hit };
      }
      h.line.visible = aimed || Boolean(best);
      if (best) {
        const key = best.p.panel.pick(best.p.panel.canvasPoint(best.hit.point));
        h.hover = { p: best.p, key, point: best.hit.point.clone() };
        h.line.scale.z = best.hit.distance / this.rig.scale.z;
        h.dot.visible = true;
        h.dot.position.copy(this.rig.worldToLocal(best.hit.point.clone()));
        if (key) hovered.set(best.p, parseSlide(key)?.id ?? key);
      } else {
        h.line.scale.z = RAY_LENGTH;
        h.dot.visible = false;
      }
      // its stick scrolls the panel it points at (not while its grip holds one: then it pushes and rolls that)
      const axes = h.source?.gamepad?.axes ?? [];
      const sy = axes[3] ?? 0;
      if (best && !h.grab && Math.abs(sy) > 0.2) best.p.panel.scrollBy(sy * 14);
    }
    for (const p of panels) p.panel.setHover(hovered.get(p) ?? null);
  }

  /** Whether `hand` is the drawing hand, at the string (its press nocks, not a panel's, and closes Options). */
  atString(hand) {
    const { draw, bow } = this.roles();
    if (hand !== draw || !bow || !this.game.bow.group.visible) return false;
    const at = hand.grip.getWorldPosition(new THREE.Vector3());
    return at.distanceTo(this.game.bow.nockWorld(new THREE.Vector3())) < NOCK_REACH;
  }

  onPress(hand) {
    wakeSound();
    if (this.atString(hand)) return;
    const h = hand.hover;
    if (!h?.key) return;
    const { p, key } = h;
    this.buzz(hand, 0.3, 25);
    if (p.panel.pressScroll(key, p.panel.canvasPoint(h.point).y)) return;
    const slide = parseSlide(key);
    if (slide) hand.drag = { p, id: slide.id, last: key };
    p.onSelect?.(key);
  }

  onRelease(hand) {
    if (!hand.drag) return;
    const { p, id } = hand.drag;
    hand.drag = null;
    p.onSelect?.(slideEndId(id));
  }

  /** A grip pointed at a panel takes it (the View panel: Options with it), to follow that hand. */
  onGrab(hand) {
    if (this.atString(hand)) return;
    wakeSound();
    const p = hand.hover?.p;
    if (!p || hand.grab || (this.draw.holding && hand === this.draw.hand)) return;
    const target = p === this.view ? this.menu : p;
    for (const h of this.hands) if (h.grab?.p === target) h.grab = null; // (out of the other hand)
    hand.ray.updateMatrix();
    target.anchor.updateMatrix();
    // where the panel is in the hand's pointing frame (both in the rig)
    hand.grab = { p: target, offset: new THREE.Matrix4().copy(hand.ray.matrix).invert().multiply(target.anchor.matrix) };
    target.placed = true;
    if (target === this.perf) target.moved = true;
    this.buzz(hand, 0.6, 50);
  }

  onLetGo(hand) {
    hand.grab = null;
  }

  /** The panels held by a grip: each follows its hand, the hand's stick pushing, reeling and rolling it. */
  holdPanels(dt) {
    const step = Math.min(dt, 0.1);
    for (const h of this.hands) {
      const g = h.grab;
      if (!g) continue;
      if (!h.source || !g.p.panel.model) {
        h.grab = null;
        continue;
      }
      const [, , sx = 0, sy = 0] = h.source.gamepad?.axes ?? [];
      // up pushes it away along the ray (-z in the hand's frame), down reels it in, faster the farther it is
      if (Math.abs(sy) > STICK_DEADZONE) {
        const dist = _v.setFromMatrixPosition(g.offset).length();
        const push = Math.max(-sy * PUSH_RATE * Math.max(dist, PUSH_MIN) * step, Math.min(0, REEL_MIN - dist));
        g.offset.premultiply(_m.makeTranslation(0, 0, -push));
      }
      // left / right rolls it about the ray (right: clockwise, looking along it)
      if (Math.abs(sx) > STICK_DEADZONE) g.offset.premultiply(_m.makeRotationZ(-sx * ROLL_RATE * step));
      h.ray.updateMatrix();
      const a = g.p.anchor;
      _m.multiplyMatrices(h.ray.matrix, g.offset).decompose(a.position, a.quaternion, _w);
    }
  }

  /** B or Y: Options, opened or closed (App hears it as 'xrMenu'). */
  readButtons() {
    for (const h of this.hands) {
      const b = h.source?.gamepad?.buttons ?? [];
      const now = b.map((x) => x?.pressed);
      if (now[5] && !h.buttons[5]) this.game.emit('xrMenu');
      if (now[3] && !h.buttons[3] && h.side === 'left') this.running = true;
      h.buttons = now;
    }
  }

  /** Whether `h`'s stick is a panel's: pointing at one, or holding one (pointing at Performance leaves it yours). */
  onPanel(h) {
    return Boolean(h.grab || (h.hover && h.hover.p !== this.perf));
  }

  /**
   * The sticks (not one pointing at a panel). The left: Movement: Smooth walks where the head faces
   * (L3 pressed in: runs, till the stick lets go); Teleport, pushed forward, throws an arc from
   * that hand, and let go jumps to where it lands (as far as one could walk straight there). The
   * right turns, about the head: Turning: Smooth steadily, Snap in steps.
   */
  move(dt) {
    const g = this.game;
    const p = g.player;
    const cam = g.camera;
    const left = this.hands.find((h) => h.side === 'left' && h.source);
    const right = this.hands.find((h) => h.side === 'right' && h.source);
    const stick = (h) => {
      if (!h || this.onPanel(h)) return [0, 0];
      const a = h.source.gamepad?.axes ?? [];
      return [a[2] ?? 0, a[3] ?? 0];
    };
    // where the head is (the bounds hold it), and the way it faces
    const head = cam.getWorldPosition(new THREE.Vector3());
    const off = _v.copy(head).sub(this.rig.position);
    off.y = 0;
    p.pos.set(head.x, this.rig.position.y, head.z);
    const dir = cam.getWorldDirection(_w);
    const yaw = Math.atan2(-dir.x, -dir.z);
    const [mx, my] = stick(left);
    const dead = (v) => (Math.abs(v) < 0.15 ? 0 : v);
    if (g.settings.movement === 'teleport') {
      this.running = false;
      if (!this.teleport && my < -0.6 && Math.abs(mx) < 0.6) this.teleport = { x: p.pos.x, z: p.pos.z };
      if (this.teleport) {
        if (!left || this.onPanel(left)) this.hideTeleport();
        else if (Math.hypot(mx, my) < 0.3) {
          p.pos.x = this.teleport.x;
          p.pos.z = this.teleport.z;
          this.hideTeleport();
        } else this.aimTeleport(left);
      }
    } else {
      this.hideTeleport();
      const x = dead(mx);
      const y = -dead(my);
      if (!x && !y) this.running = false;
      g.walk({ move: { x, y }, run: this.running }, dt, yaw);
    }
    this.rig.position.set(p.pos.x - off.x, p.pos.y, p.pos.z - off.z);
    // the turn, about the head
    const [tx] = stick(right);
    let turn = 0;
    if (g.settings.turning === 'snap') {
      if (Math.abs(tx) > 0.7 && !right.stickTurned) {
        right.stickTurned = true;
        turn = (tx > 0 ? -SNAP_TURN : SNAP_TURN) * DEG;
      } else if (right && Math.abs(tx) < 0.3) right.stickTurned = false;
    } else if (Math.abs(tx) > 0.15) {
      const t = (Math.abs(tx) - 0.15) / 0.85;
      turn = -Math.sign(tx) * t * t * SMOOTH_TURN * DEG * dt;
    }
    if (turn) {
      // (about where the head is now, after this frame's walk)
      this.rig.updateMatrixWorld(true);
      const before = this.rig.localToWorld(cam.position.clone());
      p.yaw += turn;
      this.rig.rotation.y = p.yaw;
      this.rig.updateMatrixWorld(true);
      const after = this.rig.localToWorld(cam.position.clone());
      this.rig.position.x += before.x - after.x;
      this.rig.position.z += before.z - after.z;
    }
    this.rig.updateMatrixWorld(true);
  }

  /** Movement: Teleport: the arc from hand `h`'s ray to the ground, and where one would land (walked straight there, so not through a wall). */
  aimTeleport(h) {
    const g = this.game;
    const p = g.player;
    const floor = this.rig.position.y;
    h.ray.updateWorldMatrix(true, false);
    const from = new THREE.Vector3().setFromMatrixPosition(h.ray.matrixWorld);
    const v = new THREE.Vector3(0, 0, -1).transformDirection(h.ray.matrixWorld).multiplyScalar(TELEPORT_SPEED);
    // the flight time to the floor: from + v t - g t²/2 = floor
    const dy = from.y - floor;
    const T = (v.y + Math.sqrt(Math.max(0, v.y * v.y + 2 * TELEPORT_GRAVITY * dy))) / TELEPORT_GRAVITY;
    let end = new THREE.Vector3(from.x + v.x * T, floor, from.z + v.z * T);
    // no farther than the reach
    const dx = end.x - p.pos.x;
    const dz = end.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    const scale = d > TELEPORT_REACH ? TELEPORT_REACH / d : 1;
    // walk there in steps, stopped by what's in the way (walk() pushes out of it), then put back
    const start = p.pos.clone();
    const steps = Math.max(1, Math.ceil((d * scale) / 0.2));
    for (let i = 1; i <= steps; i++) {
      const x = start.x + (dx * scale * i) / steps;
      const z = start.z + (dz * scale * i) / steps;
      p.pos.x = x;
      p.pos.z = z;
      g.walk({ move: { x: 0, y: 0 } }, 0);
      if (Math.hypot(p.pos.x - x, p.pos.z - z) > 0.15) break; // blocked: as far as it goes
    }
    this.teleport = { x: p.pos.x, z: p.pos.z };
    p.pos.copy(start);
    // the arc's points (cut short where the reach stops it), ending on the ring
    const tEnd = T * scale;
    const pos = this.arc.geometry.attributes.position;
    for (let i = 0; i < TELEPORT_POINTS; i++) {
      const t = (tEnd * i) / (TELEPORT_POINTS - 1);
      let y = from.y + v.y * t - (TELEPORT_GRAVITY * t * t) / 2;
      if (i === TELEPORT_POINTS - 1) y = floor;
      pos.setXYZ(i, from.x + v.x * t, Math.max(floor, y), from.z + v.z * t);
    }
    pos.needsUpdate = true;
    this.arc.computeLineDistances();
    this.landing.position.set(this.teleport.x, floor + 0.01, this.teleport.z);
    this.arc.visible = this.landing.visible = true;
  }

  hideTeleport() {
    this.teleport = null;
    this.arc.visible = this.landing.visible = false;
  }

  /** The bow in its hand, pointing as that controller points, or, drawn, from the drawing hand through it; nocking, drawing, loosing. */
  holdBow(dt, canShoot) {
    const g = this.game;
    const bow = g.bow;
    const { bow: bowHand, draw: drawHand } = this.roles();
    for (const h of this.hands) h.model.visible = h !== bowHand; // (the bow stands for its controller)
    bow.group.visible = Boolean(bowHand);
    g.pathShot = null;
    if (!bowHand) return;
    const gripPos = bowHand.grip.getWorldPosition(new THREE.Vector3());
    const rayQ = bowHand.ray.getWorldQuaternion(new THREE.Quaternion());
    const d = this.draw;
    const drawPos = drawHand ? drawHand.grip.getWorldPosition(new THREE.Vector3()) : null;
    const holding = (h) => {
      const b = h?.source?.gamepad?.buttons ?? [];
      return Boolean(b[0]?.pressed || b[1]?.pressed);
    };
    // where the bow points: as its controller, or (drawn) from the drawing hand through the grip
    if (d.holding && drawPos) {
      const forward = _v.copy(gripPos).sub(drawPos).normalize();
      const up = _w.set(0, 1, 0).applyQuaternion(rayQ);
      up.addScaledVector(forward, -up.dot(forward)).normalize();
      const xAxis = new THREE.Vector3().crossVectors(up, forward.clone().negate()).normalize();
      _m.makeBasis(xAxis, up, forward.clone().negate());
      bow.group.quaternion.setFromRotationMatrix(_m);
    } else bow.group.quaternion.copy(rayQ);
    bow.group.position.copy(gripPos);
    bow.group.updateMatrixWorld(true);

    const b = g.bowState;
    const rest = bow.restWorld(new THREE.Vector3());
    if (!d.holding) {
      // nocking: the drawing hand at the string, its trigger or grip pressed
      const nockAt = bow.nockWorld(new THREE.Vector3());
      const pressed = holding(drawHand);
      const near = drawPos && drawPos.distanceTo(nockAt) < NOCK_REACH && !drawHand.grab;
      // grabbing the string with Options open (the game paused by it alone): Options closes, and the arrow's nocked as soon as play goes on
      if (pressed && !d.wasPressed && near && g.pausedBy.has('menu') && g.pausedBy.size === 1) {
        g.emit('xrMenu');
        d.resume = true;
      }
      if (!pressed) d.resume = false;
      if (pressed && (!d.wasPressed || d.resume) && near && canShoot && b.nock <= 0) {
        d.resume = false;
        d.holding = true;
        d.hand = drawHand;
        d.full = false;
        this.buzz(drawHand, 0.35, 30);
      }
      d.wasPressed = pressed;
      b.pull = 0;
      d.metres = 0;
    } else {
      const still = drawHand === d.hand && holding(drawHand) && canShoot;
      if (drawPos) {
        d.metres = Math.min(XR_FULL_DRAW + 0.1, Math.max(0, drawPos.distanceTo(rest) - BRACE));
        const pull = Math.min(1, d.metres / XR_FULL_DRAW);
        // the hum: both hands, growing with the tension (the drawing hand's the stronger)
        const now = performance.now();
        if (pull > 0.02 && now - this.humAt >= HUM_EVERY) {
          this.humAt = now;
          const tension = pull * pull;
          this.buzz(drawHand, 0.04 + 0.5 * tension, HUM_MS);
          this.buzz(bowHand, 0.02 + 0.3 * tension, HUM_MS);
        }
        if (pull >= 1 && !d.full) {
          d.full = true;
          this.buzz(drawHand, 0.4, 40);
          this.buzz(bowHand, 0.25, 40);
        } else if (pull < 0.95) d.full = false;
        b.pull = pull;
      }
      if (!g.creak && b.pull > 0) g.creak = startCreak();
      g.creak?.set(b.pull, still);
      if (!still) {
        d.holding = false;
        d.wasPressed = holding(drawHand);
        if (b.pull >= g.minPull && canShoot && drawPos) {
          const dir = rest.clone().sub(drawPos).normalize();
          g.looseXR(rest.clone().addScaledVector(dir, 0.05), dir, b.pull);
          this.buzz(drawHand, 0.5, 40);
          this.buzz(bowHand, 0.8, 70);
        }
        b.pull = 0;
        d.metres = 0;
        this.creakStop();
      }
    }
    // Show Arrow Path: where it would fly, loosed now
    if (d.holding && drawPos && b.pull > 0) {
      const dir = rest.clone().sub(drawPos).normalize();
      g.pathShot = { from: rest.clone().addScaledVector(dir, 0.05), dir, pull: b.pull };
    } else g.pathShot = null;
    b.raise = d.holding ? 1 : 0; // (drawn: walking slows)
    b.nock = Math.max(0, b.nock - dt);
    b.kick = Math.max(0, b.kick - dt * 6);
    bow.update(1, b.pull, b.nock <= 0 && g.round.phase !== 'done', b.kick, { xr: true, drawMetres: d.holding ? d.metres + BRACE : null });
  }

  creakStop() {
    this.game.creak?.stop();
    this.game.creak = null;
  }

  /** A pulse on `hand`'s controller, scaled by Vibration. */
  buzz(hand, strength, ms) {
    const k = this.game.settings.vibration ?? 1;
    const act = hand?.source?.gamepad?.hapticActuators?.[0];
    if (act && k > 0) act.pulse?.(Math.min(1, strength * k), ms)?.catch?.(() => {});
  }

  /** A hit buzzes the bow hand. */
  buzzHit() {
    this.buzz(this.roles().bow, 0.35, 60);
  }

  /** The label low in front of the chest, swinging round after the way the head faces, tipped up at the eyes. */
  placeLabel(dt) {
    const cam = this.game.camera;
    const head = cam.position; // (in the rig)
    const dir = _v.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const yaw = Math.atan2(-dir.x, -dir.z);
    if (this.labelYaw == null) this.labelYaw = yaw;
    else {
      const turn = Math.atan2(Math.sin(yaw - this.labelYaw), Math.cos(yaw - this.labelYaw));
      this.labelYaw += turn * Math.min(1, dt * LABEL_FOLLOW);
    }
    const mesh = this.plaque.mesh;
    mesh.position.set(head.x - Math.sin(this.labelYaw) * LABEL_AHEAD, head.y - LABEL_DOWN, head.z - Math.cos(this.labelYaw) * LABEL_AHEAD);
    mesh.lookAt(_w.copy(head).applyMatrix4(this.rig.matrixWorld));
  }

  /** The Header Label in XR (headerLabel.js): the View Mode's and the input's icons, then the clock and score (a round), the countdown, or Practice. */
  updatePlaque() {
    const g = this.game;
    const r = g.round;
    const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const lines =
      r.phase === 'countdown'
        ? [`${Math.ceil(r.countdown)}`, g.course.name]
        : r.phase === 'playing'
          ? [`${clock(Math.ceil(r.time))}   ${r.score} pts`, `${r.hits} / ${g.world.targets.length} targets · ${r.arrows} arrows`]
          : r.phase === 'practice'
            ? ['Practice']
            : [g.course.name, `${r.score} pts`];
    const icons = headerIcons({ view: 'vr', input: getLastInput() }); // (in XR: Gyro Turning and the head's are windowed only)
    const text = ui.id + icons.join() + '|' + lines.join('|') + (r.phase === 'playing' && r.time <= 10 ? '!' : '');
    if (text === this.plaqueText) return;
    this.plaqueText = text;
    const low = r.phase === 'playing' && r.time <= 10;
    drawHeaderLabel(this.plaque.canvas, { icons, lines, color: low ? ui.warn : ui.text, mainPx: r.phase === 'countdown' ? 96 : 64 }, () => (this.plaqueText = '')); // (an icon loaded: drawn again)
    this.plaque.texture.needsUpdate = true;
  }

  /** The game's popups (the points won) as planes facing the head, rising and fading. */
  updatePopups() {
    const g = this.game;
    const head = g.camera.getWorldPosition(new THREE.Vector3());
    for (const [popup, sprite] of this.popups) {
      if (!g.popups.includes(popup)) {
        this.disposePopup(sprite);
        this.popups.delete(popup);
      }
    }
    for (const popup of g.popups) {
      let sprite = this.popups.get(popup);
      if (!sprite) {
        sprite = textPlane(1, 0.4, 512);
        const ctx = sprite.canvas.getContext('2d');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillStyle = popup.colour;
        ctx.font = '800 96px system-ui, sans-serif';
        ctx.strokeText(popup.text, 256, popup.sub ? 80 : 102);
        ctx.fillText(popup.text, 256, popup.sub ? 80 : 102);
        if (popup.sub) {
          ctx.font = '600 56px system-ui, sans-serif';
          ctx.strokeText(popup.sub, 256, 165);
          ctx.fillText(popup.sub, 256, 165);
        }
        sprite.texture.needsUpdate = true;
        g.scene.add(sprite.mesh);
        this.popups.set(popup, sprite);
      }
      const k = popup.age / 1.6;
      const dist = head.distanceTo(popup.at);
      sprite.mesh.position.copy(popup.at).addScaledVector(_v.set(0, 1, 0), dist * 0.04 * k);
      sprite.mesh.scale.setScalar(Math.max(0.6, dist * 0.06));
      sprite.mesh.lookAt(head);
      sprite.mesh.material.opacity = 1 - k * k;
    }
  }

  disposePopup(sprite) {
    sprite.mesh.removeFromParent();
    sprite.mesh.geometry.dispose();
    sprite.mesh.material.dispose();
    sprite.texture.dispose();
  }
}
