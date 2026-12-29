"use client";

// The table order. The host changes it by dragging a row by its handle, or with
// the arrow keys on it; the new order shows at once and is sent when let go.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CloseIcon, EqualsIcon } from "@/components/icons";
import type { PlayerView, RoomError } from "@/lib/online/protocol";
import { movedText, removedText } from "@/lib/online/roomText";
import { arrange } from "@/lib/online/seating";

/** Dragging this close to the top or bottom of a long list scrolls it... */
const SCROLL_EDGE = 40;
/** ...this much per frame. */
const SCROLL_STEP = 6;
/** How far a finger must go before the list may scroll under it. */
const DRAG_START = 8;

interface SeatingListProps {
  players: PlayerView[];
  you: string;
  hostId: string;
  /** Sends them one at a time, in the order they were made. */
  onReorder: (order: string[]) => Promise<RoomError | null>;
  onRemove: (playerId: string) => Promise<RoomError | null>;
}

interface Drag {
  id: string;
  pointer: number;
  from: number;
  y: number;
  order: string[] | null;
}

export function SeatingList({ players, you, hostId, onReorder, onRemove }: SeatingListProps) {
  const host = you === hostId;
  /** The order being made or on its way; null shows the server's. */
  const [draft, setDraft] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const shown = arrange(players, draft);

  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<Drag | null>(null);
  /** The newest order sent and not yet answered. */
  const sent = useRef<string[] | null>(null);
  const waiting = useRef(0);
  /** The player whose handle had the focus when rows moved. */
  const refocus = useRef<string | null>(null);
  const latest = useRef(players);
  useLayoutEffect(() => {
    latest.current = players;
  }, [players]);

  // A row that moves takes its handle out of the page for a moment, and the focus with it.
  useLayoutEffect(() => {
    if (!refocus.current) return;
    const row = list.current?.querySelector(`[data-id="${refocus.current}"]`);
    refocus.current = null;
    row?.querySelector<HTMLElement>(".seat-handle")?.focus();
    row?.scrollIntoView({ block: "nearest" });
  });

  const announce = useCallback((order: string[], id: string) => {
    const player = latest.current.find((each) => each.id === id);
    if (player) setAnnouncement(movedText(player.name, order.indexOf(id) + 1, order.length));
  }, []);

  const send = useCallback(
    (order: string[]) => {
      sent.current = order;
      waiting.current += 1;
      setDraft(order);
      void onReorder(order).then((error) => {
        waiting.current -= 1;
        if (waiting.current) return;
        sent.current = null;
        if (drag.current) return;
        if (error) refocus.current = document.activeElement?.closest<HTMLElement>(".seat")?.dataset.id ?? null;
        setDraft(null); // the server's order, which has this one unless it failed
      });
    },
    [onReorder],
  );

  useEffect(() => {
    if (!dragging) return;
    let moved = false;
    let frame = 0;

    const place = () => {
      const current = drag.current;
      if (!current || !list.current) return;
      const others = [...list.current.querySelectorAll<HTMLElement>(".seat")].filter((row) => row.dataset.id !== current.id);
      const above = others.filter((row) => {
        const box = row.getBoundingClientRect();
        return box.top + box.height / 2 < current.y;
      }).length;
      const order = others.map((row) => row.dataset.id!);
      order.splice(above, 0, current.id);
      current.order = order;
      setDraft(order);
    };

    const scroll = () => {
      const current = drag.current;
      const box = list.current?.getBoundingClientRect();
      if (current && box && moved) {
        const step = current.y < box.top + SCROLL_EDGE ? -SCROLL_STEP : current.y > box.bottom - SCROLL_EDGE ? SCROLL_STEP : 0;
        const before = list.current!.scrollTop;
        list.current!.scrollTop += step;
        if (list.current!.scrollTop !== before) place();
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);

    const end = (keep: boolean) => {
      const current = drag.current;
      if (!current) return;
      drag.current = null;
      setDragging(null);
      const now = arrange(latest.current, sent.current).map((player) => player.id);
      const order = arrange(latest.current, current.order).map((player) => player.id);
      if (keep && current.order && order.join() !== now.join()) {
        send(order);
        announce(order, current.id);
      } else {
        setDraft(sent.current);
      }
    };

    const onMove = (event: globalThis.PointerEvent) => {
      const current = drag.current;
      if (!current || event.pointerId !== current.pointer) return;
      current.y = event.clientY;
      moved ||= Math.abs(current.y - current.from) > DRAG_START;
      place();
    };
    const onUp = (event: globalThis.PointerEvent) => {
      if (event.pointerId === drag.current?.pointer) end(true);
    };
    const onCancel = (event: globalThis.PointerEvent) => {
      if (event.pointerId === drag.current?.pointer) end(false);
    };

    // On the window: the handle leaves the page for a moment each time its row moves.
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [dragging, send, announce]);

  const grab = (event: PointerEvent, id: string) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault(); // no text selected on the way
    drag.current = { id, pointer: event.pointerId, from: event.clientY, y: event.clientY, order: null };
    setDragging(id);
  };

  const step = (event: KeyboardEvent, id: string) => {
    const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    const order = shown.map((player) => player.id);
    const from = order.indexOf(id);
    const to = from + by;
    if (drag.current || to < 0 || to >= order.length) return;
    order.splice(from, 1);
    order.splice(to, 0, id);
    refocus.current = id;
    send(order);
    announce(order, id);
  };

  const remove = async ({ id, name }: PlayerView) => {
    const at = shown.findIndex((player) => player.id === id);
    const neighbor = shown[at + 1] ?? shown[at - 1];
    setAnnouncement(""); // so that the same name is said again
    if (await onRemove(id)) return;
    // The row takes the focus with it, unless it has moved on.
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.closest<HTMLElement>(".seat")?.dataset.id === id) {
      refocus.current = neighbor.id;
    }
    setAnnouncement(removedText(name));
  };

  return (
    <>
      <ol ref={list} className="seats" aria-label="Ordem da mesa">
        {shown.map((player, i) => (
          <li key={player.id} className="seat" data-id={player.id} data-dragging={dragging === player.id || undefined}>
            <span className="seat-position">{i + 1}</span>
            <span className="seat-player">
              <span className="seat-name">
                {player.name}
                <span className="seat-tag">{player.id === you ? " você" : player.id === hostId ? " dono da sala" : ""}</span>
              </span>
              {host && player.away && <span className="seat-away">sem conexão</span>}
            </span>
            {host && player.id !== you && (
              <button type="button" className="seat-remove" aria-label={`Remover ${player.name}`} onClick={() => void remove(player)}>
                <CloseIcon />
              </button>
            )}
            {host && (
              <button
                type="button"
                className="seat-handle"
                aria-label={`Mover ${player.name} na ordem`}
                onPointerDown={(event) => grab(event, player.id)}
                onKeyDown={(event) => step(event, player.id)}
              >
                <EqualsIcon />
              </button>
            )}
          </li>
        ))}
      </ol>
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </>
  );
}
