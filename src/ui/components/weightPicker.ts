import { h } from '../dom';
import { radioKeys } from './segmented';
import './weightPicker.css';

export const WEIGHT_NAMES: Record<number, string> = { 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };

export interface WeightView { weights: number[]; weight: number; italic: boolean; hasItalic: boolean; custom: boolean }

/** Weight chips (only faces that exist) + italic toggle; a custom font gets a note instead (04-ui 3.9). */
export function createWeightPicker(o: { onWeight(w: number): void; onItalic(on: boolean): void }): { el: HTMLElement; set(v: WeightView): void; destroy(): void } {
  const group = h('div', { class: 'wp__chips', role: 'radiogroup', 'aria-label': 'Weight' });
  const it = h('button', { type: 'button', class: 'wp__italic', 'aria-pressed': false, 'aria-label': 'Italic', onclick: () => o.onItalic(it.getAttribute('aria-pressed') !== 'true') }, 'I');
  const note = h('p', { class: 'wp__note' }, 'Weights come from your font file.');
  const el = h('div', { class: 'wp' }, group, it, note);
  let btns: HTMLButtonElement[] = [], ws: number[] = [];
  group.addEventListener('keydown', radioKeys(() => btns, (i) => o.onWeight(ws[i]!)));
  return {
    el,
    set(v) {
      el.dataset.custom = String(v.custom);
      group.hidden = v.custom; note.hidden = !v.custom;
      if (ws.join() !== v.weights.join()) {
        ws = v.weights;
        btns = ws.map((w) => h('button', { type: 'button', role: 'radio', class: 'wp__chip', style: `font-weight:${w}`, onclick: () => o.onWeight(w) }, WEIGHT_NAMES[w] ?? String(w)));
        group.replaceChildren(...btns);
      }
      const sel = ws.indexOf(v.weight), tab = Math.max(0, sel);
      btns.forEach((b, i) => { b.setAttribute('aria-checked', String(i === sel)); b.tabIndex = i === tab ? 0 : -1; });
      it.hidden = v.custom || !v.hasItalic;
      it.setAttribute('aria-pressed', String(v.italic));
    },
    destroy() { el.remove(); },
  };
}
