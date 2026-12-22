"use client";

import { useCallback, useEffect, useReducer, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createGame, gameReducer } from "@/lib/game";
import { loadSavedGame, saveGame, type SavedGame } from "@/lib/savedGame";
import { DEFAULT_THEME, THEMES, type PickerTheme, type ThemeId, type UiTheme } from "@/lib/themes";
import { GameScreen } from "./GameScreen";
import { StylePicker } from "./StylePicker";

function gameVariables(ui: UiTheme): CSSProperties {
  return {
    "--font": ui.font,
    "--title-font": ui.titleFont,
    "--title-size": `${ui.titleSize}px`,
    "--title-weight": ui.titleWeight,
    "--title-tracking": ui.titleTracking,
    "--bg": ui.background,
    "--bg-desktop": ui.backgroundDesktop,
    "--text": ui.text,
    "--muted": ui.muted,
    "--primary": ui.primary,
    "--primary-text": ui.primaryText,
    "--dark": ui.dark,
    "--dark-text": ui.darkText,
    "--light": ui.light,
    "--light-text": ui.lightText,
    "--line": ui.line,
    "--option-on": ui.optionOn,
    "--option-on-text": ui.optionOnText,
    "--option-bg": ui.optionBackground,
    "--option-inactive": ui.optionInactive,
    "--radius": ui.radius,
    "--radius-small": ui.radiusSmall,
    "--button-shadow": ui.buttonShadow,
    "--surface-filter": ui.surfaceFilter,
    "--veil": ui.veil,
    "--sheet": ui.sheet,
    "--sheet-text": ui.sheetText,
    "--sheet-muted": ui.sheetMuted,
    "--sheet-line": ui.sheetLine,
    "--sheet-radius": ui.sheetRadius,
    "--focus": ui.primary,
  } as CSSProperties;
}

function pickerVariables(picker: PickerTheme): CSSProperties {
  return {
    "--font": picker.font,
    "--title-font": picker.titleFont,
    "--title-size": `${picker.titleSize}px`,
    "--title-weight": picker.titleWeight,
    "--title-tracking": picker.titleTracking,
    "--bg": picker.background,
    "--bg-desktop": picker.backgroundDesktop,
    "--text": picker.text,
    "--muted": picker.muted,
    "--card": picker.card,
    "--card-filter": picker.cardFilter,
    "--card-radius": picker.cardRadius,
    "--preview-radius": picker.previewRadius,
    "--card-ring": picker.cardRing,
    "--card-ring-on": picker.cardRingOn,
    "--accent": picker.accent,
    "--check-off": picker.checkOff,
    "--check-text": picker.checkText,
    "--primary": picker.primary,
    "--primary-text": picker.primaryText,
    "--radius": picker.buttonRadius,
    "--button-shadow": picker.buttonShadow,
    "--surface-filter": "none",
    "--focus": picker.accent,
  } as CSSProperties;
}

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
    if (!saved) return;
    delete document.documentElement.dataset.resuming;
    document.documentElement.style.background = "";
  }, [saved]);

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.ui.themeColor);
  }, [theme]);

  const play = () => {
    setPlaying(true);
    setScreen("game");
  };

  const changeStyle = useCallback(() => {
    dispatch({ type: "closeRules" });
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
