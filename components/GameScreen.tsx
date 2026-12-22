"use client";

import { useCallback, useState, type Dispatch } from "react";
import { useTableRenderer } from "@/hooks/useTableRenderer";
import { useWakeLock } from "@/hooks/useWakeLock";
import { prefersReducedMotion, vibrateForDice } from "@/lib/device";
import {
  correctableChoice,
  diceAfterChoice,
  randomRoll,
  type Choice,
  type GameAction,
  type GameState,
} from "@/lib/game";
import { shakeLabel, statusText } from "@/lib/gameText";
import type { Theme } from "@/lib/themes";
import { CorrectionSheet } from "./CorrectionSheet";
import { DiceChoices } from "./DiceChoices";
import { FlatTable } from "./FlatTable";
import { HoldButton } from "./HoldButton";
import { BackIcon, HelpIcon } from "./icons";
import { RulesSheet } from "./RulesSheet";

interface GameScreenProps {
  theme: Theme;
  state: GameState;
  dispatch: Dispatch<GameAction>;
  onChangeStyle: () => void;
}

export function GameScreen({ theme, state, dispatch, onChangeStyle }: GameScreenProps) {
  const { canvas, area, drawable } = useTableRenderer(theme, state, dispatch);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  useWakeLock();

  const shake = useCallback(() => {
    const reducedMotion = prefersReducedMotion();
    const leaving = state.phase === "end" && diceAfterChoice(state) === 0;
    dispatch({ type: "shake", roll: randomRoll(), now: performance.now(), reducedMotion });
    if (reducedMotion && !leaving) vibrateForDice(1);
  }, [state, dispatch]);

  const closeRules = useCallback(() => setRulesOpen(false), []);
  const restart = useCallback(() => {
    dispatch({ type: "restart" });
    setRulesOpen(false);
  }, [dispatch]);
  const endRound = useCallback(() => dispatch({ type: "endRound" }), [dispatch]);
  const closeCorrection = useCallback(() => setCorrecting(false), []);

  const { title, lead } = statusText(state);
  const showsDice = (state.phase === "table" && !state.covered) || state.phase === "end";
  const visibleFaces = showsDice ? state.roll.faces.slice(0, diceAfterChoice(state)) : [];
  const lastChoice = correctableChoice(state);
  const correct = (choice: Choice) => {
    dispatch({ type: "correct", choice });
    setCorrecting(false);
  };

  return (
    <>
      <canvas ref={canvas} className="table-canvas" aria-hidden="true" />
      <div className="frame" inert={rulesOpen || correcting}>
        <div className="column game">
          <header className="header">
            <div className="header-start">
              {state.phase === "end" && (
                <button
                  type="button"
                  className="icon-button back"
                  aria-label="Voltar para os dados"
                  onClick={() => dispatch({ type: "backToHand" })}
                >
                  <BackIcon />
                </button>
              )}
              <span className="round">Rodada {state.round}</span>
            </div>
            <div className="header-end">
              {lastChoice !== null && (
                <button type="button" className="text-button" onClick={() => setCorrecting(true)}>
                  Corrigir dados
                </button>
              )}
              <button
                type="button"
                className="icon-button end"
                aria-label="Ver regras"
                onClick={() => setRulesOpen(true)}
              >
                <HelpIcon />
              </button>
            </div>
          </header>

          <div className="status" aria-live="polite">
            <h1 className="title">{title}</h1>
            {lead && <p className="lead">{lead}</p>}
          </div>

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

          <div className="actions">
            {state.phase === "end" && (
              <DiceChoices
                label="O que acontece com seus dados"
                diceCount={state.diceCount}
                selected={state.choice}
                min={0}
                onChoose={(choice) => dispatch({ type: "choose", choice })}
              />
            )}

            {(state.phase === "ready" || state.phase === "rolling" || state.phase === "end") && (
              <button type="button" className="button primary" disabled={state.phase === "rolling"} onClick={shake}>
                {shakeLabel(state)}
              </button>
            )}

            {state.phase === "table" && !state.covered && (
              <div className="hand-actions">
                <button type="button" className="button light" onClick={() => dispatch({ type: "cover" })}>
                  Tampar
                </button>
                <HoldButton className="button dark" hint="Segure para terminar" onConfirm={endRound}>
                  Terminar rodada
                </HoldButton>
              </div>
            )}

            {state.phase === "table" && state.covered && (
              <button type="button" className="button dark" onClick={() => dispatch({ type: "uncover" })}>
                Ver meus dados
              </button>
            )}

            {state.phase === "out" && (
              <>
                <button type="button" className="button plain" onClick={() => dispatch({ type: "returnFromOut" })}>
                  Foi engano, voltar
                </button>
                <button type="button" className="button primary" onClick={restart}>
                  Nova partida
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {rulesOpen && <RulesSheet onClose={closeRules} onChangeStyle={onChangeStyle} onRestart={restart} />}
      {correcting && lastChoice !== null && state.previousCount !== null && (
        <CorrectionSheet
          previousCount={state.previousCount}
          selected={lastChoice}
          onChoose={correct}
          onClose={closeCorrection}
        />
      )}
    </>
  );
}
