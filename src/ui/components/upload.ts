import { h } from '../dom';
import { icon } from '../icons';
import { createSpinner } from './spinner';
import './upload.css';

let uid = 0;

/** onRemove is an optional extra: the Remove button only shows when it is given. */
export function createUpload(o: {
  title: string; help: string; accept: string; onFile(f: File): Promise<void>; compact?: boolean; onRemove?(): void;
}): { el: HTMLElement; setBusy(name: string): void; setDone(d: { name: string; meta: string; thumb?: string } | null): void; setError(m: string | null): void; destroy(): void } {
  const id = `upload-${++uid}`;
  const input = h('input', { type: 'file', id, class: 'sr-only', accept: o.accept });
  const ic = h('span', { class: 'upload__icon', 'aria-hidden': 'true' }); ic.innerHTML = icon('upload');
  const tile = h('label', { class: 'upload__tile', for: id }, ic, h('span', { class: 'upload__title' }, o.title), h('span', { class: 'upload__help' }, o.help));
  const busy = h('div', { class: 'upload__busy' }), done = h('div', { class: 'upload__done' });
  const err = h('p', { class: 'upload__error', role: 'alert' });
  const el = h('div', { class: 'upload', dataset: { state: 'idle', compact: o.compact ? 'true' : 'false' } }, input, tile, busy, done, err);

  const noun = o.title.replace(/^(add|upload)\s+(your\s+|a\s+)?/i, '') || o.title; // "Add your logo" -> "logo"
  let hasDone = false;
  const nameEl = (name: string): HTMLElement => { // middle ellipsis: head shrinks, last 8 chars stay
    const cut = Math.max(name.lastIndexOf('.') - 4, name.length - 10, 0);
    return h('span', { class: 'upload__name', title: name }, h('span', { class: 'upload__head' }, name.slice(0, cut)), h('span', { class: 'upload__tail' }, name.slice(cut)));
  };
  const state = (s: 'idle' | 'busy' | 'done' | 'error'): void => { el.dataset.state = s; if (s === 'busy') el.setAttribute('aria-busy', 'true'); else el.removeAttribute('aria-busy'); };

  const take = async (f: File | undefined): Promise<void> => {
    input.value = '';
    if (!f) return;
    try { await o.onFile(f); } catch (e) { if (!err.textContent) api.setError(e instanceof Error && e.message ? e.message : 'Could not read that file'); }
  };
  input.addEventListener('change', () => void take(input.files?.[0]));

  let depth = 0; // drag-and-drop on the tile only (pointer fine)
  const over = (on: boolean): void => { tile.toggleAttribute('data-drag', on); };
  tile.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; over(true); });
  tile.addEventListener('dragover', (e) => { e.preventDefault(); });
  tile.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; over(false); } });
  tile.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; over(false); void take(e.dataTransfer?.files?.[0]); });

  const api = {
    el,
    setBusy(name: string) {
      err.textContent = ''; busy.replaceChildren(createSpinner().el, nameEl(name)); state('busy');
    },
    setDone(d: { name: string; meta: string; thumb?: string } | null) {
      err.textContent = '';
      hasDone = !!d; el.removeAttribute('data-error');
      if (!d) { state('idle'); return; }
      const rep = h('button', { type: 'button', class: 'upload__btn', 'aria-label': `Replace ${noun}`, onclick: () => input.click() }, 'Replace');
      done.replaceChildren(
        h('span', { class: 'upload__thumb' }, d.thumb ? h('img', { src: d.thumb, alt: '' }) : null),
        h('span', { class: 'upload__info' }, nameEl(d.name), h('span', { class: 'upload__meta' }, d.meta)),
        rep);
      if (o.onRemove) done.append(h('button', { type: 'button', class: 'upload__btn', 'aria-label': `Remove ${noun}`, onclick: () => o.onRemove!() }, 'Remove'));
      state('done');
    },
    // A failed Replace keeps the done view: message + fail border only.
    setError(m: string | null) {
      err.textContent = m ?? ''; el.toggleAttribute('data-error', !!m);
      state(hasDone ? 'done' : m ? 'error' : 'idle');
    },
    destroy() { el.remove(); },
  };
  return api;
}
