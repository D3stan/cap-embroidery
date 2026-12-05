import './designRow.css';
import { h } from '../dom';
import { icon } from '../icons';
import type { DesignSummary } from '../../engine/types';

export interface DesignRowOpts { current?: boolean; onOpen(): void; onMore(btn: HTMLElement): void }

/** "Today, 14:02", "Yesterday, 19:12", "2 Dec, 09:30". */
export function formatSaved(ts: number, now = new Date()): string {
  const d = new Date(ts);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Yesterday, ${time}`;
  return `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })}, ${time}`;
}

/** One row of the My designs list (§3.14): open button + separate ⋯ button. Imported designs have no thumb or pass, so they get a placeholder and no status. */
export function createDesignRow(d: DesignSummary, o: DesignRowOpts) {
  let url: string | null = null;
  const thumb = h('span', { class: 'drow__thumb', 'aria-hidden': 'true' });
  if (d.thumb) {
    url = URL.createObjectURL(d.thumb);
    thumb.append(h('img', { src: url, alt: '', draggable: false }));
  } else thumb.append(h('span', { class: 'drow__glyph' }, 'Aa'));

  const name = h('span', { class: 'drow__name-text' }, d.name);
  const status = d.pass === undefined ? null
    : h('span', { class: `drow__status drow__status--${d.pass ? 'ok' : 'bad'}` }, h('i', null), d.pass ? 'Ready' : 'To fix');
  if (status) status.firstElementChild!.innerHTML = icon(d.pass ? 'ok' : 'bad', 14);
  const meta = h('span', { class: 'drow__meta' }, formatSaved(d.savedAt), status && ' · ', status);
  const text = h('span', { class: 'drow__text' }, h('span', { class: 'drow__name' }, name, o.current && h('span', { class: 'drow__tag' }, 'Open now')), meta);
  const main = h('button', { type: 'button', class: 'drow__main', title: d.name, onclick: () => o.onOpen() }, thumb, text);
  const more = h('button', { type: 'button', class: 'drow__more', 'aria-label': `More for ${d.name}`, 'aria-haspopup': 'menu', onclick: () => o.onMore(more) });
  more.innerHTML = icon('more', 24);
  const el = h('li', { class: 'drow', dataset: { id: d.id } }, main, more);

  return {
    el, more,
    /** Swaps the name for a 16 px input; Enter or blur commits, Esc cancels. */
    rename(commit: (name: string) => void): void {
      const input = h('input', { type: 'text', class: 'drow__input', value: d.name, maxlength: 80, 'aria-label': `Name for ${d.name}` });
      let done = false;
      const end = (ok: boolean) => {
        if (done) return;
        done = true;
        const v = input.value.trim();
        input.replaceWith(name);
        if (ok && v && v !== d.name) commit(v);
        else main.focus();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); end(true); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } // must not close the sheet
      });
      input.addEventListener('blur', () => end(true));
      name.replaceWith(input);
      input.focus();
      input.select();
    },
    destroy(): void { if (url) URL.revokeObjectURL(url); },
  };
}
