import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSavedRoom, parseSavedRoom, saveRoom } from "./savedRoom.ts";

const nothing = { name: "", code: null };

test("missing or broken saves are ignored", () => {
  for (const text of [null, "", "{", "null", "7", '{"version":0,"name":"Ana","code":"K7P4"}']) {
    assert.deepEqual(parseSavedRoom(text), nothing, String(text));
  }
});

test("only what can be trusted comes back", () => {
  const read = (data: object) => parseSavedRoom(JSON.stringify({ version: 1, ...data }));
  assert.deepEqual(read({ name: "Ana", code: "K7P4" }), { name: "Ana", code: "K7P4" });
  for (const code of ["k7p4", "K7P", "K7P40", "OOOO", "../x", 1234, null]) {
    assert.equal(read({ code }).code, null, String(code));
  }
  assert.equal(read({ name: 3 }).name, "");
  assert.equal(read({ name: "a".repeat(40) }).name.length, 12);
});

test("with storage blocked, the room lasts as long as the page", () => {
  // Node has no localStorage to use here, as with a blocked one.
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new Error("blocked");
    },
  });
  assert.deepEqual(loadSavedRoom(), nothing);
  saveRoom({ name: "Ana" });
  saveRoom({ code: "K7P4" });
  assert.deepEqual(loadSavedRoom(), { name: "Ana", code: "K7P4" });
});
