import { describe, test } from "node:test";
import assert from "node:assert/strict";
import type { RoomView } from "./protocol.ts";
import { joinRoom, type Room } from "./room.ts";
import { act, back, bid, challenged, drop, lobby, person, revealAll, revealFor, rollOf, shake, table } from "./testRoom.ts";
import { nextVersion, viewFor } from "./view.ts";

const dice = { a: [2, 2, 2], b: [3, 3, 3], c: [4, 4], d: [] };
const playing = table(dice);
const doubt = act(playing, "b", "challenge");
const revealing = act(bid(doubt, "a", 2, 3), "b", "reveal");
const result = revealAll(revealing);
const next = shake(result, "a", [6, 6, 6]);

describe("what each one is told", () => {
  test("in the lobby, only the host knows who is away", () => {
    const room = drop(lobby("a", "b"), "b");
    assert.deepEqual(viewFor(room, "a"), {
      version: 1,
      code: "ABCD",
      name: "Mesa",
      you: "a",
      hostId: "a",
      phase: "lobby",
      players: [
        { id: "a", name: "A", away: false },
        { id: "b", name: "B", away: true },
      ],
      round: 0,
      palifico: false,
      diceCount: 5,
      roll: null,
      sittingOut: false,
      everyoneShook: false,
      waiting: false,
      challenge: null,
      canCorrect: false,
      winner: null,
    } satisfies RoomView);
    assert.deepEqual(viewFor(room, "b").players, [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ]);
  });

  test("your dice, once you shake, and nobody else's", () => {
    const started = shake(act(lobby("a", "b"), "a", { type: "start" }), "b", [1, 2, 3, 4, 5]);
    assert.deepEqual(viewFor(started, "b").roll, rollOf([1, 2, 3, 4, 5]));
    assert.equal(viewFor(started, "a").roll, null);
    assert.equal(viewFor(started, "a").phase, "round");
    assert.equal(viewFor(playing, "c").diceCount, 2);
  });

  test("the host is told who has not shaken, is out, has no dice", () => {
    const room = back(drop(next, "c"), "c");
    assert.deepEqual(viewFor(room, "a").players, [
      { id: "a", name: "A", away: false, state: "shaken" },
      { id: "b", name: "B", away: false, state: "missing" },
      { id: "c", name: "C", away: false, state: "sitting-out" },
      { id: "d", name: "D", away: false, state: "no-dice" },
    ]);
    assert.equal(viewFor(room, "c").sittingOut, true);
    assert.equal(viewFor(room, "d").sittingOut, false);
  });

  test("while the bid is written, who challenged whom and nothing about the others", () => {
    const { challenge, phase } = viewFor(doubt, "c");
    assert.equal(phase, "bid");
    assert.deepEqual(challenge, {
      by: { id: "b", name: "B" },
      against: { id: "a", name: "A" },
      bid: null,
      largestBid: 20,
      hands: [],
      turn: null,
      total: 0,
      loser: null,
    });
  });

  test("the reveal shows whole hands, one at a time, with the count so far", () => {
    assert.deepEqual(viewFor(revealing, "d").challenge, {
      by: { id: "b", name: "B" },
      against: { id: "a", name: "A" },
      bid: { count: 2, face: 3 },
      largestBid: 20,
      hands: [
        { id: "b", name: "B", faces: [3, 3, 3], skipped: false },
        { id: "c", name: "C", faces: null, skipped: false },
        { id: "a", name: "A", faces: null, skipped: false },
      ],
      turn: "c",
      total: 3,
      loser: null,
    });
    assert.equal(viewFor(result, "d").challenge!.loser, "b");
    assert.equal(viewFor(result, "d").challenge!.turn, null);
  });

  test("a dropped connection in the reveal shows only to the host; who left is skipped", () => {
    const started = bid(act(table({ ...dice, d: [5] }), "a", "challenge"), "a", 9, 3);
    const waiting = act(act(drop(started, "c"), "a", "reveal"), "b", "reveal");
    assert.equal(viewFor(waiting, "d").challenge!.turn, "c");
    assert.equal(viewFor(waiting, "a").players[2].away, true);
    assert.ok(!JSON.stringify(viewFor(waiting, "d")).includes("away"));
    assert.equal(viewFor(back(waiting, "c"), "c").sittingOut, false, "back in time to reveal");
    assert.deepEqual(viewFor(revealFor(waiting, "a", "c"), "d").challenge!.hands[2], { id: "c", name: "C", faces: [4, 4], skipped: false });

    const left = viewFor(act(waiting, "a", { type: "remove", playerId: "c" }), "d").challenge!;
    assert.deepEqual([left.turn, left.hands[2]], ["d", { id: "c", name: "C", faces: null, skipped: true }]);
  });

  test("only the host is told that the bid can be corrected, until someone shakes", () => {
    const can = (room: Room) => ["a", "b", "c", "d"].filter((id) => viewFor(room, id).canCorrect);
    assert.deepEqual([can(revealing), can(result), can(next)], [[], ["a"], []]);
  });

  test("the winner's dice, once revealed, are shown to all", () => {
    const over = challenged(table({ a: [2], b: [3, 3], c: [] }), "a", 2, 3);
    assert.deepEqual(viewFor(over, "c").winner, { id: "b", name: "B", diceCount: 2, roll: rollOf([3, 3]) });
    assert.equal(viewFor(result, "c").winner, null);
  });

  test("the dice of a winner who did not reveal are only for them", () => {
    const hidden = { id: "b", name: "B", diceCount: null, roll: null };
    // B has no hand in the round: it went on without them.
    const playing = table({ a: [3], b: [5, 5], c: [3], d: [] });
    const played = challenged({ ...playing, participants: ["a", "c"] }, "a", 1, 3);
    const over = act(played, "c", { type: "leave" });
    assert.deepEqual(viewFor(over, "a").winner, hidden);
    assert.deepEqual(viewFor(over, "d").winner, hidden);
    assert.deepEqual(viewFor(over, "b").winner, { ...hidden, diceCount: 2, roll: rollOf([5, 5]) });
    assert.equal(viewFor(bid(over, "a", 3, 3), "a").winner, null, "a correction brings the match back");

    const alone = act(table({ a: [3], b: [5, 5] }), "a", { type: "leave" });
    assert.equal(viewFor(alone, "b").winner!.diceCount, 2);
    const watched = act(table({ a: [3], b: [5, 5], c: [] }), "a", { type: "leave" });
    assert.deepEqual(viewFor(watched, "c").winner, hidden);
  });

  test("waiting for someone to come back", () => {
    assert.equal(viewFor(drop(playing, "b", "c"), "a").waiting, true);
    assert.equal(viewFor(drop(playing, "b"), "a").waiting, false);
  });
});

describe("the last result, for who has not shaken yet", () => {
  test("stays exactly as it was, with the die that was lost, while others shake", () => {
    assert.deepEqual(viewFor(next, "b"), viewFor(result, "b"));
    assert.equal(viewFor(next, "b").diceCount, 3, "the loser");
    assert.deepEqual(viewFor(next, "c"), viewFor(result, "c"));
    assert.deepEqual(viewFor(shake(next, "c"), "b"), viewFor(result, "b"));
    assert.equal(viewFor(next, "a").phase, "round");
    assert.equal(viewFor(next, "a").challenge, null);
  });

  test("does not tell that the new round is palifico, but the host can no longer correct the bid", () => {
    const lost = challenged(table({ a: [2, 2], b: [3, 3], c: [4, 4] }), "a", 1, 4);
    const palifico = shake(lost, "b");
    assert.equal(palifico.palifico, true);
    assert.deepEqual(viewFor(palifico, "c"), viewFor(lost, "c"));
    assert.deepEqual([viewFor(lost, "a").canCorrect, viewFor(palifico, "a").canCorrect], [true, false]);
  });

  test("then comes the new round, with one die less", () => {
    const shaken = viewFor(shake(next, "b", [5, 5]), "b");
    assert.deepEqual([shaken.phase, shaken.round, shaken.diceCount], ["round", 2, 2]);
  });

  test("stays for who has no dice until everyone shakes", () => {
    assert.deepEqual(viewFor(next, "d"), viewFor(result, "d"));
    const ready = shake(shake(next, "b"), "c");
    assert.equal(viewFor(ready, "d").phase, "round");
    // Who just lost the last die too.
    const out = challenged(table({ a: [2, 2], b: [3], c: [4, 4] }), "b", 1, 4);
    assert.deepEqual(viewFor(shake(out, "a"), "b"), viewFor(out, "b"));
    assert.equal(viewFor(shake(shake(out, "a"), "c"), "b").diceCount, 0);
  });

  test("does not come back for who has no dice when the round stops being ready", () => {
    let room = shake(shake(drop(result, "c"), "a"), "b");
    assert.equal(viewFor(room, "d").phase, "round");
    room = back(drop(room, "b"), "c");
    assert.equal(viewFor(room, "d").phase, "round");
  });

  test("tells who has no dice that the round waits for someone, and nothing else", () => {
    const over = challenged(table({ a: [2, 2], b: [3, 3], c: [] }), "a", 1, 4);
    const waiting = drop(shake(over, "a"), "b");
    // Still the result, with the names and nothing about anyone.
    assert.deepEqual(viewFor(waiting, "c"), { ...viewFor(over, "c"), waiting: true });
    assert.deepEqual(viewFor(waiting, "c").players.map(Object.keys), [["id", "name"], ["id", "name"], ["id", "name"]]);
    assert.equal(viewFor(back(waiting, "b"), "c").waiting, false);
  });

  test("tells nothing of the wait to who has dice and has not shaken", () => {
    const over = challenged(table({ c: [], a: [2, 2], b: [3, 3] }), "a", 1, 4);
    const waiting = drop(shake(over, "b"), "b");
    assert.equal(viewFor(waiting, "c").waiting, true, "the host, without dice");
    assert.deepEqual(viewFor(waiting, "a"), viewFor(over, "a"));
  });

  test("is not for who came back too late for this round", () => {
    const late = back(shake(drop(result, "c"), "a"), "c");
    assert.deepEqual([viewFor(late, "c").phase, viewFor(late, "c").sittingOut], ["round", true]);
  });
});

describe("secrets", () => {
  const more = {
    "nobody shaken": act(lobby("a", "b", "c", "d"), "a", { type: "start" }),
    "some shaken": shake(shake(act(lobby("a", "b", "c", "d"), "a", { type: "start" }), "a"), "b"),
    "someone away": drop(playing, "c"),
    waiting: drop(playing, "b", "c"),
  };
  const phases = { playing, doubt, revealing, result, next, ...more };

  test("a common player is never told who has not shaken, who is away nor how many dice others have", () => {
    for (const [phase, room] of Object.entries(phases)) {
      for (const id of ["b", "c", "d"]) {
        const view = viewFor(room, id);
        for (const player of view.players) assert.deepEqual(Object.keys(player), ["id", "name"], phase);
        for (const hand of view.challenge?.hands ?? []) {
          const shown = room.challenge!.hands.find(({ playerId }) => playerId === hand.id)!.revealed;
          assert.equal(hand.faces !== null, shown, `${phase}: ${hand.id}`);
        }
      }
    }
  });

  test("others shaking or dropping changes nothing for a common player, not even the version", () => {
    const same = (before: Room, after: Room, id: string) => {
      assert.notEqual(after, before);
      const sent = [viewFor(before, id), viewFor(nextVersion(before, after), id)];
      assert.deepEqual(sent[1], sent[0]);
    };
    const { "nobody shaken": none, "some shaken": some } = more;
    same(none, shake(none, "b"), "c");
    same(some, shake(some, "c"), "b");
    same(some, drop(some, "d"), "b");
    same(playing, drop(playing, "b"), "c");
    same(doubt, drop(doubt, "c"), "d");
    const started = bid(doubt, "a", 2, 3);
    same(started, drop(started, "c"), "d");
    same(result, drop(result, "c"), "d");
    same(next, shake(next, "c"), "b");
    same(next, drop(next, "c"), "d");
  });

  test("no hash of a key goes out, and nothing added to a room without being chosen", () => {
    for (const room of Object.values(phases)) {
      const extra = { ...room, extra: 1, players: room.players.map((player) => ({ ...player, extra: 1 })) };
      for (const { id } of room.players) {
        assert.doesNotMatch(JSON.stringify(viewFor(extra, id)), /keyHash|hash-|extra|viewVersion|shookRound/);
      }
    }
  });
});

describe("versions", () => {
  const versions = (room: Room) => room.players.map((player) => player.viewVersion);

  test("the room's goes up with every change; a player's, only with what they see", () => {
    const room = lobby("a", "b", "c");
    const away = nextVersion(room, drop(room, "c"));
    assert.equal(away.version, room.version + 1);
    assert.deepEqual(versions(away).map((version, index) => version - versions(room)[index]), [1, 0, 0]);
  });

  test("whoever comes back to the room after leaving starts above what they had seen", () => {
    const save = (before: Room, after: Room) => nextVersion(before, after);
    let room = lobby("a");
    room = save(room, joinRoom(room, person("b")) as Room);
    for (let tap = 0; tap < 3; tap++) room = save(room, act(room, "a", { type: "reorder", order: room.players.map((player) => player.id).reverse() }));
    const seen = viewFor(room, "b").version;
    room = save(room, act(room, "a", { type: "remove", playerId: "b" }));
    room = save(room, joinRoom(room, { ...person("b"), id: "b2" }) as Room);
    assert.ok(viewFor(room, "b2").version > seen);
  });
});
