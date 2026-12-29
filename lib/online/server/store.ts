// Reading and writing rooms. Two keys per room, with the same time to live: the
// room itself, and when each person in it was last heard from.

import type { RoomError } from "../protocol.ts";
import { parseRoom, type Room } from "../room.ts";
import { nextVersion } from "../view.ts";
import { ready, redis } from "./redis.ts";

const ATTEMPTS = 10;

export function roomKeys(code: string) {
  const { keyPrefix } = redis().config;
  return {
    room: `${keyPrefix}:room:${code}`,
    seen: `${keyPrefix}:seen:${code}`,
    channel: `${keyPrefix}:changed:${code}`,
  };
}

/**
 * Nobody was heard from for three quarters of what is too long: everyone dropped
 * together. Each one's time starts again, so the first back marks no one. The
 * last quarter is one signal (see `connectionTimes`), as they don't all speak at
 * the same instant; any less, and someone alone who loses a signal would do it.
 */
const DROPPED = `
local function restartIfAllDropped(key, seen, now, limit)
  for i = 2, #seen, 2 do
    if tonumber(now) - tonumber(seen[i]) <= tonumber(limit) * 3 / 4 then return end
  end
  for i = 1, #seen, 2 do
    redis.call('HSET', key, seen[i], now)
    seen[i + 1] = now
  end
end
`;

/**
 * Writes only if the room is still at the version that was read.
 * Returns 1 when done, 0 when the room changed, -1 when someone taken as gone was heard from.
 *
 * ARGV: version read ("0": there must be no room), new room ("": unchanged),
 * time to live ("": keep it), who was just heard from (""), now, channel,
 * how long is too long, then who to forget, each with the time it was last
 * heard from.
 */
const SAVE = `
${DROPPED}
local current = redis.call('GET', KEYS[1])
local version = current and cjson.decode(current).version or 0
if version ~= tonumber(ARGV[1]) then return 0 end
for i = 8, #ARGV, 2 do
  if redis.call('HGET', KEYS[2], ARGV[i]) ~= ARGV[i + 1] then return -1 end
end
for i = 8, #ARGV, 2 do redis.call('HDEL', KEYS[2], ARGV[i]) end
if ARGV[4] ~= '' then
  restartIfAllDropped(KEYS[2], redis.call('HGETALL', KEYS[2]), ARGV[5], ARGV[7])
  redis.call('HSET', KEYS[2], ARGV[4], ARGV[5])
end
if ARGV[2] ~= '' then
  if ARGV[3] == '' then
    redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
  else
    redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
  end
  redis.call('PUBLISH', ARGV[6], version + 1)
end
if ARGV[3] ~= '' then
  if ARGV[2] == '' then redis.call('PEXPIRE', KEYS[1], ARGV[3]) end
  redis.call('PEXPIRE', KEYS[2], ARGV[3])
elseif ARGV[4] ~= '' then
  local left = redis.call('PTTL', KEYS[1])
  if left > 0 then redis.call('PEXPIRE', KEYS[2], left) end
end
return 1
`;

/**
 * A signal from someone who is being heard: notes the time, and returns who has
 * been silent too long, with the time of each. Returns nothing for someone who
 * is not being heard.
 *
 * ARGV: who, now, how long is too long.
 */
const PING = `
${DROPPED}
local seen = redis.call('HGETALL', KEYS[1])
local mine = false
for i = 1, #seen, 2 do
  if seen[i] == ARGV[1] then mine = true end
end
if not mine then return false end
restartIfAllDropped(KEYS[1], seen, ARGV[2], ARGV[3])
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
local gone = {}
for i = 1, #seen, 2 do
  if seen[i] ~= ARGV[1] and tonumber(ARGV[2]) - tonumber(seen[i + 1]) > tonumber(ARGV[3]) then
    gone[#gone + 1] = seen[i]
    gone[#gone + 1] = seen[i + 1]
  end
end
return gone
`;

export async function readRoom(code: string): Promise<Room | null> {
  const client = await ready(redis().commands);
  return parseRoom(await client.get(roomKeys(code).room));
}

/** The room and how long it still has, in milliseconds. */
export async function readRoomWithTtl(code: string): Promise<{ room: Room | null; ttlMs: number }> {
  const client = await ready(redis().commands);
  const key = roomKeys(code).room;
  const [text, ttlMs] = await Promise.all([client.get(key), client.pTTL(key)]);
  return { room: parseRoom(text), ttlMs };
}

interface Write {
  version: number;
  room: Room | null;
  /** A tap renews the room's time; a signal of presence does not. */
  tap: boolean;
  seen?: string;
  gone?: string[];
}

async function save(code: string, { version, room, tap, seen = "", gone = [] }: Write): Promise<number> {
  const { config, commands } = redis();
  const client = await ready(commands);
  const keys = roomKeys(code);
  const result = await client.eval(SAVE, {
    keys: [keys.room, keys.seen],
    arguments: [
      String(version),
      room ? JSON.stringify(room) : "",
      tap ? String(config.roomTtlMs) : "",
      seen,
      String(Date.now()),
      keys.channel,
      String(config.awayMs),
      ...gone,
    ],
  });
  return Number(result);
}

/** Saves a new room; false when its code is taken. */
export async function createStoredRoom(room: Room): Promise<boolean> {
  return (await save(room.code, { version: 0, room, tap: true, seen: room.players[0].keyHash })) === 1;
}

export type Changed = { room: Room } | { error: RoomError };

/**
 * Reads the room, changes it and saves it, again when someone else saved first.
 * `change` returns the same room when there is nothing to change.
 */
export async function changeRoom(
  code: string,
  change: (room: Room) => Room | RoomError,
  { tap, seen, gone = [] }: Pick<Write, "tap" | "seen" | "gone">,
): Promise<Changed> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const room = await readRoom(code);
    if (!room) return { error: "room-not-found" };
    const next = change(room);
    if (typeof next === "string") return { error: next };
    const saved = next === room ? null : nextVersion(room, next);
    if (!saved && !tap && !seen && !gone.length) return { room };
    const result = await save(code, { version: room.version, room: saved, tap, seen, gone });
    if (result === 1) return { room: saved ?? room };
    // Heard from again in the meantime: the next signal looks again.
    if (result === -1) return { room };
    await new Promise((resolve) => setTimeout(resolve, Math.random() * Math.min(5 * 2 ** attempt, 200)));
  }
  return { error: "busy" };
}

/** The silent ones as `[who, when, who, when...]`; null when the sender is not being heard. */
export async function recordSignal(code: string, keyHash: string): Promise<string[] | null> {
  const { config, commands } = redis();
  const client = await ready(commands);
  const gone = await client.eval(PING, {
    keys: [roomKeys(code).seen],
    arguments: [keyHash, String(Date.now()), String(config.awayMs)],
  });
  return gone as string[] | null;
}
