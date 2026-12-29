// Rooms for the tests of the online rules.

import { MAX_DICE, type DiceRoll } from "../game.ts";
import type { PlayerAction } from "./protocol.ts";
import { applyMove, createRoom, joinRoom, markAway, markBack, type NewPlayer, type Room } from "./room.ts";

export const person = (id: string): NewPlayer => ({ id, name: id.toUpperCase(), keyHash: `hash-${id}` });

export function lobby(...ids: string[]): Room {
  const [host, ...others] = ids.map(person);
  return others.reduce((room, other) => joinRoom(room, other) as Room, createRoom("ABCD", "Mesa", host));
}

/** The slots past the dice are filled with 1, the face that would count most if they did. */
export const rollOf = (faces: number[]): DiceRoll => ({
  faces: [...faces, ...Array<number>(MAX_DICE).fill(1)].slice(0, MAX_DICE),
  spins: [0, 0, 0, 0, 0],
});

/** One action, for the round the room is in. */
export function act(room: Room, id: string, type: "challenge" | "cancelChallenge" | "reveal"): Room;
export function act(room: Room, id: string, action: Exclude<PlayerAction, { type: "shake" }>): Room;
export function act(room: Room, id: string, action: string | Exclude<PlayerAction, { type: "shake" }>): Room {
  const move = typeof action === "string" ? { type: action, round: room.round, playerId: id } : action;
  return applyMove(room, id, move as Exclude<PlayerAction, { type: "shake" }>);
}

/** Shakes for this round or, after a result, for the next one. */
export function shake(room: Room, id: string, faces: number[] = [2, 2, 2, 2, 2]): Room {
  const round = room.phase === "result" ? room.round + 1 : room.round;
  return applyMove(room, id, { type: "shake", round, roll: rollOf(faces) });
}

export const bid = (room: Room, id: string, count: number, face: number): Room =>
  act(room, id, { type: "setBid", round: room.round, bid: { count, face } });

/** The host shows the dice of someone without connection. */
export const revealFor = (room: Room, host: string, playerId: string): Room =>
  act(room, host, { type: "reveal", round: room.round, playerId });

export const drop = (room: Room, ...ids: string[]): Room => markAway(room, ids.map((id) => `hash-${id}`));
export const back = (room: Room, id: string): Room => markBack(room, `hash-${id}`);

/** Everyone, in this order, already with these dice on the table. The first is the host. */
export function table(dice: Record<string, number[]>, palifico = false): Room {
  const started = act(lobby(...Object.keys(dice)), Object.keys(dice)[0], { type: "start" });
  const players = started.players.map((player) => ({ ...player, diceCount: dice[player.id].length }));
  const participants = started.participants.filter((id) => dice[id].length > 0);
  const room: Room = { ...started, palifico, players, participants };
  return participants.reduce((shaken, id) => shake(shaken, id, dice[id]), room);
}

/** Everyone who still has to reveal does it. */
export function revealAll(room: Room): Room {
  for (const { playerId } of room.challenge!.hands) room = act(room, playerId, "reveal");
  return room;
}

/** From the dice on the table to the result: `by` challenges a bid that the host writes down. */
export const challenged = (room: Room, by: string, count: number, face: number): Room =>
  revealAll(bid(act(room, by, "challenge"), room.hostId, count, face));

export const diceOf = (room: Room): Record<string, number> =>
  Object.fromEntries(room.players.map(({ id, diceCount }) => [id, diceCount]));
