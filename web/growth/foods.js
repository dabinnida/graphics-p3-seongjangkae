// Taste food in the world: small models that float and spin, and are picked up
// when the creature touches them.
//
// Pickup test: a sphere around the creature against a sphere around the food,
//   |p - f|^2 < (r_p + r_f)^2
// in full 3D, so food placed high up can only be reached by jumping.
import * as THREE from 'three';

const R_FOOD = 0.35;                 // m
const R_BODY = 0.5;                  // m, around the creature's body centre
const FLOAT = 0.45;                  // m, food hovers this high above where it is placed

function std(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra });
}
function starShape(rOut, rIn, n = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i <= 2 * n; i++) {
    const r = i % 2 ? rIn : rOut, a = (i / (2 * n)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return s;
}

// one model per food type, also used for the flying bite when feeding
export function makeFoodModel(type) {
  const g = new THREE.Group();
  const add = (geo, mat, pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  if (type === 'leaf') {
    add(new THREE.SphereGeometry(1, 20, 12), std('#5fbf4a'), [0, 0, 0], [0.14, 0.27, 0.035], [0, 0, 0.3]);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.18), std('#3f8a33'), [0.04, -0.27, 0], [1, 1, 1], [0, 0, 0.3]);
  } else if (type === 'mushroom') {
    add(new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std('#e8574f'), [0, 0.05, 0], [1, 0.75, 1]);
    add(new THREE.CylinderGeometry(0.07, 0.09, 0.2, 16), std('#fff2e0'), [0, -0.05, 0]);
    for (const [x, z] of [[0.08, 0.1], [-0.11, 0.04], [0.02, -0.12], [0.12, -0.05]]) {
      add(new THREE.SphereGeometry(0.025, 8, 6), std('#ffffff'), [x, 0.05 + 0.11, z]);
    }
  } else if (type === 'crystal') {
    const mat = std('#8fe3ff', { roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88, emissive: '#3fb8ff', emissiveIntensity: 0.35 });
    add(new THREE.OctahedronGeometry(0.16), mat, [0, 0, 0], [0.8, 1.6, 0.8]);
    add(new THREE.OctahedronGeometry(0.09), mat, [0.13, -0.1, 0], [0.8, 1.5, 0.8], [0, 0, -0.5]);
  } else if (type === 'star') {
    const geo = new THREE.ExtrudeGeometry(starShape(0.22, 0.1), { depth: 0.07, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
    geo.center();
    add(geo, std('#ffd84d', { emissive: '#ffb300', emissiveIntensity: 0.6, roughness: 0.3 }));
  }
  return g;
}

export class FoodField {
  constructor(scene, pickups, store) {
    this.store = store;
    this.items = pickups.map((p) => {
      const model = makeFoodModel(p.food);
      const base = new THREE.Vector3(...p.pos);
      model.position.copy(base).y += FLOAT;
      scene.add(model);
      // a soft glowing ring under each food so it can be spotted from far away
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 28), new THREE.MeshBasicMaterial({ color: '#fff3a8', transparent: true, opacity: 0.55, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(base).y += 0.02;
      scene.add(ring);
      return { ...p, model, ring, base, pop: 0, phase: Math.random() * 6 };
    });
    this.onCollect = [];            // observers: f(item)
    this.t = 0;
    this.refresh();
  }

  // a pickup taken today stays away; tomorrow it comes back
  refresh() {
    for (const it of this.items) {
      const taken = this.store.isCollectedToday(it.id);
      it.model.visible = it.ring.visible = !taken;
    }
  }

  update(dt, creaturePos) {
    this.t += dt;
    const body = creaturePos.clone().add(new THREE.Vector3(0, 0.45, 0));
    const reach = (R_FOOD + R_BODY) ** 2;
    for (const it of this.items) {
      if (it.pop > 0) {                                  // just picked up: grow and vanish
        it.pop -= dt;
        it.model.scale.setScalar(1 + (0.25 - it.pop) * 3);
        if (it.pop <= 0) it.model.visible = false;
        continue;
      }
      if (!it.model.visible) continue;
      it.model.position.y = it.base.y + FLOAT + Math.sin(this.t * 2 + it.phase) * 0.12;
      it.model.rotation.y += dt * 1.6;
      if (it.model.position.distanceToSquared(body) < reach) {
        it.pop = 0.25;
        it.ring.visible = false;
        this.store.collect(it.id, it.food);
        for (const f of this.onCollect) f(it);
      }
    }
  }
}
