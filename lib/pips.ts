// Pip centers on a die face, as shares of its side (from the design's 78 px face).
const A = 19 / 78;
const B = 39 / 78;
const C = 59 / 78;
export const PIPS: Record<number, [number, number][]> = {
  1: [[B, B]],
  2: [[C, A], [A, C]],
  3: [[C, A], [B, B], [A, C]],
  4: [[A, A], [C, A], [A, C], [C, C]],
  5: [[A, A], [C, A], [B, B], [A, C], [C, C]],
  6: [[A, A], [C, A], [A, B], [C, B], [A, C], [C, C]],
};
