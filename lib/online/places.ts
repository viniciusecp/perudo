// Asking for a place in a room, and giving one up, from the phone.

import type { RoomAnswer } from "./protocol.ts";
import { postRoom } from "./roomConnection.ts";

/** Creates or joins a room. */
export async function enterRoom(url: string, body: object): Promise<RoomAnswer> {
  try {
    // With its key in hand first, a phone that asks again after a lost answer gets the same place.
    const key = await postRoom("/api/key", {});
    if (key && "error" in key) return key;
    return (await postRoom(url, body)) ?? { error: "unavailable" };
  } catch {
    return { error: "unavailable" };
  }
}

/** Sent once and not waited for, even by a page that is going away. A failure holds nothing up. */
export function leaveRoom(code: string) {
  void fetch(`/api/rooms/${code}/actions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "leave" }),
    keepalive: true,
  }).catch(() => {});
}
