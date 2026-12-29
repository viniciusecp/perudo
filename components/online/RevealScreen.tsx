"use client";

// The dice of the round shown one person at a time, counted towards the bid, and then who loses a die.

import { useEffect, useRef, type ReactNode } from "react";
import type { RoomView } from "@/lib/online/protocol";
import { matchesBid } from "@/lib/online/room";
import { bidderText, countText, diceText, loserText, resultText, turnText } from "@/lib/online/roomText";
import { foundFaces } from "@/lib/online/table";
import { Die } from "./Die";

interface RevealScreenProps {
  top: ReactNode;
  view: RoomView;
  sending: boolean;
  /** The button that goes on from the result. */
  nextLabel: string;
  onReveal: (playerId: string) => void;
  onCorrect: () => void;
  onNext: () => void;
}

export function RevealScreen({ top, view, sending, nextLabel, onReveal, onCorrect, onNext }: RevealScreenProps) {
  const { you, palifico } = view;
  const challenge = view.challenge!;
  const { by, against, bid, hands, turn, loser } = challenge;
  const done = view.phase === "result";
  const found = foundFaces(view);
  const turnName = hands.find((hand) => hand.id === turn)?.name;
  // Only the host is told who is without connection, and may show their dice.
  const away = turn !== you && view.players.find((player) => player.id === turn)?.away;
  const current = useRef<HTMLLIElement>(null);

  // With many players, whoever is revealing stays in sight.
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [turn, loser]);

  return (
    <div className="frame">
      <div className="column match reveal">
        {top}
        <main>
          {done ? (
            <>
              <h1 className="title" tabIndex={-1}>
                {loserText(challenge, you)}
              </h1>
              <p className="lead">{resultText(challenge, you)}</p>
            </>
          ) : (
            <>
              <p className="reveal-who">{bidderText(challenge, you)}</p>
              <div className="reveal-bid">
                <h1 className="title" tabIndex={-1}>
                  {diceText(bid!.count)}
                </h1>
                <Die face={bid!.face} size={40} wild={!palifico} />
              </div>
            </>
          )}

          <div className="reveal-trail" tabIndex={-1} aria-hidden="true">
            {Array.from({ length: Math.max(bid!.count, found.length) }, (_, i) => (
              <Die key={i} face={found[i] ?? null} size={29} wild={!palifico} />
            ))}
          </div>
          {!done && <p className="reveal-count">{countText(challenge, found.length, palifico)}</p>}

          <ol className="reveal-hands" aria-label="Dados revelados">
            {hands.map((hand) => {
              const loses = loser === hand.id;
              const revealing = !done && turn === hand.id;
              const note = loses ? "perde um dado" : hand.id === by.id ? "duvidou" : hand.id === against.id ? "apostou" : "";
              return (
                <li
                  key={hand.id}
                  ref={revealing || loses ? current : undefined}
                  data-current={revealing || loses || undefined}
                  data-loses={loses || undefined}
                >
                  <span className="reveal-player">
                    <span className="reveal-name">{hand.id === you ? "Você" : hand.name}</span>
                    <span className="reveal-note">{note}</span>
                  </span>
                  {hand.faces ? (
                    <span className="reveal-dice">
                      {hand.faces.map((face, i) => {
                        const counts = matchesBid(face, bid!, palifico);
                        return <Die key={i} face={face} size={34} wild={!palifico} counted={counts} dimmed={!counts} />;
                      })}
                    </span>
                  ) : (
                    <span className="reveal-state" data-turn={revealing || undefined}>
                      {hand.skipped ? "Saiu da sala" : !revealing ? "Tampado" : hand.id === you ? "Sua vez" : "Revelando…"}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="match-end">
            {!done &&
              (turn === you ? (
                <button
                  type="button"
                  className="button primary"
                  aria-disabled={sending || undefined}
                  onClick={() => onReveal(you)}
                >
                  Revelar meus dados
                </button>
              ) : away && turn ? (
                <>
                  <p className="match-wait">{turnName} está sem conexão.</p>
                  <button
                    type="button"
                    className="button plain"
                    aria-disabled={sending || undefined}
                    onClick={() => onReveal(turn)}
                  >
                    Revelar os dados de {turnName}
                  </button>
                </>
              ) : (
                <p className="room-waiting">{turnText(challenge, you)}</p>
              ))}
            {done && view.canCorrect && (
              <button type="button" className="button plain" onClick={onCorrect}>
                Corrigir aposta
              </button>
            )}
            {done && (
              <button
                type="button"
                className="button primary"
                data-settle
                aria-disabled={sending || undefined}
                onClick={onNext}
              >
                {nextLabel}
              </button>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
