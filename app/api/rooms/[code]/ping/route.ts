import { guarded, refused } from "@/lib/online/server/http";
import { cleanCode } from "@/lib/online/server/input";
import { hashKey, readKey } from "@/lib/online/server/key";
import { pingFor } from "@/lib/online/server/rooms";

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = cleanCode((await params).code);
  if (!code) return refused("room-not-found");
  const key = readKey(request.headers.get("cookie"));
  return guarded(async () => {
    const error = await pingFor(code, key && hashKey(key));
    return error ? refused(error) : new Response(null, { status: 204 });
  });
}
