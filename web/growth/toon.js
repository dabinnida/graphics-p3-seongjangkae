// Toon shading + rim light for the creature (a cel-shaded toy look that also reads at night).
//
// Toon (cel) shading: the diffuse term N.L is not used as is; it is looked up in a tiny
//   gradient texture with NearestFilter, so the light falls into 3 flat bands
//   (shadow, mid, lit) instead of a smooth ramp. (THREE.MeshToonMaterial + gradientMap)
//
// Rim light, added by hand in the fragment shader (onBeforeCompile):
//   rim = (1 - n.v)^p        n = surface normal, v = direction to the eye (view space)
//   n.v is 1 where the surface faces us and 0 on the silhouette, so the outline glows.
//   Sharpened with smoothstep so it reads as a thin band of light, like a backlight.
import * as THREE from 'three';

const gradient = (() => {
  const t = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

// shared by every toon material, so main.js can turn the rim up at night (lobby)
export const rim = {
  color: { value: new THREE.Color('#ffe9c7') },
  strength: { value: 0.35 },
  power: { value: 2.5 },
};

export function toonMaterial(src) {
  const m = new THREE.MeshToonMaterial({
    color: src.color, map: src.map ?? null, gradientMap: gradient,
    emissive: src.emissive, emissiveIntensity: src.emissiveIntensity,
    transparent: src.transparent, opacity: src.opacity, side: src.side,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = rim.color;
    shader.uniforms.uRimStrength = rim.strength;
    shader.uniforms.uRimPower = rim.power;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimPower;')
      .replace('#include <opaque_fragment>', `
        float nv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float rimT = smoothstep(0.25, 0.75, pow(1.0 - nv, uRimPower));
        outgoingLight += uRimColor * rimT * uRimStrength;
        #include <opaque_fragment>`);
  };
  return m;
}

// swap every lit material under root for its toon twin (shared materials stay shared)
export function toonify(root, done = new Map()) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material?.isMeshStandardMaterial) return;
    if (!done.has(o.material)) done.set(o.material, toonMaterial(o.material));
    o.material = done.get(o.material);
  });
  return done;
}
