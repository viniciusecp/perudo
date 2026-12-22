// What the app asks of the device: vibration and the player's motion setting.

/** Does nothing where the browser can't vibrate (iPhone, computers). */
export function vibrate(pattern: number | number[]) {
  if ("vibrate" in navigator) navigator.vibrate(pattern);
}

/** One short buzz per die as they hit the table. */
export function vibrateForDice(count: number) {
  const pattern: number[] = [];
  for (let i = 0; i < count; i += 1) pattern.push(18, 37);
  vibrate(pattern);
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
