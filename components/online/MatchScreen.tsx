"use client";

// A match on this phone: the table with the cup and the dice, the challenge, the reveal and the winner.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { GameTable } from "@/components/GameTable";
import { HoldButton } from "@/components/HoldButton";
import { HelpIcon, PlayersIcon } from "@/components/icons";
import { useWakeLock } from "@/hooks/useWakeLock";
import { prefersReducedMotion, vibrateForDice } from "@/lib/device";
import type { ConnectionStatus } from "@/lib/online/roomConnection";
import type { PlayerAction, RoomError, RoomView } from "@/lib/online/protocol";
import {
  LOST_TEXT,
  removalFailedText,
  ROOM_ERRORS,
  bidLead,
  bidderText,
  challengeText,
  countText,
  cupText,
  diceText,
  loserText,
  newGameText,
  resultText,
  shakeLabel,
  turnText,
  winnerText,
} from "@/lib/online/roomText";
import {
  createTable,
  diceLeft,
  foundFaces,
  resultKey,
  sceneOf,
  screenOf,
  shakeRound,
  standingAsk,
  tableReducer,
  type MatchScreen as Screen,
  type TableState,
} from "@/lib/online/table";
import type { Theme, ThemeId } from "@/lib/themes";
import { BidScreen } from "./BidScreen";
import { MatchRulesSheet } from "./MatchRulesSheet";
import { PlayersSheet } from "./PlayersSheet";
import { RevealScreen } from "./RevealScreen";
import { StyleSheet } from "./StyleSheet";

/** Long enough that a stray tap doesn't challenge. */
const CHALLENGE_HOLD_MS = 1200;
/** How long after the screen changes the buttons that move on stay deaf: a double tap's second one. */
export const SETTLE_MS = 500;

interface MatchScreenProps {
  view: RoomView;
  status: ConnectionStatus;
  send: (action: PlayerAction) => Promise<RoomError | null>;
  theme: Theme;
  onSelectTheme: (id: ThemeId) => void;
  onLeave: () => void;
  /** What changed, for screen readers: said from a place that outlives these screens. */
  onAnnounce: (text: string) => void;
  /** It takes the lobby's place, rather than being what the phone opened into. */
  fromLobby: boolean;
  /** For whoever has just become the host. */
  notice: string | null;
}

/** Nobody asked for the dice a phone opens with. */
const openTable = (view: RoomView): TableState =>
  tableReducer(createTable(), { type: "view", view, now: 0, time: 0, reducedMotion: false });

export function MatchScreen(props: MatchScreenProps) {
  const { view: latest, status, send, theme, onSelectTheme, onLeave, onAnnounce, fromLobby, notice } = props;
  const [table, dispatch] = useReducer(tableReducer, latest, openTable);
  const view = table.view!;
  /** The bid being corrected, or null. */
  const [correctedBid, setCorrectedBid] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"rules" | "style" | "players" | null>(null);
  useWakeLock();

  useLayoutEffect(() => {
    if (table.view === latest) return;
    const reducedMotion = prefersReducedMotion();
    const time = Date.now();
    if (reducedMotion && latest.roll && standingAsk(table.asked, time)?.round === latest.round) vibrateForDice(1);
    dispatch({ type: "view", view: latest, now: performance.now(), time, reducedMotion });
  }, [latest, table]);

  // The correction is over once the server has another bid (a saved one may get no answer), someone shakes, or the
  // host is someone else.
  const bidNow = JSON.stringify(view.challenge?.bid ?? null);
  const correcting = view.canCorrect && correctedBid === bidNow;
  if (correctedBid !== null && !correcting) setCorrectedBid(null);

  // --- What the player taps. One at a time. ---

  /** What an answer is about: a failure is only shown while nothing has happened since. */
  const situation = JSON.stringify([view.phase, view.round, view.roll !== null, view.challenge, view.winner]);
  const [failure, setFailure] = useState<{ text: string; situation: string; removing?: string } | null>(null);
  /** One about removing someone lasts while they are here: with no answer, it may have been done. */
  const relevant =
    failure && (failure.removing ? latest.players.some(({ id }) => id === failure.removing) : failure.situation === situation);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const [lastStatus, setLastStatus] = useState(status);
  if (status !== lastStatus) {
    setLastStatus(status);
    // A correction stays on screen: only this says it may not have been saved.
    if (status === "live" && (!correcting || failure?.removing)) setFailure(null);
  }

  const act = async (action: PlayerAction): Promise<RoomError | null> => {
    if (busy.current) return "busy";
    busy.current = true;
    setSending(true);
    setFailure(null);
    const error = await send(action);
    busy.current = false;
    setSending(false);
    // The two that end the room are told on the entry screen.
    if (error && error !== "not-in-room" && error !== "room-not-found") {
      const removing = action.type === "remove" ? action.playerId : undefined;
      const removed = view.players.find((player) => player.id === removing);
      setFailure({ text: removed ? removalFailedText(removed.name) : ROOM_ERRORS[error], situation, removing });
    }
    return error;
  };

  const shake = async () => {
    if (busy.current) return;
    const round = shakeRound(view);
    dispatch({ type: "asked", round, time: Date.now() });
    const error = await act({ type: "shake", round });
    // With no answer, the shake may have happened: the dice that come are still the ones asked for.
    if (error && error !== "unavailable") dispatch({ type: "refused" });
  };

  const seeResult = () => dispatch({ type: "seen", result: resultKey(view) });

  const correct = () => setCorrectedBid(bidNow);
  const stopCorrecting = () => {
    setCorrectedBid(null);
    setFailure(null);
  };

  // --- What is on screen. ---

  const screen: Screen = screenOf(view, table, correcting);
  const scene = useMemo(() => sceneOf(view, table), [view, table]);
  const { you, challenge, winner } = view;
  const host = you === view.hostId;
  // Someone else is the host now: the sheet is no longer for this phone.
  if (sheet === "players" && !host) setSheet(null);
  if (failure?.removing && !host) setFailure(null);
  const onTable = screen === "cup" || screen === "winner";
  const { title, lead } = screen === "winner" ? winnerText(view) : cupText(view, scene);
  const bidding = screen === "bid" && challenge;
  const bidTitle = bidding ? (correcting ? "Corrigir aposta" : challengeText(challenge, you)) : "";
  const bidText = bidding ? bidLead(challenge, you, correcting) : "";

  let said = `${title}. ${lead}`;
  if (bidding) said = `${bidTitle}. ${bidText}`;
  else if (screen === "reveal" && challenge?.bid) {
    const { bid } = challenge;
    said =
      view.phase === "result"
        ? `${loserText(challenge, you)}. ${resultText(challenge, you)}`
        : `${bidderText(challenge, you)} ${diceText(bid.count)} ${bid.face}. ${countText(challenge, foundFaces(view).length, view.palifico)}. ${turnText(challenge, you)}`;
  }
  // --- Taps. ---

  const changedAt = useRef(0);
  // A new host gets buttons where others were, too.
  useLayoutEffect(() => {
    changedAt.current = performance.now();
  }, [screen, view.phase, host]);

  // A button waiting for an answer keeps the focus and takes no tap. One that moves on, or can't be undone, may have
  // just been born under the finger: it lets a moment pass after the screen changes.
  const ignoreTap = (event: MouseEvent) => {
    const button = (event.target as Element).closest("button");
    if (!button) return;
    const settling = button.hasAttribute("data-settle") && event.timeStamp - changedAt.current < SETTLE_MS;
    if (settling || button.getAttribute("aria-disabled") === "true") event.stopPropagation();
  };

  // --- Focus. ---

  const root = useRef<HTMLDivElement>(null);
  const focused = useRef<HTMLElement | null>(null);
  const hadSheet = useRef(false);
  /** The button the open sheet came from. */
  const opener = useRef("[data-help]");
  const closeSheet = useCallback(() => setSheet(null), []);
  // What failed there has been read. A failure that comes later is shown above the screen.
  const closePlayers = useCallback(() => {
    setSheet(null);
    setFailure((failure) => (failure?.removing ? null : failure));
  }, []);

  /** The title that has just taken the focus, and so is being read out already. */
  const titleRead = useRef("");
  const focusTitle = () => {
    const title = root.current?.querySelector<HTMLElement>("h1");
    title?.focus();
    titleRead.current = title?.textContent ?? "";
  };

  // The lobby is gone with whatever had the focus there.
  const arriving = useRef(fromLobby);
  useEffect(() => {
    if (!arriving.current) return;
    arriving.current = false;
    focusTitle();
  }, []);

  useEffect(() => {
    if (sheet) {
      hadSheet.current = true;
      opener.current = sheet === "players" ? "[data-players]" : "[data-help]";
    } else if (hadSheet.current) {
      // The screen under a sheet may be another one by now, and the button gone.
      hadSheet.current = false;
      const find = (selector: string) => root.current?.querySelector<HTMLElement>(selector);
      (find(opener.current) ?? find("[data-help]"))?.focus();
    }
  }, [sheet]);

  // When the button just used is gone, the title takes the focus instead of nothing.
  useEffect(() => {
    const element = focused.current;
    if (sheet || !element || (element.isConnected && element.getClientRects().length > 0)) return;
    focused.current = null;
    focusTitle();
  });

  // After the focus has moved: a title it took is left out of what is announced, so it is not read twice.
  const lastSaid = useRef("");
  useEffect(() => {
    const before = lastSaid.current;
    lastSaid.current = said;
    // Only the line under the title is gone: the title alone is nothing new.
    if (before !== said && before.startsWith(said)) return onAnnounce("");
    const read = `${titleRead.current}. `;
    onAnnounce(said.startsWith(read) ? said.slice(read.length) : said);
  }, [said, onAnnounce]);
  useEffect(() => {
    titleRead.current = "";
  });

  // Above every screen: the round, the rules, and what went wrong.
  const top = (
    <div className="match-top">
      <header className="header">
        <span className="round">Rodada {view.round}</span>
        <div className="header-tools">
          {host && (
            <button
              type="button"
              className="icon-button"
              aria-label="Ver jogadores"
              data-players
              onClick={() => setSheet("players")}
            >
              <PlayersIcon />
            </button>
          )}
          <button type="button" className="icon-button" aria-label="Ver regras" data-help onClick={() => setSheet("rules")}>
            <HelpIcon />
          </button>
        </div>
      </header>
      {notice && <p className="host-notice">{notice}</p>}
      <div role="status">{status === "lost" && <p className="room-lost">{LOST_TEXT}</p>}</div>
      {relevant && !(failure.removing && sheet === "players") && (
        <p role="alert" className="room-lost">
          {failure.text}
        </p>
      )}
    </div>
  );

  let actions = null;
  if (screen === "winner") {
    actions = host ? (
      <>
        {view.canCorrect && (
          <button type="button" className="button plain" onClick={correct}>
            Corrigir aposta
          </button>
        )}
        <button
          type="button"
          className="button primary"
          data-settle
          aria-disabled={sending || undefined}
          onClick={() => act({ type: "newGame" })}
        >
          Nova partida
        </button>
      </>
    ) : (
      <>
        <p className="room-waiting">{newGameText(view)}</p>
        <button type="button" className="button plain" data-settle onClick={onLeave}>
          Sair da sala
        </button>
      </>
    );
  } else if (scene.phase === "rolling" || (scene.phase === "ready" && view.phase === "round" && !view.sittingOut)) {
    const rolling = scene.phase === "rolling";
    actions = (
      <button type="button" className="button primary" aria-disabled={rolling || sending || undefined} onClick={shake}>
        {rolling ? "Chacoalhando…" : "Chacoalhar"}
      </button>
    );
  } else if (scene.phase === "table" && view.phase === "round") {
    actions = (
      <div className="hand-actions">
        <button
          type="button"
          className="button primary"
          onClick={() => dispatch({ type: scene.covered ? "uncover" : "cover" })}
        >
          {scene.covered ? "Ver dados" : "Tampar"}
        </button>
        <HoldButton
          className="button light challenge"
          hint="Segure para duvidar"
          holdMs={CHALLENGE_HOLD_MS}
          disabled={!view.everyoneShook}
          busy={sending}
          onConfirm={() => act({ type: "challenge", round: view.round })}
        >
          Duvidar
        </HoldButton>
      </div>
    );
  } else if (scene.phase === "out" && view.phase !== "bid") {
    actions = (
      <>
        {view.canCorrect && (
          <button type="button" className="button plain" onClick={correct}>
            Corrigir aposta
          </button>
        )}
        <HoldButton className="button plain" hint="Segure para sair" onConfirm={onLeave}>
          Sair da sala
        </HoldButton>
      </>
    );
  }

  const winnerDice = winner && winner.id !== you ? `Dados de ${winner.name}` : undefined;

  return (
    <div ref={root} onFocus={(event) => (focused.current = event.target as HTMLElement)} onClickCapture={ignoreTap}>
      <div className="match-view" inert={sheet !== null}>
        {/* Kept while hidden: one 3D table for the whole match. */}
        <div hidden={!onTable}>
          <GameTable
            theme={theme}
            state={scene}
            dispatch={dispatch}
            plainAce={view.palifico}
            diceLabel={winnerDice}
            actions={onTable && <div className="actions">{actions}</div>}
          >
            {onTable && (
              <>
                {top}
                <div className="status">
                  <h1 className="title" tabIndex={-1}>
                    {title}
                  </h1>
                  {lead && <p className="lead">{lead}</p>}
                </div>
              </>
            )}
          </GameTable>
        </div>

        {bidding && (
          <BidScreen
            key={`${view.round} ${challenge.by.id} ${correcting}`}
            top={top}
            title={bidTitle}
            lead={bidText}
            challenge={challenge}
            correcting={correcting}
            palifico={view.palifico}
            sending={sending}
            onConfirm={async (bid) => {
              const error = await act({ type: "setBid", round: view.round, bid });
              // By the time of a late answer, another correction may be open.
              if (!error) setCorrectedBid((now) => (now === correctedBid ? null : now));
            }}
            onCancel={() => (correcting ? stopCorrecting() : act({ type: "cancelChallenge", round: view.round }))}
          />
        )}

        {screen === "reveal" && (
          <RevealScreen
            top={top}
            view={view}
            sending={sending}
            nextLabel={winner ? "Ver quem venceu" : diceLeft(view) > 0 ? shakeLabel(diceLeft(view)) : "Continuar assistindo"}
            onReveal={(playerId) => act({ type: "reveal", round: view.round, playerId })}
            onCorrect={correct}
            onNext={() => (!winner && diceLeft(view) > 0 ? shake() : seeResult())}
          />
        )}
      </div>

      {sheet === "rules" && (
        <MatchRulesSheet onClose={closeSheet} onChangeStyle={() => setSheet("style")} onLeave={onLeave} />
      )}
      {sheet === "style" && <StyleSheet selected={theme.id} onSelect={onSelectTheme} onClose={closeSheet} />}
      {sheet === "players" && (
        // From the latest view: the focus follows a row as soon as it goes.
        <PlayersSheet
          view={latest}
          busy={sending}
          failure={relevant && failure.removing ? failure.text : null}
          onRemove={(playerId) => act({ type: "remove", playerId })}
          onClose={closePlayers}
        />
      )}
    </div>
  );
}
