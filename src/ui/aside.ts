import './aside.css';
import type { DesignSummary } from '../engine/types';
import { h } from './dom';
import type { Ctx } from './types';

/** Desktop aside (04-ui §4): Check card, Get files card, 3 recent designs. Hidden by CSS below 1200 px. */
export function createAside(ctx: Ctx, host: HTMLElement): { setCheck(body: Node): void } {
  const check = h('section', { class: 'aside__card', 'aria-label': 'Embroidery check' });
  const recent = h('ul', { class: 'aside__recent', role: 'list' });
  const all = h('button', { type: 'button', class: 'aside__link', onclick: () => ctx.cmd.emit('my-designs') }, 'All designs');
  const recentCard = h('section', { class: 'aside__card', 'aria-labelledby': 'aside-recent', hidden: true },
    h('h2', { class: 'aside__title', id: 'aside-recent' }, 'Recent designs'), recent, all);
  host.replaceChildren(
    check,
    h('section', { class: 'aside__card', 'aria-labelledby': 'aside-files' },
      h('h2', { class: 'aside__title', id: 'aside-files' }, 'Get files'),
      h('p', { class: 'aside__text' }, 'Artwork, preview and spec sheet for your embroiderer.'),
      h('button', { type: 'button', class: 'aside__btn', onclick: () => ctx.cmd.emit('get-files') }, 'Download files')),
    recentCard,
  );

  let urls: string[] = [];
  async function refresh(): Promise<void> {
    let items: DesignSummary[] = [];
    try { items = (await ctx.app.listDesigns?.() ?? []).sort((a, b) => b.savedAt - a.savedAt).slice(0, 3); } catch { /* storage blocked: no list */ }
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];
    recent.replaceChildren(...items.map((d) => {
      const img = h('span', { class: 'aside__thumb' });
      if (d.thumb) { const u = URL.createObjectURL(d.thumb); urls.push(u); img.style.backgroundImage = `url(${u})`; }
      return h('li', null, h('button', { type: 'button', class: 'aside__row', onclick: () => ctx.cmd.emit('my-designs') }, img,
        h('span', { class: 'aside__name' }, d.name),
        h('span', { class: 'aside__date' }, new Date(d.savedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))));
    }));
    recentCard.hidden = items.length === 0;
  }
  void refresh();
  ctx.app.onDesignsChanged?.(() => void refresh()); // optional: shell tests mount with a bare app stub
  return { setCheck: (body) => check.replaceChildren(body) };
}
