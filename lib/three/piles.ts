import { Quaternion, Vector3 } from "three";
import type { PileDie } from "./cupPhysics.ts";
import { PILES } from "./piles.generated.ts";

/** One of the pre-settled jumbled piles of `count` dice, in the cup's frame. */
export function pickPile(count: number, random: () => number = Math.random): PileDie[] {
  const options = PILES[count] ?? [];
  if (options.length === 0) return [];
  return pilesOf(count)[Math.floor(random() * options.length)];
}

/** All pre-settled piles of `count` dice. */
export function pilesOf(count: number): PileDie[][] {
  return (PILES[count] ?? []).map((pile) =>
    pile.map(([x, y, z, qx, qy, qz, qw]) => ({
      position: new Vector3(x, y, z),
      rotation: new Quaternion(qx, qy, qz, qw).normalize(),
    })),
  );
}
