"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { HoldButton } from "@/components/HoldButton";
import { gameVariables } from "@/components/themeVariables";
import { loadPage } from "@/lib/loadPage";
import { leaveRoom } from "@/lib/online/places";
import { loadSavedRoom, saveRoom } from "@/lib/online/savedRoom";
import { HOME_URL, clearSavedGame, finishResuming } from "@/lib/savedGame";
import { DEFAULT_THEME, THEMES } from "@/lib/themes";

/** The ways out of what is saved, when that is what breaks the app. The room, if any, is kept. */
const OFFLINE = {
  text: "A partida em andamento está salva. Se o erro voltar, comece uma nova.",
  hint: "Segure para recomeçar",
  label: "Nova partida",
  leave: () => {
    clearSavedGame();
    loadPage("/estilo");
  },
};
/** Only the room is left: the offline game has nothing to do with it. */
const ONLINE = {
  text: "Se você está numa sala, seu lugar está guardado. Se o erro voltar, saia para o início.",
  hint: "Segure para sair",
  label: "Voltar ao início",
  leave: () => {
    const { code } = loadSavedRoom();
    if (code) leaveRoom(code);
    saveRoom({ code: null });
    loadPage(HOME_URL);
  },
};
const ONLINE_PAGES = ["/online", "/sala"];

/**
 * Shown when the app breaks. Both buttons load a page from scratch, not a change
 * of page: what broke is left behind, and what is saved is read from the start.
 */
export default function AppError({ error }: { error: unknown }) {
  const { text, hint, label, leave } = ONLINE_PAGES.includes(usePathname()) ? ONLINE : OFFLINE;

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
            <p className="lead">{text}</p>
          </div>
          <div className="actions">
            <HoldButton className="button plain" hint={hint} onConfirm={leave}>
              {label}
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
