"use client";

import { useCallback, useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { createGame, gameReducer } from "@/lib/game";
import { finishResuming, loadSavedGame, saveGame, type SavedGame } from "@/lib/savedGame";
import { DEFAULT_THEME, THEMES, type ThemeId } from "@/lib/themes";
import { GameScreen } from "./GameScreen";
import { StylePicker } from "./StylePicker";
import { gameVariables, pickerVariables } from "./themeVariables";

const neverChanges = () => () => {};

/**
 * The page is prerendered without knowing what is saved on the device, so it
 * starts as a new game and, if there is something saved, starts again from it.
 */
export function Perudo() {
  const saved = useSyncExternalStore(neverChanges, loadSavedGame, () => null);
  return <App key={saved ? "saved" : "new"} saved={saved} />;
}

function App({ saved }: { saved: SavedGame | null }) {
  const [themeId, setThemeId] = useState<ThemeId>(saved?.themeId ?? DEFAULT_THEME);
  const [game, dispatch] = useReducer(gameReducer, saved?.game ?? null, (resumed) => resumed ?? createGame());
  /** A game is in progress, even while its style is being changed. */
  const [playing, setPlaying] = useState(Boolean(saved?.game));
  const [screen, setScreen] = useState<"picker" | "game">(playing ? "game" : "picker");
  const theme = THEMES[themeId];

  // Saved on every action, starting with the shake itself, before its animation.
  useEffect(() => {
    // Not while about to start again from a save, which this would overwrite.
    if (loadSavedGame() === saved) saveGame({ themeId, game: playing ? game : null });
  }, [saved, playing, themeId, game]);

  // From here on the right screen is showing (see RESUME_SCRIPT).
  useEffect(() => {
    if (saved) finishResuming();
  }, [saved]);

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.ui.themeColor);
  }, [theme]);

  const play = () => {
    setPlaying(true);
    setScreen("game");
  };

  const changeStyle = useCallback(() => {
    dispatch({ type: "rollFinished" }); // the animation doesn't go on behind the style screen
    setScreen("picker");
  }, []);

  return (
    <div className="app" style={screen === "game" ? gameVariables(theme.ui) : pickerVariables(theme.picker)}>
      <div className="backdrop" aria-hidden="true" />
      {screen === "picker" ? (
        <StylePicker selected={themeId} playing={playing} onSelect={setThemeId} onPlay={play} />
      ) : (
        <GameScreen theme={theme} state={game} dispatch={dispatch} onChangeStyle={changeStyle} />
      )}
    </div>
  );
}
