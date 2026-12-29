"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { BackIcon } from "@/components/icons";
import { useSavedTheme } from "@/hooks/useOnDevice";
import { useRoom } from "@/hooks/useRoom";
import { focusArrival } from "@/lib/focusArrival";
import { loadPage } from "@/lib/loadPage";
import { leaveRoom } from "@/lib/online/places";
import type { PlayerAction, RoomError, RoomView } from "@/lib/online/protocol";
import {
  LOST_TEXT,
  removalFailedText,
  ROOM_ERRORS,
  hostNotice,
  orderHint,
  startLabel,
  waitingText,
  type HostNotice,
  type RoomNotice,
} from "@/lib/online/roomText";
import { loadSavedRoom, saveRoom } from "@/lib/online/savedRoom";
import { HOME_URL, finishResuming } from "@/lib/savedGame";
import { MatchScreen, SETTLE_MS } from "./MatchScreen";
import { OnlineShell } from "./OnlineShell";
import { SeatingList } from "./SeatingList";
import { ShareButton } from "./ShareButton";
import { StyleSheet } from "./StyleSheet";

/** The room this phone is in: the lobby, then the match. */
export function RoomScreen({ code }: { code: string }) {
  const [theme, chooseTheme] = useSavedTheme();
  const { view, status, closed, send } = useRoom(code);
  const router = useRouter();
  const [failure, setFailure] = useState<{ error: RoomError; removing?: string } | null>(null);
  const [lastStatus, setLastStatus] = useState(status);
  const [styling, setStyling] = useState(false);
  const leaving = useRef(false);
  const [announcement, setAnnouncement] = useState("");
  const inMatch = view !== null && view.phase !== "lobby";
  const [wasInLobby, setWasInLobby] = useState(false);
  if (view?.phase === "lobby" && !wasInLobby) setWasInLobby(true);
  const [wasInMatch, setWasInMatch] = useState(false);
  if (inMatch && !wasInMatch) setWasInMatch(true);
  // The match has its own sheets.
  if (inMatch && styling) setStyling(false);
  // The next match must not open with the end of the last one.
  if (!inMatch && announcement) setAnnouncement("");
  const closeStyles = useCallback(() => setStyling(false), []);
  // Kept here, above the screens that come and go with the match.
  const [seen, setSeen] = useState<{ view: RoomView | null; notice: HostNotice | null }>({ view: null, notice: null });
  if (view !== seen.view) setSeen({ view, notice: view && hostNotice(seen.notice, seen.view, view) });
  const notice = seen.notice?.text ?? null;

  // Back in touch, what failed for lack of it can be done again.
  if (status !== lastStatus) {
    setLastStatus(status);
    if (status === "live") setFailure(null);
  }

  useEffect(finishResuming, []);

  // The room ended, or this phone was taken out of it.
  useEffect(() => {
    if (!closed || leaving.current) return;
    if (loadSavedRoom().code === code) saveRoom({ code: null });
    const notice: RoomNotice = closed === "room-not-found" ? "encerrada" : "saiu";
    router.replace(`/online?aviso=${notice}`);
  }, [closed, code, router]);

  const leave = () => {
    leaving.current = true;
    leaveRoom(code);
    saveRoom({ code: null });
    loadPage(HOME_URL, { replace: true });
  };

  const act = useCallback(
    async (action: PlayerAction) => {
      setFailure(null);
      const error = await send(action);
      // The two that end the room are told on the entry screen.
      if (error && error !== "not-in-room" && error !== "room-not-found") {
        setFailure({ error, removing: action.type === "remove" ? action.playerId : undefined });
      }
      return error;
    },
    [send],
  );
  const reorder = useCallback((order: string[]) => act({ type: "reorder", order }), [act]);
  // About a removal it names who, and goes once they are gone anyway.
  const removed = view?.players.find((player) => player.id === failure?.removing);
  const failureText =
    failure && (failure.removing ? removed && removalFailedText(removed.name) : ROOM_ERRORS[failure.error]);

  return (
    <OnlineShell theme={theme}>
      <p className="visually-hidden" aria-live="polite">
        {inMatch ? announcement : ""}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {notice}
      </p>
      {inMatch ? (
        <MatchScreen
          view={view}
          status={status}
          send={send}
          theme={theme}
          onSelectTheme={chooseTheme}
          onLeave={leave}
          onAnnounce={setAnnouncement}
          fromLobby={wasInLobby}
          notice={notice}
        />
      ) : (
        <>
          <div className="frame" inert={styling}>
            <div className="column room">
              <header className="header">
                <button type="button" className="icon-button back" aria-label="Sair da sala" onClick={leave}>
                  <BackIcon />
                </button>
                <button type="button" className="room-style" onClick={() => setStyling(true)}>
                  Trocar estilo
                </button>
              </header>
              <div role="status">{status === "lost" && !closed && <p className="room-lost">{LOST_TEXT}</p>}</div>
              {view ? (
                <Lobby
                  view={view}
                  notice={notice}
                  afterMatch={wasInMatch}
                  failure={failureText || null}
                  onReorder={reorder}
                  onAct={act}
                />
              ) : (
                status !== "lost" && <p className="lead">Abrindo a sala…</p>
              )}
            </div>
          </div>
          {styling && <StyleSheet selected={theme.id} onSelect={chooseTheme} onClose={closeStyles} />}
        </>
      )}
    </OnlineShell>
  );
}

interface LobbyProps {
  view: RoomView;
  /** For whoever has just become the host. */
  notice: string | null;
  /** It takes the place of a match that ended. */
  afterMatch: boolean;
  failure: string | null;
  onReorder: (order: string[]) => Promise<RoomError | null>;
  onAct: (action: PlayerAction) => Promise<RoomError | null>;
}

function Lobby({ view, notice, afterMatch, failure, onReorder, onAct }: LobbyProps) {
  const host = view.you === view.hostId;
  const hostName = view.players.find((player) => player.id === view.hostId)?.name ?? "o dono";
  const [starting, setStarting] = useState(false);
  /** The newest order on its way, or null. */
  const ordering = useRef<Promise<RoomError | null> | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => focusArrival(title.current), []);
  /** When it came up under a finger that may still be tapping "Nova partida". */
  const openedAt = useRef(-SETTLE_MS);
  useLayoutEffect(() => {
    if (afterMatch) openedAt.current = performance.now();
  }, [afterMatch]);

  /** One request per change, one after the other so they can't arrive out of order. */
  const reorder = useCallback(
    (order: string[]) => {
      const mine = Promise.resolve(ordering.current).then(() => onReorder(order));
      ordering.current = mine;
      void mine.then(() => {
        if (ordering.current === mine) ordering.current = null;
      });
      return mine;
    },
    [onReorder],
  );

  /** The match keeps the order it starts with, so it must be the one on screen. */
  const start = async (tap: MouseEvent) => {
    if (starting || tap.timeStamp - openedAt.current < SETTLE_MS) return;
    setStarting(true);
    let error: RoomError | null = null;
    while (ordering.current && !error) error = await ordering.current;
    if (!error) await onAct({ type: "start" });
    setStarting(false);
  };

  return (
    <main className="lobby">
      <div className="lobby-info">
        {notice && <p className="host-notice">{notice}</p>}
        <h1 ref={title} className="title" tabIndex={-1}>
          {view.name}
        </h1>
        <div className="room-code">
          <p>
            Código da sala
            <strong>{view.code}</strong>
          </p>
          <ShareButton code={view.code} />
        </div>
      </div>
      <div className="lobby-order">
        <h2>Ordem da mesa</h2>
        <p className="lead">{orderHint(host)}</p>
        <SeatingList
          players={view.players}
          you={view.you}
          hostId={view.hostId}
          onReorder={reorder}
          onRemove={(playerId) => onAct({ type: "remove", playerId })}
        />
      </div>
      <div className="lobby-end">
        {failure && (
          <p role="alert" className="room-lost">
            {failure}
          </p>
        )}
        {host ? (
          <button
            type="button"
            className="button primary"
            disabled={view.players.length < 2}
            aria-disabled={starting || undefined}
            onClick={start}
          >
            {startLabel(view.players.length)}
          </button>
        ) : (
          <p role="status" className="room-waiting">
            {waitingText(hostName)}
          </p>
        )}
      </div>
    </main>
  );
}
