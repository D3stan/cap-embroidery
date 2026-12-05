import { h } from '../dom';
import { icon } from '../icons';
import { createSegmented } from '../components/segmented';
import { createSlider } from '../components/slider';
import { createUpload } from '../components/upload';
import { history } from '../history';
import type { Assets, Ctx, DesignState, DesignTarget } from '../types';
import './logo.css';

export type Source = 'star' | 'logo' | 'none';
/** "No logo" is logoSize 0 (no engine change); `want` only matters while no file is uploaded yet. */
export const sourceOf = (s: DesignState, a: Assets, want: Source = 'star'): Source =>
  s.logoSize <= 0 ? 'none' : a.logo ? 'logo' : want === 'logo' ? 'logo' : 'star';

const FALLBACK_SIZE = 5, PNG_NOTE = 'Embroidery usually uses 1–6 thread colours.';
const mm = (v: number): string => `${+v.toFixed(1)} mm`;

export function mount(ctx: Ctx): void {
  const root = h('div', { class: 'logo-tool' });
  ctx.slots.panels.logo.append(root);
  let want: Source = 'star', last = FALLBACK_SIZE, shownAsset: unknown, thumbUrl = '';

  const src = createSegmented<Source>({
    label: 'Logo source', value: 'star',
    options: [{ value: 'star', label: 'Star' }, { value: 'logo', label: 'Your logo' }, { value: 'none', label: 'No logo' }],
    onChange(v) {
      const d = ctx.design();
      if (v === 'none') { if (d.get().logoSize > 0) last = d.get().logoSize; d.set({ logoSize: 0 }); refresh(); return; }
      want = v;
      void (async () => {
        if (v === 'star' && d.assets().logo) await d.setAssets({ logo: null });
        if (d.get().logoSize <= 0) d.set({ logoSize: last }); // restores the size from before "No logo"
        refresh();
      })();
    },
  });
  const up = createUpload({
    title: 'Add your logo', help: 'SVG up to 1 MB or PNG up to 5 MB', accept: '.svg,.png,image/svg+xml,image/png',
    async onFile(f) {
      up.setBusy(f.name);
      try {
        const d = ctx.design(), l = await ctx.app.parseLogo(f);
        await d.setAssets({ logo: l });
        const p = { ...(d.get().logoSize <= 0 ? { logoSize: last } : {}), ...(l.asset.kind === 'png' ? { logoOriginal: false } : {}) };
        if (Object.keys(p).length) d.set(p);
        history.breakBurst(); // one upload = one undo step
      } catch (e) {
        up.setError(e instanceof Error && e.message ? e.message : 'Use an SVG or a PNG');
        return;
      }
      refresh();
    },
    onRemove() { void ctx.design().setAssets({ logo: null }).then(() => { want = 'star'; refresh(); }); },
  });
  const size = createSlider({
    label: 'Logo size', min: 1, max: 30, step: 0.5, value: FALLBACK_SIZE, format: mm,
    valuetext: (v) => `Logo size ${+v.toFixed(1)} millimetres`,
    onInput: (v) => { last = v; ctx.design().set({ logoSize: v }); }, onCommit: () => history.breakBurst(),
  });
  const mode = createSegmented<'original' | 'one'>({
    label: 'Logo colours', value: 'one', options: [{ value: 'original', label: 'Original' }, { value: 'one', label: 'One thread colour' }],
    onChange: (v) => ctx.design().set({ logoOriginal: v === 'original' }),
  });
  const notes = h('div', { class: 'logo-tool__notes', 'aria-live': 'polite' });
  const modeBox = h('div', { class: 'logo-tool__group' }, h('span', { class: 'logo-tool__label' }, 'Logo colours'), mode.el);
  root.append(src.el, up.el, notes, size.el, modeBox);

  function refresh(): void {
    const d = ctx.design(), s = d.get(), a = d.assets();
    if (a.logo) want = 'logo';
    else if (shownAsset) want = 'star'; // the file went away (undo, Remove): show what the cap shows
    const choice = sourceOf(s, a, want);
    if (s.logoSize > 0) last = s.logoSize;
    src.set(choice);
    up.el.hidden = choice !== 'logo';
    size.set(s.logoSize > 0 ? s.logoSize : last); size.setDisabled(choice === 'none');
    modeBox.hidden = !(choice === 'logo' && a.logo);
    mode.set(s.logoOriginal ? 'original' : 'one');
    if (a.logo !== shownAsset) { // only touch the tile when the file changed, so an error stays visible
      shownAsset = a.logo;
      if (thumbUrl) URL.revokeObjectURL(thumbUrl);
      thumbUrl = '';
      if (a.logo) {
        thumbUrl = URL.createObjectURL(new Blob([a.logo.blob.bytes], { type: a.logo.blob.type }));
        up.setDone({ name: a.logo.blob.name, meta: a.logo.asset.kind.toUpperCase(), thumb: thumbUrl });
      } else up.setDone(null);
    }
    const texts = [...(a.logo?.asset.warnings ?? []), ...(a.logo?.asset.kind === 'png' && !s.logoOriginal ? [PNG_NOTE] : [])];
    const joined = [...new Set(texts)].join('\n');
    if (joined !== notes.dataset.text) { // replacing the nodes re-announces them, so only on a real change
      notes.dataset.text = joined;
      notes.replaceChildren(...(joined ? joined.split('\n') : []).map((t) => {
        const i = h('span', { 'aria-hidden': 'true' }); i.innerHTML = icon('bad', 16);
        return h('p', { class: 'logo-tool__note' }, i, t);
      }));
    }
  }
  sync(ctx, refresh);
}

/** Re-read on report, and re-attach when the edited design changes (compare A/B). */
export function sync(ctx: Ctx, refresh: () => void): void {
  const seen = new WeakSet<DesignTarget>();
  const go = (): void => {
    const d = ctx.design();
    if (!seen.has(d)) { seen.add(d); d.onReport(() => { if (ctx.design() === d) refresh(); }); }
    refresh();
  };
  ctx.store.subscribe((s, p) => { if (s.compare?.editing !== p.compare?.editing || !s.compare !== !p.compare) go(); });
  go();
}
