import { h } from '../dom';
import { radioKeys } from './segmented';
import './chips.css';

export function createChips(o: {
  label: string; items: { value: string; label: string; style?: string }[]; value?: string; onPick(v: string): void;
}): { el: HTMLElement; set(v: string | undefined): void; destroy(): void } {
  let cur = o.value;
  const btns = o.items.map((it) => h('button', { type: 'button', role: 'radio', class: 'chips__chip', 'aria-checked': false, dataset: { value: it.value } },
    h('span', { style: it.style }, it.label)));
  const el = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': o.label }, btns);
  const paint = (): void => {
    const sel = o.items.findIndex((x) => x.value === cur), tab = Math.max(0, sel);
    btns.forEach((b, i) => { b.setAttribute('aria-checked', String(i === sel)); b.tabIndex = i === tab ? 0 : -1; });
  };
  const pick = (i: number): void => { cur = o.items[i]!.value; paint(); o.onPick(cur); };
  btns.forEach((b, i) => b.addEventListener('click', () => pick(i)));
  el.addEventListener('keydown', radioKeys(() => btns, pick));
  paint();
  return { el, set(v) { cur = v; paint(); }, destroy() { el.remove(); } };
}
