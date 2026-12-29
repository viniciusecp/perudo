// What one person may know of a room. Everything about a room that leaves the
// server is built here, field by field: what is added to a room is not sent
// until it is added here.

import type { ChallengeView, PlayerView, RoomView } from "./protocol.ts";
import {
  countBid,
  everyoneShook,
  isMissing,
  isWaiting,
  largestBid,
  turnToReveal,
  type Player,
  type Room,
} from "./room.ts";

/**
 * Whoever has not shaken for the new round still sees the last result, and
 * nothing tells them that others have. Those without dice, who don't shake,
 * move on when everyone has: the result leaves the room then. Until then they
 * are only told that the round waits for someone to come back.
 */
const seesLastResult = (room: Room, player: Player) =>
  room.phase === "round" && room.challenge !== null && (isMissing(room, player) || player.diceCount === 0);

const isOut = (room: Room, player: Player) => player.diceCount > 0 && !room.participants.includes(player.id);

/** Who has not shaken and who is without connection are only for the host. */
function playerFor(room: Room, player: Player, isHost: boolean): PlayerView {
  const { id, name, away } = player;
  if (!isHost) return { id, name };
  if (room.phase === "lobby") return { id, name, away };
  if (player.diceCount === 0) return { id, name, away, state: "no-dice" };
  if (isMissing(room, player)) return { id, name, away, state: "missing" };
  return { id, name, away, state: isOut(room, player) ? "sitting-out" : "shaken" };
}

function challengeFor(room: Room, phase: RoomView["phase"]): ChallengeView | null {
  const { challenge } = room;
  if (!challenge || phase === "lobby" || phase === "round") return null;
  const { bid, hands } = challenge;
  const nameOf = (id: string) => ({ id, name: hands.find((hand) => hand.playerId === id)!.name });
  const turn = turnToReveal(room);
  const counted = countBid(challenge);
  return {
    by: nameOf(challenge.by),
    against: nameOf(challenge.against),
    bid,
    largestBid: largestBid(room),
    // Before the reveal, the list would only tell who is out of the round.
    hands:
      phase === "bid"
        ? []
        : hands.map(({ playerId, name, faces, revealed }) => ({
            id: playerId,
            name,
            faces: revealed ? faces : null,
            skipped: !revealed && !room.players.some((player) => player.id === playerId),
          })),
    turn: hands[turn]?.playerId ?? null,
    total: counted?.total ?? 0,
    loser: phase === "result" ? (counted?.loserId ?? null) : null,
  };
}

/** Whoever won without revealing keeps their dice to themselves: a correction may bring the match back. */
function winnerFor({ winner, challenge }: Room, viewerId: string): RoomView["winner"] {
  if (!winner) return null;
  const isRevealed = challenge?.hands.some((hand) => hand.playerId === winner.id && hand.revealed);
  if (isRevealed || winner.id === viewerId) return winner;
  return { ...winner, diceCount: null, roll: null };
}

export function viewFor(room: Room, playerId: string): RoomView {
  const player = room.players.find(({ id }) => id === playerId)!;
  const isHost = playerId === room.hostId;
  const last = seesLastResult(room, player) ? room.challenge : null;
  const phase = last ? "result" : room.phase;
  const round = last?.round ?? room.round;
  // The die is gone from the room as soon as the first one shakes.
  const diceCount = player.diceCount + (last && countBid(last)?.loserId === playerId ? 1 : 0);
  return {
    version: player.viewVersion,
    code: room.code,
    name: room.name,
    you: playerId,
    hostId: room.hostId,
    phase,
    players: room.players.map((other) => playerFor(room, other, isHost)),
    round,
    palifico: last?.palifico ?? room.palifico,
    diceCount,
    roll: player.shookRound === round ? player.roll : null,
    sittingOut: ["round", "bid", "reveal"].includes(phase) && isOut(room, player),
    everyoneShook: phase === "result" || everyoneShook(room),
    waiting: isWaiting(room) && (phase === "round" || player.diceCount === 0),
    challenge: challengeFor(room, phase),
    canCorrect: isHost && room.phase === "result" && room.challenge !== null,
    winner: winnerFor(room, playerId),
  };
}

/**
 * The changed room, ready to be saved. Each player has a version of their own,
 * raised only when their view changes: a version shared by all would tell how
 * many have shaken or dropped.
 */
export function nextVersion(before: Room, after: Room): Room {
  const sees = (room: Room, id: string) => JSON.stringify(viewFor(room, id));
  const players = after.players.map((player) => {
    const isNew = !before.players.some(({ id }) => id === player.id);
    if (isNew || sees(before, player.id) === sees(after, player.id)) return player;
    return { ...player, viewVersion: player.viewVersion + 1 };
  });
  return { ...after, version: before.version + 1, players };
}
