import './fixCard.css';
import { h } from '../dom';
import { icon } from '../icons';
import { createSpinner } from './spinner';

export interface FixCardOpts {
  level: 'FAIL' | 'WARN'; title: string; why: string; hint?: string; labels: string[];
  onFix(i: number): void; onShow?(): void;
}
let n = 0;

/** Issue card (04-ui §3.11). `setBusy(i)` shows a spinner on fix i; the owner re-renders when the check settles. */
export function createFixCard(o: FixCardOpts): { el: HTMLElement; setBusy(i: number | null): void } {
  const id = `fixcard-${++n}`;
  const ic = h('span', { class: 'fixcard__icon', 'aria-hidden': 'true' });
  ic.innerHTML = icon(o.level === 'FAIL' ? 'x' : 'bad', 22);
  const btns = o.labels.map((l, i) => h('button', { type: 'button', class: 'fixcard__btn', onclick: () => o.onFix(i) }, l));
  const el = h('li', { class: 'fixcard', 'data-level': o.level, 'aria-labelledby': id },
    ic,
    h('div', { class: 'fixcard__body' },
      h('h3', { class: 'fixcard__title', id }, o.title),
      o.why && h('p', { class: 'fixcard__why' }, o.why),
      o.hint && h('p', { class: 'fixcard__why' }, o.hint),
      (btns.length > 0 || o.onShow) && h('div', { class: 'fixcard__acts' }, btns,
        o.onShow && h('button', { type: 'button', class: 'fixcard__btn fixcard__btn--link', onclick: o.onShow }, 'Show me ›'))));
  return {
    el,
    setBusy(i) {
      el.querySelectorAll('.spinner').forEach((s) => s.remove());
      btns.forEach((b, j) => { b.disabled = i != null; b.setAttribute('aria-busy', String(i === j)); });
      if (i != null) btns[i].prepend(createSpinner().el);
    },
  };
}
