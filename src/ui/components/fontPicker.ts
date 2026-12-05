import { FONTS, fontPath } from '../../engine/fonts';
import type { FontChoice, FontId } from '../../engine/types';
import { h } from '../dom';
import { icon } from '../icons';
import { openPopover } from './popover';
import { radioKeys } from './segmented';
import './fontPicker.css';

const IDS = Object.keys(FONTS) as FontId[];
const loaded = new Set<string>();

/** Register a face once (FontFace API) so previews render in the real font; system font until it resolves. */
function loadFace(family: string, src: string | ArrayBuffer): void {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return;
  const key = `${family}|${typeof src === 'string' ? src : src.byteLength}`;
  if (loaded.has(key)) return;
  loaded.add(key);
  new FontFace(family, typeof src === 'string' ? `url(${src})` : src).load().then((ff) => document.fonts.add(ff)).catch(() => loaded.delete(key));
}
const faceUrl = (id: FontId): string => `${import.meta.env.BASE_URL}fonts/${fontPath(id, 600, false)}`;
export const previewText = (t: string): string => { const s = t.trim(); return !s ? 'Aa' : s.length > 14 ? `${s.slice(0, 14)}…` : s; };

export interface FontView { text: string; fontId: FontChoice; custom: { name: string; bytes: ArrayBuffer } | null }

/** Horizontal scroll-snap row of font cards showing the user's text, plus the Upload card (04-ui 3.8). Faces load when the row first intersects. */
export function createFontPicker(o: { onPick(id: FontChoice): void; onFile(f: File): void; onRemove(): void }): { el: HTMLElement; set(v: FontView): void; destroy(): void } {
  // a detached input per pick: no second `input[type=file]` in the page for other tools (or tests) to hit by mistake
  const pick = (): void => {
    const input = h('input', { type: 'file', accept: '.ttf,.otf,.woff' });
    input.addEventListener('change', () => { const f = input.files?.[0]; if (f) o.onFile(f); });
    input.click();
  };
  const row = h('div', { class: 'fp__row', role: 'radiogroup', 'aria-label': 'Font' });
  const el = h('div', { class: 'fp' }, row);
  let v: FontView = { text: '', fontId: 'montserrat', custom: null };
  let radios: HTMLElement[] = [], ids: FontChoice[] = [], io: IntersectionObserver | null = null;

  const card = (id: FontChoice, name: string, family: string): HTMLElement => {
    const sel = v.fontId === id;
    const b = h('button', { type: 'button', role: 'radio', class: 'fp__card', 'aria-checked': sel, 'aria-label': `${name}, ${previewText(v.text)}`, tabindex: -1, onclick: () => o.onPick(id) },
      h('span', { class: 'fp__prev', style: `font-family:'${family}',system-ui,sans-serif` }, previewText(v.text)),
      h('span', { class: 'fp__name' }, name));
    if (sel) { const c = h('span', { class: 'fp__tick', 'aria-hidden': 'true' }); c.innerHTML = icon('check', 12); b.append(c); }
    radios.push(b); ids.push(id);
    return b;
  };
  function paint(): number {
    radios = []; ids = [];
    const kids: HTMLElement[] = [];
    if (v.custom) {
      const more = h('button', { type: 'button', class: 'fp__more', 'aria-label': `Font file options, ${v.custom.name}`, 'aria-haspopup': 'menu' });
      more.innerHTML = icon('more', 20);
      more.onclick = () => openPopover(more, [{ label: 'Replace font', run: pick }, { label: 'Remove font', danger: true, run: o.onRemove }]);
      kids.push(h('div', { class: 'fp__item' }, card('custom', v.custom.name.replace(/\.[^.]+$/, ''), 'ce-custom'), more));
    } else if (v.fontId === 'custom') {
      kids.push(h('div', { class: 'fp__item' }, h('div', { class: 'fp__card fp__missing' },
        h('span', { class: 'fp__warn' }, 'Not on this device'), h('button', { type: 'button', class: 'fp__btn', onclick: pick }, 'Upload the font'))));
    }
    for (const id of IDS) kids.push(h('div', { class: 'fp__item' }, card(id, FONTS[id].label, `ce-${id}`)));
    const up = h('button', { type: 'button', class: 'fp__card fp__upload', onclick: pick }, h('span', { class: 'fp__icon', 'aria-hidden': 'true' }), h('span', { class: 'fp__name' }, 'Upload font'), h('span', { class: 'fp__help' }, 'TTF or OTF'));
    up.firstElementChild!.innerHTML = icon('upload', 20);
    kids.push(h('div', { class: 'fp__item' }, up));
    row.replaceChildren(...kids);
    const sel = Math.max(0, ids.indexOf(v.fontId));
    radios.forEach((r, i) => (r.tabIndex = i === sel ? 0 : -1));
    return sel;
  }
  row.addEventListener('keydown', radioKeys(() => radios, (i) => o.onPick(ids[i]!)));
  const start = (): void => { io?.disconnect(); for (const id of IDS) loadFace(`ce-${id}`, faceUrl(id)); };
  if (typeof IntersectionObserver !== 'undefined') { io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && start()); io.observe(el); } else start();

  return {
    el,
    set(next) {
      v = next;
      if (v.custom) loadFace('ce-custom', v.custom.bytes);
      const had = row.contains(document.activeElement);
      const at = had ? ids[radios.indexOf(document.activeElement as HTMLElement)] : undefined;
      const sel = paint();
      // the focused button may be gone (Replace / Remove menu, Upload card): keep focus inside the row
      if (had) (at !== undefined && ids.includes(at) ? radios[ids.indexOf(at)] : radios[sel])?.focus();
    },
    destroy() { io?.disconnect(); el.remove(); },
  };
}
