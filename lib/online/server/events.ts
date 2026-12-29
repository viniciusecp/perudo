// The live connection of one person to a room, as server-sent events. See
// `RoomEvents` for what is sent.

import type { RoomEvents } from "../protocol.ts";
import { findPlayer, type Room } from "../room.ts";
import { viewFor } from "../view.ts";
import { connectionLimitMs, connectionTimes, type Config } from "./config.ts";
import { listen } from "./hub.ts";

/** How soon the browser tries again after a connection that could not start. */
const RETRY_MS = 2000;

const encoder = new TextEncoder();

function event<Name extends keyof RoomEvents>(name: Name, data: RoomEvents[Name]): Uint8Array {
  return encoder.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** A connection with nothing to connect to. */
export function closedStream(error: RoomEvents["closed"]["error"]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(event("closed", { error }));
      controller.close();
    },
  });
}

/** A connection that could not start: the browser opens another one. */
export function failedStream(): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(`retry: ${RETRY_MS}\n\n`));
      controller.close();
    },
  });
}

export function roomStream(
  config: Config,
  code: string,
  keyHash: string | null,
  signal: AbortSignal,
): ReadableStream<Uint8Array> {
  let end = () => {};
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let over = false;
      let sent = 0;
      let stop = () => {};
      let alive: ReturnType<typeof setInterval> | undefined;

      const send = (chunk: Uint8Array) => {
        if (!over) controller.enqueue(chunk);
      };

      end = () => {
        if (over) return;
        over = true;
        stop();
        clearInterval(alive);
        clearTimeout(limit);
        signal.removeEventListener("abort", end);
        try {
          controller.close();
        } catch {
          // The phone left, and the stream is closed already.
        }
      };

      const close = (error: RoomEvents["closed"]["error"]) => {
        send(event("closed", { error }));
        end();
      };

      const limit = setTimeout(end, connectionLimitMs(config));
      signal.addEventListener("abort", end);
      if (signal.aborted) return end();

      const show = (room: Room | null) => {
        if (over) return;
        if (!room) return close("room-not-found");
        const player = findPlayer(room, keyHash);
        if (!player) return close("not-in-room");
        const view = viewFor(room, player.id);
        // A phone never goes back to an older room, and is not told of what it can't see.
        if (view.version <= sent) return;
        if (!sent) {
          const times = connectionTimes(config);
          send(event("hello", times));
          alive = setInterval(() => send(event("alive", {})), times.pingEveryMs);
        }
        sent = view.version;
        send(event("room", view));
      };

      stop = listen(code, {
        room: show,
        failed() {
          // A connection that was already going stays, and catches up later.
          if (sent) return;
          send(encoder.encode(`retry: ${RETRY_MS}\n\n`));
          end();
        },
      });
      // It may have ended before there was anything to stop.
      if (over) stop();
    },
    cancel: () => end(),
  });
}
