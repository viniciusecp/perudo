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
  /** The 1 looks like any other number: it is not wild in this round. */
  plainAce?: boolean;
  /** Whose dice these are, said to screen readers. */
  diceLabel?: string;
  /** What goes above the table... */
  children: ReactNode;
  /** ...and below it. */
  actions: ReactNode;
}

/** The table with the cup and the dice, in 3D or flat, between what the screen puts above and below. */
export function GameTable(props: GameTableProps) {
  const { theme, state, dispatch, inert, plainAce, diceLabel = "Seus dados", children, actions } = props;
  const { canvas, area, drawable } = useTableRenderer(theme, state, dispatch, plainAce);
  const showsDice = (state.phase === "table" && !state.covered) || state.phase === "end";
  const visibleFaces = showsDice ? state.roll.faces.slice(0, diceAfterChoice(state)) : [];

  return (
    <>
      <canvas ref={canvas} className="table-canvas" aria-hidden="true" />
      <div className="frame" inert={inert}>
        <div className="column game">
          {children}

          {visibleFaces.length > 0 && (
            <ul className="visually-hidden" aria-label={diceLabel}>
              {visibleFaces.map((face, i) => (
                <li key={i}>Dado {face}</li>
              ))}
            </ul>
          )}

          <div ref={area} className="table-area">
            {!drawable && <FlatTable theme={theme} state={state} plainAce={plainAce} />}
          </div>

          {actions}
        </div>
      </div>
    </>
  );
}
