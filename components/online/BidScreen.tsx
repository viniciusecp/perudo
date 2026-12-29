"use client";

// Where the host writes down the bid that was challenged, or corrects it.

import { useState, type ReactNode } from "react";
import { MinusIcon, PlusIcon } from "@/components/icons";
import type { Bid, ChallengeView } from "@/lib/online/protocol";
import { Die } from "./Die";

const FACES = [1, 2, 3, 4, 5, 6];

interface BidScreenProps {
  top: ReactNode;
  title: string;
  lead: string;
  challenge: ChallengeView;
  correcting: boolean;
  palifico: boolean;
  sending: boolean;
  onConfirm: (bid: Bid) => void;
  /** Cancels the challenge, or goes back without correcting. */
  onCancel: () => void;
}

export function BidScreen(props: BidScreenProps) {
  const { top, title, lead, challenge, correcting, palifico, sending, onConfirm, onCancel } = props;
  const [count, setCount] = useState(() => (correcting && challenge.bid ? challenge.bid.count : 1));
  const [face, setFace] = useState(() => (correcting ? (challenge.bid?.face ?? null) : null));
  // Someone may leave with their dice while this is open.
  const shown = Math.min(count, challenge.largestBid);

  return (
    <div className="frame">
      <div className="column match bid">
        {top}
        <main>
          <h1 className="title" tabIndex={-1}>
            {title}
          </h1>
          <p className="lead">{lead}</p>
          <div className="bid-choices">
            <h2>Quantos dados</h2>
            <div className="bid-count">
              <button
                type="button"
                className="button light"
                aria-label="Um dado a menos"
                disabled={shown <= 1}
                onClick={() => setCount(shown - 1)}
              >
                <MinusIcon />
              </button>
              <output aria-live="polite">{shown}</output>
              <button
                type="button"
                className="button light"
                aria-label="Um dado a mais"
                disabled={shown >= challenge.largestBid}
                onClick={() => setCount(shown + 1)}
              >
                <PlusIcon />
              </button>
            </div>
            <h2>De qual número</h2>
            <div className="bid-faces" role="group" aria-label="Número da aposta">
              {FACES.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-label={`Número ${value}`}
                  aria-pressed={face === value}
                  onClick={() => setFace(value)}
                >
                  <Die face={value} size={48} wild={!palifico} />
                </button>
              ))}
            </div>
          </div>
          <div className="match-end">
            <button
              type="button"
              className="button primary"
              disabled={face === null}
              aria-disabled={sending || undefined}
              onClick={() => face !== null && onConfirm({ count: shown, face })}
            >
              {correcting ? "Salvar correção" : "Confirmar aposta"}
            </button>
            <button
              type="button"
              className="button plain"
              aria-disabled={(!correcting && sending) || undefined}
              onClick={onCancel}
            >
              {correcting ? "Voltar" : "Foi engano, cancelar dúvida"}
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
