import { h } from '../dom';
import { icon, type IconName } from '../icons';
import './segmented.css';

/** Roving-tabindex radio keys shared by segmented and chips: arrows move + select, Home/End jump. */
export function radioKeys(radios: () => HTMLElement[], pick: (i: number) => void) {
  return (e: KeyboardEvent): void => {
    const list = radios(), at = list.indexOf(e.target as HTMLElement), n = list.length;
    if (at < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (at + 1) % n
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (at - 1 + n) % n
      : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    list[to]!.focus();
    pick(to);
  };
}

export function createSegmented<T extends string>(o: {
  label: string; options: { value: T; label: string; icon?: string }[]; value: T; onChange(v: T): void; glass?: boolean;
}): { el: HTMLElement; set(v: T): void; destroy(): void } {
  let cur = o.value;
  const btns = o.options.map((opt) => {
    const ic = opt.icon ? h('span', { class: 'segmented__icon', 'aria-hidden': 'true' }) : null;
    if (ic) ic.innerHTML = icon(opt.icon as IconName, 18);
    return h('button', { type: 'button', role: 'radio', class: 'segmented__opt', 'aria-checked': false, dataset: { value: opt.value } }, ic, h('span', null, opt.label));
  });
  const ind = h('span', { class: 'segmented__ind', 'aria-hidden': 'true' });
  const el = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': o.label, dataset: { glass: o.glass ? 'true' : 'false' } }, ind, btns);
  el.style.setProperty('--n', String(btns.length));
  const paint = (): void => {
    const i = Math.max(0, o.options.findIndex((x) => x.value === cur));
    el.style.setProperty('--i', String(i));
    btns.forEach((b, j) => { b.setAttribute('aria-checked', String(j === i)); b.tabIndex = j === i ? 0 : -1; });
  };
  const pick = (i: number): void => {
    const v = o.options[i]!.value;
    if (v === cur) return;
    cur = v; paint(); o.onChange(v);
  };
  btns.forEach((b, i) => b.addEventListener('click', () => pick(i)));
  el.addEventListener('keydown', radioKeys(() => btns, pick));
  paint();
  return { el, set(v) { cur = v; paint(); }, destroy() { el.remove(); } };
}
