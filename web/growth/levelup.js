// Level-up show (about 2.8 s), played when finished goals reach a new level.
//
//   0.00 - 0.40  crouch           squash target 0.68, a light pillar rises from the floor
//   0.40 - 1.40  rise and spin    lift = H * easeOutCubic, two turns with smoothstep,
//                                 sparkles spiral up the pillar (a helix: r cos a, y, r sin a)
//   1.45         reveal           the new body part grows in (legs, wings) with a puff,
//                                 a burst of sparkles and a white flash of the body
//   1.90 - 2.30  fall             lift = H * (1 - u^2), like gravity: slow first, then fast
//   2.30         land             spring kick (squash), a shock ring on the floor
//   2.30 - 2.80  pillar fades out
//
// The pillar is an open cylinder with additive blending: its colour is added to what is
// behind it, so it only brightens. Each vertex has an alpha (vertex colour with 4
// components) that goes from 1 at the floor to 0 at the top, so the light fades upward.
import * as THREE from 'three';

const T = { crouch: 0.4, top: 1.4, reveal: 1.45, fall: 1.9, land: 2.3, end: 2.8 };
const H = 1.1;                                     // m, how high the creature floats
const smooth = (x) => x * x * (3 - 2 * x);
const easeOutCubic = (x) => 1 - (1 - x) ** 3;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function makePillar() {
  const geo = new THREE.CylinderGeometry(0.85, 0.95, 5, 40, 8, true);
  geo.translate(0, 2.5, 0);                        // stand on the floor
  const pos = geo.attributes.position, col = [];
  const base = new THREE.Color('#ffd27a');
  for (let i = 0; i < pos.count; i++) {
    const a = 1 - pos.getY(i) / 5;                 // 1 at the floor, 0 at the top
    col.push(base.r, base.g, base.b, a * a);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
}

function makeRing() {
  const mat = new THREE.MeshBasicMaterial({ color: '#fff6d0', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), mat);
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

export class LevelUpShow {
  constructor(scene, player, sparkles) {
    this.scene = scene;
    this.player = player;
    this.sparkles = sparkles;
    this.group = new THREE.Group();
    this.pillar = makePillar();
    this.ring = makeRing();
    this.motes = [];
    const moteGeo = new THREE.OctahedronGeometry(0.05);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Mesh(moteGeo, new THREE.MeshBasicMaterial({ color: i % 3 ? '#ffe680' : '#ffffff',
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.userData = { phase: (i / 26) * Math.PI * 2, r: 0.55 + 0.25 * Math.random(), speed: 0.9 + 0.5 * Math.random() };
      this.motes.push(m);
      this.group.add(m);
    }
    this.group.add(this.pillar, this.ring);
    this.group.visible = false;
    scene.add(this.group);
    this.t = null;
    this.onStart = [];
    this.onEnd = [];
  }

  get active() { return this.t !== null; }

  play() {
    this.t = 0;
    this.revealed = this.landed = false;
    this.group.position.copy(this.player.pos);
    this.group.visible = true;
    this.player.growDuration = T.end;
    this.spin0 = this.player.lift.rotation.y;
    for (const f of this.onStart) f();
  }

  update(dt) {
    if (this.t === null) return;
    const pl = this.player, t = (this.t += dt);
    this.group.position.copy(pl.pos);

    // creature: crouch, rise with two turns, hover, fall
    let y = 0, sq = 1;
    if (t < T.crouch) sq = 0.68;
    else if (t < T.top) { const u = (t - T.crouch) / (T.top - T.crouch); y = H * easeOutCubic(u); sq = 1.18; }
    else if (t < T.fall) { y = H + 0.06 * Math.sin((t - T.top) * 9); sq = 1 + 0.06 * Math.sin((t - T.top) * 14); }
    else if (t < T.land) { const u = (t - T.fall) / (T.land - T.fall); y = H * (1 - u * u); sq = 1.12; }
    pl.lift.position.y = y;
    pl.lift.rotation.y = this.spin0 + 4 * Math.PI * smooth(clamp01((t - T.crouch) / (T.top - T.crouch)));
    pl.squashOverride = t < T.land ? sq : null;

    if (!this.revealed && t >= T.reveal) {           // the new part appears
      this.revealed = true;
      pl.revealGrow();
      pl.flash = 1;
      this.sparkles.burst(pl.pos.clone().add(new THREE.Vector3(0, H + 0.5, 0)), { count: 30, speed: 2.6, up: 1.5 });
    }
    if (!this.landed && t >= T.land) {               // landing: squash and a shock ring
      this.landed = true;
      pl.squash.kick(-6);
      this.sparkles.burst(pl.pos.clone().add(new THREE.Vector3(0, 0.1, 0)), { count: 14, color: '#fff3d6', speed: 2.8, up: 0.6 });
    }

    // pillar: grow up from the floor, then fade
    const grow = easeOutCubic(clamp01(t / T.crouch));
    this.pillar.scale.set(1, grow, 1);
    this.pillar.material.opacity = 0.28 * (t < T.land ? grow : 1 - clamp01((t - T.land) / (T.end - T.land)));
    // ring: expands after the landing
    const r = clamp01((t - T.land) / 0.45);
    this.ring.scale.setScalar(0.6 + 2.2 * r);
    this.ring.material.opacity = t >= T.land ? 0.8 * (1 - r) : 0;
    // motes: a helix around the pillar, fading in and out
    const fade = clamp01(t / 0.3) * (1 - clamp01((t - T.fall) / 0.6));
    for (const m of this.motes) {
      const { phase, r: rr, speed } = m.userData;
      const a = phase + t * 4 * speed;
      m.position.set(Math.cos(a) * rr, ((phase * 0.6 + t * 1.5 * speed) % 2.6) + 0.1, Math.sin(a) * rr);
      m.material.opacity = fade;
      m.rotation.y += dt * 6;
    }

    if (t >= T.end) {
      this.t = null;
      this.group.visible = false;
      pl.lift.position.y = 0;
      for (const f of this.onEnd) f();
    }
  }
}
