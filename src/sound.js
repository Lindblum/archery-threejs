// Every sound, synthesized (Web Audio), scaled by Accessibility → Volume: the shared menu tick
// (threejs-ui: grid-game-threejs's, a 35 ms sine gliding from F♯6 to F6) and the game's own,
// the bow's creak as it's pulled, the string's twang, the arrow's hits and the round's beeps.
//
// The browser holds audio back until the page has had a click or a key: the context is made on
// the first one (initSound), so the first press's tick isn't lost.

const TICK = { f0: 1479.98, f1: 1396.91, dur: 0.035, gain: 0.05 };
const MIN_GAP_MS = 40;

let ctx = null;
let out = null;
let volume = 1;
let last = -Infinity;
let noiseBuffer = null;

function audio() {
  if (volume <= 0) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = volume;
    out.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx.state === 'running' ? ctx : null;
}

/** One second of white noise, made once. */
function noise(c) {
  if (!noiseBuffer) {
    noiseBuffer = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  return src;
}

/** A gain node with an attack-then-decay envelope (`peak` at `attack` s, gone by `dur` s), into the output. */
function envelope(c, t, peak, attack, dur) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}

/** Accessibility → Volume: 0 (off) to 1. */
export function setVolume(v) {
  volume = Math.max(0, Math.min(1, v || 0));
  if (out) out.gain.value = volume;
}

/** The menu tick: a press, or a step through a menu. */
export function playTick() {
  const now = performance.now();
  if (now - last < MIN_GAP_MS) return;
  last = now;
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(TICK.f0, t);
  o.frequency.exponentialRampToValueAtTime(TICK.f1, t + TICK.dur);
  o.connect(envelope(c, t, TICK.gain, 0.008, TICK.dur));
  o.start(t);
  o.stop(t + TICK.dur + 0.02);
}

/**
 * The bow's creak while it's pulled: filtered noise whose pitch and loudness follow the pull.
 * Returns { set(pull 0..1, pulling), stop() }.
 */
export function startCreak() {
  const c = audio();
  if (!c) return { set() {}, stop() {} };
  const src = noise(c);
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 9;
  band.frequency.value = 300;
  const g = c.createGain();
  g.gain.value = 0;
  src.connect(band).connect(g).connect(out);
  src.start();
  return {
    set(pull, pulling) {
      const t = c.currentTime;
      band.frequency.setTargetAtTime(250 + pull * 500, t, 0.05);
      g.gain.setTargetAtTime(pulling && pull < 0.999 ? 0.05 + pull * 0.05 : 0, t, 0.04);
    },
    stop() {
      g.gain.setTargetAtTime(0, c.currentTime, 0.02);
      src.stop(c.currentTime + 0.15);
    },
  };
}

/** The string's twang as an arrow's loosed: lower and louder the harder it was pulled. */
export function playLoose(pull) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(160 + pull * 60, t);
  o.frequency.exponentialRampToValueAtTime(90, t + 0.25);
  o.connect(envelope(c, t, 0.12 + 0.18 * pull, 0.004, 0.3));
  o.start(t);
  o.stop(t + 0.35);
  // the whoosh of the arrow leaving
  const n = noise(c);
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  n.connect(hp).connect(envelope(c, t, 0.04 + 0.06 * pull, 0.01, 0.22));
  n.start(t);
  n.stop(t + 0.25);
}

/** An arrow striking: 'target' (a thump into straw), 'wood', or 'ground' (a dull thud). */
export function playHit(kind, loudness = 1) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  const n = noise(c);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = kind === 'wood' ? 2400 : kind === 'target' ? 900 : 500;
  n.connect(lp).connect(envelope(c, t, (kind === 'ground' ? 0.12 : 0.3) * loudness, 0.003, kind === 'wood' ? 0.08 : 0.16));
  n.start(t);
  n.stop(t + 0.2);
  if (kind !== 'ground') {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(kind === 'wood' ? 520 : 130, t);
    o.frequency.exponentialRampToValueAtTime(kind === 'wood' ? 380 : 70, t + 0.12);
    o.connect(envelope(c, t, 0.25 * loudness, 0.003, 0.15));
    o.start(t);
    o.stop(t + 0.2);
  }
}

/** A short chime: `notes` (Hz) one after another, `gap` s apart. */
function chime(notes, gap = 0.09, gain = 0.08, dur = 0.35) {
  const c = audio();
  if (!c) return;
  notes.forEach((f, i) => {
    const t = c.currentTime + i * gap;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(envelope(c, t, gain, 0.01, dur));
    o.start(t);
    o.stop(t + dur + 0.05);
  });
}

/**
 * The game pausing (`down`: three soft notes falling, A5 E5 C5) or going on again (rising, C5 E5 A5):
 * physics-sandbox-threejs's.
 */
let lastPause = -Infinity;
export function playPauseChime(down) {
  const now = performance.now();
  if (now - lastPause < 80) return; // (a quick flip back and forth: once)
  lastPause = now;
  chime(down ? [880, 659.25, 523.25] : [523.25, 659.25, 880], 0.055, 0.018, 0.16);
}

/** A target scored: a rising chime, brighter for a ten. */
export const playScore = (ring) => chime(ring >= 10 ? [784, 988, 1175, 1568] : ring >= 8 ? [784, 988, 1175] : [659, 784]);
/** The countdown's beeps (`go`: the last, higher). */
export const playBeep = (go) => chime([go ? 1046.5 : 523.25], 0, 0.1, go ? 0.45 : 0.18);
/** The round over (`cleared`: every target hit). */
export const playEnd = (cleared) => chime(cleared ? [523.25, 659.25, 784, 1046.5, 1318.5] : [659.25, 523.25, 392], 0.13, 0.09, 0.5);
/** Ten seconds left: a low tick each second. */
export const playWarn = () => chime([440], 0, 0.06, 0.12);

/** The page's first click or key lets the audio play. Returns the undo. */
/** Wakes the sound (a gesture the page doesn't hear: an XR session's select or squeeze). */
export const wakeSound = () => audio();

export function initSound() {
  const wake = () => audio();
  window.addEventListener('pointerdown', wake, { capture: true });
  window.addEventListener('keydown', wake, { capture: true });
  return () => {
    window.removeEventListener('pointerdown', wake, { capture: true });
    window.removeEventListener('keydown', wake, { capture: true });
  };
}
