// Where the rooms are kept, from the environment, and how long things take.

import type { ConnectionTimes } from "../protocol.ts";

export interface Config {
  redisUrl: string;
  keyPrefix: string;
  /** A phone opens another connection after this long. */
  connectionMs: number;
  /** Without a signal for this long, a person is away. */
  awayMs: number;
  /** A room is deleted after this long without a tap. */
  roomTtlMs: number;
}

type Env = Record<string, string | undefined>;

/** What the browser tests change: shorter times, and rooms of their own. Only `startNext` in e2e/helpers.ts sets it. */
export type TestSettings = Partial<Omit<Config, "redisUrl">>;

declare global {
  var perudoTestSettings: TestSettings | undefined;
}

export function readConfig(env: Env = process.env): Config {
  // Not NODE_ENV: `npm start` at home is also "production", and uses the local Redis.
  if (!env.REDIS_URL && env.VERCEL) throw new Error("REDIS_URL is not set");
  return {
    redisUrl: env.REDIS_URL || "redis://localhost:6379",
    keyPrefix: "perudo",
    connectionMs: 270_000,
    awayMs: 60_000,
    roomTtlMs: 7_200_000,
    ...globalThis.perudoTestSettings,
  };
}

/** Vercel sends the secret with its daily call. At home there is none, and no need of one. */
export function mayKeepAlive(authorization: string | null, env: Env = process.env): boolean {
  return env.CRON_SECRET ? authorization === `Bearer ${env.CRON_SECRET}` : !env.VERCEL;
}

export function connectionTimes({ connectionMs, awayMs }: Config): ConnectionTimes {
  return {
    replaceAfterMs: connectionMs,
    pingEveryMs: Math.round(awayMs / 4),
    silenceMs: Math.round((awayMs * 2) / 3),
  };
}

/**
 * The server ends a connection itself a little after the phone should have
 * replaced it, and before Vercel cuts it at 300 s.
 */
export const connectionLimitMs = ({ connectionMs }: Config) => Math.round(connectionMs * 1.08);
