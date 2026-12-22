"use client";

import { useEffect } from "react";
import { HoldButton } from "@/components/HoldButton";
import { gameVariables } from "@/components/themeVariables";
import { clearSavedGame, finishResuming } from "@/lib/savedGame";
import { DEFAULT_THEME, THEMES } from "@/lib/themes";

/**
 * Shown when the app breaks. Both buttons load the page again, to read what is
 * saved from the start; if the saved game is what breaks it, starting over
 * gets the player out of there.
 */
export default function AppError({ error }: { error: unknown }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // It may have broken before the saved game showed up.
  useEffect(finishResuming, []);

  return (
    <div className="app" style={gameVariables(THEMES[DEFAULT_THEME].ui)}>
      <div className="backdrop" aria-hidden="true" />
      <div className="frame">
        <div className="column error-screen">
          <div role="alert">
            <h1 className="title">Algo deu errado</h1>
            <p className="lead">A partida em andamento está salva. Se o erro voltar, comece uma nova.</p>
          </div>
          <div className="actions">
            <HoldButton
              className="button plain"
              hint="Segure para recomeçar"
              onConfirm={() => {
                clearSavedGame();
                window.location.reload();
              }}
            >
              Nova partida
            </HoldButton>
            <button type="button" className="button primary" onClick={() => window.location.reload()}>
              Tentar de novo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
