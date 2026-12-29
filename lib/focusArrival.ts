/**
 * For a screen reached by a tap or a key on another one: its title takes the focus, instead of nothing.
 * A page opened by its address, where nothing was touched yet, is left as browsers leave it.
 */
export function focusArrival(title: HTMLElement | null) {
  if (navigator.userActivation?.hasBeenActive && document.activeElement === document.body) title?.focus();
}
