// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import type { EngineX } from '../src/engine/controller';
import type { CheckReport, CustomFont, DesignState, LogoAsset } from '../src/engine/types';
import { clamp, DEFAULTS } from '../src/state';
import { closeStorage, flushAutosave } from '../src/storage';

function fake() {
  let state: DesignState = { ...DEFAULTS, text: 'HI' };
  let logo: LogoAsset | null = null, font: CustomFont | null = null;
  let onReport: (r: CheckReport) => void = () => {};
  let onStatus: (s: { checking: boolean }) => void = () => {};
  const e = {
    get: () => ({ ...state }), set: (p: Partial<DesignState>) => { state = clamp({ ...state, ...p }); },
    setLogo: vi.fn((a: LogoAsset | null) => { logo = a; }),
    setCustomFont: vi.fn(async (f: CustomFont | null) => { font = f; }),
    onChange: () => {}, onReport: (cb: (r: CheckReport) => void) => { onReport = cb; }, reportError: vi.fn(), onStatus: (cb: (s: { checking: boolean }) => void) => { onStatus = cb; },
    getAssets: () => ({ logo, font }),
    exports: { thumbnail: vi.fn(async () => new Blob(['thumb'], { type: 'image/png' })) },
  };
  return { e: e as unknown as EngineX, raw: e, checking: (c: boolean) => onStatus({ checking: c }), report: (pass: boolean) => onReport({ findings: [], inkW: 1, inkH: 1, pass }) };
}
const bytes = new Uint8Array([1, 2, 3]).buffer;
const assets = {
  logo: { asset: { kind: 'png', aspect: 1, warnings: [] } as LogoAsset, blob: { bytes, type: 'image/png', name: 'l.png' } },
  font: { font: { name: 'F', bytes, notes: [] }, blob: { bytes, name: 'F' } },
};

beforeEach(async () => { await closeStorage(); globalThis.indexedDB = new IDBFactory(); });

describe('app saved designs', () => {
  it('save stores thumb + pass; id overwrites; rename and duplicate notify', async () => {
    const f = fake(), app = createApp(f.e), changed = vi.fn();
    app.onDesignsChanged(changed);
    f.report(true);
    const id = await app.saveDesign('One');
    expect(await app.saveDesign('Two', { id })).toBe(id);
    let l = await app.listDesigns();
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ name: 'Two', pass: true });
    expect(l[0]!.thumb?.type).toBe('image/png');
    await app.renameDesign(id, 'Three');
    const copy = await app.duplicateDesign(id);
    l = await app.listDesigns();
    expect(l.map((d) => d.name).sort()).toEqual(['Three', 'Three copy']);
    expect(copy).not.toBe(id);
    expect(changed).toHaveBeenCalledTimes(4);
    expect(app.storageStatus()).toBe('ok');
  });
  it('no pass is stored while a check is running', async () => {
    const f = fake(), app = createApp(f.e);
    f.report(true); f.checking(true);
    await app.saveDesign('X');
    expect((await app.listDesigns())[0]!.pass).toBeUndefined();
  });
  it('save still works when the thumbnail is not ready', async () => {
    const f = fake();
    f.raw.exports.thumbnail.mockRejectedValue(new Error('not ready'));
    const app = createApp(f.e);
    await app.saveDesign('X');
    expect((await app.listDesigns())[0]!.thumb).toBeUndefined();
  });
});

describe('app assets', () => {
  it('restoreAssets -> currentAssets round trip; readDesign does not apply', async () => {
    const f = fake(), app = createApp(f.e);
    expect(app.currentAssets()).toEqual({ logo: null, font: null });
    await app.restoreAssets(assets);
    expect(app.hasLogo()).toBe(true);
    expect(app.customFontName()).toBe('F');
    expect(app.currentAssets()).toEqual(assets);
    await app.saveDesign('WithAssets');
    await app.restoreAssets({ logo: null, font: null });
    expect(app.currentAssets()).toEqual({ logo: null, font: null });
    f.raw.setLogo.mockClear(); f.raw.setCustomFont.mockClear();
    const d = await app.readDesign((await app.listDesigns())[0]!.id);
    expect(d.state.text).toBe('HI');
    // the fake blobs are not real files, so the validators turn them into warnings
    expect(d.warnings.length).toBe(2);
    expect(f.raw.setLogo).not.toHaveBeenCalled();
    expect(f.raw.setCustomFont).not.toHaveBeenCalled();
  });
  it('readDesign rejects readably for a missing id', async () => {
    await expect(createApp(fake().e).readDesign('nope')).rejects.toThrow("couldn't be found");
  });
  it('exportDesignFile is a <name>.cap.json File with the design', async () => {
    const app = createApp(fake().e);
    const file = await app.exportDesignFile();
    await flushAutosave();
    expect(file.name).toBe('HI.cap.json');
    expect(JSON.parse(await file.text())).toMatchObject({ app: 'cap-embroidery', designs: [{ name: 'HI' }] });
  });
});
