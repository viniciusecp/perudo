// Where the cup and each die are at a given moment. The result of a roll is
// chosen before the animation; the animation only carries the dice to it.
//
// The table is described as in the design: x and y on the table top (y
// pointing at the player), z pointing up, in pixels of a 390 x 844 screen.
// three.js uses y up, so design (x, y, z) becomes (x, z, y). That swap
// mirrors the space, so design rotation angles change sign.
//
// Inside the cup the dice lie jumbled and tumble with real physics while it
// shakes (cupPhysics.ts). When the cup tips they slide out one at a time and
// the pour onto the table is scripted, so each die lands on its spot showing
// the rolled face. No die ever passes through another die, the cup or the
// table (see choreography.test.ts).

import { Matrix4, Quaternion, Vector3 } from "three";
import type { DiceRoll, GameState, Phase } from "../game.ts";
import { CupPhysics, LID_HEIGHT, type PileDie } from "./cupPhysics.ts";
import { CUP_DIE_SCALE, CUP_HEIGHT, HALF_DIE, fromDesign, type Pose, type Vec3 } from "./dimensions.ts";

export { CUP_DIE_SCALE, CUP_FLOOR, CUP_HEIGHT, CUP_WALL, DIE_SIZE, HALF_DIE } from "./dimensions.ts";
export type { Pose } from "./dimensions.ts";
export type { PileDie } from "./cupPhysics.ts";

// ---- Timeline of a roll (ms) ----
export const ROLL_DURATION_MS = 2640;
/** Extra time at the start of a roll when the dice first go back into the cup. */
export const RETURN_TO_CUP_MS = 900;
/** The shaking slows down from here... */
const SHAKE_EASE_START = 1060;
/** ...and the cup tips over from here. */
const TIP_START = 1200;
const TIP_DURATION = 380;
/** First die starts sliding out of the cup; the others follow one by one... */
const RELEASE_START = 1380;
/** ...the last one by this time, so fewer dice leave further apart. */
const LAST_RELEASE = 1980;
const MAX_STAGGER = 220;
/** Time a die takes to slide from its place in the cup out through the mouth. */
const SLIDE_MS = 120;
/** Time from leaving the cup to resting on its spot. */
const FLIGHT_MS = 540;
/** Share of the flight when a die first hits the table... */
const FIRST_IMPACT = 0.28;
/** ...having covered this share of the way to its spot. */
const AIR_SHARE = 0.85;
/** Physics stops here: the dice keep their places in the cup until they slide out. */
const FREEZE = RELEASE_START;
/** The empty cup moves off screen from here. */
const LEAVE_START = 2110;
const LEAVE_DURATION = 380;

/** When the first die hits the table. */
export const FIRST_IMPACT_MS = RELEASE_START + SLIDE_MS + FIRST_IMPACT * FLIGHT_MS;

export interface DiePose extends Pose {
  /** Height above resting on the table, used to fade its shadow. */
  lift: number;
  /** Size relative to a die on the table (smaller in the cup). */
  scale: number;
}

export interface SceneInput {
  phase: Phase;
  /** Milliseconds into the roll; negative while the dice go back into the cup. */
  time: number;
  diceCount: number;
  roll: DiceRoll;
  previousRoll: DiceRoll | null;
  covered: boolean;
  /** Wide screens move the cup further sideways so it leaves the screen. */
  wide: boolean;
  /** The roll starts with the dice on the table (they go back into the cup first). */
  fromTable?: boolean;
}

export interface ScenePose {
  cup: Pose | null;
  dice: DiePose[];
  /** Dice fade out under a see-through cup as it covers them (1 when not covering). */
  diceOpacity?: number;
}

const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const PI = Math.PI;

/** Rotation of `angle` radians about a design axis. */
function turn(axis: Vec3, angle: number): Quaternion {
  return new Quaternion().setFromAxisAngle(fromDesign(axis).normalize(), -angle);
}

/** Rotation about a three.js axis. */
function spin(axis: Vector3, angle: number): Quaternion {
  return new Quaternion().setFromAxisAngle(axis, angle);
}

function then(first: Quaternion, second: Quaternion): Quaternion {
  // second ∘ first, matching the design's matrix products (left applied last).
  return second.clone().multiply(first);
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const q = clamp01(v);
  return q * q * (3 - 2 * q);
};
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);

/** Orientation that leaves each face value pointing up. */
const FACE_UP: Record<number, Quaternion> = {
  1: new Quaternion(),
  2: turn(Y, -PI / 2),
  3: turn(X, -PI / 2),
  4: turn(X, PI / 2),
  5: turn(Y, PI / 2),
  6: turn(Y, PI),
};

export function restingRotation(roll: DiceRoll, i: number): Quaternion {
  return then(FACE_UP[roll.faces[i]], turn(Z, (roll.spins[i] * PI) / 180));
}

// On the table the dice sit like the pips of a die showing their count.
const TL: [number, number] = [-100, -100];
const TR: [number, number] = [100, -100];
const C: [number, number] = [0, 0];
const BL: [number, number] = [-100, 100];
const BR: [number, number] = [100, 100];
const SPOTS: Record<number, [number, number][]> = {
  0: [],
  1: [C],
  2: [TR, BL],
  3: [TR, C, BL],
  4: [TL, TR, BL, BR],
  5: [TL, TR, C, BL, BR],
};

export function restingSpot(count: number, i: number): Vector3 {
  const [x, y] = SPOTS[count][i];
  return fromDesign([x, y, HALF_DIE]);
}

// ---- Leaving the cup ----
// Cup-local three.js axes: y runs from the floor to the mouth.

/** Half the size of a die while it is in the cup. */
const CUP_HALF = HALF_DIE * CUP_DIE_SCALE;

/** Cup-local height used to check that a die's way out up the cup's axis is clear. */
const EXIT = LID_HEIGHT + Math.sqrt(3) * CUP_HALF + 6;

/** Half the height of a die in the cup turned this way. */
function halfHeight(rotation: Quaternion): number {
  const e = new Matrix4().makeRotationFromQuaternion(rotation).elements;
  return CUP_HALF * (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9]));
}

/**
 * Cup-local height where each die, sliding out in `order`, has cleared both
 * the mouth and every die still in the cup (some stick out past the rim).
 */
function exitHeights(held: PileDie[], order: number[]): number[] {
  return order.map((die, rank) => {
    const tops = order.slice(rank + 1).map((other) => held[other].position.y + halfHeight(held[other].rotation));
    return Math.max(CUP_HEIGHT / 2, ...tops) + halfHeight(held[die].rotation) + 4;
  });
}

interface Release {
  /** Index of the die's spot on the table. */
  die: number;
}

// The order in which the spots are filled: left before right, as the cup
// sweeps right while pouring.
const RELEASE_ORDER: Record<number, Release[]> = {
  0: [],
  1: [{ die: 0 }],
  2: [
    { die: 1 },
    { die: 0 },
  ],
  3: [
    { die: 2 },
    { die: 1 },
    { die: 0 },
  ],
  4: [
    { die: 0 },
    { die: 2 },
    { die: 1 },
    { die: 3 },
  ],
  5: [
    { die: 0 },
    { die: 3 },
    { die: 2 },
    { die: 4 },
    { die: 1 },
  ],
};

/** Separating-axis test for two cubes of half-size `half` (and `halfB` for the second, if different). */
export function diceOverlap(a: Pose, b: Pose, half = HALF_DIE, halfB = half): boolean {
  const axes = (q: Quaternion) =>
    [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((v) => v.applyQuaternion(q));
  const aAxes = axes(a.rotation);
  const bAxes = axes(b.rotation);
  const candidates = [...aAxes, ...bAxes];
  for (const u of aAxes)
    for (const v of bAxes) {
      const c = u.clone().cross(v);
      if (c.lengthSq() > 1e-8) candidates.push(c.normalize());
    }
  const d = b.position.clone().sub(a.position);
  for (const axis of candidates) {
    const ra = aAxes.reduce((sum, u) => sum + half * Math.abs(u.dot(axis)), 0);
    const rb = bAxes.reduce((sum, u) => sum + halfB * Math.abs(u.dot(axis)), 0);
    if (Math.abs(d.dot(axis)) > ra + rb) return false;
  }
  return true;
}

/** Can die `i` move straight up the cup's axis to EXIT without touching the dice in `others`? */
function clearAbove(pile: PileDie[], i: number, others: number[]): boolean {
  for (let y = pile[i].position.y; y <= EXIT; y += 6) {
    const moved = { position: pile[i].position.clone().setY(y), rotation: pile[i].rotation };
    if (others.some((o) => diceOverlap(moved, pile[o], CUP_HALF))) return false;
  }
  return true;
}

/** Order in which the dice of a pile can leave the cup, each straight up its axis without touching the rest. */
export function exitOrder(pile: PileDie[]): number[] {
  const remaining = pile.map((_, i) => i);
  const order: number[] = [];
  while (remaining.length > 0) {
    const byHeight = [...remaining].sort((a, b) => pile[b].position.y - pile[a].position.y);
    const next = byHeight.find((i) => clearAbove(pile, i, remaining.filter((o) => o !== i))) ?? byHeight[0];
    order.push(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return order;
}


/** Height of a die's center when its lowest point touches the table. */
function supportHeight(rotation: Quaternion): number {
  const e = new Matrix4().makeRotationFromQuaternion(rotation).elements;
  // Row of the rotation that gives the up (three.js y) component.
  return HALF_DIE * (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9]));
}

/** How hard the cup is shaking (0 to 1). */
function shaking(t: number): number {
  return clamp01(t / 160) * (1 - smooth((t - SHAKE_EASE_START) / 200));
}

/** The cup tips over above the table and in view, mouth to the left. */
const TIP_HEIGHT = 230;
const TIP_ANGLE = 1.85;
/**
 * While pouring, the cup moves right so each die leaves the cup just right of
 * its spot and falls a little to the left onto it: never back under the rim,
 * never off the table. These are the cup's x minus the spot's x when the first
 * and the last die leave.
 */
const POUR_OFFSET_FIRST = 161;
const POUR_OFFSET_LAST = 211;

/** Cup's x while pouring: follows the spots of the dice as they leave, left to right. */
function pourX(count: number, t: number): number {
  const order = RELEASE_ORDER[count];
  if (order.length === 0) return POUR_OFFSET_FIRST;
  const first = restingSpot(count, order[0].die).x + POUR_OFFSET_FIRST;
  const last = restingSpot(count, order[order.length - 1].die).x + POUR_OFFSET_LAST;
  const start = releaseTime(0, count) + SLIDE_MS;
  const end = releaseTime(order.length - 1, count) + SLIDE_MS;
  return end > start ? first + (last - first) * clamp01((t - start) / (end - start)) : first;
}

export function cupPose(input: SceneInput, t: number): Pose | null {
  const H = CUP_HEIGHT;
  const inCup = input.phase === "ready" || input.phase === "rolling";
  if (inCup) {
    const shake = shaking(t);
    const phase = t * 0.027;
    const tip = smooth((t - TIP_START) / TIP_DURATION);
    const leave = smooth((t - LEAVE_START) / LEAVE_DURATION);
    // Coming back for the next round, the cup slides in under the dice waiting in the air.
    const arrive = 1 - smooth((t - CUP_ARRIVE_START) / (CUP_ARRIVE_END - CUP_ARRIVE_START));
    const center = [
      Math.sin(phase) * 34 * shake,
      62 + Math.cos(phase * 0.5) * 12 * shake,
      H / 2 + 30 * shake * (1 + 0.5 * Math.sin(phase * 2)),
    ];
    const p = mix(center, [pourX(input.diceCount, t), 0, TIP_HEIGHT], tip);
    const exit = input.wide ? 1000 : 380;
    const entry = input.wide ? 1000 : 420;
    p[0] += exit * leave + (t < 0 ? entry * arrive : 0);
    const angle = Math.sin(phase + 0.6) * 0.2 * shake - tip * TIP_ANGLE;
    return { position: fromDesign(p as Vec3), rotation: turn(Y, angle) };
  }
  if (input.phase === "table" && input.covered) return coveringCup(0, 0);
  if (input.phase === "out") {
    // Lying on its side, empty.
    return { position: fromDesign([0, 62, 116]), rotation: then(turn(Y, -PI / 2 - 0.12), turn(Z, 0.5)) };
  }
  return null;
}

function toWorld(cup: Pose, local: Vector3): Vector3 {
  return local.clone().applyQuaternion(cup.rotation).add(cup.position);
}

function releaseTime(rank: number, count: number): number {
  const stagger = count > 1 ? Math.min(MAX_STAGGER, (LAST_RELEASE - RELEASE_START) / (count - 1)) : 0;
  return RELEASE_START + rank * stagger;
}

/**
 * The spots are filled left to right (RELEASE_ORDER), but between two spots
 * in the same column a die takes the one on its own side: the cup turns about
 * z, so a die's z in the cup is about the z where it leaves the mouth.
 */
function matchSpots(count: number, held: PileDie[], leaving: number[]): Release[] {
  const taken = new Set<number>();
  return RELEASE_ORDER[count].map((planned, rank) => {
    const column = restingSpot(count, planned.die).x;
    const z = held[leaving[rank]].position.z;
    const options = RELEASE_ORDER[count]
      .map((release) => release.die)
      .filter((die) => !taken.has(die) && Math.abs(restingSpot(count, die).x - column) < 1);
    const die = options.reduce((best, option) =>
      Math.abs(restingSpot(count, option).z - z) < Math.abs(restingSpot(count, best).z - z) ? option : best,
    );
    taken.add(die);
    return { die };
  });
}

/** Free flight from above the cup's mouth to the die's spot: falls, bounces twice, rolls onto its face. */
function flightPose(input: SceneInput, t: number, release: Release, rank: number, held: PileDie, exitY: number): DiePose {
  const exitTime = releaseTime(rank, input.diceCount) + SLIDE_MS;
  const exitCup = cupPose(input, exitTime)!;
  const from = toWorld(exitCup, new Vector3(held.position.x, exitY, held.position.z));
  const fromRotation = then(held.rotation, exitCup.rotation);
  const rest = restingRotation(input.roll, release.die);
  const end = restingSpot(input.diceCount, release.die);
  const u = clamp01((t - exitTime) / FLIGHT_MS);
  // Like a throw: steady sideways speed in the air, then rolling to a stop.
  const travel =
    u < FIRST_IMPACT
      ? (u / FIRST_IMPACT) * AIR_SHARE
      : AIR_SHARE + (1 - AIR_SHARE) * (1 - Math.pow(1 - (u - FIRST_IMPACT) / (1 - FIRST_IMPACT), 2));

  const path = new Vector3(end.x - from.x, 0, end.z - from.z);
  const rollAxis = path.lengthSq() > 1 ? new Vector3(0, 1, 0).cross(path).normalize() : new Vector3(1, 0, 0);
  const remaining = fromRotation.clone().multiply(rest.clone().invert()); // from = remaining ∘ rest
  // Starts turning gently so its corners clear the cup's rim.
  const left = Math.pow(1 - u, 5);
  const rotation = new Quaternion()
    .slerpQuaternions(new Quaternion(), remaining, left)
    .premultiply(spin(rollAxis, -PI * left))
    .multiply(rest);

  // Grows back to full size in the air, slowly at first while near the rim.
  const scale = CUP_DIE_SCALE + (1 - CUP_DIE_SCALE) * smooth(u / FIRST_IMPACT);
  const support = supportHeight(rotation) * scale;
  let y: number;
  if (u < FIRST_IMPACT) {
    // Already moving as it leaves the mouth, so it drops away quickly.
    const fall = u / FIRST_IMPACT;
    y = Math.max(support, from.y + (HALF_DIE - from.y) * Math.pow(fall, 1.6));
  } else {
    const bounce =
      u < 0.6
        ? 16 * Math.sin(((u - FIRST_IMPACT) / (0.6 - FIRST_IMPACT)) * PI)
        : u < 0.76
          ? 5 * Math.sin(((u - 0.6) / 0.16) * PI)
          : 0;
    y = support + bounce;
  }
  const position = new Vector3(from.x + (end.x - from.x) * travel, y, from.z + (end.z - from.z) * travel);
  return { position, rotation, lift: y - support, scale };
}

/** Sliding out of the tipped cup, straight up its axis until clear of the mouth and the other dice. */
function slidePose(input: SceneInput, t: number, held: PileDie, rank: number, exitY: number): DiePose {
  const cup = cupPose(input, t)!;
  const k = clamp01((t - releaseTime(rank, input.diceCount)) / SLIDE_MS);
  const local = held.position.clone();
  local.y += (exitY - local.y) * k * k;
  return { position: toWorld(cup, local), rotation: then(held.rotation, cup.rotation), lift: 200, scale: CUP_DIE_SCALE };
}

function inCup(cup: Pose, held: PileDie): DiePose {
  return { position: toWorld(cup, held.position), rotation: then(held.rotation, cup.rotation), lift: 200, scale: CUP_DIE_SCALE };
}

// Back into the cup for the next round (negative times, before the shake).
// The dice rise from the table into a ring in the air around where the cup
// will stand, the cup slides in underneath, and the dice drop one at a time
// into their places of a jumbled pile, each only once nothing below is in its
// way.
const RISE_END = -RETURN_TO_CUP_MS + 120;
const RING_END = -RETURN_TO_CUP_MS + 260;
const CUP_ARRIVE_START = -840;
const CUP_ARRIVE_END = -580;
const DROP_START = -560;
/** Each die is down in the cup before the next one crosses over it. */
const DROP_STAGGER = 110;
const DROP_DURATION = 110;
const RING_RADIUS = 165;

/** Angle of each die's place on the ring: evenly spaced, in the order of their spots around the cup. */
function ringAngle(count: number, die: number, center: Vector3): number {
  const angleOf = (i: number) => {
    const spot = restingSpot(count, i);
    return Math.atan2(spot.z - center.z, spot.x - center.x);
  };
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => angleOf(a) - angleOf(b));
  const step = (2 * PI) / count;
  // Turn the evenly spaced ring so the dice move as little as possible.
  const sin = order.reduce((sum, i, j) => sum + Math.sin(angleOf(i) - j * step), 0);
  const cos = order.reduce((sum, i, j) => sum + Math.cos(angleOf(i) - j * step), 0);
  return Math.atan2(sin, cos) + order.indexOf(die) * step;
}

function returnPose(input: SceneInput, t: number, die: number, target: PileDie, turnInLine: number): DiePose {
  const count = input.diceCount;
  const restCup = cupPose(input, 0)!;
  const before = input.previousRoll ? restingRotation(input.previousRoll, die) : restingRotation(input.roll, die);
  const from = restingSpot(count, die);
  const place = toWorld(restCup, target.position);
  const placeRotation = then(target.rotation, restCup.rotation);
  // The ring is high enough for a die crossing over the cup to clear the dice already in it.
  const ringHeight = restCup.position.y + EXIT;
  const angle = ringAngle(count, die, restCup.position);
  const ring = new Vector3(
    restCup.position.x + Math.cos(angle) * RING_RADIUS,
    ringHeight,
    restCup.position.z + Math.sin(angle) * RING_RADIUS,
  );

  const drop = DROP_START + turnInLine * DROP_STAGGER;
  if (t < drop) {
    // Straight up, turning to its place's orientation, then out to the ring.
    const rise = smooth((t + RETURN_TO_CUP_MS) / (RISE_END + RETURN_TO_CUP_MS));
    const across = smooth((t - RISE_END) / (RING_END - RISE_END));
    const position = new Vector3(
      from.x + (ring.x - from.x) * across,
      from.y + (ring.y - from.y) * rise,
      from.z + (ring.z - from.z) * across,
    );
    return {
      position,
      rotation: before.clone().slerp(placeRotation, rise),
      lift: position.y - HALF_DIE,
      scale: 1 + (CUP_DIE_SCALE - 1) * rise,
    };
  }
  // Over the cup's mouth, then straight down into its place.
  const k = clamp01((t - drop) / DROP_DURATION);
  const across = smooth(k / 0.4);
  const fall = clamp01((k - 0.4) / 0.6);
  const position = new Vector3(
    ring.x + (place.x - ring.x) * across,
    ring.y + (place.y - ring.y) * fall * fall,
    ring.z + (place.z - ring.z) * across,
  );
  return { position, rotation: placeRotation, lift: fall > 0 ? 200 : position.y - HALF_DIE, scale: CUP_DIE_SCALE };
}

// ---- Covering the dice with the cup, and lifting it off again ----
// Tapping "Tampar" brings the cup back upside down from the side it left by,
// while the dice huddle together and shrink, nearest first; then it comes down
// over them. "Ver meus dados" plays it backwards: the cup lifts,
// the dice spread back out to their spots and the cup leaves.

export const COVER_MS = 400;
export const UNCOVER_MS = 370;
/** The cup is over the dice (covering), or has lifted clear of them (uncovering). */
const CARRY_MS = 230;
const LIFT_MS = 140;
/** Where the upside-down cup stands, in design coordinates. */
const COVER_X = 0;
const COVER_Y = 42;
/** Height of the cup's mouth above the table while it is carried over the dice. */
const HOVER = 150;
/** Size of the dice huddled under the cup: small enough for five to fit, whatever way they are turned. */
const HUDDLE_SCALE = 0.65;
/** Dice huddle on a ring this wide (by count), 2 px apart at the closest. */
const HUDDLE_RADIUS: Record<number, number> = { 0: 0, 1: 0, 2: 37, 3: 43, 4: 53, 5: 63 };
/** Time for all dice to huddle, and for each one. */
const HUDDLE_MS = 215;
const HUDDLE_EACH_MS = 140;

function coveringCup(lift: number, side: number): Pose {
  return { position: fromDesign([COVER_X + side, COVER_Y, CUP_HEIGHT / 2 + lift]), rotation: turn(X, PI) };
}

/**
 * A die on the table between its spot and its place under the cup, `t` ms
 * into huddling. Dice nearer the cup go first, out of the way of the others.
 */
function huddledDie(input: SceneInput, die: number, t: number): DiePose {
  const count = input.diceCount;
  const center = fromDesign([COVER_X, COVER_Y, 0]);
  const distance = (i: number) => restingSpot(count, i).distanceTo(center);
  const rank = Array.from({ length: count }, (_, i) => i)
    .sort((a, b) => distance(a) - distance(b))
    .indexOf(die);
  const stagger = count > 1 ? (HUDDLE_MS - HUDDLE_EACH_MS) / (count - 1) : 0;
  const huddle = smooth((t - rank * stagger) / HUDDLE_EACH_MS);
  // Around the cup's center, so each die comes straight in on its own side.
  const spot = restingSpot(count, die);
  const fromAngle = Math.atan2(spot.z - center.z, spot.x - center.x);
  const fromRadius = Math.hypot(spot.z - center.z, spot.x - center.x);
  let toAngle = ringAngle(count, die, center);
  toAngle = fromAngle + Math.atan2(Math.sin(toAngle - fromAngle), Math.cos(toAngle - fromAngle));
  const angle = fromAngle + (toAngle - fromAngle) * huddle;
  const radius = fromRadius + (HUDDLE_RADIUS[count] - fromRadius) * huddle;
  const scale = 1 + (HUDDLE_SCALE - 1) * huddle;
  const rotation = restingRotation(input.roll, die);
  const position = new Vector3(center.x + Math.cos(angle) * radius, HALF_DIE * scale, center.z + Math.sin(angle) * radius);
  return { position, rotation, lift: 0, scale };
}

/** The cup on its way over the dice or off them, since `start`. */
export interface Cover {
  start: number;
  covering: boolean;
}

/** The cup's move once the state changes: a new one, the one under way or none. */
export function nextCover(
  cover: Cover | null,
  previous: GameState | null,
  state: GameState,
  now: number,
  reducedMotion: boolean,
): Cover | null {
  // It only moves over dice already there: with others, it would show them before it is down.
  if (previous?.phase !== "table" || state.phase !== "table" || previous.roll !== state.roll) return null;
  if (previous.covered === state.covered || reducedMotion) return cover;
  return { start: now, covering: state.covered };
}

/** The cup covering the dice (`covering`) or lifting off them, `t` ms after the tap. */
export function coverPose(input: SceneInput, t: number, covering: boolean): ScenePose {
  const side = input.wide ? 1000 : 400;
  const count = input.diceCount;
  let cup: Pose;
  /** Time into huddling: uncovering plays it backwards. */
  let huddle: number;
  let diceOpacity: number;
  if (covering) {
    const carry = 1 - Math.pow(1 - clamp01(t / CARRY_MS), 3);
    const lower = clamp01((t - CARRY_MS) / (COVER_MS - CARRY_MS));
    cup = coveringCup(HOVER * (1 - lower * lower), side * (1 - carry));
    huddle = t;
    diceOpacity = 1 - smooth((t - CARRY_MS) / (COVER_MS - CARRY_MS));
  } else {
    const rise = 1 - Math.pow(1 - clamp01(t / LIFT_MS), 2);
    const leave = clamp01((t - LIFT_MS) / (UNCOVER_MS - LIFT_MS));
    cup = coveringCup(HOVER * rise + 60 * leave * leave, side * leave * leave);
    // Spreading out starts once the cup's mouth is above the dice.
    const spread = LIFT_MS * 0.78;
    huddle = HUDDLE_MS * (1 - clamp01((t - spread) / (UNCOVER_MS - spread)));
    diceOpacity = smooth(t / (LIFT_MS * 0.85));
  }
  const dice = Array.from({ length: count }, (_, die) => huddledDie(input, die, huddle));
  return { cup, dice, diceOpacity };
}

/**
 * Every phase but the roll itself. Before the first shake (`ready`) the dice
 * lie in the cup as `pile`, a jumbled pile in the cup's frame.
 */
export function scenePose(input: SceneInput, pile: PileDie[] | null = null): ScenePose {
  const count = input.phase === "out" ? 0 : input.diceCount;
  const cup = cupPose(input, 0);
  if (input.phase === "ready" && cup && pile) return { cup, dice: pile.map((held) => inCup(cup, held)) };
  const dice: DiePose[] = SPOTS[count].map((_, i) => ({
    position: restingSpot(count, i),
    rotation: restingRotation(input.roll, i),
    lift: 0,
    scale: 1,
  }));
  return { cup, dice };
}

/**
 * One roll, from the dice entering the cup to resting on their spots. `pile`
 * is how the dice lie in the cup when the shake starts. Ask for times in
 * increasing order: the physics only runs forward.
 */
export class RollAnimation {
  private physics: CupPhysics | null = null;
  /** Spot index (array index of the pose) → physics body, until the cup tips. */
  private readonly bodyOfDie: number[];
  /** Pile place each die drops into on the way back from the table. */
  private readonly placeOfDie: number[];
  private readonly dropTurn: number[];
  /** Where each body lies in the cup when the dice start sliding out. */
  private held: PileDie[] | null = null;
  /** Body sliding out at each release rank, and how far up the cup's axis it slides. */
  private leaving: number[] = [];
  private exitY: number[] = [];
  /** Spot each release rank pours to. */
  private releases: Release[] = [];

  private readonly input: SceneInput;
  private readonly pile: PileDie[];

  constructor(input: SceneInput, pile: PileDie[]) {
    this.input = input;
    this.pile = pile;
    const count = input.diceCount;
    this.placeOfDie = Array.from({ length: count }, (_, i) => i);
    this.dropTurn = Array.from({ length: count }, (_, i) => i);
    if (input.fromTable) {
      // Fill the pile from the bottom: the reverse of the order dice could leave it.
      const fillOrder = exitOrder(pile).reverse();
      // Dice drop in the reverse of the order they will be poured.
      RELEASE_ORDER[count]
        .slice()
        .reverse()
        .forEach((release, turn) => {
          this.placeOfDie[release.die] = fillOrder[turn];
          this.dropTurn[release.die] = turn;
        });
    }
    this.bodyOfDie = this.placeOfDie.slice();
  }

  poseAt(t: number): ScenePose {
    const input = { ...this.input, phase: "rolling" as const, time: t };
    const count = input.diceCount;
    const cup = cupPose(input, t)!;

    if (t < 0) {
      const dice = Array.from({ length: count }, (_, die) =>
        returnPose(input, t, die, this.pile[this.placeOfDie[die]], this.dropTurn[die]),
      );
      return { cup, dice };
    }

    if (t < FREEZE || !this.held) this.simulate(Math.min(t, FREEZE));
    if (t < FREEZE) {
      const physics = this.physics!;
      const dice = this.bodyOfDie.map((body) => inCup(cup, physics.dieInCup(body)));
      return { cup, dice };
    }

    const dice: DiePose[] = new Array(count);
    this.releases.forEach((release, rank) => {
      const held = this.held![this.leaving[rank]];
      const start = releaseTime(rank, count);
      dice[release.die] =
        t < start
          ? inCup(cup, held)
          : t < start + SLIDE_MS
            ? slidePose(input, t, held, rank, this.exitY[rank])
            : flightPose(input, t, release, rank, held, this.exitY[rank]);
    });
    return { cup, dice };
  }

  private simulate(t: number) {
    const cupAt = (time: number) => cupPose({ ...this.input, phase: "rolling" }, time)!;
    if (!this.physics) {
      this.physics = new CupPhysics(0);
      this.physics.setLid(true);
      for (const held of this.pile) this.physics.addDie(held);
    }
    this.physics.advance(t, cupAt);
    if (t >= FREEZE && !this.held) {
      this.held = this.pile.map((_, body) => this.physics!.dieInCup(body));
      this.leaving = exitOrder(this.held);
      this.exitY = exitHeights(this.held, this.leaving);
      this.releases = matchSpots(this.input.diceCount, this.held, this.leaving);
    }
  }
}
