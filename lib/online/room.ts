// The state of a room and the rules of the online game. Pure: no clock, chance
// or network. What a phone may know of it is decided in view.ts.

import { isPalifico, MAX_DICE, type DiceRoll } from "../game.ts";
import type { Bid, PlayerAction } from "./protocol.ts";
import { arrange } from "./seating.ts";

/** Change it when the stored shape changes: rooms of another format count as closed. */
export const ROOM_FORMAT = 2;

const MIN_PLAYERS = 2;

export interface Player {
  id: string;
  name: string;
  /** SHA-256 of the secret in the phone's cookie. It never leaves the server. */
  keyHash: string;
  /** Without connection. */
  away: boolean;
  diceCount: number;
  /** The last roll. Only the first `diceCount` faces are dice. */
  roll: DiceRoll | null;
  /** The round of the last roll; 0 before the first one. */
  shookRound: number;
  /** Raised only by what this player can see: see `nextVersion` in view.ts. */
  viewVersion: number;
}

/** The dice someone had when the bid was challenged. */
export interface Hand {
  playerId: string;
  /** Kept here because the player may leave the room before the round ends. */
  name: string;
  faces: number[];
  revealed: boolean;
}

export interface Challenge {
  round: number;
  palifico: boolean;
  /** Who challenged. */
  by: string;
  /** Who made the bid. */
  against: string;
  bid: Bid | null;
  /** In reveal order: starts with who challenged, ends with who made the bid. */
  hands: Hand[];
}

export interface Winner {
  id: string;
  name: string;
  diceCount: number;
  roll: DiceRoll | null;
}

/**
 * - lobby: waiting for the host to start.
 * - round: shaking and bidding.
 * - bid: someone challenged; the host writes down the bid.
 * - reveal: the dice are shown, one player at a time.
 * - result: the round, or the match, is over. The loser's die leaves with the
 *   first shake of the next round, so until then the bid can be corrected.
 */
export type Phase = "lobby" | "round" | "bid" | "reveal" | "result";

export interface Room {
  format: typeof ROOM_FORMAT;
  /** Whoever saves a change raises it; the functions here leave it alone. */
  version: number;
  code: string;
  name: string;
  hostId: string;
  phase: Phase;
  /** In seating order. */
  players: Player[];
  /** 0 in the lobby. */
  round: number;
  palifico: boolean;
  /**
   * Who is in this round, in seating order. Whoever loses the connection while
   * the dice are shaken leaves it; after the challenge, their dice still count.
   */
  participants: string[];
  /** Stays after the result until everyone shakes, for those who still look at it. */
  challenge: Challenge | null;
  /** The match is over. A correction may still undo it. */
  winner: Winner | null;
}

export type NewPlayer = Pick<Player, "id" | "name" | "keyHash">;

/** An action with the chance it needs. */
export type RoomMove = Exclude<PlayerAction, { type: "shake" }> | { type: "shake"; round: number; roll: DiceRoll };

// Every function returns the room it was given when nothing changes, so that nothing is saved.

const seat = ({ id, name, keyHash }: NewPlayer, viewVersion: number): Player => ({
  id,
  name,
  keyHash,
  away: false,
  diceCount: MAX_DICE,
  roll: null,
  shookRound: 0,
  viewVersion,
});

const noMatch = (): Pick<Room, "phase" | "round" | "palifico" | "participants" | "challenge" | "winner"> => ({
  phase: "lobby",
  round: 0,
  palifico: false,
  participants: [],
  challenge: null,
  winner: null,
});

export function createRoom(code: string, name: string, host: NewPlayer): Room {
  const players = [seat(host, 1)];
  return { format: ROOM_FORMAT, version: 1, code, name, hostId: host.id, players, ...noMatch() };
}

export function findPlayer(room: Room, keyHash: string | null): Player | undefined {
  return room.players.find((player) => player.keyHash === keyHash);
}

/** Characters that don't show. */
export const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/** Names that look the same are the same. */
const comparable = (name: string) => name.replace(INVISIBLE, "").normalize("NFC").toLocaleLowerCase("pt-BR");

/** A phone that already has a place gets that one back, whatever name it gives. */
export function joinRoom(room: Room, newcomer: NewPlayer): Room | "room-not-found" | "match-started" | "name-taken" {
  if (findPlayer(room, newcomer.keyHash)) return markBack(room, newcomer.keyHash);
  // Everyone left: there is no one to be the host.
  if (!room.players.length) return "room-not-found";
  if (room.phase !== "lobby") return "match-started";
  if (room.players.some((player) => comparable(player.name) === comparable(newcomer.name))) return "name-taken";
  // Above any version this phone has seen here, in case it left and came back.
  return settle(room, { players: [...room.players, seat(newcomer, room.version + 1)] });
}

// ---- Questions about a room ----

const hasDice = (player: Player) => player.diceCount > 0;

/** Who can take part in a round. */
const ableToPlay = (players: readonly Player[]) =>
  players.filter((player) => hasDice(player) && !player.away).map((player) => player.id);

/** The round has too few people because of dropped connections: it waits for one to come back. */
export const isWaiting = (room: Room) => room.phase === "round" && room.participants.length < MIN_PLAYERS;

export const isMissing = (room: Room, player: Player) =>
  room.participants.includes(player.id) && player.shookRound !== room.round;

/** Everyone in the round has dice on the table, so a bid can be challenged. */
export const everyoneShook = (room: Room) =>
  room.phase !== "lobby" && !isWaiting(room) && !room.players.some((player) => isMissing(room, player));

/** The most dice a bid can have. It counts everyone, so it doesn't tell how many dice are left. */
export function largestBid(room: Room): number {
  const gone = room.challenge?.hands.filter((hand) => !room.players.some((player) => player.id === hand.playerId));
  return MAX_DICE * (room.players.length + (gone?.length ?? 0));
}

/** Where in the hands the reveal is; -1 when no one is left to reveal. Those who left the room are skipped. */
export const turnToReveal = (room: Room) =>
  room.phase === "reveal" && room.challenge
    ? room.challenge.hands.findIndex((hand) => !hand.revealed && room.participants.includes(hand.playerId))
    : -1;

export const matchesBid = (face: number, bid: Bid, palifico: boolean) =>
  face === bid.face || (face === 1 && !palifico);

/** Counts what was revealed. Whoever left before revealing doesn't count, but may still lose the die. */
export function countBid({ bid, hands, palifico, by, against }: Challenge): { total: number; loserId: string } | null {
  if (!bid) return null;
  const revealed = hands.filter((hand) => hand.revealed).flatMap((hand) => hand.faces);
  const total = revealed.filter((face) => matchesBid(face, bid, palifico)).length;
  return { total, loserId: total >= bid.count ? by : against };
}

// ---- Changes ----

/** The next one in the seating order who is connected; the very next one when nobody is. */
function nextHost(before: Room, players: readonly Player[]): string {
  const { hostId } = before;
  const index = before.players.findIndex((player) => player.id === hostId);
  const order = [...before.players.slice(index + 1), ...before.players.slice(0, index + 1)]
    .map(({ id }) => players.find((player) => player.id === id))
    .filter((player) => player !== undefined);
  return (order.find((player) => !player.away) ?? order.find((player) => player.id === hostId) ?? order[0])?.id ?? "";
}

function findWinner({ phase, players, challenge, winner }: Room): Winner | null {
  if (phase !== "result") return null;
  const loserId = challenge && countBid(challenge)?.loserId;
  // The loser's die is still there: it leaves with the next shake.
  const left = players
    .map(({ id, name, diceCount, roll }) => ({ id, name, diceCount: diceCount - (id === loserId ? 1 : 0), roll }))
    .filter(({ diceCount }) => diceCount > 0);
  if (left.length === 1) return left[0];
  // Whoever won may leave before the others.
  return left.length ? null : winner;
}

/** Applies a change and everything that follows from it by itself. */
function settle(before: Room, change: Partial<Room>): Room {
  const room: Room = { ...before, ...change };
  if (room.players.find((player) => player.id === room.hostId)?.away !== false) {
    room.hostId = nextHost(before, room.players);
  }
  if (room.phase === "lobby") return room;

  const able = ableToPlay(room.players);
  const canStay = room.phase === "round" ? able : room.players.filter(hasDice).map((player) => player.id);
  room.participants = room.participants.filter((id) => canStay.includes(id));

  if (room.phase !== "result" && room.players.filter(hasDice).length < 2) {
    // The others left or were removed: there is nothing more to play.
    room.phase = "result";
    room.challenge = null;
  }
  // Too few to go on: whoever is here plays, without waiting for the next round.
  if (isWaiting(room)) room.participants = able;
  // Nobody needs the last result anymore.
  if (room.phase === "round" && everyoneShook(room)) room.challenge = null;
  if (room.phase === "reveal" && turnToReveal(room) < 0) room.phase = "result";
  room.winner = findWinner(room);
  return room;
}

function setAway(room: Room, keyHashes: readonly string[], away: boolean): Room {
  const changes = (player: Player) => player.away !== away && keyHashes.includes(player.keyHash);
  if (!room.players.some(changes)) return room;
  return settle(room, { players: room.players.map((player) => (changes(player) ? { ...player, away } : player)) });
}

export const markAway = (room: Room, keyHashes: readonly string[]) => setAway(room, keyHashes, true);
export const markBack = (room: Room, keyHash: string) => setAway(room, [keyHash], false);

function reorder(room: Room, order: readonly string[]): Room {
  // Someone may have come in or left meanwhile: the same rule as on the host's screen.
  const players = arrange(room.players, order);
  if (players.every((player, index) => player === room.players[index])) return room;
  return { ...room, players };
}

function removePlayer(room: Room, id: string): Room {
  const players = room.players.filter((player) => player.id !== id);
  return players.length === room.players.length ? room : settle(room, { players });
}

function start(room: Room): Room {
  if (room.phase !== "lobby" || room.players.length < MIN_PLAYERS) return room;
  return settle(room, { phase: "round", round: 1, participants: ableToPlay(room.players) });
}

function newGame(room: Room): Room {
  if (!room.winner) return room;
  const players = room.players.map((player) => ({ ...player, diceCount: MAX_DICE, roll: null, shookRound: 0 }));
  return { ...room, ...noMatch(), players };
}

/** The first one to shake after a result starts the next round, and the loser's die leaves. */
function nextRound(room: Room): Room {
  const loserId = room.challenge && countBid(room.challenge)?.loserId;
  const loser = room.players.find((player) => player.id === loserId);
  const players = room.players.map((player) =>
    player === loser ? { ...player, diceCount: player.diceCount - 1 } : player,
  );
  return {
    ...room,
    players,
    phase: "round",
    round: room.round + 1,
    palifico: !!loser && isPalifico(loser.diceCount, loser.diceCount - 1),
    participants: ableToPlay(players),
  };
}

function shake(room: Room, id: string, round: number, roll: DiceRoll): Room {
  const current = room.phase === "result" && !room.winner ? nextRound(room) : room;
  if (current.phase !== "round" || current.round !== round) return room;
  if (!current.players.some((player) => player.id === id && isMissing(current, player))) return room;
  return settle(current, {
    players: current.players.map((player) => (player.id === id ? { ...player, roll, shookRound: round } : player)),
  });
}

/** Whoever challenges is taken as the player of the turn, so the bid is from the one before. */
function challenge(room: Room, id: string): Room {
  const turn = room.participants.indexOf(id);
  if (room.phase !== "round" || turn < 0 || !everyoneShook(room)) return room;
  const order = [...room.participants.slice(turn), ...room.participants.slice(0, turn)];
  const hands = order.map((playerId): Hand => {
    const { name, roll, diceCount } = room.players.find((player) => player.id === playerId)!;
    return { playerId, name, faces: roll!.faces.slice(0, diceCount), revealed: false };
  });
  const { round, palifico } = room;
  return { ...room, phase: "bid", challenge: { round, palifico, by: id, against: order.at(-1)!, bid: null, hands } };
}

function cancelChallenge(room: Room): Room {
  return room.phase === "bid" ? settle(room, { phase: "round", challenge: null }) : room;
}

/** Writes the bid down, or corrects it while no one has shaken for the next round. */
function setBid(room: Room, { count, face }: Bid): Room {
  const { phase, challenge } = room;
  if (!challenge || (phase !== "bid" && phase !== "reveal" && phase !== "result")) return room;
  const valid = Number.isInteger(count) && count >= 1 && count <= largestBid(room);
  if (!valid || !Number.isInteger(face) || face < 1 || face > 6) return room;
  if (challenge.bid?.count === count && challenge.bid.face === face) return room;
  return settle(room, {
    phase: phase === "bid" ? "reveal" : phase,
    challenge: { ...challenge, bid: { count, face } },
  });
}

/** Everyone shows their own dice. Without connection they can't, and then the host does it. */
function reveal(room: Room, by: string, id: string): Room {
  const isAllowed = by === id || (by === room.hostId && room.players.some((player) => player.id === id && player.away));
  const turn = turnToReveal(room);
  if (!isAllowed || turn < 0 || room.challenge!.hands[turn].playerId !== id) return room;
  const hands = room.challenge!.hands.map((hand, index) => (index === turn ? { ...hand, revealed: true } : hand));
  return settle(room, { challenge: { ...room.challenge!, hands } });
}

/**
 * What a player does. One that is not theirs to do, or that came late, changes
 * nothing: the answer shows them how the room is now.
 */
export function applyMove(before: Room, playerId: string, move: RoomMove): Room {
  const player = before.players.find(({ id }) => id === playerId);
  if (!player) return before;
  if (move.type === "leave") return removePlayer(before, playerId);

  // Who taps is there.
  const room = markBack(before, player.keyHash);
  const isHost = room.hostId === playerId;
  // A late or repeated tap can't count for another round.
  if ("round" in move && move.type !== "shake" && move.round !== room.round) return room;

  switch (move.type) {
    case "shake":
      return shake(room, playerId, move.round, move.roll);
    case "challenge":
      return challenge(room, playerId);
    case "reveal":
      return reveal(room, playerId, move.playerId);
    case "cancelChallenge":
      return isHost ? cancelChallenge(room) : room;
    case "setBid":
      return isHost ? setBid(room, move.bid) : room;
    case "reorder":
      return isHost && room.phase === "lobby" ? reorder(room, move.order) : room;
    case "remove":
      return isHost && move.playerId !== playerId ? removePlayer(room, move.playerId) : room;
    case "start":
      return isHost ? start(room) : room;
    case "newGame":
      return isHost ? newGame(room) : room;
  }
}

/** Reads a stored room; null when there is none or it has another format. */
export function parseRoom(text: string | null): Room | null {
  if (!text) return null;
  const room = JSON.parse(text) as Room;
  return room.format === ROOM_FORMAT ? room : null;
}
