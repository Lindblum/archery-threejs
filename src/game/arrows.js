// Arrows in flight: each falls under gravity, turned along its flight, and is checked each frame
// along the stretch it travelled against the targets' faces and bosses, the trees, the walls
// (hedges, stone, the tower's deck), the hay bales, the earth banks and the ground. Where it strikes it sticks, its tip sunk in (in a target, it moves with it), and
// stays for the rest of the round: arrows are only gathered up when a new round starts.

import * as THREE from 'three';
import { makeArrowMesh } from './bow.js';
import { BOSS_RADIUS, FACE_HEIGHT } from './course.js';

export const GRAVITY = 9.81;
const SINK = 0.12; // m an arrow's tip goes in
const STAND_REACH = 0.045; // m from a stand's rod's middle an arrow strikes it (half its width, and the shaft's)

/**
 * Where along a → b (0..1) it passes within `reach` of the rod c → d, or null: the closest
 * approach of the two segments (near enough, for a rod as thin as a stand's leg).
 */
function rodHit(a0, a1, c0, c1, reach) {
  const u = a1.clone().sub(a0);
  const v = c1.clone().sub(c0);
  const w = a0.clone().sub(c0);
  const A = u.dot(u);
  const B = u.dot(v);
  const C = v.dot(v);
  const D = u.dot(w);
  const E = v.dot(w);
  const den = A * C - B * B;
  let t = den > 1e-9 ? (B * E - C * D) / den : 0;
  t = Math.min(1, Math.max(0, t));
  let k = C > 1e-9 ? (B * t + E) / C : 0;
  k = Math.min(1, Math.max(0, k));
  t = A > 1e-9 ? Math.min(1, Math.max(0, (B * k - D) / A)) : 0;
  const gap = a0.clone().addScaledVector(u, t).sub(c0.clone().addScaledVector(v, k)).length();
  return gap <= reach ? t : null;
}

const FORWARD = new THREE.Vector3(0, 0, -1);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const dir = new THREE.Vector3();


/** Where (0–1) the stretch l0→l1 first enters an upright cylinder about the origin (radius r, from
 * -half to half in y), or null; a stretch starting inside it doesn't count. */
function cylinderHit(l0, l1, r, half) {
  const inside = (p) => p.x * p.x + p.z * p.z <= r * r && Math.abs(p.y) <= half;
  if (inside(l0)) return null;
  let best = null;
  const dx = l1.x - l0.x;
  const dy = l1.y - l0.y;
  const dz = l1.z - l0.z;
  // the round side
  const qa = dx * dx + dz * dz;
  const qb = 2 * (l0.x * dx + l0.z * dz);
  const qc = l0.x * l0.x + l0.z * l0.z - r * r;
  const disc = qb * qb - 4 * qa * qc;
  if (qa > 1e-9 && qc > 0 && disc >= 0) {
    const t = (-qb - Math.sqrt(disc)) / (2 * qa);
    if (t >= 0 && t <= 1 && Math.abs(l0.y + dy * t) <= half) best = t;
  }
  // the ends
  for (const y of [-half, half]) {
    if (Math.abs(dy) < 1e-9 || (l0.y - y) * (l1.y - y) > 0) continue;
    const t = (y - l0.y) / dy;
    const x = l0.x + dx * t;
    const z = l0.z + dz * t;
    if (t >= 0 && t <= 1 && x * x + z * z <= r * r && (best === null || t < best)) best = t;
  }
  return best;
}

export class Arrows {
  constructor(scene) {
    this.scene = scene;
    this.list = []; // { mesh, pos, vel, launch, flying, age }
  }

  /** Looses an arrow from `pos` at `vel` (m/s). */
  fire(pos, vel) {
    const mesh = makeArrowMesh();
    this.scene.add(mesh);
    const arrow = { mesh, pos: pos.clone(), vel: vel.clone(), launch: pos.clone(), flying: true, age: 0 };
    this.orient(arrow);
    this.list.push(arrow);
    return arrow;
  }

  orient(arrow) {
    arrow.mesh.position.copy(arrow.pos);
    arrow.mesh.quaternion.setFromUnitVectors(FORWARD, dir.copy(arrow.vel).normalize());
  }

  remove(arrow) {
    arrow.mesh.removeFromParent();
    arrow.mesh.traverse((o) => o.geometry?.dispose());
    this.list.splice(this.list.indexOf(arrow), 1);
  }

  clear() {
    while (this.list.length) this.remove(this.list[0]);
  }

  /**
   * Moves the flying arrows on by `dt` s. `world`: { targets, trees }. `onHit(arrow, hit)` for each
   * that strikes: hit { kind: 'face' | 'boss' | 'wood' | 'stone' | 'hedge' | 'ground', target?, r? (m from the face's
   * middle), point, distance (m from where it was loosed) }.
   */
  update(dt, world, onHit) {
    for (const arrow of [...this.list]) {
      if (!arrow.flying) continue;
      arrow.age += dt;
      a.copy(arrow.pos);
      arrow.vel.y -= GRAVITY * dt;
      arrow.pos.addScaledVector(arrow.vel, dt);
      b.copy(arrow.pos);
      const hit = this.firstHit(a, b, world);
      if (hit) {
        arrow.pos.lerpVectors(a, b, hit.t);
        arrow.flying = false;
        this.orient(arrow); // (as it flew: in the ground too, at the angle it came down)
        arrow.mesh.position.addScaledVector(dir.copy(arrow.vel).normalize(), SINK);
        if (hit.target) hit.target.group.attach(arrow.mesh); // (rides along with a moving target)
        onHit(arrow, { ...hit, point: arrow.pos.clone(), distance: arrow.launch.distanceTo(arrow.pos) });
      } else this.orient(arrow); // (every arrow comes down: the ground goes on for ever)
    }
  }

  /** The first thing along a → b: { t (0..1 along it), kind, target?, r? }, or null. */
  firstHit(p0, p1, world) {
    let best = null;
    const take = (hit) => {
      if (hit && (!best || hit.t < best.t)) best = hit;
    };
    // the targets: the face's plane, crossed from in front
    for (const target of world.targets) {
      const l0 = target.group.worldToLocal(p0.clone());
      const l1 = target.group.worldToLocal(p1.clone());
      const z = target.faceZ;
      if (l0.z >= z && l1.z < z) {
        const t = (l0.z - z) / (l0.z - l1.z);
        const x = l0.x + (l1.x - l0.x) * t;
        const y = l0.y + (l1.y - l0.y) * t - FACE_HEIGHT;
        const r = Math.hypot(x, y);
        if (r <= BOSS_RADIUS) take({ t, kind: 'face', target, r });
      }
      // the boss's round side (struck from an angle, or coming down on its top)
      const half = (target.bossDepth ?? 0.38) / 2;
      const ox = l0.x;
      const oy = l0.y - FACE_HEIGHT;
      const dx = l1.x - l0.x;
      const dy = l1.y - l0.y;
      const qa = dx * dx + dy * dy;
      const qb = 2 * (ox * dx + oy * dy);
      const qc = ox * ox + oy * oy - BOSS_RADIUS * BOSS_RADIUS;
      const disc = qb * qb - 4 * qa * qc;
      if (qa > 1e-9 && qc > 0 && disc >= 0) {
        const t = (-qb - Math.sqrt(disc)) / (2 * qa);
        const zt = l0.z + (l1.z - l0.z) * t;
        if (t >= 0 && t <= 1 && Math.abs(zt) <= half) take({ t, kind: 'boss', target, r: BOSS_RADIUS });
      }
      // the stand: its legs and strut, as rods
      for (const [s0, s1] of target.stand ?? []) {
        const t = rodHit(l0, l1, s0, s1, STAND_REACH);
        if (t !== null) take({ t, kind: 'wood' });
      }
    }
    // the trees: a trunk, then a cone of branches, as upright cylinders
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    for (const tree of world.trees) {
      // (only the ones near the stretch)
      const minX = Math.min(p0.x, p1.x) - 3;
      const maxX = Math.max(p0.x, p1.x) + 3;
      if (tree.x < minX || tree.x > maxX) continue;
      const minZ = Math.min(p0.z, p1.z) - 3;
      const maxZ = Math.max(p0.z, p1.z) + 3;
      if (tree.z < minZ || tree.z > maxZ) continue;
      const len2 = dx * dx + dz * dz || 1e-9;
      const t = Math.min(1, Math.max(0, ((tree.x - p0.x) * dx + (tree.z - p0.z) * dz) / len2));
      const y = p0.y + (p1.y - p0.y) * t;
      if (y < 0 || y > tree.h) continue;
      const radius = y < tree.h * 0.22 ? 0.3 : tree.h * 0.22 * (1 - (y - tree.h * 0.22) / (tree.h * 0.78)) * 0.8;
      const d = Math.hypot(p0.x + dx * t - tree.x, p0.z + dz * t - tree.z);
      if (d < radius) take({ t, kind: 'wood' });
    }
    // the walls: boxes, entered along the stretch (the slab test)
    for (const w of world.walls ?? []) {
      let t0 = 0;
      let t1 = 1;
      for (const [o, d, lo, hi] of [
        [p0.x, p1.x - p0.x, w.x - w.w / 2, w.x + w.w / 2],
        [p0.y, p1.y - p0.y, w.y, w.y + w.h],
        [p0.z, p1.z - p0.z, w.z - w.d / 2, w.z + w.d / 2],
      ]) {
        if (Math.abs(d) < 1e-9) {
          if (o < lo || o > hi) t0 = 2;
          continue;
        }
        const ta = (lo - o) / d;
        const tb = (hi - o) / d;
        t0 = Math.max(t0, Math.min(ta, tb));
        t1 = Math.min(t1, Math.max(ta, tb));
      }
      if (t0 <= t1 && t0 <= 1) take({ t: t0, kind: w.kind });
    }
    // the hay bales: lying cylinders (radius 0.75, 1.3 long), struck on the round side or an end
    for (const bale of world.bales ?? []) {
      if (Math.min(p0.x, p1.x) > bale.x + 1.5 || Math.max(p0.x, p1.x) < bale.x - 1.5) continue;
      if (Math.min(p0.z, p1.z) > bale.z + 1.5 || Math.max(p0.z, p1.z) < bale.z - 1.5) continue;
      const l0 = p0.clone().applyMatrix4(bale.toLocal);
      const l1 = p1.clone().applyMatrix4(bale.toLocal);
      const t = cylinderHit(l0, l1, 0.75, 0.65);
      if (t !== null) take({ t, kind: 'straw' });
    }
    // the earth banks (half ellipsoids)
    for (const bank of world.banks ?? []) {
      const inBank = (p) => ((p.x - bank.x) / bank.rx) ** 2 + (p.y / bank.ry) ** 2 + ((p.z - bank.z) / bank.rz) ** 2 < 1;
      if (inBank(p0) || !inBank(p1)) continue;
      let lo = 0;
      let hi = 1;
      const m = new THREE.Vector3();
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (inBank(m.lerpVectors(p0, p1, mid))) hi = mid;
        else lo = mid;
      }
      take({ t: hi, kind: 'ground' });
    }
    // the ground
    if (p0.y > 0 && p1.y <= 0) take({ t: p0.y / (p0.y - p1.y), kind: 'ground' });
    if (best?.kind === 'face' && best.r > 0.61) best.kind = 'boss';
    return best;
  }
}
