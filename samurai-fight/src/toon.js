// Cel-shading materials: 3-step ramp, sun-side rim light, black inverted-hull
// outlines (same approach as the toon viewer: MeshToonMaterial + OutlineEffect).
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(0.34, 0.3, -0.89).normalize();
export const rimUniforms = { uSunView: { value: new THREE.Vector3() } };

const ramp = new THREE.DataTexture(new Uint8Array([120, 182, 255]), 3, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

export const INK = [0.035, 0.02, 0.05];

export function toon(color, { outline = 0.0032, rim = 0.55, rimColor = '#ffb27a', side, map, emissive, flat = true } = {}) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: ramp, map: map ?? null, side: side ?? THREE.FrontSide });
  if (emissive) m.emissive.set(emissive);
  m.flatShading = flat; // low-poly facets
  m.userData.outlineParameters = outline ? { thickness: outline, color: INK, alpha: 1 } : { visible: false };
  if (rim) {
    const col = new THREE.Color(rimColor);
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSunView = rimUniforms.uSunView;
      shader.uniforms.uRim = { value: col.clone().multiplyScalar(rim) };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSunView;\nuniform vec3 uRim;')
        .replace(
          '#include <opaque_fragment>',
          `float fres = 1.0 - abs(dot(normal, normalize(vViewPosition)));
           float lit = smoothstep(-0.25, 0.35, dot(normal, uSunView));
           outgoingLight += uRim * smoothstep(0.55, 0.68, fres) * lit;
           #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'rim';
  }
  return m;
}
