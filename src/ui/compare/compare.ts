import './compare.css';
import { announce } from '../announce';
import { createDesignRow } from '../components/designRow';
import { openSheet } from '../components/sheet';
import { toast } from '../components/toast';
import { h } from '../dom';
import { fail, session } from '../menus';
import type { Assets } from '../../engine/types';
import type { Ctx, DesignTarget, UiState } from '../types';
import { createDivider } from './divider';
import { createLabels } from './labels';
import { createModeStrip } from './modeStrip';

type Cmp = NonNullable<UiState['compare']>;

/** Compare session (04-ui U14): start/stop slot B, route edits to the chosen side, own the strip, labels and divider. */
export function mount(ctx: Ctx): void {
  const { engine, app, store, cmd } = ctx;
  let live: { b: DesignTarget; divider: ReturnType<typeof createDivider>; labels: ReturnType<typeof createLabels> } | null = null;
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
    const split = c.mode === 'wipe' ? (side === 'a' ? 1 : 0) : c.split; // in wipe, the picked side fills the stage
    engine.compare.setSplit(split);
    patch({ editing: side, split });
  };

  async function begin(id?: string): Promise<void> {
    if (store.get().compare || starting) return;
    if (store.get().scene === 'failed') { // shortcut: no Artwork-only compare until U15
      toast.show({ msg: "Compare needs the 3D preview, which isn't available in this browser." });
      return;
    }
    starting = true;
    try {
      let name = `${session.name} copy`;
      let src: { state: ReturnType<typeof engine.get>; assets: Assets } = { state: engine.get(), assets: app.currentAssets() };
      if (id) {
        src = await app.readDesign(id);
        name = (await app.listDesigns()).find((d) => d.id === id)?.name ?? 'Saved design';
      }
      const slot = await engine.compare.start({ state: src.state, logo: src.assets.logo?.asset ?? null, font: src.assets.font?.font ?? null });
      let assets = src.assets;
      const b: DesignTarget = {
        set: slot.set, get: slot.get, onReport: slot.onReport, drawFlat: slot.drawFlat, inkSize: slot.inkSize,
        assets: () => assets,
        async setAssets(p) {
          assets = { ...assets, ...p };
          if ('logo' in p) slot.setLogo(assets.logo?.asset ?? null);
          if ('font' in p) await slot.setCustomFont(assets.font?.font ?? null);
        },
      };
      const divider = createDivider({ value: 0.5, onChange: (v) => { engine.compare.setSplit(v); patch({ split: v }); } });
      const labels = createLabels({ a: session.name, b: name, onPick: pick });
      ctx.slots.stage.append(divider.el, labels.el);
      live = { b, divider, labels };
      engine.compare.setMode('wipe'); engine.compare.setSplit(0.5); engine.compare.setGhost(0.5);
      ctx.setTarget(b); // edits go to B first
      store.set({ compare: { mode: 'wipe', split: 0.5, ghost: 0.5, editing: 'b' } });
      announce(`Comparing with ${name}`);
      strip.seg.el.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    } catch (e) { engine.compare.stop(); fail(ctx, e); } finally { starting = false; }
  }

  function exit(): void {
    // U15 hook: ask "Discard B? [Discard] [Save B]" here, before tearing down, when B has unsaved edits.
    if (!live) return;
    engine.compare.stop();
    ctx.setTarget(null);
    live.divider.destroy(); live.labels.destroy(); live = null;
    ctx.slots.stage.removeAttribute('data-cmp-mode');
    store.set({ compare: null });
    announce('Left compare');
  }

  function chooser(opener: HTMLElement): void {
    let rows: ReturnType<typeof createDesignRow>[] = [];
    const dup = h('button', { type: 'button', class: 'cmpsheet__dup', onclick: () => { s.close(); void begin(); } }, 'Duplicate this design');
    const list = h('ul', { class: 'cmplist', role: 'list', style: 'margin:0;padding:0' });
    const note = h('p', { class: 'cmpsheet__empty' }, 'Loading saved designs…');
    const s = openSheet({
      title: 'Compare with…', width: 480, opener, onClose: () => rows.forEach((r) => r.destroy()),
      body: h('div', { class: 'cmpsheet' }, dup, h('h3', { class: 'cmpsheet__h' }, 'Saved designs'), note, list),
    });
    void app.listDesigns().then((ds) => {
      note.hidden = ds.length > 0;
      note.textContent = 'Nothing saved yet.';
      rows = ds.map((d) => createDesignRow(d, { current: d.id === session.id, onOpen: () => { s.close(); void begin(d.id); }, onMore: () => {} }));
      list.replaceChildren(...rows.map((r) => r.el));
    }, () => { note.textContent = 'Could not read saved designs.'; });
  }

  cmd.on('compare', (arg) => {
    if (typeof arg === 'string') void begin(arg);
    else chooser((document.activeElement as HTMLElement | null) ?? document.body);
  });
  cmd.on('compare-exit', exit);
  store.subscribe((s) => {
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
