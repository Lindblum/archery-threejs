// The courses: where the targets stand, where the player may walk, what's in the way, and how
// long a round lasts. The game starts in Practice (no clock, no score kept); Options → Game →
// Course picks one of the five courses for a round, each with its own leaderboard.
//
// Coordinates: metres, y up; the player starts at `start` looking toward -z (turned by `yaw`).
// A target's `at` is its foot; it faces `face` ([x, z], the start's place unless given), and if it
// moves, it swings `amp` m either way across its face every `period` s.
//
// What a course may have besides its targets:
//   bounds  where the player may walk: { minX, maxX, minZ, maxZ } (their middle kept 0.3 m inside)
//   lane    the mown range: its stripes, the shooting line and the distance signs, and white lines
//           round the shooting box behind it (the bounds), which the player can't step over
//   banks   earth banks behind the targets: [{ x, z, rx, ry, rz }] (half ellipsoids)
//   walls   boxes that stop the player and the arrows: [{ x, z, w (along x), d (along z), h, y (its foot), kind: 'hedge' | 'stone' | 'wood' }]
//   path    a trail through the woods: [[x, z], …], kept clear of trees; the player stays on it,
//           within its white edges (PATH_WIDTH wide)
//   tower   a raised deck the player stands on: { x, z, size, h }
//   trees   the woods: { count, minX, maxX, minZ, maxZ, keepOut(x, z) → true where none may stand }
//   bales   hay bales: [[x, z, turn]]

/** A target face: 122 cm across, ten rings, the X (inner ten) half a ring wide. */
export const FACE_RADIUS = 0.61;
export const RING = FACE_RADIUS / 10;
/** The straw boss behind the face: a hit here is no score. */
export const BOSS_RADIUS = 0.78;
/** The face's middle, above the target's foot. */
export const FACE_HEIGHT = 1.3;

export const COUNTDOWN_SECONDS = 3;
/** A trail's width, between its white edges (m). */
export const PATH_WIDTH = 3.2;
/** How near the player's middle may come to a line it can't cross (m). */
export const BODY = 0.3;

/** The ring hit at `r` m from the middle: 10 (the gold's middle) to 1 (the white's edge), 0 off the face. */
export const ringAt = (r) => (r > FACE_RADIUS ? 0 : Math.max(1, 10 - Math.floor(r / RING)));
export const isX = (r) => r < RING / 2;

/** A target's score: its ring, more for a longer shot (half as much again at 12.5 m, double at 25 m…). */
export const shotPoints = (ring, distance) => Math.round(ring * (1 + distance / 25));
/** Every target hit before the end: this many points for each second left. */
export const CLEAR_BONUS_PER_SECOND = 5;

/** The distance from (px, pz) to the segment (ax, az)–(bx, bz). */
export function segmentDistance(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1e-9)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

// --- the open range (Practice, Meadow) ---

const RANGE = {
  bounds: { minX: -32, maxX: 32, minZ: 0, maxZ: 6 }, // (the shooting box: behind the line)
  lane: true,
  banks: [{ x: 0, z: -118, rx: 70, ry: 9, rz: 8 }],
  trees: { count: 260, minX: -120, maxX: 120, minZ: -180, maxZ: 50, keepOut: (x, z) => (Math.abs(x) < 39 && z > -114 && z < 16) || (z < -108 && z > -128 && Math.abs(x) < 66) },
  bales: [[-28, -14, 0.3], [27, -27, 1.2], [-29, -52, 0.8], [28.5, -74, 0.1], [-27.5, -94, 1.5], [6, 4.5, 0.2], [7.6, 4.2, 0.9]],
};

const practice = {
  ...RANGE,
  id: 'practice',
  name: 'Practice',
  blurb: 'Shoot as long as you like: every hit shows its points, none are kept.',
  seconds: null,
  start: { x: 0, z: 1.2, yaw: 0 },
  targets: [
    { at: [-12, 0, -10] },
    { at: [-6, 0, -20] },
    { at: [0, 0, -30] },
    { at: [6, 0, -40] },
    { at: [12, 0, -50] },
    { at: [-10, 0, -60] },
    { at: [0, 0, -70] },
    { at: [16, 0, -25], move: { amp: 3, period: 6 } },
    { at: [-18, 3, -45] },
    { at: [10, 0, -90] },
  ],
};

const meadow = {
  ...RANGE,
  id: 'meadow',
  name: 'Meadow Range',
  blurb: 'The open range: twelve targets from 12 to 92 m, two raised, two moving, all shot from behind the line.',
  seconds: 120,
  start: { x: 0, z: 1.2, yaw: 0 },
  targets: [
    { at: [0, 0, -12] },
    { at: [-7, 0, -18] },
    { at: [9, 0, -24] },
    { at: [0, 0, -32], move: { amp: 4, period: 7 } },
    { at: [-16, 0, -36] },
    { at: [17, 3, -40] },
    { at: [-4, 0, -48] },
    { at: [-12, 0, -58], move: { amp: 5, period: 9 } },
    { at: [14, 0, -63] },
    { at: [0, 4, -72] },
    { at: [-22, 0, -80] },
    { at: [8, 0, -92] },
  ],
};

// --- Woodland Trail: a trail winding through the woods, the targets in clearings off it ---

const TRAIL = [[0, 5], [0, -25], [-20, -45], [-20, -75], [10, -95], [30, -120], [30, -152]];
const WOOD_TARGETS = [
  { at: [8, 0, -20], face: [0, -8] },
  { at: [-14, 0, -18], face: [0, -14] },
  { at: [0, 2.5, -50], face: [0, -22] },
  { at: [-40, 0, -40], face: [-17, -42] },
  { at: [-4, 0, -64], face: [-20, -58] },
  { at: [-38, 0, -80], face: [-20, -70], move: { amp: 3, period: 6 } },
  { at: [-18, 0, -106], face: [-8, -83] },
  { at: [22, 0, -80], face: [2, -90] },
  { at: [6, 4, -126], face: [14, -100] },
  { at: [48, 0, -110], face: [24, -112] },
  { at: [14, 0, -150], face: [30, -132] },
  { at: [30, 0, -182], face: [30, -152] },
];
const onTrail = (x, z, room) => TRAIL.some((p, i) => i > 0 && segmentDistance(x, z, TRAIL[i - 1][0], TRAIL[i - 1][1], p[0], p[1]) < room);
const woodland = {
  id: 'woodland',
  name: 'Woodland Trail',
  blurb: 'Follow the trail through the woods: the targets wait in clearings to the sides, seen only from the trail.',
  seconds: 180,
  start: { x: 0, z: 2, yaw: 0 },
  bounds: { minX: -48, maxX: 56, minZ: -168, maxZ: 8 },
  path: TRAIL,
  banks: [{ x: 30, z: -192, rx: 12, ry: 5, rz: 6 }],
  trees: {
    count: 900,
    minX: -110,
    maxX: 120,
    minZ: -230,
    maxZ: 60,
    // the trail, each target's clearing, and its line of sight from the trail, kept clear
    keepOut: (x, z) =>
      (z > -2 && Math.abs(x) < 7 && z < 14) ||
      onTrail(x, z, 4.5) ||
      WOOD_TARGETS.some((t) => Math.hypot(x - t.at[0], z - t.at[2]) < 3.5 || segmentDistance(x, z, t.at[0], t.at[2], t.face[0], t.face[1]) < 2.2) ||
      Math.hypot(x - 30, z + 192) < 13,
  },
  targets: WOOD_TARGETS,
};

// --- Hedge Garden: rooms walled by tall hedges, each target seen only through its room's gap ---

const H = 2.6; // a hedge's height (above a target's top)
const hedgeX = (x, z0, z1) => ({ x, z: (z0 + z1) / 2, w: 1, d: Math.abs(z1 - z0), h: H, kind: 'hedge' });
const hedgeZ = (z, x0, x1) => ({ x: (x0 + x1) / 2, z, w: Math.abs(x1 - x0), d: 1, h: H, kind: 'hedge' });
const SIDE = (x) => [hedgeX(x, 4, -7.75), hedgeX(x, -11.25, -29.75), hedgeX(x, -33.25, -51.75), hedgeX(x, -55.25, -68)];
const garden = {
  id: 'garden',
  name: 'Hedge Garden',
  blurb: 'A garden of hedged rooms: walk the middle avenue and find each room’s gap to see its targets.',
  seconds: 150,
  start: { x: 0, z: 2, yaw: 0 },
  bounds: { minX: -30, maxX: 30, minZ: -68, maxZ: 6 },
  walls: [
    // the outer hedge
    hedgeX(-30.5, 7, -69),
    hedgeX(30.5, 7, -69),
    hedgeZ(6.5, -30.5, 30.5),
    hedgeZ(-68.5, -30.5, 30.5),
    // the avenue's sides, with a gap into each room
    ...SIDE(-10),
    ...SIDE(10),
    // between the rooms, and across the avenue (a gap in its middle)
    hedgeZ(-22, -30, -10),
    hedgeZ(-22, 10, 30),
    hedgeZ(-44, -30, -10),
    hedgeZ(-44, 10, 30),
    hedgeZ(-44, -10, -2),
    hedgeZ(-44, 2, 10),
  ],
  trees: { count: 220, minX: -110, maxX: 110, minZ: -150, maxZ: 60, keepOut: (x, z) => Math.abs(x) < 37 && z > -76 && z < 13 },
  targets: [
    { at: [-26, 0, -4], face: [-10, -9.5] },
    { at: [-22, 0, -19], face: [-6, -6] },
    { at: [-26, 0, -38], face: [-10, -31.5] },
    { at: [-24, 0, -62], face: [-10, -53.5] },
    { at: [25, 0, -12], face: [10, -9.5], move: { amp: 2.5, period: 5 } },
    { at: [24, 0, -27], face: [10, -31.5] },
    { at: [15, 0, -41], face: [6, -24] },
    { at: [26, 0, -50], face: [10, -53.5] },
    { at: [0, 0, -36] },
    { at: [-6, 0, -62], face: [0, -44] },
    { at: [0, 4, -64] },
  ],
};

// --- Watchtower: a deck 7 m up, targets all round it, near and far ---

const watchtower = {
  id: 'watchtower',
  name: 'Watchtower',
  blurb: 'You can’t leave the tower: targets stand all round it, behind you too, some moving, some far.',
  seconds: 120,
  start: { x: 0, z: 0, y: 7, yaw: 0 },
  bounds: { minX: -2.1, maxX: 2.1, minZ: -2.1, maxZ: 2.1 },
  tower: { x: 0, z: 0, size: 5, h: 7 },
  trees: {
    count: 320,
    minX: -160,
    maxX: 160,
    minZ: -160,
    maxZ: 160,
    keepOut: (x, z) => Math.hypot(x, z) < 82,
  },
  bales: [[-8, -12, 0.4], [12, 6, 1.1], [-20, 22, 0.2], [26, -30, 0.9], [-36, -20, 1.4]],
  targets: [
    { at: [0, 0, -26] },
    { at: [16, 0, -30], move: { amp: 4, period: 6 } },
    { at: [-26, 0, -34] },
    { at: [30, 0, -8] },
    { at: [-20, 0, 20] },
    { at: [10, 0, 26] },
    { at: [0, 0, 48] },
    { at: [-46, 0, -4] },
    { at: [40, 0, 40], move: { amp: 5, period: 8 } },
    { at: [-30, 3, -60] },
    { at: [52, 0, -50] },
    { at: [-12, 0, -72] },
  ],
};

// --- Long Alley: a narrow walled lane with side bays; the bays' targets show only close by ---

const BAYS = [
  { side: -1, z: -20 },
  { side: 1, z: -38 },
  { side: -1, z: -58 },
  { side: 1, z: -76 },
  { side: -1, z: -94 },
  { side: 1, z: -104 },
];
const BAY_LEN = 8;
const BAY_DEPTH = 8;
const stone = (x, z, w, d, h = 3.2) => ({ x, z, w, d, h, kind: 'stone' });
function alleyWalls() {
  const walls = [stone(0, 6.5, 8, 1), stone(0, -124.5, 8, 1)];
  for (const side of [-1, 1]) {
    // the lane's wall on this side, broken where a bay opens
    let from = 6;
    for (const bay of BAYS.filter((b) => b.side === side).sort((a, b) => b.z - a.z)) {
      walls.push(stone(side * 3.5, (from + bay.z) / 2, 1, from - bay.z));
      from = bay.z - BAY_LEN;
    }
    walls.push(stone(side * 3.5, (from - 124) / 2, 1, from + 124));
  }
  for (const bay of BAYS) {
    const outer = bay.side * (3 + BAY_DEPTH);
    walls.push(stone(outer + bay.side * 0.5, bay.z - BAY_LEN / 2, 1, BAY_LEN + 2));
    // its ends, from the lane's wall to the outer one, meeting them rather than running into them
    // (overlapping walls share faces, which flicker)
    const endX = bay.side * (4 + (BAY_DEPTH - 1) / 2);
    walls.push(stone(endX, bay.z + 0.5, BAY_DEPTH - 1, 1));
    walls.push(stone(endX, bay.z - BAY_LEN - 0.5, BAY_DEPTH - 1, 1));
  }
  return walls;
}
const alley = {
  id: 'alley',
  name: 'Long Alley',
  blurb: 'A narrow lane between stone walls, its targets hidden in bays to either side. Quick: you have 90 seconds.',
  seconds: 90,
  start: { x: 0, z: 2, yaw: 0 },
  bounds: { minX: -11, maxX: 11, minZ: -123.5, maxZ: 5.5 },
  walls: alleyWalls(),
  trees: { count: 260, minX: -100, maxX: 100, minZ: -190, maxZ: 60, keepOut: (x, z) => Math.abs(x) < 17 && z > -131 && z < 12 },
  targets: [
    ...BAYS.map((bay) => ({ at: [bay.side * (3 + BAY_DEPTH - 2), 0, bay.z - BAY_LEN + 2], face: [-bay.side * 1.5, bay.z + 2] })),
    { at: [-1.6, 0, -32] },
    { at: [0, 0, -84], move: { amp: 1.9, period: 3.2 } },
    { at: [1.6, 2.5, -120] },
  ],
};

/** The courses, Practice first. */
export const COURSES = [practice, meadow, woodland, garden, watchtower, alley];
export const PRACTICE = 'practice';
export const courseById = (id) => COURSES.find((c) => c.id === id) ?? practice;
