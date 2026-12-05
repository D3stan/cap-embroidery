import './compare.css';
import { announce } from '../announce';
import { createDesignRow } from '../components/designRow';
import { openSheet } from '../components/sheet';
import { toast } from '../components/toast';
import { h } from '../dom';
import { history } from '../history';
import { fail, session } from '../menus';
import type { Assets, CheckReport } from '../../engine/types';
import type { Ctx, DesignTarget, UiState } from '../types';
import { createArtworkCompare } from './artworkCompare';
import { createDivider } from './divider';
import { confirmDiscard, openKeep } from './keep';
import { createLabels } from './labels';
import { createModeStrip } from './modeStrip';
import { clearSide, failCount, feed } from './table';

type Cmp = NonNullable<UiState['compare']>;

/** Compare session (04-ui U14): start/stop slot B, route edits to the chosen side, own the strip, labels and divider. */
export function mount(ctx: Ctx): void {
  const { engine, app, store, cmd } = ctx;
  let live: { b: DesignTarget; bId: string | null; bName: string; divider: ReturnType<typeof createDivider>; labels: ReturnType<typeof createLabels>; art: ReturnType<typeof createArtworkCompare> } | null = null;
  let lastA: CheckReport | null = null;
  const heading = ctx.slots.topbar.querySelector('.topbar__heading');
  const badges = (): void => { live?.labels.badge('a', failCount('a')); live?.labels.badge('b', failCount('b')); };
  engine.onReport((r) => { lastA = r; if (live) { feed('a', r, () => engine.get()); badges(); } });
  let starting = false;
  const patch = (p: Partial<Cmp>): void => { const c = store.get().compare; if (c) store.set({ compare: { ...c, ...p } }); };

  const strip = createModeStrip({
    mode: 'wipe', ghost: 0.5,
    onMode: (m) => { engine.compare.setMode(m); patch({ mode: m }); },
    onGhost: (g) => { engine.compare.setGhost(g); patch({ ghost: g }); },
  });
  ctx.slots.compareStrip.append(strip.el);

  const pick = (side: 'a' | 'b'): void => {
    const c = store.get().compare;
    if (!live || !c || c.editing === side) return;
    ctx.setTarget(side === 'b' ? live.b : null); // before the store change: tools re-read design() on `editing`
    const split = c.mode === 'wipe' ? (side === 'a' ? 0.85 : 0.15) : c.split; // in wipe, the picked side mostly fills the stage (knob stays on-stage)
    const ghost = c.mode === 'ghost' ? (side === 'a' ? 0 : 1) : c.ghost; // in ghost, the picked side is the one shown
    engine.compare.setSplit(split); engine.compare.setGhost(ghost);
    patch({ editing: side, split, ghost });
    announce(`Editing ${side.toUpperCase()}, ${side === 'a' ? session.name : live.bName}`);
  };

  async function begin(id?: string): Promise<void> {
    if (store.get().compare || starting) { toast.show({ msg: 'Already comparing. Close the comparison first.' }); return; }
    starting = true;
    try {
      let name = `${session.name} copy`, warn: string | undefined;
      let src: { state: ReturnType<typeof engine.get>; assets: Assets } = { state: engine.get(), assets: app.currentAssets() };
      if (id) {
        src = await app.readDesign(id);
        name = (await app.listDesigns().catch(() => [])).find((d) => d.id === id)?.name ?? 'Saved design';
        warn = (src as { warnings?: string[] }).warnings?.[0];
        if (warn) toast.show({ msg: warn });
      }
      const slot = await engine.compare.start({ state: src.state, logo: src.assets.logo?.asset ?? null, font: src.assets.font?.font ?? null });
      let assets = src.assets;
      const b: DesignTarget = {
        set: slot.set, get: slot.get, onReport: slot.onReport, drawFlat: slot.drawFlat, inkSize: slot.inkSize,
        assets: () => assets,
        async setAssets(p) {
          const next = { ...assets, ...p };
          if ('logo' in p) slot.setLogo(next.logo?.asset ?? null);
          if ('font' in p) await slot.setCustomFont(next.font?.font ?? null);
          assets = next; // only once the slot accepted it
        },
      };
      const divider = createDivider({ value: 0.5, onChange: (v) => { engine.compare.setSplit(v); patch({ split: v }); } });
      const labels = createLabels({ a: session.name, b: name, onPick: pick });
      ctx.slots.stage.append(divider.el, labels.el);
      live = { b, bId: id ?? null, bName: name, divider, labels, art: createArtworkCompare(ctx, slot) };
      if (src.state.fontId === 'custom' && !src.assets.font) labels.warn('b', 'Font missing');
      feed('a', lastA, () => engine.get());
      slot.onReport((r) => { feed('b', r, slot.get); badges(); });
      badges();
      engine.compare.setMode('wipe'); engine.compare.setSplit(0.5); engine.compare.setGhost(0.5);
      ctx.setTarget(b); // edits go to B first
      store.set({ compare: { mode: 'wipe', split: 0.5, ghost: 0.5, editing: 'b' } });
      announce(`Comparing with ${name}`);
      strip.seg.el.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    } catch (e) { teardown(); fail(ctx, e); } finally { starting = false; }
  }

  let asking = false;
  async function exit(): Promise<void> {
    if (!live || asking) return;
    if (history.forSide('b').canUndo()) { // B has edits that exist nowhere else
      asking = true;
      const r = await confirmDiscard((document.activeElement as HTMLElement | null) ?? document.body).finally(() => { asking = false; });
      if (r === 'keep') { cmd.emit('keep'); return; }
      if (r !== 'discard' || !live) return;
    }
    leave();
  }
  function leave(): void {
    teardown();
    announce('Left compare');
    document.querySelector<HTMLElement>('.topbar__name')?.focus();
  }

  /** Undoes everything `begin` may have done; safe to call at any point of a failed start. */
  function teardown(): void {
    engine.compare.stop();
    ctx.setTarget(null);
    live?.divider.destroy(); live?.labels.destroy(); live?.art.destroy(); live = null;
    clearSide('b');
    ctx.slots.stage.removeAttribute('data-cmp-mode');
    if (store.get().compare) store.set({ compare: null });
  }

  function chooser(opener: HTMLElement): void {
    let rows: ReturnType<typeof createDesignRow>[] = [];
    let closed = false;
    const dup = h('button', { type: 'button', class: 'cmpsheet__dup', onclick: () => { s.close(); void begin(); } }, 'Duplicate this design');
    const list = h('ul', { class: 'cmplist', role: 'list', style: 'margin:0;padding:0' });
    const note = h('p', { class: 'cmpsheet__empty' }, 'Loading saved designs…');
    const s = openSheet({
      title: 'Compare with…', width: 480, opener, onClose: () => { closed = true; rows.forEach((r) => r.destroy()); },
      body: h('div', { class: 'cmpsheet' }, dup, h('h3', { class: 'cmpsheet__h' }, 'Saved designs'), note, list),
    });
    void app.listDesigns().then((ds) => {
      if (closed) return;
      note.hidden = ds.length > 0;
      note.textContent = 'Nothing saved yet.';
      rows = ds.map((d) => createDesignRow(d, { current: d.id === session.id, onOpen: () => { s.close(); void begin(d.id); }, onMore: () => {} }));
      list.replaceChildren(...rows.map((r) => r.el));
    }, () => { note.textContent = 'Could not read saved designs.'; });
  }

  cmd.on('compare', (arg) => {
    if (typeof arg === 'string') void begin(arg);
    else if (store.get().compare || starting) toast.show({ msg: 'Already comparing. Close the comparison first.' });
    else chooser((document.activeElement as HTMLElement | null) ?? document.body);
  });
  cmd.on('compare-exit', () => void exit());
  cmd.on('keep', () => {
    if (!live) return;
    openKeep(ctx, { a: session.name, b: live.bName, bTarget: live.b, bId: live.bId, leave }, (document.activeElement as HTMLElement | null) ?? document.body);
  });
  store.subscribe((s) => {
    if (heading) heading.textContent = s.compare ? `Editing ${s.compare.editing.toUpperCase()}` : 'Compare';
    if (!s.compare) return;
    ctx.slots.stage.dataset.cmpMode = s.compare.mode;
    strip.set(s.compare.mode, s.compare.ghost);
    live?.divider.set(s.compare.split);
    live?.labels.set(s.compare.mode, s.compare.editing);
    stack();
  });
  const stack = (): void => { // the engine stacks A over B when the stage is portrait (slot.ts sideRects)
    const r = ctx.slots.stage.getBoundingClientRect();
    live?.labels.el.toggleAttribute('data-stack', r.width < r.height);
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(stack).observe(ctx.slots.stage);
}
