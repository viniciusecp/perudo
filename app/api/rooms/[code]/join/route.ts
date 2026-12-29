import { MAX_PLAYER_NAME } from "@/lib/online/protocol";
import { answered, guarded, refused } from "@/lib/online/server/http";
import { cleanCode, cleanName, readBody } from "@/lib/online/server/input";
import { hashKey, newKey, readKey } from "@/lib/online/server/key";
import { joinFor } from "@/lib/online/server/rooms";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = cleanCode((await params).code);
  const playerName = cleanName((await readBody(request))?.playerName, MAX_PLAYER_NAME);
  if (!playerName) return refused("invalid");
  if (!code) return refused("room-not-found");
  const key = readKey(request.headers.get("cookie")) ?? newKey();
  return guarded(async () => answered(await joinFor(code, hashKey(key), playerName), key, request));
}
