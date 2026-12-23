// Secondary motion: verlet ribbons for headbands, hair, sleeves and coat tails.
// Baked sequentially once (deterministic), then sampled per frame, so frames can
// be rendered in any order.
import * as THREE from 'three';
import { toon } from './toon.js';
import { V, closestSegSeg, clamp } from './math.js';
import { fightAtFrame, timing, FRAMES } from './fight.js';
import { PALETTES } from './characters.js';

const PRE = 24;

function specs(who) {
  const pal = PALETTES[who];
  const A = who === 'A';
  const list = [];
  const strand = (name, bone, anchors, rest, o) =>
    list.push({ name, who, bone, anchors, rest: V(...rest).normalize(), ...o });
  for (const s of [-1, 1])
    strand('band' + s, 'head', [[s * 0.012, 0.122, -0.142]], [s * 0.22, -0.35, -0.9], {
      segs: 7, len: A ? 0.064 : 0.058, width: 0.032, gravity: 7.5, drag: 5, stiff: 0.035, color: pal.band,
    });
  if (A)
    strand('tail', 'head', [[0, 0.22, -0.11]], [0, -0.6, -0.8], {
      segs: 7, len: 0.062, tube: 0.052, gravity: 6.5, drag: 3.4, stiff: 0.09, color: pal.hair,
    });
  else
    for (const x of [-0.055, 0, 0.055])
      strand('lock' + x, 'head', [[x, 0.1, -0.11]], [x * 3, -0.75, -0.65], {
        segs: 4, len: 0.062, tube: 0.034, gravity: 6, drag: 3.6, stiff: 0.12, color: pal.hair,
      });
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    strand('sleeve' + s, 'fArm' + s, [[sg * 0.01, 0.01, -0.06], [sg * 0.01, -0.06, -0.072], [sg * 0.01, -0.12, -0.07]], [0, -0.85, -0.55], {
      segs: 3, len: 0.058, gravity: 8, drag: 3.5, stiff: 0.05, color: pal.kimono, edge: pal.trim,
    });
    strand('coat' + s, 'hips', [[sg * 0.012, 0.03, -0.128], [sg * 0.085, 0.03, -0.12], [sg * 0.158, 0.03, -0.085]], [sg * 0.12, -1, -0.16], {
      segs: 5, len: 0.092, gravity: 8.5, drag: 5, stiff: 0.06, color: pal.kimono, edge: pal.trim, collide: true,
    });
  }
  strand('apron', 'hips', [[-0.062, 0.02, 0.135], [0, 0.02, 0.142], [0.062, 0.02, 0.135]], [0, -1, 0.14], {
    segs: 4, len: 0.082, gravity: 9, drag: 5, stiff: 0.06, color: A ? pal.obi : pal.hakama, edge: pal.trim, collide: true,
  });
  return list;
}

const anchorWorld = (state, spec, i) => {
  const b = state.bones[spec.bone];
  return V(...spec.anchors[i]).applyQuaternion(b.q).add(b.p);
};

export function bakeSim() {
  const all = [...specs('A'), ...specs('B')];
  const first = fightAtFrame(-PRE);
  const chains = all.map((spec) =>
    spec.anchors.map((_, i) => {
      const a = anchorWorld(first[spec.who], spec, i);
      const d = spec.rest.clone().applyQuaternion(first[spec.who].bones[spec.bone].q);
      const p = Array.from({ length: spec.segs + 1 }, (_, k) => a.clone().addScaledVector(d, k * spec.len));
      return { p, prev: p.map((v) => v.clone()) };
    }),
  );
  const frames = [];
  const SUB = 8;
  let prevTips = null;
  for (let f = -PRE; f < FRAMES; f++) {
    for (let sub = 1; sub <= SUB; sub++) {
      const t = f - 1 + sub / SUB;
      const dt = (timing.tau(t) - timing.tau(t - 1 / SUB)) / 30;
      const state = fightAtFrame(t);
      // air pushed by moving blades
      const blades = ['A', 'B'].map((w) => {
        const s = state[w].sword;
        return { a: s.hilt, b: s.tip, mid: s.hilt.clone().lerp(s.tip, 0.65) };
      });
      const vel = blades.map((b, i) => (prevTips && dt > 1e-4 ? b.mid.clone().sub(prevTips[i]).divideScalar(dt) : V()));
      prevTips = blades.map((b) => b.mid);
      if (dt <= 1e-5) continue;
      all.forEach((spec, ci) => {
        const me = state[spec.who];
        const bone = me.bones[spec.bone];
        const rest = spec.rest.clone().applyQuaternion(bone.q);
        const capsules = spec.collide
          ? ['L', 'R'].flatMap((s) => [
              [me.bones['thigh' + s].p, me.bones['shin' + s].p, 0.122],
              [me.bones['shin' + s].p, me.bones['foot' + s].p, 0.132],
            ]).concat([[me.bones.hips.p, me.bones.spine.p, 0.14]])
          : [[me.bones.spine.p, me.bones.neck.p, 0.15], [me.bones.head.p, me.bones.head.p.clone().addScalar(0.02).setY(me.bones.head.p.y + 0.12), 0.135]];
        chains[ci].forEach((c, i) => {
          const a = anchorWorld(me, spec, i);
          c.p[0].copy(a);
          const damp = Math.exp(-spec.drag * dt);
          for (let k = 1; k <= spec.segs; k++) {
            const p = c.p[k];
            const v = p.clone().sub(c.prev[k]).multiplyScalar(damp);
            c.prev[k].copy(p);
            p.add(v);
            const gust = 0.9 + 0.5 * Math.sin(t * 0.21 + k * 0.7 + ci);
            p.x += 0.9 * gust * dt * dt;
            p.y -= spec.gravity * dt * dt;
            p.z += 0.5 * gust * dt * dt;
            blades.forEach((b, bi) => {
              const d = closestSegSeg(b.a, b.b, p, p.clone().addScalar(1e-4)).dist;
              if (d < 0.5) p.addScaledVector(vel[bi], dt * dt * 30 * (1 - d / 0.5));
            });
          }
          for (let it = 0; it < 4; it++) {
            for (let k = 1; k <= spec.segs; k++) {
              const p = c.p[k];
              // shape memory, stronger at the root
              const target = c.p[k - 1].clone().addScaledVector(rest, spec.len);
              p.lerp(target, spec.stiff * (1.6 - k / spec.segs));
              for (const [u, w, r] of capsules) {
                const hit = closestSegSeg(u, w, p, p.clone().addScalar(1e-4));
                if (hit.dist < r) p.add(p.clone().sub(hit.c1).setLength(r - hit.dist));
              }
              if (p.y < 0.015) p.y = 0.015;
              const d = p.clone().sub(c.p[k - 1]);
              p.copy(c.p[k - 1]).addScaledVector(d.normalize(), spec.len);
            }
          }
        });
        // keep neighbouring strands of a panel together
        const panel = chains[ci];
        for (let i = 1; i < panel.length; i++) {
          const want = V(...spec.anchors[i]).distanceTo(V(...spec.anchors[i - 1]));
          for (let k = 1; k <= spec.segs; k++) {
            const d = panel[i].p[k].clone().sub(panel[i - 1].p[k]);
            const l = d.length();
            const max = want * (1 + k * 0.05);
            const min = want * 0.86;
            if (l > max || l < min) {
              d.multiplyScalar(((l - clamp(l, min, max)) / (l || 1)) * 0.5);
              panel[i].p[k].sub(d);
              panel[i - 1].p[k].add(d);
            }
          }
        }
      });
    }
    frames.push(chains.map((panel) => panel.map((c) => c.p.map((p) => p.clone()))));
  }
  return {
    specs: all,
    at(f) {
      const x = clamp(f + PRE, 0, frames.length - 1);
      const i = Math.floor(x);
      const j = Math.min(i + 1, frames.length - 1);
      return { a: frames[i], b: frames[j], k: x - i };
    },
  };
}

/** Meshes for every ribbon; `update(f, state)` moves them to the baked shape. */
export function buildRibbons(sim, only = () => true) {
  const group = new THREE.Group();
  const items = sim.specs.map((spec) => {
    const mat = toon(spec.color, { outline: spec.tube ? 0.0028 : 0.0022, rim: 0.6, side: THREE.DoubleSide });
    const cols = spec.tube ? 6 : spec.anchors.length > 1 ? spec.anchors.length : 2;
    const rows = spec.segs + 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3));
    const idx = [];
    const wrap = spec.tube ? cols : cols - 1;
    for (let r = 0; r < rows - 1; r++)
      for (let c = 0; c < wrap; c++) {
        const a = r * cols + c;
        const b = r * cols + ((c + 1) % cols);
        idx.push(a, a + cols, b, b, a + cols, b + cols);
      }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    m.castShadow = true;
    group.add(m);
    m.visible = only(spec);
    let edge = null;
    if (spec.edge) {
      // trim line along the free hem
      const eg = new THREE.BufferGeometry();
      eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * cols * 3), 3));
      const ei = [];
      for (let c = 0; c < cols - 1; c++) ei.push(c, c + cols, c + 1, c + 1, c + cols, c + cols + 1);
      eg.setIndex(ei);
      edge = new THREE.Mesh(eg, toon(spec.edge, { outline: 0, rim: 0, side: THREE.DoubleSide }));
      edge.frustumCulled = false;
      group.add(edge);
    }
    return { spec, g, cols, rows, edge };
  });

  const update = (f, state) => {
    const { a, b, k } = sim.at(f);
    items.forEach(({ spec, g, cols, rows, edge }, ci) => {
      const pts = a[ci].map((c, i) => c.map((p, n) => p.clone().lerp(b[ci][i][n], k)));
      // re-root on the exact anchor so nothing detaches during motion blur
      pts.forEach((c, i) => {
        const delta = anchorWorld(state[spec.who], spec, i).sub(c[0]);
        c.forEach((p, n) => p.addScaledVector(delta, Math.max(0, 1 - n / 3)));
      });
      const pos = g.attributes.position;
      const q = state[spec.who].bones[spec.bone].q;
      const side = V(1, 0, 0).applyQuaternion(q);
      for (let r = 0; r < rows; r++) {
        if (spec.tube) {
          const c = pts[0];
          const dir = c[Math.min(r + 1, rows - 1)].clone().sub(c[Math.max(r - 1, 0)]).normalize();
          const u = side.clone().addScaledVector(dir, -side.dot(dir)).normalize();
          const w = dir.clone().cross(u);
          const t = r / (rows - 1);
          const rad = spec.tube * (0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.6 + 0.12) * 0.7)) * (1 - t * t * 0.93);
          for (let j = 0; j < cols; j++) {
            const an = (j / cols) * Math.PI * 2;
            const p = c[r].clone().addScaledVector(u, Math.cos(an) * rad).addScaledVector(w, Math.sin(an) * rad * 0.6);
            pos.setXYZ(r * cols + j, p.x, p.y, p.z);
          }
        } else if (spec.anchors.length > 1) {
          for (let j = 0; j < cols; j++) pos.setXYZ(r * cols + j, pts[j][r].x, pts[j][r].y, pts[j][r].z);
        } else {
          const half = (spec.width / 2) * (1 - (r / rows) * 0.25);
          for (let j = 0; j < 2; j++) {
            const p = pts[0][r].clone().addScaledVector(side, (j ? 1 : -1) * half);
            pos.setXYZ(r * cols + j, p.x, p.y, p.z);
          }
        }
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      if (edge) {
        const e = edge.geometry.attributes.position;
        const out = V(0, 0, spec.name === 'apron' ? 1 : -1).applyQuaternion(q).multiplyScalar(0.004);
        for (let j = 0; j < cols; j++) {
          const tip = pts[j][rows - 1].clone().add(out);
          const up = pts[j][rows - 2].clone().add(out);
          const inner = tip.clone().lerp(up, 0.28);
          e.setXYZ(j, inner.x, inner.y, inner.z);
          e.setXYZ(cols + j, tip.x, tip.y, tip.z);
        }
        e.needsUpdate = true;
        edge.geometry.computeVertexNormals();
      }
    });
  };
  return { group, update };
}
