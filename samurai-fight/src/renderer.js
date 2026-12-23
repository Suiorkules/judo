// One object that draws any frame: scene + outlines + effects, temporal motion
// blur, bloom and grade. Used by the Remotion composition.
import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { SUN_DIR, rimUniforms, INK } from './toon.js';
import { buildSamurai } from './characters.js';
import { buildStickman } from './stickman.js';
import { buildEnvironment } from './environment.js';
import { bakeSim, buildRibbons } from './sim.js';
import { buildEffects } from './effects.js';
import { buildEvents } from './events.js';
import { bakeCamera, shotAt } from './camera.js';
import { fightAtFrame, timing } from './fight.js';
import { V, smooth, clamp } from './math.js';

const SHUTTER = 0.34; // frames

const quadScene = (material) => {
  const s = new THREE.Scene();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  m.frustumCulled = false;
  s.add(m);
  return s;
};
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (fragmentShader, uniforms, extra = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });

export function createFightRenderer(canvas, width, height, look = 'samurai') {
  const stick = look === 'stickman';
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  gl.setPixelRatio(1);
  gl.setSize(width, height, false);
  gl.autoClear = false;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;

  const events = buildEvents();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.08, 400);
  buildEnvironment(scene);

  const build = stick ? buildStickman : buildSamurai;
  const fighters = { A: build('A'), B: build('B') };
  scene.add(fighters.A.group, fighters.B.group);
  // a stickman wears only the headband: no hair, sleeves or coat tails
  const ribbons = buildRibbons(bakeSim(), stick ? (s) => s.name.startsWith('band') : undefined);
  scene.add(ribbons.group);
  const fx = buildEffects(events, timing.tau);
  scene.add(fx.leaves);
  const applyCamera = bakeCamera(events);

  // lights: warm low key from the sunset (rim + shadows), cool fill from the lens side
  scene.add(new THREE.HemisphereLight('#ffd9df', '#5c3a58', 1.05));
  const sun = new THREE.DirectionalLight('#ffbe84', 2.3);
  const sunOffset = V(0.62, 0.66, -0.43).multiplyScalar(14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 34 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#c3ccff', 1.05);
  scene.add(fill, fill.target);
  // short-lived light from the sparks
  const flashLight = new THREE.PointLight('#ffd9a0', 0, 7, 1.6);
  scene.add(flashLight);

  const outline = new OutlineEffect(gl, { defaultThickness: 0.0032, defaultColor: INK });

  const hdr = { type: THREE.HalfFloatType, depthBuffer: false };
  const sceneRT = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
  const accRT = new THREE.WebGLRenderTarget(width, height, hdr);
  const bw = Math.round(width / 4);
  const bh = Math.round(height / 4);
  const bloomA = new THREE.WebGLRenderTarget(bw, bh, hdr);
  const bloomB = new THREE.WebGLRenderTarget(bw, bh, hdr);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const accum = pass('uniform sampler2D tMap; uniform float uW; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tMap,vUv).rgb*uW, 1.); }',
    { tMap: { value: sceneRT.texture }, uW: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const bright = pass(
    'uniform sampler2D tMap; uniform vec2 uPx; varying vec2 vUv; void main(){ vec3 c=vec3(0.); for(int x=-1;x<=1;x+=2) for(int y=-1;y<=1;y+=2){ vec3 s=texture2D(tMap,vUv+vec2(x,y)*uPx).rgb; c+=max(s-vec3(1.0),0.); } gl_FragColor=vec4(min(c*.25,vec3(6.)),1.); }',
    { tMap: { value: accRT.texture }, uPx: { value: new THREE.Vector2(1 / width, 1 / height) } });
  const blur = pass(
    'uniform sampler2D tMap; uniform vec2 uStep; varying vec2 vUv; void main(){ vec3 c=texture2D(tMap,vUv).rgb*.227; float w[4]; w[0]=.194; w[1]=.122; w[2]=.054; w[3]=.016; for(int i=0;i<4;i++){ vec2 o=uStep*float(i+1)*1.5; c+=(texture2D(tMap,vUv+o).rgb+texture2D(tMap,vUv-o).rgb)*w[i]; } gl_FragColor=vec4(c,1.); }',
    { tMap: { value: null }, uStep: { value: new THREE.Vector2() } });
  const composite = pass(
    `uniform sampler2D tMap; uniform sampler2D tBloom; uniform float uFlash; uniform float uLines; uniform float uSeed;
     uniform vec2 uFocus; uniform float uAspect; varying vec2 vUv;
     float h(float n){ return fract(sin(n*91.345)*47453.21); }
     void main(){
       vec2 d = vUv - uFocus;
       float ab = uFlash*0.006 + uLines*0.004;
       vec3 c = vec3(texture2D(tMap, vUv + d*ab).r, texture2D(tMap, vUv).g, texture2D(tMap, vUv - d*ab).b);
       c += texture2D(tBloom, vUv).rgb * 0.95;
       // impact speed lines
       vec2 q = d * vec2(uAspect, 1.0);
       float a = atan(q.y, q.x) / 6.2831853 * 90.0;
       float line = step(0.72, h(floor(a) + uSeed)) * (1.0 - abs(fract(a)-0.5)*2.0);
       c += vec3(1.0,0.92,0.8) * line * smoothstep(0.16, 0.55, length(q)) * uLines;
       c += vec3(1.0,0.86,0.66) * uFlash * (1.0 - 0.55*smoothstep(0.0,0.8,length(q)));
       // soft highlight shoulder
       c = mix(c, 0.82 + 0.18*(1.0 - exp(-(c-0.82)/0.18)), step(0.82, c));
       float lum = dot(c, vec3(0.2126,0.7152,0.0722));
       c = mix(vec3(lum), c, 1.09);
       c += vec3(0.004,0.001,0.012) * (1.0 - smoothstep(0.0,0.2,lum));
       vec2 v = (vUv-0.5)*vec2(1.0,0.82);
       c *= 1.0 - 0.42*smoothstep(0.22,0.72,dot(v,v)*1.6);
       gl_FragColor = vec4(c, 1.0);
       #include <colorspace_fragment>
       gl_FragColor.rgb += (h(dot(vUv, vec2(12.9,78.2))) - 0.5) / 255.0;
     }`,
    { tMap: { value: accRT.texture }, tBloom: { value: bloomA.texture }, uFlash: { value: 0 }, uLines: { value: 0 }, uSeed: { value: 0 }, uFocus: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: width / height } });
  const quads = { accum: quadScene(accum), bright: quadScene(bright), blur: quadScene(blur), composite: quadScene(composite) };

  const draw = (quad, target, clear = true) => {
    gl.setRenderTarget(target);
    if (clear) gl.clear();
    gl.render(quad, flat);
  };

  function drawScene(t, frameNo) {
    const state = fightAtFrame(t);
    fighters.A.apply(state.A);
    fighters.B.apply(state.B);
    ribbons.update(t, state);
    applyCamera(camera, t, frameNo);
    fx.update(t, camera);

    const mid = state.A.bones.hips.p.clone().add(state.B.bones.hips.p).multiplyScalar(0.5).setY(0);
    sun.target.position.copy(mid);
    sun.position.copy(mid).add(sunOffset);
    const toCam = camera.position.clone().sub(mid).setY(0).normalize();
    fill.target.position.copy(mid);
    fill.position.copy(mid).addScaledVector(toCam, 6).add(V(0, 3.5, 0));
    rimUniforms.uSunView.value.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse);

    let glow = 0;
    for (const h of events.hits) {
      const age = t - h.frame;
      if (age >= 0 && age < 6) {
        const g = h.strength * Math.exp(-age * 0.8) * 6;
        if (g > glow) {
          glow = g;
          flashLight.position.copy(h.point);
        }
      }
    }
    flashLight.intensity = glow;

    gl.setRenderTarget(sceneRT);
    gl.clear();
    outline.render(scene, camera);
    gl.render(fx.scene, camera);
  }

  function screenPoints(t, frameNo, far) {
    const s = fightAtFrame(t);
    applyCamera(camera, t, frameNo);
    const pts = [...far];
    for (const w of ['A', 'B']) {
      const b = s[w].bones;
      pts.push(s[w].sword.tip, s[w].sword.hilt, b.head.p, b.hips.p, b.footL.p, b.footR.p);
    }
    return pts.map((p) => {
      const q = p.clone().project(camera);
      return { x: (q.x * width) / 2, y: (q.y * height) / 2, ok: q.z < 1 && Math.abs(q.x) < 1.2 && Math.abs(q.y) < 1.2 };
    });
  }

  function subframes(t0, f) {
    applyCamera(camera, f, f);
    const far = [-0.7, 0, 0.7].map((x) => V(x, 0.35, 0.5).unproject(camera).sub(camera.position).setLength(14).add(camera.position));
    const a = screenPoints(t0, f, far);
    const b = screenPoints(f, f, far);
    let px = 0;
    a.forEach((p, i) => {
      if (p.ok && b[i].ok) px = Math.max(px, Math.hypot(p.x - b[i].x, p.y - b[i].y));
    });
    const step = 3.2 * (width / 1080);
    return px < step ? 1 : clamp(Math.ceil(px / step), 2, 16);
  }

  function render(frameNo) {
    const shot = shotAt(frameNo);
    const t0 = Math.max(shot.from, frameNo - SHUTTER);
    // Enough sub-frames that the blur is continuous on screen (a few pixels per
    // step), measured on the fighters, blades and the moving background.
    const K = subframes(t0, frameNo);

    gl.setRenderTarget(accRT);
    gl.clear();
    for (let i = 0; i < K; i++) {
      const t = K === 1 ? frameNo : t0 + ((frameNo - t0) * (i + 1)) / K;
      drawScene(t, frameNo);
      accum.uniforms.uW.value = 1 / K;
      draw(quads.accum, accRT, false);
    }

    draw(quads.bright, bloomA);
    for (let i = 0; i < 2; i++) {
      blur.uniforms.tMap.value = bloomA.texture;
      blur.uniforms.uStep.value.set((i + 1) / bw, 0);
      draw(quads.blur, bloomB);
      blur.uniforms.tMap.value = bloomB.texture;
      blur.uniforms.uStep.value.set(0, (i + 1) / bh);
      draw(quads.blur, bloomA);
    }

    const big = events.hits.find((h) => h.strength >= 2);
    const since = frameNo - big.frame;
    const first = frameNo - 17;
    composite.uniforms.uFlash.value = since >= 0 && since < 6 ? [0.13, 0.06, 0.03, 0.015, 0.01, 0.005][since] : first === 0 ? 0.015 : 0;
    composite.uniforms.uLines.value = since >= 0 && since < 5 ? 0.13 * (1 - smooth(1, 5, since)) : first >= 0 && first < 3 ? 0.04 : 0;
    composite.uniforms.uSeed.value = frameNo;
    const focus = (since >= 0 && since < 9 ? big.point : events.hits[0].point).clone().project(camera);
    composite.uniforms.uFocus.value.set(focus.x * 0.5 + 0.5, focus.y * 0.5 + 0.5);
    draw(quads.composite, null);
    return K;
  }

  return { render, camera, events };
}
