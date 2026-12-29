"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PlayerAction, RoomError } from "@/lib/online/protocol";
import { RoomConnection, type RoomState } from "@/lib/online/roomConnection";

const OPENING: RoomState = { view: null, status: "connecting", closed: null };

/**
 * The room with this code, live, and how to act in it. The connection lasts as
 * long as the component is showing: Next.js keeps a page it left, hidden, with
 * its effects cleaned up, so coming back opens a new one.
 */
export function useRoom(code: string) {
  const [room, setRoom] = useState({ code, ...OPENING });
  const connection = useRef<RoomConnection | null>(null);

  useEffect(() => {
    const opened = new RoomConnection(code, (state) =>
      // The view on screen stays until the new connection brings its own.
      setRoom((last) => ({ ...state, code, view: state.view ?? (last.code === code ? last.view : null) })),
    );
    connection.current = opened;
    opened.start();
    return () => {
      opened.close();
      connection.current = null;
    };
  }, [code]);

  const send = useCallback(
    (action: PlayerAction) => connection.current?.send(action) ?? Promise.resolve<RoomError>("unavailable"),
    [],
  );

  const { view, status, closed } = room.code === code ? room : OPENING;
  return { view, status, closed, send };
}
