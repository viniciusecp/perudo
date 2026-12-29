"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { GameTable } from "@/components/GameTable";
import { InfoIcon } from "@/components/icons";
import { useLocalGame } from "@/components/LocalGame";
import { roomVariables } from "@/components/themeVariables";
import { useOnline } from "@/hooks/useOnDevice";
import { focusArrival } from "@/lib/focusArrival";
import { createGame } from "@/lib/game";
import { loadPage } from "@/lib/loadPage";

/** The cup at rest behind the home screen. */
const STILL = createGame();
const ignore = () => {};

export function HomeScreen() {
  const { theme, playing } = useLocalGame();
  const router = useRouter();
  const online = useOnline();
  const offlinePage = playing ? "/jogar" : "/estilo";

  useEffect(() => router.prefetch(offlinePage), [router, offlinePage]);

  // Next.js keeps a page it left, hidden. This one takes itself down meanwhile,
  // so there is only ever one table in the app.
  const [shown, setShown] = useState(true);
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the effects tell when it is shown again
    setShown(true);
    return () => setShown(false);
  }, []);

  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => focusArrival(title.current), [shown]);

  if (!shown) return null;
  return (
    <AppShell style={roomVariables(theme)}>
      <GameTable
        theme={theme}
        state={STILL}
        dispatch={ignore}
        actions={
          <div className="actions">
            {!online && (
              <p role="status" className="home-notice">
                <InfoIcon />
                Sem internet. O jogo offline funciona normalmente.
              </p>
            )}
            {/* Each mode starts with a page of its own, from what is saved. */}
            <Mode
              title="Jogar online"
              text="Os celulares da mesa ligados numa sala"
              className="primary"
              disabled={!online}
              onClick={() => loadPage("/online")}
            />
            {/* Replaced, so going back from the game leaves the app. */}
            <Mode
              title="Jogar offline"
              text="Só o seu copo, sem internet"
              className="offline"
              onClick={() => router.replace(offlinePage)}
            />
          </div>
        }
      >
        <div className="home-title">
          <h1 ref={title} tabIndex={-1}>
            Perudo
          </h1>
          <p className="lead">Dados, copo e blefe.</p>
        </div>
      </GameTable>
    </AppShell>
  );
}

interface ModeProps {
  title: string;
  text: string;
  className: string;
  disabled?: boolean;
  onClick: () => void;
}

/** One of the two ways to play, named by its title and described by its text. */
function Mode({ title, text, className, disabled, onClick }: ModeProps) {
  const id = useId();
  return (
    <button
      type="button"
      className={`button home-button ${className}`}
      disabled={disabled}
      onClick={onClick}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
    >
      <span id={`${id}-title`}>{title}</span>
      <span id={`${id}-text`}>{text}</span>
    </button>
  );
}
