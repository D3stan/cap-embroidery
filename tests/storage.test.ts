import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  StorageError, autosave, closeStorage, configureStorage, deleteDesign, designFileName, exportDesign, exportDesigns,
  duplicateDesign, flushAutosave, importDesigns, listDesigns, loadDesign, renameDesign, saveDesign, storageStatus,
} from '../src/storage';
import { clamp } from '../src/state';

const bytes = (...n: number[]) => new Uint8Array(n).buffer;
const logo = { bytes: bytes(1, 2, 3), type: 'image/png', name: 'l.png' };
const font = { bytes: bytes(9, 8, 7), name: 'F' };
const st = clamp({ text: 'HELLO' });
const wrap = (designs: unknown[], over = {}) => new Blob([JSON.stringify({ app: 'cap-embroidery', v: 1, designs, ...over })]);
const rec = (o = {}) => ({ name: 'x', savedAt: 1, state: {}, ...o });

beforeEach(async () => {
  await closeStorage();
  globalThis.indexedDB = new IDBFactory();
  configureStorage({
    validateLogo: async (b, t, n) => ({ kind: 'logo', len: b.byteLength, t, n }),
    validateFont: async (b, n) => ({ kind: 'font', len: b.byteLength, n }),
  });
});

describe('saves', () => {
  it('round-trips state, logo and font through validators', async () => {
    const id = await saveDesign('A', st, logo, font);
    expect((await listDesigns()).map((d) => d.name)).toEqual(['A']);
    const d = (await loadDesign(id))!;
    expect(d.state).toEqual(st);
    expect(d.logo).toEqual({ kind: 'logo', len: 3, t: 'image/png', n: 'l.png' });
    expect(d.font).toEqual({ kind: 'font', len: 3, n: 'F' });
    expect(d.warnings).toEqual([]);
  });
  it('same name without id creates a second design', async () => {
    const a = await saveDesign('A', st);
    expect(await saveDesign('A', st)).not.toBe(a);
    expect(await listDesigns()).toHaveLength(2);
  });
  it('same id overwrites; delete removes; list is newest first', async () => {
    const a = await saveDesign('A', st);
    expect(await saveDesign('A', clamp({ text: 'NEW' }), undefined, undefined, { id: a })).toBe(a);
    await new Promise((r) => setTimeout(r, 5));
    const b = await saveDesign('B', st);
    expect((await listDesigns()).map((d) => d.name)).toEqual(['B', 'A']);
    expect((await loadDesign(a))!.state.text).toBe('NEW');
    await deleteDesign(b);
    expect((await listDesigns()).map((d) => d.name)).toEqual(['A']);
  });
  it('skips records with unknown v', async () => {
    await saveDesign('A', st);
    await closeStorage();
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('cap-embroidery', 1); r.onsuccess = () => res(r.result); });
    const t = db.transaction('designs', 'readwrite');
    t.objectStore('designs').put({ v: 2, id: 'z', name: 'Z', savedAt: 9, state: st });
    await new Promise((r) => { t.oncomplete = r; });
    db.close();
    expect((await listDesigns()).map((d) => d.name)).toEqual(['A']);
    expect(await loadDesign('z')).toBeNull();
  });
  it('clamps loaded state', async () => {
    const id = await saveDesign('A', { ...st, capH: 999 });
    expect((await loadDesign(id))!.state.capH).toBe(clamp({ capH: 999 }).capH);
    expect((await loadDesign(id))!.state.capH).toBeLessThan(999);
  });
  it('warns when a blob fails re-validation, still loads the rest', async () => {
    configureStorage({ validateLogo: async () => { throw new Error('bad'); }, validateFont: async () => 'ok' });
    const id = await saveDesign('A', st, logo, font);
    const d = (await loadDesign(id))!;
    expect(d.warnings).toEqual(["Logo couldn't be restored."]);
    expect(d.font).toBe('ok');
  });
  it('reports a readable error on quota', async () => {
    await saveDesign('warm', st); // open the db first
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await expect(saveDesign('A', st)).rejects.toThrow(/Not enough browser storage/);
    await expect(saveDesign('A', st)).rejects.toBeInstanceOf(StorageError);
    put.mockRestore();
  });
});

describe('autosave', () => {
  it('stores current, hides it from the list, writes blobs only when changed', async () => {
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    autosave(st, logo, font);
    await flushAutosave();
    expect(put).toHaveBeenCalledTimes(3);
    put.mockClear();
    autosave(clamp({ text: 'B' }), logo, font); // same bytes objects: state only
    await flushAutosave();
    expect(put).toHaveBeenCalledTimes(1);
    put.mockRestore();
    expect(await listDesigns()).toEqual([]);
    const d = (await loadDesign('current'))!;
    expect(d.state.text).toBe('B');
    expect(d.logo).toBeTruthy();
    expect(d.font).toBeTruthy();
    autosave(st);
    await flushAutosave();
    expect((await loadDesign('current'))!.logo).toBeUndefined();
  });
  it('refuses to delete current', async () => {
    await expect(deleteDesign('current')).rejects.toThrow();
  });
});

describe('export / import', () => {
  it('round-trips all designs; ids are regenerated', async () => {
    const a = await saveDesign('A', st, logo, font);
    await saveDesign('B', clamp({ text: 'BEE' }));
    const blob = await exportDesigns();
    await closeStorage();
    globalThis.indexedDB = new IDBFactory();
    const added = await importDesigns(blob);
    expect(added.map((d) => d.name).sort()).toEqual(['A', 'B']);
    expect(added.every((d) => d.id !== a)).toBe(true);
    const d = (await loadDesign(added.find((x) => x.name === 'A')!.id))!;
    expect(d.state).toEqual(st);
    expect(d.logo).toMatchObject({ len: 3, n: 'l.png' });
    expect(d.font).toMatchObject({ len: 3, n: 'F' });
  });
  it('single-design export (saved and current) imports back as one design', async () => {
    const id = await saveDesign('My cap/1', st, logo);
    const one = JSON.parse(await (await exportDesign(id)).text());
    expect(one.designs).toHaveLength(1);
    expect(designFileName('My cap/1')).toBe('My cap_1.cap.json');
    const added = await importDesigns(await exportDesign(id));
    expect(added).toHaveLength(1);
    expect((await loadDesign(added[0].id))!.logo).toBeTruthy();
    autosave(clamp({ text: 'CUR' }), logo);
    await flushAutosave();
    const [c] = await importDesigns(await exportDesign('current'));
    expect((await loadDesign(c.id))!.state.text).toBe('CUR');
    expect((await listDesigns()).length).toBe(3);
  });
  it('rejects bad schema', async () => {
    for (const b of [
      new Blob(['not json']), wrap([]), wrap([rec()], { app: 'other' }), wrap([rec()], { v: 2 }),
      wrap([rec({ name: 5 })]), wrap([rec({ name: 'n'.repeat(81) })]), wrap([rec({ state: 'x' })]),
      wrap([rec({ logo: { b64: '!!!', type: 't', name: 'n' } })]), wrap([rec({ logo: { b64: 5, type: 't', name: 'n' } })]),
    ]) await expect(importDesigns(b)).rejects.toThrow(StorageError);
    expect(await listDesigns()).toEqual([]);
  });
  it('rejects oversize file and oversize embedded data', async () => {
    await expect(importDesigns({ size: 61 * 1024 * 1024 } as Blob)).rejects.toThrow(/too large/);
    const big = btoa('a'.repeat(5 * 1024 * 1024 + 1));
    await expect(importDesigns(wrap([rec({ logo: { b64: big, type: 't', name: 'n' } })]))).rejects.toThrow(/too large/);
  });
  it('never overwrites current; clamps state', async () => {
    autosave(clamp({ text: 'MINE' }));
    await flushAutosave();
    await importDesigns(wrap([{ ...rec({ state: { capH: 999 } }), id: 'current' }]));
    expect((await loadDesign('current'))!.state.text).toBe('MINE');
    const [d] = await listDesigns();
    expect((await loadDesign(d.id))!.state.capH).toBeLessThan(999);
  });
});

describe('saved-design API (E1b)', () => {
  const thumb = new Blob(['t'], { type: 'image/png' });
  it('overwrites by id (even under a new name), stores thumb and pass', async () => {
    const a = await saveDesign('A', st, undefined, undefined, { thumb, pass: true });
    const b = await saveDesign('Same', st);
    expect(await saveDesign('Renamed', clamp({ text: 'N' }), undefined, undefined, { id: a, pass: false })).toBe(a);
    const l = await listDesigns();
    expect(l.map((d) => d.name).sort()).toEqual(['Renamed', 'Same']);
    expect(l.find((d) => d.id === a)!.pass).toBe(false);
    expect(l.find((d) => d.id === a)!.thumb).toBeUndefined();
    await saveDesign('A', st, undefined, undefined, { id: b, thumb, pass: true });
    const x = (await listDesigns()).find((d) => d.id === b)!;
    expect(x.pass).toBe(true); expect(x.thumb).toBeInstanceOf(Blob);
  });
  it('rename and duplicate keep state, logo and thumb; autosave and unknown ids rejected', async () => {
    const a = await saveDesign('A', st, logo, font, { thumb });
    await renameDesign(a, '  B  ');
    const d = await duplicateDesign(a);
    expect(d).not.toBe(a);
    const l = await listDesigns();
    expect(l.map((x) => x.name).sort()).toEqual(['B', 'B copy']);
    expect(l.every((x) => x.thumb)).toBe(true);
    expect((await loadDesign(d))!.logo).toMatchObject({ n: 'l.png' });
    await expect(renameDesign('nope', 'x')).rejects.toThrow("couldn't be found");
    await expect(renameDesign(a, ' ')).rejects.toThrow('name');
    await expect(duplicateDesign('current')).rejects.toThrow("couldn't be found");
    await expect(saveDesign('x', st, undefined, undefined, { id: 'current' })).rejects.toThrow('autosave');
  });
  it('status: ok after success, quota after a quota error', async () => {
    await saveDesign('A', st);
    expect(storageStatus()).toBe('ok');
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
    try { await expect(saveDesign('B', st)).rejects.toThrow('storage'); } finally { IDBObjectStore.prototype.put = put; }
    expect(storageStatus()).toBe('quota');
    await saveDesign('C', st);
    expect(storageStatus()).toBe('ok');
  });
});

describe('blocked storage', () => {
  it('no indexedDB: save rejects readably and status is blocked', async () => {
    await closeStorage();
    const idb = globalThis.indexedDB;
    // @ts-expect-error simulate a browser without IndexedDB
    globalThis.indexedDB = undefined;
    try {
      await expect(saveDesign('A', st)).rejects.toThrow("isn't available");
      expect(storageStatus()).toBe('blocked');
    } finally { globalThis.indexedDB = idb; }
  });
});
