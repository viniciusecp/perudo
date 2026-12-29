import { redis } from "@/lib/online/server/redis";
import { closedStream, failedStream, roomStream } from "@/lib/online/server/events";
import { cleanCode } from "@/lib/online/server/input";
import { hashKey, readKey } from "@/lib/online/server/key";

/** The most Vercel's free plan allows; the connection ends itself before that. */
export const maxDuration = 300;

/** Always a stream with status 200: `EventSource` does not tell the page any other. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = cleanCode((await params).code);
  // Read before anything that could be caught: it is what makes this run on each request.
  const key = readKey(request.headers.get("cookie"));
  let stream: ReadableStream<Uint8Array>;
  if (!code) stream = closedStream("room-not-found");
  else {
    try {
      stream = roomStream(redis().config, code, key && hashKey(key), request.signal);
    } catch (error) {
      console.error("rooms: events:", (error as Error).message);
      stream = failedStream();
    }
  }
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      // Nothing on the way may hold the events back, to compress them or otherwise.
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
