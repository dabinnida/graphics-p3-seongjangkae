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
import { BODY_R, BODY_FLAT, makeBody, makeLegs, makeNubs, makeWinglets, makeLook } from './parts.js';
import { makeFoodModel } from './foods.js';
import { deCasteljau, easeOutBack } from './bezier.js';
import { Motion } from './motion.js';
import { Squash, squashTarget } from './squash.js';
import { toonify } from './toon.js';

const BODY_Y0 = BODY_R * BODY_FLAT;   // body centre when it sits on the ground
const GLOW = new THREE.Color('#b8860b');

export class Creature {
  static WALK = 2.6; static SPRINT = 5.0; static TURN = 10.0;
  static RADIUS = 0.4;                // m, for collision
  static THROW_SPEED = [5.5, 3.5];    // m/s forward, up
  static JUMP_HEIGHT = 1.3;           // m, apex of one jump (hill tops are 1.0 m)
  static CROUCH_TIME = 0.1;           // s, anticipation before leaving the ground
  static BUFFER = 0.12;               // s, a jump pressed just before landing still counts

  constructor(colliders = [], { pivot = 'feet' } = {}) {
    this.colliders = colliders;
    this.obj = new THREE.Group();
    this.obj.name = 'creature';

    // lift: an extra node for shows (level-up float and spin) that physics never touches
    this.lift = new THREE.Group();
    this.obj.add(this.lift);
    this.squashNode = new THREE.Group();
    this.lift.add(this.squashNode);
    // c = the feet (origin of the creature). '?pivot=center' scales about the body centre
    // instead, to show why the pivot matters (the feet then sink into the ground)
    this.squash = new Squash(this.squashNode, new THREE.Vector3(0, pivot === 'center' ? BODY_Y0 : 0, 0));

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

    this.winglets = makeWinglets();
    this.winglets.group.scale.setScalar(0);
    this.body.add(this.winglets.group);

    this.sockets = {};
    for (const [name, pos] of Object.entries({ ears: [0, 0.18, 0], headTop: [0, 0.3, 0], tail: [0, -0.1, -0.38], skin: [0, 0, 0] })) {
      const s = new THREE.Group();
      s.position.set(...pos);
      this.body.add(s);
      this.sockets[name] = s;
    }

    this.motion = new Motion(this.obj.position, Creature.RADIUS, colliders);
    this.motion.onLand.push((v) => this.landed(v));
    this.maxJumps = 0;         // 0 = cannot jump yet, 1 = jump, 2 = double jump (set by the level)
    this.jumpsUsed = 0;
    this.jumpBuffer = 0;
    this.onJump = [];          // observers: f(creature, nth jump)
    this.onLand = [];          // observers: f(creature, impact speed)
    this.onJumpLocked = [];    // observers: f(creature), Space pressed before jumping is learned

    this.legGrow = 0;          // 0..1, animated when the legs appear
    this.wingGrow = 0;
    this.growTarget = { legs: 0, wings: 0 };
    this.busy = false;         // growing or eating: controls paused for a moment
    this.happy = 0; this.wiggle = 0; this.flap = 0;
    this.growing = [];         // new look parts popping in: { part, t }
    this.glow = 0; this.glowTarget = 0;
    this.bite = null;          // food flying into the mouth while eating
    this.puffT = 0;
    this.flash = 0;            // white body flash (level-up reveal), fades out
    this.flipT = -1;           // s into the double-jump flip (-1 = none)
    this.prevYaw = 0; this.bank = 0;
    this.sway = { a: 0, v: 0 }; // secondary motion of ears and hats: a damped spring
    this.prevVy = 0;
    this.squashOverride = null;   // a show can set the squash target directly
    this.growDuration = 1.3;   // s the GROW state keeps the controls paused
    this.scene = null;         // set by game.js, needed for the flying bite
    this.state = 'IDLE';
    this.stateTime = 0;
    this.walkPhase = 0;
    this.blink = 2.5;
    this.lookAt = null;
    this.onThrow = [];         // observers: f(creature)
    this.onStep = [];          // observers: f(creature), once per footstep
    this.stride = 0;
    this.t = 0;
    // cel shading + rim light on every part (toon.js); the glow code keeps using bodyParts.material
    this.toonMats = toonify(this.obj);
    this.bodyParts.material = this.toonMats.get(this.bodyParts.material) ?? this.bodyParts.material;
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

  // a new level: abilities change now, the body grows over about a second
  setLevel(level, animate = false) {
    this.maxJumps = level.jumps;
    this.canRun = level.lv >= 2;     // running comes with the legs
    const target = { legs: level.lv >= 2 ? 1 : 0, wings: level.lv >= 3 ? 1 : 0 };
    if (!animate) { this.growTarget = target; this.legGrow = target.legs; this.wingGrow = target.wings; return; }
    this.pendingGrow = target;          // levelup.js calls revealGrow() at the right moment
    this.setState('GROW');
    this.busy = true;
  }
  revealGrow() {
    if (this.pendingGrow) this.growTarget = this.pendingGrow;
    this.pendingGrow = null;
    this.puffT = 0.35;                  // a little "pop"
  }

  // show the equipped looks; the one named in `grow` pops in with an animation
  applyLooks(equipped, grow = null) {
    for (const slot of ['ears', 'headTop', 'tail', 'skin']) {
      const want = equipped[slot] ?? null;
      const sock = this.sockets[slot];
      if ((sock.children[0]?.name ?? null) === want) continue;
      sock.clear();                                  // one look per slot: the old one goes
      if (!want) continue;
      const part = makeLook(want);
      part.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      toonify(part, this.toonMats);
      sock.add(part);
      if (want === grow) { part.scale.setScalar(0.001); this.growing.push({ part, t: 0 }); }
    }
    this.glowTarget = equipped.skin === 'starGlow' ? 1 : 0;
    if (!grow) this.glow = this.glowTarget;
  }

  // feed: the food flies into the mouth along a Bezier curve, then onDone() runs
  eat(foodType, onDone) {
    if (this.busy || !this.motion.grounded) return false;
    this.busy = true;
    this.setState('EAT');
    const model = makeFoodModel(foodType);
    const fwd = new THREE.Vector3(Math.sin(this.obj.rotation.y), 0, Math.cos(this.obj.rotation.y));
    const p0 = this.pos.clone().addScaledVector(fwd, 1.1).add(new THREE.Vector3(0, 1.3, 0));   // appears in front, up high
    const p1 = this.pos.clone().addScaledVector(fwd, 0.6).add(new THREE.Vector3(0, 2.0, 0));   // control point: arc over
    model.position.copy(p0);
    this.scene.add(model);
    this.bite = { model, t: 0, p0, p1, onDone };
    return true;
  }

  // Space pressed
  jumpPressed() {
    if (this.busy) return;
    if (this.maxJumps === 0) {
      this.wiggle = 0.35;
      for (const f of this.onJumpLocked) f(this);
      return;
    }
    if (this.motion.canJumpFromGround() && this.state !== 'CROUCH') {
      this.setState('CROUCH');                 // squash down first, launch in update()
      this.squash.kick(-4);
    } else if (!this.motion.grounded && this.jumpsUsed < this.maxJumps && this.jumpsUsed > 0) {
      this.launch();                           // double jump: no crouch in mid-air
    } else {
      this.jumpBuffer = Creature.BUFFER;
    }
  }
  launch() {
    this.jumpsUsed++;
    this.motion.launch(Creature.JUMP_HEIGHT);
    this.squash.kick(4);
    this.setState('AIR');
    if (this.jumpsUsed === 2) { this.flap = 0.5; this.flipT = 0; }   // second jump: a forward flip
    for (const f of this.onJump) f(this, this.jumpsUsed);
  }
  landed(impact) {
    this.jumpsUsed = 0;
    this.landImpact = impact;
    this.squash.kick(-0.35 * impact);
    this.setState('LAND');
    for (const f of this.onLand) f(this, impact);
    if (this.jumpBuffer > 0 && this.maxJumps > 0) { this.jumpBuffer = 0; this.setState('CROUCH'); }
  }

  update(dt, move, sprint) {
    this.t += dt;
    this.stateTime += dt;
    let speed = 0;
    if (this.busy) move = move.clone().set(0, 0, 0);
    if (move.lengthSq() > 1e-12) {
      if (!this.canRun) sprint = false;
      speed = sprint ? Creature.SPRINT : Creature.WALK;
      const bx = this.pos.x, bz = this.pos.z;
      this.pos.addScaledVector(move, speed * dt);
      this.motion.pushWalls();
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

    // vertical motion and the small state machine around it
    this.jumpBuffer -= dt;
    this.motion.step(dt);
    if (this.busy) {
      if (this.stateTime > (this.state === 'GROW' ? this.growDuration : 1.6)) { this.busy = false; this.setState('IDLE'); }
    } else if (this.state === 'CROUCH') {
      if (this.stateTime >= Creature.CROUCH_TIME) this.launch();
    } else if (!this.motion.grounded) {
      if (this.state !== 'AIR') { this.setState('AIR'); if (this.jumpsUsed === 0) this.jumpsUsed = 1; }
    } else if (this.state === 'LAND' && this.stateTime < 0.12) {
      // keep the landing squash for a moment
    } else {
      this.setState(speed > 0 ? 'WALK' : 'IDLE');
    }
    this.animate(dt);
  }

  // procedural animation: walk bob and wobble, leg swing, blinking
  animate(dt) {
    const walking = this.state === 'WALK';
    const air = this.state === 'AIR';
    // growth: ease toward the target size (exponential smoothing = a lerp every frame)
    const k = 1 - Math.exp(-5 * dt);
    this.legGrow += (this.growTarget.legs - this.legGrow) * k;
    this.wingGrow += (this.growTarget.wings - this.wingGrow) * k;
    this.winglets.group.scale.setScalar(this.wingGrow);
    this.winglets.group.visible = this.wingGrow > 0.01;
    this.flap -= dt;
    for (const [i, w] of this.winglets.wings.entries()) {
      const s = i ? 1 : -1;
      w.rotation.z = s * (this.flap > 0 ? Math.sin(this.flap * 40) * 0.6 : air ? 0.25 : Math.sin(this.t * 3) * 0.08);
    }
    const g = this.legGrow;
    this.legs.group.visible = g > 0.001;
    this.legs.group.scale.setScalar(g);
    this.nubs.visible = g < 0.5;
    this.nubs.scale.setScalar(1 - g);

    const bob = walking ? Math.abs(Math.sin(this.walkPhase)) * (g > 0.5 ? 0.05 : 0.08) : 0;
    this.body.position.y = BODY_Y0 + 0.18 * g + bob;
    // turning: lean into the curve (bank) in proportion to the turn rate, smoothed
    let yawRate = (this.obj.rotation.y - this.prevYaw) / Math.max(dt, 1e-4);
    yawRate = Math.atan2(Math.sin(yawRate * dt), Math.cos(yawRate * dt)) / Math.max(dt, 1e-4);   // wrap at +-pi
    this.prevYaw = this.obj.rotation.y;
    this.bank += (THREE.MathUtils.clamp(-yawRate * 0.05, -0.3, 0.3) * Math.min(1, this.speed / Creature.WALK) - this.bank) * (1 - Math.exp(-8 * dt));
    this.body.rotation.z = (walking ? Math.sin(this.walkPhase) * (g > 0.5 ? 0.06 : 0.12) : 0) + this.bank;
    // running: lean forward more the faster it goes (sprint leans about twice as much)
    this.body.rotation.x = walking ? 0.08 * this.speed / Creature.WALK : 0;

    // secondary motion: ears and hats lag behind the body. A damped spring
    // a'' = -K a - C a' + drive, driven by vertical acceleration and turning
    const accY = (this.motion.vy - this.prevVy) / Math.max(dt, 1e-4);
    this.prevVy = this.motion.vy;
    const drive = THREE.MathUtils.clamp(-accY * 0.04 + yawRate * 0.3 + (walking ? Math.cos(this.walkPhase * 2) * 2 : 0), -40, 40);
    this.sway.v += (-120 * this.sway.a - 9 * this.sway.v + drive) * dt;
    this.sway.a = THREE.MathUtils.clamp(this.sway.a + this.sway.v * dt, -0.5, 0.5);
    this.sockets.ears.rotation.x = this.sway.a;
    this.sockets.headTop.rotation.z = this.sway.a * 0.6;

    // double-jump flip: rotate the whole creature about its body centre c, not the feet.
    // Rotation about a point: p' = c + R(p - c), so the node moves by c - R c
    if (this.flipT >= 0) {
      this.flipT += dt;
      const u = Math.min(1, this.flipT / 0.45), th = 2 * Math.PI * u * u * (3 - 2 * u);
      const c = BODY_Y0 + 0.18 * g;
      this.lift.rotation.x = th;
      this.lift.position.set(0, c - c * Math.cos(th), -c * Math.sin(th));
      if (u >= 1 || this.motion.grounded) { this.flipT = -1; this.lift.rotation.x = 0; this.lift.position.set(0, 0, 0); }
    }
    for (const [i, hip] of this.legs.hips.entries()) {
      hip.rotation.x = walking ? Math.sin(this.walkPhase + i * Math.PI) * 0.7 : air ? (i ? 0.5 : -0.3) : 0;
    }

    // blink: squeeze the eyes shut for 0.12 s every few seconds
    this.blink -= dt;
    const shut = this.blink < 0.12;
    for (const e of this.bodyParts.eyes) e.scale.y = shut ? 0.12 : 1;
    if (this.blink < 0) this.blink = 2.5 + 2 * Math.random();

    // eating: the bite follows a quadratic Bezier P0 -> P1 -> mouth. The mouth is read
    // again every frame, so the curve's end point moves with the chewing body.
    if (this.bite) {
      const b = this.bite;
      b.t = Math.min(1, b.t + dt / 0.7);
      const mouth = this.bodyParts.mouth.getWorldPosition(new THREE.Vector3());
      b.model.position.copy(deCasteljau([b.p0, b.p1, mouth], b.t));
      b.model.scale.setScalar(1 - 0.6 * b.t);
      b.model.rotation.y += dt * 8;
      if (b.t >= 1) {
        this.scene.remove(b.model);
        this.bite = null;
        this.puffT = 0.35;                         // gulp
        b.onDone?.();
      }
    }
    this.puffT -= dt;
    this.squash.puff = this.puffT > 0 ? 1 + 0.14 * Math.sin(Math.PI * this.puffT / 0.35) : 1;

    // new look parts pop in with a little overshoot
    for (const gp of this.growing) { gp.t = Math.min(1, gp.t + dt / 0.6); gp.part.scale.setScalar(Math.max(0.001, easeOutBack(gp.t))); }
    this.growing = this.growing.filter((gp) => gp.t < 1);
    // skin glow: the emissive colour is a linear interpolation from black to warm gold
    this.glow += (this.glowTarget - this.glow) * (1 - Math.exp(-3 * dt));
    this.bodyParts.material.emissive.setRGB(0, 0, 0).lerp(GLOW, this.glow);
    if (this.flash > 0) {                           // level-up flash: add white, fading out
      this.flash = Math.max(0, this.flash - dt * 2.5);
      this.bodyParts.material.emissive.addScalar(0.45 * this.flash);
    }

    // squash & stretch target from the state, then the spring
    this.squash.target = this.squashOverride ?? squashTarget(this.state, { vy: this.motion.vy, impact: this.landImpact ?? 0, t: this.t, stateTime: this.stateTime });
    this.squash.update(dt, this.t);

    // "not yet" wiggle when Space is pressed before the jump is learned
    if (this.wiggle > 0) {
      this.wiggle -= dt;
      this.body.rotation.z += Math.sin(this.wiggle * 40) * 0.12;
    }
    // happy wiggle when the dog says hello
    if (this.happy > 0) {
      this.happy -= dt;
      this.body.rotation.z += Math.sin(this.happy * 18) * 0.15;
    }
  }
}
