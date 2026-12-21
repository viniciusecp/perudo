"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import {
  canGainDie,
  createGame,
  diceAfterChoice,
  gameReducer,
  randomRoll,
  shakeLabel,
  type Choice,
  type GameState,
} from "@/lib/game";
import type { Theme } from "@/lib/themes";
import { TableRenderer } from "@/lib/three/tableRenderer";
import { HoldButton } from "./HoldButton";
import { BackIcon, EqualsIcon, HelpIcon, MinusIcon, PlusIcon } from "./icons";
import { RulesSheet } from "./RulesSheet";

const WIDE_SCREEN = "(min-width: 600px)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** One short buzz per die as they hit the table (Android only; iPhone has no web vibration). */
function vibrateForDice(count: number) {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  const pattern: number[] = [];
  for (let i = 0; i < count; i += 1) pattern.push(18, 37);
  navigator.vibrate(pattern);
}

function statusText(state: GameState): { title: string; lead?: string } {
  switch (state.phase) {
    case "ready":
      return { title: "Cinco dados", lead: "Chacoalhe para começar a rodada." };
    case "rolling":
      return { title: "Chacoalhando" };
    case "table":
      if (state.covered) return { title: "Dados tampados", lead: "Pode deixar o celular na mesa." };
      return state.palifico
        ? { title: "Sua mão", lead: "Palifico! Avise a mesa: nesta rodada o 1 não é coringa." }
        : { title: "Sua mão", lead: "O 1 é coringa: vale qualquer número." };
    case "end":
      return { title: "Fim da rodada", lead: "O que acontece com seus dados?" };
    case "out":
      return { title: "Você saiu", lead: "Seus dados acabaram. Agora é torcer." };
  }
}

export function GameScreen({ theme }: { theme: Theme }) {
  const [state, dispatch] = useReducer(gameReducer, undefined, createGame);
  const canvas = useRef<HTMLCanvasElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const table = useRef<TableRenderer | null>(null);

  // The 3D table: one renderer per style, sized to the window and the column.
  useEffect(() => {
    if (!canvas.current || !column.current) return;
    const renderer = new TableRenderer(canvas.current, theme, {
      onRollFinished: () => dispatch({ type: "rollFinished" }),
      onDiceLand: vibrateForDice,
    });
    table.current = renderer;

    const wide = window.matchMedia(WIDE_SCREEN);
    const measure = () => {
      const box = column.current!.getBoundingClientRect();
      renderer.setLayout({
        width: window.innerWidth,
        height: window.innerHeight,
        column: { left: box.left, top: box.top, width: box.width, height: box.height },
        wide: wide.matches,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      renderer.dispose();
      table.current = null;
    };
  }, [theme]);

  useEffect(() => {
    table.current?.update(state);
  }, [state, theme]);

  const shake = useCallback(() => {
    const reducedMotion = window.matchMedia(REDUCED_MOTION).matches;
    const leaving = state.phase === "end" && diceAfterChoice(state) === 0;
    dispatch({ type: "shake", roll: randomRoll(), now: performance.now(), reducedMotion });
    if (reducedMotion && !leaving) vibrateForDice(1);
  }, [state]);

  const closeRules = useCallback(() => dispatch({ type: "closeRules" }), []);
  const restart = useCallback(() => dispatch({ type: "restart" }), []);
  const endRound = useCallback(() => dispatch({ type: "endRound" }), []);

  const { title, lead } = statusText(state);
  const showsDice = (state.phase === "table" && !state.covered) || state.phase === "end";
  const visibleFaces = showsDice ? state.roll.faces.slice(0, diceAfterChoice(state)) : [];
  const choose = (choice: Choice) => dispatch({ type: "choose", choice });
  const atMax = !canGainDie(state);

  return (
    <>
      <canvas ref={canvas} className="table-canvas" aria-hidden="true" />
      <div className="frame" inert={state.rulesOpen}>
        <div ref={column} className="column">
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
            <button
              type="button"
              className="icon-button end"
              aria-label="Ver regras"
              onClick={() => dispatch({ type: "openRules" })}
            >
              <HelpIcon />
            </button>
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

          <div className="actions">
            {state.phase === "end" && (
              <div className="choices" role="group" aria-label="O que acontece com seus dados">
                <button type="button" className="choice" aria-pressed={state.choice === -1} onClick={() => choose(-1)}>
                  <MinusIcon />
                  <span>Tirar um</span>
                </button>
                <button type="button" className="choice" aria-pressed={state.choice === 0} onClick={() => choose(0)}>
                  <EqualsIcon />
                  <span>Manter</span>
                </button>
                <button
                  type="button"
                  className="choice"
                  aria-pressed={state.choice === 1}
                  disabled={atMax}
                  onClick={() => choose(1)}
                >
                  <PlusIcon />
                  <span>{atMax ? "Máximo 5" : "Pôr um"}</span>
                </button>
              </div>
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
              <button type="button" className="button primary" onClick={restart}>
                Nova partida
              </button>
            )}
          </div>
        </div>
      </div>

      {state.rulesOpen && <RulesSheet onClose={closeRules} onRestart={restart} />}
    </>
  );
}
