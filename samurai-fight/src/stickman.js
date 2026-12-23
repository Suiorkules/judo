// Stickman version of the two fighters. Same rig, same `apply(state)` as
// buildSamurai, so choreography, camera, effects and sound stay untouched.
import * as THREE from 'three';
import { toon } from './toon.js';
import { buildKatana, PALETTES } from './characters.js';
import { V } from './math.js';

const LOOKS = {
  A: { body: '#2a47a0', joint: '#2a47a0', band: '#eef1fb', eye: '#8fc0ff' },
  B: { body: '#211d26', joint: '#efb535', band: '#f6c244', eye: '#ffbe3d' },
};

// [from, to, radius at from, radius at to]
const LIMBS = [
  ['hips', 'spine', 0.052, 0.05], ['spine', 'chest', 0.05, 0.052], ['chest', 'neck', 0.052, 0.045], ['neck', 'head', 0.038, 0.038],
  ...['L', 'R'].flatMap((s) => [
    ['neck', 'uArm' + s, 0.044, 0.044], ['uArm' + s, 'fArm' + s, 0.044, 0.037], ['fArm' + s, 'hand' + s, 0.037, 0.03],
    ['hand' + s, 'fist' + s, 0.03, 0.03],
    ['hips', 'thigh' + s, 0.052, 0.052], ['thigh' + s, 'shin' + s, 0.056, 0.044], ['shin' + s, 'foot' + s, 0.044, 0.034],
  ]),
];

const HEAD = V(0, 0.098, 0.006); // head centre, from the head bone
const UP = V(0, 1, 0);

export function buildStickman(who) {
  const look = LOOKS[who];
  const body = toon(look.body, { rim: 0.95, flat: false });
  const joint = toon(look.joint, { rim: 0.8, flat: false, emissive: who === 'B' ? '#3d2800' : undefined });
  const band = toon(look.band, { outline: 0.0026, rim: 0.4, side: THREE.DoubleSide });
  const eye = toon(look.eye, { outline: 0, rim: 0, emissive: look.eye });
  const group = new THREE.Group();

  const mesh = (geo, mat, parent = group, p = [0, 0, 0], r = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p);
    m.rotation.set(...r);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };
  const ball = (r, mat, parent) => mesh(new THREE.SphereGeometry(r, 16, 12), mat, parent);

  // tapered tubes, stretched between two joints every frame
  const limbs = LIMBS.map(([from, to, r0, r1]) => ({
    from, to, m: mesh(new THREE.CylinderGeometry(r1, r0, 1, 12, 1, true), body),
  }));
  // round joints hide the tube ends
  const joints = {};
  const addJoint = (name, r, mat) => (joints[name] = ball(r, mat));
  addJoint('hips', 0.062, body);
  addJoint('spine', 0.05, body);
  addJoint('chest', 0.053, body);
  addJoint('neck', 0.048, body);
  for (const s of ['L', 'R']) {
    addJoint('uArm' + s, 0.052, joint);
    addJoint('fArm' + s, 0.043, joint);
    addJoint('hand' + s, 0.033, body);
    addJoint('fist' + s, 0.046, joint);
    addJoint('thigh' + s, 0.058, body);
    addJoint('shin' + s, 0.051, joint);
    addJoint('foot' + s, 0.038, body);
  }

  const feet = {};
  for (const s of ['L', 'R']) {
    const g = new THREE.Group();
    group.add(g);
    // capsule shoe: its underside sits on the same plane as the samurai's sole
    const shoe = mesh(new THREE.CapsuleGeometry(0.038, 0.15, 6, 12), body, g, [0, -0.045, 0.055], [Math.PI / 2, 0, 0]);
    shoe.scale.set(1.25, 1, 1);
    feet[s] = g;
  }

  const head = new THREE.Group();
  group.add(head);
  const c = new THREE.Group();
  c.position.copy(HEAD);
  head.add(c);
  ball(0.128, body, c);
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.046, 0.014, 0.012), eye, c, [s * 0.04, -0.012, 0.122], [0, s * 0.3, s * 0.3]);
  mesh(new THREE.CylinderGeometry(0.129, 0.132, 0.034, 24, 1, true), band, c, [0, 0.033, -0.004], [-0.1, 0, 0]);
  mesh(new THREE.BoxGeometry(0.042, 0.036, 0.03), band, c, [0, 0.026, -0.138]);

  const belt = new THREE.Group();
  group.add(belt);
  mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 16), who === 'B' ? joint : band, belt, [0, 0.055, 0]);

  const katana = buildKatana(PALETTES[who]);
  group.add(katana);

  const apply = (state) => {
    const b = state.bones;
    const at = {};
    for (const name in b) at[name] = b[name].p;
    at.head = HEAD.clone().applyQuaternion(b.head.q).add(b.head.p);
    for (const s of ['L', 'R']) at['fist' + s] = state.hands[s].p;

    for (const { from, to, m } of limbs) {
      const d = at[to].clone().sub(at[from]);
      const len = d.length();
      m.position.copy(at[from]).addScaledVector(d, 0.5);
      m.scale.set(1, Math.max(len, 1e-4), 1);
      m.quaternion.setFromUnitVectors(UP, d.divideScalar(len || 1));
    }
    for (const name in joints) joints[name].position.copy(at[name]);
    for (const s of ['L', 'R']) {
      feet[s].position.copy(b['foot' + s].p);
      feet[s].quaternion.copy(b['foot' + s].q);
    }
    head.position.copy(b.head.p);
    head.quaternion.copy(b.head.q);
    belt.position.copy(b.hips.p);
    belt.quaternion.copy(b.hips.q);
    katana.position.copy(state.sword.hilt);
    katana.quaternion.copy(state.sword.q);
  };

  return { group, apply };
}
