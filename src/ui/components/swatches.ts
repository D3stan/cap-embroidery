import { h } from '../dom';
import { icon } from '../icons';
import { PALETTE, contrastRatio, luminance, nearestName, paletteName, sameHex } from '../palette';
import { radioKeys } from './segmented';
import './swatches.css';

const checkInk = (hex: string): string => (luminance(hex) > 0.4 ? '#000' : '#fff');

export function createSwatches(o: { label: string; value: string; onChange(hex: string): void; contrastWith?(): string }):
  { el: HTMLElement; set(hex: string): void; refresh(): void; destroy(): void } {
  let cur = o.value;
  const name = h('span', { class: 'swatches__name' });
  const cell = (label: string, fill: string) => {
    const dot = h('i', { class: 'swatches__dot', style: fill }); dot.innerHTML = icon('check', 18);
    return { dot, btn: h('button', { type: 'button', role: 'radio', class: 'swatches__sw', 'aria-label': label, 'aria-checked': false }, dot) };
  };
  const cells = PALETTE.map((p) => ({ p, ...cell(p.name, `background:${p.hex};color:${checkInk(p.hex)}`) }));
  const custom = cell('Custom', '');
  custom.btn.dataset.custom = 'true';
  custom.dot.classList.add('swatches__dot--custom');
  const picker = h('input', { type: 'color', class: 'sr-only', tabindex: -1, 'aria-hidden': 'true', value: cur.toLowerCase() });
  const grid = h('div', { class: 'swatches__grid', role: 'radiogroup', 'aria-label': o.label }, cells.map((c) => c.btn), custom.btn, picker);
  const note = h('p', { class: 'swatches__note', 'aria-live': 'polite' });
  const el = h('div', { class: 'swatches' }, h('div', { class: 'swatches__head' }, h('span', { class: 'swatches__label' }, o.label), name), grid, note);
  const all = [...cells.map((c) => c.btn), custom.btn];

  const paint = (): void => {
    const pal = cells.findIndex((c) => sameHex(c.p.hex, cur)), isCustom = pal < 0;
    cells.forEach((c, i) => c.btn.setAttribute('aria-checked', String(i === pal)));
    custom.btn.setAttribute('aria-checked', String(isCustom));
    custom.btn.setAttribute('aria-label', isCustom ? `Custom ${cur.toUpperCase()}` : 'Custom');
    custom.dot.setAttribute('style', isCustom ? `background:${cur};color:${checkInk(cur)}` : '');
    custom.dot.classList.toggle('swatches__dot--custom', !isCustom);
    const tab = isCustom ? all.length - 1 : pal;
    all.forEach((b, i) => { b.tabIndex = i === tab ? 0 : -1; });
    name.textContent = paletteName(cur) ?? `Custom ${cur.toUpperCase()}`;
    picker.value = cur.toLowerCase();
    const cap = o.contrastWith?.();
    const weak = !!cap && contrastRatio(cur, cap) < 1.5;
    note.hidden = !weak;
    note.replaceChildren(...(weak ? [h('span', { class: 'swatches__warn' }, ''), `${nearestName(cur)} on ${nearestName(cap!).toLowerCase()} will be hard to see.`] : []));
    if (weak) note.firstElementChild!.innerHTML = icon('bad', 16);
  };
  const commit = (hex: string): void => { if (sameHex(hex, cur)) return; cur = hex; paint(); o.onChange(hex); };

  cells.forEach((c) => c.btn.addEventListener('click', () => commit(c.p.hex)));
  custom.btn.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => commit(picker.value.toUpperCase()));
  grid.addEventListener('keydown', radioKeys(() => all, (i) => { if (i < cells.length) commit(cells[i]!.p.hex); } /* Custom: focus only, Enter/Space opens the picker */));
  paint();
  return { el, set(hex) { cur = hex; paint(); }, refresh: paint, destroy() { el.remove(); } };
}
