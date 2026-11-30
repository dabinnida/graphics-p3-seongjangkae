// Moving between areas (home <-> map) with a big leap instead of a cut.
//
// The creature crouches, then flies along a quadratic Bezier curve
//   P0 = where it stands, P2 = the area's spot, P1 = above the midpoint
// (de Casteljau, bezier.js). Time along the curve is eased (smoothstep) so the
// leap starts and ends slowly. The vertical speed of the curve is handed to the
// squash spring, so the body stretches on the way up and down like a real jump.
// Just above the target the normal gravity (motion.js) takes over again, which
// gives a real landing with its squash. The camera turns to the area's view.
import * as THREE from 'three';
import { deCasteljau } from './bezier.js';
import { headingOf } from '../actors.js';

const CROUCH = 0.22;                              // s, gather before the leap
const smooth = (x) => x * x * (3 - 2 * x);

export class Travel {
  constructor(player, areas) {
    this.player = player;
    this.areas = areas;                           // { home: { pos, yaw, label }, map: ... }
    this.where = this.nearest();
    this.leap = null;
    this.onDepart = [];                           // observers: f(areaName)
    this.onArrive = [];
  }

  get active() { return this.leap !== null; }

  nearest() {
    let best = null, bestD = Infinity;
    for (const [name, a] of Object.entries(this.areas)) {
      const d = Math.hypot(a.pos[0] - this.player.pos.x, a.pos[2] - this.player.pos.z);
      if (d < bestD) { best = name; bestD = d; }
    }
    return best;
  }

  go(name) {
    const pl = this.player;
    if (this.leap || pl.busy || !pl.motion.grounded || !this.areas[name]) return false;
    const p0 = pl.pos.clone();
    const p2 = new THREE.Vector3(...this.areas[name].pos).add(new THREE.Vector3(0, 0.05, 0));
    const dist = Math.hypot(p2.x - p0.x, p2.z - p0.z);
    const p1 = p0.clone().lerp(p2, 0.5);
    p1.y = Math.max(p0.y, p2.y) + 0.45 * dist;    // higher arc for a longer trip
    this.leap = { name, pts: [p0, p1, p2], t: -CROUCH, T: 0.9 + dist * 0.045, lastY: p0.y };
    pl.squash.kick(-3);                           // crouch
    pl.setState('CROUCH');
    for (const f of this.onDepart) f(name);
    return true;
  }

  // returns true while the leap is driving the creature (main.js then skips player.update)
  update(dt) {
    const L = this.leap, pl = this.player;
    if (!L) return false;
    L.t += dt;
    pl.t += dt; pl.stateTime += dt;
    if (L.t < 0) { pl.animate(dt); return true; }  // still crouching
    if (pl.state !== 'AIR') { pl.setState('AIR'); pl.squash.kick(4); }
    const u = Math.min(1, L.t / L.T);
    const p = deCasteljau(L.pts, smooth(u));
    pl.pos.copy(p);
    pl.motion.vy = (p.y - L.lastY) / Math.max(dt, 1e-4);   // for the stretch while flying
    L.lastY = p.y;
    const dir = new THREE.Vector3().subVectors(L.pts[2], L.pts[0]);
    pl.obj.rotation.y = headingOf(dir);
    pl.animate(dt);
    if (u >= 1) {                                 // let gravity finish: a real landing
      pl.motion.vy = -5;
      pl.motion.grounded = false;
      this.where = L.name;
      this.leap = null;
      for (const f of this.onArrive) f(L.name);
    }
    return true;
  }
}
