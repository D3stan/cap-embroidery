import { h } from '../dom';
import { createSwatches } from '../components/swatches';
import { history } from '../history';
import { DEFAULTS } from '../../state';
import type { Ctx } from '../types';
import { sourceOf, sync } from './logo';
import './colours.css';

export function mount(ctx: Ctx): void {
  const root = h('div', { class: 'colours-tool' });
  ctx.slots.panels.colours.append(root);
  const cap = () => ctx.design().get().capColor;
  const mk = (label: string, key: 'capColor' | 'textColor' | 'logoColor', contrast = true) => {
    const sw = createSwatches({
      label, value: DEFAULTS[key],
      onChange: (hex) => { ctx.design().set({ [key]: hex.toLowerCase() }); history.breakBurst(); refresh(); },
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
