// What the phones and the server say to each other. Used by both sides, so it
// has only types and plain values.

import type { DiceRoll } from "../game.ts";

/** No letters or numbers that look alike: I, L, O, 0 and 1. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 4;
export const MAX_ROOM_NAME = 24;
export const MAX_PLAYER_NAME = 12;

export type RoomError =
  /** The request makes no sense: a bad name, an unknown action. */
  | "invalid"
  /** There is no room with this code, or not anymore. */
  | "room-not-found"
  /** This phone has no place in the room. */
  | "not-in-room"
  | "name-taken"
  /** Nobody comes in during a match. */
  | "match-started"
  /** Too many people changed the room at once: nothing was done. */
  | "busy"
  /** The server can't reach the rooms: nothing is known about what was asked. */
  | "unavailable";

export const ERROR_STATUS: Record<RoomError, number> = {
  invalid: 400,
  "not-in-room": 403,
  "room-not-found": 404,
  "name-taken": 409,
  "match-started": 409,
  busy: 503,
  unavailable: 503,
};

export interface Bid {
  /** How many dice. */
  count: number;
  /** Of which number, 1 to 6. */
  face: number;
}

/**
 * A tap: what a player can do in a room. Sent to `actions`. Those of a round
 * carry its number, so that a late or repeated tap can't count for another one.
 */
export type PlayerAction =
  // Only the host, in the lobby.
  | { type: "reorder"; order: string[] }
  | { type: "start" }
  /** The round to shake for: after a result, the next one. */
  | { type: "shake"; round: number }
  | { type: "challenge"; round: number }
  // Only the host: the challenge was a mistake, or this is the bid. The bid can be corrected later.
  | { type: "cancelChallenge"; round: number }
  | { type: "setBid"; round: number; bid: Bid }
  // Whose dice, in their turn: your own or, only for the host, of someone without connection.
  | { type: "reveal"; round: number; playerId: string }
  // Only the host.
  | { type: "remove"; playerId: string }
  | { type: "newGame" }
  // Done when the answer is "not-in-room".
  | { type: "leave" };

export interface PlayerView {
  id: string;
  name: string;
  /** Without connection. Only the host is told: undefined for the others. */
  away?: boolean;
  /** Only the host is told, and only during a match. */
  state?: "missing" | "shaken" | "sitting-out" | "no-dice";
}

export interface HandView {
  id: string;
  name: string;
  /** Null until revealed: not even how many dice there are is told. */
  faces: number[] | null;
  /** Left the room before revealing. */
  skipped: boolean;
}

export interface ChallengeView {
  /** Who challenged. */
  by: { id: string; name: string };
  /** Who made the bid. */
  against: { id: string; name: string };
  /** Null while the host writes it down. */
  bid: Bid | null;
  /** The most dice the host can write down. */
  largestBid: number;
  /** In reveal order. Empty until the reveal starts. */
  hands: HandView[];
  /** Who reveals now. */
  turn: string | null;
  /** Dice found so far. */
  total: number;
  /** Who loses a die. Null until the result. */
  loser: string | null;
}

/** The room as one player may know it. */
export interface RoomView {
  /**
   * Goes up when something this player can see changes, and only then. A phone
   * ignores a view that is not newer than the one it has.
   */
  version: number;
  code: string;
  name: string;
  /** The id of the player this view is for. */
  you: string;
  hostId: string;
  /**
   * Where the match is for this player: whoever has not shaken for a new round
   * still sees the result of the one before.
   */
  phase: "lobby" | "round" | "bid" | "reveal" | "result";
  /** In seating order. */
  players: PlayerView[];
  round: number;
  palifico: boolean;
  /** Your dice. */
  diceCount: number;
  /** Your roll in this round; null before shaking. Only the first `diceCount` faces are dice. */
  roll: DiceRoll | null;
  /** You have dice, but are out of this round because of the connection. */
  sittingOut: boolean;
  /** Everyone in the round has shaken, so a bid can be challenged. */
  everyoneShook: boolean;
  /** Too few people are connected: the round waits for someone to come back. */
  waiting: boolean;
  challenge: ChallengeView | null;
  /** Host only: at the result, until someone shakes. During the reveal the server takes a correction too. */
  canCorrect: boolean;
  /** The match is over. With a `challenge`, its result comes first. The dice are null when they were not revealed. */
  winner: { id: string; name: string; diceCount: number | null; roll: DiceRoll | null } | null;
}

/** Answer to creating, joining and acting. */
export type RoomAnswer = { view: RoomView } | { error: RoomError };

/** Times the server chooses, so that tests can shorten them. */
export interface ConnectionTimes {
  /** Open another connection after this long: Vercel ends each one in 5 minutes. */
  replaceAfterMs: number;
  /** How often to say "I'm here". */
  pingEveryMs: number;
  /** With nothing received for this long, the connection is dead. */
  silenceMs: number;
}

/**
 * The events of a connection, by name, with their data as JSON. It starts with
 * `hello` and then `room`, or only `closed`.
 */
export interface RoomEvents {
  hello: ConnectionTimes;
  room: RoomView;
  /** Nothing new; the connection is fine. */
  alive: Record<string, never>;
  /** There is nothing to connect to: don't try again. The server ends the connection. */
  closed: { error: "room-not-found" | "not-in-room" };
}
