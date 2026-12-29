import { refused } from "@/lib/online/server/http";
import { readBody } from "@/lib/online/server/input";
import { keyCookie, newKey, readKey } from "@/lib/online/server/key";

/**
 * Gives the phone its key before it asks for a place. With the key already in
 * hand, whoever loses the answer to joining asks again and gets the same place,
 * instead of finding their own name taken.
 */
export async function POST(request: Request) {
  if (!(await readBody(request))) return refused("invalid");
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (!readKey(request.headers.get("cookie"))) headers["Set-Cookie"] = keyCookie(newKey(), request);
  return new Response(null, { status: 204, headers });
}
