import * as THREE from 'three';

// lobby stage: a small round island around the creature at home, dressed with
// nature-kit plants, with soft light motes drifting up (only visible in the lobby)
const DRESS = [
  // [model, angle deg (local; the camera looks from about +z), radius, scale, rotY]
  ['flower_redA', 215, 1.5, 0.6, 0], ['flower_yellowB', 240, 1.9, 0.6, 40], ['flower_purpleA', 300, 1.6, 0.6, 80],
  ['plant_bushDetailed', 200, 2.3, 0.6, 10], ['mushroom_redGroup', 265, 2.1, 0.7, 60], ['grass_large', 180, 2.3, 0.6, 0],
  ['flower_purpleC', 330, 2.2, 0.6, 0], ['stump_roundDetailed', 345, 2.5, 0.45, 30], ['grass_leafsLarge', 285, 2.5, 0.6, 0],
  ['flower_yellowA', 170, 2.1, 0.6, 0], ['flower_redC', 0, 2.2, 0.6, 0],
];

export class Stage {
  constructor(scene, center, top, place) {
    this.group = new THREE.Group();
    this.group.position.set(center.x, 0, center.z);
    scene.add(this.group);
    // island: grass top on a soil rim, slightly wider than the home floor
    const R = 1.7;
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.82, 0.5, 48),
      new THREE.MeshStandardMaterial({ color: '#c9a17a', roughness: 1 }));
    soil.position.y = top - 0.27;
    const grass = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.06, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: '#a9d98b', roughness: 1 }));
    grass.position.y = top - 0.03;
    soil.receiveShadow = grass.receiveShadow = true;
    this.group.add(soil, grass);
    // plants around the back half, in local yaw so the front toward the camera stays open
    for (const [m, a, r, s, ry] of DRESS) {
      place({ model: `nature-kit/${m}.glb`, scale: s, rotY: ry }, this.group).then(({ obj }) => {
        const t = THREE.MathUtils.degToRad(a);
        obj.position.set(Math.cos(t) * r * 0.62, top - 0.02, Math.sin(t) * r * 0.62);
      });
    }
    // motes: points rising slowly and wrapping around, twinkling by size attenuation
    const N = 60;
    const pos = new Float32Array(N * 3);
    this.seed = [];
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.5 + Math.random() * 2.2;
      this.seed.push({ a, r, y: Math.random() * 3, v: 0.15 + Math.random() * 0.25, w: Math.random() * 6 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({
      color: '#fff2b0', size: 0.09, map: dot(), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.motes.position.y = top;
    this.group.add(this.motes);
    this.t = 0;
    this.visible = false;
  }
  set visible(v) { this.group.visible = v; }
  get visible() { return this.group.visible; }
  update(dt) {
    if (!this.group.visible) return;
    this.t += dt;
    const p = this.motes.geometry.attributes.position;
    for (let i = 0; i < this.seed.length; i++) {
      const s = this.seed[i];
      s.y = (s.y + s.v * dt) % 3;
      const a = s.a + this.t * 0.1;
      p.setXYZ(i, Math.cos(a) * s.r + Math.sin(this.t + s.w) * 0.08, s.y, Math.sin(a) * s.r);
    }
    p.needsUpdate = true;
  }
}

// soft round dot for the motes (a plain square point looks like a pixel)
function dot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
