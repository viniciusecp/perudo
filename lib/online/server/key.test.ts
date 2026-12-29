import { test } from "node:test";
import assert from "node:assert/strict";
import { hashKey, keyCookie, newKey, readKey } from "./key.ts";

const key = newKey();
const attributes = (url: string, headers: Record<string, string> = {}) => keyCookie(key, new Request(url, { headers })).split("; ");

test("a key is 32 random bytes, and only its hash says nothing about it", () => {
  assert.equal(Buffer.from(key, "base64url").length, 32);
  assert.notEqual(newKey(), key);
  assert.equal(hashKey(key), hashKey(key));
  assert.ok(!hashKey(key).includes(key));
});

test("the key is found among other cookies; anything else is not one", () => {
  assert.equal(readKey(`a=1; perudo-key=${key}; b=2`), key);
  for (const cookies of [null, "", "perudo-key=", "perudo-key=short", `other=${key}`, `perudo-key=${key}x`]) {
    assert.equal(readKey(cookies), null, String(cookies));
  }
});

test("the cookie is out of reach of scripts and outlives any room", () => {
  const cookie = attributes("http://localhost:3000/api/rooms");
  assert.deepEqual(cookie, [`perudo-key=${key}`, "Path=/", "Max-Age=2592000", "HttpOnly", "SameSite=Lax"]);
});

test("it is Secure when the phone came by https", () => {
  assert.ok(attributes("https://example.test/").includes("Secure"));
  assert.ok(attributes("http://localhost/", { "x-forwarded-proto": "https" }).includes("Secure"));
  assert.ok(attributes("http://localhost/", { "x-forwarded-proto": "https, http" }).includes("Secure"));
  assert.ok(!attributes("http://localhost/", { "x-forwarded-proto": "http" }).includes("Secure"));
});
