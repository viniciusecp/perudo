// What the online game keeps on the device: the player's name and the code of
// the room they are in. Kept apart from the local game's save.

import { CODE_ALPHABET, CODE_LENGTH, MAX_PLAYER_NAME } from "./protocol.ts";

export const ROOM_STORAGE_KEY = "perudo-online";
/** Change it when the saved format changes, so older saves are ignored. */
export const ROOM_VERSION = 1;
export const ROOM_CODE_PATTERN = `^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`;

export interface SavedRoom {
  /** As typed the last time; empty when there is none. */
  name: string;
  /** Null when in no room. */
  code: string | null;
}

const NOTHING: SavedRoom = { name: "", code: null };

/** Reads a save back, keeping only what can be trusted. */
export function parseSavedRoom(text: string | null): SavedRoom {
  if (!text) return NOTHING;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return NOTHING;
  }
  if (typeof data !== "object" || data === null) return NOTHING;
  const { version, name, code } = data as Record<string, unknown>;
  if (version !== ROOM_VERSION) return NOTHING;
  return {
    name: typeof name === "string" ? name.slice(0, MAX_PLAYER_NAME) : "",
    code: typeof code === "string" && new RegExp(ROOM_CODE_PATTERN).test(code) ? code : null,
  };
}

/** What storage refused to keep: it lasts as long as this page. */
let unsaved: SavedRoom | null = null;

export function loadSavedRoom(): SavedRoom {
  if (unsaved) return unsaved;
  try {
    return parseSavedRoom(localStorage.getItem(ROOM_STORAGE_KEY));
  } catch {
    return NOTHING; // Storage is blocked.
  }
}

export function saveRoom(change: Partial<SavedRoom>) {
  const next = { ...loadSavedRoom(), ...change };
  try {
    localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify({ version: ROOM_VERSION, ...next }));
    unsaved = null;
  } catch {
    unsaved = next;
  }
}
