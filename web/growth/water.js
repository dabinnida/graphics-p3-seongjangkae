// 기분 연못 water as a hand-written GLSL shader (THREE.ShaderMaterial).
//
// Vertex shader: the same wave function as Pond.height() runs on the GPU for every vertex
//   y = ambient sines + sum over splashes  A e^(-age/tau) e^(-(c*age - r) * 0.8) sin(k r - w age)
// and the normal comes from the slope by central differences:
//   n = normalize(-dh/dx, 1, -dh/dz)
//
// Fragment shader: lighting by hand
//   Fresnel (Schlick):  F = F0 + (1 - F0) (1 - n.v)^5     looking straight down -> see the
//                                                          pebbles; at a grazing angle -> sky
// reflection colour: HDR sky photo (environment map) sampled with r = reflect(-v, n)
//   specular (Blinn-Phong): (n.h)^shininess, h = normalize(l + v)   sun glints on the ripples
//   alpha grows with F, so the water is clear from above and mirror-like at the edges
import * as THREE from 'three';

export const MAX_SPLASHES = 8;

const vertexShader = /* glsl */`
uniform float uTime;
uniform float uR;
uniform float uBump;
uniform vec4 uSplash[${MAX_SPLASHES}];   // x, z, age, on (1 or 0)
varying vec3 vWorld;
varying vec3 vNormal;
varying float vEdge;

float height(vec2 p) {
  float y = 0.012 * sin(p.x * 2.1 + uTime * 1.3) + 0.01 * sin(p.y * 2.7 - uTime * 1.1);
  for (int i = 0; i < ${MAX_SPLASHES}; i++) {
    vec4 s = uSplash[i];
    float r = distance(p, s.xy), front = 1.4 * s.z;            // ring front speed c = 1.4 m/s
    if (s.w > 0.5 && r < front)
      y += 0.07 * exp(-s.z) * exp(-(front - r) * 0.8) * sin(9.0 * r - 12.0 * s.z);
  }
  return y * (1.0 - smoothstep(uR - 0.35, uR - 0.05, length(p)));     // the rim holds the edge still
}

void main() {
  vec2 p = position.xz;
  float e = 0.03;
  float h = height(p);
  float dx = (height(p + vec2(e, 0.0)) - height(p - vec2(e, 0.0))) / (2.0 * e);
  float dz = (height(p + vec2(0.0, e)) - height(p - vec2(0.0, e))) / (2.0 * e);
  vec4 world = modelMatrix * vec4(p.x, h, p.y, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * vec3(-dx * uBump, 1.0, -dz * uBump));   // uBump: slope exaggerated for shading only
  vEdge = length(p) / uR;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragmentShader = /* glsl */`
uniform vec3 uLightDir;      // toward the sun
uniform vec3 uDeep;          // water colour looking straight down
uniform vec3 uHorizon;       // sky near the horizon
uniform vec3 uZenith;        // sky overhead
uniform float uShininess;
uniform sampler2D uSky;      // HDR 하늘 사진
uniform float uUseSky;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vEdge;

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float cosT = clamp(dot(n, v), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);                 // Schlick, F0 = 0.02 for water
  vec3 r = reflect(-v, n);
  vec3 sky = mix(uHorizon, uZenith, clamp(r.y, 0.0, 1.0));
  // 환경 맵: 반사 방향 r로 하늘 사진(equirectangular)을 읽음
  vec2 skyUv = vec2(atan(r.z, r.x) / 6.2831853 + 0.5, asin(clamp(r.y, -1.0, 1.0)) / 3.1415927 + 0.5);
  sky = mix(sky, texture2D(uSky, skyUv).rgb, uUseSky);
  vec3 h = normalize(uLightDir + v);
  float spec = pow(max(dot(n, h), 0.0), uShininess);
  vec3 col = mix(uDeep, sky, F) + vec3(1.0, 0.98, 0.9) * spec * 1.4;
  col = mix(col, vec3(1.0), smoothstep(0.93, 1.0, vEdge) * 0.35); // a little foam at the rim
  float alpha = clamp(0.32 + 0.6 * F + spec, 0.0, 0.95);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeWaterMaterial(r) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    transparent: true, depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uR: { value: r },
      uBump: { value: 3.0 },
      uSplash: { value: Array.from({ length: MAX_SPLASHES }, () => new THREE.Vector4()) },
      uLightDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
      uDeep: { value: new THREE.Color('#2f7d99') },
      uHorizon: { value: new THREE.Color('#f2fbff') },
      uZenith: { value: new THREE.Color('#86c3ec') },
      uShininess: { value: 140 },
      uSky: { value: null },
      uUseSky: { value: 0 },
    },
  });
}
