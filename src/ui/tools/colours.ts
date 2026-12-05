import { h } from '../dom';
import { createSwatches } from '../components/swatches';
import { DEFAULTS } from '../../state';
import type { Ctx } from '../types';
import { sourceOf, sync } from './logo';
import './colours.css';

export function mount(ctx: Ctx): void {
  const root = h('div', { class: 'colours-tool' });
  ctx.slots.panels.colours.append(root);
  // swatches read this while they are built; composition-root tests mount with an empty engine
  const cap = () => { try { return ctx.design().get().capColor; } catch { return DEFAULTS.capColor; } };
  const mk = (label: string, key: 'capColor' | 'textColor' | 'logoColor', contrast = true) => {
    const sw = createSwatches({
      label, value: DEFAULTS[key],
      onChange: (hex) => { ctx.design().set({ [key]: hex.toLowerCase() }); refresh(); },
      ...(contrast ? { contrastWith: cap } : {}),
    });
    root.append(sw.el);
    return sw;
  };
  const capSw = mk('Cap colour', 'capColor', false), textSw = mk('Text thread', 'textColor'), logoSw = mk('Logo thread', 'logoColor');

  function refresh(): void {
    const d = ctx.design(), s = d.get(), a = d.assets();
    capSw.set(s.capColor); textSw.set(s.textColor); logoSw.set(s.logoColor);
    // no thread colour to pick without a logo, or when the logo keeps its own colours
    logoSw.el.hidden = sourceOf(s, a) === 'none' || (!!a.logo && s.logoOriginal);
  }
  sync(ctx, refresh);
}
