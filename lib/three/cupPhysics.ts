// Real physics for the dice inside the cup, so they lie jumbled the way they
// do in a real cup and tumble while it shakes without passing through each
// other or the walls. Only used while the dice are in the cup; the pour onto
// the table stays scripted, so the rolled result is still chosen in advance.
//
// The simulation runs in "die units" (one die = 1) and seconds; scene
// coordinates are pixels and milliseconds.

import { Body, Box, ContactMaterial, GSSolver, Material, Quaternion as CQuat, Vec3, World } from "cannon-es";
import { Matrix4, Quaternion, Vector3 } from "three";
import { CUP_DIE_SCALE, CUP_FLOOR, CUP_HEIGHT, CUP_WALL, DIE_SIZE, HALF_DIE, type Pose } from "./dimensions.ts";

const UNIT = DIE_SIZE;
/** Real gravity for dice of this size (a 16 mm die drawn 78 px wide). */
const GRAVITY = 49000 / UNIT;
const STEP = 1 / 480;
/**
 * How strongly the dice feel the cup's motion. More than the motion drawn, so
 * they leave the floor and jumble each time the cup changes direction.
 */
const SHAKE_FEEL = 1.6;

// The cup's inside, kept a little inside the smallest cup of all styles.
const BASE_RADIUS = 96 - CUP_WALL - 7;
const MOUTH_RADIUS = 118 - CUP_WALL - 7;
/** The physics floor sits a little above the drawn one: hard knocks press a few px into it, never through the drawn floor. */
const FLOOR = -CUP_HEIGHT / 2 + CUP_FLOOR + 4;
/**
 * While shaking, a hand covers the mouth: an invisible lid this far above the
 * rim, with the walls continuing up to it, keeps every die in the cup.
 */
export const LID_HEIGHT = CUP_HEIGHT / 2 + 25;
/** Dice may press a hair into the lid; the lid of the physics sits that much lower. */
const LID_MARGIN = 3;
const WALL_SEGMENTS = 32;
const DIE_HALF = (HALF_DIE * CUP_DIE_SCALE + 2.5) / UNIT;
const WALL_THICKNESS = 60;

const toCannon = (v: Vector3) => new Vec3(v.x / UNIT, v.y / UNIT, v.z / UNIT);
const fromCannon = (v: Vec3) => new Vector3(v.x * UNIT, v.y * UNIT, v.z * UNIT);
const quatToCannon = (q: Quaternion) => new CQuat(q.x, q.y, q.z, q.w);
const quatFromCannon = (q: CQuat) => new Quaternion(q.x, q.y, q.z, q.w);

/** Inside radius of the cup at a cup-local height (px). */
function insideRadius(y: number): number {
  return BASE_RADIUS + ((MOUTH_RADIUS - BASE_RADIUS) * (y - FLOOR)) / (CUP_HEIGHT / 2 - FLOOR);
}

function buildCup(material: Material): Body {
  const cup = new Body({ type: Body.KINEMATIC, mass: 0, material });
  // Floor.
  const FLOOR_THICKNESS = 120;
  cup.addShape(
    new Box(new Vec3(2, FLOOR_THICKNESS / 2 / UNIT, 2)),
    new Vec3(0, (FLOOR - FLOOR_THICKNESS / 2) / UNIT, 0),
  );
  // Walls: slabs leaning out with the cone, from the floor up to the lid.
  const bottom = FLOOR;
  const top = LID_HEIGHT + 10;
  const rBottom = insideRadius(bottom);
  const rTop = insideRadius(top);
  const slant = Math.hypot(top - bottom, rTop - rBottom);
  const lean = Math.atan2(rTop - rBottom, top - bottom);
  for (let i = 0; i < WALL_SEGMENTS; i += 1) {
    const angle = (i / WALL_SEGMENTS) * Math.PI * 2;
    const outward = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const tangent = new Vector3(-Math.sin(angle), 0, Math.cos(angle));
    const up = new Vector3(0, 1, 0).applyAxisAngle(tangent, -lean);
    const normal = new Vector3().crossVectors(tangent, up); // points into the cup
    const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(tangent, up, normal));
    const midRadius = (rBottom + rTop) / 2;
    const center = outward
      .clone()
      .multiplyScalar(midRadius)
      .add(new Vector3(0, (bottom + top) / 2, 0))
      .add(normal.clone().multiplyScalar(-WALL_THICKNESS / 2));
    const width = 2 * (rTop + WALL_THICKNESS) * Math.tan(Math.PI / WALL_SEGMENTS) * 1.15;
    cup.addShape(
      new Box(new Vec3(width / 2 / UNIT, slant / 2 / UNIT, WALL_THICKNESS / 2 / UNIT)),
      toCannon(center),
      quatToCannon(rotation),
    );
  }
  return cup;
}

function buildLid(material: Material): Body {
  const lid = new Body({ type: Body.KINEMATIC, mass: 0, material });
  lid.addShape(
    new Box(new Vec3(2, WALL_THICKNESS / 2 / UNIT, 2)),
    new Vec3(0, (LID_HEIGHT - LID_MARGIN + WALL_THICKNESS / 2) / UNIT, 0),
  );
  return lid;
}

/** A die as a pose in the cup's own frame (px). */
export interface PileDie {
  position: Vector3;
  rotation: Quaternion;
}

/**
 * The simulation runs in the cup's own frame: the cup stands still and the
 * dice feel gravity plus the push of the cup's motion (as anything inside a
 * shaken box does). Walls that never move can't slam through a die, which
 * keeps the dice out of the walls and out of each other even when packed.
 */
export class CupPhysics {
  private readonly world: World;
  private readonly lid: Body;
  private readonly dice: Body[] = [];
  private readonly diceMaterial = new Material("die");
  private lidOn = false;
  /** Simulated time in ms. */
  time: number;

  constructor(startTime: number) {
    this.time = startTime;
    this.world = new World({ gravity: new Vec3(0, -GRAVITY, 0), allowSleep: false });
    (this.world.solver as GSSolver).iterations = 20;
    const cupMaterial = new Material("cup");
    this.world.addContactMaterial(new ContactMaterial(this.diceMaterial, cupMaterial, { friction: 0.25, restitution: 0.2 }));
    this.world.addContactMaterial(
      new ContactMaterial(this.diceMaterial, this.diceMaterial, { friction: 0.3, restitution: 0.25 }),
    );
    this.world.addBody(buildCup(cupMaterial));
    this.lid = buildLid(cupMaterial);
  }

  get count() {
    return this.dice.length;
  }

  /** Adds a die at a pose in the cup's frame (px), with an optional spin (rad/s). */
  addDie(pose: Pose, spin = new Vector3()): number {
    const body = new Body({
      mass: 1,
      // A little bigger than the drawn die, so dice that press together never visibly overlap.
      shape: new Box(new Vec3(DIE_HALF, DIE_HALF, DIE_HALF)),
      material: this.diceMaterial,
      linearDamping: 0.05,
      angularDamping: 0.1,
    });
    body.position.copy(toCannon(pose.position));
    body.quaternion.copy(quatToCannon(pose.rotation));
    body.angularVelocity.set(spin.x, spin.y, spin.z);
    this.world.addBody(body);
    this.dice.push(body);
    return this.dice.length - 1;
  }

  setLid(on: boolean) {
    if (on === this.lidOn) return;
    this.lidOn = on;
    if (on) this.world.addBody(this.lid);
    else this.world.removeBody(this.lid);
  }

  /** Advances to `time` (ms) with the cup moving as `cupAt` (world pose in px at a time in ms). */
  advance(time: number, cupAt: (t: number) => Pose) {
    const stepMs = STEP * 1000;
    while (this.time + stepMs <= time) {
      // The cup's acceleration (px/s²), from its positions around now.
      const before = cupAt(this.time - stepMs).position;
      const now = cupAt(this.time);
      const after = cupAt(this.time + stepMs).position;
      const acceleration = after.clone().add(before).sub(now.position.clone().multiplyScalar(2)).divideScalar(STEP * STEP);
      // What the dice feel, turned into the cup's frame.
      const felt = new Vector3(0, -GRAVITY * UNIT, 0)
        .sub(acceleration.multiplyScalar(SHAKE_FEEL))
        .applyQuaternion(now.rotation.clone().invert());
      const g = toCannon(felt);
      this.world.gravity.set(g.x, g.y, g.z);
      this.world.step(STEP);
      this.time += stepMs;
    }
  }

  /** Pose of a die in the cup's frame (px). */
  dieInCup(i: number): PileDie {
    const body = this.dice[i];
    return { position: fromCannon(body.position), rotation: quatFromCannon(body.quaternion) };
  }
}

/** Seeded or Math.random numbers. */
export type Random = () => number;

/** Drops `count` dice into a still, upright cup and lets them settle: a jumbled pile. */
export function settlePile(count: number, random: Random): PileDie[] {
  const cup = { position: new Vector3(), rotation: new Quaternion() };
  const physics = new CupPhysics(0);
  physics.setLid(true);
  // One at a time, dropped in from just under the hand covering the mouth.
  for (let i = 0; i < count; i += 1) {
    const local = new Vector3((random() - 0.5) * 50, LID_HEIGHT - HALF_DIE * CUP_DIE_SCALE * 1.8, (random() - 0.5) * 50);
    const rotation = new Quaternion().setFromAxisAngle(
      new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
      random() * Math.PI * 2,
    );
    physics.addDie({ position: local, rotation }, new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(8));
    physics.advance(physics.time + 220, () => cup);
  }
  physics.advance(physics.time + 1000, () => cup);
  return Array.from({ length: count }, (_, i) => physics.dieInCup(i));
}

export { insideRadius, FLOOR as CUP_INSIDE_FLOOR };
