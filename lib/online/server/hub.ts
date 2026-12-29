// Tells the open connections of this server about changes. One subscription per
// room, and one read per notice, shared by the connections to that room.

import type { Room } from "../room.ts";
import { ready, redis, within } from "./redis.ts";
import { readRoomWithTtl, roomKeys } from "./store.ts";

export interface Listener {
  /** The room as it is now; null when there is none. */
  room: (room: Room | null) => void;
  /** The room could not be read. */
  failed: () => void;
}

interface Watched {
  code: string;
  listeners: Set<Listener>;
  /** Settles when Redis answers. */
  subscribing: Promise<unknown>;
  /** The same, without waiting for long. */
  subscribed: Promise<unknown>;
  onNotice: () => void;
  reading: boolean;
  /** A notice arrived during a read, which may not have seen that change. */
  again: boolean;
  /** For the next read that no notice will ask for. */
  timer?: ReturnType<typeof setTimeout>;
}

const SUBSCRIBE_TIMEOUT_MS = 3000;
const RETRY_MS = 1000;

interface Hub {
  rooms: Map<string, Watched>;
  /** Subscriptions that could not be ended because Redis was away. */
  leftovers: Set<() => Promise<unknown>>;
}

const shared = globalThis as typeof globalThis & { perudoHub?: Hub };

function hub(): Hub {
  if (shared.perudoHub) return shared.perudoHub;
  const created: Hub = { rooms: new Map(), leftovers: new Set() };
  // Connected again: whatever was announced in between is lost, so read everything.
  redis().subscriber.on("ready", () => {
    for (const end of created.leftovers) {
      created.leftovers.delete(end);
      void end().catch(() => created.leftovers.add(end));
    }
    for (const watched of created.rooms.values()) void refresh(watched);
  });
  shared.perudoHub = created;
  return created;
}

async function refresh(watched: Watched) {
  if (watched.reading) {
    watched.again = true;
    return;
  }
  watched.reading = true;
  do {
    watched.again = false;
    clearTimeout(watched.timer);
    let next: number | null = null;
    try {
      const { room, ttlMs } = await readRoomWithTtl(watched.code);
      for (const listener of watched.listeners) listener.room(room);
      // No notice says that a room's time ended, so look when it should have.
      if (room) next = Math.max(ttlMs, 0) + 50;
    } catch (error) {
      console.error("rooms: read:", (error as Error).message);
      for (const listener of watched.listeners) listener.failed();
      next = RETRY_MS;
    }
    if (next !== null && watched.listeners.size) {
      watched.timer = setTimeout(() => void refresh(watched), Math.min(next, 2 ** 31 - 1));
    }
  } while (watched.again && watched.listeners.size);
  watched.reading = false;
}

function watch(code: string): Watched {
  const { rooms } = hub();
  const found = rooms.get(code);
  if (found) return found;
  const watched: Watched = {
    code,
    listeners: new Set(),
    subscribing: Promise.resolve(),
    subscribed: Promise.resolve(),
    onNotice: () => void refresh(watched),
    reading: false,
    again: false,
  };
  const { subscriber } = redis();
  const { channel } = roomKeys(code);
  watched.subscribing = ready(subscriber).then((client) => client.subscribe(channel, watched.onNotice));
  watched.subscribed = within(watched.subscribing, SUBSCRIBE_TIMEOUT_MS);
  rooms.set(code, watched);
  return watched;
}

function forget(watched: Watched) {
  const { rooms, leftovers } = hub();
  if (watched.listeners.size || rooms.get(watched.code) !== watched) return;
  rooms.delete(watched.code);
  clearTimeout(watched.timer);
  // Its own listener only: the room may be watched again before this is done.
  const end = () => redis().subscriber.unsubscribe(roomKeys(watched.code).channel, watched.onNotice);
  void watched.subscribing.then(
    () => end().catch(() => leftovers.add(end)),
    () => {},
  );
}

/**
 * Subscribes first and reads after, so that no change falls in between.
 * Returns how to stop listening; `failed` is called when it can't listen.
 */
export function listen(code: string, listener: Listener): () => void {
  let watched: Watched;
  try {
    watched = watch(code);
  } catch (error) {
    console.error("rooms: listen:", (error as Error).message);
    listener.failed();
    return () => {};
  }
  watched.listeners.add(listener);
  const stop = () => {
    watched.listeners.delete(listener);
    forget(watched);
  };
  watched.subscribed.then(
    () => {
      if (watched.listeners.has(listener)) void refresh(watched);
    },
    (error: Error) => {
      console.error("rooms: subscribe:", error.message);
      listener.failed();
      stop();
    },
  );
  return stop;
}
