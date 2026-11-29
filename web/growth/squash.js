// Squash & stretch: a non-uniform scale around the feet, driven by a damped spring.
//
// A scale matrix S always scales about the origin. To scale about another point c
// (the feet), move c to the origin, scale, and move back (lecture: "rotation and
// scale about an arbitrary point"):
//
//     M = T(c) * S(sx, sy, sz) * T(-c)
//
// The creature keeps its volume (sx * sy * sz = 1), so when it stretches up it
// gets thinner, and when it squashes down it gets wider:
//
//     sx = sz = 1 / sqrt(sy)
//
// sy follows a target value through a damped spring, so it overshoots a little
// and wobbles back instead of snapping (that wobble is what makes it look soft):
//
//     s'' = -K (s - target) - C s'
import * as THREE from 'three';

export function squashMatrix(c, sx, sy, sz, out = new THREE.Matrix4()) {
  const T = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z);
  const S = new THREE.Matrix4().makeScale(sx, sy, sz);
  const Tinv = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z);
  return out.multiplyMatrices(T, S).multiply(Tinv);      // T(c) S T(-c)
}

export class Squash {
  static K = 180;     // spring stiffness (1/s^2)
  static C = 12;      // damping (1/s); C < 2 sqrt(K) = 26.8, so it overshoots a little

  constructor(node, pivot = new THREE.Vector3()) {
    this.node = node;                 // the THREE.Group between the root and the body
    this.node.matrixAutoUpdate = false;
    this.pivot = pivot;               // c, in the creature's local frame (feet = origin)
    this.s = 1;                       // current vertical scale sy
    this.v = 0;                       // its velocity ds/dt
    this.target = 1;
    this.puff = 1;                    // uniform swelling (eating); not volume preserving on purpose
    this.log = null;                  // an array here records [t, sy] for plotting
  }

  kick(dv) { this.v += dv; }          // an instant push, e.g. a hard landing

  update(dt, t = 0) {
    const a = -Squash.K * (this.s - this.target) - Squash.C * this.v;
    this.v += a * dt;                 // semi-implicit Euler, as in motion.js
    this.s += this.v * dt;
    this.s = THREE.MathUtils.clamp(this.s, 0.45, 1.8);
    const side = 1 / Math.sqrt(this.s);                    // volume: side * s * side = 1
    squashMatrix(this.pivot, side * this.puff, this.s * this.puff, side * this.puff, this.node.matrix);
    this.node.matrixWorldNeedsUpdate = true;
    if (this.log) this.log.push([Math.round(t * 1000) / 1000, Math.round(this.s * 1000) / 1000]);
  }
}

// target sy for each creature state (the numbers are tuned by eye)
export function squashTarget(state, { vy = 0, impact = 0, t = 0, stateTime = 0 } = {}) {
  switch (state) {
    case 'CROUCH': return 0.7;                                    // anticipation
    case 'AIR': return vy > 0 ? Math.min(1.25, 1 + 0.03 * vy)     // stretch while rising fast
                              : Math.min(1.12, 1 + 0.012 * -vy);
    case 'LAND': return Math.max(0.62, 1 - 0.045 * impact);       // harder landing, flatter
    case 'WALK': return 1 + 0.035 * Math.sin(t * 14);
    case 'EAT': return 1 + 0.08 * Math.sin(stateTime * 22);       // chewing
    case 'GROW': return 1 + 0.12 * Math.sin(stateTime * 9);        // stretching while growing
    default: return 1 + 0.03 * Math.sin(t * 2.5);                // IDLE: breathing
  }
}
