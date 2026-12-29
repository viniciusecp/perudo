"use client";

import { HoldButton } from "@/components/HoldButton";
import { Sheet } from "@/components/Sheet";

const RULES = [
  [
    "Aposte",
    "Na sua vez, diga em voz alta quantos dados de um número existem na mesa toda, como “seis dados 4”. O próximo aumenta ou duvida.",
  ],
  ["Duvide", "Só na sua vez: segure “Duvidar”. A aposta duvidada é a de quem joga antes de você."],
  [
    "Revele",
    "Um de cada vez, começando por quem duvidou. Se a aposta falhou, quem apostou perde um dado. Se valia, perde quem duvidou.",
  ],
  [
    "O 1 é coringa",
    "Ele conta como qualquer número. Só não vale na rodada palifico, quando alguém chega ao último dado.",
  ],
];

interface MatchRulesSheetProps {
  onClose: () => void;
  onChangeStyle: () => void;
  onLeave: () => void;
}

/** The rules during a match, with the way out of the room. */
export function MatchRulesSheet({ onClose, onChangeStyle, onLeave }: MatchRulesSheetProps) {
  return (
    <Sheet title="Como se joga" closeLabel="Fechar" onClose={onClose}>
      {RULES.map(([name, text]) => (
        <div key={name}>
          <h3>{name}</h3>
          <p>{text}</p>
        </div>
      ))}
      <div className="sheet-row">
        <button type="button" className="sheet-button" onClick={onChangeStyle}>
          Trocar estilo
        </button>
        {/* Whoever leaves a match can't come back, so a stray tap must not do it. */}
        <HoldButton className="sheet-button" hint="Segure para sair" onConfirm={onLeave}>
          Sair da sala
        </HoldButton>
      </div>
    </Sheet>
  );
}
