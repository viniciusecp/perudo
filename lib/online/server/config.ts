// Where the rooms are kept and how long things take, from the environment.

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

function milliseconds(env: Env, name: string, byDefault: number): number {
  const text = env[name];
  if (!text) return byDefault;
  const value = Number(text);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a whole number of milliseconds`);
  return value;
}

export function readConfig(env: Env = process.env): Config {
  // Not NODE_ENV: `npm start` at home is also "production", and uses the local Redis.
  if (!env.REDIS_URL && env.VERCEL) throw new Error("REDIS_URL is not set");
  return {
    redisUrl: env.REDIS_URL || "redis://localhost:6379",
    keyPrefix: env.PERUDO_KEY_PREFIX || "perudo",
    connectionMs: milliseconds(env, "PERUDO_CONNECTION_MS", 270_000),
    awayMs: milliseconds(env, "PERUDO_AWAY_MS", 60_000),
    roomTtlMs: milliseconds(env, "PERUDO_ROOM_TTL_MS", 7_200_000),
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
