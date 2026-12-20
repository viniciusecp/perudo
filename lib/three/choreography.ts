// Where the cup and each die are at a given moment. The result of a roll is
// chosen before the animation; the animation only carries the dice to it.
//
// The numbers come from the design, which describes the table with x and y on
// the table top (y pointing at the player) and z pointing up, in pixels of a
// 390 x 844 screen. three.js uses y up, so design (x, y, z) becomes (x, z, y).
// That swap mirrors the space, so design rotation angles change sign.

import { Matrix4, Quaternion, Vector3 } from "three";
import { ROLL_DURATION_MS, RETURN_TO_CUP_MS, type DiceRoll, type Phase } from "../game.ts";

export const DIE_SIZE = 78;
export const HALF_DIE = DIE_SIZE / 2;
export const CUP_HEIGHT = 200;

/** Moment in the roll when the dice are poured from the cup. */
export const POUR_START_MS = 1400;
/** Delay between one die leaving the cup and the next. */
export const POUR_STAGGER_MS = 55;
/** How long each die takes from the cup to its resting place. */
export const DIE_TRAVEL_MS = 980;
/** Fraction of the travel when a die first hits the table. */
export const FIRST_IMPACT = 0.3;

type Vec3 = [number, number, number];

export interface Pose {
  position: Vector3;
  rotation: Quaternion;
}

export interface DiePose extends Pose {
  /** Height above resting on the table, used to fade its shadow. */
  lift: number;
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
}

export interface ScenePose {
  cup: Pose | null;
  dice: DiePose[];
}

const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const PI = Math.PI;

/** Design coordinates to three.js coordinates. */
export function fromDesign([x, y, z]: Vec3): Vector3 {
  return new Vector3(x, z, y);
}

/** Rotation of `angle` radians about a design axis. */
function turn(axis: Vec3, angle: number): Quaternion {
  return new Quaternion().setFromAxisAngle(fromDesign(axis).normalize(), -angle);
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

// Where each die sits inside the cup (cup-local, design axes).
const IN_CUP: Vec3[] = [
  [-46, -34, -18],
  [48, -30, -6],
  [4, 44, 4],
  [-40, 30, 58],
  [38, 8, 66],
];

/** Height of a die's center when its lowest corner touches the table. */
function supportHeight(rotation: Quaternion): number {
  const e = new Matrix4().makeRotationFromQuaternion(rotation).elements;
  // Row of the rotation that gives the up (three.js y) component.
  return HALF_DIE * (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9]));
}

function cupPose(input: SceneInput, t: number): Pose | null {
  const H = CUP_HEIGHT;
  const inCup = input.phase === "ready" || input.phase === "rolling";
  if (inCup) {
    const shaking = clamp01(t / 160) * (1 - smooth((t - 1060) / 200));
    const phase = t * 0.027;
    const tip = smooth((t - 1200) / 380);
    const leave = smooth((t - 1720) / 420);
    const arrive = 1 - smooth((t + RETURN_TO_CUP_MS) / 340);
    const center = [
      Math.sin(phase) * 34 * shaking,
      62 + Math.cos(phase * 0.5) * 12 * shaking,
      H / 2 + 30 * shaking * (1 + 0.5 * Math.sin(phase * 2)),
    ];
    const p = mix(center, [190, 0, 160], tip);
    const exit = input.wide ? 1000 : 380;
    const entry = input.wide ? 1000 : 420;
    p[0] += exit * leave + (t < 0 ? entry * arrive : 0);
    p[2] += t < 0 ? 60 * arrive : 0;
    const angle = Math.sin(phase + 0.6) * 0.2 * shaking - tip * 1.85;
    return { position: fromDesign(p as Vec3), rotation: turn(Y, angle) };
  }
  if (input.phase === "table" && input.covered) {
    // Upside down over the dice.
    return { position: fromDesign([0, 42, H / 2]), rotation: turn(X, PI) };
  }
  if (input.phase === "out") {
    // Lying on its side, empty.
    return { position: fromDesign([0, 62, 116]), rotation: then(turn(Y, -PI / 2 - 0.12), turn(Z, 0.5)) };
  }
  return null;
}

export function scenePose(input: SceneInput): ScenePose {
  const count = input.phase === "out" ? 0 : input.diceCount;
  const inCup = input.phase === "ready" || input.phase === "rolling";
  const t = input.phase === "rolling" ? input.time : 0;
  const cup = cupPose(input, t);

  const dice: DiePose[] = SPOTS[count].map((spot, i) => {
    const rest = restingRotation(input.roll, i);
    const end = restingSpot(count, i);
    if (!inCup || !cup) return { position: end, rotation: rest, lift: 0 };

    const tumble = 7 + (i % 3) * 1.1;
    const dx = spot[0] - 170;
    const dy = spot[1];
    const length = Math.hypot(dx, dy);
    const rollAxis: Vec3 = [-dy / length, dx / length, 0];
    const release = POUR_START_MS + i * POUR_STAGGER_MS;
    const bounce = Math.sin(t * 0.03 + i * 1.7) * clamp01(t / 160) * (1 - smooth((t - 1060) / 200));
    const corner = count === 1 ? [0, 0, 0] : IN_CUP[i];
    const local = fromDesign([corner[0] + bounce * 10, corner[1] - bounce * 8, corner[2] + bounce * 16]);
    const inside = local.applyQuaternion(cup.rotation).add(cup.position);

    if (t < 0) {
      // Flying from the table back into the cup.
      const k = smooth((t + 330) / 330);
      const before = input.previousRoll ? restingRotation(input.previousRoll, i) : rest;
      const position = end.clone().lerp(inside, k);
      position.y += Math.sin(k * PI) * 130;
      return { position, rotation: then(before, turn(rollAxis, -tumble * k)), lift: position.y - HALF_DIE };
    }

    const u = clamp01((t - release) / DIE_TRAVEL_MS);
    if (u <= 0) {
      return { position: inside, rotation: then(rest, turn(rollAxis, -tumble + bounce * 1.3)), lift: 200 };
    }

    // Rolls out of the cup and ends exactly on its resting face.
    const travel = 1 - Math.pow(1 - u, 2.6);
    const rotation = then(rest, turn(rollAxis, -tumble * (1 - travel)));
    const hop =
      u < FIRST_IMPACT
        ? 105 * (1 - Math.pow(u / FIRST_IMPACT, 2))
        : u < 0.55
          ? 30 * Math.sin(((u - FIRST_IMPACT) / 0.25) * PI)
          : u < 0.72
            ? 8 * Math.sin(((u - 0.55) / 0.17) * PI)
            : 0;
    const x = inside.x + (end.x - inside.x) * travel;
    const z = inside.z + (end.z - inside.z) * travel;
    return { position: new Vector3(x, supportHeight(rotation) + hop, z), rotation, lift: hop };
  });

  return { cup, dice };
}

/** Time in the roll when die `i` first hits the table. */
export function impactTime(i: number): number {
  return POUR_START_MS + i * POUR_STAGGER_MS + FIRST_IMPACT * DIE_TRAVEL_MS;
}

export { ROLL_DURATION_MS };
