import { answered, guarded, refused } from "@/lib/online/server/http";
import { cleanCode, parseAction, readBody } from "@/lib/online/server/input";
import { hashKey, readKey } from "@/lib/online/server/key";
import { actFor } from "@/lib/online/server/rooms";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = cleanCode((await params).code);
  const action = parseAction(await readBody(request));
  if (!action) return refused("invalid");
  if (!code) return refused("room-not-found");
  const key = readKey(request.headers.get("cookie"));
  return guarded(async () => answered(await actFor(code, key && hashKey(key), action), key, request));
}
