// The growing creature that replaces the pack's human Player.
//
// It keeps the Player's interface (pos, obj, update(dt, move, sprint), throw, wave,
// onStep, onThrow), so main.js, the dog, the minimap and the sounds keep working.
//
// Transform hierarchy (each line is a THREE.Group; a child's world matrix is the
// parent's world matrix times its own local matrix):
//
//   root      T(p) R_y(heading)      moved by the controls
//   └ squash  T(c) S T(-c)           squash & stretch around the feet (squash.js)
//     ├ feet  nubs (Lv1) or legs (Lv2+)
//     └ body  T(0, bodyY, 0)         raised when the legs grow
//       ├ face
//       └ sockets: ears, headTop, tail   one look per socket (look slots)
import * as THREE from 'three';
import { turnToward, headingOf } from '../actors.js';
import { pushOut } from '../physics.js';
import { BODY_R, BODY_FLAT, makeBody, makeLegs, makeNubs } from './parts.js';

const BODY_Y0 = BODY_R * BODY_FLAT;   // body centre when it sits on the ground

export class Creature {
  static WALK = 2.6; static SPRINT = 5.0; static TURN = 10.0;
  static RADIUS = 0.4;                // m, for collision
  static THROW_SPEED = [5.5, 3.5];    // m/s forward, up

  constructor(colliders = []) {
    this.colliders = colliders;
    this.obj = new THREE.Group();
    this.obj.name = 'creature';

    this.squashNode = new THREE.Group();
    this.obj.add(this.squashNode);

    this.nubs = makeNubs();
    this.legs = makeLegs();
    this.legs.group.scale.setScalar(0);
    this.legs.group.visible = false;
    this.squashNode.add(this.nubs, this.legs.group);

    this.body = new THREE.Group();
    const b = makeBody();
    this.bodyParts = b;
    this.body.add(b.group);
    this.squashNode.add(this.body);

    this.sockets = {};
    for (const [name, pos] of Object.entries({ ears: [0, 0.18, 0], headTop: [0, 0.3, 0], tail: [0, -0.1, -0.38] })) {
      const s = new THREE.Group();
      s.position.set(...pos);
      this.body.add(s);
      this.sockets[name] = s;
    }

    this.legGrow = 0;          // 0..1, animated when the legs appear
    this.state = 'IDLE';
    this.stateTime = 0;
    this.walkPhase = 0;
    this.blink = 2.5;
    this.lookAt = null;
    this.onThrow = [];         // observers: f(creature)
    this.onStep = [];          // observers: f(creature), once per footstep
    this.stride = 0;
    this.t = 0;
  }
  get pos() { return this.obj.position; }

  setState(s) { if (s !== this.state) { this.state = s; this.stateTime = 0; } }

  // the dog greets us: turn toward it and do a little happy wiggle
  wave(toward = null) {
    this.lookAt = toward ? toward.clone() : null;
    this.happy = 1.2;
  }

  throw(ball, direction) {
    const d = direction.clone().setY(0).normalize();
    this.obj.rotation.y = headingOf(d);
    this.lookAt = null;
    const start = this.pos.clone().addScaledVector(d, 0.45).add(new THREE.Vector3(0, 0.7, 0));
    ball.throw(start, d.clone().multiplyScalar(Creature.THROW_SPEED[0]).setY(Creature.THROW_SPEED[1]));
    for (const f of this.onThrow) f(this);
  }

  update(dt, move, sprint) {
    this.t += dt;
    this.stateTime += dt;
    let speed = 0;
    if (move.lengthSq() > 1e-12) {
      speed = sprint ? Creature.SPRINT : Creature.WALK;
      const bx = this.pos.x, bz = this.pos.z;
      this.pos.addScaledVector(move, speed * dt);
      pushOut(this.pos, Creature.RADIUS, this.colliders);
      const moved = Math.hypot(this.pos.x - bx, this.pos.z - bz);
      this.stride += moved;
      this.walkPhase += moved * (this.legGrow > 0.5 ? 5.5 : 7.5);
      if (this.stride > (sprint ? 1.1 : 0.6)) {
        this.stride = 0;
        for (const f of this.onStep) f(this);
      }
      this.obj.rotation.y = turnToward(this.obj.rotation.y, headingOf(move), Creature.TURN, dt);
      this.lookAt = null;
    } else if (this.lookAt) {
      const d = this.lookAt.clone().sub(this.pos);
      this.obj.rotation.y = turnToward(this.obj.rotation.y, headingOf(d), Creature.TURN * 0.5, dt);
    }
    this.speed = speed;
    this.setState(speed > 0 ? 'WALK' : 'IDLE');
    this.animate(dt);
  }

  // procedural animation: walk bob and wobble, leg swing, blinking
  animate(dt) {
    const walking = this.state === 'WALK';
    const g = this.legGrow;
    this.legs.group.visible = g > 0.001;
    this.legs.group.scale.setScalar(g);
    this.nubs.visible = g < 0.5;
    this.nubs.scale.setScalar(1 - g);

    const bob = walking ? Math.abs(Math.sin(this.walkPhase)) * (g > 0.5 ? 0.05 : 0.08) : 0;
    this.body.position.y = BODY_Y0 + 0.18 * g + bob;
    this.body.rotation.z = walking ? Math.sin(this.walkPhase) * (g > 0.5 ? 0.06 : 0.12) : 0;
    this.body.rotation.x = walking ? 0.08 * Math.min(1, this.speed / Creature.WALK) : 0;
    for (const [i, hip] of this.legs.hips.entries()) {
      hip.rotation.x = walking ? Math.sin(this.walkPhase + i * Math.PI) * 0.7 : 0;
    }

    // blink: squeeze the eyes shut for 0.12 s every few seconds
    this.blink -= dt;
    const shut = this.blink < 0.12;
    for (const e of this.bodyParts.eyes) e.scale.y = shut ? 0.12 : 1;
    if (this.blink < 0) this.blink = 2.5 + 2 * Math.random();

    // happy wiggle when the dog says hello
    if (this.happy > 0) {
      this.happy -= dt;
      this.body.rotation.z += Math.sin(this.happy * 18) * 0.15;
    }
  }
}
