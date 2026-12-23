// Articulated samurai skeleton + full-body IK solver.
// Bind pose: facing +Z, +X is the character's LEFT, limbs hang along -Y.
import * as THREE from 'three';
import { V, Q, clamp, smooth, DEG } from './math.js';

export const L = {
  thigh: 0.45,
  shin: 0.43,
  upperArm: 0.29,
  forearm: 0.27,
  wrist: 0.065, // wrist joint -> centre of the gripping fist
  ankle: 0.085,
  blade: 0.76,
  handR: 0.06, // right fist, behind the guard
  handL: 0.215, // left fist, near the pommel
};

/** Bind-pose world positions. */
export const BIND = {
  hips: [0, 0.985, 0],
  spine: [0, 1.085, 0],
  chest: [0, 1.255, 0],
  neck: [0, 1.5, 0],
  head: [0, 1.585, 0],
  clavL: [0.045, 1.43, 0],
  uArmL: [0.195, 1.43, 0],
  fArmL: [0.195, 1.14, 0],
  handL: [0.195, 0.87, 0],
  clavR: [-0.045, 1.43, 0],
  uArmR: [-0.195, 1.43, 0],
  fArmR: [-0.195, 1.14, 0],
  handR: [-0.195, 0.87, 0],
  thighL: [0.1, 0.965, 0],
  shinL: [0.1, 0.515, 0],
  footL: [0.1, 0.085, 0],
  thighR: [-0.1, 0.965, 0],
  shinR: [-0.1, 0.515, 0],
  footR: [-0.1, 0.085, 0],
};
export const BONES = Object.keys(BIND);
const rel = (child, parent) => V(...BIND[child]).sub(V(...BIND[parent]));

const euler = (yaw, pitch, roll) =>
  Q().setFromEuler(new THREE.Euler(pitch * DEG, yaw * DEG, roll * DEG, 'YXZ'));

/** Orientation whose -Y runs along `dir` and whose +Z leans toward `front`. */
export function aim(dir, front) {
  const y = dir.clone().negate().normalize();
  const z = front.clone().addScaledVector(y, -front.dot(y));
  if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
  z.normalize();
  const x = y.clone().cross(z);
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** Analytic two-bone IK. Returns the middle joint and the (possibly clamped) end. */
export function twoBone(root, target, l1, l2, pole) {
  const d = target.clone().sub(root);
  let len = d.length();
  const dir = d.normalize();
  const max = (l1 + l2) * 0.9995;
  const min = Math.abs(l1 - l2) + 0.06;
  const over = Math.max(0, len - max);
  len = clamp(len, min, max);
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const a = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const mid = root.clone().addScaledVector(dir, a).addScaledVector(p, h);
  const end = root.clone().addScaledVector(dir, len);
  return { mid, end, over, bend: p };
}

export const headingBasis = (yawDeg) => {
  const a = yawDeg * DEG;
  return { fwd: V(Math.sin(a), 0, Math.cos(a)), left: V(Math.cos(a), 0, -Math.sin(a)) };
};

/**
 * pose = {heading, hips:[x,y,z], torso:[hipYaw,hipPitch,spineYaw,spinePitch,chestYaw,chestPitch,roll],
 *         feet:{L:{pos:Vector3,yaw,pitch,planted}, R:{...}}, hilt:Vector3, dir:Vector3,
 *         look:Vector3, knees:{L,R} pole overrides, headTilt}
 */
export function solve(pose) {
  const bones = {};
  const errors = { footL: 0, footR: 0, handL: 0, handR: 0 };
  const set = (name, p, q) => (bones[name] = { p, q });

  const [hipYaw, hipPitch, spYaw, spPitch, chYaw, chPitch, roll] = pose.torso;
  const qRoot = euler(pose.heading, 0, 0);
  const qHips = qRoot.clone().multiply(euler(hipYaw, hipPitch, roll));
  const pHips = V(...pose.hips);

  // Pelvis drop: a planted foot never slides; the centre of mass yields instead.
  const hipDrop = () => {
    let drop = 0;
    for (const s of ['L', 'R']) {
      const foot = pose.feet[s];
      if (!foot.planted) continue;
      const root = pHips.clone().add(rel('thigh' + s, 'hips').applyQuaternion(qHips));
      const dx = Math.hypot(root.x - foot.pos.x, root.z - foot.pos.z);
      const reach = (L.thigh + L.shin) * 0.997;
      const maxY = foot.pos.y + Math.sqrt(Math.max(0.01, reach * reach - dx * dx));
      drop = Math.max(drop, root.y - maxY);
    }
    return drop;
  };
  errors.drop = hipDrop();
  pHips.y -= errors.drop;
  set('hips', pHips, qHips);

  const qSpine = qHips.clone().multiply(euler(spYaw, spPitch, -roll * 0.5));
  const pSpine = pHips.clone().add(rel('spine', 'hips').applyQuaternion(qHips));
  set('spine', pSpine, qSpine);
  const qChest = qSpine.clone().multiply(euler(chYaw, chPitch, -roll * 0.3));
  const pChest = pSpine.clone().add(rel('chest', 'spine').applyQuaternion(qSpine));
  set('chest', pChest, qChest);
  const pNeck = pChest.clone().add(rel('neck', 'chest').applyQuaternion(qChest));

  // Head: eyes stay on the opponent, within anatomical limits.
  const local = pose.look.clone().sub(pNeck).applyQuaternion(qChest.clone().invert());
  // fade to straight ahead when the opponent is behind (spins), so it never flips
  const rawYaw = Math.atan2(local.x, local.z) / DEG;
  const yaw = clamp(rawYaw, -75, 75) * (1 - smooth(95, 172, Math.abs(rawYaw)));
  const pitch = clamp(-Math.atan2(local.y - 0.1, Math.hypot(local.x, local.z)) / DEG, -30, 32);
  const tilt = pose.headTilt || 0;
  const qNeck = qChest.clone().multiply(euler(yaw * 0.35, pitch * 0.35 + tilt * 0.4, 0));
  set('neck', pNeck, qNeck);
  const qHead = qChest.clone().multiply(euler(yaw, pitch + tilt, 0));
  set('head', pNeck.clone().add(rel('head', 'neck').applyQuaternion(qNeck)), qHead);

  // Sword and grip targets
  const dir = pose.dir.clone().normalize();
  const hilt = pose.hilt.clone();
  const grips = {
    R: hilt.clone().addScaledVector(dir, -L.handR),
    L: hilt.clone().addScaledVector(dir, -L.handL),
  };

  const hands = {};
  for (const s of ['L', 'R']) {
    const side = s === 'L' ? 1 : -1;
    // Clavicle reaches toward the hand (independent shoulder rotation).
    const pClav = pChest.clone().add(rel('clav' + s, 'chest').applyQuaternion(qChest));
    const bindOut = V(side, 0, 0).applyQuaternion(qChest);
    const toGrip = grips[s].clone().sub(pClav).normalize();
    const reachNeed = clamp((grips[s].distanceTo(pClav) - 0.42) / 0.25, 0, 1);
    const clavDir = bindOut.clone().lerp(toGrip, 0.18 + 0.3 * reachNeed).normalize();
    const qClav = Q().setFromUnitVectors(bindOut, clavDir).multiply(qChest);
    set('clav' + s, pClav, qClav);
    const shoulder = pClav.clone().addScaledVector(clavDir, 0.15);

    // The wrist sits beside the handle, on the shoulder side of it.
    const toward = grips[s].clone().sub(shoulder);
    const n = toward.clone().addScaledVector(dir, -toward.dot(dir)).normalize();
    const wrist = grips[s].clone().addScaledVector(n, -L.wrist);

    const chestFwd = V(0, 0, 1).applyQuaternion(qChest);
    const chestLeft = V(1, 0, 0).applyQuaternion(qChest);
    const pole = chestLeft
      .clone()
      .multiplyScalar(side * 0.8)
      .add(V(0, -0.75, 0))
      .addScaledVector(chestFwd, -0.25);
    const ik = twoBone(shoulder, wrist, L.upperArm, L.forearm, pole);
    errors['hand' + s] = ik.over;
    set('uArm' + s, shoulder, aim(ik.mid.clone().sub(shoulder), ik.bend.clone().negate()));
    set('fArm' + s, ik.mid, aim(ik.end.clone().sub(ik.mid), ik.bend.clone().negate()));
    // Fist: its Y axis runs along the handle, Z points from wrist to handle.
    const fist = ik.end.clone().addScaledVector(n, L.wrist);
    const z = n.clone();
    const y = dir.clone();
    const x = y.clone().cross(z).normalize();
    const qHand = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    set('hand' + s, ik.end, qHand);
    hands[s] = { p: fist, q: qHand };
  }

  for (const s of ['L', 'R']) {
    const side = s === 'L' ? 1 : -1;
    const foot = pose.feet[s];
    const root = pHips.clone().add(rel('thigh' + s, 'hips').applyQuaternion(qHips));
    const basis = headingBasis(foot.yaw);
    let pole =
      pose.knees?.[s] ?? basis.fwd.clone().addScaledVector(basis.left, side * 0.12).add(V(0, 0.15, 0));
    const ik = twoBone(root, foot.pos, L.thigh, L.shin, pole);
    errors['foot' + s] = ik.end.distanceTo(foot.pos);
    set('thigh' + s, root, aim(ik.mid.clone().sub(root), ik.bend));
    set('shin' + s, ik.mid, aim(ik.end.clone().sub(ik.mid), ik.bend));
    set('foot' + s, ik.end, euler(foot.yaw, foot.pitch || 0, 0));
  }

  // Blade orientation: +Y along the blade, +Z = cutting edge (leads downward / forward).
  const edgeHint = pose.edge ?? V(0, -1, 0.0).addScaledVector(headingBasis(pose.heading).fwd, 0.4);
  const ez = edgeHint.clone().addScaledVector(dir, -edgeHint.dot(dir)).normalize();
  const ex = dir.clone().cross(ez);
  const qSword = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ex, dir, ez));
  const tip = hilt.clone().addScaledVector(dir, L.blade);

  return { bones, hands, sword: { hilt, dir, tip, q: qSword }, errors };
}
