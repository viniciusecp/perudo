"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type Dispatch } from "react";
import { vibrateForDice } from "@/lib/device";
import type { GameAction, GameState } from "@/lib/game";
import type { Theme } from "@/lib/themes";
import { TableRenderer } from "@/lib/three/tableRenderer";

const WIDE_SCREEN = "(min-width: 600px)";
/** How long the cup shakes when there is no 3D animation. */
const FLAT_ROLL_MS = 900;

const neverChanges = () => () => {};

/**
 * Keeps the 3D table in step with the game: draws it on `canvas`, fitted to
 * `area`, and says when a roll is over, with or without 3D. `plainAce` draws
 * the 1 in the color of the other numbers.
 */
export function useTableRenderer(theme: Theme, state: GameState, dispatch: Dispatch<GameAction>, plainAce = false) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const table = useRef<TableRenderer | null>(null);
  /** The device can draw in 3D; otherwise the table is a flat drawing. */
  const [drawable, setDrawable] = useState(true);
  /** False while the page hydrates, when a saved game may be about to replace this screen. */
  const settled = useSyncExternalStore(neverChanges, () => true, () => false);

  // One renderer per style.
  useEffect(() => {
    if (!settled || !canvas.current || !area.current) return;
    let renderer: TableRenderer;
    try {
      renderer = new TableRenderer(canvas.current, theme, {
        onRollFinished: () => dispatch({ type: "rollFinished" }),
        onDiceLand: vibrateForDice,
        onDrawable: setDrawable,
      });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only trying on the real canvas tells
      setDrawable(false);
      return;
    }
    table.current = renderer;

    const wide = window.matchMedia(WIDE_SCREEN);
    const measure = () => {
      // React may have taken the screen out already, just before stopping this.
      if (!area.current) return;
      const box = area.current.getBoundingClientRect();
      renderer.setLayout({
        width: window.innerWidth,
        height: window.innerHeight,
        area: { left: box.left, top: box.top, width: box.width, height: box.height },
        wide: wide.matches,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      renderer.dispose();
      table.current = null;
    };
  }, [settled, theme, dispatch]);

  useEffect(() => {
    table.current?.update(state, plainAce);
  }, [settled, state, theme, plainAce]);

  // Without a 3D table to say when the dice land, a timer does.
  const rolledWithout3D = state.phase === "rolling" && !drawable;
  useEffect(() => {
    if (!rolledWithout3D || table.current) return;
    const timer = window.setTimeout(() => {
      vibrateForDice(state.diceCount);
      dispatch({ type: "rollFinished" });
    }, FLAT_ROLL_MS);
    return () => window.clearTimeout(timer);
  }, [rolledWithout3D, state.diceCount, dispatch]);

  return { canvas, area, drawable };
}
