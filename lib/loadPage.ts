/** A full load, not a change of page: the other screen starts from what is saved. */
export function loadPage(address: string, { replace = false } = {}) {
  if (replace) window.location.replace(address);
  else window.location.assign(address);
}
