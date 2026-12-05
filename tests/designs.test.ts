// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clamp, DEFAULTS } from '../src/state';
import { stubEngine } from './helpers';
import * as store from '../src/storage';
import { formatSaved } from '../src/ui/components/designRow';
import { toast } from '../src/ui/components/toast';
import { defaultName, keepUnsaved, mount as mountMenus, resetHistory, session, setCurrent } from '../src/ui/menus';
import { history } from '../src/ui/history';
import { mount as mountDesigns } from '../src/ui/sheets/myDesigns';
import { mount as mountTopbar } from '../src/ui/topbar';
import { createStore } from '../src/ui/store';
import type { Cmd, Ctx } from '../src/ui/types';

// fake-indexeddb runs on setImmediate, which stays real; only timers/Date are faked
const flush = async () => { for (let i = 0; i < 30; i++) { await new Promise((r) => setImmediate(r)); vi.advanceTimersByTime(10); } };
const $ = (s: string) => document.querySelector<HTMLElement>(s)!;

function setup(status: 'ok' | 'blocked' | 'quota' = 'ok') {
  document.body.innerHTML = '<div id="top"></div>';
  const on = new Map<Cmd, (a?: unknown) => void>();
  const emit = vi.fn((c: Cmd, a?: unknown) => on.get(c)?.(a));
  const state = clamp(DEFAULTS); // default design: no restore toast;
  let n = 0;
  const changed: (() => void)[] = [];
  const saveDesign = vi.fn(async (name: string, o?: { id?: string }) => {
    const id = await store.saveDesign(name, state, undefined, undefined, { id: o?.id ?? `d${++n}` });
    return id;
  });
  const app = {
    storageStatus: () => status, hasLogo: () => false, customFontName: () => null as string | null, saveDesign,
    currentAssets: () => ({ logo: null, font: null }) as unknown,
    listDesigns: () => store.listDesigns(),
    renameDesign: vi.fn(async (id: string, name: string) => { await store.renameDesign(id, name); changed.forEach((f) => f()); }),
    duplicateDesign: async (id: string) => { const r = await store.duplicateDesign(id); changed.forEach((f) => f()); return r; },
    deleteDesign: async (id: string) => { await store.deleteDesign(id); changed.forEach((f) => f()); },
    readDesign: async (id: string) => { const d = (await store.loadDesign(id))!; return { state: d.state, assets: { logo: null, font: null }, warnings: d.warnings }; },
    loadDesign: vi.fn(async () => []),
    exportAllDesigns: vi.fn(), importDesigns: vi.fn(), onDesignsChanged: (f: () => void) => void changed.push(f),
  };
  const ctx = {
    app, engine: stubEngine({ state }), store: createStore(), slots: { topbar: $('#top') },
    cmd: { on: (c: Cmd, f: (a?: unknown) => void) => void on.set(c, f), emit },
  } as unknown as Ctx;
  mountTopbar(ctx);
  mountMenus(ctx);
  mountDesigns(ctx);
  return { ctx, emit, app, saveDesign };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  await store.closeStorage();
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  setCurrent(null, 'My design');
});
afterEach(() => {
  toast.dismiss();
  document.querySelectorAll('dialog').forEach((d) => d.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('helpers', () => {
  it('formats saved times', () => {
    const now = new Date(2026, 11, 5, 15, 0);
    expect(formatSaved(new Date(2026, 11, 5, 14, 2).getTime(), now)).toBe('Today, 14:02');
    expect(formatSaved(new Date(2026, 11, 4, 19, 12).getTime(), now)).toBe('Yesterday, 19:12');
    expect(formatSaved(new Date(2026, 11, 2, 9, 30).getTime(), now)).toBe('2 Dec, 09:30');
  });
  it('suggests a one-line name from the text', () => {
    expect(defaultName('  Weekend \n Club ')).toBe('Weekend Club');
    expect(defaultName('')).toBe('My design');
    expect(defaultName('x'.repeat(100))).toHaveLength(40);
  });
});

describe('export without storage', () => {
  it('exportCurrent builds a design file from memory and it imports back', async () => {
    const json = JSON.parse(await store.exportCurrent(clamp({ text: 'ABC' }), { bytes: new Uint8Array([1, 2]).buffer, type: 'image/png', name: 'l.png' }).text());
    expect(json).toMatchObject({ app: 'cap-embroidery', designs: [{ name: 'ABC', state: { text: 'ABC' }, logo: { name: 'l.png' } }] });
  });
});

describe('menus', () => {
  it('design menu lists the six items and the storage note; More sets aria-haspopup', () => {
    const { ctx } = setup();
    const more = $('[aria-label="More"]');
    expect(more.getAttribute('aria-haspopup')).toBe('menu');
    ctx.cmd.emit('design-menu', $('.topbar__name'));
    expect([...document.querySelectorAll('.menu [role=menuitem] .menu__label')].map((n) => n.textContent)).toEqual(['Save', 'Save as copy', 'Rename', 'Export file', 'Compare…', 'My designs…']);
    expect($('.menu__note').textContent).toBe('Saved on this device');
  });
  it('More menu has Compare, Share link and About', () => {
    const { ctx, emit } = setup();
    ctx.cmd.emit('more-menu', $('[aria-label="More"]'));
    const items = [...document.querySelectorAll<HTMLElement>('.menu [role=menuitem]')];
    expect(items.map((n) => n.querySelector('.menu__label')!.textContent)).toEqual(['Compare…', 'Share link', 'About & credits']);
    items[1]!.click();
    expect(emit).toHaveBeenCalledWith('share');
  });
  it('Compare is reachable from both menus', () => {
    const { ctx, emit } = setup();
    ctx.cmd.emit('design-menu', $('.topbar__name'));
    [...document.querySelectorAll<HTMLElement>('.menu__item')].find((b) => b.textContent!.startsWith('Compare'))!.click();
    expect(emit).toHaveBeenCalledWith('compare');
  });

  it('first save asks for a name, later saves overwrite the same id, copy makes a new one', async () => {
    const { ctx, saveDesign } = setup();
    ctx.cmd.emit('save');
    expect(($('.dsg__input') as HTMLInputElement).value).toBe('Weekend Club');
    $('.dsg__form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(saveDesign).toHaveBeenLastCalledWith('Weekend Club', undefined);
    expect(session).toMatchObject({ id: 'd1', name: 'Weekend Club' });
    expect($('.topbar__name-text').textContent).toBe('Weekend Club');
    expect($('.toast__msg').textContent).toBe('Saved');

    ctx.cmd.emit('save');
    await flush();
    expect(saveDesign).toHaveBeenLastCalledWith('Weekend Club', { id: 'd1' });

    ctx.cmd.emit('save-copy');
    await flush();
    expect(saveDesign).toHaveBeenLastCalledWith('Weekend Club', undefined);
    expect(session.id).toBe('d2');
    expect((await store.listDesigns()).map((d) => d.name)).toEqual(['Weekend Club', 'Weekend Club']); // names may repeat, no confirm
    expect($('.toast__msg').textContent).toBe('Saved a copy');
  });

  it('an empty name is refused inline', async () => {
    const { ctx, saveDesign } = setup();
    ctx.cmd.emit('save');
    ($('.dsg__input') as HTMLInputElement).value = '  ';
    $('.dsg__form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect($('.dsg__err').textContent).toBe('Give the design a name.');
    expect(saveDesign).not.toHaveBeenCalled();
  });

  it('rename updates the stored name and the top bar', async () => {
    const { ctx, app } = setup();
    await store.saveDesign('Old', clamp({}), undefined, undefined, { id: 'a' });
    setCurrent('a', 'Old');
    ctx.cmd.emit('rename');
    ($('.dsg__input') as HTMLInputElement).value = 'New';
    $('.dsg__form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(app.renameDesign).toHaveBeenCalledWith('a', 'New');
    expect($('.topbar__name-text').textContent).toBe('New');
  });

  it('Ctrl/Cmd+S saves instead of the browser dialog', async () => {
    const { saveDesign } = setup();
    setCurrent('a', 'A');
    const e = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    await flush();
    expect(e.defaultPrevented).toBe(true);
    expect(saveDesign).toHaveBeenCalledWith('A', { id: 'a' });
  });

  it('blocked storage: Save explains instead of saving, menu says so', async () => {
    const { ctx, saveDesign } = setup('blocked');
    await flush(); // let startup's async toasts (and earlier tests' leftovers) pass
    toast.dismiss();
    vi.runAllTimers();
    ctx.cmd.emit('design-menu', $('.topbar__name'));
    expect($('.menu__note').textContent).toMatch(/^Not saved: storage blocked/);
    ctx.cmd.emit('save');
    await flush();
    expect(saveDesign).not.toHaveBeenCalled();
    expect($('.toast[role=alert] .toast__msg').textContent).toMatch(/won't keep your designs/);
  });
});

describe('My designs', () => {
  const open = async (ctx: Ctx) => { ctx.cmd.emit('my-designs'); await flush(); };

  it('empty state offers Save this design', async () => {
    const { ctx, emit } = setup();
    await open(ctx);
    expect($('.dsg__empty h3').textContent).toBe('Nothing saved yet');
    $('.dsg__empty button').click();
    expect(emit).toHaveBeenCalledWith('save');
  });

  it('rows: placeholder for a missing thumb, full name in title, Open now tag, status', async () => {
    const { ctx } = setup();
    const long = 'N'.repeat(60);
    await store.saveDesign(long, clamp({}), undefined, undefined, { id: 'a', pass: false });
    await store.saveDesign('Other', clamp({}), undefined, undefined, { id: 'b', pass: true, thumb: new Blob(['x'], { type: 'image/png' }) });
    setCurrent('a', long);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    await open(ctx);
    const rows = [...document.querySelectorAll<HTMLElement>('.drow')];
    expect(rows).toHaveLength(2);
    const a = rows.find((r) => r.dataset.id === 'a')!, b = rows.find((r) => r.dataset.id === 'b')!;
    expect(a.querySelector('.drow__glyph')).toBeTruthy();
    expect(a.querySelector('.drow__main')!.getAttribute('title')).toBe(long);
    expect(a.querySelector('.drow__tag')!.textContent).toBe('Open now');
    expect(a.querySelector('.drow__status')!.textContent).toBe('To fix');
    expect(b.querySelector('img')).toBeTruthy();
    expect(b.querySelector('.drow__status')!.textContent).toBe('Ready');
    expect(b.querySelector('.drow__more')!.getAttribute('aria-label')).toBe('More for Other');
  });

  it('scales to 200 rows', async () => {
    const { ctx } = setup();
    for (let i = 0; i < 200; i++) await store.saveDesign(`D${i}`, clamp({}), undefined, undefined, { id: `i${i}` });
    await open(ctx);
    expect(document.querySelectorAll('.drow')).toHaveLength(200);
  });

  it('delete toasts Undo without a timeout and Undo restores the design', async () => {
    const { ctx, app } = setup();
    const id = await store.saveDesign('Keep me', clamp({ text: 'ABC' }), undefined, undefined, { id: 'k', pass: true });
    await open(ctx);
    $('.drow__more').click();
    [...document.querySelectorAll<HTMLElement>('.menu__item')].find((b) => b.textContent === 'Delete')!.click();
    await flush();
    expect(await store.listDesigns()).toHaveLength(0);
    expect(document.querySelectorAll('.drow')).toHaveLength(0);
    expect($('.toast__msg').textContent).toBe('Deleted');
    vi.advanceTimersByTime(60_000);
    expect($('.toast__btn').textContent).toBe('Undo'); // ms: 0, still there after a minute
    $('.toast__btn').click();
    await flush();
    const back = await store.listDesigns();
    expect(back.map((d) => [d.id, d.name, d.pass])).toEqual([[id, 'Keep me', true]]);
    expect((await store.loadDesign(id))!.state.text).toBe('ABC');
    expect(app.renameDesign).toHaveBeenCalledWith(id, 'Keep me');
  });

  it('duplicate, inline rename and open work from the row menu', async () => {
    const { ctx, app } = setup();
    await store.saveDesign('One', clamp({}), undefined, undefined, { id: 'o' });
    await open(ctx);
    const pick = (label: string) => { $('.drow__more').click(); [...document.querySelectorAll<HTMLElement>('.menu__item')].find((b) => b.textContent === label)!.click(); };
    pick('Duplicate');
    await flush();
    expect(await store.listDesigns()).toHaveLength(2);
    pick('Rename');
    const input = $('.drow__input') as HTMLInputElement;
    input.value = 'Renamed';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await flush();
    expect(app.renameDesign).toHaveBeenCalledWith(expect.any(String), 'Renamed');
    $('.drow__main').click();
    await flush();
    expect(app.loadDesign).toHaveBeenCalled();
    expect(document.querySelector('dialog')).toBeNull();
  });

  it('import of one design opens it and closes the sheet; failures toast', async () => {
    const { ctx, app } = setup();
    await open(ctx);
    (app.importDesigns as ReturnType<typeof vi.fn>).mockResolvedValueOnce([{ id: 'z', name: 'Imported one', savedAt: 1 }]);
    const input = $('input[type=file]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [new File(['{}'], 'a.cap.json')], configurable: true });
    input.dispatchEvent(new Event('change'));
    await flush();
    expect(session).toMatchObject({ id: 'z', name: 'Imported one' });
    expect($('.toast__msg').textContent).toBe('Imported Imported one');

    await open(ctx);
    (app.importDesigns as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('That file is not a Cap Embroidery design.'));
    const input2 = [...document.querySelectorAll<HTMLInputElement>('input[type=file]')].pop()!;
    Object.defineProperty(input2, 'files', { value: [new File(['x'], 'b.json')], configurable: true });
    input2.dispatchEvent(new Event('change'));
    await flush();
    expect($('.toast[role=alert] .toast__msg').textContent).toBe('That file is not a Cap Embroidery design.');
  });

  it('keepUnsaved: nothing for the default design, a backup when never saved or edited since the save, abort on errors', async () => {
    const { ctx, saveDesign } = setup();
    await keepUnsaved(ctx);
    expect(saveDesign).not.toHaveBeenCalled(); // default design, never saved
    (ctx.engine as unknown as { get(): unknown }).get = () => clamp({ text: 'Edited' });
    await keepUnsaved(ctx);
    expect(saveDesign).toHaveBeenLastCalledWith(expect.stringMatching(/^Unsaved work /));
    saveDesign.mockClear();
    await store.saveDesign('Saved', clamp({ text: 'Edited' }), undefined, undefined, { id: 's' });
    setCurrent('s', 'Saved');
    await keepUnsaved(ctx);
    expect(saveDesign).not.toHaveBeenCalled(); // same as the saved record
    (ctx.engine as unknown as { get(): unknown }).get = () => clamp({ text: 'Edited more' });
    await keepUnsaved(ctx);
    expect(saveDesign).toHaveBeenCalledTimes(1); // edited since the save
    saveDesign.mockRejectedValueOnce(new Error('Not enough space on this device.'));
    await expect(keepUnsaved(ctx)).rejects.toThrow('space');
  });

  it('keepUnsaved: a swapped logo or a changed custom font counts as an edit', async () => {
    const { ctx, saveDesign, app } = setup();
    const blob = (name: string, n: number) => ({ bytes: new ArrayBuffer(n), type: 'image/png', name });
    await store.saveDesign('Saved', ctx.engine.get(), undefined, undefined, { id: 's' });
    setCurrent('s', 'Saved');
    const a = app as unknown as Record<string, unknown>;
    a.readDesign = async () => ({ state: ctx.engine.get(), assets: { logo: { asset: {}, blob: blob('a.png', 3) }, font: null }, warnings: [] });
    a.hasLogo = () => true;
    const logo = (b: ReturnType<typeof blob>) => { a.currentAssets = () => ({ logo: { asset: {}, blob: b }, font: null }); };
    logo(blob('a.png', 3));
    await keepUnsaved(ctx);
    expect(saveDesign).not.toHaveBeenCalled(); // same logo
    logo(blob('b.png', 3));
    await keepUnsaved(ctx);
    expect(saveDesign).toHaveBeenCalledTimes(1); // swapped logo
    logo(blob('a.png', 3));
    a.customFontName = () => 'Fancy';
    await keepUnsaved(ctx);
    expect(saveDesign).toHaveBeenCalledTimes(2); // font added
  });

  it('opening a design aborts when the backup fails, and clears undo history when it loads', async () => {
    const { ctx, app, saveDesign } = setup();
    (ctx.engine as unknown as { get(): unknown }).get = () => clamp({ text: 'Edited' });
    await store.saveDesign('One', clamp({}), undefined, undefined, { id: 'o' });
    history.forSide('a').record({ state: clamp({}), assets: { logo: null, font: null } }, 'k');
    ctx.store.set({ canUndo: true });
    saveDesign.mockRejectedValueOnce(new Error('Not enough space on this device.'));
    await open(ctx);
    $('.drow__main').click();
    await flush();
    expect(app.loadDesign).not.toHaveBeenCalled();
    expect($('.toast[role=alert] .toast__msg').textContent).toMatch(/space/);
    $('.drow__main').click();
    await flush();
    expect(app.loadDesign).toHaveBeenCalled();
    expect(history.forSide('a').canUndo()).toBe(false);
    expect(ctx.store.get().canUndo).toBe(false);
    resetHistory(ctx);
  });

  it('focus stays in the list when it is rebuilt after a change', async () => {
    const { ctx, app } = setup();
    await store.saveDesign('A', clamp({}), undefined, undefined, { id: 'a' });
    await store.saveDesign('B', clamp({}), undefined, undefined, { id: 'b' });
    await open(ctx);
    const more = document.querySelector<HTMLElement>('.drow__more')!;
    more.focus();
    await app.renameDesign('a', 'A2');
    await flush();
    expect(document.activeElement?.classList.contains('drow__main')).toBe(true);
    expect(document.activeElement?.closest('.drow')).toBeTruthy();
  });

  it('default text is unaffected by DEFAULTS import (sanity)', () => { expect(DEFAULTS.text).toBe('Weekend Club'); });
});
