import { diceAfterChoice, type GameState } from "@/lib/game";
import { PIPS } from "@/lib/pips";
import type { DiceTheme, Theme } from "@/lib/themes";

const SIDE = 78;

function Die({ face, theme, plainAce }: { face: number; theme: DiceTheme; plainAce?: boolean }) {
  const ace = face === 1;
  return (
    <svg viewBox={`-2 -2 ${SIDE + 4} ${SIDE + 4}`}>
      <rect width={SIDE} height={SIDE} rx="14" fill={theme.face.lit} stroke={theme.face.dark} strokeWidth="2" />
      {PIPS[face].map(([x, y]) => (
        <circle
          key={`${x} ${y}`}
          cx={x * SIDE}
          cy={y * SIDE}
          r={(ace ? theme.aceSize : theme.pipSize) / 2}
          fill={ace && !plainAce ? theme.ace : theme.pip}
        />
      ))}
    </svg>
  );
}

/** The table without 3D, for devices that can't draw it. Screen readers get the dice from GameTable's list. */
export function FlatTable({ theme, state, plainAce }: { theme: Theme; state: GameState; plainAce?: boolean }) {
  if (state.phase === "out") return null;

  const inCup = state.phase === "ready" || state.phase === "rolling";
  if (inCup || state.covered) {
    const { bodyTop, bands } = theme.cup;
    return (
      <svg
        className="flat-cup"
        data-shaking={state.phase === "rolling" || undefined}
        viewBox="0 0 200 180"
        aria-hidden="true"
      >
        <g transform={inCup ? undefined : "rotate(180 100 90)"}>
          <path d="M10 10h180l-22 160H32z" fill={bodyTop} stroke={bands[0].color} strokeWidth="2" />
          <path d="M10 10h180l-2 14H12z" fill={bands[0].color} />
        </g>
      </svg>
    );
  }

  return (
    <div className="flat-dice" aria-hidden="true">
      {state.roll.faces.slice(0, diceAfterChoice(state)).map((face, i) => (
        <Die key={i} face={face} theme={theme.dice} plainAce={plainAce} />
      ))}
    </div>
  );
}
