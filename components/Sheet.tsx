"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CloseIcon } from "./icons";

interface SheetProps {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Bottom sheet over the game. It is a plain overlay rather than a native
 * <dialog> so the glass style can blur the table behind it; the caller makes
 * the rest of the screen inert while it is open.
 */
export function Sheet({ title, closeLabel, onClose, children }: SheetProps) {
  // Read before the sheet takes the focus, to give it back.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [onClose, opener]);

  return (
    <div
      className="veil"
      onClick={(event) => {
        // A tap on the veil around the sheet closes it.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div className="sheet-header">
          <h2 id="sheet-title">{title}</h2>
          <button type="button" className="icon-button end" aria-label={closeLabel} onClick={onClose} autoFocus>
            <CloseIcon />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
