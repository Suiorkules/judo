// Numeric animation QC over all 150 frames (4 sub-samples each). No rendering.
import { fightAtFrame, contacts, FRAMES, timing } from '../src/fight.js';
import { V, closestSegSeg } from '../src/math.js';
import { L } from '../src/rig.js';

const SUB = 4;
const problems = {};
const note = (kind, f, value) => (problems[kind] ||= []).push([f, value]);

const capsules = (s) => {
  const b = s.bones;
  const up = V(0, 1, 0).applyQuaternion(b.head.q);
  return {
    head: [b.head.p.clone().addScaledVector(up, 0.07), b.head.p.clone().addScaledVector(up, 0.17), 0.12],
    torso: [b.hips.p, b.neck.p, 0.135],
    thighL: [b.thighL.p, b.shinL.p, 0.085],
    thighR: [b.thighR.p, b.shinR.p, 0.085],
    shinL: [b.shinL.p, b.footL.p, 0.06],
    shinR: [b.shinR.p, b.footR.p, 0.06],
  };
};

let prev = null;
const jumps = [];
for (let i = 0; i <= (FRAMES - 1) * SUB; i++) {
  const f = i / SUB;
  const s = fightAtFrame(f);
  for (const who of ['A', 'B']) {
    const me = s[who];
    const other = s[who === 'A' ? 'B' : 'A'];
    const e = me.errors;
    if (e.drop > 0.1) note(`${who} pelvis forced down`, f, e.drop);
    // arms against the opponent's head and torso
    for (const side of ['L', 'R']) {
      const c = capsules(other);
      for (const [part, limit] of [['head', 0.14], ['torso', 0.155]]) {
        const d = closestSegSeg(me.bones['fArm' + side].p, me.hands[side].p, c[part][0], c[part][1]).dist;
        if (d < limit) note(`${who} arm${side} into opponent ${part}`, f, limit - d);
      }
    }
    for (const k of ['handL', 'handR']) if (e[k] > 0.012) note(`${who} ${k} detached`, f, e[k]);
    for (const side of ['L', 'R']) {
      if (s.pose[who].feet[side].planted && e['foot' + side] > 0.004) note(`${who} planted foot${side} unreachable`, f, e['foot' + side]);
      const foot = me.bones['foot' + side].p;
      if (foot.y < L.ankle - 0.012) note(`${who} foot${side} below ground`, f, foot.y);
      const knee = me.bones['shin' + side].p;
      if (knee.y < 0.045) note(`${who} knee${side} below ground`, f, knee.y);
    }
    if (me.sword.tip.y < -0.03) note(`${who} sword through floor`, f, me.sword.tip.y);
    // blade against both bodies
    for (const [label, body] of [['own', me], ['opponent', other]]) {
      for (const [part, [p, q, r]] of Object.entries(capsules(body))) {
        const d = closestSegSeg(me.sword.hilt.clone().addScaledVector(me.sword.dir, 0.08), me.sword.tip, p, q).dist;
        if (d < r - 0.015) note(`${who} blade into ${label} ${part}`, f, r - d);
      }
    }
    // wrists against own head
    const head = capsules(me).head;
    for (const h of ['L', 'R']) {
      const d = closestSegSeg(me.hands[h].p, me.hands[h].p.clone().addScalar(1e-4), head[0], head[1]).dist;
      if (d < 0.14) note(`${who} hand${h} in own head`, f, 0.14 - d);
    }
  }
  // fighters' bodies must not interpenetrate
  const ca = capsules(s.A);
  const cb = capsules(s.B);
  for (const [na, [p, q, r]] of Object.entries(ca))
    for (const [nb, [p2, q2, r2]] of Object.entries(cb)) {
      const d = closestSegSeg(p, q, p2, q2).dist;
      if (d < r + r2 - 0.03) note(`bodies ${na}/${nb}`, f, r + r2 - d);
    }
  // teleport / snapping joints
  if (prev && f % 1 === 0) {
    for (const who of ['A', 'B'])
      for (const bone of ['hips', 'head', 'fArmL', 'fArmR', 'shinL', 'shinR']) {
        const d = s[who].bones[bone].p.distanceTo(prev[who].bones[bone].p);
        if (d > 0.36) jumps.push([f, who, bone, d.toFixed(2)]);
      }
  }
  if (f % 1 === 0) prev = s;
}

// Blades must never pass through each other. Sampled 24x per frame: a flip of
// line orientation while the two segments are touching is a pass-through.
let last = null;
for (let i = 0; i <= (FRAMES - 1) * 24; i++) {
  const f = i / 24;
  const { A, B } = fightAtFrame(f);
  const a = A.sword;
  const b = B.sword;
  const c = closestSegSeg(a.hilt, a.tip, b.hilt, b.tip);
  const orient = Math.sign(a.dir.clone().cross(b.dir).dot(b.hilt.clone().sub(a.hilt)));
  const inside = c.s > 0.002 && c.s < 0.998 && c.t > 0.002 && c.t < 0.998;
  if (last && inside && last.inside && orient !== last.orient && c.dist < 0.045 && last.dist < 0.045)
    note('blades pass through', Math.round(f * 4) / 4, c.dist);
  last = { orient, inside, dist: c.dist };
}

const ranges = (list) => {
  const out = [];
  for (const [f, v] of list) {
    const last = out[out.length - 1];
    if (last && f - last[1] <= 0.5) {
      last[1] = f;
      last[2] = Math.max(last[2], v);
    } else out.push([f, f, v]);
  }
  return out.map(([a, b, v]) => `${a}-${b} (${v.toFixed(3)})`).join(', ');
};

console.log('--- contacts');
for (const c of contacts())
  console.log(`${c.id} f${c.frame} gap=${(c.gap * 1000).toFixed(1)}mm alongA=${(c.alongA * L.blade).toFixed(2)}m alongB=${(c.alongB * L.blade).toFixed(2)}m`);
console.log('--- problems');
for (const [k, v] of Object.entries(problems)) console.log(k.padEnd(36), ranges(v));
if (!Object.keys(problems).length) console.log('none');
console.log('--- joint jumps > 36cm/frame:', JSON.stringify(jumps));
console.log('--- warp check', [17, 18, 19, 20, 22, 120, 121, 123, 124, 127].map((f) => `${f}>${timing.warp(f).toFixed(2)}`).join(' '));
