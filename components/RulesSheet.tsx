"use client";

import { useEffect } from "react";
import { CloseIcon } from "./icons";

interface RulesSheetProps {
  onClose: () => void;
  onRestart: () => void;
}

const RULES = [
  {
    title: "Aposte",
    text: "Diga quantos dados de um número existem na mesa toda, como “seis dados 4”. O próximo aumenta ou duvida.",
  },
  {
    title: "Duvide",
    text: "Todos mostram os dados. Se a aposta falhou, quem apostou perde um dado. Se valia, perde quem duvidou.",
  },
  {
    title: "Crave",
    text: "Acha que a aposta é exata? Acertou, ganha um dado, até o máximo de 5. Errou, perde um.",
  },
  {
    title: "O 1 é coringa",
    text: "Ele conta como qualquer número. Só não vale na rodada palifico, quando alguém chega ao último dado.",
  },
];

/**
 * Bottom sheet with the rules and "Recomeçar partida". It is a plain overlay
 * rather than a native <dialog> so the glass style can blur the table behind
 * it; the caller makes the rest of the screen inert while it is open.
 */
export function RulesSheet({ onClose, onRestart }: RulesSheetProps) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="veil"
      onClick={(event) => {
        // A tap on the veil around the sheet closes it.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="rules-title">
        <div className="sheet-header">
          <h2 id="rules-title">Como se joga</h2>
          <button type="button" className="icon-button end" aria-label="Fechar regras" onClick={onClose} autoFocus>
            <CloseIcon />
          </button>
        </div>
        {RULES.map((rule) => (
          <div key={rule.title}>
            <h3>{rule.title}</h3>
            <p>{rule.text}</p>
          </div>
        ))}
        <button type="button" className="restart" onClick={onRestart}>
          Recomeçar partida
        </button>
      </section>
    </div>
  );
}
