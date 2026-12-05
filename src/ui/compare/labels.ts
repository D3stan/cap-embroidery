import { h } from '../dom';

type Side = 'a' | 'b';

/** A / B labels on the stage; a tap makes that side the edited one. In ghost mode one label names the overlay. */
export function createLabels(o: { a: string; b: string; onPick(s: Side): void }) {
  const btn = (s: Side) => h('button', { type: 'button', class: `cmplab cmplab--${s}`, 'aria-pressed': false, onclick: () => o.onPick(s) },
    h('b', null, s.toUpperCase()), h('span', { class: 'cmplab__name' }, s === 'a' ? o.a : o.b), h('i', { class: 'cmplab__st' }), h('i', { class: 'cmplab__warn' }), h('i', { class: 'cmplab__edit' }, 'Editing'));
  const a = btn('a'), b = btn('b');
  const ghost = h('p', { class: 'cmplab cmplab--ghost' }, "B's design on A's cap");
  const el = h('div', { class: 'cmplabs' }, a, b, ghost);
  return {
    el,
    set(mode: 'wipe' | 'side' | 'ghost', editing: Side): void {
      el.dataset.mode = mode;
      a.setAttribute('aria-pressed', String(editing === 'a'));
      b.setAttribute('aria-pressed', String(editing === 'b'));
    },
    /** `✕ 2` or `✓` after the name; null while checking. */
    badge(s: Side, fails: number | null): void {
      const i = (s === 'a' ? a : b).querySelector('.cmplab__st')!;
      i.replaceChildren(...(fails === null ? [] : [fails ? `✕ ${fails}` : '✓', h('span', { class: 'sr-only' }, fails ? ' to fix' : ' ready')]));
    },
    warn(s: Side, text: string): void { (s === 'a' ? a : b).querySelector('.cmplab__warn')!.textContent = text; },
    destroy: () => el.remove(),
  };
}
