import './spinner.css';

/** 16 px ring. Decorative: pair it with visible text or `announce()`. */
export function createSpinner(): { el: HTMLElement; destroy(): void } {
  const el = document.createElement('span');
  el.className = 'spinner';
  el.setAttribute('aria-hidden', 'true');
  return { el, destroy: () => el.remove() };
}
