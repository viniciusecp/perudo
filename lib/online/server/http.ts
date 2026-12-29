// How the routes answer.

import { ERROR_STATUS, type RoomAnswer, type RoomError } from "../protocol.ts";
import { keyCookie } from "./key.ts";

const NO_STORE = { "Cache-Control": "no-store" };

export function refused(error: RoomError): Response {
  return Response.json({ error }, { status: ERROR_STATUS[error], headers: NO_STORE });
}

/** A `RoomAnswer`, with the cookie when it gives or renews a place. */
export function answered(result: RoomAnswer, key: string | null, request: Request): Response {
  if ("error" in result) return refused(result.error);
  const headers: Record<string, string> = { ...NO_STORE };
  if (key) headers["Set-Cookie"] = keyCookie(key, request);
  return Response.json(result, { headers });
}

/** Whatever goes wrong on the server, the phone learns that nothing is known. */
export async function guarded(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    // The message only: an error may carry the address of Redis, with its password.
    console.error("rooms:", (error as Error).message);
    return refused("unavailable");
  }
}
