// Mood pebbles: one a day, shaped by code from the colour, size and bumpiness the
// person picked. Nothing is modelled by hand.
//
// Shape (procedural geometry): start from a round icosphere. Every vertex is pushed
// along its own direction n by a sum of a few sine waves that run in random
// directions d_k (seeded by the date, so each day gets its own pebble and the same
// day always gives the same one):
//
//     r(n) = 1 + bump * sum_k a_k sin(f_k (n . d_k) + phase_k)
//
// then the pebble is flattened (y * 0.6), like a river stone.
// Look from the day's emotions (each emotion has its own colour, the person only says
// how much of each, 0..100):
//   - colour bands: the strongest emotions are stacked as layers from the bottom up,
//     each layer as thick as its share of the total; neighbouring layers blend (lerp)
//   - size: the total amount of feeling that day
//   - bumpiness: how mixed the feelings were (normalised entropy of the shares:
//     one clear feeling -> smooth river stone, many at once -> lumpy stone)
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { easeOutBack } from './bezier.js';
import { EMOTIONS } from './store.js';

// small seeded random generator (mulberry32) so a date always makes the same pebble
function rng(seedText) {
  let h = 1779033703;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353), h = (h << 13) | (h >>> 19);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// the sliders give sRGB values (what the screen shows); three.js lights in linear colour
export const srgb = (rgb) => new THREE.Color().setRGB(...rgb.map((c) => c / 255), THREE.SRGBColorSpace);

// emotions -> { bands: [{ color, share }], size 0..1, bump 0..1 }
export function pebbleLook(p) {
  if (p.color) return { bands: [{ color: srgb(p.color), share: 1 }], size: p.size ?? 0.5, bump: p.bump ?? 0.5 };   // early test pebbles
  const items = EMOTIONS.map((e) => ({ e, v: p.moods?.[e.key] ?? 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  if (!items.length) return { bands: [{ color: new THREE.Color('#d8cbb8'), share: 1 }], size: 0.2, bump: 0.2 };   // "그냥 그래요"
  const total = items.reduce((a, x) => a + x.v, 0);
  const top = items.slice(0, 4);
  const sum = top.reduce((a, x) => a + x.v, 0);
  const bands = top.map((x) => ({ color: new THREE.Color(x.e.color), share: x.v / sum }));
  let H = 0;
  for (const x of items) { const q = x.v / total; H -= q * Math.log(q); }
  const bump = items.length > 1 ? H / Math.log(items.length) * Math.min(1, items.length / 3) : 0.1;
  return { bands, size: Math.min(1, total / 220), bump };
}

// colour at height h in -1..1: walk up the stacked bands and blend near each boundary
function bandColor(bands, h, out) {
  const y = (h + 1) / 2;                           // 0 at the bottom, 1 at the top
  let acc = 0;
  for (let i = 0; i < bands.length; i++) {
    const next = acc + bands[i].share;
    if (y <= next || i === bands.length - 1) {
      out.copy(bands[i].color);
      const edge = 0.06;                           // soft boundary width
      if (i < bands.length - 1 && y > next - edge) out.lerp(bands[i + 1].color, (y - (next - edge)) / (2 * edge));
      if (i > 0 && y < acc + edge) out.lerp(bands[i - 1].color, ((acc + edge) - y) / (2 * edge));
      return out;
    }
    acc = next;
  }
  return out;
}

export const pebbleRadius = (p) => 0.28 + 0.3 * pebbleLook(p).size;   // m

// returns { geometry, round, shaped, colors } so a show can morph from round to shaped
export function pebbleGeometry(p) {
  const rand = rng(p.date);
  const waves = Array.from({ length: 5 }, (_, k) => ({
    d: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
    f: 2 + rand() * 4,
    a: (0.10 + rand() * 0.08) / (1 + k * 0.4),
    ph: rand() * Math.PI * 2,
  }));
  const look = pebbleLook(p);
  const R = pebbleRadius(p);
  const bump = 0.25 + 1.5 * look.bump;
  // shared vertices (indexed), so computeVertexNormals averages them: smooth, not faceted
  const ico = new THREE.IcosahedronGeometry(1, 5);
  ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
  const geo = mergeVertices(ico);
  const pos = geo.attributes.position;
  const round = new Float32Array(pos.count * 3), shaped = new Float32Array(pos.count * 3), colors = new Float32Array(pos.count * 3);
  const n = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(pos, i).normalize();
    let r = 1;
    for (const w of waves) r += bump * w.a * Math.sin(w.f * n.dot(w.d) + w.ph);
    round.set([n.x * R, n.y * R * 0.9, n.z * R], i * 3);
    shaped.set([n.x * R * r, n.y * R * r * 0.6, n.z * R * r], i * 3);
    // colour by height: the emotion bands, a little darker underneath and lighter on top
    const h = n.y + 0.12 * Math.sin(n.x * 5 + n.z * 3);    // slightly wavy layers, like real stone
    bandColor(look.bands, Math.max(-1, Math.min(1, h)), c);
    c.multiplyScalar(0.8 + 0.25 * (n.y + 1) / 2);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  pos.array.set(shaped);
  geo.setAttribute('color', new THREE.BufferAttribute(colors.slice(), 3));
  geo.computeVertexNormals();
  return { geometry: geo, round, shaped, colors };
}

export function makePebbleMesh(p) {
  const { geometry } = pebbleGeometry(p);
  const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.05 }));
  m.castShadow = m.receiveShadow = true;
  m.name = `pebble ${p.date}`;
  return m;
}

// ------------------------------------------------------------ the forming show (~3.2 s)
//   0.0 - 1.2  motes of light gather from a sphere into one point (ease-in: x^3),
//              taking on the picked colour on the way (colour lerp)
//   1.2 - 2.4  a round blob appears and morphs into the pebble's shape
//              (per-vertex lerp round -> shaped with easeOutBack), the colour seeps in
//              from white (vertex colour lerp), and it turns slowly
//   2.4 - 3.2  it drops onto the floor with a small bounce
const MOTES = 44;
const T_GATHER = 1.2, T_SHAPE = 2.4, T_END = 3.2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export class PebbleForge {
  constructor(scene, sparkles) {
    this.scene = scene;
    this.sparkles = sparkles;
    this.t = null;
    this.onStart = [];
    this.onDone = [];                              // f(pebble, mesh): the mesh is left in the scene
    const geo = new THREE.OctahedronGeometry(0.045);
    this.motes = new THREE.Group();
    for (let i = 0; i < MOTES; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }));
      this.motes.add(m);
    }
    this.motes.visible = false;
    scene.add(this.motes);
  }

  get active() { return this.t !== null; }

  // floorY: where it lands; at: point above the floor where it forms
  play(pebble, at, floorY) {
    this.pebble = pebble;
    this.at = at.clone();
    this.floorY = floorY;
    const bands = pebbleLook(pebble).bands;
    this.color = bands[0].color.clone();
    this.moteColors = bands.map((b) => b.color);
    this.t = 0;
    for (const f of this.onStart) f();
    // motes start on a random sphere around the point
    for (const m of this.motes.children) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      m.userData.from = this.at.clone().addScaledVector(d, 1.2 + Math.random() * 0.8);
      m.userData.delay = Math.random() * 0.35;
      m.userData.color = this.moteColors[Math.floor(Math.random() * this.moteColors.length)];
      m.material.color.set('#ffffff');
    }
    this.motes.visible = true;
    const g = pebbleGeometry(pebble);
    this.geo = g;
    this.mesh = new THREE.Mesh(g.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.05,
      emissive: this.color, emissiveIntensity: 0.6 }));
    this.mesh.castShadow = true;
    this.mesh.name = `pebble ${pebble.date}`;
    this.mesh.visible = false;
    this.mesh.position.copy(this.at);
    this.scene.add(this.mesh);
  }

  update(dt) {
    if (this.t === null) return;
    const t = (this.t += dt);
    // 1. gather
    for (const m of this.motes.children) {
      const u = clamp01((t - m.userData.delay) / (T_GATHER - m.userData.delay));
      m.position.copy(m.userData.from).lerp(this.at, u * u * u);      // ease-in: slow, then rushing in
      m.material.color.setRGB(1, 1, 1).lerp(m.userData.color, u);
      m.material.opacity = t < T_GATHER ? 0.3 + 0.7 * u : 0;
      m.rotation.y += dt * 8;
    }
    if (t >= T_GATHER && !this.mesh.visible) {
      this.motes.visible = false;
      this.mesh.visible = true;
      this.sparkles.burst(this.at, { count: 14, color: '#ffffff', speed: 1.6, up: 1.2 });
    }
    const pos = this.mesh.geometry.attributes.position, col = this.mesh.geometry.attributes.color;
    if (t >= T_GATHER && t < T_SHAPE + dt) {
      // 2. shape: round -> pebble, white -> colour, pop in size
      const u = clamp01((t - T_GATHER) / (T_SHAPE - T_GATHER));
      const k = easeOutBack(u);
      const { round, shaped, colors } = this.geo;
      for (let i = 0; i < pos.array.length; i++) pos.array[i] = round[i] + (shaped[i] - round[i]) * k;
      const w = 1 - clamp01(u * 1.4);                // colour seeps in a bit faster than the shape
      for (let i = 0; i < col.array.length; i++) col.array[i] = colors[i] + (1 - colors[i]) * w;
      pos.needsUpdate = col.needsUpdate = true;
      this.mesh.geometry.computeVertexNormals();
      this.mesh.scale.setScalar(Math.max(0.05, Math.min(1, clamp01(u * 1.6) ** 0.5)));
      this.mesh.material.emissiveIntensity = 0.6 * (1 - u);
      this.mesh.rotation.y += dt * 2.5;
      this.mesh.position.y = this.at.y + 0.05 * Math.sin(t * 6);
    }
    if (t >= T_SHAPE) {
      // 3. drop: a falling parabola, then a damped bounce |sin| * e^-t
      const u = t - T_SHAPE;
      const fall = this.at.y - this.floorY - pebbleRadius(this.pebble) * 0.45;
      const tf = Math.sqrt((2 * fall) / 12);           // time to fall with g = 12
      const y = u < tf ? fall - 6 * u * u : 0.12 * Math.abs(Math.sin((u - tf) * 14)) * Math.exp(-(u - tf) * 7);
      this.mesh.position.y = this.floorY + pebbleRadius(this.pebble) * 0.45 + y;
      this.mesh.material.emissiveIntensity = 0;
    }
    if (t >= T_END) {
      this.t = null;
      for (const f of this.onDone) f(this.pebble, this.mesh);
    }
  }
}
