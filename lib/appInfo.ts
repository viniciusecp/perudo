// How the app introduces itself: to the browser, when installed and in shared links.

import { DEFAULT_THEME, THEMES } from "./themes.ts";

export const APP_NAME = "Perudo";
export const APP_DESCRIPTION = "Perudo no celular: jogue com os amigos numa sala online ou use só o copo, mesmo sem internet.";
/** Color around the page until the player's own style is known. */
export const APP_COLOR = THEMES[DEFAULT_THEME].ui.themeColor;
