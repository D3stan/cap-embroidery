import { createSegmented } from '../components/segmented';
import { createSlider } from '../components/slider';
import { h } from '../dom';

type Mode = 'wipe' | 'side' | 'ghost';

/** Wipe / Side by side / Ghost, plus the ghost opacity slider (only in ghost mode). */
export function createModeStrip(o: { mode: Mode; ghost: number; onMode(m: Mode): void; onGhost(v: number): void }) {
  const seg = createSegmented<Mode>({
    label: 'Compare mode', value: o.mode, onChange: o.onMode,
    options: [{ value: 'wipe', label: 'Wipe' }, { value: 'side', label: 'Side by side' }, { value: 'ghost', label: 'Ghost' }],
  });
  const slider = createSlider({
    label: 'Ghost opacity', min: 0, max: 100, step: 5, value: o.ghost * 100, steppers: false,
    format: (v) => `${v}%`, valuetext: (v) => `${v} percent`, onInput: (v) => o.onGhost(v / 100), onCommit: () => {},
  });
  slider.el.hidden = o.mode !== 'ghost';
  const el = h('div', { class: 'cmpstrip' }, seg.el, slider.el);
  return {
    el, seg,
    set(mode: Mode, ghost: number): void { seg.set(mode); slider.set(ghost * 100); slider.el.hidden = mode !== 'ghost'; },
    destroy() { seg.destroy(); slider.destroy(); el.remove(); },
  };
}
