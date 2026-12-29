// Hands a style's values to globals.css, as CSS variables on the .app element.

import type { CSSProperties } from "react";
import type { PickerTheme, Theme, UiTheme } from "@/lib/themes";

/** Colors, type and shapes of the game screen. */
export function gameVariables(ui: UiTheme): CSSProperties {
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

/** The online screens: the game's, plus what only they have. */
export function roomVariables({ ui, room, dice }: Theme): CSSProperties {
  return {
    ...gameVariables(ui),
    "--bg": room.background ?? ui.background,
    "--bg-desktop": room.backgroundDesktop ?? ui.backgroundDesktop,
    "--muted": room.muted ?? ui.muted,
    "--sheet": room.sheet ?? ui.sheet,
    "--option-on": room.primaryStrong ?? ui.optionOn,
    "--primary-strong": room.primaryStrong ?? ui.primary,
    "--focus": room.focus ?? ui.primary,
    "--error": room.error,
    "--accent": room.accent,
    "--field": room.field,
    "--field-line": room.fieldLine,
    "--card": room.card,
    "--card-ring": room.cardShadow,
    "--card-radius": room.cardRadius,
    "--divider": room.divider,
    "--highlight": room.highlight,
    "--hold-fill": room.holdFill,
    "--die": dice.face.lit,
    "--die-pip": dice.pip,
    "--die-ace": dice.ace,
    "--die-line": room.dieLine,
    "--die-empty": room.dieEmpty,
  } as CSSProperties;
}

/** The same for the style screen. */
export function pickerVariables(picker: PickerTheme): CSSProperties {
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
