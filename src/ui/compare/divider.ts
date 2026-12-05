import { h } from '../dom';

/** Wipe divider: a 2 px line plus a 44 px knob that is a `role="slider"` (arrows 5 %, Home/End, Enter/Space = 50 %). Drag moves it; a tap resets to 50 %. */
export function createDivider(o: { value: number; onChange(v: number): void }) {
  let v = o.value;
  const knob = h('div', { class: 'cmpdiv__knob', role: 'slider', tabindex: 0, 'aria-label': 'Comparison divider', 'aria-orientation': 'horizontal',
    'aria-valuemin': 0, 'aria-valuemax': 100 });
  const el = h('div', { class: 'cmpdiv' }, h('span', { class: 'cmpdiv__line', 'aria-hidden': 'true' }), knob);
  const set = (x: number, notify = false): void => {
    v = Math.min(1, Math.max(0, x));
    el.style.setProperty('--split', String(v));
    const n = Math.round(v * 100);
    knob.setAttribute('aria-valuenow', String(n));
    knob.setAttribute('aria-valuetext', `${n} percent`);
    if (notify) o.onChange(v);
  };
  let from: { x: number; off: number; moved: boolean } | null = null; // off: grab offset from the knob centre, so a drag is 1:1
  knob.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    knob.setPointerCapture?.(e.pointerId);
    const k = knob.getBoundingClientRect();
    from = { x: e.clientX, off: e.clientX - (k.left + k.width / 2), moved: false };
  });
  knob.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (Math.abs(e.clientX - from.x) > 4) from.moved = true;
    const r = el.getBoundingClientRect();
    if (from.moved && r.width) set((e.clientX - from.off - r.left) / r.width, true);
  });
  knob.addEventListener('pointerup', () => { if (from && !from.moved) set(0.5, true); from = null; });
  knob.addEventListener('pointercancel', () => { from = null; });
  knob.addEventListener('keydown', (e) => {
    const to = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? v + 0.05 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? v - 0.05
      : e.key === 'Home' ? 0 : e.key === 'End' ? 1 : e.key === 'Enter' || e.key === ' ' ? 0.5 : null;
    if (to === null) return;
    e.preventDefault();
    set(Math.round(to * 20) / 20, true);
  });
  set(v);
  return { el, knob, set: (x: number) => set(x), destroy: () => el.remove() };
}
