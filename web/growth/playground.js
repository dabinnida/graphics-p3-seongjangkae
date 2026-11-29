// Builds the playground platforms from playground.json.
// One data file makes both what you see (meshes) and what you bump into
// (colliders), so the two can never disagree.
import * as THREE from 'three';

export async function loadPlayground(url = './growth/playground.json') {
  return (await fetch(url)).json();
}

function lighter(hex, k = 0.18) {
  return new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), k);
}

export function buildPlatforms(data, scene) {
  const colliders = [];
  const group = new THREE.Group();
  group.name = 'playground';
  for (const p of data.platforms) {
    const side = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.8 });
    const top = new THREE.MeshStandardMaterial({ color: lighter(p.color), roughness: 0.7 });
    const [x, z] = p.pos;
    const lip = Math.min(0.08, p.top * 0.3);          // a lighter top slab, like a cake
    let base, cap;
    if (p.shape === 'cyl') {
      base = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 1.04, p.top - lip, 40), side);
      cap = new THREE.Mesh(new THREE.CylinderGeometry(p.r + 0.03, p.r + 0.03, lip, 40), top);
      colliders.push({ type: 'circle', c: [x, z], r: p.r, height: p.top, name: p.id });
    } else {
      const [w, d] = p.size;
      base = new THREE.Mesh(new THREE.BoxGeometry(w, p.top - lip, d), side);
      cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, lip, d + 0.06), top);
      colliders.push({ type: 'box', lo: [x - w / 2, z - d / 2], hi: [x + w / 2, z + d / 2], height: p.top, name: p.id });
    }
    base.position.set(x, (p.top - lip) / 2, z);
    cap.position.set(x, p.top - lip / 2, z);
    for (const m of [base, cap]) { m.castShadow = m.receiveShadow = true; group.add(m); }
  }
  scene.add(group);
  return { group, colliders };
}
