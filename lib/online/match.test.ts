// Plays many matches by chance to the end, with people dropping, returning and
// leaving, and checks at every step that the room makes sense and that nobody
// is told what they shouldn't be.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { MAX_DICE, randomRoll } from "../game.ts";
import type { PlayerAction, RoomView } from "./protocol.ts";
import { applyMove, countBid, everyoneShook, isMissing, isWaiting, turnToReveal, type Room } from "./room.ts";
import { back, drop, lobby } from "./testRoom.ts";
import { nextVersion, viewFor } from "./view.ts";

/** The same chance for the same seed, so that a failure can be repeated (mulberry32). */
function chance(seed: number) {
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (limit: number) => Math.floor(random() * limit);
  return { random, below, pick: <T>(list: readonly T[]): T => list[below(list.length)] };
}
type Chance = ReturnType<typeof chance>;

const LEAVING = 0.01;

/** What someone does looking only at their phone; null when there is nothing to do but wait. */
function decide(view: RoomView, { random, below }: Chance): PlayerAction | null {
  const { phase, round, challenge, you } = view;
  const isHost = you === view.hostId;
  if (phase === "lobby") return isHost ? { type: "start" } : null;
  if (view.winner) return isHost && view.canCorrect && random() < 0.3 ? correction(view, below) : null;
  if (phase === "result") {
    if (view.canCorrect && random() < 0.2) return correction(view, below);
    return view.diceCount > (challenge!.loser === you ? 1 : 0) ? { type: "shake", round: round + 1 } : null;
  }
  if (phase === "reveal") {
    const turn = view.players.find(({ id }) => id === challenge!.turn)!;
    return turn.id === you || turn.away ? { type: "reveal", round, playerId: turn.id } : null;
  }
  if (phase === "bid") {
    if (!isHost) return null;
    if (random() < 0.1) return { type: "cancelChallenge", round };
    return { type: "setBid", round, bid: { count: 1 + below(challenge!.largestBid), face: 1 + below(6) } };
  }
  if (view.sittingOut || !view.diceCount) return null;
  if (!view.roll) return { type: "shake", round };
  return view.everyoneShook ? { type: "challenge", round } : null;
}

const correction = ({ round, challenge }: RoomView, below: Chance["below"]): PlayerAction => ({
  type: "setBid",
  round,
  bid: { count: 1 + below(challenge!.largestBid), face: 1 + below(6) },
});

/** Anything at all, allowed or not, for now or for another round. */
function anything(room: Room, { below, pick }: Chance): PlayerAction {
  const round = room.round + below(3) - 1;
  const playerId = pick(room.players).id;
  return pick<PlayerAction>([
    { type: "start" },
    { type: "shake", round },
    { type: "challenge", round },
    { type: "cancelChallenge", round },
    { type: "setBid", round, bid: { count: below(30), face: below(8) } },
    { type: "reveal", round, playerId },
    { type: "reorder", order: room.players.map(({ id }) => id).reverse() },
    ...(below(10) ? [] : [{ type: "remove", playerId } as const]),
  ]);
}

/** JSON has no -0. */
const roll = (random: () => number) => {
  const { faces, spins } = randomRoll(random);
  return { faces, spins: spins.map((spin) => spin + 0) };
};

const perform = (room: Room, id: string, action: PlayerAction, { random }: Chance) =>
  applyMove(room, id, action.type === "shake" ? { ...action, roll: roll(random) } : action);

/** What must be true of a room at any time. */
function check(room: Room) {
  const { phase, players, participants, challenge, winner } = room;
  assert.deepEqual(JSON.parse(JSON.stringify(room)), room, "it survives being stored");
  const host = players.find(({ id }) => id === room.hostId);
  assert.ok(host, "there is a host");
  assert.ok(!host.away || players.every(({ away }) => away), "the host is connected if anyone is");
  assert.ok(players.every(({ diceCount }) => diceCount >= 0 && diceCount <= MAX_DICE));
  if (phase === "lobby") return;

  const able = players.filter(({ away, diceCount }) => !away && diceCount > 0).map(({ id }) => id);
  const canPlay = phase === "round" ? able : players.filter(({ diceCount }) => diceCount > 0).map(({ id }) => id);
  assert.deepEqual(participants, canPlay.filter((id) => participants.includes(id)), "with dice, in order, connected while shaking");
  if (isWaiting(room)) assert.deepEqual(participants, able, "it waits only when nobody else is here");
  assert.equal(turnToReveal(room) >= 0, phase === "reveal", "someone to reveal while the reveal goes on");
  if (phase === "bid") assert.ok(challenge && !challenge.bid);
  if (phase === "round") assert.ok(!challenge || challenge.round === room.round - 1);
  if (phase === "bid" || phase === "reveal") assert.equal(challenge!.round, room.round);

  if (phase !== "result") {
    assert.equal(winner, null);
    assert.ok(players.filter(({ diceCount }) => diceCount > 0).length >= 2, "two or more still play");
    return;
  }
  const loser = challenge && countBid(challenge)!.loserId;
  const left = players.filter(({ id, diceCount }) => diceCount > (id === loser ? 1 : 0));
  assert.equal(winner !== null, left.length < 2, "there is a winner when one is left");
  if (left.length === 1) assert.equal(winner!.id, left[0].id);
}

/** The same room but for what `viewer` must not know: they have to see the same. */
function disguise(room: Room, viewer: string, { random, below }: Chance): Room {
  const randomFaces = () => randomRoll(random).faces;
  const players = room.players.map((player) =>
    player.id === viewer || !player.diceCount
      ? player
      : { ...player, diceCount: 1 + below(MAX_DICE), roll: player.roll && randomRoll(random) },
  );
  const hands = room.challenge?.hands.map((hand) =>
    hand.revealed ? hand : { ...hand, faces: randomFaces().slice(0, 1 + below(MAX_DICE)) },
  );
  const other: Room = { ...room, players, challenge: room.challenge && { ...room.challenge, hands: hands! } };
  const { winner } = room;
  if (winner && winner.id !== viewer && !hands?.some((hand) => hand.playerId === winner.id && hand.revealed)) {
    other.winner = { ...winner, diceCount: 1 + below(MAX_DICE), roll: randomRoll(random) };
  }
  if (viewer === room.hostId) return other;

  // Who is without connection, and who has not shaken as long as someone hasn't.
  other.players = players.map((player) =>
    player.id === viewer
      ? player
      : { ...player, away: random() < 0.5, shookRound: random() < 0.5 && room.phase === "round" ? room.round - 1 : room.round },
  );
  if (room.phase === "round" && !isWaiting(room)) {
    const kept = room.participants.filter((id) => id === viewer || random() < 0.7);
    if (kept.length >= 2) other.participants = kept;
  }
  if (room.phase === "bid" || (room.phase === "round" && everyoneShook(room) !== everyoneShook(other))) {
    other.players = other.players.map((player, index) => ({ ...player, shookRound: room.players[index].shookRound }));
    other.participants = room.participants;
  }
  return other;
}

function play(seed: number, playerCount: number) {
  const luck = chance(seed);
  const { random, pick } = luck;
  const ids = Array.from({ length: playerCount }, (_, index) => `p${index}`);
  let room = lobby(...ids);
  /** What each phone shows. */
  const phones = new Map(ids.map((id) => [id, viewFor(room, id)]));
  const seen = { waiting: 0, corrected: 0, rounds: 0 };

  const save = (next: Room) => {
    if (next === room) return;
    const before = room;
    room = nextVersion(before, next);
    check(room);

    const total = (list: Room) => list.players.reduce((sum, player) => sum + player.diceCount, 0);
    const lost = total({ ...before, players: before.players.filter(({ id }) => room.players.some((p) => p.id === id)) }) - total(room);
    if (before.phase !== "lobby" && room.phase !== "lobby") assert.ok(lost === 0 || (lost === 1 && room.round === before.round + 1), "one die at a time");

    for (const { id } of room.players) {
      const view = viewFor(room, id);
      const phone = phones.get(id)!;
      // A phone ignores a view that is not newer: it must not miss anything.
      if (view.version > phone.version) phones.set(id, view);
      else assert.deepEqual(view, phone);
      assert.deepEqual(viewFor(disguise(room, id, luck), id), view, `${id} knows too much`);
    }
    if (isWaiting(room)) seen.waiting++;
    if (before.phase === "result" && room.phase === "result" && before.challenge?.bid !== room.challenge?.bid) seen.corrected++;
  };

  const step = (stormy: boolean) => {
    const player = pick(room.players);
    const event = stormy ? random() : 1;
    if (event < 0.06) return save(drop(room, player.id));
    if (event < 0.14) return save(back(room, player.id));
    if (event < 0.14 + LEAVING && room.players.length > 1) return save(applyMove(room, player.id, { type: "leave" }));
    if (event < 0.25) return save(perform(room, player.id, anything(room, luck), luck));
    if (player.away) return;
    const action = decide(phones.get(player.id)!, luck);
    if (action) save(perform(room, player.id, action, luck));
  };

  const storm = 50 + luck.below(400);
  for (let index = 0; index < storm; index++) step(true);
  // The connection is good again: from any point, the match gets to its end.
  for (const { id } of room.players) save(back(room, id));
  if (room.players.length < 2) return seen;
  for (let steps = 0; !room.winner; steps++) {
    assert.ok(steps < 5000 * playerCount, `stuck in ${room.phase}, round ${room.round}`);
    step(false);
  }
  seen.rounds = room.round;

  const winners = new Set(room.players.map(({ id }) => viewFor(room, id).winner?.id));
  assert.deepEqual([...winners], [room.winner!.id], "everyone sees the same winner");
  save(applyMove(room, room.hostId, { type: "newGame" }));
  assert.equal(room.phase, "lobby");
  assert.ok(room.players.every((player) => player.diceCount === MAX_DICE && !isMissing(room, player)));
  return seen;
}

describe("matches played by chance", () => {
  for (const playerCount of [2, 3, 5, 8]) {
    test(`with ${playerCount} players`, () => {
      const total = { waiting: 0, corrected: 0, rounds: 0 };
      for (let seed = 1; seed <= 40; seed++) {
        try {
          const seen = play(seed * 1000 + playerCount, playerCount);
          for (const key of ["waiting", "corrected", "rounds"] as const) total[key] += seen[key];
        } catch (error) {
          throw new Error(`Seed ${seed} with ${playerCount} players`, { cause: error });
        }
      }
      // Otherwise the test proves less than it seems.
      for (const [what, times] of Object.entries(total)) assert.ok(times > 20, `${what}: only ${times}`);
    });
  }
});
