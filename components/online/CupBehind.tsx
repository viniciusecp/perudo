"use client";

import { FlatTable } from "@/components/FlatTable";
import { useTableRenderer } from "@/hooks/useTableRenderer";
import { createGame } from "@/lib/game";
import type { Theme } from "@/lib/themes";

const STILL = createGame();
const ignore = () => {};

/** The table with the cup, only to be looked at, low behind a screen. */
export function CupBehind({ theme, lower }: { theme: Theme; lower?: boolean }) {
  const { canvas, area, drawable } = useTableRenderer(theme, STILL, ignore);
  return (
    <div className="cup-behind" data-lower={lower || undefined} aria-hidden="true">
      <canvas ref={canvas} className="table-canvas" />
      <div ref={area} className="cup-behind-area">
        {!drawable && <FlatTable theme={theme} state={STILL} />}
      </div>
    </div>
  );
}
