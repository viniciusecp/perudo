// Who is who: a secret in a cookie, of which only the hash is stored.

import { createHash, randomBytes } from "node:crypto";

export const KEY_COOKIE = "perudo-key";
/** 32 bytes in base64url. */
const KEY = /^[A-Za-z0-9_-]{43}$/;
/** Longer than any room lives: each tap renews the room, and the cookie too. */
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export const newKey = () => randomBytes(32).toString("base64url");
export const hashKey = (key: string) => createHash("sha256").update(key).digest("base64url");

/** The key in a `Cookie` header; null when there is none that could be ours. */
export function readKey(cookies: string | null): string | null {
  for (const cookie of cookies?.split(";") ?? []) {
    const [name, value = ""] = cookie.split("=");
    if (name.trim() === KEY_COOKIE && KEY.test(value.trim())) return value.trim();
  }
  return null;
}

export function keyCookie(key: string, request: Request): string {
  // Behind a proxy the request arrives by http, and says how the phone sent it.
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  const secure = forwarded === "https" || new URL(request.url).protocol === "https:";
  return `${KEY_COOKIE}=${key}; Path=/; Max-Age=${MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
