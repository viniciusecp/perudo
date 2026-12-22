"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import {
  correctableChoice,
  diceAfterChoice,
  randomRoll,
  shakeLabel,
  type Choice,
  type GameAction,
  type GameState,
} from "@/lib/game";
import type { Theme } from "@/lib/themes";
import { TableRenderer } from "@/lib/three/tableRenderer";
import { CorrectionSheet } from "./CorrectionSheet";
import { DiceChoices } from "./DiceChoices";
import { FlatTable } from "./FlatTable";
import { HoldButton } from "./HoldButton";
import { BackIcon, HelpIcon } from "./icons";
import { RulesSheet } from "./RulesSheet";
import { useWakeLock } from "./useWakeLock";

const WIDE_SCREEN = "(min-width: 600px)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
/** How long the cup shakes when there is no 3D animation. */
const FLAT_ROLL_MS = 900;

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

interface GameScreenProps {
  theme: Theme;
  state: GameState;
  dispatch: Dispatch<GameAction>;
  onChangeStyle: () => void;
}

export function GameScreen({ theme, state, dispatch, onChangeStyle }: GameScreenProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const table = useRef<TableRenderer | null>(null);
  /** The device can draw in 3D; otherwise the table is a flat drawing. */
  const [drawable, setDrawable] = useState(true);
  const [correcting, setCorrecting] = useState(false);
  useWakeLock();

  // The 3D table: one renderer per style, fitted to the free area of the screen.
  useEffect(() => {
    if (!canvas.current || !area.current) return;
    let renderer: TableRenderer;
    try {
      renderer = new TableRenderer(canvas.current, theme, {
        onRollFinished: () => dispatch({ type: "rollFinished" }),
        onDiceLand: vibrateForDice,
        onDrawable: setDrawable,
      });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only trying on the real canvas tells
      setDrawable(false);
      return;
    }
    table.current = renderer;

    const wide = window.matchMedia(WIDE_SCREEN);
    const measure = () => {
      const box = area.current!.getBoundingClientRect();
      renderer.setLayout({
        width: window.innerWidth,
        height: window.innerHeight,
        area: { left: box.left, top: box.top, width: box.width, height: box.height },
        wide: wide.matches,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      renderer.dispose();
      table.current = null;
    };
  }, [theme, dispatch]);

  useEffect(() => {
    table.current?.update(state);
  }, [state, theme]);

  // Without a 3D table to say when the dice land, a timer does.
  const rolledWithout3D = state.phase === "rolling" && !drawable;
  useEffect(() => {
    if (!rolledWithout3D || table.current) return;
    const timer = window.setTimeout(() => {
      vibrateForDice(state.diceCount);
      dispatch({ type: "rollFinished" });
    }, FLAT_ROLL_MS);
    return () => window.clearTimeout(timer);
  }, [rolledWithout3D, state.diceCount, dispatch]);

  const shake = useCallback(() => {
    const reducedMotion = window.matchMedia(REDUCED_MOTION).matches;
    const leaving = state.phase === "end" && diceAfterChoice(state) === 0;
    dispatch({ type: "shake", roll: randomRoll(), now: performance.now(), reducedMotion });
    if (reducedMotion && !leaving) vibrateForDice(1);
  }, [state, dispatch]);

  const closeRules = useCallback(() => dispatch({ type: "closeRules" }), [dispatch]);
  const restart = useCallback(() => dispatch({ type: "restart" }), [dispatch]);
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
      <div className="frame" inert={state.rulesOpen || correcting}>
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
                onClick={() => dispatch({ type: "openRules" })}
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

      {state.rulesOpen && <RulesSheet onClose={closeRules} onChangeStyle={onChangeStyle} onRestart={restart} />}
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
