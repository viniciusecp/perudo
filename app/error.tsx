"use client";

import { useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { HoldButton } from "@/components/HoldButton";
import { gameVariables } from "@/components/themeVariables";
import { clearSavedGame, finishResuming } from "@/lib/savedGame";
import { DEFAULT_THEME, THEMES } from "@/lib/themes";

/**
 * Shown when the app breaks. Both buttons load a page from scratch, to read what
 * is saved from the start; if the saved game is what breaks it, starting over
 * gets the player out of there, to the style screen.
 */
export default function AppError({ error }: { error: unknown }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // It may have broken before the saved game showed up.
  useEffect(finishResuming, []);

  return (
    <AppShell style={gameVariables(THEMES[DEFAULT_THEME].ui)}>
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
                // A full load, not a change of page: what broke is left behind.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                window.location.assign("/");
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
    </AppShell>
  );
}
