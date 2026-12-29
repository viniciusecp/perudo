// A die drawn flat, as in the reveal and where the bid is written down.

import { PIPS } from "@/lib/pips";

interface DieProps {
  /** Null for a die of the bid not found yet. */
  face: number | null;
  size: number;
  /** A 1 that counts as any number has its own color. */
  wild?: boolean;
  /** Counts for the bid... */
  counted?: boolean;
  /** ...or doesn't. */
  dimmed?: boolean;
}

export function Die({ face, size, wild, counted, dimmed }: DieProps) {
  const radius = Math.round(size * 0.24);
  const ace = face === 1 && wild;
  const pip = Math.round(size * (face === 1 ? 0.36 : 0.2)) / 2;
  return (
    <svg
      className="die"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={face === null ? "Falta encontrar" : `Dado ${face}`}
      opacity={dimmed ? 0.38 : undefined}
    >
      {face === null ? (
        <rect x="0.75" y="0.75" width={size - 1.5} height={size - 1.5} rx={radius} fill="none" stroke="var(--die-empty)" strokeWidth="1.5" />
      ) : (
        <>
          <rect width={size} height={size} rx={radius} fill="var(--die)" />
          {counted ? (
            <rect x="-1" y="-1" width={size + 2} height={size + 2} rx={radius + 1} fill="none" stroke="var(--accent)" strokeWidth="2" />
          ) : (
            <rect x="0.75" y="0.75" width={size - 1.5} height={size - 1.5} rx={radius} fill="none" stroke="var(--die-line)" strokeWidth="1.5" />
          )}
          {PIPS[face].map(([x, y]) => (
            <circle key={`${x} ${y}`} cx={x * size} cy={y * size} r={pip} fill={ace ? "var(--die-ace)" : "var(--die-pip)"} />
          ))}
        </>
      )}
    </svg>
  );
}
