// Hatching (once, on the very first visit): the egg rocks, cracks, glows, and bursts.
//
//   0.0 - 1.7  rocking: rotation z = A(t) sin(phase), the amplitude A and the speed grow
//              (ease-in), so it starts calm and gets restless; cracks appear one by one;
//              the egg glows more and more (emissive intensity ramps up)
//   1.7        burst: a white screen flash; the shell is replaced by 8 pieces (sphere
//              patches: 4 around x 2 up-down) that fly out and fall (semi-implicit Euler,
//              gravity), spinning, then fade
//   1.7 - 3.2  the creature pops out: squash kick and a small hop
import * as THREE from 'three';

const T_BURST = 1.7, T_END = 3.2;
const EGG_R = 0.48, EGG_SCALE = new THREE.Vector3(0.85, 1.15, 0.85);
const shellMat = () => new THREE.MeshStandardMaterial({ color: '#fff4e2', roughness: 0.6, side: THREE.DoubleSide, transparent: true });

export class Hatch {
  constructor(scene, player, sparkles) {
    this.scene = scene;
    this.player = player;
    this.sparkles = sparkles;
    this.t = null;
    this.onStart = [];
    this.onEnd = [];

    this.egg = new THREE.Group();
    this.eggMat = new THREE.MeshStandardMaterial({ color: '#fff4e2', roughness: 0.55, emissive: '#ffcf70', emissiveIntensity: 0 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(EGG_R, 40, 28), this.eggMat);
    body.scale.copy(EGG_SCALE);
    body.position.y = EGG_R * EGG_SCALE.y;
    body.castShadow = true;
    this.egg.add(body);
    for (const [x, y, z, r] of [[0.2, 0.75, 0.3, 0.07], [-0.25, 0.45, 0.28, 0.09], [0.05, 0.3, 0.4, 0.06], [-0.1, 0.9, -0.3, 0.08]]) {
      const spot = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshStandardMaterial({ color: '#ffc2d4', roughness: 0.6 }));
      spot.position.set(x, y, z);
      spot.scale.set(1, 1, 0.3);
      spot.lookAt(spot.position.clone().multiplyScalar(2));
      this.egg.add(spot);
    }
    // cracks: short dark zigzag segments on the front, shown one after another
    this.cracks = [];
    const crackMat = new THREE.MeshBasicMaterial({ color: '#6b4a3a' });
    const zig = [[-0.18, 0.62], [-0.08, 0.7], [0.0, 0.6], [0.09, 0.71], [0.18, 0.62]];
    for (let i = 0; i < zig.length - 1; i++) {
      const [x0, y0] = zig[i], [x1, y1] = zig[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.018, 0.02), crackMat);
      seg.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0.405);
      seg.rotation.z = Math.atan2(y1 - y0, x1 - x0);
      seg.visible = false;
      this.cracks.push(seg);
      this.egg.add(seg);
    }
    this.egg.visible = false;
    scene.add(this.egg);

    // full-screen flash (a DOM layer over the canvas)
    this.flashEl = document.createElement('div');
    this.flashEl.style.cssText = 'position:fixed;inset:0;background:#fffbe8;opacity:0;pointer-events:none;transition:none;z-index:5';
    document.body.append(this.flashEl);
    this.pieces = [];
  }

  get active() { return this.t !== null; }

  // the egg waits where the creature will be
  showEgg() {
    this.egg.position.copy(this.player.pos);
    this.egg.visible = true;
    this.player.obj.visible = false;
  }

  play() {
    if (!this.egg.visible) this.showEgg();
    this.t = 0;
    this.burst = false;
    this.player.busy = true;
    this.player.growDuration = T_END;
    this.player.setState('GROW');
    for (const f of this.onStart) f();
  }

  breakShell() {
    const c = this.egg.position.clone().add(new THREE.Vector3(0, EGG_R * EGG_SCALE.y, 0));
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 2; j++) {
        const geo = new THREE.SphereGeometry(EGG_R, 10, 8, (i * Math.PI) / 2, Math.PI / 2, (j * Math.PI) / 2, Math.PI / 2);
        const m = new THREE.Mesh(geo, shellMat());
        m.scale.copy(EGG_SCALE);
        m.position.copy(c);
        m.castShadow = true;
        const a = (i + 0.5) * (Math.PI / 2);
        const v = new THREE.Vector3(Math.cos(a) * 2.2, j === 0 ? 4.2 : 2.0, -Math.sin(a) * 2.2);
        this.scene.add(m);
        this.pieces.push({ m, v, w: new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4), age: 0 });
      }
    }
    this.egg.visible = false;
  }

  update(dt) {
    // flying shell pieces
    for (const p of this.pieces) {
      p.age += dt;
      p.v.y -= 12 * dt;
      p.m.position.addScaledVector(p.v, dt);
      if (p.m.position.y < 0.05) { p.m.position.y = 0.05; p.v.multiplyScalar(0.4); p.v.y = Math.abs(p.v.y) * 0.3; p.w.multiplyScalar(0.5); }
      p.m.rotation.x += p.w.x * dt; p.m.rotation.y += p.w.y * dt; p.m.rotation.z += p.w.z * dt;
      p.m.material.opacity = Math.min(1, Math.max(0, 2.2 - p.age));
    }
    for (const p of this.pieces.filter((x) => x.age > 2.2)) { this.scene.remove(p.m); p.m.geometry.dispose(); }
    this.pieces = this.pieces.filter((x) => x.age <= 2.2);

    if (this.t === null) return;
    const t = (this.t += dt), pl = this.player;
    if (t < T_BURST) {
      const u = t / T_BURST;
      const amp = 0.04 + 0.22 * u * u;                       // grows: ease-in
      this.phase = (this.phase ?? 0) + dt * (6 + 22 * u * u);
      this.egg.rotation.z = amp * Math.sin(this.phase);
      this.egg.position.y = pl.pos.y + Math.max(0, Math.sin(this.phase * 0.5)) * 0.06 * u;   // little hops
      this.eggMat.emissiveIntensity = 0.9 * u * u;
      this.cracks.forEach((c, i) => { c.visible = u > 0.3 + i * 0.12; });
      this.flashEl.style.opacity = 0;
    } else if (!this.burst) {
      this.burst = true;
      this.breakShell();
      pl.obj.visible = true;
      pl.squash.s = 0.5; pl.squash.kick(7);                 // squeezed in the egg, then out
      pl.flash = 1;
      this.sparkles.burst(this.egg.position.clone().add(new THREE.Vector3(0, 0.6, 0)), { count: 30, color: '#fff3a8', speed: 2.8, up: 2.5 });
    }
    if (t >= T_BURST) {
      const k = Math.max(0, 1 - (t - T_BURST) / 0.6);
      this.flashEl.style.opacity = 0.85 * k * k;             // flash fades fast
      const u = (t - T_BURST) / 0.5;
      pl.lift.position.y = u < 1 ? 0.5 * Math.sin(Math.PI * u) : 0;   // a hop out of the shell
    }
    if (t >= T_END) {
      this.t = null;
      pl.lift.position.y = 0;
      this.flashEl.style.opacity = 0;
      for (const f of this.onEnd) f();
    }
  }
}
