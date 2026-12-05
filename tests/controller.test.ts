// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { planJobs, toArtwork } from '../src/engine/controller';
import { fontPath } from '../src/engine/fonts';
import type { EngineStatus, Finding, Layout, LogoAsset } from '../src/engine/types';
import { DEFAULTS } from '../src/state';

const J = (patch: Partial<typeof DEFAULTS>, force = {}) => planJobs(DEFAULTS, { ...DEFAULTS, ...patch }, force);

describe('planJobs', () => {
  it('first run does everything', () => {
    expect(planJobs(null, DEFAULTS)).toEqual({ layout: true, colors: true, geometry: true, capColor: true, stitch: true });
  });
  it('no change: nothing', () => {
    expect(Object.values(J({})).some(Boolean)).toBe(false);
  });
  it('colours only: repaint colours, no layout/geometry/stitch', () => {
    expect(J({ textColor: '#ffffff' })).toEqual({ layout: false, colors: true, geometry: false, capColor: false, stitch: false });
    expect(J({ capColor: '#000000' })).toEqual({ layout: false, colors: false, geometry: false, capColor: true, stitch: false });
  });
  it('yoff: geometry only', () => {
    expect(J({ yoff: 3 })).toEqual({ layout: false, colors: false, geometry: true, capColor: false, stitch: false });
  });
  it('text, size, curve, weight, font, logo/font objects: full layout', () => {
    for (const p of [{ text: 'x' }, { capH: 7 }, { curve: 1 }, { weight: 400 }, { fontId: 'slab' as const }, { logoSize: 0 }])
      expect(J(p)).toMatchObject({ layout: true, colors: true, geometry: true, stitch: true });
    expect(J({}, { logo: true }).layout).toBe(true);
    expect(J({}, { font: true }).layout).toBe(true);
  });
});


describe('toArtwork', () => {
  const L = {
    text: [{ type: 'M', x: 10, y: 3 }, { type: 'L', x: 30, y: 9 }], ox: 1, oy: 1, W: 40, H: 20,
    logo: { cx: 20, cy: 5, angle: 0, size: 6 },
  } as unknown as Layout;
  const f = (part: 'text' | 'logo'): Finding => ({ level: 'FAIL', code: 'counter', part, msg: 'x', at: [{ x: 3, y: 3 }] });
  it('text: mask mm -> mm from the artwork centre', () => {
    const at = toArtwork(f('text'), L, null).at![0]!;
    expect(at.x).toBeCloseTo(3 - 2 + 10 + 1 - 20); expect(at.y).toBeCloseTo(3 - 2 + 3 + 1 - 10);
  });
  it('logo: uses the logo box origin', () => {
    const h = (6 * Math.SQRT2) / 2, lg = { aspect: 1 } as LogoAsset;
    const at = toArtwork(f('logo'), L, lg).at![0]!;
    expect(at.x).toBeCloseTo(3 - 2 + (20 - h) + 1 - 20); expect(at.y).toBeCloseTo(3 - 2 + (5 - h) + 1 - 10);
  });
  it('leaves design findings alone', () => {
    const d: Finding = { level: 'FAIL', code: 'x-height', part: 'design', msg: 'x' };
    expect(toArtwork(d, L, null)).toBe(d);
  });
});

// ---- engine with a fake scene / worker / canvas ----
const font = (() => {
  const b = readFileSync(`public/fonts/${fontPath('charis', 700, false)}`);
  return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
})();
const fakeCanvas = () => ({ width: 4, height: 4, toBlob: (cb: (b: Blob) => void) => cb(new Blob(['p'])), getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(64) }) }) });
const ctxStub = () => new Proxy({}, { get: (_t, k) => (k === 'canvas' ? undefined : () => {}), set: () => true });

const workers: { onmessage: ((e: unknown) => void) | null; jobs: { id: number }[] }[] = [];
class FakeWorker {
  onmessage: ((e: unknown) => void) | null = null; onerror = null; jobs: { id: number }[] = [];
  constructor() { workers.push(this); }
  postMessage(j: { id: number }) { this.jobs.push(j); }
}
const ok = { findings: [], inkW: 10, inkH: 5, pass: true };

async function load(scene: 'ok' | 'throw' | 'import-fails' | 'lost-while-loading' | 'decal-throws') {
  vi.resetModules();
  let onCtx: (lost: boolean) => void = () => {};
  vi.doMock('../src/engine/fonts', async (orig) => ({ ...(await orig<object>()), loadFont: async () => font }));
  vi.doMock('../src/engine/paint', async (orig) => ({ ...(await orig<object>()), paint: (_l: unknown, _g: unknown, _s: unknown, _p: unknown, _m: unknown, c?: object) => c ?? fakeCanvas(),
    inkSize: () => ({ w: 10, h: 5 }) }));
  vi.doMock('../src/engine/wrap', () => ({ decalGeometry: () => null }));
  if (scene === 'import-fails') vi.doMock('../src/engine/scene', () => { throw new Error('chunk failed'); });
  else vi.doMock('../src/engine/scene', () => ({
    initScene: async (_el: unknown, _m: unknown, cb: (lost: boolean) => void) => {
      onCtx = cb;
      if (scene === 'throw') throw new Error('3D preview needs WebGL');
      if (scene === 'lost-while-loading') cb(true);
      return { maxTextureSize: 4096, meridians: () => [], setView() {}, setCapColor() {}, markTexturesDirty() {}, setDecal() { if (scene === 'decal-throws') throw new Error('GL error'); },
        screenshot: async () => new Blob() };
    },
  }));
  const { createEngine } = await import('../src/engine/controller');
  const engine = await createEngine(document.createElement('div'), DEFAULTS);
  const seen: EngineStatus[] = [];
  engine.onStatus((s) => seen.push(s));
  return { engine, seen, ctx: (l: boolean) => onCtx(l) };
}
const last = (a: EngineStatus[]) => a[a.length - 1]!;
const W = { timeout: 3000 };

describe('engine contract', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('../src/engine/scene'); });

  it('status starts loading, view/ink/stubs behave', async () => {
    const { engine, seen } = await load('ok');
    expect(seen[0]).toEqual({ scene: 'loading', checking: false });
    await vi.waitFor(() => expect(last(seen).scene).toBe('ready'), W);
    expect(engine.getView()).toBe('left');
    expect(engine.inkSize()).toEqual({ w: 10, h: 5 });
    expect(engine.compare.b).toBeNull();
  });

  it('exports wiring: specText has no markdown headings; bundle and thumbnail run through the engine', async () => {
    const { engine, seen } = await load('ok');
    await vi.waitFor(() => expect(last(seen).scene).toBe('ready'), W);
    await vi.waitFor(() => expect(() => engine.exports.specMd()).not.toThrow(), W);
    const t = engine.exports.specText();
    expect(t).toContain('Cap embroidery spec');
    expect(t.split('\n').some((l) => l.startsWith('#'))).toBe(false);
    const orig = document.createElement.bind(document);
    const png = new Blob(['p']);
    const spy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => tag === 'canvas'
        ? { width: 4, height: 4, getContext: ctxStub, toBlob: (cb: (b: Blob) => void) => cb(png) } : orig(tag)) as typeof document.createElement);
    try {
      expect(await engine.exports.thumbnail(128)).toBe(png);
      const files = await engine.exports.bundle('cap');
      expect(files.map((f) => f.name)).toEqual(['cap-artwork.svg', 'cap-artwork.png', 'cap-artwork-on-black.png', 'cap-spec.md', 'cap-mockup.png']);
    } finally { spy.mockRestore(); }
  });

  it('failed init and a failed lazy import both end in failed with a readable message', async () => {
    const a = await load('throw');
    await vi.waitFor(() => expect(last(a.seen).scene).toBe('failed'), W);
    const b = await load('import-fails');
    const errs: string[] = [];
    b.engine.onError((m) => errs.push(m));
    await vi.waitFor(() => expect(last(b.seen).scene).toBe('failed'), W);
    expect(errs).toContain("The 3D preview couldn't load. Reload the page to try again.");
    await expect(b.engine.exports.mockup()).rejects.toThrow("The 3D preview couldn't load. Reload the page to try again.");
  });

  it.each(['throw', 'import-fails', 'decal-throws'] as const)('scene %s: layout, the stitch check and drawFlat still work', async (kind) => {
    const { engine, seen } = await load(kind);
    const reports: { pass: boolean }[] = [];
    engine.onReport((r) => reports.push(r));
    let changes = 0;
    (engine as unknown as { onChange(cb: () => void): void }).onChange(() => changes++);
    await vi.waitFor(() => expect(last(seen).scene).toBe(kind === 'decal-throws' ? 'ready' : 'failed'), W);
    engine.set({ text: 'B' });
    await vi.waitFor(() => expect(seen.some((s) => s.checking)).toBe(true), W);
    await vi.waitFor(() => expect(reports.length).toBeGreaterThan(0), W);
    expect(last(seen).checking).toBe(false);
    expect(changes).toBeGreaterThan(0);
    const c = { width: 0, height: 0, getContext: ctxStub } as unknown as HTMLCanvasElement;
    engine.drawFlat(c, { pxPerMM: 4 });
    expect([c.width, c.height]).toEqual([400, 240]);
  });

  it('lost -> ready via the context callback; a loss during loading is not overwritten', async () => {
    const a = await load('ok');
    await vi.waitFor(() => expect(last(a.seen).scene).toBe('ready'), W);
    a.ctx(true); expect(last(a.seen).scene).toBe('lost');
    a.ctx(false); expect(last(a.seen).scene).toBe('ready');
    const b = await load('lost-while-loading');
    await new Promise((r) => setTimeout(r, 50));
    expect(last(b.seen).scene).toBe('lost');
    b.ctx(false); expect(last(b.seen).scene).toBe('ready');
  });

  it('checking goes true -> false when the report arrives; a missing glyph makes pass false', async () => {
    const { engine, seen } = await load('ok');
    const reports: { pass: boolean; findings: Finding[] }[] = [];
    engine.onReport((r) => reports.push(r));
    engine.set({ text: '\u65e5' }); // no glyph in Charis
    await vi.waitFor(() => expect(seen.some((s) => s.checking)).toBe(true), W);
    await vi.waitFor(() => expect(reports.length).toBeGreaterThan(0), W);
    expect(last(seen).checking).toBe(false);
    const r = reports.at(-1)!;
    expect(r.findings.find((x) => x.code === 'missing-glyph')).toMatchObject({ level: 'FAIL', chars: '\u65e5' });
    expect(r.pass).toBe(false);
  });

  it('an edit while a job is in flight keeps checking true and drops the stale report', async () => {
    workers.length = 0;
    vi.stubGlobal('Worker', FakeWorker);
    const { engine, seen } = await load('ok');
    const reports: unknown[] = [];
    engine.onReport((r) => reports.push(r));
    await vi.waitFor(() => expect(workers[0]?.jobs.length).toBe(1), W);
    const w = workers[0]!, first = w.jobs[0]!.id;
    engine.set({ text: 'B' });
    await new Promise((r) => setTimeout(r, 120)); // the edit is re-laid out; its job waits out the 400 ms debounce
    expect(w.jobs).toHaveLength(1);
    w.onmessage!({ data: { id: first, report: ok } }); // stale
    expect(reports).toHaveLength(0);
    expect(last(seen).checking).toBe(true);
    await vi.waitFor(() => expect(w.jobs.length).toBe(2), W);
    w.onmessage!({ data: { id: w.jobs[1]!.id, report: ok } });
    expect(reports).toHaveLength(1);
    expect(last(seen).checking).toBe(false);
  });

  it('onChange fires after the paint, once per change', async () => {
    const { engine } = await load('ok');
    let n = 0;
    (engine as unknown as { onChange(cb: () => void): void }).onChange(() => n++);
    await new Promise((r) => setTimeout(r, 100));
    n = 0;
    engine.set({ textColor: '#ffffff' });
    expect(n).toBe(0); // not before the repaint
    await vi.waitFor(() => expect(n).toBe(1), W);
  });

  it('drawFlat sizes the canvas to the 100 x 60 mm box', async () => {
    const { engine } = await load('ok');
    await new Promise((r) => setTimeout(r, 100));
    const c = { width: 0, height: 0, getContext: ctxStub } as unknown as HTMLCanvasElement;
    engine.drawFlat(c, { pxPerMM: 4 });
    expect([c.width, c.height]).toEqual([400, 240]);
  });
});
