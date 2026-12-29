"use client";

// Everyone at the table, during a match: the host sees how each one is, and may remove anyone else.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HoldButton } from "@/components/HoldButton";
import { Sheet } from "@/components/Sheet";
import type { PlayerView, RoomView } from "@/lib/online/protocol";
import { AWAY_HINT, presenceText, removeLabel, removedText } from "@/lib/online/roomText";

interface PlayersSheetProps {
  view: RoomView;
  /** An action is waiting for its answer. */
  busy: boolean;
  /** Why the last removal may not have been done. */
  failure: string | null;
  onRemove: (playerId: string) => void;
  onClose: () => void;
}

export function PlayersSheet({ view, busy, failure, onRemove, onClose }: PlayersSheetProps) {
  /** Who was last asked to be removed. They are gone when the view says so, which may come without an answer. */
  const [asked, setAsked] = useState<PlayerView | null>(null);
  const announcement = asked && !view.players.some(({ id }) => id === asked.id) ? removedText(asked.name) : "";

  /** It was read out above the screen before this opened: here it is only shown. */
  const [failureRead, setFailureRead] = useState(failure !== null);
  if (failureRead && failure === null) setFailureRead(false);

  const list = useRef<HTMLUListElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  /** The player whose row has, or last had, the focus. */
  const focusedRow = useRef<string | null>(null);
  const order = useRef(view.players.map(({ id }) => id));

  // A row that goes takes the focus with it: it moves to the neighbor who can be removed, or to the list. Not to
  // the close button: Enter, still held, would press it.
  useLayoutEffect(() => {
    const before = order.current;
    order.current = view.players.map(({ id }) => id);
    const gone = focusedRow.current;
    if (!gone || order.current.includes(gone)) return;
    focusedRow.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const at = before.indexOf(gone);
    const neighbor = [...before.slice(at + 1), ...before.slice(0, at).reverse()].find(
      (id) => id !== view.you && order.current.includes(id),
    );
    const target = neighbor && list.current!.querySelector<HTMLElement>(`[data-id="${neighbor}"] button`);
    (target || list.current!).focus();
  }, [view]);

  // With many players, the failure may come up out of sight. The braces keep the effect from
  // returning what scrolling returns (a promise, in some browsers): React would call it to clean up.
  useEffect(() => {
    error.current?.scrollIntoView({ block: "nearest" });
  }, [failure]);

  return (
    <Sheet title="Jogadores" closeLabel="Fechar" onClose={onClose}>
      {failure && (
        <p ref={error} role={failureRead ? undefined : "alert"} className="room-lost">
          {failure}
        </p>
      )}
      <ul
        ref={list}
        tabIndex={-1}
        className="presence"
        aria-label="Jogadores na partida"
        onFocus={(event) => (focusedRow.current = event.target.closest("li")?.dataset.id ?? null)}
      >
        {view.players.map((player) => {
          const { text, alert } = presenceText(view, player);
          return (
            <li key={player.id} data-id={player.id}>
              <span className="presence-player">
                <span className="presence-name">
                  {player.name}
                  {player.id === view.you && " (você)"}
                </span>
                <span className="presence-state" data-alert={alert || undefined}>
                  {text}
                </span>
              </span>
              {player.id !== view.you && (
                <HoldButton
                  className="presence-remove"
                  label={removeLabel(player.name)}
                  hint="Segure para remover"
                  busy={busy}
                  onConfirm={() => {
                    setAsked(player);
                    onRemove(player.id);
                  }}
                >
                  Remover
                </HoldButton>
              )}
            </li>
          );
        })}
      </ul>
      <p>{AWAY_HINT}</p>
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </Sheet>
  );
}
