// Sunset courtyard: stone floor, torii, lanterns, maples, bamboo, mountains.
import * as THREE from 'three';
import { toon, SUN_DIR } from './toon.js';
import { rng, V } from './math.js';

function sky() {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uSun: { value: SUN_DIR } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 uSun; varying vec3 vDir;
        vec3 srgb(float r,float g,float b){ return pow(vec3(r,g,b)/255.0, vec3(2.2)); }
        void main(){
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 c = mix(srgb(255.,200.,128.), srgb(255.,128.,112.), smoothstep(0.02,0.2,h));
          c = mix(c, srgb(212.,84.,134.), smoothstep(0.17,0.4,h));
          c = mix(c, srgb(122.,58.,140.), smoothstep(0.36,0.62,h));
          c = mix(c, srgb(40.,30.,92.), smoothstep(0.58,0.95,h));
          float a = atan(d.z, d.x);
          // cel-shaded cloud bands
          float band = sin(h*46.0 + sin(a*3.0)*2.2 + sin(a*7.0+1.3)*0.9) + sin(a*5.0+h*9.0)*0.55;
          float cloud = smoothstep(0.86,0.96,band) * smoothstep(0.05,0.11,h) * (1.0-smoothstep(0.55,0.75,h));
          c = mix(c, mix(srgb(255.,176.,130.), srgb(168.,72.,146.), smoothstep(0.14,0.55,h)), cloud*0.9);
          float s = dot(d, uSun);
          c += srgb(255.,170.,90.) * pow(max(s,0.0), 18.0) * 0.55;
          c = mix(c, srgb(255.,240.,190.)*1.35, smoothstep(0.9958,0.9964,s));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.material.userData.outlineParameters = { visible: false };
  return mesh;
}

function floorTexture() {
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const r = rng(5);
  g.fillStyle = '#54404a';
  g.fillRect(0, 0, S, S);
  const rows = 8;
  const h = S / rows;
  for (let y = 0; y < rows; y++) {
    let x = -r() * h;
    while (x < S) {
      const w = h * (0.9 + r() * 1.1);
      const v = r();
      for (const off of [0, S]) {
        // wrap horizontally for seamless tiling
        g.fillStyle = `rgb(${142 + v * 28},${110 + v * 22},${118 + v * 20})`;
        g.fillRect(x + 3 - off, y * h + 3, w - 6, h - 6);
        g.fillStyle = 'rgba(255,225,200,0.16)';
        g.fillRect(x + 3 - off, y * h + 3, w - 6, 5);
      }
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(70,40,55,${0.05 + r() * 0.12})`;
        g.beginPath();
        g.arc(x + r() * w, y * h + r() * h, 1 + r() * 7, 0, 7);
        g.fill();
      }
      x += w;
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(22, 22);
  t.anisotropy = 8;
  return t;
}

const add = (parent, geo, mat, p, r = [0, 0, 0], s, shadow = true) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p);
  m.rotation.set(...r);
  if (s) m.scale.set(...s);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
};

function torii(mat, dark) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    add(g, new THREE.CylinderGeometry(0.2, 0.25, 4.6, 8), mat, [s * 1.9, 2.3, 0]);
    add(g, new THREE.CylinderGeometry(0.32, 0.34, 0.3, 8), dark, [s * 1.9, 0.15, 0]);
  }
  add(g, new THREE.BoxGeometry(5.0, 0.26, 0.26), mat, [0, 3.55, 0]);
  add(g, new THREE.BoxGeometry(5.6, 0.3, 0.42), mat, [0, 4.6, 0]);
  add(g, new THREE.BoxGeometry(5.9, 0.16, 0.52), dark, [0, 4.82, 0]);
  for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.9, 0.16, 0.52), dark, [s * 3.15, 4.92, 0], [0, 0, s * 0.2]);
  add(g, new THREE.BoxGeometry(0.24, 0.8, 0.2), mat, [0, 4.07, 0]);
  return g;
}

function lantern(stone, glow) {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.3, 0.36, 0.18, 6), stone, [0, 0.09, 0]);
  add(g, new THREE.CylinderGeometry(0.12, 0.16, 0.72, 6), stone, [0, 0.54, 0]);
  add(g, new THREE.CylinderGeometry(0.3, 0.2, 0.16, 6), stone, [0, 0.98, 0]);
  add(g, new THREE.BoxGeometry(0.3, 0.28, 0.3), glow, [0, 1.2, 0]);
  for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) add(g, new THREE.BoxGeometry(0.05, 0.3, 0.05), stone, [x * 0.15, 1.2, z * 0.15]);
  add(g, new THREE.ConeGeometry(0.5, 0.32, 6), stone, [0, 1.5, 0]);
  add(g, new THREE.SphereGeometry(0.08, 6, 4), stone, [0, 1.7, 0]);
  return g;
}

export function buildEnvironment(scene) {
  const env = new THREE.Group();
  scene.add(env);
  scene.add(sky());
  scene.fog = new THREE.Fog(new THREE.Color('#d9788a'), 22, 95);

  const ground = toon('#ffffff', { outline: 0, rim: 0, map: floorTexture(), flat: false });
  add(env, new THREE.CircleGeometry(90, 48), ground, [0, 0, 0], [-Math.PI / 2, 0, 0], null, false);

  const red = toon('#b3323a', { outline: 0.0022, rim: 0.5 });
  const dark = toon('#2c1a2b', { outline: 0.0022, rim: 0.3 });
  const stone = toon('#8d7489', { outline: 0.0024, rim: 0.6 });
  const glow = toon('#ffd27a', { outline: 0, rim: 0, emissive: '#ff9a2e' });

  const gate = torii(red, dark);
  gate.position.set(-0.6, 0, -12);
  env.add(gate);
  const gate2 = torii(red, dark);
  gate2.position.set(15, 0, -3);
  gate2.rotation.y = -1.35;
  env.add(gate2);

  for (const [x, z] of [[-3.8, -6.4], [5.4, -7.2], [9.5, -3.5], [-7.8, -1.5], [8.6, 6.8], [-6.4, 7.4]]) {
    const l = lantern(stone, glow);
    l.position.set(x, 0, z);
    env.add(l);
  }

  // perimeter wall with a tiled roof
  const wall = toon('#c4909a', { outline: 0.002, rim: 0 });
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const R = 21;
    const x = Math.sin(a) * R;
    const z = Math.cos(a) * R;
    const seg = new THREE.Group();
    seg.position.set(x, 0, z);
    seg.rotation.y = a;
    add(seg, new THREE.BoxGeometry(2.7, 1.5, 0.35), wall, [0, 0.75, 0], [0, 0, 0], null, false);
    add(seg, new THREE.BoxGeometry(3.05, 0.22, 0.85), dark, [0, 1.6, 0], [0, 0, 0], null, false);
    add(seg, new THREE.BoxGeometry(0.22, 1.6, 0.42), dark, [1.4, 0.8, 0], [0, 0, 0], null, false);
    env.add(seg);
  }

  // maples
  const r = rng(11);
  const leafMats = ['#d8493f', '#ef7a35', '#a92f4a'].map((c) => toon(c, { outline: 0.003, rim: 0.45 }));
  const trunk = toon('#4a2b35', { outline: 0.0022, rim: 0.3 });
  const blob = new THREE.IcosahedronGeometry(1, 0);
  for (const [x, z, s] of [[-9, -9, 1.3], [8.5, -11, 1.45], [-13, -3, 1.2], [13, 7, 1.1], [-11, 9, 1.25], [4, -16, 1.6], [-5, -17, 1.5], [17, -10, 1.5], [1, 16, 1.3]]) {
    const t = new THREE.Group();
    t.position.set(x, 0, z);
    add(t, new THREE.CylinderGeometry(0.14 * s, 0.24 * s, 2.6 * s, 6), trunk, [0, 1.3 * s, 0]);
    add(t, new THREE.CylinderGeometry(0.06 * s, 0.1 * s, 1.3 * s, 5), trunk, [0.4 * s, 2.5 * s, 0], [0, 0, -0.8]);
    const mat = leafMats[Math.floor(r() * 3)];
    for (let i = 0; i < 9; i++) {
      const rad = (0.55 + r() * 0.6) * s;
      add(t, blob, mat, [(r() - 0.5) * 2.6 * s, (2.8 + r() * 1.3) * s, (r() - 0.5) * 2.2 * s], [r() * 3, r() * 3, 0], [rad, rad * 0.72, rad], false);
    }
    env.add(t);
  }

  // bamboo stands
  const bam = toon('#5d7a4f', { outline: 0.0022, rim: 0.6 });
  const leaf = toon('#6f8f52', { outline: 0, rim: 0.4, side: THREE.DoubleSide });
  const stalk = new THREE.CylinderGeometry(0.055, 0.07, 1, 6);
  const node = new THREE.CylinderGeometry(0.075, 0.075, 0.03, 6);
  const blade = new THREE.ConeGeometry(0.07, 0.55, 3);
  for (const [cx, cz] of [[-8.5, -5.5], [11.5, -6.5], [-12, 3.5], [11, 3]]) {
    for (let i = 0; i < 9; i++) {
      const x = cx + (r() - 0.5) * 2.2;
      const z = cz + (r() - 0.5) * 2.2;
      const h = 3.5 + r() * 2.8;
      const lean = (r() - 0.5) * 0.14;
      add(env, stalk, bam, [x, h / 2, z], [0, 0, lean], [1, h, 1]);
      for (let k = 1; k < h; k += 0.75) add(env, node, bam, [x - Math.sin(lean) * (k - h / 2), k, z], [0, 0, lean], null, false);
      for (let k = 0; k < 7; k++)
        add(env, blade, leaf, [x + (r() - 0.5) * 0.8, h * (0.65 + r() * 0.38), z + (r() - 0.5) * 0.8], [r() * 3, r() * 3, 1.9 + r()], [1, 1, 0.18], false);
    }
  }

  // layered mountains (flat silhouettes beyond the walls)
  const layers = [[60, '#8c4a7c', 9, 7, 0], [82, '#b0567a', 15, 10, 0.11]];
  for (const [R, col, hMax, hMin, off] of layers) {
    const m = new THREE.MeshBasicMaterial({ color: col, fog: false });
    m.userData.outlineParameters = { visible: false };
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + off;
      const h = hMin + r() * (hMax - hMin);
      // keep the sun visible in a saddle
      const dir = V(Math.sin(a), 0, Math.cos(a));
      const sunward = dir.dot(V(SUN_DIR.x, 0, SUN_DIR.z).normalize());
      const hh = sunward > 0.94 ? h * 0.45 : h;
      add(env, new THREE.ConeGeometry(R * 0.17 * (0.7 + r() * 0.6), hh, 5), m, [dir.x * R, hh / 2 - 0.5, dir.z * R], [0, r() * 3, 0], null, false);
    }
  }
  return env;
}
