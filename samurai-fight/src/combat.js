// Reusable combat-animation building blocks. A choreography is written with
// these; `compileFighter` turns it into a pose sampler.
import { V, makeTrack, clamp, lerp, smooth, DEG } from './math.js';
import { L, headingBasis } from './rig.js';

export const key = (t, v, m) => ({ t, v, m });

/** Sword key in body space: hilt [left, height, forward], blade direction likewise. */
export const sw = (t, hilt, dir, m) => ({ t, hilt, dir, m });

/** Sword key that must touch the shared contact point of `clash` id. */
export const hit = (clash, hilt, extra = {}) => ({ clash, hilt, m: 'hit', ...extra });

/** A foot planted (locked) from frame `from` to `to` at world x/z. `lift` is the arc used to get there. */
export const plant = (from, to, x, z, yaw, lift = 0.12, extra = {}) => ({ from, to, x, z, yaw, lift, ...extra });

/** Alternating sprint steps: returns plants for one foot. */
export const run = (list, z, yaw) => list.map(([from, to, x, lift = 0.2]) => plant(from, to, x, z, yaw, lift));

function footSampler(plants) {
  return (t) => {
    let i = 0;
    while (i < plants.length - 1 && t >= plants[i + 1].from) i++;
    const a = plants[i];
    const b = plants[i + 1];
    const y = (p) => L.ankle + (p.y || 0);
    // `pivot` lets a locked foot turn on the spot (spins) without sliding
    const yawAt = (p, at) => (p.pivot === undefined ? p.yaw : lerp(p.yaw, p.pivot, smooth(p.to - 5, p.to, at)));
    if (t <= a.to || !b) {
      return { pos: V(a.x, y(a), a.z), yaw: yawAt(a, t), pitch: a.pitch || 0, planted: true, plant: i };
    }
    const u = clamp((t - a.to) / (b.from - a.to), 0, 1);
    const e = u * u * (3 - 2 * u);
    const arc = Math.sin(Math.PI * Math.pow(u, 0.85));
    const pos = V(lerp(a.x, b.x, e), lerp(y(a), y(b), e) + arc * b.lift, lerp(a.z, b.z, e));
    // toe drops while the foot trails, comes up before the strike of the heel
    const pitch = lerp(a.pitch || 0, b.pitch || 0, e) + Math.sin(2 * Math.PI * u) * b.lift * 110;
    return { pos, yaw: lerp(yawAt(a, a.to), b.yaw, e), pitch, planted: false, plant: -1 };
  };
}

/** Body space -> world, for a root position and heading. */
export function toWorld(local, root, heading) {
  const { fwd, left } = headingBasis(heading);
  return V(root[0], 0, root[2]).addScaledVector(left, local[0]).addScaledVector(fwd, local[2]).setY(local[1]);
}
export function dirToWorld(local, heading) {
  const { fwd, left } = headingBasis(heading);
  return left.multiplyScalar(local[0]).addScaledVector(fwd, local[2]).add(V(0, local[1], 0)).normalize();
}
function dirToLocal(world, heading) {
  const { fwd, left } = headingBasis(heading);
  return [world.dot(left), world.y, world.dot(fwd)];
}

/** Gap between blade centre lines at contact: both blades touch, neither passes through. */
const BLADE_GAP = 0.011;

export function compileFighter(spec, clashes, side) {
  const heading = makeTrack(spec.heading.map((k) => ({ t: k.t, v: k.v, m: k.m })));
  const hips = makeTrack(spec.hips);
  const torso = makeTrack(spec.torso);
  const feet = { L: footSampler(spec.feet.L), R: footSampler(spec.feet.R) };

  const swordKeys = spec.sword.map((k) => {
    if (!k.clash) return { t: k.t, v: [...k.hilt, ...k.dir], m: k.m };
    const c = clashes.find((x) => x.id === k.clash);
    const t = c.t;
    const h = heading(t)[0];
    const root = hips(t);
    const hiltW = toWorld(k.hilt, root, h);
    const C = V(...c.point);
    let d = C.clone().sub(hiltW).normalize();
    // nudge the blade to its own side of the contact point
    const other = c.normal ? V(...c.normal) : V(0, 0, 1);
    const n = other.addScaledVector(d, -other.dot(d)).normalize();
    d = C.clone().addScaledVector(n, (side * BLADE_GAP) / 2).sub(hiltW).normalize();
    return { t, v: [...k.hilt, ...dirToLocal(d, h)], m: k.m, rebound: k.rebound ?? 0.42 };
  });
  // Contact rebound: the blade bounces back along the way it came before the
  // follow-through, so a block can never turn into a pass-through.
  const approach = makeTrack(swordKeys);
  const rebounds = swordKeys
    .filter((k) => k.rebound && !swordKeys.some((o) => o.t > k.t && o.t <= k.t + 3))
    .map((k) => {
      const back = approach(k.t - 3);
      return { t: k.t + 2.6, v: k.v.map((x, i) => x + (back[i] - x) * k.rebound) };
    });
  const sword = makeTrack([...swordKeys, ...rebounds]);
  const tilt = spec.headTilt ? makeTrack(spec.headTilt) : () => [0];

  return (t) => {
    const h = heading(t)[0];
    const root = hips(t);
    const s = sword(t);
    return {
      heading: h,
      hips: root,
      torso: torso(t),
      feet: { L: feet.L(t), R: feet.R(t) },
      hilt: toWorld(s.slice(0, 3), root, h),
      dir: dirToWorld(s.slice(3, 6), h),
      headTilt: tilt(t)[0],
    };
  };
}

/**
 * Time remapping. `warp` drives the choreography (flat = hit stop, then a quick
 * catch-up so later beats stay on their frames). `rate` drives secondary motion
 * and particles (slow motion < 1, hit stop ~ 0).
 */
export function makeTiming({ stops, slow }) {
  const pts = [[-60, -60]];
  for (const s of stops) pts.push([s.at, s.at], [s.at + s.hold + 0.45, s.at], [s.at + s.recover, s.at + s.recover]);
  pts.push([220, 220]);
  const warp = (f) => {
    let i = 0;
    while (i < pts.length - 2 && f > pts[i + 1][0]) i++;
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    return y0 + ((y1 - y0) * (f - x0)) / (x1 - x0);
  };
  const rate = (f) => {
    for (const s of stops) if (f > s.at && f <= s.at + s.hold + 0.45) return 0.06;
    let r = 1;
    for (const s of slow) r = lerp(r, s.rate, smooth(s.from - 2, s.from + 1, f) * (1 - smooth(s.to - 1, s.to + 3, f)));
    return r;
  };
  // tau(f): "physical" time in frames, integrated once
  const STEP = 0.05;
  const START = -60;
  const table = [START];
  for (let f = START; f < 220; f += STEP) table.push(table[table.length - 1] + rate(f + STEP / 2) * STEP);
  const tau = (f) => {
    const x = clamp((f - START) / STEP, 0, table.length - 2);
    const i = Math.floor(x);
    return lerp(table[i], table[i + 1], x - i);
  };
  return { warp, rate, tau };
}

export { DEG, smooth };
