import { test } from "node:test";
import assert from "node:assert/strict";
import { ASK_MS, createTable, diceLeft, foundFaces, resultKey, sceneOf, screenOf, shakeRound, tableReducer, type TableState } from "./table.ts";
import { act, bid, challenged, revealAll, shake, table } from "./testRoom.ts";
import { viewFor } from "./view.ts";
import type { Room } from "./room.ts";

const DICE = { a: [2, 2, 3, 4, 5], b: [3, 3, 4, 6, 6], c: [5, 5, 5, 6, 1] };

/** The phone of `id` takes in the room as it is now. */
function see(state: TableState, room: Room, id: string, reducedMotion = false, time = 0): TableState {
  return tableReducer(state, { type: "view", view: viewFor(room, id), now: 1000, time, reducedMotion });
}

const asked = (state: TableState, round: number, time = 0) => tableReducer(state, { type: "asked", round, time });
const cover = (state: TableState) => tableReducer(state, { type: "cover" });
const finish = (state: TableState) => tableReducer(state, { type: "rollFinished" });

/** Round 1 started and nobody has shaken. */
function started() {
  const room = table(DICE);
  return { ...room, players: room.players.map((player) => ({ ...player, shookRound: 0, roll: null })) };
}

test("before shaking there is a shut cup with your dice", () => {
  const { game } = see(createTable(), started(), "b");
  assert.equal(game.phase, "ready");
  assert.equal(game.diceCount, 5);
});

test("the dice this phone asked for are shaken onto the table", () => {
  let state = see(createTable(), started(), "b");
  state = see(asked(state, 1), shake(started(), "b", DICE.b), "b");
  assert.equal(state.game.phase, "rolling");
  assert.equal(state.game.rollStartedAt, 1000);
  assert.equal(state.game.covered, false);
  assert.equal(state.game.fromTable, false);
  assert.deepEqual(state.game.roll.faces, DICE.b);
  assert.equal(finish(state).game.phase, "table");
});

test("asking changes nothing until the dice arrive, and a failed tap asks for nothing", () => {
  const before = see(createTable(), started(), "b");
  const waiting = asked(before, 1);
  assert.equal(waiting.game, before.game);
  assert.equal(see(waiting, started(), "b").asked?.round, 1);
  const refused = tableReducer(waiting, { type: "refused" });
  assert.equal(see(refused, shake(started(), "b", DICE.b), "b").game.covered, true);
});

test("the dice asked for are shown only for a few seconds after the tap", () => {
  const room = shake(started(), "b", DICE.b);
  const waiting = asked(see(createTable(), started(), "b"), 1, 50_000);

  const soon = see(waiting, room, "b", false, 50_000 + ASK_MS - 1);
  assert.equal(soon.game.phase, "rolling");
  assert.equal(soon.game.covered, false);

  const late = see(waiting, room, "b", false, 50_000 + ASK_MS);
  assert.equal(late.game.phase, "table");
  assert.equal(late.game.covered, true);
  assert.equal(late.game.rollStartedAt, 0);

  // A clock set back says nothing about how long it has been.
  assert.equal(see(waiting, room, "b", false, 49_000).game.covered, true);
  // Once too late, the tap is forgotten.
  assert.equal(see(waiting, started(), "b", false, 50_000 + ASK_MS).asked, null);
});

test("without motion the dice are just there", () => {
  const state = see(asked(createTable(), 1), shake(started(), "b", DICE.b), "b", true);
  assert.equal(state.game.phase, "table");
  assert.equal(state.game.covered, false);
});

test("dice this phone didn't ask for lie still and covered", () => {
  const { game } = see(createTable(), table(DICE), "b");
  assert.equal(game.phase, "table");
  assert.equal(game.covered, true);
  assert.equal(game.rollStartedAt, 0);
});

test("the same dice again neither shake nor uncover", () => {
  const room = table(DICE);
  const rolling = see(asked(createTable(), 1), room, "b");
  assert.equal(see(rolling, room, "b").game.phase, "rolling");
  const covered = cover(finish(rolling));
  assert.equal(see(covered, room, "b").game.covered, true);
  const uncovered = tableReducer(see(createTable(), room, "b"), { type: "uncover" });
  assert.equal(see(uncovered, room, "b").game.covered, false);
});

test("a challenge cuts the animation short", () => {
  const rolling = see(asked(createTable(), 1), table(DICE), "c");
  const state = see(rolling, act(table(DICE), "b", "challenge"), "c");
  assert.equal(state.game.phase, "table");
});

test("covered dice stay covered through a challenge and after it is cancelled", () => {
  const room = table(DICE);
  const covered = cover(finish(see(asked(createTable(), 1), room, "c")));
  const challenge = act(room, "b", "challenge");
  const during = see(covered, challenge, "c");
  assert.equal(during.game.covered, true);
  assert.equal(see(during, act(challenge, "a", "cancelChallenge"), "c").game.covered, true);
});

test("the host writes the bid; the others wait at the table", () => {
  const room = act(table(DICE), "b", "challenge");
  assert.equal(screenOf(viewFor(room, "a"), createTable(), false), "bid");
  assert.equal(screenOf(viewFor(room, "b"), createTable(), false), "cup");
  assert.equal(screenOf(viewFor(bid(room, "a", 3, 5), "c"), createTable(), false), "reveal");
});

test("a die is gone at the result, and the next shake leaves from the table", () => {
  // Eight dice 3 were bid and there are four: "a" bid and loses.
  const room = challenged(table(DICE), "b", 8, 3);
  const view = viewFor(room, "a");
  assert.equal(view.challenge!.loser, "a");
  assert.equal(diceLeft(view), 4);
  assert.equal(diceLeft(viewFor(room, "b")), 5);
  assert.equal(shakeRound(view), 2);

  let state = see(see(createTable(), table(DICE), "a"), room, "a");
  assert.equal(state.game.diceCount, 4);
  const next = shake(room, "a", [6, 6, 6, 6]);
  state = see(asked(state, 2), next, "a");
  assert.equal(state.game.phase, "rolling");
  assert.equal(state.game.fromTable, true);
  assert.deepEqual(state.game.previousRoll!.faces, DICE.a);
  assert.equal(state.game.diceCount, 4);
});

test("a phone that missed a round shows the newest dice, covered", () => {
  const first = finish(see(asked(createTable(), 1), table(DICE), "a"));
  let room = challenged(table(DICE), "b", 8, 3);
  room = shake(shake(shake(room, "a", [1, 1, 1, 1]), "b"), "c");
  const state = see(first, room, "a");
  assert.equal(state.hand, 2);
  assert.equal(state.game.phase, "table");
  assert.equal(state.game.covered, true);
});

test("a result left behind comes back when the bid is corrected", () => {
  const room = challenged(table(DICE), "b", 8, 3);
  const view = viewFor(room, "a");
  let state = see(createTable(), room, "a");
  assert.equal(screenOf(view, state, false), "reveal");
  state = tableReducer(state, { type: "seen", result: resultKey(view) });
  assert.equal(screenOf(view, see(state, room, "a"), false), "cup");

  const corrected = bid(room, "a", 2, 3);
  state = see(state, corrected, "a");
  assert.equal(screenOf(viewFor(corrected, "a"), state, false), "reveal");
  assert.equal(state.game.diceCount, 5);
  // Even back to the bid already seen: it is a result to be read again.
  assert.equal(screenOf(view, see(state, room, "a"), false), "reveal");
});

test("the host corrects only while the server lets them", () => {
  const room = challenged(table(DICE), "b", 8, 3);
  assert.equal(screenOf(viewFor(room, "a"), createTable(), true), "bid");
  assert.notEqual(screenOf(viewFor(shake(room, "c"), "a"), createTable(), true), "bid");
});

test("revealed dice that count, in the order revealed", () => {
  const room = bid(act(table(DICE), "b", "challenge"), "a", 9, 5);
  assert.deepEqual(foundFaces(viewFor(room, "a")), []);
  assert.deepEqual(foundFaces(viewFor(act(room, "b", "reveal"), "a")), []);
  // From the challenger on: c has three 5 and a 1, then a has one 5.
  assert.deepEqual(foundFaces(viewFor(revealAll(room), "a")), [5, 5, 5, 1, 5]);
  const palifico = bid(act(table(DICE, true), "b", "challenge"), "a", 9, 5);
  assert.deepEqual(foundFaces(viewFor(revealAll(palifico), "a")), [5, 5, 5, 5]);
});

test("the winner's dice are on the table only for those who may see them", () => {
  const start = table({ a: [2, 2], b: [3] });
  const room = challenged(start, "b", 1, 2);
  const view = viewFor(room, "b");
  assert.equal(view.winner!.id, "a");
  assert.equal(diceLeft(view), 0);
  const state = see(see(createTable(), start, "b"), room, "b");
  assert.equal(screenOf(view, state, false), "reveal");
  assert.equal(screenOf(view, tableReducer(state, { type: "seen", result: resultKey(view) }), false), "winner");
  const shown = sceneOf(view, state);
  assert.equal(shown.phase, "table");
  assert.equal(shown.diceCount, 2);

  // Without a reveal of theirs, a shut cup.
  const hidden = { ...view, winner: { id: "a", name: "A", diceCount: null, roll: null } };
  assert.equal(sceneOf(hidden, state).phase, "ready");
});

test("without dice there is nothing on the table", () => {
  const room = challenged(table({ a: [2, 2], b: [3], c: [4] }), "c", 1, 3);
  const view = viewFor(room, "c");
  assert.equal(view.challenge!.loser, "c");
  assert.equal(sceneOf(view, see(createTable(), room, "c")).phase, "out");
});

test("out of the round, the cup stays shut", () => {
  const room = { ...started(), participants: ["a", "b"] };
  const view = viewFor(room, "c");
  assert.equal(view.sittingOut, true);
  assert.equal(sceneOf(view, see(createTable(), room, "c")).phase, "ready");
});

test("back in the lobby nothing is left of the match", () => {
  const room = challenged(table({ a: [2, 2], b: [3] }), "b", 1, 2);
  const state = see(createTable(), room, "a");
  const after = see(state, act(room, "a", { type: "newGame" }), "a");
  assert.deepEqual(after.game, createTable().game);
  assert.equal(after.hand, 0);
});
