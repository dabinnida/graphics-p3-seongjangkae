// Gravity, jumping and landing on things of different heights.
//
// The pack's physics.js only works on the ground plane: every collider is a 2D
// footprint (box or circle) that pushes the character out sideways. This file
// extends those same colliders into 3D by using their height as a top surface:
//
//   top <= feet + STEP   -> something we can stand on (or step up onto)
//   top >  feet + STEP   -> a wall: use the pack's pushOut as before
//
// Vertical motion is integrated with semi-implicit Euler (same as the pack's Ball):
//   v_y <- v_y - g dt,   y <- y + v_y dt
// and a jump that should reach height h starts with v0 = sqrt(2 g h).
import { pushOut } from '../physics.js';

export const G = 20;          // m/s^2, a bit stronger than 9.8 so jumps feel snappy
export const STEP = 0.3;      // m, what you can walk up without jumping
export const FOOT = 0.22;     // m, radius of the "feet" used to find the ground
export const COYOTE = 0.1;    // s, you can still jump this long after walking off an edge

export const jumpSpeed = (h) => Math.sqrt(2 * G * h);

// does a circle (x, z, r) on the ground plane overlap a collider footprint?
export function overlaps(x, z, r, c) {
  if (c.type === 'box') {
    const qx = Math.min(Math.max(x, c.lo[0]), c.hi[0]);   // closest point of the rectangle
    const qz = Math.min(Math.max(z, c.lo[1]), c.hi[1]);
    return (x - qx) ** 2 + (z - qz) ** 2 < r * r;          // squared distances: no sqrt
  }
  return (x - c.c[0]) ** 2 + (z - c.c[1]) ** 2 < (c.r + r) ** 2;
}

// height of the highest surface under the feet that we can stand on (0 = the ground)
export function groundUnder(pos, feet, colliders) {
  let ground = 0;
  for (const c of colliders) {
    if (c.height <= feet + STEP && overlaps(pos.x, pos.z, FOOT, c)) ground = Math.max(ground, c.height);
  }
  return ground;
}

export class Motion {
  constructor(pos, radius, colliders) {
    this.pos = pos;            // shared with the creature's root position (y = feet)
    this.radius = radius;
    this.colliders = colliders;
    this.vy = 0;
    this.grounded = true;
    this.coyote = 0;
    this.onLand = [];          // observers: f(impactSpeed)
  }

  // walls: only colliders we cannot step onto push us sideways
  pushWalls() {
    const feet = this.pos.y;
    for (const c of this.colliders) {
      if (c.height > feet + STEP) pushOut(this.pos, this.radius, [c]);
    }
  }

  canJumpFromGround() { return this.grounded || this.coyote > 0; }

  launch(height) {
    this.vy = jumpSpeed(height);
    this.grounded = false;
    this.coyote = 0;
  }

  step(dt) {
    const feet = this.pos.y;                       // feet height before this step
    const ground = groundUnder(this.pos, feet, this.colliders);
    if (this.grounded) {
      if (ground < feet - 1e-3) {                  // walked off an edge: start falling
        this.grounded = false;
        this.vy = 0;
        this.coyote = COYOTE;
      } else {
        this.pos.y = ground;                       // stay on top (or step up a low ledge)
        return;
      }
    }
    // airborne: semi-implicit Euler
    this.vy -= G * dt;
    this.pos.y += this.vy * dt;
    this.coyote -= dt;
    // landing: the ground was found from last frame's feet height, so even a fast
    // fall that passes the top surface within one frame still lands on it
    if (this.vy <= 0 && this.pos.y <= ground) {
      const impact = -this.vy;
      this.pos.y = ground;
      this.vy = 0;
      this.grounded = true;
      for (const f of this.onLand) f(impact);
    }
  }
}
