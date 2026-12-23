// Shot list + auto-framing. Each shot gives an angle and lens; distance and aim
// are solved from where the fighters really are, so both stay readable.
import * as THREE from 'three';
import { fightAtFrame, FRAMES } from './fight.js';
import { V, makeTrack, clamp, DEG, rng } from './math.js';

const k = (t, az, el, fov, mx, my, m) => ({ t, v: [az, el, fov, mx, my], m });

// az: degrees from +Z toward +X. el: negative looks up. mx/my: how much of the frame the action may fill.
export const SHOTS = [
  { from: 0, to: 19, name: 'low tracking rush', focus: 'both',
    keys: [k(0, -70, -7, 46, 0.86, 0.66), k(11, -50, -8, 46, 0.86, 0.66, 'thru'), k(19, -26, -6, 44, 0.9, 0.64)] },
  { from: 20, to: 44, name: 'shoulder-level exchange', focus: 'both',
    keys: [k(20, 40, 6, 40, 0.95, 0.7), k(32, 27, 5, 40, 0.97, 0.7, 'thru'), k(44, 14, 5, 40, 0.95, 0.68)] },
  { from: 45, to: 69, name: 'near miss', focus: 'miss',
    keys: [k(45, 6, 2, 44, 0.86, 0.6), k(56, -14, -1, 44, 0.9, 0.58), k(63, -26, -1, 44, 0.9, 0.58), k(69, -8, 3, 42, 0.88, 0.62)] },
  { from: 70, to: 99, name: '90 degree orbit', focus: 'both',
    keys: [k(70, 30, 7, 42, 0.97, 0.68), k(76, 27, 7, 42, 0.97, 0.68), k(99, -73, 9, 42, 0.98, 0.66)] },
  { from: 100, to: 129, name: 'low angle collision', focus: 'both',
    keys: [k(100, 62, -9, 50, 0.95, 0.66), k(111, 52, -11, 50, 1.0, 0.7, 'thru'), k(120, 8, -10, 48, 0.96, 0.62), k(129, -4, -7, 48, 0.92, 0.62)] },
  { from: 130, to: 149, name: 'finisher', focus: 'both',
    keys: [k(130, -42, 2, 42, 0.98, 0.66), k(139, -4, -1, 42, 0.99, 0.66, 'thru'), k(149, 30, -3, 40, 0.95, 0.64)] },
];

export const shotAt = (f) => SHOTS.find((s) => f >= s.from - 0.5 && f < s.to + 0.5) || SHOTS[SHOTS.length - 1];

function framingPoints(s, focus, f) {
  const pts = [];
  const up = V(0, 1, 0);
  const headTop = (w) => s[w].bones.head.p.clone().addScaledVector(up.clone().applyQuaternion(s[w].bones.head.q), 0.26);
  const along = (w, d) => s[w].sword.hilt.clone().addScaledVector(s[w].sword.dir, d);
  if (focus === 'miss') {
    pts.push(headTop('A'), s.A.bones.hips.p, s.A.bones.shinL.p, s.A.bones.head.p, s.B.sword.hilt, along('B', 0.45), along('B', 0.72), s.B.bones.chest.p);
    return pts;
  }
  for (const w of ['A', 'B']) {
    const b = s[w].bones;
    pts.push(headTop(w), b.footL.p.clone().setY(0), b.footR.p.clone().setY(0), b.hips.p, b.uArmL.p, b.uArmR.p, s[w].sword.hilt, along(w, 0.45));
  }
  // the closing pose must show the whole blade
  if (f >= 141) pts.push(s.A.sword.tip);
  return pts;
}

function frame(points, az, el, fov, mx, my) {
  const fwd = V(-Math.cos(el * DEG) * Math.sin(az * DEG), -Math.sin(el * DEG), -Math.cos(el * DEG) * Math.cos(az * DEG));
  const right = fwd.clone().cross(V(0, 1, 0)).normalize();
  const up = right.clone().cross(fwd);
  const tv = Math.tan((fov / 2) * DEG);
  const th = tv * (9 / 16);
  const target = new THREE.Box3().setFromPoints(points).getCenter(V());
  let d = 4;
  for (let it = 0; it < 6; it++) {
    d = 1.6;
    for (const p of points) {
      const q = p.clone().sub(target);
      const z = q.dot(fwd);
      d = Math.max(d, Math.abs(q.dot(right)) / (mx * th) - z, Math.abs(q.dot(up)) / (my * tv) - z);
    }
    // recentre on the projected extents
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const p of points) {
      const q = p.clone().sub(target);
      const z = d + q.dot(fwd);
      const x = q.dot(right) / (z * th);
      const y = q.dot(up) / (z * tv);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    target.addScaledVector(right, ((x0 + x1) / 2) * d * th).addScaledVector(up, ((y0 + y1) / 2) * d * tv);
  }
  return { target, d, fwd };
}

export function bakeCamera(events) {
  const raw = [];
  for (let f = 0; f < FRAMES; f++) {
    const shot = shotAt(f);
    const [az, el, fov, mx, my] = makeTrack(shot.keys)(f);
    const s = fightAtFrame(f);
    const r = frame(framingPoints(s, shot.focus, f), az, el, fov, mx, my);
    raw.push({ shot, az, el, fov, target: r.target, d: r.d });
  }
  // Gaussian smoothing inside each shot only (cuts stay cuts).
  const smoothed = raw.map((c, f) => {
    let w = 0;
    let d = 0;
    const target = V();
    for (let j = -7; j <= 7; j++) {
      // reflect at the shot edges so tracking does not stall there
      let i = f + j;
      const { from, to } = c.shot;
      let v;
      if (i < from || i > to) {
        const m = clamp(2 * (i < from ? from : to) - i, from, to);
        const e = raw[i < from ? from : to];
        v = { target: e.target.clone().multiplyScalar(2).sub(raw[m].target), d: 2 * e.d - raw[m].d };
      } else v = raw[i];
      const g = Math.exp(-(j * j) / (2 * 3.2 * 3.2));
      w += g;
      d += v.d * g;
      target.addScaledVector(v.target, g);
    }
    d /= w;
    target.divideScalar(w);
    return { ...c, target, d: Math.max(d, c.d * 0.96) };
  });

  const kicks = [
    ...events.hits.map((h) => ({ f: h.frame, amp: h.strength >= 2 ? 0.12 : h.frame === 17 ? 0.05 : 0.016 * h.strength + 0.006, decay: h.strength >= 2 ? 6 : 11 })),
    { f: 146, amp: 0.022, decay: 11 },
  ];
  const r = rng(99);
  const noise = Array.from({ length: 600 }, () => [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]);
  const shake = (f) => {
    const out = V();
    for (const kk of kicks) {
      const age = (f - kk.f) / 30;
      if (age < 0 || age > 1) continue;
      const x = (f - kk.f) * 1.7 + kk.f;
      const i = Math.floor(x);
      const u = x - i;
      const a = noise[i % 600];
      const b = noise[(i + 1) % 600];
      const env = kk.amp * Math.exp(-age * kk.decay);
      out.add(V(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u).multiplyScalar(env));
    }
    return out;
  };

  const lerp = (a, b, u) => a + (b - a) * u;
  /** Pose the camera at (fractional) frame t, never blending across a cut. */
  return function apply(camera, t, frameNo) {
    const shot = shotAt(frameNo);
    const x = clamp(t, shot.from, shot.to);
    const i = Math.floor(x);
    const j = Math.min(i + 1, shot.to);
    const u = x - i;
    const a = smoothed[i];
    const b = smoothed[j];
    const az = lerp(a.az, b.az, u);
    const el = lerp(a.el, b.el, u);
    const target = a.target.clone().lerp(b.target, u);
    const d = lerp(a.d, b.d, u);
    const pos = V(Math.cos(el * DEG) * Math.sin(az * DEG), Math.sin(el * DEG), Math.cos(el * DEG) * Math.cos(az * DEG))
      .multiplyScalar(d)
      .add(target);
    pos.y = Math.max(pos.y, 0.2);
    const jolt = shake(t);
    camera.position.copy(pos).add(jolt);
    camera.up.set(0, 1, 0);
    camera.lookAt(target.clone().addScaledVector(jolt, 0.35));
    camera.fov = lerp(a.fov, b.fov, u);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  };
}
