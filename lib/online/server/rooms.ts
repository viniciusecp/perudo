// What a person can do with a room. The routes check what arrived and call these.

import { randomBytes, randomInt } from "node:crypto";
import { randomRoll } from "../../game.ts";
import { CODE_ALPHABET, CODE_LENGTH, type PlayerAction, type RoomAnswer, type RoomError } from "../protocol.ts";
import { applyMove, createRoom, findPlayer, joinRoom, markAway, markBack, type Room, type RoomMove } from "../room.ts";
import { viewFor } from "../view.ts";
import { changeRoom, createStoredRoom, readRoom, recordSignal, type Changed } from "./store.ts";

const secureRandom = () => randomInt(2 ** 32) / 2 ** 32;
const newId = () => randomBytes(6).toString("base64url");
const newCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

function answer(changed: Changed, keyHash: string): RoomAnswer {
  if ("error" in changed) return changed;
  const player = findPlayer(changed.room, keyHash);
  return player ? { view: viewFor(changed.room, player.id) } : { error: "not-in-room" };
}

export async function createFor(keyHash: string, roomName: string, playerName: string): Promise<RoomAnswer> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const room = createRoom(newCode(), roomName, { id: newId(), name: playerName, keyHash });
    if (await createStoredRoom(room)) return answer({ room }, keyHash);
  }
  return { error: "busy" };
}

export async function joinFor(code: string, keyHash: string, playerName: string): Promise<RoomAnswer> {
  const newcomer = { id: newId(), name: playerName, keyHash };
  const changed = await changeRoom(code, (room) => joinRoom(room, newcomer), { tap: true, seen: keyHash });
  return answer(changed, keyHash);
}

/** Why someone without a key can't do anything here. */
async function refusal(code: string): Promise<RoomError> {
  return (await readRoom(code)) ? "not-in-room" : "room-not-found";
}

export async function actFor(code: string, keyHash: string | null, action: PlayerAction): Promise<RoomAnswer> {
  if (!keyHash) return { error: await refusal(code) };
  // The dice are drawn here, by chance that nobody can guess.
  const move: RoomMove = action.type === "shake" ? { ...action, roll: randomRoll(secureRandom) } : action;
  const apply = (room: Room) => {
    const player = findPlayer(room, keyHash);
    return player ? applyMove(room, player.id, move) : "not-in-room";
  };
  return answer(await changeRoom(code, apply, { tap: true, seen: keyHash }), keyHash);
}

/** "I'm here". Returns why it was refused, or null. */
export async function pingFor(code: string, keyHash: string | null): Promise<RoomError | null> {
  if (!keyHash) return refusal(code);
  const gone = await recordSignal(code, keyHash);
  if (!gone) {
    // Someone back after being away, or a stranger.
    const back = (room: Room) => (findPlayer(room, keyHash) ? markBack(room, keyHash) : "not-in-room");
    const changed = await changeRoom(code, back, { tap: false, seen: keyHash });
    return "error" in changed ? changed.error : null;
  }
  if (gone.length) {
    const silent = gone.filter((_, index) => index % 2 === 0);
    // Not this person's concern when it fails: the next signal tries again.
    await changeRoom(code, (room) => markAway(room, silent), { tap: false, gone });
  }
  return null;
}
