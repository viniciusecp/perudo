import { MAX_PLAYER_NAME, MAX_ROOM_NAME } from "@/lib/online/protocol";
import { answered, guarded, refused } from "@/lib/online/server/http";
import { cleanName, readBody } from "@/lib/online/server/input";
import { hashKey, newKey, readKey } from "@/lib/online/server/key";
import { createFor } from "@/lib/online/server/rooms";

export async function POST(request: Request) {
  const body = await readBody(request);
  const roomName = cleanName(body?.roomName, MAX_ROOM_NAME);
  const playerName = cleanName(body?.playerName, MAX_PLAYER_NAME);
  if (!roomName || !playerName) return refused("invalid");
  // The same phone keeps its key, and with it its places.
  const key = readKey(request.headers.get("cookie")) ?? newKey();
  return guarded(async () => answered(await createFor(hashKey(key), roomName, playerName), key, request));
}
