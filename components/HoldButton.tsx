"use client";

// A button that acts only after being held down for a moment, so a stray tap
// can't trigger it. A fill sweeps across while it is held; letting go early
// cancels and says to hold it instead. Works with a finger, a mouse, or
// Space/Enter held on a keyboard.

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { vibrate } from "@/lib/device";

const DEFAULT_HOLD_MS = 2000;
/** How long "hold to confirm" stays on the button after a tap that was too short. */
const HINT_MS = 1600;

interface HoldButtonProps {
  className?: string;
  /** Shown on the button after a press that was too short. */
  hint: string;
  /** How long to hold, in milliseconds. */
  holdMs?: number;
  onConfirm: () => void;
  children: ReactNode;
}

export function HoldButton({ className, hint, holdMs = DEFAULT_HOLD_MS, onConfirm, children }: HoldButtonProps) {
  const [holding, setHolding] = useState(false);
  const [hinting, setHinting] = useState(false);
  const held = useRef(false);
  const timer = useRef(0);
  const hintTimer = useRef(0);
  const confirm = useRef(onConfirm);

  useEffect(() => {
    confirm.current = onConfirm;
  }, [onConfirm]);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(hintTimer.current);
    },
    [],
  );

  const start = () => {
    if (held.current) return;
    held.current = true;
    window.clearTimeout(hintTimer.current);
    setHinting(false);
    setHolding(true);
    timer.current = window.setTimeout(() => {
      held.current = false;
      setHolding(false);
      vibrate(20);
      confirm.current();
    }, holdMs);
  };

  const showHint = () => {
    setHinting(true);
    window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHinting(false), HINT_MS);
  };

  const cancel = () => {
    if (!held.current) return;
    held.current = false;
    window.clearTimeout(timer.current);
    setHolding(false);
    showHint();
  };

  const isActivationKey = (event: KeyboardEvent) => event.key === " " || event.key === "Enter";

  return (
    <button
      type="button"
      className={`hold-button ${className ?? ""}`}
      data-holding={holding || undefined}
      style={{ "--hold-ms": `${holdMs}ms` } as CSSProperties}
      onPointerDown={(event) => {
        if (event.button === 0) start();
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={cancel}
      onKeyDown={(event) => {
        if (!isActivationKey(event)) return;
        event.preventDefault();
        if (!event.repeat) start();
      }}
      onKeyUp={(event) => {
        if (!isActivationKey(event)) return;
        event.preventDefault();
        cancel();
      }}
      // A click alone (no hold) only explains what to do.
      onClick={(event) => {
        if (event.detail === 0 && !held.current) showHint();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span className="hold-fill" aria-hidden="true" />
      <span className="hold-label">{hinting ? hint : children}</span>
      <span className="visually-hidden">, segure para confirmar</span>
    </button>
  );
}
