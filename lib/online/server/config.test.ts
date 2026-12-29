import { test } from "node:test";
import assert from "node:assert/strict";
import { connectionLimitMs, connectionTimes, mayKeepAlive, readConfig } from "./config.ts";

test("with nothing set: the local Redis and the real times", () => {
  const config = readConfig({});
  assert.deepEqual(config, {
    redisUrl: "redis://localhost:6379",
    keyPrefix: "perudo",
    connectionMs: 270_000,
    awayMs: 60_000,
    roomTtlMs: 7_200_000,
  });
  assert.deepEqual(connectionTimes(config), { replaceAfterMs: 270_000, pingEveryMs: 15_000, silenceMs: 40_000 });
  // Vercel cuts at 300 s.
  assert.ok(connectionLimitMs(config) > config.connectionMs && connectionLimitMs(config) < 300_000);
});

test("`npm start` at home is production and still uses the local Redis", () => {
  assert.equal(readConfig({ NODE_ENV: "production" }).redisUrl, "redis://localhost:6379");
});

test("on Vercel the address of Redis must be set", () => {
  assert.throws(() => readConfig({ VERCEL: "1" }), /REDIS_URL is not set/);
  assert.equal(readConfig({ VERCEL: "1", REDIS_URL: "rediss://there" }).redisUrl, "rediss://there");
});

test("the environment sets the times; an empty value means the default", () => {
  const config = readConfig({ PERUDO_CONNECTION_MS: "2000", PERUDO_AWAY_MS: "1200", PERUDO_ROOM_TTL_MS: "", PERUDO_KEY_PREFIX: "t" });
  assert.equal(config.keyPrefix, "t");
  assert.equal(config.roomTtlMs, 7_200_000);
  assert.deepEqual(connectionTimes(config), { replaceAfterMs: 2000, pingEveryMs: 300, silenceMs: 800 });
});

test("a time that is not a whole number of milliseconds is an error", () => {
  for (const value of ["abc", "0", "-1", "1.5"]) {
    assert.throws(() => readConfig({ PERUDO_AWAY_MS: value }), /PERUDO_AWAY_MS/, value);
  }
});

test("on Vercel only its own daily call keeps the database alive", () => {
  const env = { VERCEL: "1", CRON_SECRET: "abc" };
  assert.equal(mayKeepAlive("Bearer abc", env), true);
  for (const wrong of [null, "", "abc", "Bearer ", "Bearer abcd"]) assert.equal(mayKeepAlive(wrong, env), false, String(wrong));
  // Forgotten on Vercel, it is refused, which shows in the list of its calls.
  for (const sent of [null, "Bearer undefined", "Bearer "]) assert.equal(mayKeepAlive(sent, { VERCEL: "1" }), false, String(sent));
  assert.equal(mayKeepAlive(null, {}), true);
});
