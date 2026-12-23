// Sparks, dust, leaves and sword trails. Everything is a pure function of the
// frame: age is measured in "physical" time, so slow motion and hit stops apply.
import * as THREE from 'three';
import { toon } from './toon.js';
import { fightAtFrame } from './fight.js';
import { V, rng, clamp, smooth } from './math.js';

const instanced = (max, attrs, material) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, size] of attrs) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(max * size), size));
  const m = new THREE.Mesh(g, material);
  m.frustumCulled = false;
  return m;
};
const fill = (mesh, items, attrs) => {
  const g = mesh.geometry;
  for (const [name, size] of attrs) {
    const a = g.getAttribute(name);
    items.forEach((it, i) => a.array.set(it[name], i * size));
    a.needsUpdate = true;
  }
  g.instanceCount = items.length;
};

// ---------------------------------------------------------------- sparks
const STREAK = [['aHead', 3], ['aTail', 3], ['aColor', 3], ['aWidth', 1]];
const streakMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aHead; attribute vec3 aTail; attribute vec3 aColor; attribute float aWidth;
      varying vec3 vColor; varying vec2 vUv;
      void main(){
        vec3 h = (viewMatrix*vec4(aHead,1.)).xyz; vec3 t = (viewMatrix*vec4(aTail,1.)).xyz;
        vec3 d = h - t; vec2 n = normalize(vec2(-d.y, d.x) + vec2(1e-5));
        vec3 p = mix(t, h, position.x*.5+.5) + vec3(n,0.)*position.y*aWidth;
        vColor = aColor; vUv = position.xy;
        gl_Position = projectionMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 vColor; varying vec2 vUv;
      void main(){ float a = (1.-abs(vUv.y)) * smoothstep(-1.0, 0.3, vUv.x); gl_FragColor = vec4(vColor*a, a); }`,
  });

function sparks(events) {
  const bursts = events.hits.map((h, n) => {
    const r = rng(1000 + n * 37);
    const count = Math.round(34 + 52 * h.strength);
    const big = h.strength >= 2;
    return {
      frame: h.frame,
      point: h.point,
      big,
      list: Array.from({ length: count }, () => {
        const a = r() * Math.PI * 2;
        const u = r() * 1.7 - 0.6;
        const s = Math.sqrt(Math.max(0, 1 - u * u * 0.5));
        const speed = (1.4 + r() * r() * 7) * (big ? 1.35 : 0.8 + 0.3 * h.strength);
        return {
          v: V(Math.cos(a) * s, u * 0.9 + 0.25, Math.sin(a) * s).multiplyScalar(speed),
          life: 0.11 + r() * (big ? 0.36 : 0.24),
          width: 0.0035 + r() * 0.006 * (big ? 1.5 : 1),
          heat: r(),
        };
      }),
    };
  });
  const mesh = instanced(600, STREAK, streakMaterial());
  const at = (p0, v, t) => {
    const K = 3.2;
    const e = (1 - Math.exp(-K * t)) / K;
    const p = p0.clone().addScaledVector(v, e);
    p.y -= 4.9 * t * t;
    if (p.y < 0.01) p.y = 0.01 + Math.abs(p.y - 0.01) * 0.35;
    return p;
  };
  const update = (f, tau) => {
    const items = [];
    for (const b of bursts) {
      if (f < b.frame - 0.01) continue;
      // at the instant of contact the spray is already a few centimetres out
      const age = (tau(f) - tau(b.frame)) / 30 + 0.018;
      for (const s of b.list) {
        if (age > s.life) continue;
        const k = 1 - age / s.life;
        const head = at(b.point, s.v, age);
        const tail = at(b.point, s.v, Math.max(0, age - 0.03));
        const hot = 3.5 * k + 0.6;
        items.push({
          aHead: head.toArray(), aTail: tail.toArray(), aWidth: [s.width * (0.4 + k)],
          aColor: [hot, hot * (0.55 + 0.35 * k + s.heat * 0.1), hot * (0.12 + 0.5 * k * k)],
        });
      }
      // star flare at the contact for the first frames
      const since = f - b.frame;
      if (since >= 0 && since < (b.big ? 4.5 : 2.2)) {
        const k = 1 - since / (b.big ? 4.5 : 2.2);
        const rr = rng(77 + b.frame);
        const rays = b.big ? 16 : 7;
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2 + rr() * 0.3;
          const d = V(Math.cos(a), Math.sin(a), (rr() - 0.5) * 0.4).normalize();
          const len = (b.big ? 0.66 : 0.24) * (0.4 + rr()) * (1.15 - k * 0.3);
          items.push({
            aHead: b.point.toArray(), aTail: b.point.clone().addScaledVector(d, len).toArray(),
            aWidth: [(b.big ? 0.032 : 0.016) * k], aColor: [5 * k, 4.1 * k, 2.8 * k],
          });
        }
      }
    }
    fill(mesh, items.slice(0, 600), STREAK);
  };
  return { mesh, update };
}

// ---------------------------------------------------------------- dust
const PUFF = [['aCenter', 3], ['aSize', 2], ['aColor', 4], ['aSeed', 1]];
const puffMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 aCenter; attribute vec2 aSize; attribute vec4 aColor; attribute float aSeed;
      varying vec4 vColor; varying vec2 vUv; varying float vSeed; varying float vWorldY;
      void main(){
        vec4 mv = viewMatrix*vec4(aCenter,1.);
        mv.xy += position.xy*aSize;
        vColor=aColor; vUv=position.xy; vSeed=aSeed;
        vWorldY = aCenter.y + position.y*aSize.y;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `
      varying vec4 vColor; varying vec2 vUv; varying float vSeed; varying float vWorldY;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        float noise = n(vUv*2.3+vSeed*17.)*.65 + n(vUv*5.1+vSeed*5.)*.35;
        float r = length(vUv) + (noise-.5)*.75;
        float a = smoothstep(1.0, .35, r) * vColor.a * (0.55+0.6*noise);
        a *= smoothstep(-0.02, 0.09, vWorldY);
        vec3 c = vColor.rgb * (0.86 + 0.3*smoothstep(-.3,.5, vUv.y + (noise-.5)));
        gl_FragColor = vec4(c, a);
      }`,
  });

function dust(events) {
  const puffs = [];
  const r = rng(321);
  const emit = (frame, point, count, size, speed, life, alpha, dir) => {
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const v = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(speed * (0.35 + r()));
      if (dir) v.addScaledVector(dir, speed * (0.4 + r() * 1.2));
      v.y = r() * speed * 0.55;
      puffs.push({
        frame: frame + r() * 0.8,
        p: point.clone().add(V((r() - 0.5) * 0.14, 0.03 + r() * 0.05, (r() - 0.5) * 0.14)),
        v, size: size * (0.6 + r() * 0.8), life: life * (0.6 + r() * 0.8), alpha: alpha * (0.6 + r() * 0.6), seed: r(),
      });
    }
  };
  for (const s of events.steps) {
    // sprint steps kick a rooster tail backwards
    const back = s.running ? V(s.who === 'A' ? -1 : 1, 0, 0) : null;
    emit(s.frame, s.point, s.running ? 9 : Math.round(2 + 4 * s.strength), s.running ? 0.17 : 0.11, s.running ? 1.5 : 0.7, 0.75, 0.4 * Math.min(1, s.strength + 0.2), back);
  }
  emit(17, V(0, 0, 0), 12, 0.18, 1.8, 0.7, 0.2);
  emit(120, V(1.15, 0, 0), 46, 0.23, 4.2, 0.85, 0.3);
  emit(146, V(3.05, 0, 0.22), 12, 0.13, 0.8, 0.9, 0.4);
  emit(146, V(2.3, 0, -0.2), 7, 0.11, 0.6, 0.9, 0.28);
  // thin ambient ground haze
  const haze = Array.from({ length: 46 }, () => ({
    p: V(-7 + r() * 16, 0.05 + r() * 0.2, -6 + r() * 10), size: 0.5 + r() * 0.8, seed: r(), alpha: 0.03 + r() * 0.05,
  }));

  const mesh = instanced(900, PUFF, puffMaterial());
  const col = new THREE.Color('#e9b3a2');
  const update = (f, tau, camera) => {
    const items = [];
    for (const h of haze) {
      items.push({
        aCenter: [h.p.x + tau(f) * 0.006 * (0.5 + h.seed), h.p.y, h.p.z],
        aSize: [h.size, h.size * 0.32], aColor: [col.r, col.g, col.b, h.alpha], aSeed: [h.seed + tau(f) * 0.0015],
      });
    }
    for (const p of puffs) {
      if (f < p.frame) continue;
      const t = (tau(f) - tau(p.frame)) / 30;
      if (t > p.life) continue;
      const k = t / p.life;
      const e = (1 - Math.exp(-3.4 * t)) / 3.4;
      const pos = p.p.clone().addScaledVector(p.v, e);
      pos.y += 0.09 * t;
      const size = p.size * (0.5 + 1.8 * (1 - Math.exp(-4 * t)));
      items.push({
        aCenter: pos.toArray(), aSize: [size, size * 0.68],
        aColor: [col.r, col.g, col.b, p.alpha * smooth(0, 0.08, k) * (1 - k) * (1 - k * 0.3)],
        aSeed: [p.seed + t * 0.12],
      });
    }
    // back to front for correct blending
    const eye = camera.position;
    items.sort((a, b) => eye.distanceToSquared(V(...b.aCenter)) - eye.distanceToSquared(V(...a.aCenter)));
    // fade puffs that would fill the lens
    for (const it of items) it.aColor[3] *= smooth(0.5, 1.8, eye.distanceTo(V(...it.aCenter)));
    fill(mesh, items.slice(0, 900), PUFF);
  };
  return { mesh, update };
}

// ---------------------------------------------------------------- leaves
function leaves(events) {
  const r = rng(555);
  const COUNT = 260;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.052);
  for (const [x, y] of [[0.012, 0.018], [0.045, 0.024], [0.026, -0.004], [0.034, -0.032], [0.006, -0.02], [0, -0.048], [-0.006, -0.02], [-0.034, -0.032], [-0.026, -0.004], [-0.045, 0.024], [-0.012, 0.018]])
    shape.lineTo(x, y);
  const geo = new THREE.ShapeGeometry(shape);
  const mat = toon('#ffffff', { outline: 0, rim: 0.5, side: THREE.DoubleSide, flat: false });
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.frustumCulled = false;
  const palette = ['#f0663a', '#d63a3f', '#f7a23c', '#b52d4a'].map((c) => new THREE.Color(c));
  const list = Array.from({ length: COUNT }, (_, i) => {
    const airborne = i < 70;
    mesh.setColorAt(i, palette[Math.floor(r() * palette.length)]);
    return {
      p: V(-5.5 + r() * 12, airborne ? 0.25 + r() * 2.6 : 0.012 + r() * 0.008, -4.5 + r() * 7.5),
      airborne, spin: V(r() * 6, r() * 6, r() * 6), phase: r() * 7, s: 0.65 + r() * 0.6, lift: 0.5 + r(),
    };
  });
  const gusts = [
    ...events.steps.map((s) => ({ frame: s.frame, p: s.point, radius: 0.85, amp: 0.45 * s.strength })),
    ...events.hits.map((h) => ({ frame: h.frame, p: h.point.clone().setY(0), radius: h.strength >= 2 ? 4.5 : 1.7, amp: h.strength >= 2 ? 1.8 : 0.4 * h.strength })),
    ...events.swings.map((s) => ({ frame: s.frame, p: s.point.clone().setY(0), radius: 1.4, amp: 0.3 })),
  ];
  const dummy = new THREE.Object3D();
  const update = (f, tau) => {
    const T = tau(f) / 30;
    list.forEach((l, i) => {
      const p = l.p.clone();
      let moved = 0;
      if (l.airborne) {
        p.x += T * 0.28 + Math.sin(T * 2.1 + l.phase) * 0.09;
        p.z += T * 0.1 + Math.cos(T * 1.7 + l.phase) * 0.07;
        p.y -= T * 0.14;
        if (p.y < 0.02) p.y = 0.02;
      }
      for (const g of gusts) {
        if (f < g.frame) continue;
        const d = Math.hypot(l.p.x - g.p.x, l.p.z - g.p.z);
        if (d > g.radius) continue;
        const a = (tau(f) - tau(g.frame)) / 30;
        const k = (1 - d / g.radius) * g.amp;
        const push = V(l.p.x - g.p.x, 0, l.p.z - g.p.z).normalize();
        const slide = (1 - Math.exp(-3.5 * a)) * k;
        p.addScaledVector(push, slide * 1.1);
        p.y += Math.sin(Math.PI * clamp(a / (0.55 + 0.4 * l.lift), 0, 1)) * k * l.lift * 0.75;
        moved += slide;
      }
      const flying = l.airborne || p.y > 0.04;
      dummy.position.copy(p);
      if (flying) dummy.rotation.set(l.spin.x + T * 4 + moved * 6, l.spin.y + T * 2.5, l.spin.z + moved * 4);
      else dummy.rotation.set(-Math.PI / 2, 0, l.spin.z + moved * 5);
      dummy.scale.setScalar(l.s * 0.8);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return { mesh, update };
}

// ---------------------------------------------------------------- sword trails
function trail(who, color) {
  const N = 14;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 2 * 3), 3));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array((N + 1) * 2), 1));
  const idx = [];
  for (let i = 0; i < N; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  g.setIndex(idx);
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(color) } },
      vertexShader: 'attribute float aAlpha; varying float vA; void main(){ vA=aAlpha; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor=vec4(uColor*vA, vA); }',
    }),
  );
  mesh.frustumCulled = false;
  const SPAN = 1.9; // frames of history
  const update = (f) => {
    const samples = [];
    for (let i = 0; i <= N; i++) samples.push(fightAtFrame(f - (i / N) * SPAN)[who].sword);
    let travel = 0;
    for (let i = 0; i < 5; i++) travel += samples[i].tip.distanceTo(samples[i + 1].tip);
    const speed = (travel / ((5 / N) * SPAN)) * 30; // m/s
    const strength = smooth(2.6, 9, speed);
    const pos = g.attributes.position;
    const al = g.attributes.aAlpha;
    samples.forEach((s, i) => {
      const age = i / N;
      const inner = s.hilt.clone().addScaledVector(s.dir, 0.5 + 0.24 * age);
      const tip = s.tip;
      pos.setXYZ(i * 2, inner.x, inner.y, inner.z);
      pos.setXYZ(i * 2 + 1, tip.x, tip.y, tip.z);
      al.setX(i * 2, 0);
      al.setX(i * 2 + 1, strength * Math.pow(1 - age, 1.8) * 0.7);
    });
    pos.needsUpdate = true;
    al.needsUpdate = true;
    mesh.visible = strength > 0.01;
  };
  return { mesh, update };
}

export function buildEffects(events, tau) {
  const scene = new THREE.Scene();
  const parts = { sparks: sparks(events), dust: dust(events) };
  const trails = [trail('A', '#9fc4ff'), trail('B', '#ffd58a')];
  const leaf = leaves(events);
  scene.add(parts.dust.mesh, parts.sparks.mesh, ...trails.map((t) => t.mesh));
  const update = (f, camera) => {
    parts.sparks.update(f, tau);
    parts.dust.update(f, tau, camera);
    trails.forEach((t) => t.update(f));
    leaf.update(f, tau);
  };
  return { scene, leaves: leaf.mesh, update };
}
