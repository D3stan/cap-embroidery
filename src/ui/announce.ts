let region: HTMLElement | null = null;

/** Polite screen-reader announcement via one hidden live region (no visual output). */
export function announce(msg: string): void {
  if (!region?.isConnected) {
    region = document.createElement('div');
    region.className = 'sr-only';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'true');
    document.body.append(region);
  }
  const r = region;
  r.textContent = '';
  // empty first, fill on a later tick, so an identical repeated message is announced again
  setTimeout(() => { r.textContent = msg; }, 50);
}
