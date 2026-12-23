import * as THREE from 'three';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const Q = () => new THREE.Quaternion();
export const DEG = Math.PI / 180;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

// Deterministic random numbers: every render of a frame must be identical.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Keyframe track: cubic Hermite with per-key easing, never linear by default.
 * key = {t, v: number[], m?: 'auto'|'stop'|'hit'|'thru'}
 *  auto - eased, no overshoot      stop - comes to rest (anticipation, pose)
 *  hit  - accelerates into the key and leaves it fast (impact)
 *  thru - keeps momentum through the key (arcs, spins, runs)
 */
export function makeTrack(keys) {
  const ks = [...keys].sort((a, b) => a.t - b.t);
  const n = ks.length;
  const dim = ks[0].v.length;
  const sec = (i, c) => (ks[i + 1].v[c] - ks[i].v[c]) / (ks[i + 1].t - ks[i].t);
  const min = [];
  const mout = [];
  for (let i = 0; i < n; i++) {
    const mode = ks[i].m || 'auto';
    min.push(new Array(dim).fill(0));
    mout.push(new Array(dim).fill(0));
    for (let c = 0; c < dim; c++) {
      const s0 = i > 0 ? sec(i - 1, c) : null;
      const s1 = i < n - 1 ? sec(i, c) : null;
      let a = 0;
      let b = 0;
      if (mode === 'stop') {
        a = b = 0;
      } else if (mode === 'hit') {
        a = (s0 ?? 0) * 1.9;
        b = (s1 ?? 0) * 1.6;
      } else if (s0 === null) {
        a = b = mode === 'thru' ? s1 : 0;
      } else if (s1 === null) {
        a = b = mode === 'thru' ? s0 : 0;
      } else {
        const d0 = ks[i].t - ks[i - 1].t;
        const d1 = ks[i + 1].t - ks[i].t;
        let m = (s0 * d1 + s1 * d0) / (d0 + d1);
        if (mode !== 'thru') {
          if (s0 * s1 <= 0) m = 0;
          else m = Math.sign(m) * Math.min(Math.abs(m), 3 * Math.abs(s0), 3 * Math.abs(s1));
        }
        a = b = m;
      }
      min[i][c] = a;
      mout[i][c] = b;
    }
  }
  return (t) => {
    if (t <= ks[0].t) return ks[0].v.slice();
    if (t >= ks[n - 1].t) return ks[n - 1].v.slice();
    let i = 0;
    while (t > ks[i + 1].t) i++;
    const h = ks[i + 1].t - ks[i].t;
    const u = (t - ks[i].t) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    const out = new Array(dim);
    for (let c = 0; c < dim; c++) {
      out[c] =
        (2 * u3 - 3 * u2 + 1) * ks[i].v[c] +
        (u3 - 2 * u2 + u) * h * mout[i][c] +
        (-2 * u3 + 3 * u2) * ks[i + 1].v[c] +
        (u3 - u2) * h * min[i + 1][c];
    }
    return out;
  };
}

/** Closest points between segments p1-q1 and p2-q2. */
export function closestSegSeg(p1, q1, p2, q2) {
  const d1 = q1.clone().sub(p1);
  const d2 = q2.clone().sub(p2);
  const r = p1.clone().sub(p2);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  const c = d1.dot(r);
  const b = d1.dot(d2);
  const den = a * e - b * b;
  let s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
  let t = (b * s + f) / e;
  if (t < 0) {
    t = 0;
    s = clamp(-c / a, 0, 1);
  } else if (t > 1) {
    t = 1;
    s = clamp((b - c) / a, 0, 1);
  }
  const c1 = p1.clone().addScaledVector(d1, s);
  const c2 = p2.clone().addScaledVector(d2, t);
  return { c1, c2, s, t, dist: c1.distanceTo(c2) };
}
