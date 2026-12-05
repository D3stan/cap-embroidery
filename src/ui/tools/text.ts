import { FACES } from '../../engine/faces';
import { FONTS } from '../../engine/fonts';
import type { DesignState, FontChoice, FontId } from '../../engine/types';
import { DEFAULTS, PRESETS } from '../../state';
import { announce } from '../announce';
import { createChips } from '../components/chips';
import { createFontPicker } from '../components/fontPicker';
import { toast } from '../components/toast';
import { createWeightPicker, WEIGHT_NAMES } from '../components/weightPicker';
import { h } from '../dom';
import type { Ctx, DesignTarget } from '../types';
import './text.css';

const MAX = 40, SHOW_COUNT = 30;
const ALL_WEIGHTS = [400, 500, 600, 700, 800, 900];
const wname = (w: number): string => WEIGHT_NAMES[w] ?? String(w);

/** Weight/italic after switching to a built-in font: nearest shipped weight (ties go heavier), italic dropped if missing. `note` is the toast text. */
export function snapFace(id: FontId, weight: number, italic: boolean): { weight: number; italic: boolean; note: string | null } {
  const f = FACES[id], label = FONTS[id].label;
  const w = f.weights.reduce((b, x) => (Math.abs(x - weight) <= Math.abs(b - weight) ? x : b));
  const notes: string[] = [];
  if (w !== weight) notes.push(`${wname(weight)} isn't available in ${label}; using ${wname(w)}`);
  if (italic && !f.italic) notes.push(`Italic isn't available in ${label}`);
  return { weight: w, italic: italic && f.italic, note: notes.length ? notes.join('. ') : null };
}

export function mount(ctx: Ctx): void {
  const { store } = ctx;
  const d = (): DesignTarget => ctx.design();

  const field = h('input', {
    type: 'text', class: 'tt__input', id: 'tt-text', maxlength: MAX, enterkeyhint: 'done', autocapitalize: 'words', autocorrect: 'off',
    spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Cap text', 'aria-describedby': 'tt-hint', placeholder: 'Your text',
  });
  const count = h('span', { class: 'tt__count', 'aria-hidden': 'true', hidden: true });
  const hint = h('p', { class: 'tt__hint', id: 'tt-hint' }, 'Short text stitches best. Two or three words is ideal.');
  const chips = createChips({ label: 'Suggestions', items: PRESETS.map((p) => ({ value: p, label: p })), onPick: (v) => { d().set({ text: v }); refresh(); announce(`Text set to ${v}`); } });
  const fonts = createFontPicker({
    onPick: (id) => pickFont(id),
    onFile: (f) => void upload(f),
    onRemove: () => void removeFont(),
  });
  const weights = createWeightPicker({ onWeight: (weight) => { d().set({ weight }); refresh(); }, onItalic: (italic) => { d().set({ italic }); refresh(); } });
  const licence = h('p', { class: 'tt__hint' }, 'Only upload fonts whose licence allows embroidery and use on a product. The file stays on this device.');

  field.addEventListener('input', () => { d().set({ text: field.value }); refresh(); });
  field.addEventListener('keydown', (e) => { if (e.key === 'Enter') field.blur(); });
  // keep the keyboard up when a quick pick is tapped
  chips.el.addEventListener('mousedown', (e) => { if (store.get().kb) e.preventDefault(); });

  const rest = h('div', { class: 'tt__rest' },
    h('div', { class: 'tt__group' }, h('span', { class: 'tt__label' }, 'Font'), fonts.el),
    h('div', { class: 'tt__more' }, h('div', { class: 'tt__group' }, h('span', { class: 'tt__label' }, 'Weight'), weights.el), licence));
  ctx.slots.panels.text.append(h('div', { class: 'tt' },
    h('div', { class: 'tt__group' }, h('div', { class: 'tt__field' }, field, count), hint),
    h('div', { class: 'tt__chips' }, chips.el), rest));

  function pickFont(id: FontChoice): void {
    const s = d().get();
    if (id === 'custom') { d().set({ fontId: id }); refresh(); return; }
    const snap = snapFace(id, s.weight, s.italic);
    d().set({ fontId: id, weight: snap.weight, italic: snap.italic });
    if (snap.note) toast.show({ msg: snap.note });
    refresh();
    announce(`Font ${FONTS[id].label}`);
  }
  async function upload(file: File): Promise<void> {
    try {
      const f = await ctx.app.parseFont(file);
      await d().setAssets({ font: f });
      d().set({ fontId: 'custom' });
      refresh();
      announce(`Font ${f.font.name} added`);
    } catch (e) {
      toast.show({ msg: e instanceof Error && e.message ? e.message : 'Could not read that font file', alert: true });
    }
  }
  async function removeFont(): Promise<void> {
    const target = d(), prev = target.assets().font, before = target.get().fontId;
    await target.setAssets({ font: null });
    target.set({ fontId: DEFAULTS.fontId });
    refresh();
    toast.show({ msg: 'Font removed', action: prev ? { label: 'Undo', run: () => void target.setAssets({ font: prev }).then(() => { target.set({ fontId: before }); refresh(); }) } : undefined });
  }

  function refresh(): void {
    const t = d(), s: DesignState = t.get(), custom = t.assets().font?.font ?? null;
    if (field.value !== s.text) field.value = s.text;
    count.hidden = s.text.length < SHOW_COUNT;
    count.textContent = `${s.text.length} / ${MAX}`;
    chips.set(PRESETS.includes(s.text) ? s.text : undefined);
    fonts.set({ text: s.text, fontId: s.fontId, custom: custom && { name: custom.name, bytes: custom.bytes } });
    const face = s.fontId === 'custom' ? null : FACES[s.fontId];
    weights.set({ weights: face?.weights ?? ALL_WEIGHTS, weight: s.weight, italic: s.italic, hasItalic: !face || face.italic, custom: !face });
  }

  // follow the design being edited (A, or B in compare); callbacks cannot be removed, so each target is attached once
  const attached = new WeakSet<DesignTarget>();
  function attach(): void {
    const t = d();
    if (!attached.has(t)) { attached.add(t); t.onReport(() => d() === t && refresh()); }
    refresh();
  }
  try { attach(); } catch { /* engine not ready (unit harness); first report refreshes */ }
  store.subscribe((s, prev) => { if (s.compare?.editing !== prev.compare?.editing || !s.compare !== !prev.compare) attach(); });

  // keyboard mode: stage forced to Artwork while this field has the keyboard, restored on blur
  let stageBefore: 'artwork' | '3d' | null = null;
  store.subscribe((s, prev) => {
    if (s.kb === prev.kb) return;
    if (s.kb && document.activeElement === field) { stageBefore = s.stage; store.set({ stage: 'artwork' }); }
    else if (!s.kb && stageBefore) { store.set({ stage: stageBefore }); stageBefore = null; }
  });
}
