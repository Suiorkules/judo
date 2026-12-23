// Synthesizes public/fight.wav from the animation's own event list, so every
// sound starts on the sample of its frame. No external samples.
import * as THREE from 'three';
import { writeFileSync, mkdirSync } from 'node:fs';
import { buildEvents } from '../src/events.js';
import { bakeCamera } from '../src/camera.js';
import { fightAtFrame, FRAMES, FPS, timing } from '../src/fight.js';
import { rng, clamp, smooth } from '../src/math.js';

const SR = 48000;
const N = Math.round((FRAMES / FPS) * SR);
const L = new Float32Array(N);
const R = new Float32Array(N);
const rand = rng(2024);
const noise = () => rand() * 2 - 1;
const at = (frame) => Math.round((frame / FPS) * SR);

const events = buildEvents();
const applyCamera = bakeCamera(events);
const camera = new THREE.PerspectiveCamera(45, 9 / 16, 0.08, 400);
/** Stereo position of a world point as seen at that frame. */
const panOf = (point, frame) => {
  const f = clamp(Math.round(frame), 0, FRAMES - 1);
  applyCamera(camera, f, f);
  return clamp(point.clone().project(camera).x * 0.75, -0.8, 0.8);
};
const put = (i, v, pan = 0) => {
  if (i < 0 || i >= N) return;
  const a = ((pan + 1) * Math.PI) / 4;
  L[i] += v * Math.cos(a) * 1.25;
  R[i] += v * Math.sin(a) * 1.25;
};

// state-variable filter
function svf() {
  let low = 0;
  let band = 0;
  return (x, freq, q) => {
    const f = 2 * Math.sin((Math.PI * Math.min(freq, SR / 6)) / SR);
    low += f * band;
    const high = x - low - band / q;
    band += f * high;
    return { low, band, high };
  };
}

/** Sharp steel-on-steel: click, noise snap and inharmonic ringing partials. */
function clash(frame, pan, strength, seed) {
  const r = rng(seed);
  const big = strength >= 2;
  const i0 = at(frame);
  const amp = 0.19 * Math.min(1.5, 0.55 + 0.45 * strength);
  const base = [1530, 2410, 3180, 4470, 5930, 7810].map((f) => f * (0.93 + r() * 0.16));
  if (big) base.push(640, 985);
  const len = Math.round(SR * (big ? 1.1 : 0.45));
  const parts = base.map((f) => ({ f, ph: r() * 6.28, d: (big ? 3.2 : 9) * (0.6 + r() * 1.1), a: 0.35 + r() * 0.65 }));
  const hp = svf();
  for (let n = 0; n < len; n++) {
    const t = n / SR;
    let v = 0;
    for (const p of parts) v += Math.sin(p.ph + 6.2831853 * p.f * t * (1 + 0.0025 * Math.sin(t * 90))) * p.a * Math.exp(-t * p.d);
    v *= 0.24;
    v += hp(noise(), 3800, 0.8).high * Math.exp(-t * 90) * 1.6;
    if (n < 90) v += (1 - n / 90) * (n % 2 ? -0.9 : 0.9);
    put(i0 + n, v * amp, pan);
  }
}

/** Deep cinematic impact. */
function boom(frame, gain, length = 1.1) {
  const i0 = at(frame);
  const lp = svf();
  let ph = 0;
  for (let n = 0; n < SR * length; n++) {
    const t = n / SR;
    const f = 34 + 55 * Math.exp(-t * 9);
    ph += (6.2831853 * f) / SR;
    const v = Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-t * 3.4) + lp(noise(), 190, 0.8).low * Math.exp(-t * 11) * 1.4;
    put(i0 + n, v * gain, 0);
  }
}

/** Blade through air: band-passed noise whose pitch follows the swing. `peak` is the fastest frame. */
function whoosh(peak, pan0, pan1, gain, { before = 4, after = 3.5, lo = 520, hi = 2600, q = 2.4 } = {}) {
  const i0 = at(peak - before);
  const i1 = at(peak + after);
  const bp = svf();
  for (let i = i0; i < i1; i++) {
    const u = (i - i0) / (at(peak) - i0); // 1 at the peak
    const env = u < 1 ? Math.pow(Math.max(0, u), 2.4) : Math.pow(Math.max(0, 1 - (i - at(peak)) / (i1 - at(peak))), 2);
    const freq = lo + (hi - lo) * env;
    const v = bp(noise(), freq, q).band;
    put(i, v * env * gain, pan0 + ((pan1 - pan0) * (i - i0)) / (i1 - i0));
  }
}

function footstep(frame, pan, strength) {
  const i0 = at(frame);
  const lp = svf();
  const grit = svf();
  let ph = 0;
  for (let n = 0; n < SR * 0.18; n++) {
    const t = n / SR;
    ph += (6.2831853 * (52 + 70 * Math.exp(-t * 40))) / SR;
    const v =
      Math.sin(ph) * Math.exp(-t * 32) * 0.75 +
      lp(noise(), 420, 0.9).low * Math.exp(-t * 45) * 1.6 +
      grit(noise(), 3200, 1.1).band * Math.exp(-t * 24) * 0.28 * (rand() > 0.6 ? 1 : 0.35);
    put(i0 + n, v * 0.2 * strength, pan);
  }
}

// ---- place everything
events.hits.forEach((h, k) => clash(h.frame, panOf(h.point, h.frame), h.strength, 40 + k));
boom(17, 0.22, 0.6);
boom(120, 0.62, 1.0);
boom(146, 0.16, 0.45);

for (const s of events.steps) footstep(s.frame, panOf(s.point, s.frame), Math.min(1.25, s.strength + (s.running ? 0.35 : 0)));
for (const i of events.impacts) footstep(i.frame, panOf(i.point, i.frame), 1.6);

for (const s of events.swings) {
  if (s.frame >= 48 && s.frame <= 66) continue; // the near miss has its own
  const strength = clamp((s.speed - 4) / 12, 0.25, 1);
  whoosh(s.frame, panOf(s.point, s.frame - 3), panOf(s.point, s.frame + 2), 0.2 * strength);
}
// near miss: a long, low, slowed-down pass, then the release
whoosh(57.5, -0.7, 0.7, 0.34, { before: 9, after: 8, lo: 130, hi: 900, q: 3.2 });
whoosh(57.5, -0.6, 0.6, 0.12, { before: 6, after: 6, lo: 900, hi: 3400, q: 5 });
whoosh(65.5, 0.2, 0.7, 0.2, { before: 3, after: 3 });

// cloth: follows how fast arms and legs move; bed of wind underneath
const speed = [];
for (let f = 0; f <= FRAMES; f++) {
  let v = 0;
  for (const w of ['A', 'B'])
    for (const b of ['fArmL', 'fArmR', 'shinL', 'shinR', 'chest'])
      v += fightAtFrame(f - 0.5)[w].bones[b].p.distanceTo(fightAtFrame(f + 0.5)[w].bones[b].p) * 30;
  speed.push(v / 10);
}
const cloth = svf();
const flap = svf();
const wind = svf();
const windR = svf();
let env = 0;
for (let i = 0; i < N; i++) {
  const f = (i / SR) * FPS;
  const k = Math.floor(f);
  const target = smooth(0.35, 4.5, speed[k] + (speed[k + 1] - speed[k]) * (f - k)) * timing.rate(f);
  env += (target - env) * 0.0025;
  const t = i / SR;
  const flutter = 0.65 + 0.35 * Math.sin(t * 61 + Math.sin(t * 17) * 3);
  const c = cloth(noise(), 1500 + 900 * env, 0.9).band * env * flutter * 0.075;
  put(i, c, 0.2 * Math.sin(t * 2.3));
  put(i, flap(noise(), 320, 1.2).band * env * env * 0.06, -0.15);
  const gust = 0.75 + 0.25 * Math.sin(t * 1.9);
  L[i] += wind(noise(), 380 + 90 * Math.sin(t * 0.8), 0.9).low * 0.022 * gust;
  R[i] += windR(noise(), 420 + 90 * Math.cos(t * 0.6), 0.9).low * 0.022 * gust;
}

// ---- master: short fades, soft clip, normalize to -1 dBFS
let peak = 0;
for (let i = 0; i < N; i++) {
  const fade = Math.min(1, i / 96, (N - 1 - i) / (SR * 0.06));
  L[i] = Math.tanh(L[i] * 1.15) * fade;
  R[i] = Math.tanh(R[i] * 1.15) * fade;
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const gain = 0.89 / peak;
const data = Buffer.alloc(44 + N * 4);
data.write('RIFF', 0);
data.writeUInt32LE(36 + N * 4, 4);
data.write('WAVEfmt ', 8);
data.writeUInt32LE(16, 16);
data.writeUInt16LE(1, 20);
data.writeUInt16LE(2, 22);
data.writeUInt32LE(SR, 24);
data.writeUInt32LE(SR * 4, 28);
data.writeUInt16LE(4, 32);
data.writeUInt16LE(16, 34);
data.write('data', 36);
data.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  data.writeInt16LE(Math.round(clamp(L[i] * gain, -1, 1) * 32767), 44 + i * 4);
  data.writeInt16LE(Math.round(clamp(R[i] * gain, -1, 1) * 32767), 46 + i * 4);
}
mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/fight.wav', import.meta.url), data);
console.log('fight.wav', (N / SR).toFixed(3), 's  peak gain', gain.toFixed(2));
console.log('clashes', events.hits.map((h) => h.frame).join(' '));
console.log('steps', events.steps.map((s) => s.frame).join(' '));
console.log('whooshes', events.swings.map((s) => s.frame).join(' '));
