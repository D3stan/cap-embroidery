import './tabs.css';
import { h } from './dom';
import type { IconName } from './icons';
import { ico, TOOLS, type Shell } from './shell';
import type { Ctx, Tool } from './types';

const META: Record<Tool, { label: string; icon: IconName }> = {
  text: { label: 'Text', icon: 'text' }, logo: { label: 'Logo', icon: 'logo' }, colours: { label: 'Colours', icon: 'colours' },
  layout: { label: 'Layout', icon: 'layout' }, check: { label: 'Check', icon: 'checktab' },
};
const compactLayout = () => matchMedia('(max-width: 767.98px)').matches;

/** Tab bar / rail, panel visibility and the two-height panel (04-ui §3.4). */
export function mount(ctx: Ctx, sh: Shell): void {
  const { store, cmd } = ctx;
  const badge = h('span', { class: 'tab__badge', hidden: true });
  const tabs = TOOLS.map((t) => {
    const b = h('button', { type: 'button', role: 'tab', class: 'tab press', id: `tab-${t}`, 'aria-controls': `panel-${t}`, dataset: { tool: t },
      onclick: () => pick(t),
      onkeydown: (e: Event) => key(e as KeyboardEvent, t) },
      h('span', { class: 'tab__icon' }, ico(META[t].icon), t === 'check' ? badge : null),
      h('span', { class: 'tab__label' }, META[t].label));
    return b;
  });
  sh.tabs.setAttribute('role', 'tablist');
  sh.tabs.append(...tabs);

  const toggle = () => compactLayout() && store.set({ detent: store.get().detent === 'compact' ? 'expanded' : 'compact' });
  function pick(t: Tool) { if (store.get().tool === t) toggle(); else store.set({ tool: t }); }
  function key(e: KeyboardEvent, t: Tool) {
    const i = TOOLS.indexOf(t);
    const to = ({ ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: TOOLS.length - 1 } as Record<string, number | undefined>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = TOOLS[(to + TOOLS.length) % TOOLS.length];
    store.set({ tool: next });
    sh.tabs.querySelector<HTMLElement>(`#tab-${next}`)!.focus();
  }
  cmd.on('open-check', () => store.set({ tool: 'check', detent: 'expanded' }));

  // --- detents: stage = 55 % / 35 % of the space between the bars, set in px on change only ---
  let room = 0; // px the panel travels between detents
  function layout() {
    if (store.get().kb) return;
    const space = sh.el.clientHeight - sh.topbar.offsetHeight - sh.tabs.offsetHeight;
    const compact = Math.round(space * 0.55), expanded = Math.max(Math.round(space * 0.35), 200);
    room = Math.max(0, compact - expanded);
    sh.el.style.setProperty('--stage-h', `${store.get().detent === 'compact' ? compact : Math.min(expanded, compact)}px`);
    sh.el.style.setProperty('--drag-room', `${room}px`);
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(layout).observe(sh.el);

  let drag: { y0: number; base: number; pos: number; v: number; t: number; y: number } | null = null;
  let moved = false;
  const rest = (d: 'compact' | 'expanded') => (d === 'expanded' ? -room : 0);
  const rubber = (x: number) => Math.min(x * 0.35, 48);
  sh.handle.addEventListener('pointerdown', (e) => {
    if (!compactLayout()) return;
    sh.handle.setPointerCapture(e.pointerId);
    const base = rest(store.get().detent);
    drag = { y0: e.clientY, base, pos: base, v: 0, t: e.timeStamp, y: e.clientY };
    sh.panel.style.transition = 'none';
  });
  sh.handle.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const raw = drag.base + e.clientY - drag.y0;
    drag.pos = raw > 0 ? rubber(raw) : raw < -room ? -room - rubber(-room - raw) : raw;
    const dt = e.timeStamp - drag.t;
    if (dt > 0) drag.v = ((e.clientY - drag.y) / dt) * 1000;
    drag.t = e.timeStamp; drag.y = e.clientY;
    if (Math.abs(e.clientY - drag.y0) > 4) moved = true;
    sh.panel.style.transform = `translateY(${drag.pos}px)`;
  });
  const release = () => {
    if (!drag) return;
    const pos = Math.min(0, Math.max(-room, drag.pos)), projected = pos + drag.v * 0.1;
    drag = null;
    const next = projected < -room / 2 ? 'expanded' : 'compact';
    store.set({ detent: next }); // layout() runs from the subscription: one resize
    // continue from where the finger left the panel, then snap
    sh.panel.style.transform = `translateY(${pos - rest(next)}px)`;
    void sh.panel.offsetHeight;
    sh.panel.style.transition = '';
    sh.panel.style.transform = '';
    setTimeout(() => (moved = false));
  };
  sh.handle.addEventListener('pointerup', release);
  sh.handle.addEventListener('pointercancel', release);
  sh.handle.addEventListener('click', () => { if (!moved) toggle(); });

  const render = () => {
    const s = store.get();
    tabs.forEach((b) => {
      const on = b.dataset.tool === s.tool;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && compactLayout()) b.setAttribute('aria-expanded', String(s.detent === 'expanded')); else b.removeAttribute('aria-expanded');
    });
    TOOLS.forEach((t) => (sh.panels[t].hidden = t !== s.tool));
    badge.hidden = s.fails === 0;
    badge.textContent = String(s.fails);
    const check = tabs[TOOLS.indexOf('check')];
    check.setAttribute('aria-label', s.fails ? `Check, ${s.fails} ${s.fails === 1 ? 'thing' : 'things'} to fix` : 'Check');
    sh.handle.setAttribute('aria-label', s.detent === 'compact' ? 'Expand tools' : 'Collapse tools');
    sh.handle.setAttribute('aria-expanded', String(s.detent === 'expanded'));
    sh.el.dataset.detent = s.detent;
  };
  store.subscribe((s, prev) => {
    render();
    if (s.detent !== prev.detent || s.kb !== prev.kb) layout();
  });
  matchMedia('(max-width: 767.98px)').addEventListener?.('change', render);
  render();
  layout();
}
