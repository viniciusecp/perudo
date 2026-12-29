// The connections to Redis: one for commands and one that only listens.

import { createClient } from "redis";
import { readConfig, type Config } from "./config.ts";

/** How long a request waits for a connection that is not there. */
const CONNECT_WAIT_MS = 2000;
const COMMAND_TIMEOUT_MS = 3000;

function open(url: string) {
  const client = createClient({
    url,
    // Understood by every server, Upstash included.
    RESP: 2,
    maintNotifications: "disabled",
    // Nothing waits in line while Redis is away: the request fails, and the phone is told.
    disableOfflineQueue: true,
    commandOptions: { timeout: COMMAND_TIMEOUT_MS, rejectInFlight: true },
    // Notices a connection that died silently, as happens to a paused server. PING is not billed.
    pingInterval: 10_000,
    socket: {
      connectTimeout: COMMAND_TIMEOUT_MS,
      socketTimeout: 30_000,
      // Never gives up.
      reconnectStrategy: (retries) => Math.min(50 * 2 ** retries, 1000) + Math.random() * 100,
    },
  });
  let reported = false;
  // Without a listener, an error would stop the process. Once per outage is enough.
  client.on("error", (error: Error) => {
    if (!reported) console.error("rooms: redis:", error.message);
    reported = true;
  });
  client.on("ready", () => {
    reported = false;
  });
  client.connect().catch(() => {});
  return client;
}

export type Client = ReturnType<typeof open>;

export interface Redis {
  config: Config;
  commands: Client;
  subscriber: Client;
}

// On globalThis, so that routes built apart still share the connections.
const shared = globalThis as typeof globalThis & { perudoRedis?: Redis };

export function redis(): Redis {
  if (!shared.perudoRedis) {
    const config = readConfig();
    shared.perudoRedis = { config, commands: open(config.redisUrl), subscriber: open(config.redisUrl) };
  }
  return shared.perudoRedis;
}

/** Rejects when what it waits for takes too long. */
export function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Redis took too long")), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

const connecting = new WeakMap<Client, Promise<void>>();

/** Waits a short while for the connection: a server that just started is still opening it. */
export async function ready(client: Client): Promise<Client> {
  if (client.isReady) return client;
  let wait = connecting.get(client);
  if (!wait) {
    wait = new Promise((resolve) => {
      client.once("ready", () => {
        connecting.delete(client);
        resolve();
      });
    });
    connecting.set(client, wait);
  }
  await within(wait, CONNECT_WAIT_MS);
  return client;
}
