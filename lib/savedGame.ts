// Keeps the game on the device, so closing the app (or the phone doing it)
// in the middle of a game does not lose it.

import { MAX_DICE, createGame, type Choice, type GameState, type Phase } from "./game.ts";
import { THEMES, type ThemeId } from "./themes.ts";

export const STORAGE_KEY = "perudo";
/** Change it when the saved format changes, so older saves are ignored. */
const VERSION = 1;

export interface SavedGame {
  themeId: ThemeId;
  /** The game in progress; null when there is none. */
  game: GameState | null;
}

export function serialize({ themeId, game }: SavedGame): string {
  if (!game || game.phase === "out") return JSON.stringify({ version: VERSION, themeId, game: null });
  const { diceCount, round, previousCount, choice, palifico, roll } = game;
  // The roll is decided before its animation, so closing the app during it can't change the dice.
  const phase: Phase = game.phase === "rolling" ? "table" : game.phase;
  return JSON.stringify({
    version: VERSION,
    themeId,
    game: { phase, diceCount, round, previousCount, choice, palifico, roll },
  });
}

/** Reads a save back; null when there is none or it can't be trusted. */
export function parse(text: string | null): SavedGame | null {
  if (!text) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(data) || data.version !== VERSION) return null;
  if (typeof data.themeId !== "string" || !Object.hasOwn(THEMES, data.themeId)) return null;
  return { themeId: data.themeId as ThemeId, game: parseGame(data.game) };
}

function parseGame(data: unknown): GameState | null {
  if (!isRecord(data) || !isRecord(data.roll)) return null;
  const { phase, diceCount, round, previousCount, choice, palifico } = data;
  const { faces, spins } = data.roll;
  const valid =
    (phase === "ready" || phase === "table" || phase === "end") &&
    isInteger(diceCount, 1, MAX_DICE) &&
    isInteger(round, 1, Infinity) &&
    isInteger(choice, -1, 1) &&
    diceCount + choice <= MAX_DICE &&
    (previousCount === null || (isInteger(previousCount, 1, MAX_DICE) && Math.abs(diceCount - previousCount) <= 1)) &&
    typeof palifico === "boolean" &&
    isListOf(faces, 1, 6) &&
    isListOf(spins, -25, 25);
  if (!valid) return null;
  return {
    ...createGame(),
    phase,
    diceCount,
    round,
    previousCount,
    choice: choice as Choice,
    palifico,
    roll: { faces, spins },
    // The phone may be lying on the table when the app opens again: don't show the hand to everyone.
    covered: phase === "table",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

function isListOf(value: unknown, min: number, max: number): value is number[] {
  return Array.isArray(value) && value.length === MAX_DICE && value.every((item) => isInteger(item, min, max));
}

let loaded: SavedGame | null | undefined;

/** What was saved when the page opened. Read once, so it is always the same object. */
export function loadSavedGame(): SavedGame | null {
  if (loaded === undefined) {
    try {
      loaded = parse(localStorage.getItem(STORAGE_KEY));
    } catch {
      loaded = null; // Storage is blocked: the game works the same, without saving.
    }
  }
  return loaded;
}

/** The last save worked, so nothing is lost by loading the page again. */
let upToDate = false;
/** The page is loading again (see reloadSavedGame). */
let reloading = false;

export function saveGame(saved: SavedGame) {
  if (reloading) return;
  try {
    localStorage.setItem(STORAGE_KEY, serialize(saved));
    upToDate = true;
  } catch {
    upToDate = false; // Storage is blocked or full: keep playing without saving.
  }
}

/**
 * Loads the page again from what is saved, unless the game is only in this one.
 * With a slow network that takes a while, in which this page goes on running:
 * it is hidden, and no longer saves its game, which may be older, over the saved one.
 */
export function reloadSavedGame() {
  if (!upToDate) return;
  reloading = true;
  document.documentElement.dataset.resuming = "leaving";
  window.location.reload();
}

/** Forgets the game and the style. */
export function clearSavedGame() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is blocked: there is nothing saved either.
  }
}

/**
 * Runs before the local game's pages are painted. With something saved, hides
 * the prerendered screen until React shows the right one, over the color of the
 * saved style. With a game saved, "/" goes straight to it, and stays hidden
 * until it gets there.
 */
export const RESUME_SCRIPT = `try{var s=JSON.parse(localStorage.getItem("${STORAGE_KEY}")),c=${JSON.stringify(
  Object.fromEntries(Object.values(THEMES).map((theme) => [theme.id, theme.ui.themeColor])),
)}[s.themeId];if(c&&s.version===${VERSION}){var d=document.documentElement;d.dataset.resuming="";d.style.background=c;if(location.pathname==="/"&&s.game&&/^(ready|table|end)$/.test(s.game.phase)){d.dataset.resuming="leaving";location.replace("/jogar")}}}catch(e){}`;

/** Shows the page again, once what RESUME_SCRIPT hid is the right screen. */
export function finishResuming() {
  // The page is on its way to another one.
  if (document.documentElement.dataset.resuming === "leaving") return;
  delete document.documentElement.dataset.resuming;
  document.documentElement.style.background = "";
}
