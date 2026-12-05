import './shell.css';
import { h } from './dom';
import { icon, type IconName } from './icons';
import type { Tool } from './types';

export const TOOLS: Tool[] = ['text', 'logo', 'colours', 'layout', 'check'];

export interface Shell {
  el: HTMLElement; topbar: HTMLElement; stage: HTMLElement; view: HTMLElement; overlay: HTMLElement;
  compareStrip: HTMLElement; panel: HTMLElement; handle: HTMLButtonElement; panelHeader: HTMLElement;
  panels: Record<Tool, HTMLElement>; tabs: HTMLElement; aside: HTMLElement;
}

/** An element holding an inline SVG icon. */
export function ico(name: IconName, size = 24, cls = 'ico'): HTMLElement {
  const s = h('span', { class: cls });
  s.innerHTML = icon(name, size);
  return s;
}

/** Builds the empty app frame (04-ui §3.1); other modules fill the slots. `#view` is where the engine puts its canvas. */
export function createShell(root: HTMLElement): Shell {
  const view = h('div', { id: 'view', class: 'stage__view' });
  const overlay = h('div', { class: 'stage__overlay' });
  const stage = h('main', { class: 'stage' }, view, overlay);
  const panels = Object.fromEntries(
    TOOLS.map((t) => [t, h('div', { class: 'panel__tool', role: 'tabpanel', id: `panel-${t}`, 'aria-labelledby': `tab-${t}`, hidden: true })]),
  ) as unknown as Record<Tool, HTMLElement>;
  const handle = h('button', { type: 'button', class: 'panel__handle', 'aria-label': 'Expand tools' }, h('i'));
  const panelHeader = h('div', { class: 'panel__header' });
  const panel = h('section', { class: 'panel', 'aria-label': 'Tools' },
    handle, panelHeader, h('div', { class: 'panel__body' }, ...TOOLS.map((t) => panels[t])));
  const el = h('div', { class: 'shell' },
    h('h1', { class: 'sr-only' }, 'Cap Embroidery'),
    h('header', { class: 'topbar' }),
    stage,
    h('div', { class: 'compare-strip', hidden: true }),
    panel,
    h('nav', { class: 'tabbar', 'aria-label': 'Tools' }),
    h('aside', { class: 'aside', 'aria-label': 'Check' }),
    h('p', { class: 'shell__note' }, 'Rotate to portrait for the best view'),
  );
  root.append(el);
  const q = (s: string) => el.querySelector<HTMLElement>(s)!;
  return { el, topbar: q('.topbar'), stage, view, overlay, compareStrip: q('.compare-strip'), panel,
    handle, panelHeader, panels, tabs: q('.tabbar'), aside: q('.aside') };
}
