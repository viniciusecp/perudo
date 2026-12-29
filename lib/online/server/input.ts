// Everything a phone sends is checked here before it is used.

import { CODE_ALPHABET, CODE_LENGTH, type PlayerAction } from "../protocol.ts";
import { INVISIBLE } from "../room.ts";

/** Far more than the largest request needs: the order of a table with hundreds of people. */
export const MAX_BODY_BYTES = 4096;

const CODE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/**
 * The body as a JSON object; null when it is too long, broken or something else.
 * It must say it is JSON, which a form on another site can't do: the answer to
 * one would replace the phone's key, and with it the player's place.
 */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    // Stops as soon as it is too long, without reading the rest.
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      length += part.value.byteLength;
      if (length > MAX_BODY_BYTES) {
        void reader.cancel();
        return null;
      }
      chunks.push(part.value);
    }
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Marks that turn the direction of the text around them, and so of the rest of the screen. */
const DIRECTION = /\p{Bidi_Control}/u;

/** A name without spaces around it; null when empty, too long or unreadable. */
export function cleanName(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").trim();
  // Half a character (\p{Cs}) would be saved, and Redis could not read the room again.
  if (name.length > max || /[\p{Cc}\p{Cs}]/u.test(name) || DIRECTION.test(name)) return null;
  // Something must show: not only invisible characters.
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(name.replace(INVISIBLE, "")) ? name : null;
}

export function cleanCode(value: string): string | null {
  const code = value.toUpperCase();
  return CODE.test(code) ? code : null;
}

const isId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{8}$/.test(value);
const isRound = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

/** Only the shape: whether it can be done, and by whom, is for the rules of the room. */
export function parseAction(body: Record<string, unknown> | null): PlayerAction | null {
  const { type, round, playerId, order } = body ?? {};
  switch (type) {
    case "start":
    case "newGame":
    case "leave":
      return { type };
    case "reorder":
      return Array.isArray(order) && order.every(isId) ? { type, order } : null;
    case "remove":
      return isId(playerId) ? { type, playerId } : null;
    case "shake":
    case "challenge":
    case "cancelChallenge":
      return isRound(round) ? { type, round } : null;
    case "reveal":
      return isRound(round) && isId(playerId) ? { type, round, playerId } : null;
    case "setBid": {
      const { count, face } = (body?.bid ?? {}) as Record<string, unknown>;
      if (!isRound(round) || !Number.isInteger(count) || !Number.isInteger(face)) return null;
      return { type, round, bid: { count: count as number, face: face as number } };
    }
    default:
      return null;
  }
}
