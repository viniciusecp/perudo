"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { DEFAULT_THEME, THEMES, type PickerTheme, type ThemeId, type UiTheme } from "@/lib/themes";
import { GameScreen } from "./GameScreen";
import { StylePicker } from "./StylePicker";

// Nothing is saved on the device: every page load starts on the style screen
// with a fresh game.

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

export function Perudo() {
  const [screen, setScreen] = useState<"picker" | "game">("picker");
  const [themeId, setThemeId] = useState<ThemeId>(DEFAULT_THEME);
  const theme = THEMES[themeId];

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.ui.themeColor);
  }, [theme]);

  return (
    <div className="app" style={screen === "game" ? gameVariables(theme.ui) : pickerVariables(theme.picker)}>
      <div className="backdrop" aria-hidden="true" />
      {screen === "picker" ? (
        <StylePicker selected={themeId} onSelect={setThemeId} onPlay={() => setScreen("game")} />
      ) : (
        <GameScreen theme={theme} />
      )}
    </div>
  );
}
