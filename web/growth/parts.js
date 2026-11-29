// Body parts of the creature, built only from three.js primitive shapes
// (sphere, capsule, cone, torus). No new model files are needed.
//
// Every builder returns a THREE.Group whose origin is the point where the part is
// attached. The creature puts that group into a socket, so the part inherits the
// body's transform (hierarchical transform: M_part_world = M_parent_world * M_part).
import * as THREE from 'three';

// soft, toy-like material
export function toy(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.0, ...extra });
}

function mesh(geometry, material, { pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0] } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(...pos);
  m.scale.set(...scale);
  m.rotation.set(...rot);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export const BODY_R = 0.42;        // body sphere radius (m)
export const BODY_FLAT = 0.92;     // body is a slightly flattened ellipsoid
export const BODY_COLOR = '#ffadc6';

// Body ellipsoid + face. The body material is returned separately, because skin
// looks (glow, colour) change this one material.
export function makeBody() {
  const group = new THREE.Group();
  const material = toy(BODY_COLOR, { roughness: 0.5 });
  const body = mesh(new THREE.SphereGeometry(BODY_R, 40, 28), material, { scale: [1, BODY_FLAT, 1] });
  group.add(body);

  // face on the +Z side (+Z is "forward" for the pack's headingOf)
  const face = new THREE.Group();
  const black = toy('#2b2230', { roughness: 0.3 });
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(sx * 0.145, 0.07, 0.36);
    eye.add(mesh(new THREE.SphereGeometry(0.058, 20, 14), black, { scale: [1, 1.15, 0.6] }));
    eye.add(mesh(new THREE.SphereGeometry(0.018, 10, 8), white, { pos: [0.018, 0.025, 0.03] }));
    face.add(eye);
    eyes.push(eye);
    face.add(mesh(new THREE.SphereGeometry(0.06, 16, 10), toy('#ffadc0'), {
      pos: [sx * 0.25, -0.03, 0.32], scale: [1, 0.55, 0.35], rot: [0, sx * 0.6, 0] }));
  }
  const mouth = mesh(new THREE.TorusGeometry(0.035, 0.011, 8, 16, Math.PI), black,
    { pos: [0, -0.02, 0.385], rot: [0, 0, Math.PI] });
  face.add(mouth);
  group.add(face);
  return { group, material, eyes, mouth };
}

// Small round feet for level 1 (a blob that waddles).
export function makeNubs() {
  const group = new THREE.Group();
  const m = toy('#ff9fbb');
  for (const sx of [-1, 1]) group.add(mesh(new THREE.SphereGeometry(0.09, 16, 10), m, { pos: [sx * 0.16, 0.04, 0.1], scale: [1, 0.5, 1.3] }));
  return group;
}

// Legs for level 2. Each leg hangs from a hip group so it swings around the hip.
export const LEG_LEN = 0.2;
export function makeLegs() {
  const group = new THREE.Group();
  const m = toy('#ff9fbb');
  const hips = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.15, LEG_LEN, 0);
    hip.add(mesh(new THREE.CapsuleGeometry(0.07, LEG_LEN - 0.07, 6, 12), m, { pos: [0, -LEG_LEN / 2, 0] }));
    hip.add(mesh(new THREE.SphereGeometry(0.09, 16, 10), m, { pos: [0, -LEG_LEN + 0.03, 0.05], scale: [1, 0.55, 1.35] }));
    group.add(hip);
    hips.push(hip);
  }
  return { group, hips };
}

// Small wings on the back for level 3 (double jump). They flap on the second jump.
export function makeWinglets() {
  const group = new THREE.Group();
  const m = toy('#fff4fa', { roughness: 0.4 });
  const wings = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();               // hinge where the wing meets the back
    pivot.position.set(sx * 0.2, 0.08, -0.3);
    pivot.rotation.y = sx * 0.5;
    pivot.add(mesh(new THREE.SphereGeometry(0.16, 20, 12), m, { pos: [sx * 0.13, 0.04, 0], scale: [1, 0.6, 0.18], rot: [0, 0, sx * 0.35] }));
    group.add(pivot);
    wings.push(pivot);
  }
  return { group, wings };
}
