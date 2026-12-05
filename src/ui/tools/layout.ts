import { h } from '../dom';
import { createSlider } from '../components/slider';
import { history } from '../history';
import { DEFAULTS } from '../../state';
import type { Ctx, DesignState } from '../types';
import { sync } from './logo';
import './layout.css';

type Key = 'capH' | 'tracking' | 'curve' | 'yoff';
const mm = (v: number): string => `${+v.toFixed(1)} mm`;
// `scale` converts state units to slider units (tracking is stored in em, shown as %)
export const ROWS: { key: Key; label: string; min: number; max: number; step: number; scale: number; format(v: number): string; words: string; tick?: { at: number; label: string } }[] = [
  { key: 'capH', label: 'Letter height', min: 3, max: 12, step: 0.1, scale: 1, format: mm, words: 'millimetres' },
  { key: 'tracking', label: 'Letter spacing', min: 0, max: 30, step: 1, scale: 100, format: (v) => `${v}%`, words: 'percent' },
  { key: 'curve', label: 'Arc', min: -8, max: 12, step: 0.1, scale: 1, format: mm, words: 'millimetres', tick: { at: 0, label: 'Flat' } },
  { key: 'yoff', label: 'Height on cap', min: -15, max: 20, step: 0.5, scale: 1, format: mm, words: 'millimetres' },
];
export const toState = (r: { scale: number }, v: number): number => +(v / r.scale).toFixed(4);
export const fromState = (r: { scale: number }, s: DesignState, k: Key): number => Math.round(s[k] * r.scale * 100) / 100;

export function mount(ctx: Ctx): void {
  const root = h('div', { class: 'layout-tool' });
  ctx.slots.panels.layout.append(root);
  const sliders = ROWS.map((r) => {
    const sl = createSlider({
      label: r.label, min: r.min, max: r.max, step: r.step, value: fromState(r, DEFAULTS, r.key), format: r.format,
      valuetext: (v) => `${r.label} ${v} ${r.words}`, tick: r.tick,
      onInput: (v) => ctx.design().set({ [r.key]: toState(r, v) }), onCommit: () => history.breakBurst(),
    });
    root.append(sl.el);
    return sl;
  });
  root.append(h('p', { class: 'layout-tool__help' }, 'Sizes are real millimetres on the cap. The front area fits 100 × 60 mm.'));
  sync(ctx, () => { const s = ctx.design().get(); ROWS.forEach((r, i) => sliders[i]!.set(fromState(r, s, r.key))); });
}
