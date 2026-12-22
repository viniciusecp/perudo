"use client";

import type { Choice } from "@/lib/game";
import { DiceChoices } from "./DiceChoices";
import { Sheet } from "./Sheet";

interface CorrectionSheetProps {
  /** Dice held in the previous round. */
  previousCount: number;
  /** The choice made at the end of it. */
  selected: Choice;
  onChoose: (choice: Choice) => void;
  onClose: () => void;
}

/** Fixes a wrong end-of-round choice after the next round has already been rolled. */
export function CorrectionSheet({ previousCount, selected, onChoose, onClose }: CorrectionSheetProps) {
  return (
    <Sheet title="Corrigir dados" closeLabel="Fechar correção" onClose={onClose}>
      <p>
        Na rodada passada você tinha {previousCount} {previousCount === 1 ? "dado" : "dados"}. O que devia ter acontecido?
        Os números já sorteados não mudam.
      </p>
      <DiceChoices
        label="O que devia ter acontecido com seus dados"
        diceCount={previousCount}
        selected={selected}
        min={1}
        onChoose={onChoose}
      />
    </Sheet>
  );
}
