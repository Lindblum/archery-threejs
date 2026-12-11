// The world: the sky, the light and the ground, always; and the course's own things (course.js),
// built again whenever the course changes: the mown range with its shooting line and distance
// signs, earth banks, the woods, a trail, hedges and stone walls, the watchtower, hay bales, and
// the targets: a straw boss with a standard face on a wooden stand, or on a scaffold for the raised
// ones. Everything is made here from three's own shapes and textures drawn on canvases; there are
// no model files.

import * as THREE from 'three';
import { BOSS_RADIUS, FACE_HEIGHT, FACE_RADIUS, PATH_WIDTH, RING } from './course.js';

/** A seeded random number generator (mulberry32): the same woods every time. */
function seeded(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

/** Grass: a green speckled with lighter and darker blades (one texture per size and colour, kept). */
const grassCache = new Map();
function grassTexture(repeat, base = '#4f7d33') {
  const key = `${repeat}|${base}`;
  if (!grassCache.has(key)) grassCache.set(key, makeGrass(repeat, base));
  return grassCache.get(key);
}
function makeGrass(repeat, base) {
  return canvasTexture(
    256,
    (g, s) => {
      g.fillStyle = base;
      g.fillRect(0, 0, s, s);
      const rnd = seeded(7);
      for (let i = 0; i < 2600; i++) {
        const light = rnd() < 0.5;
        g.fillStyle = light ? `rgba(150, 190, 90, ${0.12 + rnd() * 0.2})` : `rgba(20, 50, 15, ${0.1 + rnd() * 0.2})`;
        const x = rnd() * s;
        const y = rnd() * s;
        g.fillRect(x, y, 1 + rnd() * 1.5, 2 + rnd() * 4);
      }
    },
    repeat,
  );
}

/** A target face: the ten rings in their colours, with the lines between them and the X. */
export function faceTexture() {
  return canvasTexture(1024, (g, s) => {
    const c = s / 2;
    const unit = c / 10; // a ring's width, in pixels
    const colours = ['#f4f3ee', '#f4f3ee', '#1d1d20', '#1d1d20', '#2c8ee0', '#2c8ee0', '#e5383b', '#e5383b', '#ffd23f', '#ffd23f'];
    g.clearRect(0, 0, s, s);
    for (let ring = 1; ring <= 10; ring++) {
      const r = (11 - ring) * unit;
      g.fillStyle = colours[ring - 1];
      g.beginPath();
      g.arc(c, c, r, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = ring === 3 || ring === 4 ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.55)';
      g.stroke();
    }
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.beginPath();
    g.arc(c, c, unit / 2, 0, Math.PI * 2);
    g.stroke();
    // the middle's cross
    g.beginPath();
    g.moveTo(c - 8, c);
    g.lineTo(c + 8, c);
    g.moveTo(c, c - 8);
    g.lineTo(c, c + 8);
    g.stroke();
  });
}

/** Straw: a yellow with darker strands. */
function strawTexture() {
  return canvasTexture(
    256,
    (g, s) => {
      g.fillStyle = '#cdb46a';
      g.fillRect(0, 0, s, s);
      const rnd = seeded(3);
      for (let i = 0; i < 900; i++) {
        g.strokeStyle = rnd() < 0.5 ? 'rgba(120, 90, 30, 0.35)' : 'rgba(250, 230, 160, 0.4)';
        g.lineWidth = 1 + rnd();
        const x = rnd() * s;
        const y = rnd() * s;
        const a = rnd() * Math.PI;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18);
        g.stroke();
      }
    },
    [2, 1],
  );
}

/** A sign's text on a board ("30 m"). */
function signTexture(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f3ee';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#1d1d20';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 120);
  g.fillStyle = '#1d1d20';
  g.font = 'bold 72px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SUN = new THREE.Vector3(-0.45, 0.62, 0.35).normalize();

/** The shared skybox (the stars, as in the other projects), laid on the sky as the background. */
const STARS_URL = `${import.meta.env.BASE_URL}img/skybox.jpg`;
/** The light for each sky: the day's sun, or the moon's on a starry night (dimmer, bluer, still enough to aim by). */
const LIGHTS = {
  day: { sky: '#cfe2f5', ground: '#56632f', hemi: 1.1, sun: '#fff4e0', sunIntensity: 2.4, fog: '#cfe0ee' },
  night: { sky: '#8fa6d6', ground: '#28331f', hemi: 0.85, sun: '#cdd9ff', sunIntensity: 1.5, fog: '#0d1322' },
};

/** The sky: a dome shaded from the horizon's haze to the zenith's blue, with the sun's glow. */
function makeSky() {
  const geo = new THREE.SphereGeometry(1500, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: SUN } },
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      uniform vec3 sun; varying vec3 vDir;
      void main() {
        float h = max(vDir.y, 0.0);
        vec3 zenith = vec3(0.24, 0.48, 0.82);
        vec3 horizon = vec3(0.80, 0.88, 0.95);
        vec3 col = mix(horizon, zenith, pow(h, 0.55));
        col = mix(col, vec3(0.55, 0.62, 0.55), smoothstep(0.0, -0.08, vDir.y));
        float s = max(dot(normalize(vDir), sun), 0.0);
        col += vec3(1.0, 0.92, 0.75) * (pow(s, 600.0) * 4.0 + pow(s, 24.0) * 0.25);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

const wood = new THREE.MeshStandardMaterial({ color: '#7a5634', roughness: 0.85 });
const darkWood = new THREE.MeshStandardMaterial({ color: '#4f3720', roughness: 0.9 });

/**
 * One target, its face toward `def.face` (the course's start unless given): a group at its foot, with the face (a
 * disc at FACE_Z in front of the boss), the boss, a stand or scaffold, and a green flag shown once
 * it's been hit. `faceMaterial` is shared (dimmed per target when hit: each gets its own copy).
 */
function makeTarget(def, index, faceTex, strawTex, start) {
  const group = new THREE.Group();
  const [x, y, z] = def.at;
  const [fx, fz] = def.face ?? [start.x, start.z];
  group.position.set(x, y, z);
  group.rotation.y = Math.atan2(fx - x, fz - z);
  const FACE_Z = 0.2;
  const boss = new THREE.Mesh(
    new THREE.CylinderGeometry(BOSS_RADIUS, BOSS_RADIUS, 0.38, 40),
    new THREE.MeshStandardMaterial({ map: strawTex, roughness: 1 }),
  );
  boss.rotation.x = Math.PI / 2;
  boss.position.set(0, FACE_HEIGHT, 0);
  boss.castShadow = true;
  boss.receiveShadow = true;
  group.add(boss);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1 });
  const face = new THREE.Mesh(new THREE.CircleGeometry(FACE_RADIUS + RING * 0.02, 96), faceMat);
  face.position.set(0, FACE_HEIGHT, FACE_Z - 0.005);
  group.add(face);
  // the stand: two legs in front, one strut behind
  const leg = new THREE.BoxGeometry(0.07, 2.1, 0.07);
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(leg, wood);
    l.position.set(side * 0.55, 1.0, 0.05);
    l.rotation.z = side * 0.08;
    l.castShadow = true;
    group.add(l);
  }
  // (from the ground behind, up to the boss's back above its middle)
  const foot = new THREE.Vector2(-1.0, 0); // (z, y)
  const top = new THREE.Vector2(-0.19, FACE_HEIGHT + 0.45);
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, foot.distanceTo(top), 0.07), wood);
  strut.position.set(0, (foot.y + top.y) / 2, (foot.x + top.x) / 2);
  strut.rotation.x = Math.atan2(top.x - foot.x, top.y - foot.y);
  strut.castShadow = true;
  group.add(strut);
  // a raised target: its scaffold, from the ground to its foot
  if (y > 0) {
    const post = new THREE.BoxGeometry(0.12, y, 0.12);
    for (const [px, pz] of [[-0.9, -0.7], [0.9, -0.7], [-0.9, 0.7], [0.9, 0.7]]) {
      const p = new THREE.Mesh(post, darkWood);
      p.position.set(px, -y / 2, pz);
      p.castShadow = true;
      group.add(p);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 1.7), wood);
    deck.position.y = -0.05;
    deck.castShadow = deck.receiveShadow = true;
    group.add(deck);
    const brace = new THREE.BoxGeometry(0.06, Math.hypot(1.8, y), 0.06);
    for (const pz of [-0.7, 0.7]) {
      const b = new THREE.Mesh(brace, darkWood);
      b.position.set(0, -y / 2, pz);
      b.rotation.z = Math.atan2(1.8, y);
      group.add(b);
    }
  }
  // the flag, raised once it's hit
  const flag = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9), new THREE.MeshStandardMaterial({ color: '#dddddd' }));
  pole.position.y = 0.45;
  flag.add(pole);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.26), new THREE.MeshStandardMaterial({ color: '#4fd8a8', side: THREE.DoubleSide, emissive: '#1d6b52' }));
  cloth.position.set(0.2, 0.76, 0);
  flag.add(cloth);
  flag.position.set(BOSS_RADIUS * 0.7, FACE_HEIGHT + BOSS_RADIUS * 0.6, 0);
  flag.visible = false;
  group.add(flag);
  return {
    index,
    def,
    group,
    base: new THREE.Vector3(x, y, z),
    faceZ: FACE_Z,
    faceMat,
    flag,
    hit: false,
    raised: y > 0,
  };
}

const SHARED = { shared: true }; // (materials kept when a course is taken down)
wood.userData = darkWood.userData = SHARED;

/** The edges of a path `half` m either side of `pts` ([[x, z]]), mitred at the bends: { left, right }. */
function pathEdges(pts, half) {
  const left = [];
  const right = [];
  const normal = (a, b) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz);
    return [-dz / l, dx / l];
  };
  pts.forEach((p, i) => {
    const n0 = i > 0 ? normal(pts[i - 1], p) : null;
    const n1 = i < pts.length - 1 ? normal(p, pts[i + 1]) : null;
    let n = n0 && n1 ? [n0[0] + n1[0], n0[1] + n1[1]] : n0 ?? n1;
    const l = Math.hypot(n[0], n[1]);
    n = [n[0] / l, n[1] / l];
    const k = half / (n[0] * (n0 ?? n1)[0] + n[1] * (n0 ?? n1)[1]); // (longer at a bend: the mitre)
    left.push([p[0] + n[0] * k, p[1] + n[1] * k]);
    right.push([p[0] - n[0] * k, p[1] - n[1] * k]);
  });
  return { left, right };
}

/** A strip of quads flat on the ground between two rows of points ([[x, z]]), at height `y`. */
function groundStrip(a, b, y) {
  const pos = [];
  for (let i = 1; i < a.length; i++) {
    const q = [a[i - 1], b[i - 1], b[i], a[i]].map(([x, z]) => [x, y, z]);
    pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  // (faces up whichever way round the points went)
  const n = geo.attributes.normal;
  if (n.count && n.getY(0) < 0) {
    for (let i = 0; i < pos.length; i += 9) [pos[i + 3], pos[i + 4], pos[i + 5], pos[i + 6], pos[i + 7], pos[i + 8]] = [pos[i + 6], pos[i + 7], pos[i + 8], pos[i + 3], pos[i + 4], pos[i + 5]];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
  }
  return geo;
}

/** A white line on the ground along `pts` ([[x, z]]), `width` m wide. */
function groundLine(pts, width, material) {
  const { left, right } = pathEdges(pts, width / 2);
  const mesh = new THREE.Mesh(groundStrip(left, right, 0.008), material);
  mesh.receiveShadow = true;
  return mesh;
}

/** Takes `group` out of the scene, its geometry and its own materials freed. */
function dispose(group) {
  group.removeFromParent();
  group.traverse((o) => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) if (!m.userData.shared) m.dispose();
  });
}

/** Hedge, stone and wood: the walls' looks. */
function wallMaterials() {
  const hedge = canvasTexture(
    128,
    (g, s) => {
      g.fillStyle = '#2f5a27';
      g.fillRect(0, 0, s, s);
      const rnd = seeded(11);
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = rnd() < 0.5 ? `rgba(110, 160, 70, ${0.2 + rnd() * 0.3})` : `rgba(10, 30, 10, ${0.2 + rnd() * 0.3})`;
        g.beginPath();
        g.arc(rnd() * s, rnd() * s, 1 + rnd() * 2.5, 0, Math.PI * 2);
        g.fill();
      }
    },
    [1, 1],
  );
  const stone = canvasTexture(
    256,
    (g, s) => {
      g.fillStyle = '#8d877c';
      g.fillRect(0, 0, s, s);
      const rnd = seeded(5);
      const rows = 8;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        let x = r % 2 ? -rh : 0;
        while (x < s) {
          const w = rh * (1.4 + rnd());
          const shade = 120 + Math.floor(rnd() * 50);
          g.fillStyle = `rgb(${shade}, ${shade - 6}, ${shade - 16})`;
          g.fillRect(x + 2, r * rh + 2, w - 4, rh - 4);
          x += w;
        }
      }
    },
    [1, 1],
  );
  return {
    hedge: new THREE.MeshStandardMaterial({ map: hedge, roughness: 1 }),
    stone: new THREE.MeshStandardMaterial({ map: stone, roughness: 0.95 }),
    wood,
  };
}

/** A box `w` × `h` × `d` whose texture repeats every `tile` m (the faces' own sizes). */
function tiledBox(w, h, d, tile) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const pos = geo.attributes.position;
  const normal = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const [u, v] = nx > 0.5 ? [pos.getZ(i), pos.getY(i)] : ny > 0.5 ? [pos.getX(i), pos.getZ(i)] : [pos.getX(i), pos.getY(i)];
    uv.setXY(i, u / tile, v / tile);
  }
  return geo;
}

/** Trees for the course: [{ x, z, h, lean }], seeded by the course's id (the same woods each time). */
function plantTrees(course) {
  const t = course.trees;
  if (!t) return [];
  let seed = 42;
  for (const ch of course.id) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const rnd = seeded(seed);
  const trees = [];
  for (let i = 0; i < t.count * 4 && trees.length < t.count; i++) {
    const x = t.minX + rnd() * (t.maxX - t.minX);
    const z = t.minZ + rnd() * (t.maxZ - t.minZ);
    if (t.keepOut(x, z)) continue;
    if (course.tower && Math.hypot(x - course.tower.x, z - course.tower.z) < 6) continue;
    trees.push({ x, z, h: 7 + rnd() * 9, lean: rnd() });
  }
  return trees;
}

/**
 * Builds the world into `scene`. Returns { targets, trees (each { x, z, h }), walls (boxes: { x, z,
 * w, d, h, y, kind }), banks, sun (the light, which follows the player for its shadows),
 * setCourse(course), setBackground({ background, skybox, solidColor }), update(time), reset() }. The lists change with the course.
 */
export function buildWorld(scene) {
  // light
  const hemi = new THREE.HemisphereLight('#cfe2f5', '#56632f', 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4);
  sun.position.copy(SUN).multiplyScalar(80);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -60;
  sc.right = sc.top = 60;
  sc.near = 1;
  sc.far = 220;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const sky = makeSky();
  scene.add(sky);

  // the ground, everywhere
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ map: grassTexture([180, 180]), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const faceTex = faceTexture();
  const strawTex = strawTexture();
  const baleMat = new THREE.MeshStandardMaterial({ map: strawTex, roughness: 1 });
  baleMat.userData = SHARED;
  const walls = wallMaterials();
  for (const m of Object.values(walls)) m.userData = SHARED;
  const crownMat = new THREE.MeshStandardMaterial({ color: '#2d5a2a', roughness: 0.95 });
  crownMat.userData = SHARED;
  const whiteLine = new THREE.MeshStandardMaterial({ color: '#f4f3ee', roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  whiteLine.userData = SHARED;

  const fog = new THREE.Fog('#cfe0ee', 140, 700);
  scene.fog = fog;
  let stars = null; // (loaded the first time it's wanted)
  let wanted = null;

  const world = {
    targets: [],
    trees: [],
    walls: [],
    banks: [],
    sun,
    group: null,
    setCourse(course) {
      if (world.group) dispose(world.group);
      const group = new THREE.Group();
      world.group = group;
      scene.add(group);
      buildCourse(group, course);
    },
    /** Solid (a colour, the haze in it), or a skybox: the stars (a moonlit night) or the day sky (the sun's). */
    setBackground({ background, skybox, solidColor }) {
      wanted = { background, skybox, solidColor };
      const night = background === 'skybox' && skybox !== 'day';
      const light = night ? LIGHTS.night : LIGHTS.day;
      hemi.color.set(light.sky);
      hemi.groundColor.set(light.ground);
      hemi.intensity = light.hemi;
      sun.color.set(light.sun);
      sun.intensity = light.sunIntensity;
      sky.visible = background === 'skybox' && skybox === 'day';
      if (background === 'solid') {
        scene.background = new THREE.Color(solidColor);
        fog.color.set(solidColor);
      } else if (night) {
        fog.color.set(light.fog);
        if (!stars) {
          scene.background = new THREE.Color(light.fog); // (till the picture comes)
          stars = new THREE.TextureLoader().load(
            STARS_URL,
            (tex) => {
              tex.mapping = THREE.EquirectangularReflectionMapping;
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = 8;
              if (wanted) world.setBackground(wanted);
            },
            undefined,
            () => console.warn('[archery] the skybox picture (img/skybox.jpg) did not load'),
          );
          return;
        }
        if (stars.image) {
          scene.background = stars;
          // (the Milky Way tilted up across the sky, rather than lying along the horizon behind the woods)
          scene.backgroundRotation.set(1.05, 0.6, 0);
          scene.backgroundIntensity = 0.9;
        }
      } else {
        scene.background = null;
        fog.color.set(light.fog);
      }
    },
    /** The moving targets' swing, at round time `t` (s). */
    update(t) {
      for (const target of world.targets) {
        const mv = target.def.move;
        if (!mv) continue;
        // (sideways, across the target's own face)
        const offset = Math.sin((t / mv.period) * Math.PI * 2) * mv.amp;
        target.group.position.copy(target.base);
        target.group.translateX(offset);
      }
    },
    /** Every target unhit again, its flag down. */
    reset() {
      for (const target of world.targets) {
        target.hit = false;
        target.flag.visible = false;
        target.faceMat.color.set('#ffffff');
      }
    },
  };

  function buildCourse(group, course) {
    const start = course.start;

    // the mown range: its lane, the stripes, the shooting line, the distance signs
    if (course.lane) {
      const laneTex = canvasTexture(
        64,
        (g, s) => {
          g.fillStyle = '#ffffff';
          g.fillRect(0, 0, s, s / 2);
          g.fillStyle = '#d8e6c8';
          g.fillRect(0, s / 2, s, s / 2);
        },
        [1, 11],
      );
      const lane = new THREE.Mesh(
        new THREE.PlaneGeometry(68, 112),
        new THREE.MeshStandardMaterial({ map: grassTexture([14, 22], '#5c8d3a'), color: '#ffffff', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }),
      );
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(0, 0.002, -48);
      lane.receiveShadow = true;
      group.add(lane);
      const stripes = new THREE.Mesh(
        new THREE.PlaneGeometry(68, 112),
        new THREE.MeshBasicMaterial({ map: laneTex, transparent: true, opacity: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      );
      stripes.rotation.x = -Math.PI / 2;
      stripes.position.set(0, 0.004, -48);
      group.add(stripes);
      // the shooting box: the line in front, white lines round its sides and back (not to be crossed)
      const b = course.bounds;
      group.add(groundLine([[b.minX, b.minZ], [b.maxX, b.minZ]], 0.12, whiteLine));
      group.add(groundLine([[b.minX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ], [b.maxX, b.minZ]], 0.08, whiteLine));
      const postGeo = new THREE.BoxGeometry(0.1, 1.2, 0.1);
      const postMat = new THREE.MeshStandardMaterial({ color: '#eeeeee' });
      for (let d = 10; d <= 100; d += 10) {
        const tex = signTexture(`${d} m`);
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(postGeo, postMat);
          post.position.set(side * 33.5, 0.6, -d);
          post.castShadow = true;
          group.add(post);
          const sign = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide }));
          sign.position.set(side * 33.5, 1.35, -d);
          sign.rotation.y = -side * 0.9;
          group.add(sign);
        }
      }
    }

    // a trail: a ribbon of trodden earth along its points, white lines down its edges and across its ends
    if (course.path) {
      const { left, right } = pathEdges(course.path, PATH_WIDTH / 2);
      const earth = new THREE.Mesh(groundStrip(left, right, 0.004), new THREE.MeshStandardMaterial({ color: '#a48c66', roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      earth.receiveShadow = true;
      group.add(earth);
      group.add(groundLine([right[0], ...left], 0.1, whiteLine));
      group.add(groundLine([left.at(-1), ...right.slice().reverse()], 0.1, whiteLine));
    }

    // the garden's and the alley's floors: a lawn inside the hedges, flagstones between the walls
    if (course.id === 'garden') {
      const lawn = new THREE.Mesh(new THREE.PlaneGeometry(61, 75), new THREE.MeshStandardMaterial({ map: grassTexture([16, 20], '#5c8d3a'), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
      lawn.rotation.x = -Math.PI / 2;
      lawn.position.set(0, 0.002, -31);
      lawn.receiveShadow = true;
      group.add(lawn);
      const gravel = new THREE.Mesh(new THREE.PlaneGeometry(6, 74), new THREE.MeshStandardMaterial({ color: '#b9ab8e', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
      gravel.rotation.x = -Math.PI / 2;
      gravel.position.set(0, 0.004, -31);
      gravel.receiveShadow = true;
      group.add(gravel);
    }
    if (course.id === 'alley') {
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 132), new THREE.MeshStandardMaterial({ color: '#8a8272', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(0, 0.003, -59);
      floor.receiveShadow = true;
      group.add(floor);
    }

    // earth banks behind the targets
    world.banks = course.banks ?? [];
    for (const b of world.banks) {
      const bank = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: grassTexture([30, 4], '#5a6e34'), roughness: 1 }));
      bank.scale.set(b.rx, b.ry, b.rz);
      bank.position.set(b.x, 0, b.z);
      bank.receiveShadow = true;
      group.add(bank);
    }

    // walls: hedges and stone, with a coping on the stone
    world.walls = [...(course.walls ?? []).map((w) => ({ y: 0, ...w }))];
    for (const w of course.walls ?? []) {
      const mesh = new THREE.Mesh(tiledBox(w.w, w.h, w.d, w.kind === 'hedge' ? 1.6 : 2.4), walls[w.kind]);
      mesh.position.set(w.x, (w.y ?? 0) + w.h / 2, w.z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      if (w.kind === 'stone') {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.12, 0.12, w.d + 0.12), new THREE.MeshStandardMaterial({ color: '#a39d90', roughness: 0.9 }));
        cap.position.set(w.x, (w.y ?? 0) + w.h + 0.06, w.z);
        cap.castShadow = true;
        group.add(cap);
      }
    }

    // the watchtower: four posts, a deck, a rail round it, a ladder
    if (course.tower) {
      const { x, z, size, h } = course.tower;
      const half = size / 2;
      const post = new THREE.BoxGeometry(0.22, h + 0.8, 0.22);
      for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const p = new THREE.Mesh(post, darkWood);
        p.position.set(x + px * (half - 0.11), (h + 0.8) / 2, z + pz * (half - 0.11));
        p.castShadow = true;
        group.add(p);
      }
      for (const level of [h * 0.33, h * 0.66]) {
        for (const [bx, bz, bw, bd] of [[0, -half + 0.11, size, 0.12], [0, half - 0.11, size, 0.12], [-half + 0.11, 0, 0.12, size], [half - 0.11, 0, 0.12, size]]) {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.12, bd), darkWood);
          brace.position.set(x + bx, level, z + bz);
          group.add(brace);
        }
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(size + 0.4, 0.16, size + 0.4), wood);
      deck.position.set(x, h - 0.08, z);
      deck.castShadow = deck.receiveShadow = true;
      group.add(deck);
      world.walls.push({ x, z, w: size + 0.4, d: size + 0.4, h: 0.16, y: h - 0.16, kind: 'wood' });
      for (const [rx, rz, rw, rd] of [[0, -half, size, 0.08], [0, half, size, 0.08], [-half, 0, 0.08, size], [half, 0, 0.08, size]]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.08, rd), wood);
        rail.position.set(x + rx, h + 0.72, z + rz);
        rail.castShadow = true;
        group.add(rail);
      }
      const ladder = new THREE.Group();
      for (const side of [-0.25, 0.25]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.06), wood);
        rail.position.set(side, h / 2, 0);
        ladder.add(rail);
      }
      for (let y = 0.3; y < h; y += 0.35) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.04), wood);
        rung.position.set(0, y, 0);
        ladder.add(rung);
      }
      ladder.position.set(x, 0, z + half + 0.3);
      ladder.rotation.x = -0.12;
      group.add(ladder);
    }

    // the woods
    const trees = plantTrees(course);
    world.trees = trees;
    if (trees.length) {
      const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 1, 7);
      trunkGeo.translate(0, 0.5, 0);
      const crownGeo = new THREE.ConeGeometry(1, 1, 9);
      crownGeo.translate(0, 0.5, 0);
      const trunks = new THREE.InstancedMesh(trunkGeo, darkWood, trees.length);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, trees.length * 2);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      const p = new THREE.Vector3();
      const tint = new THREE.Color();
      trees.forEach((t, i) => {
        m.compose(p.set(t.x, 0, t.z), q.identity(), s.set(1, t.h * 0.45, 1));
        trunks.setMatrixAt(i, m);
        const w = t.h * 0.22;
        m.compose(p.set(t.x, t.h * 0.22, t.z), q, s.set(w, t.h * 0.62, w));
        crowns.setMatrixAt(i * 2, m);
        m.compose(p.set(t.x, t.h * 0.52, t.z), q, s.set(w * 0.7, t.h * 0.48, w * 0.7));
        crowns.setMatrixAt(i * 2 + 1, m);
        tint.setHSL(0.3 + t.lean * 0.06, 0.4, 0.22 + t.lean * 0.1);
        crowns.setColorAt(i * 2, tint);
        crowns.setColorAt(i * 2 + 1, tint);
      });
      trunks.castShadow = crowns.castShadow = true;
      group.add(trunks, crowns);
    }

    // hay bales (scenery)
    const baleGeo = new THREE.CylinderGeometry(0.75, 0.75, 1.3, 24);
    for (const [bx, bz, turn] of course.bales ?? []) {
      const bale = new THREE.Mesh(baleGeo, baleMat);
      bale.rotation.set(0, turn, Math.PI / 2);
      bale.position.set(bx, 0.75, bz);
      bale.castShadow = bale.receiveShadow = true;
      group.add(bale);
    }

    // the targets
    world.targets = course.targets.map((def, i) => makeTarget(def, i, faceTex, strawTex, start));
    for (const t of world.targets) group.add(t.group);
  }

  return world;
}
