// Called once a day by Vercel: Upstash deletes a free database left unused, and
// a write is what counts as use.

import { connection } from "next/server";
import { mayKeepAlive } from "@/lib/online/server/config";
import { guarded } from "@/lib/online/server/http";
import { ready, redis } from "@/lib/online/server/redis";

export async function GET(request: Request) {
  // Runs on each request, not once at build time.
  await connection();
  if (!mayKeepAlive(request.headers.get("authorization"))) return new Response(null, { status: 401 });
  return guarded(async () => {
    const { config, commands } = redis();
    await (await ready(commands)).set(`${config.keyPrefix}:keep-alive`, Date.now());
    return Response.json({ ok: true });
  });
}
