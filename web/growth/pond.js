// 기분 연못: every day's pebble ends up on the bottom of this pond.
//
// Water surface: a disc mesh moved by a GLSL vertex shader (see water.js):
//   y(x, z, t) = ambient waves (two small sines)
//              + sum over splashes  A e^(-age/tau) sin(k r - w age)   for r < c * age
// where r is the distance to the splash point: a ring that spreads at speed c and dies out.
// height() below is the same function on the CPU, for the lily pads that float on it.
//
// A pebble goes in like this:
//   1. thrown from above the creature's head on a ballistic arc
//      p(t) = p0 + v0 t + g t^2 / 2, with v0 chosen so it hits the slot after T seconds:
//      v0 = (p1 - p0) / T - g T / 2
//   2. splash: a ripple ring, droplets (sparkles)
//   3. sinks: semi-implicit Euler with drag, so it reaches a slow terminal speed,
//      rocking a little, until it rests on the bottom.
import * as THREE from 'three';
import { makePebbleMesh, pebbleRadius } from './pebble.js';
import { deCasteljau } from './bezier.js';
import { makeWaterMaterial, MAX_SPLASHES } from './water.js';

const WATER_Y = 0.32;       // m, water surface height
const BED_Y = 0.02;         // pond bottom
const G = new THREE.Vector3(0, -12, 0);

export class Pond {
  constructor(scene, { pos, r }, sparkles) {
    this.scene = scene;
    this.sparkles = sparkles;
    this.center = new THREE.Vector3(pos[0], 0, pos[2]);
    this.r = r;
    this.group = new THREE.Group();
    this.group.position.copy(this.center);
    scene.add(this.group);

    // basin and stone rim
    const bed = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshStandardMaterial({ color: '#4e7f8f', roughness: 0.9 }));
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = 0.005;
    bed.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r + 0.05, 0.22, 12, 64), new THREE.MeshStandardMaterial({ color: '#c9c1b4', roughness: 0.85 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.12;
    rim.scale.z = 0.8;
    rim.castShadow = rim.receiveShadow = true;

    // water: a disc with many rings of vertices, so the waves have something to move
    this.water = new THREE.Mesh(this.ringDisc(r), makeWaterMaterial(r));
    this.water.position.y = WATER_Y;
    this.water.renderOrder = 2;
    this.group.add(bed, rim, this.water);

    // lily pads: thin discs with a notch, floating on the same wave function as the water
    this.lilies = [];
    const padMat = new THREE.MeshStandardMaterial({ color: '#5fae5a', roughness: 0.7, side: THREE.DoubleSide });
    for (const [x, z, s] of [[-1.6, 0.9, 1], [1.5, -1.2, 0.8], [0.9, 1.7, 0.7], [-1.0, -1.7, 0.9]]) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * s, 0.28 * s, 0.02, 24, 1, false, 0.3, Math.PI * 2 - 0.6), padMat);
      pad.position.set(x, WATER_Y, z);
      pad.rotation.y = x * 2 + z;
      pad.castShadow = true;
      this.group.add(pad);
      this.lilies.push(pad);
    }
    this.splashes = [];       // { x, z, age }
    this.flying = [];         // pebbles on their way in
    this.meshes = new Map();  // date -> mesh
    this.t = 0;
    this.onSplash = [];       // f(pebble)
    this.onSettled = [];      // f(pebble)
    this.held = null;         // a pebble taken out to look at: { date, mesh, from, t, dir }
  }

  // a disc made of concentric rings (CircleGeometry has only one ring)
  ringDisc(r, rings = 28, seg = 72) {
    const pos = [0, 0, 0], idx = [];
    for (let i = 1; i <= rings; i++) {
      const rr = (r * i) / rings;
      for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2; pos.push(Math.cos(a) * rr, 0, Math.sin(a) * rr); }
    }
    const at = (i, j) => 1 + (i - 1) * seg + (j % seg);
    for (let j = 0; j < seg; j++) idx.push(0, at(1, j + 1), at(1, j));
    for (let i = 1; i < rings; i++) {
      for (let j = 0; j < seg; j++) {
        const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1);
        idx.push(a, b, d, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // where the i-th pebble rests: a sunflower spiral (golden angle) inside the pond
  slot(i) {
    const a = i * 2.39996, rr = Math.min(this.r - 0.5, 0.3 + 0.55 * Math.sqrt(i));
    return this.center.clone().add(new THREE.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr));
  }

  restY(p) { return BED_Y + pebbleRadius(p) * 0.4; }

  // pebbles already in the pond (loading a save): put them straight on the bottom
  place(pebble, i) {
    const m = makePebbleMesh(pebble);
    const s = this.slot(i);
    m.position.set(s.x, this.restY(pebble), s.z);
    m.rotation.y = i * 1.3;
    this.scene.add(m);
    this.meshes.set(pebble.date, m);
  }

  // throw a pebble in from `from` (world point); i = its slot
  throwIn(pebble, mesh, from, i) {
    const p1 = this.slot(i).setY(WATER_Y);
    const T = 0.85;
    const v = p1.clone().sub(from).divideScalar(T).addScaledVector(G, -T / 2);   // v0 = (p1 - p0)/T - g T/2
    mesh.position.copy(from);
    if (!mesh.parent) this.scene.add(mesh);
    this.meshes.set(pebble.date, mesh);
    this.flying.push({ pebble, mesh, v, phase: 'air', spin: new THREE.Vector3(3, 5, 2), rest: this.restY(pebble) });
  }

  // ---- taking a pebble out to look at it again (and putting it back)
  // which resting pebble does this ray hit? (exact triangles, THREE.Raycaster)
  pick(ray) {
    if (this.held) return null;
    const rc = new THREE.Raycaster(ray.origin, ray.direction);
    const resting = [...this.meshes.entries()].filter(([, m]) => !this.flying.some((f) => f.mesh === m));
    const hits = rc.intersectObjects(resting.map(([, m]) => m), false);
    if (!hits.length) return null;
    return resting.find(([, m]) => m === hits[0].object)[0];
  }
  // lift it out along a Bezier curve P0 (rest) -> P1 (straight above) -> P2 (in front of the viewer)
  hold(date, viewPoint) {
    const m = this.meshes.get(date);
    if (!m || this.held) return false;
    const p0 = m.position.clone(), p2 = viewPoint.clone();
    const p1 = p0.clone().setY(Math.max(p0.y, p2.y) + 1.0);
    this.held = { date, mesh: m, pts: [p0, p1, p2], t: 0, dir: 1, rot0: m.rotation.y };
    this.splashes.push({ x: p0.x - this.center.x, z: p0.z - this.center.z, age: 0 });
    return true;
  }
  release() { if (this.held && this.held.dir === 1 && this.held.t >= 1) this.held.dir = -1; }

  update(dt) {
    this.t += dt;
    if (this.held) {                                  // out: 0 -> 1, held, back: 1 -> 0
      const h = this.held, m = h.mesh;
      h.t = Math.min(1, Math.max(0, h.t + h.dir * dt / 1.0));
      const u = h.t * h.t * (3 - 2 * h.t);
      m.position.copy(deCasteljau(h.pts, u));
      m.rotation.y += dt * (0.6 + 2 * (1 - u));
      m.rotation.x = 0.5 * u;                          // tip it toward the viewer
      m.scale.setScalar(1 + 0.7 * u);                  // and bring it closer
      if (h.t >= 1) m.position.y += 0.04 * Math.sin(this.t * 2);
      if (h.dir === -1 && h.t <= 0) {
        m.rotation.x = 0;
        m.scale.setScalar(1);
        this.splashes.push({ x: h.pts[0].x - this.center.x, z: h.pts[0].z - this.center.z, age: 0 });
        this.held = null;
        for (const f of this.onReturned ?? []) f();
      }
    }
    // pebbles: air -> splash -> sink -> rest
    for (const f of this.flying) {
      const m = f.mesh;
      if (f.phase === 'air') {
        f.v.addScaledVector(G, dt);                   // semi-implicit Euler
        m.position.addScaledVector(f.v, dt);
        m.rotation.x += f.spin.x * dt; m.rotation.y += f.spin.y * dt;
        if (m.position.y <= WATER_Y) {
          f.phase = 'sink';
          f.v.set(0, f.v.y * 0.25, 0);                // the water takes most of the speed
          this.splashes.push({ x: m.position.x - this.center.x, z: m.position.z - this.center.z, age: 0 });
          this.sparkles.burst(m.position.clone().setY(WATER_Y + 0.05), { count: 16, color: '#d6f3ff', speed: 1.6, up: 3 });
          for (const g of this.onSplash) g(f.pebble);
        }
      } else if (f.phase === 'sink') {
        f.v.y += (-3 - 4 * f.v.y) * dt;               // weight minus drag: terminal speed 0.75 m/s
        m.position.y += f.v.y * dt;
        m.rotation.x *= 1 - 2 * dt; m.rotation.z = 0.15 * Math.sin(this.t * 5) * Math.max(0, m.position.y - f.rest);
        if (m.position.y <= f.rest) {
          m.position.y = f.rest;
          m.rotation.x = m.rotation.z = 0;
          f.phase = 'done';
          for (const g of this.onSettled) g(f.pebble);
        }
      }
    }
    this.flying = this.flying.filter((f) => f.phase !== 'done');

    // water surface
    for (const s of this.splashes) s.age += dt;
    this.splashes = this.splashes.filter((s) => s.age < 3.5).slice(-MAX_SPLASHES);
    const u = this.water.material.uniforms;
    u.uTime.value = this.t;
    u.uSplash.value.forEach((v, i) => { const s = this.splashes[i]; if (s) v.set(s.x, s.z, s.age, 1); else v.w = 0; });
    this.sun ??= (() => { let l = null; this.scene.traverse((o) => { if (o.isDirectionalLight) l ??= o; }); return l; })();
    if (this.sun) u.uLightDir.value.subVectors(this.sun.position, this.sun.target.position).normalize();
    // lily pads ride the same surface: height at their centre, tilt from the slope
    for (const p of this.lilies) {
      const x = p.position.x, z = p.position.z, e = 0.05;
      p.position.y = WATER_Y + this.height(x, z) + 0.01;
      p.rotation.x = -(this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
      p.rotation.z = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e);
    }
  }

  // water height at (x, z) in pond space: ambient waves plus every splash ring
  height(x, z) {
    let y = 0.012 * Math.sin(x * 2.1 + this.t * 1.3) + 0.01 * Math.sin(z * 2.7 - this.t * 1.1);
    for (const s of this.splashes) {
      const r = Math.hypot(x - s.x, z - s.z), front = 1.4 * s.age;     // c = 1.4 m/s
      if (r < front) y += 0.07 * Math.exp(-s.age) * Math.exp(-(front - r) * 0.8) * Math.sin(9 * r - 12 * s.age);
    }
    const d = Math.hypot(x, z), a = this.r - 0.05, b = this.r - 0.35;   // the rim holds the edge still
    const k = Math.min(1, Math.max(0, (d - b) / (a - b)));
    return y * (1 - k * k * (3 - 2 * k));                              // = 1 - GLSL smoothstep(b, a, d)
  }
}
