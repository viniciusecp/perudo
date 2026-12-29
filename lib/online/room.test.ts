import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { applyMove, countBid, createRoom, everyoneShook, findPlayer, isWaiting, joinRoom, largestBid, markAway, markBack, parseRoom, turnToReveal, type Room } from "./room.ts";
import { act, back, bid, challenged, diceOf, drop, lobby, person, revealAll, revealFor, rollOf, shake, table } from "./testRoom.ts";

const room = createRoom("ABCD", "Mesa", { id: "a", name: "Ana", keyHash: "hash-a" });
const two = joinRoom(room, { id: "b", name: "José", keyHash: "hash-b" }) as Room;

const ids = (list: Room) => list.players.map((player) => player.id);
const outcome = (list: Room) => countBid(list.challenge!);
/** Whose turn it is to reveal. */
const turn = (list: Room) => list.challenge!.hands[turnToReveal(list)]?.playerId;

describe("the room", () => {
  test("a new room waits in the lobby with its host and the first version", () => {
    assert.equal(room.version, 1);
    assert.equal(room.hostId, "a");
    assert.equal(room.phase, "lobby");
    assert.deepEqual(ids(room), ["a"]);
    assert.equal(room.players[0].diceCount, 5);
  });

  test("joining takes the next seat, and leaves the version to who saves", () => {
    assert.deepEqual(ids(two), ["a", "b"]);
    assert.equal(two.version, 1);
  });

  test("a name is taken whatever its case, the way its accents are written or what does not show", () => {
    for (const name of ["ana", "ANA", "JOSÉ", "Jose\u0301", "An\u200ba", "Ana\ufe0f", "A\u034fna", "Ana\u3164"]) {
      assert.equal(joinRoom(two, { id: "c", name, keyHash: "hash-c" }), "name-taken", name);
    }
  });

  test("a phone that has a place gets it back, without another player", () => {
    assert.equal(joinRoom(two, { id: "c", name: "Outra", keyHash: "hash-b" }), two);
    const returned = joinRoom(markAway(two, ["hash-b"]), { id: "c", name: "Ana", keyHash: "hash-b" }) as Room;
    assert.deepEqual(returned.players, two.players);
  });

  test("nobody comes in during a match, but who is in it returns", () => {
    const playing = act(lobby("a", "b"), "a", { type: "start" });
    assert.equal(joinRoom(playing, person("c")), "match-started");
    assert.equal(joinRoom(playing, person("b")), playing);
    const over = challenged(table({ a: [3], b: [4] }), "a", 1, 4);
    assert.equal(joinRoom(over, person("c")), "match-started");
    assert.deepEqual(ids(joinRoom(act(over, "a", { type: "newGame" }), person("c")) as Room), ["a", "b", "c"]);
  });

  test("away and back change only who is named", () => {
    const away = markAway(two, ["hash-b", "nobody"]);
    assert.equal(findPlayer(away, "hash-b")?.away, true);
    assert.equal(findPlayer(away, "hash-a")?.away, false);
    assert.deepEqual(markBack(away, "hash-b"), two);
  });

  test("a change that changes nothing returns the same room, so nothing is saved", () => {
    assert.equal(markAway(two, []), two);
    assert.equal(markBack(two, "hash-a"), two);
    const away = markAway(two, ["hash-b"]);
    assert.equal(markAway(away, ["hash-b"]), away);
  });

  test("a stored room of another format counts as no room", () => {
    assert.deepEqual(parseRoom(JSON.stringify(two)), two);
    assert.equal(parseRoom(null), null);
    assert.equal(parseRoom(JSON.stringify({ ...two, format: two.format - 1 })), null);
  });
});

describe("the lobby", () => {
  test("the host arranges the table, even if someone came in or left meanwhile", () => {
    const three = lobby("a", "b", "c");
    assert.deepEqual(ids(act(three, "a", { type: "reorder", order: ["c", "a", "b"] })), ["c", "a", "b"]);
    for (const order of [["a", "b"], ["a", "b", "b"], ["a", "b", "x"], ["a", "b", "c", "c"], ["a", "b", "c"]]) {
      assert.equal(act(three, "a", { type: "reorder", order }), three, order.join());
    }
    assert.deepEqual(ids(act(three, "a", { type: "reorder", order: ["c", "x", "b", "a"] })), ["c", "b", "a"], "x left");
    assert.deepEqual(ids(act(three, "a", { type: "reorder", order: ["b", "a"] })), ["b", "a", "c"], "c came in");
  });

  test("only the host arranges, removes, starts, writes the bid, cancels and opens a new game", () => {
    const three = lobby("a", "b", "c");
    assert.equal(act(three, "b", { type: "reorder", order: ["c", "a", "b"] }), three);
    assert.equal(act(three, "b", { type: "remove", playerId: "c" }), three);
    assert.equal(act(three, "b", { type: "start" }), three);
    const doubt = act(table({ a: [1], b: [2] }), "b", "challenge");
    assert.equal(act(doubt, "b", "cancelChallenge"), doubt);
    assert.equal(bid(doubt, "b", 1, 2), doubt);
    const over = revealAll(bid(doubt, "a", 1, 2));
    assert.ok(over.winner);
    assert.equal(act(over, "b", { type: "newGame" }), over);
  });

  test("it takes two to start, each with 5 dice", () => {
    const alone = lobby("a");
    assert.equal(act(alone, "a", { type: "start" }), alone);
    const started = act(lobby("a", "b"), "a", { type: "start" });
    assert.equal(started.phase, "round");
    assert.equal(started.round, 1);
    assert.equal(started.palifico, false);
    assert.deepEqual(diceOf(started), { a: 5, b: 5 });
    assert.equal(act(started, "a", { type: "start" }), started);
  });

  test("the table is not rearranged during a match, and a match is not abandoned for a new one", () => {
    const started = act(lobby("a", "b"), "a", { type: "start" });
    assert.equal(act(started, "a", { type: "reorder", order: ["b", "a"] }), started);
    assert.equal(act(started, "a", { type: "newGame" }), started);
  });
});

describe("a round", () => {
  test("a bid can be challenged once everyone has shaken", () => {
    let playing = act(lobby("a", "b", "c"), "a", { type: "start" });
    playing = shake(shake(playing, "a"), "c");
    assert.equal(everyoneShook(playing), false);
    assert.equal(act(playing, "a", "challenge"), playing);
    playing = shake(playing, "b");
    assert.equal(everyoneShook(playing), true);
    assert.equal(act(playing, "a", "challenge").phase, "bid");
  });

  test("shaking again changes nothing: no better hand", () => {
    const playing = shake(act(lobby("a", "b"), "a", { type: "start" }), "a", [3, 3, 3, 3, 3]);
    assert.equal(shake(playing, "a", [1, 1, 1, 1, 1]), playing);
  });

  test("a tap for another round changes nothing", () => {
    const playing = table({ a: [2, 2], b: [3, 3] });
    assert.equal(applyMove(playing, "a", { type: "challenge", round: 2 }), playing);
    assert.equal(applyMove(playing, "a", { type: "shake", round: 2, roll: rollOf([4]) }), playing);
    const result = challenged(playing, "a", 2, 3);
    assert.equal(applyMove(result, "a", { type: "shake", round: 1, roll: rollOf([4]) }), result);
    assert.equal(applyMove(result, "a", { type: "shake", round: 3, roll: rollOf([4]) }), result);
    const next = shake(result, "b");
    assert.equal(applyMove(next, "a", { type: "setBid", round: 1, bid: { count: 3, face: 3 } }), next);
  });

  test("the challenged bid is from the player before, around the table", () => {
    const playing = table({ a: [2], b: [2], c: [2] });
    for (const [by, against] of [["a", "c"], ["b", "a"], ["c", "b"]]) {
      assert.equal(act(playing, by, "challenge").challenge!.against, against);
    }
  });

  test("the player before skips who has no dice and who is out of the round", () => {
    assert.equal(act(table({ a: [2], b: [], c: [2] }), "c", "challenge").challenge!.against, "a");
    const dropped = drop(table({ a: [2], b: [2], c: [2], d: [2] }), "b", "c");
    const doubt = act(dropped, "d", "challenge");
    assert.equal(doubt.challenge!.against, "a");
    assert.deepEqual(doubt.challenge!.hands.map((hand) => hand.playerId), ["d", "a"]);
  });

  test("of two challenges at once, the first counts", () => {
    const first = act(table({ a: [2], b: [2], c: [2] }), "b", "challenge");
    assert.equal(act(first, "c", "challenge"), first);
  });

  test("who has no dice can't challenge, shake or reveal", () => {
    const playing = table({ a: [2], b: [], c: [2] });
    assert.equal(act(playing, "b", "challenge"), playing);
    assert.equal(shake(playing, "b"), playing);
    const revealing = bid(act(playing, "a", "challenge"), "a", 9, 2);
    assert.equal(act(revealing, "b", "reveal"), revealing);
    const result = challenged(table({ a: [2], b: [], c: [2, 2] }), "a", 9, 2);
    assert.equal(result.winner, null);
    assert.equal(shake(result, "b"), result);
  });

  test("a challenge by mistake is cancelled, and the same round goes on with the same dice", () => {
    const playing = table({ a: [2, 3], b: [4, 5] });
    const cancelled = act(act(playing, "b", "challenge"), "a", "cancelChallenge");
    assert.deepEqual(cancelled, playing);
    assert.equal(act(cancelled, "a", "challenge").challenge!.by, "a");
    const revealing = bid(act(playing, "b", "challenge"), "a", 1, 2);
    assert.equal(act(revealing, "a", "cancelChallenge"), revealing, "too late once the reveal starts");
  });

  test("a bid goes from 1 to 5 for each person in the room, of a number from 1 to 6", () => {
    const doubt = act(table({ a: [2], b: [], c: [2] }), "a", "challenge");
    assert.equal(largestBid(doubt), 15);
    for (const [count, face] of [[0, 2], [16, 2], [1.5, 2], [NaN, 2], [1, 0], [1, 7], [1, 2.5]]) {
      assert.equal(bid(doubt, "a", count, face), doubt, `${count} of ${face}`);
    }
    assert.equal(bid(doubt, "a", 15, 2).phase, "reveal");
    assert.equal(largestBid(act(doubt, "a", { type: "remove", playerId: "c" })), 10);
    const four = act(table({ a: [2], b: [2], c: [2], d: [2] }), "a", "challenge");
    assert.equal(largestBid(act(four, "a", { type: "remove", playerId: "d" })), 20, "who left was in the count");
  });
});

describe("reveal and count", () => {
  test("starts with who challenged, follows the table and ends with who made the bid", () => {
    let revealing = bid(act(table({ a: [2], b: [3], c: [4], d: [5] }), "c", "challenge"), "a", 1, 2);
    const order: string[] = [];
    while (revealing.phase === "reveal") {
      order.push(turn(revealing)!);
      const early = revealing.challenge!.hands.at(-1)!.playerId;
      if (early !== turn(revealing)) assert.equal(act(revealing, early, "reveal"), revealing, "not their turn");
      revealing = act(revealing, turn(revealing)!, "reveal");
    }
    assert.deepEqual(order, ["c", "d", "a", "b"]);
    assert.equal(revealing.phase, "result");
  });

  test("a tap repeated on one's own turn reveals nothing else", () => {
    const revealing = act(bid(act(table({ a: [2], b: [3], c: [4] }), "a", "challenge"), "a", 1, 2), "a", "reveal");
    assert.equal(act(revealing, "a", "reveal"), revealing);
  });

  const hands = { a: [1, 4, 2], b: [4, 4], c: [1, 6, 3] };

  test("1 counts as any number", () => {
    assert.equal(outcome(challenged(table(hands), "a", 5, 4))!.total, 5);
    assert.equal(outcome(challenged(table(hands), "a", 5, 5))!.total, 2);
  });

  test("a bid on 1 counts only 1s", () => {
    assert.equal(outcome(challenged(table(hands), "a", 2, 1))!.total, 2);
    assert.equal(outcome(challenged(table(hands, true), "a", 2, 1))!.total, 2);
  });

  test("in a palifico round 1 is only 1", () => {
    assert.equal(outcome(challenged(table(hands, true), "a", 5, 4))!.total, 3);
  });

  test("a bid that is met, exactly or with more, costs a die to who challenged; missed, to who made it", () => {
    for (const [count, loser] of [[4, "a"], [5, "a"], [6, "c"]] as const) {
      const result = challenged(table(hands), "a", count, 4);
      assert.equal(outcome(result)!.loserId, loser, `${count}`);
      assert.deepEqual(diceOf(result), { a: 3, b: 2, c: 3 }, "the die leaves with the next shake");
      assert.deepEqual(diceOf(shake(result, "b")), { a: 3, b: 2, c: 3, [loser]: 2 });
    }
  });

  test("two players", () => {
    const result = challenged(table({ a: [3, 3], b: [5, 1] }), "b", 3, 3);
    assert.deepEqual(result.challenge!.hands.map((hand) => hand.playerId), ["b", "a"]);
    assert.deepEqual(outcome(result), { total: 3, loserId: "b" });
    assert.deepEqual(diceOf(shake(result, "a")), { a: 2, b: 1 });
  });
});

describe("the next round", () => {
  test("starts with the first shake; the others shake for the same one", () => {
    const result = challenged(table({ a: [2, 2], b: [3, 3], c: [4, 4] }), "a", 1, 4);
    let next = shake(result, "b");
    assert.equal(next.round, 2);
    assert.equal(next.phase, "round");
    assert.ok(next.challenge, "the others still look at the result");
    next = applyMove(next, "a", { type: "shake", round: 2, roll: rollOf([6]) });
    assert.deepEqual(diceOf(next), { a: 1, b: 2, c: 2 }, "only one die leaves");
    assert.equal(everyoneShook(next), false);
    next = shake(next, "c");
    assert.equal(everyoneShook(next), true);
    assert.equal(next.challenge, null);
  });

  test("palifico only in the round right after someone drops to 1 die", () => {
    let playing = challenged(table({ a: [2, 2, 2], b: [3, 3, 3] }), "a", 1, 3);
    const next = (list: Room) => shake(shake(list, "a"), "b", [3, 3, 3]);
    playing = next(playing);
    assert.deepEqual([diceOf(playing).a, playing.palifico], [2, false]);
    playing = next(challenged(playing, "a", 1, 3));
    assert.deepEqual([diceOf(playing).a, playing.palifico], [1, true]);
    // B loses: A stays with 1 die, and it doesn't repeat.
    playing = next(challenged(playing, "a", 9, 3));
    assert.deepEqual([diceOf(playing), playing.palifico], [{ a: 1, b: 2 }, false]);
    // It happens again for someone else.
    playing = next(challenged(playing, "a", 9, 3));
    assert.deepEqual([diceOf(playing), playing.palifico], [{ a: 1, b: 1 }, true]);
  });

  test("dropping to no dice is not palifico", () => {
    const next = shake(challenged(table({ a: [2], b: [3, 3], c: [3, 3] }), "a", 1, 3), "b");
    assert.deepEqual([diceOf(next).a, next.palifico], [0, false]);
    assert.deepEqual(next.participants, ["b", "c"]);
  });
});

describe("correcting the bid", () => {
  const result = challenged(table({ a: [2, 2], b: [3, 3], c: [4, 4] }), "a", 1, 4);

  test("counts again, and may change who loses", () => {
    assert.deepEqual(outcome(result), { total: 2, loserId: "a" });
    const corrected = bid(result, "a", 3, 4);
    assert.deepEqual(outcome(corrected), { total: 2, loserId: "c" });
    assert.equal(corrected.phase, "result");
    assert.deepEqual(diceOf(shake(corrected, "b")), { a: 2, b: 2, c: 1 });
    assert.equal(shake(bid(result, "a", 3, 4), "b").palifico, true);
  });

  test("the same bid, or one that can't be, changes nothing", () => {
    assert.equal(bid(result, "a", 1, 4), result);
    assert.equal(bid(result, "a", 16, 4), result);
  });

  test("ends when someone shakes again", () => {
    const next = shake(result, "b");
    assert.equal(applyMove(next, "a", { type: "setBid", round: 1, bid: { count: 3, face: 4 } }), next);
    assert.equal(bid(next, "a", 3, 4), next);
  });

  test("during the reveal, keeps what was revealed", () => {
    const half = act(bid(act(table({ a: [2], b: [3], c: [4] }), "a", "challenge"), "a", 1, 4), "a", "reveal");
    const corrected = bid(half, "a", 2, 4);
    assert.equal(corrected.phase, "reveal");
    assert.equal(turn(corrected), "b");
    assert.deepEqual(outcome(revealAll(corrected)), { total: 1, loserId: "c" });
  });

  test("may undo the end of the match, and make another one win", () => {
    const over = challenged(table({ a: [2], b: [3, 3] }), "a", 2, 3);
    assert.equal(over.winner!.id, "b");
    const undone = bid(over, "a", 3, 3);
    assert.equal(undone.winner, null);
    assert.deepEqual(diceOf(shake(undone, "a")), { a: 1, b: 1 });
    assert.equal(bid(undone, "a", 2, 3).winner!.id, "b");
    const duel = challenged(table({ a: [2], b: [3] }), "a", 1, 3);
    assert.equal(duel.winner!.id, "b");
    assert.equal(bid(duel, "a", 2, 3).winner!.id, "a");
  });
});

describe("the end", () => {
  const over = challenged(table({ a: [2], b: [3, 3], c: [] }), "a", 2, 3);

  test("the last one with dice wins, and nobody shakes anymore", () => {
    assert.deepEqual(over.winner, { id: "b", name: "B", diceCount: 2, roll: rollOf([3, 3]) });
    for (const id of ["a", "b", "c"]) assert.equal(shake(over, id), over);
  });

  test("a new game goes back to the lobby with the same people in the same order", () => {
    const again = act(over, "a", { type: "newGame" });
    assert.equal(again.phase, "lobby");
    assert.deepEqual(ids(again), ["a", "b", "c"]);
    assert.deepEqual(diceOf(again), { a: 5, b: 5, c: 5 });
    assert.deepEqual([again.round, again.winner, again.challenge], [0, null, null]);
    const started = act(again, "a", { type: "start" });
    assert.equal(started.round, 1);
    assert.equal(everyoneShook(started), false);
  });

  test("who wins because the others left, after losing the round, has one die less", () => {
    const lost = challenged(table({ a: [2, 2, 2], b: [3] }), "a", 1, 3);
    assert.equal(outcome(lost)!.loserId, "a");
    assert.equal(act(lost, "b", { type: "leave" }).winner!.diceCount, 2);
  });

  test("the winner stays the winner after leaving", () => {
    const left = act(over, "b", { type: "leave" });
    assert.equal(left.winner!.id, "b");
    assert.equal(act(left, "c", { type: "leave" }).winner!.id, "b");
    assert.equal(act(left, "a", { type: "newGame" }).phase, "lobby");
  });
});

describe("without connection", () => {
  test("shaking: out of the round, with dice that don't count; back in the next one", () => {
    let playing = drop(table({ a: [2, 2], b: [3, 3], c: [3, 3] }), "b");
    assert.deepEqual(playing.participants, ["a", "c"]);
    playing = back(playing, "b");
    assert.deepEqual(playing.participants, ["a", "c"], "not in this round anymore");
    assert.equal(act(playing, "b", "challenge"), playing);
    const result = challenged(playing, "a", 3, 3);
    assert.equal(outcome(result)!.total, 2);
    const next = shake(result, "a");
    assert.deepEqual(next.participants, ["a", "b", "c"]);
    assert.equal(diceOf(next).b, 2);
  });

  test("the one everybody waited for drops: the round goes on", () => {
    let playing = act(lobby("a", "b", "c"), "a", { type: "start" });
    playing = shake(shake(playing, "a"), "b");
    assert.equal(everyoneShook(drop(playing, "c")), true);
  });

  test("away when the next round starts: not in it", () => {
    const result = drop(challenged(table({ a: [2, 2], b: [3, 3], c: [3, 3] }), "a", 3, 3), "c");
    const next = back(shake(result, "a"), "c");
    assert.deepEqual(next.participants, ["a", "b"]);
    assert.equal(shake(next, "c"), next);
  });

  test("back before the next round starts, even by being the first to shake: in it", () => {
    const result = drop(challenged(table({ a: [2, 2], b: [3, 3], c: [3, 3] }), "a", 3, 3), "c");
    assert.deepEqual(shake(result, "c").participants, ["a", "b", "c"]);
  });

  test("after the challenge: still in the round, and back in time to reveal", () => {
    const doubt = drop(act(table({ a: [2, 2], b: [3, 3], c: [3, 3] }), "a", "challenge"), "c");
    assert.deepEqual([doubt.phase, doubt.participants], ["bid", ["a", "b", "c"]]);
    const result = revealAll(bid(back(doubt, "c"), "a", 3, 3));
    assert.deepEqual([result.phase, outcome(result)], ["result", { total: 4, loserId: "a" }]);
  });

  test("on their turn to reveal, in any round: it waits, and only the host shows their dice", () => {
    const dice: Record<string, number[]>[] = [{ a: [2, 2], b: [3, 3], c: [3, 3] }, { a: [2], c: [3] }];
    for (const each of dice) {
      let waiting = bid(act(table(each), "a", "challenge"), "a", 1, 3);
      while (turn(waiting) !== "c") waiting = act(waiting, turn(waiting)!, "reveal");
      assert.equal(revealFor(waiting, "a", "c"), waiting, "c is connected");
      waiting = drop(waiting, "c");
      assert.deepEqual([waiting.phase, turn(waiting), waiting.winner], ["reveal", "c", null]);
      if (each.b) assert.equal(revealFor(waiting, "b", "c"), waiting, "b is not the host");
      const result = revealFor(waiting, "a", "c");
      assert.deepEqual([result.phase, outcome(result)!.loserId], ["result", "a"]);
      assert.equal(findPlayer(result, "hash-c")!.away, true);
      assert.equal(revealFor(result, "a", "c"), result, "a repeated tap");
    }
  });

  test("the host shows only the dice of whose turn it is", () => {
    const revealing = drop(bid(act(table({ a: [2], b: [3], c: [4] }), "a", "challenge"), "a", 1, 3), "c");
    assert.equal(revealFor(revealing, "a", "c"), revealing);
  });

  test("the host, on their turn to reveal: the next host shows their dice", () => {
    const revealing = drop(bid(act(table({ a: [2], b: [3], c: [4] }), "a", "challenge"), "a", 1, 3), "a");
    assert.deepEqual([revealing.hostId, turn(revealing)], ["b", "a"]);
    assert.equal(turn(revealFor(revealing, "b", "a")), "b");
  });

  test("after revealing: the dice count", () => {
    const revealing = act(bid(act(table({ a: [3, 3], b: [2], c: [3] }), "a", "challenge"), "b", 3, 3), "a", "reveal");
    assert.equal(revealing.phase, "bid", "b is not the host");
    const shown = drop(act(bid(revealing, "a", 3, 3), "a", "reveal"), "a");
    assert.equal(outcome(revealAll(shown))!.total, 3);
  });

  test("everyone but the host, with the reveal going on: the host shows all the dice", () => {
    let revealing = drop(bid(act(table({ a: [3], b: [3], c: [3] }), "b", "challenge"), "a", 3, 3), "b", "c");
    for (const id of ["b", "c", "a"]) revealing = revealFor(revealing, "a", id);
    assert.deepEqual(outcome(revealing), { total: 3, loserId: "b" });
  });

  test("gone from the room before revealing: skipped, but who made the bid may still lose", () => {
    const revealing = bid(act(table({ a: [2, 2], b: [3, 3], c: [3, 3] }), "a", "challenge"), "a", 3, 3);
    const result = revealAll(act(drop(revealing, "c"), "a", { type: "remove", playerId: "c" }));
    assert.deepEqual([result.phase, outcome(result)], ["result", { total: 2, loserId: "c" }]);
  });

  test("fewer than two in the round: it waits, nobody wins, and who returns plays it", () => {
    const waiting = drop(table({ a: [2, 2], b: [3, 3], c: [4, 4] }), "b", "c");
    assert.equal(isWaiting(waiting), true);
    assert.equal(waiting.winner, null);
    assert.equal(act(waiting, "a", "challenge"), waiting);
    const again = back(waiting, "b");
    assert.equal(everyoneShook(again), true, "with the dice already shaken");
    assert.equal(act(again, "b", "challenge").challenge!.against, "a");
  });

  test("someone who was sitting out completes a round left with one", () => {
    const playing = back(drop(table({ a: [2, 2], b: [3, 3], c: [4, 4] }), "c"), "c");
    assert.deepEqual(drop(playing, "b").participants, ["a", "c"]);
    assert.deepEqual(act(playing, "b", { type: "leave" }).participants, ["a", "c"]);
  });

  test("cancelled with only one left: it waits", () => {
    const doubt = drop(act(table({ a: [2], b: [3] }), "a", "challenge"), "b");
    const cancelled = act(doubt, "a", "cancelChallenge");
    assert.equal(isWaiting(cancelled), true);
    assert.equal(everyoneShook(back(cancelled, "b")), true);
  });

  test("the match starts without who is away, or waits when that leaves one", () => {
    const three = act(drop(lobby("a", "b", "c"), "c"), "a", { type: "start" });
    assert.deepEqual(three.participants, ["a", "b"]);
    const waiting = act(drop(lobby("a", "b"), "b"), "a", { type: "start" });
    assert.equal(isWaiting(waiting), true);
    assert.deepEqual(back(waiting, "b").participants, ["a", "b"]);
  });

  test("a tap brings back who was away", () => {
    assert.equal(findPlayer(act(drop(lobby("a", "b"), "b"), "b", { type: "start" }), "hash-b")!.away, false);
  });
});

describe("the host", () => {
  test("leaves: the next in the order takes over, skipping who is away, with or without dice", () => {
    assert.equal(act(lobby("a", "b", "c"), "a", { type: "leave" }).hostId, "b");
    assert.equal(act(drop(lobby("a", "b", "c"), "b"), "a", { type: "leave" }).hostId, "c");
    assert.equal(act(table({ a: [2], b: [], c: [2], d: [2] }), "a", { type: "leave" }).hostId, "b");
    const last = act(lobby("a", "b", "c"), "a", { type: "reorder", order: ["b", "c", "a"] });
    assert.equal(act(last, "a", { type: "leave" }).hostId, "b", "around the table");
    const middle = act(lobby("a", "b", "c"), "a", { type: "reorder", order: ["b", "a", "c"] });
    assert.equal(act(middle, "a", { type: "leave" }).hostId, "c", "the next, not the first");
  });

  test("drops: the next takes over, and the one who returns is a common player", () => {
    for (const playing of [lobby("a", "b", "c"), act(table({ a: [2], b: [3], c: [4] }), "c", "challenge")]) {
      const returned = back(drop(playing, "a"), "a");
      assert.equal(returned.hostId, "b");
      assert.equal(act(returned, "a", { type: "remove", playerId: "c" }), returned);
    }
  });

  test("drops while the bid is written: the new one writes it", () => {
    const doubt = drop(act(table({ a: [2], b: [3], c: [4] }), "c", "challenge"), "a");
    assert.equal(bid(doubt, "b", 1, 3).phase, "reveal");
  });

  test("with everyone away stays the host, until someone else returns", () => {
    const nobody = drop(lobby("a", "b", "c"), "a", "b", "c");
    assert.equal(nobody.hostId, "a");
    assert.equal(back(nobody, "a").hostId, "a");
    assert.equal(back(nobody, "c").hostId, "c");
  });

  test("without dice is still the host", () => {
    const next = shake(challenged(table({ a: [2], b: [3, 3], c: [3, 3] }), "a", 1, 3), "b");
    assert.equal(diceOf(next).a, 0);
    assert.equal(next.hostId, "a");
    assert.equal(act(next, "a", { type: "remove", playerId: "b" }).winner!.id, "c");
  });
});

describe("removing and leaving", () => {
  const playing = table({ a: [2, 2], b: [3, 3], c: [4, 4] });

  test("without waiting the minute, in any phase, and the match goes on", () => {
    const shaken = act(playing, "a", { type: "remove", playerId: "b" });
    assert.equal(act(shaken, "c", "challenge").challenge!.against, "a");
    const doubt = act(act(playing, "a", "challenge"), "a", { type: "remove", playerId: "b" });
    assert.equal(outcome(revealAll(bid(doubt, "a", 1, 3)))!.total, 0);
    const revealing = act(bid(act(playing, "b", "challenge"), "a", 1, 3), "a", { type: "remove", playerId: "b" });
    assert.equal(turn(revealing), "c");
  });

  test("who challenged or made the bid leaves: the round ends the same way, with no die to take", () => {
    const doubt = act(act(playing, "a", "challenge"), "c", { type: "leave" });
    const result = revealAll(bid(doubt, "a", 5, 4));
    assert.deepEqual(outcome(result), { total: 0, loserId: "c" });
    const next = shake(result, "b");
    assert.deepEqual([diceOf(next), next.palifico], [{ a: 2, b: 2 }, false]);
  });

  test("one left with dice wins, in any phase", () => {
    const two = act(playing, "a", { type: "remove", playerId: "b" });
    const doubt = act(two, "a", "challenge");
    const revealing = act(bid(doubt, "a", 1, 2), "a", "reveal");
    const result = act(revealing, "c", "reveal");
    const next = shake(result, "c");
    for (const before of [two, doubt, revealing, result, next, drop(two, "c")]) {
      const over = act(before, "a", { type: "remove", playerId: "c" });
      assert.equal(over.winner?.id, "a", before.phase);
      assert.equal(over.phase, "result");
      assert.equal(shake(over, "a"), over);
      assert.equal(act(over, "a", { type: "newGame" }).phase, "lobby");
    }
    assert.equal(act(two, "a", { type: "leave" }).winner!.id, "c");
  });

  test("the loser of a result leaves: the other one wins, whatever is corrected", () => {
    const duel = act(challenged(table({ a: [2], b: [3, 3] }), "a", 3, 3), "b", { type: "leave" });
    assert.equal(duel.winner!.id, "a");
    assert.equal(bid(duel, "a", 1, 3).winner!.id, "a");
  });

  test("the last to reveal leaves a match of two with one die each: the other wins, without a count", () => {
    const revealing = act(bid(act(table({ a: [2], b: [3] }), "a", "challenge"), "a", 1, 2), "a", "reveal");
    const over = act(revealing, "b", { type: "leave" });
    assert.equal(over.winner!.id, "a");
    assert.equal(over.challenge, null);
  });

  test("nobody removes themselves; leaving is for that", () => {
    assert.equal(act(playing, "a", { type: "remove", playerId: "a" }), playing);
    assert.equal(act(playing, "a", { type: "remove", playerId: "x" }), playing);
  });

  test("everyone left: nobody comes in anymore", () => {
    const empty = act(lobby("a"), "a", { type: "leave" });
    assert.deepEqual(empty.players, []);
    assert.equal(joinRoom(empty, person("b")), "room-not-found");
  });

  test("a stranger does nothing", () => {
    assert.equal(act(playing, "x", "challenge"), playing);
  });
});
