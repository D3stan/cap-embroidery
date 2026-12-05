import './skeleton.css';

/** Placeholder block with a shimmer; size it with CSS or `o`. */
export function createSkeleton(o: { width?: string; height?: string; radius?: string } = {}): { el: HTMLElement; destroy(): void } {
  const el = document.createElement('div');
  el.className = 'skeleton';
  el.setAttribute('aria-hidden', 'true');
  if (o.width) el.style.width = o.width;
  if (o.height) el.style.height = o.height;
  if (o.radius) el.style.borderRadius = o.radius;
  return { el, destroy: () => el.remove() };
}
