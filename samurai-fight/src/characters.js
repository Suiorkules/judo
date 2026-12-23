// Low-poly anime samurai: skinned body lofts on the rig's bones, rigid head,
// armour, fists and katana. Cloth/hair ribbons are driven by sim.js.
import * as THREE from 'three';
import { toon } from './toon.js';
import { BIND, BONES, L } from './rig.js';
import { V, rng } from './math.js';

export const PALETTES = {
  A: {
    kimono: '#2b468f', hakama: '#1c2a5e', trim: '#e3e9f8', obi: '#c3cbe0', wrap: '#141d3d',
    band: '#eef1fb', hair: '#1d1726', eye: '#3f86ff', saya: '#101a3c', cord: '#e3e9f8', blade: '#dfe8ff',
  },
  B: {
    kimono: '#26222a', hakama: '#19171c', trim: '#efb535', obi: '#e0a12b', wrap: '#3b2b0f',
    band: '#f6c244', hair: '#3b211b', eye: '#ffae1f', saya: '#161318', cord: '#efb535', blade: '#fff0cf',
  },
};
const SKIN = '#f3c29c';

/** Tube through rings, skinned to the rig. ring = [y, rx, rz, weights, cx, cz] */
function loft(rings, material, skeletonIndex, { seg = 10, pleat = 0, caps = true, x = 0 } = {}) {
  const pos = [];
  const skinI = [];
  const skinW = [];
  const idx = [];
  const push = (p, w) => {
    pos.push(...p);
    const names = Object.keys(w);
    for (let i = 0; i < 4; i++) {
      skinI.push(names[i] ? skeletonIndex[names[i]] : 0);
      skinW.push(names[i] ? w[names[i]] : 0);
    }
    return pos.length / 3 - 1;
  };
  const grid = rings.map(([y, rx, rz, w, cx = 0, cz = 0]) =>
    Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2;
      const k = pleat && i % 2 ? 1 - pleat : 1;
      return push([x + cx + Math.sin(a) * rx * k, y, cz + Math.cos(a) * rz * k], w);
    }),
  );
  const top = rings[0][0] > rings[rings.length - 1][0];
  for (let r = 0; r < grid.length - 1; r++)
    for (let i = 0; i < seg; i++) {
      const a = grid[r][i];
      const b = grid[r][(i + 1) % seg];
      const c = grid[r + 1][i];
      const d = grid[r + 1][(i + 1) % seg];
      if (top) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  if (caps)
    for (const end of [0, grid.length - 1]) {
      const [y, , , w, cx = 0, cz = 0] = rings[end];
      const mid = push([x + cx, y, cz], w);
      const up = (end === 0) === top;
      for (let i = 0; i < seg; i++) {
        const a = grid[end][i];
        const b = grid[end][(i + 1) % seg];
        if (up) idx.push(mid, a, b);
        else idx.push(mid, b, a);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { g, material };
}

const mesh = (geo, mat, parent, p = [0, 0, 0], r = [0, 0, 0], s) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p);
  m.rotation.set(...r);
  if (s) m.scale.set(...s);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cone = (r, h, n = 4) => new THREE.ConeGeometry(r, h, n);

function headGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    if (y < 0) {
      const t = -y;
      x *= 1 - 0.48 * t * t;
      z = z * (1 - 0.25 * t) + 0.16 * t * t; // chin comes forward
    }
    if (z > 0.55) z = 0.55 + (z - 0.55) * 0.55; // flat anime face
    p.setXYZ(i, x * 0.108, y * 0.128, z * 0.115);
  }
  g.computeVertexNormals();
  return g;
}

function buildHead(who, pal, mats) {
  const head = new THREE.Group();
  const c = new THREE.Group();
  c.position.set(0, 0.098, 0.006);
  head.add(c);
  mesh(headGeometry(), mats.skin, c);
  const dark = toon('#171019', { outline: 0, rim: 0 });
  const white = toon('#ffffff', { outline: 0, rim: 0, emissive: '#9a9a9a' });
  const iris = toon(pal.eye, { outline: 0, rim: 0, emissive: pal.eye });
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * 0.039, -0.008, 0.0915);
    eye.rotation.set(0, s * 0.3, s * 0.12);
    c.add(eye);
    mesh(box(0.038, 0.02, 0.004), white, eye);
    mesh(box(0.017, 0.02, 0.005), iris, eye, [-s * 0.003, 0, 0.001]);
    mesh(box(0.008, 0.012, 0.006), dark, eye, [-s * 0.003, -0.001, 0.002]);
    mesh(box(0.045, 0.008, 0.008), dark, eye, [0, 0.013, 0.001], [0, 0, s * 0.06]);
    mesh(box(0.05, 0.011, 0.012), dark, c, [s * 0.04, 0.022, 0.097], [0, s * 0.3, s * 0.3]); // fierce brow
    mesh(cone(0.017, 0.035, 4), mats.skin, c, [s * 0.108, -0.01, -0.005], [0, 0, -s * 1.9]);
  }
  mesh(cone(0.011, 0.03, 3), mats.skin, c, [0, -0.032, 0.1], [1.9, 0, 0]);
  mesh(box(0.032, 0.006, 0.006), dark, c, [0, -0.065, 0.089]);

  // hair: cap + spikes
  const hair = mats.hair;
  const cap = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
  mesh(cap, hair, c, [0, 0.022, -0.014], [-0.38, 0, 0], [0.121, 0.122, 0.128]);
  mesh(new THREE.SphereGeometry(1, 10, 6), hair, c, [0, 0.0, -0.05], [0, 0, 0], [0.108, 0.108, 0.082]);
  const r = rng(who === 'A' ? 7 : 19);
  const up = V(0, 1, 0);
  const spike = (dir, len, rad, lift = 0.1) => {
    const d = V(...dir).normalize();
    const m = mesh(cone(rad, len, 4), hair, c, [d.x * lift, d.y * lift + 0.015, d.z * lift - 0.012]);
    m.quaternion.setFromUnitVectors(up, d);
    m.position.addScaledVector(d, len * 0.3);
  };
  const n = who === 'A' ? 16 : 30;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const h = 0.25 + r() * 0.75;
    const dir = [Math.sin(a) * (1 - h * 0.5), h, Math.cos(a) * (1 - h * 0.5)];
    if (dir[2] > 0.45 && dir[1] < 0.8) dir[2] = -dir[2];
    if (who === 'B') dir[2] -= 0.45; // swept back
    spike(dir, (who === 'A' ? 0.07 : 0.11) + r() * 0.06, 0.035 + r() * 0.012);
  }
  // fringe over the headband, and side locks
  for (const [x, len, tilt] of [[-0.058, 0.085, 0.35], [-0.022, 0.065, 0.1], [0.03, 0.095, -0.25], [0.066, 0.07, -0.5]]) {
    mesh(cone(0.024, len, 3), hair, c, [x, 0.076 - len * 0.22, 0.096], [Math.PI + 0.25, 0, tilt]);
  }
  for (const s of [-1, 1]) mesh(cone(0.026, 0.15, 3), hair, c, [s * 0.104, -0.01, 0.028], [Math.PI, 0, s * 0.12]);

  // headband with knot
  const bandMat = toon(pal.band, { outline: 0.0026, rim: 0.4, side: THREE.DoubleSide });
  mesh(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), bandMat, c, [0, 0.043, -0.008], [-0.1, 0, 0], [0.117, 0.03, 0.124]);
  mesh(box(0.042, 0.036, 0.03), bandMat, c, [0, 0.028, -0.14]);
  if (who === 'B') {
    const gold = toon(pal.trim, { emissive: '#4a3000' });
    mesh(box(0.085, 0.03, 0.012), gold, c, [0, 0.044, 0.118]);
    for (const s of [-1, 1]) mesh(cone(0.012, 0.085, 4), gold, c, [s * 0.038, 0.082, 0.118], [0, 0, -s * 0.55]);
  } else {
    mesh(box(0.05, 0.026, 0.01), toon('#9fb3d8'), c, [0, 0.043, 0.117]);
    mesh(box(0.035, 0.035, 0.04), toon(pal.obi), c, [0, 0.12, -0.1]); // ponytail tie
  }
  return head;
}

export function buildKatana(pal) {
  const g = new THREE.Group();
  const steel = toon(pal.blade, { outline: 0.0026, rim: 0.45, rimColor: '#ffffff', emissive: '#10141f' });
  // blade: diamond cross-section, +Y along the blade, +Z = edge
  const len = L.blade;
  const sec = (y, w, t) => [[0, y, w * 0.55], [t, y, 0], [0, y, -w * 0.45], [-t, y, 0]];
  const rings = [sec(0.02, 0.036, 0.0065), sec(len * 0.55, 0.031, 0.0055), sec(len - 0.07, 0.028, 0.005)];
  const verts = rings.flat();
  verts.push([0, len, -0.012]);
  const tri = [];
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 4; i++) {
      const a = r * 4 + i;
      const b = r * 4 + ((i + 1) % 4);
      tri.push(a, a + 4, b, b, a + 4, b + 4);
    }
  for (let i = 0; i < 4; i++) tri.push(8 + i, 12, 8 + ((i + 1) % 4));
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(verts.flat(), 3));
  bg.setIndex(tri);
  bg.computeVertexNormals();
  steel.side = THREE.DoubleSide;
  mesh(bg, steel, g);
  const gold = toon(pal === PALETTES.B ? '#e9ad2e' : '#b9c2d8', { outline: 0.0022 });
  mesh(box(0.016, 0.035, 0.038), gold, g, [0, 0.018, 0]);
  mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.012, 8), gold, g);
  const grip = toon('#1a141c', { outline: 0.0022 });
  mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.27, 6), grip, g, [0, -0.14, 0]);
  const wrap = toon(pal.cord, { outline: 0, rim: 0 });
  for (let i = 0; i < 6; i++) mesh(box(0.042, 0.009, 0.016), wrap, g, [0, -0.035 - i * 0.042, 0], [0, i % 2 ? 0.8 : -0.8, 0.45]);
  mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.025, 6), gold, g, [0, -0.287, 0]);
  return g;
}

function buildFist(mats) {
  // Y = along the handle, +Z = from wrist toward the handle
  const g = new THREE.Group();
  mesh(box(0.062, 0.078, 0.03), mats.skin, g, [0, 0, -0.026]); // back of the hand
  for (let i = 0; i < 4; i++) mesh(box(0.066, 0.017, 0.052), mats.skin, g, [0, 0.029 - i * 0.0195, 0.008]);
  mesh(box(0.022, 0.03, 0.05), mats.skin, g, [0.024, 0.04, -0.002], [0.5, 0.25, 0]);
  mesh(box(0.05, 0.058, 0.045), mats.wrap, g, [0, 0, -0.058]); // cuff
  return g;
}

export function buildSamurai(who) {
  const pal = PALETTES[who];
  const mats = {
    skin: toon(SKIN, { outline: 0.0026, rim: 0.35 }),
    kimono: toon(pal.kimono, { rim: 0.75 }),
    hakama: toon(pal.hakama, { rim: 0.7 }),
    trim: toon(pal.trim, { outline: 0.0022, emissive: who === 'B' ? '#3d2800' : undefined }),
    obi: toon(pal.obi),
    wrap: toon(pal.wrap),
    hair: toon(pal.hair, { rim: 0.6, outline: 0.0028 }),
    sole: toon('#2a2024'),
    tabi: toon('#d9d4cf'),
  };
  const group = new THREE.Group();

  const bones = {};
  const list = BONES.map((name) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...BIND[name]);
    bones[name] = b;
    group.add(b);
    b.updateMatrixWorld(true);
    return b;
  });
  const index = Object.fromEntries(BONES.map((n, i) => [n, i]));
  const skeleton = new THREE.Skeleton(list);
  const skin = ({ g, material }) => {
    const m = new THREE.SkinnedMesh(g, material);
    m.bind(skeleton, new THREE.Matrix4());
    m.frustumCulled = false;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };
  const part = (rings, mat, opt) => skin(loft(rings, mat, index, opt));

  // torso
  part([
    [0.93, 0.15, 0.11, { hips: 1 }], [1.02, 0.132, 0.096, { hips: 0.6, spine: 0.4 }], [1.1, 0.135, 0.098, { spine: 1 }],
    [1.19, 0.158, 0.112, { spine: 0.5, chest: 0.5 }], [1.29, 0.19, 0.126, { chest: 1 }], [1.39, 0.212, 0.122, { chest: 1 }],
    [1.455, 0.165, 0.098, { chest: 1 }], [1.49, 0.062, 0.056, { chest: 0.5, neck: 0.5 }],
  ], mats.kimono, { seg: 12 });
  // neck
  part([[1.46, 0.05, 0.05, { chest: 0.6, neck: 0.4 }], [1.54, 0.045, 0.047, { neck: 1 }], [1.63, 0.047, 0.05, { head: 1 }]], mats.skin, { seg: 8 });
  // obi
  part([[1.0, 0.146, 0.11, { hips: 1 }], [1.045, 0.147, 0.111, { hips: 0.6, spine: 0.4 }], [1.092, 0.144, 0.108, { spine: 1 }]], mats.obi, { seg: 12, caps: false });
  // hakama seat
  part([[1.005, 0.147, 0.108, { hips: 1 }], [0.93, 0.182, 0.132, { hips: 1 }], [0.86, 0.165, 0.12, { hips: 1 }]], mats.hakama, { seg: 12, pleat: 0.08 });

  for (const s of ['L', 'R']) {
    const sx = BIND['thigh' + s][0];
    const T = 'thigh' + s;
    const S = 'shin' + s;
    // hakama legs, pleated and flaring toward the ankle
    part([
      [0.99, 0.085, 0.095, { hips: 0.8, [T]: 0.2 }], [0.9, 0.102, 0.11, { [T]: 0.8, hips: 0.2 }], [0.7, 0.1, 0.11, { [T]: 1 }],
      [0.565, 0.102, 0.115, { [T]: 0.75, [S]: 0.25 }], [0.515, 0.106, 0.12, { [T]: 0.5, [S]: 0.5 }],
      [0.46, 0.106, 0.12, { [S]: 0.75, [T]: 0.25 }], [0.28, 0.125, 0.14, { [S]: 1 }], [0.135, 0.138, 0.152, { [S]: 1 }],
    ], mats.hakama, { seg: 14, pleat: 0.15, x: sx });
    part([[0.3, 0.052, 0.052, { [S]: 1 }], [0.09, 0.043, 0.046, { [S]: 0.5, ['foot' + s]: 0.5 }]], mats.tabi, { seg: 8, x: sx });

    const ax = BIND['uArm' + s][0];
    const U = 'uArm' + s;
    const F = 'fArm' + s;
    const C = 'clav' + s;
    const sgn = s === 'L' ? 1 : -1;
    // sleeve
    part([
      [1.47, 0.055, 0.062, { [C]: 1 }, -sgn * 0.035], [1.43, 0.09, 0.092, { [C]: 0.45, [U]: 0.55 }], [1.3, 0.078, 0.082, { [U]: 1 }],
      [1.185, 0.073, 0.08, { [U]: 0.75, [F]: 0.25 }], [1.135, 0.074, 0.084, { [U]: 0.5, [F]: 0.5 }],
      [1.06, 0.078, 0.092, { [F]: 1 }], [1.02, 0.076, 0.09, { [F]: 1 }],
    ], mats.kimono, { seg: 9, x: ax });
    part([[1.025, 0.08, 0.094, { [F]: 1 }], [1.0, 0.078, 0.092, { [F]: 1 }]], mats.trim, { seg: 9, x: ax, caps: false });
    part([[1.11, 0.047, 0.047, { [F]: 1 }], [0.98, 0.041, 0.041, { [F]: 1 }], [0.87, 0.028, 0.03, { [F]: 1 }]], mats.wrap, { seg: 8, x: ax });
  }

  // rigid attachments, each following one bone
  const follow = {};
  const holder = (bone) => {
    const h = new THREE.Group();
    group.add(h);
    (follow[bone] ||= []).push(h);
    return h;
  };
  const rel = (bone, p) => [p[0] - BIND[bone][0], p[1] - BIND[bone][1], p[2] - BIND[bone][2]];

  const chest = holder('chest');
  for (const s of [-1, 1]) {
    // kimono collar: a V of trim over the chest
    const a = V(s * 0.052, 1.47, 0.085);
    const b = V(-s * 0.012, 1.2, 0.128);
    const d = b.clone().sub(a);
    const m = mesh(box(0.038, d.length(), 0.016), mats.trim, chest, rel('chest', a.clone().add(b).multiplyScalar(0.5).toArray()));
    m.quaternion.setFromUnitVectors(V(0, -1, 0), d.normalize());
    m.position.z += s * 0.004 + 0.004;
  }
  const hips = holder('hips');
  mesh(box(0.13, 0.075, 0.05), mats.obi, hips, rel('hips', [0, 1.045, -0.125]));
  mesh(box(0.05, 0.045, 0.03), mats.obi, hips, rel('hips', [0.02, 1.04, 0.118]));
  // empty scabbard at the left hip
  const saya = toon(pal.saya, { rim: 0.8 });
  const sayaG = new THREE.Group();
  sayaG.position.set(...rel('hips', [0.165, 1.03, 0.07]));
  sayaG.rotation.set(-1.95, 0, 0.12);
  hips.add(sayaG);
  mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.74, 6), saya, sayaG, [0, 0.3, 0]);
  mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 6), mats.trim, sayaG, [0, -0.06, 0]);
  mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.035, 6), mats.trim, sayaG, [0, 0.66, 0]);

  for (const s of ['L', 'R']) {
    const sgn = s === 'L' ? 1 : -1;
    const foot = holder('foot' + s);
    mesh(box(0.105, 0.052, 0.2), mats.tabi, foot, [0, -0.028, 0.045]);
    mesh(box(0.095, 0.045, 0.06), mats.tabi, foot, [0, -0.033, 0.165]);
    mesh(box(0.125, 0.028, 0.28), mats.sole, foot, [0, -0.069, 0.062]);
    mesh(box(0.11, 0.012, 0.022), mats.trim, foot, [0, 0.0, 0.06]);
    if (who === 'B') {
      // gold-trimmed shoulder guard (sode)
      const u = holder('uArm' + s);
      const gold = mats.trim;
      const plate = toon('#2f2a33', { rim: 0.9 });
      for (let i = 0; i < 3; i++) {
        const y = 0.02 - i * 0.062;
        const p = mesh(box(0.035, 0.066, 0.17 - i * 0.008), plate, u, [sgn * (0.092 + i * 0.008), y, 0], [0, 0, sgn * 0.18]);
        mesh(box(0.04, 0.012, 0.176 - i * 0.008), gold, p, [0, -0.031, 0]);
      }
      mesh(box(0.09, 0.028, 0.18), gold, u, [sgn * 0.05, 0.072, 0], [0, 0, -sgn * 0.35]);
    } else {
      const f = holder('fArm' + s);
      mesh(box(0.028, 0.13, 0.07), toon(pal.trim, { outline: 0.0022 }), f, [sgn * 0.043, -0.16, 0]);
    }
  }
  if (who === 'B') {
    const c = holder('chest');
    mesh(new THREE.CircleGeometry(0.042, 8), mats.trim, c, rel('chest', [0.1, 1.355, 0.129])); // crest
    mesh(new THREE.CircleGeometry(0.052, 8), mats.trim, c, rel('chest', [0, 1.37, -0.127]), [0, Math.PI, 0]);
  } else {
    const c = holder('chest');
    mesh(new THREE.CircleGeometry(0.052, 10), mats.trim, c, rel('chest', [0, 1.37, -0.127]), [0, Math.PI, 0]);
  }

  const head = buildHead(who, pal, mats);
  group.add(head);
  (follow.head ||= []).push(head);

  const fists = { L: buildFist(mats), R: buildFist(mats) };
  const katana = buildKatana(pal);
  group.add(fists.L, fists.R, katana);

  /** Drive the whole character from a solved rig state. */
  const apply = (state) => {
    for (const name of BONES) {
      const b = state.bones[name];
      bones[name].position.copy(b.p);
      bones[name].quaternion.copy(b.q);
      for (const h of follow[name] || []) {
        h.position.copy(b.p);
        h.quaternion.copy(b.q);
      }
    }
    for (const s of ['L', 'R']) {
      fists[s].position.copy(state.hands[s].p);
      fists[s].quaternion.copy(state.hands[s].q);
    }
    katana.position.copy(state.sword.hilt);
    katana.quaternion.copy(state.sword.q);
  };

  return { group, apply, mats, palette: pal };
}
