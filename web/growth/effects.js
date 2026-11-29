// Small visual effects: a burst of sparkles that fly out and fade.
// Each sparkle moves with the same semi-implicit Euler step as everything else.
import * as THREE from 'three';

const GEO = new THREE.OctahedronGeometry(0.06);

export class Sparkles {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
  }
  burst(center, { count = 18, color = '#ffe066', speed = 2.2, up = 2.5 } = {}) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
      const m = new THREE.Mesh(GEO, mat);
      m.position.copy(center);
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const v = new THREE.Vector3(Math.cos(a) * speed * (0.6 + Math.random() * 0.5), up * (0.5 + Math.random()), Math.sin(a) * speed * (0.6 + Math.random() * 0.5));
      this.scene.add(m);
      this.items.push({ m, v, life: 0.9 + Math.random() * 0.4, age: 0 });
    }
  }
  update(dt) {
    for (const it of this.items) {
      it.age += dt;
      it.v.y -= 4 * dt;
      it.m.position.addScaledVector(it.v, dt);
      it.m.rotation.y += 6 * dt;
      const k = 1 - it.age / it.life;
      it.m.material.opacity = Math.max(0, k);
      it.m.scale.setScalar(0.5 + k);
    }
    for (const it of this.items.filter((x) => x.age >= x.life)) { this.scene.remove(it.m); it.m.material.dispose(); }
    this.items = this.items.filter((x) => x.age < x.life);
  }
}
