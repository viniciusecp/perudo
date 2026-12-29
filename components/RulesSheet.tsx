"use client";

import { HoldButton } from "./HoldButton";
import { Sheet } from "./Sheet";

interface RulesSheetProps {
  onClose: () => void;
  onChangeStyle: () => void;
  onRestart: () => void;
  onHome: () => void;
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

/** The rules, plus the actions for the whole game: change its style, start over or give it up. */
export function RulesSheet({ onClose, onChangeStyle, onRestart, onHome }: RulesSheetProps) {
  return (
    <Sheet title="Como se joga" closeLabel="Fechar regras" onClose={onClose}>
      {RULES.map((rule) => (
        <div key={rule.title}>
          <h3>{rule.title}</h3>
          <p>{rule.text}</p>
        </div>
      ))}
      <div className="sheet-actions">
        <button type="button" className="sheet-button" onClick={onChangeStyle}>
          Trocar estilo
        </button>
        <HoldButton className="sheet-button" hint="Segure para recomeçar" onConfirm={onRestart}>
          Recomeçar partida
        </HoldButton>
        <HoldButton className="sheet-button" hint="Segure para voltar" onConfirm={onHome}>
          Voltar ao início
        </HoldButton>
      </div>
    </Sheet>
  );
}
