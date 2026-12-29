"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { GameScreen } from "@/components/GameScreen";
import { useLocalGame } from "@/components/LocalGame";
import { gameVariables } from "@/components/themeVariables";

export default function Play() {
  const { theme, game, dispatch, start, changeStyle, goHome } = useLocalGame();
  const router = useRouter();
  /** Times this page was left. */
  const [visit, setVisit] = useState(0);

  // Being here is playing: with no saved game, this starts one.
  useEffect(() => start(), [start]);

  useEffect(() => router.prefetch("/estilo"), [router]);

  // Next.js keeps a page it left, hidden, to show it again. Coming back gets a
  // new screen instead: no panel left open, and a new canvas for the 3D table
  // (the phone may have dropped the old one's drawing meanwhile).
  useLayoutEffect(
    () => () => {
      dispatch({ type: "rollFinished" }); // the animation doesn't go on out of sight
      setVisit((count) => count + 1);
    },
    [dispatch],
  );

  return (
    <AppShell style={gameVariables(theme.ui)}>
      <GameScreen key={visit} theme={theme} state={game} dispatch={dispatch} onChangeStyle={changeStyle} onHome={goHome} />
    </AppShell>
  );
}
