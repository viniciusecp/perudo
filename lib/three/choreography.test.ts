import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { HALF_DIE, restingRotation, restingSpot, scenePose, type SceneInput } from "./choreography.ts";
import { ROLL_DURATION_MS } from "../game.ts";

const roll = { faces: [1, 2, 3, 4, 5], spins: [10, -20, 0, 25, -5] };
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
  const end = scenePose({ ...input, time: ROLL_DURATION_MS });
  end.dice.forEach((die, i) => {
    assert.ok(die.position.distanceTo(restingSpot(5, i)) < 1e-6, `die ${i} at ${die.position.toArray()}`);
    assert.ok(die.rotation.angleTo(restingRotation(roll, i)) < 1e-6);
    assert.equal(die.lift, 0);
  });
});

test("the cup has left the screen when the dice have landed", () => {
  const end = scenePose({ ...input, time: ROLL_DURATION_MS });
  assert.ok(end.cup && end.cup.position.x > 500);
});

test("dice never sink into the table while rolling out", () => {
  for (let t = 1400; t <= ROLL_DURATION_MS; t += 10) {
    for (const die of scenePose({ ...input, time: t }).dice) {
      assert.ok(die.position.y >= HALF_DIE - 1e-6, `t=${t} y=${die.position.y}`);
    }
  }
});

test("the cup covers the dice upside down, and lies on its side when out", () => {
  const covered = scenePose({ ...input, phase: "table", covered: true });
  const mouth = new Vector3(0, 1, 0).applyQuaternion(covered.cup!.rotation);
  assert.ok(mouth.y < -0.999);
  const out = scenePose({ ...input, phase: "out", diceCount: 0 });
  assert.equal(out.dice.length, 0);
  assert.ok(out.cup);
});
