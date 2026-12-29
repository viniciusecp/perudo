import { test } from "node:test";
import assert from "node:assert/strict";
import { Quaternion, Vector3 } from "three";
import {
  COVER_MS,
  UNCOVER_MS,
  coverPose,
  nextCover,
  CUP_DIE_SCALE,
  CUP_FLOOR,
  CUP_HEIGHT,
  CUP_WALL,
  HALF_DIE,
  RETURN_TO_CUP_MS,
  ROLL_DURATION_MS,
  RollAnimation,
  cupPose,
  diceOverlap as cubesOverlap,
  restingRotation,
  restingSpot,
  scenePose,
  type DiePose,
  type SceneInput,
} from "./choreography.ts";
import { pilesOf } from "./piles.ts";
import { LID_HEIGHT } from "./cupPhysics.ts";
import { createGame, randomRoll, type DiceRoll, type GameState } from "../game.ts";
import { THEMES } from "../themes.ts";

const roll: DiceRoll = { faces: [1, 2, 3, 4, 5], spins: [10, -20, 0, 25, -5] };
const input: SceneInput = {
  phase: "rolling",
  time: 0,
  diceCount: 5,
  roll,
  previousRoll: null,
  covered: false,
  wide: false,
};

// Faces as laid out on the die mesh, in three.js axes.
const FACE_NORMALS: Record<number, Vector3> = {
  1: new Vector3(0, 1, 0),
  6: new Vector3(0, -1, 0),
  2: new Vector3(1, 0, 0),
  5: new Vector3(-1, 0, 0),
  4: new Vector3(0, 0, 1),
  3: new Vector3(0, 0, -1),
};

test("each resting rotation turns the rolled face up", () => {
  for (const face of [1, 2, 3, 4, 5, 6]) {
    const r = restingRotation({ faces: [face], spins: [17] }, 0);
    const up = FACE_NORMALS[face].clone().applyQuaternion(r);
    assert.ok(up.y > 0.999, `face ${face} points ${up.toArray()}`);
  }
});

test("at the end of the roll every die rests exactly on its spot and face", () => {
  for (let count = 1; count <= 5; count += 1) {
    const end = new RollAnimation({ ...input, diceCount: count }, pilesOf(count)[0]).poseAt(ROLL_DURATION_MS);
    end.dice.forEach((die, i) => {
      assert.ok(die.position.distanceTo(restingSpot(count, i)) < 1e-6, `${count} dice: die ${i} at ${die.position.toArray()}`);
      assert.ok(die.rotation.angleTo(restingRotation(roll, i)) < 1e-6);
      assert.equal(die.lift, 0);
    });
  }
});

test("the cup has left the screen when the dice have landed", () => {
  const end = new RollAnimation(input, pilesOf(5)[0]).poseAt(ROLL_DURATION_MS);
  assert.ok(end.cup && end.cup.position.x > 500);
});

test("the cup covers the dice upside down, and lies on its side when out", () => {
  const covered = scenePose({ ...input, phase: "table", covered: true });
  const mouth = new Vector3(0, 1, 0).applyQuaternion(covered.cup!.rotation);
  assert.ok(mouth.y < -0.999);
  const out = scenePose({ ...input, phase: "out", diceCount: 0 });
  assert.equal(out.dice.length, 0);
  assert.ok(out.cup);
});

// ---- Solid dice: no die passes through another die, the cup or the table ----

/**
 * Dice have rounded corners and edges (radius 8 px or more), so a cube 1 px
 * smaller stands in for them: contact within that is not visible.
 */
const half = (die: DiePose) => HALF_DIE * die.scale - 1;

/** Points on the surface of a die of half-size 1: corners, edges and faces. */
const SURFACE: Vector3[] = [];
for (const x of [-1, -0.5, 0, 0.5, 1])
  for (const y of [-1, -0.5, 0, 0.5, 1])
    for (const z of [-1, -0.5, 0, 0.5, 1])
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) === 1) SURFACE.push(new Vector3(x, y, z));

function surface(die: DiePose): Vector3[] {
  return SURFACE.map((p) => p.clone().multiplyScalar(half(die)).applyQuaternion(die.rotation).add(die.position));
}

function diceOverlap(a: DiePose, b: DiePose): boolean {
  return cubesOverlap(a, b, half(a), half(b));
}

// Cup walls, for every style: the tightest inside and the widest outside.
const cups = Object.values(THEMES).map((theme) => theme.cup);
const along = (y: number) => (y + CUP_HEIGHT / 2) / CUP_HEIGHT;
const innerRadius = (y: number) =>
  Math.min(...cups.map((c) => c.base - CUP_WALL + (c.mouth - c.base) * along(y))) - 0.6;
const outerRadius = (y: number) => Math.max(...cups.map((c) => c.base + (c.mouth - c.base) * along(y)));
const FLOOR = -CUP_HEIGHT / 2 + CUP_FLOOR;

/** Describes how a die sits relative to the cup, or null if it is fine. */
function cupClash(die: DiePose, cup: { position: Vector3; rotation: Quaternion }): string | null {
  const toLocal = cup.rotation.clone().invert();
  let inside = false;
  let besideOrBelow = false;
  for (const point of surface(die)) {
    const p = point.sub(cup.position).applyQuaternion(toLocal);
    const r = Math.hypot(p.x, p.z);
    if (p.y > CUP_HEIGHT / 2) continue; // above the mouth
    if (p.y < -CUP_HEIGHT / 2) {
      besideOrBelow = true;
      continue;
    }
    if (r > outerRadius(p.y)) besideOrBelow = true;
    else if (r < innerRadius(p.y) && p.y > FLOOR) inside = true;
    else return `point in the wall at y=${p.y.toFixed(1)} r=${r.toFixed(1)}`;
  }
  return inside && besideOrBelow ? "die crosses the wall" : null;
}

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

test("dice never touch each other, the cup walls or the table during a roll", () => {
  const random = seeded(7);
  const problems: string[] = [];
  for (let count = 1; count <= 5; count += 1) {
    const piles = pilesOf(count);
    // COLLISION_SAMPLES=100 npm test checks many more rolls.
    for (let sample = 0; sample < Number(process.env.COLLISION_SAMPLES ?? 8); sample += 1) {
      const scene: SceneInput = {
        ...input,
        diceCount: count,
        roll: randomRoll(random),
        previousRoll: randomRoll(random),
        wide: sample % 2 === 1,
        fromTable: sample % 4 < 2,
      };
      const animation = new RollAnimation(scene, piles[sample % piles.length]);
      for (let t = scene.fromTable ? -RETURN_TO_CUP_MS : 0; t <= ROLL_DURATION_MS; t += 4) {
        const pose = animation.poseAt(t);
        const cup = cupPose(scene, t)!;
        pose.dice.forEach((die, i) => {
          const lowest = Math.min(...surface(die).map((p) => p.y));
          if (lowest < -0.01) problems.push(`${count} dice t=${t}: die ${i} sinks into the table (${lowest.toFixed(2)})`);
          const clash = cupClash(die, cup);
          if (clash) problems.push(`${count} dice t=${t}: die ${i} vs cup: ${clash}`);
          for (let j = i + 1; j < pose.dice.length; j += 1) {
            if (diceOverlap(die, pose.dice[j])) problems.push(`${count} dice t=${t}: dice ${i} and ${j} overlap`);
          }
        });
        if (problems.length > 20) break;
      }
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test("covering and uncovering, the cup never touches the dice and the dice never touch each other", () => {
  const random = seeded(11);
  const problems: string[] = [];
  for (let count = 1; count <= 5; count += 1) {
    for (let sample = 0; sample < 40; sample += 1) {
      const scene: SceneInput = { ...input, phase: "table", diceCount: count, roll: randomRoll(random), wide: sample % 2 === 1 };
      for (const covering of [true, false]) {
        for (let t = 0; t <= (covering ? COVER_MS : UNCOVER_MS); t += 4) {
          const pose = coverPose(scene, t, covering);
          pose.dice.forEach((die, i) => {
            const lowest = Math.min(...surface(die).map((p) => p.y));
            if (Math.abs(lowest - 1) > 0.01) problems.push(`${count} dice t=${t}: die ${i} not on the table (${lowest.toFixed(2)})`);
            const clash = cupClash(die, pose.cup!);
            if (clash) problems.push(`${count} dice ${covering ? "cover" : "uncover"} t=${t}: die ${i} vs cup: ${clash}`);
            for (let j = i + 1; j < pose.dice.length; j += 1) {
              if (diceOverlap(die, pose.dice[j])) problems.push(`${count} dice t=${t}: dice ${i} and ${j} overlap`);
            }
          });
          if (problems.length > 20) break;
        }
      }
    }
  }
  assert.deepEqual(problems.slice(0, 20), []);
});

test("covering ends with the cup standing where the covered cup stands", () => {
  const scene: SceneInput = { ...input, phase: "table", covered: true };
  const end = coverPose(scene, COVER_MS, true).cup!;
  const still = scenePose(scene).cup!;
  assert.ok(end.position.distanceTo(still.position) < 1e-6);
  assert.ok(end.rotation.angleTo(still.rotation) < 1e-6);
});

test("the settled piles lie inside the cup, under the hand covering it, without overlapping", () => {
  for (let count = 1; count <= 5; count += 1) {
    for (const pile of pilesOf(count)) {
      const cup = { position: new Vector3(), rotation: new Quaternion() };
      pile.forEach((held, i) => {
        const die = { ...held, lift: 200, scale: CUP_DIE_SCALE };
        assert.equal(cupClash(die, cup), null);
        assert.ok(Math.max(...surface(die).map((p) => p.y)) <= LID_HEIGHT + 0.5);
        for (let j = i + 1; j < pile.length; j += 1) assert.ok(!diceOverlap(die, { ...pile[j], lift: 200, scale: CUP_DIE_SCALE }));
      });
    }
  }
});

test("all dice are inside the cup from the end of their way back until it tips", () => {
  for (let count = 1; count <= 5; count += 1) {
    const scene: SceneInput = { ...input, diceCount: count, previousRoll: roll, fromTable: true };
    const animation = new RollAnimation(scene, pilesOf(count)[3]);
    for (let t = -20; t <= 1200; t += 10) {
      const cup = cupPose(scene, t)!;
      const toLocal = cup.rotation.clone().invert();
      animation.poseAt(t).dice.forEach((die, i) => {
        const p = die.position.clone().sub(cup.position).applyQuaternion(toLocal);
        const inside = Math.hypot(p.x, p.z) < innerRadius(p.y) && p.y > FLOOR && p.y < CUP_HEIGHT;
        assert.ok(inside, `${count} dice t=${t}: die ${i} is not in the cup (${p.toArray().map((v) => v.toFixed(0))})`);
      });
    }
  }
});

test("dice land on the table, not outside it", () => {
  const halfTable = Math.min(...Object.values(THEMES).map((theme) => theme.table.size / 2));
  for (let count = 1; count <= 5; count += 1) {
    const animation = new RollAnimation({ ...input, diceCount: count }, pilesOf(count)[1]);
    for (let t = 0; t <= ROLL_DURATION_MS; t += 4) {
      if (t < 1400) {
        animation.poseAt(t);
        continue;
      }
      for (const die of animation.poseAt(t).dice) {
        if (die.lift > 1) continue; // still in the air
        const edge = Math.max(Math.abs(die.position.x), Math.abs(die.position.z)) + HALF_DIE;
        assert.ok(edge <= halfTable, `${count} dice t=${t}: die touches down at ${die.position.toArray()}`);
      }
    }
  }
});

test("the cup moves over the dice on the table, never over others not yet shown", () => {
  const onTable: GameState = { ...createGame(), phase: "table", roll: { ...roll } };
  const covered = { ...onTable, covered: true };
  assert.deepEqual(nextCover(null, onTable, covered, 7, false), { start: 7, covering: true });
  assert.deepEqual(nextCover(null, covered, onTable, 7, false), { start: 7, covering: false });
  // Shaken in another window of the same player: new dice, already covered. A move under way stops too.
  const others = { ...covered, roll: { ...roll } };
  assert.equal(nextCover(null, onTable, others, 7, false), null);
  assert.equal(nextCover({ start: 0, covering: true }, covered, others, 7, false), null);
});
