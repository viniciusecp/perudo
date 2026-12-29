import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanCode, cleanName, MAX_BODY_BYTES, parseAction, readBody } from "./input.ts";

const post = (body?: string, type = "application/json") =>
  new Request("http://localhost/", { method: "POST", body, headers: { "content-type": type } });

test("a body is a JSON object or nothing", async () => {
  assert.deepEqual(await readBody(post('{"a":1}')), { a: 1 });
  for (const body of [undefined, "", "{broken", "null", "1", '"text"', "[1]"]) {
    assert.equal(await readBody(post(body)), null, String(body));
  }
});

test("a body that does not say it is JSON is refused, as a form on another site sends it", async () => {
  assert.deepEqual(await readBody(post("{}", "Application/JSON; charset=utf-8")), {});
  for (const type of ["text/plain", "text/plain; application/json", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", ""]) {
    assert.equal(await readBody(post("{}", type)), null, type);
  }
});

test("a body that is too long is not read", async () => {
  assert.equal(await readBody(post(JSON.stringify({ a: "x".repeat(MAX_BODY_BYTES) }))), null);
});

test("a name loses the spaces around it and must fit and show something", () => {
  assert.equal(cleanName("  Ana  ", 12), "Ana");
  assert.equal(cleanName("Jose\u0301", 12), "José");
  assert.equal(cleanName("x".repeat(12), 12), "x".repeat(12));
  assert.equal(cleanName("🎲", 12), "🎲");
  for (const value of ["", "   ", "x".repeat(13), "a\nb", "a\u0000", "a\ud800", "\udc00", "\u200b", "\u3164", "Ana\u202e", "\u2066Ana", 7, null, undefined, {}]) {
    assert.equal(cleanName(value, 12), null, JSON.stringify(value));
  }
});

test("a code is read in capitals, and has only the letters that can't be mistaken", () => {
  assert.equal(cleanCode("ab2z"), "AB2Z");
  for (const code of ["", "ABC", "ABCDE", "AB0D", "ABOD", "AB1D", "ABID", "ABLD", "A:CD", "AB*D"]) {
    assert.equal(cleanCode(code), null, code);
  }
});

test("an action has its type and exactly what goes with it", () => {
  const playerId = "abcd-_12";
  const order = ["abcd-_12", "ABCDEFGH"];
  const actions = [
    { type: "start" },
    { type: "newGame" },
    { type: "leave" },
    { type: "reorder", order },
    { type: "remove", playerId },
    { type: "shake", round: 1 },
    { type: "challenge", round: 2 },
    { type: "cancelChallenge", round: 3 },
    { type: "setBid", round: 4, bid: { count: 5, face: 6 } },
    { type: "reveal", round: 5, playerId },
  ];
  // What the phone can't decide, as its own dice, is left out.
  for (const action of actions) assert.deepEqual(parseAction({ ...action, roll: { faces: [1, 1, 1, 1, 1] }, by: "x" }), action);
});

test("a broken action is refused", () => {
  const playerId = "abcd-_12";
  const broken = [
    null,
    {},
    { type: 1 },
    { type: "count" },
    { type: "toString" },
    { type: "reorder" },
    { type: "reorder", order: "abcd-_12" },
    { type: "reorder", order: ["abcd-_12", 1] },
    { type: "remove" },
    { type: "remove", playerId: "../abcde" },
    ...[undefined, 0, -1, 1.5, "1", null, 2 ** 60].map((round) => ({ type: "shake", round })),
    { type: "reveal", round: 1 },
    { type: "reveal", playerId },
    ...[undefined, null, 3, {}, { count: 1 }, { count: "1", face: 2 }, { count: 1.5, face: 2 }].map((bid) => ({ type: "setBid", round: 1, bid })),
  ];
  for (const body of broken) assert.equal(parseAction(body), null, JSON.stringify(body));
});
