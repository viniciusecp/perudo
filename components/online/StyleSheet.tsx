"use client";

import { CheckIcon } from "@/components/icons";
import { Sheet } from "@/components/Sheet";
import { THEMES, THEME_ORDER, type ThemeId } from "@/lib/themes";

interface StyleSheetProps {
  selected: ThemeId;
  onSelect: (id: ThemeId) => void;
  onClose: () => void;
}

/** Changing the style without leaving the room. */
export function StyleSheet({ selected, onSelect, onClose }: StyleSheetProps) {
  return (
    <Sheet title="Trocar estilo" closeLabel="Fechar" onClose={onClose}>
      <div className="sheet-actions" role="group" aria-label="Estilos do jogo">
        {THEME_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            className="sheet-button sheet-style"
            aria-pressed={selected === id}
            onClick={() => onSelect(id)}
          >
            {THEMES[id].name}
            {selected === id && <CheckIcon />}
          </button>
        ))}
      </div>
      <p>Muda só no seu celular.</p>
    </Sheet>
  );
}
