"use client";

import type { Dispatch, ReactNode } from "react";
import { useTableRenderer } from "@/hooks/useTableRenderer";
import { diceAfterChoice, type GameAction, type GameState } from "@/lib/game";
import type { Theme } from "@/lib/themes";
import { FlatTable } from "./FlatTable";

interface GameTableProps {
  theme: Theme;
  state: GameState;
  dispatch: Dispatch<GameAction>;
  /** Something is open over the screen. */
  inert?: boolean;
  /** What goes above the table... */
  children: ReactNode;
  /** ...and below it. */
  actions: ReactNode;
}

/** The table with the cup and the dice, in 3D or flat, between what the screen puts above and below. */
export function GameTable({ theme, state, dispatch, inert, children, actions }: GameTableProps) {
  const { canvas, area, drawable } = useTableRenderer(theme, state, dispatch);
  const showsDice = (state.phase === "table" && !state.covered) || state.phase === "end";
  const visibleFaces = showsDice ? state.roll.faces.slice(0, diceAfterChoice(state)) : [];

  return (
    <>
      <canvas ref={canvas} className="table-canvas" aria-hidden="true" />
      <div className="frame" inert={inert}>
        <div className="column game">
          {children}

          {visibleFaces.length > 0 && (
            <ul className="visually-hidden" aria-label="Seus dados">
              {visibleFaces.map((face, i) => (
                <li key={i}>Dado {face}</li>
              ))}
            </ul>
          )}

          <div ref={area} className="table-area">
            {!drawable && <FlatTable theme={theme} state={state} />}
          </div>

          {actions}
        </div>
      </div>
    </>
  );
}
