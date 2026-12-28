// The bow in your hands (drawn over the world, in the camera's frame): a recurve, its limbs
// bending and its string coming back as it's pulled, an arrow on it when one's nocked. Lowered
// (at rest), it's held low and to the left, pointing down; raised, upright and ahead, a little
// canted, the arrow along the line of sight. In XR (xr.js) it's held in the hand instead: its grip
// at the group's origin, the string drawn back as far as the drawing hand is.

import * as THREE from 'three';

export const ARROW_LENGTH = 0.72;
const DRAW_LENGTH = 0.36; // m the string comes back at full draw (as seen: the anchor's below and beside the eye)

const riserMat = new THREE.MeshStandardMaterial({ color: '#3b2a1c', roughness: 0.55, metalness: 0.1 });
const limbMat = new THREE.MeshStandardMaterial({ color: '#1f1f24', roughness: 0.35, metalness: 0.2 });
const gripMat = new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.9 });

/** An arrow, its tip at the origin, its shaft along +z (the way it points: -z). */
const SHAFT_RADIUS = 0.0058; // (a little thicker than a real one's ~4 mm, to be seen)
const VANE_LENGTH = 0.075;

/**
 * One vane's shape, in the plane through the shaft: x along the shaft (its front, toward the head,
 * at -x), y out from it. Low at the front, rising in a curve to its full height near the back.
 */
function vaneGeometry() {
  const l = VANE_LENGTH / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-l, 0);
  shape.lineTo(l, 0);
  shape.lineTo(l, 0.011);
  shape.quadraticCurveTo(l - 0.012, 0.018, -l + 0.02, 0.009);
  shape.quadraticCurveTo(-l + 0.006, 0.004, -l, 0);
  const geo = new THREE.ShapeGeometry(shape, 6);
  geo.rotateY(-Math.PI / 2); // (x along the shaft, +z: the front toward the head at -z)
  geo.translate(0, SHAFT_RADIUS * 0.8, 0); // (its root on the shaft)
  return geo;
}

export function makeArrowMesh() {
  const arrow = new THREE.Group();
  // (from in the head to half way into the nock: ending flush with it, their two ends would flicker through each other)
  const [front, back] = [0.04, ARROW_LENGTH - 0.008];
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(SHAFT_RADIUS, SHAFT_RADIUS, back - front, 8), new THREE.MeshStandardMaterial({ color: '#d9d2c3', roughness: 0.6 }));
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = (front + back) / 2;
  arrow.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(SHAFT_RADIUS + 0.0022, 0.045, 8), new THREE.MeshStandardMaterial({ color: '#9aa1a8', metalness: 0.8, roughness: 0.3 }));
  head.rotation.x = -Math.PI / 2;
  head.position.z = 0.0225;
  arrow.add(head);
  // three vanes, 120° apart around the shaft (the cock vane coloured), each standing straight out from it
  const vaneGeo = vaneGeometry();
  const colours = ['#ff7a66', '#f4f3ee', '#f4f3ee'];
  for (let i = 0; i < 3; i++) {
    const vane = new THREE.Mesh(vaneGeo, new THREE.MeshStandardMaterial({ color: colours[i], side: THREE.DoubleSide, roughness: 0.8 }));
    vane.rotation.z = (i * Math.PI * 2) / 3; // (about the shaft alone)
    vane.position.z = ARROW_LENGTH - 0.025 - VANE_LENGTH / 2;
    arrow.add(vane);
  }
  const nock = new THREE.Mesh(new THREE.CylinderGeometry(SHAFT_RADIUS + 0.0012, SHAFT_RADIUS + 0.0012, 0.016, 8), new THREE.MeshStandardMaterial({ color: '#ff7a66' }));
  nock.rotation.x = Math.PI / 2;
  nock.position.z = ARROW_LENGTH - 0.008;
  arrow.add(nock);
  arrow.traverse((o) => (o.castShadow = true));
  return arrow;
}

/** A limb from the riser's end to its tip, bent by `pull` (0..1); `sign` +1 the upper, -1 the lower. */
function limbCurve(sign, pull) {
  const tipY = sign * (0.64 - 0.035 * pull);
  const tipZ = 0.035 + 0.1 * pull;
  return new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, sign * 0.13, 0),
    new THREE.Vector3(0, sign * 0.34, -0.07 + 0.03 * pull),
    new THREE.Vector3(0, sign * 0.56, -0.03 + 0.06 * pull),
    new THREE.Vector3(0, tipY, tipZ),
  );
}

export class Bow {
  constructor() {
    this.group = new THREE.Group(); // (placed in the camera's frame each frame)
    this.bow = new THREE.Group();
    this.group.add(this.bow);
    const riser = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.045), riserMat);
    this.bow.add(riser);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, 0.11, 10), gripMat);
    grip.position.set(0, -0.035, 0.012);
    this.bow.add(grip);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.008, 0.03), riserMat);
    shelf.position.set(0.018, 0.022, 0);
    this.bow.add(shelf);
    this.limbs = [1, -1].map((sign) => {
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(limbCurve(sign, 0), 16, 0.012, 6), limbMat);
      this.bow.add(mesh);
      return { sign, mesh };
    });
    this.string = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#f1eee4' }));
    this.bow.add(this.string);
    this.arrow = makeArrowMesh();
    this.arrow.traverse((o) => (o.castShadow = false));
    this.bow.add(this.arrow);
    this.lastPull = -1;
    this.lastNockZ = -1;
    this.lowered = { pos: new THREE.Vector3(-0.36, -0.62, -0.62), rot: new THREE.Euler(-0.35, 0.15, 1.0) };
    this.raised = { pos: new THREE.Vector3(-0.115, -0.085, -0.8), rot: new THREE.Euler(0, 0, 0.1) };
    this.update(0, 0, true);
  }

  /**
   * `raise`: 0 (lowered) to 1 (up); `pull`: 0 to 1; `nocked`: an arrow on the string. `opts`: { xr
   * (held in the hand: the grip at the origin), drawMetres (the string this far back from the arrow's
   * rest, as the drawing hand is; else as `pull` says) }. It just poses the meshes.
   */
  update(raise, pull, nocked, kick = 0, opts = {}) {
    if (opts.xr) {
      this.bow.position.set(0, 0.035, -0.012 + kick * 0.05);
      this.bow.rotation.set(-kick * 0.15, 0, 0);
    } else {
      const e = raise * raise * (3 - 2 * raise);
      this.bow.position.lerpVectors(this.lowered.pos, this.raised.pos, e);
      this.bow.position.z += kick * 0.05;
      const a = this.lowered.rot;
      const b = this.raised.rot;
      this.bow.rotation.set(a.x + (b.x - a.x) * e - kick * 0.15, a.y + (b.y - a.y) * e, a.z + (b.z - a.z) * e);
    }
    const topZ = limbCurve(1, pull).v3.z;
    const nockZ = opts.drawMetres != null ? Math.max(topZ, opts.drawMetres) : topZ + pull * DRAW_LENGTH;
    if (Math.abs(pull - this.lastPull) > 1e-3 || Math.abs(nockZ - this.lastNockZ) > 1e-3) {
      if (Math.abs(pull - this.lastPull) > 1e-3) {
        for (const limb of this.limbs) {
          limb.mesh.geometry.dispose();
          limb.mesh.geometry = new THREE.TubeGeometry(limbCurve(limb.sign, pull), 16, 0.012, 6);
        }
      }
      this.lastPull = pull;
      this.lastNockZ = nockZ;
      const top = limbCurve(1, pull).v3;
      const bottom = limbCurve(-1, pull).v3;
      const pos = this.string.geometry.attributes.position;
      pos.setXYZ(0, top.x, top.y, top.z);
      pos.setXYZ(1, 0.012, 0.022, nockZ - 0.005); // (in the nock, not flush with its end)
      pos.setXYZ(2, bottom.x, bottom.y, bottom.z);
      pos.needsUpdate = true;
      this.string.geometry.computeBoundingSphere();
      this.arrow.position.set(0.012, 0.022, nockZ - ARROW_LENGTH);
    }
    this.arrow.visible = nocked;
  }

  /** The arrow's rest (where it leaves the bow), in the world. */
  restWorld(v) {
    return this.bow.localToWorld(v.set(0.012, 0.022, 0));
  }

  /** The string's middle at rest (where it's nocked), in the world. */
  nockWorld(v) {
    return this.bow.localToWorld(v.set(0.012, 0.022, limbCurve(1, 0).v3.z));
  }
}
