"use client";

import { useRouter, usePathname } from "next/navigation";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
} from "react";
import { createGame, gameReducer, type GameAction, type GameState } from "@/lib/game";
import { finishResuming, loadSavedGame, reloadSavedGame, saveGame, type SavedGame } from "@/lib/savedGame";
import { DEFAULT_THEME, THEMES, type Theme, type ThemeId } from "@/lib/themes";

interface LocalGame {
  theme: Theme;
  setThemeId: (id: ThemeId) => void;
  game: GameState;
  dispatch: Dispatch<GameAction>;
  /** A game is in progress, even while its style is being changed. */
  playing: boolean;
  /** Called by the game screen: from then on there is a game to keep. */
  start: () => void;
  /** From the game to the style screen, and back. */
  changeStyle: () => void;
  backToGame: () => void;
  /** Gives the game up and opens the home screen; the style stays. */
  goHome: () => void;
}

const LocalGameContext = createContext<LocalGame | null>(null);

export function useLocalGame(): LocalGame {
  const local = use(LocalGameContext);
  if (!local) throw new Error("useLocalGame needs a LocalGameProvider around it");
  return local;
}

const neverChanges = () => () => {};

/**
 * The game played on this device, shared by its pages, which live under the
 * same layout: it survives going from one to another even with nothing saved.
 *
 * The pages are prerendered without knowing what is saved, so this starts as a
 * new game and, if there is something saved, starts again from it.
 */
export function LocalGameProvider({ children }: { children: ReactNode }) {
  const saved = useSyncExternalStore(neverChanges, loadSavedGame, () => null);
  return (
    <GameOnDevice key={saved ? "saved" : "new"} saved={saved}>
      {children}
    </GameOnDevice>
  );
}

function GameOnDevice({ saved, children }: { saved: SavedGame | null; children: ReactNode }) {
  const [themeId, setThemeId] = useState<ThemeId>(saved?.themeId ?? DEFAULT_THEME);
  const [game, dispatch] = useReducer(gameReducer, saved?.game ?? null, (resumed) => resumed ?? createGame());
  const [playing, setPlaying] = useState(Boolean(saved?.game));
  const theme = THEMES[themeId];
  const router = useRouter();
  const pathname = usePathname();
  /** The style screen was opened from the game, so the game is one step back. */
  const openedFromGame = useRef(false);

  // Saved on every action, starting with the shake itself, before its animation.
  useEffect(() => {
    // Not while about to start again from a save, which this would overwrite.
    if (loadSavedGame() === saved) saveGame({ themeId, game: playing ? game : null });
  }, [saved, playing, themeId, game]);

  // Going back can bring this page out of the browser's memory, as it was left:
  // an old game, perhaps, or the dice in sight.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) reloadSavedGame();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // From here on the right screen is showing (see RESUME_SCRIPT). Before the other
  // effects of the page, which can't put the focus on what is hidden.
  useLayoutEffect(() => {
    if (saved) finishResuming();
  }, [saved]);

  // Again on each page: changing pages puts the app's own color back.
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.ui.themeColor);
  }, [theme, pathname]);

  const start = useCallback(() => setPlaying(true), []);

  const changeStyle = useCallback(() => {
    openedFromGame.current = true;
    router.push("/estilo");
  }, [router]);

  // Going back, rather than to the game again, leaves no pile of screens behind the back button.
  const backToGame = useCallback(() => {
    if (openedFromGame.current) router.back();
    else router.replace("/jogar");
  }, [router]);

  const goHome = useCallback(() => {
    openedFromGame.current = false;
    dispatch({ type: "restart" });
    setPlaying(false);
    router.replace("/");
  }, [router]);

  return (
    <LocalGameContext value={{ theme, setThemeId, game, dispatch, playing, start, changeStyle, backToGame, goHome }}>
      {children}
    </LocalGameContext>
  );
}
