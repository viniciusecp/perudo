import { test } from "node:test";
import assert from "node:assert/strict";
import { arrange } from "./seating.ts";

const ids = (order: string[] | null, players = ["a", "b", "c"]) =>
  arrange(players.map((id) => ({ id })), order).map(({ id }) => id);

test("the wanted order is followed", () => {
  assert.deepEqual(ids(["c", "a", "b"]), ["c", "a", "b"]);
  assert.deepEqual(ids(null), ["a", "b", "c"]);
});

test("the room may change under it", () => {
  assert.deepEqual(ids(["c", "a", "b"], ["a", "b", "c", "d", "e"]), ["c", "a", "b", "d", "e"]);
  assert.deepEqual(ids(["c", "a", "b"], ["a", "c"]), ["c", "a"]);
});
