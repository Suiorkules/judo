// Assembles the choreography into "pose of both fighters at output frame f".
import { CLASHES, FIGHTERS, TIMING } from './choreography.js';
import { compileFighter, makeTiming } from './combat.js';
import { solve, L } from './rig.js';
import { V, closestSegSeg, smooth } from './math.js';

export const FPS = 30;
export const FRAMES = 150;

export const timing = makeTiming(TIMING);
const samplers = {
  A: compileFighter(FIGHTERS.A, CLASHES, 1),
  B: compileFighter(FIGHTERS.B, CLASHES, -1),
};

const GAP = 0.011;
const lineSide = (pa, pb) => {
  const n = pa.dir.clone().cross(pb.dir);
  return n.lengthSq() < 1e-6 ? 0 : n.normalize().dot(pb.hilt.clone().sub(pa.hilt));
};
// Which side of each other the blades approach every clash from.
const approach = CLASHES.map((c) => ({ t: c.t, side: Math.sign(lineSide(samplers.A(c.t - 1.6), samplers.B(c.t - 1.6))) || 1 }));

/**
 * Blade-on-blade constraint: around a contact the blades stay on the side they
 * arrived from (they touch and rebound, they never pass through).
 */
function keepBladesApart(t, pa, pb) {
  for (const c of approach) {
    const w = smooth(c.t - 4, c.t - 1.5, t) * (1 - smooth(c.t + 3.5, c.t + 8, t));
    if (w <= 0) continue;
    for (let it = 0; it < 4; it++) {
      const a = pa.dir.clone().normalize();
      const b = pb.dir.clone().normalize();
      const hit = closestSegSeg(
        pa.hilt, pa.hilt.clone().addScaledVector(a, L.blade),
        pb.hilt, pb.hilt.clone().addScaledVector(b, L.blade),
      );
      const interior = smooth(0, 0.05, hit.s) * (1 - smooth(0.95, 1, hit.s)) * smooth(0, 0.05, hit.t) * (1 - smooth(0.95, 1, hit.t));
      const n = a.clone().cross(b).normalize();
      const push = GAP - c.side * n.dot(pb.hilt.clone().sub(pa.hilt));
      const k = w * interior;
      if (push <= 0 || k <= 0) break;
      const d = (c.side * push * k) / 2;
      pa.dir = hit.c1.clone().addScaledVector(n, -d).sub(pa.hilt).normalize();
      pb.dir = hit.c2.clone().addScaledVector(n, d).sub(pb.hilt).normalize();
    }
  }
}

/** Solved fighters at choreography time `t` (already warped). */
export function fightAt(t) {
  const pa = samplers.A(t);
  const pb = samplers.B(t);
  pa.look = V(pb.hips[0], pb.hips[1] + 0.66, pb.hips[2]);
  pb.look = V(pa.hips[0], pa.hips[1] + 0.66, pa.hips[2]);
  keepBladesApart(t, pa, pb);
  return { A: solve(pa), B: solve(pb), pose: { A: pa, B: pb } };
}

/** Solved fighters at output frame `f` (fractional frames allowed). */
export const fightAtFrame = (f) => fightAt(timing.warp(f));

/** Contacts with the point measured on the solved blades (where sparks spawn). */
export function contacts() {
  return CLASHES.map((c) => {
    const s = fightAt(c.t);
    const hit = closestSegSeg(s.A.sword.hilt, s.A.sword.tip, s.B.sword.hilt, s.B.sword.tip);
    return {
      id: c.id,
      frame: c.t,
      strength: c.strength,
      point: hit.c1.clone().add(hit.c2).multiplyScalar(0.5),
      gap: hit.dist,
      alongA: hit.s,
      alongB: hit.t,
    };
  });
}
