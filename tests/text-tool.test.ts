// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { previewText, createFontPicker } from '../src/ui/components/fontPicker';
import { createWeightPicker } from '../src/ui/components/weightPicker';
import { createStore } from '../src/ui/store';
import { stubApp, stubEngine } from './helpers';
import { mount as mountHistory, history } from '../src/ui/history';
import { mount, snapFace } from '../src/ui/tools/text';
import type { Assets, Ctx, DesignTarget } from '../src/ui/types';
import type { DesignState } from '../src/engine/types';

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

function setup(init: Partial<DesignState> = {}) {
  const st = { text: 'Weekend Club', fontId: 'montserrat', weight: 700, italic: false, ...init } as DesignState;
  let assets: Assets = { logo: null, font: null };
  const reports: (() => void)[] = [];
  // get() returns a copy, like the engine: history keeps snapshots
  const target: DesignTarget = {
    set: (p) => { Object.assign(st, p); reports.forEach((r) => r()); }, get: () => ({ ...st }), onReport: (cb) => void reports.push(cb as () => void),
    drawFlat() {}, inkSize: () => ({ w: 0, h: 0 }),
    assets: () => assets, setAssets: async (a) => { assets = { ...assets, ...a }; },
  };
  const store = createStore();
  const panel = document.createElement('div');
  document.body.append(panel);
  const handlers = new Map<string, (a?: unknown) => void>();
  const emit = vi.fn((c: string, a?: unknown) => handlers.get(c)?.(a));
  const cmd = { on: (c: string, fn: (a?: unknown) => void) => void handlers.set(c, fn), emit };
  const parseFont = vi.fn(async (f: File) => ({ font: { name: f.name, bytes: new ArrayBuffer(8), notes: [] }, blob: { bytes: new ArrayBuffer(8), name: f.name } }));
  const ctx = { store, engine: stubEngine(), app: { ...stubApp(), parseFont }, cmd, slots: { panels: { text: panel } }, design: () => target } as unknown as Ctx;
  mount(ctx);
  return { st, store, emit, target, ctx, panel, parseFont, getAssets: () => assets, q: <T extends Element>(s: string) => panel.querySelector<T>(s)! };
}

/** Click the Upload font card and answer the file input it opens (it is created on demand). */
function choose(t: { panel: HTMLElement }, file: File): void {
  let input: HTMLInputElement | undefined;
  const spy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) { input = this; });
  t.panel.querySelector<HTMLElement>('.fp__upload')!.click();
  spy.mockRestore();
  Object.defineProperty(input!, 'files', { value: [file], configurable: true });
  input!.dispatchEvent(new Event('change'));
}

describe('snapFace', () => {
  it('keeps what exists', () => expect(snapFace('montserrat', 700, true)).toEqual({ weight: 700, italic: true, note: null }));
  it('snaps to the nearest shipped weight, ties heavier, and says so', () => {
    expect(snapFace('pacifico', 700, false)).toMatchObject({ weight: 400, note: "Bold isn't available in Pacifico; using Regular" });
    expect(snapFace('charis', 500, false).weight).toBe(400);
    expect(snapFace('charis', 550, false).weight).toBe(700); // 150 from both: heavier wins
  });
  it('drops italic when the font has none', () => {
    const r = snapFace('pacifico', 400, true);
    expect(r.italic).toBe(false);
    expect(r.note).toBe("Italic isn't available in Pacifico");
  });
});

describe('pickers', () => {
  it('previewText: first 14 chars, placeholder when empty', () => {
    expect(previewText('Weekend Club 2027 Edition')).toBe('Weekend Club 2…');
    expect(previewText('  ')).toBe('Aa');
  });
  it('weight picker lists given faces, italic only when available, note for custom', () => {
    const on = vi.fn(), ital = vi.fn();
    const w = createWeightPicker({ onWeight: on, onItalic: ital });
    document.body.append(w.el);
    w.set({ weights: [400, 700], weight: 700, italic: false, hasItalic: true, custom: false });
    const chips = [...w.el.querySelectorAll<HTMLElement>('[role=radio]')];
    expect(chips.map((c) => c.textContent)).toEqual(['Regular', 'Bold']);
    expect(chips.map((c) => c.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    chips[0]!.click();
    expect(on).toHaveBeenCalledWith(400);
    const it = w.el.querySelector<HTMLButtonElement>('.wp__italic')!;
    it.click();
    expect(ital).toHaveBeenCalledWith(true);
    w.set({ weights: [400], weight: 400, italic: false, hasItalic: false, custom: false });
    expect(it.hidden).toBe(true);
    w.set({ weights: [], weight: 400, italic: false, hasItalic: true, custom: true });
    expect(w.el.querySelector<HTMLElement>('.wp__note')!.hidden).toBe(false);
    expect(w.el.querySelector<HTMLElement>('[role=radiogroup]')!.hidden).toBe(true);
  });
  it('font picker: cards, missing-custom state, custom card first with options', () => {
    const p = createFontPicker({ onPick: vi.fn(), onFile: vi.fn(), onRemove: vi.fn() });
    document.body.append(p.el);
    p.set({ text: 'Hi', fontId: 'montserrat', custom: null });
    expect(p.el.querySelectorAll('[role=radio]')).toHaveLength(4);
    expect(p.el.querySelector('[aria-checked=true]')!.textContent).toContain('Montserrat');
    p.set({ text: 'Hi', fontId: 'custom', custom: null });
    expect(p.el.textContent).toContain('Not on this device');
    p.set({ text: 'Hi', fontId: 'custom', custom: { name: 'Club.ttf', bytes: new ArrayBuffer(4) } });
    expect(p.el.querySelector('[role=radio]')!.textContent).toContain('Club');
    expect(p.el.querySelector('.fp__more')).not.toBeNull();
  });
});

describe('text tool', () => {
  it('field has the keyboard attributes, edits go to design().set, counter shows from 30 chars', () => {
    const t = setup();
    const f = t.q<HTMLInputElement>('input.tt__input');
    expect(f.value).toBe('Weekend Club');
    expect(f.getAttribute('enterkeyhint')).toBe('done');
    expect(f.getAttribute('autocapitalize')).toBe('words');
    expect(f.getAttribute('autocorrect')).toBe('off');
    expect(f.getAttribute('spellcheck')).toBe('false');
    expect(f.maxLength).toBe(40);
    expect(t.q<HTMLElement>('.tt__count').hidden).toBe(true);
    f.value = 'x'.repeat(31);
    f.dispatchEvent(new Event('input'));
    expect(t.st.text).toHaveLength(31);
    expect(t.q<HTMLElement>('.tt__count').hidden).toBe(false);
    expect(t.q('.tt__count').textContent).toBe('31 / 40');
  });
  it('quick pick sets the text and the field follows', () => {
    const t = setup({ text: 'Zzz' });
    [...t.panel.querySelectorAll<HTMLElement>('.chips [role=radio]')].find((b) => b.textContent === 'Good Vibes')!.click();
    expect(t.st.text).toBe('Good Vibes');
    expect(t.q<HTMLInputElement>('input.tt__input').value).toBe('Good Vibes');
  });
  it('picking a font without the current weight snaps and toasts', () => {
    const t = setup();
    [...t.panel.querySelectorAll<HTMLElement>('.fp [role=radio]')].find((b) => b.textContent!.includes('Pacifico'))!.click();
    expect(t.st).toMatchObject({ fontId: 'pacifico', weight: 400, italic: false });
    expect(document.body.textContent).toContain("Bold isn't available in Pacifico; using Regular");
  });
  it('font upload goes through app.parseFont then setAssets and selects custom', async () => {
    const t = setup();
    const file = new File([new Uint8Array(4)], 'Club.ttf');
    choose(t, file);
    await vi.waitFor(() => expect(t.st.fontId).toBe('custom'));
    expect(t.parseFont).toHaveBeenCalledWith(file);
    expect(t.getAssets().font?.font.name).toBe('Club.ttf');
    expect(t.panel.textContent).toContain('Weights come from your font file.');
  });
  it('a bad font file shows an alert toast and changes nothing', async () => {
    const t = setup();
    t.parseFont.mockRejectedValueOnce(new Error('That is not a font'));
    choose(t, new File([], 'x.ttf'));
    await vi.waitFor(() => expect(document.body.textContent).toContain('That is not a font'));
    expect(t.st.fontId).toBe('montserrat');
  });
  it('removing the custom font is one design change and its Undo toast emits the undo cmd', async () => {
    const t = setup({ fontId: 'custom' });
    await t.target.setAssets({ font: { font: { name: 'Club', bytes: new ArrayBuffer(4), notes: [] }, blob: { bytes: new ArrayBuffer(4), name: 'Club' } } });
    t.target.set({}); // the real engine reports after a layout
    t.q<HTMLElement>('.fp__more').click();
    document.querySelector<HTMLElement>('.menu [role=menuitem]:last-child')!.click();
    await vi.waitFor(() => expect(t.st.fontId).toBe('charis'));
    expect(t.getAssets().font).toBeNull();
    [...document.querySelectorAll<HTMLElement>('.toast button')].find((b) => b.textContent === 'Undo')!.click();
    expect(t.emit).toHaveBeenCalledWith('undo');
  });

  it('Remove font on a built-in selection keeps it; on custom it falls back with snapped weight', async () => {
    const t = setup({ fontId: 'pacifico', weight: 400 });
    await t.target.setAssets({ font: { font: { name: 'Club', bytes: new ArrayBuffer(4), notes: [] }, blob: { bytes: new ArrayBuffer(4), name: 'Club' } } });
    t.target.set({}); t.q<HTMLElement>('.fp__more').click();
    document.querySelector<HTMLElement>('.menu [role=menuitem]:last-child')!.click();
    await vi.waitFor(() => expect(t.getAssets().font).toBeNull());
    expect(t.st.fontId).toBe('pacifico');
  });
  it('after Remove the focus stays inside the font row', async () => {
    const t = setup({ fontId: 'custom' });
    await t.target.setAssets({ font: { font: { name: 'Club', bytes: new ArrayBuffer(4), notes: [] }, blob: { bytes: new ArrayBuffer(4), name: 'Club' } } });
    t.target.set({});
    t.q<HTMLElement>('.fp__more').focus();
    t.q<HTMLElement>('.fp__more').click();
    document.querySelector<HTMLElement>('.menu [role=menuitem]:last-child')!.click();
    await vi.waitFor(() => expect(t.st.fontId).toBe('charis'));
    expect(t.q('.fp__row').contains(document.activeElement)).toBe(true);
  });
});

describe('with the real history', () => {
  it('Remove font is exactly one undo step', async () => {
    history.forSide('a').clear();
    const t = setup({ fontId: 'custom', weight: 700, italic: true });
    const ctx = t.ctx;
    mountHistory(ctx);
    await ctx.design().setAssets({ font: { font: { name: 'Club', bytes: new ArrayBuffer(4), notes: [] }, blob: { bytes: new ArrayBuffer(4), name: 'Club' } } });
    await new Promise((r) => setTimeout(r, 0));
    history.forSide('a').clear(); // the upload is not part of this test
    t.target.set({}); // refresh the picker
    t.q<HTMLElement>('.fp__more').click();
    document.querySelector<HTMLElement>('.menu [role=menuitem]:last-child')!.click();
    await vi.waitFor(() => expect(t.st.fontId).toBe('charis'));
    await new Promise((r) => setTimeout(r, 0));
    expect(history.forSide('a').canUndo()).toBe(true);
    ctx.cmd.emit('undo');
    await vi.waitFor(() => expect(t.st.fontId).toBe('custom'));
    expect(t.getAssets().font).not.toBeNull();
    expect(t.st).toMatchObject({ weight: 700, italic: true });
    expect(history.forSide('a').canUndo()).toBe(false); // one step, nothing left
  });
});
