// The world: the sky, the light and the ground, always; and the course's own things (course.js),
// built again whenever the course changes: the mown range with its shooting line and distance
// signs, earth banks, the woods, a trail, hedges, the watchtower, hay bales, and
// the targets: a straw boss with a standard face on a wooden stand, or on a scaffold for the raised
// ones. Everything is made here from three's own shapes and textures drawn on canvases; there are
// no model files.

import * as THREE from 'three';
import { BOSS_RADIUS, FACE_HEIGHT, FACE_RADIUS, PATH_WIDTH, RING } from './course.js';
import { skyById } from './skies.js';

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
/** Draws `fn(dx, dy)` at each wrap-around offset, so what's drawn across an edge comes back on the other side (a seamless tile). */
function wrapped(s, fn) {
  for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) fn(dx, dy);
}

/** `hex` lightened (k > 0) or darkened (k < 0), as an rgba string with alpha `a`. */
function shade(hex, k, a = 1) {
  const c = new THREE.Color(hex);
  const t = k > 0 ? 1 : 0;
  const m = Math.abs(k);
  const v = (x) => Math.round(255 * (x + (t - x) * m));
  return `rgba(${v(c.r)}, ${v(c.g)}, ${v(c.b)}, ${a})`;
}

function makeGrass(repeat, base) {
  const tex = canvasTexture(
    512,
    (g, s) => {
      const rnd = seeded(7);
      g.fillStyle = base;
      g.fillRect(0, 0, s, s);
      // patches: soft lighter and darker tones, a few yellowed, a little bare earth
      for (let i = 0; i < 60; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        const r = 20 + rnd() * 70;
        const kind = rnd();
        const colour = kind < 0.4 ? shade(base, 0.18, 0.22) : kind < 0.8 ? shade(base, -0.25, 0.22) : kind < 0.95 ? 'rgba(170, 160, 80, 0.16)' : 'rgba(110, 85, 55, 0.22)';
        wrapped(s, (dx, dy) => {
          const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          grad.addColorStop(0, colour);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          g.fillStyle = grad;
          g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
        });
      }
      // blades: thin tapering strokes leaning every way, dark ones underneath, light tips over
      g.lineCap = 'round';
      for (const layer of [-0.45, -0.2, 0.15, 0.35]) {
        const count = layer < 0 ? 4200 : 2600;
        for (let i = 0; i < count; i++) {
          const x = rnd() * s;
          const y = rnd() * s;
          const len = 4 + rnd() * 9;
          const ang = -Math.PI / 2 + (rnd() - 0.5) * 1.6;
          const bend = (rnd() - 0.5) * 4;
          const ex = Math.cos(ang) * len;
          const ey = Math.sin(ang) * len;
          g.strokeStyle = shade(base, layer + (rnd() - 0.5) * 0.15, 0.35 + rnd() * 0.4);
          g.lineWidth = 0.7 + rnd() * 1.1;
          wrapped(s, (dx, dy) => {
            if (x + dx < -16 || x + dx > s + 16 || y + dy < -16 || y + dy > s + 16) return;
            g.beginPath();
            g.moveTo(x + dx, y + dy);
            g.quadraticCurveTo(x + dx + ex * 0.5 + bend, y + dy + ey * 0.5, x + dx + ex, y + dy + ey);
            g.stroke();
          });
        }
      }
      // clover and the odd daisy
      for (let i = 0; i < 70; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        const daisy = rnd() < 0.25;
        wrapped(s, (dx, dy) => {
          if (x + dx < -6 || x + dx > s + 6 || y + dy < -6 || y + dy > s + 6) return;
          if (daisy) {
            g.fillStyle = 'rgba(245, 245, 235, 0.85)';
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * Math.PI * 2;
              g.beginPath();
              g.arc(x + dx + Math.cos(a) * 1.6, y + dy + Math.sin(a) * 1.6, 1.1, 0, Math.PI * 2);
              g.fill();
            }
            g.fillStyle = 'rgba(240, 200, 60, 0.95)';
            g.beginPath();
            g.arc(x + dx, y + dy, 0.9, 0, Math.PI * 2);
            g.fill();
          } else {
            g.fillStyle = shade(base, 0.08, 0.7);
            for (let k = 0; k < 3; k++) {
              const a = (k / 3) * Math.PI * 2 + 0.4;
              g.beginPath();
              g.arc(x + dx + Math.cos(a) * 1.8, y + dy + Math.sin(a) * 1.8, 1.6, 0, Math.PI * 2);
              g.fill();
            }
          }
        });
      }
    },
    repeat,
  );
  return tex;
}

/** Bark (the trunks): dark furrows running up a brown, with a little moss, wrapping round. */
function barkTexture() {
  return canvasTexture(256, (g, s) => {
    const rnd = seeded(23);
    g.fillStyle = '#5a4128';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * s;
      const w = 1 + rnd() * 4;
      const dark = rnd() < 0.6;
      g.strokeStyle = dark ? `rgba(25, 15, 8, ${0.3 + rnd() * 0.4})` : `rgba(140, 110, 75, ${0.15 + rnd() * 0.25})`;
      g.lineWidth = w;
      const pts = [[x, rnd() * s]];
      const len = 30 + rnd() * 120;
      for (let k = 0; k < len; k += 8) {
        const [lx, ly] = pts[pts.length - 1];
        pts.push([lx + (rnd() - 0.5) * 3, ly + 8]);
      }
      wrapped(s, (dx, dy) => {
        g.beginPath();
        g.moveTo(pts[0][0] + dx, pts[0][1] + dy);
        for (const [px, py] of pts.slice(1)) g.lineTo(px + dx, py + dy);
        g.stroke();
      });
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(80, 110, 50, ${0.15 + rnd() * 0.2})`;
      g.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 6, 2 + rnd() * 10);
    }
  }, [1, 1]);
}

/** A conifer's crown (the cones): tiers of drooping boughs, needles bristling, light above and shadow beneath each. Pale, to be tinted per tree. */
function needleTexture() {
  return canvasTexture(512, (g, s) => {
    const rnd = seeded(41);
    g.fillStyle = '#3d6a38';
    g.fillRect(0, 0, s, s);
    const tiers = 9;
    for (let t = 0; t < tiers; t++) {
      const y0 = (t / tiers) * s;
      const h = s / tiers;
      // a bough's shadow under it
      const grad = g.createLinearGradient(0, y0, 0, y0 + h);
      grad.addColorStop(0, 'rgba(120, 170, 100, 0.35)');
      grad.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, 'rgba(10, 25, 10, 0.55)');
      g.fillStyle = grad;
      g.fillRect(0, y0, s, h);
      // the needles: short strokes fanning down and out from each bough
      for (let i = 0; i < 900; i++) {
        const x = rnd() * s;
        const y = y0 + rnd() * h * 0.8;
        const ang = Math.PI / 2 + (rnd() - 0.5) * 1.8;
        const len = 3 + rnd() * 7;
        const light = rnd();
        g.strokeStyle = light < 0.3 ? `rgba(150, 200, 120, ${0.3 + rnd() * 0.3})` : light < 0.75 ? `rgba(60, 105, 55, ${0.4 + rnd() * 0.3})` : `rgba(15, 35, 15, ${0.35 + rnd() * 0.3})`;
        g.lineWidth = 0.8 + rnd() * 0.8;
        wrapped(s, (dx) => {
          g.beginPath();
          g.moveTo(x + dx, y);
          g.lineTo(x + dx + Math.cos(ang) * len, y + Math.sin(ang) * len);
          g.stroke();
        });
      }
    }
  }, [3, 1]);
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
    512,
    (g, s) => {
      const rnd = seeded(3);
      g.fillStyle = '#c9ae62';
      g.fillRect(0, 0, s, s);
      // the bale's bands (the strands lie mostly one way), and the odd shadowy hollow
      for (let i = 0; i < 26; i++) {
        const y = rnd() * s;
        const h = 6 + rnd() * 24;
        g.fillStyle = rnd() < 0.5 ? 'rgba(255, 235, 170, 0.12)' : 'rgba(110, 80, 30, 0.12)';
        wrapped(s, (dx, dy) => g.fillRect(0, y + dy, s, h));
      }
      g.lineCap = 'round';
      for (const [n, colour, w] of [
        [2600, () => `rgba(105, 75, 25, ${0.25 + rnd() * 0.3})`, 1.2],
        [3200, () => `rgba(215, 185, 105, ${0.35 + rnd() * 0.35})`, 1.1],
        [1800, () => `rgba(250, 232, 165, ${0.35 + rnd() * 0.4})`, 0.9],
      ]) {
        for (let i = 0; i < n; i++) {
          const x = rnd() * s;
          const y = rnd() * s;
          const a = (rnd() - 0.5) * 0.9 + (rnd() < 0.15 ? Math.PI / 2 : 0);
          const len = 8 + rnd() * 26;
          const ex = Math.cos(a) * len;
          const ey = Math.sin(a) * len;
          const bend = (rnd() - 0.5) * 5;
          g.strokeStyle = colour();
          g.lineWidth = w * (0.6 + rnd() * 0.8);
          wrapped(s, (dx, dy) => {
            if (x + dx < -40 || x + dx > s + 40 || y + dy < -40 || y + dy > s + 40) return;
            g.beginPath();
            g.moveTo(x + dx, y + dy);
            g.quadraticCurveTo(x + dx + ex / 2, y + dy + ey / 2 + bend, x + dx + ex, y + dy + ey);
            g.stroke();
          });
        }
      }
    },
    [2, 1],
  );
}

/** A round bale's end: the rolled straw's rings round the middle, wavering, with strands lying along them. */
function baleEndTexture() {
  return canvasTexture(512, (g, s) => {
    const rnd = seeded(11);
    const c = s / 2;
    g.fillStyle = '#b89a52';
    g.fillRect(0, 0, s, s);
    // the rings, light and dark by turns, each wavering a little round its way
    const wobble = (r, a, k) => r * (1 + 0.025 * Math.sin(a * 3 + k) + 0.015 * Math.sin(a * 7 + k * 2));
    for (let r = c; r > 4; r -= 5 + rnd() * 9) {
      const k = rnd() * 6;
      g.strokeStyle = rnd() < 0.5 ? `rgba(110, 80, 30, ${0.25 + rnd() * 0.3})` : `rgba(240, 215, 140, ${0.25 + rnd() * 0.3})`;
      g.lineWidth = 1.5 + rnd() * 4;
      g.beginPath();
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        const rr = wobble(r, a, k);
        if (i) g.lineTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr);
        else g.moveTo(c + Math.cos(a) * rr, c + Math.sin(a) * rr);
      }
      g.stroke();
    }
    // strands lying round the rings
    g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {
      const r = Math.sqrt(rnd()) * c;
      const a = rnd() * Math.PI * 2;
      const len = (6 + rnd() * 18) / Math.max(r, 20);
      g.strokeStyle = rnd() < 0.45 ? `rgba(100, 70, 25, ${0.25 + rnd() * 0.3})` : `rgba(245, 225, 160, ${0.3 + rnd() * 0.4})`;
      g.lineWidth = 0.7 + rnd() * 0.9;
      g.beginPath();
      g.arc(c, c, r, a, a + len);
      g.stroke();
    }
    // the middle, where the roll starts, darker
    const hole = g.createRadialGradient(c, c, 0, c, c, s * 0.08);
    hole.addColorStop(0, 'rgba(70, 50, 20, 0.6)');
    hole.addColorStop(1, 'rgba(70, 50, 20, 0)');
    g.fillStyle = hole;
    g.fillRect(0, 0, s, s);
  });
}

/** Wood (the stands, posts, the tower): long grain running along the piece, knots here and there, in `base`'s colour. */
function woodTexture(base, seed) {
  return canvasTexture(256, (g, s) => {
    const rnd = seeded(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    // the planks' grain: wavering lines running up (boxes stretch their faces, so up is along the piece)
    for (let i = 0; i < 160; i++) {
      let x = rnd() * s;
      const k = (rnd() - 0.5) * 0.5;
      g.strokeStyle = shade(base, k, 0.25 + rnd() * 0.35);
      g.lineWidth = 0.6 + rnd() * 2.2;
      const phase = rnd() * 6;
      const amp = 0.5 + rnd() * 2;
      wrapped(s, (dx) => {
        g.beginPath();
        for (let y = -4; y <= s + 4; y += 4) {
          const px = x + dx + Math.sin(y / 30 + phase) * amp;
          if (y < 0) g.moveTo(px, y);
          else g.lineTo(px, y);
        }
        g.stroke();
      });
    }
    // knots: dark ovals with the grain's rings round them
    for (let i = 0; i < 5; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      for (let r = 7; r > 0; r -= 1.5) {
        g.strokeStyle = shade(base, -0.2 - (7 - r) * 0.05, 0.5);
        g.lineWidth = 1;
        wrapped(s, (dx, dy) => {
          g.beginPath();
          g.ellipse(x + dx, y + dy, r * 0.6, r * 1.6, 0, 0, Math.PI * 2);
          g.stroke();
        });
      }
    }
  });
}

/** Ground cover (gravel): `base` with `n` stones or pebbles of size `size` (px), seamless. */
function stonesTexture(base, seed, n, size) {
  return (repeat) =>
    canvasTexture(
      512,
      (g, s) => {
        const rnd = seeded(seed);
        g.fillStyle = base;
        g.fillRect(0, 0, s, s);
        for (let i = 0; i < n; i++) {
          const x = rnd() * s;
          const y = rnd() * s;
          const r = size * (0.4 + rnd() * 0.8);
          const rot = rnd() * Math.PI;
          const tone = (rnd() - 0.5) * 0.5;
          wrapped(s, (dx, dy) => {
            if (x + dx < -r || x + dx > s + r || y + dy < -r || y + dy > s + r) return;
            g.fillStyle = 'rgba(0, 0, 0, 0.25)';
            g.beginPath();
            g.ellipse(x + dx + r * 0.2, y + dy + r * 0.25, r, r * 0.7, rot, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = shade(base, tone, 0.9);
            g.beginPath();
            g.ellipse(x + dx, y + dy, r, r * 0.7, rot, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = 'rgba(255, 255, 255, 0.12)';
            g.beginPath();
            g.ellipse(x + dx - r * 0.25, y + dy - r * 0.2, r * 0.45, r * 0.3, rot, 0, Math.PI * 2);
            g.fill();
          });
        }
      },
      repeat,
    );
}
const gravelTexture = stonesTexture('#b3a487', 13, 2600, 3.2);

/**
 * Trodden earth, a seamless tile EARTH_TILE m across: { map, bumpMap }. Soil in soft damp and dry
 * patches, grains, pebbles half sunk in it, and what the woods drop: needles, twigs and leaves.
 * What stands up is drawn into both, light where it's high in the bump map.
 */
const EARTH_TILE = 4;
function earthTextures() {
  const S = 1024;
  const canvas = (fill) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = fill;
    g.fillRect(0, 0, S, S);
    g.lineCap = 'round';
    return g;
  };
  const rnd = seeded(23);
  const col = canvas('#8d7350');
  const bump = canvas('#808080');
  const at = (r, draw) => {
    const x = rnd() * S;
    const y = rnd() * S;
    wrapped(S, (dx, dy) => {
      if (x + dx < -r || x + dx > S + r || y + dy < -r || y + dy > S + r) return;
      draw(x + dx, y + dy);
    });
  };
  const blot = (g, x, y, r, rgb, a) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${rgb}, ${a})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const oval = (g, x, y, rx, ry, rot, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    g.fill();
  };
  // damp hollows and dry, trodden rises
  for (let i = 0; i < 150; i++) {
    const r = 30 + rnd() * 120;
    const dry = rnd() < 0.5;
    const a = 0.12 + rnd() * 0.2;
    at(r, (x, y) => {
      blot(col, x, y, r, dry ? '186, 160, 118' : '78, 58, 38', a);
      blot(bump, x, y, r, dry ? '190, 190, 190' : '60, 60, 60', a);
    });
  }
  // the grain: crumbs of soil, dark and light
  for (let i = 0; i < 16000; i++) {
    const r = 0.6 + rnd() * 1.9;
    const l = rnd();
    const a = 0.25 + rnd() * 0.4;
    at(r, (x, y) => {
      oval(col, x, y, r, r * 0.8, 0, l < 0.55 ? `rgba(66, 48, 31, ${a})` : `rgba(196, 172, 132, ${a})`);
      oval(bump, x, y, r, r * 0.8, 0, l < 0.55 ? `rgba(70, 70, 70, ${a})` : `rgba(185, 185, 185, ${a})`);
    });
  }
  // pebbles, a shadow round each where it sinks in
  for (let i = 0; i < 420; i++) {
    const r = 2 + rnd() ** 3 * 11;
    const flat = 0.6 + rnd() * 0.3;
    const rot = rnd() * Math.PI;
    const l = 42 + rnd() * 24;
    const hue = 28 + rnd() * 14;
    const sat = 6 + rnd() * 14;
    at(r * 1.5, (x, y) => {
      oval(col, x + r * 0.12, y + r * 0.16, r * 1.18, r * flat * 1.22, rot, 'rgba(45, 32, 20, 0.5)');
      oval(col, x, y, r, r * flat, rot, `hsl(${hue}, ${sat}%, ${l}%)`);
      oval(col, x - r * 0.2, y - r * 0.2, r * 0.55, r * flat * 0.5, rot, `hsla(${hue}, ${sat}%, ${l + 14}%, 0.55)`);
      oval(bump, x, y, r * 1.2, r * flat * 1.25, rot, 'rgba(50, 50, 50, 0.6)');
      oval(bump, x, y, r, r * flat, rot, '#b4b4b4');
      oval(bump, x, y, r * 0.6, r * flat * 0.6, rot, '#d8d8d8');
    });
  }
  // needles, and a few twigs
  for (let i = 0; i < 900; i++) {
    const twig = i < 26;
    const len = twig ? 26 + rnd() * 50 : 7 + rnd() * 10;
    const a = rnd() * Math.PI * 2;
    const [ex, ey] = [Math.cos(a) * len, Math.sin(a) * len];
    const bend = (rnd() - 0.5) * len * 0.3;
    const w = twig ? 2 + rnd() * 2 : 0.9 + rnd() * 0.6;
    const tone = twig ? '#56402a' : rnd() < 0.6 ? 'rgba(122, 78, 40, 0.75)' : 'rgba(64, 44, 26, 0.7)';
    const line = (g, x, y, style, width) => {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + ex / 2 - (ey / len) * bend, y + ey / 2 + (ex / len) * bend, x + ex, y + ey);
      g.stroke();
    };
    at(len + 4, (x, y) => {
      if (twig) line(col, x + 1.5, y + 2, 'rgba(35, 24, 14, 0.45)', w + 1);
      line(col, x, y, tone, w);
      line(bump, x, y, twig ? '#d0d0d0' : 'rgba(180, 180, 180, 0.6)', w);
    });
  }
  // fallen leaves: brown, ochre and rust, a rib down each
  for (let i = 0; i < 60; i++) {
    const r = 6 + rnd() * 7;
    const rot = rnd() * Math.PI * 2;
    const fill = ['#7a4f28', '#94692f', '#8a4426', '#6b5a30'][Math.floor(rnd() * 4)];
    const leaf = (g, x, y, style) => {
      g.fillStyle = style;
      g.beginPath();
      g.moveTo(x - Math.cos(rot) * r, y - Math.sin(rot) * r);
      for (const side of [1, -1]) g.quadraticCurveTo(x - Math.sin(rot) * r * 0.8 * side, y + Math.cos(rot) * r * 0.8 * side, x + Math.cos(rot) * r * side, y + Math.sin(rot) * r * side);
      g.fill();
    };
    at(r * 1.5, (x, y) => {
      leaf(col, x + 1.5, y + 2, 'rgba(35, 24, 14, 0.4)');
      leaf(col, x, y, fill);
      col.strokeStyle = 'rgba(50, 32, 18, 0.6)';
      col.lineWidth = 0.9;
      col.beginPath();
      col.moveTo(x - Math.cos(rot) * r, y - Math.sin(rot) * r);
      col.lineTo(x + Math.cos(rot) * r, y + Math.sin(rot) * r);
      col.stroke();
      leaf(bump, x, y, '#b0b0b0');
    });
  }
  const texture = (g, colour) => {
    const tex = new THREE.CanvasTexture(g.canvas);
    if (colour) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  };
  return { map: texture(col, true), bumpMap: texture(bump, false) };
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

/** The light with a solid background: the day's sun. (Each skybox has its own: skies.js.) */
const DAYLIGHT = { sky: '#cfe2f5', ground: '#56632f', hemi: 1.1, sun: '#fff4e0', sunIntensity: 2.4 };

const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#7a5634', 31), roughness: 0.85 });
const darkWood = new THREE.MeshStandardMaterial({ map: woodTexture('#4f3720', 37), roughness: 0.9 });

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
  const stand = []; // (each part's ends, in the target's frame: what an arrow can strike)
  for (const side of [-1, 1]) {
    const l = new THREE.Mesh(leg, wood);
    l.position.set(side * 0.55, 1.0, 0.05);
    l.rotation.z = side * 0.08;
    l.castShadow = true;
    group.add(l);
    const along = new THREE.Vector3(0, 1.05, 0).applyEuler(l.rotation);
    stand.push([l.position.clone().sub(along), l.position.clone().add(along)]);
  }
  // (from the ground behind, up to the boss's back above its middle)
  const foot = new THREE.Vector2(-1.0, 0); // (z, y)
  const top = new THREE.Vector2(-0.19, FACE_HEIGHT + 0.45);
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, foot.distanceTo(top), 0.07), wood);
  strut.position.set(0, (foot.y + top.y) / 2, (foot.x + top.x) / 2);
  strut.rotation.x = Math.atan2(top.x - foot.x, top.y - foot.y);
  stand.push([new THREE.Vector3(0, foot.y, foot.x), new THREE.Vector3(0, top.y, top.x)]);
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
    bossDepth: 0.38,
    stand,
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

/** The trail's earth and stones (made the first time a course has some, then kept). */
let trailMaterials = null;
function trailLooks() {
  trailMaterials ??= {
    earth: new THREE.MeshStandardMaterial({ ...earthTextures(), bumpScale: 2, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    stone: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true }),
  };
  for (const m of Object.values(trailMaterials)) m.userData = SHARED;
  return trailMaterials;
}

/** Across a trail, from its middle (0) to its edge (1): how light the earth is. Two worn treads, a damper middle, dark edges. */
const TREAD = [[0, 0.92], [0.18, 0.98], [0.4, 1.16], [0.62, 1.04], [0.82, 0.78], [1, 0.52]];

/** ...and across a range's shooting box: worn all over, dark only along its front and back. */
const BOX_TREAD = [[0, 1.02], [0.4, 1.1], [0.72, 1], [0.9, 0.8], [1, 0.6]];

/**
 * Trodden earth along `pts` ([[x, z]]), `width` m wide (a trail, or a shooting box), worn as `tread` says: a Group
 * of the ground and the stones lying on it.
 */
function makeTrail(pts, width, tread = TREAD) {
  const looks = trailLooks();
  const rnd = seeded(31);
  const lanes = [...tread.slice(1).reverse().map(([u, k]) => [-u, k]), ...tread];
  const rows = lanes.map(([u]) => pathEdges(pts, (width / 2) * u).left);
  const pos = [];
  const uv = [];
  const colour = [];
  const index = [];
  const lerp = (a, b, t) => a + (b - a) * t;
  // (each lane's lightness wanders along the trail, so the tile doesn't show)
  let line = 0;
  for (let i = 1; i < pts.length; i++) {
    const n = Math.max(1, Math.round(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / 1.5));
    for (let j = i === 1 ? 0 : 1; j <= n; j++) {
      const all = 0.93 + rnd() * 0.14;
      rows.forEach((row, l) => {
        const x = lerp(row[i - 1][0], row[i][0], j / n);
        const z = lerp(row[i - 1][1], row[i][1], j / n);
        const k = lanes[l][1] * all * (0.9 + rnd() * 0.2);
        pos.push(x, 0.004, z);
        uv.push(x / EARTH_TILE, z / EARTH_TILE);
        colour.push(k, k * 0.98, k * 0.94);
      });
      if (line++) {
        const b = line * lanes.length - lanes.length;
        const a = b - lanes.length;
        for (let l = 0; l < lanes.length - 1; l++) index.push(a + l, a + l + 1, b + l, a + l + 1, b + l + 1, b + l);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(index);
  const earth = new THREE.Mesh(geo, looks.earth);
  earth.receiveShadow = true;

  // stones, mostly kicked to the sides, sunk a third into the ground
  const count = Math.round((line * 4 * width) / PATH_WIDTH);
  const stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), looks.stone, count);
  const m = new THREE.Object3D();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const seg = Math.floor(rnd() * line) * lanes.length * 3; // (a row across the trail)
    const u = rnd() < 0.8 ? 0.66 + rnd() * 0.2 : rnd() * 0.66;
    const t = (rnd() < 0.5 ? -u : u) / 2 + 0.5;
    const end = seg + (lanes.length - 1) * 3;
    const r = 0.012 + rnd() ** 3 * 0.045;
    m.position.set(lerp(pos[seg], pos[end], t) + (rnd() - 0.5) * 0.16, r * 0.2, lerp(pos[seg + 2], pos[end + 2], t) + (rnd() - 0.5) * 0.16);
    m.rotation.set(rnd() * 0.5, rnd() * Math.PI * 2, rnd() * 0.5);
    m.scale.set(r * (0.9 + rnd() * 0.6), r * (0.5 + rnd() * 0.3), r);
    m.updateMatrix();
    stones.setMatrixAt(i, m.matrix);
    stones.setColorAt(i, c.setHSL(0.08 + rnd() * 0.04, 0.06 + rnd() * 0.1, 0.24 + rnd() * 0.18));
  }
  stones.receiveShadow = true;
  const trail = new THREE.Group();
  trail.add(earth, stones);
  return trail;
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

/** Hedge and wood: the walls' looks. */
function wallMaterials() {
  // hedge: layered leaves, shadowed deep within and lit at the surface
  const hedge = canvasTexture(
    256,
    (g, s) => {
      const rnd = seeded(11);
      g.fillStyle = '#1f3d1a';
      g.fillRect(0, 0, s, s);
      for (const [n, light] of [[1600, -0.35], [1600, -0.1], [1300, 0.15], [700, 0.4]]) {
        for (let i = 0; i < n; i++) {
          const x = rnd() * s;
          const y = rnd() * s;
          const r = 2 + rnd() * 2.6;
          const rot = rnd() * Math.PI;
          g.fillStyle = shade('#3f7030', light + (rnd() - 0.5) * 0.15, 0.85);
          wrapped(s, (dx, dy) => {
            if (x + dx < -8 || x + dx > s + 8 || y + dy < -8 || y + dy > s + 8) return;
            g.beginPath();
            g.ellipse(x + dx, y + dy, r, r * 0.5, rot, 0, Math.PI * 2);
            g.fill();
          });
        }
      }
      // a few twigs showing through
      for (let i = 0; i < 40; i++) {
        g.strokeStyle = 'rgba(70, 50, 30, 0.5)';
        g.lineWidth = 1;
        const x = rnd() * s;
        const y = rnd() * s;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 14);
        g.stroke();
      }
    },
    [1, 1],
  );
  return {
    hedge: new THREE.MeshStandardMaterial({ map: hedge, roughness: 1 }),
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

  // the ground, everywhere
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ map: grassTexture([180, 180]), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const faceTex = faceTexture();
  const strawTex = strawTexture();
  const baleMat = new THREE.MeshStandardMaterial({ map: strawTex, roughness: 1 });
  baleMat.userData = SHARED;
  const baleEndMat = new THREE.MeshStandardMaterial({ map: baleEndTexture(), roughness: 1 });
  baleEndMat.userData = SHARED;
  const walls = wallMaterials();
  for (const m of Object.values(walls)) m.userData = SHARED;
  const crownMat = new THREE.MeshStandardMaterial({ map: needleTexture(), color: '#a8b8a0', roughness: 0.95 });
  const barkMat = new THREE.MeshStandardMaterial({ map: barkTexture(), roughness: 1 });
  barkMat.userData = SHARED;
  crownMat.userData = SHARED;
  const whiteLine = new THREE.MeshStandardMaterial({ color: '#f4f3ee', roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  whiteLine.userData = SHARED;

  const fog = new THREE.Fog('#cfe0ee', 140, 700);
  scene.fog = fog;
  const pictures = new Map(); // the skies' pictures, by id (each loaded the first time it's wanted)
  let wanted = null;

  const world = {
    targets: [],
    trees: [],
    walls: [],
    bales: [],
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
    /** Solid (a colour, the haze in it), or one of the skyboxes (skies.js), with its own light and haze. */
    setBackground({ background, skybox, solidColor }) {
      wanted = { background, skybox, solidColor };
      const sky = background === 'solid' ? null : skyById(skybox);
      const light = sky?.light ?? DAYLIGHT;
      hemi.color.set(light.sky);
      hemi.groundColor.set(light.ground);
      hemi.intensity = light.hemi;
      sun.color.set(light.sun);
      sun.intensity = light.sunIntensity;
      fog.color.set(sky ? light.fog : solidColor);
      if (!sky) {
        scene.background = new THREE.Color(solidColor);
        return;
      }
      if (!pictures.has(sky.id)) {
        const tex = new THREE.TextureLoader().load(
          `${import.meta.env.BASE_URL}img/${sky.file}`,
          () => world.setBackground(wanted),
          undefined,
          () => console.warn(`[archery] the skybox picture (img/${sky.file}) did not load`),
        );
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        pictures.set(sky.id, tex);
      }
      const picture = pictures.get(sky.id);
      if (!picture.image) {
        scene.background = new THREE.Color(light.fog); // (till the picture comes)
        return;
      }
      scene.background = picture;
      scene.backgroundIntensity = sky.intensity ?? 1;
      if (sky.rotation) scene.backgroundRotation.set(...sky.rotation);
      else scene.backgroundRotation.set(0, (sky.sun - 0.5) * Math.PI * 2 - Math.atan2(SUN.z, SUN.x), 0); // (its sun over the light's)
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
        [1, (11 * 104) / 112],
      );
      const lane = new THREE.Mesh(
        new THREE.PlaneGeometry(68, 112),
        new THREE.MeshStandardMaterial({ map: grassTexture([14, 22], '#5c8d3a'), color: '#ffffff', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }),
      );
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(0, 0.002, -48);
      lane.receiveShadow = true;
      group.add(lane);
      const stripes = new THREE.Mesh( // (as far as the shooting line)
        new THREE.PlaneGeometry(68, 104),
        new THREE.MeshBasicMaterial({ map: laneTex, transparent: true, opacity: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      );
      stripes.rotation.x = -Math.PI / 2;
      stripes.position.set(0, 0.004, -52);
      group.add(stripes);
      // the shooting box: bare earth where you walk, the line in front, white lines round its sides and back (not to be crossed)
      const b = course.bounds;
      const midZ = (b.minZ + b.maxZ) / 2;
      group.add(makeTrail([[b.minX, midZ], [b.maxX, midZ]], b.maxZ - b.minZ, BOX_TREAD));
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

    // a trail: a ribbon of trodden earth (makeTrail) along its points, white lines down its edges and across its ends
    if (course.path) {
      const { left, right } = pathEdges(course.path, PATH_WIDTH / 2);
      group.add(makeTrail(course.path, PATH_WIDTH));
      group.add(groundLine([right[0], ...left], 0.1, whiteLine));
      group.add(groundLine([left.at(-1), ...right.slice().reverse()], 0.1, whiteLine));
    }

    // the garden's floor: a lawn inside the hedges, gravel down its middle
    if (course.id === 'garden') {
      const lawn = new THREE.Mesh(new THREE.PlaneGeometry(61, 75), new THREE.MeshStandardMaterial({ map: grassTexture([16, 20], '#5c8d3a'), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
      lawn.rotation.x = -Math.PI / 2;
      lawn.position.set(0, 0.002, -31);
      lawn.receiveShadow = true;
      group.add(lawn);
      const gravel = new THREE.Mesh(new THREE.PlaneGeometry(6, 74), new THREE.MeshStandardMaterial({ map: gravelTexture([3, 37]), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
      gravel.rotation.x = -Math.PI / 2;
      gravel.position.set(0, 0.004, -31);
      gravel.receiveShadow = true;
      group.add(gravel);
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

    // walls
    world.walls = [...(course.walls ?? []).map((w) => ({ y: 0, ...w }))];
    for (const w of course.walls ?? []) {
      const mesh = new THREE.Mesh(tiledBox(w.w, w.h, w.d, w.kind === 'hedge' ? 1.6 : 2.4), walls[w.kind]);
      mesh.position.set(w.x, (w.y ?? 0) + w.h / 2, w.z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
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
      const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 1, 10);
      trunkGeo.translate(0, 0.5, 0);
      const crownGeo = new THREE.ConeGeometry(1, 1, 14);
      crownGeo.translate(0, 0.5, 0);
      const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, trees.length);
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
    world.bales = [];
    for (const [bx, bz, turn] of course.bales ?? []) {
      const bale = new THREE.Mesh(baleGeo, [baleMat, baleEndMat, baleEndMat]); // (the side, then the two ends)
      bale.rotation.set(0, turn, Math.PI / 2);
      bale.position.set(bx, 0.75, bz);
      bale.castShadow = bale.receiveShadow = true;
      group.add(bale);
      bale.updateMatrixWorld(true);
      world.bales.push({ x: bx, z: bz, toLocal: bale.matrixWorld.clone().invert() }); // (arrows.js: a cylinder, its axis local y)
    }

    // the targets
    world.targets = course.targets.map((def, i) => makeTarget(def, i, faceTex, strawTex, start));
    for (const t of world.targets) group.add(t.group);
  }

  return world;
}
